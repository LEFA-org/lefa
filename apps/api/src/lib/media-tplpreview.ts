// 공개 템플릿 화면(목록 · 상세)의 반복 미리보기가 쓰는 샘플 모델: 로그인 없이 볼 수 있는 공식 샘플 작품 하나 (sampleWorks — 모델 보기가 누구에게나 열린 것).
// 모델 파일은 미리보기와 같은 /api/revisions 주소로 브라우저가 직접 읽고, 서버는 어느 작품인지만 알려 준다. 샘플이 없으면 null (화면은 정지 그림만)
import { sampleWorks } from './media-jobs';

export type TemplatePreviewModel = { revisionId: string; title: string; creator: string; parts: number | null; credit: string | null };

export async function templatePreviewModel(): Promise<TemplatePreviewModel | null> {
  const s = (await sampleWorks())[0];
  return s ? { revisionId: s.revisionId, title: s.title, creator: s.creator, parts: s.parts, credit: s.credit } : null;
}
