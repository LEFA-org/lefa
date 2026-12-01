// 테스트를 돌리기 전에 lefa_test에 쌓인 것을 비운다: 워커가 돌지 않아 남는 대기 작업(변환 큐 상한 08-10에 걸린다)과 요청 횟수 기록
import { connect } from '@lefa/db';

export default async function setup() {
  const url = process.env.DATABASE_URL_TEST;
  if (!url || !/lefa_test/.test(url)) return; // 테스트 DB가 아니면 손대지 않는다
  const { client } = connect(url);
  try {
    await client`delete from jobs where status = 'queued'`;
    await client`delete from rate_hits`;
  } finally { await client.end(); }
}
