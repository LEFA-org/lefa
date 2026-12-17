// Media Lab 편집기 · 글자 모양(외곽선 · 그림자 · 배경 상자 · 글꼴) · 글자 움직임(In · Out · Loop) · 글자 카드의 고정값 (슬라이스 C — FT-C01~C07).
// 웹도 이 파일을 읽는다 (DB · node 모듈 금지). TBD = 사람이 정하지 않은 임시값 — 컴포넌트에 숫자를 박지 않는다.
// 글꼴 목록은 "사람이 최종 확정"할 때까지 TBD: 라이선스를 확인한 것(OFL-1.1, @fontsource 패키지의 LICENSE 파일)만 넣었다
import type { TextBinding } from './media-scene/schema';

// ── 글꼴 ──
/** 글꼴이 덮는 글: latin · ko(한글) · ja(가나 · 한자). 덮지 않는 글은 기본 글꼴(Wanted Sans)이나 시스템 글꼴로 그려진다 */
export type FontScript = 'latin' | 'ko' | 'ja';
export type TextFont = {
  id: string; label: string;
  /** CSS font-family 이름들, 앞에서부터 (글자마다 처음 덮는 것) */
  css: readonly string[];
  /** 고를 수 있는 굵기 (CSS 굵기). 몇 개뿐이면 가장 가까운 것을 쓴다 (resolveFontWeight) */
  weights: readonly (400 | 500 | 700)[];
  scripts: readonly FontScript[];
  license: { id: 'OFL-1.1'; holder: string; source: string };
};
/** Wanted Sans는 앱이 늘 불러오는 기본 글꼴 (root.tsx). 나머지는 그 글꼴을 쓰는 프로젝트가 열릴 때만 받는다 (lib/media/fonts) */
export const DEFAULT_FONT_ID = 'wanted-sans';
export const TEXT_FONTS: readonly TextFont[] = [
  { id: DEFAULT_FONT_ID, label: 'Wanted Sans', css: ['Wanted Sans Variable', 'Wanted Sans'], weights: [400, 500, 700], scripts: ['latin', 'ko'],
    license: { id: 'OFL-1.1', holder: 'Wantedlab', source: 'https://github.com/wanteddev/wanted-sans' } },
  { id: 'noto-serif', label: 'Noto Serif', css: ['Noto Serif KR', 'Noto Serif JP'], weights: [400, 700], scripts: ['latin', 'ko', 'ja'],
    license: { id: 'OFL-1.1', holder: 'Google Inc. (Noto Serif KR · Noto Serif JP)', source: 'https://fonts.google.com/noto' } },
  { id: 'black-han-sans', label: 'Black Han Sans', css: ['Black Han Sans'], weights: [400], scripts: ['latin', 'ko'],
    license: { id: 'OFL-1.1', holder: 'The Black Han Sans Project Authors', source: 'https://github.com/zesstype/Black-Han-Sans' } },
  // 둥근 글꼴: 라틴 · 일본어는 Zen Maru Gothic(굵은 것), 한글은 Jua — 둘 다 굵게 보이게 맞춰 고른다
  { id: 'zen-maru-gothic', label: 'Zen Maru Gothic', css: ['Zen Maru Gothic', 'Jua'], weights: [400], scripts: ['latin', 'ko', 'ja'],
    license: { id: 'OFL-1.1', holder: 'The Zen Maru Gothic Authors (Zen Maru Gothic) · The BM JUA Project Authors (Jua)', source: 'https://github.com/googlefonts/zen-marugothic' } },
  { id: 'nanum-pen-script', label: 'Nanum Pen Script', css: ['Nanum Pen Script'], weights: [400], scripts: ['latin', 'ko'],
    license: { id: 'OFL-1.1', holder: 'NHN Corporation (design: Sandoll Communications)', source: 'https://hangeul.naver.com/font' } },
];
/** 기본 글꼴 말고 새로 더한 글꼴의 최대 개수 (주인 결정 — 늘리려면 사람이 정한다) */
export const MAX_EXTRA_FONTS = 4;
/** 이미지 모드 글자 패널 (D25 FT-MI-T0~TM1). TBD — 컴포넌트에 숫자를 박지 않는다 */
export const IMAGE_TEXT_PANEL = {
  /** 폰 바닥 시트의 가장 큰 높이 (화면 높이에 대한 %) — 위의 미리보기가 보이게 */
  sheetMaxHeightVh: 62,
  /** 색 번호 칸에 칠 수 있는 가장 긴 글 (#과 16진수 8자리 — 알파가 있는 옛 색도 그대로 보인다) */
  hexInputMaxLength: 9,
  /** 글꼴 목록의 예시 글 굵기 (고를 수 있는 굵기 중 이 값에 가까운 것으로 그린다) */
  fontSampleWeight: 700 as 400 | 500 | 700,
} as const;
/** 글꼴이 없을 때 뒤에 붙는 글꼴들 (scene-render · 미리보기 · 한 곳에서) */
export const FONT_FALLBACK = ['Wanted Sans Variable', 'Wanted Sans', 'system-ui', '-apple-system', 'sans-serif'] as const;

