// 프로젝트 페이지가 설명서 버전 · 신고 · 완성 기록에 쓰는 데이터를 한 곳에서 모은다 (loaders/project는 이 두 함수만 부른다)
import type { ProjectDetail } from '../queries/project';
import { buildsFor, buildsSummary, type BuildItem, type BuildsSummary } from './builds';
import { instructionGuide, type InstructionGuide } from './pdfs';
import { myReports, type ReportRow } from './reports';

export type GuideBase = {
  pdf: InstructionGuide; builds: BuildsSummary;
  /** "I built this" · 신고 버튼을 보일지: 로그인했고 내 프로젝트가 아니다 */
  canAct: boolean;
  /** 만든 사람이 "Others may build and show it"를 껐으면 공개 기록은 못 둔다 */
  buildsPublicOk: boolean;
  /** 고를 수 있는 버전 (남에게 공개된 것) */
  versions: { number: number; isCurrent: boolean }[];
  /** 완성 기록 탭을 보일지: Buildable이거나 공개 기록이 있거나 내 기록이 있다 (내 프로젝트는 남의 기록이 있을 때만) */
  showBuilds: boolean;
};

export async function guideBase(viewerId: string | null, p: ProjectDetail, sel: ProjectDetail['revisions'][number] | null): Promise<GuideBase> {
  const [pdf, builds] = await Promise.all([instructionGuide(viewerId, p, sel, p.current?.number ?? null), buildsSummary(viewerId, p.id)]);
  return {
    pdf, builds, canAct: !!viewerId && !p.isOwner, buildsPublicOk: p.permissions.allowBuilds !== false,
    versions: p.revisions.filter((r) => r.status === 'ready').map((r) => ({ number: r.number, isCurrent: r.isCurrent })),
    showBuilds: builds.count > 0 || !!builds.mine || (!p.isOwner && p.shownKind === 'buildable'),
  };
}

/** 탭마다 따로 읽는 것: Instructions는 내가 낸 신고, Built by others는 기록 목록 */
export async function guideTab(viewerId: string | null, p: ProjectDetail, tab: string): Promise<{ reports: ReportRow[]; builds: BuildItem[] | null }> {
  return {
    reports: tab === 'instructions' && viewerId && !p.isOwner ? await myReports(viewerId, p.id) : [],
    builds: tab === 'builds' ? await buildsFor(viewerId, p.id) : null,
  };
}
