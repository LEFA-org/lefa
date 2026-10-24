import { lduToMm, PARSE_STATE_LABEL } from '@/lib/build';
import type { ReleaseDetail } from '@/lib/types';
import './build.css';

/** Model facts (BLD-09): size is an estimate from part origins; weight is not computed. */
export function ModelStats({ model }: { model: NonNullable<ReleaseDetail['model']> }) {
  const s = model.stats ?? {};
  const ext = s.extentLdu;
  return (
    <dl className="bld-meta">
      <div><dt>모델 파일</dt><dd>{model.filename} ({model.format.toUpperCase()}, {PARSE_STATE_LABEL[model.parseState] ?? model.parseState})</dd></div>
      {s.totalParts != null && <div><dt>부품 수</dt><dd>{s.totalParts.toLocaleString('ko-KR')}개</dd></div>}
      {s.uniqueParts != null && <div><dt>부품 종류</dt><dd>{s.uniqueParts.toLocaleString('ko-KR')}종</dd></div>}
      {s.steps != null && <div><dt>모델 단계</dt><dd>{s.steps ? `${s.steps}단계` : '단계 정보 없음'}</dd></div>}
      {ext && (
        <div>
          <dt>크기 추정</dt>
          <dd>약 {lduToMm(ext[0])} × {lduToMm(ext[2])} × {lduToMm(ext[1])} mm <span className="lefa-muted">(부품 원점 기준 추정 · 실제보다 작을 수 있어요)</span></dd>
        </div>
      )}
      <div><dt>무게</dt><dd className="lefa-muted">산출 불가</dd></div>
    </dl>
  );
}
