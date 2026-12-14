// 실물 창작자 P1 (Build Timelapse · Before & After): 시간 → 사진 고르기 경계 프레임 · Day n · 사진 수 한도 · 순서 바꾸기 · 템플릿 만들기 · 미리보기 = 내보내기 (같은 evaluate()). 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { PHYSICAL_CONFIG } from '../src/lib/media-physical-p1-config';
import {
  PHOTO_TEMPLATE_SLUGS, SEQUENCE_MAX, applyTemplate, beforeAfterOf, blendFrames, buildProjectFromTemplate, capPhotos, dayLabelState, dayNumber, daysBetween, evaluate, isDateOrdered, moveItem, moveTimelapsePhoto,
  oddShapes, removeTimelapsePhoto, sequenceFrames, sequenceIndex, sequencePick, sequenceStartFrame, setBeforeAfterLabels, setBeforeAfterPhoto, setTimelapseDays, setTimelapseHold, setTimelapsePhotos,
  setTimelapseSpeed, sortedScenes, speedHz, startTemplateFor, swapBeforeAfter, templateAvailability, timelapseOf, validateSnapshot, type ProjectSnapshot,
} from '../src/lib/media-scene';

const FPS = 30;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
/** 하루씩 건너뛰는 날짜 (2026-11-03부터) */
const dates = (list: string[], step = 2) => Object.fromEntries(list.map((id, i) => [id, new Date(Date.UTC(2026, 10, 3 + i * step)).toISOString().slice(0, 10)]));
const make = (n: number, o: { slug?: 'build-timelapse' | 'before-after'; dated?: boolean; title?: string | null } = {}) => {
  const photos = ids(n);
  return buildProjectFromTemplate(o.slug ?? 'build-timelapse', { aspect: '9:16', fps: FPS, hasModel: false, photos, ...(o.dated === false ? {} : { photoDates: dates(photos) }), title: o.title === undefined ? 'Gingerbread House' : o.title, creator: 'Lefa Samples' }).snapshot;
};
const ok = (r: { ok: boolean; snapshot?: ProjectSnapshot }) => { expect(r.ok).toBe(true); return (r as { snapshot: ProjectSnapshot }).snapshot; };
const seqScene = (s: ProjectSnapshot) => timelapseOf(s)!.seq;

describe('시간 → 사진 고르기 (경계 프레임)', () => {
  const seq = { hz: 4 }; // 0.25 s = fps 30에서 7.5프레임
  it('사진 하나당 fps/hz 프레임, 경계 프레임에서 다음 사진으로', () => {
    expect(sequenceIndex(seq, 4, 0, FPS)).toBe(0);
    expect(sequenceIndex(seq, 4, 7, FPS)).toBe(0);
    expect(sequenceIndex(seq, 4, 8, FPS)).toBe(1); // 7.5 → 8번째 프레임부터 두 번째 사진
    expect(sequenceStartFrame(seq, 1, FPS)).toBe(8);
    for (let i = 0; i < 4; i++) expect(sequenceIndex(seq, 4, sequenceStartFrame(seq, i, FPS), FPS)).toBe(i); // 역함수
  });
  it('마지막 사진은 장면 끝까지 · 범위 밖 프레임은 처음 · 끝 사진', () => {
    expect(sequenceIndex(seq, 4, 10_000, FPS)).toBe(3);
    expect(sequenceIndex(seq, 4, -5, FPS)).toBe(0);
    expect(sequenceIndex(seq, 1, 99, FPS)).toBe(0);
  });
  it('장면은 사진 수 × 장당 시간, 최소 1초', () => {
    expect(sequenceFrames(18, speedHz('medium'), FPS)).toBe(Math.round(18 * 0.25 * FPS)); // 4.5 s
    expect(sequenceFrames(2, speedHz('fast'), FPS)).toBe(FPS); // 0.24 s → 최소 1 s
  });
  it('디졸브는 사진이 바뀐 뒤 짧게, 첫 사진 · 끈 장면에는 없다', () => {
    const sc = { assetRefs: ids(4), mediaSequence: { hz: 4, blend: true } };
    expect(sequencePick(sc, 0, FPS)).toEqual({ assetId: 'p1', prev: null, progress: 1 });
    const at = sequenceStartFrame(seq, 1, FPS); const n = blendFrames(seq, FPS);
    expect(n).toBeGreaterThan(0);
    expect(sequencePick(sc, at, FPS)).toMatchObject({ assetId: 'p2', prev: 'p1', progress: 0 });
    expect(sequencePick(sc, at + n, FPS)).toMatchObject({ assetId: 'p2', prev: null, progress: 1 });
    expect(sequencePick({ ...sc, mediaSequence: { hz: 4, blend: false } }, at, FPS).prev).toBeNull();
  });
});

