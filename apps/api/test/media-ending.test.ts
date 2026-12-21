// 엔딩 카드와 정직 규칙 (영상 연출 계획 3.5, 순수): 작품 페이지 주소 바인딩(work-link) · 엔딩 길이와 자리 (4 비율 × 8 템플릿) · 행동 유도 하나 ·
// 단계 없는 모델의 외관 몽타주와 "Show a visual build" · 작품 정보와 다른 숫자 권고 · LEGO 로고를 쓰지 않는다
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';
import { TEXT_PRESETS } from '../src/lib/media-editor-text-config';
import { wrapText } from '../src/lib/media-export/render-plan';
import { setLength, setShown } from '../src/lib/media-quick';
import {
  DEFAULT_BOUNDS, MEDIA_ASPECTS, MEDIA_TEMPLATES, addClip, fillOf, projectBox, safeZoneRect, addTrack, applyTemplate, buildProjectFromTemplate, commit, createClip, createHistory, evaluate, migrateSnapshot, resolveText, safeZoneEdges,
  sortedScenes, textModelOverlaps, undo, validateSnapshot, type Box, type MediaAspect, type MediaTemplateSlug, type OpResult, type PastTemplateSlug, type ProjectSnapshot, type Scene, type WorkInfo,
} from '../src/lib/media-scene';
import { applyBrand } from '../src/lib/media-scene/brand';
import { DEFAULT_BRAND } from '../src/lib/media-scene/brand-data';
import { CTA_TRACK, isCallToAction, protectLast, withWorkLink, yieldedLinks } from '../src/lib/media-scene/ending';
import { ELEMENT_POSITIONS } from '../src/lib/media-scene/media-clip';
import { claimConflicts, runQualityCheck } from '../src/lib/media-scene/quality';
import { applyStyle } from '../src/lib/media-scene/style';
import { buildFirstOf } from '../src/lib/media-scene/templates';
import { assemblyRegion, canSetBuildFirst, setBuildFirst } from '../src/lib/media-scene/visual-build';

const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const LINK = 'lefa.pics/projects/3f2a9c1e-1234-4abc-9def-0123456789ab';
// Detail Edit(S12)는 글자 줄이 숨겨져 있고 마지막 컷이 처음으로 이어지는 1초 컷이라 엔딩 카드가 없다 (test/media-tpl-detail)
// 지운 설명서 홍보 둘(Cinematic Assembly로 옮겨 감)도 옛 프로젝트를 위해 그대로 다시 만들 수 있으니 같은 규칙으로 본다
const ALL: (MediaTemplateSlug | PastTemplateSlug)[] = [...MEDIA_TEMPLATES.filter((t) => !t.photoFirst && !t.loop && t.slug !== 'detail-edit').map((t) => t.slug), 'instructions-promo-light', 'instructions-promo'];
const build = (slug: MediaTemplateSlug | PastTemplateSlug, o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461, ...o });
const ctx = { models: { m: { bounds: DEFAULT_BOUNDS, instances: [] } } };
const lastOf = (s: ProjectSnapshot) => sortedScenes(s.scenes).at(-1)!;
const inScene = (c: { startFrame: number; durationFrames: number }, sc: Scene) => c.startFrame < sc.startFrame + sc.durationFrames && c.startFrame + c.durationFrames > sc.startFrame;
const overlap = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-9 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-9;
/** 마지막 프레임에 보이는 글자 (평가한 미리보기 그대로) */
const endTexts = (s: ProjectSnapshot) => evaluate(s, s.durationFrames - 1, ctx)!.overlays.filter((o) => o.kind === 'text');

