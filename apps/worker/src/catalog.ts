// LDraw 부품 카탈로그 만들기 — pnpm parts:catalog (시드도 처음에 한 번 만든다)
import { ldrawDir, writeCatalog } from '@lefa/pipeline';

const t = Date.now();
const r = await writeCatalog();
console.log(`catalog: ${r.parts} parts, ${r.colors} colours from ${ldrawDir()} — ${Date.now() - t}ms`);
