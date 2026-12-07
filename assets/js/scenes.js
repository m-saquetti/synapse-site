// Cenas guiadas pela rolagem. Nada aqui se move sozinho: cada quadro é a posição da rolagem.
// Barra de progresso, saída da abertura, "do ruído ao sinal", manifesto, faixa de serviços,
// cartões empilhados, entrada da demonstração, linha do processo e botões magnéticos.
// Leituras de layout antes das escritas, num único requestAnimationFrame.
// Com movimento reduzido, tudo volta ao estado final estático (o CSS cuida do resto).
'use strict';

(() => {
  const doc = document.documentElement;
  const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fineMq = window.matchMedia('(hover: hover) and (pointer: fine)');

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const range = (p, a, b) => clamp((p - a) / (b - a));
  const easeOut = (t) => 1 - (1 - t) ** 3;
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let enabled = false;
  const scenes = [];

  /* ---------- Motor ---------- */
  let scheduled = false;
  function request() {
    if (scheduled || !enabled) return;
    scheduled = true;
    window.requestAnimationFrame(frame);
  }
  function frame() {
    scheduled = false;
    if (!enabled) return;
    const y = window.scrollY;
    for (const s of scenes) if (s.read) s.read(y);
    for (const s of scenes) s.write(y);
  }
  function measure() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    for (const s of scenes) if (s.measure) s.measure();
    request();
  }
  const absTop = (el) => el.getBoundingClientRect().top + window.scrollY;

  /* ---------- Barra de progresso ---------- */
  function progressScene() {
    const bar = document.querySelector('.scroll-progress span');
    if (!bar) return null;
    let max = 1;
    let last = -1;
    return {
      measure() { max = Math.max(1, doc.scrollHeight - vh); },
      write(y) {
        const p = Math.round(clamp(y / max) * 1000) / 1000;
        if (p === last) return;
        last = p;
        bar.style.transform = `scaleX(${p})`;
      },
      reset() { bar.style.transform = ''; last = -1; },
    };
  }

  /* ---------- Saída da abertura ---------- */
  function heroScene() {
    const hero = document.querySelector('.hero');
    const inner = hero && hero.querySelector('.hero-inner');
    const foot = hero && hero.querySelector('.hero-foot');
    if (!hero || !inner) return null;
    let h = 1;
    let last = -1;
    return {
      measure() { h = hero.offsetHeight || 1; },
      write(y) {
        const p = Math.round(clamp(y / h) * 1000) / 1000;
        if (p === last) return;
        last = p;
        inner.style.transform = p ? `translate3d(0, ${(-p * 90).toFixed(1)}px, 0)` : '';
        inner.style.opacity = p ? String(1 - range(p, 0.15, 0.75)) : '';
        if (foot) foot.style.opacity = p ? String(1 - range(p, 0.02, 0.3)) : '';
      },
      reset() { inner.style.transform = ''; inner.style.opacity = ''; if (foot) foot.style.opacity = ''; last = -1; },
    };
  }

  /* ---------- Do ruído ao sinal ---------- */
  // As fontes saem da dispersão, entram em órbita e convergem no painel.
  const FILES = [
    ['vendas_jan.xlsx', '#22c55e'], ['estoque.csv', '#38bdf8'], ['ERP · pedidos', '#a78bfa'], ['CRM · funil', '#fb923c'],
    ['qualidade.xlsx', '#22c55e'], ['API · financeiro', '#fbbf24'], ['faturamento.pdf', '#f87171'], ['RES: relatório semanal', '#fbbf24'],
    ['paradas_linha.xlsx', '#22c55e'], ['compras.csv', '#38bdf8'], ['metas_T3.xlsx', '#22c55e'], ['print_painel.png', '#94a3b8'],
    ['frota.csv', '#38bdf8'], ['OS_abertas.xlsx', '#22c55e'], ['NF-e · XML', '#a78bfa'], ['ponto.csv', '#38bdf8'],
    ['RES: RES: números', '#fbbf24'], ['inventario.xlsx', '#22c55e'], ['devolucoes.csv', '#38bdf8'], ['custos.xlsx', '#22c55e'],
    ['SLA_entregas.xlsx', '#22c55e'], ['export (7).csv', '#38bdf8'], ['portal · transportes', '#a78bfa'], ['orcamento_v3_FINAL.xlsx', '#22c55e'],
  ];

  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function storyScene() {
    const section = document.querySelector('.story');
    if (!section) return null;
    const stage = section.querySelector('.story-stage');
    const chipsHost = section.querySelector('.story-chips');
    const orbit = section.querySelector('.story-orbit');
    const panel = section.querySelector('.story-panel');
    const core = section.querySelector('.story-core');
    const steps = Array.from(section.querySelectorAll('.story-step'));
    const textBlock = section.querySelector('.story-steps');
    const noteEl = section.querySelector('.story-note');
    const ticksWrap = section.querySelector('.story-ticks');
    const tickBars = Array.from(section.querySelectorAll('.story-ticks span')).map((t) => {
      let bar = t.querySelector('i');
      if (!bar) { bar = document.createElement('i'); t.append(bar); }
      return bar;
    });
    const count = section.querySelector('.story-count');
    const sources = section.querySelector('.sp-sources');
    const bars = Array.from(section.querySelectorAll('.sp-bars span'));
    if (!stage || !chipsHost || !panel || !textBlock) return null;

    let chips = [];
    let top = 0;
    let height = 1;
    let center = { x: 0, y: 0 };
    let panelBox = { w: 360, h: 300 };
    let orbitRadius = 0;
    let cinematic = false;
    let activeStep = -1;
    let lastP = -1;
    let lastCount = -1;

    function build() {
      chipsHost.textContent = '';
      const n = vw < 700 ? 14 : FILES.length;
      const rand = seeded(7);
      chips = FILES.slice(0, n).map(([name, color], i) => {
        const el = document.createElement('span');
        el.className = 'story-chip';
        const ico = document.createElement('i');
        ico.style.setProperty('--c', color);
        el.append(ico, document.createTextNode(name));
        chipsHost.append(el);
        return {
          el, i,
          sx: lerp(-0.5, 0.5, rand()), sy: lerp(-0.44, 0.44, rand()),
          depth: lerp(0.62, 1.18, rand()),
          rot: lerp(-16, 16, rand()),
          drift: lerp(-0.18, 0.18, rand()),
          tx: lerp(-0.32, 0.32, rand()), ty: lerp(-0.28, 0.32, rand()),
          delay: rand() * 0.08,
          w: 0, h: 0, last: '',
        };
      });
    }

    return {
      measure() {
        section.classList.add('is-cinematic');
        const st = stage.getBoundingClientRect();
        const text = textBlock.getBoundingClientRect();
        const noteBox = noteEl ? noteEl.getBoundingClientRect() : null;
        const ticksBox = ticksWrap ? ticksWrap.getBoundingClientRect() : null;
        // Elementos ocultos (altura 0) não entram na conta. O neutro é -Infinity, não 0: as coordenadas são da janela
        // e ficam negativas quando a seção já passou; 0 faria a cena "colidir" e desligar no meio da rolagem.
        const edge = (box, side) => (box && box.height ? box[side] : -Infinity);
        const copyRight = Math.max(text.right, edge(noteBox, 'right'), edge(ticksBox, 'right'));
        const copyBottom = Math.max(text.bottom, edge(noteBox, 'bottom'), edge(ticksBox, 'bottom'));
        // Medir a posição final mesmo quando o painel está no meio da animação de escala.
        const halfW = panel.offsetWidth / 2;
        const halfH = panel.offsetHeight / 2;
        const cx = st.left + panel.offsetLeft;
        const cy = st.top + panel.offsetTop;
        const gap = 20;
        const separated = copyRight + gap <= cx - halfW || copyBottom + gap <= cy - halfH;
        cinematic = separated && cy + halfH <= st.bottom && cy - halfH >= st.top;
        if (!cinematic) {
          this.reset();
          return;
        }
        lastP = -1;
        lastCount = -1;
        if (!chips.length || (vw < 700) !== (chips.length < FILES.length)) build();
        top = absTop(section);
        height = Math.max(1, section.offsetHeight - vh);
        // Centro do painel em relação ao centro do palco (o painel tem translate de -50%).
        center = {
          x: cx - (st.left + st.width / 2),
          y: cy - (st.top + st.height / 2),
        };
        panelBox = { w: panel.offsetWidth, h: panel.offsetHeight };
        orbitRadius = panelBox.w * (vw < 700 ? 0.38 : 0.46);
        if (orbit) {
          orbit.style.left = panel.offsetLeft + 'px';
          orbit.style.top = panel.offsetTop + 'px';
          orbit.style.width = orbitRadius * 2 + 'px';
          orbit.style.height = panelBox.h * 0.62 + 'px';
        }
        chips.forEach((c) => { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; });
      },
      write(y) {
        if (!cinematic) return;
        if (count) {
          const cVal = Math.round(lerp(1, 60, easeOut(range(y, top - vh * 0.75, top))));
          if (cVal !== lastCount) { lastCount = cVal; count.textContent = String(cVal); }
        }
        const p = Math.round(clamp((y - top) / height) * 2000) / 2000;
        if (p === lastP) return;
        lastP = p;
        const W = vw;
        const H = vh;
        // As seis fontes em primeiro plano formam a órbita. As demais recuam até a consolidação.
        const orbitPhase = easeInOut(range(p, 0.08, 0.43));
        const handoff = easeInOut(range(p, 0.53, 0.82));
        if (orbit) {
          orbit.style.opacity = (orbitPhase * (1 - handoff)).toFixed(3);
          orbit.style.transform = `scale(${(1 - handoff * 0.7).toFixed(3)})`;
        }
        for (const c of chips) {
          const dx = c.sx * W * 0.92 + c.drift * W * p * c.depth;
          const dy = c.sy * H * 0.9 - p * H * 0.16 * (c.depth - 0.5);
          const angle = c.i * Math.PI / 3 + p * 2.4;
          const ox = center.x + Math.cos(angle) * orbitRadius;
          const oy = center.y + Math.sin(angle) * panelBox.h * 0.31;
          const e = easeInOut(range(p, 0.51 + c.delay, 0.76 + c.delay));
          const x = lerp(lerp(dx, ox, orbitPhase), center.x + c.tx * panelBox.w, e) - c.w / 2;
          const yy = lerp(lerp(dy, oy, orbitPhase), center.y + c.ty * panelBox.h, e) - c.h / 2;
          const s = lerp(lerp(c.depth, vw < 700 ? 0.7 : 0.9, orbitPhase), 0.35, e);
          const r = c.rot * (1 - orbitPhase);
          const o = (1 - e) * (c.i < 6 ? 1 : (1 - orbitPhase) * 0.65);
          const tf = `translate3d(${x.toFixed(1)}px, ${yy.toFixed(1)}px, 0) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(3)})`;
          if (tf !== c.last) { c.el.style.transform = tf; c.last = tf; }
          c.el.style.opacity = o.toFixed(3);
        }
        const pe = easeOut(range(p, 0.61, 0.84));
        panel.style.opacity = range(p, 0.61, 0.77).toFixed(3);
        panel.style.transform = `scale(${lerp(0.82, 1, pe).toFixed(4)})`;
        if (core) {
          const glow = range(p, 0.56, 0.78) * (1 - 0.45 * range(p, 0.86, 1));
          core.style.opacity = glow.toFixed(3);
          core.style.transform = `scale(${lerp(0.6, 1.05, range(p, 0.56, 0.9)).toFixed(3)})`;
        }
        bars.forEach((b, i) => {
          const g = easeOut(range(p, 0.78 + i * 0.008, 0.92 + i * 0.008));
          b.style.transform = `scaleY(${Math.max(0.04, g).toFixed(3)})`;
        });
        if (sources) sources.textContent = String(Math.round(lerp(0, 60, range(p, 0.6, 0.84))));
        const step = p < 0.34 ? 0 : p < 0.6 ? 1 : 2;
        if (step !== activeStep) {
          activeStep = step;
          steps.forEach((s, i) => s.classList.toggle('is-active', i === step));
        }
        const bounds = [[0, 0.34], [0.34, 0.6], [0.6, 0.92]];
        tickBars.forEach((bar, i) => { bar.style.transform = `scaleX(${range(p, bounds[i][0], bounds[i][1]).toFixed(3)})`; });
      },
      reset() {
        cinematic = false;
        section.classList.remove('is-cinematic');
        chipsHost.textContent = '';
        chips = [];
        lastP = -1;
        lastCount = -1;
        activeStep = -1;
        panel.style.opacity = '';
        panel.style.transform = '';
        if (core) { core.style.opacity = ''; core.style.transform = ''; }
        bars.forEach((b) => { b.style.transform = ''; });
        if (count) count.textContent = '60';
        if (sources) sources.textContent = '60';
        steps.forEach((s, i) => s.classList.toggle('is-active', i === 0));
        tickBars.forEach((bar) => { bar.style.transform = ''; });
      },
    };
  }

  /* ---------- Manifesto: pergunta em primeiro plano, resposta entrando pela margem ---------- */
  function manifestoScene() {
    const heading = document.querySelector('.manifesto-text');
    const answer = document.querySelector('.manifesto-answer');
    if (!heading || !answer) return null;
    let top = 0;
    let previous = -1;
    return {
      measure() { top = absTop(answer); previous = -1; },
      write(y) {
        const p = Math.round(easeOut(range(y + vh - top, 0, vh * 0.48)) * 1000) / 1000;
        if (p === previous) return;
        previous = p;
        // O texto permanece legível inclusive no início e durante uma rolagem rápida.
        answer.style.transform = p === 1 ? '' : 'translateX(' + ((1 - p) * -22).toFixed(2) + 'px)';
        heading.style.transform = p === 0 ? '' : 'translateY(' + (-12 * p).toFixed(2) + 'px)';
      },
      reset() { heading.style.transform = ''; answer.style.transform = ''; previous = -1; },
    };
  }

  /* ---------- Faixa de serviços ---------- */
  function marqueeScene() {
    const root = document.querySelector('.marquee');
    if (!root) return null;
    const rows = Array.from(root.querySelectorAll('.marquee-row'));
    let top = 0;
    let h = 1;
    let widths = [];
    let lastP = -1;
    return {
      measure() { top = absTop(root); h = root.offsetHeight; widths = rows.map((r) => r.scrollWidth); },
      write(y) {
        const p = Math.round(clamp((y + vh - top) / (vh + h)) * 2000) / 2000;
        if (p === lastP) return;
        lastP = p;
        rows.forEach((row, i) => {
          const travel = Math.max(0, Math.min(widths[i] - vw, vw * 0.6));
          const x = i % 2 === 0 ? -travel * p : -travel * (1 - p);
          row.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
        });
      },
      reset() { rows.forEach((r) => { r.style.transform = ''; }); lastP = -1; },
    };
  }

  /* ---------- Cartões que se empilham ---------- */
  function stackScene() {
    const root = document.querySelector('.stack-cards');
    if (!root) return null;
    const cards = Array.from(root.querySelectorAll('.stack-card'));
    const dims = cards.map((card) => {
      let el = card.querySelector('.stack-dim');
      if (!el) { el = document.createElement('span'); el.className = 'stack-dim'; el.setAttribute('aria-hidden', 'true'); card.append(el); }
      return el;
    });
    const drawings = cards.map((card) => {
      const art = card.querySelector('.stack-art');
      const bars = Array.from(art.querySelectorAll('.art-cols rect'));
      const paths = Array.from(art.querySelectorAll('.art-line, .art-links path'));
      const panes = Array.from(art.querySelectorAll('.win-hero, .win-text, .win-btn, .win-card'));
      const dot = art.querySelector('.art-dot');
      return { art, bars, paths, panes, dot, progress: -1, screenTop: 0 };
    });
    function drawArt(d) {
      const progress = Math.round(range(vh - d.screenTop, vh * 0.04, vh * 0.55) * 300) / 300;
      if (d.progress === progress) return;
      d.progress = progress;
      d.bars.forEach((bar, i) => {
        const amount = easeOut(range(progress, i * 0.04, 0.55 + i * 0.04));
        bar.style.transform = 'scaleY(' + lerp(0.12, 1, amount).toFixed(3) + ')';
      });
      d.paths.forEach((path, i) => {
        const start = d.bars.length ? 0.34 : (i < 3 ? i * 0.06 : 0.48);
        path.style.strokeDashoffset = (1 - easeInOut(range(progress, start, Math.min(1, start + 0.5)))).toFixed(3);
      });
      if (d.dot) d.dot.style.opacity = range(progress, 0.76, 0.86).toFixed(2);
      d.panes.forEach((pane, i) => {
        const amount = easeOut(range(progress, i * 0.075, 0.6 + i * 0.075));
        pane.style.opacity = lerp(0.2, 1, amount).toFixed(3);
        pane.style.transform = 'translateY(' + (10 * (1 - amount)).toFixed(2) + 'px)';
      });
    }
    let rects = [];
    let tops = [];
    let headerH = 68;
    let stacking = false;
    // WCAG 2.2 SC 2.4.11: se o foco de teclado entrar num cartão coberto pelo próximo, desempilha até revelá-lo.
    root.addEventListener('focusin', (event) => {
      if (!stacking || !(event.target instanceof Element)) return;
      const card = event.target.closest('.stack-card');
      const idx = cards.indexOf(card);
      if (idx < 0 || idx >= cards.length - 1) return;
      if (cards[idx + 1].getBoundingClientRect().top < card.getBoundingClientRect().bottom - 8) {
        window.scrollTo({ top: Math.max(0, tops[idx] - headerH - 24) });
      }
    });
    return {
      measure() {
        // Só empilha se cada cartão couber inteiro abaixo do cabeçalho; senão o fim dele ficaria escondido.
        root.classList.remove('is-stacking');
        headerH = parseFloat(getComputedStyle(doc).getPropertyValue('--header-h')) || 68;
        const fits = cards.every((c) => c.offsetHeight <= vh - headerH - 80);
        stacking = fits && vw >= 700;
        root.classList.toggle('is-stacking', stacking);
        if (stacking) {
          // Mede o topo natural de cada cartão com o gap de empilhamento aplicado (sticky em top >= top natural).
          let acc = absTop(root);
          const gap = parseFloat(getComputedStyle(root).rowGap) || 0;
          tops = cards.map((c) => { const t = acc; acc += c.offsetHeight + gap; return t; });
        } else {
          cards.forEach((c, i) => { c.style.transform = ''; dims[i].style.opacity = ''; });
        }
      },
      read() {
        rects = stacking ? cards.map((c) => c.getBoundingClientRect()) : [];
        drawings.forEach((d) => { d.screenTop = d.art.getBoundingClientRect().top; });
      },
      write() {
        drawings.forEach(drawArt);
        if (!stacking) return;
        cards.forEach((card, i) => {
          const next = rects[i + 1];
          if (!next) return;
          const cur = rects[i];
          // Quanto o próximo cartão já cobriu este (0 = nada, 1 = chegou ao topo dele).
          const q = clamp((cur.bottom - next.top) / Math.max(1, cur.height));
          const depth = cards.length - 1 - i;
          card.style.transform = q ? `scale(${(1 - q * 0.05 * depth).toFixed(4)})` : '';
          dims[i].style.opacity = q ? (q * 0.55).toFixed(3) : '';
        });
      },
      reset() {
        root.classList.remove('is-stacking');
        stacking = false;
        cards.forEach((c, i) => { c.style.transform = ''; dims[i].style.opacity = ''; });
        drawings.forEach((d) => {
          d.progress = -1;
          d.paths.forEach((path) => { path.style.strokeDashoffset = ''; });
          [...d.bars, ...d.panes].forEach((el) => { el.style.transform = ''; el.style.opacity = ''; });
          if (d.dot) d.dot.style.opacity = '';
        });
      },
    };
  }

  /* ---------- Demonstração entra em perspectiva ---------- */
  function demoScene() {
    const frameEl = document.querySelector('.demo-frame');
    if (!frameEl) return null;
    let top = 0;
    let lastE = -1;
    return {
      measure() {
        const prev = frameEl.style.transform;
        frameEl.style.transform = '';
        top = absTop(frameEl);
        frameEl.style.transform = prev;
      },
      write(y) {
        const rel = top - y; // topo do quadro em relação ao topo da janela
        const e = Math.round(easeOut(range(vh - rel, vh * 0.02, vh * 0.28)) * 1000) / 1000;
        if (e === lastE) return;
        lastE = e;
        // Em repouso (e = 1) o quadro fica sem transform: o balão do gráfico se posiciona normalmente.
        // Ângulo negativo com a dobradiça no topo: a parte de baixo se afasta (nunca vem para frente),
        // então a perspectiva só reduz o quadro e nada passa da largura da tela.
        const tilt = vw < 700 ? 10 : 18;
        frameEl.style.transform = e >= 1 ? '' : `translate3d(0, ${((1 - e) * 70).toFixed(1)}px, 0) rotateX(${(-(1 - e) * tilt).toFixed(2)}deg) scale(${lerp(0.92, 1, e).toFixed(4)})`;
        frameEl.style.opacity = e >= 1 ? '' : lerp(0.35, 1, e).toFixed(3);
      },
      reset() { frameEl.style.transform = ''; frameEl.style.opacity = ''; lastE = -1; },
    };
  }

  /* ---------- Linha do processo ---------- */
  function timelineScene() {
    const root = document.querySelector('.timeline');
    if (!root) return null;
    const fill = root.querySelector('.timeline-fill');
    const steps = Array.from(root.querySelectorAll('.step'));
    let top = 0;
    let h = 1;
    let lastP = -1;
    return {
      measure() { top = absTop(root); h = root.offsetHeight; },
      write(y) {
        // A linha começa quando o topo do processo passa de 85% da janela e termina aos 35%.
        const p = Math.round(clamp((vh * 0.85 - (top - y)) / (vh * 0.5)) * 1000) / 1000;
        if (p === lastP) return;
        lastP = p;
        if (fill) fill.style.transform = `scaleX(${p})`;
        steps.forEach((s, i) => s.classList.toggle('is-pending', p < (i + 0.35) / steps.length));
      },
      reset() { if (fill) fill.style.transform = ''; steps.forEach((s) => s.classList.remove('is-pending')); lastP = -1; },
    };
  }

  /* ---------- Títulos e ilustrações que entram uma vez ---------- */
  let revealObserver = null;
  function initReveal() {
    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    const targets = document.querySelectorAll('.reveal, .stack-card');
    if (!('IntersectionObserver' in window)) { targets.forEach((t) => t.classList.add('is-in')); return; }
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting && entry.boundingClientRect.top >= 0) return;
        entry.target.classList.add('is-in');
        revealObserver.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });
    targets.forEach((t) => revealObserver.observe(t));
  }
  function revealAll() {
    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    document.querySelectorAll('.reveal, .stack-card').forEach((t) => t.classList.add('is-in'));
  }

  /* ---------- Botões magnéticos (só com mouse) ---------- */
  function initMagnetic() {
    document.querySelectorAll('.magnetic').forEach((btn) => {
      let raf = 0;
      btn.addEventListener('pointermove', (event) => {
        if (!enabled || !fineMq.matches || event.pointerType !== 'mouse') return;
        const r = btn.getBoundingClientRect();
        const dx = clamp((event.clientX - (r.left + r.width / 2)) * 0.22, -10, 10);
        const dy = clamp((event.clientY - (r.top + r.height / 2)) * 0.32, -8, 8);
        window.cancelAnimationFrame(raf);
        raf = window.requestAnimationFrame(() => {
          btn.classList.add('is-magnet');
          btn.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
        });
      });
      btn.addEventListener('pointerleave', () => {
        window.cancelAnimationFrame(raf);
        btn.classList.remove('is-magnet');
        btn.style.translate = '';
      });
    });
  }

  /* ---------- Liga e desliga ---------- */
  [progressScene, heroScene, storyScene, manifestoScene, marqueeScene, stackScene, demoScene, timelineScene].forEach((make) => {
    try {
      const scene = make();
      if (scene) scenes.push(scene);
    } catch (error) {
      if (window.console) console.warn('Cena desativada:', error.message);
    }
  });

  function enable() {
    enabled = true;
    doc.classList.add('motion-ready');
    initReveal();
    // O layout muda com .motion-ready (seção alta, palco fixo): mede depois que o estilo assentar.
    window.requestAnimationFrame(measure);
  }
  function disable() {
    enabled = false;
    doc.classList.remove('motion-ready');
    revealAll();
    scenes.forEach((s) => s.reset && s.reset());
    document.querySelectorAll('.magnetic').forEach((b) => { b.style.translate = ''; b.classList.remove('is-magnet'); });
  }

  window.addEventListener('scroll', request, { passive: true });
  let resizeRaf = 0;
  const onResize = () => {
    window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(() => { if (enabled) measure(); });
  };
  window.addEventListener('resize', onResize);
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(document.body);
  // Fontes trocam a métrica do texto: medir de novo quando carregarem.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(onResize).catch(() => {});
  window.addEventListener('load', onResize);

  reduceMq.addEventListener('change', (mq) => { if (mq.matches) disable(); else enable(); });
  initMagnetic();
  if (reduceMq.matches) revealAll();
  else enable();
})();
