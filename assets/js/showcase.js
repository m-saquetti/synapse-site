// Vitrine de projetos: mini galáxia do Órbita, cenas de entrada das telas e leve inclinação com o mouse.
// Movimento autônomo só por até ~3 s ao aparecer; a galáxia gira apenas com o ponteiro ou o foco sobre o cartão.
'use strict';

(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
    return node;
  };
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

  /* ---------- Mini galáxia do Órbita ---------- */
  function initMiniGalaxy(svg) {
    const stars = svg.querySelector('.pvo-stars');
    const orbits = svg.querySelector('.pvo-orbits');
    const back = svg.querySelector('.pvo-bodies');
    const front = svg.querySelector('.pvo-front');
    if (!stars || !orbits || !back || !front) return null;
    const CX = 220;
    const CY = 140;
    const TILT = 0.36;

    // Estrelas fixas e determinísticas (mesma imagem a cada visita).
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 46; i += 1) {
      stars.append(svgEl('circle', { cx: (rnd() * 440).toFixed(1), cy: (rnd() * 280).toFixed(1), r: (0.4 + rnd() * 0.9).toFixed(2), opacity: (0.15 + rnd() * 0.5).toFixed(2) }));
    }

    const STATUS = ['moon-late', 'moon-soon', 'moon-ok', 'moon-ok', 'moon-ok', 'moon-none'];
    const planets = [
      { rx: 74, size: 7, speed: 0.34, a0: 0.6, moons: 3 },
      { rx: 112, size: 9.5, speed: 0.24, a0: 2.4, moons: 4 },
      { rx: 152, size: 8, speed: 0.18, a0: 4.1, moons: 3 },
      { rx: 192, size: 6.5, speed: 0.13, a0: 5.3, moons: 2 },
    ].map((p, i) => {
      orbits.append(svgEl('ellipse', { cx: CX, cy: CY, rx: p.rx, ry: (p.rx * TILT).toFixed(1) }));
      const body = svgEl('circle', { class: `planet p${i % 4}`, r: p.size });
      // anel inclinado como na Galáxia do Órbita: a cor diz se a área tem projeto perto do prazo
      const anel = i % 2 ? svgEl('ellipse', { class: `pvo-anel${i === 3 ? ' ok' : ''}`, rx: p.size * 2, ry: p.size * 0.55 }) : null;
      const moons = Array.from({ length: p.moons }, (_, k) => ({
        node: svgEl('circle', { class: STATUS[(i * 3 + k * 2) % STATUS.length], r: 2.1 + ((i + k) % 3) * 0.5 }),
        r: p.size + 6 + k * 4.5,
        speed: 1.1 - k * 0.18,
        a0: k * 2.1 + i,
      }));
      return { ...p, body, anel, moons };
    });

    let t = 0;
    function draw() {
      planets.forEach((p) => {
        const a = p.a0 + t * p.speed;
        const x = CX + Math.cos(a) * p.rx;
        const y = CY + Math.sin(a) * p.rx * TILT;
        const depth = Math.sin(a); // > 0: à frente do sol
        const scale = 0.82 + 0.28 * (depth + 1) / 2;
        const layer = depth > 0 ? front : back;
        p.body.setAttribute('cx', x.toFixed(1));
        p.body.setAttribute('cy', y.toFixed(1));
        p.body.setAttribute('r', (p.size * scale).toFixed(2));
        if (p.body.parentNode !== layer) layer.append(p.body);
        if (p.anel) {
          p.anel.setAttribute('cx', x.toFixed(1)); p.anel.setAttribute('cy', y.toFixed(1));
          p.anel.setAttribute('rx', (p.size * 2 * scale).toFixed(2)); p.anel.setAttribute('ry', (p.size * 0.55 * scale).toFixed(2));
          p.anel.setAttribute('transform', `rotate(-16 ${x.toFixed(1)} ${y.toFixed(1)})`);
          if (p.anel.previousSibling !== p.body) p.body.after(p.anel);
        }
        p.moons.forEach((m) => {
          const ma = m.a0 + t * m.speed;
          const mx = x + Math.cos(ma) * m.r * scale;
          const my = y + Math.sin(ma) * m.r * scale * 0.5;
          m.node.setAttribute('cx', mx.toFixed(1));
          m.node.setAttribute('cy', my.toFixed(1));
          // Lua atrás do planeta quando está na metade de trás da própria órbita.
          const inLayer = m.node.parentNode === layer;
          if (Math.sin(ma) < 0) {
            if (!inLayer || !(m.node.compareDocumentPosition(p.body) & Node.DOCUMENT_POSITION_FOLLOWING)) p.body.before(m.node);
          } else if (!inLayer || !(m.node.compareDocumentPosition(p.body) & Node.DOCUMENT_POSITION_PRECEDING)) {
            p.body.after(m.node);
          }
        });
      });
    }
    draw();

    let raf = 0;
    let spinning = false;
    let last = 0;
    const loop = (now) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      t += dt;
      draw();
      if (spinning) raf = window.requestAnimationFrame(loop);
    };
    return {
      entrance() {
        if (reduce.matches) return;
        const from = t - 1.6;
        const to = t;
        const start = performance.now();
        const step = (now) => {
          const k = Math.min(1, (now - start) / 2600);
          t = from + (to - from) * easeOutExpo(k);
          draw();
          if (k < 1 && !spinning) window.requestAnimationFrame(step);
        };
        window.requestAnimationFrame(step);
      },
      spin(on) {
        if (reduce.matches) on = false;
        if (on === spinning) return;
        spinning = on;
        window.cancelAnimationFrame(raf);
        last = 0;
        if (on) raf = window.requestAnimationFrame(loop);
      },
    };
  }

  /* ---------- Inclinação das telas com o mouse ---------- */
  function initTilt(screen) {
    const host = screen.closest('.show-visual') || screen;
    host.addEventListener('pointermove', (event) => {
      if (!finePointer.matches || reduce.matches || event.pointerType !== 'mouse') return;
      const r = screen.getBoundingClientRect();
      const px = (event.clientX - r.left) / r.width - 0.5;
      const py = (event.clientY - r.top) / r.height - 0.5;
      screen.classList.add('is-tilting');
      screen.style.setProperty('--ry', `${(px * 7).toFixed(2)}deg`);
      screen.style.setProperty('--rx', `${(-py * 5).toFixed(2)}deg`);
    });
    host.addEventListener('pointerleave', () => {
      screen.classList.remove('is-tilting');
      screen.style.setProperty('--ry', '0deg');
      screen.style.setProperty('--rx', '0deg');
    });
  }

  /* ---------- Cenas de entrada ---------- */
  function initScenes(cards, galaxy) {
    if (!('IntersectionObserver' in window) || reduce.matches) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        entry.target.classList.add('is-playing');
        if (galaxy && entry.target.contains(galaxy.svg)) galaxy.api.entrance();
      });
    }, { threshold: 0.35 });
    cards.forEach((card) => {
      card.classList.add('is-armed');
      io.observe(card);
    });
  }

  function start() {
    const cards = Array.from(document.querySelectorAll('#lista-projetos .show-card'));
    if (!cards.length) return;

    const svg = document.querySelector('.pvo');
    const api = svg ? initMiniGalaxy(svg) : null;
    const galaxy = api ? { svg, api } : null;
    if (galaxy) {
      const card = svg.closest('.show-card');
      card.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') api.spin(true); });
      card.addEventListener('pointerleave', () => api.spin(false));
      card.addEventListener('focusin', () => api.spin(true));
      card.addEventListener('focusout', (e) => { if (!card.contains(e.relatedTarget)) api.spin(false); });
      document.addEventListener('visibilitychange', () => { if (document.hidden) api.spin(false); });
    }

    document.querySelectorAll('.pv-screen[data-tilt]').forEach(initTilt);
    initScenes(cards, galaxy);

    // "Explorar a galáxia": abre Projetos · Galáxia no Órbita da demonstração e posiciona o palco da central logo abaixo do cabeçalho.
    document.querySelectorAll('[data-open-tab]').forEach((link) => {
      link.addEventListener('click', (event) => {
        const tab = document.getElementById(link.getAttribute('data-open-tab'));
        if (!tab && !window.OrbDemo) return;
        event.preventDefault();
        if (window.OrbDemo) window.OrbDemo.ir('projetos', 'galaxia'); else tab.click();
        const target = document.querySelector('.demo-stage') || document.getElementById('demonstracao');
        if (!target) return;
        const headerH = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 68;
        const place = () => {
          const top = Math.max(0, Math.round(target.getBoundingClientRect().top + window.scrollY - headerH - 12));
          if (Math.abs(window.scrollY - top) > 1) { window.scrollTo(0, top); return false; }
          return true;
        };
        // A galáxia monta canvas e painel nos quadros seguintes e o scroll anchoring do navegador compensa essa
        // mudança, desviando a rolagem (+720 px em 320 px). Reposiciona até ficar estável por 2 quadros (máx. 12)
        // e desiste assim que o visitante rolar por conta própria.
        let frames = 0;
        let stable = 0;
        let cancelled = false;
        const cancel = () => { cancelled = true; };
        const opts = { passive: true, once: true };
        ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) => window.addEventListener(type, cancel, opts));
        const settle = () => {
          if (cancelled) return;
          stable = place() ? stable + 1 : 0;
          frames += 1;
          if (stable < 2 && frames < 12) window.requestAnimationFrame(settle);
          else ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((type) => window.removeEventListener(type, cancel, opts));
        };
        window.requestAnimationFrame(settle);
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
