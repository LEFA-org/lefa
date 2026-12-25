// 브랜드 엔딩 크레딧(outro): 영상 끝에 3초 카드를 덧붙인다 (오버레이가 아니다). 순수 — 내보내기가 스냅샷을 얼리기 직전에 한 번 파생하고(프로젝트에는 저장하지 않는다),
// 내보내기 패널의 카드 그림(paintStill)도 같은 함수로 같은 카드를 만든다 — 미리보기와 내보내기가 같은 evaluate() · 같은 장면을 그린다.
// 카드 = 본편 뒤에 붙는 빈 사진 장면 하나(배경만, 전환 fade) + 글자 · 로고 줄들. 옵션이 켜지면 본편 마지막 장면의 옛 엔딩 카드(작품명 · by · 주소 줄)는 빠지고
// 이 카드가 그 자리를 대신한다 (옛 주소 줄은 카드의 링크 줄이 이어받는다 — 공개한 작품이 있을 때만). 숫자 · 문구는 모두 media-outro-config (TBD). 파생 id가 고정이라 이미 붙은 스냅샷에는 다시 붙이지 않는다 (Try again은 얼린 스냅샷 그대로)
import { MEDIA_ASPECTS, MEDIA_CONFIG, type MediaAspect } from '../media-config';
import { exportMaxSecondsFor } from '../media-export/config';
import { OUTRO_CONFIG, OUTRO_IDS } from '../media-outro-config';
import { creditBand } from './credit';
import { createClip, createScene, createTrack } from './ops';
import { maxTotalFrames, secondsToFrames, sortedScenes, SCENE_LIMITS, type Box, type Clip, type ProjectSnapshot, type TextStyle, type Track } from './schema';
import { defaultFormat, safeZoneRect } from './text';
import { estimateTextWidth, wrappedLineCount } from './text-measure';

const C = OUTRO_CONFIG;
const LINE = 1.3; // 글자 줄 높이 (render-plan LINE_HEIGHT와 같다 — 순환을 피해 여기 둔다)

/** 카드를 만드는 데 필요한 것 (서버가 프로젝트 · 프로필에서 모은다) */
export type OutroOpts = {
  /** false면 아무것도 붙이지 않는다 (같은 스냅샷을 돌려준다) */
  lefa: boolean;
  /** 카드에 넣을 내 로고 (프로젝트에 적용한 브랜드의 로고 파일 id). 없으면 null */
  logoAssetId: string | null;
  /** 작품명이 없을 때 쓸 이름 (프로젝트 이름) — 작품에 연결되지 않은 프로젝트 */
  title: string | null;
  /** 공개 핸들(@ 없이) · 표시 이름. 핸들이 먼저, 없으면 표시 이름 */
  handle: string | null; creator: string | null;
  /** false = "Designed by" 줄을 뺀다 (샘플 프로젝트: 원작자는 따로 있고 CC BY 크레딧 줄이 대신한다) */
  designedBy: boolean;
  /** 샘플 모델의 원작자 크레딧 줄이 그려진다 — Made with LEFA 줄이 그 띠 위로 올라간다 */
  credit: boolean;
};

export type OutroFit = { ok: true } | { ok: false; reason: 'too-long'; overSeconds: number } | { ok: false; reason: 'too-many-scenes' };

/** 카드의 길이 · 전환 길이 (프레임) */
export const outroFrames = (fps: number) => secondsToFrames(C.seconds, fps);
const fadeFrames = (fps: number) => Math.min(secondsToFrames(C.fadeSeconds, fps), outroFrames(fps) - 1);
/** 영상 전체 길이의 위 한도 (프레임) — 장면 규칙(SCENE_LIMITS.maxTotalSeconds)과 내보내기 한도 중 짧은 쪽 */
const maxFrames = (fps: number, templateSlug?: string | null) => Math.min(maxTotalFrames(fps, templateSlug), secondsToFrames(exportMaxSecondsFor(templateSlug), fps));
/** 엔딩을 붙일 수 있는 본편의 최대 길이 (초) — 영상 한도 − 카드 길이 */
export const outroMaxBodySeconds = (fps: number, templateSlug?: string | null) => (maxFrames(fps, templateSlug) - outroFrames(fps)) / fps;

