// Media Lab Fine-tune 슬라이스 D · 전환 (MEDIA_LAB_V2): 사진 한 장 프로젝트에 장면 셋 → Scene 탭의 전환 고르기(효과 칩 8개 · 방향 · 길이 슬라이더 · 한도 · Preview · Apply to all)
// → 첫 장면은 전환이 없다 · Wipe + 방향 · 길이를 한도 위로 올려도 한도에서 멈춘다 → 저장 모양은 옛 type(slide) + kind · dir (옛 코드가 열 수 있다) → 다시 열어도 남는다 →
// 미리보기가 전환 중간 프레임을 그린다(Wipe는 잘린 겹 · Push는 앞 장면이 밀려 나감 · Flash는 흰 겹) → 타임라인 Effects 블록(이름 · 끌어서 길이 · 키보드 · Backspace는 Cut) →
// Apply to all + Undo → Effects 서랍은 8개 모두 → axe(다크 · 라이트) · 휴대폰 390px(시트 · 칩 3열 · 44px · 가로 넘침 없음).
// 이 시나리오만의 새 계정으로 돈다 (e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export default {
  name: 'Media Lab Fine-tune transitions: effect chips, direction, length limit, wipe/push/flash in the preview, timeline blocks, apply to all with undo, saved shape, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'transitions'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-trans-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Transition Tester', 'e2e_tr_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr`);
    const mine = await b.newContext({ viewport: { width: 1440, height: 1100 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/153-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = (page, f) => page.getByTestId('editor-scrub').evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); }, f);
    const setRange = (loc, v) => loc.evaluate((el, x) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(x)); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    const sideScenes = (page) => page.getByTestId('side-scene');
    const chip = (page, name) => page.getByTestId('transition-chip').filter({ hasText: new RegExp(`^${name}$`) });
    const blocks = (page) => page.getByTestId('tl-transition');
    /** 프로젝트가 저장한 장면들의 전환 (DB의 스냅샷 그대로) */
    const stored = (id) => JSON.parse(sqlRun(`select coalesce(jsonb_agg(s->'transition' order by (s->>'order')::int), '[]'::jsonb) from media_projects, jsonb_array_elements(snapshot->'scenes') s where id = '${id}'`));

    // 1. 사진 한 장으로 새 프로젝트 → 편집기 → 장면 셋 (3 s씩)
    await p.goto(`${base}/studio/media/new?template=blank`, { waitUntil: 'networkidle' });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /Photos and videos/ }).check({ force: true });
    await p.locator('section[aria-labelledby="mv2-files"] input[type=file]').setInputFiles({ name: `desk-${RUN}.png`, mimeType: 'image/png', buffer: PNG });
    await p.getByRole('list', { name: 'Chosen files' }).getByText(`desk-${RUN}.png`).waitFor();
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `Transitions ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const edit = `${base}/studio/media/projects/${id}/edit?mode=fine`;
    await p.goto(edit); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 }); await saved(p);
    await p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByLabel('Length').selectOption('3');
    const add = p.getByRole('button', { name: 'Add scene', exact: true }).first();
    await add.click(); await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 2);
    await add.click(); await p.waitForFunction(() => document.querySelectorAll('[data-testid="side-scene"]').length === 3);
    await saved(p);

    // 2. 첫 장면은 앞이 없다: 칩은 흐리고(막힘) 이유를 적는다. 둘째 장면은 8개 칩 · 처음은 Cut
    await sideScenes(p).first().click();
    const panel = p.locator('.lf-mle-inspector').getByTestId('panel-scene');
    expect(await panel.getByTestId('transition-first').isVisible(), 'the first scene does not say why it has no transition');
    expect((await panel.getByTestId('transition-chip').evaluateAll((els) => els.every((e) => e.disabled))), 'the first scene’s chips are not blocked');
    await sideScenes(p).nth(1).click();
    const names = (await panel.getByTestId('transition-chip').allInnerTexts()).map((x) => x.trim());
    expect(JSON.stringify(names) === JSON.stringify(['Cut', 'Fade', 'Dissolve', 'Slide', 'Zoom', 'Wipe', 'Push', 'Flash']), `chips: ${names}`);
    expect(await chip(panel, 'Cut').getAttribute('aria-checked') === 'true', 'a new scene should start as Cut');
    expect(await panel.getByTestId('transition-length').count() === 0, 'Cut has no length slider');
    await axe(p, 'dark editor · transition picker (Cut)');

    // 3. Wipe · 방향 · 길이: 기본 0.5 s → 1 s → 한도(3 s 이웃의 절반 = 1.5 s) 위로 올려도 한도에서 멈춘다
    await chip(panel, 'Wipe').click();
    await p.waitForFunction(() => document.querySelector('[data-testid="transition-chip"][data-choice="wipe"]')?.getAttribute('aria-checked') === 'true');
    expect((await panel.getByTestId('transition-length-value').innerText()) === '0.5 s', `default length: ${await panel.getByTestId('transition-length-value').innerText()}`);
    expect(await panel.getByTestId('transition-dir').count() === 4, 'Wipe has no four directions');
    expect((await panel.innerText()).includes('The new scene comes in from the right.'), 'the default side is not the right');
    await panel.getByRole('radio', { name: 'From the left' }).click();
    expect((await panel.innerText()).includes('The new scene comes in from the left.'), 'the side note did not change');
    await setRange(panel.getByTestId('transition-length'), 1);
    await p.waitForFunction(() => document.querySelector('[data-testid="transition-length-value"]')?.textContent === '1 s');
    await setRange(panel.getByTestId('transition-length'), 9);
    const top = await panel.getByTestId('transition-length-value').innerText();
    expect(top === '1.5 s', `the length went past the limit: ${top}`);
    expect((await panel.getByTestId('transition-limit').innerText()).includes('half of the shorter neighbouring scene'), 'the limit does not say why');
    await setRange(panel.getByTestId('transition-length'), 1);
    await saved(p);
    // 저장 모양: 옛 코드가 열 수 있게 type은 slide, 새 것은 kind · dir
    const t1 = stored(id)[1];
    expect(t1.type === 'slide' && t1.kind === 'wipe' && t1.dir === 'left' && t1.durationFrames === 30, `stored shape: ${JSON.stringify(t1)}`);
    expect(JSON.stringify(stored(id)[0]) === JSON.stringify({ type: 'cut', durationFrames: 0 }), 'the first scene changed');
    await shot(p, 'picker');
    await axe(p, 'dark editor · transition picker (Wipe)');

    // 4. 타임라인 Effects 블록: 이름 · 길이 · 키보드 · 끌기
    const block = blocks(p).first();
    await block.scrollIntoViewIfNeeded();
    expect((await block.getAttribute('aria-label')) === 'Transition into Scene 2: Wipe, 1.0 seconds', `block label: ${await block.getAttribute('aria-label')}`);
    const frames = async () => Math.round(Number((await panel.getByTestId('transition-length-value').innerText()).replace(' s', '')) * 30);
    const f0 = await frames();
    await block.focus(); await p.keyboard.press('ArrowRight'); // 0.05 s = 2 프레임 (30 fps)
    await p.waitForFunction((f) => Math.round(Number(document.querySelector('[data-testid="transition-length-value"]')?.textContent?.replace(' s', '')) * 30) === f + 2, f0);
    await block.focus(); await p.keyboard.press('Shift+ArrowRight'); // 0.25 s = 8 프레임
    await p.waitForFunction((f) => Math.round(Number(document.querySelector('[data-testid="transition-length-value"]')?.textContent?.replace(' s', '')) * 30) === f + 10, f0);
    const grip = block.getByTestId('tl-transition-grip'); const gb = await grip.boundingBox();
    await p.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2); await p.mouse.down(); await p.mouse.move(gb.x + gb.width / 2 - 60, gb.y + gb.height / 2, { steps: 6 });
    const readout = await p.getByTestId('tl-transition-readout').innerText();
    expect(/^\d\.\d\d s$/.test(readout), `no length readout while dragging: ${readout}`);
    await p.mouse.up();
    const dragged = Number((await panel.getByTestId('transition-length-value').innerText()).replace(' s', ''));
    expect(dragged < 1.34 && dragged >= 0.1, `dragging the end left did not shorten it: ${dragged}`);
    await saved(p);

    // 5. 미리보기가 전환 중간을 그린다: Wipe(잘린 겹 · 앞 장면 한 장) → Push(밀림) → Flash(흰 겹)
    const sc2Start = 90; // 둘째 장면은 3 s (30 fps)
    const mid = async () => { const n = Math.round(Number((await panel.getByTestId('transition-length-value').innerText()).replace(' s', '')) * 30 / 2); await scrub(p, sc2Start + n); await p.waitForFunction(() => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-transition')); };
    await mid();
    const pv = p.getByTestId('editor-preview');
    expect(await pv.getAttribute('data-transition') === 'wipe', 'the preview is not in the Wipe');
    expect(/clip-path: inset/.test(await p.locator('.lf-mle-preview__layer').getAttribute('style')), 'Wipe does not cut the new scene’s layer');
    expect(await p.locator('canvas.lf-mle-preview__from').isVisible(), 'the scene before is not drawn under the transition');
    await chip(panel, 'Push').click(); await mid();
    expect(/translate\((?!0%, 0%)/.test(await p.locator('.lf-mle-preview__layer').getAttribute('style')), 'Push does not move the new scene');
    expect(/translate\(-?[\d.]+%/.test(await p.locator('canvas.lf-mle-preview__from').getAttribute('style')) && !/translate\(0%, 0%\)/.test(await p.locator('canvas.lf-mle-preview__from').getAttribute('style')), 'Push does not push the old scene out');
    await chip(panel, 'Flash').click(); await mid();
    expect(await p.locator('.lf-mle-preview__flash').count() === 1, 'Flash shows no white layer in the middle');
    expect(await panel.getByTestId('transition-dir').count() === 0, 'Flash has no direction');
    await scrub(p, sc2Start + 80); // 전환이 끝난 뒤
    expect(await pv.getAttribute('data-transition') === null && await p.locator('canvas.lf-mle-preview__from').isHidden(), 'the old scene is still drawn after the transition');
    await chip(panel, 'Push').click(); await panel.getByRole('radio', { name: 'From the top' }).click(); await saved(p);
    const t2 = stored(id)[1];
    expect(t2.type === 'slide' && t2.kind === 'push' && t2.dir === 'up', `push shape: ${JSON.stringify(t2)}`);

    // 6. Preview 단추: 재생 헤드가 전환 앞뒤를 한 번 지나간다
    await scrub(p, 0);
    await panel.getByTestId('transition-preview').click();
    await p.waitForFunction(() => Number(document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame')) >= 90, null, { timeout: 8000 });

    // 7. Apply to all: 셋째 장면도 같은 전환(길이는 한도 안으로) → 토스트 Undo → 셋째 장면이 Cut으로
    await panel.getByTestId('transition-apply-all').click();
    const toast = p.locator('.ult-toast').filter({ hasText: 'Applied to the other scenes' }); await toast.waitFor();
    await saved(p);
    expect(JSON.stringify(stored(id)[2]) === JSON.stringify(stored(id)[1]), `scene 3 is not the same as scene 2: ${JSON.stringify(stored(id))}`);
    await toast.getByRole('button', { name: 'Undo' }).click();
    await saved(p);
    expect(stored(id)[2].type === 'cut', 'Undo did not take the transition off scene 3');
    // Cut 위에서는 슬라이더 · Preview가 숨는다. 키보드 Backspace는 Cut으로
    await sideScenes(p).nth(1).click();
    await blocks(p).first().focus(); await p.keyboard.press('Backspace');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="tl-transition"]').length === 0);
    expect(await chip(panel, 'Cut').getAttribute('aria-checked') === 'true' && await panel.getByTestId('transition-length').count() === 0, 'Backspace on the block did not make it a Cut');
    await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'tl-scene', null, { timeout: 3000 }); // 초점이 body로 떨어지지 않는다
    await p.getByRole('button', { name: 'Undo' }).first().click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="tl-transition"]').length === 1);
    await saved(p);

    // 8. Effects 서랍은 여덟 효과 모두 · 다시 열어도 남는다 (kind · dir)
    await p.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Effects' }).click();
    const fx = p.getByTestId('rail-effect');
    expect(await fx.count() === 2, `expected 2 effect selects, got ${await fx.count()}`);
    expect((await fx.first().locator('option').allInnerTexts()).join(',') === 'Cut,Fade,Dissolve,Slide,Zoom,Wipe,Push,Flash', 'the Effects drawer does not list all eight');
    await fx.nth(1).selectOption('flash'); await saved(p);
    expect(stored(id)[2].kind === 'flash' && stored(id)[2].type === 'fade', `flash shape: ${JSON.stringify(stored(id)[2])}`);
    await p.reload(); await h1(p).filter({ hasText: title }).waitFor();
    await sideScenes(p).nth(1).click();
    expect(await chip(panel, 'Push').getAttribute('aria-checked') === 'true', 'Push was not saved');
    expect(await panel.getByRole('radio', { name: 'From the top' }).getAttribute('aria-checked') === 'true', 'the direction was not saved');
    await axe(p, 'dark editor · after reload');

    // 9. 라이트 테마 쿠키로도 같은 어두운 편집기 (axe)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 1100 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    await sideScenes(l).nth(1).click(); await l.getByTestId('transition-picker').first().waitFor();
    await axe(l, 'light editor · transition picker');
    await blocks(l).first().click(); await l.getByTestId('transition-picker').nth(1).waitFor(); // 블록의 팝오버 (같은 고르기)
    await axe(l, 'light editor · transition popover');
    await light.close();

    // 10. 휴대폰 390px: 장면 줄 → Transition in 단추 → 시트 (칩 3열 · 44px 이상 · 가로 넘침 없음)
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
    await m.getByTestId('phone-scene').nth(1).click();
    const open = m.getByTestId('phone-transition');
    expect((await open.innerText()).startsWith('Push'), `the phone card does not name the transition: ${await open.innerText()}`);
    expect(await m.getByRole('button', { name: /Transition in.*Push/ }).count() === 1, 'the phone button does not read both its label and its value');
    await open.click();
    const sheet = m.getByTestId('transition-sheet'); await sheet.waitFor();
    // Tab은 시트 안에서만 돈다
    for (let i = 0; i < 40; i++) await m.keyboard.press('Tab');
    expect(await m.evaluate(() => !!document.activeElement?.closest('[data-testid="transition-sheet"]')), 'Tab left the sheet');
    await settle(m);
    const cols = await sheet.getByTestId('transition-chip').evaluateAll((els) => new Set(els.slice(0, 6).map((e) => Math.round(e.getBoundingClientRect().left))).size);
    expect(cols === 3, `the phone chips are in ${cols} columns, expected 3`);
    const small = await sheet.evaluate((el) => [...el.querySelectorAll('button, input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 44 || r.width < 44); }).map((e) => e.getAttribute('data-testid') || e.textContent?.slice(0, 20)));
    expect(small.length === 0, `phone targets under 44px: ${small.join(', ')}`);
    expect(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, 'the phone page scrolls sideways');
    await axe(m, 'phone · transition sheet');
    await shot(m, 'phone');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await sheet.waitFor({ state: 'detached' });
    expect(await m.evaluate(() => document.activeElement?.getAttribute('data-testid')) === 'phone-transition', 'closing the sheet did not return focus to its button');
    await phone.close();

    // 11. 정리
    await p.goto(`${base}/studio/media/projects/${id}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
