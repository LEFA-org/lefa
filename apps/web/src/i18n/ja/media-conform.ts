// Media Lab 文言スライス (ja) — エンディング文言 (Closing line) 欄の状態と Quick のセーフゾーン表示 (設計 ED18 · ED20 · ED26 · ED27)。英語の文がキー
import type { Catalog } from '..';

export const mediaConform: Catalog = {
  // Words › Closing line
  'Work address': '作品のアドレス',
  'Nothing shown': '表示なし',
  'The last line of the ending card. Empty shows your work’s address.': 'エンディングカードの最後の行です。空のままなら作品のアドレスが入ります。',
  'The last line of the ending card. Empty shows no line.': 'エンディングカードの最後の行です。空のままなら締めの一言は出ません。',
  'Empty, so the ending shows the work’s address: {address}. Public works only.': '空なので、エンディングには作品のアドレスが入ります: {address}。公開作品のみです。',
  'This work is private, so no address is shown. Leave it empty for no closing line, or type your own.': '非公開の作品なので、アドレスは表示されません。空のままなら締めの一言は出ません。自分で入力することもできます。',
  'Left empty, the ending has no closing line.': '空のままなら、エンディングに締めの一言は出ません。',
  'This template has no ending card, so there is no closing line. Pick Instructions Promo Light or another template with an ending.': 'このテンプレートにはエンディングカードがないため、締めの一言もありません。Instructions Promo Light など、エンディングのあるテンプレートを選んでください。',
  'Fits the safe zone in 1 line.': 'セーフゾーン内に 1 行で収まります。',
  'Fits the safe zone in {n} lines.': 'セーフゾーン内に {n} 行で収まります。',
  'Wraps to {n} lines and doesn’t fit the safe zone. Shorten it to keep it visible.': '{n} 行に折り返され、セーフゾーンに収まりません。見えるように短くしてください。',
  'Runs into the bottom {pct}%, where Reels covers the video. Use Move up in the preview, or shorten it.': '下 {pct}% にかかっています。リールが動画を隠す範囲です。プレビューの「上へ移動」を押すか、締めの一言を短くしてください。',
  'Runs outside the safe zone. Use Move in in the preview, or shorten it.': 'セーフゾーンの外にあります。プレビューの「内側へ移動」を押すか、締めの一言を短くしてください。',
  'Runs outside the safe zone. Shorten it, or move the text in Fine-tune.': 'セーフゾーンの外にあります。締めの一言を短くするか、「細かく調整」で文字を移動してください。',
  '1 character too many. Shorten it to {max} or fewer.': '1 文字多いです。{max} 文字以内に短くしてください。',
  '{n} characters too many. Shorten it to {max} or fewer.': '{n} 文字多いです。{max} 文字以内に短くしてください。',
  'Use the address': '作品のアドレスを使う',
  'Clear this line': 'この行を消す',
  'Clears this line': 'この行が消えます',
  // Quick セーフゾーン表示
  'Top {pct}%': '上 {pct}%',
  'Bottom {pct}%': '下 {pct}%',
  'Title and closing line are in the bottom {pct}%.': 'タイトルと締めの一言が下 {pct}% の範囲にあります。',
  'Title is in the bottom {pct}%.': 'タイトルが下 {pct}% の範囲にあります。',
  'Closing line is in the bottom {pct}%.': '締めの一言が下 {pct}% の範囲にあります。',
  'Text is in the bottom {pct}%.': '文字が下 {pct}% の範囲にあります。',
  'Text is outside the safe zone.': '文字がセーフゾーンの外にあります。',
  'Move up': '上へ移動',
  'Move in': '内側へ移動',
  'The safe zone is for 9:16 videos.': 'セーフゾーンは 9:16 の動画向けです。',
  // 書き出しの確認 · サーバー
  'The closing line is too long': '締めの一言が長すぎます',
  'It has {chars} characters and the limit is {max}. Shorten it in Words, under Closing line.': '{chars} 文字で、上限は {max} 文字です。「文言」の「締めの一言」で短くしてください。',
  'Shorten the closing line first.': 'まず締めの一言を短くしてください。',
  'The closing line is too long. Shorten it and try again.': '締めの一言が長すぎます。短くしてからもう一度お試しください。',
};
