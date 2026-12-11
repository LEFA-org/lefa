// Media Lab 만들기 둘러보기의 앞 두 단계 (D9 EDT01 · EDT02): 새 프로젝트의 Source(네 가지 시작점)와 Setup(이름 · 화면 비율). 마지막 단추는 "Got it" — 3~11단계는 편집기를 처음 열 때 이어진다.
// 번호는 편집기 쪽과 이어 센다 (1 of 11 · 폰 1 of 7).
// 기록: 어떻게 닫아도 이 두 단계는 "봤다"(media_wizard_tour). 저절로 열렸을 때 건너뛰기 · Esc는 편집기 몫(media_tour)도 건너뛴 것으로 남기고, ?로 다시 볼 때는 편집기 몫을 건드리지 않는다.
// ready: 소스를 이미 골랐는지. 처음 온 사람(작품이 없다)은 아직 Setup 화면으로 못 가니, 2단계는 단계 표시의 Setup을 비추며 "소스를 먼저 고르세요"로 말한다 — 조용히 사라지지 않게
import { dismissHint } from '@/actions/settings';
import { SpotlightTour } from '@/components/SpotlightTour';
import { tourText } from '@/components/media/editor-shell/MediaTour';
import { SETUP_FALLBACK_TARGET, WIZARD_TOUR, wizardTotal } from '@/components/media/editor-shell/media-tour-steps';
import { useT } from '@/lib/i18n';
import { usePhone } from '@/lib/media/use-phone';

export function WizardTour({ open, auto, ready, onClose, goStep }: { open: boolean; auto: boolean; ready: boolean; onClose: () => void; goStep: (n: 1 | 2) => void }) {
  const t = useT(); const phone = usePhone(); const copy = tourText(t, phone);
  // 단계마다 그 단계의 화면으로 옮긴다 (Setup 칸은 2단계 화면에만 있다 — 소스를 골랐을 때만 간다)
  const steps = WIZARD_TOUR.map((d, i) => {
    const setupFirst = i === 1 && !ready;
    return {
      target: setupFirst ? SETUP_FALLBACK_TARGET : d.target, title: copy[d.id].title,
      body: setupFirst ? t('Pick a source first, then you name it and pick a shape. 9:16 fits Reels, Shorts and TikTok.') : copy[d.id].body,
      before: () => goStep(i === 1 && ready ? 2 : 1), ...(d.side && !setupFirst ? { side: d.side } : {}),
    };
  });
  return <SpotlightTour key={phone ? 'phone' : 'desktop'} open={open} steps={steps} label={t('Create tour')} tone="wizard" lastLabel={t('Got it')} count={{ offset: 0, total: wizardTotal(phone) }}
    onClose={(finished) => { void dismissHint('media_wizard_tour'); if (!finished && auto) void dismissHint('media_tour'); onClose(); }} />;
}
