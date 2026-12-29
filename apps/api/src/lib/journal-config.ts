// 제작 일지 (J01): 화면과 서버가 함께 쓰는 순수 부분. 일지는 주인만 본다 — 남에게 나가는 것은 toJournalEntries가 뽑은 발췌뿐이다
import { CREATOR_SPACE_LIMITS } from './creator-space-config';

export const JOURNAL_LIMITS = CREATOR_SPACE_LIMITS.journal;
/** 값은 packages/db의 JOURNAL_STAGES와 같다 (웹 번들에 DB 패키지를 넣지 않으려고 여기 다시 적는다). 영어 문구 = 번역 키 */
export const JOURNAL_STAGE_LABEL = [['idea', 'Idea and sketch'], ['scale', 'Size check'], ['build', 'Building the real thing'], ['change', 'Failures and changes'], ['expression', 'Expression changes'], ['done', 'Completed build']] as const;
export type JournalStage = (typeof JOURNAL_STAGE_LABEL)[number][0];

export type JournalFields = {
  title: string; madeOn: string | null; stage: JournalStage | null; body: string; privateMemo: string;
  mediaIds: string[]; revisionId: string | null; excerptText: string; excerptMediaIds: string[];
};
export const JOURNAL_KEYS = ['title', 'madeOn', 'stage', 'body', 'privateMemo', 'mediaIds', 'revisionId', 'excerptText', 'excerptMediaIds'] as const satisfies readonly (keyof JournalFields)[];
/** 원본 칸 — 고치면 발췌를 다시 확인해야 한다 */
export const JOURNAL_SOURCE_KEYS: readonly (keyof JournalFields)[] = ['title', 'madeOn', 'body', 'mediaIds'];

export type JournalEntryView = JournalFields & {
  id: string; position: number; selected: boolean; version: number; createdAt: string; updatedAt: string;
  /** 초안 전시 구성의 제작 일지 블록에 이 기록이 있다 */
  inStory: boolean;
  /** 원본을 고친 뒤 발췌를 확인하지 않았다 */
  needsCheck: boolean;
};
export const badgeOf = (e: Pick<JournalEntryView, 'inStory' | 'needsCheck'>) => (e.needsCheck ? 'check' : e.inStory ? 'public' : 'private') as 'check' | 'public' | 'private';

/** 날짜순(만든 날, 없으면 적은 날) 또는 직접 순서 */
export function sortEntries<T extends Pick<JournalEntryView, 'madeOn' | 'createdAt' | 'position'>>(list: T[], order: 'date' | 'manual'): T[] {
  const day = (e: T) => e.madeOn ?? e.createdAt.slice(0, 10);
  return [...list].sort((a, b) => (order === 'manual' ? a.position - b.position : day(a).localeCompare(day(b)) || a.createdAt.localeCompare(b.createdAt)));
}

/** 공개될 수 있는 것만. body · privateMemo는 입력에 없다 */
export function toJournalEntries(rows: Pick<JournalEntryView, 'id' | 'madeOn' | 'title' | 'excerptText' | 'excerptMediaIds'>[]) {
  return rows.map((r) => ({ journalId: r.id, date: r.madeOn ?? '', title: r.title, text: r.excerptText, mediaIds: [...r.excerptMediaIds] }));
}
