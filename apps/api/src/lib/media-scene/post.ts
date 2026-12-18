// 프레임 후처리 (S6): 비네트 · 필름 그레인 · 플래시. 프로젝트의 선택 필드 하나(post) + 프레임 하나의 값을 내는 순수 함수 둘.
// 미리보기 · 내보내기 · 썸네일이 같은 framePost 값을 같은 그리기 함수(웹 post-paint)로 그린다 (CLAUDE.md "미리보기와 내보내기는 같은 순수 함수"). 서버 전용 import 금지.
// 숫자는 모두 ../media-post-config (TBD). 시간 · Math.random을 쓰지 않는다 — 그레인은 프레임 번호에서만 나온다 (스크럽해도 흔들리지 않는다)
import { POST_CONFIG } from '../media-post-config';
import type { ProjectSnapshot } from './schema'; // 타입만 — schema가 postProblems를 불러서 값 import는 순환이 된다

/**
 * 프로젝트의 후처리 값 (ProjectSnapshot.post). 모두 0~1, 없거나 0이면 그 효과 없음. 필드 자체가 없으면 효과 없음 (예전 프로젝트 = 같은 결과)
 * flash는 계약 모양({vignette, grain})에 더한 선택 키 — 장면이 바뀌는 순간의 흰 번쩍임 세기
 */
export type Post = { vignette?: number; grain?: number; flash?: number };
/** 한 프레임에 그릴 값. 모두 0~1 (clamp 적용), grainSeed는 프레임 번호에서만 나오는 32비트 정수 */
export type FramePost = { vignette: number; grain: number; grainSeed: number; flash: number };

const clamp01 = (v: unknown): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.max(POST_CONFIG.range.min, Math.min(POST_CONFIG.range.max, n));
};

