// "Before you export" (ML-025 · IA 4.6 Validate · MLX01 · MLX02 · MLM04): 내보내기 전에 확인할 것들을 순서대로.
// error는 시작을 막고(canStart false), warn은 알리기만 한다. 화면 문구는 영어 키 + params (copy.ts) — 웹은 t(item.title, item.params)
// 입력은 화면이 이미 가진 값만 담는 작은 구조다 (프로젝트 모델 전체를 받지 않는다)
import { outputSize } from '../media-layout';
import type { MediaAspect } from '../media-config';
import type { ExportCapability } from './capability';
import { safeText, type CopyParams } from './copy';
import { EXPORT_LIMITS, SNS_SAFE_ZONES, exportMaxSecondsFor, type ExportQuality } from './config';
import { estimateExport, timeRange, type ExportEstimate } from './estimate';

export type ExportAssetKind = 'model' | 'image' | 'video' | 'audio' | 'pdf';
/** ready 말고는 모두 문제: processing(변환 · 올리는 중) · missing(Media에서 지웠다) · expired(링크가 끝났다) · failed(읽지 못했다) */
export type ExportAssetStatus = 'ready' | 'processing' | 'missing' | 'expired' | 'failed';
/** 글자 상자: 화면에 대한 비율 (0 ~ 1, 왼쪽 위가 0) */
export type TextBox = { x: number; y: number; width: number; height: number };
export type ExportFormatChoice = 'mp4' | 'webm' | 'png' | 'jpg';

export type ExportCheckInput = {
  aspect: MediaAspect;
  /** 프로젝트 길이 (프로젝트 fps의 프레임) */
  durationFrames: number;
  /** 프로젝트의 템플릿 slug (길이 한도가 조립 템플릿만 더 길다 — exportMaxSecondsFor). 없으면 일반 한도 */
  templateSlug?: string | null;
  /** 프로젝트 fps */
  fps: number;
  requested: { format: ExportFormatChoice; quality: ExportQuality; fps: number };
  assets: ({ id: string; kind: ExportAssetKind; status: ExportAssetStatus; name: string } & ClipInfo)[];
  /** aspect가 있으면 그 비율의 배치에만 해당 (없으면 모든 비율). label은 "Title" · "CTA"처럼 화면에 보이는 이름 */
  text: { id: string; box: TextBox; aspect?: MediaAspect | null; label?: string }[];
  /** 엔딩 문구(Closing line)의 글자 수와 한도 — 넘으면 내보내기를 막는다 (설계 ED20 "over the limit"). 문구가 없으면 생략 */
  closingLine?: { chars: number; max: number };
  /** 루프 템플릿(Infinite Loop)의 영상 내보내기: hitch = 이음새가 끊겨 보인다 (엔딩을 붙이거나 이음새 검사가 실패) · ending = 엔딩 카드를 붙인다 */
  loop?: { hitch: boolean; ending: boolean };
  /** Satisfying Build의 영상 내보내기: 부품 순서가 실제 조립 단계가 아니라 연출용이라는 안내 한 줄 (정보 — 막지 않고 경고도 아니다) */
  staged?: boolean;
  /** 3D 모델이 없는 프로젝트(사진 · 영상만)는 null */
  model: { version: number; lockedVersion: number | null; newerVersionExists: boolean } | null;
  /** present = 소리가 나는 음원 클립이 하나라도 있다 (숨긴 트랙 · 끈 클립 · 소리 0은 빼고 — 내보내기 믹스와 같은 기준). 있으면 권리 확인 · 음원 인코딩이 필요하다 */
  audio: { present: boolean; rightsConfirmed: boolean };
  /** detectCapability()의 결과. 아직 모르면 null (경고만) */
  capability: ExportCapability | null;
  /** 이번 달 한도에 닿았는지 (서버 mediaUsage). limit은 "[N] videos" 문구에 */
  quota?: { reached: boolean; limit?: number | null };
};

/** 영상 클립이면 파일 머리에서 읽은 코덱 · 크기 (모르면 없음), trimPastEnd = 장면이 원본 끝보다 뒤에서 시작하게 잘랐다 */
export type ClipInfo = { codec?: string | null; width?: number | null; height?: number | null; trimPastEnd?: boolean };
/** 브라우저가 풀 수 있는 영상 코덱 (MP4: H.264 · AV1 · VP9, WebM: VP8 · VP9 · AV1). 모르는 코덱(HEVC · ProRes 등)은 내보낼 때 그릴 수 없다 */
export const PLAYABLE_CODECS = /^(avc1|avc3|av01|vp08|vp09|V_VP8|V_VP9|V_AV1|V_MPEG4\/ISO\/AVC)$/i;
/** 이보다 큰 영상은 브라우저가 프레임마다 풀기에 무겁다 (4K). TBD — 사람이 정하지 않은 임시값 */
export const MAX_CLIP_PIXELS = 3840 * 2160;

