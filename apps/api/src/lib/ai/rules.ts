// AI 판단 기준 — 화면(웹)도 같이 쓰므로 DB를 부르지 않는다
import type { ImportItemAi } from '@lefa/db';

export const AI_RULES = { sure: 0.6, unselect: 0.8, groupSure: 0.6, maxPosts: 500, imageBytes: 4 * 1024 * 1024 };
/** 확실히 레고가 아닌 글 — 화면이 고르기를 풀어 준다 (사용자가 다시 고를 수 있다) */
export const shouldUnselect = (ai: ImportItemAi | null | undefined) => ai?.lego === false && ai.confidence >= AI_RULES.unselect;
