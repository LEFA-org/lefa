import Link from '@/components/Link';
import { useActionState, useEffect, useState, useTransition, type KeyboardEvent } from 'react';
import { Alert, Button, Checkbox, Field, Input, useToast } from 'ultima-ds';
import { appealSuspension, login, requestReset, resetPassword, signup, type FormState } from '@/actions/auth';
import { AppealDialog } from '@/components/Moderation';
import { useT } from '@/lib/i18n';

const errorBox = (s: FormState, t: (s: string) => string) => s?.error ? <Alert tone="danger" title={t(s.error)} /> : null;

/** 정지된 계정 (Figma MOD06): 로그인 대신 사유 · 기간과 이의 제기 */
function Suspended({ s, email, password }: { s: NonNullable<NonNullable<FormState>['suspended']>; email: string; password: string }) {
  const [open, setOpen] = useState(false); const [sent, setSent] = useState(false); const t = useT();
  const until = new Date(s.until);
  const forever = until.getFullYear() - new Date().getFullYear() > 50;
  return (
    <div className="lf-stack" style={{ gap: 12 }} role="alert">
      <h2 className="lf-h2">{forever ? t('Your account is suspended') : t('Your account is suspended until {date}', { date: t.locale === 'en' ? until.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : t.date(until, { day: 'numeric', month: 'short', year: 'numeric' }) })}</h2>
      <p className="lf-caption">{s.message ? t('Reason: {reason}. “{message}”', { reason: s.reason, message: s.message }) : t('Reason: {reason}.', { reason: s.reason })}</p>
      <p className="lf-caption">{t('While suspended you can’t log in, and your works and posts aren’t shown to others. Nothing is deleted.')}</p>
      {sent ? <Alert tone="success" title={t('Appeal sent — a different person will look at it.')} /> : <div><Button variant="primary" onClick={() => setOpen(true)}>{t('Appeal')}</Button></div>}
      <AppealDialog open={open} onOpenChange={setOpen} reason={s.reason} kind="account"
        send={async (body) => { const r = await appealSuspension(email, password, body); if (r.ok) setSent(true); return r; }} />
    </div>
  );
}

/** 메일 칸의 Enter: 비밀번호가 비어 있으면 보내지 않고 비밀번호 칸으로 간다 (자동 채움으로 차 있으면 그대로 로그인) */
function toPassword(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
  const password = e.currentTarget.form?.elements.namedItem('password') as HTMLInputElement | null;
  if (password && !password.value) { e.preventDefault(); password.focus(); }
}

/** invite: CBT · 닫힘의 로그인(AC01) — Google이 먼저, 가입 대신 "초대받았는데 계정이 없어요" */
export function LoginForm({ next, email, invite }: { next: string; email?: string; invite?: boolean }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [pw, setPw] = useState(''); const t = useT();
  if (state?.suspended) return <Suspended s={state.suspended} email={state.fields?.email ?? ''} password={pw} />;
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state, t)}
      <input type="hidden" name="next" value={next} />
      {invite && <><GoogleButton next={next} /><Or /></>}
      <Field label={t('Email')}><Input name="email" type="email" autoComplete="email" defaultValue={state?.fields?.email ?? email} placeholder={invite ? 'name@example.com' : undefined} required size="lg" enterKeyHint="next" onKeyDown={toPassword} /></Field>
      <Field label={t('Password')}><Input name="password" type="password" autoComplete="current-password" placeholder={invite ? t('Enter your password') : undefined} required size="lg" onChange={(e) => setPw(e.target.value)} /></Field>
      {!invite && <div className="lf-row" style={{ justifyContent: 'flex-end' }}><Link href="/reset" className="lf-caption lf-link">{t('Forgot password?')}</Link></div>}
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>{t('Log in')}</Button>
      {invite ? (
        <>
          <div className="lf-gatelogin__links">
            <Link href="/reset">{t('Forgot password?')}</Link>
            <Link href={`/signup?next=${encodeURIComponent(next)}`}>{t('Invited but no account yet')}</Link>
          </div>
          <GoogleNote />
        </>
      ) : (
        <>
          <OrGoogle next={next} />
          <GoogleNote />
          <p className="lf-caption" style={{ textAlign: 'center' }}>{t('New to Lefa?')} <Link className="lf-link" href={`/signup?next=${encodeURIComponent(next)}`}>{t('Sign up')}</Link></p>
        </>
      )}
    </form>
  );
}

