// 알림 화면: 모든 종류의 알림 문장이 한국어 · 일본어에서 영어 없이 나온다 (lefa_test DB, 서버가 만든 항목 → 웹의 문장)
import { beforeAll, describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { notificationText } from '../../web/src/lib/notification-text';

const url = process.env.DATABASE_URL_TEST;
// 웹 useT와 같은 규칙 (lib/i18n.tsx는 React라 여기서 못 읽는다)
const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s);
function makeT(lang: 'en' | 'ko' | 'ja') {
  const cat = lang === 'en' ? {} : CATALOGS[lang];
  const t = ((s: string, v?: Record<string, string | number>) => fill(cat[s] ?? s, v)) as Parameters<typeof notificationText>[1];
  t.ctx = (s, c, v) => fill(cat[`${s}|${c}`] ?? cat[s] ?? s, v);
  t.plural = (n, word, many) => (cat[`unit:${word}`] ? fill(cat[`unit:${word}`]!, { n }) : `${n} ${n === 1 ? word : many ?? `${word}s`}`);
  t.date = () => '2027-01-03';
  return t;
}
/** 사용자가 쓴 글 · 이름 · 제목은 모두 'zz'로 시작한다. 고유 이름과 함께 지우고 남은 영어를 찾는다 */
const leftover = (s: string) => s.replace(/zz\w*/g, '').replace(/Lefa|Founding Creators?|Studio|Instagram|Wanted List|PDF|₩/g, '').match(/[A-Za-z]{2,}/g) ?? [];
const render = (x: ReturnType<typeof notificationText>) => [x.line.replace(/<(\d)>.*?<\/\1>/g, (_, i: string) => x.bold[Number(i)] ?? ''), x.excerpt ?? '', x.action ?? ''].join(' | ');

