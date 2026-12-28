// 남용을 막는 한도 모음. 아래 숫자는 사람이 정하지 않은 임시값(TBD)이다 — 정해지면 여기만 고친다. 횟수는 [횟수, 창(ms)]
import { BIG_UPLOAD } from './big-upload-config';

const MB = 1024 * 1024;
const HOUR = 3_600_000;

export const ABUSE_LIMITS = {
  /** TBD 비밀번호 재설정 메일: 한 IP · 한 메일 주소 */
  resetPerIp: [20, HOUR] as const,
  resetPerEmail: [5, HOUR] as const,
  /** TBD 확인 메일 다시 보내기: 한 IP · 한 메일 주소 */
  verifyPerIp: [20, HOUR] as const,
  verifyPerEmail: [5, HOUR] as const,
  /** TBD 게시물 저장 · 작품 사진 추가에서 파일을 올리는 요청: 한 사람 */
  photoUploadsPerUser: [60, HOUR] as const,
  /** TBD 로그인하지 않은 웹 액션(/api/rpc)의 본문 한도 */
  anonymousRpcBytes: MB,
  /** TBD 이벤트 수집(/api/events)의 본문 한도 */
  eventBodyBytes: 16 * 1024,
};

/** 가져오기 압축. 시험에서 값을 바꿔 볼 수 있게 객체로 둔다 */
export const ARCHIVE_LIMITS = {
  /** TBD 한 사람이 저장소에 남겨 둘 수 있는 압축 수 (올리는 중인 것 포함) */
  countPerUser: 20,
  /** TBD 그 압축들의 크기 합 */
  bytesPerUser: 12 * 1024 * MB,
  /** TBD 한 요청으로 받는 길(routes/import-archive)의 크기 한도 — 웹은 이보다 크면 조각으로 올린다 */
  inlineBytes: BIG_UPLOAD.inlineTotalBytes as number,
  /** TBD 한 요청으로 받는 길을 부르는 횟수: 한 사람 */
  inlinePerUser: [20, HOUR] as const,
  /** TBD 로컬 디스크 저장일 때, 압축을 받고도 남아 있어야 하는 여유 공간 */
  minFreeDiskBytes: 2 * 1024 * MB,
};
