// 안전영역 하나: 템플릿 · 편집(Quick Create) · 편집기 Fix가 쓰는 safeZoneRect와 내보내기 전 점검(outsideEdges)이 같은 선을 쓴다.
// 회귀: Gingerbread House(Showcase · 16:9 · 20초)에 작품 이름 · 배경 · 부품 수를 바꾸자 "Title / Second line / Details is outside the safe zone"이 떴다.
// 원인은 편집이 아니라 점검 쪽 표(SNS_SAFE_ZONES)가 짧은 변 기준 64px을 가로 비율에 그대로 써서 16:9 좌우를 114px로 잡은 것
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import { SNS_SAFE_ZONES, checkInput, outsideEdges, runExportChecks } from '../src/lib/media-export';
import { MEDIA_TEMPLATES, buildProjectFromTemplate, safeZoneRect, type MediaTemplateSlug, type ProjectSnapshot } from '../src/lib/media-scene';
import { setAspect, setBackground, setShown, setWork } from '../src/lib/media-quick';
import type { MediaAspect } from '../src/lib/media-config';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const warnings = (s: ProjectSnapshot, aspect: MediaAspect = s.aspect) => runExportChecks(checkInput(s, {
  aspect, requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets: [{ id: 'model', kind: 'model', name: 'House', status: 'ready' }],
  model: null, rightsConfirmed: true, capability: null, usage: null,
})).items.filter((x) => x.check === 'safe_zone' && x.state === 'warn').map((x) => x.params.label ?? x.id);

describe('one safe zone for editing and the export check', () => {
  it('the reported Gingerbread House edits leave no safe-zone warning', () => {
    let s = buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', durationS: 20, hasModel: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1352 }).snapshot;
    s = must(setWork(s, { title: 'Gingerbread House' }));
    s = must(setBackground(s, 'brick_red'));
    s = must(setShown(s, 'part-count', true));
    expect(warnings(s)).toEqual([]);
  });

  it('every template at every aspect, exported at every aspect, passes the check', () => {
    for (const t of MEDIA_TEMPLATES) for (const a of MEDIA_ASPECTS) {
      let s = buildProjectFromTemplate(t.slug as MediaTemplateSlug, { aspect: a, hasModel: true, title: 'A long work name that fills the line', creator: 'Someone', partCount: 120, dimensions: { length: 10, width: 8, height: 6, unit: 'cm' } }).snapshot;
      for (const b of ['title', 'creator', 'part-count', 'dimensions'] as const) s = must(setShown(s, b, true));
      for (const to of MEDIA_ASPECTS) {
        expect([t.slug, a, to, warnings(s, to)]).toEqual([t.slug, a, to, []]);
        expect([t.slug, a, to, warnings(must(setAspect(s, to)))]).toEqual([t.slug, a, to, []]);
      }
    }
  });

  it('the check insets are the scene safe zone, aspect by aspect', () => {
    for (const a of MEDIA_ASPECTS) {
      const z = safeZoneRect(a); const n = SNS_SAFE_ZONES[a];
      expect(n.left).toBeCloseTo(z.x, 9); expect(n.top).toBeCloseTo(z.y, 9);
      expect(n.right).toBeCloseTo(1 - z.x - z.w, 9); expect(n.bottom).toBeCloseTo(1 - z.y - z.h, 9);
      // 안전영역을 꽉 채운 상자는 안, 한쪽으로 1%만 나가도 밖
      const box = { x: z.x, y: z.y, width: z.w, height: z.h };
      expect(outsideEdges(box, a)).toEqual([]);
      expect(outsideEdges({ ...box, x: z.x - 0.01 }, a)).toEqual(['left']);
    }
  });
});
