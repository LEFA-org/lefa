// Founding Creator 배지가 보이는지 (S2 · FND-03) — SQL 조각 하나. 살아 있는 founding_badge 혜택이 있으면 (lib/entitlements가 주고 거둔다).
// 쿼리 공용 조각(queries/shared의 creatorJson)이 쓰므로 db · 다른 lib를 import하지 않는다
import { sql, type SQL } from 'drizzle-orm';

export const foundingBadgeSql = (userIdCol: SQL) => sql`exists (select 1 from entitlements fb where fb.user_id = ${userIdCol} and fb.kind = 'founding_badge' and fb.revoked_at is null and fb.starts_at <= now() and (fb.ends_at is null or fb.ends_at > now()))`;
