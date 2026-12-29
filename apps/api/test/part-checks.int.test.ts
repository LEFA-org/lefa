// 부품 확인 (S3 · PT01 ~ PT07, lefa_test DB, 실제 웹 경로): 창작자가 줄마다 BrickLink 번호 · 색을 정하고 되돌리면 기록이 남고,
// 그 선택은 작품에 붙어 새 버전에서도 같은 줄이면 그대로 쓰이며(사라진 줄은 "더 이상 모델에 없음"), 주인만 바꿀 수 있고,
// 방문자는 고친 방법이 아니라 결과(Unconfirmed · 못 찾음 · 창작자가 확인함)만 보고, 내보내기는 확인 안 된 줄에 메모를 단다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('part checks and overrides', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'visitor', Who>;
  let storage = ''; let project = ''; let v1 = ''; let hidden = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const COLORS = [{ code: 4, name: 'Red', rgb: '#C91A09' }, { code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 16, name: 'Main Colour', rgb: '#FFFF80' }, { code: 15, name: 'White', rgb: '#FFFFFF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }];
  /** lines: [부품 번호, 이름, 색, 개수] → parts.json */
  const model = (lines: [string, string, number, number][]) => {
    const parts = lines.map(([designation, name]) => ({ designation, name })); let n = 0;
    return { parts, colors: COLORS, instances: lines.flatMap(([, , color, count], i) => Array.from({ length: count }, () => ({ id: String(++n), part: i, color, transform: M }))) };
  };
  // v1: 맞음(3001 빨강) · 이름이 바뀐 부품(3648 → 3648b) · 색을 모름(3023 본색) · LDraw에 없음(custom-04) · BrickLink 번호 없음(3039p01)
  const V1: [string, string, number, number][] = [['3001', 'Brick 2 x 4', 4, 6], ['3648', 'Technic Gear 24 Tooth', 71, 4], ['3023', 'Plate 1 x 2', 16, 2], ['custom-04', 'Printed Tile 2 x 2 (custom)', 15, 2], ['3039p01', 'Slope 45 2 x 2 printed', 14, 3]];
  // v2: 3023 본색 줄이 사라지고 3004 빨강이 새로
  const V2: [string, string, number, number][] = [['3001', 'Brick 2 x 4', 4, 6], ['3648', 'Technic Gear 24 Tooth', 71, 4], ['custom-04', 'Printed Tile 2 x 2 (custom)', 15, 2], ['3039p01', 'Slope 45 2 x 2 printed', 14, 3], ['3004', 'Brick 1 x 2', 4, 2]];

  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, params: Record<string, string> = {}, qs: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...qs })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null) =>
    (wire.decode<{ data?: any }>(await (await web(`/api/rpc/part-checks/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text())).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const editor = async () => (await load('studio-project', `/studio/projects/${project}`, who.maker, { id: project })).data;
  const line = (d: any, key: string) => d.parts.lines.find((l: any) => l.key === key); // eslint-disable-line @typescript-eslint/no-explicit-any
  const file = async (qs: string, as: Who | null = null) => { const r = await web(`/api/projects/${project}/missing?all=1&${qs}`, as); return { status: r.status, text: await r.text() }; };
  const version = async (number: number, lines: typeof V1) => {
    const key = `packages/${project}/v${number}`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(model(lines)));
    const [rv] = await db.insert(t.revisions).values({ projectId: project, number, source: 'litor', sourceFileKey: 'x', sourceFileName: 'elephant.litor', status: 'ready', packageKey: key, partCount: 1, publishedAt: new Date() }).returning();
    return rv!.id;
  };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-checks-')); process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'none';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '',
      colors: { 0: ['Black', '#000000'], 4: ['Red', '#C91A09'], 14: ['Yellow', '#F2CD37'], 15: ['White', '#FFFFFF'], 16: ['Main Colour', '#FFFF80'], 24: ['Edge Colour', '#7F7F7F'], 71: ['Light Bluish Grey', '#A0A5A9'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3004': ['Brick 1 x 2', '3004', null], '3648': ['~Moved to 3648b', null, '3648b'], '3648a': ['Technic Gear 24 Tooth (old)', '3648a', null], '3648b': ['Technic Gear 24 Tooth', '3648b', null],
        '3023': ['Plate 1 x 2', '3023', null], '3039p01': ['Slope 45 2 x 2 printed', null, null], '3039': ['Slope 45 2 x 2', '3039', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['maker', 'visitor'] as const) {
      const [u] = await db.insert(t.users).values({ email: `chk-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `chk-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.maker.id, slug: `checks-${stamp}`, title: 'Steampunk Elephant', permissions: { ...t.DEFAULT_PERMISSIONS, allowDownloads: true }, status: 'published', publishedAt: new Date() }).returning();
    project = p!.id; v1 = await version(1, V1);
    await db.update(t.projects).set({ currentRevisionId: v1 }).where(o.eq(t.projects.id, project));
    const [h] = await db.insert(t.projects).values({ ownerId: who.maker.id, slug: `checks-hidden-${stamp}`, title: 'Hidden parts', permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'nobody' }, status: 'published', publishedAt: new Date() }).returning();
    hidden = h!.id;
    const key = `packages/${hidden}/v1`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(model(V1)));
    const [hr] = await db.insert(t.revisions).values({ projectId: hidden, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.io', status: 'ready', packageKey: key, partCount: 1, publishedAt: new Date() }).returning();
    await db.update(t.projects).set({ currentRevisionId: hr!.id }).where(o.eq(t.projects.id, hidden));
  });

  it('computes honest statuses and counts from the catalogue match, with the reasons and the real options', async () => {
    const d = await editor();
    expect(d.parts.counts).toEqual({ matched: 1, check: 3, missing: 1, checked: 0 });
    expect(d.parts.unique).toBe(5);
    expect(line(d, '3001:4')).toMatchObject({ status: 'matched', item: '3001', blColor: 5, reasons: [], options: [] });
    expect(line(d, '3648:71')).toMatchObject({ status: 'check', item: '3648', blColor: 86, reasons: ['renamed'] });
    // 이름이 바뀐 부품: 새 번호가 가장 그럴듯하고, 같은 계열의 변형이 뒤에 — 카탈로그에 있는 번호만
    expect(line(d, '3648:71').options).toEqual([{ item: '3648b', name: 'Technic Gear 24 Tooth', likely: true }, { item: '3648a', name: 'Technic Gear 24 Tooth (old)', likely: false }]);
    expect(line(d, '3023:16')).toMatchObject({ status: 'check', blColor: null, reasons: ['colour-unknown'] });
    expect(line(d, '3039p01:14')).toMatchObject({ status: 'check', reasons: ['no-number'] });
    expect(line(d, 'custom-04:15')).toMatchObject({ status: 'missing', item: null, reasons: ['not-in-library'] });
    // 시세가 연결돼 있지 않으면 줄마다 값이 없다 — 0이 아니라 null
    expect(d.parts.lines.every((l: { price: { state: string; unit: number | null; subtotal: number | null } }) => l.price.state === 'unknown' && l.price.unit === null && l.price.subtotal === null)).toBe(true);
    // 확인할 줄이 먼저
    expect(d.parts.lines.map((l: { status: string }) => l.status)).toEqual(['check', 'check', 'check', 'missing', 'matched']);
    expect(d.partsVersion).toMatchObject({ source: 'litor', current: { number: 1 }, newer: null });
    const { linesNeedingCheck } = await import('../src/lib/queries/part-checks');
    expect(await linesNeedingCheck(project)).toEqual({ need: 3, total: 5 });
    // Analytics (AN02 · AN06)가 같은 수를 쓴다
    const an = await import('../src/lib/analytics'); const p = an.periodOf(7);
    expect((await an.workDetail(who.maker.id, p, project))?.check).toEqual({ need: 3, total: 5 });
    expect((await an.partsStats(who.maker.id, p)).toCheck).toContainEqual({ id: project, title: 'Steampunk Elephant', need: 3, total: 5 });
  });

  it('only the owner can check or undo a part; a visitor or a logged-out person changes nothing', async () => {
    expect(await rpc('checkPart', [project, '3648', 71, '3648b', 86], who.visitor)).toEqual({ error: 'Only the creator can check parts.' });
    expect(await rpc('checkPart', [project, '3648', 71, '3648b', 86], null)).toEqual({ error: 'Log in first.' });
    expect(await rpc('undoPart', [project, '3648', 71], who.visitor)).toEqual({ error: 'Only the creator can check parts.' });
    expect(await db.select().from(t.partOverrides).where(o.eq(t.partOverrides.projectId, project))).toHaveLength(0);
    // 엉터리 값: 번호 · 색 · 모델에 없는 줄
    expect(await rpc('checkPart', [project, '3648', 71, '<b>', 86], who.maker)).toEqual({ error: 'Enter a BrickLink part number.' });
    expect(await rpc('checkPart', [project, '3648', 71, '3648b', 99999], who.maker)).toEqual({ error: 'Pick a colour.' });
    expect(await rpc('checkPart', [project, '3004', 4, '3004', 5], who.maker)).toEqual({ error: 'That line is no longer in the model.' });
  });

  it('saves a check, keeps a history of who changed what from what to what, and undo puts the line back', async () => {
    expect(await rpc('checkPart', [project, '3648', 71, '3648b', 86], who.maker)).toMatchObject({ ok: true });
    expect(await rpc('checkPart', [project, '3023', 16, '3023', 11], who.maker)).toMatchObject({ ok: true });
    let d = await editor();
    expect(d.parts.counts).toEqual({ matched: 1, check: 1, missing: 1, checked: 2 });
    expect(line(d, '3648:71')).toMatchObject({ status: 'checked', item: '3648b', blColor: 86, blColorName: 'Light Bluish Grey', was: { item: '3648', colour: 'Light Bluish Grey' }, reasons: ['renamed'] });
    expect(line(d, '3023:16')).toMatchObject({ status: 'checked', item: '3023', blColor: 11, blColorName: 'Black', was: { item: '3023', colour: null } });
    const [row] = await db.select().from(t.partOverrides).where(o.and(o.eq(t.partOverrides.projectId, project), o.eq(t.partOverrides.part, '3648')));
    expect(row).toMatchObject({ color: 71, originalItem: '3648', originalColor: 86, item: '3648b', blColor: 86, decidedBy: who.maker.id });
    // 다시 고치면 같은 줄이 바뀐다 (줄마다 하나), 기록은 이전 선택에서 새 선택으로
    expect(await rpc('checkPart', [project, '3648', 71, '3648a', 86], who.maker)).toMatchObject({ ok: true });
    expect(await db.select().from(t.partOverrides).where(o.eq(t.partOverrides.projectId, project))).toHaveLength(2);
    d = await editor();
    expect(d.parts.history.slice(0, 3)).toMatchObject([
      { kind: 'set', name: 'Technic Gear 24 Tooth', fromItem: '3648b', toItem: '3648a' },
      { kind: 'set', name: 'Plate 1 x 2', fromItem: '3023', fromColour: null, toItem: '3023', toColour: 'Black' },
      { kind: 'set', name: 'Technic Gear 24 Tooth', fromItem: '3648', toItem: '3648b', toColour: 'Light Bluish Grey' },
    ]);
    const events = await db.select().from(t.partOverrideEvents).where(o.eq(t.partOverrideEvents.projectId, project));
    expect(events.every((e) => e.actorId === who.maker.id)).toBe(true);
    // 되돌리기: 다시 확인이 필요한 줄, 기록은 남는다
    expect(await rpc('undoPart', [project, '3648', 71], who.maker)).toMatchObject({ ok: true });
    d = await editor();
    expect(line(d, '3648:71')).toMatchObject({ status: 'check', item: '3648', was: null, decidedAt: null });
    expect(d.parts.history[0]).toMatchObject({ kind: 'undo', fromItem: '3648a', toItem: '3648' });
    expect(await rpc('checkPart', [project, '3648', 71, '3648b', 86], who.maker)).toMatchObject({ ok: true });
  });

  it('visitors see only the result — Unconfirmed, not found or checked by the creator — never the choice or its history', async () => {
    const d = (await load('project', `/projects/${project}`, who.visitor, { id: project }, { tab: 'parts' })).data;
    expect(d.checks).toMatchObject({ unconfirmed: 1, missing: 1, checked: 2 });
    expect(d.checks.lines).toEqual({
      '3039p01:14': { state: 'unconfirmed', reasons: ['no-number'], could: [] },
      'custom-04:15': { state: 'missing', reasons: ['not-in-library'], could: [] },
      '3648:71': { state: 'checked', reasons: [], could: [] }, '3023:16': { state: 'checked', reasons: [], could: [] },
    });
    expect(JSON.stringify(d.checks)).not.toMatch(/3648b|history|decided|was/);
    // 부품 목록을 숨긴 작품: 방문자는 확인 상태도 내려받기도 없다, 주인은 받는다
    const h = (await load('project', `/projects/${hidden}`, who.visitor, { id: hidden }, { tab: 'parts' })).data;
    expect(h.checks).toBeNull();
    expect((await web(`/api/projects/${hidden}/missing?all=1&format=bricklink`, who.visitor)).status).toBe(403);
    expect((await web(`/api/projects/${hidden}/missing?all=1&format=bl-csv`, null)).status).toBe(403);
    expect((await web(`/api/projects/${hidden}/missing?all=1&format=bl-csv`, who.maker)).status).toBe(200);
    // 남의 Studio 편집기는 열리지 않는다
    expect((await load('studio-project', `/studio/projects/${project}`, who.visitor, { id: project })).notFound).toBe(true);
  });

  it('exports use the creator’s choices, carry a note on unconfirmed lines and leave out what isn’t on BrickLink', async () => {
    const xml = await file('format=bricklink');
    expect(xml.status).toBe(200);
    const items = [...xml.text.matchAll(/<ITEM>([\s\S]*?)<\/ITEM>/g)].map((m) => m[1]!);
    expect(items).toHaveLength(4); // 못 찾은 custom-04는 빠진다
    const item = (id: string) => items.find((i) => i.includes(`<ITEMID>${id}</ITEMID>`))!;
    expect(item('3648b')).toMatch(/<COLOR>86<\/COLOR>\s*<MINQTY>4<\/MINQTY>/); expect(item('3648b')).not.toMatch(/REMARKS/);
    expect(item('3023')).toMatch(/<COLOR>11<\/COLOR>\s*<MINQTY>2<\/MINQTY>/); expect(item('3023')).not.toMatch(/REMARKS/);
    expect(item('3001')).not.toMatch(/REMARKS/);
    expect(item('3039p01')).toMatch(/<REMARKS>Unconfirmed: the creator hasn’t checked this line — part has no BrickLink number in LDraw \(LDraw 3039p01\/14\)<\/REMARKS>/);
    expect(xml.text).toMatch(/<!-- Not in BrickLink's catalogue, left out of this file: custom-04 White x2 -->/);
    // 확인 안 된 줄을 빼고
    const without = await file('format=bricklink&unconfirmed=0');
    expect(without.text).not.toMatch(/<ITEMID>3039p01/); expect([...without.text.matchAll(/<ITEM>/g)]).toHaveLength(3);
    // 뺀 줄은 파일 끝에 적는다 (제외 내역을 숨기지 않는다)
    expect(without.text).toMatch(/<!-- Left out because you chose to export checked lines only: 3039p01 Yellow x3 -->/);
    const sum = await file('format=bricklink&unconfirmed=0&summary=1');
    expect(JSON.parse(sum.text)).toMatchObject({ file: { items: 3 }, excluded: expect.arrayContaining([{ part: '3039p01', colour: 'Yellow', qty: 3, why: 'unconfirmed' }, { part: 'custom-04', colour: 'White', qty: 2, why: 'not-in-catalogue' }]) });
    // CSV: 모든 줄과 BrickLink 번호 · 확인 상태
    const csv = (await file('format=bl-csv')).text.trim().split('\n');
    expect(csv[0]).toBe('Part,Name,Colour,Quantity,BrickLink ID,BrickLink colour,Check');
    expect(csv).toHaveLength(6);
    expect(csv).toContain('3648,Technic Gear 24 Tooth,Light Bluish Grey,4,3648b,86,Checked by the creator');
    expect(csv).toContain('custom-04,Printed Tile 2 x 2 (custom),White,2,,1,Not found');
    expect(csv).toContain('3001,Brick 2 x 4,Red,6,3001,5,Matched');
    expect(csv.find((l) => l.startsWith('3039p01,'))).toMatch(/,Unconfirmed: the creator hasn’t checked this line/);
    // 내가 아직 필요한 것만: 로그인해야 하고, 내 부품을 뺀다
    expect((await file('format=bricklink&what=need')).status).toBe(401);
    await db.insert(t.inventoryItems).values({ userId: who.maker.id, part: '3001', color: 4, qty: 4, source: 'manual' });
    const need = (await file('format=bricklink&what=need', who.maker)).text;
    expect(need).toMatch(/<ITEMID>3001<\/ITEMID>\s*<COLOR>5<\/COLOR>\s*<MINQTY>2<\/MINQTY>/);
    // 예전 BOM 내려받기(LDraw CSV)는 그대로
    expect((await file('format=csv')).text.split('\n')[0]).toBe('Part,Name,Category,Color,Color name,Quantity');
  });

  it('choices survive a new version: kept for lines still in the model, listed as gone for lines that left, and the diff is shown before it is current', async () => {
    const v2 = await version(2, V2);
    // 아직 현재가 아닌 새 버전: 늘어난 줄 · 없어진 줄 · 확인할 줄 · 남는 선택
    let d = await editor();
    expect(d.partsVersion.newer).toMatchObject({ number: 2, status: 'ready', source: 'litor', diff: { added: 1, removed: 1, check: 1, kept: 1, keptOf: 2 } });
    expect(d.parts.number).toBe(1);
    await db.update(t.projects).set({ currentRevisionId: v2 }).where(o.eq(t.projects.id, project));
    d = await editor();
    expect(d.parts.number).toBe(2);
    expect(line(d, '3648:71')).toMatchObject({ status: 'checked', item: '3648b' });
    expect(line(d, '3004:4')).toMatchObject({ status: 'matched' });
    expect(line(d, '3023:16')).toBeUndefined();
    expect(d.parts.gone).toEqual([expect.objectContaining({ key: '3023:16', name: 'Plate 1 x 2', item: '3023' })]);
    expect(d.parts.counts).toEqual({ matched: 2, check: 1, missing: 1, checked: 1 });
    expect(d.parts.history.find((h: { kind: string }) => h.kind === 'version')).toMatchObject({ version: 2, source: 'litor' });
    expect(d.partsVersion).toMatchObject({ current: { number: 2 }, newer: null });
    // 사라진 줄의 선택은 다시 고를 수 없지만 지울 수는 있다; 그 줄이 돌아오면(v3) 다시 쓰인다
    expect(await rpc('checkPart', [project, '3023', 16, '3023', 11], who.maker)).toEqual({ error: 'That line is no longer in the model.' });
    const v3 = await version(3, V1);
    await db.update(t.projects).set({ currentRevisionId: v3 }).where(o.eq(t.projects.id, project));
    expect(line(await editor(), '3023:16')).toMatchObject({ status: 'checked', item: '3023', blColor: 11 });
    await db.update(t.projects).set({ currentRevisionId: v2 }).where(o.eq(t.projects.id, project));
    expect(await rpc('undoPart', [project, '3023', 16], who.maker)).toMatchObject({ ok: true });
    expect((await editor()).parts.gone).toEqual([]);
    // 지운 작품의 선택과 기록은 함께 사라진다
    await db.delete(t.projects).where(o.eq(t.projects.id, project));
    expect(await db.select().from(t.partOverrides).where(o.eq(t.partOverrides.projectId, project))).toHaveLength(0);
    expect(await db.select().from(t.partOverrideEvents).where(o.eq(t.partOverrideEvents.projectId, project))).toHaveLength(0);
  });
});
