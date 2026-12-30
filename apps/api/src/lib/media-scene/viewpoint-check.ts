// 관람 포인트의 저장 검증 (schema.ts가 부른다 — 순환 import가 없도록 계약 파일만 가져온다)
import { MAX_VIEWPOINTS, VIEWPOINT_ALT_MAX, VIEWPOINT_DESCRIPTION_MAX, VIEWPOINT_TITLE_MAX } from './viewpoints';

/** 확대 범위 · 단계 (영상 카메라의 0.5..3 안). TBD */
export const VIEWPOINT_ZOOM = { min: 1, max: 3, step: 0.5, initial: 2 } as const;
/** 저장 검증: [경로, 이유] 목록 (없으면 빈 목록) */
export function viewpointProblems(list: unknown): [string, string][] {
  if (!Array.isArray(list)) return [['viewpoints', 'expected a list']];
  const out: [string, string][] = [];
  if (list.length > MAX_VIEWPOINTS) out.push(['viewpoints', `at most ${MAX_VIEWPOINTS} viewing points`]);
  const seen = new Set<string>();
  const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max;
  const num = (v: unknown, lo = -Infinity, hi = Infinity) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  list.slice(0, MAX_VIEWPOINTS + 1).forEach((p: unknown, i) => {
    const at = `viewpoints[${i}]`; const bad = (k: string, why: string) => out.push([`${at}${k}`, why]);
    if (!p || typeof p !== 'object') return void bad('', 'expected a viewing point');
    const v = p as Record<string, unknown>;
    if (!str(v.id, 80) || !v.id) bad('.id', 'expected an id'); else if (seen.has(v.id as string)) bad('.id', 'used twice'); else seen.add(v.id as string);
    if (!str(v.title, VIEWPOINT_TITLE_MAX)) bad('.title', `at most ${VIEWPOINT_TITLE_MAX} characters`);
    if (!str(v.description, VIEWPOINT_DESCRIPTION_MAX)) bad('.description', `at most ${VIEWPOINT_DESCRIPTION_MAX} characters`);
    if (v.alt !== undefined && !str(v.alt, VIEWPOINT_ALT_MAX)) bad('.alt', `at most ${VIEWPOINT_ALT_MAX} characters`);
    const s = v.source as Record<string, unknown> | null | undefined;
    if (s?.kind === 'photo') {
      if (!str(s.fileId, 80) || !s.fileId) bad('.source.fileId', 'expected a file id');
      if (!num(s.cx, 0, 1) || !num(s.cy, 0, 1)) bad('.source', 'expected a position from 0 to 1');
      if (!num(s.zoom, VIEWPOINT_ZOOM.min, VIEWPOINT_ZOOM.max)) bad('.source.zoom', `expected ${VIEWPOINT_ZOOM.min} to ${VIEWPOINT_ZOOM.max}`);
      if (s.whole !== undefined && s.whole !== true) bad('.source.whole', 'expected true');
    } else if (s?.kind === 'model') {
      if (!str(s.modelRevisionId, 80) || !Array.isArray(s.partIds) || !s.partIds.every((x) => str(x, 200)) || !num(s.yawDeg) || !num(s.pitchDeg) || !num(s.distance, 0) || !(s.captureFileId === null || str(s.captureFileId, 80))) bad('.source', 'expected a model view');
    } else bad('.source', 'expected a photo or a model view');
    if (v.origin !== undefined) { const o = v.origin as Record<string, unknown> | null; if (!o || !str(o.pointId, 80) || !str(o.hash, 40)) bad('.origin', 'expected where the point came from'); }
  });
  return out;
}
