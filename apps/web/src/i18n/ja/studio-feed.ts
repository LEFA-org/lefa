// 作品エディターの「記録・投稿」タブ (work-feed): この作品の写真・制作記録・投稿を一覧にまとめる
import type { Catalog } from '..';

export const studioFeed: Catalog = {
  'Log & posts': '記録・投稿',
  'Photos, build log entries and posts linked to this work, newest first. Open one to edit it.': 'この作品につながっている写真・制作記録・投稿を新しい順に表示します。開くとそのまま編集できます。',
  'Photos, build log entries and posts linked to this work in one list, newest first. Open one to edit it.': 'この作品につながっている写真・制作記録・投稿を、新しい順の一覧で確認できます。開くとそのまま編集できます。',
  'Photos {photos} · Build Log {logs} · Posts {posts} · Drafts {drafts}': '写真 {photos} · 制作記録 {logs} · 投稿 {posts} · 下書き {drafts}',
  'On the work page: {shown} · Not shown: {kept} (drafts, Only me and hidden posts)': '作品ページに表示されるのは{shown}件、表示されないのは{kept}件です(下書き・自分のみ・非表示の投稿)。',
  'Filter the list': '一覧を絞り込む',
  'Couldn’t load this list.': '一覧を読み込めませんでした。',
  'Add photos, or write a build log entry for this work. They show up here, newest first.': '写真を追加するか、制作記録を書いてみましょう。ここに新しい順で集まります。',
  'Nothing matches this filter': 'この条件に合う項目はありません',
  'Show all': 'すべて表示',
  'Photos, build log entries and posts': '写真・制作記録・投稿の一覧',
  'Show more': 'もっと見る',
  'Cover photo': 'カバー写真',
  'Not published yet': '未公開',
  'Shows on the work page after you publish changes': '変更を公開すると作品ページに表示されます',
  'Shows on the work page after you publish this work': '作品を公開すると作品ページに表示されます',
};
