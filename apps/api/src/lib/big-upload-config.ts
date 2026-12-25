// 큰 업로드(웹 → API, 조각으로) 설정 — 웹 · API · 시험이 같이 쓴다 (서버 전용 import 금지).
// 왜: Workers는 요청 본문 한도(존 요금제 기준 Pro 100MB)와 메모리(128MB)가 있어서 20MB를 넘을 수 있는 업로드는 한 요청으로 받지 않는다.
//   브라우저가 파일을 조각으로 잘라 보내고, 로그인한 API Worker가 R2 바인딩의 multipart로 받는다 (서명 URL 없음 · 키는 서버가 정한다 · 완료할 때 서버가 다시 검사한다).
//   Node(지금 운영 · 개발 · 시험)도 같은 길을 로컬 디스크로 탄다 (lib/big-upload.ts → Storage.multipart).
// 아래 숫자는 사람이 정하지 않은 임시값(TBD)이다 — 정해지면 여기만 고친다.
const MB = 1024 * 1024;

export const BIG_UPLOAD = {
  /** TBD 조각 크기. R2 규칙: 마지막 빼고 모두 같고 5MiB 이상. 한 조각이 한 요청이라 Workers 본문 한도 · 메모리 안이어야 한다 */
  partBytes: 8 * MB,
  /** TBD 액션 요청(/api/rpc)에 그대로 실어 보내도 되는 파일 크기의 합. 넘는 파일은 조각으로 먼저 올리고 요청에는 참조만 담는다 */
  inlineTotalBytes: 20 * MB,
  /** TBD 끝내지 않은 업로드 · 끝냈지만 쓰이지 않은 파일을 지우는 나이 (치우는 일은 lib/uploads-cleanup) */
  staleMs: 24 * 3_600_000,
  /** TBD 올리기를 연 파일을 액션에 쓸 수 있는 시간 (끝낸 뒤) */
  refMs: 3_600_000,
  /** TBD 한 사람이 올리기를 여는 횟수: [횟수, 창(ms)] */
  startsPerUser: [60, 3_600_000] as const,
  /** TBD 한 사람이 한꺼번에 남겨 둘 수 있는 업로드(열렸거나 아직 안 쓴 것) 수 — 저장 공간을 채우지 못하게 */
  heldPerUser: 10,
  /** TBD 가져오기 압축(Instagram)의 크기 한도 — routes/import-archive.ts와 같다 */
  archiveMaxBytes: 4 * 1024 * MB,
} as const;

/** 종류마다 크기 한도 (바이트). 값은 각 업로드 경로의 한도와 같아야 한다 — test/big-upload.test.ts가 같은 상수와 맞춰 본다:
 *  model = media-project-config MODEL_MAX_BYTES · video = lib/media MAX_VIDEO_BYTES · pdf = MAX_PDF_BYTES · audio = AUDIO_MAX_BYTES · image = MAX_IMAGE_BYTES.
 *  Workers에서는 받은 파일을 메모리에 올려 검사하므로(128MB) 한 파일 한도 100MB 안에서만 연다 — 그 위(Media 결과 보관 200MB 등)는 TBD */
export const UPLOAD_CLASSES = {
  model: { max: 64 * MB, ext: ['io', 'ldr', 'mpd', 'litor'] },
  video: { max: 100 * MB, ext: ['mp4', 'm4v', 'mov', 'webm'] },
  pdf: { max: 50 * MB, ext: ['pdf'] },
  audio: { max: 25 * MB, ext: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus'] },
  image: { max: 20 * MB, ext: ['jpg', 'jpeg', 'png', 'webp', 'gif'] },
  /** 가져오기 압축: 이 종류는 purpose가 import-archive일 때만 (그 가져오기의 자리로 곧장 간다) */
  archive: { max: BIG_UPLOAD.archiveMaxBytes, ext: ['zip'] },
} as const;
export type UploadClass = keyof typeof UPLOAD_CLASSES;

export const extOf = (name: string): string => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '');

/** 이름의 확장자로 종류를 정한다. 모르는 확장자면 null (조각으로 받지 않는다). purpose가 import-archive면 zip은 archive */
export function uploadClassOf(name: string, purpose?: 'import-archive'): UploadClass | null {
  const ext = extOf(name);
  if (purpose === 'import-archive') return ext === 'zip' ? 'archive' : null;
  for (const c of Object.keys(UPLOAD_CLASSES) as UploadClass[]) if (c !== 'archive' && (UPLOAD_CLASSES[c].ext as readonly string[]).includes(ext)) return c;
  return null;
}

/** 조각 개수 (마지막 조각은 남는 만큼) */
export const partCount = (size: number, partBytes: number = BIG_UPLOAD.partBytes): number => Math.max(1, Math.ceil(size / partBytes));
/** n번째 조각(1부터)이 가져야 하는 바이트 수 — 서버는 이 길이가 아니면 받지 않는다 (R2 규칙: 마지막 빼고 같다) */
export const partLength = (size: number, n: number, partBytes: number = BIG_UPLOAD.partBytes): number => Math.min(partBytes, size - (n - 1) * partBytes);

/** 파일 앞 바이트가 확장자와 맞는지 (ZIP · PDF · MP4/MOV · WebM). 다른 형식은 받는 쪽 코드가 각자 읽는다 — 여기서는 거르지 않는다 */
export function magicOk(name: string, head: Uint8Array): boolean {
  const ext = extOf(name);
  const at = (i: number, s: string) => s.split('').every((c, k) => head[i + k] === c.charCodeAt(0));
  if (ext === 'zip' || ext === 'io') return at(0, 'PK') && head[2] === 3 && head[3] === 4; // ZIP 로컬 파일 머리 (Studio .io도 ZIP)
  if (ext === 'pdf') return at(0, '%PDF-');
  if (ext === 'mp4' || ext === 'm4v') return at(4, 'ftyp');
  if (ext === 'mov') return ['ftyp', 'moov', 'mdat', 'wide', 'free'].some((box) => at(4, box)); // 옛 QuickTime은 ftyp 없이 시작한다
  if (ext === 'webm') return head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3;
  return true;
}
/** 앞 바이트를 몇 개 읽어야 위 검사가 되는지 */
export const MAGIC_BYTES = 16;

/** 액션 요청의 FormData 값에 들어가는 참조 (한 문자열). 서버가 읽어 파일처럼 바꿔 끼운다 */
export const UPLOAD_REF = /^lefa-upload:([0-9a-f]{32})$/;
export const uploadRef = (id: string) => `lefa-upload:${id}`;
