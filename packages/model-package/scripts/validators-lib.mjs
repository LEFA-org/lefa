// 형식 검증기를 미리 컴파일한 코드로 만든다 (Ajv standalone). Workers(workerd)는 런타임 코드 생성(new Function)을 막아서
// 실행할 때 컴파일하는 Ajv를 쓸 수 없다. schema/*.json → src/validators.generated.ts.
// `pnpm model-schema:sync`가 스키마를 받은 뒤 이것도 다시 만든다. 스키마를 고치고 이 파일을 안 고치면 test가 실패한다.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import standaloneCode from 'ajv/dist/standalone/index.js';

const here = dirname(fileURLToPath(import.meta.url));
export const pkgDir = join(here, '..');
export const validatorsFile = join(pkgDir, 'src/validators.generated.ts');

// schemars가 붙이는 숫자 형식(uint16 등)은 범위 표시일 뿐 — 이름만 등록해 경고를 없앤다
export const NUMERIC_FORMATS = ['uint', 'uint8', 'uint16', 'uint32', 'uint64', 'int', 'int32', 'int64', 'float', 'double'];

export function buildValidatorsSource() {
  const dir = join(pkgDir, 'schema');
  const names = readdirSync(dir).filter((f) => f.endsWith('.schema.json')).map((f) => f.replace('.schema.json', '')).sort();
  const ajv = new Ajv2020({ allErrors: true, strict: false, code: { source: true, esm: true }, formats: Object.fromEntries(NUMERIC_FORMATS.map((f) => [f, true])) });
  const refs = {};
  for (const n of names) { ajv.addSchema(JSON.parse(readFileSync(join(dir, `${n}.schema.json`), 'utf8')), n); refs[n] = n; }
  const code = standaloneCode(ajv, refs);
  return `// 생성된 파일 — \`pnpm model-schema:sync\`(또는 node packages/model-package/scripts/validators.mjs)로 다시 만든다. 손으로 고치지 않는다.\n// 원본: schema/*.schema.json. 런타임 코드 생성 없이 검사한다 (Workers).\n// @ts-nocheck\n/* eslint-disable */\n${code}`;
}
