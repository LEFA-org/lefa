// 미디어 화면의 남은 영어 점검 (한국어 쿠키로 띄워서 본다): 가입 → Media Lab 주요 화면을 돌고,
// 화면에 보이는 3글자 이상 라틴 말뭉치를 페이지마다 뽑는다(고유명사는 걷는다). ko 카탈로그 채우기의 안내막대
import { execFileSync } from 'node:child_process';
import { toSource, chooseSetup } from '../lib.mjs';

const RUN = Date.now().toString(36);
export default {
  name: 'The Media Lab pages show Korean everywhere (lefa_lang=ko) — dumps the Latin strings that remain',
  tags: ['media', 'i18n'],
  async run({ p, b, base, expect, ready }) {
    const settle = (page) => page.evaluate(() => Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
    await p.context().addCookies([{ name: 'lefa_lang', value: 'ko', domain: 'localhost', path: '/' }]);
    const email = `e2e-${Date.now().toString(36)}@lefa.local`;
    // 03-signup이 이미 로그인 상태로 만들었다 — 아니면 여기서 가입한다
    await p.goto(`${base}/studio/media`);
    if (/\/login/.test(p.url())) {
      const email = `e2e-${Date.now().toString(36)}@lefa.local`;
      await p.goto(`${base}/signup`);
      await p.fill('input[name=name]', 'E2E Tester'); await p.fill('input[name=email]', email); await p.fill('input[name=password]', 'testing-123');
      await p.getByText(/I’m 14 or older|만 14세/).click(); await p.getByText(/I agree to the Terms|이용약관과/).click();
      await p.click('button[type=submit]');
      await p.waitForURL(/explore|studio|welcome/, { timeout: 30000 });
      try { await p.getByRole('button', { name: /Vehicles|탈 것/ }).first().click({ timeout: 8000 }); await p.getByRole('button', { name: /Space|우주/ }).first().click({ timeout: 3000 }); } catch { /* 이미 끝났다 */ }
      await p.goto(`${base}/studio/media`);
    }
    await p.waitForLoadState('networkidle');
    await p.waitForLoadState('networkidle');
    const dump = async (page, label) => {
      await settle(page);
      const words = await page.evaluate(() => {
        const w = new Set();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let n;
        while ((n = walker.nextNode())) {
          const el = n.parentElement;
          // 만들 작품을 고르는 목록의 작품 이름은 사용자 데이터라 번역 대상이 아니다 (앞 시나리오가 만든 영어 이름 'Kraken ship' 등). 그 줄의 나머지 글자(종류 · 상태)는 그대로 검사한다
          if (!el || el.closest('script,style,noscript,.lf-mwiz__list b.lf-clamp1')) continue;
          const txt = (n.textContent || '').trim();
          if (!/\p{Script=Latin}{3}/u.test(txt)) continue;
          w.add(txt.slice(0, 80));
        }
        return [...w];
      });
      // 남아 있어도 되는 것: 데이터(E2E Car · 사람 이름)와 기술 표기(fps · MP4 코덱 · 해상도) · 고유명사
      const DATA = /E2E|fps|MP4|H\.264|1080|1920|×|LDraw|BrickLink|litor|\.ldr|\.mpd|v1|v2|\d/;
      // 실물 창작자 템플릿 이름은 ko에서도 영어로 둔다 (주인 결정 · docs/i18n.md). JPG · PNG는 파일 형식 표기 ("새로 만들기" 시안 06)
      const NAMES = /^(Build Timelapse|Before & After|Detail Reveal|Final Brick|Technique Tutorial|Photo carousel|JPG · PNG)$/;
      const latin = words.filter((x) => !/[가-힣]/.test(x) && !DATA.test(x) && !NAMES.test(x));
      console.log(`\n[${label}] 남은 라틴 문자열 ${latin.length}개: ${latin.join(' | ')}`);
      expect(latin.length === 0, `${label}: the words in English remain: ${latin.join(' | ')}`);
    };
    await dump(p, 'Media Lab 내 프로젝트');
    // 새 프로젝트 마법사
    await p.goto(`${base}/studio/media/new`);
    await p.waitForLoadState('networkidle');
    await dump(p, '마법사 종류 단계');
    await toSource(p.getByRole('heading', { level: 1 }));
    await dump(p, '마법사 1단계');
    await p.getByRole('radio', { name: /E2E Car/ }).first().check({ force: true });
    await p.getByRole('button', { name: /Continue|계속/ }).click().catch(() => {});
    await dump(p, '마법사 2단계 (Type)');
    await chooseSetup(p); // "새로 만들기" → 영상 직접 설정하기
    await p.locator('input[name="mv2-aspect"]').first().waitFor({ state: 'attached' });
    await dump(p, '마법사 3단계');
    // 창작물 체크 화면
    await p.getByRole('button', { name: /Create project|편집 작업 만들기/ }).click();
    await p.waitForURL(/\/edit$/, { timeout: 30000 }); // 변환이 끝난 작품은 파일 확인 없이 바로 편집기
    const editUrl = p.url();
    await p.goto(new URL(editUrl.replace(/\/edit$/, '/check'), base).toString());
    await p.waitForLoadState('networkidle');
    await dump(p, '파일 확인');
    // Template 모드 편집기
    await p.goto(new URL(editUrl, base).toString());
    await p.waitForLoadState('networkidle');
    await dump(p, 'Template 모드');
    // Fine-tune 모드
    await p.goto(p.url() + '?mode=fine');
    await p.waitForLoadState('networkidle');
    await dump(p, 'Fine-tune 모드');
    // 내보내기 패널
    await p.goto(p.url().replace('?mode=fine', '?export=1'));
    await p.waitForLoadState('networkidle');
    await dump(p, '내보내기 패널');
  },
};
