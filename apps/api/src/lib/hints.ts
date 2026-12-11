// 한 번 보여 주고 닫을 수 있는 안내 (06-23). 닫으면 users.dismissed_hints에 남아 어느 기기에서도 다시 보이지 않는다
import { sql } from 'drizzle-orm';
import { studioWork } from './visibility';
import { db } from './db';

// welcome_import: 가입 직후 가져오기 안내 · studio_tour: Studio 둘러보기를 봤다 · gs_hide: 시작하기 카드를 접었다 · gs_skip_model: 3D 모델 단계를 건너뛰었다 · work_tour: 작품 편집기 둘러보기를 봤다 · media_tour: Media Lab 편집기 둘러보기(만들기 3~11단계)를 봤다 · media_wizard_tour: 새 프로젝트 둘러보기(만들기 1~2단계)를 봤다
// · media_template_moved: 지운 템플릿으로 만든 옛 Media 프로젝트를 열 때의 안내("This project used …")를 닫았다 (템플릿 통합 A — 한 번만)
export const HINTS = ['welcome_import', 'studio_tour', 'gs_hide', 'gs_skip_model', 'work_tour', 'media_tour', 'media_wizard_tour', 'media_template_moved'] as const;
export type Hint = (typeof HINTS)[number];
const NEW_ACCOUNT_DAYS = 14;

/** 가입 직후 가져오기 안내: 가입 14일 안 · 작품이 아직 없고 · 닫지 않았으면. 가입이나 이용을 막지 않는다 */
export async function showWelcomeImport(userId: string): Promise<boolean> {
  const [r] = await db.execute(sql`select u.created_at > now() - make_interval(days => ${NEW_ACCOUNT_DAYS}) and not ('welcome_import' = any(u.dismissed_hints))
      and not exists (select 1 from projects p where p.owner_id = u.id and ${studioWork('p')}) as show
    from users u where u.id = ${userId}`) as unknown as { show: boolean }[];
  return !!r?.show;
}

/** 작품 편집기 둘러보기: 처음 한 번만 저절로 열린다 — 본 적이 없고 아직 공개한 작품이 없는 사람에게. 언제든 "Tour this page"로 다시 본다 */
export async function showWorkTour(userId: string): Promise<boolean> {
  if (process.env.WORK_TOUR_AUTO === '0') return false; // E2E는 화면을 가리지 않게 끄고 돈다 (scripts/e2e-isolated)
  const [r] = await db.execute(sql`select not ('work_tour' = any(u.dismissed_hints))
      and not exists (select 1 from projects p where p.owner_id = u.id and p.status = 'published') as show
    from users u where u.id = ${userId}`) as unknown as { show: boolean }[];
  return !!r?.show;
}

/** Studio 둘러보기(사이드바): 처음 온 창작자에게 한 번 저절로 열린다 — 본 적이 없고 아직 공개한 작품이 없는 사람. 언제든 Replay tutorial로 다시 본다. 자동 열기는 작품 편집기 둘러보기와 같은 스위치(WORK_TOUR_AUTO=0)로 끈다 */
export async function showStudioTour(userId: string): Promise<boolean> {
  if (process.env.WORK_TOUR_AUTO === '0') return false;
  const [r] = await db.execute(sql`select not ('studio_tour' = any(u.dismissed_hints))
      and not exists (select 1 from projects p where p.owner_id = u.id and p.status = 'published') as show
    from users u where u.id = ${userId}`) as unknown as { show: boolean }[];
  return !!r?.show;
}

/**
 * Media Lab 만들기 둘러보기: 한 번만 저절로 열린다 — 본 적이 없으면. 새 프로젝트(1~2단계, media_wizard_tour)와 편집기(3~11단계, media_tour)가 따로다.
 * 건너뛰기 · Esc · Done 모두 "봤다". 새 프로젝트에서 건너뛰면 편집기 몫도 건너뛴 것으로 남는다. 다시 보기는 ? 단추. 자동 열기는 다른 둘러보기와 같은 스위치(WORK_TOUR_AUTO=0)로 끈다
 */
export async function showMediaTour(userId: string, hint: 'media_tour' | 'media_wizard_tour' = 'media_tour'): Promise<boolean> {
  if (process.env.WORK_TOUR_AUTO === '0') return false;
  const [r] = await db.execute(sql`select not (${hint} = any(u.dismissed_hints)) as show from users u where u.id = ${userId}`) as unknown as { show: boolean }[];
  return !!r?.show;
}

/** 닫지 않은 안내인지 (둘러보기처럼 저절로 여는 것이 아니라 그 자리에 한 줄 두는 안내 — E2E 스위치와 상관없다) */
export async function hintOpen(userId: string, hint: Hint): Promise<boolean> {
  const [r] = await db.execute(sql`select not (${hint} = any(u.dismissed_hints)) as show from users u where u.id = ${userId}`) as unknown as { show: boolean }[];
  return !!r?.show;
}

export async function dismiss(userId: string, hint: Hint): Promise<void> {
  await db.execute(sql`update users set dismissed_hints = array_append(dismissed_hints, ${hint}) where id = ${userId} and not (${hint} = any(dismissed_hints))`);
}

/** 닫은 안내를 다시 보이게 (Studio 소개 다시 보기 · 시작하기 카드 다시 열기) */
export async function restore(userId: string, hint: Hint): Promise<void> {
  await db.execute(sql`update users set dismissed_hints = array_remove(dismissed_hints, ${hint}) where id = ${userId}`);
}
