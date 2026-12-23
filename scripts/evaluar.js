// Mide aciertos, cambios equivocados y tiempos.
// Uso: node scripts/evaluar.js es test/frases-es.json [--sin-jev] [--detalle]
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { env } from '@huggingface/transformers';
import { cargarModelo } from '../src/core/modelo.js';
import { MODELOS_TEXTO } from '../src/core/config.js';
import { AJUSTES, crearEntorno, buscarSospechosas } from '../src/core/candidatas.js';
import { interpretar } from '../src/core/jev.js';
import { decidir } from '../server/decidir.js';

const [idioma, archivo, ...opciones] = process.argv.slice(2);
if (existsSync('.env')) process.loadEnvFile('.env');
const conJev = !opciones.includes('--sin-jev');
env.localModelPath = 'public/modelos/';
const require = createRequire(import.meta.url);
const palabras = require(idioma === 'es' ? 'an-array-of-spanish-words' : 'an-array-of-english-words');
const frecuentes = readFileSync(`datos/frecuentes-${idioma}.txt`, 'utf8').trim().split('\n');
const casos = JSON.parse(readFileSync(archivo));
const modelo = await cargarModelo({ id: process.env.MODELO ?? MODELOS_TEXTO[idioma], opciones: { dtype: 'q8' } });
const entorno = crearEntorno({ idioma, palabras, frecuentes, ...modelo });
await entorno.puntuar(['[MASK].']);
const ajustes = { ...AJUSTES, ...JSON.parse(process.env.AJUSTES ?? '{}') };

const n = { errores: 0, correctas: 0, detectada: 0, candidata: 0, bienCambiada: 0, bienSugerida: 0, malCambiada: 0, correctasCambiadas: 0, correctasConSugerencia: 0 };
const local = [], remoto = [];

async function probar(c) {
  let t = performance.now();
  const { sospechosas } = await buscarSospechosas(c.f, entorno, ajustes);
  local.push(performance.now() - t);
  return sospechosas;
}

async function preguntar(c, sospechosas) {
  if (!conJev || !sospechosas.length) return [];
  const t = performance.now();
  const { estado, datos } = await decidir({ frase: c.f, idioma, sospechosas }, { clave: process.env.TYPESAFE_API_KEY });
  remoto.push(performance.now() - t);
  if (estado !== 200) throw new Error(datos.error);
  return interpretar(sospechosas, datos.answers);
}

const lista = [];
for (const c of casos) lista.push([c, await probar(c)]);
const respuestas = [];
for (let i = 0; i < lista.length; i += 4) {
  respuestas.push(...(await Promise.all(lista.slice(i, i + 4).map(([c, s]) => preguntar(c, s)))));
}

lista.forEach(([c, sospechosas], i) => {
  c.mal ? n.errores++ : n.correctas++;
  const s = sospechosas.find((x) => x.palabra === c.mal);
  if (s) n.detectada++;
  if (s?.candidatas.includes(c.bien)) n.candidata++;
  for (const a of respuestas[i]) {
    if (a.accion === 'dejar') continue;
    const esLaMala = a.palabra === c.mal;
    if (a.accion === 'cambiar') {
      if (esLaMala && a.opciones[0].palabra === c.bien) n.bienCambiada++;
      else { n.malCambiada++; if (!c.mal) n.correctasCambiadas++; }
    } else if (esLaMala && a.opciones.some((o) => o.palabra === c.bien)) n.bienSugerida++;
    else if (!c.mal) n.correctasConSugerencia++;
  }
  if (opciones.includes('--detalle')) {
    console.log(c.mal ? `[${c.mal}=${c.bien}]` : `[ok] ${c.f}`, conJev
      ? respuestas[i].map((a) => `${a.palabra} ${a.accion.toUpperCase()} ${a.opciones.map((o) => `${o.palabra}:${o.p.toFixed(2)}`).join(' ')}`).join(' | ') || '-'
      : sospechosas.map((x) => `${x.palabra}(${x.duda.toFixed(1)})→${x.candidatas.join('/')}`).join(' | ') || '-');
  }
});
const mediana = (a) => (a.length ? Math.round(a.toSorted((x, y) => x - y)[Math.floor(a.length / 2)]) : null);
console.log(n, { msLocal: mediana(local), msJev: mediana(remoto) });
