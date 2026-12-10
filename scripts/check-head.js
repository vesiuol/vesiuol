// scripts/check-head.js
// Confere o <head> de todas as páginas do site. SÓ LÊ — nunca altera nada.
// ERRO (workflow fica vermelho): canonical ausente ou diferente do endereço da página,
// og:url diferente do canonical, JSON-LD inválido ou com endereço errado, ícones, GA4 ou GTM ausentes.
// AVISO: title/description vazios, og:image ausente.
const fs = require('fs');
const path = require('path');

const BASE = 'https://vesiuol.github.io/vesiuol';
const GA4 = 'G-JE6ED0PYHR';
const GTM = 'GTM-59CR472H';
const IGNORAR = new Set(['.git', 'node_modules', 'partials', 'assets', 'data', 'scripts']);

function paginas(dir, saida = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (!IGNORAR.has(e.name)) paginas(path.join(dir, e.name), saida);
    } else if (e.name.endsWith('.html')) {
      saida.push(path.join(dir, e.name));
    }
  }
  return saida;
}

function enderecoEsperado(arquivo) {
  const rel = path.relative('.', arquivo).split(path.sep).join('/');
  if (rel === 'index.html') return BASE + '/';
  if (rel.endsWith('/index.html')) return BASE + '/' + rel.slice(0, -'index.html'.length);
  return BASE + '/' + rel; // ex.: 404.html
}

const erros = [];
const avisos = [];
const lista = paginas('.').sort();

for (const arq of lista) {
  const nome = path.relative('.', arq).split(path.sep).join('/');
  const html = fs.readFileSync(arq, 'utf8');
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [''])[0];
  const erro = (m) => erros.push(`${nome}: ${m}`);
  const aviso = (m) => avisos.push(`${nome}: ${m}`);
  if (!head) { erro('<head> não encontrado'); continue; }

  const esperado = enderecoEsperado(arq);
  const canon = [...head.matchAll(/<link[^>]+rel=["']canonical["'][^>]*>/gi)]
    .map((m) => (m[0].match(/href=["']([^"']+)["']/i) || [])[1]);
  if (canon.length !== 1) erro(`canonical: esperado 1, achei ${canon.length}`);
  else if (canon[0] !== esperado) erro(`canonical aponta para ${canon[0]} (deveria ser ${esperado})`);

  const ogUrl = (head.match(/<meta[^>]+property=["']og:url["'][^>]*content=["']([^"']+)["']/i) || [])[1];
  if (ogUrl && ogUrl !== esperado) erro(`og:url aponta para ${ogUrl} (deveria ser ${esperado})`);
  if (!/property=["']og:image["']/i.test(head)) aviso('sem og:image');

  const titulo = (head.match(/<title>([\s\S]*?)<\/title>/i) || [])[1];
  if (!titulo || !titulo.trim()) aviso('<title> vazio');
  const desc = (head.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i) || [])[1];
  if (!desc || !desc.trim()) aviso('meta description vazia');

  for (const m of head.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let dados;
    try { dados = JSON.parse(m[1]); } catch (e) { erro('JSON-LD inválido: ' + e.message); continue; }
    for (const d of [].concat(dados)) {
      const id = d && d.mainEntityOfPage && (d.mainEntityOfPage['@id'] || d.mainEntityOfPage);
      if (id && id !== esperado) erro(`JSON-LD mainEntityOfPage aponta para ${id} (deveria ser ${esperado})`);
    }
  }

  if (!/favicon\.svg/.test(head)) erro('ícone favicon.svg ausente');
  if (!/favicon-192\.png/.test(head)) erro('ícone favicon-192.png ausente');
  if (!/rel=["']apple-touch-icon["']/.test(head)) erro('apple-touch-icon ausente');
  if (!html.includes(GA4)) erro(`GA4 (${GA4}) ausente`);
  if (!html.includes(GTM)) erro(`GTM (${GTM}) ausente`);
}

const linhas = [];
linhas.push(`## Verificador do <head> — ${lista.length} páginas`);
linhas.push(erros.length ? `❌ ${erros.length} erro(s)` : '✅ Nenhum erro');
for (const e of erros) linhas.push(`- ❌ ${e}`);
for (const a of avisos) linhas.push(`- ⚠️ ${a}`);
const texto = linhas.join('\n');
console.log(texto);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto + '\n');
process.exit(erros.length ? 1 : 0);
