// 회원 탈퇴 (02-07, Figma A01 · Delete account).
// 로그인 · 세션 · 토큰 · 프로필 · 올린 것(작품 · 버전 · 원본 · 게시물 · 사진) · 관계(팔로우 · 좋아요 · 저장 · 차단) · 컬렉션 · 부품 목록 · 내 작품 집계(조회 · 가입 · 공유 · Media Lab 이벤트)는 바로 지운다.
// 신고 · 문의 · 이의 제기 기록은 여기서 지우지 않는다 (보존 기간은 정책 결정 — docs/policies/privacy.md)
// 남이 단 답글이 이어지도록 이 사람의 댓글은 내용만 지우고("Deleted account"), 주문 · 결제 기록은 법정 보존(5년) 동안 받는 사람 · 연락처 · 주소를 가려 둔다.
// 주문이 users를 가리키므로 users 행은 빈 껍데기로 남는다 (메일은 풀어 줘서 같은 메일로 다시 가입할 수 있다)
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { db } from './db';
import { NO_PASSWORD } from './google';
import { forgetPublications } from './publication-write';
import { remove } from './storage';
import { sha256 } from './waitlist-mail';

/** 결제가 끝나 진행 중인 주문 — 이게 있으면 탈퇴할 수 없다 (배송 · 환불을 마쳐야 한다) */
export const ACTIVE_ORDER_STATES = ['paid', 'procuring', 'receiving', 'packing', 'shipped', 'procurement_exception'] as const;
export const DELETED_NAME = 'Deleted account';

export async function activeOrder(userId: string): Promise<{ id: string; orderNo: string } | null> {
  const [o] = await db.execute(sql`select id, order_no from customer_orders where buyer_id = ${userId}
    and state in (${sql.join(ACTIVE_ORDER_STATES.map((s) => sql`${s}`), sql`, `)}) order by created_at limit 1`) as unknown as { id: string; order_no: string }[];
  return o ? { id: o.id, orderNo: o.order_no } : null;
}

export type DeleteResult = { ok: true; removedFiles: number } | { ok: false; activeOrder: { id: string; orderNo: string } };

