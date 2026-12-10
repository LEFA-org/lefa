// 진짜 변환 · 부품 목록 (P1): 실제 LDraw 파일(.mpd, 부분 모델 두 겹 · 본색 16 이어받기)을 화면에서 올린다 → 워커가 진짜 litor-pack으로 변환한다(가짜 없음) →
// 3D 뷰어가 뜨고 "29 pieces · 9 different parts"(부품 번호 + 색 단위, 부품 목록 줄 수와 같다)를 보이며 부품을 누르면 그 부품의 개수가 나온다 → 부품 목록(공개 · 편집기)의 부품 · 색 · 개수가 파일에서 따로 센 값과 같다 →
// 내보내기(parts.json · Wanted List XML · CSV)도 같다 → 이 구간에 콘솔 오류가 없다.
// 정답은 앱이 아니라 e2e/fixtures/parts-real.mpd에서 이 파일의 센 코드(countFixture)와 손으로 센 값(HAND)으로 구한다. 둘이 다르면 고정 파일이 잘못된 것이다.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { editorTab, publishProject } from '../lib.mjs';

const FIXTURE = fileURLToPath(new URL('../fixtures/parts-real.mpd', import.meta.url));

/** LDraw 파일 하나를 읽어 (부품 번호, 색)별 개수를 센다: `0 FILE`로 나뉜 부분 모델은 부른 만큼 곱하고, 색 16은 부르는 쪽 색을 이어받는다 */
function countFixture(text) {
  const files = new Map(); let cur = null; let first = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const f = /^0\s+FILE\s+(.+)$/i.exec(line);
    if (f) { cur = f[1].trim().toLowerCase(); files.set(cur, []); first ??= cur; continue; }
    const m = /^1\s+(\d+)\s+(?:-?[\d.]+\s+){12}(.+)$/.exec(line);
    if (m && cur) files.get(cur).push({ color: Number(m[1]), ref: m[2].trim().toLowerCase() });
  }
  const out = new Map();
  const walk = (name, inherited, times) => {
    for (const l of files.get(name)) {
      const color = l.color === 16 ? inherited : l.color;
      if (files.has(l.ref)) walk(l.ref, color, times);
      else { const k = `${l.ref.replace(/\.dat$/, '')}:${color}`; out.set(k, (out.get(k) ?? 0) + times); }
    }
  };
  walk(first, 16, 1);
  return out;
}
// 파일을 눈으로 보고 손으로 센 값 (부품 번호:LDraw 색 → 개수) — 파일 첫머리 주석과 같다
const HAND = new Map([['3001:4', 6], ['3001:1', 3], ['3001:14', 2], ['3020:72', 3], ['3024:0', 6], ['3004:4', 6], ['3004:1', 1], ['3022:15', 1], ['3003:2', 1]]);
const TOTAL = 29;
// 화면에 보이는 색 이름 (LDraw 색 번호 → 이름) · BrickLink 색 번호 (BrickLink 카탈로그 기준). 앱의 표를 베끼지 않았다
const COLOUR = { 0: 'Black', 1: 'Blue', 2: 'Green', 4: 'Red', 14: 'Yellow', 15: 'White', 72: 'Dark Bluish Grey' };
const BRICKLINK = { 0: 11, 1: 7, 2: 6, 4: 5, 14: 3, 15: 1, 72: 85 };

