// Media Lab v2 프로젝트의 고정값 · 입력 정리 (slice 1, DB 없이 — 웹도 이 파일을 읽는다)
// 새 프로젝트는 템플릿 하나로 시작한다 (기본 Cinematic Reveal, 템플릿 화면에서 골라 오면 그것). 바꾸는 곳은 편집기 갤러리다 — DB에는 slug만 저장한다
// 값은 packages/db 스키마의 CHECK와 같다 (웹 번들에 DB 패키지를 넣지 않으려고 여기 다시 적는다)
export const PROJECT_ASPECTS = ['9:16', '16:9', '1:1', '4:5'] as const;
export type MediaProjectAspect = (typeof PROJECT_ASPECTS)[number];
export type MediaProjectStatus = 'draft' | 'ready' | 'archived';
export type MediaProjectSource = 'work' | 'upload' | 'photos' | 'sample';

import { TEMPLATE_ALIASES } from './media-scene/template-aliases';
import { columnTemplates, firstOfFamily } from './media-scene/template-registry';
import { SCENE_LIMITS } from './media-scene/schema';
import { templateOwnLengthS, WIZARD_DEFAULT_LENGTH_S } from './media-cinematic-config';
import { LENGTH_CONFIG } from './media-length-config';
import { phoneFormatRefusal, refusedName } from './media-physical-config';

type MediaPurpose = 'showcase' | 'build' | 'instructions' | 'technical' | 'blank';
/** 목적(템플릿의 종류) → 템플릿 (기본 템플릿 + 빈 프로젝트). 템플릿 통합(A)으로 Satisfying Build · Technical Showcase Light는 쇼케이스로 합쳤다 — 옛 slug는 currentTemplate */
export const TEMPLATES: Record<'showcase' | 'blank', { slug: string; name: string }> = {
  showcase: firstOfFamily('showcase'), // 등록부(media-scene/template-registry)에서 — cinematic_reveal
  blank: { slug: 'blank', name: 'Blank' },
};
/**
 * 디렉터 레시피 템플릿 (영상 연출 3.2 — media-scene/director): 템플릿 화면의 "Use this template"으로 고른다.
 * 템플릿 통합 B: Detail Shorts · Gallery Walk는 모델 투어(hero_reveal — 화면 이름 Model Tour)에 합쳤다 — 옛 slug는 currentTemplate
 */
export const DIRECTOR_TEMPLATES: Record<string, { purpose: Exclude<MediaPurpose, 'blank'>; name: string }> = columnTemplates('director'); // hero_reveal · assembly_preview (등록부에서)
/** 사진 템플릿 (실물 창작자 P1 — media-scene/photo-templates): 3D 모델 없이 작품의 Build Log 사진으로. 새 프로젝트의 "Make a progress video"가 고른다 */
export const PHOTO_TEMPLATES: Record<string, { purpose: Exclude<MediaPurpose, 'blank'>; name: string }> = columnTemplates('photo'); // build_timelapse … photo_carousel (등록부에서)
/** 전용 장면 엔진 3D 템플릿 (템플릿 개편 — media-scene/exploded 같은 것): exploded_view … 모델이 있어야 한다. 디렉터 레시피가 아니다 */
export const ENGINE_TEMPLATES: Record<string, { purpose: Exclude<MediaPurpose, 'blank'>; name: string }> = columnTemplates('engine');
/** 영상 프리셋 (시안 7-10): 프리셋 고르는 화면에서만 만든다 — 템플릿 등록부(편집기 갤러리 · 공개 화면)에는 없다. 장면은 media-scene/film */
export const PRESET_TEMPLATES: Record<string, { purpose: Exclude<MediaPurpose, 'blank'>; name: string }> = {
  exhibition_film: { purpose: 'showcase', name: 'Exhibition film' }, story_cinematic: { purpose: 'showcase', name: 'Story' }, build_documentary: { purpose: 'build', name: 'Build documentary' },
};
/** 새 프로젝트의 기본 템플릿 (고르지 않았을 때) */
export const DEFAULT_TEMPLATE = TEMPLATES.showcase.slug;
/**
 * 저장된 · 주소의 템플릿 slug(밑줄형 또는 하이픈형)를 지금 slug(밑줄형)로: 지운 템플릿은 옮겨 간 것 (별칭표는 media-scene TEMPLATE_ALIASES 한 곳).
 * 그 밖의 것은 밑줄형으로만 바꾼다 — 모르는 slug인지는 templateOf · isTemplateSlug가 본다
 */
