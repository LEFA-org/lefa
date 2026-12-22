// Media Lab Exploded Assembly · Dynamic Assembly 화면 (3D 샘플 모델, 자기 계정):
// (1) 두 템플릿으로 프로젝트를 만든다 (?template=…) → 저장된 장면: Exploded = Hook · Assembly(exploded) · Reveal, Dynamic = 조립 장면마다 시퀀스 표시가 있다
// (2) Template 모드 Motion 묶음: Exploded Assembly는 분해 거리(Near · Normal · Far) · 끝에서 흩어지기 → 저장 · Undo · 장면 트랙이 바뀐다. Dynamic Assembly에는 이 묶음이 없다
// (3) Fine-tune 모드 장면 속성 "Assembly sequence": 종류 바꾸기(Exploded ↔ Sequential) → 저장 · 새로고침 뒤에도 · Undo · "More settings"에서 설정 하나(조립 속도)를 키보드로 바꾸면 놓을 때 한 번만 적용 · 조립이 없는 장면(Hook)에는 섹션이 없다
// (4) 내보내기 길이 = 프로젝트 길이 + 크레딧 카드 (5) axe 다크 · 라이트 · 휴대폰 390px 가로 넘침 없음 · 44px · ko / ja. 정지 프레임은 E2E_FRAMES 폴더에 남긴다. 끝나면 프로젝트를 지운다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';
import { OUTRO_CONFIG } from '../../apps/api/src/lib/media-outro-config.ts';
import { exportReady, exportSettled, openExport, startExport } from '../export-panel.mjs';
import { findSmallTargets, openGroup, sourceContinue, toSource } from '../lib.mjs';

