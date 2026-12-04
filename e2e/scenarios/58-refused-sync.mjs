// PT05 거절된 Sync: Settings › Connections에서 만든 토큰으로 실제 Litor API(/api/litor/v1)를 부른다 —
// 오래된 base의 Sync → 409 base_conflict(응답은 그대로) → 편집기 Parts 탭의 "Someone was ahead" (기기 이름 · 시각) →
// 남의 작품 · 없는 작품에 Sync → 같은 404 → Settings › Connections의 "Not your project" (어느 작품 · 누구 것인지는 없다), 내 작품에는 없다 →
// axe(라이트 · 다크) → 휴대폰 390px → 닫기 · 받아들여진 Sync가 지운다
import { AxeBuilder } from '@axe-core/playwright';

const LDR = ['0 Refused sync', '0 Name: refused-sync.ldr', '0 Author: e2e', '', '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3004.dat', '1 4 0 -24 0 1 0 0 0 1 0 0 0 1 3022.dat', ''].join('\n');
const DEVICE = 'Litor on E2E desk';
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

export default {
  name: 'a refused Litor Sync shows as “Someone was ahead” on the Parts tab and “Not your project” in Settings › Connections',
  tags: ['parts', 'litor', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, artifacts }) {
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/58-${n}.png`, fullPage: true }); };
    // 1. Settings › Connections에서 토큰 (원문은 이때 한 번만 보인다)
    await p.goto(`${base}/settings/connections`, { waitUntil: 'networkidle' });
    await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await p.getByLabel('Token name').fill(DEVICE);
    await p.getByRole('button', { name: 'Create token' }).click();
    const token = (await p.locator('code.lf-code', { hasText: /^lefa_/ }).first().innerText({ timeout: 8000 })).trim();
    expect(/^lefa_[A-Za-z0-9_-]{20,}$/.test(token), 'no token was shown');
    const api = (path, init = {}) => p.request.fetch(`${base}/api/litor/v1${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
    const sync = (id, fields = {}) => api(`/projects/${id}/revisions`, { method: 'POST', multipart: { file: { name: 'refused-sync.ldr', mimeType: 'application/octet-stream', buffer: Buffer.from(LDR) }, ...fields } });

    // 2. Litor처럼: 작품을 만들고 v1(현재) · v2(Sync)
    const created = await api('/projects', { method: 'POST', data: { title: 'E2E Refused Sync' } });
    expect(created.status() === 201 || created.status() === 200, `creating the work answered ${created.status()}`);
    const id = (await created.json()).project.id;
    const v1 = await sync(id, { current: 'true' });
    expect(v1.status() === 202, `v1 answered ${v1.status()}`);
    const rid = (await v1.json()).revision.id;
    let status = '';
    for (let i = 0; i < 120 && !['ready', 'failed'].includes(status); i++) { status = (await (await api(`/projects/${id}/revisions?id=${rid}`)).json()).status; if (status !== 'ready') await p.waitForTimeout(500); }
    expect(status === 'ready', `v1 is ${status}`);
    expect((await sync(id, { base: '1' })).status() === 202, 'the v2 Sync from version 1 was refused');

    // 3. 다른 컴퓨터가 아직 v1에서 보낸 Sync → 409 base_conflict, 응답 모양은 계약 그대로
    const refused = await sync(id, { base: '1', label: 'from the old Mac' });
    expect(refused.status() === 409, `the stale Sync answered ${refused.status()}`);
    const body = await refused.json();
    expect(body.code === 'base_conflict' && body.conflict?.latest?.number === 2 && Object.keys(body).sort().join() === 'code,conflict,error', `the 409 body is ${JSON.stringify(body).slice(0, 300)}`);

    // 4. 편집기 Parts 탭 (PT05): Someone was ahead
    const editor = `${base}/studio/projects/${id}`;
    await p.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    const panel = p.locator('#se-panel-parts');
    const card = panel.getByRole('region', { name: 'Someone was ahead' });
    await card.waitFor({ timeout: 8000 });
    await card.getByText('Litor sent changes made from version 1').waitFor();
    await card.getByText('Version 2 is newer, so nothing was replaced. In Litor, sync again to get version 2 first, or send yours as a new version.').waitFor();
    await card.getByText(new RegExp(`^From ${DEVICE} · `)).waitFor();
    await card.getByRole('button', { name: 'Open in Litor' }).waitFor(); // 아직 "Coming with Litor"
    expect(!(await p.getByRole('region', { name: 'Not your project' }).count()), 'the Parts tab shows the account’s “Not your project”');
    await shot(p, 'parts');

    // 5. 남의 작품 · 없는 작품에 Sync → 같은 404 · 기록은 내 계정에만 (작품 이름 · 주인 없이)
    await p.goto(`${base}/search?q=Himeji`, { waitUntil: 'networkidle' });
    const theirs = (await p.locator('a[href^="/projects/"]', { hasText: 'Himeji Castle' }).first().getAttribute('href'))?.match(UUID)?.[0];
    expect(theirs && theirs !== id, 'no seeded work to try');
    const a = await sync(theirs, { base: '1' }); const missing = await sync('00000000-0000-4000-8000-000000000000', { base: '1' });
    expect(a.status() === 404 && missing.status() === 404, `the other work answered ${a.status()}, the missing one ${missing.status()}`);
    expect(JSON.stringify(await a.json()) === JSON.stringify(await missing.json()), 'another account’s work and a missing one answer differently');
    await p.goto(`${base}/settings/connections`, { waitUntil: 'networkidle' });
    const nyp = p.getByRole('region', { name: 'Not your project' });
    await nyp.waitFor({ timeout: 8000 });
    await nyp.getByText('A Litor project isn’t in this account').waitFor();
    await nyp.getByText(new RegExp(`^${DEVICE} tried to sync it on .+ It belongs to another account, or it was deleted\\.`)).waitFor();
    expect(!/Himeji|@/.test(await nyp.innerText()), 'Not your project names the work or its owner');
    await shot(p, 'connections');
    // 그 작품의 주인은 아무것도 보지 않는다 — 이 계정의 Parts 탭(내 작품)도 그대로 base_conflict만
    await p.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    expect(!(await p.getByRole('region', { name: 'Not your project' }).count()), 'Not your project leaked onto the Parts tab');

    // 6. axe: Parts 탭 카드 · Connections (라이트 · 다크)
    const storageState = await p.context().storageState();
    const problems = [];
    for (const theme of ['light', 'dark']) {
      const ctx = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
      await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
      const q = await ctx.newPage();
      for (const [path, where] of [[`/studio/projects/${id}?tab=parts`, 'editor parts'], ['/settings/connections', 'connections']]) {
        await q.goto(base + path, { waitUntil: 'networkidle' }); await q.waitForSelector('html[data-hydrated]', { state: 'attached' });
        const r = await new AxeBuilder({ page: q }).withTags(['wcag2a', 'wcag2aa']).analyze();
        for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`${theme} ${where}: ${v.id} × ${v.nodes.length} — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
      }
      await ctx.close();
    }
    if (process.env.E2E_A11Y_REPORT === '1') console.log(problems.join('\n'));
    expect(!problems.length, `accessibility problems:\n${problems.join('\n')}`);

    // 7. 휴대폰 390px (PTM01): 카드가 보이고 넘치지 않는다
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = await phone.newPage();
    for (const [path, region] of [[`/studio/projects/${id}?tab=parts`, 'Someone was ahead'], ['/settings/connections', 'Not your project']]) {
      await m.goto(base + path, { waitUntil: 'networkidle' }); await m.waitForSelector('html[data-hydrated]', { state: 'attached' });
      const r = m.getByRole('region', { name: region });
      await r.waitFor({ timeout: 8000 });
      expect(await r.isVisible(), `${region} is hidden on a phone`);
      const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over <= 1, `${path} is ${over}px wider than a phone`);
      if (path.includes('parts')) await shot(m, 'mobile-parts');
    }
    await phone.close();

    // 8. Connections에서 닫는다 → 사라진다
    await p.goto(`${base}/settings/connections`, { waitUntil: 'networkidle' });
    await p.getByRole('region', { name: 'Not your project' }).getByRole('button', { name: 'Dismiss' }).click();
    await p.getByRole('region', { name: 'Not your project' }).waitFor({ state: 'detached', timeout: 8000 });

    // 9. Parts 탭: 닫기 → 사라진다. 다시 거절된 뒤 받아들여진 Sync → 사라진다
    await p.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    await p.waitForSelector('html[data-hydrated]', { state: 'attached' });
    await card.getByRole('button', { name: 'Dismiss' }).click();
    await card.waitFor({ state: 'detached', timeout: 8000 });
    expect((await sync(id, { base: '1' })).status() === 409, 'the second stale Sync was not refused');
    await p.reload({ waitUntil: 'networkidle' });
    await card.waitFor({ timeout: 8000 });
    expect((await sync(id, { base: '2' })).status() === 202, 'the Sync from version 2 was refused');
    await p.reload({ waitUntil: 'networkidle' });
    await panel.waitFor();
    expect(!(await card.count()), 'an accepted Sync did not clear “Someone was ahead”');
  },
};
