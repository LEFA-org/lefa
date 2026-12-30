import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, desc, eq, inArray, isNull, max, ne, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { redirect } from '@api/request';
import { comments, DEFAULT_PERMISSIONS, jobs, media, postMedia, posts, projectMedia, projects, projectSources, revisions, type ProjectPermissions, type ShowcaseSettings, type ThreeDPreset } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { setCurrentRevision } from '@lefa/pipeline/revisions';
import { audit } from '@api/lib/moderation';
import { getViewer, type Viewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { dataUrlFile, saveImage, saveMedia, savePdf } from '@api/lib/media';
import { statusChange, uniqueSlug } from '@api/lib/projects';
import { discardMediaChanges, publishMedia } from '@api/lib/published-media';
import { appendToGallery, firstStill, galleryFull, galleryRoom } from '@api/lib/project-media';
import { alsoUsedIn, deriveMedia, discardPrepared, insertPrepared, replaceGalleryPhoto, restoreGalleryPhoto, type AlsoUsedIn, type DeriveCode } from '@api/lib/media-derive';
import { cleanDerivation, cropOutputSize } from '@api/lib/media-derive-config';
import { removeInstructions as removePdf, retireInstructions as retirePdf, setInstructions } from '@api/lib/guide/pdfs';
import { createRevision, removeOwnSource, uploadBlocked } from '@api/lib/revision-upload';
import { ABUSE_LIMITS } from '@api/lib/abuse-limits-config';
import { LIMITS, rateLimited, SLOW_DOWN } from '@api/lib/limits';
import { checkLink } from '@api/lib/links';
import { licenseOf } from '@api/lib/licenses';
import { cleanCamera } from '@api/lib/camera';
import { repoRoot } from '@api/lib/env';
import { SAMPLE_TAG } from '@api/lib/getting-started';
import { STOCK_SHOWCASE } from '@api/lib/showcase-stock';
import { saveLink } from '@api/lib/project-links';
import { dropWorkTour } from '@api/lib/web-tours';
import { dropWorkStory, withdrawStory } from '@api/lib/story';
import { dropWorkCaptures } from '@api/lib/story-space-server';
import { dropWorkJournal } from '@api/lib/journal';
import { applyDraft, clearDraft, dropDraftRevision, effectiveRow, saveWork, stageRevision, switchRevision, tagsOf, workDraft } from '@api/lib/work-draft';
import { DRAFT_KEYS, flatten, same } from '@api/lib/work-draft-rules';
import { contentError } from '@api/lib/content-filter';
import { creatorSpaceOn } from '@api/lib/creator-space';
import { CREATOR_SPACE_LIMITS, PRODUCTION_METHODS, WORK_TOPICS, type ProductionMethod } from '@api/lib/creator-space-config';
import { isUuid, recordEvent } from '@api/lib/analytics-events';
import type { ProjectVisibility } from '@api/lib/view';
import { MEDIA_LAB_ORIGIN } from '@api/lib/visibility';
import { workDeleteLinks, type WorkDeleteLinks } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';

export type ActionState = { ok?: boolean; error?: string; message?: string; code?: 'COVER_CHANGED' } | undefined;
const str = (f: FormData, k: string, n = 10_000) => String(f.get(k) ?? '').trim().slice(0, n);
const MODEL_EXT = /\.(io|ldr|mpd|litor)$/i;
const MAX_MODEL = 64 * 1024 * 1024;
// 표지 기대값이 어긋났다 (Studio IA v2 · 사진·3D 탭: 다른 탭 · 기기가 먼저 표지를 바꿨다) — 아무것도 쓰지 않았다
const COVER_CHANGED = { error: 'The cover was changed somewhere else. Check the new cover and choose again.', code: 'COVER_CHANGED' } as const;

async function me(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect('/login?next=/studio');
  return v;
}
async function ownProject(v: Viewer, id: string) {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, v.id)));
  return p ?? null;
}

// ── 프로젝트
export async function createProject(_: ActionState, form: FormData): Promise<ActionState> {
  const v = await me();
  const title = str(form, 'title', 120);
  if (!title) return { error: 'Give your project a title.' };
  const rude = contentError(title, str(form, 'description'), str(form, 'category', 40), str(form, 'tags'));
  if (rude) return { error: rude };
  const [p] = await db.insert(projects).values({ ownerId: v.id, slug: await uniqueSlug(v.id, title), title, description: str(form, 'description'), category: str(form, 'category', 40), tags: tagsOf(str(form, 'tags')),
    kind: form.get('kind') === 'buildable' ? 'buildable' : 'showcase', permissions: DEFAULT_PERMISSIONS }).returning({ id: projects.id });
  // Studio IA v2: 새 작품은 늘 사진·3D(Showcase) 탭으로 — 거기서 사진이나 3D 모델을 더한다
  redirect(`/studio/projects/${p!.id}?created=1&tab=showcase`);
}

/** 예시 프로젝트 (시작하기): 자유 이용 사진 한 장이 있는 비공개 초안 하나 — 둘러보며 고쳐 보고 지워도 된다. 진행 단계에는 세지 않는다(태그 sample). 이미 있으면 그것을 연다 */
export async function createSampleProject(): Promise<ActionState> {
  const v = await me();
  const [have] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.ownerId, v.id), sql`${SAMPLE_TAG} = any(${projects.tags})`)).limit(1);
  if (have) redirect(`/studio/projects/${have.id}`);
  const shot = STOCK_SHOWCASE[0]!;
  const title = `Sample: ${shot.title}`;
  const [p] = await db.insert(projects).values({ ownerId: v.id, slug: await uniqueSlug(v.id, title), title, category: 'Creatures', tags: [SAMPLE_TAG, 'steampunk', 'moc'], status: 'draft', kind: 'showcase', permissions: DEFAULT_PERMISSIONS,
    description: 'A sample project to look around in. Change anything, add your own photos, or delete it — it stays a private draft and nobody else sees it.' }).returning({ id: projects.id });
  try {
    const r = await saveImage(v.id, new File([await readFile(join(repoRoot, 'apps/web/public', shot.photo))], 'sample.jpg', { type: 'image/jpeg' }));
    if (r.ok) { await db.update(media).set({ credit: shot.credit }).where(eq(media.id, r.id)); await appendToGallery({ id: p!.id }, [r.id], true); }
  } catch { /* 사진 없이도 예시는 열린다 */ }
  redirect(`/studio/projects/${p!.id}?created=1`);
}

