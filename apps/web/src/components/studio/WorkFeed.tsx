import { Camera, ChevronRight, FileText, Hammer } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { agoText } from '@/components/studio/Bits';
import { loadUrl } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { Alert, Button, SegmentedControl, Tag, Timeline, TimelineItem } from '@/ui';
import { decode, type Envelope } from '@api/wire';
import type { FeedFilter, FeedItem, WorkFeed as Feed, WorkState } from '@api/lib/studio-feed';
import '@/styles/studio-feed.css';

// 작품 편집기의 "Log & posts"(기록·게시물) 탭 (work-feed): 이 작품의 사진 · 제작 기록 · 게시물을 한 목록에 최신순으로. 읽기 전용 — 줄을 열면 기존 편집 화면으로 간다 (글) / 사진 탭의 그 사진으로 (사진).
// 목록은 서버(로더 studio-project-feed)가 만들고, 이 탭을 열 때 읽는다 (더 보기 = 이어 읽기). 상태 칩은 서버가 준 값을 그대로 옮긴다.
export const FEED_FILTER_ORDER: readonly FeedFilter[] = ['all', 'photo', 'log', 'post', 'draft'];
const FILTER_LABEL: Record<FeedFilter, string> = { all: 'All', photo: 'Photos', log: 'Build Log', post: 'Posts', draft: 'Drafts' };
const KIND_LABEL = { photo: 'Photo', file: 'File', log: 'Build Log', post: 'Post' } as const;
const VIS: Record<string, ['success' | 'neutral' | 'info', string]> = { public: ['success', 'Published'], followers: ['info', 'Followers'], private: ['info', 'Only me'], draft: ['neutral', 'Draft'] };

/**
 * 줄의 상태 칩. 초록 'Published'는 지금 방문자에게 실제로 보이는 것만 (공개 글이어도 작품이 아직 열려 있지 않으면 'Not published yet', 사진도 공개본에 없으면 같은 말).
 * 팔로워에게만 보이는 글은 초록이 아니다. 운영팀이 숨긴 글이 가장 먼저.
 */
export function chipOf(i: FeedItem): ['success' | 'neutral' | 'info' | 'warning', string] {
  if (i.kind === 'photo') return i.waiting ? ['neutral', 'Not published yet'] : ['success', 'Published'];
  if (i.hidden) return ['warning', 'Hidden'];
  if (i.visibility === 'public' && i.waiting) return ['neutral', 'Not published yet'];
  return VIS[i.visibility ?? 'draft'] ?? ['neutral', 'Draft'];
}

type State = { feed: Feed; items: FeedItem[] } | null;

function useFeed(workId: string, filter: FeedFilter, active: boolean) {
  const [state, setState] = useState<State>(null); const [status, setStatus] = useState<'idle' | 'loading' | 'more' | 'error'>('idle');
  const stale = useRef(0); const focusAt = useRef<number | null>(null); // 더 보기 뒤 포커스를 옮길 첫 새 줄의 자리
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
    if (!state || state.feed.nextOffset === null || status === 'more' || status === 'loading') return; // 거르기를 바꿔 읽는 중에는 이어 읽지 않는다
    const mine = ++stale.current; setStatus('more'); focusAt.current = state.items.length;
    read(state.feed.nextOffset).then((feed) => {
      if (mine !== stale.current) return;
      setState((s) => s && { feed, items: [...s.items, ...feed.items.filter((n) => !s.items.some((o) => o.key === n.key))] }); setStatus('idle');
    }).catch(() => { if (mine === stale.current) setStatus('error'); });
  };
  const retry = () => { const mine = ++stale.current; setStatus('loading'); read(0).then((feed) => { if (mine === stale.current) { setState({ feed, items: feed.items }); setStatus('idle'); } }).catch(() => { if (mine === stale.current) setStatus('error'); }); };
  return { state, status, more, retry, focusAt };
}

