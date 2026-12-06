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

// ── 만든 뒤에 파일 더하기 (ML-004 · API-04 · N4.4d): 개요의 "Add files" · 편집기 Media 서랍 "Upload" · Quick의 "+" · 로고.
// 새 프로젝트와 같은 확인 — 확장자 · 브라우저가 보낸 MIME · 파일 머리(서버 lib/media) 셋 다, 크기 한도(사진 20 MB · 영상 100 MB), 같은 올리기 횟수 한도.
// 종류마다 규칙을 하나씩 둔다 — 음원 · 모델 파일은 각자의 동작이 같은 모양으로 더한다
export type UploadKind = 'image' | 'video';
export const UPLOAD_RULES: Record<UploadKind, { ext: readonly string[]; mime: string; maxMB: number }> = {
  image: { ext: ['jpg', 'jpeg', 'png', 'webp', 'gif'], mime: 'image/', maxMB: 20 },
  video: { ext: ['mp4', 'm4v', 'webm'], mime: 'video/', maxMB: 100 },
};
/** 한 프로젝트에 둘 수 있는 수 (작품에서 가져온 것 · 처음에 올린 것까지). TBD — 사람이 정하지 않은 임시값 */
export const ASSETS_PER_PROJECT: Record<UploadKind, number> = { image: 40, video: 20 };
/** 파일 고르기의 accept */
export const UPLOAD_ACCEPT: Record<UploadKind | 'visual', string> = {
  image: '.jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif',
  video: '.mp4,.m4v,.webm,video/mp4,video/webm',
  visual: '.jpg,.jpeg,.png,.webp,.gif,.mp4,.m4v,.webm,image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm',
};
/** 수 한도에 닿았을 때 (화면은 {n}을 채운다) */
export const ASSETS_FULL: Record<UploadKind, string> = {
  image: 'A project can have up to {n} photos. Remove one from the project first.',
  video: 'A project can have up to {n} videos. Remove one from the project first.',
};
const fileExt = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');
export type UploadCheck = { ok: true; kind: UploadKind } | { ok: false; error: string; params: Record<string, string | number> };
/**
 * 파일 이름 · MIME으로 종류를 고르고 크기를 본다 (둘 다 맞아야 한다 — 정말 그 형식인지는 서버가 파일 머리로 본다).
 * 받을 수 없으면 사람에게 보일 이유 (영어 키 + {name} · {mb}). only = 그 종류만 (로고는 사진만)
 */
export function uploadKindOf(f: { name: string; type: string; size: number }, only?: UploadKind): UploadCheck {
  const ext = fileExt(f.name); const name = f.name.replace(/[\u0000-\u001f]/g, '').slice(0, 80) || 'file';
  const kind = (Object.keys(UPLOAD_RULES) as UploadKind[]).find((k) => UPLOAD_RULES[k].ext.includes(ext));
  if (!kind || (only && kind !== only)) {
    return { ok: false, error: only === 'image' ? '{name} isn’t a JPEG, PNG, WebP or GIF image.' : '{name} isn’t a photo (JPEG, PNG, WebP, GIF) or a video (MP4, WebM).', params: { name } };
  }
  if (!f.type.startsWith(UPLOAD_RULES[kind].mime)) return { ok: false, error: '{name} doesn’t look like the kind of file its name says.', params: { name } };
  if (f.size > UPLOAD_RULES[kind].maxMB * 1024 * 1024) return { ok: false, error: '{name} is larger than {mb} MB.', params: { name, mb: UPLOAD_RULES[kind].maxMB } };
  return { ok: true, kind };
}
/** 영어 키의 {자리}를 채운 문장 */
export const fillParams = (s: string, p: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m));
