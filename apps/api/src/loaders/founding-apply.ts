import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { canApply, myApplication } from '@api/lib/founding';
import { mediaUrl } from '@api/lib/storage';
import { projectListed } from '@api/lib/visibility';

// /founding-creators/apply (FND02 · 05): 로그인 안 했으면 "Log in to apply". 신청할 수 없으면 그 상태(이미 신청함 · 이미 Founding · 마감 · 다시 신청할 날 전)를 보인다
export async function load() {
  const v = await getViewer();
  if (!v) return { signedOut: true as const };
  const [can, mine, works] = await Promise.all([
    canApply(v.id), myApplication(v.id),
    // 고를 수 있는 작품: 내가 목록에 공개한 것
    db.execute(sql`select pr.id, pr.title, (select m.storage_key from media m where m.id = pr.published_cover_media_id) as cover from projects pr
      where pr.owner_id = ${v.id} and ${projectListed()} order by pr.published_at desc nulls last limit 60`) as unknown as Promise<{ id: string; title: string; cover: string | null }[]>,
  ]);
  return {
    me: { name: v.displayName, handle: v.handle, avatarUrl: v.avatarKey ? mediaUrl(v.avatarKey) : null },
    can, sentAt: mine.app?.status === 'received' ? mine.app.sentAt : null,
    works: works.map((w) => ({ id: w.id, title: w.title, coverUrl: w.cover ? mediaUrl(w.cover) : null })),
  };
}
