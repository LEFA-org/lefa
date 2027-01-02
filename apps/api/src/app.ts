// Lefa API 앱 (Hono) — 웹(React Router)이 화면 데이터를 읽고(/api/load) 액션을 부르는(/api/rpc) 곳 + 파일 · Litor API.
// 어디서 돌지는 모른다: Node 진입점은 server.ts, Workers 진입점은 worker.ts. 플랫폼마다 다른 것은 lib/db · outbox · links · background · client-ip 같은 경계 파일 안에 있다
import './lib/env';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createHash } from 'node:crypto';
import { commerceOn } from './lib/commerce/flag';
import { cbtApplyOn } from './lib/cbt-config';
import { creatorSpaceOn, story3dOn } from './lib/creator-space';
import { mediaLabOn, mediaV2On } from './lib/media-v2';
import { photoModeOn } from './lib/photo-mode';
import { LIMITS, rateLimited, SLOW_DOWN } from './lib/limits';
import { idempotent } from './lib/idempotency';
import { gate } from './lib/gate';
import { ABUSE_LIMITS } from './lib/abuse-limits-config';
import { authed } from './routes/litor/auth';
import { redact } from './lib/env';
import { LOADERS } from './loaders-map';
import { decode, encode, RPC_HEADER, type Envelope } from './wire';
import { needsRevalidate, NotFound, onRequestEnd, Redirect, runInRequest } from './request';
import { releaseUploads, resolveUpload } from './lib/big-upload';
import { UPLOAD_REF } from './lib/big-upload-config';
import { getViewer } from './lib/auth';
import * as files from './routes/files';
import * as importArchive from './routes/import-archive';
import { googleRoutes } from './routes/google';
import * as litorAccount from './routes/litor/account';
import * as litorFeedback from './routes/litor/feedback';
import * as litorImpact from './routes/litor/impact';
import * as litorMedia from './routes/litor/media';
import * as litorProjects from './routes/litor/projects';
import * as litorRevisions from './routes/litor/revisions';
import * as litorWanted from './routes/litor/wanted';
import * as missing from './routes/missing';
import * as revisionFiles from './routes/revision-files';
import * as events from './routes/events';
import * as og from './routes/og';
import * as out from './routes/out';
import * as invite from './routes/invite';
import * as analyticsExport from './routes/analytics-export';
import * as search from './routes/search';
import * as seo from './routes/seo';
import * as sourceFile from './routes/source-file';
import * as instructionsPdf from './routes/instructions';
import * as wantedExport from './routes/wanted-export';
import * as dataExport from './routes/data-export';
import * as uploads from './routes/uploads';
import * as opsBricklink from './routes/ops-bricklink';
import * as mediaOutput from './routes/media-output';
import * as feedbackFile from './routes/feedback-file';
import * as publicFiles from './routes/public-files';

