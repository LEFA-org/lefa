import { ExternalLink, Flag } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Dialog, Field, Input, Radio, Textarea, useToast } from 'ultima-ds';
import { reportInstructions } from '@/actions/guide';
import { useLoginPrompt } from '@/components/LoginPrompt';
import { useRouter } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import { INSTRUCTION_REPORT_KINDS, MAX_REPORT_TEXT, REPORT_STATUS_LABEL } from '@api/lib/guide/kinds';
import type { ReportRow } from '@api/lib/guide/reports';
import type { load } from '@api/loaders/project';

type Data = Awaited<ReturnType<typeof load>>;
const mb = (bytes: number) => (bytes >= 1048576 ? `${Math.round(bytes / 1048576)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const TONE = { open: 'warning', acknowledged: 'info', fixed: 'success', declined: 'neutral' } as const;

/** 설명서 쪽 사이드 카드 두 장 (10-06 · 07): 버전별 PDF 목록 · 문제 신고. 데이터는 프로젝트 로더의 guide */
export function InstructionsGuide({ step }: { step: number | null }) {
  const d = useLoaderData() as unknown as Data;
  return (<><PdfVersions d={d} /><ReportCard d={d} step={step} /></>);
}

function PdfVersions({ d }: { d: Data }) {
  const t = useT();
  const { pdf } = d.guide; const list = pdf.pdfs.filter((x) => x.number !== null);
  if (!pdf.pdfs.length) return null;
  const newest = list[0] ?? null;
  // 이 버전의 PDF가 없으면 다른 버전의 것을 대신 내주지 않는다 — 어느 버전용인지 말하고, 사람이 눌러서 연다
  const mismatch = !pdf.match && newest;
  if (!mismatch && pdf.pdfs.length < 2) return null;
  return (
    <section className="lf-panel lf-proj-card lf-guide-card" aria-label={t('Instructions by version')}>
      <h2 className="lf-proj-card__title">{t('PDF versions')}</h2>
      {mismatch && (
        <div className="lf-guide-mismatch" role="note">
          <b>{pdf.forNumber === pdf.currentNumber ? t('PDF made for v{pdf} · the current model is v{current}', { pdf: newest.number!, current: pdf.currentNumber ?? 0 }) : t('PDF made for v{pdf} · this page shows v{shown}', { pdf: newest.number!, shown: pdf.forNumber ?? 0 })}</b>
          <span className="lf-caption">{t('It may not match this model. Open it only if you know what changed.')}</span>
          <a className="ult-button" data-variant="secondary" data-size="sm" href={newest.url} target="_blank" rel="noreferrer">
            <span className="ult-button__icon" aria-hidden><ExternalLink size={14} /></span><span className="ult-button__label">{t('Open the v{n} PDF', { n: newest.number! })}</span>
          </a>
        </div>
      )}
      {pdf.pdfs.length > 1 && (
        <ul className="lf-guide-versions">
          {pdf.pdfs.map((x) => (
            <li key={x.revisionId ?? 'none'}>
              <span className="lf-grow"><b>{x.number === null ? t('Not tied to a version') : `v${x.number}`}</b>{x.isCurrent && <> <Tag color="success" dot={false}>{t('current model')}</Tag></>} <span className="lf-caption">{mb(x.bytes)}</span></span>
              {x.number === pdf.forNumber ? <span className="lf-caption">{t('Shown here')}</span> : <a className="lf-link" href={x.url} target="_blank" rel="noreferrer">{t('Open')}</a>}
            </li>
          ))}
        </ul>
      )}
      <p className="lf-caption">{t('Each PDF is made for one version of the model. Older ones stay here, but the one that matches is the one offered first.')}</p>
    </section>
  );
}

function ReportCard({ d, step }: { d: Data; step: number | null }) {
  const t = useT(); const prompt = useLoginPrompt();
  const [open, setOpen] = useState(false);
  const { p, viewerId, sel, guide } = d;
  if (p.isOwner) return null;
  const mine = guide.reports as unknown as ReportRow[];
  return (
    <section className="lf-panel lf-proj-card lf-guide-card" aria-label={t('Report a problem')}>
      <h2 className="lf-proj-card__title">{t('Something wrong here?')}</h2>
      <p className="lf-caption">{t('A wrong part, a missing step, a wrong colour — tell the creator where, and they’ll see it in Studio.')}</p>
      <Button variant="secondary" size="sm" fullWidth leadingIcon={<Flag size={14} />} onClick={() => (viewerId ? setOpen(true) : prompt('report a problem'))}>{t('Report a problem')}</Button>
      {mine.length > 0 && (
        <div className="lf-stack" style={{ gap: 8 }}>
          <h3 className="lf-guide-sub">{t('Your reports')}</h3>
          <ul className="lf-guide-reports">
            {mine.map((r) => (
              <li key={r.id}>
                <div className="lf-row" style={{ gap: 6, justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                  <b>{t(r.kindLabel)}</b><Tag color={TONE[r.status]} dot>{t.ctx(REPORT_STATUS_LABEL[r.status], 'report status')}</Tag>
                </div>
                <span className="lf-caption">{[r.revision !== null && `v${r.revision}`, r.step !== null && t('Step {n}', { n: r.step }), r.pdfPage !== null && t('PDF page {n}', { n: r.pdfPage }), t.ago(r.createdAt)].filter(Boolean).join(' · ')}</span>
                {r.body && <span className="lf-guide-quote">{r.body}</span>}
                {r.creatorNote && <span className="lf-guide-note"><b>{p.owner.displayName}:</b> {r.creatorNote}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {open && <ReportDialog projectId={p.id} version={sel?.number ?? null} step={step} hasPdf={!!guide.pdf.match} hasSteps={step !== null} onClose={() => setOpen(false)} />}
    </section>
  );
}

function ReportDialog({ projectId, version, step, hasPdf, hasSteps, onClose }: { projectId: string; version: number | null; step: number | null; hasPdf: boolean; hasSteps: boolean; onClose: () => void }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter();
  const [kind, setKind] = useState(''); const [stepNo, setStepNo] = useState(hasSteps && step ? String(step) : ''); const [pageNo, setPageNo] = useState(''); const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null); const [pending, start] = useTransition();
  const submit = () => start(async () => {
    const r = await reportInstructions(projectId, { version, kind, step: stepNo ? Number(stepNo) : null, pdfPage: pageNo ? Number(pageNo) : null, body });
    if (r?.error) { setError(r.error); return; }
    toast({ title: t('Thanks — the creator will see it.'), tone: 'success' });
    router.refresh(); onClose();
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t('Report a problem with the instructions')} description={version !== null ? t('About v{n} of this model.', { n: version }) : undefined}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" disabled={!kind} loading={pending} onClick={submit}>{t('Send report')}</Button></>}>
      <div className="lf-stack" style={{ gap: 12 }}>
        {error && <Alert tone="danger" title={t(error)} />}
        <div role="radiogroup" aria-label={t('What’s wrong')} className="lf-stack" style={{ gap: 8 }}>
          {INSTRUCTION_REPORT_KINDS.map(([k, l]) => <Radio key={k} name="kind" value={k} label={t(l)} checked={kind === k} onChange={() => setKind(k)} />)}
        </div>
        <div className="lf-guide-where">
          {hasSteps && <Field label={t('Step')} optional><Input type="number" min={1} inputMode="numeric" value={stepNo} onChange={(e) => setStepNo(e.currentTarget.value)} /></Field>}
          {hasPdf && <Field label={t('PDF page')} optional><Input type="number" min={1} inputMode="numeric" value={pageNo} onChange={(e) => setPageNo(e.currentTarget.value)} /></Field>}
        </div>
        <Field label={t('What did you see?')} optional={kind !== 'other'}><Textarea value={body} onChange={(e) => setBody(e.currentTarget.value)} rows={3} maxLength={MAX_REPORT_TEXT} /></Field>
        <p className="lf-caption">{t('The creator sees your name with this. You can follow what happens to it here.')}</p>
      </div>
    </Dialog>
  );
}
