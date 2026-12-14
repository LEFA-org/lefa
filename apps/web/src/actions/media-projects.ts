// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/media-projects.ts를 부른다)
import type * as M from '@api/actions/media-projects';
import { rpc } from '@/lib/api';
export const { createMediaProject, listBuildLogPhotos, listProjectBuildLog, addMediaProjectBuildLog, addMediaProjectModel, renameMediaProject, linkMediaProjectWork, setMediaProjectMode, duplicateMediaProject, addMediaProjectAssets, removeMediaProjectAsset, setMediaProjectLogo, deleteMediaProject, cancelMediaProjectConversion } = rpc<typeof M>('media-projects');
