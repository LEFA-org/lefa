import type { CommentData } from './queries/comments';
import type { StagePin } from './view';

/** 댓글 스레드에서 이 버전에 달린 핀만 꺼낸다. 부품 id가 없는 표면 핀은 partId가 ''이고 localPoint가 모델 좌표다 */
export function pinsFor(threads: CommentData[], revisionId: string): StagePin[] {
  const out: StagePin[] = [];
  const walk = (c: CommentData, parent: CommentData | null) => {
    const a = c.annotation;
    if (a && a.revisionId === revisionId && (a.partId || a.anchorKind === 'surface')) out.push({
      commentId: c.id, number: a.number, partId: a.partId ?? '', localPoint: a.localPoint, status: a.status, camera: a.camera, pose: a.pose, author: c.author.displayName, body: c.body,
      // 스레드에 답한 핀 (05-08): 맨 위 댓글의 핀 번호(핀이 없으면 null)와 쓴 사람
      replyTo: parent ? { number: parent.annotation?.number ?? null, author: parent.author.displayName } : null,
      mine: c.mine, edited: !!c.editedAt,
    });
    c.replies.forEach((r) => walk(r, c));
  };
  threads.forEach((t) => walk(t, null));
  return out.sort((a, b) => a.number - b.number);
}
