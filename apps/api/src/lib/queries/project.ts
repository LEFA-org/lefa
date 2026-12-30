import { sql } from 'drizzle-orm';
import type { ProjectPermissions, ShowcaseSettings } from '@lefa/db';
import { parsePackageFile, type PartsFile } from '@lefa/model-package';
import { db } from '../db';
import { readText } from '../storage';
import type { CreatorRef, MediaRef, ProjectVisibility, RevisionRef } from '../view';
import { isListedProject } from '../visibility';
import { liveCover, liveGallery } from '../published-media';
import { blockedBetween, buildableReady, commentLive, creatorJson, mediaJson, postPublic, postVisible, projectVisible, toCreator, toMedia } from './shared';

export type ProjectDetail = {
  id: string; title: string; description: string; category: string; tags: string[]; kind: 'showcase' | 'buildable'; status: string;
  /** 공개 범위 (S1) · 목록 · 검색엔진에 나오는지 (링크 공개 · 초안 · 비공개는 noindex) */
  visibility: ProjectVisibility; listed: boolean;
  publishedAt: string | null; updatedAt: string; owner: CreatorRef & { followers: number }; following: boolean; saved: boolean; saves: number;
  cover: MediaRef | null; media: MediaRef[]; permissions: ProjectPermissions;
  /** 3D 전시 설정 (S1 · SHW-07): 공개 뷰어가 처음에 천천히 도는지 (보는 사람은 늘 멈출 수 있다) */
  showcase: { autoRotate: boolean; speed: NonNullable<ShowcaseSettings['speed']>; background: NonNullable<ShowcaseSettings['background']>; edges: NonNullable<ShowcaseSettings['edges']> };
  revisions: (RevisionRef & { partCount: number | null; createdAt: string; failure: { step: string; message: string } | null })[];
  current: ProjectDetail['revisions'][number] | null; isOwner: boolean;
  /** 만든 사람이 권리를 확인했는지 (13-06) — 언제 · 어디서 */
  rights: { at: string; via: 'studio' | 'litor' } | null;
  /** 원본 모델 파일을 받을 수 있는지 (sourceFile = everyone, 변환된 지금 버전이 있을 때) */
  sourceDownload: boolean;
  /** 남에게 보이는 종류 (04-03 — Buildable 조건을 채워야 Buildable) */
  shownKind: 'showcase' | 'buildable';
  /** Buildable로 보이는 데 필요한 것: 부품 목록 있는 3D · 모델 안 조립 단계 · 공개된 설명서 PDF · 아직 공개 안 한 설명서 */
  buildable: { parts: boolean; steps: boolean; instructions: boolean; draftInstructions: boolean };
};

type Row = Record<string, unknown>;

/** 3D 전시 설정의 기본값: 돈다 · 보통 빠르기 · 밝은 배경 */
export const showcaseOf = (s: ShowcaseSettings | null) => ({ autoRotate: s?.autoRotate !== false, speed: s?.speed ?? 'medium', background: s?.background ?? 'studio_light', edges: s?.edges === 'off' || s?.edges === 'bold' ? s.edges : 'thin' }) as ProjectDetail['showcase'];

/** 화면에 싣는 권한: 3D 보기를 끄기 전 값(viewModelBefore)은 게시 확인만 쓴다 */
const publicPermissions = ({ viewModelBefore: _, ...p }: ProjectPermissions): ProjectPermissions => p;

