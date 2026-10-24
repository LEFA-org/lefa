import { createHash } from 'node:crypto';
import type { AppContext } from '../app.js';
import type { Tx } from '../db.js';
import { diffBom } from './bom.js';

export const READINESS_KINDS = [
  'file_integrity', 'bom_accuracy', 'instructions_consistency', 'physical_build', 'rights_scope', 'purchase_availability',
] as const;

interface CheckResult { state: string; notes: string; details?: Record<string, unknown> }

/**
 * Recomputes the system-owned readiness checks of a release (PRD S2 §6). Human-owned checks
 * (instructions consistency, physical build) are only initialised, never overwritten, and nothing
 * is ever auto-passed without evidence: missing data → unknown / unverified.
 * Runs on the service path; callers must have authorised access to the release first.
 */
export async function refreshReadiness(ctx: AppContext, tx: Tx, releaseId: string) {
  const rel = (await tx.query('SELECT r.*, c.id AS cid FROM creation_releases r JOIN creations c ON c.id = r.creation_id WHERE r.id = $1', [releaseId])).rows[0];
  if (!rel) return;
  const instr = (await tx.query(
    `SELECT i.*, a.status, a.content_hash, a.storage_key, a.original_filename FROM instruction_assets i JOIN assets a ON a.id = i.asset_id
      WHERE i.release_id = $1`, [releaseId])).rows;
  const model = (await tx.query(
    `SELECT m.*, a.status, a.content_hash, a.storage_key, a.original_filename FROM model_assets m JOIN assets a ON a.id = m.asset_id
      WHERE m.release_id = $1`, [releaseId])).rows[0];
  const bom = (await tx.query('SELECT part_id, color_id, quantity, optional FROM part_requirements WHERE release_id = $1', [releaseId])).rows
    .map((r) => ({ partId: r.part_id, colorId: r.color_id, quantity: r.quantity, optional: r.optional }));

  // ---- file integrity: every attached file is processed and its stored bytes still match the hash.
  const problems: string[] = [];
  for (const f of [...instr, ...(model ? [model] : [])]) {
    if (f.status !== 'ready' || !f.content_hash) { problems.push(`${f.original_filename}: 처리되지 않음`); continue; }
    try {
      const bytes = await ctx.store.get(f.storage_key);
      if (createHash('sha256').update(bytes).digest('hex') !== f.content_hash) problems.push(`${f.original_filename}: 해시 불일치`);
    } catch {
      problems.push(`${f.original_filename}: 저장소에서 찾을 수 없음`);
    }
  }
  const integrity: CheckResult = !instr.length
    ? { state: 'unknown', notes: '설명서가 아직 없습니다.' }
    : problems.length
      ? { state: 'fail', notes: problems.join(' / '), details: { problems } }
      : { state: 'pass', notes: `파일 ${instr.length + (model ? 1 : 0)}개 해시 확인`, details: { files: instr.length + (model ? 1 : 0) } };

  // ---- BOM accuracy: only comparable when a parsed model exists in the same release.
  let accuracy: CheckResult;
  if (!model) accuracy = { state: 'unknown', notes: '모델 파일이 없어 자동 비교할 수 없습니다.' };
  else if (model.parse_state !== 'parsed') accuracy = { state: 'unknown', notes: model.parse_state === 'unsupported' ? '이 모델 형식은 자동 분석을 지원하지 않습니다.' : '모델 분석에 실패했습니다.' };
  else if (!bom.length) accuracy = { state: 'unknown', notes: '부품표가 비어 있습니다.' };
  else {
    const d = diffBom(model.extracted_bom, bom);
    accuracy = d.identical
      ? { state: 'pass', notes: '모델에서 추출한 부품·색·수량 합계와 부품표가 일치합니다.' }
      : { state: 'fail', notes: `모델과 부품표가 다릅니다 (추가 ${d.added.length}, 누락 ${d.removed.length}, 수량 차이 ${d.changed.length}).`, details: d };
  }

  // ---- rights scope for distributing instructions.
  const rights = (await tx.query(
    `SELECT creation_has_scope($1, 'instructions_distribution') AS approved,
            EXISTS (SELECT 1 FROM rights_records r WHERE r.creation_id = $1 AND r.review_state IN ('submitted', 'needs_info')
                      AND coalesce((r.scope_json ->> 'instructions_distribution')::boolean, false)) AS pending`,
    [rel.cid])).rows[0];
  const rightsCheck: CheckResult = rights.approved
    ? { state: 'approved', notes: '설명서 배포 범위가 승인된 권리 기록이 있습니다.' }
    : rights.pending
      ? { state: 'review', notes: '설명서 배포 권리를 검토 중입니다.' }
      : { state: 'blocked', notes: '설명서 배포를 허락하는 승인된 권리 기록이 없습니다.' };

  const upsert = (kind: string, r: CheckResult) => tx.query(
    `INSERT INTO readiness_checks (release_id, kind, state, notes, details, source, checked_at)
     VALUES ($1, $2, $3, $4, $5, 'system', now())
     ON CONFLICT (release_id, kind) DO UPDATE SET state = EXCLUDED.state, notes = EXCLUDED.notes, details = EXCLUDED.details,
       source = 'system', checked_at = now(), reviewer_id = NULL`,
    [releaseId, kind, r.state, r.notes, JSON.stringify(r.details ?? {})]);
  const init = (kind: string, r: CheckResult) => tx.query(
    `INSERT INTO readiness_checks (release_id, kind, state, notes, source) VALUES ($1, $2, $3, $4, 'system')
     ON CONFLICT (release_id, kind) DO NOTHING`, [releaseId, kind, r.state, r.notes]);

  await upsert('file_integrity', integrity);
  await upsert('bom_accuracy', accuracy);
  await upsert('rights_scope', rightsCheck);
  await init('instructions_consistency', { state: 'unknown', notes: 'PDF 설명서는 자동으로 단계 일치를 검사하지 않습니다. 운영 검토 전에는 미확인입니다.' });
  await init('physical_build', { state: 'unverified', notes: '실물 완성 증빙이 아직 없습니다.' });
  await init('purchase_availability', { state: 'unknown', notes: '구매 가능성은 S3에서 지역·시점 스냅샷으로 제공합니다. 현재 재고를 보장하지 않습니다.' });
}

export function mapCheck(r: Record<string, any>) {
  return {
    kind: r.kind, state: r.state, notes: r.notes, details: r.details, source: r.source,
    reviewed: !!r.reviewer_id, checkedAt: r.checked_at, evidenceAssetId: r.evidence_asset_id,
  };
}