/** utm: 가입 화면 주소의 utm_* (랜딩에서 넘어온 것) — 가입 이벤트의 유입처로 같이 보낸다 */
export function SignupForm({ next, utm = {} }: { next: string; utm?: Record<string, string> }) {
  const [state, action, pending] = useActionState(signup, undefined); const t = useT();
  const mail = state?.fields?.email ? `email=${encodeURIComponent(state.fields.email)}` : '';
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state, t)}
      {state?.signin && (
        <div className="lf-row" style={{ gap: 16 }}>
          <Link className="lf-link" href={`/login?next=${encodeURIComponent(next)}${mail && `&${mail}`}`}>{t('Log in')}</Link>
          <Link className="lf-link" href={`/reset${mail && `?${mail}`}`}>{t('Forgot password?')}</Link>
        </div>
      )}
      <input type="hidden" name="next" value={next} />
      {Object.entries(utm).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Field label={t('Name')}><Input name="name" autoComplete="name" defaultValue={state?.fields?.name} required size="lg" /></Field>
      <Field label={t('Email')}><Input name="email" type="email" autoComplete="email" defaultValue={state?.fields?.email} required size="lg" /></Field>
      <Field label={t('Password')} helper={t('At least 8 characters, including a number')}><Input name="password" type="password" autoComplete="new-password" required size="lg" /></Field>
      <Checkbox name="age" label={t('I’m 14 or older')} />
      <Checkbox name="agree" label={t('I agree to the Terms and Privacy Policy')} />
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>{t('Create account')}</Button>
      <OrGoogle next={next} />
      <GoogleNote />
      <p className="lf-caption" style={{ textAlign: 'center' }}>{t('Already have an account?')} <Link className="lf-link" href={`/login?next=${encodeURIComponent(next)}`}>{t('Log in')}</Link></p>
    </form>
  );
}

export function ResetRequestForm({ email }: { email?: string }) {
  const [state, action, pending] = useActionState(requestReset, undefined); const t = useT();
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state, t)}
      <Field label={t('Email')}><Input name="email" type="email" autoComplete="email" defaultValue={email} required size="lg" /></Field>
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>{t('Send reset link')}</Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, undefined); const t = useT();
  return (
    <form action={action} className="lf-stack" noValidate>
      {errorBox(state, t)}
      <input type="hidden" name="token" value={token} />
      <Field label={t('New password')} helper={t('At least 8 characters, including a number')}><Input name="password" type="password" autoComplete="new-password" required size="lg" /></Field>
      <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>{t('Set password')}</Button>
    </form>
  );
}

/** Google 버튼 아래의 약관 동의 안내 — 로그인 버튼도 새 계정을 만들 수 있어 가입 · 로그인 화면에 같이 보인다.
 * 문장 안의 링크 두 개는 번역문의 {terms} · {privacy} 자리에 끼운다 */
function GoogleNote() {
  const t = useT();
  const parts = t('By continuing with Google, you confirm you’re 14 or older and agree to the {terms} and {privacy}. You’ll pick your @handle right after.').split(/(\{terms\}|\{privacy\})/);
  return <p className="lf-caption">{parts.map((part, i) =>
    part === '{terms}' ? <Link key={i} className="lf-link" href="/terms">{t('Terms')}</Link> : part === '{privacy}' ? <Link key={i} className="lf-link" href="/privacy">{t('Privacy Policy')}</Link> : part)}</p>;
}

/** “or” + Continue with Google. API로 가는 주소라 문서 전체 이동(<a>) — 설정이 없으면 API가 로그인 화면으로 돌려보내며 알린다 */
export function OrGoogle({ next }: { next: string }) {
  return <><Or /><GoogleButton next={next} /></>;
}
function Or() {
  const t = useT();
  return <div className="lf-or" role="separator"><span>{t('or')}</span></div>;
}
function GoogleButton({ next }: { next: string }) {
  const t = useT();
  return (
    <a className="ult-button" data-variant="secondary" data-size="lg" data-full href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
      <span className="ult-button__icon" aria-hidden><GoogleMark /></span><span className="ult-button__label">{t('Continue with Google')}</span>
    </a>
  );
}

const GoogleMark = () => (
  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
);

/** 재설정 메일 다시 보내기 — 60초 뒤에 */
export function ResendReset({ email }: { email: string }) {
  const [left, setLeft] = useState(60);
  const [pending, start] = useTransition(); const { toast } = useToast(); const t = useT();
  useEffect(() => { if (left <= 0) return; const id = setTimeout(() => setLeft((x) => x - 1), 1000); return () => clearTimeout(id); }, [left]);
  const resend = () => start(async () => {
    const f = new FormData(); f.set('email', email);
    await requestReset(undefined, f);
    toast({ title: t('We sent another link'), tone: 'success' }); setLeft(60);
  });
  return (
    <p className="lf-caption" aria-live="polite">{t('Didn’t get it?')} {left > 0
      ? <>{t('Resend in {time}', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` })}</>
      : <button type="button" className="lf-link lf-linkbtn" disabled={pending} onClick={resend}>{t('Resend')}</button>}
    </p>
  );
}
