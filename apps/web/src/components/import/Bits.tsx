// Studio › Import 공용 조각 (Figma IMP 줄)
import { Blocks, Camera, FolderUp, Images, Link2, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Crumbs } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { cancelImport, deleteImport } from '@/actions/imports';
import { useRouter } from '@/lib/navigation';
import { Button, IconButton, Stepper, Tag, useToast } from '@/ui';
import type { ImportJobRow } from '@api/lib/queries/imports';
import { IMPORT_STEPS, importPath, SOURCE_LABEL, STATUS_LABEL, stepLabel } from '@api/lib/import/steps';
import { useConfirm } from '@/components/Confirm';
import { useT, type T } from '@/lib/i18n';
import { uploadBig } from '@/lib/big-upload';
import { BIG_UPLOAD } from '@api/lib/big-upload-config';

export const SOURCE_ICON: Record<string, typeof Camera> = { instagram: Camera, files: FolderUp, flickr: Images, rebrickable: Blocks, url: Link2 };
export const SourceIcon = ({ source, size = 16 }: { source: string; size?: number }) => { const I = SOURCE_ICON[source] ?? FolderUp; return <span className="lf-im-iconbox" aria-hidden><I size={size} /></span>; };

/** 안내 상자 안의 한 줄씩 목록 (만들지 못한 묶음 · 읽지 못한 파일 · 건너뛴 파일). 한 문장에 ' · '로 잇지 않고 항목마다 줄을 나눈다 */
export function LineList({ lines, className }: { lines: string[]; className?: string }) {
  return <ul className={className ? `lf-im-lines ${className}` : 'lf-im-lines'}>{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>;
}

/** 단계 화면 머리: 경로 · "Step n of 5" · 스테퍼 · 제목 */
export function StepHead({ step, title, sub, right }: { step: number; title: string; sub?: ReactNode; right?: ReactNode }) {
  const t = useT();
  return (
    <div className="lf-im-head">
      <div className="lf-row lf-row--between"><Crumbs items={[[t('Import'), '/studio/import'], [t('New import')]]} /><span className="lf-caption">{t('Step {n} of {total}', { n: Math.min(step + 1, 5), total: 5 })}</span></div>
      <Stepper steps={IMPORT_STEPS.map((label) => ({ label: t(label) }))} current={step} aria-label={t('Import steps')} />
      <div className="lf-row lf-row--between lf-row--wrap lf-im-head__title" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">{title}</h1>{sub && <p className="lf-caption lf-im-sub">{sub}</p>}</div>
        {right}
      </div>
    </div>
  );
}

/** 아래 고정 줄: 개수 · 이전 · 다음 */
export function SelectionBar({ left, sub, back, next }: { left: ReactNode; sub?: ReactNode; back?: ReactNode; next?: ReactNode }) {
  const t = useT();
  return (
    <div className="lf-im-bar" role="region" aria-label={t('Import actions')}>
      <div className="lf-row lf-row--wrap" style={{ gap: 10, minWidth: 0 }}><b className="lf-im-bar__left">{left}</b>{sub && <span className="lf-caption">{sub}</span>}</div>
      <div className="lf-row" style={{ gap: 8 }}>{back}{next}</div>
    </div>
  );
}

export function StatusTag({ job }: { job: Pick<ImportJobRow, 'status' | 'step' | 'id' | 'source'> }) {
  const t = useT();
  const [, tone] = STATUS_LABEL[job.status] ?? ['', 'neutral'];
  return <Tag color={tone} dot>{t(stepLabel(job))}</Tag>;
}

/** 작업 결과 한 줄 요약 */
export function jobSummary(j: ImportJobRow, t: T): string {
  const s = j.stats;
  if (j.status === 'failed') return j.error ?? t('Couldn’t finish');
  if (j.status === 'complete' || j.status === 'partial') return [s.projects != null && t.plural(s.projects, 'work'), s.posts != null && t.plural(s.posts, 'post'), s.failed ? t('{n} failed', { n: s.failed }) : null].filter(Boolean).join(' · ');
  if (j.status === 'fetching') return t('{pct}% · {n} found', { pct: s.progress ?? 0, n: s.found ?? 0 });
  if (j.status === 'processing') return t('Creating drafts · {pct}%', { pct: s.progress ?? 0 });
  if (j.status === 'cancelled') return t('Cancelled');
  return s.found ? (j.source === 'instagram' ? t('{n} posts found', { n: s.found }) : t('{n} photos found', { n: s.found })) : t('Waiting for files');
}

/** 개요 · 이력의 작업 한 줄 */
export function JobRow({ j, action }: { j: ImportJobRow; action?: ReactNode }) {
  const t = useT();
  return (
    <li className="lf-im-job">
      <SourceIcon source={j.source} />
      <Link href={`/studio/import/history/${j.id}`} className="lf-im-job__main">
        <b className="lf-clamp1">{j.title}</b>
        <span className="lf-caption">{t(SOURCE_LABEL[j.source] ?? j.source)} · {jobSummary(j, t)} · {t.ago(j.createdAt)}</span>
      </Link>
      <StatusTag job={j} />
      {action}
    </li>
  );
}

/** 가져오기를 목록에서 바로 지운다 — 진행 중이든 끝났든. 도는 중이면 먼저 멈춘다. 만든 프로젝트 · 게시물은 남는다 */
export function DeleteJobButton({ j }: { j: ImportJobRow }) {
  const t = useT(); const router = useRouter(); const ask = useConfirm(); const { toast } = useToast();
  return <IconButton size="sm" variant="ghost" icon={<Trash2 size={16} />} aria-label={t('Delete import')} title={t('Delete import')} onClick={async () => {
    // 끝난 가져오기는 이력만 지운다 (만든 프로젝트 · 게시물은 남는다). 진행 중이면 올린 파일과 진행 상황도 같이 사라진다
    const finished = ['complete', 'partial', 'failed', 'cancelled'].includes(j.status);
    if (!(await ask({ title: finished ? t('Delete this import from your history? Works it created stay.') : t('Delete this import? Its uploaded files and progress are removed, and this can’t be undone. Works it already created stay.'), confirmLabel: t('Delete') }))) return;
    if (j.status === 'fetching' || j.status === 'processing') await cancelImport(j.id);
    const r = await deleteImport(j.id);
    if (r?.error) toast({ title: r.error, tone: 'danger' }); else router.refresh();
  }} />;
}

export const ContinueButton = ({ j }: { j: ImportJobRow }) => { const t = useT(); return <LinkButton href={importPath(j)} size="sm">{t('Continue')}</LinkButton>; };

/** 출처 카드 (IMP-01 · 02) */
export function SourceCard({ source, title, sub, soon, selected, onClick, href }: { source: string; title: string; sub: string; soon?: boolean; selected?: boolean; onClick?: () => void; href?: string }) {
  const t = useT();
  const body = (
    <>
      <span className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}><SourceIcon source={source} size={20} />{soon && <Tag color="neutral">{t('Coming soon')}</Tag>}</span>
      <b>{title}</b><span className="lf-caption">{sub}</span>
    </>
  );
  if (soon) return <div className="lf-im-source" aria-disabled="true">{body}</div>;
  if (href) return <Link className="lf-im-source" href={href}>{body}</Link>;
  return <button type="button" className="lf-im-source" data-selected={selected || undefined} aria-pressed={selected} onClick={onClick}>{body}</button>;
}

