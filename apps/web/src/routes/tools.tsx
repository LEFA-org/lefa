// Tools (TL01): 빌더를 위한 도구 — Media Lab · Parts, 그리고 Founding Creators 안내. 공개 화면 (검색엔진이 읽는다)
import { ArrowRight, Award, Check, Clapperboard, FileSpreadsheet, FileText, Puzzle } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { LinkButton } from '@/components/LinkButton';
import { MediaStack } from '@/components/media/Showcase';
import { apiLoader } from '@/lib/api.server';
import { useT } from '@/lib/i18n';
import { useRoot } from '@/lib/root';
import { useSearchParams } from '@/lib/navigation';
import { title } from '@/lib/meta';
import type { load } from '@api/loaders/tools';

export const loader = apiLoader<typeof load>('tools');
export const meta = () => title('Tools', { description: 'Free tools that work with your LEGO builds: images and turntable videos of your 3D model, and a parts list you can buy from.' });

// 부품 목록 그림 (TL01) — 내보내기 모양을 보여 주는 예시 줄
const PARTS: [string, string, string, string][] = [['Technic Pin with Friction', '2780 · Black', '#1b2a34', '× 96'], ['Brick 1 x 2', '3004 · Red', '#c91a09', '× 60'], ['Slope 45 2 x 2', '3039 · Yellow', '#f2cd37', '× 110'], ['Gear 24 Tooth', '3648 · Light Bluish Grey', '#a0a5a9', '× 380']];

export default function Tools() {
  const { sample } = useLoaderData<typeof loader>(); const t = useT(); const { mediaLab } = useRoot();
  const welcome = useSearchParams().get('welcome') === '1'; // 만드는 사람이 가입 직후 한 번
  const shown = sample ? { title: sample.title, creator: sample.creator, cover: sample.cover } : null;
  return (
    <main className="lf-page lf-tools">
      {welcome && (
        <section className="lf-panel lf-row lf-row--between lf-row--wrap" style={{ gap: 16 }} aria-label={t('Your tools')}>
          <div className="lf-stack" style={{ gap: 4 }}><h2 className="lf-h2">{t('Here are your tools')}</h2><p className="lf-muted">{t('Make images and videos of your build, or turn a model file into a parts list. Your works live in Studio.')}</p></div>
          <LinkButton href="/studio" variant="primary" trailing={<ArrowRight size={16} />}>{t('Go to Studio')}</LinkButton>
        </section>
      )}
      <header className="lf-stack" style={{ gap: 8 }}>
        <h1 className="lf-tools__title">{t('Tools for LEGO builders')}</h1>
        <p className="lf-muted">{t('Free tools that work with your builds. Try them with a sample first — no account needed.')}</p>
      </header>
      <div className={`lf-tools__grid${mediaLab ? '' : ' lf-tools__grid--one'}`}>
        {mediaLab && <article className="lf-tool">
          <div className="lf-tool__art"><MediaStack sample={shown} /></div>
          <div className="lf-tool__body">
            <span className="lf-tool__chip"><Clapperboard size={14} aria-hidden />{t('Media Lab')}</span>
            <h2 className="lf-tool__h">{t('Images and turntable videos of your build')}</h2>
            <p className="lf-muted">{t('Pick a size for where you post — square, portrait, vertical or wide — a background and an angle. Your name and the work’s name go on if you want them.')}</p>
            <ul className="lf-checks">
              <li><Check size={16} aria-hidden />{t('4 sizes: 1:1, 4:5, 9:16, 16:9')}</li>
              <li><Check size={16} aria-hidden />{t('PNG and JPG images, MP4 videos')}</li>
              <li><Check size={16} aria-hidden />{t('Made in your browser — the preview is the file')}</li>
            </ul>
            <div className="lf-row lf-row--wrap">
              {sample && <LinkButton href="/tools/media/try" variant="primary" trailing={<ArrowRight size={16} />}>{t('Try with a sample')}</LinkButton>}
              <LinkButton href="/tools/media" variant={sample ? 'ghost' : 'primary'} aria-label={t('Learn more about Media Lab')}>{t('Learn more')}</LinkButton>
            </div>
          </div>
        </article>}
        <article className="lf-tool">
          <div className="lf-tool__art">
            <div className="lf-tool__parts" aria-hidden>
              <ul>{PARTS.map(([n, d, c, q]) => <li key={n}><span style={{ background: c }} /><span><b>{n}</b><small>{d}</small></span><b>{q}</b></li>)}</ul>
              <div className="lf-row"><span className="lf-tool__file"><FileText size={14} /><span><b>wanted.xml</b><small>{t('BrickLink Wanted List')}</small></span></span><span className="lf-tool__file"><FileSpreadsheet size={14} /><span><b>parts.csv</b><small>CSV</small></span></span></div>
            </div>
          </div>
          <div className="lf-tool__body">
            <span className="lf-tool__chip"><Puzzle size={14} aria-hidden />{t('Parts')}</span>
            <h2 className="lf-tool__h">{t('A parts list from your 3D model')}</h2>
            <p className="lf-muted">{t('Open a .io, .ldr or .mpd file and get every part with its colour and count. Export a BrickLink Wanted List or a CSV and buy the parts yourself.')}</p>
            <ul className="lf-checks">
              <li><Check size={16} aria-hidden />{t('BrickLink IDs, with unsure parts marked')}</li>
              <li><Check size={16} aria-hidden />{t('Wanted List (XML) and CSV')}</li>
              <li><Check size={16} aria-hidden />{t('Price estimates show their source and time')}</li>
            </ul>
            <div className="lf-row lf-row--wrap">
              <LinkButton href={sample ? `/projects/${sample.id}?tab=parts` : '/explore'} variant="primary" trailing={<ArrowRight size={16} />}>{t('Try with a sample')}</LinkButton>
              <LinkButton href="/parts" variant="ghost" aria-label={t('Learn more about Parts')}>{t('Learn more')}</LinkButton>
            </div>
          </div>
        </article>
      </div>
      <section className="lf-tools__founding">
        <div className="lf-stack" style={{ gap: 6 }}>
          <h2 className="lf-tool__h lf-row"><Award size={20} aria-hidden className="lf-brand-icon" />{t('Founding Creators')}</h2>
          <p className="lf-muted">{t('We’re inviting the first builders to shape Lefa with us. Benefits and conditions are on the page, so you can decide before you apply.')}</p>
        </div>
        <LinkButton href="/founding-creators" trailing={<ArrowRight size={16} />}>{t('See Founding Creators')}</LinkButton>
      </section>
    </main>
  );
}
