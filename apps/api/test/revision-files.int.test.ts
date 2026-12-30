// 공개 3D 파일 (/api/revisions/:id/*)과 핀의 부품 표시가 방문자에게 필요한 것만 주는지: 부품 목록 숨김 · 원본 파일 정보 · 차단. 주인은 전부 받는다 (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;

/** litor-pack이 쓰는 모양의 작은 model.glb: 노드 · 메시 이름이 부품 번호, 뿌리 노드 이름은 작품 이름 */
function glb(bin: Buffer): Buffer {
  const doc = {
    asset: { version: '2.0', generator: 'litor_pack 0' }, scene: 0, scenes: [{ name: 'My secret base', nodes: [1] }],
    nodes: [{ name: '3001pr0042', mesh: 0, extras: { part: 0, levels: [3, 3, 3], instances: [0] } }, { name: 'My secret base', children: [0] }],
    meshes: [{ name: '3001pr0042', extras: { part: 0, levels: [3, 3, 3] }, primitives: [{ attributes: { POSITION: 0 } }] }],
    materials: [{ name: 'opaque' }], accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }], buffers: [{ byteLength: bin.length }],
  };
  let json = Buffer.from(JSON.stringify(doc));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const u32 = (...n: number[]) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
  return Buffer.concat([u32(0x46546c67, 2, 12 + 8 + json.length + 8 + bin.length, json.length, 0x4e4f534a), json, u32(bin.length, 0x004e4942), bin]);
}
const glbParts = (b: Buffer) => { const n = b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, 20 + n).toString('utf8')), rest: b.subarray(20 + n), total: b.readUInt32LE(8), jsonLength: n }; };

const BIN = Buffer.from(Array.from({ length: 36 }, (_, i) => i + 1));
const MANIFEST = {
  schema_version: '1.0', generator: { name: 'litor_pack', version: '0' },
  model: { name: 'Base', source_hash: 'a'.repeat(64), source_name: 'gift_for_mina_final.io', units: 'mm', up: '+y', bounds: { min: [0, 0, 0], max: [1, 1, 1] } },
  id_source: 'litor', counts: { instances: 2, unique_parts: 1, triangles: 1 },
  capabilities: { view_3d: true, part_selection: false, connections: false, poses: false, shots: false, analysis: false, steps: true },
  files: [{ path: 'model.glb', sha256: 'b'.repeat(64), bytes: 100 }, { path: 'parts.json', sha256: 'c'.repeat(64), bytes: 100 }],
  unmatched: { undrawn: ['2'], skipped: [{ designation: 'x9999.dat', count: 3 }] },
};
const PARTS = {
  parts: [{ designation: '3001pr0042', name: 'Brick 2 x 4 with Print', category: 'Brick', weight_g: 2.3 }],
  colors: [{ code: 4, name: 'Red', rgb: '#ff0000' }],
  instances: [{ id: '1', part: 0, color: 4, step: 1, submodel: 0, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, { id: '2', part: 0, color: 4, step: 2, submodel: 1, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 8, 0, 0, 1] }],
  steps: [{ id: 0, index: 1 }, { id: 1, index: 2 }],
  submodels: [{ id: 0, name: 'Mina’s birthday room.ldr' }, { id: 1, name: 'secret door (do not tell)' }],
};
const DIFF = { added: ['2'], removed: [], moved: [], recolored: [], replaced: [], parent_hash: 'd'.repeat(64) };

