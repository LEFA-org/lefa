// E2E 공용: 하이드레이션 대기 · 단언 · 버튼 개수 대기
/** 템플릿 개편(MEDIA_TEMPLATES_V3) 켠 실행인가 (e2e-isolated 기본 켬, 꺼진 모습은 E2E_TPL_V3=0) */
export const TPL_V3 = process.env.E2E_TPL_V3 !== '0';
/** Make it yours 묶음의 이름: 새 화면(V3)에서 옛 build 묶음은 Motion 안으로, tour 묶음은 Highlights 안으로 옮겼다 (testid 접두 mi-<이름>) */
export const miGroup = (g) => (TPL_V3 ? ({ build: 'motion', tour: 'highlights' }[g] ?? g) : g);
/** 3D 영상 편집기의 폰 아래 탭 누르기. 새 화면(V3)은 탭이 Template · Look · Motion · Audio · More라서, 옛 이름(Words · Format · Sound)은 그 시트로 가는 길로 옮긴다 (Words → More › Text, Format → More › Format) */
export async function phoneTab(m, name) {
  const nav = m.getByRole('navigation', { name: 'Editor sections' });
  if (!TPL_V3) { await nav.getByRole('button').filter({ hasText: name }).click(); return; }
  const direct = { Template: 'Template', Look: 'Look', Motion: 'Motion', Audio: 'Audio', Sound: 'Audio' }[name];
  if (direct) { await nav.getByRole('button', { name: direct }).click(); return; }
  await nav.getByRole('button', { name: 'More' }).click();
  const row = { Words: 'words', Format: 'format', 'Logo & ending': 'branding', Branding: 'branding', Highlights: 'highlights', Scenes: 'scenes' }[name];
  await m.getByTestId(`mi-more-${row}`).click();
}
/** 폰 Template 화면의 설정 줄(Scenes · Tour …) 열기. 새 화면(V3)은 그 줄이 More 시트에 있다 (Scenes → More › Scenes, Tour → More › Highlights) */
export async function phoneRow(m, name) {
  if (!TPL_V3) { await m.locator('.lf-mq-rows').getByRole('button', { name: new RegExp(`^${name}`) }).click(); return; }
  await m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button', { name: 'More' }).click();
  await m.getByTestId(`mi-more-${{ Scenes: 'scenes', Tour: 'highlights' }[name] ?? name.toLowerCase()}`).click();
}
/** 묶음(아코디언) 머리글을 "펼친 상태로" 만든다. 편집기가 펼친 묶음 하나를 템플릿마다 기억하므로(localStorage) 앞 시나리오가 펼쳐 둔 것을 그대로 누르면 접힌다 — 상태를 보고 닫혀 있을 때만 누른다 */
export async function openGroup(toggle) {
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}
/**
 * 편집기 Template 모드 Format의 Length에서 직접 입력으로 영상 길이(초)를 정한다 — 새 프로젝트 마법사에는 길이 칩이 없어(길이는 템플릿에 맞춰 Auto)
 * 특정 길이가 필요한 시나리오는 만든 뒤 여기서 고른다. 미리보기 시계가 그 길이가 될 때까지 기다린다 (저장은 편집기의 자동 저장)
 */
export async function setLengthSeconds(page, seconds) {
  const toggle = page.getByTestId('mi-format-toggle');
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.getByTestId('mi-length-custom').fill(String(seconds));
  await page.getByTestId('mi-length-custom-set').click();
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  await page.waitForFunction((c) => (document.querySelector('.lf-mq-transport__time')?.textContent ?? '').includes(c), clock, { timeout: 20000 });
}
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

const creatorOff = () => process.env.E2E_CREATOR_SPACE === '0';

/**
 * 편집기에서 고친 칸을 저장한다. 작업실(CREATOR_SPACE_ENABLED)은 저장 단추가 없으니 자동 저장이 끝날 때까지 기다린다 (실패 · 충돌이면 여기서 멈춘다).
 * 꺼져 있으면 저장 막대의 Save changes. 링크 줄은 작업실에서도 저장 단추다 — 이 함수를 쓰지 않는다
 */