describe('날짜 · Day n', () => {
  it('일수는 UTC 날짜끼리 센다 (서머타임에 흔들리지 않는다)', () => {
    expect(daysBetween('2026-11-03', '2026-11-03')).toBe(0);
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-11-03', '2026-12-04')).toBe(31);
    expect(dayNumber('2026-11-03', '2026-11-03')).toBe(1);
    expect(dayNumber('2026-12-04', '2026-11-03')).toBe(32);
  });
  it('날짜순 = 모두 날짜가 있고 줄지 않는다 (같은 날은 괜찮다)', () => {
    expect(isDateOrdered(['2026-11-03', '2026-11-03', '2026-11-09'])).toBe(true);
    expect(isDateOrdered(['2026-11-09', '2026-11-03'])).toBe(false);
    expect(isDateOrdered(['2026-11-03', undefined])).toBe(false);
    expect(isDateOrdered([])).toBe(false);
  });
  it('Build Timelapse: 그 프레임의 사진 날짜에서 Day n 알약이 나온다', () => {
    const s = make(5); const t = timelapseOf(s)!; const a = t.seq.startFrame;
    const day = (frame: number) => evaluate(s, frame)!.overlays.find((o) => o.clipId.endsWith('-pill'))?.text;
    expect(day(0)).toBe('Day 1'); // Open = 첫 사진
    expect(day(a + sequenceStartFrame({ hz: t.hz }, 2, FPS) + 1)).toBe('Day 5'); // 세 번째 사진 = 4일 뒤
    expect(day(s.durationFrames - 1)).toBe('Day 9'); // Final = 마지막 사진 (하루 건너뛰기 2일 × 4)
  });
  it('날짜가 없는 사진이 하나라도 있으면 Day 글자가 없다 (작품 사진으로 대신한 경우)', () => {
    const s = make(5, { dated: false });
    expect(timelapseOf(s)!.days).toBe(false);
    expect(evaluate(s, 3)!.overlays.some((o) => o.clipId.endsWith('-pill'))).toBe(false);
    expect(setTimelapseDays(s, true).ok).toBe(false);
    expect(dayLabelState(s, ids(5))).toEqual({ ok: false, reason: 'no-dates' });
  });
  it('순서를 날짜순이 아니게 바꾸면 Day 글자가 저절로 꺼지고, 되돌려도 다시 켜지지 않는다', () => {
    let s = make(5);
    s = ok(moveTimelapsePhoto(s, 0, 3));
    expect(timelapseOf(s)!.days).toBe(false);
    expect(evaluate(s, 3)!.overlays.some((o) => o.clipId.endsWith('-pill'))).toBe(false);
    expect(setTimelapseDays(s, true).ok).toBe(false);
    expect(dayLabelState(s, timelapseOf(s)!.photos)).toEqual({ ok: false, reason: 'not-ordered' });
    s = ok(moveTimelapsePhoto(s, 3, 0)); // 날짜순으로 돌아옴
    expect(timelapseOf(s)!.days).toBe(false);
    s = ok(setTimelapseDays(s, true));
    expect(timelapseOf(s)!.days).toBe(true);
  });
});

