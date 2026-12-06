// 만든 이미지 · 회전 영상 카드 목록 (MED10 · D4 MLS01b Exports)과 이번 달 사용량 막대 — Studio › Media의 지금 화면과 Media Lab v2의 Exports 탭이 같이 쓴다.
// 파일은 서버에 없다 — 작은 그림 · 내려받기는 이 기기의 브라우저 저장소(lib/media/store)에서.
// 실패 · 끊김 · 취소된 것은 카드에서 바로 "Try again"(같은 설정, retryMedia) — 다른 것을 만드는 중이면 대기열에 넣을 수 있다 (lib/media/queue)
import { Box, Download, MoreHorizontal, RefreshCw, Video } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, DropdownMenu, IconButton, MenuItem, Progress, Tag, useToast } from 'ultima-ds';
import { mediaDownloaded, retryMedia } from '@/actions/media';
import Link from '@/components/Link';
import { QueueOffer } from '@/components/media/Queue';
import { useT, type T } from '@/lib/i18n';
import { enqueue } from '@/lib/media/queue';
import { startRun } from '@/lib/media/runner';
import { fileName, getResult, localResults, saveFile } from '@/lib/media/store';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import type { MediaFormat } from '@api/lib/media-config';
import type { ActiveJob, MediaJobRow } from '@api/lib/media-jobs';
import type { MediaUsage } from '@api/lib/media-limits';
import { turntable } from '@api/lib/media-layout';

export function Meter({ u, icon, label }: { u: MediaUsage; icon: ReactNode; label: string }) {
  const t = useT(); const full = u.limit !== null && u.used >= u.limit;
  return (
    <div className="lf-mmeter" data-full={full || undefined}>
      <div className="lf-row lf-row--between"><span className="lf-row lf-muted">{icon}{label}</span><b className="lf-mmeter__n">{u.limit === null ? t('{used} · no limit', { used: u.used }) : t('{used} of {limit}', { used: u.used, limit: u.limit })}</b></div>
      {u.limit !== null && <Progress value={Math.min(u.used, u.limit)} max={u.limit} tone={full ? 'danger' : 'neutral'} label={label} />}
    </div>
  );
}

const statusOf = (t: T, j: MediaJobRow) => j.status === 'rendering' ? <Tag color="info" dot>{t('Rendering · {pct}%', { pct: j.progress })}</Tag>
  : j.status === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : j.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="neutral" dot>{t('Stopped')}</Tag>;

