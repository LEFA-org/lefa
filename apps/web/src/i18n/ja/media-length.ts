// Media Lab 영상 길이 (Auto · 목표 길이 · Manual · Full Build) — 편집기 Length 칩 · 새 프로젝트 안내 · 내보내기 "오래 걸려요" 점검
import type { Catalog } from '..';

export const mediaLength: Catalog = {
  'Auto': '自動',
  'Manual': '手動',
  'Full Build': 'フルビルド',
  'Custom length (seconds)': '長さを入力（秒）',
  'Set length': '長さを適用',
  'The length is set to fit the template.': '長さはテンプレートに合わせて自動で決まります。',
  'The length is set to fit the template. You can change it in the editor.': '長さはテンプレートに合わせて自動で決まります。エディターで変更できます。',
  'You changed scene lengths. Pick Auto or a length to let the template set it again.': 'シーンの長さを手動で変更しました。自動か好きな長さを選ぶと、テンプレートが長さを決め直します。',
  'The scenes are fitted to this length.': 'シーンをこの長さに合わせてあります。',
  'Show every part, one after another.': 'すべてのパーツを一つずつ順番に見せます。',
  'This video will take a while to make': '動画の作成に時間がかかります',
  'About {from} to {to} seconds on a recent laptop, and much longer on slower devices. Keep this tab open while it works. 720p is faster.': '最近のノートパソコンでは約{from}〜{to}秒、処理の遅い端末ではさらに長くかかります。作成中はこのタブを開いたままにしてください。720pにすると速くなります。',
  'About {from} to {to} seconds on a recent laptop, and much longer on slower devices. Keep this tab open while it works. A shorter video is faster.': '最近のノートパソコンでは約{from}〜{to}秒、処理の遅い端末ではさらに長くかかります。作成中はこのタブを開いたままにしてください。動画を短くすると速くなります。',
};