export async function saveWork(p) {
  if (creatorOff()) {
    await p.getByRole('button', { name: 'Save changes' }).click();
    await p.getByText('Changes saved').first().waitFor({ timeout: 10000 });
    return;
  }
  await p.waitForTimeout(200); // 입력 → "저장 중" 표시
  await p.locator('[data-testid=work-save][data-state=saved]').waitFor({ timeout: 25000 });
}

/** 게시 중 작품에 아직 방문자에게 안 간 고침이 있다는 편집기의 표시. 작업실: 제목 옆 "Editing", 꺼져 있으면 "Changes not published yet" 배너 */
export async function waitUnpublished(p) {
  if (creatorOff()) await p.getByText('Changes not published yet').waitFor();
  else await p.locator('.lf-wk__title').getByText('Editing', { exact: true }).waitFor({ timeout: 10000 });
}

/** 작업실: 편집기의 Publish 탭 → 게시 확인 화면(S04). 작품 id를 돌려준다 */
export async function openPublishCheck(p) {
  const id = new URL(p.url()).pathname.match(/\/studio\/projects\/([0-9a-f-]{36})/)[1];
  const tab = p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Publish\b/ });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await editorTab(p, 'Publish');
  await p.locator('#se-panel-publish').getByRole('link', { name: 'Check and publish' }).click();
  await p.waitForURL((u) => u.pathname === `/studio/projects/${id}/publish`);
  await p.locator('.lf-pub__bar').waitFor({ timeout: 15000 });
  return id;
}

/** 게시 확인 화면에서 편집기의 Publish 탭으로 */
export async function backToEditor(p, id) {
  await p.goto(new URL(`/studio/projects/${id}?tab=publish`, p.url()).toString());
  await p.locator('#se-panel-publish').waitFor({ state: 'visible', timeout: 15000 });
}

/**
 * Studio의 Publish. 작업실: 게시 확인 화면에서 권리를 확인하고 Publish (공개 범위는 편집기에서 고른 값). 꺼져 있으면 편집기의 Publish 탭에서
 * "Before you publish"의 권리 확인(13-06)을 체크하고 "Publish as …" (D1 WE05). 끝나면 편집기의 Publish 탭
 */
export async function publishProject(p) {
  if (!creatorOff()) {
    const id = await openPublishCheck(p);
    const rights = p.getByRole('checkbox', { name: 'I have the right to share these photos and this model' });
    if (!(await rights.isChecked()) && !(await rights.isDisabled())) await p.getByText('I have the right to share these photos and this model').click();
    await p.locator('.lf-pub__bar').getByRole('button', { name: 'Publish', exact: true }).click();
    // 처음 게시에 스토리가 없으면 게시 확인 자리에 '스토리 쓰기' 안내가 뜬다
    await p.getByRole('button', { name: 'Unpublish…' }).or(p.getByRole('heading', { name: 'Now tell its story' })).first().waitFor({ timeout: 15000 });
    await backToEditor(p, id);
    await p.getByRole('button', { name: 'Unpublish…' }).waitFor({ timeout: 10000 });
    return;
  }
  const tab = p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: /^Publish\b/ });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await editorTab(p, 'Publish');
  const rights = p.locator('#se-panel-publish').getByRole('checkbox', { name: /^I made this, or I have the right to share it/ });
  if (!(await rights.isChecked()) && !(await rights.isDisabled())) await p.locator('#se-panel-publish').getByText('I made this, or I have the right to share it').click();
  await p.getByRole('button', { name: /^Publish as / }).click();
  await p.getByRole('button', { name: 'Unpublish…' }).waitFor({ timeout: 10000 });
}

/**
 * 게시 중 작품에 밀린 것(사진 · 표지 · PDF · 글 · 설정)을 방문자에게. 작업실: 게시 확인에서 "Replace with the changes" (바뀐 것이 없으면 단추가 꺼져 있어 멈춘다).
 * 꺼져 있으면 "Changes not published yet"의 Publish changes. 올리기가 끝난 뒤에 부른다
 */
