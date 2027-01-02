// CBT · OBT 사전 신청의 설정 (계약 §3.3). 숫자 · 문구는 모두 TBD — 주인이 정하면 여기만 고친다
import type { Phase } from './service-phase';

export const CBT_CONFIG = {
  retentionDays: 180 as number | null, // 대기자 보관 기간, 동의한 날부터 (주인 2027-01-01). 비우면 신청이 닫힌다
  contact: 'support@lefa.pics', // 문의처. 비우면 신청이 닫힌다
  consentVersion: '2027-01-01.2', // 고지 문구를 바꾸면 올린다
  openDate: null as string | null, // OBT 개방일은 정해지지 않았다 (화면에 날짜 · 카운트다운 없음)
  privacyPath: '/privacy',
  confirmTokenHours: 24, // TBD 재신청 확인 링크
  perIp: [5, 3_600_000] as const, // TBD 신청 · 관리 링크: 한 IP
  perEmail: [3, 86_400_000] as const, // TBD 한 메일 (넘으면 메일만 보내지 않는다)
  sendBatchSize: 50, // TBD
  sendIntervalMs: 1_000, // TBD 묶음 사이
  sendGapMs: 500, // TBD 메일 한 통과 다음 통 사이 (제공자의 초당 한도)
  staleSendingMinutes: 10, // TBD 이보다 오래 'sending'이면 unknown
  publicPhotosMax: 8, // TBD 공개 승인에 고를 수 있는 사진 수
  // ── CBT 참여 신청 (0081). 숫자 · 문구는 모두 TBD — 주인이 정하면 여기만 고친다. 새 신청은 CBT_APPLY_ENABLED=1일 때만 받는다 (처리방침을 고치기 전에는 운영에서 닫아 둔다)
  applyRetentionDays: 180 as number | null, // TBD (임시값) 신청 보관 기간 (신청 · 결정한 날부터). 비우면 신청이 닫힌다
  applyNoteMax: 300, // TBD (임시값) 신청 메모의 글자 수
  applyLinkDays: 30, // TBD 신청 상태 · 철회 링크가 열리는 기간
  applyPendingMax: 500, // TBD 처리를 기다리는 신청이 이만큼이면 새 신청을 받지 않는다
  applyPerIp: [5, 3_600_000] as const, // TBD 신청: 한 IP
  applyPerEmail: [3, 86_400_000] as const, // TBD 신청: 한 메일
  applyListMax: 200, // 운영 목록 한 번에 보이는 줄 수
  phaseSettleMs: 600_000, // TBD 단계가 바뀐 뒤 이만큼은 요청마다 이력의 마지막 행을 다시 본다 (배포가 겹치는 동안 옛 버전이 옛 단계를 적을 수 있다)
};

/** 새 대기 신청을 받는가: CBT이고 보관 기간 · 문의처가 정해졌을 때만 (설정 오류 CLOSED · OBT · RELEASE는 닫힘) */
export const waitlistOpen = (p: Phase, c: Pick<typeof CBT_CONFIG, 'retentionDays' | 'contact'> = CBT_CONFIG): boolean => p === 'CBT' && !!c.retentionDays && !!c.contact.trim();

/** CBT 참여 신청을 받는가: CBT이고 보관 기간 · 문의처가 정해졌을 때 (스위치는 cbtApplyOn이 따로 본다) */
export const applyOpen = (p: Phase, c: Pick<typeof CBT_CONFIG, 'applyRetentionDays' | 'contact'> = CBT_CONFIG): boolean => p === 'CBT' && !!c.applyRetentionDays && !!c.contact.trim();
/** 기능 스위치: 새 CBT 참여 신청 액션 · 화면 데이터. 기본 꺼짐 — 처리방침에 이 신청의 수집 항목 · 보관 기간을 적은 뒤에 켠다 */
export const cbtApplyOn = () => process.env.CBT_APPLY_ENABLED === '1';
