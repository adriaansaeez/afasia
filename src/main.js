import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './estilos.css';
import urlCaptura from './captura.worklet.js?worker&url';
import { TEXTOS } from './textos.js';
import { igualarMayusculas } from './core/texto.js';
import { interpretar } from './core/jev.js';
import { crearCortador } from './core/pausas.js';

const $ = (id) => document.getElementById(id);
const PROGRESO = { texto: 'cargandoTexto', voz: 'cargandoVoz' };
let idioma = document.querySelector('[name=idioma]:checked').value;
const t = () => TEXTOS[idioma];

function decir(mensaje, error = false) {
  $('estado').textContent = mensaje;
  $('estado').classList.toggle('error', error);
}

/** Envuelve un worker para llamarlo como una función que devuelve una promesa. */
function conectar(worker, nombre) {
  const pendientes = new Map();
  let ultimo = 0;
  const fallar = (error) => {
    for (const p of pendientes.values()) p.reject(error);
    pendientes.clear();
  };
  worker.onerror = (e) => fallar(new Error(e.message));
  worker.onmessage = ({ data }) => {
    if (data.tipo === 'progreso') {
      const mensaje = data.p < 1 ? `${t()[PROGRESO[nombre]]}: ${Math.floor(data.p * 100)} %` : `${t().abriendo}…`;
      if (!data.idioma || data.idioma === idioma) decir(mensaje);
      return;
    }
    const p = pendientes.get(data.id);
    pendientes.delete(data.id);
    data.error ? p?.reject(new Error(data.error)) : p?.resolve(data);
  };
  return (mensaje, transferir = []) =>
    new Promise((resolve, reject) => {
      const id = ++ultimo;
      pendientes.set(id, { resolve, reject });
      worker.postMessage({ id, ...mensaje }, transferir);
    });
}

const corrector = conectar(new Worker(new URL('./workers/texto.worker.js', import.meta.url), { type: 'module' }), 'texto');
let voz;

async function preguntarJev(cuerpo) {
  const inicio = performance.now();
  const r = await fetch('/api/decidir', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
  const datos = await r.json();
  if (!r.ok) throw new Error(datos.error);
  return { answers: datos.answers, ms: Math.round(performance.now() - inicio) };
}

// ---- Mostrar el texto ----

let abierta; // palabra cuyas opciones se están mostrando

function pintarPalabra(boton, estado) {
  const cambiada = estado.actual !== estado.dicha;
  boton.className = `palabra ${cambiada ? 'cambiada' : 'dudosa'}`;
  boton.replaceChildren();
  if (cambiada) {
    const ruby = document.createElement('ruby');
    const rt = document.createElement('rt');
    rt.textContent = estado.dicha;
    const elegida = document.createElement('span');
    elegida.textContent = estado.actual;
    ruby.append(elegida, rt);
    boton.append(ruby);
  } else boton.textContent = estado.dicha;
}

function abrirOpciones(boton, estado) {
  abierta = { boton, estado };
  const caja = $('opciones');
  caja.replaceChildren(
    ...[...estado.opciones, estado.dicha].map((palabra) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = palabra === estado.dicha ? `${t().dicho}: ${palabra}` : palabra;
      b.setAttribute('aria-current', String(palabra === estado.actual));
      b.onclick = () => {
        estado.actual = palabra;
        pintarPalabra(abierta.boton, estado);
        caja.hidePopover();
        boton.focus();
      };
      return b;
    }),
  );
  caja.showPopover();
  const r = boton.getBoundingClientRect();
  const { offsetWidth: ancho, offsetHeight: alto } = caja;
  caja.style.left = `${Math.max(8, Math.min(r.left, innerWidth - ancho - 8))}px`;
  caja.style.top = `${r.bottom + 8 + alto > innerHeight ? Math.max(8, r.top - alto - 8) : r.bottom + 8}px`;
}

function pintarFrase(p, trozos, decisiones) {
  const porIndice = new Map(decisiones.filter((d) => d.accion !== 'dejar').map((d) => [d.indice, d]));
  p.replaceChildren(
    ...trozos.map((trozo, i) => {
      const d = porIndice.get(i);
      if (!d) return trozo.texto;
      const opciones = d.opciones.map((o) => igualarMayusculas(o.palabra, trozo.texto));
      const estado = { dicha: trozo.texto, opciones, actual: d.accion === 'cambiar' ? opciones[0] : trozo.texto };
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.onclick = () => abrirOpciones(boton, estado);
      pintarPalabra(boton, estado);
      return boton;
    }),
  );
}

// ---- Revisar una frase ----

let cola = Promise.resolve();
let anterior = '';
let sesion = 0;