/** 이 스냅샷에 카드가 이미 붙어 있다 */
export const hasOutro = (s: Pick<ProjectSnapshot, 'scenes'>) => s.scenes.some((sc) => sc.id === OUTRO_IDS.scene);

/** 카드를 붙일 수 있는지: 길이가 한도를 넘거나 장면이 가득이면 못 붙인다 (이미 붙어 있으면 붙일 수 있다 — 다시 붙이지 않을 뿐) */
export function outroFit(s: Pick<ProjectSnapshot, 'scenes' | 'durationFrames' | 'fps'> & { templateSlug?: string | null }): OutroFit {
  if (hasOutro(s)) return { ok: true };
  const over = s.durationFrames + outroFrames(s.fps) - maxFrames(s.fps, s.templateSlug);
  if (over > 0) return { ok: false, reason: 'too-long', overSeconds: Math.ceil((over / s.fps) * 10) / 10 };
  if (s.scenes.length >= SCENE_LIMITS.maxScenes) return { ok: false, reason: 'too-many-scenes' };
  return { ok: true };
}

/** 밝은 카드인가: 본편 마지막 장면이 3D 장면이고 그 배경이 어둡지 않다 (사진 · 영상 장면은 배경이 보이지 않아 어두운 카드) */
export function isLightOutro(s: Pick<ProjectSnapshot, 'scenes'>): boolean {
  const last = sortedScenes(s.scenes).filter((sc) => sc.id !== OUTRO_IDS.scene).at(-1);
  return !!last && last.kind === 'model' && !(C.darkBackgrounds as readonly string[]).includes(last.environment.background);
}

/** "Designed by @handle" (핸들이 없으면 표시 이름). 줄이 없으면 null */
export function designedByText(o: Pick<OutroOpts, 'handle' | 'creator' | 'designedBy'>): string | null {
  if (!o.designedBy) return null;
  const h = o.handle?.trim().replace(/^@+/, ''); const n = o.creator?.trim();
  const who = h ? `@${h}` : n || null;
  return who ? `${C.text.designedBy} ${who}` : null;
}

type Layout = { title: Box | null; by: Box | null; logo: Box | null; link: Box | null; mark: Box; wordmark: Box };
/** 링크 줄의 글 (기본 영어 문구 — 줄 수를 재는 데만 쓴다. 화면 언어 문구는 그리는 쪽이 같은 상자에 그린다) */
const linkText = (address: string) => defaultFormat({ binding: 'work-link', address });
/**
 * 한 비율의 카드 자리 (0..1 상자). 작품명 묶음(내 로고 · 작품명 · Designed by)은 안전영역 안 세로 가운데 쯤, Made with LEFA 줄은 안전영역 아래쪽.
 * 링크 줄(o.link = 작품 주소)이 있으면 묶음과 Made with LEFA 줄 사이에 놓고, 묶음의 아래 한계를 링크 줄 위로 올린다 (작품명이 두 줄이어도 겹치지 않는다).
 * 작품명 상자의 높이는 실제 줄 수(1 ~ 2줄)로 — 글자 넓이 표(text-measure)로 잰다
 */
