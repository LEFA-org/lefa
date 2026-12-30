// R11: 순위를 지키되 같은 사람의 것이 maxRun개를 넘겨 이어지지 않게 — 뒤에 있는 다른 사람 것을 당겨 온다.
// 다른 사람 것이 더 없으면 그대로 잇는다 (빼지 않는다). 같은 입력의 앞부분은 늘 같아서 '더 보기'가 앞쪽을 흔들지 않는다
export function spreadByOwner<T>(items: T[], ownerOf: (x: T) => string, maxRun: number): T[] {
  const left = [...items]; const out: T[] = [];
  let last: string | null = null; let run = 0;
  while (left.length) {
    const i = run < maxRun ? 0 : Math.max(0, left.findIndex((x) => ownerOf(x) !== last));
    const [x] = left.splice(i, 1) as [T];
    const owner = ownerOf(x);
    run = owner === last ? run + 1 : 1; last = owner; out.push(x);
  }
  return out;
}
