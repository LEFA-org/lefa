// 언어별 카탈로그: 영어 문장 → 번역. 화면 묶음마다 파일을 나눈다 (shell · discover · studio · import · account …)
import { ja } from './ja';
import { ko } from './ko';

export type Catalog = Record<string, string>;
export const CATALOGS: Record<'ko' | 'ja', Catalog> = { ko, ja };
// 서버(SSR)와 테스트는 둘 다 처음부터 갖고 있다. 브라우저는 vite.config가 이 파일 자리에 index.browser.ts를 끼워 화면 언어 하나만 받는다 (내보내는 이름을 맞춘다)
export const hasCatalog = (_lang: string): boolean => true;
export const loadCatalog = async (_lang: string): Promise<void> => {};
