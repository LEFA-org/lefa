// React Router 기본 진입점에 한 가지를 더했다: 화면 언어의 카탈로그를 받은 뒤에 하이드레이션한다 (서버가 그린 글자와 같아야 한다)
import { startTransition, StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { HydratedRouter } from 'react-router/dom';
import { loadCatalog } from '@/i18n';

const hydrate = () => startTransition(() => { hydrateRoot(document, <StrictMode><HydratedRouter /></StrictMode>); });
// 못 받아도(연결 끊김 · 배포 사이) 화면은 움직여야 한다 — 그때는 영어로 뜬다
loadCatalog(document.documentElement.lang).then(hydrate, hydrate);