export async function updateProject(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const v = await me(); const own = await ownProject(v, id);
  if (!own) return { error: 'Project not found.' };
  // 작업실 (CREATOR_SPACE_ENABLED): 초안을 덧씌운 값 위에서 검증하고, 글 · 설정은 saveWork가 쓴다 (게시 중이면 초안으로)
  const draft = creatorSpaceOn() ? await workDraft(own) : null;
  const p = draft ? effectiveRow(own, draft.values, draft.changed) : own;
  const title = str(form, 'title', 120);
  if (!title) return { error: 'Give your project a title.' };
  // 부적절한 말: 고친 칸만 본다 (예전 글을 그대로 두고 다른 것을 저장하는 것은 막지 않는다)
  const description = str(form, 'description'); const category = str(form, 'category', 40); const tags = tagsOf(str(form, 'tags'));
  const sameTags = tags.length === p.tags.length && tags.every((t, i) => t === p.tags[i]);
  // 제작 방식 · 주제 · 설계와 다른 점 (CREATOR_SPACE_ENABLED): 꺼져 있거나 칸이 없는 폼이면 그대로 둔다
  const meta: Partial<Pick<typeof projects.$inferInsert, 'productionMethod' | 'topics' | 'designDiffNote'>> = {};
  if (creatorSpaceOn()) {
    if (form.has('productionMethod')) {
      const method = str(form, 'productionMethod');
      if (method && !PRODUCTION_METHODS.some(([k]) => k === method)) return { error: 'Choose Physical, Digital or Mixed.' };
      meta.productionMethod = (method || null) as ProductionMethod | null;
    }
    if (form.has('topics')) {
      const picked = str(form, 'topics').split(',').filter(Boolean);
      if (picked.some((x) => !WORK_TOPICS.some(([k]) => k === x))) return { error: 'Choose topics from the list.' };
      meta.topics = WORK_TOPICS.map(([k]) => k).filter((k) => picked.includes(k));
    }
    if (form.has('designDiffNote')) meta.designDiffNote = str(form, 'designDiffNote', CREATOR_SPACE_LIMITS.work.designDiffNote);
  }
  const note = meta.designDiffNote !== undefined && meta.designDiffNote !== p.designDiffNote ? meta.designDiffNote : null;
  const rude = contentError(title !== p.title ? title : null, description !== p.description ? description : null, category !== p.category ? category : null, sameTags ? null : str(form, 'tags'), note);
  if (rude) return { error: rude };
  const who = (k: string) => (['everyone', 'followers', 'nobody'].includes(String(form.get(k))) ? String(form.get(k)) : 'everyone') as ProjectPermissions['viewModel'];
  const permissions: ProjectPermissions = {
    viewModel: who('viewModel'), viewParts: who('viewParts'), sourceFile: form.get('sourceFile') === 'everyone' ? 'everyone' : 'not_shared', allowDownloads: form.get('allowDownloads') === 'on',
    allowComments: form.get('allowComments') === 'on', allow3dComments: form.get('allow3dComments') === 'on', license: licenseOf(form.get('license'), p.permissions?.license),
    allowBuilds: form.get('allowBuilds') === 'on',
  };
  // 권리 확인 (13-06): 체크하면 그때를 남기고, 공개한 적이 없으면 체크를 풀 수 있다
  const rights = form.get('rightsConfirmed') === 'on' ? (p.rights ?? { by: v.id, at: new Date().toISOString(), via: 'studio' as const }) : p.publishedAt ? p.rights : null;
  // 3D 전시 설정 (S1 · SHW-07 · D1 WE02): Showcase 탭의 숨은 칸이 돌기 on · off, 빠르기, 배경, 방문자용 테두리를 보낸다. 칸이 없으면(다른 폼) 그대로 둔다
  const rotate = form.get('autoRotate'); const speed = form.get('rotateSpeed'); const bg = form.get('background'); const edges = form.get('edges');
  // 테두리 (VE05): 세 단계 말고는 받지 않는다 (아무것도 저장하지 않고 알린다)
  if (edges !== null && edges !== 'off' && edges !== 'thin' && edges !== 'bold') return { error: 'Choose Off, Thin or Bold for edges.' };
  const showcase: ShowcaseSettings = { ...p.showcase };
  if (rotate !== null) showcase.autoRotate = rotate === 'on';
  if (speed === 'slow' || speed === 'medium' || speed === 'fast') showcase.speed = speed;
  if (bg === 'studio_light' || bg === 'studio_dark' || bg === 'transparent') showcase.background = bg;
  if (edges !== null) showcase.edges = edges;
  const next = { title, description, category, tags, ...meta, kind: form.get('kind') === 'buildable' ? 'buildable' as const : 'showcase' as const, permissions, showcase };
  if (draft) {
    const values = flatten({ ...p, ...next });
    const r = await saveWork(v.id, id, Object.fromEntries(DRAFT_KEYS.filter((k) => !same(values[k], draft.values[k])).map((k) => [k, { from: draft.values[k], to: values[k] }])), 'form');
    if (!('ok' in r)) return { error: r.error };
    if (!same(rights, own.rights)) await db.update(projects).set({ rights }).where(eq(projects.id, id));
  } else await db.update(projects).set({ ...next, rights, updatedAt: new Date() }).where(eq(projects.id, id));
  if (rights && !p.rights) await audit(v.id, 'project.rights', 'project', id, { via: 'studio' });
  revalidatePath(`/projects/${id}`); revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Saved' };
}

/** 남이 열 수 있는 공개 범위 — Studio에서 고를 수 있는 것 (private는 공개를 내리는 것) */
const shareable = (x: unknown): x is 'public' | 'unlisted' => x === 'public' || x === 'unlisted';
/** confirmRights: 처음 공개할 때 Publish 대화상자의 권리 확인 체크 (13-06).
 *  visibility: 공개할 때 누가 찾을 수 있는지 (S1) — 주지 않으면 지금 고른 값 그대로. 여러 개를 한 번에 공개할 때는 'public' */
