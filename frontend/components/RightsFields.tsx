'use client';
import { Field, Input, Select, Textarea, UploadWidget } from '@lefa/ui';
import { RIGHTS_TYPE_LABEL, SCOPE_LABEL, SCOPES } from '@/lib/labels';

export interface RightsDraft {
  rightsType: string;
  ipHolder: string;
  scope: Record<string, boolean>;
  declaration: string;
  evidenceAssetId: string | null;
  evidenceName?: string;
}

export const emptyRights = (): RightsDraft => ({
  rightsType: 'original', ipHolder: '', declaration: '', evidenceAssetId: null,
  scope: { photo_display: true, model_publish: true, instructions_distribution: false, paid_sale: false, physical_kit: false },
});

/** Rights declaration inputs shared by the upload wizard and the Studio editor. */
export function RightsFields({ value, onChange }: { value: RightsDraft; onChange: (v: RightsDraft) => void }) {
  const set = (patch: Partial<RightsDraft>) => onChange({ ...value, ...patch });
  return (
    <>
      <Field label="작품의 권리 유형">
        {(id) => (
          <Select id={id} value={value.rightsType} onChange={(e) => set({ rightsType: e.target.value })}>
            {Object.entries(RIGHTS_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}
      </Field>
      {value.rightsType !== 'original' && (
        <Field label="원저작자 / 권리자 / 공동 창작자" hint="예: 원작 IP 보유 회사, 라이선스 제공자, 공동 창작자 이름">
          {(id, d) => <Input id={id} aria-describedby={d} value={value.ipHolder} maxLength={200} onChange={(e) => set({ ipHolder: e.target.value })} />}
        </Field>
      )}
      <fieldset className="scope-grid">
        <legend>허락받았거나 보유한 이용 범위 (각각 따로 판단해요)</legend>
        {SCOPES.map((s) => (
          <label key={s} className="lefa-checkbox">
            <input type="checkbox" checked={!!value.scope[s]} onChange={(e) => set({ scope: { ...value.scope, [s]: e.target.checked } })} />
            {SCOPE_LABEL[s]}
          </label>
        ))}
      </fieldset>
      <Field label="권리 설명" hint="오리지널 여부, 참고한 원작, 받은 허락의 범위·기간 등을 적어 주세요.">
        {(id, d) => <Textarea id={id} aria-describedby={d} value={value.declaration} maxLength={4000} onChange={(e) => set({ declaration: e.target.value })} />}
      </Field>
      <div className="lefa-field">
        <span className="lefa-field__label">증빙 파일 (선택)</span>
        <span className="lefa-field__hint">계약서·허락 메일 등. 비공개로 저장되며 본인과 운영 검토자만 볼 수 있어요. (JPG/PNG/WebP/PDF)</span>
        <UploadWidget purpose="rights_evidence" visibility="private" label="증빙 파일 선택"
          onUploaded={(a) => set({ evidenceAssetId: a.id, evidenceName: a.filename })} />
        {value.evidenceName && <span className="lefa-field__hint">첨부됨: {value.evidenceName}</span>}
      </div>
    </>
  );
}

export const rightsBody = (r: RightsDraft) => ({
  rightsType: r.rightsType,
  ipHolder: r.rightsType === 'original' ? '' : r.ipHolder,
  scope: Object.fromEntries(SCOPES.map((s) => [s, !!r.scope[s]])),
  declaration: r.declaration,
  evidenceAssetId: r.evidenceAssetId,
});