/** 프레임 번호 → 32비트 seed (정수 해시 — 번호가 다르면 값이 다르다). 같은 번호는 언제나 같은 값 */
export function grainSeedOf(frame: number): number {
  const held = Math.floor(Math.max(0, Math.floor(frame)) / Math.max(1, POST_CONFIG.grain.holdFrames));
  let h = (held ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 플래시의 이 프레임 세기 (0~1, 이미 post.flash를 곱했다). 둘째 장면부터, 하드 컷(전환 없음)으로 들어오는 장면의 시작 프레임이 정점 —
 * 시작 attack 전부터 올라서 정점에서 가장 세고 decay 동안 줄어든다. 장면 사이가 아닌 프레임은 0
 */
export function flashAt(snapshot: Pick<ProjectSnapshot, 'scenes' | 'fps' | 'post'>, frame: number): number {
  const strength = clamp01(snapshot.post?.flash);
  if (strength <= 0) return 0;
  const { attackS, decayS, peak, curve } = POST_CONFIG.flash;
  const attack = Math.max(0, Math.round(attackS * snapshot.fps)), decay = Math.max(1, Math.round(decayS * snapshot.fps));
  const f = Math.floor(frame);
  let best = 0;
  [...snapshot.scenes].sort((a, b) => a.order - b.order || a.startFrame - b.startFrame).forEach((sc, i) => { // schema.sortedScenes와 같은 순서
    if (i === 0) return; // 첫 장면은 "바뀌는 순간"이 없다
    if (sc.transition.type !== 'cut' && sc.transition.durationFrames > 0) return; // 전환(페이드 · 슬라이드 · flash 전환)이 있는 곳은 그 전환이 장면을 잇는다 — 하드 컷의 순간에만 번쩍인다
    const d = f - sc.startFrame;
    const k = d >= 0 ? (d < decay ? 1 - d / decay : 0) : attack > 0 && d >= -attack ? 1 + d / (attack + 1) : 0; // 정점 앞은 선형으로 올라오고, 뒤는 curve 제곱으로 내려간다
    best = Math.max(best, d >= 0 ? Math.pow(k, curve) : k);
  });
  return Math.min(1, best * peak * strength);
}

/** 이 프레임에 그릴 후처리 값. post가 없으면 모두 0 (효과 없음). 같은 (snapshot, frameIndex)는 늘 같은 값 */
export function framePost(snapshot: Pick<ProjectSnapshot, 'scenes' | 'fps' | 'post'>, frameIndex: number): FramePost {
  const p = snapshot.post;
  if (!p) return { vignette: 0, grain: 0, grainSeed: 0, flash: 0 };
  const grain = clamp01(p.grain);
  return { vignette: clamp01(p.vignette), grain, grainSeed: grain > 0 ? grainSeedOf(frameIndex) : 0, flash: flashAt(snapshot, frameIndex) };
}

/**
 * 노이즈 한 장(poolIndex번)의 화소 (RGBA 8비트, tilePx × tilePx). 고정 seed라 늘 같다. 한 화소는 검정 또는 흰색이고 불투명도가 세기다 —
 * 삼각 분포의 값 n(-1..1)이 음수면 검정(알파 -n × 255), 양수면 흰색(알파 n × 255). 이렇게 두면 그림의 알파를 건드리지 않고 겹칠 수 있고(source-atop)
 * 투명 PNG · 어두운 배경에서도 안전하다. 평균은 0 (밝아지는 만큼 어두워진다)
 */
export function grainTileData(poolIndex: number): Uint8ClampedArray {
  const n = POST_CONFIG.grain.tilePx * POST_CONFIG.grain.tilePx; const data = new Uint8ClampedArray(n * 4);
  let t = (Math.imul(poolIndex + 1, 0x9e3779b1) ^ 0x1234abcd) >>> 0;
  const next = () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  for (let i = 0; i < n; i++) { const v = next() + next() - 1; const c = v < 0 ? 0 : 255; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = c; data[i * 4 + 3] = Math.round(Math.abs(v) * 255); }
  return data;
}

/** seed(프레임 번호에서 나온 값) → 노이즈 한 장의 번호와 어긋남(화소, 한 장 안) + 입자 한 칸의 화면 화소(짧은 변 기준). 같은 seed · 크기는 늘 같다 */
export function grainPlacement(seed: number, size: { width: number; height: number }): { tile: number; offsetX: number; offsetY: number; cellPx: number } {
  const G = POST_CONFIG.grain;
  const h = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) >>> 0;
  return { tile: seed % G.poolSize, offsetX: h % G.tilePx, offsetY: (h >>> 12) % G.tilePx, cellPx: Math.max(1, Math.min(size.width, size.height) * G.cellFrac) };
}

/** 그릴 것이 하나도 없는지 — 그리기 함수가 캔버스를 건드리지 않아도 되는 경우 */
export const isNeutralPost = (p: FramePost | null | undefined): boolean => !p || (p.vignette <= 0 && p.grain <= 0 && p.flash <= 0);

/** 저장 검증: 객체이고 아는 키는 0~1 숫자 (모르는 키는 그대로 둔다 — 옛 코드 탭이 보존) */
export function postProblems(x: unknown): [string, string][] {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return [['post', 'expected a post object']];
  const out: [string, string][] = []; const o = x as Record<string, unknown>; const R = POST_CONFIG.range;
  for (const k of ['vignette', 'grain', 'flash'] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v)) out.push([`post.${k}`, 'expected a number']);
    else if (v < R.min || v > R.max) out.push([`post.${k}`, `expected ${R.min} to ${R.max}`]);
  }
  return out;
}

/** 후처리를 넣거나(값) 지운다(null). 지울 때 필드 자체를 뺀다 (sameContent가 Object.keys로 비교). 바꿀 것이 없으면 같은 객체 */
export function withPost<S extends { post?: Post }>(s: S, p: Post | null): S {
  if (p === null) {
    if (s.post === undefined) return s;
    const { post: _drop, ...rest } = s; void _drop; return rest as S;
  }
  return { ...s, post: p };
}
