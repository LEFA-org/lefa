// 새 프로젝트 2단계 · Type (1단계 Source 다음) (이미지 모드 FT-MI-A1 · A1b · AM1): 이미지 또는 영상. 만든 뒤에는 종류를 바꾸지 않는다 — 같은 작품으로 다른 쪽을 새로 만든다.
// 카드 아래 한 줄은 이어서 정할 것 안내 (이미지는 길이 없음)
import { ArrowRight, Box, Check, Clapperboard, Image as ImageIcon, Play } from 'lucide-react';
import type { RefObject } from 'react';
import { Button } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import type { MediaProjectKind } from '@api/lib/media-project-config';

const KINDS: MediaProjectKind[] = ['image', 'video'];

export function KindStep({ kind, onKind, cover, heading, onBack, onContinue }: { kind: MediaProjectKind; onKind: (k: MediaProjectKind) => void; cover: string | null; heading: RefObject<HTMLHeadingElement | null>; onBack: () => void; onContinue: () => void }) {
  const t = useT();
  return (
    <>
      <div className="lf-stack" style={{ gap: 4 }}>
        <h1 className="lf-title" tabIndex={-1} ref={heading}>{t('What do you want to make?')}</h1>
        <p className="lf-muted">{t('Pick an image or a video. You can make the other one from the same work later.')}</p>
      </div>
      <div className="lf-mkind" role="radiogroup" aria-label={t('What to make')} data-testid="mv2-kind">
        {KINDS.map((k) => (
          <label key={k} className="lf-mwiz__card lf-mkind__card" data-on={kind === k || undefined} data-kind={k}>
            <input type="radio" name="mv2-kind" className="lf-visually-hidden" value={k} checked={kind === k} onChange={() => onKind(k)} />
            <span className="lf-mkind__art" aria-hidden>
              <span className="lf-mkind__frame">
                {cover ? <img src={cover} alt="" /> : <Box size={22} />}
                {k === 'video' && <span className="lf-mkind__play"><Play size={16} /></span>}
              </span>
            </span>
            <span className="lf-mkind__body">
              <span className="lf-row lf-mkind__head">
                <span className="lf-mwiz__icon" aria-hidden>{k === 'image' ? <ImageIcon size={18} /> : <Clapperboard size={18} />}</span>
                <b className="lf-mkind__title">{t(k === 'image' ? 'Image' : 'Video')}</b>
              </span>
              <span>{k === 'image' ? t('Make one picture from a model or a photo, and save it as PNG or JPG.') : t('Make a short video with scenes, text and music.')}</span>
              <span className="lf-caption">{k === 'image' ? t('You choose these next · no length') : t('You choose these next')}</span>
            </span>
            <span className="lf-mkind__mark" aria-hidden>{kind === k && <Check size={14} />}</span>
          </label>
        ))}
      </div>
      <div className="lf-mwiz__bar"><Button variant="secondary" onClick={onBack}>{t('Back')}</Button><Button variant="primary" trailingIcon={<ArrowRight size={16} />} onClick={onContinue} data-testid="mv2-kind-continue">{t('Continue')}</Button></div>
    </>
  );
}
