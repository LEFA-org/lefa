import { and, desc, eq, inArray } from 'drizzle-orm';
import { apiTokens, media, profiles } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { mediaUrl } from '@api/lib/storage';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

const SECTIONS = ['profile', 'account', 'connections'] as const;

// 설정 한 칸에 필요한 것만
export async function load({ params }: LoadArgs) {
  const section = SECTIONS.find((k) => k === params.section);
  if (!section) notFound();
  const v = await requireViewer(`/settings/${section}`);
  if (section === 'profile') {
    const [p] = await db.select().from(profiles).where(eq(profiles.userId, v.id));
    const ids = [p!.avatarMediaId, p!.coverMediaId].filter((x): x is string => !!x);
    const keys = new Map(ids.length ? (await db.select({ id: media.id, key: media.storageKey }).from(media).where(inArray(media.id, ids))).map((m) => [m.id, mediaUrl(m.key)]) : []);
    const img = (id: string | null) => (id ? keys.get(id) ?? null : null);
    return { section, email: v.email, profile: { displayName: p!.displayName, handle: p!.handle, bio: p!.bio, location: p!.location, links: p!.links, avatarUrl: img(p!.avatarMediaId), coverUrl: img(p!.coverMediaId) } };
  }
  if (section === 'connections') {
    const tokens = await db.select({ id: apiTokens.id, name: apiTokens.name, prefix: apiTokens.prefix, lastUsedAt: apiTokens.lastUsedAt }).from(apiTokens).where(and(eq(apiTokens.userId, v.id))).orderBy(desc(apiTokens.createdAt));
    return { section, email: v.email, tokens };
  }
  return { section, email: v.email };
}
