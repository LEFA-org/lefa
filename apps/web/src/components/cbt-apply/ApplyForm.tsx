// CBT 참여 신청 폼 (승인 시안 11 · 12a): 메일 · 유형(선택) · 한 줄 메모(선택) · 개인정보 안내 · 동의 한 칸(만 14세 확인 포함).
// 신청 · 이미 신청한 메일 모두 같은 '접수했어요'. 받지 않는 단계(OBT부터)면 가입 안내, 설정이 비었으면 '지금은 받지 않아요'
import { useId, useState, useTransition, type FormEvent } from 'react';
import { ArrowRight, CircleAlert, CircleCheck, Clock, RefreshCw, Send } from 'lucide-react';
import { Alert, Button, Checkbox, Field, Input, Radio, Tag, Textarea } from 'ultima-ds';
import type { WAITLIST_CREATOR_TYPES, WAITLIST_ENTRIES } from '@lefa/db';
import type { load } from '@api/loaders/cbt-apply';
import { apply } from '@/actions/cbt-apply';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { WaitlistState } from '@/components/waitlist/WaitlistState';
import { EMAIL } from '@/components/waitlist/WaitlistForm';
import type { Loaded } from '@/lib/api';
import { firstUtm } from '@/lib/events';
import { useT } from '@/lib/i18n';
import './cbt-apply.css';

export type ApplyEntry = (typeof WAITLIST_ENTRIES)[number];
export type ApplyInfo = Loaded<typeof load>;
type CreatorType = (typeof WAITLIST_CREATOR_TYPES)[number];
type Fail = 'unavailable' | 'rate_limited' | 'full' | 'note_too_long' | null;

export const APPLY_MANAGE_PATH = '/apply/status';
const TYPES: [CreatorType, string][] = [['digital', 'Digital builds'], ['physical', 'Physical builds'], ['both', 'Both'], ['viewer', 'Mostly looking']];

