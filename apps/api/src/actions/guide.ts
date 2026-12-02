// 설명서 오류 신고 · 완성 기록 (10-07 · 08). 규칙은 lib/guide
import { revalidatePath } from '@api/request';
import { getViewer } from '@api/lib/auth';
import { deleteBuild, saveBuild } from '@api/lib/guide/builds';
import { fileReport, handleReport } from '@api/lib/guide/reports';

export type GuideState = { ok?: true; error?: string; message?: string; needLogin?: true } | undefined;
const num = (v: FormDataEntryValue | null) => (v === null || v === '' ? null : Number(v));

/** 설명서의 문제를 만든 사람에게 알린다. 어느 버전 · 단계 · PDF 쪽인지를 함께 남긴다 */
export async function reportInstructions(projectId: string, input: { version?: number | null; kind: string; step?: number | null; pdfPage?: number | null; body?: string }): Promise<GuideState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in to report a problem.', needLogin: true };
  const r = await fileReport(v.id, { projectId, version: input?.version ?? null, kind: String(input?.kind ?? ''), step: input?.step ?? null, pdfPage: input?.pdfPage ?? null, body: String(input?.body ?? '') });
  if (!r.ok) return { error: r.error };
  revalidatePath(`/projects/${projectId}`); revalidatePath('/studio/instruction-reports');
  return { ok: true, message: 'Thanks — the creator will see it.' };
}

/** 만든 사람이 신고의 상태를 바꾼다 (Studio). 신고한 사람에게 알림이 간다 */
export async function setInstructionReportStatus(reportId: string, status: string, note = ''): Promise<GuideState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.', needLogin: true };
  const r = await handleReport(v.id, String(reportId), String(status), String(note ?? ''));
  if (!r.ok) return { error: r.error };
  revalidatePath('/studio/instruction-reports');
  return { ok: true };
}

/** "I built this" — 내 완성 기록을 만들거나 고친다. form: projectId · version · review · isPublic(on) · keep(남길 사진 id, 여러 개) · photos(새 사진) */
export async function saveBuildRecord(form: FormData): Promise<GuideState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in to record your build.', needLogin: true };
  const projectId = String(form.get('projectId') ?? '');
  const r = await saveBuild(v.id, { projectId, version: num(form.get('version')), review: String(form.get('review') ?? ''), isPublic: form.get('isPublic') === 'on',
    keep: form.has('keepSent') ? form.getAll('keep').map(String) : undefined, photos: form.getAll('photos').filter((f): f is File => f instanceof File) });
  if (!r.ok) return { error: r.error };
  revalidatePath(`/projects/${projectId}`);
  return { ok: true, message: r.notified ? 'Saved — the creator was told.' : 'Saved' };
}

export async function deleteBuildRecord(projectId: string): Promise<GuideState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.', needLogin: true };
  if (!(await deleteBuild(v.id, String(projectId)))) return { error: 'There is nothing to delete.' };
  revalidatePath(`/projects/${projectId}`);
  return { ok: true };
}
