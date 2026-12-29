// 영상 길이의 숫자 (Media Lab — 영상 길이 Auto · Target · Manual). 순수 — 웹 · 서버가 함께 읽는다 (서버 전용 import 금지).
// 영상 길이의 위쪽 끝은 여기 한 곳이다: 장면 그래프(SCENE_LIMITS.maxTotalSeconds), 내보내기(EXPORT_LIMITS.maxSeconds), 엔딩 카드가 붙는 본편 한도가 모두 이 값에서 나온다 — 어긋날 수 없다.
// 값은 사람이 정하지 않은 임시값이다 (TBD). 렌더는 사용자의 브라우저가 한다 — 한도는 서버 비용이 아니라 기기 · 파일 크기 문제라서, 길어질 때의 안내는 내보내기 화면이 한다.

import { DYA_SLUG } from './media-dynamic-assembly-config';
import { EXA_SLUG } from './media-exploded-assembly-config';
import { ASM_SLUG } from './media-assembly-config';

export const LENGTH_CONFIG = {
  placeholder: true,
  /** 영상 전체의 최대 길이 (초) — 조립 템플릿을 뺀 모든 템플릿의 한도 (main과 같다). 장면 그래프 · 내보내기가 같이 읽는다. TBD */
  maxTotalSeconds: 180,
  /**
   * 조립 템플릿(ASM_SLUG)만의 영상 최대 길이 (초). TBD (180 → 360 → 600, 2026-12-25: 면마다 하나씩 조립하는 큰 모델(1461부품 = 조립 248초)이 눌리지 않고, 조립 속도를 느리게(0.25× ~) 해도 길이에 걸려 느려지지 않게).
   * 그래도 걸리는 모델은 속도 슬라이더의 느린 쪽 끝이 올라가고 화면이 한 줄로 알린다 (assembly-speed의 asmPaceView.slowLimited). 다른 템플릿의 한도는 위 maxTotalSeconds 그대로다
   */
  assemblyMaxTotalSeconds: 600,
  /** 엔딩 카드(OUTRO_CONFIG.seconds)와 같은 3초 — 본편이 이 길이를 넘으면 엔딩 카드를 붙일 수 없다 (media-scene/outro) */
  outroSeconds: 3,
  /** 목표 길이(Target)의 빠른 선택 (초). TBD */
  targetChoices: [15, 20, 30, 60, 90],
  /** 목표 길이 직접 입력의 아래 끝 (초) — SCENE_LIMITS.minTotalSeconds와 같아야 한다 (테스트가 지킨다) */
  customMinSeconds: 3,
  /** 옛 클라이언트(길이 칩 10 · 20 · 30초)가 보내던 값. 새 프로젝트 만들기는 지금도 받는다 — 그때는 옛 방식 그대로(length 필드 없음) */
  legacyChoices: [10, 20, 30],
} as const;

/** 이 템플릿의 영상 최대 길이 (초): 조립 템플릿만 assemblyMaxTotalSeconds, 나머지는 maxTotalSeconds. slug가 없으면(템플릿 없는 프로젝트) 나머지와 같다 */
export const maxTotalSecondsFor = (slug?: string | null): number => (slug === ASM_SLUG ? LENGTH_CONFIG.assemblyMaxTotalSeconds : LENGTH_CONFIG.maxTotalSeconds);
/** 모든 템플릿을 통틀어 가장 긴 한도 (초) — 템플릿을 모르는 곳(내보내기 한도의 위쪽 끝)이 읽는다 */
export const MAX_TOTAL_SECONDS_ANY: number = Math.max(LENGTH_CONFIG.maxTotalSeconds, LENGTH_CONFIG.assemblyMaxTotalSeconds);

/** 목표 길이 직접 입력의 위 끝 (초): 엔딩 카드를 붙일 수 있는 본편 한도 (조립 템플릿 아닌 것) */
export const LENGTH_CUSTOM_MAX_SECONDS: number = LENGTH_CONFIG.maxTotalSeconds - LENGTH_CONFIG.outroSeconds;
/** 이 템플릿의 목표 길이 직접 입력의 위 끝 (초) */
export const lengthCustomMaxSecondsFor = (slug?: string | null): number => maxTotalSecondsFor(slug) - LENGTH_CONFIG.outroSeconds;

/**
 * 자기 Auto 산식(부품 수 · 조립 Step · 서브모델 · 시퀀스 · 카메라 · 속도로 길이를 정하는 것)을 가진 템플릿 slug.
 * 여기 든 템플릿만 Auto · 목표 · Full Build 변경에서 다시 만든다 (length 옵션을 읽는다). 나머지 기존 템플릿은 Auto = 고정 길이 그대로 · 목표 = setLength로 비례해 맞춘다.
 * 산식을 만든 템플릿(조립 템플릿)이 자기 slug를 여기에 더한다
 */
// 산식이 있는 템플릿은 목표 길이를 배속이 아니라 구성(그룹화 · 동시 조립 · 컷 수)으로 맞춘다. 산식이 없는 기존 템플릿은 장면을 균일하게 늘이고 줄인다 (임시).
export const AUTO_FORMULA_TEMPLATES: readonly string[] = [EXA_SLUG, DYA_SLUG, ASM_SLUG]; // Exploded Assembly · Dynamic Assembly · 조립(assembly): 모델의 조립 단위 수 · 중요도로 길이를 정한다 (media-scene/assembly-template의 assemblyLengths). 조립 템플릿이 자기 slug를 여기에 더한다 (Cinematic Assembly는 2026-12-22에 지웠다)

/** 영상 길이 설정 — ProjectSnapshot.length. 없으면 Auto와 같이 읽되 옛 프로젝트의 장면 길이는 건드리지 않는다 */
export const LENGTH_MODES = ['auto', 'target', 'manual'] as const;
export type LengthMode = (typeof LENGTH_MODES)[number];
export type ProjectLength = { mode: LengthMode; seconds?: number; fullBuild?: boolean };
