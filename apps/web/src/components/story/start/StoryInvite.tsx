// 스토리 시작 흐름의 두 입구: 처음 게시한 직후의 화면(시안 9-1)과 작품 화면의 '나에게만' 카드(시안 9-2)
import { Check, Link2, Lock, Pencil } from 'lucide-react';
import { IconButton, useToast } from 'ultima-ds';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import '@/styles/story-start.css';

export const storyStartHref = (workId: string) => `/studio/projects/${workId}/story/start`;
export const QUESTIONS = ['Why did you make it?', 'Where should people look?', 'How did you make it?'] as const;

export function StoryInvite({ workId, title, cover, linkOnly, waiting }: { workId: string; title: string; cover: string | null; linkOnly: boolean; waiting: boolean }) {
  const t = useT(); const { toast } = useToast();
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${location.origin}/projects/${workId}`); toast({ title: t('Link copied'), tone: 'success' }); }
    catch { toast({ title: t('Couldn’t copy the link'), tone: 'danger' }); }
  };
  return (
    <div className="lf-invite">
      <div className="lf-invite__done" role="status">
        <span className="lf-invite__check" aria-hidden><Check size={20} /></span>
        <h1>{t('Your work is published')}</h1>
      </div>
      {waiting && <p className="lf-caption">{t('It changes when the new version finishes converting. Check it on the versions screen.')}</p>}
      <div className="lf-invite__work">
        {cover ? <img src={cover} alt="" /> : <span />}
        <span className="lf-grow"><b>{title}</b><span className="lf-caption">{linkOnly ? t.ctx('Link only', 'publish page') : t('Public')}</span></span>
        <IconButton variant="ghost" icon={<Link2 size={18} />} aria-label={t('Copy link')} onClick={() => void copy()} />
      </div>
      <section className="lf-invite__card" aria-labelledby="story-invite">
        <h2 id="story-invite">{t('Now tell its story')}</h2>
        <p className="lf-muted">{t('Answer 3 questions and a story appears on the work page.')}</p>
        <ol>{QUESTIONS.map((q, i) => <li key={q}><span aria-hidden>{i + 1}</span>{t(q)}</li>)}</ol>
        <LinkButton href={storyStartHref(workId)} variant="primary" size="lg" full icon={<Pencil size={16} />}>{t('Write the story')}</LinkButton>
        <p className="lf-caption">{t('One answer is enough. Only you can see it until you publish.')}</p>
      </section>
      <LinkButton href={`/projects/${workId}`} variant="secondary" size="lg" full>{t('View the work')}</LinkButton>
    </div>
  );
}

export function StoryStartCard({ projectId }: { projectId: string }) {
  const t = useT();
  return (
    <section className="lf-startcard" aria-labelledby="story-start-card" data-testid="story-start-card">
      <span className="lf-caption lf-startcard__lock"><Lock size={14} aria-hidden />{t('Only you can see this')}</span>
      <h2 id="story-start-card">{t('No story yet')}</h2>
      <p className="lf-caption">{t('Tell people why you made it and where to look. It takes 3 questions.')}</p>
      <LinkButton href={storyStartHref(projectId)} variant="primary" full icon={<Pencil size={16} />}>{t('Write the story')}</LinkButton>
    </section>
  );
}
