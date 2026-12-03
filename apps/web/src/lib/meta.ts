// 화면 제목: 'Explore' → 'Explore · Lefa' (Next 메타데이터의 title template 자리)
export const DESCRIPTION = 'Share LEGO builds in 3D — pose them, pin comments on parts, and build them yourself.';

type Extra = { description?: string; template?: string };
export function title(t: string | null | undefined, o: Extra = {}) {
  const full = t ? (o.template ?? '%s · Lefa').replace('%s', t) : 'Lefa';
  return [
    { title: full },
    { name: 'description', content: o.description ?? DESCRIPTION },
  ];
}
export const studioTitle = (t?: string) => (t ? title(t, { template: '%s · Studio · Lefa' }) : title('Studio'));

/** meta 함수가 받는 matches에서 사이트 주소 (루트 loader의 origin) */
export const originOf = (matches: readonly ({ id: string; loaderData?: unknown } | undefined)[]) =>
  (matches.find((m) => m?.id === 'root')?.loaderData as { origin?: string } | undefined)?.origin ?? '';

/** 공유 카드 주소 뒤에 붙이는 짧은 값 — 내용이 바뀌면 바뀌어, SNS가 예전 카드를 붙들고 있지 않게 */
export function cardVersion(...parts: (string | null | undefined)[]) {
  let h = 5381;
  for (const c of parts.join('|')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return h.toString(36);
}

type Share = { origin: string; path: string; title: string; description?: string; image?: string | null; type?: 'website' | 'article' | 'profile' };
/**
 * 공유 미리보기 · 검색엔진 (S1 · SHW-03): canonical · Open Graph · Twitter 카드. 주소는 모두 절대 주소로.
 * image는 /og/… 공유 카드(1200×630) 또는 사진 주소, 없으면 사이트 기본 카드
 */
export function share(s: Share) {
  const abs = (p: string) => (/^https?:\/\//.test(p) ? p : `${s.origin}${p}`);
  const url = abs(s.path); const image = abs(s.image ?? '/og/default.png');
  const description = s.description?.trim() || DESCRIPTION;
  const card = image.startsWith(`${s.origin}/og/`);
  return [
    { tagName: 'link', rel: 'canonical', href: url },
    { property: 'og:site_name', content: 'Lefa' },
    { property: 'og:type', content: s.type ?? 'website' },
    { property: 'og:url', content: url },
    { property: 'og:title', content: s.title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: image },
    ...(card ? [{ property: 'og:image:width', content: '1200' }, { property: 'og:image:height', content: '630' }] : []),
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: s.title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
  ];
}
