import { and, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { redirect, revalidatePath } from '@api/request';
import { apiTokens, blocks, buildRecords, collections, comments, externalLinks, follows, posts, profiles, projects, reports, sessions, users, type NotificationPrefs } from '@lefa/db';
import { endSession, getViewer, hashPassword, verifyPassword } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { deleteAccount } from '@api/lib/account-delete';
import { requestExport } from '@api/lib/data-export';
import { loginFailed, loginLocked } from '@api/lib/auth-email';
import { SLOW_DOWN } from '@api/lib/limits';
import { mailLimited } from '@api/lib/mail-limits';
import { ABUSE_LIMITS } from '@api/lib/abuse-limits-config';
import { hasPassword } from '@api/lib/google';
import { dismiss, HINTS, restore, type Hint } from '@api/lib/hints';
import { saveImage } from '@api/lib/media';
import { EVENTS, PINS_PUBLISHED_ONLY } from '@api/lib/notify-prefs';
import { REPORT_REASONS, reasonLabel, type ReportKind } from '@api/lib/reports';
import { notifyOperator } from '@api/lib/operator-mail';
import { cleanInterests } from '@api/lib/categories';
import { cleanCountry } from '@api/lib/countries';
import { checkProfileLinks } from '@api/lib/link-policy';
import { projectChosen } from '@api/lib/visibility';
import { loopbackRedirect, safeNext } from '@api/lib/redirect';
import { dismissRefusedSync } from '@api/lib/refused-syncs';
import { checkHandle, cleanHandle, isHandleConflict } from '@api/lib/handles';
import { contentError, nameError } from '@api/lib/content-filter';
import { createConnectCode, createToken, deviceName, litorTokenName, pkceChallenge } from '@api/lib/tokens';

export type SettingsState = { ok?: boolean; error?: string; message?: string; token?: string } | undefined;
const str = (f: FormData, k: string, n = 500) => String(f.get(k) ?? '').trim().slice(0, n);
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
/** 순서로 저장하는 작품 · 컬렉션 수 (그보다 많으면 뒤는 최신순) */
const MAX_ORDERED = 500;

export async function saveProfile(_: SettingsState, form: FormData): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const displayName = str(form, 'displayName', 60);
  const handle = cleanHandle(form.get('handle'));
  if (!displayName) return { error: 'Enter your name.' };
  // 부적절한 말 검사: 고친 칸만 본다 (예전에 저장된 값을 그대로 두고 저장하는 것은 막지 않는다). 핸들은 checkHandle이 본다
  const [old] = await db.select({ displayName: profiles.displayName, bio: profiles.bio, links: profiles.links }).from(profiles).where(eq(profiles.userId, v.id));
  // 소개 · 나라는 보낸 화면만 바꾼다 (Settings의 기본 프로필은 이름 · 핸들 · 사진만 보내고, Studio › Portfolio는 전부 보낸다)
  const bio = form.has('bio') ? str(form, 'bio', 300) : null;
  const rude = (displayName !== old?.displayName ? nameError(displayName) : null) ?? (bio !== null && bio !== old?.bio ? contentError(bio) : null);
  if (rude) return { error: rude };
  if (handle) {
    const c = await checkHandle(handle, v.id);
    if (!c.ok) return { error: c.error };
  }
  // 나라 · 지역은 목록에서 (예전 글 위치는 저장하면 지운다)
  const values: Partial<typeof profiles.$inferInsert> = { displayName, handle: handle || null };
  if (bio !== null) values.bio = bio;
  if (form.has('country')) { values.country = cleanCountry(form.get('country')); values.location = ''; }
  // 링크 (S1 · PTF-03): 줄마다 종류 · 이름 · 주소, 보낸 순서대로. 예전 화면이 보내는 한 칸짜리 'links'(줄바꿈으로 나눈 주소)도 받는다
  const rows = form.get('linksSent') ? form.getAll('linkUrl').map((url, i) => ({ url, kind: form.getAll('linkKind')[i], label: form.getAll('linkLabel')[i] }))
    : form.has('links') ? str(form, 'links', 1000).split(/\s*[\n,]\s*/).filter(Boolean).map((url) => ({ url })) : null;
  if (rows) {
    const c = checkProfileLinks(rows);
    if (!c.ok) return { error: c.error }; // 어느 줄인지는 편집 화면이 같은 규칙(link-policy)으로 먼저 알려 준다
    const had = new Set((old?.links ?? []).map((l) => l.label));
    const rudeLabel = contentError(...c.links.filter((l) => !had.has(l.label)).map((l) => l.label));
    if (rudeLabel) return { error: rudeLabel };
    values.links = c.links;
  }
  const avatar = form.get('avatar');
  if (avatar instanceof File && avatar.size) { const r = await saveImage(v.id, avatar); if (!r.ok) return { error: r.error }; values.avatarMediaId = r.id; }
  const cover = form.get('cover');
  if (cover instanceof File && cover.size) { const r = await saveImage(v.id, cover); if (!r.ok) return { error: r.error }; values.coverMediaId = r.id; }
  // 고정한 프로젝트: 목록에 공개한 내 프로젝트만 (링크 공개는 프로필에 내걸지 않는다), 고른 순서대로 3개까지. 공개 보류 작품도 남긴다 (남에게는 보여 줄 때 거른다)
  if (form.get('featuredSent')) {
    const want = [...new Set(form.getAll('featured').map(String))].slice(0, 3);
    const mine = want.length ? (await db.select({ id: projects.id }).from(projects).where(and(inArray(projects.id, want), eq(projects.ownerId, v.id), sql`${projectChosen('projects')}`))).map((r) => r.id) : [];
    values.featuredProjectIds = want.filter((id) => mine.includes(id));
  }
  // Studio › Portfolio (PTF-06): 작품 순서 — 최신순 또는 직접 정한 순서. 순서에 넣을 수 있는 것도 목록에 공개한 내 작품만
  if (form.get('worksSent')) {
    values.worksSort = form.get('worksSort') === 'custom' ? 'custom' : 'recent';
    const want = [...new Set(form.getAll('worksOrder').map(String))].filter(isUuid).slice(0, MAX_ORDERED);
    const mine = new Set(want.length ? (await db.select({ id: projects.id }).from(projects).where(and(inArray(projects.id, want), eq(projects.ownerId, v.id), sql`${projectChosen('projects')}`))).map((r) => r.id) : []);
    values.worksOrder = want.filter((id) => mine.has(id));
  }
  try { await db.update(profiles).set(values).where(eq(profiles.userId, v.id)); } catch (e) { if (isHandleConflict(e)) return { error: `@${handle} is taken.` }; throw e; }
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Profile saved' };
}

