import { BookOpenCheck, ChevronRight, ExternalLink } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Textarea } from 'ultima-ds';
import { setInstructionReportStatus } from '@/actions/guide';
import { CreatorAvatar } from '@/components/CreatorChip';
import { LinkButton } from '@/components/LinkButton';
import { QuerySelect } from '@/components/studio/Bits';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { usePathname, useRouter, useSearchParams } from '@/lib/navigation';
import { EmptyState, Tag } from '@/ui';
import { useT, type T } from '@/lib/i18n';
import { INSTRUCTION_REPORT_STATUSES, MAX_REPORT_NOTE, REPORT_STATUS_LABEL, type InstructionReportStatus } from '@api/lib/guide/kinds';
import type { ReportRow } from '@api/lib/guide/reports';
import type { load } from '@api/loaders/studio-instruction-reports';
import '@/styles/rd-pages.css';

export const clientLoader = apiClientLoader<typeof load>('studio-instruction-reports');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Instruction reports');

const TONE = { open: 'warning', acknowledged: 'info', fixed: 'success', declined: 'neutral' } as const;
const ACTION: Record<InstructionReportStatus, string> = { open: 'Reopen', acknowledged: 'Acknowledge', fixed: 'Mark fixed', declined: 'Decline' };
/** 어디가 문제인지 한 줄 */
const whereLine = (t: T, r: Pick<ReportRow, 'revision' | 'step' | 'pdfPage'>) =>
  [r.revision !== null && `v${r.revision}`, r.step !== null && t('Step {n}', { n: r.step }), r.pdfPage !== null && t('PDF page {n}', { n: r.pdfPage })].filter(Boolean).join(' · ') || t('The whole instructions');
const link = (r: ReportRow) => `/projects/${r.projectId}?tab=instructions${r.revision !== null ? `&v=${r.revision}` : ''}${r.step !== null ? `&step=${r.step}` : ''}`;

export default function InstructionReports() {
  const { status, counts, items, selected, next, filters, projects } = useLoaderData<typeof clientLoader>();
  const t = useT(); const sp = useSearchParams(); const path = usePathname(); const router = useRouter();
  const go = (patch: Record<string, string | null>) => { const q = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k); } router.replace(`${path}?${q}`, { scroll: false }); };
  return (
    <div className="lf-stack lf-sf" style={{ gap: 16 }}>
      <div><h1 className="lf-title">{t('Instruction reports')}</h1><span className="lf-caption">{t('Problems people found in your instructions — which version, and where')}</span></div>
      <div className="lf-row lf-row--wrap lf-rd-chips" role="tablist" aria-label={t('Status')} style={{ gap: 8 }}>
        {INSTRUCTION_REPORT_STATUSES.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={status === s} className="lf-sf__status" data-status={s} onClick={() => go({ status: s === 'open' ? null : s, r: null })}>
            <span className="lf-sf__dot" />{t.ctx(REPORT_STATUS_LABEL[s], 'report status')}<b>{counts[s]}</b>
          </button>
        ))}
      </div>
      <div className="lf-row lf-row--wrap lf-rd-full" style={{ gap: 8 }}>
        <QuerySelect name="project" value={filters.project} label={t('Work')} options={[['', t('All works')], ...projects.map((p) => [p.id, p.title] as [string, string])]} />
      </div>
      {items.length === 0 ? <EmptyState icon={<BookOpenCheck size={20} />} title={t('No reports here')} description={t(status === 'open' ? 'When someone reports a problem in your instructions, it shows up here and you get a notification.' : 'Nothing with this status yet.')} /> : (
        <div className="lf-sf__split">
          <ul className="lf-panel lf-sf__list" aria-label={t('Instruction reports')}>
            {items.map((r) => (
              <li key={r.id}>
                <button type="button" className="lf-sf__item" aria-current={selected?.id === r.id || undefined} onClick={() => go({ r: r.id })}>
                  <span className="lf-grow lf-stack" style={{ gap: 3, minWidth: 0 }}>
                    <span className="lf-caption lf-row" style={{ gap: 4, minWidth: 0 }}><span style={{ flex: 'none' }}>{r.projectTitle}</span><ChevronRight size={12} style={{ flex: 'none' }} /><b className="lf-clamp1">{whereLine(t, r)}</b></span>
                    <span className="lf-clamp2" style={{ fontSize: 14 }}><b style={{ fontWeight: 500 }}>{t(r.kindLabel)}</b>{r.body ? ` — ${r.body}` : ''}</span>
                    <span className="lf-caption">{r.reporter.displayName} · {t.ago(r.createdAt)}</span>
                  </span>
                  <Tag color={TONE[r.status]} dot>{t.ctx(REPORT_STATUS_LABEL[r.status], 'report status')}</Tag>
                </button>
              </li>
            ))}
          </ul>
          {selected && <Detail key={selected.id} r={selected} next={next} />}
        </div>
      )}
    </div>
  );
}

