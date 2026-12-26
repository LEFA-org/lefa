// Litor의 litor_pack이 정의한 패키지 형식(Rust)에서 JSON Schema를 받고, TS 타입을 만든다.
// 형식의 원본은 Litor 한 곳이다 — 이 파일들은 손으로 고치지 않는다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from 'json-schema-to-typescript';
import { buildValidatorsSource, validatorsFile } from './validators-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const litor = resolve(process.env.LITOR_DIR ?? join(pkg, '../../../litor'));
const schemaDir = join(pkg, 'schema');

execFileSync('cargo', ['run', '-q', '-p', 'litor_pack', '--bin', 'litor-pack-schema', '--', schemaDir], { cwd: litor, stdio: 'inherit' });

const banner = '// 생성된 파일 — `pnpm model-schema:sync`로 다시 만든다. 원본: litor/crates/litor_pack/src/format.rs\n';
let out = banner;
const names = [];
for (const file of readdirSync(schemaDir).filter((f) => f.endsWith('.schema.json')).sort()) {
  const schema = JSON.parse(readFileSync(join(schemaDir, file), 'utf8'));
  const ts = await compile(schema, schema.title, { bannerComment: '', additionalProperties: false, declareExternallyReferenced: true });
  out += '\n' + ts;
  names.push([file.replace('.schema.json', ''), schema.title]);
}
// 같은 정의($defs)가 여러 파일에 들어 있으면 한 번만 남긴다
const seen = new Set();
out = out.split(/\n(?=export (?:interface|type) )/).filter((block) => {
  const m = block.match(/^export (?:interface|type) (\w+)/);
  if (!m) return true;
  if (seen.has(m[1])) return false;
  seen.add(m[1]);
  return true;
}).join('\n');
mkdirSync(join(pkg, 'src'), { recursive: true });
writeFileSync(join(pkg, 'src/generated.ts'), out);
writeFileSync(join(pkg, 'src/files.ts'), banner + `export const packageFiles = ${JSON.stringify(Object.fromEntries(names), null, 2)} as const;\n`);
// 런타임 코드 생성 없이 검사하는 미리 컴파일한 검증기 (Workers). 스키마와 항상 같이 만든다
writeFileSync(validatorsFile, buildValidatorsSource());
console.log('types:', names.map((n) => n[1]).join(', '));
