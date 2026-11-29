// Studio › Import 공용 조각 (Figma IMP 줄)
import { Blocks, Camera, FolderUp, Images, Link2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Crumbs } from '@/components/commerce/Bits';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Button, Stepper, Tag } from '@/ui';
import type { ImportJobRow } from '@api/lib/queries/imports';
import { IMPORT_STEPS, importPath, SOURCE_LABEL, STATUS_LABEL, stepLabel } from '@api/lib/import/steps';
import { timeAgo } from '@api/lib/view';

export const SOURCE_ICON: Record<string, typeof Camera> = { instagram: Camera, files: FolderUp, flickr: Images, rebrickable: Blocks, url: Link2 };
export const SourceIcon = ({ source, size = 16 }: { source: string; size?: number }) => { const I = SOURCE_ICON[source] ?? FolderUp; return <span className="lf-im-iconbox" aria-hidden><I size={size} /></span>; };

/** 단계 화면 머리: 경로 · "Step n of 5" · 스테퍼 · 제목 */
export function StepHead({ step, title, sub, right }: { step: number; title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="lf-im-head">
      <div className="lf-row lf-row--between"><Crumbs items={[['Import', '/studio/import'], ['New import']]} /><span className="lf-caption">Step {Math.min(step + 1, 5)} of 5</span></div>
      <Stepper steps={IMPORT_STEPS.map((label) => ({ label }))} current={step} aria-label="Import steps" />
      <div className="lf-row lf-row--between lf-row--wrap lf-im-head__title" style={{ gap: 12, alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 6 }}><h1 className="lf-title">{title}</h1>{sub && <p className="lf-caption lf-im-sub">{sub}</p>}</div>
        {right}
      </div>
    </div>
  );
}

/** 아래 고정 줄: 개수 · 이전 · 다음 */
export function SelectionBar({ left, sub, back, next }: { left: ReactNode; sub?: ReactNode; back?: ReactNode; next?: ReactNode }) {
  return (
    <div className="lf-im-bar" role="region" aria-label="Import actions">
      <div className="lf-row lf-row--wrap" style={{ gap: 10, minWidth: 0 }}><b className="lf-im-bar__left">{left}</b>{sub && <span className="lf-caption">{sub}</span>}</div>
      <div className="lf-row" style={{ gap: 8 }}>{back}{next}</div>
    </div>
  );
}

export function StatusTag({ job }: { job: Pick<ImportJobRow, 'status' | 'step' | 'id' | 'source'> }) {
  const [, tone] = STATUS_LABEL[job.status] ?? ['', 'neutral'];
  return <Tag color={tone} dot>{stepLabel(job)}</Tag>;
}

/** 작업 결과 한 줄 요약 */
export function jobSummary(j: ImportJobRow): string {
  const s = j.stats;
  if (j.status === 'failed') return j.error ?? 'Couldn’t finish';
  if (j.status === 'complete' || j.status === 'partial') return [s.projects != null && `${s.projects} ${s.projects === 1 ? 'project' : 'projects'}`, s.posts != null && `${s.posts} ${s.posts === 1 ? 'post' : 'posts'}`, s.failed ? `${s.failed} failed` : null].filter(Boolean).join(' · ');
  if (j.status === 'fetching') return `${s.progress ?? 0}% · ${s.found ?? 0} found`;
  if (j.status === 'processing') return `Creating drafts · ${s.progress ?? 0}%`;
  if (j.status === 'cancelled') return 'Cancelled';
  return s.found ? `${s.found} ${j.source === 'instagram' ? 'posts' : 'photos'} found` : 'Waiting for files';
}

/** 개요 · 이력의 작업 한 줄 */
export function JobRow({ j, action }: { j: ImportJobRow; action?: ReactNode }) {
  return (
    <li className="lf-im-job">
      <SourceIcon source={j.source} />
      <Link href={`/studio/import/history/${j.id}`} className="lf-im-job__main">
        <b className="lf-clamp1">{j.title}</b>
        <span className="lf-caption">{SOURCE_LABEL[j.source]} · {jobSummary(j)} · {timeAgo(j.createdAt)}</span>
      </Link>
      <StatusTag job={j} />
      {action}
    </li>
  );
}

export const ContinueButton = ({ j }: { j: ImportJobRow }) => <LinkButton href={importPath(j)} size="sm">Continue</LinkButton>;

/** 출처 카드 (IMP-01 · 02) */
export function SourceCard({ source, title, sub, soon, selected, onClick, href }: { source: string; title: string; sub: string; soon?: boolean; selected?: boolean; onClick?: () => void; href?: string }) {
  const body = (
    <>
      <span className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}><SourceIcon source={source} size={20} />{soon && <Tag color="neutral">Coming soon</Tag>}</span>
      <b>{title}</b><span className="lf-caption">{sub}</span>
    </>
  );
  if (soon) return <div className="lf-im-source" aria-disabled="true">{body}</div>;
  if (href) return <Link className="lf-im-source" href={href}>{body}</Link>;
  return <button type="button" className="lf-im-source" data-selected={selected || undefined} aria-pressed={selected} onClick={onClick}>{body}</button>;
}

export const plural = (n: number, w: string, many = `${w}s`) => `${n.toLocaleString('en')} ${n === 1 ? w : many}`;
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : 'No date');
/** 본문 첫 줄 (해시태그 빼고) — 카드 제목 */
export const captionTitle = (s: string) => (s.split('\n').map((l) => l.replace(/#[\p{L}\p{N}_]+/gu, '').trim()).find(Boolean) ?? '').slice(0, 90) || 'Untitled post';

/** 큰 압축은 XHR로 — 올리는 비율을 보여 준다 */
export function uploadArchive(jobId: string, file: File, onProgress: (pct: number) => void): Promise<void> {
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

export const CancelButton = ({ onClick, children = 'Cancel import' }: { onClick: () => void; children?: ReactNode }) => <Button variant="ghost" onClick={onClick}>{children}</Button>;
