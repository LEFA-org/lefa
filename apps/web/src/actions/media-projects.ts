// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-projects.ts를 부른다)
import type * as M from '@api/actions/media-projects';
import { rpc } from '@/lib/api';
export const { createMediaProject, renameMediaProject, linkMediaProjectWork, setMediaProjectMode, duplicateMediaProject, deleteMediaProject, addMediaProjectAssets, removeMediaProjectAsset, setMediaProjectLogo } = rpc<typeof M>('media-projects');
