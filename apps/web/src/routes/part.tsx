import { Box, ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { BackButton } from '@/components/BackButton';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { AddPart, AddToWanted } from '@/components/parts/PartsClient';
import { apiLoader } from '@/lib/api.server';
import { title } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useT } from '@/lib/i18n';
import { rich } from '@/components/DocPage';
import '@/styles/part-detail.css';
import type { load } from '@api/loaders/part';

export const loader = apiLoader<typeof load>('part');
type Data = Awaited<ReturnType<typeof load>>;
type Loaded = Extract<Data, { moved: null }>;
type Colour = NonNullable<Loaded['colour']>;
export const meta = ({ loaderData: d }: { loaderData?: Data }) => title(d && !d.moved ? `${d.name} (${d.id})` : 'Part');

/** 배송지로 고를 수 있는 나라 (이름은 브라우저가 언어에 맞춰 쓴다) */
const SHIP_TO = ['KR', 'JP', 'US', 'CA', 'GB', 'DE', 'FR', 'AU', 'CN', 'HK', 'TW', 'SG'];
const money = (n: number, cur: string, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency: cur, maximumFractionDigits: cur === 'KRW' || cur === 'JPY' ? (n < 100 ? 1 : 0) : n < 1 ? 3 : 2 }).format(n);
const regionName = (code: string, fallback: string, locale: string) => { try { return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? fallback; } catch { return fallback; } };

