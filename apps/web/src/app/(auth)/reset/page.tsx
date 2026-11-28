import { ArrowLeft, Mail } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetRequestForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';
import { LinkButton } from '@/components/LinkButton';

export const metadata: Metadata = { title: 'Reset password' };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  return (
    <div className="lf-auth__card">
      <Link href="/explore" aria-label="Lefa home"><Logo /></Link>
      {sent ? (
        <>
          <div style={{ width: 48, height: 48, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--color-feedback-success-bg)', color: 'var(--color-feedback-success)' }}><Mail size={22} /></div>
          <h1 className="lf-title" style={{ fontSize: 24 }}>Check your email</h1>
          <p className="lf-muted" style={{ fontSize: 14 }}>If {sent} has an account, we sent a reset link. It works for 30 minutes.</p>
          <LinkButton href="/login" size="lg" full icon={<ArrowLeft size={16} />}>Back to log in</LinkButton>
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
