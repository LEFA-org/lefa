import { notFound } from '@api/request';
import { eq } from 'drizzle-orm';
import { journalEntries } from '@lefa/db';
import { db } from '@api/lib/db';
import { storyState, storyStudio } from '@api/lib/story';
import { spaceEditor } from '@api/lib/story-space-server';
import type { StoryDoc } from '@api/lib/story-config';
import type { StoryFiles } from '@api/lib/story';
import type { SpaceTarget, SpacePublishReport } from '@api/lib/story-space-config';
import { publishState } from '@api/lib/work-publish';
import { ownRow, workDraft } from '@api/lib/work-draft';
import type { ProjectPermissions } from '@lefa/db';
import { creatorSpaceOn, story3dOn } from '@api/lib/creator-space';
import { requireViewer } from '@api/lib/auth';
import { projectById, showcaseOf } from '@api/lib/queries/project';
import { mediaChanges } from '@api/lib/published-media';
import { buildLogFor, projectEditExtras, projectPhotos, versionsFor } from '@api/lib/queries/studio';
import { partsEditor, versionState } from '@api/lib/queries/part-checks';
import { pricePlanOf } from '@api/lib/queries/part-checks';
import { parseBasis, PRICE_BASIS } from '@api/lib/parts/estimate-basis-config';
import { marketSource } from '@api/lib/parts/market';
import { sourcesFor } from '@api/lib/queries/imports';
import { ownerLinks } from '@api/lib/external-links';
import { projectRefusedSync } from '@api/lib/refused-syncs';
import { showWorkTour } from '@api/lib/hints';
import { RETURN_CONFIG } from '@api/lib/media-entry-config';
import { projectForJob, workJobsByPhoto, workMediaProjects } from '@api/lib/media-projects';
import { mediaV2On } from '@api/lib/media-v2';
import { BUILDLOG_CARD } from '@api/lib/studio-buildlog-config';
import type { LoadArgs } from '@api/wire';
import { approvalState } from '@api/lib/publication-state';

type Composition = { blocks: number; scenes: number; storyChanged: boolean; journal: number; journalPublic: number };
type Blocks = { blocks?: { data?: { points?: unknown[]; entries?: { journalId?: string }[] } }[] } | null;

/** 작품 구성 바로가기의 수 — 주인 확인 뒤에만 부른다 */
async function compositionOf(userId: string, projectId: string): Promise<Composition> {
  const [story, entries] = await Promise.all([storyState(userId, projectId), db.select({ id: journalEntries.id }).from(journalEntries).where(eq(journalEntries.projectId, projectId))]);
  const draft = (story.row?.draft as Blocks)?.blocks ?? [];
  const shown = new Set(((story.row?.published as Blocks)?.blocks ?? []).flatMap((b) => b.data?.entries ?? []).map((e) => e.journalId));
  return {
    blocks: draft.length, scenes: draft.reduce((n, b) => n + (b.data?.points?.length ?? 0), 0), storyChanged: story.state !== 'none',
    journal: entries.length, journalPublic: entries.filter((e) => shown.has(e.id)).length,
  };
}

