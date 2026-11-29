// lefa — Litor에서 만든 모델을 LEFA에 올리고, 3D 피드백을 받아 온다.
//   LEFA_URL=http://localhost:3000 LEFA_TOKEN=lefa_... pnpm lefa <command>
//   me                                         이 토큰이 누구인지
//   projects                                   내 프로젝트
//   new "<title>"                              새 비공개 초안
//   source --project <id> --revision N [--out <file>]   올린 원본 그대로 내려받기
//   publish <file> --project <id> [--label "…"] [--keep-current]
//   feedback --project <id> [--revision N] [--json]
//   reply --project <id> --comment <id> "…"     핀 댓글에 답하기
//   resolve --project <id> --comment <id> [--reopen]
import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

const args = process.argv.slice(2);
const cmd = args.shift();
const flag = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const has = (n: string) => args.includes(`--${n}`);
const base = (process.env.LEFA_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const token = process.env.LEFA_TOKEN;

function die(msg: string): never { console.error(msg); process.exit(1); }
if (!cmd || cmd === 'help' || has('help')) { console.log('usage: lefa me | projects | new "<title>" | source --project <id> --revision N [--out <file>] | publish <file> --project <id> [--label …] [--keep-current] | feedback --project <id> [--revision N] [--json] | reply --project <id> --comment <id> "…" | resolve --project <id> --comment <id> [--reopen]'); process.exit(0); }
if (!token) die('Set LEFA_TOKEN (create one in Lefa → Settings → Connections).');

async function api(path: string, init: RequestInit = {}) {
  const r = await fetch(`${base}/api/litor/v1${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) die(`${r.status}: ${body.error ?? r.statusText}`);
  return body;
}

if (cmd === 'me') {
  const { user, token: t } = await api('/me');
  console.log(`${user.displayName}${user.handle ? ` (@${user.handle})` : ''} — token "${t.name}" (${t.prefix}…)`);
} else if (cmd === 'projects') {
  const { projects } = await api('/projects');
  for (const p of projects) console.log(`${p.id}  ${p.status.padEnd(9)}  ${p.latestRevision ? `v${p.latestRevision.number}`.padEnd(5) : '-    '}  ${p.title}`);
} else if (cmd === 'new') {
  const title = args.find((a) => !a.startsWith('--')) ?? die('usage: lefa new "<title>"');
  const { project } = await api('/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }) });
  console.log(`${project.id}  ${project.title}\n${base}/studio/projects/${project.id}`);
} else if (cmd === 'source') {
  const project = flag('project'); const revision = flag('revision');
  if (!project || !revision) die('usage: lefa source --project <id> --revision N [--out <file>]');
  const r = await fetch(`${base}/api/litor/v1/projects/${project}/revisions/${revision}/source`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) die(`${r.status}: ${((await r.json().catch(() => ({}))) as { error?: string }).error ?? r.statusText}`);
  const name = flag('out') ?? r.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? `v${revision}.litor`;
  const out = resolve(process.env.INIT_CWD ?? process.cwd(), name);
  await writeFile(out, Buffer.from(await r.arrayBuffer()));
  console.log(out);
} else if (cmd === 'publish') {
  const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  const project = flag('project');
  if (!file || !project) die('usage: lefa publish <file> --project <id>');
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const form = new FormData();
  form.set('file', new Blob([await readFile(path)]), basename(path));
  if (flag('label')) form.set('label', flag('label')!);
  // publish는 변환이 끝나면 현재 버전으로 — 서버는 current가 빠지면 Sync로 본다
  form.set('current', has('keep-current') ? 'false' : 'true');
  const r = await api(`/projects/${project}/revisions`, { method: 'POST', body: form });
  process.stdout.write(`Uploaded v${r.revision.number}. Converting`);
  for (let i = 0; i < 120; i++) {
    await new Promise((d) => setTimeout(d, 1000));
    const s = await api(`/projects/${project}/revisions?id=${r.revision.id}`);
    if (s.status === 'ready') { console.log(` — ready, ${s.partCount} parts.\n${base}${r.page}`); process.exit(0); }
    if (s.status === 'failed') { console.log(''); die(`Conversion failed while ${s.failure?.step}: ${s.failure?.message}`); }
    process.stdout.write('.');
  }
  console.log('\nStill converting — check the project page later.');
} else if (cmd === 'feedback') {
  const project = flag('project') ?? die('usage: lefa feedback --project <id>');
  const r = await api(`/projects/${project}/feedback${flag('revision') ? `?revision=${flag('revision')}` : ''}`);
  if (has('json')) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  for (const f of r.feedback) console.log(`#${f.number} v${f.revision} [${f.status}] part ${f.part} — ${f.author}: ${f.body}${f.replies.length ? ` (${f.replies.length} replies)` : ''}`);
  if (!r.feedback.length) console.log('No pinned comments yet.');
} else if (cmd === 'reply' || cmd === 'resolve') {
  const project = flag('project'); const comment = flag('comment');
  if (!project || !comment) die(`usage: lefa ${cmd} --project <id> --comment <id>${cmd === 'reply' ? ' "…"' : ' [--reopen]'}`);
  const json = { 'content-type': 'application/json' };
  if (cmd === 'reply') {
    const body = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')).join(' ');
    if (!body.trim()) die('usage: lefa reply --project <id> --comment <id> "…"');
    const r = await api(`/projects/${project}/feedback/${comment}/replies`, { method: 'POST', headers: json, body: JSON.stringify({ body }) });
    console.log(`Replied as ${r.reply.author}.`);
  } else {
    const r = await api(`/projects/${project}/feedback/${comment}`, { method: 'PATCH', headers: json, body: JSON.stringify({ status: has('reopen') ? 'open' : 'resolved' }) });
    console.log(`Pin #${r.number} is ${r.status}.`);
  }
} else die(`Unknown command ${cmd}`);
