// Lefa 로고 (Figma: Lefa_logo) — 세운 막대 + 점
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-label="Lefa" role="img">
      <path d="M3.1 1.6c0-.9.9-1.5 1.7-1.1l3.6 1.8c.4.2.7.6.7 1.1V18.9c0 .6-.5 1.1-1.1 1.1H4.2c-.6 0-1.1-.5-1.1-1.1V1.6Z" fill="#cc3e33" />
      <circle cx="14.8" cy="16" r="4" fill="#e05a52" />
    </svg>
  );
}
