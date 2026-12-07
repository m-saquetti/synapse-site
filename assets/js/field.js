// Fundo da abertura: "campo neural" em WebGL, gerado em tempo real (sem vídeo nem imagens).
// Ruído com distorção de domínio forma uma nebulosa de brasa; curvas de nível viram filamentos
// e pontos acendem como sinapses. O ponteiro ilumina e entorta o campo (só com mouse).
//
// Custo controlado: resolução reduzida e adaptativa, pausa fora da tela, com a aba oculta,
// pelo botão "Pausar animação" (WCAG 2.2.2) e com movimento reduzido (um quadro estático).
// Sem WebGL, o CSS mantém um gradiente de brasa no lugar.
'use strict';

(() => {
  const hero = document.querySelector('.hero');
  const canvas = hero && hero.querySelector('.hero-canvas');
  if (!hero || !canvas) return;
  const toggle = hero.querySelector('.motion-toggle');
  const label = toggle && toggle.querySelector('.motion-toggle-label');

  const STORAGE_KEY = 'synapse:hero-motion';
  const STATIC_TIME = 14.0; // quadro escolhido para o modo estático
  const reduceMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fineMq = window.matchMedia('(hover: hover) and (pointer: fine)');
  const coarse = !fineMq.matches;

  const state = {
    userPaused: readPref() === 'paused',
    onScreen: true,
    pageVisible: !document.hidden,
    reduced: reduceMq.matches,
  };
  const isRunning = () => !state.userPaused && state.onScreen && state.pageVisible && !state.reduced;

  function readPref() {
    try { return window.localStorage.getItem(STORAGE_KEY); } catch { return null; }
  }
  function writePref(value) {
    try { window.localStorage.setItem(STORAGE_KEY, value); } catch { /* armazenamento bloqueado: vale só nesta visita */ }
  }

  /* ---------- Shaders ---------- */
  const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

  const frag = (octaves, derivatives) => `
${derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#define OCTAVES ${octaves}
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform float uPointerOn;
uniform float uExit;
uniform float uPortrait;
uniform float uLight;   // 0 = tema escuro, 1 = tema claro

// Hash "sem seno" de Dave Hoskins: multiplicadores pequenos, pouca amplificação do erro de arredondamento.
// Um hash mal condicionado dá valores diferentes para o mesmo canto da grade conforme o compilador
// reorganiza as contas, e o ruído ganha emendas retas.
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < OCTAVES; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  // Em retrato o domínio é estreito; ampliar mantém a variedade de formas da versão de paisagem.
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.4 * mix(1.0, 1.75, uPortrait);
  p *= 1.0 - uExit * 0.22;
  float t = uTime;

  vec2 m = (uPointer - 0.5) * vec2(aspect, 1.0) * 2.4 * mix(1.0, 1.75, uPortrait);
  float md = length(p - m);
  p += (p - m) * 0.14 * exp(-md * md * 1.8) * uPointerOn;

  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.035)), fbm(p + vec2(5.2, 1.3) - t * 0.03));
  vec2 r = vec2(fbm(p + 3.4 * q + vec2(1.7, 9.2) + t * 0.045), fbm(p + 3.4 * q + vec2(8.3, 2.8) - t * 0.04));
  float f = fbm(p + 3.0 * r);

  // Composição: brasa à direita e embaixo (paisagem) ou só embaixo (retrato); o texto fica no escuro.
  float land = smoothstep(0.22, 0.95, uv.x) * (0.45 + 0.55 * smoothstep(1.0, 0.15, uv.y));
  // Retrato: brasa embaixo e uma faixa atrás do título (texto grande); some antes do subtítulo e do texto.
  float port = max(smoothstep(0.42, 0.0, uv.y), 0.85 * smoothstep(0.5, 0.6, uv.y) * smoothstep(0.86, 0.75, uv.y));
  float mask = 0.1 + 0.9 * mix(land, port, uPortrait);

  // Paleta neutra com vinho: grafite, vinho profundo, vinho-rosado e champanhe nos pontos de luz.
  vec3 base = vec3(0.047, 0.043, 0.043);
  vec3 ember = vec3(0.27, 0.05, 0.09);
  vec3 orange = vec3(0.72, 0.2, 0.3);
  vec3 gold = vec3(0.95, 0.82, 0.76);

  float neb = smoothstep(0.32, 0.95, f);
  vec3 col = base;
  col = mix(col, ember, neb * 0.95 * mask);
  col = mix(col, orange, pow(neb, 3.0) * 0.8 * mask);
  // Luz de fundo: brasa suave nas zonas permitidas, mesmo onde o ruído está baixo.
  col += ember * mix(land * 0.22, port * 0.5, uPortrait);

  // Filamentos: curvas de nível do campo, correndo devagar.
  float bands = f * 9.0 + length(r) * 2.2 - t * 0.12;
  float d = abs(fract(bands) - 0.5);
#ifdef GL_OES_standard_derivatives
  float w = fwidth(bands) * 1.2 + 0.012;
#else
  float w = 0.05;
#endif
  float fil = (1.0 - smoothstep(0.0, w, d)) * smoothstep(0.3, 0.8, f);
  col += orange * fil * 0.32 * mask;
  col += gold * fil * neb * neb * 0.5 * mask;

  // Sinapses: pontos que acendem e apagam sobre os filamentos.
  vec2 gp = p * 5.0;
  vec2 gi = floor(gp);
  vec2 gf = fract(gp) - 0.5;
  float h = hash(gi);
  // Deslocamento até 0,2 e halo até 0,28: o brilho nunca passa da própria célula (sem corte reto na borda).
  vec2 off = (vec2(hash(gi + 3.1), hash(gi + 7.7)) - 0.5) * 0.4;
  float sd = length(gf - off);
  float blink = pow(max(0.0, sin(t * (0.55 + h) + h * 40.0)), 28.0);
  float spark = (1.0 - smoothstep(0.0, 0.09, sd)) * blink * step(0.55, h) * smoothstep(0.38, 0.7, f);
  col += gold * spark * 1.25 * mask;
  col += orange * (1.0 - smoothstep(0.0, 0.28, sd)) * blink * step(0.55, h) * 0.08 * mask;

  // Luz do ponteiro.
  col += orange * exp(-md * md * 2.6) * 0.16 * uPointerOn * (0.4 + 0.6 * mask);

  // Vinheta e saída ao rolar.
  float vig = smoothstep(1.45, 0.35, length((uv - 0.5) * vec2(aspect * 0.8, 1.0)));
  // Tema claro: a mesma energia vira tinta sobre papel (champanhe nas áreas suaves, vinho nos filamentos).
  float en = dot(max(col - base, 0.0), vec3(0.5, 0.35, 0.15));
  vec3 paper = vec3(0.961, 0.953, 0.941);
  vec3 lc = mix(paper, vec3(0.78, 0.6, 0.57), clamp(en * 0.9, 0.0, 0.32));
  lc = mix(lc, vec3(0.49, 0.11, 0.18), clamp((en - 0.22) * 0.85, 0.0, 0.5));
  lc *= mix(0.94, 1.0, vig);
  lc = mix(lc, paper, uExit * 0.65);
  col *= mix(0.55, 1.0, vig);
  col *= 1.0 - uExit * 0.65;
  col = mix(col, lc, uLight);

  // Pontilhado contra faixas no gradiente.
  col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * (2.0 / 255.0);
  gl_FragColor = vec4(col, 1.0);
}`;

  /* ---------- Contexto ---------- */
  let gl = null;
  let program = null;
  let buffer = null;
  let uniforms = {};
  let ready = false;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`shader: ${log}`);
    }
    return shader;
  }

  function init() {
    gl = canvas.getContext('webgl', {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power',
    });
    if (!gl) return false;
    const derivatives = Boolean(gl.getExtension('OES_standard_derivatives'));
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, frag(coarse ? 4 : 5, derivatives));
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`program: ${gl.getProgramInfoLog(program)}`);
    }
    gl.useProgram(program);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // Um triângulo que cobre a tela inteira.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    uniforms = {};
    ['uRes', 'uTime', 'uPointer', 'uPointerOn', 'uExit', 'uPortrait', 'uLight'].forEach((name) => {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    return true;
  }

  /* ---------- Tamanho e qualidade ---------- */
  // Nebulosa é suave: renderizar abaixo da resolução da tela quase não muda a imagem e poupa a GPU.
  let scale = Math.min(window.devicePixelRatio || 1, 1) * (coarse ? 0.5 : 0.75);
  const MIN_SCALE = 0.3;
  let cssW = 0;
  let cssH = 0;

  function resize() {
    const rect = hero.getBoundingClientRect();
    cssW = Math.max(1, rect.width);
    cssH = Math.max(1, rect.height);
    const w = Math.max(1, Math.round(cssW * scale));
    const h = Math.max(1, Math.round(cssH * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (ready) gl.viewport(0, 0, w, h);
  }

  /* ---------- Entradas: ponteiro e rolagem ---------- */
  const pointer = { x: 0.72, y: 0.45, tx: 0.72, ty: 0.45, on: 0, target: 0 };
  let exit = 0;

  if (fineMq.matches) {
    hero.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return;
      const rect = hero.getBoundingClientRect();
      pointer.tx = (event.clientX - rect.left) / rect.width;
      pointer.ty = 1 - (event.clientY - rect.top) / rect.height;
      pointer.target = 1;
    }, { passive: true });
    hero.addEventListener('pointerleave', () => { pointer.target = 0; }, { passive: true });
  }

  function readExit() {
    const h = hero.offsetHeight || 1;
    exit = Math.min(1, Math.max(0, window.scrollY / h));
  }

  /* ---------- Tema ---------- */
  // Redesenha na hora da troca (mesmo pausado) para a transição em círculo já capturar o novo quadro.
  let light = document.documentElement.getAttribute('data-theme') === 'light' ? 1 : 0;
  window.addEventListener('synapse:theme', (event) => {
    light = event.detail && event.detail.theme === 'light' ? 1 : 0;
    if (ready) draw(clock);
  });

  /* ---------- Quadros ---------- */
  let raf = 0;
  let clock = STATIC_TIME;  // tempo do shader em segundos; congela quando pausado
  let last = 0;
  const samples = [];

  function draw(time) {
    if (!ready) return;
    gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
    gl.uniform1f(uniforms.uTime, time);
    gl.uniform2f(uniforms.uPointer, pointer.x, pointer.y);
    gl.uniform1f(uniforms.uPointerOn, pointer.on);
    gl.uniform1f(uniforms.uExit, exit);
    gl.uniform1f(uniforms.uPortrait, cssH > cssW * 1.05 ? 1 : 0);
    gl.uniform1f(uniforms.uLight, light);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function adapt(dt) {
    samples.push(dt);
    if (samples.length < 45) return;
    const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
    samples.length = 0;
    // Quadro lento de forma consistente: reduz a resolução (até 30% da tela). Em toque o alvo
    // já é um quadro sim, outro não (~33 ms); a comparação é com esse alvo, não com 60 fps.
    const target = coarse ? 33.4 : 16.7;
    if (avg > target * 1.45 && scale > MIN_SCALE) {
      scale = Math.max(MIN_SCALE, scale * 0.8);
      resize();
    }
  }

  function loop(now) {
    raf = window.requestAnimationFrame(loop);
    // Em telas de toque, limita por tempo (~30 fps): preserva 30 fps mesmo em 120 Hz ou Modo Pouca Energia (30 Hz).
    if (coarse && last && now - last < 26) return;
    const dt = last ? Math.min(100, now - last) : 16;
    last = now;
    clock += dt / 1000;
    pointer.x += (pointer.tx - pointer.x) * 0.08;
    pointer.y += (pointer.ty - pointer.y) * 0.08;
    pointer.on += (pointer.target - pointer.on) * 0.06;
    draw(clock);
    adapt(dt);
  }

  function start() {
    if (raf || !ready) return;
    last = 0;
    raf = window.requestAnimationFrame(loop);
  }
  function stop() {
    if (!raf) return;
    window.cancelAnimationFrame(raf);
    raf = 0;
  }

  // Estático (pausado, fora de foco ou movimento reduzido): redesenha só quando algo muda.
  let staticRaf = 0;
  function drawStatic() {
    if (staticRaf || !ready) return;
    staticRaf = window.requestAnimationFrame(() => {
      staticRaf = 0;
      draw(state.reduced ? STATIC_TIME : clock);
    });
  }

  function apply() {
    hero.classList.toggle('is-live', isRunning() && ready);
    if (isRunning()) start();
    else { stop(); drawStatic(); }
  }

  function renderToggle() {
    if (!toggle) return;
    toggle.hidden = state.reduced || !ready;
    toggle.dataset.paused = String(state.userPaused);
    if (label) label.textContent = state.userPaused ? 'Retomar animação' : 'Pausar animação';
  }

  /* ---------- Inicialização ---------- */
  try {
    ready = init();
  } catch (error) {
    ready = false;
    if (window.console) console.warn('Fundo animado desativado:', error.message);
  }
  if (!ready) { renderToggle(); return; }

  hero.classList.add('has-field');
  readExit();
  resize();
  renderToggle();

  if (toggle) {
    toggle.addEventListener('click', () => {
      state.userPaused = !state.userPaused;
      writePref(state.userPaused ? 'paused' : 'running');
      renderToggle();
      apply();
    });
  }
  reduceMq.addEventListener('change', (mq) => { state.reduced = mq.matches; renderToggle(); apply(); });
  document.addEventListener('visibilitychange', () => { state.pageVisible = !document.hidden; apply(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      state.onScreen = entries[entries.length - 1].isIntersecting;
      apply();
    }).observe(hero);
  }
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => { resize(); if (!raf) drawStatic(); }).observe(hero);
  } else {
    window.addEventListener('resize', () => { resize(); if (!raf) drawStatic(); });
  }
  window.addEventListener('scroll', () => {
    readExit();
    if (!raf && state.onScreen) drawStatic();
  }, { passive: true });

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    stop();
    ready = false;
    hero.classList.remove('has-field', 'is-live');
    renderToggle();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try { ready = init(); } catch { ready = false; }
    if (!ready) return;
    hero.classList.add('has-field');
    resize();
    renderToggle();
    apply();
  });

  apply();
})();
