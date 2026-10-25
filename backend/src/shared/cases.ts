// Report-case and rights-record views shared by user and staff endpoints.

/** Public-facing status wording (internal notes are never exposed to reporters). */
export const CASE_STATUS_LABEL: Record<string, string> = {
  open: '접수됨',
  in_review: '검토 중',
  temporary_action: '임시 조치 중',
  awaiting_response: '당사자 소명 대기',
  resolved_restored: '처리 완료 (복원)',
  resolved_removed: '처리 완료 (삭제)',
  dismissed: '처리 완료 (조치 없음)',
};

export function camel(r: Record<string, any>): Record<string, any> {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v]));
}

export function mapRights(r: Record<string, any>) {
  return {
    id: r.id, creationId: r.creation_id, rightsType: r.rights_type, scope: r.scope_json, ipHolder: r.ip_holder,
    territory: r.territory, validUntil: r.valid_until, evidenceAssetId: r.evidence_asset_id,
    declaration: r.declaration, reviewState: r.review_state, reviewNote: r.review_note,
    reviewedAt: r.reviewed_at, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}
