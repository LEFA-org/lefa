// 판매자 배송 정책(policy.ajax) 해석 — 순수 함수만 (브라우저·네트워크·설정을 가져오지 않는다. node --test로 바로 돈다)
// 원칙: 읽을 수 있는 것만 읽는다. 애매하면 'unknown'. 숫자를 짐작해 채우지 않는다.
// 판매자 HTML은 이 안에서 글자만 남기고(스크립트·태그 제거) 숫자 필드로만 바꾼다 — 원문 HTML은 밖으로 나가지 않는다.

export type Scope = 'D' | 'I' | 'B';
export type Method = { id: number; name: string; note: string; scope: Scope };
export type Table = string[][];                       // 행 -> 칸(글자)
export type PolicyDigest = {
  text: string;                                       // 표를 뺀 배송 안내 글자 (상한 있음)
  tables: Table[];                                    // 배송 안내 안의 표
  textLen: number;                                    // 배송 안내 글자 길이(표 포함) — 응답의 raw_text_len
  termsText: string;                                  // 매장 약관 글자 (flat 판정에서 다른 배송비 언급이 없는지 볼 때만)
  methods: Method[];
  shipCountries: { id: string; name: string }[];      // 비면 전 세계
};
export type QuoteKind = 'formula' | 'flat' | 'free_over' | 'rfq' | 'unknown';
export type Quote = { kind: QuoteKind; base: number | null; per_100g: number | null; max_g: number | null; free_over: number | null; currency: string | null; confidence: number };

const CAP_TEXT = 20_000, CAP_TABLES = 20, CAP_ROWS = 600, CAP_CELLS = 40;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', euro: '€', pound: '£' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') {
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
  }
  return ENTITIES[e.toLowerCase()] ?? ' ';
});
const squash = (s: string) => s.replace(/[\s ]+/g, ' ').trim();

/** 태그를 지우고 글자만. 줄바꿈이 될 만한 태그는 줄바꿈으로 */
export function htmlToText(html: string | null | undefined): string {
  let h = String(html ?? '');
  h = h.replace(/<\s*(script|style)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  h = h.replace(/<\s*\/\s*(p|div|li|h[1-6]|ul|ol|tr|table|blockquote)\s*>|<\s*br\s*\/?\s*>/gi, '\n');
  h = h.replace(/<[^>]*>/g, ' ');
  return decode(h).split('\n').map(squash).filter(Boolean).join('\n');
}

/** 배송 안내 HTML -> { 표를 뺀 글자, 표들 } */
export function digestTerms(html: string | null | undefined): { text: string; tables: Table[]; textLen: number } {
  const src = String(html ?? '');
  const tables: Table[] = [];
  const noTables = src.replace(/<table\b[\s\S]*?<\/table\s*>/gi, (t) => {
    if (tables.length < CAP_TABLES) {
      const rows: Table = [];
      for (const tr of t.matchAll(/<tr\b[\s\S]*?<\/tr\s*>/gi)) {
        if (rows.length >= CAP_ROWS) break;
        const cells = [...tr[0].matchAll(/<t[dh]\b[\s\S]*?<\/t[dh]\s*>/gi)].slice(0, CAP_CELLS).map((c) => squash(htmlToText(c[0])));
        if (cells.length) rows.push(cells);
      }
      if (rows.length) tables.push(rows);
    }
    return '\n';
  });
  const text = htmlToText(noTables);
  return { text: text.slice(0, CAP_TEXT), tables, textLen: text.length + tables.reduce((n, t) => n + t.reduce((m, r) => m + r.join(' ').length, 0), 0) };
}

/** 메서드 메모에서 연락처(메일·전화번호)는 지우고 길이를 줄인다 — 판매자 개인 연락처를 그대로 흘리지 않는다 */
export function cleanNote(s: unknown): string {
  return squash(String(s ?? ''))
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
    .replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]')
    .slice(0, 240);
}

