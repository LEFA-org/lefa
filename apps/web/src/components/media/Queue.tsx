// Media Lab 대기열 (MED-02): 기다리는 것 · 순서 · 빼기 (lib/media/queue). Studio › Media 목록 · 작업 화면 · 편집 화면 옆에 같은 상자로.
// 한 번에 하나를 만드는 중이라 시작하지 못했을 때(busy)는 QueueOffer가 "Add to queue"를 건넨다
import { Info, ListPlus } from 'lucide-react';
import { useEffect } from 'react';
import { Alert, Button, Tag } from 'ultima-ds';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { QUEUE_MAX, clearMediaQueue, dismissQueueNotice, removeQueued, resumeQueue, useMediaQueue } from '@/lib/media/queue';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import type { ActiveJob } from '@api/lib/media-jobs';

export function QueuePanel() {
  const t = useT(); const router = useRouter(); const { viewer } = useRoot();
  const q = useMediaQueue(viewer?.id ?? null);
  // 대기열이 다음 것을 시작했다 — 목록 · 진행 화면의 서버 상태를 다시 읽는다
  useEffect(() => { if (q.started) router.refresh(); }, [q.started?.jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!q.items.length && !q.notice && !q.started) return null;
  const kindName = (k: string) => (k === 'video' ? t('Turntable') : t('Image'));
  return (
    <section className="lf-mpanel lf-mqueue" aria-labelledby="media-queue-title" data-testid="media-queue">
      <div className="lf-row lf-row--between">
        <h2 id="media-queue-title" className="lf-mpanel__title">{t('Queue')}</h2>
        {q.items.length > 0 && <Tag color="neutral">{t('{n} of {max} waiting', { n: q.items.length, max: QUEUE_MAX })}</Tag>}
      </div>
      <div aria-live="polite" className="lf-stack" style={{ gap: 8 }}>
        {q.notice?.kind === 'limit' && (
          <Alert tone="warning" onClose={dismissQueueNotice} title={q.notice.mediaKind === 'video' ? t('You’ve made all your videos for this month.') : t('You’ve made all your images for this month.')}>
            {q.notice.mediaKind === 'video' ? t('{n} queued videos were removed from the queue.', { n: q.notice.removed }) : t('{n} queued images were removed from the queue.', { n: q.notice.removed })}
          </Alert>
        )}
        {q.notice?.kind === 'dropped' && (
          <Alert tone="danger" onClose={dismissQueueNotice} title={t('“{title}” couldn’t start', { title: q.notice.title })}>{t(q.notice.error)} {t('It was removed from the queue.')}</Alert>
        )}
        {q.started && !q.notice && (
          <Alert tone="success" onClose={dismissQueueNotice} title={t('Started “{title}” from the queue.', { title: q.started.title })}
            actions={<LinkButton href={`/studio/media/${q.started.jobId}`} size="sm">{t('Open it')}</LinkButton>} />
        )}
      </div>
      {q.items.length > 0 && <>
        <ol className="lf-mqueue__list" aria-label={t('Waiting in the queue')}>
          {q.items.map((it, i) => (
            <li key={it.id} className="lf-mqueue__item">
              <span className="lf-mqueue__n" aria-hidden>{i + 1}</span>
              <span className="lf-mqueue__text">
                <b className="lf-clamp1">{it.title}</b>
                <span className="lf-caption">{[kindName(it.kind), it.aspect, i === 0 ? t('Next up') : t('#{n} in line', { n: i + 1 })].join(' · ')}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => removeQueued(it.id)} aria-label={t('Remove {title} from the queue', { title: `${it.title} · ${kindName(it.kind)} ${it.aspect}` })}>{t.ctx('Remove', 'queue')}</Button>
            </li>
          ))}
        </ol>
        {q.running
          ? <p className="lf-caption lf-row" style={{ alignItems: 'flex-start' }}><Info size={14} aria-hidden style={{ flex: 'none', marginTop: 2 }} />{t('The queue runs while this tab stays open — everything is made on this device, one at a time.')}</p>
          : <>
            <p className="lf-caption">{t('These were waiting when the tab closed. Start them here; they run while this tab stays open.')}</p>
            <div className="lf-row lf-row--wrap">
              <Button size="sm" variant="primary" onClick={resumeQueue}>{t('Start the queue')}</Button>
              <Button size="sm" variant="ghost" onClick={clearMediaQueue}>{t('Clear the queue')}</Button>
            </div>
          </>}
      </>}
    </section>
  );
}

/** 다른 것을 만드는 중이라 시작하지 못했다(busy): 기다렸다가 시작하도록 대기열에 넣거나, 만드는 것을 연다 */
export function QueueOffer({ active, onAdd, onClose }: { active: ActiveJob; onAdd: () => void; onClose: () => void }) {
  const t = useT(); const { viewer } = useRoot();
  const full = useMediaQueue(viewer?.id ?? null).items.length >= QUEUE_MAX;
  return (
    <Alert tone="info" title={t('One at a time')} onClose={onClose}
      actions={<>{!full && <Button size="sm" variant="primary" leadingIcon={<ListPlus size={14} />} onClick={onAdd}>{t('Add to queue')}</Button>}<LinkButton href={`/studio/media/${active.id}`} size="sm">{t('Open it')}</LinkButton></>}>
      {full ? t('“{title} · {aspect}” is still rendering ({pct}%), and the queue is full ({max}). Remove one from the queue or wait.', { title: active.title, aspect: active.aspect, pct: active.progress, max: QUEUE_MAX })
        : t('“{title} · {aspect}” is still rendering ({pct}%). Add this one to the queue and it starts when that one is done.', { title: active.title, aspect: active.aspect, pct: active.progress })}
    </Alert>
  );
}
