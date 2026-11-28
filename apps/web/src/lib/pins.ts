import type { CommentData } from './queries/comments';
import type { StagePin } from './view';

/** 댓글 스레드에서 이 버전에 달린 핀만 꺼낸다 */
export function pinsFor(threads: CommentData[], revisionId: string): StagePin[] {
  const out: StagePin[] = [];
  const walk = (c: CommentData) => {
    const a = c.annotation;
    if (a && a.revisionId === revisionId && a.partId) out.push({ commentId: c.id, number: a.number, partId: a.partId, localPoint: a.localPoint, status: a.status, camera: a.camera, pose: a.pose, author: c.author.displayName, body: c.body });
    c.replies.forEach(walk);
  };
  threads.forEach(walk);
  return out.sort((a, b) => a.number - b.number);
}
