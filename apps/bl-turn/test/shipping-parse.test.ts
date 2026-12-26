// 배송 정책 해석기(순수 함수) 시험. 값은 손으로 지은 조각이고 실제 판매자 자료를 옮겨 오지 않았다
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { digestTerms, parseQuote, shipsTo, parseStoreHtml, cleanNote, htmlToText, countryNames, type PolicyDigest, type Method } from '../src/shipping-parse.ts';

const td = (...c: string[]) => `<tr>${c.map((x) => `<td><strong>${x}</strong></td>`).join('')}</tr>`;
const th = (...c: string[]) => `<thead><tr>${c.map((x) => `<th>${x}</th>`).join('')}</tr></thead>`;
const HEAD = ['Country/Region', 'Continent', 'Base Fee', 'Per 100g', 'Max weight (g)'];
const TABLE_TERMS = `<p><strong>Rates in USD. </strong></p><p>Shipping = Base Fee + (weight / 100 × rate).</p>
<table>${th(...HEAD)}<tbody>${td('United States', 'North America', '4.00', '1.50', '5000')}</tbody></table>
<table>${th(...HEAD, ...HEAD)}<tbody>
${td('Japan', 'Asia', '2.00', '1.00', '5000', 'South Korea', 'Asia', '3.00', '0.25', '2000')}
${td('Taiwan', 'Asia', '2.50', '0.90', '2000', 'Vietnam', 'Asia', '1,50', '0.90', '2000')}
</tbody></table>`;

const mk = (termsHtml: string, o: Partial<PolicyDigest> = {}): PolicyDigest => {
  const d = digestTerms(termsHtml);
  return { text: d.text, tables: d.tables, textLen: d.textLen, termsText: '', methods: [], shipCountries: [], ...o };
};
const M = (scope: Method['scope'], note = ''): Method => ({ id: 1, name: 'x', note, scope });
const ask = (d: PolicyDigest, shipTo: string, sellerCountry: string | null = null, sellerCurrency: string | null = 'USD') => parseQuote({ shipTo, sellerCountry, sellerCurrency, digest: d });

test('표: 한 줄에 나라 둘인 표에서 KR을 읽는다', () => {
  const q = ask(mk(TABLE_TERMS), 'KR');
  assert.deepEqual(q, { kind: 'formula', base: 3, per_100g: 0.25, max_g: 2000, free_over: null, currency: 'USD', confidence: 1 });
});
test('표: 나라가 한 줄짜리 표(US)와 별칭(USA/United States)', () => {
  const q = ask(mk(TABLE_TERMS), 'US');
  assert.equal(q.kind, 'formula'); assert.equal(q.base, 4); assert.equal(q.per_100g, 1.5); assert.equal(q.max_g, 5000);
});
test('표: 표는 있는데 그 나라가 없으면 unknown (짐작하지 않는다)', () => {
  assert.equal(ask(mk(TABLE_TERMS), 'FR').kind, 'unknown');
});
test('표: 쉼표 소수("1,50")는 읽지 않는다 -> unknown', () => {
  assert.equal(ask(mk(TABLE_TERMS), 'VN').kind, 'unknown');
});
test('표: 통화가 글에 없으면 unknown', () => {
  assert.equal(ask(mk(TABLE_TERMS.replace('Rates in USD.', 'Rates below.')), 'KR').kind, 'unknown');
});
test('표: 머리글에 통화가 있으면 그것을 쓴다', () => {
  const t = TABLE_TERMS.replace('Rates in USD.', '').replace(/Base Fee/g, 'Base Fee (EUR)');
  assert.equal(ask(mk(t), 'KR').currency, 'EUR');
});
test('표: 같은 나라가 서로 다른 값으로 두 번 나오면 unknown', () => {
  const t = TABLE_TERMS + `<table>${th(...HEAD)}<tbody>${td('South Korea', 'Asia', '9.00', '9.00', '1000')}</tbody></table>`;
  assert.equal(ask(mk(t), 'KR').kind, 'unknown');
});
test('표: 나라 이름이 판매자 표기(shipCountries.name)여도 맞는다', () => {
  const t = TABLE_TERMS.replace('South Korea', 'Korea, Republic of');
  assert.equal(ask(mk(t), 'KR').kind, 'formula');
});