export async function load({ params, sp }: LoadArgs) {
  const id = params.id!;
  const v = await requireViewer(`/studio/projects/${id}`);
  const p = await projectById(v.id, id);
  if (!p || !p.isOwner) notFound();
  // buildLog: 개요 탭 "제작 기록" 카드 (D23) — 소유자 확인(위의 notFound) 뒤에 읽고, 쿼리도 글쓴이 = 나로 한 번 더 좁힌다
  const [own, extras, versions, changes, links, buildLog] = await Promise.all([projectPhotos(p.id), projectEditExtras(p.id), versionsFor(v.id, p.id), mediaChanges(p.id), sourcesFor(p.id), buildLogFor(v.id, p.id, BUILDLOG_CARD.rows)]);
  const externalLinks = await ownerLinks(p.id); // 판매 · 받기 링크 (S1 · components/studio/ExternalLinks)
  // Parts 탭 (D3 · PT01 ~ PT06): 부품 확인 · 어림값 · 버전 상태. prices: 시세가 연결돼 있는지 (아니면 어림값 대신 그렇다고 말한다)
  // refusedSync: Litor가 오래된 base로 보내 거절된 마지막 Sync ("Someone was ahead", lib/refused-syncs) — 주인이 보낸 것만
  const [parts, partsVersion, refusedSync] = await Promise.all([partsEditor(v.id, p.id, p.current?.id ?? null, sp[PRICE_BASIS.param] !== undefined ? parseBasis(sp[PRICE_BASIS.param]) : (await pricePlanOf(p.id)).basis), versionState(p.id, p.current?.id ?? null), projectRefusedSync(v.id, p.id)]);
  const prices = marketSource() !== null;
  const tour = await showWorkTour(v.id); // 처음 한 번 저절로 열리는 둘러보기
  // 창작자 공간: 전시 구성 단추 · 제작 일지 탭 · 제작 방식 · 주제 · 설계와 다른 점 칸 (꺼져 있으면 읽지도 않는다).
  // 작업실: 편집 화면은 초안을 덧씌운 값을 본다 (p · workMeta). work = 유효 값(자동 저장의 from) · 공개값과 다른 칸 · 마지막 저장
  let space: { storyOn?: boolean; workMeta?: { productionMethod: 'physical' | 'digital' | 'hybrid' | null; topics: string[]; designDiffNote: string; designReference: boolean }; work?: Awaited<ReturnType<typeof workDraft>>;
    publishInfo?: { changes: number; contentPublishedAt: string | null }; composition?: Composition;
    /** 3D 모델 탭의 저장한 장면 (STORY_3D_ENABLED) */
    scenes?: { draft: StoryDoc; version: number; files: StoryFiles; publishedAt: string | null; target: SpaceTarget | null; viewModel: SpacePublishReport['viewModel'] } } = {};
  let shown = p;
  if (creatorSpaceOn()) {
    const work = await workDraft((await ownRow(db, v.id, p.id))!);
    const x = work.values;
    const permissions = Object.fromEntries(Object.entries(x).filter(([k]) => k.startsWith('permissions.')).map(([k, val]) => [k.slice(12), val])) as ProjectPermissions;
    shown = { ...p, title: x.title as string, description: x.description as string, category: x.category as string, tags: x.tags as string[], kind: x.kind as typeof p.kind, permissions,
      showcase: showcaseOf(Object.fromEntries(Object.entries(x).filter(([k, val]) => k.startsWith('showcase.') && val !== null).map(([k, val]) => [k.slice(9), val]))) };
    space = { storyOn: true, work, workMeta: { productionMethod: x.productionMethod as 'physical' | 'digital' | 'hybrid' | null, topics: x.topics as string[], designDiffNote: x.designDiffNote as string, designReference: x.designReference === true } };
    // 게시 확인 단추의 "바뀐 내용 N개" · 방문자가 보는 게시본의 날짜 · 작품 구성 줄. 게시 상태는 Litor에서 온 작품(origin)이면 없다
    const [state, composition] = await Promise.all([publishState(v.id, p.id), compositionOf(v.id, p.id)]);
    space.publishInfo = { changes: state?.changes.length ?? 0, contentPublishedAt: state?.contentPublishedAt ?? p.publishedAt ?? null };
    space.composition = composition;
    if (story3dOn()) {
      const [studio, edit] = await Promise.all([storyStudio(v.id, p.id), spaceEditor(v.id, p.id, (await ownRow(db, v.id, p.id))!)]);
      if (studio) space.scenes = { draft: studio.draft, version: studio.version, files: studio.files, publishedAt: studio.publishedAt, ...edit };
    }
  }
  // 사진·3D 탭의 "이 작품의 편집 작업" (Studio IA v2 S7): Media Lab v2가 켜져 있을 때만 media_projects를 읽는다 (꺼져 있으면 빈 목록 — 작품 화면은 미디어에 기대지 않는다).
  // returned: Media Lab에서 돌아온 주소(?from=media&mp=)의 작업 — 내 것이고 이 작품에 이어진 것일 때만 (아니면 조용히 무시)
  const [mediaJobs, mediaJobByPhoto] = await Promise.all([workMediaProjects(v.id, p.id, RETURN_CONFIG.jobRows, { archived: false }), workJobsByPhoto(v.id, p.id)]);
  const mp = sp.mp?.toLowerCase();
  const returned = sp.from === 'media' && mediaV2On() && (await projectForJob(v.id, mp, p.id)) ? mp! : null;
  const approval = await approvalState(v.id, p.id); // 공개 승인 안내 (CBT이거나 공개 기록 · 보류가 있을 때만)
  return { approval, p: shown, own, links, created: !!sp.created, ...extras, changes, versions: versions?.versions ?? [], externalLinks, parts, partsVersion, refusedSync, prices, tour, mediaJobs, mediaJobByPhoto, returned, buildLog, ...space, viewer: { id: v.id, handle: v.handle, displayName: v.displayName, avatarKey: v.avatarKey } };
}
