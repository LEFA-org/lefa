// 작성 화면: 종류 · 내용 · 접어 둔 '자세히 적기' · 첨부와 참고 링크(로그인한 사람만) · 함께 보낼 진단 정보
import { ChevronDown, Link2, Lock, Plus, RotateCw, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Alert, Button, Chip, Collapsible, Field, IconButton, Input, Textarea } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { cleanLink, FEEDBACK_LIMITS as L, FEEDBACK_PICKS, FEEDBACK_TYPES, type FeedbackType } from '@api/lib/user-feedback-config';
import { Diagnostics, INCLUDE_DEFAULTS, type Include, type Snapshot } from './Diagnostics';
import { FilePicker } from './Files';

export type Draft = { type: FeedbackType | null; description: string; expected: string; actual: string; steps: string; links: string[]; files: File[]; include: Include; clientKey: string };
export const emptyDraft = (): Draft => ({ type: null, description: '', expected: '', actual: '', steps: '', links: [], files: [], include: INCLUDE_DEFAULTS, clientKey: '' });
export type SendError = { error: string; field?: string; offline?: boolean };

export function Compose({ draft, set, snap, member, error, pending, onRetry }: {
  draft: Draft; set: (p: Partial<Draft>) => void; snap: Snapshot; member: boolean; error: SendError | null; pending: boolean; onRetry: () => void;
}) {
  const t = useT(); const id = useId();
  const [more, setMore] = useState(() => !!(draft.expected || draft.actual || draft.steps));
  const help = FEEDBACK_TYPES.find(([k]) => k === draft.type)?.[2] ?? 'What happened, or what would you like?';
  const badLink = draft.links.some((l) => l.trim() && !cleanLink(l));
  const last = draft.links[draft.links.length - 1];
  return (
    <>
      {error && (error.offline
        ? <Alert tone="danger" title={t('Your feedback wasn’t sent')} actions={<Button variant="secondary" size="sm" leadingIcon={<RotateCw size={14} />} loading={pending} onClick={onRetry}>{t('Try again')}</Button>}>{t('Lefa couldn’t be reached. What you wrote is kept — try again in a moment.')}</Alert>
        : <Alert tone="danger" title={t(error.error)} />)}
      <fieldset className="lf-fbk-fieldset">
        <legend className="ult-field__label">{t.ctx('Type', 'feedback')}</legend>
        <div className="lf-row lf-row--wrap lf-fbk-types" style={{ gap: 8 }}>
          {FEEDBACK_PICKS.map((k) => <Chip key={k} selected={draft.type === k} onClick={() => set({ type: draft.type === k ? null : k })}>{t(FEEDBACK_TYPES.find(([v]) => v === k)![1])}</Chip>)}
        </div>
      </fieldset>
      <div className="lf-stack" style={{ gap: 8 }}>
        <div className="lf-row lf-row--between" style={{ gap: 8 }}>
          <label className="ult-field__label" htmlFor={`${id}-text`}>{t('What happened?')}</label>
          <span className="lf-caption" id={`${id}-only`}>{t('This is all you need to write')}</span>
        </div>
        <Textarea id={`${id}-text`} aria-describedby={`${id}-only`} rows={4} value={draft.description} maxLength={L.descriptionMax} placeholder={t(help)} onChange={(e) => set({ description: e.target.value })} />
      </div>
      <div className="lf-fbk-more">
        <Collapsible open={more} onOpenChange={setMore} trigger={
          <button type="button" className="lf-fbk-more__head">
            <span className="lf-grow"><b>{t('Add details (optional)')}</b><span className="lf-caption">{t('Expected result · Actual result · Steps to reproduce')}</span></span>
            <ChevronDown size={16} aria-hidden />
          </button>}>
          <div className="lf-stack lf-fbk-more__body" style={{ gap: 12 }}>
            <Field label={t('Expected result')}><Input value={draft.expected} maxLength={L.detailMax} onChange={(e) => set({ expected: e.target.value })} /></Field>
            <Field label={t('Actual result')}><Input value={draft.actual} maxLength={L.detailMax} onChange={(e) => set({ actual: e.target.value })} /></Field>
            <Field label={t('Steps to reproduce')}><Textarea rows={2} value={draft.steps} maxLength={L.detailMax} onChange={(e) => set({ steps: e.target.value })} /></Field>
          </div>
        </Collapsible>
      </div>
      {member ? (
        <>
          <FilePicker files={draft.files} onChange={(files) => set({ files })} label={t('Attach photos or videos')} disabled={pending}
            extra={<Button variant="secondary" size="sm" leadingIcon={<Link2 size={14} />} disabled={pending} aria-expanded={draft.links.length > 0} onClick={() => { if (!draft.links.length) set({ links: [''] }); }}>{t('Reference link')}</Button>} />
          {draft.links.length > 0 && (
            <div className="lf-stack" style={{ gap: 8 }} role="group" aria-label={t('Reference links')}>
              {draft.links.map((l, i) => (
                <div key={i} className="lf-row" style={{ gap: 8 }}>
                  <div className="lf-grow"><Input type="url" inputMode="url" leadingIcon={<Link2 size={14} />} value={l} maxLength={L.linkMax} placeholder="https://" autoFocus={!l} aria-label={t('Reference link {n}', { n: i + 1 })} onChange={(e) => set({ links: draft.links.map((x, n) => (n === i ? e.target.value : x)) })} /></div>
                  <IconButton variant="ghost" icon={<X size={14} />} aria-label={t('Remove link {n}', { n: i + 1 })} onClick={() => set({ links: draft.links.filter((_, n) => n !== i) })} />
                </div>
              ))}
              {badLink && <p className="lf-fbk-error" role="alert">{t('Links must start with http:// or https://.')}</p>}
              {draft.links.length < L.linksMax && last!.trim() && <div><Button variant="ghost" size="sm" leadingIcon={<Plus size={14} />} onClick={() => set({ links: [...draft.links, ''] })}>{t('Add another link')}</Button></div>}
            </div>
          )}
        </>
      ) : (
        <div className="lf-fbk-box lf-fbk-locked">
          <Lock size={18} aria-hidden />
          <div><b>{t('Log in to attach photos or videos')}</b><p className="lf-caption">{t('We can’t reply to you. Note your receipt number so we can find this if you contact us.')}</p></div>
        </div>
      )}
      <Diagnostics include={draft.include} onChange={(include) => set({ include })} snap={snap} member={member} />
    </>
  );
}
