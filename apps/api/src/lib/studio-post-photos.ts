import { sql } from 'drizzle-orm';
import { db } from './db';
import { mediaUrl } from './storage';
import { POST_PHOTOS } from './studio-post-photos-config';

// 작품 편집기 사진 탭: 이 작품에 묶인 내 글(제작 기록 · 게시물)에 붙은 사진을 모아 보여준다. 읽기 전용.
// - 주인의 작품만 (남의 작품 · 없는 작품 = null → 404). 글은 글쓴이 = 나 · project_id = 이 작품인 것만.
// - 이미지 파일만 (post_media의 그 밖의 파일은 뺀다). 글의 상태(초안 · 팔로워 · 숨김)는 그대로 알려서 "방문자에게 보이는가"를 헷갈리지 않게 한다.
export type PostPhoto = { key: string; mediaId: string; url: string; postId: string; kind: 'log' | 'post'; at: string; title: string; visibility: 'public' | 'followers' | 'private' | 'draft'; hidden: boolean };
export type PostPhotos = { items: PostPhoto[]; total: number };

export async function postPhotos(ownerId: string, projectId: string): Promise<PostPhotos | null> {
  if (!/^[0-9a-f-]{36}$/.test(projectId)) return null;
  const [work] = (await db.execute(sql`select pr.id from projects pr where pr.id = ${projectId} and pr.owner_id = ${ownerId}`)) as unknown as { id: string }[];
  if (!work) return null;
  const rows = (await db.execute(sql`
    select pm.media_id, m.storage_key, po.id as post_id, case when po.kind = 'progress' then 'log' else 'post' end as kind, coalesce(po.edited_at, po.created_at) as at,
      po.body, po.visibility::text as visibility, (po.hidden_at is not null) as hidden, count(*) over ()::int as total
    from posts po join post_media pm on pm.post_id = po.id join media m on m.id = pm.media_id
    where po.project_id = ${projectId} and po.author_id = ${ownerId} and m.mime like 'image/%'
    order by at desc, po.id, pm.position limit ${POST_PHOTOS.max}`)) as unknown as Record<string, unknown>[];
  return {
    total: rows[0] ? (rows[0].total as number) : 0,
    items: rows.map((r) => ({
      key: `${r.post_id as string}:${r.media_id as string}`, mediaId: r.media_id as string, url: mediaUrl(r.storage_key as string), postId: r.post_id as string,
      kind: r.kind as 'log' | 'post', at: new Date(r.at as string).toISOString(), title: (r.body as string).split('\n')[0]!.trim(),
      visibility: r.visibility as PostPhoto['visibility'], hidden: !!r.hidden,
    })),
  };
}
