import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { galleryProjects } from '@api/lib/queries/projects';
import { redirect } from '@api/request';

// 랜딩 (S1 · LND01 · GLB-01): 로그인한 사람은 예전처럼 Explore로. 처음 온 사람에게는 실제로 목록에 나오는 작품만 보여 준다 —
// 꾸민 "인기 작품"은 없다. 작품이 없으면 없다고 말한다(works가 빈 배열). 사진과 3D를 나란히 보일 작품(pair)도 실제 작품 중에서 고른다
export async function load() {
  if (await getViewer()) redirect('/explore');
  const [works, withModel] = await Promise.all([
    galleryProjects(null, { sort: 'recommended' }, 12),
    galleryProjects(null, { sort: 'recommended', has3d: true }, 6),
  ]);
  const photo = (w: (typeof works.items)[number]) => w.cover?.kind === 'image';
  const pick = withModel.items.find(photo);
  const revisionId = pick ? ((await db.execute(sql`select current_revision_id as id from projects where id = ${pick.id}`)) as unknown as { id: string | null }[])[0]?.id ?? null : null;
  return {
    works: works.items.filter(photo).slice(0, 6),
    total: works.total,
    pair: pick && revisionId ? { project: pick, revisionId } : null,
  };
}
