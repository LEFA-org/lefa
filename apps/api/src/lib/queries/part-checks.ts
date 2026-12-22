// 부품 확인 (S3 · PT01 ~ PT07) — 읽기. 쓰기는 actions/part-checks.ts
// 줄 키는 모델의 LDraw 부품 · 원래 색(lineKey)이라 버전이 바뀌어도 같은 줄이면 창작자가 고른 것이 그대로 다시 쓰인다
import { and, desc, eq, gt, sql } from 'drizzle-orm';
import { analyticsEvents, partConditions, partOverrideEvents, partOverrides, projects, revisions, workPricePlans, type PartCondition } from '@lefa/db';
import type { Catalog } from '@lefa/pipeline/catalog';
import { db } from '../db';
import { catalog, colorInfo, partInfo } from '../parts/catalog';
import { blColours, catalogMatch, partOptions, resolveLine, type BlColour, type CheckReason, type CheckStatus, type Override, type PartOption } from '../parts/check';
import { BRICKLINK_TO_LDRAW } from '../parts/colors';
import { lineKey } from '../parts/colour-choice';
import { quickEstimateRows, type CalcContext, type Estimate, type LinePrice } from '../parts/estimate';
import { PRICE_BASIS, type PriceBasis } from '../parts/estimate-basis-config';
import { priceCondOf } from '../parts/price-cond';
import { refreshCooldownMin, refreshEndsAt } from '../parts/estimate-refresh';
import { fxRates } from '../parts/market';
import { buildThis } from './parts';
import { bom, type BomLine } from './project';

type Row = Record<string, unknown>;
const iso = (v: unknown) => new Date(v as string).toISOString();

/** 이 작품에서 창작자가 고른 것: 줄 키 → 고른 것 */
export async function overridesOf(projectId: string): Promise<Map<string, Override>> {
  const rows = await db.select().from(partOverrides).where(eq(partOverrides.projectId, projectId));
  return new Map(rows.map((r) => [lineKey(r.part, r.color), { item: r.item, blColor: r.blColor, originalItem: r.originalItem, originalColor: r.originalColor, decidedAt: r.decidedAt.toISOString() }]));
}

/** 가격 계산 설정 (D37): 작품 전체의 상태(새것 / 새것과 중고 포함 — 저장값 'used') + 줄마다 창작자가 직접 고른 것(줄 키 → 상태). 행이 없으면 새것 · 직접 고른 것 없음 */
export type PricePlan = { cond: PartCondition; own: Map<string, PartCondition>; /** 작품에 저장한 가격 기준. 저장하지 않은 새 작품은 기본 기준 (0069가 기존 작품은 average로 채웠다) */ basis: PriceBasis };
export const DEFAULT_PLAN: PricePlan = { cond: 'new', own: new Map(), basis: PRICE_BASIS.default };
export async function pricePlanOf(projectId: string): Promise<PricePlan> {
  const [[plan], own] = await Promise.all([
    db.select({ cond: workPricePlans.cond, basis: workPricePlans.basis }).from(workPricePlans).where(eq(workPricePlans.projectId, projectId)),
    db.select().from(partConditions).where(eq(partConditions.projectId, projectId)),
  ]);
  return { cond: plan?.cond ?? 'new', own: new Map(own.map((r) => [lineKey(r.part, r.color), r.cond])), basis: plan?.basis ?? PRICE_BASIS.default };
}
/** 이 줄을 어느 상태로 칠까: 직접 고른 것 → 작품 전체 상태 */
export const condOf = (plan: PricePlan, key: string): PartCondition => plan.own.get(key) ?? plan.cond;

/** BrickLink 색 번호의 이름 (LDraw 쪽 이름으로) */
export const blColourName = (cat: Catalog, id: number | null) => (id === null ? null : BRICKLINK_TO_LDRAW[id] === undefined ? `BrickLink ${id}` : colorInfo(cat, BRICKLINK_TO_LDRAW[id]!).name);

