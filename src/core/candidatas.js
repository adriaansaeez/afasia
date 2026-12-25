// Elige qué palabras parecen fuera de lugar y propone sustitutas.
// `puntuar(frases)` devuelve, para cada frase con [MASK], la log-probabilidad de todo el vocabulario.

import { esVacia, trocear, sonido, parecido, sinTildes } from './texto.js';

export const AJUSTES = {
  pesoSonido: 7, // cuánto cuenta que la candidata suene parecido
  margenPalabraReal: { es: 4.5, en: 3.5 }, // ventaja mínima para dudar de una palabra que existe
  margenPalabraRara: 2, // lo mismo para las que existen pero casi nadie usa
  maxCandidatas: 5, // las que mejor encajan en la frase
  maxParecidas: 4, // las que más se parecen de oído, aunque el modelo no las prevea
  minParecido: 0.6,
  maxSospechosas: 5,
};

/** Reúne lo que se necesita para revisar frases en un idioma. */
export function crearEntorno({ idioma, tokens, palabras, frecuentes, puntuar, trocearToken }) {
  const lexico = new Set(palabras);
  const conocidas = new Set(frecuentes.map(sinTildes));
  const ids = new Map(tokens.map((t, i) => [t, i]));
  return {
    idioma,
    puntuar,
    vocabulario: prepararVocabulario(tokens, lexico, idioma),
    frecuentes: frecuentes.map((texto, orden) => ({ texto, orden, sonido: sonido(texto, idioma) })),
    esFrecuente: (p) => conocidas.has(sinTildes(p)),
    existe: (p) => lexico.has(sinTildes(p)) || (idioma === 'es' && lexico.has(sinPronombres(p))),
    // Las palabras que no están enteras en el vocabulario se aproximan por su primer trozo.
    idDe: (p) => ids.get(p) ?? trocearToken(p),
  };
}

/** «hacerlos» → «hacer», «dámelo» → «da»: el diccionario no trae los pronombres pegados. */
function sinPronombres(palabra) {
  return sinTildes(palabra).replace(/(?<=..)(?:[mts]e|nos)?(?:l[aeo]s?|[mts]e|nos)$/, '');
}

/** Palabras frecuentes que suenan parecido; a igual sonido, primero la más usada. */
export function buscarParecidas(palabra, { frecuentes, idioma }, ajustes = AJUSTES) {
  const original = sonido(palabra, idioma);
  const minusculas = palabra.toLowerCase();
  const mejores = [];
  for (const f of frecuentes) {
    const largo = Math.max(original.length, f.sonido.length);
    if (1 - Math.abs(original.length - f.sonido.length) / largo < ajustes.minParecido) continue;
    if (f.texto === minusculas || esVacia(f.texto, idioma)) continue;
    const p = parecido(original, f.sonido);
    if (p < ajustes.minParecido) continue;
    mejores.push({ palabra: f.texto, puntos: p - 0.03 * Math.log(f.orden + 1) });
  }
  return mejores.sort((a, b) => b.puntos - a.puntos).slice(0, ajustes.maxParecidas).map((m) => m.palabra);
}

/** Prepara el vocabulario: solo palabras enteras, con su sonido ya calculado. */
export function prepararVocabulario(tokens, lexico, idioma) {
  const palabras = [];
  tokens.forEach((texto, id) => {
    if (/^[a-záéíóúüñ]{2,}$/.test(texto) && lexico.has(sinTildes(texto)) && !esVacia(texto, idioma)) {
      palabras.push({ id, texto, sonido: sonido(texto, idioma) });
    }
  });
  return palabras;
}

export function ordenarCandidatas(palabra, logprobs, { vocabulario, idioma }, ajustes = AJUSTES) {
  const original = sonido(palabra, idioma);
  const minusculas = palabra.toLowerCase();
  const mejores = [];
  for (const v of vocabulario) {
    if (v.texto === minusculas) continue;
    const base = logprobs[v.id];
    const tope = mejores.length === ajustes.maxCandidatas ? mejores.at(-1).puntos : -Infinity;
    if (base + ajustes.pesoSonido <= tope) continue; // ni con sonido idéntico entraría
    const puntos = base + ajustes.pesoSonido * parecido(original, v.sonido);
    if (puntos <= tope) continue;
    mejores.push({ palabra: v.texto, puntos });
    mejores.sort((a, b) => b.puntos - a.puntos);
    if (mejores.length > ajustes.maxCandidatas) mejores.pop();
  }
  return mejores;
}

export async function buscarSospechosas(frase, entorno, ajustes = AJUSTES) {
  const trozos = trocear(frase);
  const revisar = trozos
    .map((t, indice) => ({ ...t, indice }))
    .filter((t) => {
      if (!t.palabra || t.texto.length < 3 || esVacia(t.texto, entorno.idioma)) return false;
      const nombrePropio = /^\p{Lu}/u.test(t.texto) && t.indice > 0 && !/[.!?¿¡]\s*$/u.test(trozos[t.indice - 1].texto);
      return !nombrePropio;
    });
  if (!revisar.length) return { trozos, sospechosas: [] };

  const enmascaradas = revisar.map(
    (t) => frase.slice(0, t.inicio) + '[MASK]' + frase.slice(t.inicio + t.texto.length),
  );
  const tablas = await entorno.puntuar(enmascaradas);

  const sospechosas = [];
  revisar.forEach((t, i) => {
    const existe = entorno.existe(t.texto);
    const candidatas = ordenarCandidatas(t.texto, tablas[i], entorno, ajustes);
    if (!candidatas.length) return;
    const ventaja = candidatas[0].puntos - (tablas[i][entorno.idDe(t.texto.toLowerCase())] + ajustes.pesoSonido);
    const margen = entorno.esFrecuente(t.texto) ? ajustes.margenPalabraReal[entorno.idioma] : ajustes.margenPalabraRara;
    if (existe && ventaja < margen - ajustes.pesoSonido) return;
    sospechosas.push({
      indice: t.indice,
      palabra: t.texto,
      existe,
      quizaNombre: !existe && /^\p{Lu}/u.test(t.texto),
      duda: existe ? ventaja : 100 + ventaja,
      candidatas: candidatas.map((c) => c.palabra),
    });
  });
  sospechosas.sort((a, b) => b.duda - a.duda);
  const elegidas = sospechosas.slice(0, ajustes.maxSospechosas);
  for (const s of elegidas) {
    const todas = new Set([...s.candidatas, ...buscarParecidas(s.palabra, entorno, ajustes)]);
    // Si solo cambia una tilde («solo» y «sólo») no hay nada que corregir.
    s.candidatas = [...todas].filter((c) => !s.existe || sinTildes(c) !== sinTildes(s.palabra));
  }
  return { trozos, sospechosas: elegidas.filter((s) => s.candidatas.length) };
}