describe('사진 수 한도 · 모양', () => {
  it('한 장면에는 maxPhotos까지 — 앞에서부터 고르고 나머지는 잠근다 (장면 수 한도와 별개)', () => {
    const { picked, locked } = capPhotos(ids(74));
    expect(picked).toHaveLength(SEQUENCE_MAX); expect(locked).toHaveLength(74 - SEQUENCE_MAX);
    expect(picked[0]).toBe('p1'); expect(locked[0]).toBe(`p${SEQUENCE_MAX + 1}`);
    expect(make(74).scenes.length).toBe(3); // 사진이 많아도 장면은 셋
    expect(seqScene(make(74)).assetRefs).toHaveLength(SEQUENCE_MAX);
  });
  it('setTimelapsePhotos는 한도를 넘거나 프로젝트에 없는 사진을 거절한다', () => {
    const s = make(5);
    expect(setTimelapsePhotos(s, [...ids(5), ...Array.from({ length: SEQUENCE_MAX }, (_, i) => `x${i}`)]).ok).toBe(false);
    expect(setTimelapsePhotos(s, ['p1', 'nope']).ok).toBe(false);
    expect(setTimelapsePhotos(s, ['p1', 'p1']).ok).toBe(false);
    expect(setTimelapsePhotos(s, []).ok).toBe(false);
  });
  it('모양이 중앙값에서 15% 넘게 다른 사진만 표시한다', () => {
    const wide = { width: 1600, height: 900 }; const tall = { width: 900, height: 1600 };
    expect(oddShapes([wide, wide, wide, tall, null])).toEqual([3]);
    expect(oddShapes([wide, { width: 1500, height: 900 }])).toEqual([]);
    expect(oddShapes([wide])).toEqual([]);
  });
  it('최소 사진 수: Build Timelapse 3장 · Before & After 2장 — 모자라면 잠그고 이유를 준다', () => {
    const a = (slug: string, photos: number) => templateAvailability(slug, { hasSteps: null, modelState: null, hasModel: false, photos });
    expect(a('build-timelapse', 2)).toEqual({ ok: false, reason: 'Needs {n} photos', params: { n: PHYSICAL_CONFIG.minPhotos.timelapse } });
    expect(a('build-timelapse', 3)).toEqual({ ok: true });
    expect(a('before-after', 1)).toMatchObject({ ok: false, params: { n: PHYSICAL_CONFIG.minPhotos.beforeAfter } });
    expect(a('before-after', 2)).toEqual({ ok: true });
    expect(a('cinematic-reveal', 0)).toEqual({ ok: true });
  });
  it('Build Log로 시작하면 3장 이상은 Build Timelapse, 딱 2장은 Before & After, 그 밖은 고르지 않는다', () => {
    expect(startTemplateFor(18)).toBe('build-timelapse'); expect(startTemplateFor(3)).toBe('build-timelapse');
    expect(startTemplateFor(2)).toBe('before-after'); expect(startTemplateFor(1)).toBeNull(); expect(startTemplateFor(0)).toBeNull();
  });
});