export const currentTemplate = (slug: string): string => {
  const h = slug.replace(/_/g, '-');
  return (Object.hasOwn(TEMPLATE_ALIASES, h) ? TEMPLATE_ALIASES[h as keyof typeof TEMPLATE_ALIASES] : h).replace(/-/g, '_');
};
/** 프로젝트 열의 slug → 템플릿 (옛 slug는 옮겨 간 템플릿 — 옛 프로젝트가 빈 프로젝트(Advanced)로 열리지 않게). 모르는 것은 blank */
export const templateOf = (raw: string) => {
  const slug = currentTemplate(raw);
  const p = (Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).find((k) => TEMPLATES[k].slug === slug);
  if (p) return { purpose: p, ...TEMPLATES[p] };
  const d = Object.hasOwn(DIRECTOR_TEMPLATES, slug) ? DIRECTOR_TEMPLATES[slug]! : Object.hasOwn(PHOTO_TEMPLATES, slug) ? PHOTO_TEMPLATES[slug]! : Object.hasOwn(ENGINE_TEMPLATES, slug) ? ENGINE_TEMPLATES[slug]! : Object.hasOwn(PRESET_TEMPLATES, slug) ? PRESET_TEMPLATES[slug]! : null;
  return d ? { slug, ...d } : { purpose: 'blank' as const, ...TEMPLATES.blank };
};

/** 프로젝트를 여는 편집기 (DB media_projects.mode CHECK와 같다). null = 예전 프로젝트 */
export const PROJECT_MODES = ['quick', 'advanced'] as const;
export type MediaProjectMode = (typeof PROJECT_MODES)[number];
export const isProjectMode = (v: unknown): v is MediaProjectMode => typeof v === 'string' && (PROJECT_MODES as readonly string[]).includes(v);
/** 새 프로젝트의 편집기: 템플릿으로 시작하면 Quick, 빈 프로젝트는 Advanced */
export const startMode = (template: string): MediaProjectMode => (templateOf(template).purpose === 'blank' ? 'advanced' : 'quick');
/** 열 편집기: 저장한 mode, 없으면(예전 프로젝트) 템플릿 규칙 */
export const projectMode = (p: { mode: MediaProjectMode | null; template: string }): MediaProjectMode => p.mode ?? startMode(p.template);
/** 편집기 주소: /studio/media/projects/:id/quick | /edit */
/** 영상 프리셋 작업은 결과 화면(자막 확인 · 날짜)에서 이어 한다 */
export const editorHref = (p: { id: string; mode: MediaProjectMode | null; template: string }) => `/studio/media/projects/${p.id}/${Object.hasOwn(PRESET_TEMPLATES, p.template) ? 'film' : projectMode(p) === 'quick' ? 'quick' : 'edit'}`;

/** 프로젝트 종류 (DB media_projects.kind CHECK와 같다). image = 정지 한 컷(PNG · JPG), video = 나머지 전부. 만든 뒤에는 바꾸지 않는다 */
export const PROJECT_KINDS = ['image', 'video'] as const;
export type MediaProjectKind = (typeof PROJECT_KINDS)[number];
export const isProjectKind = (v: unknown): v is MediaProjectKind => typeof v === 'string' && (PROJECT_KINDS as readonly string[]).includes(v);
/**
 * 이미지 프로젝트의 길이(초): 장면 그래프에는 길이가 있어야 해서(프로젝트 3초 이상) 최소 길이로 둔다 — 화면에는 길이가 나오지 않는다.
 * 저장 때 스냅샷에서 다시 계산하는 duration_s와 같은 값이다
 */