describe('work-link binding', () => {
  const work: WorkInfo = { title: 'House', creator: 'Orion', partCount: 1461, dimensions: null };
  it('shows "View on Lefa" and the public address, and hides when there is no public work', () => {
    expect(resolveText({ binding: 'work-link', content: '' }, { ...work, link: LINK })).toBe(`View on Lefa\n${LINK}`);
    for (const none of [work, { ...work, link: null }, { ...work, link: '  ' }]) expect(resolveText({ binding: 'work-link', content: 'ignored' }, none)).toBeNull();
  });
  it('the address is put in on load and taken out on save; nothing changes when there is none', () => {
    const s = build('cinematic-reveal').snapshot;
    expect('link' in s.work).toBe(false);
    const on = withWorkLink(s, LINK);
    expect(on.work.link).toBe(LINK);
    expect(withWorkLink(on, LINK)).toBe(on);
    const off = withWorkLink(on, null);
    expect('link' in off.work).toBe(false);
    expect(off).toEqual(s);
    expect(withWorkLink(s, null)).toBe(s); // 주소가 없는 예전 스냅샷은 같은 객체
  });
  it('validates the address shape; old snapshots without it stay valid and migrate unchanged', () => {
    const s = build('hero-reveal').snapshot;
    expect(validateSnapshot(withWorkLink(s, LINK)).ok).toBe(true);
    expect(validateSnapshot({ ...s, work: { ...s.work, link: null } }).ok).toBe(true);
    for (const bad of ['', 'has space/x', 42, 'x'.repeat(301)]) expect(validateSnapshot({ ...s, work: { ...s.work, link: bad } }).ok, String(bad)).toBe(false);
    const old = { ...s, schemaVersion: 1 } as unknown as ProjectSnapshot;
    expect(validateSnapshot(old).ok).toBe(true);
    expect(migrateSnapshot(s)).toBe(s);
  });
  it('the address is a call to action for the ending check', () => {
    expect(isCallToAction(`View on Lefa\n${LINK}`)).toBe(true);
    expect(isCallToAction('Thanks for watching')).toBe(false);
  });
});

