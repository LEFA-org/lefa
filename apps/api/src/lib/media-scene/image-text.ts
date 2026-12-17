// 이미지 모드 글자 패널의 순수 계산 (D25 FT-MI-T0~TM1 — 글자 레이어를 고르면 오른쪽 칸이 글자 패널로 바뀐다). 웹 패널 · 캔버스 선택 · 테스트가 같이 쓴다.
// 장면 스키마는 그대로다: 글꼴은 textStyle.family, 글자 색은 textStyle.color (영상 Fine-tune 글자 패널이 이미 쓰는 칸). 그리는 쪽은 text-look의 fontStack · canvasFont 하나.
import { DEFAULT_FONT_ID, TEXT_FONTS, type FontScript, type TextFont } from '../media-text-style-config';
import { TEXT_EDIT_CONFIG } from '../media-editor-text-config';
import type { Box, Clip, MediaAspect, ProjectSnapshot, TextStyle, Track } from './schema';
import { sortedScenes } from './schema';
import { boxLines, resizeTextBox, setTextLines, textLinesNeeded } from './text-edit';

/** 편집기가 "고른 것"으로 가진 모양 (web panels.ts의 EditorSelection과 같다) — 이 파일은 react를 모르니 같은 모양을 적어 둔다 */
export type PickSelection =
  | { kind: 'scene'; id: string }
  | { kind: 'clip'; id: string; trackId: string }
  | { kind: 'animation'; id: string; sceneId: string }
  | null;

/** 지금 고른 것이 글자 클립이면 그 클립과 줄 (스냅샷에 아직 있을 때만). 로고 · 사진 · 장면이면 null — 오른쪽 칸은 지금 그대로 */
export function selectedTextClip(s: ProjectSnapshot, sel: PickSelection): { clip: Clip; track: Track } | null {
  if (!sel || sel.kind !== 'clip') return null;
  const track = s.tracks.find((t) => t.id === sel.trackId);
  if (!track || track.type !== 'text') return null;
  const clip = track.clips.find((c) => c.id === sel.id);
  return clip ? { clip, track } : null;
}

/**
 * 캔버스에서 글자를 눌렀다(clipId) 풀었다(null) → 편집기의 고른 것. Layers 목록과 캔버스가 같은 상태 하나를 쓴다:
 * 글자는 { clip, trackId }, 풀면 첫 장면 (이미지 전체). 스냅샷에 없는 글자를 가리키면 이미지 전체로
 */
export function textPick(s: ProjectSnapshot, clipId: string | null): PickSelection {
  const scene = sortedScenes(s.scenes)[0];
  const whole: PickSelection = scene ? { kind: 'scene', id: scene.id } : null;
  if (!clipId) return whole;
  const track = s.tracks.find((t) => t.type === 'text' && t.clips.some((c) => c.id === clipId));
  return track ? { kind: 'clip', id: clipId, trackId: track.id } : whole;
}

/** 캔버스가 "고른 글자"로 읽는 값: 글자 클립이면 그 id, 아니면 null (로고 · 사진을 골랐을 때 캔버스의 글자 테두리는 없다) */
export function pickedTextId(s: ProjectSnapshot, sel: PickSelection): string | null {
  return selectedTextClip(s, sel)?.clip.id ?? null;
}

// ── 글꼴 ──

/** 글꼴을 바꾼다. 기본 글꼴은 family를 비운다 (저장한 모양이 기본 글꼴 글자와 같다 — 영상 Fine-tune과 같은 규칙) */
export function withFont(style: TextStyle, fontId: string): TextStyle {
  const { family: _f, ...rest } = style; void _f;
  return fontId === DEFAULT_FONT_ID ? rest : { ...rest, family: fontId };
}

/** 글꼴 목록에서 이 글자 줄의 글꼴 (모르는 id는 기본 글꼴) */
export const fontOf = (style: Pick<TextStyle, 'family'>): TextFont => TEXT_FONTS.find((f) => f.id === style.family) ?? TEXT_FONTS.find((f) => f.id === DEFAULT_FONT_ID)!;

/** 글꼴이 덮는 글을 한 줄 이름 키로 (카탈로그 키가 영어 문장이라 조합마다 한 줄): "Korean · English" · "Korean · English · Japanese" */
const SCRIPT_ORDER: readonly FontScript[] = ['ko', 'latin', 'ja'];
const SCRIPT_NAME: Record<FontScript, string> = { ko: 'Korean', latin: 'English', ja: 'Japanese' };
export function scriptsLabel(font: Pick<TextFont, 'scripts'>): string {
  return SCRIPT_ORDER.filter((x) => font.scripts.includes(x)).map((x) => SCRIPT_NAME[x]).join(' · ');
}

// ── 글자 색 ──

/** 칸에 친 색 → '#rrggbb' (소문자). #는 없어도 받는다, 6자리 16진수만. 아니면 null */
export function parseHexColour(input: string): string | null {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(input.trim());
  return m ? `#${m[1]!.toLowerCase()}` : null;
}

/** 칸에 보일 색 (대문자 #RRGGBB, 알파가 있으면 그대로) */
export const shownHex = (hex: string): string => hex.toUpperCase();

/** 글자 색을 바꾼다 */
export const withColour = (style: TextStyle, hex: string): TextStyle => ({ ...style, color: hex.toLowerCase() });

/** 고른 색이 견본 여섯 개 중 하나인가 (대 · 소문자 무시). 맞으면 그 견본 */
export function presetColour(color: string): { name: string; hex: string } | null {
  const c = color.toLowerCase();
  return TEXT_EDIT_CONFIG.colours.find((x) => x.hex.toLowerCase() === c) ?? null;
}

/** 브랜드 색 줄: 이 프로젝트에 적용한 브랜드가 먼저, 없으면 내 첫 프리셋. 없으면 빈 목록 — 줄을 그리지 않는다 */
export function brandColours(s: Pick<ProjectSnapshot, 'brand'>, presets: readonly { data: { colors: readonly string[] } }[], max = 3): string[] {
  const list = s.brand?.data.colors ?? presets[0]?.data.colors ?? [];
  return [...new Set(list.map((c) => c.toLowerCase()))].slice(0, max);
}

// ── 편집 (패널이 update-clip으로 보내는 조각) ──

/**
 * 글자 모양을 next로 바꾸는 클립 조각. 배경 상자를 새로 켜면 글자가 양옆 안쪽으로 들어가 줄이 늘 수 있어 상자 높이를 줄 수에 맞춘다
 * (안 그러면 마지막 줄이 …로 잘린다 — 영상 Fine-tune 글자 패널과 같은 규칙, 거기서도 이 함수를 쓴다)
 */
export function restylePatch(aspect: MediaAspect, box: Box, shown: string | null, style: TextStyle, next: TextStyle): Partial<Clip> {
  const need = next.background && !style.background && shown ? textLinesNeeded(aspect, shown, box.w, next) : 0;
  return { textStyle: next, ...(need > boxLines(aspect, box, next.size) ? { box: setTextLines(aspect, box, next.size, need) } : {}) };
}

/** 글자 크기를 n으로: 글자 상자 높이도 줄 수에 맞춰 같이 (resizeTextBox) */
export function resizePatch(aspect: MediaAspect, box: Box, style: TextStyle, n: number): Partial<Clip> {
  return { textStyle: { ...style, size: n }, box: resizeTextBox(aspect, box, style.size, n) };
}
