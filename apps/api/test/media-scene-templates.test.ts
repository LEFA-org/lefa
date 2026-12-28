// Media Lab v2 템플릿 · 이력 · 글자 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS } from '../src/lib/media-scene/schema';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, applyTemplate, availableBindings, buildProjectFromTemplate, canRedo, canUndo, checkSnapshot, commit, createHistory, isDirty,
  markSaved, mergeConflict, redo, resolveText, safeZoneEdges, safeZoneRect, textOutsideSafeZone, undo, updateClip, validateSnapshot, type ProjectSnapshot, type WorkInfo,
} from '../src/lib/media-scene';
import { ASSEMBLY_ENGINES, sourceTemplate } from '../src/lib/media-scene/templates';

describe('media-scene templates', () => {
  it('switching to a shorter template keeps the person’s texts on one line apart — a stacked line is refused on save', () => {
    // 사람이 한 줄에 넣은 글 둘 (3 ~ 13초 · 14.3 ~ 20초). 20초 Model Tour → 쇼케이스(14초)로 바꾸면 뒤의 글을 끝 안으로 당기기만 해서는 앞 글 위에 겹쳤다
    const tour = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Moon base', durationS: 20 }).snapshot;
    const seed = tour.tracks.find((t) => t.type === 'text')!;
    const mine = (id: string, startFrame: number, durationFrames: number) => ({ ...seed.clips[0]!, id, startFrame, durationFrames, inFrame: 0, outFrame: durationFrames, text: { binding: 'custom' as const, content: id } });
    const s: ProjectSnapshot = { ...tour, tracks: [...tour.tracks, { ...seed, id: 'track-mine', name: 'Mine', clips: [mine('mine-a', 90, 300), mine('mine-b', 429, 171)] }] };
    expect(validateSnapshot(s).ok).toBe(true);
    const out = applyTemplate(s, 'cinematic-reveal', 'keep-content').snapshot;
    expect(out.durationFrames).toBe(420);
    const clips = out.tracks.find((t) => t.id === 'track-mine')!.clips;
    expect(clips.map((c) => [c.id, c.startFrame, c.durationFrames, c.outFrame - c.inFrame])).toEqual([['mine-a', 63, 210, 210], ['mine-b', 300, 120, 120]]); // 줄 전체를 0.7배 — 순서와 사이가 남는다
    expect(validateSnapshot(out)).toMatchObject({ ok: true });
  });
  it('new template texts do not share a line with a person’s text that gets pulled inside the shorter video', () => {
    const tour = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Moon base', durationS: 20 }).snapshot;
    // 템플릿 Title 줄의 끝(19 ~ 20초)에 사람이 더한 글 하나: 14초로 줄면 13 ~ 14초로 당겨져, 새 쇼케이스의 Reveal 제목과 겹친다
    const title = tour.tracks.find((t) => t.id === 'track-text-title')!;
    const mine = { ...title.clips[0]!, id: 'mine', startFrame: 570, durationFrames: 30, inFrame: 0, outFrame: 30, text: { binding: 'custom' as const, content: 'mine' } };
    const s: ProjectSnapshot = { ...tour, tracks: tour.tracks.map((t) => (t === title ? { ...t, clips: [...t.clips.filter((c) => c.startFrame + c.durationFrames <= 570), mine] } : t)) };
    expect(validateSnapshot(s).ok).toBe(true);
    const out = applyTemplate(s, 'cinematic-reveal', 'keep-content').snapshot;
    const fresh = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Moon base', durationS: 14 }).snapshot;
    const titles = (x: ProjectSnapshot) => x.tracks.flatMap((t) => t.clips).filter((c) => c.text?.binding === 'title').map((c) => [c.startFrame, c.durationFrames]).sort((a, b) => a[0]! - b[0]!);
    expect(titles(out)).toEqual(titles(fresh)); // 새 제목은 새 장면의 때 그대로
    expect(out.tracks.flatMap((t) => t.clips).find((c) => c.id === 'mine')).toMatchObject({ startFrame: 390, durationFrames: 30 });
    expect(validateSnapshot(out)).toMatchObject({ ok: true });
  });
  it('lists the templates in the gallery order (template merge A · B — TPL01) and the two director recipes as plain JSON data', () => {
    expect(MEDIA_TEMPLATES.filter((t) => !t.photoFirst).map((t) => [t.slug, t.name])).toEqual([
      ['cinematic-reveal', 'Cinematic Showcase'],
      ['exploded-assembly', 'Exploded Assembly'], ['dynamic-assembly', 'Dynamic Assembly'], // 조립 템플릿 둘 (test/media-tpl-seq)
      ['hero-reveal', 'Model Tour'], ['assembly-preview', 'Assembly Preview'],
      ['exploded-view', 'Exploded View'], // 템플릿 개편 S3 (플래그 뒤 — listed: 'v3')
      ['infinite-loop', 'Infinite Loop'], // S4
      ['satisfying-build-v2', 'Satisfying Build'], // S10
      ['build-story', 'Build Story'], // S14
      ['cinematic', 'Cinematic'], // S9
      ['detail-edit', 'Detail Edit'], // S12
      ['assembly', 'Assembly'], // 조립 재설계 S2 (플래그 MEDIA_ASSEMBLY_V1 뒤 — listed: 'asm')
    ]);
    // 사진 템플릿(실물 창작자 P1)은 목록 끝에 — 3D 템플릿 순서는 그대로 (test/media-physical-p1)
    expect(MEDIA_TEMPLATES.filter((t) => t.photoFirst).map((t) => [t.slug, t.name])).toEqual([['build-timelapse', 'Build Timelapse'], ['before-after', 'Before & After'], ['detail-reveal', 'Detail Reveal'], ['final-brick', 'Final Brick'], ['technique-tutorial', 'Technique Tutorial'], ['photo-carousel', 'Photo carousel']]);
    expect(MEDIA_TEMPLATES.filter((t) => t.director).map((t) => [t.slug, t.durationS])).toEqual([['hero-reveal', 18], ['assembly-preview', 22]]);
    expect(JSON.parse(JSON.stringify(MEDIA_TEMPLATES))).toEqual(MEDIA_TEMPLATES);
    expect(MEDIA_TEMPLATES[0]!.scenes.map((s) => [s.name, s.seconds])).toEqual([['Opening', 2], ['Build', 7], ['Reveal', 5]]); // SHOWCASE_PACE_CONFIG (2026-12-25: 20초 → 14초)
        for (const t of MEDIA_TEMPLATES.filter((x) => !x.photoFirst && !x.loop)) {
      expect(t.scenes.reduce((n, s) => n + s.seconds, 0)).toBe(t.durationS);
      expect([...t.aspects].sort()).toEqual([...MEDIA_ASPECTS].sort());
      expect(t.needs.some((n) => n.kind === 'music' && n.optional)).toBe(true);
    }
  });

  // 카드에 보이는 기본 비율 = aspects[0]: 옛 설명서 홍보(지운 템플릿)는 그때처럼 인스타그램 피드(1:1)
  it('the retired Instructions Promo keeps its 1:1 and the other templates’ defaults are unchanged', () => {
    const first = (slug: string) => MEDIA_TEMPLATES.find((t) => t.slug === slug)!.aspects[0];
    expect(sourceTemplate('instructions-promo-light')!.aspects[0]).toBe('1:1');
    expect(first('cinematic-reveal')).toBe('9:16');
    expect(first('hero-reveal')).toBe('9:16');
    expect(first('assembly-preview')).toBe('9:16');
  });

  // 디렉터 레시피는 모델 사실(디테일 묶음)에 따라 장면이 달라진다 — test/media-director.test.ts
  it('builds a valid, editable project for every template × aspect, with and without a model', () => {
    for (const t of MEDIA_TEMPLATES.filter((x) => !x.director && !x.photoFirst && !x.loop)) for (const aspect of MEDIA_ASPECTS) for (const hasModel of [true, false]) {
      const { snapshot, notes } = buildProjectFromTemplate(t.slug, { aspect, hasModel, photos: ['p1', 'p2'], title: 'Moon base', creator: 'mira', hasBuildSteps: true, cta: 'Instructions on Rebrickable' });
      const r = validateSnapshot(snapshot);
      expect(r.ok, `${t.slug} ${aspect} ${hasModel}: ${JSON.stringify(r.ok ? [] : r.issues)}`).toBe(true);
      expect(checkSnapshot(snapshot).filter((i) => i.code === 'safe-zone'), `${t.slug} ${aspect}`).toEqual([]);
      // 조립 템플릿(Exploded · Dynamic Assembly)은 길이를 모델이 정한다 (카드의 초는 요약 — 모델이 있으면 길이는 템플릿 엔진의 몫이라 test/media-tpl-seq가 따로 본다)
      if (!(ASSEMBLY_ENGINES.includes(t.slug) && hasModel)) expect(snapshot.durationFrames).toBe(t.durationS * 30);
      if (hasModel) {
        // Exploded View는 카드 · 공개 화면에 다섯 구간을 요약하지만 실제 장면은 셋이다 (분해 · 검사 · 재결합이 한 장면 안에서 이어진다 — test/media-tpl-exploded가 따로 본다)
        // Cinematic도 카드에는 일곱 구간(디테일은 한 줄)이지만 실제 장면은 디테일 후보 수만큼 (test/media-tpl-cinematic)
        if (t.slug === 'cinematic') { expect(snapshot.scenes.length).toBeGreaterThanOrEqual(6); expect(snapshot.scenes[0]!.name).toBe('First glimpse'); continue; }
        if (t.slug === 'detail-edit') { expect(snapshot.scenes.map((s) => s.name)).toEqual(['Hook', 'Detail 1', 'Detail 2', 'Detail 3', 'Side pass', 'Descent', 'Reveal', 'Loop back']); continue; } // S12 — 카드는 여섯 구간, 실제 장면은 여덟 (test/media-tpl-detail)
        // 조립 템플릿: 카드는 세 구간, 실제 장면도 셋 (Hook · Assembly · Reveal) — 길이는 모델이 정한다 (test/media-tpl-seq)
        if (ASSEMBLY_ENGINES.includes(t.slug)) { expect(snapshot.scenes.map((s) => s.name)).toEqual(['Hook', 'Assembly', 'Reveal']); continue; }
        if (t.slug === 'exploded-view') { expect(snapshot.scenes.map((s) => s.name)).toEqual(['Whole', 'Pull apart', 'Ending']); continue; }
        // Satisfying Build (S10)도 카드에는 여섯 구간, 실제 장면은 셋 (Burst · Build · Complete — test/media-tpl-build가 따로 본다)
        if (t.slug === 'satisfying-build-v2') { expect(snapshot.scenes.map((s) => s.name)).toEqual(['Burst', 'Build', 'Complete']); continue; }
        expect(snapshot.scenes.map((s) => s.name)).toEqual(t.scenes.map((s) => s.name));
        expect(snapshot.scenes.map((s) => s.durationFrames)).toEqual(t.scenes.map((s) => s.seconds * 30));
      } else {
        // 사진만: 장면 이름은 사진 번호 (편집기 D5 — "Orbit" 같은 3D 장면 이름이 사진에 붙지 않게), 글자 없는 긴 장면은 4초 이하 컷으로 나뉘어 사진을 번갈아
        const names = snapshot.scenes.map((s) => s.name);
        expect(names.every((n) => /^Photo (1|2)$/.test(n)), `photos-only scene names: ${names.join(', ')}`).toBe(true);
        const continues = snapshot.scenes.filter((s) => /-m\d+$/.test(s.id));
        expect(continues.every((s) => s.durationFrames <= 4 * 30), `montage cuts stay short: ${JSON.stringify(snapshot.scenes.map((s) => [s.id, s.durationFrames]))}`).toBe(true);
        expect(continues.every((s, i) => !i || s.assetRefs[0] !== continues[i - 1]!.assetRefs[0])).toBe(true);
      }
      expect(snapshot.templateSlug).toBe(t.slug);
      expect(notes).toContain('music-not-included');
      if (!hasModel) { expect(notes).toContain('photo-scenes-instead-of-model'); expect(snapshot.scenes.every((s) => s.kind === 'media' && s.mediaMotion)).toBe(true); }
    }
  });

  // 쇼케이스 (템플릿 통합 S2): "Build the model first"는 단계가 있을 때만 기본 켬 — 단계가 없으면 외관 몽타주, 켜면 보여주기용 조립(아래 → 위) (test/media-ending.test.ts · media-tplmerge.test.ts)
  it('without build steps shows the exterior by default, and flags a visual-only assembly when the build is switched on', () => {
    const none = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true });
    expect(none.notes).toContain('exterior-instead-of-build');
    expect(none.snapshot.scenes.every((sc) => !sc.animationTracks.length)).toBe(true);
    expect(none.snapshot.direction).toBeUndefined();
    const no = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, buildFirst: true });
    expect(no.notes).toContain('visual-only-assembly');
    expect(no.snapshot.scenes[1]!.animationTracks[0]!.order).toBe('bottom-up');
    expect(no.snapshot.direction).toEqual({ frontYawDeg: null, buildFirst: true });
    const yes = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, hasBuildSteps: true });
    expect(yes.notes).not.toContain('visual-only-assembly');
    expect(yes.snapshot.scenes[1]!.animationTracks[0]!.order).toBe('build-step');
  });

  it('the retired Instructions Promo still rebuilds as it was: cover photo when there is one, otherwise the model, and never invents link text', () => {
    const cover = buildProjectFromTemplate('instructions-promo-light', { aspect: '4:5', hasModel: true, photos: ['cover'] });
    expect(cover.snapshot.scenes[0]!).toMatchObject({ kind: 'media', assetRefs: ['cover'] });
    expect(cover.snapshot.scenes[1]!.kind).toBe('model');
    expect(cover.notes).toContain('add-link-text');
    const noCover = buildProjectFromTemplate('instructions-promo-light', { aspect: '4:5', hasModel: true });
    expect(noCover.notes).toContain('cover-from-model');
    expect(noCover.snapshot.scenes[0]!.kind).toBe('model');
  });

  it('scales scenes to the chosen length within the limits', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, hasBuildSteps: true, durationS: 30 }).snapshot;
    expect(s.scenes.map((x) => x.durationFrames)).toEqual([129, 450, 321]); // 2 / 7 / 5 → 4.3 / 15 / 10.7초
    const short = buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, durationS: 1 }).snapshot;
    expect(validateSnapshot(short).ok).toBe(true);
    expect(short.scenes.every((x) => x.durationFrames >= 30)).toBe(true);
    expect(buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, durationS: 600 }).snapshot.durationFrames).toBe(SCENE_LIMITS.maxTotalSeconds * 30);
  });

  it('applyTemplate keeps text, assets and music, and resets scenes and camera', () => {
    const start = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', photos: ['p'], title: 'Moon base', musicAssetId: 'song' }).snapshot;
    // 사용자가 글자를 고쳤다
    const edited = updateClip(start, 'text-title-1', { text: { binding: 'custom', content: 'My own words' } });
    expect(edited.ok).toBe(true);
    const mine = edited.ok ? edited.snapshot : start;
    const r = applyTemplate(mine, 'build-story', 'keep-content');
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    // 고친 글자 · 음원은 그대로, 고치지 않은 템플릿 글자는 새 템플릿의 자리 · 때로
    const mineEdited = mine.tracks.flatMap((t) => t.clips).find((c) => c.id === 'text-title-1')!;
    // 글 · 자리 · 때는 그대로. 배경이 어두운 쇼케이스에서 밝은 Build Story로 가니 글자색만 배경에 맞춰 바뀐다 (흰색 → 어두운 색)
    const kept = r.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === 'text-title-1')!;
    const bare = (c: typeof kept) => JSON.parse(JSON.stringify({ ...c, textStyle: { ...c.textStyle, color: undefined } }));
    expect(bare(kept)).toEqual(bare(mineEdited)); expect(kept.text?.content).toBe('My own words');
    // 음원은 그대로 — 길이만 새 영상 길이에 맞춰 잘린다 
    const song = mine.tracks.find((t) => t.type === 'audio')!; const newLen = r.snapshot.durationFrames;
    expect(r.snapshot.tracks.find((t) => t.type === 'audio')).toEqual({ ...song, clips: song.clips.map((c) => { const d = Math.min(c.durationFrames, newLen); return { ...c, durationFrames: d, outFrame: c.inFrame + d }; }) });
    const fresh = buildProjectFromTemplate('build-story', { aspect: '9:16', hasModel: true, modelAssetId: 'm', photos: ['p'], title: 'Moon base', musicAssetId: 'song' }).snapshot;
    const others = (x: ProjectSnapshot) => x.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c !== mineEdited).map((c) => [c.text?.binding, c.startFrame, c.durationFrames]).sort();
    expect(others({ ...r.snapshot, tracks: r.snapshot.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== 'text-title-1') })) })).toEqual(others(fresh));
    expect(r.snapshot.work).toBe(mine.work);
    expect(r.snapshot.assets).toEqual(mine.assets);
    // 새 템플릿의 길이 (옛 20초가 아니다), 그래서 length는 바뀐 것
    expect(r.snapshot.durationFrames).toBe(fresh.durationFrames);
    expect(r.snapshot.scenes.map((s) => s.name)).toEqual(fresh.scenes.map((s) => s.name));
    expect(r.snapshot.scenes[1]!.assetRefs).toEqual(['m']);
    expect(r.snapshot.templateSlug).toBe('build-story');
    expect(r.kept).toEqual(['text', 'music', 'assets', 'work-info', 'aspect']);
    expect(r.reset).toEqual(['length', 'scenes', 'camera', 'model-animation', 'transitions', 'background']);
    expect(r.notes).not.toContain('music-not-included');
    // 바뀐 글자는 그대로
    expect(r.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === 'text-title-1')!.text!.content).toBe('My own words');
  });
});

