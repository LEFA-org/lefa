// @핸들: 가입 때 정한다 — 규칙 · 예약어 · 중복(대소문자 무시)을 서버가 막고, 같은 핸들을 동시에 가져가면 한 사람만 만들어진다 (lefa_test DB)
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('handles', () => {
  let h: typeof import('../src/lib/handles'); let rules: typeof import('../src/lib/handle-rules'); let eq: typeof import('drizzle-orm')['eq'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  const stamp = Date.now().toString(36);
  const user = async (handle: string | null) => {
    const [u] = await db.insert(t.users).values({ email: `h-${stamp}-${Math.random().toString(36).slice(2, 7)}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'H', handle });
    return u!.id;
  };

  beforeAll(async () => { ({ eq } = await import('drizzle-orm')); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); h = await import('../src/lib/handles'); rules = await import('../src/lib/handle-rules'); });

  it('applies the rules and reserved words', () => {
    expect(rules.handleProblem('')).toBe('Pick a handle.');
    expect(rules.handleProblem('ab')).toBe(rules.HANDLE_RULE);
    expect(rules.handleProblem('has space')).toBe(rules.HANDLE_RULE);
    expect(rules.handleProblem('한글핸들')).toBe(rules.HANDLE_RULE);
    expect(rules.handleProblem('admin')).toBe('That handle can’t be used. Try another one.');
    expect(rules.handleProblem('brick_fan_9')).toBeNull();
    expect(rules.cleanHandle('  @Brick_Fan ')).toBe('brick_fan');
  });
  it('suggests a handle from a name, or from the email when the name has no letters', () => {
    expect(rules.handleBase('Robin Builder')).toBe('robin_builder');
    expect(rules.handleBase('Zoë Müller')).toBe('zoe_muller');
    expect(rules.handleBase('신유준', 'shin.yujun@x.com')).toBe('shin_yujun');
    expect(rules.handleBase('신유준', '')).toBe('');
  });
  it('says a taken handle is taken whatever the case, and offers a free one', async () => {
    const mine = `taken_${stamp}`; await user(mine);
    const c = await h.checkHandle(mine.toUpperCase());
    expect(c).toMatchObject({ ok: false, error: `@${mine} is taken.` });
    expect((c as { suggestion?: string }).suggestion).toBe(`${mine}2`);
    expect(await h.checkHandle(`free_${stamp}`)).toEqual({ ok: true, handle: `free_${stamp}` });
  });
  it('lets a person keep their own handle when saving', async () => {
    const mine = `keep_${stamp}`; const id = await user(mine);
    expect(await h.checkHandle(mine, id)).toEqual({ ok: true, handle: mine });
  });
  it('reserves the official account handles for new picks, but the account that already has one keeps it', async () => {
    for (const r of ['samples', 'lefa_samples', 'lefa', 'official', 'staff']) expect(rules.handleProblem(r), r).toBe('That handle can’t be used. Try another one.');
    expect(rules.handleProblem('lefa-samples')).toBe(rules.HANDLE_RULE); // 하이픈은 규칙에서 이미 막힌다
    const someone = await user(`other_${stamp}`);
    expect(await h.checkHandle('samples')).toEqual({ ok: false, error: 'That handle can’t be used. Try another one.' });
    expect(await h.checkHandle('samples', someone)).toEqual({ ok: false, error: 'That handle can’t be used. Try another one.' });
    // 예약하기 전에 만든 공식 계정: 대문자로 보내도 프로필 저장은 그대로 된다
    const [row] = await db.select({ id: t.profiles.userId }).from(t.profiles).where(eq(t.profiles.handle, 'samples'));
    const owner = row?.id ?? await user('samples');
    expect(await h.checkHandle('@Samples', owner)).toEqual({ ok: true, handle: 'samples' });
  });
  it('lets only one of two people have a handle at the same time', async () => {
    const same = `race_${stamp}`; const a = await user(null), b = await user(null);
    const set = (id: string) => db.update(t.profiles).set({ handle: same }).where(eq(t.profiles.userId, id));
    const r = await Promise.allSettled([set(a), set(b)]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const lost = r.find((x) => x.status === 'rejected') as PromiseRejectedResult;
    expect(h.isHandleConflict(lost.reason)).toBe(true);
  });
  it('freeHandle never returns a reserved or taken one', async () => {
    await user(`stem_${stamp}`); await user(`stem_${stamp}2`);
    expect(await h.freeHandle(`stem_${stamp}`)).toBe(`stem_${stamp}3`);
    expect(await h.freeHandle('admin')).not.toBe('admin');
    expect(rules.handleProblem(await h.freeHandle('ab'))).toBeNull();
  });
});
