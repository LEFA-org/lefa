// 프로젝트에 사진 · 영상 · 음원 · 로고 더하기 (ML-004 · API-04 · N4.4d): 개요 "Add files", 편집기 Media 서랍 "Upload", Elements "Add a logo", Quick "+", Audio 패널 "Add a music file"이 같이 쓴다.
// 고르면 바로 같은 규칙으로 보고(안 되는 파일은 이유를 알리고 뺀다), 보내는 동안 진행 막대, 끝나면 화면을 다시 읽는다. 서버가 파일 머리 · 수 한도 · 횟수 한도를 다시 본다
import { Plus, Upload } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button, Progress, useToast } from 'ultima-ds';
import type * as M from '@api/actions/media-projects';
import { PHOTOS_MAX, VISUAL_KINDS, assetsFullN, uploadAccept, type UploadKind } from '@api/lib/media-project-config';
import { HEVC_NOTICE, groupRefusals } from '@api/lib/media-physical-config';
import type { AddedAsset } from '@api/lib/media-projects';
import { useT } from '@/lib/i18n';
import { rpcUpload, sortFiles, uploadForm } from '@/lib/media/upload';
import { useRouter } from '@/lib/navigation';
import '@/styles/media-w1b.css';

type AddResult = Awaited<ReturnType<typeof M.addMediaProjectAssets>>;

/** 올리기 상태와 동작. only: 받는 종류 (기본은 장면이 될 사진 · 영상). onAdded: 더한 파일 (장면에 놓기 등) — 끝나면 화면을 다시 읽는다 */
export function useAssetUpload(projectId: string, o: { only?: UploadKind | readonly UploadKind[]; logo?: boolean; onAdded?: (added: AddedAsset[]) => void } = {}) {
  const t = useT(); const { toast } = useToast(); const router = useRouter();
  const [pct, setPct] = useState<number | null>(null); const [count, setCount] = useState(0);
  const upload = async (files: File[]) => {
    if (!files.length || pct !== null) return;
    const { ok, refused } = sortFiles(files, o.logo ? 'image' : o.only ?? VISUAL_KINDS);
    for (const r of groupRefusals(refused)) toast({ title: t(r.error, r.params), tone: 'danger' }); // 같은 이유(HEIC 여럿 등)는 한 번만
    if (!ok.length) return;
    if (ok.length > PHOTOS_MAX) { toast({ title: t('Add up to {n} files at a time.', { n: PHOTOS_MAX }), tone: 'danger' }); return; }
    setPct(0); setCount(ok.length);
    try {
      const { form, refused: unplayable } = await uploadForm(o.logo ? ok.slice(0, 1) : ok, o.logo ? 'logo' : undefined);
      for (const r of unplayable) toast({ title: t(r.error, r.params), tone: 'danger' });
      if (!form) return;
      const r = await rpcUpload<AddResult>('media-projects', 'addMediaProjectAssets', [projectId, form], (f) => setPct(Math.round(f * 100)));
      if ('error' in r) { toast({ title: t(r.error, { n: assetsFullN(r.error) ?? PHOTOS_MAX }), tone: 'danger' }); return; }
      if (r.warnings.length) toast({ title: t('Some files couldn’t be added'), description: r.warnings.join(' '), tone: 'info' });
      if (r.hevc?.length) toast({ title: t(HEVC_NOTICE, { name: r.hevc.join(', ') }), tone: 'info' });
      toast({ title: o.logo ? t('Logo added') : t('{n} added', { n: t.plural(r.added.length, 'file') }), tone: 'success' });
      o.onAdded?.(r.added);
      router.refresh();
    } catch (e) {
      toast({ title: t(e instanceof Error ? e.message : 'Something went wrong.'), tone: 'danger' });
    } finally { setPct(null); setCount(0); }
  };
  return { upload, busy: pct !== null, pct, count };
}

/** 파일 고르기 단추 + 보내는 동안 진행 막대 (aria-live) */
export function AssetUploadButton({ projectId, label, only, logo, onAdded, size = 'sm', variant = 'secondary', icon, testId, compactPlus }: {
  projectId: string; label: string; only?: UploadKind | readonly UploadKind[]; logo?: boolean; onAdded?: (added: AddedAsset[]) => void;
  size?: 'sm' | 'md'; variant?: 'primary' | 'secondary' | 'ghost'; icon?: ReactNode; testId?: string;
  /** Quick의 "+" 칸 (MLQ01): 단추 대신 사진 줄 끝의 정사각형 */
  compactPlus?: boolean;
}) {
  const t = useT(); const input = useRef<HTMLInputElement>(null);
  const up = useAssetUpload(projectId, { ...(only ? { only } : {}), ...(logo ? { logo } : {}), ...(onAdded ? { onAdded } : {}) });
  const accept = uploadAccept(logo ? ['image'] : only === undefined ? VISUAL_KINDS : typeof only === 'string' ? [only] : only);
  const pick = () => input.current?.click();
  return (
    <span className="lf-mw1b-upload">
      <input ref={input} type="file" multiple={!logo} accept={accept} className="lf-visually-hidden" tabIndex={-1} aria-hidden data-testid={testId ? `${testId}-input` : undefined}
        onChange={(e) => { const files = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void up.upload(files); }} />
      {compactPlus
        ? <button type="button" className="lf-mw1b-plus" aria-label={label} onClick={pick} disabled={up.busy} data-testid={testId}><Plus size={18} aria-hidden /></button>
        : <Button size={size} variant={variant} leadingIcon={icon ?? <Upload size={14} />} onClick={pick} loading={up.busy} data-testid={testId}>{label}</Button>}
      {up.busy && (
        <span className="lf-mw1b-progress" role="status" aria-live="polite" data-testid="asset-upload-progress">
          <span className="lf-caption">{up.pct !== null && up.pct >= 100 ? t('Checking the files…') : t('Uploading {n}… {pct}%', { n: t.plural(up.count, 'file'), pct: up.pct ?? 0 })}</span>
          <Progress value={up.pct ?? 0} label={t('Upload progress')} />
        </span>
      )}
    </span>
  );
}
