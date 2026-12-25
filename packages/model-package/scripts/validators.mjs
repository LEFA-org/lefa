// 스키마(schema/*.json)에서 미리 컴파일한 검증기(src/validators.generated.ts)만 다시 만든다 (cargo · Litor 없이)
import { writeFileSync } from 'node:fs';
import { buildValidatorsSource, validatorsFile } from './validators-lib.mjs';

writeFileSync(validatorsFile, buildValidatorsSource());
console.log('validators:', validatorsFile);
