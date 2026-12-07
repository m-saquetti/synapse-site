// Troca o endereço público do site em todos os arquivos que o citam e atualiza site.config.json.
// Uso: node tools/set-url.mjs https://seudominio.com.br/
// Depois: node tools/render.mjs && node tools/check.mjs
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SITE_ROOT } from './serve.mjs';

const FILES = ['index.html', 'robots.txt', 'sitemap.xml', 'divulgacao/mensagem-whatsapp.txt'];
const stripUrl = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');

async function main() {
  let next = (process.argv[2] || '').trim();
  if (!next) throw new Error('Informe a nova URL. Ex.: node tools/set-url.mjs https://seudominio.com.br/');
  let parsed;
  try {
    parsed = new URL(next);
  } catch {
    throw new Error(`URL inválida: ${next}`);
  }
  if (parsed.protocol !== 'https:') throw new Error('Use https:// (a prévia do WhatsApp e o navegador exigem conexão segura).');
  if (parsed.search || parsed.hash) throw new Error('A URL base não deve ter ? nem #.');
  next = parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`;

  const cfgPath = path.join(SITE_ROOT, 'site.config.json');
  const cfg = JSON.parse(await readFile(cfgPath, 'utf8'));
  const prev = cfg.siteUrl;
  if (prev === next && !cfg.siteUrlIsProvisional) {
    console.log('A URL já está configurada:', next);
    return;
  }
  for (const file of prev === next ? [] : FILES) {
    const full = path.join(SITE_ROOT, file);
    const text = await readFile(full, 'utf8');
    const count = text.split(prev).length - 1;
    await writeFile(full, text.split(prev).join(next), 'utf8');
    console.log(`${String(count).padStart(3)} troca(s) em ${file}`);
  }
  if (prev !== next) {
    const bannerPath = path.join(SITE_ROOT, 'divulgacao/banner.html');
    const bannerHtml = await readFile(bannerPath, 'utf8');
    const prevDisplay = `id="v-url">${stripUrl(prev)}<`;
    const nextDisplay = `id="v-url">${stripUrl(next)}<`;
    const count = bannerHtml.split(prevDisplay).length - 1;
    await writeFile(bannerPath, bannerHtml.split(prevDisplay).join(nextDisplay), 'utf8');
    console.log(`${String(count).padStart(3)} troca(s) em divulgacao/banner.html`);
  }
  cfg.siteUrl = next;
  cfg.siteUrlIsProvisional = false;
  await writeFile(cfgPath, `${JSON.stringify(cfg, null, 2)}\n`, 'utf8');
  console.log(`siteUrl: ${prev} → ${next}`);
  console.log('Agora gere as imagens de novo: node tools/render.mjs && node tools/check.mjs');
}

main().catch((error) => {
  console.error('Falha:', error.message);
  process.exitCode = 1;
});
