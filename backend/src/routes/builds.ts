import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { type AppContext, isStaff, parse, requireRole, requireUser } from '../app.js';
import { audit } from '../audit.js';
import { diffBom, rowsFromCsv, toCsv, validateRows, type BomIssue, type BomRow } from '../builds/bom.js';
import { mapCheck, READINESS_KINDS, refreshReadiness } from '../builds/readiness.js';
import type { Actor, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import { extensionOf } from '../files/inspect.js';
import { LDrawParseError, parseLDraw } from '../ldraw/parse.js';
import { mapRelease } from './releases.js';

const IdParam = z.object({ id: z.uuid() });
const RowParam = z.object({ id: z.uuid(), rowId: z.uuid() });
const AttachBody = z.object({ assetId: z.uuid(), kind: z.enum(['instructions', 'model']) });
const BomRowInput = z.object({
  partId: z.string().trim().min(1).max(64), colorId: z.number().int(), quantity: z.number().int(),
  optional: z.boolean().default(false), notes: z.string().max(300).default(''),
});
const BomPut = z.object({ rows: z.array(BomRowInput).max(5000) });
const ImportBody = z.object({
  source: z.enum(['csv', 'model']),
  csv: z.string().max(1024 * 1024).optional(),
  apply: z.boolean().default(false),
});
const BomQuery = z.object({ format: z.enum(['json', 'csv']).default('json') });
const DiffQuery = z.object({ against: z.uuid().optional() });
const EvidenceBody = z.object({ assetId: z.uuid(), notes: z.string().trim().max(2000).default('') });
const StaffCheck = z.object({ state: z.string().max(20), notes: z.string().trim().min(1).max(2000) });
const KindParam = z.object({ id: z.uuid(), kind: z.enum(READINESS_KINDS) });

export type Release = Record<string, any> & { id: string; creation_id: string; status: string };

/** Loads a release the actor may see (RLS) plus its creation's owner/slug. */
export async function loadRelease(tx: Tx, id: string): Promise<Release> {
  const r = (await tx.query(
    `SELECT r.*, c.owner_id, c.slug AS creation_slug, c.title AS creation_title, c.lifecycle_status AS creation_lifecycle
       FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1`, [id])).rows[0];
  if (!r) throw notFound();
  return r;
}

export async function permissions(tx: Tx, actor: Actor, rel: Release) {
  const privileged = rel.owner_id === actor.userId || isStaff(actor);
  const scopes = (await tx.query(
    `SELECT creation_has_scope($1, 'instructions_distribution') AS instructions, creation_has_scope($1, 'model_publish') AS model,
            release_is_paid($2) AS paid, has_entitlement($2) AS entitled`,
    [rel.creation_id, rel.id])).rows[0];
  const published = rel.status === 'published';
  // Paid releases (S5) additionally need the viewer's own entitlement; the BOM and gallery stay public.
  const unlocked = !scopes.paid || scopes.entitled;
  return {
    privileged,
    // Separate scopes (권리 원칙): instructions distribution ≠ model publishing.
    instructions: privileged || (published && scopes.instructions && unlocked),
    model: privileged || (published && scopes.model && unlocked),
    paid: scopes.paid as boolean,
    entitled: scopes.entitled as boolean,
    scopes,
  };
}

async function bomRows(tx: Tx, releaseId: string) {
  const { rows } = await tx.query(
    `SELECT pr.*, p.name AS part_name, co.name AS color_name, co.rgb AS color_rgb
       FROM part_requirements pr LEFT JOIN parts p ON p.id = pr.part_id LEFT JOIN colors co ON co.id = pr.color_id
      WHERE pr.release_id = $1 ORDER BY pr.optional, pr.part_id, pr.color_id`, [releaseId]);
  return rows.map((r) => ({
    id: r.id, partId: r.part_id, colorId: r.color_id, quantity: r.quantity, optional: r.optional, notes: r.notes, source: r.source,
    partName: r.part_name, colorName: r.color_name, colorRgb: r.color_rgb,
    // "미확인 품번" — not in the catalog; shown separately, never guessed.
    known: { part: r.part_name !== null, color: r.color_name !== null },
  }));
}

/** Adds catalog names / known flags to candidate rows (import preview). */
async function annotate(tx: Tx, rows: BomRow[]) {
  const parts = new Map((await tx.query('SELECT id, name FROM parts WHERE id = ANY($1)', [rows.map((r) => r.partId)])).rows.map((r) => [r.id, r.name]));
  const colors = new Map((await tx.query('SELECT id, name FROM colors WHERE id = ANY($1)', [rows.map((r) => r.colorId)])).rows.map((r) => [r.id, r.name]));
  return rows.map((r) => ({
    ...r, partName: parts.get(r.partId) ?? null, colorName: colors.get(r.colorId) ?? null,
    known: { part: parts.has(r.partId), color: colors.has(r.colorId) },
  }));
}

async function replaceBom(tx: Tx, releaseId: string, rows: BomRow[], source: 'csv' | 'model' | 'manual') {
  await tx.query('DELETE FROM part_requirements WHERE release_id = $1', [releaseId]);
  if (!rows.length) return;
  await tx.query(
    `INSERT INTO part_requirements (release_id, part_id, color_id, quantity, optional, notes, source)
     SELECT $1, * FROM unnest($2::text[], $3::int[], $4::int[], $5::bool[], $6::text[], $7::text[])`,
    [releaseId, rows.map((r) => r.partId), rows.map((r) => r.colorId), rows.map((r) => r.quantity),
     rows.map((r) => r.optional), rows.map((r) => r.notes), rows.map(() => source)]);
}

export async function computeDiff(tx: Tx, oldId: string, newId: string) {
  const content = async (rid: string) => ({
    bom: (await tx.query('SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = $1', [rid])).rows
      .map((r) => ({ partId: r.part_id, colorId: r.color_id, quantity: r.quantity, optional: r.optional })),
    instructions: (await tx.query(
      `SELECT a.content_hash, i.page_count, a.original_filename FROM instruction_assets i JOIN assets a ON a.id = i.asset_id
        WHERE i.release_id = $1 ORDER BY i.sort_order`, [rid])).rows,
    model: (await tx.query('SELECT a.content_hash FROM model_assets m JOIN assets a ON a.id = m.asset_id WHERE m.release_id = $1', [rid])).rows[0],
    version: (await tx.query('SELECT version FROM creation_releases WHERE id = $1', [rid])).rows[0]?.version,
  });
  const [a, b] = [await content(oldId), await content(newId)];
  const hashes = (x: typeof a) => x.instructions.map((i: any) => i.content_hash).join(',');
  return {
    from: a.version, to: b.version,
    bom: diffBom(a.bom, b.bom),
    instructions: {
      changed: hashes(a) !== hashes(b),
      pagesBefore: a.instructions.reduce((s: number, i: any) => s + i.page_count, 0),
      pagesAfter: b.instructions.reduce((s: number, i: any) => s + i.page_count, 0),
    },
    model: { changed: (a.model?.content_hash ?? null) !== (b.model?.content_hash ?? null), before: !!a.model, after: !!b.model },
  };
}

export async function buildRoutes(app: FastifyInstance, ctx: AppContext) {
  const { db, store, ldraw } = ctx;

  // ------------------------------------------------------------- release detail
  app.get('/releases/:id', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, req.actor, rel);
      // Child rows come through RLS; file metadata is read on the service path because the files
      // themselves are private assets (visitors never get raw asset access, only the gated endpoints).
      const instrRows = (await tx.query('SELECT * FROM instruction_assets WHERE release_id = $1 ORDER BY sort_order', [id])).rows;
      const modelRow = (await tx.query('SELECT * FROM model_assets WHERE release_id = $1', [id])).rows[0];
      const meta = new Map((await db.asService((s) => s.query(
        'SELECT id, original_filename, mime, byte_size FROM assets WHERE id = ANY($1)',
        [[...instrRows.map((r) => r.asset_id), ...(modelRow ? [modelRow.asset_id] : [])]]))).rows.map((a) => [a.id, a]));
      const instructions = instrRows.map((i) => ({ ...i, ...meta.get(i.asset_id), id: i.id })).map((r) => ({
        id: r.id, assetId: r.asset_id, format: r.format, pageCount: r.page_count, sortOrder: r.sort_order,
        filename: r.original_filename, byteSize: Number(r.byte_size),
        fileUrl: perm.instructions ? `/api/v1/releases/${id}/instructions/${r.id}/file` : null,
        previewUrl: perm.instructions && r.format === 'image' ? mediaUrlForInstruction(id, r.id) : null,
      }));
      const m = modelRow ? { ...modelRow, original_filename: meta.get(modelRow.asset_id)?.original_filename } : undefined;
      const bom = await bomRows(tx, id);
      const readiness = (await tx.query('SELECT * FROM readiness_checks WHERE release_id = $1', [id])).rows.map(mapCheck);
      const prev = (await tx.query(
        `SELECT id FROM creation_releases WHERE creation_id = $1 AND id <> $2 AND status IN ('published', 'paused')
          AND created_at < $3 ORDER BY created_at DESC LIMIT 1`, [rel.creation_id, id, rel.created_at])).rows[0];
      const storedDiff = prev
        ? (await tx.query('SELECT diff_summary FROM release_diffs WHERE old_release_id = $1 AND new_release_id = $2', [prev.id, id])).rows[0]?.diff_summary
        : null;
      return {
        release: mapRelease(rel),
        creation: { id: rel.creation_id, slug: rel.creation_slug, title: rel.creation_title },
        viewer: { canEdit: rel.owner_id === req.actor.userId && rel.status === 'draft', isStaff: isStaff(req.actor) },
        permissions: { downloadInstructions: perm.instructions, view3d: perm.model && !!m?.packed_key },
        instructions,
        model: m ? {
          id: m.id, format: m.format, filename: m.original_filename, parseState: m.parse_state, parseError: m.parse_error,
          stats: m.stats, viewer: m.packed_key && perm.model ? `/api/v1/releases/${id}/model/packed` : null,
        } : null,
        bom: {
          rows: bom,
          summary: {
            lines: bom.length,
            required: bom.filter((r) => !r.optional).reduce((s, r) => s + r.quantity, 0),
            optional: bom.filter((r) => r.optional).reduce((s, r) => s + r.quantity, 0),
            unknown: bom.filter((r) => !r.known.part || !r.known.color).length,
          },
        },
        readiness,
        previousReleaseId: prev?.id ?? null,
        diff: storedDiff ?? null,
      };
    });
  });

  // ------------------------------------------------------------- attach files (draft only; trigger enforces)
  app.post('/releases/:id/assets', async (req, reply) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(AttachBody, req.body);
    const result = await db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      const asset = (await tx.query("SELECT * FROM assets WHERE id = $1 AND owner_id = $2 AND status = 'ready'", [body.assetId, actor.userId])).rows[0];
      if (!asset || asset.purpose !== body.kind) throw new HttpError(422, 'invalid_asset', body.kind === 'model' ? '모델 용도로 올린 파일이 아닙니다.' : '설명서 용도로 올린 파일이 아닙니다.');
      if (body.kind === 'instructions') {
        const { rows } = await tx.query(
          `INSERT INTO instruction_assets (release_id, asset_id, format, page_count, sort_order)
           VALUES ($1, $2, $3, $4, (SELECT coalesce(max(sort_order) + 1, 0) FROM instruction_assets WHERE release_id = $1)) RETURNING id`,
          [id, asset.id, asset.mime === 'application/pdf' ? 'pdf' : 'image', asset.page_count ?? 1]);
        await audit(tx, { actorId: actor.userId, action: 'release.instructions_attached', objectType: 'release', objectId: id, metadata: { assetId: asset.id } });
        return { kind: 'instructions', id: rows[0].id };
      }
      // Model: parse on the server; failures are recorded, not fatal (viewer falls back to images).
      const format = extensionOf(asset.original_filename) as 'ldr' | 'mpd' | 'io';
      let parseState = 'unsupported', parseError: string | null = null, stats = {}, extracted: unknown[] = [], packedKey: string | null = null;
      if (format !== 'io') {
        try {
          const text = (await store.get(asset.storage_key)).toString('utf8');
          const parsed = parseLDraw(text);
          parseState = 'parsed';
          extracted = parsed.bom;
          stats = { ...parsed.stats, submodels: parsed.submodels.length };
          if (ldraw) {
            const packed = await ldraw.pack(text, parsed.mainName, parsed.references);
            packedKey = `${asset.storage_key}.packed.mpd`;
            await store.put(packedKey, Buffer.from(packed.text, 'utf8'));
            stats = { ...stats, packedFiles: packed.files, missingLibraryFiles: packed.missing.slice(0, 50) };
          }
        } catch (err) {
          parseState = 'failed';
          parseError = err instanceof LDrawParseError ? err.message : '모델을 해석하지 못했습니다.';
        }
      } else {
        parseError = 'BrickLink Studio(.io) 파일은 보관만 하고 자동 분석하지 않습니다. LDraw(.ldr/.mpd)로 내보내 주세요.';
      }
      await tx.query('DELETE FROM model_assets WHERE release_id = $1', [id]);
      const { rows } = await tx.query(
        `INSERT INTO model_assets (release_id, asset_id, format, parse_state, parse_error, stats, extracted_bom, packed_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [id, asset.id, format, parseState, parseError, JSON.stringify(stats), JSON.stringify(extracted), packedKey]);
      await audit(tx, { actorId: actor.userId, action: 'release.model_attached', objectType: 'release', objectId: id, metadata: { assetId: asset.id, parseState } });
      return { kind: 'model', id: rows[0].id, parseState, parseError, stats };
    });
    return reply.status(201).send(result);
  });

  app.delete('/releases/:id/assets/:rowId', async (req) => {
    const actor = requireUser(req);
    const { id, rowId } = parse(RowParam, req.params);
    return db.asActor(actor, async (tx) => {
      const a = await tx.query('DELETE FROM instruction_assets WHERE id = $1 AND release_id = $2', [rowId, id]);
      const b = a.rowCount ? a : await tx.query('DELETE FROM model_assets WHERE id = $1 AND release_id = $2', [rowId, id]);
      if (!b.rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'release.asset_detached', objectType: 'release', objectId: id, metadata: { rowId } });
      return { ok: true };
    });
  });

  // ------------------------------------------------------------- BOM
  app.get('/releases/:id/bom', async (req, reply) => {
    const { id } = parse(IdParam, req.params);
    const { format } = parse(BomQuery, req.query);
    return db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const rows = await bomRows(tx, id);
      if (format === 'csv') {
        return reply
          .header('Content-Type', 'text/csv; charset=utf-8')
          .header('Content-Disposition', `attachment; filename="bom-${rel.creation_slug}-v${rel.version}.csv"`)
          .send('﻿' + toCsv(rows));
      }
      return { releaseId: id, version: rel.version, rows };
    });
  });

  app.put('/releases/:id/bom', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(BomPut, req.body);
    const { rows, errors } = validateRows(body.rows.map((r, i) => ({ ...r, line: i + 1 })));
    if (errors.length) throw new HttpError(422, 'bom_invalid', '부품표에 고칠 곳이 있습니다.', { errors });
    return db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      await replaceBom(tx, id, rows, 'manual');
      await audit(tx, { actorId: actor.userId, action: 'release.bom_saved', objectType: 'release', objectId: id, metadata: { source: 'manual', lines: rows.length } });
      return { rows: await bomRows(tx, id) };
    });
  });

  /** Preview first, then apply (S2 §7 "적용 전 미리보기"). */
  app.post('/releases/:id/bom/import', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(ImportBody, req.body);
    return db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      let parsed: { rows: BomRow[]; errors: BomIssue[] };
      if (body.source === 'csv') {
        if (!body.csv) throw new HttpError(400, 'bad_request', 'CSV 내용이 필요합니다.');
        parsed = rowsFromCsv(body.csv);
      } else {
        const m = (await tx.query('SELECT parse_state, extracted_bom FROM model_assets WHERE release_id = $1', [id])).rows[0];
        if (!m || m.parse_state !== 'parsed') throw new HttpError(422, 'no_parsed_model', '자동 추출할 수 있는 모델이 없습니다.');
        parsed = validateRows((m.extracted_bom as BomRow[]).map((r) => ({ ...r, optional: false, notes: '' })));
      }
      const current = (await tx.query('SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = $1', [id])).rows
        .map((r) => ({ partId: r.part_id, colorId: r.color_id, quantity: r.quantity, optional: r.optional }));
      const rows = await annotate(tx, parsed.rows);
      const preview = {
        source: body.source, rows, errors: parsed.errors,
        unknown: rows.filter((r) => !r.known.part || !r.known.color).map((r) => ({ partId: r.partId, colorId: r.colorId })),
        diff: diffBom(current, parsed.rows),
        applied: false,
      };
      if (!body.apply) return preview;
      if (parsed.errors.length) throw new HttpError(422, 'bom_invalid', '오류가 있는 행을 고친 뒤 적용해 주세요.', { errors: parsed.errors });
      await replaceBom(tx, id, parsed.rows, body.source);
      await audit(tx, { actorId: actor.userId, action: 'release.bom_saved', objectType: 'release', objectId: id, metadata: { source: body.source, lines: parsed.rows.length } });
      return { ...preview, applied: true };
    });
  });

  // ------------------------------------------------------------- readiness
  const readiness = (tx: Tx, id: string) =>
    tx.query('SELECT * FROM readiness_checks WHERE release_id = $1', [id]).then((r) => r.rows.map(mapCheck));

  app.get('/releases/:id/readiness', async (req) => {
    const { id } = parse(IdParam, req.params);
    return db.asActor(req.actor, async (tx) => { await loadRelease(tx, id); return { items: await readiness(tx, id) }; });
  });

  app.post('/releases/:id/validate', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    await db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId && !isStaff(actor)) throw notFound();
    });
    // Synchronous for now (small files); the interface stays the same when moved to a job queue.
    await db.asService((tx) => refreshReadiness(ctx, tx, id));
    return db.asActor(actor, async (tx) => ({ items: await readiness(tx, id) }));
  });

  app.post('/releases/:id/submit-review', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    await db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
    });
    await db.asService((tx) => refreshReadiness(ctx, tx, id));
    return db.asActor(actor, async (tx) => {
      // Trigger creation_releases_requirements rejects missing instructions / BOM / integrity atomically.
      const { rows } = await tx.query("UPDATE creation_releases SET status = 'in_review' WHERE id = $1 RETURNING *", [id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'release.status_changed', objectType: 'release', objectId: id, metadata: { from: 'draft', to: 'in_review' } });
      return { release: mapRelease(rows[0]), readiness: await readiness(tx, id) };
    });
  });

  // Creator self-report of a physical build (kept distinct from staff review).
  app.post('/releases/:id/physical-evidence', async (req) => {
    const actor = requireUser(req);
    const { id } = parse(IdParam, req.params);
    const body = parse(EvidenceBody, req.body);
    await db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      const a = await tx.query("SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND purpose = 'build_evidence' AND status = 'ready'", [body.assetId, actor.userId]);
      if (!a.rows[0]) throw new HttpError(422, 'invalid_asset', '실물 완성 사진(증빙 용도)을 먼저 올려 주세요.');
      await audit(tx, { actorId: actor.userId, action: 'release.physical_evidence_submitted', objectType: 'release', objectId: id, metadata: { assetId: body.assetId } });
    });
    await db.asService((tx) => tx.query(
      `INSERT INTO readiness_checks (release_id, kind, state, notes, evidence_asset_id, source, checked_at)
       VALUES ($1, 'physical_build', 'evidenced', $2, $3, 'creator', now())
       ON CONFLICT (release_id, kind) DO UPDATE SET state = 'evidenced', notes = EXCLUDED.notes,
         evidence_asset_id = EXCLUDED.evidence_asset_id, source = 'creator', reviewer_id = NULL, checked_at = now()`,
      [id, body.notes || '창작자가 실물 완성 사진을 제출했습니다 (운영 검토 전).', body.assetId]));
    return db.asActor(actor, async (tx) => ({ items: await readiness(tx, id) }));
  });

  // Staff verdicts on the human-owned checks.
  app.patch('/admin/releases/:id/readiness/:kind', async (req) => {
    const actor = requireRole(req, 'moderator', 'admin');
    const { id, kind } = parse(KindParam, req.params);
    const body = parse(StaffCheck, req.body);
    if (!['instructions_consistency', 'physical_build'].includes(kind)) {
      throw new HttpError(422, 'system_check', '이 항목은 시스템 검사로만 갱신됩니다.');
    }
    return db.asActor(actor, async (tx) => {
      await loadRelease(tx, id);
      const { rows } = await tx.query(
        `INSERT INTO readiness_checks (release_id, kind, state, notes, source, reviewer_id, checked_at)
         VALUES ($1, $2, $3, $4, 'staff', $5, now())
         ON CONFLICT (release_id, kind) DO UPDATE SET state = EXCLUDED.state, notes = EXCLUDED.notes, source = 'staff',
           reviewer_id = EXCLUDED.reviewer_id, checked_at = now()
         RETURNING *`,
        [id, kind, body.state, body.notes, actor.userId]);
      await audit(tx, { actorId: actor.userId, action: 'readiness.reviewed', objectType: 'release', objectId: id, metadata: { kind, state: body.state, notes: body.notes } });
      return mapCheck(rows[0]);
    });
  });

  // ------------------------------------------------------------- gated downloads (S2 §9: 권리 없는 첨부 차단)
  const deny = () => new HttpError(403, 'distribution_not_permitted', '이 자료는 배포 권리가 확인되지 않아 내려받을 수 없습니다.');

  app.get('/releases/:id/instructions/:rowId/file', async (req, reply: FastifyReply) => {
    const { id, rowId } = parse(RowParam, req.params);
    const row = await db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, req.actor, rel);
      if (!perm.instructions) throw perm.paid && !perm.entitled ? new HttpError(402, 'purchase_required', '구매한 사람만 볼 수 있는 유료 설명서예요.') : deny();
      const row = (await tx.query('SELECT asset_id FROM instruction_assets WHERE id = $1 AND release_id = $2', [rowId, id])).rows[0];
      // Opening a paid file counts as use of digital content (refund policy) — recorded per entitlement.
      if (row && perm.paid && !perm.privileged) {
        await tx.query(
          `INSERT INTO download_events (entitlement_id, instruction_id)
           SELECT id, $3 FROM entitlements WHERE buyer_id = $1 AND release_id = $2 AND state = 'active' LIMIT 1`,
          [req.actor.userId, id, rowId]);
      }
      return row;
    });
    if (!row) throw notFound();
    const asset = await db.asService(async (tx) => (await tx.query("SELECT * FROM assets WHERE id = $1 AND status = 'ready'", [row.asset_id])).rows[0]);
    if (!asset) throw notFound();
    const bytes = await store.get(asset.storage_key);
    const isPdf = asset.mime === 'application/pdf';
    return reply
      .header('Content-Type', asset.mime)
      .header('Content-Length', bytes.length)
      // PDFs are delivered as files and rendered by pdf.js in the page, never by the origin.
      .header('Content-Disposition', `${isPdf ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(asset.original_filename)}`)
      .header('Content-Security-Policy', "default-src 'none'; sandbox")
      .header('Cache-Control', 'private, max-age=300')
      .send(bytes);
  });

  app.get('/releases/:id/model/packed', async (req, reply: FastifyReply) => {
    const { id } = parse(IdParam, req.params);
    const key = await db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, req.actor, rel);
      if (!perm.model) throw deny();
      return (await tx.query('SELECT packed_key FROM model_assets WHERE release_id = $1', [id])).rows[0]?.packed_key as string | undefined;
    });
    if (!key) throw notFound();
    return reply.header('Content-Type', 'text/plain; charset=utf-8').header('Cache-Control', 'private, max-age=300').send(await store.get(key));
  });

  app.get('/ldraw/LDConfig.ldr', async (_req, reply) => {
    if (!ldraw) throw notFound();
    return reply.header('Content-Type', 'text/plain; charset=utf-8').header('Cache-Control', 'public, max-age=86400').send(await ldraw.readConfig());
  });

  // ------------------------------------------------------------- diffs (BLD-10)
  app.get('/releases/:id/diff', async (req) => {
    const { id } = parse(IdParam, req.params);
    const { against } = parse(DiffQuery, req.query);
    return db.asActor(req.actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const other = against
        ? await loadRelease(tx, against)
        : (await tx.query(
            `SELECT * FROM creation_releases WHERE creation_id = $1 AND id <> $2 AND created_at < $3 ORDER BY created_at DESC LIMIT 1`,
            [rel.creation_id, id, rel.created_at])).rows[0];
      if (!other) return { diff: null };
      if (other.creation_id !== rel.creation_id) throw new HttpError(422, 'different_creation', '같은 작품의 릴리즈끼리만 비교할 수 있어요.');
      // Both releases were authorised above; hashes/page counts are read on the service path.
      return { diff: await db.asService((s) => computeDiff(s, other.id, id)) };
    });
  });
}

const mediaUrlForInstruction = (releaseId: string, rowId: string) => `/api/v1/releases/${releaseId}/instructions/${rowId}/file`;