/** 방문자에게 어떻게 보이는지 (겹치지 않는 넷, 0인 것은 뺀다): 지금 보임 · 공개하면 보임 · 팔로워에게만 · 안 보임 */
const visitors = (t: T, c: Feed['counts'], state: WorkState) => [
  c.shown ? t('Visitors see {n}', { n: c.shown }) : '',
  c.waiting ? t(state === 'live' ? '{n} after you publish changes' : state === 'private' ? '{n} once this work is public or link-only' : '{n} after you publish this work', { n: c.waiting }) : '',
  c.followersOnly ? t('{n} for followers only', { n: c.followersOnly }) : '',
  c.notShown ? t('{n} not shown (drafts, Only me, hidden)', { n: c.notShown }) : '',
].filter(Boolean).join(' · ');

const countOf = (c: Feed['counts'], f: FeedFilter) => (f === 'all' ? c.photos + c.logs + c.posts : f === 'photo' ? c.photos : f === 'log' ? c.logs : f === 'post' ? c.posts : c.drafts);

export function WorkFeed({ workId, active, filter, onFilter, onOpenPhoto, onAddPhotos }: {
  workId: string; active: boolean; filter: FeedFilter; onFilter: (f: FeedFilter) => void; onOpenPhoto: (mediaId: string) => void; onAddPhotos: () => void;
}) {
  const t = useT();
  const { state, status, more, retry, focusAt } = useFeed(workId, filter, active);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { focusAt.current = null; }, [filter, focusAt]); // 거르기를 바꾸면 이어 읽기 뒤의 포커스 이동 예약을 비운다
  // 더 보기를 누르면 버튼이 잠겼다가 (마지막 쪽이면) 사라진다 — 포커스를 첫 새 줄로 옮겨 잃지 않게 한다
  useEffect(() => {
    if (focusAt.current === null || !state || status !== 'idle' || state.items.length <= focusAt.current) return;
    const key = state.items[focusAt.current]?.key; // 첫 새 줄 (사진은 묶음 안의 그 사진)
    list.current?.querySelector<HTMLElement>(`a[data-feed-key="${key}"]`)?.focus(); focusAt.current = null;
  }, [state, status, focusAt]);
  const write = `/studio/posts/new?project=${workId}`;
  const c = state?.feed.counts; const total = c ? c.photos + c.logs + c.posts : 0;
  const work = state?.feed.work.state ?? 'unpublished';
  const first = !state && status !== 'error'; // 처음 읽는 중

  return (
    <section className="lf-panel lf-wf" aria-labelledby="wf-title" aria-busy={status === 'loading' || status === 'more' || undefined} data-testid="work-feed">
      <div className="lf-wf__head">
        <div className="lf-wf__titles">
          <h2 id="wf-title" className="lf-h2">{t('Log & posts')}</h2>
          <p className="lf-caption">{t('Photos, build log entries and posts linked to this work, newest first. Open one to edit it.')}</p>
        </div>
        {total > 0 && (
          <div className="lf-wf__actions">
            <LinkButton href={write} variant="primary" size="sm" data-tutorial="write-log">{t('Write a build log entry')}</LinkButton>
            <Button variant="secondary" size="sm" onClick={onAddPhotos}>{t('Add photos')}</Button>
          </div>
        )}
      </div>

      {c && total > 0 && (
        <Alert tone="info" title={visitors(t, c, work)} data-testid="work-feed-visitors" className="lf-wf__visit" />
      )}

      {c && total > 0 && (
        <SegmentedControl
          aria-label={t('Filter the list')} className="lf-wf__filters" value={filter} onValueChange={(f) => onFilter(f as FeedFilter)}
          options={FEED_FILTER_ORDER.map((f) => ({ value: f, label: <>{t(FILTER_LABEL[f])}{' '}<span className="lf-wf__count">{countOf(c, f)}</span></> }))}
        />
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
            <LinkButton href={write} variant="primary" data-tutorial="write-log">{t('Write a build log entry')}</LinkButton>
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
        <div ref={list} className="lf-wf__rows" data-loading={status === 'loading' || undefined}>
          <Timeline aria-label={t('Photos, build log entries and posts')}>
            {groupFeed(state.items).map((g) => g.length > 1 || g[0]!.kind === 'photo'
              ? <PhotoGroup key={g[0]!.key} items={g} workId={workId} onOpenPhoto={onOpenPhoto} />
              : <Row key={g[0]!.key} i={g[0]!} />)}
          </Timeline>
        </div>
      )}

      {state && state.items.length > 0 && (
        <div className="lf-wf__more">
          {/* 마지막 쪽에서도 남는 안내 (버튼은 사라져도 '55/55'가 읽힌다) */}
          <span className="lf-caption" role="status" data-testid="work-feed-count">{t('{n}/{total}', { n: state.items.length, total: state.feed.total })}</span>
          {state.feed.nextOffset !== null && <Button variant="secondary" loading={status === 'more'} disabled={status === 'loading'} onClick={more}>{t('Show more')}</Button>}
        </div>
      )}
    </section>
  );
}

