import { z } from 'zod';
import { partIdOf, type PartUse } from '../ldraw/parse.js';
import { diffBom } from './bom.js';

/**
 * Step Graph (PRD S7 §5, ECO-02/04): Litor's ordered steps and part instances, checked against the
 * model file of the *same* release. Only a graph that matches the model step for step — and the BOM in
 * total — is ever shown as 3D steps; anything else stays "PDF only" with the reasons listed.
 * Instances follow Litor's wire form: parts by LDraw designation ("3001.dat"), never by catalog index.
 */
export const STEP_GRAPH_VERSIONS = ['1.0'] as const;

const StepGraphSchema = z.object({
  schema_version: z.string(),
  model_hash: z.string().regex(/^[0-9a-f]{64}$/),
  steps: z.array(z.object({
    id: z.number().int().nonnegative(),
    name: z.string().max(200).default(''),
    note: z.string().max(2000).default(''),
    camera: z.array(z.number()).length(6).optional(),
  })).min(1).max(5000),
  instances: z.array(z.object({
    id: z.number().int().nonnegative(),
    part: z.string().min(1).max(200),
    color: z.number().int(),
    step: z.number().int().nonnegative(),
    submodel: z.number().int().nonnegative().default(0),
  })).min(1).max(200000),
});

export interface StepIssue { code: string; message: string; step?: number }
/** Heuristic warnings always say what they cannot know (ECO-06 "한계와 불확실성 명시"). */
export interface StepWarning extends StepIssue { source: 'lefa' | 'litor'; limit: string }
export interface NormalizedStep { index: number; name: string; note: string; camera?: number[]; refs: number; parts: PartUse[] }

export const LARGE_STEP = 30;

const key = (p: { partId: string; colorId: number }) => `${p.partId}|${p.colorId}`;

export function validateStepGraph(
  raw: unknown,
  model: { hash: string; stepRefs: number[]; stepParts: PartUse[][] },
  requiredBom: PartUse[],
  knownParts: Set<string>,
): { state: 'valid' | 'invalid'; errors: StepIssue[]; warnings: StepWarning[]; normalized: { steps: NormalizedStep[] } | null; stepCount: number; schemaVersion: string } {
  const errors: StepIssue[] = [];
  const parsed = StepGraphSchema.safeParse(raw);
  if (!parsed.success) {
    return { state: 'invalid', errors: [{ code: 'schema', message: `단계 데이터 형식이 맞지 않아요: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` }], warnings: [], normalized: null, stepCount: 0, schemaVersion: String((raw as { schema_version?: unknown })?.schema_version ?? '') };
  }
  const g = parsed.data;
  if (!(STEP_GRAPH_VERSIONS as readonly string[]).includes(g.schema_version)) errors.push({ code: 'schema_version', message: `지원하지 않는 단계 데이터 버전이에요: ${g.schema_version}` });
  if (g.model_hash !== model.hash) errors.push({ code: 'model_hash', message: '단계 데이터가 이 릴리즈의 모델 파일과 다른 모델로 만들어졌어요.' });

  const stepIndex = new Map<number, number>();
  g.steps.forEach((s, i) => { if (stepIndex.has(s.id)) errors.push({ code: 'duplicate_step', message: `단계 id ${s.id}가 겹쳐요.` }); stepIndex.set(s.id, i); });
  const seen = new Set<number>();
  const perStep: Array<Map<string, number>> = g.steps.map(() => new Map());
  for (const inst of g.instances) {
    if (seen.has(inst.id)) { errors.push({ code: 'duplicate_instance', message: `부품 인스턴스 id ${inst.id}가 겹쳐요.` }); continue; }
    seen.add(inst.id);
    const at = stepIndex.get(inst.step);
    if (at === undefined) { errors.push({ code: 'unknown_step', message: `인스턴스 ${inst.id}가 없는 단계(${inst.step})를 가리켜요.` }); continue; }
    const k = key({ partId: partIdOf(inst.part), colorId: inst.color });
    perStep[at]!.set(k, (perStep[at]!.get(k) ?? 0) + 1);
  }
  if (g.steps.length !== model.stepParts.length) {
    errors.push({ code: 'step_count', message: `모델 파일의 단계(STEP) 수 ${model.stepParts.length}개와 단계 데이터의 ${g.steps.length}개가 달라요.` });
  } else {
    for (let i = 0; i < g.steps.length; i++) {
      const graph = [...perStep[i]!].map(([k, quantity]) => { const [partId, colorId] = k.split('|'); return { partId: partId!, colorId: Number(colorId), quantity }; });
      const d = diffBom(model.stepParts[i]!, graph);
      if (!d.identical) {
        errors.push({ code: 'step_mismatch', step: i + 1, message: `${i + 1}단계의 부품이 모델 파일과 달라요 (추가 ${d.added.length}, 누락 ${d.removed.length}, 수량 ${d.changed.length}).` });
        if (errors.length > 20) break;
      }
    }
  }
  const total = new Map<string, number>();
  for (const m of perStep) for (const [k, q] of m) total.set(k, (total.get(k) ?? 0) + q);
  const totalRows = [...total].map(([k, quantity]) => { const [partId, colorId] = k.split('|'); return { partId: partId!, colorId: Number(colorId), quantity }; });
  const bomDiff = diffBom(requiredBom, totalRows);
  if (!bomDiff.identical) errors.push({ code: 'bom', message: `단계 데이터의 부품 합계가 부품표와 달라요 (추가 ${bomDiff.added.length}, 누락 ${bomDiff.removed.length}, 수량 ${bomDiff.changed.length}).` });

  const steps: NormalizedStep[] = g.steps.map((s, i) => ({
    index: i + 1, name: s.name, note: s.note, ...(s.camera && { camera: s.camera }),
    refs: model.stepRefs[i] ?? 0, parts: model.stepParts[i] ?? [],
  }));
  const warnings: StepWarning[] = [];
  for (const s of steps) {
    const n = s.parts.reduce((sum, p) => sum + p.quantity, 0);
    if (n > LARGE_STEP) {
      warnings.push({ source: 'lefa', code: 'large_step', step: s.index, message: `${s.index}단계에 부품이 ${n}개 들어가요. 처음 조립하는 사람에게는 많을 수 있어요.`, limit: '부품 개수만 센 경험칙이에요. 크기·가려짐·배치 난이도는 보지 않아요.' });
    }
  }
  const unknown = [...new Set(totalRows.map((r) => r.partId).filter((p) => !knownParts.has(p)))];
  if (unknown.length) {
    warnings.push({ source: 'lefa', code: 'unknown_part', message: `카탈로그에 없는 부품 ${unknown.length}종: ${unknown.slice(0, 5).join(', ')}`, limit: '3D 화면에서 모양이 비어 보일 수 있어요. 부품의 실제 존재 여부는 판단하지 않아요.' });
  }
  return {
    state: errors.length ? 'invalid' : 'valid', errors, warnings,
    normalized: errors.length ? null : { steps }, stepCount: g.steps.length, schemaVersion: g.schema_version,
  };
}
