// Studio › Feedback: 解決しても消えずに「返信済み」として残る (最初のタブはすべて · スレッドに返信すると自動で返信済み)
import type { Catalog } from '..';

export const studioFeedbackAnswered: Catalog = {
  'All|status': 'すべて',
  'Needs reply|status': '返信待ち',
  'Answered|status': '返信済み',
  'Mark as answered': '返信済みにする',
  'Marked as answered': '返信済みにしました',
  'Marked {n} as answered': '{n} 件を返信済みにしました',
  'Marked {n} of {total} as answered': '{n}/{total} 件を返信済みにしました',
  'Mark {comments} as answered?': '{comments}を返信済みにしますか?',
  'Mark {n} as answered': '{n} 件を返信済みにする',
  'Only work managers can mark a comment as answered. Replying to it does that for you. Authors can edit or delete their own comments.': '返信済みにできるのは作品の管理者だけです。コメントに返信すると自動で返信済みになります。作成者は自分のコメントを編集・削除できます。',
};
