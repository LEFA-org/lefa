// 사진 편집 점검 (ko) — 고른 영역이 잘림 · 흐려짐 (apps/api/src/lib/media-scene/quality photoItems)
import type { Catalog } from '..';

export const mediaPhoto: Catalog = {
  'Slide {n}: this photo will look blurry': '{n}번째 장: 사진이 흐리게 보일 수 있어요',
  'Scene {n}: this photo will look blurry': '{n}번째 장면: 사진이 흐리게 보일 수 있어요',
  'Slide {n}: part of the area you picked is cut off': '{n}번째 장: 고른 영역의 일부가 잘려요',
  'Scene {n}: part of the area you picked is cut off': '{n}번째 장면: 고른 영역의 일부가 잘려요',
  'The close-up point is outside your crop. Widen the crop with “Edit photo”, or move the point.': '가까이 보는 점이 자른 영역 밖에 있어요. “사진 편집”에서 더 넓게 자르거나 점을 옮겨 주세요.',
  'At {ratio}, the frame cuts into your crop. Fix shows the whole area, or crop again with “Edit photo”.': '{ratio} 화면에서는 자른 영역이 일부 잘려요. “고치기”를 누르면 전체가 보이고, “사진 편집”에서 다시 자를 수도 있어요.',
  'The photo is stretched to {pct}% of its real size. Fix zooms out so it stays sharper.': '사진을 원래 크기의 {pct}%까지 늘리고 있어요. “고치기”를 누르면 확대를 줄여서 더 선명해져요.',
  'The photo is stretched to {pct}% of its real size. Use a larger photo.': '사진을 원래 크기의 {pct}%까지 늘리고 있어요. 더 큰 사진을 써 주세요.',
};