describe('Build Timelapse 만들기', () => {
  it('장면 셋: Open(첫 사진) · Timelapse(전부) · Final(마지막 사진 + 작품 이름), 길이 = 사진 수 × Speed, 검증 통과', () => {
    const s = make(18); const list = sortedScenes(s.scenes);
    expect(list.map((x) => x.name)).toEqual(['Open', 'Timelapse', 'Final']);
    expect(list[0]!.assetRefs).toEqual(['p1']); expect(list[1]!.assetRefs).toEqual(ids(18)); expect(list[2]!.assetRefs).toEqual(['p18']);
    expect(list[1]!.durationFrames).toBe(Math.round(18 * PHYSICAL_CONFIG.speeds.medium * FPS));
    expect(s.durationFrames).toBe((PHYSICAL_CONFIG.openS + 18 * PHYSICAL_CONFIG.speeds.medium + PHYSICAL_CONFIG.holdLastS) * FPS);
    expect(s.templateSlug).toBe('build-timelapse');
    expect(s.assets.filter((a) => a.kind === 'image').every((a) => !!a.date)).toBe(true);
    const v = validateSnapshot(s); expect(v.ok).toBe(true);
    expect(s.tracks.find((t) => t.id === 'track-text-title')!.clips[0]!.startFrame).toBe(list[2]!.startFrame);
  });
  it('미리보기 = 내보내기: 같은 evaluate()가 장면 안에서 시간으로 사진을 고른다 (렌더러는 media.assetId만 읽는다)', () => {
    const s = make(10); const t = timelapseOf(s)!;
    const photoAt = (f: number) => evaluate(s, f)!.media?.assetId;
    expect(photoAt(0)).toBe('p1');
    for (let i = 0; i < 10; i++) expect(photoAt(t.seq.startFrame + sequenceStartFrame({ hz: t.hz }, i, FPS) + blendFrames({ hz: t.hz }, FPS))).toBe(`p${i + 1}`);
    expect(photoAt(s.durationFrames - 1)).toBe('p10');
    // 같은 프레임을 두 번 평가해도 같다 (프레임만으로 정해진다 — 스크럽해도 같은 사진)
    expect(JSON.stringify(evaluate(s, t.seq.startFrame + 11))).toBe(JSON.stringify(evaluate(s, t.seq.startFrame + 11)));
  });
  it('사진이 바뀌는 프레임에는 짧은 디졸브(앞 사진 → 뒤 사진)가 evaluate에서 나온다', () => {
    const s = make(10); const t = timelapseOf(s)!; const f = t.seq.startFrame + sequenceStartFrame({ hz: t.hz }, 3, FPS);
    const fr = evaluate(s, f)!;
    expect(fr.transition).toMatchObject({ type: 'cross-dissolve', progress: 0 });
    expect(fr.transition!.from!.media!.assetId).toBe('p3');
    expect(fr.media!.assetId).toBe('p4');
    expect(evaluate(s, t.seq.startFrame)!.transition).toBeNull(); // 첫 사진 · 장면 시작은 디졸브 없음 (컷)
  });
  it('옛 클라이언트: mediaSequence를 모르면 첫 사진만 (assetRefs[0])', () => {
    const s = make(10); const old = { ...s, scenes: s.scenes.map((x) => { const { mediaSequence: _m, ...rest } = x; void _m; return rest; }) } as ProjectSnapshot;
    const t = timelapseOf(s)!;
    expect(evaluate(old, t.seq.startFrame + 40)!.media!.assetId).toBe('p1');
  });
});

