import { mediaV2On } from '@api/lib/media-v2';
import { publicTemplates } from '@api/lib/media-templates-public';
import { notFound } from '@api/request';

// Media Lab › Templates (MLP02 · IA-02): 공개 템플릿 목록. 목적 필터는 화면이 주소(?purpose=)로 건다. MEDIA_LAB_V2가 꺼져 있으면 없는 화면
export async function load() {
  if (!mediaV2On()) notFound();
  return { templates: publicTemplates() };
}
