// Media Lab 출력의 크기 · 글자 자리 · 회전 계산 (S2 · MO01 · MO02). 순수 함수 — 웹의 미리보기와 파일이 같은 값을 쓴다 (미리보기 = 파일).
// 모든 길이는 출력 px. 미리보기는 같은 값을 작은 캔버스에 비율대로 줄여 그린다
import { MEDIA_CONFIG, type MediaAspect, type MediaKind, type MediaSpeed, type TextPosition } from './media-config';

export type Size = { width: number; height: number };

/** 파일 크기. 영상은 짧은 변을 정하고 비율대로 (H.264가 받도록 짝수로) */
export function outputSize(kind: MediaKind, aspect: MediaAspect, smaller = false): Size {
  if (kind === 'image') { const [width, height] = MEDIA_CONFIG.image.size[aspect]; return { width, height }; }
  const short = smaller ? MEDIA_CONFIG.video.smallerShortSide : MEDIA_CONFIG.video.shortSide;
  const [a, b] = aspect.split(':').map(Number) as [number, number];
  const even = (n: number) => Math.round(n / 2) * 2;
  return a <= b ? { width: short, height: even((short * b) / a) } : { width: even((short * a) / b), height: short };
}

/** 미리보기 상자: 주어진 칸(max) 안에 비율을 지켜 가장 크게 */
export function fitInside(out: Size, max: Size): Size {
  const s = Math.min(max.width / out.width, max.height / out.height);
  return { width: Math.max(1, Math.floor(out.width * s)), height: Math.max(1, Math.floor(out.height * s)) };
}

export type TextLine = { role: 'title' | 'byline' | 'credit'; x: number; y: number; size: number; weight: number; align: 'left' | 'center'; maxWidth: number };

/** 글자 켜기 · 자리. credit: 샘플 작품의 원작자 표기 줄 (창작자 이름 아래, 끌 수 없다) */
export type TextOpts = { title: boolean; byline: boolean; credit?: boolean; position: TextPosition };

/**
 * 작품 이름 · 창작자 이름 · (샘플이면) 원작자 표기의 자리 (MO02). 글자 크기와 여백은 짧은 변 1080 기준 값에 비례한다.
 * y는 글자의 기준선(alphabetic). 모두 끄면 빈 목록
 */
export function textLayout(size: Size, opts: TextOpts): TextLine[] {
  const u = Math.min(size.width, size.height) / 1080;
  const pad = MEDIA_CONFIG.safeArea * u;
  const titleSize = 72 * u, bylineSize = 36 * u, creditSize = 26 * u, gap = 14 * u;
  const align = opts.position === 'bottom_center' ? 'center' : 'left';
  const x = align === 'center' ? size.width / 2 : pad;
  const maxWidth = size.width - pad * 2;
  const roles = [opts.title && 'title', opts.byline && 'byline', opts.credit && 'credit'].filter(Boolean) as TextLine['role'][];
  const sizeOf = (r: TextLine['role']) => (r === 'title' ? titleSize : r === 'byline' ? bylineSize : creditSize);
  const line = (role: TextLine['role'], y: number): TextLine => ({ role, x, y, size: sizeOf(role), weight: role === 'title' ? 700 : 500, align, maxWidth });
  const out: TextLine[] = [];
  if (opts.position === 'top_left') {
    // 위에서 아래로: 첫 줄의 윗선이 여백에 닿게 (기준선 = 윗선 + 글자 크기의 0.8쯤)
    let top = pad;
    for (const r of roles) { out.push(line(r, top + sizeOf(r) * 0.8)); top += sizeOf(r) + gap; }
    return out;
  }
  // 아래에서 위로: 마지막 줄의 기준선 아래(내림 부분 0.2)가 여백에 닿게
  let bottom = size.height - pad;
  for (const r of [...roles].reverse()) { out.unshift(line(r, bottom - sizeOf(r) * 0.2)); bottom -= sizeOf(r) + gap; }
  return out;
}

/**
 * 글자가 있는 쪽을 비워 주도록 3D 화면을 위 · 아래로 미는 정도 (화면 높이에 대한 비율, +면 모델이 위로).
 * 글자 덩어리 높이의 절반만큼 — 모델이 글자에 덜 겹치고, 글자가 없으면 가운데 그대로
 */
export function viewShift(size: Size, opts: TextOpts): number {
  const lines = textLayout(size, opts);
  if (!lines.length) return 0;
  const u = Math.min(size.width, size.height) / 1080;
  const block = lines.reduce((h, l) => h + l.size, 0) + (lines.length - 1) * 14 * u + MEDIA_CONFIG.safeArea * u;
  const f = block / 2 / size.height;
  return opts.position === 'top_left' ? -f : f;
}

/** 한 바퀴 영상의 프레임 수 · 길이 */
export function turntable(speed: MediaSpeed, fps: number = MEDIA_CONFIG.video.fps): { seconds: number; frames: number; fps: number } {
  const seconds = MEDIA_CONFIG.video.turnSeconds[speed];
  return { seconds, frames: Math.round(seconds * fps), fps };
}

/** i번째 프레임의 회전각(라디안). 마지막 프레임 다음이 첫 프레임과 이어지게 2π를 프레임 수로 나눈다. 시계 방향 = 위에서 볼 때 시계 방향 (음의 각) */
export const turntableAngle = (i: number, frames: number, clockwise: boolean) => ((clockwise ? -1 : 1) * 2 * Math.PI * i) / frames;

/** 프레임 시각(초) — 인코더에 넘긴다. 반올림 오차가 쌓이지 않게 i/fps로 */
export const frameTime = (i: number, fps: number) => i / fps;

/** 이 달의 시작 (UTC) — 무료 한도는 매달 1일에 다시 시작한다 */
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
/** 다음 달 1일 (UTC) — "Reset on Jan 1" */
export const nextMonthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
