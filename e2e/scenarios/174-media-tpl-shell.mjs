// Media Lab 템플릿 개편 S2 (MEDIA_TEMPLATES_V3, 계약서 FT-TV3 F1~F8 · F1m~F8m): 내 3D 모델 프로젝트 →
// 갤러리 3D / 사진 구역 · 목적 칩(템플릿이 있는 것만) · 호버한 카드 한 장만 10칸으로 움직이고(떠나면 선택된 카드로) · reduced motion이면 정지 + 재생 단추 · 정보 단추의 카드 자세히(Esc 닫기) →
// Make it yours 5묶음(Look · Motion · Highlights · Audio · Branding, 한 번에 하나 · 요약 줄) + Also in this video(Text · Format · Details) →
// Mood 칩이 direction.atmosphere를 저장하고(고른 것만 — Default면 지움) 템플릿을 바꿔도 남음 · Feel이 direction.motion.feel을 저장 · 효과음 줄은 소리 엔진 전에는 숨김 · 내가 고른 값에만 점 →
// 폰 390px: 탭 Template · Look · Motion · Audio · More, 가로 스크롤 없음 · 44px · axe 다크 (편집기는 다크 전용).
// 플래그가 꺼진 실행(E2E_TPL_V3=0)은 지금 화면 그대로인지만 본다: 새 갤러리 · 새 묶음 없음. 끝나면 프로젝트를 지운다
import { AxeBuilder } from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { toSource, sourceContinue, findSmallTargets, openGroup } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab template overhaul S2: gallery sections + chips + one moving card, five Make-it-yours groups, Mood and Feel saved only when chosen and kept across templates, phone tabs, axe, flag-off unchanged',
  tags: ['media', 'studio', 'a11y', 'mobile', 'tplv3'],
  async run({ p, b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return;
    const v3 = process.env.E2E_TPL_V3 !== '0';
    const a11y = [];
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const x of r.violations.filter((y) => y.impact === 'serious' || y.impact === 'critical')) a11y.push(`${label}: ${x.id} (${x.impact}) — ${x.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const card = (page, slug) => page.getByTestId(`tpl-card-${slug}`);
    const saved = (page) => page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.getAttribute('data-state') === 'saved', null, { timeout: 15000 });
    const dir = (id) => JSON.parse(sql(`select coalesce(snapshot->'direction','null'::jsonb) from media_projects where id = '${id}'`));

    // 1. 새 프로젝트 (E2E Car · Cinematic Showcase · 9:16 · 20 s) → 편집기. 템플릿을 고르지 않은 3D 모델 프로젝트의 기본은 Cinematic Assembly라서, 아래의 "고른 카드 = 쇼케이스" · 20초 → Cinematic 18초 확인이 그대로 맞게 ?template=으로 쇼케이스를 고른다
    await p.goto(`${base}/studio/media/new?template=cinematic-reveal`);
    await toSource(h1(p));
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await sourceContinue(p);
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByLabel('Project name').fill(`E2E Car · Shell ${RUN}`);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `${base}/studio/media/projects/${id}`;
    try {
      await p.goto(`${project}/edit`);
      await card(p, 'cinematic-reveal').waitFor();

      if (!v3) {
        // 플래그 꺼짐 = 지금 화면 그대로: 새 갤러리 · 새 묶음 · Mood가 없고 옛 묶음(Build · Look · Sound · Format · Details)이 있다
        expect(await p.getByTestId('tpl-gallery-v3').count() === 0, 'the new gallery showed with the flag off');
        expect(await p.getByTestId('tpl-info-cinematic-reveal').count() === 0, 'a card details button showed with the flag off');
        for (const g of ['build', 'words', 'look', 'sound', 'format', 'details']) expect(await p.getByTestId(`mi-${g}-toggle`).count() === 1, `the ${g} group is missing with the flag off`);
        for (const g of ['motion', 'highlights', 'branding']) expect(await p.getByTestId(`mi-${g}-toggle`).count() === 0, `the ${g} group showed with the flag off`);
        await openGroup(p.getByTestId('mi-look-toggle'));
        expect(await p.getByTestId('mood-chips').count() === 0, 'Mood chips showed with the flag off');
        return;
      }

      // 2. 갤러리: 3D 구역 · 목적 칩(있는 것만) · 고른 카드는 체크 · 카드마다 정보 단추
      await p.getByTestId('tpl-gallery-v3').waitFor();
      const sec3d = p.getByTestId('tpl-section-3d');
      await sec3d.getByRole('heading', { name: '3D templates' }).waitFor();
      expect(await card(p, 'cinematic-reveal').getAttribute('aria-checked') === 'true', 'the current template is not marked');
      const chips = await p.locator('[data-testid^="tpl-chip-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('tpl-chip-', '')));
      // 칩은 템플릿이 있는 목적만이다: 설명서 홍보 둘을 Cinematic Assembly(빌드)로 대체해 Instructions 칩은 없다
      expect(chips.includes('showcase') && chips.includes('build') && !chips.includes('instructions'), `purpose chips are wrong (want showcase + build, no instructions): ${chips}`);
      expect(await sec3d.locator('[data-testid^="tpl-card-"]:not([data-testid^="tpl-card-bar-"])').first().getAttribute('data-testid') === 'tpl-card-cinematic-assembly' && await card(p, 'cinematic-assembly').locator('[data-testid^="tpl-recommended-"]').count() === 1, 'Cinematic Assembly is not the first, recommended card');
      expect(await p.getByTestId('tpl-info-cinematic-reveal').count() === 1, 'the card has no details button');
      // 목적 칩은 3D 구역을 거른다 (다시 누르면 풀림)
      const total = await sec3d.locator('[data-testid^="tpl-card-"]:not([data-testid^="tpl-card-bar-"])').count();
      await p.getByTestId('tpl-chip-build').click();
      const only = await sec3d.locator('[data-testid^="tpl-card-"]:not([data-testid^="tpl-card-bar-"])').count();
      expect(only > 0 && only < total, `the Build chip did not filter the cards (${only} of ${total})`);
      await p.getByTestId('tpl-chip-build').click();
      expect(await sec3d.locator('[data-testid^="tpl-card-"]:not([data-testid^="tpl-card-bar-"])').count() === total, 'the chip filter did not clear');

      // 3. 움직이는 미리보기: 선택된 카드 한 장만 (프레임 바가 한 장뿐 · 캔버스가 실제 프레임을 계속 그린다) → 다른 카드를 호버하면 그 카드만 → 떠나면 다시 선택 카드
      await p.getByTestId('tpl-card-bar-cinematic-reveal').waitFor({ timeout: 40000 });
      expect(await p.locator('[data-testid^="tpl-card-bar-"]').count() === 1, 'more than one card is moving');
      // 움직임은 카드 위 캔버스(미리보기와 같은 evaluate()로 6~8초 구간을 계속 그린다)의 화소로 본다 — 0.4초마다 떠서 서로 다른 모습이 셋 이상
      const looks = async (slug, tries = 20) => {
        const shots = [];
        for (let i = 0; i < tries && shots.length < 3; i++) {
          const px = await card(p, slug).locator('canvas[data-tpl-loop]').evaluate((c) => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, t.width, t.height).data; const o = []; for (let k = 0; k < d.length; k += 44) o.push(d[k], d[k + 1], d[k + 2]); return o; });
          const diff = (a, b) => a.reduce((n, v, k) => n + (Math.abs(v - b[k]) > 12 ? 1 : 0), 0);
          if (shots.every((s) => diff(s, px) > 20)) shots.push(px);
          await p.waitForTimeout(400);
        }
        return shots.length;
      };
      expect(await looks('cinematic-reveal') >= 3, 'the selected card did not move (fewer than 3 different pictures)');
      await card(p, 'cinematic-assembly').hover();
      await p.getByTestId('tpl-card-bar-cinematic-assembly').waitFor({ timeout: 60000 });
      expect(await p.locator('[data-testid^="tpl-card-bar-"]').count() === 1, 'two cards moved at once');
      expect(await looks('cinematic-assembly') >= 3, 'the hovered card did not move (fewer than 3 different pictures)');
      await p.mouse.move(700, 500);
      await p.getByTestId('tpl-card-bar-cinematic-reveal').waitFor({ timeout: 10000 });
      expect(await p.getByTestId('tpl-card-bar-cinematic-assembly').count() === 0, 'a card kept moving after the pointer left');

      // 4. 카드 자세히: 정보 단추 → 패널(이름 · 필요한 것 · 쓰기 단추), Esc로 닫고 정보 단추로 돌아온다
      await p.getByTestId('tpl-info-cinematic-assembly').click();
      const det = p.getByTestId('tpl-details'); await det.waitFor();
      await det.getByRole('heading', { name: 'What it needs' }).waitFor();
      expect(await det.getByTestId('tpl-details-use').isVisible(), 'the details have no use button');
      await axe(p, 'card details');
      await p.keyboard.press('Escape'); await det.waitFor({ state: 'detached' });
      expect(await p.evaluate(() => document.activeElement?.getAttribute('data-testid')) === 'tpl-info-cinematic-assembly', 'focus did not return to the info button');

      // 5. reduced motion: 정지 그림 + 재생 단추 (자동으로 안 움직인다)
      {
        const storageState = await p.context().storageState();
        const rm = await b.newContext({ storageState, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const r = ready(await rm.newPage());
        await r.goto(`${project}/edit`); await card(r, 'cinematic-reveal').waitFor();
        await r.getByTestId('tpl-play-cinematic-reveal').waitFor({ timeout: 40000 });
        await r.waitForTimeout(1500);
        expect(await r.locator('[data-testid^="tpl-card-bar-"]').count() === 0, 'a card moved with reduced motion on');
        await rm.close();
      }

      // 6. Make it yours: 5묶음 (한 번에 하나) + Also in this video
      const groups = ['look', 'motion', 'highlights', 'sound', 'branding'];
      for (const g of groups) expect(await p.getByTestId(`mi-${g}-toggle`).count() === 1, `the ${g} group is missing`);
      for (const g of ['words', 'format', 'details']) expect(await p.getByTestId(`mi-${g}-toggle`).count() === 1, `the ${g} row is missing`);
      expect(await p.getByTestId('mi-sound-toggle').innerText().then((x) => /Audio/.test(x)), 'the sound group is not named Audio');
      expect(await p.getByTestId('mi-build-toggle').count() === 0 && await p.getByTestId('mi-tour-toggle').count() === 0, 'the old Build · Tour groups are still there');
      // 한 번에 하나: 하나를 펼치면 다른 것이 닫힌다 · 닫은 머리글은 값 한 줄
      await openGroup(p.getByTestId('mi-look-toggle'));
      expect(await p.getByTestId('mi-look-toggle').getAttribute('aria-expanded') === 'true', 'Look did not open');
      await p.getByTestId('mi-branding-toggle').click();
      expect(await p.getByTestId('mi-look-toggle').getAttribute('aria-expanded') === 'false' && await p.getByTestId('mi-branding-toggle').getAttribute('aria-expanded') === 'true', 'two groups were open');
      await p.getByTestId('mi-branding-body').getByTestId('mi-ending-card').waitFor();
      // 효과음 줄은 소리 엔진 전에는 숨긴다
      await p.getByTestId('mi-sound-toggle').click();
      expect(await p.getByTestId('mi-sfx').count() === 0, 'the sound effects row shows before there is a sound engine');
      await axe(p, 'make it yours audio');

      expect(await p.getByTestId('mi-look-chose').count() === 0 && await p.getByTestId('mi-motion-chose').count() === 0, 'a dot showed before the person chose anything');
      // 7. Mood: 아무것도 안 고르면 direction에 없다 → Pure를 고르면 저장 → 템플릿을 바꿔도 남는다 → Default가 지운다
      expect(dir(id)?.atmosphere === undefined, 'a mood was saved before the person picked one');
      await p.getByTestId('mi-look-toggle').click();
      await p.getByTestId('mood-chips').getByRole('button', { name: /Pure/ }).click();
      // 사람이 배경을 직접 고른 적이 없으니 묻지 않고 바뀐다
      await saved(p);
      expect(dir(id)?.atmosphere === 'pure', `the mood was not saved: ${JSON.stringify(dir(id))}`);
      expect(sql(`select count(*) from media_projects where id='${id}' and snapshot->'scenes'->0->'environment'->>'background' = 'studio_light'`) === '1', 'the mood did not change the backdrop');
      // 헤더에 점: 내가 고른 값이 있다
      expect(await p.getByTestId('mi-look-chose').count() === 1, 'no dot on the Look header after picking a mood');
      await p.getByTestId('mi-motion-toggle').click();
      await p.getByTestId('feel-seg').getByRole('radio', { name: 'Aggressive' }).click();
      await saved(p);
      expect(dir(id)?.motion?.feel === 'bold', `the feel was not saved: ${JSON.stringify(dir(id))}`);
      await card(p, 'hero-reveal').click();
      await p.getByTestId('tpl-memo').or(p.locator('[data-testid="tpl-card-hero-reveal"][aria-checked="true"]')).first().waitFor();
      await saved(p);
      const kept = dir(id);
      expect(kept?.atmosphere === 'pure' && kept?.motion?.feel === 'bold', `the mood or feel was lost on a template change: ${JSON.stringify(kept)}`);
      // Default: 지운다
      await p.getByTestId('mi-look-toggle').click();
      await p.getByTestId('mood-chips').getByRole('button', { name: 'Default' }).click();
      await saved(p);
      expect(dir(id)?.atmosphere === undefined, 'Default did not clear the saved mood');
      // Reset: Feel도 지운다
      await p.getByTestId('mi-motion-toggle').click();
      await p.getByTestId('motion-reset').click(); await saved(p);
      expect(dir(id)?.motion === undefined, `Reset did not clear the feel: ${JSON.stringify(dir(id))}`);

      // 7b. Cinematic (S9 후속): 20초(마법사 기본)에서 카드를 고르면 18초 · Mood 칩은 장면을 다시 짠다(배경 · 후처리 · 길이 그대로) · Undo 한 번으로 돌아온다
      await card(p, 'cinematic').click();
      await p.locator('[data-testid="tpl-card-cinematic"][aria-checked="true"]').waitFor(); await saved(p);
      expect(sql(`select duration_s from media_projects where id='${id}'`) === '18', `Cinematic did not take its own 18 s: ${sql(`select duration_s from media_projects where id='${id}'`)}`);
      const bgOf = () => sql(`select (snapshot->'scenes'->0->'environment'->>'background') || '|' || coalesce(snapshot->'post'->>'vignette', '-') || '|' || coalesce(snapshot->'post'->>'grain', '-') || '|' || (snapshot->>'durationFrames') from media_projects where id='${id}'`);
      const before = bgOf();
      if (!(await p.getByTestId('mood-chips').isVisible())) await p.getByTestId('mi-look-toggle').click();
      await p.getByTestId('mood-chips').getByRole('button', { name: /Pure/ }).click(); await saved(p);
      const pure = bgOf();
      expect(dir(id)?.atmosphere === 'pure' && pure !== before && pure.startsWith('studio_light|') && pure.endsWith('|540'), `the Pure mood did not rebuild Cinematic: ${before} -> ${pure} ${JSON.stringify(dir(id))}`);
      await p.getByRole('button', { name: 'Undo' }).last().click(); await saved(p);
      expect(bgOf() === before && dir(id)?.atmosphere === undefined, `Undo did not bring the mood back: ${bgOf()} vs ${before}`);

      // 8. axe (다크 — 편집기는 다크 전용, 110)
      await axe(p, 'desktop dark');
      // 편집기는 다크 전용이다 (110) — 라이트 테마가 따로 없어 axe는 다크로 본다

      // 9. 폰 390px: 탭 다섯 · 시트 · 가로 스크롤 없음 · 44px
      {
        const storageState = await p.context().storageState();
        const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
        const m = ready(await phone.newPage());
        await m.goto(`${project}/edit`);
        const tabs = m.getByRole('navigation', { name: 'Editor sections' });
        await tabs.getByRole('button', { name: 'Template' }).waitFor();
        const names = await tabs.getByRole('button').allInnerTexts();
        expect(names.map((x) => x.trim()).join(',') === 'Template,Look,Motion,Audio,More', `the phone tabs are ${names}`);
        const over = () => m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        for (const tab of ['Template', 'Look', 'Motion', 'Audio', 'More']) {
          await tabs.getByRole('button', { name: tab }).click();
          const sheet = m.getByRole('dialog').last(); await sheet.waitFor();
          await settle(m);
          expect(await over() <= 1, `the ${tab} sheet made the phone page ${await over()}px wider`);
          const small = (await m.evaluate(findSmallTargets)).filter((x) => !x.inline);
          expect(small.length === 0, `${tab} sheet has targets under 44px: ${JSON.stringify(small.slice(0, 3))}`);
          await axe(m, `phone ${tab} sheet`);
          await m.getByRole('button', { name: 'Done' }).first().click(); await sheet.waitFor({ state: 'detached' });
        }
        // More 시트의 줄은 각자 시트를 연다 (Highlights · Branding · Text · Format)
        await tabs.getByRole('button', { name: 'More' }).click();
        await m.getByTestId('mi-more').getByRole('button', { name: /Logo & ending/ }).click();
        await m.getByRole('dialog').last().getByText(/Made with LEFA/).waitFor();
        await phone.close();
      }
      expect(a11y.length === 0, `axe: ${a11y.join(' ; ')}`);
    } finally {
      sql(`delete from media_projects where id = '${id}'`);
    }
  },
};
