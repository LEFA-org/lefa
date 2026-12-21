// Media Lab 렌더 (S2 · MED-01 ~ 07): 작품의 3D 뷰어 화면에 배경 · 바닥 그림자 · 글자를 얹어 이미지를 만든다. 브라우저 전용.
// 미리보기와 파일은 같은 compose()를 쓴다 — 미리보기는 같은 그림을 작은 캔버스에 (미리보기 = 파일, MED-04).
// 화면 코드는 이 파일을 늘 import()로 불러온다 (three를 첫 번들에 넣지 않는다). 영상 인코딩은 ./video (mediabunny)
import { Vector3 } from 'three';
import type { ModelViewer, Vec3 } from '@lefa/viewer';
import type { MediaBackground, MediaFormat, TextPosition } from '@api/lib/media-config';
import { BACKGROUNDS } from './labels';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { DIRECTION_CONFIG } from '@api/lib/media-direction-config';
import { readMedia } from '@api/lib/media-files';
import { textLayout, viewShift, type Size } from '@api/lib/media-layout';

export type Bounds = { min: Vec3; max: Vec3; hull?: Vec3[] };
/** credit: 샘플 작품의 원작자 표기 줄을 그린다 (창작자 이름 아래 — labels.credit) */
export type TextSettings = { title: boolean; byline: boolean; credit?: boolean; position: TextPosition };
export type Labels = { title: string; byline: string; credit?: string };

const FONT = '"Wanted Sans Variable", "Wanted Sans", system-ui, -apple-system, sans-serif';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** 모델 바닥(상자 아랫면)이 화면에 놓인 자리 — 부드러운 그림자 타원. 출력 크기 기준 px */
export function floorEllipse(viewer: ModelViewer, b: Bounds, s: Size, strength = 1): { x: number; y: number; rx: number; ry: number; strength: number } | null {
  const pts: Vector3[] = [];
  const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2, r = Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2;
  for (let k = 0; k < 16; k++) pts.push(new Vector3(cx + Math.cos((k / 16) * Math.PI * 2) * r * 0.8, b.min[1], cz + Math.sin((k / 16) * Math.PI * 2) * r * 0.8));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) {
    const q = p.project(viewer.camera); if (q.z > 1) return null;
    const x = (q.x + 1) / 2 * s.width, y = (1 - q.y) / 2 * s.height;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const rx = (x1 - x0) / 2;
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx, ry: Math.max((y1 - y0) / 2, rx * 0.06), strength };
}
/** 조립 장면에서 놓인 부품 비율 → 접촉 타원의 세기 (0 → 1, ramp까지 부드럽게). 조립 장면이 아니면(null) 1 */
export function floorStrength(assembled: number | null | undefined): number {
  if (assembled === null || assembled === undefined) return 1;
  const x = Math.max(0, Math.min(1, assembled / DIRECTION_CONFIG.floor.ramp));
  return x * x * (3 - 2 * x);
}

/**
 * 모델 바닥 둘레의 부드러운 접촉 타원 (floorEllipse) — 미리보기 · 내보내기가 같이 쓴다. 가운데 alpha는 배경 밝기에 따라 (DIRECTION_CONFIG.floor.ellipse),
 * 어두운 배경은 모델 바로 아래에 작고 짙은 한 겹(core)을 더 얹는다 — 어두운 배경에서 그림자가 묻혀 모델이 떠 보이던 것
 */
