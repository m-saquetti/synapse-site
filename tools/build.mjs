// Monta dist/ só com o que vai ao ar: index.html, robots.txt, sitemap.xml e assets/.
// Ficam de fora qa/, tools/, divulgacao/ (banners são para redes sociais), README e site.config.json.
// Uso: node tools/build.mjs        (o workflow .github/workflows/pages.yml roda o mesmo comando)
import { cp, mkdir, readFile, rm, stat, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const FILES = ['index.html', 'robots.txt', 'sitemap.xml'];
const DIRS = ['assets'];

async function exists(p) {
  try { await stat(p); return true; } catch { return false; }
}

async function sizeOf(dir) {
  let total = 0;
  let count = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = await sizeOf(full);
      total += sub.total;
      count += sub.count;
    } else {
      total += (await stat(full)).size;
      count += 1;
    }
  }
  return { total, count };
}

/** Todo href/src local de index.html precisa existir em dist/ (pega link quebrado antes de publicar). */
async function checkReferences(html) {
  const missing = [];
  const re = /\b(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g;
  for (const [, ref] of html.matchAll(re)) {
    if (/^(?:[a-z]+:|\/\/|#)/i.test(ref) || ref === '' || ref === './') continue;
    if (ref.startsWith('/')) { missing.push(`${ref} (caminho absoluto quebra em /synapse-site/)`); continue; }
    if (!(await exists(path.join(DIST, ref)))) missing.push(ref);
  }
  return missing;
}

async function main() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  for (const file of FILES) {
    if (!(await exists(path.join(ROOT, file)))) throw new Error(`Arquivo obrigatório ausente: ${file}`);
    await cp(path.join(ROOT, file), path.join(DIST, file));
  }
  for (const dir of DIRS) await cp(path.join(ROOT, dir), path.join(DIST, dir), { recursive: true });
  // Sem Jekyll: o GitHub Pages serve os arquivos como estão.
  await writeFile(path.join(DIST, '.nojekyll'), '');

  // Data de publicação no sitemap (só na cópia de dist/).
  const sitemapPath = path.join(DIST, 'sitemap.xml');
  const today = new Date().toISOString().slice(0, 10);
  const sitemap = await readFile(sitemapPath, 'utf8');
  await writeFile(sitemapPath, sitemap.replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${today}</lastmod>`));

  const html = await readFile(path.join(DIST, 'index.html'), 'utf8');
  const missing = await checkReferences(html);
  if (missing.length) throw new Error(`Referências quebradas em index.html:\n  ${missing.join('\n  ')}`);

  const { total, count } = await sizeOf(DIST);
  console.log(`dist/ pronto: ${count} arquivos, ${(total / 1024).toFixed(0)} KB. Referências locais de index.html: ok.`);
}

main().catch((err) => {
  console.error(`Falha no build: ${err.message}`);
  process.exitCode = 1;
});