export const day = (t: T, iso: string | null) => (iso ? t.date(iso, { month: 'short', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : t('No date'));
/** 본문 첫 줄 (해시태그 빼고) — 카드 제목 */
export const captionTitle = (s: string, t: T) => (s.split('\n').map((l) => l.replace(/#[\p{L}\p{N}_]+/gu, '').trim()).find(Boolean) ?? '').slice(0, 90) || t('Untitled post');

/** 큰 압축은 XHR로 — 올리는 비율을 보여 준다 (오류 문장은 영어 — 부르는 쪽이 t()로 옮긴다) */
export function uploadArchive(jobId: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  // 20MB를 넘는 압축은 조각으로 (lib/big-upload): 이 서버가 Workers일 때 요청 본문 한도 · 메모리를 넘지 않게. 작은 것은 예전처럼 한 요청
  if (file.size > BIG_UPLOAD.inlineTotalBytes) return uploadBig(file, { purpose: 'import-archive', importId: jobId, onBytes: (sent) => onProgress(Math.round((sent / file.size) * 100)) }).then(() => undefined);
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/import/${jobId}/archive`);
    x.setRequestHeader('x-lefa-rpc', '1'); x.setRequestHeader('content-type', 'application/zip');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => { if (x.status < 300) resolve(); else { try { reject(new Error(JSON.parse(x.responseText).error)); } catch { reject(new Error('The upload failed.')); } } };
    x.onerror = () => reject(new Error('The upload stopped. Check your connection and try again.'));
    x.send(file);
  });
}

export const CancelButton = ({ onClick, children }: { onClick: () => void; children?: ReactNode }) => { const t = useT(); return <Button variant="ghost" onClick={onClick}>{children ?? t('Cancel import')}</Button>; };