export function paintFloorShadow(c: Ctx, shadow: NonNullable<ReturnType<typeof floorEllipse>>, dark: boolean) {
  const F = DIRECTION_CONFIG.floor;
  const k = shadow.strength ?? 1;
  if (k <= 0) return;
  const blob = (rx: number, a0: number) => {
    const a = a0 * k;
    c.save(); c.translate(shadow.x, shadow.y); c.scale(1, shadow.ry / shadow.rx);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.6, `rgba(0,0,0,${a * 0.45})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill(); c.restore();
  };
  blob(shadow.rx, dark ? F.ellipse.dark : F.ellipse.light);
  if (dark) blob(shadow.rx * F.core.size, F.core.alpha);
}

/** 화면 하나: 배경 → 그림자 → 3D → 글자. 미리보기와 파일이 모두 이 함수를 거친다 */
export function compose(c: Ctx, s: Size, gl: CanvasImageSource, bg: MediaBackground, shadow: ReturnType<typeof floorEllipse>, text: TextSettings, labels: Labels, backdrop?: (c: Ctx) => void) {
  c.clearRect(0, 0, s.width, s.height);
  const preset = BACKGROUNDS[bg];
  preset.paint(c, s);
  backdrop?.(c); // 배경 사진 (있으면 프리셋 위, 그림자 · 3D 아래) — background-photo
  if (shadow && bg !== 'transparent') paintFloorShadow(c, shadow, preset.dark);
  c.drawImage(gl, 0, 0, s.width, s.height);
  for (const l of textLayout(s, text)) {
    const value = l.role === 'title' ? labels.title : l.role === 'byline' ? labels.byline : labels.credit;
    if (!value) continue;
    c.font = `${l.weight} ${l.size}px ${FONT}`;
    c.textAlign = l.align; c.textBaseline = 'alphabetic';
    c.fillStyle = preset.dark ? (l.role === 'title' ? '#ffffff' : 'rgba(255,255,255,0.78)') : (l.role === 'title' ? '#161616' : 'rgba(22,22,22,0.66)');
    c.fillText(fit(c, value, l.maxWidth), l.x, l.y);
  }
}
/** 넓이를 넘으면 끝을 …으로 */
function fit(c: Ctx, text: string, max: number) {
  if (c.measureText(text).width <= max) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c.measureText(`${text.slice(0, mid)}…`).width <= max) lo = mid; else hi = mid - 1; }
  return `${text.slice(0, lo).trimEnd()}…`;
}

/** 글자 쪽을 비우도록 화면을 민다 (미리보기 · 파일 모두 같은 카메라라 똑같이 밀린다). 끌기 · 고르기도 같은 투영을 쓴다 */
export function applyViewShift(viewer: ModelViewer, s: Size, text: TextSettings) {
  const f = viewShift(s, text); const cam = viewer.camera;
  // setViewOffset은 aspect도 full 크기로 바꾼다 — 출력 크기 그대로 넘겨 비율을 지킨다
  if (f === 0) cam.clearViewOffset(); else cam.setViewOffset(s.width, s.height, 0, Math.round(f * s.height), s.width, s.height);
  viewer.controls.dispatchEvent({ type: 'change' });
}

/** 글자를 그리기 전에 글꼴을 읽어 둔다 (첫 파일이 대체 글꼴로 나오지 않게) */
export async function loadFonts(labels: Labels) {
  try { await Promise.all([document.fonts.load(`700 72px ${FONT}`, labels.title || 'A'), document.fonts.load(`500 36px ${FONT}`, `${labels.byline}${labels.credit ?? ''}` || 'A')]); } catch { /* 대체 글꼴로 */ }
}

/**
 * 뷰어를 잠시 출력 크기로 그린다 — 미리보기 상자와 비율이 같으니 화면 구도는 그대로, 픽셀만 많아진다.
 * 끌기 · 자동 회전을 멈추고, 끝나면 원래 크기 · 배율로 되돌린다
 */
export async function atOutputSize<T>(viewer: ModelViewer, s: Size, run: () => Promise<T>): Promise<T> {
  const r = viewer.renderer; const ratio = r.getPixelRatio(); const host = viewer.host;
  const spin = viewer.autoRotate; viewer.autoRotate = false; viewer.controls.enabled = false;
  r.setPixelRatio(1); r.setSize(s.width, s.height, false);
  viewer.camera.aspect = s.width / s.height; viewer.camera.updateProjectionMatrix();
  try { return await run(); }
  finally {
    r.setPixelRatio(ratio); r.setSize(host.clientWidth || 1, host.clientHeight || 1, false);
    viewer.camera.aspect = (host.clientWidth || 1) / (host.clientHeight || 1); viewer.camera.updateProjectionMatrix();
    viewer.controls.enabled = true; viewer.autoRotate = spin;
    viewer.controls.dispatchEvent({ type: 'change' }); // 다음 프레임에 미리보기를 다시 그린다
  }
}

export const canvasOf = (s: Size) => { const c = document.createElement('canvas'); c.width = s.width; c.height = s.height; return c; };

export type Still = { bounds: Bounds; size: Size; background: MediaBackground; text: TextSettings; labels: Labels; format: 'png' | 'jpg' };
/** 이미지 한 장 */
export async function renderImage(viewer: ModelViewer, o: Still): Promise<Blob> {
  await loadFonts(o.labels);
  return atOutputSize(viewer, o.size, async () => {
    viewer.renderer.render(viewer.scene, viewer.camera);
    // 투명 배경은 PNG만 (화면이 JPG · 영상에서는 고르지 못하게 한다). 나머지는 불투명 캔버스 — PNG가 RGB로 작아진다
    if (o.background === 'transparent' && o.format !== 'png') throw new Error('A transparent background needs PNG.');
    const out = canvasOf(o.size); const c = out.getContext('2d', { alpha: o.background === 'transparent' })!;
    compose(c, o.size, viewer.renderer.domElement, o.background, floorEllipse(viewer, o.bounds, o.size), o.text, o.labels);
    try { return await blobOf(out, o.format === 'png' ? 'image/png' : 'image/jpeg', MEDIA_CONFIG.image.jpgQuality); }
    finally { out.width = out.height = 0; } // 출력 크기 캔버스의 메모리를 바로 돌려준다
  });
}
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('The browser couldn’t make the image.'))), type, q));

/**
 * 만든 파일이 정말 그 형식 · 크기 · 길이인지 머리를 읽어 확인한다. 맞지 않으면 사유(실패로 돌린다 — 한도에 세지 않는다).
 * MediaRecorder는 그리기가 실시간보다 느리면 짧게 끊긴 파일을 만든다 (docs/media-lab-spike.md)
 */
export async function checkFile(blob: Blob, want: { format: MediaFormat; size: Size; seconds?: number }): Promise<string | null> {
  const head = new Uint8Array(await blob.slice(0, Math.min(blob.size, 4 * 1024 * 1024)).arrayBuffer());
  // MP4는 moov가 앞(fast start)이라 앞부분만 읽어도 된다. PNG의 끝(IEND)은 따로 본다
  const info = want.format === 'png' ? readMedia(new Uint8Array(await blob.arrayBuffer())) : readMedia(head);
  if (!info || info.format !== want.format) return `The file isn’t a valid ${want.format.toUpperCase()}.`;
  const dims = info.format === 'mp4' ? info.video : info;
  if (!dims || dims.width !== want.size.width || dims.height !== want.size.height) return `The file came out at the wrong size (${dims?.width ?? '?'}×${dims?.height ?? '?'}).`;
  if (info.format === 'png' && !info.complete) return 'The image file is incomplete.';
  const sec = info.format === 'mp4' ? info.durationSec : info.format === 'webm' ? info.durationSec : null;
  if (want.seconds && sec !== null && Math.abs(sec - want.seconds) > want.seconds * 0.15) return `This device couldn’t keep up — the video came out ${sec.toFixed(1)} s long instead of ${want.seconds} s.`;
  return null;
}
