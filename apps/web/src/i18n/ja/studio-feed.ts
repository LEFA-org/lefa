// 作品エディターの「記録・投稿」タブ (work-feed): この作品の写真・制作記録・投稿を一覧にまとめる
import type { Catalog } from '..';

export const studioFeed: Catalog = {
  'Log & posts': '記録・投稿',
  'Photos, build log entries and posts linked to this work, newest first. Open one to edit it.': 'この作品につながっている写真・制作記録・投稿を新しい順に表示します。開くとそのまま編集できます。',
  'Photos, build log entries and posts linked to this work in one list, newest first. Open one to edit it.': 'この作品につながっている写真・制作記録・投稿を、新しい順の一覧で確認できます。開くとそのまま編集できます。',
  'Photos {photos} · Build Log {logs} · Posts {posts} · Drafts {drafts}': '写真 {photos} · 制作記録 {logs} · 投稿 {posts} · 下書き {drafts}',
  'Filter the list': '一覧を絞り込む',
  'Couldn’t load this list.': '一覧を読み込めませんでした。',
  'Add photos, or write a build log entry for this work. They show up here, newest first.': '写真を追加するか、制作記録を書いてみましょう。ここに新しい順で集まります。',
  'Nothing matches this filter': 'この条件に合う項目はありません',
  'Show all': 'すべて表示',
  'Photos, build log entries and posts': '写真・制作記録・投稿の一覧',
  'Show more': 'もっと見る',
  'Not published yet': '未公開',
  'Shows on the work page after you publish changes': '変更を公開すると作品ページに表示されます',
  'Shows on the work page after you publish this work': '作品を公開すると作品ページに表示されます',
  'Visitors see {n}': '訪問者に表示されるもの {n}件',
  '{n} after you publish changes': '変更を公開すると {n}件',
  '{n} once this work is public or link-only': '作品を全体公開またはリンク限定にすると {n}件',
  '{n} after you publish this work': '作品を公開すると {n}件',
  '{n} for followers only': 'フォロワーのみ {n}件',
  '{n} not shown (drafts, Only me, hidden)': '非表示 {n}件(下書き・自分のみ・非表示)',
  'Shows on the work page once this work is public or link-only': '作品を全体公開またはリンク限定にすると作品ページに表示されます',
  'File {n}': 'ファイル {n}',
};
