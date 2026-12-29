// Media Lab에 올린 모델은 숨은 작품(projects.origin 'media_lab')에 담긴다. 한 사람의 작품을 나열 · 세는 쿼리가 그것을 빼먹지 않았는지 코드에서 찾는다:
// projects를 주인(owner_id)으로 고르는 쿼리는 다음 중 하나여야 한다 —
//   studioWork(…)를 붙였다 · id 하나로 고른다(목록이 아니다) · 공개된 것만 고른다(숨은 작품은 공개할 수 없다, DB CHECK) · 아래 ALLOWED에 이유와 함께 있다.
// 새 목록이 이 테스트에 걸리면: 사람에게 보이는 작품 목록 · 개수라면 studioWork()를 붙이고, 아니라면 ALLOWED에 이유를 적는다
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..', '..');
const DIRS = ['apps/api/src', 'apps/worker/src'];
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
});

/** projects를 주인으로 고르는 자리: 날 SQL(from/join projects … owner_id =)과 drizzle(.from(projects) … eq(projects.ownerId, …)) */
const OWNER_QUERIES = [
  /from projects(?: (?!where\b)(\w+))?(?: on [^`]*?)? where (?:\1\.)?owner_id = /g,
  /join projects (\w+) on [^`]*? where \1\.owner_id = /g,
  /\.from\(projects\)[\s\S]{0,200}?eq\(projects\.ownerId, /g,
];
/** 그 쿼리 안에 있으면 괜찮은 것 */
const OK = [
  /studioWork\(/, // 숨은 작품을 뺐다
  /\b(?:pr|p|projects)\.id (?:= \$\{|in \()/, /eq\(projects\.id, /, /inArray\(projects\.id, /, /\bwhere id = \$\{/, // 고른 id (목록이 아니다)
  /projectPublic\(|projectListed\(|projectReachable\(|projectPublished\(|status = 'published'/, // 공개된 것만 — 숨은 작품은 공개할 수 없다
];
/** 위에 걸리지 않지만 숨은 작품을 세어도 되는 곳 (파일 · 쿼리의 한 조각 · 이유) */
const ALLOWED: [string, string, string][] = [
  ['apps/api/src/lib/revision-upload.ts', "rv.status in ('uploaded', 'converting')", 'the shared conversion limit counts Media Lab uploads on purpose'],
  ['apps/api/src/lib/media-projects.ts', 'pr.origin = ${MEDIA_LAB_ORIGIN}', 'counts only Media Lab uploads (the converting cap)'],
  ['apps/api/src/lib/media-projects.ts', 'origin = ${MEDIA_LAB_ORIGIN} and id in', 'deletes only hidden works'],
  ['apps/api/src/lib/media-sample-copy.ts', 'origin = ${MEDIA_LAB_ORIGIN} and ${SAMPLE_COPY_TAG', 'finds this person’s own hidden copy of one sample (to shoot it in Photo Mode)'],
  ['apps/api/src/lib/projects.ts', 'projects.slug', 'slugs are unique per owner across all works, hidden ones too'],
  ['apps/api/src/lib/account-delete.ts', "'sources/' || p.id", 'account deletion removes every work’s files, hidden ones too'],
  ['apps/api/src/lib/data-export.ts', 'from projects where owner_id', 'the data download keeps hidden works, named as Media Lab uploads'],
  ['apps/api/src/lib/data-export.ts', 'from work_stories s join projects pr', 'the data download keeps every story the person wrote'],
  ['apps/api/src/lib/data-export.ts', 'from project_drafts d join projects pr', 'the data download keeps every unpublished change'],
  ['apps/api/src/lib/data-export.ts', 'from journal_entries j join projects pr', 'the data download keeps every journal entry the person wrote'],
  ['apps/api/src/actions/studio.ts', 'SAMPLE_TAG', 'looks for the Studio sample project by its tag'],
  ['apps/api/src/lib/account-delete.ts', 'delete from projects where owner_id', 'account deletion removes every work, hidden ones too'],
  ['apps/api/src/lib/account-delete.ts', "select 'project' as k, id from projects where owner_id", 'account deletion removes every work’s reports and notes, hidden ones too'],
  ['apps/api/src/lib/guide/reports.ts', 'from instruction_reports ir join projects pr', 'instruction reports need a reachable work; hidden works never are'],
];

describe('every listing of a person’s works leaves out Media Lab uploads', () => {
  it('owner-scoped project queries use studioWork(), pick one id, list only published works, or are allowed with a reason', () => {
    const found: string[] = []; const used = new Set<string>();
    for (const dir of DIRS) for (const f of files(join(ROOT, dir))) {
      const rel = relative(ROOT, f); const src = readFileSync(f, 'utf8');
      for (const re of OWNER_QUERIES) for (const m of src.matchAll(re)) {
        // 그 쿼리가 든 문장 (앞 문장의 끝부터 이 문장의 끝까지)
        const start = Math.max(src.lastIndexOf(';\n', m.index), src.lastIndexOf('{\n', m.index), 0);
        const after = src.indexOf(';\n', m.index + m[0].length);
        const q = src.slice(start, after < 0 ? src.length : after + 1);
        if (OK.some((ok) => ok.test(q))) continue;
        const allow = ALLOWED.find(([file, piece]) => file === rel && q.includes(piece));
        if (allow) { used.add(`${allow[0]}|${allow[1]}`); continue; }
        found.push(`${rel}:${src.slice(0, m.index).split('\n').length} ${q.replace(/\s+/g, ' ').trim().slice(0, 160)}`);
      }
    }
    expect(found, 'add studioWork() to these (or explain them in ALLOWED)').toEqual([]);
    // 지운 코드의 허용이 남아 있지 않게
    expect(ALLOWED.filter(([file, piece]) => !used.has(`${file}|${piece}`)).map(([file, piece]) => `${file}: ${piece}`)).toEqual([]);
  });
});