// ── 모양 ──
/** 내보내기 · 점검이 글꼴을 기다리는 가장 긴 시간 (ms). 넘으면 대체 글꼴로 그리고 알린다 — 글꼴 파일 요청이 멈춰도 내보내기는 멈추지 않는다. TBD */
export const TEXT_FONT_LOAD = { timeoutMs: 10000 } as const;
/** 글자 카드: 글자 줄(트랙)이 이만큼 있으면 더 넣지 않는다 (슬라이스 A의 SCENE_LIMITS.maxTracksPerType = 8과 같은 값 — 합친 뒤 그쪽을 읽어도 된다). TBD */
export const TEXT_CARD_LIMITS = { maxTextTracks: 8 } as const;

export const TEXT_STYLE_CONFIG = {
  /** 외곽선 두께 (짧은 변 1080 기준 px). TBD */
  stroke: { width: { min: 1, max: 12, step: 0.5, default: 3 }, color: '#e5674f' },
  /** 그림자 (1080 기준 px). TBD */
  shadow: {
    blur: { min: 0, max: 40, step: 1, default: 14 }, offset: { min: -30, max: 30, step: 1, defaultX: 0, defaultY: 4 }, color: '#000000a6',
    colours: [{ name: 'Black', hex: '#000000a6' }, { name: 'White', hex: '#ffffffa6' }] as readonly { name: string; hex: string }[],
  },
  /** 배경 상자. padX = 글자 높이(em)의 몇 배 — 글자 상자 안쪽으로 들어간다 (상자 밖으로 나가지 않아서 안전영역 · 자리 계산이 그대로다). TBD */
  background: {
    color: '#ffffff', opacity: { min: 0.2, max: 1, step: 0.02, default: 0.94 }, padX: 0.4,
    /** 모서리: square = 0, round = 글자 높이의 몇 배, pill = 상자 높이의 절반 */
    corners: ['square', 'round', 'pill'] as const, radiusEm: 0.22,
  },
  /** 색 검사: 외곽선이 이만큼 굵으면 글자와 배경 사이의 대비를 외곽선이 맡는다 (1080 기준 px) · 배경 상자가 이만큼 불투명하면 상자 색이 배경이다. TBD */
  strokeContrastMin: 2, backdropOpacityMin: 0.7,
  /** 패널 샘플의 폭 (px) — 이 폭을 짧은 변으로 보고 글자 크기를 줄여 그린다 */
  sampleWidth: 300,
} as const;
export type TextCorners = (typeof TEXT_STYLE_CONFIG.background.corners)[number];

