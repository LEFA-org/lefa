// 조립(본편 600초)에서 다른 템플릿(본편 180초)으로 바꿀 때: 장면 길이와 length를 새 템플릿의 한도에 맞춰 줄인다 — 안 그러면 저장이 거부된다 (DB 없음)
import { describe, expect, it } from 'vitest';
import { ASM_SLUG } from '../src/lib/media-assembly-config';
import { maxTotalSecondsFor } from '../src/lib/media-length-config';
import { previewTemplateSwitch } from '../src/lib/media-quick';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { buildProjectFromTemplate, validateSnapshot, type MediaTemplateSlug, type ProjectSnapshot } from '../src/lib/media-scene';
import { ginger } from './media-seq-fixtures';

const m = ginger();
const asm = (o: Record<string, unknown> = {}): ProjectSnapshot => buildProjectFromTemplate(ASM_SLUG as MediaTemplateSlug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'T', creator: 'C', partCount: m.instances.length, model: m, ...o } as never).snapshot;
const opts = { hasBuildSteps: true, model: m };
const ok = (s: ProjectSnapshot) => { const v = validateSnapshot(s); return v.ok ? [] : v.issues.map((i) => i.code); };

describe('leaving Assembly with a long video', () => {
  // 2026-12-26 흐름: 1×가 두 배 빨라져 1×로는 180초가 안 돼요 — 0.5×로 긴 영상을 만들어요
  const autoLong = asm({ asmSpeed: 0.5 }); const targetLong = asm({ length: { mode: 'target', seconds: 300 } });
  it('the fixtures really are longer than the other templates allow', () => {
    expect(autoLong.durationFrames / autoLong.fps).toBeGreaterThan(maxTotalSecondsFor('hero-reveal')); expect(targetLong.durationFrames / targetLong.fps).toBeGreaterThan(maxTotalSecondsFor('hero-reveal'));
    expect(ok(autoLong)).toEqual([]); expect(ok(targetLong)).toEqual([]);
  });
  for (const [name, snap] of [['auto 250 s+', autoLong], ['target 300 s', targetLong]] as const) for (const to of ['blank', 'hero-reveal', 'cinematic-reveal'] as const) {
    it(`${name} → ${to} validates and fits the new limit`, () => {
      const r = previewTemplateSwitch(snap, to, opts).snapshot;
      expect(ok(r)).toEqual([]);
      expect(r.durationFrames / r.fps).toBeLessThanOrEqual(maxTotalSecondsFor(to === 'blank' ? null : to));
      expect(r.length?.mode === 'target' ? r.length.seconds! : 0).toBeLessThanOrEqual(maxTotalSecondsFor(to === 'blank' ? null : to));
      const styled = previewTemplateSwitchStyled(snap, to, opts as never).snapshot; expect(ok(styled)).toEqual([]);
    });
  }
  it('a short assembly video keeps its length when it leaves', () => {
    const short = asm({ length: { mode: 'target', seconds: 60 } });
    expect(previewTemplateSwitch(short, 'blank', opts).snapshot.durationFrames).toBe(short.durationFrames);
  });
  it('staying inside Assembly (or going from Assembly to Assembly) keeps the long length', () => {
    expect(previewTemplateSwitch(targetLong, ASM_SLUG as MediaTemplateSlug, opts).snapshot.durationFrames).toBe(targetLong.durationFrames);
  });
});
