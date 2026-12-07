// Verificações estáticas do site e das peças de divulgação (sem rede e sem dependências).
// Uso: node tools/check.mjs
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { SITE_ROOT } from './serve.mjs';

const results = [];
const pass = (name, detail = '') => results.push({ ok: true, name, detail });
const fail = (name, detail = '') => results.push({ ok: false, name, detail });
const check = (cond, name, detail = '') => (cond ? pass(name, detail) : fail(name, detail));

const rel = (p) => path.join(SITE_ROOT, p);
const exists = async (p) => Boolean(await stat(p).catch(() => null));

/* ---------- Leitura de dimensões de imagem ---------- */
function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i += 1; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isSof) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

/* ---------- Contraste WCAG 2.2 ---------- */
function luminance(hex) {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const [r, g, b] = [0, 2, 4].map((k) => parseInt(full.slice(k, k + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/* ---------- HTML ---------- */
function tags(html, name) {
  const re = new RegExp(`<${name}\\b([^>]*)>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(html))) {
    const attrs = {};
    const ar = /([\w:-]+)\s*=\s*"([^"]*)"/g;
    let a;
    while ((a = ar.exec(m[1]))) attrs[a[1].toLowerCase()] = a[2].replace(/&amp;/g, '&');
    out.push(attrs);
  }
  return out;
}

async function main() {
  const cfg = JSON.parse(await readFile(rel('site.config.json'), 'utf8'));
  const html = await readFile(rel('index.html'), 'utf8');
  const site = cfg.siteUrl;

  // Cabeçalho e Open Graph (requisitos documentados para a prévia de links do WhatsApp).
  const headEnd = Buffer.byteLength(html.slice(0, html.indexOf('</head>')), 'utf8');
  check(headEnd > 0 && headEnd < 300 * 1024, '<head> nos primeiros 300 KB', `${(headEnd / 1024).toFixed(1)} KB`);
  const metas = tags(html, 'meta');
  const meta = (key) => (metas.find((m) => m.property === key || m.name === key) || {}).content;
  const canonical = (tags(html, 'link').find((l) => l.rel === 'canonical') || {}).href;
  check(/<title>[^<]{10,70}<\/title>/.test(html), 'Título com 10 a 70 caracteres');
  const desc = meta('description') || '';
  check(desc.length >= 70 && desc.length <= 170, 'Meta description com 70 a 170 caracteres', `${desc.length}`);
  check(canonical === site, 'Canonical igual a siteUrl', canonical);
  check(meta('og:url') === site, 'og:url igual a siteUrl', meta('og:url'));
  check(meta('og:image') === `${site}assets/img/og-image.jpg`, 'og:image absoluta apontando para og-image.jpg', meta('og:image'));
  ['og:title', 'og:description', 'og:image:alt'].forEach((k) => check(Boolean(meta(k)), `${k} presente`));

  const og = await readFile(rel('assets/img/og-image.jpg')).catch(() => null);
  if (og) {
    const size = jpegSize(og);
    check(og.length < 600 * 1024, 'og-image.jpg menor que 600 KB', `${(og.length / 1024).toFixed(1)} KB`);
    check(size && size.width === 1200 && size.height === 630, 'og-image.jpg com 1200x630', size ? `${size.width}x${size.height}` : 'ilegível');
    check(Number(meta('og:image:width')) === size?.width && Number(meta('og:image:height')) === size?.height, 'og:image:width/height batem com o arquivo');
  } else fail('og-image.jpg existe', 'rode node tools/render.mjs');

  // JSON-LD
  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  try {
    const ld = JSON.parse(ldMatch ? ldMatch[1] : '');
    check(ld.url === site && ld.telephone === cfg.phoneE164 && ld.email === cfg.email, 'JSON-LD válido e coerente com a configuração');
  } catch (e) {
    fail('JSON-LD válido', e.message);
  }

  // Contatos
  const anchors = tags(html, 'a');
  const hrefs = anchors.map((a) => a.href || '');
  const tel = hrefs.filter((h) => h.startsWith('tel:'));
  const mail = hrefs.filter((h) => h.startsWith('mailto:'));
  const wa = hrefs.filter((h) => h.includes('wa.me/'));
  check(tel.length > 0 && tel.every((h) => h === `tel:${cfg.phoneE164}`), 'Links tel: usam o número configurado', `${tel.length} link(s)`);
  check(mail.length > 0 && mail.every((h) => h.startsWith(`mailto:${cfg.email}`)), 'Links mailto: usam o e-mail configurado', `${mail.length} link(s)`);
  const waBad = wa.filter((h) => {
    try {
      const u = new URL(h);
      return u.hostname !== 'wa.me' || u.pathname !== `/${cfg.whatsappNumber}` || !(u.searchParams.get('text') || '').trim();
    } catch { return true; }
  });
  check(wa.length > 0 && waBad.length === 0, 'Links wa.me com número configurado e mensagem pronta', `${wa.length} link(s)${waBad.length ? `; inválidos: ${waBad.join(', ')}` : ''}`);
  const visible = html.replace(/<[^>]+>/g, ' ');
  check(visible.includes(cfg.phoneDisplay) && visible.includes(cfg.email), 'Telefone e e-mail visíveis como texto');

  // Links externos abertos em nova aba
  const blankNoRel = anchors.filter((a) => a.target === '_blank' && !/noopener/.test(a.rel || ''));
  check(blankNoRel.length === 0, 'target="_blank" sempre com rel="noopener"', blankNoRel.map((a) => a.href).join(', '));

  // Recursos locais e âncoras
  const localRefs = [
    ...tags(html, 'link').map((l) => l.href),
    ...tags(html, 'script').map((s) => s.src),
    ...tags(html, 'img').map((i) => i.src),
    ...hrefs,
  ].filter((r) => r && !/^(https?:|mailto:|tel:|data:|#)/.test(r));
  const missing = [];
  for (const r of localRefs) if (!(await exists(rel(r.split(/[?#]/)[0])))) missing.push(r);
  check(missing.length === 0, 'Arquivos locais referenciados existem', missing.join(', ') || `${localRefs.length} referência(s)`);
  const external = [...tags(html, 'script').map((s) => s.src), ...tags(html, 'link').filter((l) => l.rel === 'stylesheet').map((l) => l.href)].filter((r) => r && /^https?:/.test(r));
  check(external.length === 0, 'Sem scripts ou estilos de terceiros (privacidade e desempenho)', external.join(', '));
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
  check(dupIds.length === 0, 'IDs únicos', dupIds.join(', '));
  const brokenAnchors = hrefs.filter((h) => h.startsWith('#') && h.length > 1 && !ids.includes(h.slice(1)));
  check(brokenAnchors.length === 0, 'Âncoras internas apontam para IDs existentes', brokenAnchors.join(', '));
  const imgsNoAlt = tags(html, 'img').filter((i) => !('alt' in i));
  check(imgsNoAlt.length === 0, 'Imagens com atributo alt');
  check(/<html lang="pt-BR">/.test(html), 'Idioma declarado (pt-BR)');

  // Peças de divulgação
  const bannerSrc = await stat(rel('divulgacao/banner.html'));
  const cfgStat = await stat(rel('site.config.json'));
  const bannerHtml = await readFile(rel('divulgacao/banner.html'), 'utf8');
  const displayUrl = site.replace(/^https?:\/\//, '').replace(/\/$/, '');
  check(bannerHtml.includes(`id="v-url">${displayUrl}<`), 'divulgacao/banner.html com URL padrão igual a siteUrl', displayUrl);
  if (og) {
    const ogStat = await stat(rel('assets/img/og-image.jpg'));
    check(ogStat.mtimeMs >= Math.max(bannerSrc.mtimeMs, cfgStat.mtimeMs) - 1000, 'assets/img/og-image.jpg gerado depois da última alteração do modelo/configuração');
  }
  for (const [file, w, h] of [
    ['divulgacao/synapse-banner-feed-1080x1350.png', 1080, 1350],
    ['divulgacao/synapse-banner-status-1080x1920.png', 1080, 1920],
    ['assets/img/apple-touch-icon.png', 180, 180],
  ]) {
    const buf = await readFile(rel(file)).catch(() => null);
    if (!buf) { fail(`${file} existe`, 'rode node tools/render.mjs'); continue; }
    const size = pngSize(buf);
    check(size && size.width === w && size.height === h, `${file} com ${w}x${h}`, size ? `${size.width}x${size.height}` : 'ilegível');
    if (file.startsWith('divulgacao/')) {
      const st = await stat(rel(file));
      check(st.mtimeMs >= Math.max(bannerSrc.mtimeMs, cfgStat.mtimeMs) - 1000, `${file} gerado depois da última alteração do modelo/configuração`);
    }
  }
  const share = await readFile(rel('divulgacao/mensagem-whatsapp.txt'), 'utf8').catch(() => '');
  check(share.includes(site) && share.includes(cfg.phoneDisplay) && share.includes(cfg.email), 'Mensagem de divulgação com link, telefone e e-mail atuais');
  for (const f of ['robots.txt', 'sitemap.xml']) {
    const txt = await readFile(rel(f), 'utf8').catch(() => '');
    check(txt.includes(site), `${f} aponta para siteUrl`);
  }

  // Arquivos citados no CSS (fontes, imagens) e fontes WOFF2 válidas e leves.
  const css = await readFile(rel('assets/css/site.css'), 'utf8');
  const cssRefs = [...css.matchAll(/url\(\s*["']?(?!data:|%23|#)([^"')]+)["']?\s*\)/g)].map((m) => m[1]);
  const cssMissing = [];
  for (const ref of cssRefs) if (!(await exists(path.join(SITE_ROOT, 'assets/css', ref)))) cssMissing.push(ref);
  check(cssMissing.length === 0, 'Arquivos citados no CSS existem', cssMissing.join(', ') || `${cssRefs.length} referência(s)`);
  for (const font of ['space-grotesk-latin.woff2', 'instrument-serif-italic-latin.woff2']) {
    const buf = await readFile(rel(`assets/fonts/${font}`)).catch(() => null);
    check(Boolean(buf) && buf.toString('latin1', 0, 4) === 'wOF2' && buf.length < 60 * 1024, `Fonte ${font} em WOFF2 com menos de 60 KB`, buf ? `${(buf.length / 1024).toFixed(1)} KB` : 'ausente');
  }
  check(await exists(rel('assets/fonts/OFL-SpaceGrotesk.txt')) && await exists(rel('assets/fonts/OFL-InstrumentSerif.txt')), 'Licenças OFL das fontes junto dos arquivos');
  // Fonte pré-carregada precisa de crossorigin; sem ele o navegador baixa o arquivo duas vezes.
  const preloadTag = (html.match(/<link\b[^>]*rel="preload"[^>]*as="font"[^>]*>/i) || [''])[0];
  check(/\bcrossorigin\b/.test(preloadTag) && /href="assets\/fonts\/[^"]+\.woff2"/.test(preloadTag), 'Pré-carregamento da fonte de títulos com crossorigin', preloadTag ? 'ok' : 'ausente');

  // Contraste dos pares de cor usados em texto (AA: 4,5:1 texto comum; 3:1 texto grande/marcas gráficas),
  // conferido nos dois temas: tokens de :root (escuro) e de html[data-theme="light"] (claro, herda o resto).
  const blockOf = (selector) => {
    const i = css.indexOf(selector);
    if (i < 0) return '';
    return css.slice(i, css.indexOf('\n}', i));
  };
  const readTokens = (text) => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)].map((m) => [m[1], m[2]]));
  const darkTokens = readTokens(blockOf(':root {'));
  const lightTokens = { ...darkTokens, ...readTokens(blockOf('html[data-theme="light"] {')) };
  check(Object.keys(lightTokens).length > Object.keys(darkTokens).length - 1 && blockOf('html[data-theme="light"] {').length > 0,
    'Tema claro definido em html[data-theme="light"]', 'bloco de tokens do tema claro ausente');
  // O fundo animado da abertura (WebGL) não é uma cor fixa: o contraste dele é medido em pixels
  // reais por `node tools/render.mjs --cinema` (qa/cinema/relatorio.json).
  const pairs = [
    ['ink', 'bg', 4.5, 'texto principal'],
    ['ink-2', 'bg', 4.5, 'texto secundário'],
    ['ink-2', 'surface', 4.5, 'texto secundário nos cartões'],
    ['ink-2', 'surface-2', 4.5, 'texto secundário nos cartões (topo do degradê)'],
    ['muted', 'bg', 4.5, 'texto discreto (fundo da página)'],
    ['muted', 'bg-2', 4.5, 'texto discreto (fundo alternado)'],
    ['muted', 'surface', 4.5, 'texto discreto (cartões)'],
    ['muted', 'surface-2', 4.5, 'texto discreto (topo dos cartões)'],
    ['accent', 'bg', 4.5, 'sobretítulos e links'],
    ['accent', 'surface-2', 4.5, 'links nos cartões'],
    ['accent-2', 'bg', 4.5, 'destaques em itálico'],
    ['grad-a', 'bg', 4.5, 'início do gradiente do título'],
    ['grad-b', 'bg', 4.5, 'fim do gradiente do título'],
    ['on-brand', 'brand', 4.5, 'botão principal'],
    ['on-brand', 'brand-strong', 4.5, 'botão principal (hover e pressionado)'],
    ['brand', 'bg', 3, 'contorno do botão principal sobre a página'],
    ['chip-ok-ink', 'chip-ok-bg', 4.5, 'selo Entregue'],
    ['chip-plan-ink', 'chip-plan-bg', 4.5, 'selo Planejado'],
    ['#5d5047', '#ffffff', 4.5, 'legendas do painel da cena'],
    ['#5d5047', '#f3e9e0', 4.5, 'selo "Dados de exemplo" do painel da cena'],
    ['paper-ink', 'paper', 4.5, 'texto do painel da cena'],
    ['#f3efec', '#151313', 4.5, 'texto das telas da vitrine (sempre escuras)'],
    ['#a9a19c', '#151313', 4.5, 'barra de endereço das telas da vitrine'],
    ['#ffffff', '#b0304a', 4.5, 'botão Aprovar e Exportar nas telas da vitrine'],
  ];
  for (const [theme, tokens] of [['escuro', darkTokens], ['claro', lightTokens]]) {
    const t = (k) => (k.startsWith('#') ? k : tokens[k]);
    for (const [fg, bg, min, label] of pairs) {
      const a = t(fg);
      const b = t(bg);
      if (!a || !b) { fail(`Contraste (${theme}): ${label}`, `token ausente (${fg} / ${bg})`); continue; }
      const ratio = contrast(a, b);
      check(ratio >= min, `Contraste ${ratio.toFixed(2)}:1 ≥ ${min} — ${label} (tema ${theme})`, `${a} sobre ${b}`);
    }
  }

  // Demonstração do Órbita (assets/css/orbita.css): tokens do Órbita nos dois temas. A Galáxia usa os tokens
  // escuros nos dois temas, com o painel sobre rgba(15, 15, 18, .78), medido aqui como #0F0F12.
  const orbCss = await readFile(rel('assets/css/orbita.css'), 'utf8');
  const orbBlock = (selector) => { const i = orbCss.indexOf(selector); return i < 0 ? '' : orbCss.slice(i, orbCss.indexOf('\n}', i)); };
  const orbDark = readTokens(orbBlock('.orb, .orb-portal, .orb .gx'));
  const orbLight = { ...orbDark, ...readTokens(orbBlock('html[data-theme="light"] .orb, html[data-theme="light"] .orb-portal {')) };
  check(Object.keys(orbDark).length > 20 && Object.keys(orbLight).length > 20, 'Tokens do Órbita nos dois temas (orbita.css)', `${Object.keys(orbDark).length} tokens`);
  const orbPairs = [
    ['texto', 'fundo', 4.5, 'texto principal sobre o fundo do aplicativo'],
    ['texto', 'fundo-2', 4.5, 'texto dos cartões e indicadores'],
    ['texto-2', 'fundo-2', 4.5, 'rótulos dos indicadores e itens de lista'],
    ['texto-2', 'fundo-3', 4.5, 'rótulos sobre o indicador em foco'],
    ['texto-3', 'fundo', 4.5, 'migalhas, rótulos do topo e do trilho'],
    ['texto-3', 'fundo-2', 4.5, 'subtítulos, eixos dos gráficos e apoios'],
    ['texto-3', 'fundo-3', 4.5, 'cabeçalho das tabelas'],
    ['texto-c', 'fundo-2', 4.5, 'células das tabelas'],
    ['critico', 'fundo-2', 4.5, 'variação desfavorável e atrasos nas tabelas'],
    ['ok', 'fundo-2', 4.5, 'variação favorável'],
    ['alerta', 'fundo-2', 4.5, 'atraso moderado nas tabelas'],
    ['texto', 'dica-fundo', 4.5, 'texto do balão dos gráficos'],
    ['texto-2', 'dica-fundo', 4.5, 'rótulos do balão dos gráficos'],
    ['fundo', 'texto', 4.5, 'botão principal (Apresentar)'],
    ['neutro', 'fundo-2', 3, 'barras "demais em aberto" (marca gráfica)'],
    ['g-neutro-b', 'fundo-2', 3, 'colunas e barras neutras (marca gráfica)'],
    ['s1', 'fundo-2', 3, 'série Eficiência'], ['s2', 'fundo-2', 3, 'série Controle'], ['s3', 'fundo-2', 3, 'série Fluxo'], ['s4', 'fundo-2', 3, 'série Aging'],
  ];
  for (const [theme, tokens] of [['escuro', orbDark], ['claro', orbLight]]) {
    for (const [fg, bg, min, label] of orbPairs) {
      const a = tokens[fg], b = tokens[bg];
      if (!a || !b) { fail(`Contraste do Órbita (${theme}): ${label}`, `token ausente (${fg} / ${bg})`); continue; }
      const ratio = contrast(a, b);
      check(ratio >= min, `Contraste ${ratio.toFixed(2)}:1 ≥ ${min} — Órbita: ${label} (tema ${theme})`, `${a} sobre ${b}`);
    }
  }
  for (const [fg, bg, min, label] of [
    ['texto', '#0F0F12', 4.5, 'Galáxia: título e valores do painel'],
    ['texto-2', '#0F0F12', 4.5, 'Galáxia: itens e legendas do painel'],
    ['texto-3', '#0F0F12', 4.5, 'Galáxia: sobretítulo, contadores e nota'],
    ['texto-2', '#16161A', 4.5, 'Galáxia: dica sobre um planeta ou lua'],
  ]) {
    const a = orbDark[fg], ratio = a ? contrast(a, bg) : 0;
    check(ratio >= min, `Contraste ${ratio.toFixed(2)}:1 ≥ ${min} — ${label}`, `${a} sobre ${bg}`);
  }

  const failed = results.filter((r) => !r.ok);
  results.forEach((r) => console.log(`${r.ok ? 'OK   ' : 'FALHA'} ${r.name}${r.detail ? ` (${r.detail})` : ''}`));
  console.log(`\n${results.length - failed.length}/${results.length} verificações aprovadas.`);
  if (cfg.siteUrlIsProvisional) console.log('Aviso: siteUrl ainda é provisória em site.config.json.');
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error('Falha:', error.message);
  process.exitCode = 1;
});