export async function setProjectStatus(id: string, status: 'draft' | 'published' | 'private' | 'archived', confirmRights = false, visibility?: ProjectVisibility): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (visibility !== undefined && !shareable(visibility)) return { error: 'Choose who can see it.' };
  // Media Lab에 올린 모델 파일을 담는 숨은 작품은 공개할 수 없다 (DB CHECK projects_media_lab_unpublished도 막는다)
  if (status === 'published' && p.origin === MEDIA_LAB_ORIGIN) return { error: 'This model was uploaded for a Media Lab video and can’t be published. To share it, add it to a new work in Studio.' };
  if (status === 'published' && !p.coverMediaId && !p.currentRevisionId) return { error: 'Add a photo or a 3D model before publishing.' };
  // 작업실: 게시 · 게시 해제 때 초안의 글 · 설정을 작품에 접는다
  const draft = creatorSpaceOn() && (status === 'published' || p.status === 'published') ? await workDraft(p) : null;
  const eff = draft ? effectiveRow(p, draft.values, draft.changed) : p;
  // 가져오기 · Litor로 만든 초안은 글을 고치지 않고도 공개할 수 있으니, 공개하는 순간에 한 번 더 본다
  const rudePublic = status === 'published' && (p.status !== 'published' || draft?.changed.length) ? contentError(eff.title, eff.description, eff.category, eff.tags.join(' '), eff.designDiffNote) : null;
  if (rudePublic) return { error: rudePublic };
  // 처음 공개할 때는 만든 사람이 권리를 확인해야 한다 (13-06). 예전에 공개한 프로젝트는 그대로
  if (status === 'published' && !p.rights && !p.publishedAt) {
    if (!confirmRights) return { error: 'Open the work and press Publish to confirm that you made it or have the right to share it.' };
    await db.update(projects).set({ rights: { by: v.id, at: new Date().toISOString(), via: 'studio' } }).where(eq(projects.id, id));
    await audit(v.id, 'project.rights', 'project', id, { via: 'studio' });
  }
  const gone = await db.transaction(async (tx) => {
    if (draft) await applyDraft(tx, v.id, id);
    await tx.update(projects).set({ ...statusChange(p, status), ...(status === 'published' && visibility ? { visibility } : {}), ...(draft && status === 'published' ? { contentPublishedAt: new Date() } : {}) }).where(eq(projects.id, id));
    if (status === 'published') await publishMedia(id, tx); // 다시 공개할 때도 지금 사진 · 표지 · 설명서로
    await audit(v.id, 'project.status', 'project', id, { from: p.status, to: status, ...(status === 'published' ? { visibility: visibility ?? p.visibility } : {}) }, tx);
    // 게시 해제: 게시한 전시 구성도 내린다 (다시 게시할 때 옛 것이 살아나지 않게)
    return p.status === 'published' && status !== 'published' ? withdrawStory(tx, v.id, id) : null;
  });
  await gone?.drop();
  if (draft) await switchRevision(v.id, id);
  // 분석 (S0 이벤트): 공개로 바뀐 순간만 — 공개 범위는 detail에
  if (status === 'published' && p.status !== 'published') await recordEvent({ kind: 'work_published', target: { kind: 'project', id }, ownerId: v.id, viewerId: v.id, detail: visibility ?? p.visibility });
  revalidatePath(`/studio/projects/${id}`); revalidatePath('/explore');
  return { ok: true, message: status === 'published' ? 'Published' : status === 'draft' ? 'Moved to drafts' : status === 'private' ? 'Now private' : 'Archived' };
}

/** 공개 범위 (S1): public = 목록 · 검색 · 프로필에도, unlisted = 주소를 아는 사람만. 공개 전이면 공개할 때 쓸 값으로 남는다.
 *  "비공개"는 공개를 내리는 것이라 setProjectStatus로 한다 */
export async function setProjectVisibility(id: string, visibility: 'public' | 'unlisted'): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (!shareable(visibility)) return { error: 'Choose who can see it.' };
  if (p.visibility !== visibility) {
    await db.update(projects).set({ visibility, updatedAt: new Date() }).where(eq(projects.id, id));
    await audit(v.id, 'project.visibility', 'project', id, { from: p.visibility, to: visibility });
  }
  revalidatePath(`/studio/projects/${id}`); revalidatePath(`/projects/${id}`); revalidatePath('/explore');
  if (p.status !== 'published') return { ok: true, message: 'Saved' };
  return { ok: true, message: visibility === 'unlisted' ? 'Now link-only' : 'Now public' };
}

/** 공개된 프로젝트의 사진 · 표지 · 설명서 변경을 공개한다 */
export async function publishProjectChanges(id: string): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (p.status !== 'published') return { error: 'Publish the project first.' };
  if (creatorSpaceOn()) {
    const d = await workDraft(p); const eff = effectiveRow(p, d.values, d.changed);
    const rude = d.changed.length ? contentError(eff.title, eff.description, eff.category, eff.tags.join(' '), eff.designDiffNote) : null;
    if (rude) return { error: rude };
    await db.transaction(async (tx) => {
      const { before } = await applyDraft(tx, v.id, id);
      await publishMedia(id, tx);
      await tx.update(projects).set({ contentPublishedAt: new Date() }).where(eq(projects.id, id));
      await audit(v.id, 'project.changes', 'project', id, { before: JSON.stringify(before) }, tx);
    });
    await switchRevision(v.id, id);
  } else await publishMedia(id);
  revalidatePath(`/studio/projects/${id}`); revalidatePath(`/projects/${id}`);
  return { ok: true, message: 'Changes published' };
}

/** 공개 안 된 사진 · 표지 · 설명서 변경을 버리고 공개된 그대로로 */
export async function discardProjectChanges(id: string): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (p.status !== 'published') return { error: 'Only a published project has changes to discard.' };
  await discardMediaChanges(id);
  if (creatorSpaceOn()) await clearDraft(id);
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Changes discarded' };
}

/** 삭제 확인 창에 보일 것: 이 작품을 쓰는 Media Lab 작업 · 공개 결과 (내 것만, Media Lab v2가 꺼져 있으면 빈 값) */
export async function workDeleteInfo(id: string): Promise<WorkDeleteLinks> {
  const v = await me();
  return mediaV2On() ? workDeleteLinks(v.id, id) : { projects: [], publicResults: 0 };
}

