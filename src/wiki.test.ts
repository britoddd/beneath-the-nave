import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { render } from './wiki.ts';

test('every wiki page is understood, and its links lead somewhere', () => {
  const dir = new URL('../wiki/', import.meta.url), pages = readdirSync(dir).filter((f) => f.endsWith('.md'));
  assert.ok(pages.length > 1);
  for (const file of pages) {
    const html = render(readFileSync(new URL(file, dir), 'utf8')), prose = html.replace(/<(pre|code)>[^]*?<\/\1>/g, '').replace(/<[^>]+>/g, '');
    assert.doesNotMatch(prose, /\*\*|^#|\||`|\]\(|\0|^- |^> /m, file);
    for (const [, to] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (to.startsWith('#')) assert.ok(html.includes(`id="${to.slice(1)}"`), `${file}: ${to}`);
      else if (!to.startsWith('https://')) assert.ok(existsSync(new URL(to, dir)), `${file}: ${to}`);
    }
  }
  assert.equal(render('Say `a < b | **c**`'), '<p>Say <code>a &lt; b | **c**</code></p>');
});
