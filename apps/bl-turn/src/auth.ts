// 접근 제어 — 공개 주소(workers.dev 또는 사용자 도메인)로 열리므로(컨테이너 워커도 HTTP로 부른다) 비밀값 머리가 없으면 아무것도 답하지 않는다.
// 머리 이름: x-bl-turn-key (lefa는 BL_TURN_SECRET이 있을 때만 보낸다. lefa가 늘 보내는 Authorization: OAuth …는 이 Worker가 무시한다)
export const KEY_HEADER = 'x-bl-turn-key';

/** 시간이 값에 따라 달라지지 않게 비교 (길이는 드러나도 값은 안 드러난다) */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

/** 'ok' = 통과, 'denied' = 401, 'unconfigured' = 비밀값이 서버에 없다(전부 막는다 — 열어 두지 않는다) */
export function checkKey(headerValue: string | null, secret: string | undefined): 'ok' | 'denied' | 'unconfigured' {
  if (!secret) return 'unconfigured';
  if (!headerValue) return 'denied';
  return safeEqual(headerValue, secret) ? 'ok' : 'denied';
}
