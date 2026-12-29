// Media Lab v3.1 · 만들기 화면의 추천 규칙 (IA 4절) · 형식 분류 · "연출용 순서". DB 없이 — 웹도 이 파일을 읽는다.
// 형식은 저장하지 않고 kind + template에서 유도한다 (마이그레이션 없음). 웹 투어(IA 4절 "관심 영역을 지정하면 웹 투어")는 통합 때 MEDIA_FORMATS · recommend에 더한다.
// 글은 영어 키 (ko · ja는 i18n media-v31-entry)
import { currentTemplate, type MediaProjectKind, type MediaProjectSource } from './media-project-config';
import { startTemplateFor } from './media-scene/photo-templates';
import type { ProjectSnapshot } from './media-scene/schema';

export const MEDIA_FORMATS = ['video', 'photo', 'carousel'] as const;
export type MediaFormat = (typeof MEDIA_FORMATS)[number];
export const isMediaFormat = (v: unknown): v is MediaFormat => typeof v === 'string' && (MEDIA_FORMATS as readonly string[]).includes(v);
export const FORMAT_LABEL: Record<MediaFormat, string> = { video: 'Video', photo: 'Photo', carousel: 'Card news' };
/** 카드뉴스 = 사진 캐러셀 템플릿 (만드는 종류는 video) */
export const CAROUSEL_TEMPLATE = 'photo_carousel';
/** 회전 영상 = Model Tour (조립 단계 없이도 만든다) */
export const TURN_TEMPLATE = 'hero_reveal';
export const formatOf = (p: { kind: MediaProjectKind; template: string }): MediaFormat =>
  p.kind === 'image' ? 'photo' : currentTemplate(p.template) === CAROUSEL_TEMPLATE ? 'carousel' : 'video';

/** 고른 자료. photos = 사진 수(작품은 사진 · 동영상), records = 제작 기록 사진 수, model의 'unknown' = 단계가 있는지 아직 모른다(올린 파일 · 샘플 · 변환 중) */
export type Material = {
  source: MediaProjectSource;
  model: 'none' | 'steps' | 'no-steps' | 'unknown';
  photos: number; videos: number; audio: number; records: number;
};
/** 형식 + 웹 투어 (웹 투어는 작업의 종류가 아니라 게시 블록이라 formatOf · 거르기에는 없다) */
export type EntryFormat = MediaFormat | 'tour';
/** 웹 투어 작업 만들기가 이어졌는지. 통합(웹 투어 갈래) 때 true로 바꾸고 NewProject의 openTour를 잇는다. false인 동안 카드는 보이되 누를 수 없다 */
export const WEB_TOUR_READY: boolean = false;

/** short = 휴대폰 카드의 한 줄, meta = 데스크톱 카드 아래의 한 줄 */
export type Example = { id: string; format: EntryFormat; template: string | null; name: string; description: string; short: string; meta: string };

const ex = (id: string, format: EntryFormat, template: string | null, name: string, description: string, short: string, meta: string): Example => ({ id, format, template, name, description, short, meta });
const HERO_PHOTO = ex('hero-photo', 'photo', null, '3D cover photo', 'One still of your model, saved as a single picture.', 'One still of your model', 'JPG · PNG');
const PHOTO = ex('cover-photo', 'photo', null, 'Cover photo', 'Crop it, fix the brightness and get one picture.', 'Crop and brighten it', 'JPG · PNG');
const TOUR = ex('web-tour', 'tour', null, 'Web tour', 'Mark the places you want to show, and visitors can tap them.', 'Mark places people can tap', 'Goes on the work page');
const BUILD_VIDEO = ex('build-video', 'video', null, 'Cinematic build video', 'Builds the model up and ends on the finished work.', 'Builds up to the finished work', 'MP4');
const TURN_VIDEO = ex('turn-video', 'video', TURN_TEMPLATE, 'Turntable video', 'Turns around the finished model. No build steps needed.', 'Turns around the model', 'MP4');
const SHOWCASE_VIDEO = ex('showcase-video', 'video', null, 'Showcase video', 'Shows your model from a few angles with its name.', 'Shows it from a few angles', 'MP4');
const CARDS = ex('cards', 'carousel', CAROUSEL_TEMPLATE, 'Card news', 'One page per photo, in the order you picked them.', 'One page per photo', '4:5 · 1:1');
const STORY_VIDEO = ex('story-video', 'video', null, 'Story video', 'Your photos in order, with a caption for each scene.', 'Your photos in order', 'MP4');
const CLIP_VIDEO = ex('clip-video', 'video', null, 'Trim your clip', 'Cut the best part of your video and add captions.', 'Cut the best part', 'MP4');

/** 첫 제안 + 대안 (최대 2개). 사용자가 형식을 이미 정한 진입(?kind · ?template · 작품의 목적)은 이 함수를 쓰지 않는다 — 고른 형식을 바꾸지 않는다 */
export function recommend(m: Material): Example[] {
  // 이미지는 사진 한 장 (createProject — 영상 · 음원 · 여러 장은 받지 않는다)
  if (m.model === 'none' && m.records >= 2) {
    const t = startTemplateFor(m.records)?.replace(/-/g, '_') ?? null;
    return [ex('process-video', 'video', t, 'Build process video', 'Your progress photos, oldest first. Private notes are left out.', 'Your progress photos in order', 'MP4'), CARDS];
  }
  if (m.model === 'steps') return [BUILD_VIDEO, HERO_PHOTO];
  if (m.model === 'no-steps') return [HERO_PHOTO, TURN_VIDEO];
  if (m.model === 'unknown') return [SHOWCASE_VIDEO, HERO_PHOTO];
  if (m.videos > 0) return m.photos > 0 ? [STORY_VIDEO, CARDS] : [CLIP_VIDEO];
  if (m.photos === 1) return m.source === 'photos' && m.audio > 0 ? [STORY_VIDEO, TOUR] : [PHOTO, TOUR];
  return m.photos > 1 ? [CARDS, STORY_VIDEO] : [];
}

