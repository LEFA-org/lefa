// Studio › Analytics의 조각 (S3 · Figma AN01 ~ AN09 · ANM01): 견줌 표시 · 숫자 카드 · 날마다 막대(SVG + 화면 낭독기용 표) · 막대 목록 · 안내 상자
// 차트 라이브러리 없이 그린다. 줄어든 것은 색만이 아니라 화살표 · 빼기 기호로도 알린다
import { ArrowDownRight, ArrowUpRight, CircleHelp, Copy, Info, Minus, ShieldCheck } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Button, Field, Input, NativeSelect, Tooltip, useToast } from 'ultima-ds';
import { useT, type T } from '@/lib/i18n';

export type Pair = { n: number; prev: number };

/** 앞 기간과 견줌. prev가 null이면 앞 기간에는 보여 줄 만큼 없었다("New"). 두 기간 모두 10 미만이면 %가 아니라 숫자로 */
export function Delta({ n, prev, days, long, first }: { n: number; prev: number | null; days: number; long?: boolean; first?: string | null }) {
  const t = useT();
  if (prev === null) return <span className="lf-an-delta">{t.ctx('New', 'analytics')}</span>;
  if (prev === 0 && !long) return <span className="lf-an-delta">{n > 0 ? t.ctx('New', 'analytics') : '—'}</span>;
  if (prev === 0) return <span className="lf-an-delta">{n > 0 && first ? t('Nothing to compare yet — first view {date}', { date: nb(day(t, first)) }) : t('Nothing to compare yet')}</span>;
  if (n < 10 && prev < 10) return <span className="lf-an-delta">{long ? t('{n} in the {days} days before', { n: prev, days }) : t('was {n}', { n: prev })}</span>;
  const pct = Math.round(((n - prev) / prev) * 100);
  const dir = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
  const Icon = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : Minus;
  const text = `${pct > 0 ? '+' : pct < 0 ? '−' : ''}${Math.abs(pct)}%`;
  return (
    <span className="lf-an-delta">
      <span data-trend={dir}><Icon size={14} aria-hidden />{text}</span>
      {long && <> {t('vs previous {n} days', { n: days })}</>}
    </span>
  );
}

/** 날짜는 문장 속에서 줄 끝에 걸려 둘로 갈라지지 않게 — 공백을 줄바꿈 없는 공백으로 */
export const nb = (s: string) => s.replace(/ /g, '\u00a0');
export const day = (t: T, d: string, year?: boolean) => t.date(`${d}T00:00:00Z`, { month: 'short', day: 'numeric', year: year ? 'numeric' : undefined, timeZone: 'UTC' });

/**
 * 숫자 카드 (KPI): 이름 · 숫자 · 견줌 · 설명을 dt / dd로 나눠 둔다. 화면 낭독기와 글자만 뽑는 도구가 "Views 0 Nothing to compare yet"처럼 읽도록
 * 줄 사이에 띄어쓰기를 넣는다 (flex 안의 공백 글자는 화면에 보이지 않는다)
 */
export function Kpi({ label, icon, value, delta, note, children }: { label: string; icon?: ReactNode; value: ReactNode; delta?: ReactNode; note?: ReactNode; children?: ReactNode }) {
  const t = useT();
  return (
    <dl className="lf-panel lf-an-kpi">
      <dt className="lf-an-kpi__label">{label}{icon && <span aria-hidden className="lf-an-kpi__icon">{icon}</span>}</dt>{' '}
      <dd className="lf-an-kpi__num">{typeof value === 'number' ? t.num(value) : value}</dd>{' '}
      {delta && <><dd className="lf-an-kpi__delta">{delta}</dd>{' '}</>}
      {note && <><dd className="lf-an-kpi__note lf-caption">{note}</dd>{' '}</>}
      {children && <dd className="lf-an-kpi__more">{children}</dd>}
    </dl>
  );
}

const nice = (v: number) => { if (v <= 5) return 5; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };

/**
 * 날마다 막대 (AN01 Views by day · AN04 Clicks by day): 지금 기간은 막대, 앞 기간은 점선. 축에 0 · 가운데 · 위 값과 날짜를 적는다.
 * 그림은 보는 사람용이고, 같은 숫자를 화면 낭독기가 읽는 표로도 둔다
 */