export async function deleteProject(id: string): Promise<void> {
  const v = await me(); const p = await ownProject(v, id);
  if (p) {
    await db.delete(comments).where(and(eq(comments.targetKind, 'project'), eq(comments.targetId, id)));
    await dropWorkTour(v.id, id); // 웹 투어의 공개용 사본
    await dropWorkStory(v.id, id); // 스토리 게시용 사본
    const dropJournal = await dropWorkJournal(v.id, id); // 제작 일지의 사진 · 영상 (작품을 지운 뒤 아무 데서도 안 쓰면)
    await db.delete(projects).where(eq(projects.id, id));
    await dropJournal();
    await dropWorkCaptures(v.id, id); // 3D 장면 캡처 (스토리 줄이 지워진 뒤)
  }
  redirect('/studio/projects?deleted=1');
}

export async function addProjectPhotos(id: string, form: FormData): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const all = form.getAll('photos');
  const files = all.filter((f): f is File => f instanceof File && f.size > 0).slice(0, 20);
  const full = galleryFull(await galleryRoom(id), files.length);
  if (full) return { error: full };
  if (files.length && await rateLimited(`photos:${v.id}`, ...ABUSE_LIMITS.photoUploadsPerUser)) return { error: SLOW_DOWN };
  // 동영상(IMP-02)도 갤러리에: MP4 · WebM, 100 MB까지. poster:<i> = 브라우저가 그린 첫 화면, duration:<i> = 브라우저가 읽은 길이 (i는 받은 순서)
  const ids: string[] = []; const errors: string[] = []; let videos = 0;
  for (const [i, f] of files.entries()) {
    const video = f.type.startsWith('video/');
    if (form.get('cover') === 'on' && video) { errors.push(`${f.name} is a video. Choose a photo for the cover.`); continue; }
    const poster = form.get(`poster:${i}`);
    const r = video ? await saveMedia(v.id, f, Number(form.get(`duration:${i}`)) || null, poster instanceof File ? poster : null) : await saveImage(v.id, f);
    if (r.ok) { ids.push(r.id); if (video) videos++; } else errors.push(r.error);
  }
  // 표지 바꾸기(cover=on)면 첫 사진을 표지로, 표지가 없으면 첫 사진이 표지 (동영상은 표지가 되지 않는다)
  await appendToGallery(p, ids, form.get('cover') === 'on');
  revalidatePath(`/studio/projects/${id}`);
  if (errors.length) return { error: errors.join(' ') };
  const photos = ids.length - videos;
  return { ok: true, message: !videos ? `${photos} photo${photos === 1 ? '' : 's'} added` : !photos ? (videos === 1 ? 'Video added' : `${videos} videos added`) : `${ids.length} files added` };
}

/**
 * 갤러리에서 빼기. 표지였으면 다음 표지는 동영상이 아닌 첫 장. expectCover (사진·3D 탭): 누를 때 화면이 본 표지 — 그사이 표지가 바뀌었으면
 * (빼려는 것이 몰래 표지가 됐거나, 확인 창이 알린 다음 표지가 틀려졌다) 빼지 않고 COVER_CHANGED. undefined면 보지 않는다. 작품 줄을 잠그고 한 tx에서
 */
export async function removeProjectPhoto(id: string, mediaId: string, expectCover?: string | null): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (!isUuid(mediaId)) return { error: 'That photo isn’t in this project.' };
  const changed = await db.transaction(async (tx) => {
    const [w] = await tx.execute(sql`select cover_media_id from projects where id = ${id} for update`) as unknown as { cover_media_id: string | null }[];
    if (expectCover !== undefined && (w?.cover_media_id ?? null) !== (expectCover ?? null)) return true;
    await tx.delete(projectMedia).where(and(eq(projectMedia.projectId, id), eq(projectMedia.mediaId, mediaId)));
    if (w?.cover_media_id === mediaId) {
      const rest = await tx.select({ m: projectMedia.mediaId }).from(projectMedia).where(eq(projectMedia.projectId, id)).orderBy(projectMedia.position);
      await tx.update(projects).set({ coverMediaId: await firstStill(rest.map((r) => r.m), tx) }).where(eq(projects.id, id));
    }
    return false;
  });
  revalidatePath(`/studio/projects/${id}`);
  if (changed) return COVER_CHANGED;
  return { ok: true };
}

/** 다듬기 · 원본 복구의 답: 바뀐 사진 id, 다듬은 원본이 아직 보이는 곳 (다듬어도 그곳의 원본은 그대로다) */
export type PhotoEditState = { ok?: boolean; error?: string; message?: string; code?: DeriveCode; mediaId?: string; alsoUsedIn?: AlsoUsedIn } | undefined;
const NOT_IN_GALLERY = { error: 'The gallery changed. Reload and try again.', code: 'GALLERY_CHANGED' } as const;

/**
 * 사진 다듬기 (Studio IA v2 · 빠른 편집 Touch up): 브라우저가 최초 원본을 rotate → crop 순서로 그려 만든 파일(form의 file)로 갤러리의 사진 mediaId를
 * 같은 자리에서 바꾼다 (표지였으면 표지도, 순서는 그대로). crop = 돌린 원본 위의 0..1 비율. 형식 · 크기 · 긴 변 · 횟수 한도는 lib/media-derive가 다시 보고,
 * 파일 모양이 crop과 맞는지도 본다. 다른 탭이 먼저 바꿨으면 GALLERY_CHANGED이고 아무것도 남기지 않는다. 쓰기는 고치는 쪽만 — 공개본은 Publish changes가
 */
