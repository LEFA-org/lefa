// 사진 편집 점검 (ja) — 고른 영역이 잘림 · 흐려짐 (apps/api/src/lib/media-scene/quality photoItems)
import type { Catalog } from '..';

export const mediaPhoto: Catalog = {
  'Slide {n}: this photo will look blurry': '{n}枚目: 写真がぼやけて見える可能性があります',
  'Scene {n}: this photo will look blurry': 'シーン{n}: 写真がぼやけて見える可能性があります',
  'Slide {n}: part of the area you picked is cut off': '{n}枚目: 選んだ範囲の一部が切れています',
  'Scene {n}: part of the area you picked is cut off': 'シーン{n}: 選んだ範囲の一部が切れています',
  'The close-up point is outside your crop. Widen the crop with “Edit photo”, or move the point.': '寄りで見せる点が切り抜きの外にあります。「写真を編集」で切り抜きを広げるか、点を動かしてください。',
  'At {ratio}, the frame cuts into your crop. Fix shows the whole area, or crop again with “Edit photo”.': '{ratio}では切り抜いた範囲の一部が切れます。「修正」で全体を表示するか、「写真を編集」で切り抜き直してください。',
  'The photo is stretched to {pct}% of its real size. Fix zooms out so it stays sharper.': '写真を元のサイズの{pct}%まで拡大しています。「修正」で拡大を抑えると鮮明になります。',
  'The photo is stretched to {pct}% of its real size. Use a larger photo.': '写真を元のサイズの{pct}%まで拡大しています。より大きい写真を使ってください。',
};