export function outroLayout(aspect: MediaAspect, o: { title: string | null; by: boolean; logo: boolean; credit: boolean; link?: string | null }): Layout {
  const [W, H] = MEDIA_CONFIG.image.size[aspect]; const u = Math.min(W, H) / 1080; const z = safeZoneRect(aspect); const land = W > H;
  const tw = W * C.titleWidth[land ? 'landscape' : 'portrait']; const tpx = C.size.title * u;
  const lines = o.title ? Math.min(C.titleMaxLines, wrappedLineCount(o.title, tw, tpx, 700)) : 0;
  const parts: { key: 'logo' | 'title' | 'by'; h: number }[] = [];
  if (o.logo) parts.push({ key: 'logo', h: C.size.creatorLogo * u });
  if (o.title) parts.push({ key: 'title', h: lines * tpx * LINE });
  if (o.by) parts.push({ key: 'by', h: C.size.by * u * LINE });
  const total = parts.reduce((a, p) => a + p.h, 0) + Math.max(0, parts.length - 1) * C.gap * u;
  const zTop = z.y * H, zBottom = (z.y + z.h) * H;
  // Made with LEFA 줄 (아래) → 링크 줄 → 작품명 묶음 순으로 아래에서부터 자리를 정한다
  const mk = C.size.mark * u; const wpx = C.size.wordmark * u; const gap = C.markGap * u;
  const textW = estimateTextWidth(C.text.wordmark, wpx, 500); const rowW = mk + gap + textW;
  const cy = (z.y + C.markCenter * z.h) * H - (o.credit ? creditBand(aspect).h * H : 0);
  let link: Box | null = null; let stackBottom = zBottom;
  if (o.link) {
    const lpx = C.size.link * u; const n = Math.min(C.link.maxLines, wrappedLineCount(linkText(o.link), tw, lpx, C.link.weight)); const lh = n * lpx * LINE;
    const bottom = cy - mk / 2 - C.link.gap * u;
    link = { x: (W - tw) / 2 / W, y: (bottom - lh) / H, w: tw / W, h: lh / H };
    stackBottom = bottom - lh - C.gap * u;
  }
  let y = Math.max(zTop, Math.min(stackBottom - total, (z.y + C.stackCenter * z.h) * H - total / 2));
  const at: Partial<Record<'logo' | 'title' | 'by', Box>> = {};
  for (const p of parts) {
    const w = p.key === 'logo' ? p.h : tw; // 로고는 정사각, 글자는 작품명 폭
    at[p.key] = { x: (W - w) / 2 / W, y: y / H, w: w / W, h: p.h / H }; y += p.h + C.gap * u;
  }
  // Made with LEFA 줄: [로고][글자] 한 줄을 가로 가운데에. 크레딧 줄이 있으면 그 띠 위로
  const mark: Box = { x: (W - rowW) / 2 / W, y: (cy - mk / 2) / H, w: mk / W, h: mk / H };
  // 글자 상자는 어림 넓이보다 조금 넉넉히 (줄바꿈이 생기지 않게)
  const wordmark: Box = { x: ((W - rowW) / 2 + mk + gap) / W, y: (cy - (wpx * LINE) / 2) / H, w: (textW * 1.15 + 4 * u) / W, h: (wpx * LINE) / H };
  return { title: at.title ?? null, by: at.by ?? null, logo: at.logo ?? null, link, mark, wordmark };
}

/** 한 비율의 자리를 클립 상자(프로젝트 비율)와 따로 둔 자리(나머지 비율)로 */
function placed(s: ProjectSnapshot, pick: (l: Layout) => Box | null, o: Parameters<typeof outroLayout>[1]): Pick<Clip, 'box' | 'boxes'> {
  const boxes: Partial<Record<MediaAspect, Box>> = {};
  for (const a of MEDIA_ASPECTS) { if (a === s.aspect) continue; const b = pick(outroLayout(a, o)); if (b) boxes[a] = b; }
  return { box: pick(outroLayout(s.aspect, o)), boxes };
}

