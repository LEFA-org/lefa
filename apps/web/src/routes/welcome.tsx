// 가입 바로 뒤 (Google 첫 로그인도) — Figma ON01–03 · ONM01–03: 만드는 사람 · 구경하는 사람 → 나라 → 관심 분류.
// 왼쪽은 Lefa에 올라온 실제 작품 사진, 오른쪽은 질문 하나. 진행은 레고 스터드 세 개(지나간 단계는 눌러서 돌아간다). 언제든 건너뛸 수 있다
import { ArrowRight, Box, Check, Compass, Search } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { saveOnboarding } from '@/actions/settings';
import { HandleField } from '@/components/HandleField';
import { Logo } from '@/components/Logo';
import { loadCatalog } from '@/i18n';
import { apiClientLoader } from '@/lib/api';
import { LANG_COOKIE, useT } from '@/lib/i18n';
import { title } from '@/lib/meta';
import { Alert, Button } from '@/ui';
import { CAT_ICON } from '@/components/InterestPicker';
import { COUNTRIES, flagOf, guessCountry } from '@api/lib/countries';
import { languageForCountry } from '@api/lib/locale';
import type { load } from '@api/loaders/welcome';
import '@/styles/welcome.css';

export const clientLoader = apiClientLoader<typeof load>('welcome');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Welcome');

type Role = 'builder' | 'explorer';
type D = ReturnType<typeof useLoaderData<typeof clientLoader>>;
type Shot = D['showcase'][number];

