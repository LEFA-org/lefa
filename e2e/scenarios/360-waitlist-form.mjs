// OBT 알림 신청 화면 /waitlist (FR-05 · P04 · T07 · T09): 필드 오류 → 보내는 중 → 일시 오류 · 다시 시도 → 접수 → 같은 메일 다시(같은 화면 · 한 행 · 이벤트 한 번) →
// 요청 과다 → 열어 둔 폼이 OBT에 닿으면 가입 안내. 최초 유입(utm) · 출발 위치 기록. axe 라이트 · 다크, 390px 가로 넘침 없음, 누르는 곳 44px.
// E2E_SERVICE_PHASE=CBT로 돌려야 한다. 다른 단계에서는 건너뛴다
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';
import { sql, waitlistTools } from '../lib-waitlist.mjs';

export default {
  name: 'open beta alert: the sign-up page, its errors, one row per email, and the closed state',
  tags: ['cbt', 'waitlist', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') { console.log('  (skipped: needs E2E_SERVICE_PHASE=CBT)'); return; }
    const t = waitlistTools({ b, expect, artifacts, AxeBuilder, findSmallTargets, ready });
    const stamp = Date.now();
    const email = `form-${stamp}@waitlist.e2e`;
    sql('delete from rate_hits');
    const events = (kind) => sql(`select coalesce(string_agg(detail || ':' || coalesce(source, '') || ':' || coalesce(content, ''), ',' order by created_at), '') from analytics_events where kind = '${kind}' and created_at > to_timestamp(${stamp / 1000 - 5})`);

    for (const width of [1440, 390]) {
      const p = await t.open(width);
      await p.goto(`${base}/waitlist?utm_source=instagram&utm_content=day02`);
      await p.getByRole('heading', { name: 'Open Beta alert' }).waitFor();
      expect(!(await p.getByRole('navigation', { name: 'Main' }).count()), 'the sign-up page shows the app navigation');
      for (const label of ['Used for', 'We collect', 'Kept for', 'To withdraw', 'Contact']) await p.locator('.lf-wlprivacy dt', { hasText: label }).waitFor();
      await t.audit(p, `page-${width}`);

      // 필드 오류: 형식 · 동의가 한 번에, 아무것도 보내지 않는다
      await p.getByRole('textbox', { name: /^Email/ }).fill('brick.kim@naver');
      await p.getByRole('button', { name: 'Notify me' }).click();
      await p.getByText('Check the email address.').waitFor();
      await p.getByText('Agree first so we can send the alert.').waitFor();
      await t.audit(p, `errors-${width}`);
    }

    const p = await t.open(390);
    await p.goto(`${base}/waitlist?utm_source=instagram&utm_content=day02`);
    const mail = p.getByRole('textbox', { name: /^Email/ });
    await mail.fill(email);
    await p.getByText('Physical builds').click();
    await p.getByText('(Required)').click();

    // 보내는 중: 단추가 잠기고 입력은 남는다 → 연결이 끊기면 다시 시도
    let release;
    const held = new Promise((ok) => { release = ok; });
    await p.route('**/api/rpc/waitlist/join', async (route) => { await held; await route.abort(); });
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByRole('button', { name: 'Signing you up' }).waitFor();
    expect(await p.getByRole('button', { name: 'Signing you up' }).isDisabled(), 'the button stays enabled while sending');
    expect((await mail.inputValue()) === email, 'the email is gone while sending');
    release(); // 끊긴 요청은 화면이 한 번 더 보낸다 (lib/api) — 그것도 끊긴다
    await p.getByText('We couldn’t take your sign-up just now').waitFor({ timeout: 10000 });
    expect((await mail.inputValue()) === email, 'the email is gone after a failure');
    await t.audit(p, 'unavailable');
    await p.unroute('**/api/rpc/waitlist/join');
    await p.getByRole('button', { name: 'Try again' }).click();
    await p.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
    await t.audit(p, 'done');

    const row = () => sql(`select count(*), min(creator_type), min(entry), min(source), min(content) from waitlist_signups where email = '${email}'`);
    await t.until(() => row().startsWith('1|'), 'the sign-up was not saved');
    expect(row() === '1|physical|direct|instagram|day02', `saved row: ${row()}`);

    // 같은 메일 다시: 같은 화면, 행 · 최초 유형은 그대로
    await p.goto(`${base}/waitlist?entry=work`);
    await mail.fill(email);
    await p.getByText('Digital builds').click();
    await p.getByText('(Required)').click();
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
    await p.waitForTimeout(800);
    expect(row() === '1|physical|direct|instagram|day02', `a duplicate changed the row: ${row()}`);
    await t.until(() => events('waitlist_created') !== '', 'no waitlist_created event');
    expect(events('waitlist_created') === 'direct:instagram:day02', `waitlist_created: ${events('waitlist_created')}`);
    expect(events('waitlist_open').includes('direct:instagram:day02'), `waitlist_open: ${events('waitlist_open')}`);

    // 요청 과다: IP 한도를 채운 뒤
    sql('delete from rate_hits');
    await p.goto(`${base}/waitlist`);
    await mail.fill(email); await p.getByText('(Required)').click();
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
    sql(`insert into rate_hits (key) select key from rate_hits, generate_series(1, 20) where key like 'waitlist-ip:%'`);
    await p.goto(`${base}/waitlist`);
    await mail.fill(email); await p.getByText('(Required)').click();
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByText('Too many requests').waitFor();
    await t.audit(p, 'rate-limited');
    sql('delete from rate_hits');

    // T09: 열어 둔 폼이 OBT에 닿으면 새 신청 없이 개방 안내 (서버의 답은 API 통합 테스트가 본다)
    await p.route('**/api/rpc/waitlist/join', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ json: { data: { code: 'closed', serviceUrl: base } } }) }));
    await p.getByRole('button', { name: 'Notify me' }).click();
    await p.getByRole('heading', { name: 'The Open Beta is open' }).waitFor();
    expect((await p.getByRole('link', { name: 'Sign up and start' }).getAttribute('href')) === `${base}/signup`, 'the closed state does not link to sign up');
    await t.audit(p, 'closed');

    sql(`delete from waitlist_signups where email like '%@waitlist.e2e'`);
    await t.done();
  },
};
