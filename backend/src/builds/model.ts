import type { AppContext } from '../core/context.js';
import type { Tx } from '../db.js';
import { extensionOf } from '../files/inspect.js';
import { LDrawParseError, parseLDraw } from '../ldraw/parse.js';
import { validateStepGraph } from './stepgraph.js';

/**
 * Attaches a model file to a draft release: parse on the server, pack for the viewer when the LDraw
 * library is available, and record the model snapshot (hash + parts per STEP) that step graphs are
 * checked against. Parse failures are recorded, not fatal (the release falls back to images/PDF).
 */
export async function attachModel(ctx: Pick<AppContext, 'store' | 'ldraw'>, tx: Tx, releaseId: string, asset: Record<string, any>) {
  const format = extensionOf(asset.original_filename) as 'ldr' | 'mpd' | 'io';
  let parseState = 'unsupported', parseError: string | null = null, stats = {}, extracted: unknown[] = [], packedKey: string | null = null;
  let steps: { refs: number[]; parts: unknown[] } | null = null;
  if (format !== 'io') {
    try {
      const text = (await ctx.store.get(asset.storage_key)).toString('utf8');
      const parsed = parseLDraw(text);
      parseState = 'parsed';
      extracted = parsed.bom;
      steps = { refs: parsed.stepRefs, parts: parsed.stepParts };
      stats = { ...parsed.stats, submodels: parsed.submodels.length };
      if (ctx.ldraw) {
        const packed = await ctx.ldraw.pack(text, parsed.mainName, parsed.references);
        packedKey = `${asset.storage_key}.packed.mpd`;
        await ctx.store.put(packedKey, Buffer.from(packed.text, 'utf8'));
        stats = { ...stats, packedFiles: packed.files, missingLibraryFiles: packed.missing.slice(0, 50) };
      }
    } catch (err) {
      parseState = 'failed';
      parseError = err instanceof LDrawParseError ? err.message : '모델을 해석하지 못했습니다.';
    }
  } else {
    parseError = 'BrickLink Studio(.io) 파일은 보관만 하고 자동 분석하지 않습니다. LDraw(.ldr/.mpd)로 내보내 주세요.';
  }
  await tx.query('DELETE FROM model_assets WHERE release_id = $1', [releaseId]);
  await tx.query('DELETE FROM model_snapshots WHERE release_id = $1', [releaseId]);
  // A new model invalidates any step graph that was checked against the old one.
  await tx.query('DELETE FROM step_graph_assets WHERE release_id = $1', [releaseId]);
  const { rows } = await tx.query(
    `INSERT INTO model_assets (release_id, asset_id, format, parse_state, parse_error, stats, extracted_bom, packed_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [releaseId, asset.id, format, parseState, parseError, JSON.stringify(stats), JSON.stringify(extracted), packedKey]);
  if (steps) {
    await tx.query('INSERT INTO model_snapshots (release_id, model_hash, step_refs, step_parts) VALUES ($1, $2, $3, $4)',
      [releaseId, asset.content_hash, steps.refs, JSON.stringify(steps.parts)]);
  }
  return { id: rows[0].id as string, parseState, parseError, stats, extracted };
}

/** Validates a step graph file against this release's model snapshot and BOM, and stores the verdict. */
export async function attachStepGraph(ctx: Pick<AppContext, 'store'>, tx: Tx, releaseId: string, asset: Record<string, any>) {
  const snap = (await tx.query('SELECT * FROM model_snapshots WHERE release_id = $1', [releaseId])).rows[0];
  if (!snap) return { state: 'invalid' as const, errors: [{ code: 'no_model', message: '단계 데이터를 확인하려면 먼저 같은 릴리즈에 LDraw 모델이 있어야 해요.' }], warnings: [], stepCount: 0, stored: false };
  let raw: unknown;
  try { raw = JSON.parse((await ctx.store.get(asset.storage_key)).toString('utf8')); } catch { raw = null; }
  const bom = (await tx.query('SELECT part_id, color_id, quantity FROM part_requirements WHERE release_id = $1 AND NOT optional', [releaseId])).rows
    .map((r) => ({ partId: r.part_id as string, colorId: r.color_id as number, quantity: r.quantity as number }));
  const parts = (snap.step_parts as Array<Array<{ partId: string }>>).flat().map((p) => p.partId);
  const known = new Set((await tx.query('SELECT id FROM parts WHERE id = ANY($1)', [parts])).rows.map((r) => r.id as string));
  const v = validateStepGraph(raw, { hash: snap.model_hash, stepRefs: snap.step_refs, stepParts: snap.step_parts }, bom, known);
  await tx.query('DELETE FROM step_graph_assets WHERE release_id = $1', [releaseId]);
  await tx.query(
    `INSERT INTO step_graph_assets (release_id, asset_id, schema_version, model_hash, validation_state, errors, warnings, normalized, step_count)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [releaseId, asset.id, v.schemaVersion || 'unknown', snap.model_hash, v.state, JSON.stringify(v.errors), JSON.stringify(v.warnings),
     v.normalized ? JSON.stringify(v.normalized) : null, v.stepCount]);
  return { state: v.state, errors: v.errors, warnings: v.warnings, stepCount: v.stepCount, stored: true };
}
