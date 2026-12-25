import { describe, expect, it } from 'vitest';
import { bodyText, classifyItemPage, classifyPrice, parseColors, parseIdItem, parseLots, parsePriceTables, val, quotaLike } from '../src/parse';
import { fixture } from './helpers';

describe('가격 요약 표 해석', () => {
  it('3001 파랑: 새것·중고 × 판매(sold)·재고(stock) 4개 요약을 문서 순서대로 읽는다', () => {
    const d = classifyPrice(fixture('price-3001-blue.html'), 'https://www.bricklink.com/catalogPG.asp?P=3001&colorID=7');
    expect(d.kind).toBe('ok');
    if (d.kind !== 'ok') return;
    expect(d.value.currency).toBe('US $');
    expect(d.value.sold[0]).toEqual({ lots: 1390, qty: 146249, min: 0.01, avg: 0.14, qtyAvg: 0.11, max: 1.44 });
    expect(d.value.sold[1]).toMatchObject({ lots: 2778, qty: 161281, min: 0, avg: 0.06 });
    expect(d.value.stock[0]).toMatchObject({ lots: 1952, qty: 320160, min: 0.04, avg: 0.14 });
    expect(d.value.stock[1]).toMatchObject({ lots: 3251, qty: 155880, min: 0.01, avg: 0.09 });
  });
  it('lot 줄 표(Qty/Each)와 "Last 6 Months Sales" 머리는 요약으로 세지 않는다', () => {
    const p = parsePriceTables(fixture('price-3003-black.html'));
    expect(p.stock[0]).toMatchObject({ lots: 3212, qty: 381945, min: 0.02, avg: 0.09, qtyAvg: 0.11, max: 2 });
    expect(p.sold[0]!.lots).toBe(4714);
    expect(p.stock[1]!.lots).toBe(3717);
  });
  it('값 읽기: 통화 기호·천 단위·근사 표시가 붙어도 숫자만, 못 읽으면 null (0으로 속이지 않는다)', () => {
    expect(val('US $0.01')).toBe(0.01);
    expect(val('KRW 14')).toBe(14);
    expect(val('~US $1,234.50')).toBe(1234.5);
    expect(val('')).toBeNull();
    expect(val('n/a')).toBeNull();
  });
});

describe('문서 가르기: 없는 부품 · 429 · WAF 대기', () => {
  it('없는 부품 — "Page Not Found" 문서는 notFound', () => {
    expect(classifyPrice(fixture('price-not-found.html'), 'https://www.bricklink.com/catalogPG.asp?P=zzzz&colorID=1').kind).toBe('notFound');
    expect(classifyPrice('<html><head><title>x</title></head><body>hi</body></html>', 'https://www.bricklink.com/notFound.asp').kind).toBe('notFound');
  });
  it('유효 부품 + 없는 색 — 목록 머리(Sort By)만 있는 완성 문서는 notFound', () => {
    expect(classifyPrice(fixture('price-no-summary.html')).kind).toBe('notFound');
  });
  it('429 Quota Exceeded / temporarily locked / error.page — quota', () => {
    expect(classifyPrice(fixture('quota.html')).kind).toBe('quota');
    expect(classifyPrice('<html><head><title>x</title></head><body>ok</body></html>', 'https://www.bricklink.com/error.page?code=429').kind).toBe('quota');
    expect(quotaLike(429, '')).toBe(true);
    expect(quotaLike(200, '{"returnMessage":"Page is temporarily locked"}')).toBe(true);
    expect(quotaLike(200, '{"returnCode":0}')).toBe(false);
  });
  it('WAF 대기 — head만 온 2KB 문서(너무 일찍 읽음)는 waiting. 없는 부품으로 굳히지 않는다', () => {
    const head = fixture('price-waf-head-only.html');
    expect(head.length).toBeLessThan(2500);
    expect(classifyPrice(head).kind).toBe('waiting');
    expect(bodyText(head)).toBe('');
  });
  it('WAF 대기 — 챌린지 문서·로딩 중인 body는 waiting (표도 Sort By도 없고 </html>도 아직)', () => {
    expect(classifyPrice('<html><head><title>BrickLink Price Guide - Part 3001 in Red Color</title></head><body><script>awswaf</script><noscript>JavaScript is disabled</noscript>').kind).toBe('waiting');
    expect(classifyPrice('').kind).toBe('waiting');
  });
});

