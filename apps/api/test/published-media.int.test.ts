// 공개된 프로젝트의 사진 · 표지 · 설명서 변경은 Publish changes 전까지 남에게 안 보인다 (08-07, lefa_test DB)
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('unpublished media changes', () => {
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let pm: typeof import('../src/lib/published-media'); let q: typeof import('../src/lib/queries/project'); let gallery: typeof import('../src/lib/project-media');
  let app: typeof import('../src/server')['default']; let token = '';
  let owner = ''; let stranger = ''; let project = '';
  const photo: Record<string, string> = {};
  const seen = async (who: string) => { const p = await q.projectById(who, project); return { cover: p!.cover?.id ?? null, media: p!.media.map((m) => m.id) }; };
  // 설명서 PDF는 버전마다 (10-06): 이 프로젝트에는 모델이 없으니 버전 없는 PDF 하나
  const setPdf = async (mediaId: string | null) => { await db.delete(t.instructionPdfs).where(o.eq(t.instructionPdfs.projectId, project)); if (mediaId) await db.insert(t.instructionPdfs).values({ projectId: project, mediaId }); };
  const livePdfCount = async () => (await (await import('../src/lib/guide/pdfs')).livePdfs(project, stranger)).length;
  const row = async () => (await db.select().from(t.projects).where(o.eq(t.projects.id, project)))[0]!;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-pubmedia-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    pm = await import('../src/lib/published-media'); q = await import('../src/lib/queries/project'); gallery = await import('../src/lib/project-media');
    app = (await import('../src/server')).default;
    const s = Date.now();
    for (const k of ['owner', 'stranger']) {
      const [u] = await db.insert(t.users).values({ email: `pubm-${k}-${s}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: k });
      if (k === 'owner') owner = u!.id; else stranger = u!.id;
    }
    for (const k of ['a', 'b', 'c', 'pdf']) {
      const [m] = await db.insert(t.media).values({ ownerId: owner, kind: k === 'pdf' ? 'document' : 'image', storageKey: `media/${owner}/${randomUUID()}`, mime: 'image/jpeg', bytes: 10 }).returning();
      photo[k] = m!.id;
    }
    const [p] = await db.insert(t.projects).values({ ownerId: owner, title: 'Elephant', slug: `el-${s}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = p!.id;
    await gallery.appendToGallery({ id: project, coverMediaId: null }, [photo.a!]);
    await pm.publishMedia(project); // 처음 공개 (Studio의 Publish와 같다)
    token = await (await import('../src/lib/tokens')).createToken(owner, 'Litor on test');
  });

  it('keeps new photos, a new cover and a new PDF from visitors until they are published', async () => {
    await gallery.appendToGallery(await row(), [photo.b!], true); // 새 사진을 표지로
    await setPdf(photo.pdf!);
    await db.delete(t.projectMedia).where(o.and(o.eq(t.projectMedia.projectId, project), o.eq(t.projectMedia.mediaId, photo.a!)));

    expect(await seen(stranger)).toEqual({ cover: photo.a, media: [photo.a] });
    expect(await livePdfCount()).toBe(0);
    const c = await pm.mediaChanges(project);
    expect(c).toMatchObject({ added: [photo.b], cover: true, instructions: 'new', count: 4 });
    expect(c!.removed.map((m) => m.id)).toEqual([photo.a]);
    const lit = await app.request(`http://lefa.local/api/litor/v1/projects/${project}`, { headers: { authorization: `Bearer ${token}` } });
    expect((await lit.json() as { project: { unpublishedMedia: boolean } }).project.unpublishedMedia).toBe(true);

    await pm.publishMedia(project);
    expect(await seen(stranger)).toEqual({ cover: photo.b, media: [photo.b] });
    expect(await livePdfCount()).toBe(1);
    expect(await pm.mediaChanges(project)).toMatchObject({ count: 0 });
  });

  it('discards unpublished changes back to what visitors see', async () => {
    await gallery.appendToGallery(await row(), [photo.c!], true);
    await (await import('../src/lib/guide/pdfs')).removeInstructions(project, null);
    expect(await pm.mediaChanges(project)).toMatchObject({ added: [photo.c], cover: true, instructions: 'removed', count: 3 });
    await pm.discardMediaChanges(project);
    const r = await row();
    expect(r.coverMediaId).toBe(photo.b);
    expect((await db.select().from(t.instructionPdfs).where(o.eq(t.instructionPdfs.projectId, project))).map((x) => x.mediaId)).toEqual([photo.pdf]);
    expect((await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, project))).map((x) => x.mediaId)).toEqual([photo.b]);
    expect(await pm.mediaChanges(project)).toMatchObject({ count: 0 });
  });

  it('shows the owner their working copy while the project is not published', async () => {
    await db.update(t.projects).set({ status: 'draft' }).where(o.eq(t.projects.id, project));
    await gallery.appendToGallery(await row(), [photo.c!], true);
    expect(await seen(owner)).toEqual({ cover: photo.c, media: [photo.b, photo.c] });
    expect(await pm.mediaChanges(project)).toBeNull();
  });
});
