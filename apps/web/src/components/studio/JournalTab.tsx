/** 제작 일지 탭 (J01) — 내용은 J01 갈래가 채운다. workId = 내 작품 */
export function JournalTab({ workId }: { workId: string }) {
  return <div data-journal={workId} />;
}
