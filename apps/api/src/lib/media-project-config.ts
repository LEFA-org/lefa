// Media Lab v2 프로젝트의 고정값 · 입력 정리 (slice 1, DB 없이 — 웹도 이 파일을 읽는다)
// 목적(Purpose)이 시작 템플릿을 정한다. 템플릿 내용(장면)은 다음 단계(Quick Create)에서 만든다 — 지금은 slug와 이름만 저장한다
// 값은 packages/db 스키마의 CHECK와 같다 (웹 번들에 DB 패키지를 넣지 않으려고 여기 다시 적는다)
export const PROJECT_ASPECTS = ['9:16', '16:9', '1:1', '4:5'] as const;
export type MediaProjectAspect = (typeof PROJECT_ASPECTS)[number];
export type MediaProjectStatus = 'draft' | 'ready' | 'archived';
export type MediaProjectSource = 'work' | 'upload' | 'photos' | 'sample';

export const PURPOSES = ['showcase', 'build', 'instructions', 'technical', 'blank'] as const;
export type MediaPurpose = (typeof PURPOSES)[number];
/** 목적 → 시작 템플릿 (PRD ML-009의 4종 + 빈 프로젝트) */
export const TEMPLATES: Record<MediaPurpose, { slug: string; name: string }> = {
  showcase: { slug: 'cinematic_reveal', name: 'Cinematic Reveal' },
  build: { slug: 'satisfying_build', name: 'Satisfying Build' },
  instructions: { slug: 'instructions_promo_light', name: 'Instructions Promo Light' },
  technical: { slug: 'technical_showcase_light', name: 'Technical Showcase Light' },
  blank: { slug: 'blank', name: 'Blank' },
};
export const templateOf = (slug: string) => {
  const p = (Object.keys(TEMPLATES) as MediaPurpose[]).find((k) => TEMPLATES[k].slug === slug);
  return p ? { purpose: p, ...TEMPLATES[p] } : { purpose: 'blank' as const, ...TEMPLATES.blank };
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
export const editorHref = (p: { id: string; mode: MediaProjectMode | null; template: string }) => `/studio/media/projects/${p.id}/${projectMode(p) === 'quick' ? 'quick' : 'edit'}`;

export const PROJECT_DURATIONS = [10, 20, 30] as const;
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

export const isProjectAspect = (v: unknown): v is MediaProjectAspect => typeof v === 'string' && (PROJECT_ASPECTS as readonly string[]).includes(v);
export const isPurpose = (v: unknown): v is MediaPurpose => typeof v === 'string' && (PURPOSES as readonly string[]).includes(v);

/** 이름: 앞뒤 공백 · 줄바꿈을 정리하고 길이를 본다. 쓸 수 없으면 null */
export function cleanTitle(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s && s.length <= TITLE_MAX ? s : null;
}

/** 복제한 프로젝트의 이름: "<이름> (copy)" — 길면 앞을 줄인다. suffix = 화면 언어의 꼬리(웹 t(' (copy)'), 예: " (사본)"). 쓸 수 없으면 영어 */
export function copyTitle(title: string, suffix?: unknown): string {
  const s = typeof suffix === 'string' ? suffix.replace(/\s+/g, ' ') : '';
  const tail = s.trim() && s.length <= 20 ? s : ' (copy)';
  return title.length + tail.length <= TITLE_MAX ? `${title}${tail}` : `${title.slice(0, TITLE_MAX - tail.length - 1)}…${tail}`;
}

export type CreateInput = { source: unknown; workId?: unknown; sampleId?: unknown; purpose: unknown; aspect: unknown; duration: unknown; title: unknown };
export type CleanCreate = { source: 'work' | 'photos' | 'sample'; workId: string | null; sampleId: string | null; template: string; aspect: MediaProjectAspect; durationS: number; title: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 새 프로젝트 입력 정리. 모르는 값은 받지 않는다(기본값으로 바꾸지 않는다) — 화면이 고른 것과 다른 것이 저장되지 않게 */
export function cleanCreate(raw: CreateInput | null | undefined): { ok: true; input: CleanCreate } | { error: string } {
  const r = raw ?? ({} as CreateInput);
  if (r.source === 'upload') return { error: 'Uploading a model file here is coming soon. Add it to a work first, then start from that work.' };
  if (r.source !== 'work' && r.source !== 'photos' && r.source !== 'sample') return { error: 'Choose what to start from.' };
  const workId = r.source === 'work' ? (typeof r.workId === 'string' && UUID.test(r.workId) ? r.workId : null) : null;
  if (r.source === 'work' && !workId) return { error: 'Choose a work.' };
  const sampleId = r.source === 'sample' ? (typeof r.sampleId === 'string' && UUID.test(r.sampleId) ? r.sampleId : null) : null;
  if (r.source === 'sample' && !sampleId) return { error: 'Choose a sample.' };
  if (!isPurpose(r.purpose)) return { error: 'Choose what the video is for.' };
  if (!isProjectAspect(r.aspect)) return { error: 'Choose an aspect ratio.' };
  if (typeof r.duration !== 'number' || !(PROJECT_DURATIONS as readonly number[]).includes(r.duration)) return { error: 'Choose a length.' };
  const title = cleanTitle(r.title);
  if (!title) return { error: `Give the project a name (up to ${TITLE_MAX} characters).` };
  return { ok: true, input: { source: r.source, workId, sampleId, template: TEMPLATES[r.purpose].slug, aspect: r.aspect, durationS: r.duration, title } };
}

export const PROJECT_SORTS = ['edited', 'created', 'name'] as const;
export type ProjectSort = (typeof PROJECT_SORTS)[number];
export const isProjectSort = (v: unknown): v is ProjectSort => typeof v === 'string' && (PROJECT_SORTS as readonly string[]).includes(v);