describe('ending card: every template × aspect', () => {
  it('the last shot lasts at least the target, its text at least the minimum, and the address line is the one call to action', () => {
    const fps = 30; const target = Math.round(ENDING_CONFIG.targetSeconds * fps); const min = Math.round(ENDING_CONFIG.minSeconds * fps);
    for (const slug of ALL) for (const aspect of MEDIA_ASPECTS) for (const seconds of [undefined, 10, 6]) {
      const { snapshot } = build(slug, { aspect, ...(seconds ? { durationS: seconds } : {}) });
      const s = withWorkLink(snapshot, LINK);
      const tag = `${slug} ${aspect} ${seconds ?? 'default'}`;
      expect(validateSnapshot(s).ok, tag).toBe(true);
      const last = lastOf(s);
      // 짧은 영상도 엔딩은 목표 길이 (다른 장면의 최소 1초는 지킨다)
      expect(last.durationFrames, tag).toBeGreaterThanOrEqual(target);
      expect(s.scenes.every((sc) => sc.durationFrames >= fps), tag).toBe(true);
      const ending = s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => ({ t, c }))).filter(({ c }) => inScene(c, last));
      for (const { c } of ending) expect(c.startFrame + c.durationFrames - Math.max(c.startFrame, last.startFrame), `${tag} ${c.id}`).toBeGreaterThanOrEqual(min);
      // 작품 이름 · 만든 이 · 주소 줄
      const shown = endTexts(s).map((o) => o.text!);
      // Instructions Promo(S13)는 끝맺는 문구("Get the instructions")가 늘 있다 — 주소 줄을 대신한다 (한 화면에 행동 유도는 하나. 주소는 내보내기의 엔딩 크레딧이 보인다)
      if (slug === 'instructions-promo') { expect(shown.filter((x) => x.startsWith('View on Lefa')), tag).toEqual([]); expect(shown, tag).toContain('Get the instructions'); }
      else expect(shown.filter((x) => x.startsWith('View on Lefa')), tag).toEqual([`View on Lefa\n${LINK}`]);
      expect(shown, tag).toContain('by Orion');
      expect(shown, tag).toContain('Gingerbread House');
      expect(s.tracks.find((t) => t.id === CTA_TRACK)!.clips, tag).toHaveLength(1);
    }
  });

  it('ending text stays in the safe zone, does not overlap other text, and stays clear of the model', () => {
    for (const slug of ALL) for (const aspect of MEDIA_ASPECTS) {
      const s = withWorkLink(build(slug, { aspect }).snapshot, LINK);
      const tag = `${slug} ${aspect}`;
      const ov = endTexts(s);
      for (const o of ov) expect(safeZoneEdges(aspect, o.box!), `${tag} ${o.clipId}`).toEqual([]);
      for (let i = 0; i < ov.length; i++) for (let j = i + 1; j < ov.length; j++) expect(overlap(ov[i]!.box!, ov[j]!.box!), `${tag} ${ov[i]!.clipId} × ${ov[j]!.clipId}`).toBe(false);
      // 글자-모델 겹침 (wave A 점검): 엔딩의 글자가 모델을 덮지 않는다
      const last = lastOf(s);
      const bad = textModelOverlaps(s, DEFAULT_BOUNDS).filter((x) => x.sceneId === last.id);
      expect(bad, tag).toEqual([]);
      // 엔딩 카드의 모델은 잘리지 않고 ENDING_CONFIG.minFill 이상 (글자 다섯 줄이 아래를 차지한다)
      for (let i = 0; i < 6; i++) {
        const fs = evaluate(s, last.startFrame + Math.round((i / 5) * (last.durationFrames - 1)), ctx)!;
        const box = projectBox(fs.camera!, DEFAULT_BOUNDS, aspect, fs.camera!.near)!;
        expect(box.x >= 0 && box.y >= 0 && box.x + box.w <= 1 && box.y + box.h <= 1, tag).toBe(true);
        expect(fillOf(box, safeZoneRect(aspect)), tag).toBeGreaterThanOrEqual(ENDING_CONFIG.minFill);
      }
    }
  });

  it('the ending check is happy: long enough and one call to action', () => {
    for (const slug of ALL) for (const aspect of MEDIA_ASPECTS) {
      const s = withWorkLink(build(slug, { aspect, durationS: 10 }).snapshot, LINK);
      const r = runQualityCheck({ snapshot: s, aspect, bounds: DEFAULT_BOUNDS });
      expect(r.items.filter((x) => x.rule === 'ending'), `${slug} ${aspect}`).toEqual([]);
    }
  });

  it('without a public work the line hides and nothing is invented; photos-only projects get no address line', () => {
    const s = build('hero-reveal').snapshot;
    expect(endTexts(s).map((o) => o.text)).toEqual(expect.not.arrayContaining([expect.stringContaining('View on Lefa')]));
    expect(endTexts(s).map((o) => o.text)).toEqual(expect.arrayContaining(['Gingerbread House', 'by Orion']));
    const photos = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: false, photos: ['p'], title: 'House' }).snapshot;
    expect(photos.tracks.some((t) => t.id === CTA_TRACK)).toBe(false);
  });

  // “Where to get it”(cta 옵션)는 지운 Instructions Promo가 다시 만들어질 때만 있는 글자 줄이다 — 옛 프로젝트를 위해 옛 slug로 만든다 (지금 템플릿의 끝 문구는 Closing line: media-words)
  it('the person’s own “Where to get it” wins: no address line is added, and one typed later makes the line step back', () => {
    const own = withWorkLink(build('instructions-promo-light', { cta: 'Instructions on my shop' }).snapshot, LINK);
    expect(own.tracks.flatMap((t) => t.clips).some((c) => c.text?.binding === 'work-link')).toBe(false);
    expect(own.tracks.find((t) => t.id === CTA_TRACK)!.clips.map((c) => c.text)).toEqual([{ binding: 'custom', content: 'Instructions on my shop' }]);
    expect(endTexts(own).map((o) => o.text)).toContain('Instructions on my shop');
    // 없을 때는 주소 줄이 그 자리의 행동 유도
    const none = withWorkLink(build('instructions-promo-light').snapshot, LINK);
    expect(endTexts(none).map((o) => o.text)).toContain(`View on Lefa\n${LINK}`);
    // 나중에 사람이 행동 유도를 쓰면(편집기 · 브랜드) 주소 줄은 물러난다 — 행동 유도는 하나
    const last = lastOf(none);
    const t = addTrack(none, 'text', 'Mine'); const typed = take(addClip(take(t), t.ok ? t.trackId! : '', createClip({ id: 'mine-cta', type: 'text', startFrame: last.startFrame, durationFrames: last.durationFrames,
      box: { x: 0.1, y: 0.15, w: 0.5, h: 0.05 }, text: { binding: 'custom', content: 'Shop the instructions at brick.shop' }, textStyle: { size: 40, weight: 500, color: '#161616', align: 'left' } })));
    expect(yieldedLinks(typed).size).toBe(1);
    const shown = endTexts(typed).map((o) => o.text!);
    expect(shown).toContain('Shop the instructions at brick.shop');
    expect(shown.some((x) => x.startsWith('View on Lefa'))).toBe(false);
    expect(runQualityCheck({ snapshot: typed, aspect: '9:16', bounds: DEFAULT_BOUNDS }).items.filter((x) => x.id === 'ending:cta')).toEqual([]);
    // 행동 유도가 아닌 글은 주소 줄을 밀어내지 않는다
    const plain = take(addClip(take(t), t.ok ? t.trackId! : '', createClip({ id: 'mine-note', type: 'text', startFrame: last.startFrame, durationFrames: last.durationFrames,
      box: { x: 0.1, y: 0.15, w: 0.5, h: 0.05 }, text: { binding: 'custom', content: 'Thanks for watching' }, textStyle: { size: 40, weight: 500, color: '#161616', align: 'left' } })));
    expect(yieldedLinks(plain).size).toBe(0);
  });

  it('brand presets keep working: a closing line that asks for something replaces the address line, the logo stays in its corner', () => {
    const s = withWorkLink(build('cinematic-reveal', { logoAssetId: 'logo' }).snapshot, LINK);
    const branded = take(applyBrand(s, { presetId: null, name: 'Mine', data: { ...DEFAULT_BRAND, outro: 'Get the instructions on lefa.pics' }, logoAssetId: null }, 'unchanged'));
    const shown = endTexts(branded).map((o) => o.text!);
    expect(shown).toContain('Get the instructions on lefa.pics');
    expect(shown.some((x) => x.startsWith('View on Lefa'))).toBe(false);
    expect(evaluate(branded, branded.durationFrames - 1, ctx)!.overlays.some((o) => o.kind === 'image' && o.assetId === 'logo')).toBe(true);
    const r = runQualityCheck({ snapshot: branded, aspect: '9:16', bounds: DEFAULT_BOUNDS });
    expect(r.items.filter((x) => x.id === 'ending:cta')).toEqual([]);
    // 손잡이만 있는 브랜드: 손잡이(@이름)는 이름표라 행동 유도로 세지 않는다 — 주소 줄이 그대로 있고, 점검도 하나로 본다
    const handle = take(applyBrand(s, { presetId: null, name: 'Mine', data: { ...DEFAULT_BRAND, handle: '@brickmaker' }, logoAssetId: null }, 'unchanged'));
    expect(endTexts(handle).some((o) => o.text!.startsWith('View on Lefa'))).toBe(true);
    expect(endTexts(handle).some((o) => o.text === '@brickmaker')).toBe(true);
    expect(runQualityCheck({ snapshot: handle, aspect: '9:16', bounds: DEFAULT_BOUNDS }).items.filter((x) => x.id === 'ending:cta')).toEqual([]);
  });

  it('a style restyles the address line with the second line and puts it back with None', () => {
    const s = build('hero-reveal', { aspect: '16:9' }).snapshot;
    const link0 = s.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!;
    const styled = take(applyStyle(s, 'instruction-preview'));
    const link1 = styled.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!;
    expect(link1.textStyle!.size).toBe(44);
    expect(link1.box).not.toEqual(link0.box);
    const title = styled.tracks.find((t) => t.id === 'track-text-title')!.clips.at(-1)!;
    expect(link1.box!.y + link1.box!.h).toBeCloseTo(title.box!.y, 6); // 제목 바로 위
    const back = take(applyStyle(styled, null));
    expect(back.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!).toEqual(link0);
  });

  it('turning the work name off or on in Quick Create moves the address line so nothing overlaps or gapes', () => {
    const s = withWorkLink(build('cinematic-reveal', { aspect: '9:16' }).snapshot, LINK);
    const linkOf = (x: ProjectSnapshot) => x.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!.box!;
    const creatorOf = (x: ProjectSnapshot) => x.tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'creator' && inScene(c, lastOf(x)))!.box!;
    const off = take(setShown(s, 'title', false));
    expect(endTexts(off).map((o) => o.text)).not.toContain('Gingerbread House');
    expect(linkOf(off).y + linkOf(off).h).toBeCloseTo(creatorOf(off).y, 9); // 만든 이 바로 위 (빈자리 없이)
    const on = take(setShown(off, 'title', true));
    const ov = endTexts(on);
    expect(ov.map((o) => o.text)).toContain('Gingerbread House');
    for (let i = 0; i < ov.length; i++) for (let j = i + 1; j < ov.length; j++) expect(overlap(ov[i]!.box!, ov[j]!.box!), `${ov[i]!.clipId} × ${ov[j]!.clipId}`).toBe(false);
    expect(linkOf(on)).toEqual(linkOf(s));
  });

  it('shortening a video keeps the ending long enough (not shorter than it was) and moves its text with it', () => {
    const s = withWorkLink(build('hero-reveal').snapshot, LINK); // 18 s, 엔딩 3 s
    const short = take(setLength(s, 10));
    expect(short.durationFrames).toBe(300);
    expect(lastOf(short).durationFrames).toBe(Math.round(ENDING_CONFIG.targetSeconds * 30));
    expect(validateSnapshot(short).ok).toBe(true);
    expect(endTexts(short).map((o) => o.text)).toEqual(expect.arrayContaining(['Gingerbread House', 'by Orion', `View on Lefa\n${LINK}`]));
    // 장면 비율 그대로 늘일 때는 예전과 같다
    const long = take(setLength(s, 30));
    expect(lastOf(long).durationFrames).toBe(Math.round((lastOf(s).startFrame + lastOf(s).durationFrames) * (900 / s.durationFrames)) - Math.round(lastOf(s).startFrame * (900 / s.durationFrames)));
    expect(protectLast([30, 30, 30], 30, 75)).toEqual([30, 30, 30]); // 빌릴 곳이 없으면 그대로 (장면 최소 길이가 먼저)
    expect(protectLast([100, 60, 40], 30, 75)).toEqual([65, 60, 75]); // 가장 긴 장면에서 먼저
  });

  it('breaks a long address after a slash, the same way in preview and export', () => {
    const w = (s: string) => s.length * 10; // 글자 하나 10px
    expect(wrapText(`View on Lefa\n${LINK}`, 400, w, 3)).toEqual(['View on Lefa', 'lefa.pics/projects/', '3f2a9c1e-1234-4abc-9def-0123456789ab']);
    expect(wrapText(`View on Lefa\n${LINK}`, 600, w, 3)).toEqual(['View on Lefa', LINK]);
  });
});

