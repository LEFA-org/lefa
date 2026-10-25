import { Inject, Injectable } from '@nestjs/common';
import { audit } from '../../audit.js';
import { computeDiff, loadRelease, mapRelease, permissions, stepGraphStatus } from '../../builds/access.js';
import { diffBom, rowsFromCsv, toCsv, validateRows, type BomIssue, type BomRow } from '../../builds/bom.js';
import { attachModel, attachStepGraph } from '../../builds/model.js';
import { mapCheck, refreshReadiness } from '../../builds/readiness.js';
import { APP_CONTEXT, type AppContext, isStaff, type User } from '../../core/context.js';
import type { Actor, Tx } from '../../db.js';
import { HttpError, notFound } from '../../errors.js';
import type { AttachInput, BomPutInput, EvidenceInput, ImportInput, StaffCheckInput } from './builds.schemas.js';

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

const readinessOf = (tx: Tx, id: string) =>
  tx.query('SELECT * FROM readiness_checks WHERE release_id = $1', [id]).then((r) => r.rows.map(mapCheck));

const instructionFileUrl = (releaseId: string, rowId: string) => `/api/v1/releases/${releaseId}/instructions/${rowId}/file`;

/** S2 §9: 권리 없는 첨부 차단. */
const deny = () => new HttpError(403, 'distribution_not_permitted', '이 자료는 배포 권리가 확인되지 않아 내려받을 수 없습니다.');

/** A file to send as-is, with the headers the controller sets. */
export interface FilePayload { bytes: Buffer; mime: string; filename: string }

@Injectable()
export class BuildsService {
  constructor(@Inject(APP_CONTEXT) private readonly ctx: AppContext) {}

  private get db() {
    return this.ctx.db;
  }

