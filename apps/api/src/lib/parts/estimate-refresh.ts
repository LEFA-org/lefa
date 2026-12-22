// 시세 새로고침의 간격 (작품마다). 마지막으로 센 때는 rate_hits(키 estimate-refresh:<작품>)에 있다 — 새 표 · 열을 만들지 않는다.
// 액션(actions/part-checks)이 간격 안의 요청을 막고, 로더(Parts 탭)가 단추를 언제까지 잠글지 읽는다. 읽기는 세지 않는다.
import { cooldownEndsAt } from '../limits';
import { ESTIMATE_REFRESH } from './estimate-lookup-config';

export const refreshKey = (projectId: string) => `estimate-refresh:${projectId}`;
export const refreshCooldownMs = () => ESTIMATE_REFRESH.refreshCooldownSeconds * 1000;
/** 화면 문구용: 간격을 분으로 (올림) */
export const refreshCooldownMin = () => Math.max(1, Math.ceil(ESTIMATE_REFRESH.refreshCooldownSeconds / 60));
/** 새로고침을 다시 할 수 있는 가장 이른 시각. 지금 해도 되면 null */
export const refreshEndsAt = (projectId: string) => cooldownEndsAt(refreshKey(projectId), refreshCooldownMs());
