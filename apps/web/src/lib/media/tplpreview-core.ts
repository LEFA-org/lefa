// 템플릿 미리보기의 순수한 부분 (DOM 없음 — 테스트는 apps/api/test/media-tplpreview.test.ts): 반복 구간 고르기 · 이음매 알파 · 시간 → 프레임 ·
// 어느 카드가 움직일지(동시 재생 수 제한 · 차례 돌리기) · 움직임 줄이기 · 탭 숨김 분기 · 느린 기기의 그리기 간격.
// 숫자는 media-tplpreview-config (TBD)에서 받는다. 그리는 쪽은 lib/media/tplpreview.ts · thumbs.ts의 openTemplateLoop
import { TPLPREVIEW_CONFIG } from '../media-tplpreview-config';

export type LoopScene = { kind: 'model' | 'media'; startFrame: number; durationFrames: number };
export type LoopSource = { fps: number; durationFrames: number; scenes: readonly LoopScene[] };
/** 반복 구간: 프로젝트의 startFrame에서 frames 칸. seamless = 끝과 처음이 원래 이어지는 템플릿(Loop)이라 이음매를 가리지 않는다 */
export type LoopWindow = { startFrame: number; frames: number; fps: number; seamless: boolean };

/** 비율에 맞춘 캔버스 크기: 짧은 변 = short (thumbs thumbSize와 같은 규칙 — 정지 그림과 반복 미리보기가 같은 크기로 그려진다) */
export function loopSize(aspect: string, short: number): { width: number; height: number } {
  const [a, b] = aspect.split(':').map(Number) as [number, number];
  return a >= b ? { width: Math.round((short * a) / b), height: short } : { width: short, height: Math.round((short * b) / a) };
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * 반복할 구간 하나를 고른다. 템플릿이 짧으면(min 초 미만) 통째로, 아니면 모델 장면들이 이어진 부분(제목 · 맺음 카드 같은 media 장면은 뺀다) 안에서
 * target 초 길이의 구간 — 앞에서 startBias만큼 들어간 곳에서 시작해 조립이 막 시작된 뒤의 움직임이 보이게 (프로젝트 끝을 넘지 않게 당긴다).
 * seamless(Loop 템플릿)이면 처음부터 max 초까지
 */
export function pickLoopWindow(src: LoopSource, o: { seamless: boolean }, cfg: { min: number; max: number; target: number; startBias: number } = { ...TPLPREVIEW_CONFIG.loopSeconds, startBias: TPLPREVIEW_CONFIG.startBias }): LoopWindow {
  const fps = Math.max(1, src.fps); const total = Math.max(1, Math.round(src.durationFrames));
  const minF = Math.round(cfg.min * fps); const maxF = Math.round(cfg.max * fps); const targetF = clamp(Math.round(cfg.target * fps), minF, maxF);
  if (o.seamless) return { startFrame: 0, frames: Math.min(total, maxF), fps, seamless: true };
  const models = src.scenes.filter((s) => s.kind === 'model' && s.durationFrames > 0);
  const from = models.length ? Math.min(...models.map((s) => s.startFrame)) : 0;
  const to = models.length ? Math.max(...models.map((s) => s.startFrame + s.durationFrames)) : total;
  const span = Math.max(0, Math.min(total, to) - from);
  if (span < minF) return { startFrame: 0, frames: Math.min(total, Math.max(span, minF)), fps, seamless: false }; // 짧다: 처음부터 min 초 (프로젝트가 더 짧으면 통째로)
  const frames = span <= targetF ? span : targetF;
  const start = clamp(Math.round(from + (span - frames) * cfg.startBias), 0, Math.max(0, total - frames));
  return { startFrame: start, frames, fps, seamless: false };
}

/** 구간 한 바퀴의 길이(ms) */
export const loopMsOf = (w: LoopWindow): number => (w.frames / w.fps) * 1000;
/** 켠 뒤 elapsedMs가 지난 때 그릴 프로젝트 프레임 · 몇 바퀴째 · 이번 바퀴 안의 위치(ms) */
export function frameAt(w: LoopWindow, elapsedMs: number): { frame: number; loop: number; inMs: number } {
  const len = loopMsOf(w); const e = Math.max(0, elapsedMs);
  const loop = Math.floor(e / len); const inMs = e - loop * len;
  return { frame: w.startFrame + Math.min(w.frames - 1, Math.floor((inMs * w.fps) / 1000)), loop, inMs };
}
/** 이음매 가리기: 바퀴의 처음 · 끝 fadeS초 동안 0 → 1 → 0으로 보이는 정도 (끝 → 처음의 점프가 카드 배경 속에서 일어난다). seamless면 늘 1 */
export function fadeAlpha(w: LoopWindow, inMs: number, fadeS: number = TPLPREVIEW_CONFIG.fadeSeconds): number {
  if (w.seamless || fadeS <= 0) return 1;
  const len = loopMsOf(w); const f = Math.min(fadeS * 1000, len / 2);
  return clamp(Math.min(inMs / f, (len - inMs) / f), 0, 1);
}

/** 그리는 간격(ms): 기본은 1000/fps, 평균 그리기가 slowPaintMs보다 오래 걸리면 그만큼 늘려 메인 스레드를 비워 둔다 */
export function nextIntervalMs(avgPaintMs: number, fps: number, cfg: { slowPaintMs: number; maxIntervalMs: number } = TPLPREVIEW_CONFIG): number {
  const base = 1000 / Math.max(1, fps);
  if (!(avgPaintMs > cfg.slowPaintMs)) return base;
  return Math.min(cfg.maxIntervalMs, Math.max(base, avgPaintMs * 1.5));
}

/** 움직임 방식: 움직임 줄이기면 사람이 재생을 눌렀을 때만 한 바퀴('once'), 아니면 탭이 보이고 사람이 멈추지 않았을 때 계속('auto') */
export type PlayMode = 'auto' | 'once' | 'off';
export function playMode(o: { reduced: boolean; tabHidden: boolean; userPaused: boolean; userPlayed: boolean }): PlayMode {
  if (o.reduced) return o.userPlayed && !o.tabHidden ? 'once' : 'off';
  return o.tabHidden || o.userPaused ? 'off' : 'auto';
}

export type LoopCard = {
  order: number; visible: boolean; hovered: boolean; /** 고른 템플릿 같은 우선 카드 (편집기) */ pinned: boolean;
  /** 사람이 이 카드의 재생 단추를 눌렀다 (터치에는 호버가 없다) — 호버 · 고른 카드보다 먼저 자리를 받는다 */ asked: boolean;
  /** 사람이 멈췄다 */ paused: boolean; reduced: boolean; /** 움직임 줄이기에서 사람이 재생을 눌렀다(한 바퀴) */ once: boolean;
  /** 지금까지 돈 바퀴 수 (차례 돌리기) */ loops: number; failed: boolean; active: boolean;
};
const eligible = (c: LoopCard, tabHidden: boolean): boolean => !c.failed && c.visible && playMode({ reduced: c.reduced, tabHidden, userPaused: c.paused, userPlayed: c.once }) !== 'off';

/**
 * 움직일 카드 (최대 max장): 재생을 누른 카드 → 호버 · 포커스 → 고른 카드 → 덜 돈 카드(rotate이면 — 차례 돌리기) → 이미 움직이던 카드(자주 바뀌지 않게) → 보이는 순서.
 * 보이지 않는 카드 · 실패한 카드 · 멈춘 카드 · 움직임 줄이기(재생을 안 눌렀다) · 탭이 숨겨진 때는 뽑지 않는다
 */
export function chooseActive(cards: ReadonlyMap<string, LoopCard>, max: number, o: { rotate: boolean; tabHidden: boolean }): string[] {
  const list = [...cards].filter(([, c]) => eligible(c, o.tabHidden));
  list.sort(([, a], [, b]) => Number(b.asked) - Number(a.asked) || Number(b.hovered) - Number(a.hovered) || Number(b.pinned) - Number(a.pinned) || (o.rotate ? a.loops - b.loops : 0) || Number(b.active) - Number(a.active) || a.order - b.order);
  return list.slice(0, Math.max(0, max)).map(([id]) => id);
}

/** 한 화면(갤러리 · 상세)의 미리보기 묶음: 카드마다 상태를 받아 동시에 움직일 카드를 정한다. 바뀔 때마다 구독자(React)에게 알린다 */
export class LoopGroup {
  private cards = new Map<string, LoopCard>(); private listeners = new Set<() => void>(); private seq = 0;
  private tabHidden = false; private activeIds: readonly string[] = [];
  constructor(private o: { max: number; rotate: boolean }) {}
  setMax(max: number) { if (max !== this.o.max) { this.o = { ...this.o, max }; this.recompute(); } }
  /** 카드를 등록하거나 상태를 바꾼다 (처음 보는 id는 등록) */
  set(id: string, patch: Partial<Omit<LoopCard, 'active' | 'loops'>>) {
    const prev = this.cards.get(id);
    const next: LoopCard = { order: prev?.order ?? this.seq++, visible: false, hovered: false, pinned: false, asked: false, paused: false, reduced: false, once: false, loops: 0, failed: false, active: false, ...prev, ...patch };
    this.cards.set(id, next); this.recompute();
  }
  remove(id: string) { if (this.cards.delete(id)) this.recompute(); }
  setTabHidden(hidden: boolean) { if (hidden !== this.tabHidden) { this.tabHidden = hidden; this.recompute(); } }
  /** 한 바퀴를 마쳤다: 움직임 줄이기의 한 바퀴 재생은 여기서 끝나고, 그 밖에는 바퀴 수를 올려 덜 돈 카드에게 자리를 넘긴다 */
  loopDone(id: string) {
    const c = this.cards.get(id); if (!c) return;
    this.cards.set(id, c.reduced ? { ...c, once: false } : { ...c, loops: c.loops + 1 });
    this.recompute(c.reduced || this.o.rotate);
  }
  /** 몇 바퀴를 돌아야 다음 카드에게 넘기는지는 rotateAfterLoops로 loopDone을 부르는 쪽에서 센다 */
  active(): readonly string[] { return this.activeIds; }
  isActive(id: string): boolean { return this.activeIds.includes(id); }
  card(id: string): LoopCard | undefined { return this.cards.get(id); }
  subscribe = (f: () => void): (() => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  size(): number { return this.cards.size; }
  private recompute(force = false) {
    const next = chooseActive(this.cards, this.o.max, { rotate: this.o.rotate, tabHidden: this.tabHidden });
    for (const [id, c] of this.cards) if (c.active !== next.includes(id)) this.cards.set(id, { ...c, active: next.includes(id) });
    const same = next.length === this.activeIds.length && next.every((x) => this.activeIds.includes(x)); // 자리를 받은 카드가 같으면 순서만 바뀐 것은 알리지 않는다
    this.activeIds = same ? this.activeIds : next;
    if (!same || force) for (const f of this.listeners) f();
  }
}