/** 한 번에 고르는 모양 (Looks). color가 있으면 글자 색도 함께 정한다 — 글꼴 · 크기 · 위치는 건드리지 않는다. 이름은 짧은 영어 (번역 키). TBD */
export const TEXT_LOOK_IDS = ['clean', 'outline', 'soft-shadow', 'caption-box', 'label'] as const;
export type TextLookId = (typeof TEXT_LOOK_IDS)[number];
export type TextLookSpec = {
  name: string; color?: string;
  stroke?: { width: number; color: string }; shadow?: { color: string; blur: number; dx: number; dy: number };
  background?: { color: string; opacity: number; corners: TextCorners };
};
export const TEXT_LOOKS: Record<TextLookId, TextLookSpec> = {
  clean: { name: 'Clean' },
  outline: { name: 'Outline', stroke: { width: TEXT_STYLE_CONFIG.stroke.width.default, color: TEXT_STYLE_CONFIG.stroke.color } },
  'soft-shadow': { name: 'Soft shadow', shadow: { color: TEXT_STYLE_CONFIG.shadow.color, blur: TEXT_STYLE_CONFIG.shadow.blur.default, dx: 0, dy: TEXT_STYLE_CONFIG.shadow.offset.defaultY } },
  'caption-box': { name: 'Caption box', color: '#161616', background: { color: '#ffffff', opacity: TEXT_STYLE_CONFIG.background.opacity.default, corners: 'round' } },
  label: { name: 'Label', color: '#161616', background: { color: '#f2c94c', opacity: 1, corners: 'square' } },
};

// ── 움직임 ──
export const TEXT_ANIM_IN_OUT = ['fade', 'rise', 'pop', 'typewriter', 'slide', 'letters'] as const;
export type TextAnimPreset = (typeof TEXT_ANIM_IN_OUT)[number];
export const TEXT_ANIM_LOOP = ['float', 'pulse', 'sway'] as const;
export type TextLoopPreset = (typeof TEXT_ANIM_LOOP)[number];
/** rise · slide의 방향: In은 "어디서 오나", Out은 "어디로 가나" */
export const TEXT_ANIM_DIRS = ['below', 'above', 'left', 'right'] as const;
export type TextAnimDir = (typeof TEXT_ANIM_DIRS)[number];
/** 프리셋 이름 (번역 키) · 방향을 받는지 */
export const TEXT_ANIM_NAMES: Record<TextAnimPreset, { name: string; dir?: TextAnimDir }> = {
  fade: { name: 'Fade' }, rise: { name: 'Rise', dir: 'below' }, pop: { name: 'Pop' }, typewriter: { name: 'Typewriter' }, slide: { name: 'Slide', dir: 'left' }, letters: { name: 'Letter by letter' },
};
export const TEXT_LOOP_NAMES: Record<TextLoopPreset, string> = { float: 'Float', pulse: 'Pulse', sway: 'Sway' };

/** 슬롯 하나: 프리셋 · 길이(프레임 — 클립 길이와 따로) · rise/slide의 방향 */
export type TextAnimSlot = { preset: TextAnimPreset; frames: number; dir?: TextAnimDir };
/** Loop: 프리셋 · 한 바퀴 길이(프레임) */
export type TextLoopSlot = { preset: TextLoopPreset; cycleFrames: number };
/** 글자 클립의 움직임 (Clip.textAnim — 선택 필드). 세 칸 모두 없을 수 있다 */
export type TextAnim = { in?: TextAnimSlot; out?: TextAnimSlot; loop?: TextLoopSlot };

