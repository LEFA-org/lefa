// 公開プロフィール（Studio › Portfolio）とアカウント（Settings）を分けた文言 (ja) — プロフィールの「非公開の作品」の数もここ
import type { Catalog } from '..';

export const profileSplit: Catalog = {
  'Basic profile': '基本プロフィール',
  'Your name, handle and photo. Add a bio, banner and links any time in Portfolio.': '名前、ハンドル、写真を決めます。自己紹介、バナー、リンクはいつでもポートフォリオで追加できます。',
  'Name, handle, bio, photo, banner, links and featured works are edited in Studio › Portfolio, next to a live preview of your public page.': '名前、ハンドル、自己紹介、写真、バナー、リンク、ピックアップ作品は Studio › ポートフォリオで編集します。公開ページのプレビューを見ながら変えられます。',
  'Edit in Portfolio': 'ポートフォリオで編集',
  'Email, password, language and privacy are in Settings.': 'メールアドレス、パスワード、言語、プライバシーは設定で変更できます。',
  '{n} not public — only you can see them here': '非公開の作品 {n} 件は、自分だけに表示されています',
};
