// 브랜드 프리셋 (ML-105 · IA-14): My Media › Brand 화면(목록 · 만들기 · 고치기 · 지우기)과 새 프로젝트 마지막 단계의 "Use brand".
// 이름 · 로고(사진 하나 — 프로젝트 로고와 같은 확인) · 색 1 ~ 3개 · 글자 모양(앱에 든 글꼴만) · 손잡이 · 끝맺는 말. 미리보기는 내보내기와 같은 글꼴 · 색
import { Pencil, Plus, Stamp, Trash2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Button, Dialog, Field, IconButton, Input, NativeSelect, useToast } from '@/ui';
import { createMediaBrand, deleteMediaBrand, updateMediaBrand } from '@/actions/media-brands';
import Link from '@/components/Link';
import { BrandSwatches } from '@/components/media/BrandApply';
import { useT, type T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import type { BrandPreset } from '@api/lib/media-brands';
import { BRAND_ALIGNS, BRAND_FONTS, BRAND_FONT_NAME, BRAND_LIMITS, BRAND_WEIGHTS, DEFAULT_BRAND, brandColor, type BrandAlign, type BrandData, type BrandWeight } from '@api/lib/media-scene/brand-data';
import { UPLOAD_ACCEPT, UPLOAD_RULES, uploadKindOf } from '@api/lib/media-project-config';
import '@/styles/media-w3a.css';

const WEIGHT: Record<BrandWeight, string> = { 400: 'Regular', 500: 'Medium', 700: 'Bold' };
const ALIGN: Record<BrandAlign, string> = { left: 'Left', center: 'Centre', right: 'Right' };
const COLOR_USE = ['Titles', 'Second line', 'Closing line'] as const;
const FONT_STACK = '"Wanted Sans Variable", "Wanted Sans", system-ui, -apple-system, sans-serif';
/** 새 프리셋의 처음 색 (밝은 글자 · 노랑 · 벽돌색 — 편집기 글자 색 목록에서) */
const START: BrandData = { ...DEFAULT_BRAND, colors: ['#ffffff', '#f2c94c'] };

/** 프리셋 하나의 모습: 어두운 9:16 화면에 제목 · 둘째 줄 · 끝맺는 말 · 손잡이 · 로고 (내보내기와 같은 글꼴) */
export function BrandPreview({ data, logo, small }: { data: BrandData; logo: string | null; small?: boolean }) {
  const t = useT();
  return (
    <div className="lf-mw3a-preview" data-small={small || undefined} style={{ fontFamily: FONT_STACK, textAlign: data.align }} aria-hidden>
      {logo && <img className="lf-mw3a-preview__logo" src={logo} alt="" />}
      <div className="lf-mw3a-preview__top">
        {data.outro && <span style={{ color: brandColor(data, 'outro'), fontWeight: data.titleWeight }}>{data.outro}</span>}
        {data.handle && <span className="lf-mw3a-preview__handle" style={{ color: brandColor(data, 'body'), fontWeight: data.bodyWeight }}>{data.handle}</span>}
      </div>
      <div className="lf-mw3a-preview__bottom">
        <b style={{ color: brandColor(data, 'title'), fontWeight: data.titleWeight }}>{t('Your work name')}</b>
        <span style={{ color: brandColor(data, 'body'), fontWeight: data.bodyWeight }}>{t('by {name}', { name: t('your name') })}</span>
      </div>
    </div>
  );
}

/** "3 colours · Bold titles" */
const summary = (t: T, d: BrandData) => [t.plural(d.colors.length, 'colour'), t('{weight} titles', { weight: t(WEIGHT[d.titleWeight]) }), d.handle].filter(Boolean).join(' · ');

/** 새 프로젝트 마지막 단계 "Use brand" (없음 · 내 프리셋) */
export function BrandPick({ brands, value, onChange, logoPicked }: { brands: BrandPreset[]; value: string; onChange: (id: string) => void; logoPicked: boolean }) {
  const t = useT();
  const picked = brands.find((b) => b.id === value);
  return (
    <fieldset className="lf-mwiz__set lf-mw3a-pick" data-testid="wizard-brand"><legend>{t('Use brand')}</legend>
      {brands.length ? (
        <div className="lf-mw3a-pick__list" role="radiogroup" aria-label={t('Use brand')}>
          {[{ id: '', name: t('None') } as const, ...brands].map((b) => (
            <label key={b.id} className="lf-mw3a-pick__row" data-on={value === b.id || undefined}>
              <input type="radio" name="mv2-brand" className="lf-visually-hidden" value={b.id} checked={value === b.id} onChange={() => onChange(b.id)} />
              {'data' in b ? <BrandSwatches colors={b.data.colors} /> : null}
              <span className="lf-clamp1">{b.name}</span>
            </label>
          ))}
        </div>
      ) : null}
      <span className="lf-caption">
        {picked ? (picked.logo && logoPicked ? t('Uses its colours, text style and closing line. Your logo above is used instead of the brand logo.') : t('Uses its colours, text style, logo and closing line. You can change them in the editor.'))
          : brands.length ? t('Saved looks you can reuse across videos.') : <>{t('Save your logo, colours and closing line once, then use them in every video.')} <Link href="/studio/media/brands">{t('Make a brand preset')}</Link></>}
      </span>
    </fieldset>
  );
}

type Draft = { id: string | null; name: string; data: BrandData; logoUrl: string | null; file: File | null; removeLogo: boolean };
const draftOf = (b: BrandPreset | null): Draft => (b
  ? { id: b.id, name: b.name, data: { ...b.data, colors: [...b.data.colors] }, logoUrl: b.logo?.url ?? null, file: null, removeLogo: false }
  : { id: null, name: '', data: { ...START, colors: [...START.colors] }, logoUrl: null, file: null, removeLogo: false });

/** My Media › Brand: 목록 + 만들기 · 고치기(같은 칸) + 지우기 확인 */
export function BrandPresets({ presets, limit }: { presets: BrandPreset[]; limit: number }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [gone, setGone] = useState<BrandPreset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const full = presets.length >= limit;
  const remove = async () => {
    if (!gone) return;
    setDeleting(true);
    try {
      const r = await deleteMediaBrand(gone.id);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
      toast({ title: t('Deleted {name}', { name: gone.name }), tone: 'success' });
      setGone(null); router.refresh();
    } finally { setDeleting(false); }
  };
  return (
    <div className="lf-stack lf-mw3a" data-testid="brand-presets">
      <div className="lf-row lf-row--between lf-row--wrap">
        <p className="lf-muted" style={{ margin: 0 }}>{t('Save your logo, colours and closing line once, then use them in every video.')}</p>
        {!draft && <Button variant="primary" leadingIcon={<Plus size={16} />} disabled={full} onClick={() => setDraft(draftOf(null))} data-testid="brand-new">{t('New brand preset')}</Button>}
      </div>
      {full && !draft && <p className="lf-caption" role="note">{t('You can keep up to {n} brand presets. Delete one to add another.', { n: limit })}</p>}
      {draft && <BrandEditor key={draft.id ?? 'new'} start={draft} limit={limit} onClose={() => setDraft(null)} />}
      {presets.length ? (
        <ul className="lf-mw3a-list" aria-label={t('Your brand presets')}>
          {presets.map((b) => (
            <li key={b.id} className="lf-mw3a-card" data-testid="brand-card">
              <BrandPreview data={b.data} logo={b.logo?.url ?? null} small />
              <div className="lf-mw3a-card__body">
                <b className="lf-clamp1">{b.name}</b>
                <span className="lf-caption lf-row" style={{ gap: 6 }}><BrandSwatches colors={b.data.colors} />{summary(t, b.data)}</span>
                <span className="lf-row" style={{ gap: 4 }}>
                  <IconButton variant="ghost" size="md" icon={<Pencil size={16} />} aria-label={t('Edit {name}', { name: b.name })} onClick={() => setDraft(draftOf(b))} />
                  <IconButton variant="ghost" size="md" icon={<Trash2 size={16} />} aria-label={t('Delete {name}', { name: b.name })} onClick={() => setGone(b)} />
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : !draft && (
        <section className="lf-panel lf-stack lf-mempty">
          <h2 className="lf-h2">{t('No brand presets yet')}</h2>
          <p className="lf-muted">{t('A brand preset keeps your logo, colours, text style and closing line. Apply it in the editor or when you start a project.')}</p>
        </section>
      )}
      {gone && (
        <Dialog open onOpenChange={(o) => { if (!o) setGone(null); }} size="sm" title={t('Delete {name}?', { name: gone.name })} closeLabel={t('Close')}
          description={t('Projects that already use it keep their look and logo.')}
          footer={<><Button variant="secondary" onClick={() => setGone(null)}>{t('Cancel')}</Button><Button variant="danger" loading={deleting} onClick={() => void remove()} data-testid="brand-delete-confirm">{t('Delete')}</Button></>}>
          <span />
        </Dialog>
      )}
    </div>
  );
}

/** 만들기 · 고치기 칸 (같은 모양). 저장하면 목록을 다시 읽는다 */
function BrandEditor({ start, limit, onClose }: { start: Draft; limit: number; onClose: () => void }) {
  const t = useT(); const uid = useId(); const router = useRouter(); const { toast } = useToast();
  const [d, setD] = useState<Draft>(start);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const fileUrl = useMemo(() => (d.file ? URL.createObjectURL(d.file) : null), [d.file]);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);
  const logo = fileUrl ?? (d.removeLogo ? null : d.logoUrl);
  const set = (patch: Partial<BrandData>) => setD((x) => ({ ...x, data: { ...x.data, ...patch } }));
  const id = (k: string) => `${uid}-${k}`;

  const save = async () => {
    if (busy) return;
    setBusy(true); setErrors({});
    try {
      const input = { name: d.name, data: { ...d.data, handle: d.data.handle?.trim() || null, outro: d.data.outro?.trim() || null }, ...(d.removeLogo && !d.file ? { logo: 'remove' } : {}) };
      let form: FormData | null = null;
      if (d.file) { form = new FormData(); form.append('logo', d.file); }
      const r = d.id ? await updateMediaBrand(d.id, input, form) : await createMediaBrand(input, form);
      if ('error' in r) {
        const msg = t(r.error, { n: limit });
        if (r.field) setErrors({ [r.field]: msg }); else toast({ title: msg, tone: 'danger' });
        return;
      }
      toast({ title: d.id ? t('Brand preset saved') : t('Brand preset made'), tone: 'success' });
      onClose(); router.refresh();
    } catch { toast({ title: t('Something went wrong.'), tone: 'danger' }); }
    finally { setBusy(false); }
  };

  return (
    <section className="lf-panel lf-mw3a-editor" aria-labelledby={id('h')} data-testid="brand-editor">
      <h2 id={id('h')} className="lf-h2">{d.id ? t('Edit brand preset') : t('New brand preset')}</h2>
      <div className="lf-mw3a-editor__grid">
        <div className="lf-stack" style={{ gap: 16 }}>
          <Field label={t('Name')} error={errors.name}>
            <Input value={d.name} maxLength={BRAND_LIMITS.nameMax} onChange={(e) => { const v = e.currentTarget.value; setD((x) => ({ ...x, name: v })); }} data-testid="brand-name" />
          </Field>

          <fieldset className="lf-mw3a-set"><legend>{t('Logo')}</legend>
            {logo ? (
              <span className="lf-row" style={{ gap: 8 }}>
                <img className="lf-mw3a-logo" src={logo} alt="" />
                <span className="lf-clamp1" style={{ flex: 1 }}>{d.file?.name ?? t('Current logo')}</span>
                <IconButton variant="ghost" size="md" icon={<X size={16} />} aria-label={t('Remove the logo')} onClick={() => setD((x) => ({ ...x, file: null, removeLogo: true }))} />
              </span>
            ) : (
              <label className="lf-mwiz__drop">
                <Stamp size={18} aria-hidden /><span>{t('Choose a logo')}</span>
                <input type="file" accept={UPLOAD_ACCEPT.image} className="lf-visually-hidden" data-testid="brand-logo-input" onChange={(e) => {
                  const f = e.currentTarget.files?.[0] ?? null; e.currentTarget.value = '';
                  if (!f) return;
                  const k = uploadKindOf(f, 'image');
                  if (k.ok) { setErrors((x) => ({ ...x, logo: undefined })); setD((x) => ({ ...x, file: f, removeLogo: false })); } else setErrors((x) => ({ ...x, logo: t(k.error, k.params) }));
                }} />
              </label>
            )}
            <span className="lf-caption">{t('A PNG with a see-through background works best. Up to {mb} MB.', { mb: UPLOAD_RULES.image.maxMB })}</span>
            {errors.logo && <span className="lf-field-error" role="alert">{errors.logo}</span>}
          </fieldset>

          <fieldset className="lf-mw3a-set"><legend>{t('Colours')}</legend>
            <ul className="lf-mw3a-colors">
              {d.data.colors.map((c, i) => (
                <li key={i}>
                  <input type="color" id={id(`c${i}`)} value={c} onChange={(e) => { const v = e.currentTarget.value; set({ colors: d.data.colors.map((x, j) => (j === i ? v : x)) }); }} data-testid={`brand-color-${i}`} />
                  <label htmlFor={id(`c${i}`)}><b>{t(COLOR_USE[i]!)}</b><span className="lf-caption">{c}</span></label>
                  {i > 0 && <IconButton variant="ghost" size="md" icon={<X size={16} />} aria-label={t('Remove colour {n}', { n: i + 1 })} onClick={() => set({ colors: d.data.colors.filter((_, j) => j !== i) })} />}
                </li>
              ))}
            </ul>
            {d.data.colors.length < BRAND_LIMITS.colorsMax && (
              <Button size="sm" variant="ghost" leadingIcon={<Plus size={14} />} onClick={() => set({ colors: [...d.data.colors, d.data.colors.length === 1 ? '#f2c94c' : '#e5674f'] })}>{t('Add a colour')}</Button>
            )}
            {errors.colors && <span className="lf-field-error" role="alert">{errors.colors}</span>}
          </fieldset>

          <fieldset className="lf-mw3a-set"><legend>{t('Text style')}</legend>
            <div className="lf-mw3a-style">
              <Field label={t('Font')} helper={t('Only fonts that look the same in the preview and the exported file.')} error={errors.font}>
                <NativeSelect value={d.data.font} onChange={(e) => set({ font: e.currentTarget.value as BrandData['font'] })}>
                  {BRAND_FONTS.map((f) => <option key={f} value={f}>{BRAND_FONT_NAME[f]}</option>)}
                </NativeSelect>
              </Field>
              <Field label={t('Titles')}>
                <NativeSelect value={String(d.data.titleWeight)} onChange={(e) => set({ titleWeight: Number(e.currentTarget.value) as BrandWeight })} data-testid="brand-title-weight">
                  {BRAND_WEIGHTS.map((w) => <option key={w} value={String(w)}>{t(WEIGHT[w])}</option>)}
                </NativeSelect>
              </Field>
              <Field label={t('Other text')}>
                <NativeSelect value={String(d.data.bodyWeight)} onChange={(e) => set({ bodyWeight: Number(e.currentTarget.value) as BrandWeight })}>
                  {BRAND_WEIGHTS.map((w) => <option key={w} value={String(w)}>{t(WEIGHT[w])}</option>)}
                </NativeSelect>
              </Field>
              <Field label={t('Line up')}>
                <NativeSelect value={d.data.align} onChange={(e) => set({ align: e.currentTarget.value as BrandAlign })}>
                  {BRAND_ALIGNS.map((a) => <option key={a} value={a}>{t(ALIGN[a])}</option>)}
                </NativeSelect>
              </Field>
            </div>
          </fieldset>

          <Field label={t('Handle or credit line')} optional helper={t('Shown small at the end, like @yourname.')} error={errors.handle}>
            <Input value={d.data.handle ?? ''} maxLength={BRAND_LIMITS.handleMax} onChange={(e) => set({ handle: e.currentTarget.value })} data-testid="brand-handle" />
          </Field>
          <Field label={t('Default closing line')} optional helper={t('Fills the closing line of every video you use this brand on. You can change it in each video.')} error={errors.outro}>
            <Input value={d.data.outro ?? ''} maxLength={BRAND_LIMITS.outroMax} onChange={(e) => set({ outro: e.currentTarget.value })} data-testid="brand-outro" />
          </Field>
        </div>
        <div className="lf-stack lf-mw3a-editor__preview">
          <b>{t('Preview')}</b>
          <BrandPreview data={d.data} logo={logo} />
          <span className="lf-caption">{t('The last scene of a video with this brand.')}</span>
        </div>
      </div>
      <div className="lf-mw3a-editor__bar">
        <Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>
        <Button variant="primary" loading={busy} disabled={!d.name.trim()} onClick={() => void save()} data-testid="brand-save">{t('Save brand preset')}</Button>
      </div>
    </section>
  );
}