// 웹이 부를 수 있는 액션 묶음 (각 파일의 내보낸 async 함수 — Next의 서버 액션과 같은 범위)
const ACTIONS: Record<string, () => Promise<Record<string, unknown>>> = {
  annotations: () => import('./actions/annotations'),
  guide: () => import('./actions/guide'),
  imports: () => import('./actions/imports'),
  media: () => import('./actions/media'),
  'media-film': () => (mediaV2On() ? import('./actions/media-film') : Promise.resolve({})), // 영상 프리셋으로 새 작업 (꺼져 있으면 없다)
  'media-projects': () => (mediaV2On() ? import('./actions/media-projects') : Promise.resolve({})), // Media Lab v2가 꺼져 있으면 액션도 없다
  'media-project-save': () => (mediaV2On() ? import('./actions/media-project-save') : Promise.resolve({})), // Media Lab v2 편집기 저장 (꺼져 있으면 없다)
  'media-export': () => (mediaV2On() ? import('./actions/media-export') : Promise.resolve({})), // Media Lab v2 내보내기 (꺼져 있으면 없다)
  'media-project-status': () => (mediaV2On() ? import('./actions/media-project-status') : Promise.resolve({})), // Media Lab v2 프로젝트 보관 (꺼져 있으면 없다)
  'media-brands': () => (mediaV2On() ? import('./actions/media-brands') : Promise.resolve({})), // Media Lab v2 브랜드 프리셋 (꺼져 있으면 없다)
  'media-beats': () => (mediaV2On() ? import('./actions/media-beats') : Promise.resolve({})), // Media Lab v2 음원 비트 (ML-109, 꺼져 있으면 없다)
  'media-model-versions': () => (mediaV2On() ? import('./actions/media-model-versions') : Promise.resolve({})), // Media Lab v2 모델 버전 바꾸기 (꺼져 있으면 없다)
  'media-viewpoints': () => (mediaV2On() ? import('./actions/media-viewpoints') : Promise.resolve({})), // Media Lab v3.1 관람 포인트 (꺼져 있으면 없다)
  stories: () => (creatorSpaceOn() ? import('./actions/stories') : Promise.resolve({})), // 스토리 쇼케이스 (CREATOR_SPACE_ENABLED, 꺼져 있으면 없다)
  'story-space': () => (story3dOn() ? import('./actions/story-space') : Promise.resolve({})), // 작품 스토리의 선택형 3D 장면 (STORY_3D_ENABLED, 꺼져 있으면 없다)
  'story-reuse': () => (story3dOn() && mediaV2On() && mediaLabOn() ? import('./actions/story-reuse') : Promise.resolve({})), // 저장한 3D 장면으로 영상 · 카드 · 사진 만들기 (D06)
  'story-edit': () => (creatorSpaceOn() ? import('./actions/story-edit') : Promise.resolve({})), // 전시 구성에서 시리즈 연결 (CREATOR_SPACE_ENABLED)
  'work-draft': () => (creatorSpaceOn() ? import('./actions/work-draft') : Promise.resolve({})), // 작업실 자동 저장 · 게시 (CREATOR_SPACE_ENABLED)
  journal: () => (creatorSpaceOn() ? import('./actions/journal') : Promise.resolve({})), // 제작 일지 (CREATOR_SPACE_ENABLED)
  moderation: () => import('./actions/moderation'),
  portfolio: () => (creatorSpaceOn() ? import('./actions/portfolio') : Promise.resolve({})), // 전시관 (CREATOR_SPACE_ENABLED가 꺼져 있으면 액션도 없다)
  auth: () => import('./actions/auth'),
  series: () => (creatorSpaceOn() ? import('./actions/series') : Promise.resolve({})), // 창작자 공간이 꺼져 있으면 액션도 없다
  exhibitions: () => (creatorSpaceOn() ? import('./actions/exhibitions') : Promise.resolve({})),
  build: () => import('./actions/build'),
  collections: () => import('./actions/collections'),
  comments: () => import('./actions/comments'),
  'external-links': () => import('./actions/external-links'),
  invites: () => import('./actions/invites'), // S3: Analytics › Invites (초대 링크)
  // S2: Founding Creators · 혜택(Ops)
  founding: () => import('./actions/founding'),
  entitlements: () => import('./actions/entitlements'),
  'user-feedback': () => import('./actions/user-feedback'), // 피드백 보내기 · 답변 · 상태
  commerce: () => (commerceOn() ? import('./actions/commerce') : Promise.resolve({})), // 직접 판매가 꺼져 있으면 액션도 없다
  notifications: () => import('./actions/notifications'),
  parts: () => import('./actions/parts'),
  'part-colors': () => import('./actions/part-colors'),
  'part-checks': () => import('./actions/part-checks'),
  plans: () => import('./actions/plans'),
  'plan-edits': () => import('./actions/plan-edits'),
  'store-link': () => import('./actions/store-link'),
  settings: () => import('./actions/settings'),
  social: () => import('./actions/social'),
  studio: () => import('./actions/studio'),
  support: () => import('./actions/support'),
  'web-tours': () => (mediaV2On() ? import('./actions/web-tours') : Promise.resolve({})), // 작품의 웹 투어 게시 (꺼져 있으면 없다)
  'media-outputs': () => (mediaV2On() ? import('./actions/media-outputs') : Promise.resolve({})), // Media Lab 결과를 계정에 보관 (꺼져 있으면 없다)
  'photo-results': () => (photoModeOn() ? import('./actions/photo-results') : Promise.resolve({})), // Photo Mode 촬영 결과 보관 · 작품에 사용 (꺼져 있으면 없다)
  'ops-media': () => import('./actions/ops-media'), // Ops › Media (IA-22): staff만 — 작업 취소 · 끊김 · 변환 취소
  // CBT · OBT: 참여 권한 · 대기 신청 · 공개 승인
  cbt: () => import('./actions/cbt'),
  waitlist: () => import('./actions/waitlist'),
  'ops-waitlist': () => import('./actions/ops-waitlist'),
  // CBT 참여 신청: CBT_APPLY_ENABLED=1이 아니면 새 신청(apply)만 없다 (처리방침을 고치기 전에는 닫아 둔다). 이미 낸 신청의 상태 링크 · 철회는 꺼져 있어도 된다
  'cbt-apply': () => import('./actions/cbt-apply').then(({ apply, ...rest }) => (cbtApplyOn() ? { apply, ...rest } : rest)),
  'ops-cbt-apply': () => import('./actions/ops-cbt-apply'), // Ops › CBT 신청 승인 · 거절 (staff)
  publication: () => import('./actions/publication'),
  'publication-review': () => import('./actions/publication-review'),
};