// ───────── 나라 이름 맞추기 ─────────
const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const ALIASES: Record<string, string[]> = {
  KR: ['south korea', 'korea', 'republic of korea', 'korea republic of', 'korea south', 'korea rep'],
  US: ['usa', 'us', 'united states of america', 'united states', 'u s a', 'america'],
  GB: ['united kingdom', 'uk', 'great britain', 'england'],
  JP: ['japan'],
  CZ: ['czech republic', 'czechia'],
  HK: ['hong kong', 'hong kong sar china', 'hong kong sar'],
  TW: ['taiwan', 'taiwan province of china'],
  CN: ['china', 'peoples republic of china', 'prc'],
  RU: ['russia', 'russian federation'],
  VN: ['vietnam', 'viet nam'],
  AE: ['united arab emirates', 'uae'],
};
let regionNames: Intl.DisplayNames | null = null;
const regionName = (cc: string): string | null => {
  try { regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' }); return regionNames.of(cc) ?? null; } catch { return null; }
};
/** ISO 2자 -> 표에서 쓸 법한 이름들(정규화). 판매자가 쓰는 이름(shipCountries의 name)이 있으면 같이 */
export function countryNames(cc: string, sellerName?: string | null): Set<string> {
  const out = new Set<string>();
  const r = regionName(cc);
  if (r) out.add(norm(r));
  for (const a of ALIASES[cc] ?? []) out.add(norm(a));
  if (sellerName) out.add(norm(sellerName));
  out.delete('');
  return out;
}

// ───────── 돈 ─────────
const CODES = new Set(['USD', 'EUR', 'GBP', 'KRW', 'JPY', 'CAD', 'AUD', 'NZD', 'CHF', 'CZK', 'HUF', 'PLN', 'SEK', 'NOK', 'DKK', 'HKD', 'SGD', 'TWD', 'CNY', 'MXN', 'BRL', 'THB', 'MYR', 'PHP', 'ILS', 'INR', 'RON', 'BGN']);
const DOLLAR_LIKE = new Set(['USD', 'CAD', 'AUD', 'NZD', 'HKD', 'SGD', 'MXN']);
const MONEY_RE = /(US\s?\$|C\$|A\$|AU\s?\$|CA\$|\$|€|£|¥|\b[A-Z]{3}\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(€|£|\b[A-Z]{3}\b)/g;
type Money = { amount: number; currency: string | null };
const sym = (s: string, sellerCurrency: string | null): string | null => {
  const t = s.replace(/\s/g, '');
  if (t === 'US$') return 'USD';
  if (t === 'C$' || t === 'CA$') return 'CAD';
  if (t === 'A$' || t === 'AU$') return 'AUD';
  if (t === '€') return 'EUR';
  if (t === '£') return 'GBP';
  if (t === '$') return sellerCurrency && DOLLAR_LIKE.has(sellerCurrency) ? sellerCurrency : null; // "$"는 판매자 통화가 달러류일 때만
  if (t === '¥') return null;                                                                         // 엔인지 위안인지 모른다
  return CODES.has(t) ? t : null;
};
/** 한 문장에서 돈 표기들 */
export function moneyIn(s: string, sellerCurrency: string | null): Money[] {
  const out: Money[] = [];
  for (const m of s.matchAll(MONEY_RE)) {
    const amount = Number(m[2] ?? m[3]);
    if (!Number.isFinite(amount)) continue;
    out.push({ amount, currency: sym(m[1] ?? m[4] ?? '', sellerCurrency) });
  }
  return out;
}
const num = (s: string | undefined): number | null => (s !== undefined && /^\d+(?:\.\d+)?$/.test(s.trim()) ? Number(s.trim()) : null); // "1,30"처럼 쉼표 소수는 뜻이 갈려서 읽지 않는다

const UNKNOWN: Quote = { kind: 'unknown', base: null, per_100g: null, max_g: null, free_over: null, currency: null, confidence: 0 };

// ───────── 1) 표: Base Fee + Per 100g + Max weight ─────────
const reCountry = /^(country|region|destination)/i;
const reBase = /\bbase\b/i, rePer = /per\s*100\s*g/i, reMax = /\bmax(?:imum)?\b.*\bweight\b|\bweight\b.*\bmax/i;

type Found = { base: number; per: number; max: number; currency: string | null };
function formulaFromTables(tables: Table[], names: Set<string>): { hits: Found[]; tablePresent: boolean } {
  const hits: Found[] = [];
  let tablePresent = false;
  for (const rows of tables) {
    const hi = rows.findIndex((r) => r.some((c) => reBase.test(c)) && r.some((c) => rePer.test(c)) && r.some((c) => reMax.test(c)));
    if (hi < 0) continue;
    tablePresent = true;
    const head = rows[hi];
    const ci = head.findIndex((c) => reCountry.test(c));
    if (ci < 0) continue;
    const next = head.findIndex((c, i) => i > ci && reCountry.test(c));
    const w = next > 0 ? next : head.length;              // 한 줄에 나라가 둘씩 있는 표(머리글이 반복된다)
    const off = (re: RegExp) => head.slice(0, w).findIndex((c) => re.test(c));
    const ib = off(reBase), ip = off(rePer), im = off(reMax);
    if (ib < 0 || ip < 0 || im < 0) continue;
    const headCur = head.map((c) => /\b([A-Z]{3})\b/.exec(c)?.[1]).find((c) => c && CODES.has(c)) ?? null; // "Base Fee (USD)" 같은 머리글
    for (const r of rows.slice(hi + 1)) {
      for (let k = 0; (k + 1) * w <= r.length; k++) {
        const g = r.slice(k * w, (k + 1) * w);
        if (!names.has(norm(g[ci] ?? ''))) continue;
        const base = num(g[ib]), per = num(g[ip]), max = num(g[im]);
        if (base === null || per === null || max === null || max <= 0) continue;
        hits.push({ base, per, max, currency: headCur });
      }
    }
  }
  return { hits, tablePresent };
}

/** "Rates in USD" 같이 글에 적힌 통화 */
const statedCurrency = (text: string): string | null => {
  const m = /\brates?\s+(?:are\s+)?in\s+([A-Z]{3})\b/i.exec(text) ?? /\ball\s+prices?\s+(?:are\s+)?in\s+([A-Z]{3})\b/i.exec(text);
  const c = m?.[1].toUpperCase() ?? null;
  return c && CODES.has(c) ? c : null;
};

// ───────── 2) 글: 국내 전용 매장의 단일 정액 ─────────
const NEG = /\b(per|each|every|additional|extra|over|above|under|below|up\s+to|minimum|maximum|min|max|weight|kg|kilo|gram|g|oz|lb|lbs|free|insurance|insured|discount|tariff|duty|duties|tax|%)\b|%/i;
function flatFromText(text: string, termsText: string, sellerCurrency: string | null): Found | null {
  const sentences = (t: string) => t.split(/(?<=[.!?])\s+|\n/).map(squash).filter(Boolean);
  const shipRe = /\b(shipping|postage|freight|handling|delivery)\b/i;
  const found: Money[] = [];
  for (const s of sentences(text)) {
    const ms = moneyIn(s, sellerCurrency);
    if (!ms.length || !shipRe.test(s)) { if (ms.length) return null; continue; } // 배송과 무관한 돈 표기가 섞이면 손대지 않는다
    if (NEG.test(s) || ms.length !== 1) return null;
    found.push(ms[0]);
  }
  if (found.length !== 1) return null;
  // 약관에 다른 배송비 얘기가 있으면 정액이라 부를 수 없다
  for (const s of sentences(termsText)) if (shipRe.test(s) && /\bship|postage|freight/i.test(s) && moneyIn(s, sellerCurrency).some((m) => m.amount !== found[0].amount)) return null;
  const f = found[0];
  if (!f.currency || f.amount <= 0) return null;
  return { base: f.amount, per: 0, max: 0, currency: f.currency };
}

// ───────── 3) 견적 요청(청구서) ─────────
const reInvoiceNote = /invoice|quote|quotation/i;
const reRfqText = /(requires?|needs?)\s+an?\s+invoice|quotes?\s+(can|may|must)\s+be\s+requested|(request|ask\s+for)\s+an?\s+(shipping\s+)?quote|quotes?\s+(on|upon)\s+request|shipping\s+(?:cost\s+)?(?:is|will\s+be)\s+(?:quoted|invoiced|calculated\s+(?:manually|after))/i;
const reRefersTables = /\b(table|tables|tab|rates?\s+(?:below|above|chart)|price\s+list|chart)\b/i;

export type Input = {
  shipTo: string;                                   // ISO 2자, 대문자
  sellerCountry: string | null;                     // 매장 나라 (국내/해외 구분)
  sellerCurrency: string | null;
  digest: PolicyDigest;
};

/** ship_to 나라로 가는 배송비 견적 — 읽을 수 있는 경우만 formula · flat · rfq, 나머지는 unknown (돈 숫자를 짐작하지 않는다) */
export function parseQuote(i: Input): Quote {
  const d = i.digest;
  const sc = d.shipCountries.find((c) => c.id.toUpperCase() === i.shipTo);
  const names = countryNames(i.shipTo, sc?.name);

  // 1) 표 (정확히 맞을 때만 신뢰 1.0)
  const f = formulaFromTables(d.tables, names);
  if (f.hits.length) {
    const first = f.hits[0];
    const same = f.hits.every((h) => h.base === first.base && h.per === first.per && h.max === first.max);
    const currency = first.currency ?? statedCurrency(d.text);
    if (same && currency) return { kind: 'formula', base: first.base, per_100g: first.per, max_g: first.max, free_over: null, currency, confidence: 1 };
    return { ...UNKNOWN };                            // 값이 엇갈리거나 통화를 모르면 쓰지 않는다
  }
  if (f.tablePresent) return { ...UNKNOWN };          // 표는 있는데 그 나라 줄이 없다 — 견적 요청이든 아니든 짐작하지 않는다

  // 2) 국내 전용 매장의 정액 한 줄 — 나라 하나만 배송 · 그 나라가 ship_to · 메서드가 전부 국내용
  const only = d.shipCountries.length === 1 && d.shipCountries[0].id.toUpperCase() === i.shipTo;
  if (only && d.methods.length > 0 && d.methods.every((m) => m.scope === 'D')) {
    const fl = flatFromText(d.text, d.termsText, i.sellerCurrency);
    if (fl) return { kind: 'flat', base: fl.base, per_100g: null, max_g: null, free_over: null, currency: fl.currency, confidence: 0.8 };
  }

  // 3) 청구서/견적 요청 — 이 배송지에 해당하는 메서드가 전부 "Invoice required"류이거나, 글이 그렇게 분명히 말할 때(표·탭을 가리키지 않고)
  const intl = !i.sellerCountry || i.sellerCountry.toUpperCase() !== i.shipTo;
  const rel = d.methods.filter((m) => m.scope === 'B' || m.scope === (intl ? 'I' : 'D'));
  if (rel.length > 0 && rel.every((m) => reInvoiceNote.test(m.note))) return { kind: 'rfq', base: null, per_100g: null, max_g: null, free_over: null, currency: null, confidence: 0.9 };
  if (reRfqText.test(d.text) && !reRefersTables.test(d.text) && rel.length > 0 && rel.some((m) => reInvoiceNote.test(m.note))) {
    return { kind: 'rfq', base: null, per_100g: null, max_g: null, free_over: null, currency: null, confidence: 0.8 };
  }
  return { ...UNKNOWN };
}

/** 이 나라로 보내는가 — shipCountries가 비면 전 세계(true), ship_to가 없으면 null */
export function shipsTo(shipTo: string | null, countries: { id: string }[]): boolean | null {
  if (!shipTo) return null;
  if (countries.length === 0) return true;
  return countries.some((c) => c.id.toUpperCase() === shipTo);
}

/** 매장 페이지(StoreFront.store 블록)에서 읽는 값 */
export type StoreInfo = { sid: number; username: string | null; countryID: string | null; sellerCurrency: string | null; minBuy: string; closed: boolean };
export function parseStoreHtml(html: string): StoreInfo | null {
  const sid = Number(/idpic\?userid=(\d+)/.exec(html)?.[1] ?? /StoreFront\.store\s*=\s*\{[\s\S]*?\bid:\s*(\d+)/.exec(html)?.[1]);
  if (!Number.isInteger(sid) || sid <= 0) return null;
  const i = html.search(/StoreFront\.store\s*=\s*\{/);
  const block = i >= 0 ? html.slice(i, i + 6000) : '';
  const str = (k: string): string | null => { const all = [...block.matchAll(new RegExp(`\\b${k}\\s*:\\s*'([^']*)'`, 'g'))]; return all.length ? all[all.length - 1][1] : null; }; // 같은 키가 두 번 있으면 뒤의 것이 이긴다
  const suspend = Number(/\bsellerSuspendId\s*:\s*(\d+)/.exec(block)?.[1] ?? 0);
  return {
    sid, username: str('username'), countryID: str('countryID'), sellerCurrency: str('sellerCurrencyCode'), minBuy: str('minBuy') ?? '',
    closed: (str('sellerAvailable') ?? 'Y') !== 'Y' || suspend > 0,
  };
}