function Detail({ r, next }: { r: ReportRow; next: InstructionReportStatus[] }) {
  const t = useT(); const router = useRouter();
  const [note, setNote] = useState(r.creatorNote); const [error, setError] = useState<string | null>(null); const [pending, start] = useTransition();
  const set = (s: InstructionReportStatus) => start(async () => {
    const res = await setInstructionReportStatus(r.id, s, note);
    if (res?.error) { setError(res.error); return; }
    setError(null); router.refresh();
  });
  return (
    <aside className="lf-panel lf-sf__thread" aria-label={t('Report')}>
      <div className="lf-row" style={{ gap: 10, alignItems: 'flex-start' }}>
        <CreatorAvatar c={r.reporter} size="sm" />
        <div className="lf-grow" style={{ minWidth: 0 }}><b style={{ fontWeight: 500 }}>{r.reporter.displayName}</b><div className="lf-caption">{r.projectTitle} · {t.ago(r.createdAt)}</div></div>
        <Tag color={TONE[r.status]} dot>{t.ctx(REPORT_STATUS_LABEL[r.status], 'report status')}</Tag>
      </div>
      <dl className="lf-guide-where-list">
        <div><dt>{t('Problem')}</dt><dd>{t(r.kindLabel)}</dd></div>
        <div><dt>{t('Where')}</dt><dd>{whereLine(t, r)}</dd></div>
        {r.revision !== null && <div><dt>{t('Version')}</dt><dd>v{r.revision}{r.isCurrent ? ` · ${t('current model')}` : ''}</dd></div>}
      </dl>
      {r.body ? <p className="lf-guide-quote">{r.body}</p> : <p className="lf-caption">{t('No details added.')}</p>}
      <LinkButton href={link(r)} size="sm" full icon={<ExternalLink size={14} />}>{t('See it in the instructions')}</LinkButton>
      {error && <Alert tone="danger" title={t(error)} />}
      <label className="lf-stack" style={{ gap: 6 }}>
        <span className="lf-guide-sub">{t('Note to {name}', { name: r.reporter.displayName })}</span>
        <Textarea value={note} onChange={(e) => setNote(e.currentTarget.value)} rows={3} maxLength={MAX_REPORT_NOTE} placeholder={t('Optional — they see this with the status. Required if you decline.')} />
      </label>
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
        {next.map((s) => <Button key={s} size="sm" variant={s === 'fixed' ? 'primary' : 'secondary'} loading={pending} onClick={() => set(s)}>{t(ACTION[s])}</Button>)}
        {next.length === 0 && <span className="lf-caption">{t('Closed')}</span>}
      </div>
      {r.handledAt && <p className="lf-caption">{t('Handled {when}', { when: t.ago(r.handledAt) })} · {t('{name} was told.', { name: r.reporter.displayName })}</p>}
    </aside>
  );
}
