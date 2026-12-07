// Media Lab v2 · エンディングカードと正直さのルール (ja) — @api/lib/media-scene/ending · templates · visual-build · quality, lib/media/text-format, routes/studio-media-project-quick, editor/TextPanel · Timeline
import type { Catalog } from '..';

export const mediaEnding: Catalog = {
  'View on Lefa': 'Lefaで見る',
  'Work page': '作品ページ',
  'Work page address': '作品ページのアドレス',
  'Shows the address of your work page once the work is public. Until then the text stays hidden.': '作品を公開すると作品ページのアドレスが表示されます。それまでこの文字は表示されません。',
  'The address of your public work page. A video can’t hold a link, so it shows as text.': '公開した作品ページのアドレスです。動画にはリンクを入れられないので、文字で表示します。',
  'Without steps, this part shows the outside of the model instead. You can turn on a visual build, which shows the look, not the real order.': '組み立て手順がない場合、この部分はモデルの外観を見せます。組み立ての演出をオンにもできますが、実際の順番ではなく見た目だけです。',
  Exterior: '外観',
  'Show a visual build (not the real order)': '組み立てる様子を見せる（実際の順番ではありません）',
  'Visual build on': '組み立ての演出をオンにしました',
  'Visual build off': '組み立ての演出をオフにしました',
  'Bricks land from the bottom up. Your file has no build steps, so this shows the look, not the real order.': 'ブリックが下から積み上がります。ファイルに組み立て手順がないので、実際の順番ではなく見た目だけを見せます。',
  'Your file has no build steps, so this part shows the outside of the model instead of a made-up build.': 'ファイルに組み立て手順がないので、実際にはない組み立ての代わりに、モデルの外観を見せます。',
  '{label} doesn’t match the work’s details': '{label}が作品の情報と合っていません',
  'Text doesn’t match the work’s details': '文字が作品の情報と合っていません',
  '“{claim}” differs from the part count in the work’s details ({value}). Use the real number, or show the part count instead.': '作品の情報の部品数と違う数字があります：「{claim}」（作品の情報：{value}個）。実際の数を使うか、代わりに部品数の文字を表示してください。',
  '“{claim}” differs from the size in the work’s details ({value}). Use the real size, or show the size instead.': '作品の情報のサイズと違う数字があります：「{claim}」（作品の情報：{value}）。実際のサイズを使うか、代わりにサイズの文字を表示してください。',
};