export function DayChart({ title, series, compare, days, unit }: { title: string; series: { day: string; n: number; prev: number }[]; compare: boolean; days: number; unit: string }) {
  const t = useT();
  const total = series.reduce((s, d) => s + d.n, 0); const before = series.reduce((s, d) => s + d.prev, 0);
  const top = nice(Math.max(1, ...series.map((d) => d.n), ...(compare ? series.map((d) => d.prev) : [])));
  const W = 1000, H = 180, L = 36, B = 22, T0 = 8; const w = (W - L) / series.length; const y = (v: number) => T0 + (H - T0 - B) * (1 - v / top);
  const ticks = series.map((d, i) => ({ i, d })).filter(({ i }) => i === 0 || i === series.length - 1 || (i % 7 === 0 && series.length - 1 - i >= 4));
  const line = series.map((d, i) => `${L + w * i + w / 2},${y(d.prev)}`).join(' ');
  return (
    <figure className="lf-panel lf-an-chart">
      <div className="lf-an-panelhead">
        <figcaption className="lf-an-h2">{title}</figcaption>
        <span className="lf-caption">{compare ? t('{n} this period · {m} in the {days} days before', { n: t.num(total), m: t.num(before), days }) : t('{n} this period', { n: t.num(total) })}</span>
      </div>
      {compare && (
        <div className="lf-row lf-caption lf-an-legend" aria-hidden>
          <span className="lf-row"><i className="lf-an-legend__bar" />{t('This period')}</span>
          <span className="lf-row"><i className="lf-an-legend__line" />{t('Previous {n} days', { n: days })}</span>
        </div>
      )}
      <div className="lf-an-chart__plot">
        <svg className="lf-an-chart__svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden focusable="false">
          {[0, top / 2, top].map((v) => <line key={v} x1={L} x2={W} y1={y(v)} y2={y(v)} className="lf-an-chart__grid" vectorEffect="non-scaling-stroke" />)}
          {series.map((d, i) => d.n > 0 && <rect key={d.day} x={L + w * i + w * 0.18} width={w * 0.64} y={y(d.n)} height={Math.max(1, y(0) - y(d.n))} className="lf-an-chart__bar"><title>{`${day(t, d.day)}: ${t.num(d.n)}`}</title></rect>)}
          {compare && <polyline points={line} className="lf-an-chart__prev" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* 축 글자는 SVG 밖에 (늘어나지 않게) */}
        <div aria-hidden>
          {[top, top / 2, 0].map((v) => <span key={v} className="lf-an-chart__y" style={{ top: `${(y(v) / H) * 100}%` }}>{t.num(v)}</span>)}
          {ticks.map(({ i, d }) => <span key={d.day} className="lf-an-chart__x" style={{ left: `${((L + w * i + w / 2) / W) * 100}%` }}>{day(t, d.day)}</span>)}
        </div>
      </div>
      {/* 표는 display: table이라 overflow · clip이 안 먹는다 — 감싸지 않으면 숨긴 표의 높이만큼 페이지가 아래로 길어진다 */}
      <div className="lf-visually-hidden"><table>
        <caption>{title}</caption>
        <thead><tr><th scope="col">{t('Day')}</th><th scope="col">{unit}</th>{compare && <th scope="col">{t('Same day, previous period')}</th>}</tr></thead>
        <tbody>{series.map((d) => <tr key={d.day}><th scope="row">{day(t, d.day, true)}</th><td>{d.n}</td>{compare && <td>{d.prev}</td>}</tr>)}</tbody>
      </table></div>
    </figure>
  );
}

/** 막대 한 줄 (값의 비율만큼) */
export const Meter = ({ value, max, muted }: { value: number; max: number; muted?: boolean }) => (
  <span className="lf-an-meter" data-muted={muted || undefined} aria-hidden><i style={{ width: `${max ? Math.max(1.5, (value / max) * 100) : 0}%` }} /></span>
);

export type BarRow = { key: string; label: ReactNode; n: number; muted?: boolean; note?: ReactNode };
/** 막대 목록 (AN01 유입처 · 나라): 이름 · 값(· 몫) · 막대 */
export function BarList({ rows, total, share, label }: { rows: BarRow[]; total: number; share?: boolean; label: string }) {
  const t = useT(); const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="lf-an-bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key} data-muted={r.muted || undefined}>
          <span className="lf-row lf-row--between"><span className="lf-clamp1">{r.label}</span><span className="lf-an-num">{t.num(r.n)}{share && total > 0 && ` · ${pct(r.n, total)}`}</span></span>
          <Meter value={r.n} max={max} muted={r.muted} />
          {r.note && <span className="lf-caption">{r.note}</span>}
        </li>
      ))}
    </ul>
  );
}
export const pct = (n: number, total: number) => `${total ? Math.round((n / total) * 100) : 0}%`;

/** 모든 분석 화면 아래: 어떻게 세는지 */
export function HowWeCount({ extra, short }: { extra?: string; short?: boolean }) {
  const t = useT();
  return (
    <section className="lf-panel lf-an-how" aria-labelledby="lf-an-how" data-short={short || undefined}>
      <ShieldCheck size={18} aria-hidden />
      <div className="lf-stack" style={{ gap: 4 }}>
        <h2 id="lf-an-how" className="lf-an-h3">{t('How we count')}</h2>
        <p className="lf-caption lf-an-how__long">{t('Lefa counts this itself, with no outside trackers or ad cookies. Each browser counts as one visitor a day. We tell browsers apart with a random code that changes daily, so one person on two days counts twice. IP addresses aren’t stored. Your own visits and bots aren’t counted. Days start at midnight UTC.')}{extra && ` ${extra}`}</p>
        {short && <p className="lf-caption lf-an-how__short">{t('Lefa counts these itself. Each browser counts once a day. IP addresses aren’t stored, and your visits and bots don’t count.')}</p>}
      </div>
    </section>
  );
}

