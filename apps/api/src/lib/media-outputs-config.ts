// Media Lab 결과를 계정에 보관하는 한도 (ML-027 · API-10 · D-07). 숫자는 모두 여기 — 웹도 이 파일을 그대로 읽는다(DB · node 모듈 없음).
// 기본은 "만든 기기에만"(media-config keepDays · lib/media/store)이고, 주인이 "Save to my account"를 누른 것만 서버에 올린다.
// "TBD"가 붙은 값은 아직 사람이 정하지 않은 권장값이다 (보관 일수 · 저장 비용 · 한도는 owner 결정). 정해지면 이 파일만 바꾼다.
// 배포 · E2E에서 바꿀 때는 env(MEDIA_OUTPUTS_*)로 — 서버가 lib/media-outputs.ts outputLimits()에서 읽는다

export const MB = 1024 * 1024;

export const OUTPUTS_CONFIG = {
  /** 파일 하나의 최대 크기. TBD (권장 200 MB — 1080p 영상 1분이 대개 이 안) */
  maxFileBytes: 200 * MB,
  /** 한 사람이 보관하는 전체 크기. TBD (권장 1 GB) */
  maxTotalBytes: 1024 * MB,
  /** 한 사람이 보관하는 파일 수. TBD */
  maxCount: 100,
  /** 올린 날부터 보관하는 날수 — 지나면 워커가 지운다. 주인은 먼저 지울 수 있다 ("extend"는 아직 없다). TBD (권장 30일) */
  keepDays: 30,
  /** 올리기 횟수: 한 사람이 이 시간 안에 (rate_hits). TBD */
  uploadsPerWindow: 20,
  uploadWindowMs: 3_600_000,
} as const;

export type OutputLimits = { maxFileBytes: number; maxTotalBytes: number; maxCount: number; keepDays: number; uploadsPerWindow: number; uploadWindowMs: number };

/** 보관 기한: 올린 시각 + keepDays */
export const expiresAtFrom = (createdAt: Date, keepDays: number): Date => new Date(createdAt.getTime() + keepDays * 86_400_000);

/** 남은 날수 (올림 — 오늘 안에 끝나도 1, 지났으면 0) */
export const daysLeft = (expiresAt: Date | string, now = Date.now()): number => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000));

/** 쓴 만큼 · 남은 만큼 */
export type OutputSpace = { usedBytes: number; count: number; maxTotalBytes: number; maxFileBytes: number; maxCount: number; keepDays: number };
export const remainingBytes = (s: Pick<OutputSpace, 'usedBytes' | 'maxTotalBytes'>) => Math.max(0, s.maxTotalBytes - s.usedBytes);

export type OutputRefusal = { code: 'too_large' | 'quota' | 'count'; error: string };
/** 이 파일을 더 올릴 수 있는지 (순수 — 단위 테스트). 안 되면 화면에 그대로 보일 문장 */
export function outputRefusal(bytes: number, s: OutputSpace): OutputRefusal | null {
  if (bytes > s.maxFileBytes) return { code: 'too_large', error: 'This file is larger than {max}, so it can’t be saved to your account. Download it instead.' };
  if (s.count >= s.maxCount) return { code: 'count', error: 'You’ve saved {count} files, which is the most you can keep. Delete one from your account first.' };
  if (s.usedBytes + bytes > s.maxTotalBytes) return { code: 'quota', error: 'Your account storage is full. {left} left, and this file is {size}. Delete a saved file first.' };
  return null;
}

/** 받을 때의 파일 이름: 작품 · 프로젝트 이름-비율.확장자 (ASCII만 — Content-Disposition에 그대로 쓴다). 웹의 이 기기 내려받기(lib/media/store fileName)도 같은 것 */
export const mediaFileName = (title: string, aspect: string, format: string) =>
  `${title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'lefa-media'}-${aspect.replace(':', 'x')}.${format}`;

/** "1.4 MB" · "200 MB" · "1 GB" */
export function sizeLabel(n: number): string {
  if (n >= 1024 * MB) return `${Math.round((n / 1024 / MB) * 10) / 10} GB`;
  if (n >= MB) return `${Math.round((n / MB) * 10) / 10} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}