export async function changePassword(_: SettingsState, form: FormData): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const [u] = await db.select().from(users).where(eq(users.id, v.id));
  if (!u) return { error: 'Log in first.' };
  // Google로만 가입한 계정은 비밀번호가 없다 — 지금 비밀번호 없이 처음 정한다
  const first = !hasPassword(u.passwordHash);
  if (!first && !(await verifyPassword(String(form.get('current') ?? ''), u.passwordHash))) return { error: 'Your current password is wrong.' };
  const next = String(form.get('next') ?? '');
  if (next.length < 8 || !/\d/.test(next)) return { error: 'Use at least 8 characters, including a number.' };
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, v.id));
  await endOtherSessions(v.id); // 바꾸기 전 비밀번호로 들어온 다른 기기는 나가게
  revalidatePath('/settings/account');
  return { ok: true, message: first ? 'Password set — you can also log in with your email now' : 'Password changed' };
}

/** 내 데이터 내보내기를 요청한다 (워커가 zip을 만들고 메일로 알린다) */
export async function requestDataExport(): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const e = await requestExport(v.id);
  revalidatePath('/settings/account');
  return { ok: true, message: e.status === 'ready' ? 'Your download is ready' : 'Preparing your download — we’ll email you' };
}

/**
 * 회원 탈퇴 (Figma A01 · Delete account). 비밀번호로 확인하고, Google로만 가입한 계정은 DELETE를 적는다.
 * 결제가 끝나 진행 중인 주문이 있으면 막는다. 성공하면 세션이 모두 지워져 이 브라우저도 로그아웃된다
 */
export async function deleteMyAccount(confirm: string, keptCopy: boolean): Promise<SettingsState & { activeOrder?: { id: string; orderNo: string } }> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const [u] = await db.select().from(users).where(eq(users.id, v.id));
  if (!u || u.deletedAt) return { error: 'Log in first.' };
  if (!keptCopy) return { error: 'Confirm that you’ve downloaded what you want to keep.' };
  if (hasPassword(u.passwordHash)) {
    const email = u.email.toLowerCase();
    if (await loginLocked(email)) return { error: 'Too many wrong passwords. Try again in 15 minutes.' };
    if (!(await verifyPassword(String(confirm ?? ''), u.passwordHash))) { await loginFailed(email); return { error: 'That password is wrong.' }; }
  } else if (String(confirm ?? '').trim() !== 'DELETE') return { error: 'Type DELETE to confirm.' };
  const r = await deleteAccount(v.id);
  if (!r.ok) return { error: `Order ${r.activeOrder.orderNo} is on its way. You can delete your account once it’s delivered or cancelled.`, activeOrder: r.activeOrder };
  await endSession(); // 세션은 이미 지워졌다 — 쿠키도 비운다
  return { ok: true };
}

