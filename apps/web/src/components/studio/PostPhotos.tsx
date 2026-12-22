import { useEffect, useState } from 'react';
import Link from '@/components/Link';
import { agoText } from '@/components/studio/Bits';
import { loadUrl } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import { decode, type Envelope } from '@api/wire';
import type { PostPhoto, PostPhotos as Data } from '@api/lib/studio-post-photos';
import '@/styles/studio-feed.css';

// 사진 탭의 '표지와 갤러리' 목록 안, 줄 아래: 이 작품의 제작 기록 · 게시물에 붙은 사진 (읽기 전용 — 갤러리 순서에 들지 않는다). 누르면 그 글의 편집 화면으로. 없으면 아무것도 그리지 않는다.
// 초안 · 팔로워 · 숨김 글의 사진은 그 상태를 알려서, 방문자에게 보이는 사진으로 오해하지 않게 한다.
const stateOf = (p: PostPhoto): ['neutral' | 'info' | 'warning', string] | null =>
  p.hidden ? ['warning', 'Hidden'] : p.visibility === 'draft' ? ['neutral', 'Draft'] : p.visibility === 'followers' ? ['info', 'Followers'] : p.visibility === 'private' ? ['info', 'Only me'] : null;

export function PostPhotos({ workId, active }: { workId: string; active: boolean }) {
  const t = useT();
  const [data, setData] = useState<Data | null>(null);
  // 사진 탭을 열 때마다 다시 읽는다 — 글을 고치고 돌아오면 바뀐 것이 보인다
  useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    fetch(loadUrl('studio-project-post-photos', new URL(window.location.href), { id: workId }), { credentials: 'same-origin', signal: ctl.signal })
      .then(async (res) => { const env = decode<Envelope<Data>>(await res.text()); if ('data' in env) setData(env.data); })
      .catch(() => {});
    return () => ctl.abort();
  }, [active, workId]);
  if (!data || data.total === 0) return null;
  const rest = data.total - data.items.length;
  return (
    <div className="lf-wf lf-wf--photos" role="group" aria-labelledby="wpp-title" data-testid="post-photos">
      <div className="lf-wf__titles">
        <h3 id="wpp-title" className="lf-h3">{t('Photos in build log and posts')} <span className="lf-wf__count">{data.total}</span></h3>
        <p className="lf-caption">{t('Photos you attached to this work’s build log entries and posts. Open one to edit that post.')}</p>
      </div>
      <ul className="lf-wf__thumbs">
        {data.items.map((p) => {
          const s = stateOf(p);
          return (
            <li key={p.key} data-state={p.visibility === 'draft' || p.hidden ? 'waiting' : 'live'}>
              <Link href={`/studio/posts/${p.postId}`} className="lf-wf__thumb lf-wf__thumb--post" aria-label={`${t(p.kind === 'log' ? 'Build Log' : 'Post')} · ${agoText(t, p.at)}${p.title ? ` · ${p.title}` : ''}`}>
                <img src={p.url} alt="" loading="lazy" />
                <span className="lf-wf__thumbname">{t(p.kind === 'log' ? 'Build Log' : 'Post')} · {agoText(t, p.at)}</span>
              </Link>
              {s && <Tag color={s[0]} dot>{t(s[1])}</Tag>}
            </li>
          );
        })}
      </ul>
      {rest > 0 && <p className="lf-caption">{t('{n} more photos in your posts', { n: rest })}</p>}
    </div>
  );
}
