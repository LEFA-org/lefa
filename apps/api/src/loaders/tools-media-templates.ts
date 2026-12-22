import { mediaV2On } from '@api/lib/media-v2';
import { templatePreviewModel } from '@api/lib/media-tplpreview';
import { publicTemplates } from '@api/lib/media-templates-public';
import { notFound } from '@api/request';

// Media Lab › Templates (MLP02 · IA-02): 공개 템플릿 목록 (카드의 반복 미리보기는 공식 샘플 작품의 모델로 — preview). 목적 필터는 화면이 주소(?purpose=)로 건다. MEDIA_LAB_V2가 꺼져 있으면 없는 화면
export async function load() {
  if (!mediaV2On()) notFound();
  return { templates: publicTemplates(), preview: await templatePreviewModel() };
}
