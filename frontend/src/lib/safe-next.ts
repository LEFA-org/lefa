/**
 * Open-redirect guard for `?next=` (PRD §9). Only same-origin relative paths are allowed:
 * must start with a single "/", never "//" or "/\" (protocol-relative), no control characters.
 */
export function safeNext(raw: unknown, fallback = '/'): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2000) return fallback;
  if (!raw.startsWith('/')) return fallback;
  if (raw.startsWith('//') || raw.startsWith('/\\')) return fallback;
  // Browsers strip tabs/newlines and treat backslashes as slashes in URLs.
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) return fallback;
  try {
    const u = new URL(raw, 'http://lefa.invalid');
    if (u.origin !== 'http://lefa.invalid') return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
