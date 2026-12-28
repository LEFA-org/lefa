// 메일을 보내게 하는 요청의 횟수 제한: 보낸 곳(IP)마다, 받는 주소마다
import { createHash } from 'node:crypto';
import { rateLimited, requestIp } from './limits';

type Window = readonly [number, number];

/** 둘 중 하나라도 넘었으면 true. IP에서 먼저 막힌 요청은 주소 몫을 세지 않는다. 키에는 주소 원문을 남기지 않는다 */
export async function mailLimited(kind: 'reset' | 'verify', email: string, perIp: Window, perEmail: Window): Promise<boolean> {
  if (await rateLimited(`${kind}-ip:${await requestIp()}`, ...perIp)) return true;
  return rateLimited(`${kind}-mail:${createHash('sha256').update(email.toLowerCase()).digest('hex')}`, ...perEmail);
}