describe.skipIf(!url)('notification sentences in ko and ja', () => {
  let items: Awaited<ReturnType<typeof import('../src/lib/queries/notifications')['notificationList']>> = [];
  let kinds: string[] = [];

  beforeAll(async () => {
    const t = await import('@lefa/db'); const { db } = await import('../src/lib/db'); const { notificationList } = await import('../src/lib/queries/notifications');
    kinds = t.notificationKind.enumValues;
    const stamp = Date.now();
    const [me, other, third] = await db.insert(t.users).values(['me', 'a', 'b'].map((n) => ({ email: `noti-${n}-${stamp}@t.local`, passwordHash: 'x' }))).returning();
    await db.insert(t.profiles).values([{ userId: other!.id, displayName: 'zzActor', handle: `zza${stamp}` }, { userId: third!.id, displayName: 'zzSecond', handle: `zzb${stamp}` }]);
    const [pr] = await db.insert(t.projects).values({ ownerId: me!.id, title: 'zzTower', slug: `zz-${stamp}`, status: 'published', publishedAt: new Date(), permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [po, po2] = await db.insert(t.posts).values([1, 2].map(() => ({ authorId: me!.id, kind: 'general' as const, body: 'zzPost', visibility: 'public' as const }))).returning();
    const project = { targetKind: 'project' as const, targetId: pr!.id }, post = { targetKind: 'post' as const, targetId: po!.id };
    const by = { actorId: other!.id };
    const mod = (action: 'hidden' | 'restored' | 'suspended' | 'unsuspended' | 'appeal_rejected', kind: 'post' | 'project' | 'comment' | 'user' | 'build' | 'link') =>
      ({ kind: 'moderation' as const, ...post, data: { moderation: { action, kind, title: 'zzThing', reason: 'Spam or advertising', message: 'zzWhy', until: '2027-01-03T00:00:00Z' } } });
    const founding = (action: 'received' | 'approved' | 'rejected' | 'duplicate' | 'granted' | 'revoked') => ({ kind: 'founding' as const, data: { founding: { action, message: 'zzNote' } } });
    const rows: Omit<typeof t.notifications.$inferInsert, 'userId'>[] = [
      { kind: 'like', ...post, ...by, data: {} }, { kind: 'like', ...post, actorId: third!.id, data: {} }, // 묶음: 외 1명
      { kind: 'like', targetKind: 'post', targetId: po2!.id, ...by, data: {} },
      { kind: 'comment', ...project, ...by, data: { excerpt: 'zzHello' } }, { kind: 'comment', ...post, ...by, data: {} },
      { kind: 'reply', ...project, ...by, data: {} }, { kind: 'annotation', ...project, ...by, data: { pin: 1 } }, { kind: 'resolved', ...project, ...by, data: {} },
      { kind: 'follow', ...by, data: {} }, { kind: 'project_update', ...project, ...by, data: {} },
      { kind: 'comment_like', ...project, ...by, data: {} },
      { kind: 'quote_ready', data: { listName: 'zzList', totalKrw: 1000, options: 2 } }, { kind: 'quote_rejected', data: { excerpt: 'zzNo' } },
      { kind: 'import_done', data: { jobTitle: 'zzJob', projects: 3, posts: 2, publicPosts: 2 } }, { kind: 'import_done', data: { projects: 1 } },
      { kind: 'import_done', data: { jobTitle: 'zzJob', posts: 2, publicPosts: 2 } }, { kind: 'import_done', data: { jobTitle: 'zzJob', projects: 1, failed: 2 } },
      { kind: 'import_failed', data: { jobTitle: 'zzJob', failed: 2 } }, { kind: 'import_failed', data: {} },
      { kind: 'support', data: { excerpt: 'zzAnswer' } },
      { kind: 'feedback', data: { excerpt: 'zzReply' } }, { kind: 'feedback', data: { excerpt: 'zzTitle', feedbackStatus: 'done' } },
      { kind: 'instructions_report', ...project, ...by, data: { guide: { reportKind: 'wrong_part', revision: 2, step: 3, pdfPage: 4 }, excerpt: 'zzReport' } },
      ...['acknowledged', 'fixed', 'declined', 'open'].map((status) => ({ kind: 'instructions_report_update' as const, ...project, ...by, data: { guide: { status, reportKind: 'unclear' } } })),
      { kind: 'build_record', ...project, ...by, data: {} },
      ...(['hidden', 'restored', 'appeal_rejected'] as const).flatMap((a) => (['post', 'project', 'comment', 'build', 'link'] as const).map((k) => mod(a, k))),
      mod('suspended', 'user'), mod('unsuspended', 'user'),
      ...(['received', 'approved', 'rejected', 'duplicate', 'granted', 'revoked'] as const).map(founding),
    ];
    await db.insert(t.notifications).values(rows.map((r) => ({ ...r, userId: me!.id })));
    const gone = { kind: 'comment' as const, targetKind: 'post' as const, targetId: me!.id, ...by, data: {}, userId: me!.id };
    await db.insert(t.notifications).values([gone, { ...gone, kind: 'like' }, { ...gone, kind: 'annotation' }]);
    items = await notificationList(me!.id, 200);
  });

  it('covers every notification kind', () => {
    expect([...new Set(items.map((i) => i.kind))].sort()).toEqual([...kinds].sort());
    expect(items.some((i) => i.others > 0)).toBe(true);
    expect(items.some((i) => i.unavailable)).toBe(true);
  });

  it('leaves no English in ko or ja', () => {
    for (const lang of ['ko', 'ja'] as const) {
      const t = makeT(lang);
      const leaks = items.map((n) => ({ kind: n.kind, text: render(notificationText(n, t)) })).filter((x) => leftover(x.text).length);
      expect(leaks, lang).toEqual([]);
    }
  });

  it('keeps the English sentences as they were', () => {
    const all = items.map((n) => render(notificationText(n, makeT('en'))));
    for (const s of ['zzActor started following you', 'zzActor commented on zzTower', 'and 1 other liked your post', 'Lefa finished your import “zzJob”', '3 project drafts · 2 posts published', 'Lefa hid your post “zzThing”', 'Your saved work zzTower was updated']) {
      expect(all.some((x) => x.includes(s)), s).toBe(true);
    }
  });
});
