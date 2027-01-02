import { Info } from 'lucide-react';
import { useLoaderData, useNavigation } from 'react-router';
import { OpsMediaFunnel } from '@/components/media/OpsMediaFunnel';
import { DaysHelp, Delta, Meter, day } from '@/components/studio/Analytics';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { SegmentedControl } from '@/ui';
import type { load } from '@api/loaders/ops-funnel';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-funnel');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Funnel · Ops');

type Data = Awaited<ReturnType<typeof load>>;
type Step = Data['steps'][number];
type SourceLine = Data['sources']['direct'];

// 단계 이름 · 앞 단계에 대한 비율 · 정의 (docs/analytics-events.md "Ops › Funnel"과 같은 말)
const STEP: Record<Step['key'], { label: string; rate?: string; def: string }> = {
  landing: { label: 'Landing views', def: 'Visitors who opened the landing page, once per browser per day. Signed-in people and bots aren’t counted.' },
  signups: { label: 'Sign-ups', rate: '{pct} of landing views', def: 'New accounts made with email or Google.' },
  firstWork: { label: 'First work published', rate: '{pct} of sign-ups', def: 'Accounts that published their first work in this period, with no earlier publish on record.' },
  shared: { label: 'Work shared', rate: '{pct} of first works', def: 'Accounts whose work someone else shared from its page (copy link, share card or the device’s share). Owners’ own clicks don’t count.' },
};

/**
 * Ops › Funnel (GLB-10 · P0): 사이트 전체의 랜딩 → 가입 → 첫 작품 → 공유. 기간 7 · 30 · 90일(UTC)과 바로 앞 같은 길이.
 * 단계마다 따로 센 수라 "한 사람의 경로"가 아니다 — 화면에 그렇게 적는다. staff만 (로더가 requireStaff), 누가인지는 없다
 */
export default function OpsFunnel() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const nav = useNavigation();
  const p = d.period;
  const loading = nav.state === 'loading' && nav.location.pathname === '/ops/funnel';
  const setDays = (v: string) => router.replace(v === '30' ? '/ops/funnel' : `/ops/funnel?days=${v}`, { scroll: false });
  const max = Math.max(1, ...d.steps.map((s) => s.n));
  const pct = (n: number | null) => (n === null ? '—' : `${t.num(n)}%`);
  return (
    <div className="lf-an" aria-busy={loading || undefined}>
      <header className="lf-an-head">
        <div className="ops-lead">
          <h2 className="ops-sr">{t('Funnel')}</h2>
          <p className="ops-meta">{t('Landing, sign-up, first work and shares for the whole site. Staff only — creators never see these numbers.')}</p>
          <p className="ops-meta lf-an-dates">
            {day(t, p.from)} – {day(t, p.to, true)} · {t('compared with {from} – {to}', { from: day(t, p.prevFrom), to: day(t, p.prevTo) })} <DaysHelp />
          </p>
        </div>
        <div className="lf-an-controls">
          <SegmentedControl aria-label={t('Period')} value={String(p.days)} onValueChange={setDays} options={[7, 30, 90].map((n) => ({ value: String(n), label: t('{n} days', { n }) }))} />
        </div>
      </header>
      <p className="lf-fun-note" role="note">
        <Info size={16} aria-hidden />
        <span><b>{t('Counts per day, not a path of one person.')}</b> {t('A landing view has only an anonymous key that changes every day and no link to an account, so each step is counted on its own in this period. A step can be bigger than the one before it.')}</span>
      </p>
      {d.empty && <p className="lf-caption">{t('Nothing was counted in these two periods yet.')}</p>}
      <ol className="lf-fun-steps" aria-label={t('Funnel steps')}>
        {d.steps.map((s, i) => { const m = STEP[s.key]; return (
          <li key={s.key} className="lf-panel lf-fun-step" data-step={s.key}>
            <h3 className="lf-an-h3"><span className="lf-fun-step__n" aria-hidden>{i + 1}</span>{t(m.label)}</h3>
            <b className="lf-an-kpi__num">{t.num(s.n)}</b>
            <Delta n={s.n} prev={s.prev} days={p.days} long />
            <Meter value={s.n} max={s.n ? max : 0} />
            {s.rate && m.rate && (
              <p className="lf-fun-rate">{t(m.rate, { pct: pct(s.rate.n) })}<span className="lf-caption"> · {t('was {pct}', { pct: pct(s.rate.prev) })}</span></p>
            )}
            <p className="lf-caption lf-fun-def">{t(m.def)}</p>
          </li>
        ); })}
      </ol>
      <Sources d={d} />
      <OpsMediaFunnel m={d.media} days={p.days} />
      <section className="lf-panel lf-stack" style={{ gap: 6 }} aria-labelledby="lf-fun-how">
        <h3 id="lf-fun-how" className="lf-an-h3">{t('How these are counted')}</h3>
        <p className="lf-caption">{t('Lefa counts this itself, with no third-party trackers. IP addresses aren’t stored, and there are no rows about single people here — only totals. Days are in UTC; the comparison is the {n} days just before.', { n: p.days })}</p>
        <p className="lf-caption">{t('Sign-ups, first works and shares are accounts, each counted once per period. A first work is the first publish Lefa has on record: publishing before event counting started isn’t known, so an older creator’s first publish since then counts as their first.')}</p>
        <p className="lf-caption">{t('Deleted accounts leave these counts, so past periods can go down a little.')}</p>
      </section>
    </div>
  );
}

