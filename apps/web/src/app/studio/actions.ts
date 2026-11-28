'use server';
import { and, desc, eq, inArray, max, sql } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { comments, DEFAULT_PERMISSIONS, postMedia, posts, projectMedia, projects, revisions, type ProjectPermissions } from '@lefa/db';
import { enqueue, setCurrentRevision } from '@lefa/pipeline';
import { getViewer, type Viewer } from '@/lib/auth';
import { db } from '@/lib/db';
import { dataUrlFile, saveImage } from '@/lib/media';
import { put } from '@/lib/storage';

export type ActionState = { ok?: boolean; error?: string; message?: string } | undefined;
const str = (f: FormData, k: string, n = 10_000) => String(f.get(k) ?? '').trim().slice(0, n);
const MODEL_EXT = /\.(io|ldr|mpd|litor)$/i;
const MAX_MODEL = 64 * 1024 * 1024;

async function me(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect('/login?next=/studio');
  return v;
}
async function ownProject(v: Viewer, id: string) {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, v.id)));
  return p ?? null;
}
const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'project';
const tagsOf = (t: string) => [...new Set(t.split(/[,\s#]+/).map((x) => x.toLowerCase().replace(/[^a-z0-9-]/g, '')).filter(Boolean))].slice(0, 12);

// ── 프로젝트
export async function createProject(_: ActionState, form: FormData): Promise<ActionState> {
  const v = await me();
  const title = str(form, 'title', 120);
  if (!title) return { error: 'Give your project a title.' };
  let slug = slugify(title);
  const taken = await db.select({ s: projects.slug }).from(projects).where(and(eq(projects.ownerId, v.id), sql`${projects.slug} like ${slug + '%'}`));
  if (taken.some((t) => t.s === slug)) slug = `${slug}-${taken.length + 1}`;
  const [p] = await db.insert(projects).values({ ownerId: v.id, slug, title, description: str(form, 'description'), category: str(form, 'category', 40), tags: tagsOf(str(form, 'tags')),
    kind: form.get('kind') === 'buildable' ? 'buildable' : 'showcase', permissions: DEFAULT_PERMISSIONS }).returning({ id: projects.id });
  redirect(`/studio/projects/${p!.id}?created=1`);
}

export async function updateProject(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const title = str(form, 'title', 120);
  if (!title) return { error: 'Give your project a title.' };
  const who = (k: string) => (['everyone', 'followers', 'nobody'].includes(String(form.get(k))) ? String(form.get(k)) : 'everyone') as ProjectPermissions['viewModel'];
  const permissions: ProjectPermissions = {
    viewModel: who('viewModel'), viewParts: who('viewParts'), sourceFile: 'not_shared', allowDownloads: form.get('allowDownloads') === 'on',
    allowComments: form.get('allowComments') === 'on', allow3dComments: form.get('allow3dComments') === 'on', license: str(form, 'license', 80) || 'All rights reserved',
  };
  await db.update(projects).set({ title, description: str(form, 'description'), category: str(form, 'category', 40), tags: tagsOf(str(form, 'tags')),
    kind: form.get('kind') === 'buildable' ? 'buildable' : 'showcase', permissions, updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/projects/${id}`); revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Saved' };
}

export async function setProjectStatus(id: string, status: 'draft' | 'published' | 'private' | 'archived'): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  if (status === 'published' && !p.coverMediaId && !p.currentRevisionId) return { error: 'Add a photo or a 3D model before publishing.' };
  await db.update(projects).set({ status, publishedAt: status === 'published' ? (p.publishedAt ?? new Date()) : p.publishedAt, updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`); revalidatePath('/explore');
  return { ok: true, message: status === 'published' ? 'Published' : status === 'draft' ? 'Moved to drafts' : status === 'private' ? 'Now private' : 'Archived' };
}

export async function deleteProject(id: string): Promise<void> {
  const v = await me(); const p = await ownProject(v, id);
  if (p) {
    await db.delete(comments).where(and(eq(comments.targetKind, 'project'), eq(comments.targetId, id)));
    await db.delete(projects).where(eq(projects.id, id));
  }
  redirect('/studio/projects?deleted=1');
}

export async function addProjectPhotos(id: string, form: FormData): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const files = form.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 20);
  const [{ n }] = await db.select({ n: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, id)) as [{ n: number | null }];
  let pos = (n ?? -1) + 1; const errors: string[] = [];
  for (const f of files) {
    const r = await saveImage(v.id, f);
    if (!r.ok) { errors.push(r.error); continue; }
    await db.insert(projectMedia).values({ projectId: id, mediaId: r.id, position: pos++ });
    if (!p.coverMediaId) { await db.update(projects).set({ coverMediaId: r.id }).where(eq(projects.id, id)); p.coverMediaId = r.id; }
  }
  revalidatePath(`/studio/projects/${id}`);
  return errors.length ? { error: errors.join(' ') } : { ok: true, message: `${files.length} photo${files.length === 1 ? '' : 's'} added` };
}

export async function removeProjectPhoto(id: string, mediaId: string): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  await db.delete(projectMedia).where(and(eq(projectMedia.projectId, id), eq(projectMedia.mediaId, mediaId)));
  if (p.coverMediaId === mediaId) {
    const [next] = await db.select().from(projectMedia).where(eq(projectMedia.projectId, id)).orderBy(projectMedia.position).limit(1);
    await db.update(projects).set({ coverMediaId: next?.mediaId ?? null }).where(eq(projects.id, id));
  }
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true };
}

export async function setCover(id: string, mediaId: string): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  await db.update(projects).set({ coverMediaId: mediaId, updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: 'Cover updated' };
}

/** 3D 화면 그대로를 사진으로 저장 (렌더 이미지) — 표지가 없으면 표지로 */
export async function saveSnapshot(id: string, dataUrl: string, asCover: boolean): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const file = dataUrlFile(dataUrl, 'render.png');
  if (!file) return { error: 'Could not read the image.' };
  const r = await saveImage(v.id, file, 'render');
  if (!r.ok) return { error: r.error };
  const [{ n }] = await db.select({ n: max(projectMedia.position) }).from(projectMedia).where(eq(projectMedia.projectId, id)) as [{ n: number | null }];
  await db.insert(projectMedia).values({ projectId: id, mediaId: r.id, position: (n ?? -1) + 1 });
  if (asCover || !p.coverMediaId) await db.update(projects).set({ coverMediaId: r.id, updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/projects/${id}`); revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: asCover ? 'Saved as the cover' : 'Saved to photos' };
}

// ── 모델 버전
export async function uploadModel(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const v = await me(); const p = await ownProject(v, id);
  if (!p) return { error: 'Project not found.' };
  const file = form.get('model');
  if (!(file instanceof File) || !file.size) return { error: 'Choose a model file.' };
  if (!MODEL_EXT.test(file.name)) return { error: 'Use a Studio (.io), LDraw (.ldr, .mpd) or Litor (.litor) file.' };
  if (file.size > MAX_MODEL) return { error: 'Model files can be up to 64 MB.' };
  const [{ n }] = await db.select({ n: max(revisions.number) }).from(revisions).where(eq(revisions.projectId, id)) as [{ n: number | null }];
  const number = (n ?? 0) + 1;
  const name = file.name.replace(/[^\w.\- ]+/g, '_').slice(-120);
  const key = `sources/${id}/${number}/${name}`;
  await put(key, Buffer.from(await file.arrayBuffer()));
  const [rv] = await db.insert(revisions).values({ projectId: id, number, label: str(form, 'label', 120), source: 'web_upload', sourceFileKey: key, sourceFileName: name }).returning({ id: revisions.id });
  await enqueue(db, 'convert_revision', { revisionId: rv!.id, makeCurrent: form.get('makeCurrent') !== 'off' });
  await db.update(projects).set({ updatedAt: new Date() }).where(eq(projects.id, id));
  revalidatePath(`/studio/projects/${id}`);
  return { ok: true, message: `Uploaded v${number}. Converting…` };
}

export async function retryRevision(revisionId: string): Promise<ActionState> {
  const v = await me();
  const [rv] = await db.select({ r: revisions, owner: projects.ownerId }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId)).where(eq(revisions.id, revisionId));
  if (!rv || rv.owner !== v.id) return { error: 'Version not found.' };
  await db.update(revisions).set({ status: 'uploaded', failure: null }).where(eq(revisions.id, revisionId));
  await enqueue(db, 'convert_revision', { revisionId, makeCurrent: true });
  revalidatePath(`/studio/projects/${rv.r.projectId}`);
  return { ok: true, message: 'Converting again…' };
}

export async function makeCurrent(revisionId: string): Promise<ActionState> {
  const v = await me();
  const [rv] = await db.select({ r: revisions, owner: projects.ownerId }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId)).where(eq(revisions.id, revisionId));
  if (!rv || rv.owner !== v.id) return { error: 'Version not found.' };
  if (rv.r.status !== 'ready') return { error: 'Only converted versions can be made current.' };
  const r = await setCurrentRevision(db, rv.r.projectId, revisionId);
  revalidatePath(`/studio/projects/${rv.r.projectId}`); revalidatePath(`/projects/${rv.r.projectId}`);
  return { ok: true, message: `v${rv.r.number} is now current.${r.review ? ` ${r.review} pinned comment${r.review === 1 ? '' : 's'} need${r.review === 1 ? 's' : ''} a check.` : ''}` };
}

// ── 게시물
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
    revisionId = form.get('with3d') === 'on' ? p.currentRevisionId : null;
  }
  const files = form.getAll('photos').filter((f): f is File => f instanceof File && f.size > 0).slice(0, 10);
  const keep = form.getAll('keep').map(String);
  if (!body && !files.length && !keep.length && !revisionId) return { error: 'Write something, or add a photo or a 3D model.' };
  let id = postId;
  if (id) {
    const [p] = await db.select().from(posts).where(and(eq(posts.id, id), eq(posts.authorId, v.id)));
    if (!p) return { error: 'Post not found.' };
    await db.update(posts).set({ body, kind, visibility, projectId, revisionId, editedAt: p.visibility === 'draft' ? null : new Date() }).where(eq(posts.id, id));
    const existing = await db.select().from(postMedia).where(eq(postMedia.postId, id));
    const drop = existing.filter((m) => !keep.includes(m.mediaId)).map((m) => m.mediaId);
    if (drop.length) await db.delete(postMedia).where(and(eq(postMedia.postId, id), inArray(postMedia.mediaId, drop)));
  } else {
    const [p] = await db.insert(posts).values({ authorId: v.id, body, kind, visibility, projectId, revisionId }).returning({ id: posts.id });
    id = p!.id;
  }
  const [last] = await db.select({ n: max(postMedia.position) }).from(postMedia).where(eq(postMedia.postId, id)) as [{ n: number | null }];
  let pos = (last?.n ?? -1) + 1; const errors: string[] = [];
  for (const f of files) {
    const r = await saveImage(v.id, f);
    if (!r.ok) { errors.push(r.error); continue; }
    await db.insert(postMedia).values({ postId: id, mediaId: r.id, position: pos++ });
  }
  revalidatePath('/explore'); revalidatePath(`/posts/${id}`); revalidatePath('/studio/posts');
  if (errors.length) return { error: errors.join(' ') };
  redirect(visibility === 'draft' ? '/studio/posts?saved=draft' : `/posts/${id}`);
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
