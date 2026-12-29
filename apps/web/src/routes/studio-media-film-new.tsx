// Studio › 미디어 › 새 영상: 프리셋 고르기 (시안 7-10). 전시 상영 · 이야기 · 제작 다큐 + 다른 프리셋(기존 마법사로)
import { ArrowRight, Box, CheckCircle2, ChevronRight, Clapperboard, Film, Images, Info, Plus } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { NativeSelect } from '@/ui';
import { Button, useToast } from 'ultima-ds';
import { createMediaFilm } from '@/actions/media-film';
import Link from '@/components/Link';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { FILM_CONFIG, FILM_SLUGS, type FilmSlug } from '@api/lib/media-film-config';
import type { load } from '@api/loaders/studio-media-film-new';
import '@/styles/media.css';
import '@/styles/media-film.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-film-new');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError';
export const meta = () => studioTitle('New video');

const E = FILM_CONFIG.exhibition, S = FILM_CONFIG.story, D = FILM_CONFIG.documentary;
const COPY: Record<FilmSlug, { name: string; en: string; desc: string; uses: string; start: string }> = {
  'exhibition-film': { name: 'Exhibition film', en: 'Exhibition Film', desc: 'A slow camera with the work name and your name, silent and on repeat.', uses: 'Uses: work photos · work name · creator name', start: 'Start with Exhibition film' },
  'story-cinematic': { name: 'Story', en: 'Story Cinematic', desc: 'Shows the introduction, a main scene, your intent and an ending.', uses: 'Uses: scenes from your story · artist’s words', start: 'Start with Story' },
  'build-documentary': { name: 'Build documentary', en: 'Build Documentary', desc: 'Journal photos and dates, trial and error included.', uses: 'Uses: your journal records · private notes stay out', start: 'Start with Build documentary' },
};

