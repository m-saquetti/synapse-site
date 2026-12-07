// Comportamentos gerais do site: menu, cabeçalho, link ativo, filtros de projetos e cópia de contatos.
'use strict';

(() => {
  const doc = document.documentElement;

  /* ---------- Menu móvel ---------- */
  function initNav() {
    const toggle = document.querySelector('.nav-toggle');
    const nav = document.getElementById('menu-principal');
    if (!toggle || !nav) return;

    const setOpen = (open) => {
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
      const label = toggle.querySelector('.visually-hidden');
      if (label) label.textContent = open ? 'Fechar menu' : 'Abrir menu';
    };

    toggle.addEventListener('click', () => setOpen(toggle.getAttribute('aria-expanded') !== 'true'));
    nav.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('a')) setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (!nav.classList.contains('is-open')) return;
      if (event.target instanceof Node && !nav.contains(event.target) && !toggle.contains(event.target)) setOpen(false);
    });
    // Ao voltar para a largura de desktop, o menu não pode ficar preso aberto.
    window.matchMedia('(min-width: 901px)').addEventListener('change', (mq) => { if (mq.matches) setOpen(false); });
  }

  /* ---------- Tema claro e escuro ----------
     A escolha fica salva; sem escolha, o site acompanha o sistema. A troca revela o novo tema num
     círculo que nasce do botão (View Transitions); sem suporte ou com movimento reduzido, troca direto. */
  function initTheme() {
    const btn = document.querySelector('.theme-toggle');
    const meta = document.querySelector('meta[name="theme-color"]');
    const system = window.matchMedia('(prefers-color-scheme: light)');
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const read = () => { try { return window.localStorage.getItem('synapse-theme'); } catch { return null; } };
    const current = () => (doc.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

    const apply = (theme) => {
      doc.setAttribute('data-theme', theme);
      if (meta) meta.setAttribute('content', theme === 'light' ? '#f5f3f0' : '#0c0b0b');
      if (btn) {
        const next = theme === 'light' ? 'escuro' : 'claro';
        btn.setAttribute('aria-label', `Ativar tema ${next}`);
        btn.setAttribute('title', `Tema ${next}`);
        btn.dataset.theme = theme;
      }
      window.dispatchEvent(new CustomEvent('synapse:theme', { detail: { theme } }));
    };

    apply(current());
    system.addEventListener('change', (mq) => {
      const saved = read();
      if (saved !== 'light' && saved !== 'dark') apply(mq.matches ? 'light' : 'dark');
    });
    if (!btn) return;

    btn.addEventListener('click', () => {
      const next = current() === 'light' ? 'dark' : 'light';
      try { window.localStorage.setItem('synapse-theme', next); } catch { /* modo privado: vale só nesta visita */ }
      if (reduce.matches || typeof document.startViewTransition !== 'function') {
        apply(next);
        return;
      }
      const r = btn.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      doc.classList.add('theme-switching');
      const transition = document.startViewTransition(() => apply(next));
      transition.ready.then(() => {
        doc.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 680, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', pseudoElement: '::view-transition-new(root)' },
        );
      }).catch(() => {});
      transition.finished.finally(() => doc.classList.remove('theme-switching'));
    });
  }

  /* ---------- Cabeçalho com sombra após rolar ---------- */
  function initHeader() {
    const header = document.querySelector('.site-header');
    if (!header) return;
    let ticking = false;
    const update = () => {
      header.classList.toggle('is-scrolled', window.scrollY > 8);
      ticking = false;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  /* ---------- Link ativo no menu conforme a seção visível ---------- */
  function initActiveLinks() {
    const links = Array.from(document.querySelectorAll('.site-nav ul a[href^="#"]'));
    if (!links.length || !('IntersectionObserver' in window)) return;
    const byId = new Map(links.map((a) => [a.getAttribute('href').slice(1), a]));
    const sections = Array.from(byId.keys()).map((id) => document.getElementById(id)).filter(Boolean);
    const active = new Set();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) active.add(entry.target.id);
        else active.delete(entry.target.id);
      });
      const current = sections.filter((s) => active.has(s.id)).pop();
      const activeLink = current ? byId.get(current.id) : null;
      links.forEach((a) => {
        const match = a === activeLink;
        a.classList.toggle('is-active', match);
        if (match) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => observer.observe(s));
  }

  // Sem revelação ao rolar e sem brilho que segue o ponteiro (skill remove-animations): o conteúdo
  // aparece pronto para quem rola rápido, e cartões não clicáveis não reagem ao mouse.

  /* ---------- Filtro de projetos ---------- */
  function initProjectFilter() {
    const chips = Array.from(document.querySelectorAll('.filter-chips .chip'));
    const cards = Array.from(document.querySelectorAll('#lista-projetos .project-card'));
    const empty = document.getElementById('projetos-vazio');
    if (!chips.length || !cards.length) return;
    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const filter = chip.dataset.filter || 'all';
        chips.forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
        let visible = 0;
        cards.forEach((card) => {
          const show = filter === 'all' || card.dataset.status === filter;
          card.hidden = !show;
          if (show) visible += 1;
        });
        if (empty) empty.hidden = visible > 0;
      });
    });
  }

  /* ---------- Copiar telefone e e-mail ---------- */
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    // Alternativa para http:// ou navegadores sem a API de área de transferência.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('copy-failed');
  }

  function initCopy() {
    const status = document.getElementById('copy-status');
    document.querySelectorAll('.copy-btn[data-copy]').forEach((btn) => {
      const original = btn.textContent;
      let timer = 0;
      btn.addEventListener('click', async () => {
        const value = btn.dataset.copy || '';
        try {
          await copyText(value);
          btn.textContent = 'Copiado';
          btn.classList.add('is-done');
          if (status) status.textContent = `${value} copiado para a área de transferência.`;
        } catch {
          btn.textContent = 'Selecione e copie';
          if (status) status.textContent = 'Não foi possível copiar automaticamente. Selecione o texto e copie manualmente.';
        }
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove('is-done');
        }, 2200);
      });
    });
  }

  function initYear() {
    const el = document.getElementById('ano');
    if (el) el.textContent = String(new Date().getFullYear());
  }

  const start = () => {
    initTheme();
    initNav();
    initHeader();
    initActiveLinks();
    initProjectFilter();
    initCopy();
    initYear();
    doc.classList.add('is-ready');
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
