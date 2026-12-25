// 요청 사이에 나누면 안 되는 상태 (Promise · 큐 · 진행 중 표시).
// Workers에서는 한 요청이 만든 I/O(Promise 사슬 · 타이머 · 소켓)를 다른 요청이 기다릴 수 없다 ("Cannot perform I/O on behalf of a different request").
// 그래서 Workers에서는 요청마다 따로 만들고, Node는 지금처럼 프로세스에 하나다. 값(Map<키, 결과>)만 담는 캐시는 이게 필요 없다.
import { perRequestState } from '../request';
import { isWorkers } from './runtime';

/** `const state = sharedState('이름', () => ({ ... }))` → `state()`로 쓴다. 요청 밖(워커 · 테스트 · 스크립트)에서는 프로세스 하나 */
export function sharedState<T>(key: string, init: () => T): () => T {
  let process_: T | undefined; let made = false;
  return () => {
    if (isWorkers()) { const s = perRequestState<T>(key, init); if (s) return s.value; }
    if (!made) { process_ = init(); made = true; }
    return process_ as T;
  };
}

/**
 * 같은 키로 동시에 도는 일은 하나만 돌리고 나머지는 그 결과를 기다린다 (끝나면 지운다).
 * 결과 값을 오래 두는 캐시는 모듈 Map<키, 값>에 두고 (값은 요청 사이에 나눠도 된다), 이 함수는 "지금 도는 일"만 담는다 — 그것은 Workers에서 요청 안에서만 나눈다.
 */
export function singleFlight<T>(name: string): (key: string, run: () => Promise<T>) => Promise<T> {
  const flights = sharedState(`flight:${name}`, () => new Map<string, Promise<T>>());
  return (key, run) => {
    const m = flights(); const running = m.get(key);
    if (running) return running;
    const p = run().finally(() => { if (m.get(key) === p) m.delete(key); });
    m.set(key, p);
    return p;
  };
}