export async function replacePublished(p) {
  if (!creatorOff()) {
    const from = p.url();
    await openPublishCheck(p);
    await p.getByRole('button', { name: 'Replace with the changes' }).click();
    await p.getByText('Visitors now see this version.').waitFor({ timeout: 15000 });
    // 부르기 전에 보던 편집기 화면으로 (꺼진 화면의 배너도 그 자리에서 누른다)
    await p.goto(from, { waitUntil: 'networkidle' });
    await p.locator('[data-testid=work-save]').waitFor({ state: 'attached', timeout: 15000 });
    return;
  }
  const banner = p.getByRole('region', { name: 'Unpublished changes' });
  await banner.getByRole('button', { name: 'Publish changes' }).click();
  await banner.waitFor({ state: 'detached', timeout: 10000 });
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

/** Studio 프로젝트 편집기의 탭 (S1): Overview · Photos · 3D model(옛 이름 Showcase = Photos) · Parts · Links · Publish. 이름 뒤에 표시(· Needs attention)가 붙을 수 있다 */
export async function editorTab(p, name) {
  // 'Showcase' = 사진·3D 패널을 그대로 (구역은 작품이 정한 기본값: 사진이 없고 모델만 있으면 3D 모델, 아니면 사진). 탭을 눌러 section을 박지 않도록 주소만 ?tab=showcase로 옮긴다
  if (name === 'Showcase') {
    const panel = p.locator('#se-panel-showcase');
    if (!(await panel.isVisible())) {
      // 새로 읽지 않고(고치던 칸이 남는다) 주소만 ?tab=showcase로 — 앱 안 이동과 같게 popstate로 알린다
      await p.evaluate(() => { const u = new URL(location.href); u.searchParams.set('tab', 'showcase'); u.searchParams.delete('section'); history.pushState(null, '', u); dispatchEvent(new PopStateEvent('popstate')); });
    }
    await panel.waitFor({ state: 'visible', timeout: 8000 });
    return;
  }
  // 사진과 3D 모델은 위쪽 탭이 따로다 (같은 ?tab=showcase 패널). 옛 이름 'Showcase'는 위에서 따로 다룬다
  await p.getByRole('tablist', { name: 'Work sections' }).getByRole('tab', { name: new RegExp(`^${name}\\b`) }).click();
  await p.locator(`#se-panel-${name === 'Photos' || name === '3D model' ? 'showcase' : name === 'Log & posts' ? 'feed' : name.toLowerCase()}`).waitFor({ state: 'visible', timeout: 8000 });
}

/** 새 작품 (Studio IA v2 · S3): New work 폼을 채워 Create work. 저장하면 늘 사진·3D(Showcase) 탭에 내린다(?created=1&tab=showcase).
 *  base를 주면 /studio/projects/new를 열고, 없으면 이미 열린 폼(대시보드 카드 · Create 메뉴로 온 곳)에 쓴다. category: null이면 고르지 않는다.
 *  tab을 주면 내린 뒤 그 탭으로 옮긴다 (예: 아직 Overview에 있는 사진 · 제목 칸을 만지는 시나리오는 'Overview').
 *  돌려주는 값: { id, url(쿼리 없는 편집기 주소), landed(처음 내린 주소의 ?tab=) } */
export async function createWork(p, { base, title, category = 'Vehicles', tab, waitUntil } = {}) {
  if (base) await p.goto(`${base}/studio/projects/new`, waitUntil ? { waitUntil } : undefined);
  await p.fill('input[name=title]', title);
  if (category) await p.selectOption('select[name=category]', category);
  await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}\?/), p.getByRole('button', { name: 'Create work' }).click()]);
  const u = new URL(p.url()); const url = `${u.origin}${u.pathname}`; const id = u.pathname.split('/').pop();
  const landed = u.searchParams.get('tab');
  await p.locator('#se-panel-showcase').waitFor({ state: 'visible', timeout: 10000 });
  if (tab && tab !== 'Showcase') await editorTab(p, tab);
  return { id, url, landed };
}

