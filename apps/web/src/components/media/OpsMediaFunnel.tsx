// Ops › Funnel · Media Lab (E-18 · N-13): 열기 → 프로젝트 → 파일 → 미리보기 → 렌더 요청 → 렌더 성공, 날 · 주별 표, 렌더 성공률 · 걸린 시간 · 실패 코드 · 기기/브라우저.
// staff만 보는 화면 (routes/ops-funnel). 숫자는 서버가 묶은 그대로 — 실패 코드 · 기기/브라우저는 5 미만이면 이름 없이 한 줄. 정의는 docs/analytics-events.md "Ops › Funnel · Media Lab"
import { useNavigation } from 'react-router';
import { Delta, Meter, day } from '@/components/studio/Analytics';
import { useT, type T } from '@/lib/i18n';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { SegmentedControl } from '@/ui';
import type { load } from '@api/loaders/ops-funnel';

type M = Awaited<ReturnType<typeof load>>['media'];
type Step = M['steps'][number];

const STEP: Record<Step['key'], { label: string; def: string }> = {
  opened: { label: 'Opened Media Lab', def: 'Accounts that opened any Media Lab screen, once a day.' },
  created: { label: 'Made a project', def: 'Accounts that made a new video project.' },
  imported: { label: 'Brought in files', def: 'Accounts whose project got a 3D model, photos, videos, music or a logo — from a work or uploaded.' },
  previewed: { label: 'Played the preview', def: 'Accounts that pressed play in the Quick or Advanced editor.' },
  requested: { label: 'Started an export', def: 'Accounts that started making an image or video. Try again counts as a new start.' },
  succeeded: { label: 'Export finished', def: 'Accounts with at least one finished image or video, including the older turntable maker.' },
};
const DEVICE: Record<string, string> = { desktop: 'Computer', phone: 'Mobile', tablet: 'Tablet' };
const BROWSER: Record<string, string> = { chrome: 'Chrome', safari: 'Safari', firefox: 'Firefox', edge: 'Edge', samsung: 'Samsung Internet', other: 'Other browser' };
const clientName = (t: T, key: string) => { const [d = '', b = ''] = key.split('-'); return `${t(DEVICE[d] ?? d)} · ${b === 'other' ? t('Other browser') : BROWSER[b] ?? b}`; };
const codeName = (t: T, code: string | null) => (code === null || code === 'OTHER' ? t('Other reason') : code);

