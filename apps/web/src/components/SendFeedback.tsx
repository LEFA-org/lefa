import { FileImage, Info, RotateCw, Send, Upload, X } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { sendFeedback } from '@/actions/creator-feedback';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Checkbox, Chip, EmptyState, Field, NativeSelect, Tag, Textarea } from '@/ui';
import { FEEDBACK } from '@api/lib/founding-config';
import type { CreatorFeedbackKind } from '@lefa/db';

// Settings › Help › Send feedback (S2 · Figma FND11 · FND12 · FND13): Lefa에 보내는 의견 — Studio › Feedback(3D 핀)과 다른 곳.
// 답장을 약속하지 않는다. 상태는 Sent · Read 뿐. 하루 한도 · 스크린샷 크기는 founding-config, 서버가 다시 확인한다
const KINDS: [CreatorFeedbackKind, string, 'brand' | 'danger' | 'info' | 'neutral'][] = [['idea', 'Idea', 'brand'], ['broken', 'Something’s broken', 'danger'], ['missing', 'Missing', 'info'], ['other', 'Other', 'neutral']];
const MB = 1024 * 1024;
type Row = { id: string; kind: CreatorFeedbackKind; message: string; status: 'sent' | 'read'; sentAt: string };

export function FeedbackForm({ works, sentToday }: { works: { id: string; title: string }[]; sentToday: number }) {
  const t = useT(); const router = useRouter(); const [pending, start] = useTransition();
  const [kind, setKind] = useState<CreatorFeedbackKind | null>(null); const [message, setMessage] = useState(''); const [work, setWork] = useState('');
  const [shot, setShot] = useState<File | null>(null); const [mayEmail, setMayEmail] = useState(false);
  const [error, setError] = useState<{ error: string; code?: string; field?: string } | null>(null); const [sent, setSent] = useState(false); const [touched, setTouched] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const atLimit = sentToday >= FEEDBACK.perDay || error?.code === 'daily_limit';
  const short = message.trim().length < FEEDBACK.minChars;
  const big = !!shot && shot.size > FEEDBACK.screenshotMaxBytes;
  const send = () => start(async () => {
    const f = new FormData();
    f.set('kind', kind ?? ''); f.set('message', message); if (work) f.set('projectId', work); if (shot) f.set('screenshot', shot); f.set('mayEmail', String(mayEmail));
    try {
      const r = await sendFeedback(f);
      if (r && 'ok' in r) { setSent(true); setError(null); setKind(null); setMessage(''); setWork(''); setShot(null); setMayEmail(false); setTouched(false); router.refresh(); return; }
      setError(r ?? { error: 'Something went wrong.' }); setSent(false);
    } catch { setError({ error: 'offline', code: 'offline' }); setSent(false); } // 닿지 못했다 — 쓴 것은 그대로
  });
  const shortError = (touched && short && message.length > 0) || error?.code === 'too_short' ? t('Write at least {n} characters.', { n: FEEDBACK.minChars }) : undefined;
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      {sent && <Alert tone="success" title={t('Thanks — the Lefa team has it')} onClose={() => setSent(false)}>{t('You’ll see below when someone reads it. We email you only because you allowed it.')}</Alert>}
      {error?.code === 'offline' && <Alert tone="danger" title={t('Your feedback wasn’t sent')} actions={<Button variant="secondary" size="sm" leadingIcon={<RotateCw size={14} />} onClick={send}>{t('Try again')}</Button>}>{t('Lefa couldn’t be reached. What you wrote is kept — try again in a moment.')}</Alert>}
      {atLimit && <Alert tone="info" title={t('You’ve sent {n} today — thank you', { n: FEEDBACK.perDay })}>{t('You can send more tomorrow. For something urgent, use Contact Lefa.')}</Alert>}
      {error && !['offline', 'daily_limit', 'too_short', 'screenshot'].includes(error.code ?? '') && <Alert tone="danger" title={t(error.error)} />}
      <fieldset className="lf-fnd-fieldset">
        <legend className="ult-field__label">{t('What kind?')}</legend>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{KINDS.map(([k, l]) => <Chip key={k} selected={kind === k} onClick={() => setKind(k)}>{t.ctx(l, 'feedback kind')}</Chip>)}</div>
      </fieldset>
      <Field label={t('Message')} helper={t('{min} to {max} characters.', { min: FEEDBACK.minChars, max: FEEDBACK.maxChars.toLocaleString(t.locale) })} error={shortError}>
        <Textarea rows={4} maxLength={FEEDBACK.maxChars} value={message} placeholder={t('What would make Lefa better for you?')} onChange={(e) => setMessage(e.target.value)} onBlur={() => setTouched(true)} />
      </Field>
      <div className="lf-fb-two">
        <Field label={t('About a work')} optional>
          <NativeSelect value={work} onChange={(e) => setWork(e.target.value)}><option value="">{t('None')}</option>{works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</NativeSelect>
        </Field>
        <div className="lf-stack" style={{ gap: 6 }}>
          <span className="ult-field__label" id="fb-shot">{t('Screenshot')}<span className="ult-field__optional">{t('(optional)')}</span></span>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden aria-labelledby="fb-shot" onChange={(e) => { setShot(e.target.files?.[0] ?? null); if (error?.code === 'screenshot') setError(null); e.target.value = ''; }} />
          {shot ? (
            <div className="lf-fb-file" data-bad={big || error?.code === 'screenshot' || undefined}>
              <FileImage size={18} aria-hidden />
              <span className="lf-grow lf-stack" style={{ gap: 2, minWidth: 0 }}><span className="lf-clamp1">{shot.name}</span>
                {big || error?.code === 'screenshot'
                  ? <span className="lf-fnd-error" role="alert">{big ? t('Over {n} MB — pick a smaller image', { n: Math.round(FEEDBACK.screenshotMaxBytes / MB) }) : t(error!.error)}</span>
                  : <span className="lf-caption">{shot.size >= MB ? `${(shot.size / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(shot.size / 1024))} KB`}</span>}</span>
              <Button variant="ghost" size="sm" aria-label={t('Remove screenshot')} onClick={() => setShot(null)}><X size={14} aria-hidden /></Button>
            </div>
          ) : <div><Button variant="secondary" size="sm" leadingIcon={<Upload size={14} />} aria-describedby="fb-shot" onClick={() => file.current?.click()}>{t('Add a screenshot')}</Button></div>}
        </div>
      </div>
      <Checkbox label={t('Lefa may email me about this')} checked={mayEmail} onChange={(e) => setMayEmail(e.target.checked)} />
      <div className="lf-fnd-foot">
        <p className="lf-caption">{t('Problem with your account or hidden content? Use Contact Lefa — that always gets an answer.')}</p>
        <Button variant="primary" leadingIcon={pending ? undefined : <Send size={14} />} loading={pending} disabled={!kind || short || big || atLimit} onClick={send}>{pending ? t('Sending…') : t('Send feedback')}</Button>
      </div>
    </div>
  );
}