export type CheckState = 'ok' | 'warn' | 'error';
export type CheckActionKind = 'replace_asset' | 'fix_text' | 'set_quality' | 'set_format' | 'confirm_rights' | 'switch_model' | 'shorten' | 'lengthen' | 'reload';
export type CheckAction = { kind: CheckActionKind; label: string; targetId?: string; value?: string };
export type CheckId = 'files' | 'safe_zone' | 'closing_line' | 'loop_seam' | 'staged_build' | 'browser' | 'model_version' | 'music_rights' | 'length' | 'size' | 'render_time' | 'limit';
export type CheckItem = {
  /** 'files' · 'safe_zone'은 대상마다 하나씩이라 'files:<assetId>' · 'safe_zone:<textId>' */
  id: string;
  check: CheckId;
  state: CheckState;
  title: string;
  detail?: string;
  /** title · detail · action.label · blocker의 {자리} 값 */
  params: CopyParams;
  action?: CheckAction;
  /** error일 때 시작 버튼 옆 문구 (MLX02 "Fix the missing photo first.") */
  blocker?: string;
  /** files ok: 종류별 개수 ("1 model · 3 photos · 1 music file" — 화면이 t.plural로 다시 쓸 수 있게) */
  counts?: Partial<Record<ExportAssetKind, number>>;
};
export type ExportCheckResult = {
  items: CheckItem[];
  /** error가 없으면 시작할 수 있다 (warn은 막지 않는다) */
  canStart: boolean;
  /** 첫 error의 blocker 문구 (없으면 null) */
  blocker: { text: string; params: CopyParams } | null;
  /** 영상이면 어림 (MLX01 "About 24 MB"), 스틸이면 null */
  estimate: ExportEstimate | null;
};

const isVideo = (f: ExportFormatChoice) => f === 'mp4' || f === 'webm';
const px = (n: number) => String(n); // 1080을 "1,080"으로 바꾸지 않게 문자열로

const MISSING: Record<ExportAssetKind, { title: string; blocker: string }> = {
  model: { title: 'The 3D model is missing', blocker: 'Fix the missing model first.' },
  image: { title: 'A photo is missing', blocker: 'Fix the missing photo first.' },
  video: { title: 'A video clip is missing', blocker: 'Fix the missing video clip first.' },
  audio: { title: 'The music file is missing', blocker: 'Fix the missing music first.' },
  pdf: { title: 'A PDF is missing', blocker: 'Fix the missing PDF first.' },
};
const NOUN: Record<ExportAssetKind, [string, string]> = {
  model: ['model', 'models'], image: ['photo', 'photos'], video: ['video clip', 'video clips'], audio: ['music file', 'music files'], pdf: ['PDF', 'PDFs'],
};
const KIND_ORDER: ExportAssetKind[] = ['model', 'image', 'video', 'audio', 'pdf'];

