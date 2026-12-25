// Traduce las dudas a preguntas para Jev y su respuesta a un cambio, sin pedir nunca a la persona que elija.

import { parecido, sinTildes, sonido } from './texto.js';

export const ORIGINAL = 'keep_original';
const MAX_ORIGINAL_INVENTADA = 0.3; // si Jev defiende más la palabra, será real aunque falte en el diccionario
const VENTAJA_PALABRA_REAL = 0.3;
const CASI_SEGURO = 0.9;
const CASI_IGUAL = 0.85; // parecido de sonido entre una palabra mal dicha y la buena

const NOMBRE = { es: 'Spanish', en: 'English' };

export function crearPeticion({ frase, idioma, contexto = '', sospechosas }) {
  const questions = {};
  for (const s of sospechosas) {
    const criteria = Object.fromEntries(s.candidatas.map((c) => [c, `The speaker meant "${c}".`]));
    const dejarla = `"${s.palabra}" is a real ${NOMBRE[idioma]} word and makes sense here, or no other option fits.`;
    const instructions =
      `The speaker has aphasia and may say a wrong or invented word that sounds like, or is related in meaning to, ` +
      `the word they intended. In the ${NOMBRE[idioma]} sentence, which word did they mean when they said "${s.palabra}"?`;
    questions[`p${s.indice}`] = { type: 'choice', instructions, criteria: { ...criteria, [ORIGINAL]: dejarla } };
    // Con una errata pequeña («daugher») Jev lee la palabra buena y la da por correcta. Aquí tiene que elegir otra.
    if (!s.existe && s.candidatas.length > 1) questions[`f${s.indice}`] = { type: 'choice', instructions, criteria };
  }
  return { model: 'jev-latest', state: { previous_sentences: contexto, sentence: frase }, questions };
}

/** «mira» y «miró»: la misma palabra en otra forma. */
function mismaRaiz(a, b) {
  const x = sinTildes(a);
  const y = sinTildes(b);
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  return i >= 3 && x.length - i <= 3 && y.length - i <= 3;
}

const mejorDe = (probabilidades = {}) => Object.entries(probabilidades).sort((a, b) => b[1] - a[1])[0];

function esErrata(s, forzada, idioma) {
  if (!forzada || s.existe || s.quizaNombre) return false;
  const [palabra, p] = forzada;
  return p >= CASI_SEGURO && parecido(sonido(s.palabra, idioma), sonido(palabra, idioma)) >= CASI_IGUAL;
}

function noTieneSentido(s, { nueva, p, pOriginal }) {
  if (p >= CASI_SEGURO) return true;
  if (!s.existe) return !s.quizaNombre && pOriginal <= MAX_ORIGINAL_INVENTADA;
  return p > pOriginal + VENTAJA_PALABRA_REAL && !mismaRaiz(s.palabra, nueva);
}

/** Devuelve los cambios que hay que hacer: [{ indice, palabra, nueva, p }]. */
export function interpretar(sospechosas, answers = {}, idioma = 'es') {
  const cambios = [];
  for (const s of sospechosas) {
    const { [ORIGINAL]: pOriginal = 0, ...resto } = answers[`p${s.indice}`]?.probabilities ?? {};
    const forzada = mejorDe(answers[`f${s.indice}`]?.probabilities);
    const errata = esErrata(s, forzada, idioma);
    const mejor = errata ? forzada : mejorDe(resto);
    if (!mejor) continue;
    const cambio = { indice: s.indice, palabra: s.palabra, existe: s.existe, nueva: mejor[0], p: mejor[1], pOriginal };
    if (errata || noTieneSentido(s, cambio)) cambios.push(cambio);
  }
  // Una palabra equivocada hace dudar también de sus vecinas («el gato ladra»). Se cambian las inventadas
  // o, si no hay, la más clara; el resto, solo si es casi seguro.
  const hayInventada = cambios.some((c) => !c.existe);
  const masClara = Math.max(...cambios.map((c) => c.p - c.pOriginal));
  return cambios
    .filter((c) => !c.existe || c.p >= CASI_SEGURO || (!hayInventada && c.p - c.pOriginal === masClara))
    .map(({ indice, palabra, nueva, p }) => ({ indice, palabra, nueva, p }));
}
