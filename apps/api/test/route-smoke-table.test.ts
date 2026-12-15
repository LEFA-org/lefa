// 모든 화면 훑기(e2e/scenarios/160-route-smoke)의 표가 라우터와 맞는지 — 브라우저 없이.
// 라우터(apps/web/src/routes.ts)의 모든 화면은 표(ROUTES)에 있거나, EXCLUDED에 이유와 함께 적혀 있어야 한다. 새 화면을 더하고 둘 다 안 하면 여기서 실패한다
import { describe, expect, it } from 'vitest';
// @ts-expect-error — 브라우저 E2E와 같이 쓰는 .mjs (타입 선언 없음)
import { EXCLUDED, KNOWN_FAILING, ROUTES, flattenRoutes, routerPatterns } from '../../../e2e/route-smoke-table.mjs';

type Entry = { pattern: string; kind: string; url: unknown };
const table = ROUTES as Entry[];
const excluded = EXCLUDED as Record<string, string>;
const known = KNOWN_FAILING as Record<string, { reason: string; problem: RegExp }>;

describe('route smoke table', () => {
  it('finds the router’s screens', async () => {
    const found = (await routerPatterns()) as { pattern: string }[];
    // 레이아웃(자식이 있는 route)은 화면이 아니라 세지 않는다 — 터무니없이 적으면 라우터를 못 읽은 것
    expect(found.length).toBeGreaterThan(80);
    expect(found.map((r) => r.pattern)).toContain('/studio');
    expect(new Set(found.map((r) => r.pattern)).size).toBe(found.length);
  });

  it('has every router screen in the table or in EXCLUDED with a reason', async () => {
    const found = ((await routerPatterns()) as { pattern: string }[]).map((r) => r.pattern);
    const tabled = new Set(table.map((r) => r.pattern));
    const missing = found.filter((p) => !tabled.has(p) && !(p in excluded));
    expect(missing, `add these routes to ROUTES (or EXCLUDED with a reason) in e2e/route-smoke-table.mjs: ${missing.join(', ')}`).toEqual([]);
  });

  it('has no table row for a screen the router no longer has', async () => {
    const found = new Set(((await routerPatterns()) as { pattern: string }[]).map((r) => r.pattern));
    const stale = [...table.map((r) => r.pattern), ...Object.keys(excluded)].filter((p) => !found.has(p));
    expect(stale, `these are not routes anymore: ${stale.join(', ')}`).toEqual([]);
  });

  it('lists a screen once, and never in both the table and EXCLUDED', () => {
    const patterns = table.map((r) => r.pattern);
    expect(patterns.filter((p, i) => patterns.indexOf(p) !== i)).toEqual([]);
    expect(patterns.filter((p) => p in excluded)).toEqual([]);
  });

  it('gives every exclusion and known failure a real reason', () => {
    for (const [k, why] of Object.entries(excluded)) expect(why.trim().length, `${k} needs a reason`).toBeGreaterThanOrEqual(10);
    for (const [k, v] of Object.entries(known)) { expect(v.reason.trim().length, `${k} needs a reason`).toBeGreaterThanOrEqual(10); expect(v.problem, `${k} needs the problem it stands for`).toBeInstanceOf(RegExp); }
    for (const k of Object.keys(known)) expect(k, 'KNOWN_FAILING keys look like "<pattern> @ <state>"').toMatch(/^\/\S* @ (anon|member|creator|staff|shared)$/);
  });

  it('only uses kinds the scenario knows', () => {
    for (const r of table) expect(['public', 'member', 'creator', 'staff'], r.pattern).toContain(r.kind);
  });

  it('turns router config into full patterns (layouts add their path, pathless layouts do not)', () => {
    const cfg = [
      { file: 'a.tsx', path: 'a' },
      { file: 'layout.tsx', children: [{ file: 'idx.tsx', index: true }, { file: 'b.tsx', path: 'b/:id' }] },
      { file: 'ops.tsx', path: 'ops', children: [{ file: 'ops-index.tsx', index: true }, { file: 'ops-x.tsx', path: 'x' }] },
      { file: 'last.tsx', path: '*' },
    ];
    expect((flattenRoutes(cfg) as { pattern: string }[]).map((r) => r.pattern)).toEqual(['/a', '/', '/b/:id', '/ops', '/ops/x', '/*']);
  });
});
