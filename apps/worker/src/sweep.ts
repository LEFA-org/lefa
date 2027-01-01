// 정리 작업 (워커가 5분마다): 작업이 없는 채 멈춘 업로드를 다시 큐에 넣고, 기록 없이 남은 원본 폴더를 지운다
import { sql } from 'drizzle-orm';
import type { Db } from '@lefa/db';
import { enqueue, list, readText, remove } from '@lefa/pipeline';
import { sweepExports } from '../../api/src/lib/data-export';
import { sweepImports } from '../../api/src/lib/import/run';
import { sweepIdempotencyKeys } from '../../api/src/lib/idempotency';
import { sweepRateHits } from '../../api/src/lib/limits';
import { sweepRefusedSyncs } from '../../api/src/lib/refused-syncs';
import { sweepOutputs } from '../../api/src/lib/media-outputs';
import { sweepSupersededMedia } from '../../api/src/lib/media-derive';
import { sweepUploads } from '../../api/src/lib/big-upload';
import { sweepWaitlist } from '../../api/src/lib/waitlist';
import { sweepRetention } from '../../api/src/lib/retention';

const QUIET_MS = 15 * 60_000; // 이보다 오래 그대로면 멈춘 것으로 본다

export async function sweep(db: Db, now = Date.now()): Promise<{ requeued: number; removed: number }> {
  // 1. 'uploaded'인데 기다리거나 도는 변환 작업이 없는 버전 → 다시 큐에 (현재 버전은 바꾸지 않는 Sync로)
  const stuck = await db.execute(sql`
    select rv.id from revisions rv
    where rv.status = 'uploaded' and rv.created_at < ${new Date(now - QUIET_MS).toISOString()}::timestamptz
      and not exists (select 1 from jobs j where j.kind = 'convert_revision' and j.payload->>'revisionId' = rv.id::text and j.status in ('queued', 'running'))`) as unknown as { id: string }[];
  for (const r of stuck) await enqueue(db, 'convert_revision', { revisionId: r.id, makeCurrent: false, sync: true });
  // 2. sources/<프로젝트>/<폴더> 중 어느 버전도 가리키지 않고 오래된 것 → 지운다 (기록을 남기기 전에 실패한 업로드)
  let removed = 0;
  // sources/<프로젝트>/<폴더>/<파일>: 폴더마다 가장 늦게 바뀐 파일의 때를 폴더의 때로 본다 (예전 디스크 폴더 mtime과 같은 뜻)
  const folders = new Map<string, number>();
  for (const o of await list('sources/')) {
    const [, p, d] = o.key.split('/'); if (!p || !d || o.key.split('/').length < 4) continue;
    const dir = `sources/${p}/${d}`; folders.set(dir, Math.max(folders.get(dir) ?? 0, o.modified));
  }
  for (const [dir, modified] of folders) {
    if (now - modified < QUIET_MS) continue;
    const prefix = `${dir}/`;
    const [used] = await db.execute(sql`select 1 from revisions where source_file_key like ${prefix + '%'} limit 1`) as unknown as unknown[];
    if (!used) { await remove(dir); removed++; }
  }
  // 3. 하루 지난 Idempotency-Key, 기한 지난 데이터 내보내기
  await sweepIdempotencyKeys();
  await sweepRateHits();
  await sweepExports();
  await sweepImports(); // 가져오기 임시 파일 보존 기간
  await sweepRefusedSyncs(); // 30일 지난 거절된 Sync 기록 (PT05)
  await sweepOutputs(); // 기한이 지났거나 주인이 지운 Media Lab 보관 사본 (줄 · 파일)
  await sweepSupersededMedia(); // 다시 다듬기 · 원본 복구로 밀려나 이제 어디에도 안 쓰이는 파생 사진 (공개본에 남아 그때 못 지운 것, 기한 media-derive-config)
  await sweepUploads(); // 끝나지 않은 큰 업로드(조각)와 쓰이지 않은 업로드 파일 (lib/big-upload)
  await sweepWaitlist(); // 보관 기한이 지난 OBT 대기 신청의 메일 (lib/waitlist)
  await sweepRetention(now); // 처리방침의 보관 기간이 지난 기록 (lib/retention)
  await backfillSteps(db);
  return { requeued: stuck.length, removed };
}

/** 04-03 전에 변환한 버전에는 '조립 단계 있음'이 없다 — 패키지 manifest에서 채운다 (못 읽으면 없음으로, 다시 보지 않게) */
export async function backfillSteps(db: Db, limit = 200): Promise<number> {
  const old = await db.execute(sql`select id, package_key from revisions where status = 'ready' and package_key is not null and capabilities is not null
    and not jsonb_exists(capabilities, 'steps') limit ${limit}`) as unknown as { id: string; package_key: string }[];
  for (const r of old) {
    const steps = await readText(`${r.package_key}/manifest.json`).then((t) => !!JSON.parse(t)?.capabilities?.steps, () => false);
    await db.execute(sql`update revisions set capabilities = capabilities || jsonb_build_object('steps', ${steps}::boolean) where id = ${r.id}`);
  }
  return old.length;
}