describe('리뷰 보완 (P1 #190)', () => {
  it('장면 안 디졸브의 앞 그림 키(장면 + 앞 사진)가 사진이 바뀔 때마다 달라진다 — Preview가 처음 그린 1번 사진을 계속 깔지 않는다', () => {
    const s = make(8); const t = timelapseOf(s)!; const keys: string[] = [];
    for (let i = 1; i < 8; i++) {
      const fr = evaluate(s, t.seq.startFrame + sequenceStartFrame({ hz: t.hz }, i, FPS))!; const from = fr.transition!.from!;
      keys.push(`${from.sceneId}:${from.media?.assetId ?? ''}`);
      expect(from.media!.assetId).toBe(`p${i}`); expect(fr.media!.assetId).toBe(`p${i + 1}`); // 미리보기와 내보내기가 같은 두 사진을 섞는다
    }
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('Timelapse 옆에 3D 장면이 있으면 그 장면에는 사진 · mediaSequence를 쓰지 않는다 (편집이 거절되지 않고 저장이 깨지지 않는다)', () => {
    const s = make(6); const list = sortedScenes(s.scenes);
    const model = { ...list[0]!, id: 'scene-3d', name: 'Model', kind: 'model' as const, assetRefs: ['m1'], mediaSequence: undefined };
    delete (model as { mediaSequence?: unknown }).mediaSequence;
    // Open 자리를 3D 장면으로 바꾼다
    const swapped: ProjectSnapshot = { ...s, assets: [...s.assets, { id: 'm1', kind: 'model' }], scenes: s.scenes.map((x) => (x.id === list[0]!.id ? model : x)) };
    expect(timelapseOf(swapped)!.open).toBeNull();
    for (const r of [moveTimelapsePhoto(swapped, 5, 0), setTimelapseDays(swapped, false), setTimelapseSpeed(swapped, 'fast'), setTimelapseHold(swapped, false)]) {
      if (!r.ok) continue; // Hold는 Final이 있으니 된다
      const out = r.snapshot; expect(sortedScenes(out.scenes).find((x) => x.id === 'scene-3d')).toMatchObject({ kind: 'model', assetRefs: ['m1'] });
      expect(validateSnapshot(out).ok).toBe(true);
    }
    expect(moveTimelapsePhoto(swapped, 5, 0).ok).toBe(true);
  });
  it('mediaSequence 장면은 사진이 한도(maxPhotos)를 넘으면 검증 오류', () => {
    const s = make(5); const t = timelapseOf(s)!; const many = Array.from({ length: SEQUENCE_MAX + 1 }, (_, i) => `p${(i % 5) + 1}`);
    const bad = { ...s, scenes: s.scenes.map((x) => (x.id === t.seq.id ? { ...x, assetRefs: many } : x)) };
    const v = validateSnapshot(bad); expect(v.ok).toBe(false);
    expect(validateSnapshot({ ...s, scenes: s.scenes.map((x) => (x.id === t.seq.id ? { ...x, assetRefs: many.slice(0, SEQUENCE_MAX) } : x)) }).ok).toBe(true);
  });
});

describe('Build Timelapse 편집', () => {
  it('Speed: 장면 길이가 사진 수 × 장당 시간으로 바뀌고 Final 글자가 따라 옮겨간다', () => {
    const s = make(18); const slow = ok(setTimelapseSpeed(s, 'slow')); const t = timelapseOf(slow)!;
    expect(t.speed).toBe('slow'); expect(t.seq.durationFrames).toBe(Math.round(18 * 0.5 * FPS));
    expect(slow.durationFrames).toBe(t.open!.durationFrames + t.seq.durationFrames + t.final!.durationFrames);
    const title = slow.tracks.find((x) => x.id === 'track-text-title')!.clips[0]!;
    expect(title.startFrame).toBe(t.final!.startFrame); expect(title.startFrame + title.durationFrames).toBe(slow.durationFrames);
    expect(validateSnapshot(slow).ok).toBe(true);
    expect(timelapseOf(ok(setTimelapseSpeed(slow, 'fast')))!.seq.durationFrames).toBe(Math.round(18 * 0.12 * FPS));
  });
  it('Hold the last photo: Final이 길어지고 끄면 짧아진다 (글자가 따라간다)', () => {
    const s = make(10); const off = ok(setTimelapseHold(s, false));
    expect(timelapseOf(off)!.hold).toBe(false); expect(timelapseOf(off)!.final!.durationFrames).toBe(Math.round(PHYSICAL_CONFIG.finalS * FPS));
    expect(timelapseOf(ok(setTimelapseHold(off, true)))!.hold).toBe(true);
    expect(validateSnapshot(off).ok).toBe(true);
  });
  it('순서 바꾸기: 앞 사진은 Open, 뒤 사진은 Final로 따라가고 장면 길이는 그대로', () => {
    const s = make(6); const moved = ok(moveTimelapsePhoto(s, 5, 0));
    const t = timelapseOf(moved)!;
    expect(t.photos).toEqual(['p6', 'p1', 'p2', 'p3', 'p4', 'p5']); expect(t.open!.assetRefs).toEqual(['p6']); expect(t.final!.assetRefs).toEqual(['p5']);
    expect(t.seq.durationFrames).toBe(timelapseOf(s)!.seq.durationFrames);
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]); expect(moveItem([1, 2, 3], 1, 1)).toEqual([1, 2, 3]); expect(moveItem([1, 2, 3], 0, 9)).toEqual([1, 2, 3]);
  });
  it('영상에서 빼기: 장면 길이가 줄고 원본 사진(자산)은 프로젝트에 그대로 남는다 (다시 넣을 수 있다)', () => {
    const s = make(6); const r = ok(removeTimelapsePhoto(s, 2));
    expect(timelapseOf(r)!.photos).toEqual(['p1', 'p2', 'p4', 'p5', 'p6']);
    expect(r.assets.some((a) => a.id === 'p3')).toBe(true);
    expect(timelapseOf(r)!.seq.durationFrames).toBeLessThan(timelapseOf(s)!.seq.durationFrames);
    expect(timelapseOf(ok(setTimelapsePhotos(r, ids(6))))!.photos).toEqual(ids(6));
    expect(removeTimelapsePhoto(make(1), 0).ok).toBe(false);
  });
  it('Day 글자를 끄고 켜면 세 장면이 같이 바뀐다', () => {
    const s = make(5); const off = ok(setTimelapseDays(s, false));
    expect(sortedScenes(off.scenes).every((x) => x.mediaSequence?.label === undefined)).toBe(true);
    expect(evaluate(off, 3)!.overlays.some((o) => o.clipId.endsWith('-pill'))).toBe(false);
    expect(sortedScenes(ok(setTimelapseDays(off, true)).scenes).every((x) => x.mediaSequence?.label === 'day')).toBe(true);
  });
  it('다른 템플릿으로 바꿔도 날짜는 자산에 남아 되돌아오면 Day 글자가 다시 쓸 수 있다', () => {
    const s = make(5);
    const cine = applyTemplate(s, 'cinematic-reveal', 'keep-content', {}).snapshot;
    expect(cine.assets.filter((a) => a.date)).toHaveLength(5);
    const back = applyTemplate(cine, 'build-timelapse', 'keep-content', {}).snapshot;
    expect(timelapseOf(back)!.days).toBe(true);
    expect(validateSnapshot(back).ok).toBe(true);
  });
});

