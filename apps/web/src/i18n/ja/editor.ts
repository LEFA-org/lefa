// editor 묶음 (ja) — S1 남은 것: Links 탭 줄 편집(WE04), 저장하지 못했을 때(WE06), 휴대폰 저장 막대(WEM02 · 03), 갤러리 동영상(IMP-02)
import type { Catalog } from '..';

export const editor: Catalog = {
  // Links 탭 (WE04 · WEM02)
  'Move {name}': '{name}を移動', 'Rebrickable, my store…': 'Rebrickable、マイストア…', 'Save links': 'リンクを保存',
  'unit:link needs fixing': '直すリンク {n}件', 'A work can have up to 8 sales and download links.': '1つの作品に販売・ダウンロードリンクを8個まで付けられます。',
  // 저장하지 못했을 때 (WE06)
  'Couldn’t save your changes': '変更を保存できませんでした', 'Couldn’t save your changes.': '変更を保存できませんでした。',
  'Check your connection and try again. Your edits are still here.': '接続を確認してもう一度お試しください。編集した内容はそのまま残っています。',
  'Couldn’t save your links': 'リンクを保存できませんでした', 'Couldn’t save your links.': 'リンクを保存できませんでした。',
  '“{name}”: {reason} Fix it and save again. Your other links are unchanged.': '「{name}」: {reason} 直してからもう一度保存してください。ほかのリンクは変わっていません。',
  'Your links are unchanged.': 'リンクは変わっていません。', 'Fix the link': 'リンクを直す', 'Couldn’t save': '保存できませんでした', 'Saving…': '保存中…',
  // 갤러리 동영상 (IMP-02)
  'A video can’t be the cover. Choose a photo.': '動画は表紙にできません。写真を選んでください。',
  '{name}: videos can be MP4, MOV or WebM, up to {mb} MB.': '{name}: 動画はMP4、MOV、WebMで、{mb}MBまでです。',
  'Couldn’t upload. Check your connection and try again.': 'アップロードできませんでした。接続を確認してもう一度お試しください。',
  'Remove video': '動画を削除', 'Video removed': '動画を削除しました', 'Video added': '動画を追加しました',
  'Move video {n} earlier': '{n}本目の動画を前へ', 'Move video {n} later': '{n}本目の動画を後ろへ', 'Add photos or videos': '写真や動画を追加',
  'Photos: JPEG, PNG, WebP up to 20 MB. Videos: MP4, MOV or WebM up to {mb} MB. Drop files on Add. Drag them or use the arrows to change the order.':
    '写真: JPEG、PNG、WebP(20MBまで)。動画: MP4、MOV、WebM({mb}MBまで)。ファイルは「追加」にドロップしてください。順番はドラッグか矢印で変えられます。',
};
