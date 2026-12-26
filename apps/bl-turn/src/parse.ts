// BrickLink 공개 페이지 해석 — 순수 함수만 (브라우저·네트워크를 가져오지 않는다. vitest로 바로 돈다).
// 모사 서버는 페이지 안에서 DOM(innerText)으로 읽었다. 여기서는 page.content()가 준 HTML 글자를 읽는다 — CSS(이미지·스타일을 막아도)와 무관하다.
// 원칙: 읽을 수 있는 것만 읽는다. 아직 덜 온 페이지(WAF 챌린지·head만 온 문서)를 "없는 부품"으로 잘못 굳히지 않는다 — 'waiting'은 기다리라는 뜻이다.

export type Guide = { lots: number; qty: number; min: number | null; avg: number | null; qtyAvg: number | null; max: number | null };
export type PricePage = {
  currency: string | null;                     // 화면 통화 — Browser Run의 출구 IP 지역으로 정해진다 (모사 서버가 한국 IP에서는 KRW, 여기서는 보통 "US $")
  sold: [Guide | null, Guide | null];          // 새것, 중고 (Times Sold 요약)
  stock: [Guide | null, Guide | null];         // 새것, 중고 (Total Lots 요약)
};
export type ColorEntry = { color_id: number; quantity: number };

/** 페이지를 읽은 결과. waiting = 아직 챌린지·로딩 중(기다린다), quota = 429 잠금, notFound = 없는 부품·색 */
export type Doc<T> = { kind: 'waiting' } | { kind: 'quota' } | { kind: 'notFound' } | { kind: 'ok'; value: T };

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
export const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k in ENTITIES) return ENTITIES[k]!;
    if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16));
    if (k.startsWith('#')) return String.fromCodePoint(Number(k.slice(1)));
    return m;
  });
