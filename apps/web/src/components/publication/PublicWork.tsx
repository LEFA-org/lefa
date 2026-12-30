// P02 승인본 작품 화면: 승인한 것만 (사진 · 영상 · 스토리 · 3D). 3D는 눌러야 불러오고, 뷰어를 승인하지 않았으면 모델을 요청하지 않는다
import { ArrowLeft, ArrowRight, Box, ChevronRight, Share2 } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Alert, Button, Tag, useToast } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { shareLink } from '@/components/ShareButton';
import { StoryView } from '@/components/story/StoryView';
import { WaitlistButton } from '@/components/waitlist/WaitlistButton';
import { useT } from '@/lib/i18n';
import { usePathname } from '@/lib/navigation';
import { Avatar } from '@/ui';
import type { PublicationView } from '@api/lib/publication';
import { PublicFooter, PublicHeader, useGated } from './PublicShell';
import { PublicViewer } from './PublicViewer';

const METHOD = { physical: 'Physical build', digital: 'Digital build', hybrid: 'Mixed build' } as const;

export function PublicWork({ publication: v, ownerPreview }: { publication: PublicationView; ownerPreview?: boolean }) {
  const t = useT(); const gated = useGated(); const { toast } = useToast(); const path = usePathname(); const id = useParams().id!;
  const viewer = v.viewer; const video = v.video;
  const [at, setAt] = useState(0);
  const [three, setThree] = useState(!v.images.length && !!viewer); // 사진이 없으면 3D가 대표다
  const image = v.images[at] ?? v.images[0] ?? null;
  const poster = image?.url ?? video?.poster ?? null;
  const videoHero = !v.images.length && !viewer && !!video;
  const player = video && <video className="lf-pubwork__video" src={video.url} poster={video.poster ?? undefined} controls playsInline preload="metadata" aria-label={t('Video of this work')} />;
  const make = gated
    ? <WaitlistButton entry="work" fullWidth size="lg" trailingIcon={<ArrowRight size={16} />}>{t('Make yours too')}</WaitlistButton>
    : <LinkButton href="/studio/projects/new" variant="primary" size="lg" full trailing={<ArrowRight size={16} />}>{t('Make yours too')}</LinkButton>;
  return (
    <div className="lf-pubpage">
      {gated && <PublicHeader entry="work" />}
      <main className="lf-pubwork">
        {ownerPreview && (
          <Alert tone="info" className="lf-pubwork__preview" title={t('This is how visitors will see it.')}
            actions={<LinkButton href={`/studio/projects/${id}/public`} variant="secondary" size="sm" icon={<ArrowLeft size={14} />}>{t('Back to the visibility settings')}</LinkButton>}>
            {t('Only you can open this preview. Visitors see it after an operator approves it.')}
          </Alert>
        )}
        {v.author && (
          <nav className="lf-pubwork__crumbs" aria-label={t('Breadcrumb')}>
            {v.author.href ? <Link href={v.author.href}>{v.author.name}</Link> : <span>{v.author.name}</span>}
            <ChevronRight size={14} aria-hidden /><span aria-current="page">{v.title}</span>
          </nav>
        )}
        <div className="lf-pubwork__grid">
          <div className="lf-pubwork__stage">
            {(image || viewer || videoHero) && (
              <div className="lf-pubwork__hero" data-3d={three || undefined}>
                {three && viewer ? <PublicViewer base={viewer.base} camera={viewer.camera} showcase={viewer.showcase} poster={poster} onExit={v.images.length ? () => setThree(false) : undefined} />
                  : videoHero ? player
                  : <>
                    {image && <img src={image.url} alt={v.title} />}
                    {viewer && <Button className="lf-pubwork__spin" variant="secondary" leadingIcon={<Box size={16} />} onClick={() => setThree(true)}>{t('See it in 3D')}</Button>}
                    {v.images.length > 1 && <span className="lf-pubwork__count">{at + 1} / {v.images.length}</span>}
                  </>}
              </div>
            )}
            {image?.credit && !three && <p className="lf-caption lf-pubwork__credit">{image.credit}</p>}
            {v.images.length > 1 && (
              <ul className="lf-pubwork__thumbs">
                {v.images.map((m, i) => (
                  <li key={m.url}><button type="button" aria-label={t('Photo {n}', { n: i + 1 })} aria-current={!three && i === at || undefined} onClick={() => { setAt(i); setThree(false); }}><img src={m.url} alt="" loading="lazy" /></button></li>
                ))}
              </ul>
            )}
          </div>
          <aside className="lf-pubwork__info">
            {(v.method || viewer) && (
              <div className="lf-pubwork__tags">
                {v.method && <Tag color="neutral" dot={false}>{t(METHOD[v.method])}</Tag>}
                {viewer && <Tag color="neutral" dot={false}>3D</Tag>}
              </div>
            )}
            <h1>{v.title}</h1>
            {v.author && (
              <div className="lf-pubwork__author">
                <Avatar name={v.author.name} size="md" />
                <span className="lf-pubwork__who"><b>{v.author.name}</b>{v.author.href && <span className="lf-caption">{v.author.href.slice(1)}</span>}</span>
                {v.author.href && <LinkButton href={v.author.href}>{t('See the gallery')}</LinkButton>}
              </div>
            )}
            {v.description && <p className="lf-pubwork__desc">{v.description}</p>}
            {!ownerPreview && <Button variant="secondary" fullWidth size="lg" leadingIcon={<Share2 size={16} />} onClick={() => shareLink(path, toast, t('Link copied'), { kind: 'project', id })}>{t('Share')}</Button>}
            <section className="lf-pubwork__cta">
              <h2>{t('Want to show your work like this?')}</h2>
              <p>{t(gated ? 'We’re in a closed beta now. We’ll let you know when the Open Beta opens.' : 'You can make yours on Lefa right now.')}</p>
              {make}
            </section>
          </aside>
          <div className="lf-pubwork__body">
            {video && !videoHero && (
              <section aria-labelledby="pub-video">
                <h2 id="pub-video">{t('Video')}</h2>
                {player}
                {video.credit && <p className="lf-caption">{video.credit}</p>}
              </section>
            )}
            {v.story && (
              <section aria-labelledby="pub-story">
                <h2 id="pub-story">{t('Story')}</h2>
                <div className="lf-story"><StoryView blocks={v.story.blocks} files={v.story.files} projectId={id} preview /></div>
              </section>
            )}
          </div>
        </div>
      </main>
      {gated && <PublicFooter />}
      <div className="lf-pubwork__mobilecta">{make}</div>
    </div>
  );
}
