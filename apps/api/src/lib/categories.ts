// 프로젝트 분류 (Studio에서 고른다) — 가입 때 묻는 관심도 이 목록에서 고른다 (Other는 관심으로는 묻지 않는다)
export const CATEGORIES = ['Architecture', 'Castle', 'Creatures', 'Games', 'Mecha', 'Space', 'Town', 'Trains', 'Vehicles', 'Other'] as const;
export const INTEREST_CATEGORIES = CATEGORIES.filter((c) => c !== 'Other');

/** 받은 값 중 실제 분류만, 중복 없이 목록 순서대로 */
export const cleanInterests = (xs: unknown): string[] => (Array.isArray(xs) ? INTEREST_CATEGORIES.filter((c) => xs.includes(c)) : []);
