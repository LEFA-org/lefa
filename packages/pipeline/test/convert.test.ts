import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { annotations, comments, connect, DEFAULT_PERMISSIONS, notifications, profiles, projects, revisions, users } from '@lefa/db';
import { convertRevision, drain, enqueue, litorPackBin, put, readPackage, setCurrentRevision, storagePath } from '../src';
import { readFile } from 'node:fs/promises';

// 실제 litor-pack과 LDraw 라이브러리, 테스트 DB가 있어야 돈다
const ldraw = process.env.LDRAW_DIR ?? join(homedir(), 'ldraw');
const car = join(ldraw, 'models/car.ldr');
const ready = existsSync(litorPackBin()) && existsSync(car) && !!process.env.DATABASE_URL_TEST;

describe.skipIf(!ready)('convertRevision', () => {
  const { db, client } = connect(process.env.DATABASE_URL_TEST);
  let owner = ''; let projectId = '';

  beforeAll(async () => {
    await client`truncate users, media, projects, posts, comments, notifications, jobs restart identity cascade`;
    const [u] = await db.insert(users).values({ email: 'owner@test.local', passwordHash: 'x' }).returning();
    owner = u!.id;
    await db.insert(profiles).values({ userId: owner, handle: 'owner', displayName: 'Owner' });
    const [p] = await db.insert(projects).values({ ownerId: owner, slug: 'car', title: 'Car', permissions: DEFAULT_PERMISSIONS }).returning();
    projectId = p!.id;
  });
  afterAll(() => client.end());

  async function upload(n: number, bytes: Uint8Array, name = 'car.ldr') {
    const key = `sources/test/${n}/${name}`;
    await put(key, bytes);
    const [r] = await db.insert(revisions).values({ projectId, number: n, source: 'web_upload', sourceFileKey: key, sourceFileName: name }).returning();
    return r!.id;
  }

  it('converts a model, stores the package and makes it current', async () => {
    const id = await upload(1, await readFile(car));
    await enqueue(db, 'convert_revision', { revisionId: id });
    expect(await drain(db)).toBe(1);
    const [r] = await db.select().from(revisions).where(eq(revisions.id, id));
    expect(r!.status).toBe('ready');
    expect(r!.partCount).toBe(61);
    expect(r!.capabilities).toMatchObject({ view3d: true, partSelection: true });
    const pkg = await readPackage(storagePath(r!.packageKey!));
    expect(pkg.parts.instances).toHaveLength(61);
    const [p] = await db.select().from(projects).where(eq(projects.id, projectId));
    expect(p!.currentRevisionId).toBe(id);
  });

  it('records why a conversion failed', async () => {
    const id = await upload(2, new TextEncoder().encode('not a model'), 'bad.ldr');
    const r = await convertRevision(db, id);
    expect(r.ok).toBe(false);
    const [row] = await db.select().from(revisions).where(eq(revisions.id, id));
    expect(row!.status).toBe('failed');
    expect(row!.failure).toMatchObject({ step: 'parse' });
  });

  it('carries 3D comments to a new version, and flags ones whose part is gone', async () => {
    const [first] = await db.select().from(revisions).where(eq(revisions.number, 1));
    // 같은 모델에서 마지막 부품 줄 하나를 뺀다 → 그 부품에 단 주석만 확인이 필요하다
    const text = (await readFile(car, 'utf8')).split('\n');
    let lastPart = text.length - 1;
    while (!text[lastPart]!.startsWith('1 ')) lastPart--;
    const v3 = await upload(3, new TextEncoder().encode(text.filter((_, i) => i !== lastPart).join('\n')));
    const pkg = await readPackage(storagePath(first!.packageKey!));
    const ids = pkg.parts.instances.map((i) => i.id);
    const pin = async (number: number, partId: string) => {
      const [c] = await db.insert(comments).values({ authorId: owner, targetKind: 'project', targetId: projectId, body: `pin ${number}` }).returning();
      await db.insert(annotations).values({ commentId: c!.id, revisionId: first!.id, number, anchorKind: 'part', partId: BigInt(partId), localPoint: [0, 0, 0], camera: { position: [0, 0, 100], target: [0, 0, 0], fov: 40 } });
      return c!.id;
    };
    const kept = await pin(1, ids[0]!);
    const lost = await pin(2, ids[ids.length - 1]!);
    expect((await convertRevision(db, v3)).ok).toBe(true);
    const res = await setCurrentRevision(db, projectId, v3);
    expect(res).toEqual({ carried: 1, review: 1 });
    const [a1] = await db.select().from(annotations).where(eq(annotations.commentId, kept));
    const [a2] = await db.select().from(annotations).where(eq(annotations.commentId, lost));
    expect(a1).toMatchObject({ revisionId: v3, status: 'open', rebase: { reason: 'carried' } });
    expect(a2).toMatchObject({ revisionId: v3, status: 'needs_review', rebase: { reason: 'removed' } });
    expect(await db.select().from(notifications).where(eq(notifications.kind, 'annotation'))).toHaveLength(1);
  });
});
