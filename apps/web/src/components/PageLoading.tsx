// 브라우저에서 읽는 화면이 처음 열릴 때 (서버는 이것만 그린다)
export function HydrateFallback() {
  return <main className="lf-page" aria-busy="true" />;
}
