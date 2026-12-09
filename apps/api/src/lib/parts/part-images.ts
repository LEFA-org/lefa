// 작품의 부품 목록에 붙일 부품 그림 주소 (BrickLink 카탈로그 그림). 줄마다 LDraw → BrickLink 번호 · 색을 바꿔 주소만 만든다 — 밖에 묻지 않는다.
// 색 짝이 없거나 BrickLink 번호를 모르는 줄은 그림이 없다 (화면은 색 네모). 주소는 있어도 BrickLink에 그 색의 그림이 없으면 화면이 색 네모로 돌아간다
import { catalog, toBrickLink } from './catalog';
import { partImage, partImageProviderId, providerCredit, type ImageCredit } from './part-image-provider';

export async function partImageMap(lines: { designation: string; color: { code: number } }[]): Promise<{ images: Record<string, string>; credit: ImageCredit | null }> {
  const provider = partImageProviderId(); if (provider === 'none') return { images: {}, credit: null };
  const cat = await catalog(); const out: Record<string, string> = {};
  for (const l of lines) {
    const b = toBrickLink(cat, l.designation, l.color.code);
    if (b.check?.includes('no BrickLink number') || b.check?.includes('isn’t in the LDraw library')) continue;
    const u = partImage(b.itemId, b.color, provider); if (u) out[`${l.designation.toLowerCase()}:${l.color.code}`] = u.url;
  }
  return { images: out, credit: Object.keys(out).length ? providerCredit(provider) : null };
}
