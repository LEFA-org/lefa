import { ArrowLeft, Mail } from 'lucide-react';
import { ResendReset, ResetRequestForm } from '@/components/AuthForms';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Logo } from '@/components/Logo';
import { title } from '@/lib/meta';
import { useSearchParams } from '@/lib/navigation';

export const meta = () => title('Reset password');

export default function ResetPage() {
  const sent = useSearchParams().get('sent');
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label="Lefa home"><Logo /></Link>
      {sent ? (
        <>
          <div style={{ width: 48, height: 48, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--color-feedback-success-bg)', color: 'var(--color-feedback-success)' }}><Mail size={22} /></div>
          <h1 className="lf-title" style={{ fontSize: 24 }}>Check your email</h1>
          <p className="lf-muted" style={{ fontSize: 14 }}>We sent a reset link to {sent}. It works for 30 minutes.</p>
          <LinkButton href="/login" size="lg" full icon={<ArrowLeft size={16} />}>Back to log in</LinkButton>
          <ResendReset email={sent} />
        </>
      ) : (
        <>
          <h1 className="lf-title" style={{ fontSize: 24 }}>Reset your password</h1>
          <p className="lf-muted" style={{ fontSize: 14 }}>We’ll email you a link to set a new one.</p>
          <ResetRequestForm />
        </>
      )}
    </div>
  );
}
