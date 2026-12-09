// E2E 공용: 하이드레이션 대기 · 단언 · 버튼 개수 대기
export const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
export const expectCount = async (page, name, n) => { for (let i = 0; i < 40 && (await page.getByRole('button', { name }).count()) !== n; i++) await page.waitForTimeout(250); };

// 화면이 하이드레이션을 마치고(html[data-hydrated]) 브라우저에서 읽는 데이터까지 그린 뒤에 누른다
export const ready = (page) => {
  const settle = async () => { await page.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 20000 }); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 }); };
  for (const k of ['goto', 'reload']) { const f = page[k].bind(page); page[k] = async (...a) => { const r = await f(...a); await settle(); return r; }; }
  return page;
};

// 앱 안 확인 대화상자(ConfirmProvider)를 받는다 — 브라우저 기본 confirm이 아니라 .lf-confirm 대화상자다. 문구를 돌려준다
export const confirmDialog = async (page, accept = true) => {
  const d = page.locator('.lf-confirm'); await d.waitFor({ timeout: 8000 });
  const text = (await d.innerText()).replace(/\s+/g, ' ');
  await (accept ? d.locator('.ult-dialog__footer button').last() : d.locator('.ult-dialog__footer button').first()).click();
  await d.waitFor({ state: 'detached', timeout: 8000 });
  return text;
};
// 확인 대화상자가 뜨면 알아서 확인한다 (운영 화면처럼 여러 번 누르는 흐름용)
export const autoConfirm = (page) => page.addLocatorHandler(page.locator('.lf-confirm'), async (d) => { await d.locator('.ult-dialog__footer button').last().click(); });

/** Studio의 Publish (D1 WE05): 편집기의 Publish 탭에서 — 처음 공개면 "Before you publish"의 권리 확인(13-06)을 체크하고 "Publish as …" */
export async function publishProject(p) {
  const tab = p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Publish\b/ });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await editorTab(p, 'Publish');
  const rights = p.locator('#se-panel-publish').getByRole('checkbox', { name: /^I made this, or I have the right to share it/ });
  if (!(await rights.isChecked()) && !(await rights.isDisabled())) await p.locator('#se-panel-publish').getByText('I made this, or I have the right to share it').click();
  await p.getByRole('button', { name: /^Publish as / }).click();
  await p.getByRole('button', { name: 'Unpublish…' }).waitFor({ timeout: 10000 });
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

/** Studio 프로젝트 편집기의 탭 (S1): Overview · Showcase · Parts · Links · Publish. 이름 뒤에 표시(· Needs attention)가 붙을 수 있다 */
export async function editorTab(p, name) {
  await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: new RegExp(`^${name}\\b`) }).click();
  await p.locator(`#se-panel-${name.toLowerCase()}`).waitFor({ state: 'visible', timeout: 8000 });
}

/** 휴대폰 폭에서 눌린 표 칸 찾기 (page.evaluate용, 바깥 값을 쓰지 않는다): 가로 스크롤 상자 안이어도 센다.
 *  표 칸(td · th) 안의 글이 40px보다 좁은 칸에서 두 줄 넘게 쌓이면 (예: "수량"이 한 글자씩) 눌린 것이다. 줄 수는 칸 높이가 아니라 글 조각의 줄로 센다(옆 칸 때문에 키가 큰 칸은 눌린 것이 아니다) */
export const findSqueezed = () => {
  const out = []; const seen = new Set();
  for (const cell of document.body.querySelectorAll('td, th')) {
    const cs = getComputedStyle(cell); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = cell.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const contentW = r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (contentW >= 40) continue;
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.textContent.trim(); if (text.length < 2) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const tops = new Set([...range.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top / 4)));
      const key = `${cell.className}:${text.slice(0, 8)}`;
      if (tops.size >= 2 && !seen.has(key)) { seen.add(key); out.push(`squeezed-cell ${cell.tagName.toLowerCase()}${cell.className ? `.${cell.classList[0]}` : ''} ${Math.round(r.width)}px "${text.slice(0, 20)}"`); }
    }
  }
  return out;
};