describe('media-scene history', () => {
  const a = { v: 1 }, b = { v: 2 }, c = { v: 3 }, d = { v: 4 };

  it('applyTemplate trims a song that is longer than the new template, and leaves it when it is shorter', () => {
    const start = buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'm', title: 'Moon base', musicAssetId: 'song', durationS: 20 }).snapshot; // 20초 (쇼케이스의 처음 14초보다 긴 곡이 18초 Cinematic으로 줄어든다)
    const song = start.tracks.find((t) => t.type === 'audio')!;
    const shortT = applyTemplate(start, 'cinematic', 'keep-content');
    const newLen = shortT.snapshot.durationFrames; expect(newLen).toBeLessThan(song.clips[0]!.durationFrames);
    expect(shortT.snapshot.tracks.find((t) => t.type === 'audio')).toEqual({ ...song, clips: song.clips.map((c) => ({ ...c, durationFrames: newLen, outFrame: newLen })) });
  });
  it('undoes and redoes, and a new edit clears redo', () => {
    let h = createHistory(a);
    h = commit(commit(h, b), c);
    expect(canUndo(h)).toBe(true); expect(canRedo(h)).toBe(false);
    h = undo(h); expect(h.present).toBe(b);
    h = undo(h); expect(h.present).toBe(a); expect(canUndo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    h = redo(h); expect(h.present).toBe(b);
    h = commit(h, d); expect(canRedo(h)).toBe(false); expect(h.past).toEqual([a, b]);
  });

  it('is bounded and coalesces repeated edits of one control', () => {
    let h = createHistory({ v: 0 }, 0, 3);
    for (let i = 1; i <= 10; i++) h = commit(h, { v: i });
    expect(h.past.map((x) => x.v)).toEqual([7, 8, 9]);
    let k = createHistory(a);
    k = commit(k, b, { coalesceKey: 'fov' }); k = commit(k, c, { coalesceKey: 'fov' }); k = commit(k, d, { coalesceKey: 'fov' });
    expect(k.past).toEqual([a]); expect(k.present).toBe(d);
    expect(undo(k).present).toBe(a);
  });

  it('tracks dirty state against the last save', () => {
    let h = createHistory(a, 5);
    expect(isDirty(h)).toBe(false);
    h = commit(h, b); expect(isDirty(h)).toBe(true);
    h = undo(h); expect(isDirty(h)).toBe(false);
    h = markSaved(redo(h), b, 6); expect(isDirty(h)).toBe(false); expect(h.baseRevision).toBe(6);
  });

  it('never overwrites: a newer server revision with local edits is a conflict', () => {
    expect(mergeConflict({ baseRevision: 3, snapshot: a, dirty: true }, { revision: 3, snapshot: a })).toEqual({ kind: 'clean', action: 'save', ifMatch: 3 });
    expect(mergeConflict({ baseRevision: 3, snapshot: a, dirty: false }, { revision: 3, snapshot: a })).toEqual({ kind: 'clean', action: 'none' });
    expect(mergeConflict({ baseRevision: 3, snapshot: a, dirty: false }, { revision: 4, snapshot: b })).toEqual({ kind: 'clean', action: 'take-remote', revision: 4 });
    expect(mergeConflict({ baseRevision: 3, snapshot: { x: [1, { y: 2 }] }, dirty: true }, { revision: 4, snapshot: { x: [1, { y: 2 }] } })).toMatchObject({ kind: 'clean', action: 'take-remote' });
    expect(mergeConflict({ baseRevision: 3, snapshot: a, dirty: true }, { revision: 4, snapshot: b })).toEqual({ kind: 'conflict', localBase: 3, remoteRevision: 4, choices: ['use-latest', 'save-as-copy'] });
    expect(mergeConflict({ baseRevision: 5, snapshot: a, dirty: true }, { revision: 4, snapshot: a }).kind).toBe('conflict');
  });
});

