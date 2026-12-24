// Media Lab 書き出しパネル完了画面の "Write a post with it" (ja) — 作った画像・動画が付いた新しい投稿へつなぐボタン · 案内 · 拒否の文言。サーバー (lib/media-outputs startPostFromOutput) が返す英文もここで訳す。
// 'Write a progress post' は media-physical-p1 にある
import type { Catalog } from '..';

export const mediaPostStart: Catalog = {
  'Write a post with it': 'この結果で投稿を書く',
  'Write a showcase post': '展示の投稿を書く',
  'Write a general post': '一般の投稿を書く',
  'Opens a new post with this image attached. Nothing is public until you press Publish.': 'この画像が付いた新しい投稿が開きます。「公開」を押すまで、何も公開されません。',
  'Opens a new post with this video attached. Nothing is public until you press Publish.': 'この動画が付いた新しい投稿が開きます。「公開」を押すまで、何も公開されません。',
  'It saves a copy to your account first.': '先にアカウントへコピーを保存します。',
  'Couldn’t save it to your account': 'アカウントに保存できませんでした',
  'Couldn’t open the post. Check your connection and try again.': '投稿を開けませんでした。接続を確認して、もう一度お試しください。',
  // サーバーの拒否文言
  'This video is larger than 100 MB.': 'この動画は 100 MB を超えているため、投稿には使えません。',
  'This was made from a sample model, so it can’t be used in a post.': 'サンプルモデルで作った結果なので、投稿には使えません。',
  'We can’t tell what this was made from, so it can’t be used in a post.': '何から作ったか分からないため、投稿には使えません。',
};