/** 내보내기 파일의 줄 메모 (영어 — BrickLink에 올리는 파일이라 화면 언어를 따르지 않는다) */
const REASON_TEXT: Record<CheckReason, string> = {
  'colour-unknown': 'colour isn’t decided', 'colour-nomatch': 'colour has no BrickLink match', 'no-number': 'part has no BrickLink number in LDraw',
  renamed: 'part was renamed in LDraw', 'not-in-library': 'part isn’t in the LDraw library',
};
export const unconfirmedNote = (part: string, color: number, reasons: CheckReason[]) => `Unconfirmed: the creator hasn’t checked this line — ${reasons.map((r) => REASON_TEXT[r]).join('; ')} (LDraw ${part}/${color})`;

export type ExportLine = { key: string; part: string; name: string; color: number; colour: string; qty: number; item: string | null; blColor: number | null; status: CheckStatus; reasons: CheckReason[] };
/** 모든 내보내기 · 어림값이 쓰는 줄: BOM 줄마다 창작자가 고른 것 → 카탈로그 순으로 맞춘 BrickLink 번호 · 색과 상태 */
export async function checkedLines(projectId: string, lines: BomLine[]): Promise<{ cat: Catalog; overrides: Map<string, Override>; lines: ExportLine[] }> {
  const [cat, overrides] = await Promise.all([catalog(), overridesOf(projectId)]);
  const out = new Map<string, ExportLine>();
  for (const l of lines) {
    const key = lineKey(l.designation, l.color.code); const e = out.get(key);
    if (e) { e.qty += l.count; continue; } // 같은 부품 · 색이 두 줄이면 하나로
    const r = resolveLine(cat, l.designation, l.color.code, overrides.get(key));
    out.set(key, { key, part: l.designation.toLowerCase(), name: l.name, color: l.color.code, colour: l.color.name, qty: l.count, item: r.item, blColor: r.blColor, status: r.status, reasons: r.reasons });
  }
  return { cat, overrides, lines: [...out.values()] };
}

/** 값을 볼 줄 (창작자가 고른 번호 · 색으로). 저장된 상태 'used'는 "새것과 중고 포함"이라 'any'로 넘긴다 (lib/parts/price-cond) */
export const estimateLines = (lines: ExportLine[], plan: PricePlan = DEFAULT_PLAN) => lines.map((l) => ({ part: l.part, color: l.color, qty: l.qty, ...(priceCondOf(condOf(plan, l.key)) === 'any' ? { cond: 'any' as const } : {}), ...(l.status === 'checked' && l.item ? { bl: { itemId: l.item, color: l.blColor } } : {}) }));

export type CostEstimate = Estimate & { krw: { rate: number; date: string | null; from: 'ecb' | 'builtin' } | null };
/** 어림값 (PT04): USD 그대로, 한국어 화면이 쓸 원화 환율(구매 계획과 같은 ECB 환율)을 곁들인다. 캐시된 시세만 — 화면을 여는 것이 BrickLink를 부르지 않는다 */
export async function costEstimate(lines: ExportLine[], plan: PricePlan = DEFAULT_PLAN, ctx: CalcContext = {}): Promise<CostEstimate> {
  return (await costEstimateRows(lines, plan.basis, plan, ctx)).estimate; // 창작자가 정해 둔 기준 (저장 안 한 작품은 기본)
}
/** costEstimate + 줄마다의 시세 (lines와 같은 순서, Parts 탭 표) */
export async function costEstimateRows(lines: ExportLine[], basis: PriceBasis = PRICE_BASIS.default, plan: PricePlan = DEFAULT_PLAN, ctx: CalcContext = {}): Promise<{ estimate: CostEstimate; rows: LinePrice[] }> {
  // 작품 전체의 견적 (개인 재고를 뺀 것이 아니다) — 같은 계산 결과를 Studio · 공개 요약이 읽는다. 계획 쪽은 scope: 'plan'으로 부른다
  const { estimate: e, rows } = await quickEstimateRows(estimateLines(lines, plan), 'USD', basis, { scope: 'work', ...ctx });
  const fx = e.source ? await fxRates(e.source, true) : null;
  return { estimate: { ...e, krw: fx ? { rate: fx.rates.KRW, date: fx.date, from: fx.from } : null }, rows };
}

