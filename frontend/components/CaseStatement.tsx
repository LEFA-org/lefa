'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Field, Textarea } from '@lefa/ui';
import { apiFetch, errorText } from '@/lib/client';

/** 당사자 소명: the owner's response to a moderation case about their content. */
export function CaseStatement({ caseId, existing }: { caseId: string; existing?: string | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const statement = String(new FormData(e.currentTarget).get('statement') ?? '');
    setError(null);
    try {
      await apiFetch(`/studio/cases/${caseId}/statement`, { body: { statement } });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <form className="form" onSubmit={onSubmit} style={{ maxWidth: 'none', width: '100%' }}>
      {error && <Alert tone="danger">{error}</Alert>}
      {saved && <Alert tone="success">소명을 제출했어요. 검토 후 결과를 알려드릴게요.</Alert>}
      <Field label="소명 내용" hint="10자 이상. 권리 보유 근거나 오해에 대한 설명을 적어 주세요.">
        {(id, d) => <Textarea id={id} aria-describedby={d} name="statement" defaultValue={existing ?? ''} minLength={10} maxLength={5000} required />}
      </Field>
      <div><Button type="submit" size="sm">{existing ? '소명 수정' : '소명 제출'}</Button></div>
    </form>
  );
}
