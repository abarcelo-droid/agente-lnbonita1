// ══ P&L ABASTO · LA SOLAPA «🔎 BUSCAR ASIENTOS» (V1174) ══════════════════════════════
//
// Pablo, 15/12/2026: «el buscador de asientos ponelo como un submenú al lado de No balancea, y en ese
// submenú agreguemos la posibilidad de buscar registraciones por asientos, por ejemplo ver un detalle de
// todos los movimientos de un determinado rubro en un período seleccionado. Es como hacer doble clic en
// el rubro en el período, pero en otra pantalla».
//
// Se CORREN las funciones del panel con una pantalla de mentira: qué se pide al servidor, con qué
// período, y adónde se muda el cuerpo de la ventana de asientos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');

function fuente(firma) {
  const i = PANEL.indexOf(firma);
  assert.ok(i >= 0, 'no está: ' + firma);
  let prof = 0, k = PANEL.indexOf('{', i);
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}') { prof--; if (prof === 0) break; }
  }
  return PANEL.slice(i, k + 1);
}

const FUNCS = ['function plaMesTxt(m){', 'function plaDetalleAjustes(d, rubro, desde, hasta){',
  'function plaDetUrl(extra){', 'function plaDetalle(tipo, clave, mes){', 'function plaBuscarAsientos(){',
  'function plaDetEn(donde){', 'function plaBaPreparar(){', 'function plaBaTodo(){', 'function plaBaPeriodo(){',
  'function plaBaCuentas(){', 'function plaBaRubro(){', 'function plaBaAbrir(b){', 'function plaBaEntrar(){'];

const DATOS = () => ({
  meses_disponibles: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
  desde: '2026-09', hasta: '2026-12', meses: ['2026-12', '2026-11', '2026-10', '2026-09'],
  rubros: [{ k: 'ventas', label: 'VENTAS' }, { k: 'costos_fijos', label: 'COSTOS FIJOS' }],
  cuentas: [],
  ajustes: [{ rubro: 'costos_fijos', nombre: 'Amortización', meses: { '2026-10': -500, '2026-12': -700 } }],
});
const CUENTAS = { rubros: [], cuentas: [
  { cuenta: '5.1.01', nombre: 'ALQUILERES', rubro: 'costos_fijos' },
  { cuenta: '5.1.02', nombre: 'SEGUROS', rubro: 'costos_fijos' },
  { cuenta: '4.1.01', nombre: 'VENTAS FRUTA', rubro: 'ventas' },
  { cuenta: '4.9.01', nombre: 'OTROS INGRESOS', rubro: 'utilidad', tambien_ventas: 1 }] };

function montar({ datos = DATOS(), cuentas = CUENTAS } = {}) {
  const els = {};
  const el = (id) => els[id] || (els[id] = {
    id, value: '', textContent: '', style: {}, parentNode: null, checked: false, _html: '',
    get innerHTML() { return this._html; },
    set innerHTML(v) {
      this._html = v;
      // Un <select>: el valor es el primero, como en el navegador, y options cuenta los <option>.
      if (/^pla-ba-(desde|hasta|rubro|cuenta)$/.test(this.id)) {
        const m = /<option value="([^"]*)"/.exec(v); this.value = m ? m[1] : '';
      }
    },
    get options() { return { length: (this._html.match(/<option/g) || []).length }; },
    appendChild(c) { c.parentNode = this; },
  });
  // El cuerpo arranca adentro de la ventana, como en el HTML.
  el('pla-det-cuerpo').parentNode = el('pla-det-caja');
  const pasó = { pedidos: [], toasts: [], ventana: 0, apis: [] };
  const PLA = { datos, cuentas: cuentas, detalle: null, pend: {} };
  const ctx = new Function('PLA', 'eid', 'escH', 'toast', 'api', 'plaDetPedir', 'sgModalArriba', 'plaFechaTxt',
    [/^var PLA_MES = .*;\r?$/m.exec(PANEL)[0], ...FUNCS.map(fuente),
      'return { ' + FUNCS.map((f) => /function (\w+)/.exec(f)[1]).join(', ') + ' };'].join('\n'));
  const F = ctx(PLA, el, (s) => String(s == null ? '' : s), (m) => pasó.toasts.push(m),
    (url) => { pasó.apis.push(url); return { then: (fn) => fn({ ok: true, data: CUENTAS }) }; },
    () => pasó.pedidos.push({ ...PLA.detalle, url: F.plaDetUrl(), en: el('pla-det-cuerpo').parentNode.id }),
    () => { pasó.ventana++; }, String);
  return { F, PLA, el, pasó };
}

