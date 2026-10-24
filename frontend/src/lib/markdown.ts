import { Marked } from 'marked';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Markdown for staff-written editorial bodies. Raw HTML in the source is escaped (shown as text),
 * and links/images are limited to http(s) or site-relative URLs.
 */
const md = new Marked({
  gfm: true,
  renderer: {
    html({ text }) { return escapeHtml(text); },
    link({ href, title, tokens }) {
      const ok = /^(https?:\/\/|\/(?!\/))/i.test(href);
      const inner = this.parser.parseInline(tokens);
      if (!ok) return inner;
      const external = /^https?:\/\//i.test(href);
      return `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}${external ? ' rel="nofollow noopener noreferrer" target="_blank"' : ''}>${inner}</a>`;
    },
    image({ href, text }) {
      return /^(https:\/\/|\/(?!\/))/i.test(href) ? `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}" loading="lazy">` : escapeHtml(text);
    },
  },
});

export function renderMarkdown(src: string): string {
  return md.parse(src, { async: false }) as string;
}
