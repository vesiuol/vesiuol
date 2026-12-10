// scripts/check-js.js
// Procura erros de sintaxe e arquivos cortados. SÓ LÊ — nunca altera nada.
// Confere: <script> dentro das páginas, arquivos .js (assets/ e scripts/), arquivos .json,
// HTML cortado (sem </html>) e .js/.css que começam com "<" (HTML no lugar errado).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const IGNORAR = new Set(['.git', 'node_modules']);
function arquivos(dir, saida = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!IGNORAR.has(e.name)) arquivos(path.join(dir, e.name), saida); }
    else saida.push(path.join(dir, e.name));
  }
  return saida;
}

const erros = [];
const todos = arquivos('.').map((f) => path.relative('.', f).split(path.sep).join('/')).sort();
let nHtml = 0, nJs = 0, nJson = 0, nInline = 0;

for (const f of todos) {
  const ext = path.extname(f);
  if (ext === '.html' && !f.startsWith('partials/')) {
    nHtml++;
    const html = fs.readFileSync(f, 'utf8');
    if (!/<\/html>\s*$/i.test(html)) erros.push(`${f}: HTML cortado (não termina em </html>)`);
    for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const attrs = m[1], codigo = m[2];
      if (/\bsrc=/.test(attrs) || !codigo.trim()) continue;
      const tipo = (attrs.match(/type=["']([^"']+)["']/i) || [])[1] || '';
      nInline++;
      if (/ld\+json|json/i.test(tipo)) {
        try { JSON.parse(codigo); } catch (e) { erros.push(`${f}: JSON inline inválido — ${e.message}`); }
      } else if (/module/i.test(tipo)) {
        continue;
      } else if (tipo === '' || /javascript/i.test(tipo)) {
        try { new vm.Script(codigo); } catch (e) { erros.push(`${f}: erro de sintaxe em <script> inline — ${e.message}`); }
      }
    }
  } else if (ext === '.js') {
    nJs++;
    const primeiro = fs.readFileSync(f, 'utf8').trimStart().charAt(0);
    if (primeiro === '<') erros.push(`${f}: começa com "<" (HTML no lugar de JavaScript)`);
    const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
    if (r.status !== 0) erros.push(`${f}: erro de sintaxe — ${(r.stderr || '').split('\n').find((l) => /Error/.test(l)) || 'ver log'}`);
  } else if (ext === '.css') {
    if (fs.readFileSync(f, 'utf8').trimStart().charAt(0) === '<') erros.push(`${f}: começa com "<" (HTML no lugar de CSS)`);
  } else if (ext === '.json') {
    nJson++;
    try { JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { erros.push(`${f}: JSON inválido ou cortado — ${e.message}`); }
  }
}

const linhas = [`## Verificador de JavaScript — ${nHtml} páginas (${nInline} scripts inline), ${nJs} arquivos .js, ${nJson} .json`];
linhas.push(erros.length ? `❌ ${erros.length} erro(s)` : '✅ Nenhum erro');
for (const e of erros) linhas.push(`- ❌ ${e}`);
const texto = linhas.join('\n');
console.log(texto);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto + '\n');
process.exit(erros.length ? 1 : 0);
