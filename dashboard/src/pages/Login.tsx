import { Alert, Button, Field, Input, Panel } from '@lefa/ui';
import { type FormEvent, useState } from 'react';
import { errorText } from '../api';
import { useAuth } from '../auth';

export function LoginPage() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="lefa-container">
      <div className="ops-login">
        <Panel>
          <form className="lefa-stack" onSubmit={onSubmit}>
            <h1>LEFA Ops 로그인</h1>
            <p className="lefa-muted">운영자·검토자 계정으로 로그인하세요.</p>
            {error && <Alert tone="danger">{error}</Alert>}
            <Field label="이메일">{(id) => <Input id={id} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
            <Field label="비밀번호">{(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
            <Button type="submit" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</Button>
          </form>
        </Panel>
      </div>
    </main>
  );
}