// ── Studio › Work › Parts (PT01 · PT02 · PT05 · PT06)

export type EditorLine = {
  key: string; part: string; name: string; colour: string; colorCode: number; rgb: string; qty: number;
  item: string | null; blColor: number | null; blColorName: string | null; status: CheckStatus; reasons: CheckReason[];
  /** 고를 수 있는 BrickLink 번호 (확인이 필요한 줄 · 못 찾은 줄 · 고른 줄만) */
  options: PartOption[];
  /** 고른 줄: 카탈로그가 처음에 맞춘 것 (고른 것과 다를 때) */
  was: { item: string | null; colour: string | null } | null;
  decidedAt: string | null;
  /** 내 부품과 견줘 아직 필요한 수 (Only what I still need) */
  need: number;
  /** 이 줄의 단가 · 줄 합계 (USD, 캐시된 시세만). 값이 없으면 null — 0이 아니다 */
  price: LinePrice;
  /** 이 줄의 상태(새것/중고) · 창작자가 이 줄을 직접 골랐나 (작품 전체 상태를 따르지 않는다) */
  cond: PartCondition; picked: boolean;
};
export type GoneLine = { key: string; part: string; name: string; colour: string; item: string; decidedAt: string };
export type HistoryItem = { at: string; kind: 'set' | 'undo'; name: string; toItem: string | null; toColour: string | null; fromItem: string | null; fromColour: string | null } | { at: string; kind: 'version'; version: number; source: 'litor' | 'web_upload' };
export type VersionState = {
  source: 'litor' | 'web_upload'; fileName: string;
  current: { id: string; number: number; at: string } | null;
  /** 현재보다 새 버전 (올리는 중 · 실패 · 아직 현재로 정하지 않음) */
  newer: { id: string; number: number; status: 'uploaded' | 'converting' | 'ready' | 'failed'; source: 'litor' | 'web_upload'; progress: { stage: string; pct: number } | null; failure: { step: string; message: string } | null;
    diff: { added: number; removed: number; check: number; kept: number; keptOf: number } | null } | null;
};
export type PartsEditor = {
  number: number; readAt: string; pieces: number; unique: number;
  counts: Record<CheckStatus, number>;
  lines: EditorLine[]; gone: GoneLine[]; history: HistoryItem[]; colours: BlColour[];
  estimate: CostEstimate;
  /** 가격 계산 설정 (D37): 작품 전체 상태('used' = 새것과 중고 포함)와 줄마다 직접 고른 수 */
  plan: { cond: PartCondition; picked: number };
  /** 시세 새로고침을 다시 할 수 있는 가장 이른 시각 (ISO). 지금 해도 되면 null */
  refreshAt: string | null;
  /** 새로고침 간격(분) — 문구에 쓴다. 간격을 바꾸면 문구가 따라간다 */ refreshEveryMin: number;
  /** 방문자가 지난 30일(UTC 날짜 — Analytics와 같은 기준)에 이 목록을 내려받은 수 (parts_exported) */
  exports30d: number;
};

/** 이 작품의 버전 상태 (PT05): 지금 버전과 그보다 새 버전 */
export async function versionState(projectId: string, currentId: string | null): Promise<VersionState | null> {
  const rows = await db.select().from(revisions).where(eq(revisions.projectId, projectId)).orderBy(desc(revisions.number));
  if (!rows.length) return null;
  const cur = rows.find((r) => r.id === currentId) ?? null;
  const n = rows.find((r) => !cur || r.number > cur.number) ?? null;
  let diff: NonNullable<VersionState['newer']>['diff'] = null;
  if (n && cur && n.status === 'ready') {
    const [a, b, overrides, cat] = await Promise.all([bom(cur.id).catch(() => null), bom(n.id).catch(() => null), overridesOf(projectId), catalog()]);
    if (a && b) {
      const before = new Set(a.lines.map((l) => lineKey(l.designation, l.color.code))); const after = new Set(b.lines.map((l) => lineKey(l.designation, l.color.code)));
      diff = { added: [...after].filter((k) => !before.has(k)).length, removed: [...before].filter((k) => !after.has(k)).length,
        check: b.lines.filter((l) => !overrides.has(lineKey(l.designation, l.color.code)) && catalogMatch(cat, l.designation, l.color.code).status === 'check').length,
        kept: [...overrides.keys()].filter((k) => after.has(k)).length, keptOf: overrides.size };
    }
  }
  const head = cur ?? rows[0]!;
  return {
    source: head.source, fileName: head.sourceFileName, current: cur ? { id: cur.id, number: cur.number, at: cur.createdAt.toISOString() } : null,
    newer: n && n.id !== cur?.id ? { id: n.id, number: n.number, status: n.status, source: n.source, progress: n.progress ? { stage: n.progress.stage, pct: n.progress.pct } : null, failure: n.failure ? { step: n.failure.step, message: n.failure.message } : null, diff } : null,
  };
}

