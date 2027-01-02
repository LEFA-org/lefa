// vite.config의 localeSplit: 언어 → 번역 파일 주소. 서버 빌드에만 값이 있고 브라우저 · 개발 서버에서는 비어 있다
declare module 'virtual:locale-chunks' {
  const chunks: Partial<Record<string, string>>;
  export default chunks;
}