/** 지금 이 브라우저 말고 이 사람의 다른 세션을 모두 끝낸다 */
async function endOtherSessions(userId: string) {
  const { cookies } = await import('@api/request');
  const { createHash } = await import('node:crypto');
  const raw = (await cookies()).get('lefa_session')?.value ?? '';
  const mine = createHash('sha256').update(raw).digest('hex');
  await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, mine)));
}

export async function logoutOthers(): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  await endOtherSessions(v.id);
  return { ok: true, message: 'Logged out of other devices' };
}

/** 확인 메일 다시 보내기 (확인되지 않은 계정만) */
export async function resendVerification(): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const [u] = await db.select({ verified: users.emailVerifiedAt, email: users.email }).from(users).where(eq(users.id, v.id));
  if (u?.verified) return { ok: true, message: 'Your email is already confirmed' };
  if (await mailLimited('verify', u!.email, ABUSE_LIMITS.verifyPerIp, ABUSE_LIMITS.verifyPerEmail)) return { error: SLOW_DOWN };
  const { sendVerification } = await import('@api/lib/auth-email');
  await sendVerification(v.id, u!.email);
  return { ok: true, message: `We sent a link to ${u!.email}` };
}

export async function newToken(_: SettingsState, form: FormData): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const token = await createToken(v.id, str(form, 'name', 60) || 'Litor', form.get('readOnly') === 'on' ? 'read' : 'full');
  revalidatePath('/settings/connections');
  return { ok: true, token };
}

export async function revokeToken(id: string): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  await db.delete(apiTokens).where(and(eq(apiTokens.id, id), eq(apiTokens.userId, v.id)));
  revalidatePath('/settings/connections');
  return { ok: true, message: 'Token revoked' };
}

/** Connections의 "Not your project"(PT05)를 닫는다 — 이 계정의 것만 */
export async function dismissNotYourProject(): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  await dismissRefusedSync(v.id, null);
  revalidatePath('/settings/connections');
  return { ok: true };
}

/**
 * /connect/litor의 Connect — 일회용 코드(5분, 한 번)를 만들고, 브라우저가 돌아갈 Litor 주소(redirect_uri?code=…&state=…)를 돌려준다.
 * 토큰("Litor on <device>")은 Litor가 코드를 바꿀 때 생긴다
 */
export async function connectLitor(redirectUri: string, state: string, device: string, challenge: string): Promise<{ url?: string; error?: string }> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const to = loopbackRedirect(redirectUri);
  if (!to) return { error: 'Litor can only be connected through an address on this computer.' };
  if (!pkceChallenge(challenge)) return { error: 'This sign-in request is malformed. Connect again from Litor.' };
  const code = await createConnectCode(v.id, litorTokenName(deviceName(device)), challenge);
  to.searchParams.set('code', code); to.searchParams.set('state', String(state ?? '').slice(0, 500));
  revalidatePath('/settings/connections');
  return { url: to.toString() };
}

// ── 알림 설정 (Settings › Notifications). 스위치 하나 = 한 번 저장

const EVENT_KINDS = new Set<string>(EVENTS.map((e) => e.kind));

export async function setNotificationPref(channel: 'inApp' | 'email' | 'pins', key: string, on: boolean): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const ok = channel === 'pins' ? key === 'group' || key === 'onlyQuestions' : EVENT_KINDS.has(key) || (channel === 'inApp' && key === PINS_PUBLISHED_ONLY);
  if (!ok) return { error: 'Unknown setting.' };
  const [u] = await db.select({ p: users.notificationPrefs }).from(users).where(eq(users.id, v.id));
  const p: NotificationPrefs = structuredClone(u?.p ?? {});
  if (channel === 'pins') p.pins = { ...p.pins, [key]: !!on };
  else p[channel] = { ...p[channel], [key]: !!on };
  await db.update(users).set({ notificationPrefs: p }).where(eq(users.id, v.id));
  revalidatePath('/', 'layout');
  return { ok: true };
}

// ── 차단 · 신고

