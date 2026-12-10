import { useLoaderData } from 'react-router';
import { LoginForm } from '@/components/AuthForms';
import Link from '@/components/Link';
import { Logo } from '@/components/Logo';
import { Alert } from '@/ui';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { useSearchParams } from '@/lib/navigation';
import type { load } from '@api/loaders/login';

export const loader = apiLoader<typeof load>('login');
export const meta = () => title('Log in');

export default function LoginPage() {
  const { next, ctx, error } = useLoaderData<typeof loader>(); const t = useT();
  const email = useSearchParams().get('email') ?? ''; // 가입이 "이미 있는 계정"으로 막혔을 때 넘어온 메일
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label={t('Lefa home')} className="lf-logolink"><Logo /></Link>
      <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Log in')}</h1>
      {ctx && (
        <div className="lf-auth__return">
          {ctx.image && <img src={ctx.image} alt="" width={40} height={40} style={{ borderRadius: 8, objectFit: 'cover' }} />}
          <div><div style={{ fontWeight: 500, fontSize: 14 }}>{ctx.title}</div>{ctx.detail && <div className="lf-caption">{ctx.detail}</div>}</div>
        </div>
      )}
      {error && <Alert tone={/set up/.test(error) ? 'info' : 'danger'} title={error} />}
      <LoginForm next={next} email={/^\S+@\S+\.\S+$/.test(email) && email.length <= 254 ? email : undefined} />
    </div>
  );
}