/** 휴대폰 폭에서 눌린 표 칸 찾기 (page.evaluate용, 바깥 값을 쓰지 않는다): 가로 스크롤 상자 안이어도 센다.
 *  표 칸(td · th) 안의 글이 40px보다 좁은 칸에서 두 줄 넘게 쌓이면 (예: "수량"이 한 글자씩) 눌린 것이다. 줄 수는 칸 높이가 아니라 글 조각의 줄로 센다(옆 칸 때문에 키가 큰 칸은 눌린 것이 아니다) */
export const findSqueezed = () => {
  const out = []; const seen = new Set();
  for (const cell of document.body.querySelectorAll('td, th')) {
    const cs = getComputedStyle(cell); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = cell.getBoundingClientRect(); if (!r.width || !r.height) continue;
    // 화면 읽기 프로그램용 표(차트의 데이터 표 등)는 1px 상자에 잘려 눈에는 안 보인다 — 눌린 칸이 아니다 (findSmallTargets도 1px로 잘린 것은 뺀다)
    let sr = false; for (let q = cell.parentElement; q && q !== document.body; q = q.parentElement) { const qr = q.getBoundingClientRect(); const qs = getComputedStyle(q); if ((qr.width <= 2 || qr.height <= 2) && /(hidden|clip)/.test(`${qs.overflowX} ${qs.overflowY}`)) { sr = true; break; } }
    if (sr) continue;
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

/** 휴대폰에서 44px보다 작은 누르는 곳 찾기 (page.evaluate용, 바깥 값을 쓰지 않는다). 프로젝트 규칙은 "누를 수 있는 칸이 44 × 44 이상".
 *  - 재는 칸: 요소의 칸. 체크박스 · 라디오처럼 그림만 작은 입력은 이어진 label 칸까지 합친다
 *  - 칸이 작아도, 가운데에서 위아래(왼쪽 · 오른쪽)로 elementFromPoint가 그 요소를 가리키는 길이가 44 이상이면 통과 (칸을 넓힌 ::after 같은 눈에 안 보이는 누름 칸). 이웃이 가리면 그만큼 짧아진다
 *  - 글 속 링크(같은 부모 안에 문장 글이 있는 인라인 `a`, 글 옆의 링크 모양 `button.lf-link`)는 inline: true로 따로 돌려준다 — WCAG 2.5.8 예외, 문장 글을 키우지 않는다
 *  - 못 누르는 것(disabled · aria-disabled)과 보이지 않는 것(display none · visibility hidden · 투명 · 화면 밖 · 1px로 잘린 건너뛰기 링크)은 센 곳에서 뺀다
 *  돌려주는 값: [{ sel, name, w, h, inline }] — w · h는 누를 수 있는 길이(칸과 누름 칸 중 큰 쪽) */
export const findSmallTargets = (min = 44, mark = false) => {
  const out = [];
  const SEL = 'a[href], button, select, textarea, summary, input:not([type=hidden]), [role=button], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=switch], [role=checkbox], [role=radio], [role=option], [role=link], [role=combobox], [role=slider], [tabindex="0"]';
  const isCheck = (el) => el.tagName === 'INPUT' && /^(checkbox|radio)$/.test(el.type);
  const sel = (el) => `${el.tagName.toLowerCase()}${[...el.classList].slice(0, 3).map((c) => `.${c}`).join('')}${el.getAttribute('role') ? `[role=${el.getAttribute('role')}]` : ''}${el.tagName === 'INPUT' ? `[type=${el.type}]` : ''}`;
  const hidden = (el) => {
    for (let q = el; q && q !== document.documentElement; q = q.parentElement) {
      const cs = getComputedStyle(q);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0 || q.hidden || q.getAttribute('aria-hidden') === 'true' || q.inert) return true;
    }
    return false;
  };
  const same = (el, hit) => !!hit && (hit === el || el.contains(hit) || (isCheck(el) && !!hit.closest?.('label') && hit.closest('label').contains(el)));
  const run = (el, r, axis) => { // 가운데에서 한 축으로 눌리는 길이
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2; let a = 0, b = 0;
    for (let d = 1; d <= min; d += 1) { const x = axis === 'x' ? cx - d : cx, y = axis === 'y' ? cy - d : cy; if (x < 0 || y < 0 || !same(el, document.elementFromPoint(x, y))) break; a = d; }
    for (let d = 1; d <= min; d += 1) { const x = axis === 'x' ? cx + d : cx, y = axis === 'y' ? cy + d : cy; if (x >= innerWidth || y >= innerHeight || !same(el, document.elementFromPoint(x, y))) break; b = d; }
    return a + b + 1;
  };
  for (const el of document.querySelectorAll(SEL)) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue; // 못 누르는 것은 센 곳에서 뺀다
    if (el.matches('input[type=file]') && !el.labels?.length) continue;
    if (hidden(el)) continue;
    let r = el.getBoundingClientRect();
    if (isCheck(el)) { const lab = el.closest('label') ?? el.labels?.[0]; if (lab && !hidden(lab)) { const l = lab.getBoundingClientRect(); const L = Math.min(r.left, l.left), T = Math.min(r.top, l.top); r = { left: L, top: T, right: Math.max(r.right, l.right), bottom: Math.max(r.bottom, l.bottom), width: Math.max(r.right, l.right) - L, height: Math.max(r.bottom, l.bottom) - T }; } }
    if (!r.width || !r.height) continue;
    if (r.width <= 2 || r.height <= 2) continue; // 1px로 잘린 sr-only
    if (r.right < 0 || r.bottom < 0 || r.left > innerWidth + 400) continue; // 화면 밖에 치운 것(건너뛰기 링크) · 한참 옆 슬라이드
    let w = r.width, h = r.height;
    if (w < min || h < min) {
      // 칸이 작을 때만 눌리는 길이를 잰다 (화면 안으로 가져와서)
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r2 = isCheck(el) ? null : el.getBoundingClientRect();
      if (r2 && r2.width && r2.height) {
        // 화면에 고정된 겹(서랍 · 시트 · 대화상자와 그 뒤 어두운 막) 뒤에 있는 것은 지금 누를 수 있는 것이 아니다. 고정 칸이 아닌 이웃의 눌림 칸이 가리는 것은 그대로 잡는다
        const top = document.elementFromPoint(Math.min(Math.max(r2.left + r2.width / 2, 0), innerWidth - 1), Math.min(Math.max(r2.top + r2.height / 2, 0), innerHeight - 1));
        const fixedLayer = (q) => { for (; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).position === 'fixed') return q; return null; };
        if (top && !same(el, top)) { const fl = fixedLayer(top); if ((fl && !fl.contains(el)) || top === document.body || top === document.documentElement) continue; }
        if (h < min) h = Math.max(h, run(el, r2, 'y')); if (w < min) w = Math.max(w, run(el, r2, 'x'));
      }
    }
    if (w >= min - 1.5 && h >= min - 1.5) continue; // 소수점 칸 · 누름 칸 경계의 1px 오차는 봐준다
    const parent = el.parentElement; const own = parent ? [...parent.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/[\s·|•/,.\-–—:;()[\]]+/g, '') : '';
    const disp = getComputedStyle(el).display; const inline = own.length >= 3 && (el.tagName === 'A' ? disp === 'inline' : el.matches('button.lf-link'));
    if (mark) el.dataset.small = '1';
    out.push({ sel: sel(el), name: (el.getAttribute('aria-label') || el.innerText || el.value || el.name || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 30), w: Math.round(w), h: Math.round(h), inline });
  }
  return out;
};

