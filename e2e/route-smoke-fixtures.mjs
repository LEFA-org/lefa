// 모든 화면 훑기(160-route-smoke)의 고정물: 주소에 들어갈 진짜 id를 구한다.
// 시드가 이미 가진 것은 SQL로 찾고, 없는 것(컬렉션 · 문의 · Media 프로젝트 · 가져오기 작업…)은 화면이 쓰는 액션(/api/rpc)으로 만든다.
// 액션으로 만들기 어려운 것(견적 · 주문 · Wanted List)만 SQL로 넣는다. 못 만든 것은 null — 그 화면은 표에서 "unchecked: fixture"로 센다 (조용히 건너뛰지 않는다).
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const q = (s) => s.replace(/'/g, "''");

export async function buildFixtures({ base, accts, shared }) {
  const psql = (sql) => execFileSync('psql', [process.env.DATABASE_URL, '-qAtc', sql], { encoding: 'utf8' }).trim().split('\n')[0] || null;
  const fx = {}; const failed = {};

  // 화면이 부르는 액션을 그대로 (웹과 같은 봉투: 본문 {json: 인자 배열}, 응답 {json: {data | redirect | error | notFound}})
  const rpc = async (who, mod, fn, args) => {
    const res = await who.ctx.request.post(`${base}/api/rpc/${mod}/${fn}`, { headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', 'idempotency-key': randomUUID() }, data: JSON.stringify({ json: args }) });
    const env = JSON.parse(await res.text()).json;
    if (env?.error) throw new Error(`${mod}.${fn}: ${env.error}`);
    if (env?.notFound) throw new Error(`${mod}.${fn}: not found (HTTP ${res.status()})`);
    const data = env?.data ?? env;
    if (data?.error) throw new Error(`${mod}.${fn}: ${data.error}`); // 액션이 돌려주는 {error}
    return data;
  };
  const make = async (name, fn) => { try { fx[name] = (await fn()) ?? null; if (fx[name] === null) failed[name] = 'not created'; } catch (e) { fx[name] = null; failed[name] = String(e.message).split('\n')[0]; } };
  const alex = accts.member, samples = accts.creator;

  // 시드: 3D 작품(Sample Car)과 그 버전 · 공개 게시물 · samples의 게시물
  await make('project', async () => psql(`select id from projects where title = 'Sample Car' order by created_at limit 1`));
  await make('revision', async () => psql(`select r.id from revisions r where r.project_id = '${fx.project}' and r.status = 'ready' order by r.number desc limit 1`));
  await make('post', async () => psql(`select id from posts where visibility = 'public' order by created_at limit 1`));
  await make('studioPost', async () => psql(`select po.id from posts po join users u on u.id = po.author_id where u.email = '${q(samples.email)}' order by po.created_at limit 1`));

  // 템플릿 상세: 목록이 가리키는 첫 템플릿
  await make('template', async () => {
    const page = await accts.anon.ctx.newPage();
    try { await page.goto(`${base}/tools/media/templates`, { waitUntil: 'networkidle' }); return (await page.locator('a[href^="/tools/media/templates/"]').first().getAttribute('href'))?.split('/').pop(); }
    finally { await page.close(); }
  });

  // 짧은 주소 /r/<slug>: 영상 엔딩의 줄이 쓰는 것 (작품 하나에 하나)
  await make('shortSlug', async () => psql(`insert into short_links (slug, work_id, owner_id) select 'rs2k8m', p.id, p.owner_id from projects p where p.id = '${fx.project}' on conflict do nothing returning slug`) ?? 'rs2k8m');

  // alex의 컬렉션(공개) · 문의 · 신고
  await make('collection', async () => (await rpc(alex, 'collections', 'createCollection', [{ name: 'Route smoke', visibility: 'public' }, fx.project])).id);
  await make('support', async () => (await rpc(alex, 'support', 'contactLefa', ['bug', 'Route smoke: a question so every support screen has a thread'])).id);
  await make('feedback', async () => psql(`insert into feedbacks (user_id, type, category, title, description) select id, 'bug', 'studio', 'Route smoke', 'Route smoke feedback so the detail screens have one' from users where email = 'alex@lefa.local' returning id`));
  await make('report', async () => { await rpc(alex, 'settings', 'reportContent', ['post', fx.post, 'spam', 'route smoke']); return fx.post; });
  // Founding 신청: 이 실행의 가입 계정으로 (alex는 신청 양식이 보여야 해서 건드리지 않는다)
  await make('application', async () => {
    const r = await rpc(shared, 'founding', 'applyFounding', [{ builds: ['Space'], links: ['https://example.com/route-smoke'], workIds: [], message: 'Route smoke application', ownBuilds: true, readConditions: true, emailNews: false }]);
    return r.id;
  });
  await make('importJob', async () => (await rpc(alex, 'imports', 'createImport', ['files', 'Route smoke import'])).id);

  // Wanted List · 견적 · 주문 (alex): 액션으로는 시세 · 공급처 · 결제를 거쳐야 해서 SQL로 한 줄씩
  await make('wanted', async () => {
    const id = psql(`insert into wanted_lists (owner_id, name, project_id, revision_id) select u.id, 'Route smoke wanted list', '${fx.project}', ${fx.revision ? `'${fx.revision}'` : 'null'} from users u where u.email = '${q(alex.email)}' returning id`);
    psql(`insert into wanted_lines (list_id, part, color, qty) values ('${id}', '3004', 4, 12), ('${id}', '3022', 1, 6)`);
    return id;
  });
  const quote = (status) => {
    const id = psql(`insert into purchase_quotes (user_id, wanted_list_id, status, sourcing, parts_krw, shipping_krw, total_krw, expires_at, reviewed_at)
      select u.id, '${fx.wanted}', '${status}', 'suppliers', 5000, 3000, 8000, now() + interval '3 days', now() from users u where u.email = '${q(alex.email)}' returning id`);
    psql(`insert into quote_lines (quote_id, part, color, condition, qty_requested, qty_offered, sell_unit_krw, status) values ('${id}', '3004', 4, 'new', 12, 12, 400, 'ok'), ('${id}', '3022', 1, 'new', 6, 6, 200, 'ok')`);
    return id;
  };
  await make('quoteFirm', async () => quote('firm'));
  await make('quoteReviewing', async () => { const id = quote('reviewing'); psql(`update purchase_quotes set parts_krw = null, shipping_krw = null, total_krw = null, expires_at = null, reviewed_at = null where id = '${id}'`); return id; });
  await make('order', async () => {
    const qid = quote('converted');
    const id = psql(`insert into customer_orders (order_no, buyer_id, quote_id, state, parts_krw, shipping_krw, total_krw, terms_version, seller, ship_name, ship_phone, ship_address, paid_at)
      select 'SMOKE-0001', u.id, '${qid}', 'paid', 5000, 3000, 8000, 'smoke', '{"name":"LEFA","business":"smoke","mailOrder":"smoke","contact":"help@lefa.local"}'::jsonb, 'Route Smoke', '010-0000-0000', 'Seoul smoke-ro 1', now() from users u where u.email = '${q(alex.email)}' returning id`);
    psql(`insert into order_lines (order_id, part, color, condition, qty, unit_krw) values ('${id}', '3004', 4, 'new', 12, 400), ('${id}', '3022', 1, 'new', 6, 200)`);
    psql(`insert into order_events (order_id, type, to_state) values ('${id}', 'paid', 'paid')`);
    return id;
  });

  // Media Lab (samples): 프로젝트 하나, 예전 방식의 내보내기 작업 하나(그리는 중 → 취소), 프로젝트의 내보내기 작업 하나
  await make('mediaProject', async () => (await rpc(samples, 'media-projects', 'createMediaProject', [{ source: 'work', workId: fx.project, aspect: '9:16', duration: 20, title: 'Route smoke', template: 'cinematic_reveal' }])).id);
  await make('legacyJob', async () => {
    const r = await rpc(samples, 'media', 'startMedia', [{ projectId: fx.project, kind: 'image', aspect: '1:1', format: 'png', settings: {} }]);
    if (!r.jobId) throw new Error(r.error ?? 'no job');
    await rpc(samples, 'media', 'cancelMedia', [r.jobId]);
    return r.jobId;
  });
  await make('exportJob', async () => {
    const r = await rpc(samples, 'media-export', 'startExport', [{ mediaProjectId: fx.mediaProject, kind: 'image', format: 'png', aspect: '9:16', quality: '720p', fps: 30, frame: 0 }]);
    if (!r.jobId) throw new Error(r.error ?? 'no job');
    return r.jobId;
  });
  return { fx, failed };
}
