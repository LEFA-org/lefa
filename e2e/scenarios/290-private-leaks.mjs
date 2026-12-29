// 고른 것이 그대로 반영되고 숨긴 것이 새지 않는다: 저장 없이 게시해도 화면의 보기 권한 · 게시 중 작품의 새 버전은 기본이 "현재 버전 아님" ·
// 내려받기를 끈 작품의 CSV 단추 · 피드 ↔ 갤러리에서 거르기 유지. 하나가 깨져도 나머지를 마저 보고 한꺼번에 알린다
import { createWork, editorTab, publishDraft, publishProject } from '../lib.mjs';

export default {
  name: 'publishing keeps what is on screen, private things stay hidden, and Explore keeps its filters',
  tags: ['studio', 'explore'],
  async run({ p, b, base, model, ready, expect }) {
    const bad = []; const check = (ok, msg) => { if (!ok) bad.push(msg); };
    const { id, url } = await createWork(p, { base, title: `E2E Leaks ${Date.now().toString(36)}` });
    await editorTab(p, 'Showcase');
    await p.setInputFiles('input[name=model]', model);
    await p.getByRole('button', { name: 'Upload' }).click();
    await p.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });

    const keepBox = () => p.getByRole('checkbox', { name: 'Make it the current version when ready' });
    await p.goto(`${url}/versions`, { waitUntil: 'networkidle' });
    await p.setInputFiles('input[name=model]', model);
    check(await keepBox().isChecked(), 'on a draft the new version is not made current by default');

    // 3D 보기 권한을 바꾸고 저장하지 않은 채 게시한다
    await p.goto(`${url}?tab=publish`, { waitUntil: 'networkidle' });
    const view = () => p.locator('select[name=viewModel]');
    await view().selectOption('nobody');
    await publishProject(p);
    await p.reload({ waitUntil: 'networkidle' });
    check(await view().inputValue() === 'nobody', `published with 3D view “${await view().inputValue()}” although “Only me” was chosen`);
    if (await view().inputValue() !== 'everyone') {
      await view().selectOption('everyone');
      await p.getByRole('button', { name: 'Save changes' }).click();
      await p.getByText('Changes saved').first().waitFor({ timeout: 8000 });
      await publishDraft(p, id); // 게시 중에 넓힌 권한
    }

    // 게시 중인 작품: 새 버전은 기본이 "현재 버전 아님"이고, 올려도 v1이 그대로 보인다
    await p.goto(`${url}/versions`, { waitUntil: 'networkidle' });
    await p.setInputFiles('input[name=model]', model);
    check(!(await keepBox().isChecked()), 'on a published work “Make it the current version” is checked by default');
    await p.getByRole('button', { name: 'Upload', exact: true }).click();
    await p.locator('.lf-sv__table tbody tr').nth(1).waitFor({ timeout: 20000 });
    await p.locator('.lf-sv__table tbody tr').first().getByRole('link', { name: /^View/ }).waitFor({ timeout: 45000 });
    const current = await p.locator('.lf-sv__table tbody tr[data-current] b').innerText();
    check(current === 'v1', `uploading a new version switched the published work to ${current}`);

    // 내려받기는 꺼져 있다(기본): 방문자에게 CSV 단추가 없고 주인에게는 있다
    const csvOn = async (page) => {
      await page.goto(`${base}/projects/${id}?tab=parts`, { waitUntil: 'networkidle' });
      await page.getByRole('link', { name: 'Wanted List (XML)' }).waitFor({ timeout: 10000 });
      const inTab = await page.getByRole('link', { name: 'CSV', exact: true }).count();
      await page.getByRole('button', { name: 'More', exact: true }).first().click();
      await page.getByRole('menuitem', { name: 'Copy link' }).waitFor({ timeout: 5000 });
      const inMenu = await page.getByRole('menuitem', { name: 'Download BOM · CSV' }).count();
      await page.keyboard.press('Escape');
      return [inTab, inMenu];
    };
    check(String(await csvOn(p)) === '1,1', 'the owner lost a CSV download button');
    const anonCtx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const anon = ready(await anonCtx.newPage());
    const seen = await csvOn(anon);
    check(String(seen) === '0,0', `a visitor sees CSV download buttons although downloads are off (tab ${seen[0]}, menu ${seen[1]})`);

    // 피드 ↔ 갤러리: 양쪽에서 뜻이 같은 거르기(분류 · 3D)와 고른 탭이 남는다
    await anon.goto(`${base}/explore?tab=trending&category=Vehicles&3d=1`, { waitUntil: 'networkidle' });
    const to = async (name, isThere) => {
      await anon.getByRole('navigation', { name: 'View' }).getByRole('link', { name }).click();
      await anon.waitForURL((u) => isThere(u.searchParams), { timeout: 10000 });
      return new URL(anon.url()).searchParams;
    };
    const kept = (q) => q.get('category') === 'Vehicles' && q.get('3d') === '1' && q.get('tab') === 'trending';
    const gallery = await to('Gallery', (q) => q.get('view') === 'gallery');
    check(kept(gallery), `Feed → Gallery dropped filters: ?${gallery}`);
    const feed = await to('Feed', (q) => q.get('view') !== 'gallery');
    check(kept(feed), `Gallery → Feed dropped filters: ?${feed}`);
    await anonCtx.close();
    expect(!bad.length, bad.join('\n'));
  },
};
