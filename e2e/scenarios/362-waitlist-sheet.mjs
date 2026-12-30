// OBT 알림 신청 창 (P04의 모달 · 휴대폰 시트): 화면 위에서 열고 → 접수 → 닫으면 같은 화면 · 포커스가 연 단추로. 출발 위치(work) 기록.
// 볼 수 없는 작품 화면의 '오픈 알림 신청'에서 연다 (시드 데이터가 필요 없다). axe 라이트 · 다크, 390px. E2E_SERVICE_PHASE=CBT
import { AxeBuilder } from '@axe-core/playwright';
import { findSmallTargets, ready } from '../lib.mjs';
import { sql, waitlistTools } from '../lib-waitlist.mjs';

export default {
  name: 'open beta alert: the dialog and phone sheet keep you on the same screen',
  tags: ['cbt', 'waitlist', 'a11y', 'mobile'],
  async run({ b, base, expect, artifacts }) {
    if (process.env.SERVICE_PHASE !== 'CBT') { console.log('  (skipped: needs E2E_SERVICE_PHASE=CBT)'); return; }
    const t = waitlistTools({ b, expect, artifacts, AxeBuilder, findSmallTargets, ready });
    const page = '/projects/00000000-0000-4000-8000-000000000000';
    for (const width of [1440, 390]) {
      sql('delete from rate_hits');
      const email = `sheet-${width}-${Date.now()}@waitlist.e2e`;
      const p = await t.open(width);
      await p.goto(`${base}${page}`);
      const opener = p.locator('.lf-pubmissing').getByRole('button', { name: 'Get the open alert' });
      await opener.click();
      const dialog = p.getByRole('dialog');
      await dialog.getByRole('textbox', { name: /^Email/ }).waitFor();
      await t.audit(p, `dialog-${width}`);
      const box = await dialog.boundingBox();
      if (width === 390) expect(Math.round(box.width) === 390 && Math.round(box.y + box.height) === 844, `the phone sheet is not at the bottom: ${JSON.stringify(box)}`);
      await dialog.getByRole('textbox', { name: /^Email/ }).fill(email);
      await dialog.getByText('(Required)').click();
      await dialog.getByRole('button', { name: 'Notify me' }).click();
      await dialog.getByRole('heading', { name: 'We got your sign-up' }).waitFor();
      await t.audit(p, `dialog-done-${width}`);
      await t.until(() => sql(`select entry from waitlist_signups where email = '${email}'`) === 'work', 'the dialog did not record where it was opened');
      await dialog.getByRole('button', { name: 'Back to the work you were viewing' }).click();
      await dialog.waitFor({ state: 'detached' });
      expect(new URL(p.url()).pathname === page, `closing the dialog left the page: ${p.url()}`);
      expect(await opener.evaluate((el) => el === document.activeElement), 'focus did not return to the button that opened it');
    }
    sql(`delete from waitlist_signups where email like '%@waitlist.e2e'`);
    sql('delete from rate_hits');
    await t.done();
  },
};
