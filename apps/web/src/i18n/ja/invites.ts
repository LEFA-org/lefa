// invites 束 (ja) — Studio › Analytics › Invites (S3 · FND-06 · AN07)とレポート書き出し (ANL-08)。クリエイターに見えるのは数字だけ
import type { Catalog } from '..';

export const invites: Catalog = {
  // タブ · 見出し
  Invites: '招待', 'Invite links': '招待リンク', 'New invite link': '新しい招待リンク',
  'Invite builders you know. When someone signs up through your link, it’s counted here. Invites don’t earn money or points.': '知っているビルダーを招待しましょう。誰かがあなたのリンクから登録すると、ここで数えられます。招待でお金やポイントはもらえません。',
  '{n} of {max} links running': '有効なリンク {n} / {max}',
  'All time · since you made your first invite link on {date}': '全期間 · {date}に最初の招待リンクを作ってから',
  // 数字カード
  'Signed up': '登録', 'Published a first work': '初めての作品を公開',
  'Visitors who opened one of your invite links': 'あなたの招待リンクを開いた訪問者', 'New accounts made through your links': 'あなたのリンクから作られた新しいアカウント',
  'Of the {n} who signed up': '登録した{n}人のうち', 'Of the people who signed up': '登録した人のうち', 'fewer than 5': '5未満',
  'Numbers under 5 show as “<5” and aren’t added to the totals, so no one can be identified.': '5未満の数字は「<5」と表示され、合計にも加えません。誰なのか分からないようにするためです。',
  // 表
  Made: '作成日', 'First work': '初めての作品',
  'Active|invite': '有効', 'Stopped by you': '自分で停止', 'Paused by Lefa': 'Lefaが停止', 'Expired|invite': '期限切れ', 'Full|invite': '登録数が上限',
  'Copy {name}': '{name}をコピー', Rename: '名前を変更', 'Rename {name}': '{name}の名前を変更', 'Stop link': 'リンクを停止', 'Stop {name}': '{name}を停止',
  'Stop “{name}”?': '「{name}」を停止しますか？', 'People who open it still reach Lefa, but they aren’t counted. You can turn it back on later.': 'このリンクを開いた人もLefaには入れますが、数えません。あとで再開できます。',
  'Turn back on': '再開', 'Turn {name} back on': '{name}を再開', 'Delete {name}': '{name}を削除',
  'Delete “{name}”?': '「{name}」を削除しますか？', 'The link stops counting sign-ups and its numbers are removed from this page. People who signed up keep their accounts.': 'リンクからの登録は数えなくなり、数字もこの画面から消えます。登録した人のアカウントはそのままです。',
  'No invite links yet': 'まだ招待リンクがありません',
  'Make a link, give it a name like “Brick club” or “Instagram bio”, and share it. You’ll see how many people opened it and signed up.': 'リンクを作り、「ブリック仲間」や「Instagramのプロフィール」のような名前を付けて共有しましょう。何人が開いて登録したかが分かります。',
  // 上限 · 見えるもの
  'Limits that keep invites fair': '招待を公平に保つための上限', 'Up to {n} links at a time.': '同時に{n}個のリンクまで。', 'Stop one to make another.': '1つ停止すると新しく作れます。',
  'Up to {n} sign-ups per link.': '1つのリンクにつき登録{n}人まで。', 'After that the link still opens Lefa but no longer counts.': 'それ以降もリンクはLefaを開きますが、数えなくなります。',
  'Links expire after {n} days.': 'リンクは{n}日後に期限切れになります。', 'Only one sign-up a day counts from each browser.': '1つのブラウザから数える登録は1日1回までです。',
  'Repeated sign-ups from the same place aren’t counted. If a link gets many of them, Lefa pauses it to check.': '同じ場所からの繰り返しの登録は数えません。それが多いリンクは、Lefaが確認する間停止します。',
  'What you can see': '見えるもの', 'Only counts. You don’t see who signed up through your link unless they follow you or make their own profile public.': '数字だけです。相手があなたをフォローするか自分のプロフィールを公開しない限り、誰があなたのリンクから登録したかは分かりません。',
  'A sign-up counts only if it happens in the browser that opened your link, within {n} days.': 'あなたのリンクを開いたブラウザで、{n}日以内に登録した場合だけ数えます。',
  // ダイアログ
  'Rename invite link': '招待リンクの名前を変更', 'Name it after where you’ll share it, so you can tell your links apart. Only you see the name.': '共有する場所の名前を付けると、リンクを見分けやすくなります。名前は自分にだけ見えます。',
  'Make link': 'リンクを作る', 'Brick club Seoul': 'ソウルのブリック仲間', 'Where the link goes': 'リンク先',
  // サーバーからの通知 · エラー
  'Invite link made': '招待リンクを作りました', 'Name saved': '名前を保存しました', 'Link stopped': 'リンクを停止しました', 'Link turned back on': 'リンクを再開しました', 'Link deleted': 'リンクを削除しました',
  'Give the link a name.': 'リンクの名前を入力してください。', 'Choose one of your public works.': '公開中の自分の作品から選んでください。', 'That invite link isn’t there any more.': 'その招待リンクはもうありません。',
  'Lefa paused this link because many sign-ups came from the same place. You can delete it and make another.': '同じ場所からの登録が繰り返されたため、Lefaがこのリンクを停止しました。削除して新しく作れます。',
  'This link has expired. Make a new one.': '期限切れのリンクです。新しく作ってください。', 'Couldn’t make a link. Try again.': 'リンクを作れませんでした。もう一度お試しください。',
  // レポート書き出し (ANL-08)
  'Downloads your invite links as a CSV file. As on this page, numbers under 5 aren’t shown.': '招待リンクをCSVファイルでダウンロードします。この画面と同じく、5未満の数字は表示されません。',
  'Downloads this tab as a CSV file for the period you picked. As on this page, days start at midnight UTC and very small numbers are combined.': '選んだ期間のこのタブをCSVファイルでダウンロードします。この画面と同じく、日付はUTC(日本時間の午前9時)区切りで、ごく小さな数字はまとめて表示します。',
  // Settings › Benefits (Opsが付与した招待リンクの上限)
  'How many invite links you can have running at a time (Analytics › Invites).': '同時に有効にできる招待リンクの数です (分析 › 招待)。', 'Up to {n} links at a time · set by Lefa': '同時に{n}個のリンクまで · Lefaが設定',
};
