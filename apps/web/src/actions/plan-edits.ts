// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/plan-edits.ts를 부른다)
import type * as M from '@api/actions/plan-edits';
import { rpc } from '@/lib/api';
export type { EditState, LineEditPatch } from '@api/actions/plan-edits';
export const { setLineEdit, resetLineEdits, setSubstitution, setSubstitutionsOfKind, applyProposal, applyAllProposals, undoProposal, keepOriginal, resetChanges } = rpc<typeof M>('plan-edits');
