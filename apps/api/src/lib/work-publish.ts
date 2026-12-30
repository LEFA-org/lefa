// 게시 · 교체 · 게시 해제 (작업실 S04, CREATOR_SPACE_ENABLED). 확인 화면이 본 것(stamp)과 지금이 같을 때만, 한 tx에서
// 글 · 설정(초안) + 사진 · 표지 · PDF + 전시 구성 + 상태를 함께 바꾼다. 3D 버전 전환만 tx 뒤 (알림 · 핀 이동)
import { createHash } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { projects, revisions, type ProjectVisibility } from '@lefa/db';
import { isUuid, recordEvent } from './analytics-events';
import { contentError } from './content-filter';
import { story3dOn } from './creator-space';
import { db } from './db';
import { rateLimited, SLOW_DOWN } from './limits';
import { audit } from './moderation';
import { statusChange } from './projects';
import { mediaChanges, publishMedia } from './published-media';
import { prepareStory, storyState, withdrawStory, type PreparedStory } from './story';
import { STORY_PUBLISH_LIMIT } from './story-config';
import type { SpaceTarget } from './story-space-config';
import { sweepCaptures, workTarget } from './story-space-server';
import { applyDraft, effectiveRow, ownRow, switchRevision, workDraft, type Project, type RevisionSwitch, type Tx } from './work-draft';
import { workChanges, type WorkChange } from './work-draft-rules';

export type PublishError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'CONFLICT' | 'RATE_LIMITED' };
const NOT_FOUND: PublishError = { error: 'Project not found.', code: 'NOT_FOUND' };
const CONFLICT: PublishError = { error: 'This work changed after you opened this page. Check it again.', code: 'CONFLICT' };
class Changed extends Error {}

/** 확인 화면이 본 것의 지문: 상태 · 공개 범위 + 유효 글 · 설정 + 초안 갤러리 · 표지 · PDF + 전시 구성 version.
 *  다른 탭에서 게시 해제 · 링크 전환한 뒤의 오래된 확인 화면이 되돌리지 못하게 상태 · 범위도 넣는다.
 *  3D 장면(STORY_3D_ENABLED)이 따를 대상 버전도 넣는다 — 확인 화면을 본 뒤 바뀌면 게시를 막는다 */
async function stampOf(x: Tx | typeof db, row: Project, values: unknown, storyVersion: number, target: SpaceTarget | null | undefined) {
  const [files] = await x.execute(sql`select
      coalesce((select jsonb_agg(media_id order by position, media_id) from project_media where project_id = ${row.id}), '[]') as gallery,
      coalesce((select jsonb_agg(jsonb_build_array(revision_id, media_id) order by revision_id, media_id) from instruction_pdfs where project_id = ${row.id}), '[]') as pdfs`) as unknown as { gallery: unknown; pdfs: unknown }[];
  return createHash('sha256').update(JSON.stringify([row.status, row.visibility, values, files!.gallery, row.coverMediaId, files!.pdfs, storyVersion, ...(target === undefined ? [] : [target?.revisionId ?? null])])).digest('hex');
}

export type PublishState = {
  id: string; status: Project['status']; visibility: ProjectVisibility; publishedAt: string | null; contentPublishedAt: string | null;
  /** 지금 공개본(projects)과 게시하면 될 값 */
  live: Record<string, unknown>; values: Record<string, unknown>;
  /** 게시 중일 때의 "바뀐 것 N개" (처음 게시는 빈 목록) */
  changes: WorkChange[];
  media: Awaited<ReturnType<typeof mediaChanges>>;
  story: { version: number; state: 'none' | 'changed' | 'new' };
  /** 게시하면 바뀔 3D 버전 (ready가 아니면 모델은 나중에) */
  revision: { id: string; number: number; status: string } | null;
  /** 3D 장면이 따를 버전 (STORY_3D_ENABLED일 때만 키가 있다) */
  modelTarget?: SpaceTarget | null;
  /** 게시를 막는 것 (영어 문장 = 번역 키). 권리 확인은 needsRights */
  problems: string[]; needsRights: boolean;
  stamp: string;
};

/** S04 · 작품 목록의 "수정 중". 남의 작품 · 숨은 작품이면 null */
export async function publishState(userId: string, projectId: unknown): Promise<PublishState | null> {
  if (!isUuid(projectId)) return null;
  const row = await ownRow(db, userId, projectId);
  if (!row || row.origin) return null;
  const d = await workDraft(row);
  const story = await storyState(userId, row.id);
  const media = await mediaChanges(row.id);
  const pendingId = d.changed.includes('currentRevisionId') ? d.values.currentRevisionId as string : null;
  const [pending] = pendingId ? await db.select({ id: revisions.id, number: revisions.number, status: revisions.status }).from(revisions).where(and(eq(revisions.id, pendingId), eq(revisions.projectId, row.id))) : [];
  const published = row.status === 'published';
  const target = story3dOn() ? await workTarget(db, userId, row.id, row) : undefined;
  return {
    id: row.id, status: row.status, visibility: row.visibility, publishedAt: row.publishedAt?.toISOString() ?? null, contentPublishedAt: (row.contentPublishedAt ?? row.publishedAt)?.toISOString() ?? null,
    live: d.live, values: d.values,
    changes: published ? workChanges({ changed: d.changed, media: { cover: !!media?.cover, photos: !!media && (media.added.length > 0 || media.removed.length > 0 || media.reordered), pdf: !!media?.instructions }, story: story.state }) : [],
    media, story: { version: story.version, state: story.state }, revision: pending ?? null, ...(target === undefined ? {} : { modelTarget: target }),
    problems: await problemsOf(db, effectiveRow(row, d.values, d.changed)), needsRights: !row.rights && !row.publishedAt,
    stamp: await stampOf(db, row, d.values, story.version, target),
  };
}

