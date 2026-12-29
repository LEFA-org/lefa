// 피드백 작성 창 (어느 화면에서나). 화면 위에 띄우는 대화상자라 작업 중인 화면은 그대로 있다.
// 쓰던 내용은 창을 닫거나 다른 화면으로 가도 남고, 보내기에 실패해도 지우지 않는다. 같은 내용은 clientKey로 한 번만 들어간다
import { CheckCircle2, ExternalLink, HelpCircle, Link2, MessageSquarePlus, Plus, RotateCw, Send, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Alert, Button, Checkbox, Chip, Dialog, Field, IconButton, Input, NativeSelect, Textarea } from 'ultima-ds';
import { sendUserFeedback } from '@/actions/user-feedback';
import Link from '@/components/Link';
import { clearLog, diagnostics, noteError } from '@/lib/feedback-log';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { categoryForPath, cleanLink, FEEDBACK_CATEGORIES, FEEDBACK_LIMITS as L, FEEDBACK_TYPES, stageOf, type FeedbackCategory, type FeedbackType } from '@api/lib/user-feedback-config';
import { FilePicker } from './Files';
import '@/styles/feedback.css';

declare const __APP_VERSION__: string | undefined;
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
const PROJECT_PAGE = /^\/(studio\/media\/projects|studio\/projects|projects)\/[0-9a-f-]{36}(\/|$)/i;

export type OpenFeedback = (preset?: { type?: FeedbackType }) => void;
const Ctx = createContext<OpenFeedback>(() => {});
export const useFeedback = () => useContext(Ctx);

