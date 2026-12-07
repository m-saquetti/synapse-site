# Synapse — site institucional e peças de divulgação

Este é um site estático: HTML, CSS e JavaScript sem framework, sem dependências npm, sem cookies e sem recursos de terceiros. A demonstração interativa é o próprio Órbita, no padrão visual do aplicativo real (grafite, hairlines, monoespaçada nos rótulos e cor só onde o dado pede), rodando com dados fictícios.

## Estrutura (versão neutra com vinho, temas claro e escuro)

| Caminho | Conteúdo |
|---|---|
| `index.html` | Página única: abertura, "do ruído ao sinal", manifesto, faixa de serviços, soluções, demonstração (Órbita), projetos, processo, dúvidas e contato |
| `assets/css/site.css` | Tokens dos dois temas do site (`:root` escuro e `html[data-theme="light"]`), fontes, cenas, palco da demonstração, vitrine e layout responsivo |
| `assets/css/orbita.css` | O Órbita da demonstração: tokens do Órbita nos dois temas (acompanham o tema do site), trilho, topo, subabas, indicadores, pontos de fala, gráficos SVG, tabelas, portfólio e gaveta de detalhes. Tudo sob `.orb` / `.orb-portal` |
| `assets/css/galaxy.css` | Galáxia de projetos no padrão do Órbita (sempre escura, nos dois temas) |
| `assets/fonts/` | Space Grotesk (títulos) e Instrument Serif itálico (destaques), WOFF2 só latim, licença OFL junto |
| `assets/js/boot.js` | Marca `html.js` e aplica o tema salvo (ou o do sistema) antes da pintura |
| `assets/js/site.js` | Tema claro/escuro (revelação em círculo via View Transitions), menu móvel, cabeçalho, link ativo, filtro de projetos, copiar contatos |
| `assets/js/demo.js` | Órbita com dados fictícios e determinísticos: hubs Daily Operations (indicadores, pontos de fala, entregas, carteira, matriz área × dia, registros com busca, ordenação e CSV), Análises (Explorar e comparar com 3 temas; Desempenho com índice, 4 pilares e ranking) e Projetos (Galáxia e Portfólio). Gráficos em SVG com dica, teclado e tabela de dados; gaveta de detalhes em camadas até o registro e a origem do dado; tela cheia pelo botão Apresentar. API: `window.OrbDemo.ir(hub, sub)` |
| `assets/js/galaxy.js` | Galáxia 3D portada do Órbita (`web/js/galaxia.js`): planetas pintados pixel a pixel, sol com coroa, Via Láctea, anéis pela proporção de prazos, modos por área/estágio e por prazo, 3 vistas, foco em planeta, painel com mais urgentes e áreas. API: `window.OrbGalaxia.montar(host, api)` |
| `assets/js/showcase.js` | Vitrine: mini galáxia no padrão do Órbita (gira com o ponteiro), cenas de entrada das telas, inclinação com o mouse; "Explorar a galáxia" abre Projetos · Galáxia na demonstração |
| `assets/js/field.js` | Fundo da abertura em WebGL (shader procedural, sem vídeo), com paleta do tema (`uLight`); botão de pausa |
| `assets/js/scenes.js` | Rolagem da abertura, fontes em órbita que formam o painel, manifesto, faixa de serviços, ilustrações reversíveis dos cartões, perspectiva da demonstração e linha do processo |
| `assets/img/og-image.jpg` | Prévia de link 1200×630 (gerada) |
| `divulgacao/` | Modelo e banners (feed 1080×1350, Status 1080×1920) e texto para WhatsApp. `capturas/` guarda telas reais do Órbita e da galáxia, tiradas do site por `render.mjs` a cada geração: o banner mostra o que o site entrega |
| `site.config.json` | Fonte única de marca, URL, telefone e e-mail |
| `tools/` | `serve.mjs`, `render.mjs` (capturas, imagens, QA e modo cinema), `check.mjs`, `set-url.mjs`, `build.mjs` (monta `dist/` para publicar), `pages.mjs` (estado, publicação e domínio no GitHub Pages) |
| `.github/workflows/pages.yml` | Publicação automática no GitHub Pages a cada push em `main` |

