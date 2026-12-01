// My Parts (09-02, lefa_test DB, 실제 웹 경로): 남의 부품 · Wanted List는 어떤 액션 · 화면 데이터로도 읽거나 바꾸거나 지울 수 없고,
// 가져오기와 손으로 고치기는 나쁜 부품 · 색 · 수량을 막거나 확인 필요로 남긴다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('my parts: other accounts and bad input', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'ana' | 'ben', Who>;
  let rows: { ok: string; check: string; used: string }; let listA = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, params: Record<string, string> = {}, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(params), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  /** 폼을 받는 액션: fn(_state, form) */
  const rpcForm = async (fn: string, fields: Record<string, string>, as: Who | null) => {
    const body = new FormData(); body.set('__args', wire.encode([null, { __form: 1 }])); for (const [k, v] of Object.entries(fields)) body.set(`__1:${k}`, v);
    return wire.decode<{ data?: any }>(await (await web(`/api/rpc/parts/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const mine = (userId: string) => db.select().from(t.inventoryItems).where(o.eq(t.inventoryItems.userId, userId));
  const lineOf = async (userId: string, part: string, color: number, condition: 'new' | 'used' = 'new') => (await mine(userId)).find((r) => r.part === part && r.color === color && r.condition === condition);

  beforeAll(async () => {
    const storage = mkdtempSync(join(tmpdir(), 'lefa-inv-')); process.env.STORAGE_DIR = storage;
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 0: ['Black', '#000000'], 1: ['Blue', '#0055BF'], 4: ['Red', '#C91A09'], 16: ['Main Colour', '#FFFF80'], 24: ['Edge Colour', '#7F7F7F'] },
      parts: { '3001': ['Brick 2 x 4', null, null], '3004': ['Brick 1 x 2', null, null], '3023b': ['Plate 1 x 2', '3023', null], '970c00': ['Hips', '970x', null], '970c01': ['Hips and legs', '970x', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['ana', 'ben'] as const) {
      const [u] = await db.insert(t.users).values({ email: `inv-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `inv-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const ins = await db.insert(t.inventoryItems).values([
      { userId: who.ana.id, part: '3001', color: 4, qty: 10, source: 'manual' },
      { userId: who.ana.id, part: '3004', color: 0, qty: 5, source: 'bricklink', needsCheck: 'BrickLink 3004 matches more than one LDraw part', sourceRef: '3004' },
      { userId: who.ana.id, part: '3001', color: 4, condition: 'used', qty: 2, source: 'manual' },
    ]).returning();
    rows = { ok: ins[0]!.id, check: ins[1]!.id, used: ins[2]!.id };
    const [l] = await db.insert(t.wantedLists).values({ ownerId: who.ana.id, name: 'Ana wants' }).returning(); listA = l!.id;
    await db.insert(t.wantedLines).values({ listId: listA, part: '3001', color: 4, qty: 6, received: 1 });
  });

  const unchanged = async () => {
    const [a, c] = await Promise.all([lineOf(who.ana.id, '3001', 4), lineOf(who.ana.id, '3004', 0)]);
    expect([a!.qty, c!.qty, c!.needsCheck]).toEqual([10, 5, 'BrickLink 3004 matches more than one LDraw part']);
    const [list] = await db.select().from(t.wantedLists).where(o.eq(t.wantedLists.id, listA)); expect(list).toBeTruthy();
    expect(await db.select().from(t.wantedLines).where(o.eq(t.wantedLines.listId, listA))).toMatchObject([{ qty: 6, received: 1 }]);
  };

  describe('isolation', () => {
    it('another account sees nothing of Ana’s parts or lists in any loader', async () => {
      const libAna = await load('library', '/library', who.ana, {}, { tab: 'parts' });
      expect(libAna.data.inv.rows.map((r: { id: string }) => r.id).sort()).toEqual([rows.ok, rows.check, rows.used].sort());
      const libBen = await load('library', '/library', who.ben, {}, { tab: 'parts' });
      expect(libBen.data.inv).toMatchObject({ rows: [], pieces: 0, kinds: 0, checks: 0 });
      expect(libBen.data.counts).toMatchObject({ parts: 0, wanted: 0 });
      expect((await load('library', '/library', who.ben, {}, { tab: 'wanted' })).data.lists).toEqual([]);
      expect((await load('library', '/library', who.ana, {}, { tab: 'wanted' })).data.lists.map((l: { id: string }) => l.id)).toEqual([listA]);
      // 부품 페이지의 "내 것"과 검색의 "가진 수"
      expect((await load('part', '/parts/3001', who.ana, { id: '3001' })).data.mine.map((r: { id: string }) => r.id).sort()).toEqual([rows.ok, rows.used].sort());
      expect((await load('part', '/parts/3001', who.ben, { id: '3001' })).data.mine).toEqual([]);
      expect((await load('parts', '/parts', who.ana, {}, { q: '3001' })).data.owned).toMatchObject({ '3001': 12 });
      expect((await load('parts', '/parts', who.ben, {}, { q: '3001' })).data.owned).toEqual({});
    });
    it('Ana’s wanted list is “not found” for Ben on every page and download, and a link to it can’t be guessed from the id format', async () => {
      expect(await load('wanted', `/library/wanted/${listA}`, who.ben, { id: listA })).toMatchObject({ notFound: true });
      expect(await load('wanted-plan', `/library/wanted/${listA}/plan`, who.ben, { id: listA })).toMatchObject({ notFound: true });
      expect((await load('wanted', `/library/wanted/${listA}`, who.ana, { id: listA })).data.l).toMatchObject({ id: listA, name: 'Ana wants', lines: [{ part: '3001', qty: 6 }] });
      for (const path of [`/api/wanted/${listA}/export`, `/api/wanted/${listA}/plan.xml`]) expect((await web(path, who.ben)).status, path).toBe(404);
      for (const bad of ['not-a-uuid', '../x', "1' or '1'='1"]) expect(await load('wanted', `/library/wanted/${bad}`, who.ben, { id: bad }), bad).toMatchObject({ notFound: true });
    });
    it('Ben can’t change, confirm, delete or receive Ana’s lines through any action, even with the exact ids', async () => {
      await rpc('parts', 'setPartQty', [rows.ok, 99], who.ben);
      await rpc('parts', 'setPartQty', [rows.ok, 0], who.ben);
      await rpc('parts', 'removePart', [rows.check], who.ben);
      expect((await rpc('parts', 'confirmPart', [rows.check, null], who.ben)).data).toMatchObject({ error: 'That line is gone.' });
      expect((await rpc('parts', 'confirmPart', [rows.check, '3004'], who.ben)).data).toMatchObject({ error: 'That line is gone.' });
      expect((await rpc('parts', 'receiveWanted', [listA], who.ben)).data).toMatchObject({ error: 'That list is gone.' });
      expect((await rpc('parts', 'setReceived', [listA, '3001', 4, 6], who.ben)).data).toMatchObject({ error: 'That list is gone.' });
      expect((await rpc('parts', 'setReceived', [listA, '3001', 4, 0], who.ben)).data).toMatchObject({ error: 'That list is gone.' });
      await rpc('parts', 'deleteWanted', [listA], who.ben);
      expect((await rpcForm('addToWanted', { part: '3001', color: '4', qty: '5', list: listA }, who.ben))).toMatchObject({ error: 'That list is gone.' });
      expect((await rpc('plans', 'startPlan', [listA], who.ben)).data).toMatchObject({ error: 'That list is gone.' });
      await unchanged();
      // Ben’s own writes land in Ben’s account only
      expect(await rpcForm('addPart', { part: '3001', color: '4', qty: '3' }, who.ben)).toMatchObject({ ok: true });
      expect((await mine(who.ben.id)).map((r) => [r.part, r.color, r.qty])).toEqual([['3001', 4, 3]]);
      await unchanged();
    });
    it('a logged-out visitor can’t do anything with parts and lists', async () => {
      for (const [fn, args] of [['setPartQty', [rows.ok, 1]], ['removePart', [rows.ok]], ['confirmPart', [rows.check, null]], ['receiveWanted', [listA]], ['deleteWanted', [listA]], ['setReceived', [listA, '3001', 4, 2]]] as const)
        expect((await rpc('parts', fn, [...args], null)).data, fn).toMatchObject({ error: 'Log in first.' });
      expect(await rpcForm('addPart', { part: '3001', color: '4', qty: '1' }, null)).toMatchObject({ error: 'Log in first.' });
      expect(await rpcForm('importParts', { format: 'bricklink', text: '<INVENTORY><ITEM><ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>1</QTY></ITEM></INVENTORY>' }, null)).toMatchObject({ error: 'Log in first.' });
      expect((await load('library', '/library', null, {}, { tab: 'parts' })).redirect).toBeTruthy();
      expect((await load('wanted', `/library/wanted/${listA}`, null, { id: listA })).redirect).toBeTruthy();
      await unchanged();
    });
  });

  describe('manual edit', () => {
    it('sets a quantity from 1 up, zero removes your own line, and nothing else is accepted', async () => {
      const [r] = await db.insert(t.inventoryItems).values({ userId: who.ben.id, part: '3004', color: 1, qty: 4, source: 'manual' }).returning();
      const set = async (qty: unknown) => (await rpc('parts', 'setPartQty', [r!.id, qty], who.ben)).data;
      expect(await set(7)).toBeUndefined(); expect((await lineOf(who.ben.id, '3004', 1))!.qty).toBe(7);
      expect(await set(2.9)).toBeUndefined(); expect((await lineOf(who.ben.id, '3004', 1))!.qty).toBe(2);
      for (const bad of [-1, -0.5, 100001, 1e12, Number.NaN, null, 'abc', '5', true, {}]) { expect(await set(bad), String(bad)).toMatchObject({ error: expect.stringMatching(/^Enter a quantity from 0/) }); expect((await lineOf(who.ben.id, '3004', 1))!.qty, String(bad)).toBe(2); }
      expect(await set(100000)).toBeUndefined(); expect((await lineOf(who.ben.id, '3004', 1))!.qty).toBe(100000);
      expect(await set(0)).toBeUndefined(); expect(await lineOf(who.ben.id, '3004', 1)).toBeUndefined();
    });
    it('an id that isn’t an id is a plain “gone”, not a server error', async () => {
      expect((await rpc('parts', 'setPartQty', ['nope', 3], who.ben)).data).toMatchObject({ error: 'That line is gone.' });
      expect((await rpc('parts', 'confirmPart', ['nope', null], who.ben)).data).toMatchObject({ error: 'That line is gone.' });
      expect((await rpc('parts', 'deleteWanted', ['nope'], who.ben)).data).toMatchObject({ error: 'That list is gone.' });
    });
    it('adding a part needs a real part, a real colour (not blank, not 0 by accident, not main/edge colour) and a quantity of 1 to 100000', async () => {
      const add = (f: Record<string, string>) => rpcForm('addPart', { part: '3023b', color: '4', qty: '2', ...f }, who.ben);
      for (const bad of [{ qty: '0' }, { qty: '-1' }, { qty: 'abc' }, { qty: '' }, { qty: '0.5' }, { qty: '100001' }, { qty: '1e12' }]) expect(await add(bad), JSON.stringify(bad)).toMatchObject({ error: expect.stringMatching(/quantity/) });
      for (const bad of [{ color: '' }, { color: 'red' }, { color: '4.5' }, { color: '-1' }, { color: '9999' }, { color: '16' }, { color: '24' }]) expect(await add(bad), JSON.stringify(bad)).toMatchObject({ error: 'Pick a colour.' });
      for (const bad of [{ part: '' }, { part: 'a b' }, { part: 'x'.repeat(41) }, { part: '<script>' }]) expect(await add(bad), JSON.stringify(bad)).toMatchObject({ error: 'Enter a part number.' });
      expect(await add({ part: 'nonexistent1' })).toMatchObject({ ok: true, message: expect.stringMatching(/needs a check/) }); // 모르는 번호는 넣되 확인 필요
      expect((await lineOf(who.ben.id, 'nonexistent1', 4))!.needsCheck).toMatch(/isn’t in the LDraw library/);
      expect(await add({ qty: '100000' })).toMatchObject({ ok: true });
      expect(await add({ qty: '2', color: '0' })).toMatchObject({ ok: true }); // 검정(0)은 고르면 된다 — 비워 두면 안 될 뿐
      expect((await lineOf(who.ben.id, '3023b', 0))!.qty).toBe(2);
    });
    it('adding the same line again adds up, and at the integer limit it stops there instead of failing', async () => {
      for (let i = 0; i < 3; i++) expect(await rpcForm('addPart', { part: '3004', color: '4', qty: '100000' }, who.ben)).toMatchObject({ ok: true });
      expect((await lineOf(who.ben.id, '3004', 4))!.qty).toBe(300000);
      await db.insert(t.inventoryItems).values({ userId: who.ben.id, part: '3004', color: 1, qty: 1_999_950_000, source: 'manual' });
      expect(await rpcForm('addPart', { part: '3004', color: '1', qty: '100000' }, who.ben)).toMatchObject({ ok: true });
      expect((await lineOf(who.ben.id, '3004', 1))!.qty).toBe(2_000_000_000);
      await db.delete(t.inventoryItems).where(o.and(o.eq(t.inventoryItems.userId, who.ben.id), o.eq(t.inventoryItems.color, 1), o.eq(t.inventoryItems.part, '3004')));
    });
  });

  describe('imports', () => {
    const bl = (...items: string[]) => `<INVENTORY>${items.map((i) => `<ITEM><ITEMTYPE>P</ITEMTYPE>${i}</ITEM>`).join('')}</INVENTORY>`;
    const imp = (format: string, text: string, as: Who, again = false) => rpcForm('importParts', { format, text, ...(again ? { again: 'on' } : {}) }, as);
    it('BrickLink XML: bad lines are skipped and counted, the same line twice in one file is added up, “any” is saved as new but to check', async () => {
      const r = await imp('bricklink', bl(
        '<ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>4</QTY><CONDITION>N</CONDITION>',
        '<ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>3</QTY><CONDITION>N</CONDITION>', // 같은 줄이 또 — 한 번의 INSERT에 같은 키가 둘
        '<ITEMID>3004</ITEMID><COLOR>11</COLOR><QTY>0</QTY>', '<ITEMID>3004</ITEMID><COLOR>11</COLOR><QTY>-2</QTY>', '<ITEMID>3004</ITEMID><COLOR>11</COLOR><QTY>2000000000000</QTY>', '<ITEMID>3004</ITEMID><COLOR>11</COLOR><QTY>many</QTY>',
        '<ITEMID>3004</ITEMID><COLOR>11</COLOR><QTY>2</QTY><CONDITION>X</CONDITION>', // 상태 칸이 "상관없음"
        '<ITEMID>3023b</ITEMID><COLOR>red</COLOR><QTY>1</QTY><CONDITION>U</CONDITION>', '<ITEMID>nonexistent2</ITEMID><COLOR>5</COLOR><QTY>1</QTY><CONDITION>N</CONDITION>'), who.ben);
      expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/Added 11 pieces in 4 lines — 3 need a check · 4 skipped/) });
      expect(await lineOf(who.ben.id, '3001', 4)).toMatchObject({ qty: 3 + 7, needsCheck: null }); // 이미 가진 3 + 이번 7
      expect(await lineOf(who.ben.id, '3004', 0)).toMatchObject({ qty: 2, condition: 'new', needsCheck: expect.stringMatching(/condition is “any”/) });
      expect(await lineOf(who.ben.id, '3023b', 16, 'used')).toMatchObject({ qty: 1, needsCheck: expect.stringMatching(/colour “red” isn’t a colour number/) });
      expect((await lineOf(who.ben.id, 'nonexistent2', 4))!.needsCheck).toMatch(/isn’t in the LDraw library/);
    });
    it('a list that’s only bad lines imports nothing', async () => {
      const before = (await mine(who.ben.id)).length;
      expect(await imp('bricklink', bl('<ITEMID>3001</ITEMID><COLOR>5</COLOR><QTY>0</QTY>', '<ITEMID>  </ITEMID><QTY>2</QTY>'), who.ben)).toMatchObject({ error: expect.stringMatching(/No parts found/) });
      expect(await imp('rebrickable', 'Part,Color,Quantity\n3001,4,0\n3001,4,-1\n', who.ben)).toMatchObject({ error: expect.stringMatching(/No parts found/) });
      expect(await imp('rebrickable', 'a,b\n1,2', who.ben)).toMatchObject({ error: expect.stringMatching(/Part, Color and Quantity/) });
      expect(await imp('xml', '<x/>', who.ben)).toMatchObject({ error: 'Pick a format.' });
      expect((await mine(who.ben.id)).length).toBe(before);
    });
    it('Rebrickable CSV: a colour with no LDraw match (or no colour number) is kept as unknown to check, never guessed; bad quantities are skipped', async () => {
      const r = await imp('rebrickable', ['Part,Color,Quantity,Is Spare', '3001,1,2,False', '3004,43,5,False', '3004,9999,1,False', '3001,1,0,False', '3001,1,x,False', '3001,0,99,True', '970x,0,1,False'].join('\n'), who.ben);
      expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/Added 9 pieces in 3 lines — 2 need a check · 3 skipped/) });
      expect(await lineOf(who.ben.id, '3001', 1)).toMatchObject({ qty: 2, needsCheck: null });
      expect(await lineOf(who.ben.id, '3004', 16)).toMatchObject({ qty: 6, source: 'rebrickable', needsCheck: expect.stringMatching(/Rebrickable colour (43|9999) has no LDraw match/) });
      expect((await lineOf(who.ben.id, '970c00', 0))!.needsCheck).toMatch(/more than one LDraw part/);
    });
    it('importing the same file again asks first (09-02), and confirming adds it', async () => {
      const text = bl('<ITEMID>3001</ITEMID><COLOR>7</COLOR><QTY>3</QTY><CONDITION>N</CONDITION>');
      expect(await imp('bricklink', text, who.ben)).toMatchObject({ ok: true });
      expect(await imp('bricklink', text, who.ben)).toMatchObject({ duplicate: true });
      expect((await lineOf(who.ben.id, '3001', 1))!.qty).toBe(5); // BL 7 = LDraw 1: 앞서 가져온 Rebrickable 2 + 이번 3 (두 번째 가져오기는 막혔다)
      expect(await imp('bricklink', text, who.ben, true)).toMatchObject({ ok: true });
      expect((await lineOf(who.ben.id, '3001', 1))!.qty).toBe(8);
    });
    it('confirming a line to check clears the check on that line only', async () => {
      const row = await lineOf(who.ben.id, '3004', 0); expect(row!.needsCheck).toBeTruthy();
      expect(await rpc('parts', 'confirmPart', [row!.id, null], who.ben).then((r) => r.data)).toMatchObject({ ok: true });
      expect((await lineOf(who.ben.id, '3004', 0))!.needsCheck).toBeNull();
      // 색이 없는 줄은 확인만으로 못 넘어간다
      const noColour = await lineOf(who.ben.id, '3004', 16);
      expect((await rpc('parts', 'confirmPart', [noColour!.id, null], who.ben)).data).toMatchObject({ error: expect.stringMatching(/no colour/) });
      expect((await lineOf(who.ben.id, '3004', 16))!.needsCheck).toBeTruthy();
    });
  });
});
