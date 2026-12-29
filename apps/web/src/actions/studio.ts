// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/studio.ts를 부른다)
import type * as M from '@api/actions/studio';
import { rpc } from '@/lib/api';
export type { ActionState, PhotoEditState } from '@api/actions/studio';
export const { createProject, createSampleProject, updateProject, setProjectStatus, setProjectVisibility, publishProjectChanges, discardProjectChanges, deleteProject, addProjectPhotos, removeProjectPhoto, cropProjectPhoto, restoreProjectPhoto, photoUses, reorderProjectPhotos, addProjectLink, removeProjectLink, setCover, uploadInstructions, removeInstructions, retireInstructionsPdf, saveSnapshot, workDeleteInfo, setDefaultView, uploadModel, cancelUpload, retryRevision, makeCurrent, savePost, deletePost, latestRevisions } = rpc<typeof M>('studio');