describe.skipIf(!url)('public 3D package files', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let storage: typeof import('../src/lib/storage'); let access: typeof import('../src/lib/queries/revisions'); let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who = {} as Record<'owner' | 'visitor' | 'blocked' | 'blocker', Who>;
  let open = ''; let hidden = '';
  const projectOf: Record<string, string> = {}; // 버전 id → 작품 id
  const model = glb(BIN);

  const get = (revision: string, file: string, as: Who | null, headers: Record<string, string> = {}) =>
    app.request(`http://lefa.local/api/revisions/${revision}/${file}`, { headers: { ...headers, ...(as ? { cookie: `lefa_session=${as.cookie}` } : {}) } });
  const json = async (revision: string, file: string, as: Who | null) => (await get(revision, file, as)).json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const bytes = async (revision: string, file: string, as: Who | null) => { const r = await get(revision, file, as); return { r, body: Buffer.from(await r.arrayBuffer()) }; };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-revfiles-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    storage = await import('../src/lib/storage'); access = await import('../src/lib/queries/revisions'); wire = await import('../src/wire');
    for (const name of ['owner', 'visitor', 'blocked', 'blocker'] as const) {
      const [u] = await db.insert(t.users).values({ email: `rf-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `rf${name}${stamp}`.slice(0, 24) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    await db.insert(t.blocks).values([{ blockerId: who.owner.id, blockedId: who.blocked.id }, { blockerId: who.blocker.id, blockedId: who.owner.id }]);
    const work = async (slug: string, viewParts: 'everyone' | 'nobody') => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: slug, slug: `${slug}-${stamp}`, status: 'published', publishedAt: new Date(), permissions: { ...t.DEFAULT_PERMISSIONS, viewParts } }).returning();
      const key = `packages/${p!.id}/v1`;
      await storage.put(`${key}/manifest.json`, Buffer.from(JSON.stringify(MANIFEST)));
      await storage.put(`${key}/parts.json`, Buffer.from(JSON.stringify(PARTS)));
      await storage.put(`${key}/revision.json`, Buffer.from(JSON.stringify(DIFF)));
      await storage.put(`${key}/model.glb`, model);
      const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'x.io', status: 'ready', publishedAt: new Date(), packageKey: key }).returning();
      await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, p!.id));
      projectOf[rv!.id] = p!.id;
      return rv!.id;
    };
    open = await work('open', 'everyone'); hidden = await work('hidden', 'nobody');
  });

  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, q: Record<string, string> = {}) => {
    const r = await app.request(`http://lefa.local/api/load/${name}?${new URLSearchParams({ ...q, __p: JSON.stringify(params), __path: path })}`, { headers: as ? { cookie: `lefa_session=${as.cookie}` } : {} });
    const env = wire.decode<{ data?: unknown }>(await r.text());
    expect(env.data, `${name} did not load`).toBeTruthy();
    return JSON.stringify(env.data);
  };
  /** 방문자가 작품과 게시물에 부품 핀을 달고, 주인이 답한 상태. 돌려주는 것: 그 게시물 id */
  const pinned = async (revision: string) => {
    const projectId = projectOf[revision]!;
    const [post] = await db.insert(t.posts).values({ authorId: who.owner.id, kind: 'progress', body: 'pinned post', visibility: 'public', projectId, revisionId: revision }).returning();
    const [c] = await db.insert(t.comments).values({ authorId: who.visitor.id, targetKind: 'project', targetId: projectId, body: 'is this glued?' }).returning();
    await db.insert(t.annotations).values({ commentId: c!.id, revisionId: revision, number: 1, anchorKind: 'part', partId: 1n, localPoint: [0, 0, 0], camera: { position: [1, 1, 1], target: [0, 0, 0], fov: 40 } });
    const note = { targetKind: 'project' as const, targetId: projectId, data: { commentId: c!.id, pin: 1 } };
    await db.insert(t.notifications).values([{ ...note, userId: who.visitor.id, actorId: who.owner.id, kind: 'resolved' }, { ...note, userId: who.owner.id, actorId: who.visitor.id, kind: 'annotation' }]);
    return post!.id;
  };
  const names = (s: string) => [PARTS.parts[0]!.name, PARTS.parts[0]!.designation].filter((x) => s.includes(x));

  it('does not put part names on pinned comments or notifications when the parts list is hidden', async () => {
    const posts = { open: await pinned(open), hidden: await pinned(hidden) };
    const screens = (revision: string, post: string, as: Who | null) => Promise.all([
      load('project', `/projects/${projectOf[revision]}`, { id: projectOf[revision]! }, as, { tab: '3d' }),
      load('post', `/posts/${post}`, { id: post }, as, { mode: '3d' }),
    ]);
    for (const as of [who.visitor, null]) {
      for (const screen of await screens(hidden, posts.hidden, as)) { expect(screen).toContain('is this glued?'); expect(names(screen)).toEqual([]); }
      for (const screen of await screens(open, posts.open, as)) expect(names(screen)).toContain(PARTS.parts[0]!.name);
    }
    for (const screen of await screens(hidden, posts.hidden, who.owner)) expect(names(screen)).toContain(PARTS.parts[0]!.name);
    // 알림: 같은 사람이 두 작품에서 받은 것 — 숨긴 쪽에는 부품 표시가 없다
    const parts = async (as: Who) => {
      const data = JSON.parse(await load('notifications', '/notifications', {}, as)) as { items: { href: string; part: string | null }[] };
      return Object.fromEntries(data.items.map((n) => [n.href.includes(projectOf[hidden]!) ? 'hidden' : 'open', n.part]));
    };
    expect(await parts(who.visitor)).toEqual({ hidden: null, open: 'Brick 2 x 4 with Print · Red' });
    expect(await parts(who.owner)).toEqual({ hidden: 'Brick 2 x 4 with Print · Red', open: 'Brick 2 x 4 with Print · Red' });
  });

  it('gives the owner every file exactly as converted', async () => {
    for (const revision of [open, hidden]) {
      expect(await json(revision, 'manifest.json', who.owner)).toEqual(MANIFEST);
      expect(await json(revision, 'parts.json', who.owner)).toEqual(PARTS);
      expect(await json(revision, 'revision.json', who.owner)).toEqual(DIFF);
      expect((await bytes(revision, 'model.glb', who.owner)).body.equals(model)).toBe(true);
    }
  });

  it('does not send the submodel names the maker typed when the parts list is hidden', async () => {
    const parts = await json(hidden, 'parts.json', who.visitor);
    expect(parts.submodels).toEqual([{ id: 0, name: '' }, { id: 1, name: '' }]);
    expect(parts.parts).toEqual([{ designation: '', name: 'Hidden part', category: '' }]);
    // 단계 · 서브모델 묶음은 그대로라 3D 보기는 돌아간다
    expect(parts.steps).toEqual(PARTS.steps);
    expect(parts.instances).toEqual(PARTS.instances);
    expect((await json(open, 'parts.json', who.visitor)).submodels).toEqual(PARTS.submodels);
  });

  it('does not send the source file name, its hash or unmatched part numbers to visitors', async () => {
    for (const revision of [open, hidden]) {
      for (const as of [who.visitor, null]) {
        const m = await json(revision, 'manifest.json', as);
        expect(m.model).toEqual({ ...MANIFEST.model, name: '', source_name: '', source_hash: '' }); // 이름은 옛 작품 제목일 수 있다
        expect(m.unmatched).toEqual({ undrawn: ['2'], skipped: [{ designation: '', count: 3 }] });
        expect({ ...m, model: MANIFEST.model, unmatched: MANIFEST.unmatched }).toEqual(MANIFEST);
        expect(await json(revision, 'revision.json', as)).toEqual({ ...DIFF, parent_hash: 'hidden' }); // 비어 있지 않아야 '이 버전에서 바뀐 점' 단추가 남는다
      }
    }
  });

  it('removes node and mesh names from model.glb when the parts list is hidden, keeping the geometry', async () => {
    const { r, body } = await bytes(hidden, 'model.glb', who.visitor);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('model/gltf-binary');
    expect(Number(r.headers.get('content-length'))).toBe(body.length);
    expect(body.toString('latin1')).not.toContain('3001pr0042');
    expect(body.toString('utf8')).not.toContain('My secret base');
    const out = glbParts(body); const src = glbParts(model);
    expect(out.total).toBe(body.length);
    expect(out.jsonLength % 4).toBe(0);
    expect(out.rest.equals(src.rest)).toBe(true);
    for (const x of [...src.json.scenes, ...src.json.nodes, ...src.json.meshes]) delete x.name;
    expect(out.json).toEqual(src.json);
  });

  it('removes only the root node and scene names (the old title) when the parts list is shown', async () => {
    for (const as of [who.visitor, null]) {
      const { r, body } = await bytes(open, 'model.glb', as);
      expect(Number(r.headers.get('content-length'))).toBe(body.length);
      expect(body.toString('utf8')).not.toContain('My secret base');
      const out = glbParts(body); const src = glbParts(model);
      expect(out.total).toBe(body.length);
      expect(out.rest.equals(src.rest)).toBe(true);
      delete src.json.scenes[0].name; delete src.json.nodes[1].name;
      expect(out.json).toEqual(src.json);
    }
  });

  it('does not send the access the maker had before turning 3D off to visitors', async () => {
    const post = await pinned(open);
    const projectId = projectOf[open]!;
    await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewModelBefore: 'followers' } }).where(o.eq(t.projects.id, projectId));
    try {
      for (const as of [who.visitor, null]) {
        expect(await load('project', `/projects/${projectId}`, { id: projectId }, as, { tab: '3d' })).not.toContain('viewModelBefore');
        expect(await load('post', `/posts/${post}`, { id: post }, as, { mode: '3d' })).not.toContain('viewModelBefore');
      }
    } finally { await db.update(t.projects).set({ permissions: t.DEFAULT_PERMISSIONS }).where(o.eq(t.projects.id, projectId)); }
  });

  it('gives a redacted copy its own cache tag', async () => {
    for (const [revision, file] of [[hidden, 'model.glb'], [hidden, 'parts.json'], [open, 'manifest.json'], [open, 'revision.json'], [open, 'model.glb']] as const) {
      const mine = (await get(revision, file, who.owner)).headers.get('etag')!;
      const theirs = await get(revision, file, who.visitor);
      const tag = theirs.headers.get('etag')!;
      expect(tag).not.toBe(mine);
      expect((await get(revision, file, who.visitor, { 'if-none-match': tag })).status).toBe(304);
      expect((await get(revision, file, who.visitor, { 'if-none-match': mine })).status).toBe(200);
    }
  });

  it('does not give the files to someone blocked in either direction', async () => {
    for (const as of [who.blocked, who.blocker]) {
      expect((await access.revisionAccess(as.id, open))).toMatchObject({ canView: false, canParts: false, canComment3d: false });
      for (const file of ['manifest.json', 'parts.json', 'model.glb']) expect((await get(open, file, as)).status).toBe(403);
    }
    expect((await get(open, 'model.glb', who.visitor)).status).toBe(200);
    expect((await get(open, 'model.glb', who.owner)).status).toBe(200);
  });
});
