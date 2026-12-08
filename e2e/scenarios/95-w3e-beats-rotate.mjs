// Media Lab v2 · 음악 비트 (ML-109) · 부품 묶음 회전 (ML-117), MEDIA_LAB_V2: 내 작품(E2E Car)으로 프로젝트 → /edit →
// Audio 패널: 이 시나리오가 만든 120 BPM 클릭 WAV(외부 파일 없음)를 올려 영상에 깐다 → "Find beats"(브라우저에서 찾기 · 진행률) → "{n} beats · about 120 BPM" ·
// 타임라인 음악 줄의 비트 표시 · "Snap to beats"(장면 끝을 끌면 비트에 붙는다 · 되돌리기 한 단계) · "Cut scenes to the beat"(저장된 장면 끝이 비트 위) →
// 같은 프레임의 스틸 PNG를 회전 전에 한 번 받는다 → Model 패널: 애니메이션 더하기 → 종류 Rotate · 축 · 각도 → 미리보기 그림이 바뀐다 →
// 같은 프레임의 스틸을 다시 받으면 픽셀이 다르다(미리보기와 내보내기가 같은 evaluate) → 다시 열어도 Rotate · 비트가 남는다 →
// axe(다크 · 라이트, 심각 · 치명 0) · 휴대폰 390px(넘치지 않음 · 시트의 Beats 단추 44px · Model 패널 회전 칸)
import { AxeBuilder } from '@axe-core/playwright';

const RUN = Date.now().toString(36);
const BPM = 120; const OFFSET = 0.25; const SECONDS = 8;
/** 클릭 음원: OFFSET초부터 BPM으로 짧은 1 kHz 소리 (지수 감쇠), 16비트 모노 44.1 kHz WAV */
function clickWav(rate = 44100) {
  const n = Math.round(SECONDS * rate); const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  const s = new Float32Array(n);
  for (let k = 0; ; k++) {
    const t0 = OFFSET + (k * 60) / BPM; if (t0 > SECONDS - 0.1) break;
    const start = Math.round(t0 * rate);
    for (let i = 0; i < rate * 0.03 && start + i < n; i++) s[start + i] += 0.8 * Math.sin((2 * Math.PI * 1000 * i) / rate) * Math.exp(-i / (rate * 0.006));
  }
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s[i])) * 32000), 44 + i * 2);
  return b;
}