export default function PartPage() {
  const d = useLoaderData<typeof loader>(); const t = useT();
  if (d.moved) return <Moved to={d.moved.to} from={d.moved.from} />;
  const { id, name, bl, blSure, signedIn, lists, mine, colors, work, colour } = d;
  const external = (
    <>
      <a className="ult-button" data-variant="ghost" data-size="md" href={`https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(bl.itemId)}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">BrickLink</span></a>
      <a className="ult-button" data-variant="ghost" data-size="md" href={`https://rebrickable.com/parts/${encodeURIComponent(bl.itemId)}/`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">Rebrickable</span></a>
    </>
  );
  const actions = (
    <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
      {signedIn ? <><AddPart colors={colors} part={id} label={t('Add to My parts')} variant={colour ? 'secondary' : 'primary'} /><AddToWanted part={id} colors={colors} lists={lists} /></>
        : <LinkButton href={`/login?next=${encodeURIComponent(`/parts/${id}`)}`} variant="primary">{t('Log in to add it')}</LinkButton>}
      {external}
    </div>
  );
  const myParts = signedIn && (
    <section className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={t('In My parts')}>
      <h2 className="lf-h2">{t('In My parts')}</h2>
      {mine.length ? mine.map((r) => (
        <div key={r.id} className="lf-row lf-row--between"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: r.rgb }} />{r.colorName} · {r.condition === 'used' ? t('Used') : t.ctx('New', 'condition')}</span><span>× {r.qty}</span></div>
      )) : <p className="lf-caption">{t('You don’t have this part yet.')}</p>}
      <Link href="/library?tab=parts" className="lf-caption" style={{ textDecoration: 'underline' }}>{t('Open My parts')}</Link>
    </section>
  );

  // 색을 모르면 (작품에서 오지 않았고 ?color도 없다) 예전의 부품 소개
  if (!colour) {
    return (
      <main className="lf-page lf-narrow">
        <div className="lf-detail__top"><BackButton fallback="/parts" /></div>
        <h1 className="lf-title">{name}</h1>
        <p className="lf-caption" style={{ marginTop: 6 }}>{blSure ? t('LDraw {id} · BrickLink {bl}', { id, bl: bl.itemId }) : t('LDraw {id} · BrickLink number not in LDraw (probably {bl})', { id, bl: bl.itemId })}</p>
        <div style={{ margin: '20px 0 28px' }}>{actions}</div>
        {myParts}
      </main>
    );
  }
  return (
    <main className="lf-page lf-pd">
      <div className="lf-detail__top"><BackButton fallback={work?.href ?? '/parts'} /></div>
      <div className="lf-pd__grid">
        <div className="lf-pd__left">
          <PartImage c={colour} />
          {colour.image && colour.imageCredit && <p className="lf-caption lf-pd__credit">{t('Picture source')}: <a href={colour.imageCredit.href} target="_blank" rel="noopener noreferrer">{colour.imageCredit.name}</a> · <a href={colour.imageCredit.href} target="_blank" rel="noopener noreferrer">{t('View the original')}</a></p>}
          {work && work.colours.length > 0 && (
            <div className="lf-stack" style={{ gap: 8 }}>
              <span className="lf-caption" id="lf-pd-colours">{t('Colour in this build')}</span>
              <div className="lf-row lf-row--wrap" style={{ gap: 8 }} role="group" aria-labelledby="lf-pd-colours">
                {work.colours.map((c) => (
                  <ColourChip key={c.code} id={id} code={c.code} name={c.name} rgb={c.rgb} on={c.code === colour.code} />
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="lf-pd__right">
          <header className="lf-stack" style={{ gap: 6 }}>
            <h1 className="lf-title">{name}</h1>
            <p className="lf-caption">{blSure ? t('LDraw {id} · BrickLink {bl}', { id, bl: bl.itemId }) : t('LDraw {id} · BrickLink number not in LDraw (probably {bl})', { id, bl: bl.itemId })} · {colour.name}{colour.count !== null && work ? ` · ${t('× {n} in this build', { n: t.num(colour.count) })}` : ''}</p>
          </header>
          <PriceCard c={colour} partId={id} />
          <SellersCard c={colour} partId={id} />
          {work && colour.count !== null && (
            <section className="lf-panel lf-pd__card" aria-label={t('Where it is in this build')}>
              <h2 className="lf-pd__h">{t('Where it is in this build')}</h2>
              <div className="lf-row lf-row--between lf-pd__where">
                <span>{t('{n} pieces in {work}', { n: t.num(colour.count), work: work.title })}</span>
                <span className="lf-row" style={{ gap: 8 }}>
                  <LinkButton href={work.href} variant="ghost" size="sm">{t('Back to the parts list')}</LinkButton>
                  {work.threeD && <LinkButton href={work.threeD} variant="secondary" size="sm" icon={<Box size={16} />}>{t('Show in 3D')}</LinkButton>}
                </span>
              </div>
            </section>
          )}
          {actions}
          {myParts}
        </div>
      </div>
    </main>
  );
}

function ColourChip({ id, code, name, rgb, on }: { id: string; code: number; name: string; rgb: string; on: boolean }) {
  const sp = useSearchParams(); const q = new URLSearchParams(sp); q.set('color', String(code));
  return <Link href={`/parts/${encodeURIComponent(id)}?${q}`} className="lf-pd__chip" aria-current={on ? 'true' : undefined}><span className="lf-swatch lf-swatch--sm" style={{ background: rgb }} aria-hidden />{name}</Link>;
}

/** 큰 부품 그림 (BrickLink 카탈로그). 없거나 못 받으면 그 색의 큰 네모 */
function PartImage({ c }: { c: Colour }) {
  const [bad, setBad] = useState(false); const [w, setW] = useState<number | null>(null); const img = useRef<HTMLImageElement>(null);
  // BrickLink의 그림은 작은 것(100px쯤)도 있다 — 3배까지만 키워 흐려지는 것을 줄이고, 칸을 넘지는 않게
  const fit = (el: HTMLImageElement) => setW(Math.min(el.naturalWidth * 3, 480));
  useEffect(() => { const el = img.current; if (el && el.complete) { if (el.naturalWidth === 0) setBad(true); else fit(el); } }, []);
  return (
    <div className="lf-pd__image" data-missing={!c.image || bad || undefined}>
      {c.image && !bad ? <img ref={img} src={c.image} alt="" decoding="async" referrerPolicy="no-referrer" style={w ? { width: w } : undefined} onLoad={(e) => fit(e.currentTarget)} onError={() => setBad(true)} /> : <span className="lf-pd__swatch" style={{ background: c.rgb }} aria-hidden />}
    </div>
  );
}

/** 주소의 ?cond · ?ship을 바꾼다 (화면 데이터를 다시 읽는다) */
function useQuery() {
  const router = useRouter(); const sp = useSearchParams();
  return (patch: Record<string, string | null>) => { const q = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) (v === null ? q.delete(k) : q.set(k, v)); router.replace(`?${q}`, { scroll: false }); };
}

function PriceCard({ c, partId }: { c: Colour; partId: string }) {
  const t = useT(); const set = useQuery(); const p = c.price;
  if (!p) return null;
  const buy = c.bl.color !== null ? `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(c.bl.item)}&idColor=${c.bl.color}#T=S&C=${c.bl.color}` : `https://www.bricklink.com/v2/catalog/catalogitem.page?P=${encodeURIComponent(c.bl.item)}`;
  const seeSellers = <a className="ult-button" data-variant="primary" data-size="md" href={buy} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /><span className="ult-button__label">{t('See sellers on BrickLink')}</span></a>;
  return (
    <section className="lf-panel lf-pd__card" aria-label={t('Cheapest now')} data-state={p.state}>
      <div className="lf-row lf-row--between">
        <h2 className="lf-pd__h">{t('Cheapest now')}</h2>
        {p.state !== 'login' && (
          <div className="lf-pd__seg" role="group" aria-label={t('Condition')}>
            {(['N', 'U'] as const).map((k) => <button key={k} type="button" aria-pressed={c.cond === k} onClick={() => set({ cond: k === 'N' ? null : k })}>{k === 'N' ? t.ctx('New', 'condition') : t('Used')}</button>)}
          </div>
        )}
      </div>
      {p.state === 'login' && <>
        <b className="lf-pd__lead">{t('Log in to see prices')}</b>
        <p className="lf-caption">{t('Prices and sellers come from BrickLink’s current stock. Log in to see the cheapest ones.')}</p>
        <div><LinkButton href={`/login?next=${encodeURIComponent(`/parts/${partId}?color=${c.code}`)}`} variant="primary">{t('Log in')}</LinkButton></div>
      </>}
      {p.state === 'none' && <>
        <b className="lf-pd__lead">{t('Nobody is selling this colour right now')}</b>
        <p className="lf-caption">{t('Check BrickLink later. Your Wanted list keeps this part.')}</p>
      </>}
      {p.state === 'limit' && <>
        <b className="lf-pd__lead">{t('Today’s price lookups are used up')}</b>
        <p className="lf-caption">{t('We can only ask BrickLink for prices a limited number of times a day. Try again tomorrow, or look it up on BrickLink.')}</p>
        <div className="lf-row" style={{ gap: 8 }}>{seeSellers}</div>
      </>}
      {p.state === 'off' && <>
        <b className="lf-pd__lead">{t('Prices aren’t available right now')}</b>
        <p className="lf-caption">{t('BrickLink didn’t answer. Try again in a bit, or look it up on BrickLink.')}</p>
        <div className="lf-row" style={{ gap: 8 }}><Button2 onClick={() => set({ t: String(Date.now()) })}>{t('Try again')}</Button2>{seeSellers}</div>
      </>}
      {p.state === 'ok' && <PriceOk c={c} p={p} seeSellers={seeSellers} />}
    </section>
  );
}

function Button2({ onClick, children }: { onClick: () => void; children: string }) { return <button type="button" className="ult-button" data-variant="secondary" data-size="md" onClick={onClick}><span className="ult-button__label">{children}</span></button>; }

function PriceOk({ c, p, seeSellers }: { c: Colour; p: Extract<NonNullable<Colour['price']>, { state: 'ok' }>; seeSellers: React.ReactNode }) {
  const t = useT(); const cur = p.currency; const head = p.min ?? p.avg;
  return (
    <>
      <div className="lf-row lf-pd__big">{rich(t('<0>{amount}</0> <1>each</1>', { amount: money(head, cur, t.locale) }), [(c) => <span className="lf-pd__price">{c}</span>, (c) => <span className="lf-caption">{c}</span>])}</div>
      <p className="lf-caption">{t('Lowest price among sellers now · average {avg}', { avg: money(p.avg, cur, t.locale) })}</p>
      <div className="lf-row lf-pd__stats">
        <span><b>{t.num(p.lots)}</b><span className="lf-caption">{t('lots for sale')}</span></span>
        <span><b>{t.num(p.qty)}</b><span className="lf-caption">{t('pieces in stock')}</span></span>
      </div>
      {c.count !== null && <p className="lf-pd__need">{t('For all {n} in this build: about {amount}', { n: t.num(c.count), amount: money(head * c.count, cur, t.locale) })}</p>}
      <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>{seeSellers}</div>
      <p className="lf-caption">{p.stale ? t('BrickLink didn’t answer just now. This is the last price we saw, {when}.', { when: p.at ? t.ago(p.at) : '' }) : t('BrickLink current stock{when} · before shipping, fees and taxes. Lefa doesn’t sell parts.', { when: p.at ? ` · ${t.ago(p.at)}` : '' })}</p>
    </>
  );
}

/** 가장 싼 판매자들 (국가 · 가게 · 수량 · 값). 배송지로 거른다 */
function SellersCard({ c, partId }: { c: Colour; partId: string }) {
  const t = useT(); const set = useQuery(); const s = c.sellers;
  if (!s || s.state === 'login') return null;
  return (
    <section className="lf-panel lf-pd__card" aria-label={t('Cheapest sellers')} data-state={s.state}>
      <div className="lf-row lf-row--between lf-row--wrap">
        <h2 className="lf-pd__h">{t('Cheapest sellers')}</h2>
        <label className="lf-row lf-pd__ship" style={{ gap: 8 }}><span className="lf-caption">{t('Ships to')}</span>
          <select className="lf-pd__select" value={c.shipTo ?? 'ANY'} onChange={(e) => set({ ship: e.target.value })} aria-label={t('Ships to')}>
            {[...new Set([...(c.shipTo ? [c.shipTo] : []), ...SHIP_TO])].map((code) => <option key={code} value={code}>{regionName(code, code, t.locale)}</option>)}
            <option value="ANY">{t('Anywhere')}</option>
          </select>
        </label>
      </div>
      {s.state === 'limit' && <><b className="lf-pd__lead">{t('Today’s price lookups are used up')}</b><p className="lf-caption">{t('Open BrickLink to see who sells this part and where they ship from.')}</p></>}
      {s.state === 'off' && <><b className="lf-pd__lead">{t('Seller details aren’t available right now')}</b><p className="lf-caption">{t('Open BrickLink to see who sells this part and where they ship from.')}</p></>}
      {s.state === 'none' && <p className="lf-caption">{c.shipTo ? t('Nobody who ships to {country} is selling this colour right now.', { country: regionName(c.shipTo, c.shipTo, t.locale) }) : t('Nobody is selling this colour right now')}</p>}
      {s.state === 'ok' && <>
        <ol className="lf-pd__sellers" aria-label={t('Cheapest sellers')}>
          {s.lots.map((l, i) => (
            <li key={`${l.store}:${i}`}>
              <span className="lf-pd__cc" aria-hidden>{l.countryCode}</span>
              <span className="lf-pd__who"><b>{regionName(l.countryCode, l.country, t.locale)}</b><span className="lf-caption">{l.store} · {t('{n} pcs', { n: t.num(l.qty) })}</span></span>
              {i === 0 && <span className="lf-pd__tag">{t('Cheapest')}</span>}
              <b className="lf-pd__lotprice">{money(l.unit, s.currency, t.locale)}</b>
            </li>
          ))}
        </ol>
        <p className="lf-caption">{t('From BrickLink’s current stock, cheapest first. Shipping and fees depend on the seller — you buy on BrickLink.')}</p>
      </>}
    </section>
  );
}

function Moved({ to, from }: { to: string; from: string }) {
  const t = useT();
  return <main className="lf-page lf-narrow"><h1 className="lf-title">#{from}</h1><p className="lf-caption" style={{ margin: '8px 0 16px' }}>{t('This number is now LDraw {to}.', { to })}</p><LinkButton href={`/parts/${encodeURIComponent(to)}`} variant="primary">{t('Open {to}', { to })}</LinkButton></main>;
}
