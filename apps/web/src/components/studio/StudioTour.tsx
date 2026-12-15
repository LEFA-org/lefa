import { CircleCheck, Compass } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dismissHint } from '@/actions/settings';
import { SpotlightTour, type TourStep } from '@/components/SpotlightTour';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { PORTFOLIO_HREF } from '@/lib/portfolio';
import { Button, Dialog } from '@/ui';

/**
 * Studio 둘러보기 (D7): 사이드바 메뉴를 차례로 비추며 그 메뉴가 여는 화면을 소개한다.
 * 환영 창 → 메뉴 하나당 한 단계(그 화면으로 옮겨 가며) → 마무리 창. 건너뛰어도 끝까지 가도 "봤다"(studio_tour)를 남겨 저절로는 다시 안 열린다
 * 휴대폰에서는 사이드바가 서랍이라 단계마다 연다 (onStep)
 */
export function StudioTour({ open, onClose, mediaLab, onStep }: { open: boolean; onClose: () => void; mediaLab: boolean; onStep: () => void }) {
  const t = useT(); const router = useRouter();
  const [phase, setPhase] = useState<'welcome' | 'steps' | 'finish'>('welcome');
  useEffect(() => { if (open) setPhase('welcome'); }, [open]);
  const close = () => { void dismissHint('studio_tour'); onClose(); };

  const nav = (href: string) => `.lf-studio__nav a[href="${href}"]`;
  const items: { target: string; href?: string; title: string; body: string }[] = [
    { target: '.lf-studio__create', title: t('Create'), body: t('Start here: a new work, import creations you already made, or a new post.') },
    { target: nav('/studio'), href: '/studio', title: t('Dashboard'), body: t('Your next step and how your works are doing. New here? The Getting started card walks you through your first work.') },
    { target: nav('/studio/projects'), href: '/studio/projects', title: t('Works'), body: t('Each work keeps one build together: photos, the 3D model and its versions, parts, instructions and feedback. Drafts stay private until you publish.') },
    ...(mediaLab ? [{ target: nav('/studio/media'), href: '/studio/media', title: t.ctx('Media Lab', 'studio menu'), body: t('Make a video or a still of your 3D model right in the browser: pick a template, fine-tune it, export.') }] : []),
    { target: nav(PORTFOLIO_HREF), href: PORTFOLIO_HREF, title: t('Portfolio'), body: t('Your public page: your best works and links in one place for visitors.') },
    { target: nav('/studio/stats'), href: '/studio/stats', title: t('Analytics'), body: t('How people found your works and what they did there: visits, sources and link clicks. Only you can see these numbers.') },
    { target: nav('/studio/posts'), href: '/studio/posts', title: t('Posts'), body: t('Share updates: a work in progress, a finished shot or a question. They show up in the feed.') },
    { target: nav('/studio/feedback'), href: '/studio/feedback', title: t('Feedback'), body: t('Every comment and pin people leave on your works and posts, in one inbox. The number shows what still needs a reply.') },
    { target: nav('/studio/instruction-reports'), href: '/studio/instruction-reports', title: t('Instruction reports'), body: t('Problems people found in your instructions — which version, and where.') },
  ];
  const steps: TourStep[] = items.map((s) => ({ target: s.target, title: s.title, body: s.body, side: 'right', before: () => { onStep(); if (s.href) router.push(s.href); } }));
  const total = steps.length + 2;

  return (
    <>
      <Dialog open={open && phase === 'welcome'} onOpenChange={(o) => { if (!o) close(); }} size="md" title={t('Welcome to Studio')} description={t('{total} steps · about a minute', { total })}
        footer={<><Button variant="ghost" onClick={close}>{t('Skip tour')}</Button><Button variant="primary" onClick={() => setPhase('steps')}>{t('Start tour')}</Button></>}>
        <div className="lf-stack lf-tour" style={{ gap: 12 }}>
          <span className="lf-tour__icon" aria-hidden><Compass size={28} /></span>
          <h3 className="lf-h2" style={{ fontSize: 18 }}>{t('A quick walk through the menu')}</h3>
          <p>{t('We’ll open each part of Studio and show what’s inside, one menu item at a time. You can leave any time and replay it from the sidebar.')}</p>
        </div>
      </Dialog>
      <SpotlightTour open={open && phase === 'steps'} steps={steps} label={t('Studio tour')} count={{ offset: 1, total }} lastLabel={t('Next')} onClose={(finished) => (finished ? setPhase('finish') : close())} />
      <Dialog open={open && phase === 'finish'} onOpenChange={(o) => { if (!o) close(); }} size="md" title={t('That’s the whole menu')} description={t('{n} of {total}', { n: total, total })}
        footer={<Button variant="primary" onClick={close}>{t('Done')}</Button>}>
        <div className="lf-stack lf-tour" style={{ gap: 12 }}>
          <span className="lf-tour__icon" aria-hidden><CircleCheck size={28} /></span>
          <h3 className="lf-h2" style={{ fontSize: 18 }}>{t('You’re all set')}</h3>
          <p>{t('Replay this tour any time with Replay tutorial at the bottom of the sidebar. Inside a work, the ? button tours the editor.')}</p>
        </div>
      </Dialog>
    </>
  );
}
