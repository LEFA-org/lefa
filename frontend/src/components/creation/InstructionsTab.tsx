import { Link } from '@/components/Link';
import { Alert, EmptyState } from '@lefa/ui';
import { ModelLauncher } from '@/components/build/ModelLauncher';
import { StartBuildButton } from '@/components/builds/StartBuildButton';
import { BuildHelp } from '@/components/creation/BuildHelp';
import { ModelStats } from '@/components/build/ModelStats';
import { PdfViewer } from '@/components/build/PdfViewer';
import { ReleaseHistory } from '@/components/build/ReleaseHistory';
import { Loading } from '@/components/Loading';
import { useApi } from '@/lib/api';
import { fmtBytes } from '@/lib/build';
import type { CreationDetail, ReleaseDetail } from '@/lib/types';
import '@/components/build/build.css';

/** Instructions + 3D for the latest published release (BLD-01, BLD-05, BLD-06, BLD-10). */
export function InstructionsTab({ detail }: { detail: CreationDetail }) {
  const { build, viewer, creation } = detail;
  const r = useApi<ReleaseDetail>(build.releaseId ? `/releases/${build.releaseId}` : null);
  if (!build.releaseId) {
    return (
      <EmptyState title="아직 공개된 설명서가 없어요">
        창작자가 설명서와 부품표를 담은 릴리즈를 공개하면 이곳에서 볼 수 있어요.
        {viewer.isOwner && <><br /><Link href={`/studio/${creation.id}`}>Studio에서 릴리즈 관리하기</Link></>}
      </EmptyState>
    );
  }
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="설명서를 불러오지 못했어요">{r.error.message}</EmptyState>;
  const rel = r.data;
  const pdfs = rel.instructions.filter((f) => f.format === 'pdf');
  const images = rel.instructions.filter((f) => f.format === 'image');
  const canDownload = rel.permissions.downloadInstructions;

  return (
    <div>
      <section className="bld-section" aria-labelledby="instr-title">
        <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
          <h3 id="instr-title">설명서 · v{rel.release.version}</h3>
          <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
            {rel.instructions.reduce((s, f) => s + f.pageCount, 0)}쪽 · 무료
          </span>
        </div>
        {rel.release.changelog && <p className="lefa-muted" style={{ margin: 0 }}>{rel.release.changelog}</p>}
        {canDownload && (
          <div className="lefa-row">
            <StartBuildButton releaseId={rel.release.id} />
            <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>보던 쪽을 기억하고, 막히면 바로 창작자에게 알릴 수 있어요.</span>
          </div>
        )}
        {!canDownload && (
          <Alert tone="warning">설명서 배포 권리가 확인되지 않아 지금은 볼 수 없어요. 권리 검토가 끝나면 다시 열립니다.</Alert>
        )}
        {canDownload && pdfs.map((f) => (
          <div key={f.id} className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
            {pdfs.length > 1 && <strong>{f.filename}</strong>}
            <PdfViewer url={f.fileUrl!} title={f.filename} />
            <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>{f.filename} · {f.pageCount}쪽 · {fmtBytes(f.byteSize)}</span>
          </div>
        ))}
        {canDownload && images.length > 0 && (
          <div className="bld-images">
            {images.map((f, i) => (
              <figure key={f.id}>
                <img src={f.previewUrl ?? f.fileUrl!} alt={`설명서 ${i + 1}단계 이미지`} loading="lazy" />
                <figcaption>{i + 1}. {f.filename}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>

      <BuildHelp creationId={creation.id} />

      <section className="bld-section" aria-labelledby="model-title">
        <h3 id="model-title">3D 모델</h3>
        {rel.model && <ModelStats model={rel.model} />}
        {rel.model?.viewer && rel.permissions.view3d ? (
          <ModelLauncher url={rel.model.viewer} />
        ) : (
          <p className="lefa-muted" style={{ margin: 0 }}>
            3D 미지원 · {!rel.model
              ? '이 릴리즈에는 3D 모델 파일이 없어요.'
              : rel.model.parseState !== 'parsed'
                ? (rel.model.parseError ?? '모델을 자동으로 해석하지 못했어요.')
                : '모델 공개 권리가 확인되지 않아 3D로 보여 드릴 수 없어요.'}
            {' '}사진과 설명서로 확인해 주세요.
          </p>
        )}
        <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>
          3D 모델이 있어도 단계별 3D 조립을 뜻하지 않아요. 조립 순서는 설명서를 따라 주세요. 부품 형상: LDraw 부품 라이브러리 (CC BY 4.0).
        </p>
      </section>

      <ReleaseHistory releases={detail.releases} currentId={build.releaseId} />
    </div>
  );
}
