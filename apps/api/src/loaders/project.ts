import { eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { hiddenNotice } from '@api/lib/moderation';
import { recordPageView } from '@api/lib/analytics-events';
import { recordView } from '@api/lib/stats';
import type { Status } from '@api/lib/parts/compare';
import { pinsFor } from '@api/lib/pins';
import { threads } from '@api/lib/queries/comments';
import type { ColourIssue } from '@api/lib/parts/colour-choice';
import { colourPanel } from '@api/lib/queries/part-colors';
import { publicChecks } from '@api/lib/queries/part-checks';
import { buildThis, inventoryPieces } from '@api/lib/queries/parts';
import { partImageMap } from '@api/lib/parts/part-images';
import { buildReady, type BuildReady } from '@api/lib/parts/ready';
import { savingsTeaser } from '@api/lib/parts/savings-teaser';
import { sellerPlansTeaser } from '@api/lib/parts/seller-plans-teaser';
import type { SellerPlansSummary } from '@api/lib/parts/seller-plans-view.logic';
import type { SavingsTeaser } from '@api/lib/parts/savings-teaser.logic';
import { postsForProject } from '@api/lib/queries/posts';
import { bom, modelSize, postPinCounts, projectById, projectDiscussion, projectPinCount } from '@api/lib/queries/project';
import { revisionAccess } from '@api/lib/queries/revisions';
import { sourcesFor } from '@api/lib/queries/imports';
import { publicLinks } from '@api/lib/external-links';
import { guideBase, guideTab } from '@api/lib/guide/page';
import { buildFor } from '@api/lib/queries/build';
import { buildLogPhotoCount } from '@api/lib/media-buildlog';
import { mediaV2On } from '@api/lib/media-v2';
import { publicTour } from '@api/lib/web-tours';
import { creatorSpaceOn, story3dOn } from '@api/lib/creator-space';
import { publicStory, seriesNav, seriesOfWork, storyRelated } from '@api/lib/story';
import { approvedOnly, isBlocked, liveWork, ownerFileUrl, snapshotView, workPublication, type LiveWork } from '@api/lib/publication';
import { selectionFor } from '@api/lib/publication-pick';
import { workDraftSnapshot, workOptions } from '@api/lib/publication-write';
import { CBT_CONFIG } from '@api/lib/cbt-config';
import { findScene } from '@api/lib/story-config';
import { findSpacePoint } from '@api/lib/story-space';
import { SPACE_BLOCK_ID } from '@api/lib/story-space-config';
import { hasStory } from '@api/lib/story-start';
import { workPreview } from '@api/lib/work-preview';
import { notFound, redirect, runInBackground } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Figma P02 순서: Overview · Gallery · Build Log · 3D Model · Parts · Instructions
/** 조립 설명서(단계)가 의미 있는 최소 단계 수 — STEP이 없는 모델은 "1단계에 부품 전부"라 Instructions를 보이지 않는다 */
export const MIN_STEPS = 2;
export const TABS = [['overview', 'Overview'], ['gallery', 'Gallery'], ['log', 'Build Log'], ['3d', '3D Model'], ['parts', 'Parts'], ['instructions', 'Instructions'], ['builds', 'Built by others']] as const;
export type Tab = (typeof TABS)[number][0];

export type ApprovedProject = { publication: Awaited<ReturnType<typeof workPublication>>; ownerPreview?: boolean };

/** B05의 방문자 미리보기 (?preview=public&show=author,media,story,3d): 주인에게만, 지금 그 항목으로 요청하면 얼릴 모습. 남에게는 null */
async function approvalPreview(userId: string, projectId: unknown, show: string): Promise<ApprovedProject | null> {
  const o = await workOptions(userId, projectId);
  if (!o) return null;
  const on = new Set(show.split(','));
  const draft = await workDraftSnapshot(userId, o, selectionFor(
    { author: on.has('author'), media: on.has('media'), story: on.has('story') && o.blocks.length > 0, viewer: on.has('3d') && !!o.revision },
    { photos: o.photos, videos: o.videos, coverId: o.project.cover_id, photosMax: CBT_CONFIG.publicPhotosMax }), true);
  if (!('ok' in draft)) return null;
  const view = await snapshotView(userId, draft.snapshot, { id: o.project.id, authorHref: null, url: ownerFileUrl, viewerBase: o.revision ? `/api/revisions/${o.revision.id}` : null });
  return { publication: { ...view, listed: false }, ownerPreview: true };
}

/** 승인본만 보이는 화면 (CBT · OBT). 차단한 사이에는 없는 것과 같고, 참여자 · staff의 방문은 세지 않는다 */
async function approved(w: LiveWork, viewerId: string | null, sp: LoadArgs['sp']): Promise<never> {
  if (await isBlocked(viewerId, w.ownerId)) notFound();
  runInBackground(recordPageView('public_work_view', { kind: 'project', id: w.projectId }, w.ownerId, viewerId, sp));
  // 화면 컴포넌트가 읽는 load의 타입은 보통 응답 하나로 둔다. 승인본({ publication })은 route가 먼저 가른다
  return { publication: await workPublication(w) } as ApprovedProject as never;
}

export async function load({ params, sp }: LoadArgs) {
  const viewer = await getViewer();
  let viewerId = viewer?.id ?? null;
  if (sp.preview === 'public' && viewer) {
    const mine = await approvalPreview(viewer.id, params.id, sp.show ?? '');
    if (mine) return mine as never;
  }
  const only = await approvedOnly(viewer, () => liveWork(params.id), `/projects/${encodeURIComponent(params.id!)}`, sp);
  if (only) return approved(only, viewerId, sp);
  const found = await projectById(viewerId, params.id!);
  if (!found) {
    // 공개 보류 (§2.2): 주인이 아닌 사람에게는 승인한 범위만
    const w = await liveWork(params.id);
    return w?.held ? approved(w, viewerId, sp) : notFound();
  }
  // 방문자 미리보기 (S04): 주인만. 남의 ?preview=1은 없는 것과 같다. 미리보기는 로그인하지 않은 방문자처럼 그리고 통계를 남기지 않는다
  const preview = sp.preview === '1' && found.isOwner && creatorSpaceOn() ? await workPreview(viewerId!, found) : null;
  const p = preview?.p ?? found;
  if (preview) viewerId = null;
  else runInBackground(recordView('project', p.id, p.owner.id, viewerId)); // 통계 (04-10) — 기다리지 않는다 (Workers: 응답 뒤 waitUntil)
  const live = !preview && p.status === 'published'; // Analytics (S3): 공개한 작품을 연 방문자 (초안을 본 사람은 주인뿐이라 세지 않는다)
  if (live) runInBackground(recordPageView('work_view', { kind: 'project', id: p.id }, p.owner.id, viewerId, sp));
  const sel = sp.v ? p.revisions.find((r) => String(r.number) === sp.v && r.status === 'ready') ?? p.current : p.current;
  const seen = sel ? await revisionAccess(preview ? viewer!.id : viewerId, sel.id) : null;
  // 미리보기에서는 파일은 주인 권한으로 읽되, 보이는 것은 방문자 권한대로
  const access = preview && seen ? { ...seen, canView: p.permissions.viewModel === 'everyone', canParts: p.permissions.viewParts === 'everyone', canComment3d: false } : seen;
  if (live && sel && sp.tab === 'parts') runInBackground(recordPageView('parts_viewed', { kind: 'project', id: p.id }, p.owner.id, viewerId, sp)); // 부품 목록을 연 방문자 (하루 한 번) — Parts 탭은 볼 버전이 있으면 있다
  const has3d = !!(sel && sel.status === 'ready' && sel.capabilities?.view3d && access?.canView);
  const [parts, posts, guide, pinCount, size, sources] = await Promise.all([
    sel && access?.canParts ? bom(sel.id) : null,
    postsForProject(viewerId, p.id),
    guideBase(preview ? viewer!.id : viewerId, preview ? { ...p, isOwner: true } : p, sel), // 설명서 버전 · 신고 · 완성 기록 (10-06~08). 미리보기는 게시하면 나갈 PDF
    has3d ? projectPinCount(p.id) : 0,
    has3d && access?.packageKey ? modelSize(access.packageKey) : null,
    sourcesFor(p.id),
  ]);
  if (preview) guide.pdf.canDownload = p.permissions.allowDownloads;
  const instructions = guide.pdf.match && { ...guide.pdf.match, canDownload: guide.pdf.canDownload }; // 보고 있는 버전의 PDF만 (다른 버전의 PDF는 guide.pdf.pdfs에서 눌러서)
  // 있는 것만 탭으로 (사진만 있는 프로젝트도 그대로 — 3D · 부품 · 설명서를 요구하지 않는다)
  const tabs = TABS.filter(([t]) => (t === '3d' ? has3d : t === 'instructions' ? ((parts?.steps.length ?? 0) >= MIN_STEPS && p.kind === 'buildable') || guide.pdf.pdfs.length > 0 : t === 'builds' ? guide.showBuilds : t === 'parts' ? !!sel
    : t === 'gallery' ? p.media.length > 0 : t === 'log' ? posts.length > 0 : true));
  const tab: Tab = (tabs.find(([t]) => t === sp.tab)?.[0] ?? 'overview') as Tab;
  const counts = { gallery: p.media.length, log: posts.length, parts: parts?.lines.length ?? 0, builds: guide.builds.count };
  const specs = { pieces: parts?.total ?? sel?.partCount ?? null, kinds: parts?.lines.length ?? null, size, steps: (parts?.steps.length ?? 0) >= MIN_STEPS ? parts!.steps.length : null };

  // 조립 진행 (10-02): 단계 없이 열면 이 버전에서 저장한 단계로 — 다른 버전의 진행은 이어 쓰지 않는다
  const build = tab === 'instructions' ? await buildFor(viewerId, p.id, sel?.id ?? null) : null;
  const saved = build?.progress.find((x) => x.revisionId === sel?.id);
  if (build && !sp.step && saved && saved.step > 1) redirect(`/projects/${p.id}?tab=instructions${sp.v ? `&v=${encodeURIComponent(sp.v)}` : ''}&step=${saved.step}`);

  // 탭마다 따로 읽는 것
  const showLog = tab === 'log' || tab === 'overview';
  const pins = showLog ? await postPinCounts(posts.map((x) => x.id)) : {};
  const log = showLog ? posts.map((x) => ({ ...x, pins: pins[x.id] ?? 0 })) : null;
  // Build Log 탭 머리줄의 "Make a progress video" (실물 창작자 P1 · D16 E): 주인 · Media Lab v2가 켜져 있을 때 · 진행 글 사진이 한 장 이상일 때만 — 센 값 하나만 읽는다
  const progressVideo = tab === 'log' && p.isOwner && !!viewerId && mediaV2On() ? (await buildLogPhotoCount(viewerId, p.id)) > 0 : false;
  const discussion = tab === 'overview' ? await projectDiscussion(viewerId, p.id) : null;
  // 게시한 스토리 (W01 · W02) — 있을 때만 키가 생긴다. 장면 주소(?scene=&point=)의 장면이 지워졌으면 전체 보기
  const published = tab !== 'overview' || !creatorSpaceOn() ? null : preview ? preview.story : await publicStory(p.id, viewerId);
  const at = published ? findScene(published.blocks, sp.scene, sp.point) : null;
  // 숨긴 투어 블록만 남은 게시본은 본문이 없다 — 예전 화면 그대로, 투어만 빼고. 3D 장면만 있는 게시본은 블록이 없어도 내린다
  const hasStoryBody = !!(published?.blocks.length || published?.space);
  const talk = hasStoryBody ? await threads(viewerId, 'project', p.id, 'all') : [];
  const space = published?.space;
  const story = published && hasStoryBody ? {
    ...published,
    related: await storyRelated(viewerId, p.id, p.owner.id, sp.series),
    year: new Date(p.publishedAt ?? p.updatedAt).getUTCFullYear(),
    // 장면에 남긴 감상: 지금 있는 장면의 것만 (지운 장면의 감상은 다른 장면에 붙이지 않는다)
    sceneComments: talk.filter((c) => findScene(published.blocks, c.scene?.blockId, c.scene?.pointId)),
    scene: at ? { blockId: at.block.id, pointId: at.point.id } : null,
    // 3D 장면의 주소(?scene=@point&point=)와 감상 — 지금 나가는 장면의 것만. 사진 장면의 칸과 섞지 않는다
    ...(space ? {
      spaceScene: sp.scene === SPACE_BLOCK_ID && findSpacePoint(space, sp.point) ? { pointId: sp.point! } : null,
      spaceComments: talk.filter((c) => c.scene?.blockId === SPACE_BLOCK_ID && findSpacePoint(space, c.scene.pointId)),
    } : {}),
    // 작가가 적은 "설계와 실물의 차이" — 구매 정보 구역의 안내 (C01)
    designDiffNote: preview ? preview.designDiffNote : (await db.select({ note: projects.designDiffNote }).from(projects).where(eq(projects.id, p.id)))[0]!.note,
  } : null;
  // 시리즈에서 들어온 작품 (?series=): 스토리가 없는 화면에도 그 시리즈의 이전 · 다음 작품
  const nav = tab === 'overview' && !story && sp.series && creatorSpaceOn() ? await seriesNav(viewerId, p.id, p.owner.id, sp.series) : null;
  // 이 작품이 담긴 시리즈 (R09): 시리즈에서 들어온 것이 아니면 목록으로. 스토리 화면은 아래 '이어 보기'에 이미 있다. 공개한 작품만
  const seriesList = tab === 'overview' && !story && !nav && creatorSpaceOn() && p.status === 'published' && p.visibility !== 'private' ? await seriesOfWork(viewerId, p.id, p.owner.id) : [];
  // 3D가 없는 (사진만 있는) 프로젝트는 3D 탭이 없으니 Overview에서 바로 댓글을 쓴다. 스토리는 3D가 있어도 본문 아래에 감상
  const comments = tab === 'overview' && (!has3d || story) ? await threads(viewerId, 'project', p.id) : null;
  let partsTab: { result: Awaited<ReturnType<typeof buildThis>>; pieces: number; status?: Record<string, { status: Status; have: number; missing: number; colour: ColourIssue | null }>; ready: BuildReady | null; savings: SavingsTeaser | null; sellerPlans?: SellerPlansSummary | null } | null = null;
  if (tab === 'parts' && parts && sel) {
    const [result, pieces] = viewerId ? await Promise.all([buildThis(viewerId, sel.id), inventoryPieces(viewerId)]) : [null, 0];
    const status = result && pieces > 0 ? Object.fromEntries([...result.rows].map(([k, r]) => [k, { status: r.status, have: r.have, missing: r.missing, colour: r.colour }])) : undefined;
    // Build Ready 요약 (캐시된 시세만)과 내 구매 계획의 절약 제안 요약(계획이 없으면 null)은 서로 기다리지 않는다
    const [ready, savings, sellerPlans] = viewerId && result
      ? await Promise.all([buildReady(viewerId, result, { pdf: !!instructions, steps: parts.steps.length >= MIN_STEPS ? parts.steps.length : 0 }), savingsTeaser(viewerId, p.id, sel.id), sellerPlansTeaser(viewerId, p.id, sel.id)])
      : [null, null, null];
    partsTab = { result, pieces, status, ready, savings, ...(sellerPlans ? { sellerPlans } : {}) }; // 판매자 인지 계획 요약은 플래그가 켜져 있고 결과가 있을 때만 키가 생긴다 (꺼짐 = 예전 응답 그대로)
  }
  // 색을 정해야 하는 줄과 내가 고른 색 (09-06) — 로그인했을 때만
  const colour = tab === 'parts' && parts && sel ? await colourPanel(viewerId, sel.id, parts.lines) : null;
  // 창작자가 확인하지 않은 부품 (PT07): 방문자에게는 결과(Unconfirmed · 못 찾음 · 창작자가 확인함)와 어림값만
  const checks = tab === 'parts' && parts ? await publicChecks(p.id, parts.lines) : null;
  const partPics = tab === 'parts' && parts ? await partImageMap(parts.lines) : null; // 줄마다 부품 그림 · 출처 (제공처는 PART_IMAGE_PROVIDER)
  const partImages = partPics?.images ?? null; const partImageCredit = partPics?.credit ?? null;
  let threeD: { comments: Awaited<ReturnType<typeof threads>>; pins: ReturnType<typeof pinsFor> } | null = null;
  if (tab === '3d' && sel) {
    const comments = await threads(viewerId, 'project', p.id);
    threeD = { comments, pins: pinsFor(comments, sel.id) };
  }
  // 게시한 웹 투어 (V01) — 게시한 것이 있을 때만 키가 생긴다
  const tour = tab === 'overview' && !published?.tourHidden ? await publicTour(p.id) : null;
  // Overview 오른쪽 Parts 카드: 많이 쓰인 부품 3개
  const topParts = parts ? parts.lines.slice(0, 3).map((l) => ({ name: l.name, color: l.color.name, count: l.count })) : [];
  // "설계 참고용" 배지 — 켜져 있고 표시한 작품에만 키가 생긴다
  const designReference = preview ? preview.designReference : creatorSpaceOn() && !!(await db.select({ on: projects.designReference }).from(projects).where(eq(projects.id, p.id)))[0]?.on;
  return {
    p, sel, access, has3d, parts: tab === 'parts' || tab === 'instructions' ? parts : null, tabs, tab, viewerId, counts, specs, instructions, guide: { ...guide, ...(await guideTab(viewerId, p, tab)) }, pinCount, topParts, sources,
    build, log, progressVideo, discussion, comments, partsTab, colour, checks, partImages, partImageCredit, threeD, step: Number(sp.step) || 1, stepParam: sp.step ?? null, pin: sp.pin, pose: sp.pose, shot: sp.shot,
    hidden: await hiddenNotice('project', p.id, viewerId),
    externalLinks: await publicLinks(p.id), // 판매 · 받기 링크 (S1) — 누르면 /out/:id
    ...(tour ? { tour, tourPoint: sp.point && !sp.scene ? sp.point : undefined } : {}),
    ...(story ? { story } : {}),
    ...(preview ? { preview: true } : {}),
    // 작품 전용 랜딩(/projects/:id/show)으로 가는 단추 — 플래그가 켜져 있고 보여줄 3D나 장면이 있을 때만 키가 생긴다
    // 3D를 못 보는 작품(캡처만 공개)도 탭과 무관하게 단추가 있다 — 개요가 아니면 장면이 있는지만 따로 본다
    ...(!preview && story3dOn() && (has3d || story?.space || (tab !== 'overview' && creatorSpaceOn() && (await publicStory(p.id, viewerId))?.space)) ? { show: true } : {}),
    ...(designReference ? { designReference: true } : {}),
    ...(nav ? { seriesNav: nav } : {}),
    ...(seriesList.length ? { seriesList } : {}),
    // 주인에게만: 스토리가 아직 없으면 '스토리 쓰기' 카드 (방문자 응답에는 칸이 없다)
    ...(p.isOwner && !story && !preview && creatorSpaceOn() && !(await hasStory(p.id)) ? { storyStart: true } : {}),
  };
}
