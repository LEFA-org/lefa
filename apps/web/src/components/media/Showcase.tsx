// Tools · Media Lab 소개의 그림 (TL01 · MED01): 같은 작품을 배경 · 비율이 다른 카드 세 장으로. 사진은 샘플 작품의 표지
import { Box, Video } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { MediaBackground } from '@api/lib/media-config';
import { BACKGROUNDS } from '@/lib/media/labels';

export type ShowcaseSample = { title: string; creator: string; cover: string | null } | null;

export function MediaCard({ sample, bg, aspect, video, className }: { sample: ShowcaseSample; bg: MediaBackground; aspect: string; video?: boolean; className?: string }) {
  const t = useT(); const dark = BACKGROUNDS[bg].dark;
  return (
    <span className={`lf-mshow__card ${className ?? ''}`} data-dark={dark || undefined} style={{ background: BACKGROUNDS[bg].swatch, aspectRatio: aspect.replace(':', ' / ') }}>
      {video && <span className="lf-pill lf-mshow__video"><Video size={12} aria-hidden />{t('Video')}</span>}
      <span className="lf-mshow__model">{sample?.cover ? <img src={sample.cover} alt="" loading="lazy" /> : <Box size={36} aria-hidden />}</span>
      {sample && <span className="lf-mshow__text"><b>{sample.title}</b><small>{t('by {name}', { name: sample.creator })}</small></span>}
    </span>
  );
}

/** 세 장 겹친 그림 (장식 — 화면 읽기에는 숨긴다) */
export function MediaStack({ sample }: { sample: ShowcaseSample }) {
  return (
    <div className="lf-mshow" aria-hidden>
      <MediaCard sample={sample} bg="studio_light" aspect="4:5" className="lf-mshow__a" />
      <MediaCard sample={sample} bg="brick_red" aspect="9:16" video className="lf-mshow__b" />
      <MediaCard sample={sample} bg="studio_dark" aspect="1:1" className="lf-mshow__c" />
    </div>
  );
}
