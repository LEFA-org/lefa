// 영상 프리셋의 결과 화면 (시안 7-11 전시 상영 · 7-12 이야기 · 7-13 제작 다큐). 미리보기 · 대표 장면은 내보내기와 같은 evaluate()로 그린다.
// 고친 것은 스냅샷에 바로 저장 (편집기와 같은 저장 · revision). "자세히 편집" = 편집기, "영상 만들기" = 편집기의 내보내기 패널
import { Download, Lock, Pencil, Repeat, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Checkbox, SegmentedControl, Switch } from '@/ui';
import { Alert, Button, Field, IconButton, Input, useToast } from 'ultima-ds';
import { saveMediaProjectSnapshot } from '@/actions/media-project-save';
import Link from '@/components/Link';
import { QuickPreview } from '@/components/media/quick/QuickPreview';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { FILM_CONFIG } from '@api/lib/media-film-config';
import type { MediaAspect } from '@api/lib/media-config';
import { FILM_TRACKS, confirmPart, filmDate, filmDatesOrdered, filmParts, filmToggles, resetFilmDates, setFilmAspect, setFilmDate, setFilmNames, setFilmText, setFilmToggle, unconfirmedParts, type FilmPart, type FilmToggle } from '@api/lib/media-scene/film';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import type { load } from '@api/loaders/studio-media-film';
import '@/styles/media.css';
import '@/styles/media-quick.css'; // 미리보기(QuickPreview)의 모양 — 편집기 껍데기가 읽는 것과 같은 파일
import '@/styles/media-film.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-film');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError';
export const meta = () => studioTitle('New video');
export const shouldRevalidate = () => false; // 저장은 이 화면이 들고 있다

type Data = Awaited<ReturnType<typeof load>>;
const NAME: Record<string, string> = { 'exhibition-film': 'Exhibition film', 'story-cinematic': 'Story', 'build-documentary': 'Build documentary' };
const PART: Record<string, string> = { hero: 'Whole work', 'detail-1': 'Detail 1', 'detail-2': 'Detail 2', end: 'Creator name', intro: 'Introduction', scene: 'Scene', intent: 'Intent', outro: 'Ending' };
const FIELD: Record<string, string> = { title: 'Heading', sub: 'Second line', caption: 'Caption', kicker: 'Small line', quote: 'Artist’s words', creator: 'Creator name' };
const ASPECTS: Record<string, MediaAspect[]> = { 'exhibition-film': ['16:9', '9:16', '1:1', '4:5'], 'story-cinematic': ['9:16', '4:5', '1:1', '16:9'], 'build-documentary': ['9:16', '4:5', '1:1', '16:9'] };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function FilmResultRoute() {
  const d = useLoaderData<typeof clientLoader>();
  return <FilmResult key={d.project.id} d={d} />;
}

