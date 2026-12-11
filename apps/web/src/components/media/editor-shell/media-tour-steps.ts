// Media Lab 만들기 둘러보기의 단계표 (D9 EDT12 — 순수한 자료. 글은 MediaTour.tsx, 단위 테스트는 apps/api/test/media-tour.test.ts).
// 전체 길이는 11단계: 1·2는 New project(Source · Setup), 3~11은 편집기. 휴대폰은 다섯 묶음이 아래 탭 하나로 합쳐져 편집기 5단계 (전체 7).
// 편집기 위 막대의 ?는 편집기 단계만 다시 보여 준다 (데스크톱 9단계 · 휴대폰 5단계)

export type TourId = 'source' | 'setup' | 'gallery' | 'preview' | 'words' | 'look' | 'sound' | 'format' | 'details' | 'tabs' | 'fine' | 'export';
/** side는 SpotlightTour의 TourSide와 같다 (그 파일은 tsx라 API 테스트가 못 읽어 여기에 다시 적는다) */
export type TourDef = { id: TourId; target: string; side?: 'right' | 'left' | 'below-end' };

/** New project의 두 단계 (Source · Setup) — 편집기 단계보다 앞이라 편집기 번호는 3부터 센다 */
export const WIZARD_TOUR: readonly TourDef[] = [
  { id: 'source', target: '.lf-mwiz__cards' },
  { id: 'setup', target: '.lf-mwiz__setup > :first-child', side: 'right' },
];
export const WIZARD_TOUR_STEPS = WIZARD_TOUR.length;

const pick = (testid: string) => `[data-testid="${testid}"]`;
export const DESKTOP_TOUR: readonly TourDef[] = [
  { id: 'gallery', target: '.lf-ed5-col--left', side: 'right' },
  { id: 'preview', target: '.lf-ed5-preview .lf-mq-preview__wrap', side: 'right' },
  { id: 'words', target: pick('mi-words-toggle'), side: 'left' },
  { id: 'look', target: pick('mi-look-toggle'), side: 'left' },
  { id: 'sound', target: pick('mi-sound-toggle'), side: 'left' },
  { id: 'format', target: pick('mi-format-toggle'), side: 'left' },
  { id: 'details', target: pick('mi-details-toggle'), side: 'left' },
  { id: 'fine', target: pick('to-fine-tune'), side: 'left' },
  { id: 'export', target: '.lf-mle-scn-export', side: 'below-end' }, // Export + 옆의 메뉴 단추 둘레
];
export const PHONE_TOUR: readonly TourDef[] = [
  { id: 'gallery', target: '.lf-ed5-phone .lf-c5-card' }, // 휴대폰 갤러리는 세로 목록 — 첫 카드를 비춘다
  { id: 'preview', target: '.lf-ed5-phone .lf-ed5-preview' },
  { id: 'tabs', target: '.lf-ed5-tabbar' },
  { id: 'fine', target: '.lf-ed5-modebar [role="radio"]:last-child' },
  { id: 'export', target: '[data-export-trigger]', side: 'below-end' },
];

/** 지금 화면에 대상이 있는 단계만 — 없는 단계(변환 중 Details 같은)는 빼고 "n of N"이 빈틈 없이 센다 */
export const liveSteps = (defs: readonly TourDef[], exists: (target: string) => boolean) => defs.filter((d) => exists(d.target));
/** 이어 세는 번호: wizard만큼 앞에 더한 전체 안에서 몇 번째로 보이는지 */
export const tourCount = (shown: number, wizard = WIZARD_TOUR_STEPS) => ({ offset: wizard, total: wizard + shown });
