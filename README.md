# afasIA

Transcribe lo que dices en el navegador, detecta las palabras que no encajan y las sustituye por la que probablemente querías decir. Funciona en español e inglés.

> Suena el **teléfono** ~~tefélono~~ y no encuentro las gafas.

Las personas con afasia a veces dicen una palabra por otra, o una que no existe. afasIA cambia la palabra solo cuando está muy segura, deja siempre a la vista la original y, en los demás casos, ofrece opciones para elegir.

Es una demo. No es un producto sanitario y todavía no se ha probado con voz de personas con afasia.

## Ponerla en marcha

Necesitas Node 22 o posterior y una clave de [TypeSafe](https://console.typesafe.ai).

```sh
npm install
cp .env.example .env   # y escribe tu clave dentro
npm run preparar       # descarga el modelo de español (134 MB)
npm start              # http://localhost:8787
```

La primera vez que pulses **Hablar** se descarga el modelo de voz: unos 1,3 GB con WebGPU, o 670 MB sin ella. Después queda guardado en el navegador.

## Cómo funciona

1. **Voz a texto, en tu equipo.** [Parakeet v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) transcribe cada frase al hacer una pausa.
2. **Palabras dudosas, en tu equipo.** Un modelo de lenguaje pequeño tapa cada palabra y calcula cuáles encajarían en el hueco. Combina eso con el parecido del sonido para proponer candidatas.
3. **Decisión, con Jev.** [Jev](https://typesafe.ai) elige entre las candidatas o decide dejar la palabra como está. Con un 80 % de confianza o más se cambia; con menos, se sugiere.

El audio no sale del equipo. Cuando hay una palabra dudosa, se envían a TypeSafe esa frase y la anterior. La clave está solo en el servidor local (`server/`), que nunca la manda al navegador.

## Resultados

Con las frases de `test/`, escritas para este proyecto:

| | Español | Inglés |
| --- | --- | --- |
| Frases con un error | 30 | 20 |
| Corregidas solas | 21 | 14 |
| Palabra correcta entre las sugerencias | 2 | 2 |
| Cambios equivocados | 1 | 0 |
| Frases correctas modificadas | 0 de 20 | 0 de 14 |

Son pocas frases, y parte de los ajustes se eligieron mirando estos mismos resultados, así que con frases nuevas lo normal es que acierte menos. Para repetir la medición:

```sh
npm run evaluar -- es test/frases-es.json --detalle
npm run evaluar -- en test/frases-en.json --detalle
```

## Límites conocidos

- El modelo de voz puede «arreglar» por su cuenta una palabra inventada, o transcribirla de otra forma.
- Si una palabra equivocada encaja bien en la frase, no se detecta.
- El servidor solo escucha en tu equipo. Antes de publicarlo en internet hay que añadir control de acceso y límites de uso, porque cada consulta gasta tu clave.

## Desarrollo

`npm run dev` arranca la web con recarga automática y `npm test` pasa las pruebas.

## Licencias

El código es [MIT](LICENSE). Los modelos y datos tienen la suya:

- [BETO](https://huggingface.co/dccuchile/bert-base-spanish-wwm-cased), de la Universidad de Chile, convertido a ONNX y comprimido a 8 bits. Sus autores indican CC BY 4.0 y piden revisar los textos de origen antes de un uso comercial.
- [Parakeet v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), de NVIDIA: CC BY 4.0.
- [DistilBERT](https://huggingface.co/distilbert/distilbert-base-cased): Apache 2.0.
- `datos/frecuentes-*.txt`: derivadas de [wordfreq](https://github.com/rspeer/wordfreq), CC BY-SA 4.0.
