// ══ QUÉ COMPROBANTE SE ESTÁ PAGANDO, A LA VISTA (V1156) ══════════════════════
//
// Pablo, 4/12/2026: «necesito que cuando consultamos el estado de la confección del
// pago figuren los datos de tipo y factura que se están solicitando. Es importante
// para el seguimiento».
//
// El tipo y el número de comprobante se cargaban al pedir el pago y después no
// aparecían en ningún lado: ni en la ficha, ni en las listas, ni en el mail del que
// confecciona. Se prueba ejecutando las funciones de verdad.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const SP = leer('src/rutas/sp.js');
const PANEL = leer('src/panel.html');

function fuente(txt, firma) {
  const i = txt.indexOf(firma);
  assert.ok(i >= 0, 'no está: ' + firma);
  let prof = 0, k = txt.indexOf('{', i);
  for (; k < txt.length; k++) {
    if (txt[k] === '{') prof++;
    else if (txt[k] === '}') { prof--; if (prof === 0) break; }
  }
  return txt.slice(i, k + 1);
}

const front = new Function(fuente(PANEL, 'function spComprobanteTxt(s) {') + '\nreturn spComprobanteTxt;')();
const back = new Function(fuente(SP, 'function comprobanteTxt(sol) {') + '\nreturn comprobanteTxt;')();

test('el comprobante se arma igual en la pantalla y en el mail', () => {
  for (const f of [front, back]) {
    assert.equal(f({ comprobante_tipo: 'Factura A', comprobante_numero: '0001-00012345' }), 'Factura A Nº 0001-00012345');
    assert.equal(f({ comprobante_tipo: 'Factura A', comprobante_numero: '' }), 'Factura A');
    assert.equal(f({ comprobante_tipo: '', comprobante_numero: '123' }), 'Comprobante Nº 123');
    assert.equal(f({ comprobante_tipo: '  ', comprobante_numero: null }), '');
    assert.equal(f({}), '');
  }
});

test('la ficha de la solicitud lo muestra, y dice «no informado» si falta', () => {
  const i = PANEL.indexOf('function spDetalleRender() {');
  const f = PANEL.slice(i, i + 6000);
  assert.match(f, />Comprobante: '\s*\+ \(spComprobanteTxt\(s\) \? '<strong>' \+ spEsc\(spComprobanteTxt\(s\)\) \+ '<\/strong>'/);
  assert.match(f, /no informado/);
});

test('la lista lo lleva debajo del concepto', () => {
  assert.match(PANEL, /\(spComprobanteTxt\(s\) \? '<div style="color:var\(--mut\);font-size:10\.5px;margin-top:2px">🧾 '/);
});

test('el mail de cada paso lo lleva, sin repetirlo si la plantilla ya lo trae', () => {
  const f = fuente(SP, 'function avisarPaso(def, sol, pasoClave, eventoId) {');
  assert.match(f, /const cbte = comprobanteTxt\(sol\);\s*if \(cbte && texto\.indexOf\(cbte\) === -1\) texto = insertar\(texto, 'Comprobante: ' \+ cbte\);/);
  // Y queda disponible como {{comprobante}} para quien escriba una plantilla.
  assert.match(fuente(SP, 'function varsDe(sol, extra) {'), /comprobante: comprobanteTxt\(sol\),/);
});

test('el manual lo cuenta con su versión', () => {
  assert.match(PANEL, /Cargá el <strong>tipo y número de comprobante<\/strong> que se paga[^]*?V1156/);
});
