// Media Lab Fine-tune 슬라이스 D · 음악 줄 (MEDIA_LAB_V2): 사진 한 장 프로젝트에 이 시나리오가 만든 박자 있는 WAV(외부 파일 없음)를 올려 깐다 →
// 타임라인 음악 줄이 높아지고 파형이 그려진다(칠한 칸이 있고 높이가 들쭉날쭉) → Audio 패널의 Volume shape(양 끝은 읽기만) · 페이드 프리셋 → 재생 헤드에서 점 더하기(처음 위는 거절) ·
// 선을 두 번 눌러 점 더하기 · 점 끌기(읽기값) · 숫자로 고치기 · 키보드(↑↓ · Delete) · 페이드 손잡이 끌기 → 한도 12개 → 잠그면 끌 수 없다 → 저장 · 다시 열어도 남는다 →
// 미리보기 재생과 내보내기가 같은 소리 일정을 AudioParam에 건다(두 쪽의 점 · 값이 같다) → axe(다크 · 라이트) · 휴대폰 390px(막대 · 스테퍼 · 44px · 가로 넘침 없음).
// 이 시나리오만의 새 계정으로 돈다 (e2e-*@lefa.local이라 끝나면 e2e:cleanup이 지운다)
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { openExport, startExport, exportReady } from '../export-panel.mjs';
import { toSource, sourceContinue } from '../lib.mjs';

const RUN = Date.now().toString(36);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
/** 2초 WAV: 0.5초마다 커졌다 줄어드는 440 Hz (파형이 들쭉날쭉하다) */
function pulseWav(seconds = 2, rate = 44100) {
  const n = Math.round(seconds * rate); const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const t = i / rate; const env = Math.exp(-((t * 2) % 1) * 5); const v = Math.round(Math.sin(2 * Math.PI * 440 * t) * env * 14000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); }
  return b;
}