export const STILL_SECONDS = SCENE_LIMITS.minTotalSeconds;
/** 이미지의 처음 화면비 (사람이 정한 값 — Instagram 피드). 마법사 Setup이 이것을 골라 둔다 */
export const IMAGE_ASPECT: MediaProjectAspect = '4:5';

/** 옛 클라이언트(마법사 길이 칩)가 보내던 길이 — 새 마법사에는 길이 선택이 없다 (길이는 템플릿에 맞춰 Auto로 정해진다). API는 지금도 받는다 */
export const PROJECT_DURATIONS: readonly number[] = LENGTH_CONFIG.legacyChoices;
/** 새 프로젝트의 처음 길이 (초): 길이를 보내지 않으면 템플릿이 따로 가진 길이(Cinematic 18초), 없으면 20초. 이 길이면 스냅샷은 length Auto로 만든다 (media-project-save) */
export const startLengthS = (template: string): number => templateOwnLengthS(template) ?? WIZARD_DEFAULT_LENGTH_S;
export const TITLE_MAX = 120;
/** 사진 · 동영상으로 시작할 때 한 번에 받는 파일 수 (크기 한도는 lib/media: 사진 20 MB · 동영상 100 MB) */
export const PHOTOS_MAX = 20;
/** 음원 (새 프로젝트의 파일 고르기 · Audio 패널 · 개요의 Add files): 파일 하나의 크기 · 한 프로젝트에 둘 수 있는 수. TBD — 사람이 정하지 않은 임시값 */
export const AUDIO_MAX_MB = 25;
export const AUDIO_MAX_BYTES = AUDIO_MAX_MB * 1024 * 1024;
export const AUDIO_PER_PROJECT = 10;
/** 받는 음원: 확장자 · 브라우저가 보낸 MIME · 파일 머리 셋 다 맞아야 한다 (서버 lib/audio-file) */
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus'] as const;
/** 파일 고르기의 accept (확장자 + 흔한 MIME) */
export const AUDIO_ACCEPT = [...AUDIO_EXTENSIONS.map((e) => `.${e}`), 'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/opus'].join(',');
/** 형식 · 크기 안내 (화면은 {mb} · {n}을 채운다) */
export const AUDIO_NOTE = 'MP3, M4A, WAV or OGG music files up to {mb} MB. Up to {n} in a project.';
/** 음원 수 한도에 닿았을 때 (화면은 {n}을 채운다) */
export const AUDIO_FULL = 'A project can have up to {n} music files. Remove one from the project first.';
const extOf = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
/** 음원으로 다룰 파일인지 (확장자나 MIME으로 — 정말 음원인지는 서버가 파일 머리로 본다) */
export const isAudioFile = (f: { name: string; type: string }) => f.type.startsWith('audio/') || (AUDIO_EXTENSIONS as readonly string[]).includes(extOf(f.name));

/** 한 사람이 가질 수 있는 프로젝트 수 (만들기 · 복제 · "Keep mine as a copy"가 막는다). 내 Media 목록도 이만큼 보인다 */
export const PROJECTS_MAX = 100;
/** 그 한도에 닿았을 때 (화면은 {n}을 채운다) */
export const PROJECTS_FULL = 'You’ve reached the limit of {n} projects. Delete one to make a new one.';