/** "A click isn't a sale" (AN02 · AN04) */
export function ClickNote({ long }: { long?: boolean }) {
  const t = useT();
  return (
    <div className="lf-an-note" role="note">
      <Info size={16} aria-hidden />
      <div><b>{t('A click isn’t a sale')}</b><p>{long ? t('A click means someone left Lefa through one of your links — to your store, Rebrickable or social page. Lefa can’t see what happens on the other site, so these numbers say nothing about sales or downloads there.') : t('It means someone left Lefa through your link. Lefa can’t see what happens on the other site, so it can’t tell whether anyone bought anything.')}</p></div>
    </div>
  );
}

/** 날짜 줄 끝의 ?: 하루가 UTC 자정에 시작한다는 설명. 날짜 줄에 문장을 이어 붙이지 않고 도움말로 뺀다 (Term과 같은 모양) */
export function DaysHelp() {
  const t = useT(); const tip = t('Days start at midnight UTC.');
  return <Tooltip content={tip}><span className="lf-term__tip lf-an-daystip" tabIndex={0} role="img" aria-label={tip}><CircleHelp size={13} aria-hidden /></span></Tooltip>;
}

/** 안내 상자 (나라를 아직 모름 등) */
export function InfoBox({ title, children }: { title: string; children: ReactNode }) {
  return <div className="lf-an-note" role="note"><Info size={16} aria-hidden /><div><b>{title}</b><p>{children}</p></div></div>;
}

/** 링크의 판매 상태 표 */
export function SaleStatus({ status }: { status: 'free' | 'paid' | 'other' | 'sold_out' | 'not_for_sale' | 'profile' | 'removed' }) {
  const t = useT();
  const label = { free: t.ctx('Free', 'link'), paid: t.ctx('Paid', 'link'), other: t.ctx('Other', 'link'), sold_out: t('Sold out'), not_for_sale: t.ctx('Not for sale', 'link'), profile: t('Profile link'), removed: t('Removed link') }[status];
  return <span className="lf-an-status" data-status={status}>{label}</span>;
}

/** 나라 이름 (그 언어로). ISO-2만 오므로 모르는 코드는 그대로 */
export function useCountryName() {
  const t = useT();
  return useMemo(() => {
    const names = (() => { try { return new Intl.DisplayNames([t.locale], { type: 'region' }); } catch { return null; } })();
    return (code: string) => names?.of(code) ?? code;
  }, [t.locale]);
}

const PLACES = [['instagram', 'social'], ['youtube', 'social'], ['reddit', 'social'], ['x', 'social'], ['facebook', 'social'], ['rebrickable', 'referral'], ['newsletter', 'email'], ['other', 'referral']] as const;
const PLACE_LABEL: Record<(typeof PLACES)[number][0], string> = { instagram: 'Instagram', youtube: 'YouTube', reddit: 'Reddit', x: 'X', facebook: 'Facebook', rebrickable: 'Rebrickable', newsletter: 'Newsletter', other: 'Another site' };

/** Tag a link (AN03): 프로필 주소에 utm_*를 붙여 어느 글에서 왔는지 알게 한다. 사람에 관한 것은 붙이지 않는다 */
export function TagLink({ profileUrl }: { profileUrl: string }) {
  const t = useT(); const { toast } = useToast();
  const [place, setPlace] = useState<(typeof PLACES)[number][0]>('instagram'); const [campaign, setCampaign] = useState('');
  const medium = PLACES.find(([p]) => p === place)![1];
  const clean = campaign.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '').slice(0, 64);
  const q = new URLSearchParams({ utm_source: place, utm_medium: medium, ...(clean ? { utm_campaign: clean } : {}) });
  const link = `${profileUrl}?${q}`;
  const copy = async () => { try { await navigator.clipboard.writeText(link); toast({ tone: 'success', title: t('Link copied') }); } catch { toast({ tone: 'danger', title: t('Couldn’t copy. Select the link and copy it.') }); } };
  return (
    <section className="lf-panel lf-an-card" aria-labelledby="lf-an-tag">
      <div className="lf-stack" style={{ gap: 2 }}><h2 id="lf-an-tag" className="lf-an-h2">{t('Tag a link')}</h2><span className="lf-caption">{t('Know which post sent people here')}</span></div>
      <Field label={t('Where you’ll post it')}>
        <NativeSelect value={place} onChange={(e) => setPlace(e.target.value as typeof place)}>
          {PLACES.map(([p]) => <option key={p} value={p}>{t(PLACE_LABEL[p])}</option>)}
        </NativeSelect>
      </Field>
      <Field label={t('Campaign name (optional)')}>
        <Input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="spring-moc-drop" maxLength={64} />
      </Field>
      <div className="lf-an-taglink">
        <output aria-live="polite" aria-label={t('Tagged link')}>{link}</output>
        <Button size="sm" variant="secondary" leadingIcon={<Copy size={14} />} onClick={copy}>{t('Copy link')}</Button>
      </div>
      <p className="lf-caption">{t('Tags only say where a visit came from. Nothing about the person is added to the link.')}</p>
    </section>
  );
}
