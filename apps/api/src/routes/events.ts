import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { WAITLIST_ENTRIES, projects, type AnalyticsEventKind, type AnalyticsTargetKind } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { CLIENT_KINDS, eventContext, isUuid, publicTargetOwner, recordEvent } from '@api/lib/analytics-events';
import { dayKey } from '@api/lib/analytics-normalize';
import { flowOfProject, isMediaClientKind, ownMediaProject, parseMediaClientEvent, recordFlow } from '@api/lib/media-events';
import { LIMITS, rateLimited, requestIp } from '@api/lib/limits';
import { isPhotoClientKind, ownPhotoWork, parsePhotoClientEvent } from '@api/lib/photo-events';
import { photoModeOn } from '@api/lib/photo-mode';

// POST /api/events — 브라우저가 남기는 이벤트 (landing_view · waitlist_open · share_clicked · external_link_clicked · parts_exported · media_downloaded ·
// Media Lab의 media_opened · media_entry_clicked · preview_played · project_reopened — lib/media-events).
// 본문 JSON: { kind, target?: { kind: 'project' | 'post' | 'profile' | 'media_project', id }, detail?, referrer?, utm_source?, utm_medium?, utm_campaign?, utm_content? }
// 받아도 안 받아도 답은 같다(204) — 봇이 어떤 것이 세어지는지 더듬어 볼 수 없게. 잘못된 본문(400) · 너무 잦음(429)만 다르다
const MAX_BODY = 2048;
const done = () => new Response(null, { status: 204 });
const bad = (error: string, status = 400) => Response.json({ error, code: 'bad_event' }, { status });

type Body = { kind?: unknown; target?: { kind?: unknown; id?: unknown } | null; detail?: unknown; elapsed?: unknown; referrer?: unknown; utm_source?: unknown; utm_medium?: unknown; utm_campaign?: unknown; utm_content?: unknown };
const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : undefined);

export async function POST(req: Request) {
  // 다른 사이트의 폼이 몰래 보낼 수 없게 JSON만 (cross-site 단순 요청은 text/plain · form 뿐)
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return bad('Send JSON.', 415);
  const text = await req.text();
  if (text.length > MAX_BODY) return bad('That event is too large.', 413);
  let body: Body;
  try { body = JSON.parse(text) as Body; } catch { return bad('That isn’t valid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('That isn’t a valid event.');
  const kind = body.kind as AnalyticsEventKind;
  if (typeof kind !== 'string' || !CLIENT_KINDS.has(kind)) return bad('That event kind isn’t accepted here.');
  const t = body.target;
  const photo = isPhotoClientKind(kind) ? (photoModeOn() ? parsePhotoClientEvent(body) : { error: 'That event kind isn’t accepted here.' }) : null;
  if (photo && 'error' in photo) return bad(photo.error);
  const media = isMediaClientKind(kind) ? parseMediaClientEvent(body) : null;
  if (media && 'error' in media) return bad(media.error);
  if (!media && t != null && (typeof t !== 'object' || !['project', 'post', 'profile'].includes(String(t.kind)) || !isUuid(t.id))) return bad('That target isn’t valid.');

  // 같은 곳에서 너무 자주 보내면 거절 — IP 원문은 키에 남기지 않고, 그날의 소금으로 만든 해시만 (1일 뒤 정리되는 횟수 기록)
  const [limit, win] = LIMITS.eventsPerIp;
  const who = createHash('sha256').update(`${dayKey()}:${await requestIp()}`).digest('hex').slice(0, 16);
  if (await rateLimited(`events:${who}`, limit, win)) return bad('Too many events.', 429);

  const viewer = await getViewer();
  const ctx = await eventContext(req.headers);
  const common = { kind, viewerId: viewer?.id ?? null, referrer: str(body.referrer, 2048), utmSource: str(body.utm_source, 200), utmMedium: str(body.utm_medium, 200), utmCampaign: str(body.utm_campaign, 200), utmContent: str(body.utm_content, 200), detail: str(body.detail, 200) };
  const target = t ? { kind: t.kind as AnalyticsTargetKind, id: t.id as string } : null;

  if (kind === 'landing_view') { await recordEvent(common, ctx); return done(); }
  // 대기 신청 창을 열었다: 어디서 열었는지만
  if (kind === 'waitlist_open') { await recordEvent({ ...common, detail: WAITLIST_ENTRIES.find((e) => e === body.detail) ?? 'direct' }, ctx); return done(); }
  if (photo) {
    // Photo Mode: 로그인한 창작자 본인의 일만, 작품은 본인 것일 때만 — 아니면 받은 척 204
    if (!viewer || !(await ownPhotoWork(viewer.id, photo.projectId))) return done();
    await recordEvent({ kind, ownerId: viewer.id, viewerId: viewer.id, target: { kind: 'project', id: photo.projectId }, detail: photo.detail }, ctx);
    return done();
  }
  if (media) {
    // Media Lab: 로그인한 창작자 본인의 일만. 프로젝트는 본인 것일 때만 (다시 열기는 만든 날이 오늘보다 앞일 때만) — 아니면 받은 척 204
    if (!viewer) return done();
    // 제작 흐름(0074)은 익명으로 남긴다 (lib/media-events recordFlow)
    if (media.kind === 'assets_selected') { await recordFlow(viewer.id, media.kind, { material: media.material }); return done(); }
    if (media.kind === 'preview_ready' || media.kind === 'export_finished' || media.kind === 'export_failed') {
      const flow = await flowOfProject(viewer.id, media.projectId);
      // 브라우저가 말하는 내보내기는 카드뉴스 ZIP뿐 — 다른 형식은 서버가 작업이 끝난 자리에서 남긴다
      if (flow && (media.kind === 'preview_ready' || flow.format === 'card-news')) await recordFlow(viewer.id, media.kind, { ...flow, elapsedMs: media.elapsedMs, code: media.kind === 'export_failed' ? 'zip' : null });
      return done();
    }
    const project = 'projectId' in media ? media.projectId : null;
    if (project && !(await ownMediaProject(viewer.id, project, media.kind === 'project_reopened'))) return done();
    await recordEvent({ kind, ownerId: viewer.id, viewerId: viewer.id, target: project ? { kind: 'media_project', id: project } : null, detail: 'detail' in media ? media.detail : null }, ctx);
    return done();
  }
  if (kind === 'media_downloaded') {
    // Media Lab은 로그인한 창작자의 일 — 주인은 본인, 대상은 본인 프로젝트일 때만 붙인다
    if (!viewer) return done();
    const mine = target?.kind === 'project' ? (await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, target.id), eq(projects.ownerId, viewer.id))))[0] : undefined;
    await recordEvent({ ...common, ownerId: viewer.id, target: mine ? target : null }, ctx);
    return done();
  }
  // 공유 · 외부 링크 · 부품 내보내기: 공개된 대상에 대해서만, 주인은 서버가 찾는다
  if (!target) return bad('This event needs a target.');
  const ownerId = await publicTargetOwner(target.kind, target.id);
  if (ownerId) await recordEvent({ ...common, target, ownerId }, ctx);
  return done();
}
