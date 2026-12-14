// Media Lab 実物レゴクリエイター対応 P0 · 写真・動画の入力の安定化 (ja) — media-physical-config の HEIC の案内、追加した HEVC 動画の案内 (components/media/{NewProject,AssetUpload})
// 日本語は下書き (検収が必要)
import type { Catalog } from '..';

export const mediaPhysical: Catalog = {
  '{name} is a HEIC photo, which browsers can’t read. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then take the photo again. Or save a copy as JPEG and add that.':
    '{name}はHEIC形式の写真で、ブラウザでは読み込めません。iPhoneでは「設定」›「カメラ」›「フォーマット」で「互換性優先」を選んでから撮り直してください。または、JPEGのコピーを作って追加してください。',
  '{name} uses HEVC (H.265), which many browsers can’t play. It was added, but it may not export. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then record again. Or save a copy as H.264 MP4.':
    '{name}はHEVC(H.265)の動画で、多くのブラウザでは再生できません。追加はしましたが、書き出せないことがあります。iPhoneでは「設定」›「カメラ」›「フォーマット」で「互換性優先」を選んでから撮り直してください。または、H.264のMP4のコピーを追加してください。',
  '{name} looks like a video, but we can’t read it. Save or export it again as MP4 or MOV, then add that file.':
    '{name}は動画のようですが、読み込めません。MP4またはMOVで保存し直すか書き出してから、そのファイルを追加してください。',
};
