import { CircleCheck, CircleX, Clock, LoaderCircle } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { StepHead } from '@/components/import/Bits';
import { LinkButton } from '@/components/LinkButton';
import { RefreshWhile } from '@/components/studio/RefreshWhile';
import { apiClientLoader } from '@/lib/api';
import { studioTitle } from '@/lib/meta';
import { Progress } from '@/ui';
import type { load } from '@api/loaders/studio-import-step';

export const clientLoader = apiClientLoader<typeof load>('studio-import-step');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Creating drafts');

// IMP-09 초안 만드는 중 — 끝나면 로더가 완료 화면으로 보낸다
export default function ImportProcessing() {
  const { job, groups, items, projects } = useLoaderData<typeof clientLoader>();
  const pct = job.stats.progress ?? 0;
  const now = groups.find((g) => g.status === 'pending');
  const line = (g: (typeof groups)[number]) => {
    const its = items.filter((i) => i.groupId === g.id); const n = its.reduce((a, i) => a + i.media.length, 0); const logs = its.filter((i) => i.role === 'build_log').length;
    const dest = g.mode === 'existing' ? `Adding to ${projects.find((p) => p.id === g.targetProjectId)?.title ?? 'your project'}` : g.title;
    return `${dest} · ${n} ${n === 1 ? 'photo' : 'photos'}${logs ? ` · ${logs} build log ${logs === 1 ? 'post' : 'posts'}` : ''}`;
  };
  return (
    <div className="lf-stack lf-im-page" style={{ gap: 20 }}>
      <RefreshWhile active ms={1500} />
      <StepHead step={4} title="Creating your drafts" sub="You can leave this page — we’ll notify you when it’s done." />
      <div className="lf-im-center">
        <section className="lf-panel lf-im-progress" aria-live="polite">
          <span className="lf-im-spin" aria-hidden><LoaderCircle size={24} className="lf-spin" /></span>
          <h2 className="lf-h2">Importing creations</h2>
          <b className="lf-im-pct">{pct}%</b>
          <Progress value={pct} label="Creating drafts" />
          <ul className="lf-im-checks">
            {groups.map((g) => <li key={g.id} data-state={g.status === 'done' ? 'done' : g.status === 'failed' ? 'failed' : g === now ? 'now' : 'todo'}>
              {g.status === 'done' ? <CircleCheck size={16} /> : g.status === 'failed' ? <CircleX size={16} /> : g === now ? <LoaderCircle size={16} className="lf-spin" /> : <Clock size={16} />}{line(g)}</li>)}
            <li data-state="todo"><Clock size={16} />Finishing up</li>
          </ul>
        </section>
        <LinkButton href="/studio" variant="ghost">Go to Studio</LinkButton>
      </div>
    </div>
  );
}