/**
 * 본편 뒤에 카드를 붙인다. 순수 · 멱등 · 원본은 그대로 (새 스냅샷):
 *  - o.lefa가 false이거나 이미 붙어 있으면 같은 스냅샷
 *  - 길이가 한도(영상 한도 − 카드 길이)를 넘거나 장면이 가득이면 { error }
 *  - 마지막 장면의 옛 엔딩 카드(작품명 · by · 주소 줄 — 마지막 장면 안에서 시작하는 title · creator · work-link 글자)는 뺀다 (장면이 하나뿐이면 그대로 — 그 글자가 첫 화면이다)
 *  - 끝까지 이어진 음원 클립은 카드 끝까지 늘린다
 */
export function withOutro(s: ProjectSnapshot, o: OutroOpts): ProjectSnapshot | { error: 'too-long' | 'too-many-scenes' } {
  if (!o.lefa || hasOutro(s)) return s;
  const fit = outroFit(s); if (!fit.ok) return { error: fit.reason };
  const fps = s.fps; const n = outroFrames(fps); const start = s.durationFrames; const scenes = sortedScenes(s.scenes); const last = scenes.at(-1)!;
  const light = isLightOutro(s); const look = light ? C.light : C.dark; const ink = look.ink;
  const title = s.work.title?.trim() || o.title?.trim() || null;
  const by = designedByText(o); const logo = o.logoAssetId;
  const link = s.work.link?.trim() || null; // 공개한 작품이 있을 때만 링크 줄이 있다 (work-link 바인딩이 같은 값으로 그린다)
  const layoutOpts = { title, by: !!by, logo: !!logo, credit: o.credit, link };

  // 옛 엔딩 카드는 빼고, 끝까지 이어진 음원은 카드 끝까지
  const gone = (c: Clip) => scenes.length > 1 && c.startFrame >= last.startFrame && !!c.text && (c.text.binding === 'title' || c.text.binding === 'creator' || c.text.binding === 'work-link');
  const body: Track[] = s.tracks.flatMap((t): Track[] => {
    if (t.type === 'text' && t.clips.some(gone)) { const clips = t.clips.filter((c) => !gone(c)); return clips.length ? [{ ...t, clips }] : []; }
    if (t.type === 'audio') return [{ ...t, clips: t.clips.map((c) => (c.startFrame + c.durationFrames >= start ? { ...c, durationFrames: c.durationFrames + n, outFrame: c.outFrame + n } : c)) }];
    return [t];
  });

  const clip = (id: string, type: Clip['type'], at: number, extra: Partial<Clip>): Clip => {
    const off = Math.max(0, Math.min(secondsToFrames(at, fps), n - 2));
    return createClip({ id, type, startFrame: start + off, durationFrames: n - off, fadeInFrames: secondsToFrames(C.fadeInSeconds, fps), fadeOutFrames: secondsToFrames(C.fadeOutSeconds, fps), ...extra });
  };
  const text = (content: string, size: number, weight: 400 | 500 | 700, align: TextStyle['align']): Partial<Clip> => ({ text: { binding: 'custom', content }, textStyle: { size, weight, color: ink, align } });
  const track = (id: string, name: string, type: Track['type'], c: Clip, z: number): Track => createTrack({ id, type, name, zIndex: z, clips: [c] });
  const added: Track[] = [];
  if (logo) added.push(track(OUTRO_IDS.logo, 'Outro logo', 'overlay', clip('outro-logo', 'overlay', C.at.title, { assetId: logo, ...placed(s, (l) => l.logo, layoutOpts) }), 41));
  if (title) added.push(track(OUTRO_IDS.title, 'Outro title', 'text', clip('outro-title', 'text', C.at.title, { ...text(title, C.size.title, 700, 'center'), ...placed(s, (l) => l.title, layoutOpts) }), 42));
  if (by) added.push(track(OUTRO_IDS.by, 'Outro by', 'text', clip('outro-by', 'text', C.at.by, { ...text(by, C.size.by, 500, 'center'), opacity: C.byAlpha, ...placed(s, (l) => l.by, layoutOpts) }), 43));
  if (link) added.push(track(OUTRO_IDS.link, 'Outro link', 'text', clip('outro-link', 'text', C.at.link, { text: { binding: 'work-link', content: '' }, textStyle: { size: C.size.link, weight: C.link.weight, color: ink, align: 'center' }, opacity: C.byAlpha, ...placed(s, (l) => l.link, layoutOpts) }), 44));
  added.push(track(OUTRO_IDS.mark, 'Outro mark', 'overlay', clip('outro-mark', 'overlay', C.at.mark, { shape: 'lefa-mark', opacity: C.markAlpha, textStyle: { size: C.size.mark, weight: 700, color: ink, align: 'center' }, ...placed(s, (l) => l.mark, layoutOpts) }), 45));
  added.push(track(OUTRO_IDS.wordmark, 'Outro wordmark', 'text', clip('outro-wordmark', 'text', C.at.mark, { ...text(C.text.wordmark, C.size.wordmark, 500, 'left'), opacity: C.markAlpha, ...placed(s, (l) => l.wordmark, layoutOpts) }), 46));

  const scene = createScene({
    id: OUTRO_IDS.scene, name: 'Outro', order: Math.max(...s.scenes.map((x) => x.order)) + 1, startFrame: start, durationFrames: n, kind: 'media', assetRefs: [],
    // 엔딩 카드는 Lefa 자신의 모습이라 사용자의 배경 사진을 잇지 않는다 (backgroundImage 없음이 맞다)
    environment: { background: look.background as never, lighting: { preset: 'studio-3-point', intensity: 1, azimuthDeg: 35 } },
    transition: { type: 'fade', durationFrames: fadeFrames(fps) },
  });
  return {
    ...s, durationFrames: start + n, scenes: [...s.scenes, scene], tracks: [...body, ...added],
    assets: logo && !s.assets.some((a) => a.id === logo) ? [...s.assets, { id: logo, kind: 'image' }] : s.assets,
  };
}

