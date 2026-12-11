// Media Lab 만들기 둘러보기의 앞 두 단계 (D9 EDT01 · EDT02): 새 프로젝트의 Source(네 가지 시작점)와 Setup(이름 · 화면 비율). 마지막 단추는 "Got it" — 3~11단계는 편집기를 처음 열 때 이어진다.
// 번호는 편집기 쪽과 이어 센다 (1 of 11 · 폰 1 of 7). 건너뛰기 · Esc는 편집기 몫도 건너뛴 것으로 남기고, "Got it"은 이 두 단계만 "봤다"(media_wizard_tour)로 남긴다
import { dismissHint } from '@/actions/settings';
import { SpotlightTour } from '@/components/SpotlightTour';
import { mediaTourLength, tourText } from '@/components/media/editor-shell/MediaTour';
import { WIZARD_TOUR, WIZARD_TOUR_STEPS } from '@/components/media/editor-shell/media-tour-steps';
import { usePhone } from '@/components/media/editor-shell/useShell';
import { useT } from '@/lib/i18n';

export function WizardTour({ open, onClose, goStep }: { open: boolean; onClose: () => void; goStep: (n: 1 | 2) => void }) {
  const t = useT(); const phone = usePhone(); const copy = tourText(t, phone);
  // 단계마다 그 단계의 화면으로 옮긴다 (Setup 칸은 2단계 화면에만 있다)
  const steps = WIZARD_TOUR.map((d, i) => ({ target: d.target, title: copy[d.id].title, body: copy[d.id].body, before: () => goStep(i === 0 ? 1 : 2), ...(d.side ? { side: d.side } : {}) }));
  return <SpotlightTour open={open} steps={steps} label={t('Create tour')} tone="wizard" lastLabel={t('Got it')} count={{ offset: 0, total: WIZARD_TOUR_STEPS + mediaTourLength(phone) }}
    onClose={(finished) => { void dismissHint('media_wizard_tour'); if (!finished) void dismissHint('media_tour'); onClose(); }} />;
}
