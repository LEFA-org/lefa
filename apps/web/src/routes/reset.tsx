import { ArrowLeft, Mail } from 'lucide-react';
import { ResendReset, ResetRequestForm } from '@/components/AuthForms';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { title } from '@/lib/meta';
import { useT } from '@/lib/i18n';
import { useSearchParams } from '@/lib/navigation';

export const meta = () => title('Reset password');

export default function ResetPage() {
  const search = useSearchParams(); const sent = search.get('sent'); const t = useT();
  const email = search.get('email') ?? '';
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label={t('Lefa home')} className="lf-logolink"><Logo /></Link>
      {sent ? (
        <>
          <div style={{ width: 48, height: 48, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--color-feedback-success-bg)', color: 'var(--color-feedback-success)' }}><Mail size={22} /></div>
          <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Check your email')}</h1>
          <p className="lf-muted" style={{ fontSize: 14 }}>{t('We sent a reset link to {email}. It works for 30 minutes.', { email: sent })}</p>
          <LinkButton href="/login" size="lg" full icon={<ArrowLeft size={16} />}>{t('Back to log in')}</LinkButton>
          <ResendReset email={sent} />
        </>
      ) : (
        <>
          <h1 className="lf-title" style={{ fontSize: 24 }}>{t('Reset your password')}</h1>
          <p className="lf-muted" style={{ fontSize: 14 }}>{t('We’ll email you a link to set a new one.')}</p>
          <ResetRequestForm email={/^\S+@\S+\.\S+$/.test(email) && email.length <= 254 ? email : undefined} />
        </>
      )}
    </div>
  );
}
