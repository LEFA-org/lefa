// New media › Image › "어떻게 만들까요?" (D30 A1 · A2 · M1): 고른 3D 작품을 "지금 화면 그대로" 이미지 편집기로 보낼지, "3D 모델을 직접 촬영"(Photo Mode)할지.
// PHOTO_MODE · MEDIA_LAB_V2가 둘 다 켜져 있고 3D 모델이 있는 작품일 때만 NewProject가 이 단계를 연다. 촬영을 고르면 같은 촬영 화면(origin=media)으로 간다.
import { ArrowRight, Box, Camera, Check, ChevronRight, Image as ImageIcon } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from 'ultima-ds';
import { useT, type T } from '@/lib/i18n';
import type { WizardWork } from '@api/lib/media-projects';
import '@/styles/photo-ml.css';

export type How = 'current' | 'shoot';

/** "Your work · 3D model v3 · 3 photos" */
export const howWorkLine = (t: T, w: WizardWork) => t('Your work · {detail}', { detail: [w.version ? t('3D model v{n}', { n: w.version }) : t('3D model'), w.photos ? t.plural(w.photos, 'photo') : null].filter(Boolean).join(' · ') });

/** 만드는 방법을 고를 3D 모델: 내 작품 또는 샘플 (line = 이름 아래 한 줄) */
export type HowSubject = { title: string; cover: string | null; line: string };

export function HowStep({ work, how, onHow, heading, onBack, onChangeWork, onCurrent, onShoot }: {
  work: HowSubject; how: How; onHow: (h: How) => void; heading: RefObject<HTMLHeadingElement | null>;
  onBack: () => void; onChangeWork: () => void; onCurrent: () => void; onShoot: () => void;
}) {
  const t = useT();
  const cards: { id: How; icon: typeof Camera; name: string; desc: string; next: string[] }[] = [
    { id: 'current', icon: ImageIcon, name: t('Use the current view'), desc: t('Opens the image editor with the model’s default view. You can change the view and light there.'), next: [t('Aspect ratio'), t('Editor')] },
    { id: 'shoot', icon: Camera, name: t('Shoot the 3D model yourself'), desc: t('Pick the camera angle, lens, light and focus, and shoot it like a photo. Then add text and retouching in the image editor.'), next: [t('Shoot'), t('Result'), t('Editor')] },
  ];
  const steps: [string, 'done' | 'now' | 'todo'][] = [[t('Type'), 'done'], [t('Source'), 'now'], [how === 'shoot' ? t('Shoot') : t('Aspect ratio'), 'todo']];
  return (
    <div className="lf-mhow" data-testid="photo-how">
      <ol className="lf-mhow__steps" aria-label={t('Steps')}>
        {steps.map(([l, st], i) => <li key={i} aria-current={st === 'now' ? 'step' : undefined} data-done={st === 'done' || undefined}><span aria-hidden>{st === 'done' ? <Check size={12} /> : i + 1}</span><b>{l}</b></li>)}
      </ol>
      <div className="lf-stack" style={{ gap: 4 }}>
        <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('How do you want to make it?')}</h1>
        <p className="lf-muted">{t('Use the 3D model as it looks now, or shoot it like a photo.')}</p>
      </div>
      <section className="lf-stack" style={{ gap: 8 }} aria-label={t('Work')}>
        <b>{t('Work')}</b>
        <div className="lf-mhow__work" data-testid="photo-how-work">
          <span className="lf-mwiz__thumb">{work.cover ? <img src={work.cover} alt="" /> : <Box size={18} aria-hidden />}</span>
          <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{work.title}</b><span className="lf-caption">{work.line}</span></span>
          <Button variant="secondary" size="sm" onClick={onChangeWork} data-testid="photo-how-change">{t('Change')}</Button>
        </div>
      </section>
      <section className="lf-stack" style={{ gap: 8 }}>
        <b id="photo-how-h">{t('How')}</b>
        <div className="lf-mhow__cards" role="radiogroup" aria-labelledby="photo-how-h">
          {cards.map((c) => (
            <label key={c.id} className="lf-mhow__card" data-on={how === c.id || undefined} data-how={c.id}>
              <input type="radio" name="photo-how" className="lf-visually-hidden" value={c.id} checked={how === c.id} onChange={() => onHow(c.id)} data-testid={`photo-how-${c.id}`} />
              <span className="lf-mhow__img" aria-hidden>{work.cover ? <img src={work.cover} alt="" /> : <Box size={28} />}</span>
              <span className="lf-mhow__txt">
                <span className="lf-mhow__name"><span aria-hidden><c.icon size={18} /></span>{c.name}</span>
                <span className="lf-mhow__desc">{c.desc}</span>
                <span className="lf-mhow__next"><span>{t('Next steps')}</span>{c.next.map((n, i) => <span key={i} className="lf-mhow__stepchip">{i > 0 && <ChevronRight size={12} aria-hidden />}<span className="lf-mhow__chip">{n}</span></span>)}</span>
              </span>
              <span className="lf-mhow__radio" aria-hidden>{how === c.id && <Check size={14} />}</span>
            </label>
          ))}
        </div>
      </section>
      <div className="lf-mhow__bar">
        <Button variant="secondary" onClick={onBack}>{t('Back')}</Button>
        <span className="lf-grow" data-testid="photo-how-note">{how === 'shoot' ? t('The shoot screen opens next. You’ll pick the aspect ratio there.') : t('Next you’ll set the name and aspect ratio')}</span>
        {how === 'shoot'
          ? <Button variant="primary" className="lf-mhow__go" leadingIcon={<Camera size={16} />} onClick={onShoot} data-testid="photo-how-start">{t('Start shooting')}</Button>
          : <Button variant="primary" className="lf-mhow__go" trailingIcon={<ArrowRight size={16} />} onClick={onCurrent} data-testid="photo-how-continue">{t('Continue')}</Button>}
      </div>
    </div>
  );
}
