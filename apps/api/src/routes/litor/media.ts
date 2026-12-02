import { checkImage, MAX_IMAGE_BYTES, storeImage, type CheckedImage } from '@api/lib/media';
import { appendToGallery, galleryFull, galleryRoom, insertDraftPost, setInstructions } from '@api/lib/project-media';
import { db } from '@api/lib/db';
import { mediaUrl } from '@api/lib/storage';
import { revisions } from '@lefa/db';
import { and, eq } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { authed, json, problem } from './auth';
import { ownedProject } from './owned';

type Ctx = { params: Promise<{ id: string }> };
const MAX_FILES = 12;
const TO = ['gallery', 'cover', 'post_draft'] as const;

/**
 * POST /api/litor/v1/projects/:id/media — Litor 렌더 · 사진을 프로젝트로. multipart: files (1–12장), to
 * gallery: 갤러리 끝에 (표지가 없으면 첫 장이 표지) · cover: 첫 장을 표지로, 모두 갤러리에도 · post_draft: 이 사진들로 초안 게시물
 * 모든 파일을 먼저 확인하고, 하나라도 안 되면 아무것도 저장하지 않는다
 */
export async function POST(req: Request, { params }: Ctx) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const p = await ownedProject(user, id);
  if (!p) return problem(404, 'Project not found.');
  const form = await req.formData().catch(() => null);
  const to = String(form?.get('to') ?? '') as (typeof TO)[number];
  if (!TO.includes(to)) return problem(400, 'Set "to" to gallery, cover or post_draft.');
  const files = (form?.getAll('files') ?? []).filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return problem(400, 'Send the images as multipart fields named "files".');
  if (files.length > MAX_FILES) return problem(400, `Send up to ${MAX_FILES} images at a time.`);
  if (to !== 'post_draft') { const full = galleryFull(await galleryRoom(id), files.length); if (full) return problem(409, full, 'gallery_full'); }
  const checked: CheckedImage[] = [];
  for (const f of files) {
    const c = await checkImage(f);
    if (!c.ok) return problem(f.size > MAX_IMAGE_BYTES ? 413 : 400, c.error);
    checked.push(c.image);
  }
  const saved = [];
  for (const img of checked) saved.push(await storeImage(user, img));
  const ids = saved.map((s) => s.id);
  const media = saved.map((s) => ({ id: s.id, url: mediaUrl(s.key) }));
  if (to === 'post_draft') {
    const postId = await insertDraftPost(user, { kind: 'progress', body: '', projectId: id }, ids);
    revalidatePath('/studio/posts');
    return json({ media, post: { id: postId, url: `/studio/posts/${postId}` } }, 201);
  }
  await appendToGallery(p, ids, to === 'cover');
  revalidatePath(`/projects/${id}`); revalidatePath(`/studio/projects/${id}`);
  return json({ media }, 201);
}

/** PUT /api/litor/v1/projects/:id/instructions — 설명서 PDF (multipart: file). 전에 올린 것을 바꾼다. Studio와 같은 확인 · 한도 */
export async function PUT(req: Request, { params }: Ctx) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  if (!(await ownedProject(user, id))) return problem(404, 'Project not found.');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || !file.size) return problem(400, 'Send the PDF as a multipart field named "file".');
  // 어느 버전의 설명서인지 (10-06): form의 revision = 버전 번호, 없으면 현재 버전
  const rev = Number(form?.get('revision')) || null;
  let revisionId: string | null = null;
  if (rev) {
    const [rv] = await db.select({ id: revisions.id }).from(revisions).where(and(eq(revisions.projectId, id), eq(revisions.number, rev)));
    if (!rv) return problem(404, `Version ${rev} isn’t in this project.`);
    revisionId = rv.id;
  }
  const r = await setInstructions(user, id, file, revisionId);
  if (!r.ok) return problem(/larger than/.test(r.error) ? 413 : 400, r.error);
  revalidatePath(`/projects/${id}`); revalidatePath(`/studio/projects/${id}`);
  return json({ instructions: { id: r.id, url: mediaUrl(r.key), bytes: file.size } });
}
