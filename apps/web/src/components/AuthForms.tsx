'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { Alert, Button, Checkbox, Field, Input } from 'ultima-ds';
import { login, requestReset, resetPassword, signup, type FormState } from '@/app/(auth)/actions';

const errorBox = (s: FormState) => s?.error ? <Alert tone="danger" title={s.error} /> : null;

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state)}
      <input type="hidden" name="next" value={next} />
      <Field label="Email"><Input name="email" type="email" autoComplete="email" defaultValue={state?.fields?.email} required size="lg" /></Field>
      <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required size="lg" /></Field>
      <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Link href="/reset" className="lf-caption lf-link">Forgot password?</Link></div>
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>Log in</Button>
      <p className="lf-caption" style={{ textAlign: 'center' }}>New to Lefa? <Link className="lf-link" href={`/signup?next=${encodeURIComponent(next)}`}>Sign up</Link></p>
    </form>
  );
}

export function SignupForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signup, undefined);
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state)}
      <input type="hidden" name="next" value={next} />
      <Field label="Name"><Input name="name" autoComplete="name" defaultValue={state?.fields?.name} required size="lg" /></Field>
      <Field label="Email"><Input name="email" type="email" autoComplete="email" defaultValue={state?.fields?.email} required size="lg" /></Field>
      <Field label="Password" helper="At least 8 characters, including a number"><Input name="password" type="password" autoComplete="new-password" required size="lg" /></Field>
      <Checkbox name="agree" label="I agree to the Terms and Privacy Policy" />
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>Create account</Button>
      <p className="lf-caption">You’ll pick your @handle when you first post.</p>
      <p className="lf-caption" style={{ textAlign: 'center' }}>Already have an account? <Link className="lf-link" href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
    </form>
  );
}

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(requestReset, undefined);
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state)}
      <Field label="Email"><Input name="email" type="email" autoComplete="email" required size="lg" /></Field>
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>Send reset link</Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, undefined);
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state)}
      <input type="hidden" name="token" value={token} />
      <Field label="New password" helper="At least 8 characters, including a number"><Input name="password" type="password" autoComplete="new-password" required size="lg" /></Field>
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>Set password</Button>
    </form>
  );
}
