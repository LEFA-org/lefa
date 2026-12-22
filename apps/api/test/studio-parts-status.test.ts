// 공통 상태 7가지 (D38 · PRD §3): 판정 · 문구 · 다음 동작. 순수 함수라 DB 없이 돈다. 화면 컴포넌트는 E2E 206이 본다
import { describe, expect, it } from 'vitest';
import { STATUS, compareSubtotal, STATUS_ORDER, estimateStatuses, lineStatuses, primaryStatus, statusText, toneLabel, type EstimateFacts, type LineFacts, type StatusKind } from '../../web/src/components/parts/studio-parts-status';
import { studioPartsStatus as ko } from '../../web/src/i18n/ko/studio-parts-status';
import { studioPartsStatus as ja } from '../../web/src/i18n/ja/studio-parts-status';
import { studioPartsPrice as koPrice } from '../../web/src/i18n/ko/studio-parts-price';
import { studioPartsPrice as jaPrice } from '../../web/src/i18n/ja/studio-parts-price';

const none = { out_of_stock: 0, detail_unconfirmed: 0, not_looked_up: 0, needs_mapping: 0 };
const est = (o: Partial<EstimateFacts['calc']> & { total?: number | null } = {}): EstimateFacts => ({
  total: o.total === undefined ? 100 : o.total,
  calc: { fullPartsTotal: 100, pricedQty: 10, unpricedQty: 0, buyQty: 10, kinds: { total: 2, priced: 2, unpriced: 0 }, missingByReason: none, detailRetryAt: null, ...o },
});
const line = (o: Partial<LineFacts> = {}): LineFacts => ({ state: 'priced', cond: 'new', short: null, missing: none, referenceMin: null, ...o });

// 화면 언어 흉내: 카탈로그에서 영어 키를 찾아 {변수}를 채운다 (lib/i18n의 fill과 같은 규칙)
const tOf = (cat: Record<string, string> | null) => {
  const t = ((s: string, v?: Record<string, string | number>) => (cat?.[s] ?? s).replace(/\{(\w+)\}/g, (m, k: string) => (v && k in v ? String(v[k]) : m))) as never as import('../../web/src/components/parts/studio-parts-status').T;
  t.num = (n: number) => n.toLocaleString('en');
  return t;
};

describe('studio parts status — which states apply', () => {
  it('not calculated yet: nothing priced → before, and no partial/limit on top', () => {
    expect(estimateStatuses(est({ total: null, fullPartsTotal: null, pricedQty: 0, unpricedQty: 10 }))).toEqual(['before']);
  });
  it('partly calculated: some pieces unconfirmed → partial (never a complete total)', () => {
    expect(estimateStatuses(est({ fullPartsTotal: null, pricedQty: 6, unpricedQty: 4 }))).toEqual(['partial']);
  });
  it('fully calculated → no state', () => { expect(estimateStatuses(est())).toEqual([]); });
  it('limit: a retry time still ahead (or the reply said so) adds limit on top of partial, limit first', () => {
    const now = Date.parse('2026-12-20T00:00:00Z');
    const e = est({ fullPartsTotal: null, pricedQty: 6, unpricedQty: 4, detailRetryAt: '2026-12-21T00:00:00Z' });
    expect(estimateStatuses(e, { now })).toEqual(['limit', 'partial']);
    expect(estimateStatuses({ ...e, calc: { ...e.calc, detailRetryAt: '2026-12-19T00:00:00Z' } }, { now })).toEqual(['partial']); // 시각이 지났으면 다시 물을 수 있다
    expect(estimateStatuses(est({ fullPartsTotal: null, pricedQty: 6, unpricedQty: 4 }), { limited: true, now })).toEqual(['limit', 'partial']);
  });
  it('limit never shows before anything was priced (the earlier result is what stays)', () => {
    expect(estimateStatuses(est({ total: null, fullPartsTotal: null, pricedQty: 0, unpricedQty: 10 }), { limited: true })).toEqual(['before']);
  });
  it('lines: short stock · no listing detail, in that priority — there is no used-only choice, so “no used listing” is never raised for a line', () => {
    expect(lineStatuses(line({ short: { have: 3, need: 100 }, missing: { ...none, out_of_stock: 97, detail_unconfirmed: 3 } }))).toEqual(['short', 'nodetail']);
    // “새것과 중고 포함”(저장값 used) 줄에 새것도 중고도 없으면 지정 중고 없음이 아니라 그냥 재고 부족이다
    const real = line({ state: 'nostock', cond: 'used', short: { have: 0, need: 5 }, missing: { ...none, out_of_stock: 5 } });
    expect(lineStatuses(real)).toEqual(['short']);
    expect(primaryStatus(lineStatuses(real))).toBe('short');
    expect(lineStatuses(line({ state: 'nostock', cond: 'new', short: { have: 0, need: 5 }, missing: { ...none, out_of_stock: 5 } }))).toEqual(['short']);
    expect(lineStatuses(line({ state: 'nostock', cond: 'new' }))).toEqual([]);
    expect(lineStatuses(line({ state: 'partial', missing: { ...none, detail_unconfirmed: 3 }, referenceMin: 1 }))).toEqual(['nodetail']);
  });
  it('compare cards: a line that is only partly filled never gets quantity × a partial average as its subtotal', () => {
    // 필요 100 · 재고 40: 표는 40개분($4), alt 단가는 확인된 40개의 평균($0.10) — 100 × 0.10 = $10을 소계로 쓰면 안 된다
    const partial = { cond: 'new' as const, state: 'partial' as const, subtotal: 4, alt: { new: 0.1, used: 0.2 }, altFull: { new: false, used: false } };
    expect(compareSubtotal(partial, 100, 'new')).toBeNull(); expect(compareSubtotal(partial, 100, 'used')).toBeNull();
    const full = { cond: 'new' as const, state: 'priced' as const, subtotal: 10, alt: { new: 0.1, used: 0.05 }, altFull: { new: true, used: true } };
    expect(compareSubtotal(full, 100, 'new')).toBe(10); expect(compareSubtotal(full, 100, 'used')).toBeCloseTo(5, 6);
    expect(compareSubtotal({ ...full, altFull: { new: true, used: false } }, 100, 'used')).toBeNull(); // 다른 상태가 모자라면 그쪽만 —
  });

  it('one primary state when several overlap: limit beats short beats partial', () => {
    expect(primaryStatus(['partial', 'short', 'limit'])).toBe('limit');
    expect(primaryStatus(['before', 'partial'])).toBe('partial');
    expect(primaryStatus([])).toBeNull();
  });
  it('every state (the old “no used listing” state is gone — there is no used-only choice) has an icon, a tone and exactly one next action', () => {
    expect(STATUS_ORDER).toHaveLength(6);
    for (const k of STATUS_ORDER) { expect(STATUS[k].icon).toBeTruthy(); expect(['info', 'warning', 'danger']).toContain(STATUS[k].tone); expect(STATUS[k].action).toBeTruthy(); }
    expect(new Set(STATUS_ORDER.map((k) => STATUS[k].action)).size).toBe(6);
  });
});

