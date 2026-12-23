// Única puerta a Jev. La clave vive aquí y nunca llega al navegador.
// Solo acepta frases cortas y arma la pregunta en el servidor, para que nadie use la clave para otra cosa.

import { crearPeticion } from '../src/core/jev.js';

const texto = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
const PALABRA = /^\p{L}[\p{L}\p{M}'’]{0,40}$/u;

export function validar(c) {
  return Boolean(
    c && texto(c.frase, 600) && (c.idioma === 'es' || c.idioma === 'en') &&
      (c.contexto === undefined || (typeof c.contexto === 'string' && c.contexto.length <= 600)) &&
      Array.isArray(c.sospechosas) && c.sospechosas.length > 0 && c.sospechosas.length <= 5 &&
      c.sospechosas.every(
        (s) =>
          Number.isInteger(s?.indice) && PALABRA.test(s.palabra) &&
          Array.isArray(s.candidatas) && s.candidatas.length > 0 && s.candidatas.length <= 9 &&
          s.candidatas.every((x) => typeof x === 'string' && PALABRA.test(x)),
      ),
  );
}

export async function decidir(cuerpo, { clave, pedir = fetch }) {
  if (!validar(cuerpo)) return { estado: 400, datos: { error: 'Petición no válida.' } };
  if (!clave) return { estado: 503, datos: { error: 'Falta TYPESAFE_API_KEY en el archivo .env.' } };
  let r;
  try {
    r = await pedir('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(crearPeticion(cuerpo)),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    return { estado: 504, datos: { error: 'Jev no ha respondido a tiempo.' } };
  }
  if (!r.ok) return { estado: 502, datos: { error: `Jev ha respondido con el error ${r.status}.` } };
  const { answers } = await r.json();
  return { estado: 200, datos: { answers } };
}
