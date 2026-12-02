// 묶기 화면: 묶음을 끌어서 합친다 · 되돌리기(Ctrl/⌘ Z) · 다시 하기 · 지운 묶음도 되살린다 · 진행 중인 가져오기를 목록에서 지운다
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { strToU8, zipSync } = createRequire(new URL('../../apps/api/package.json', import.meta.url))('fflate');
const jpg = (n) => fileURLToPath(new URL(`../../apps/worker/seed/photos/0${n}.jpg`, import.meta.url));
const at = (iso) => Math.floor(new Date(iso).getTime() / 1000);

function archive() {
  const posts = [
    { title: 'Alpha castle #alphacastle', creation_timestamp: at('2023-01-05T10:00:00Z'), media: [{ uri: 'media/posts/a.jpg' }] },
    { title: 'Beta tower #betatower', creation_timestamp: at('2023-03-12T10:00:00Z'), media: [{ uri: 'media/posts/b.jpg' }] },
    { title: 'Gamma ship #gammaship', creation_timestamp: at('2023-06-20T10:00:00Z'), media: [{ uri: 'media/posts/c.jpg' }] },
  ];
  const zip = zipSync({
    'ig/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
    'ig/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'e2eorganize' } } }] })),
    'ig/media/posts/a.jpg': readFileSync(jpg(1)), 'ig/media/posts/b.jpg': readFileSync(jpg(2)), 'ig/media/posts/c.jpg': readFileSync(jpg(3)),
  });
  const path = join(tmpdir(), `lefa-e2e-org-${Date.now()}.zip`); writeFileSync(path, zip); return path;
}

