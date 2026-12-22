// 마이그레이션 0070 (부품 가격의 새 기본, 데이터만): 옛 average가 lowest로 · 구매 목록의 used가 any로. 다른 시험이 같은 DB를 쓰므로 한 트랜잭션 안에서 행을 만들고 SQL을 돌린 뒤 되돌린다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const FILE = join(__dirname, '../../../packages/db/migrations/0070_price_defaults.sql');
describe.skipIf(!url)('migration 0070 price defaults', () => {
  it('moves saved average to lowest and used to any, leaves the rest, and can run twice', async () => {
    const o = await import('drizzle-orm'); const t = await import('@lefa/db'); const { db } = await import('../src/lib/db');
    const statements = readFileSync(FILE, 'utf8').split('--> statement-breakpoint').map((x) => x.trim()).filter((x) => x.replace(/^--.*$/gm, '').trim());
    expect(statements.length).toBe(4);
    const stamp = Date.now(); const ROLLBACK = new Error('rollback');
    let seen: Record<string, unknown> | null = null;
    await db.transaction(async (tx) => {
      const [u] = await tx.insert(t.users).values({ email: `m70-${stamp}@t.local`, passwordHash: 'x' }).returning(); await tx.insert(t.profiles).values({ userId: u!.id, displayName: 'M70' });
      const mk = async (n: number) => (await tx.insert(t.projects).values({ ownerId: u!.id, slug: `m70-${stamp}-${n}`, title: `M70 ${n}`, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!.id;
      const [pAvg, pLow, pNull, pUsed] = [await mk(1), await mk(2), await mk(3), await mk(4)];
      // 작품에 저장된 기준: average(0069가 넣은 것) · lowest(이미 새 기본) · 비어 있음. 상태 used는 CHECK 때문에 그대로 두고 읽는 쪽이 새것과 중고 포함으로 읽는다
      await tx.insert(t.workPricePlans).values([{ projectId: pAvg, cond: 'new', basis: 'average' }, { projectId: pLow, cond: 'new', basis: 'lowest' }, { projectId: pNull, cond: 'new', basis: null }, { projectId: pUsed, cond: 'used', basis: 'average' }]);
      const list = async (name: string, basis: 'average' | 'lowest' | null) => (await tx.insert(t.wantedLists).values({ ownerId: u!.id, name, basis }).returning())[0]!.id;
      const [lAvg, lNull] = [await list('m70 avg', 'average'), await list('m70 by hand', null)];
      await tx.insert(t.wantedLines).values([
        { listId: lAvg, part: '3001', color: 4, qty: 1, cond: 'used' }, { listId: lAvg, part: '3002', color: 4, qty: 1, cond: 'new' }, { listId: lAvg, part: '3003', color: 4, qty: 1, cond: 'any' }, { listId: lAvg, part: '3004', color: 4, qty: 1, cond: null },
        { listId: lNull, part: '3001', color: 4, qty: 1, cond: 'used' },
      ]);
      await tx.insert(t.wantedLineEdits).values([{ listId: lAvg, part: '3001', color: 4, condition: 'used' }, { listId: lAvg, part: '3002', color: 4, condition: 'new' }, { listId: lAvg, part: '3003', color: 4, condition: null }]);
      const snap = async () => ({
        works: (await tx.select({ id: t.workPricePlans.projectId, basis: t.workPricePlans.basis, cond: t.workPricePlans.cond }).from(t.workPricePlans).where(o.inArray(t.workPricePlans.projectId, [pAvg, pLow, pNull, pUsed]))).map((r) => `${[pAvg, pLow, pNull, pUsed].indexOf(r.id) + 1}:${r.basis}:${r.cond}`).sort(),
        lists: (await tx.select({ id: t.wantedLists.id, basis: t.wantedLists.basis }).from(t.wantedLists).where(o.inArray(t.wantedLists.id, [lAvg, lNull]))).map((r) => `${r.id === lAvg ? 'avg' : 'hand'}:${r.basis}`).sort(),
        lines: (await tx.select({ list: t.wantedLines.listId, part: t.wantedLines.part, cond: t.wantedLines.cond }).from(t.wantedLines).where(o.inArray(t.wantedLines.listId, [lAvg, lNull]))).map((r) => `${r.list === lAvg ? 'avg' : 'hand'}:${r.part}:${r.cond}`).sort(),
        edits: (await tx.select({ part: t.wantedLineEdits.part, c: t.wantedLineEdits.condition }).from(t.wantedLineEdits).where(o.eq(t.wantedLineEdits.listId, lAvg))).map((r) => `${r.part}:${r.c}`).sort(),
      });
      const before = await snap();
      expect(before.works.filter((x) => x.includes(':average:')).length).toBe(2); expect(before.lines.filter((x) => x.endsWith(':used')).length).toBe(2); expect(before.edits).toContain('3001:used');
      for (const q of statements) await tx.execute(o.sql.raw(q));
      const after = await snap();
      // 작품 기준: average → lowest, lowest · 비어 있음은 그대로. 저장된 상태(used 포함)는 건드리지 않는다
      expect(after.works).toEqual(['1:lowest:new', '2:lowest:new', '3:null:new', '4:lowest:used']);
      // 목록 기준: 작품에서 복사한 average → lowest, 직접 만든 목록(빈칸)은 그대로
      expect(after.lists).toEqual(['avg:lowest', 'hand:null']);
      // 줄: used → any (두 목록 모두), new · any · 빈칸은 그대로
      expect(after.lines).toEqual(['avg:3001:any', 'avg:3002:new', 'avg:3003:any', 'avg:3004:null', 'hand:3001:any']);
      expect(after.edits).toEqual(['3001:any', '3002:new', '3003:null']);
      // 두 번 돌려도 같다
      for (const q of statements) await tx.execute(o.sql.raw(q));
      expect(await snap()).toEqual(after);
      seen = { average: [before.works.filter((x) => x.includes(':average:')).length, after.works.filter((x) => x.includes(':average:')).length], used: [before.lines.filter((x) => x.endsWith(':used')).length, after.lines.filter((x) => x.endsWith(':used')).length] };
      throw ROLLBACK;
    }).catch((e) => { if (e !== ROLLBACK) throw e; });
    expect(seen).toEqual({ average: [2, 0], used: [2, 0] });
    // 되돌렸으니 이 시험의 행은 남지 않는다
    const left = await db.select({ id: t.users.id }).from(t.users).where(o.eq(t.users.email, `m70-${stamp}@t.local`));
    expect(left.length).toBe(0);
  });
});
