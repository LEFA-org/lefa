// 스토리 시작 흐름 (질문 3개, /studio/projects/:id/story/start): 화면과 서버가 함께 쓰는 순수 부분.
// 답은 기존 전시 구성의 블록이 된다 — ① 작가의 말 ② 디테일 투어 ③ 제작 과정. 빈 답 · 건너뛴 질문은 블록을 만들지 않는다
import { STORY_ENTRY_PHOTOS, type StoryBlockContent, type StoryDoc, type StoryEntry, type StoryPoint } from './story-config';

/** 사진을 눌러 찍은 지점의 확대 배율 */
export const STORY_START_ZOOM = 3; // TBD (주인이 정한다)

/** 발췌한 제작 일지 한 건 (toJournalEntries의 결과) */
export type StartJournal = { journalId: string; date: string; title: string; text: string; mediaIds: string[] };

export type StartAnswers = {
  why: string;
  /** 순서 = 번호 (사진을 통틀어 이어진다) */
  points: StoryPoint[];
  how: string;
  photos: string[];
  journal: StartJournal[];
  skipped: { why?: boolean; tour?: boolean; making?: boolean };
};
/** 이 흐름이 만드는 블록 · 첫 일지 줄의 id. 한 번 정하면 고쳐 저장해도 같다 */
export type StartIds = { why: string; tour: string; making: string; entry: string };

export function buildStory(a: StartAnswers, ids: StartIds, tourTitle: string): StoryDoc {
  const blocks: StoryBlockContent[] = [];
  const why = a.why.trim();
  if (why && !a.skipped.why) blocks.push({ id: ids.why, type: 'statement', hidden: false, data: { title: '', text: why } });
  if (a.points.length && !a.skipped.tour) blocks.push({ id: ids.tour, type: 'detail', hidden: false, data: { title: tourTitle, text: '', points: a.points } });
  if (!a.skipped.making) {
    const photos = a.photos.slice(0, STORY_ENTRY_PHOTOS);
    const own: StoryEntry[] = a.how.trim() || photos.length
      ? [{ id: ids.entry, date: '', title: '', text: a.how.trim(), mediaId: photos[0] ?? null, ...(photos.length ? { mediaIds: photos } : {}) }]
      : [];
    const picked: StoryEntry[] = a.journal.map((j) => ({ id: j.journalId, ...j, mediaId: j.mediaIds[0] ?? null }));
    const entries = [...own, ...picked];
    if (entries.length) blocks.push({ id: ids.making, type: 'journal', hidden: false, data: { title: '', entries } });
  }
  return { blocks };
}