describe('카탈로그 페이지: idItem · 색 목록', () => {
  it('_var_item.idItem과 Color Info(색 번호·판매 중 lot 수)를 읽고 0(Not Applicable)은 뺀다', () => {
    const html = fixture('item-3001.html');
    expect(parseIdItem(html)).toBe(264);
    expect(parseColors(html)).toEqual([{ color_id: 11, quantity: 5523 }, { color_id: 7, quantity: 5193 }, { color_id: 5, quantity: expect.any(Number) }]);
    const d = classifyItemPage(html);
    expect(d.kind).toBe('ok');
    if (d.kind === 'ok') expect(d.value.idItem).toBe(264);
  });
  it('idItem이 아직 없으면 waiting, Page Not Found는 notFound, 잠금은 quota', () => {
    expect(classifyItemPage('<html><head><title>Brick : Part 3001 | BrickLink</title></head><body>').kind).toBe('waiting');
    expect(classifyItemPage(fixture('price-not-found.html')).kind).toBe('notFound');
    expect(classifyItemPage(fixture('quota.html')).kind).toBe('quota');
  });
});

describe('lots JSON (catalogifs.ajax)', () => {
  const lot = (o: Record<string, unknown> = {}) => ({ n4Qty: 8, codeNew: 'N', mInvSalePrice: 'EUR 0.0034', mDisplaySalePrice: 'KRW 5', idInv: 111, strStorename: 'Test Bricks NL', strSellerUsername: 'testbricksnl', strSellerCountryCode: 'NL', strSellerCountryName: 'Netherlands', n4SellerFeedbackScore: 2004, ...o });
  const hit = (j: unknown, status = 200) => ({ status, text: typeof j === 'string' ? j : JSON.stringify(j) });

  it('lot별 수량·판매자 통화 값·판매자·나라를 읽는다', () => {
    const r = parseLots(hit({ returnCode: 0, idColor: 88, total_count: 1464, list: [lot(), lot({ codeNew: 'U', n4Qty: 2, idInv: 0 })] }), 88);
    expect(r.kind).toBe('ok');
    if (r.kind !== 'ok') return;
    expect(r.value.total).toBe(1464);
    expect(r.value.lots[0]).toEqual({ qty: 8, cond: 'N', price: 'EUR 0.0034', display: 'KRW 5', lotId: 111, store: 'Test Bricks NL', seller: 'testbricksnl', cc: 'NL', country: 'Netherlands', feedback: 2004 });
    expect(r.value.lots[1]).toMatchObject({ cond: 'U', qty: 2, lotId: 0 });
  });
  it('모르는 색이면 BrickLink가 "모든 색"(idColor -1)으로 답한다 — 이 색이 아니므로 notFound. lot 0개도 notFound', () => {
    expect(parseLots(hit({ returnCode: 0, idColor: -1, total_count: 99, list: [lot()] }), 88).kind).toBe('notFound');
    expect(parseLots(hit({ returnCode: 0, idColor: 88, total_count: 0, list: [] }), 88).kind).toBe('notFound');
  });
  it('429·잠금 문구는 quota, WAF 챌린지(HTML)는 notJson, 그 밖의 returnCode는 오류', () => {
    expect(parseLots(hit('Too Many', 429), 88).kind).toBe('quota');
    expect(parseLots(hit({ returnCode: 9, returnMessage: 'Page is temporarily locked' }), 88).kind).toBe('quota');
    expect(parseLots(hit('<html>challenge</html>', 202), 88)).toEqual({ kind: 'notJson', status: 202 });
    expect(() => parseLots(hit({ returnCode: 5, returnMessage: 'boom' }), 88)).toThrow(/catalogifs: 5 boom/);
    expect(() => parseLots({ err: 'TypeError: failed' }, 88)).toThrow(/failed/);
  });
});
