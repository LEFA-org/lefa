import { sampleWorks } from '@api/lib/media-jobs';

// /for-creators: 창작자 모집 페이지 (해외 창작자에게 DM으로 보낸다). 어디에 걸지는 아직 정하지 않았다 — 링크 없음 · noindex · sitemap에 없음.
// 머리의 3D는 Media Lab 무료 체험과 같은 샘플 작품(sampleWorks의 첫 번째)이다 — 데모 계정의 작품 · 창작자 이름은 쓰지 않는다.
// 실제 창작자의 작품 갤러리는 알파 테스트로 창작자를 모은 뒤에 다시 넣는다
export async function load() {
  const [s] = await sampleWorks();
  return { sample: s ? { id: s.id, title: s.title, revisionId: s.revisionId, cover: s.cover, parts: s.parts, camera: s.camera } : null };
}
