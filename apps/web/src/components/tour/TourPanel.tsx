// 작업 화면의 "Web tour" 칸 (R05 · 작품에 넣기): 작업에 작품이 연결돼 있으면 그 작품, 아니면 내 작품을 고른다. 넣기만으로는 공개되지 않는다
import { Route } from 'lucide-react';
import { useState } from 'react';
import { Button, NativeSelect, useToast } from 'ultima-ds';
import { linkTour } from '@/actions/web-tours';
import Link from '@/components/Link';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { ProjectDetail } from '@api/lib/media-projects';

type Data = { points: number; problem: string | null; tours: { workId: string; workTitle: string; status: string; differs: boolean }[] };

export function TourPanel({ project: p, works, tour }: { project: ProjectDetail; works: { id: string; title: string }[]; tour: Data }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [pick, setPick] = useState(works[0]?.id ?? ''); const [busy, setBusy] = useState(false);
  const target = p.work?.id ?? pick;
  const add = async () => {
    setBusy(true);
    try {
      const r = await linkTour(p.id, target);
      if ('error' in r) toast({ title: t(r.error), tone: 'danger' });
      else router.push(`/studio/projects/${r.workId}/tour`);
    } finally { setBusy(false); }
  };
  const added = tour.tours.some((x) => x.workId === p.work?.id);
  return (
    <section className="lf-panel lf-stack" aria-labelledby="mp-tour" data-testid="tour-panel">
      <b id="mp-tour">{t('Web tour')}</b>
      {tour.tours.map((x) => (
        <div key={x.workId} className="lf-stack" style={{ gap: 2 }}>
          <Link href={`/studio/projects/${x.workId}/tour`} className="lf-link">{t('Open the tour on {title}', { title: x.workTitle })}</Link>
          <span className="lf-caption">{x.status !== 'published' ? t('Not published') : x.differs ? t('Different from the published version') : t.ctx('Published', 'tour')}</span>
        </div>
      ))}
      {tour.points === 0 ? <span className="lf-caption">{t(tour.problem!)}</span>
        : !p.work && !works.length ? <span className="lf-caption">{t('Make a work in Studio first, then add the tour to it.')}</span>
        : !added && (
          <div className="lf-row lf-row--wrap">
            {!p.work && <NativeSelect aria-label={t('Work for the web tour')} value={pick} onChange={(e) => setPick(e.currentTarget.value)}>{works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</NativeSelect>}
            <Button size="sm" leadingIcon={<Route size={14} />} loading={busy} disabled={!target} onClick={() => void add()}>{t('Put a web tour on the work')}</Button>
          </div>
        )}
      <span className="lf-caption">{t('Adding a tour doesn’t publish anything. You preview it first.')}</span>
    </section>
  );
}
