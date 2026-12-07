// Publicação no GitHub Pages pela API, usando a credencial que o Git já guardou (Git Credential Manager).
// O token nunca é impresso nem gravado: vai só no cabeçalho das chamadas a api.github.com.
//
// Uso:
//   node tools/pages.mjs status              estado do Pages, última publicação e resposta do site
//   node tools/pages.mjs publicar            ativa o Pages com origem "GitHub Actions", publica e espera o site responder
//   node tools/pages.mjs dominio <host>      liga o domínio próprio (só depois que o DNS apontar para o GitHub)
//
// Variável opcional: GITHUB_TOKEN (substitui a credencial do Git; precisa do escopo "repo" ou permissão Pages + Actions).
import { spawn } from 'node:child_process';
import { resolve4, resolveCname } from 'node:dns/promises';

const API = 'https://api.github.com';
const WORKFLOW_FILE = 'pages.yml';
const GITHUB_PAGES_IPV4 = ['185.199.108.153', '185.199.109.153', '185.199.110.153', '185.199.111.153'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, args, input) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(cmd, args, {
      env: { ...process.env, GIT_TERMINAL_PROMPT: process.env.GIT_TERMINAL_PROMPT ?? '0' },
      windowsHide: true,
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolveRun(out) : reject(new Error(err.trim() || `${cmd} saiu com ${code}`))));
    if (input !== undefined) child.stdin.end(input);
    else child.stdin.end();
  });
}

async function repoFromOrigin() {
  const url = (await run('git', ['remote', 'get-url', 'origin'])).trim();
  const m = url.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?$/i);
  if (!m) throw new Error(`O remoto origin não é um repositório do GitHub: ${url}`);
  return { owner: m[1], name: m[2] };
}

async function getToken() {
  if (process.env.GITHUB_TOKEN?.trim()) return process.env.GITHUB_TOKEN.trim();
  let out;
  try {
    out = await run('git', ['credential', 'fill'], 'protocol=https\nhost=github.com\n\n');
  } catch (error) {
    throw new Error(`Sem credencial do GitHub. Rode "git push" uma vez no seu PowerShell para fazer o login. (${error.message})`);
  }
  const token = out.split(/\r?\n/).find((l) => l.startsWith('password='))?.slice('password='.length);
  if (!token) throw new Error('A credencial do Git veio sem token. Rode "git push" uma vez no seu PowerShell para refazer o login.');
  return token;
}

function makeApi(token) {
  return async function api(method, path, body, { okStatus = [] } = {}) {
    const idempotent = method === 'GET';
    for (let attempt = 1; ; attempt += 1) {
      let res;
      try {
        res = await fetch(`${API}${path}`, {
          method,
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'synapse-site-pages',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(30_000),
        });
      } catch (error) {
        if (idempotent && attempt < 4) { await sleep(1500 * attempt); continue; }
        throw new Error(`Falha de rede em ${method} ${path}: ${error.message}`);
      }
      if (res.status >= 500 && idempotent && attempt < 4) { await sleep(1500 * attempt); continue; }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (res.ok || okStatus.includes(res.status)) return { status: res.status, data, headers: res.headers };
      if (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0') {
        const reset = new Date(Number(res.headers.get('x-ratelimit-reset')) * 1000);
        throw new Error(`Limite da API do GitHub atingido; tente depois de ${reset.toLocaleTimeString('pt-BR')}.`);
      }
      if (res.status === 401) throw new Error('Credencial rejeitada pelo GitHub (HTTP 401). Renove o GITHUB_TOKEN ou refaça o login no Git Credential Manager.');
      const msg = data && typeof data === 'object' ? data.message : String(data).slice(0, 200);
      const err = new Error(`${method} ${path} → ${res.status}: ${msg}`);
      err.status = res.status;
      throw err;
    }
  };
}