function fileChecks(i: ExportCheckInput): CheckItem[] {
  const out: CheckItem[] = [];
  for (const a of i.assets) {
    if (a.status === 'ready') continue;
    // 이름이 없으면 {name} 없는 문장을 쓴다 — 한국어 · 일본어는 이름 뒤에 조사가 붙어서 'A file' 같은 값을 끼워 넣을 수 없다
    const nm = safeText(a.name, 60);
    const params: CopyParams = nm ? { name: nm } : {};
    const base = { id: `files:${a.id}`, check: 'files' as const, state: 'error' as const, params };
    if (a.status === 'missing') out.push({ ...base, title: MISSING[a.kind].title, detail: nm ? '{name} was removed from Media. Replace it or delete the clip.' : 'This file was removed from Media. Replace it or delete the clip.', action: { kind: 'replace_asset', label: 'Replace', targetId: a.id }, blocker: MISSING[a.kind].blocker });
    else if (a.status === 'expired') out.push({ ...base, title: nm ? '{name} is no longer available' : 'This file is no longer available', detail: 'Its link expired. Reload the page to get a fresh copy, or replace it.', action: { kind: 'reload', label: 'Reload', targetId: a.id }, blocker: 'Reload or replace the file first.' });
    else if (a.status === 'failed') out.push({ ...base, title: nm ? 'We couldn’t read {name}' : 'We couldn’t read this file', detail: 'Replace it or delete the clip. Your original is untouched.', action: { kind: 'replace_asset', label: 'Replace', targetId: a.id }, blocker: 'Replace the file that couldn’t be read first.' });
    else if (a.kind === 'model') out.push({ ...base, title: 'The 3D model is still converting', detail: 'Export unlocks when it’s ready. You can keep editing meanwhile.', blocker: 'Wait for the 3D model to finish converting.' });
    else out.push({ ...base, title: nm ? '{name} is still uploading' : 'This file is still uploading', detail: 'Export unlocks when it’s ready.', blocker: 'Wait for the upload to finish.' });
  }
  // 영상 클립: 브라우저가 풀 수 없는 형식 · 너무 큰 화면 · 원본 끝 뒤로 자른 곳
  for (const a of i.assets) {
    if (a.kind !== 'video' || a.status !== 'ready') continue;
    const nm = safeText(a.name, 60);
    const params: CopyParams = nm ? { name: nm } : {};
    const base = { id: `files:${a.id}`, check: 'files' as const, params, action: { kind: 'replace_asset' as const, label: 'Replace', targetId: a.id } };
    if (a.codec && !PLAYABLE_CODECS.test(a.codec)) out.push({ ...base, state: 'error', title: nm ? 'We can’t use the video clip {name}' : 'We can’t use this video clip', detail: 'Its format can’t be played in a browser. Save it as an H.264 MP4 or a WebM and add it again.', blocker: 'Replace the video clip that can’t be played first.' });
    else if (a.width && a.height && a.width * a.height > MAX_CLIP_PIXELS) out.push({ ...base, state: 'error', title: nm ? 'The video clip {name} is too large' : 'This video clip is too large', detail: 'Clips can be up to 4K (3840 × 2160). Save a smaller copy and add it again.', blocker: 'Replace the video clip that’s too large first.' });
    else if (a.trimPastEnd) out.push({ ...base, state: 'warn', title: nm ? 'The video clip {name} starts after its end' : 'This video clip starts after its end', detail: 'The scene shows its last frame. Move the trim start earlier in the Scene panel.' });
  }
  if (out.length) return out;
  const counts: Partial<Record<ExportAssetKind, number>> = {};
  for (const a of i.assets) counts[a.kind] = (counts[a.kind] ?? 0) + 1;
  const summary = KIND_ORDER.filter((k) => counts[k]).map((k) => `${counts[k]} ${NOUN[k][counts[k] === 1 ? 0 : 1]}`).join(' · ');
  return [{ id: 'files', check: 'files', state: 'ok', title: 'All files are here', ...(summary ? { detail: '{summary}' } : {}), params: summary ? { summary } : {}, counts }];
}

/** 이 글자 상자가 넘은 쪽 (안전 영역 밖). 넘지 않았으면 빈 목록 */
export function outsideEdges(box: TextBox, aspect: MediaAspect): ('top' | 'right' | 'bottom' | 'left')[] {
  const z = SNS_SAFE_ZONES[aspect]; const e = 1e-3; const out: ('top' | 'right' | 'bottom' | 'left')[] = [];
  if (box.y + box.height > 1 - z.bottom + e) out.push('bottom');
  if (box.x + box.width > 1 - z.right + e) out.push('right');
  if (box.y < z.top - e) out.push('top');
  if (box.x < z.left - e) out.push('left');
  return out;
}

function safeZoneChecks(i: ExportCheckInput): CheckItem[] {
  const out: CheckItem[] = [];
  const vertical = i.aspect === '9:16';
  for (const t of i.text) {
    if (t.aspect && t.aspect !== i.aspect) continue;
    const edges = outsideEdges(t.box, i.aspect);
    if (!edges.length) continue;
    const label = safeText(t.label ?? '', 40);
    const detail = !vertical ? 'Some apps crop the edges of the picture.'
      : edges[0] === 'bottom' ? 'Some apps cover the lower part of a vertical video.'
      : edges[0] === 'right' ? 'Some apps put their buttons along the right side of a vertical video.'
      : edges[0] === 'top' ? 'Some apps cover the top of a vertical video.'
      : 'Some apps crop the edges of the picture.';
    out.push({ id: `safe_zone:${t.id}`, check: 'safe_zone', state: 'warn', title: label ? '{label} is outside the safe zone' : 'Text is outside the safe zone', detail, params: label ? { label } : {}, action: { kind: 'fix_text', label: 'Fix', targetId: t.id } });
  }
  return out.length ? out : [{ id: 'safe_zone', check: 'safe_zone', state: 'ok', title: 'Text stays inside the safe zone', params: {} }];
}

