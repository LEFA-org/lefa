// E2E-01 · 가입 뒤 확인 메일 링크로 메일 주소 확인 (개발 메일함 = 저장소의 outbox.log)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export default {
  name: 'confirm the email address from the signup mail',
  tags: ['account'],
  async run({ p, base, email, expect }) {
    await p.goto(`${base}/settings/account`);
    await p.getByText('Not confirmed').waitFor({ timeout: 5000 });
    const log = readFileSync(join(process.env.STORAGE_DIR ?? '.storage', 'outbox.log'), 'utf8').split('\n').filter((l) => l.includes(email) && l.includes('verify-email/'));
    const link = /(\/verify-email\/[\w-]+)/.exec(log.pop() ?? '')?.[1];
    expect(!!link, 'no confirmation mail for the new account');
    await p.goto(`${base}${link}`);
    await p.getByText('Your email is confirmed').waitFor({ timeout: 5000 });
    await p.goto(`${base}/settings/account`);
    expect(!(await p.getByText('Not confirmed').count()), 'settings still says the email is not confirmed');
  },
};