export type FixAction = 'add-photos' | 'add-model' | 'turn-video';
export type FormatBlock = { reason: string; action: FixAction };
export const FIX_LABEL: Record<FixAction, string> = { 'add-photos': 'Add photos', 'add-model': 'Upload a model', 'turn-video': 'Make a turntable video' };
/** 그 형식에 필요한 자료가 없으면 이유와 해결 동작 (한 줄). 만들 수 있으면 null */
export function formatBlock(format: MediaFormat, m: Material): FormatBlock | null {
  if (format === 'carousel' && m.photos === 0) return { reason: 'Card news needs photos.', action: 'add-photos' };
  if (format === 'photo' && m.source === 'photos' && (m.photos !== 1 || m.videos > 0 || m.audio > 0)) return { reason: 'A photo starts from exactly one picture.', action: 'add-photos' };
  if (format === 'photo' && m.model === 'none' && m.photos === 0) return { reason: 'A photo needs a picture or a 3D model.', action: 'add-photos' };
  return null;
}
/** 조립 순서가 없는 모델: 조립 영상 대신 회전 영상을 권한다 */
export const missingSteps = (m: Material): (FormatBlock & { action: 'turn-video' }) | null =>
  m.model === 'no-steps' ? { reason: 'This model has no build steps.', action: 'turn-video' } : null;

/** "모든 형식"의 한 줄. aspect = 처음 화면비, keywords = 검색어(영어 키 — 화면이 번역해 찾는다), soon = 아직 이어지지 않음 */
export type FormatItem = { id: string; format: EntryFormat; template: string | null; aspect: '9:16' | '16:9' | '4:5'; name: string; sub: string; keywords: string; block: FormatBlock | null; soon?: boolean };

/** 모든 형식 (영상 · 사진 · 카드뉴스 · 웹 투어). loops = 반복 영상 템플릿을 쓸 수 있는지 (MEDIA_TEMPLATES_V3) */
export function formatCatalog(m: Material, o: { loops: boolean }): { format: EntryFormat; items: FormatItem[] }[] {
  const model = m.model !== 'none';
  const item = (format: EntryFormat, id: string, name: string, sub: string, keywords: string, x: Partial<FormatItem> = {}): FormatItem =>
    ({ id, format, template: null, aspect: format === 'video' ? '9:16' : '4:5', name, sub, keywords, block: format === 'tour' ? null : formatBlock(format, m), ...x });
  const needsModel: FormatBlock = { reason: 'Needs a 3D model.', action: 'add-model' };
  const noVisual: FormatBlock | null = m.photos + m.videos === 0 ? { reason: 'Needs photos', action: 'add-photos' } : null;
  return [
    { format: 'video', items: [
      item('video', 'story', 'Story video', 'Zooms into your photos one by one', 'Reels, Shorts, TikTok', { block: noVisual, template: m.photos === 1 && m.videos === 0 ? 'detail_reveal' : null }),
      item('video', 'showcase', 'Show the finished work', 'Moves closer slowly', 'Reels, Shorts, TikTok', { template: model ? TURN_TEMPLATE : null }),
      ...(o.loops ? [item('video', 'loop', 'Looping video', 'Repeats without a break', 'Reels, loop, GIF', { template: 'infinite_loop', block: model ? null : needsModel })] : []),
      item('video', 'assembly', 'Assembly video', 'Builds the model up', 'Reels, assembly, build', { block: !model ? needsModel : m.model === 'no-steps' ? { reason: 'This model has no build steps.', action: 'turn-video' } : null }),
    ] },
    { format: 'photo', items: [
      item('photo', 'cover', 'Cover photo', 'For work cards and the first screen', 'Poster, thumbnail'),
      item('photo', 'reel-cover', 'Reels cover', '9:16', 'Reels, Shorts, poster', { aspect: '9:16' }),
      item('photo', 'thumbnail', 'Thumbnail', '16:9', 'YouTube, thumbnail', { aspect: '16:9' }),
    ] },
    { format: 'carousel', items: [
      item('carousel', 'cards', 'Whole and details', '4:5 · 1:1', 'Carousel, slides', { template: CAROUSEL_TEMPLATE }),
    ] },
    { format: 'tour', items: [
      item('tour', 'tour', 'Viewpoint tour', 'Visitors tap the numbers to look around', 'Web tour, interactive', { soon: !WEB_TOUR_READY }),
    ] },
  ];
}

/** 실제 단계가 없는 모델의 조립 · 분해 영상 = 연출용 순서. steps는 buildStepsOf(model) — 모르면(null) 표시하지 않는다 */
export const stagedOrder = (s: Pick<ProjectSnapshot, 'scenes'>, steps: boolean | null): boolean =>
  steps === false && s.scenes.some((sc) => sc.animationTracks.some((a) => a.kind === 'assemble' || a.kind === 'explode'));
