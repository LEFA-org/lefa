import { createHash } from 'node:crypto';
import { getViewer } from '@api/lib/auth';
import { eventContext, recordEvent } from '@api/lib/analytics-events';
import { dayKey } from '@api/lib/analytics-normalize';
import { countClick, outTarget } from '@api/lib/external-links';
import { LIMITS, rateLimited, requestIp } from '@api/lib/limits';
import { checkLinkUrl } from '@api/lib/link-policy';
import { insider } from '@api/lib/publication';
import { gated } from '@api/lib/service-phase';

// GET /out/:id — 작품의 판매 · 받기 링크로 나가는 문 (S1 · EXT-03 · 05). 세고 나서 302로 넘긴다.
// 볼 수 없는 프로젝트 · 숨긴 링크 · 지금 규칙(link-policy)에 맞지 않는 주소는 404 — 무엇이 있는지 더듬어 볼 수 없게 모두 같은 404.
// 도착지에는 LEFA 주소를 알리지 않는다(no-referrer). 검색엔진은 따라가지 않는다(noindex · nofollow)
const ROBOTS = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' };
const missing = () => new Response('Not found', { status: 404, headers: { ...ROBOTS, 'content-type': 'text/plain; charset=utf-8' } });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const viewer = await getViewer();
  if (gated() && !(await insider(viewer))) return missing(); // CBT · 닫힘: 참여자만. 공개 화면의 외부 링크는 /out을 거치지 않는다
  const t = await outTarget(viewer?.id ?? null, id);
  const u = t && checkLinkUrl(t.url);
  if (!t || !u?.ok) return missing();
  // 세기: 같은 곳에서 너무 자주 누르면 넘기기만 하고 세지 않는다 (키는 IP 원문이 아니라 그날의 소금으로 만든 해시)
  const [limit, win] = LIMITS.eventsPerIp;
  const who = createHash('sha256').update(`${dayKey()}:${await requestIp()}`).digest('hex').slice(0, 16);
  if (!(await rateLimited(`out:${who}`, limit, win))) {
    const counted = await recordEvent({ kind: 'external_link_clicked', target: { kind: 'project', id: t.projectId }, ownerId: t.ownerId, viewerId: viewer?.id ?? null, referrer: req.headers.get('referer'), detail: u.url, linkId: id }, await eventContext(req.headers));
    if (counted) await countClick(id).catch(() => undefined); // 세지 못해도 넘긴다
  }
  return new Response(null, { status: 302, headers: { ...ROBOTS, location: u.url, 'referrer-policy': 'no-referrer' } });
}
