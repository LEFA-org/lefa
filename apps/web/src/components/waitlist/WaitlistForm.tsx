// OBT 알림 신청 폼 (P04, FR-05). /waitlist · 모달 · 랜딩이 같이 쓴다: 넓은 자리(720px 이상)에서는 두 칸.
// 신청 · 중복 모두 같은 '접수했어요'. 받지 않는 단계(OBT부터)면 가입 안내, 설정이 비었으면 '지금은 받지 않아요'
import { useEffect, useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Bell, CircleAlert, CircleCheck, Clock, RefreshCw, Send } from 'lucide-react';
import { Alert, Button, Checkbox, Field, Input, Radio, Skeleton } from 'ultima-ds';
import type { WAITLIST_CREATOR_TYPES, WAITLIST_ENTRIES } from '@lefa/db';
import type { load } from '@api/loaders/waitlist';
import { decode, type Envelope } from '@api/wire';
import { join } from '@/actions/waitlist';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { loadUrl, unwrap, type Loaded } from '@/lib/api';
import { firstUtm, sendEvent } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { WaitlistState } from './WaitlistState';
import './waitlist.css';

export type WaitlistEntry = (typeof WAITLIST_ENTRIES)[number];
export type WaitlistInfo = Loaded<typeof load>;
export type WaitlistView = 'loading' | 'form' | 'done' | 'closed' | 'paused';
type CreatorType = (typeof WAITLIST_CREATOR_TYPES)[number];
type Fail = 'unavailable' | 'rate_limited' | null;

// 서버(lib/waitlist)와 같은 모양 — type=email은 'name@host'도 받아서 따로 본다
export const EMAIL = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;
const TYPES: [CreatorType, string][] = [['digital', 'Digital builds'], ['physical', 'Physical builds'], ['both', 'Both'], ['viewer', 'Mostly looking']];

