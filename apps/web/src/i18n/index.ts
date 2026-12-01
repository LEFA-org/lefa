// 언어별 카탈로그: 영어 문장 → 번역. 화면 묶음마다 파일을 나눈다 (shell · discover · studio · import · account …)
import { ja } from './ja';
import { ko } from './ko';

export type Catalog = Record<string, string>;
export const CATALOGS: Record<'ko' | 'ja', Catalog> = { ko, ja };
