// ops 묶음 (ja) — Ops › Funnel (GLB-10). 다른 Ops 화면(탭 이름 포함)은 아직 영어만
import type { Catalog } from '..';

export const ops: Catalog = {
  Funnel: 'ファネル', 'Funnel steps': 'ファネルのステップ', 'By source': '流入元別', 'Source|funnel': '流入元',
  'Landing, sign-up, first work and shares for the whole site. Staff only — creators never see these numbers.': 'サイト全体のランディング・登録・最初の作品・シェア。スタッフ専用です — クリエイターにはこの数字は表示されません。',
  'Counts per day, not a path of one person.': '日ごとに数えた数で、一人の経路ではありません。',
  'A landing view has only an anonymous key that changes every day and no link to an account, so each step is counted on its own in this period. A step can be bigger than the one before it.': 'ランディングの閲覧には毎日変わる匿名キーしかなく、アカウントとつながらないため、各ステップはこの期間内で別々に数えます。前のステップより大きくなることもあります。',
  'Nothing was counted in these two periods yet.': 'どちらの期間もまだ何も数えられていません。',
  'Landing views': 'ランディング閲覧', 'Sign-ups': '登録', 'First work published': '最初の作品の公開', 'Work shared': '作品のシェア',
  '{pct} of landing views': 'ランディング閲覧の{pct}', '{pct} of sign-ups': '登録の{pct}', '{pct} of first works': '最初の作品の{pct}', 'was {pct}': '前回 {pct}',
  'Visitors who opened the landing page, once per browser per day. Signed-in people and bots aren’t counted.': 'ランディングページを開いた訪問者。ブラウザごとに1日1回。ログイン中の人とボットは数えません。',
  'New accounts made with email or Google.': 'メールまたはGoogleで新しく作られたアカウント。',
  'Accounts that published their first work in this period, with no earlier publish on record.': 'この期間に最初の作品を公開したアカウント — それ以前の公開記録はありません。',
  'Accounts whose work someone else shared from its page (copy link, share card or the device’s share). Owners’ own clicks don’t count.': '他の人が作品ページからシェアした(リンクのコピー・シェアカード・端末の共有)作品の持ち主のアカウント。持ち主自身のクリックは数えません。',
  'How these are counted': '数え方',
  'Lefa counts this itself, with no third-party trackers. IP addresses aren’t stored, and there are no rows about single people here — only totals. Days are in UTC; the comparison is the {n} days just before.': 'Lefaが自分で数え、サードパーティのトラッカーは使いません。IPアドレスは保存せず、ここには一人ひとりの行はなく合計だけです。日付はUTC、比較は直前の{n}日間です。',
  'Sign-ups, first works and shares are accounts, each counted once per period. A first work is the first publish Lefa has on record: publishing before event counting started isn’t known, so an older creator’s first publish since then counts as their first.': '登録・最初の作品・シェアはアカウント数で、期間ごとに1回だけ数えます。最初の作品はLefaに記録がある最初の公開です。イベントを数え始める前の公開はわからないため、以前からのクリエイターはそれ以降の最初の公開が最初の作品として数えられます。',
  'Deleted accounts leave these counts, so past periods can go down a little.': '削除されたアカウントは数から外れるため、過去の期間の数が少し減ることがあります。',
  'Only landing views and sign-ups carry a source. Google sign-ups and sign-ups without a tagged link count as Direct. Sites with fewer than 5 of both are grouped.': '流入元があるのはランディング閲覧と登録だけです。Google登録とタグ付きリンクを経由しない登録は直接として数えます。どちらも5未満のサイトはまとめます。',
  'Sign-ups per landing view': 'ランディング閲覧あたりの登録',
  'No landing views or sign-ups in these two periods.': 'どちらの期間もランディング閲覧や登録はありません。',
};