// ── 모델 파일 올리기 (새 프로젝트 "Upload a model" · 개요 "Add a 3D model"). 파일은 숨은 비공개 초안 작품(projects.origin 'media_lab')의 첫 버전이 된다
/** 받는 확장자 — Studio 업로드와 같은 변환기. 화면에는 BrickLink Studio(.io) · LDraw(.ldr, .mpd)로 쓴다 */
export const MODEL_EXTENSIONS = ['.io', '.ldr', '.mpd'] as const;
/** 모델 파일 크기 한도 — Studio 업로드와 같다 ("up to 64 MB") */
export const MODEL_MAX_BYTES = 64 * 1024 * 1024;
/** Media Lab에서 올린 모델이 동시에 변환을 기다릴 수 있는 수 (Studio의 버전 한도 5와 별도로, 그 안에서) */
export const UPLOADS_CONVERTING_MAX = 2;
export const MODEL_TYPE_ERROR = 'Use a BrickLink Studio (.io) or LDraw (.ldr, .mpd) file.';
export const MODEL_SIZE_ERROR = 'Model files can be up to 64 MB.';
export const MODEL_CONTENT_ERROR = 'This file doesn’t look like a BrickLink Studio or LDraw model. Save it again from Studio or your LDraw editor and try again.';

/** 이름 · 크기만으로 받을 수 있는지 (고를 때 화면이, 받을 때 서버가 같은 규칙으로). 쓸 수 있으면 null */
export function modelFileError(f: { name: string; size: number }): string | null {
  if (!f.size) return 'This file is empty.';
  const ext = /\.[^.]+$/.exec(f.name.toLowerCase())?.[0] ?? '';
  if (!(MODEL_EXTENSIONS as readonly string[]).includes(ext)) return MODEL_TYPE_ERROR;
  if (f.size > MODEL_MAX_BYTES) return MODEL_SIZE_ERROR;
  return null;
}

/** 파일 머리로 형식 확인: .io는 ZIP(PK), .ldr · .mpd는 글(앞 64 KB에 NUL이 없다). 다른 파일의 이름만 바꾼 것을 변환 전에 걸러 낸다 */
export function modelContentError(name: string, head: Uint8Array): string | null {
  if (name.toLowerCase().endsWith('.io')) return head[0] === 0x50 && head[1] === 0x4b ? null : MODEL_CONTENT_ERROR;
  return head.subarray(0, 64 * 1024).includes(0) ? MODEL_CONTENT_ERROR : null;
}

/** 파일 이름 → 숨은 작품 · 모델 이름: 확장자를 빼고 공백을 정리한다 ("steam elephant v2.io" → "steam elephant v2") */
export function modelTitle(fileName: string): string {
  const s = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, TITLE_MAX) || 'Uploaded model';
}

// ── 새 프로젝트를 만든 뒤 가는 곳 · 파일 확인(/check)에서 편집기로 저절로 넘어가는 조건 (화면은 이 두 함수만 따른다)
/** 모델이 있는 출발점(작품의 모델 · 올린 모델 파일 · 샘플)은 파일 확인에서 진행을 보고 경고를 본다. 사진 · 동영상만이면 바로 편집기 */
export function newProjectLanding(source: MediaProjectSource, workModel: string | null): 'check' | 'edit' {
  return source === 'upload' || source === 'sample' || (source === 'work' && !!workModel && workModel !== 'none') ? 'check' : 'edit';
}
/** 파일 확인에서 편집기로 저절로 넘어가는가: 새 프로젝트에서 왔고(?auto=1) 모델을 다 읽었고 알릴 것(경고 · 못 담은 파일)이 없을 때만 */
export const checkAutoContinues = (c: { auto: boolean; state: string | null; notes: number; failedFiles: number }) => c.auto && c.state === 'ready' && c.notes === 0 && c.failedFiles === 0;

