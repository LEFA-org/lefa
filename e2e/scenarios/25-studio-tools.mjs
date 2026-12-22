// 04-08 · 04-09 · 04-10: 두 번째 버전을 올려 비교(색 바꾼 부품 · 움직인 부품) → 샘플 계정의 핀 두 개를 한꺼번에 해결하고 다시 열기 → 통계
import { editorTab } from '../lib.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
export default {
  name: 'compare two versions, resolve pins in bulk, and see stats',
  tags: ['studio'],
  async run({ p, b, base, model, artifacts, expect }) {
    const shot = async (page, name) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/25-${name}.png`, fullPage: true }); };
    // v2: 첫 부품의 색을 바꾸고 두 번째 부품을 옮긴다 (줄 순서는 그대로라 같은 부품 ID)
    let n = 0;
    const v2 = readFileSync(model, 'utf8').split('\n').map((l) => {
      if (!l.startsWith('1 ')) return l; n++;
      const f = l.trim().split(/\s+/);
      if (n === 1) f[1] = f[1] === '4' ? '1' : '4';
      if (n === 2) f[2] = String(Number(f[2]) + 40);
      return f.join(' ');
    }).join('\n');
    const v2path = `${artifacts}/25-car-v2.ldr`; writeFileSync(v2path, v2);

    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Compare');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const project = p.url().split('?')[0];
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
    await p.goto(`${project}/versions`, { waitUntil: 'networkidle' });
    await p.setInputFiles('input[name=model]', v2path);
    await p.getByRole('button', { name: 'Upload', exact: true }).click();
    await p.getByRole('link', { name: 'Compare versions' }).waitFor({ timeout: 45000 });
    await p.getByRole('link', { name: 'Compare versions' }).click();
    await p.waitForURL(/\/versions\/compare/);
    await p.getByText('2 changed').waitFor({ timeout: 10000 });
    const rows = p.getByRole('region', { name: 'Changes' }).getByRole('button');
    expect(await rows.count() === 2, 'expected one recoloured and one moved group');
    await p.getByRole('region', { name: 'Changes' }).getByText('colour').waitFor();
    await p.getByRole('region', { name: 'Changes' }).getByText('moved').waitFor();
    await rows.first().click();
    await shot(p, 'compare');

    // 일괄 처리: 샘플 계정
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = await ctx.newPage();
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(`${base}/studio/feedback?status=open`, { waitUntil: 'networkidle' });
    const boxes = q.getByRole('list', { name: 'Feedback' }).getByRole('checkbox');
    expect(await boxes.count() >= 2, 'the samples account has fewer than two open pins');
    // 보이는 체크 상자(라벨)를 누른다 — 입력 요소는 그 아래에 숨어 있다
    const tick = (list, i) => list.locator('.lf-sf__pick').nth(i).click();
    const list = q.getByRole('list', { name: 'Feedback' });
    await tick(list, 0); await tick(list, 1);
    expect(await boxes.nth(0).isChecked() && await boxes.nth(1).isChecked(), 'ticking did not select the comments');
    const bar = q.getByRole('region', { name: 'Selected comments' });
    await bar.getByText('2 selected').waitFor();
    await bar.getByRole('button', { name: 'Mark as answered', exact: true }).click();
    await q.getByRole('dialog').getByText('Their authors are told').waitFor();
    await shot(q, 'bulk');
    await q.getByRole('dialog').getByRole('button', { name: 'Mark 2 as answered' }).click();
    await q.getByText('Marked 2 as answered', { exact: true }).waitFor({ timeout: 10000 });
    // 다시 열어 둔다 (다른 시나리오가 열린 핀을 쓴다)
    await q.goto(`${base}/studio/feedback?status=resolved`, { waitUntil: 'networkidle' });
    await tick(list, 0); await tick(list, 1);
    await q.getByRole('region', { name: 'Selected comments' }).getByRole('button', { name: 'Reopen' }).click();
    await q.getByRole('dialog').getByRole('button', { name: 'Reopen 2' }).click();
    await q.getByText('Reopened 2', { exact: true }).waitFor({ timeout: 10000 });

    // 통계: 방문자가 샘플 프로젝트를 열면 조회가 하나 는다
    await q.goto(`${base}/studio/stats?days=7`, { waitUntil: 'networkidle' });
    await q.getByRole('heading', { name: 'Analytics' }).waitFor();
    await q.getByRole('heading', { name: 'How we count' }).waitFor();
    await shot(q, 'stats');
    await ctx.close();
  },
};
