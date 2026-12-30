// 만든 파일 — node scripts/gen-actions.mjs (apps/api/src/actions/journal.ts를 부른다)
import type * as M from '@api/actions/journal';
import { rpc } from '@/lib/api';
export const { createJournalEntry, saveJournalEntry, selectJournalEntry, pullJournalExcerpt, confirmJournalExcerpt, orderJournal, deleteJournalEntry, journalImpact, uploadJournalMedia, addJournalToStory } = rpc<typeof M>('journal');
