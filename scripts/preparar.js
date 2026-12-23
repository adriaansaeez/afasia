// Deja listos los datos que usa la web: listas de palabras y el modelo de español.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PUBLICACION = 'https://github.com/adriaansaeez/afasia/releases/download/modelo-v1';
const HUELLA = 'e1e58165c2e6413a0fd870ea4f3be6b495939c7c818b832a6041142ba5709f19';

mkdirSync('public/datos', { recursive: true });
for (const [idioma, paquete] of [['es', 'an-array-of-spanish-words'], ['en', 'an-array-of-english-words']]) {
  writeFileSync(`public/datos/palabras-${idioma}.txt`, require(paquete).join('\n'));
  copyFileSync(`datos/frecuentes-${idioma}.txt`, `public/datos/frecuentes-${idioma}.txt`);
}

const carpeta = 'public/modelos/beto';
const destino = `${carpeta}/onnx/model_quantized.onnx`;
const huella = (datos) => createHash('sha256').update(datos).digest('hex');
mkdirSync(`${carpeta}/onnx`, { recursive: true });
for (const f of ['config.json', 'tokenizer.json', 'tokenizer_config.json']) copyFileSync(`datos/beto/${f}`, `${carpeta}/${f}`);

if (existsSync(destino) && huella(readFileSync(destino)) === HUELLA) {
  console.log('El modelo de español ya está descargado.');
} else {
  console.log('Descargando el modelo de español (134 MB)…');
  const r = await fetch(`${PUBLICACION}/beto-q8.onnx`);
  if (!r.ok) throw new Error(`La descarga ha fallado con el error ${r.status}.`);
  const datos = Buffer.from(await r.arrayBuffer());
  if (huella(datos) !== HUELLA) throw new Error('El archivo descargado no es el esperado. Vuelve a intentarlo.');
  writeFileSync(destino, datos);
}
console.log('Listo. Ahora ejecuta «npm start».');