export async function cropProjectPhoto(id: string, mediaId: string, form: FormData, crop: unknown, rotate: unknown): Promise<PhotoEditState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.', code: 'NOT_FOUND' };
  const derivation = cleanDerivation({ kind: 'crop', crop, rotate });
  if (derivation?.kind !== 'crop') return { error: 'That crop can’t be used. Try again.', code: 'BAD_INPUT' };
  // 파일을 받기 전에: 이 작품 갤러리에 그 사진이 지금 있는지 (없으면 다른 탭이 빼거나 바꿨다), 최초 원본의 크기
  const [row] = isUuid(mediaId) ? await db.execute(sql`select o.width, o.height from project_media pm join media m on m.id = pm.media_id
    join media o on o.id = coalesce(m.source_media_id, m.id) and o.owner_id = m.owner_id where pm.project_id = ${id} and pm.media_id = ${mediaId} and m.owner_id = ${v.id}`) as unknown as { width: number | null; height: number | null }[] : [];
  if (!row) return NOT_IN_GALLERY;
  const file = form.get('file');
  const d = await deriveMedia(v.id, mediaId, file as File, derivation);
  if (!('ok' in d)) return { error: d.error, code: d.code };
  // 서버에는 이미지 처리가 없어 그림 내용은 볼 수 없다 — 손으로 만든 요청이면 crop과 다른 그림이 원본의 credit · origin을 달고 들어올 수 있다(내 작품에만).
  // 파일 모양 = 원본을 돌리고 자른 모양 (긴 변을 줄인 반올림까지 2%). 저장한 가로 · 세로는 EXIF 방향을 바로잡기 전 값이라 눕힌 쪽도 받는다
  if (row.width && row.height) {
    const ratio = (s: { width: number; height: number }) => s.width / s.height;
    const out = { width: d.prepared.values.width!, height: d.prepared.values.height! }; const got = ratio(out);
    const slack = Math.max(0.02, 2 / Math.min(out.width, out.height)); // 아주 작게 자르면 1px 반올림이 2%보다 크다
    const fits = [cropOutputSize(row.width, row.height, derivation.crop, derivation.rotate), cropOutputSize(row.height, row.width, derivation.crop, derivation.rotate)]
      .some((want) => Math.abs(got - ratio(want)) <= slack * ratio(want));
    if (!fits) { await discardPrepared(d.prepared); return { error: 'That crop can’t be used. Try again.', code: 'BAD_INPUT' }; }
  }
  const r = await replaceGalleryPhoto(v.id, id, mediaId, d.prepared);
  // 위에서 갤러리에 있던 내 사진이 그사이 사라졌다 (다른 탭이 다시 다듬거나 되돌려 지웠다) — 계약대로 GALLERY_CHANGED
  if (!('ok' in r)) return r.code === 'NOT_FOUND' ? NOT_IN_GALLERY : { error: r.error, code: r.code };
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Photo touched up', mediaId: r.mediaId, alsoUsedIn: r.alsoUsedIn };
}

/** 원본으로 되돌리기: 갤러리의 다듬은 사진을 같은 자리에서 최초 원본으로 (표지였으면 표지도). 원본이 이미 갤러리에 있으면 다듬은 것만 빠진다 */
export async function restoreProjectPhoto(id: string, mediaId: string): Promise<PhotoEditState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.', code: 'NOT_FOUND' };
  // 낡은 화면: 다른 탭이 이미 되돌렸거나 바꿨으면 그 사진은 갤러리에 없다
  const [inGallery] = isUuid(mediaId) ? await db.select({ m: projectMedia.mediaId }).from(projectMedia).where(and(eq(projectMedia.projectId, id), eq(projectMedia.mediaId, mediaId))) : [];
  if (!inGallery) return NOT_IN_GALLERY;
  const r = await restoreGalleryPhoto(v.id, id, mediaId);
  if (!('ok' in r)) return { error: r.error, code: r.code };
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Original photo is back', mediaId: r.mediaId };
}

/** 다듬기 전에: 이 사진(다듬은 것이면 최초 원본)이 이 작품 말고 어디에 보이는지 — 빠른 편집이 "그곳의 원본은 그대로"라고 미리 알린다. 내 작품 · 사진이 아니면 null */
export async function photoUses(id: string, mediaId: string): Promise<AlsoUsedIn | null> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p || !isUuid(mediaId)) return null;
  const [m] = await db.execute(sql`select coalesce(source_media_id, id) as root from media where id = ${mediaId} and owner_id = ${v.id}`) as unknown as { root: string }[];
  return m ? alsoUsedIn(v.id, m.root, id) : null;
}

/** 갤러리 순서 바꾸기 (04-05): 지금 갤러리의 사진 전부를 새 순서로. 공개된 프로젝트면 Publish changes 전까지 남에게는 예전 순서 */
export async function reorderProjectPhotos(id: string, mediaIds: string[]): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const now = await db.select({ m: projectMedia.mediaId }).from(projectMedia).where(eq(projectMedia.projectId, id));
  const ids = Array.isArray(mediaIds) ? mediaIds.map(String) : [];
  const have = new Set(now.map((x) => x.m));
  if (ids.length !== have.size || new Set(ids).size !== ids.length || ids.some((x) => !have.has(x))) return { error: 'The gallery changed. Reload and try again.' };
  await db.transaction(async (t) => {
    for (const [i, m] of ids.entries()) await t.update(projectMedia).set({ position: i }).where(and(eq(projectMedia.projectId, id), eq(projectMedia.mediaId, m)));
    await t.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
  });
  revalidatePath(`/studio/projects/${id}`); revalidatePath(`/projects/${id}`);
  return { ok: true, message: 'Order saved' };
}

// ── 링크 · 영상 (06-22): 링크만 남긴다 (사진 · 영상을 복제하지 않는다)
export async function addProjectLink(id: string, raw: string): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (await rateLimited(`link:${v.id}`, ...LIMITS.linkChecksPerUser)) return { error: SLOW_DOWN };
  const c = await checkLink(raw);
  if (!c.ok) return { error: c.error };
  const r = await saveLink(id, c);
  if ('error' in r) return { error: r.error };
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: c.info.embed ? 'Video added' : 'Link added' };
}

export async function removeProjectLink(id: string, linkId: string): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  await db.delete(projectSources).where(and(eq(projectSources.id, linkId), eq(projectSources.projectId, id)));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Link removed' };
}

/**
 * 표지 바꾸기. expectCover (Studio IA v2 · 사진·3D 탭): 누를 때 화면이 본 표지 — 그사이 다른 탭 · 기기가 표지를 바꿨으면 쓰지 않고 COVER_CHANGED.
 * undefined면 보지 않는다(예전 화면 · Litor), null이면 "표지 없음"을 기대한다. 조건을 단 UPDATE 하나라 검사와 쓰기 사이에 끼어들 틈이 없다
 */
