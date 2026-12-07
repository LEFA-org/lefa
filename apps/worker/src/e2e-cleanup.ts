// e2e가 남긴 것을 지운다 — scripts/e2e.mjs가 시작 전과 끝에 부른다.
//   pnpm --filter @lefa/worker e2e:cleanup [--since <ISO 시각>]
// · e2e-*@lefa.local 사용자와 그 사람이 만든 모든 것 (프로젝트 · 게시물 · 댓글 · 핀 · 좋아요 · 저장 · 알림 · 파일)
// · --since 뒤로 e2e가 읽음 처리한 알림은 안 읽음으로, e2e가 다른 계정(samples)으로 로그인해 만든 세션은 삭제
import { and, eq, gte, inArray, like, or, sql } from 'drizzle-orm';
import { connect } from '@lefa/db';
import * as s from '@lefa/db/schema';
import { remove } from '@lefa/pipeline';

const E2E_EMAIL = 'e2e-%@lefa.local';
// e2e가 로그인해 보는 시드 계정
const VISITED = ['samples@lefa.local'];

const args = process.argv.slice(2);
const sinceArg = args.includes('--since') ? args[args.indexOf('--since') + 1] : undefined;
const since = sinceArg ? new Date(sinceArg) : null;
if (since && Number.isNaN(since.getTime())) { console.error(`bad --since: ${sinceArg}`); process.exit(1); }

const { db, client } = connect();
try {
  const testers = (await db.select({ id: s.users.id }).from(s.users).where(like(s.users.email, E2E_EMAIL))).map((u) => u.id);
  let files = 0;
  if (testers.length) {
    const projectIds = (await db.select({ id: s.projects.id }).from(s.projects).where(inArray(s.projects.ownerId, testers))).map((p) => p.id);
    const revisionIds = projectIds.length ? (await db.select({ id: s.revisions.id }).from(s.revisions).where(inArray(s.revisions.projectId, projectIds))).map((r) => r.id) : [];
    const mediaKeys = (await db.select({ key: s.media.storageKey }).from(s.media).where(inArray(s.media.ownerId, testers))).map((m) => m.key);
    await db.transaction(async (tx) => {
      // 사용자를 지우면 대부분 따라 지워진다. 따라오지 않는 것만 먼저
      await tx.delete(s.notifications).where(inArray(s.notifications.actorId, testers));
      if (revisionIds.length) await tx.delete(s.jobs).where(inArray(sql`${s.jobs.payload}->>'revisionId'`, revisionIds));
      // 프로젝트 · 게시물에 달린 다른 사람 댓글 (댓글 대상은 FK가 아니다)
      if (projectIds.length) await tx.delete(s.comments).where(and(eq(s.comments.targetKind, 'project'), inArray(s.comments.targetId, projectIds)));
      const postIds = (await tx.select({ id: s.posts.id }).from(s.posts).where(inArray(s.posts.authorId, testers))).map((p) => p.id);
      if (postIds.length) await tx.delete(s.comments).where(and(eq(s.comments.targetKind, 'post'), inArray(s.comments.targetId, postIds)));
      // 주문(부품 직접판매)은 사용자와 함께 지워지지 않는다 — 딸린 것부터
      const orders = (await tx.select({ id: s.customerOrders.id }).from(s.customerOrders).where(inArray(s.customerOrders.buyerId, testers))).map((o) => o.id);
      if (orders.length) {
        await tx.delete(s.refunds).where(inArray(s.refunds.orderId, orders));
        await tx.delete(s.paymentEvents).where(inArray(s.paymentEvents.orderId, orders));
        await tx.delete(s.payments).where(inArray(s.payments.orderId, orders));
        const ships = (await tx.select({ id: s.shipments.id }).from(s.shipments).where(inArray(s.shipments.orderId, orders))).map((x) => x.id);
        if (ships.length) { await tx.delete(s.shipmentLines).where(inArray(s.shipmentLines.shipmentId, ships)); await tx.delete(s.shipments).where(inArray(s.shipments.id, ships)); }
        await tx.delete(s.procurementOrders).where(inArray(s.procurementOrders.orderId, orders));
        await tx.delete(s.customerOrders).where(inArray(s.customerOrders.id, orders));
      }
      await tx.delete(s.users).where(inArray(s.users.id, testers));
    });
    for (const id of projectIds) { await remove(`sources/${id}`); await remove(`packages/${id}`); files += 2; }
    for (const key of mediaKeys) { await remove(key); files++; }
    for (const id of testers) { await remove(`outputs/${id}`); files++; } // 계정에 보관한 Media Lab 결과 (줄은 사용자와 함께 지워졌다)
  }
  let unread = 0; let signedOut = 0;
  if (since) {
    unread = (await db.update(s.notifications).set({ readAt: null }).where(gte(s.notifications.readAt, since)).returning({ id: s.notifications.id })).length;
    const visited = (await db.select({ id: s.users.id }).from(s.users).where(or(...VISITED.map((e) => eq(s.users.email, e))))).map((u) => u.id);
    if (visited.length) signedOut = (await db.delete(s.sessions).where(and(inArray(s.sessions.userId, visited), gte(s.sessions.createdAt, since))).returning({ id: s.sessions.id })).length;
  }
  console.log(`e2e cleanup: ${testers.length} test users removed, ${files} storage paths cleared${since ? `, ${unread} notifications back to unread, ${signedOut} sessions ended` : ''}`);
} finally {
  await client.end();
}
