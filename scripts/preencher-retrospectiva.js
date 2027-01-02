// Lê os textos do Notion e preenche só os blocos data-texto. O resto do HTML não muda.
const fs = require('fs');
const PAGE = '445abcf3db1e81638c22e8f0e93cd1b6';
const FILE = process.env.FILE || 'blog/retrospectiva-2026/index.html';
const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

function preencher(html, blocks) {
  const secoes = {}; let atual;
  for (const b of blocks) {
    const rich = b[b.type]?.rich_text || [];
    const texto = rich.map(r => r.plain_text).join('').trim();
    if (b.type === 'heading_2') { atual = texto.replace(/^.*·\s*/, ''); secoes[atual] = []; continue; }
    // ignora a dica (parágrafo todo em itálico) e linhas vazias
    if (!atual || !['paragraph','bulleted_list_item','numbered_list_item'].includes(b.type) || !texto || rich.every(r => r.annotations?.italic)) continue;
    secoes[atual].push('<p>' + rich.map(r => r.href ? `<a href="${esc(r.href)}">${esc(r.plain_text)}</a>` : esc(r.plain_text)).join('') + '</p>');
  }
  return html.replace(/(<div class="slot" data-texto="([^"]+)")[^>]*>([\s\S]*?)<\/div>/g,
    (tudo, ini, nome) => secoes[nome]?.length ? `${ini}>${secoes[nome].join('')}</div>` : tudo);
}

async function main() {
  const blocks = []; let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/blocks/${PAGE}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`,
      { headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': '2022-06-28' } });
    if (!res.ok) throw new Error(`Notion ${res.status}`);
    const j = await res.json(); blocks.push(...j.results); cursor = j.has_more ? j.next_cursor : null;
  } while (cursor);
  fs.writeFileSync(FILE, preencher(fs.readFileSync(FILE, 'utf8'), blocks));
}
module.exports = preencher;
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
