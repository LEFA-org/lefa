// 04-04 · 04-03: 저장 안 한 변경이 있으면 다른 화면으로 가기 전에 묻는다(프로젝트 · 게시물 편집기) →
// Buildable을 고르면 남에게 Buildable로 보이는 데 무엇이 빠졌는지 체크리스트
import { createWork, editorTab, saveWork } from '../lib.mjs';
export default {
  name: 'leaving an editor with unsaved changes asks first, and Buildable shows what it still needs',
  tags: ['studio', 'unsaved', 'buildable'],
  async run({ p, b, base, artifacts, expect, errors }) {
    const shots = async (path, name) => {
      if (process.env.E2E_SHOTS !== '1') return;
      const storageState = await p.context().storageState();
      for (const mobile of [false, true]) for (const theme of ['light', 'dark']) {
        const ctx = await b.newContext({ storageState, ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) });
        await ctx.addCookies([{ name: 'lefa_theme', value: theme, url: base }]);
        const q = await ctx.newPage(); const errors = [];
        q.on('pageerror', (e) => errors.push(e.message));
        await q.goto(base + path, { waitUntil: 'networkidle' });
        await q.getByRole('status', { name: 'Buildable checklist' }).scrollIntoViewIfNeeded().catch(() => {});
        await q.screenshot({ path: `${artifacts}/28-${name}-${mobile ? 'mobile' : 'desktop'}-${theme}.png` });
        expect(!errors.length, `page errors on ${path}: ${errors.join('; ')}`);
        await ctx.close();
      }
    };
    const leaveDialog = () => p.getByRole('dialog', { name: 'Leave without saving?' });

    // 프로젝트 편집기
    // 새 작품은 사진·3D 탭에 내린다 (Studio IA v2) — 제목 칸은 Overview에
    await createWork(p, { base, title: 'E2E Guard Tower', category: null, waitUntil: 'networkidle', tab: 'Overview' });
    const editor = p.url().split('?')[0];
    await p.getByRole('tablist', { name: 'Work sections' }).waitFor({ timeout: 8000 });
    // 작업실은 저절로 저장한다: 저장이 막혀 있을 때만 떠나기 전에 묻는다
    const off = process.env.E2E_CREATOR_SPACE === '0';
    if (!off) await p.route('**/api/rpc/work-draft/saveWorkDraft', (r) => r.abort());
    await p.locator('input[name=title]').fill('E2E Guard Tower, renamed');
    await (off ? p.getByRole('region', { name: 'Unsaved changes' }) : p.locator('[data-testid=work-save]:not([data-state=saved])')).waitFor({ timeout: 5000 });
    await p.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Works', exact: true }).click();
    await leaveDialog().waitFor({ timeout: 5000 });
    await leaveDialog().getByRole('button', { name: 'Keep editing' }).click();
    expect(p.url().startsWith(editor), 'Keep editing left the page');
    expect(await p.locator('input[name=title]').inputValue() === 'E2E Guard Tower, renamed', 'Keep editing lost the typed title');
    // 저장하면 묻지 않는다
    if (!off) await p.unroute('**/api/rpc/work-draft/saveWorkDraft');
    await saveWork(p);
    // 위에서 일부러 끊은 저장이 남긴 콘솔 오류만 걸러낸다 (다른 오류는 그대로 실패)
    if (!off) for (let i = errors.length - 1; i >= 0; i--) if (errors[i] === `Failed to load resource: net::ERR_FAILED @ ${base}/api/rpc/work-draft/saveWorkDraft`) errors.splice(i, 1);
    await Promise.all([p.waitForURL(/\/studio\/projects$/), p.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Works', exact: true }).click()]);
    expect(!(await leaveDialog().count()), 'asked to leave after saving');

    // Buildable 체크리스트
    await p.goto(editor, { waitUntil: 'networkidle' });
    await editorTab(p, 'Overview'); // 작품 종류(Buildable)는 개요 탭의 기본 정보에 있다 (Studio IA v2)
    await p.getByRole('radio', { name: 'Buildable' }).or(p.getByRole('tab', { name: 'Buildable' })).or(p.getByRole('button', { name: 'Buildable' })).first().click();
    const check = p.getByRole('status', { name: 'Buildable checklist' });
    await check.getByText('Until both are here, others see it as a Showcase.').waitFor({ timeout: 5000 });
    await check.getByText('3D model with a parts list').waitFor();
    await saveWork(p);
    await shots(`${new URL(editor).pathname}?tab=overview`, 'buildable');

    // 게시물 편집기: 글을 쓰다 떠나려 하면 묻고, Leave면 간다
    await p.goto(`${base}/studio/posts/new`, { waitUntil: 'networkidle' });
    await p.locator('textarea[name=body]').waitFor({ timeout: 8000 });
    await p.locator('textarea[name=body]').fill('Half a tower so far');
    await p.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Works', exact: true }).click();
    await leaveDialog().waitFor({ timeout: 5000 });
    await Promise.all([p.waitForURL(/\/studio\/projects$/), leaveDialog().getByRole('button', { name: 'Leave' }).click()]);
  },
};
