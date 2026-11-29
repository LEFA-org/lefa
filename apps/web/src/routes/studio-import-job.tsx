import { CircleCheck, Clock, LoaderCircle } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { cancelImport } from '@/actions/imports';
import { StepHead } from '@/components/import/Bits';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { Button, Progress } from '@/ui';
import type { load } from '@api/loaders/studio-import-job';

export const clientLoader = apiClientLoader<typeof load>('studio-import-job');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Import');

// IMP-05 압축 읽는 중 — 다 읽으면 로더가 고르기로 보낸다
export default function ImportJob() {
  const { job } = useLoaderData<typeof clientLoader>();
  const router = useRouter();
  const s = job.stats; const pct = s.progress ?? 0;
  const steps: [string, 'done' | 'now' | 'todo'][] = [
    ['File uploaded', 'done'],
    [s.found ? `Found ${s.found.toLocaleString('en')} ${job.source === 'instagram' ? 'posts' : 'photos'}` : 'Finding posts', s.found ? 'done' : 'now'],
    [s.stage ?? 'Copying photos', s.found ? 'now' : 'todo'],
    ['Ready to choose', 'todo'],
  ];
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <RefreshWhile active ms={1500} />
      <StepHead step={0} title={job.source === 'instagram' ? 'Reading your archive' : 'Reading your files'} sub="This can take a few minutes for a large archive." />
      <div className="lf-im-center">
        <section className="lf-panel lf-im-progress" aria-live="polite">
          <span className="lf-im-spin" aria-hidden><LoaderCircle size={24} className="lf-spin" /></span>
          <h2 className="lf-h2">{job.source === 'instagram' ? 'Collecting posts' : 'Collecting photos'}</h2>
          <b className="lf-im-pct">{pct}%</b>
          <Progress value={pct} label="Collecting" />
          <ul className="lf-im-checks">{steps.map(([l, st]) => <li key={l} data-state={st}>{st === 'done' ? <CircleCheck size={16} /> : st === 'now' ? <LoaderCircle size={16} className="lf-spin" /> : <Clock size={16} />}{l}</li>)}</ul>
          <p className="lf-caption">You can leave this page. We’ll keep going — come back from Studio › Import.</p>
        </section>
        <div className="lf-im-mini">
          <div><b>{s.found ?? 0}</b><span className="lf-caption">{job.source === 'instagram' ? 'Posts found' : 'Photos found'}</span></div>
          <div><b>{s.duplicates ?? 0}</b><span className="lf-caption">Already imported</span></div>
          <div><b>{s.fetchFailed ?? 0}</b><span className="lf-caption">Couldn’t read</span></div>
        </div>
        <Button variant="ghost" onClick={async () => { if (!confirm('Cancel this import? Uploaded files are removed.')) return; await cancelImport(job.id); router.push('/studio/import'); }}>Cancel import</Button>
      </div>
    </div>
  );
}