export async function projectById(viewerId: string | null, id: string): Promise<ProjectDetail | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const rows = await db.execute(sql`
    select pr.*, ${creatorJson(sql`pr.owner_id`)} as owner, ${mediaJson(liveCover())} as cover,
      (select count(*)::int from follows f where f.followee_id = pr.owner_id) as followers,
      ${viewerId ? sql`exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = pr.owner_id)` : sql`false`} as following,
      ${viewerId ? sql`exists (select 1 from saves s where s.target_kind = 'project' and s.target_id = pr.id and s.user_id = ${viewerId})` : sql`false`} as saved,
      (select count(*)::int from saves s where s.target_kind = 'project' and s.target_id = pr.id) as saves,
      coalesce((select jsonb_agg(${mediaJson(sql`pmx.media_id`)} order by pmx.position) from (
        select g.media_id, g.position from ${liveGallery()} g
        union select pom.media_id, 100 + row_number() over (order by po.created_at desc) from posts po join post_media pom on pom.post_id = po.id
          where po.project_id = pr.id and ${postPublic()} and pom.media_id not in (select g2.media_id from ${liveGallery()} g2)
      ) pmx), '[]') as media,
      coalesce((select jsonb_agg(jsonb_build_object('id', rv.id, 'number', rv.number, 'label', rv.label, 'status', rv.status, 'capabilities', rv.capabilities,
        'isCurrent', rv.id = pr.current_revision_id, 'partCount', rv.part_count, 'createdAt', rv.created_at, 'failure', rv.failure, 'published', rv.published_at is not null, 'camera', rv.camera) order by rv.number desc) from revisions rv where rv.project_id = pr.id), '[]') as revisions,
      ${buildableReady()} as buildable_ready,
      coalesce((select rv.status = 'ready' and coalesce(rv.part_count, 0) > 0 from revisions rv where rv.id = pr.current_revision_id), false) as has_parts,
      coalesce((select coalesce((rv.capabilities->>'steps')::boolean, false) from revisions rv where rv.id = pr.current_revision_id), false) as has_steps,
      -- 설명서 PDF (10-06): 공개된 현재 버전의 PDF가 있는지 · 아직 공개 안 한 고침이 있는지 (다른 버전의 PDF는 세지 않는다)
      exists (select 1 from instruction_pdfs ip where ip.project_id = pr.id and ip.revision_id = pr.current_revision_id and ip.published_media_id is not null and ip.retired_at is null) as has_pdf,
      exists (select 1 from instruction_pdfs ip where ip.project_id = pr.id and ip.media_id is not null and ip.media_id is distinct from ip.published_media_id) as draft_pdf
    from projects pr where pr.id = ${id} and ${projectVisible(viewerId)}`) as unknown as Row[];
  const r = rows[0];
  if (!r) return null;
  // 남에게는 공개된 적이 있는 버전만 (Sync로 올린 버전은 주인만)
  const revisions = (r.revisions as (ProjectDetail['revisions'][number] & { published?: boolean })[]).filter((x) => r.owner_id === viewerId || (x.status === 'ready' && x.published));
  return {
    id: r.id as string, title: r.title as string, description: r.description as string, category: r.category as string, tags: r.tags as string[], kind: r.kind as ProjectDetail['kind'], status: r.status as string,
    visibility: r.visibility as ProjectVisibility, listed: isListedProject(r.status as string, r.visibility as string, r.public_hold as boolean),
    publishedAt: r.published_at ? new Date(r.published_at as string).toISOString() : null, updatedAt: new Date(r.updated_at as string).toISOString(),
    owner: { ...toCreator(r.owner as Parameters<typeof toCreator>[0]), followers: r.followers as number }, following: r.following as boolean, saved: r.saved as boolean, saves: r.saves as number,
    cover: toMedia(r.cover as Parameters<typeof toMedia>[0]), media: (r.media as Parameters<typeof toMedia>[0][]).map((m) => toMedia(m)!).filter(Boolean),
    permissions: publicPermissions(r.permissions as ProjectPermissions), showcase: showcaseOf(r.showcase as ShowcaseSettings | null), revisions, current: revisions.find((x) => x.isCurrent) ?? null, isOwner: r.owner_id === viewerId,
    rights: r.rights ? { at: (r.rights as { at: string }).at, via: (r.rights as { via: 'studio' | 'litor' }).via } : null,
    sourceDownload: (r.permissions as ProjectPermissions).sourceFile === 'everyone' && !!revisions.find((x) => x.isCurrent),
    // 04-03: kind는 주인이 고른 것, shownKind는 남에게 보이는 것. buildable은 Buildable로 보이려면 무엇이 있는지 (Studio 체크리스트)
    shownKind: (r.buildable_ready ? 'buildable' : 'showcase') as ProjectDetail['kind'],
    buildable: { parts: r.has_parts as boolean, steps: r.has_steps as boolean, instructions: !!r.has_pdf, draftInstructions: !!r.draft_pdf },
  };
}

export type BomLine = { designation: string; name: string; category: string; color: { code: number; name: string; rgb: string; alpha: number | null }; count: number; ids: string[] };
/** 단계마다 새로 들어온 부품: 같은 부품 · 같은 색끼리 (BomLine과 같은 이름 · 색), ids는 그 부품들의 인스턴스 id (3D에서 가리킬 때) */
export type StepInfo = { index: number; added: { designation: string; name: string; color: string; colorCode: number; rgb: string; alpha: number | null; count: number; ids: string[] }[]; total: number };

async function partsFile(packageKey: string): Promise<PartsFile> {
  return parsePackageFile('parts', JSON.parse(await readText(`${packageKey}/parts.json`)));
}

/** 부품 목록: 같은 부품 · 같은 색끼리 묶는다 */
export async function bom(revisionId: string): Promise<{ lines: BomLine[]; total: number; steps: StepInfo[] } | null> {
  const [rv] = await db.execute(sql`select package_key from revisions where id = ${revisionId} and status = 'ready'`) as unknown as { package_key: string }[];
  if (!rv) return null;
  const parts = await partsFile(rv.package_key);
  const color = new Map(parts.colors.map((c) => [c.code, c]));
  const lines = new Map<string, BomLine>();
  for (const i of parts.instances) {
    const p = parts.parts[i.part]!; const c = color.get(i.color);
    const key = `${i.part}:${i.color}`;
    const line = lines.get(key) ?? { designation: p.designation, name: p.name, category: p.category ?? '', color: { code: i.color, name: c?.name ?? `Colour ${i.color}`, rgb: c?.rgb ?? '#888888', alpha: c?.alpha ?? null }, count: 0, ids: [] };
    line.count++; line.ids.push(i.id); lines.set(key, line);
  }
  // 단계: 인스턴스의 step 번호 순서대로
  const byStep = new Map<number, Map<string, StepInfo['added'][number]>>();
  for (const i of parts.instances) {
    if (i.step == null) continue;
    const p = parts.parts[i.part]!; const c = color.get(i.color);
    const m = byStep.get(i.step) ?? new Map(); const k = `${i.part}:${i.color}`;
    const e = m.get(k) ?? { designation: p.designation, name: p.name, color: c?.name ?? `Colour ${i.color}`, colorCode: i.color, rgb: c?.rgb ?? '#888888', alpha: c?.alpha ?? null, count: 0, ids: [] };
    e.count++; e.ids.push(i.id); m.set(k, e); byStep.set(i.step, m);
  }
  let total = 0;
  const steps = [...byStep.entries()].sort((a, b) => a[0] - b[0]).map(([index, m]) => { const added = [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.colorCode - b.colorCode); total += added.reduce((n, a) => n + a.count, 0); return { index, added, total }; });
  return { lines: [...lines.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)), total: parts.instances.length, steps };
}