export async function setCover(id: string, mediaId: string, expectCover?: string | null): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  // 이 프로젝트 갤러리에 있는 사진만 표지로
  const [inGallery] = isUuid(mediaId) ? await db.select({ m: projectMedia.mediaId }).from(projectMedia).where(and(eq(projectMedia.projectId, id), eq(projectMedia.mediaId, mediaId))) : [];
  if (!inGallery) return { error: 'That photo isn’t in this project.' };
  if (!(await firstStill([mediaId]))) return { error: 'A video can’t be the cover. Choose a photo.' };
  // 이미 그 사진이 표지면 그대로 ok (두 번 누름 — 두 번째의 기대값은 낡았다). uuid가 아닌 기대값은 어떤 표지와도 맞지 않는다
  if (p.coverMediaId === mediaId) return { ok: true, message: 'Cover updated' };
  if (expectCover !== undefined && expectCover !== null && !isUuid(expectCover)) return COVER_CHANGED;
  const seen = expectCover === undefined ? undefined : expectCover === null ? isNull(projects.coverMediaId) : eq(projects.coverMediaId, expectCover);
  const done = await db.update(projects).set({ coverMediaId: mediaId, updatedAt: new Date() }).where(and(eq(projects.id, id), seen)).returning({ id: projects.id });
  revalidatePath(`/studio/projects/${id}`);
  if (!done.length) return COVER_CHANGED;
  return { ok: true, message: 'Cover updated' };
}

/** 설명서 PDF 올리기 — 버전마다 하나 (10-06). form의 revision = 붙일 버전 id (없으면 현재 버전), 이미 있으면 바뀐다 */
export async function uploadInstructions(id: string, form: FormData): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const file = form.get('pdf');
  if (!(file instanceof File) || !file.size) return { error: 'Choose a PDF file.' };
  const rev = form.get('revision');
  const r = await setInstructions(v.id, id, file, typeof rev === 'string' && rev ? rev : null);
  if (!r.ok) return { error: r.error };
  revalidatePath(`/studio/projects/${id}`); revalidatePath(`/projects/${id}`);
  return { ok: true, message: 'Instructions PDF added' };
}

/** 이 버전의 PDF 지우기 (revisionId가 null이면 버전 없는 PDF). 공개된 프로젝트는 Publish changes로 남에게서도 사라진다 */
export async function removeInstructions(id: string, revisionId: string | null = null): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (!(await removePdf(id, revisionId))) return { error: 'There is no PDF for that version.' };
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Instructions PDF removed' };
}

/** 이 버전의 PDF를 내린다 · 다시 낸다 — 바로 적용된다. 내린 PDF는 버전 목록에서도 내려받기에서도 빠진다 */
export async function retireInstructionsPdf(id: string, revisionId: string | null, retired: boolean): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (!(await retirePdf(id, revisionId, !!retired))) return { error: 'There is no PDF for that version.' };
  revalidatePath(`/studio/projects/${id}`); revalidatePath(`/projects/${id}`);
  return { ok: true, message: retired ? 'Instructions PDF retired' : 'Instructions PDF is back' };
}

/**
 * 3D 화면 그대로를 사진으로 저장 (렌더 이미지) — 표지가 없으면 표지로. 모델 · 버전 · 기본 시점은 바꾸지 않는다.
 * view (Studio IA v2 · 사진·3D 탭): 뜬 버전. 이 작품의 버전이면 파생 사진으로 남긴다(media.derivation {kind:'view', revisionId}, 0064) — 아니면(옛 화면 · 남의 버전) 예전처럼 기록 없이
 */
export async function saveSnapshot(id: string, dataUrl: string, asCover: boolean, view?: { revisionId: string }): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const file = dataUrlFile(dataUrl, 'render.png');
  if (!file) return { error: 'Could not read the image.' };
  const [rev] = isUuid(view?.revisionId) ? await db.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.id, view.revisionId), eq(revisions.projectId, id))) : [];
  if (rev) {
    const d = await deriveMedia(v.id, null, file, { kind: 'view', revisionId: rev.id });
    if (!('ok' in d)) return { error: d.error };
    await db.transaction(async (tx) => appendToGallery(p, [await insertPrepared(tx, d.prepared)], asCover, tx)).catch(async (e: unknown) => { await discardPrepared(d.prepared); throw e; });
  } else {
    const r = await saveImage(v.id, file, 'render');
    if (!r.ok) return { error: r.error };
    await appendToGallery(p, [r.id], asCover);
  }
  revalidatePath(`/projects/${id}`); revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: asCover ? 'Saved as the cover' : 'Saved to photos' };
}

// ── 모델 버전
/** 기본 시점 (05-06): 이 버전을 처음 열면 보이는 카메라. null이면 지운다 (모델 크기로 정한 시점) */
export async function setDefaultView(revisionId: string, camera: unknown): Promise<ActionState> {
  const v = await me();
  const [r] = await db.select({ id: revisions.id, projectId: revisions.projectId, status: revisions.status }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId))
    .where(and(eq(revisions.id, String(revisionId)), eq(projects.ownerId, v.id)));
  if (!r || r.status !== 'ready') return { error: 'Version not found.' };
  const cam = camera === null ? null : cleanCamera(camera);
  if (camera !== null && !cam) return { error: 'That view can’t be saved. Reset the view and try again.' };
  await db.update(revisions).set({ camera: cam }).where(eq(revisions.id, r.id));
  revalidatePath(`/projects/${r.projectId}`); revalidatePath(`/studio/projects/${r.projectId}`);
  return { ok: true, message: cam ? 'Default view saved' : 'Default view cleared' };
}

export async function uploadModel(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const file = form.get('model');
  if (!(file instanceof File) || !file.size) return { error: 'Choose a model file.' };
  if (!MODEL_EXT.test(file.name)) return { error: 'Use a Studio (.io), LDraw (.ldr, .mpd) or Litor (.litor) file.' };
  if (file.size > MAX_MODEL) return { error: 'Model files can be up to 64 MB.' };
  const rude = contentError(str(form, 'label', 120)); // 버전 이름
  if (rude) return { error: rude };
  const blocked = await uploadBlocked(v.id);
  if (blocked) return { error: blocked };
  // 작업실: 게시 중 작품에는 변환이 끝나도 바로 공개하지 않는다 (sync 없이는 첫 모델이 바로 현재 버전이 된다). "현재 버전으로"는 초안에
  const staged = creatorSpaceOn() && p.status === 'published';
  const wanted = form.get('makeCurrent') === 'on';
  const rv = await createRevision(id, { bytes: Buffer.from(await file.arrayBuffer()), fileName: file.name, label: str(form, 'label', 120), source: 'web_upload', progress: { stage: 'parse', pct: 0, at: new Date().toISOString() }, job: staged ? { makeCurrent: false, sync: true } : { makeCurrent: wanted } });
  if (rv.kind !== 'created') return { error: 'Could not add the version.' };
  if (staged && wanted) await stageRevision(v.id, id, rv.id);
  const number = rv.number;
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: `Uploaded v${number}. Converting…` };
}

