// Traduce las dudas a preguntas para Jev y su respuesta a una acción.

import { sinTildes } from './texto.js';

export const ORIGINAL = 'keep_original';
export const UMBRAL_CAMBIAR = 0.8;
export const UMBRAL_SUGERIR = 0.25;
const MINIMO_INVENTADA = 0.1;

const NOMBRE = { es: 'Spanish', en: 'English' };

export function crearPeticion({ frase, idioma, contexto = '', sospechosas }) {
  const questions = {};
  for (const s of sospechosas) {
    const criteria = {};
    for (const c of s.candidatas) criteria[c] = `The speaker meant "${c}".`;
    criteria[ORIGINAL] = `"${s.palabra}" is a real ${NOMBRE[idioma]} word and makes sense here, or no other option fits.`;
    questions[`p${s.indice}`] = {
      type: 'choice',
      instructions:
        `The speaker has aphasia and may say a wrong or invented word that sounds like, or is related in meaning to, ` +
        `the word they intended. In the ${NOMBRE[idioma]} sentence, which word did they mean when they said "${s.palabra}"?`,
      criteria,
    };
  }
  return { model: 'jev-latest', state: { previous_sentences: contexto, sentence: frase }, questions };
}

/** «mira» y «miró»: la misma palabra en otra forma. No merece una sugerencia. */
function mismaRaiz(a, b) {
  const x = sinTildes(a);
  const y = sinTildes(b);
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  return i >= 3 && x.length - i <= 3 && y.length - i <= 3;
}

function decidirAccion(s, mejor, pOriginal) {
  if (!mejor) return 'dejar';
  if (mejor.p >= UMBRAL_CAMBIAR) return 'cambiar';
  if (!s.existe) return mejor.p >= MINIMO_INVENTADA && !s.quizaNombre ? 'sugerir' : 'dejar';
  const convence = mejor.p >= UMBRAL_SUGERIR && mejor.p > pOriginal;
  return convence && !mismaRaiz(s.palabra, mejor.palabra) ? 'sugerir' : 'dejar';
}

export function interpretar(sospechosas, answers = {}) {
  return sospechosas.map((s) => {
    const probabilidades = answers[`p${s.indice}`]?.probabilities ?? {};
    const opciones = s.candidatas
      .map((palabra) => ({ palabra, p: probabilidades[palabra] ?? 0 }))
      .sort((a, b) => b.p - a.p)
      .slice(0, 3);
    const accion = decidirAccion(s, opciones[0], probabilidades[ORIGINAL] ?? 0);
    return { indice: s.indice, palabra: s.palabra, accion, opciones };
  });
}