export default function NewFilm() {
  const d = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const c = d.chosen;
  const [preset, setPreset] = useState<FilmSlug>('exhibition-film'); const [busy, setBusy] = useState(false);
  const picked: FilmSlug = c && !c.cards[preset].ready ? FILM_SLUGS.find((s) => c.cards[s].ready) ?? preset : preset;
  const start = async () => {
    if (!c || busy) return;
    setBusy(true);
    const r = await createMediaFilm({ workId: c.work.id, preset: picked, locale: t.locale, words: { byline: t('A work by {name}', { name: c.work.creator }), why: t('Why I made it') } });
    if ('error' in r) { setBusy(false); toast({ title: t(r.error), tone: 'danger' }); return; }
    router.push(`/studio/media/projects/${r.id}/film`);
  };
  const chips = (s: FilmSlug): string[] => s === 'exhibition-film' ? [E.aspect, t('{n}s', { n: E.hero + E.detail * E.details + E.end + E.back }), t('No sound'), t.ctx('Repeats', 'film')]
    : s === 'story-cinematic' ? [S.aspect, t('{n}s', { n: S.intro + S.scene + S.intent + S.outro }), t('Captions')]
    : [D.aspect, t('{n}s', { n: D.entry * Math.max(1, c?.cards[s].count || D.entries) }), t('Dates shown')];
  const status = (s: FilmSlug) => {
    const card = c!.cards[s];
    if (!card.ready) return s === 'build-documentary' ? t('Choose journal entries with photos first.') : t('Add a photo to this work first.');
    if (s === 'exhibition-film') return t('Ready to make');
    if (s === 'story-cinematic') return card.count ? t('Scenes from your story: {n}', { n: card.count }) : t('No scenes in your story yet, so photos fill in');
    return t('Journal records: {n}', { n: card.count });
  };
  const art = (s: FilmSlug) => {
    const photos = c!.photos.map((p) => p.url);
    if (s === 'exhibition-film') return <span className="lf-film-art lf-film-art--wide">{photos[0] && <img src={photos[0]} alt="" />}<span className="lf-film-art__name"><b>{c!.work.title}</b><small>{c!.work.creator}</small></span></span>;
    return (
      <span className="lf-film-art">
        {[0, 1, 2].map((i) => <span key={i} className="lf-film-art__tile">{photos.length > 0 && <img src={photos[i % photos.length]} alt="" data-crop={i === 1 || undefined} />}
          {s === 'build-documentary' && c!.records[i]?.date && <small className="lf-film-art__date">{c!.records[i]!.date!.slice(5).replace('-', '. ')}</small>}</span>)}
      </span>
    );
  };
  const other = [
    { key: 'cinematic_reveal', icon: <Film size={18} />, name: t('Cinematic Showcase'), note: t('Whole · details · finish') },
    { key: 'hero_reveal', icon: <Clapperboard size={18} />, name: t('Model Tour'), note: t('Point by point') },
    { key: 'build_timelapse', icon: <Images size={18} />, name: t('Build Timelapse'), note: t('Journal photos, fast'), log: true },
    { key: 'blank', icon: <Plus size={18} />, name: t('Blank video'), note: t('From scratch') },
  ];
  return (
    <div className="lf-stack lf-film-new">
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{t('New video')}</span></nav>
      <div className="lf-film-head">
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('What video will you make?')}</h1>
          <p className="lf-muted">{t('Scenes are filled in first. Change the order and the words on the next screen.')}</p>
        </div>
        {c && <div className="lf-film-work">
          {c.work.cover ? <img src={c.work.cover} alt="" /> : <Box size={20} aria-hidden />}
          <NativeSelect aria-label={t('Work')} value={c.work.id} onChange={(e) => router.replace(`/studio/media/new/film?work=${e.currentTarget.value}`)}>
            {d.works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
          </NativeSelect>
        </div>}
      </div>
      {!c ? <p className="lf-muted">{t('Add a work with a photo first.')} <Link href="/studio/projects/new">{t('New work')}</Link></p> : <>
        <div className="lf-film-cards" role="radiogroup" aria-label={t('Video presets')}>
          {FILM_SLUGS.map((s) => (
            <label key={s} className="lf-film-card" data-on={picked === s || undefined} data-off={!c.cards[s].ready || undefined} data-testid={`film-preset-${s}`}>
              <input type="radio" name="film-preset" className="lf-visually-hidden" checked={picked === s} disabled={!c.cards[s].ready} onChange={() => setPreset(s)} />
              {art(s)}
              <b className="lf-film-card__name">{t.ctx(COPY[s].name, 'film')}</b>
              {t.locale !== 'en' && <span className="lf-caption" lang="en">{COPY[s].en}</span>}
              <span>{t(COPY[s].desc)}</span>
              <span className="lf-caption">{t(COPY[s].uses)}</span>
              <span className="lf-film-chips">{chips(s).map((x) => <span key={x}>{x}</span>)}</span>
              <span className="lf-film-status" data-ok={c.cards[s].ready || undefined}>{c.cards[s].ready ? <CheckCircle2 size={16} aria-hidden /> : <Info size={16} aria-hidden />}{status(s)}</span>
            </label>
          ))}
        </div>
        <h2 className="lf-film-h2">{t('Other presets')}</h2>
        <div className="lf-film-others">
          {other.map((o) => (
            <Link key={o.key} href={`/studio/media/new?source=work&work=${c.work.id}&template=${o.key}${o.log ? '&log=1' : ''}`} className="lf-film-other">
              {o.icon}<span className="lf-stack lf-grow" style={{ gap: 0 }}><b>{o.name}</b><span className="lf-caption">{o.note}</span></span><ChevronRight size={16} aria-hidden />
            </Link>
          ))}
        </div>
        <div className="lf-film-bar">
          <Button variant="primary" size="lg" disabled={busy || !c.cards[picked].ready} leadingIcon={<ArrowRight size={16} />} onClick={() => void start()}>{t(COPY[picked].start)}</Button>
        </div>
      </>}
    </div>
  );
}
