// Media Lab v2 · "Make it yours" 오른쪽 열 (D5 ED01 · ED02 · ED03 · EDM02/03, MEDIA_LAB_V2):
// 디렉터 템플릿(Model Tour — 옛 Hero Reveal) 프로젝트 → 편집기 Template 모드 → 여섯 묶음(맨 위 Tour · Words · Look · Sound · Format · Details)이 지금 값을 한 줄로 보인다 →
// Words(제목 글자 · 보이기 스위치) → Look(스타일 · 배경) → Sound(WAV 올리기 · 음량 · 빼기 · Undo) → Format(길이 칩) → Tour(클로즈업 칸) · Details(정면) →
// 미리보기 · 저장 상태가 따라 가고, 펼친 묶음은 새로 고쳐도 localStorage에 남는다(기억). 키보드(Enter · Tab) · 폰 390px(아래 탭 시트 — Words · Format, 44px · 가로 넘침 없음) · axe(다크).
// 다른 계정은 404. 끝나면 프로젝트를 지운다.
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
/** 2초 440 Hz 사인파 · 16비트 스테레오 44.1 kHz WAV (75 시나리오와 같은 방식 — 파일 머리 확인을 통과하는 실제 WAV) */
function sineWav(seconds = 2, rate = 44100) {
  const n = Math.round(seconds * rate); const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const v = Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 9000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}
