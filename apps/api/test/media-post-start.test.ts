// Media Lab 결과로 글쓰기의 순수 규칙 (lib/media-post-start): 새 글 화면 주소 · 종류 거르기 · 거절 문구, 그리고 번역 — 서버 문구 · 패널의 문구가 모두 ko · ja에 있고 서로 같은 문장이다.
// 웹에는 테스트 러너가 없어서 카탈로그와 컴포넌트 글을 여기서 읽는다
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { mediaPostStart as jaMine } from '../../web/src/i18n/ja/media-post-start';
import { mediaPostStart as koMine } from '../../web/src/i18n/ko/media-post-start';
import { POST_KINDS, isPostKind, newPostHref, postRefusalText, type PostRefusal } from '../src/lib/media-post-start';

const UUID_A = '11111111-1111-4111-8111-111111111111'; const UUID_B = '22222222-2222-4222-8222-222222222222';
const CODES: PostRefusal[] = ['NOT_FOUND', 'EXPIRED', 'TOO_LARGE', 'SAMPLE', 'UNKNOWN_SOURCE'];

describe('Media Lab → post: new post address and kinds', () => {
  it('the new post address carries kind · media · and the work only when there is one', () => {
    expect(newPostHref('progress', UUID_A, UUID_B)).toBe(`/studio/posts/new?kind=progress&media=${UUID_A}&project=${UUID_B}`);
    expect(newPostHref('showcase', UUID_A, null)).toBe(`/studio/posts/new?kind=showcase&media=${UUID_A}`);
    expect(newPostHref('general', UUID_A, null)).not.toContain('project');
  });
  it('the kinds are the ones the post editor offers, and anything else is not a kind', () => {
    expect([...POST_KINDS]).toEqual(['progress', 'showcase', 'general']);
    for (const k of POST_KINDS) expect(isPostKind(k)).toBe(true);
    for (const bad of ['', 'Progress', 'poster', 'draft', null, undefined, 1, {}, ['progress']]) expect(isPostKind(bad), String(bad)).toBe(false);
  });
  it('a refusal reads differently for a video only where the limit differs', () => {
    expect(postRefusalText('TOO_LARGE', true)).toBe('This video is larger than 100 MB.');
    expect(postRefusalText('TOO_LARGE', false)).toBe('This image is larger than 20 MB.');
    for (const c of CODES.filter((x) => x !== 'TOO_LARGE')) expect(postRefusalText(c, true)).toBe(postRefusalText(c, false));
    expect(new Set(CODES.map((c) => postRefusalText(c))).size).toBe(CODES.length); // 이유마다 문장이 다르다
  });
});

describe('Media Lab → post: words', () => {
  const component = readFileSync(resolve(__dirname, '../../web/src/components/media/export/PostStart.tsx'), 'utf8');
  const literals = [...component.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]!.replace(/\\'/g, "'"))
    .concat([...component.matchAll(/^\s+(?:NOT_FOUND|EXPIRED|TOO_LARGE|SAMPLE|UNKNOWN_SOURCE): '([^']*)'/gm)].map((m) => m[1]!), [...component.matchAll(/'(Write a (?:progress|showcase|general) post)'/g)].map((m) => m[1]!), ['This video is larger than 100 MB.']);

  it('every sentence the panel and the server can show is in ko and ja', () => {
    const server = CODES.flatMap((c) => [postRefusalText(c, false), postRefusalText(c, true)]);
    for (const lang of ['ko', 'ja'] as const) for (const k of new Set([...literals, ...server])) expect(CATALOGS[lang][k], `${lang}: ${k}`).toBeTruthy();
  });
  it('the panel’s refusal sentences are the server’s (the panel keeps its own literal copy so the words stay searchable)', () => {
    for (const c of CODES) expect(component, c).toContain(postRefusalText(c, false));
    expect(component).toContain(postRefusalText('TOO_LARGE', true));
  });
  it('the Korean sentences of this slice read as 해요체 and carry no particle placeholder', () => {
    const sentences = Object.entries(koMine).filter(([k]) => k.endsWith('.'));
    expect(sentences.length).toBeGreaterThan(4);
    for (const [k, v] of sentences) { expect(v, k).toMatch(/요\.$/); expect(v, k).not.toMatch(/\(으\)|\(이\)|\(을\)|\(를\)/); }
  });
  it('this slice’s ko and ja files define the same keys, and no other catalog file defines them again', () => {
    expect(Object.keys(jaMine).sort()).toEqual(Object.keys(koMine).sort());
    for (const k of Object.keys(koMine)) expect(readFileSync(resolve(__dirname, '../../web/src/i18n/ko/media-physical-p1.ts'), 'utf8').includes(`'${k}'`), k).toBe(false);
  });
});