/** 엔딩 문구가 한도를 넘으면 시작을 막는다 (Words › Closing line의 빨간 글자 수와 같은 판단 — media-scene/closing-line). 한도 안이면 줄이 없다 */
function closingLineChecks(i: ExportCheckInput): CheckItem[] {
  const c = i.closingLine; if (!c || c.chars <= c.max) return [];
  return [{ id: 'closing_line', check: 'closing_line', state: 'error', title: 'The closing line is too long',
    detail: 'It has {chars} characters and the limit is {max}. Shorten it in Words, under Closing line.', params: { chars: c.chars, max: c.max },
    action: { kind: 'fix_text', label: 'Fix' }, blocker: 'Shorten the closing line first.' }];
}

/** 루프 이음새 (Infinite Loop): 끝에서 처음으로 이어지는지. 엔딩 카드를 붙이면 끝이 카드라서 이어지지 않는다. 막지 않는다 */
function loopChecks(i: ExportCheckInput): CheckItem[] {
  const l = i.loop; if (!l) return [];
  if (!l.hitch) return [{ id: 'loop_seam', check: 'loop_seam', state: 'ok', title: 'The loop closes smoothly', params: {} }];
  return [{ id: 'loop_seam', check: 'loop_seam', state: 'warn', title: 'The loop shows a hitch at the seam',
    detail: l.ending ? 'The ending card comes after the last frame, so the end doesn’t lead into the start. Turn the ending off to keep the loop.' : 'The last frame jumps to the first. Try Orbit, or make the move shorter.', params: {} }];
}

/** 연출용 조립 순서 (Satisfying Build): 영상의 부품 순서는 보여 주려고 만든 순서이지 실제 조립 단계가 아니다 — 설명서로 오해하지 않게 정보 한 줄. state는 ok(경고가 아니다) */
function stagedChecks(i: ExportCheckInput): CheckItem[] {
  if (!i.staged) return [];
  return [{ id: 'staged_build', check: 'staged_build', state: 'ok', title: 'The parts go together in a staged order',
    detail: 'This order is made for the video. It isn’t your model’s real build steps.', params: {} }];
}

