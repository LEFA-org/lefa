// 写真・3D タブの区分 (D31): 写真 / 3D モデルの二つ、撮影した写真の棚、訪問者向け 3D 表示の一枚のカード。用語はアプリの `表紙`
import type { Catalog } from '..';

export const studioShowcaseSections: Catalog = {
  'Cover: {name}': '表紙: {name}',
  'Cover and gallery · {n}': '表紙とギャラリー · {n} 件',
  'More actions for {name}': '{name} のその他の操作',
  'To 3D model': '3D モデルへ',
  'Shots from the model: {n} · in the gallery: {m}': 'モデルから撮った写真 {n} 枚 · ギャラリーで使用 {m} 枚',
  'No 3D model yet': '3D モデルはまだありません',
  'Add one so visitors can turn it around, and so you can take photos of it here.': 'モデルを追加すると、訪問者が回して見られ、ここで写真も撮れます。',
  'Drag to turn, scroll to zoom. Shooting a picture doesn’t change the model.': 'ドラッグで回転、スクロールで拡大します。写真を撮ってもモデルは変わりません。',
  'Camera actions': 'カメラの操作',
  'Use this angle as default view': 'この角度をデフォルトの視点にする',
  'More for the 3D view': '3D ビューのその他の操作',
  'Photos you took': '撮影した写真',
  'Photo you took {n}': '撮影した写真 {n}',
  'In gallery': 'ギャラリーで使用',
  'Photos you take are kept here first. To use one as the cover or in the gallery, pick it.': '撮った写真はまずここに保管されます。表紙やギャラリーに使うには、写真を選んでください。',
  'More details': '詳細',
  'This is how the 3D view looks on the work page. It is saved with the Save bar.': '作品ページでの 3D ビューの見え方です。下の保存バーでまとめて保存します。',
  'Turn the model, then press Use this angle as default view under the viewer.': 'モデルを回してから、ビューアの下の「この角度をデフォルトの視点にする」を押してください。',
  'Add a photo, or take one of your 3D model. The first one becomes the cover.': '写真を追加するか、3D モデルから撮ってみましょう。最初の 1 枚が表紙になります。',
  'Add a photo. The first one becomes the cover.': '写真を追加しましょう。最初の 1 枚が表紙になります。',
  'No photos yet. Your cover stays as it is; photos you take can join the gallery or replace the cover later.': 'まだ写真はありません。表紙はそのままで、撮った写真は後でギャラリーに入れたり表紙に変えたりできます。',
  'No photos yet. Turn the model to a good angle and press Shoot from this angle. You can use the photo as the cover.': 'まだ写真はありません。モデルを見やすい角度に回して「この角度で撮影」を押してください。その写真を表紙にできます。',
  'Change the cover': '表紙を変える',
};
