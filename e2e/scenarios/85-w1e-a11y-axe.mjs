// Media Lab v2 접근성 · 품질 게이트 (85) 가운데 axe 훑기. 키보드 · 움직임 · 언어는 85-w1e-a11y-keyboard-i18n.
// 3. axe 훑기 (wcag2a · wcag2aa, 심각 · 치명 0): E2E 계정이 갈 수 있는 모든 Media 화면 × 다크 · 라이트 × 데스크톱 1440 · 휴대폰 390 (+ 로그인 전 공개 화면).
//    휴대폰에서는 가로로 넘치지 않는다. 애니메이션이 끝난 뒤에 잰다
// 모델 올리기 · 음원 · 동영상 장면 화면처럼 아직 main에 없는 것은 84-w1e-acceptance(E2E_ACCEPTANCE_FULL=1)가 본다
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { a11yFixture, mediaRoutes, openAs, settle, visit } from '../lib-w1e-a11y.mjs';

export default {
  name: 'Media Lab a11y: axe on every Media screen (dark/light, desktop/phone)',
  tags: ['media', 'a11y', 'mobile', 'w1e', 'tplmerge'],
  async run({ p, b, base, expect, artifacts, state }) {
    if (process.env.E2E_MEDIA_V2 === '0') return; // 꺼진 모습은 65가 본다
    const problems = [];
    const axe = async (page, label) => {
      await settle(page);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) problems.push(`axe ${label}: ${v.id} (${v.impact}) — ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
    };
    const { id, jobId } = await a11yFixture({ p, base, state });

    // ── 3. axe 훑기
    const { PUBLIC, STUDIO, ROUTES } = mediaRoutes(id, jobId);
    writeFileSync(join(artifacts, '85-routes.json'), JSON.stringify({ public: PUBLIC, studio: STUDIO.map((r) => r.replace(id, ':id').replace(jobId, ':jobId')) }, null, 2));
    const storageState = await p.context().storageState();
    for (const theme of ['dark', 'light']) for (const [form, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
      const phone = form === 'phone';
      const signedIn = await openAs(b, base, { storageState, viewport, theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const signedOut = await openAs(b, base, { viewport, theme, ...(phone ? { isMobile: true, hasTouch: true } : {}) });
      const q = await signedIn.newPage(); const anon = await signedOut.newPage();
      for (const [page, list, who] of [[q, ROUTES, 'signed in'], [anon, PUBLIC, 'signed out']]) for (const path of list) {
        await visit(page, base, path);
        await axe(page, `${theme} ${form} ${who} ${path.replace(id, ':id').replace(jobId, ':jobId')}`);
        if (phone) {
          const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          if (over > 1) problems.push(`${theme} phone ${who} ${path.replace(id, ':id')}: ${over}px wider than the phone`);
        }
      }
      await signedIn.close(); await signedOut.close();
    }

    writeFileSync(join(artifacts, '85-axe-problems.txt'), problems.join('\n'));
    expect(!problems.length, `Media quality gates: ${problems.length} problems (${artifacts}/85-axe-problems.txt) — ${problems.slice(0, 3).join(' · ')}\n${problems.join('\n')}`);
  },
};
