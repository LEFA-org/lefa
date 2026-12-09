// 한 단계의 그림 (10-03 · 10-04): 만든 사람이 붙인 단계 이미지가 있으면 그것, 없으면 3D 단계 (이번 단계의 새 부품 강조)
import { Box, Image as ImageIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { EdgeMode } from '@lefa/viewer/edge-look';
import { ModelStage } from '@/components/ModelStage';
import { useT } from '@/lib/i18n';
import '@/styles/build.css';

type Props = { revisionId: string; projectId: string; stepIndex: number; stepNo: number; image?: string; has3d: boolean; hotIds?: string[]; fill?: boolean; edges?: EdgeMode };

export function StepStage({ revisionId, projectId, stepIndex, stepNo, image, has3d, hotIds, fill, edges }: Props) {
  const t = useT();
  // 이미지가 있는 단계에서도 3D로 바꿔 볼 수 있다 (모델을 공유한 경우)
  const [show3d, setShow3d] = useState(false);
  useEffect(() => setShow3d(false), [stepIndex]);
  const asImage = !!image && !show3d;
  if (!asImage && !has3d) return <div className="lf-stage-empty">{t('3D steps aren’t shared for this model.')}</div>;
  return (
    <div className="lf-stepstage" data-fill={fill || undefined} data-kind={asImage ? 'image' : '3d'}>
      {asImage
        ? <img className="lf-stepstage__img" src={image} alt={t('Step {n}', { n: stepNo })} />
        : <ModelStage revisionId={revisionId} target={{ kind: 'project', id: projectId }} pins={[]} signedIn={false} canAnnotate={false} step={stepIndex} hotIds={hotIds} edges={edges} />}
      {image && has3d && (
        <button type="button" className="lf-stepstage__switch" onClick={() => setShow3d(!show3d)}>
          {asImage ? <Box size={16} aria-hidden /> : <ImageIcon size={16} aria-hidden />}{asImage ? t('Show 3D') : t('Show picture')}
        </button>
      )}
    </div>
  );
}
