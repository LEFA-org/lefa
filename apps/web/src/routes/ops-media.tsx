import { Info } from 'lucide-react';
import { useLoaderData, useNavigation } from 'react-router';
import Link from '@/components/Link';
import { BarList, DayChart, DaysHelp, day } from '@/components/studio/Analytics';
import { Stat } from '@/components/ops/Bits';
import { JOB_STATE, OpsMediaAction, OpsTag, PROJECT_STATUS, UPLOAD_STATE, mb, short, took, when } from '@/components/OpsMediaBits';
import { OpsSearch } from '@/components/OpsBits';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { EmptyState, NativeSelect, SegmentedControl } from '@/ui';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { OPS_DAYS, OPS_ERROR_CODES, OPS_JOB_STATES, OPS_LIST_MAX, OPS_PROJECT_STATUSES, OPS_UPLOAD_STATES, USAGE_DAYS } from '@api/lib/media-ops-config';
import type { load } from '@api/loaders/ops-media';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-media');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Media · Ops');

type Data = Awaited<ReturnType<typeof load>>;
const VIEWS = [['jobs', 'Jobs'], ['projects', 'Projects'], ['uploads', 'Model uploads'], ['usage', 'Usage']] as const;
const DAYS: Record<string, string> = { '1': 'Today only', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days', all: 'All time' };
const who = (t: T, h: string | null) => (h ? `@${h}` : t('No handle'));

/** 주소의 거르기를 하나 바꾼다 (빈 값이면 뺀다). view는 늘 남긴다 */
function useFilter(view: string, current: Record<string, string>) {
  const router = useRouter();
  return (key: string, value: string) => {
    const q = new URLSearchParams(Object.entries({ ...current, [key]: value }).filter(([, v]) => v));
    if (view !== 'jobs') q.set('view', view); else q.delete('view');
    router.push(`/ops/media${q.size ? `?${q}` : ''}`, { scroll: false });
  };
}

/**
 * Ops › Media (IA-22 · N-13 · S-1): Media Lab 작업 · 프로젝트 · 모델 올리기 · 사용량. staff만 (로더가 requireStaff).
 * 계정은 핸들만, 프로젝트는 id · 상태 · 크기 · 개수만 — 장면 · 글자 · 파일 이름 · 파일은 보이지 않는다. 조치는 확인 창 → audit_log
 */
export default function OpsMedia() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const nav = useNavigation();
  const loading = nav.state === 'loading' && nav.location.pathname === '/ops/media';
  return (
    <div className="lf-stack lf-mw2d" style={{ gap: 16 }} aria-busy={loading || undefined}>
      <header className="ops-lead">
        <h2 className="ops-sr">{t('Media Lab')}</h2>
        <p className="ops-meta">{t('Jobs, projects and model uploads. Accounts show only their handle; projects show ids, states, sizes and counts, never their scenes, text or files.')}</p>
      </header>
      <nav className="lf-mw2d-views" aria-label={t('Media views')}>
        {VIEWS.map(([v, l]) => <Link key={v} href={v === 'jobs' ? '/ops/media' : `/ops/media?view=${v}`} aria-current={d.view === v ? 'page' : undefined}>{v === 'jobs' ? t.ctx(l, 'export') : t(l)}</Link>)}
      </nav>
      {d.view === 'jobs' && d.jobs && <Jobs d={d.jobs} />}
      {d.view === 'projects' && d.projects && <Projects d={d.projects} />}
      {d.view === 'uploads' && d.uploads && <Uploads d={d.uploads} />}
      {d.view === 'usage' && d.usage && <Usage u={d.usage} />}
    </div>
  );
}

function More({ more }: { more: boolean }) {
  const t = useT();
  return more ? <p className="ops-meta ops-card-note">{t('Showing the newest {n}. Narrow the filters to see older ones.', { n: OPS_LIST_MAX })}</p> : null;
}

