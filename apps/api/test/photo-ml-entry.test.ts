// Photo Mode → Media Lab (D30) 웹의 순수 규칙: 출발지 해석 · 화면비 제한 · 초안 열쇠 · 주소 (apps/web/src/lib/photo-ml.ts)
import { describe, expect, it } from 'vitest';
import { PHOTO_ML_ASPECTS, PHOTO_ML_DEFAULT_ASPECT, draftOwner, editorUrl, howUrl, isMlAspect, mlAspectOf, parseEntry, sampleOfTags, shootUrl } from '../../web/src/lib/photo-ml';
import { IMAGE_ASPECT } from '../src/lib/media-project-config';

const sp = (s: string) => new URLSearchParams(s);
const ID = '0b9f2c1e-3a4d-4e5f-8a6b-7c8d9e0f1a2b';

describe('출발지', () => {
  it('?origin=media는 두 플래그가 켜졌을 때만 Media Lab 출발이다 (꺼지면 옛 화면)', () => {
    expect(parseEntry(sp('tab=showcase&mode=photo&origin=media'), true)).toEqual({ origin: 'medialab', editProject: null });
    expect(parseEntry(sp('origin=media'), false)).toEqual({ origin: 'work', editProject: null });
    expect(parseEntry(sp('mode=photo'), true)).toEqual({ origin: 'work', editProject: null });
    expect(parseEntry(sp('origin=other'), true).origin).toBe('work');
  });
  it('&edit=는 프로젝트 id 모양일 때만 받는다 (소문자로)', () => {
    expect(parseEntry(sp(`origin=media&edit=${ID.toUpperCase()}`), true).editProject).toBe(ID);
    expect(parseEntry(sp('origin=media&edit=../../x'), true).editProject).toBeNull();
    expect(parseEntry(sp(`edit=${ID}`), true)).toEqual({ origin: 'work', editProject: null });
  });
});

describe('화면비', () => {
  it('이미지 모드의 네 가지와 기본 4:5는 이미지 설정과 같다', () => {
    expect([...PHOTO_ML_ASPECTS].sort()).toEqual(['1:1', '16:9', '4:5', '9:16'].sort());
    expect(PHOTO_ML_DEFAULT_ASPECT).toBe(IMAGE_ASPECT);
  });
  it('네 가지 밖(현재 화면)은 4:5로, 안은 그대로', () => {
    expect(mlAspectOf('current')).toBe('4:5'); expect(mlAspectOf('9:16')).toBe('9:16'); expect(mlAspectOf('16:9')).toBe('16:9');
    expect(isMlAspect('current')).toBe(false); expect(isMlAspect('1:1')).toBe(true);
  });
});

describe('초안 열쇠 · 주소', () => {
  it('Media Lab 출발은 작품 편집의 초안을 덮지 않는다', () => {
    expect(draftOwner('W1', 'work')).toBe('W1'); expect(draftOwner('W1', 'medialab')).not.toBe('W1');
  });
  it('주소', () => {
    expect(shootUrl('W1')).toBe('/studio/projects/W1?tab=showcase&mode=photo&origin=media');
    expect(shootUrl('W1', ID)).toBe(`/studio/projects/W1?tab=showcase&mode=photo&origin=media&edit=${ID}`);
    expect(howUrl('W1')).toBe('/studio/media/new?kind=image&source=work&work=W1&how=1');
    expect(editorUrl(ID)).toBe(`/studio/media/projects/${ID}/edit`);
  });
  it('샘플을 찍으려고 가져온 숨은 작품은 ←가 샘플의 "어떻게 만들까요?"로 돌아간다', async () => {
    const { SAMPLE_COPY_TAG } = await import('../src/lib/visibility'); // 서버의 표시와 같은 글자
    expect(sampleOfTags([`${SAMPLE_COPY_TAG}S1`])).toBe('S1'); expect(sampleOfTags(['moc', `${SAMPLE_COPY_TAG}S2`])).toBe('S2'); expect(sampleOfTags(['moc'])).toBeNull(); expect(sampleOfTags([])).toBeNull();
    expect(howUrl('W1', 'S1')).toBe('/studio/media/new?kind=image&source=sample&sample=S1&how=1'); expect(howUrl('W1', null)).toBe(howUrl('W1'));
  });
});
