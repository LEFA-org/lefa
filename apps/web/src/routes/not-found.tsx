import { data } from 'react-router';

// 없는 주소 — 사이트 머리 아래에 404
export const loader = () => { throw data('Not found', { status: 404 }); };
export default function NotFoundRoute() { return null; }
