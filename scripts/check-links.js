// scripts/check-links.js
// Procura links e imagens quebrados nas páginas. SÓ LÊ — nunca altera nada.
// Link/imagem INTERNO que não existe = ERRO (workflow fica vermelho).
// Link EXTERNO fora do ar = só AVISO. Âncora (#algo) que não existe = só AVISO.
const fs = require('fs');
const path = require('path');

const PREFIXO = '/vesiuol/';
const SITE = 'https://vesiuol.github.io/vesiuol/';
// não testados: bloqueiam robô (redes sociais) ou não são páginas (fontes, tags do Google)
const PULAR = /^https?:\/\/([^/]*\.)?(tiktok|instagram|facebook|twitter|x|linkedin)\.com|googletagmanager\.com|fonts\.(googleapis|gstatic)\.com|placehold\.co/i;
const IGNORAR = new Set(['.git', 'node_modules', 'partials', 'assets', 'data', 'scripts']);

function paginas(dir, saida = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!IGNORAR.has(e.name)) paginas(path.join(dir, e.name), saida); }
    else if (e.name.endsWith('.html')) saida.push(path.join(dir, e.name));
  }
  return saida;
}

function resolverInterno(origem, href) {
  let alvo = href.split('#')[0].split('?')[0];
  let abs;
  if (alvo === '') abs = origem;
  else if (alvo.startsWith(PREFIXO)) abs = path.join('.', alvo.slice(PREFIXO.length));
  else if (alvo.startsWith('/')) return null; // fora do site (raiz do domínio) — não confere
  else abs = path.join(path.dirname(origem), alvo);
  if (alvo.endsWith('/') || alvo === PREFIXO.slice(0, -1)) abs = path.join(abs, 'index.html');
  else if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) abs = path.join(abs, 'index.html');
  return abs;
}

const erros = [], avisos = [], externos = new Map();
const lista = paginas('.').sort();

for (const arq of lista) {
  const nome = path.relative('.', arq).split(path.sep).join('/');
  const html = fs.readFileSync(arq, 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, (m) => m.replace(/>[\s\S]*<\/script>/i, '></script>')) // mantém o src, descarta o código
    .replace(/<style[\s\S]*?<\/style>/gi, '');
  const refs = [...html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)].map((m) => m[1].trim());
  for (const ref of refs) {
    if (!ref || /^(mailto:|tel:|javascript:|data:|sms:)/i.test(ref)) continue;
    if (ref.startsWith(SITE)) { // endereço completo do próprio site: confere como link interno
      const interno = PREFIXO + ref.slice(SITE.length);
      const d = resolverInterno(arq, interno);
      if (d && !fs.existsSync(d)) erros.push(`${nome}: link interno quebrado → ${ref}`);
      continue;
    }
    if (/^https?:\/\//i.test(ref) || ref.startsWith('//')) {
      const url = ref.startsWith('//') ? 'https:' + ref : ref;
      if (PULAR.test(url)) continue;
      if (!externos.has(url)) externos.set(url, nome);
      continue;
    }
    const destino = resolverInterno(arq, ref);
    if (!destino) continue;
    if (!fs.existsSync(destino)) { erros.push(`${nome}: link interno quebrado → ${ref}`); continue; }
    const ancora = ref.includes('#') ? ref.split('#')[1] : '';
    if (ancora && destino.endsWith('.html')) {
      const alvoHtml = fs.readFileSync(destino, 'utf8');
      if (!new RegExp(`id=["']${ancora.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`).test(alvoHtml)) {
        avisos.push(`${nome}: âncora #${ancora} não encontrada em ${path.relative('.', destino)}`);
      }
    }
  }
}

async function testar(url) {
  for (const metodo of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method: metodo, redirect: 'follow', signal: AbortSignal.timeout(10000), headers: { 'user-agent': 'vesiuol-check-links' } });
      if (r.status < 400) return null;
      if (metodo === 'GET') return 'HTTP ' + r.status;
    } catch (e) { if (metodo === 'GET') return e.name === 'TimeoutError' ? 'sem resposta em 10s' : 'sem conexão'; }
  }
  return null;
}

(async () => {
  const urls = [...externos.keys()];
  for (let i = 0; i < urls.length; i += 5) {
    await Promise.all(urls.slice(i, i + 5).map(async (u) => {
      const problema = await testar(u);
      if (problema) avisos.push(`${externos.get(u)}: link externo com problema (${problema}) → ${u}`);
    }));
  }
  const linhas = [`## Verificador de links — ${lista.length} páginas, ${urls.length} links externos`];
  linhas.push(erros.length ? `❌ ${erros.length} erro(s)` : '✅ Nenhum link interno quebrado');
  for (const e of erros) linhas.push(`- ❌ ${e}`);
  for (const a of avisos) linhas.push(`- ⚠️ ${a}`);
  const texto = linhas.join('\n');
  console.log(texto);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto + '\n');
  process.exit(erros.length ? 1 : 0);
})();
