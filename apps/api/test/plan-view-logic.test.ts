// 구매 계획 화면(D38 S2)의 순수 계산: 금액 내역(단계 합 = 차이) · 표 줄(파일과 같은 키) · 파일 대조 · 확인한 항목만 내보내기
import { describe, expect, it } from 'vitest';
import type { Catalog } from '@lefa/pipeline/catalog';
import { costSteps, DEFAULT_PREFS, optimize, planFileSummary, planItems, planLeftOut, type Market, type PlanInput } from '../src/lib/parts/optimize';
import { amountOf, breakdownOf, modeOf, ownEffect, reconcile, rowsOf, wholeRowsOf } from '../src/lib/parts/plan-view.logic';

const cat: Catalog = {
  builtAt: '', colors: { 0: ['Black', '#000000'], 4: ['Red', '#FF0000'], 1: ['Blue', '#0000FF'] },
  parts: { '3001': ['Brick 2 x 4', '3001', null], '3023': ['Plate 1 x 2', '3023', null], '3069b': ['Tile 1 x 2', '3069b', null], '3829c01': ['Odd part', null, null] },
};
type Row = [unit: number, qty: number, lots?: number];
const market = (table: Record<string, Row | null>): Market => ({
  quote: (i, c, d) => { const k = `${i}:${c}:${d}`; if (!(k in table)) return undefined; const v = table[k]; return v ? { unit: v[0], min: null, qty: v[1], lots: v[2] ?? 10 } : null; },
  colors: () => undefined,
});
// 3001 빨강(BL 5), 3023 빨강, 3069b 빨강 — 새것은 비싸고 중고는 싸다
const M = market({ '3001:5:N': [100, 900], '3001:5:U': [60, 900], '3023:5:N': [20, 900], '3023:5:U': [10, 900], '3069b:5:N': [50, 900], '3069b:5:U': [30, 900] });
const input = (o: Partial<PlanInput> = {}): PlanInput => ({ lines: [], owned: [], ownedSubtracted: false, demand: new Map(), usage: null, prefs: { ...DEFAULT_PREFS }, cat, ...o });
const lines = [{ part: '3001', color: 4, qty: 10 }, { part: '3023', color: 4, qty: 20 }, { part: '3069b', color: 4, qty: 5, cond: 'used' as const }];
const owned = [{ part: '3001', color: 4, qty: 4 }];
const demand = new Map([['3001:4', 10], ['3023:4', 20], ['3069b:4', 5]]);