type Draft = { type: FeedbackType | null; category: FeedbackCategory | null; title: string; description: string; links: string[]; files: File[]; diag: boolean; project: boolean; clientKey: string };
/** 화면의 단계 표시가 몇 번째인지 (글자는 읽지 않는다) */
function stepOnScreen() {
  const el = [...document.querySelectorAll('[aria-current="step"]')].find((x) => x.getClientRects().length);
  const item = el?.closest('li'); const all = item?.parentElement ? [...item.parentElement.children].filter((x) => x.tagName === 'LI') : [];
  return item && all.length ? { n: all.indexOf(item) + 1, of: all.length } : undefined;
}
const empty = (): Draft => ({ type: null, category: null, title: '', description: '', links: [''], files: [], diag: false, project: false, clientKey: '' });

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const t = useT(); const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(empty);
  const [error, setError] = useState<{ error: string; field?: string; offline?: boolean } | null>(null);
  const [sent, setSent] = useState<{ id: string; receipt: string } | null>(null);
  const [pending, start] = useTransition();
  // 고친 내용은 새 것이다 — 키를 새로 준다. 그대로 다시 보내면 같은 키라 한 번만 들어간다
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p, clientKey: crypto.randomUUID() }));
  // 같은 탭에서 다른 계정으로 바뀌면 앞 사람이 쓰던 것과 오류 기록을 버린다 (로그인이 잠깐 풀린 것만으로는 지우지 않는다)
  const { viewer } = useRoot(); const owner = useRef(viewer?.id);
  useEffect(() => {
    if (!viewer?.id || viewer.id === owner.current) return;
    if (owner.current) { setDraft(empty()); setSent(null); setError(null); setOpen(false); clearLog(); }
    owner.current = viewer.id;
  }, [viewer?.id]);
  const show = useCallback<OpenFeedback>((preset) => {
    setSent(null); setError(null);
    setDraft((d) => ({ ...d, type: preset?.type ?? d.type, clientKey: (!preset?.type || preset.type === d.type) && d.clientKey ? d.clientKey : crypto.randomUUID() }));
    setOpen(true);
  }, []);

  const category = draft.category ?? categoryForPath(pathname);
  const badLink = draft.links.some((l) => l.trim() && !cleanLink(l));
  const ready = !!draft.description.trim() && !badLink;

  const send = () => start(async () => {
    const f = new FormData();
    f.set('type', draft.type ?? ''); f.set('category', category); f.set('title', draft.title); f.set('description', draft.description);
    for (const l of draft.links) if (l.trim()) f.append('link', l.trim());
    for (const file of draft.files) f.append('file', file);
    f.set('clientKey', draft.clientKey); f.set('page', pathname); f.set('version', VERSION); f.set('member', 'true');
    const stage = stageOf(window.location.search, stepOnScreen()); if (stage) f.set('stage', stage);
    if (draft.diag) f.set('diagnostics', JSON.stringify(diagnostics()));
    if (draft.project && PROJECT_PAGE.test(pathname)) f.set('shareProject', 'true');
    try {
      const r = await sendUserFeedback(f);
      if (r && 'ok' in r) { setSent({ id: r.id, receipt: r.receipt }); setDraft(empty()); setError(null); return; }
      setError(r ?? { error: 'Something went wrong.' });
    } catch (e) { noteError(`feedback send failed: ${(e as Error).message}`); setError({ error: '', offline: true }); }
  });

  const help = FEEDBACK_TYPES.find(([k]) => k === draft.type)?.[2] ?? 'What happened, or what would you like?';
  const close = () => { if (!pending) setOpen(false); };

  return (
    <Ctx.Provider value={show}>
      {children}
      {viewer && (
        <button type="button" className="lf-fbk-fab" aria-label={t('Send feedback')} title={t('Send feedback')} aria-haspopup="dialog" onClick={() => show()} data-testid="feedback-open">
          <HelpCircle size={22} aria-hidden />
        </button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }} dismissible={false} className="lf-fbk-dialog" title={sent ? t('Thanks for your feedback') : t('Send feedback')} closeLabel={t('Close')}
        description={sent ? undefined : t('Help us make LEFA better.')}
        footer={sent
          ? <><Button variant="ghost" onClick={() => { setSent(null); set({}); }}>{t('Send another')}</Button><Button variant="primary" onClick={close}>{t('Back to what I was doing')}</Button></>
          : <><Button variant="ghost" onClick={close} disabled={pending}>{t('Close')}</Button><Button variant="primary" leadingIcon={pending ? undefined : <Send size={14} />} loading={pending} disabled={!ready} onClick={send} data-testid="feedback-submit">{pending ? t('Sending…') : t('Submit feedback')}</Button></>}>
        {/* 편집기의 단축키(Delete · Space …)가 이 창의 입력을 가로채지 않게. Esc는 창을 닫는 데 쓴다 */}
        <div className="lf-stack lf-fbk" onKeyDown={(e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); }}>
          {sent ? (
            <div className="lf-fbk-done" role="status">
              <CheckCircle2 size={32} aria-hidden />
              <p>{t('We’ve received it. You’ll get a notification when its status changes or we reply.')}</p>
              <p data-testid="feedback-receipt">{t('Receipt number: {n}', { n: sent.receipt })}</p>
              <Link href={`/feedback/${sent.id}`} target="_blank" className="lf-link">{t('Open it in My Feedback')} <ExternalLink size={12} aria-hidden /></Link>
            </div>
          ) : (
            <>
              {error && (error.offline
                ? <Alert tone="danger" title={t('Your feedback wasn’t sent')} actions={<Button variant="secondary" size="sm" leadingIcon={<RotateCw size={14} />} loading={pending} onClick={send}>{t('Try again')}</Button>}>{t('Lefa couldn’t be reached. What you wrote is kept — try again in a moment.')}</Alert>
                : <Alert tone="danger" title={t(error.error)} />)}
              <fieldset className="lf-fbk-fieldset">
                <legend className="ult-field__label">{t('Feedback type')}<span className="ult-field__optional">{t('(optional)')}</span></legend>
                <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{FEEDBACK_TYPES.map(([k, label]) => <Chip key={k} selected={draft.type === k} onClick={() => set({ type: draft.type === k ? null : k })}>{t(label)}</Chip>)}</div>
              </fieldset>
              <Field label={t('Related feature')}>
                <NativeSelect value={category} onChange={(e) => set({ category: e.target.value as FeedbackCategory })}>{FEEDBACK_CATEGORIES.map(([k, label]) => <option key={k} value={k}>{t(label)}</option>)}</NativeSelect>
              </Field>
              <Field label={t('Title')} optional><Input value={draft.title} maxLength={L.titleMax} placeholder={t('Summarize your feedback')} onChange={(e) => set({ title: e.target.value })} /></Field>
              <Field label={t('Description')}><Textarea rows={4} value={draft.description} maxLength={L.descriptionMax} placeholder={t(help)} onChange={(e) => set({ description: e.target.value })} /></Field>
              <div className="lf-stack" style={{ gap: 8 }} role="group" aria-labelledby="lf-fbk-links">
                <span className="ult-field__label" id="lf-fbk-links">{t('Reference links')}<span className="ult-field__optional">{t('(optional)')}</span></span>
                {draft.links.map((l, i) => (
                  <div key={i} className="lf-row" style={{ gap: 8 }}>
                    <div className="lf-grow"><Input type="url" inputMode="url" leadingIcon={<Link2 size={14} />} value={l} maxLength={L.linkMax} placeholder="https://" aria-label={t('Reference link {n}', { n: i + 1 })} onChange={(e) => set({ links: draft.links.map((x, n) => (n === i ? e.target.value : x)) })} /></div>
                    {draft.links.length > 1 && <IconButton variant="ghost" icon={<X size={14} />} aria-label={t('Remove link {n}', { n: i + 1 })} onClick={() => set({ links: draft.links.filter((_, n) => n !== i) })} />}
                  </div>
                ))}
                {badLink && <p className="lf-fbk-error" role="alert">{t('Links must start with http:// or https://.')}</p>}
                {draft.links.length < L.linksMax && draft.links[draft.links.length - 1]!.trim() && <div><Button variant="ghost" size="sm" leadingIcon={<Plus size={14} />} onClick={() => set({ links: [...draft.links, ''] })}>{t('Add another link')}</Button></div>}
              </div>
              <FilePicker files={draft.files} onChange={(files) => set({ files })} label={t('Attach screenshots or videos')} disabled={pending} />
              <div className="lf-stack" style={{ gap: 8 }}>
                <Checkbox label={t('Include diagnostic information')} checked={draft.diag} onChange={(e) => set({ diag: e.target.checked })} />
                <p className="lf-caption lf-fbk-hint">{t('Browser, operating system, screen size and recent error messages.')}</p>
                {PROJECT_PAGE.test(pathname) && <>
                  <Checkbox label={t('Share current project information')} checked={draft.project} onChange={(e) => set({ project: e.target.checked })} />
                  <p className="lf-caption lf-fbk-hint">{t('The project ID and its basic settings. Your model, photos and videos are not attached.')}</p>
                </>}
              </div>
            </>
          )}
        </div>
      </Dialog>
    </Ctx.Provider>
  );
}

/** 여는 단추. 로그인한 사람에게만 보인다 */
export function FeedbackButton({ variant = 'icon', type, className }: { variant?: 'icon' | 'link' | 'button'; type?: FeedbackType; className?: string }) {
  const t = useT(); const show = useFeedback(); const { viewer } = useRoot();
  const openIt = useMemo(() => () => show({ type }), [show, type]);
  if (!viewer) return null;
  const icon = <MessageSquarePlus size={variant === 'link' ? 16 : 18} aria-hidden />;
  if (variant === 'link') return <button type="button" className={className ?? 'lf-studio__footlink'} aria-haspopup="dialog" onClick={openIt} data-testid="feedback-open">{icon}{t('Send feedback')}</button>;
  if (variant === 'button') return <Button variant="secondary" size="sm" className={className} leadingIcon={icon} aria-haspopup="dialog" onClick={openIt} data-testid="feedback-open">{t('Send feedback')}</Button>;
  return <IconButton variant="ghost" className={className} icon={icon} aria-label={t('Send feedback')} aria-haspopup="dialog" onClick={openIt} data-testid="feedback-open" />;
}
