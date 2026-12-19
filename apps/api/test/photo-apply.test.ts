// 작품에 사용 · 촬영한 사진의 순수 규칙 (S-E · photo-apply.ts): 적용 계획 · 카드 잘림 · 선택 순서 · 사용 줄 · 설정 복원. 순수, DB 없음
import { describe, expect, it } from 'vitest';
import {
  buildSnapshot, cardCrop, ratioLabel, defaultSettings, galleryAfter, isUsed, keepSelected, moveSelected, planApply, setEnvironment, settingsFromSnapshot, toggleSelect, useLine, versionNote,
  type ApplyItem, type ApplyWork, type ShotCamera,
} from '../src/lib/photo';

const it1: ApplyItem = { resultId: 'r1', mediaId: 'm1' }, it2: ApplyItem = { resultId: 'r2', mediaId: 'm2' }, it3: ApplyItem = { resultId: 'r3', mediaId: 'm3' };
const work = (over: Partial<ApplyWork> = {}): ApplyWork => ({ coverId: 'c', galleryIds: ['c', 'a', 'b'], max: 100, ...over });

describe('적용 계획 (planApply)', () => {
  it('대표가 없으면 대표로 사용 = 첫 대표: 갤러리에 한 번 붙이고 대표로', () => {
    const p = planApply('cover', [it1], work({ coverId: null, galleryIds: [] }));
    expect(p).toMatchObject({ kind: 'first_cover', fresh: ['r1'], positions: [1], newCover: 'r1', autoCover: false, canApply: true });
  });
  it('대표가 있으면 교체: 맨 뒤에 붙고 기존 대표는 제자리', () => {
    const p = planApply('cover', [it1], work());
    expect(p).toMatchObject({ kind: 'replace_cover', fresh: ['r1'], positions: [4], newCover: 'r1', canApply: true });
    expect(galleryAfter(work(), p).map((e) => (e.kind === 'now' ? e.mediaId : `+${e.resultId}`))).toEqual(['c', 'a', 'b', '+r1']);
  });
  it('이미 갤러리에 있는 사진을 대표로: 자리는 그대로 (promote), 이미 대표면 바꿀 게 없다', () => {
    expect(planApply('cover', [{ resultId: 'r1', mediaId: 'a' }], work())).toMatchObject({ kind: 'promote', fresh: [], skipped: ['r1'], newCover: 'r1', canApply: true });
    expect(planApply('cover', [{ resultId: 'r1', mediaId: 'c' }], work())).toMatchObject({ kind: 'same_cover', newCover: null, canApply: false });
  });
  it('갤러리에 N장 추가: 선택 순서대로 맨 뒤에, 이미 있는 것은 건너뛴다 (중복 제외 수)', () => {
    const p = planApply('gallery', [it1, { resultId: 'r9', mediaId: 'a' }, it2], work());
    expect(p).toMatchObject({ kind: 'add', fresh: ['r1', 'r2'], skipped: ['r9'], positions: [4, 5], newCover: null, autoCover: false, canApply: true });
  });
  it('모두 이미 갤러리에 있으면 exists (적용 단추 없음)', () => {
    expect(planApply('gallery', [{ resultId: 'r1', mediaId: 'a' }], work())).toMatchObject({ kind: 'exists', fresh: [], canApply: false });
  });
  it('대표가 없는 작품에 갤러리에 추가하면 첫 사진이 대표가 된다 — 적용 전에 알린다 (autoCover)', () => {
    const p = planApply('gallery', [it1, it2], work({ coverId: null, galleryIds: [] }));
    expect(p).toMatchObject({ kind: 'add', autoCover: true, newCover: 'r1', positions: [1, 2] });
  });
  it('갤러리가 가득 차면 못 쓴다 (full) — 건너뛰는 것은 자리를 쓰지 않는다', () => {
    const w = work({ max: 4 });
    expect(planApply('gallery', [it1, it2], w)).toMatchObject({ kind: 'add', full: { room: 1, max: 4 }, canApply: false });
    expect(planApply('gallery', [it1, { resultId: 'r9', mediaId: 'a' }], w)).toMatchObject({ full: null, canApply: true });
    expect(planApply('cover', [it1], work({ max: 3 }))).toMatchObject({ kind: 'replace_cover', full: { room: 0, max: 3 }, canApply: false });
  });
  it('사진 파일이 사라진 결과는 쓸 수 없다', () => {
    expect(planApply('gallery', [it1, { resultId: 'r2', mediaId: null }], work())).toMatchObject({ kind: 'missing', canApply: false });
    expect(planApply('gallery', [], work())).toMatchObject({ kind: 'missing', canApply: false });
  });
  it('세 장 추가 예: 위치 4 · 5 · 6', () => {
    expect(planApply('gallery', [it1, it2, it3], work()).positions).toEqual([4, 5, 6]);
  });
});

