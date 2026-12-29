// 출력 전에 보여 주는 "작가명 · 워터마크" 상태 (PRD R07). 순수 — 내보낼 스냅샷(영상 엔딩을 켰으면 withOutro를 거친 것)을 그대로 읽는다.
import { OUTRO_IDS } from '../media-outro-config';
import type { Clip, ProjectSnapshot } from './schema';

export type ExportMarks = {
  /** 작가명이 들어가는 곳: ending = 영상 끝 카드의 "Designed by", text = 화면 글자, null = 들어가지 않는다 */
  name: 'ending' | 'text' | null;
  /** ending이면 카드에 적히는 그대로 ("Designed by @handle") */
  nameText: string | null;
  /** "Made with LEFA" 표시 */
  lefa: boolean;
  /** 내 로고 (브랜드 프리셋의 로고 파일) */
  logo: boolean;
};

/** frame = 정지 이미지 한 장이면 그 프레임 (그 프레임에 보이는 것만), 영상 · 슬라이드 묶음이면 null */
export function exportMarks(s: ProjectSnapshot, frame: number | null = null): ExportMarks {
  const clips = s.tracks.filter((t) => !t.hidden).flatMap((t) => t.clips.map((c) => ({ track: t.id, c })))
    .filter(({ c }) => frame === null || (frame >= c.startFrame && frame < c.startFrame + c.durationFrames));
  const creator = s.work.creator?.trim() || null;
  const named = (c: Clip) => !!c.text && !!creator && (c.text.binding === 'creator' || (c.text.binding === 'custom' && c.text.content.includes(creator)));
  const by = clips.find((x) => x.track === OUTRO_IDS.by);
  const logoId = s.brand?.logoAssetId ?? null;
  return {
    name: by ? 'ending' : clips.some(({ c }) => named(c)) ? 'text' : null,
    nameText: by?.c.text?.content ?? null,
    lefa: clips.some(({ c }) => c.shape === 'lefa-mark'),
    logo: !!logoId && clips.some(({ c }) => c.assetId === logoId),
  };
}
