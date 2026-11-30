import { Blocks, Camera, Globe, Images } from 'lucide-react';
import type { FeedPostData } from '@api/lib/view';

// 다른 곳에서 가져온 글: 원래 올린 곳과 날짜 (06-18). Lefa에 올린 날짜 · 좋아요 · 댓글과 따로 보인다
const NAME: Record<NonNullable<FeedPostData['origin']>['provider'], [string, typeof Camera]> = { instagram: ['Instagram', Camera], flickr: ['Flickr', Images], rebrickable: ['Rebrickable', Blocks], url: ['the web', Globe] };
const longDay = (iso: string) => new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function OriginLine({ origin }: { origin: FeedPostData['origin'] }) {
  if (!origin) return null;
  const [name, Icon] = NAME[origin.provider];
  const text = [`Originally posted on ${name}`, origin.postedAt && longDay(origin.postedAt), origin.account && `@${origin.account}`].filter(Boolean).join(' · ');
  return (
    <span className="lf-row lf-caption lf-origin" style={{ gap: 6 }}>
      <Icon size={14} aria-hidden />
      {origin.url ? <a href={origin.url} target="_blank" rel="noopener noreferrer nofollow">{text}</a> : text}
    </span>
  );
}
