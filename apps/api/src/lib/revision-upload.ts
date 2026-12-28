// 새 버전 만들기 — 웹 업로드와 Litor API가 같이 쓴다.
// 번호는 프로젝트마다 잠근 채로 정한다(동시에 올려도 겹치지 않는다). 원본은 버전마다 고유한 경로에 둔다(서로 덮어쓰지 않는다)
import { randomUUID } from 'node:crypto';
import { and, eq, max, sql } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { enqueue } from '@lefa/pipeline/enqueue';
import { sourceStepCount } from './media-scene/source-steps';
import { db } from './db';
import { LIMITS, MAX_PENDING_CONVERSIONS, MAX_QUEUED_CONVERSIONS, rateLimited, SLOW_DOWN } from './limits';
import { put, remove, removeObject } from './storage';

type Rev = typeof revisions.$inferSelect;
export type NewRevision =
  | { kind: 'created'; id: string; number: number }
  /** base 이후에 다른 버전이 올라왔다 — 아무것도 저장하지 않았다 */
  | { kind: 'conflict'; latest: Rev };

export const safeFileName = (name: string) => name.replace(/[^\w.\- ]+/g, '_').slice(-120);

export async function createRevision(projectId: string, input: {
  bytes: Uint8Array; fileName: string; label: string; source: 'web_upload' | 'litor'; base?: number | null; force?: boolean; progress?: Rev['progress'];
  /** 변환 작업 — 버전 기록과 같은 트랜잭션에 넣는다 (기록만 남고 작업이 없는 'uploaded' 버전이 생기지 않게) */
  job: { makeCurrent: boolean; sync?: boolean };
}): Promise<NewRevision> {
  const name = safeFileName(input.fileName);
  const dir = `sources/${projectId}/${randomUUID()}`; // 이 업로드만의 폴더 — 실패하면 폴더째 지운다
  const key = `${dir}/${name}`;
  await put(key, input.bytes);
  try {
    const out = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`revision:${projectId}`}))`);
      const [{ n }] = await tx.select({ n: max(revisions.number) }).from(revisions).where(eq(revisions.projectId, projectId)) as [{ n: number | null }];
      // 그 사이 다른 곳(웹 · 다른 Mac)에서 새 버전이 올라왔으면 저장하지 않고 알린다
      if (input.base != null && (n ?? 0) > input.base && !input.force) {
        const [latest] = await tx.select().from(revisions).where(and(eq(revisions.projectId, projectId), eq(revisions.number, n!)));
        return { kind: 'conflict' as const, latest: latest! };
      }
      const number = (n ?? 0) + 1;
      // 원본 LDraw에서 센 실제 단계 (편집기 D5): 변환이 끝나면 변환기의 capabilities로 바뀐다. 읽을 수 없는 형식(.io 등)이면 적지 않는다
      const early = sourceStepCount(input.bytes, name);
      const [rv] = await tx.insert(revisions).values({ projectId, number, label: input.label.slice(0, 120), source: input.source, sourceFileKey: key, sourceFileName: name, progress: input.progress,
        ...(early === null ? {} : { capabilities: { stepsEarly: early > 1, stepCountEarly: early } as unknown as Rev['capabilities'] }) }).returning({ id: revisions.id });
      await enqueue(tx, 'convert_revision', { revisionId: rv!.id, ...input.job });
      return { kind: 'created' as const, id: rv!.id, number };
    });
    if (out.kind === 'conflict') await remove(dir).catch(() => {});
    return out;
  } catch (e) {
    await remove(dir).catch(() => {}); // 기록을 못 남겼으면 원본도 남기지 않는다
    throw e;
  }
}

/**
 * 버전의 원본 지우기 — 그 버전이 속한 작품의 원본 폴더(sources/<작품>/) 아래에서만 지운다.
 * 다른 작품의 파일을 가리키는 버전(샘플 복사본)은 파일을 건드리지 않는다
 */
export async function removeOwnSource(projectId: string, key: string): Promise<void> {
  const own = `sources/${projectId}/`;
  if (!key.startsWith(own) || key.split('/').includes('..')) return;
  const dir = key.slice(0, key.lastIndexOf('/'));
  await (dir.length >= own.length ? remove(dir) : removeObject(key)).catch(() => {}); // 버전마다 따로인 폴더가 있으면 폴더째
}

/** 올려도 되는지 — 한 사람이 한 시간에 30번, 변환을 기다리는 버전은 5개까지. 안 되면 그 까닭 */
export async function uploadBlocked(ownerId: string): Promise<string | null> {
  const [r] = await db.execute(sql`select count(*)::int as n from revisions rv join projects p on p.id = rv.project_id where p.owner_id = ${ownerId} and rv.status in ('uploaded', 'converting')`) as unknown as { n: number }[];
  if ((r?.n ?? 0) >= MAX_PENDING_CONVERSIONS) return `You have ${MAX_PENDING_CONVERSIONS} versions still converting — wait for them to finish first.`;
  // 큐 전체가 밀려 있으면 잠시 멈춘다 (08-10)
  const [q] = await db.execute(sql`select count(*)::int as n from jobs where kind = 'convert_revision' and status = 'queued'`) as unknown as { n: number }[];
  if ((q?.n ?? 0) >= MAX_QUEUED_CONVERSIONS) return 'Lefa is converting a lot of models right now. Try again in a few minutes.';
  if (await rateLimited(`upload:${ownerId}`, ...LIMITS.uploadsPerUser)) return SLOW_DOWN;
  return null;
}
