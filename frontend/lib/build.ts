// S2 build labels/helpers. Each readiness check keeps its own vocabulary — there is no single
// "certified" state (PRD S2 §6).
import type { ReadinessCheck, ReadinessKind } from './types';

export type CheckTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

export const READINESS_ORDER: ReadinessKind[] = [
  'file_integrity', 'bom_accuracy', 'instructions_consistency', 'physical_build', 'rights_scope', 'purchase_availability',
];

export const READINESS_LABEL: Record<ReadinessKind, string> = {
  file_integrity: '파일 무결성',
  bom_accuracy: '부품표 일치',
  instructions_consistency: '설명서 단계 검증',
  physical_build: '실물 조립',
  rights_scope: '배포 권리',
  purchase_availability: '구매 가능성',
};

export const READINESS_HELP: Record<ReadinessKind, string> = {
  file_integrity: '올린 파일이 정상 처리되고 저장된 내용이 해시와 일치하는지',
  bom_accuracy: '같은 릴리즈의 모델에서 뽑은 부품·색·수량과 부품표가 같은지',
  instructions_consistency: '설명서 단계가 모델과 맞는지 (자동 검사 불가 시 미확인)',
  physical_build: '실제로 조립해 완성한 증빙이 있는지',
  rights_scope: '설명서를 배포해도 되는 권리가 승인됐는지',
  purchase_availability: '특정 지역·시점의 구매 가능성 스냅샷',
};

/** Human wording + tone for one check, given its kind/state/source. */
export function describeCheck(c: Pick<ReadinessCheck, 'kind' | 'state' | 'source' | 'reviewed'>): { text: string; tone: CheckTone } {
  switch (c.kind) {
    case 'file_integrity':
    case 'bom_accuracy':
      return c.state === 'pass' ? { text: '통과', tone: 'success' }
        : c.state === 'fail' ? { text: '실패', tone: 'danger' }
        : { text: '미확인', tone: 'neutral' };
    case 'instructions_consistency':
      return c.state === 'pass' ? { text: c.reviewed ? '통과 · 운영 검토' : '통과', tone: 'success' }
        : c.state === 'fail' ? { text: '불일치', tone: 'danger' }
        : { text: '검증되지 않음 — PDF 설명서는 자동 검사하지 않아요', tone: 'neutral' };
    case 'physical_build':
      if (c.state !== 'evidenced') return { text: '미검증', tone: 'neutral' };
      return c.reviewed || c.source === 'staff' ? { text: '운영 검토 완료', tone: 'success' } : { text: '창작자 자기신고', tone: 'info' };
    case 'rights_scope':
      return c.state === 'approved' ? { text: '승인됨', tone: 'success' }
        : c.state === 'review' ? { text: '검토 중', tone: 'warning' }
        : { text: '배포 불가', tone: 'danger' };
    case 'purchase_availability':
      return c.state === 'checked' ? { text: '확인됨 (스냅샷)', tone: 'info' }
        : c.state === 'stale' ? { text: '오래된 정보', tone: 'warning' }
        : { text: '미확인 · 현재 재고 보장 아님', tone: 'neutral' };
  }
}

export const PARSE_STATE_LABEL: Record<string, string> = {
  pending: '분석 대기', parsed: '분석 완료', failed: '분석 실패', unsupported: '자동 분석 미지원',
};

/** LDraw units → millimetres (1 LDU = 0.4 mm). */
export const lduToMm = (ldu: number) => Math.round(ldu * 0.4);

export const fmtBytes = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