export function FeedbackList({ rows }: { rows: Row[] }) {
  const t = useT();
  if (!rows.length) return <EmptyState icon={<Send size={20} />} title={t('Nothing sent yet')} description={t('Feedback you send shows up here with whether it’s been read.')} />;
  return (
    <div className="lf-fnd-scroll">
      <table className="lf-table lf-fb-table">
        <thead><tr><th>{t('Feedback')}</th><th>{t('Kind')}</th><th className="lf-num">{t('Sent')}</th><th>{t('State')}</th></tr></thead>
        <tbody>{rows.map((r) => { const k = KINDS.find(([x]) => x === r.kind)!; return (
          <tr key={r.id}><td className="lf-fb-msg">{r.message}</td><td><Tag color={k[2]}>{t.ctx(k[1], 'feedback kind')}</Tag></td><td className="lf-num lf-nowrap">{t.ago(r.sentAt)}</td><td>{r.status === 'read' ? <Tag color="success" dot>{t.ctx('Read', 'feedback')}</Tag> : <Tag color="neutral" dot>{t.ctx('Sent', 'feedback')}</Tag>}</td></tr>
        ); })}</tbody>
      </table>
    </div>
  );
}

/** "This goes to the Lefa team" 안내 (FND11 맨 위) */
export function FeedbackNote() {
  const t = useT();
  return (
    <div className="lf-panel lf-fb-note"><Info size={18} aria-hidden /><span className="lf-stack" style={{ gap: 2 }}><b>{t('This goes to the Lefa team')}</b><span className="lf-caption">{t('Comments visitors pin on your 3D models are in Studio › Feedback — that’s a different place.')}</span></span></div>
  );
}
