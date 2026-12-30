// 피드백 작성 창 (어느 화면에서나, 로그인하지 않아도). 화면 위에 띄우는 대화상자라 작업 중인 화면은 그대로 있다.
// 쓰던 내용은 창을 닫거나 다른 화면으로 가도 남고, 보내기에 실패해도 지우지 않는다. 같은 내용은 clientKey로 한 번만 들어간다
import { HelpCircle, MessageSquare, MessageSquarePlus, Send } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { Button, Dialog, IconButton } from 'ultima-ds';
import { sendUserFeedback } from '@/actions/user-feedback';
import Link from '@/components/Link';
import { clearLog, diagnostics, noteError } from '@/lib/feedback-log';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { cleanLink, maskIds, safePage, stageOf, type FeedbackType } from '@api/lib/user-feedback-config';
import { Compose, emptyDraft, type Draft, type SendError } from './Compose';
import { includedOf, type Snapshot } from './Diagnostics';
import { Sent } from './Sent';
import '@/styles/feedback.css';

declare const __APP_VERSION__: string | undefined;
const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

export type OpenFeedback = (preset?: { type?: FeedbackType }) => void;
const Ctx = createContext<OpenFeedback>(() => {});
export const useFeedback = () => useContext(Ctx);

/** 화면의 단계 표시가 몇 번째인지 (글자는 읽지 않는다) */
function stepOnScreen() {
  const el = [...document.querySelectorAll('[aria-current="step"]')].find((x) => x.getClientRects().length);
  const item = el?.closest('li'); const all = item?.parentElement ? [...item.parentElement.children].filter((x) => x.tagName === 'LI') : [];
  return item && all.length ? { n: all.indexOf(item) + 1, of: all.length } : undefined;
}
/** 지금 보낼 수 있는 진단 값. 미리 보여 준 것과 보내는 것이 같도록 창을 열 때 한 번 읽는다 */
const snapshot = (): Snapshot => ({ path: safePage(window.location.pathname), stage: stageOf(window.location.search, stepOnScreen()), ...diagnostics() });

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const t = useT(); const { pathname } = useLocation();
  const { viewer, phase, access } = useRoot(); const who = viewer?.id ?? '';
  // 참여자 전용 단계의 비참여자는 보낼 수 없다 (lib/gate) — 떠 있는 단추를 두지 않는다
  const blocked = (phase === 'CBT' || phase === 'CLOSED') && access !== 'member' && access !== 'staff';
  const [open, setOpen] = useState(false);
  // 쓰던 것은 사람마다 따로 — 로그아웃한 자리에서 앞 사람의 글이 보이지 않게
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draft = drafts[who] ?? emptyDraft();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<SendError | null>(null);
  const [sent, setSent] = useState<{ id: string; receipt: string } | null>(null);
  const [pending, start] = useTransition();
  // 고친 내용은 새 것이다 — 키를 새로 준다. 그대로 다시 보내면 같은 키라 한 번만 들어간다
  const set = (p: Partial<Draft>) => setDrafts((d) => ({ ...d, [who]: { ...(d[who] ?? emptyDraft()), ...p, clientKey: crypto.randomUUID() } }));
  // 같은 탭에서 다른 계정으로 바뀌면 앞 사람이 쓰던 것과 오류 기록을 버린다. 로그인이 잠깐 풀린 것만으로는 지우지 않는다
  const member = useRef(viewer?.id); const before = useRef(who); const now = useRef(who); now.current = who;
  useEffect(() => {
    if (who === before.current) return;
    const from = before.current; before.current = who;
    setSent(null); setError(null);
    if (!who) return;
    if (member.current && member.current !== who) { setDrafts({}); setOpen(false); clearLog(); }
    // 로그인하기 전에 쓰던 글은 로그인한 뒤에도 이어 쓴다
    else if (!from) setDrafts((d) => (d[who] || !d[''] ? d : { [who]: d['']! }));
    member.current = who;
  }, [who]);
  useEffect(() => { if (open) setSnap(snapshot()); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = useCallback<OpenFeedback>((preset) => {
    setSent(null); setError(null); setSnap(snapshot());
    setDrafts((d) => {
      const cur = d[now.current] ?? emptyDraft();
      return { ...d, [now.current]: { ...cur, type: preset?.type ?? cur.type, clientKey: (!preset?.type || preset.type === cur.type) && cur.clientKey ? cur.clientKey : crypto.randomUUID() } };
    });
    setOpen(true);
  }, []);

  const ready = !!draft.description.trim() && !draft.links.some((l) => l.trim() && !cleanLink(l));

  const send = () => start(async () => {
    if (!snap) return;
    const f = new FormData(); const on = includedOf(draft.include, snap, !!viewer);
    f.set('type', draft.type ?? ''); f.set('description', draft.description);
    f.set('expected', draft.expected); f.set('actual', draft.actual); f.set('steps', draft.steps);
    if (viewer) {
      for (const l of draft.links) if (l.trim()) f.append('link', l.trim());
      for (const file of draft.files) f.append('file', file);
      f.set('member', 'true');
    }
    f.set('clientKey', draft.clientKey); f.set('version', VERSION);
    // 끈 항목은 보내지 않는다
    for (const k of on) f.append('include', k);
    if (on.includes('page')) f.set('page', on.includes('project') ? snap.path : maskIds(snap.path));
    if (on.includes('project')) f.set('projectPage', snap.path);
    if (on.includes('stage')) f.set('stage', snap.stage!);
    if (on.includes('browser') || on.includes('errors')) f.set('diagnostics', JSON.stringify({
      ...(on.includes('browser') ? { userAgent: snap.userAgent, viewport: snap.viewport, language: snap.language } : {}),
      ...(on.includes('errors') ? { errorCode: snap.errorCode, logs: snap.logs } : {}),
    }));
    try {
      const r = await sendUserFeedback(f);
      if (r && 'ok' in r) { setSent({ id: r.id, receipt: r.receipt }); setDrafts((d) => ({ ...d, [who]: emptyDraft() })); setError(null); return; }
      setError(r ?? { error: 'Something went wrong.' });
    } catch (e) { noteError(`feedback send failed: ${(e as Error).message}`); setError({ error: '', offline: true }); }
  });

  const close = () => { if (!pending) setOpen(false); };

  return (
    <Ctx.Provider value={show}>
      {children}
      {!blocked && (
        <button type="button" className="lf-fbk-fab" aria-label={t('Send feedback')} title={t('Send feedback')} aria-haspopup="dialog" onClick={() => show()} data-testid="feedback-open">
          <HelpCircle size={22} aria-hidden />
        </button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!o) close(); }} dismissible={false} size="md" className={`lf-fbk-dialog${sent ? ' lf-fbk-dialog--sent' : ''}`}
        title={sent ? t('Feedback') : t('Send feedback')} closeLabel={t('Close')}
        description={sent ? undefined : viewer ? t('The screen you’re on and what you’ve written stay as they are.') : t('You can send this without logging in.')}
        footer={sent
          ? <>
              {viewer && <Link href={`/feedback/${sent.id}`} target="_blank" className="ult-button lf-fbk-mine" data-variant="ghost" data-size="md"><span className="ult-button__icon" aria-hidden><MessageSquare size={16} /></span><span className="ult-button__label">{t('Open it in My Feedback')}</span></Link>}
              <Button variant="primary" onClick={close}>{t('Back to what I was doing')}</Button>
            </>
          : <><Button variant="ghost" className="lf-fbk-cancel" onClick={close} disabled={pending}>{t('Close')}</Button><Button variant="primary" className="lf-fbk-send" leadingIcon={pending ? undefined : <Send size={14} />} loading={pending} disabled={!ready} onClick={send} data-testid="feedback-submit">{pending ? t('Sending…') : t.ctx('Send', 'feedback')}</Button></>}>
        {/* 편집기의 단축키(Delete · Space …)가 이 창의 입력을 가로채지 않게. Esc는 창을 닫는 데 쓴다 */}
        <div className="lf-stack lf-fbk" onKeyDown={(e) => { if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation(); }}>
          {sent ? <Sent receipt={sent.receipt} member={!!viewer} />
            : snap && <Compose draft={draft} set={set} snap={snap} member={!!viewer} error={error} pending={pending} onRetry={send} />}
        </div>
      </Dialog>
    </Ctx.Provider>
  );
}

/** 여는 단추 */
export function FeedbackButton({ variant = 'icon', type, className }: { variant?: 'icon' | 'link' | 'button'; type?: FeedbackType; className?: string }) {
  const t = useT(); const show = useFeedback();
  const openIt = useMemo(() => () => show({ type }), [show, type]);
  const icon = <MessageSquarePlus size={variant === 'link' ? 16 : 18} aria-hidden />;
  if (variant === 'link') return <button type="button" className={className ?? 'lf-studio__footlink'} aria-haspopup="dialog" onClick={openIt} data-testid="feedback-open">{icon}{t('Send feedback')}</button>;
  if (variant === 'button') return <Button variant="secondary" size="sm" className={className} leadingIcon={icon} aria-haspopup="dialog" onClick={openIt} data-testid="feedback-open">{t('Send feedback')}</Button>;
  return <IconButton variant="ghost" className={className} icon={icon} aria-label={t('Send feedback')} aria-haspopup="dialog" onClick={openIt} data-testid="feedback-open" />;
}
