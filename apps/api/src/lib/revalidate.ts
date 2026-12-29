// 공개 범위가 바뀔 수 있는 응답의 캐시 규칙 (R12): 브라우저가 들고 있어도 쓸 때마다 다시 묻게 하고(no-cache),
// 권한을 확인한 뒤 내용이 같으면 304로 끝낸다 — 비공개 · 게시 해제 · 삭제 직후의 새 요청부터 막히고, 저장소(R2)는 읽지 않는다.
// 태그는 저장소 키로 만든다: 미디어 · 3D 패키지의 키는 한 번 쓰면 내용이 바뀌지 않는다 (미디어는 올릴 때마다 새 UUID, 패키지는 버전마다)
import { createHash } from 'node:crypto';

export const etagOf = (...parts: string[]): string => `"${createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 32)}"`;

/** 브라우저가 이미 이 태그의 사본을 갖고 있는지 (If-None-Match) */
export const hasCopy = (req: Request, etag: string): boolean =>
  !!req.headers.get('if-none-match')?.split(',').some((t) => t.trim().replace(/^W\//, '') === etag);
