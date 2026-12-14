// 실물 창작자 P1c: 편집기가 쓰는 순수 도우미 — 프로젝트의 사진 목록(갤러리 잠금) · 사진 자산 더하기 · 갤러리 목록. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import {
  addPhotoAssets, buildProjectFromTemplate, projectPhotoIds, setTimelapsePhotos, templateAvailability, timelapseOf, validateSnapshot, type ProjectSnapshot,
} from '../src/lib/media-scene';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const dates = (list: string[]) => Object.fromEntries(list.map((id, i) => [id, new Date(Date.UTC(2026, 10, 3 + i)).toISOString().slice(0, 10)]));
const make = (n: number, dated = true) => buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: 30, hasModel: false, photos: ids(n), ...(dated ? { photoDates: dates(ids(n)) } : {}), title: 'House' }).snapshot;

describe('projectPhotoIds', () => {
  it('날짜가 있는 사진이 있으면 그것만, 없으면 모든 사진 (갤러리 잠금과 템플릿 만들기가 같은 규칙)', () => {
    const s = make(4);
    const mixed: ProjectSnapshot = { ...s, assets: [...s.assets, { id: 'work1', kind: 'image' }] };
    expect(projectPhotoIds(mixed)).toEqual(ids(4));
    expect(projectPhotoIds(make(4, false))).toEqual(ids(4));
  });
  it('로고처럼 얹는 그림으로만 쓰는 사진은 세지 않는다', () => {
    const s = make(3);
    const withLogo = buildProjectFromTemplate('build-timelapse', { aspect: '9:16', fps: 30, hasModel: false, photos: ids(3), photoDates: dates(ids(3)), logoAssetId: 'logo' }).snapshot;
    expect(projectPhotoIds(withLogo)).toEqual(ids(3));
    expect(projectPhotoIds(s)).toHaveLength(3);
  });
  it('영상에서 뺀 사진도 프로젝트에 있어서 갤러리가 센다 (다시 넣을 수 있다)', () => {
    const s = make(4); const t = timelapseOf(s)!;
    const r = setTimelapsePhotos(s, t.photos.slice(0, 2));
    expect(r.ok && projectPhotoIds(r.snapshot)).toEqual(ids(4));
    expect(templateAvailability('build-timelapse', { hasSteps: null, modelState: null, hasModel: false, photos: 2 }).ok).toBe(false);
  });
});

describe('addPhotoAssets', () => {
  it('Build Log에서 새로 더한 사진을 날짜와 함께 자산에 올리고, 이미 있으면 그대로, 영상에 넣을 수 있게 한다', () => {
    const s = make(3);
    const r = addPhotoAssets(s, [{ id: 'new1', date: '2026-12-01' }, { id: 'p1', date: '2026-01-01' }]);
    expect(r.ok).toBe(true);
    const next = (r as { snapshot: ProjectSnapshot }).snapshot;
    expect(next.assets.find((a) => a.id === 'new1')).toEqual({ id: 'new1', kind: 'image', date: '2026-12-01' });
    expect(next.assets.find((a) => a.id === 'p1')!.date).toBe('2026-11-03'); // 있던 것의 날짜는 바꾸지 않는다
    const added = setTimelapsePhotos(next, [...ids(3), 'new1']);
    expect(added.ok).toBe(true);
    expect(validateSnapshot((added as { snapshot: ProjectSnapshot }).snapshot).ok).toBe(true);
    expect(addPhotoAssets(s, []).ok && (addPhotoAssets(s, []) as { snapshot: ProjectSnapshot }).snapshot).toBe(s); // 바뀐 것이 없으면 같은 스냅샷
  });
});

describe('템플릿 바꾸기 (편집기 pick 경로: previewTemplateSwitchStyled)', () => {
  it('Build Timelapse ↔ 3D 템플릿 ↔ Before & After 어느 쪽으로 가도 검증을 통과하고 사진 · 날짜가 남는다', async () => {
    const { previewTemplateSwitchStyled } = await import('../src/lib/media-scene/style');
    let s = make(6);
    for (const slug of ['cinematic-reveal', 'before-after', 'build-timelapse', 'instructions-promo-light', 'build-timelapse'] as const) {
      const r = previewTemplateSwitchStyled(s, slug, { hasBuildSteps: false, model: null });
      expect(r.snapshot.templateSlug, slug).toBe(slug);
      expect(validateSnapshot(r.snapshot).ok, slug).toBe(true);
      expect(projectPhotoIds(r.snapshot)).toEqual(ids(6));
      s = r.snapshot;
    }
    expect(timelapseOf(s)!.days).toBe(true);
  });
});