function FilmResult({ d }: { d: Data }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const id = d.project.id; const slug = d.snapshot.templateSlug as string;
  const [snap, setSnap] = useState<ProjectSnapshot>(d.snapshot);
  const rev = useRef(d.revision); const latest = useRef(d.snapshot); const saved = useRef(d.snapshot);
  const chain = useRef<Promise<boolean>>(Promise.resolve(true)); const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** 밀린 고친 것을 저장한다 (차례대로). 다른 곳에서 바뀌었으면 덮어쓰지 않고 알린다 */
  const flush = () => {
    clearTimeout(timer.current);
    chain.current = chain.current.then(async () => {
      const next = latest.current; if (next === saved.current) return true;
      const r = await saveMediaProjectSnapshot(id, next, rev.current);
      if (!r.ok) { toast({ title: r.code === 'conflict' ? t('This project changed somewhere else. Reload the page.') : t('Couldn’t save. Try again.'), tone: 'danger' }); return false; }
      rev.current = r.revision; saved.current = next; return true;
    }).catch(() => { toast({ title: t('Couldn’t save. Try again.'), tone: 'danger' }); return false; });
    return chain.current;
  };
  const change = (next: ProjectSnapshot) => { latest.current = next; setSnap(next); clearTimeout(timer.current); timer.current = setTimeout(() => void flush(), 600); };
  useEffect(() => () => { void flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (href: string) => { if (await flush()) router.push(href); };

  const parts = useMemo(() => filmParts(snap), [snap]);
  const on = filmToggles(snap);
  const total = snap.durationFrames;
  // 재생 (편집기 재생 헤드와 같은 방식). 반복이 켜져 있으면 처음으로 이어 튼다
  const [frame, setFrame] = useState(() => filmParts(d.snapshot)[0]?.frame ?? 0); const [playing, setPlaying] = useState(false);
  const fr = useRef(frame); fr.current = frame;
  const loop = slug === 'exhibition-film' && on.loop;
  useEffect(() => {
    if (!playing) return;
    const from = fr.current >= total - 1 ? 0 : fr.current; const t0 = performance.now(); let raf = 0;
    const tick = (now: number) => {
      const f = from + Math.floor(((now - t0) / 1000) * snap.fps);
      if (loop) setFrame(f % total);
      else if (f >= total - 1) { setFrame(total - 1); setPlaying(false); return; } else setFrame(f);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, total, snap.fps, loop]);
  const seek = (f: number) => { setPlaying(false); setFrame(Math.max(0, Math.min(total - 1, Math.round(f)))); };

  const unchecked = unconfirmedParts(snap);
  const blocked = unchecked.length > 0;
  const make = <Button variant="primary" disabled={blocked} leadingIcon={<Download size={16} />} onClick={() => void go(`/studio/media/projects/${id}/edit?export=1`)} data-testid="film-export">{t('Make the video')}</Button>;
  const detail = <Button variant="secondary" leadingIcon={<Pencil size={16} />} onClick={() => void go(`/studio/media/projects/${id}/edit`)} data-testid="film-edit">{t('Edit in detail')}</Button>;

  const preview = <div className="lf-film-preview" data-aspect={snap.aspect}>
    <QuickPreview snapshot={snap} files={d.files} title={d.project.title} safeZone={false} grid={false} frame={Math.min(frame, total - 1)} playing={playing} onSeek={seek} onPlaying={setPlaying}
      extra={slug === 'exhibition-film' ? <IconButton variant={on.loop ? 'secondary' : 'ghost'} aria-label={t('Repeat from the start')} aria-pressed={on.loop} icon={<Repeat size={18} />} onClick={() => change(setFilmToggle(snap, 'loop', !on.loop))} /> : undefined} />
  </div>;
  const scenes = <section className="lf-stack" aria-labelledby="film-scenes">
    <h2 id="film-scenes" className="lf-film-h2">{t('Key scenes')}</h2>
    <ul className="lf-film-scenes" data-testid="film-scenes">
      {parts.map((p, i) => <li key={p.key}>
        <button type="button" className="lf-film-scene" onClick={() => seek(p.frame)} aria-label={t('Show scene {n}', { n: i + 1 })}>
          <Still snapshot={snap} files={d.files} frame={p.frame} />
        </button>
        <b>{slug === 'build-documentary' ? (snap.film?.dates?.[p.key]?.value ? filmDate(snap.film.dates[p.key]!.value!, snap.film.locale) : p.name) : `${slug === 'story-cinematic' ? `${i + 1} ` : ''}${t.ctx(PART[p.key] ?? p.name, 'film')}`}</b>
        <span className="lf-caption">{slug === 'build-documentary' ? p.name : t('{a}–{b}s', { a: p.startS, b: p.endS })}</span>
      </li>)}
    </ul>
  </section>;

  const toggle = (which: FilmToggle, label: string, note: string) => (
    <div className="lf-film-toggle">
      <span className="lf-stack" style={{ gap: 0 }}><b>{label}</b><span className="lf-caption">{note}</span></span>
      <Switch aria-label={label} checked={on[which]} onChange={(e) => change(setFilmToggle(snap, which, e.currentTarget.checked))} data-testid={`film-toggle-${which}`} />
    </div>
  );
  const aspects = <div className="lf-stack" style={{ gap: 8 }}><b>{t('Aspect ratio')}</b>
    <SegmentedControl aria-label={t('Aspect ratio')} value={snap.aspect} onValueChange={(v: string) => change(setFilmAspect(snap, v as MediaAspect))} options={ASPECTS[slug]!.map((a) => ({ value: a, label: a }))} />
  </div>;
  const common = <>
    {snap.tracks.some((x) => x.id === FILM_TRACKS.creator) && toggle('creator', t('Show creator name'), snap.work.creator ?? '')}
    {toggle('mark', t('Lefa watermark'), t('A small mark at the bottom right'))}
  </>;

  return (
    <div className="lf-stack lf-film" data-slug={slug}>
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><Link href="/studio/media/new/film">{t('New video')}</Link><span aria-hidden>›</span><span aria-current="page">{t.ctx(NAME[slug]!, 'film')}</span></nav>
      <div className="lf-film-head">
        <h1 className="lf-title">{t.ctx(NAME[slug]!, 'film')} · {d.project.title}</h1>
        <div className="lf-film-actions">{detail}{make}</div>
      </div>
      <div className="lf-film-grid">
        <div className="lf-stack lf-film-main">
          {slug === 'exhibition-film' ? <>{preview}{scenes}</> : <>
            {scenes}{preview}
            <section className="lf-film-panel lf-stack" aria-labelledby="film-out"><h2 id="film-out" className="lf-film-h2">{t.ctx('Export options', 'film')}</h2>{aspects}{common}</section>
          </>}
        </div>
        <aside className="lf-stack lf-film-side">
          {slug === 'exhibition-film' && <>
            <Field label={t.ctx('Work name', 'film')}><Input value={snap.work.title ?? ''} maxLength={FILM_CONFIG.text.heading} onChange={(e) => change(setFilmNames(snap, e.currentTarget.value, snap.work.creator ?? ''))} data-testid="film-work-name" /></Field>
            <Field label={t.ctx('Creator name', 'film')}><Input value={snap.work.creator ?? ''} maxLength={FILM_CONFIG.text.heading} onChange={(e) => change(setFilmNames(snap, snap.work.title ?? '', e.currentTarget.value))} /></Field>
            {toggle('sound', t('No sound'), t('Good for playing at an exhibition'))}
            {toggle('loop', t('Repeat from the end to the start'), t('The downloaded file joins up too'))}
            {toggle('captions', t('Short captions'), t('Understandable without sound'))}
            {common}{aspects}
          </>}
          {slug === 'story-cinematic' && <Captions parts={parts} snap={snap} change={change} unchecked={unchecked} />}
          {slug === 'build-documentary' && <Dates parts={parts} snap={snap} files={d.files} change={change} />}
        </aside>
      </div>
      <div className="lf-film-mobilebar">{detail}{blocked ? <Button variant="primary" disabled>{t('Captions to check: {n}', { n: unchecked.length })}</Button> : make}</div>
    </div>
  );
}

/** 이야기: 장면과 자막 — 다 확인해야 내보낼 수 있다 */
function Captions({ parts, snap, change, unchecked }: { parts: FilmPart[]; snap: ProjectSnapshot; change: (s: ProjectSnapshot) => void; unchecked: string[] }) {
  const t = useT(); const [open, setOpen] = useState<string | null>(null);
  return (
    <section className="lf-stack" aria-labelledby="film-captions">
      <h2 id="film-captions" className="lf-film-h2">{t('Scenes and captions')}</h2>
      <p className="lf-caption">{t('Taken from your story. Check them before you can export.')}</p>
      <ul className="lf-film-list">
        {parts.map((p, i) => <li key={p.key} className="lf-film-row" data-testid={`film-part-${p.key}`}>
          <div className="lf-film-row__main">
            <Checkbox checked={!unchecked.includes(p.key)} onChange={(e) => change(confirmPart(snap, p.key, e.currentTarget.checked))} aria-label={t('Caption {n} checked', { n: i + 1 })} data-testid={`film-check-${p.key}`} />
            <span className="lf-stack lf-grow" style={{ gap: 0, minWidth: 0 }}><b>{i + 1} {t.ctx(PART[p.key] ?? p.name, 'film')}</b><span className="lf-caption lf-clamp1">{p.caption || t('No caption')}</span></span>
            <IconButton variant="ghost" aria-label={t('Edit caption {n}', { n: i + 1 })} aria-expanded={open === p.key} icon={<Pencil size={18} />} onClick={() => setOpen(open === p.key ? null : p.key)} />
          </div>
          {open === p.key && <div className="lf-stack" style={{ gap: 8 }}>
            {p.fields.map((f) => <Field key={f.clipId} label={t.ctx(FIELD[f.slot] ?? 'Caption', 'film')}>
              <Input value={f.value} maxLength={f.slot === 'quote' ? FILM_CONFIG.text.quote : FILM_CONFIG.text.line} onChange={(e) => change(setFilmText(snap, f.clipId, e.currentTarget.value))} data-testid={`film-input-${p.key}-${f.slot}`} />
            </Field>)}
          </div>}
        </li>)}
      </ul>
      {unchecked.length > 0 && <div data-testid="film-unchecked"><Alert tone="warning" icon={<TriangleAlert size={16} />} title={t('Captions not checked yet: {n}', { n: unchecked.length })} /></div>}
    </section>
  );
}

/** 제작 다큐: 영상 속 날짜만 고친다 (일지 원본은 그대로). 순서가 날짜순이 아니면 안내만 */
function Dates({ parts, snap, files, change }: { parts: FilmPart[]; snap: ProjectSnapshot; files: Data['files']; change: (s: ProjectSnapshot) => void }) {
  const t = useT(); const dates = snap.film?.dates ?? {};
  const edited = Object.values(dates).some((x) => x.value !== x.source);
  return (
    <section className="lf-stack" aria-labelledby="film-dates">
      <h2 id="film-dates" className="lf-film-h2">{t('Records and dates')}</h2>
      <p className="lf-caption">{t('Change a date here. Your journal stays as it is.')}</p>
      <ul className="lf-film-list">
        {parts.map((p) => { const x = dates[p.key]; const url = p.asset ? files[p.asset]?.url : null; return (
          <li key={p.key} className="lf-film-row lf-film-row__main" data-edited={(x && x.value !== x.source) || undefined}>
            {url ? <img className="lf-film-thumb" src={url} alt="" /> : <span className="lf-film-thumb" />}
            <span className="lf-stack lf-grow" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1">{p.name}</b><span className="lf-caption">{x && x.value !== x.source ? t('Changed here') : t('Journal date')}</span></span>
            <input type="date" className="lf-film-date" aria-label={t('Date in the video: {name}', { name: p.name })} value={x?.value ?? ''} onChange={(e) => change(setFilmDate(snap, p.key, e.currentTarget.value || null))} data-testid={`film-date-${p.key}`} />
          </li>
        ); })}
      </ul>
      {!filmDatesOrdered(snap) && <div data-testid="film-date-order"><Alert tone="warning" title={t('The dates are out of order. The scenes stay in the same order.')} /></div>}
      <div><Button variant="ghost" leadingIcon={<RotateCcw size={16} />} disabled={!edited} onClick={() => change(resetFilmDates(snap))} data-testid="film-date-reset">{t('Back to journal dates')}</Button></div>
      <p className="lf-film-note"><Lock size={16} aria-hidden />{t('Private notes are never put in the video.')}</p>
    </section>
  );
}

/** 대표 장면 한 컷: 내보내기와 같은 evaluate() · paintStill */
function Still({ snapshot, files, frame }: { snapshot: ProjectSnapshot; files: Data['files']; frame: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [w, h] = snapshot.aspect.split(':').map(Number) as [number, number]; const k = 640 / Math.max(w, h);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ac = new AbortController();
    const tm = setTimeout(() => {
      void import('@/lib/media/scene-render').then(({ paintStill }) => paintStill(cv, { snapshot, assets: Object.entries(files).map(([id, f]) => ({ id, kind: f.kind, url: f.url, revisionId: f.revisionId })), fps: snapshot.fps, frames: 1, seconds: 0, still: frame }, frame, new Map(), { signal: ac.signal }))
        .catch(() => { /* 그림을 못 그려도 화면은 쓸 수 있다 */ });
    }, 150);
    return () => { clearTimeout(tm); ac.abort(); };
  }, [snapshot, files, frame]);
  return <canvas ref={ref} width={Math.round(w * k)} height={Math.round(h * k)} style={{ aspectRatio: `${w} / ${h}` }} aria-hidden />;
}
