// 안전영역을 바꾼 뒤(MEDIA_CONFIG.safeZone) 예전 프로젝트의 글자 자리: 글자 상자(Clip.box)는 스냅샷에 저장되고 안전영역은 그릴 때 계산하므로,
// 예전 선(MEDIA_CONFIG.safeZoneLegacy) 기준으로 템플릿이 둔 글자는 새 안전영역 밖에 남는다 — 불러올 때 새 자리로 옮긴다. 순수 · 멱등.
// 템플릿이 둔 그대로인 글자만 (가로가 안전영역 폭 그대로이고 위 끝이 옛 위쪽 선에 붙었거나 아래 끝이 옛 둘째 줄 · 제목 · 주소 줄 자리인 것) — 사람이 옮기거나 크기를 바꾼 글자는 그대로 두고 점검이 알린다.
// 템플릿의 자리는 모두 안전영역의 위(세부) 또는 아래(제목 · 둘째 줄 · 주소 줄) 가장자리에서 센 거리라서 가장자리만큼 같이 옮기면 된다 (높이 · 글자 사이 간격은 그대로)
import { MEDIA_CONFIG } from '../media-config';
import { TITLE_CONFIG } from '../media-direction-config';
import { BRAND_TRACKS, brandStyle } from './brand';
import { endingLineClip, endingLineOf, setEndingLine } from './closing-line';
import { CTA_TRACK } from './ending';
import type { Box, Clip, ProjectSnapshot } from './schema';
import { SLOT_STYLE, textRulesOf } from './title-slot';
import { safeZoneRect } from './text';
import { lineHeightFrac } from './text-edit';

const EPS = 1e-4;
const near = (a: number, b: number) => Math.abs(a - b) < EPS;

/** 예전 선 기준 안전영역 상자 (0..1). 예전 값이 없는 비율이면 null */
function legacyRect(s: Pick<ProjectSnapshot, 'aspect'>): Box | null {
  const z = MEDIA_CONFIG.safeZoneLegacy[s.aspect]; if (!z) return null;
  const [w, h] = MEDIA_CONFIG.image.size[s.aspect];
  return { x: z.left / w, y: z.top / h, w: 1 - (z.left + z.right) / w, h: 1 - (z.top + z.bottom) / h };
}

export function migrateLegacyZone(s: ProjectSnapshot): ProjectSnapshot {
  const old = legacyRect(s); if (!old) return s;
  const cur = safeZoneRect(s.aspect);
  const dTop = cur.y - old.y, dBottom = cur.y + cur.h - (old.y + old.h);
  if (near(dTop, 0) && near(dBottom, 0) && near(cur.x, old.x) && near(cur.w, old.w)) return s;
  // 아래 끝이 될 수 있는 자리: 둘째 줄 · 제목(둘째 줄 위) · 주소 줄(제목 위 — 제목 줄 수만큼 · 제목이 없으면 둘째 줄 위). 스타일이 바꾼 글자 크기도
  const bottoms: number[] = [];
  for (const r of [textRulesOf(s), SLOT_STYLE]) {
    const sub = lineHeightFrac(s.aspect, r.sub.size), title = lineHeightFrac(s.aspect, r.title.size);
    const b = old.y + old.h;
    bottoms.push(b, b - sub);
    for (let n = 1; n <= TITLE_CONFIG.maxLines; n++) bottoms.push(b - sub - n * title);
  }
  const fullWidth = (b: Box) => near(b.x, old.x) && near(b.w, old.w);
  const moveTo = (b: Box, dy: number): Box => ({ x: cur.x, w: cur.w, y: b.y + dy, h: b.h });
  const place = (c: Clip, brand: boolean): Clip => {
    const b = c.box;
    if (!b || c.locked || c.moved || c.targetIds.length || !near(b.x, old.x) || (!brand && !fullWidth(b))) return c;
    if (brand) return b.y > old.y - EPS ? { ...c, box: { ...b, x: cur.x, y: b.y + dTop } } : c;
    if (near(b.y, old.y)) return { ...c, box: moveTo(b, dTop) };
    if (bottoms.some((x) => near(b.y + b.h, x))) return { ...c, box: moveTo(b, dBottom) };
    return c;
  };
  let changed = false;
  const tracks = s.tracks.map((t) => {
    if (t.type !== 'text' || t.locked) return t;
    const brand = t.id === BRAND_TRACKS.outro || t.id === BRAND_TRACKS.handle;
    const clips = t.clips.map((c) => place(c, brand));
    if (clips.every((c, i) => c === t.clips[i])) return t;
    changed = true; return { ...t, clips };
  });
  return changed ? { ...s, tracks } : s;
}

/**
 * 예전 버전은 브랜드의 끝맺는 말을 따로 줄(BRAND_TRACKS.outro)로 만들어 엔딩 문구 줄(CTA_TRACK)과 행동 유도가 둘이 됐다. 지금은 엔딩 문구 줄 하나 —
 * 브랜드가 둔 그대로인 옛 줄은 불러올 때 그 줄로 합친다 (사람이 쓴 엔딩 문구가 있으면 그것이 이기고 옛 줄은 뺀다). 고친 줄 · 잠근 줄은 그대로. 순수 · 멱등
 */
export function mergeLegacyBrandOutro(s: ProjectSnapshot): ProjectSnapshot {
  const t = s.tracks.find((x) => x.id === BRAND_TRACKS.outro); const outro = s.brand?.data.outro;
  if (!t || t.locked || !outro || !t.clips.length || !t.clips.every((c) => !c.locked && c.text?.content === outro)) return s;
  const without = { ...s, tracks: s.tracks.filter((x) => x !== t) };
  if (endingLineOf(without)) return without;
  const r = setEndingLine(without, outro);
  if (!r.ok) return s;
  // 합친 줄은 브랜드가 둔 글이니 새로 입힐 때(applyBrand)와 같은 모양 — 옛 줄의 색 · 굵기가 이 줄에 이어진다 (그냥 글만 바꾸면 둘째 줄 모양이 된다)
  const slot = endingLineClip(r.snapshot);
  if (!slot || !slot.clip.textStyle || !s.brand) return r.snapshot;
  const st = brandStyle(slot.clip.textStyle, s.brand.data, 'outro');
  return { ...r.snapshot, tracks: r.snapshot.tracks.map((x) => (x.id !== CTA_TRACK ? x : { ...x, clips: x.clips.map((c) => (c === slot.clip ? { ...c, textStyle: st } : c)) })) };
}