/** 올리는 중인 버전 취소 — 아직 변환이 안 끝났을 때만. 리비전 · 원본 · 대기 중인 작업을 지운다 */
export async function cancelUpload(revisionId: string): Promise<ActionState> {
  const v = await me();
  const [rv] = await db.select({ r: revisions, owner: projects.ownerId }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId)).where(eq(revisions.id, revisionId));
  if (!rv || rv.owner !== v.id) return { error: 'Version not found.' };
  const done = { error: 'This version is already converted.' };
  if (rv.r.status === 'ready') return done;
  // 확인한 뒤 워커가 변환을 끝냈으면 지우지 않는다
  const [gone] = await db.delete(revisions).where(and(eq(revisions.id, revisionId), ne(revisions.status, 'ready'))).returning({ id: revisions.id });
  if (!gone) return done;
  await db.delete(jobs).where(and(eq(jobs.kind, 'convert_revision'), sql`${jobs.payload}->>'revisionId' = ${revisionId}`, inArray(jobs.status, ['queued', 'failed'])));
  await removeOwnSource(rv.r.projectId, rv.r.sourceFileKey);
  if (creatorSpaceOn()) await dropDraftRevision(rv.r.projectId, revisionId);
  revalidatePath(`/studio/projects/${rv.r.projectId}`);
  return { ok: true, message: `Cancelled v${rv.r.number}` };
}

/** 실패한 버전만 다시 변환한다. 대기 수 · 횟수 제한은 업로드와 같다 */
export async function retryRevision(revisionId: string): Promise<ActionState> {
  const v = await me();
  const [rv] = await db.select({ r: revisions, owner: projects.ownerId, status: projects.status }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId)).where(eq(revisions.id, revisionId));
  if (!rv || rv.owner !== v.id) return { error: 'Version not found.' };
  const going = { ok: true, message: 'Converting again…' };
  if (rv.r.status === 'ready') return { error: 'This version is already converted.' };
  if (rv.r.status !== 'failed') return going; // 이미 기다리거나 도는 중 (두 번 눌러도 작업은 하나)
  const blocked = await uploadBlocked(v.id);
  if (blocked) return { error: blocked };
  // 처음 올릴 때 정한 것(현재 버전으로 · Sync)을 그대로 쓴다. 그 작업이 없으면 게시 중 작품은 바꾸지 않는다
  const [last] = await db.select({ payload: jobs.payload }).from(jobs).where(and(eq(jobs.kind, 'convert_revision'), sql`${jobs.payload}->>'revisionId' = ${revisionId}`)).orderBy(desc(jobs.createdAt)).limit(1);
  const first = last?.payload as { makeCurrent?: boolean; sync?: boolean } | undefined;
  const staged = creatorSpaceOn() && rv.status === 'published';
  const makeCurrent = !staged && (first ? first.makeCurrent === true : rv.status !== 'published');
  await db.transaction(async (tx) => {
    const [again] = await tx.update(revisions).set({ status: 'uploaded', failure: null, progress: { stage: 'parse', pct: 0, at: new Date().toISOString() } })
      .where(and(eq(revisions.id, revisionId), eq(revisions.status, 'failed'))).returning({ id: revisions.id });
    if (again) await enqueue(tx, 'convert_revision', { revisionId, makeCurrent, sync: staged || first?.sync });
  });
  if (staged && first?.makeCurrent) await stageRevision(v.id, rv.r.projectId, revisionId);
  revalidatePath(`/studio/projects/${rv.r.projectId}`);
  return going;
}

export async function makeCurrent(revisionId: string): Promise<ActionState> {
  const v = await me();
  const [rv] = await db.select({ r: revisions, owner: projects.ownerId, status: projects.status }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId)).where(eq(revisions.id, revisionId));
  if (!rv || rv.owner !== v.id) return { error: 'Version not found.' };
  if (rv.r.status !== 'ready') return { error: 'Only converted versions can be made current.' };
  if (creatorSpaceOn() && rv.status === 'published') {
    await stageRevision(v.id, rv.r.projectId, revisionId);
    revalidatePath(`/studio/projects/${rv.r.projectId}`);
    return { ok: true, message: 'Saved. The 3D model changes when you publish your changes.' };
  }
  const r = await setCurrentRevision(db, rv.r.projectId, revisionId);
  await audit(v.id, 'revision.publish', 'project', rv.r.projectId, { version: rv.r.number, via: 'studio' });
  revalidatePath(`/studio/projects/${rv.r.projectId}`); revalidatePath(`/projects/${rv.r.projectId}`);
  return { ok: true, message: `v${rv.r.number} is now current.${r.review ? ` ${r.review} pinned comment${r.review === 1 ? '' : 's'} need${r.review === 1 ? 's' : ''} a check.` : ''}` };
}

// ── 게시물
/** 공개 · 팔로워 게시물에 붙인 버전은 남에게 보이게 된다 — 공개된 적이 있다고 적는다 */
async function markShared(revisionId: string | null, visibility: string) {
  if (revisionId && (visibility === 'public' || visibility === 'followers')) await db.update(revisions).set({ publishedAt: sql`coalesce(${revisions.publishedAt}, now())` }).where(eq(revisions.id, revisionId));
}

