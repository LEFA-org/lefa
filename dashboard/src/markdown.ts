import { Marked } from 'marked';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Markdown for editorial previews. Raw HTML is escaped (shown as text, never executed) and
 * script-capable link targets are neutralised — the same rules the public page must apply.
 */
export const md = new Marked({
  gfm: true,
  renderer: { html: ({ text }) => escapeHtml(text) },
  walkTokens(token) {
    if ((token.type === 'link' || token.type === 'image') && /^\s*(javascript|data|vbscript):/i.test(token.href)) token.href = '#';
  },
});

export const renderMarkdown = (src: string) => md.parse(src, { async: false }) as string;
