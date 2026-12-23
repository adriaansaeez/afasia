// Utilidades de texto en español: separar palabras, comparar cómo suenan.

const VACIAS = {
  es: new Set(
    ('el la los las un una unos unas lo al del de a ante bajo con contra desde en entre hacia hasta ' +
      'para por según sin sobre tras y e o u ni que pero si no sí me te se le les nos os mi tu su mis ' +
      'tus sus yo tú él ella ellos ellas nosotros vosotros usted ustedes es son era fue ser está están ' +
      'estoy he ha han hay muy más ya como cuando donde quien qué cómo este esta esto ese esa eso ' +
      'aquí allí así también porque pues bien mal todo toda todos todas algo nada').split(' '),
  ),
  en: new Set(
    ('the a an of to in on at by for from with into onto over under about as and or but if not no yes ' +
      'i you he she it we they me him her us them my your his its our their this that these those is are ' +
      'was were be been am do does did has have had will would can could should may might must there here ' +
      'what who when where why how which very too so more all some any just than then').split(' '),
  ),
};

/** Palabras gramaticales, que no se revisan ni se proponen. */
export const esVacia = (palabra, idioma) => VACIAS[idioma].has(palabra.toLowerCase());

/** Quita tildes pero conserva la ñ. El diccionario español viene sin tildes. */
export const sinTildes = (p) =>
  p.toLowerCase().replace(/ñ/g, '\u0001').normalize('NFD').replace(/\p{M}/gu, '').replace(/\u0001/g, 'ñ');

/** Divide una frase en trozos; las palabras llevan `palabra: true` y su posición. */
export function trocear(frase) {
  const trozos = [];
  for (const m of frase.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}]+)*|[^\p{L}\p{M}]+/gu)) {
    trozos.push({ texto: m[0], inicio: m.index, palabra: /^\p{L}/u.test(m[0]) });
  }
  return trozos;
}

/** Forma aproximada de cómo suena una palabra (en español: b/v, h muda, c/z/s, ll/y…). */
export function sonido(palabra, idioma = 'es') {
  return idioma === 'en' ? sonidoIngles(palabra) : sonidoEspanol(palabra);
}

function sonidoIngles(palabra) {
  return palabra
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/ck/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/(.)\1/g, '$1')
    .replace(/(?<=..)e$/, '');
}

function sonidoEspanol(palabra) {
  return palabra
    .toLowerCase()
    .replace(/ñ/g, '1')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ch/g, '2')
    .replace(/h/g, '')
    .replace(/ll/g, 'y')
    .replace(/rr/g, 'r')
    .replace(/qu(?=[ei])/g, 'k')
    .replace(/gu(?=[ei])/g, '3')
    .replace(/g(?=[ei])/g, 'j')
    .replace(/g/g, '3')
    .replace(/c(?=[ei])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/x/g, 'ks');
}

export function distancia(a, b) {
  let previa = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(previa[j] + 1, fila[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previa = fila;
  }
  return previa[b.length];
}

/** Parecido entre dos sonidos ya calculados, de 0 (nada) a 1 (iguales). */
export function parecido(sonidoA, sonidoB) {
  const largo = Math.max(sonidoA.length, sonidoB.length);
  return largo ? 1 - distancia(sonidoA, sonidoB) / largo : 0;
}

/** Copia las mayúsculas de `modelo` en `palabra`. */
export function igualarMayusculas(palabra, modelo) {
  return /^\p{Lu}/u.test(modelo) ? palabra[0].toUpperCase() + palabra.slice(1) : palabra;
}