describe('media-scene text', () => {
  const none: WorkInfo = { title: null, creator: '  ', partCount: 0, dimensions: null };
  const full: WorkInfo = { title: 'Moon base', creator: 'mira', partCount: 1234, dimensions: { length: 32, width: 16, height: 20.5, unit: 'studs' } };

  it('hides missing work info instead of inventing it, and always shows units', () => {
    for (const b of ['title', 'creator', 'part-count', 'dimensions', 'build-progress'] as const) expect(resolveText({ binding: b, content: '' }, none)).toBeNull();
    expect(resolveText({ binding: 'custom', content: '' }, full)).toBeNull();
    expect(resolveText({ binding: 'dimensions', content: '' }, full)).toBe('32 × 16 × 20.5 studs');
    expect(resolveText({ binding: 'part-count', content: '' }, full)).toBe('1,234 parts');
    expect(resolveText({ binding: 'creator', content: '' }, full)).toBe('by mira');
    expect(resolveText({ binding: 'build-progress', content: '' }, full, { assembled: 0.625 })).toBe('62% built');
    expect(resolveText({ binding: 'title', content: '' }, full, undefined, (v) => (v.binding === 'title' ? `«${v.text}»` : ''))).toBe('«Moon base»');
    expect(availableBindings(none)).toEqual({ title: false, creator: false, 'part-count': false, dimensions: false, 'work-link': false });
    expect(availableBindings(full)).toEqual({ title: true, creator: true, 'part-count': true, dimensions: true, 'work-link': false });
    expect(availableBindings({ ...full, link: 'lefa.pics/projects/x' })['work-link']).toBe(true);
  });

  it('checks text against the SNS safe zone for each aspect', () => {
    const z = safeZoneRect('9:16');
    expect(textOutsideSafeZone('9:16', { x: z.x, y: z.y, w: z.w, h: z.h })).toBe(false);
    expect(safeZoneEdges('9:16', { x: 0.1, y: 0.85, w: 0.5, h: 0.08 })).toEqual(['bottom']);
    expect(safeZoneEdges('9:16', { x: 0.1, y: 0.4, w: 0.9, h: 0.08 })).toEqual(['right']);
    // 설계 ED26: 9:16 안전 사각형은 1080 × 1920에서 x 65 → 1015 · y 269 → 1248 (좌우 6% · 위 14% · 아래 35%)
    expect(z.x * 1080).toBeCloseTo(65); expect((z.x + z.w) * 1080).toBeCloseTo(1015); expect(z.y * 1920).toBeCloseTo(269); expect((z.y + z.h) * 1920).toBeCloseTo(1248);
    expect(safeZoneEdges('9:16', { x: 0.1, y: 0.05, w: 0.5, h: 0.05 })).toEqual(['top']);
    // 같은 상자가 1:1에서는 안전 (위 · 아래 가리는 띠가 없다)
    expect(safeZoneEdges('9:16', { x: 0.1, y: 0.1, w: 0.5, h: 0.05 })).toEqual(['top']);
    expect(textOutsideSafeZone('1:1', { x: 0.1, y: 0.1, w: 0.5, h: 0.05 })).toBe(false);
    expect(safeZoneEdges('16:9', { x: 0.1, y: 0.82, w: 0.5, h: 0.1 })).toEqual(['bottom']);
  });
});