/** Parts 탭 (주인만 부른다). 지금 버전이 없거나 읽을 수 없으면 null — 상태는 versionState로 */
export async function partsEditor(ownerId: string, projectId: string, revisionId: string | null, basis: PriceBasis = PRICE_BASIS.default): Promise<PartsEditor | null> {
  if (!revisionId) return null;
  const [rv] = await db.execute(sql`select number, created_at from revisions where id = ${revisionId} and status = 'ready'`) as unknown as Row[];
  const b = rv ? await bom(revisionId).catch(() => null) : null;
  if (!rv || !b) return null;
  const [{ cat, overrides, lines }, mine, events, versions, [ex]] = await Promise.all([
    checkedLines(projectId, b.lines), buildThis(ownerId, revisionId).catch(() => null),
    db.select().from(partOverrideEvents).where(eq(partOverrideEvents.projectId, projectId)).orderBy(desc(partOverrideEvents.createdAt)).limit(20),
    db.select({ number: revisions.number, source: revisions.source, at: revisions.createdAt }).from(revisions).where(and(eq(revisions.projectId, projectId), eq(revisions.status, 'ready'), gt(revisions.number, 1))).orderBy(desc(revisions.createdAt)).limit(5),
    db.select({ n: sql<number>`count(*)::int` }).from(analyticsEvents).where(and(eq(analyticsEvents.kind, 'parts_exported'), eq(analyticsEvents.targetKind, 'project'), eq(analyticsEvents.targetId, projectId), sql`${analyticsEvents.day} > to_char((now() at time zone 'utc') - interval '30 days', 'YYYY-MM-DD')`)),
  ]);
  const rgb = new Map(b.lines.map((l) => [lineKey(l.designation, l.color.code), l.color.rgb]));
  const [plan, refreshEnd] = await Promise.all([pricePlanOf(projectId), refreshEndsAt(projectId)]);
  const { estimate, rows: prices } = await costEstimateRows(lines, basis, plan, { revisionId });
  const priceOf = new Map(lines.map((l, i) => [l.key, prices[i]!]));
  const out: EditorLine[] = lines.map((l) => {
    const o = overrides.get(l.key); const m = o ? catalogMatch(cat, l.part, l.color) : null;
    const was = o && (o.originalItem !== o.item || o.originalColor !== o.blColor) ? { item: o.originalItem, colour: blColourName(cat, o.originalColor) } : null;
    return { key: l.key, part: l.part, name: l.name, colour: l.colour, colorCode: l.color, rgb: rgb.get(l.key) ?? '#888888', qty: l.qty, item: l.item, blColor: l.blColor, blColorName: blColourName(cat, l.blColor),
      status: l.status, reasons: m?.reasons ?? l.reasons, options: l.status === 'matched' ? [] : partOptions(cat, l.part), was, decidedAt: o?.decidedAt ?? null, need: mine?.rows.get(l.key)?.missing ?? l.qty, price: priceOf.get(l.key)!, cond: condOf(plan, l.key), picked: plan.own.has(l.key) };
  });
  // 확인할 줄 먼저 (못 찾은 줄 → 고른 줄 → 맞은 줄), 같은 무리 안에서는 많이 쓰인 순
  const rank: Record<CheckStatus, number> = { check: 0, missing: 1, checked: 2, matched: 3 };
  out.sort((a, c) => rank[a.status] - rank[c.status] || c.qty - a.qty || a.name.localeCompare(c.name));
  const keys = new Set(out.map((l) => l.key));
  const gone: GoneLine[] = [...overrides].filter(([k]) => !keys.has(k)).map(([k, o]) => { const [part, color] = [k.slice(0, k.lastIndexOf(':')), Number(k.slice(k.lastIndexOf(':') + 1))];
    return { key: k, part, name: partInfo(cat, part).name, colour: colorInfo(cat, color).name, item: o.item, decidedAt: o.decidedAt }; });
  const nameOf = (part: string) => b.lines.find((l) => l.designation.toLowerCase() === part)?.name ?? partInfo(cat, part).name;
  const history: HistoryItem[] = [
    ...events.map((e) => ({ at: e.createdAt.toISOString(), kind: e.action, name: nameOf(e.part), toItem: e.toItem, toColour: blColourName(cat, e.toColor), fromItem: e.fromItem, fromColour: blColourName(cat, e.fromColor) })),
    ...versions.map((v) => ({ at: v.at.toISOString(), kind: 'version' as const, version: v.number, source: v.source })),
  ].sort((a, c) => c.at.localeCompare(a.at)).slice(0, 12);
  const counts = { matched: 0, check: 0, missing: 0, checked: 0 } as Record<CheckStatus, number>;
  for (const l of out) counts[l.status]++;
  return { number: rv.number as number, readAt: iso(rv.created_at), pieces: b.total, unique: out.length, counts, lines: out, gone, history, colours: blColours(cat), estimate, plan: { cond: plan.cond, picked: [...plan.own.keys()].filter((k) => keys.has(k)).length }, refreshAt: refreshEnd ? refreshEnd.toISOString() : null, refreshEveryMin: refreshCooldownMin(), exports30d: ex?.n ?? 0 };
}