export default {
  name: 'Media Lab v2 Make it yours: five collapsed groups with one-line values, edit each group, undo, remembered group, keyboard, phone bottom sheets',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplmerge'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_TPL_V3 !== '0') return; // 새 화면(MEDIA_TEMPLATES_V3)의 5묶음 · 폰 탭은 174-media-tpl-shell이 본다. 이 시나리오는 지금 화면(여섯 묶음)이라 꺼진 실행(E2E_TPL_V3=0)에서만 돈다
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/113-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const preview = (page) => page.getByTestId('quick-preview');
    const saved = (page) => page.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    const group = (page, id) => page.locator(`[data-testid="mi-${id}"]`);
    const expand = async (page, id) => {
      const g = group(page, id).locator('[data-testid$="-toggle"]');
      if ((await g.getAttribute('aria-expanded')) !== 'true') await g.click();
      return group(page, id);
    };
    const words = (page) => group(page, 'words');

    // 1. 디렉터 템플릿(클로즈업 둘 · 정면)으로 새 프로젝트 (E2E Car · Model Tour · 9:16 · 20 s) → Template 모드
    await p.goto(`${base}/tools/media/templates/hero-reveal`);
    await h1(p).filter({ hasText: 'Model Tour' }).waitFor();
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=hero-reveal/);
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '20 s', exact: true }).check({ force: true });
    const title = `E2E Car · Makeit ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await p.goto(`${project}/edit`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await preview(p).waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });

    // 2. 여섯 묶음: 값이 한 줄로 보이고, 폭 360 · 아래 Fine-tune 단추. 라벨은 문장형 (11px 대문자 없음). 맨 위 Tour(템플릿 고유 묶음 — 템플릿 통합 B)만 처음부터 펼쳐짐
    const toggles = p.locator('[data-testid^="mi-"][data-testid$="-toggle"]');
    expect(await toggles.count() === 6, `the right column has ${await toggles.count()} groups`);
    const order = await p.locator('[data-testid="make-it-yours"] .lf-mi-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(JSON.stringify(order) === JSON.stringify(['mi-tour', 'mi-words', 'mi-look', 'mi-sound', 'mi-format', 'mi-details']), `groups: ${order.join(', ')}`);
    expect(await p.getByTestId('mi-tour-toggle').getAttribute('aria-expanded') === 'true', 'the Tour group is not open at first');
    const sums = (await p.locator('.lf-mi-group__sum').allInnerTexts()).map((x) => x.trim());
    expect(sums.every((x) => x.length > 0), `collapsed groups show no values: ${JSON.stringify(sums)}`);
    expect(sums[0] === 'Compact · 2 close-ups', `the Tour summary: ${sums[0]}`);
    expect(sums[1].startsWith('E2E Car'), `the Words summary does not name the work: ${sums[1]}`);
    expect(/9:16 · /.test(sums[4] ?? ''), `the Format summary does not have the aspect: ${sums[4]}`);
    expect((sums[5] ?? '').includes('Camera path and photos'), `the Details summary: ${sums[5]}`);
    const col = p.locator('.lf-mi');
    const colBox = await col.boundingBox();
    expect(colBox && Math.round(colBox.width) === 360, `the column is ${colBox?.width}px wide`);
    expect(await col.getByTestId('to-fine-tune').isVisible(), 'no Fine-tune button at the end');
    // 닫힌 묶음의 내용은 그리지 않는다 (첫 화면의 조작 수)
    expect(await p.getByRole('textbox', { name: 'Work name' }).count() === 0, 'the Words body renders while collapsed');
    await axe(p, 'dark make-it-yours · collapsed');
    await shot(p, 'collapsed');

    // 3. Words: 제목을 고치면 미리보기 끝 글자도 바뀌고 저장된다. 보이기 스위치
    await expand(p, 'words');
    const nameIn = words(p).getByRole('textbox', { name: 'Work name' });
    await nameIn.fill(`Moon Car ${RUN}`);
    await saved(p);
    await p.evaluate(() => { const s = document.querySelector('.lf-mq-transport__scrub'); if (s) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '1000000'); s.dispatchEvent(new Event('input', { bubbles: true })); } });
    await p.waitForFunction((x) => document.querySelector('.lf-mq-preview__texts')?.textContent?.includes(x), `Moon Car ${RUN}`, { timeout: 8000 });
    // Words 머리글의 요약도 따라간다
    expect((await words(p).locator('.lf-mi-group__sum').innerText()).includes(`Moon Car ${RUN}`), 'the Words summary did not follow the new title');

    // 3b. Closing line(엔딩 문구): 재생 헤드가 처음(엔딩 밖)에 있어도 쓰면 미리보기가 엔딩으로 가서 보이고, 값은 저장된다. 비우면 사라진다 (이 작품은 공개 주소가 없다)
    const scrubTo = (n) => p.evaluate((v) => { const s = document.querySelector('.lf-mq-transport__scrub'); if (s) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, String(v)); s.dispatchEvent(new Event('input', { bubbles: true })); } }, n);
    await scrubTo(0);
    await p.waitForFunction(() => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === '0');
    // 템플릿 통합 C (TPL04): Closing line은 어느 템플릿에서나 Words 목록의 보통 글 항목 — 접히지 않고 카운터 "0 / 80"
    expect(await words(p).getByTestId('mi-closing-count').innerText() === '0 / 80', `the empty Closing line counter reads ${await words(p).getByTestId('mi-closing-count').innerText()}`);
    const closing = words(p).getByTestId('mi-closing-line');
    expect(await closing.isVisible(), 'the Words group has no Closing line box');
    expect((await words(p).innerText()).toLowerCase().includes('closing line'), 'the Closing line label is missing');
    await closing.fill(`Shop ${RUN}`);
    await p.waitForFunction((x) => document.querySelector('.lf-mq-preview__texts')?.textContent?.includes(x), `Shop ${RUN}`, { timeout: 8000 });
    expect(Number(await preview(p).getAttribute('data-frame')) > 0, 'the playhead did not move to the ending when a closing line was typed');
    await saved(p);
    await closing.fill('');
    await p.waitForFunction((x) => !document.querySelector('.lf-mq-preview__texts')?.textContent?.includes(x), `Shop ${RUN}`, { timeout: 8000 });
    await saved(p);

    // 4. Look: 스타일 · 배경 — 요약이 따라 가고, 스와치에 체크 · 범위("All scenes")
    await expand(p, 'look');
    const look = group(p, 'look');
    const sum0 = await look.locator('.lf-mi-group__sum').innerText();
    await look.getByRole('button', { name: 'Engineering Showcase' }).click();
    await p.locator('.ult-toast').first().waitFor({ timeout: 8000 });
    await saved(p);
    const sum1 = await look.locator('.lf-mi-group__sum').innerText();
    expect(sum1.includes('Engineering Showcase') && !sum1.includes(sum0), `the Look summary did not follow the style (${sum0} → ${sum1})`);
    await look.getByRole('radio', { name: 'Warm paper' }).click();
    await preview(p).and(p.locator('[data-template="hero-reveal"][data-background="warm_paper"]')).waitFor();
    await saved(p);
    expect(await look.getByTestId('mi-bg-scope').innerText() === 'Warm paper · All scenes', `background scope: ${await look.getByTestId('mi-bg-scope').innerText()}`);
    await shot(p, 'look');

    // 5. Sound: No music / My file / Music files — 내 파일 올리기(오늘부터 Template 모드에서도) → 음악이 잡히고 음량을 줄인다 → 빼기 → Undo
    await expand(p, 'sound');
    const sound = group(p, 'sound');
    const seg = sound.getByRole('radiogroup', { name: 'Sound' });
    expect(await seg.getByRole('radio', { name: 'No music' }).getAttribute('aria-checked') === 'true', 'the Sound group does not start on No music');
    expect((await sound.innerText()).includes('Only use music you own or have permission to use.'), 'the music rule is missing from the Sound group');
    await seg.getByRole('radio', { name: 'My file' }).click();
    await p.getByTestId('mi-music-file').setInputFiles({ name: `theme-${RUN}.wav`, mimeType: 'audio/wav', buffer: sineWav() });
    await p.getByTestId('mi-music-now').getByText(`theme-${RUN}.wav`).waitFor({ timeout: 20000 });
    expect((await sound.getByRole('radiogroup', { name: 'Sound' }).getByRole('radio', { name: 'My file' }).getAttribute('aria-checked')) === 'true', 'the Sound group did not keep the My file pane');
    const vol = sound.getByTestId('mi-volume');
    expect(await vol.inputValue() === '80', `the default volume is not 80% (${await vol.inputValue()})`);
    await vol.fill('50');
    expect(await vol.inputValue() === '50', 'the volume field did not take 50');
    await saved(p);
    await sound.getByTestId('mi-music-remove').click();
    await p.waitForFunction(() => document.querySelector('[data-testid="mi-music-now"]') === null);
    expect(await seg.getByRole('radio', { name: 'No music' }).getAttribute('aria-checked') === 'true', 'removing the music did not go back to No music');
    await p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' }).click();
    await p.getByTestId('mi-music-now').waitFor({ timeout: 8000 });
    await saved(p);
    // Music files: 올린 파일이 목록에 있고 골라져 있다
    await seg.getByRole('radio', { name: 'Music files' }).click();
    expect(await sound.getByTestId('mi-music-item').count() === 1, 'the uploaded music is not in the Music files list');
    await axe(p, 'dark make-it-yours · sound');
    await expand(p, 'format');

    // 6. Format: 길이 칩만 (비율은 미리보기 아래 — 이 칸에 없다)
    const format = group(p, 'format');
    expect(await format.locator('.lf-mq-chips').getByRole('button', { name: '10 s' }).isVisible(), 'no length chips in the Format group');
    expect(await format.locator('.lf-mi-format .lf-mq-chips').getByRole('button', { name: /9:16/ }).count() === 0, 'the Format group has the aspect picker too');
    await format.getByRole('button', { name: '10 s' }).click();
    await p.waitForFunction(() => /0:10/.test(document.querySelector('.lf-mq-transport__time')?.textContent ?? ''), null, { timeout: 8000 });
    await saved(p);
    const time = await p.locator('.lf-mq-transport__time').first().innerText();
    expect(/0:10/.test(time), `the length chips did not change the total (${time})`);
    expect((await p.locator('[data-testid="mi-format"] .lf-mi-group__sum').innerText()).startsWith('9:16 · 10 s'), `the Format summary did not follow the new length`);
    await saved(p);

    // 7. Tour: 클로즈업 칸 둘 (예전 Details › Detail spots — 템플릿 통합 B) · Details: 정면(여기만) · 사진 더하기 · 로고
    await expand(p, 'tour');
    await p.waitForFunction(() => document.querySelector('[data-testid="tour-body"]')?.getAttribute('data-ready') === 'true', null, { timeout: 60000 });
    expect(await group(p, 'tour').locator('.lf-tr-slot').count() === 2, `the close-ups: ${await group(p, 'tour').locator('.lf-tr-slot').count()}`);
    await expand(p, 'details');
    const details = group(p, 'details');
    expect(await details.getByTestId('detail-spots').count() === 0, 'Details still has the old Detail spots row');
    // 정면은 Details가 아니라 Make it yours 맨 위 줄 (첫 묶음보다 위, 한 번만)
    const front = p.getByTestId('mi-front').getByRole('group', { name: 'Which side is the front?' });
    await front.waitFor();
    expect(await details.getByRole('group', { name: 'Which side is the front?' }).count() === 0, 'Details still has its own front picker');
    expect(await p.locator('.lf-mi').getByRole('group', { name: 'Which side is the front?' }).count() === 1, '“Which side is the front?” shows twice');
    { const yf = (await p.getByTestId('mi-front').boundingBox())?.y ?? NaN; const y0 = (await p.locator('.lf-mi .lf-mi-group').first().boundingBox())?.y ?? NaN; expect(yf < y0, `the front row is not above the first group (${yf} vs ${y0})`); }
    await front.getByRole('button', { name: 'Left' }).click();
    await saved(p);
    // 사진 · 영상 자리와 로고 올리기
    expect(await details.getByRole('button', { name: 'Upload a logo' }).count() === 1, 'no logo upload in the Details group');
    await shot(p, 'details');

    // 8. 되돌리기 → 다시 하기: 마지막 편집(정면)부터 하나씩 — 같은 이력
    const undo = p.locator('.lf-ed5-top').getByRole('button', { name: 'Undo' });
    const redo = p.locator('.lf-ed5-top').getByRole('button', { name: 'Redo' });
    await undo.click(); await undo.click(); await undo.click(); // 정면 → 10 s → (기억용 클릭)
    await redo.click();
    await saved(p);

    // 9. 펼친 묶음을 기억한다(새로 고침에도) — 마지막으로 펼친 것은 Details
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await preview(p).waitFor();
    const openOnes = await p.locator('.lf-mi-group[data-open] [aria-expanded="true"]').evaluateAll((els) => els.map((e) => e.closest('[data-testid="mi-details"], [data-testid="mi-words"], [data-testid="mi-look"], [data-testid="mi-sound"], [data-testid="mi-format"]').getAttribute('data-testid')));
    expect(JSON.stringify(openOnes) === '["mi-details"]', `the remembered group: ${JSON.stringify(openOnes)}`);
    // 값도 그대로다 (접힌 상태에서도 요약은 보인다)
    const sums2 = (await p.locator('.lf-mi-group__sum').allInnerTexts()).map((x) => x.trim());
    expect(sums2[1].includes(`Moon Car ${RUN}`), `the work name was not saved: ${sums2[1]}`);
    expect(await p.locator('[data-testid="mi-words"]').getByRole('textbox', { name: 'Work name' }).count() === 0, 'the Words body rendered after reload while collapsed');

    // 10. 키보드: Enter로 펴고 닫는다, 포커스 링은 CSS로 (누르는 단추라서)
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('lefa-makeit')) localStorage.removeItem(k); });
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor(); await preview(p).waitFor();
    await p.locator('[data-testid="mi-words-toggle"]').focus();
    await p.keyboard.press('Enter');
    await p.getByRole('textbox', { name: 'Work name' }).waitFor();
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => !document.querySelector('[data-testid="mi-words"]').hasAttribute('data-open'));
    await axe(p, 'dark make-it-yours · keyboard');
    await shot(p, 'after-keyboard');

    // 11. 폰 390px: 아래 탭(Words · Look · Sound · Format)이 바닥 시트를 열고, 가로로 넘치지 않는다 · 44px
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit`); await h1(m).filter({ hasText: title }).waitFor(); await preview(m).waitFor();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over <= 1, `the phone editor is ${over}px wider than the phone`);
    const tabs = m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button');
    for (const h of await tabs.evaluateAll((els) => els.map((e) => Math.min(e.offsetHeight, e.offsetWidth)))) expect(h >= 44, `a phone tab is ${h}px`);
    await tabs.filter({ hasText: 'Words' }).click();
    const wsheet = m.getByRole('dialog', { name: 'Words' }); await wsheet.waitFor();
    await wsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    await wsheet.getByRole('textbox', { name: 'Work name' }).fill(`Phone Name ${RUN}`);
    for (const h of await wsheet.getByRole('textbox').evaluateAll((els) => els.map((e) => [e.getAttribute('data-testid') || e.getAttribute('aria-label'), e.getBoundingClientRect().height]))) expect(h[1] >= 44, `the ${h[0]} box is ${h[1]}px tall on the phone`);
    expect((await wsheet.locator('.lf-mi-closing__head .ult-choice').boundingBox()).height >= 44, 'the phone Words sheet has no 44px Closing line switch');
    expect(await wsheet.getByTestId('mi-closing-line').count() === 1 && (await wsheet.getByTestId('mi-closing-line').boundingBox()).height >= 44, 'the phone Words sheet has no Closing line box');
    await m.locator('.lf-mq-save[data-state="saved"]').waitFor({ timeout: 15000 });
    await axe(m, 'phone make-it-yours · words sheet');
    await shot(m, 'phone-words');
    await wsheet.getByRole('button', { name: 'Done' }).click();
    await wsheet.waitFor({ state: 'detached' });
    // Format 시트: 길이 칩 + 세부 묶음 (디테일 · 정면)
    await tabs.filter({ hasText: 'Format' }).click();
    const fsheet = m.getByRole('dialog', { name: 'Format' }); await fsheet.waitFor();
    await fsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    expect(await fsheet.getByTestId('camera').count() === 1 && await fsheet.getByTestId('detail-spots').count() === 0, 'the phone Format sheet has no Details, or still has the old Detail spots');
    expect(await fsheet.getByRole('group', { name: 'Which side is the front?' }).count() === 0, 'the phone Format sheet still has a front picker (it moved to the Template tab row)');
    for (const h of await fsheet.getByRole('button').evaluateAll((els) => els.map((e) => e.offsetHeight))) expect(h >= 44, `a target in the Format sheet is ${h}px tall`);
    await axe(m, 'phone make-it-yours · format sheet');
    await shot(m, 'phone-format');
    await fsheet.getByRole('button', { name: 'Done' }).click();
    const over2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(over2 <= 1, `the phone editor is ${over2}px wider after the sheets`);
    // Look 시트 (EDM03): 스타일 · 배경 스와치
    await tabs.filter({ hasText: 'Look' }).click();
    const lsheet = m.getByRole('dialog', { name: 'Look' }); await lsheet.waitFor();
    await lsheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
    expect(await lsheet.getByRole('radiogroup', { name: 'Background' }).getByRole('radio', { name: 'Warm paper' }).getAttribute('aria-checked') === 'true', 'the phone Look sheet did not keep the background');
    await shot(m, 'phone-look');
    await axe(m, 'phone make-it-yours · look sheet');
    await lsheet.getByRole('button', { name: 'Done' }).click(); await lsheet.waitFor({ state: 'detached' });
    await phone.close();

    // 11b. Cinematic Assembly(예전 설명서 홍보 자리 — 목록 맨 앞 · 3D 모델 프로젝트의 기본)는 Words를 펼치지 않고 열리고(예전 Instructions Promo는 펼쳤다 — 이제 처음 펼침은 Motion 묶음, 이 지금 화면에는 처음 펼치는 묶음이 없다),
    // 엔딩 문구(Closing line)는 Words를 펼치면 있고, 쓴 문구는 템플릿을 바꿔도 남아 새 엔딩에 보인다
    // 다른 템플릿에서 펼쳐 둔 묶음(Look)이 이미 기억돼 있어도 이 템플릿은 처음 열리는 것이라 그 기억이 따라오지 않는다 (기억은 템플릿마다)
    await p.evaluate(() => { localStorage.setItem('lefa-makeit-open', 'look'); localStorage.setItem('lefa-makeit-open:hero-reveal', 'look'); });
    await p.goto(`${base}/tools/media/templates/cinematic-assembly`);
    await p.getByRole('link', { name: 'Use this template' }).click();
    await p.waitForURL(/\/studio\/media\/new\?template=cinematic-assembly/);
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    const promoTitle = `E2E Car · Assembly ${RUN}`;
    await p.getByLabel('Project name').fill(promoTitle);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/); // 모델이 있어도 경고가 없으면 파일 확인에서 저절로 넘어온다
    const promoId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await p.goto(`${base}/studio/media/projects/${promoId}/edit`);
    await h1(p).filter({ hasText: promoTitle }).waitFor({ timeout: 15000 });
    await preview(p).waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 60000 });
    expect(await p.locator('[data-testid="mi-words-toggle"]').getAttribute('aria-expanded') !== 'true', 'Words is open by default in Cinematic Assembly (only the remembered or default group opens: the remembered Look is of another template)');
    expect(await p.locator('[data-testid="mi-look-toggle"]').getAttribute('aria-expanded') !== 'true', 'a group remembered for another template opened in Cinematic Assembly');
    await expand(p, 'words');
    const promoClosing = group(p, 'words').getByTestId('mi-closing-line');
    await promoClosing.waitFor(); // Closing line 줄은 Words 안에 있다 (설계 ED19)
    await promoClosing.fill(`Where to get it ${RUN}`);
    await p.waitForFunction((x) => document.querySelector('.lf-mq-preview__texts')?.textContent?.includes(x), `Where to get it ${RUN}`, { timeout: 8000 });
    await saved(p);
    await p.getByTestId('tpl-card-cinematic-reveal').click();
    await p.locator('.ult-toast').filter({ hasText: 'Template changed to Cinematic Showcase' }).waitFor();
    expect(await promoClosing.inputValue() === `Where to get it ${RUN}`, 'the closing line was lost when the template changed');
    await scrubTo(1000000);
    await p.waitForFunction((x) => document.querySelector('.lf-mq-preview__texts')?.textContent?.includes(x), `Where to get it ${RUN}`, { timeout: 8000 });
    await saved(p);
    await axe(p, 'dark make-it-yours · closing line');
    await p.goto(`${base}/studio/media/projects/${promoId}`); await h1(p).filter({ hasText: promoTitle }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    // 12. 다른 계정은 404
    const other = await b.newContext({ viewport: { width: 1440, height: 900 } }); const q = ready(await other.newPage());
    await q.goto(`${base}/login`); await q.fill('input[name=email]', 'samples@lefa.local'); await q.fill('input[name=password]', 'lefa-demo-1');
    await Promise.all([q.waitForURL((u) => !u.pathname.startsWith('/login')), q.click('button[type=submit]')]);
    await q.goto(`${project}/edit`); await q.getByText('Page not found').first().waitFor({ timeout: 10000 });
    await other.close();

    // 13. 정리: 지우기
    await p.goto(project); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility:\n${a11y.join('\n')}`);
  },
};
