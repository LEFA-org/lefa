import { Box, Check, CircleCheck, Circle, CircleHelp, Clock, Eye, FileBox, ImagePlus, Import, Lock, Sparkles, Upload, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { createSampleProject } from '@/actions/studio';
import { dismissHint } from '@/actions/settings';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { overall } from '@/components/studio/Bits';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { Button, IconButton, Progress } from '@/ui';
import type { GettingStarted as Gs } from '@api/lib/getting-started';
import { startLinks } from '@api/lib/getting-started-links';
import type { Conversion, FirstWork as First, SampleWork } from '@api/lib/queries/studio';

/**
 * Studio 첫 화면 (D1 · S01 · S01converting · SM01): "Your first work" — 세 단계(올리기 → 미리 보기 → 공개)와 시작하는 세 가지 길.
 * 진행은 시작하기(lib/getting-started)의 실제 데이터로: 사진이나 3D가 있으면 1단계 끝, 공개하면 끝. 첫 작품의 모델이 변환 중이면 그동안 할 일을 보여 준다
 */
export function GettingStarted({ gs, first, samples, conversion: c, onTour }: { gs: Gs; first: First | null; samples: SampleWork[]; conversion: Conversion | null; onTour: () => void }) {
  const t = useT(); const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>) => { setBusy(key); try { await fn(); } finally { setBusy(null); } router.refresh(); };
  const done = (k: string) => gs.steps.find((s) => s.key === k)?.done ?? false;
  const added = done('photos') || done('model');
  const converting = !!first && !!c && c.projectId === first.id && (c.status === 'uploaded' || c.status === 'converting');
  const step = added || converting ? 2 : 1; // 공개하면 이 안내는 사라진다
  // 이어 가던 초안이 있으면 두 버튼 모두 그 초안으로, 없으면 둘 다 새 작품으로 (lib/getting-started-links)
  const go = startLinks(first?.id ?? null);
  const edit = (tab = '') => `/studio/projects/${first?.id}${tab ? `?tab=${tab}` : ''}`;

  const steps = (
    <ol className="lf-fw__steps" aria-label={t('Steps')}>
      {([[t('Add your build'), t('Add')], [t('Check the preview'), t('Preview')], [t('Publish & share'), t('Publish')]] as const).map(([l, short], i) => (
        <li key={l} data-state={i + 1 < step ? 'done' : i + 1 === step ? 'now' : 'todo'} aria-current={i + 1 === step ? 'step' : undefined}>
          <span className="lf-fw__num" aria-hidden>{i + 1 < step ? <Check size={14} /> : i + 1}</span><span className="lf-fw__long">{l}</span><span className="lf-fw__short">{short}</span>
        </li>
      ))}
    </ol>
  );
  const card = (icon: ReactNode, title: string, body: string, action: ReactNode) => (
    <div className="lf-fw__card">
      <span className="lf-fw__icon" aria-hidden>{icon}</span>
      <div className="lf-stack" style={{ gap: 4 }}><b className="lf-fw__title">{title}</b><span className="lf-caption">{body}</span></div>
      {action}
    </div>
  );

  if (converting && first && c) {
    const pct = overall(c, true);
    const todo: [string, boolean, ReactNode?][] = [
      [t('Give it a title'), !!first.title.trim()],
      [t('Add a cover photo'), first.cover, <LinkButton key="p" href={edit('showcase')} size="sm">{t('Add photo')}</LinkButton>],
      [t('Choose a category'), !!first.category, <LinkButton key="c" href={edit()} size="sm">{t('Choose')}</LinkButton>],
      [t('Check the preview'), false],
    ];
    return (
      <div className="lf-fw__split">
        <section className="lf-panel lf-stack lf-fw" aria-label={t('Getting started')} style={{ gap: 20 }}>
          {steps}
          <div className="lf-fw__conv">
            <span className="lf-se__file"><FileBox size={16} /><span><b>{c.fileName}</b></span></span>
            <div className="lf-stack lf-grow" style={{ gap: 8, minWidth: 0 }}>
              <b>{t('Preparing the 3D view · {pct}%', { pct })}</b>
              <Progress value={pct} label={t('Preparing the 3D view · {pct}%', { pct })} />
            </div>
          </div>
          <p className="lf-caption">{t('You can leave this page — we’ll notify you when the 3D view is ready.')}</p>
          <div className="lf-stack lf-fw__wait" style={{ gap: 10 }}>
            <h3 className="lf-h2" style={{ fontSize: 16 }}>{t('While you wait')}</h3>
            <ul className="lf-gs-list" aria-label={t('While you wait')}>
              {todo.map(([l, ok, act]) => <li key={l} data-ok={ok || undefined}>{ok ? <CircleCheck size={16} /> : <Circle size={16} />}<span className="lf-grow">{l}</span>{!ok && act}</li>)}
            </ul>
          </div>
        </section>
        <section className="lf-panel lf-stack" aria-label={t('Publish')} style={{ gap: 12, alignSelf: 'flex-start' }}>
          <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Publish')}</h2>
          <div className="lf-fw__private"><Lock size={16} aria-hidden /><div><b>{t('Private draft')}</b><div className="lf-caption">{t('Only you can see it. Publish when the preview looks right.')}</div></div></div>
          <LinkButton href={edit('publish')} full>{t('Publish')}</LinkButton>
          <span className="lf-caption">{t('Needs a title and one photo or a 3D model.')}</span>
        </section>
      </div>
    );
  }

  return (
    <>
      <section className="lf-panel lf-stack lf-fw" aria-label={t('Getting started')} style={{ gap: 20 }}>
        <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start', gap: 12 }}>
          <div className="lf-stack" style={{ gap: 4 }}>
            <h2 className="lf-h2">{t('Your first work')}</h2>
            <span className="lf-caption">{t('Pick whatever you have today. You can add the rest later.')}</span>
          </div>
          <span className="lf-row" style={{ gap: 6, flex: 'none' }}>
            <span className="lf-fw__pill"><Clock size={14} aria-hidden />{t('About 3 minutes')}</span>
            <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Hide getting started')} title={t('Hide — you can open it again from the dashboard')} onClick={() => void run('hide', () => dismissHint('gs_hide'))} />
          </span>
        </div>
        {steps}
        {step === 1 ? (
          <div className="lf-fw__cards">
            {card(<Box size={18} />, t('Upload a 3D file'), t('.io, .ldr or .mpd, up to 64 MB. We turn it into a model people can rotate and zoom.'),
              <LinkButton href={go.model} variant="primary" full icon={<Upload size={16} />}>{t('Upload 3D file')}</LinkButton>)}
            {card(<ImagePlus size={18} />, t('Add photos'), t('No 3D file? Photos are enough. The first one becomes the cover.'),
              <LinkButton href={go.photos} full icon={<ImagePlus size={16} />}>{t('Add photos')}</LinkButton>)}
            {card(<Import size={18} />, t('Import what you posted'), t('Instagram archive, Rebrickable or any link. Posts come over as public posts; works stay drafts.'),
              <LinkButton href="/studio/import/new" full icon={<Import size={16} />}>{t('Choose a source')}</LinkButton>)}
          </div>
        ) : first && (
          <div className="lf-fw__card lf-fw__card--row">
            <span className="lf-fw__icon" aria-hidden><Eye size={18} /></span>
            <div className="lf-stack lf-grow" style={{ gap: 4, minWidth: 0 }}><b className="lf-fw__title lf-clamp1">{first.title}</b><span className="lf-caption">{t('Your draft is saved. Look at the page the way visitors will, then publish it.')}</span></div>
            <span className="lf-row" style={{ gap: 8, flex: 'none' }}>
              <LinkButton href={`/projects/${first.id}`} icon={<Eye size={16} />}>{t('Preview')}</LinkButton>
              <LinkButton href={edit('publish')} variant="primary">{t('Go to Publish')}</LinkButton>
            </span>
          </div>
        )}
        <div className="lf-fw__more">
          <button type="button" className="lf-fw__link" disabled={busy === 'sample'} onClick={() => void (gs.sampleId ? router.push(`/studio/projects/${gs.sampleId}`) : run('sample', () => createSampleProject()))}>
            <Sparkles size={16} aria-hidden />{gs.sampleId ? t('Open the sample work') : t('Look around a sample work first')}</button>
          <button type="button" className="lf-fw__link" onClick={onTour}><CircleHelp size={16} aria-hidden />{t('Follow the first-work tutorial')}</button>
        </div>
      </section>
      {samples.length > 0 && (
        <section className="lf-panel lf-stack" aria-label={t('What visitors will see')} style={{ gap: 12 }}>
          <h2 className="lf-h2">{t('What visitors will see')}</h2>
          <p className="lf-caption" style={{ maxWidth: 540 }}>{t('A public page for your work: photos or 3D, your description, your links and a share card. Here’s a sample.')}</p>
          <div className="lf-fw__samples">
            {samples.map((x) => (
              <Link key={x.id} href={`/projects/${x.id}`} className="lf-fw__sample">
                <span className="lf-thumb"><img src={x.cover} alt="" /></span>
                <b>{x.title}</b><span className="lf-caption">{t('Sample · {name}', { name: x.by })}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
