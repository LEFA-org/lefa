// discover 화면 묶음 (ja): 見つける・検索・プロフィール・クリエイター・コレクション・通知・パーツ・案内ページ・エラー
import type { Catalog } from '..';

export const discover: Catalog = {
  // 見つける（フィード・ギャラリー）
  Feed: 'フィード', Gallery: 'ギャラリー', View: '表示', 'For you': 'おすすめ', Trending: '人気',
  'Filter the feed': 'フィードを絞り込む', Filter: '絞り込み', 'Filter, {n} on': '絞り込み、{n}件オン', 'Post type': '投稿の種類',
  'All posts': 'すべての投稿', Progress: '制作中', Showcase: '展示', General: '一般',
  'Only posts with a 3D model': '3Dモデル付きの投稿のみ', Category: 'カテゴリ', Categories: 'カテゴリ', 'All categories': 'すべてのカテゴリ',
  'Clear filters': '絞り込みを解除', 'No works match these filters': 'この条件に合う作品はありません', 'Remove a filter, or search with a different word.': '条件を外すか、別の言葉で検索してください。',
  'No posts match these filters': 'この条件に合う投稿はありません', 'Remove a filter to see more builds.': '条件を外すと、もっと作品が表示されます。',
  'Follow creators to fill this tab': 'クリエイターをフォローするとここに表示されます', 'Log in to see who you follow': 'ログインするとフォロー中の投稿が見られます',
  'Posts from creators you follow show up here.': 'フォロー中のクリエイターの投稿がここに表示されます。', 'Find creators': 'クリエイターを探す',
  'Nothing here yet': 'まだ何もありません', 'Be the first to post a build.': '最初の作品を投稿しましょう。',
  'Suggested creators': 'おすすめのクリエイター', 'See all': 'すべて見る', Creator: 'クリエイター', 'Trending tags': '人気のタグ',
  About: 'Lefa について', Help: 'ヘルプ', Terms: '利用規約', Privacy: 'プライバシー',
  // ギャラリーのツールバー
  '3D available': '3Dあり', Buildable: '組み立て可能', 'Comes with instructions and a parts list': '説明書とパーツリスト付きです',
  'Sort by': '並べ替え', Sort: '並べ替え', 'Recommended|sort': 'おすすめ順', 'Recent|sort': '新しい順', 'Popular|sort': '人気順', 'New|sort': '新着', 'Remove {name}': '{name}を外す',
  // 検索
  'Try a tag': 'タグから探す', 'Results for “{q}”': '「{q}」の検索結果', 'Nothing matched “{typed}”, so these are results for “{q}”.': '「{typed}」に一致する結果がないため、「{q}」の結果を表示しています。',
  'Search for “{typed}” instead': '「{typed}」で検索する', 'Result types': '結果の種類', 'No results for “{q}”': '「{q}」の検索結果はありません',
  'Check the spelling, or try a broader word.': 'つづりを確認するか、より広い言葉で検索してください。', 'Clear search': '検索をクリア', 'Browse explore': '見つけるへ', Try: 'おすすめ',
  'Remove a filter to see more.': '条件を外すと、もっと表示されます。', 'No creators match “{q}”': '「{q}」に一致するクリエイターはいません', 'Try the Works or Posts tab.': '作品または投稿タブを見てください。',
  'No posts match “{q}”': '「{q}」に一致する投稿はありません', 'Try the Works or Creators tab.': '作品またはクリエイタータブを見てください。', 'Popular works': '人気の作品',
  Works: '作品', Posts: '投稿', Tags: 'タグ', 'Recent searches': '最近の検索', 'Popular tags': '人気のタグ', 'Clear all': 'すべて消去',
  'Search for <0>“{q}”</0>': '<0>「{q}」</0>を検索', 'Search works, posts and creators': '作品・投稿・クリエイターを検索', Suggestions: '検索候補',
  'Remove {q} from recent searches': '最近の検索から{q}を削除', Navigate: '移動',
  // プロフィール
  'Edit profile': 'プロフィールを編集', Followers: 'フォロワー', Featured: 'ピックアップ', 'Profile sections': 'プロフィールのセクション',
  'Share your first build': '最初の作品を共有しましょう', 'No works yet': 'まだ作品はありません', 'Works collect photos, a 3D model and build steps in one place.': '作品には写真・3Dモデル・組み立て手順がまとまります。',
  'New work': '新しい作品', 'No posts yet': 'まだ投稿はありません', 'Unblocked {name}': '{name}さんのブロックを解除しました', 'You blocked {name}': '{name}さんをブロックしています',
  'You won’t see their works, posts or comments, and they can’t comment on, like or follow anything of yours.': 'この人の作品・投稿・コメントは表示されず、この人はあなたの作品にコメント・いいね・フォローができません。',
  'Link copied': 'リンクをコピーしました', 'Share profile': 'プロフィールを共有', 'Copy profile link': 'プロフィールのリンクをコピー', 'Report profile': 'プロフィールを報告',
  // クリエイター
  'Find builders and follow their work': 'ビルダーを見つけて作品をフォローしましょう', 'No creators yet': 'まだクリエイターはいません', 'Try a name, a handle, or a theme like “space”.': '名前、ハンドル、または「space」のようなテーマで探してください。',
  'Creators show up here once they publish a work.': '作品を公開したクリエイターがここに表示されます。', 'Browse popular': '人気のクリエイターを見る', 'Popular creators': '人気のクリエイター', 'Search creators': 'クリエイターを検索',
  '{n} followers': 'フォロワー{n}人', '{name}’s work': '{name}さんの作品',
  // コレクション
  'Delete this collection? The works stay in Saved.': 'このコレクションを削除しますか？作品は保存済みに残ります。', Collections: 'コレクション', Public: '公開', Private: '非公開',
  'by you · shown on your profile': 'あなたのコレクション・プロフィールに表示', 'by you': 'あなたのコレクション', 'by {name}': '{name}さんのコレクション',
  'Use “Add to a collection” on a work to put it here.': '作品の「コレクションに追加」からここに追加できます。', 'Public collections show on your profile': '公開コレクションはプロフィールに表示されます',
  'Only works others can see appear there. Deleting this collection doesn’t unsave anything — the works stay in Saved.': '他の人が見られる作品だけが表示されます。コレクションを削除しても保存は解除されず、作品は保存済みに残ります。',
  'New collection': '新しいコレクション', 'Edit collection': 'コレクションを編集', Create: '作成', Name: '名前', 'Castles to build': '作りたいお城', Description: '説明', 'Who can see it': '公開範囲',
  Reorder: '並べ替え', 'Reorder collections': 'コレクションを並べ替え', 'Public collections show on your profile in this order.': '公開コレクションはこの順番でプロフィールに表示されます。', 'Save order': '順番を保存', 'Collection order saved': 'コレクションの順番を保存しました',
  'Shown on your profile. Only works others can see appear in it.': 'プロフィールに表示されます。他の人が見られる作品だけが表示されます。', 'Only you.': '自分だけ。',
  'Add to a collection': 'コレクションに追加', 'No collections yet.': 'まだコレクションはありません。', 'New collection name': '新しいコレクション名', 'Adding saves it. Unsaving takes it out of every collection.': '追加すると保存もされます。保存を解除すると、すべてのコレクションから外れます。',
  // 作品カード
  'draft|status': '下書き', 'private|status': '非公開', 'archived|status': 'アーカイブ',
  // 通知
  'Mark all as read': 'すべて既読にする', 'Notification settings': '通知設定', Show: '表示', All: 'すべて', '3D comments': '3Dコメント', Comments: 'コメント', Follows: 'フォロー',
  'You’re all caught up': '新しい通知はありません', 'Likes, comments, pinned 3D comments, new versions of works you saved and your parts quotes show up here.': 'いいね、コメント、ピン留めされた3Dコメント、保存した作品の新しいバージョン、パーツの見積もりがここに表示されます。',
  Today: '今日', Earlier: 'それ以前', 'Opening a 3D comment': '3Dコメントを開くと', 'Opens the post or work': '投稿または作品を開きます', 'Loads the model version it was written on': 'コメントが書かれたときのモデルのバージョンを読み込みます',
  'Selects the pin and shows the thread': 'ピンを選んでスレッドを表示します', '3D comment alerts': '3Dコメントの通知', 'On for your published works': '公開中の作品でオン', 'On for all your works': 'すべての作品でオン', Off: 'オフ',
  'A 3D comment you were mentioned in is no longer available. The post was deleted or made private.': 'あなたがメンションされた3Dコメントは表示できなくなりました。投稿が削除されたか、非公開になりました。',
  'A post you were notified about is no longer available. The post was deleted or made private.': '通知された投稿は表示できなくなりました。投稿が削除されたか、非公開になりました。',
  'A comment you were notified about is no longer available. The post was deleted or made private.': '通知されたコメントは表示できなくなりました。投稿が削除されたか、非公開になりました。',
  ', a work you saved, was updated to v{version}': '（保存した作品）が v{version} に更新されました', ', a work you saved, was updated': '（保存した作品）が更新されました',
  'and|others': '他', 'Pin {n}': 'ピン {n}', 'New version': '新しいバージョン', Dismiss: '消去', 'Follow back': 'フォローバック',
  // パーツ
  Parts: 'パーツ', 'BrickLink number not in LDraw (probably {id})': 'LDraw に BrickLink 番号がありません（おそらく {id}）', 'Add to My parts': 'マイパーツに追加', 'Log in to add it': 'ログインして追加',
  'In My parts': 'マイパーツ内', Used: '中古', 'New|condition': '新品', 'You don’t have this part yet.': 'このパーツはまだ持っていません。', 'Open My parts': 'マイパーツを開く',
  'This number is now LDraw {to}.': 'この番号は現在 LDraw {to} です。', 'Open {to}': '{to}を開く',
  'Search {n} parts from the LDraw library by number (LDraw or BrickLink) or name.': 'LDraw ライブラリの {n} 個のパーツを、番号（LDraw または BrickLink）や名前で検索できます。',
  'First 60 matches': '最初の60件', '{n} in My parts': 'マイパーツに{n}個', 'No parts match “{q}”': '「{q}」に一致するパーツはありません',
  'Try the number printed on the part, a shorter name, or a BrickLink number.': 'パーツに刻まれた番号、短い名前、または BrickLink 番号で探してください。',
  // ログインの案内
  'Log in to continue': '続けるにはログインしてください', 'Log in to like this': 'いいねするにはログインしてください', 'Log in to save this': '保存するにはログインしてください',
  'Log in to follow creators': 'クリエイターをフォローするにはログインしてください', 'Log in to like this comment': 'コメントにいいねするにはログインしてください', 'Log in to comment': 'コメントするにはログインしてください',
  'Log in to pin a comment': 'ピンコメントを付けるにはログインしてください', 'Log in to reply': '返信するにはログインしてください', 'Log in to report this': '報告するにはログインしてください',
  'Log in to save this to a collection': 'コレクションに追加するにはログインしてください', 'Join Lefa to like, save and comment on builds. We’ll bring you back here.': 'Lefa に登録すると、作品にいいね・保存・コメントができます。ログイン後はこのページに戻ります。',
  // エラー・読み込み
  'It may have been removed, made private, or the link is wrong.': '削除されたか、非公開になったか、リンクが間違っている可能性があります。', 'Go to Explore': '見つけるへ',
  'Something went wrong': '問題が発生しました', 'Try again in a moment. If it keeps happening, contact {email}.': 'しばらくしてからもう一度お試しください。解決しない場合は {email} までご連絡ください。', Loading: '読み込み中',
  // 退会後
  'Your account is deleted': 'アカウントを削除しました', 'Everything you shared is gone from Lefa. Order records stay for 5 years with your details hidden. Thanks for building with us.': '共有したものはすべて Lefa から削除されました。注文記録は個人情報を伏せたまま5年間保管されます。一緒に作ってくださりありがとうございました。',
  'Back to Lefa': 'Lefa に戻る',
  // Lefa について
  'About Lefa': 'Lefa について', 'Lefa is where people share LEGO® builds in 3D. Rotate a model, click any part to see what it is, change its pose, and pin a comment to the exact part you mean.': 'Lefa は LEGO® 作品を3Dで共有する場所です。モデルを回し、パーツをクリックして何か確かめ、ポーズを変え、伝えたいパーツにぴったりコメントをピン留めできます。',
  'What you can do': 'できること', 'Post progress and finished builds, with photos or a 3D model from BrickLink Studio, LDraw or Litor.': '制作途中や完成した作品を、写真や BrickLink Studio・LDraw・Litor の3Dモデルと一緒に投稿できます。',
  'Leave comments pinned to parts. They follow the part through poses and new versions.': 'パーツにピン留めしたコメントを残せます。ポーズが変わっても、新しいバージョンになっても、コメントはそのパーツについていきます。',
  'Keep the parts you own in <0>My parts</0>, see what you’re missing for any build, and export a Wanted List for BrickLink or Rebrickable.': '持っているパーツを<0>マイパーツ</0>にまとめ、どの作品でも足りないパーツを確認し、BrickLink や Rebrickable 用の Wanted List を書き出せます。',
  'Lefa isn’t affiliated with the LEGO Group. LEGO® is a trademark of the LEGO Group. Part data comes from the <0>LDraw parts library</0> (CC BY 4.0).': 'Lefa は LEGO Group とは関係ありません。LEGO® は LEGO Group の商標です。パーツデータは <0>LDraw パーツライブラリ</0>（CC BY 4.0）のものです。',
  // ヘルプ
  'Which files can I upload?': 'どのファイルをアップロードできますか？', 'Studio (.io), LDraw (.ldr, .mpd) and Litor (.litor), up to 64 MB. Open your work in <0>Studio</0> and upload the model; it’s converted in a few seconds.': 'Studio（.io）、LDraw（.ldr、.mpd）、Litor（.litor）を64MBまでアップロードできます。<0>スタジオ</0>で作品を開いてモデルをアップロードすると、数秒で変換されます。',
  'How do pinned comments work?': 'ピンコメントはどう動きますか？', 'On the 3D model, click a part and choose “Comment here”. The pin stays on that part when the pose changes. When the creator posts a new version, pins on parts that changed are marked “Needs a check”.': '3Dモデルでパーツをクリックし、「ここにコメント」を選びます。ポーズが変わってもピンはそのパーツに残ります。クリエイターが新しいバージョンを投稿すると、変わったパーツのピンには「要確認」の印が付きます。',
  'How does “Build this” know what I have?': '「これを作る」はどうやって持っているパーツを知るのですか？', 'It compares a work’s parts list with <0>My parts</0>. Import a BrickLink or Rebrickable list, add parts by hand, or use “I built this”. Lines we can’t match to one part for sure aren’t counted until you confirm them.': '作品のパーツリストを<0>マイパーツ</0>と比べます。BrickLink や Rebrickable のリストをインポートするか、手でパーツを追加するか、「作りました」を使ってください。1つのパーツに確実に対応できない行は、確認するまで数えません。',
  'Publishing from Litor': 'Litor から公開する', 'Create a token in <0>Settings › Connections</0>, then publish new versions and read pinned feedback from Litor or the lefa command.': '<0>設定 › 連携</0>でトークンを作成すると、Litor や lefa コマンドから新しいバージョンを公開し、ピン留めされたフィードバックを読めます。',
  // プライバシー（参考訳）
  'Draft — a summary of how Lefa handles your data. The full policy will be published after legal review.': '下書き — Lefa がデータをどう扱うかの要約です。完全なポリシーは法務確認の後に公開します。この日本語訳は参考用で、英語の原文が優先されます。',
  'What we keep': '保管する情報', 'Your email and a hashed password (we never store the password itself), to sign you in.': 'ログインのためのメールアドレスとハッシュ化したパスワード（パスワードそのものは保存しません）。',
  'Your name, handle and bio — shown on your public profile.': '名前・ハンドル・自己紹介 — 公開プロフィールに表示されます。', 'Sign-in sessions, to keep your account secure. Session tokens are stored only as hashes.': 'アカウントを安全に保つためのログインセッション。セッショントークンはハッシュとしてのみ保存します。',
  'What you upload — photos, models and comments — to run the service.': 'サービスの運営のため、アップロードしたもの — 写真・モデル・コメント。', 'The parts you add to My parts and your Wanted Lists, visible only to you.': 'マイパーツに追加したパーツと Wanted List — あなただけが見られます。',
  'Who sees what': '誰が何を見られるか', 'Your email is never shown to other people. Private works and files are visible only to you; that limit is enforced on our servers, not just in the page.': 'メールアドレスが他の人に表示されることはありません。非公開の作品とファイルはあなただけが見られ、この制限は画面だけでなくサーバーでも守られます。',
  'AI suggestions when you import': 'インポート時の AI の提案',
  'When you import posts, you can ask AI to sort out posts that aren’t LEGO or to group them into works. Only when you press the button and agree, we send Google Gemini the captions of the posts you selected and one photo from each — without your account name, @mentions, location or camera details. Google uses them only to make those suggestions. You can change every suggestion, and nothing is created until you review it.': '投稿をインポートするとき、LEGO ではない投稿を除いたり、作品にまとめたりするよう AI に頼めます。ボタンを押して同意したときだけ、選んだ投稿のキャプションと各投稿の写真1枚を Google Gemini に送ります — アカウント名、@メンション、位置情報、カメラ情報は含めません。Google はそれを提案の作成にのみ使います。提案はすべて変更でき、確認するまで何も作成されません。',
  'Your copy, and leaving': 'データのコピーと退会', 'Settings › Account & privacy makes a .zip of your data — profile, works with their versions and original files, posts, comments, parts lists and orders — that you can download for 7 days.': '設定 › アカウントとプライバシーで、データの .zip を作成できます — プロフィール、バージョンと元ファイルを含む作品、投稿、コメント、パーツリスト、注文。7日間ダウンロードできます。',
  'Deleting your account removes your login, profile, works, posts, photos, follows, saves and parts lists right away. Your comments on other people’s work lose their text and show “Deleted account”, so replies still make sense. Order and payment records are kept for 5 years, as e-commerce law requires, with your name, phone and address removed. You can’t delete your account while a paid order is still on its way.': 'アカウントを削除すると、ログイン、プロフィール、作品、投稿、写真、フォロー、保存、パーツリストがすぐに削除されます。他の人の作品へのコメントは本文が消え「削除されたアカウント」と表示されるため、返信の流れは保たれます。注文・支払いの記録は電子商取引法に従い、名前・電話番号・住所を除いて5年間保管します。支払い済みの注文が配送中の間は、アカウントを削除できません。',
  'Still to decide': 'まだ決まっていないこと', 'Where data is stored and how backups age out depend on choices we haven’t made yet. We’ll publish them here before launch.': 'データの保存場所とバックアップの保管期間は、まだ決めていません。リリース前にここで公開します。',
  // 利用規約（参考訳）
  'Draft — a summary of the rules we’re working to. The full terms will be published after legal review.': '下書き — 現在のルールの要約です。完全な利用規約は法務確認の後に公開します。この日本語訳は参考用で、英語の原文が優先されます。',
  'Your work stays yours': '作品はあなたのものです', 'You keep the rights to what you post. You let Lefa show it on the service as you choose (public, followers or only you), and you can delete it any time.': '投稿したものの権利はあなたに残ります。Lefa はあなたが選んだ範囲（公開・フォロワー・自分だけ）でサービス上に表示でき、いつでも削除できます。',
  'Post what you have the right to post': '投稿する権利のあるものを投稿してください', 'Share your own builds and photos, or work you have permission to share. Don’t post copies of official sets or other people’s designs as your own. We remove content that infringes rights when it’s reported and confirmed.': '自分の作品や写真、または共有の許可を得た作品を投稿してください。公式セットや他の人のデザインを自分のものとして投稿しないでください。権利を侵害するコンテンツは、報告があり確認できたら削除します。',
  'Be decent': '節度を守ってください', 'No harassment, hate, spam or illegal content. Reported content may be hidden while we review it, and repeated violations can close an account.': '嫌がらせ、ヘイト、スパム、違法なコンテンツは禁止です。報告されたコンテンツは確認中に非表示になることがあり、違反を繰り返すとアカウントが停止されることがあります。',
  'Prices and stock': '価格と在庫', 'Part prices, stock and shipping shown on Lefa come from sellers and may change. Anything we estimate is marked as an estimate.': 'Lefa に表示されるパーツの価格・在庫・送料は販売者からの情報で、変わることがあります。推定した値には推定と表示します。',
  // 単位
  'unit:match': '{n}件一致', 'unit:other': '{n}人',
  'Tags to try': '試してみるタグ',
};
