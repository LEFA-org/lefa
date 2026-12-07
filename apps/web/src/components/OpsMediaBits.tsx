// Ops › Media (IA-22)가 목록 · 작업 하나에서 함께 쓰는 것: 상태 태그 · 크기 · 걸린 시간 · 확인 창이 있는 staff 조치 (취소 · 끊김 표시 · 변환 취소)
import { useState, useTransition } from 'react';
import { cancelMediaConversion, cancelMediaJob, interruptMediaJob } from '@/actions/ops-media';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Alert, Button, Dialog, Tag, useToast } from '@/ui';
import '@/styles/media-w2d.css';

type Tone = 'info' | 'success' | 'danger' | 'warning' | 'neutral';
export const JOB_STATE: Record<string, [string, Tone]> = {
  rendering: ['Rendering', 'info'], stuck: ['Stuck', 'warning'], ready: ['Done', 'success'], failed: ['Failed', 'danger'], cancelled: ['Cancelled', 'neutral'], interrupted: ['Interrupted', 'neutral'],
};
export const UPLOAD_STATE: Record<string, [string, Tone]> = {
  waiting: ['Waiting to convert', 'info'], converting: ['Converting', 'info'], ready: ['Ready', 'success'], failed: ['Failed', 'danger'], cancelled: ['Cancelled', 'neutral'], missing: ['Version deleted', 'warning'],
};
export const PROJECT_STATUS: Record<string, [string, Tone]> = { draft: ['Draft', 'neutral'], ready: ['Ready', 'success'], archived: ['Archived', 'neutral'] };
export function OpsTag({ map, s }: { map: Record<string, [string, Tone]>; s: string }) {
  const t = useT(); const [l, c] = map[s] ?? [s, 'neutral' as Tone];
  return <Tag color={c} dot>{t(l)}</Tag>;
}

export const mb = (t: T, n: number | null) => (n === null ? '—' : n >= 1024 ** 3 ? t('{n} GB', { n: (n / 1024 ** 3).toFixed(2) }) : t('{n} MB', { n: (n / 1024 ** 2).toFixed(1) }));
export const took = (t: T, ms: number | null) => {
  if (ms === null) return '—';
  const s = ms / 1000;
  return s < 60 ? t('{n} s', { n: s.toFixed(1) }) : t('{m} min {s} s', { m: Math.floor(s / 60), s: Math.round(s % 60) });
};
export const when = (t: T, iso: string | null) => (iso ? t.date(iso, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) : '—');
export const short = (id: string) => id.slice(0, 8);

type Kind = 'cancel' | 'interrupt' | 'conversion';
const COPY: Record<Kind, { title: string; body: string; confirm: string; done: string }> = {
  cancel: { title: 'Cancel this job?', body: 'The browser making it stops at its next check-in. It won’t count toward their limit, and they can start it again.', confirm: 'Cancel job', done: 'Job cancelled' },
  interrupt: { title: 'Mark this job interrupted?', body: 'Its browser stopped checking in, so it isn’t being made any more. This frees their slot and it won’t count toward their limit.', confirm: 'Mark interrupted', done: 'Marked interrupted' },
  conversion: { title: 'Cancel this conversion?', body: 'The converter stops and nothing is kept from it. The version shows as cancelled, and the file they uploaded isn’t changed.', confirm: 'Cancel conversion', done: 'Conversion cancelled' },
};
const RUN: Record<Kind, (id: string) => ReturnType<typeof cancelMediaJob>> = { cancel: cancelMediaJob, interrupt: interruptMediaJob, conversion: cancelMediaConversion };

/** staff 조치 버튼 + 확인 창. 끝나면 화면을 다시 읽는다. label: 화면 낭독기가 읽는 대상 (어느 줄의 단추인지) */
export function OpsMediaAction({ kind, id, label, size = 'sm' }: { kind: Kind; id: string; label: string; size?: 'sm' | 'md' }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  const [open, setOpen] = useState(false); const [error, setError] = useState<string | null>(null);
  const c = COPY[kind];
  const submit = () => start(async () => {
    const r = await RUN[kind](id);
    if (r && 'ok' in r) { toast({ title: r.changed ? t(c.done) : t('Nothing changed — it was already done.'), tone: r.changed ? 'success' : 'info' }); setOpen(false); router.refresh(); return; }
    setError(r?.error ?? 'Something went wrong.');
  });
  return (
    <>
      <Button variant={kind === 'interrupt' ? 'secondary' : 'ghost'} size={size} className="lf-mw2d-act" aria-label={`${t(c.confirm)} · ${label}`} onClick={() => { setError(null); setOpen(true); }}>{t(c.confirm)}</Button>
      {open && (
        <Dialog open onOpenChange={(o) => { if (!o) setOpen(false); }} title={t(c.title)} description={t(c.body)} dismissible={false}
          footer={<><Button variant="ghost" onClick={() => setOpen(false)}>{t('Keep it')}</Button><Button variant="danger" loading={pending} onClick={submit}>{t(c.confirm)}</Button></>}>
          <div className="lf-stack" style={{ gap: 8 }}>
            {error && <Alert tone="danger" title={t(error)} />}
            <p className="lf-caption">{t('This goes to the audit log with your name.')}</p>
          </div>
        </Dialog>
      )}
    </>
  );
}