/** 유입처별 랜딩 방문 · 가입 (첫 공개 · 공유는 유입처가 없다) */
function Sources({ d }: { d: Data }) {
  const t = useT(); const s = d.sources;
  const name = (x: SourceLine, other?: number) => other !== undefined ? t('Other sites · {n}', { n: other }) : x.key === 'direct' ? t('Direct') : x.key === null ? t('Unknown source') : x.key === 'lefa' ? t('From Lefa') : x.key;
  const lines: [string, SourceLine, number?][] = [
    ...s.rows.map((x) => [x.key ?? '', x] as [string, SourceLine]),
    ...(s.other ? [['~other', s.other, s.other.count] as [string, SourceLine, number]] : []),
    ['~direct', s.direct],
    ['~unknown', s.unknown],
  ];
  const shown = lines.filter(([, x]) => x.landing.n + x.landing.prev + x.signups.n + x.signups.prev > 0);
  const was = (n: number | string) => <span className="lf-caption lf-fun-was">{t('was {pct}', { pct: n })}</span>;
  const pct = (n: number | null) => (n === null ? '—' : `${t.num(n)}%`);
  return (
    <section className="ops-panel ops-panel--flush" aria-labelledby="lf-fun-src">
      <div className="ops-toolbar">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h3 id="lf-fun-src" className="lf-an-h3">{t('By source')}</h3>
          <p className="ops-meta">{t('Only landing views and sign-ups carry a source. Google sign-ups and sign-ups without a tagged link count as Direct. Sites with fewer than 5 of both are grouped.')}</p>
        </div>
      </div>
      {shown.length ? (
        <div className="ops-tblwrap"><table className="lf-an-table ops-tbl" aria-labelledby="lf-fun-src">
          <thead><tr><th scope="col">{t.ctx('Source', 'funnel')}</th><th scope="col">{t('Landing views')}</th><th scope="col">{t('Sign-ups')}</th><th scope="col">{t('Sign-ups per landing view')}</th></tr></thead>
          <tbody>{shown.map(([k, x, other]) => (
            <tr key={k}>
              <th scope="row">{name(x, other)}</th>
              <td data-label={t('Landing views')}>{t.num(x.landing.n)}{was(t.num(x.landing.prev))}</td>
              <td data-label={t('Sign-ups')}>{t.num(x.signups.n)}{was(t.num(x.signups.prev))}</td>
              <td data-label={t('Sign-ups per landing view')}>{pct(x.rate.n)}{was(pct(x.rate.prev))}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="ops-meta ops-card-note">{t('No landing views or sign-ups in these two periods.')}</p>}
    </section>
  );
}
