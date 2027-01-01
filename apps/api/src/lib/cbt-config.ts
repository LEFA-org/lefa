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
  phaseSettleMs: 600_000, // TBD 단계가 바뀐 뒤 이만큼은 요청마다 이력의 마지막 행을 다시 본다 (배포가 겹치는 동안 옛 버전이 옛 단계를 적을 수 있다)
};

/** 새 대기 신청을 받는가: CBT이고 보관 기간 · 문의처가 정해졌을 때만 (설정 오류 CLOSED · OBT · RELEASE는 닫힘) */
export const waitlistOpen = (p: Phase, c: Pick<typeof CBT_CONFIG, 'retentionDays' | 'contact'> = CBT_CONFIG): boolean => p === 'CBT' && !!c.retentionDays && !!c.contact.trim();
