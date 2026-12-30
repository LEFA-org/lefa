// 승인본의 3D 파일: 부품 이름 · 번호와 원본 파일 정보를 늘 지운다 (모양 · 단계는 그대로라 뷰어는 똑같이 돈다).
// 지우는 규칙은 lib/package-redact 한 곳이다
import { withoutPartsInfo, withoutSourceInManifest } from './package-redact';

/** 승인본이 내보내는 3D 파일. connections · rig · analysis · revision 등은 내보내지 않는다 */
export const PUBLIC_MODEL_FILES = ['manifest.json', 'model.glb', 'parts.json'] as const;

/** manifest.json: 원본 파일 이름 · 해시, 모델 이름, 못 맞춘 부품 번호를 지우고 내보내는 파일만 적는다 */
export function publicManifest(manifest: any): any { // eslint-disable-line @typescript-eslint/no-explicit-any -- 저장된 JSON
  const m = withoutSourceInManifest(manifest);
  m.files = (m.files ?? []).filter((f: { path: string }) => (PUBLIC_MODEL_FILES as readonly string[]).includes(f.path));
  return m;
}
export const publicParts = withoutPartsInfo;