/** 카드가 다 떠오른 프레임 (카드 그림 · 마지막 장면 확인용 — 마지막에 사라지기 전): 카드 시작 + 1.2초쯤. 카드가 없으면 null */
export function outroStillFrame(s: Pick<ProjectSnapshot, 'scenes' | 'fps' | 'durationFrames'>): number | null {
  const sc = s.scenes.find((x) => x.id === OUTRO_IDS.scene); if (!sc) return null;
  return Math.min(s.durationFrames - 1, sc.startFrame + secondsToFrames(C.seconds - C.fadeOutSeconds - 0.1, s.fps));
}

/** 카드에 넣을 수 있는 내 로고: 프로젝트에 적용한 브랜드의 로고 파일이 이 프로젝트의 파일로 준비돼 있을 때만 (없으면 null) */
export function outroLogoOf(s: Pick<ProjectSnapshot, 'brand'>, assets: readonly { id: string; kind: string; status: string }[]): string | null {
  const id = s.brand?.logoAssetId ?? null;
  return id && assets.some((a) => a.id === id && a.kind === 'image' && a.status === 'ready') ? id : null;
}

/**
 * 내보내기 소스(서버 exportSource · 화면 로더)에서 카드 옵션을: 작품이 없으면 프로젝트 이름, 샘플 모델이면 "Designed by"는 빼고(원작자 크레딧 줄이 대신) 크레딧 줄이 그려진다.
 * 서버(스냅샷 얼리기)와 내보내기 패널의 카드 그림이 같은 값을 쓴다
 */
export function outroOptsOf(src: { project: { title: string; model: { sample: boolean; credit: string | null } | null }; creator: string | null; handle: string | null }, o: { lefa: boolean; logoAssetId: string | null }): OutroOpts {
  return { lefa: o.lefa, logoAssetId: o.logoAssetId, title: src.project.title, handle: src.handle, creator: src.creator, designedBy: !src.project.model?.sample, credit: !!src.project.model?.credit };
}
