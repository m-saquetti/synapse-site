/* Galáxia de projetos em 3D, portada do Órbita (web/js/galaxia.js) para a demonstração do site.
   O escopo do topo é o sol; as áreas são planetas; cada projeto em andamento é uma lua.
   Cor da lua = situação do prazo; tamanho = número de metas; a poeira em volta são os encerrados em 12 meses.
   No modo "Por prazo", todos os projetos giram em volta do sol e a distância é o tempo até o fim previsto.
   Com uma área escolhida no topo, o sol é a área e as luas ficam em anéis por estágio.
   Canvas 2D com projeção em perspectiva própria (sem bibliotecas): arrastar gira 360°, botão direito ou Shift move,
   roda ou pinça aproxima. Planetas pintados pixel a pixel a partir de uma textura de gigante gasoso, sol com coroa,
   Via Láctea e nebulosas no "infinito".
   Movimento: pausa pelo botão (preferência salva), com movimento reduzido, fora da tela e com a aba oculta.
   API: window.OrbGalaxia.montar(host, api) → { destruir() }, com api = { dados(), abrirProjeto(r), aviso(txt) }. */
'use strict';

(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const CHAVE_PAUSA = 'synapse-galaxy-paused';
  let pausaSalva = null;
  try { pausaSalva = window.localStorage.getItem(CHAVE_PAUSA); } catch { pausaSalva = null; }

  const GX = {
    modo: 'area', pausa: pausaSalva === null ? reduce.matches : pausaSalva === '1', ocultos: new Set(), foco: null,
    t: 0, giro: 0.35, incl: 0.52, voou: false, tex: new Map(), ceuDados: null, coroa: null,
  };
  const GX_SIT = [['Atrasado', '#C4736E'], ['Vence em 30 dias', '#BFA26A'], ['No prazo', '#7FA88F'], ['Sem prazo', '#8A8A94']];
  const GX_COR = Object.fromEntries(GX_SIT);
  const ORDEM_SIT = { 'Atrasado': 0, 'Vence em 30 dias': 1, 'No prazo': 2, 'Sem prazo': 3 };
  const GX_ANEIS = [['Atrasado', 'atrasados'], ['30', 'até 30 dias'], ['90', 'até 90 dias'], ['180', 'até 180 dias'], ['mais', 'mais de 180 dias'], ['sem', 'sem fim previsto']];
  const GX_INCL = 0.52;                                           // câmera ~30° acima do plano das órbitas
  const GX_VISTAS = { inclinada: GX_INCL, cima: 1.48, lado: 0.04 };
  const GX_V = { planeta: 0.022, lua: 0.11, central: 0.02, prazo: 0.006, poeira: 0.04 };  // rad/s: movimento lento e contínuo
  const GX_PERTO = 4;                                             // corte perto da câmera
  const GX_NSEG = 90;                                             // segmentos do anel de cada planeta
  const ESTAGIOS = ['Validação', 'Encerramento', 'Implementação', 'Planejamento'];

  // CSP style-src 'self': atributos style vindos de HTML são bloqueados; o estilo entra pelo CSSOM (data-st)
  const aplicarEstilos = (r) => { r.querySelectorAll('[data-st]').forEach((el) => { el.style.cssText += `;${el.dataset.st}`; el.removeAttribute('data-st'); }); };
  const por = (el, html) => { el.innerHTML = html; aplicarEstilos(el); };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (v, d = 0) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const dataBR = (d) => (d instanceof Date ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '');

  function gxHash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 10000) / 10000; }
  const gxCruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const gxNorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // base (e1, e2) de um plano com normal n
  const gxPlano = (n) => { const e1 = gxNorm(gxCruz(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1])); return [e1, gxCruz(n, e1)]; };
  // eixos da câmera: R (direita na tela), U (para cima na tela), B (do alvo para a câmera)
  const gxBase = (giro, incl) => {
    const sg = Math.sin(giro), cg = Math.cos(giro), si = Math.sin(incl), ci = Math.cos(incl);
    return { R: [cg, 0, -sg], U: [-sg * si, ci, -cg * si], B: [sg * ci, si, cg * ci] };
  };
  const gxLim = (v) => Math.max(-1.5, Math.min(1.5, v));
  function gxPrng(seed) {
    let a = Math.floor(seed * 4294967295) >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const gxHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const gxMix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  const gxRgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // tons de planeta discretos, como em fotos reais (escuro, base, claro)
  const GX_PALETA = [['#6E5A46', '#B9A58C', '#E2D4BC'], ['#4E6172', '#8FA3B5', '#C9D5DF'], ['#6B4434', '#AE8066', '#D9B39A'], ['#5E6157', '#A4A696', '#D2D3C6'],
    ['#7A6B52', '#C2B59B', '#E8DFCB'], ['#4C5463', '#8E98A8', '#C3CAD5'], ['#5F4D46', '#A68F83', '#D1BEB3'], ['#56605E', '#95A3A0', '#C8D2CF']];

  function gxSegmentos(todos) {
    // cada segmento do anel recebe a situação correspondente à sua fatia (proporção de cada prazo)
    const seg = new Int8Array(GX_NSEG).fill(-1), cont = GX_SIT.map(([s]) => todos.filter((r) => r.situacao === s).length), tot = cont.reduce((a, b) => a + b, 0);
    if (!tot) return seg;
    let acum = 0, k = 0;
    for (let i = 0; i < GX_NSEG; i++) { const f = (i + 0.5) / GX_NSEG * tot; while (k < 3 && acum + cont[k] <= f) { acum += cont[k]; k++; } seg[i] = k; }
    return seg;
  }

  function gxMontar(d) {
    const corpos = [];
    const central = !d.chave;
    const PLANO = gxPlano([0, 1, 0]);
    if (GX.modo === 'prazo') {
      const raio = (r) => (r.situacao === 'Atrasado' ? 0 : r.dias_para_fim == null ? 5 : r.dias_para_fim <= 30 ? 1 : r.dias_para_fim <= 90 ? 2 : r.dias_para_fim <= 180 ? 3 : 4);
      const setores = d.sis.filter((x) => x.ab.length), total = setores.reduce((a, x) => a + x.ab.length, 0) || 1;
      let ang = -Math.PI / 2;
      const rotulos = [];
      setores.forEach((x) => {
        const larg = (x.ab.length / total) * Math.PI * 2;
        x.ab.forEach((r) => {
          const k = raio(r), base = 120 + k * 62;
          corpos.push({ tipo: 'lua', r, centro: null, pl: PLANO, orb: base + (gxHash(r.numero) - 0.5) * 34, a0: ang + larg * (0.08 + 0.84 * gxHash(r.numero + 'a')), w: GX_V.prazo,
            h: (gxHash(r.numero + 'h') - 0.5) * 16, tam: 1.9 + Math.min(4, r.metas || 0) * 0.45, fase: gxHash(r.numero + 'f') * 6.28 });
        });
        if (d.chave) rotulos.push({ nome: x.nome, a: ang + larg / 2, n: x.ab.length });
        ang += larg;
      });
      return { corpos, planetas: [], rotulos, central: false, raio: 120 + 6 * 62 + 30 };
    }
    const planetas = [];
    const n = d.sis.length;
    d.sis.forEach((x, i) => {
      const tam = central ? 0 : 8.5 + Math.sqrt(x.todos.length) * 2.5;
      const orb = central ? 0 : 140 + i * (n > 8 ? 56 : 70) + Math.sqrt(x.todos.length) * 2;
      // órbita levemente inclinada e eixo do planeta inclinado: a cena tem profundidade de verdade quando vista de lado
      const inc = (gxHash(x.nome + 'i') - 0.5) * 0.1, no = gxHash(x.nome + 'n') * 6.28;
      const tau = 0.28 + gxHash(x.nome + 't') * 0.25, al = gxHash(x.nome + 'a') * 6.28;
      const nA = central ? [0, 1, 0] : gxNorm([Math.sin(tau) * Math.cos(al), Math.cos(tau), Math.sin(tau) * Math.sin(al)]);
      const p = { tipo: 'planeta', x, orb, pl: gxPlano(gxNorm([Math.sin(inc) * Math.cos(no), Math.cos(inc), Math.sin(inc) * Math.sin(no)])), a0: gxHash(x.nome) * Math.PI * 2,
        w: central ? 0 : GX_V.planeta / Math.sqrt(orb / 150), tam, nA, plA: central ? PLANO : gxPlano(nA), gira: 0.008 + gxHash(x.nome + 'g') * 0.01, aneis: [], rotAneis: [], W: [0, 0, 0], o: [0, 0, 0, 0] };
      planetas.push(p);
      const porEst = ESTAGIOS.map((e) => x.ab.filter((r) => r.estagio === e)).filter((l) => l.length);
      const passo = central ? 64 : 9, r0 = central ? 110 : tam * 2.25 + 7;
      porEst.forEach((l, k) => {
        const ro = r0 + k * passo;
        p.aneis.push(ro);
        p.rotAneis.push([ro, l[0].estagio, l.length]);
        l.forEach((r, j) => corpos.push({ tipo: 'lua', r, centro: p, pl: p.plA, orb: ro + (central ? (gxHash(r.numero) - 0.5) * 22 : 0), a0: (j / l.length) * Math.PI * 2 + gxHash(r.numero) * 0.5,
          w: (central ? GX_V.central : GX_V.lua) / (1 + k * 0.35), h: central ? (gxHash(r.numero + 'h') - 0.5) * 18 : 0,
          tam: (central ? 2.6 : 1.6) + Math.min(4, r.metas || 0) * (central ? 0.55 : 0.35), fase: gxHash(r.numero + 'f') * 6.28 }));
      });
      const poeira = Math.min(160, x.enc.length);
      p.rp = (p.aneis.length ? p.aneis[p.aneis.length - 1] : r0) + (central ? 52 : 11);
      for (let j = 0; j < poeira; j++) {
        corpos.push({ tipo: 'poeira', centro: p, pl: p.plA, orb: p.rp + (gxHash(x.nome + j) - 0.5) * (central ? 40 : 9), a0: gxHash(j + x.nome + 'p') * Math.PI * 2,
          w: central ? GX_V.poeira / 5 : GX_V.poeira, h: (gxHash(j + x.nome + 'h') - 0.5) * (central ? 22 : 3), tam: 0.7 + gxHash(j + 'q') * 0.8 });
      }
    });
    planetas.forEach((p) => { p.luas = corpos.filter((c) => c.centro === p); p.seg = gxSegmentos(p.x.todos); });
    const raio = Math.max(200, ...planetas.map((p) => p.orb + (p.luas.some((c) => c.tipo === 'poeira') ? p.rp + 20 : p.aneis.length ? p.aneis[p.aneis.length - 1] : p.tam * 2.2) + 26));
    return { corpos, planetas, rotulos: [], central, raio };
  }

  function gxTextura(nome, i) {
    // gigante gasoso em latitude e longitude (512 x 256): faixas que ondulam em duas escalas, grão fino esticado ao longo
    // da faixa, polos mais escuros e uma tempestade discreta. A esfera é pintada pixel a pixel a partir destes bytes.
    const chave = `${nome}|${i}`;
    if (GX.tex.has(chave)) return GX.tex.get(chave);
    const W = 512, H = 256, d = new Uint8ClampedArray(W * H * 3), rnd = gxPrng(gxHash(nome) || 0.5);
    const [esc_, base, claro] = GX_PALETA[i % GX_PALETA.length].map(gxHex);
    const fases = Array.from({ length: 6 }, () => rnd() * 6.28), freq = [9 + rnd() * 6, 23 + rnd() * 9, 51 + rnd() * 15];
    const G = 64, grade = new Float32Array((G + 1) * (G + 1));
    for (let k = 0; k < grade.length; k++) grade[k] = rnd();
    const ruido = (x, y, px) => {  // ruído suave que emenda em x (px células por volta)
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      const xi = ((x0 % px) + px) % px, xj = (xi + 1) % px, yi = ((y0 % G) + G) % G, a = yi * (G + 1), b = a + G + 1;
      return (grade[a + xi] * (1 - sx) + grade[a + xj] * sx) * (1 - sy) + (grade[b + xi] * (1 - sx) + grade[b + xj] * sx) * sy;
    };
    const temp = rnd() < 0.65 ? { u: rnd(), v: 0.3 + rnd() * 0.4, r: 0.03 + rnd() * 0.025 } : null;
    for (let y = 0, o = 0; y < H; y++) {
      const v = (y + 0.5) / H, polo = Math.pow(Math.abs(Math.sin((v - 0.5) * Math.PI)), 6);
      for (let x = 0; x < W; x++, o += 3) {
        const u = x / W;
        const vv = v + Math.sin(u * 12.566 + fases[0]) * 0.006 + (ruido(u * 8, v * 5, 8) - 0.5) * 0.034 + (ruido(u * 32, v * 18 + 7, 32) - 0.5) * 0.009;
        let k = 0.5 + 0.3 * Math.sin(vv * freq[0] + fases[1]) + 0.15 * Math.sin(vv * freq[1] + fases[2]) + 0.07 * Math.sin(vv * freq[2] + fases[3]);
        k += (ruido(u * 64, v * 42, 64) - 0.5) * 0.15 + (ruido(u * 16, v * 46 + 3, 16) - 0.5) * 0.11 - polo * 0.16;
        if (temp) {
          let du = Math.abs(u - temp.u); du = Math.min(du, 1 - du) * 2 / 1.9;
          const q = (du * du + (v - temp.v) * (v - temp.v)) / (temp.r * temp.r);
          if (q < 1) k += (1 - q) * (1 - q) * 0.34;
        }
        k = k < 0 ? 0 : k > 1 ? 1 : k;
        const c0 = k < 0.5 ? esc_ : base, c1 = k < 0.5 ? base : claro, m = k < 0.5 ? k * 2 : (k - 0.5) * 2;
        d[o] = c0[0] + (c1[0] - c0[0]) * m; d[o + 1] = c0[1] + (c1[1] - c0[1]) * m; d[o + 2] = c0[2] + (c1[2] - c0[2]) * m;
      }
    }
    const t = { d, w: W, h: H };
    GX.tex.set(chave, t);
    return t;
  }

  /* coroa do sol: raios finos e desiguais num sprite, girado bem devagar em duas camadas */
  function gxCoroa() {
    if (GX.coroa) return GX.coroa;
    const n = 384, cv = document.createElement('canvas'); cv.width = cv.height = n;
    const c = cv.getContext('2d'), rnd = gxPrng(0.4142);
    c.translate(n / 2, n / 2); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 170; i++) {
      const a = rnd() * 6.2832, comp = n * (0.2 + Math.pow(rnd(), 2.4) * 0.3), larg = 0.01 + rnd() * 0.045;
      const g = c.createRadialGradient(0, 0, n * 0.05, 0, 0, comp);
      g.addColorStop(0, `rgba(255,234,204,${(0.045 + rnd() * 0.06).toFixed(3)})`); g.addColorStop(1, 'rgba(255,220,180,0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, comp, a - larg, a + larg); c.closePath(); c.fill();
    }
    GX.coroa = cv;
    return cv;
  }

  function gxSprite(cor, n = 64, meio = 0.42) {
    const cv = document.createElement('canvas'); cv.width = cv.height = n;
    const c = cv.getContext('2d'), g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    g.addColorStop(0, `rgba(${cor},1)`); g.addColorStop(meio, `rgba(${cor},.38)`); g.addColorStop(1, `rgba(${cor},0)`);
    c.fillStyle = g; c.fillRect(0, 0, n, n); return cv;
  }

  function gxCeuDados(densidade) {
    // esfera celeste: estrelas em todas as direções, faixa da Via Láctea num círculo máximo, nebulosas tênues.
    // Ficam "no infinito": giram com a câmera, mas não se aproximam (dá a sensação de 360° de verdade).
    // Em telas de toque ou pequenas, a densidade cai para o céu caber no orçamento de cada quadro.
    if (GX.ceuDados) return GX.ceuDados;
    const rnd = gxPrng(0.618), gauss = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const nV = gxNorm([0.42, 0.8, -0.43]), [b1, b2] = gxPlano(nV);
    const naFaixa = (o) => { const f = rnd() * 6.28, k = gauss() * o, c = Math.cos(f), s = Math.sin(f); return gxNorm([b1[0] * c + b2[0] * s + nV[0] * k, b1[1] * c + b2[1] * s + nV[1] * k, b1[2] * c + b2[2] * s + nV[2] * k]); };
    const uniforme = () => { const z = rnd() * 2 - 1, f = rnd() * 6.28, s = Math.sqrt(1 - z * z); return [s * Math.cos(f), z, s * Math.sin(f)]; };
    const grupos = Array.from({ length: 7 }, () => []);   // por faixa de brilho: um preenchimento por faixa
    const nU = Math.round(7000 * densidade), nF = Math.round(9000 * densidade);
    for (let i = 0; i < nU; i++) { const v = uniforme(), m = Math.pow(rnd(), 4); grupos[Math.min(6, Math.floor(m * 7))].push(v[0], v[1], v[2], 0.45 + m * 1.1); }
    for (let i = 0; i < nF; i++) { const v = naFaixa(0.14), m = Math.pow(rnd(), 6) * 0.75; grupos[Math.min(6, Math.floor(m * 7))].push(v[0], v[1], v[2], 0.4 + m * 0.8); }
    const nuvens = Array.from({ length: Math.round(700 * Math.max(0.5, densidade)) }, () => ({ v: naFaixa(0.11), r: 0.03 + rnd() * 0.1, a: 0.012 + rnd() * 0.02, q: rnd() < 0.5 }));
    const faixas = Array.from({ length: 150 }, () => ({ v: naFaixa(0.028), r: 0.012 + rnd() * 0.035, a: 0.12 + rnd() * 0.14 }));
    const nebulosas = [{ v: gxNorm([0.7, 0.12, 0.7]), r: 0.42, a: 0.055, s: 'verm' }, { v: gxNorm([-0.6, -0.3, 0.74]), r: 0.55, a: 0.05, s: 'azul' }, { v: gxNorm([-0.25, 0.5, -0.83]), r: 0.3, a: 0.04, s: 'verm' }];
    const cores = ['202,215,255', '255,255,255', '255,240,220'];
    const brilhantes = Array.from({ length: 110 }, () => ({ v: uniforme(), m: Math.pow(rnd(), 3), f: rnd() * 6.28, c: cores[Math.floor(rnd() * 3)] }));
    const spr = { quente: gxSprite('200,180,150'), fria: gxSprite('150,165,200'), escura: gxSprite('3,3,5'), verm: gxSprite('170,92,92'), azul: gxSprite('92,112,172'), estrela: gxSprite('255,255,255', 32, 0.2) };
    GX.ceuDados = { estrelas: grupos.map((g) => new Float32Array(g)), nuvens, faixas, nebulosas, brilhantes, spr };
    return GX.ceuDados;
  }

  const ICO_PAUSA = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.5v9M11 3.5v9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICO_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.6 8z" fill="currentColor"/></svg>';

  function htmlBase(d) {
    const modo = (m, r) => `<button type="button" aria-pressed="${GX.modo === m}" data-gx="modo" data-v="${m}">${r}</button>`;
    const vista = (v, r, t) => `<button type="button" aria-pressed="false" data-gx="vista" data-v="${v}" title="${t}">${r}</button>`;
    return `<div class="gx-espaco">
      <canvas tabindex="0" role="img" aria-label="Galáxia de projetos em andamento, em 3D: ${esc(d.rotuloSol)} é o sol, ${d.chave ? 'as áreas são planetas' : 'os anéis são os estágios'} e cada projeto é uma lua. Setas giram, + e − aproximam, 0 volta ao sistema inteiro. A lista ao lado tem os mesmos projetos."></canvas>
      <div class="gx-titulo"><span class="rotulo-caps">Galáxia de projetos</span><h2>${esc(d.escopo)}</h2><p class="gx-sub"></p>
        <p class="gx-ajuda">Arraste para girar · botão direito ou Shift para mover · clique e use a roda para aproximar</p></div>
      <div class="gx-controles">
        <div class="gx-seg" role="group" aria-label="Organizar por">${modo('area', d.chave ? 'Por área' : 'Por estágio')}${modo('prazo', 'Por prazo')}</div>
        <div class="gx-seg" role="group" aria-label="Vista">${vista('inclinada', 'Inclinada', 'Vista inclinada')}${vista('cima', 'De cima', 'Vista de cima, como um mapa')}${vista('lado', 'De lado', 'Vista rente ao plano das órbitas')}</div>
        <div class="gx-ferr" role="group" aria-label="Movimento e zoom">
          <button type="button" class="gx-btn" data-gx="pausa" aria-label="${GX.pausa ? 'Retomar o movimento' : 'Pausar o movimento'}" title="${GX.pausa ? 'Retomar o movimento' : 'Pausar o movimento'}">${GX.pausa ? ICO_PLAY : ICO_PAUSA}</button>
          <button type="button" class="gx-btn" data-gx="menos" aria-label="Afastar" title="Afastar">−</button><button type="button" class="gx-btn" data-gx="mais" aria-label="Aproximar" title="Aproximar">+</button>
          <button type="button" class="gx-btn" data-gx="centro" aria-label="Voltar ao sistema inteiro" title="Voltar ao sistema inteiro">◎</button>
        </div>
      </div>
      <div class="gx-dica" hidden></div>
    </div>
    <aside class="gx-painel" aria-label="Resumo da galáxia"></aside>`;
  }

  function montar(host, api, inst = {}) {
    let vivo = true, raf = 0, ro = null, io = null, visivel = true;
    const limpar = [];
    const on = (alvo, tipo, fn, opts) => { alvo.addEventListener(tipo, fn, opts); limpar.push(() => alvo.removeEventListener(tipo, fn, opts)); };
    // situações desligadas na legenda saem das luas (ab), mas continuam nas contagens (todos)
    const d0 = api.dados(), visiveis = (l) => l.filter((r) => !GX.ocultos.has(r.situacao));
    const d = { ...d0, ab: visiveis(d0.ab), sis: d0.sis.map((x) => ({ ...x, ab: visiveis(x.ab) })) };
    if (GX.foco && !d.sis.some((x) => x.nome === GX.foco)) GX.foco = null;
    por(host, htmlBase(d));
    const cv = host.querySelector('canvas'), espaco = host.querySelector('.gx-espaco'), painelEl = host.querySelector('.gx-painel');
    const dica = host.querySelector('.gx-dica'), subEl = host.querySelector('.gx-sub');
    const ctx = cv.getContext('2d');
    if (!ctx) { espaco.insertAdjacentHTML('beforeend', '<p class="gx-estatico">Este navegador não desenha a galáxia; a lista ao lado traz os mesmos projetos.</p>'); }

    const cena = gxMontar(d);
    cena.planetas.forEach((p, i) => { if (!cena.central) p.tex = gxTextura(p.x.nome, i); });
    const toque = window.matchMedia('(pointer: coarse)').matches;
    const ceuD = gxCeuDados(toque || Math.min(window.innerWidth, window.innerHeight) < 700 ? 0.45 : 1), spr = ceuD.spr;
    const ORIGEM = [0, 0, 0], PLANO = gxPlano([0, 1, 0]);
    const SOL = { tipo: 'sol', W: ORIGEM, o: [0, 0, 0, 0] };
    cena.corpos.forEach((c) => { c.W = [0, 0, 0]; c.o = [0, 0, 0, 0]; });
    const lista = [...(cena.central ? [] : cena.planetas), ...cena.corpos, SOL];
    const cam = { giro: GX.giro, incl: GX.incl, dist: 1000, tx: 0, ty: 0, tz: 0 }, alvo = { ...cam }, vel = { giro: 0, incl: 0 };
    let W = 0, H = 0, dpr = 1, F = 1, CX = 0, CY = 0, livre = 1, distBase = 1000, base = gxBase(cam.giro, cam.incl);
    let ceu = null, fundo = null, ceuChave = '', alvos = [], hover = null, gesto = null, segue = !!GX.foco, dentro = false;
    let ult = performance.now(), ultMexida = performance.now(), camPronta = false;
    const pontos = new Map();
    const mono = (getComputedStyle(host).getPropertyValue('--mono') || 'monospace').trim();
    const COR = Object.fromEntries(GX_SIT.map(([s, c]) => { const b = gxHex(c); return [s, { base: b, claro: gxMix(b, [255, 255, 255], 0.45), escuro: gxMix(b, [0, 0, 0], 0.72) }]; }));
    const COR_SEM = COR['Sem prazo'];
    const limDist = (v) => Math.max(42, Math.min(distBase * 3, v));

    // distância que enquadra o sistema inteiro numa inclinação (independe do giro: o sistema é redondo)
    const enquadrar = (incl = GX_INCL) => {
      const b = gxBase(0, incl), R0 = cena.raio;
      let dd = R0 * 3;
      for (let k = 0; k < 10; k++) {
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (let i = 0; i < 48; i++) {
          const a = i / 48 * 6.2832, x = Math.cos(a) * R0, z = Math.sin(a) * R0;
          const cz = dd - (x * b.B[0] + z * b.B[2]), sx = F * (x * b.R[0] + z * b.R[2]) / cz, sy = -F * (x * b.U[0] + z * b.U[2]) / cz;
          x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
        }
        dd *= Math.max((x1 - x0) / Math.max(120, livre - 60), (y1 - y0 + 50) / Math.max(120, H - 190));
      }
      // os planetas raramente estão todos nas pontas ao mesmo tempo; em tela estreita, um pouco mais perto (pinça afasta)
      return dd * 0.9 * (W < 600 ? 0.8 : 1);
    };
    const ajustar = () => {
      // Mede o próprio canvas pelo tamanho de layout: em quadro estreito os controles ficam abaixo dele, e
      // getBoundingClientRect incluiria a inclinação/escala de entrada da demonstração (resolução errada até o próximo resize).
      const r = { width: cv.clientWidth, height: cv.clientHeight };
      if (!cv.isConnected || r.width < 20 || r.height < 20) return;
      dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ceu = ceu || document.createElement('canvas'); ceu.width = cv.width; ceu.height = cv.height; ceuChave = '';
      // o painel flutua à direita em quadros largos: o sistema fica no centro do espaço livre
      const flutua = getComputedStyle(painelEl).position === 'absolute';
      const larguraPainel = flutua ? painelEl.offsetWidth + 22 : 0;
      livre = W - larguraPainel;
      CX = livre / 2 + (flutua ? 4 : 0); CY = H / 2 + 18; F = H * 1.35;
      fundo = ceu.getContext('2d').createRadialGradient(CX, CY, 0, CX, CY, Math.max(W, H) * 0.8);
      fundo.addColorStop(0, '#0C0E14'); fundo.addColorStop(0.55, '#07080C'); fundo.addColorStop(1, '#030305');
      distBase = enquadrar();
      if (!GX.foco) alvo.dist = distBase;
      if (!camPronta) {  // primeira vez na página: a câmera chega de longe; depois, só retoma o enquadramento
        camPronta = true;
        cam.dist = GX.voou || reduce.matches ? alvo.dist : alvo.dist * 1.9; GX.voou = true;
        if (GX.foco) { const p = cena.planetas.find((q) => q.x.nome === GX.foco); if (p) focar(p, true); }
      }
      ultMexida = performance.now();
      acordar();
    };

    const proj = (P, o) => {
      const qx = P[0] - cam.tx, qy = P[1] - cam.ty, qz = P[2] - cam.tz, R = base.R, U = base.U, B = base.B;
      const cz = cam.dist - (qx * B[0] + qy * B[1] + qz * B[2]), s = cz > GX_PERTO ? F / cz : 0;
      o[0] = CX + (qx * R[0] + qz * R[2]) * s; o[1] = CY - (qx * U[0] + qy * U[1] + qz * U[2]) * s; o[2] = s; o[3] = cz;
      return o;
    };
    const posOrb = (C, pl, r, a, h, o) => {
      const e1 = pl[0], e2 = pl[1], ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      o[0] = C[0] + ca * e1[0] + sa * e2[0]; o[1] = C[1] + ca * e1[1] + sa * e2[1] + h; o[2] = C[2] + ca * e1[2] + sa * e2[2];
      return o;
    };
    // direção da luz (do corpo para o sol) nos eixos da câmera: x, y na tela e z para a câmera
    const luzCam = (P) => {
      const l = Math.hypot(P[0], P[1], P[2]) || 1, x = -P[0] / l, y = -P[1] / l, z = -P[2] / l, R = base.R, U = base.U, B = base.B;
      return [x * R[0] + z * R[2], x * U[0] + y * U[1] + z * U[2], x * B[0] + y * B[1] + z * B[2]];
    };
    const nevoa = (cz) => Math.max(0.5, Math.min(1, 1.15 - (cz - cam.dist) / (cena.raio * 3.2)));  // o que está longe fica um pouco mais apagado

    // órbita projetada; metade mais distante que a referência fica mais apagada. lado: 0 as duas, 1 só a de trás, 2 só a da frente
    const PTS = new Float32Array(97 * 3), Q = [0, 0, 0], O = [0, 0, 0, 0];
    const orbita = (C, pl, r, aF, aT, czRef, lado = 0, tracejado = false) => {
      const n = 96;
      for (let i = 0; i <= n; i++) { proj(posOrb(C, pl, r, i / n * 6.2832, 0, Q), O); PTS[i * 3] = O[0]; PTS[i * 3 + 1] = O[1]; PTS[i * 3 + 2] = O[3]; }
      ctx.lineWidth = 0.8; ctx.setLineDash(tracejado ? [2, 5] : []);
      for (const frente of lado === 1 ? [false] : lado === 2 ? [true] : [false, true]) {
        ctx.beginPath(); let ligado = false;
        for (let i = 0; i < n; i++) {
          const za = PTS[i * 3 + 2], zb = PTS[i * 3 + 5];
          if (za < GX_PERTO || zb < GX_PERTO || ((za + zb) / 2 < czRef) !== frente) { ligado = false; continue; }
          if (!ligado) { ctx.moveTo(PTS[i * 3], PTS[i * 3 + 1]); ligado = true; }
          ctx.lineTo(PTS[i * 3 + 3], PTS[i * 3 + 4]);
        }
        ctx.strokeStyle = `rgba(220,225,235,${frente ? aF : aT})`; ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    // ponto do anel no lado oposto à câmera: onde ficam os rótulos dos anéis
    const pontoAoFundo = (r, o) => proj([-Math.sin(cam.giro) * r, 0, -Math.cos(cam.giro) * r], o);

    const desenharCeu = () => {
      const c = ceu.getContext('2d'), R = base.R, U = base.U, B = base.B, o = [0, 0, 0];
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      c.fillStyle = fundo; c.fillRect(0, 0, W, H);
      const p = (v) => { const vz = -(v[0] * B[0] + v[1] * B[1] + v[2] * B[2]); if (vz < 0.04) return false; o[0] = CX + F * (v[0] * R[0] + v[2] * R[2]) / vz; o[1] = CY - F * (v[0] * U[0] + v[1] * U[1] + v[2] * U[2]) / vz; o[2] = F / vz; return true; };
      const mancha = (x, img) => { if (!p(x.v)) return; const r = x.r * o[2]; if (o[0] + r < 0 || o[0] - r > W || o[1] + r < 0 || o[1] - r > H) return; c.globalAlpha = x.a; c.drawImage(img, o[0] - r, o[1] - r, r * 2, r * 2); };
      c.globalCompositeOperation = 'lighter';
      ceuD.nebulosas.forEach((x) => mancha(x, spr[x.s]));
      ceuD.nuvens.forEach((x) => mancha(x, x.q ? spr.quente : spr.fria));
      c.globalCompositeOperation = 'source-over';
      ceuD.faixas.forEach((x) => mancha(x, spr.escura));
      c.globalAlpha = 1;
      const alfa = [0.12, 0.22, 0.34, 0.46, 0.6, 0.75, 0.9];
      ceuD.estrelas.forEach((g, k) => {
        c.fillStyle = `rgba(236,236,242,${alfa[k]})`; c.beginPath();
        for (let i = 0; i < g.length; i += 4) {
          const vz = -(g[i] * B[0] + g[i + 1] * B[1] + g[i + 2] * B[2]);
          if (vz < 0.04) continue;
          const x = CX + F * (g[i] * R[0] + g[i + 2] * R[2]) / vz, y = CY - F * (g[i] * U[0] + g[i + 1] * U[1] + g[i + 2] * U[2]) / vz;
          if (x < 0 || x > W || y < 0 || y > H) continue;
          c.rect(x, y, g[i + 3], g[i + 3]);
        }
        c.fill();
      });
    };

    const textoPrazo = (r) => (r.dias_para_fim == null ? 'sem prazo' : r.dias_para_fim < 0 ? `${nf(-r.dias_para_fim)} d atraso` : `${nf(r.dias_para_fim)} d`);
    const painel = () => {
      const sisF = GX.foco ? d.sis.find((x) => x.nome === GX.foco) : null;
      const base_ = sisF || { nome: d.escopo, ab: d.ab, todos: d.todos, enc: d.enc };
      const conta = (s) => base_.todos.filter((r) => r.situacao === s).length;
      const urgentes = [...base_.ab].sort((a, b) => (ORDEM_SIT[a.situacao] ?? 9) - (ORDEM_SIT[b.situacao] ?? 9) || (a.dias_para_fim ?? 1e9) - (b.dias_para_fim ?? 1e9)).slice(0, 6);
      const sistemas = !sisF && d.chave && GX.modo === 'area' ? d.sis : [];
      painelEl.innerHTML = `<header>${sisF ? `<button type="button" class="gx-voltar" data-gx="centro">← ${esc(d.escopo)}</button>` : ''}<h3>${esc(sisF ? sisF.nome : 'Sistema inteiro')}</h3></header>
        <div class="gx-numeros"><div><b>${nf(base_.todos.length)}</b><span>em andamento</span></div><div><b>${nf(base_.enc.length)}</b><span>encerrados em 12 meses</span></div></div>
        <div class="gx-leg" role="group" aria-label="Mostrar por situação do prazo">${GX_SIT.map(([s, c]) => `<button type="button" aria-pressed="${!GX.ocultos.has(s)}" data-gx="sit" data-v="${esc(s)}"><i data-st="background:${c}"></i>${esc(s)}<b>${nf(conta(s))}</b></button>`).join('')}</div>
        ${urgentes.length ? `<div class="rotulo-caps gx-sec">Mais urgentes</div><ol class="gx-lista">${urgentes.map((r) => `<li><button type="button" data-gx="projeto" data-v="${esc(r.numero)}"><i data-st="background:${GX_COR[r.situacao] || '#8A8A94'}"></i><span><b class="mono">${esc(r.numero)}</b> ${esc(r.titulo)}</span><em>${textoPrazo(r)}</em></button></li>`).join('')}</ol>` : ''}
        ${sistemas.length ? `<div class="rotulo-caps gx-sec">Áreas</div><ol class="gx-lista">${sistemas.map((x) => { const atr = x.todos.filter((r) => r.situacao === 'Atrasado').length; return `<li><button type="button" data-gx="foco" data-v="${esc(x.nome)}"><i data-st="background:${atr ? '#C4736E' : '#7FA88F'}"></i><span>${esc(x.nome)}</span><em>${nf(x.todos.length)}${atr ? ` · ${nf(atr)} atr.` : ''}</em></button></li>`; }).join('')}</ol>` : ''}
        <p class="gx-nota">${GX.modo === 'prazo' ? 'Mais perto do sol, mais perto do fim previsto. A faixa avermelhada são os atrasados.' : d.chave ? 'Cada lua é um projeto: a cor é o prazo e o tamanho, o número de metas. O anel do planeta mostra a proporção de cada prazo; a poeira são os encerrados em 12 meses.' : 'Cada anel é um estágio e cada lua, um projeto: a cor é o prazo e o tamanho, o número de metas. A poeira são os encerrados em 12 meses.'}</p>`;
      aplicarEstilos(painelEl);
      subEl.textContent = `${nf(d.todos.length)} projetos em andamento · ${nf(d.todos.filter((r) => r.situacao === 'Atrasado').length)} atrasados · ${nf(d.enc.length)} encerrados em 12 meses`;
    };
    painel();

    // anel do planeta: faixas no plano do equador, coloridas pela proporção de cada prazo, com a divisão entre elas.
    // A metade de trás é desenhada antes do planeta e a da frente depois, para o planeta ficar "dentro" do anel;
    // o trecho que passa atrás do planeta em relação ao sol fica na sombra dele
    const RAIOS_ANEL = [1.4, 1.46, 1.5, 1.7, 1.76, 2.0, 2.05, 2.16, 2.21, 2.24], ALFA_ANEL = [0.22, 0.55, 0.95, 0.45, 0.18], N_FAIXAS = ALFA_ANEL.length, BORDA_ANEL = RAIOS_ANEL.length - 1;
    const VA = new Float32Array(RAIOS_ANEL.length * (GX_NSEG + 1) * 3), SOMBRA = new Uint8Array(N_FAIXAS * GX_NSEG);
    const verticesAnel = (p) => {
      for (let b = 0; b < RAIOS_ANEL.length; b++) {
        for (let k = 0; k <= GX_NSEG; k++) {
          proj(posOrb(p.W, p.plA, RAIOS_ANEL[b] * p.tam, k / GX_NSEG * 6.2832, 0, Q), O);
          const j = (b * (GX_NSEG + 1) + k) * 3; VA[j] = O[0]; VA[j + 1] = O[1]; VA[j + 2] = O[3];
        }
      }
      // sombra: o ponto do anel está do lado oposto ao sol e a menos de um raio do eixo planeta-sol
      const l = Math.hypot(p.W[0], p.W[1], p.W[2]) || 1, L = [-p.W[0] / l, -p.W[1] / l, -p.W[2] / l], e1 = p.plA[0], e2 = p.plA[1];
      const l1 = L[0] * e1[0] + L[1] * e1[1] + L[2] * e1[2], l2 = L[0] * e2[0] + L[1] * e2[1] + L[2] * e2[2];
      for (let f = 0; f < N_FAIXAS; f++) {
        const rm = (RAIOS_ANEL[f * 2] + RAIOS_ANEL[f * 2 + 1]) / 2;
        for (let k = 0; k < GX_NSEG; k++) { const a = (k + 0.5) / GX_NSEG * 6.2832, dd = Math.cos(a) * l1 + Math.sin(a) * l2; SOMBRA[f * GX_NSEG + k] = dd < 0 && rm * rm * (1 - dd * dd) < 0.96 ? 1 : 0; }
      }
    };
    const anel = (p, frente) => {
      if (p.seg[0] < 0) return;
      const czP = p.o[3], V = (b, k) => (b * (GX_NSEG + 1) + k) * 3;
      GX_SIT.forEach(([s], si) => {
        const cor = COR[s].base;
        for (let f = 0; f < N_FAIXAS; f++) {
          for (let escuro = 0; escuro < 2; escuro++) {
            const bi = f * 2, be = bi + 1;
            ctx.beginPath(); let algum = false;
            for (let k = 0; k < GX_NSEG; k++) {
              if (p.seg[k] !== si || SOMBRA[f * GX_NSEG + k] !== escuro) continue;
              const a = V(bi, k), b = V(bi, k + 1), c = V(be, k + 1), e = V(be, k);
              if (VA[a + 2] < GX_PERTO || VA[c + 2] < GX_PERTO) continue;
              if (((VA[a + 2] + VA[c + 2]) / 2 < czP) !== frente) continue;
              ctx.moveTo(VA[a], VA[a + 1]); ctx.lineTo(VA[b], VA[b + 1]); ctx.lineTo(VA[c], VA[c + 1]); ctx.lineTo(VA[e], VA[e + 1]); ctx.closePath(); algum = true;
            }
            if (algum) { ctx.fillStyle = gxRgb(escuro ? gxMix(cor, [4, 4, 7], 0.55) : cor, (frente ? 0.5 : 0.3) * ALFA_ANEL[f] * (escuro ? 0.7 : 1)); ctx.fill(); }
          }
        }
      });
    };
    // esfera pintada pixel a pixel: cada ponto do disco tem a sua normal, que dá a latitude e a longitude na textura
    // (com a rotação do planeta), a luz do sol com terminador suave, o escurecimento da borda, a sombra dos anéis sobre
    // o planeta e o fio de atmosfera. O resultado fica num canvas do planeta e só é refeito quando a câmera, a luz ou a
    // rotação mudam o bastante para aparecer na tela
    const GX_ESF_MAX = 440;
    const paraCam = (v) => [v[0] * base.R[0] + v[2] * base.R[2], v[0] * base.U[0] + v[1] * base.U[1] + v[2] * base.U[2], v[0] * base.B[0] + v[1] * base.B[1] + v[2] * base.B[2]];
    const esfera = (p, px, py, R) => {
      const T = p.tex, L = luzCam(p.W), nc = paraCam(p.nA), ac = paraCam(p.plA[0]), bc = paraCam(p.plA[1]);
      const D = Math.max(10, Math.min(GX_ESF_MAX, Math.ceil(R * 2 * dpr) + 2)), giro = GX.t * p.gira * Math.PI, q = (v) => Math.round(v * 150);
      const chave = `${D}|${Math.round(giro * D / 5)}|${q(nc[0])},${q(nc[1])},${q(nc[2])}|${q(ac[0])},${q(ac[1])},${q(ac[2])}|${q(L[0])},${q(L[1])},${q(L[2])}`;
      if (p.chaveEsf !== chave) {
        p.chaveEsf = chave;
        const cvp = p.cv || (p.cv = document.createElement('canvas'));
        if (cvp.width !== D) { cvp.width = cvp.height = D; p.img = null; }
        const cp = cvp.getContext('2d'), img = p.img || (p.img = cp.createImageData(D, D)), o = img.data;
        const td = T.d, TW = T.w, TH = T.h, r0 = D / 2 - 1, inv = 1 / r0, meio = D / 2, temAnel = p.seg[0] >= 0;
        const Ln = L[0] * nc[0] + L[1] * nc[1] + L[2] * nc[2];  // de que lado do plano dos anéis está o sol
        let i4 = 0;
        for (let j = 0; j < D; j++) {
          const y0 = -(j + 0.5 - meio) * inv;
          for (let i = 0; i < D; i++, i4 += 4) {
            const x0 = (i + 0.5 - meio) * inv, r2 = x0 * x0 + y0 * y0, rr = Math.sqrt(r2), cob = (1 - rr) * r0 + 0.5;
            if (cob <= 0) { o[i4 + 3] = 0; continue; }
            const kk = rr > 1 ? 1 / rr : 1, X = x0 * kk, Y = y0 * kk, z = r2 < 1 ? Math.sqrt(1 - r2) : 0;
            const sl = X * nc[0] + Y * nc[1] + z * nc[2];
            let u = (Math.atan2(X * bc[0] + Y * bc[1] + z * bc[2], X * ac[0] + Y * ac[1] + z * ac[2]) + giro) * 0.15915494;
            u = (u - Math.floor(u)) * TW;
            const v = (Math.asin(sl > 1 ? 1 : sl < -1 ? -1 : sl) * 0.31830989 + 0.5) * (TH - 1);
            const u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0, u1 = u0 + 1 === TW ? 0 : u0 + 1, v1 = v0 + 1 >= TH ? v0 : v0 + 1;
            const a = (v0 * TW + u0) * 3, b = (v0 * TW + u1) * 3, c = (v1 * TW + u0) * 3, e = (v1 * TW + u1) * 3, w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
            const lam = X * L[0] + Y * L[1] + z * L[2];
            let s = (lam + 0.14) / 0.34; s = s < 0 ? 0 : s > 1 ? 1 : s; s = s * s * (3 - 2 * s);  // terminador suave
            let luz = 0.12 + 0.88 * s * (0.3 + 0.7 * (lam > 0 ? lam : 0));  // o lado noturno ainda deixa ver um pouco da textura
            if (temAnel && lam > 0 && Ln !== 0) {  // sombra dos anéis: o raio do ponto até o sol cruza o plano do anel dentro de uma faixa
              const t = -sl / Ln;
              if (t > 0) { const h2 = 1 + 2 * t * lam + t * t; if (h2 > 2.25 && h2 < 4.67) luz *= h2 < 2.89 ? 0.74 : h2 < 3.1 ? 0.97 : h2 < 4 ? 0.56 : h2 < 4.2 ? 0.97 : 0.8; }
            }
            const borda = (0.56 + 0.44 * Math.sqrt(z)) * luz, f = 1 - z, rim = f * f * f * (0.06 + 0.5 * s);
            o[i4] = (td[a] * w00 + td[b] * w10 + td[c] * w01 + td[e] * w11) * borda + 150 * rim;
            o[i4 + 1] = (td[a + 1] * w00 + td[b + 1] * w10 + td[c + 1] * w01 + td[e + 1] * w11) * borda + 172 * rim;
            o[i4 + 2] = (td[a + 2] * w00 + td[b + 2] * w10 + td[c + 2] * w01 + td[e + 2] * w11) * borda + 208 * rim;
            o[i4 + 3] = cob >= 1 ? 255 : cob * 255;
          }
        }
        cp.putImageData(img, 0, 0);
      }
      const lado = D * R / (D / 2 - 1);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(p.cv, px - lado / 2, py - lado / 2, lado, lado);
      // atmosfera: halo fino por fora da borda iluminada, mais forte quando o planeta está contra o sol
      const ang = Math.atan2(-L[1], L[0]);
      ctx.beginPath(); ctx.arc(px, py, R + 0.5, ang - 1.25, ang + 1.25);
      ctx.strokeStyle = `rgba(205,220,240,${0.14 + 0.3 * Math.max(0, -L[2])})`; ctx.lineWidth = 1; ctx.stroke();
    };
    const caixasDosRotulos = [];
    const textoDoPlaneta = (texto, x, y) => {
      const metade = ctx.measureText(texto).width / 2;
      caixasDosRotulos.push({ esquerda: x - metade, direita: x + metade, topo: y - 13, base: y + 4 });
      ctx.fillText(texto, x, y);
    };
    const desenhoPlaneta = (p) => {
      const [px, py, s, cz] = p.o, R = Math.max(3, p.tam * s), m = R * 2.4 + 40;
      if (px < -m || px > W + m || py < -m || py > H + m) return;
      const apagado = GX.foco && p.x.nome !== GX.foco;
      const alfa = (apagado ? 0.3 : 1) * nevoa(cz);
      ctx.globalAlpha = alfa;
      verticesAnel(p);
      p.aneis.forEach((r) => orbita(p.W, p.plA, r, 0.055, 0.025, cz, 1));
      anel(p, false);
      ctx.globalAlpha = 1;
      esfera(p, px, py, R);
      if (alfa < 0.99) { ctx.beginPath(); ctx.arc(px, py, R + 0.6, 0, 6.2832); ctx.fillStyle = `rgba(5,5,8,${1 - alfa})`; ctx.fill(); }
      ctx.globalAlpha = alfa;
      anel(p, true);
      p.aneis.forEach((r) => orbita(p.W, p.plA, r, 0.055, 0.025, cz, 2));
      const perto = (hover && hover.p === p) || GX.foco === p.x.nome;
      let yr = py + R;  // abaixo do anel, qualquer que seja o ângulo
      if (p.seg[0] >= 0) for (let k = 0; k <= GX_NSEG; k += 3) yr = Math.max(yr, VA[(BORDA_ANEL * (GX_NSEG + 1) + k) * 3 + 1]);
      const yl = Math.min(yr, py + R * 2.4) + 14;
      ctx.font = `500 ${Math.max(10, Math.min(12.5, R * 0.55))}px ${mono}`; ctx.textAlign = 'center'; ctx.fillStyle = hover && hover.p === p ? 'rgba(244,244,245,.95)' : 'rgba(228,228,231,.72)';
      // O rótulo não sai pelas bordas nem entra sob o painel flutuante (no celular, "Engenharia" era cortado à esquerda).
      const caber = (txt) => { const meia = ctx.measureText(txt).width / 2 + 4; return Math.min(Math.max(px, meia), Math.max(meia, livre - meia)); };
      textoDoPlaneta(p.x.nome, caber(p.x.nome), yl);
      if (perto) {  // a contagem só aparece de perto, para não poluir a visão geral
        const atr = p.x.todos.filter((r) => r.situacao === 'Atrasado').length;
        ctx.font = `10px ${mono}`; ctx.fillStyle = 'rgba(161,161,170,.7)';
        const cont = `${p.x.todos.length} em andamento${atr ? ` · ${atr} atrasados` : ''}`;
        textoDoPlaneta(cont, caber(cont), yl + 13);
      }
      ctx.globalAlpha = 1;
      alvos.push({ x: px, y: py, r: R * 1.4 + 6, cz, p });
    };
    const desenhoLua = (c) => {
      const [x, y, s, cz] = c.o;
      if (x < -30 || x > W + 30 || y < -30 || y > H + 30) return;
      const apagado = GX.foco && c.centro && c.centro.x.nome !== GX.foco;
      const R = Math.max(1.3, c.tam * s * 1.45) * (hover && hover.c === c ? 1.6 : 1);
      const cor = COR[c.r.situacao] || COR_SEM, [lx, ly, lz] = luzCam(c.W);
      ctx.globalAlpha = (apagado ? 0.16 : 1) * nevoa(cz);
      if (c.r.situacao === 'Atrasado' && !apagado) {  // brilho avermelhado discreto
        const a = 0.16 + 0.08 * Math.sin(GX.t * 1.4 + c.fase), rr = R * 3.4;
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, gxRgb(cor.base, a)); g.addColorStop(1, gxRgb(cor.base, 0));
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      const g = ctx.createRadialGradient(x + lx * R * 0.5, y - ly * R * 0.5, R * 0.05, x, y, R * 1.08);
      g.addColorStop(0, gxRgb(cor.claro)); g.addColorStop(lz < 0 ? 0.38 : 0.55, gxRgb(cor.base)); g.addColorStop(1, gxRgb(cor.escuro));
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      const pl = c.centro;
      if (pl && pl.tam) {  // eclipse: a lua passa atrás do planeta em relação ao sol e entra na sombra dele
        const C = pl.W, l = Math.hypot(C[0], C[1], C[2]) || 1, Lx = -C[0] / l, Ly = -C[1] / l, Lz = -C[2] / l, rx = c.W[0] - C[0], ry = c.W[1] - C[1], rz = c.W[2] - C[2], dd = rx * Lx + ry * Ly + rz * Lz;
        if (dd < 0) {
          const dist = Math.hypot(rx - dd * Lx, ry - dd * Ly, rz - dd * Lz), k = Math.max(0, Math.min(1, (pl.tam * 1.08 - dist) / (pl.tam * 0.28)));
          if (k > 0) { ctx.beginPath(); ctx.arc(x, y, R + 0.4, 0, Math.PI * 2); ctx.fillStyle = `rgba(4,4,7,${(0.78 * k).toFixed(3)})`; ctx.fill(); }
        }
      }
      if (hover && hover.c === c) { ctx.beginPath(); ctx.arc(x, y, R + 3.5, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(244,244,245,.75)'; ctx.lineWidth = 0.8; ctx.stroke(); }
      ctx.globalAlpha = 1;
      if (!apagado) alvos.push({ x, y, r: Math.max(5, R + 3), cz, c });
    };
    // o sol: o escopo escolhido no topo (disco com escurecimento de borda, coroa e brilho difuso)
    const desenhoSol = () => {
      const [sx, sy, s, cz] = SOL.o, Rs = Math.max(8, (cena.central ? 26 : 19) * s * 1.05), pulso = 1 + 0.018 * Math.sin(GX.t * 1.6) + 0.01 * Math.sin(GX.t * 3.3);
      if (sx < -Rs * 16 || sx > W + Rs * 16 || sy < -Rs * 16 || sy > H + Rs * 16) return;
      ctx.globalCompositeOperation = 'lighter';
      const rg = Math.min(Rs * 16, Math.max(W, H) * 1.2);
      let g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rg);
      g.addColorStop(0, 'rgba(255,232,196,.14)'); g.addColorStop(0.18, 'rgba(255,214,166,.05)'); g.addColorStop(1, 'rgba(255,200,150,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - rg, sy - rg, rg * 2, rg * 2);
      g = ctx.createRadialGradient(sx, sy, Rs * 0.85, sx, sy, Rs * 3.4 * pulso);
      g.addColorStop(0, 'rgba(255,238,212,.55)'); g.addColorStop(0.28, 'rgba(255,220,176,.16)'); g.addColorStop(1, 'rgba(255,205,150,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, Rs * 3.4 * pulso, 0, Math.PI * 2); ctx.fill();
      const coroa = gxCoroa(), r1 = Rs * 6.4 * pulso, r2 = Rs * 4.3;
      ctx.save(); ctx.translate(sx, sy);
      ctx.rotate(GX.t * 0.011); ctx.globalAlpha = 0.5; ctx.drawImage(coroa, -r1, -r1, r1 * 2, r1 * 2);
      ctx.rotate(-GX.t * 0.027 + 1.7); ctx.globalAlpha = 0.38; ctx.drawImage(coroa, -r2, -r2, r2 * 2, r2 * 2);
      ctx.restore(); ctx.globalAlpha = 1;
      g = ctx.createLinearGradient(sx - Rs * 11, sy, sx + Rs * 11, sy);  // reflexo horizontal da lente, bem discreto
      g.addColorStop(0, 'rgba(255,230,200,0)'); g.addColorStop(0.5, 'rgba(255,236,214,.12)'); g.addColorStop(1, 'rgba(255,230,200,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - Rs * 11, sy - 0.9, Rs * 22, 1.8);
      ctx.globalCompositeOperation = 'source-over';
      g = ctx.createRadialGradient(sx, sy, 0, sx, sy, Rs);
      g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.55, '#FFF8EA'); g.addColorStop(0.86, '#FFE4BA'); g.addColorStop(0.97, '#F4C88E'); g.addColorStop(1, 'rgba(244,200,142,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, Rs * 1.03, 0, Math.PI * 2); ctx.fill();
      alvos.push({ x: sx, y: sy, r: Rs, cz, sol: true });
    };

    const rotularSol = () => {
      const [x, y, escala, profundidade] = SOL.o;
      if (profundidade < GX_PERTO || x < 0 || x > livre || y < 0 || y > H) return;
      const raio = Math.max(8, (cena.central ? 26 : 19) * escala * 1.05);
      ctx.font = `500 10.5px ${mono}`;
      const meia = ctx.measureText(d.rotuloSol).width / 2 + 4;
      const candidatos = [[x, y + raio + 22], [x, y - raio - 12], [x + raio + meia + 6, y + 4], [x - raio - meia - 6, y + 4]];
      for (const [cx, cy] of candidatos) {
        if (cx - meia < 0 || cx + meia > livre || cy - 15 < 0 || cy + 6 > H) continue;
        if (caixasDosRotulos.some(b => cx - meia < b.direita && cx + meia > b.esquerda && cy - 15 < b.base && cy + 6 > b.topo)) continue;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(228,228,231,.7)';
        ctx.fillText(d.rotuloSol, cx, cy);
        break;
      }
    };

    function quadro(agora) {
      raf = 0;
      if (!vivo || !cv.isConnected) return;
      if (document.hidden || !visivel || !W) return;  // volta pelo acordar(): visibilidade ou interseção
      const dt = Math.min(0.05, (agora - ult) / 1000); ult = agora;
      if (!GX.pausa) GX.t += dt;
      const t = GX.t;
      // posições no espaço
      cena.planetas.forEach((p) => { if (cena.central) p.W = ORIGEM; else posOrb(ORIGEM, p.pl, p.orb, p.a0 + p.w * t, 0, p.W); });
      for (const c of cena.corpos) posOrb(c.centro ? c.centro.W : ORIGEM, c.pl, c.orb, c.a0 + c.w * t, c.h, c.W);
      // câmera: inércia depois de soltar, giro bem lento quando ninguém mexe, e chegada suave ao alvo
      if (!gesto) {
        alvo.giro += vel.giro * dt; alvo.incl = gxLim(alvo.incl + vel.incl * dt);
        const am = Math.exp(-dt * 3.2); vel.giro *= am; vel.incl *= am;
        if (!dentro && !GX.pausa && agora - ultMexida > 6000) alvo.giro += 0.012 * dt;
      }
      if (GX.foco && segue) { const p = cena.planetas.find((q) => q.x.nome === GX.foco); if (p) [alvo.tx, alvo.ty, alvo.tz] = p.W; }
      const kr = reduce.matches ? 1 : 1 - Math.exp(-dt * 10), kp = reduce.matches ? 1 : 1 - Math.exp(-dt * 4);
      cam.giro += (alvo.giro - cam.giro) * kr; cam.incl += (alvo.incl - cam.incl) * kr;
      for (const k of ['dist', 'tx', 'ty', 'tz']) cam[k] += (alvo[k] - cam[k]) * kp;
      GX.giro = alvo.giro; GX.incl = alvo.incl;
      base = gxBase(cam.giro, cam.incl);
      // céu: só é redesenhado quando a câmera gira
      const chave = `${cam.giro.toFixed(4)}|${cam.incl.toFixed(4)}`;
      if (chave !== ceuChave) { desenharCeu(); ceuChave = chave; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(ceu, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // estrelas mais brilhantes: cintilam e têm um leve brilho de difração
      ctx.globalCompositeOperation = 'lighter';
      for (const e of ceuD.brilhantes) {
        const v = e.v, B = base.B, vz = -(v[0] * B[0] + v[1] * B[1] + v[2] * B[2]);
        if (vz < 0.05) continue;
        const x = CX + F * (v[0] * base.R[0] + v[2] * base.R[2]) / vz, y = CY - F * (v[0] * base.U[0] + v[1] * base.U[1] + v[2] * base.U[2]) / vz;
        if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
        const a = (0.25 + 0.6 * e.m) * (0.82 + 0.18 * Math.sin(t * (1.1 + e.m) + e.f)), r = 0.6 + e.m * 1.4;
        ctx.globalAlpha = a; ctx.drawImage(spr.estrela, x - r * 4, y - r * 4, r * 8, r * 8);
        if (e.m > 0.55) { ctx.globalAlpha = a * 0.22; ctx.fillStyle = `rgb(${e.c})`; ctx.fillRect(x - r * 7, y - 0.35, r * 14, 0.7); ctx.fillRect(x - 0.35, y - r * 7, 0.7, r * 14); }
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      alvos = [];
      caixasDosRotulos.length = 0;
      proj(ORIGEM, SOL.o);
      const czSol = SOL.o[3];
      // órbitas e anéis de referência, atrás de tudo
      if (GX.modo === 'prazo') {
        // zona dos atrasados: névoa avermelhada em volta do sol
        const faixa = [], ok = [94, 146].every((r) => { for (let i = 0; i <= 72; i++) { const o = proj(posOrb(ORIGEM, PLANO, r, i / 72 * 6.2832, 0, Q), [0, 0, 0, 0]); if (o[3] < GX_PERTO) return false; faixa.push(o); } return true; });
        if (ok) { ctx.beginPath(); faixa.forEach((o, i) => (i % 73 === 0 ? ctx.moveTo(o[0], o[1]) : ctx.lineTo(o[0], o[1]))); ctx.fillStyle = 'rgba(196,115,110,.055)'; ctx.fill('evenodd'); }
        GX_ANEIS.forEach((_, i) => orbita(ORIGEM, PLANO, 120 + i * 62, i === 0 ? 0.22 : 0.08, i === 0 ? 0.1 : 0.03, czSol, 0, i === 5));
      } else if (cena.central) {
        cena.planetas.forEach((p) => p.aneis.forEach((r) => orbita(ORIGEM, PLANO, r, 0.07, 0.03, czSol)));
      } else {
        cena.planetas.forEach((p) => { const apag = GX.foco && p.x.nome !== GX.foco; orbita(ORIGEM, p.pl, p.orb, apag ? 0.03 : 0.085, apag ? 0.015 : 0.035, czSol); });
      }
      // corpos do mais distante para o mais perto
      for (const c of lista) { if (c.tipo === 'sol') continue; proj(c.W, c.o); }
      proj(ORIGEM, SOL.o);
      lista.sort((a, b) => b.o[3] - a.o[3]);
      for (const c of lista) {
        if (c.o[3] < GX_PERTO) continue;
        if (c.tipo === 'poeira') {
          const [x, y, s, cz] = c.o;
          if (x < 0 || x > W || y < 0 || y > H) continue;
          const apag = GX.foco && c.centro.x.nome !== GX.foco, tm = Math.max(0.6, Math.min(2.2, c.tam * s * 1.2));
          ctx.globalAlpha = (apag ? 0.06 : 0.3) * nevoa(cz); ctx.fillStyle = '#A39C92';
          if (tm < 1.4) ctx.fillRect(x, y, tm, tm); else { ctx.beginPath(); ctx.arc(x, y, tm / 2, 0, 6.2832); ctx.fill(); }
          ctx.globalAlpha = 1;
        } else if (c.tipo === 'lua') desenhoLua(c);
        else if (c.tipo === 'planeta') desenhoPlaneta(c);
        else desenhoSol();
      }
      // rótulos dos anéis, no lado oposto à câmera
      ctx.textAlign = 'center';
      if (GX.modo === 'prazo') {
        GX_ANEIS.forEach(([, rot], i) => {
          const o = pontoAoFundo(120 + i * 62, [0, 0, 0, 0]);
          if (o[3] < GX_PERTO) return;
          ctx.font = `10px ${mono}`; ctx.fillStyle = i === 0 ? 'rgba(214,150,145,.85)' : 'rgba(161,161,170,.6)'; ctx.fillText(rot, o[0], o[1] - 6);
        });
        cena.rotulos.forEach((rt) => {
          const a = rt.a + GX_V.prazo * t, o = proj(posOrb(ORIGEM, PLANO, 120 + 6 * 62 + 6, a, 0, Q), [0, 0, 0, 0]);
          if (o[3] < GX_PERTO) return;
          ctx.font = `10.5px ${mono}`; ctx.fillStyle = 'rgba(228,228,231,.7)'; ctx.fillText(`${rt.nome} · ${rt.n}`, o[0], o[1]);
        });
      } else if (cena.central) {
        cena.planetas.forEach((p) => p.rotAneis.forEach(([r, e, n]) => {
          const o = pontoAoFundo(r, [0, 0, 0, 0]);
          if (o[3] < GX_PERTO) return;
          ctx.font = `10px ${mono}`; ctx.fillStyle = 'rgba(161,161,170,.7)'; ctx.fillText(`${e.toLowerCase()} · ${n}`, o[0], o[1] - 6);
        }));
      }
      rotularSol();
      // vinheta: escurece as bordas como numa lente
      const g = ctx.createRadialGradient(W / 2 + (CX - W / 2) * 0.5, H / 2, Math.min(W, H) * 0.35, W / 2 + (CX - W / 2) * 0.5, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // parado (pausa e câmera assentada, sem gesto): para de pedir quadros até a próxima interação
      const assentada = Math.abs(alvo.giro - cam.giro) < 1e-4 && Math.abs(alvo.incl - cam.incl) < 1e-4 && Math.abs(alvo.dist - cam.dist) < 0.05 * Math.max(1, cam.dist / 100)
        && Math.abs(vel.giro) < 1e-4 && Math.abs(vel.incl) < 1e-4;
      if (GX.pausa && !gesto && assentada && performance.now() - ultMexida > 400) return;
      raf = requestAnimationFrame(quadro);
    }
    function acordar() {
      if (!vivo || raf || document.hidden || !visivel || !ctx) return;
      ult = performance.now();
      raf = requestAnimationFrame(quadro);
    }

    // interação: arrastar gira em 360°, botão direito / Shift / dois dedos movem, roda / pinça aproximam
    // Converte para as coordenadas de layout do canvas (W×H), mesmo com o quadro ainda escalado/inclinado pela entrada.
    const rel = (e) => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * (W / (b.width || W)), (e.clientY - b.top) * (H / (b.height || H))]; };
    const achar = (mx, my) => { let m = null; for (const a of alvos) if (Math.hypot(a.x - mx, a.y - my) <= a.r && (!m || a.cz < m.cz)) m = a; return m; };  // o mais perto da câmera
    const limitarAlvo = () => {  // o alvo não se afasta demais do sistema
      const lim = cena.raio * 1.6, l = Math.hypot(alvo.tx, alvo.ty, alvo.tz);
      if (l > lim) { alvo.tx *= lim / l; alvo.ty *= lim / l; alvo.tz *= lim / l; }
    };
    const mover = (dx, dy) => {
      const k = cam.dist / F, R = base.R, U = base.U;
      alvo.tx += (-dx * R[0] + dy * U[0]) * k; alvo.ty += (dy * U[1]) * k; alvo.tz += (-dx * R[2] + dy * U[2]) * k;
      limitarAlvo(); segue = false;
    };
    const mostrarDica = (mx, my) => {
      if (!hover || hover.sol) { dica.hidden = true; return; }
      if (hover.c) {
        const r = hover.c.r;
        dica.innerHTML = `<div class="gx-d-t"><span class="mono">${esc(r.numero)}</span>${esc(r.tipo)}</div><b>${esc(r.titulo)}</b>
          <div class="gx-d-l">${esc(r.area)} · ${esc(r.estagio)}</div>
          <div class="gx-d-l"><i data-st="background:${GX_COR[r.situacao] || '#8A8A94'}"></i>${esc(r.situacao)}${r.fim_previsto ? ` · fim previsto ${dataBR(r.fim_previsto)}${r.dias_para_fim != null ? (r.dias_para_fim < 0 ? ` (${nf(-r.dias_para_fim)} d de atraso)` : ` (${nf(r.dias_para_fim)} d)`) : ''}` : ''}</div>
          ${r.metas ? `<div class="gx-d-l">${nf(r.metas)} ${r.metas === 1 ? 'meta' : 'metas'}${r.atingimento != null ? ` · ${nf(r.atingimento)}% de atingimento` : ''}</div>` : ''}`;
      } else {
        const x = hover.p.x, atr = x.todos.filter((r) => r.situacao === 'Atrasado').length;
        dica.innerHTML = `<div class="gx-d-t"><span class="mono">${esc(x.nome)}</span>área</div><b>${nf(x.todos.length)} em andamento</b>
          <div class="gx-d-l">${nf(atr)} atrasados · ${nf(x.enc.length)} encerrados em 12 meses</div><div class="gx-d-l">Clique para entrar no sistema</div>`;
      }
      aplicarEstilos(dica);
      dica.hidden = false;
      const w = dica.offsetWidth, h = dica.offsetHeight;
      dica.style.left = `${Math.max(8, Math.min(W - w - 10, mx + 16))}px`; dica.style.top = `${my + h + 20 > H ? Math.max(8, my - h - 12) : my + 16}px`;
    };
    const doisPontos = () => { const [a, b] = [...pontos.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
    const mexeu = () => { ultMexida = performance.now(); acordar(); };
    on(cv, 'contextmenu', (e) => e.preventDefault());
    let armado = false;  // a roda só aproxima depois de um clique na galáxia, até o cursor sair dela
    on(cv, 'pointerenter', () => { dentro = true; });
    on(cv, 'pointerleave', () => { dentro = false; armado = false; if (!gesto) { hover = null; dica.hidden = true; mexeu(); } });
    on(cv, 'pointerdown', (e) => {
      armado = true;
      cv.setPointerCapture(e.pointerId); cv.focus({ preventScroll: true });
      const [mx, my] = rel(e);
      pontos.set(e.pointerId, [mx, my]); mexeu(); dica.hidden = true;
      vel.giro = vel.incl = 0;
      if (pontos.size === 2) { const q = doisPontos(); gesto = { modo: 'pinca', d0: q.d, dist0: alvo.dist, c: q.c, moveu: true }; return; }
      gesto = { modo: e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey ? 'mover' : 'girar', x0: mx, y0: my, x: mx, y: my, moveu: false, tUlt: performance.now(), tipo: e.pointerType };
    });
    on(cv, 'pointermove', (e) => {
      const [mx, my] = rel(e);
      if (!gesto) {
        if (e.pointerType !== 'mouse') return;
        const h = achar(mx, my);
        if (h !== hover) { hover = h; mexeu(); }
        cv.style.cursor = hover ? 'pointer' : 'grab'; mostrarDica(mx, my); return;
      }
      mexeu();
      if (pontos.has(e.pointerId)) pontos.set(e.pointerId, [mx, my]);
      if (gesto.modo === 'pinca') {
        if (pontos.size < 2) return;
        const q = doisPontos();
        alvo.dist = limDist(gesto.dist0 * gesto.d0 / Math.max(10, q.d)); mover(q.c[0] - gesto.c[0], q.c[1] - gesto.c[1]); gesto.c = q.c;
        return;
      }
      const dx = mx - gesto.x, dy = my - gesto.y; gesto.x = mx; gesto.y = my;
      if (!gesto.moveu && Math.hypot(mx - gesto.x0, my - gesto.y0) > 4) { gesto.moveu = true; hover = null; cv.style.cursor = 'grabbing'; }
      if (!gesto.moveu) return;
      if (gesto.modo === 'girar') {
        const agora = performance.now(), dtm = Math.max(8, agora - gesto.tUlt) / 1000; gesto.tUlt = agora;
        const dg = -dx * 0.0062, di = dy * 0.0062;
        alvo.giro += dg; alvo.incl = gxLim(alvo.incl + di);
        vel.giro = vel.giro * 0.5 + dg / dtm * 0.5; vel.incl = vel.incl * 0.5 + di / dtm * 0.5;
      } else mover(dx, dy);
    });
    const soltar = (e) => {
      pontos.delete(e.pointerId);
      if (!gesto) return;
      if (gesto.modo === 'pinca') { if (!pontos.size) gesto = null; return; }
      const g = gesto; gesto = null; cv.style.cursor = 'grab'; mexeu();
      if (performance.now() - g.tUlt > 120 || reduce.matches) vel.giro = vel.incl = 0;  // soltou parado: sem inércia
      if (g.moveu || e.type === 'pointercancel') return;
      const [mx, my] = rel(e), h = achar(mx, my);
      if (!h) return;
      if (h.c) api.abrirProjeto(h.c.r);
      else if (h.p) focar(h.p);
      else if (h.sol) focar(null);
    };
    on(cv, 'pointerup', soltar); on(cv, 'pointercancel', soltar);
    on(cv, 'dblclick', () => { focar(null); alvo.incl = GX_INCL; mexeu(); });
    on(cv, 'wheel', (e) => {
      // Só aproxima com a galáxia focada (depois de um clique) ou com Ctrl/pinça do touchpad:
      // sem isso, quem rola a página com o cursor sobre a galáxia ficava preso nela.
      if (!armado && document.activeElement !== cv && !e.ctrlKey) return;
      e.preventDefault(); mexeu();
      const passo = Math.max(-1, Math.min(1, e.deltaY * (e.deltaMode ? 33 : 1) / 100));
      const nova = limDist(alvo.dist * Math.exp(passo * 0.18)), f = nova / alvo.dist;
      if (!GX.foco && f > 1) {  // ao afastar, o alvo volta aos poucos para o sol
        const m = Math.max(0, 1 - (f - 1) * 1.6); alvo.tx *= m; alvo.ty *= m; alvo.tz *= m;
      } else if (!GX.foco) {  // ao aproximar, vai em direção ao ponto sob o cursor, no plano das órbitas
        const [mx, my] = rel(e), b = gxBase(alvo.giro, alvo.incl), ux = (mx - CX) / F, uy = -(my - CY) / F;
        const C = [alvo.tx + b.B[0] * alvo.dist, alvo.ty + b.B[1] * alvo.dist, alvo.tz + b.B[2] * alvo.dist];
        const dir = [-b.B[0] + ux * b.R[0] + uy * b.U[0], -b.B[1] + uy * b.U[1], -b.B[2] + ux * b.R[2] + uy * b.U[2]];
        if (Math.abs(dir[1]) > 1e-3) {
          const k = (alvo.ty - C[1]) / dir[1];
          if (k > 0) { const m = 1 - f; alvo.tx += (C[0] + dir[0] * k - alvo.tx) * m; alvo.tz += (C[2] + dir[2] * k - alvo.tz) * m; limitarAlvo(); }
        }
      }
      alvo.dist = nova;
    }, { passive: false });
    on(cv, 'keydown', (e) => {
      const k = e.key; let ok = true;
      if (k === 'ArrowLeft') alvo.giro += 0.12; else if (k === 'ArrowRight') alvo.giro -= 0.12;
      else if (k === 'ArrowUp') alvo.incl = gxLim(alvo.incl + 0.1); else if (k === 'ArrowDown') alvo.incl = gxLim(alvo.incl - 0.1);
      else if (k === '+' || k === '=') alvo.dist = limDist(alvo.dist / 1.25); else if (k === '-') alvo.dist = limDist(alvo.dist * 1.25);
      else if (k === '0' || k === 'Home') { focar(null); alvo.incl = GX_INCL; } else ok = false;
      if (ok) { e.preventDefault(); e.stopPropagation(); mexeu(); }
    });
    function focar(p, sem) {
      GX.foco = p ? p.x.nome : null; segue = !!p;
      if (p) alvo.dist = limDist(((p.aneis.length ? p.aneis[p.aneis.length - 1] : p.tam * 2.2) + 26) * F / (Math.min(livre, H) * 0.34));
      else { alvo.tx = alvo.ty = alvo.tz = 0; alvo.dist = distBase; }
      if (!sem) { painel(); if (p && api.aviso) api.aviso(`Sistema ${p.x.nome}: ${p.x.todos.length} projetos em andamento`); }
      mexeu();
    }
    const reconstruir = () => { destruir(); montar(host, api, inst); };
    const acao = (a, v, botao) => {
      mexeu();
      if (a === 'pausa') {
        GX.pausa = !GX.pausa;
        try { window.localStorage.setItem(CHAVE_PAUSA, GX.pausa ? '1' : '0'); } catch { /* sem armazenamento: vale só nesta visita */ }
        por(botao, GX.pausa ? ICO_PLAY : ICO_PAUSA);
        const r = GX.pausa ? 'Retomar o movimento' : 'Pausar o movimento';
        botao.setAttribute('aria-label', r); botao.title = r;
      } else if (a === 'mais') alvo.dist = limDist(alvo.dist / 1.3);
      else if (a === 'menos') alvo.dist = limDist(alvo.dist * 1.3);
      else if (a === 'centro') { focar(null); alvo.incl = GX_INCL; }
      else if (a === 'vista') {
        vel.giro = vel.incl = 0; alvo.incl = GX_VISTAS[v] ?? GX_INCL;
        if (!GX.foco) { alvo.dist = Math.min(distBase * 3, enquadrar(alvo.incl)); alvo.tx = alvo.ty = alvo.tz = 0; }
      } else if (a === 'modo') { if (GX.modo !== v) { GX.modo = v; GX.foco = null; reconstruir(); } }
      else if (a === 'sit') { GX.ocultos.has(v) ? GX.ocultos.delete(v) : GX.ocultos.add(v); GX.foco = null; reconstruir(); }
      else if (a === 'foco') { const p = cena.planetas.find((q) => q.x.nome === v); if (p) focar(p); }
      else if (a === 'projeto') { const r = d.todos.find((x) => x.numero === v); if (r) api.abrirProjeto(r); }
    };
    on(host, 'click', (e) => {
      const b = e.target.closest('[data-gx]');
      if (!b || !host.contains(b)) return;
      const foco = b.dataset.gx === 'modo' || b.dataset.gx === 'sit' ? `[data-gx="${b.dataset.gx}"][data-v="${b.dataset.v}"]` : null;
      acao(b.dataset.gx, b.dataset.v, b);
      if (foco) { const n = host.querySelector(foco); if (n) n.focus({ preventScroll: true }); }
    });
    on(document, 'visibilitychange', () => { if (!document.hidden) acordar(); });
    const aoMudarMovimento = () => { if (reduce.matches && pausaSalva === null) GX.pausa = true; mexeu(); };
    on(reduce, 'change', aoMudarMovimento);

    if ('ResizeObserver' in window) { ro = new ResizeObserver(ajustar); ro.observe(espaco); } else on(window, 'resize', ajustar);
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((entradas) => { visivel = entradas[entradas.length - 1].isIntersecting; if (visivel) mexeu(); }, { rootMargin: '80px' });
      io.observe(host);
    }
    ajustar();

    function destruir() {
      vivo = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      limpar.forEach((fn) => fn()); limpar.length = 0;
    }
    inst.atual = destruir;
    inst.destruir = () => inst.atual();
    return inst;
  }

  window.OrbGalaxia = { montar };
})();
