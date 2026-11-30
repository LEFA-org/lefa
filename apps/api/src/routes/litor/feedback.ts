import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from '@api/lib/db';
import { feedbackRows, isoTime, postComment, reattachPin, setPinStatus } from '@api/lib/feedback';
import { authed, json, problem } from './auth';
import { isUuid, jsonBody, ownedProject } from './owned';

type Ctx = { params: Promise<{ id: string; commentId?: string }> };

/**
 * GET /api/litor/v1/projects/:id/feedback[?revision=N] — 3D 주석을 Litor로.
 * 부품은 안정 ID(part), 점과 법선은 부품 기준(local_point/local_normal), 카메라는 모델 공간(mm)이라 Litor에서 그대로 핀을 찍을 수 있다.
 */
export async function GET(req: Request, { params }: Ctx) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const rev = new URL(req.url).searchParams.get('revision');
  if (rev !== null && !/^[1-9][0-9]{0,8}$/.test(rev)) return problem(400, 'revision must be a revision number.');
  if (!(await ownedProject(user, id))) return problem(404, 'Project not found.');
  // ETag: 같은 내용이면 If-None-Match에 304, 본문 없이 — Litor가 자주 물어도 싸다 (보내지 않는 클라이언트는 전처럼 200)
  const body = JSON.stringify({ project: id, feedback: await feedbackRows(id, rev ? { revision: Number(rev) } : {}) });
  const etag = `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;
  const headers = { etag, 'cache-control': 'private, no-cache' };
  if (matches(req.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers: { ...headers, 'content-type': 'application/json' } });
}

/** If-None-Match에 이 ETag가 있는지 (여럿 · W/ · *) */
const matches = (header: string | null, etag: string) =>
  !!header && header.split(',').map((x) => x.trim().replace(/^W\//, '')).some((x) => x === etag || x === '*');

/** 이 프로젝트의 버전에 핀이 달린 루트 댓글 (지운 것 · 답글은 아니다) */
async function pinOf(projectId: string, commentId: string) {
  if (!isUuid(commentId)) return null;
  const [c] = await db.execute(sql`select c.id, c.target_kind, c.target_id from annotations a join comments c on c.id = a.comment_id join revisions rv on rv.id = a.revision_id
    where c.id = ${commentId} and c.parent_id is null and c.deleted_at is null and rv.project_id = ${projectId}`) as unknown as { id: string; target_kind: 'post' | 'project'; target_id: string }[];
  return c ?? null;
}

async function target(req: Request, params: Ctx['params']) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id, commentId = '' } = await params;
  if (!(await ownedProject(user, id))) return problem(404, 'Project not found.');
  const pin = await pinOf(id, commentId);
  if (!pin) return problem(404, 'Comment not found.');
  return { user, projectId: id, pin };
}

/** POST …/feedback/:commentId/replies { body } — 웹에서 답글을 단 것과 같다 (규칙 · 알림) */
export async function reply(req: Request, { params }: Ctx) {
  const t = await target(req, params);
  if (t instanceof Response) return t;
  const b = await jsonBody(req);
  if (typeof b?.body !== 'string') return problem(400, 'Send { "body": "…" }.');
  const r = await postComment(t.user, t.pin.target_kind, t.pin.target_id, b.body, t.pin.id);
  if (!r.ok) return problem(400, r.error ?? 'Could not reply.');
  const [row] = await db.execute(sql`select c.id, p.display_name as author, c.body, ${isoTime(sql`c.created_at`)} as created_at from comments c join profiles p on p.user_id = c.author_id where c.id = ${r.id}`) as unknown as Record<string, unknown>[];
  return json({ reply: row }, 201);
}

/** PATCH …/feedback/:commentId { status?, partId?, localPoint?, localNormal? } — 해결 · 다시 열기 · 부품에 다시 붙이기 */
export async function PATCH(req: Request, { params }: Ctx) {
  const t = await target(req, params);
  if (t instanceof Response) return t;
  const b = await jsonBody(req);
  if (!b) return problem(400, 'Send a JSON object.');
  const { status, partId } = b;
  if (status !== undefined && status !== 'open' && status !== 'resolved') return problem(400, 'status must be "open" or "resolved".');
  if (partId !== undefined && typeof partId !== 'string') return problem(400, 'partId must be a decimal string.');
  if (status === undefined && partId === undefined) return problem(400, 'Send status or partId.');
  if (partId !== undefined) {
    const r = await reattachPin(t.user, t.pin.id, partId, { localPoint: b.localPoint, localNormal: b.localNormal });
    if (!r.ok) return problem(r.status, r.error, r.code);
  }
  if (status !== undefined) {
    const r = await setPinStatus(t.user, t.pin.id, status);
    if (!r.ok) return problem(403, r.error ?? 'Could not change this.');
  }
  const [row] = await feedbackRows(t.projectId, { commentId: t.pin.id });
  return json(row);
}