const CODY = '<p>Orders ship within 1 business day. Small\n  $0.50 shipping and handling fee applied.&nbsp;</p>';
test('정액: 국내 전용 매장의 단일 수수료', () => {
  const d = mk(CODY, { shipCountries: [{ id: 'US', name: 'USA' }], methods: [M('D'), M('D', 'Insurance is included for the first $100.')] });
  assert.deepEqual(ask(d, 'US', 'US'), { kind: 'flat', base: 0.5, per_100g: null, max_g: null, free_over: null, currency: 'USD', confidence: 0.8 });
});
test('정액: 나라가 여럿이면 unknown', () => {
  const d = mk(CODY, { shipCountries: [{ id: 'US', name: 'USA' }, { id: 'CA', name: 'Canada' }], methods: [M('D')] });
  assert.equal(ask(d, 'US', 'US').kind, 'unknown');
});
test('정액: 금액이 둘이거나 조건("per", "over")이 붙으면 unknown', () => {
  const base = { shipCountries: [{ id: 'US', name: 'USA' }], methods: [M('D')] };
  assert.equal(ask(mk('<p>Shipping $3.00, handling $1.00.</p>', base), 'US', 'US').kind, 'unknown');
  assert.equal(ask(mk('<p>Shipping is $3.00 per kg.</p>', base), 'US', 'US').kind, 'unknown');
  assert.equal(ask(mk('<p>Shipping $3.00, free over $50.</p>', base), 'US', 'US').kind, 'unknown');
});
test('정액: "$"인데 판매자 통화가 달러류가 아니면 unknown', () => {
  const d = mk(CODY, { shipCountries: [{ id: 'US', name: 'USA' }], methods: [M('D')] });
  assert.equal(ask(d, 'US', 'US', 'EUR').kind, 'unknown');
});
test('정액: 해외 메서드가 섞이면 unknown', () => {
  const d = mk(CODY, { shipCountries: [{ id: 'US', name: 'USA' }], methods: [M('D'), M('I')] });
  assert.equal(ask(d, 'US', 'US').kind, 'unknown');
});

test('견적 요청: 해외 메서드가 전부 Invoice required', () => {
  const d = mk('<p>International requires an invoice. Quotes can be requested.</p>', { methods: [M('D', 'Processing 3-5 days'), M('I', 'Invoice required')] });
  assert.equal(ask(d, 'KR', 'US').kind, 'rfq');
  assert.equal(ask(d, 'KR', 'US').confidence, 0.9);
});
test('견적 요청: 같은 매장도 국내(US)로는 rfq가 아니다', () => {
  const d = mk('<p>International requires an invoice.</p>', { methods: [M('D', 'Processing'), M('I', 'Invoice required')] });
  assert.equal(ask(d, 'US', 'US').kind, 'unknown');
});
test('견적 요청: 다른 메서드가 섞이거나 표·탭을 가리키면 unknown', () => {
  const d = mk('<p>Prices are on our Shipping tab. Manual invoice outside the EU.</p>', { methods: [M('I', 'Invoice required'), M('I', 'Tracked parcel up to 2 kg')] });
  assert.equal(ask(d, 'KR', 'HU').kind, 'unknown');
});
test('아무 단서가 없으면 unknown', () => {
  assert.equal(ask(mk('<p>We ship worldwide. Contact us.</p>', { methods: [M('B')] }), 'KR', 'US').kind, 'unknown');
});

test('shipsTo: 빈 목록은 전 세계, 목록이 있으면 포함 여부, ship_to 없으면 null', () => {
  assert.equal(shipsTo('KR', []), true);
  assert.equal(shipsTo('KR', [{ id: 'US' }, { id: 'kr' }]), true);
  assert.equal(shipsTo('KR', [{ id: 'US' }]), false);
  assert.equal(shipsTo(null, [{ id: 'US' }]), null);
});

test('parseStoreHtml: sid · 통화 · 최소 구매 · 나라, 같은 키가 두 번이면 뒤가 이긴다', () => {
  const html = `<img src="//cms/idpic?userid=123&amp;ts=1"><script>StoreFront.store = {
username:'abc',
id: 123,
minBuy:'CZK 20.00',
countryID: 'CZ',
sellerAvailable:'Y',
sellerSuspendId: 0,
sellerAvailable: 'N',
sellerCurrencyCode: 'CZK',
};</script>`;
  assert.deepEqual(parseStoreHtml(html), { sid: 123, username: 'abc', countryID: 'CZ', sellerCurrency: 'CZK', minBuy: 'CZK 20.00', closed: true });
  assert.equal(parseStoreHtml('<html>no store</html>'), null);
});

test('htmlToText·cleanNote: 태그·스크립트 제거, 연락처 가리기', () => {
  assert.equal(htmlToText('<p>A&amp;B<script>alert(1)</script></p><p>C&#8364;</p>'), 'A&B\nC€');
  assert.equal(cleanNote('mail a@b.example or call +36 30 501 2270 now'), 'mail [email] or call [number] now');
});
test('countryNames: ISO -> 이름·별칭', () => {
  const n = countryNames('KR');
  assert.ok(n.has('south korea') && n.has('republic of korea'));
  assert.ok(countryNames('US').has('usa'));
});
