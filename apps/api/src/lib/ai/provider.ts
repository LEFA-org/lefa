// AI 제안 provider (06-13 · 14 · 15). AI_PROVIDER로 고른다: gemini(GEMINI_API_KEY) · fake(개발 · E2E, 규칙으로 흉내) · none(기본).
// provider는 날 대답만 돌려준다 — 믿을 수 있게 다듬는 일(신뢰도 기준 · 없는 정보 지우기)은 suggest.ts가 provider와 상관없이 한다.
// 워커도 이 파일을 쓰므로 상대 경로만 쓴다
import { fakeProvider } from './fake';
import { geminiProvider } from './gemini';

/** AI에 보내는 글 하나: 짧은 이름(ref) · 다듬은 본문 · 사진 한 장(있으면). 계정 이름 · 위치 · 고르지 않은 글은 보내지 않는다 */
export type AiPost = { ref: string; caption: string; date: string | null; image: { mime: string; data: Buffer } | null };
export type RawClass = { ref: string; lego: boolean; confidence: number; stage: string };
export type RawGroup = { refs: string[]; title: string; description?: string; tags: string[]; confidence: number; cover?: string; buildLog?: string[] };

export interface AiProvider {
  name: string;
  classify(posts: AiPost[]): Promise<RawClass[]>;
  organize(posts: AiPost[]): Promise<RawGroup[]>;
}

export function aiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider | null {
  const which = (env.AI_PROVIDER ?? 'none').toLowerCase();
  if (which === 'gemini') return env.GEMINI_API_KEY ? geminiProvider({ key: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, base: env.GEMINI_API_BASE }) : null;
  if (which === 'fake') return fakeProvider;
  return null;
}
