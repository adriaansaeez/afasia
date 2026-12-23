import { env } from '@huggingface/transformers';
import { cargarModelo } from '../core/modelo.js';
import { MODELOS_TEXTO } from '../core/config.js';
import { buscarSospechosas, crearEntorno } from '../core/candidatas.js';

env.allowLocalModels = true;
env.localModelPath = '/modelos/';
const entornos = {};

async function lineas(ruta) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`No encuentro ${ruta}`);
  return (await r.text()).trim().split('\n');
}

async function preparar(idioma) {
  const progreso = (p) => {
    if (p.status === 'progress' && p.total > 1e6) postMessage({ tipo: 'progreso', idioma, p: p.loaded / p.total });
  };
  const [palabras, frecuentes, modelo] = await Promise.all([
    lineas(`/datos/palabras-${idioma}.txt`),
    lineas(`/datos/frecuentes-${idioma}.txt`),
    cargarModelo({ id: MODELOS_TEXTO[idioma], opciones: { dtype: 'q8', device: 'wasm' }, progreso }),
  ]);
  const entorno = crearEntorno({ idioma, palabras, frecuentes, ...modelo });
  await entorno.puntuar(['[MASK].']); // la primera pasada es la más lenta
  return entorno;
}

onmessage = async ({ data: { id, idioma, frase } }) => {
  try {
    entornos[idioma] ??= preparar(idioma);
    const entorno = await entornos[idioma];
    if (frase === undefined) return postMessage({ id });
    const t = performance.now();
    const { trozos, sospechosas } = await buscarSospechosas(frase, entorno);
    postMessage({ id, trozos, sospechosas, ms: Math.round(performance.now() - t) });
  } catch (e) {
    delete entornos[idioma];
    postMessage({ id, error: String(e?.message ?? e) });
  }
};
