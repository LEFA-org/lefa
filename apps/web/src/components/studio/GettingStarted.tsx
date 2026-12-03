import { ArrowRight, Box, Circle, CircleCheck, CircleHelp, FileText, FolderPlus, Import, Rocket, Sparkles, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { createSampleProject } from '@/actions/studio';
import { dismissHint } from '@/actions/settings';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Button, IconButton, Progress } from '@/ui';
import type { GettingStarted as Gs, GsStep } from '@api/lib/getting-started';

/** Studio를 처음 여는 사람에게 — 첫 방문엔 세 줄 소개, 그 아래 다섯 단계(진행은 실제 데이터로 자동). 접어도 사이드바 "시작하기"에서 다시 연다 */
export function GettingStarted({ gs, onTour }: { gs: Gs; onTour: () => void }) {
  const t = useT(); const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const project = gs.projectId ? `/studio/projects/${gs.projectId}` : '/studio/projects/new';
  const STEP: Record<GsStep, { title: string; why: string; href: string; cta: string; icon: ReactNode }> = {
    project: { title: t('Make your first project'), why: t('A project is the home of one build — its photos, 3D model and feedback.'), href: '/studio/projects/new', cta: t('New project'), icon: <FolderPlus size={16} /> },
    photos: { title: t('Add photos'), why: t('The first photo becomes the cover people see in the gallery.'), href: project, cta: t('Add photos'), icon: <Sparkles size={16} /> },
    model: { title: t('Upload the 3D model'), why: t('Optional. People can look around in 3D and comment on single parts. Export it from Studio, LDraw or Litor.'), href: project, cta: t('Upload model'), icon: <Box size={16} /> },
    story: { title: t('Write a post'), why: t('Tell how it came together. A post shows up in the feed and on the project.'), href: '/studio/posts/new', cta: t('New post'), icon: <FileText size={16} /> },
    publish: { title: t('Preview and publish'), why: t('Drafts are private. Publish when you’re happy — you can unpublish any time.'), href: project, cta: t('Open project'), icon: <Rocket size={16} /> },
  };
  const now = gs.steps.find((s) => !s.done)?.key;
  const run = async (key: string, fn: () => Promise<unknown>) => { setBusy(key); try { await fn(); } finally { setBusy(null); } router.refresh(); };
  return (
    <section className="lf-panel lf-stack lf-gs" aria-label={t('Getting started')} style={{ gap: 16 }}>
      <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <div className="lf-stack" style={{ gap: 2 }}>
          <h2 className="lf-h2">{t('Getting started')}</h2>
          <span className="lf-caption">{t('Five small steps from an empty Studio to your first published build.')}</span>
        </div>
        <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Hide getting started')} title={t('Hide — you can open it again from the sidebar')} onClick={() => void run('hide', () => dismissHint('gs_hide'))} />
      </div>

      {!gs.tourSeen && (
        <div className="lf-gs__intro" role="region" aria-label={t('What is Studio?')}>
          <b>{t('What is Studio?')}</b>
          <ul>
            <li><b>{t('Project')}</b> {t('is the home of one build: photos, 3D model, parts, instructions and the feedback on it.')}</li>
            <li><b>{t.ctx('Post', 'noun')}</b> {t('is an update or a note — a work in progress, a finished shot, or a question.')}</li>
            <li><b>{t('Drafts')}</b> {t('are private until you publish. Nothing is shown to anyone before that.')}</li>
          </ul>
          <div className="lf-row" style={{ gap: 8 }}><Button size="sm" variant="secondary" loading={busy === 'seen'} onClick={() => void run('seen', () => dismissHint('studio_tour'))}>{t('Got it')}</Button></div>
        </div>
      )}

      <div className="lf-row" style={{ gap: 12 }}>
        <Progress value={Math.round((gs.done / gs.total) * 100)} label={t('{done} of {total} steps done', { done: gs.done, total: gs.total })} />
        <b className="lf-gs__count">{gs.done}/{gs.total}</b>
      </div>

      <ol className="lf-gs__steps">
        {gs.steps.map((s, i) => { const d = STEP[s.key]; const cur = s.key === now;
          return (
            <li key={s.key} data-state={s.done ? 'done' : cur ? 'now' : 'todo'}>
              <span className="lf-gs__mark" aria-hidden>{s.done ? <CircleCheck size={20} /> : <Circle size={20} />}</span>
              <div className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                <b>{i + 1}. {d.title}{s.skipped && <span className="lf-caption"> · {t('Skipped')}</span>}</b>
                {!s.done && <span className="lf-caption">{d.why}</span>}
              </div>
              {!s.done && (
                <span className="lf-row" style={{ gap: 6, flex: 'none' }}>
                  {s.key === 'model' && <Button size="sm" variant="ghost" loading={busy === 'skip'} onClick={() => void run('skip', () => dismissHint('gs_skip_model'))}>{t('Skip for now')}</Button>}
                  <LinkButton href={d.href} size="sm" variant={cur ? 'primary' : 'secondary'} icon={cur ? undefined : d.icon} trailing={cur ? <ArrowRight size={14} /> : undefined}>{d.cta}</LinkButton>
                </span>
              )}
            </li>
          ); })}
      </ol>

      <div className="lf-gs__more">
        <Button size="sm" variant="ghost" leadingIcon={<Sparkles size={14} />} loading={busy === 'sample'} onClick={() => void (gs.sampleId ? router.push(`/studio/projects/${gs.sampleId}`) : run('sample', () => createSampleProject()))}>{gs.sampleId ? t('Open the sample project') : t('Look around a sample project')}</Button>
        <LinkButton href="/studio/import" size="sm" variant="ghost" icon={<Import size={14} />}>{t('Already posted your builds elsewhere? Import them')}</LinkButton>
        <Button size="sm" variant="ghost" leadingIcon={<CircleHelp size={14} />} onClick={onTour}>{t('Take the 30-second tour')}</Button>
      </div>
    </section>
  );
}
