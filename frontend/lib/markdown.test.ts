import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('escapes raw HTML instead of rendering it', () => {
    const html = renderMarkdown('## 소개\n<script>alert(1)</script> 본문\n\n<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<h2>소개</h2>');
  });
  it('drops javascript: links but keeps safe ones', () => {
    expect(renderMarkdown('[x](javascript:alert(1))')).not.toContain('href');
    expect(renderMarkdown('[작품](/creations/a)')).toContain('href="/creations/a"');
    expect(renderMarkdown('[외부](https://example.com)')).toContain('rel="nofollow noopener noreferrer"');
  });
});
