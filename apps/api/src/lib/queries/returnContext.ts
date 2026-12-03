import { postPublic, projectReachable } from './shared';
import { sql } from 'drizzle-orm';
import { db } from '../db';
import { mediaUrl } from '../storage';
import { deviceName } from '../tokens';

/** 로그인 화면: 로그인하고 어디로 돌아가는지 보여준다 */
export async function returnContext(next: string): Promise<{ title: string; detail?: string; image?: string } | null> {
  const post = next.match(/^\/posts\/([0-9a-f-]{36})(?:\?(.*))?/);
  if (post) {
    const rows = await db.execute(sql`select pr.title, (select storage_key from media m join post_media pm on pm.media_id = m.id where pm.post_id = po.id order by pm.position limit 1) as key
      from posts po left join projects pr on pr.id = po.project_id where po.id = ${post[1]} and ${postPublic()}`) as unknown as { title: string | null; key: string | null }[];
    const r = rows[0];
    if (!r) return null;
    const pin = new URLSearchParams(post[2] ?? '').get('pin');
    return { title: `Log in to reply on ${r.title ?? 'this post'}`, detail: pin ? `We’ll take you back to pin #${pin}` : 'We’ll take you back to the post', image: r.key ? mediaUrl(r.key) : undefined };
  }
  const project = next.match(/^\/projects\/([0-9a-f-]{36})/);
  if (project) {
    const rows = await db.execute(sql`select title, (select storage_key from media where id = published_cover_media_id) as key from projects pr where pr.id = ${project[1]} and ${projectReachable()}`) as unknown as { title: string; key: string | null }[];
    const r = rows[0];
    return r ? { title: `Log in to continue on ${r.title}`, detail: 'We’ll take you back to the project', image: r.key ? mediaUrl(r.key) : undefined } : null;
  }
  if (next.startsWith('/studio')) return { title: 'Log in to open Studio' };
  if (next.startsWith('/connect/litor?')) {
    const device = deviceName(new URLSearchParams(next.slice('/connect/litor?'.length)).get('device'));
    return { title: 'Log in to connect Litor', detail: `We’ll ask before connecting Litor on ${device}` };
  }
  return null;
}