const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export default {
  name: 'a real .mpd file is converted by the real converter: 3D viewer, parts list and exports match the file',
  tags: ['studio', 'parts', '3d', 'convert'],
  async run({ p, base, expect, artifacts }) {
    const shot = async (n) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/125-${n}.png`, fullPage: true }); };
    // 이 시나리오 동안의 콘솔 오류 (run.mjs가 모으는 것과 별개로, 이 구간만 따로 본다)
    const errors = [];
    const onErr = (e) => errors.push(`pageerror: ${e.message}`);
    const onConsole = (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource: the server responded with a status of 40[34]/.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`); };
    p.on('pageerror', onErr); p.on('console', onConsole);

    // 0. 정답: 파일에서 센 값 — 손으로 센 값과 같은지부터
    const want = countFixture(readFileSync(FIXTURE, 'utf8'));
    expect(same(want, HAND), `the fixture counts ${JSON.stringify([...want])} differ from the hand count ${JSON.stringify([...HAND])}`);
    expect([...want.values()].reduce((a, b) => a + b, 0) === TOTAL, 'the fixture total is not 29');

    // 1. 올리기 → 진짜 변환
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Real Parts');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create work' }).click()]);
    const editor = p.url().split('?')[0]; const id = editor.split('/').pop();
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', FIXTURE);
    const t0 = Date.now();
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 60000 });
    const convertMs = Date.now() - t0;
    console.log(`  125: conversion (upload → Ready) ${convertMs} ms`);
    await publishProject(p);

    // 2. 3D 뷰어: 부품 수 · 서로 다른 부품 수, 부품을 누르면 그 부품(번호 · 색)과 개수
    await p.goto(`${base}/projects/${id}?tab=3d`, { waitUntil: 'networkidle' });
    const meta = p.locator('.lf-stage__meta');
    await meta.waitFor({ timeout: 30000 });
    const metaText = (await meta.innerText()).replace(/\s+/g, ' ');
    expect(new RegExp(`^${TOTAL} pieces · ${want.size} different parts`).test(metaText), `the viewer says “${metaText}”, expected ${TOTAL} pieces · ${want.size} different parts`);
    await p.locator('.lf-stage__canvas').scrollIntoViewIfNeeded();
    const box = await p.locator('.lf-stage__canvas').boundingBox();
    const clicked = new Set();
    for (let gy = 0.25; gy <= 0.8 && clicked.size < 3; gy += 0.1) {
      for (let gx = 0.2; gx <= 0.85 && clicked.size < 3; gx += 0.1) {
        await p.mouse.click(box.x + box.width * gx, box.y + box.height * gy);
        const dlg = p.getByRole('dialog', { name: 'Part' });
        if (!(await dlg.isVisible().catch(() => false))) continue;
        const caption = (await dlg.locator('.lf-caption').first().innerText()).replace(/\s+/g, ' ');
        const m = /#(\w+) · (.+)$/.exec(caption);
        const n = Number(/(\d+) of this part in the model/.exec(await dlg.innerText())?.[1]);
        if (!m) continue;
        const code = Object.entries(COLOUR).find(([, name]) => name === m[2])?.[0];
        expect(code !== undefined, `the viewer names a colour that is not in the file: “${caption}”`);
        const key = `${m[1]}:${code}`;
        expect(want.has(key), `the viewer picked ${key} (“${caption}”), which is not in the file`);
        // 이 부품은 같은 번호 · 같은 색이 파일에서 센 만큼 있다
        const sameNumber = [...want].filter(([k]) => k.startsWith(`${m[1]}:`)).reduce((a, [, v]) => a + v, 0);
        expect(n === want.get(key) || n === sameNumber, `“${caption}”: the viewer counts ${n}, the file has ${want.get(key)} of this colour (${sameNumber} of this part in all)`);
        clicked.add(key);
      }
    }
    expect(clicked.size >= 1, 'clicking the 3D model never picked a part');
    await shot('viewer');

    // 3. 공개 부품 목록: 부품 · 색 · 개수가 파일과 같다
    await p.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    const table = p.locator('table.lf-table').first();
    await table.waitFor({ timeout: 15000 });
    const listed = async (scope) => {
      const got = new Map();
      for (const row of await scope.locator('tbody tr').all()) {
        const cells = await row.locator('td').allInnerTexts().catch(() => []);
        if (cells.length < 4) continue;
        const designation = cells[1].trim(); const colour = cells[2].trim(); const qty = Number(/× (\d+)/.exec(cells[3])?.[1]);
        const code = Object.entries(COLOUR).find(([, name]) => name === colour)?.[0];
        got.set(`${designation}:${code ?? colour}`, qty);
      }
      return got;
    };
    const showAll = p.getByRole('button', { name: /^Show all \d+ parts$/ });
    if (await showAll.count()) await showAll.click();
    const publicList = await listed(table);
    expect(same(publicList, want), `the public parts list is ${JSON.stringify([...publicList].sort())}\nthe file counts      ${JSON.stringify([...want].sort())}`);
    expect([...publicList.values()].reduce((a, b) => a + b, 0) === TOTAL, 'the public parts list does not add up to 29');
    await shot('public-parts');

    // 4. 편집기의 Parts 탭: 같은 줄 수
    await p.goto(`${editor}?tab=parts`, { waitUntil: 'networkidle' });
    const panel = p.locator('#se-panel-parts');
    const panelTable = panel.getByRole('table', { name: 'Parts list' });
    await panelTable.waitFor({ timeout: 15000 });
    const rows = await panelTable.locator('tbody tr').count();
    expect(rows === want.size, `the editor Parts tab lists ${rows} lines, the file has ${want.size}`);
    const all = (await panelTable.innerText()).replace(/\s+/g, ' ');
    for (const [key, n] of want) {
      const [designation, code] = key.split(':');
      const row = panelTable.locator('tbody tr', { hasText: designation }).filter({ hasText: COLOUR[code] });
      expect(await row.count() >= 1, `the editor Parts tab has no line for ${key} (${COLOUR[code]}): ${all.slice(0, 300)}`);
      expect(new RegExp(`(^|\\D)${n}(\\D|$)`).test((await row.first().innerText()).replace(/\s+/g, ' ')), `the editor line for ${key} does not show ${n}`);
    }
    await shot('editor-parts');

    // 5. 내보내기: Wanted List XML · CSV (공개 부품 탭의 내려받기 링크) · parts.json (버전의 부품 하나하나)
    await p.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
    const href = async (label) => new URL(await p.locator('a[download]', { hasText: label }).first().getAttribute('href'), base).toString();
    const xml = await (await p.request.get(await href('Wanted List (XML)'))).text();
    const wantedXml = new Map();
    for (const m of xml.matchAll(/<ITEM>([\s\S]*?)<\/ITEM>/g)) {
      const f = (tag) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(m[1])?.[1];
      wantedXml.set(`${f('ITEMID')}:${f('COLOR')}`, Number(f('MINQTY')));
    }
    const wantBl = new Map([...want].map(([k, n]) => { const [d, c] = k.split(':'); return [`${d}:${BRICKLINK[c]}`, n]; }));
    expect(same(wantedXml, wantBl), `the Wanted List XML is ${JSON.stringify([...wantedXml].sort())}\nthe file counts (BrickLink colours) ${JSON.stringify([...wantBl].sort())}`);
    const csv = (await (await p.request.get(await href('CSV'))).text()).trim().split(/\r?\n/);
    console.log(`  125: CSV header ${JSON.stringify(csv[0])}, first line ${JSON.stringify(csv[1])}`);
    const head = csv[0].split(',').map((x) => x.replace(/^"|"$/g, ''));
    const col = (name) => head.indexOf(name);
    expect(col('Part') >= 0 && col('Quantity') >= 0 && col('Colour') >= 0, `the CSV header is ${csv[0]}`);
    const csvList = new Map();
    for (const line of csv.slice(1)) {
      const c = line.split(',').map((x) => x.replace(/^"|"$/g, ''));
      const code = Object.entries(COLOUR).find(([, name]) => name === c[col('Colour')])?.[0];
      csvList.set(`${c[col('Part')]}:${code ?? c[col('Colour')]}`, Number(c[col('Quantity')]));
    }
    expect(same(csvList, want), `the CSV lists ${JSON.stringify([...csvList].sort())}\nthe file counts ${JSON.stringify([...want].sort())}`);
    // parts.json: 부품 29개가 하나씩, 번호 · 색별 개수
    const rev = new URL(await href('CSV')).searchParams.get('rev');
    const pj = await (await p.request.get(`${base}/api/revisions/${rev}/parts.json`)).json();
    expect(pj.instances.length === TOTAL, `parts.json has ${pj.instances.length} instances`);
    const inJson = new Map();
    for (const i of pj.instances) { const k = `${pj.parts[i.part].designation}:${i.color}`; inJson.set(k, (inJson.get(k) ?? 0) + 1); }
    expect(same(inJson, want), `parts.json counts ${JSON.stringify([...inJson].sort())}`);
    // 3D 단계: 파일의 0 STEP 세 번 → 단계 세 개 (이 파일의 마지막 단계에 노랑 · 초록 · 흰색 · 빨강 직접 부품)
    const steps = new Set(pj.instances.map((i) => i.step));
    expect(steps.size === 3, `parts.json has ${steps.size} steps, the file has 3 (0 STEP × 3)`);

    p.off('pageerror', onErr); p.off('console', onConsole);
    expect(errors.length === 0, `console errors during the scenario:\n${errors.join('\n')}`);
  },
};