describe('금액 내역 (D38 S2 · PRD R4)', () => {
  const plan = () => { const i = input({ lines, owned, demand }); return { ...optimize(i, M), steps: costSteps(i, M) }; };
  it('단계 효과를 더하면 작품 전체에서 예상 부품가가 나온다 (같은 시세로 다시 계산)', () => {
    const p = plan(); const b = breakdownOf(p)!;
    expect(b).not.toBeNull();
    expect(b.whole).toBe(10 * 100 + 20 * 20 + 5 * 50); // 내 부품 없이 · 전부 새것
    expect(b.own).toBe(-4 * 100); // 내 부품 4개 = 새것 4개 값
    expect(b.changes).toBe(5 * 30 - 5 * 50); // 줄에서 직접 고른 중고 = 직접 승인한 변경
    expect(b.price).toBe(0);
    expect(b.whole + b.own + b.changes + b.price).toBe(b.total);
    expect(b.total).toBe(p.totals.cost);
  });
  it('단계 값은 서로 다른 근거로 견준다: 내 부품이 금액을 늘리거나, 가진 것 없이 줄면 보이지 않는다', () => {
    const p = plan();
    expect(breakdownOf({ ...p, steps: { whole: 100, afterOwn: -80 } })).toBeNull(); // 음수 금액
    expect(breakdownOf({ ...p, steps: { whole: p.steps!.whole!, afterOwn: p.steps!.whole! + 10 } })).toBeNull();
    expect(breakdownOf({ ...p, totals: { ...p.totals, ownedPieces: 0 } })).toBeNull(); // 가진 부품이 없는데 afterOwn이 줄었다
    // 작품 전체가 줄마다 새것 시세 합(naive)보다 싸거나 비싸도 단계끼리 모순이 없으면 보인다 (많이 사면 오르고 안 보이는 색은 싸다)
    expect(breakdownOf({ ...p, steps: { whole: p.steps!.whole! + 500, afterOwn: p.steps!.afterOwn! + 500 } })).not.toBeNull();
    expect(breakdownOf({ ...p, steps: { whole: p.steps!.whole! - 500, afterOwn: p.steps!.afterOwn! - 500 } })).not.toBeNull();
  });
  it('보이는 자릿수에서도 합이 정확하다 (원 0자리 · 달러 2자리)', () => {
    const base = plan();
    const k = 1000;
    const frac = { ...base, totals: { ...base.totals, cost: k + 0.6 - 360 }, steps: { whole: k + 0.4, afterOwn: k + 0.5 - 300 } };
    const d = breakdownOf(frac, 0)!; expect([d.whole, d.own, d.changes]).toEqual([k, Math.round(k + 0.5 - 300) - k, Math.round(k + 0.6 - 360) - Math.round(k + 0.5 - 300)]);
    expect(d.total).toBe(Math.round(k + 0.6 - 360)); expect(d.whole + d.own + d.changes + d.price).toBe(d.total);
    const c = breakdownOf(frac, 2)!; expect(Math.round((c.whole + c.own + c.changes + c.price - c.total) * 100)).toBe(0);
  });
  it('내 부품을 끄면 내 부품 효과가 0이다', () => {
    const i = input({ lines, owned, demand, prefs: { ...DEFAULT_PREFS, useMyParts: false } });
    const p = { ...optimize(i, M), steps: costSteps(i, M) };
    expect(breakdownOf(p)!.own).toBe(0);
  });
  it('단가를 다 확인하지 못했거나 steps가 없으면 보이지 않는다 — 분해가 안 되는 차액은 절약으로 세지 않는다', () => {
    const p = plan();
    expect(breakdownOf({ ...p, steps: undefined })).toBeNull();
    expect(breakdownOf({ ...p, steps: { whole: null, afterOwn: p.steps!.afterOwn } })).toBeNull();
    const i = input({ lines: [...lines, { part: '3001', color: 1, qty: 3 }], owned, demand }); // 파랑은 시세를 모른다
    const q = { ...optimize(i, M), steps: costSteps(i, M) };
    expect(q.totals.complete).toBe(false);
    expect(breakdownOf(q)).toBeNull();
    expect(q.steps).toEqual({ whole: null, afterOwn: null });
  });
  it('내 부품 효과 문구: 내 부품이 있고 금액이 줄었을 때만', () => {
    const p = plan(); const b = breakdownOf(p);
    expect(ownEffect(p, b)).toEqual({ pieces: 4, amount: 400 });
    expect(ownEffect(p, null)).toBeNull();
  });
});

