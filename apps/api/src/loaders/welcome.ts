// 가입 바로 뒤 (Google 첫 로그인도): 세 단계 — 만드는 사람 · 구경하는 사람 / 나라 / 관심 분류. 화면 왼쪽은 작품 사진 (작품이 모이기 전에는 자유 이용 사진)
import { eq } from 'drizzle-orm';
import { profiles, users } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { INTEREST_CATEGORIES } from '@api/lib/categories';
import { guessCountry } from '@api/lib/countries';
import { db } from '@api/lib/db';
import { freeHandle, handleBase } from '@api/lib/handles';
import { pickShowcase } from '@api/lib/showcase-stock';
import { galleryProjects } from '@api/lib/queries/projects';
import { safeNext } from '@api/lib/redirect';
import { headers } from '@api/request';
import type { LoadArgs } from '@api/wire';

const POPULAR = ['JP', 'US', 'DE', 'GB', 'FR', 'CA', 'AU', 'TW', 'BR', 'KR', 'NL', 'IT'];

export async function load({ sp }: LoadArgs) {
  const next = safeNext(sp.next);
  const v = await requireViewer(`/welcome?next=${encodeURIComponent(next)}`);
  const [[p], h, popular] = await Promise.all([
    db.select({ interests: profiles.interests, role: profiles.role, country: profiles.country, handle: profiles.handle, email: users.email }).from(profiles).innerJoin(users, eq(users.id, profiles.userId)).where(eq(profiles.userId, v.id)),
    headers(),
    galleryProjects(v.id, { sort: 'popular' }, 24),
  ]);
  // 이메일로 가입했으면 핸들은 가입 때 정했다. Google로 처음 들어왔으면 여기서 정한다 (이름에서 짐작한 비어 있는 핸들을 미리 채워 준다)
  const needsHandle = !p?.handle;
  const suggestedHandle = needsHandle ? await freeHandle(handleBase(v.displayName, p?.email ?? '') || 'builder', v.id) : '';
  const guess = p?.country ?? guessCountry(h.get('accept-language'));
  // 분류마다 그 분류의 인기 작품 사진 (없으면 비운다)
  const categories = await Promise.all(INTEREST_CATEGORIES.map(async (name) => {
    const top = (await galleryProjects(v.id, { category: name, sort: 'popular' }, 4)).items.find((x) => x.cover);
    return { name, photo: top?.cover?.url ?? null };
  }));
  // 실제 작품이 충분히 모이기 전에는 자유 이용 사진 (lib/showcase-stock)
  const showcase = pickShowcase(popular.items.filter((x) => x.cover).map((x) => ({ title: x.title, photo: x.cover!.url, by: x.owner.displayName, category: x.category, credit: null })));
  return {
    next, name: v.displayName.split(' ')[0] || v.displayName, needsHandle, suggestedHandle,
    role: p?.role ?? null, country: guess, interests: p?.interests ?? [],
    popular: POPULAR.filter((c) => c !== guess).slice(0, 9), categories, showcase,
  };
}
