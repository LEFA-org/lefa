// 화면을 그리다 서버 쪽에서 실패했을 때
export function ServerError() {
  return (
    <main className="lf-page lf-stack" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 96 }}>
      <h1 className="lf-h2">Something went wrong</h1>
      <p className="lf-caption">Try again in a moment. If it keeps happening, contact help@lefa.kr.</p>
    </main>
  );
}