// ── 파일 확인 화면 (MLS03a): 변환 단계 · 다시 읽기 간격
/** 변환 중 다시 읽기: 3초에서 시작해 1.5배씩, 15초까지 (느린 워커에 요청을 쌓지 않게) */
export const CHECK_POLL = { firstMs: 3000, factor: 1.5, maxMs: 15_000 } as const;
/** 이보다 오래 변환 중이면 "오래 걸린다"고 말한다 */
export const SLOW_CONVERSION_MS = 3 * 60_000;
export const slowConversion = (since: string | null, now: number) => !!since && now - new Date(since).getTime() > SLOW_CONVERSION_MS;
type Stage = 'parse' | 'convert' | 'map' | 'preview' | 'publish';
/** 워커의 변환 단계(revisions.progress.stage: parse → convert → map → preview → publish)를 화면의 세 줄로: 다 된 것 · 지금(퍼센트) · 남은 것 */
export function convertSteps(stage: string | null, pct: number): { label: string; state: 'done' | 'now' | 'next'; pct: number }[] {
  const rows: [string, Stage[]][] = [['Read and check file', ['parse']], ['Build 3D view', ['convert']], ['Match parts', ['map', 'preview', 'publish']]];
  const at = Math.max(0, rows.findIndex(([, s]) => (s as string[]).includes(stage ?? 'parse')));
  return rows.map(([label], i) => ({ label, state: i < at ? 'done' : i === at ? 'now' : 'next', pct: i === at ? Math.max(0, Math.min(100, Math.round(pct))) : i < at ? 100 : 0 }));
}

export const isProjectAspect = (v: unknown): v is MediaProjectAspect => typeof v === 'string' && (PROJECT_ASPECTS as readonly string[]).includes(v);
/** 만들 수 있는 템플릿 slug (기본 템플릿 · 빈 프로젝트 · 디렉터 레시피 — 지금 slug만. 영상 프리셋은 createFilm으로만 만든다. 옛 slug는 currentTemplate로 먼저 바꾼다) */
export const isTemplateSlug = (v: unknown): v is string => typeof v === 'string' && (Object.hasOwn(DIRECTOR_TEMPLATES, v) || Object.hasOwn(PHOTO_TEMPLATES, v) || Object.hasOwn(ENGINE_TEMPLATES, v) || Object.values(TEMPLATES).some((x) => x.slug === v));

/** 이름: 앞뒤 공백 · 줄바꿈 · 제어 문자(NUL은 DB가 받지 않는다)를 정리하고 길이를 본다. 쓸 수 없으면 null */
export function cleanTitle(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s && s.length <= TITLE_MAX ? s : null;
}

/** 복제한 프로젝트의 이름: "<이름> (copy)" — 길면 앞을 줄인다. suffix = 화면 언어의 꼬리(웹 t(' (copy)'), 예: " (사본)"). 쓸 수 없으면 영어 */
export function copyTitle(title: string, suffix?: unknown): string {
  const s = typeof suffix === 'string' ? suffix.replace(/\s+/g, ' ') : '';
  const tail = s.trim() && s.length <= 20 ? s : ' (copy)';
  return title.length + tail.length <= TITLE_MAX ? `${title}${tail}` : `${title.slice(0, TITLE_MAX - tail.length - 1)}…${tail}`;
}

/** brandId: 마지막 단계의 "Use a saved kit" (내 브랜드 프리셋, 고르지 않으면 없음) */
export type CreateInput = { source: unknown; workId?: unknown; sampleId?: unknown; aspect: unknown; duration?: unknown; title: unknown; brandId?: unknown;
  /** 'image' | 'video'. 없으면 video (옛 클라이언트 · 이미 열려 있던 화면), 있는데 모르는 값이면 거절한다. image는 duration · template · buildLog를 받지 않는다 (길이는 STILL_SECONDS, 템플릿은 blank) */
  kind?: unknown;
  /** 시작 템플릿 (TEMPLATES · DIRECTOR_TEMPLATES의 slug). 없으면 DEFAULT_TEMPLATE */
  template?: unknown;
  /**
   * 작품에서 시작할 때(source 'work') Build Log 사진 (실물 창작자 P1): 고른 사진의 media id 목록(글 날짜순으로 담긴다) 또는 'all'(한도까지 전부). 없으면 예전처럼 작품 사진.
   * 있으면 작품 사진 대신 이 사진들을 담는다 — 같은 media를 가리키고 글 날짜가 meta.date로 간다
   */
  buildLog?: unknown;
  /**
   * 작품에서 들어왔을 때(source 'work', Studio IA v2 S6): 고른 작품 사진의 media id 목록 · 들어온 길 {intent, origin}. 정리는 media-entry-config(cleanMediaIds · cleanEntry),
   * 사진이 그 작품 갤러리의 사진 · 동영상인지는 createProject가 다시 본다 (아닌 것은 버린다). buildLog가 있으면 사진은 그것이 먼저
   */
  mediaIds?: unknown; entry?: unknown;
  /** @deprecated 목적 단계를 없앴다. 화면을 새로 받지 못한 옛 클라이언트가 보내는 값만 받아(template이 없을 때 그 목적의 기본 템플릿으로) 잇는다. 1~2번 배포 뒤 지운다 */
  purpose?: unknown };
