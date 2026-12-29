// 85 접근성 게이트의 두 조각(85-w1e-a11y-keyboard-i18n · 85-w1e-a11y-axe)이 함께 쓰는 것.
// 둘 다 'E2E Car'로 만든 Media 프로젝트와 다 된 내보내기 하나가 있어야 한다. 같은 실행에서 앞 조각이 만들어 두었으면(state.a11y85) 그것을 쓰고, 혼자 돌면 스스로 만든다
import { openExport, startExport } from './export-panel.mjs';
import { expect, sourceContinue, toSource } from './lib.mjs';

const RUN = Date.now().toString(36);
export const a11yTitle = () => `E2E Car · A11y ${RUN}`;
export const h1 = (page) => page.getByRole('heading', { level: 1 });
// 애니메이션 · 전환이 끝날 때까지 (끝없이 도는 것은 빼고 — 움직임 줄이기에서 따로 본다)
export const settle = async (page) => {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity), null, { timeout: 8000 }).catch(() => {});
};

/** 새 프로젝트 (E2E Car · 1:1)를 눌러서 만든다 — 키보드만으로 만드는 검사는 keyboard 조각에 있다 */
async function createA11yProject(p, base) {
  const title = a11yTitle();
  await p.goto(`${base}/studio/media/new`);
  await toSource(h1(p));
  await p.getByRole('radio', { name: /E2E Car/ }).first().check();
  await sourceContinue(p);
  await p.getByLabel('Project name').fill(title);
  await p.locator('label').filter({ has: p.locator('input[name="mv2-aspect"][value="1:1"]') }).click(); // 라디오는 시각적으로 숨어 있다
  expect(await p.getByRole('radio', { name: /^1:1/ }).isChecked(), '1:1 was not chosen');
  await p.getByRole('button', { name: 'Create project' }).click();
  await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 20000 });
  return { id: /projects\/([0-9a-f-]{36})/.exec(p.url())[1], title };
}

/** 결과 화면이 있게 스틸 PNG 하나를 내보낸다 (68과 같은 길) */
export async function exportStill(p, base, project) {
  await openExport(p, base, project); // D5: 편집기 위 내보내기 패널
  await p.getByRole('radio', { name: 'Still image' }).click();
  const jobId = await startExport(p);
  await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 120000 });
  return jobId;
}

/** 프로젝트와 다 된 내보내기: 있으면 그대로, 없으면 만든다 */
export async function a11yFixture({ p, base, state }) {
  if (!state.a11y85) {
    const { id, title } = await createA11yProject(p, base);
    state.a11y85 = { id, title, jobId: await exportStill(p, base, `/studio/media/projects/${id}`) };
  }
  return state.a11y85;
}

/** 훑는 화면 목록과, 문제 줄에 쓰는 id 가리기 */
export function mediaRoutes(id, jobId) {
  const project = `/studio/media/projects/${id}`;
  const slugs = ['cinematic-reveal', 'hero-reveal']; // 공개 템플릿 상세: 쇼케이스 · 모델 투어
  const PUBLIC = ['/tools/media', '/tools/media/templates', ...slugs.map((s) => `/tools/media/templates/${s}`), '/tools/media/try'];
  const STUDIO = ['/studio/media', '/studio/media?tab=exports', '/studio/media/new', project, `${project}/check`, `${project}/edit`, `${project}/quick`, `${project}/export`, `${project}/exports`, `${project}/exports/${jobId}`];
  return { PUBLIC, STUDIO, ROUTES: [...PUBLIC, ...STUDIO] };
}

/** 테마 · 언어 쿠키를 얹은 문맥 */
export async function openAs(b, base, opts) {
  const c = await b.newContext(opts);
  if (opts.theme) await c.addCookies([{ name: 'lefa_theme', value: opts.theme, url: base }]);
  if (opts.lang) await c.addCookies([{ name: 'lefa_lang', value: opts.lang, url: base }]);
  return c;
}

export async function visit(page, base, path) {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 }).catch(() => {});
  await h1(page).first().waitFor({ timeout: 15000 });
  if (path.endsWith('/export')) await page.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
}