function Jobs({ d }: { d: NonNullable<Data['jobs']> }) {
  const t = useT(); const f = d.f;
  const cur = { status: f.state ?? '', code: f.code ?? '', kind: f.kind ?? '', days: f.days === '30' ? '' : f.days, q: f.q };
  const go = useFilter('jobs', cur);
  return (
    <section className="ops-panel ops-panel--flush" aria-label={t.ctx('Jobs', 'export')}>
      <div className="lf-mw2d-filters ops-toolbar">
        <NativeSelect aria-label={t('Status')} value={cur.status} onChange={(e) => go('status', e.target.value)}>
          <option value="">{t('Any status')}</option>{OPS_JOB_STATES.map((s) => <option key={s} value={s}>{t(JOB_STATE[s]![0])}</option>)}
        </NativeSelect>
        <NativeSelect aria-label={t('Error code')} value={cur.code} onChange={(e) => go('code', e.target.value)}>
          <option value="">{t('Any error')}</option>{OPS_ERROR_CODES.map((c) => <option key={c} value={c}>{c}</option>)}
        </NativeSelect>
        <NativeSelect aria-label={t('Kind')} value={cur.kind} onChange={(e) => go('kind', e.target.value)}>
          <option value="">{t('Videos and images')}</option><option value="video">{t('Videos')}</option><option value="image">{t('Images')}</option>
        </NativeSelect>
        <NativeSelect aria-label={t('Started')} value={f.days} onChange={(e) => go('days', e.target.value === '30' ? '' : e.target.value)}>
          {OPS_DAYS.map((x) => <option key={x} value={x}>{t(DAYS[x]!)}</option>)}
        </NativeSelect>
        <OpsSearch base="/ops/media" q={f.q} placeholder={t('Search @handle')} keep={{ status: cur.status, code: cur.code, kind: cur.kind, days: cur.days }} />
      </div>
      <p className="ops-meta ops-card-note">{t('Rendering happens in the creator’s browser, so there is no server queue. Stuck means the browser hasn’t checked in for {n} seconds — usually a closed tab.', { n: MEDIA_CONFIG.staleAfterMs / 1000 })}</p>
      {d.rows.length ? (
        <div className="ops-tblwrap"><table className="lf-table ops-tbl lf-mw2d-table" aria-label={t.ctx('Jobs', 'export')}>
          <thead><tr><th scope="col">{t('Started (UTC)')}</th><th scope="col">{t('Account')}</th><th scope="col">{t('What')}</th><th scope="col">{t('Status')}</th><th scope="col">{t('Error code')}</th><th scope="col" className="lf-num">{t('Took')}</th><th scope="col"><span className="lf-visually-hidden">{t('Actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((r) => { const state = r.stuck ? 'stuck' : r.status; return (
            <tr key={r.id} data-job={r.id} data-state={state}>
              <td className="lf-nowrap"><Link href={`/ops/media/jobs/${r.id}`} className="lf-mw2d-link">{when(t, r.createdAt)}<span className="lf-visually-hidden"> · {t('Job {id}', { id: short(r.id) })}</span></Link></td>
              <td data-label={t('Account')}>{who(t, r.handle)}</td>
              <td className="lf-nowrap" data-label={t('What')}>{t(r.kind === 'video' ? 'Video' : 'Image')} · {r.format.toUpperCase()} · {r.aspect}{r.v2 && <span className="lf-caption"> · {t.ctx('Project', 'media')}</span>}</td>
              <td className="lf-nowrap" data-label={t('Status')}><OpsTag map={JOB_STATE} s={state} />{r.status === 'rendering' && <span className="lf-caption"> {r.progress}%</span>}</td>
              <td data-label={t('Error code')}>{r.code ? <code className="lf-caption">{r.code}</code> : '—'}</td>
              <td className="lf-num lf-nowrap" data-label={t('Took')}>{took(t, r.ms)}</td>
              <td className="lf-nowrap">{r.status === 'rendering' && <span className="lf-row" style={{ gap: 4 }}>
                {r.stuck && <OpsMediaAction kind="interrupt" id={r.id} label={t('Job {id}', { id: short(r.id) })} />}
                <OpsMediaAction kind="cancel" id={r.id} label={t('Job {id}', { id: short(r.id) })} />
              </span>}</td>
            </tr>
          ); })}</tbody>
        </table></div>
      ) : <EmptyState title={t('No jobs match these filters')} />}
      <More more={d.more} />
    </section>
  );
}

