// E2E 공용: 하이드레이션 대기 · 단언 · 버튼 개수 대기
export const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
export const expectCount = async (page, name, n) => { for (let i = 0; i < 40 && (await page.getByRole('button', { name }).count()) !== n; i++) await page.waitForTimeout(250); };

// 화면이 하이드레이션을 마치고(html[data-hydrated]) 브라우저에서 읽는 데이터까지 그린 뒤에 누른다
export const ready = (page) => {
  const settle = async () => { await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 }); };
  for (const k of ['goto', 'reload']) { const f = page[k].bind(page); page[k] = async (...a) => { const r = await f(...a); await settle(); return r; }; }
  return page;
};

/** Studio의 Publish: 처음 공개면 권리 확인 대화상자가 뜬다 (13-06) — 체크하고 공개한다 */
export async function publishProject(p) {
  await p.getByRole('button', { name: 'Publish', exact: true }).first().click();
  const dialog = p.getByRole('dialog', { name: 'Publish this project?' });
  if (await dialog.waitFor({ timeout: 2000 }).then(() => true, () => false)) {
    await dialog.getByText('I made this, or I have the right to share it').click();
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
  }
}

/** 가입 바로 뒤의 세 단계 (쓰임 → 나라 → 관심 분류): pick을 주면 구경하는 사람으로 골라 끝까지, 아니면 첫 화면에서 건너뛴다 → 원래 가려던 곳 */
export async function finishWelcome(p, pick = [], handle = uniqueHandle()) {
  await p.waitForURL(/\/welcome/, { timeout: 15000 });
  await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 });
  // 안내의 첫 단계는 @핸들 (아직 없는 사람만): 새 핸들을 넣고 쓸 수 있다고 나오면 계속
  await p.getByRole('heading', { name: /^(Pick your @handle|How will you use Lefa\?)$/ }).first().waitFor({ timeout: 10000 });
  if (await p.getByRole('heading', { name: 'Pick your @handle' }).count()) {
    await p.fill('input[name=handle]', handle);
    await p.locator('[role=status]', { hasText: 'is available' }).waitFor({ timeout: 8000 });
    await p.getByRole('button', { name: 'Continue' }).click();
  }
  await p.getByRole('heading', { name: 'How will you use Lefa?' }).waitFor({ timeout: 10000 });
  const leave = (click) => Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/welcome'), { timeout: 15000 }), click]);
  if (!pick.length) return leave(p.getByRole('button', { name: 'Skip for now' }).click());
  await p.getByRole('radio', { name: /I’m here to explore/ }).click();
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('heading', { name: 'Where do you build from?' }).waitFor({ timeout: 5000 });
  if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: '.e2e-artifacts/welcome-country.png' });
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('heading', { name: 'What do you like to build?' }).waitFor({ timeout: 5000 });
  for (const c of pick) await p.getByRole('button', { name: c, exact: true }).click();
  if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: '.e2e-artifacts/welcome.png' });
  await leave(p.getByRole('button', { name: 'Start exploring' }).click());
}

/** 가입 칸의 @핸들 — 시나리오마다 새 값 (같은 DB에서 겹치지 않게) */
export const uniqueHandle = () => `e2e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
