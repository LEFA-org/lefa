// 공개 템플릿 화면(목록 · 상세)의 반복 미리보기가 쓰는 샘플 모델: 로그인 없이 볼 수 있는 공식 샘플 작품 하나 (sampleWorks — 모델 보기가 누구에게나 열린 것).
// 모델 파일은 미리보기와 같은 /api/revisions 주소로 브라우저가 직접 읽고, 서버는 어느 작품인지만 알려 준다. 샘플이 없으면 null (화면은 정지 그림만).
// 공개 화면은 요청마다 이 값이 필요해서 짧게(CACHE_MS) 메모리에 둔다 — 샘플 작품은 거의 안 바뀐다
import { sampleWorks } from './media-jobs';

export type TemplatePreviewModel = { revisionId: string; title: string; creator: string; parts: number | null; credit: string | null };

/** 메모리에 두는 시간(ms) — TBD. 환경 변수 TPLPREVIEW_CACHE_MS로 바꾼다 (E2E는 0: 샘플을 숨기는 시나리오가 바로 보이게) */
export const TPLPREVIEW_SERVER_CONFIG = { cacheMs: 20_000 } as const;
const cacheMs = () => { if (process.env.VITEST) return 0; /* 테스트는 샘플을 바꾸고 바로 본다 */ const v = Number(process.env.TPLPREVIEW_CACHE_MS); return Number.isFinite(v) && process.env.TPLPREVIEW_CACHE_MS !== undefined && process.env.TPLPREVIEW_CACHE_MS !== '' ? v : TPLPREVIEW_SERVER_CONFIG.cacheMs; };
let memo: { at: number; value: TemplatePreviewModel | null } | null = null;
/** 테스트 · 샘플을 바꾼 직후 */
export const clearTemplatePreviewCache = () => { memo = null; };

export async function templatePreviewModel(): Promise<TemplatePreviewModel | null> {
  const ttl = cacheMs();
  if (memo && ttl > 0 && Date.now() - memo.at < ttl) return memo.value;
  const s = (await sampleWorks())[0];
  const value = s ? { revisionId: s.revisionId, title: s.title, creator: s.creator, parts: s.parts, credit: s.credit } : null;
  memo = { at: Date.now(), value };
  return value;
}
