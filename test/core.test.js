import test from 'node:test';
import assert from 'node:assert/strict';
import { sonido, parecido, trocear, igualarMayusculas } from '../src/core/texto.js';
import { buscarSospechosas, crearEntorno } from '../src/core/candidatas.js';
import { crearPeticion, interpretar, ORIGINAL } from '../src/core/jev.js';
import { decidir, validar } from '../server/decidir.js';

test('palabras que suenan igual tienen el mismo sonido', () => {
  assert.equal(sonido('vaca'), sonido('baca'));
  assert.equal(sonido('hola'), sonido('ola'));
  assert.equal(sonido('queso'), sonido('keso'));
  assert.notEqual(sonido('caña'), sonido('cana'));
  assert.notEqual(sonido('gato'), sonido('jato'));
  assert.ok(parecido(sonido('mesa'), sonido('besa')) > 0.7);
});

test('trocear conserva la frase completa', () => {
  const f = '¿Dónde está el tefélono, Ana?';
  assert.equal(trocear(f).map((t) => t.texto).join(''), f);
  assert.equal(igualarMayusculas('mesa', 'Meza'), 'Mesa');
});

const tokens = ['[MASK]', 'teléfono', 'coche', 'casa', 'agua'];
const entorno = crearEntorno({
  idioma: 'es',
  tokens,
  palabras: ['telefono', 'coche', 'casa', 'agua', 'suena', 'hacer'],
  frecuentes: ['teléfono', 'coche', 'casa', 'agua', 'suena', 'telegrama'],
  trocearToken: () => 0,
  puntuar: async (frases) => frases.map(() => Float32Array.from([-20, -2, -3, -4, -9])),
});

test('reconoce palabras con tilde y con pronombres pegados', () => {
  assert.ok(entorno.existe('teléfono'));
  assert.ok(entorno.existe('hacerlos'));
  assert.ok(!entorno.existe('tefélono'));
});

test('una palabra inventada es sospechosa y propone la que suena parecida', async () => {
  const { sospechosas } = await buscarSospechosas('Suena el tefélono', entorno);
  const s = sospechosas.find((x) => x.palabra === 'tefélono');
  assert.equal(s.existe, false);
  assert.equal(s.candidatas[0], 'teléfono');
});

test('una palabra que encaja no es sospechosa', async () => {
  const { sospechosas } = await buscarSospechosas('la casa', entorno);
  assert.equal(sospechosas.length, 0);
});

const s = { indice: 4, palabra: 'tefélono', existe: false, candidatas: ['teléfono', 'coche'] };

test('la petición ofrece las candidatas y dejar la original', () => {
  const q = crearPeticion({ idioma: 'es', frase: 'Suena el tefélono', sospechosas: [s] }).questions.p4;
  assert.deepEqual(Object.keys(q.criteria), ['teléfono', 'coche', ORIGINAL]);
});

test('solo cambia con mucha confianza', () => {
  const con = (p, x = s) => interpretar([x], { p4: { probabilities: p } })[0].accion;
  assert.equal(con({ teléfono: 0.95 }), 'cambiar');
  assert.equal(con({ teléfono: 0.5, coche: 0.1 }), 'sugerir');
  assert.equal(con({ [ORIGINAL]: 0.9, coche: 0.1 }, { ...s, existe: true }), 'dejar');
  assert.equal(interpretar([{ ...s, existe: true }], {})[0].accion, 'dejar');
  const tiempo = { indice: 4, palabra: 'mira', existe: true, candidatas: ['miró'] };
  assert.equal(con({ miró: 0.6 }, tiempo), 'dejar');
});

test('el servidor rechaza peticiones raras y no filtra la clave', async () => {
  assert.equal(validar({ frase: 'x', sospechosas: [] }), false);
  assert.equal(validar(null), false);
  assert.equal((await decidir({}, { clave: 'k' })).estado, 400);
  const bueno = { idioma: 'es', frase: 'Suena el tefélono', sospechosas: [s] };
  assert.equal((await decidir(bueno, {})).estado, 503);
  const r = await decidir(bueno, { clave: 'SECRETO', pedir: async () => new Response('SECRETO', { status: 401 }) });
  assert.equal(r.estado, 502);
  assert.ok(!JSON.stringify(r).includes('SECRETO'));
});
