// 템플릿 바꾸기의 한 줄 요약 (편집기 D5 결정 1 · 9): 확인 대화상자 없이 바로 바꾸고 되돌리기 알림에 "무엇이 남고 무엇이 바뀌었는지"를 쉬운 말로.
// 예전의 "Reset: text" 대신 "Kept: your text, music and photos. Changed: scenes, camera and background." 순수 — 화면은 t()를 넘긴다 (영어 문장이 키)
import type { ProjectSnapshot } from './schema';
import type { TemplatePart } from './templates';

/** 남은 것 · 바뀐 것의 이름 (영어 — 화면 키). 순서 = 알림에 나오는 순서 */
export const SWITCH_KEPT = ['your text', 'music', 'photos', 'videos', 'photos and videos', 'logo', 'background', 'your camera paths'] as const;
export const SWITCH_CHANGED = ['scenes', 'camera', 'background', 'text layout', 'your camera paths (back to Auto)'] as const;
export type SwitchKept = (typeof SWITCH_KEPT)[number];
export type SwitchChanged = (typeof SWITCH_CHANGED)[number];
export type SwitchSummary = { kept: SwitchKept[]; changed: SwitchChanged[] };

/**
 * applyTemplate · previewTemplateSwitch(Styled)의 결과 → 쉬운 말 목록.
 * 남은 것: 글(작품 이름 · 만든 이 · 사람이 쓴 글 — 작품 정보는 늘 남는다), 음원, 사진 · 영상(스냅샷이 있으면 있는 것만 — 모델만이면 말하지 않는다. 없으면 "photos"), 로고 같은 얹은 그림, 사람이 고른 배경.
 * 바뀐 것: 장면(장면 · 부품 움직임 · 전환), 카메라, 템플릿 배경, 템플릿 글자의 자리 · 때. 비율 · 길이는 늘 그대로라 말하지 않는다.
 * 사람이 고른 카메라 경로(Quick "Camera path")는 있을 때만: 컷 구조가 같아 남았으면 남은 것, Auto로 돌아갔으면 바뀐 것
 */
export function describeTemplateSwitch(r: { kept: readonly TemplatePart[]; reset: readonly TemplatePart[]; snapshot?: Pick<ProjectSnapshot, 'assets'> }): SwitchSummary {
  const k = new Set(r.kept), x = new Set(r.reset);
  const photos = r.snapshot ? r.snapshot.assets.some((a) => a.kind === 'image') : true;
  const videos = !!r.snapshot?.assets.some((a) => a.kind === 'video');
  const kept: SwitchKept[] = ['your text'];
  if (k.has('music')) kept.push('music');
  if (k.has('assets') && (photos || videos)) kept.push(photos && videos ? 'photos and videos' : videos ? 'videos' : 'photos');
  if (k.has('overlays')) kept.push('logo');
  if (k.has('background')) kept.push('background');
  if (k.has('camera-path')) kept.push('your camera paths');
  const changed: SwitchChanged[] = [];
  if (x.has('scenes') || x.has('model-animation') || x.has('transitions')) changed.push('scenes');
  if (x.has('camera')) changed.push('camera');
  if (x.has('background')) changed.push('background');
  if (x.has('text')) changed.push('text layout');
  if (x.has('camera-path')) changed.push('your camera paths (back to Auto)');
  return { kept, changed };
}

/** 화면 언어로 바꾸는 함수 (웹 t — 영어 문장이 키, {이름} 자리 값) */
export type Translate = (key: string, params?: Record<string, string | number>) => string;
const english: Translate = (key, params = {}) => key.replace(/\{(\w+)\}/g, (_, n: string) => String(params[n] ?? `{${n}}`));

/** "a, b and c" — 언어마다 이음말은 Intl.ListFormat (한국어 "a, b 및 c" — 조사가 붙지 않는다, 일본어 "a、b、c"). 영어는 쉼표 없는 영국식 */
export function listText(items: readonly string[], locale = 'en'): string {
  return new Intl.ListFormat(locale === 'en' ? 'en-GB' : locale, { type: 'conjunction' }).format(items);
}

/** 알림 문장: "Kept: your text, music and photos. Changed: scenes, camera and background." (바뀐 것이 없으면 앞 문장만). locale = 웹 t.locale */
export function switchSummaryText(s: SwitchSummary, t: Translate = english, locale = 'en'): string {
  const kept = t('Kept: {list}.', { list: listText(s.kept.map((x) => t(x)), locale) });
  return s.changed.length ? `${kept} ${t('Changed: {list}.', { list: listText(s.changed.map((x) => t(x)), locale) })}` : kept;
}