const KIND_ICON = { log: <Hammer />, post: <FileText /> } as const;

/** 같은 날 올린 사진은 한 묶음으로 (글은 따로). 목록은 이미 최신순이라 이웃한 것만 본다 */
function groupFeed(items: FeedItem[]): FeedItem[][] {
  const out: FeedItem[][] = [];
  for (const i of items) {
    const last = out[out.length - 1];
    if (i.kind === 'photo' && last && last[0]!.kind === 'photo' && new Date(last[0]!.at).toDateString() === new Date(i.at).toDateString()) last.push(i);
    else out.push([i]);
  }
  return out;
}

const photoName = (t: T, i: FeedItem) => (i.file ? t('File {n}', { n: i.position ?? 0 }) : i.cover ? t('Cover photo') : t('Photo {n}', { n: i.position ?? 0 }));

function PhotoGroup({ items, workId, onOpenPhoto }: { items: FeedItem[]; workId: string; onOpenPhoto: (id: string) => void }) {
  const t = useT();
  const waiting = items.filter((i) => i.waiting).length;
  return (
    <TimelineItem
      icon={<Camera />} tone={waiting === items.length ? 'neutral' : 'success'} dateTime={items[0]!.at} time={agoText(t, items[0]!.at)}
      title={<><b>{t(items.length > 1 ? 'Photos' : 'Photo')}</b>{items.length > 1 && <> <span className="lf-wf__count">{items.length}</span></>}</>}
      data-kind="photo" data-state={waiting === items.length ? 'waiting' : 'live'}
    >
      <ul className="lf-wf__thumbs">
        {items.map((i) => (
          <li key={i.key} data-state={i.waiting ? 'waiting' : 'live'}>
            {/* 사진: 같은 화면의 사진 탭에서 그 사진을 고른 채로 (주소를 새 창에서 열어도 ?item=이 같은 일을 한다) */}
            <Link href={`/studio/projects/${workId}?tab=showcase&section=photos&item=${i.id}`} className="lf-wf__thumb" data-feed-key={i.key} aria-label={photoName(t, i)}
              onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); onOpenPhoto(i.id); }}>
              {i.thumb ? <img src={i.thumb} alt="" loading="lazy" /> : <Camera size={18} aria-hidden />}
              <span className="lf-wf__thumbname">{photoName(t, i)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {waiting > 0 && <Tag color="neutral" dot>{waiting === items.length ? t('Not published yet') : t('{n} not published yet', { n: waiting })}</Tag>}
    </TimelineItem>
  );
}

function Row({ i }: { i: FeedItem }) {
  const t = useT();
  const [color, label] = chipOf(i);
  const kind = i.kind === 'post' ? 'post' : 'log';
  const tone = i.hidden ? 'danger' : i.waiting || i.visibility === 'draft' ? 'neutral' : i.visibility === 'followers' ? 'brand' : 'success';
  return (
    <TimelineItem
      icon={KIND_ICON[kind]} tone={tone} title={<b>{t(KIND_LABEL[kind])}</b>} time={agoText(t, i.at)} dateTime={i.at}
      data-kind={i.kind} data-state={i.hidden ? 'hidden' : i.waiting && i.visibility !== 'followers' ? 'waiting' : i.visibility ?? 'live'}
    >
      <Link href={i.href!} className="lf-wf__row" data-feed-key={i.key}>
        <span className="lf-wf__name"><b className="lf-clamp2">{i.title || <i className="lf-muted">{t('No text')}</i>}</b></span>
        <Tag color={color} dot>{t(label)}</Tag>
        <ChevronRight size={16} aria-hidden className="lf-wf__go" />
      </Link>
    </TimelineItem>
  );
}
