// ══ COMPARADOR · LA FOTO DE LOS REMITOS DE UN PRECIO (V1171) ══════════════════════
//
// Pablo, 14/12/2026: «agregame un botoncito tipo cámara de fotos para que pueda imprimirme esto y
// mandarlo a los clientes por WA mucho más fácil y que quede prolijo».
//
// Se CORRE el botón, sacado de panel.html, con un navegador de mentira: en la computadora tiene que
// quedar copiada, en el celular tiene que abrir el compartir, y si no hay ninguna de las dos, bajarse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');

function fuente(nombre) {
  const i = PANEL.indexOf('\nfunction ' + nombre + '(');
  assert.ok(i >= 0, 'no está la función ' + nombre);
  let k = PANEL.indexOf('{', i), prof = 0;
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}' && --prof === 0) break;
  }
  return PANEL.slice(i + 1, k + 1);
}

const FOTO = { titulo: 'GOLDEN FRUITS · ⭐ Melón PC · Semana del 30/11 al 6/12', nota: '2 renglones de remito.',
  conCli: false, filas: [], tot: { bultos: '600', precio: '—', total: '$ 0,00' } };

function montar({ tactil = false, comparte = false, portapapeles = true, falla = false } = {}) {
  const pasó = { toasts: [], copiado: null, compartido: null, bajado: null, dibujado: null };
  class FakeBlob { constructor(partes, o) { this.partes = partes; this.type = o.type; } }
  class FakeFile extends FakeBlob { constructor(p, n, o) { super(p, o); this.name = n; } }
  const ctx = {
    CPR: { detFoto: FOTO },
    cprCant: (v) => new Intl.NumberFormat('es-AR').format(v),
    toast: (m, t) => pasó.toasts.push([m, t]),
    cprDetCanvas: (d) => { pasó.dibujado = d; return { toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=' }; },
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    Blob: FakeBlob, File: FakeFile, Uint8Array, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    setTimeout: () => {},
    document: { createElement: () => ({ click() { pasó.bajado = this.download; } }) },
    window: { matchMedia: () => ({ matches: tactil }) },
    navigator: {
      canShare: comparte ? () => true : undefined,
      share: (o) => { pasó.compartido = o.files[0]; return Promise.resolve(); },
      clipboard: portapapeles ? { write: (items) => {
        pasó.copiado = items[0].d;
        return falla ? Promise.reject(new Error('no')) : Promise.resolve();
      } } : undefined,
    },
  };
  if (portapapeles) ctx.window.ClipboardItem = function (d) { this.d = d; };
  ctx.ClipboardItem = ctx.window.ClipboardItem;
  vm.createContext(ctx);
  vm.runInContext(fuente('cprDetPng') + '\n' + fuente('cprDetPendientes') + '\n' + fuente('cprDetFoto'), ctx);
  return { ctx, pasó };
}
const tic = () => new Promise((r) => setImmediate(r));

test('en la computadora la imagen queda copiada como PNG, lista para pegar en WhatsApp', async () => {
  const { ctx, pasó } = montar();
  ctx.cprDetFoto();
  await tic();
  assert.equal(pasó.dibujado, FOTO, 'no dibujó lo que muestra la ventana');
  assert.equal(pasó.copiado['image/png'].type, 'image/png');
  assert.equal(pasó.bajado, null);
  assert.match(pasó.toasts[0][0], /copiada.*WhatsApp.*Ctrl\+V/);
});

test('en el celular abre el compartir, con un archivo con nombre que se entiende', async () => {
  const { ctx, pasó } = montar({ tactil: true, comparte: true });
  ctx.cprDetFoto();
  await tic();
  assert.equal(pasó.copiado, null);
  assert.equal(pasó.compartido.type, 'image/png');
  assert.equal(pasó.compartido.name, 'remitos-golden-fruits-melon-pc-semana-del-30-11-al-6-12.png');
});

test('si el navegador no deja copiar, se descarga y lo dice', async () => {
  const { ctx, pasó } = montar({ portapapeles: false });
  ctx.cprDetFoto();
  assert.match(pasó.bajado, /^remitos-.*\.png$/);
  assert.match(pasó.toasts[0][0], /descargó/);
});

test('y si copiar falla, también se descarga en vez de quedar en nada', async () => {
  const { ctx, pasó } = montar({ falla: true });
  ctx.cprDetFoto();
  await tic(); await tic();
  assert.match(pasó.bajado, /^remitos-.*\.png$/);
});

test('sin una tabla abierta no hace nada raro', () => {
  const { ctx, pasó } = montar();
  ctx.CPR.detFoto = null;
  ctx.cprDetFoto();
  assert.equal(pasó.dibujado, null);
  assert.match(pasó.toasts[0][0], /Abrí los remitos/);
});

test('el botón está en la ventana de los remitos y la foto lleva lo mismo que la tabla', () => {
  const v = PANEL.slice(PANEL.indexOf('<div class="ab-modal-overlay" id="cpr-det-modal">'));
  assert.match(v.slice(0, 3000), /id="cpr-det-foto" onclick="cprDetFoto\(\)"[^>]*>📷<\/button>/);
  const det = fuente('cprDet');
  assert.match(det, /CPR\.detFoto = \{\s*titulo: eid\('cpr-det-tit'\)\.textContent/);
  assert.match(det, /conCli: conCli/);
  // La foto dibuja la columna Cliente sólo cuando la tabla la tiene.
  assert.match(fuente('cprDetCanvas'), /if \(d\.conCli\) cols\.push\(\{ k: 'cliente'/);
});

test('el manual lo cuenta con su versión', () => {
  assert.match(PANEL, /<span class="ver">V1171<\/span> El <b>📷<\/b> de arriba de los remitos/);
  assert.match(PANEL, /Sale lo mismo que se ve en la tabla: si tiene la columna Cliente, la imagen también\./);
});

// ══ SÓLO LOS SIN PRECIO (V1172) ════════════════════════════════════════════════════
// Pablo, 14/12/2026: «con algún tick permitime que me ponga en la imagen sólo los pendientes de precio,
// así son los que reclamo y se los mando por WA».
const fila = (remito, sp, cant) => ({ fecha: '01/12/2026', remito, partida: 'P', producto: 'MELON', envase: '',
  bultos: String(cant), cant, precio: sp ? 'sin precio' : '$ 10,00', total: sp ? '—' : '$ 10,00', sp });
const MIXTA = { titulo: 'GOLDEN FRUITS · Melón', nota: '3 renglones de remito.', conCli: false,
  filas: [fila('A', true, 480), fila('B', false, 200), fila('C', true, 1200)],
  tot: { bultos: '1.880', precio: '$ 10,00', total: '$ 2.000,00' } };

test('con el tilde, la foto lleva sólo los remitos sin precio y el total de ésos', async () => {
  const { ctx, pasó } = montar();
  ctx.CPR.detFoto = MIXTA;
  ctx.CPR.detSoloSp = true;
  ctx.cprDetFoto();
  await tic();
  const d = pasó.dibujado;
  assert.deepEqual(d.filas.map((r) => r.remito), ['A', 'C']);
  assert.equal(d.pendientes, true);
  assert.equal(d.tot.bultos, '1.680');
  assert.equal(d.titulo, 'GOLDEN FRUITS · Melón · Pendientes de precio');
  assert.equal(d.nota, '2 remitos todavía sin precio, por 1.680 bultos.');
  // Lo que muestra la ventana no se tocó.
  assert.equal(ctx.CPR.detFoto.filas.length, 3);
});

test('con el tilde, el archivo dice que son pendientes', async () => {
  const { ctx, pasó } = montar({ tactil: true, comparte: true });
  ctx.CPR.detFoto = MIXTA;
  ctx.CPR.detSoloSp = true;
  ctx.cprDetFoto();
  await tic();
  assert.match(pasó.compartido.name, /^pendientes-golden-fruits-melon-pendientes-de-precio\.png$/);
});

test('sin el tilde, la foto lleva todo como antes', async () => {
  const { ctx, pasó } = montar();
  ctx.CPR.detFoto = MIXTA;
  ctx.cprDetFoto();
  await tic();
  assert.equal(pasó.dibujado, MIXTA);
});

test('con el tilde y todos con precio, avisa en vez de mandar una imagen vacía', () => {
  const { ctx, pasó } = montar();
  ctx.CPR.detFoto = { ...MIXTA, filas: [fila('B', false, 200)] };
  ctx.CPR.detSoloSp = true;
  ctx.cprDetFoto();
  assert.equal(pasó.dibujado, null);
  assert.match(pasó.toasts[0][0], /No hay remitos sin precio/);
});

test('la foto de pendientes no lleva las columnas de precio y total', () => {
  const c = fuente('cprDetCanvas');
  assert.match(c, /if \(!d\.pendientes\) cols\.push\(\{ k: 'precio'/);
});

test('el tilde está al lado del 📷, aparece sólo si hay sin precio y recuerda cómo quedó', () => {
  const v = PANEL.slice(PANEL.indexOf('<div class="ab-modal-overlay" id="cpr-det-modal">')).slice(0, 3500);
  assert.match(v, /<input type="checkbox" id="cpr-det-solosp" onchange="CPR\.detSoloSp = this\.checked"> sólo los sin precio<\/label>/);
  const det = fuente('cprDet');
  assert.match(det, /eid\('cpr-det-solosp-lbl'\)\.style\.display = hayPend \? 'inline-flex' : 'none';/);
  assert.match(det, /eid\('cpr-det-solosp'\)\.checked = !!CPR\.detSoloSp;/);
});

test('el manual cuenta el tilde con su versión, y que vive en memoria: queda hasta que se lo saca o se recarga la página', () => {
  assert.match(PANEL, /<span class="ver">V1172<\/span> Si hay remitos sin precio, al lado del 📷 aparece el tilde <b>sólo los sin precio<\/b>/);
  assert.match(PANEL, /La tabla de la pantalla no cambia\. El tilde '\r?\n  \+ 'queda puesto para los próximos hasta que lo saques o recargues la página\.<\/li>'/);
  assert.ok(!/localStorage[^\n]*detSoloSp|detSoloSp[^\n]*localStorage/.test(PANEL), 'no se guarda en el navegador');
});
