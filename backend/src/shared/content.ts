import type { Tx } from '../db.js';
import { HttpError } from '../errors.js';

// Guards for user-written public content and user-uploaded images.

export const PHONE = /(?:\+?82[-\s.]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/;

export const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;

/** Public text never carries phone numbers or e-mail addresses (same guard as comments). */
export function assertNoContact(text: string) {
  if (PHONE.test(text) || EMAIL.test(text)) {
    throw new HttpError(422, 'personal_info', '전화번호나 이메일 같은 연락처는 공개 글에 쓸 수 없어요.');
  }
}

export async function assertOwnImage(tx: Tx, assetId: string | null, userId: string, purpose: string) {
  if (!assetId) return;
  const ok = (await tx.query("SELECT 1 FROM assets WHERE id = $1 AND owner_id = $2 AND purpose = $3 AND status = 'ready'", [assetId, userId, purpose])).rows[0];
  if (!ok) throw new HttpError(422, 'invalid_asset', '이 용도로 올린 내 사진이 아닙니다.');
}
