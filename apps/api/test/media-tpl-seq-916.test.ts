// Exploded · Dynamic Assembly의 9:16(세로) 구도: 글자 없는 장면은 안전영역 아래 띠 일부까지 써서 가운데에 오고 (assemblyRegion), 조립 · Reveal 어느 프레임에서도 모델이 잘리거나 너무 작지 않다. DB 없음
// Hook은 완성 모델의 특징 부분을 가까이서 보는 컷이라 모델 전체가 화면 안에 들지 않는 것이 맞다. 구간을 부품 범위로 좁힌 장면(Dynamic의 scoped)도 그 부분에 다가가니 뺀다
import { describe, expect, it } from 'vitest';
import { ATPL_CONFIG } from '../src/lib/media-assembly-template-config';
import { assemblyRegion, buildProjectFromTemplate, evaluate, fillOf, projectBox, safeZoneRect, sortedScenes, type ModelInfo } from '../src/lib/media-scene';
import { big, car, cube, ginger } from './media-seq-fixtures';

const MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), big };
const build = (slug: string, m: ModelInfo, aspect: '9:16' | '16:9' = '9:16') =>
  buildProjectFromTemplate(slug as never, { aspect, hasModel: true, modelAssetId: 'm', hasBuildSteps: m.instances.some((i) => (i.step ?? 0) > 0), title: 'Test', creator: 'Me', partCount: m.instances.length, model: m } as never).snapshot;

describe('9:16 framing of the assembly templates', () => {
  it('assemblyRegion is the 9:16 model place for text-free model scenes of these two templates only', () => {
    const R = { ...ATPL_CONFIG.region916 };
    expect(assemblyRegion({ aspect: '9:16', templateSlug: 'exploded-assembly' }, { kind: 'model' }, 0)).toEqual(R);
    expect(assemblyRegion({ aspect: '9:16', templateSlug: 'dynamic-assembly' }, { kind: 'model' }, 0)).toEqual(R);
    expect(assemblyRegion({ aspect: '9:16', templateSlug: 'dynamic-assembly' }, { kind: 'model' }, 2)).toBeNull(); // 글자가 있는 장면(Reveal)은 글자를 피한 자리
    expect(assemblyRegion({ aspect: '16:9', templateSlug: 'exploded-assembly' }, { kind: 'model' }, 0)).toBeNull();
    expect(assemblyRegion({ aspect: '9:16', templateSlug: 'cinematic-reveal' }, { kind: 'model' }, 0)).toBeNull();
    expect(assemblyRegion({ aspect: '9:16', templateSlug: 'exploded-assembly' }, { kind: 'photo' as never }, 0)).toBeNull();
  });

  for (const slug of ['exploded-assembly', 'dynamic-assembly'] as const) for (const [name, mk] of Object.entries(MODELS)) {
    it(`${slug} · ${name}: the whole model stays in the frame in the build and reveal scenes, sits mid-frame while building, and is not tiny`, () => {
      const m = mk(); const s = build(slug, m); const S = safeZoneRect('9:16'); const R = ATPL_CONFIG.region916;
      const scenes = sortedScenes(s.scenes);
      for (const [k, sc] of scenes.entries()) {
        if (k === 0 || sc.sequence?.scoped) continue; // Hook · 부분 장면(그 부분에 다가간다)
        const isReveal = k === scenes.length - 1; let peak = 0;
        for (let i = 0; i < 12; i++) {
          const f = sc.startFrame + Math.round((i / 11) * (sc.durationFrames - 1)); const fs = evaluate(s, f, { models: { m } })!;
          const box = projectBox(fs.camera!, m.bounds, '9:16', fs.camera!.near)!;
          expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= 1 && box.y + box.h <= 1, `${sc.name} frame ${f}: model leaves the frame`).toBe(true);
          const cy = box.y + box.h / 2;
          if (!isReveal) expect(cy >= R.y + R.h / 2 - 0.04 && cy <= R.y + R.h, `${sc.name} frame ${f}: model centre ${cy.toFixed(2)} is not at the middle of the model place`).toBe(true); // 안전영역 가운데(0.40)가 아니라 모델 자리 가운데(0.46) 근처
          peak = Math.max(peak, fillOf(box, S));
          if (isReveal) expect(fillOf(box, S), `${sc.name} frame ${f}: model too small`).toBeGreaterThanOrEqual(0.6);
        }
        expect(peak, `${sc.name}: the model never gets big`).toBeGreaterThanOrEqual(0.7);
      }
    });
  }
});
