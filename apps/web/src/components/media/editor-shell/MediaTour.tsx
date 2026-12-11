// Media Lab 만들기 둘러보기 (D9 EDT03~EDT13 · EDTM01~05): 편집기를 SpotlightTour로 한 칸씩 비춘다 — 갤러리 · 미리보기 · Words · Look · Sound · Format · Details · Fine-tune · Export (휴대폰은 5단계).
// 처음 편집기를 열 때 한 번만 저절로 열리고(로더의 tour), 건너뛰기 · Esc · Done 모두 "봤다"(media_tour)로 남긴다. 위 막대의 ?로 언제든 다시 본다.
// 비추는 곳은 지금 화면에 있는 것만 (단계표: media-tour-steps.ts). Fine-tune 모드에서 열면 Template으로 옮겨 시작한다 — 갤러리와 Make it yours가 거기 있다
import { useEffect, useState } from 'react';
import { dismissHint } from '@/actions/settings';
import { SpotlightTour, type TourStep } from '@/components/SpotlightTour';
import type { T } from '@/lib/i18n';
import { DESKTOP_TOUR, PHONE_TOUR, WIZARD_TOUR_STEPS, liveSteps, tourCount, type TourId } from './media-tour-steps';
import type { Shell } from './useShell';

/** 단계마다 제목 · 설명 (영어가 키 — ko · ja는 i18n 폴더의 media-tour.ts). 휴대폰은 갤러리 · 미리보기 · 탭 줄의 모습이 달라 글이 조금 다르다 */
export const tourText = (t: T, phone: boolean): Record<TourId, { title: string; body: string }> => ({
  source: { title: t('Start from your model'), body: t('Pick a work, a model file, photos or a sample. Your originals are never changed.') },
  setup: { title: t('Name it and pick a shape'), body: t('9:16 fits Reels, Shorts and TikTok. You can change the shape later.') },
  gallery: phone
    ? { title: t('Pick a template'), body: t('Tap a card to start. Every one shows your own model. You can switch any time.') }
    : { title: t('Pick a template'), body: t('Every card shows your own model. Choose one to start. You can switch any time.') },
  preview: phone
    ? { title: t('Your video, live'), body: t('Tap play to watch it. Change the shape under Format.') }
    : { title: t('Your video, live'), body: t('Play it here. Turn on Safe zone to see what Reels and TikTok may cover.') },
  words: { title: t('Words'), body: t('Change the name, creator, parts count and closing line. Only this video changes.') },
  look: { title: t('Look'), body: t('Pick a style and a background. Both apply to every scene.') },
  sound: { title: t('Sound'), body: t('Add music you own, or keep it silent.') },
  format: { title: t('Format'), body: t('Choose how long the video runs. The shape is under the preview.') },
  details: { title: t('Details'), body: t('Pick close-up spots, steer the camera, set the front, choose how bricks fly in, add photos or a logo.') },
  tabs: { title: t('Words, Look, Sound, Format'), body: t('Each tab opens a sheet. Details are inside Format.') },
  fine: { title: t('Need more control?'), body: t('Fine-tune opens the timeline: scenes, camera keyframes, the model and each text clip.') },
  export: { title: t('Export'), body: t('When it looks right, export. We check the video first and tell you what could be better.') },
});

/** 편집기 단계 수 (?의 말풍선 · New project 둘러보기의 전체 길이) */
export const mediaTourLength = (phone: boolean) => (phone ? PHONE_TOUR : DESKTOP_TOUR).length;

export function MediaTour({ sh, open, onClose }: { sh: Shell; open: boolean; onClose: () => void }) {
  const { t, phone, mode, setMode } = sh;
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  useEffect(() => {
    if (!open) { setSteps(null); return; }
    if (mode !== 'template') { setMode('template'); return; }
    // 모드가 바뀌면 이 효과가 다시 돈다 — 그때는 Template 화면이 이미 그려져 있다. 지금 화면에 있는 단계만 모은다
    const copy = tourText(t, phone);
    setSteps(liveSteps(phone ? PHONE_TOUR : DESKTOP_TOUR, (sel) => !!document.querySelector(sel)).map((d) => ({ target: d.target, title: copy[d.id].title, body: copy[d.id].body, ...(d.side ? { side: d.side } : {}) })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, phone]);
  const live = !!steps?.length;
  return <SpotlightTour open={open && live} steps={steps ?? []} label={t('Create tour')} tone="editor" count={tourCount(steps?.length ?? 0, WIZARD_TOUR_STEPS)}
    onClose={() => { void dismissHint('media_tour'); onClose(); }} />;
}
