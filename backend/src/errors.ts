export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, 'bad_request', msg, details);
export const unauthorized = (msg = '로그인이 필요합니다.') => new HttpError(401, 'unauthorized', msg);
export const forbidden = (msg = '권한이 없습니다.') => new HttpError(403, 'forbidden', msg);
/** Also used for objects the actor may not see, so existence is not leaked. */
export const notFound = (msg = '찾을 수 없습니다.') => new HttpError(404, 'not_found', msg);
export const conflict = (msg: string) => new HttpError(409, 'conflict', msg);

// User-facing wording for guard-trigger messages (migrations/0002_state_rules.sql), matched by prefix.
const RULE_MESSAGES: Array<[string, string]> = [
  ['paid sale requires an approved rights record', '유료 판매는 유료 판매 범위가 승인된 권리 기록이 있어야 전환할 수 있습니다.'],
  ['paid sale requires an active creation', '공개 중인 작품만 유료 판매로 전환할 수 있습니다.'],
  ['creation is under moderation hold', '운영 조치 중인 작품은 수정할 수 없습니다.'],
  ['only moderators', '운영자만 할 수 있는 상태 변경입니다.'],
  ['release ', '제출된 릴리즈는 수정할 수 없습니다. 새 버전을 만들어 주세요.'],
  ['only draft releases can be deleted', '초안 릴리즈만 삭제할 수 있습니다.'],
  ['rights record is locked', '검토 중이거나 처리된 권리 기록은 수정할 수 없습니다.'],
  ['closing a case requires a decision note', '사건을 종결하려면 판단 의견을 남겨야 합니다.'],
  ['invalid_transition', '현재 상태에서는 그 상태로 바꿀 수 없습니다.'],
  ['paid listings need a release', '유료 판매는 아직 무료로 공개하지 않은 릴리즈(초안·검토 중)에만 걸 수 있어요. 새 버전을 만들어 주세요.'],
  ['listing terms are locked', '검토를 받은 판매 조건(가격·지역)은 바꿀 수 없어요. 판매를 멈추고 새 버전으로 다시 등록해 주세요.'],
  ['payment state changes only', '결제 상태는 결제대행사 확인으로만 바뀝니다.'],
  ['kit snapshot differs from the release BOM', '생산 BOM이 공개 릴리즈와 달라 창작자 승인이 먼저 필요해요.'],
  ['kit snapshot needs bag', '봉투별 설명서 쪽 범위가 필요해요.'],
  ['kit snapshot', '잠긴 생산 BOM은 바꿀 수 없어요. 새 스냅샷을 만들어 주세요.'],
  ['a pilot needs an order limit', '시범 판매에는 주문 수 한도가 필요해요.'],
  ['kit terms are locked', '판매를 시작한 키트의 가격·구성은 바꿀 수 없어요.'],
  ['shipped needs carrier', '발송 처리에는 택배사와 송장 번호가 필요해요.'],
];
const REQUIREMENT_LABEL: Record<string, string> = {
  instructions: '설명서', bom: '부품표', file_integrity: '파일 무결성 검사 통과',
  'rights:instructions_distribution': '설명서 배포 권리 승인', creation_not_active: '작품 공개 상태',
};
const ruleMessage = (msg: string) => {
  const kit = /^kit requirements missing: (.+)$/.exec(msg);
  if (kit) return `키트 판매 조건이 부족합니다: ${kit[1]}`;
  const listing = /^listing requirements missing: (.+)$/.exec(msg);
  if (listing) return `판매 조건이 부족합니다: ${listing[1]}`;
  const req = /^release requirements missing: (.+)$/.exec(msg);
  if (req) return `릴리즈 조건이 부족합니다: ${req[1]!.split(', ').map((k) => REQUIREMENT_LABEL[k] ?? k).join(', ')}`;
  return RULE_MESSAGES.find(([p]) => msg.startsWith(p))?.[1] ?? msg;
};

/** Maps Postgres errors raised by constraints / guard triggers / RLS to HTTP errors. */
export function fromPgError(err: unknown): HttpError | null {
  const e = err as { code?: string; message?: string; constraint?: string };
  if (!e || typeof e.code !== 'string') return null;
  const raw = e.message ?? 'database error';
  const msg = ruleMessage(raw);
  switch (e.code) {
    case 'P0001':
      return raw.startsWith('invalid_transition') ? new HttpError(409, 'invalid_transition', msg) : new HttpError(409, 'conflict', msg);
    case '42501': // insufficient_privilege, including RLS WITH CHECK violations
      return new HttpError(403, 'forbidden', raw.startsWith('new row violates row-level security') ? '권한이 없습니다.' : msg);
    case '23505':
      return new HttpError(409, 'duplicate', '이미 사용 중인 값입니다. (예: 같은 버전 번호나 주소)', { constraint: e.constraint });
    case '23514':
      return new HttpError(422, 'rule_violation', msg === raw ? '입력값이 규칙에 맞지 않습니다.' : msg, { constraint: e.constraint });
    case '23503':
      return new HttpError(422, 'invalid_reference', msg, { constraint: e.constraint });
    case '22P02':
      return new HttpError(400, 'bad_request', 'invalid identifier');
    default:
      return null;
  }
}
