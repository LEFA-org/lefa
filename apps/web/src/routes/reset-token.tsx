import { useParams } from 'react-router';
import { ResetPasswordForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';
import { title } from '@/lib/meta';

export const meta = () => title('Set a new password');

export default function ResetTokenPage() {
  const { token } = useParams() as { token: string };
  return (
    <div className="lf-auth__card">
      <Logo />
      <h1 className="lf-title" style={{ fontSize: 24 }}>Set a new password</h1>
      <ResetPasswordForm token={token} />
    </div>
  );
}
