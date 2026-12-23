import { eq } from 'drizzle-orm';
import { profiles } from '@lefa/db';
import { db } from '../db';
import { pickLocale } from '../locale';
import { cookies, headers } from '../../request';

/** 배송 가능 장소의 기본값: 프로필의 나라 → 지금 화면 언어의 나라(한국어 KR · 일본어 JP: 쿠키가 없으면 브라우저 언어 · 접속한 나라로 같은 규칙) → 없음(어디든) */
export async function defaultShipTo(userId: string): Promise<string | null> {
  const [p] = await db.select({ c: profiles.country }).from(profiles).where(eq(profiles.userId, userId)).limit(1);
  if (p?.c && /^[A-Za-z]{2}$/.test(p.c)) return p.c.toUpperCase();
  const h = await headers();
  const lang = pickLocale((await cookies()).get('lefa_lang')?.value, h.get('accept-language'), h.get('cf-ipcountry'));
  return lang === 'ko' ? 'KR' : lang === 'ja' ? 'JP' : null;
}
