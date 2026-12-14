// Media Lab 実物レゴクリエイター対応 P0 · 写真・動画の入力の安定化 (ja) — media-physical-config の HEIC · MOV の案内、追加した HEVC 動画の案内 (components/media/{NewProject,AssetUpload})
// 日本語は下書き (検収が必要)
import type { Catalog } from '..';

export const mediaPhysical: Catalog = {
  '{name} is a HEIC photo, which browsers can’t read. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then take the photo again. Or save a copy as JPEG and add that.':
    '{name}はHEIC形式の写真で、ブラウザーでは読み込めません。iPhoneでは「設定」›「カメラ」›「フォーマット」で「互換性優先」を選んでから撮り直してください。または、JPEGのコピーを作って追加してください。',
  '{name} is a MOV video, which can’t be used yet. Save or export it as an H.264 MP4 and add that. On iPhone, Settings › Camera › Formats › Most Compatible makes new videos H.264.':
    '{name}はMOV形式の動画で、まだ使えません。H.264のMP4として保存または書き出してから追加してください。iPhoneでは「設定」›「カメラ」›「フォーマット」›「互換性優先」を選ぶと、新しく撮る動画がH.264になります。',
  '{name} uses HEVC (H.265), which many browsers can’t play. It was added, but it may not export. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then record again. Or save a copy as H.264 MP4.':
    '{name}はHEVC(H.265)の動画で、多くのブラウザーでは再生できません。追加はしましたが、書き出せないことがあります。iPhoneでは「設定」›「カメラ」›「フォーマット」で「互換性優先」を選んでから撮り直してください。または、H.264のMP4のコピーを追加してください。',
};
