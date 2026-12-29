// 탐색 첫 화면 (E01, CREATOR_SPACE_ENABLED): 첫 방문 소개 · 주제와 제작 방식 거르기 · 다음 장면 · 추천 묶음.
// 데이터는 lib/explore-home — 비어 있는 블록은 그리지 않는다
import { ArrowRight, Box, Calendar, Camera, Check, ChevronRight, Plus } from 'lucide-react';
import { useLocation } from 'react-router';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { Tag } from '@/ui';
import { useT } from '@/lib/i18n';
import type { HomeBlocks, Sample, Scene, ViewForm, WorkFilters } from '@api/lib/explore-home';
import { PRODUCTION_METHODS, WORK_TOPICS } from '@api/lib/creator-space-config';

export const FORM_LABEL: Record<ViewForm, string> = { photo: 'Photos', video: 'Video', tour: 'Tour', '3d': '3D' };
export const MADE_LABEL = Object.fromEntries(PRODUCTION_METHODS) as Record<string, string>;
const sceneHref = (s: { workId: string; blockId: string; pointId?: string }) => `/projects/${s.workId}?scene=${s.blockId}${s.pointId ? `&point=${s.pointId}` : ''}`;

/** 장면 사진: 작가가 정한 확대 위치 그대로 */
function SceneImg({ s }: { s: Scene }) {
  const f = s.focus; const at = f ? `${f.cx * 100}% ${f.cy * 100}%` : undefined;
  return <img src={s.imageUrl} alt="" loading="lazy" style={f ? { objectPosition: at, transform: `scale(${f.zoom})`, transformOrigin: at } : undefined} />;
}

export function SceneTeaser({ scene }: { scene: Scene }) {
  const t = useT();
  return (
    <Link href={sceneHref(scene)} className="lf-ex-next">
      <span className="lf-ex-next__img"><SceneImg s={scene} /></span>
      <span className="lf-grow"><span className="lf-caption">{t('Next scene')}</span><b>{scene.title || t('Scene')}</b></span>
      <ChevronRight size={16} className="lf-muted" aria-hidden />
    </Link>
  );
}

export function ExploreIntro({ samples }: { samples: Sample[] }) {
  const t = useT();
  return (
    <section className="lf-ex-intro">
      <h1>{t('From a single photo to a 3D model, show your works and the stories inside them.')}</h1>
      {samples.length > 0 && (
        <div className="lf-ex-intro__samples">{samples.map((s) => {
          const made = s.made === 'physical' ? t('Physical work') : t('Digital work');
          return (
            <Link key={s.id} href={`/projects/${s.id}`} className="lf-ex-sample">
              <span className="lf-ex-sample__img"><img src={s.coverUrl} alt="" /></span>
              <span className="lf-ex-sample__made"><Tag color="neutral" dot={false}>{s.made === 'physical' ? <Camera size={12} aria-hidden /> : <Box size={12} aria-hidden />}{made}</Tag></span>
              <b>{s.title}</b>
              <span className="lf-caption">{s.maker}<span className="lf-ex-sample__forms">{s.forms.map((f) => ` · ${t(FORM_LABEL[f])}`).join('')}</span></span>
            </Link>
          );
        })}</div>
      )}
      <div className="lf-ex-intro__actions">
        <LinkButton href="/explore?view=gallery">{t('Browse works')}</LinkButton>
        <LinkButton href={`/signup?next=${encodeURIComponent('/studio/projects/new')}`} variant="primary" icon={<Plus size={16} />}>{t('Add your work')}</LinkButton>
      </div>
    </section>
  );
}

