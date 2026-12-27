import { sampleWorks } from '@api/lib/media-jobs';
import { freeLimits } from '@api/lib/media-limits';
import { mediaV2On } from '@api/lib/media-v2';
import { publicTemplates } from '@api/lib/media-templates-public';
import { templatePreviewModel } from '@api/lib/media-tplpreview';

// Media Lab 소개 (MED01): 그림은 샘플 작품 하나로. 무료 한도는 한도 어댑터에서.
// MEDIA_LAB_V2가 켜져 있으면 새 소개(MLP01)가 공개 템플릿과 카드 미리보기용 샘플 모델을 함께 싣는다 — 꺼져 있으면 v2는 null이고 화면은 그대로.
// 샘플 작품이 없으면(hasSamples false) 샘플 체험으로 가는 버튼을 숨긴다
export async function load() {
  const [sample] = await sampleWorks();
  return { sample: sample ?? null, hasSamples: !!sample, limits: freeLimits(), v2: mediaV2On() ? { templates: publicTemplates(), preview: await templatePreviewModel() } : null };
}
