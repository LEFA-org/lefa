// 작품 공개 설정(B05)과 CBT 공개 화면 (FR-03 · 04): 작품 화면의 입구 → 고르기 → 요청 → 비공개 미리보기 → 반려 → 다시 요청 → 승인 →
// 비로그인 작품 화면 · 전시관 · 볼 수 없음 → 항목 끄기(바로 내려감) · 다시 켜기(재검토) → 수정본 있음 → 철회. axe 라이트 · 다크, 390px 가로 넘침 없음, 누르는 곳 44px.
// E2E_SERVICE_PHASE=CBT로 돌려야 한다 (main = localhost, 테스터 주소 = beta.localhost). 다른 단계에서는 건너뛴다
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';

export default {
  name: 'publication approval: choose items, preview, reject, approve, public work and gallery pages, changes, withdraw',
  tags: ['cbt', 'mobile', 'a11y'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') { console.log('  (skipped: needs E2E_SERVICE_PHASE=CBT)'); return; }
    const beta = process.env.BETA_URL.replace(/\/$/, '');
    const sql = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();

    // samples의 3D 작품에 사진 둘과 게시한 스토리를 붙이고 참여 권한을 준다
    const [ownerId, handle] = sql(`select u.id, p.handle from users u join profiles p on p.user_id = u.id where u.email = 'samples@lefa.local'`).split('|');
    const workId = sql(`select id from projects where owner_id = '${ownerId}' and title = 'Sample Car'`);
    const privateId = sql(`select p.id from projects p join users u on u.id = p.owner_id where u.email = 'sana@lefa.local' and p.status = 'published' order by p.title limit 1`);
    sql(`insert into cbt_access (user_id, email_key) values ('${ownerId}', 'samples@lefa.local') on conflict do nothing`);
    const photos = sql(`with src as (select m.* from media m join project_media_published pm on pm.media_id = m.id join projects p on p.id = pm.project_id join users u on u.id = p.owner_id
        where u.email = 'jun@lefa.local' and m.kind = 'image' order by p.title limit 2)
      insert into media (owner_id, kind, storage_key, mime, width, height, bytes) select '${ownerId}', kind, storage_key, mime, width, height, bytes from src returning id`).split('\n');
    sql(`insert into project_media_published (project_id, media_id, position) values ${photos.map((id, i) => `('${workId}', '${id}', ${i})`).join(', ')}`);
    sql(`update projects set cover_media_id = '${photos[0]}', published_cover_media_id = '${photos[0]}' where id = '${workId}'`);
    const story = JSON.stringify({ blocks: [{ id: 'b1', type: 'statement', hidden: false, data: { title: 'Why a car', text: 'It had to roll on the shelf.' } }] });
    sql(`insert into work_stories (work_id, draft, version, published, published_at) values ('${workId}', '${story}', 1, '${story}', now())
      on conflict (work_id) do update set published = excluded.published`);

    const errors = [], problems = [], contexts = [];
    const open = async () => {
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); contexts.push(ctx);
      const p = ready(await ctx.newPage());
      p.on('pageerror', (e) => errors.push(e.message));
      return p;
    };
    const login = async (email) => {
      const p = await open();
      await p.goto(`${beta}/login`);
      await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'lefa-demo-1');
      await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/login')), p.click('button[type=submit]')]);
      return p;
    };
    const settle = (p) => p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
    /** 지금 화면을 두 테마 · 두 폭에서 본다. 문제는 모아 두었다가 끝에 한 번에 알린다 */
    const audit = async (p, name) => {
      for (const theme of ['light', 'dark']) {
        for (const [width, height] of [[1440, 900], [390, 844]]) {
          await p.emulateMedia({ colorScheme: theme });
          await p.setViewportSize({ width, height });
          await p.waitForTimeout(400);
          await settle(p);
          const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze();
          if (r.violations.length) problems.push(`${name} ${theme} ${width}: ${r.violations.map((v) => `${v.id} ${v.nodes[0]?.target}`).join(', ')}`);
          const over = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (over > 0) problems.push(`${name} ${width}: scrolls sideways by ${over}px`);
          if (width === 390) {
            const small = (await p.evaluate(findSmallTargets)).filter((x) => !x.inline);
            if (small.length) problems.push(`${name} ${theme} 390: small targets ${JSON.stringify(small.slice(0, 4))}`);
          }
          if (process.env.E2E_SHOTS === '1') await p.screenshot({ path: `${artifacts}/s3-${name}-${theme}-${width}.png`, fullPage: true });
        }
      }
      await p.emulateMedia({ colorScheme: 'light' });
      await p.setViewportSize({ width: 1440, height: 900 });
    };
    const text = (p, t) => p.getByText(t, { exact: true }).first().waitFor({ timeout: 15000 });
    const pendingId = (kind, target) => sql(`select id from publications where target_kind = '${kind}' and target_id = '${target}' and status = 'pending'`);

    const maker = await login('samples@lefa.local');
    const ops = await login('ops@lefa.local');
    const anon = await open();
    const decide = async (id, reason) => {
      await ops.goto(`${beta}/ops/publications/${id}`);
      if (reason) {
        await ops.getByText('Reject with a reason').click();
        await ops.locator('textarea').fill(reason);
        await ops.getByRole('button', { name: 'Reject and send reason' }).click();
      } else await ops.getByRole('button', { name: /^Approve v\d+$/ }).click();
      for (let i = 0; i < 50 && sql(`select status from publications where id = '${id}'`) === 'pending'; i++) await ops.waitForTimeout(200);
      expect(sql(`select status from publications where id = '${id}'`) !== 'pending', `publication ${id} is still pending`);
    };

    // 승인 전: 비로그인에게는 볼 수 없음
    await anon.goto(`${base}/projects/${workId}`);
    await text(anon, 'This work can’t be viewed');
    await audit(anon, 'unavailable');

    // 작품 화면의 입구 → 공개 설정 (비공개): 처음에는 작품 말고 모두 꺼져 있다
    await maker.goto(`${beta}/studio/projects/${workId}`);
    await maker.getByTestId('approval-notice').getByRole('link', { name: 'Visibility settings' }).click();
    await maker.getByRole('heading', { name: 'What to show' }).waitFor();
    const box = (name) => maker.getByRole('checkbox', { name: new RegExp(`^${name}`) });
    for (const name of ['Creator name', 'Artist gallery', 'Photos and videos', 'Story', '3D viewer']) expect(!(await box(name).isChecked()), `${name} starts checked`);
    expect(await maker.getByRole('button', { name: 'Copy the address' }).isDisabled(), 'the public address can be copied before approval');
    await audit(maker, 'pset-none');

    for (const name of ['Creator name', 'Artist gallery', 'Photos and videos', 'Story', '3D viewer']) await box(name).check({ force: true });
    await text(maker, 'Visitors can copy the 3D data');
    const send = () => maker.getByRole('button', { name: 'Request to publish' });
    expect(await send().isDisabled(), 'can send without the rights check');
    await box('I have the right').check({ force: true });
    await send().click();
    await text(maker, 'Waiting for a review');
    expect(await box('Creator name').isDisabled(), 'items can change while waiting');
    await audit(maker, 'pset-pending');

    // 비공개 미리보기: 주인만
    const previewHref = await maker.getByTestId('pset-preview-address').getByRole('link', { name: 'Open the preview' }).getAttribute('href');
    await maker.goto(previewHref);
    await maker.getByText('Only you can open this preview.', { exact: false }).waitFor();
    await audit(maker, 'preview');
    await anon.goto(previewHref.replace(beta, base));
    await text(anon, 'This work can’t be viewed');

    // 반려 → 사유 → 다시 요청 → 승인
    await decide(pendingId('work', workId), 'The cover photo is too dark.');
    await maker.goto(`${beta}/studio/projects/${workId}/public`);
    await text(maker, 'Your request was declined');
    await maker.getByText('The cover photo is too dark.', { exact: false }).first().waitFor();
    await audit(maker, 'pset-rejected');
    await box('I have the right').check({ force: true });
    await maker.getByRole('button', { name: 'Request again' }).click();
    await text(maker, 'Waiting for a review');
    await decide(pendingId('work', workId));
    await decide(pendingId('creator', ownerId));

    await maker.goto(`${beta}/studio/projects/${workId}/public`);
    await maker.getByRole('button', { name: 'Withdraw…' }).waitFor();
    expect(await maker.getByRole('button', { name: 'Copy the address' }).isEnabled(), 'the public address can’t be copied after approval');
    await audit(maker, 'pset-approved');

    // 비로그인 작품 화면: 승인한 것 · 3D · 신청 단추
    await anon.goto(`${base}/projects/${workId}`);
    await anon.getByRole('heading', { name: 'Sample Car', level: 1 }).waitFor();
    await anon.getByRole('button', { name: 'Make yours too' }).first().waitFor();
    await anon.getByText('It had to roll on the shelf.').waitFor();
    await audit(anon, 'public-work');
    await anon.getByRole('button', { name: 'See it in 3D' }).click();
    await anon.locator('[data-testid="public-viewer"][data-ready="true"]').waitFor({ timeout: 30000 });
    await audit(anon, 'public-work-3d');
    await anon.getByRole('button', { name: 'Back to the photos' }).click();
    await anon.getByRole('button', { name: 'Make yours too' }).first().click();
    await anon.getByRole('dialog').waitFor();
    await anon.keyboard.press('Escape');

    await anon.goto(`${base}/@${handle}`);
    await anon.getByRole('link', { name: /Sample Car/ }).first().waitFor();
    await audit(anon, 'public-gallery');
    await anon.goto(`${base}/projects/${privateId}`);
    await text(anon, 'This work can’t be viewed');

    // 승인 뒤에 끄면 검토 없이 바로 내려간다. 다시 켜는 것은 검토를 받아야 한다
    const model = `${base}/api/public/files/${sql(`select id from publications where target_kind = 'work' and target_id = '${workId}' and status = 'approved'`)}/model/model.glb`;
    expect((await anon.request.get(model)).status() === 200, 'the approved 3D file isn’t served');
    await maker.goto(`${beta}/studio/projects/${workId}/public`);
    await text(maker, 'Turning an item off takes it down right away. Turning one on needs a new review.');
    await box('3D viewer').click({ force: true });
    await text(maker, 'Taken off the public page');
    expect((await anon.request.get(model)).status() === 404, 'the 3D file is still served after turning the viewer off');
    await anon.goto(`${base}/projects/${workId}`);
    await anon.getByRole('heading', { name: 'Sample Car', level: 1 }).waitFor();
    await anon.getByText('It had to roll on the shelf.').waitFor();
    expect(!(await anon.getByRole('button', { name: 'See it in 3D' }).count()), 'the 3D button is still on the public page');
    await audit(maker, 'pset-narrowed');
    await box('3D viewer').check({ force: true });
    await maker.getByRole('button', { name: 'Request a review of the changes' }).waitFor();
    expect((await anon.request.get(model)).status() === 404, 'checking the box again made the 3D file public without a review');
    await box('3D viewer').uncheck({ force: true });

    // 고친 내용은 다시 승인받기 전까지 안 보인다
    sql(`update projects set title = 'Sample Car, second take' where id = '${workId}'`);
    await maker.goto(`${beta}/studio/projects/${workId}/public`);
    await text(maker, 'Your changes aren’t public yet');
    await maker.getByTestId('pset-next').getByText('Sample Car, second take').waitFor();
    await audit(maker, 'pset-changed');
    await anon.goto(`${base}/projects/${workId}`);
    await anon.getByRole('heading', { name: 'Sample Car', exact: true, level: 1 }).waitFor();
    sql(`update projects set title = 'Sample Car' where id = '${workId}'`); // 뒤 시나리오(390)가 시드 제목으로 찾는다

    // 철회: 확인 창 → 바로 내려간다
    await maker.getByRole('button', { name: 'Withdraw…' }).click();
    await maker.getByRole('dialog').getByText('Saved copies can’t be erased').waitFor();
    await audit(maker, 'pset-withdraw');
    await maker.getByRole('dialog').getByRole('button', { name: 'Withdraw', exact: true }).click();
    await maker.getByRole('button', { name: 'Request to publish' }).waitFor();
    await anon.goto(`${base}/projects/${workId}`);
    await text(anon, 'This work can’t be viewed');

    for (const c of contexts) await c.close();
    expect(!errors.length, `page errors: ${errors.join(' | ')}`);
    expect(!problems.length, `problems:\n  ${problems.join('\n  ')}`);
  },
};