function browserCheck(i: ExportCheckInput, hasModel: boolean): CheckItem {
  const c = i.capability; const f = i.requested.format;
  const base = { id: 'browser', check: 'browser' as const };
  if (c && hasModel && c.reasons.includes('no_webgl2')) {
    return { ...base, state: 'error', title: '3D graphics aren’t available in this browser', detail: 'Turn on hardware acceleration in your browser settings, or use Chrome or Edge on a computer.', params: {}, blocker: 'Turn on 3D graphics first.' };
  }
  if (!isVideo(f)) {
    const s = outputSize('image', i.aspect);
    return { ...base, state: 'ok', title: 'Your browser can make this image', detail: '{format}, {width} × {height}', params: { format: f.toUpperCase(), width: px(s.width), height: px(s.height) } };
  }
  if (!c) return { ...base, state: 'warn', title: 'We couldn’t check this browser', detail: 'The video may come out as WebM, or not at all. A still image always works.', params: {} };
  const want = i.requested.quality;
  const still = { kind: 'set_format' as const, label: 'Save a still image', value: 'png' };
  if (c.mp4.max === 'none' && !c.webm) {
    return { ...base, state: 'error', title: c.mobile ? 'This device can’t make videos' : 'This browser can’t make videos', detail: 'Save a still image instead, or use Chrome or Edge on a computer.', params: {}, action: still, blocker: 'Save a still image instead.' };
  }
  // 음악을 쓰면: 실제로 만들 상자(scene-render와 같은 고르기 — 고른 WebM이 되면 WebM, 아니면 MP4가 되면 MP4)에 소리를 넣을 수 있어야 한다.
  // 안 되면 만들다가 실패하지 않게 미리 막는다 (O8: Safari 26 전에는 AudioEncoder가 없다)
  if (i.audio.present) {
    const out = f === 'webm' && c.webm ? 'webm' : c.mp4.max !== 'none' ? 'mp4' : 'webm';
    if (!c.audio[out]) {
      const webmOk = out === 'mp4' && c.webm && c.audio.webm;
      return webmOk
        ? { ...base, state: 'error', title: 'This browser can’t add music to an MP4', detail: 'It can make a WebM video with the music instead.', params: {}, action: { kind: 'set_format', label: 'Make WebM', value: 'webm' }, blocker: 'Make a WebM video instead.' }
        : { ...base, state: 'error', title: c.mobile ? 'This device can’t add music to videos' : 'This browser can’t add music to videos', detail: 'Take the music out in the editor, save a still image, or use Chrome or Edge on a computer.', params: {}, action: still, blocker: 'Take the music out or save a still image first.' };
    }
  }
  if (f === 'webm' && !c.webm) {
    return { ...base, state: 'warn', title: 'This browser can’t make WebM', detail: 'It can make an MP4 video instead.', params: {}, action: { kind: 'set_format', label: 'Make MP4', value: 'mp4' } };
  }
  if (f === 'mp4' && c.mp4.max === 'none') {
    return { ...base, state: 'warn', title: 'This browser can’t make MP4 here', detail: 'It can make a WebM video or a still image. For MP4, use Chrome or Edge on a computer.', params: {}, action: { kind: 'set_format', label: 'Make WebM', value: 'webm' } };
  }
  if (f === 'mp4' && want === '1080p' && c.mp4.max === '720p') {
    return c.mobile
      ? { ...base, state: 'warn', title: 'This device can make up to 720p', detail: 'For 1080p, use Chrome or Edge on a computer.', params: {}, action: { kind: 'set_quality', label: 'Make 720p', value: '720p' } }
      : { ...base, state: 'warn', title: 'This browser can’t make 1080p', detail: 'It can make 720p MP4. For 1080p, try Chrome or Edge on a computer.', params: {}, action: { kind: 'set_quality', label: 'Make 720p', value: '720p' } };
  }
  const s = outputSize('video', i.aspect, want === '720p');
  return { ...base, state: 'ok', title: 'Your browser can make this video', detail: f === 'mp4' ? 'MP4 (H.264), {width} × {height}, {fps} fps' : 'WebM, {width} × {height}, {fps} fps', params: { width: px(s.width), height: px(s.height), fps: i.requested.fps } };
}

function modelCheck(m: NonNullable<ExportCheckInput['model']>): CheckItem {
  const version = m.lockedVersion ?? m.version;
  const params: CopyParams = { version };
  const title = m.lockedVersion != null ? 'Model version v{version} is locked for this video' : 'Model version v{version} will be locked for this video';
  if (!m.newerVersionExists) return { id: 'model_version', check: 'model_version', state: 'ok', title, params };
  // 새 버전이 있다는 것은 알림일 뿐 (MLST "Model version changed") — 막지 않고, 바꾸기는 사람이 고른다
  const newer = m.version > version ? m.version : null;
  if (newer !== null) params.newer = newer;
  return {
    id: 'model_version', check: 'model_version', state: 'ok', title, params,
    detail: newer !== null ? 'The work has a newer model: v{newer}. This video keeps v{version} until you switch.' : 'The work has a newer model. This video keeps v{version} until you switch.',
    action: { kind: 'switch_model', label: newer !== null ? 'Switch to v{newer}…' : 'Switch…' },
  };
}

function musicCheck(a: ExportCheckInput['audio']): CheckItem | null {
  if (!a.present) return null;
  const action: CheckAction = { kind: 'confirm_rights', label: 'I own this music or have permission to use it.' };
  return a.rightsConfirmed
    ? { id: 'music_rights', check: 'music_rights', state: 'ok', title: 'I own this music or have permission to use it.', params: {}, action }
    : { id: 'music_rights', check: 'music_rights', state: 'error', title: 'Confirm the music before exporting', detail: 'Only use music you own or have permission to use. We can’t check this for you.', params: {}, action, blocker: 'Confirm the music first.' };
}