function Projects({ d }: { d: NonNullable<Data['projects']> }) {
  const t = useT(); const f = d.f;
  const cur = { status: f.status ?? '', days: f.days === 'all' ? '' : f.days, q: f.q };
  const go = useFilter('projects', cur);
  return (
    <section className="ops-panel ops-panel--flush" aria-label={t('Projects')}>
      <div className="lf-mw2d-filters ops-toolbar">
        <NativeSelect aria-label={t('Status')} value={cur.status} onChange={(e) => go('status', e.target.value)}>
          <option value="">{t('Any status')}</option>{OPS_PROJECT_STATUSES.map((s) => <option key={s} value={s}>{t(PROJECT_STATUS[s]![0])}</option>)}
        </NativeSelect>
        <NativeSelect aria-label={t('When edited')} value={f.days} onChange={(e) => go('days', e.target.value === 'all' ? '' : e.target.value)}>
          {OPS_DAYS.map((x) => <option key={x} value={x}>{t(DAYS[x]!)}</option>)}
        </NativeSelect>
        <OpsSearch base="/ops/media" q={f.q} placeholder={t('Search @handle')} keep={{ view: 'projects', status: cur.status, days: cur.days }} />
      </div>
      {d.rows.length ? (
        <div className="ops-tblwrap"><table className="lf-table ops-tbl lf-mw2d-table" aria-label={t('Projects')}>
          <thead><tr><th scope="col">{t.ctx('Project', 'media')}</th><th scope="col">{t('Account')}</th><th scope="col">{t('Status')}</th><th scope="col">{t('Started from')}</th><th scope="col">{t('Format')}</th>
            <th scope="col" className="lf-num">{t('Files')}</th><th scope="col" className="lf-num">{t('Size')}</th><th scope="col">{t('3D model')}</th><th scope="col" className="lf-num">{t('Exports')}</th><th scope="col">{t('Last edited (UTC)')}</th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.id} data-project={r.id}>
              <td><code className="lf-caption">{short(r.id)}</code></td>
              <td data-label={t('Account')}>{who(t, r.handle)}</td>
              <td data-label={t('Status')}><OpsTag map={PROJECT_STATUS} s={r.status} /></td>
              <td className="lf-caption" data-label={t('Started from')}>{r.source} · {r.template}</td>
              <td className="lf-nowrap" data-label={t('Format')}>{r.aspect} · {t('{n} s', { n: r.durationS })}</td>
              <td className="lf-num" data-label={t('Files')}>{t.num(r.files)}</td>
              <td className="lf-num lf-nowrap" data-label={t('Size')}>{mb(t, r.bytes)}</td>
              <td data-label={t('3D model')}>{r.model ? <OpsTag map={UPLOAD_STATE} s={r.model} /> : '—'}</td>
              <td className="lf-num" data-label={t('Exports')}>{t.num(r.jobs)}</td>
              <td className="lf-nowrap" data-label={t('Last edited (UTC)')}>{when(t, r.updatedAt)}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <EmptyState title={t('No projects match these filters')} />}
      <More more={d.more} />
    </section>
  );
}