/** 조건: 제목 + (표지 또는 ready인 3D 버전 — 지금 것이나 게시하면 바뀔 것) */
async function problemsOf(x: Tx | typeof db, p: Project) {
  const [live] = await x.execute(sql`select 1 from revisions rv join projects pr on pr.id = rv.project_id where pr.id = ${p.id} and rv.status = 'ready' and rv.id in (pr.current_revision_id, ${p.currentRevisionId})`) as unknown as unknown[];
  return [
    ...(p.title.trim() ? [] : ['Give your project a title.']),
    ...(p.coverMediaId || live ? [] : ['Add a photo or a 3D model before publishing.']),
  ];
}

export type PublishInput = { stamp: string; visibility: 'public' | 'unlisted'; rights?: boolean };
export type PublishResult = { ok: true; revision: RevisionSwitch } | PublishError;

/** 게시 · 교체. 처음 게시도 같은 함수. 하나라도 실패하면 아무것도 바뀌지 않는다 */
export async function publishWork(userId: string, projectId: unknown, input: PublishInput): Promise<PublishResult> {
  if (!isUuid(projectId)) return NOT_FOUND;
  const state = await publishState(userId, projectId);
  if (!state) return NOT_FOUND;
  if (input?.visibility !== 'public' && input?.visibility !== 'unlisted') return { error: 'Choose who can see it.', code: 'BAD_INPUT' };
  if (state.stamp !== input.stamp) return CONFLICT;
  if (state.problems.length) return { error: state.problems[0]!, code: 'BAD_INPUT' };
  if (state.needsRights && input.rights !== true) return { error: 'Confirm that you made it or have the right to share it.', code: 'BAD_INPUT' };
  const v = state.values;
  const rude = contentError(v.title as string, v.description as string, v.category as string, (v.tags as string[]).join(' '), v.designDiffNote as string);
  if (rude) return { error: rude, code: 'BAD_INPUT' };
  if (await rateLimited(`story-publish:${userId}`, ...STORY_PUBLISH_LIMIT)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };

  // (1) 전시 구성 준비 (tx 밖: 사진 사본)
  const story = await storyState(userId, projectId);
  if (story.version !== state.story.version) return CONFLICT;
  let prepared: PreparedStory | null = null;
  if (story.row) {
    const r = await prepareStory(userId, projectId, story.row, state.modelTarget?.revisionId ?? null);
    if (!('ok' in r)) return r;
    prepared = r.prepared;
  }
  // (2) 한 tx
  let done: { old: string[]; first: boolean };
  try {
    done = await db.transaction(async (tx) => {
      const row = await ownRow(tx, userId, projectId, true);
      if (!row) throw new Changed();
      const d = await workDraft(row, tx);
      const target = story3dOn() ? await workTarget(tx, userId, projectId, row) : undefined;
      if (await stampOf(tx, row, d.values, (await storyState(userId, projectId, tx)).version, target) !== input.stamp) throw new Changed();
      const { before } = await applyDraft(tx, userId, projectId);
      await publishMedia(projectId, tx);
      const old = prepared ? await prepared.apply(tx) : [];
      if (!old) throw new Changed();
      const rights = row.rights ?? (state.needsRights ? { by: userId, at: new Date().toISOString(), via: 'studio' as const } : null);
      await tx.update(projects).set({ ...statusChange(row, 'published'), visibility: input.visibility, contentPublishedAt: new Date(), rights }).where(eq(projects.id, projectId));
      if (rights && !row.rights) await audit(userId, 'project.rights', 'project', projectId, { via: 'studio' }, tx);
      await audit(userId, 'project.status', 'project', projectId, { from: row.status, to: 'published', visibility: input.visibility, before: JSON.stringify(before) }, tx);
      return { old, first: row.status !== 'published' };
    });
  } catch (e) {
    await prepared?.cleanup();
    if (e instanceof Changed) return CONFLICT;
    throw e;
  }
  // (3) tx 뒤
  await prepared?.drop(done.old);
  const revision = await switchRevision(userId, projectId);
  await sweepCaptures(userId, projectId);
  if (done.first) await recordEvent({ kind: 'work_published', target: { kind: 'project', id: projectId }, ownerId: userId, viewerId: userId, detail: input.visibility });
  return { ok: true, revision };
}

/** 게시 해제 ("비공개"): 초안으로 내리고, 남은 초안 글 · 설정을 작품에 접고, 게시한 전시 구성을 비운다 (저장본은 남는다) */
export async function unpublishWork(userId: string, projectId: unknown): Promise<PublishResult> {
  if (!isUuid(projectId)) return NOT_FOUND;
  const gone = await db.transaction(async (tx) => {
    const row = await ownRow(tx, userId, projectId, true);
    if (!row || row.status !== 'published') return null;
    const { before } = await applyDraft(tx, userId, projectId);
    await tx.update(projects).set(statusChange(row, 'draft')).where(eq(projects.id, projectId));
    await audit(userId, 'project.status', 'project', projectId, { from: row.status, to: 'draft', before: JSON.stringify(before) }, tx);
    return withdrawStory(tx, userId, projectId);
  });
  if (!gone) return NOT_FOUND;
  await gone.drop();
  return { ok: true, revision: await switchRevision(userId, projectId) };
}