export type CleanCreate = { kind: MediaProjectKind; source: 'work' | 'upload' | 'photos' | 'sample'; workId: string | null; sampleId: string | null; template: string; aspect: MediaProjectAspect; durationS: number; title: string; brandId: string | null; buildLog?: string[] | 'all' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 새 프로젝트 입력 정리. 모르는 값은 받지 않는다(기본값으로 바꾸지 않는다) — 화면이 고른 것과 다른 것이 저장되지 않게 */
export function cleanCreate(raw: CreateInput | null | undefined): { ok: true; input: CleanCreate } | { error: string } {
  const r = raw ?? ({} as CreateInput);
  if (r.source !== 'work' && r.source !== 'upload' && r.source !== 'photos' && r.source !== 'sample') return { error: 'Choose what to start from.' };
  const workId = r.source === 'work' ? (typeof r.workId === 'string' && UUID.test(r.workId) ? r.workId : null) : null;
  if (r.source === 'work' && !workId) return { error: 'Choose a work.' };
  const sampleId = r.source === 'sample' ? (typeof r.sampleId === 'string' && UUID.test(r.sampleId) ? r.sampleId : null) : null;
  if (r.source === 'sample' && !sampleId) return { error: 'Choose a sample.' };
  if (!isProjectAspect(r.aspect)) return { error: 'Choose an aspect ratio.' };
  if (r.kind != null && !isProjectKind(r.kind)) return { error: 'Choose an image or a video.' };
  const kind: MediaProjectKind = r.kind === 'image' ? 'image' : 'video';
  const title = cleanTitle(r.title);
  if (!title) return { error: `Give the project a name (up to ${TITLE_MAX} characters).` };
  if (r.brandId != null && !(typeof r.brandId === 'string' && UUID.test(r.brandId))) return { error: 'That saved kit wasn’t found.' };
  const brandId = typeof r.brandId === 'string' ? r.brandId : null;
  // Build Log 사진: 작품에서 시작할 때만, 'all' 또는 media id 목록 (모양이 틀리면 받지 않는다 — 다른 것이 담기지 않게)
  const log = r.buildLog;
  if (log != null && log !== 'all' && !(Array.isArray(log) && log.every((v) => typeof v === 'string' && UUID.test(v)))) return { error: 'Choose photos from your Build Log.' };
  const buildLog = kind === 'video' && r.source === 'work' && log != null ? (log === 'all' ? ('all' as const) : (log as string[])) : null; // Build Log는 영상 전용
  // template이 없고 옛 클라이언트의 purpose만 있으면 그 목적의 템플릿 (지운 build · technical 목적은 쇼케이스 — 템플릿 통합 A)
  const legacy = typeof r.purpose === 'string' ? (Object.hasOwn(TEMPLATES, r.purpose) ? TEMPLATES[r.purpose as keyof typeof TEMPLATES].slug : r.purpose === 'instructions' || r.purpose === 'build' || r.purpose === 'technical' ? DEFAULT_TEMPLATE : null) : null;
  // 옛 slug(지운 템플릿 — 옛 "Use template" 주소)는 옮겨 간 템플릿으로 만든다
  const asked = typeof r.template === 'string' ? currentTemplate(r.template) : r.template;
  // 이미지는 템플릿이 없다 (영상 템플릿은 전부 길이 · 전환 · 움직임을 가진다) — 빈 프로젝트 slug로 고정
  const template = kind === 'image' ? TEMPLATES.blank.slug : asked == null ? legacy ?? DEFAULT_TEMPLATE : isTemplateSlug(asked) ? asked : null;
  if (!template) return { error: 'That template isn’t available.' };
  // 길이는 고르지 않는다 (보내지 않으면 템플릿의 길이 — Auto). 옛 클라이언트가 보내는 10 · 20 · 30초와 이 템플릿이 따로 가진 길이(Cinematic 18초)는 받고, 그 밖의 값은 받지 않는다
  const own = templateOwnLengthS(template);
  if (kind === 'video' && r.duration != null && (typeof r.duration !== 'number' || !([...PROJECT_DURATIONS, ...(own ? [own] : [])] as readonly number[]).includes(r.duration))) return { error: 'Choose a length.' };
  return { ok: true, input: { kind, source: r.source, workId, sampleId, template, aspect: r.aspect, durationS: kind === 'image' ? STILL_SECONDS : typeof r.duration === 'number' ? r.duration : startLengthS(template), title, brandId, ...(buildLog ? { buildLog } : {}) } };
}

export const PROJECT_SORTS = ['edited', 'created', 'name'] as const;
export type ProjectSort = (typeof PROJECT_SORTS)[number];
export const isProjectSort = (v: unknown): v is ProjectSort => typeof v === 'string' && (PROJECT_SORTS as readonly string[]).includes(v);

// ── 만든 뒤에 파일 더하기 (ML-004 · API-04 · N4.4d): 개요의 "Add files" · 편집기 Media 서랍 "Upload" · Quick의 "+" · 로고.
// 새 프로젝트와 같은 확인 — 확장자 · 브라우저가 보낸 MIME · 파일 머리(서버 lib/media) 셋 다, 크기 한도(사진 20 MB · 영상 100 MB), 같은 올리기 횟수 한도.
// 종류마다 규칙을 하나씩 둔다 — 음원도 같은 표에 (크기 AUDIO_MAX_MB · 프로젝트당 AUDIO_PER_PROJECT, 머리 확인은 lib/audio-file). 모델 파일은 각자의 동작(addMediaProjectModel)
export type UploadKind = 'image' | 'video' | 'audio';
export const UPLOAD_RULES: Record<UploadKind, { ext: readonly string[]; mime: string; maxMB: number }> = {
  image: { ext: ['jpg', 'jpeg', 'png', 'webp', 'gif'], mime: 'image/', maxMB: 20 },
  video: { ext: ['mp4', 'm4v', 'mov', 'webm'], mime: 'video/', maxMB: 100 },
  audio: { ext: AUDIO_EXTENSIONS, mime: 'audio/', maxMB: AUDIO_MAX_MB },
};
/** 장면이 될 수 있는 것 (편집기 Media 서랍 · Quick "+"가 받는 것) */
export const VISUAL_KINDS: readonly UploadKind[] = ['image', 'video'];
/** 한 프로젝트에 둘 수 있는 수 (작품에서 가져온 것 · 처음에 올린 것까지). TBD — 사람이 정하지 않은 임시값 */
export const ASSETS_PER_PROJECT: Record<UploadKind, number> = { image: 40, video: 20, audio: AUDIO_PER_PROJECT };
/** 파일 고르기의 accept (여러 종류면 이어 붙인다) */
export const UPLOAD_ACCEPT: Record<UploadKind, string> = {
  image: '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif',
  video: '.mp4,.m4v,.mov,.webm,video/mp4,video/quicktime,video/webm',
  audio: AUDIO_ACCEPT,
};
export const uploadAccept = (kinds: readonly UploadKind[]) => kinds.map((k) => UPLOAD_ACCEPT[k]).join(',');
/** 수 한도에 닿았을 때 (화면은 {n}을 채운다) */
export const ASSETS_FULL: Record<UploadKind, string> = {
  image: 'A project can have up to {n} photos. Remove one from the project first.',
  video: 'A project can have up to {n} videos. Remove one from the project first.',
  audio: AUDIO_FULL,
};
/** 한도 문장의 {n} (화면이 채운다): 어느 종류의 한도인지 문장으로 찾는다 */
export const assetsFullN = (error: string): number | null => {
  const k = (Object.keys(ASSETS_FULL) as UploadKind[]).find((x) => ASSETS_FULL[x] === error);
  return k ? ASSETS_PER_PROJECT[k] : null;
};
const fileExt = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
/** 받지 않는 종류일 때의 이유 (받는 종류에 맞춰) */
const notAccepted = (kinds: readonly UploadKind[]) =>
  kinds.length === 1 && kinds[0] === 'image' ? '{name} isn’t a JPEG, PNG, WebP or GIF image.'
  : kinds.length === 1 && kinds[0] === 'audio' ? '{name} isn’t an MP3, M4A, WAV or OGG music file.'
  : kinds.includes('audio') ? '{name} isn’t a photo (JPEG, PNG, WebP, GIF), a video (MP4, MOV, WebM) or a music file (MP3, M4A, WAV, OGG).'
  : '{name} isn’t a photo (JPEG, PNG, WebP, GIF) or a video (MP4, MOV, WebM).';
export type UploadCheck = { ok: true; kind: UploadKind } | { ok: false; error: string; params: Record<string, string | number> };
/**
 * 파일 이름 · MIME으로 종류를 고르고 크기를 본다 (둘 다 맞아야 한다 — 정말 그 형식인지는 서버가 파일 머리로 본다).
 * 음원은 MIME을 모르는 브라우저('' · application/octet-stream)도 받는다 (lib/audio-file과 같은 규칙 — 머리로 다시 본다).
 * 받을 수 없으면 사람에게 보일 이유 (영어 키 + {name} · {mb}). only = 그 종류(들)만 (로고는 사진만, Audio 패널은 음원만). 없으면 모든 종류
 */
export function uploadKindOf(f: { name: string; type: string; size: number }, only?: UploadKind | readonly UploadKind[]): UploadCheck {
  const ext = fileExt(f.name); const name = refusedName(f.name);
  const kinds: readonly UploadKind[] = only === undefined ? (Object.keys(UPLOAD_RULES) as UploadKind[]) : typeof only === 'string' ? [only] : only;
  // 아이폰 기본 형식 HEIC 사진은 이유와 해결 방법을 함께 (사진을 받는 자리에서만)
  const phone = phoneFormatRefusal(f, { image: kinds.includes('image') });
  if (phone) return { ok: false, ...phone };
  const kind = kinds.find((k) => UPLOAD_RULES[k].ext.includes(ext));
  if (!kind) return { ok: false, error: notAccepted(kinds), params: { name } };
  const mime = f.type.split(';')[0]!.trim().toLowerCase();
  if (!mime.startsWith(UPLOAD_RULES[kind].mime) && !(kind === 'audio' && (mime === '' || mime === 'application/octet-stream'))) {
    return { ok: false, error: '{name} doesn’t look like the kind of file its name says.', params: { name } };
  }
  if (f.size > UPLOAD_RULES[kind].maxMB * 1024 * 1024) return { ok: false, error: '{name} is larger than {mb} MB.', params: { name, mb: UPLOAD_RULES[kind].maxMB } };
  return { ok: true, kind };
}
/** 영어 키의 {자리}를 채운 문장 */
export const fillParams = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m));
