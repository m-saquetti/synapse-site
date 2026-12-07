/* Órbita · Central Executiva — demonstração interativa com dados fictícios e determinísticos.
   Reproduz o padrão do Órbita: trilho com os hubs (Daily Operations, Análises, Projetos), topo com migalhas e filtros,
   subabas com a tinta, faixa de indicadores, pontos de fala, gráficos neutros (cor só onde o dado pede), tabelas em
   monoespaçada e a gaveta de detalhes em camadas, que leva de qualquer número até os registros e à origem de cada um.
   Gráficos em SVG desenhado aqui (sem bibliotecas); a galáxia 3D está em galaxy.js (window.OrbGalaxia).
   Movimento: só quando a tela ou os dados mudam; com movimento reduzido, tudo troca direto. */
'use strict';

(() => {
  const raiz = document.getElementById('demo');
  if (!raiz) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const ponteiroFino = window.matchMedia('(hover: hover) and (pointer: fine)');
  const mov = () => !reduce.matches;

  /* ---------- Utilidades ---------- */
  const $ = (s, r = raiz) => r.querySelector(s);
  const $$ = (s, r = raiz) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (v, d = 0) => (Number.isFinite(v) ? v : 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const soma = (l, f = (x) => x) => l.reduce((a, x) => a + f(x), 0);
  const media = (l, f = (x) => x) => (l.length ? soma(l, f) / l.length : 0);
  const contarPor = (l, f) => { const m = new Map(); l.forEach((x) => { const k = f(x); m.set(k, (m.get(k) || 0) + 1); }); return m; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const addDias = (d, n) => { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; };
  const p2 = (n) => String(n).padStart(2, '0');
  const dataBR = (d) => (d ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}` : '—');
  const dataCurta = (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}`;
  const DIAS_SEM = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const DIAS_SEM_LONGO = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const semanaISO = (d) => {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dia = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dia);
    const ano = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - ano) / 864e5 + 1) / 7);
  };
  // A CSP do site (style-src 'self') bloqueia atributos style vindos de HTML: os modelos usam data-st e o estilo
  // entra pelo CSSOM, que a política permite.
  const aplicarEstilos = (r) => { r.querySelectorAll('[data-st]').forEach((el) => { el.style.cssText += `;${el.dataset.st}`; el.removeAttribute('data-st'); }); };
  const por = (el, html) => { el.innerHTML = html; aplicarEstilos(el); };
  // texto da dica para leitores de tela: título, depois "nome valor" separados por ponto e vírgula
  const textoPuro = (html) => { const d = document.createElement('div'); d.innerHTML = html.replace(/<\/b>/g, '</b>: ').replace(/<em>/g, ' <em>').replace(/<\/div>/g, '</div>; '); return d.textContent.replace(/\s+/g, ' ').replace(/;\s*$/, '').trim(); };
  function prng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const sortear = (rnd, pesos) => { const tot = soma(pesos); let r = rnd() * tot; for (let i = 0; i < pesos.length; i++) { r -= pesos[i]; if (r < 0) return i; } return pesos.length - 1; };
  const plural = (n, um, varios) => `${nf(n)} ${n === 1 ? um : varios}`;

  const HOJE = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();

  /* ---------- Dados fictícios ---------- */
  const AREAS = [
    { id: 'PRD', nome: 'Produção', vol: 14, atraso: 0.105, refs: ['Linha 1', 'Linha 2', 'Linha 3', 'Linha 4', 'Célula de solda'] },
    { id: 'MNT', nome: 'Manutenção', vol: 7, atraso: 0.09, refs: ['Prensa 4', 'Compressor 2', 'Injetora 7', 'Ponte rolante', 'Torno CNC 3'] },
    { id: 'QLD', nome: 'Qualidade', vol: 5, atraso: 0.055, refs: ['Laboratório', 'Inspeção final', 'Recebimento', 'Metrologia'] },
    { id: 'LOG', nome: 'Logística', vol: 9, atraso: 0.125, refs: ['Rota 1', 'Rota 2', 'Rota 3', 'Rota 5', 'Doca 2'] },
    { id: 'ENG', nome: 'Engenharia', vol: 4, atraso: 0.045, refs: ['Ferramental', 'Dispositivos', 'Processos', 'Desenhos'] },
    { id: 'SUP', nome: 'Suprimentos', vol: 6, atraso: 0.085, refs: ['Fornecedor A', 'Fornecedor B', 'Fornecedor C', 'Importação'] },
  ];
  // peso de cada motivo por área (mesma ordem de AREAS)
  const MOTIVOS = [
    { nome: 'Falta de material', peso: [4, 3, 1, 2, 1, 5] },
    { nome: 'Transporte', peso: [1, 0.3, 0.3, 6, 0.2, 3] },
    { nome: 'Setup de máquina', peso: [4, 1, 0.2, 0.1, 1, 0.05] },
    { nome: 'Retrabalho de qualidade', peso: [3, 1, 4, 0.5, 2, 1] },
    { nome: 'Aguardando aprovação', peso: [1, 2, 2, 1, 4, 2] },
    { nome: 'Quebra de equipamento', peso: [2, 4, 0.5, 1, 0.3, 0.05] },
  ];
  const ETAPAS = ['Em execução', 'Aguardando material', 'Aguardando aprovação', 'Em inspeção', 'Programada'];
  const TEMAS = [
    { id: 'ordens', nome: 'Ordens de serviço', unid: ['ordem', 'ordens'], fonte: 'ERP · ordens de serviço' },
    { id: 'nc', nome: 'Não conformidades', unid: ['registro', 'registros'], fonte: 'Sistema da qualidade · RNC' },
    { id: 'acoes', nome: 'Ações corretivas', unid: ['ação', 'ações'], fonte: 'Planilha de ações corretivas' },
  ];
  const PROJETOS = [
    ['Redução de setup na prensa 4', 'Balanceamento da linha de montagem 2', 'SMED nas injetoras', 'Apontamento digital de produção', 'Redução de refugo na pintura', 'OEE por turno no painel', 'Troca rápida de ferramental', 'Padronização do trabalho na solda', 'Fluxo contínuo na célula 3', 'Gestão visual do chão de fábrica', 'Sequenciamento por gargalo', 'Kaizen de movimentação interna'],
    ['Plano de preventiva por criticidade', 'Sensores de vibração nos compressores', 'Estoque mínimo de sobressalentes', 'Ordem de serviço pelo celular', 'Análise de falhas recorrentes', 'Lubrificação centralizada', 'Termografia nos painéis elétricos', 'Indicadores de MTBF e MTTR', 'Reforma da ponte rolante'],
    ['Rastreio de lotes por QR code', 'CEP nas medições críticas', 'Redução de reclamações de clientes', 'Auditoria de processo digital', 'Calibração com alerta de vencimento', 'Inspeção de recebimento por amostragem', 'Plano de controle revisado'],
    ['Kanban eletrônico do almoxarifado', 'Roteirização das entregas', 'Endereçamento do armazém', 'Inventário rotativo', 'Agendamento de docas', 'Controle de frete por rota', 'Embalagem retornável', 'Indicador OTIF por cliente', 'Picking por onda'],
    ['Revisão das fichas técnicas', 'Novo dispositivo de montagem', 'Gestão de alterações de engenharia', 'Biblioteca de desenhos padronizada', 'Validação do novo fornecedor de molde', 'Estudo de tempos e métodos'],
    ['Homologação de fornecedores críticos', 'Contrato de consignação', 'Painel de cobertura de estoque', 'Cotação eletrônica', 'Redução de compras emergenciais', 'Avaliação mensal de fornecedores', 'Previsão de demanda por família'],
  ];
  const ENCERRADOS_12M = [22, 15, 12, 14, 9, 10];
  const METAS_MODELO = [
    ['Reduzir o tempo de setup', 'min', 42, 25], ['Aumentar o OEE da linha', '%', 71, 82], ['Reduzir o refugo', '%', 3.8, 2], ['Reduzir o lead time', 'dias', 9, 6],
    ['Zerar ocorrências repetidas', 'ocorr.', 7, 0], ['Aumentar a cobertura do plano', '%', 64, 95], ['Reduzir o custo por unidade', 'R$', 18.4, 15.9], ['Aumentar o OTIF', '%', 88, 96],
    ['Reduzir paradas não planejadas', 'h/mês', 31, 18], ['Digitalizar registros em papel', '%', 20, 100],
  ];

  function gerarDados() {
    const rnd = prng(20261207);
    let seq = 48211;
    // ordens concluídas nos últimos 182 dias, em ordem de data (os números crescem com a data)
    const ordens = [];
    for (let d = 181; d >= 0; d--) {
      const data = addDias(HOJE, -d), dow = data.getDay();
      const fDow = [0.18, 0.96, 1, 1.02, 1, 1.04, 0.46][dow];
      AREAS.forEach((a, ai) => {
        const onda = 1 + 0.2 * Math.sin((d + ai * 11) / 19) + 0.07 * Math.sin(d / 5.3);
        const n = Math.max(0, Math.round(a.vol * fDow * onda * (0.82 + rnd() * 0.36)));
        const pAtraso = a.atraso * (1 + 0.38 * Math.sin(d / 21 + ai)) * [1, 1.12, 1, 0.95, 1.02, 1.28, 1.1][dow] * (d < 30 && ai === 0 ? 1.22 : 1) * (d < 30 && ai === 4 ? 0.72 : 1);
        for (let k = 0; k < n; k++) {
          const atrasada = rnd() < pAtraso, lead = 3 + Math.floor(rnd() * 10);
          const o = { id: `OS-${seq++}`, tipo: 'ordem', data, d, dow, area: ai, ref: a.refs[Math.floor(rnd() * a.refs.length)], atrasada, atraso: 0, motivo: -1, turno: 1 + Math.floor(rnd() * 3) };
          if (atrasada) { o.atraso = 1 + Math.floor(Math.pow(rnd(), 2.2) * 9); o.motivo = sortear(rnd, MOTIVOS.map((m) => m.peso[ai])); }
          o.prazo = addDias(data, -o.atraso); o.abertura = addDias(o.prazo, -lead);
          ordens.push(o);
        }
      });
    }
    // carteira em aberto de cada tema
    const backlog = (tema, fator, idBase, prefixo, agingBase) => {
      const itens = [];
      let s = idBase;
      AREAS.forEach((a, ai) => {
        const n = Math.round(a.vol * fator * (0.8 + rnd() * 0.5));
        for (let k = 0; k < n; k++) {
          const aging = Math.round(-Math.log(1 - rnd() * 0.995) * (agingBase + a.atraso * 40));
          const prazo = 6 + Math.floor(rnd() * 12), critico = aging > prazo;
          itens.push({ id: `${prefixo}-${s++}`, tipo: 'item', tema, area: ai, ref: a.refs[Math.floor(rnd() * a.refs.length)], aging, prazo, critico,
            abertura: addDias(HOJE, -aging), etapa: ETAPAS[sortear(rnd, [5, 3, 2, 1.5, 2])], motivo: critico ? sortear(rnd, MOTIVOS.map((m) => m.peso[ai])) : -1 });
        }
      });
      return itens;
    };
    const abertas = backlog('ordens', 5.2, seq + 400, 'OS', 6);
    const temas = {
      ordens: { itens: abertas },
      nc: { itens: backlog('nc', 2.1, 3318, 'RNC', 10) },
      acoes: { itens: backlog('acoes', 1.6, 912, 'AC', 15) },
    };
    // entradas e saídas por semana (26 semanas até hoje), por área
    const semanas = Array.from({ length: 26 }, (_, k) => { const fim = addDias(HOJE, -(25 - k) * 7), ini = addDias(fim, -6); return { ini, fim, rotulo: `S${p2(semanaISO(fim))}` }; });
    const saidasOrdens = AREAS.map(() => new Array(26).fill(0));
    ordens.forEach((o) => { const w = 25 - Math.floor(o.d / 7); if (w >= 0) saidasOrdens[o.area][w]++; });
    const fluxo = (base, saidasFixas) => AREAS.map((a, ai) => {
      const sai = saidasFixas ? saidasFixas[ai] : semanas.map((_, w) => Math.max(0, Math.round(base[ai] * (0.75 + rnd() * 0.5) * (1 + 0.1 * Math.sin(w / 4 + ai)))));
      const ent = sai.map((v, w) => Math.max(0, Math.round(v * (0.93 + rnd() * 0.16 + (w > 21 ? 0.04 : 0)))));
      return { ent, sai };
    });
    temas.ordens.fluxo = fluxo(null, saidasOrdens);
    temas.nc.fluxo = fluxo([9, 2, 6, 3, 2, 4]);
    temas.acoes.fluxo = fluxo([5, 3, 4, 2, 3, 2]);

    // projetos em andamento e encerrados em 12 meses
    // os projetos têm semente própria: mexer na geração das ordens não muda a galáxia nem o portfólio
    const rndP = prng(4051);
    const projetos = [], encerrados = [];
    const usados = new Set();
    PROJETOS.forEach((lista, ai) => {
      lista.forEach((titulo) => {
        let numero; do { numero = String(204000 + Math.floor(rndP() * 9000)); } while (usados.has(numero)); usados.add(numero);
        const estagio = ['Planejamento', 'Implementação', 'Validação', 'Encerramento'][sortear(rndP, [30, 38, 20, 12])];
        const situacao = ['Atrasado', 'Vence em 30 dias', 'No prazo', 'Sem prazo'][sortear(rndP, [24, 14, 50, 10])];
        const dias = situacao === 'Atrasado' ? -(3 + Math.floor(rndP() * 60)) : situacao === 'Vence em 30 dias' ? 1 + Math.floor(rndP() * 30) : situacao === 'No prazo' ? 31 + Math.floor(rndP() * 270) : null;
        const ating = { Planejamento: [0, 25], Implementação: [20, 70], Validação: [60, 95], Encerramento: [85, 100] }[estagio];
        const nMetas = 1 + sortear(rndP, [3, 4, 3, 2, 1]);
        const metas = Array.from({ length: nMetas }, () => {
          const m = METAS_MODELO[Math.floor(rndP() * METAS_MODELO.length)], prog = clamp(ating[0] + rndP() * (ating[1] - ating[0]) + (rndP() - 0.5) * 20, 0, 100);
          const atual = m[2] + (m[3] - m[2]) * prog / 100;
          return { nome: m[0], unid: m[1], inicial: m[2], alvo: m[3], atual: Math.round(atual * 10) / 10, prog: Math.round(prog) };
        });
        const inicio = addDias(HOJE, -(20 + Math.floor(rndP() * 220)));
        projetos.push({ numero, titulo, area: AREAS[ai].nome, ai, tipo: ['Kaizen', 'Melhoria contínua', 'Projeto de capital', 'Kaizen de célula', 'Redução de custo'][sortear(rndP, [4, 3, 1, 2, 2])],
          estagio, situacao, dias_para_fim: dias, fim_previsto: dias == null ? null : addDias(HOJE, dias), inicio, metas: nMetas, metasLista: metas,
          atingimento: Math.round(media(metas, (m) => m.prog)), lider: `Coord. de ${AREAS[ai].nome}` });
      });
      for (let k = 0; k < ENCERRADOS_12M[ai]; k++) encerrados.push({ ai, area: AREAS[ai].nome, encerrado: addDias(HOJE, -Math.floor(rndP() * 360)) });
    });

    // catálogo de fontes: 60 exportações, 2 chegaram com 1 dia de atraso
    const FONTES_BASE = [
      ['ERP · ordens de serviço', 'Exportação agendada'], ['ERP · estoque por endereço', 'Exportação agendada'], ['ERP · pedidos de compra', 'Exportação agendada'],
      ['Transportadora · rastreio de entregas', 'Portal (robô)'], ['Sistema da qualidade · RNC', 'API'], ['Planilha de ações corretivas', 'Planilha compartilhada'],
      ['Planilha de paradas de linha', 'Planilha compartilhada'], ['Laboratório · laudos', 'Exportação agendada'], ['Projetos · portfólio com metas', 'Planilha compartilhada'],
      ['Manutenção · ordens preventivas', 'API'], ['Recursos humanos · treinamentos', 'Portal (robô)'], ['Fornecedores · avaliação mensal', 'Planilha compartilhada'],
    ];
    const fontes = [];
    for (let i = 0; i < 60; i++) {
      const b = FONTES_BASE[i % FONTES_BASE.length], parte = Math.floor(i / FONTES_BASE.length);
      const nome = parte ? `${b[0]} · ${['', 'Linha 1', 'Linha 2', 'Linha 3', 'Linha 4'][parte]}` : b[0];
      fontes.push({ nome, tipo: b[1], linhas: 300 + Math.floor(rnd() * 24000), atraso: i === 3 || i === 30 ? 1 : 0, hora: `06:${p2(2 + Math.floor(rnd() * 40))}` });
    }
    return { ordens, temas, semanas, projetos, encerrados, fontes };
  }
  const DADOS = gerarDados();

  /* ---------- Estado ---------- */
  const HUBS = [
    ['daily', 'Daily Operations', [['visao', 'Todos os indicadores']]],
    ['analises', 'Análises', [['explorar', 'Explorar e comparar'], ['desempenho', 'Desempenho']]],
    ['projetos', 'Projetos', [['galaxia', 'Galáxia'], ['portfolio', 'Portfólio']]],
  ];
  const st = {
    hub: 'daily', sub: 'visao', area: -1, periodo: 30, tema: 'ordens', ordenar: 'indice',
    reg: { filtro: 'atrasadas', busca: '', col: 'data', dir: -1, lim: 25 }, pjLim: {},
  };
  const nomeEscopo = () => (st.area < 0 ? 'Diretoria de Operações' : AREAS[st.area].nome);
  const rotuloEscopo = () => (st.area < 0 ? 'Todas as áreas' : AREAS[st.area].nome);
  const naArea = (x) => st.area < 0 || x.area === st.area;
  const unidTema = (t, n) => (n === 1 ? t.unid[0] : t.unid[1]);

  /* ---------- Ícones ---------- */
  const ICONE = {
    daily: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5" stroke="currentColor" stroke-width="1.2"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
    analises: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 13.5V9M6.5 13.5V5M10 13.5V7.5M13.5 13.5V3M2 13.5h12" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
    projetos: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="2" fill="currentColor"/><ellipse cx="8" cy="8" rx="6.6" ry="2.7" stroke="currentColor" stroke-width="1.1" transform="rotate(-24 8 8)"/></svg>',
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.6 8z" fill="currentColor"/></svg>',
    sair: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 2.5H2.5V6M10 2.5h3.5V6M6 13.5H2.5V10M10 13.5h3.5V10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
    baixar: '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2.5v8M4.5 7.5 8 11l3.5-3.5M3 13.5h10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  /* ---------- Portal: gaveta, véu, dica e anúncios (fora do quadro, que recebe transform ao rolar) ---------- */
  const portal = document.createElement('div');
  portal.className = 'orb-portal';
  portal.innerHTML = `<div class="o-veu" hidden></div>
    <aside class="o-gaveta" role="dialog" aria-modal="true" aria-labelledby="o-gaveta-titulo" aria-hidden="true">
      <div class="o-gaveta-topo"><nav class="o-trilha" aria-label="Caminho"></nav><button type="button" class="o-icone" data-gaveta="fechar" aria-label="Fechar detalhes" title="Fechar (Esc)">✕</button></div>
      <div class="o-gaveta-corpo" tabindex="-1"></div>
    </aside>
    <div class="o-dica" role="presentation"></div>
    <div class="o-aviso" role="status" hidden></div>
    <p class="visually-hidden" aria-live="polite" data-anuncio></p>`;
  document.body.append(portal);
  const veu = portal.querySelector('.o-veu'), gaveta = portal.querySelector('.o-gaveta'), trilha = portal.querySelector('.o-trilha');
  const corpoGaveta = portal.querySelector('.o-gaveta-corpo'), dicaEl = portal.querySelector('.o-dica'), avisoEl = portal.querySelector('.o-aviso'), anuncioEl = portal.querySelector('[data-anuncio]');
  const anunciar = (t) => { anuncioEl.textContent = ''; window.setTimeout(() => { anuncioEl.textContent = t; }, 30); };
  let avisoT = 0;
  const aviso = (t) => { avisoEl.textContent = t; avisoEl.hidden = false; window.clearTimeout(avisoT); avisoT = window.setTimeout(() => { avisoEl.hidden = true; }, 2400); };
  const dica = {
    mostrar(html, x, y) {
      por(dicaEl, html); dicaEl.classList.add('on');
      const w = dicaEl.offsetWidth, h = dicaEl.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
      const left = x + 16 + w > vw - 8 ? x - w - 14 : x + 16, top = y + 14 + h > vh - 8 ? y - h - 12 : y + 14;
      dicaEl.style.transform = `translate(${Math.round(Math.max(8, left))}px, ${Math.round(Math.max(8, top))}px)`;
    },
    esconder() { dicaEl.classList.remove('on'); },
  };

  /* ---------- Ações delegadas (data-acao) ---------- */
  const acoes = new Map();
  let nAcao = 0;
  const acao = (fn) => { const id = `a${nAcao++}`; acoes.set(id, fn); return `data-acao="${id}"`; };

  /* ---------- Gráficos em SVG ---------- */
  const graficos = new Map();
  const roGraf = 'ResizeObserver' in window ? new ResizeObserver((ents) => {
    ents.forEach((e) => { const g = graficos.get(e.target); if (g && (Math.abs(e.contentRect.width - g.w) > 0.5 || Math.abs(e.contentRect.height - g.h) > 0.5)) desenhar(e.target); });
  }) : null;
  const ioGraf = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
    ents.forEach((e) => {
      if (!e.isIntersecting) return;
      ioGraf.unobserve(e.target);
      if (!mov()) return;
      e.target.classList.add('nasce');
      window.setTimeout(() => e.target.classList.remove('nasce'), 1700);
    });
  }, { threshold: 0.25 }) : null;

  function escalaNice(max, n = 4, inteiro = true) {
    if (!(max > 0)) return { max: n, passo: 1 };
    const bruto = max / n, mag = 10 ** Math.floor(Math.log10(bruto)), r = bruto / mag;
    let passo = (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
    if (inteiro) passo = Math.max(1, Math.round(passo));
    return { max: Math.ceil(max / passo - 1e-9) * passo, passo };
  }
  // curva monotônica (não passa do ponto: sem "barriga" acima dos dados)
  function suave(pts) {
    const n = pts.length;
    if (n < 2) return '';
    const f = (v) => v.toFixed(1);
    if (n === 2) return `M${f(pts[0][0])} ${f(pts[0][1])}L${f(pts[1][0])} ${f(pts[1][1])}`;
    const dx = [], m = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); }
    const t = [m[0]];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (dx[i - 1] + dx[i]) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
    t[n - 1] = m[n - 2];
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 0; i < n - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3;
      d += `C${f(x0 + h)} ${f(y0 + t[i] * h)} ${f(x1 - h)} ${f(y1 - t[i + 1] * h)} ${f(x1)} ${f(y1)}`;
    }
    return d;
  }
  const passoRotulos = (n, larg, w) => Math.max(1, Math.ceil(n * larg / Math.max(1, w)));
  const mostraRotulo = (i, n, passo) => (n - 1 - i) % passo === 0;

  // colunas empilhadas + linha de percentual no eixo da direita (o "trio" do Órbita)
  function gTrio(c, W, H) {
    const n = c.cats.length, L = 34, R = c.linha ? 42 : 10, T = 12, B = 24, iw = W - L - R, ih = H - T - B;
    const tot = c.cats.map((_, i) => soma(c.barras, (b) => b.dados[i]));
    const { max, passo } = escalaNice(Math.max(1, ...tot));
    const y = (v) => T + ih - v / max * ih, banda = iw / n, bw = Math.max(2, Math.min(24, banda * 0.62));
    let s = '';
    for (let v = 0; v <= max + 1e-9; v += passo) { const yy = Math.round(y(v)) + 0.5; s += `<line class="${v ? 'g-grade' : 'g-eixo'}" x1="${L}" x2="${L + iw}" y1="${yy}" y2="${yy}"/><text class="g-txt" x="${L - 7}" y="${yy + 3.5}" text-anchor="end">${nf(v)}</text>`; }
    s += `<rect class="g-sombra" data-sombra x="0" y="${T}" width="0" height="${ih}"/>`;
    c.cats.forEach((_, i) => {
      let base = 0, col = '';
      const x = L + banda * i + (banda - bw) / 2;
      c.barras.forEach((b, k) => {
        const v = b.dados[i];
        if (!v) return;
        const y0 = y(base), y1 = y(base + v), topo = !c.barras.slice(k + 1).some((q) => q.dados[i]);
        col += `<rect class="${b.cls}" x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, y0 - y1).toFixed(1)}" rx="${topo ? 1.5 : 0}"/>`;
        base += v;
      });
      s += `<g class="g-cresce-v" data-st="--i:${Math.min(i, 30)}">${col}</g>`;
    });
    if (c.linha) {
      const vals = c.linha.dados.filter((v) => v != null), pmin = clamp(Math.floor((Math.min(...vals) - 4) / 10) * 10, 0, 90), pmax = 100;
      const yp = (v) => T + ih - (v - pmin) / (pmax - pmin) * ih;
      [pmin, (pmin + pmax) / 2, pmax].forEach((v) => { s += `<text class="g-txt" x="${L + iw + 7}" y="${(yp(v) + 3.5).toFixed(1)}">${nf(v)}%</text>`; });
      const pts = c.linha.dados.map((v, i) => [L + banda * (i + 0.5), yp(v ?? pmin)]);
      s += `<path class="g-linha g-traca" pathLength="1" d="${suave(pts)}"/>`;
      if (n <= 31) s += `<g class="g-tarde">${pts.map(([px, py]) => `<circle class="g-ponto" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.4"/>`).join('')}</g>`;
    }
    const pr = passoRotulos(n, 42, iw);
    c.cats.forEach((t, i) => { if (mostraRotulo(i, n, pr)) s += `<text class="g-txt" x="${(L + banda * (i + 0.5)).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(t)}</text>`; });
    return { svg: s, geo: { eixo: 'x', n, banda: (i) => [L + banda * i, L + banda * (i + 1)], sombra: (i) => ({ x: L + banda * i, y: T, w: banda, h: ih }), ancora: (i) => ({ x: L + banda * (i + 0.5), y: y(tot[i]) }) } };
  }
  // linhas (entradas × saídas): branca forte e cinza
  function gLinhas(c, W, H) {
    const n = c.cats.length, L = 42, R = 12, T = 10, B = 24, iw = W - L - R, ih = H - T - B;
    const { max, passo } = escalaNice(Math.max(1, ...c.series.flatMap((s) => s.dados)));
    const x = (i) => L + (n > 1 ? iw * i / (n - 1) : iw / 2), y = (v) => T + ih - v / max * ih;
    let s = '';
    for (let v = 0; v <= max + 1e-9; v += passo) { const yy = Math.round(y(v)) + 0.5; s += `<line class="${v ? 'g-grade' : 'g-eixo'}" x1="${L}" x2="${L + iw}" y1="${yy}" y2="${yy}"/><text class="g-txt" x="${L - 7}" y="${yy + 3.5}" text-anchor="end">${nf(v)}</text>`; }
    s += `<line class="g-guia" data-guia x1="0" x2="0" y1="${T}" y2="${T + ih}" visibility="hidden"/>`;
    c.series.forEach((se, k) => { s += `<path class="g-linha g-traca ${se.cls || ''}" pathLength="1" d="${suave(se.dados.map((v, i) => [x(i), y(v)]))}" data-st="animation-delay:${0.15 + k * 0.12}s"/>`; });
    c.series.forEach((se, k) => { s += `<circle class="g-ponto ${se.cls || ''}" data-marca="${k}" cx="0" cy="0" r="3.2" visibility="hidden"/>`; });
    const pr = passoRotulos(n, 34, iw);
    c.cats.forEach((t, i) => { if (mostraRotulo(i, n, pr)) s += `<text class="g-txt" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(t)}</text>`; });
    const meio = n > 1 ? iw / (n - 1) / 2 : iw / 2;
    return { svg: s, geo: { eixo: 'x', n, banda: (i) => [x(i) - meio, x(i) + meio], guia: (i) => x(i), marcas: (i) => c.series.map((se) => y(se.dados[i])), ancora: (i) => ({ x: x(i), y: y(Math.max(...c.series.map((se) => se.dados[i]))) }) } };
  }
  // barras deitadas (simples ou empilhadas), com rótulo do total e variação à direita.
  // Rótulos longos num cartão estreito vão para cima da barra (como o Órbita faz no celular)
  function gBarrasH(c, W, H) {
    const n = c.cats.length, larg = (t) => t.length * 6.3;
    const maxRot = Math.max(...c.cats.map(larg)), acima = maxRot + 14 > W * 0.36;
    const L = acima ? 0 : Math.min(maxRot + 14, W * 0.36), R = c.semValores ? 10 : 78, T = 4, B = c.eixo ? 22 : 4, iw = Math.max(20, W - L - R), ih = H - T - B;
    const tot = c.cats.map((_, i) => soma(c.series, (s) => s.dados[i] || 0));
    const max = c.max || (c.eixo ? escalaNice(Math.max(1, ...tot)).max : Math.max(1, ...tot));
    const lin = ih / n, bh = Math.max(4, Math.min(acima ? 9 : 13, lin * (acima ? 0.3 : 0.52))), x = (v) => L + v / max * iw;
    const cabe = (t, w) => { if (larg(t) <= w) return t; let k = Math.max(3, Math.floor(w / 6.3) - 1); return `${t.slice(0, k)}…`; };
    let s = '';
    if (c.eixo) {
      const { passo } = escalaNice(max);
      for (let v = 0; v <= max + 1e-9; v += passo) { const xx = Math.round(x(v)) + 0.5; s += `<line class="g-grade" x1="${xx}" x2="${xx}" y1="${T}" y2="${T + ih}"/><text class="g-txt" x="${xx}" y="${H - 6}" text-anchor="middle">${nf(v)}</text>`; }
    }
    s += `<rect class="g-sombra" data-sombra x="0" y="0" width="0" height="0"/>`;
    if (!acima) s += `<line class="g-eixo" x1="${L + 0.5}" x2="${L + 0.5}" y1="${T}" y2="${T + ih}"/>`;
    c.cats.forEach((t, i) => {
      const forte = c.destaque != null && c.destaque === t;
      const cy = acima ? T + lin * i + lin * 0.68 : T + lin * (i + 0.5), yb = cy - bh / 2;
      if (acima) s += `<text class="${forte ? 'g-rot-forte' : 'g-rot'}" x="0" y="${(T + lin * i + lin * 0.34).toFixed(1)}">${esc(cabe(t, W - R))}</text>`;
      else s += `<text class="${forte ? 'g-rot-forte' : 'g-rot'}" x="${L - 8}" y="${(cy + 3.8).toFixed(1)}" text-anchor="end">${esc(cabe(t, L - 10))}</text>`;
      if (!c.semTrilho) s += `<rect class="g-trilho" x="${L + (acima ? 0 : 1)}" y="${yb.toFixed(1)}" width="${iw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2"/>`;
      let base = 0, barra = '';
      c.series.forEach((se, k) => {
        const v = se.dados[i] || 0;
        if (!v) return;
        const fim = !c.series.slice(k + 1).some((q) => q.dados[i]);
        barra += `<rect class="${se.cls}" x="${(x(base) + (acima ? 0 : 1)).toFixed(1)}" y="${yb.toFixed(1)}" width="${Math.max(1, x(base + v) - x(base)).toFixed(1)}" height="${bh.toFixed(1)}" rx="${fim ? 2 : 0}"/>`;
        base += v;
      });
      s += `<g class="g-cresce-h" data-st="--i:${Math.min(i, 16)}">${barra}</g>`;
      if (!c.semValores) {
        const rot = c.rotulo ? c.rotulo(i) : nf(tot[i]);
        s += `<text class="g-txt-d g-tarde" x="${(x(tot[i]) + 7).toFixed(1)}" y="${(cy + 3.6).toFixed(1)}">${rot}</text>`;
      }
    });
    return { svg: s, geo: { eixo: 'y', n, banda: (i) => [T + lin * i, T + lin * (i + 1)], sombra: (i) => ({ x: 0, y: T + lin * i, w: W, h: lin }), ancora: (i) => ({ x: x(tot[i]), y: T + lin * (i + 0.5) }) } };
  }
  // colunas agrupadas (pilares lado a lado) ou simples
  function gColunas(c, W, H) {
    const n = c.cats.length, ns = c.series.length, L = 32, R = 8, T = 10, B = 24, iw = W - L - R, ih = H - T - B;
    const { max, passo } = c.max ? { max: c.max, passo: c.passo || c.max / 5 } : escalaNice(Math.max(1, ...c.series.flatMap((s) => s.dados)));
    const y = (v) => T + ih - v / max * ih, banda = iw / n, gw = banda * (ns > 1 ? 0.8 : 0.6), bw = Math.max(2, Math.min(28, gw / ns - (ns > 1 ? 2 : 0)));
    let s = '';
    for (let v = 0; v <= max + 1e-9; v += passo) { const yy = Math.round(y(v)) + 0.5; s += `<line class="${v ? 'g-grade' : 'g-eixo'}" x1="${L}" x2="${L + iw}" y1="${yy}" y2="${yy}"/><text class="g-txt" x="${L - 7}" y="${yy + 3.5}" text-anchor="end">${nf(v)}</text>`; }
    s += `<rect class="g-sombra" data-sombra x="0" y="${T}" width="0" height="${ih}"/>`;
    c.cats.forEach((t, i) => {
      const x0 = L + banda * i + (banda - (bw + (ns > 1 ? 2 : 0)) * ns) / 2;
      let col = '';
      c.series.forEach((se, k) => {
        const v = se.dados[i] || 0, cls = typeof se.cls === 'function' ? se.cls(i) : se.cls;
        col += `<rect class="${cls}" x="${(x0 + k * (bw + (ns > 1 ? 2 : 0))).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0.5, y(0) - y(v)).toFixed(1)}" rx="1.5"/>`;
      });
      s += `<g class="g-cresce-v" data-st="--i:${Math.min(i, 30)}">${col}</g>`;
      if (mostraRotulo(i, n, passoRotulos(n, Math.max(...c.cats.map((q) => q.length)) * 6.6 + 8, iw))) s += `<text class="${c.destaque === t ? 'g-txt-forte' : 'g-txt'}" x="${(L + banda * (i + 0.5)).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(t)}</text>`;
      if (c.rotulos) s += `<text class="g-txt-d g-tarde" x="${(L + banda * (i + 0.5)).toFixed(1)}" y="${(y(c.series[0].dados[i]) - 5).toFixed(1)}" text-anchor="middle">${nf(c.series[0].dados[i])}</text>`;
    });
    return { svg: s, geo: { eixo: 'x', n, banda: (i) => [L + banda * i, L + banda * (i + 1)], sombra: (i) => ({ x: L + banda * i, y: T, w: banda, h: ih }), ancora: (i) => ({ x: L + banda * (i + 0.5), y: y(Math.max(...c.series.map((se) => se.dados[i] || 0))) }) } };
  }
  const TIPOS = { trio: gTrio, linhas: gLinhas, barrasH: gBarrasH, colunas: gColunas };

  function desenhar(el) {
    const g = graficos.get(el);
    if (!g) return;
    const w = el.clientWidth, h = el.clientHeight;
    g.w = w; g.h = h;
    if (w < 60 || h < 60) return;
    const r = TIPOS[g.cfg.tipo](g.cfg, w, h);
    g.geo = r.geo;
    por(el, `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" focusable="false">${r.svg}</svg>`);
    if (g.idx != null) realcar(el, g.idx, false);
  }
  function grafico(el, cfg) {
    graficos.set(el, { cfg, w: 0, h: 0, geo: null, idx: null });
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-roledescription', 'gráfico');
    el.setAttribute('aria-label', `${cfg.titulo}. Use as setas para percorrer${cfg.clique ? ' e Enter para abrir os registros' : ''}.`);
    desenhar(el);
    if (roGraf) roGraf.observe(el);
    if (ioGraf && mov()) ioGraf.observe(el);
  }
  function limparGraficos() {
    graficos.forEach((_, el) => { if (roGraf) roGraf.unobserve(el); if (ioGraf) ioGraf.unobserve(el); });
    graficos.clear();
    dica.esconder();
  }
  function realcar(el, i, comDica = true, porTeclado = false) {
    const g = graficos.get(el);
    if (!g || !g.geo) return;
    g.idx = i;
    const svg = el.querySelector('svg');
    if (!svg) return;
    const somb = svg.querySelector('[data-sombra]');
    if (i == null) {
      if (somb) somb.setAttribute('width', 0);
      const guia = svg.querySelector('[data-guia]');
      if (guia) guia.setAttribute('visibility', 'hidden');
      svg.querySelectorAll('[data-marca]').forEach((m) => m.setAttribute('visibility', 'hidden'));
      dica.esconder();
      return;
    }
    if (somb && g.geo.sombra) { const b = g.geo.sombra(i); somb.setAttribute('x', b.x.toFixed(1)); somb.setAttribute('y', b.y.toFixed(1)); somb.setAttribute('width', b.w.toFixed(1)); somb.setAttribute('height', b.h.toFixed(1)); }
    if (g.geo.guia) {
      const gx = g.geo.guia(i).toFixed(1), guia = svg.querySelector('[data-guia]');
      if (guia) { guia.setAttribute('x1', gx); guia.setAttribute('x2', gx); guia.setAttribute('visibility', 'visible'); }
      const ys = g.geo.marcas(i);
      svg.querySelectorAll('[data-marca]').forEach((m) => { m.setAttribute('cx', gx); m.setAttribute('cy', ys[+m.dataset.marca].toFixed(1)); m.setAttribute('visibility', 'visible'); });
    }
    if (comDica && g.cfg.dica) {
      const html = g.cfg.dica(i), rect = el.getBoundingClientRect(), a = g.geo.ancora(i);
      dica.mostrar(html, rect.left + a.x, rect.top + a.y);
      if (porTeclado) anunciar(textoPuro(html));
    }
  }
  const indicePonto = (el, e) => {
    const g = graficos.get(el);
    if (!g || !g.geo) return null;
    const r = el.getBoundingClientRect(), p = g.geo.eixo === 'x' ? e.clientX - r.left : e.clientY - r.top;
    for (let i = 0; i < g.geo.n; i++) { const [a, b] = g.geo.banda(i); if (p >= a && p < b) return i; }
    return null;
  };
  const dicaLinhas = (titulo, linhas) => `<b>${esc(titulo)}</b>${linhas.map(([cls, nome, valor]) => `<div class="l"><span>${cls ? `<i data-st="background:${cls}"></i>` : ''}${esc(nome)}</span><em>${valor}</em></div>`).join('')}`;
  const tabelaDados = (cabecalho, linhas) => `<details class="itens"><summary>Ver os dados em tabela</summary><div class="tb-caixa"><table><thead><tr>${cabecalho.map((h, i) => `<th${i ? ' class="d"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v, i) => (i ? `<td class="d">${v}</td>` : `<td>${esc(v)}</td>`)).join('')}</tr>`).join('')}</tbody></table></div></details>`;

  function sparkline(v) {
    const d = (v || []).filter((x) => x != null);
    if (d.length < 3) return '';
    const w = 68, h = 24, min = Math.min(...d), max = Math.max(...d), amp = max - min || 1;
    const pts = d.map((y, i) => [i / (d.length - 1) * w, h - 3 - (y - min) / amp * (h - 6)]);
    const linha = pts.map((p, i) => {
      if (!i) return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
      const a = pts[i - 1], mx = (a[0] + p[0]) / 2;
      return `C${mx.toFixed(1)} ${a[1].toFixed(1)} ${mx.toFixed(1)} ${p[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
    }).join('');
    const fim = pts[pts.length - 1];
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="${linha}"/><path class="spark-fim" d="M${fim[0].toFixed(1)} ${fim[1].toFixed(1)}h.01"/></svg>`;
  }

  /* ---------- Cálculos ---------- */
  const corte = (dias, desloc = 0) => (o) => o.d >= desloc && o.d < desloc + dias;
  function resumoEntregas() {
    const P = st.periodo, base = DADOS.ordens.filter(naArea);
    const cur = base.filter(corte(P)), ant = base.filter(corte(P, P));
    const ind = (l) => { const atr = l.filter((o) => o.atrasada); return { n: l.length, atr: atr.length, pct: l.length ? (1 - atr.length / l.length) * 100 : 100, atrMedio: media(atr, (o) => o.atraso), atrasadas: atr }; };
    // série: por dia até 30 dias; por semana em 90 dias
    const diario = P <= 30, nB = diario ? P : Math.ceil(P / 7), larg = diario ? 1 : 7;
    const buckets = Array.from({ length: nB }, (_, k) => {
      const ini = (nB - 1 - k) * larg, l = base.filter(corte(larg, ini)), atr = l.filter((o) => o.atrasada).length;
      const fim = addDias(HOJE, -ini), inicio = addDias(fim, -(larg - 1));
      return { rotulo: diario ? dataCurta(fim) : `S${p2(semanaISO(fim))}`, titulo: diario ? `${DIAS_SEM[fim.getDay()]}, ${dataBR(fim)}` : `Semana de ${dataCurta(inicio)} a ${dataCurta(fim)}`, ini, larg, ok: l.length - atr, atr, pct: l.length ? (1 - atr / l.length) * 100 : null, ordens: l };
    });
    // minilinhas: 12 semanas, as mesmas para qualquer período
    const sem = Array.from({ length: 12 }, (_, k) => ind(base.filter(corte(7, (11 - k) * 7))));
    const motivos = MOTIVOS.map((m, i) => ({ nome: m.nome, i, n: cur.filter((o) => o.motivo === i).length, ant: ant.filter((o) => o.motivo === i).length })).sort((a, b) => b.n - a.n);
    return { cur: ind(cur), ant: ind(ant), lista: cur, buckets, sem, motivos };
  }
  function resumoCarteira(temaId = 'ordens') {
    const itens = DADOS.temas[temaId].itens.filter(naArea);
    const crit = itens.filter((x) => x.critico);
    return { itens, crit, aging: media(itens, (x) => x.aging) };
  }
  // dimensão das quebras: áreas (com todas) ou referências (linhas, rotas…) da área escolhida
  const dimensao = () => (st.area < 0 ? AREAS.map((a, i) => ({ nome: a.nome, filtro: (x) => x.area === i })) : AREAS[st.area].refs.map((r) => ({ nome: r, filtro: (x) => x.ref === r })));
  function desempenhoAreas() {
    return AREAS.map((a, i) => {
      const ord = DADOS.ordens.filter((o) => o.area === i), u90 = ord.filter(corte(90));
      const cart = DADOS.temas.ordens.itens.filter((x) => x.area === i), crit = cart.filter((x) => x.critico).length;
      const fl = DADOS.temas.ordens.fluxo[i], ent = soma(fl.ent.slice(-4)), sai = soma(fl.sai.slice(-4));
      const ag = media(cart, (x) => x.aging);
      const p = { eficiencia: u90.length ? (1 - u90.filter((o) => o.atrasada).length / u90.length) * 100 : 100, controle: cart.length ? (1 - crit / cart.length) * 100 : 100, fluxo: ent ? Math.min(100, sai / ent * 100) : 100, aging: clamp(100 - (ag - 3) * 3.2, 0, 100) };
      return { i, nome: a.nome, ...p, indice: (p.eficiencia + p.controle + p.fluxo + p.aging) / 4, encerrados: ord.length, aberto: cart.length, criticos: crit, agingMedio: ag };
    });
  }
  function dadosGalaxia() {
    const todos = DADOS.projetos.filter((p) => st.area < 0 || p.ai === st.area);
    const enc = DADOS.encerrados.filter((e) => st.area < 0 || e.ai === st.area);
    if (st.area < 0) {
      const sis = AREAS.map((a, i) => ({ nome: a.nome, todos: todos.filter((p) => p.ai === i), ab: todos.filter((p) => p.ai === i), enc: enc.filter((e) => e.ai === i) }))
        .sort((a, b) => b.todos.length - a.todos.length || b.enc.length - a.enc.length);
      return { sis, chave: 'area', ab: todos, todos, enc, escopo: 'Diretoria de Operações', rotuloSol: 'OPERAÇÕES' };
    }
    return { sis: [{ nome: '·', todos, ab: todos, enc }], chave: null, ab: todos, todos, enc, escopo: AREAS[st.area].nome, rotuloSol: AREAS[st.area].id };
  }

  /* ---------- Peças visuais ---------- */
  let contadorEntrada = 0;
  const ent = () => `data-st="--i:${Math.min(contadorEntrada++, 16)}"`;
  const fmt = (v, f) => (f === 'pct' ? nf(v, 1) : f === 'dec' ? nf(v, 1) : nf(Math.round(v)));
  const deltaHTML = (k) => {
    const dl = k.delta;
    if (!dl || dl.anterior == null) return '';
    const dif = dl.atual - dl.anterior;
    if (Math.abs(dif) < 1e-9) return `<span class="delta">= <i>${esc(dl.base)}</i></span>`;
    const sobe = dif > 0, pior = dl.ruim ? sobe === (dl.ruim === 'alta') : null;
    const txt = dl.modo === 'pp' ? `${nf(Math.abs(dif), 1)} p.p.` : dl.anterior ? `${nf(Math.abs(dif) / Math.abs(dl.anterior) * 100, 1)}%` : nf(Math.abs(dif));
    return `<span class="delta ${pior == null ? '' : pior ? 'pior' : 'melhor'}" title="Período anterior de mesmo tamanho: ${esc(dl.titulo || fmt(dl.anterior, k.fmt))}">${sobe ? '↗' : '↘'} ${txt} <i>${esc(dl.base)}</i></span>`;
  };
  function kpiHTML(k) {
    const pulso = k.status === 'crit' || k.status === 'warn' ? `<i class="ponto-status vivo ${k.status}" title="${k.status === 'crit' ? 'Crítico' : 'Atenção'}"></i>` : '';
    const v = `<span data-valor="${k.valor}" data-fmt="${k.fmt || 'int'}">${fmt(k.valor, k.fmt)}</span>${k.sufixo ? `<small>${esc(k.sufixo)}</small>` : ''}`;
    const fio = k.parte == null ? '' : `<i class="kpi-b" aria-hidden="true"><i data-st="width:${clamp(k.parte, 0, 100).toFixed(1)}%"></i></i>`;
    const corpo = `<div class="kpi-r">${pulso}${esc(k.rotulo)}</div><div class="kpi-v">${v}</div><div class="kpi-s">${k.sub ? esc(k.sub) : ''}</div><div class="kpi-rodape"><div>${deltaHTML(k)}</div>${sparkline(k.spark)}</div>${fio}`;
    return k.abre ? `<button type="button" class="kpi luz revela" ${ent()} ${acao(k.abre)} aria-label="${esc(`${k.rotulo}: ${fmt(k.valor, k.fmt)}${k.sufixo ? ` ${k.sufixo}` : ''}. Abrir os registros`)}">${corpo}</button>` : `<div class="kpi revela" ${ent()}>${corpo}</div>`;
  }
  const colunasKpi = (n, max) => Math.max(1, Math.ceil(n / Math.max(1, Math.ceil(n / max))));
  const kpisHTML = (l) => {
    const cols = colunasKpi(l.length, 6), vagas = (cols - (l.length % cols)) % cols;
    return `<div class="kpis" data-st="--kpi-cols:${cols};--kpi-cols-m:${colunasKpi(l.length, 4)}">${l.map(kpiHTML).join('')}${'<div class="kpi vago" aria-hidden="true"></div>'.repeat(vagas)}</div>`;
  };
  const moduloT = (id, titulo, caps) => `<div class="modulo-t revela" ${ent()}><h2 id="${id}-t">${esc(titulo)}</h2>${caps ? `<span class="rotulo-caps">${esc(caps)}</span>` : ''}<span class="fio" aria-hidden="true"></span></div>`;
  const cartao = (cls, titulo, sub, corpo) => `<section class="cartao revela ${cls}" ${ent()}><header class="cartao-t"><h3>${esc(titulo)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</header><div class="cartao-c">${corpo}</div></section>`;
  const legenda = (itens) => `<div class="g-leg" aria-hidden="true">${itens.map(([cls, nome]) => `<span><i class="${cls}"></i>${esc(nome)}</span>`).join('')}</div>`;
  const plot = (id, baixo) => `<div class="plot${baixo ? ' baixo' : ''}" data-plot="${id}"></div>`;

  /* ---------- Registros (tabelas) ---------- */
  const COLS_ORDEM = [
    { id: 'id', rot: 'Ordem', cls: 'm', v: (o) => o.id, ord: (o) => o.id },
    { id: 'data', rot: 'Concluída', cls: 'nw', v: (o) => dataBR(o.data), ord: (o) => o.data.getTime() },
    { id: 'area', rot: 'Área', v: (o) => AREAS[o.area].nome, ord: (o) => AREAS[o.area].nome },
    { id: 'ref', rot: 'Referência', v: (o) => o.ref, ord: (o) => o.ref },
    { id: 'motivo', rot: 'Motivo do atraso', v: (o) => (o.motivo >= 0 ? MOTIVOS[o.motivo].nome : '—'), ord: (o) => (o.motivo >= 0 ? MOTIVOS[o.motivo].nome : '') },
    { id: 'atraso', rot: 'Atraso', cls: 'd', v: (o) => (o.atrasada ? `${nf(o.atraso)} d` : 'no prazo'), ord: (o) => o.atraso, quente: (o) => o.atraso >= 5, morno: (o) => o.atraso > 0 && o.atraso < 5 },
  ];
  const COLS_ITEM = [
    { id: 'id', rot: 'Registro', cls: 'm', v: (x) => x.id, ord: (x) => x.id },
    { id: 'abertura', rot: 'Aberto em', cls: 'nw', v: (x) => dataBR(x.abertura), ord: (x) => x.abertura.getTime() },
    { id: 'area', rot: 'Área', v: (x) => AREAS[x.area].nome, ord: (x) => AREAS[x.area].nome },
    { id: 'ref', rot: 'Referência', v: (x) => x.ref, ord: (x) => x.ref },
    { id: 'etapa', rot: 'Etapa', v: (x) => x.etapa, ord: (x) => x.etapa },
    { id: 'aging', rot: 'Aging', cls: 'd', v: (x) => `${nf(x.aging)} d`, ord: (x) => x.aging, quente: (x) => x.critico && x.aging > x.prazo * 2, morno: (x) => x.critico },
  ];
  const linhaHTML = (r, cols, i, animar) => `<tr class="clica${animar ? ' surge' : ''}" data-st="--i:${Math.min(i, 24)}" tabindex="0" ${acao(() => abrir(r.tipo === 'ordem' ? { t: 'ordem', r } : { t: 'item', r }))}>${cols.map((c) => `<td class="${c.cls || ''}${c.quente && c.quente(r) ? ' quente' : c.morno && c.morno(r) ? ' morno' : ''}">${esc(c.v(r))}</td>`).join('')}</tr>`;
  const tabelaHTML = (linhas, cols, opts = {}) => `<div class="tb-caixa${opts.livre ? ' livre' : ''}"><table><caption class="visually-hidden">${esc(opts.legenda || 'Registros')}</caption><thead><tr>${cols.map((c) => {
    const ord = opts.ordem && opts.ordem.col === c.id ? (opts.ordem.dir > 0 ? 'ascending' : 'descending') : null;
    return `<th scope="col" class="${c.cls === 'd' ? 'd' : ''}"${ord ? ` aria-sort="${ord}"` : ''}>${opts.ordenavel ? `<button type="button" data-ordena="${c.id}">${esc(c.rot)}</button>` : esc(c.rot)}</th>`;
  }).join('')}</tr></thead><tbody>${linhas.length ? linhas.map((r, i) => linhaHTML(r, cols, i, opts.animar)).join('') : `<tr><td colspan="${cols.length}" class="vazio">Nenhum registro com esse filtro.</td></tr>`}</tbody></table></div>`;

  /* ---------- Vistas ---------- */
  function vVisao() {
    const r = resumoEntregas(), c = resumoCarteira(), P = st.periodo, cur = r.cur, ant = r.ant;
    const topMot = r.motivos[0], dim = dimensao();
    const porDim = dim.map((x) => ({ nome: x.nome, n: cur.atrasadas.filter(x.filtro).length, tot: r.lista.filter(x.filtro).length })).sort((a, b) => b.n - a.n);
    const base = 'vs ant.';
    const listaOrd = (titulo, l, extra = {}) => () => abrir({ t: 'lista', titulo, lista: l, ...extra });
    const fonOk = DADOS.fontes.filter((f) => !f.atraso).length;
    const kpis = [
      { rotulo: 'Entregas no prazo', valor: cur.pct, fmt: 'pct', sufixo: '%', sub: `${plural(cur.n, 'ordem concluída', 'ordens concluídas')}`, parte: cur.pct,
        delta: { atual: cur.pct, anterior: ant.pct, ruim: 'baixa', modo: 'pp', base, titulo: `${nf(ant.pct, 1)}%` }, spark: r.sem.map((s) => s.pct),
        abre: listaOrd(`Entregas no prazo · ${nf(cur.pct, 1)}%`, r.lista, { como: `Ordens concluídas nos últimos ${P} dias com a data de conclusão até o prazo, dividido pelo total concluído.` }) },
      { rotulo: 'Ordens atrasadas', valor: cur.atr, status: cur.atr > ant.atr * 1.08 ? 'crit' : 'warn', sub: topMot && topMot.n ? `a maioria por ${topMot.nome.toLowerCase()} (${nf(topMot.n)})` : 'nenhuma no período',
        delta: { atual: cur.atr, anterior: ant.atr, ruim: 'alta', base }, spark: r.sem.map((s) => s.atr),
        abre: listaOrd(`Ordens atrasadas · ${nf(cur.atr)}`, cur.atrasadas, { como: `Ordens concluídas depois do prazo nos últimos ${P} dias. O atraso é a diferença em dias entre a conclusão e o prazo.` }) },
      { rotulo: 'Atraso médio', valor: cur.atrMedio, fmt: 'dec', sufixo: 'dias', sub: 'nas ordens atrasadas',
        delta: { atual: cur.atrMedio, anterior: ant.atrMedio, ruim: 'alta', base, titulo: `${nf(ant.atrMedio, 1)} dias` }, spark: r.sem.map((s) => s.atrMedio),
        abre: listaOrd(`Atraso médio · ${nf(cur.atrMedio, 1)} dias`, [...cur.atrasadas].sort((a, b) => b.atraso - a.atraso), { ordenada: true, como: 'Média dos dias de atraso das ordens concluídas fora do prazo, da maior para a menor.' }) },
      { rotulo: 'Ordens concluídas', valor: cur.n, sub: `${nf(cur.n / P, 1)} por dia`,
        delta: { atual: cur.n, anterior: ant.n, ruim: 'baixa', base }, spark: r.sem.map((s) => s.n),
        abre: listaOrd(`Ordens concluídas · ${nf(cur.n)}`, r.lista, { como: `Todas as ordens com conclusão registrada nos últimos ${P} dias.` }) },
      { rotulo: 'Em aberto', valor: c.itens.length, sub: 'carteira atual de ordens',
        abre: () => abrir({ t: 'carteira', titulo: `Ordens em aberto · ${nf(c.itens.length)}`, lista: c.itens, tema: 'ordens' }) },
      { rotulo: 'Críticas', valor: c.crit.length, status: c.crit.length / Math.max(1, c.itens.length) > 0.3 ? 'crit' : 'warn', sub: `${nf(c.crit.length / Math.max(1, c.itens.length) * 100, 1)}% da carteira, já fora do prazo`, parte: c.crit.length / Math.max(1, c.itens.length) * 100,
        abre: () => abrir({ t: 'carteira', titulo: `Ordens críticas · ${nf(c.crit.length)}`, lista: c.crit, tema: 'ordens' }) },
      { rotulo: 'Aging médio', valor: c.aging, fmt: 'dec', sufixo: 'dias', sub: 'dos itens em aberto',
        abre: () => abrir({ t: 'carteira', titulo: `Aging médio · ${nf(c.aging, 1)} dias`, lista: [...c.itens].sort((a, b) => b.aging - a.aging), tema: 'ordens' }) },
      { rotulo: 'Fontes atualizadas', valor: fonOk, sufixo: `de ${DADOS.fontes.length}`, status: 'warn', sub: `${DADOS.fontes.length - fonOk} chegaram com 1 dia de atraso`,
        abre: () => abrir({ t: 'fontes' }) },
    ];
    // pontos de fala: o que o painel diria numa reunião, cada um leva aos registros
    const pontos = [];
    const dpp = cur.pct - ant.pct;
    pontos.push({ nivel: dpp < -0.5 ? 'crit' : dpp > 0.5 ? 'ok' : '', texto: `A pontualidade ${dpp < -0.05 ? 'caiu' : dpp > 0.05 ? 'subiu' : 'ficou estável'}${Math.abs(dpp) >= 0.05 ? ` ${nf(Math.abs(dpp), 1)} p.p.` : ''} em relação aos ${P} dias anteriores (${nf(ant.pct, 1)}% → ${nf(cur.pct, 1)}%).`, fn: kpis[0].abre });
    if (cur.atr) pontos.push({ nivel: 'crit', texto: `${plural(cur.atr, 'ordem atrasada', 'ordens atrasadas')}${porDim[0] && porDim[0].n ? `, a maioria em ${porDim[0].nome} (${nf(porDim[0].n)})` : ''}.`, fn: kpis[1].abre });
    if (topMot && topMot.n) {
      const ondeMot = dim.map((x) => ({ nome: x.nome, n: cur.atrasadas.filter((o) => o.motivo === topMot.i && x.filtro(o)).length })).sort((a, b) => b.n - a.n)[0];
      pontos.push({ nivel: 'warn', texto: `${topMot.nome} é o motivo mais frequente (${plural(topMot.n, 'ordem', 'ordens')}), concentrado em ${ondeMot.nome}.`, fn: () => abrir({ t: 'lista', titulo: `${topMot.nome} · ${nf(topMot.n)}`, lista: cur.atrasadas.filter((o) => o.motivo === topMot.i), como: `Ordens atrasadas nos últimos ${P} dias com o motivo registrado como ${topMot.nome.toLowerCase()}.` }) });
    }
    const velhos = c.crit.filter((x) => x.aging > 30).sort((a, b) => b.aging - a.aging);
    if (velhos.length) pontos.push({ nivel: 'warn', texto: `${plural(velhos.length, 'item em aberto passou', 'itens em aberto passaram')} de 30 dias; o mais antigo, ${velhos[0].id}, está aberto há ${nf(velhos[0].aging)} dias.`, fn: () => abrir({ t: 'carteira', titulo: `Abertos há mais de 30 dias · ${nf(velhos.length)}`, lista: velhos, tema: 'ordens' }) });
    if (st.area < 0) {
      const melhor = AREAS.map((a, i) => { const l = r.lista.filter((o) => o.area === i); return { nome: a.nome, pct: l.length ? (1 - l.filter((o) => o.atrasada).length / l.length) * 100 : 0, l }; }).sort((a, b) => b.pct - a.pct)[0];
      pontos.push({ nivel: 'ok', texto: `${melhor.nome} teve a melhor pontualidade do período (${nf(melhor.pct, 1)}%).`, fn: () => abrir({ t: 'lista', titulo: `${melhor.nome} · ${nf(melhor.pct, 1)}% no prazo`, lista: melhor.l }) });
    }
    pontos.push({ nivel: '', texto: `${DADOS.fontes.length - fonOk} das ${DADOS.fontes.length} fontes chegaram com 1 dia de atraso: ${DADOS.fontes.filter((f) => f.atraso).map((f) => f.nome.split(' · ')[0].toLowerCase()).join(' e ')}.`, fn: kpis[7].abre });

    const modT = `${rotuloEscopo()} · últimos ${P} dias`;
    return `<div class="modulo" id="m-visao">
        ${moduloT('m-visao', 'Visão geral', st.area < 0 ? 'Operações' : AREAS[st.area].id)}
        ${kpisHTML(kpis)}
        <section class="cartao bloco revela" ${ent()}><header class="cartao-t"><h3>Pontos de fala</h3><p>Gerados a partir dos dados. Clique para abrir os registros.</p></header>
          <div class="cartao-c"><ul class="falas">${pontos.map((p) => `<li><button type="button" ${acao(p.fn)}><i class="ponto-status ${p.nivel}" aria-hidden="true"></i><span>${esc(p.texto)}</span></button></li>`).join('')}</ul></div></section>
        <nav class="o-atalhos revela" ${ent()} aria-label="Ir para o tema">${[['m-entregas', 'Entregas'], ['m-carteira', 'Carteira em aberto'], ['m-registros', 'Registros']].map(([id, t]) => `<button type="button" class="botao" data-ir-modulo="${id}">${t}</button>`).join('')}</nav>
      </div>
      <div class="modulo" id="m-entregas">
        ${moduloT('m-entregas', 'Entregas', modT)}
        <div class="grade">
          ${cartao('l8', P <= 30 ? 'Entregas por dia' : 'Entregas por semana', 'no prazo × atrasadas · % no prazo à direita · clique para ver as ordens', `${legenda([['neutro', 'No prazo'], ['crit', 'Atrasadas'], ['l', '% no prazo']])}${plot('entregas')}${tabelaDados(['Período', 'No prazo', 'Atrasadas', '% no prazo'], r.buckets.map((b) => [b.titulo, nf(b.ok), nf(b.atr), b.pct == null ? '—' : `${nf(b.pct, 1)}%`]))}`)}
          ${cartao('l4', 'Atrasos por motivo', `variação vs os ${P} dias anteriores`, `${plot('motivos')}${tabelaDados(['Motivo', 'Atrasos', 'Antes'], r.motivos.map((m) => [m.nome, nf(m.n), nf(m.ant)]))}`)}
        </div>
      </div>
      <div class="modulo" id="m-carteira">
        ${moduloT('m-carteira', 'Carteira em aberto', `${rotuloEscopo()} · hoje`)}
        <div class="grade">
          ${cartao('l6', st.area < 0 ? 'Em aberto por área' : 'Em aberto por referência', 'críticos (fora do prazo) × demais', `${legenda([['crit', 'Críticos'], ['cinza', 'Demais em aberto']])}${plot('carteira')}`)}
          ${cartao('l6', 'Onde e quando os atrasos acontecem', `atrasos por dia da semana · últimos ${P} dias`, matrizHTML(r, dim))}
        </div>
      </div>
      <div class="modulo" id="m-registros">
        ${moduloT('m-registros', 'Registros', 'ERP · ordens de serviço')}
        <section class="cartao revela" ${ent()}><div class="cartao-c" data-registros>${registrosHTML(r, true)}</div></section>
      </div>`;
  }
  function matrizHTML(r, dim) {
    const ordemDias = [1, 2, 3, 4, 5, 6, 0];
    const grade = dim.map((x) => ordemDias.map((dw) => r.cur.atrasadas.filter((o) => o.dow === dw && x.filtro(o))));
    const max = Math.max(1, ...grade.flat().map((l) => l.length));
    return `<div class="tb-caixa livre"><table class="matriz"><caption class="visually-hidden">Ordens atrasadas por ${st.area < 0 ? 'área' : 'referência'} e dia da semana. Clique num número para ver as ordens.</caption>
      <thead><tr><th scope="col">${st.area < 0 ? 'Área' : 'Referência'}</th>${ordemDias.map((d) => `<th scope="col">${DIAS_SEM[d]}</th>`).join('')}<th scope="col" class="total">Total</th></tr></thead>
      <tbody>${dim.map((x, i) => `<tr><th scope="row">${esc(x.nome)}</th>${grade[i].map((l, j) => {
        const q = l.length / max;
        return `<td><button type="button" class="${q > 0.66 ? 'forte' : ''}" data-st="--q:${(q * 0.55).toFixed(3)}" aria-label="${esc(`${x.nome}, ${DIAS_SEM_LONGO[ordemDias[j]]}: ${plural(l.length, 'atraso', 'atrasos')}`)}" ${acao(() => abrir({ t: 'lista', titulo: `${x.nome} · ${DIAS_SEM_LONGO[ordemDias[j]]} · ${nf(l.length)}`, lista: l }))}>${nf(l.length)}</button></td>`;
      }).join('')}<td class="total">${nf(soma(grade[i], (l) => l.length))}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function registrosFiltrados(r) {
    const base = st.reg.filtro === 'atrasadas' ? r.cur.atrasadas : r.lista;
    const q = st.reg.busca.trim().toLowerCase();
    const l = q ? base.filter((o) => [o.id, AREAS[o.area].nome, o.ref, o.motivo >= 0 ? MOTIVOS[o.motivo].nome : '', dataBR(o.data)].some((t) => t.toLowerCase().includes(q))) : base;
    const col = COLS_ORDEM.find((c) => c.id === st.reg.col) || COLS_ORDEM[1];
    return [...l].sort((a, b) => { const x = col.ord(a), y = col.ord(b); return (x < y ? -1 : x > y ? 1 : 0) * st.reg.dir || b.data - a.data; });
  }
  function registrosHTML(r, animar) {
    const l = registrosFiltrados(r), vis = l.slice(0, st.reg.lim);
    const filtro = (v, t) => `<button type="button" aria-pressed="${st.reg.filtro === v}" data-reg-filtro="${v}">${t}</button>`;
    return `<div class="tb-barra"><div class="o-seg" role="group" aria-label="Quais ordens">${filtro('atrasadas', 'Atrasadas')}${filtro('todas', 'Todas')}</div>
        <label class="visually-hidden" for="o-busca">Buscar nos registros</label><input class="entrada" id="o-busca" type="search" placeholder="Buscar ordem, área, motivo…" value="${esc(st.reg.busca)}" autocomplete="off" spellcheck="false">
        <span class="tb-n" aria-live="polite">${plural(l.length, 'registro', 'registros')}</span>
        <button type="button" class="botao" data-reg-csv>${ICONE.baixar}Exportar CSV</button></div>
      ${tabelaHTML(vis, COLS_ORDEM, { ordenavel: true, ordem: { col: st.reg.col, dir: st.reg.dir }, animar, legenda: 'Ordens de serviço do período' })}
      ${l.length > vis.length ? `<div class="tb-mais"><button type="button" class="botao" data-reg-mais>Mostrar mais ${nf(Math.min(25, l.length - vis.length))} de ${nf(l.length - vis.length)} restantes</button></div>` : ''}`;
  }

  function vExplorar() {
    const tema = TEMAS.find((t) => t.id === st.tema), td = DADOS.temas[tema.id];
    const c = resumoCarteira(tema.id), fl = td.fluxo.filter((_, i) => st.area < 0 || i === st.area);
    const entr = DADOS.semanas.map((_, w) => soma(fl, (f) => f.ent[w])), sai = DADOS.semanas.map((_, w) => soma(fl, (f) => f.sai[w]));
    const e30 = soma(entr.slice(-4)), s30 = soma(sai.slice(-4)), e7 = entr[25], s7 = sai[25], e30a = soma(entr.slice(-8, -4)), s30a = soma(sai.slice(-8, -4));
    const saldo = e30 - s30, critPct = c.crit.length / Math.max(1, c.itens.length) * 100;
    const kpis = [
      { rotulo: 'Em aberto', valor: c.itens.length, sub: tema.unid[1], abre: () => abrir({ t: 'carteira', titulo: `${tema.nome} em aberto · ${nf(c.itens.length)}`, lista: c.itens, tema: tema.id }) },
      { rotulo: 'Críticos', valor: c.crit.length, status: critPct > 30 ? 'crit' : 'warn', sub: `fora do prazo · ${nf(critPct, 1)}%`, parte: critPct, abre: () => abrir({ t: 'carteira', titulo: `${tema.nome} críticos · ${nf(c.crit.length)}`, lista: c.crit, tema: tema.id }) },
      { rotulo: 'Aging médio', valor: c.aging, fmt: 'dec', sufixo: 'dias', sub: 'dos itens em aberto', abre: () => abrir({ t: 'carteira', titulo: `Aging médio · ${nf(c.aging, 1)} dias`, lista: [...c.itens].sort((a, b) => b.aging - a.aging), tema: tema.id }) },
      { rotulo: 'Entradas em 30 dias', valor: e30, sub: `${nf(e7)} em 7 dias`, delta: { atual: e30, anterior: e30a, ruim: 'alta', base: 'vs ant.' } },
      { rotulo: 'Saídas em 30 dias', valor: s30, sub: `${nf(s7)} em 7 dias`, delta: { atual: s30, anterior: s30a, ruim: 'baixa', base: 'vs ant.' } },
      { rotulo: 'Saldo em 30 dias', valor: saldo, sub: saldo > 0 ? 'a carteira aumenta' : saldo < 0 ? 'a carteira diminui' : 'a carteira se mantém', status: saldo > 0 ? 'warn' : '' },
    ];
    const tem = (v, t) => `<button type="button" aria-pressed="${st.tema === v}" data-tema="${v}">${t}</button>`;
    return `<div class="o-linha-ctrl revela" ${ent()}><div class="o-seg" role="group" aria-label="Tema">${TEMAS.map((t) => tem(t.id, t.nome)).join('')}</div>
        <p><b>${esc(rotuloEscopo())}</b> · base de ${dataBR(HOJE)}. A área do topo vale para todas as leituras.</p></div>
      <p class="cobertura revela" ${ent()}>Fonte: ${esc(tema.fonte)}. Entradas e saídas das últimas 26 semanas; a última vai até ${dataCurta(HOJE)}.</p>
      ${kpisHTML(kpis)}
      <div class="grade bloco">
        ${cartao('l8', 'Entradas × saídas por semana', `${rotuloEscopo()} · 26 semanas`, `${legenda([['l', 'Entradas'], ['l fraca', 'Saídas']])}${plot('fluxo')}${tabelaDados(['Semana', 'Entradas', 'Saídas'], DADOS.semanas.map((s, w) => [`${s.rotulo} (${dataCurta(s.ini)} a ${dataCurta(s.fim)})`, nf(entr[w]), nf(sai[w])]))}`)}
        ${cartao('l4', 'Aging da carteira', 'itens em aberto por faixa de dias desde a abertura', plot('aging'))}
        ${cartao('l12', st.area < 0 ? 'Em aberto por área' : 'Em aberto por referência', 'críticos: já fora do prazo · clique para ver os itens', `${legenda([['crit', 'Críticos'], ['cinza', 'Demais em aberto']])}${plot('aberto-dim', true)}`)}
      </div>`;
  }

  const PILARES = [['eficiencia', 'Eficiência', 'g-s1', 's1'], ['controle', 'Controle', 'g-s2', 's2'], ['fluxo', 'Fluxo', 'g-s3', 's3'], ['aging', 'Aging', 'g-s4', 's4']];
  function vDesempenho() {
    const ar = desempenhoAreas(), ord = [...ar].sort((a, b) => b[st.ordenar] - a[st.ordenar]);
    const melhor = [...ar].sort((a, b) => b.indice - a.indice)[0], pior = [...ar].sort((a, b) => a.indice - b.indice)[0];
    const aberto = soma(ar, (a) => a.aberto), crit = soma(ar, (a) => a.criticos);
    const kpis = [
      { rotulo: 'Índice médio', valor: media(ar, (a) => a.indice), fmt: 'dec', sub: `média das ${AREAS.length} áreas` },
      { rotulo: 'Encerradas em 180 dias', valor: soma(ar, (a) => a.encerrados), sub: `eficiência de ${nf(media(ar, (a) => a.eficiencia), 1)}% no prazo` },
      { rotulo: 'Melhor índice', valor: melhor.indice, fmt: 'dec', sub: melhor.nome, abre: () => abrir({ t: 'area', a: melhor }) },
      { rotulo: 'Menor índice', valor: pior.indice, fmt: 'dec', status: 'warn', sub: pior.nome, abre: () => abrir({ t: 'area', a: pior }) },
      { rotulo: 'Itens em aberto', valor: aberto, status: 'warn', sub: `${nf(crit)} críticos (${nf(crit / Math.max(1, aberto) * 100, 1)}%)`, abre: () => abrir({ t: 'carteira', titulo: `Ordens em aberto · ${nf(aberto)}`, lista: DADOS.temas.ordens.itens, tema: 'ordens' }) },
    ];
    const opc = [['indice', 'Índice'], ...PILARES.map(([k, n]) => [k, n])];
    return `<div class="o-linha-ctrl revela" ${ent()}><div class="o-seg" role="group" aria-label="Ordenar por">${opc.map(([k, n]) => `<button type="button" aria-pressed="${st.ordenar === k}" data-ordenar="${k}">${n}</button>`).join('')}</div>
        <p>${AREAS.length} áreas · base de ${dataBR(HOJE)} · 4 pilares independentes · clique numa área para abrir o painel dela</p></div>
      ${kpisHTML(kpis)}
      <div class="grade bloco">
        ${cartao('l6', 'Índice de desempenho', '0 a 100 · média de eficiência, controle, fluxo e aging', `${plot('indice')}${tabelaDados(['Área', 'Índice'], ord.map((a) => [a.nome, nf(a.indice, 1)]))}`)}
        ${cartao('l6', 'Os quatro pilares lado a lado', 'eficiência: no prazo em 90 dias · controle: carteira fora do crítico · fluxo: saídas ÷ entradas (30 d) · aging: idade da carteira', `${legenda(PILARES.map(([, n, , c]) => [c, n]))}${plot('pilares')}${tabelaDados(['Área', ...PILARES.map((p) => p[1])], ord.map((a) => [a.nome, ...PILARES.map(([k]) => nf(a[k], 1))]))}`)}
        <section class="cartao l12 revela" ${ent()}><header class="cartao-t"><h3>Ranking das áreas</h3><p>Clique numa linha para abrir o painel da área com os itens críticos.</p></header><div class="cartao-c">
          <div class="tb-caixa livre"><table><caption class="visually-hidden">Ranking das áreas por ${esc(opc.find((o) => o[0] === st.ordenar)[1].toLowerCase())}</caption><thead><tr><th scope="col" class="d">#</th><th scope="col">Área</th><th scope="col" class="d">Índice</th>${PILARES.map(([, n]) => `<th scope="col" class="d">${n}</th>`).join('')}<th scope="col" class="d">Encerradas</th><th scope="col" class="d">Em aberto</th><th scope="col" class="d">Críticos</th></tr></thead>
          <tbody>${ord.map((a, i) => {
            const nivel = (v) => (v >= 90 ? 'ok' : v >= 80 ? '' : v >= 70 ? 'warn' : 'crit');
            const barra = (v) => `<span class="barra-c"><i class="${nivel(v)}" data-st="width:${Math.round(v * 0.28)}px"></i>${nf(v, 1)}</span>`;
            return `<tr class="clica surge" data-st="--i:${i}" tabindex="0" ${acao(() => abrir({ t: 'area', a }))}><td class="d">${i + 1}</td><td class="nome${st.area === a.i ? ' destaque' : ''}">${esc(a.nome)}</td><td class="d">${barra(a.indice)}</td>${PILARES.map(([k]) => `<td class="d">${barra(a[k])}</td>`).join('')}<td class="d">${nf(a.encerrados)}</td><td class="d">${nf(a.aberto)}</td><td class="d${a.criticos / Math.max(1, a.aberto) > 0.35 ? ' quente' : ''}">${nf(a.criticos)}</td></tr>`;
          }).join('')}</tbody></table></div></div></section>
      </div>`;
  }

  function vGalaxia() {
    return '<section class="gx revela" aria-label="Galáxia de projetos" data-galaxia></section>';
  }
  const COR_SIT = { 'Atrasado': 'var(--critico)', 'Vence em 30 dias': 'var(--alerta)', 'No prazo': 'var(--ok)', 'Sem prazo': 'var(--neutro)' };
  // no cartão, o prazo vencido aparece com sinal de menos (o ponto vermelho e o texto para leitor de tela dizem "Atrasado")
  const prazoCurto = (p) => (p.dias_para_fim == null ? 'sem prazo' : `${dataCurta(p.fim_previsto)} · ${p.dias_para_fim < 0 ? `−${nf(-p.dias_para_fim)} d` : `${nf(p.dias_para_fim)} d`}`);
  const textoPrazo = (p) => (p.dias_para_fim == null ? 'sem prazo' : `${dataBR(p.fim_previsto)} · ${p.dias_para_fim < 0 ? `${nf(-p.dias_para_fim)} d atraso` : `${nf(p.dias_para_fim)} d`}`);
  function vPortfolio() {
    const todos = DADOS.projetos.filter((p) => st.area < 0 || p.ai === st.area);
    const ordem = { 'Atrasado': 0, 'Vence em 30 dias': 1, 'No prazo': 2, 'Sem prazo': 3 };
    const cols = ['Planejamento', 'Implementação', 'Validação', 'Encerramento'].map((e) => ({ e, l: todos.filter((p) => p.estagio === e).sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || (a.dias_para_fim ?? 1e9) - (b.dias_para_fim ?? 1e9)) })).filter((c) => c.l.length);
    return `<p class="cobertura revela" ${ent()}>Projetos em andamento no formato da planilha de portfólio com metas (dados fictícios). O fio na base de cada cartão é o atingimento médio das metas.</p>
      ${moduloT('m-portfolio', 'Quadro do portfólio', `Em andamento · ${rotuloEscopo()}`)}
      <div class="pj-quadro" data-st="--cols:${Math.min(cols.length, 4)}" data-pj-quadro>${cols.map((c) => {
        const lim = st.pjLim[c.e] || 6, atr = c.l.filter((p) => p.situacao === 'Atrasado').length;
        return `<section class="pj-coluna revela" ${ent()} aria-label="${esc(c.e)}"><header><h3>${esc(c.e)}</h3><span>${nf(c.l.length)}${atr ? ` · <b class="pj-atr">${nf(atr)} em atraso</b>` : ''}</span></header>
          <ul class="pj-lista">${c.l.slice(0, lim).map((p) => `<li><button type="button" class="pj-cartao" ${acao(() => abrir({ t: 'projeto', p }))}>
            <span class="pj-topo"><span class="mono">${esc(p.numero)}</span><span>${esc(p.tipo)}</span></span>
            <span class="pj-titulo">${esc(p.titulo)}</span>
            <span class="pj-pe"><span class="pj-prazo"><i data-st="background:${COR_SIT[p.situacao]}" aria-hidden="true"></i><span class="visually-hidden">${esc(p.situacao)}: </span>${esc(prazoCurto(p))}</span><span class="pj-quem">${esc(AREAS[p.ai].id)}</span></span>
            <span class="pj-metas" aria-hidden="true"><i data-st="width:${p.atingimento}%"></i></span></button></li>`).join('')}</ul>
          ${c.l.length > lim ? `<button type="button" class="botao pj-mais" data-pj-mais="${esc(c.e)}">Mostrar mais ${nf(c.l.length - lim)}</button>` : ''}</section>`;
      }).join('')}</div>`;
  }
  const VISOES = { 'daily/visao': vVisao, 'analises/explorar': vExplorar, 'analises/desempenho': vDesempenho, 'projetos/galaxia': vGalaxia, 'projetos/portfolio': vPortfolio };

  /* ---------- Gráficos de cada vista ---------- */
  function montarGraficos() {
    const el = (id) => $(`[data-plot="${id}"]`);
    if (st.hub === 'daily') {
      const r = resumoEntregas(), P = st.periodo;
      grafico(el('entregas'), { tipo: 'trio', titulo: `Entregas por ${P <= 30 ? 'dia' : 'semana'}: no prazo, atrasadas e percentual no prazo`, cats: r.buckets.map((b) => b.rotulo),
        barras: [{ nome: 'No prazo', cls: 'g-neutro', dados: r.buckets.map((b) => b.ok) }, { nome: 'Atrasadas', cls: 'g-crit', dados: r.buckets.map((b) => b.atr) }],
        linha: { nome: '% no prazo', dados: r.buckets.map((b) => b.pct) },
        dica: (i) => { const b = r.buckets[i]; return dicaLinhas(b.titulo, [['var(--g-neutro-a)', 'No prazo', nf(b.ok)], ['var(--critico)', 'Atrasadas', nf(b.atr)], ['', '% no prazo', b.pct == null ? '—' : `${nf(b.pct, 1)}%`]]); },
        clique: (i) => { const b = r.buckets[i]; abrir({ t: 'lista', titulo: `${b.titulo} · ${plural(b.ok + b.atr, 'ordem', 'ordens')}`, lista: b.ordens }); } });
      const mot = r.motivos;
      grafico(el('motivos'), { tipo: 'barrasH', titulo: 'Atrasos por motivo', cats: mot.map((m) => m.nome), series: [{ nome: 'Atrasos', cls: 'g-neutro-h', dados: mot.map((m) => m.n) }],
        rotulo: (i) => { const dlt = mot[i].n - mot[i].ant; return `${nf(mot[i].n)}${dlt ? ` <tspan class="${dlt > 0 ? 'g-mais' : 'g-menos'}">${dlt > 0 ? '+' : '−'}${nf(Math.abs(dlt))}</tspan>` : ''}`; },
        dica: (i) => dicaLinhas(mot[i].nome, [['', 'Atrasos no período', nf(mot[i].n)], ['', `${P} dias antes`, nf(mot[i].ant)]]),
        clique: (i) => abrir({ t: 'lista', titulo: `${mot[i].nome} · ${nf(mot[i].n)}`, lista: r.cur.atrasadas.filter((o) => o.motivo === mot[i].i), como: `Ordens atrasadas nos últimos ${P} dias com o motivo ${mot[i].nome.toLowerCase()}.` }) });
      montarAbertoDim(el('carteira'), 'ordens');
    } else if (st.sub === 'explorar') {
      const tema = TEMAS.find((t) => t.id === st.tema), td = DADOS.temas[tema.id], fl = td.fluxo.filter((_, i) => st.area < 0 || i === st.area);
      const entr = DADOS.semanas.map((_, w) => soma(fl, (f) => f.ent[w])), sai = DADOS.semanas.map((_, w) => soma(fl, (f) => f.sai[w]));
      grafico(el('fluxo'), { tipo: 'linhas', titulo: `Entradas e saídas por semana de ${tema.nome.toLowerCase()}`, cats: DADOS.semanas.map((s) => s.rotulo),
        series: [{ nome: 'Entradas', dados: entr, cls: 'forte' }, { nome: 'Saídas', dados: sai, cls: 'fraca' }],
        dica: (i) => { const s = DADOS.semanas[i], dif = entr[i] - sai[i]; return dicaLinhas(`${s.rotulo} · ${dataCurta(s.ini)} a ${dataCurta(s.fim)}`, [['var(--g-linha)', 'Entradas', nf(entr[i])], ['var(--g-linha-2)', 'Saídas', nf(sai[i])], ['', 'Saldo', `${dif > 0 ? '+' : dif < 0 ? '−' : ''}${nf(Math.abs(dif))}`]]); } });
      const c = resumoCarteira(tema.id), FX = [['0–7', 0, 7], ['8–15', 8, 15], ['16–30', 16, 30], ['31–60', 31, 60], ['> 60', 61, 1e9]];
      const fx = FX.map(([n, a, b]) => ({ nome: n, l: c.itens.filter((x) => x.aging >= a && x.aging <= b) }));
      grafico(el('aging'), { tipo: 'colunas', titulo: 'Itens em aberto por faixa de aging, em dias', cats: fx.map((f) => f.nome), rotulos: true,
        series: [{ nome: 'Itens', dados: fx.map((f) => f.l.length), cls: (i) => (i >= 3 ? 'g-crit' : i === 2 ? 'g-alerta' : 'g-neutro') }],
        dica: (i) => dicaLinhas(`Aging de ${fx[i].nome} dias`, [['', unidTema(tema, 2).replace(/^./, (x) => x.toUpperCase()), nf(fx[i].l.length)], ['', 'Críticos', nf(fx[i].l.filter((x) => x.critico).length)]]),
        clique: (i) => abrir({ t: 'carteira', titulo: `Aging de ${fx[i].nome} dias · ${nf(fx[i].l.length)}`, lista: [...fx[i].l].sort((a, b) => b.aging - a.aging), tema: tema.id }) });
      montarAbertoDim(el('aberto-dim'), tema.id);
    } else if (st.sub === 'desempenho') {
      const ar = desempenhoAreas(), ord = [...ar].sort((a, b) => b[st.ordenar] - a[st.ordenar]), dest = st.area >= 0 ? AREAS[st.area].nome : null;
      const k = st.ordenar, rotK = k === 'indice' ? 'Índice' : PILARES.find((p) => p[0] === k)[1];
      grafico(el('indice'), { tipo: 'barrasH', titulo: `${rotK} de desempenho por área`, cats: ord.map((a) => a.nome), max: 100, eixo: true, destaque: dest,
        series: [{ nome: rotK, cls: 'g-neutro-h', dados: ord.map((a) => a[k]) }], rotulo: (i) => nf(ord[i][k], 1),
        dica: (i) => dicaLinhas(ord[i].nome, [['', 'Índice', nf(ord[i].indice, 1)], ...PILARES.map(([pk, pn, , c]) => [`var(--${c})`, pn, nf(ord[i][pk], 1)])]),
        clique: (i) => abrir({ t: 'area', a: ord[i] }) });
      grafico(el('pilares'), { tipo: 'colunas', titulo: 'Os quatro pilares por área', cats: ord.map((a) => AREAS[a.i].id), max: 100, passo: 20, destaque: dest ? AREAS[st.area].id : null,
        series: PILARES.map(([pk, pn, cls]) => ({ nome: pn, cls, dados: ord.map((a) => a[pk]) })),
        dica: (i) => dicaLinhas(ord[i].nome, PILARES.map(([pk, pn, , c]) => [`var(--${c})`, pn, nf(ord[i][pk], 1)])),
        clique: (i) => abrir({ t: 'area', a: ord[i] }) });
    }
  }
  function montarAbertoDim(el, temaId) {
    if (!el) return;
    const tema = TEMAS.find((t) => t.id === temaId), c = resumoCarteira(temaId);
    const linhas = dimensao().map((x) => { const l = c.itens.filter(x.filtro); return { nome: x.nome, l, crit: l.filter((i) => i.critico) }; }).sort((a, b) => b.l.length - a.l.length);
    grafico(el, { tipo: 'barrasH', titulo: `${tema.nome} em aberto: críticos e demais`, cats: linhas.map((x) => x.nome), semTrilho: true,
      series: [{ nome: 'Críticos', cls: 'g-crit', dados: linhas.map((x) => x.crit.length) }, { nome: 'Demais', cls: 'g-cinza', dados: linhas.map((x) => x.l.length - x.crit.length) }],
      rotulo: (i) => `${nf(linhas[i].l.length)} <tspan class="g-mais">${nf(linhas[i].crit.length)} crít.</tspan>`,
      dica: (i) => dicaLinhas(linhas[i].nome, [['var(--critico)', 'Críticos', nf(linhas[i].crit.length)], ['var(--neutro)', 'Demais em aberto', nf(linhas[i].l.length - linhas[i].crit.length)], ['', 'Total', nf(linhas[i].l.length)]]),
      clique: (i) => abrir({ t: 'carteira', titulo: `${linhas[i].nome} · ${nf(linhas[i].l.length)} em aberto`, lista: [...linhas[i].l].sort((a, b) => b.critico - a.critico || b.aging - a.aging), tema: temaId }) });
  }

  /* ---------- Gaveta de detalhes em camadas ---------- */
  const pilha = [];
  let focoAntes = null;
  const rotuloCamada = (x) => ({ lista: x.titulo, carteira: x.titulo, ordem: x.r && x.r.id, item: x.r && x.r.id, projeto: x.p && x.p.numero, fontes: 'Saúde dos dados', area: x.a && x.a.nome }[x.t] || 'Detalhe');
  function abrir(item) {
    if (!gaveta.classList.contains('aberta')) { pilha.length = 0; focoAntes = document.activeElement; }
    // listas de ordens chegam em ordem de data: na gaveta, as mais recentes primeiro (salvo quando a ordem é o assunto)
    const camada = { ...item, lim: 40 };
    if (camada.t === 'lista' && !camada.ordenada) camada.lista = [...camada.lista].sort((a, b) => b.data - a.data || (a.id < b.id ? 1 : -1));
    pilha.push(camada);
    pintarGaveta(1);
  }
  function pintarGaveta(dir) {
    const atual = pilha[pilha.length - 1];
    por(trilha, pilha.map((x, i) => (i === pilha.length - 1 ? `<b aria-current="page">${esc(rotuloCamada(x))}</b>` : `<button type="button" data-nivel="${i}">${esc(rotuloCamada(x))}</button><span aria-hidden="true">/</span>`)).join(''));
    por(corpoGaveta, `<div class="${dir > 0 ? 'empurra' : dir < 0 ? 'recua' : ''}">${CAMADAS[atual.t](atual)}</div>`);
    corpoGaveta.scrollTop = 0;
    if (!gaveta.classList.contains('aberta')) {
      // visível já neste quadro (sem esperar a transição de visibility), para o foco poder entrar
      veu.hidden = false; gaveta.style.visibility = 'visible'; gaveta.classList.add('aberta'); gaveta.setAttribute('aria-hidden', 'false');
      raiz.setAttribute('inert', ''); document.addEventListener('keydown', teclaGaveta, true);
    }
    const h = corpoGaveta.querySelector('h2');
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
  function fecharGaveta() {
    if (!gaveta.classList.contains('aberta')) return;
    gaveta.classList.remove('aberta'); gaveta.style.visibility = ''; gaveta.setAttribute('aria-hidden', 'true'); veu.hidden = true;
    raiz.removeAttribute('inert'); document.removeEventListener('keydown', teclaGaveta, true);
    pilha.length = 0;
    if (focoAntes && focoAntes.isConnected) focoAntes.focus({ preventScroll: true });
  }
  function teclaGaveta(e) {
    if (e.key === 'Escape') { e.preventDefault(); if (pilha.length > 1) { pilha.pop(); pintarGaveta(-1); } else fecharGaveta(); return; }
    if (e.key !== 'Tab') return;
    const foc = Array.from(gaveta.querySelectorAll('button, [href], input, select, [tabindex]:not([tabindex="-1"])')).filter((n) => n.offsetParent !== null);
    if (!foc.length) return;
    const pri = foc[0], ult = foc[foc.length - 1];
    if (e.shiftKey && (document.activeElement === pri || !gaveta.contains(document.activeElement))) { e.preventDefault(); ult.focus(); }
    else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); pri.focus(); }
  }
  const secao = (titulo, corpo, direita = '', i = 0) => `<section class="d-sec" data-st="--i:${i}"><div class="rotulo-caps"><span>${esc(titulo)}</span>${direita ? `<span>${direita}</span>` : ''}</div>${corpo}</section>`;
  const quebraHTML = (titulo, itens, total, i) => {
    const max = Math.max(1, ...itens.map((x) => x.n));
    return secao(titulo, `<div class="quebra">${itens.filter((x) => x.n).map((x) => `<div class="q-linha"><span>${esc(x.nome)}</span><b>${nf(x.n)}</b><i data-st="width:${(x.n / max * 100).toFixed(1)}%"></i></div>`).join('') || '<p class="vazio">Sem registros.</p>'}</div>`, total ? `${nf(total)}` : '', i);
  };
  const listaRegistros = (atual, cols) => {
    const vis = atual.lista.slice(0, atual.lim);
    return `${tabelaHTML(vis, cols, { livre: true, legenda: atual.titulo })}${atual.lista.length > vis.length ? `<div class="tb-mais"><button type="button" class="botao" data-gaveta="mais">Mostrar mais ${nf(Math.min(40, atual.lista.length - vis.length))} de ${nf(atual.lista.length - vis.length)}</button></div>` : ''}`;
  };
  const CAMADAS = {
    lista(x) {
      const l = x.lista, atr = l.filter((o) => o.atrasada);
      const porArea = AREAS.map((a, i) => ({ nome: a.nome, n: l.filter((o) => o.area === i).length }));
      const porMot = MOTIVOS.map((m, i) => ({ nome: m.nome, n: l.filter((o) => o.motivo === i).length }));
      return `<header class="d-cab"><span class="rotulo-caps">Ordens de serviço · ${esc(rotuloEscopo())}</span><h2 id="o-gaveta-titulo">${esc(x.titulo)}</h2>
          <p class="d-como">${esc(x.como || 'Registros que formam este número. Clique numa linha para ver a ordem e a origem do dado.')}</p></header>
        <div class="mapa"><div><span>Registros</span><b>${nf(l.length)}</b></div><div><span>No prazo</span><b>${nf(l.length - atr.length)}</b></div><div><span>Atrasadas</span><b>${nf(atr.length)}</b></div><div><span>Atraso médio</span><b>${nf(media(atr, (o) => o.atraso), 1)} d</b></div></div>
        <div class="quebras">${quebraHTML('Por área', porArea.sort((a, b) => b.n - a.n), 0, 1)}${atr.length ? quebraHTML('Por motivo do atraso', porMot.sort((a, b) => b.n - a.n), 0, 2) : ''}</div>
        ${secao('Registros', listaRegistros(x, COLS_ORDEM), `${nf(l.length)}`, 3)}
        <p class="d-como" data-st="margin-top:14px">Fonte: ERP · ordens de serviço, exportação de ${dataBR(HOJE)} às 06:04. Dados fictícios.</p>`;
    },
    carteira(x) {
      const l = x.lista, crit = l.filter((i) => i.critico), tema = TEMAS.find((t) => t.id === x.tema);
      return `<header class="d-cab"><span class="rotulo-caps">${esc(tema.nome)} · em aberto</span><h2 id="o-gaveta-titulo">${esc(x.titulo)}</h2>
          <p class="d-como">Itens ainda abertos na base de ${dataBR(HOJE)}. Crítico é o item que já passou do prazo da etapa; aging é a idade desde a abertura.</p></header>
        <div class="mapa"><div><span>Em aberto</span><b>${nf(l.length)}</b></div><div><span>Críticos</span><b>${nf(crit.length)}</b></div><div><span>Aging médio</span><b>${nf(media(l, (i) => i.aging), 1)} d</b></div><div><span>Mais antigo</span><b>${nf(Math.max(0, ...l.map((i) => i.aging)))} d</b></div></div>
        <div class="quebras">${quebraHTML('Por área', AREAS.map((a, i) => ({ nome: a.nome, n: l.filter((o) => o.area === i).length })).sort((a, b) => b.n - a.n), 0, 1)}${quebraHTML('Por etapa', ETAPAS.map((e) => ({ nome: e, n: l.filter((o) => o.etapa === e).length })).sort((a, b) => b.n - a.n), 0, 2)}</div>
        ${secao('Registros', listaRegistros(x, COLS_ITEM), `${nf(l.length)}`, 3)}
        <p class="d-como" data-st="margin-top:14px">Fonte: ${esc(tema.fonte)}, exportação de ${dataBR(HOJE)} às 06:04. Dados fictícios.</p>`;
    },
    ordem({ r }) {
      const a = AREAS[r.area];
      return `<header class="d-cab"><span class="rotulo-caps">Ordem de serviço <span class="ponto-status ${r.atrasada ? 'crit' : 'ok'}" aria-hidden="true"></span>${r.atrasada ? 'concluída com atraso' : 'concluída no prazo'}</span><h2 id="o-gaveta-titulo">${esc(r.id)} · ${esc(r.ref)}</h2></header>
        ${r.atrasada ? `<div class="d-valor">${nf(r.atraso)}<small>${r.atraso === 1 ? 'dia de atraso' : 'dias de atraso'}</small></div>` : ''}
        ${secao('Registro', `<dl class="pares"><dt>Área</dt><dd>${esc(a.nome)}</dd><dt>Referência</dt><dd>${esc(r.ref)}</dd><dt>Turno</dt><dd>${r.turno}º turno</dd><dt>Abertura</dt><dd>${dataBR(r.abertura)}</dd><dt>Prazo</dt><dd>${dataBR(r.prazo)}</dd><dt>Conclusão</dt><dd>${dataBR(r.data)} (${DIAS_SEM_LONGO[r.dow]})</dd><dt>Motivo do atraso</dt><dd>${r.motivo >= 0 ? esc(MOTIVOS[r.motivo].nome) : '—'}</dd><dt>Responsável</dt><dd>Coord. de ${esc(a.nome)}</dd></dl>`, '', 1)}
        ${secao('Origem do dado', `<ol class="linha-tempo"><li><time>${dataBR(r.abertura)}</time>Ordem aberta no ERP</li><li><time>${dataBR(r.prazo)}</time>Prazo combinado com o cliente interno</li><li><time>${dataBR(r.data)}</time>Conclusão apontada pela equipe</li><li><time>${dataBR(addDias(r.data, 1))} · 06:04</time>Exportação automática do ERP (ordens de serviço) lida pelo Órbita, conferida contra o total do dia</li></ol>`, '', 2)}
        <p class="d-como" data-st="margin-top:14px">Rastreabilidade: cada indicador do painel soma registros como este. Dados fictícios.</p>`;
    },
    item({ r }) {
      const a = AREAS[r.area], tema = TEMAS.find((t) => t.id === r.tema);
      return `<header class="d-cab"><span class="rotulo-caps">${esc(tema.nome)} <span class="ponto-status ${r.critico ? 'crit' : 'ok'}" aria-hidden="true"></span>${r.critico ? 'crítico' : 'no prazo'}</span><h2 id="o-gaveta-titulo">${esc(r.id)} · ${esc(r.ref)}</h2></header>
        <div class="d-valor">${nf(r.aging)}<small>${r.aging === 1 ? 'dia em aberto' : 'dias em aberto'}</small></div>
        ${secao('Registro', `<dl class="pares"><dt>Área</dt><dd>${esc(a.nome)}</dd><dt>Referência</dt><dd>${esc(r.ref)}</dd><dt>Etapa</dt><dd>${esc(r.etapa)}</dd><dt>Aberto em</dt><dd>${dataBR(r.abertura)}</dd><dt>Prazo da etapa</dt><dd>${nf(r.prazo)} dias${r.critico ? ` (passou ${plural(r.aging - r.prazo, 'dia', 'dias')})` : ''}</dd><dt>Motivo provável</dt><dd>${r.motivo >= 0 ? esc(MOTIVOS[r.motivo].nome) : '—'}</dd><dt>Responsável</dt><dd>Coord. de ${esc(a.nome)}</dd></dl>`, '', 1)}
        ${secao('Origem do dado', `<ol class="linha-tempo"><li><time>${dataBR(r.abertura)}</time>Registro aberto (${esc(tema.fonte)})</li><li><time>${dataBR(HOJE)} · 06:04</time>Lido pelo Órbita na exportação do dia</li></ol>`, '', 2)}`;
    },
    projeto({ p }) {
      return `<header class="d-cab"><span class="rotulo-caps"><span class="mono">${esc(p.numero)}</span> · ${esc(p.tipo)} · ${esc(p.area)}</span><h2 id="o-gaveta-titulo">${esc(p.titulo)}</h2></header>
        <div class="mapa"><div><span>Situação</span><b class="txt"><i class="ponto-status" data-st="background:${COR_SIT[p.situacao]}" aria-hidden="true"></i>${esc(p.situacao)}</b></div><div><span>Estágio</span><b class="txt">${esc(p.estagio)}</b></div><div><span>Fim previsto</span><b class="txt">${p.fim_previsto ? dataBR(p.fim_previsto) : 'sem prazo'}</b></div><div><span>Atingimento</span><b>${nf(p.atingimento)}%</b></div></div>
        ${secao('Metas', p.metasLista.map((m) => { const v = (x) => `${nf(x, x % 1 ? 1 : 0)} ${esc(m.unid)}`; return `<div class="pj-meta"><div class="pj-meta-t">${esc(m.nome)}</div><div class="pj-meta-v"><span>inicial <b>${v(m.inicial)}</b></span><span>atual <b>${v(m.atual)}</b></span><span>alvo <b>${v(m.alvo)}</b></span><span class="mono">${nf(m.prog)}%</span></div><div class="pj-barra"><i class="${m.prog >= 70 ? 'ok' : m.prog >= 35 ? 'warn' : ''}" data-st="width:${m.prog}%"></i></div></div>`; }).join(''), `${p.metas}`, 1)}
        ${secao('Projeto', `<dl class="pares"><dt>Líder</dt><dd>${esc(p.lider)}</dd><dt>Início</dt><dd>${dataBR(p.inicio)}</dd><dt>Prazo</dt><dd>${esc(textoPrazo(p))}</dd><dt>Área</dt><dd>${esc(p.area)}</dd></dl>`, '', 2)}
        <p class="d-como" data-st="margin-top:14px">Fonte: planilha de portfólio com metas, lida pelo Órbita em ${dataBR(HOJE)}. Dados fictícios.</p>`;
    },
    fontes() {
      const f = DADOS.fontes, atr = f.filter((x) => x.atraso);
      return `<header class="d-cab"><span class="rotulo-caps">Ajustes · Saúde dos dados</span><h2 id="o-gaveta-titulo">Fontes da base de ${dataBR(HOJE)}</h2>
          <p class="d-como">Antes de publicar, o Órbita confere cada exportação: se chegou, se é do dia, se o número de linhas está no padrão e se as colunas obrigatórias vieram. Com erro crítico, o painel anterior continua no ar.</p></header>
        <div class="mapa"><div><span>Fontes</span><b>${nf(f.length)}</b></div><div><span>Atualizadas</span><b>${nf(f.length - atr.length)}</b></div><div><span>Com atraso</span><b>${nf(atr.length)}</b></div><div><span>Linhas lidas</span><b>${nf(soma(f, (x) => x.linhas))}</b></div></div>
        ${secao('Fontes', `<div class="tb-caixa livre"><table><thead><tr><th>Fonte</th><th>Tipo</th><th class="d">Linhas</th><th class="d">Chegou</th></tr></thead><tbody>${[...f].sort((a, b) => b.atraso - a.atraso).map((x) => `<tr><td><span class="ponto-status ${x.atraso ? 'warn' : 'ok'}" data-st="margin-right:8px"></span>${esc(x.nome)}</td><td>${esc(x.tipo)}</td><td class="d">${nf(x.linhas)}</td><td class="d${x.atraso ? ' morno' : ''}">${x.atraso ? `${dataCurta(addDias(HOJE, -1))} · 1 d` : `hoje ${x.hora}`}</td></tr>`).join('')}</tbody></table></div>`, `${nf(f.length)}`, 1)}`;
    },
    area(x) {
      const a = x.a;
      if (!x.lista) x.lista = DADOS.temas.ordens.itens.filter((it) => it.area === a.i).sort((p, q) => q.critico - p.critico || q.aging - p.aging);
      return `<header class="d-cab"><span class="rotulo-caps">Desempenho · área</span><h2 id="o-gaveta-titulo">${esc(a.nome)}</h2></header>
        <div class="d-valor">${nf(a.indice, 1)}<small>índice de 0 a 100</small></div>
        <div class="mapa">${PILARES.map(([k, n]) => `<div><span>${n}</span><b>${nf(a[k], 1)}</b></div>`).join('')}</div>
        ${secao('Como cada pilar é calculado', `<dl class="pares"><dt>Eficiência</dt><dd>${nf(a.eficiencia, 1)}% das ordens dos últimos 90 dias concluídas no prazo</dd><dt>Controle</dt><dd>${nf(a.controle, 1)}% da carteira fora do crítico (${nf(a.criticos)} de ${nf(a.aberto)} itens críticos)</dd><dt>Fluxo</dt><dd>saídas ÷ entradas nas últimas 4 semanas, limitado a 100</dd><dt>Aging</dt><dd>carteira com ${nf(a.agingMedio, 1)} dias de idade média; cada dia acima de 3 tira 3,2 pontos</dd></dl>`, '', 1)}
        ${secao('Itens em aberto', listaRegistros(x, COLS_ITEM), `${nf(x.lista.length)}`, 2)}`;
    },
  };

  /* ---------- Casca: trilho, topo, subabas ---------- */
  const telaCheia = Boolean(document.fullscreenEnabled && raiz.requestFullscreen);
  function cascaHTML() {
    const fOk = DADOS.fontes.filter((f) => !f.atraso).length;
    return `<svg width="0" height="0" data-st="position:absolute" aria-hidden="true" focusable="false"><defs>
        <linearGradient id="og-neutro-v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="og-a"/><stop offset="1" class="og-b"/></linearGradient>
        <linearGradient id="og-neutro-h" x1="1" y1="0" x2="0" y2="0"><stop offset="0" class="og-a"/><stop offset="1" class="og-b"/></linearGradient></defs></svg>
      <aside class="o-trilho" aria-label="Menu do Órbita"><div class="o-trilho-in">
        <div class="o-marca"><svg viewBox="0 0 28 28" fill="none" aria-hidden="true"><circle cx="14" cy="14" r="3" data-st="fill:var(--texto)"/><ellipse cx="14" cy="14" rx="12" ry="4.6" data-st="stroke:var(--texto-2)" stroke-width="1" transform="rotate(-24 14 14)"/></svg><div><b>Órbita</b><span>Central Executiva</span></div></div>
        <nav class="o-nav" aria-label="Hubs"><span class="o-nav-ind" aria-hidden="true"></span>${HUBS.map(([k, r, subs]) => `<button type="button" id="orb-nav-${k}" data-hub="${k}">${ICONE[k]}${r}${subs.length > 1 ? `<em>${subs.length}</em>` : ''}</button>`).join('')}</nav>
        <div class="o-trilho-pe"><span>versão <b>3.0</b></span><span>base <b>${dataBR(HOJE)}</b></span><button type="button" class="o-pulso" data-fontes><i class="ponto-status vivo warn" aria-hidden="true"></i>${fOk} de ${DADOS.fontes.length} fontes</button><span>dados <b>fictícios</b></span></div>
      </div></aside>
      <div class="o-palco">
        <header class="o-topo"><div class="o-migalhas" data-migalhas></div>
          <div class="o-topo-acoes">
            <label class="campo"><span>Área</span><select data-area><option value="-1">Todas as áreas</option>${AREAS.map((a, i) => `<option value="${i}">${esc(a.nome)}</option>`).join('')}</select></label>
            <label class="campo"><span>Período</span><select data-periodo><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option></select></label>
            ${telaCheia ? `<button type="button" class="botao primario" data-tela-cheia>${ICONE.play}<span>Apresentar</span></button>` : ''}
          </div></header>
        <nav class="o-subabas" aria-label="Telas"></nav>
        <div class="o-vista" role="region" aria-label="Tela do Órbita"></div>
      </div>`;
  }
  let indAnt = null, tintaAnt = null, galaxia = null;
  function moverInd(animar) {
    const ind = $('.o-nav-ind'), on = $('.o-nav button[aria-current]');
    if (!ind || !on) return;
    const y = on.offsetTop, h = on.offsetHeight;
    if (!animar || !mov()) ind.style.transition = 'none';
    ind.style.height = `${h}px`; ind.style.transform = `translateY(${y}px)`;
    void ind.offsetWidth; ind.style.transition = ''; indAnt = y;
  }
  function moverTinta(animar) {
    const t = $('.o-tinta'), on = $('.o-subabas button[aria-current]');
    if (!t || !on) return;
    if (tintaAnt && animar && mov()) { t.style.transition = 'none'; t.style.left = `${tintaAnt.l}px`; t.style.width = `${tintaAnt.w}px`; void t.offsetWidth; t.style.transition = ''; }
    else t.style.transition = 'none';
    tintaAnt = { l: on.offsetLeft, w: on.offsetWidth };
    t.style.left = `${tintaAnt.l}px`; t.style.width = `${tintaAnt.w}px`;
    if (!animar || !mov()) { void t.offsetWidth; t.style.transition = ''; }
  }
  function pintarCasca(animar) {
    const hub = HUBS.find((h) => h[0] === st.hub), sub = hub[2].find((s) => s[0] === st.sub);
    $$('.o-nav button').forEach((b) => { if (b.dataset.hub === st.hub) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('[data-migalhas]').innerHTML = `<span>${esc(hub[1])}</span><span aria-hidden="true">/</span><b>${esc(sub[1])}</b>`;
    $('.o-subabas').innerHTML = hub[2].map(([k, r]) => `<button type="button" data-sub="${k}"${k === st.sub ? ' aria-current="page"' : ''}>${esc(r)}</button>`).join('') + '<span class="o-tinta" aria-hidden="true"></span>';
    const sel = $('[data-periodo]');
    sel.value = String(st.periodo); sel.disabled = st.hub !== 'daily';
    sel.closest('.campo').title = sel.disabled ? 'O período vale para Daily Operations' : '';
    $('[data-area]').value = String(st.area);
    moverInd(animar); moverTinta(animar);
  }
  function render(animar = true) {
    limparGraficos();
    if (galaxia) { galaxia.destruir(); galaxia = null; }
    acoes.clear(); nAcao = 0; contadorEntrada = 0;
    pintarCasca(animar);
    const v = $('.o-vista');
    por(v, VISOES[`${st.hub}/${st.sub}`]());
    if (!animar || !mov()) $$('.revela', v).forEach((e) => e.classList.remove('revela'));
    montarGraficos();
    const host = $('[data-galaxia]', v);
    if (host && window.OrbGalaxia) galaxia = window.OrbGalaxia.montar(host, { dados: dadosGalaxia, abrirProjeto: (r) => abrir({ t: 'projeto', p: r }), aviso: anunciar });
    else if (host) por(host, '<p class="gx-estatico">A galáxia não carregou. Recarregue a página para tentar de novo.</p>');
    if (animar && mov()) $$('[data-valor]', v).forEach(contar);
  }
  function contar(el) {
    const fim = Number(el.dataset.valor), f = el.dataset.fmt;
    if (!Number.isFinite(fim)) return;
    const t0 = performance.now(), dur = 850;
    const passo = (t) => {
      if (!el.isConnected) return;
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(fim * e, f);
      if (p < 1) requestAnimationFrame(passo); else el.textContent = fmt(fim, f);
    };
    requestAnimationFrame(passo);
  }
  // troca de tela: se o topo do quadro já passou, volta até ele (a vista nova começa do início)
  function trazerAoTopo() {
    const r = raiz.getBoundingClientRect(), header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 68;
    if (document.fullscreenElement === raiz) { raiz.scrollTop = 0; return; }
    if (r.top < header) window.scrollTo({ top: window.scrollY + r.top - header - 12, behavior: 'auto' });
  }
  function ir(hub, sub) {
    const h = HUBS.find((x) => x[0] === hub);
    if (!h) return;
    st.hub = hub; st.sub = sub && h[2].some((s) => s[0] === sub) ? sub : h[2][0][0];
    trazerAoTopo();
    render(true);
    const hubN = h[1], subN = h[2].find((s) => s[0] === st.sub)[1];
    anunciar(`${hubN}, ${subN}`);
  }

  /* ---------- Eventos ---------- */
  raiz.addEventListener('click', (e) => {
    const t = e.target;
    const hub = t.closest('[data-hub]');
    if (hub) { if (hub.dataset.hub !== st.hub) ir(hub.dataset.hub); return; }
    const sub = t.closest('[data-sub]');
    if (sub) { if (sub.dataset.sub !== st.sub) ir(st.hub, sub.dataset.sub); return; }
    if (t.closest('[data-fontes]')) { abrir({ t: 'fontes' }); return; }
    if (t.closest('[data-tela-cheia]')) { alternarTelaCheia(); return; }
    const mod = t.closest('[data-ir-modulo]');
    if (mod) { const alvo = document.getElementById(mod.dataset.irModulo); if (alvo) alvo.scrollIntoView({ behavior: mov() ? 'smooth' : 'auto', block: 'start' }); return; }
    const tema = t.closest('[data-tema]');
    if (tema) { st.tema = tema.dataset.tema; render(false); $(`[data-tema="${st.tema}"]`).focus({ preventScroll: true }); return; }
    const ordenar = t.closest('[data-ordenar]');
    if (ordenar) { st.ordenar = ordenar.dataset.ordenar; render(false); $(`[data-ordenar="${st.ordenar}"]`).focus({ preventScroll: true }); return; }
    const pjMais = t.closest('[data-pj-mais]');
    if (pjMais) { const e2 = pjMais.dataset.pjMais; st.pjLim[e2] = (st.pjLim[e2] || 6) + 12; render(false); return; }
    const regF = t.closest('[data-reg-filtro]');
    if (regF) { st.reg.filtro = regF.dataset.regFiltro; st.reg.lim = 25; pintarRegistros(`[data-reg-filtro="${st.reg.filtro}"]`); return; }
    const ordena = t.closest('[data-ordena]');
    if (ordena) { const c = ordena.dataset.ordena; st.reg.dir = st.reg.col === c ? -st.reg.dir : (c === 'data' || c === 'atraso' ? -1 : 1); st.reg.col = c; pintarRegistros(`[data-ordena="${c}"]`); return; }
    if (t.closest('[data-reg-mais]')) { st.reg.lim += 25; pintarRegistros(null, true); return; }
    if (t.closest('[data-reg-csv]')) { exportarCSV(); return; }
    const a = t.closest('[data-acao]');
    if (a && acoes.has(a.dataset.acao)) { dica.esconder(); acoes.get(a.dataset.acao)(); }
  });
  raiz.addEventListener('keydown', (e) => {
    const tr = e.target.closest && e.target.closest('tr[data-acao]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tr.click(); return; }
    const plotEl = e.target.closest && e.target.closest('.plot');
    if (plotEl && graficos.has(plotEl)) {
      const g = graficos.get(plotEl), n = g.geo ? g.geo.n : 0;
      if (!n) return;
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault();
        const atual = g.idx == null ? -1 : g.idx;
        const prox = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : clamp(atual + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1), 0, n - 1);
        realcar(plotEl, atual < 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ? n - 1 : prox, true, true);
      } else if ((e.key === 'Enter' || e.key === ' ') && g.idx != null && g.cfg.clique) { e.preventDefault(); g.cfg.clique(g.idx); }
      else if (e.key === 'Escape') realcar(plotEl, null);
    }
  });
  raiz.addEventListener('focusout', (e) => { const p = e.target.closest && e.target.closest('.plot'); if (p && graficos.has(p)) realcar(p, null); });
  raiz.addEventListener('pointermove', (e) => {
    const luz = e.target.closest && e.target.closest('.luz');
    if (luz && ponteiroFino.matches && mov()) { const r = luz.getBoundingClientRect(); luz.style.setProperty('--mx', `${e.clientX - r.left}px`); luz.style.setProperty('--my', `${e.clientY - r.top}px`); }
    const p = e.target.closest && e.target.closest('.plot');
    if (!p || !graficos.has(p)) return;
    const i = indicePonto(p, e), g = graficos.get(p);
    if (i == null) { if (g.idx != null) realcar(p, null); return; }
    if (e.pointerType !== 'mouse' && i === g.idx) return;
    realcar(p, i, true);
    if (e.pointerType === 'mouse') { const html = g.cfg.dica && g.cfg.dica(i); if (html) dica.mostrar(html, e.clientX, e.clientY); }
    p.style.cursor = g.cfg.clique ? 'pointer' : 'default';
  });
  raiz.addEventListener('pointerleave', () => { graficos.forEach((g, el) => { if (g.idx != null) realcar(el, null); }); dica.esconder(); });
  raiz.addEventListener('pointerout', (e) => { const p = e.target.closest && e.target.closest('.plot'); if (p && !p.contains(e.relatedTarget) && graficos.has(p)) realcar(p, null); });
  raiz.addEventListener('click', (e) => {
    const p = e.target.closest && e.target.closest('.plot');
    if (!p || !graficos.has(p)) return;
    const g = graficos.get(p), i = indicePonto(p, e);
    if (i != null && g.cfg.clique) { dica.esconder(); g.cfg.clique(i); }
  });
  raiz.addEventListener('change', (e) => {
    if (e.target.matches('[data-area]')) { st.area = Number(e.target.value); st.reg.lim = 25; st.pjLim = {}; render(false); anunciar(`Área: ${rotuloEscopo()}`); }
    else if (e.target.matches('[data-periodo]')) { st.periodo = Number(e.target.value); st.reg.lim = 25; render(false); anunciar(`Período: últimos ${st.periodo} dias`); }
  });
  let buscaT = 0;
  raiz.addEventListener('input', (e) => {
    if (!e.target.matches('#o-busca')) return;
    window.clearTimeout(buscaT);
    buscaT = window.setTimeout(() => { st.reg.busca = e.target.value; st.reg.lim = 25; pintarRegistros('#o-busca'); }, 140);
  });
  function pintarRegistros(focar, animar = false) {
    const box = $('[data-registros]');
    if (!box) return;
    const busca = $('#o-busca'), selIni = busca ? busca.selectionStart : null;
    por(box, registrosHTML(resumoEntregas(), animar));
    if (focar) {
      const n = $(focar, box);
      if (n) { n.focus({ preventScroll: true }); if (focar === '#o-busca' && selIni != null) n.setSelectionRange(selIni, selIni); }
    }
  }
  function exportarCSV() {
    const l = registrosFiltrados(resumoEntregas());
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const linhas = [['Ordem', 'Concluída', 'Prazo', 'Área', 'Referência', 'Motivo do atraso', 'Dias de atraso'].map(q).join(';'),
      ...l.map((o) => [o.id, dataBR(o.data), dataBR(o.prazo), AREAS[o.area].nome, o.ref, o.motivo >= 0 ? MOTIVOS[o.motivo].nome : '', o.atraso].map(q).join(';'))];
    const blob = new Blob([`﻿${linhas.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'orbita-demo-registros.csv';
    document.body.append(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    aviso(`${plural(l.length, 'registro exportado', 'registros exportados')} (dados fictícios)`);
  }
  // gaveta: camadas, mais registros e fechar
  portal.addEventListener('click', (e) => {
    const t = e.target;
    if (t === veu) { fecharGaveta(); return; }
    if (t.closest('[data-gaveta="fechar"]')) { fecharGaveta(); return; }
    const nivel = t.closest('[data-nivel]');
    if (nivel) { pilha.length = Number(nivel.dataset.nivel) + 1; pintarGaveta(-1); return; }
    if (t.closest('[data-gaveta="mais"]')) {
      const atual = pilha[pilha.length - 1], y = corpoGaveta.scrollTop;
      atual.lim += 40; pintarGaveta(0); corpoGaveta.scrollTop = y;
      const linhas = corpoGaveta.querySelectorAll('tbody tr');
      if (linhas[atual.lim - 40]) linhas[atual.lim - 40].focus({ preventScroll: true });
      return;
    }
    const a = t.closest('[data-acao]');
    if (a && acoes.has(a.dataset.acao)) acoes.get(a.dataset.acao)();
  });
  portal.addEventListener('keydown', (e) => {
    const tr = e.target.closest && e.target.closest('tr[data-acao]');
    if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tr.click(); }
  });
  // tela cheia: a gaveta e a dica vão junto (só o elemento em tela cheia aparece)
  function alternarTelaCheia() {
    if (document.fullscreenElement === raiz) document.exitFullscreen().catch(() => {});
    else raiz.requestFullscreen().catch(() => aviso('O navegador não permitiu a tela cheia.'));
  }
  document.addEventListener('fullscreenchange', () => {
    const cheia = document.fullscreenElement === raiz, b = $('[data-tela-cheia]');
    (cheia ? raiz : document.body).append(portal);
    if (b) por(b, cheia ? `${ICONE.sair}<span>Sair da tela cheia</span>` : `${ICONE.play}<span>Apresentar</span>`);
    window.requestAnimationFrame(() => { moverInd(false); moverTinta(false); });
  });
  window.addEventListener('resize', () => { moverInd(false); moverTinta(false); }, { passive: true });

  /* ---------- Início ---------- */
  por(raiz, cascaHTML());
  render(false);
  raiz.classList.add('is-ready');
  // primeira vez na tela: os indicadores contam (os gráficos nascem sozinhos pelo ioGraf)
  if ('IntersectionObserver' in window && mov()) {
    const kp = $('.kpis');
    if (kp) {
      $$('[data-valor]', kp).forEach((el) => { el.textContent = fmt(0, el.dataset.fmt); });
      const io = new IntersectionObserver((ents) => {
        if (!ents.some((e) => e.isIntersecting)) return;
        io.disconnect();
        $$('[data-valor]', kp).forEach(contar);
      }, { threshold: 0.3 });
      io.observe(kp);
    }
  }
  // API para outras partes do site (vitrine: "Explorar a galáxia")
  window.OrbDemo = { ir: (hub, sub) => ir(hub, sub) };
})();
