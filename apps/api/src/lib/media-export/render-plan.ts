// Media Lab v2 내보내기의 그리기 계산 (순수 — 웹 lib/media/scene-render가 캔버스에 옮긴다, 테스트는 여기서).
// 장면 상태는 media-scene evaluate()가 정한다 — 이 파일은 "그 상태를 출력 픽셀로" 옮기는 숫자만: 출력 프레임 ↔ 프로젝트 프레임, 사진 채우기, 글자 상자, 전환 섞기, 줄 나누기
import { MEDIA_CONFIG, type MediaAspect } from '../media-config';
import type { Box, ProjectSnapshot, TextStyle, TransitionType } from '../media-scene/schema';
import { safeZoneRect } from '../media-scene/text';
import type { Size } from '../media-layout';
import { codeFromError, isMediaErrorCode, type MediaErrorCode } from './errors';

/** 출력 fps로 센 프레임 수 (프로젝트 길이는 그대로 — 초를 지킨다) */
export function outputFrameCount(s: Pick<ProjectSnapshot, 'durationFrames' | 'fps'>, fps: number): number {
  return Math.max(1, Math.round((s.durationFrames / s.fps) * fps));
}

/** 출력 i번째 프레임이 보여 줄 프로젝트 프레임 (프로젝트 fps 기준, 범위 안). 30 → 24처럼 fps가 달라도 시각이 맞는 프레임 */
export function sourceFrame(i: number, s: Pick<ProjectSnapshot, 'durationFrames' | 'fps'>, fps: number): number {
  const f = Math.floor((Math.max(0, i) * s.fps) / fps + 1e-6);
  return Math.max(0, Math.min(s.durationFrames - 1, f));
}

export type Rect = { x: number; y: number; w: number; h: number };

/** 사진 · 영상을 상자에 꽉 채운다 (넘치는 쪽은 잘린다). zoom > 1이면 가운데로 더 확대 (media 장면의 느린 확대) */
export function coverRect(src: Size, dst: Rect, zoom = 1): Rect {
  if (src.width <= 0 || src.height <= 0) return { ...dst };
  const k = Math.max(dst.w / src.width, dst.h / src.height) * Math.max(0.01, zoom);
  const w = src.width * k, h = src.height * k;
  return { x: dst.x + (dst.w - w) / 2, y: dst.y + (dst.h - h) / 2, w, h };
}

/** 다 보이게 상자 안에 (남는 곳은 비운다) — 사진 · 영상의 "fit", 로고 · 그림 얹기. zoom은 coverRect와 같다 */
export function containRect(src: Size, dst: Rect, zoom = 1): Rect {
  if (src.width <= 0 || src.height <= 0) return { ...dst };
  const k = Math.min(dst.w / src.width, dst.h / src.height) * Math.max(0.01, zoom);
  const w = src.width * k, h = src.height * k;
  return { x: dst.x + (dst.w - w) / 2, y: dst.y + (dst.h - h) / 2, w, h };
}

/** 0..1 상자 → 출력 px */
export const boxRect = (b: Box, s: Size): Rect => ({ x: b.x * s.width, y: b.y * s.height, w: b.w * s.width, h: b.h * s.height });

/** 글자 크기 (짧은 변 1080 기준 px → 출력 px) */
export const textPx = (style: Pick<TextStyle, 'size'>, s: Size) => (style.size * Math.min(s.width, s.height)) / 1080;
export const LINE_HEIGHT = 1.3;

/**
 * 샘플 모델의 원작자 표기 줄 (끌 수 없다): 안전영역 아래 끝 안쪽 띠(media-scene/credit creditBand)의 맨 아래 줄, 왼쪽 맞춤 — 안전영역 밖(릴스가 가리는 아래 35%)으로 나가지 않는다.
 * 같은 때 보이는 글자는 띠 위로 올라간다 (evaluate의 credit). 글자 크기는 MEDIA_CONFIG.sample.creditBand.sizePx(짧은 변 1080 기준). y는 기준선(alphabetic)
 */
export function creditLine(s: Size, aspect: MediaAspect): { x: number; y: number; px: number; maxWidth: number } {
  const z = safeZoneRect(aspect); const u = Math.min(s.width, s.height) / 1080; const px = MEDIA_CONFIG.sample.creditBand.sizePx * u;
  // 줄 상자(px × 1.3)가 안전영역 아래 끝에 닿고, 기준선은 그 안 아래쪽 (글자 내림이 아래 끝을 넘지 않게)
  return { x: z.x * s.width, y: (z.y + z.h) * s.height - px * 0.3, px, maxWidth: z.w * s.width };
}

