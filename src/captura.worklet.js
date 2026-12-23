// Agrupa el audio en bloques de 32 ms y los manda al hilo principal.
class Captura extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bloque = new Float32Array(512);
    this.n = 0;
  }
  process([entrada]) {
    for (const v of entrada[0] ?? []) {
      this.bloque[this.n++] = v;
      if (this.n === 512) {
        this.port.postMessage(this.bloque.slice());
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('captura', Captura);