/**
 * 새 프로젝트 마법사의 첫 단계 Source('What do you want to start from?')까지 간다.
 * 마법사 순서는 1 Source → 2 Type → 3 Setup이라 새로 열면 Source가 첫 화면이다. (?source=work&work= 처럼 작품을 이미 고른 진입은 Type부터 열리므로, 그때는 Back으로 Source에 돌아온다.)
 * h1 = 첫 화면 제목의 로케이터 (h1(p)). opts는 waitFor의 옵션
 */
export async function toSource(h1, opts) {
  const page = h1.page();
  // 언어와 무관하게: "새로 만들기"(2단계)는 자료 카드(mv2-source-card), Source 단계는 시작 재료 라디오(mv2-source)로 알아본다
  const card = page.getByTestId('mv2-source-card'); const src = page.locator('input[name="mv2-source"]');
  await card.first().or(src.first()).waitFor(opts);
  if (await card.count()) { await card.getByRole('button').click(); await src.first().waitFor(opts); } // "자료 바꾸기"
}

/** "새로 만들기"에서 이름 · 화면비부터 정하는 길: 모든 형식을 열고(휴대폰은 묶음) "직접 설정하기" → Setup. kind = 'video' | 'image' */
export async function chooseSetup(page, kind = 'video') {
  const all = page.getByTestId('mv2-all-formats'); const group = page.getByTestId(`mv2-group-${kind === 'image' ? 'photo' : 'video'}`);
  await all.or(group).first().waitFor();
  const toggle = (await all.count()) ? all : group;
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await page.getByTestId(`mv2-setup-${kind}`).click();
}

