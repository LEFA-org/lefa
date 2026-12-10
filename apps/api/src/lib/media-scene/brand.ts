// 브랜드 적용 (ML-105 · ML-116): 프리셋의 색 · 글자 모양 · 로고 · 손잡이 · 끝맺는 말을 프로젝트 그래프에 입힌다. 순수 — 편집기 · Quick Create · 새 프로젝트가 같이 쓴다.
// 새 스냅샷 하나를 돌려준다 (되돌리기 한 단계). 사람이 바꾼 값은 mode 'all'일 때만 덮어쓴다:
//  - 'unchanged'(기본): 템플릿 · 글자 프리셋 · 지난번 브랜드가 정한 값 그대로인 것만 바꾸고, 사람이 고친 것은 건너뛴다(skipped에 센다)
//  - 'all': 모든 글자에 ("Apply to all text")
// 로고는 템플릿의 로고 자리(track-overlay-logo)를 쓰고, 없으면 마지막 장면의 안전영역 오른쪽 위에. 브랜드에 로고가 없으면 있던 로고를 지우지 않는다.
// 손잡이는 브랜드 몫의 글자 트랙(마지막 장면, 안전영역 왼쪽 위 — 로고 자리를 비운다). 끝맺는 말은 엔딩 문구 한 줄(CTA_TRACK — Quick의 Closing line)의 기본값:
// 브랜드를 입히면 그 줄에 채워지고, 사람이 Quick에서 쓴 글은 'all'이 아니면 덮어쓰지 않는다 (엔딩의 행동 유도는 하나)
import { brandColor, type AppliedBrand, type BrandData } from './brand-data';
import { endingLineClip, endingLineOf, setEndingLine } from './closing-line';
import { BRAND_HANDLE_TRACK, CTA_TRACK } from './ending';
import { elementBox } from './media-clip';
import { createClip, createTrack, uniqueId, type OpResult } from './ops';
import { secondsToFrames, sortedScenes, type Box, type Clip, type ProjectSnapshot, type TextStyle, type Track } from './schema';
import { TEMPLATE_TEXT_COLOR } from './templates';
import { safeZoneRect } from './text';
import { lineHeightFrac } from './text-edit';

export type BrandMode = 'all' | 'unchanged';
export type BrandRole = 'title' | 'body' | 'outro';
export type BrandResult = (OpResult & { skipped: number });

/** outro = 예전 버전이 따로 만들던 끝맺는 말 줄 (지금은 엔딩 문구 줄 CTA_TRACK에 합쳤다 — 다시 입히면 그 줄로 옮긴다) */
export const BRAND_TRACKS = { outro: 'track-text-brand-outro', handle: BRAND_HANDLE_TRACK, logo: 'track-overlay-logo' } as const;
/** 브랜드 글자의 크기 (짧은 변 1080 기준 px — 템플릿 글자와 같은 단위). TBD */
export const BRAND_TEXT = { outro: { size: 48, lines: 2 }, handle: { size: 32, lines: 1 } } as const;

/** 템플릿 · 글자 프리셋이 정하는 값 — 이것과 같으면 "사람이 고치지 않은" 글자 */
const DEFAULT_WEIGHTS: Record<BrandRole, readonly number[]> = { title: [700], body: [400, 500], outro: [700] };
const DEFAULT_ALIGNS = ['left', 'center'];
const DEFAULT_COLORS = [TEMPLATE_TEXT_COLOR.dark, TEMPLATE_TEXT_COLOR.light];

/** 글자의 쓰임: 브랜드 트랙 → 끝맺는 말 · 둘째 줄, 큰 "직접 쓴 글"(행동 유도) → 끝맺는 말, 작품 이름 · 큰 글자 → 제목, 나머지 → 둘째 줄 */
export function brandRole(track: Pick<Track, 'id'>, c: Pick<Clip, 'text' | 'textStyle'>): BrandRole {
  if (track.id === BRAND_TRACKS.outro || (track.id === CTA_TRACK && c.text?.binding === 'custom')) return 'outro';
  if (track.id === BRAND_TRACKS.handle) return 'body';
  const size = c.textStyle?.size ?? 0;
  if (c.text?.binding === 'custom' && size >= 56) return 'outro';
  if (c.text?.binding === 'title' || size >= 56) return 'title';
  return 'body';
}

const weightOf = (d: BrandData, role: BrandRole) => (role === 'body' ? d.bodyWeight : d.titleWeight);
/** 브랜드가 이 쓰임의 글자에 주는 모양 (크기는 그대로) */
export const brandStyle = (st: TextStyle, d: BrandData, role: BrandRole): TextStyle => ({ ...st, color: brandColor(d, role), weight: weightOf(d, role), align: d.align });

/** 사람이 모양을 고친 글자인지: 색 · 굵기 · 정렬 중 하나라도 템플릿 · 프리셋 · 지난번 브랜드의 값이 아니면 고친 것 */
export function styleTouched(st: TextStyle, role: BrandRole, prev: BrandData | null): boolean {
  const colors = [...DEFAULT_COLORS, ...(prev ? [brandColor(prev, role)] : [])];
  const weights = [...DEFAULT_WEIGHTS[role], ...(prev ? [weightOf(prev, role)] : [])];
  const aligns = [...DEFAULT_ALIGNS, ...(prev ? [prev.align] : [])];
  return !colors.includes(st.color.toLowerCase()) || !weights.includes(st.weight) || !aligns.includes(st.align);
}

