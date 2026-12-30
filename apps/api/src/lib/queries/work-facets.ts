// 검색 거르기 (E02, CREATOR_SPACE_ENABLED): 주제 · 제작 방식 · 감상 방식. 감상 방식은 저장하지 않고 방문자가 작품에서 실제로 볼 수 있는 것으로 계산한다
import { sql, type SQL } from 'drizzle-orm';
import { EXPLORE_TOPICS, PRODUCTION_METHODS, WORK_VIEWS, type WorkView } from '../creator-space-config';
import { creatorSpaceOn } from '../creator-space';
import { db } from '../db';
import { mediaV2On } from '../media-v2';

export type WorkFacets = { topics: string[]; methods: string[]; views: WorkView[] };

/** 주소 값 'a,b' → 목록에 있는 것만, 목록 순서로 */
const pick = <K extends string>(raw: string | undefined, list: readonly (readonly [K, string])[]): K[] => {
  const asked = new Set((raw ?? '').split(',').slice(0, 20));
  return list.map(([k]) => k).filter((k) => asked.has(k));
};
export function parseFacets(sp: Record<string, string | undefined>): WorkFacets {
  const views = pick(sp.view, WORK_VIEWS);
  // 예전 주소의 ?3d=1은 감상 방식 3D와 같다
  if (sp['3d'] === '1' && !views.includes('3d')) views.push('3d');
  return { topics: pick(sp.topic, EXPLORE_TOPICS), methods: pick(sp.method, PRODUCTION_METHODS), views };
}

/** 3D 모델 보기 권한 (queries/revisions revisionAccess와 같은 규칙): 주인 · 모두 · 팔로워만 */
function canView3d(viewerId: string | null): SQL {
  const who = sql`coalesce(pr.permissions->>'viewModel', 'everyone')`;
  return viewerId ? sql`(pr.owner_id = ${viewerId} or ${who} = 'everyone' or (${who} = 'followers' and exists (select 1 from follows f where f.follower_id = ${viewerId} and f.followee_id = pr.owner_id)))` : sql`${who} = 'everyone'`;
}

/** 감상 방식 하나가 이 작품(projects 별칭 pr)에 있는가. 사진 = 표지 · 갤러리의 실제 사진(3D 렌더는 아니다), 영상 = 갤러리 · 게시한 스토리의 영상, 투어 = 게시한 웹 투어 */
function viewSql(viewerId: string | null, v: WorkView): SQL {
  const gallery = (kind: 'image' | 'video') => sql`exists (select 1 from project_media_published g join media gm on gm.id = g.media_id where g.project_id = pr.id and gm.kind = ${kind})`;
  if (v === 'photo') return sql`(exists (select 1 from media cm where cm.id = pr.published_cover_media_id and cm.kind = 'image') or ${gallery('image')})`;
  if (v === 'video') return creatorSpaceOn() ? sql`(${gallery('video')} or exists (select 1 from work_stories ws, jsonb_array_elements(ws.published->'blocks') sb
    where ws.work_id = pr.id and sb->>'type' = 'video' and not coalesce((sb->>'hidden')::boolean, false) and coalesce(sb->'data'->>'mediaId', '') <> ''))` : gallery('video');
  // 작품 화면은 MEDIA_LAB_V2일 때만 투어를 보인다 (lib/web-tours publicTour)
  if (v === 'tour') return mediaV2On() ? sql`exists (select 1 from web_tours wt where wt.work_id = pr.id and wt.status = 'published')` : sql`false`;
  return sql`(${canView3d(viewerId)} and exists (select 1 from revisions rv where rv.id = pr.current_revision_id and rv.status = 'ready' and (rv.capabilities->>'view3d')::boolean))`;
}

const textList = (values: string[]) => sql.join(values.map((v) => sql`${v}`), sql`, `);

/** 고른 조건: 같은 묶음 안에서는 하나라도, 묶음끼리는 모두 */
export function facetWhere(viewerId: string | null, f: WorkFacets): SQL[] {
  const where: SQL[] = [];
  if (f.topics.length) where.push(sql`pr.topics && array[${textList(f.topics)}]::text[]`);
  if (f.methods.length) where.push(sql`pr.production_method in (${textList(f.methods)})`);
  if (f.views.length) where.push(sql`(${sql.join(f.views.map((v) => viewSql(viewerId, v)), sql` or `)})`);
  return where;
}

/** 결과 카드에 적을 감상 방식 (작품 id → 목록 순서). 볼 수 있는 작품의 id만 넘긴다 */
export async function workViews(viewerId: string | null, ids: string[]): Promise<Record<string, WorkView[]>> {
  if (!ids.length) return {};
  const cols = sql.join(WORK_VIEWS.map(([k]) => sql`${viewSql(viewerId, k)} as ${sql.raw(`"${k}"`)}`), sql`, `);
  const rows = await db.execute(sql`select pr.id, ${cols} from projects pr where pr.id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) as unknown as ({ id: string } & Record<WorkView, boolean>)[];
  return Object.fromEntries([...rows].map((r) => [r.id, WORK_VIEWS.map(([k]) => k).filter((k) => r[k])]));
}
