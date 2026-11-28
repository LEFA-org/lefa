// 화면 제목: 'Explore' → 'Explore · Lefa' (Next 메타데이터의 title template 자리)
export const DESCRIPTION = 'Share LEGO builds in 3D — pose them, pin comments on parts, and build them yourself.';

type Extra = { description?: string; image?: string | null; template?: string };
export function title(t: string | null | undefined, o: Extra = {}) {
  const full = t ? (o.template ?? '%s · Lefa').replace('%s', t) : 'Lefa';
  return [
    { title: full },
    { name: 'description', content: o.description ?? DESCRIPTION },
    ...(o.image ? [{ property: 'og:image', content: o.image }] : []),
  ];
}
export const studioTitle = (t?: string) => (t ? title(t, { template: '%s · Studio · Lefa' }) : title('Studio'));