/**
 * Source에서 고를 것을 다 고른 뒤: Continue를 눌러 Setup('Name it and pick an aspect ratio')까지 간다.
 * Continue 뒤에 "새로 만들기"가 나오면(종류를 아직 모르는 진입) 원하는 종류(기본 video)의 "직접 설정하기", ?kind= · ?template= 처럼 종류를 아는 진입은 바로 Setup이다.
 * Continue 단추가 아직 눌릴 수 없으면(고른 것이 안 읽힘) 눌릴 때까지 기다린다. opts는 waitFor의 옵션
 */
export async function sourceContinue(page, kind = 'video', opts) {
  await page.getByRole('button', { name: 'Continue' }).click();
  const card = page.getByTestId('mv2-step2'); const setup = page.locator('input[name="mv2-aspect"]');
  // 이미지 + 3D 모델이 있는 작품(PHOTO_MODE · MEDIA_LAB_V2)은 Setup 앞에 "어떻게 만들까요?" — 기본인 지금 화면 그대로로 간다 (D30)
  const how = page.getByTestId('photo-how-continue');
  await card.first().or(setup.first()).or(how).waitFor({ state: 'attached', ...opts });
  if (await card.count()) {
    await chooseSetup(page, kind);
    await setup.first().or(how).waitFor({ state: 'attached', ...opts });
  }
  if (await how.count()) { await how.click(); await setup.first().waitFor({ state: 'attached', ...opts }); }
}

/** Studio › Portfolio의 프로필 칸들: 창작자 공간(CREATOR_SPACE_ENABLED)이 켜지면 전시관 편집의 '작가 소개' 안에 있다 — 닫혀 있으면 연다 (꺼져 있으면 아무것도 하지 않는다) */
export async function openAuthor(p) {
  if (process.env.E2E_CREATOR_SPACE === '0') return;
  const toggle = p.getByRole('button', { name: /^About the artist/ });
  await toggle.waitFor();
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

/**
 * 작업실(CREATOR_SPACE_ENABLED): 게시 중 작품에서 고친 글 · 설정 · 3D 버전은 게시해야 방문자에게 간다. 꺼져 있으면 아무것도 하지 않는다.
 * p는 주인으로 로그인한 화면. 게시 화면 자체를 보는 시나리오가 아닐 때 액션으로 바로 게시한다
 */
export async function publishDraft(p, id) {
  if (process.env.E2E_CREATOR_SPACE === '0') return;
  const status = await p.evaluate(async (work) => (await fetch('/api/rpc/studio/publishProjectChanges', { method: 'POST', headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' }, body: JSON.stringify({ json: [work] }) })).status, id);
  if (status !== 200) throw new Error(`publishing the draft of ${id} failed (${status})`);
}