const app = new Hono();
app.use('*', (c, next) => runInRequest(c, next));
// 서비스 단계 (CBT · OBT): 누가 무엇을 열 수 있는지 (lib/gate). 본문 크기 확인 · idempotent보다 앞이어야 한다
app.use('*', gate);

const reply = (c: Context, body: Envelope, status = 200) => c.body(encode(body), status as 200, { 'content-type': 'application/json', 'cache-control': 'no-store' });

// ── 크기 제한: 본문을 읽기 전에 자른다 (Content-Length, 없으면 읽으면서 센다). Import 압축(4GB)은 그 경로가 스트리밍으로 직접 센다
const MB = 1024 * 1024;
const tooBig = (max: number) => bodyLimit({ maxSize: max, onError: (c) => c.json({ error: `That request is larger than ${Math.round(max / MB)} MB.`, code: 'too_large' }, 413) });
const rpcLimit = tooBig(300 * MB); // 사진 여러 장 · 모델 64MB · 동영상 100MB
// 로그인하지 않은 요청은 작은 본문만 받는다. 큰 본문(또는 길이를 말하지 않은 것)은 읽기 전에 로그인부터 확인한다.
// auth 액션은 누구에게나 글 몇 칸뿐이라 세션을 보지 않는다 (여기서 읽은 로그인 상태가 요청 안에 남지 않게)
const anonLimit = bodyLimit({ maxSize: ABUSE_LIMITS.anonymousRpcBytes, onError: (c) => reply(c, { error: 'Log in first.' }, 413) });
/** 본문을 읽지 않고 알 수 있는 길이. 알 수 없으면 NaN */
const declaredBytes = (c: Context) => (c.req.raw.headers.has('transfer-encoding') ? NaN : Number(c.req.header('content-length') ?? NaN));
app.use('/api/rpc/*', async (c, next) => {
  if (declaredBytes(c) <= ABUSE_LIMITS.anonymousRpcBytes) return next();
  const member = !c.req.path.startsWith('/api/rpc/auth/') && !!(await getViewer());
  return (member ? rpcLimit : anonLimit)(c, next);
});
// 응답을 못 받아 다시 보낸 웹 액션에는 처음 결과를 (08-04, lib/idempotency)
app.use('/api/rpc/*', idempotent);
const LITOR_LIMITS: [RegExp, number][] = [[/\/revisions$/, 70 * MB], [/\/media$/, 250 * MB], [/\/instructions$/, 55 * MB], [/\/pin-impact$/, 16 * MB]];
const litorDefault = tooBig(MB); const litorBig = new Map(LITOR_LIMITS.map(([re, n]) => [re, tooBig(n)]));
app.use('/api/litor/v1/*', async (c, next) => {
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return next();
  // 쓰기 횟수: 토큰마다 (토큰 원문은 키에 남기지 않는다)
  const auth = c.req.header('authorization') ?? '';
  const [limit, win] = LIMITS.litorWritesPerToken;
  if (auth && await rateLimited(`litor:${createHash('sha256').update(auth).digest('hex').slice(0, 16)}`, limit, win)) return c.json({ error: SLOW_DOWN, code: 'rate_limited' }, 429);
  const big = LITOR_LIMITS.find(([re]) => re.test(c.req.path));
  if (!big) return litorDefault(c, next);
  // 큰 본문을 받는 경로: 보통 크기를 넘으면(또는 길이를 말하지 않으면) 본문을 읽기 전에 토큰부터 확인한다
  if (!(declaredBytes(c) <= MB)) { const who = await authed(c.req.raw); if (who instanceof Response) return who; }
  return litorBig.get(big[0])!(c, next);
});
// 다시 보낸 쓰기 요청에는 처음 결과를 (lib/idempotency)
app.use('/api/litor/v1/*', idempotent);

