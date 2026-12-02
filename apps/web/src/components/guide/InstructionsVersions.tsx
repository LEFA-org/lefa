import { FileText, Undo2, Upload } from 'lucide-react';
import { useRef, useTransition } from 'react';
import { Button, Tag, useToast } from 'ultima-ds';
import { removeInstructions, retireInstructionsPdf, uploadInstructions } from '@/actions/studio';
import { bytes } from '@/components/studio/Bits';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { StudioPdf, VersionRow } from '@api/lib/queries/studio';

/**
 * Studio의 설명서 PDF (10-06): 모델 버전마다 하나. 올리면 그 버전에 붙는다 (처음엔 현재 버전).
 * 다른 버전의 PDF는 방문자에게 기본으로 나가지 않는다 — 버전 목록에서 눌러야 열린다. 한 버전의 PDF를 내리면(Retire) 바로 목록에서도 내려받기에서도 빠진다
 */
export function InstructionsVersions({ projectId, pdfs, versions }: { projectId: string; pdfs: StudioPdf[]; versions: VersionRow[] }) {
  const t = useT();
  const ready = versions.filter((v) => v.status === 'ready');
  const byRev = new Map(pdfs.map((p) => [p.revisionId, p]));
  // 모델이 없으면 버전 없는 PDF 한 줄, 있으면 준비된 버전마다 한 줄 (+ 버전이 없던 때 올린 PDF가 남아 있으면 그것도)
  const rows: { id: string | null; label: string; isCurrent: boolean; pdf: StudioPdf | null }[] = ready.length
    ? [...ready.map((v) => ({ id: v.id, label: `v${v.number}`, isCurrent: v.isCurrent, pdf: byRev.get(v.id) ?? null })), ...(byRev.get(null) ? [{ id: null, label: t('Not tied to a version'), isCurrent: false, pdf: byRev.get(null)! }] : [])]
    : [{ id: null, label: t('Instructions PDF'), isCurrent: false, pdf: byRev.get(null) ?? null }];
  return (
    <div className="lf-stack lf-guide-studio" style={{ gap: 8 }}>
      <div>
        <div className="lf-se__rowtitle">{t('Instructions PDF')}</div>
        <div className="lf-caption">{ready.length ? t('One per model version · up to 50 MB. Visitors get the PDF that matches the version they’re looking at; the others stay in a versions list.') : t('Optional · shown on the Instructions tab · up to 50 MB')}</div>
      </div>
      {rows.map((r) => <Row key={r.id ?? 'none'} projectId={projectId} row={r} single={ready.length === 0} />)}
    </div>
  );
}

function Row({ projectId, row, single }: { projectId: string; row: { id: string | null; label: string; isCurrent: boolean; pdf: StudioPdf | null }; single: boolean }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter(); const [pending, start] = useTransition(); const input = useRef<HTMLInputElement>(null);
  const { pdf } = row;
  const run = (fn: () => Promise<{ error?: string; message?: string } | undefined>) => start(async () => {
    const r = await fn();
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: t(r.message), tone: 'success' });
    router.refresh();
  });
  const upload = (f: File | undefined) => { if (!f) return; const d = new FormData(); d.append('pdf', f); if (row.id) d.append('revision', row.id); run(() => uploadInstructions(projectId, d)); };
  return (
    <div className="lf-se__pdf" data-retired={pdf?.retired || undefined}>
      <span className="lf-iconbox"><FileText size={18} /></span>
      <div className="lf-grow" style={{ minWidth: 0 }}>
        <div className="lf-se__rowtitle lf-row" style={{ gap: 6 }}>
          {!single && <span>{row.label}</span>}{row.isCurrent && <Tag color="success" dot={false}>{t('current model')}</Tag>}
          {pdf?.retired && <Tag color="warning" dot={false}>{t('Retired')}</Tag>}
          {pdf?.pending === 'new' && <Tag color="info" dot={false}>{t('Not published yet')}</Tag>}
          {pdf?.pending === 'replaced' && <Tag color="info" dot={false}>{t('New file not published yet')}</Tag>}
          {pdf?.pending === 'removed' && <Tag color="danger" dot={false}>{t('Removed — still shown until you publish changes')}</Tag>}
        </div>
        <div className="lf-caption">{pdf?.url ? <><a href={pdf.url} target="_blank" rel="noreferrer" className="lf-link">{t('Open PDF')}</a> · {bytes(pdf.bytes)}</>
          : pdf ? t('Removed') : t('No PDF for this version')}{pdf?.retired && ` · ${t('Hidden from visitors; they can’t open or download it.')}`}</div>
      </div>
      {pdf && !pdf.retired && pdf.url && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => removeInstructions(projectId, row.id))}>{t('Remove')}</Button>}
      {pdf && (pdf.retired
        ? <Button size="sm" variant="ghost" leadingIcon={<Undo2 size={14} />} disabled={pending} onClick={() => run(() => retireInstructionsPdf(projectId, row.id, false))}>{t('Bring back')}</Button>
        : <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => retireInstructionsPdf(projectId, row.id, true))}>{t('Retire')}</Button>)}
      <Button size="sm" variant="secondary" leadingIcon={<Upload size={14} />} loading={pending} onClick={() => input.current?.click()}>{pdf?.url ? t('Replace PDF') : t('Add PDF')}</Button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
