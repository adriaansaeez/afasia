import { fromHub } from 'parakeet.js';
import { MODELO_VOZ } from '../core/config.js';

let modelo;

async function preparar() {
  const cargados = {};
  const progress = ({ loaded, total, file }) => {
    cargados[file] = [loaded, total];
    const [a, b] = Object.values(cargados).reduce(([x, y], [l, t]) => [x + l, y + t], [0, 0]);
    postMessage({ tipo: 'progreso', p: a / b });
  };
  // La versión fp16 para WebGPU (1,24 GB en un solo archivo) agota la memoria de WebAssembly al abrirse.
  const m = await fromHub(MODELO_VOZ, { backend: 'wasm', encoderQuant: 'int8', decoderQuant: 'int8', progress });
  await m.transcribe(new Float32Array(16000), 16000);
  return m;
}

onmessage = async ({ data: { id, audio } }) => {
  try {
    modelo ??= preparar();
    const m = await modelo;
    if (!audio) return postMessage({ id });
    const t = performance.now();
    const { utterance_text } = await m.transcribe(audio, 16000);
    postMessage({ id, texto: utterance_text.trim(), ms: Math.round(performance.now() - t) });
  } catch (e) {
    modelo = undefined;
    postMessage({ id, error: String(e?.message ?? e) });
  }
};