export function ApplyForm({ entry, info }: { entry: ApplyEntry; info: ApplyInfo }) {
  const t = useT();
  const id = useId();
  const [email, setEmail] = useState('');
  const [type, setType] = useState<CreatorType | ''>('');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(''); // 벌집: 사람 눈에는 보이지 않는 칸
  const [errors, setErrors] = useState<{ email?: boolean; consent?: boolean; note?: boolean }>({});
  const [fail, setFail] = useState<Fail>(null);
  const [result, setResult] = useState<'accepted' | { closed: string } | null>(null);
  const [pending, start] = useTransition();
  const service = typeof result === 'object' && result ? result.closed : info.serviceUrl;
  const manage = <Link href={APPLY_MANAGE_PATH} className="lf-obt__textlink">{t('Manage application')}</Link>;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const bad = { email: !EMAIL.test(email.trim()), consent: !consent, note: note.trim().length > info.noteMax };
    setErrors(bad); setFail(null);
    if (bad.email || bad.note || bad.consent) {
      const sel = bad.email ? 'input[type=email]' : bad.note ? 'textarea' : 'input[type=checkbox]';
      e.currentTarget.querySelector<HTMLElement>(sel)?.focus();
      return;
    }
    start(async () => {
      try {
        const r = await apply({ email, consent: true, age14: true, consentVersion: info.consentVersion, creatorType: type || null, note: note.trim() || null, entry, utm: firstUtm(), website });
        if (r.code === 'accepted') setResult('accepted');
        else if (r.code === 'closed') setResult({ closed: r.serviceUrl });
        else if (r.code === 'invalid_email') setErrors({ email: true });
        else if (r.code === 'consent_required') setErrors({ consent: true });
        else if (r.code === 'note_too_long') setErrors({ note: true });
        else setFail(r.code);
      } catch { setFail('unavailable'); }
    });
  };

  if (result === 'accepted') return (
    <div className="lf-obt lf-obt--apply">
      <WaitlistState icon={<CircleCheck />} tone="success" title={t('We got your application')} text={t('We’ll email you once we’ve looked at it. It can take a few days.')}
        note={t('Applying doesn’t create an account. If you’ve applied with this email before, we’ll email you its status instead.')}>
        <LinkButton href="/" variant="primary" size="lg" full>{t('Go to the Lefa home')}</LinkButton>
        {manage}
      </WaitlistState>
    </div>
  );

  if ((result && typeof result === 'object') || info.phase === 'OBT' || info.phase === 'RELEASE') return (
    <div className="lf-obt lf-obt--apply">
      <WaitlistState icon={<Send />} tone="brand" title={t('The Open Beta is open')} text={t('You don’t need to apply anymore. You can create an account and start right now.')}>
        <LinkButton href={`${service}/signup`} variant="primary" size="lg" full trailing={<ArrowRight size={16} />}>{t('Sign up and start')}</LinkButton>
        <LinkButton href={`${service}/explore`} size="lg" full>{t('Look around first')}</LinkButton>
      </WaitlistState>
    </div>
  );

  if (!info.open) return (
    <div className="lf-obt lf-obt--apply">
      <WaitlistState icon={<Clock />} title={t('Applications aren’t open right now')} text={t('Please check back in a little while.')}>
        {manage}
      </WaitlistState>
    </div>
  );

  return (
    <div className="lf-obt lf-obt--apply">
      <div className="lf-wlhead">
        <Tag color="brand" dot>{t('Closed beta in progress')}</Tag>
        <h1>{t('Apply for the closed beta')}</h1>
        <p>{t('Tell us a little about yourself. We approve testers in small groups and email you either way.')}</p>
      </div>
      <form className="lf-wlform" onSubmit={submit} noValidate>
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
        <Field label={<>{t('What would you like to try first?')} <span className="lf-apply__opt">{t('Optional')}</span></>}
          helper={errors.note ? undefined : t('{n} characters at most. Don’t include personal details.', { n: info.noteMax })}
          error={errors.note ? t('Keep it to {n} characters or fewer.', { n: info.noteMax }) : undefined}>
          <Textarea name="note" rows={3} disabled={pending} placeholder={t('For example: post my red car as a 3D model')}
            value={note} onChange={(e) => { setNote(e.currentTarget.value); setErrors((x) => ({ ...x, note: false })); }} />
        </Field>
        <div className="lf-apply__trap" aria-hidden>
          <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.currentTarget.value)} /></label>
        </div>
        <ApplyPrivacy info={info} />
        <div className="lf-wlform__consent">
          <Checkbox label={t('(Required) I’m 14 or older and agree to share this information so Lefa can review my application.')} checked={consent} disabled={pending} aria-invalid={errors.consent || undefined} aria-describedby={`${id}-consent`}
            onChange={(e) => { setConsent(e.currentTarget.checked); setErrors((x) => ({ ...x, consent: false })); }} />
          <div id={`${id}-consent`}>
            {errors.consent && <p className="lf-wlform__error" role="alert"><CircleAlert size={14} aria-hidden />{t('Agree first so we can take your application.')}</p>}
            <p>{t('You don’t have to agree, but then we can’t take your application.')}</p>
          </div>
        </div>
        <div className="lf-wlform__actions">
          {fail === 'unavailable' && <Alert tone="danger" icon={<CircleAlert />} title={t('We couldn’t take your application just now')}>{t('What you entered is still here. Try again in a moment.')}</Alert>}
          {fail === 'rate_limited' && <Alert tone="warning" title={t('Too many requests')}>{t('Try again in a moment. What you entered is still here.')}</Alert>}
          {fail === 'full' && <Alert tone="warning" title={t('We have a lot of applications right now')}>{t('We can’t take more for the moment. Please try again in a few days.')}</Alert>}
          <Button type="submit" variant="primary" size="lg" fullWidth loading={pending} leadingIcon={fail === 'unavailable' ? <RefreshCw size={16} /> : <Send size={16} />}>
            {pending ? t('Sending') : fail === 'unavailable' ? t('Try again') : t.ctx('Send application', 'cbt-apply')}
          </Button>
          <Link href={APPLY_MANAGE_PATH} className="lf-obt__textlink">{t('Already applied? Check your application')}</Link>
        </div>
      </form>
    </div>
  );
}

/** 수집 목적 · 항목 · 보관 기간 · 철회 방법 · 문의처 — 제출 전에 보인다. 보관 기간 · 문의처는 서버 설정값 */
export function ApplyPrivacy({ info }: { info: Pick<ApplyInfo, 'retentionDays' | 'contact'> }) {
  const t = useT();
  const rows: [string, string][] = [
    [t('Used for'), t('Reviewing your application and emailing you the result')],
    [t('We collect'), t('Email, how you build, your note (optional), how you got here')],
    [t('Kept for'), info.retentionDays ? t('{n} days', { n: info.retentionDays }) : 'TBD'],
    [t('To withdraw'), t('Any time from Manage application')],
    [t.ctx('Contact', 'waitlist'), info.contact || 'TBD'],
  ];
  return (
    <section className="lf-wlprivacy">
      <h2>{t('How we handle your data')}</h2>
      <dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}
