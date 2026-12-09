// Media Lab 혜택 vs 현실 (QA P1): 한도(무료 영상 · 이미지, Founding 더 많이)를 내세우는 모든 자리가 Media Lab이 꺼져 있으면(MEDIA_LAB=0, 운영의 지금) "Coming soon"으로 보이고,
// 켜져 있으면 예전 그대로 보인다 (Studio 사이드바의 Media 메뉴와 같은 스위치). 자리: /founding-creators · /for-creators · Settings › Benefits.
// 기본은 켜진 모습(E2E 기본). 꺼진 모습은 E2E_MEDIA_LAB=0 pnpm e2e:isolated --only 131-media-benefits-soon
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';

export default {
  name: 'Media Lab benefits say “Coming soon” while Media Lab is off, and read normally when it is on',
  tags: ['media', 'founding', 'a11y'],
  async run({ b, base, expect, ready, artifacts }) {
    const on = process.env.E2E_MEDIA_LAB !== '0';
    const sqlRun = (q) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', q]).toString().trim();
    const shot = async (page, n) => { if (process.env.E2E_SHOTS === '1') await page.screenshot({ path: `${artifacts}/131-${on ? 'on' : 'off'}-${n}.png`, fullPage: true }); };
    const bad = [];
    const axe = async (page, label) => {
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) bad.push(`${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const soon = (page) => page.getByText('Coming soon', { exact: true });

    // 새 계정 (혜택 없음 = 무료 플랜) — e2e-*@lefa.local이라 끝나면 지워진다
    const cookie = randomBytes(24).toString('base64url'); const stamp = Date.now();
    sqlRun(`with u as (insert into users (email, password_hash) values ('e2e-benefit-${stamp}@lefa.local', 'x') returning id),
      p as (insert into profiles (user_id, display_name, handle) select id, 'Free Plan', 'e2e_bn_${stamp.toString(36)}' from u returning user_id)
      insert into sessions (id, user_id, expires_at) select '${createHash('sha256').update(cookie).digest('hex')}', user_id, now() + interval '1 hour' from p`);
    const open = async (scheme, width = 1440, signedIn = true) => {
      const c = await b.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, ...(width < 500 ? { isMobile: true, hasTouch: true } : {}) });
      if (signedIn) await c.addCookies([{ name: 'lefa_session', value: cookie, url: base }, { name: 'lefa_theme', value: scheme, url: base }]);
      const pg = ready(await c.newPage()); pg.on('pageerror', (e) => bad.push(`pageerror: ${e.message}`)); return { c, pg };
    };
    const ctxs = [];
    try {
      const { c, pg: p } = await open('light'); ctxs.push(c);

      // Studio 사이드바: 같은 스위치 (꺼짐 = 안내가 아닌 "Coming soon", 켜짐 = 링크)
      await p.goto(`${base}/studio`, { waitUntil: 'networkidle' });
      const nav = p.getByRole('navigation', { name: 'Studio' });
      expect(on ? await nav.getByRole('link', { name: 'Media' }).count() === 1 : await nav.getByText('Coming soon').count() === 1, `the Studio menu is not ${on ? 'on' : '“Coming soon”'}`);

      // Founding Creators (공개)
      await p.goto(`${base}/founding-creators`, { waitUntil: 'networkidle' });
      const card = p.locator('.lf-land-card', { hasText: 'More Media Lab' });
      expect(await card.count() === 1, 'the Media Lab benefit card is missing');
      if (on) {
        expect(await soon(p).count() === 0, '“Coming soon” shows on /founding-creators while Media Lab is on');
        expect(/\d+ videos and \d+ images a month, for/.test(await card.innerText()) && !/Once Media Lab opens/.test(await card.innerText()), 'the benefit line changed while Media Lab is on');
      } else {
        expect(await card.getByText('Coming soon', { exact: true }).count() === 1, 'the Media Lab benefit is not labelled Coming soon');
        expect(/Once Media Lab opens: \d+ videos and \d+ images a month/.test(await card.innerText()), `the quota line does not say it is not open yet: ${await card.innerText()}`);
        expect(await p.getByText('The badge shows right away. Your Media Lab limits go up when Media Lab opens.').count() === 1, 'the “Benefits start” step still promises Media Lab limits right away');
      }
      await shot(p, 'founding'); await axe(p, 'founding light');

      // 창작자 안내 (/for-creators)
      await p.goto(`${base}/for-creators`, { waitUntil: 'networkidle' });
      const body = await p.locator('main').innerText();
      if (on) expect(await soon(p).count() === 0, '“Coming soon” shows on /for-creators while Media Lab is on');
      else {
        expect(await soon(p).count() >= 4, `/for-creators has ${await soon(p).count()} Coming soon labels (tile, “with Lefa” list, free perks, Founding)`);
        expect(/coming soon/i.test(await p.locator('.lf-fc-hero__lead').innerText()), 'the hero promises images and videos without saying they are coming');
        expect(!body.includes('Add a model file later for the 3D view, the parts list and Media Lab.'), 'the FAQ still sends people to Media Lab');
      }
      await shot(p, 'for-creators'); await axe(p, 'for-creators light');

      // Settings › Benefits (무료 플랜): 한도 줄 + 이번 달 막대
      await p.goto(`${base}/settings/benefits`, { waitUntil: 'networkidle' });
      const free = p.getByRole('heading', { name: 'Free plan' }).locator('xpath=ancestor::section[1]');
      expect(await free.getByText('3 a month').count() >= 1 && await free.getByText('20 a month').count() >= 1, 'the free plan lost its numbers');
      if (on) {
        expect(await soon(p).count() === 0, '“Coming soon” shows in Benefits while Media Lab is on');
        expect(await free.getByText('This month').count() === 2, 'the usage bars are missing while Media Lab is on');
      } else {
        expect(await soon(free).count() === 2, `the free-plan Media Lab lines are not both labelled (${await soon(free).count()})`);
        expect(await p.getByText('This month').count() === 0 && await p.getByRole('progressbar').count() === 0, 'usage bars show for a feature that is not open');
        expect(await p.getByText('No benefits yet. Founding Creators get a badge, and more Media Lab once it opens.').count() === 1, 'the “no benefits yet” line still promises Media Lab now');
      }
      await shot(p, 'benefits'); await axe(p, 'benefits light');

      // 다크 · 휴대폰
      for (const [scheme, width] of [['dark', 1440], ['dark', 390], ['light', 390]]) {
        const { c: c2, pg } = await open(scheme, width); ctxs.push(c2);
        for (const path of ['/founding-creators', '/for-creators', '/settings/benefits']) {
          await pg.goto(`${base}${path}`, { waitUntil: 'networkidle' });
          expect(!(await pg.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `${path} scrolls sideways (${scheme} ${width}px)`);
          await axe(pg, `${path} ${scheme} ${width}`);
        }
        await shot(pg, `${scheme}-${width}`);
      }
      expect(bad.length === 0, bad.join('\n'));
    } finally { for (const c of ctxs) await c.close(); }
  },
};