describe('studio parts status — wording', () => {
  const en = tOf(null); const koT = tOf({ ...koPrice, ...ko }); // 'Calculate prices'는 가격 카탈로그의 것을 같이 쓴다
  it('English: the PRD sentences', () => {
    expect(statusText(en, 'before', { kinds: 208 }).message).toBe('Prices for 208 kinds can be checked.');
    expect(statusText(en, 'short', { have: 3, need: 100 }).message).toBe('Only 3 of the 100 needed were found. 97 more are needed.');
    expect(statusText(en, 'limit', { checked: 180, kindsTotal: 208, remaining: 28 }).message).toBe('Checked 180/208 kinds this time. You can try the other 28 again.');
    expect(statusText(en, 'limit', { checked: 180, kindsTotal: 208, remaining: 28, retryAt: 'Dec 21, 9:00 AM' }).message).toContain('Try again after Dec 21, 9:00 AM.');
    expect(statusText(en, 'limit', { remaining: 28 }).action).toBe('Try the other 28 again');
    expect(statusText(en, 'nodetail', { reference: '$0.10' }).message).toBe('Unit prices by quantity can’t be checked. Lowest listed price: $0.10');
    expect(statusText(en, 'nodetail').message).toBe('Unit prices by quantity can’t be checked.');
    expect(statusText(en, 'changed', { delta: '$1', direction: 'down' }).message).toBe('It went down $1 since the last calculation.');
    expect(statusText(en, 'changed', { delta: '$1', direction: 'up' }).message).toBe('It went up $1 since the last calculation.');
  });
  it('short never reports more found than needed, and the wanted quantity is not reduced', () => {
    expect(statusText(en, 'short', { have: 120, need: 100 }).message).toContain('100 of the 100');
    expect(statusText(en, 'short', { have: 3, need: 100 }).note).toBe('The wanted quantity is never reduced. The missing quantity is shown separately.');
  });
  it('Korean: Common board wording', () => {
    expect(statusText(koT, 'before', { kinds: 208 })).toMatchObject({ label: '아직 계산하지 않음', tone: '안내', message: '208종의 부품 가격을 확인할 수 있어요.', action: '가격 계산' });
    expect(statusText(koT, 'partial', { amount: '58,400원', have: 1090, total: 1102, missing: 12 }).message).toBe('가격 확인분 58,400원 · 1,090/1,102개 · 12개 미확인');
    expect(statusText(koT, 'short', { have: 3, need: 100 })).toMatchObject({ tone: '주의', message: '필요한 100개 가운데 3개만 확인했어요. 97개가 더 필요해요.', action: '다른 상태·색상 보기' });
    expect(statusText(koT, 'limit', { checked: 180, kindsTotal: 208, remaining: 28 })).toMatchObject({ tone: '오류', action: '남은 28종 다시 조회' });
    expect(statusText(koT, 'changed', { delta: '1,300원', direction: 'up' }).message).toBe('지난 계산보다 1,300원 올랐어요.');
  });
  it('every state carries a label, a tone name, a message, an action and a note in all three languages', () => {
    const facts = { kinds: 1, amount: '1', have: 1, total: 2, missing: 1, need: 5, checked: 1, kindsTotal: 2, remaining: 1, delta: '1' };
    for (const cat of [null, { ...koPrice, ...ko }, { ...jaPrice, ...ja }]) for (const k of STATUS_ORDER as StatusKind[]) {
      const x = statusText(tOf(cat), k, facts);
      for (const v of Object.values(x)) { expect(v).toBeTruthy(); expect(v).not.toMatch(/\{\w+\}/); } // 채우지 못한 {변수}가 남지 않는다
    }
    expect(toneLabel(tOf(ja), 'danger')).toBe('エラー');
  });
  it('ko and ja define the same keys with the same {placeholders}', () => {
    expect(Object.keys(ja).sort()).toEqual(Object.keys(ko).sort());
    const vars = (s: string) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
    for (const k of Object.keys(ko)) { expect(vars(ko[k]!), k).toEqual(vars(k)); expect(vars(ja[k]!), k).toEqual(vars(k)); }
  });
});