/** 태그를 지우고 공백을 하나로 — 칸 안의 글자만 */
export const text = (s: string) => decode(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export const titleOf = (html: string): string => text(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');

/** 눈에 보이는 글자의 앞 n자 — <body> 뒤에서 스크립트·스타일을 빼고. body가 아직 없으면 '' (head만 온 문서) */
export function bodyText(html: string, n = 2000): string {
  const i = html.search(/<body[\s>]/i);
  if (i < 0) return '';
  const rest = html.slice(i, i + 300_000).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  return text(rest).slice(0, n);
}

/** 할당량 잠김(429 Quota Exceeded) — 바로 알아본다. 기다리면 시간만 버린다 */
export const quotaLike = (status: number, s: string) => status === 429 || /Quota Exceeded|temporarily locked/i.test(s.slice(0, 2000));

const isNotFoundDoc = (html: string, url: string) => /notFound/i.test(url) || /Page Not Found/i.test(titleOf(html));

/** 정해진 모양의 값 — "US $0.01" · "KRW 14" · "~US $0.05" · "1,390" -> 숫자. 못 읽으면 null (0으로 속이지 않는다) */
export function val(s: string): number | null {
  const t = s.trim().split(/\s+/).pop() ?? '';
  const n = Number(t.replace(/,/g, '').replace(/[^0-9.\-]/g, ''));
  return t !== '' && Number.isFinite(n) && /\d/.test(t) ? n : null;
}

const rowsOf = (tableHtml: string): string[][] =>
  [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => text(c[1]!)));

/** class="fv" 표 — 안에 표가 또 없다(요약 표·lot 줄 표 모두 평평하다) */
const fvTables = (html: string): string[] => [...html.matchAll(/<table[^>]*\bclass="fv"[^>]*>([\s\S]*?)<\/table>/gi)].map((m) => m[1]!);

export function parsePriceTables(html: string): PricePage {
  const cur = (/display_currency_sign"\s*:\s*"([^"]*)"/.exec(html)?.[1] ?? '').trim();
  const guides: { kind: 'sold' | 'stock'; i: number; g: Guide }[] = [];
  let si = 0, ki = 0;
  for (const t of fvTables(html)) {
    const rows = rowsOf(t).filter((r) => r.length);
    const lab = (r: string[]) => (r[0] ?? '').replace(/:$/, '').trim();
    const get = (name: string) => rows.find((r) => lab(r) === name)?.slice(1).join(' ').trim() ?? '';
    const has = (name: string) => rows.some((r) => lab(r) === name);
    const kind = has('Times Sold') ? 'sold' : has('Total Lots') ? 'stock' : null;
    if (!kind || !has('Total Qty') || !has('Min Price')) continue;
    guides.push({
      kind, i: kind === 'sold' ? si++ : ki++,
      g: {
        lots: val(get(kind === 'sold' ? 'Times Sold' : 'Total Lots')) ?? 0,
        qty: val(get('Total Qty')) ?? 0,
        min: val(get('Min Price')), avg: val(get('Avg Price')), qtyAvg: val(get('Qty Avg Price')), max: val(get('Max Price')),
      },
    });
  }
  const pick = (k: 'sold' | 'stock', slot: number): Guide | null => guides.find((x) => x.kind === k && x.i === slot)?.g ?? null;
  return { currency: cur || null, sold: [pick('sold', 0), pick('sold', 1)], stock: [pick('stock', 0), pick('stock', 1)] };
}

/**
 * catalogPG.asp가 돌려준 문서를 가른다.
 *  - 429 잠금 문구 → quota   - "Page Not Found" 제목 · notFound 주소 → notFound
 *  - 요약 표(Total Qty)가 있으면 → ok   - 표는 없고 목록 머리(Sort By)만 있는 완성 문서(유효 부품 + 없는 색) → notFound(= 그 색으로는 살 수 없다)
 *  - 그 밖(head만 온 2KB · WAF 챌린지 문서 · body가 비어 있음) → waiting. 이걸 notFound로 굳히면 24시간 동안 없는 부품이 되므로 절대 하지 않는다
 */
export function classifyPrice(html: string, url = ''): Doc<PricePage> {
  if (/error\.page/.test(url) || quotaLike(0, bodyText(html)) || quotaLike(0, titleOf(html))) return { kind: 'quota' };
  if (isNotFoundDoc(html, url)) return { kind: 'notFound' };
  if (/Total\s?Qty/.test(html)) {
    const page = parsePriceTables(html);
    if (page.sold.some(Boolean) || page.stock.some(Boolean)) return { kind: 'ok', value: page };
  }
  if (/Sort\s?By/.test(html) && /<\/html>\s*$/i.test(html)) return { kind: 'notFound' };
  return { kind: 'waiting' };
}

/** Color Info 탭 — "이름 (수량)"이 앵커 바깥 괄호로 붙는다. 수량은 그 색의 판매 중 lot 수. 0은 "(Not Applicable)"이라 뺀다 */
export function parseColors(html: string): ColorEntry[] {
  const out: ColorEntry[] = [];
  const seen = new Set<number>();
  for (const m of html.matchAll(/showInventoryWithColor\(\s*(\d+)\s*\)[^>]*>[^<]*<\/a>\s*\((\d[\d,]*)\)/gi)) {
    const id = Number(m[1]);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ color_id: id, quantity: Number(m[2]!.replace(/,/g, '')) });
  }
  return out;
}

/** 부품번호 -> BrickLink 내부 idItem (_var_item = { idItem: 264, ... }) */
export const parseIdItem = (html: string): number | null => {
  const n = Number(/_var_item\s*=\s*\{\s*idItem\s*:\s*(\d+)/.exec(html)?.[1] ?? 0);
  return n > 0 ? n : null;
};

/** catalogitem.page — 부품번호가 있고 idItem이 읽히면 ok. 색 목록(Color Info)도 같은 문서에 있다 */
export function classifyItemPage(html: string, url = ''): Doc<{ idItem: number; colors: ColorEntry[] }> {
  if (/error\.page/.test(url) || quotaLike(0, bodyText(html)) || quotaLike(0, titleOf(html))) return { kind: 'quota' };
  if (isNotFoundDoc(html, url)) return { kind: 'notFound' };
  const idItem = parseIdItem(html);
  if (idItem) return { kind: 'ok', value: { idItem, colors: parseColors(html) } };
  return { kind: 'waiting' };
}

// ───────── lots (catalogifs.ajax 의 JSON) ─────────
export type LotRaw = {
  qty: number; cond: 'N' | 'U';
  price: string;     // mInvSalePrice — 판매자 통화의 정밀한 값 ("EUR 0.0034", "AU $0.004")
  display: string;   // mDisplaySalePrice — 화면 통화, 정수로 반올림돼 싼 부품엔 너무 거칠다 (폴백용)
  lotId: number; store: string; seller: string; cc: string; country: string; feedback: number;
};
export type LotsRaw = { total: number; lots: LotRaw[]; blNo?: string };
export type Hit = { status: number; text: string } | { err: string };

/** ajax 응답 -> lots. WAF 챌린지가 HTML로 오면 'notJson'(카탈로그 페이지를 한 번 거쳐 토큰을 새로 받고 다시 부른다) */
export function parseLots(hit: Hit, colorId: number): { kind: 'quota' } | { kind: 'notJson'; status: number } | { kind: 'notFound' } | { kind: 'ok'; value: LotsRaw } {
  if ('err' in hit) throw new Error(`catalogifs: ${hit.err}`);
  if (quotaLike(hit.status, hit.text)) return { kind: 'quota' };
  let j: any = null;
  try { j = JSON.parse(hit.text); } catch { /* 아래 */ }
  if (!j || typeof j !== 'object') return { kind: 'notJson', status: hit.status };
  if (j.returnCode !== 0) {
    if (quotaLike(0, String(j.returnMessage ?? ''))) return { kind: 'quota' };
    throw new Error(`catalogifs: ${j.returnCode} ${j.returnMessage ?? ''}`);
  }
  // 모르는 색이면 BrickLink는 '모든 색'(idColor -1)으로 답한다 — 그건 이 색이 아니다
  if (Number(j.idColor) !== colorId || !Array.isArray(j.list) || Number(j.total_count) === 0) return { kind: 'notFound' };
  const lots: LotRaw[] = (j.list as any[]).map((l) => ({
    qty: Number(l.n4Qty) || 0, cond: l.codeNew === 'U' ? 'U' : 'N',
    price: String(l.mInvSalePrice ?? ''), display: String(l.mDisplaySalePrice ?? ''),
    lotId: Number(l.idInv) || 0, store: String(l.strStorename || l.strSellerUsername || ''), seller: String(l.strSellerUsername ?? ''), cc: String(l.strSellerCountryCode ?? ''),
    country: String(l.strSellerCountryName ?? ''), feedback: Number(l.n4SellerFeedbackScore) || 0,
  }));
  return { kind: 'ok', value: { total: Number(j.total_count) || lots.length, lots } };
}
