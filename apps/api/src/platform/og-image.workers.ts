// 공유 카드 — Workers 자리 (package.json imports가 lib/og-image.ts 대신 이 파일을 쓴다). sharp(libvips)는 네이티브라 Workers에 못 들어간다.
// 이음새: 나중에 카드는 컨테이너가 그리고 R2에 캐시한다 — 그때 이 파일이 서비스 바인딩을 불러 PNG를 받아 돌려주도록 바꾼다 (routes/og.ts는 그대로).
// 그전까지 draw 함수들은 OgUnavailable을 던지고, 라우트는 501로 답한다 (웹은 카드를 못 받으면 사이트 기본 이미지 없이 지나간다).
import { createHash } from 'node:crypto';
import type * as Node from '../lib/og-image';

export const OG_W = 1200, OG_H = 630;
const VERSION = 2; // lib/og-image.ts의 VERSION과 같게 (ETag가 두 구현에서 같다)

export class OgBusy extends Error {}
export class OgUnavailable extends Error { constructor() { super('The share-card renderer is not connected on Workers yet.'); } }

export const ogTag: typeof Node.ogTag = (key) => `"og${VERSION}-${createHash('sha1').update(key).digest('base64url').slice(0, 20)}"`;
/** 캐시 없이 그대로 부른다 (Workers에서는 요청 사이에 나눌 메모리 캐시가 없다 — 캐시는 R2 · 엣지 캐시 몫) */
export const cachedCard: typeof Node.cachedCard = (_key, draw) => draw();
export const workCard: typeof Node.workCard = async () => { throw new OgUnavailable(); };
export const profileCard: typeof Node.profileCard = async () => { throw new OgUnavailable(); };
export const defaultCard: typeof Node.defaultCard = async () => { throw new OgUnavailable(); };
export type WorkCard = Node.WorkCard;
export type ProfileCard = Node.ProfileCard;
