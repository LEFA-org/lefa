// 새 프로젝트 Setup의 "Logo (optional)" (ML-020 · 로고 자리): 사진 하나. 고를 때 같은 규칙(uploadKindOf)으로 보고, 만들 때 함께 보낸다 —
// 템플릿이 마지막 장면의 안전영역 오른쪽 위에 얹는다. 나중에 개요 · 편집기 Elements에서 바꿀 수 있다
import { Stamp, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { IconButton } from 'ultima-ds';
import { useT } from '@/lib/i18n';
import { UPLOAD_ACCEPT, UPLOAD_RULES, uploadKindOf } from '@api/lib/media-project-config';
import '@/styles/media-w1b.css';

export function LogoPick({ file, onChange }: { file: File | null; onChange: (f: File | null) => void }) {
  const t = useT(); const [error, setError] = useState<string | null>(null);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return (
    <fieldset className="lf-mwiz__set lf-mw1b-logo" data-testid="wizard-logo"><legend>{t('Logo (optional)')}</legend>
      {file && url ? (
        <span className="lf-row" style={{ gap: 8 }}>
          <img className="lf-mw1b-logo__img" src={url} alt="" />
          <span className="lf-clamp1" style={{ flex: 1 }}>{file.name}</span>
          <IconButton variant="ghost" size="sm" icon={<X size={14} />} aria-label={t('Remove {name}', { name: file.name })} onClick={() => onChange(null)} />
        </span>
      ) : (
        <label className="lf-mwiz__drop">
          <Stamp size={18} aria-hidden /><span>{t('Choose a logo')}</span>
          <input type="file" accept={UPLOAD_ACCEPT.image} className="lf-visually-hidden" data-testid="wizard-logo-input" onChange={(e) => {
            const f = e.currentTarget.files?.[0] ?? null; e.currentTarget.value = '';
            if (!f) return;
            const k = uploadKindOf(f, 'image');
            if (k.ok) { setError(null); onChange(f); } else setError(t(k.error, k.params));
          }} />
        </label>
      )}
      <span className="lf-caption">{t('A PNG with a see-through background works best. Up to {mb} MB. It shows in the last scene.', { mb: UPLOAD_RULES.image.maxMB })}</span>
      {error && <span className="lf-field-error" role="alert">{error}</span>}
    </fieldset>
  );
}