test('al entrar, el período arranca en TODO el libro y están los rubros', () => {
  const { F, el } = montar();
  F.plaBaEntrar();
  assert.equal(el('pla-ba-desde').value, '2026-07');
  assert.equal(el('pla-ba-hasta').value, '2026-12');
  assert.match(el('pla-ba-rubro').innerHTML, /<option value="ventas">VENTAS<\/option><option value="costos_fijos">COSTOS FIJOS<\/option>/);
});

test('un rubro en un período: lo mismo que el doble clic, en la solapa', () => {
  const { F, el, pasó } = montar();
  F.plaBaEntrar();
  el('pla-ba-desde').value = '2026-10'; el('pla-ba-hasta').value = '2026-11';
  el('pla-ba-rubro').value = 'costos_fijos';
  F.plaBaRubro();
  const p = pasó.pedidos.at(-1);
  assert.equal(p.url, '/api/pl-abasto/detalle?rubro=costos_fijos&desde=2026-10&hasta=2026-11&orden=fecha&desc=1');
  assert.equal(p.en, 'pla-ba-res', 'el resultado no quedó en la solapa');
  assert.equal(pasó.ventana, 0, 'abrió la ventana en vez de mostrarlo en la solapa');
  assert.equal(p.titulo, 'COSTOS FIJOS — de Oct 2026 a Nov 2026');
  // Los ajustes manuales del rubro entran, como en el doble clic: los del período y nada más.
  assert.deepEqual(p.ajustes.map((a) => a.mes + ' ' + a.debe), ['2026-10 500']);
  assert.equal(el('pla-ba-vacio').style.display, 'none');
});

test('elegida una cuenta, se miran sólo sus movimientos', () => {
  const { F, el, pasó } = montar();
  F.plaBaEntrar();
  el('pla-ba-rubro').value = 'costos_fijos';
  F.plaBaCuentas();
  assert.match(el('pla-ba-cuenta').innerHTML, /Todas las del rubro \(2\)/);
  assert.match(el('pla-ba-cuenta').innerHTML, /<option value="5\.1\.02">5\.1\.02 · SEGUROS<\/option>/);
  assert.ok(!/VENTAS FRUTA/.test(el('pla-ba-cuenta').innerHTML), 'trajo cuentas de otro rubro');
  el('pla-ba-cuenta').value = '5.1.02';
  F.plaBaRubro();
  const p = pasó.pedidos.at(-1);
  assert.match(p.url, /^\/api\/pl-abasto\/detalle\?cuenta=5\.1\.02&desde=2026-07&hasta=2026-12&/);
  assert.equal(p.titulo, '5.1.02 · SEGUROS — de Jul 2026 a Dic 2026 (todo el libro)');
});

test('en VENTAS entran también las cuentas que suman a ventas desde otro rubro', () => {
  const { F, el } = montar();
  F.plaBaEntrar();
  el('pla-ba-rubro').value = 'ventas';
  F.plaBaCuentas();
  assert.match(el('pla-ba-cuenta').innerHTML, /VENTAS FRUTA/);
  assert.match(el('pla-ba-cuenta').innerHTML, /OTROS INGRESOS/);
});

test('buscar un asiento usa el período de la solapa, y lo dice', () => {
  const { F, el, pasó } = montar();
  F.plaBaEntrar();
  el('pla-asi-q').value = 'peña';
  F.plaBuscarAsientos();
  let p = pasó.pedidos.at(-1);
  assert.match(p.url, /^\/api\/pl-abasto\/detalle\?buscar=pe%C3%B1a&desde=2026-07&hasta=2026-12&/);
  assert.equal(p.titulo, 'Asientos que dicen «peña» — de Jul 2026 a Dic 2026 (todo el libro)');
  assert.deepEqual(p.ajustes, [], 'buscando, un ajuste manual no es un asiento');
  // Elegido al revés, se da vuelta.
  el('pla-ba-desde').value = '2026-12'; el('pla-ba-hasta').value = '2026-09';
  F.plaBuscarAsientos();
  p = pasó.pedidos.at(-1);
  assert.match(p.url, /&desde=2026-09&hasta=2026-12&/);
  // Sin texto no busca.
  el('pla-asi-q').value = '  ';
  const n = pasó.pedidos.length;
  F.plaBuscarAsientos();
  assert.equal(pasó.pedidos.length, n);
  assert.match(pasó.toasts.at(-1), /Escribí qué asiento buscar/);
});