describe('honest assembly', () => {
  // 쇼케이스 "Build the model first" (템플릿 통합 S2): 기본은 단계가 있을 때만 켬 — 그 순서로 쌓는다. 단계가 없으면 외관 몽타주가 기본이고,
  // 켜면 보여주기용 조립(순서를 말하지 않는다). 내보낸 영상에는 "실제 순서가 아니에요" 표시가 없어 기본으로 지어낸 조립을 만들지 않는다
  const scenesOf = (s: ProjectSnapshot) => sortedScenes(s.scenes);
  it('real steps build in order, with the progress line, as before', () => {
    const { snapshot, notes } = build('cinematic-reveal', { hasBuildSteps: true });
    expect(notes).not.toContain('exterior-instead-of-build');
    expect(notes).not.toContain('visual-only-assembly');
    expect(scenesOf(snapshot)).toHaveLength(3);
    expect(scenesOf(snapshot)[1]!.animationTracks[0]!.order).toBe('build-step');
    expect(snapshot.tracks.flatMap((t) => t.clips).filter((c) => c.text?.binding === 'build-progress')).toHaveLength(1);
    expect(snapshot.direction).toBeUndefined();
    expect(buildFirstOf(snapshot)).toBe(true);
    expect(canSetBuildFirst(snapshot)).toBe(true);
    expect(take(setBuildFirst(snapshot, true, { hasBuildSteps: true }))).toBe(snapshot);
  });

  it('without steps (by default) or switched off, the build is an exterior montage — no made-up order, no progress text', () => {
    for (const [hasBuildSteps, buildFirst] of [[false, undefined], [false, false], [true, false]] as const) {
      const { snapshot: s, notes } = build('cinematic-reveal', { hasBuildSteps, ...(buildFirst === undefined ? {} : { buildFirst }) });
      expect(notes.includes('exterior-instead-of-build'), `${hasBuildSteps}`).toBe(!hasBuildSteps); // 단계가 있는데 끈 것은 고른 것 — 안내하지 않는다
      expect(s.scenes.every((sc) => !sc.animationTracks.length)).toBe(true);
      const region = assemblyRegion(s)!;
      expect(region.scenes.length).toBeGreaterThanOrEqual(2);
      expect(region.scenes.every((sc) => sc.name === 'Exterior' && sc.durationFrames <= ENDING_CONFIG.montage.maxShotSeconds * s.fps)).toBe(true);
      // 컷마다 다른 쪽 · 고도
      expect(new Set(region.scenes.map((sc) => `${sc.cameraTrack.options.yawOffsetDeg ?? 0}/${sc.cameraTrack.options.elevationDeg}`)).size).toBe(region.scenes.length);
      expect(s.tracks.flatMap((t) => t.clips).some((c) => c.text?.binding === 'build-progress')).toBe(false);
      expect(buildFirstOf(s)).toBe(false);
      // 기본과 같으면 적지 않는다 (예전 스냅샷 모양), 단계가 있는데 끈 것만 적는다
      expect(s.direction).toEqual(hasBuildSteps ? { frontYawDeg: null, buildFirst: false } : undefined);
      expect(validateSnapshot(s).ok).toBe(true);
      // 점검: 글자 없는 긴 장면 권고가 몽타주 컷에서 나오지 않는다
      expect(runQualityCheck({ snapshot: s, aspect: '9:16', bounds: DEFAULT_BOUNDS }).items.filter((x) => x.rule === 'rhythm' && region.scenes.some((sc) => x.targetId === sc.id))).toEqual([]);
    }
  });

  it('the switch flips the build in one undo step each way, keeping the other scenes and text where they were', () => {
    for (const hasBuildSteps of [false, true]) {
      const s = build('cinematic-reveal', { hasBuildSteps }).snapshot;
      expect(buildFirstOf(s)).toBe(hasBuildSteps);
      let h = createHistory(s, 1);
      const flip = take(setBuildFirst(h.present, !hasBuildSteps, { hasBuildSteps }));
      h = commit(h, flip);
      expect(buildFirstOf(flip)).toBe(!hasBuildSteps);
      expect(flip.direction?.buildFirst).toBe(!hasBuildSteps);
      // 단계가 없는 모델을 켜면 아래 → 위(순서를 말하지 않는다), 단계가 있는 모델을 끄면 짧은 컷
      expect(regionOrder(flip)).toBe(hasBuildSteps ? null : 'bottom-up');
      expect(flip.tracks.flatMap((t) => t.clips).some((c) => c.text?.binding === 'build-progress')).toBe(false);
      // 다른 장면 · 글자의 시간은 그대로
      const frames = (x: ProjectSnapshot) => [scenesOf(x)[0]!.durationFrames, lastOf(x).startFrame, lastOf(x).durationFrames, x.durationFrames];
      expect(frames(flip)).toEqual(frames(s));
      const others = (x: ProjectSnapshot) => x.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.text?.binding !== 'build-progress') })).filter((t) => t.clips.length);
      expect(others(flip)).toEqual(others(s));
      expect(validateSnapshot(flip).ok).toBe(true);
      // 같은 것을 다시 고르면 그대로, 되돌리면 처음 만든 모습 (단계가 있으면 진행률 글자도 같은 자리 · 때로 다시)
      expect(take(setBuildFirst(flip, !hasBuildSteps, { hasBuildSteps }))).toBe(flip);
      const back = take(setBuildFirst(flip, hasBuildSteps, { hasBuildSteps }));
      expect(back.scenes).toEqual(s.scenes);
      expect(back.direction).toEqual({ frontYawDeg: null, buildFirst: hasBuildSteps });
      const progress = (x: ProjectSnapshot) => x.tracks.flatMap((t) => t.clips).filter((c) => c.text?.binding === 'build-progress').map((c) => [c.startFrame, c.durationFrames, c.box, c.textStyle]);
      expect(progress(back)).toEqual(progress(s));
      h = undo(h);
      expect(h.present).toBe(s);
    }
  });

  it('building with the switch on matches turning it on, and a template switch keeps the choice', () => {
    const built = build('cinematic-reveal', { buildFirst: true });
    expect(built.notes).toContain('visual-only-assembly');
    const turned = take(setBuildFirst(build('cinematic-reveal').snapshot, true));
    expect(turned.scenes).toEqual(built.snapshot.scenes);
    // 다른 템플릿을 거쳐 돌아와도 켠 채로, 고르지 않은 것은 기본(단계가 없으니 짧은 컷)
    const away = applyTemplate(built.snapshot, 'cinematic-assembly', 'keep-content').snapshot;
    expect(away.direction?.buildFirst).toBe(true);
    const back = applyTemplate(away, 'cinematic-reveal', 'keep-content').snapshot;
    expect(buildFirstOf(back)).toBe(true);
    expect(regionOrder(back)).toBe('bottom-up');
    const plain = applyTemplate(applyTemplate(build('cinematic-reveal').snapshot, 'cinematic-assembly', 'keep-content').snapshot, 'cinematic-reveal', 'keep-content').snapshot;
    expect(buildFirstOf(plain)).toBe(false);
    expect(assemblyRegion(plain)!.scenes.every((sc) => sc.name === 'Exterior')).toBe(true);
    // 변환 중에 만든 것(단계를 몰라 짧은 컷)을 다시 적용하면 지금 단계대로 조립한다 — 짧은 컷은 고른 것이 아니다
    expect(regionOrder(applyTemplate(build('cinematic-reveal').snapshot, 'cinematic-reveal', 'keep-content', { hasBuildSteps: true }).snapshot)).toBe('build-step');
  });

  it('old projects keep their saved build: a montage reads as off, bottom-up or real steps read as on, and the old visualBuild flag still validates', () => {
    const v1 = buildProjectFromTemplate('cinematic-reveal-v1', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', buildFirst: false }).snapshot;
    const montage = { ...v1, templateSlug: 'cinematic-reveal' }; delete (montage as { direction?: unknown }).direction;
    expect(buildFirstOf(montage)).toBe(false);
    const stacked = { ...buildProjectFromTemplate('satisfying-build', { aspect: '9:16', hasModel: true, modelAssetId: 'm', buildFirst: true }).snapshot }; // 예전 "Show a visual build"를 켠 것
    delete (stacked as { direction?: unknown }).direction;
    expect(buildFirstOf(stacked)).toBe(true);
    expect(validateSnapshot(stacked).ok).toBe(true);
    expect(migrateSnapshot(stacked)).toBe(stacked);
    expect(validateSnapshot({ ...stacked, direction: { frontYawDeg: null, visualBuild: true } }).ok).toBe(true);
    for (const bad of [1, 'yes', null]) {
      expect(validateSnapshot({ ...stacked, direction: { frontYawDeg: null, visualBuild: bad as never } }).ok).toBe(false);
      expect(validateSnapshot({ ...stacked, direction: { frontYawDeg: null, buildFirst: bad as never } }).ok).toBe(false);
    }
    // 스타일이 있어도 스위치는 스타일을 지킨다
    const styled = take(applyStyle(build('cinematic-reveal').snapshot, 'premium-product'));
    const on = take(setBuildFirst(styled, true));
    expect(on.direction?.style).toBe('premium-product');
    expect(assemblyRegion(on)!.scenes[0]!.environment.background).toBe(styled.scenes[1]!.environment.background);
  });
});

