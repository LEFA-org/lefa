// React · '@/' 경로를 쓰지 않는다: apps/api 테스트가 그대로 읽는다
type Tr = (s: string, vars?: Record<string, string>) => string;

/** 서버가 영어로 지어 저장한 구매 목록 이름을 보는 사람의 언어로. 직접 지은 이름은 그대로 */
export function wantedName(t: Tr, name: string): string {
  if (name === 'My wanted parts') return t('My wanted parts');
  const m = /^(.*) — missing parts \(v(\d+)\)$/.exec(name);
  return m ? t('{title} — missing parts (v{v})', { title: m[1]!, v: m[2]! }) : name;
}
