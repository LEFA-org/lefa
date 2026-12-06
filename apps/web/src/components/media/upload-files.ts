// Media Lab v2 파일 올리기 준비 (새 프로젝트 · 개요의 Add files · Audio 패널): 음원은 이 브라우저에서 먼저 풀어 본다 — 크기 한도, 들을 수 있는지, 길이.
// 길이는 'durations'로 함께 보낸다 (서버가 머리로 알 수 없는 MP3 · OGG의 길이). 형식 · 크기는 서버가 다시 확인한다 (lib/audio-file)
import { useState } from 'react';
import { useToast } from 'ultima-ds';
import { addMediaProjectFiles } from '@/actions/media-projects';
import type { T } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { AUDIO_MAX_BYTES, AUDIO_MAX_MB, AUDIO_PER_PROJECT, isAudioFile } from '@api/lib/media-project-config';
import { decodeAudioFile } from './editor/usePreviewAudio';

/** 보낼 폼('files' + 같은 순서의 'durations')과 보내지 않은 파일의 이유. 보낼 것이 없으면 form = null */
export async function prepareUpload(t: T, files: File[]): Promise<{ form: FormData | null; problems: string[] }> {
  const form = new FormData(); const problems: string[] = []; let n = 0;
  for (const f of files) {
    let seconds: number | null = null;
    if (isAudioFile(f)) {
      if (f.size > AUDIO_MAX_BYTES) { problems.push(t('{name} is larger than {mb} MB.', { name: f.name, mb: AUDIO_MAX_MB })); continue; }
      seconds = await decodeAudioFile(f);
      if (seconds === null) { problems.push(t('{name} couldn’t be played in this browser. Try an MP3, M4A or WAV file.', { name: f.name })); continue; }
    }
    form.append('files', f); form.append('durations', seconds === null ? '' : String(seconds)); n++;
  }
  return { form: n ? form : null, problems };
}

/** 있는 프로젝트에 파일 더하기. 끝나면 화면을 다시 읽는다 (파일 목록 · 편집기의 파일 주소). 알림은 여기서 */
export function useProjectUpload(projectId: string, t: T) {
  const { toast } = useToast(); const router = useRouter();
  const [busy, setBusy] = useState(false);
  const upload = async (files: File[]): Promise<boolean> => {
    if (busy || !files.length) return false;
    setBusy(true);
    try {
      const { form, problems } = await prepareUpload(t, files);
      if (!form) { toast({ title: t('That file wasn’t added'), description: problems.join(' '), tone: 'danger' }); return false; }
      const r = await addMediaProjectFiles(projectId, form);
      if ('error' in r) { toast({ title: t(r.error, { n: AUDIO_PER_PROJECT }), ...(problems.length ? { description: problems.join(' ') } : {}), tone: 'danger' }); return false; }
      const notes = [...problems, ...r.warnings.map((w) => t(w, { n: AUDIO_PER_PROJECT }))];
      toast(notes.length ? { title: t('Some files couldn’t be added'), description: notes.join(' '), tone: 'info' } : { title: t('Added {n}', { n: t.plural(r.added.length, 'file') }), tone: 'success' });
      router.refresh();
      return true;
    } finally { setBusy(false); }
  };
  return { busy, upload };
}
