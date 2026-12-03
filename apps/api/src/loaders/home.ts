import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { galleryProjects } from '@api/lib/queries/projects';
import { redirect } from '@api/request';

// 랜딩 (S1 · Figma D1 LND01 · LNDM01): 로그인한 사람은 예전처럼 Explore로. 처음 온 사람에게는 실제로 목록에 나오는 작품만 보여 준다 — 꾸민 작품은 없다.
// hero: 3D가 준비된 작품(사진도 있으면 그것을 먼저), 없으면 사진이 있는 작품, 그것도 없으면 null (화면이 그 자리를 비운다).
// 사진과 3D가 다 있는 hero일 때만 "전과 후" 섹션이 보인다 (화면이 hero.photo && hero.revisionId로 판단). works가 비면 갤러리 섹션을 숨긴다
export async function load() {
  if (await getViewer()) redirect('/explore');
  const [works, withModel] = await Promise.all([
    galleryProjects(null, { sort: 'recommended' }, 12),
    galleryProjects(null, { sort: 'recommended', has3d: true }, 6),
  ]);
  const photo = (w: (typeof works.items)[number]) => w.cover?.kind === 'image';
  const model = withModel.items.find(photo) ?? withModel.items[0];
  const pick = model ?? works.items.find(photo);
  const revisionId = model ? ((await db.execute(sql`select current_revision_id as id from projects where id = ${model.id}`)) as unknown as { id: string | null }[])[0]?.id ?? null : null;
  return {
    works: works.items.filter(photo).slice(0, 6),
    hero: pick ? { project: pick, photo: photo(pick), revisionId } : null,
  };
}
