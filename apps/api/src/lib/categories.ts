// 프로젝트 분류 (Studio에서 고른다) — 가입 때 묻는 관심도 이 목록에서 고른다 (Other는 관심으로는 묻지 않는다)
// 레고 창작품에서 흔한 갈래 (Other는 관심으로는 묻지 않는다). 이미 만든 프로젝트의 분류는 그대로 — 목록에 더하기만 했다
export const CATEGORIES = ['Architecture', 'Art', 'Castle', 'Creatures', 'Dioramas', 'Fantasy', 'Games', 'Historical', 'Mecha', 'Minifigures', 'Nature', 'Pop culture', 'Space', 'Technic', 'Town', 'Trains', 'Vehicles', 'Other'] as const;
export const INTEREST_CATEGORIES = CATEGORIES.filter((c) => c !== 'Other');

/** 받은 값 중 실제 분류만, 중복 없이 목록 순서대로 */
export const cleanInterests = (xs: unknown): string[] => (Array.isArray(xs) ? INTEREST_CATEGORIES.filter((c) => xs.includes(c)) : []);
