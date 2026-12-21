// Media Lab v2 성능 고정값 (PRD 5 "100 / 1,000 / 5,000부품 · 반복 인스턴스 · 다중 서브모델 · step 없음/있음", N-03 · N-04, W1-E):
// 미리보기와 내보내기가 같이 쓰는 evaluate(snapshot, frame)가 부품 수에 따라 얼마나 걸리는지, 자동 저장 크기가 부품 수와 상관없이 작은지.
// 한도는 넉넉하게 (CI · 느린 노트북에서도 흔들리지 않게) — 실제 수치는 MEDIA_PERF_PRINT=1로 찍고 ~/Downloads/LEFA_MediaLab_perf.md에 적는다.
// 브라우저(WebGL) 쪽 수치는 scripts/media-perf.mjs가 잰다.
import { afterAll, describe, expect, it } from 'vitest';
import { EDITOR_CONFIG } from '../src/lib/media-editor-config';
import { MEDIA_TEMPLATES, buildProjectFromTemplate, evaluate, type MediaTemplateSlug, type ModelInfo } from '../src/lib/media-scene';
import { rng } from './media-scene-fixture';

/** n개 부품: 같은 브릭이 되풀이되는 격자(반복 인스턴스), 서브모델 8개, 층마다 build step (steps=false면 없음) */
function bigModel(n: number, steps: boolean): ModelInfo {
  const side = Math.ceil(Math.sqrt(n / 10)); const instances: ModelInfo['instances'] = [];
  for (let i = 0; i < n; i++) {
    const y = Math.floor(i / (side * side)); const x = i % side; const z = Math.floor(i / side) % side;
    instances.push({ id: String(100000 + i), step: steps ? y + 1 : null, submodel: (i % 8) + 1, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x * 16, y * 9.6, z * 16, 1] });
  }
  const top = Math.ceil(n / (side * side)) * 9.6;
  return { bounds: { min: [0, 0, 0], max: [side * 16, top, side * 16] }, instances };
}

const print = process.env.MEDIA_PERF_PRINT === '1';
const rows: string[] = [];

describe('media lab v2 scene evaluation cost (W1-E perf fixtures)', () => {
  for (const n of [100, 1000, 5000]) for (const steps of [true, false]) {
    it(`${n} parts, ${steps ? 'with' : 'without'} build steps: every template evaluates a frame well inside one 30 fps frame`, () => {
      const model = bigModel(n, steps);
      for (const t of MEDIA_TEMPLATES) {
        const { snapshot } = buildProjectFromTemplate(t.slug as MediaTemplateSlug, { aspect: '9:16', durationS: 20, hasModel: true, modelAssetId: 'model', hasBuildSteps: steps, partCount: n, title: 'Perf', creator: 'W1E' });
        const ctx = { models: { model } };
        // 처음 한 장 (계획 · 프리셋 계산 — 미리보기를 열 때 · 처음 스크럽)
        let t0 = performance.now(); expect(evaluate(snapshot, 0, ctx)).not.toBeNull(); const first = performance.now() - t0;
        // 재생: 처음부터 끝까지 모든 프레임
        t0 = performance.now();
        for (let f = 0; f < snapshot.durationFrames; f++) evaluate(snapshot, f, ctx);
        const play = (performance.now() - t0) / snapshot.durationFrames;
        // 스크럽: 아무 데나 120번
        const r = rng(n); t0 = performance.now();
        for (let k = 0; k < 120; k++) evaluate(snapshot, Math.floor(r() * snapshot.durationFrames), ctx);
        const scrub = (performance.now() - t0) / 120;
        // 자동 저장 크기: 스냅샷은 부품을 담지 않는다 — 부품 수와 상관없이 작다
        const bytes = Buffer.byteLength(JSON.stringify(snapshot));
        rows.push(`| ${n} | ${steps ? 'yes' : 'no'} | ${t.slug} | ${first.toFixed(1)} | ${play.toFixed(2)} | ${scrub.toFixed(2)} | ${(bytes / 1024).toFixed(1)} |`);
        // 넉넉한 한도: 한 프레임 평가가 30 fps 한 프레임(33 ms)보다 훨씬 짧다. 5,000부품도 평균 33 ms 안, 처음 한 장은 1초 안
        expect([n, t.slug, play < 33]).toEqual([n, t.slug, true]);
        expect([n, t.slug, scrub < 33]).toEqual([n, t.slug, true]);
        expect([n, t.slug, first < 1000]).toEqual([n, t.slug, true]);
        expect([n, t.slug, bytes < EDITOR_CONFIG.maxSnapshotBytes / 20]).toEqual([n, t.slug, true]);
      }
    }, 30_000); // 한도(프레임당 33 ms · 처음 한 장 1초)는 그대로 — 템플릿이 늘어 (Cinematic Assembly: 5000부품 프레임당 약 1.7 ms) 한 시험의 전체 시간이 5초를 넘는다
  }
  afterAll(() => {
    if (print) console.log(['| parts | steps | template | first frame ms | play ms/frame | scrub ms/frame | snapshot KB |', '|---|---|---|---|---|---|---|', ...rows].join('\n'));
  });
});
