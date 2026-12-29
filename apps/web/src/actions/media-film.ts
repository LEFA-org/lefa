// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-film.ts를 부른다)
import type * as M from '@api/actions/media-film';
import { rpc } from '@/lib/api';
export const { createMediaFilm } = rpc<typeof M>('media-film');
