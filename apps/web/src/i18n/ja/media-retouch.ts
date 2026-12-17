// Media Lab 画像モードの補正 (FT-MI-R0~R4b · RM1): 「見た目」の場所が補正になり、背景・照明・ロゴ・ブランドは詳細へ移りました。英語の文がそのままキー
import type { Catalog } from '..';

export const mediaRetouch: Catalog = {
  Retouch: '補正',
  'Retouch presets': '補正プリセット',
  Original: '元の画像',
  Vignette: 'ビネット',
  Spotlight: 'スポットライト',
  Warm: '暖かく',
  Cool: 'クール',
  Vivid: 'あざやか',
  Matte: 'マット',
  Mono: 'モノクロ',
  Strength: '強さ',
  'Applies the same to the preview and the file you download.': 'プレビューとダウンロードするファイルに同じように適用されます。',
  'Pick a preset to set its strength.': 'プリセットを選ぶと強さを決められます。',
  'Background · lighting': '背景・照明',
  'Logo · brand': 'ロゴ・ブランド',
  'Your logo sits over the image. Add one, or apply a brand preset.': 'ロゴは画像の上に重なります。ロゴを追加するか、ブランドプリセットを適用してください。',
};
