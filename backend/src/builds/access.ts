import { isStaff } from '../core/context.js';
import type { Actor, Tx } from '../db.js';
import { notFound } from '../errors.js';
import { diffBom } from './bom.js';

// Release access, comparison and status, shared by every domain that shows or builds a release.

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

/** Smallest group whose numbers are shown; anything smaller is reported as "<5" (ECO-07). */
export const MIN_GROUP = 5;

/** Step graph status for a release as the viewer may see it (null = none uploaded). */
export async function stepGraphStatus(tx: Tx, releaseId: string, owner: boolean) {
  const g = (await tx.query('SELECT validation_state, errors, warnings, step_count, schema_version FROM step_graph_assets WHERE release_id = $1', [releaseId])).rows[0];
  if (!g) return null;
  return { state: g.validation_state as 'valid' | 'invalid', stepCount: g.step_count, schemaVersion: g.schema_version, warnings: g.warnings, ...(owner && { errors: g.errors }) };
}

export function mapRelease(r: Record<string, any>) {
  return {
    id: r.id, creationId: r.creation_id, version: r.version, status: r.status, changelog: r.changelog,
    manifest: r.manifest, createdAt: r.created_at, publishedAt: r.published_at,
  };
}

/**
 * "이 작품 만들어보기" availability (S1 §6: only when the S2 build package is complete), always with a
 * reason when unavailable. Readiness states are returned as-is — never collapsed into one badge.
 */
export async function buildInfo(tx: Tx, creationId: string) {
  const { rows } = await tx.query(
    `SELECT r.id, r.version,
            EXISTS (SELECT 1 FROM instruction_assets i WHERE i.release_id = r.id) AS has_instructions,
            EXISTS (SELECT 1 FROM part_requirements p WHERE p.release_id = r.id) AS has_bom,
            creation_has_scope(r.creation_id, 'instructions_distribution') AS distributable
       FROM creation_releases r WHERE r.creation_id = $1 AND r.status = 'published' ORDER BY r.published_at DESC LIMIT 1`,
    [creationId],
  );
  const r = rows[0];
  if (!r) return { available: false, reason: '아직 공개된 설명서 릴리즈가 없습니다.', releaseId: null, version: null, readiness: [], paid: false, entitled: false, listing: null };
  const readiness = (await tx.query('SELECT kind, state, source, reviewer_id FROM readiness_checks WHERE release_id = $1', [r.id])).rows
    .map((c) => ({ kind: c.kind, state: c.state, source: c.source, reviewed: !!c.reviewer_id }));
  const sale = (await tx.query(
    `SELECT release_is_paid($1) AS paid, has_entitlement($1) AS entitled,
            (SELECT json_build_object('id', l.id, 'priceMinor', l.price_minor, 'currency', l.currency, 'status', l.status)
               FROM listings l WHERE l.release_id = $1 AND l.status IN ('active', 'paused') ORDER BY l.created_at DESC LIMIT 1) AS listing`,
    [r.id])).rows[0];
  const base = {
    releaseId: r.id, version: r.version, readiness, paid: sale.paid as boolean, entitled: sale.entitled as boolean,
    listing: sale.listing ? { id: sale.listing.id, status: sale.listing.status, price: { status: 'confirmed', amount: Number(sale.listing.priceMinor), currency: sale.listing.currency } } : null,
  };
  if (!r.has_instructions || !r.has_bom) return { ...base, available: false, reason: '설명서와 부품표를 준비 중입니다.' };
  if (!r.distributable) return { ...base, available: false, reason: '설명서 배포 권리 확인이 끝나지 않았습니다.' };
  if (sale.paid && !sale.entitled && sale.listing?.status !== 'active') return { ...base, available: false, reason: '유료 설명서 판매가 잠시 중지됐어요.' };
  return { ...base, available: true, reason: null };
}
