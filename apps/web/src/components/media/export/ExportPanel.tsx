// Media Lab v2 · 내보내기 패널 자리 (D5 ED09 · ED10, 편집기 위 420px · 휴대폰은 아래 시트). 편집기(?export=1)가 이것을 띄운다.
// 이 파일은 자리만 잡는다 — 내보내기 패널 작업이 이 파일을 통째로 바꿔 채운다. 그때까지 Export는 예전 내보내기 화면(/export)으로 간다:
// /export는 exportPanelHref가 편집기(/edit)를 가리킬 때만 편집기로 넘긴다 (routes/studio-media-project-export.tsx)
export type ExportPanelHostProps = { projectId: string; open: boolean; onClose: () => void };

export function ExportPanelHost(_props: ExportPanelHostProps): null {
  return null;
}

/** 편집기의 Export 단추가 가는 곳 (패널이 생기면 `/studio/media/projects/${id}/edit?export=1`) */
export const exportPanelHref = (projectId: string) => `/studio/media/projects/${projectId}/export`;