function limitChecks(i: ExportCheckInput, e: ExportEstimate | null): CheckItem[] {
  const out: CheckItem[] = [];
  if (e) {
    const seconds = Math.round(e.seconds * 10) / 10;
    const maxSeconds = exportMaxSecondsFor(i.templateSlug);
    if (e.seconds > maxSeconds) out.push({ id: 'length', check: 'length', state: 'error', title: 'This video is too long', detail: 'Videos can be up to {max} seconds. This one is {seconds} seconds. Shorten a scene to export it.', params: { max: maxSeconds, seconds }, action: { kind: 'shorten', label: 'Shorten' }, blocker: 'Shorten the video first.' });
    else if (e.seconds < EXPORT_LIMITS.minSeconds) out.push({ id: 'length', check: 'length', state: 'error', title: 'This video is too short', detail: 'Videos need to be at least {min} s long. Add a scene or make one longer.', params: { min: EXPORT_LIMITS.minSeconds }, action: { kind: 'lengthen', label: 'Add a scene' }, blocker: 'Make the video longer first.' });
    if (e.sizeMB > EXPORT_LIMITS.warnAboveMB) {
      out.push({ id: 'size', check: 'size', state: 'warn', title: 'This file will be large', detail: i.requested.quality === '1080p' ? 'About {mb} MB. Some apps limit upload size. 720p makes it smaller.' : 'About {mb} MB. Some apps limit upload size. A shorter video makes it smaller.', params: { mb: e.sizeMB },
        ...(i.requested.quality === '1080p' ? { action: { kind: 'set_quality' as const, label: 'Make 720p', value: '720p' } } : {}) });
    }
    // 길이 · 크기 때문에 렌더가 오래 걸린다: 막지 않고 알린다 (영상은 이 기기의 브라우저가 그린다 — 제작 단계가 아니라 내보내기 단계의 안내)
    if (e.renderSeconds > EXPORT_LIMITS.warnRenderSeconds) {
      const r = timeRange(e.typicalSeconds, e.renderSeconds);
      out.push({ id: 'render_time', check: 'render_time', state: 'warn', title: 'This video will take a while to make',
        detail: i.requested.quality === '1080p' ? 'About {from} to {to} seconds on a recent laptop, and much longer on slower devices. Keep this tab open while it works. 720p is faster.' : 'About {from} to {to} seconds on a recent laptop, and much longer on slower devices. Keep this tab open while it works. A shorter video is faster.',
        params: { from: r.from, to: r.to },
        ...(i.requested.quality === '1080p' ? { action: { kind: 'set_quality' as const, label: 'Make 720p', value: '720p' } } : {}) });
    }
  }
  if (i.quota?.reached) {
    const video = isVideo(i.requested.format); const n = i.quota.limit;
    out.push({ id: 'limit', check: 'limit', state: 'error', params: n != null ? { limit: n } : {},
      title: n != null ? (video ? 'You’ve used all {limit} videos this month' : 'You’ve used all {limit} images this month') : (video ? 'You’ve used all your videos this month' : 'You’ve used all your images this month'),
      detail: video ? 'Images and editing still work. The limit resets on the first of the month. Founding Creators get more.' : 'Videos and editing still work. The limit resets on the first of the month. Founding Creators get more.',
      blocker: 'You’ve reached this month’s limit.' });
  }
  return out;
}

/**
 * 품질 점검 카드(media-scene/quality — 계획 3.4)가 같은 함수(outsideEdges)로 보이고 고치는 항목.
 * 내보내기 화면은 이 목록의 줄을 "Before you export"에서 빼고 카드에 한 번만 보인다 (warn — 시작을 막지 않는 것은 그대로)
 */
export const QUALITY_CARD_CHECKS: readonly CheckId[] = ['safe_zone'];

/** 내보내기 전 확인. 순서: 파일 → 안전 영역 → 엔딩 문구 길이 → 브라우저 → 모델 버전 → 음악 권리 → 길이 · 크기 → 이번 달 한도 */
export function runExportChecks(i: ExportCheckInput): ExportCheckResult {
  const video = isVideo(i.requested.format);
  const seconds = i.fps > 0 ? Math.max(0, i.durationFrames) / i.fps : 0;
  const estimate = video ? estimateExport({ aspect: i.aspect, durationFrames: Math.round(seconds * i.requested.fps), fps: i.requested.fps, quality: i.requested.quality }) : null;
  const hasModel = !!i.model || i.assets.some((a) => a.kind === 'model');
  const items: CheckItem[] = [
    ...fileChecks(i),
    ...safeZoneChecks(i),
    ...closingLineChecks(i),
    ...(video ? loopChecks(i) : []),
    ...(video ? stagedChecks(i) : []),
    browserCheck(i, hasModel),
    ...(i.model ? [modelCheck(i.model)] : []),
    ...(video ? [musicCheck(i.audio)].filter((x): x is CheckItem => !!x) : []),
    ...limitChecks(i, estimate),
  ];
  const first = items.find((x) => x.state === 'error');
  return { items, canStart: !first, blocker: first ? { text: first.blocker ?? 'Fix the problems above first.', params: first.params } : null, estimate };
}
