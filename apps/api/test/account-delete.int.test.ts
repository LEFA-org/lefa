// 02-07 · 회원 탈퇴: 올린 것 · 로그인은 지우고, 남의 답글은 이어지고, 주문은 가린 채 남는다 (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('deleting an account', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let del: typeof import('../src/lib/account-delete'); let auth: typeof import('../src/lib/auth');
  let storage: typeof import('../src/lib/storage');
  const stamp = Date.now();

  const person = async (name: string, password = 'pass1234') => {
    const [u] = await db.insert(t.users).values({ email: `del-${name}-${stamp}@t.local`, passwordHash: await auth.hashPassword(password) }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `${name}_${stamp % 100000}`, bio: 'I build' });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, email: u!.email, cookie };
  };
  const order = async (buyerId: string, state: 'delivered' | 'awaiting_payment' | 'paid') => {
    const [q] = await db.insert(t.purchaseQuotes).values({ userId: buyerId, status: 'converted' }).returning();
    const [x] = await db.insert(t.customerOrders).values({ orderNo: `LF-${randomBytes(4).toString('hex')}`, buyerId, quoteId: q!.id, state, partsKrw: 1000, shippingKrw: 3000, totalKrw: 4000,
      termsVersion: 't1', seller: {}, shipName: 'Ana Kim', shipPhone: '010-1234-5678', shipAddress: 'Seoul 123' }).returning();
    return x!;
  };
  const rpc = async (cookie: string, fn: string, args: unknown[]) => {
    const r = await app.request(`http://lefa.local/api/rpc/settings/${fn}`, { method: 'POST', body: wire.encode(args), headers: { cookie: `lefa_session=${cookie}`, 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any }>(await r.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-del-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); del = await import('../src/lib/account-delete'); auth = await import('../src/lib/auth'); storage = await import('../src/lib/storage');
  });

  it('refuses while a paid order is on its way, and changes nothing', async () => {
    const ana = await person('waiting');
    const paid = await order(ana.id, 'paid');
    expect(await rpc(ana.cookie, 'deleteMyAccount', ['pass1234', true])).toMatchObject({ activeOrder: { id: paid.id } });
    const [u] = await db.select().from(t.users).where(o.eq(t.users.id, ana.id));
    expect(u!.deletedAt).toBeNull(); expect(u!.email).toBe(ana.email);
  });

  it('asks for the password (or DELETE for Google-only) and the kept-copy box', async () => {
    const ana = await person('careful');
    expect(await rpc(ana.cookie, 'deleteMyAccount', ['wrong', true])).toMatchObject({ error: 'That password is wrong.' });
    expect(await rpc(ana.cookie, 'deleteMyAccount', ['pass1234', false])).toMatchObject({ error: expect.stringMatching(/downloaded/) });
    const google = await person('googler');
    await db.update(t.users).set({ passwordHash: `google$${randomBytes(8).toString('hex')}`, googleSub: `sub-${stamp}` }).where(o.eq(t.users.id, google.id));
    expect(await rpc(google.cookie, 'deleteMyAccount', ['delete', true])).toMatchObject({ error: 'Type DELETE to confirm.' });
    expect(await rpc(google.cookie, 'deleteMyAccount', ['DELETE', true])).toMatchObject({ ok: true });
    const [g] = await db.select().from(t.users).where(o.eq(t.users.id, google.id));
    expect(g!.googleSub).toBeNull(); expect(g!.deletedAt).not.toBeNull();
  });

  it('hides the public collections of an account that was deleted before collections were removed with it', async () => {
    const old = await person('longgone');
    const [c] = await db.insert(t.collections).values({ ownerId: old.id, name: 'Left behind', visibility: 'public' }).returning();
    await db.update(t.users).set({ deletedAt: new Date() }).where(o.eq(t.users.id, old.id));
    const q = new URLSearchParams({ __p: JSON.stringify({ id: c!.id }), __path: `/collections/${c!.id}` });
    expect(wire.decode<{ notFound?: boolean }>(await (await app.request(`http://lefa.local/api/load/collection?${q}`)).text())).toMatchObject({ notFound: true });
  });

  it('removes what they shared and their login, keeps threads and hides order details', async () => {
    const ana = await person('leaving'); const ben = await person('staying');
    const token = await (await import('../src/lib/tokens')).createToken(ana.id, 'Litor on Ana');
    const key = `media/${ana.id}/photo.jpg`; await storage.put(key, Buffer.from('jpeg'));
    const [m] = await db.insert(t.media).values({ ownerId: ana.id, kind: 'image', storageKey: key, mime: 'image/jpeg', bytes: 4 }).returning();
    const [p] = await db.insert(t.projects).values({ ownerId: ana.id, title: 'Elephant', slug: `el-${stamp}`, status: 'published', coverMediaId: m!.id, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [benP] = await db.insert(t.projects).values({ ownerId: ben.id, title: 'Castle', slug: `ca-${stamp}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [onAna] = await db.insert(t.comments).values({ authorId: ben.id, targetKind: 'project', targetId: p!.id, body: 'Nice' }).returning();
    const [anaSays] = await db.insert(t.comments).values({ authorId: ana.id, targetKind: 'project', targetId: benP!.id, body: 'What scale?' }).returning();
    const [reply] = await db.insert(t.comments).values({ authorId: ben.id, targetKind: 'project', targetId: benP!.id, parentId: anaSays!.id, body: 'Minifig scale' }).returning();
    await db.insert(t.follows).values([{ followerId: ana.id, followeeId: ben.id }, { followerId: ben.id, followeeId: ana.id }]);
    await db.insert(t.saves).values({ userId: ben.id, targetKind: 'project', targetId: p!.id });
    await db.insert(t.wantedLists).values({ ownerId: ana.id, name: 'Wheels' });
    // 올린 Instagram 압축과 거기서 꺼낸 사진
    const [job] = await db.insert(t.importJobs).values({ userId: ana.id, source: 'instagram', title: 'Instagram', stats: { archives: [] } }).returning();
    const archive = `imports/${job!.id}/archive-1.zip`; await storage.put(archive, Buffer.from('PK dms inside'));
    const pulled = `media/imports/${job!.id}/a.jpg`; await storage.put(pulled, Buffer.from('jpeg'));
    const done = await order(ana.id, 'delivered'); const unpaid = await order(ana.id, 'awaiting_payment');
    // 갤러리 동영상과 그 포스터 (0052)
    const clip = `media/${ana.id}/clip.mp4`; await storage.put(clip, Buffer.from('mp4'));
    const still = `media/${ana.id}/clip-poster.png`; await storage.put(still, Buffer.from('png'));
    const [poster] = await db.insert(t.media).values({ ownerId: ana.id, kind: 'image', storageKey: still, mime: 'image/png', bytes: 3 }).returning();
    await db.insert(t.media).values({ ownerId: ana.id, kind: 'video', storageKey: clip, mime: 'video/mp4', bytes: 3, posterMediaId: poster!.id });
    // Media Lab 이미지 프로젝트 (kind image, 0065): 영상 프로젝트와 같이 계정과 함께 지워진다
    const [imgProject] = await db.insert(t.mediaProjects).values({ ownerId: ana.id, title: 'Still', aspect: '4:5', durationS: 3, template: 'blank', sourceKind: 'photos', kind: 'image' }).returning();
    // 내 초대 링크 · 내가 남의 초대 링크로 가입한 기록 (0051)
    const [mine] = await db.insert(t.inviteLinks).values({ ownerId: ana.id, code: randomBytes(5).toString('hex'), name: 'Club', expiresAt: new Date(Date.now() + 86_400_000) }).returning();
    const [bens] = await db.insert(t.inviteLinks).values({ ownerId: ben.id, code: randomBytes(5).toString('hex'), name: 'Forum', expiresAt: new Date(Date.now() + 86_400_000) }).returning();
    await db.insert(t.inviteSignups).values({ userId: ana.id, inviteId: bens!.id, day: '2026-12-01', visitor: `del-${stamp}` });
    // 거절된 Sync: 내 작품에 붙은 것 · 계정에 붙은 것 (0053)
    await db.insert(t.refusedSyncs).values([{ userId: ana.id, projectId: p!.id, reason: 'base_conflict', base: 1, latest: 2, device: 'Litor on Ana' },
      { userId: ana.id, reason: 'not_found', device: 'Litor on Ana' }]);
    // Media Lab 퍼널 이벤트 (0059): 내가 한 일은 지우고, 남이 내 작품을 본 조회 같은 것은 이 단계에서 건드리지 않는다
    await db.insert(t.analyticsEvents).values([{ kind: 'media_opened', ownerId: ana.id, day: '2026-12-01', visitor: `del-mo-${stamp}` }, { kind: 'render_failed', ownerId: ana.id, day: '2026-12-01', detail: 'render_oom', client: 'phone-safari' },
      { kind: 'media_opened', ownerId: ben.id, day: '2026-12-01', visitor: `del-mo-ben-${stamp}` }]);
    // 영상 엔딩의 짧은 주소 (ML-106): 내 것은 지우고 남의 것은 남는다
    const { newSlug } = await import('../src/lib/short-links');
    await db.insert(t.shortLinks).values([{ slug: newSlug(7), workId: p!.id, ownerId: ana.id }, { slug: newSlug(7), workId: benP!.id, ownerId: ben.id },
      { slug: newSlug(7), targetKind: 'profile', targetId: ana.id, ownerId: ana.id }]);
    // 창작자 공간 (0076): 내 포트폴리오 · 시리즈 · 전시는 지우고, 남의 것은 남되 내 작품 줄만 빠진다
    const content = { tagline: '', philosophy: '', interests: [], startPoint: null, featuredIds: [], sections: [] };
    await db.insert(t.portfolios).values([{ userId: ana.id, draft: content, published: content }, { userId: ben.id, draft: content }]);
    const [anaSeries] = await db.insert(t.series).values({ ownerId: ana.id, title: 'Mine', visibility: 'public' }).returning();
    const [benSeries] = await db.insert(t.series).values({ ownerId: ben.id, title: 'Theirs' }).returning();
    await db.insert(t.seriesWorks).values([{ seriesId: anaSeries!.id, projectId: benP!.id, position: 0 }, { seriesId: benSeries!.id, projectId: p!.id, position: 0 }]);
    const [anaShow] = await db.insert(t.exhibitions).values({ ownerId: ana.id, title: 'My show' }).returning();
    const [benShow] = await db.insert(t.exhibitions).values({ ownerId: ben.id, title: 'Their show' }).returning();
    await db.insert(t.workStories).values([{ workId: p!.id, draft: { blocks: [] }, version: 1 }, { workId: benP!.id, draft: { blocks: [] }, version: 1 }]);
    await db.insert(t.exhibits).values([{ exhibitionId: anaShow!.id, projectId: benP!.id, position: 0 }, { exhibitionId: benShow!.id, projectId: p!.id, position: 0 }]);

    // 내 작품 집계: 개인정보 화면이 지운다고 말하는 것 — Media Lab 밖의 이벤트(작품 조회 · 공유)와 예전 조회 수(page_views)도. 남의 것은 남는다
    await db.insert(t.analyticsEvents).values([{ kind: 'work_view', targetKind: 'project', targetId: p!.id, ownerId: ana.id, day: '2026-12-01', visitor: `del-wv-${stamp}` },
      { kind: 'share_clicked', targetKind: 'project', targetId: p!.id, ownerId: ana.id, day: '2026-12-01', visitor: `del-sh-${stamp}` },
      { kind: 'work_view', targetKind: 'project', targetId: benP!.id, ownerId: ben.id, day: '2026-12-01', visitor: `del-wv-ben-${stamp}` }]);
    await db.insert(t.pageViews).values([{ targetKind: 'project', targetId: p!.id, ownerId: ana.id, day: '2026-12-01', visitor: `del-pv-${stamp}` },
      { targetKind: 'project', targetId: benP!.id, ownerId: ben.id, day: '2026-12-01', visitor: `del-pv-ben-${stamp}` }]);
    // 내 컬렉션(공개)과 남의 컬렉션
    const [anaCol] = await db.insert(t.collections).values({ ownerId: ana.id, name: 'Castles', visibility: 'public' }).returning();
    const [benCol] = await db.insert(t.collections).values({ ownerId: ben.id, name: 'Animals', visibility: 'public' }).returning();
    await db.insert(t.collectionItems).values([{ collectionId: anaCol!.id, projectId: benP!.id }, { collectionId: benCol!.id, projectId: p!.id }]);
    await db.update(t.profiles).set({ collectionOrder: [anaCol!.id] }).where(o.eq(t.profiles.userId, ana.id));
    const shownCollection = async (id: string) => {
      const q = new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/collections/${id}` });
      return wire.decode<{ notFound?: boolean }>(await (await app.request(`http://lefa.local/api/load/collection?${q}`)).text()).notFound !== true;
    };
    expect(await shownCollection(anaCol!.id)).toBe(true);

    expect(await rpc(ana.cookie, 'deleteMyAccount', ['pass1234', true])).toMatchObject({ ok: true });

    expect(await shownCollection(anaCol!.id)).toBe(false);
    expect(await shownCollection(benCol!.id)).toBe(true);
    expect(await db.select().from(t.collections).where(o.eq(t.collections.ownerId, ana.id))).toHaveLength(0);
    expect(await db.select().from(t.collectionItems).where(o.eq(t.collectionItems.collectionId, anaCol!.id))).toHaveLength(0);
    for (const [table, col] of [[t.analyticsEvents, t.analyticsEvents.ownerId], [t.pageViews, t.pageViews.ownerId]] as const) {
      expect(await db.select().from(table).where(o.eq(col, ana.id))).toHaveLength(0);
      expect((await db.select().from(table).where(o.eq(col, ben.id))).length).toBeGreaterThan(0);
    }

    const [u] = await db.select().from(t.users).where(o.eq(t.users.id, ana.id));
    expect(u!.deletedAt).not.toBeNull(); expect(u!.email).not.toBe(ana.email);
    const [pf] = await db.select().from(t.profiles).where(o.eq(t.profiles.userId, ana.id));
    expect(pf).toMatchObject({ displayName: 'Deleted account', handle: null, bio: '' });
    for (const [table, col] of [[t.sessions, t.sessions.userId], [t.apiTokens, t.apiTokens.userId], [t.media, t.media.ownerId], [t.projects, t.projects.ownerId], [t.mediaProjects, t.mediaProjects.ownerId], [t.wantedLists, t.wantedLists.ownerId]] as const) {
      expect(await db.select().from(table).where(o.eq(col, ana.id)), String(col.name)).toHaveLength(0);
    }
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, imgProject!.id))).toHaveLength(0);
    expect(await db.select().from(t.follows).where(o.or(o.eq(t.follows.followerId, ana.id), o.eq(t.follows.followeeId, ana.id)))).toHaveLength(0);
    expect(await db.select().from(t.saves).where(o.eq(t.saves.targetId, p!.id))).toHaveLength(0);
    expect(await db.select().from(t.comments).where(o.eq(t.comments.id, onAna!.id))).toHaveLength(0); // 지운 작품에 달린 댓글
    const [said] = await db.select().from(t.comments).where(o.eq(t.comments.id, anaSays!.id));
    expect(said).toMatchObject({ body: '' }); expect(said!.deletedAt).not.toBeNull();
    expect(await db.select().from(t.comments).where(o.eq(t.comments.id, reply!.id))).toHaveLength(1); // 남의 답글은 남는다
    expect(await storage.exists(key)).toBeNull();
    expect(await storage.exists(archive)).toBeNull(); // 압축도 남지 않는다
    expect(await storage.exists(pulled)).toBeNull();
    expect(await storage.exists(clip)).toBeNull(); expect(await storage.exists(still)).toBeNull(); // 동영상 · 포스터
    expect(await db.select().from(t.inviteLinks).where(o.eq(t.inviteLinks.id, mine!.id))).toHaveLength(0);
    expect(await db.select().from(t.inviteSignups).where(o.eq(t.inviteSignups.userId, ana.id))).toHaveLength(0);
    expect(await db.select().from(t.inviteLinks).where(o.eq(t.inviteLinks.id, bens!.id))).toHaveLength(1); // 남의 링크는 남는다
    expect(await db.select().from(t.refusedSyncs).where(o.eq(t.refusedSyncs.userId, ana.id))).toHaveLength(0);
    const mediaEvents = (id: string) => db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.ownerId, id), o.inArray(t.analyticsEvents.kind, [...t.MEDIA_LAB_EVENT_KINDS])));
    expect(await mediaEvents(ana.id)).toHaveLength(0);
    expect(await mediaEvents(ben.id)).toHaveLength(1);
    expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.ownerId, ana.id))).toHaveLength(0);
    expect(await db.select().from(t.shortLinks).where(o.eq(t.shortLinks.ownerId, ben.id))).toHaveLength(1);
    expect(await db.select().from(t.workStories).where(o.eq(t.workStories.workId, p!.id))).toHaveLength(0);
    expect(await db.select().from(t.workStories).where(o.eq(t.workStories.workId, benP!.id))).toHaveLength(1);
    for (const [table, col] of [[t.portfolios, t.portfolios.userId], [t.series, t.series.ownerId], [t.exhibitions, t.exhibitions.ownerId]] as const) {
      expect(await db.select().from(table).where(o.eq(col, ana.id))).toHaveLength(0);
      expect(await db.select().from(table).where(o.eq(col, ben.id))).toHaveLength(1);
    }
    expect(await db.select().from(t.seriesWorks).where(o.inArray(t.seriesWorks.seriesId, [anaSeries!.id, benSeries!.id]))).toHaveLength(0);
    expect(await db.select().from(t.exhibits).where(o.inArray(t.exhibits.exhibitionId, [anaShow!.id, benShow!.id]))).toHaveLength(0);
    // 주문: 남지만 받는 사람 · 연락처 · 주소는 가린다. 결제 전 주문은 취소
    const orders = await db.select().from(t.customerOrders).where(o.eq(t.customerOrders.buyerId, ana.id));
    expect(orders.find((x) => x.id === done.id)).toMatchObject({ state: 'delivered', shipName: 'Deleted account', shipPhone: '', shipAddress: '', totalKrw: 4000 });
    expect(orders.find((x) => x.id === unpaid.id)!.state).toBe('cancelled');
    // 로그인 · 토큰은 더는 통하지 않고, 같은 메일로 다시 가입할 수 있다
    expect((await app.request('http://lefa.local/api/litor/v1/me', { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
    await db.insert(t.users).values({ email: ana.email, passwordHash: 'x' });
    expect(await del.activeOrder(ana.id)).toBeNull();
  });
});