test('si el período se sale del que tiene cargado el cuadro, avisa que faltan ajustes', () => {
  const { F, el } = montar();
  F.plaBaEntrar();
  el('pla-ba-rubro').value = 'costos_fijos';
  F.plaBaRubro();   // todo el libro: de julio, y el cuadro arranca en septiembre
  assert.match(el('pla-ba-tit').innerHTML, /Los ajustes manuales del rubro entran sólo de Sep 2026 a Dic 2026/);
  el('pla-ba-desde').value = '2026-10'; el('pla-ba-hasta').value = '2026-12';
  F.plaBaRubro();
  assert.ok(!/ajustes manuales/.test(el('pla-ba-tit').innerHTML), 'avisa aunque el período está entero en el cuadro');
});

test('el doble clic en el cuadro se lleva el cuerpo a la ventana, y al volver la solapa lo recupera', () => {
  const { F, el, pasó } = montar();
  F.plaBaEntrar();
  el('pla-ba-rubro').value = 'costos_fijos';
  F.plaBaRubro();
  assert.equal(el('pla-det-cuerpo').parentNode.id, 'pla-ba-res');
  F.plaDetalle('rubro', 'ventas', '2026-11');
  assert.equal(el('pla-det-cuerpo').parentNode.id, 'pla-det-caja', 'el doble clic abrió una ventana vacía');
  assert.equal(pasó.ventana, 1);
  const n = pasó.pedidos.length;
  F.plaBaEntrar();
  assert.equal(el('pla-det-cuerpo').parentNode.id, 'pla-ba-res');
  assert.equal(pasó.pedidos.length, n + 1);
  assert.match(pasó.pedidos.at(-1).url, /rubro=costos_fijos/, 'no volvió a pedir lo último de la solapa');
});

test('la solapa está al lado de No balancea, y el buscador se fue de la barra del Resultado', () => {
  assert.match(PANEL, /onclick="plaTab\('nobalancea'\)">No balancea<\/div>\r?\n\s*<div class="pla-tab" data-pla="asientos" onclick="plaTab\('asientos'\)">🔎 Buscar asientos<\/div>/);
  assert.match(fuente('function plaTab(t){'), /if \(t === 'asientos'\) plaBaEntrar\(\);/);
  const resultado = PANEL.slice(PANEL.indexOf('<div class="pla-pane on" id="pla-pane-resultado">'),
    PANEL.indexOf('<div class="pla-pane" id="pla-pane-rubros">'));
  assert.ok(!/pla-asi-q/.test(resultado), 'el buscador sigue en la barra del Resultado');
  assert.equal((PANEL.match(/id="pla-asi-q"/g) || []).length, 1);
  // El cuerpo es uno solo, y sus estilos van por el cuerpo: mudado, no puede quedar sin ninguno.
  assert.equal((PANEL.match(/id="pla-det-cuerpo"/g) || []).length, 1);
  assert.ok(!/#pla-detalle-modal [.#a-z]/.test(PANEL), 'queda un estilo colgado de la ventana');
  assert.match(PANEL, /#pla-det-cuerpo \.pla-det-fila\{cursor:pointer\}/);
});

test('el manual cuenta la solapa con su versión', () => {
  const M = PANEL.slice(PANEL.indexOf("SG_MANUAL.plabasto"));
  assert.match(M, /<h3>🔎 Buscar asientos <span class="ver">V1174<\/span><\/h3>/);
  assert.match(M, /<b>Los movimientos de un rubro<\/b>: elegís el rubro y <b>Ver movimientos<\/b> trae todos sus asientos del '/);
});