/** 차단: 서로 팔로우를 끊는다 */
export async function blockUser(userId: string): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  if (userId === v.id) return { error: 'You can’t block yourself.' };
  await db.insert(blocks).values({ blockerId: v.id, blockedId: userId }).onConflictDoNothing();
  await db.delete(follows).where(or(and(eq(follows.followerId, v.id), eq(follows.followeeId, userId)), and(eq(follows.followerId, userId), eq(follows.followeeId, v.id))));
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Blocked' };
}

export async function unblockUser(userId: string): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  await db.delete(blocks).where(and(eq(blocks.blockerId, v.id), eq(blocks.blockedId, userId)));
  revalidatePath('/settings/blocked');
  return { ok: true, message: 'Unblocked' };
}


/** 신고 — 같은 것을 다시 신고하면 사유만 바꾼다 (열린 신고 하나) */
export async function reportContent(kind: ReportKind, targetId: string, reason: string, note = ''): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in to report.' };
  if (!REPORT_REASONS.some(([k]) => k === reason)) return { error: 'Choose a reason.' };
  const table = { post: posts, project: projects, comment: comments, user: users, build: buildRecords, link: externalLinks }[kind];
  if (!table) return { error: 'Unknown item.' };
  const [t] = await db.select({ id: table.id }).from(table).where(eq(table.id, targetId));
  if (!t) return { error: 'This item is no longer available.' };
  const [open] = await db.select({ id: reports.id }).from(reports).where(and(eq(reports.reporterId, v.id), eq(reports.targetKind, kind), eq(reports.targetId, targetId), eq(reports.status, 'open')));
  if (open) await db.update(reports).set({ reason, note: note.trim().slice(0, 1000) }).where(eq(reports.id, open.id));
  else {
    await db.insert(reports).values({ reporterId: v.id, targetKind: kind, targetId, reason, note: note.trim().slice(0, 1000) });
    notifyOperator(v.id, { type: 'report', target: kind, reason: reasonLabel(reason) }); // 같은 것을 다시 신고한 것은 알리지 않는다
  }
  revalidatePath('/settings/blocked');
  return { ok: true, message: 'Thanks — we’ll review it.' };
}

/** 안내 닫기 (06-23) — 다시 보이지 않는다 */
export async function dismissHint(hint: string): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  if (!HINTS.includes(hint as Hint)) return { error: 'Unknown hint.' };
  await dismiss(v.id, hint as Hint);
  return { ok: true };
}

/** 닫은 안내를 다시 보이게 (Studio 소개 다시 보기 · 시작하기 카드 다시 열기) */
export async function restoreHint(hint: string): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  if (!HINTS.includes(hint as Hint)) return { error: 'Unknown hint.' };
  await restore(v.id, hint as Hint);
  revalidatePath('/studio');
  return { ok: true };
}

/** 관심 분류 (가입 때 · 설정) — 고르지 않고 넘겨도 물은 것으로 남긴다. next가 있으면 그리로 (가입 뒤 이어서) */
export async function saveInterests(categories: string[], next?: string): Promise<SettingsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  await db.update(profiles).set({ interests: cleanInterests(categories), interestsAskedAt: new Date() }).where(eq(profiles.userId, v.id));
  revalidatePath('/explore');
  if (next !== undefined) redirect(safeNext(next));
  return { ok: true, message: 'Interests saved' };
}

/** 가입 직후 세 단계를 한 번에 (건너뛰면 그때까지 고른 것만). 만드는 사람은 처음 가는 곳이 기본이면 Studio로 */
export async function saveOnboarding(input: { role?: string | null; country?: string | null; interests?: string[]; handle?: string | null }, next?: string): Promise<SettingsState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  // 핸들(Google로 처음 들어온 사람만 여기서 정한다): 규칙 · 중복을 서버가 다시 본다
  let handle: string | undefined;
  if (input.handle) { const c = await checkHandle(input.handle, v.id); if (!c.ok) return { error: c.error }; handle = c.handle; }
  const role = input.role === 'builder' || input.role === 'explorer' ? input.role : null;
  try { await db.update(profiles).set({ role, country: cleanCountry(input.country), interests: cleanInterests(input.interests ?? []), interestsAskedAt: new Date(), ...(handle ? { handle } : {}) }).where(eq(profiles.userId, v.id)); }
  catch (e) { if (isHandleConflict(e)) return { error: `@${handle} is taken.` }; throw e; }
  revalidatePath('/explore');
  const to = safeNext(next);
  redirect(role === 'builder' && to === '/explore' ? '/tools?welcome=1' : to); // 만드는 사람은 도구 소개를 한 번 보고 Studio로 (헤더에는 도구 메뉴가 없다)
}
