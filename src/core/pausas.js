// Corta el audio en frases cuando hay silencio. Trabaja con bloques de 32 ms a 16 kHz.
const PREVIOS = 8; // audio que se guarda antes de la voz, para no comerse el principio
const SILENCIO = 16; // unos 0,5 s
const MINIMO = 8;
const MAXIMO = 375; // 12 s

export function crearCortador(alCortar) {
  let ruido = 0.004;
  let frase = [];
  let previos = [];
  let callados = 0;
  let conVoz = 0;

  function cerrar() {
    if (conVoz >= MINIMO) {
      const audio = new Float32Array(frase.length * 512);
      frase.forEach((b, i) => audio.set(b, i * 512));
      alCortar(audio);
    }
    frase = [];
    callados = conVoz = 0;
  }

  return {
    /** Devuelve el volumen del bloque, de 0 a 1, para dibujarlo. */
    meter(bloque) {
      let suma = 0;
      for (const v of bloque) suma += v * v;
      const volumen = Math.sqrt(suma / bloque.length);
      const hayVoz = volumen > Math.max(0.008, ruido * 3);
      if (!hayVoz) ruido = ruido * 0.95 + volumen * 0.05;

      if (frase.length) {
        frase.push(bloque);
        if (hayVoz) { conVoz++; callados = 0; } else callados++;
        if (callados >= SILENCIO || frase.length >= MAXIMO) cerrar();
      } else if (hayVoz) {
        frase = [...previos, bloque];
        previos = [];
        conVoz = 1;
      } else {
        previos.push(bloque);
        if (previos.length > PREVIOS) previos.shift();
      }
      return Math.min(1, volumen * 8);
    },
    terminar: cerrar,
  };
}
