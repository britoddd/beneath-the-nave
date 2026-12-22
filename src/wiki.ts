// The wiki inside the game: the pages in wiki/, with what gives away the final fight hidden until asked for.

const slug = (heading: string) => heading.toLowerCase().replace(/<[^>]+>|[^\w\s-]/g, '').trim().replace(/\s/g, '-');
const escaped = (code: string) => code.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Turns a page into HTML. It knows only what the pages in wiki/ use, and trusts them. */
export function render(page: string): string {
  const kept: string[] = [], keep = (html: string) => `\0${kept.push(html) - 1}\0`; // code, which nothing else may touch
  const inline = (text: string) => text
    .replace(/\[(.+?)\]\((\S+?)\)/g, (_, words, to) => (to.startsWith('../') ? words : `<a href="${to}"${/^http/.test(to) ? ' target="_blank" rel="noopener"' : ''}>${words}</a>`)) // the code itself is not public
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const cells = (row: string, tag: string) => `<tr>${row.trim().slice(1, -1).split('|').map((c) => `<${tag}>${inline(c.trim())}</${tag}>`).join('')}</tr>`;
  const block = (text: string): string => {
    const lines = text.split('\n'), heading = /^(#+) (.+)$/.exec(text);
    if (heading) return `<h${heading[1].length} id="${slug(heading[2])}">${inline(heading[2])}</h${heading[1].length}>`;
    if (text === '---') return '';
    if (/^(<img|\0\d+\0$)/.test(text)) return text;
    if (text.startsWith('> ')) return `<blockquote>${inline(lines.map((l) => l.replace(/^> ?/, '')).join(' '))}</blockquote>`;
    if (text.startsWith('|')) return `<div class="wide"><table><thead>${cells(lines[0], 'th')}</thead><tbody>${lines.slice(2).map((l) => cells(l, 'td')).join('')}</tbody></table></div>`;
    if (text.startsWith('- ')) return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    const list = lines.findIndex((l) => l.startsWith('- ')); // straight after a line of text
    return list > 0 ? block(lines.slice(0, list).join('\n')) + block(lines.slice(list).join('\n')) : `<p>${inline(lines.join(' '))}</p>`;
  };
  return page.replaceAll('\r', '')
    .replace(/^```\w*\n([^]*?)^```$/gm, (_, code) => keep(`<pre>${escaped(code)}</pre>`))
    .replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${escaped(code)}</code>`))
    .split(/\n{2,}/).map((b) => block(b.trim())).join('\n')
    .replace(/\0(\d+)\0/g, (_, i) => kept[i]);
}

/** Puts the pages into the dialog. */
export async function fill(dialog: HTMLElement): Promise<void> {
  const pages = import.meta.glob<string>(['../wiki/*.md', '!../wiki/README.md'], { query: '?raw', import: 'default', eager: true });
  const images = import.meta.glob<string>('../wiki/images/*.jpg', { query: '?url', import: 'default', eager: true });
  for (const [path, page] of Object.entries(pages)) {
    const article = document.createElement('article');
    article.dataset.page = path.replace('../wiki/', '');
    article.innerHTML = render(page).replace(/src="(images\/\S+)"/g, (_, file) => `src="${images[`../wiki/${file}`]}"`);
    let ending = false; // inside an entry on the final fight
    for (const o of article.children) {
      if (/^H[12]$/.test(o.tagName)) ending = /^The (High Priest|changed form)$/.test(o.textContent!);
      if (ending || (o.tagName === 'P' && /changed form/.test(o.textContent!)) || /^Spoilers/.test(o.textContent!)) o.classList.add('ending');
    }
    for (const table of article.querySelectorAll('table')) {
      const told = [...table.rows[0].cells].findIndex((c) => c.textContent === 'High Priest');
      for (const row of table.rows) { if (/High Priest|changed form/.test(row.cells[0].textContent!)) row.classList.add('ending'); row.cells[told]?.classList.add('ending'); }
    }
    dialog.append(article);
  }
}
