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
  vm.runInContext(fuente('cprDetPng') + '\n' + fuente('cprDetFoto'), ctx);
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
