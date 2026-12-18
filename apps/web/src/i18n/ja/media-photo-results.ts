// Photo Mode · 撮影結果の保管 · 作品で使う (S-B): サーバー (lib/photo-results) が返す英語の文を訳す。画面の文言は撮影画面 (S-D) · 作品で使う (S-E) が別に足す
import type { Catalog } from '..';

export const mediaPhotoResults: Catalog = {
  'We couldn’t find that photo.': 'その写真が見つかりません。',
  'We couldn’t find that work.': 'その作品が見つかりません。',
  'That photo can’t be saved. Try taking it again.': 'この写真は保存できません。もう一度撮影してください。',
  'The shot settings can’t be saved. Try taking it again.': '撮影設定を保存できません。もう一度撮影してください。',
  'That version of the model isn’t available. Reload and try again.': 'このモデルのバージョンは使えません。再読み込みしてもう一度お試しください。',
  'We couldn’t read the photo. Try taking it again.': '写真を読み込めません。もう一度撮影してください。',
  'This photo is larger than 20 MB, so it can’t be saved.': 'この写真は 20 MB を超えているため保存できません。',
  'This photo is too large to save. Take it again at a smaller size.': 'この写真は大きすぎて保存できません。小さいサイズでもう一度撮影してください。',
  'The photo’s size doesn’t match the shot settings. Try taking it again.': '写真のサイズが撮影設定と一致しません。もう一度撮影してください。',
  'A transparent photo has to be a PNG.': '透過の写真は PNG でのみ保存できます。',
  'You can keep up to {max} photos for each work. Delete one you don’t need to take another.': '作品ごとに写真を {max} 枚まで保管できます。不要な写真を削除してから撮影してください。',
  'This photo is used in your work. Remove it from the work first.': 'この写真は作品で使われています。先に作品から外してください。',
  'Choose the photos to use.': '使う写真を選んでください。',
  'Choose how to use the photo.': '写真の使い方を選んでください。',
  'Choose one photo for the cover.': 'カバーにする写真を 1 枚だけ選んでください。',
  'This photo’s image is gone, so it can’t be used. Take it again.': 'この写真の画像ファイルがなくなったため使えません。もう一度撮影してください。',
  'This work has room for {room} more photos (up to {max}).': 'この作品にはあと {room} 枚の写真を追加できます (最大 {max} 枚)。',
};
