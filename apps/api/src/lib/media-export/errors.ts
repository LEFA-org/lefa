// Media Lab 오류 코드 → 사람이 읽는 문구 (PRD 4.4 · MLST "Each card says what happened, what is safe, and what to do next").
// 문구는 영어 키 + params (copy.ts). 토큰 · 서명 URL은 넣지 않는다 — params는 safeText를 거치고, 코드 밖의 원문 메시지는 받지 않는다
import { safeText, type CopyParams } from './copy';

export const MEDIA_ERROR_CODES = [
  'INVALID_FORMAT', 'ASSET_TOO_LARGE', 'UNSUPPORTED_CODEC', 'MISSING_PARTS', 'RENDER_OOM', 'GPU_UNAVAILABLE',
  'QUOTA_EXCEEDED', 'REVISION_CONFLICT', 'FORBIDDEN', 'EXPIRED_ASSET', 'PUBLISH_AUTH_REQUIRED',
] as const;
export type MediaErrorCode = (typeof MEDIA_ERROR_CODES)[number];
export const isMediaErrorCode = (v: unknown): v is MediaErrorCode => typeof v === 'string' && (MEDIA_ERROR_CODES as readonly string[]).includes(v);

/** 화면이 고를 다음 동작 (버튼): 화질 낮추기 · 스틸 · 파일 바꾸기 · 새로 고침 · 다시 연결 · 최신/사본 · 내 Media로 · 기다리기 */
export type ErrorNext = 'lower_quality' | 'still_image' | 'replace_file' | 'reload' | 'reconnect' | 'resolve_conflict' | 'back' | 'review_parts' | 'wait_for_reset';

export type UserMessage = {
  code: MediaErrorCode | 'UNKNOWN';
  /** 무슨 일인지 */
  title: string;
  /** 무엇이 안전한지 (원본 · 한도) */
  safe: string;
  /** 무엇을 하면 되는지 ("What usually helps") */
  help: string;
  params: CopyParams;
  /** 같은 설정으로 다시 해 볼 만한지 (Try again 버튼) */
  retryable: boolean;
  next: ErrorNext | null;
};

/** 문구를 채우는 값 — 모두 선택. 프레임은 "frame 412 of 600"에, limit은 "[N] videos"에 */
export type MessageContext = { frame?: number; frames?: number; limit?: number | null; maxMB?: number; name?: string; kind?: 'video' | 'image' };

type Entry = Omit<UserMessage, 'code' | 'params'>;
const nonNeg = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : null);