Versões anteriores: `../_versoes/synapse-site-laranja-v2/` (laranja com malha de sinais), `../_versoes/synapse-site-cinema-v3/` (cinematográfica laranja) e `../_versoes/synapse-site-vinho-v4/` (vinho, com a central de operações e a galáxia antigas).

## Comandos (Node.js 18+ e Chrome ou Edge instalados)

```powershell
node tools/serve.mjs                  # http://127.0.0.1:5173/
node tools/render.mjs                 # gera banners, og-image.jpg e apple-touch-icon.png
node tools/render.mjs --qa            # movimento reduzido: capturas de página inteira, layout, console, demonstração
node tools/render.mjs --cinema --hw   # com movimento e GPU real: quadros da rolagem, contraste medido em pixels
                                      # sobre o WebGL e fluidez da rolagem (qa/cinema/). Sem --hw usa SwiftShader.
node tools/render.mjs --cinema --hw --light   # mede o tema claro e salva os quadros em qa/cinema-claro/
node tools/check.mjs                  # meta tags, contatos, links, fontes, tamanhos de imagem e contraste dos tokens
node tools/set-url.mjs https://seudominio.com.br/
```

## Paleta

Predominância de neutros com acento vinho. Escuro (padrão): `--bg #0c0b0b`, `--surface #181616`, `--ink #f3efec`, vinho `--brand #b0304a` com texto branco, destaques `--accent #e3a1aa` e champanhe `--accent-2 #dcc0aa`. Claro: `--bg #f5f3f0`, `--surface #ffffff`, `--ink #171414`, `--brand #7d1d2f`, `--accent #8c2338`. Transparências usam canais (`rgb(var(--ink-rgb) / 0.1)`) e acompanham o tema. `check.mjs` confere os pares de contraste do site e do Órbita nos dois temas, mais os da galáxia (131 verificações). O fundo WebGL é medido em pixels reais pelo modo `--cinema`.

## Demonstração do Órbita

- **Padrão visual:** tokens copiados do Órbita (`web/css/base.css`): grafite `#09090B`/`#0F0F12`, texto `#F4F4F5`, hairlines `rgba(255,255,255,.07)`, status `ok #7FA88F`, `alerta #BFA26A`, `crítico #C4736E` e séries `#6794CF #C47A45 #3AA084 #AE8A2A`. Duas trocas pequenas por contraste AA: `--texto-3` `#8A8A94` (no Órbita `#6E6E78`) e `--neutro` `#686872` (no Órbita `#52525B`). Fontes do Órbita: Segoe UI Variable e Cascadia Code (no Windows); em outros sistemas, as equivalentes do sistema.
- **Dados:** gerados no navegador a partir de uma semente fixa, com datas relativas a hoje: 6 áreas, cerca de 6.600 ordens em 182 dias, carteira em aberto de 3 temas, 50 projetos com metas, 60 fontes. Nenhum dado real do Órbita entra no site.
- **CSP:** `style-src 'self'` bloqueia atributos `style` vindos de HTML; os modelos usam `data-st` e o estilo entra pelo CSSOM (`aplicarEstilos`).
- **Acessibilidade:** gráficos focáveis (setas percorrem, Enter abre os registros, o valor é anunciado), tabela de dados em cada gráfico, gaveta com foco preso e Esc por camada, alvos de 24 px, `inert` no quadro enquanto a gaveta está aberta.

## Regras de movimento

