// 스토리 본문 (W01 · S03 미리보기). 방문자 화면과 편집기의 미리보기가 같은 컴포넌트를 쓴다 (preview면 링크 · 누르기 없이)
import { Maximize2 } from 'lucide-react';
import { useState } from 'react';
import { SegmentedControl } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { useT, type T } from '@/lib/i18n';
import type { StoryFile, StoryFiles } from '@api/lib/story';
import { sceneHref, STORY_TYPE_LABEL, type StoryBlockContent, type StoryFocus, type StoryPoint } from '@api/lib/story-config';
import { focusTransform } from '@api/lib/web-tour-config';
import '@/styles/story.css';

export const blockTitle = (t: T, b: Pick<StoryBlockContent, 'type' | 'data'>) => b.data.title?.trim() || t(STORY_TYPE_LABEL[b.type]);
export const num = (i: number) => String(i + 1).padStart(2, '0');

/** 사진 한 장. focus가 있으면 그 자리를 확대해 보인다 (비율은 사진 그대로라 좌표가 어긋나지 않는다) */
export function Shot({ file, focus, alt, className = '' }: { file: StoryFile | undefined; focus?: StoryFocus | null; alt: string; className?: string }) {
  const at = focus ? focusTransform(focus) : null;
  return (
    <span className={`lf-shot ${className}`} style={file?.width && file.height ? { aspectRatio: `${file.width} / ${file.height}` } : undefined}>
      {file && <img src={file.url} alt={alt} loading="lazy" style={at ? { transform: `translate(${at.x * 100}%, ${at.y * 100}%) scale(${at.zoom})` } : undefined} />}
    </span>
  );
}

type Props = { blocks: StoryBlockContent[]; files: StoryFiles; projectId: string; preview?: boolean; selected?: string | null };

export function StoryView({ blocks, files, projectId, preview, selected }: Props) {
  return <>{blocks.map((b) => <Block key={b.id} b={b} files={files} projectId={projectId} preview={preview} selected={selected === b.id} />)}</>;
}

function Block({ b, files, projectId, preview, selected }: { b: StoryBlockContent; files: StoryFiles; projectId: string; preview?: boolean; selected: boolean }) {
  const t = useT();
  const { data, type } = b;
  if (type === 'related') return null; // 관련 정보는 본문 아래 칸(시리즈 · 전시)을 켜고 끈다
  const title = blockTitle(t, b);
  const id = preview ? undefined : `story-${b.id}`;
  const frame = { id, className: `lf-story__block lf-story__block--${type}`, 'data-selected': selected || undefined, 'aria-label': title };
  if (type === 'statement') {
    const [lead = '', ...rest] = (data.text ?? '').trim().split(/\n+/);
    return (
      <section {...frame}>
        <span className="lf-story__eyebrow">{title}</span>
        <p className="lf-story__lead">{lead}</p>
        {rest.map((p, i) => <p key={i} className="lf-muted">{p}</p>)}
      </section>
    );
  }
  return (
    <section {...frame}>
      <h2 className="lf-story__h">{title}</h2>
      {data.text?.trim() && type !== 'compare' && <p className="lf-story__intro">{data.text}</p>}
      {(type === 'detail' || type === 'scene') && (
        <ol className="lf-story__scenes">
          {(data.points ?? []).map((p, i) => (
            <li key={p.id} className="lf-story__scene">
              <Picture p={p} files={files} name={p.title || title} href={preview ? null : sceneHref(projectId, b.id, p.id)} />
              <div className="lf-story__caption">
                <span className="lf-story__num">{num(i)}</span>
                {p.title && <h3>{p.title}</h3>}
                {p.description && <p className="lf-muted">{p.description}</p>}
                {!preview && <div><LinkButton href={sceneHref(projectId, b.id, p.id)} variant="secondary" size="sm" icon={<Maximize2 size={14} />} aria-label={t('Look closer: {name}', { name: p.title || num(i) })}>{t('Look closer')}</LinkButton></div>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {type === 'technique' && (
        <ul className="lf-story__grid">
          {(data.points ?? []).map((p) => (
            <li key={p.id}>
              <Picture p={p} files={files} name={p.title || title} href={preview ? null : sceneHref(projectId, b.id, p.id)} />
              {p.title && <h3>{p.title}</h3>}
              {p.description && <p className="lf-muted">{p.description}</p>}
            </li>
          ))}
        </ul>
      )}
      {type === 'journal' && (
        <ul className="lf-story__journal">
          {(data.entries ?? []).map((e) => (
            <li key={e.id}>
              <span className="lf-caption">{e.date && <time dateTime={e.date}>{t.date(`${e.date}T00:00:00Z`, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' })}</time>}</span>
              <div>
                {e.title && <h3>{e.title}</h3>}
                {e.text && <p className="lf-muted">{e.text}</p>}
              </div>
              {e.mediaIds && e.mediaIds.length > 1
                ? <span className="lf-story__thumbs">{e.mediaIds.map((m) => <Shot key={m} file={files[m]} alt="" className="lf-story__thumb" />)}</span>
                : e.mediaId ? <Shot file={files[e.mediaId]} alt="" className="lf-story__thumb" /> : <span />}
            </li>
          ))}
        </ul>
      )}
      {type === 'compare' && <Compare b={b} files={files} />}
      {type === 'video' && data.mediaId && files[data.mediaId] && (
        <video className="lf-story__video" src={files[data.mediaId]!.url} poster={files[data.mediaId]!.poster ?? undefined} controls playsInline preload="metadata" aria-label={title} />
      )}
    </section>
  );
}

function Picture({ p, files, name, href }: { p: StoryPoint; files: StoryFiles; name: string; href: string | null }) {
  if (!p.mediaId) return null;
  const shot = <Shot file={files[p.mediaId]} focus={p.focus} alt={p.alt || name} />;
  return href ? <Link href={href} className="lf-story__open">{shot}</Link> : shot;
}

/** 설계와 실물: 넓으면 나란히, 좁으면 탭으로 바꿔 본다 */
function Compare({ b, files }: { b: StoryBlockContent; files: StoryFiles }) {
  const t = useT(); const [side, setSide] = useState('after');
  const sides = [['before', b.data.beforeMediaId, t('First design')], ['after', b.data.afterMediaId, t('Finished build')]] as const;
  const both = !!(b.data.beforeMediaId && b.data.afterMediaId);
  return (
    <div className="lf-story__compare" data-side={both ? side : undefined}>
      {both && <div className="lf-story__comparetabs"><SegmentedControl aria-label={blockTitle(t, b)} value={side} onValueChange={setSide} options={sides.map(([value, , label]) => ({ value, label }))} /></div>}
      {sides.map(([key, mediaId, label]) => mediaId && (
        <figure key={key} data-key={key}>
          <Shot file={files[mediaId]} alt={label} />
          <figcaption>{label}</figcaption>
        </figure>
      ))}
      {b.data.text?.trim() && <p className="lf-muted lf-story__comparetext">{b.data.text}</p>}
    </div>
  );
}
