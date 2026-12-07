// Roda antes da primeira pintura: marca o JavaScript ativo e aplica o tema salvo (ou o do sistema),
// evitando que a página pisque no tema errado.
(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var theme = null;
  try { theme = window.localStorage.getItem('synapse-theme'); } catch (e) { theme = null; }
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  root.setAttribute('data-theme', theme);
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f5f3f0' : '#0c0b0b');
})();
