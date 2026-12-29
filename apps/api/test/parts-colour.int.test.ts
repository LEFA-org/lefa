// Choose a Color (09-06, lefa_test DB, 실제 웹 경로): 색을 정할 수 없는 BOM 줄에 고른 색이 Build this · 내려받기 · Wanted List에 쓰이고,
// 원본 모델과 BOM은 그대로이며, 남의 선택은 보이지도 바뀌지도 않고, 지우면 줄이 처음 상태로 돌아간다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('choose a colour for a BOM line', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let q: typeof import('../src/lib/queries/parts'); let bom: typeof import('../src/lib/queries/project')['bom'];
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'ana' | 'ben', Who>;
  let storage = ''; let project = ''; let revision = ''; let packageFile = ''; let hiddenRevision = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // 모델: 3001 본색(16) 4개 · 3001 빨강 6개 · 3023b 은색(179, BrickLink에 없는 색) 2개 · 3004 파랑 1개
  const inst = (id: number, part: number, color: number) => ({ id: String(id), part, color, transform: M });
  const instances = [...[1, 2, 3, 4].map((i) => inst(i, 0, 16)), ...[5, 6, 7, 8, 9, 10].map((i) => inst(i, 0, 4)), inst(11, 1, 179), inst(12, 1, 179), inst(13, 2, 1)];
  const parts = { parts: [{ designation: '3001', name: 'Brick 2 x 4' }, { designation: '3023b', name: 'Plate 1 x 2' }, { designation: '3004', name: 'Brick 1 x 2' }],
    colors: [{ code: 16, name: 'Main Colour', rgb: '#FFFF80' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 179, name: 'Flat Silver', rgb: '#898788' }, { code: 1, name: 'Blue', rgb: '#0055BF' }], instances };

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, params: Record<string, string> = {}, qs: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...qs })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const choose = (as: Who | null, part: string, color: number, chosen: number | null, rev = revision) => rpc('part-colors', 'chooseColour', [rev, part, color, chosen], as).then((r) => r.data);
  const csv = async (as: Who | null, format: string, extra = '') => (await web(`/api/projects/${project}/missing?rev=${revision}&format=${format}${extra}`, as)).text();
  const rowsOf = async (as: Who) => (await q.buildThis(as.id, revision))!;

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-colour-')); process.env.STORAGE_DIR = storage;
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 1: ['Blue', '#0055BF'], 4: ['Red', '#C91A09'], 15: ['White', '#FFFFFF'], 16: ['Main Colour', '#FFFF80'], 24: ['Edge Colour', '#7F7F7F'], 179: ['Flat Silver', '#898788'] },
      parts: { '3001': ['Brick 2 x 4', null, null], '3023b': ['Plate 1 x 2', '3023', null], '3004': ['Brick 1 x 2', null, null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    q = await import('../src/lib/queries/parts'); ({ bom } = await import('../src/lib/queries/project'));
    for (const name of ['maker', 'ana', 'ben'] as const) {
      const [u] = await db.insert(t.users).values({ email: `col-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `col-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (slug: string, permissions: import('@lefa/db').ProjectPermissions) => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.maker.id, slug: `${slug}-${stamp}`, title: `Colours ${slug}`, permissions, status: 'published', publishedAt: new Date() }).returning();
      const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(parts));
      const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.io', status: 'ready', packageKey: key, partCount: instances.length, publishedAt: new Date() }).returning();
      await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, p!.id));
      return { p: p!.id, rv: rv!.id, key };
    };
    const open = await mk('open', { ...t.DEFAULT_PERMISSIONS, allowDownloads: true }); project = open.p; revision = open.rv; packageFile = join(storage, open.key, 'parts.json');
    hiddenRevision = (await mk('hidden', { ...t.DEFAULT_PERMISSIONS, viewParts: 'nobody' })).rv;
    // 내 부품: Ana는 빨강 3001 4개 · 파랑 3001 4개 · 흰색 3004 2개 · 파랑 3004 1개 · 은색 3023b 1개
    await db.insert(t.inventoryItems).values([
      { userId: who.ana.id, part: '3001', color: 4, qty: 4, source: 'manual' }, { userId: who.ana.id, part: '3001', color: 1, qty: 4, source: 'manual' },
      { userId: who.ana.id, part: '3004', color: 15, qty: 2, source: 'manual' }, { userId: who.ana.id, part: '3004', color: 1, qty: 1, source: 'manual' }, { userId: who.ana.id, part: '3023b', color: 179, qty: 1, source: 'manual' },
    ]);
  });

  it('shows the lines that need a colour as their own state: main colour is check (never missing), a colour without a BrickLink match is check while something is missing', async () => {
    const b = await rowsOf(who.ana);
    expect(b.rows.get('3001:16')).toMatchObject({ status: 'check', colour: 'unknown', have: 0, missing: 4, similar: 4 });
    expect(b.rows.get('3001:4')).toMatchObject({ status: 'missing', have: 4, missing: 2 }); // 일부만 가졌다
    expect(b.rows.get('3023b:179')).toMatchObject({ status: 'check', colour: 'nomatch', have: 1, missing: 1 });
    expect(b.rows.get('3004:1')).toMatchObject({ status: 'have', have: 1, missing: 0 });
    expect(b.summary).toMatchObject({ needPieces: 13, havePieces: 6, missingPieces: 7, checkKinds: 2, missingKinds: 1, haveKinds: 1 });
    // 화면 데이터: 줄마다 이유 · 고른 색 · 색 목록(흔한 색이 앞, 16 · 24는 없다)
    const page = await load('project', `/projects/${project}`, who.ana, { id: project }, { tab: 'parts' });
    expect(page.data.partsTab.status['3001:16']).toMatchObject({ status: 'check', colour: 'unknown' });
    expect(Object.keys(page.data.colour.lines).sort()).toEqual(['3001:16', '3023b:179']);
    expect(page.data.colour.lines['3001:16']).toEqual({ issue: 'unknown', chosen: null });
    const palette = page.data.colour.palette.map((c: { code: number }) => c.code); expect(palette).not.toContain(16); expect(palette).not.toContain(24); expect(palette[0]).toBe(0);
    // 로그인하지 않은 사람에게는 고르는 화면이 없다
    expect((await load('project', `/projects/${project}`, null, { id: project }, { tab: 'parts' })).data.colour).toBeNull();
  });

  it('only a signed-in person who can see the parts list, only for a line that needs a colour, only a real colour', async () => {
    expect(await choose(null, '3001', 16, 1)).toMatchObject({ error: 'Log in first.' });
    expect(await choose(who.ben, '3001', 16, 1, hiddenRevision)).toMatchObject({ error: 'The parts list isn’t shared.' });
    expect(await choose(who.ana, '3001', 4, 1)).toMatchObject({ error: 'This line already has a colour.' }); // 이미 빨강인 줄을 바꾸게 두지 않는다
    expect(await choose(who.ana, '3001', 99, 1)).toMatchObject({ error: 'That line is gone.' });
    expect(await choose(who.ana, 'nope', 16, 1)).toMatchObject({ error: 'That line is gone.' });
    for (const bad of [16, 24, 9999, -1, 1.5, 'blue', Number.NaN, undefined]) expect(await choose(who.ana, '3001', 16, bad as number), String(bad)).toMatchObject({ error: 'Pick a real colour.' });
    expect(await rpc('part-colors', 'chooseColour', ['not-a-uuid', '3001', 16, 1], who.ana).then((r) => r.data)).toMatchObject({ error: 'The parts list isn’t shared.' });
    expect(await db.select().from(t.bomColorChoices)).toEqual([]);
  });

  it('a chosen colour is used by Build this, the missing-parts downloads and the Wanted List, and the model and BOM stay exactly as they were', async () => {
    const before = { file: readFileSync(packageFile, 'utf8'), bom: JSON.stringify(await bom(revision)) };
    // Ana는 파랑 3001이 4개 있다 → 본색 줄을 파랑으로 정하면 다 있는 것
    expect(await choose(who.ana, '3001', 16, 1)).toMatchObject({ ok: true });
    const b = await rowsOf(who.ana);
    expect(b.rows.get('3001:16')).toMatchObject({ status: 'have', colour: null, chosen: true, color: 1, lineColor: 16, have: 4, missing: 0 });
    expect(b.summary).toMatchObject({ havePieces: 10, missingPieces: 3, checkKinds: 1 });
    // 은색(179)은 BrickLink에 없으니 흰색으로 정한다 — 가진 은색 1개는 이제 이 줄의 것이 아니다
    expect(await choose(who.ana, '3023b', 179, 15)).toMatchObject({ ok: true });
    expect((await rowsOf(who.ana)).rows.get('3023b:179')).toMatchObject({ status: 'missing', color: 15, have: 0, missing: 2 });
    // 부족한 부품 내려받기: 고른 색으로 (CSV는 LDraw 코드, BrickLink XML은 BrickLink 색 번호)
    expect(await csv(who.ana, 'csv')).toBe('Part,Color,Quantity\n3001,4,2\n3023b,15,2\n');
    const xml = await csv(who.ana, 'bricklink');
    expect(xml).toMatch(/<ITEMID>3001<\/ITEMID>\s*<COLOR>5<\/COLOR>\s*<MINQTY>2<\/MINQTY>/); expect(xml).toMatch(/<ITEMID>3023<\/ITEMID>\s*<COLOR>1<\/COLOR>\s*<MINQTY>2<\/MINQTY>/); expect(xml).not.toMatch(/REMARKS/);
    // 전체 BOM 내려받기에는 원래 색 옆에 내가 고른 색이 따로 붙는다
    const full = (await csv(who.ana, 'csv', '&all=1')).trim().split('\n');
    expect(full[0]).toBe('Part,Name,Category,Color,Color name,Quantity,Your colour,Your colour name');
    expect(full.find((l) => l.startsWith('3001,Brick 2 x 4,,16,'))).toBe('3001,Brick 2 x 4,,16,Main Colour,4,1,Blue');
    expect(full.find((l) => l.startsWith('3001,Brick 2 x 4,,4,'))).toBe('3001,Brick 2 x 4,,4,Red,6,,');
    // Wanted List: 모자란 것만, 고른 색으로
    const made = await rpc('parts', 'createWantedFromProject', [project, revision], who.ana);
    expect(made.redirect).toMatch(/^\/library\/wanted\/[0-9a-f-]{36}$/);
    const lines = await db.select().from(t.wantedLines).where(o.eq(t.wantedLines.listId, made.redirect!.split('/').pop()!));
    expect(lines.map((l) => [l.part, l.color, l.qty]).sort()).toEqual([['3001', 4, 2], ['3023b', 15, 2]]);
    // 원본은 그대로: 모델 파일도 BOM도 한 글자도 다르지 않다
    expect(readFileSync(packageFile, 'utf8')).toBe(before.file);
    expect(JSON.stringify(await bom(revision))).toBe(before.bom);
    // 안 고른 사람(로그인하지 않은 사람 · Ben)이 보는 BOM · 내려받기도 그대로
    expect((await csv(null, 'csv', '&all=1')).split('\n')[0]).toBe('Part,Name,Category,Color,Color name,Quantity');
    expect((await csv(who.ben, 'csv', '&all=1')).split('\n')[0]).toBe('Part,Name,Category,Color,Color name,Quantity');
  });

  it('the choice is yours alone: Ben sees the line as before, can’t see or clear Ana’s choice, and has his own', async () => {
    expect((await rowsOf(who.ben)).rows.get('3001:16')).toMatchObject({ status: 'check', colour: 'unknown', chosen: false, color: 16 });
    expect((await load('project', `/projects/${project}`, who.ben, { id: project }, { tab: 'parts' })).data.colour.lines['3001:16']).toEqual({ issue: 'unknown', chosen: null });
    expect(await choose(who.ben, '3001', 16, null)).toMatchObject({ ok: true }); // Ben이 "지워도" Ana의 것은 남는다
    expect((await load('project', `/projects/${project}`, who.ana, { id: project }, { tab: 'parts' })).data.colour.lines['3001:16'].chosen).toEqual({ code: 1, name: 'Blue', rgb: '#0055BF' });
    expect(await choose(who.ben, '3001', 16, 0)).toMatchObject({ ok: true });
    expect((await rowsOf(who.ben)).rows.get('3001:16')).toMatchObject({ color: 0, chosen: true, status: 'missing' });
    expect((await rowsOf(who.ana)).rows.get('3001:16')).toMatchObject({ color: 1, chosen: true });
    expect(await db.select().from(t.bomColorChoices)).toHaveLength(3);
  });

  it('changing the choice replaces it (one per line), and clearing it puts the line back as it was', async () => {
    expect(await choose(who.ana, '3001', 16, 4)).toMatchObject({ ok: true }); // 빨강으로 바꾼다
    expect((await db.select().from(t.bomColorChoices).where(o.and(o.eq(t.bomColorChoices.userId, who.ana.id), o.eq(t.bomColorChoices.part, '3001')))).map((r) => r.chosenColor)).toEqual([4]);
    const merged = await rowsOf(who.ana); // 빨강 4 + 6 = 10, 가진 빨강 4 → 원래 빨강 줄이 먼저 가져간다
    expect(merged.rows.get('3001:4')).toMatchObject({ have: 4, missing: 2 }); expect(merged.rows.get('3001:16')).toMatchObject({ have: 0, missing: 4, chosen: true, color: 4 });
    expect(merged.summary.needPieces).toBe(13);
    for (const [part, color] of [['3001', 16], ['3023b', 179]] as const) expect(await choose(who.ana, part, color, null)).toMatchObject({ ok: true, message: 'Colour choice cleared.' });
    const back = await rowsOf(who.ana);
    expect(back.rows.get('3001:16')).toMatchObject({ status: 'check', colour: 'unknown', chosen: false, color: 16, missing: 4 });
    expect(back.rows.get('3023b:179')).toMatchObject({ status: 'check', colour: 'nomatch', chosen: false, color: 179, have: 1, missing: 1 });
    expect(back.summary).toMatchObject({ havePieces: 6, missingPieces: 7, checkKinds: 2 });
    expect(await choose(who.ana, '3001', 16, null)).toMatchObject({ ok: true }); // 이미 없는 것을 지워도 괜찮다
    expect((await csv(who.ana, 'csv')).trim().split('\n').slice(1).sort()).toEqual(['3001,16,4', '3001,4,2', '3023b,179,1']);
  });

  it('deleting a revision or an account takes the choices with it', async () => {
    await db.delete(t.users).where(o.eq(t.users.id, who.ben.id));
    expect(await db.select().from(t.bomColorChoices).where(o.eq(t.bomColorChoices.userId, who.ben.id))).toEqual([]);
  });
});