export function OpsMediaFunnel({ m, days }: { m: M; days: number }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams(); const nav = useNavigation();
  const pct = (n: number | null) => (n === null ? '—' : `${t.num(n)}%`);
  const secs = (n: number | null) => (n === null ? '—' : t('{n} s', { n: t.num(n) }));
  const max = Math.max(1, ...m.steps.map((s) => s.n));
  const setBy = (v: string) => { const q = new URLSearchParams(sp); q.set('by', v); router.replace(`/ops/funnel?${q}`, { scroll: false }); };
  const r = m.renders;
  return (
    <section className="lf-stack lf-fw2a" aria-labelledby="lf-fw2a-h" aria-busy={(nav.state === 'loading' && nav.location.pathname === '/ops/funnel') || undefined}>
      <div className="lf-fw2a-head">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h3 id="lf-fw2a-h" className="lf-an-h3 lf-fw2a-title">{t('Media Lab')}</h3>
          <p className="lf-caption">{t('Every Media Lab step is done by a signed-in creator, so each step is compared with the one just before it: of the accounts at the step before, how many also did this one in the period.')}</p>
        </div>
      </div>
      {m.empty && <p className="lf-caption">{t('No one used Media Lab in these two periods yet.')}</p>}
      <ol className="lf-fun-steps lf-fw2a-steps" aria-label={t('Media Lab steps')}>
        {m.steps.map((s, i) => (
          <li key={s.key} className="lf-panel lf-fun-step" data-media-step={s.key}>
            <h4 className="lf-an-h3"><span className="lf-fun-step__n" aria-hidden>{i + 1}</span>{t(STEP[s.key].label)}</h4>
            <b className="lf-an-kpi__num lf-fw2a-num">{t.num(s.n)}</b>
            <Delta n={s.n} prev={s.prev} days={days} long />
            <Meter value={s.n} max={s.n ? max : 0} />
            {s.rate && <p className="lf-fun-rate">{t('{pct} went on from the step before', { pct: pct(s.rate.n) })}<span className="lf-caption"> · {t('was {pct}', { pct: pct(s.rate.prev) })}</span></p>}
            {s.drop !== null && <p className="lf-caption lf-fw2a-drop" data-drop={s.drop}>{t('Accounts that stopped here: {n}', { n: t.num(s.drop) })}</p>}
            <p className="lf-caption lf-fun-def">{t(STEP[s.key].def)}</p>
          </li>
        ))}
      </ol>

      <section className="lf-stack" style={{ gap: 8 }} aria-labelledby="lf-fw2a-series">
        <div className="lf-fw2a-head">
          <h4 id="lf-fw2a-series" className="lf-an-h3">{m.series.by === 'day' ? t('Accounts per day') : t('Accounts per week')}</h4>
          <SegmentedControl aria-label={t('Group the table by')} value={m.series.by} onValueChange={setBy} options={[{ value: 'day', label: t('Days') }, { value: 'week', label: t('Weeks') }]} />
        </div>
        {m.series.rows.length ? (
          <div className="lf-panel lf-an-tablewrap lf-fun-table"><table className="lf-an-table" aria-labelledby="lf-fw2a-series">
            <thead><tr><th scope="col">{m.series.by === 'day' ? t('Day') : t('Week starting')}</th>{m.steps.map((s) => <th key={s.key} scope="col">{t(STEP[s.key].label)}</th>)}</tr></thead>
            <tbody>{m.series.rows.map((row) => (
              <tr key={row.start}><th scope="row">{day(t, row.start)}</th>{m.steps.map((s) => <td key={s.key}>{t.num(row[s.key])}</td>)}</tr>
            ))}</tbody>
          </table></div>
        ) : <p className="lf-caption">{t('Nothing in this period.')}</p>}
        <p className="lf-caption">{m.series.by === 'week' ? t('Weeks start on Monday (UTC). Each cell counts an account once.') : t('Each cell counts an account once a day.')}</p>
      </section>

      <section className="lf-stack" style={{ gap: 8 }} aria-labelledby="lf-fw2a-renders">
        <h4 id="lf-fw2a-renders" className="lf-an-h3">{t('Exports')}</h4>
        <div className="lf-fw2a-kpis">
          <div className="lf-panel lf-an-kpi" data-kpi="success">
            <span className="lf-an-kpi__label">{t('Finished, of finished or failed')}</span>
            <b className="lf-an-kpi__num">{pct(r.successRate.n)}</b>
            <span className="lf-caption">{t('was {pct}', { pct: pct(r.successRate.prev) })}</span>
          </div>
          <div className="lf-panel lf-an-kpi" data-kpi="median">
            <span className="lf-an-kpi__label">{t('Typical time to finish')}</span>
            <b className="lf-an-kpi__num">{secs(r.medianSeconds.n)}</b>
            <span className="lf-caption">{t('was {n}', { n: secs(r.medianSeconds.prev) })}</span>
          </div>
          {(['requested', 'succeeded', 'failed'] as const).map((k) => (
            <div key={k} className="lf-panel lf-an-kpi" data-kpi={k}>
              <span className="lf-an-kpi__label">{t(k === 'requested' ? 'Exports started' : k === 'succeeded' ? 'Exports finished' : 'Exports failed')}</span>
              <b className="lf-an-kpi__num">{t.num(r[k].n)}</b>
              <Delta n={r[k].n} prev={r[k].prev} days={days} />
            </div>
          ))}
        </div>
        <p className="lf-caption">{t('Counts exports, not accounts. The typical time is the middle value from start to finish. A tab that was closed or a cancelled export is neither finished nor failed.')}</p>
      </section>

      <div className="lf-fw2a-two">
        <section className="lf-stack" style={{ gap: 8 }} aria-labelledby="lf-fw2a-codes">
          <h4 id="lf-fw2a-codes" className="lf-an-h3">{t('Why exports failed')}</h4>
          {m.failures.rows.length || m.failures.other ? (
            <div className="lf-panel lf-an-tablewrap lf-fun-table"><table className="lf-an-table" aria-labelledby="lf-fw2a-codes">
              <thead><tr><th scope="col">{t('Error code')}</th><th scope="col">{t('Exports failed')}</th></tr></thead>
              <tbody>
                {m.failures.rows.map((x) => <tr key={x.code}><th scope="row"><code className="lf-fw2a-code">{codeName(t, x.code)}</code></th><td>{t.num(x.n)}</td></tr>)}
                {m.failures.other && <tr><th scope="row">{t('Codes with fewer than 5 · {n}', { n: m.failures.other.count })}</th><td>{t.num(m.failures.other.n)}</td></tr>}
              </tbody>
            </table></div>
          ) : <p className="lf-caption">{t('No failed exports in this period.')}</p>}
        </section>
        <section className="lf-stack" style={{ gap: 8 }} aria-labelledby="lf-fw2a-more">
          <h4 id="lf-fw2a-more" className="lf-an-h3">{t('Also counted')}</h4>
          <div className="lf-panel lf-an-tablewrap lf-fun-table"><table className="lf-an-table" aria-labelledby="lf-fw2a-more">
            <tbody>
              {([['Make a video on a work page', m.entries.workPage], ['Make a video in Work editor', m.entries.workEditor], ['New project in My Media', m.entries.hub],
                ['Accounts that came back to a project', m.reopened], ['Projects archived', m.archived]] as const).map(([label, v]) => (
                <tr key={label}><th scope="row">{t(label)}</th><td>{t.num(v.n)}<span className="lf-caption lf-fun-was">{t('was {pct}', { pct: t.num(v.prev) })}</span></td></tr>
              ))}
            </tbody>
          </table></div>
          <p className="lf-caption">{t('Clicks count every time. Coming back means opening a project on a later day than it was made.')}</p>
        </section>
      </div>

      <section className="lf-stack" style={{ gap: 8 }} aria-labelledby="lf-fw2a-clients">
        <h4 id="lf-fw2a-clients" className="lf-an-h3">{t('By device and browser')}</h4>
        <p className="lf-caption">{t('Only the kind of device and the browser family are kept, never the version or the full browser details. Groups with fewer than 5 exports are put together.')}</p>
        {m.clients.rows.length || m.clients.other ? (
          <div className="lf-panel lf-an-tablewrap lf-fun-table"><table className="lf-an-table" aria-labelledby="lf-fw2a-clients">
            <thead><tr>
              <th scope="col">{t('Device and browser')}</th><th scope="col">{t('Exports started')}</th><th scope="col">{t('Exports finished')}</th><th scope="col">{t('Exports failed')}</th>
              <th scope="col">{t('Finished, of finished or failed')}</th><th scope="col">{t('Typical time to finish')}</th><th scope="col">{t('Most common error')}</th>
            </tr></thead>
            <tbody>
              {[...m.clients.rows.map((x) => [x.key, clientName(t, x.key), x] as const), ...(m.clients.other ? [['~other', t('Other devices and browsers · {n}', { n: m.clients.other.count }), m.clients.other] as const] : [])].map(([k, name, x]) => (
                <tr key={k}>
                  <th scope="row">{name}</th><td>{t.num(x.requested)}</td><td>{t.num(x.succeeded)}</td><td>{t.num(x.failed)}</td>
                  <td>{pct(x.successRate)}</td><td>{secs(x.medianSeconds)}</td><td>{x.topFailure ? <code className="lf-fw2a-code">{codeName(t, x.topFailure)}</code> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <p className="lf-caption">{t('No exports in this period.')}</p>}
      </section>
    </section>
  );
}