describe('Before & After', () => {
  const ba = (n = 6) => make(n, { slug: 'before-after' });
  it('기본: Before = 첫 사진, After = 마지막 사진, 장면 셋(Before · After · Title)과 디졸브', () => {
    const s = ba(); const p = beforeAfterOf(s)!;
    expect([p.beforeId, p.afterId]).toEqual(['p1', 'p6']);
    expect(sortedScenes(s.scenes).map((x) => x.name)).toEqual(['Before', 'After', 'Title']);
    expect(p.after.transition.type).toBe('cross-dissolve');
    expect(validateSnapshot(s).ok).toBe(true);
    expect(evaluate(s, 3)!.overlays.find((o) => o.clipId.endsWith('-pill'))?.text).toBe('Before');
    expect(evaluate(s, p.after.startFrame + 3)!.overlays.find((o) => o.clipId.endsWith('-pill'))?.text).toBe('After');
  });
  it('바꾸기 · 사진 고르기 · 글자 끄기', () => {
    const s = ba(); const swapped = ok(swapBeforeAfter(s)); const p = beforeAfterOf(swapped)!;
    expect([p.beforeId, p.afterId]).toEqual(['p6', 'p1']); expect(p.title!.assetRefs).toEqual(['p1']); // Title은 After를 따른다
    const picked = beforeAfterOf(ok(setBeforeAfterPhoto(s, 'after', 'p3')))!;
    expect(picked.afterId).toBe('p3'); expect(picked.title!.assetRefs).toEqual(['p3']);
    expect(setBeforeAfterPhoto(s, 'after', 'nope').ok).toBe(false);
    const off = ok(setBeforeAfterLabels(s, false));
    expect(evaluate(off, 3)!.overlays.some((o) => o.clipId.endsWith('-pill'))).toBe(false);
    expect(beforeAfterOf(ok(setBeforeAfterLabels(off, true)))!.labels).toBe(true);
  });
  it('사진이 한 장이면 After 칸이 비고 (장면은 만들되) 내보내기는 두 장이 될 때까지 막는 근거가 된다', () => {
    const s = ba(1); const p = beforeAfterOf(s)!;
    expect(p.beforeId).toBe('p1'); expect(p.afterId).toBeNull();
  });
});

describe('템플릿 목록', () => {
  it('사진 템플릿 둘이 photoFirst로 있고 슬러그 목록과 맞다', async () => {
    const { MEDIA_TEMPLATES, CURRENT_TEMPLATE_SLUGS } = await import('../src/lib/media-scene');
    const photo = MEDIA_TEMPLATES.filter((t) => t.photoFirst).map((t) => t.slug);
    expect(photo).toEqual([...PHOTO_TEMPLATE_SLUGS]);
    for (const s of PHOTO_TEMPLATE_SLUGS) expect(CURRENT_TEMPLATE_SLUGS).toContain(s);
  });
});