function entry(code: MediaErrorCode, c: MessageContext): Entry {
  switch (code) {
    case 'INVALID_FORMAT': return {
      title: c.name ? 'We couldn’t read {name}' : 'We couldn’t read this file',
      safe: 'It looks cut off or isn’t a file we know. Your original is untouched.',
      help: 'Save it again from LDraw or BrickLink Studio and upload it again.', retryable: false, next: 'replace_file' };
    case 'ASSET_TOO_LARGE': return {
      title: c.name ? '{name} is too big' : 'This file is too big',
      safe: 'Nothing was uploaded and your project is unchanged.',
      help: c.maxMB ? 'Use a file up to {maxMB} MB, or a shorter clip.' : 'Use a smaller file, or a shorter clip.', retryable: false, next: 'replace_file' };
    case 'UNSUPPORTED_CODEC': return {
      title: 'This browser can’t make this video',
      safe: 'Nothing was saved and it doesn’t count toward your limit.',
      help: 'Choose 720p or save a still image. For MP4 at 1080p, use Chrome or Edge on a computer.', retryable: false, next: 'lower_quality' };
    case 'MISSING_PARTS': return {
      title: 'Some parts are missing from the model',
      safe: 'The rest of the model still works. Missing parts are left out of the video.',
      help: 'Check the list, then continue or replace the original file.', retryable: false, next: 'review_parts' };
    case 'RENDER_OOM': return {
      title: 'Your browser ran out of memory',
      safe: c.frame != null && c.frames ? 'The video stopped at frame {frame} of {frames}. Nothing was saved and this doesn’t count toward your limit.' : 'The video stopped before it finished. Nothing was saved and this doesn’t count toward your limit.',
      help: 'Choose 720p, close other tabs, or try Chrome or Edge on a computer. Longer videos need more memory.', retryable: true, next: 'lower_quality' };
    case 'GPU_UNAVAILABLE': return {
      title: '3D graphics aren’t available',
      safe: 'This browser or device turned off 3D graphics. Nothing was saved and this doesn’t count toward your limit.',
      help: 'Turn on hardware acceleration in your browser settings and try again, or use Chrome or Edge on a computer.', retryable: true, next: 'reload' };
    case 'QUOTA_EXCEEDED': {
      const videos = c.kind !== 'image';
      const title = c.limit != null ? (videos ? 'You’ve used all {limit} videos this month' : 'You’ve used all {limit} images this month') : (videos ? 'You’ve used all your videos this month' : 'You’ve used all your images this month');
      return { title, safe: videos ? 'Images and editing still work.' : 'Videos and editing still work.',
        help: 'The limit resets on the first of the month. Founding Creators get more.', retryable: false, next: 'wait_for_reset' };
    }
    case 'REVISION_CONFLICT': return {
      title: 'This project changed somewhere else',
      safe: c.name ? 'You and another tab both edited “{name}”. Nothing was overwritten.' : 'You and another tab both edited it. Nothing was overwritten.',
      help: 'Use the latest, or keep yours as a copy.', retryable: false, next: 'resolve_conflict' };
    case 'FORBIDDEN': return {
      title: 'You can’t open this',
      safe: 'It belongs to another account. Private projects, models, exports and jobs can only be opened by their owner.',
      help: 'Go back to your Media.', retryable: false, next: 'back' };
    case 'EXPIRED_ASSET': return {
      title: c.name ? '{name} is no longer available' : 'This file is no longer available',
      safe: 'Its link expired or it was removed. Your project is unchanged.',
      help: 'Reload the page to get a fresh copy, or replace the file.', retryable: true, next: 'reload' };
    case 'PUBLISH_AUTH_REQUIRED': return {
      title: 'Connect your account again',
      safe: 'The connection to this app expired. Nothing was posted.',
      help: 'Reconnect and approve it, then try again.', retryable: true, next: 'reconnect' };
  }
}

/** 오류 코드 → 문구. 모르는 코드(서버가 새 코드를 보냈다)는 일반 문구 — 원문은 보이지 않는다 */
export function userMessage(code: unknown, ctx: MessageContext = {}): UserMessage {
  if (!isMediaErrorCode(code)) {
    return { code: 'UNKNOWN', title: 'Something went wrong', safe: 'Nothing was saved and it doesn’t count toward your limit.', help: 'Try again. If it keeps happening, change the settings or reload the page.', params: {}, retryable: true, next: null };
  }
  const params: CopyParams = {};
  const frame = nonNeg(ctx.frame), frames = nonNeg(ctx.frames), limit = nonNeg(ctx.limit), maxMB = nonNeg(ctx.maxMB);
  if (frame !== null) params.frame = frame;
  if (frames !== null) params.frames = frames;
  if (limit !== null) params.limit = limit;
  if (maxMB !== null) params.maxMB = maxMB;
  const name = ctx.name ? safeText(ctx.name, 60) : '';
  if (name) params.name = name;
  return { code, params, ...entry(code, { ...ctx, frame: frame ?? undefined, frames: frames ?? undefined, limit, maxMB: maxMB ?? undefined, name: name || undefined }) };
}

/**
 * 브라우저에서 난 예외 메시지 → 코드 (렌더 실행기가 failMedia 전에 쓴다). 맞는 것이 없으면 null — 원문은 화면에 보이지 않는다.
 * 지금 lib/media/runner.ts가 /memory|allocation|context lost|OOM/로 메모리를 알아듣는 것과 같은 단어를 본다
 */
export function codeFromError(message: unknown): MediaErrorCode | null {
  const m = typeof message === 'string' ? message : message instanceof Error ? `${message.name} ${message.message}` : '';
  if (/out of memory|memory|allocation|\bOOM\b/i.test(m)) return 'RENDER_OOM';
  if (/context lost|webgl|gpu/i.test(m)) return 'GPU_UNAVAILABLE';
  if (/codec|encoder|not supported|NotSupportedError|can.t make videos/i.test(m)) return 'UNSUPPORTED_CODEC';
  return null;
}
