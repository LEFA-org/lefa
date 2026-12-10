import { SignupForm } from '@/components/AuthForms';
import Link from '@/components/Link';
import { Logo } from '@/components/Logo';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { useSearchParams } from '@/lib/navigation';
import { safeNext } from '@api/lib/redirect';

export const meta = () => title('Sign up');

export default function SignupPage() {
  const search = useSearchParams(); const next = safeNext(search.get('next') ?? undefined); const t = useT();
  const utm = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign'].flatMap((k) => { const v = search.get(k); return v ? [[k, v.slice(0, 200)]] : []; }));
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label={t('Lefa home')} className="lf-logolink"><Logo /></Link>
      <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Create your account')}</h1>
      <p className="lf-muted" style={{ fontSize: 14 }}>{t('Share builds, follow creators and talk about models in 3D.')}</p>
      <SignupForm next={next} utm={utm} />
    </div>
  );
}
