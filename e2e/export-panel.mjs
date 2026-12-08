// 편집기 위 내보내기 패널 (D5 ED09 · ED09b · ED10 · EDM05)로 내보내기를 여는 도우미. 시나리오들이 같이 쓴다.
// 주소는 /studio/media/projects/:id/edit?export=1[&kind=image&frame=…&aspect=…] — 편집기 셸이 들어오기 전(편집기 경로의 임시 자리)과 뒤(셸의 위 막대) 모두 같다.
// 예전 /export 주소는 셸이 들어오면 여기로 돌아간다. 작업 화면(/exports/:job)은 깊은 링크로 그대로 있다.

/** project: '/studio/media/projects/<id>' 또는 base를 붙인 전체 주소. query: 'kind=image&frame=12' 같은 것 */
export const exportPanelUrl = (base, project, query = '') => {
  const path = project.startsWith('http') ? project : `${base}${project}`;
  const q = String(query).replace(/^[?&]/, '');
  return `${path}/edit?export=1${q ? `&${q}` : ''}`;
};
/** 패널 안의 확인 목록이 그려지고 "Checking this browser…"가 사라졌다 */
export const exportSettled = (page) => page.waitForFunction(() => {
  const el = document.querySelector('[data-testid=export-panel] [data-testid=export-checks]');
  return !!el && !el.textContent.includes('Checking this browser');
}, null, { timeout: 90000 });
/** 패널을 연다 (편집기가 뜨고, 패널의 고르기가 다 그려질 때까지) */
export async function openExport(page, base, project, query = '') {
  await page.goto(exportPanelUrl(base, project, query));
  await page.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 });
  await exportSettled(page);
}
/** Start export를 누르고 패널이 보이는 작업 id를 돌려준다 (패널은 그 자리에서 만드는 중 · 다 됨으로 바뀐다) */
export async function startExport(page, before = null) {
  await page.getByTestId('export-panel').getByTestId('export-start').click();
  const h = await page.waitForFunction((prev) => { const id = document.querySelector('[data-testid=export-panel] [role=dialog]')?.getAttribute('data-job'); return id && id !== prev ? id : null; }, before, { timeout: 30000 });
  return h.jsonValue();
}
/** 패널의 작업 (없으면 null) */
export const panelJob = (page) => page.evaluate(() => document.querySelector('[data-testid=export-panel] [role=dialog]')?.getAttribute('data-job') ?? null);
/** 패널의 상태 꼬리표가 Ready */
export const exportReady = (page, timeout = 300000) => page.getByTestId('export-panel').getByTestId('export-status').getByText('Ready').waitFor({ timeout });