export async function savePost(postId: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  const v = await me();
  const body = str(form, 'body', 5000);
  const kind = (['progress', 'showcase', 'general'].includes(String(form.get('kind'))) ? form.get('kind') : 'general') as 'progress' | 'showcase' | 'general';
  const visibility = (['public', 'followers', 'private', 'draft'].includes(String(form.get('visibility'))) ? form.get('visibility') : 'public') as 'public' | 'followers' | 'private' | 'draft';
  const projectId = str(form, 'projectId') || null;
  let revisionId: string | null = null;
  if (projectId) {
    const p = await ownProject(v, projectId);
    if (!p) return { error: 'You can only link your own projects.' };
    const want = str(form, 'revisionId');
    if (want) {
      const [rv] = await db.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.id, want), eq(revisions.projectId, projectId), eq(revisions.status, 'ready')));
      if (!rv) return { error: 'That model version isn’t ready.' };
      revisionId = rv.id;
    } else revisionId = form.get('with3d') === 'on' ? p.currentRevisionId : null;
  }
  const files = form.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);
  const keep = form.getAll('keep').map(String);
  if (!body && !files.length && !keep.length && !revisionId) return { error: 'Write something, or add a photo or a 3D model.' };
  // 부적절한 말: 새 글 · 고친 글 · 가져온 초안을 공개할 때는 본문을 본다 (고치지 않은 예전 글은 그대로)
  const before = postId ? (await db.select({ body: posts.body, visibility: posts.visibility }).from(posts).where(and(eq(posts.id, postId), eq(posts.authorId, v.id))))[0] : undefined;
  const rude = before && before.body === body && !(before.visibility === 'draft' && visibility !== 'draft') ? null : contentError(body);
  if (rude) return { error: rude };
  // 파일이 함께 오는 저장만 업로드 횟수를 센다 (글만 고치는 것은 그대로)
  if ((files.length || (revisionId && str(form, 'poster', 1))) && await rateLimited(`photos:${v.id}`, ...ABUSE_LIMITS.photoUploadsPerUser)) return { error: SLOW_DOWN };
  // 3D 프리셋: 기본 시점 · 포스터 · 배경 · 3D 댓글 · 부품 정보
  let preset: ThreeDPreset | null = null;
  if (revisionId) {
    let camera: ThreeDPreset['camera'];
    try { camera = cleanCamera(JSON.parse(str(form, 'camera') || 'null')) ?? undefined; } catch { /* 없음 */ }
    let posterMediaId = str(form, 'posterMediaId') || undefined;
    const posterData = str(form, 'poster', 20_000_000);
    if (posterData) { const f = dataUrlFile(posterData, 'poster.png'); const r = f ? await saveImage(v.id, f, 'render') : null; if (r?.ok) posterMediaId = r.id; }
    const bg = str(form, 'background');
    preset = { camera, posterMediaId, background: bg === 'studio_dark' || bg === 'transparent' ? bg : 'studio_light', allowAnnotations: form.get('allowAnnotations') !== 'off', showPartInfo: form.get('showPartInfo') !== 'off' };
  }
  let id = postId;
  if (id) {
    const [p] = await db.select().from(posts).where(and(eq(posts.id, id), eq(posts.authorId, v.id)));
    if (!p) return { error: 'Post not found.' };
    await db.update(posts).set({ body, kind, visibility, projectId, revisionId, preset, editedAt: p.visibility === 'draft' ? null : new Date() }).where(eq(posts.id, id));
    await markShared(revisionId, visibility);
    const existing = await db.select().from(postMedia).where(eq(postMedia.postId, id));
    const drop = existing.filter((m) => !keep.includes(m.mediaId)).map((m) => m.mediaId);
    if (drop.length) await db.delete(postMedia).where(and(eq(postMedia.postId, id), inArray(postMedia.mediaId, drop)));
  } else {
    const [p] = await db.insert(posts).values({ authorId: v.id, body, kind, visibility, projectId, revisionId, preset }).returning({ id: posts.id });
    await markShared(revisionId, visibility);
    id = p!.id;
  }
  // 순서: order = ['keep:<mediaId>' | 'new:<i>', …] (끌어서 바꾼 순서). 없으면 남긴 것 → 새 것
  const order = form.getAll('order').map(String);
  const saved = new Map<number, string>(); const errors: string[] = [];
  for (const [i, f] of files.entries()) {
    const r = await saveMedia(v.id, f, Number(form.get(`duration:${i}`)) || null);
    if (!r.ok) { errors.push(r.error); continue; }
    saved.set(i, r.id);
  }
  const seq = order.length ? order.map((o) => (o.startsWith('keep:') ? o.slice(5) : saved.get(Number(o.slice(4))))).filter((x): x is string => !!x)
    : [...keep, ...saved.values()];
  const existing = new Set((await db.select({ m: postMedia.mediaId }).from(postMedia).where(eq(postMedia.postId, id))).map((r) => r.m));
  // 새로 붙이는 media는 내 것만 (keep은 화면이 보낸 값 — 남의 media id를 붙이지 못하게). 이미 붙어 있던 것은 그대로
  const adding = seq.filter((m) => !existing.has(m));
  const mine = new Set(adding.length ? (await db.select({ id: media.id }).from(media).where(and(inArray(media.id, adding), eq(media.ownerId, v.id)))).map((r) => r.id) : []);
  let pos = 0;
  for (const mediaId of seq) {
    if (existing.has(mediaId)) await db.update(postMedia).set({ position: pos++ }).where(and(eq(postMedia.postId, id), eq(postMedia.mediaId, mediaId)));
    else if (mine.has(mediaId)) await db.insert(postMedia).values({ postId: id, mediaId, position: pos++ });
  }
  revalidatePath('/explore'); revalidatePath(`/posts/${id}`); revalidatePath('/studio/posts');
  if (errors.length) return { error: errors.join(' ') };
  // 글을 쓰고 나면 그 글 화면으로 가지 않고 목록에 남아 토스트로 알린다 (새 글 · 고친 글 · 초안을 따로)
  redirect(`/studio/posts?saved=${visibility === 'draft' ? 'draft' : postId ? 'updated' : 'published'}&post=${id}`);
}

export async function deletePost(id: string): Promise<void> {
  const v = await me();
  await db.delete(comments).where(and(eq(comments.targetKind, 'post'), eq(comments.targetId, id), sql`exists (select 1 from posts where id = ${id} and author_id = ${v.id})`));
  await db.delete(posts).where(and(eq(posts.id, id), eq(posts.authorId, v.id)));
  revalidatePath('/explore');
  redirect('/studio/posts?deleted=1');
}

export async function latestRevisions(projectId: string) {
  const v = await me(); const p = await ownProject(v, projectId);
  if (!p) return [];
  return db.select({ id: revisions.id, status: revisions.status }).from(revisions).where(eq(revisions.projectId, projectId)).orderBy(desc(revisions.number));
}
