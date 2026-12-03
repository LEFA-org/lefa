import { useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Dialog, Field, Radio, Textarea, useToast } from 'ultima-ds';
import { blockUser, reportContent } from '@/actions/settings';
import { useLoginPrompt } from '@/components/LoginPrompt';
import { REPORT_REASONS, type ReportKind } from '@api/lib/reports';
import { useT } from '@/lib/i18n';

// 신고 대화상자 — 게시물 · 프로젝트 · 댓글 · 사람 · 작품의 외부 링크(S1). 사람이면 차단도 같이 할 수 있다 (Settings › Blocked & reports에서 본다)
export function ReportDialog({ kind, targetId, userId, name, open, onOpenChange }: {
  kind: ReportKind; targetId: string; open: boolean; onOpenChange: (open: boolean) => void;
  /** 이 글을 쓴 사람 — 있으면 “Also block” 체크를 보인다 */
  userId?: string; name?: string;
}) {
  const [reason, setReason] = useState<string>('');
  const [note, setNote] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition(); const { toast } = useToast();
  const prompt = useLoginPrompt(); const t = useT();
  const submit = () => start(async () => {
    const r = await reportContent(kind, targetId, reason, note);
    if (r?.error) { if (/Log in/.test(r.error)) { onOpenChange(false); prompt('report this'); } else setError(r.error); return; }
    if (alsoBlock && userId) await blockUser(userId);
    toast({ title: alsoBlock ? (name ? t('Reported and blocked {name}', { name }) : t('Reported and blocked')) : t('Thanks — we’ll review it.'), tone: 'success' });
    onOpenChange(false); setReason(''); setNote(''); setAlsoBlock(false);
  });
  const heading = kind === 'user' ? (name ? t('Report {name}', { name }) : t('Report this person')) : { post: t('Report this post'), project: t('Report this project'), comment: t('Report this comment'), build: t('Report this build'), link: t('Report this link') }[kind];
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={heading} description={t('Reports are private. We review every one and act on anything that breaks the community rules.')}
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>{t('Cancel')}</Button><Button variant="danger" disabled={!reason} loading={pending} onClick={submit}>{t('Report')}</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={error} />}
        <div role="radiogroup" aria-label={t('Reason')} className="lf-stack" style={{ gap: 8 }}>
          {REPORT_REASONS.map(([k, l]) => <Radio key={k} name="reason" value={k} label={t(l)} checked={reason === k} onChange={() => setReason(k)} />)}
        </div>
        <Field label={t('Anything else?')} optional><Textarea value={note} onChange={(e) => setNote(e.currentTarget.value)} rows={3} maxLength={1000} /></Field>
        {userId && <Checkbox label={name ? t('Also block {name}', { name }) : t(kind === 'user' ? 'Also block them' : 'Also block this person')} checked={alsoBlock} onChange={(e) => setAlsoBlock(e.currentTarget.checked)} />}
      </div>
    </Dialog>
  );
}
