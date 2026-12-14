// 타임라인 음악 줄의 파형 층 (Fine-tune 슬라이스 D · FT-D04 · D06). 클립 뒤에 깔리는 그림(MusicWave: 배경 + 파형 · 그릴 수 없는 파일은 점선 막대)과
// 클립 위에 얹히는 상태 줄(MusicStatus: 읽는 중 + Cancel · 오래 걸림 / 멈춤 + Try again — 단추는 클립(옵션) 안에 둘 수 없어서 따로)
import { X } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { WAVEFORM_CONFIG } from '@api/lib/media-ft-audio-config';
import { Waveform } from './Waveform';
import { useWaveform } from './waveform-state';
import '@/styles/media-ft-audio.css';

type Place = { url: string | null; left: number; width: number; clip: { inS: number; durS: number; loop: boolean }; /** 휴대폰 시트의 막대: 높이를 따로 준다 (타임라인은 줄 높이 − 8) */ height?: number };

/** 클립 뒤: 음악 줄 바탕 + 파형. 클립(위)은 이 위에서 투명하게 겹쳐 이름 · 비트 · 손잡이를 그린다 */
export function MusicWave({ url, left, width, clip, height }: Place) {
  const t = useT(); const { wave } = useWaveform(url);
  const h = height ?? WAVEFORM_CONFIG.laneHeight - 8;
  return (
    <div className="lf-ftw-back" aria-hidden style={{ left, width, ...(height ? { top: 0, bottom: 'auto', height } : {}) }} data-testid="music-wave" data-state={wave.state}>
      {wave.state === 'ready' && <Waveform peaks={wave.peaks} clip={clip} width={Math.max(1, width - 2)} height={h} />}
      {wave.state === 'none' && <span className="lf-ftw-flat" title={t('No waveform for this file. It still plays and exports.')} data-testid="music-wave-none" />}
    </div>
  );
}

/** 클립 위: 읽는 중이거나 읽지 못했을 때만 보이는 작은 상태 줄. 상태를 읽어 주는 글은 파일마다 한 번 */
export function MusicStatus({ url, left, width, name, height }: { url: string | null; left: number; width: number; name: string; height?: number }) {
  const t = useT(); const { wave, retry, cancel } = useWaveform(url);
  const none = wave.state === 'none';
  if (wave.state === 'ready') return null;
  return (
    <div className="lf-ftw-status" style={{ left, width, ...(height ? { top: 0, bottom: 'auto', height } : {}) }} data-testid="music-status" data-state={wave.state} role="status" {...(none ? { 'aria-live': 'polite' as const } : {})}>
      {wave.state === 'loading' && <>
        <span className="lf-ftw-status__text" aria-label={t('Reading {name}', { name })}>{t('Reading the music…')}</span>
        <button type="button" className="lf-ftw-btn" onClick={cancel} data-testid="music-wave-cancel"><X size={12} aria-hidden />{t('Cancel')}</button>
      </>}
      {(wave.state === 'slow' || wave.state === 'stopped') && <>
        <span className="lf-ftw-status__text">{wave.state === 'slow' ? t('Reading the music took too long.') : t('Stopped reading the music.')}</span>
        <button type="button" className="lf-ftw-btn" onClick={retry} data-testid="music-wave-retry">{t('Try again')}</button>
      </>}
      {none && <span className="lf-visually-hidden">{t('No waveform for this file. It still plays and exports.')}</span>}
    </div>
  );
}
