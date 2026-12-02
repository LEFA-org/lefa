// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/build.ts를 부른다)
import type * as M from '@api/actions/build';
import { rpc } from '@/lib/api';
export type { BuildState, StepImageList } from '@api/actions/build';
export const { saveBuildProgress, importBuildProgress, stepImageList, setStepImage, removeStepImage } = rpc<typeof M>('build');
