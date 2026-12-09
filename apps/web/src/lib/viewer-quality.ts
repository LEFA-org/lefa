// 3D 뷰어 품질 (R5 · Standard / Realistic): 작품 화면 · Studio 미리보기 · 버전 비교가 함께 쓴다.
// 순서는 @lefa/viewer/realism qualityState — ?quality=standard|realistic(QA) → localStorage lefa:quality → 기기 · 모델 (약한 기기 · 휴대폰 · 큰 모델은 Standard).
// 보기 옵션(EdgesControl)의 품질 칸에서 자동 · 표준 · 실감을 고른다: 고르면 바로 바뀌고, 자동을 고르면 저장값을 지운다
import { useCallback, useEffect, useMemo, useState } from 'react';
import { deviceQuality, qualityFromSearch, qualityState, readQualityChoice, writeQualityChoice, type Quality, type QualityChoice } from '@lefa/viewer/realism';

const storage = () => { try { return window.localStorage; } catch { return null; } };

/** 이 기기 · 이 모델의 자동 품질 (heavy: 삼각형이 EDGE_HEAVY_TRIANGLES를 넘는 모델) */
function autoHere(heavy: boolean): Quality {
  if (typeof window === 'undefined') return 'standard';
  return deviceQuality({ nav: navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } }, screenWidth: window.screen?.width, heavy });
}

/**
 * 뷰어 품질. 모델을 불러오면 setHeavy로 크기를 알려 준다 (그 전에는 큰 모델이 아니라고 본다).
 * effective를 viewer.setQuality로 넘긴다. 이 화면에서 직접 고르면 ?quality=보다 고른 것이 먼저
 */
export function useViewerQuality() {
  const [stored, setStored] = useState<Quality | null>(null);
  const [fromUrl, setFromUrl] = useState<Quality | null>(null);
  const [heavy, setHeavy] = useState(false);
  useEffect(() => { setStored(readQualityChoice(storage())); setFromUrl(qualityFromSearch(window.location.search)); }, []);
  const auto = useMemo(() => autoHere(heavy), [heavy]);
  const { choice, effective } = qualityState(stored, auto, fromUrl);
  const choose = useCallback((c: QualityChoice) => { setStored(c === 'auto' ? null : c); setFromUrl(null); writeQualityChoice(storage(), c); }, []);
  return { choice, auto, effective, choose, setHeavy };
}
