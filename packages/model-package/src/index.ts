// LEFA Model Package v1 — Litor가 만들고 LEFA가 읽는 형식. 타입과 검증기.
// 검증기는 스키마(schema/*.json)에서 미리 컴파일한 코드(validators.generated.ts)다 — Workers(workerd)는 런타임 코드 생성(Ajv의 new Function)을 막는다.
// 스키마를 바꾸면(`pnpm model-schema:sync`) 이 파일도 다시 만들어지고, 안 만들면 index.test.ts가 실패한다.
import type { ErrorObject } from 'ajv';
import type { AnalysisFile, ConnectionsFile, Manifest, PartsFile, PosesFile, RevisionFile, RigFile, ShotsFile } from './generated';
import * as compiled from './validators.generated';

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

type Validator = ((data: unknown) => boolean) & { errors?: ErrorObject[] | null };
const validators = compiled as unknown as Record<keyof PackageFiles, Validator>;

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