/** redirect() · notFound()을 응답 모양으로. 나머지 오류는 기록하고 500 */
async function settle(c: Context, run: () => Promise<unknown>) {
  try {
    const data = await run();
    return reply(c, { data, revalidate: needsRevalidate() || undefined });
  } catch (e) {
    if (e instanceof Redirect) return reply(c, { redirect: e.url, ...(e.permanent ? { status: 301 as const } : {}) });
    if (e instanceof NotFound) return reply(c, { notFound: true });
    console.error(redact(`[api] ${c.req.method} ${c.req.path} ${e instanceof Error ? e.stack ?? e.message : String(e)}`));
    return reply(c, { error: 'Something went wrong.' }, 500);
  }
}

// ── 화면 데이터: GET /api/load/:name?__p=<경로 변수 JSON>&__path=<주소 경로>&<주소 검색어>
app.get('/api/load/:name', async (c) => {
  const name = c.req.param('name');
  const loader = /^[a-z0-9-]+$/.test(name) && Object.hasOwn(LOADERS, name) ? LOADERS[name] : undefined; // 정적 목록 (loaders-map.ts — 번들러가 알 수 있게)
  if (!loader) return reply(c, { notFound: true }, 404);
  if (/^(tools|studio)-media/.test(name) && !mediaLabOn()) return reply(c, { notFound: true }, 404); // MEDIA_LAB=0: Media 화면은 모두 없는 주소
  const q = new URL(c.req.url).searchParams;
  let params: Record<string, string>;
  try {
    const raw: unknown = JSON.parse(q.get('__p') ?? '{}');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.values(raw).some((v) => typeof v !== 'string' && v !== undefined)) return reply(c, { error: 'Bad request.' }, 400);
    params = raw as Record<string, string>;
  } catch { return reply(c, { error: 'Bad request.' }, 400); }
  const url = new URL(q.get('__path') ?? '/', 'http://lefa.local');
  q.delete('__p'); q.delete('__path');
  url.search = q.toString();
  const sp: Record<string, string | undefined> = Object.fromEntries(q);
  const mod = await loader();
  return settle(c, () => mod.load({ params, sp, url }));
});

const MAX_RPC_ARGS = 16;
// ── 액션: POST /api/rpc/:module/:fn  본문은 인자 배열 (superjson). 파일이 있으면 multipart
app.post('/api/rpc/:mod/:fn', async (c) => {
  if (c.req.header(RPC_HEADER) !== '1') return c.text('Forbidden', 403);
  const modName = c.req.param('mod'), fnName = c.req.param('fn');
  // 이름이 모양부터 맞지 않으면 모듈을 찾아보지도 않는다
  if (!/^[a-z0-9-]{1,40}$/.test(modName) || !/^[A-Za-z][A-Za-z0-9]{0,60}$/.test(fnName)) return reply(c, { notFound: true }, 404);
  if (modName.startsWith('media') && !mediaLabOn()) return reply(c, { notFound: true }, 404); // MEDIA_LAB=0: Media 액션도 없다 (ops-media는 그대로)
  const load = Object.hasOwn(ACTIONS, modName) ? ACTIONS[modName] : undefined;
  const mod = load ? await load() : null;
  const fn = mod?.[fnName];
  if (typeof fn !== 'function') return reply(c, { notFound: true }, 404);
  // 인자는 배열이고 개수가 정해진 한도 안이어야 한다 (아니면 실행하지 않고 400)
  const args = await readArgs(c.req.raw).catch(() => null);
  if (!Array.isArray(args) || args.length > MAX_RPC_ARGS) return reply(c, { error: 'Bad request.' }, 400);
  return settle(c, () => (fn as (...a: unknown[]) => Promise<unknown>)(...args));
});

