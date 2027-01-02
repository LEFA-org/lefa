// Ops › Testers (목록 · 한 사람 요약 · 승인 · 메일 초대 · 회수), Applied 탭(CBT 신청 승인 · 거절 + 로그 메모), Ops › Inbox(문의 + 피드백 한 목록 · 답장 · 상태 변경).
// 기능은 기존 액션을 그대로 쓴다(cbt.grant/revoke · support.replySupport · user-feedback.changeFeedbackStatus). 메일 주소는 Inbox 목록에 없고 Show email을 눌러야 보인다 (감사 로그).
// axe 라이트 · 다크, 390px 가로 넘침 없음, 누르는 곳 44px. 운영 화면은 영어만. 자기 데이터를 만들고 지운다. CBT에서도 돈다 (E2E_SERVICE_PHASE=CBT)
import { opsTools, sql } from '../lib-ops.mjs';

export default {
  name: 'ops people and inbox: testers, approve and revoke, applied tab (approve and decline), inbox reply and triage',
  tags: ['ops', 'cbt', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    const t = opsTools({ b, expect, artifacts, base }); const host = t.host; const stamp = Date.now();
    const s = await t.login('ops@lefa.local');
    const toast = (text) => s.getByText(text, { exact: true }).first().waitFor({ timeout: 15000 });
    const radio = (name) => s.getByRole('radio', { name });
    const rows = () => s.locator('.ops-listpane .ops-row--sel');
    const invite = `invite-${stamp}@testers.e2e`, aEmail = `apply-a-${stamp}@testers.e2e`, bEmail = `apply-b-${stamp}@testers.e2e`;
    const alexId = sql(`select id from users where email = 'alex@lefa.local'`);
    const cleanup = () => {
      sql(`delete from cbt_applications where email like '%@testers.e2e' or email_hash like 'ha${stamp}%'`);
      sql(`delete from cbt_access where email_key like '%@testers.e2e' or user_id = '${alexId}'`);
      sql(`delete from support_requests where subject like 'e2e inbox ${stamp}%'`); sql(`delete from feedbacks where title like 'e2e inbox ${stamp}%'`);
    };
    cleanup();

    // ── Testers
    await s.goto(`${host}/ops/testers`, { waitUntil: 'networkidle' });
    await s.getByRole('heading', { name: 'Testers', level: 1 }).waitFor({ state: 'attached' });
    expect(await s.getByRole('tab', { name: /^Testers/ }).getAttribute('aria-selected') === 'true', 'the Testers tab is not selected');
    await s.getByRole('tab', { name: /^Applied/ }).waitFor();

    await s.getByRole('button', { name: 'Approve tester' }).click();
    const ad = s.getByRole('dialog', { name: 'Approve a tester' });
    await ad.getByLabel('@handle or email').fill(invite);
    await ad.getByText('No account uses this email yet').waitFor();
    await ad.getByRole('button', { name: 'Approve', exact: true }).click();
    await toast('Invite saved');
    await s.getByRole('button', { name: 'Approve tester' }).click();
    await s.getByRole('dialog', { name: 'Approve a tester' }).getByLabel('@handle or email').fill('@alex');
    await s.getByText(/^Account @alex/).waitFor();
    await s.getByRole('dialog', { name: 'Approve a tester' }).getByRole('button', { name: 'Approve', exact: true }).click();
    await toast('Access approved');
    await s.getByRole('link', { name: new RegExp(invite) }).waitFor();
    await s.getByRole('link', { name: /@alex\b/ }).waitFor();

    // 거르기 · 찾기
    await radio(/^Invited/).click();
    await s.waitForURL((u) => u.searchParams.get('s') === 'invited');
    await s.waitForFunction(() => { const r = [...document.querySelectorAll('.ops-listpane .ops-row--sel')]; return r.length > 0 && r.every((x) => x.querySelector('.ult-tag')?.textContent === 'Invited'); }, null, { timeout: 15000 })
      .catch(() => { throw new Error('the Invited filter shows other states'); });
    await radio(/^All/).click(); await s.waitForURL((u) => !u.searchParams.has('s'));
    await s.getByRole('searchbox', { name: 'Search @handle or email' }).fill('alex'); await s.keyboard.press('Enter');
    await s.waitForURL((u) => u.searchParams.get('q') === 'alex');
    await s.locator('.ops-listpane').getByRole('link', { name: /@alex\b/ }).waitFor();
    expect(await rows().count() === 1, `searching "alex" shows ${await rows().count()} rows`);

    // 한 사람 요약
    await rows().first().click();
    await s.waitForURL((u) => u.searchParams.has('id'));
    await s.getByRole('heading', { name: '@alex', level: 2 }).waitFor();
    const dl = s.locator('.ops-facts');
    expect((await dl.innerText()).includes('Account grant'), 'the way in is not shown');
    await s.getByRole('group', { name: 'Summary' }).getByText('Works', { exact: true }).waitFor();
    for (const h of ['Uploads', 'History']) await s.getByRole('heading', { name: new RegExp(`^${h}$`), level: 2 }).first().waitFor();
    await s.getByRole('heading', { name: /^Messages from/ }).waitFor();
    await t.both(s, 'ops-testers');

    // 휴대폰: 목록만 → 고르면 자세히 + 뒤로
    await s.goto(`${host}/ops/testers`, { waitUntil: 'networkidle' });
    await s.setViewportSize({ width: 390, height: 844 });
    await s.locator('.ops-listpane').waitFor();
    await s.locator('.ops-detail').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => { throw new Error('the detail shows next to the list on a phone'); });
    await t.audit(s, 'ops-testers-list');
    await s.locator('.ops-listpane').getByRole('link', { name: /@alex\b/ }).click();
    await s.waitForURL((u) => u.searchParams.has('id'));
    await s.locator('.ops-listpane').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => { throw new Error('the list stays over the detail on a phone'); });
    await t.audit(s, 'ops-testers-detail');
    await s.getByRole('link', { name: 'Testers', exact: true }).filter({ hasText: /Testers/ }).last().click();
    await s.waitForURL((u) => !u.searchParams.has('id'));
    await s.setViewportSize({ width: 1440, height: 900 });

    // 회수 · 초대 취소 (기존 창 그대로: 이유가 있어야 눌린다)
    await s.goto(`${host}/ops/testers?q=alex`, { waitUntil: 'networkidle' });
    await rows().first().click(); await s.waitForURL((u) => u.searchParams.has('id'));
    await s.getByRole('button', { name: 'Revoke access for @alex' }).click();
    const rv = s.getByRole('dialog', { name: 'Revoke access for @alex?' });
    expect(await rv.getByRole('button', { name: 'Revoke access' }).isDisabled(), 'revoke works without a reason');
    await rv.getByLabel('Reason').fill('e2e revoke');
    await rv.getByRole('button', { name: 'Revoke access' }).click();
    await toast('Access revoked');
    await s.getByRole('button', { name: 'Approve again for @alex' }).or(s.getByRole('button', { name: 'Approve @alex again' })).waitFor();
    expect(Number(sql(`select count(*) from audit_log where action = 'cbt_access.revoke' and data->>'reason' = 'e2e revoke'`)) >= 1, 'the revoke is not in the audit log');
    await s.goto(`${host}/ops/testers?q=${encodeURIComponent(invite)}`, { waitUntil: 'networkidle' });
    await rows().first().click(); await s.waitForURL((u) => u.searchParams.has('id'));
    await s.getByRole('heading', { name: invite, level: 2 }).waitFor();
    await s.getByRole('button', { name: new RegExp(`^Cancel the invite for ${invite}`) }).click();
    await s.getByRole('dialog').getByLabel('Reason').fill('e2e cancel');
    await s.getByRole('dialog').getByRole('button', { name: 'Cancel invite' }).click();
    await toast('Invite cancelled');

    // ── Applied (CBT 신청)
    const appSql = (email, tag, note) => sql(`insert into cbt_applications (email, email_hash, creator_type, note, status, consent_version, entry, locale, expires_at, source)
      values ('${email}', 'ha${stamp}${tag}', 'physical', ${note ? `'${note}'` : 'null'}, 'pending', 'e2e', 'direct', 'ko', now() + interval '100 days', 'e2e-src') returning id`).split('\n')[0];
    const appA = appSql(aEmail, 'a', 'I build city scenes'); const appB = appSql(bEmail, 'b', null);
    await s.goto(`${host}/ops/testers?tab=applied`, { waitUntil: 'networkidle' });
    expect(await s.getByRole('tab', { name: /^Applied/ }).getAttribute('aria-selected') === 'true', 'the Applied tab is not selected');
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(aEmail) }).waitFor();
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(bEmail) }).waitFor();
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(aEmail) }).click();
    await s.waitForURL((u) => u.searchParams.get('app') === appA);
    await s.getByRole('heading', { name: aEmail, level: 2 }).waitFor();
    const det = s.locator('.ops-detail');
    for (const h of ['Application', 'History', 'Decide']) await det.getByRole('heading', { name: h, level: 2 }).waitFor();
    for (const f of ['Physical builds', 'Korean', 'utm_source=e2e-src', 'I build city scenes', 'None from this email']) expect((await det.innerText()).includes(f), `the application lacks "${f}"`);
    await t.both(s, 'ops-applied');

    // 거절: 메모가 있어야 눌린다 → 확인 창 → 감사 로그에 메모
    const decline = det.getByRole('button', { name: 'Decline…' });
    expect(await decline.isDisabled(), 'decline works without a note');
    await det.getByLabel('Note for the log').fill('Round is full');
    await decline.click();
    const dd = s.getByRole('dialog', { name: `Decline ${aEmail}?` });
    await dd.getByText('Round is full').waitFor();
    await dd.getByRole('button', { name: 'Decline application' }).click();
    await toast('Application declined');
    expect(sql(`select status from cbt_applications where id = '${appA}'`) === 'rejected', 'the application was not declined');
    expect(sql(`select data->>'note' from audit_log where action = 'cbt_application.reject' and target_id = '${appA}'`) === 'Round is full', 'the note is not in the audit log');
    await s.waitForFunction((e) => !document.querySelector('.ops-listpane')?.textContent?.includes(e), aEmail);
    await radio(/^Declined/).click();
    await s.waitForURL((u) => u.searchParams.get('s') === 'rejected');
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(aEmail) }).click();
    await s.getByText('Declined. They were emailed that it isn’t this time.').waitFor();
    await s.locator('.ops-detail').getByText(/Declined by .*“Round is full”/).waitFor();

    // 승인: 메일 초대가 생기고 Testers에 Invited로 보인다
    await s.goto(`${host}/ops/testers?tab=applied`, { waitUntil: 'networkidle' });
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(bEmail) }).click();
    await s.waitForURL((u) => u.searchParams.get('app') === appB);
    await s.getByRole('button', { name: 'Approve and send invite' }).click();
    await toast('Approved — invite saved');
    expect(sql(`select status from cbt_applications where id = '${appB}'`) === 'approved', 'the application was not approved');
    expect(sql(`select count(*) from cbt_access where email_key = '${bEmail}' and status = 'active'`) === '1', 'the email invite was not saved');
    await s.goto(`${host}/ops/testers?q=${encodeURIComponent(bEmail)}`, { waitUntil: 'networkidle' });
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(bEmail) }).waitFor();
    expect(await s.locator('.ops-listpane .ult-tag', { hasText: 'Invited' }).count() === 1, 'the approved applicant is not listed as Invited');
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(bEmail) }).click();
    await s.locator('.ops-facts').getByText('Application', { exact: true }).waitFor(); // 들어온 길

    // ── Inbox
    const subject = `e2e inbox ${stamp} support`, fbTitle = `e2e inbox ${stamp} idea`;
    const rid = sql(`insert into support_requests (user_id, topic, subject) values ('${alexId}', 'bug', '${subject}') returning id`).split('\n')[0];
    sql(`insert into support_messages (request_id, author_id, staff, body) values ('${rid}', '${alexId}', false, 'The inbox scenario asks for help')`);
    const fid = sql(`insert into feedbacks (user_id, type, category, title, description) values ('${alexId}', 'feature', 'instructions', '${fbTitle}', 'Please let me reorder steps') returning id`).split('\n')[0];
    await s.goto(`${host}/ops/inbox?tab=all`, { waitUntil: 'networkidle' });
    await s.getByRole('heading', { name: 'Inbox', level: 1 }).waitFor({ state: 'attached' });
    const list = s.locator('.ops-listpane');
    await list.getByRole('link', { name: new RegExp(subject) }).waitFor();
    await list.getByRole('link', { name: new RegExp(fbTitle) }).waitFor();
    expect(!(await list.innerText()).includes('alex@lefa.local'), 'the Inbox list shows an email address');
    await radio(/^Support/).click(); await s.waitForURL((u) => u.searchParams.get('kind') === 'support');
    await list.getByRole('link', { name: new RegExp(fbTitle) }).waitFor({ state: 'detached', timeout: 10000 }).catch(() => { throw new Error('the Support filter lists feedback'); });
    await radio(/^Feedback/).click(); await s.waitForURL((u) => u.searchParams.get('kind') === 'feedback');
    await list.getByRole('link', { name: new RegExp(subject) }).waitFor({ state: 'detached', timeout: 10000 }).catch(() => { throw new Error('the Feedback filter lists support'); });
    await radio(/^All/).first().click(); await s.waitForURL((u) => !u.searchParams.has('kind'));
    await s.getByRole('searchbox', { name: 'Search messages' }).fill(`inbox ${stamp} support`); await s.keyboard.press('Enter');
    await s.waitForURL((u) => u.searchParams.has('q'));
    await s.waitForFunction(() => document.querySelectorAll('.ops-listpane .ops-row--sel').length === 1, null, { timeout: 10000 }).catch(() => { throw new Error('the search did not narrow the list'); });
    await rows().first().click();
    await s.waitForURL((u) => u.searchParams.get('open') === `support:${rid}`);
    await s.getByRole('heading', { name: subject, level: 2 }).waitFor();
    await s.locator('.ops-detail').getByText('The inbox scenario asks for help').waitFor();
    expect(!(await s.locator('.ops-detail').innerText()).includes('alex@lefa.local'), 'the email is shown before Show email');
    await s.getByRole('button', { name: 'Show email' }).click();
    await s.locator('.ops-detail').getByText('alex@lefa.local').waitFor();
    expect(Number(sql(`select count(*) from audit_log where action like '%email%' and created_at > now() - interval '1 minute'`)) >= 1, 'Show email is not in the audit log');
    await t.both(s, 'ops-inbox');
    // 답장
    await s.getByRole('textbox', { name: 'Reply' }).fill('We are looking into it.');
    await s.getByRole('button', { name: 'Send', exact: true }).click();
    await s.getByText('We are looking into it.').first().waitFor();
    expect(sql(`select status from support_requests where id = '${rid}'`) === 'waiting', 'the request is not marked answered after a reply');
    expect(Number(sql(`select count(*) from support_messages where request_id = '${rid}' and staff`)) === 1, 'the staff reply was not saved');
    await s.goto(`${host}/ops/inbox?tab=waiting&q=${encodeURIComponent(`inbox ${stamp} support`)}`, { waitUntil: 'networkidle' });
    await list.getByRole('link', { name: new RegExp(subject) }).waitFor();

    // 피드백: 분류 · 상태 변경
    await s.goto(`${host}/ops/inbox?open=feedback:${fid}&tab=all`, { waitUntil: 'networkidle' });
    await s.getByRole('heading', { name: fbTitle, level: 2 }).waitFor();
    await s.getByRole('heading', { name: 'Triage' }).waitFor();
    await s.locator('.ops-detail').getByLabel('Status').selectOption('reviewing');
    await s.getByRole('button', { name: 'Update status' }).click();
    await toast('Saved');
    expect(sql(`select status from feedbacks where id = '${fid}'`) === 'reviewing', 'the feedback status did not change');
    await t.audit(s, 'ops-inbox-feedback');

    // 휴대폰: 목록만 → 고르면 자세히 + 뒤로
    await s.goto(`${host}/ops/inbox?tab=all`, { waitUntil: 'networkidle' });
    await s.setViewportSize({ width: 390, height: 844 });
    await s.locator('.ops-detail').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => { throw new Error('the thread shows next to the list on a phone'); });
    await t.audit(s, 'ops-inbox-list');
    await s.locator('.ops-listpane').getByRole('link', { name: new RegExp(fbTitle) }).click();
    await s.waitForURL((u) => u.searchParams.has('open'));
    await s.getByRole('heading', { name: fbTitle, level: 2 }).waitFor();
    await t.audit(s, 'ops-inbox-thread');
    await s.getByRole('link', { name: 'Inbox', exact: true }).last().click();
    await s.waitForURL((u) => !u.searchParams.has('open'));
    await s.setViewportSize({ width: 1440, height: 900 });

    cleanup();
    await t.done();
  },
};
