import { useLoaderData } from 'react-router';
import { LoginForm } from '@/components/AuthForms';
import Link from '@/components/Link';
import { Logo } from '@/components/Logo';
import { Alert } from '@/ui';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { useSearchParams } from '@/lib/navigation';
import type { load } from '@api/loaders/login';
import '@/styles/cbt-access.css';

export const loader = apiLoader<typeof load>('login');
export const meta = () => title('Log in');

export default function LoginPage() {
  const { next, ctx, error } = useLoaderData<typeof loader>(); const t = useT();
  const email = useSearchParams().get('email') ?? ''; // 가입이 "이미 있는 계정"으로 막혔을 때 넘어온 메일
  const { phase, origin } = useRoot();
  const invite = phase === 'CBT' || phase === 'CLOSED'; // 참여자 전용 단계 (AC01)
  return (
    <div className={invite ? 'lf-auth__card lf-gatelogin' : 'lf-auth__card'}>
      {/* 참여자 전용 단계에는 로그인 전에 볼 Explore가 없다 — 로고는 공개 홈(랜딩)으로 */}
      {invite
        ? <a href={`${origin}/`} aria-label={t('Lefa home')} className="lf-logolink"><Logo /><span aria-hidden>Lefa</span></a>
        : <Link href="/explore" aria-label={t('Lefa home')} className="lf-logolink"><Logo /></Link>}
      <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Log in')}</h1>
      {invite && <Alert tone="info" title={t('For closed beta testers only')}>{t('Log in with your invited account. You’ll go back to the screen you were on.')}</Alert>}
      {ctx && (
        <div className="lf-auth__return">
          {ctx.image && <img src={ctx.image} alt="" width={40} height={40} style={{ borderRadius: 8, objectFit: 'cover' }} />}
          <div><div style={{ fontWeight: 500, fontSize: 14 }}>{ctx.title}</div>{ctx.detail && <div className="lf-caption">{ctx.detail}</div>}</div>
        </div>
      )}
      {error && <Alert tone={/set up/.test(error) ? 'info' : 'danger'} title={error} />}
      <LoginForm next={next} invite={invite} email={/^\S+@\S+\.\S+$/.test(email) && email.length <= 254 ? email : undefined} />
    </div>
  );
}