/** multipart면 __args 안의 {__form: i} 자리에 i번째 FormData를 다시 끼운다 */
async function readArgs(req: Request): Promise<unknown[]> {
  if (!req.headers.get('content-type')?.startsWith('multipart/form-data')) return decode<unknown[]>(await req.text());
  const body = await req.formData();
  const forms = new Map<number, FormData>();
  for (const [k, v] of body) {
    const m = /^__(\d+):(.*)$/.exec(k);
    if (!m) continue;
    const i = Number(m[1]);
    if (!forms.has(i)) forms.set(i, new FormData());
    forms.get(i)!.append(m[2]!, v);
  }
  const args = decode<unknown[]>(String(body.get('__args') ?? '[]'));
  const out = args.map((a) => (a && typeof a === 'object' && '__form' in a ? forms.get((a as { __form: number }).__form) ?? new FormData() : a));
  return Promise.all(out.map((a) => (a instanceof FormData ? withUploads(a) : a)));
}

/**
 * 큰 파일은 브라우저가 먼저 조각으로 올리고(routes/uploads) 액션 요청에는 "lefa-upload:<id>" 참조만 담아 보낸다.
 * 여기서 그 참조를 로그인한 사람 자신의 끝난 업로드로 바꿔 끼운다 (액션은 그냥 File을 받는다). 내 것이 아니거나 없는 참조는 일반 문자열 그대로 둔다.
 * 쓴 업로드는 요청이 끝나면 지운다
 */
async function withUploads(form: FormData): Promise<FormData> {
  const refs = [...form].filter(([, v]) => typeof v === 'string' && UPLOAD_REF.test(v));
  if (!refs.length) return form;
  const viewer = await getViewer();
  if (!viewer) return form;
  const out = new FormData(); const used: string[] = [];
  for (const [k, v] of form) {
    const m = typeof v === 'string' ? UPLOAD_REF.exec(v) : null;
    const f = m ? await resolveUpload(viewer.id, m[1]!) : null;
    if (m && f) { out.append(k, f); used.push(m[1]!); } else out.append(k, v);
  }
  if (used.length) onRequestEnd(() => releaseUploads(viewer.id, used));
  return out;
}

// ── Next 라우트 핸들러 그대로 (req, { params })
type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response> | Response;
const route = (h: Handler, params: (c: Context) => object = (c) => c.req.param()) => (c: Context) => h(c.req.raw, { params: Promise.resolve(params(c)) as Promise<never> });
const splat = (c: Context, prefix: RegExp) => c.req.path.replace(prefix, '').split('/').map(decodeURIComponent);