- A rolagem determina a posição dos arquivos e o desenho dos cartões. A abertura e a galáxia têm controles de pausa próprios (a da galáxia fica salva em `synapse-galaxy-paused`); a galáxia para de desenhar fora da tela, com a aba oculta e quando está pausada e parada.
- **Fundo WebGL:** resolução reduzida e adaptativa, 30 fps em telas de toque, para fora da tela, com a aba oculta, pelo botão **Pausar animação** (WCAG 2.2.2, preferência salva) e com movimento reduzido (um quadro estático). Sem WebGL, gradiente em CSS.
- O motor das cenas agrupa leituras e escritas em um `requestAnimationFrame`. O desenho dos traços dos cartões usa `stroke-dashoffset`.
- **Cartões empilhados só quando cabem inteiros na janela**; senão ficam em coluna normal.
- **Títulos de seção sobem uma vez** ao entrar na tela; o conteúdo não fica escondido (exceção consciente à regra "sem revelação ao rolar", pedida para o tom cinematográfico).
- **Movimento reduzido:** `scenes.js` desliga tudo e limpa os estilos; a cena "do ruído ao sinal" vira três frases e o painel final; o título entra só por opacidade.
- Hover só com mouse; todo controle tem `:active`; botões magnéticos usam a propriedade `translate` para não brigar com o `scale` do toque.
## Publicação (GitHub Pages)

O repositório git local já está pronto (branch `main`, remoto `origin` = `https://github.com/m-saquetti/synapse-site.git`). `qa/` e `dist/` ficam fora do git (`.gitignore`). A cada push em `main`, o workflow `.github/workflows/pages.yml` roda `check.mjs`, monta `dist/` com `tools/build.mjs` (só `index.html`, `robots.txt`, `sitemap.xml` e `assets/`; sem `qa/`, `tools/` nem `divulgacao/`) e publica.

**No ar desde 07/12/2026:** <https://m-saquetti.github.io/synapse-site/> (repositório público `m-saquetti/synapse-site`, Pages com origem **GitHub Actions**). Para publicar uma mudança: commit e `git push`. Em 1 a 3 minutos o site é atualizado; se `check.mjs` ou `build.mjs` falharem, nada é publicado.

`tools/pages.mjs` usa a credencial que o Git já guardou (o token não é impresso nem gravado):

```powershell
node tools/pages.mjs status                            # origem do Pages, última publicação e se o site responde
node tools/pages.mjs publicar                          # ativa a origem "GitHub Actions" se preciso, reexecuta ou dispara a publicação e espera o site responder
node tools/pages.mjs dominio synapsesistemas.com.br    # liga o domínio próprio; recusa se o DNS ainda não apontar para o GitHub
```

Teste local do pacote publicado: `node tools/build.mjs` e sirva `dist/` dentro de uma pasta `synapse-site/` (o site usa só caminhos relativos e funciona em subcaminho).

### Domínio `synapsesistemas.com.br` (escolhido; ainda não registrado em 07/12/2026)

1. **Registro (só o titular):** <https://registro.br/busca-dominio/?fqdn=synapsesistemas.com.br>, com CPF ou CNPJ.
2. **DNS no Registro.br** (Editar zona): quatro registros `A` na raiz `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`; opcionalmente `AAAA` `2606:50c0:8000::153` a `2606:50c0:8003::153`; `CNAME` `www` → `m-saquetti.github.io`.
3. **Verificar o domínio na conta do GitHub** (Settings → Pages → Add a domain, registro `TXT`), o que impede outra conta de usar o domínio.
4. Com o DNS propagado: `node tools/pages.mjs dominio synapsesistemas.com.br` (configura o domínio, espera o certificado e ativa o HTTPS obrigatório). Depois `node tools/set-url.mjs https://synapsesistemas.com.br/`, `node tools/render.mjs`, `node tools/check.mjs`, commit e push. O endereço `m-saquetti.github.io/synapse-site/` passa a redirecionar para o domínio.

## Pendências

1. **Domínio próprio:** registrar `synapsesistemas.com.br` e seguir os passos da seção acima. Com publicação por Actions não é preciso arquivo `CNAME`.
2. **Revisão comercial pelo dono:** validar o uso comercial do relato público do Órbita e revisar os termos de entrega (documentação, treinamento e suporte definidos na proposta).
3. **Nome da marca:** "Synapse" coincide com o Azure Synapse Analytics (Microsoft, mesma área de dados) e com o nome do próprio aplicativo. Vale consultar o INPI e avaliar se a busca orgânica será prejudicada.