export function JobGrid({ jobs, creator, label }: { jobs: MediaJobRow[]; creator: string; label: string }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const { viewer } = useRoot();
  const [retrying, setRetrying] = useState<string | null>(null); const inflight = useRef(false);
  const [offer, setOffer] = useState<{ job: MediaJobRow; active: ActiveJob } | null>(null);
  const [local, setLocal] = useState<Map<string, { thumb: string | null; at: number }>>(new Map());
  useEffect(() => { void localResults().then(setLocal); }, [jobs]);

  const download = async (j: MediaJobRow) => {
    const r = await getResult(j.id); if (!r) return;
    saveFile(r.blob, fileName(j.work?.title ?? 'lefa-media', j.aspect, j.format)); void mediaDownloaded(j.id);
  };
  const labelsOf = (title: string) => ({ title, byline: t('by {name}', { name: creator }) });
  /** Try again: 같은 작품 · 종류 · 비율 · 형식 · 설정으로 새 작업 (서버가 다시 확인한다). 누르는 동안 버튼을 막는다 — 두 번 눌려도 서버가 하나만 시작한다 */
  const retry = async (j: MediaJobRow) => {
    if (!j.work || inflight.current) return;
    inflight.current = true; setRetrying(j.id); setOffer(null);
    try {
      const r = await retryMedia(j.id);
      if ('error' in r) {
        if (r.code === 'busy' && r.active) setOffer({ job: j, active: r.active });
        else toast({ title: t(r.error), tone: 'danger' });
        return;
      }
      startRun({ id: r.jobId, token: r.token, kind: j.kind, aspect: j.aspect, format: j.format as MediaFormat, revisionId: r.revisionId, settings: j.settings, labels: labelsOf(j.work.title), title: j.work.title });
      router.push(`/studio/media/${r.jobId}`);
    } finally { inflight.current = false; setRetrying(null); }
  };
  const queueOffer = () => {
    const j = offer?.job; setOffer(null);
    if (!j?.work || !viewer) return;
    const ok = enqueue(viewer.id, { projectId: j.work.id, mediaProjectId: j.mediaProjectId, kind: j.kind, aspect: j.aspect, format: j.format as MediaFormat, settings: j.settings, title: j.work.title, labels: labelsOf(j.work.title) });
    toast(ok ? { title: t('Added to the queue'), tone: 'success' } : { title: t('The queue is full'), tone: 'danger' });
  };
  return <>
    {offer && <QueueOffer active={offer.active} onAdd={queueOffer} onClose={() => setOffer(null)} />}
    <ul className="lf-mgrid" aria-label={label}>
      {jobs.map((j) => {
        const l = local.get(j.id); const href = `/studio/media/${j.id}`;
        const thumb = l?.thumb ?? j.work?.cover ?? null;
        return (
          <li key={j.id} className="lf-mcard" data-status={j.status}>
            <Link href={href} className="lf-mcard__thumb" aria-label={t('Open {title}', { title: j.work?.title ?? t('Deleted work') })}>
              <span className="lf-mcard__frame" style={{ aspectRatio: j.aspect.replace(':', ' / ') }}>{thumb ? <img src={thumb} alt="" loading="lazy" /> : <Box size={20} aria-hidden />}</span>
              {j.kind === 'video' && <span className="lf-pill lf-mcard__len"><Video size={12} aria-hidden />{t('{n} s', { n: turntable(j.settings.speed).seconds })}</span>}
            </Link>
            <div className="lf-mcard__body">
              <b className="lf-clamp1">{j.work?.title ?? t('Deleted work')}</b>
              <span className="lf-caption">{[j.kind === 'video' ? t('Turntable') : t('Image'), j.aspect, j.status === 'ready' || j.kind === 'image' ? j.format.toUpperCase() : null].filter(Boolean).join(' · ')}</span>
              <div className="lf-row lf-row--between">
                {statusOf(t, j)}
                <span className="lf-row" style={{ gap: 2 }}>
                  {j.status === 'rendering' && <Link href={href} className="lf-mcard__open">{t('Open')}</Link>}
                  {j.status === 'ready' && <IconButton variant="ghost" size="sm" icon={<Download size={16} />} aria-label={l ? t('Download') : t('Not on this device')} disabled={!l} onClick={() => download(j)} />}
                  {j.work && (
                    <DropdownMenu aria-label={t('More')} trigger={<IconButton variant="ghost" size="sm" icon={<MoreHorizontal size={16} />} aria-label={t('More for {title}', { title: j.work.title })} />}>
                      <MenuItem onClick={() => router.push(href)}>{t('Open')}</MenuItem>
                      <MenuItem onClick={() => router.push(`/studio/media/new?work=${j.work!.id}&from=${j.id}&kind=${j.kind}${j.mediaProjectId ? `&mp=${j.mediaProjectId}` : ''}`)}>{t('Make another')}</MenuItem>
                    </DropdownMenu>
                  )}
                </span>
              </div>
              {j.status === 'rendering' && <Progress value={j.progress} label={t('Progress')} />}
              {(j.status === 'failed' || j.status === 'interrupted' || j.status === 'cancelled') && j.work && (
                <Button size="sm" variant="secondary" fullWidth leadingIcon={<RefreshCw size={14} />} loading={retrying === j.id} disabled={!!retrying} onClick={() => retry(j)}
                  aria-label={t('Try again: {title}', { title: `${j.work.title} · ${j.kind === 'video' ? t('Turntable') : t('Image')} ${j.aspect}` })}>{t('Try again')}</Button>
              )}
              <span className="lf-caption">{j.status === 'failed' ? t(j.error ?? 'Something went wrong.') : j.status === 'interrupted' ? t('The tab was closed before it finished') : j.status === 'cancelled' ? t('Cancelled') : t.ago(j.createdAt)}</span>
            </div>
          </li>
        );
      })}
    </ul>
  </>;
}