/** 브랜드 글자 상자: 안전영역 왼쪽 위, 로고 자리(오른쪽 위) 앞까지. 끝맺는 말 밑에 손잡이 */
export function brandTextBox(s: Pick<ProjectSnapshot, 'aspect'>, which: 'outro' | 'handle', below: Box | null): Box {
  const z = safeZoneRect(s.aspect); const logo = elementBox(s.aspect, 'top-right');
  const w = Math.max(z.w * 0.4, logo.x - z.x - 0.02);
  const h = lineHeightFrac(s.aspect, BRAND_TEXT[which].size) * BRAND_TEXT[which].lines;
  return { x: z.x, y: below ? below.y + below.h : z.y, w, h };
}

/**
 * 브랜드를 입힌다. 바뀐 것이 없어도 새 스냅샷 (snapshot.brand = 이번 브랜드 — 다음 적용의 "지난번 값").
 * skipped = 사람이 고쳐서 건너뛴 글자 · 로고 수 (mode 'all'이면 늘 0) — 0보다 크면 화면이 "모든 글자에 / 고치지 않은 것만"을 묻는다
 */
export function applyBrand(s: ProjectSnapshot, brand: AppliedBrand, mode: BrandMode = 'unchanged'): BrandResult {
  const d = brand.data; const prev = s.brand?.data ?? null; const prevLogo = s.brand?.logoAssetId ?? null;
  const last = sortedScenes(s.scenes).at(-1);
  if (!last) return { ok: false, reason: 'not-found', skipped: 0 };
  let skipped = 0;
  const fade = Math.min(secondsToFrames(0.3, s.fps), Math.floor(last.durationFrames / 3));
  const span = { startFrame: last.startFrame, durationFrames: last.durationFrames, fadeInFrames: fade };

  // 1. 있는 글자의 색 · 굵기 · 정렬 (잠근 트랙 · 클립은 그대로)
  let tracks: Track[] = s.tracks.map((t) => {
    if (t.type !== 'text' || t.locked || t.id === BRAND_TRACKS.outro || t.id === BRAND_TRACKS.handle) return t;
    const clips = t.clips.map((c) => {
      if (!c.textStyle || c.locked) return c;
      if (t.id === CTA_TRACK && c.text?.binding === 'custom') return c; // 엔딩 문구는 아래 2에서 (브랜드의 끝맺는 말 모양)
      const role = brandRole(t, c);
      if (mode === 'unchanged' && styleTouched(c.textStyle, role, prev)) { skipped++; return c; }
      return { ...c, textStyle: brandStyle(c.textStyle, d, role) };
    });
    return { ...t, clips };
  });

  // 2. 끝맺는 말 → 엔딩 문구 줄 · 손잡이 (브랜드 몫의 트랙). 사람이 고친 글(내용 · 모양)은 'all'이 아니면 그대로
  const ids = new Set<string>();
  const freshId = (prefix: string) => { let id = uniqueId({ ...s, tracks }, prefix); let n = 2; while (ids.has(id)) id = `${prefix}-${n++}`; ids.add(id); return id; };
  const zTop = () => Math.max(9, ...tracks.map((t) => t.zIndex)) + 1;
  // 2a. 예전 버전이 따로 만든 끝맺는 말 줄: 브랜드가 둔 그대로면 빼고 (아래에서 엔딩 문구 줄에 채운다), 고쳤으면 남긴다
  const legacy = tracks.findIndex((t) => t.id === BRAND_TRACKS.outro);
  if (legacy >= 0) {
    const t = tracks[legacy]!; const was = prev ? prev.outro : null;
    if (t.locked) skipped += t.clips.length;
    else if (mode === 'all' || t.clips.every((c) => c.text?.content === was && (!c.textStyle || !styleTouched(c.textStyle, 'outro', prev)))) tracks = tracks.filter((_, i) => i !== legacy);
    else skipped += t.clips.length;
  }
  {
    const value = d.outro; const was = prev ? prev.outro : null;
    const base = { ...s, tracks }; const cur = endingLineOf(base); let filled = false;
    // 줄이 비었거나 지난번 브랜드가 채운 그대로면 브랜드가 새로 (브랜드에 글이 없으면 비운다 — 주소 줄로 돌아간다). 사람이 쓴 글은 건너뛴다
    if (value && cur !== value) {
      if (mode === 'all' || cur === '' || cur === was) { const r = setEndingLine(base, value); if (r.ok) { tracks = r.snapshot.tracks; filled = true; } else skipped++; }
      else skipped++;
    } else if (!value && cur && cur === was) { const r = setEndingLine(base, ''); if (r.ok) tracks = r.snapshot.tracks; }
    // 엔딩 문구의 모양 (색 · 굵기 · 정렬 — 브랜드의 끝맺는 말 모양): 템플릿 · 지난번 브랜드가 둔 그대로면. 사람이 모양을 고친 줄은 그대로
    const slot = endingLineClip({ ...s, tracks });
    if (slot && slot.clip.text?.binding === 'custom' && slot.clip.textStyle && !slot.clip.locked && !slot.track.locked
      && (filled || mode === 'all' || !styleTouched(slot.clip.textStyle, 'body', prev) || !styleTouched(slot.clip.textStyle, 'outro', prev))) {
      if (!value && !filled && mode !== 'all') { /* 브랜드에 끝맺는 말이 없으면 사람이 쓴 글의 모양은 그대로 */ } else {
      const st = brandStyle(slot.clip.textStyle, d, 'outro');
      tracks = tracks.map((t) => (t.id !== CTA_TRACK ? t : { ...t, clips: t.clips.map((c) => (c === slot.clip ? { ...c, textStyle: st } : c)) }));
      }
    }
  }
  // 마지막 장면 안전영역 맨 위에 이미 있는 글자(엔딩 카드의 세부 — 부품 수, 계획 3.5) 밑에서 시작한다 — 겹치지 않게
  const top = safeZoneRect(s.aspect).y;
  let above: Box | null = null;
  for (const t of tracks) if (t.type === 'text' && !t.hidden && t.id !== BRAND_TRACKS.handle) for (const c of t.clips) {
    if (c.box && c.box.y <= top + 1e-6 && c.startFrame < last.startFrame + last.durationFrames && c.startFrame + c.durationFrames > last.startFrame && (!above || c.box.y + c.box.h > above.y + above.h)) above = c.box;
  }
  for (const which of ['handle'] as const) {
    const trackId = BRAND_TRACKS[which]; const value = d[which]; const before = prev ? prev[which] : null;
    const role: BrandRole = 'body';
    const at = tracks.findIndex((t) => t.id === trackId);
    const mine = (c: Clip) => mode === 'all' || (c.text?.content === before && (!c.textStyle || !styleTouched(c.textStyle, role, prev)));
    if (at >= 0) {
      const t = tracks[at]!;
      if (t.locked) { skipped += t.clips.length; above = t.clips[0]?.box ?? above; continue; }
      if (!value) {
        // 브랜드에 이 글이 없다: 지난번 브랜드가 둔 그대로면 뺀다, 고쳤으면 남긴다
        if (t.clips.every(mine)) { tracks = tracks.filter((_, i) => i !== at); continue; }
        skipped += t.clips.filter((c) => !mine(c)).length; above = t.clips[0]?.box ?? above; continue;
      }
      tracks = tracks.map((x, i) => (i !== at ? x : {
        ...x, clips: x.clips.map((c) => {
          if (c.locked || !mine(c)) { skipped++; return c; }
          return { ...c, text: { binding: 'custom' as const, content: value }, textStyle: brandStyle(c.textStyle ?? { size: BRAND_TEXT[which].size, weight: 400, color: '#ffffff', align: 'left' }, d, role) };
        }),
      }));
      above = tracks[at]!.clips[0]?.box ?? above;
      continue;
    }
    if (!value) continue;
    const box = brandTextBox(s, which, above); above = box;
    const clip = createClip({
      id: freshId(`brand-${which}`), type: 'text', ...span, box, text: { binding: 'custom', content: value },
      textStyle: brandStyle({ size: BRAND_TEXT[which].size, weight: 400, color: '#ffffff', align: 'left' }, d, role),
    });
    tracks = [...tracks, createTrack({ id: trackId, type: 'text', name: 'Handle', zIndex: zTop(), clips: [clip] })];
  }

  // 3. 로고: 템플릿의 로고 자리에 바꿔 끼우거나, 없으면 마지막 장면 오른쪽 위에
  let assets = s.assets;
  if (brand.logoAssetId) {
    const logoId = brand.logoAssetId;
    if (!assets.some((a) => a.id === logoId)) assets = [...assets, { id: logoId, kind: 'image' }];
    const at = tracks.findIndex((t) => t.id === BRAND_TRACKS.logo);
    if (at >= 0) {
      const t = tracks[at]!;
      tracks = tracks.map((x, i) => (i !== at ? x : {
        ...x, clips: x.clips.map((c) => {
          if (c.assetId === logoId) return c;
          // 지난번 브랜드의 로고가 아니면 사람이 고른 로고 (프로젝트 로고 포함)
          if (t.locked || c.locked || (mode === 'unchanged' && c.assetId !== prevLogo)) { skipped++; return c; }
          return { ...c, assetId: logoId };
        }),
      }));
    } else {
      const clip = createClip({ id: freshId('logo'), type: 'overlay', ...span, box: elementBox(s.aspect, 'top-right'), assetId: logoId });
      tracks = [...tracks, createTrack({ id: BRAND_TRACKS.logo, type: 'overlay', name: 'Logo', zIndex: Math.max(30, zTop()), clips: [clip] })];
    }
  }

  return { ok: true, snapshot: { ...s, assets, tracks, brand }, skipped };
}
