// 저장한 3D 장면으로 영상 · 카드 · 사진 만들기 (D06, STORY_3D_ENABLED): 형식 · 화면비 · 길이. 화면과 서버가 함께 쓴다 (DB 없이)
import { MAX_VIEWPOINTS, VIEWPOINT_TITLE_MAX } from './media-scene/viewpoints';
import type { MediaAspect } from './media-scene/schema';

export const REUSE_FORMATS = ['detail', 'story', 'cards', 'photo'] as const;
export type ReuseFormat = (typeof REUSE_FORMATS)[number];
/** 고를 수 있는 화면비 (첫 값이 처음 고른 것). 카드는 Media Lab의 카드 내보내기가 되는 두 가지 */
export const REUSE_ASPECTS: Record<ReuseFormat, readonly MediaAspect[]> = {
  detail: ['9:16', '1:1', '16:9'], story: ['9:16', '1:1', '16:9'], cards: ['4:5', '1:1'], photo: ['9:16', '1:1', '16:9'],
};
/** 영상에서 장면 하나가 머무는 시간 (초). TBD */
export const REUSE_HOLD_S = { detail: 3, story: 5 } as const;
/** 관람 포인트의 한도를 그대로 따른다 */
export const REUSE_SCENES_MAX = MAX_VIEWPOINTS;
export const REUSE_TITLE_MAX = VIEWPOINT_TITLE_MAX;

export type ReuseScene = { pointId: string; title: string; description: string; hidden: boolean; inTour: boolean; /** 장면 캡처. 없으면 고를 수 없다 */ image: string | null };
export type ReuseInput = {
  format: ReuseFormat; aspect: MediaAspect;
  /** 만들 순서대로 */
  pointIds: string[];
  /** 장면 id → 사본에 쓸 제목 (관람 포인트 제목이 긴 장면은 꼭) */
  titles?: Record<string, string>;
  requestId: string;
};
export type ReuseError = { error: string; code: 'NOT_FOUND' | 'BAD_INPUT' | 'LIMIT' | 'RATE_LIMITED' };
