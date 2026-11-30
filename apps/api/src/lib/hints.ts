// 한 번 보여 주고 닫을 수 있는 안내 (06-23). 닫으면 users.dismissed_hints에 남아 어느 기기에서도 다시 보이지 않는다
import { sql } from 'drizzle-orm';
import { db } from './db';

export const HINTS = ['welcome_import'] as const;
export type Hint = (typeof HINTS)[number];
const NEW_ACCOUNT_DAYS = 14;

/** 가입 직후 가져오기 안내: 가입 14일 안 · 작품이 아직 없고 · 닫지 않았으면. 가입이나 이용을 막지 않는다 */
export async function showWelcomeImport(userId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select u.created_at > now() - make_interval(days => ${NEW_ACCOUNT_DAYS}) and not ('welcome_import' = any(u.dismissed_hints))
      and not exists (select 1 from projects p where p.owner_id = u.id) as show
    from users u where u.id = ${userId}`) as unknown as { show: boolean }[];
  return !!r?.show;
}

export async function dismiss(userId: string, hint: Hint): Promise<void> {
  await db.execute(sql`update users set dismissed_hints = array_append(dismissed_hints, ${hint}) where id = ${userId} and not (${hint} = any(dismissed_hints))`);
}
