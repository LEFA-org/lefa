// 기본 태그: 레고 창작품(MOC)에서 흔히 쓰는 갈래 · 소재 · 크기 · 양식. 소문자 · 숫자 · 하이픈만 (Studio의 태그 입력 규칙과 같다).
// 쓰임: 태그를 고를 때 제안, 아직 작품이 없을 때 "써 볼 태그". 실제 작품에서 모은 "인기 태그"와는 따로 보여 준다 (지어낸 인기를 말하지 않는다).
import type { CATEGORIES } from './categories';

type Category = (typeof CATEGORIES)[number];

/** 갈래 · 양식 · 크기 — 어느 분류에서나 */
export const GENERAL_TAGS = ['moc', 'original', 'diorama', 'minifig-scale', 'microscale', 'technic', 'brickheadz', 'steampunk', 'dieselpunk', 'cyberpunk', 'fantasy', 'sci-fi', 'historical', 'speed-build', 'work-in-progress'] as const;

/** 분류마다 그 분류 작품에 자주 붙는 태그 */
export const TAGS_BY_CATEGORY: Record<Category, readonly string[]> = {
  Architecture: ['architecture', 'landmark', 'skyscraper', 'bridge', 'temple', 'pyramid', 'cathedral', 'modular-building'],
  Art: ['mosaic', 'pixel-art', 'portrait', 'sculpture', 'statue', 'abstract', 'wall-art'],
  Castle: ['castle', 'medieval', 'fortress', 'knights', 'kingdom', 'siege', 'tavern'],
  Creatures: ['animal', 'dragon', 'dinosaur', 'insect', 'mythical', 'sculpture', 'wildlife'],
  Dioramas: ['diorama', 'vignette', 'landscape', 'battle', 'street-scene', 'miniland'],
  Fantasy: ['fantasy', 'wizard', 'magic', 'fairy', 'elves', 'dungeon', 'mythical'],
  Games: ['chess', 'board-game', 'arcade', 'pixel-art', 'video-game', 'puzzle', 'marble-run', 'pinball'],
  Historical: ['historical', 'ancient', 'roman', 'viking', 'samurai', 'pirates', 'world-war'],
  Mecha: ['mecha', 'robot', 'walker', 'exosuit', 'transformer', 'power-armor'],
  Minifigures: ['minifig', 'custom-minifig', 'brickheadz', 'character', 'cosplay', 'chibi'],
  Nature: ['plants', 'flowers', 'tree', 'garden', 'botanical', 'bonsai'],
  'Pop culture': ['star-wars', 'movie', 'anime', 'superhero', 'tv-series', 'video-game-art', 'pop-culture'],
  Space: ['spaceship', 'starfighter', 'space-station', 'classic-space', 'neo-classic-space', 'rover', 'lunar'],
  Technic: ['technic', 'motorized', 'pneumatic', 'gearbox', 'crane', 'supercar', 'power-functions'],
  Town: ['city', 'modular', 'street', 'house', 'shop', 'cafe', 'park'],
  Trains: ['train', 'locomotive', 'railway', 'station', 'steam-engine', 'monorail'],
  Vehicles: ['car', 'truck', 'supercar', 'motorcycle', 'aircraft', 'ship', 'tractor', 'rc'],
  Other: [],
};

/** 모든 기본 태그 (중복 없이, 일반 → 분류 순) */
export const DEFAULT_TAGS: readonly string[] = [...new Set([...GENERAL_TAGS, ...Object.values(TAGS_BY_CATEGORY).flat()])];

/** 이 분류에 맞는 제안 (분류 태그 먼저, 일반 태그가 뒤) — 이미 고른 것은 뺀다 */
export function suggestTags(category: string | undefined, chosen: readonly string[] = [], limit = 10): string[] {
  const own = (TAGS_BY_CATEGORY as Record<string, readonly string[] | undefined>)[category ?? ''] ?? [];
  const taken = new Set(chosen.map((t) => t.toLowerCase()));
  return [...new Set([...own, ...GENERAL_TAGS])].filter((t) => !taken.has(t)).slice(0, limit);
}

/** 실제로 쓰인 태그 뒤에 기본 태그를 채운다 */
export function padTags(real: readonly string[], limit: number): string[] {
  const seen = new Set(real.map((t) => t.toLowerCase()));
  return [...real, ...DEFAULT_TAGS.filter((t) => !seen.has(t))].slice(0, limit);
}
