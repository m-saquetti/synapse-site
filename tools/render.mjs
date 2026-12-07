// Gera as imagens de divulgação e executa a verificação visual do site com Chrome/Edge headless,
// via Chrome DevTools Protocol, sem dependências npm.
//
// Uso:
//   node tools/render.mjs          -> banners (feed e status), og-image.jpg e apple-touch-icon.png
//   node tools/render.mjs --qa     -> capturas do site (celular e desktop) + checagens em qa/relatorio.json
//   node tools/render.mjs --cinema -> quadros da rolagem com movimento, contraste medido sobre o fundo WebGL
//                                     e desempenho da rolagem em qa/cinema/relatorio.json
//   CHROME_PATH=...                -> força o executável do navegador
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { SITE_ROOT, createStaticServer, listen } from './serve.mjs';

const OUT_OG_MAX_BYTES = 600 * 1024;

function findBrowser() {
  const env = process.env.CHROME_PATH;
  if (env && existsSync(env)) return env;
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(local, 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  const found = candidates.find((p) => p && existsSync(p));
  if (!found) throw new Error('Chrome ou Edge não encontrado. Defina CHROME_PATH com o caminho do executável.');
  return found;
}

async function launchBrowser({ gpu = false } = {}) {
  const exe = findBrowser();
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'synapse-render-'));
  const proc = spawn(exe, [
    '--headless=new', ...(gpu === 'hardware' ? ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] : gpu ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--disable-gpu']), '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-sync', '--mute-audio',
    '--force-color-profile=srgb', '--font-render-hinting=none',
    '--remote-debugging-port=0', `--user-data-dir=${userDir}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });

  const wsUrl = await new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('O navegador não abriu a porta de depuração em 30 s.')), 30000);
    proc.stderr.on('data', (chunk) => {
      buffer += chunk.toString();
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`O navegador encerrou antes de iniciar (código ${code}).`));
    });
  });
  return { exe, proc, wsUrl, userDir };
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject, timer, method } = this.pending.get(msg.id);
        clearTimeout(timer);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${method}: ${msg.error.message}`));
        else resolve(msg.result);
        return;
      }
      this.listeners.forEach((fn) => fn(msg));
    });
    ws.addEventListener('close', () => {
      this.pending.forEach(({ reject, method }) => reject(new Error(`${method}: conexão encerrada`)));
      this.pending.clear();
    });
  }

  static connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener('open', () => resolve(new CDP(ws)), { once: true });
      ws.addEventListener('error', () => reject(new Error('Falha ao conectar ao DevTools.')), { once: true });
    });
  }

  send(method, params = {}, sessionId, timeoutMs = 60000) {
    const id = ++this.nextId;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method}: sem resposta em ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  waitFor(predicate, timeoutMs = 30000, label = 'evento') {
    return new Promise((resolve, reject) => {
      const off = this.on((msg) => {
        if (predicate(msg)) {
          clearTimeout(timer);
          off();
          resolve(msg);
        }
      });
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Tempo esgotado aguardando ${label}.`));
      }, timeoutMs);
    });
  }

  close() {
    try { this.ws.close(); } catch { /* conexão já encerrada */ }
  }
}

/** Abre uma aba isolada e devolve helpers ligados à sessão. */
async function openPage(cdp, { width, height, dpr = 1, mobile = false, reducedMotion = false }) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params, timeout) => cdp.send(method, params, sessionId, timeout);
  const issues = [];
  const off = cdp.on((msg) => {
    if (msg.sessionId !== sessionId) return;
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      issues.push({ level: 'error', source: 'exception', text: (d.exception && d.exception.description) || d.text });
    } else if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'assert'].includes(msg.params.type)) {
      issues.push({ level: msg.params.type, source: 'console', text: msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ') });
    } else if (msg.method === 'Log.entryAdded' && ['error', 'warning'].includes(msg.params.entry.level)) {
      issues.push({ level: msg.params.entry.level, source: msg.params.entry.source, text: `${msg.params.entry.text} ${msg.params.entry.url || ''}`.trim() });
    }
  });
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Log.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' }] });

  async function evaluate(expression, awaitPromise = true) {
    const result = await s('Runtime.evaluate', { expression, awaitPromise, returnByValue: true });
    if (result.exceptionDetails) throw new Error(`Erro ao avaliar: ${result.exceptionDetails.exception?.description || result.exceptionDetails.text}`);
    return result.result.value;
  }

  async function navigate(url, readyExpression = 'document.readyState === "complete"') {
    const loaded = cdp.waitFor((m) => m.sessionId === sessionId && m.method === 'Page.loadEventFired', 30000, `carregamento de ${url}`);
    const nav = await s('Page.navigate', { url });
    if (nav.errorText) throw new Error(`Falha ao abrir ${url}: ${nav.errorText}`);
    await loaded;
    const deadline = Date.now() + 15000;
    while (!(await evaluate(`Boolean(${readyExpression})`))) {
      if (Date.now() > deadline) throw new Error(`Página não ficou pronta: ${readyExpression}`);
      await sleep(100);
    }
    await evaluate('document.fonts ? document.fonts.ready.then(() => true) : true');
  }

  async function screenshot(file, { format = 'png', quality, fullPage = false } = {}) {
    if (fullPage) {
      const metrics = await s('Page.getLayoutMetrics');
      const fullHeight = Math.min(20000, Math.ceil(metrics.cssContentSize.height));
      await s('Emulation.setDeviceMetricsOverride', { width, height: fullHeight, deviceScaleFactor: dpr, mobile });
      await sleep(400);
    }
    const params = { format, captureBeyondViewport: false, fromSurface: true };
    if (format === 'jpeg') params.quality = quality ?? 88;
    const { data } = await s('Page.captureScreenshot', params, 120000);
    const buffer = Buffer.from(data, 'base64');
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buffer);
    if (fullPage) await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
    return buffer.length;
  }

  async function close() {
    off();
    await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
  }

  return { s, evaluate, navigate, screenshot, close, issues };
}

async function loadConfig() {
  const raw = await readFile(path.join(SITE_ROOT, 'site.config.json'), 'utf8');
  const cfg = JSON.parse(raw);
  for (const key of ['siteUrl', 'phoneDisplay', 'email']) {
    if (typeof cfg[key] !== 'string' || !cfg[key].trim()) throw new Error(`site.config.json: campo "${key}" ausente.`);
  }
  if (!/^https:\/\/[^\s]+\/$/.test(cfg.siteUrl)) throw new Error('site.config.json: siteUrl deve ser absoluta, com https:// e barra final.');
  return cfg;
}

/**
 * Capturas reais da demonstração (tema escuro, movimento reduzido, 2x) usadas pelos banners em divulgacao/capturas/.
 * Assim o banner mostra exatamente o que o site entrega e se atualiza junto com ele.
 */
async function captureScreens(cdp, base) {
  const page = await openPage(cdp, { width: 1280, height: 1500, dpr: 2, reducedMotion: true });
  const shots = [];
  try {
    await page.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }] });
    await page.navigate(base, 'window.OrbDemo && document.querySelector("#demo .o-topo")');
    const jobs = [
      // Daily Operations: trilho, topo, indicadores e gráfico principal (recorte de 700 px de altura).
      { out: 'divulgacao/capturas/orbita-operacoes.jpg', go: "window.OrbDemo.ir('daily', 'visao')", rect: "(() => { const b = document.getElementById('demo').getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: Math.min(b.height, 700) }; })()" },
      // Galáxia: só o espaço 3D, sem o painel lateral.
      { out: 'divulgacao/capturas/orbita-galaxia.jpg', go: "window.OrbDemo.ir('projetos', 'galaxia')", rect: "(() => { const g = document.querySelector('#demo .gx-espaco').getBoundingClientRect(); const p = document.querySelector('#demo .gx-painel'); const right = p && getComputedStyle(p).position === 'absolute' ? p.getBoundingClientRect().left - 6 : g.right; return { x: g.left, y: g.top, w: right - g.left, h: g.height }; })()" },
    ];
    for (const job of jobs) {
      await page.evaluate(`(() => { ${job.go}; const d = document.getElementById('demo'); window.scrollTo(0, d.getBoundingClientRect().top + window.scrollY - 90); return true; })()`);
      await sleep(1600);
      const r = await page.evaluate(job.rect);
      if (!r || r.w < 200 || r.h < 200) throw new Error(`Captura inválida para ${job.out}: ${JSON.stringify(r)}`);
      // Coordenadas da janela + rolagem atual: o recorte do CDP é relativo ao documento. Sem captureBeyondViewport,
      // a janela não é redimensionada durante a captura (isso limpava o canvas da galáxia antes do redesenho).
      const scrollY = await page.evaluate('window.scrollY');
      const { data } = await page.s('Page.captureScreenshot', {
        format: 'jpeg', quality: 90, fromSurface: true, captureBeyondViewport: false,
        clip: { x: Math.round(r.x), y: Math.round(r.y + scrollY), width: Math.round(r.w), height: Math.round(r.h), scale: 1 },
      }, 120000);
      const file = path.join(SITE_ROOT, job.out);
      await mkdir(path.dirname(file), { recursive: true });
      const buffer = Buffer.from(data, 'base64');
      await writeFile(file, buffer);
      shots.push({ file: job.out, width: Math.round(r.w * 2), height: Math.round(r.h * 2), bytes: buffer.length, overflow: [], issues: [] });
    }
    shots.forEach((s) => { s.issues = page.issues.slice(); });
  } finally {
    await page.close();
  }
  return shots;
}

async function renderAssets(cdp, base) {
  const shots = await captureScreens(cdp, base);
  const cfg = await loadConfig();
  const q = new URLSearchParams({ url: cfg.siteUrl, phone: cfg.phoneDisplay, email: cfg.email });
  const jobs = [
    { f: 'feed', width: 1080, height: 1350, out: 'divulgacao/synapse-banner-feed-1080x1350.png', format: 'png' },
    { f: 'status', width: 1080, height: 1920, out: 'divulgacao/synapse-banner-status-1080x1920.png', format: 'png' },
    { f: 'og', width: 1200, height: 630, out: 'assets/img/og-image.jpg', format: 'jpeg', quality: 88 },
  ];
  const results = [...shots];
  for (const job of jobs) {
    const page = await openPage(cdp, { width: job.width, height: job.height });
    try {
      q.set('f', job.f);
      await page.navigate(`${base}divulgacao/banner.html?${q}`, 'window.__bannerReady === true');
      const overflow = await page.evaluate(`(() => {
        const c = document.querySelector('.canvas');
        const r = c.getBoundingClientRect();
        const cs = getComputedStyle(c);
        const box = {
          left: r.left + parseFloat(cs.paddingLeft),
          right: r.right - parseFloat(cs.paddingRight),
          top: r.top + parseFloat(cs.paddingTop),
          bottom: r.bottom - parseFloat(cs.paddingBottom),
        };
        const out = [];
        c.querySelectorAll('h1, .sub, .contacts, .row, .areas, .visual, .top').forEach((n) => {
          const b = n.getBoundingClientRect();
          if (getComputedStyle(n).display === 'none') return;
          if (b.right > box.right + 0.5 || b.bottom > box.bottom + 0.5 || b.left < box.left - 0.5 || b.top < box.top - 0.5) out.push(n.className || n.tagName);
          if (n.scrollWidth > n.clientWidth + 1 && !n.matches('svg, .visual')) out.push((n.className || n.tagName) + ' (texto cortado)');
        });
        // As telas não podem invadir o texto nem os contatos; cada captura precisa ter carregado.
        const vis = c.querySelector('.visual').getBoundingClientRect();
        const copy = c.querySelector('.copy').getBoundingClientRect();
        const cts = c.querySelector('.contacts').getBoundingClientRect();
        const cross = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
        c.querySelectorAll('.shot').forEach((s) => { if (cross(copy, s.getBoundingClientRect())) out.push('texto sobre as telas'); });
        c.querySelectorAll('.shot').forEach((s) => {
          const b = s.getBoundingClientRect();
          if (document.body.dataset.format !== 'og' && b.bottom > cts.top - 8) out.push(s.className + ' sobre os contatos');
          if (b.right > box.right + 0.5 || b.left < box.left - 0.5 || b.bottom > box.bottom + 0.5) out.push(s.className + ' fora da margem');
          const img = s.querySelector('img');
          if (!img || !img.complete || !img.naturalWidth) out.push(s.className + ' sem imagem');
        });
        if (document.body.dataset.format === 'feed') {
          const top = c.querySelector('.top').getBoundingClientRect();
          const ct = c.querySelector('.contacts').getBoundingClientRect();
          if (top.top < 135 || ct.bottom > 1215) out.push('marca ou contatos fora do quadrado central 1:1 (135..1215)');
        }
        return out;
      })()`);
      const bytes = await page.screenshot(path.join(SITE_ROOT, job.out), { format: job.format, quality: job.quality });
      results.push({ file: job.out, width: job.width, height: job.height, bytes, overflow, issues: page.issues.slice() });
      if (job.f === 'og' && bytes > OUT_OG_MAX_BYTES) throw new Error(`og-image com ${bytes} bytes; o limite do WhatsApp é 600 KB.`);
    } finally {
      await page.close();
    }
  }

  // Ícone para iOS: quadrado sem cantos transparentes (o sistema aplica a própria máscara).
  const icon = await openPage(cdp, { width: 180, height: 180 });
  try {
    const svg = (await readFile(path.join(SITE_ROOT, 'assets/img/favicon.svg'), 'utf8')).replace('rx="9"', 'rx="0"');
    await icon.navigate('about:blank');
    const { frameTree } = await icon.s('Page.getFrameTree');
    await icon.s('Page.setDocumentContent', {
      frameId: frameTree.frame.id,
      html: `<!doctype html><html><body style="margin:0;width:180px;height:180px;overflow:hidden">${svg.replace('<svg ', '<svg width="180" height="180" ')}</body></html>`,
    });
    await sleep(150);
    const bytes = await icon.screenshot(path.join(SITE_ROOT, 'assets/img/apple-touch-icon.png'));
    results.push({ file: 'assets/img/apple-touch-icon.png', width: 180, height: 180, bytes, overflow: [], issues: icon.issues.slice() });
  } finally {
    await icon.close();
  }
  return results;
}

async function runQa(cdp, base) {
  const report = { generatedAt: new Date().toISOString(), viewports: [] };
  const viewports = [
    { name: 'celular-390', width: 390, height: 844, dpr: 1, mobile: true },
    { name: 'tablet-820', width: 820, height: 1180, dpr: 1, mobile: true },
    { name: 'desktop-1440', width: 1440, height: 900, dpr: 1, mobile: false },
  ];
  for (const vp of viewports) {
    // reducedMotion=true deixa todo o conteúdo visível para a captura de página inteira.
    const page = await openPage(cdp, { ...vp, reducedMotion: true });
    try {
      await page.navigate(base, 'document.getElementById("demo").classList.contains("is-ready")');
      const layout = await page.evaluate(`(() => {
        const vw = document.documentElement.clientWidth;
        const offenders = [];
        document.querySelectorAll('body *').forEach((n) => {
          const r = n.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          if (n.closest('.tb-caixa, .o-subabas, .o-trilho-in, .gx-controles, .orb-portal, .pv-screen svg, .hero-bg, .visually-hidden, .skip-link, .marquee, .story-stage, .contact-glow')) return; // decorativos ou roláveis dentro do próprio contêiner (tabelas, abas, gaveta fechada)
          if (r.right > vw + 1) offenders.push((n.id ? '#' + n.id : n.tagName.toLowerCase() + '.' + [...n.classList].join('.')) + ' → ' + Math.round(r.right));
        });
        const smallTargets = [];
        document.querySelectorAll('a[href], button, select, summary, [tabindex="0"]').forEach((n) => {
          const r = n.getBoundingClientRect();
          if (r.width === 0 || n.closest('.visually-hidden') || n.classList.contains('skip-link')) return;
          if (r.height < 24 || r.width < 24) smallTargets.push((n.textContent || n.getAttribute('aria-label') || n.tagName).trim().slice(0, 40) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
        });
        const imgs = [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
        return { scrollWidth: document.documentElement.scrollWidth, viewport: vw, overflow: offenders.slice(0, 15), smallTargets: smallTargets.slice(0, 15), brokenImages: imgs };
      })()`);

      // Interações da demonstração (Órbita com dados fictícios), medindo o tempo de processamento de cada uma.
      const demo = await page.evaluate(`(async () => {
        const out = [];
        const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
        const onde = () => {
          const m = document.querySelector('#demo [data-migalhas]'), g = document.querySelector('.o-gaveta.aberta h2'), n = document.querySelector('#demo .tb-n');
          return [m && m.textContent.replace(/\\s+/g, ' ').trim(), g ? 'gaveta: ' + g.textContent : '', n ? n.textContent : ''].filter(Boolean).join(' · ');
        };
        const step = async (label, fn) => {
          const t0 = performance.now();
          fn();
          await frame();
          out.push({ label, ms: Math.round((performance.now() - t0) * 10) / 10, records: onde() });
        };
        const mudar = (sel, v) => { const s = document.querySelector(sel); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); };
        const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        out.push({ label: 'inicial', ms: 0, records: onde() });
        await step('período 90 dias', () => mudar('#demo [data-periodo]', '90'));
        await step('área Logística', () => mudar('#demo [data-area]', '3'));
        await step('clique no indicador de atrasadas', () => document.querySelectorAll('#demo button.kpi')[1].click());
        await step('registro na gaveta', () => document.querySelector('.o-gaveta tbody tr').click());
        const focoNaGaveta = Boolean(document.activeElement && document.activeElement.closest('.o-gaveta'));
        await step('Esc volta uma camada', esc);
        await step('Esc fecha a gaveta', esc);
        const plot = document.querySelector('#demo [data-plot="entregas"]');
        plot.focus();
        await step('seta para a direita no gráfico', () => plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
        const tooltipVisible = document.querySelector('.o-dica').classList.contains('on');
        const bars = document.querySelectorAll('#demo [data-plot="entregas"] .g-cresce-v').length;
        await step('Enter no gráfico', () => plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
        await step('fechar a gaveta', () => document.querySelector('[data-gaveta="fechar"]').click());
        await step('busca nos registros', () => { const i = document.getElementById('o-busca'); i.value = 'rota'; i.dispatchEvent(new Event('input', { bubbles: true })); });
        await new Promise((r) => setTimeout(r, 200));
        await step('Análises · Explorar', () => window.OrbDemo.ir('analises', 'explorar'));
        await step('tema Não conformidades', () => document.querySelector('#demo [data-tema="nc"]').click());
        await step('Análises · Desempenho', () => window.OrbDemo.ir('analises', 'desempenho'));
        await step('ordenar por fluxo', () => document.querySelector('#demo [data-ordenar="fluxo"]').click());
        await step('Projetos · Galáxia', () => window.OrbDemo.ir('projetos', 'galaxia'));
        await step('Projetos · Portfólio', () => window.OrbDemo.ir('projetos', 'portfolio'));
        await step('voltar: todas as áreas, 30 dias, Daily Operations', () => { mudar('#demo [data-area]', '-1'); mudar('#demo [data-periodo]', '30'); window.OrbDemo.ir('daily', 'visao'); });
        await step('filtro projetos planejados', () => document.querySelector('[data-filter="planejado"]').click());
        const visibleProjects = [...document.querySelectorAll('#lista-projetos .project-card')].filter((c) => !c.hidden).length;
        document.querySelector('[data-filter="all"]').click();
        return { steps: out, tooltipVisible, focoNaGaveta, visibleProjectsWhenPlanned: visibleProjects, bars };
      })()`);

      // Menu móvel: abre e fecha.
      let nav = null;
      if (vp.mobile && vp.width <= 900) {
        nav = await page.evaluate(`(async () => {
          const t = document.querySelector('.nav-toggle');
          t.click();
          await new Promise((r) => setTimeout(r, 50));
          const opened = t.getAttribute('aria-expanded') === 'true' && document.getElementById('menu-principal').classList.contains('is-open');
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
          const closed = t.getAttribute('aria-expanded') === 'false';
          return { opened, closed };
        })()`);
      }

      await page.evaluate('window.scrollTo(0, 0)');
      const shot = path.join(SITE_ROOT, 'qa', `${vp.name}.png`);
      await page.screenshot(shot, { fullPage: true });
      const demoShot = path.join(SITE_ROOT, 'qa', `${vp.name}-demo.png`);
      await page.evaluate('document.getElementById("demonstracao").scrollIntoView()');
      await sleep(200);
      await page.screenshot(demoShot);
      report.viewports.push({ ...vp, layout, demo, nav, issues: page.issues.slice(), screenshots: [path.relative(SITE_ROOT, shot), path.relative(SITE_ROOT, demoShot)] });
    } finally {
      await page.close();
    }
  }
  await writeFile(path.join(SITE_ROOT, 'qa', 'relatorio.json'), JSON.stringify(report, null, 2));
  return report;
}

/* ---------- Modo cinema: quadros com movimento, contraste sobre o WebGL e desempenho ---------- */

// Decodificador PNG mínimo (8 bits, RGB/RGBA, sem entrelaçamento), suficiente para as capturas do Chrome.
function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9];
      if (data[12] !== 0) throw new Error('PNG entrelaçado não suportado');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || ![2, 6].includes(colorType)) throw new Error(`PNG não suportado (bits ${bitDepth}, tipo ${colorType})`);
  const ch = colorType === 6 ? 4 : 3;
  const stride = width * ch;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= ch ? out[dst + x - ch] : 0;
      const b = y ? out[dst - stride + x] : 0;
      const c = x >= ch && y ? out[dst - stride + x - ch] : 0;
      let v = raw[src + x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[dst + x] = v & 255;
    }
  }
  return { width, height, ch, data: out };
}

const linear = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const relLum = (r, g, b) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
const hexLum = (hex) => relLum(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16));
const ratio = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

// Percentil 1 do contraste no fundo capturado. Funciona com texto claro e escuro.
function sampledContrast(img, rect) {
  const ratios = [];
  const foreground = rect.colors.map((c) => c.startsWith('#') ? hexLum(c) : relLum(...c.match(/[\d.]+/g).slice(0, 3).map(Number)));
  const x0 = Math.max(0, Math.floor(rect.x)); const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(img.width, Math.ceil(rect.x + rect.w)); const y1 = Math.min(img.height, Math.ceil(rect.y + rect.h));
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = (y * img.width + x) * img.ch;
      const bg = relLum(img.data[i], img.data[i + 1], img.data[i + 2]);
      ratios.push(Math.min(...foreground.map((fg) => ratio(fg, bg))));
    }
  }
  if (!ratios.length) return null;
  ratios.sort((p, q) => p - q);
  return ratios[Math.floor(ratios.length * 0.01)];
}

async function runCinema(cdp, base) {
  const theme = process.argv.includes('--light') ? 'light' : 'dark';
  const outDir = path.join(SITE_ROOT, 'qa', theme === 'light' ? 'cinema-claro' : 'cinema');
  await mkdir(outDir, { recursive: true });
  const report = { generatedAt: new Date().toISOString(), viewports: [] };
  const viewports = [
    { name: 'desktop-1440', width: 1440, height: 900, dpr: 1, mobile: false },
    { name: 'celular-390', width: 390, height: 844, dpr: 1, mobile: true },
    { name: 'tablet-820', width: 820, height: 1180, dpr: 1, mobile: true },
  ];
  // Texto da abertura e cor de cada um; mínimo exigido (4,5 texto comum; 3 para título grande).
  const TEXTS = [
    { sel: '.hero .eyebrow', min: 4.5, hide: 'visibility' },
    { sel: '.hero-title .line', min: 3, hide: 'visibility', each: true },
    { sel: '.hero .lead', min: 4.5, hide: 'visibility' },
    { sel: '.hero-areas li', min: 4.5, hide: 'color', each: true },
    { sel: '.scroll-cue', min: 4.5, hide: 'color' },
    { sel: '.hero-actions .btn-ghost-dark', min: 4.5, hide: 'color' },
    { sel: '.motion-toggle', min: 4.5, hide: 'color' },
  ];

  for (const vp of viewports) {
    const page = await openPage(cdp, { ...vp, reducedMotion: false });
    const vpReport = { ...vp, theme, frames: [], contrast: [], issues: [] };
    try {
      await page.s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
      await page.navigate(base, 'document.getElementById("demo").classList.contains("is-ready")');
      if (await page.evaluate('document.documentElement.dataset.theme') !== theme) throw new Error('Tema inesperado no teste de cinema');
      await sleep(1900); // entrada do título e do restante da abertura
      vpReport.field = await page.evaluate(`(() => {
        const hero = document.querySelector('.hero');
        const c = document.querySelector('.hero-canvas');
        let renderer = null;
        try { const gl = c.getContext('webgl'); const ext = gl && gl.getExtension('WEBGL_debug_renderer_info'); renderer = gl ? (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null; } catch (e) { renderer = 'erro: ' + e.message; }
        return { hasField: hero.classList.contains('has-field'), live: hero.classList.contains('is-live'), canvas: c.width + 'x' + c.height, renderer, motionReady: document.documentElement.classList.contains('motion-ready') };
      })()`);

      // Contraste: esconde o texto, captura o fundo real (shader + véu + grão) em 4 instantes e mede.
      const rects = await page.evaluate(`(() => {
        const spec = ${JSON.stringify(TEXTS)};
        return spec.flatMap((t) => [...document.querySelectorAll(t.sel)].slice(0, t.each ? 99 : 1).map((el, i) => {
          // Caixa do próprio texto (não a do elemento): cantos fora de uma pílula arredondada não contam.
          const range = document.createRange();
          range.selectNodeContents(el);
          const r = range.getBoundingClientRect();
          const gradient = el.querySelector('.text-gradient');
          const style = getComputedStyle(gradient || el);
          const colors = gradient ? ['--grad-a', '--grad-b'].map((v) => style.getPropertyValue(v).trim()) : [style.color];
          return { label: t.sel + (t.each ? ' #' + (i + 1) : ''), colors, min: t.min, x: r.left, y: r.top, w: r.width, h: r.height };
        }));
      })()`);
      const hideJs = `(${JSON.stringify(TEXTS)}).forEach((t) => document.querySelectorAll(t.sel).forEach((el) => { if (t.hide === 'color') el.style.color = 'transparent'; else el.style.visibility = 'hidden'; }))`;
      const showJs = `(${JSON.stringify(TEXTS)}).forEach((t) => document.querySelectorAll(t.sel).forEach((el) => { el.style.color = ''; el.style.visibility = ''; }))`;
      const worst = new Map();
      for (let k = 0; k < 4; k += 1) {
        await page.evaluate(hideJs);
        await page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
        const { data } = await page.s('Page.captureScreenshot', { format: 'png', fromSurface: true }, 60000);
        await page.evaluate(showJs);
        const img = decodePng(Buffer.from(data, 'base64'));
        for (const r of rects) {
          const value = sampledContrast(img, r);
          if (value == null) continue;
          const prev = worst.get(r.label);
          if (!prev || value < prev.ratio) worst.set(r.label, { label: r.label, ratio: Math.round(value * 100) / 100, min: r.min, sample: k });
        }
        await sleep(1500);
      }
      vpReport.contrast = [...worst.values()];

      // Quadros da rolagem.
      const marks = await page.evaluate(`(() => {
        const vh = innerHeight;
        const top = (s) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().top + scrollY : 0; };
        const story = document.querySelector('.story');
        const sTop = top('.story');
        const sRange = Math.max(1, story.offsetHeight - vh);
        const cards = [...document.querySelectorAll('.stack-card')];
        const third = cards[2] ? cards[2].getBoundingClientRect().top + scrollY : 0;
        return [
          ['01-abertura', 0],
          ['02-saida-abertura', Math.round(document.querySelector('.hero').offsetHeight * 0.45)],
          ['03-cena-ruido', Math.round(sTop + sRange * 0.12)],
          ['04-cena-atrito', Math.round(sTop + sRange * 0.46)],
          ['05-cena-convergencia', Math.round(sTop + sRange * 0.7)],
          ['06-cena-sinal', Math.round(sTop + sRange * 0.96)],
          ['07-manifesto', Math.round(top('.manifesto') + document.querySelector('.manifesto').offsetHeight / 2 - vh * 0.5)],
          ['08-faixa', Math.round(top('.marquee') - vh * 0.45)],
          ['09-solucoes', Math.round(top('#solucoes'))],
          ['10-solucoes-empilhadas', Math.round(third - vh * 0.35)],
          ['11-demo-entrando', Math.round(top('.demo-frame') - vh * 0.7)],
          ['12-demo', Math.round(top('#demonstracao') + vh * 0.25)],
          ['13-projetos', Math.round(top('#projetos'))],
          ['14-processo', Math.round(top('.timeline') - vh * 0.45)],
          ['15-contato', Math.round(top('#contato') - 40)],
          ['16-rodape', document.documentElement.scrollHeight],
        ];
      })()`);
      for (const [name, y] of marks) {
        await page.evaluate(`window.scrollTo(0, ${y})`);
        await sleep(900);
        const info = await page.evaluate(`(() => ({
          y: Math.round(scrollY),
          step: [...document.querySelectorAll('.story-step')].findIndex((s) => s.classList.contains('is-active')),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }))()`);
        const file = path.join(outDir, `${vp.name}-${name}.jpg`);
        await page.screenshot(file, { format: 'jpeg', quality: 80 });
        vpReport.frames.push({ name, ...info, file: path.relative(SITE_ROOT, file) });
      }

      // Desempenho: rolagem contínua de cima a baixo, quadro a quadro, medindo intervalos e tarefas longas.
      await page.evaluate('window.scrollTo(0, 0)');
      await sleep(400);
      vpReport.performance = await page.evaluate(`(async () => {
        const long = [];
        let po = null;
        try { po = new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration)))); po.observe({ type: 'longtask', buffered: false }); } catch (e) {}
        const max = document.documentElement.scrollHeight - innerHeight;
        const steps = 240;
        const gaps = [];
        let last = performance.now();
        for (let i = 1; i <= steps; i += 1) {
          window.scrollTo(0, Math.round((max * i) / steps));
          await new Promise((r) => requestAnimationFrame(r));
          const now = performance.now();
          gaps.push(now - last);
          last = now;
        }
        if (po) po.disconnect();
        gaps.sort((a, b) => a - b);
        const pick = (q) => Math.round(gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))] * 10) / 10;
        return { frames: steps, p50: pick(0.5), p95: pick(0.95), max: pick(1), longTasks: long.length, longestTask: long.length ? Math.max(...long) : 0 };
      })()`);
      vpReport.issues = page.issues.slice();
    } finally {
      await page.close();
    }
    report.viewports.push(vpReport);
  }
  await writeFile(path.join(outDir, 'relatorio.json'), JSON.stringify(report, null, 2));
  return report;
}

async function main() {
  const qa = process.argv.includes('--qa');
  const cinema = process.argv.includes('--cinema');
  const server = createStaticServer(SITE_ROOT);
  const base = await listen(server, 0);
  let browser;
  let cdp;
  try {
    // --cinema usa WebGL por software (SwiftShader, reproduzível); com --hw tenta a GPU real da máquina.
    browser = await launchBrowser({ gpu: cinema && (process.argv.includes('--hw') ? 'hardware' : true) });
    cdp = await CDP.connect(browser.wsUrl);
    console.log(`Navegador: ${browser.exe}`);
    if (cinema) {
      const report = await runCinema(cdp, base);
      let failures = 0;
      for (const vp of report.viewports) {
        const errors = vp.issues.filter((i) => i.level === 'error');
        const lowContrast = vp.contrast.filter((c) => c.ratio < c.min);
        const overflow = vp.frames.filter((f) => f.overflow > 0);
        const ok = !errors.length && !lowContrast.length && !overflow.length && vp.field.hasField;
        if (!ok) failures += 1;
        console.log(`\n[${ok ? 'OK' : 'FALHA'}] ${vp.name}: WebGL ${vp.field.hasField ? 'ativo' : 'INATIVO'} (${vp.field.renderer}, ${vp.field.canvas}), erros ${errors.length}, avisos ${vp.issues.length - errors.length}`);
        vp.contrast.forEach((c) => console.log(`   contraste ${String(c.ratio).padStart(6)}:1 (mín. ${c.min})  ${c.label}${c.ratio < c.min ? '  ← ABAIXO' : ''}`));
        vp.frames.forEach((f) => console.log(`   quadro ${f.name}: y=${f.y} etapa=${f.step}${f.overflow > 0 ? ` TRANSBORDO ${f.overflow}px` : ''}`));
        const p = vp.performance;
        console.log(`   rolagem: ${p.frames} quadros, intervalo p50 ${p.p50} ms, p95 ${p.p95} ms, máx ${p.max} ms, tarefas longas ${p.longTasks} (maior ${p.longestTask} ms)`);
        vp.issues.forEach((i) => console.log(`   ${i.level}: [${i.source}] ${i.text}`));
      }
      console.log(process.argv.includes('--light') ? '\nRelatório e quadros: qa/cinema-claro/' : '\nRelatório e quadros: qa/cinema/');
      process.exitCode = failures ? 1 : 0;
    } else if (qa) {
      const report = await runQa(cdp, base);
      let failures = 0;
      for (const vp of report.viewports) {
        const errors = vp.issues.filter((i) => i.level === 'error');
        const slow = vp.demo.steps.filter((st) => st.ms > 200);
        const overflow = vp.layout.scrollWidth > vp.layout.viewport;
        const ok = !errors.length && !overflow && !vp.layout.brokenImages.length && !slow.length && vp.demo.tooltipVisible && vp.demo.focoNaGaveta && (!vp.nav || (vp.nav.opened && vp.nav.closed));
        if (!ok) failures += 1;
        console.log(`\n[${ok ? 'OK' : 'FALHA'}] ${vp.name}: largura ${vp.layout.scrollWidth}/${vp.layout.viewport}px, barras ${vp.demo.bars}, erros ${errors.length}, avisos ${vp.issues.length - errors.length}`);
        vp.demo.steps.forEach((st) => console.log(`   ${String(st.ms).padStart(6)} ms  ${st.label}  →  ${st.records}`));
        if (vp.nav) console.log(`   menu móvel: abriu=${vp.nav.opened} fechou=${vp.nav.closed}`);
        if (vp.layout.overflow.length) console.log('   transbordo:', vp.layout.overflow.join('; '));
        if (vp.layout.smallTargets.length) console.log('   alvos < 24px:', vp.layout.smallTargets.join('; '));
        vp.issues.forEach((i) => console.log(`   ${i.level}: [${i.source}] ${i.text}`));
      }
      console.log('\nRelatório: qa/relatorio.json');
      process.exitCode = failures ? 1 : 0;
    } else {
      const results = await renderAssets(cdp, base);
      for (const r of results) {
        const flags = [...r.overflow.map((o) => `transbordo: ${o}`), ...r.issues.map((i) => `${i.level}: ${i.text}`)];
        console.log(`${flags.length ? 'ATENÇÃO' : 'OK'}  ${r.file}  ${r.width}x${r.height}  ${(r.bytes / 1024).toFixed(1)} KB${flags.length ? `  (${flags.join('; ')})` : ''}`);
        if (flags.length) process.exitCode = 1;
      }
    }
  } finally {
    if (cdp) {
      await cdp.send('Browser.close').catch(() => {});
      cdp.close();
    }
    if (browser) {
      await Promise.race([new Promise((r) => browser.proc.once('exit', r)), sleep(5000)]);
      if (browser.proc.exitCode == null) browser.proc.kill();
      await rm(browser.userDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
    }
    server.close();
  }
}

main().catch((error) => {
  console.error('Falha:', error.message);
  process.exitCode = 1;
});
