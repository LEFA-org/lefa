// Media Lab v2 · 모델 파일로 새 프로젝트 (D4 MLS02a "Upload a model" → MLS03a Converting → MLS03b Check · MLS03c Failed, MEDIA_LAB_V2):
// 잘못된 파일은 고르자마자 쉬운 말로 막는다 → E2E 자동차(ctx.model)를 올려 Back을 오가도 고른 것이 남는다 → 만들면 파일 확인이 변환을 지켜보다 부품 수를 보인다 →
// 개요 · Quick Create · Advanced 편집기 → 짧은 PNG를 실제로 그려 받는다 → 숨은 작품은 Studio › Works · 대시보드 · Explore · 검색 어디에도 없다 →
// 프로젝트를 지우면 숨은 작품도 없어진다 → 변환기가 못 읽는 파일은 MLS03c(변환기의 말 · Try another file · Back) → axe(다크 · 라이트) · 휴대폰 390px.
// 같은 E2E 계정에 앞 시나리오가 만든 작품 · 프로젝트가 있으므로 개수는 세지 않고, 이 시나리오가 만든 이름(RUN)만 본다
import { execFileSync } from 'node:child_process';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { readMedia } from '../../apps/api/src/lib/media-files.ts';

const RUN = Date.now().toString(36);
export default {
  name: 'Media Lab v2 model upload: plain file errors, converting then check, Quick and editor, a real PNG, hidden from Studio and Explore, delete cleans up, a failed file',
  tags: ['media', 'studio', 'a11y', 'mobile'],
  async run({ p, b, base, model, expect, ready, artifacts }) {
    if (process.env.E2E_MEDIA_V2 === '0') {
      await p.goto(`${base}/studio/media/new`); await p.getByRole('heading', { name: 'Pick a work', level: 1 }).waitFor();
      return;
    }
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/76-${n}.png`, fullPage: true }); };
    const a11y = [];
    const axe = async (page, label) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) a11y.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const h1 = (page) => page.getByRole('heading', { level: 1 });
    const input = (page) => page.getByTestId('mv2-model-input');
    const fits = async (page, label) => { const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); expect(over <= 1, `${label} is ${over}px wider than the phone`); };
    // 이 시나리오만의 이름: 숨은 작품의 이름은 파일 이름에서 온다
    const name = `E2E Upload ${RUN}`;
    const file = `${artifacts}/${name}.ldr`; await copyFile(model, file);
    const notImage = `${artifacts}/76-photo.ldr`; await writeFile(notImage, Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
    const wrongType = `${artifacts}/76-model.stl`; await writeFile(wrongType, 'solid x\nendsolid x\n');
    const broken = `${artifacts}/E2E Broken ${RUN}.io`; await writeFile(broken, Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.from('this is not really a zip archive')]));
    const hidden = () => sqlRun(`select id from projects where origin = 'media_lab' and title = '${name}'`);

    // 1. Source: Upload a model (MLS02a) — "Coming soon"이 아니다. 잘못된 파일은 고르자마자 쉬운 말로, Continue는 꺼진 채
    await p.goto(`${base}/studio/media/new`);
    await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    const card = p.getByRole('radio', { name: /Upload a model/ });
    expect(!(await card.isDisabled()), 'Upload a model is still off');
    expect(await p.getByText('Coming soon').count() === 0, 'the “Coming soon” pill is still there');
    await card.check({ force: true });
    await p.getByText('Choose a file or drop it here').waitFor();
    const cont = p.getByRole('button', { name: 'Continue' });
    expect(await cont.isDisabled(), 'Continue is on before a file is chosen');
    await input(p).setInputFiles(wrongType);
    await p.getByRole('alert').filter({ hasText: 'Use a BrickLink Studio (.io) or LDraw (.ldr, .mpd) file.' }).waitFor();
    await input(p).setInputFiles(notImage);
    await p.getByRole('alert').filter({ hasText: 'This file doesn’t look like a BrickLink Studio or LDraw model.' }).waitFor();
    expect(await cont.isDisabled(), 'Continue is on with a bad file');
    await input(p).setInputFiles(file);
    await p.locator('.lf-mwiz__files').getByText(`${name}.ldr`).waitFor();
    expect(await p.getByRole('alert').count() === 0, 'the old error stays after a good file');
    await axe(p, 'dark /studio/media/new (upload)');
    await shot(p, 'source');

    // 2. Purpose → Setup, Back을 오가도 고른 것이 남는다
    await cont.click();
    await h1(p).filter({ hasText: 'What is the video for?' }).waitFor();
    await p.getByRole('radio', { name: /^Showcase/ }).check({ force: true });
    await p.getByRole('button', { name: 'Continue' }).click();
    await h1(p).filter({ hasText: 'Name it and pick an aspect ratio' }).waitFor();
    expect(await p.getByLabel('Project name').inputValue() === `${name} · Showcase`, `the name is not taken from the file: ${await p.getByLabel('Project name').inputValue()}`);
    await p.getByRole('button', { name: 'Back' }).first().click(); await h1(p).filter({ hasText: 'What is the video for?' }).waitFor();
    await p.getByRole('button', { name: 'Back' }).first().click(); await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    expect(await p.getByRole('radio', { name: /Upload a model/ }).isChecked(), 'Upload a model was forgotten after Back');
    expect(await p.locator('.lf-mwiz__files').getByText(`${name}.ldr`).count() === 1, 'the chosen file was forgotten after Back');
    await p.getByRole('button', { name: 'Continue' }).click();
    expect(await p.getByRole('radio', { name: /^Showcase/ }).isChecked(), 'Showcase was forgotten after Back');
    await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('radio', { name: /^9:16/ }).check({ force: true });
    await p.getByRole('radio', { name: '10 s', exact: true }).check({ force: true });
    const title = `${name} · Reel`;
    await p.getByLabel('Project name').fill(title);
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/, { timeout: 30000 });
    const id = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    const project = `/studio/media/projects/${id}`;

    // 3. 파일 확인: 변환 중(MLS03a, 워커가 빠르면 이미 끝났을 수 있다) → 준비됨(MLS03b) — 새로 고치지 않아도 바뀐다
    const workId = hidden();
    expect(/^[0-9a-f-]{36}$/.test(workId), `no hidden work for the upload: “${workId}”`);
    expect(sqlRun(`select status || ' ' || visibility from projects where id = '${workId}'`) === 'draft private', 'the hidden work is not a private draft');
    await h1(p).filter({ hasText: /Getting your model ready|Your model is ready/ }).waitFor({ timeout: 20000 });
    if ((await h1(p).innerText()).includes('Getting your model ready')) {
      expect(/Waiting to start|Read and check file|Build 3D view|Match parts/.test(await p.locator('#mc-found').locator('..').innerText()), 'no conversion steps while converting');
      await axe(p, 'dark check (converting)');
      await shot(p, 'converting');
    }
    await h1(p).filter({ hasText: /Your model is ready/ }).waitFor({ timeout: 120000 });
    const found = await p.locator('#mc-found').locator('..').innerText();
    expect(/Model read: [\d,]+ parts/.test(found), `no parts count: ${found}`);
    await axe(p, 'dark check (ready)');
    await shot(p, 'check');
    await p.getByRole('link', { name: 'Continue' }).click(); await p.waitForURL(new RegExp(`${project}$`));

    // 4. 개요 → Quick Create (모델을 불러온다) → Advanced 편집기
    await h1(p).filter({ hasText: title }).waitFor();
    const details = await p.locator('dl.lf-mfacts').innerText();
    expect(details.includes('Uploaded model') && details.includes('9:16'), `details: ${details}`);
    expect(await p.getByRole('button', { name: 'Add a 3D model' }).count() === 0, 'a project with a model offers to add one');
    await p.getByRole('link', { name: 'Quick Create' }).click(); await p.waitForURL(new RegExp(`${project}/edit$`)); // Quick Create = 편집기 Template 모드 (D5)
    await p.getByTestId('quick-preview').waitFor();
    await p.locator('.lf-mq-preview__cover').waitFor({ state: 'detached', timeout: 30000 }); // 모델을 다 불러왔다
    expect(await p.getByText('No 3D model in this project').count() === 0, 'Quick Create says there is no model');
    await p.goto(`${base}${project}/edit?mode=fine`);
    await h1(p).filter({ hasText: title }).waitFor({ timeout: 15000 });
    await p.locator('.lf-mle-scenes li, [data-testid="editor-scene"]').first().waitFor({ timeout: 15000 }).catch(() => {});
    expect(await p.getByText('Couldn’t load the 3D model').count() === 0, 'the editor could not load the uploaded model');

    // 5. 짧은 PNG를 실제로 그려 받는다 (9:16 → 1080 × 1920)
    await p.goto(`${base}${project}/export`); await h1(p).filter({ hasText: 'Export' }).waitFor();
    await p.waitForFunction(() => { const el = document.querySelector('[data-testid=export-checks]'); return !!el && !el.textContent.includes('Checking this browser'); }, null, { timeout: 60000 });
    await p.getByRole('radio', { name: 'Still image' }).click();
    await p.getByRole('radio', { name: 'PNG' }).click();
    await p.getByTestId('export-start').click();
    await p.waitForURL(new RegExp(`${project}/exports/[0-9a-f-]{36}$`));
    await p.getByTestId('export-status').getByText('Ready').waitFor({ timeout: 300000 });
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.getByTestId('export-download').click()]);
    const bytes = new Uint8Array(await readFile(await d.path())); const info = readMedia(bytes);
    expect(info?.format === 'png' && info.width === 1080 && info.height === 1920 && bytes.length > 10000, `still: ${bytes.length} bytes ${JSON.stringify(info)}`);

    // 6. 숨은 작품은 어디에도 없다: Studio › Works · 대시보드 · Explore · 검색 · 새 프로젝트의 "내 작품"
    for (const path of ['/studio/projects', '/studio', '/explore', `/search?q=${encodeURIComponent(name)}`]) {
      await p.goto(`${base}${path}`, { waitUntil: 'networkidle' }); await p.locator('main').first().waitFor();
      const text = await p.locator('main').innerText();
      // 검색 화면은 찾은 말을 그대로 보인다 — 거기서는 결과 카드(작품 링크)로만 본다
      if (!path.startsWith('/search')) expect(!text.includes(name), `${path} shows the uploaded model as a work`);
      else expect(await p.locator('main a[href^="/projects/"]').filter({ hasText: name }).count() === 0, 'search finds the uploaded model');
      expect(await p.locator(`a[href*="${workId}"]`).count() === 0, `${path} links to the hidden work`);
    }
    await p.goto(`${base}/studio/media/new`); await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    expect(await p.getByRole('radio', { name: new RegExp(name) }).count() === 0, 'the hidden work is offered under “One of my works”');

    // 7. 휴대폰 390px · 라이트 (axe)
    const storageState = await p.context().storageState();
    const phone = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const m = ready(await phone.newPage());
    await m.goto(`${base}/studio/media/new?source=upload`, { waitUntil: 'networkidle' }); await h1(m).first().waitFor();
    await m.getByTestId('mv2-model-input').setInputFiles(file); await m.locator('.lf-mwiz__files').getByText(`${name}.ldr`).waitFor();
    await fits(m, '/studio/media/new (upload)');
    await m.goto(`${base}${project}/check`, { waitUntil: 'networkidle' }); await h1(m).filter({ hasText: /Your model is ready/ }).waitFor();
    await fits(m, 'check');
    await phone.close();
    const light = await b.newContext({ storageState, viewport: { width: 1440, height: 900 } });
    await light.addCookies([{ name: 'lefa_theme', value: 'light', url: base }]);
    const l = ready(await light.newPage());
    await l.goto(`${base}/studio/media/new?source=upload`, { waitUntil: 'networkidle' }); await h1(l).first().waitFor();
    await l.getByTestId('mv2-model-input').setInputFiles(notImage); await l.getByRole('alert').waitFor();
    await axe(l, 'light /studio/media/new (upload, error)');
    await l.goto(`${base}${project}/check`, { waitUntil: 'networkidle' }); await h1(l).filter({ hasText: /Your model is ready/ }).waitFor();
    await axe(l, 'light check (ready)');

    // 8. 지우기: 확인 대화상자가 올린 모델 파일도 지워진다고 말한다 → 숨은 작품 · 버전이 없어진다
    await p.goto(`${base}${project}`); await h1(p).filter({ hasText: title }).waitFor();
    await p.getByRole('button', { name: 'Delete' }).click();
    const dlg = p.getByRole('dialog');
    expect((await dlg.innerText()).includes('the model file you uploaded for it are removed'), 'the delete dialog does not mention the uploaded model');
    await dlg.getByRole('button', { name: 'Delete project' }).click();
    await p.waitForURL(/\/studio\/media$/);
    expect(hidden() === '', 'the hidden work is still there after deleting the project');
    expect(sqlRun(`select count(*) from revisions where project_id = '${workId}'`) === '0', 'the hidden work’s versions are still there');

    // 9. 변환기가 못 읽는 파일 (MLS03c): 변환기의 말 · Try another file · Back
    await p.goto(`${base}/studio/media/new?source=upload`); await h1(p).filter({ hasText: 'What do you want to start from?' }).waitFor();
    expect(await p.getByRole('radio', { name: /Upload a model/ }).isChecked(), '?source=upload does not pick Upload a model');
    await input(p).setInputFiles(broken);
    await p.getByRole('button', { name: 'Continue' }).click(); await p.getByRole('button', { name: 'Continue' }).click();
    await p.getByRole('button', { name: 'Create project' }).click();
    await p.waitForURL(/\/studio\/media\/projects\/[0-9a-f-]{36}\/check$/, { timeout: 30000 });
    const badId = /projects\/([0-9a-f-]{36})/.exec(p.url())[1];
    await h1(p).filter({ hasText: 'We couldn’t read this file' }).waitFor({ timeout: 120000 });
    const what = await p.locator('#mc-found').locator('..').innerText();
    expect(what.includes('What happened') && what.includes('The model file couldn’t be read') && /\.io|archive|zip/i.test(what), `no plain failure: ${what}`);
    expect((await p.locator('.lf-mcheck__stage').innerText()).includes(`E2E Broken ${RUN}.io`), 'the failed file name is missing');
    expect(await p.getByRole('link', { name: 'Try another file' }).getAttribute('href') === '/studio/media/new?source=upload', 'Try another file does not go back to the upload');
    expect(await p.getByRole('link', { name: 'Back', exact: true }).count() === 1, 'no Back');
    expect(await p.getByRole('link', { name: 'Continue' }).count() === 0, 'a failed model can go on');
    await axe(p, 'dark check (failed)');
    await shot(p, 'failed');
    const lf = await light.newPage(); ready(lf);
    await lf.goto(`${base}/studio/media/projects/${badId}/check`, { waitUntil: 'networkidle' }); await h1(lf).filter({ hasText: 'We couldn’t read this file' }).waitFor();
    await axe(lf, 'light check (failed)');
    await light.close();
    // 정리: 실패한 프로젝트도 지운다 (숨은 작품까지)
    await p.goto(`${base}/studio/media/projects/${badId}`); await p.getByRole('button', { name: 'Delete' }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Delete project' }).click(); await p.waitForURL(/\/studio\/media$/);
    expect(sqlRun(`select count(*) from projects where origin = 'media_lab' and title = 'E2E Broken ${RUN}'`) === '0', 'the failed upload’s hidden work is still there');

    expect(!a11y.length, `accessibility problems:\n${a11y.join('\n')}`);
  },
};