// ── 프로젝트 상세(Figma P02)에 더 필요한 것

/** 모델 크기: manifest의 경계 상자(mm) → "42 × 18 × 30 cm" (길이 × 너비 × 높이, 위쪽이 +y) */
export async function modelSize(packageKey: string): Promise<string | null> {
  try {
    const m = JSON.parse(await readText(`${packageKey}/manifest.json`)) as { model?: { bounds?: { min: number[]; max: number[] } } };
    const b = m.model?.bounds; if (!b) return null;
    const d = [0, 1, 2].map((i) => Math.abs((b.max[i] ?? 0) - (b.min[i] ?? 0)) / 10);
    const [l, w] = [d[0]!, d[2]!].sort((x, y) => y - x);
    const cm = (n: number) => (n < 10 ? n.toFixed(1).replace(/\.0$/, '') : String(Math.round(n)));
    return `${cm(l!)} × ${cm(w!)} × ${cm(d[1]!)} cm`;
  } catch { return null; }
}

// 설명서 PDF는 lib/guide/pdfs (버전마다)

/** 3D 모델에 핀으로 단 댓글 수 (프로젝트 3D 탭) */
export async function projectPinCount(projectId: string): Promise<number> {
  const [r] = await db.execute(sql`select count(*)::int as n from comments c join annotations a on a.comment_id = c.id
    where c.target_kind = 'project' and c.target_id = ${projectId} and c.deleted_at is null`) as unknown as { n: number }[];
  return r?.n ?? 0;
}

/** 게시물마다 그 게시물의 3D 화면에서 단 핀 수 (Build log의 "See 3D comments · N") — 핀은 프로젝트에 있고 출처가 그 게시물이다 */
export async function postPinCounts(postIds: string[]): Promise<Record<string, number>> {
  if (!postIds.length) return {};
  const rows = await db.execute(sql`select a.origin_post_id as id, count(*)::int as n from comments c join annotations a on a.comment_id = c.id
    where c.deleted_at is null and a.origin_post_id in (${sql.join(postIds.map((i) => sql`${i}`), sql`, `)}) group by a.origin_post_id`) as unknown as { id: string; n: number }[];
  return Object.fromEntries(rows.map((r) => [r.id, r.n]));
}

export type DiscussionItem = { id: string; body: string; createdAt: string; author: CreatorRef; source: 'post' | 'project'; href: string; pin: number | null };
/** Overview › Discussion: 이 프로젝트에 단 댓글 (3D 댓글 포함, 최근 것부터). 게시물의 댓글은 그 게시물에서만 보인다 */
export async function projectDiscussion(viewerId: string | null, projectId: string, limit = 4): Promise<{ total: number; items: DiscussionItem[] }> {
  const where = sql`c.story_block_id is null and c.deleted_at is null and ${commentLive(viewerId)}${viewerId ? sql` and not ${blockedBetween(viewerId, sql`c.author_id`)}` : sql``} and c.target_kind = 'project' and c.target_id = ${projectId}`;
  const [t] = await db.execute(sql`select count(*)::int as n from comments c where ${where}`) as unknown as { n: number }[];
  const rows = await db.execute(sql`select c.id, c.body, c.created_at, c.target_kind, c.target_id, ${creatorJson(sql`c.author_id`)} as author, a.number as pin
    from comments c left join annotations a on a.comment_id = c.id where ${where} and c.parent_id is null order by c.created_at desc limit ${limit}`) as unknown as Row[];
  return {
    total: t?.n ?? 0,
    items: rows.map((r) => {
      const source = r.target_kind === 'post' ? 'post' as const : 'project' as const; const pin = (r.pin as number | null) ?? null;
      return { id: r.id as string, body: r.body as string, createdAt: new Date(r.created_at as string).toISOString(), author: toCreator(r.author as Parameters<typeof toCreator>[0]), source, pin,
        href: source === 'post' ? `/posts/${r.target_id as string}${pin ? `?mode=3d&pin=${pin}` : ''}` : `/projects/${projectId}?tab=3d${pin ? `&pin=${pin}` : ''}` };
    }),
  };
}