export async function deleteAccount(userId: string): Promise<DeleteResult> {
  const keys: string[] = [];
  const blocked = await db.transaction(async (tx) => {
    // 같은 사람이 동시에 주문하지 못하게 users 행을 잠그고 다시 본다
    await tx.execute(sql`select 1 from users where id = ${userId} for update`);
    const [open] = await tx.execute(sql`select id, order_no from customer_orders where buyer_id = ${userId}
      and state in (${sql.join(ACTIVE_ORDER_STATES.map((s) => sql`${s}`), sql`, `)}) limit 1`) as unknown as { id: string; order_no: string }[];
    if (open) return { id: open.id, orderNo: open.order_no };

    // 지울 파일: 내 사진 · 원본 · 3D 패키지 · 가져오기 임시 파일과 올린 압축(Instagram 압축에는 DM도 있다) (DB를 지운 뒤에 지운다)
    const files = await tx.execute(sql`
      select storage_key as k from media where owner_id = ${userId}
      union all select 'sources/' || p.id from projects p where p.owner_id = ${userId}
      union all select 'packages/' || p.id from projects p where p.owner_id = ${userId}
      union all select 'media/imports/' || j.id from import_jobs j where j.user_id = ${userId}
      union all select 'imports/' || j.id from import_jobs j where j.user_id = ${userId}
      union all select 'exports/' || ${userId}::text
      union all select 'uploads/' || ${userId}::text
      union all select 'outputs/' || ${userId}::text
      union all select 'feedback/' || ${userId}::text`) as unknown as { k: string }[];
    keys.push(...files.map((f) => f.k));

    // 결제 전 주문은 취소, 모든 주문의 받는 사람 · 연락처 · 주소는 가린다 (금액 · 품목 · 결제 기록은 남는다)
    await tx.execute(sql`insert into order_events (order_id, type, actor_id, from_state, to_state, data)
      select id, 'cancelled', ${userId}, state, 'cancelled', '{"reason":"account deleted"}'::jsonb from customer_orders where buyer_id = ${userId} and state = 'awaiting_payment'`);
    await tx.execute(sql`update customer_orders set state = 'cancelled' where buyer_id = ${userId} and state = 'awaiting_payment'`);
    await tx.execute(sql`update customer_orders set ship_name = ${DELETED_NAME}, ship_phone = '', ship_address = '' where buyer_id = ${userId}`);
    // 주문이 되지 않은 견적은 지운다 (주문이 된 견적은 주문이 가리킨다)
    await tx.execute(sql`delete from purchase_quotes q where q.user_id = ${userId} and not exists (select 1 from customer_orders o where o.quote_id = q.id)`);

    // 내 작품 · 게시물과 거기 달린 반응 (좋아요는 게시물을 따라 지워진다)
    const mine = sql`(select 'project' as k, id from projects where owner_id = ${userId} union all select 'post', id from posts where author_id = ${userId})`;
    await tx.execute(sql`delete from comments c using ${mine} t where c.target_kind::text = t.k and c.target_id = t.id`);
    await tx.execute(sql`delete from saves s using ${mine} t where s.target_kind::text = t.k and s.target_id = t.id`);
    await tx.execute(sql`delete from posts where author_id = ${userId}`);
    await tx.execute(sql`delete from projects where owner_id = ${userId}`);
    // 남의 글에 단 내 댓글: 답글이 이어지도록 내용만 지운다
    await tx.execute(sql`update comments set body = '', deleted_at = coalesce(deleted_at, now()) where author_id = ${userId}`);

    // 로그인 · 관계 · 목록
    for (const t of ['sessions', 'api_tokens', 'connect_codes', 'password_resets', 'email_verifications', 'likes', 'saves', 'comment_likes', 'inventory_items',
      'wanted_lists', 'parts_imports', 'import_jobs', 'notifications', 'data_exports']) {
      await tx.execute(sql`delete from ${sql.identifier(t)} where ${sql.identifier(t === 'wanted_lists' ? 'owner_id' : 'user_id')} = ${userId}`);
    }
    // 내가 남긴 완성 기록(사진 포함) · 설명서 오류 신고 (10-07 · 08)
    await tx.execute(sql`delete from build_records where user_id = ${userId}`);
    await tx.execute(sql`delete from instruction_reports where reporter_id = ${userId}`);
    // 내 초대 링크(가입 귀속 · 숫자도 함께)와, 내가 누군가의 초대 링크로 가입했다는 기록 (S3 · FND-06)
    await tx.execute(sql`delete from invite_links where owner_id = ${userId}`);
    await tx.execute(sql`delete from invite_signups where user_id = ${userId}`);
    // 거절된 Litor Sync 기록 (PT05): 작품에 붙은 것은 작품을 따라 지워졌고, 작품 없이 계정에 붙은 not_found가 남는다
    await tx.execute(sql`delete from refused_syncs where user_id = ${userId}`);
    // 내가 보낸 피드백 (댓글 · 첨부 · 링크 · 상태 기록은 따라 지워진다. 파일은 위의 feedback/<사람> 폴더째) · 옮기기 전의 옛 표
    await tx.execute(sql`delete from feedbacks where user_id = ${userId}`);
    await tx.execute(sql`delete from creator_feedback where user_id = ${userId}`);
    // 웹 투어 게시본 (0073 — 공개용 사진 사본은 아래 media와 함께 지워진다)
    await tx.execute(sql`delete from web_tours where owner_id = ${userId}`);
    // Media Lab v2 프로젝트와 그 파일 목록 (올린 사진 · 동영상 · 음원 파일은 아래 media와 함께 지워진다)
    await tx.execute(sql`delete from media_projects where owner_id = ${userId}`);
    // 내 작품 집계 (개인정보 화면: 계정을 지우면 내 작품에 대한 숫자도 지운다): 분석 이벤트(조회 · 공유 · 링크 · Media Lab · Photo Mode …)와 예전 조회 수.
    // 계정은 지운 표시만 남아 FK cascade가 돌지 않으니 직접
    await tx.execute(sql`delete from analytics_events where owner_id = ${userId}`);
    await tx.execute(sql`delete from page_views where owner_id = ${userId}`);
    // 컬렉션 (담긴 줄은 따라 지워진다) — 공개 컬렉션이 탈퇴 뒤에도 열리지 않게
    await tx.execute(sql`delete from collections where owner_id = ${userId}`);
    // 계정에 보관한 Media Lab 결과 (파일은 위의 outputs/<사람> 폴더째)
    await tx.execute(sql`delete from media_outputs where owner_id = ${userId}`);
    // 내보내기 작업 줄은 남지만(이번 달 사용량 · 통계) 얼린 스냅샷(글자 · 장면 — 0061)은 지운다
    await tx.execute(sql`update media_jobs set snapshot = null, snapshot_hash = null where user_id = ${userId}`);
    // Photo Mode 촬영 결과 (0066 — 사진 파일은 아래 media와 함께 지워진다)
    await tx.execute(sql`delete from photo_results where owner_id = ${userId}`);
    // 브랜드 프리셋 (ML-105 — 로고 파일은 아래 media와 함께 지워진다)
    await tx.execute(sql`delete from brand_presets where owner_id = ${userId}`);
    // 창작자 공간 (0076): 포트폴리오 · 시리즈 · 전시 (담긴 줄은 따라 지워진다. 표지 · 전시 사진 파일은 아래 media와 함께)
    await tx.execute(sql`delete from portfolios where user_id = ${userId}`);
    await tx.execute(sql`delete from series where owner_id = ${userId}`);
    await tx.execute(sql`delete from exhibitions where owner_id = ${userId}`);
    // 영상 엔딩의 짧은 주소 (ML-106 — 작품을 지우면 함께 지워지지만, 남는 줄이 없게 직접)
    await tx.execute(sql`delete from short_links where owner_id = ${userId}`);
    await tx.execute(sql`delete from follows where follower_id = ${userId} or followee_id = ${userId}`);
    await tx.execute(sql`delete from blocks where blocker_id = ${userId} or blocked_id = ${userId}`);
    await tx.execute(sql`delete from auth_failures where lower(email) = (select lower(email) from users where id = ${userId})`);

    // CBT · OBT (0080): 공개 승인 기록(사본은 아래 media와 함께) · 참여 권한 (이 메일에 남긴 초대 포함 — 메일을 풀기 전에)
    await forgetPublications(tx, userId);
    await tx.execute(sql`delete from cbt_access where user_id = ${userId} or email_key = (select lower(trim(email)) from users where id = ${userId})`);
    // 이 메일로 낸 CBT 참여 신청 (0081 — 메일은 해시로 찾는다). 접수할 때와 같은 정규화(lib/waitlist normalizeEmail: trim · toLowerCase)로 해시를 만든다 — SQL의 lower · btrim은 규칙이 달라 어긋날 수 있다
    const [owner] = await tx.execute(sql`select email from users where id = ${userId}`) as unknown as { email: string | null }[];
    if (owner?.email) await tx.execute(sql`delete from cbt_applications where email_hash = ${sha256(owner.email.trim().toLowerCase())}`);

    // 프로필은 이름만 남은 빈 껍데기 (남은 댓글 · 알림의 이름이 "Deleted account")
    await tx.execute(sql`update profiles set display_name = ${DELETED_NAME}, handle = null, bio = '', location = '', links = '[]'::jsonb,
      avatar_media_id = null, cover_media_id = null, featured_project_ids = '{}', collection_order = '{}' where user_id = ${userId}`);
    await tx.execute(sql`delete from media where owner_id = ${userId}`);
    await tx.execute(sql`update users set email = ${`deleted-${userId}@deleted.invalid`}, password_hash = ${`${NO_PASSWORD}${randomBytes(16).toString('hex')}`},
      google_sub = null, email_verified_at = null, notification_prefs = '{}'::jsonb, role = 'member', deleted_at = now() where id = ${userId}`);
    return null;
  });
  if (blocked) return { ok: false, activeOrder: blocked };
  let removed = 0;
  for (const k of keys) { await remove(k).then(() => removed++, () => {}); }
  return { ok: true, removedFiles: removed };
}
