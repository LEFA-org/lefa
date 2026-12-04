import { requireStaff } from '@api/lib/auth';
import { opsEntitlements, REVOKE_REASONS, type OpsEntitlementTab } from '@api/lib/entitlements';
import type { LoadArgs } from '@api/wire';

// Ops › Entitlements (OPS-E1 ~ E3): staff만. 무료 한도는 founding-config에서 화면이 읽는다 (바꾸는 것은 코드 리뷰로 — 관리자만 · 기록)
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const tab = (['active', 'ends', 'expired', 'revoked', 'all'] as const).find((t) => t === sp.s) ?? ('all' as OpsEntitlementTab);
  return { tab, q: sp.q ?? '', ...(await opsEntitlements(tab, sp.q ?? '')), revokeReasons: REVOKE_REASONS.map(([value, label]) => ({ value, label })) };
}
