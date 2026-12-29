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
export type Example = { id: string; format: MediaFormat; template: string | null; name: string; description: string };

const ex = (id: string, format: MediaFormat, template: string | null, name: string, description: string): Example => ({ id, format, template, name, description });
const HERO_PHOTO = ex('hero-photo', 'photo', null, '3D cover photo', 'One still of your model. Save it as PNG or JPG.');
const PHOTO = ex('cover-photo', 'photo', null, 'Hero photo', 'Crop and brighten one photo, then save it.');
const BUILD_VIDEO = ex('build-video', 'video', null, 'Cinematic build video', 'Builds the model up and ends on the finished work.');
const TURN_VIDEO = ex('turn-video', 'video', TURN_TEMPLATE, 'Turntable video', 'Turns around the finished model. No build steps needed.');
const SHOWCASE_VIDEO = ex('showcase-video', 'video', null, 'Showcase video', 'Shows your model from a few angles with its name.');
const CARDS = ex('cards', 'carousel', CAROUSEL_TEMPLATE, 'Card news', 'One page per photo, in the order you picked them.');
const CLOSEUP = ex('closeup-cards', 'carousel', CAROUSEL_TEMPLATE, 'Close-up cards', 'Cards that point at the parts worth a second look.');
const STORY_VIDEO = ex('story-video', 'video', null, 'Story video', 'Your photos in order, with a caption for each scene.');
const CLIP_VIDEO = ex('clip-video', 'video', null, 'Trim your clip', 'Cut the best part of your video and add captions.');

/** 첫 제안 + 대안 (최대 2개). 사용자가 형식을 이미 정한 진입(?kind · ?template · 작품의 목적)은 이 함수를 쓰지 않는다 — 고른 형식을 바꾸지 않는다 */
export function recommend(m: Material): Example[] {
  // 이미지는 사진 한 장 (createProject — 영상 · 음원 · 여러 장은 받지 않는다)
  if (m.model === 'none' && m.records >= 2) {
    const t = startTemplateFor(m.records)?.replace(/-/g, '_') ?? null;
    return [ex('process-video', 'video', t, 'Build process video', 'Your progress photos, oldest first. Private notes are left out.'), CARDS];
  }
  if (m.model === 'steps') return [BUILD_VIDEO, HERO_PHOTO];
  if (m.model === 'no-steps') return [HERO_PHOTO, TURN_VIDEO];
  if (m.model === 'unknown') return [SHOWCASE_VIDEO, HERO_PHOTO];
  if (m.videos > 0) return m.photos > 0 ? [STORY_VIDEO, CARDS] : [CLIP_VIDEO];
  if (m.photos === 1) return m.source === 'photos' && m.audio > 0 ? [STORY_VIDEO, CLOSEUP] : [PHOTO, CLOSEUP];
  return m.photos > 1 ? [CARDS, STORY_VIDEO] : [];
}

export type FormatBlock = { reason: string; action: 'add-photos' | 'turn-video' };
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

/** 실제 단계가 없는 모델의 조립 · 분해 영상 = 연출용 순서. steps는 buildStepsOf(model) — 모르면(null) 표시하지 않는다 */
export const stagedOrder = (s: Pick<ProjectSnapshot, 'scenes'>, steps: boolean | null): boolean =>
  steps === false && s.scenes.some((sc) => sc.animationTracks.some((a) => a.kind === 'assemble' || a.kind === 'explode'));
