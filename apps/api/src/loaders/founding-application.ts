import { requireViewer } from '@api/lib/auth';
import { foundingExample, myApplication } from '@api/lib/founding';
import { mediaUrl } from '@api/lib/storage';
import { redirect } from '@api/request';
import { creatorJson, toCreator } from '@api/lib/queries/shared';
import { db } from '@api/lib/db';
import { sql } from 'drizzle-orm';
import { projectListed } from '@api/lib/visibility';

// /founding-creators/application (FND03 · 04 · 05): 내 신청 하나 (남의 것은 볼 수 없다). 없으면 공개 페이지로
export async function load() {
  const v = await requireViewer('/founding-creators/application');
  const mine = await myApplication(v.id);
  if (!mine.app) redirect('/founding-creators');
  // 승인됐으면 "배지가 이렇게 보인다" — 내 프로필 카드 (FND04)
  let card: Awaited<ReturnType<typeof foundingExample>> = null;
  if (mine.app.status === 'approved') {
    const [p] = await db.execute(sql`select ${creatorJson(sql`${v.id}::uuid`)} as me, p.location, (select storage_key from media where id = p.cover_media_id) as cover from profiles p where p.user_id = ${v.id}`) as unknown as { me: Parameters<typeof toCreator>[0]; location: string; cover: string | null }[];
    const works = await db.execute(sql`select pr.id, pr.title, (select m.storage_key from media m where m.id = pr.published_cover_media_id) as cover from projects pr
      where pr.owner_id = ${v.id} and ${projectListed()} order by pr.published_at desc nulls last limit 3`) as unknown as { id: string; title: string; cover: string | null }[];
    const c = toCreator(p!.me);
    card = { handle: c.handle ?? '', name: c.displayName, location: p!.location, avatarUrl: c.avatarUrl, coverUrl: p!.cover ? mediaUrl(p!.cover) : works[0]?.cover ? mediaUrl(works[0].cover) : null, works: works.map((w) => ({ id: w.id, title: w.title, coverUrl: w.cover ? mediaUrl(w.cover) : null })) };
  }
  return { ...mine, app: mine.app, handle: v.handle, card };
}
