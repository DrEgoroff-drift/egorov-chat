// Минимальный markdown: код, инлайн-код, жирный, ссылки.
// Возвращает блоки, чтобы обёртка совпадала с текущим DOM (p/pre как соседи).
const escapeHtml = value => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function inline(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

export function blocks(source = '') {
  const out = [];
  const parts = String(source).split(/```/);
  parts.forEach((part, index) => {
    if (index % 2 === 1) {
      const match = part.match(/^[a-zA-Z0-9+#-]*/);
      const lang = (match?.[0] || '').trim();
      const body = part.replace(/^[a-zA-Z0-9+#-]*\n?/, '').replace(/\n$/, '');
      out.push({ type: 'pre', lang, source: body, closed: index < parts.length - 1, html: escapeHtml(body) });
      return;
    }
    for (const block of part.split(/\n{2,}/)) {
      const text = block.trim();
      if (!text) continue;
      const lines = text.split('\n');
      const isTable = lines.length >= 2 && /^\s*\|/.test(lines[0]) && /^\s*\|?\s*:?-{2,}/.test(lines[1]);
      if (isTable) {
        const cells = line => line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(cell => inline(cell.trim()));
        out.push({ type: 'table', head: cells(lines[0]), rows: lines.slice(2).map(cells) });
        continue;
      }
      const bullets = lines.every(line => /^\s*[-*]\s+/.test(line));
      const numbered = lines.every(line => /^\s*\d+[.)]\s+/.test(line));
      if (bullets || numbered) {
        out.push({
          type: 'list',
          ordered: numbered,
          items: lines.map(line => inline(line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ''))),
        });
        continue;
      }
      out.push({ type: 'p', html: inline(text).replace(/\n/g, '<br>') });
    }
  });
  return out;
}

export function render(source = '') {
  return blocks(source).map(block => {
    if (block.type === 'pre') return `<pre><code>${block.html}</code></pre>`;
    if (block.type === 'table') {
      return `<table><thead><tr>${block.head.map(cell => `<th>${cell}</th>`).join('')}</tr></thead><tbody>${block.rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    }
    if (block.type === 'list') {
      const tag = block.ordered ? 'ol' : 'ul';
      return `<${tag}>${block.items.map(item => `<li>${item}</li>`).join('')}</${tag}>`;
    }
    return `<p dir="auto" class="mb-2 whitespace-pre-wrap">${block.html}</p>`;
  }).join('');
}