describe('verified claims', () => {
  it('free text that states a different part count or size gets advice, the real number does not', () => {
    const work: WorkInfo = { title: null, creator: null, partCount: 1461, dimensions: { length: 42, width: 18, height: 30, unit: 'cm' } };
    expect(claimConflicts('Castle, 2,000 parts', work)).toEqual([{ claim: '2,000 parts', kind: 'parts', value: '1,461' }]);
    expect(claimConflicts('Castle, 1,461 parts', work)).toEqual([]);
    expect(claimConflicts('50 cm tall', work)).toEqual([{ claim: '50 cm', kind: 'size', value: '42 × 18 × 30 cm' }]);
    expect(claimConflicts('42 cm long', work)).toEqual([]);
    expect(claimConflicts('2 inches', work)).toEqual([]); // 다른 단위는 견주지 않는다
    expect(claimConflicts('2,000 parts', { ...work, partCount: null })).toEqual([]); // 모르는 값과는 견주지 않는다 (확인 못 함 — unverifiedClaims)
  });

  it('the export check adds one advice item for a title that disagrees with the bound part count', () => {
    const s = build('cinematic-reveal', { title: 'Gingerbread House — 2,000 parts' }).snapshot;
    const items = runQualityCheck({ snapshot: s, aspect: '9:16', bounds: DEFAULT_BOUNDS }).items.filter((x) => x.rule === 'unverified_claim');
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((x) => x.severity === 'advice')).toBe(true);
    expect(items[0]).toMatchObject({ title: '{label} doesn’t match the work’s details', params: { claim: '2,000 parts', value: '1,461', label: 'Title' } });
    const ok = build('cinematic-reveal', { title: 'Gingerbread House — 1,461 parts' }).snapshot;
    expect(runQualityCheck({ snapshot: ok, aspect: '9:16', bounds: DEFAULT_BOUNDS }).items.filter((x) => x.rule === 'unverified_claim')).toEqual([]);
  });
});

