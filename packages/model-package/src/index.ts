// LEFA Model Package v1 — Litor가 만들고 LEFA가 읽는 형식. 타입과 검증기.
import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject } from 'ajv';
import analysis from '../schema/analysis.schema.json';
import connections from '../schema/connections.schema.json';
import manifest from '../schema/manifest.schema.json';
import parts from '../schema/parts.schema.json';
import poses from '../schema/poses.schema.json';
import revision from '../schema/revision.schema.json';
import rig from '../schema/rig.schema.json';
import shots from '../schema/shots.schema.json';
import type { AnalysisFile, ConnectionsFile, Manifest, PartsFile, PosesFile, RevisionFile, RigFile, ShotsFile } from './generated';

export * from './generated';

export const SCHEMA_VERSION = '1.0';

export type PackageFiles = {
  manifest: Manifest;
  parts: PartsFile;
  connections: ConnectionsFile;
  rig: RigFile;
  poses: PosesFile;
  shots: ShotsFile;
  revision: RevisionFile;
  analysis: AnalysisFile;
};

const schemas = { manifest, parts, connections, rig, poses, shots, revision, analysis } as const;
// schemars가 붙이는 숫자 형식(uint16 등)은 범위 표시일 뿐 — 이름만 등록해 경고를 없앤다
const ajv = new Ajv2020({ allErrors: true, strict: false, formats: Object.fromEntries(['uint', 'uint8', 'uint16', 'uint32', 'uint64', 'int', 'int32', 'int64', 'float', 'double'].map((f) => [f, true])) });
const validators = Object.fromEntries(Object.entries(schemas).map(([k, s]) => [k, ajv.compile(s)])) as Record<keyof PackageFiles, ReturnType<typeof ajv.compile>>;

export class PackageFileError extends Error {
  constructor(readonly file: keyof PackageFiles, readonly errors: ErrorObject[]) {
    super(`${file}.json: ${errors.map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ')}`);
  }
}

/** JSON 하나를 형식에 맞는지 검사하고, 맞으면 그 타입으로 돌려준다 */
export function parsePackageFile<K extends keyof PackageFiles>(file: K, data: unknown): PackageFiles[K] {
  const validate = validators[file];
  if (!validate(data)) throw new PackageFileError(file, validate.errors ?? []);
  return data as PackageFiles[K];
}

/** 같은 주(major) 버전만 읽는다 */
export function isSupportedVersion(version: string): boolean {
  return version.split('.')[0] === SCHEMA_VERSION.split('.')[0];
}

/** 관절 키: 두 부품의 안정 ID, 작은 쪽이 먼저 (Litor joint_key와 같은 규칙) */
export function jointKey(a: string, b: string): string {
  return BigInt(a) <= BigInt(b) ? `${a}:${b}` : `${b}:${a}`;
}
