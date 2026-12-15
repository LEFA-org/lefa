import type { T } from '@/lib/i18n';

/**
 * 수에 따라 완성된 문장 키를 고른다: `countText(t, n, '{n} file left', '{n} files left')`.
 * 영어는 "1 file" · "3 files"로 문장 안에서 단수 · 복수가 갈리고, 한국어 · 일본어는 두 키에 같은 값을 둔다.
 * `t.plural`처럼 "3 files"를 문장 조각으로 끼워 넣지 않아서, 변수 뒤에 조사가 붙는 언어에서도 문장을 통째로 쓸 수 있다.
 */
export const countText = (t: T, n: number, one: string, many: string, vars?: Record<string, string | number>) => t(n === 1 ? one : many, { ...vars, n });
