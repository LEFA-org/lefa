// Media Lab 이미지 모드 글자 패널 (D25 FT-MI-T0 · T1 · T2 · T3 · T3b · TM1): 글자 레이어를 고르면(캔버스 클릭이든 Layers 목록이든 — 같은 선택 하나) 오른쪽 칸이 글자 패널로 바뀐다.
// 이미지 전체 버튼 · Esc · 빈 곳 누르기로 돌아간다 → 글꼴 목록(사이드바 안 화면, 5개 · 기본 표시 · 저작권 링크 · 화살표 키 + Enter) → 굵기 · 크기 → 글자 색: 견본 · 색 번호(직접 입력, 틀린 값은 안내) ·
// 대비가 낮으면 안내 + "잘 보이는 색 쓰기" · 브랜드 프리셋이 있을 때만 브랜드 색 줄 → 캔버스(미리보기)에 바로 반영 → 저장하고 새로고침해도 그대로 → 내보낸 PNG에 그 색이 칠해지고 글꼴이 바뀌면 그림도 달라진다 →
// ko · ja 문구 → axe(라이트 · 다크, 애니메이션이 끝난 뒤) · 휴대폰 390px: 글자를 탭하면 아래 시트(가로 스크롤 없음 · 44px · 글자가 시트에 가려지지 않음).
// 이 시나리오만의 새 계정(e2e-*@lefa.local — 끝나면 e2e:cleanup이 지운다)으로 돈다. 꺼진 모습(E2E_MEDIA_V2=0)은 169가 본다
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { AxeBuilder } from '@axe-core/playwright';
import { exportReady, exportSettled, startExport } from '../export-panel.mjs';
import { findSmallTargets } from '../lib.mjs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** 어두운 사진 (연두색 글자가 또렷이 보이게 — 색이 번지는 사진은 연두와 같은 색이 섞여 센 수가 흐려진다) */
function photo(w = 400, h = 500) {
  const rows = [];
  for (let y = 0; y < h; y++) { const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = 30 + Math.floor((x * 20) / w); row[2 + x * 3] = 30; row[3 + x * 3] = 60 + Math.floor((y * 40) / h); } rows.push(row); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export default {
  name: 'Media Lab image mode text panel: pick a text layer (canvas or Layers) and the right sidebar becomes the Text panel, font list, weight, size, colour swatches and code, low-contrast hint, brand colours, preview, save, export PNG, ko/ja, axe, phone sheet',
  tags: ['media', 'studio', 'a11y', 'mobile', 'image'],
  async run({ b, base, expect, ready }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 169
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const stamp = Date.now();
    const cookie = randomBytes(24).toString('base64url');
    const uid = sqlRun(`with u as (insert into users (email, password_hash, email_verified_at) values ('e2e-imt-${stamp}@lefa.local', 'x', now()) returning id),
      pr as (insert into profiles (user_id, display_name, handle) select id, 'Mira Brick', 'e2e_imt_${stamp.toString(36)}' from u returning user_id),
      s as (insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from pr returning user_id)
      select user_id from s`);
    const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
    await ctx.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: 'dark', url: base }]);
    const p = ready(await ctx.newPage());
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations().filter((x) => x.effect?.getComputedTiming().iterations !== Infinity).map((x) => x.finished.catch(() => undefined))));
    const skipTour = async (page) => { for (let i = 0; i < 3; i++) { const t = page.getByRole('button', { name: 'Skip tour' }); if (await t.count()) { await t.first().click().catch(() => undefined); await page.waitForTimeout(400); } } };
    const a11y = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const small = async (page, label, scope) => {
      await settle(page);
      const list = (await page.evaluate(findSmallTargets)).filter((s) => !s.inline && scope.test(s.sel + s.name));
      expect(!list.length, `${label}: targets under 44px: ${list.slice(0, 6).map((s) => `${s.sel} ${s.name} ${s.w}×${s.h}`).join(', ')}`);
    };
    const noSideways = async (page, label) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label}: the page scrolls sideways`);
    /** 미리보기에 그려진 글자 줄(제목)의 글꼴 · 색 · 굵기 */
    const look = (page, title) => page.evaluate((t) => {
      const li = [...document.querySelectorAll('.lf-mq-preview__texts li')].find((x) => x.textContent.includes('Tower'));
      const el = li?.querySelector('.lf-mle-txt-lines'); if (!el) return null;
      const cs = getComputedStyle(el); return { family: cs.fontFamily, color: cs.color, weight: cs.fontWeight, size: cs.fontSize };
    }, title);
    const waitLook = (page, title, want, label) => page.waitForFunction(([t, w]) => {
      const li = [...document.querySelectorAll('.lf-mq-preview__texts li')].find((x) => x.textContent.includes('Tower'));
      const el = li?.querySelector('.lf-mle-txt-lines'); if (!el) return false;
      const cs = getComputedStyle(el);
      return (!w.family || cs.fontFamily.includes(w.family)) && (!w.color || cs.color === w.color) && (!w.weight || cs.fontWeight === w.weight);
    }, [title, want], { timeout: 15000 }).catch(async () => { throw new Error(`${label}: the preview text is ${JSON.stringify(await look(page, title))}, want ${JSON.stringify(want)} (texts: ${JSON.stringify(await page.locator('.lf-mq-preview__texts li').allInnerTexts())})`); });
    const saved = async (page, id, pred, label) => {
      for (let i = 0; i < 80; i++) { const s = JSON.parse(sqlRun(`select coalesce(snapshot::text, 'null') from media_projects where id = '${id}'`)); if (s && pred(s)) return s; await page.waitForTimeout(500); }
      throw new Error(`${label}: the saved project does not have it`);
    };
    const textClip = (snap, title) => snap.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).find((c) => c.text?.content === title || c.text?.binding === 'title');

    // 1. 이미지 프로젝트 하나 + 글자 둘 (작품 이름 · 만든 이)
    const title = `Tower ${stamp}`;
    await p.goto(`${base}/studio/media/new?kind=image`, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.locator('label.lf-mwiz__card', { hasText: 'A photo' }).click();
    await p.getByTestId('mv2-photo-input').setInputFiles({ name: 'tower.png', mimeType: 'image/png', buffer: photo() });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/edit$/, { timeout: 60000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const editUrl = `${base}/studio/media/projects/${id}/edit`;
    await p.getByTestId('image-layers').waitFor(); await skipTour(p);
    await p.locator('label', { hasText: 'Work name' }).first().click();
    await p.locator('label', { hasText: 'Creator name' }).first().click();
    await p.getByRole('button', { name: `Text: ${title}` }).waitFor({ timeout: 15000 });
    const panel = p.getByTestId('image-text-panel'); const mine = p.getByTestId('make-it-yours');
    expect(await panel.count() === 0 && await mine.count() === 1, 'T0: the text panel shows before a text is picked');
    expect(await p.getByTestId('image-text-sheet').count() === 0, 'T0: the phone sheet shows on the desktop');

    // 2. 선택 하나: 캔버스 클릭 → 패널 · Layers 줄이 눌린 상태, 이미지 전체 버튼 → 돌아감, Layers에서 골라도 같은 패널, Esc · 빈 곳 · 글자 아닌 레이어
    await p.getByRole('button', { name: `Text: ${title}` }).click();
    await panel.waitFor();
    expect(await mine.count() === 0, 'T1: the Make your image sidebar stays after a text is picked');
    expect(await p.locator('[data-layer-clip][aria-pressed=true]').count() === 1, 'the Layers row of the picked text is not pressed');
    expect((await panel.getByRole('heading', { level: 2 }).innerText()) === title, `T1 title: ${await panel.getByRole('heading', { level: 2 }).innerText()}`);
    expect((await panel.innerText()).includes('Text · Work name'), 'T1: the subtitle does not say Text · Work name');
    await panel.getByTestId('image-text-back').click();
    await mine.waitFor();
    expect(await panel.count() === 0, 'the Whole image button leaves the text panel open');
    await p.waitForFunction(() => document.activeElement?.hasAttribute('data-layer-clip'), null, { timeout: 5000 }).catch(() => { throw new Error('focus does not return to the Layers row'); });
    await p.locator('[data-layer-clip]').filter({ hasText: title }).click();
    await panel.waitFor();
    expect(await p.getByRole('button', { name: `Text: ${title}` }).getAttribute('aria-pressed') === 'true', 'picking from Layers does not select the text on the canvas');
    await p.keyboard.press('Escape');
    await mine.waitFor();
    expect(await panel.count() === 0, 'Esc does not go back to the whole image');
    await p.getByRole('button', { name: `Text: ${title}` }).click(); await panel.waitFor();
    await p.locator('.lf-mq-preview__wrap').click({ position: { x: 6, y: 6 } });
    await mine.waitFor();
    expect(await panel.count() === 0, 'clicking empty space in the preview does not go back');
    await p.locator('[data-layer-clip]').filter({ hasText: title }).click(); await panel.waitFor();
    await p.getByTestId('image-layer').filter({ hasText: 'Photo' }).click();
    await mine.waitFor();
    expect(await panel.count() === 0, 'a layer that is not text opens the text panel');
    // 두 번째 글자를 고르면 그 글자의 패널 (이름이 바뀐다)
    await p.locator('[data-layer-clip]').nth(1).click(); await panel.waitFor();
    expect(await panel.getByRole('heading', { level: 2 }).innerText() !== title && /Text · Creator name/.test(await panel.innerText()), `the second text does not open its own panel: ${await panel.innerText()}`);
    await p.getByRole('button', { name: `Text: ${title}` }).click();
    await panel.getByRole('heading', { level: 2, name: title }).waitFor();

    // 3. 글자 모양: 글꼴 줄 → 목록 (사이드바 안 화면)
    expect((await panel.getByTestId('image-text-font').innerText()).includes('Wanted Sans'), 'T1: the font row is not Wanted Sans');
    expect(await panel.getByRole('radio', { name: 'Bold' }).isChecked(), 'T1: Bold is not the default weight');
    await axe(p, 'dark · text panel (T1)');
    await panel.getByTestId('image-text-font').click();
    const list = panel.getByTestId('image-text-fontlist'); await list.waitFor();
    const opts = list.getByRole('option');
    expect(await opts.count() === 5, `T2: ${await opts.count()} fonts, want 5`);
    expect((await opts.allInnerTexts()).map((x) => x.split('\n').join(' ')).some((x) => /Wanted Sans/.test(x) && /Default/.test(x)), 'T2: Wanted Sans is not tagged Default');
    expect(await opts.nth(0).getAttribute('aria-selected') === 'true', 'T2: the current font is not selected');
    expect((await panel.getByTestId('image-text-licences').getAttribute('href')) === '/licenses', 'T2: the licence link does not go to /licenses');
    expect(await panel.getByRole('heading', { name: 'Choose a font' }).count() === 1 && await panel.getByTestId('image-text-font').count() === 0, 'T2: the font list does not replace the panel');
    await settle(p); await axe(p, 'dark · font list (T2)');
    // 화살표 키 + Enter: 다음 글꼴(Noto Serif)을 골라 캔버스에 바로 반영 (목록은 열려 있다)
    await opts.nth(0).focus();
    await p.keyboard.press('ArrowDown');
    expect(await p.evaluate(() => document.activeElement?.getAttribute('data-font')) === 'noto-serif', 'T2: ArrowDown does not move to Noto Serif');
    await p.keyboard.press('Enter');
    await waitLook(p, title, { family: 'Noto Serif KR' }, 'T2 font');
    expect(await opts.nth(1).getAttribute('aria-selected') === 'true' && await list.count() === 1, 'T2: choosing a font closes the list or does not mark it');
    // Esc는 한 단계만: 목록 → 글자 패널 (이미지 전체로 가지 않는다)
    await p.keyboard.press('Escape');
    await panel.getByTestId('image-text-font').waitFor();
    expect(await panel.count() === 1 && await mine.count() === 0, 'Esc in the font list leaves the text panel');
    expect((await panel.getByTestId('image-text-font').innerText()).includes('Noto Serif'), 'the font row does not show Noto Serif');
    // 굵기: Noto Serif는 Regular · Bold 둘뿐 (Medium 없음)
    expect(await panel.getByRole('radio', { name: 'Medium' }).count() === 0 && await panel.getByRole('radio', { name: 'Regular' }).count() === 1, 'the weight choices do not follow the font');
    await panel.getByRole('radio', { name: 'Regular' }).click();
    await waitLook(p, title, { weight: '400' }, 'weight');
    await panel.getByRole('radio', { name: 'Bold' }).click();
    await waitLook(p, title, { weight: '700' }, 'weight back');
    // 크기 (글자 상자 높이도 같이 — 영상 Fine-tune과 같은 규칙)
    const before = (await look(p, title)).size;
    await panel.getByTestId('image-text-size').fill('84');
    await p.waitForFunction((was) => { const el = [...document.querySelectorAll('.lf-mq-preview__texts .lf-mle-txt-lines')][0]; return el && getComputedStyle(el).fontSize !== was; }, before, { timeout: 10000 });

    // 4. 글자 색: 견본 · 대비 안내(T3) · 색 번호(T3b)
    expect(await panel.getByTestId('image-text-colours').getByRole('radio').count() === 7, 'T3: there are not six swatches and a custom one');
    expect(await panel.getByTestId('image-text-brand').count() === 0, 'the brand row shows without a brand preset');
    expect(await panel.getByTestId('image-text-recent').count() === 0, 'a recent colours row shows');
    await panel.getByRole('radio', { name: 'Ink' }).click();
    await waitLook(p, title, { color: 'rgb(22, 22, 22)' }, 'Ink swatch');
    const warn = panel.getByTestId('text-low-contrast'); await warn.waitFor();
    expect(/reads at \d+\.\d : 1/.test(await warn.innerText()) && await warn.getByRole('button', { name: 'Add outline' }).count() === 1, 'T3: the low-contrast hint is missing its buttons');
    expect((await panel.getByTestId('image-text-colour-now').innerText()).includes('Ink · #161616'), `T3: caption ${await panel.getByTestId('image-text-colour-now').innerText()}`);
    await axe(p, 'dark · low contrast (T3)');
    await warn.getByRole('button', { name: 'Use best contrast' }).click();
    await waitLook(p, title, { color: 'rgb(255, 255, 255)' }, 'best contrast');
    expect(await warn.count() === 0, 'T3: the hint stays after the fix');
    // 색 번호: 맞게 치면 바로 반영, 일곱 번째 견본이 그 색으로 ring
    const code = panel.getByTestId('image-text-code');
    await code.fill('#8bd17c');
    await waitLook(p, title, { color: 'rgb(139, 209, 124)' }, 'colour code');
    expect(await panel.getByTestId('image-text-custom').getAttribute('aria-checked') === 'true' && (await panel.getByTestId('image-text-colour-now').innerText()).includes('#8BD17C'), 'T3b: the custom swatch is not shown as picked');
    expect(await code.inputValue() === '#8BD17C', `T3b: the code field shows ${await code.inputValue()}`);
    await axe(p, 'dark · custom colour (T3b)');
    // 틀린 값: 마지막으로 맞은 색을 지키고, 칸을 떠나면 안내
    await code.fill('#8bd1'); await code.blur();
    await panel.getByTestId('image-text-code-error').waitFor();
    expect((await panel.getByTestId('image-text-code-error').innerText()) === 'Type # and 6 letters or digits, like #F2C94C.', 'T3b: the error text differs');
    expect((await look(p, title)).color === 'rgb(139, 209, 124)', 'an incomplete colour changed the preview');
    await code.fill('8BD17C'); // 다시 맞게 (대문자 · # 없이)
    await p.waitForFunction(() => !document.querySelector('[data-testid=image-text-code-error]'));
    // 되돌리기: 색 번호 칸에서 바꾼 색도 편집기의 이력에 들어간다 (이어 친 것은 한 단계로 묶이므로 몇 단계인지는 보지 않고, 되돌리면 노랑이 아니다)
    await p.getByRole('button', { name: 'Undo' }).click();
    await p.waitForFunction(() => { const el = document.querySelector('.lf-mq-preview__texts li .lf-mle-txt-lines'); return el && getComputedStyle(el).color !== 'rgb(242, 201, 76)'; }, null, { timeout: 10000 });
    await code.fill('#8bd17c'); await waitLook(p, title, { color: 'rgb(139, 209, 124)' }, 'green once more');
    // 만든이 글자는 그대로
    expect(await p.evaluate((t) => { const li = [...document.querySelectorAll('.lf-mq-preview__texts li')].find((x) => !x.textContent.includes('Tower')); return li && getComputedStyle(li.querySelector('.lf-mle-txt-lines')).color; }, title) === 'rgb(255, 255, 255)', 'the other text changed colour');

    // 5. 저장하고 새로고침해도 그대로
    const s1 = await saved(p, id, (s) => textClip(s, title)?.textStyle?.color === '#8bd17c' && textClip(s, title)?.textStyle?.family === 'noto-serif', 'colour + font');
    expect(textClip(s1, title).textStyle.size === 84 && textClip(s1, title).textStyle.weight === 700, `the saved size/weight: ${JSON.stringify(textClip(s1, title).textStyle)}`);
    const other = s1.tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'creator');
    expect(other && !other.textStyle?.family && other.textStyle?.color === '#ffffff', `the other text's style changed: ${JSON.stringify(other?.textStyle)}`);
    expect(s1.scenes.length === 1 && s1.tracks.flatMap((t) => t.clips).every((c) => c.startFrame === 0 && !c.textAnim), 'the saved project broke the image rules');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByRole('button', { name: `Text: ${title}` }).click(); await panel.waitFor();
    await waitLook(p, title, { family: 'Noto Serif KR', color: 'rgb(139, 209, 124)' }, 'after reload');
    expect((await panel.getByTestId('image-text-font').innerText()).includes('Noto Serif') && await panel.getByTestId('image-text-code').inputValue() === '#8BD17C', 'the panel does not show the saved font and colour after a reload');

    // 6. 브랜드 프리셋이 있으면 브랜드 색 줄 (색 1~3개) — 누르면 그 색
    sqlRun(`insert into brand_presets (owner_id, name, data) values ('${uid}', 'E2E brand', '{"colors":["#d32f2f","#ffd54f","#1e3a8a"],"font":"wanted-sans","titleWeight":700,"bodyWeight":500,"align":"left","handle":null,"outro":null}')`);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByRole('button', { name: `Text: ${title}` }).click(); await panel.waitFor();
    const brand = panel.getByTestId('image-text-brand'); await brand.waitFor();
    expect(await brand.getByRole('button').count() === 3 && (await brand.innerText()).includes('Your kit colours') && (await brand.innerText()).includes('Colours from your saved kit.'), 'T3b: the brand row is not three swatches with its caption');
    await brand.getByRole('button', { name: 'Kit colour 2' }).click();
    await waitLook(p, title, { color: 'rgb(255, 213, 79)' }, 'brand colour');
    expect(await brand.getByRole('button', { name: 'Kit colour 2' }).getAttribute('aria-pressed') === 'true', 'the picked brand colour is not marked');
    await axe(p, 'dark · brand colours (T3b)');
    await panel.getByTestId('image-text-code').fill('#8bd17c');
    await waitLook(p, title, { color: 'rgb(139, 209, 124)' }, 'green again');

    // 7. 내보낸 PNG: 같은 색이 칠해지고 (연두 픽셀), 글꼴이 바뀌면 그림도 달라진다
    const exportPng = async () => {
      await p.getByRole('link', { name: 'Export image' }).click();
      await p.getByTestId('export-panel').getByRole('dialog').waitFor({ timeout: 30000 }); await exportSettled(p);
      await p.getByRole('radio', { name: 'PNG' }).click();
      await startExport(p); await exportReady(p);
      return p.getByTestId('export-result').evaluate(async (img) => {
        await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data; let green = 0; let sum = 0;
        for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - 139) < 10 && Math.abs(d[i + 1] - 209) < 10 && Math.abs(d[i + 2] - 124) < 10) green++; sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) >>> 0; }
        return { green, sum, w: c.width, h: c.height };
      });
    };
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    const serif = await exportPng();
    expect(serif.green > 400, `the exported PNG has ${serif.green} pixels of the picked colour`);
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByRole('button', { name: `Text: ${title}` }).click(); await panel.waitFor();
    await panel.getByTestId('image-text-font').click();
    await panel.getByTestId('image-text-fontopt').first().click(); // Wanted Sans (기본)
    await waitLook(p, title, { family: 'Wanted Sans' }, 'default font again');
    await p.getByTestId('save-state').getByText('Saved').waitFor({ timeout: 20000 });
    await saved(p, id, (s) => !textClip(s, title)?.textStyle?.family, 'default font');
    const sans = await exportPng();
    expect(sans.green > 400, `the second PNG has ${sans.green} pixels of the picked colour`);
    expect(sans.sum !== serif.sum && sans.w === serif.w && sans.h === serif.h, 'changing the font did not change the exported image');

    // 8. ko · ja 문구 (줄바꿈 · 번역 키: "Weight"는 글자 굵기 문맥)
    for (const [lang, want] of [['ko', ['이미지 전체', '글자 레이어', '글자 모양', '글꼴', '굵기', '글자 색', '색 번호', '내 키트 색', '바꾼 것은 이 글자에만 적용돼요. Esc를 누르면 이미지 전체로 돌아가요.']], ['ja', ['画像全体', 'テキストレイヤー', '文字の見た目', 'フォント', '太さ', '文字色', 'カラーコード', 'キットの色']]]) {
      const c = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
      await c.addCookies([{ name: 'lefa_lang', value: lang, url: base }]);
      const q = ready(await c.newPage());
      await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
      await q.getByTestId('image-layer').first().click();
      const pn = q.getByTestId('image-text-panel'); await pn.waitFor();
      const txt = await pn.innerText();
      for (const w of want) expect(txt.includes(w), `${lang}: the text panel has no "${w}": ${txt.replace(/\n/g, ' | ')}`);
      expect(!txt.includes('무게'), `${lang}: Weight is translated as 무게`);
      await pn.getByTestId('image-text-font').click();
      const ft = await pn.innerText();
      for (const w of lang === 'ko' ? ['글꼴 고르기', '브릭으로 만든 나의 작은 마을', '한글 · 영문', '글꼴 저작권 보기', '글꼴에 없는 글자는 기본 글꼴이나 시스템 글꼴로 나와요.'] : ['フォントを選ぶ', 'ブロックで作った小さな町', '韓国語 · 英語', 'フォントのライセンスを見る']) expect(ft.includes(w), `${lang}: the font list has no "${w}"`);
      await q.keyboard.press('Escape');
      await pn.getByTestId('image-text-code').fill('#161616');
      await q.getByTestId('text-low-contrast').waitFor();
      expect((await q.getByTestId('text-low-contrast').innerText()).includes(lang === 'ko' ? '대비가' : 'コントラスト'), `${lang}: the low-contrast hint is not translated`);
      await c.close();
    }
    // (위 ko · ja 확인에서 색을 어둡게 바꿨다 — 이 프로젝트는 아래 라이트 · 휴대폰 확인에 쓰므로 되돌린다)
    await p.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(p);
    await p.getByRole('button', { name: `Text: ${title}` }).click(); await panel.waitFor();
    await panel.getByTestId('image-text-code').fill('#ffffff');
    await waitLook(p, title, { color: 'rgb(255, 255, 255)' }, 'back to white');

    // 9. 라이트
    const light = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 1440, height: 1000 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const q = ready(await light.newPage());
    await q.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(q);
    await q.getByRole('button', { name: `Text: ${title}` }).click(); await q.getByTestId('image-text-panel').waitFor();
    await axe(q, 'light · text panel');
    await q.getByTestId('image-text-font').click(); await q.getByTestId('image-text-fontlist').waitFor();
    await axe(q, 'light · font list');
    await light.close();

    // 10. 휴대폰 390px: 글자를 탭하면 아래 시트 (T0의 사이드바 대신) — 가로 스크롤 없음 · 44px · 글자가 시트에 가려지지 않음
    const phone = await b.newContext({ storageState: await ctx.storageState(), viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(editUrl, { waitUntil: 'networkidle' }); await skipTour(m);
    const gotIt = m.getByRole('button', { name: 'Got it' }); if (await gotIt.count()) await gotIt.click();
    await m.getByRole('navigation', { name: 'Editor sections' }).waitFor();
    expect(await m.getByTestId('image-text-sheet').count() === 0, 'TM1: the sheet shows before a text is tapped');
    await m.getByRole('button', { name: `Text: ${title}` }).tap();
    const sheet = m.getByTestId('image-text-sheet'); await sheet.waitFor();
    await settle(m);
    expect((await sheet.getByRole('heading', { level: 2 }).innerText()) === `Text · ${title}`, `TM1 title: ${await sheet.getByRole('heading', { level: 2 }).innerText()}`);
    const ring = await m.evaluate(() => [document.querySelector('[data-testid=quick-text]').getBoundingClientRect().bottom, document.querySelector('[data-testid=image-text-sheet]').getBoundingClientRect().top]);
    expect(ring[0] <= ring[1] + 1, `TM1: the sheet covers the picked text (${ring[0]} > ${ring[1]})`);
    await noSideways(m, 'phone text sheet');
    await small(m, 'phone text sheet', /lf-mit|ult-input|ult-segmented|ult-button/);
    await axe(m, 'dark · phone text sheet (TM1)');
    await sheet.getByTestId('image-text-font').tap();
    await sheet.getByTestId('image-text-fontlist').waitFor(); await settle(m);
    await noSideways(m, 'phone font list'); await small(m, 'phone font list', /lf-mit|ult-button/);
    await axe(m, 'dark · phone font list');
    await sheet.getByTestId('image-text-fontopt').nth(2).tap(); // Black Han Sans
    await waitLook(m, title, { family: 'Black Han Sans' }, 'phone font');
    await sheet.getByTestId('image-text-fonts-back').tap();
    await sheet.getByTestId('image-text-done').waitFor();
    await sheet.getByTestId('image-text-done').tap();
    await sheet.waitFor({ state: 'detached' });
    expect(await m.getByRole('navigation', { name: 'Editor sections' }).isVisible(), 'Done does not bring the tab bar back');
    await phone.close();

    await ctx.close();
    expect(!a11y.length, `axe: ${a11y.join('; ')}`);
  },
};
