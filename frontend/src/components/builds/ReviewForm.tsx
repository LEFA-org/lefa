import { Alert, Button, Field, Input, Textarea, UploadWidget } from '@lefa/ui';
import { useState } from 'react';
import { RATING_LABEL } from '@/lib/builds';
import { apiFetch, errorText } from '@/lib/client';

/** Completion review (EXP-07): instruction accuracy and difficulty are separate ratings; public by default, private allowed. */
export function ReviewForm({ sessionId, creatorHandle, onDone }: { sessionId: string; creatorHandle: string; onDone: () => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    try {
      await apiFetch(`/build-sessions/${sessionId}/review`, {
        body: {
          accuracy: Number(f.get('accuracy')), difficulty: Number(f.get('difficulty')),
          buildMinutes: f.get('minutes') ? Number(f.get('minutes')) : null, comment: String(f.get('comment') ?? ''),
          mediaAssetId: photo, visibility: f.get('private') === 'on' ? 'private' : 'public', tagCreator: f.get('tag') === 'on',
        },
      });
      onDone();
    } catch (err) { setError(errorText(err)); }
  }
  const scale = (name: 'accuracy' | 'difficulty', legend: string) => (
    <fieldset className="lefa-stack" style={{ border: 0, padding: 0, margin: 0, gap: 'var(--lefa-space-1)' }}>
      <legend className="lefa-field__label">{legend}</legend>
      <div className="chips">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="chip" style={{ cursor: 'pointer' }}>
            <input type="radio" name={name} value={n} required defaultChecked={n === 3} /> {RATING_LABEL[name][n]}
          </label>
        ))}
      </div>
    </fieldset>
  );
  return (
    <form className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }} onSubmit={submit}>
      <strong>완성 후기 남기기</strong>
      {error && <Alert tone="danger">{error}</Alert>}
      {scale('accuracy', '설명서는 정확했나요?')}
      {scale('difficulty', '얼마나 어려웠나요?')}
      <Field label="걸린 시간 (분, 선택)">{(id) => <Input id={id} name="minutes" type="number" min={1} max={100000} style={{ maxWidth: 120 }} />}</Field>
      <Field label="한마디 (선택)">{(id) => <Textarea id={id} name="comment" rows={3} maxLength={2000} />}</Field>
      <div className="lefa-stack" style={{ gap: 'var(--lefa-space-1)' }}>
        <span className="lefa-field__label">완성 사진 (선택)</span>
        {photo ? <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>사진을 붙였어요.</span>
          : <UploadWidget purpose="build_review" label="사진 올리기" onUploaded={(a) => setPhoto(a.id)} />}
      </div>
      <label className="lefa-checkbox"><input type="checkbox" name="tag" defaultChecked /><span>@{creatorHandle}에게 알리기</span></label>
      <label className="lefa-checkbox"><input type="checkbox" name="private" /><span>나만 보기 (작품 페이지에 공개하지 않아요)</span></label>
      <div><Button type="submit" size="sm">후기 저장</Button></div>
    </form>
  );
}
