import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decidir } from './decidir.js';

const raiz = fileURLToPath(new URL('..', import.meta.url));
if (existsSync(join(raiz, '.env'))) process.loadEnvFile(join(raiz, '.env'));

const dist = join(raiz, 'dist');
const puerto = Number(process.env.PORT ?? 8787);
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
};

async function leerCuerpo(req) {
  const partes = [];
  let total = 0;
  for await (const p of req) {
    if ((total += p.length) > 16_384) return null;
    partes.push(p);
  }
  try { return JSON.parse(Buffer.concat(partes).toString()); } catch { return null; }
}

createServer(async (req, res) => {
  // Aislamiento de origen: permite usar varios hilos en WebAssembly.
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  const ruta = new URL(req.url, 'http://local').pathname;

  if (ruta === '/api/decidir') {
    // El tipo JSON obliga a otras webs a pedir permiso (CORS), que aquí no se concede.
    const valido = req.method === 'POST' && req.headers['content-type']?.startsWith('application/json');
    const { estado, datos } = valido
      ? await decidir(await leerCuerpo(req), { clave: process.env.TYPESAFE_API_KEY })
      : { estado: 405, datos: { error: 'Usa POST con JSON.' } };
    res.writeHead(estado, { 'Content-Type': 'application/json' }).end(JSON.stringify(datos));
    return;
  }

  try {
    const archivo = normalize(join(dist, decodeURIComponent(ruta === '/' ? '/index.html' : ruta)));
    if (!archivo.startsWith(dist + sep)) throw new Error('fuera');
    const datos = await readFile(archivo);
    res.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] ?? 'application/octet-stream' }).end(datos);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}).listen(puerto, '127.0.0.1', () => console.log(`afasIA en http://localhost:${puerto}`));
