import { Navigate, useSearchParams } from 'react-router-dom';
import { Panel } from '@lefa/ui';
import { AuthForm } from '@/components/AuthForm';
import { Loading } from '@/components/Loading';
import { useSession, useTitle } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';

export function Login() {
  useTitle('로그인');
  const next = safeNext(useSearchParams()[0].get('next') ?? undefined);
  const { me, ready } = useSession();
  if (!ready) return <Loading />;
  if (me) return <Navigate to={next} replace />;
  return (
    <div className="auth-box">
      <Panel>
        <h1>로그인</h1>
        <AuthForm mode="login" next={next} />
      </Panel>
    </div>
  );
}
