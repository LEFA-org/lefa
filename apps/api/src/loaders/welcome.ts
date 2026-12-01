// 가입 바로 뒤 (Google 첫 로그인도): 어떤 분류에 관심 있는지 — 고르면 For you · 추천 갤러리가 먼저 보여 준다
import { eq } from 'drizzle-orm';
import { profiles } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { INTEREST_CATEGORIES } from '@api/lib/categories';
import { db } from '@api/lib/db';
import { safeNext } from '@api/lib/redirect';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const next = safeNext(sp.next);
  const v = await requireViewer(`/welcome?next=${encodeURIComponent(next)}`);
  const [p] = await db.select({ interests: profiles.interests }).from(profiles).where(eq(profiles.userId, v.id));
  return { next, name: v.displayName.split(' ')[0] || v.displayName, categories: [...INTEREST_CATEGORIES], interests: p?.interests ?? [] };
}
