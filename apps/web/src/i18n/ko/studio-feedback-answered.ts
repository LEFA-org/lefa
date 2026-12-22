// Studio › Feedback: 해결하면 사라지는 대신 '답했어요'로 남는다 (전체 탭이 처음 · 스레드에 답하면 저절로 답한 것)
import type { Catalog } from '..';

export const studioFeedbackAnswered: Catalog = {
  'All|status': '전체',
  'Needs reply|status': '답이 필요해요',
  'Answered|status': '답했어요',
  'Mark as answered': '답했어요로 표시',
  'Marked as answered': '답했어요로 표시했어요',
  'Marked {n} as answered': '{n}개를 답했어요로 표시했어요',
  'Marked {n} of {total} as answered': '{n}/{total}개를 답했어요로 표시했어요',
  'Mark {comments} as answered?': '{comments}를 답했어요로 표시할까요?',
  'Mark {n} as answered': '{n}개 답했어요로 표시',
  'Only work managers can mark a comment as answered. Replying to it does that for you. Authors can edit or delete their own comments.': '작품 관리자만 답했어요로 표시할 수 있어요. 댓글로 답하면 저절로 표시돼요. 작성자는 자기 댓글을 고치거나 지울 수 있어요.',
};
