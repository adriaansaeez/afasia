// Modelo de lenguaje local que rellena huecos. Sirve igual en el navegador y en Node.
import { AutoModelForMaskedLM, AutoTokenizer } from '@huggingface/transformers';

export async function cargarModelo({ id, opciones = {}, progreso }) {
  const tokenizer = await AutoTokenizer.from_pretrained(id);
  const modelo = await AutoModelForMaskedLM.from_pretrained(id, { ...opciones, progress_callback: progreso });
  const mascara = tokenizer.mask_token_id;

  async function puntuar(frases) {
    const entradas = tokenizer(frases, { padding: true, truncation: true });
    const { logits } = await modelo(entradas);
    const [lote, largo, vocab] = logits.dims;
    const ids = entradas.input_ids.data;
    return Array.from({ length: lote }, (_, f) => {
      let pos = 0;
      while (pos < largo - 1 && Number(ids[f * largo + pos]) !== mascara) pos++;
      const inicio = (f * largo + pos) * vocab;
      const fila = Float32Array.from(logits.data.subarray(inicio, inicio + vocab));
      let max = -Infinity;
      for (const v of fila) if (v > max) max = v;
      let suma = 0;
      for (const v of fila) suma += Math.exp(v - max);
      const norma = max + Math.log(suma);
      return fila.map((v) => v - norma);
    });
  }

  const tokens = [];
  for (const [texto, id] of tokenizer.get_vocab()) tokens[id] = texto;
  const trocearToken = (p) => tokenizer.encode(p, { add_special_tokens: false })[0];
  return { tokens, puntuar, trocearToken };
}