export default function Welcome() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT();
  // 핸들은 이 안내의 첫 단계에서 정한다 (아직 없는 사람만 — 건너뛸 수 없다)
  const [step, setStep] = useState(d.needsHandle ? 0 : 1);
  const total = d.needsHandle ? 4 : 3, shown = d.needsHandle ? step + 1 : step;
  const [handle, setHandle] = useState(d.suggestedHandle); const [handleOk, setHandleOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<Role | null>(d.role ?? null);
  const [country, setCountry] = useState<string | null>(d.country);
  // 서버가 짐작하지 못했으면(언어 머리 없음) 브라우저 언어로 한 번 더
  const [guess, setGuess] = useState<string | null>(d.country);
  useEffect(() => { if (!d.country) { const g = guessCountry(navigator.languages); if (g) { setGuess(g); setCountry(g); } } }, [d.country]);
  const [interests, setInterests] = useState<string[]>(d.interests);
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const finish = async (which: 'save' | 'skip') => {
    setBusy(which); setError(null);
    // 핸들은 쓸 수 있다고 확인된 것만 보낸다 (건너뛰어도 고른 핸들은 남긴다). 서버가 한 번 더 본다
    const r = await saveOnboarding({ role, country, interests, handle: d.needsHandle && handleOk ? handle : null }, d.next).finally(() => setBusy(null));
    if (r?.error) { setError(t(r.error.replace(/^@\S+ is taken\.$/, '@{handle} is taken.'), { handle: handle })); if (d.needsHandle) setStep(0); }
  };
  const shots = d.showcase.length ? d.showcase : [];
  const caption = shots[Math.max(0, step - 1) % Math.max(1, shots.length)]; // 핸들 단계(0)도 첫 사진부터
  const primary = step < 3 ? t('Continue') : role === 'builder' ? t('Start building') : t('Start exploring');
  // 고른 나라가 화면 언어를 정한다: 한국 → 한국어, 일본 → 일본어, 나머지 나라는 영어 (끝나고 화면이 다시 그려질 때 바뀐다). 나라를 보이지 않기로 했으면(null) 지금 언어 그대로
  const rememberLanguage = () => { try { if (country === null) return; const lang = languageForCountry(country); document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`; void loadCatalog(lang).catch(() => {}); } catch { /* 쿠키를 못 써도 괜찮다 */ } };
  const go = () => { if (step === 2) rememberLanguage(); if (step < 3) setStep(step + 1); else void finish('save'); };
  const canGo = step === 0 ? handleOk : step === 1 ? !!role : true;

  return (
    <div className="lf-onb">
      <Showcase shots={shots} step={step} caption={caption} />
      <MobileStrip shots={shots} step={step} />
      <main className="lf-onb__main">
        <div className="lf-onb__col">
          <div className="lf-onb__top">
            <Studs step={shown} total={total} onBack={(n) => setStep(d.needsHandle ? n - 1 : n)} />
            {step > 0 && <Button variant="ghost" size="sm" loading={busy === 'skip'} disabled={busy === 'save'} onClick={() => finish('skip')}>{t('Skip for now')}</Button>}
          </div>

          {step === 0 && <>
            <Heading over={t('Welcome, {name}', { name: d.name })} title={t('Pick your @handle')} sub={t('This is your public name on Lefa. You can change it later in Settings.')} />
            <HandleField value={handle} onChange={setHandle} onStatus={setHandleOk} autoFocus />
          </>}

          {step === 1 && <>
            <Heading over={t('Welcome, {name}', { name: d.name })} title={t('How will you use Lefa?')}
              sub={t('Pick the closer one — you can do everything either way. It only decides what you see first.')} />
            <div className="lf-onb__roles" role="radiogroup" aria-label={t('How will you use Lefa?')}>
              <RoleCard on={role === 'builder'} onPick={() => setRole('builder')} icon={<Box size={18} />} name={t('I build')}
                text={t('Share builds in 3D, post progress and publish instructions.')} pics={shots.slice(0, 1)} />
              <RoleCard on={role === 'explorer'} onPick={() => setRole('explorer')} icon={<Compass size={18} />} name={t('I’m here to explore')}
                text={t('Discover builds, follow creators and get the parts to build them.')} pics={shots.slice(1, 4)} />
            </div>
          </>}

          {step === 2 && <>
            <Heading title={t('Where do you build from?')} sub={t('We show it on your profile with its flag. Change it any time in Settings.')} />
            <CountryPick value={country} guess={guess} popular={d.popular.filter((c) => c !== guess)} onPick={setCountry} />
          </>}

          {step === 3 && <>
            <Heading title={t('What do you like to build?')} sub={t('Pick a few. For you and the gallery show these first — nothing else is hidden.')} />
            <div className="lf-onb__tiles" role="group" aria-label={t('Interests')}>
              {d.categories.map((c) => { const on = interests.includes(c.name);
                return (
                  <button key={c.name} type="button" className="lf-onb__tile" aria-pressed={on} data-on={on || undefined}
                    onClick={() => setInterests(on ? interests.filter((x) => x !== c.name) : [...interests, c.name])}>
                    {c.photo ? <img src={c.photo} alt="" loading="lazy" /> : <span className="lf-onb__tile-empty">{(() => { const I = CAT_ICON[c.name]; return I ? <I size={28} aria-hidden /> : null; })()}</span>}
                    <span className="lf-onb__tile-name">{t(c.name)}</span>
                    {on && <Tick />}
                  </button>
                ); })}
            </div>
          </>}

          {error && <Alert tone="danger" title={error} />}
          <div className="lf-onb__actions">
            {step === 3 && <span className="lf-onb__count">{t('{n} picked', { n: interests.length })}</span>}
            <Button variant="primary" size="lg" fullWidth trailingIcon={<ArrowRight size={18} />} disabled={!canGo || busy === 'skip'} loading={busy === 'save'} onClick={go}>{primary}</Button>
          </div>
          {step === 2 && country !== null && <button type="button" className="lf-onb__link" onClick={() => setCountry(null)}>{t('Don’t show a country')}</button>}
          {step === 2 && country === null && <p className="lf-onb__hint">{t('No country will show on your profile.')}</p>}
        </div>
      </main>
    </div>
  );
}

function Heading({ over, title: h, sub }: { over?: string; title: string; sub: string }) {
  return (
    <div className="lf-onb__head">
      {over && <p className="lf-onb__over">{over}</p>}
      <h1 className="lf-onb__title">{h}</h1>
      <p className="lf-onb__sub">{sub}</p>
    </div>
  );
}

/** 진행: 레고 스터드 세 개. 지나간 단계는 눌러서 돌아간다 */
function Studs({ step, total, onBack }: { step: number; total: number; onBack: (n: number) => void }) {
  const t = useT();
  return (
    <div className="lf-onb__progress">
      <ol className="lf-onb__studs" aria-label={t('Step {n} of {total}', { n: step, total })}>
        {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
          <li key={n}>
            <button type="button" className="lf-onb__stud" data-state={n < step ? 'done' : n === step ? 'now' : 'todo'} disabled={n >= step}
              aria-label={t('Step {n} of {total}', { n, total })} aria-current={n === step ? 'step' : undefined} onClick={() => onBack(n)} />
          </li>
        ))}
      </ol>
      <span className="lf-onb__step">{step} / {total}</span>
    </div>
  );
}

function Tick() { return <span className="lf-onb__tick" aria-hidden><Check size={14} strokeWidth={3} /></span>; }

function RoleCard({ on, onPick, icon, name, text, pics }: { on: boolean; onPick: () => void; icon: ReactNode; name: string; text: string; pics: Shot[] }) {
  return (
    <button type="button" role="radio" aria-checked={on} className="lf-onb__role" data-on={on || undefined} onClick={onPick}>
      <span className="lf-onb__role-pic" data-n={pics.length}>{pics.length ? pics.map((p) => <img key={p.photo} src={p.photo} alt="" />) : <span className="lf-onb__tile-empty" />}</span>
      <span className="lf-onb__role-body">
        <span className="lf-onb__role-name">{icon}{name}</span>
        <span className="lf-onb__role-text">{text}</span>
      </span>
      {on && <Tick />}
    </button>
  );
}

/** 나라: 짐작한 나라를 크게, 아래에 검색과 자주 고르는 나라. 이름은 화면 언어로 */
function CountryPick({ value, guess, popular, onPick }: { value: string | null; guess: string | null; popular: string[]; onPick: (c: string) => void }) {
  const t = useT();
  const [q, setQ] = useState('');
  const names = useMemo(() => new Intl.DisplayNames([t.locale], { type: 'region' }), [t.locale]);
  const name = (c: string) => names.of(c) ?? c;
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return popular;
    return COUNTRIES.filter((c) => name(c).toLowerCase().includes(s) || c.toLowerCase() === s).sort((a, b) => name(a).localeCompare(name(b), t.locale)).slice(0, 12);
  }, [q, popular, t.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const big = value ?? guess;
  return (
    <div className="lf-onb__country">
      {big && (
        <button type="button" className="lf-onb__detected" data-on={value === big || undefined} aria-pressed={value === big} onClick={() => onPick(big)}>
          <span className="lf-onb__flag" aria-hidden>{flagOf(big)}</span>
          <span className="lf-onb__detected-text">
            <b>{name(big)}</b>
            <span>{big === guess && value !== null ? t('Guessed from your browser’s language') : t('Your pick')}</span>
          </span>
          {value === big && <Tick />}
        </button>
      )}
      <p className="lf-onb__label">{t('Or choose another')}</p>
      <label className="lf-onb__search">
        <Search size={16} aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search countries')} aria-label={t('Search countries')} />
      </label>
      <div className="lf-onb__chips">
        {found.length ? found.map((c) => (
          <button key={c} type="button" className="lf-onb__chip" data-on={value === c || undefined} aria-pressed={value === c} onClick={() => { onPick(c); setQ(''); }}>
            <span aria-hidden>{flagOf(c)}</span>{name(c)}
          </button>
        )) : <p className="lf-onb__hint">{t('No country matches “{q}”.', { q })}</p>}
      </div>
    </div>
  );
}

/** 왼쪽: 작품 사진 3열 모자이크 (엇갈려 쌓고 배경으로 녹인다) + 이 단계의 작품 캡션 */
function Showcase({ shots, step, caption }: { shots: Shot[]; step: number; caption?: Shot }) {
  const t = useT();
  const cols = [0, 1, 2].map((c) => Array.from({ length: 5 }, (_, i) => shots[(c * 5 + i + step * 3) % Math.max(1, shots.length)]).filter(Boolean) as Shot[]);
  return (
    <aside className="lf-onb__show" aria-hidden={!caption}>
      <div className="lf-onb__logo"><Logo /></div>
      {shots.length > 0 && <div className="lf-onb__mosaic" data-step={step}>
        {cols.map((col, ci) => <div key={ci} className="lf-onb__mcol">{col.map((s, i) => <img key={`${s.photo}-${i}`} src={s.photo} alt="" style={{ height: [300, 240, 290, 260, 280][(i + ci) % 5] }} />)}</div>)}
      </div>}
      {shots.some((s) => s.credit) && (
        <details className="lf-onb__credits">
          <summary>{t('Photo credits')}</summary>
          <ul>{shots.filter((s) => s.credit).map((s) => <li key={s.photo}>{s.title} — {s.credit}</li>)}</ul>
        </details>
      )}
      {caption && (
        <figure className="lf-onb__caption">
          <img src={caption.photo} alt="" />
          <figcaption><b>{caption.title}</b><span>{caption.credit ?? t('by {name}', { name: caption.by })}{caption.category ? ` · ${t(caption.category)}` : ''}</span></figcaption>
        </figure>
      )}
    </aside>
  );
}

/** 휴대폰: 위에 작품 사진 띠 */
function MobileStrip({ shots, step }: { shots: Shot[]; step: number }) {
  const row = Array.from({ length: 4 }, (_, i) => shots[(i + step * 4) % Math.max(1, shots.length)]).filter(Boolean) as Shot[];
  if (!row.length) return null;
  return <div className="lf-onb__strip" aria-hidden>{row.map((s, i) => <img key={`${s.photo}-${i}`} src={s.photo} alt="" />)}<span className="lf-onb__strip-fade" /></div>;
}
