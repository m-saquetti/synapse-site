// Servidor estático mínimo para pré-visualizar o site localmente (somente 127.0.0.1).
// Uso: node tools/serve.mjs [porta]   (padrão 5173)
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SITE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function send(res, code, message) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(message);
}

/**
 * Cria um servidor HTTP que serve arquivos de `rootDir`, bloqueando acesso fora da pasta.
 * @param {string} rootDir
 * @returns {http.Server}
 */
export function createStaticServer(rootDir = SITE_ROOT) {
  const root = path.resolve(rootDir);
  return http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        res.end();
        return;
      }
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url || '/', 'http://127.0.0.1').pathname);
      } catch {
        send(res, 400, 'URL inválida');
        return;
      }
      if (pathname.includes('\0')) {
        send(res, 400, 'URL inválida');
        return;
      }
      let filePath = path.resolve(root, `.${pathname}`);
      if (filePath !== root && !filePath.startsWith(root + path.sep)) {
        send(res, 403, 'Acesso negado');
        return;
      }
      let info = await stat(filePath).catch(() => null);
      if (info && info.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
        info = await stat(filePath).catch(() => null);
      }
      if (!info || !info.isFile()) {
        send(res, 404, 'Não encontrado');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'Content-Length': info.size,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = createReadStream(filePath);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    } catch (error) {
      if (!res.headersSent) send(res, 500, 'Erro interno');
      else res.destroy();
      console.error('[serve]', error);
    }
  });
}

/** Inicia o servidor em uma porta (0 = porta livre aleatória) e devolve a URL base. */
export function listen(server, port = 0) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : port}/`);
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.argv[2] || process.env.PORT || 5173);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('Porta inválida:', process.argv[2]);
    process.exit(1);
  }
  const server = createStaticServer();
  listen(server, port)
    .then((url) => console.log(`Synapse em ${url} (Ctrl+C para encerrar)`))
    .catch((error) => {
      console.error(error.code === 'EADDRINUSE' ? `A porta ${port} já está em uso.` : error);
      process.exit(1);
    });
}
