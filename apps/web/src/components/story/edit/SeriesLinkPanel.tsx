// '관련 정보' 블록의 편집 칸 (S03): 내 시리즈를 체크해 바로 연결 · 해제하고, 새 시리즈를 만들어 담는다
import { Image as ImageIcon, Plus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Alert, Button, Checkbox, Dialog, Field, Input, Radio, useToast } from 'ultima-ds';
import { createStorySeries, linkStorySeries } from '@/actions/story-edit';
import { VISIBILITY_HINT, VISIBILITY_LABEL } from '@/components/creator/VisibilityDialog';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { CREATOR_SPACE_LIMITS } from '@api/lib/creator-space-config';
import type { SeriesChoice } from '@api/lib/story-edit';
import type { CreatorVisibility } from '@lefa/db';
import '@/styles/creator-series.css';
import '@/styles/story-edit.css';

export function SeriesLinkPanel({ workId, series }: { workId: string; series: SeriesChoice[] }) {
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const [pending, start] = useTransition();
  // 누른 직후의 모습 (서버가 답하면 다시 읽은 값이 이긴다)
  const [asked, setAsked] = useState<{ id: string; on: boolean } | null>(null);
  const [making, setMaking] = useState(false); const [title, setTitle] = useState(''); const [visibility, setVisibility] = useState<CreatorVisibility>('private');
  const run = (fn: () => Promise<{ ok?: true; error?: string }>, done?: () => void) => start(async () => {
    try {
      const r = await fn();
      if (r.error) toast({ title: t(r.error), tone: 'danger' }); else done?.();
    } catch { toast({ title: t('Couldn’t save. Check your connection and try again.'), tone: 'danger' }); }
    router.refresh();
    setAsked(null);
  });
  const toggle = (id: string, on: boolean) => { setAsked({ id, on }); run(() => linkStorySeries(workId, id, on)); };
  const create = () => run(() => createStorySeries(workId, title, visibility), () => { setMaking(false); setTitle(''); setVisibility('private'); });
  return (
    <section className="lf-stack" style={{ gap: 10 }} aria-label={t('Add to a series')}>
      <h2 className="lf-h2">{t('Add to a series')}</h2>
      <p className="lf-caption">{t('A linked work goes to the end of the series. Change the order when you edit the series.')}</p>
      {series.length > 0 && (
        <ul className="lf-se-series">
          {series.map((s) => {
            const on = asked?.id === s.id ? asked.on : s.position !== null;
            const meta = [s.position !== null ? t('Work {i} of {n} in the series', { i: s.position, n: s.count }) : t.ctx('{n} works', 'series link', { n: s.count }), t(VISIBILITY_LABEL[s.visibility])].join(' · ');
            return (
              <li key={s.id} data-on={on || undefined}>
                <Checkbox checked={on} disabled={pending} aria-label={s.title} onChange={(e) => toggle(s.id, e.currentTarget.checked)} label={
                  <span className="lf-se-series__row">
                    <span className="lf-se-series__thumb">{s.cover ? <img src={s.cover} alt="" loading="lazy" /> : <ImageIcon size={16} aria-hidden />}</span>
                    <span><b>{s.title}</b><span className="lf-caption">{meta}</span></span>
                  </span>
                } />
              </li>
            );
          })}
        </ul>
      )}
      <Button variant="secondary" style={{ width: '100%' }} leadingIcon={<Plus size={16} />} disabled={pending} onClick={() => setMaking(true)}>{t('Make a new series and add this work')}</Button>
      <Alert tone="info" title={t('Linking saves right away. If the series is public, visitors see it right away.')}>{null}</Alert>
      <Dialog open={making} onOpenChange={setMaking} title={t('New series')}
        footer={<><Button variant="ghost" onClick={() => setMaking(false)}>{t('Cancel')}</Button><Button variant="primary" loading={pending} disabled={!title.trim()} onClick={create}>{t('Create and add')}</Button></>}>
        <div className="lf-stack" style={{ gap: 12 }}>
          <Field label={t('Series name')}><Input value={title} maxLength={CREATOR_SPACE_LIMITS.series.title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && title.trim() && !pending) create(); }} /></Field>
          <fieldset className="lf-cs-vis">
            <legend className="lf-caption">{t('Who can see it')}</legend>
            {(['private', 'unlisted', 'public'] as const).map((v) => (
              <div key={v}>
                <Radio name="story-series-visibility" value={v} label={t(VISIBILITY_LABEL[v])} checked={visibility === v} onChange={() => setVisibility(v)} />
                <span className="lf-caption">{t(VISIBILITY_HINT[v])}</span>
              </div>
            ))}
          </fieldset>
        </div>
      </Dialog>
    </section>
  );
}