describe('카드에서 잘리는 정도 (384:220 cover)', () => {
  it('16:9는 거의 안 잘린다', () => { const c = cardCrop(16 / 9); expect(c.big).toBe(false); expect(c.lostPct).toBeLessThanOrEqual(2); });
  it('카드와 같은 비율이면 없다', () => { expect(cardCrop(384 / 220)).toEqual({ axis: 'none', lostPct: 0, big: false }); });
  it('9:16 · 4:5 · 1:1은 위 · 아래가 크게 잘린다', () => {
    for (const r of [9 / 16, 4 / 5, 1]) { const c = cardCrop(r); expect(c).toMatchObject({ axis: 'top-bottom', big: true }); }
    expect(cardCrop(9 / 16).lostPct).toBe(68);
  });
  it('아주 넓은 사진은 양옆이 잘린다', () => { expect(cardCrop(3)).toMatchObject({ axis: 'sides', big: true }); });
  it('이상한 비율은 안 잘리는 것으로', () => { expect(cardCrop(0).axis).toBe('none'); expect(cardCrop(NaN).big).toBe(false); });
});

describe('여러 장 선택 순서', () => {
  it('누른 순서대로 번호가 붙고, 다시 누르면 빠진다', () => {
    let o: string[] = []; o = toggleSelect(o, 'a', 12); o = toggleSelect(o, 'b', 12); o = toggleSelect(o, 'c', 12);
    expect(o).toEqual(['a', 'b', 'c']); expect(toggleSelect(o, 'b', 12)).toEqual(['a', 'c']);
  });
  it('최대 수를 넘으면 더하지 않는다', () => { expect(toggleSelect(['a', 'b'], 'c', 2)).toEqual(['a', 'b']); expect(toggleSelect(['a', 'b'], 'b', 2)).toEqual(['a']); });
  it('위 · 아래로 옮긴다 (끝에서는 그대로)', () => {
    expect(moveSelected(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveSelected(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveSelected(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveSelected(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'b', 'c']);
  });
  it('지워진 결과를 선택에서 버린다', () => { expect(keepSelected(['a', 'b', 'c'], new Set(['a', 'c']))).toEqual(['a', 'c']); });
});

describe('사용 위치 · 모델 버전', () => {
  const none = { cover: false, gallery: false, publishedCover: false, publishedGallery: false, edited: false, imageProject: false };
  it('아무 데서도 안 쓰면 isUsed false', () => { expect(isUsed(none)).toBe(false); for (const k of Object.keys(none)) expect(isUsed({ ...none, [k]: true })).toBe(true); });
  it('사용 줄: 대표 · 갤러리 자리 / 공개본에만', () => {
    expect(useLine({ ...none, cover: true, gallery: true }, 'c', ['c', 'a'])).toEqual({ cover: true, galleryPos: 1, onlyPublished: false, edited: false, imageProject: false });
    expect(useLine({ ...none, gallery: true }, 'a', ['c', 'a'])).toMatchObject({ cover: false, galleryPos: 2 });
    expect(useLine({ ...none, publishedGallery: true }, 'a', ['c'])).toMatchObject({ galleryPos: null, onlyPublished: true });
  });
  it('모델 버전: 현재 · 이전 · 모름', () => {
    expect(versionNote({ number: 3, current: true }, 3)).toEqual({ kind: 'current', n: 3 });
    expect(versionNote({ number: 2, current: false }, 3)).toEqual({ kind: 'old', n: 2, current: 3 });
    expect(versionNote(null, 3)).toEqual({ kind: 'unknown' });
  });
});

describe('촬영 설정으로 열기', () => {
  const cam: ShotCamera = { position: [1, 2, 3], target: [0, 0, 0], rollDeg: 0, projection: { kind: 'perspective', fovDeg: 40 } };
  it('저장한 스냅샷의 설정을 그대로 되살린다', () => {
    const s = { ...setEnvironment(defaultSettings(), 'dark_studio'), material: 'clean' as const, lens: 'tele' as const, aspect: '16:9' as const, quality: 'light' as const };
    const snap = buildSnapshot({ settings: s, revisionId: null, frontYawDeg: null, bounds: null, camera: cam, hostRatio: 1.5, focusPartId: null });
    expect(settingsFromSnapshot(snap)).toEqual({ ...s, guides: false });
  });
  it('직교 카메라 스냅샷은 렌즈를 표준으로', () => {
    const snap = buildSnapshot({ settings: defaultSettings(), revisionId: null, frontYawDeg: null, bounds: null, camera: { ...cam, projection: { kind: 'orthographic', height: 100 } }, hostRatio: 1, focusPartId: null });
    expect(settingsFromSnapshot(snap).lens).toBe('standard');
  });
});

describe('비율 칩', () => {
  it('고정 비율은 그 이름 그대로', () => { expect(ratioLabel('16:9', 2048, 1152)).toBe('16:9'); });
  it('현재 화면은 가장 가까운 고정 비율, 아니면 숫자', () => {
    expect(ratioLabel('current', 2048, 1153)).toBe('16:9'); expect(ratioLabel('current', 2048, 2048)).toBe('1:1'); expect(ratioLabel('current', 2048, 1365)).toBe('1.5:1'); expect(ratioLabel('current', 0, 0)).toBe('—');
  });
});