export default {
  name: 'Media Lab Exploded / Dynamic Assembly: both templates open, Exploded spread distance and end-apart save and undo, scene Assembly sequence changes kind and settings (saved, reload, undo), export length, axe, phone 390px, ko/ja',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplseq'],
  async run({ b, base, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    mkdirSync(artifacts, { recursive: true });
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now(); const handle = `e2e_tseq_${stamp.toString(36)}`; const cookie = randomBytes(24).toString('base64url');
    sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-tseq-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Sequence Maker', '${handle}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '3 hours' from pr returning user_id)
      select user_id from s`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const preview = (page) => page.getByTestId('quick-preview');
    const panel = (page) => page.getByTestId('export-panel');
    const modelReady = (page) => page.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 90000 }).catch(() => undefined);
    const snapshotOf = (id) => JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`));
    const saved = async (id, pred, label) => { for (let i = 0; i < 80; i++) { const s = snapshotOf(id); if (s && pred(s)) return s; await p.waitForTimeout(500); } throw new Error(`${label}: the saved project does not have it`); };
    const savedState = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 20000 });
    const framesDir = process.env.E2E_FRAMES; if (framesDir) mkdirSync(framesDir, { recursive: true });
    const canvas = (page) => page.locator('.lf-mq-preview__canvas');
    const scrubTo = (page, f) => page.locator('.lf-mq-transport__scrub').first().evaluate((el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, f);
    const keep = async (name, f) => {
      await scrubTo(p, f); await p.waitForFunction((n) => document.querySelector('[data-testid="quick-preview"]')?.getAttribute('data-frame') === String(n), f, { timeout: 15000 }); await p.waitForTimeout(800);
      if (!framesDir) return;
      const url = await canvas(p).evaluate((el) => { const c = document.createElement('canvas'); c.width = el.width; c.height = el.height; c.getContext('2d').drawImage(el, 0, 0); return c.toDataURL('image/png'); });
      writeFileSync(join(framesDir, `${name}-f${String(f).padStart(4, '0')}.png`), Buffer.from(url.split(',')[1], 'base64'));
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    const makeProject = async (name, slug) => {
      await p.goto(`${base}/studio/media/new?template=${slug}`);
      await toSource(h1(p)); await p.waitForSelector('html[data-hydrated]', { state: 'attached', timeout: 30000 }); await skipTour(p);
      const sampleCard = p.locator('label.lf-mwiz__card', { hasText: 'Try a sample' });
      if (!await sampleCard.count()) throw new Error('217: this database has no sample model — seed it with LITOR_PACK_BIN');
      await sampleCard.click(); await p.locator('.lf-mwiz__row').first().click(); await sourceContinue(p);
      await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
      await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
      await p.getByLabel('Project name').fill(name);
      await p.getByRole('button', { name: 'Create project' }).click();
      await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
      const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1]; await skipTour(p);
      await p.locator(`[data-testid=quick-preview][data-template="${slug}"]`).waitFor({ timeout: 60000 });
      await modelReady(p);
      // 저장된 모습이 있어야 편집기 묶음이 보인다: 쇼케이스로 갔다가 카드로 다시 고른다 (189 · 215와 같은 길)
      const pickCard = async (s) => { const c = card(p, s); await c.scrollIntoViewIfNeeded(); await c.click(); await p.locator(`[data-testid=quick-preview][data-template="${s}"]`).waitFor({ timeout: 30000 }); await savedState(p).catch(() => undefined); await modelReady(p); };
      await pickCard('cinematic-reveal'); await pickCard(slug);
      await saved(id, (s) => s.templateSlug === slug, `${slug} saved`);
      return id;
    };
    const fine = async (page, id) => {
      await page.goto(`${base}/studio/media/projects/${id}/edit?mode=fine`); await h1(page).waitFor({ timeout: 20000 }); await skipTour(page);
      if (!(await page.getByTestId('side-scene').count())) await page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Scenes' }).click();
      await page.getByTestId('side-scene').first().waitFor({ timeout: 20000 });
    };
    const ids = [];
    try {
      // 1. Exploded Assembly: 장면 셋, 조립 장면은 exploded 시퀀스
      const exa = await makeProject(`Exploded ${stamp.toString(36)}`, 'exploded-assembly'); ids.push(exa);
      let s = await saved(exa, (x) => x.scenes.length === 3, 'three scenes');
      expect(s.scenes.map((x) => x.name).join() === 'Hook,Assembly,Reveal', `scenes: ${s.scenes.map((x) => x.name)}`);
      expect(s.scenes[1].sequence?.kind === 'exploded', `the Assembly scene is not exploded: ${JSON.stringify(s.scenes[1].sequence)}`);
      expect(s.scenes.at(-1).startFrame + s.scenes.at(-1).durationFrames === s.durationFrames, 'the scenes do not add up to the project length');
      for (const [i, m] of [0.05, 0.3, 0.5, 0.7, 0.95].entries()) await keep(`exa-${i + 1}`, Math.round((s.durationFrames - 1) * m));

      // 2. Make it yours: 분해 거리 · 끝에서 흩어지기
      await p.goto(`${base}/studio/media/projects/${exa}/edit`); await preview(p).waitFor({ timeout: 30000 }); await modelReady(p); await skipTour(p);
      await openGroup(p.getByTestId('mi-motion-toggle'));
      const body = p.getByTestId('exa-body'); await body.waitFor({ timeout: 15000 });
      const trackOf = (snap, scene) => snap.scenes.find((x) => x.name === scene).animationTracks.find((a) => a.kind === 'assemble');
      await body.getByRole('radio', { name: 'Far' }).click(); await savedState(p);
      s = await saved(exa, (x) => x.direction?.motion?.explode === 'far', 'far saved');
      const farTrack = JSON.stringify(trackOf(s, 'Assembly'));
      await body.getByRole('radio', { name: 'Near' }).click(); await savedState(p);
      s = await saved(exa, (x) => x.direction?.motion?.explode === 'near', 'near saved');
      expect(JSON.stringify(trackOf(s, 'Assembly')) !== farTrack, 'Near and Far build the same Assembly scene');
      await body.getByRole('radio', { name: 'Normal' }).click(); await savedState(p);
      s = await saved(exa, (x) => !x.direction?.motion?.explode, 'normal clears it');
      await body.getByText('End with it falling apart').click(); await savedState(p);
      s = await saved(exa, (x) => x.direction?.motion?.endReverse === true, 'end apart saved');
      const reveal = s.scenes.find((x) => x.name === 'Reveal');
      expect(reveal.sequence?.settings?.reverse === true, `Reveal is not the reversed sequence: ${JSON.stringify(reveal.sequence)}`);
      await p.getByRole('button', { name: 'Undo' }).first().click(); await savedState(p);
      s = await saved(exa, (x) => !x.direction?.motion?.endReverse, 'undo clears end apart');

      // 3. Fine-tune 모드 · 장면 속성
      await fine(p, exa);
      const strip = p.getByTestId('side-scene');
      const scenePanel = p.locator('.lf-mle-inspector').getByTestId('panel-scene');
      await strip.nth(0).click(); await scenePanel.waitFor({ timeout: 15000 });
      expect(await scenePanel.getByTestId('seq-section').count() === 0, 'the Hook scene shows an assembly sequence section');
      await strip.nth(1).click();
      const sec = scenePanel.getByTestId('seq-section'); await sec.waitFor({ timeout: 15000 });
      expect(await sec.getAttribute('data-kind') === 'exploded', 'the section does not show the Exploded sequence');
      await p.waitForFunction(() => !document.querySelector('[data-testid="seq-wait"]'), null, { timeout: 60000 }); // 모델 정보를 읽으면 컨트롤이 켜진다
      await axe(p, 'dark scene panel');
      await sec.getByTestId('seq-kind-select').selectOption('sequential'); // 종류가 셋을 넘으면 선택 목록이다 (레지스트리가 일곱)
      await savedState(p);
      s = await saved(exa, (x) => x.scenes[1].sequence?.kind === 'sequential', 'sequential saved');
      expect(!trackOf(s, 'Assembly').start, 'the sequential scene still starts from the exploded layout');
      expect(s.scenes[0].durationFrames > 0 && s.scenes.at(-1).startFrame + s.scenes.at(-1).durationFrames === s.durationFrames, 'changing the sequence changed the project length');
      await p.getByRole('button', { name: 'Undo' }).first().click(); await savedState(p);
      s = await saved(exa, (x) => x.scenes[1].sequence?.kind === 'exploded', 'undo goes back to exploded');
      // 설정: "More settings"를 열고 조립 속도를 키보드로 (놓을 때 한 번)
      await openGroup(sec.getByTestId('seq-more'));
      const speed = sec.getByTestId('seq-speed'); await speed.waitFor();
      expect((await speed.getByTestId('seq-speed-value').innerText()) === 'Automatic', 'speed does not start as Automatic');
      await speed.getByRole('slider').focus();
      const before = JSON.stringify(snapshotOf(exa).scenes[1]);
      for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight'); // 드래그 중에는 장면을 다시 만들지 않는다
      await p.keyboard.press('Tab'); await savedState(p).catch(() => undefined);
      s = await saved(exa, (x) => typeof x.scenes[1].sequence?.settings?.speed === 'number', 'speed saved');
      expect(JSON.stringify(s.scenes[1]) !== before, 'the speed change did not rebuild the scene');
      await fine(p, exa);
      await strip.nth(1).click();
      const sec2 = p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByTestId('seq-section'); await sec2.waitFor({ timeout: 15000 });
      await openGroup(sec2.getByTestId('seq-more'));
      expect((await sec2.getByTestId('seq-speed-value').innerText()) !== 'Automatic', 'the speed did not survive a reload');
      await sec2.getByTestId('seq-reset-all').click(); await savedState(p).catch(() => undefined);
      s = await saved(exa, (x) => !x.scenes[1].sequence?.settings || !Object.keys(x.scenes[1].sequence.settings).length, 'reset all');
      await axe(p, 'dark scene panel open');

      // 4. Dynamic Assembly
      const dya = await makeProject(`Dynamic ${stamp.toString(36)}`, 'dynamic-assembly'); ids.push(dya);
      s = await saved(dya, (x) => x.scenes.length >= 3, 'dynamic scenes');
      const builds = s.scenes.filter((x) => x.sequence?.kind);
      expect(builds.length >= 1, `no Dynamic scene has a sequence: ${s.scenes.map((x) => `${x.name}:${x.sequence?.kind ?? '-'}`)}`);
      expect(s.scenes.at(-1).startFrame + s.scenes.at(-1).durationFrames === s.durationFrames, 'the Dynamic scenes do not add up to the project length');
      for (const [i, m] of [0.05, 0.25, 0.45, 0.65, 0.8, 0.97].entries()) await keep(`dya-${i + 1}`, Math.round((s.durationFrames - 1) * m));
      await p.goto(`${base}/studio/media/projects/${dya}/edit`); await preview(p).waitFor({ timeout: 30000 }); await modelReady(p); await skipTour(p);
      await openGroup(p.getByTestId('mi-motion-toggle'));
      expect(await p.getByTestId('exa-body').count() === 0, 'Dynamic Assembly shows the Exploded Assembly group');
      await fine(p, dya);
      const firstBuild = s.scenes.findIndex((x) => x.sequence?.kind);
      await p.getByTestId('side-scene').nth(firstBuild).click();
      const dsec = p.locator('.lf-mle-inspector').getByTestId('panel-scene').getByTestId('seq-section'); await dsec.waitFor({ timeout: 15000 });
      await p.waitForFunction(() => !document.querySelector('[data-testid="seq-wait"]'), null, { timeout: 60000 });
      const other = (await dsec.getAttribute('data-kind')) === 'exploded' ? 'Sequential' : 'Exploded';
      await dsec.getByTestId('seq-kind-select').selectOption(other.toLowerCase()); await savedState(p);
      const s2 = await saved(dya, (x) => x.scenes[firstBuild].sequence?.kind !== s.scenes[firstBuild].sequence.kind, 'dynamic kind changed');
      expect(s2.scenes.every((x, i) => i === firstBuild || JSON.stringify(x) === JSON.stringify(s.scenes[i])), 'changing one scene changed another scene');

      // 5. 내보내기 길이
      await openExport(p, base, `/studio/media/projects/${exa}`); await skipTour(p);
      await panel(p).getByRole('radio', { name: '1:1' }).click(); await panel(p).getByRole('radio', { name: '720p' }).click(); await panel(p).getByRole('radio', { name: '24 fps' }).click();
      await exportSettled(p);
      await startExport(p, null); await exportReady(p, 480000);
      const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), panel(p).getByTestId('export-download').click()]);
      const file = `${artifacts}/217-exploded-assembly.mp4`; await d.saveAs(file);
      const info = readMedia(new Uint8Array(await readFile(file)));
      const sx = snapshotOf(exa);
      expect(info?.format === 'mp4' && Math.abs((info.durationSec ?? 0) - (sx.durationFrames / sx.fps + OUTRO_CONFIG.seconds)) < 0.3, `the export is ${JSON.stringify(info)} for a ${(sx.durationFrames / sx.fps).toFixed(2)} s project`);

      // 6. 라이트 · ko · ja · 휴대폰
      const storage = await ctx.storageState();
      const light = await b.newContext({ storageState: storage, viewport: { width: 1440, height: 1000 } });
      await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
      const l = ready(await light.newPage());
      await fine(l, exa);
      await l.getByTestId('side-scene').nth(1).click();
      const lsec = l.locator('.lf-mle-inspector').getByTestId('panel-scene').getByTestId('seq-section'); await lsec.waitFor({ timeout: 15000 });
      await openGroup(lsec.getByTestId('seq-more')); await axe(l, 'light scene panel'); await light.close();
      for (const [lang, want] of [['ko', ['조립 방식', '설정 더 보기']], ['ja', ['組み立て方', 'その他の設定']]]) {
        const c = await b.newContext({ storageState: storage, viewport: { width: 1440, height: 1000 } });
        await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
        const q = ready(await c.newPage());
        await fine(q, exa);
        await q.getByTestId('side-scene').nth(1).click();
        const qs = q.locator('.lf-mle-inspector').getByTestId('panel-scene').getByTestId('seq-section'); await qs.waitFor({ timeout: 15000 });
        await openGroup(qs.getByTestId('seq-more'));
        const txt = await qs.innerText();
        for (const w of want) expect(txt.includes(w), `${lang}: the section has no "${w}": ${txt.replace(/\n/g, ' | ')}`);
        expect(!/\b(Assembly sequence|More settings|Assembly speed|Spread distance|Reset all)\b/.test(txt), `${lang}: English is left: ${txt.replace(/\n/g, ' | ')}`);
        await c.close();
      }
      const phone = await b.newContext({ storageState: storage, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      const m = ready(await phone.newPage());
      await m.goto(`${base}/studio/media/projects/${exa}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      await noSideways(m, 'phone editor'); await axe(m, 'phone editor');
      await m.goto(`${base}/studio/media/projects/${exa}/edit?mode=fine`); await h1(m).first().waitFor(); await skipTour(m);
      await m.getByTestId('phone-scene').nth(1).click();
      const msec = m.getByTestId('seq-section'); await msec.waitFor({ timeout: 20000 });
      await m.waitForFunction(() => !document.querySelector('[data-testid="seq-wait"]'), null, { timeout: 60000 });
      await openGroup(msec.getByTestId('seq-more')); await settle(m);
      // 누르는 자리: 슬라이더는 손잡이(16px)가 아니라 그것을 감싼 줄 전체, 스위치 · 체크박스는 그것을 감싼 라벨
      const tiny = await msec.evaluate((el) => [...el.querySelectorAll('button, input, select, [role=slider], [role=radio]')].map((e) => ({ e, t: e.getAttribute('role') === 'slider' ? e.closest('.ult-slider__control') ?? e : e.matches('input[type=checkbox]') ? e.closest('label') ?? e : e })).filter(({ e, t }) => { const r = t.getBoundingClientRect(); return r.width && r.height && (r.height < 44 || r.width < 44) && !e.closest('[inert]'); }).map(({ e, t }) => `${e.getAttribute('data-testid') ?? e.getAttribute('role') ?? e.tagName} ${Math.round(t.getBoundingClientRect().width)}x${Math.round(t.getBoundingClientRect().height)}`));
      expect(!tiny.length, `phone assembly sequence targets under 44px: ${tiny.join(', ')}`);
      await noSideways(m, 'phone scene card'); await axe(m, 'phone scene card');
      // 휴대폰 Template 시트: 카드가 많아 셋째 카드(Dynamic)가 처음 화면 밖이어도 열면 고른 카드가 보이게 스크롤된다 (우회 없이 — 시트가 스스로 스크롤한다)
      await m.goto(`${base}/studio/media/projects/${dya}/edit`); await preview(m).waitFor({ timeout: 30000 }); await skipTour(m); await settle(m);
      await m.getByRole('navigation', { name: 'Editor sections' }).getByRole('button', { name: 'Template' }).click();
      await m.getByTestId('tpl-gallery-v3').waitFor({ timeout: 60000 }); await settle(m);
      const seen = await m.locator('.lf-c6-item [role="radio"][aria-checked="true"]').first().evaluate((el) => { const r = el.getBoundingClientRect(); return { slug: el.getAttribute('data-slug'), top: r.top, bottom: r.bottom, h: window.innerHeight }; });
      expect(seen.slug === 'dynamic-assembly', `the phone Template sheet marks ${seen.slug} as the selected card`);
      expect(seen.top >= 0 && seen.bottom <= seen.h, `the selected card is outside the phone screen when the Template sheet opens (top ${Math.round(seen.top)}, bottom ${Math.round(seen.bottom)}, screen ${seen.h})`);
      await phone.close();
      expect(!errors.length, `page errors: ${errors.slice(0, 3).join(' | ')}`);
    } finally {
      for (const id of ids) sqlRun(`delete from media_projects where id = '${id}'`);
      await ctx.close().catch(() => undefined);
    }
    expect(a11y.length === 0, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
