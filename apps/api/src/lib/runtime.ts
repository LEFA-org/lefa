// 어디서 도는지: Node(로컬 · 테스트 · 지금 운영) 또는 Cloudflare Workers(workerd).
// 라우트 · 액션 코드는 이걸 묻지 않는다 — 플랫폼 차이는 db · outbox · links · background · client-ip 같은 경계 파일 안에서만 쓴다.
export type Runtime = 'node' | 'workers';

let forced: Runtime | null = null;
const detected = (): Runtime => ((globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent === 'Cloudflare-Workers' ? 'workers' : 'node');

export const runtime = (): Runtime => forced ?? detected();
export const isWorkers = (): boolean => runtime() === 'workers';
/** 테스트에서만: Workers처럼 굴게 한다 (null이면 되돌림) */
export function forceRuntime(r: Runtime | null): void { forced = r; }
