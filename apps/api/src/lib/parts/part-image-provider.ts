// 부품 그림을 어디서 가져오는가 — 바꿀 수 있게 한 곳에 모은다 (PART_IMAGE_PROVIDER).
//  · bricklink: BrickLink 카탈로그 그림(img.bricklink.com). 그 사용을 BrickLink가 허락했는지 확인하기 전까지는 운영에서 켜지 않는다
//  · none: 그림 없음 — 색 네모 (허락을 받기 전의 안전한 기본값)
// 설정이 없으면: 운영(NODE_ENV=production)은 none, 개발 · 테스트는 bricklink. 운영에서 켜려면 저장소 변수 PART_IMAGE_PROVIDER=bricklink 후 Deploy
// 다음 제공처(직접 그린 그림 · 사용 허락을 받은 그림)는 같은 모양으로 여기에 더한다: url()과 credit만 주면 목록 · 상세 화면은 그대로다
import { partImageUrl } from '../bricklink';

export type PartImageProviderId = 'bricklink' | 'none';
/** 그림 옆에 보여 줄 출처. 출처 표기는 사용 허락을 대신하지 않는다 — 그래도 어디서 온 그림인지는 밝힌다 */
export type ImageCredit = { name: string; href: string };
export type PartImage = { url: string; credit: ImageCredit };

export function partImageProviderId(env: Record<string, string | undefined> = process.env): PartImageProviderId {
  const v = env.PART_IMAGE_PROVIDER?.trim().toLowerCase();
  if (v === 'bricklink' || v === 'none') return v;
  return env.NODE_ENV === 'production' ? 'none' : 'bricklink';
}

/** 이 부품(BrickLink 번호) · 색(BrickLink 색 번호)의 그림. 없으면 null */
export function partImage(itemId: string, blColor: number | null, provider: PartImageProviderId = partImageProviderId()): PartImage | null {
  if (provider === 'bricklink') {
    const url = partImageUrl(itemId, blColor); if (!url) return null;
    return { url, credit: { name: 'BrickLink', href: `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(itemId)}${blColor ? `&idColor=${blColor}` : ''}` } };
  }
  return null;
}

/** 목록 전체에 붙일 출처 (그림이 하나라도 있을 때) */
export const providerCredit = (provider: PartImageProviderId = partImageProviderId()): ImageCredit | null => (provider === 'bricklink' ? { name: 'BrickLink', href: 'https://www.bricklink.com/' } : null);
