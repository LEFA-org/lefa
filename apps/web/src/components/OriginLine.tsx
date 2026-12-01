import { Blocks, Camera, Globe, Images } from 'lucide-react';
import type { FeedPostData } from '@api/lib/view';
import { useT } from '@/lib/i18n';

// 다른 곳에서 가져온 글: 원래 올린 곳과 날짜 (06-18). Lefa에 올린 날짜 · 좋아요 · 댓글과 따로 보인다
const NAME: Record<NonNullable<FeedPostData['origin']>['provider'], [string, typeof Camera]> = { instagram: ['Instagram', Camera], flickr: ['Flickr', Images], rebrickable: ['Rebrickable', Blocks], url: ['the web', Globe] };

export function OriginLine({ origin }: { origin: FeedPostData['origin'] }) {
  const t = useT();
  if (!origin) return null;
  const [name, Icon] = NAME[origin.provider];
  const longDay = (iso: string) => t.date(iso, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const text = [t('Originally posted on {name}', { name: origin.provider === 'url' ? t(name) : name }), origin.postedAt && longDay(origin.postedAt), origin.account && `@${origin.account}`].filter(Boolean).join(' · ');
  return (
    <span className="lf-row lf-caption lf-origin" style={{ gap: 6 }}>
      <Icon size={14} aria-hidden />
      {origin.url ? <a href={origin.url} target="_blank" rel="noopener noreferrer nofollow">{text}</a> : text}
    </span>
  );
}
