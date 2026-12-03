// 프로젝트 목록에서 초안 여러 개를 골라 한 번에 공개한다 — 처음 공개라 권리 확인을 한 번만, 사진도 모델도 없는 것은 이유와 함께 남는다
import { fileURLToPath } from 'node:url';
const photo = fileURLToPath(new URL('../../apps/worker/seed/photos/00.jpg', import.meta.url));
const shot = async (p, n) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${process.env.E2E_ARTIFACTS ?? '.e2e-artifacts'}/45-${n}.png` }); };
export default {
  name: 'pick several drafts in Studio projects and publish them at once',
  tags: ['studio'],
  async run({ p, base, expect }) {
    const make = async (title, withPhoto) => {
      await p.goto(`${base}/studio/projects/new`);
      await p.fill('input[name=title]', title); await p.selectOption('select[name=category]', 'Vehicles');
      await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create project' }).click()]);
      if (withPhoto) { await p.setInputFiles('input[type=file][accept^="image/jpeg"][multiple]', photo); await p.getByRole('button', { name: 'Set as cover' }).or(p.locator('img[alt]').first()).first().waitFor({ timeout: 10000 }); }
    };
    await make('E2E Bulk A', true); await make('E2E Bulk B', true); await make('E2E Bulk Empty', false);
    // 체크 칸은 보이지 않는 input이라 그것을 감싼 칸을 누른다
    const pick = (name) => p.locator('label.ult-choice').filter({ has: p.getByRole('checkbox', { name }) }).click();
    await p.goto(`${base}/studio/projects?status=draft`, { waitUntil: 'networkidle' });
    expect(!(await p.getByRole('region', { name: 'Selected projects' }).count()), 'the selection bar shows before anything is picked');
    for (const t of ['E2E Bulk A', 'E2E Bulk B', 'E2E Bulk Empty']) await pick(`Select ${t}`);
    const bar = p.getByRole('region', { name: 'Selected projects' });
    await bar.getByText('3 selected').waitFor({ timeout: 5000 });
    await shot(p, 'selected');
    await bar.getByRole('button', { name: 'Publish selected (3)' }).click();
    const dlg = p.getByRole('dialog');
    const go = dlg.getByRole('button', { name: 'Publish selected (3)' });
    expect(await go.isDisabled(), 'publishing is allowed before the rights are confirmed');
    await dlg.locator('label.ult-choice').click();
    await go.click();
    await dlg.getByText('1 couldn’t be published').first().waitFor({ timeout: 15000 });
    expect(await dlg.getByText(/E2E Bulk Empty/).count() > 0, 'the project that could not be published is not named');
    await shot(p, 'result');
    await dlg.locator('.ult-dialog__footer').getByRole('button', { name: 'Close' }).click();
    // 되지 않은 것만 고른 채 남는다
    await bar.getByText('1 selected').waitFor({ timeout: 5000 });
    await p.goto(`${base}/studio/projects?status=published`, { waitUntil: 'networkidle' });
    for (const t of ['E2E Bulk A', 'E2E Bulk B']) expect(await p.getByText(t, { exact: true }).count() > 0, `${t} is not published`);
    expect(!(await p.getByText('E2E Bulk Empty', { exact: true }).count()), 'the empty project was published');
    await p.goto(`${base}/studio/projects?status=draft`, { waitUntil: 'networkidle' });
    await pick('Select E2E Bulk Empty');
    await p.getByRole('button', { name: 'Clear selection' }).click();
    expect(!(await p.getByRole('region', { name: 'Selected projects' }).count()), 'Clear selection leaves the bar open');
  },
};
