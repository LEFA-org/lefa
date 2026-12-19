// "판매자 적게 사기" (D34, lefa_test DB, 실제 웹 경로): 서랍의 두 파일은 기존 내보내기 경로(/api/projects/:id/missing?all=1&format=bricklink&what=all|rare)가 만든다.
// 확인할 것: 전체 파일은 모든 줄 · 희귀(rare · scarce · unavailable)로 분류된 줄만 담은 파일 · 가격 칸(MAXPRICE)이 없다(그래서 서랍 문구는 "부품 번호, 색, 수량만"이다) ·
// 시세를 본 적이 없으면 희귀 파일은 비어 있다(화면은 단추를 숨긴다) · 단추의 줄 수(편집기의 estimate.hard)와 파일의 줄 수가 같다 · 부품 목록을 숨긴 작품은 방문자에게 403, 주인에게 200 · 없는 작품은 404
// 일부러 안 하는 것: 새 경로가 아니라서 "남의 것 404"는 없다 — 부품 목록이 공개면 방문자도 같은 내보내기를 받는다(공개 작품 페이지의 내보내기와 같은 정책)
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('fewest sellers: the two Wanted List files', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); const who = {} as Record<'maker' | 'visitor', Who>;
  let storage = ''; let project = ''; let hidden = ''; let rev = ''; let hiddenRev = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const COLORS = [{ code: 4, name: 'Red', rgb: '#C91A09' }];
  // 3001 × 7: 5개뿐이라 rare · 3004 × 2: 판매자 둘뿐이라 scarce · 3023 × 1: 파는 곳 없음(unavailable) · 3039 × 4: 넉넉(흔함)
  const LINES: [string, string, number][] = [['3001', 'Brick 2 x 4', 7], ['3004', 'Brick 1 x 2', 2], ['3023', 'Plate 1 x 2', 1], ['3039', 'Slope 45 2 x 2', 4]];
  const model = () => { let n = 0; return { parts: LINES.map(([designation, name]) => ({ designation, name })), colors: COLORS, instances: LINES.flatMap(([, , count], i) => Array.from({ length: count }, () => ({ id: String(++n), part: i, color: 4, transform: M }))) }; };
  const web = (path: string, as: Who | null) => app.request(`http://lefa.local${path}`, as ? { headers: { cookie: `lefa_session=${as.cookie}` } } : {});
  const xml = (what: string, as: Who | null = null, id = project) => web(`/api/projects/${id}/missing?all=1&format=bricklink&rev=${id === hidden ? hiddenRev : rev}&what=${what}`, as);
  const ids = (text: string) => [...text.matchAll(/<ITEMID>([^<]+)<\/ITEMID>/g)].map((m) => m[1]!).sort();

  const quotes = (at: Date) => {
    const q = (itemId: string, quote: { unit: number; min: number | null; qty: number; lots: number } | null) => ({ source: 'fake' as const, itemId, color: 5, condition: 'N' as const, currency: 'USD', quote, fetchedAt: at });
    return [q('3001', { unit: 0.1, min: 0.05, qty: 5, lots: 2 }), q('3004', { unit: 0.1, min: 0.05, qty: 100, lots: 2 }), q('3023', null), q('3039', { unit: 0.1, min: 0.05, qty: 5000, lots: 50 })];
  };

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-fewest-')); process.env.STORAGE_DIR = storage; process.env.MARKET_PROVIDER = 'fake';
    mkdirSync(join(storage, 'catalog'), { recursive: true });
    writeFileSync(join(storage, 'catalog/ldraw.json'), JSON.stringify({ builtAt: '', colors: { 4: ['Red', '#C91A09'] },
      parts: { '3001': ['Brick 2 x 4', '3001', null], '3004': ['Brick 1 x 2', '3004', null], '3023': ['Plate 1 x 2', '3023', null], '3039': ['Slope 45 2 x 2', '3039', null] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['maker', 'visitor'] as const) {
      const [u] = await db.insert(t.users).values({ email: `fs-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `fs-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const mk = async (slug: string, permissions: import('@lefa/db').ProjectPermissions) => {
      const [p] = await db.insert(t.projects).values({ ownerId: who.maker.id, slug: `${slug}-${stamp}`, title: `Fewest ${slug}`, permissions, status: 'published', publishedAt: new Date() }).returning();
      const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(model()));
      const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'm.litor', status: 'ready', packageKey: key, partCount: 1, publishedAt: new Date() }).returning();
      await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, p!.id));
      return { id: p!.id, rev: rv!.id };
    };
    const a = await mk('open', t.DEFAULT_PERMISSIONS); project = a.id; rev = a.rev;
    const h = await mk('hidden', { ...t.DEFAULT_PERMISSIONS, viewParts: 'nobody' }); hidden = h.id; hiddenRev = h.rev;
    await db.delete(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake'));
  });
  afterAll(async () => { await db?.delete(t.marketQuotes).where(o.eq(t.marketQuotes.source, 'fake')); delete process.env.MARKET_PROVIDER; });

  it('with no prices seen yet the rare file is empty and the whole file still has every line (the screen hides the rare button)', async () => {
    const all = await xml('all', who.maker); expect(all.status).toBe(200);
    expect(ids(await all.text())).toEqual(['3001', '3004', '3023', '3039']);
    const rare = await xml('rare', who.maker); expect(rare.status).toBe(200);
    const text = await rare.text(); expect(ids(text)).toEqual([]); expect(text).toContain('<INVENTORY>');
  });

  it('the whole file is a BrickLink Wanted List with part, colour and quantity only — no price column', async () => {
    const r = await xml('all', who.maker);
    expect(r.headers.get('content-type')).toMatch(/application\/xml/); expect(r.headers.get('content-disposition')).toMatch(/^attachment; filename="[a-z0-9-]+-bricklink\.xml"$/);
    const text = await r.text();
    expect(text.startsWith('<INVENTORY>')).toBe(true);
    expect(text).toContain('<ITEMTYPE>P</ITEMTYPE>'); expect(text).toContain('<MINQTY>7</MINQTY>'); expect(text).toContain('<COLOR>5</COLOR>');
    expect(text).not.toMatch(/MAXPRICE|PRICE/i); // 그래서 서랍 문구가 "파일은 최저가 기준"이 아니라 "부품 번호, 색, 수량만"이다
  });

  it('the rare file keeps only the lines the estimate calls rare, scarce or unavailable; the common file is the rest; the button count is the same number', async () => {
    await db.insert(t.marketQuotes).values(quotes(new Date(Date.now() - 3 * 3600_000))); // 7일 안
    expect(ids(await (await xml('rare', who.maker)).text())).toEqual(['3001', '3004', '3023']);
    expect(ids(await (await xml('common', who.maker)).text())).toEqual(['3039']);
    expect(ids(await (await xml('all', who.maker)).text())).toEqual(['3001', '3004', '3023', '3039']);
    // 화면의 "구하기 어려운 N줄"(편집기가 주는 estimate.hard)과 파일의 줄 수가 같다
    const d = wire.decode<{ data: { parts: { estimate: { hard: unknown[] } } } }>(await (await web(`/api/load/studio-project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}` })}`, who.maker)).text()).data;
    expect(d.parts.estimate.hard).toHaveLength(3);
  });

  it('gets the same file whether the price basis is average or lowest (the file never carries a price)', async () => {
    const q = async (basis: string) => wire.decode<{ data: { parts: { estimate: { hard: unknown[]; basis: string } } } }>(await (await web(`/api/load/studio-project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}`, basis })}`, who.maker)).text()).data.parts.estimate;
    const [avg, low] = [await q('average'), await q('lowest')];
    expect([avg.basis, low.basis]).toEqual(['average', 'lowest']); expect(low.hard).toHaveLength(avg.hard.length);
  });

  it('who can get it: a hidden parts list is 403 for visitors and signed-out people and 200 for the owner; a missing work is 404; an open list is the same public export', async () => {
    expect((await xml('all', who.visitor, hidden)).status).toBe(403);
    expect((await xml('rare', null, hidden)).status).toBe(403);
    expect((await xml('rare', who.maker, hidden)).status).toBe(200);
    expect((await xml('all', who.visitor)).status).toBe(200);
    expect((await xml('all', who.maker, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});