app.get('/api/search', route(search.GET));
app.post('/api/events', bodyLimit({ maxSize: ABUSE_LIMITS.eventBodyBytes, onError: (c) => c.json({ error: 'That event is too large.', code: 'bad_event' }, 413) }), route(events.POST));
app.get('/api/projects/:id/missing', route(missing.GET));
app.get('/api/projects/:id/model-file', route(sourceFile.GET));
app.get('/api/projects/:id/instructions', route(instructionsPdf.GET));
app.get('/api/revisions/:id/*', route(revisionFiles.GET, (c) => ({ id: c.req.param('id'), path: splat(c, /^\/api\/revisions\/[^/]+\//) })));
app.get('/api/wanted/:id/export', route(wantedExport.GET));
app.get('/api/wanted/:id/plan.xml', route(wantedExport.PLAN));
app.get('/api/account/exports/:id', route(dataExport.GET));
app.get('/api/analytics/export', route(analyticsExport.GET)); // Studio › Analytics 보고서 CSV (S3 · ANL-08)
app.get('/api/ops/quotes/:id/bricklink.xml', route(opsBricklink.QUOTE));
app.get('/api/ops/po/:id/bricklink.xml', route(opsBricklink.PO));
app.get('/api/feedback/files/:id', route(feedbackFile.GET)); // 피드백 첨부 — 보낸 사람 · 운영자만
app.get('/api/media/outputs/:id/download', route(mediaOutput.GET)); // 계정에 보관한 Media Lab 결과 — 주인만 (ML-027 · API-10)
app.get('/api/litor/v1/projects', route(litorProjects.GET));
app.get('/api/litor/v1/projects/:id/feedback', route(litorFeedback.GET));
app.get('/api/litor/v1/projects/:id/revisions', route(litorRevisions.GET));
app.post('/api/litor/v1/projects/:id/revisions', route(litorRevisions.POST));
// Litor v1: 계정 · 브라우저 로그인 · 프로젝트 · 원본 내려받기
app.get('/api/litor/v1/me', route(litorAccount.GET));
app.delete('/api/litor/v1/token', route(litorAccount.DELETE));
app.post('/api/litor/v1/connect/exchange', route(litorAccount.EXCHANGE));
app.post('/api/litor/v1/projects', route(litorProjects.POST));
app.get('/api/litor/v1/projects/:id', route(litorProjects.GET_ONE));
app.patch('/api/litor/v1/projects/:id', route(litorProjects.PATCH));
app.get('/api/litor/v1/projects/:id/revisions/:number/source', route(litorRevisions.SOURCE));
// Litor: 피드백 쓰기 · 사진 · 설명서 · Wanted List
app.post('/api/litor/v1/projects/:id/feedback/:commentId/replies', route(litorFeedback.reply));
app.patch('/api/litor/v1/projects/:id/feedback/:commentId', route(litorFeedback.PATCH));
app.post('/api/litor/v1/projects/:id/media', route(litorMedia.POST));
app.put('/api/litor/v1/projects/:id/instructions', route(litorMedia.PUT));
app.post('/api/litor/v1/projects/:id/wanted', route(litorWanted.POST));
// Litor: 변환 다시 · 취소, Publish 전 핀 영향, 프로젝트 없는 Wanted List
app.post('/api/litor/v1/projects/:id/revisions/:number/retry', route(litorRevisions.RETRY));
app.post('/api/litor/v1/projects/:id/revisions/:number/cancel', route(litorRevisions.CANCEL));
app.post('/api/litor/v1/projects/:id/pin-impact', route(litorImpact.POST));
app.post('/api/litor/v1/wanted', route(litorWanted.STANDALONE));
// 큰 업로드 (조각): 20MB를 넘을 수 있는 파일을 웹이 조각으로 올린다 (lib/big-upload-config.ts)
app.post('/api/uploads', route(uploads.START));
app.put('/api/uploads/:id/parts/:n', route(uploads.PART));
app.post('/api/uploads/:id/complete', route(uploads.COMPLETE));
app.delete('/api/uploads/:id', route(uploads.ABORT));
app.post('/api/import/:id/archive', (c) => (c.req.header('x-lefa-rpc') === '1' ? route(importArchive.POST)(c) : c.text('Forbidden', 403)));
app.get('/files/*', route(files.GET, (c) => ({ key: splat(c, /^\/files\//) })));
// 승인 스냅샷의 파일 (CBT · OBT — routes/public-files.ts)
app.get('/api/public/files/:pubId/model/:name', route(publicFiles.MODEL));
app.get('/api/public/files/:pubId/:mediaId', route(publicFiles.MEDIA));
// 검색엔진 (S1): 웹이 이 두 주소를 그대로 넘긴다
app.get('/robots.txt', route(seo.ROBOTS));
app.get('/sitemap.xml', route(seo.SITEMAP));
// 작품의 판매 · 받기 링크로 나가는 문: 세고 302 (S1 · routes/out.ts). 웹 서버가 /out을 이리로 넘긴다
app.get('/out/:id', route(out.GET));
// 초대 링크: 세고 302 (S3 · FND-06 · routes/invite.ts). 웹 서버가 /i를 이리로 넘긴다
app.get('/i/:code', route(invite.GET));
// 공유 카드 1200×630 PNG (S1 · routes/og.ts). 웹 서버가 /og를 이리로 넘긴다
app.get('/og/default.png', route(og.DEFAULT));
app.get('/og/projects/:file', route(og.PROJECT));
app.get('/og/u/:file', route(og.PROFILE));

// ── Google 로그인 (routes/google.ts)
googleRoutes(app);

// 잡지 못한 오류: Litor API는 계약대로 { error, code } (없는 경로는 그대로 404 — Litor가 오래된 서버를 알아보는 방법이다)
app.onError((e, c) => {
  console.error(redact(`[api] ${c.req.method} ${c.req.path} ${e.stack ?? e.message}`));
  return c.req.path.startsWith('/api/litor/') ? c.json({ error: 'Something went wrong.', code: 'internal' }, 500) : c.text('Internal Server Error', 500);
});

export default app;