/** 신청을 받는지 · 안내에 보일 값. 화면이 서버에서 이미 읽었으면 그것을 쓴다 (랜딩 · 모달은 여기서 읽는다) */
function useInfo(given?: WaitlistInfo) {
  const [read, setRead] = useState<WaitlistInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (given) return;
    let live = true;
    setFailed(false);
    fetch(loadUrl('waitlist', new URL('/waitlist', location.origin), {}), { credentials: 'same-origin' })
      .then(async (r) => unwrap(decode<Envelope<WaitlistInfo>>(await r.text())))
      .then((v) => { if (live) setRead(v); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [given, round]);
  return { info: given ?? read, failed, retry: () => setRound((n) => n + 1) };
}

export function WaitlistForm({ entry, info: given, header, done, onViewChange }: {
  entry: WaitlistEntry;
  info?: WaitlistInfo;
  /** 폼 위에만 보이는 제목 (접수 · 닫힘 화면은 자기 제목이 있다) */
  header?: ReactNode;
  /** 접수 화면의 첫 단추 (돌아가기 · 홈) */
  done?: ReactNode;
  onViewChange?: (view: WaitlistView) => void;
}) {
  const t = useT();
  const id = useId();
  const { info, failed, retry } = useInfo(given);
  const [email, setEmail] = useState('');
  const [type, setType] = useState<CreatorType | ''>('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ email?: boolean; consent?: boolean }>({});
  const [fail, setFail] = useState<Fail>(null);
  const [result, setResult] = useState<'accepted' | { closed: string } | null>(null);
  const [pending, start] = useTransition();
  const root = useRef<HTMLDivElement>(null);
  const seen = useRef(false);

  const view: WaitlistView = result === 'accepted' ? 'done' : result ? 'closed' : !info ? 'loading' : info.open ? 'form' : info.phase === 'OBT' || info.phase === 'RELEASE' ? 'closed' : 'paused';
  useEffect(() => { onViewChange?.(view); }, [view, onViewChange]);

  // 신청 화면에 들어온 것: 폼이 실제로 보인 첫 번만 (랜딩처럼 아래에 펼쳐 둔 자리는 스크롤해서 닿았을 때)
  useEffect(() => {
    firstUtm();
    const el = root.current;
    if (view !== 'form' || seen.current || !el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting || seen.current) return;
      seen.current = true; io.disconnect();
      sendEvent({ kind: 'waitlist_open', detail: entry });
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [view, entry]);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || !info) return;
    const bad = { email: !EMAIL.test(email.trim()), consent: !consent };
    setErrors(bad); setFail(null);
    if (bad.email || bad.consent) {
      e.currentTarget.querySelector<HTMLInputElement>(bad.email ? 'input[type=email]' : 'input[type=checkbox]')?.focus();
      return;
    }
    start(async () => {
      try {
        const r = await join({ email, consent, consentVersion: info.consentVersion, creatorType: type || null, entry, utm: firstUtm() });
        if (r.code === 'accepted') setResult('accepted');
        else if (r.code === 'closed') setResult({ closed: r.serviceUrl });
        else if (r.code === 'invalid_email') setErrors({ email: true });
        else if (r.code === 'consent_required') setErrors({ consent: true });
        else setFail(r.code);
      } catch { setFail('unavailable'); }
    });
  };

  const manage = <Link href="/waitlist/cancel" className="lf-obt__textlink">{t('Already signed up? Manage sign-up')}</Link>;
  const service = typeof result === 'object' && result ? result.closed : info?.serviceUrl ?? '';

  return (
    <div className="lf-obt" ref={root}>
      {view === 'loading' && (failed
        ? <Alert tone="danger" title={t('We couldn’t load the sign-up form')} actions={<Button size="sm" onClick={retry}>{t('Try again')}</Button>} />
        : <div className="lf-obt__loading" aria-busy="true"><Skeleton height={44} /><Skeleton height={96} /><Skeleton height={44} /></div>)}

      {view === 'done' && (
        <WaitlistState icon={<CircleCheck />} tone="success" title={t('We got your sign-up')} text={t('We’ll email you when the Open Beta opens.')} note={t('Signing up doesn’t create an account or give closed beta access.')}>
          {done}
          <Link href="/waitlist/cancel" className="lf-obt__textlink">{t('Manage sign-up')}</Link>
        </WaitlistState>
      )}

      {view === 'closed' && (
        <WaitlistState icon={<Send />} tone="brand" title={t('The Open Beta is open')} text={t('Alert sign-ups have ended. You can create an account and start right now.')}>
          <LinkButton href={`${service}/signup`} variant="primary" size="lg" full trailing={<ArrowRight size={16} />}>{t('Sign up and start')}</LinkButton>
          <LinkButton href={`${service}/explore`} size="lg" full>{t('Look around first')}</LinkButton>
          <Link href="/waitlist/cancel" className="lf-obt__textlink">{t('Cancel an earlier sign-up')}</Link>
        </WaitlistState>
      )}

      {view === 'paused' && (
        <WaitlistState icon={<Clock />} title={t('Alert sign-ups aren’t open right now')} text={t('Please check back in a little while.')}>
          <Link href="/waitlist/cancel" className="lf-obt__textlink">{t('Manage sign-up')}</Link>
        </WaitlistState>
      )}

      {view === 'form' && info && (
        <>
          {header}
          <form className="lf-wlform" onSubmit={submit} noValidate>
            <div className="lf-wlform__grid">
              <div className="lf-wlform__col">
                <Field label={t('Email')} required error={errors.email ? t('Check the email address. For example: name@example.com') : undefined}>
                  <Input type="email" name="email" size="lg" autoComplete="email" inputMode="email" maxLength={254} placeholder="name@example.com" disabled={pending}
                    value={email} onChange={(e) => { setEmail(e.currentTarget.value); setErrors((x) => ({ ...x, email: false })); }} />
                </Field>
                <fieldset className="lf-wlform__types" disabled={pending}>
                  <legend>{t('How do you enjoy LEGO?')} <span>{t('Optional')}</span></legend>
                  <div>
                    {TYPES.map(([value, label]) => (
                      // 고른 것을 다시 누르면 풀린다 — 유형은 고르지 않아도 된다
                      <Radio key={value} name={`${id}-type`} value={value} label={t(label)} checked={type === value} onChange={() => setType(value)} onClick={() => { if (type === value) setType(''); }} />
                    ))}
                  </div>
                </fieldset>
              </div>
              <div className="lf-wlform__col">
                <PrivacyNotice info={info} />
                <div className="lf-wlform__consent">
                  <Checkbox label={t('(Required) I’m 14 or older and agree to get the Open Beta alert email.')} checked={consent} disabled={pending} aria-invalid={errors.consent || undefined} aria-describedby={`${id}-consent`}
                    onChange={(e) => { setConsent(e.currentTarget.checked); setErrors((x) => ({ ...x, consent: false })); }} />
                  <div id={`${id}-consent`}>
                    {errors.consent && <p className="lf-wlform__error" role="alert"><CircleAlert size={14} aria-hidden />{t('Agree first so we can send the alert.')}</p>}
                    <p>{t('You don’t have to agree, but then we can’t sign you up.')}</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="lf-wlform__actions">
              {fail === 'unavailable' && <Alert tone="danger" icon={<CircleAlert />} title={t('We couldn’t take your sign-up just now')}>{t('What you entered is still here. Try again in a moment.')}</Alert>}
              {fail === 'rate_limited' && <Alert tone="warning" title={t('Too many requests')}>{t('Try again in a moment. What you entered is still here.')}</Alert>}
              <Button type="submit" variant="primary" size="lg" fullWidth loading={pending} leadingIcon={fail === 'unavailable' ? <RefreshCw size={16} /> : <Bell size={16} />}>
                {pending ? t('Signing you up') : fail === 'unavailable' ? t('Try again') : t('Notify me')}
              </Button>
              {manage}
            </div>
          </form>
        </>
      )}
    </div>
  );
}

/** 수집 목적 · 항목 · 보관 기간 · 철회 방법 · 문의처 — 제출 전에 보인다 */
export function PrivacyNotice({ info }: { info: Pick<WaitlistInfo, 'retentionDays' | 'contact'> }) {
  const t = useT();
  const rows: [string, string][] = [
    [t('Used for'), t('Emailing you that the Open Beta is open')],
    [t('We collect'), t('Email, how you build (optional), how you got here')],
    [t('Kept for'), info.retentionDays ? t('{n} days', { n: info.retentionDays }) : 'TBD'],
    [t('To withdraw'), t('Cancel any time from Manage sign-up')],
    [t.ctx('Contact', 'waitlist'), info.contact || 'TBD'],
  ];
  return (
    <section className="lf-wlprivacy">
      <h2>{t('How we handle your data')}</h2>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}
