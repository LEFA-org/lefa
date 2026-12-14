// Ops › Funnel · Media Lab (ja) — components/media/OpsMediaFunnel (W2-1 · E-18 · N-13). staff만 보는 화면
import type { Catalog } from '..';

export const mediaW2a: Catalog = {
  // ステップ
  'Media Lab steps': 'Media Labのステップ',
  'Opened Media Lab': 'Media Labを表示', 'Accounts that opened any Media Lab screen, once a day.': 'Media Labの画面をどれか一つでも開いたアカウントです。1日に1回だけ数えます。',
  'Made a project': 'プロジェクトを作成', 'Accounts that made a new video project.': '新しい動画プロジェクトを作ったアカウントです。',
  'Brought in files': 'ファイルを追加', 'Accounts whose project got a 3D model, photos, videos, music or a logo — from a work or uploaded.': 'プロジェクトに3Dモデル、写真、動画、音楽、ロゴを入れたアカウントです。作品から取り込んだものもアップロードしたものも数えます。',
  'Played the preview': 'プレビューを再生', 'Accounts that pressed play in the Quick or Advanced editor.': 'クイック作成か微調整で再生を押したアカウントです。',
  'Started an export': '書き出しを開始', 'Accounts that started making an image or video. Try again counts as a new start.': '画像や動画を作り始めたアカウントです。やり直しも新しい開始として数えます。',
  'Export finished': '書き出し完了', 'Accounts with at least one finished image or video, including the older turntable maker.': '画像や動画を1つ以上作り終えたアカウントです。以前の回転動画作成機能で作ったものも含みます。',
  'Every Media Lab step is done by a signed-in creator, so each step is compared with the one just before it: of the accounts at the step before, how many also did this one in the period.':
    'Media Labのステップはすべてログインしたクリエイターが行うため、ステップごとに直前のステップと比べます。直前のステップのアカウントのうち、この期間にこのステップまで進んだ数を表示します。',
  'No one used Media Lab in these two periods yet.': 'どちらの期間にも、まだMedia Labを使った人はいません。',
  '{pct} went on from the step before': '直前のステップから進んだ割合: {pct}',
  'Accounts that stopped here: {n}': 'ここで止まったアカウント: {n}',
  // 日・週ごとの表
  'Accounts per day': '日ごとのアカウント数', 'Accounts per week': '週ごとのアカウント数', 'Group the table by': '表の集計単位', Days: '日別', Weeks: '週別',
  'Week starting': '週の始まり', 'Nothing in this period.': 'この期間にはありません。',
  'Weeks start on Monday (UTC). Each cell counts an account once.': '週は月曜日(UTC)に始まります。各セルでは1つのアカウントを1回だけ数えます。',
  'Each cell counts an account once a day.': '各セルでは1つのアカウントを1日に1回だけ数えます。',
  // 書き出し
  'Finished, of finished or failed': '完了の割合(完了と失敗のうち)', 'Typical time to finish': 'かかった時間の目安',
  'Exports started': '開始した書き出し', 'Exports finished': '完了した書き出し', 'Exports failed': '失敗した書き出し',
  'Counts exports, not accounts. The typical time is the middle value from start to finish. A tab that was closed or a cancelled export is neither finished nor failed.':
    'アカウントではなく書き出しの数を数えます。かかった時間の目安は、開始から終了までの時間の中央値です。タブを閉じた書き出しやキャンセルした書き出しは、完了にも失敗にも入れません。',
  'Why exports failed': '書き出しが失敗した理由', 'Error code': 'エラーコード', 'Other reason': 'その他の理由',
  'Codes with fewer than 5 · {n}': '5回未満のコード · {n}', 'No failed exports in this period.': 'この期間に失敗した書き出しはありません。',
  // そのほか
  'Also counted': 'そのほかの指標',
  'Make a video on a work page': '作品ページの「動画を作る」', 'Make a video in Work editor': '作品エディターの「動画を作る」', 'New project in My Media': 'マイメディアの新しいプロジェクト',
  'Accounts that came back to a project': 'プロジェクトに戻ってきたアカウント', 'Projects archived': 'アーカイブしたプロジェクト',
  'Clicks count every time. Coming back means opening a project on a later day than it was made.': 'クリックは押すたびに数えます。「戻ってきた」は、作った日より後の日にプロジェクトを開いたことを指します。',
  // デバイス・ブラウザ
  'By device and browser': 'デバイス・ブラウザ別', 'Device and browser': 'デバイス・ブラウザ', 'Most common error': 'いちばん多いエラー',
  Computer: 'パソコン', Mobile: 'モバイル', Tablet: 'タブレット', 'Other browser': 'その他のブラウザ',
  'Other devices and browsers · {n}': 'その他のデバイス・ブラウザ · {n}',
  'Only the kind of device and the browser family are kept, never the version or the full browser details. Groups with fewer than 5 exports are put together.':
    'デバイスの種類とブラウザの系統だけを残し、バージョンやブラウザ情報そのものは残しません。書き出しが5回未満のグループはまとめます。',
  'No exports in this period.': 'この期間に書き出しはありません。',
};