function Uploads({ d }: { d: NonNullable<Data['uploads']> }) {
  const t = useT(); const f = d.f;
  const cur = { status: f.state ?? '', days: f.days === '30' ? '' : f.days, q: f.q };
  const go = useFilter('uploads', cur);
  const QUEUE: Record<string, string> = { queued: 'In the queue', running: 'Worker has it', done: 'Worker finished', failed: 'Taken off the queue' };
  return (
    <section className="ops-panel ops-panel--flush" aria-label={t('Model uploads')}>
      <div className="lf-mw2d-filters ops-toolbar">
        <NativeSelect aria-label={t('Status')} value={cur.status} onChange={(e) => go('status', e.target.value)}>
          <option value="">{t('Any status')}</option>{OPS_UPLOAD_STATES.map((s) => <option key={s} value={s}>{t(UPLOAD_STATE[s]![0])}</option>)}
        </NativeSelect>
        <NativeSelect aria-label={t('Uploaded')} value={f.days} onChange={(e) => go('days', e.target.value === '30' ? '' : e.target.value)}>
          {OPS_DAYS.map((x) => <option key={x} value={x}>{t(DAYS[x]!)}</option>)}
        </NativeSelect>
        <OpsSearch base="/ops/media" q={f.q} placeholder={t('Search @handle')} keep={{ view: 'uploads', status: cur.status, days: cur.days }} />
      </div>
      <p className="ops-meta ops-card-note">{t('Model files uploaded in Media Lab. The worker converts them one at a time; cancelling stops the converter and keeps nothing from it.')}</p>
      {d.rows.length ? (
        <div className="ops-tblwrap"><table className="lf-table ops-tbl lf-mw2d-table" aria-label={t('Model uploads')}>
          <thead><tr><th scope="col">{t('Uploaded (UTC)')}</th><th scope="col">{t('Account')}</th><th scope="col">{t('Status')}</th><th scope="col">{t('Queue')}</th><th scope="col" className="lf-num">{t('Size')}</th><th scope="col">{t.ctx('Project', 'media')}</th><th scope="col"><span className="lf-visually-hidden">{t('Actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.revisionId} data-upload={r.revisionId} data-state={r.state}>
              <td className="lf-nowrap">{when(t, r.createdAt)}</td>
              <td data-label={t('Account')}>{who(t, r.handle)}</td>
              <td className="lf-nowrap" data-label={t('Status')}><OpsTag map={UPLOAD_STATE} s={r.state} />{r.pct !== null && <span className="lf-caption"> {r.pct}%</span>}{r.state === 'failed' && r.failureStep && <span className="lf-caption"> · {r.failureStep}</span>}</td>
              <td className="lf-caption" data-label={t('Queue')}>{r.queue ? t(QUEUE[r.queue]!) : '—'}</td>
              <td className="lf-num lf-nowrap" data-label={t('Size')}>{mb(t, r.bytes)}</td>
              <td data-label={t.ctx('Project', 'media')}>{r.mediaProjectId ? <code className="lf-caption">{short(r.mediaProjectId)}</code> : '—'}</td>
              <td>{(r.state === 'waiting' || r.state === 'converting') && <OpsMediaAction kind="conversion" id={r.revisionId} label={t('Upload {id}', { id: short(r.revisionId) })} />}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <EmptyState title={t('No uploads match these filters')} />}
      <More more={d.more} />
    </section>
  );
}

function Usage({ u }: { u: NonNullable<Data['usage']> }) {
  const t = useT(); const router = useRouter();
  const avg = (x: { avgMs: number | null; medianMs: number | null; n: number }) => (x.n ? t('{avg} on average · {median} median · {n} done', { avg: took(t, x.avgMs), median: took(t, x.medianMs), n: x.n }) : t('None done yet'));
  const pctOf = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');
  return (
    <section className="lf-stack" style={{ gap: 16 }} aria-label={t('Usage')}>
      <div className="lf-an-head">
        <p className="ops-meta lf-an-dates">{day(t, u.from)} – {day(t, u.to, true)} <DaysHelp /></p>
        <SegmentedControl aria-label={t('Period')} value={String(u.days)} onValueChange={(v) => router.replace(v === '30' ? '/ops/media?view=usage' : `/ops/media?view=usage&days=${v}`, { scroll: false })}
          options={USAGE_DAYS.map((n) => ({ value: String(n), label: t('{n} days', { n }) }))} />
      </div>
      <p className="lf-fun-note" role="note"><Info size={16} aria-hidden /><span>{t('Exact numbers. This page is staff only, so small numbers aren’t grouped the way creators’ analytics are. Accounts appear only by handle, in the storage list.')}</span></p>
      <section className="ops-panel" aria-label={t('Jobs started')}>
        <div className="ops-stats ops-stats--4">
          <Stat label={t('Jobs started')} n={t.num(u.jobs.total)} sub={t('{v} videos · {i} images', { v: t.num(u.jobs.video), i: t.num(u.jobs.image) })} />
          <Stat label={t('Done')} n={t.num(u.jobs.ready)} sub={pctOf(u.jobs.ready, u.jobs.total)} />
          <Stat label={t('Failed')} n={t.num(u.jobs.failed)} sub={t('{c} cancelled · {i} interrupted', { c: t.num(u.jobs.cancelled), i: t.num(u.jobs.interrupted) })} tone={u.jobs.failed ? 'danger' : ''} />
          <Stat label={t('Rendering now')} n={t.num(u.jobs.rendering)} sub={t('{n} stuck', { n: t.num(u.jobs.stuck) })} tone={u.jobs.stuck ? 'warning' : ''} />
        </div>
      </section>
      <DayChart title={t('Jobs per day')} series={u.perDay.map((x) => ({ day: x.day, n: x.jobs, prev: 0 }))} compare={false} days={u.days} unit={t.ctx('Jobs', 'count')} />
      <div className="lf-mw2d-grid">
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="mw2d-fail">
          <h3 id="mw2d-fail" className="lf-an-h3">{t('Failures by error code')}</h3>
          {u.failures.length ? <BarList rows={u.failures.map((x) => ({ key: x.code, label: <code>{x.code}</code>, n: x.n }))} total={u.jobs.failed} share label={t('Failures by error code')} />
            : <p className="lf-caption">{t('No failures in this period.')}</p>}
          <p className="lf-caption">{t('UNKNOWN means the browser’s message didn’t match a known code.')}</p>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="mw2d-time">
          <h3 id="mw2d-time" className="lf-an-h3">{t('Render time')}</h3>
          <dl className="lf-mw2d-dl">
            <dt>{t('Videos')}</dt><dd>{avg(u.render.video)}</dd>
            <dt>{t('Images')}</dt><dd>{avg(u.render.image)}</dd>
            <dt>{t('Started again')}</dt><dd>{u.retry.stopped ? t('{n} of {of} stopped exports ({pct})', { n: u.retry.retried, of: u.retry.stopped, pct: pctOf(u.retry.retried, u.retry.stopped) }) : '—'}</dd>
          </dl>
          <p className="lf-caption">{t('From start to a finished file, measured on the server. Started again: a failed, interrupted or cancelled project export followed by another from the same project within an hour.')}</p>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="mw2d-conv">
          <h3 id="mw2d-conv" className="lf-an-h3">{t('Model uploads')}</h3>
          <dl className="lf-mw2d-dl">
            <dt>{t('Uploaded')}</dt><dd>{t.num(u.conversions.total)}</dd>
            <dt>{t('Ready')}</dt><dd>{t.num(u.conversions.ready)}</dd>
            <dt>{t('Failed')}</dt><dd>{t.num(u.conversions.failed)}</dd>
            <dt>{t('Cancelled')}</dt><dd>{t.num(u.conversions.cancelled)}</dd>
            <dt>{t('Waiting or converting')}</dt><dd>{t.num(u.conversions.waiting + u.conversions.converting)}</dd>
            <dt>{t('Average conversion')}</dt><dd>{took(t, u.conversions.avgMs)}</dd>
          </dl>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="mw2d-limit">
          <h3 id="mw2d-limit" className="lf-an-h3">{t('Free limit reached · {month}', { month: u.freeLimit.month })}</h3>
          <dl className="lf-mw2d-dl">
            <dt>{t('Videos ({n} a month)', { n: u.freeLimit.videos.limit })}</dt><dd>{t.plural(u.freeLimit.videos.accounts, 'account')}</dd>
            <dt>{t('Images ({n} a month)', { n: u.freeLimit.images.limit })}</dt><dd>{t.plural(u.freeLimit.images.accounts, 'account')}</dd>
          </dl>
          <p className="lf-caption">{t('Accounts on the free plan that used all of this month’s videos or images. Each refused start isn’t recorded, so this counts accounts, not attempts.')}</p>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-labelledby="mw2d-proj">
          <h3 id="mw2d-proj" className="lf-an-h3">{t('Projects')}</h3>
          <dl className="lf-mw2d-dl">
            <dt>{t('All projects')}</dt><dd>{t('{n} by {m}', { n: t.num(u.projects.total), m: t.plural(u.projects.owners, 'account') })}</dd>
            <dt>{t('Made in this period')}</dt><dd>{t.num(u.projects.created)}</dd>
            <dt>{t('Draft')}</dt><dd>{t.num(u.projects.draft)}</dd>
            <dt>{t('Ready')}</dt><dd>{t.num(u.projects.ready)}</dd>
            <dt>{t('Archived')}</dt><dd>{t.num(u.projects.archived)}</dd>
          </dl>
        </section>
      </div>
      <section className="ops-panel ops-panel--flush" aria-labelledby="mw2d-store">
        <div className="ops-toolbar">
          <div className="lf-stack" style={{ gap: 4 }}>
            <h3 id="mw2d-store" className="lf-an-h3">{t('Project files: {size} in {n}', { size: mb(t, u.storage.bytes), n: t.plural(u.storage.files, 'file') })}</h3>
            <p className="ops-meta">{t('All time. A file used in several projects of the same account counts once. Exported videos and images aren’t stored on the server.')}</p>
          </div>
        </div>
        {u.storage.top.length ? (
          <div className="ops-tblwrap"><table className="lf-table ops-tbl lf-mw2d-table" aria-labelledby="mw2d-store">
            <thead><tr><th scope="col">{t('Account')}</th><th scope="col" className="lf-num">{t('Size')}</th><th scope="col" className="lf-num">{t('Files')}</th><th scope="col" className="lf-num">{t('Projects')}</th></tr></thead>
            <tbody>{u.storage.top.map((s, i) => <tr key={s.handle ?? i}><td>{who(t, s.handle)}</td><td className="lf-num lf-nowrap" data-label={t('Size')}>{mb(t, s.bytes)}</td><td className="lf-num" data-label={t('Files')}>{t.num(s.files)}</td><td className="lf-num" data-label={t('Projects')}>{t.num(s.projects)}</td></tr>)}</tbody>
          </table></div>
        ) : <p className="ops-meta ops-card-note">{t('No project files yet.')}</p>}
      </section>
    </section>
  );
}