export default {
  name: 'Media Lab Fine-tune music row: waveform, volume line and points, fade handles and presets, same sound schedule in preview and export, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'audio'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-shape-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Shape Tester', 'e2e_sh_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr`);
    const mine = await b.newContext({ viewport: { width: 1440, height: 1100 } });
    await mine.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await mine.newPage());
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/154-${n}.png` }); };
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
    const audioTab = async (page) => { await page.locator('.lf-mle-inspector').getByRole('tab', { name: 'Audio' }).click(); const a = page.locator('.lf-mle-inspector').getByTestId('panel-audio'); await a.waitFor(); return a; };
    /** DB에 저장된 음악 클립의 점 · 페이드 */
    const storedClip = (id) => JSON.parse(sqlRun(`select coalesce((select c from media_projects, jsonb_array_elements(snapshot->'tracks') t, jsonb_array_elements(t->'clips') c where id = '${id}' and t->>'type' = 'audio' limit 1), '{}'::jsonb)`));
    const songName = `shape-${RUN}.wav`;

    // 1. 사진 한 장 프로젝트 → 편집기: 장면 3 s · 소리 일정을 재 두는 장치(AudioParam)를 심는다
    await p.goto(`${base}/studio/media/new?template=blank`, { waitUntil: 'networkidle' });
    await toSource(h1(p));
    await p.getByRole('radio', { name: /Photos and videos/ }).check({ force: true });
    await p.locator('section[aria-labelledby="mv2-files"] input[type=file]').setInputFiles({ name: `desk-${RUN}.png`, mimeType: 'image/png', buffer: PNG });
    await p.getByRole('list', { name: 'Chosen files' }).getByText(`desk-${RUN}.png`).waitFor();
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    const title = `Shape ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;
    const edit = `${base}${project}/edit?mode=fine`;
    await p.addInitScript(() => {
      window.__ramps = [];
      for (const m of ['setValueAtTime', 'linearRampToValueAtTime']) { const o = AudioParam.prototype[m]; AudioParam.prototype[m] = function (v, t) { window.__ramps.push([m, v, t]); return o.call(this, v, t); }; }
    });
    await p.goto(edit); await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 }); await saved(p);
    await p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByLabel('Length').selectOption('3');
    await p.waitForFunction(() => /0:03/.test(document.querySelector('.lf-mle-transport__time')?.textContent ?? '')); await saved(p);

    // 2. 음악 올리기 → 깔기 → 파형
    let audio = await audioTab(p);
    await audio.getByTestId('audio-file').setInputFiles({ name: songName, mimeType: 'audio/wav', buffer: pulseWav() });
    const item = audio.getByTestId('audio-file-item').filter({ hasText: songName }); await item.waitFor({ timeout: 20000 });
    await item.getByTestId('audio-add').click(); await audio.getByTestId('audio-inspector').waitFor();
    const wave = p.getByTestId('music-wave'); await p.waitForFunction(() => document.querySelector('[data-testid="music-wave"]')?.getAttribute('data-state') === 'ready', null, { timeout: 20000 });
    const ink = await wave.locator('canvas').evaluate((cv) => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height); const cols = [];
      for (let x = 0; x < cv.width; x++) { let top = -1, bottom = -1; for (let y = 0; y < cv.height; y++) if (d.data[(y * cv.width + x) * 4 + 3] > 40) { if (top < 0) top = y; bottom = y; } if (top >= 0) cols.push(bottom - top); }
      return { cols: cols.length, tall: Math.max(0, ...cols), short: Math.min(...cols) };
    });
    expect(ink.cols > 30 && ink.tall > ink.short * 3, `the waveform is not drawn or is flat: ${JSON.stringify(ink)}`);
    const laneH = await p.locator('.lf-mle-tl__lane[data-type="audio"]').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    const headH = await p.locator('.lf-mle-tl__head--track[data-type="audio"]').evaluate((e) => Math.round(e.getBoundingClientRect().height));
    expect(laneH === 72 && headH === 72, `the music row is ${laneH}px (head ${headH}px), expected 72`);
    await shot(p, 'wave');

    // 3. Volume shape: 양 끝은 읽기만 · 0 of 12 · 페이드 프리셋
    audio = await audioTab(p);
    const shape = audio.getByTestId('volume-shape');
    expect(await shape.getByTestId('volume-edge-start').count() === 1 && await shape.getByTestId('volume-edge-end').count() === 1 && await shape.getByTestId('volume-point').count() === 0, 'the line should start with only its two ends');
    expect((await shape.getByTestId('volume-count').innerText()) === '0 of 12 points', `count: ${await shape.getByTestId('volume-count').innerText()}`);
    expect(await shape.getByTestId('volume-edge-end').locator('input, button').count() === 0, 'the ends are not read-only');
    await audio.getByTestId('fade-preset-none').click();
    await p.waitForFunction(() => document.querySelector('[data-testid="fade-preset-none"]')?.getAttribute('aria-checked') === 'true');
    await audio.getByTestId('fade-preset-long').click(); // 3 s → 클립의 절반(1.5 s)까지
    await p.waitForFunction(() => document.querySelector('[data-testid="fade-preset-long"]')?.getAttribute('aria-checked') === 'true');
    expect(await audio.getByLabel('Fade in', { exact: true }).inputValue() === '1.5' && await audio.getByLabel('Fade out', { exact: true }).inputValue() === '1.5', 'the long preset did not set both fades to 1.5 s');
    await audio.getByTestId('fade-preset-none').click();
    await saved(p);

    // 4. 점 더하기: 재생 헤드가 클립 처음이면 거절 → 1 s에서 더하기 → 선을 두 번 눌러 더하기
    await audio.getByTestId('volume-add').click();
    expect((await shape.getByTestId('volume-note').innerText()).includes('Put the playhead inside the music'), 'adding on the first frame was not refused');
    await scrub(p, 30);
    await audio.getByTestId('volume-add').click();
    await shape.getByTestId('volume-point').first().waitFor();
    expect((await shape.getByTestId('volume-count').innerText()) === '1 of 12 points', 'the point was not counted');
    expect(await shape.getByTestId('volume-point-level').first().inputValue() === '80', 'a new point should sit on the line (80%)');
    const sh = p.getByTestId('music-shape'); await sh.scrollIntoViewIfNeeded();
    const sb = await sh.boundingBox();
    await p.mouse.dblclick(sb.x + sb.width * 0.75, sb.y + 6 + (64 - 12) * 0.2 + 1); // 80%의 높이 (평평한 선 — 페이드 없음)
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="volume-dot"]').length === 2);
    expect(await p.getByTestId('volume-dot').count() === 2 && await shape.getByTestId('volume-point').count() === 2, 'a double-click on the line did not add a point');

    // 5. 점 끌기 (읽기값 · 끌기 전 선) → 아래로 끌면 소리가 줄어든다
    const dot = p.getByTestId('volume-dot').nth(1); const db = await dot.boundingBox();
    await p.mouse.move(db.x + db.width / 2, db.y + db.height / 2); await p.mouse.down();
    await p.mouse.move(db.x + db.width / 2 - 20, db.y + db.height / 2 + 24, { steps: 6 });
    const readout = await p.getByTestId('volume-readout').innerText();
    expect(/^\d:\d\d\.\d · \d+ %$/.test(readout), `drag readout: ${readout}`);
    expect(await p.locator('.lf-ftw-ghost').count() === 1, 'the line before the drag is not shown');
    await p.mouse.up();
    const lvl = await dot.getAttribute('aria-label');
    expect(/Volume point 2 of 2, at [\d.]+ seconds, (\d+) percent/.test(lvl) && Number(/(\d+) percent/.exec(lvl)[1]) < 80, `the dragged point did not go down: ${lvl}`);
    // 이웃을 넘지 못한다: 둘째 점을 첫 점 왼쪽 너머로 끌어도 순서는 그대로
    const d2 = await dot.boundingBox();
    await p.mouse.move(d2.x + d2.width / 2, d2.y + d2.height / 2); await p.mouse.down(); await p.mouse.move(sb.x + 2, d2.y + d2.height / 2, { steps: 8 }); await p.mouse.up();
    const xs = await p.getByTestId('volume-dot').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
    const order = xs;
    expect(order.length === 2 && order[0] < order[1], `a point crossed its neighbour: ${order}`);
    // 키보드: ↑ ↓ · → · Delete
    const first = p.getByTestId('volume-dot').first();
    const pctOf = async (loc) => Number(/(\d+) percent/.exec(await loc.getAttribute('aria-label'))[1]);
    await first.focus(); const l0 = await pctOf(first);
    await p.keyboard.press('ArrowDown'); expect(await pctOf(first) === l0 - 5, 'ArrowDown does not lower the point by 5%');
    await p.keyboard.press('Shift+ArrowUp'); expect(await pctOf(first) === Math.min(80, l0 - 5 + 25), 'Shift+ArrowUp does not raise it by 25%');
    await p.keyboard.press('Delete');
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="volume-dot"]').length === 1);
    expect(await p.locator('[data-testid="panel-audio"] [data-testid="volume-point"]').count() === 1, 'the panel did not drop the deleted point');
    expect(await p.locator('.lf-mle-tl__clip[data-type="audio"]').count() === 1, 'Delete took the music clip away instead of the point');

    // 6. 숫자로 고치기: 시간 · 크기 (패널의 같은 점)
    const row = shape.getByTestId('volume-point').first();
    await row.getByTestId('volume-point-level').fill('40'); await row.getByTestId('volume-point-level').press('Enter');
    await p.waitForFunction(() => /(\d+) percent/.exec(document.querySelector('[data-testid="volume-dot"]')?.getAttribute('aria-label') ?? '')?.[1] === '40'); // the field is the real level
    // 페이드 손잡이 끌기 (페이드 인): 읽기값은 초
    const hIn = p.getByTestId('fade-handle-in'); const hb = await hIn.boundingBox();
    await p.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await p.mouse.down(); await p.mouse.move(hb.x + 60, hb.y + hb.height / 2, { steps: 6 });
    expect(/^\d\.\d s$/.test(await p.getByTestId('volume-readout').innerText()), 'no readout while dragging the fade handle');
    await p.mouse.up();
    const fin = Number(await audio.getByLabel('Fade in', { exact: true }).inputValue());
    expect(fin > 0, `dragging the handle did not set Fade in: ${fin}`);
    await saved(p);
    // 저장 모양: 점은 클립 볼륨에 대한 비율, 처음 · 끝은 저장하지 않는다
    const c = storedClip(id);
    expect(Array.isArray(c.gainKeys) && c.gainKeys.length === 1 && Math.abs(c.gainKeys[0].gain - 0.5) < 0.01 && c.gainKeys[0].frame > 0 && c.gainKeys[0].frame < c.durationFrames, `stored points: ${JSON.stringify(c.gainKeys)}`);
    expect(c.fadeInFrames > 0, 'Fade in was not saved');

    // 7. 한도 12개 (패널의 Add at playhead를 프레임을 옮겨 가며) → 더는 못 더한다
    for (let f = 3; await shape.getByTestId('volume-point').count() < 12 && f < 85; f += 3) {
      await scrub(p, f); await audio.getByTestId('volume-add').click().catch(() => undefined);
    }
    expect(await shape.getByTestId('volume-point').count() === 12, `could not reach 12 points: ${await shape.getByTestId('volume-point').count()}`);
    expect(await audio.getByTestId('volume-add').isDisabled(), 'Add at playhead is still on at the limit');
    expect((await shape.innerText()).includes('You’ve reached the limit of 12 volume points'), 'the limit is not explained');
    await axe(p, 'dark editor · Audio panel with 12 points');
    await shot(p, 'points');
    await audio.getByTestId('volume-flatten').click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="volume-dot"]').length === 0);
    await saved(p);
    expect(!('gainKeys' in storedClip(id)), 'Flatten left the points in the saved clip');

    // 8. 잠금: 선은 보이고 점은 끌 수 없다
    await scrub(p, 45); await audio.getByTestId('volume-add').click();
    await p.waitForFunction(() => document.querySelectorAll('[data-testid="volume-dot"]').length === 1);
    const lock = p.locator('.lf-mle-tl__head--track[data-type="audio"]').getByTestId('track-lock');
    await lock.click();
    await p.waitForFunction(() => document.querySelector('[data-testid="volume-dot"]')?.disabled === true);
    expect(await p.getByTestId('volume-line').count() === 0 && await p.locator('.lf-ftw-path').count() === 1, 'a locked clip should show the line but take no double-click');
    expect(await p.getByTestId('fade-handle-in').isDisabled(), 'the fade handle works on a locked track');
    await lock.click();
    await p.waitForFunction(() => document.querySelector('[data-testid="volume-dot"]')?.disabled === false);

    // 9. 미리보기 재생과 내보내기가 같은 소리 일정을 건다
    await saved(p);
    const keyed = storedClip(id); expect(keyed.gainKeys?.length === 1, `one point before the export: ${JSON.stringify(keyed.gainKeys)}`);
    await scrub(p, 0);
    await p.evaluate(() => { window.__ramps = []; });
    await p.getByTestId('editor-play').click();
    await p.waitForFunction(() => window.__ramps.length > 2, null, { timeout: 15000 });
    await p.getByTestId('editor-play').click();
    const previewRamps = await p.evaluate(() => window.__ramps.slice());
    const norm = (list) => { const t0 = Math.min(...list.map((r) => r[2])); return list.map(([m, v, t]) => [m, Number(v.toFixed(4)), Number((t - t0).toFixed(3))]); };
    const pv = norm(previewRamps);
    await openExport(p, base, project);
    await p.getByRole('radio', { name: '720p' }).click(); await p.getByRole('radio', { name: '24 fps' }).click();
    await p.getByLabel('I own this music or have permission to use it.').check({ force: true });
    await p.waitForFunction(() => !document.querySelector('[data-testid=export-start]')?.disabled);
    // "Made with LEFA" 엔딩(내보내기가 끝에 1.5초를 더함, #235)이 켜져 있으면 음악 끝 페이드가 그만큼 뒤로 가 미리보기(엔딩 없음)와 일정이 달라진다 — 같은 길이로 견주려고 끈다
    if (await p.getByTestId('export-outro').isChecked()) await p.getByTestId('export-outro').locator('xpath=ancestor::label').click();
    await p.evaluate(() => { window.__ramps = []; });
    await startExport(p); await exportReady(p);
    const ex = norm(await p.evaluate(() => window.__ramps.slice()));
    expect(ex.length > 2 && JSON.stringify(ex.map((r) => r[0])) === JSON.stringify(pv.map((r) => r[0])), `the preview and the export did not build the same schedule: ${JSON.stringify(pv)} vs ${JSON.stringify(ex)}`);
    for (let i = 0; i < ex.length; i++) expect(Math.abs(ex[i][1] - pv[i][1]) < 1e-3 && Math.abs(ex[i][2] - pv[i][2]) < 0.02, `point ${i} differs: preview ${pv[i]} export ${ex[i]}`);
    expect(ex.some((r) => Math.abs(r[1] - 0.8 * 0.4) < 0.02 || r[1] < 0.8 * 0.99), `the volume dip is not in the export: ${JSON.stringify(ex)}`);

    // 10. 라이트 테마 쿠키로도 같은 어두운 편집기 (axe)
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 1100 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(edit); await h1(l).filter({ hasText: title }).waitFor();
    const la = await audioTab(l); await la.getByTestId('audio-item').first().click(); await la.getByTestId('audio-inspector').waitFor();
    await l.getByTestId('music-shape').scrollIntoViewIfNeeded();
    await axe(l, 'light editor · music row and Audio inspector');
    await light.close();

    // 11. 휴대폰 390px: Music 시트의 막대 · 스테퍼 (44px · 가로 넘침 없음) → 점을 고르면 그 점의 스테퍼
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(edit, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
    await m.getByRole('button', { name: 'More settings' }).click();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await sheet.getByRole('tab', { name: 'Audio' }).click();
    await sheet.getByTestId('audio-item').first().click(); await sheet.getByTestId('audio-inspector').waitFor();
    await m.waitForFunction(() => document.querySelector('[data-testid="music-bar"] [data-testid="music-wave"]')?.getAttribute('data-state') === 'ready', null, { timeout: 20000 });
    const bar = await sheet.getByTestId('music-bar').boundingBox();
    expect(Math.round(bar.height) === 112, `the phone bar is ${bar.height}px tall, expected 112`);
    expect(await sheet.getByTestId('volume-dot').count() === 1, 'the phone bar does not show the point');
    await sheet.getByTestId('volume-dot').click();
    await sheet.getByTestId('volume-point-sheet').waitFor();
    const lv0 = await sheet.getByTestId('volume-level-step-value').innerText();
    await sheet.getByTestId('volume-level-step-dec').click();
    await m.waitForFunction((v) => document.querySelector('[data-testid="volume-level-step-value"]')?.textContent !== v, lv0);
    await sheet.getByTestId('audio-volume-step-dec').click();
    expect((await sheet.getByTestId('audio-volume-step-value').innerText()) === '75 %', `the phone volume stepper: ${await sheet.getByTestId('audio-volume-step-value').innerText()}`);
    const fade0 = Number((await sheet.getByTestId('fade-in-step-value').innerText()).replace(' s', ''));
    await sheet.getByTestId('fade-in-step-inc').click();
    await m.waitForFunction((v) => Number(document.querySelector('[data-testid="fade-in-step-value"]')?.textContent?.replace(' s', '')) > v, fade0);
    const fade1 = Number((await sheet.getByTestId('fade-in-step-value').innerText()).replace(' s', ''));
    expect(Math.abs(fade1 - Math.min(1.5, fade0 + 0.5)) < 0.11, `the phone fade-in stepper: ${fade0} -> ${fade1}`);
    await settle(m);
    const small = await sheet.evaluate((el) => [...el.querySelectorAll('.lf-ftv button:not([disabled]), .lf-ftv-step button:not([disabled]), [data-testid="music-bar"] button, .lf-ftv-preset')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && (r.height < 44 || r.width < 44); }).map((e) => e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent?.slice(0, 20)));
    expect(small.length === 0, `phone targets under 44px: ${small.join(', ')}`);
    expect(await m.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.lf-mle-sheet__panel')].map((e) => e.scrollWidth - e.clientWidth))) <= 1, 'the phone Audio sheet scrolls sideways');
    await axe(m, 'phone sheet · Music bar');
    await shot(m, 'phone');
    await phone.close();

    // 12. 정리
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    await mine.close();
    expect(!a11y.length, `accessibility problems: ${a11y.join(' | ')}`);
  },
};
