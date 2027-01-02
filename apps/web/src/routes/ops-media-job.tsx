import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { JOB_STATE, OpsMediaAction, OpsTag, PROJECT_STATUS, UPLOAD_STATE, mb, short, took, when } from '@/components/OpsMediaBits';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/ops-media-job';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-media-job');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Media job · Ops');

/**
 * Ops › Media › 작업 하나: 설정 · 오류 코드와 브라우저가 알린 문장 · 시간 · 프로젝트의 id · 상태 · 크기 · 개수.
 * 장면(snapshot) · 글자 · 프로젝트 · 파일 이름 · 파일 내용은 보이지 않는다 (저장된 장면은 "있음/없음"만). staff만
 */
export default function OpsMediaJob() {
  const { job: j } = useLoaderData<typeof clientLoader>();
  const t = useT();
  const state = j.stuck ? 'stuck' : j.status;
  const s = j.settings; const p = j.project;
  const yes = (v: boolean | null) => (v === null ? '—' : v ? t('Shown') : t('Not shown'));
  return (
    <div className="lf-stack lf-mw2d" style={{ gap: 16 }}>
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/ops/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{t('Job {id}', { id: short(j.id) })}</span></nav>
      <header className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <span className="lf-row lf-row--wrap" style={{ gap: 10 }}><h2 className="lf-an-h2">{t('Job {id}', { id: short(j.id) })}</h2><OpsTag map={JOB_STATE} s={state} /></span>
        {j.status === 'rendering' && <span className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {j.stuck && <OpsMediaAction kind="interrupt" id={j.id} label={t('Job {id}', { id: short(j.id) })} size="md" />}
          <OpsMediaAction kind="cancel" id={j.id} label={t('Job {id}', { id: short(j.id) })} size="md" />
        </span>}
      </header>
      {j.status === 'failed' && (
        <section className="lf-panel lf-stack" style={{ gap: 6 }} aria-labelledby="mw2d-err" data-testid="mw2d-error">
          <h3 id="mw2d-err" className="lf-an-h3">{t('Error')}</h3>
          <code>{j.code}</code>
          {j.error ? <p className="lf-mw2d-msg">{j.error}</p> : <p className="lf-caption">{t('The browser didn’t send a message.')}</p>}
          <p className="lf-caption">{t('The message is what the creator’s browser reported. The code is read from it.')}</p>
        </section>
      )}
      <div className="lf-mw2d-grid">
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="mw2d-job">
          <h3 id="mw2d-job" className="lf-an-h3">{t('Job')}</h3>
          <dl className="lf-mw2d-dl">
            <dt>{t('Account')}</dt><dd>{j.handle ? <Link href={`/ops/media?q=${j.handle}`}>@{j.handle}</Link> : t('No handle')}</dd>
            <dt>{t('Their jobs')}</dt><dd>{t('{n} in all · {f} failed', { n: t.num(j.userJobs.total), f: t.num(j.userJobs.failed) })}</dd>
            <dt>{t('What')}</dt><dd>{t(j.kind === 'video' ? 'Video' : 'Image')} · {j.format.toUpperCase()} · {j.aspect}{j.v2 ? ` · ${t('Project export')}` : ` · ${t('Work turntable')}`}</dd>
            <dt>{t('Output')}</dt><dd>{j.width && j.height ? `${j.width} × ${j.height}` : '—'} · {mb(t, j.bytes)}</dd>
            <dt>{t.ctx('Progress', 'ops')}</dt><dd>{j.progress}%</dd>
            <dt>{t('Started (UTC)')}</dt><dd>{when(t, j.createdAt)}</dd>
            <dt>{t('Last check-in (UTC)')}</dt><dd>{when(t, j.heartbeatAt)}</dd>
            <dt>{t('Finished (UTC)')}</dt><dd>{when(t, j.finishedAt)}</dd>
            <dt>{t('Took')}</dt><dd>{took(t, j.ms)}</dd>
            <dt>{t('Browser and device')}</dt><dd>{t('Not recorded')}</dd>
            {j.workId && <><dt>{t('Work')}</dt><dd><code className="lf-caption">{short(j.workId)}</code>{j.revisionId && <span className="lf-caption"> · {t('version {id}', { id: short(j.revisionId) })}</span>}</dd></>}
          </dl>
        </section>
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="mw2d-set">
          <h3 id="mw2d-set" className="lf-an-h3">{t('Settings')}</h3>
          <dl className="lf-mw2d-dl">
            {j.v2 ? <>
              <dt>{t('Quality')}</dt><dd>{s.quality ?? '—'}</dd>
              <dt>{t('Frames per second')}</dt><dd>{s.fps ?? '—'}</dd>
              <dt>{t('Length')}</dt><dd>{s.seconds !== null ? t('{n} s', { n: s.seconds }) : '—'}{s.frames !== null && <span className="lf-caption"> · {t.plural(s.frames, 'frame')}</span>}</dd>
              {s.frame !== null && <><dt>{t('Still frame')}</dt><dd>{s.frame}</dd></>}
              <dt>{t('Project revision')}</dt><dd>{s.projectRevision ?? '—'}</dd>
            </> : <>
              <dt>{t('Background')}</dt><dd>{s.background ?? '—'}</dd>
              <dt>{t('Title · creator name')}</dt><dd>{yes(s.title)} · {yes(s.byline)}{s.textPosition && <span className="lf-caption"> · {s.textPosition}</span>}</dd>
              <dt>{t('Speed · direction')}</dt><dd>{s.speed ?? '—'} · {s.clockwise === null ? '—' : s.clockwise ? t('Clockwise') : t('Anticlockwise')}</dd>
              <dt>{t('Saved camera')}</dt><dd>{s.camera ? t('Yes') : t('No')}</dd>
            </>}
            <dt>{t('Removed from their list')}</dt><dd>{s.removed ? t('Yes') : t('No')}</dd>
          </dl>
        </section>
      </div>
      {p ? (
        <section className="lf-panel lf-stack" style={{ gap: 8 }} aria-labelledby="mw2d-proj" data-testid="mw2d-project">
          <h3 id="mw2d-proj" className="lf-an-h3">{t('Project {id}', { id: short(p.id) })}</h3>
          <dl className="lf-mw2d-dl">
            <dt>{t('Status')}</dt><dd><OpsTag map={PROJECT_STATUS} s={p.status} /></dd>
            <dt>{t('Format')}</dt><dd>{p.aspect} · {t('{n} s', { n: p.durationS })} · {p.template}</dd>
            <dt>{t('Started from')}</dt><dd>{p.source}{p.mode && <span className="lf-caption"> · {p.mode}</span>}</dd>
            <dt>{t('Saved scene')}</dt><dd>{p.hasSnapshot ? t('Yes, revision {n}', { n: p.revision }) : t('Not edited yet')}</dd>
            <dt>{t('3D model')}</dt><dd>{p.model ? <><OpsTag map={UPLOAD_STATE} s={p.model.state} />{p.model.version !== null && <span className="lf-caption"> · v{p.model.version}</span>}{p.model.parts !== null && <span className="lf-caption"> · {t.plural(p.model.parts, 'part')}</span>}{p.model.uploaded && <span className="lf-caption"> · {t('uploaded in Media Lab')}</span>}</> : '—'}</dd>
            <dt>{t('Exports')}</dt><dd>{t.num(p.jobs)}</dd>
            <dt>{t('Made (UTC)')}</dt><dd>{when(t, p.createdAt)}</dd>
            <dt>{t('Last edited (UTC)')}</dt><dd>{when(t, p.updatedAt)}</dd>
          </dl>
          {p.files.length > 0 && (
            <div className="lf-an-tablewrap"><table className="lf-table lf-mw2d-table" aria-label={t('Files in this project')}>
              <thead><tr><th scope="col">{t('Kind')}</th><th scope="col" className="lf-num">{t('Files')}</th><th scope="col" className="lf-num">{t('Size')}</th><th scope="col" className="lf-num">{t('Getting ready')}</th><th scope="col" className="lf-num">{t('Failed')}</th></tr></thead>
              <tbody>{p.files.map((f) => <tr key={f.kind}><th scope="row">{t({ model: '3D model', image: 'Photos', video: 'Videos', audio: 'Music' }[f.kind])}</th><td className="lf-num">{f.n}</td><td className="lf-num lf-nowrap">{mb(t, f.bytes)}</td><td className="lf-num">{f.pending}</td><td className="lf-num">{f.failed}</td></tr>)}</tbody>
            </table></div>
          )}
          <p className="lf-caption">{t('Scenes, text, names and files stay private. Only ids, states, sizes and counts are shown here.')}</p>
        </section>
      ) : j.mediaProjectId === null && j.v2 ? <p className="lf-caption">{t('The project was deleted.')}</p> : null}
      <p className="lf-caption">{t('Staff actions on this job are in the audit log.')} <Link href="/ops/audit?action=media">{t('Open the audit log')}</Link></p>
    </div>
  );
}
