import { ChevronRight, Image as ImageIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { agoText } from '@/components/studio/Bits';
import { loadUrl } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { Button, EmptyState, Tag } from '@/ui';
import { decode, type Envelope } from '@api/wire';
import type { FeedFilter, FeedItem, WorkFeed as Feed } from '@api/lib/studio-feed';
import '@/styles/studio-feed.css';

// 작품 편집기의 "Log & posts" 탭 (work-feed): 이 작품의 사진 · 제작 기록 · 게시물을 한 목록에 최신순으로. 읽기 전용 — 줄을 열면 기존 편집 화면으로 간다 (글) / 사진 탭의 그 사진으로 (사진).
// 목록은 서버(로더 studio-project-feed)가 만들고, 이 탭을 열 때 읽는다 (더 보기 = 이어 읽기). 상태 칩은 서버가 준 값을 그대로 옮긴다.
export const FEED_FILTER_ORDER: readonly FeedFilter[] = ['all', 'photo', 'log', 'post', 'draft'];
const FILTER_LABEL: Record<FeedFilter, string> = { all: 'All', photo: 'Photos', log: 'Build Log', post: 'Posts', draft: 'Drafts' };
const KIND_LABEL = { photo: 'Photo', log: 'Build Log', post: 'Post' } as const;
const VIS: Record<string, ['success' | 'neutral' | 'info', string]> = { public: ['success', 'Published'], followers: ['success', 'Followers'], private: ['info', 'Only me'], draft: ['neutral', 'Draft'] };

/** 줄의 상태 칩 (글: 운영팀이 숨긴 것 > 공개 범위 · 사진: 공개본에 있는가) */
export function chipOf(i: FeedItem): ['success' | 'neutral' | 'info' | 'warning', string] {
  if (i.kind === 'photo') return i.waiting ? ['neutral', 'Not published yet'] : ['success', 'Published'];
  if (i.hidden) return ['warning', 'Hidden'];
  return VIS[i.visibility ?? 'draft'] ?? ['neutral', 'Draft'];
}

type State = { feed: Feed; items: FeedItem[] } | null;

function useFeed(workId: string, filter: FeedFilter, active: boolean) {
  const [state, setState] = useState<State>(null); const [status, setStatus] = useState<'idle' | 'loading' | 'more' | 'error'>('idle');
  const stale = useRef(0);
  const read = useCallback(async (offset: number, signal?: AbortSignal): Promise<Feed> => {
    const u = new URL(window.location.href); u.search = new URLSearchParams({ filter, ...(offset ? { offset: String(offset) } : {}) }).toString();
    const res = await fetch(loadUrl('studio-project-feed', u, { id: workId }), { credentials: 'same-origin', ...(signal ? { signal } : {}) });
    const env = decode<Envelope<Feed>>(await res.text());
    if (!('data' in env)) throw new Error('feed');
    return env.data;
  }, [workId, filter]);
  // 탭을 열 때마다(그리고 거르기를 바꿀 때마다) 처음부터 다시 읽는다 — 글을 고치고 돌아오면 바뀐 것이 보인다
  useEffect(() => {
    if (!active) return;
    const mine = ++stale.current; const ctl = new AbortController(); setStatus('loading');
    read(0, ctl.signal).then((feed) => { if (mine === stale.current) { setState({ feed, items: feed.items }); setStatus('idle'); } }).catch(() => { if (mine === stale.current && !ctl.signal.aborted) setStatus('error'); });
    return () => ctl.abort();
  }, [active, read]);
  const more = () => {
    if (!state || state.feed.nextOffset === null || status === 'more') return;
    const mine = ++stale.current; setStatus('more');
    read(state.feed.nextOffset).then((feed) => {
      if (mine !== stale.current) return;
      setState((s) => s && { feed, items: [...s.items, ...feed.items.filter((n) => !s.items.some((o) => o.key === n.key))] }); setStatus('idle');
    }).catch(() => { if (mine === stale.current) setStatus('error'); });
  };
  const retry = () => { const mine = ++stale.current; setStatus('loading'); read(0).then((feed) => { if (mine === stale.current) { setState({ feed, items: feed.items }); setStatus('idle'); } }).catch(() => { if (mine === stale.current) setStatus('error'); }); };
  return { state, status, more, retry };
}

const summary = (t: T, c: Feed['counts']) => t('Photos {photos} · Build Log {logs} · Posts {posts} · Drafts {drafts}', { photos: c.photos, logs: c.logs, posts: c.posts, drafts: c.drafts });

export function WorkFeed({ workId, active, filter, onFilter, onOpenPhoto, onAddPhotos }: {
  workId: string; active: boolean; filter: FeedFilter; onFilter: (f: FeedFilter) => void; onOpenPhoto: (mediaId: string) => void; onAddPhotos: () => void;
}) {
  const t = useT();
  const { state, status, more, retry } = useFeed(workId, filter, active);
  const write = `/studio/posts/new?project=${workId}`;
  const c = state?.feed.counts; const total = c ? c.photos + c.logs + c.posts : 0;
  const reachable = state?.feed.work.reachable ?? false;
  const first = !state && status !== 'error'; // 처음 읽는 중

  return (
    <section className="lf-panel lf-wf" aria-labelledby="wf-title" aria-busy={status === 'loading' || status === 'more' || undefined} data-testid="work-feed">
      <div className="lf-wf__head">
        <h2 id="wf-title" className="lf-h2">{t('Log & posts')}</h2>
        <p className="lf-caption">{t('Photos, build log entries and posts linked to this work, newest first. Open one to edit it.')}</p>
        {c && total > 0 && <p className="lf-wf__summary" data-testid="work-feed-summary">{summary(t, c)}</p>}
        {c && total > 0 && <p className="lf-wf__visit lf-caption" data-testid="work-feed-visitors">{t('On the work page: {shown} · Not shown: {kept} (drafts, Only me and hidden posts)', { shown: c.shown, kept: c.notShown })}</p>}
      </div>

      {total > 0 && (
        <div className="lf-wf__filters" role="group" aria-label={t('Filter the list')}>
          {FEED_FILTER_ORDER.map((f) => <button key={f} type="button" className="lf-wf__chip" aria-pressed={filter === f} onClick={() => onFilter(f)}>{t(FILTER_LABEL[f])}</button>)}
        </div>
      )}

      {first && <p className="lf-caption lf-wf__loading" role="status">{t('Loading…')}</p>}
      {status === 'error' && (
        <div className="lf-wf__empty" role="alert">
          <h3 className="lf-wf__emptytitle">{t('Couldn’t load this list.')}</h3>
          <Button variant="secondary" onClick={retry}>{t('Try again')}</Button>
        </div>
      )}

      {state && total === 0 && (
        <div className="lf-wf__empty" data-testid="work-feed-empty">
          <h3 className="lf-wf__emptytitle">{t('Nothing here yet')}</h3>
          <p className="lf-caption">{t('Add photos, or write a build log entry for this work. They show up here, newest first.')}</p>
          <div className="lf-wf__emptyactions">
            <LinkButton href={write} variant="primary">{t('Write a build log entry')}</LinkButton>
            <Button variant="secondary" onClick={onAddPhotos}>{t('Add photos')}</Button>
          </div>
        </div>
      )}

      {state && total > 0 && state.items.length === 0 && status !== 'loading' && (
        <div className="lf-wf__empty" data-testid="work-feed-nomatch">
          <h3 className="lf-wf__emptytitle">{t('Nothing matches this filter')}</h3>
          <Button variant="secondary" onClick={() => onFilter('all')}>{t('Show all')}</Button>
        </div>
      )}

      {state && state.items.length > 0 && (
        <ul className="lf-wf__rows" aria-label={t('Photos, build log entries and posts')} data-loading={status === 'loading' || undefined}>
          {state.items.map((i) => <Row key={i.key} i={i} workId={workId} reachable={reachable} onOpenPhoto={onOpenPhoto} />)}
        </ul>
      )}

      {state && state.feed.nextOffset !== null && (
        <div className="lf-wf__more">
          <span className="lf-caption" role="status">{t('{n}/{total}', { n: state.items.length, total: state.feed.total })}</span>
          <Button variant="secondary" loading={status === 'more'} onClick={more}>{t('Show more')}</Button>
        </div>
      )}
    </section>
  );
}

function Row({ i, workId, reachable, onOpenPhoto }: { i: FeedItem; workId: string; reachable: boolean; onOpenPhoto: (id: string) => void }) {
  const t = useT();
  const [color, label] = chipOf(i);
  const title = i.kind === 'photo' ? (i.cover ? t('Cover photo') : t('Photo {n}', { n: i.position ?? 0 })) : i.title || <i className="lf-muted">{t('No text')}</i>;
  const body = (
    <>
      <span className="lf-wf__thumb">{i.thumb ? <img src={i.thumb} alt="" loading="lazy" /> : <ImageIcon size={16} aria-hidden />}</span>
      <span className="lf-wf__name">
        <b className="lf-clamp1">{title}</b>
        <span className="lf-wf__sub"><Tag color="neutral" dot={false}>{t(KIND_LABEL[i.kind])}</Tag><span className="lf-caption">{agoText(t, i.at)}</span></span>
      </span>
      <span className="lf-wf__meta">
        <Tag color={color} dot>{t(label)}</Tag>
        {i.waiting && <span className="lf-caption lf-wf__waiting">{t(reachable ? 'Shows on the work page after you publish changes' : 'Shows on the work page after you publish this work')}</span>}
      </span>
      <ChevronRight size={16} aria-hidden className="lf-wf__go" />
    </>
  );
  return (
    <li data-kind={i.kind} data-state={i.hidden ? 'hidden' : i.visibility ?? (i.waiting ? 'waiting' : 'live')}>
      {i.kind === 'photo'
        // 사진: 같은 화면의 사진 탭에서 그 사진을 고른 채로 (주소를 새 창에서 열어도 ?item=이 같은 일을 한다)
        ? <Link href={`/studio/projects/${workId}?tab=showcase&section=photos&item=${i.id}`} className="lf-wf__row" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); onOpenPhoto(i.id); }}>{body}</Link>
        : <Link href={i.href!} className="lf-wf__row">{body}</Link>}
    </li>
  );
}