// ── 공개 작품 페이지 › Parts (PT07): 방문자에게는 고친 방법이 아니라 결과만 — 확인 안 됨 · 못 찾음 · 창작자가 확인함

export type PublicCheck = { state: 'unconfirmed' | 'missing' | 'checked'; reasons: CheckReason[]; /** 번호가 불확실할 때 후보 (Could be 3648a or 3648b) */ could: string[] };
export type PublicChecks = { lines: Record<string, PublicCheck>; unconfirmed: number; missing: number; checked: number; estimate: CostEstimate };
export async function publicChecks(projectId: string, bomLines: BomLine[]): Promise<PublicChecks> {
  const { cat, lines } = await checkedLines(projectId, bomLines);
  const out: Record<string, PublicCheck> = {}; let unconfirmed = 0, missing = 0, checked = 0;
  for (const l of lines) {
    if (l.status === 'matched') continue;
    const state = l.status === 'check' ? 'unconfirmed' : l.status;
    if (state === 'unconfirmed') unconfirmed++; else if (state === 'missing') missing++; else checked++;
    const partUnsure = l.reasons.some((r) => r === 'no-number' || r === 'renamed');
    out[l.key] = { state, reasons: state === 'checked' ? [] : l.reasons, could: state === 'unconfirmed' && partUnsure ? partOptions(cat, l.part).map((o) => o.item) : [] };
  }
  return { lines: out, unconfirmed, missing, checked, estimate: await costEstimate(lines, await pricePlanOf(projectId)) };
}

/** 지금 버전에서 창작자가 아직 확인하지 않은 줄 수와 전체 줄 수 (Analytics AN02 · AN06 "Lines that need a check: 4 of 318"). 목록이 없으면 null */
export async function linesNeedingCheck(projectId: string): Promise<{ need: number; total: number } | null> {
  const [p] = await db.select({ rev: projects.currentRevisionId }).from(projects).where(eq(projects.id, projectId));
  const b = p?.rev ? await bom(p.rev).catch(() => null) : null;
  if (!b) return null;
  const { lines } = await checkedLines(projectId, b.lines);
  return { need: lines.filter((l) => l.status === 'check').length, total: lines.length };
}