/** 주제 · 제작 방식 (서로 독립). 상태는 주소에 — 피드 ↔ 갤러리를 오가도 남는다 */
export function ExploreFilters({ filters }: { filters: WorkFilters }) {
  const t = useT(); const here = useLocation();
  const href = (key: 'topic' | 'made', v?: string) => {
    const q = new URLSearchParams(here.search); q.delete('page'); if (v) q.set(key, v); else q.delete(key);
    return `/explore${q.size ? `?${q}` : ''}`;
  };
  const chip = (key: 'topic' | 'made', v: string | undefined, label: string, check: boolean) => {
    const on = filters[key] === v;
    return <LinkButton key={label} href={href(key, v)} scroll={false} variant={on ? 'soft' : 'ghost'} aria-current={on ? 'page' : undefined} icon={check && on ? <Check size={14} /> : undefined}>{t(label)}</LinkButton>;
  };
  return (
    <div className="lf-ex-filters">
      <nav className="lf-ex-topics" aria-label={t('Topics')}>
        {chip('topic', undefined, 'All', true)}
        {WORK_TOPICS.map(([v, l]) => chip('topic', v, l, true))}
      </nav>
      <div className="lf-ex-made">
        <span className="lf-caption">{t('Build method')}</span>
        <nav aria-label={t('Build method')}>
          {chip('made', undefined, 'Any', false)}
          {PRODUCTION_METHODS.map(([v, l]) => chip('made', v, l, false))}
        </nav>
      </div>
    </div>
  );
}

const Head = ({ children }: { children: React.ReactNode }) => <h2 className="lf-h2 lf-ex-h">{children}</h2>;
const Cover = ({ url }: { url: string | null }) => <span className="lf-ex-cover">{url && <img src={url} alt="" loading="lazy" />}</span>;

export function PickedScenes({ scenes }: { scenes: HomeBlocks['scenes'] }) {
  const t = useT();
  if (!scenes.length) return null;
  return (
    <section className="lf-ex-block" aria-label={t('Scenes picked by the makers')}>
      <Head>{t('Scenes picked by the makers')}</Head>
      <div className="lf-ex-scenes">{scenes.map((s) => (
        <Link key={`${s.workId}-${s.pointId}`} href={sceneHref(s)} className="lf-ex-scene">
          <span className="lf-ex-scene__img"><SceneImg s={s} /></span>
          <span className="lf-caption">{[s.maker, s.title].filter(Boolean).join(' · ')}</span>
        </Link>
      ))}</div>
    </section>
  );
}

export function MoreBlocks({ blocks }: { blocks: HomeBlocks }) {
  const t = useT(); const { worlds, notes, show } = blocks;
  const day = (d: string) => t.date(d, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return (
    <>
      {worlds.length > 0 && (
        <section className="lf-ex-block" aria-label={t('Connected worlds')}>
          <Head>{t('Connected worlds')}</Head>
          <div className="lf-ex-worlds">{worlds.map((w) => (
            <Link key={w.id} href={w.href} className="lf-ex-world"><Cover url={w.coverUrl} /><b>{w.title}</b><span className="lf-caption">{w.maker} · {t.plural(w.works, 'work')}</span></Link>
          ))}</div>
        </section>
      )}
      {notes.length > 0 && (
        <section className="lf-ex-block" aria-label={t('How it was made')}>
          <Head>{t('How it was made')}</Head>
          <div>{notes.map((n) => (
            <Link key={n.workId} href={sceneHref(n)} className="lf-ex-note">
              <span className="lf-grow"><span className="lf-caption">{[n.wip && t('Work in progress'), n.maker].filter(Boolean).join(' · ')}</span><b>{n.title}</b>{n.text && <span className="lf-caption lf-ex-note__text">{n.text}</span>}</span>
              {n.imageUrl && <img src={n.imageUrl} alt="" loading="lazy" />}
            </Link>
          ))}</div>
        </section>
      )}
      {show && (
        <section className="lf-ex-block" aria-label={t('Works on show')}>
          <Head>{t('Works on show')}</Head>
          <Link href={`/exhibitions/${show.id}`} tabIndex={-1} aria-hidden><span className="lf-ex-cover lf-ex-cover--wide">{show.coverUrl && <img src={show.coverUrl} alt="" loading="lazy" />}</span></Link>
          <div className="lf-ex-show">
            <div className="lf-grow">
              <b>{show.title}</b>
              <div className="lf-caption">{[[show.startsOn && day(show.startsOn), show.endsOn && day(show.endsOn)].filter(Boolean).join(' – '), show.venue].filter(Boolean).join(' · ')}</div>
              <Tag color="success" dot={false}><Calendar size={12} aria-hidden />{t('Ongoing')} · {t.plural(show.works, 'work')}</Tag>
            </div>
            <LinkButton href={`/exhibitions/${show.id}`} trailing={<ArrowRight size={16} />}>{t('View exhibition')}</LinkButton>
          </div>
        </section>
      )}
    </>
  );
}
