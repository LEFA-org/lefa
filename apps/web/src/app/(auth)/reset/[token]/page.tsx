import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';

export const metadata: Metadata = { title: 'Set a new password' };

export default async function ResetTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="lf-auth__card">
      <Logo />
      <h1 className="lf-title" style={{ fontSize: 24 }}>Set a new password</h1>
      <ResetPasswordForm token={token} />
    </div>
  );
}