export default {
  name: 'Media Lab v2 beats and group rotation: find beats in a click track, snap and cut scenes to the beat, rotate a group in preview and in a still',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/95-${n}.png` }); };
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const saved = (page = p) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const scrub = async (f) => {
      await p.getByTestId('editor-scrub').evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true }));
      }, f);
      await p.waitForFunction((v) => document.querySelector('[data-testid="editor-preview"]')?.getAttribute('data-frame') === String(v), f);
    };
    const preview = () => p.getByTestId('editor-preview');
    // 3D는 다음 그리기에서 바뀐다 — 두 번 같은 그림이 나올 때까지
    const picture = async () => {
      let last = null;
      for (let i = 0; i < 20; i++) { await p.waitForTimeout(150); const now = await preview().screenshot(); if (last && now.equals(last)) return now; last = now; }
      return last;
    };
    const tab = async (page, name) => { await page.locator('.lf-mle-inspector').getByRole('tab', { name, exact: true }).click(); const el = page.locator('.lf-mle-inspector').getByTestId(`panel-${name.toLowerCase()}`); await el.waitFor(); return el; };
    /** 저장된 편집기 데이터 (로더 그대로 — superjson의 json) */
    const loaded = async (pid) => p.evaluate(async (x) => {
      const r = await fetch(`/api/load/studio-media-project-edit?__p=${encodeURIComponent(JSON.stringify({ id: x }))}&__path=${encodeURIComponent(`/studio/media/projects/${x}/edit`)}`, { credentials: 'same-origin' });
      return JSON.parse(await r.text()).json.data;
    }, pid);

    // 1. 프로젝트: E2E Car · Showcase · 9:16 · 10 s
    await p.goto(`${base}/studio/media/new`).catch(async () => { await p.waitForTimeout(2000); await p.goto(`${base}/studio/media/new`); });
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `E2E Car · Beats ${RUN}`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/);
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 30000 });
    const open = async () => {
      await p.goto(`${project}/edit?mode=fine`).catch(async () => { await p.waitForTimeout(2000); await p.goto(`${project}/edit?mode=fine`); });
      await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
      await p.locator('.lf-mle-preview__gl canvas').first().waitFor({ state: 'attached', timeout: 30000 });
      await p.waitForFunction(() => !document.body.innerText.includes('Loading the 3D model'), null, { timeout: 30000 });
      await p.keyboard.press('Home'); // 편집기는 작품 이름이 보이는 프레임에서 열린다 (D5) — 음악을 처음부터 깔게 재생 헤드를 처음으로
    };
    await open(); await saved();

    // 2. Audio 패널: 클릭 음원 올리기 → 처음부터 깔기 → Beats 칸: 찾기 전
    let audio = await tab(p, 'Audio');
    const songName = `clicks-${RUN}.wav`;
    await audio.getByTestId('audio-file').setInputFiles({ name: songName, mimeType: 'audio/wav', buffer: clickWav() });
    const item = audio.getByTestId('audio-file-item').filter({ hasText: songName });
    await item.waitFor({ timeout: 20000 });
    await item.getByTestId('audio-add').click();
    await audio.getByTestId('audio-inspector').waitFor();
    const beatsBox = audio.getByTestId('audio-beats');
    expect((await beatsBox.innerText()).includes('The music stays on this device while we listen.'), `beats before finding: ${await beatsBox.innerText()}`);
    expect(!(await p.getByTestId('tl-beat').count()), 'beat marks before finding the beat');
    expect(!(await p.getByTestId('tl-beat-snap').count()), '“Snap to beats” shows before there are beats');

    // 3. Find beats → "{n} beats · about 120 BPM", 타임라인 비트 표시 · Snap to beats
    await beatsBox.getByTestId('audio-find-beats').click();
    await beatsBox.getByTestId('audio-beats-summary').waitFor({ timeout: 30000 });
    const summary = await beatsBox.getByTestId('audio-beats-summary').innerText();
    const count = Number(/^(\d+) beats · about (\d+) BPM/.exec(summary)?.[1]);
    expect(/about 120 BPM/.test(summary) && count === 16, `beat summary: ${summary}`);
    expect((await beatsBox.getByTestId('audio-beats-note').innerText()) === 'Found 16 beats.', 'no “Found 16 beats.” note');
    const data0 = await loaded(id);
    const fps = data0.snapshot.fps;
    const asset = data0.project.assets.find((a) => a.kind === 'audio');
    expect(asset.beats && asset.beats.v === 1 && asset.beats.beats.length === 16 && Math.abs(asset.beats.beats[0] - OFFSET) < 0.015, `stored beats: ${JSON.stringify(asset.beats)}`);
    // 10초 클립이 8초 파일을 되풀이 → 비트도 되풀이 (8초 + 0.25초부터 4개 더)
    const total = data0.snapshot.durationFrames;
    const beatFrames = new Set();
    for (let k = 0; k < 3; k++) for (const x of asset.beats.beats) { const f = Math.round((x + k * asset.beats.fileSeconds) * fps); if (f < total) beatFrames.add(f); }
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-beat"]').length === n, beatFrames.size, { timeout: 10000 });
    const snapSwitch = p.getByTestId('tl-beat-snap');
    expect(await snapSwitch.isChecked(), '“Snap to beats” is not on');
    await shot(p, 'beats');
    await axe(p, 'dark editor · Audio panel with beats');

    // 4. 장면 끝 끌기 → 가장 가까운 비트에 붙는다 · 되돌리기 한 번에 원래대로
    const firstScene = p.getByTestId('tl-scene').first();
    const s0 = await firstScene.boundingBox();
    const end0 = s0.x + s0.width;
    const marks = await p.getByTestId('tl-beat').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return r.x + r.width / 2; }));
    const target = marks.filter((x) => Math.abs(x - end0) > 14 && Math.abs(x - end0) < 90).sort((a, c) => Math.abs(a - end0 - 30) - Math.abs(c - end0 - 30))[0];
    expect(target !== undefined, `no beat mark near the end of scene 1 (end at ${end0}, marks ${marks.join(',')})`);
    const grip = firstScene.locator('.lf-mle-tl__grip--end');
    const gb = await grip.boundingBox();
    await p.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2); await p.mouse.down();
    // 손잡이는 장면 끝 안쪽에 있다 — 끝이 비트에서 3px 지난 곳에 오도록 같은 거리만큼 옮긴다
    const steps = 8; const from = gb.x + gb.width / 2; const to = from + (target - end0) + 3;
    for (let i = 1; i <= steps; i++) await p.mouse.move(from + ((to - from) * i) / steps, gb.y + gb.height / 2);
    await p.mouse.up();
    await p.waitForFunction(([x0]) => { const r = document.querySelector('[data-testid="tl-scene"]').getBoundingClientRect(); return Math.abs(r.x + r.width - x0) > 5; }, [end0]);
    const s1 = await firstScene.boundingBox();
    expect(Math.abs(s1.x + s1.width - target) <= 2, `scene 1 did not snap to the beat: end ${s1.x + s1.width}, beat ${target}`);
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(([x0]) => { const r = document.querySelector('[data-testid="tl-scene"]').getBoundingClientRect(); return Math.abs(r.x + r.width - x0) < 1; }, [end0]);

    // 5. Cut scenes to the beat → 저장된 장면 끝이 모두 비트 위 (한도 안에서) · 되돌리기 한 단계
    const before = (await loaded(id)).snapshot.scenes.map((x) => x.durationFrames);
    // 장면을 끌면 장면이 골라진다 — 음악 클립을 다시 고른다
    await audio.getByTestId('audio-item').first().click();
    await audio.getByTestId('audio-cut-beat').click();
    await p.waitForFunction(() => /^Moved \d+ scene ends? to the beat\. Undo puts them back\.$/.test(document.querySelector('[data-testid="audio-beats-note"]')?.textContent ?? ''));
    await saved();
    const cut = (await loaded(id)).snapshot;
    const ends = [...cut.scenes].sort((a, c) => a.order - c.order).map((x) => x.startFrame + x.durationFrames);
    expect(ends.slice(0, -1).every((f) => beatFrames.has(f)), `scene ends ${ends.join(',')} are not on beats ${[...beatFrames].join(',')}`);
    expect(JSON.stringify(cut.scenes.map((x) => x.durationFrames)) !== JSON.stringify(before), 'cutting to the beat changed nothing');
    await p.getByRole('button', { name: 'Undo' }).click(); await saved();
    expect(JSON.stringify((await loaded(id)).snapshot.scenes.map((x) => x.durationFrames)) === JSON.stringify(before), 'one undo did not bring the scene lengths back');
    await p.getByRole('button', { name: 'Redo' }).click(); await saved();

    // 6. 회전 전의 스틸 (FRAME): 내보내기 화면에서 그려 받는다
    const FRAME = 45;
    const still = async () => {
      await p.goto(`${project}/export?kind=image&frame=${FRAME}`); await h1(p).filter({ hasText: 'Export' }).waitFor();
      await p.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
      const rights = p.getByLabel('I own this music or have permission to use it.');
      if (await rights.count() && !(await rights.isChecked())) await rights.check({ force: true });
      await p.waitForFunction(() => !document.querySelector('[data-testid=export-start]')?.disabled);
      await p.getByTestId('export-start').click();
      await p.waitForURL(/\/exports\/[0-9a-f-]{36}$/);
      await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 120000 });
      return p.getByTestId('export-result').evaluate(async (img) => {
        await img.decode(); const c = document.createElement('canvas'); c.width = 72; c.height = 128; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 72, 128);
        return [...g.getImageData(0, 0, 72, 128).data];
      });
    };
    const plain = await still();
    await open(); await saved();

    // 7. Model 패널: 재생 헤드 15에서 애니메이션 더하기 → Rotate · 축 · 각도 → 45의 미리보기가 바뀐다
    await scrub(FRAME);
    const before3d = await picture();
    await scrub(15);
    const model = await tab(p, 'Model');
    const anims0 = await p.getByTestId('tl-animation').count();
    await model.getByTestId('model-add').click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="tl-animation"]').length === n + 1, anims0);
    await model.getByRole('radio', { name: 'Rotate' }).click();
    await p.waitForFunction(() => document.querySelector('#anim-axis') !== null);
    expect(await model.getByRole('radio', { name: 'Rotate' }).getAttribute('aria-checked') === 'true', 'Rotate is not chosen');
    expect(await model.getByTestId('model-rotate-axis').inputValue() === 'y', 'a new rotation does not spin around the upright axis');
    expect(await model.getByLabel('Angle').inputValue() === '360', 'a new rotation is not one full turn');
    expect((await model.innerText()).includes('The whole model turns around its centre.') || (await model.innerText()).includes('The chosen parts turn together'), 'no rotation caption');
    expect(!(await model.locator('#anim-order').count()) && !(await model.locator('#anim-seed').count()), 'build order and seed show for a rotation');
    // 묶음: 서브모델 · 조립 단계가 있으면 그것을 (없으면 모델 전체)
    const group = await model.locator('#anim-parts option').evaluateAll((os) => os.map((o) => o.value).find((v) => v.startsWith('submodel:') || v.startsWith('step:')) ?? '');
    if (group) await model.locator('#anim-parts').selectOption(group);
    await model.getByLabel('Angle').fill('180'); await model.getByLabel('Angle').press('Enter');
    await p.waitForFunction(() => /Rotate/.test([...document.querySelectorAll('[data-testid="tl-animation"]')].map((e) => e.textContent).join(' ')));
    await scrub(FRAME);
    const turned = await picture();
    expect(!turned.equals(before3d), 'the rotation did not change the preview');
    await saved();
    await shot(p, 'rotate');
    await axe(p, 'dark editor · Model panel rotation');

    // 8. 같은 프레임의 스틸: 회전 전과 픽셀이 다르다
    const rotated = await still();
    let diff = 0; for (let i = 0; i < plain.length; i += 4) diff += Math.abs(plain[i] - rotated[i]) + Math.abs(plain[i + 1] - rotated[i + 1]) + Math.abs(plain[i + 2] - rotated[i + 2]) > 30 ? 1 : 0;
    expect(diff > 40, `the rotated still looks the same as before (${diff} pixels differ)`);

    // 9. 다시 열어도 Rotate · 각도 · 비트가 남는다
    await open();
    audio = await tab(p, 'Audio');
    expect(await p.getByTestId('tl-beat').count() > 0, 'beat marks are gone after reopening');
    await p.getByTestId('tl-animation').filter({ hasText: 'Rotate' }).first().click();
    const model2 = p.locator('.lf-mle-inspector').getByTestId('panel-model'); await model2.waitFor();
    expect(await model2.getByRole('radio', { name: 'Rotate' }).getAttribute('aria-checked') === 'true' && await model2.getByLabel('Angle').inputValue() === '180', 'the rotation was not saved');

    // 10. 라이트 테마에서도 같은 어두운 편집기 — Audio 패널 Beats axe
    const storageState = await p.context().storageState();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${project}/edit?mode=fine`); await h1(l).filter({ hasText: title }).waitFor({ timeout: 15000 });
    const la = await tab(l, 'Audio');
    await la.getByTestId('audio-item').first().click(); await la.getByTestId('audio-beats-summary').waitFor();
    await axe(l, 'light editor · Audio panel with beats');
    await light.close();

    // 11. 휴대폰 390px: 시트의 Audio(Beats 단추 44px) · Model(회전 칸) — 넘치지 않는다
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${project}/edit?mode=fine`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor(); // 편집기 한 화면: 휴대폰 h1도 프로젝트 이름
    const over = async () => m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await m.getByRole('button', { name: 'More settings' }).click();
    const sheet = m.getByRole('dialog', { name: 'Settings' }); await sheet.waitFor();
    await sheet.getByRole('tab', { name: 'Audio' }).click();
    await sheet.getByTestId('audio-item').first().click();
    await sheet.getByTestId('audio-beats-summary').waitFor();
    await settle(m);
    expect(await over() <= 1, `the phone editor with beats is ${await over()}px wider than the phone`);
    const small = await m.evaluate(() => [...document.querySelectorAll('[data-testid="audio-beats"] button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 44; }).map((e) => e.textContent));
    expect(!small.length, `beat buttons smaller than 44px on a phone: ${small.join(', ')}`);
    await axe(m, 'phone · Audio sheet with beats');
    await sheet.getByRole('tab', { name: 'Model' }).click();
    const pm = sheet.getByTestId('panel-model'); await pm.waitFor();
    // 회전이 든 장면을 고른다 (휴대폰 장면 줄은 시트 밖 — 시트를 닫았다 연다)
    if (!(await pm.getByTestId('model-animation').filter({ hasText: 'Rotate' }).count())) {
      await m.keyboard.press('Escape'); await m.getByTestId('phone-scene').first().click();
      await m.getByRole('button', { name: 'More settings' }).click(); await sheet.getByRole('tab', { name: 'Model' }).click();
    }
    await pm.getByTestId('model-animation').filter({ hasText: 'Rotate' }).first().click();
    await pm.getByTestId('model-rotate-axis').waitFor();
    await settle(m);
    expect(await over() <= 1, `the phone Model panel with a rotation is ${await over()}px wider than the phone`);
    await shot(m, 'phone-model');
    await phone.close();

    // 12. 정리
    await p.goto(project); await h1(p).first().waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