/**
 * 전환 섞기 (장면 첫 durationFrames 동안, progress 0 → 1).
 * from: 이전 장면을 얼마나 보이나 · to: 이번 장면을 얼마나 · shiftX: 이번 장면을 가로로 미는 비율(slide) · scale: 이번 장면 확대(zoom).
 * fade는 배경을 거쳐(앞 절반은 이전 장면이 사라지고, 뒤 절반은 이번 장면이 나타난다), cross-dissolve는 바로 겹친다
 */
export function transitionMix(type: TransitionType, progress: number): { from: number; to: number; shiftX: number; scale: number } {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 1));
  switch (type) {
    case 'cut': return { from: 0, to: 1, shiftX: 0, scale: 1 };
    case 'fade': return p < 0.5 ? { from: 1 - p * 2, to: 0, shiftX: 0, scale: 1 } : { from: 0, to: (p - 0.5) * 2, shiftX: 0, scale: 1 };
    case 'cross-dissolve': return { from: 1, to: p, shiftX: 0, scale: 1 };
    case 'slide': return { from: 1, to: 1, shiftX: 1 - p, scale: 1 };
    case 'zoom': return { from: 1, to: p, shiftX: 0, scale: 1 + 0.15 * (1 - p) };
  }
}

/** 넓이 안에 들게 낱말 단위로 줄을 나눈다 (한 낱말이 넓으면 글자 단위). maxLines를 넘으면 마지막 줄 끝을 … */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number, maxLines = 3): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/).filter((w) => w.length)) {
      const next = line + word;
      if (!line.trim() || measure(next.trimEnd()) <= maxWidth) line = next.trimStart();
      else { lines.push(line.trimEnd()); line = word.trimStart(); }
      // 한 낱말이 한 줄보다 넓으면 글자로 자른다 — 주소처럼 '/'가 있으면 들어가는 마지막 '/' 뒤에서 (엔딩 카드의 작품 주소)
      while (line && measure(line) > maxWidth && line.length > 1) {
        let n = line.length - 1; while (n > 1 && measure(line.slice(0, n)) > maxWidth) n--;
        const slash = line.lastIndexOf('/', n - 1); if (slash > 0 && slash + 1 < n) n = slash + 1;
        lines.push(line.slice(0, n)); line = line.slice(n);
      }
    }
    lines.push(line.trimEnd());
  }
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1]!;
  while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last.trimEnd()}…`;
  return kept;
}

/** 글자 줄의 x (정렬) */
export const alignX = (r: Rect, align: TextStyle['align']) => (align === 'center' ? r.x + r.w / 2 : align === 'right' ? r.x + r.w : r.x);

/** 스틸 이미지로 쓸 프레임: 고른 프레임, 없으면 마지막 프레임 (모두 조립되고 글자가 다 나온 모습) */
export const stillFrame = (s: Pick<ProjectSnapshot, 'durationFrames'>, frame?: number | null) =>
  Math.max(0, Math.min(s.durationFrames - 1, typeof frame === 'number' && Number.isFinite(frame) ? Math.floor(frame) : s.durationFrames - 1));

/** "frame 412 of 600"을 실패 사유 끝에 붙이고 다시 읽는다 (서버 media_jobs.error는 문장 하나) */
export const stoppedAtNote = (frame: number, frames: number) => ` Stopped at frame ${frame} of ${frames}.`;
export function stoppedAt(error: string | null | undefined): { frame: number; frames: number } | null {
  const m = /Stopped at frame (\d+) of (\d+)\./.exec(error ?? '');
  return m ? { frame: Number(m[1]), frames: Number(m[2]) } : null;
}

/** 실패 사유 → 오류 코드: 그리는 쪽이 앞에 붙인 코드("UNSUPPORTED_CODEC: …"), 아니면 낱말로 (errors.codeFromError). 원문은 화면에 보이지 않는다 */
export function errorCodeOf(msg: string | null | undefined): MediaErrorCode | null {
  const m = /^([A-Z_]+):/.exec(msg ?? '');
  return m && isMediaErrorCode(m[1]) ? m[1] : codeFromError(msg ?? '');
}