describe('no LEGO logo', () => {
  const lego = /lego/i;
  it('no template, brand default, text preset or element slot names or points at a LEGO logo or trademark image', () => {
    expect(JSON.stringify(MEDIA_TEMPLATES)).not.toMatch(/lego[^ ]*\.(png|jpe?g|svg|webp|gif)|logo/i);
    expect(JSON.stringify(DEFAULT_BRAND)).not.toMatch(lego);
    expect(JSON.stringify(TEXT_PRESETS)).not.toMatch(lego);
    expect(ELEMENT_POSITIONS.join()).not.toMatch(lego);
    // 만든 프로젝트의 자산 · 얹은 그림은 사람이 올린 파일뿐 (로고 자리는 프로젝트 로고 id)
    for (const slug of ALL) for (const aspect of MEDIA_ASPECTS as readonly MediaAspect[]) {
      const s = build(slug, { aspect, logoAssetId: 'my-logo' }).snapshot;
      const refs = [...s.assets.map((a) => a.id), ...s.tracks.flatMap((t) => t.clips.map((c) => c.assetId ?? ''))];
      expect(refs.filter((r) => lego.test(r)), `${slug} ${aspect}`).toEqual([]);
      expect(s.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'overlay').every((c) => c.assetId === 'my-logo')).toBe(true);
    }
  });
  it('the web ships no LEGO image file', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? files(join(dir, d.name)) : [join(dir, d.name)]));
    const web = join(__dirname, '../../web');
    const images = [...files(join(web, 'public')), ...files(join(web, 'src'))].filter((f) => /\.(png|jpe?g|svg|webp|gif|avif)$/i.test(f));
    expect(images.length).toBeGreaterThan(0);
    expect(images.filter((f) => lego.test(f.slice(web.length)))).toEqual([]);
  });
});

const regionOrder = (s: ProjectSnapshot) => assemblyRegion(s)?.scenes[0]?.animationTracks[0]?.order ?? null;
