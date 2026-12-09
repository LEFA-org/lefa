// 부품 자세히 보기 (D8 · lefa_test DB, 시세는 fake): 색 · 그림 · 가격 · 판매자 · 작품에서의 쓰임.
// 일부러 빼는 것: 가격 · 판매자는 로그인한 사람에게만(방문자는 호출 한도를 못 쓴다) · 부품 목록을 볼 수 없는 작품에서는 "이 작품에서"를 붙이지 않는다 · 색을 모르는 본색(16)은 그림 · 가격이 없다
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ id: '' }));
vi.mock('@api/lib/auth', () => ({ getViewer: async () => (viewer.id ? { id: viewer.id, email: 'x', handle: null, displayName: 'PD', avatarKey: null, role: 'member' } : null) }));

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('part detail', () => {
  let t: typeof import('@lefa/db'); let db: typeof import('../src/lib/db')['db']; let o: typeof import('drizzle-orm');
  let load: typeof import('../src/loaders/part')['load']; let clear: () => void; let partImageUrl: typeof import('../src/lib/bricklink')['partImageUrl'];
  const stamp = Date.now(); let me = ''; let open = ''; let hidden = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const inst = (id: number, part: number, color: number) => ({ id: String(id), part, color, transform: M });
  const fixture = {
    parts: [{ designation: '3023', name: 'Plate 1 x 2', category: 'Plate' }, { designation: '3001', name: 'Brick 2 x 4', category: 'Brick' }],
    colors: [{ code: 70, name: 'Reddish Brown', rgb: '#5F3109' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 16, name: 'Main Colour', rgb: '#FFFF80' }],
    instances: [...[1, 2, 3].map((i) => inst(i, 0, 70)), ...[4, 5].map((i) => inst(i, 0, 4)), inst(6, 0, 16), inst(7, 1, 4)],
  };
  const get = (params: Record<string, string>, sp: Record<string, string> = {}) => load({ params, sp, url: new URL('http://lefa.local/parts/x') });
  const colourOf = async (sp: Record<string, string>, id = '3023') => { const r = await get({ id }, sp); if (r.moved) throw new Error('moved'); return r; };

  beforeAll(async () => {
    process.env.MARKET_PROVIDER = 'fake'; process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-pd-'));
    // 카탈로그(LDraw 이름 · BrickLink 번호 · 색)는 스토리지 파일이다 — 필요한 만큼만 써 둔다
    const { CATALOG_KEY } = await import('@lefa/pipeline/catalog'); const cat = join(process.env.STORAGE_DIR!, CATALOG_KEY); mkdirSync(dirname(cat), { recursive: true });
    writeFileSync(cat, JSON.stringify({ builtAt: '2026-12-09', parts: { '3023': ['Plate 1 x 2', '3023', null], '3001': ['Brick 2 x 4', '3001', null] }, colors: { '70': ['Reddish Brown', '#5F3109'], '4': ['Red', '#C91A09'], '16': ['Main Colour', '#FFFF80'] } }));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    ({ load } = await import('../src/loaders/part')); ({ clearLotsCache: clear } = await import('../src/lib/parts/part-price')); ({ partImageUrl } = await import('../src/lib/bricklink'));
    const [u] = await db.insert(t.users).values({ email: `pd-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'PD', handle: `pd-${stamp}` }); me = u!.id;
    const mk = async (slug: string, permissions: import('@lefa/db').ProjectPermissions) => {
      const [p] = await db.insert(t.projects).values({ ownerId: me, slug: `${slug}-${stamp}`, title: `PD ${slug}`, permissions, status: 'published', publishedAt: new Date() }).returning();
      const key = `packages/${p!.id}/v1`; mkdirSync(join(process.env.STORAGE_DIR!, key), { recursive: true }); writeFileSync(join(process.env.STORAGE_DIR!, key, 'parts.json'), JSON.stringify(fixture));
      const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.io', status: 'ready', packageKey: key, partCount: fixture.instances.length }).returning();
      await db.update(t.projects).set({ currentRevisionId: rv!.id }).where(o.eq(t.projects.id, p!.id)); return p!.id;
    };
    open = await mk('open', t.DEFAULT_PERMISSIONS); hidden = await mk('hidden', { ...t.DEFAULT_PERMISSIONS, viewParts: 'nobody' });
  });
  afterAll(() => { delete process.env.MARKET_PROVIDER; });

  it('builds the BrickLink picture address from the BrickLink number and colour, and has none without a colour match', () => {
    expect(partImageUrl('3023', 88)).toBe('https://img.bricklink.com/ItemImage/PN/88/3023.png');
    expect(partImageUrl('3023', null)).toBeNull(); expect(partImageUrl('../x', 5)).toBeNull(); expect(partImageUrl('3023', -1)).toBeNull();
  });

  it('shows no picture and no credit when the provider is none (the safe default in production)', async () => {
    viewer.id = ''; process.env.PART_IMAGE_PROVIDER = 'none';
    try { expect((await colourOf({ color: '70' })).colour).toMatchObject({ image: null, imageCredit: null, price: { state: 'login' } }); } finally { delete process.env.PART_IMAGE_PROVIDER; }
  });

  it('shows a visitor the picture and asks them to log in for prices — no market call is made for a visitor', async () => {
    viewer.id = '';
    const r = await colourOf({ color: '70' });
    expect(r.colour).toMatchObject({ code: 70, name: 'Reddish Brown', image: 'https://img.bricklink.com/ItemImage/PN/88/3023.png', imageCredit: { name: 'BrickLink' }, price: { state: 'login' }, sellers: { state: 'login' } });
  });

  it('gives a signed-in person the cheapest price and the cheapest sellers, cheapest first, with their country', async () => {
    viewer.id = me; clear();
    const r = await colourOf({ color: '70' }); const c = r.colour!;
    if (c.price?.state !== 'ok' || c.sellers?.state !== 'ok') throw new Error(`no price: ${JSON.stringify([c.price, c.sellers])}`);
    expect(c.price.min).toBeGreaterThan(0); expect(c.price.min!).toBeLessThanOrEqual(c.price.avg); expect(c.price.currency).toBe('KRW');
    expect(c.sellers.lots.length).toBe(5); expect(c.sellers.lots.map((l) => l.unit)).toEqual([...c.sellers.lots.map((l) => l.unit)].sort((a, b) => a - b));
    expect(c.sellers.lots.every((l) => /^[A-Z]{2}$/.test(l.countryCode) && l.country && l.store && l.qty > 0)).toBe(true);
    // 새것과 중고는 다른 값, 배송지를 한국으로 거르면 먼 곳(미국 · 호주)은 빠진다
    const used = (await colourOf({ color: '70', cond: 'U' })).colour!;
    expect(used.cond).toBe('U'); expect(used.price).toMatchObject({ state: 'ok' }); if (used.price?.state === 'ok') expect(used.price.avg).toBeLessThan(c.price.avg);
    const kr = (await colourOf({ color: '70', ship: 'KR' })).colour!;
    expect(kr.shipTo).toBe('KR'); if (kr.sellers?.state !== 'ok') throw new Error('no kr sellers');
    expect(kr.sellers.lots.some((l) => l.countryCode === 'US' || l.countryCode === 'AU')).toBe(false); expect(kr.sellers.lots.length).toBeGreaterThan(0);
  });

  it('lists the sellers who ship to the person’s own country by default (profile country), and “Anywhere” only when they pick it', async () => {
    viewer.id = me; const o2 = o;
    await db.update(t.profiles).set({ country: 'KR' }).where(o2.eq(t.profiles.userId, me));
    try {
      const mine = (await colourOf({ color: '70' })).colour!; expect(mine.shipTo).toBe('KR');
      if (mine.sellers?.state !== 'ok') throw new Error('no sellers'); expect(mine.sellers.lots.some((l) => l.countryCode === 'US' || l.countryCode === 'AU')).toBe(false);
      const any = (await colourOf({ color: '70', ship: 'ANY' })).colour!; expect(any.shipTo).toBeNull();
      if (any.sellers?.state !== 'ok') throw new Error('no sellers'); expect(any.sellers.lots.some((l) => l.countryCode === 'US')).toBe(true);
      expect((await colourOf({ color: '70', ship: 'JP' })).colour!.shipTo).toBe('JP'); // 직접 고른 나라가 기본값보다 먼저
      viewer.id = ''; expect((await colourOf({ color: '70' })).colour!.shipTo).toBeNull(); // 방문자는 어디든 (어차피 가격도 안 본다)
    } finally { await db.update(t.profiles).set({ country: null }).where(o2.eq(t.profiles.userId, me)); }
  });

  it('says the daily lookup limit is used up (not “BrickLink didn’t answer”) when today’s budget is spent and nothing is stored', async () => {
    const price = await import('../src/lib/parts/part-price'); const { setBricklinkFetch } = await import('../src/lib/bricklink');
    let asked = 0; setBricklinkFetch((async () => { asked++; return new Response('{}', { status: 500 }); }) as unknown as typeof fetch);
    process.env.MARKET_DAILY_BUDGET = '0';
    try {
      expect(await price.partPrice('bricklink', 'KRW', '3023', 88, 'N')).toEqual({ state: 'limit' });
      await expect(price.partSellers('bricklink', 'KRW', '3023', 88, 'N', null)).rejects.toBeInstanceOf(price.BudgetUsedUp);
      expect(asked).toBe(0); // 한도를 넘으면 BrickLink에 묻지 않는다
    } finally { delete process.env.MARKET_DAILY_BUDGET; setBricklinkFetch(null); price.clearLotsCache(); }
  });

  it('has no picture or price for a colour that has no BrickLink match (the main colour 16), and ignores junk in the address', async () => {
    viewer.id = me;
    const r = await colourOf({ color: '16' }); expect(r.colour).toMatchObject({ code: 16, image: null, price: null, sellers: null });
    const j = (await colourOf({ color: '70', cond: 'zzz', ship: 'korea', cur: 'DOGE' })).colour!; expect(j).toMatchObject({ cond: 'N', shipTo: null });
    expect((await colourOf({ color: 'abc' })).colour).toBeNull(); // 색을 모르면 예전의 부품 소개
  });

  it('adds “in this work” when the parts list can be seen: colours used and how many, defaulting to the most used colour; a hidden parts list adds nothing', async () => {
    viewer.id = me;
    const r = await colourOf({ work: open });
    expect(r.work).toMatchObject({ id: open, colours: expect.arrayContaining([{ code: 70, name: 'Reddish Brown', rgb: '#5F3109', count: 3 }, { code: 4, name: 'Red', rgb: '#C91A09', count: 2 }]) });
    expect(r.colour).toMatchObject({ count: expect.any(Number) });
    const red = await colourOf({ work: open, color: '4' }); expect(red.colour).toMatchObject({ code: 4, count: 2 });
    const stray = await colourOf({ work: open, color: '999' }); expect(stray.colour!.code).toBe(r.work!.colours[0]!.code); // 작품에 없는 색을 달라고 하면 작품의 색으로
    viewer.id = '';
    expect((await colourOf({ work: hidden, color: '70' })).work).toBeNull();
    expect((await colourOf({ work: 'nope-nope' })).work).toBeNull();
  });
});
