// 테스트용 litor-pack: `<input> -o <out>`를 받아 FAKE_PACK_MS만큼 기다린 뒤 검증을 통과하는 작은 패키지(manifest · parts · revision)를 쓴다.
// FAKE_PACK_PARTS(JSON: [{ id, part, color, x }])로 부품을, FAKE_PACK_DIFF(JSON)로 revision.json을, FAKE_PACK_UNMATCHED(JSON)로 manifest.unmatched를 정한다(없으면 예전 litor-pack처럼 안 쓴다). 진짜 변환기 없이 변환 경합을 재현하려고
import { chmodSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SCRIPT = String.raw`#!/usr/bin/env node
const { createHash } = require('node:crypto');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const out = process.argv[process.argv.indexOf('-o') + 1];
const parts = JSON.parse(process.env.FAKE_PACK_PARTS || '[{"id":"1","part":"3001","color":4,"x":0}]');
const diff = JSON.parse(process.env.FAKE_PACK_DIFF || '{"added":[],"removed":[],"moved":[],"recolored":[],"replaced":[]}');
setTimeout(() => {
  mkdirSync(out, { recursive: true });
  const designations = [...new Set(parts.map((p) => p.part))];
  const files = {
    'parts.json': { parts: designations.map((d) => ({ designation: d, name: 'Brick ' + d })), colors: [...new Set(parts.map((p) => p.color))].map((c) => ({ code: c, name: 'C' + c, rgb: '#000000' })),
      instances: parts.map((p) => ({ id: p.id, part: designations.indexOf(p.part), color: p.color, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x || 0, 0, 0, 1] })) },
    'revision.json': diff,
  };
  const entries = Object.entries(files).map(([path, v]) => {
    const bytes = Buffer.from(JSON.stringify(v));
    writeFileSync(join(out, path), bytes);
    return { path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  });
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({
    schema_version: '1.0', generator: { name: 'litor_pack', version: '0.0.0-fake' },
    model: { name: 'Fake', source_hash: 'fake' + parts.length, source_name: 'fake.litor', units: 'mm', up: '+y', bounds: { min: [0, 0, 0], max: [1, 1, 1] } },
    id_source: 'litor', counts: { instances: parts.length, unique_parts: designations.length, triangles: 0 },
    capabilities: { view_3d: true, part_selection: true, connections: false, poses: false, shots: false, analysis: false, steps: false },
    files: entries,
    ...(process.env.FAKE_PACK_UNMATCHED ? { unmatched: JSON.parse(process.env.FAKE_PACK_UNMATCHED) } : {}),
  }));
}, Number(process.env.FAKE_PACK_MS || 0));
`;

/** 가짜 변환기를 dir에 쓰고 LITOR_PACK_BIN을 그것으로 */
export function useFakePack(dir: string): string {
  const bin = join(dir, 'fake-litor-pack.cjs');
  writeFileSync(bin, SCRIPT);
  chmodSync(bin, 0o755);
  process.env.LITOR_PACK_BIN = bin;
  return bin;
}