export const TEXT_ANIM_CONFIG = {
  /** 처음 길이 (초) · 한 슬롯은 클립 길이의 이만큼까지 (In과 Out이 겹치지 않게). TBD */
  defaultSeconds: 0.6, maxShare: 0.5, minSeconds: 0.1,
  /** 저장값의 한도 (프레임) — 검증용. 60 fps에서 30초. TBD */
  maxFrames: 1800,
  /** slide의 투명도 가속 배수 · pop의 투명도 속도 (v가 이 배수만큼 빨리 차오른다) · 글자 카드의 끝 페이드 (초). TBD */
  slideAlphaBoost: 1.5, popAlphaRate: 2, cardFadeOutSeconds: 0.3,
  /** rise · slide가 움직이는 거리 (글자 높이 em의 몇 배) · pop의 시작 크기와 넘침 · 한 글자씩의 번짐 (글자 수의 몇 글자 분) */
  distanceEm: { rise: 0.6, slide: 2.5 }, pop: { from: 0.6, overshoot: 1.70158 }, letterSpread: 3,
  /** Loop: 한 바퀴 시간 (초) · In이 끝나고 Out이 시작하기 전에만 움직이고 앞뒤 이만큼(초)에 걸쳐 서서히 커진다 · 움직임 크기 (em · 배율 · 도). TBD */
  loop: { cycle: { min: 0.4, max: 4, step: 0.1, default: 1.2 }, rampSeconds: 0.3, floatEm: 0.1, pulse: 0.05, swayDeg: 2 },
} as const;

// ── 글자 카드 ──
export const TEXT_CARD_IDS = ['title-card', 'lower-third', 'ending-card'] as const;
export type TextCardId = (typeof TEXT_CARD_IDS)[number];
/** 카드 한 줄: 연결 글자 하나 · 크기 · 굵기 · 정렬 · 모양(Looks) · 들어오는 움직임. 줄은 위에서 아래로 쌓이고 anchor 자리 기준으로 놓인다. TBD */
export type TextCardLine = {
  binding: Exclude<TextBinding, 'custom' | 'build-progress' | 'dimensions' | 'step-number'>;
  size: number; weight: 400 | 500 | 700; look: TextLookId; color?: string;
  anim: { preset: TextAnimPreset; dir?: TextAnimDir }; seconds: number;
};
export type TextCardSpec = {
  name: string; hint: string; anchor: 'bottom-center' | 'bottom-left' | 'middle-center'; align: 'left' | 'center';
  /** 줄 사이 틈 (글자 높이 em의 몇 배) */ gapEm: number;
  /** 줄마다 시작 시각을 이만큼(초) 늦춘다 */ stagger: number;
  lines: readonly TextCardLine[];
};
export const TEXT_CARDS: Record<TextCardId, TextCardSpec> = {
  'title-card': {
    name: 'Title card', hint: 'Work title · Creator', anchor: 'bottom-center', align: 'center', gapEm: 0.15, stagger: 0.2,
    lines: [
      { binding: 'title', size: 72, weight: 700, look: 'soft-shadow', anim: { preset: 'rise', dir: 'below' }, seconds: 4 },
      { binding: 'creator', size: 36, weight: 500, look: 'soft-shadow', anim: { preset: 'fade' }, seconds: 4 },
    ],
  },
  'lower-third': {
    name: 'Lower third', hint: 'Work title · Parts count', anchor: 'bottom-left', align: 'left', gapEm: 0.25, stagger: 0.15,
    lines: [
      { binding: 'title', size: 56, weight: 700, look: 'caption-box', anim: { preset: 'slide', dir: 'left' }, seconds: 4 },
      { binding: 'part-count', size: 40, weight: 700, look: 'label', anim: { preset: 'slide', dir: 'left' }, seconds: 4 },
    ],
  },
  'ending-card': {
    name: 'Ending card', hint: 'Work title · Creator · Address', anchor: 'middle-center', align: 'center', gapEm: 0.2, stagger: 0.2,
    lines: [
      { binding: 'title', size: 64, weight: 700, look: 'soft-shadow', anim: { preset: 'pop' }, seconds: 3 },
      { binding: 'creator', size: 36, weight: 500, look: 'soft-shadow', anim: { preset: 'fade' }, seconds: 3 },
      { binding: 'work-link', size: 32, weight: 500, look: 'soft-shadow', anim: { preset: 'fade' }, seconds: 3 },
    ],
  },
};
