import { execFileSync } from 'node:child_process';

// E2E-01 · pick a handle in settings — 나라 · 지역은 목록에서 골라 프로필에 국기와 이름으로
export default {
  name: 'pick a handle in settings',
  tags: ['account'],
  async run({ p, base, expect, email }) {
    // 이 공용 계정은 뒤의 많은 시나리오가 이미지 · 영상을 내보낸다 — 무료 한도(영상 3 · 이미지 20)에서 끊기지 않게 이 계정에만 넉넉한 혜택을 준다.
    // (한도 자체를 보는 시나리오는 자기 계정을 따로 만든다: 55 · 91)
    execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', `insert into entitlements (user_id, kind, "limit", period, source, starts_at, ends_at, note)
      select u.id, k, 500, 'once', 'grant', now() - interval '1 minute', null, 'e2e: the shared account never hits the free media limits'
      from users u, (values ('media_video_monthly'), ('media_image_monthly')) v(k) where u.email = '${email.replace(/'/g, "''")}'`]);
    await p.goto(`${base}/settings/profile`);
    const handle = `e2e_${Date.now() % 100000}`;
    await p.fill('input[name=handle]', handle);
    await p.selectOption('select[name=country]', 'KR');
    await p.getByRole('button', { name: 'Save' }).click();
    await p.getByText('Profile saved').waitFor({ timeout: 5000 });
    await p.goto(`${base}/@${handle}`);
    await p.getByText('South Korea').first().waitFor({ timeout: 5000 });
    expect(await p.getByText('🇰🇷').count() > 0, 'the profile does not show the country flag');
  },
};
