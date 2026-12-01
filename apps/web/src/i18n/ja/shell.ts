// 共通（ヘッダー・下のタブ・アカウントメニュー・よく使うボタン・単位）— 日本語
import type { Catalog } from '..';

export const shell: Catalog = {
  // ヘッダー・タブ・メニュー
  Explore: '見つける', Creators: 'クリエイター', Studio: 'スタジオ', Library: 'ライブラリ', Notifications: '通知', 'Notifications, {n} unread': '通知、未読{n}件',
  Search: '検索', Profile: 'プロフィール', 'Lefa home': 'Lefa ホーム', Main: 'メインメニュー', Tabs: 'タブ', Account: 'アカウント',
  'Your profile': 'プロフィール', Orders: '注文', Ops: '運営', Settings: '設定', 'Log out': 'ログアウト', 'Log in': 'ログイン', 'Sign up': '新規登録',
  Theme: 'テーマ', System: 'システム', Light: 'ライト', Dark: 'ダーク', Language: '言語',
  Appearance: '表示', 'System follows your device’s light or dark setting.': 'システムは端末のライト・ダーク設定に従います。',
  'Lefa’s menus and screens. What people write stays as they wrote it.': 'Lefa のメニューと画面の言語です。投稿された文章はそのまま表示されます。',
  // よく使うボタン
  Save: '保存', Cancel: 'キャンセル', Delete: '削除', Edit: '編集', Close: '閉じる', Back: '戻る', Next: '次へ', Done: '完了', Continue: '続ける', 'Try again': 'もう一度',
  Remove: '削除', Add: '追加', Upload: 'アップロード', Download: 'ダウンロード', Share: '共有', Copy: 'コピー', Copied: 'コピーしました', Open: '開く', More: 'もっと見る', 'Show more': 'もっと見る',
  Report: '報告', Block: 'ブロック', Unblock: 'ブロック解除', Follow: 'フォロー', Following: 'フォロー中', Like: 'いいね', Publish: '公開', Published: '公開中', Draft: '下書き',
  'Loading…': '読み込み中…', 'Something went wrong.': '問題が発生しました。', 'Page not found': 'ページが見つかりません',
  // 単位
  'unit:piece': '{n}個', 'unit:kind': '{n}種類', 'unit:part': 'パーツ{n}個', 'unit:line': '{n}行', 'unit:lot': '{n}ロット', 'unit:item': '{n}件',
  'unit:comment': 'コメント{n}件', 'unit:like': 'いいね{n}件', 'unit:save': '保存{n}件', 'unit:follower': 'フォロワー{n}人', 'unit:creator': 'クリエイター{n}人', 'unit:person': '{n}人',
  'unit:project': 'プロジェクト{n}件', 'unit:post': '投稿{n}件', 'unit:photo': '写真{n}枚', 'unit:version': 'バージョン{n}件', 'unit:collection': 'コレクション{n}件',
  'unit:day': '{n}日', 'unit:hour': '{n}時間', 'unit:minute': '{n}分', 'unit:step': '{n}ステップ', 'unit:pin': 'ピン{n}個', 'unit:reply': '返信{n}件', 'unit:view': '閲覧{n}回',
  'unit:file': 'ファイル{n}件', 'unit:result': '結果{n}件', 'unit:notification': '通知{n}件', 'unit:group': 'グループ{n}件', 'unit:time': '{n}回',
};
