import { and, eq, ne, sql } from 'drizzle-orm';
import { revalidatePath } from '@api/request';
import { apiTokens, profiles, sessions, users } from '@lefa/db';
import { getViewer, hashPassword, verifyPassword } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { saveImage } from '@api/lib/media';
import { createToken } from '@api/lib/tokens';

export type SettingsState = { ok?: boolean; error?: string; message?: string; token?: string } | undefined;
const str = (f: FormData, k: string, n = 500) => String(f.get(k) ?? '').trim().slice(0, n);
const RESERVED = new Set(['admin', 'api', 'explore', 'studio', 'settings', 'login', 'signup', 'search', 'library', 'creators', 'notifications', 'lefa', 'help', 'about']);

export async function saveProfile(_: SettingsState, form: FormData): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const displayName = str(form, 'displayName', 60);
  const handle = str(form, 'handle', 30).replace(/^@/, '').toLowerCase();
  if (!displayName) return { error: 'Enter your name.' };
  if (handle && !/^[a-z0-9_]{3,30}$/.test(handle)) return { error: 'Handles use 3–30 letters, numbers or underscores.' };
  if (RESERVED.has(handle)) return { error: 'That handle is reserved.' };
  if (handle) {
    const [taken] = await db.select({ id: profiles.userId }).from(profiles).where(and(sql`lower(${profiles.handle}) = ${handle}`, ne(profiles.userId, v.id)));
    if (taken) return { error: `@${handle} is taken.` };
  }
  const links = str(form, 'links', 1000).split(/\s*[\n,]\s*/).map((l) => l.replace(/^https?:\/\//, '').trim()).filter(Boolean).slice(0, 4);
  const values: Partial<typeof profiles.$inferInsert> = { displayName, handle: handle || null, bio: str(form, 'bio', 300), location: str(form, 'location', 60), links };
  const avatar = form.get('avatar');
  if (avatar instanceof File && avatar.size) { const r = await saveImage(v.id, avatar); if (!r.ok) return { error: r.error }; values.avatarMediaId = r.id; }
  const cover = form.get('cover');
  if (cover instanceof File && cover.size) { const r = await saveImage(v.id, cover); if (!r.ok) return { error: r.error }; values.coverMediaId = r.id; }
  await db.update(profiles).set(values).where(eq(profiles.userId, v.id));
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Profile saved' };
}

export async function changePassword(_: SettingsState, form: FormData): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const [u] = await db.select().from(users).where(eq(users.id, v.id));
  if (!u || !(await verifyPassword(String(form.get('current') ?? ''), u.passwordHash))) return { error: 'Your current password is wrong.' };
  const next = String(form.get('next') ?? '');
  if (next.length < 8 || !/\d/.test(next)) return { error: 'Use at least 8 characters, including a number.' };
  await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, v.id));
  return { ok: true, message: 'Password changed' };
}

export async function logoutOthers(): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const { cookies } = await import('@api/request');
  const { createHash } = await import('node:crypto');
  const raw = (await cookies()).get('lefa_session')?.value ?? '';
  const mine = createHash('sha256').update(raw).digest('hex');
  await db.delete(sessions).where(and(eq(sessions.userId, v.id), ne(sessions.id, mine)));
  return { ok: true, message: 'Logged out of other devices' };
}

export async function newToken(_: SettingsState, form: FormData): Promise<SettingsState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const token = await createToken(v.id, str(form, 'name', 60) || 'Litor');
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
