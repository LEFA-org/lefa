// 창작자 공간(포트폴리오 · 시리즈 · 전시)의 길이 · 개수 한도. 전부 임시값(TBD — 주인이 정한다)
export const CREATOR_SPACE_LIMITS = {
  upload: { perOwner: 60, windowMs: 3_600_000 }, // 시리즈 표지 · 전시 사진 올리기 (한 사람 한 시간) TBD
  portfolio: { tagline: 80, philosophy: 2000, interests: 8, interestLength: 30, featured: 6, works: 200, firstWorks: 6, thumbs: 4, quoteLong: 120 }, // TBD (quoteLong = 이보다 긴 창작 철학은 인용문 글씨를 줄인다)
  series: { perOwner: 30, title: 80, intro: 2000, world: 4000, works: 50, workNote: 500, characters: 20, characterName: 60, characterDescription: 500, events: 40, eventWhen: 40, eventTitle: 80, eventDescription: 500, related: 6 }, // TBD (related = 작품 화면에 보여 주는 관련 시리즈 수)
  exhibition: { perOwner: 50, title: 80, venue: 120, role: 60, intro: 2000, links: 5, linkLabel: 40, linkUrl: 500, photos: 12, exhibits: 50, labelText: 500 }, // TBD
  work: { designDiffNote: 500 }, // TBD
  journal: { entries: 200, title: 80, body: 4000, memo: 2000, excerpt: 500, media: 8, upload: 60, uploadWindowMs: 3_600_000 }, // TBD (title · excerpt는 스토리 일지 블록 한도 이하여야 한다)
} as const;

// 작품의 제작 방식 · 주제 (탐색 · 검색 E01 · E02). [DB에 남는 값, 영어 문구(번역 키)]. 목록은 임시(TBD — 주인이 정한다)
export const PRODUCTION_METHODS = [['physical', 'Physical'], ['digital', 'Digital'], ['hybrid', 'Mixed']] as const;
export type ProductionMethod = (typeof PRODUCTION_METHODS)[number][0];
export const WORK_TOPICS = [['story', 'Story & expression'], ['technique', 'Building techniques'], ['world', 'World-building'], ['photo', 'Photography & staging'], ['wip', 'Work in progress'], ['view3d', '3D viewing'], ['promo', 'Promotion']] as const;
export type WorkTopic = (typeof WORK_TOPICS)[number][0];
// 탐색 · 검색의 주제 거르기(R11)에는 '홍보'를 내지 않는다 — 표현 목적(R01)으로만 고른다
export const EXPLORE_TOPICS = WORK_TOPICS.filter(([k]) => k !== 'promo');
// 검색 · 탐색의 감상 방식 (저장하지 않고 계산한다 — lib/queries/work-facets). [주소에 남는 값, 영어 문구]
export const WORK_VIEWS = [['photo', 'Photo'], ['video', 'Video'], ['tour', 'Tour'], ['3d', '3D']] as const;
export type WorkView = (typeof WORK_VIEWS)[number][0];