  // ------------------------------------------------------------- release detail
  detail(actor: Actor, id: string) {
    const db = this.db;
    return db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, actor, rel);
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
        fileUrl: perm.instructions ? instructionFileUrl(id, r.id) : null,
        previewUrl: perm.instructions && r.format === 'image' ? instructionFileUrl(id, r.id) : null,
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
        viewer: { canEdit: rel.owner_id === actor.userId && rel.status === 'draft', isStaff: isStaff(actor) },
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
        stepGraph: await stepGraphStatus(tx, id, perm.privileged),
      };
    });
  }

  // ------------------------------------------------------------- attach files (draft only; trigger enforces)
  attach(actor: User, id: string, body: AttachInput) {
    return this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      const asset = (await tx.query("SELECT * FROM assets WHERE id = $1 AND owner_id = $2 AND status = 'ready'", [body.assetId, actor.userId])).rows[0];
      if (!asset || asset.purpose !== body.kind) throw new HttpError(422, 'invalid_asset', body.kind === 'model' ? '모델 용도로 올린 파일이 아닙니다.' : body.kind === 'step_graph' ? '단계 데이터 용도로 올린 파일이 아닙니다.' : '설명서 용도로 올린 파일이 아닙니다.');
      if (body.kind === 'instructions') {
        const { rows } = await tx.query(
          `INSERT INTO instruction_assets (release_id, asset_id, format, page_count, sort_order)
           VALUES ($1, $2, $3, $4, (SELECT coalesce(max(sort_order) + 1, 0) FROM instruction_assets WHERE release_id = $1)) RETURNING id`,
          [id, asset.id, asset.mime === 'application/pdf' ? 'pdf' : 'image', asset.page_count ?? 1]);
        await audit(tx, { actorId: actor.userId, action: 'release.instructions_attached', objectType: 'release', objectId: id, metadata: { assetId: asset.id } });
        return { kind: 'instructions', id: rows[0].id };
      }
      if (body.kind === 'step_graph') {
        const v = await attachStepGraph(this.ctx, tx, id, asset);
        await audit(tx, { actorId: actor.userId, action: 'release.step_graph_attached', objectType: 'release', objectId: id, metadata: { assetId: asset.id, state: v.state } });
        return { kind: 'step_graph', ...v };
      }
      // Model: parse on the server; failures are recorded, not fatal (viewer falls back to images).
      const m = await attachModel(this.ctx, tx, id, asset);
      await audit(tx, { actorId: actor.userId, action: 'release.model_attached', objectType: 'release', objectId: id, metadata: { assetId: asset.id, parseState: m.parseState } });
      return { kind: 'model', id: m.id, parseState: m.parseState, parseError: m.parseError, stats: m.stats };
    });
  }

  detach(actor: User, id: string, rowId: string) {
    return this.db.asActor(actor, async (tx) => {
      const a = await tx.query('DELETE FROM instruction_assets WHERE id = $1 AND release_id = $2', [rowId, id]);
      const b = a.rowCount ? a : await tx.query('DELETE FROM model_assets WHERE id = $1 AND release_id = $2', [rowId, id]);
      if (!a.rowCount && b.rowCount) {
        // The step graph was validated against this model; neither outlives it.
        await tx.query('DELETE FROM step_graph_assets WHERE release_id = $1', [id]);
        await tx.query('DELETE FROM model_snapshots WHERE release_id = $1', [id]);
      }
      if (!b.rowCount) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'release.asset_detached', objectType: 'release', objectId: id, metadata: { rowId } });
      return { ok: true };
    });
  }

  // ------------------------------------------------------------- BOM
  /** JSON rows, or a CSV file (with a UTF-8 BOM for spreadsheet apps) and its download name. */
  bom(actor: Actor, id: string, format: 'json' | 'csv') {
    return this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const rows = await bomRows(tx, id);
      if (format === 'csv') return { csv: '﻿' + toCsv(rows), filename: `bom-${rel.creation_slug}-v${rel.version}.csv` };
      return { json: { releaseId: id, version: rel.version, rows } };
    });
  }

  saveBom(actor: User, id: string, body: BomPutInput) {
    const { rows, errors } = validateRows(body.rows.map((r, i) => ({ ...r, line: i + 1 })));
    if (errors.length) throw new HttpError(422, 'bom_invalid', '부품표에 고칠 곳이 있습니다.', { errors });
    return this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      await replaceBom(tx, id, rows, 'manual');
      await audit(tx, { actorId: actor.userId, action: 'release.bom_saved', objectType: 'release', objectId: id, metadata: { source: 'manual', lines: rows.length } });
      return { rows: await bomRows(tx, id) };
    });
  }

  /** Preview first, then apply (S2 §7 "적용 전 미리보기"). */
  importBom(actor: User, id: string, body: ImportInput) {
    return this.db.asActor(actor, async (tx) => {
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
  }

  // ------------------------------------------------------------- readiness
  readiness(actor: Actor, id: string) {
    return this.db.asActor(actor, async (tx) => { await loadRelease(tx, id); return { items: await readinessOf(tx, id) }; });
  }

  async validate(actor: User, id: string) {
    await this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId && !isStaff(actor)) throw notFound();
    });
    // Synchronous for now (small files); the interface stays the same when moved to a job queue.
    await this.db.asService((tx) => refreshReadiness(this.ctx, tx, id));
    return this.db.asActor(actor, async (tx) => ({ items: await readinessOf(tx, id) }));
  }

  async submitReview(actor: User, id: string) {
    await this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
    });
    await this.db.asService((tx) => refreshReadiness(this.ctx, tx, id));
    return this.db.asActor(actor, async (tx) => {
      // Trigger creation_releases_requirements rejects missing instructions / BOM / integrity atomically.
      const { rows } = await tx.query("UPDATE creation_releases SET status = 'in_review' WHERE id = $1 RETURNING *", [id]);
      if (!rows[0]) throw notFound();
      await audit(tx, { actorId: actor.userId, action: 'release.status_changed', objectType: 'release', objectId: id, metadata: { from: 'draft', to: 'in_review' } });
      return { release: mapRelease(rows[0]), readiness: await readinessOf(tx, id) };
    });
  }

  /** Creator self-report of a physical build (kept distinct from staff review). */
  async physicalEvidence(actor: User, id: string, body: EvidenceInput) {
    await this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      if (rel.owner_id !== actor.userId) throw notFound();
      const a = await tx.query("SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND purpose = 'build_evidence' AND status = 'ready'", [body.assetId, actor.userId]);
      if (!a.rows[0]) throw new HttpError(422, 'invalid_asset', '실물 완성 사진(증빙 용도)을 먼저 올려 주세요.');
      await audit(tx, { actorId: actor.userId, action: 'release.physical_evidence_submitted', objectType: 'release', objectId: id, metadata: { assetId: body.assetId } });
    });
    await this.db.asService((tx) => tx.query(
      `INSERT INTO readiness_checks (release_id, kind, state, notes, evidence_asset_id, source, checked_at)
       VALUES ($1, 'physical_build', 'evidenced', $2, $3, 'creator', now())
       ON CONFLICT (release_id, kind) DO UPDATE SET state = 'evidenced', notes = EXCLUDED.notes,
         evidence_asset_id = EXCLUDED.evidence_asset_id, source = 'creator', reviewer_id = NULL, checked_at = now()`,
      [id, body.notes || '창작자가 실물 완성 사진을 제출했습니다 (운영 검토 전).', body.assetId]));
    return this.db.asActor(actor, async (tx) => ({ items: await readinessOf(tx, id) }));
  }

  /** Staff verdicts on the human-owned checks. */
  staffCheck(actor: User, id: string, kind: string, body: StaffCheckInput) {
    if (!['instructions_consistency', 'physical_build'].includes(kind)) {
      throw new HttpError(422, 'system_check', '이 항목은 시스템 검사로만 갱신됩니다.');
    }
    return this.db.asActor(actor, async (tx) => {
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
  }

  // ------------------------------------------------------------- gated downloads (S2 §9: 권리 없는 첨부 차단)
  async instructionFile(actor: Actor, id: string, rowId: string): Promise<FilePayload> {
    const row = await this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, actor, rel);
      if (!perm.instructions) throw perm.paid && !perm.entitled ? new HttpError(402, 'purchase_required', '구매한 사람만 볼 수 있는 유료 설명서예요.') : deny();
      const row = (await tx.query('SELECT asset_id FROM instruction_assets WHERE id = $1 AND release_id = $2', [rowId, id])).rows[0];
      // Opening a paid file counts as use of digital content (refund policy) — recorded per entitlement.
      if (row && perm.paid && !perm.privileged) {
        await tx.query(
          `INSERT INTO download_events (entitlement_id, instruction_id)
           SELECT id, $3 FROM entitlements WHERE buyer_id = $1 AND release_id = $2 AND state = 'active' LIMIT 1`,
          [actor.userId, id, rowId]);
      }
      return row;
    });
    if (!row) throw notFound();
    const asset = await this.db.asService(async (tx) => (await tx.query("SELECT * FROM assets WHERE id = $1 AND status = 'ready'", [row.asset_id])).rows[0]);
    if (!asset) throw notFound();
    return { bytes: await this.ctx.store.get(asset.storage_key), mime: asset.mime, filename: asset.original_filename };
  }

  async packedModel(actor: Actor, id: string): Promise<Buffer> {
    const key = await this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const perm = await permissions(tx, actor, rel);
      if (!perm.model) throw deny();
      return (await tx.query('SELECT packed_key FROM model_assets WHERE release_id = $1', [id])).rows[0]?.packed_key as string | undefined;
    });
    if (!key) throw notFound();
    return this.ctx.store.get(key);
  }

  async ldrawConfig(): Promise<string> {
    if (!this.ctx.ldraw) throw notFound();
    return this.ctx.ldraw.readConfig();
  }

  // ------------------------------------------------------------- diffs (BLD-10)
  diff(actor: Actor, id: string, against: string | undefined) {
    return this.db.asActor(actor, async (tx) => {
      const rel = await loadRelease(tx, id);
      const other = against
        ? await loadRelease(tx, against)
        : (await tx.query(
            `SELECT * FROM creation_releases WHERE creation_id = $1 AND id <> $2 AND created_at < $3 ORDER BY created_at DESC LIMIT 1`,
            [rel.creation_id, id, rel.created_at])).rows[0];
      if (!other) return { diff: null };
      if (other.creation_id !== rel.creation_id) throw new HttpError(422, 'different_creation', '같은 작품의 릴리즈끼리만 비교할 수 있어요.');
      // Both releases were authorised above; hashes/page counts are read on the service path.
      return { diff: await this.db.asService((s) => computeDiff(s, other.id, id)) };
    });
  }
}