describe('표 줄 · 요약 모드', () => {
  const i = input({ lines, owned, demand }); const p = optimize(i, M);
  it('줄 수 = 내보내기 파일의 품목 수, 살 수량 합 = 파일의 총수량', () => {
    const rows = rowsOf(p); const all = planItems(p, 'all');
    expect(rows).toHaveLength(all.length);
    expect(rows.reduce((n, r) => n + r.qty, 0)).toBe(all.reduce((n, x) => n + x.qty, 0));
    expect(rows.reduce((n, r) => n + r.qty, 0)).toBe(p.totals.buyPieces);
    expect(reconcile(p, planFileSummary(p).file).matches).toBe(true);
    expect(reconcile(p, { items: all.length, qty: all.reduce((n, x) => n + x.qty, 0) + 1 }).matches).toBe(false);
  });
  it('소계 큰 순, 직접 고른 중고는 개별 표시, 단가 = 소계 ÷ 수량', () => {
    const rows = rowsOf(p);
    expect(rows.map((r) => r.subtotal)).toEqual([...rows.map((r) => r.subtotal)].sort((a, b) => b! - a!));
    const tile = rows.find((r) => r.part === '3069b')!;
    expect(tile.ownChoice).toBe(true); expect(tile.cond).toBe('U'); expect(tile.unit).toBe(30); expect(tile.subtotal).toBe(150);
    const brick = rows.find((r) => r.part === '3001')!;
    expect([brick.need, brick.owned, brick.buy, brick.qty]).toEqual([10, 4, 6, 6]);
  });
  it('해결할 것이 있는 줄(번호 확인 · 가격 없음)이 먼저 나온다', () => {
    const q = optimize(input({ lines: [...lines, { part: '3829c01', color: 4, qty: 2 }], owned, demand }), M);
    const rows = rowsOf(q);
    expect(rows[0]!.part).toBe('3829c01'); expect(rows[0]!.unresolved).toBe(true);
    expect(rows.slice(1).every((r) => !r.unresolved)).toBe(true);
  });
  it('작품 전체 줄은 내 부품을 빼지 않은 필요 수량이다', () => {
    const w = wholeRowsOf(p); expect(w.find((r) => r.part === '3001')!.qty).toBe(10);
    expect(w.reduce((n, r) => n + r.qty, 0)).toBe(p.totals.pieces);
  });
  it('모드: 전부 보유 · 내 부품 끔 · 재고 확인 실패', () => {
    expect(modeOf(p, { useMyParts: true, stockFailed: false })).toBe('own');
    expect(modeOf(p, { useMyParts: false, stockFailed: false })).toBe('whole');
    expect(modeOf(p, { useMyParts: true, stockFailed: true })).toBe('whole');
    const all = optimize(input({ lines: [{ part: '3001', color: 4, qty: 3 }], owned: [{ part: '3001', color: 4, qty: 5 }], demand: new Map([['3001:4', 3]]) }), M);
    expect(modeOf(all, { useMyParts: true, stockFailed: false })).toBe('none');
    expect(amountOf(all, 'none', { useMyParts: true })).toBe(0);
    // 재고를 못 읽었을 때: 내 부품을 뺀 계획이어도 금액은 줄마다 새것 시세의 전체값
    expect(amountOf(p, 'whole', { useMyParts: true })).toBe(1000 + 400 + 250);
  });
});

describe('확인한 항목만 내보내기 (PRD S4): 직접 고른 때만 · 뺀 품목과 수량을 알린다', () => {
  const q = optimize(input({ lines: [...lines, { part: '3829c01', color: 4, qty: 3 }], owned, demand }), M);
  it('기본은 확인 안 된 줄도 파일에 넣는다 (메모와 함께)', () => {
    expect(planItems(q, 'all').some((x) => x.itemId === '3829c01')).toBe(true);
    expect(planFileSummary(q)).toMatchObject({ excluded: [], leftOut: { items: 0, qty: 0 } });
  });
  it('고르면 그 줄만 빠지고, 희귀 + 나머지 + 제외 = 내 구매 목록, 겹침 0', () => {
    const all = planItems(q, 'all'); const s = planFileSummary(q, { onlyChecked: true });
    expect(planItems(q, 'all', { onlyChecked: true }).some((x) => x.itemId === '3829c01')).toBe(false);
    expect(planLeftOut(q)).toEqual([{ part: 'Odd part', colour: 'Red', qty: 3, why: 'unconfirmed' }]);
    expect(s.excluded).toEqual(planLeftOut(q));
    expect(s.overlap).toBe(0); expect(s.splitMatches).toBe(true);
    expect(s.files.rare.items + s.files.common.items + s.leftOut.items).toBe(all.length);
    expect(s.files.rare.qty + s.files.common.qty + s.leftOut.qty).toBe(all.reduce((n, x) => n + x.qty, 0));
    expect(s.file).toEqual(s.all);
  });
  it('가격이 없는 부품도 번호 · 색이 맞으면 포함, 재고가 모자라도 수량을 줄이지 않는다', () => {
    const short = optimize(input({ lines: [{ part: '3001', color: 4, qty: 2000 }, { part: '3023', color: 1, qty: 4 }] }), M);
    const items = planItems(short, 'all');
    expect(items.find((x) => x.itemId === '3001')!.qty).toBe(2000);
    expect(items.some((x) => x.itemId === '3023')).toBe(true);
  });
});