export default {
  name: 'organize imports: drag a group onto another to merge, undo and redo with the keyboard, delete an import in progress or a recent one',
  tags: ['import', 'studio'],
  async run({ p, base, expect, artifacts }) {
    // 화면 점검용: E2E_VIEW=phone(390px) · E2E_DARK=1(어두운 테마)로 같은 흐름을 다른 모양에서 본다. 파일 이름에 꼬리표가 붙는다
    const tag = [process.env.E2E_VIEW === 'phone' ? 'phone' : '', process.env.E2E_DARK === '1' ? 'dark' : ''].filter(Boolean).join('-');
    if (process.env.E2E_VIEW === 'phone') await p.setViewportSize({ width: 390, height: 844 });
    if (process.env.E2E_DARK === '1') await p.emulateMedia({ colorScheme: 'dark' });
    const shot = async (name) => { if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/36-${name}${tag ? `-${tag}` : ''}.png`, fullPage: true }); };
    // 제작 기록을 붙일 내 프로젝트 하나
    await p.goto(`${base}/studio/projects/new`);
    await p.fill('input[name=title]', 'E2E Log Target');
    await p.selectOption('select[name=category]', 'Vehicles');
    await Promise.all([p.waitForURL(/\/studio\/projects\/[0-9a-f-]{36}/), p.getByRole('button', { name: 'Create project' }).click()]);
    await p.goto(`${base}/studio/import/new/instagram`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive());
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });
    await p.getByRole('button', { name: 'Select all', exact: true }).click();
    await p.getByText('3 posts selected').waitFor({ timeout: 5000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/organize$/, { timeout: 10000 });
    await p.waitForLoadState('networkidle');

    const groups = p.locator('section.lf-im-group');
    await groups.first().waitFor({ timeout: 15000 });
    const n = async () => groups.count();
    expect((await n()) === 3, `expected 3 groups to start with, got ${await n()}`);
    const hint = p.getByRole('status').filter({ hasText: 'Drag a group by its handle onto another group' });
    expect(await hint.count() === 1, 'the screen does not say groups can be merged by dragging');
    await shot('start');

    // 끌어서 합치기: 첫 묶음의 손잡이를 둘째 묶음 위로 → 둘째가 첫째를 받는다
    const firstTitle = await groups.nth(0).locator('input.lf-im-title').inputValue();
    const secondTitle = await groups.nth(1).locator('input.lf-im-title').inputValue();
    if (process.env.E2E_VIEW === 'phone') { // 폰 너비: 끌기 대신 Merge 메뉴 (좁은 화면 점검용)
      await groups.nth(1).getByRole('button', { name: 'Merge', exact: true }).click();
      await p.getByRole('menuitem').filter({ hasText: firstTitle }).first().click();
    } else await groups.nth(0).locator('.lf-im-group__grip').dragTo(groups.nth(1));
    await p.waitForTimeout(300);
    expect((await n()) === 2, `dragging a group onto another did not merge them (${await n()} groups)`);
    const merged = p.getByRole('status').filter({ hasText: 'Merged' });
    expect(await merged.count() === 1 && (await merged.innerText()).includes(secondTitle.slice(0, 10)), 'the merge is not announced');
    expect(await p.locator('section.lf-im-group').filter({ has: p.locator(`input.lf-im-title[value="${secondTitle}"]`) }).locator('.lf-im-item').count() === 2, 'the merged group does not hold both posts');
    await shot('merged');

    // Ctrl+Z로 되돌리고, Ctrl+Shift+Z로 다시 한다
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    expect((await n()) === 3, 'Ctrl+Z did not undo the merge');
    expect(await groups.nth(0).locator('input.lf-im-title').inputValue() === firstTitle, 'the undone group came back with another title');
    await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(200);
    expect((await n()) === 2, 'Ctrl+Shift+Z did not redo the merge');
    await p.getByRole('button', { name: 'Undo' }).first().click(); await p.waitForTimeout(200);
    expect((await n()) === 3, 'the Undo button did not undo');

    // 합치기 메뉴: 긴 제목이 잘리지 않게 두 줄로, 어느 묶음을 어디에 합치는지
    await groups.nth(1).getByRole('button', { name: 'Merge', exact: true }).click();
    const opt = p.getByRole('menuitem').first();
    expect(/Merge into this group/.test(await opt.innerText()), `the merge menu does not say where it merges:\n${await opt.innerText()}`);
    await shot('merge-menu');
    await p.keyboard.press('Escape');

    // 표지인 게시물도 제작 기록 글에: 표지는 그대로 두고 제작 기록에도 넣는다
    const item0 = groups.nth(0).locator('.lf-im-item').first();
    const roleSel = item0.locator('select[aria-label="Role"]');
    await item0.getByRole('button', { name: 'Also use as build log', exact: true }).click(); await p.waitForTimeout(200);
    expect(await item0.getByRole('button', { name: 'Also a build log', exact: true }).getAttribute('aria-pressed') === 'true', 'the cover post does not show it is also a build log');
    expect(await roleSel.inputValue() === 'cover', 'making the cover a build log too changed its role');
    expect(await item0.getAttribute('data-role') === 'build_log' && (await item0.innerText()).includes('Build log') && /The cover, and it also goes into/.test(await item0.innerText()), 'a cover that is also a build log is not marked');
    expect(/1 build log/.test(await groups.nth(0).locator('header').innerText()), 'the group does not count the cover build log');
    await shot('cover-and-build-log');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    expect(await item0.getByRole('button', { name: 'Also use as build log', exact: true }).getAttribute('aria-pressed') === 'false', 'Ctrl+Z did not take the cover out of the build log');

    // 게시물을 제작 기록으로: 눈에 띄는 버튼 · 배지 · 설명, 되돌리면 원래대로
    await roleSel.selectOption('build_log');
    await p.waitForTimeout(200);
    expect(await item0.getByRole('button', { name: 'Used as build log' }).getAttribute('aria-pressed') === 'true', 'the build log button does not show it is on');
    expect(await item0.getAttribute('data-role') === 'build_log' && (await item0.innerText()).includes('Build log'), 'a post used as a build log is not marked');
    expect(/build log entry/.test(await item0.innerText()), 'the post does not say what a build log entry is');
    expect(/1 build log/.test(await groups.nth(0).locator('header').innerText()), 'the group does not count its build logs');
    // 사진은 기본으로 갤러리에도 들어간다 — 체크를 끄면 제작 기록에만
    const also = item0.getByRole('checkbox', { name: 'Also add its photos to the gallery' });
    expect(await also.isChecked(), 'the build log photos do not also go to the gallery by default');
    expect(/build log entry and the gallery/.test(await item0.innerText()), 'the row does not say its photos also go to the gallery');
    const alsoLabel = item0.getByText('Also add its photos to the gallery'); // 입력은 디자인 시스템이 가려 두어 라벨을 누른다
    await alsoLabel.click(); await p.waitForTimeout(200);
    expect(!(await also.isChecked()), 'clicking the label did not turn it off');
    expect(/build log entry, not the gallery/.test(await item0.innerText()), 'the row does not say its photos stay out of the gallery');
    await alsoLabel.click(); await p.waitForTimeout(200);
    expect(await also.isChecked(), 'clicking the label again did not turn it back on');
    await shot('build-log');
    // 되돌리기는 한 걸음씩: 갤러리 체크 두 번, 그다음 역할
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Control+z'); await p.waitForTimeout(200); }
    expect(await roleSel.inputValue() === 'cover' && await item0.getByRole('button', { name: 'Also use as build log', exact: true }).count() === 1, 'Ctrl+Z did not turn the build log off');

    // '게시물로 만들기' 묶음도 내 프로젝트의 제작 기록으로: 프로젝트를 고르면 묶음 전체가 제작 기록이 된다
    const post = groups.nth(2);
    await post.locator('select[aria-label="Make this"]').selectOption('post');
    await p.waitForTimeout(200);
    await post.getByRole('button', { name: 'Use as build log' }).click();
    const dlg = p.getByRole('dialog');
    await dlg.getByText(/Use .* as a build log/).first().waitFor({ timeout: 5000 });
    await dlg.getByText('E2E Log Target').click();
    await dlg.getByRole('button', { name: 'Add as build log' }).click();
    await p.waitForTimeout(300);
    expect((await post.locator('select[aria-label="Make this"] option:checked').innerText()).includes('Build log of “E2E Log Target”'), 'the post group was not turned into a build log of the project');
    expect(await post.locator('.lf-im-item[data-role="build_log"]').count() === 1, 'its post is not marked as a build log');
    await shot('post-as-build-log');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    expect(await post.locator('select[aria-label="Make this"]').inputValue() === 'post', 'Ctrl+Z did not put the group back to a post');

    // 묶음 없애기도 되돌린다
    await groups.nth(2).getByRole('button', { name: 'Group actions' }).click();
    await p.getByRole('menuitem', { name: /Remove group/ }).click();
    await p.waitForTimeout(200);
    expect((await n()) === 2, 'removing a group did not remove it');
    // 묶지 않은 게시물은 각각 새 프로젝트로 만들 수 있다 (한 걸음, 되돌린다)
    const loose = p.getByRole('region', { name: 'Not grouped' });
    expect(/Not grouped · 1/.test(await loose.innerText()), 'the removed group\'s post is not in Not grouped');
    await loose.getByRole('button', { name: 'Make each a project' }).click(); await p.waitForTimeout(250);
    expect((await n()) === 3, 'Make each a project did not make a project from the post');
    expect(/Not grouped · 0/.test(await loose.innerText()), 'the post is still in Not grouped');
    await shot('each-a-project');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(250);
    expect((await n()) === 2 && /Not grouped · 1/.test(await loose.innerText()), 'Ctrl+Z did not put the post back in Not grouped');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    expect((await n()) === 3, 'Ctrl+Z did not bring the removed group back');
    // 제목을 고치는 중에는 글자 되돌리기에 맡기고 묶음은 건드리지 않는다
    await groups.nth(0).locator('input.lf-im-title').click();
    await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
    expect((await n()) === 3, 'Ctrl+Z inside the title field changed the groups');

    // 진행 중인 가져오기는 목록에서 바로 지운다
    await p.goto(`${base}/studio/import`);
    const row = p.getByRole('region', { name: 'In progress' }).locator('li.lf-im-job').first();
    await row.waitFor({ timeout: 8000 });
    const before = await p.getByRole('region', { name: 'In progress' }).locator('li.lf-im-job').count();
    await shot('in-progress');
    p.once('dialog', (d) => d.accept());
    await row.getByRole('button', { name: 'Delete import' }).click();
    await p.waitForTimeout(800);
    const after = await p.getByRole('region', { name: 'In progress' }).locator('li.lf-im-job').count();
    expect(after === before - 1, `the import in progress was not deleted (${before} → ${after})`);

    // 끝난(여기서는 취소한) 가져오기도 최근 목록에서 지운다 — 이력만 지우고 만든 것은 남는다
    await p.goto(`${base}/studio/import/new/instagram`);
    await p.setInputFiles('input[type=file][accept*="zip"]', archive());
    await p.getByText(/· Uploaded$/).first().waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.waitForURL(/\/select$/, { timeout: 30000 });
    await p.goto(`${base}/studio/import`);
    await p.getByRole('region', { name: 'In progress' }).locator('li.lf-im-job a').first().click();
    await p.waitForURL(/\/studio\/import\/history\/[0-9a-f-]{36}/, { timeout: 8000 });
    p.once('dialog', (d) => d.accept());
    await p.getByRole('button', { name: 'More' }).click();
    await p.getByRole('menuitem', { name: 'Cancel import' }).click();
    await p.waitForTimeout(800);
    await p.goto(`${base}/studio/import`);
    const recent = p.getByRole('region', { name: 'Recent imports' }).locator('li.lf-im-job');
    await recent.first().waitFor({ timeout: 8000 });
    const r0 = await recent.count();
    await shot('recent');
    p.once('dialog', (d) => { expect(/from your history/.test(d.message()), `the recent import's delete confirm is not about the history: ${d.message()}`); void d.accept(); });
    await recent.first().getByRole('button', { name: 'Delete import' }).click();
    await p.waitForTimeout(800);
    expect((await p.getByRole('region', { name: 'Recent imports' }).locator('li.lf-im-job').count()) === r0 - 1, 'the recent import was not deleted');
  },
};
