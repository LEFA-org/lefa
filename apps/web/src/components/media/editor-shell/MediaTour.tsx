// Media Lab 만들기 둘러보기 (D9 EDT03~EDT13 · EDTM01~05): 편집기를 SpotlightTour로 한 칸씩 비춘다 — 갤러리 · 미리보기 · Words · Look · Sound · Format · Details · Fine-tune · Export (휴대폰은 5단계).
// 처음 편집기를 열 때 한 번만 저절로 열리고(로더의 tour), 건너뛰기 · Esc · Done 모두 "봤다"(media_tour)로 남긴다. 위 막대의 ?로 언제든 다시 본다.
// 비추는 곳은 지금 화면에 있는 것만 (단계표: media-tour-steps.ts). Fine-tune 모드에서 열면 Template으로 옮겨 시작한다 — 갤러리와 Make it yours가 거기 있다
import { useEffect, useRef, useState } from 'react';
import { dismissHint } from '@/actions/settings';
import { SpotlightTour, type TourStep } from '@/components/SpotlightTour';
import type { T } from '@/lib/i18n';
import { DESKTOP_TOUR, PHONE_TOUR, editorCount, liveSteps, type TourId } from './media-tour-steps';
import type { EditorMode, Shell } from './useShell';
import { makeV3 } from './tplv3';

/** 단계마다 제목 · 설명 (영어가 키 — ko · ja는 i18n 폴더의 media-tour.ts). 휴대폰은 갤러리 · 미리보기 · 탭 줄의 모습이 달라 글이 조금 다르다 */
export const tourText = (t: T, phone: boolean, v3 = false): Record<TourId, { title: string; body: string }> => ({
  source: { title: t('Start from your model'), body: t('Pick a work, a model file, photos or a sample. Your originals are never changed.') },
  setup: { title: t('Name it and pick a shape'), body: t('9:16 fits Reels, Shorts and TikTok. You can change the shape later.') },
  gallery: phone && v3
    ? { title: t('Pick a template'), body: t('Open the Template tab and tap a card to start. Every card shows your own model.') }
    : phone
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
  tabs: v3 ? { title: t('Template, Look, Motion, Audio, More'), body: t('Each tab opens a sheet. Highlights, Logo & ending, Text and Format are under More.') }
    : { title: t('Words, Look, Sound, Format'), body: t('Each tab opens a sheet. Details are inside Format.') },
  fine: { title: t('Need more control?'), body: t('Fine-tune opens the timeline: scenes, camera keyframes, the model and each text clip.') },
  export: { title: t.ctx('Export', 'media'), body: t('When it looks right, export. We check the video first and tell you what could be better.') },
});

/** 편집기 단계 수 (?의 말풍선 · New project 둘러보기의 전체 길이) */
export const mediaTourLength = (phone: boolean) => (phone ? PHONE_TOUR : DESKTOP_TOUR).length;

/**
 * auto: 편집기를 처음 열어 저절로 열렸다 (새 프로젝트에서 이어지는 번호 "3 of 11"부터) / 아니면 ?로 다시 보는 것 ("1 of 9"부터).
 * 시작 때 Fine-tune이었으면 Template으로 옮겨 시작하고, 닫으면 처음 모드로 돌려 놓는다 (모드는 프로젝트에 기억되므로 둘러보기가 남기고 가지 않게)
 */
export function MediaTour({ sh, open, auto, onClose }: { sh: Shell; open: boolean; auto: boolean; onClose: () => void }) {
  const { t, phone, mode, setMode } = sh;
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const startMode = useRef<EditorMode | null>(null);
  const leave = (record: boolean) => {
    if (record) void dismissHint('media_tour');
    if (startMode.current) { setMode(startMode.current); startMode.current = null; }
    onClose();
  };
  useEffect(() => {
    if (!open) { setSteps(null); return; }
    if (mode !== 'template') { startMode.current ??= mode; setMode('template'); return; }
    // 모드가 바뀌면 이 효과가 다시 돈다 — 그때는 Template 화면이 이미 그려져 있다. 지금 화면에 있는 단계만 모은다
    const copy = tourText(t, phone, makeV3(sh)); // 템플릿 개편 폰은 갤러리가 Template 시트 안이라 첫 단계가 그 탭을 비춘다
    const list = liveSteps(phone ? PHONE_TOUR : DESKTOP_TOUR, (sel) => !!document.querySelector(sel)).map((d) => ({ target: d.target, title: copy[d.id].title, body: copy[d.id].body, ...(d.side ? { side: d.side } : {}), ...(d.sheet ? { sheet: d.sheet } : {}) }));
    if (!list.length) { leave(false); return; } // 비출 곳이 하나도 없으면 "봤다"로 남기지 않고 닫는다 (?가 다시 먹게)
    setSteps(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, phone]);
  // 창 폭이 휴대폰 경계를 넘으면 단계표가 바뀐다 — 새 단계표로 처음부터 (key)
  return <SpotlightTour key={phone ? 'phone' : 'desktop'} open={open && !!steps?.length} steps={steps ?? []} label={t('Create tour')} tone="editor" count={editorCount(auto, steps?.length ?? 0)}
    onClose={() => leave(true)} />;
}
