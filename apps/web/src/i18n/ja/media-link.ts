// Media Lab テンプレート統合 C (ja) — 説明書PRの最後の一文 = 説明書リンク: Words › Closing line を普通のテキスト項目に、"Add my instructions link" (設計 D11 TPL01 · TPL04 · TPL04b · TPLM03)
import type { Catalog } from '..';

export const mediaLink: Catalog = {
  // テンプレート (media-scene/templates — 一覧 · 公開ページ · ギャラリーカード)
  'Instructions Promo': '説明書プロモ',
  'Cover, facts and your instructions link.': '表紙と情報、最後に説明書リンクを見せます。',
  'Your cover image, the part count and size, and your instructions link as the last line. Uses your cover and details only, not PDF pages.':
    '表紙画像、パーツ数とサイズ、そして最後の行に説明書リンクを入れます。PDFのページではなく、表紙と情報だけを使います。',
  'Get the instructions': '説明書を手に入れる',
  'Cover, facts, instructions link': '表紙、情報、説明書リンク',
  // Words › Closing line
  'Show the closing line': '締めの一言を表示',
  'This is the last line of the video.': '動画の最後の一文です。',
  'Off, so the video ends without a closing line.': 'オフなので、締めの一言なしで動画が終わります。',
  'Add my instructions link': '説明書リンクを入れる',
  'Instructions: {address}': '説明書: {address}',
  'Adds “{line}”.': '「{line}」を入れます。',
  'Adds “{line}” after your text.': '書いた文の後ろに「{line}」を付けます。',
  'Remove the link': 'リンクを外す',
  'There is no room for the link. Shorten your text first.': 'リンクを入れる余白がありません。先に文を短くしてください。',
  'Couldn’t add the link.': 'リンクを入れられませんでした。',
  'This work is private, so it has no page address to link. Publish it first, or type your own link.': '非公開の作品なので、リンクできるページのアドレスがありません。先に公開するか、リンクを直接入力してください。',
  'A model you uploaded has no work page yet, so there is no link to add. Publish the work first.': 'アップロードしたモデルにはまだ作品ページがないため、入れられるリンクがありません。先に作品を公開してください。',
  'This is a sample model, so there is no work page of yours to link. Type your own words instead.': 'サンプルモデルなので、リンクできるあなたの作品ページがありません。代わりに伝えたいことを直接入力してください。',
  'There is no 3D model from your works here, so there is no work page to link.': 'あなたの作品の3Dモデルがないため、リンクできる作品ページがありません。',
  'These words change this video only. Click a line in the preview to edit, move or delete it.': 'ここで変えたテキストはこの動画だけに反映されます。プレビューで文字をクリックすると、編集・移動・削除ができます。',
  // プレビューのツールバー · スマホのシート
  'Edit the closing line': '締めの一言を編集',
  'Move down': '下へ移動',
  'This line in the video': '動画内のこの一文',
  // レビュー反映: 公開をやめた後に残った古いアドレス · 空のとき (TPL04b) · 書き出しチェック
  'Empty, so the video ends with “View on Lefa” and your work’s address. Public works only.': '空なので、動画は「Lefaで見る」と作品のアドレスで終わります。公開作品のみです。',
  'The link in your closing line no longer opens a public page.': '締めの一言のリンク先が、公開ページではなくなりました。',
  'The closing line links to a page that doesn’t open': '締めの一言のリンク先が開きません',
  'The link in your closing line no longer opens a public page. Remove it, or publish the work again.': '締めの一言のリンク先が、公開ページではなくなりました。リンクを外すか、作品をもう一度公開してください。',
};
