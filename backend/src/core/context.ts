import type { Config } from '../config.js';
import type { Actor, Db, Role } from '../db.js';
import { forbidden, unauthorized } from '../errors.js';
import type { ObjectStore, UrlSigner } from '../files/storage.js';
import type { LDrawLibrary } from '../ldraw/library.js';

/** Shared infrastructure handed to domain libraries (builds/, commerce/, …) that predate DI. */
export interface AppContext {
  config: Config;
  db: Db;
  store: ObjectStore;
  signer: UrlSigner;
  /** Local LDraw library; null disables part-name lookup by file, model packing and 3D. */
  ldraw: LDrawLibrary | null;
}

// Injection tokens for values that are not classes (Db and UrlSigner are injected by class).
export const APP_CONTEXT = Symbol('APP_CONTEXT');
export const CONFIG = Symbol('CONFIG');
export const OBJECT_STORE = Symbol('OBJECT_STORE');
export const LDRAW = Symbol('LDRAW');

export type User = Actor & { userId: string };

/** For checks that must happen mid-handler; prefer the @Authenticated()/@Roles() guards otherwise. */
export function assertUser(actor: Actor): User {
  if (!actor.userId) throw unauthorized();
  return actor as User;
}

export function assertRole(actor: Actor, ...roles: Role[]): User {
  const user = assertUser(actor);
  if (!roles.some((r) => user.roles.includes(r))) throw forbidden();
  return user;
}

export const isStaff = (a: Actor) => a.roles.includes('moderator') || a.roles.includes('admin');