async function siteResponds(url, { tries = 1, waitMs = 0 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(`${url}?v=${Date.now()}`, { redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      const html = res.ok ? await res.text() : '';
      const finalUrl = res.url.replace(/\?v=\d+$/, '');
      if (res.ok && /<title>[^<]*Synapse/i.test(html)) return { ok: true, status: res.status, finalUrl };
      if (i === tries - 1) return { ok: false, status: res.status, finalUrl };
    } catch (error) {
      if (i === tries - 1) return { ok: false, status: 0, error: error.message };
    }
    await sleep(waitMs);
  }
  return { ok: false, status: 0 };
}

async function getPages(api, repo) {
  const { status, data } = await api('GET', `/repos/${repo.owner}/${repo.name}/pages`, null, { okStatus: [404] });
  return status === 404 ? null : data;
}

async function ensureWorkflowSource(api, repo) {
  const pages = await getPages(api, repo);
  if (!pages) {
    await api('POST', `/repos/${repo.owner}/${repo.name}/pages`, { build_type: 'workflow' });
    console.log('Pages ativado com origem "GitHub Actions".');
  } else if (pages.build_type !== 'workflow') {
    await api('PUT', `/repos/${repo.owner}/${repo.name}/pages`, { build_type: 'workflow' });
    console.log(`Origem do Pages trocada de "${pages.build_type}" para "GitHub Actions".`);
  } else {
    console.log('Pages já usa a origem "GitHub Actions".');
  }
  return getPages(api, repo);
}

async function latestRun(api, repo, headSha) {
  const query = new URLSearchParams({ per_page: '1', branch: 'main' });
  if (headSha) query.set('head_sha', headSha);
  const { data } = await api('GET', `/repos/${repo.owner}/${repo.name}/actions/workflows/${WORKFLOW_FILE}/runs?${query}`);
  return data.workflow_runs?.[0] ?? null;
}

async function waitRun(api, repo, runId, { timeoutMs = 12 * 60_000 } = {}) {
  const start = Date.now();
  let last = '';
  while (Date.now() - start < timeoutMs) {
    const { data } = await api('GET', `/repos/${repo.owner}/${repo.name}/actions/runs/${runId}`);
    const state = `${data.status}${data.conclusion ? `/${data.conclusion}` : ''}`;
    if (state !== last) { console.log(`  execução ${runId}: ${state}`); last = state; }
    if (data.status === 'completed') return data;
    await sleep(6000);
  }
  throw new Error(`A execução ${runId} não terminou em ${Math.round(timeoutMs / 60000)} min. Veja em Actions no GitHub.`);
}

async function failedSteps(api, repo, runId) {
  const { data } = await api('GET', `/repos/${repo.owner}/${repo.name}/actions/runs/${runId}/jobs`);
  return data.jobs.flatMap((j) => j.steps.filter((s) => s.conclusion === 'failure').map((s) => `${j.name} › ${s.name}`));
}

async function triggerRun(api, repo, headSha) {
  // Logo depois de um push, a execução do commit pode levar alguns segundos para aparecer: espera até 45 s antes de disparar outra.
  let before = await latestRun(api, repo, headSha);
  for (let i = 0; i < 15 && before?.head_sha !== headSha; i += 1) {
    await sleep(3000);
    before = await latestRun(api, repo, headSha);
  }
  if (before && before.status !== 'completed') {
    console.log(`Já há uma publicação em andamento (${before.id}); acompanhando.`);
    return before.id;
  }
  if (before && before.head_sha === headSha && before.conclusion === 'success') {
    console.log(`Este commit já foi publicado (${before.id}).`);
    return before.id;
  }
  if (before && before.head_sha === headSha) {
    await api('POST', `/repos/${repo.owner}/${repo.name}/actions/runs/${before.id}/rerun`);
    console.log(`Execução ${before.id} reiniciada.`);
    for (let i = 0; i < 20; i += 1) {
      await sleep(3000);
      const { data } = await api('GET', `/repos/${repo.owner}/${repo.name}/actions/runs/${before.id}`);
      if (data.run_attempt > before.run_attempt) return before.id;
    }
    throw new Error(`A execução ${before.id} não reiniciou.`);
  }
  await api('POST', `/repos/${repo.owner}/${repo.name}/actions/workflows/${WORKFLOW_FILE}/dispatches`, { ref: 'main' });
  console.log('Publicação disparada manualmente (workflow_dispatch).');
  for (let i = 0; i < 20; i += 1) {
    await sleep(3000);
    const now = await latestRun(api, repo, headSha);
    if (now?.head_sha === headSha && now.id !== before?.id) return now.id;
  }
  throw new Error('A nova execução não apareceu em Actions.');
}

async function cmdStatus(api, repo) {
  const pages = await getPages(api, repo);
  console.log(`Repositório: https://github.com/${repo.owner}/${repo.name}`);
  if (!pages) console.log('Pages: desativado.');
  else {
    console.log(`Pages: origem=${pages.build_type}, url=${pages.html_url}, https_enforced=${pages.https_enforced}`);
    if (pages.cname) console.log(`Domínio próprio: ${pages.cname} (certificado: ${pages.https_certificate?.state ?? 'ainda não emitido'})`);
  }
  const r = await latestRun(api, repo);
  if (r) console.log(`Última publicação: ${r.id} ${r.status}/${r.conclusion ?? '-'} em ${r.head_sha.slice(0, 7)} (${r.html_url})`);
  if (pages?.html_url) {
    const live = await siteResponds(pages.html_url);
    console.log(`Site: ${pages.html_url} → ${live.ok ? 'no ar' : `não respondeu (HTTP ${live.status})`}`);
  }
}

async function cmdPublicar(api, repo) {
  const headSha = (await run('git', ['rev-parse', 'HEAD'])).trim();
  const remoteSha = (await run('git', ['ls-remote', 'origin', 'refs/heads/main'])).split(/\s/)[0];
  if (remoteSha !== headSha) {
    throw new Error(`O GitHub está em ${remoteSha?.slice(0, 7) || '(vazio)'} e o local em ${headSha.slice(0, 7)}. Rode "git push" antes.`);
  }
  const pages = await ensureWorkflowSource(api, repo);
  const runId = await triggerRun(api, repo, headSha);
  const result = await waitRun(api, repo, runId);
  if (result.head_sha !== headSha) throw new Error('A execução acompanhada pertence a outro commit.');
  if (result.conclusion !== 'success') {
    const steps = await failedSteps(api, repo, runId);
    throw new Error(`Publicação falhou (${result.html_url}). Etapas: ${steps.join('; ') || 'veja o log'}`);
  }
  const url = pages?.html_url || `https://${repo.owner}.github.io/${repo.name}/`;
  console.log(`Publicado. Aguardando ${url} responder...`);
  const live = await siteResponds(url, { tries: 30, waitMs: 5000 });
  if (!live.ok) throw new Error(`O site ainda não respondeu (HTTP ${live.status}). Tente "node tools/pages.mjs status" em alguns minutos.`);
  console.log(`No ar: ${live.finalUrl}`);
}

async function cmdDominio(api, repo, hostArg) {
  const host = String(hostArg || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!/^(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/.test(host)) throw new Error('Informe o domínio. Ex.: node tools/pages.mjs dominio synapsesistemas.com.br');
  const apex = host.startsWith('www.') ? host.slice(4) : host;
  let a = [];
  try { a = await resolve4(apex); } catch { a = []; }
  const okA = a.length > 0 && a.every((ip) => GITHUB_PAGES_IPV4.includes(ip));
  let www = [];
  try { www = await resolveCname(`www.${apex}`); } catch { www = []; }
  const okWww = www.some((c) => c.replace(/\.$/, '').toLowerCase() === `${repo.owner.toLowerCase()}.github.io`);
  console.log(`DNS ${apex} A: ${a.join(', ') || '(nenhum)'} → ${okA ? 'ok' : 'falta apontar para o GitHub'}`);
  console.log(`DNS www.${apex} CNAME: ${www.join(', ') || '(nenhum)'} → ${okWww ? 'ok' : `falta apontar para ${repo.owner}.github.io`}`);
  if (!okA) {
    throw new Error(`Ligar o domínio agora tiraria o site do ar: o GitHub passaria a redirecionar para ${apex}, que ainda não aponta para ele. Configure os registros A (${GITHUB_PAGES_IPV4.join(', ')}) e rode de novo.`);
  }
  await api('PUT', `/repos/${repo.owner}/${repo.name}/pages`, { cname: apex });
  console.log(`Domínio ${apex} configurado no Pages. Aguardando o certificado HTTPS...`);
  for (let i = 0; i < 40; i += 1) {
    const pages = await getPages(api, repo);
    const state = pages?.https_certificate?.state;
    if (state === 'approved') {
      if (!pages.https_enforced) await api('PUT', `/repos/${repo.owner}/${repo.name}/pages`, { cname: apex, https_enforced: true });
      console.log('Certificado emitido e HTTPS obrigatório ativado.');
      console.log(`Agora: node tools/set-url.mjs https://${apex}/ && node tools/render.mjs && node tools/check.mjs, commit e push.`);
      return;
    }
    if (i % 5 === 0) console.log(`  certificado: ${state ?? 'pendente'}`);
    await sleep(15_000);
  }
  console.log('O certificado ainda não saiu (pode levar até 24 h). Rode "node tools/pages.mjs dominio" de novo depois para ativar o HTTPS obrigatório.');
}

async function main() {
  const [cmd = 'status', arg] = process.argv.slice(2);
  if (!['status', 'publicar', 'dominio'].includes(cmd)) throw new Error('Comandos: status | publicar | dominio <host>');
  const repo = await repoFromOrigin();
  const api = makeApi(await getToken());
  if (cmd === 'status') await cmdStatus(api, repo);
  if (cmd === 'publicar') await cmdPublicar(api, repo);
  if (cmd === 'dominio') await cmdDominio(api, repo, arg);
}

main().catch((error) => {
  console.error(`Falha: ${error.message}`);
  process.exitCode = 1;
});