function anadir(texto, msVoz) {
  $('vacio').hidden = true;
  $('borrar').hidden = false;
  const lengua = idioma;
  const turno = sesion;
  for (const frase of texto.match(/[^.!?…]+[.!?…]*\s*/g) ?? []) {
    if (!frase.trim()) continue;
    const p = document.createElement('p');
    p.lang = lengua;
    p.className = 'pendiente';
    p.textContent = frase.trim();
    $('texto').append(p);
    p.scrollIntoView({ block: 'end' });
    // En cola, para que cada frase tenga como contexto la anterior.
    cola = cola.then(() => (turno === sesion ? revisar(p, frase.trim().slice(0, 600), lengua, msVoz) : undefined));
  }
}

async function revisar(p, frase, lengua, msVoz) {
  try {
    const { trozos, sospechosas, ms } = await corrector({ idioma: lengua, frase });
    const tiempos = { voz: msVoz, local: ms };
    if (sospechosas.length) {
      const { answers, ms: msJev } = await preguntarJev({ frase, idioma: lengua, contexto: anterior, sospechosas });
      tiempos.jev = msJev;
      pintarFrase(p, trozos, interpretar(sospechosas, answers));
    }
    decir(t().tiempos(tiempos));
  } catch (e) {
    decir(`${t().errorJev} ${e.message}`, true);
  }
  p.classList.remove('pendiente');
  anterior = frase;
}

// ---- Micrófono ----

let grabacion;

async function empezar() {
  let flujo;
  try {
    flujo = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch {
    return decir(t().errorMicro, true);
  }
  try {
    voz ??= conectar(new Worker(new URL('./workers/voz.worker.js', import.meta.url), { type: 'module' }), 'voz');
    decir(`${t().cargandoVoz}…`);
    await voz({});
  } catch (e) {
    console.error(e);
    flujo.getTracks().forEach((pista) => pista.stop());
    return decir(`${t().errorVoz} (${e.message})`, true);
  }

  const contexto = new AudioContext({ sampleRate: 16000 });
  await contexto.audioWorklet.addModule(urlCaptura);
  const nodo = new AudioWorkletNode(contexto, 'captura');
  const cortador = crearCortador(async (audio) => {
    const turno = sesion;
    decir(t().transcribiendo);
    try {
      const { texto, ms } = await voz({ audio }, [audio.buffer]);
      if (texto && turno === sesion) anadir(texto, ms);
      else decir(grabacion ? t().escuchando : t().listo);
    } catch (e) {
      console.error(e);
      decir(t().errorVoz, true);
    }
  });
  nodo.port.onmessage = ({ data }) => $('hablar').style.setProperty('--nivel', cortador.meter(data));
  contexto.createMediaStreamSource(flujo).connect(nodo);

  $('hablar').setAttribute('aria-pressed', 'true');
  $('hablar-texto').textContent = t().parar;
  decir(t().escuchando);
  grabacion = () => {
    grabacion = undefined;
    nodo.port.onmessage = null;
    flujo.getTracks().forEach((pista) => pista.stop());
    contexto.close();
    $('hablar').style.setProperty('--nivel', 0);
    $('hablar').setAttribute('aria-pressed', 'false');
    $('hablar-texto').textContent = t().hablar;
    decir(t().listo);
    cortador.terminar();
  };
}

$('hablar').onclick = async () => {
  if (grabacion) return grabacion();
  $('hablar').disabled = true;
  await empezar().catch((e) => decir(e.message, true));
  $('hablar').disabled = false;
};

// ---- Resto de controles ----

$('escribir').onsubmit = (e) => {
  e.preventDefault();
  const texto = $('entrada').value.trim();
  if (!texto) return;
  $('entrada').value = '';
  anadir(texto);
};
$('ejemplo').onclick = () => anadir(t().ejemplo);
$('borrar').onclick = () => {
  sesion++;
  anterior = '';
  $('texto').replaceChildren();
  $('vacio').hidden = false;
  $('borrar').hidden = true;
  decir(t().listo);
};

function traducir() {
  document.documentElement.lang = idioma;
  for (const e of document.querySelectorAll('[data-t]')) e.textContent = t()[e.dataset.t];
  $('ejemplo').textContent = `${t().probar} ${t().ejemplo}`;
  $('entrada').placeholder = t().hueco;
  $('hablar-texto').textContent = grabacion ? t().parar : t().hablar;
}

async function cambiarIdioma(nuevo) {
  idioma = nuevo;
  anterior = '';
  traducir();
  decir(`${t().cargandoTexto}…`);
  try {
    await corrector({ idioma: nuevo });
    if (idioma === nuevo) decir(t().listo);
  } catch (e) {
    console.error(e);
    if (idioma === nuevo) decir(t().errorTexto, true);
  }
}
for (const r of document.querySelectorAll('[name=idioma]')) r.onchange = () => cambiarIdioma(r.value);
cambiarIdioma(idioma);
