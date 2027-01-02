// ══ COMPARADOR · LA VALORIZACIÓN DE LO SIN PRECIO (V1177) ══════════════════════════════
//
// Pablo, 28/12/2026: «la valorización de los bultos sin cerrar precio estimada. O sea, X cliente si cierra lo que
// debe a tanta plata y cancela a ese dinero todos los bultos pendientes, abajo debería aparecer cuánto es la
// valorización total, solamente a modo informativo y opcional».
//
// Se CORRE la ventana de los remitos sacada de panel.html, con un DOM de mentira que, como el navegador, arma los
// elementos que trae el HTML de la ventana (con su value, su checked y si se ven), y se le escribe y se le tilda
// corriendo lo que dicen sus onchange y oninput. Cada frase del manual tiene su test acá.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.LNB_RAIZ || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const PANEL = leer('src/panel.html');

// Una función de panel.html por su firma, balanceando llaves. Tiene que estar una sola vez.
function fuente(firma) {
  const i = PANEL.indexOf(firma);
  assert.ok(i >= 0, 'no está en el panel: ' + firma);
  assert.equal(PANEL.indexOf(firma, i + 1), -1, 'está dos veces en el panel: ' + firma);
  let prof = 0, k = PANEL.indexOf('{', i);
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}') { prof--; if (prof === 0) break; }
  }
  return PANEL.slice(i, k + 1);
}
const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i >= 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i + desde.length);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
// El manual, leído corrido (está escrito como cadenas de JS sumadas).
const MANUAL = trozo(PANEL, "SG_MANUAL.precios = { titulo: 'Comparador de precios'", '\n};');
const corrido = (s) => s.replace(/'\r?\n\s*\+ '/g, '');
const LI = corrido(trozo(MANUAL, '<li><span class="ver">V1177</span>', '</li>'));
const dice = (frase) => assert.ok(LI.includes(frase), 'el manual ya no dice: «' + frase.slice(0, 90) + '…»');

// ── la ventana, corriendo ───────────────────────────────────────────────────────────────
const desH = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const CONSTANTES = [...PANEL.matchAll(/\nvar CPR_[A-Z_]+ = [^\n]*;/g)].map((m) => m[0]).join('');
// Y los que arman el árbol del mapa (cprArbol / cprArbolGrupos), para abrir los renglones como los arma el panel.
const FNS = ['cprDet', 'cprDetVal', 'cprDetValorizar', 'cprDetValCuenta', 'cprAcuNota', 'cprEqNota', 'cprEqTxt', 'cprCelda', 'cprSumar',
  'cprPrecio', 'cprNombre', 'cprPlata', 'cprCant', 'spMontoFormatear', 'spMontoEntero', 'spMontoValor', 'spMontoTexto', 'escH', 'plaFechaTxt',
  'cprArbol', 'cprArbolGrupos', 'cprArMapa', 'cprArClave', 'cprLunes', 'cprSemanaTxt', 'cprDiaTxt'];

function ventana(CPR) {
  const dom = {}, hijos = new Set(), pasó = { api: [], guardado: [], toasts: [] };
  const nuevo = (id, a = {}) => {
    const s = new Set();
    return { id, attrs: a, value: a.value ?? '', checked: 'checked' in a, textContent: '', innerHTML: '', selectionStart: 0,
      style: { display: /display:\s*none/.test(a.style || '') ? 'none' : '' }, setSelectionRange(x) { this.selectionStart = x; }, addEventListener() {}, focus() {},
      classList: { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) } };
  };
  for (const id of ['cpr-det-tit', 'cpr-det-solosp-lbl', 'cpr-det-solosp', 'cpr-det-modal']) dom[id] = nuevo(id);
  // El cuerpo: al ponerle el HTML, sus elementos con id pasan a existir y los de antes dejan de existir.
  let html = '';
  dom['cpr-det-cuerpo'] = Object.defineProperty(nuevo('cpr-det-cuerpo'), 'innerHTML', {
    get: () => html,
    set: (h) => {
      html = h;
      for (const id of hijos) delete dom[id];
      hijos.clear();
      for (const m of h.matchAll(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)) {
        const a = { tag: m[1] };
        for (const x of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) a[x[1]] = x[2] === undefined ? '' : desH(x[2]);
        if (a.id) { dom[a.id] = nuevo(a.id, a); hijos.add(a.id); }
      }
    },
  });
  const env = {
    CPR, eid: (id) => dom[id] || null,
    api: (...a) => { pasó.api.push(a); return Promise.resolve({}); },
    localStorage: { getItem: () => null, setItem: (k, v) => pasó.guardado.push([k, v]), removeItem: (k) => pasó.guardado.push([k]) },
    toast: (...a) => pasó.toasts.push(a),
  };
  const cuerpo = CONSTANTES + '\n' + FNS.map((f) => fuente('function ' + f + '(')).join('\n') + '\nreturn {' + FNS.join(',') + '};';
  const fns = new Function(...Object.keys(env), cuerpo)(...Object.values(env));
  // Lo que hace el navegador con un onchange o un oninput escrito en el HTML: lo corre con `this` = el elemento.
  const correr = (el, ev) => new Function(...Object.keys(fns), 'return function(){ ' + el.attrs[ev] + ' };')(...Object.values(fns)).call(el);
  const el = (id) => dom[id] || null;
  return {
    fns, el, pasó, CPR,
    tildar: (on) => { const x = el('cpr-det-val'); x.checked = on; correr(x, 'onchange'); },
    escribir: (txt) => { const x = el('cpr-det-val-p'); x.value = txt; x.selectionStart = txt.length; correr(x, 'oninput'); },
    // Lo que se lee en la caja: el precio escrito, la cuenta y el total, y si se ve.
    caja: () => ({ ve: el('cpr-det-val-in').style.display !== 'none', tilde: el('cpr-det-val').checked, precio: el('cpr-det-val-p').value,
      sinPrecio: el('cpr-det-val-sp').textContent, total: el('cpr-det-val-tot').innerHTML }),
  };
}

// Los remitos de un cliente en un renglón del mapa; `otros`, los de los demás clientes de ese renglón (suman en el
// Promedio). Abre la ventana en la columna del cliente (o, con promedio: true, en la del Promedio).
const CLI = 'CLIENTE A S.A.', BLANCO = 'BLANCO 13 KG. BANDEJA CARTON', AMARILLO = 'AMARILLO 13 KG';
const R = (cantidad, precio, o = {}) => ({ fecha: '2026-12-08', clave: 'A', cliente: CLI, remito: '0001-00000100', partida: '1260000001',
  familia: 'MELON', producto: BLANCO, envase: 'CAJA 13 KG.', cantidad, precio, total: precio ? cantidad * precio : 0, ...o });
// La foto que mandó Pablo: 396 bultos a $ 34.000 y 2.244 todavía sin precio.
const PABLO = () => [R(396, 34000)].concat([462, 528, 198, 66, 66, 726, 198].map((q, i) => R(q, 0, { fecha: '2026-12-' + (12 + i), remito: '0001-00000' + (101 + i) })));
const OTRO = (cantidad, precio, o = {}) => R(cantidad, precio, { clave: 'OTRO', cliente: 'OTRO S.A.', ...o });
// La plata como la escribe el panel, con centavos.
const NUM = (x) => '$ ' + new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
function abrir(filas, { otros = [], promedio = false, v = null, CPR = {} } = {}) {
  v = v || ventana(Object.assign({ info: { clientes: [{ clave: 'A', nombre: CLI }, { clave: 'OTRO', nombre: 'OTRO S.A.' }] }, cols: ['A'],
    unidad: 'clientes' }, CPR));
  const c = v.fns.cprCelda(), tot = v.fns.cprCelda();
  for (const r of filas) { v.fns.cprSumar(c, r); v.fns.cprSumar(tot, r); }
  for (const r of otros) v.fns.cprSumar(tot, r);
  v.CPR.nodos = [{ key: 'f|MELON|' + BLANCO, nivel: 1, camino: ['⭐ Melon PC'], celdas: { A: c }, tot }];
  v.antes = JSON.stringify(v.CPR.nodos);   // el renglón y sus casilleros, antes de abrir la ventana
  v.fns.cprDet(0, promedio ? -1 : 0);
  return v;
}
// Lo mismo con el árbol de verdad (cprArbol o, con `grupos`, cprArbolGrupos), con todos los renglones abiertos:
// v.abrirEn(key) abre el renglón `key` en la columna del cliente, o con col null en la del Promedio.
function arbol(filas, { grupos = null } = {}) {
  const v = ventana(Object.assign({ info: { clientes: [{ clave: 'A', nombre: CLI }] }, cols: ['A'], unidad: 'clientes', ocultos: {} },
    grupos ? { articulos: grupos } : {}));
  const plano = [], bajar = (n) => { plano.push(n); n.hijos.forEach(bajar); };
  (grupos ? v.fns.cprArbolGrupos(filas, ['A'], '', {}) : v.fns.cprArbol(filas, ['A'], '', {})).forEach(bajar);
  v.CPR.nodos = plano;
  v.abrirEn = (key, col = 'A') => {
    const i = plano.findIndex((n) => n.key === key);
    assert.ok(i >= 0, 'no hay renglón ' + key + ': ' + plano.map((n) => n.key).join(' ; '));
    v.fns.cprDet(i, col == null ? -1 : 0);
    return v;
  };
  return v;
}

test('el manual lo cuenta con su versión, y la versión no pasa la del panel', () => {
  assert.ok(MANUAL.includes('// ── LA VALORIZACIÓN DE LO SIN PRECIO (V1177) ── Cada frase, con su test en test/comparador_valorizacion.test.mjs.'));
  dice('<li><span class="ver">V1177</span> Si hay bultos sin precio, abajo de los remitos aparece el tilde <b>💲 Valorizar lo sin precio</b>');
  // Con lo demás de la ventana de los remitos: después de la 📷 foto.
  assert.ok(MANUAL.indexOf('<span class="ver">V1177</span>') > MANUAL.indexOf('<span class="ver">V1172</span> Si hay remitos sin precio'));
  const v = Number((leer('src/sidebar-v2.js').match(/const VERSION = 'V(\d+)'/) || [])[1]);
  assert.ok(v >= 1177, 'el panel va en la V' + v + ' y el manual cita la V1177');
});

test('«si hay bultos sin precio, abajo de los remitos aparece el tilde 💲 Valorizar lo sin precio»; si no hay, no', () => {
  dice('Si hay bultos sin precio, abajo de los remitos aparece el tilde <b>💲 Valorizar lo sin precio</b>');
  const v = abrir(PABLO());
  const html = v.el('cpr-det-cuerpo').innerHTML;
  assert.ok(html.indexOf('<div class="cpr-val">') > html.indexOf('</table>'), 'abajo de la tabla');
  assert.match(html, /<input type="checkbox" id="cpr-det-val" onchange="cprDetValorizar\(this\.checked\)"> 💲 Valorizar lo sin precio<\/label>/);
  // El tilde es el label de la caja, y el precio está en el renglón de la cuenta: así los toma su estilo (el último test).
  assert.ok(html.includes('<div class="cpr-val"><label title='), 'el label, hijo directo de la caja');
  assert.match(html, /<div class="cpr-val-in" id="cpr-det-val-in"[^>]*><div>Los <b>[^<]*<\/b> sin precio, a \$ <input type="text" /);
  // Opcional: de entrada, sin el tilde y sin la cuenta a la vista.
  assert.deepEqual([v.caja().tilde, v.caja().ve], [false, false]);
  // Todo con precio: ni la caja ni su cuenta. Tampoco al volver de una que sí tenía.
  abrir([R(396, 34000), R(10, 35000)], { v });
  assert.ok(!v.el('cpr-det-cuerpo').innerHTML.includes('cpr-val'));
  assert.equal(v.el('cpr-det-val'), null);
  assert.equal(v.CPR.detVal, null);
});

test('«cuánto darían esos bultos si se cierran a un precio, y la valorización total, sumando lo ya cobrado»: la foto de Pablo; y lo cobrado negativo, que resta', () => {
  dice('cuánto darían esos bultos si se cierran a un precio, y la <b>valorización total</b>, sumando lo ya cobrado (que con devoluciones con precio puede ser negativo, y entonces resta).');
  // Otro cliente del renglón paga $ 40.000: el Promedio no es el del cliente.
  const v = abrir(PABLO(), { otros: [OTRO(100, 40000)] });
  v.tildar(true);
  assert.deepEqual(v.caja(), { ve: true, tilde: true, precio: '34.000', sinPrecio: '$ 76.296.000,00',
    total: 'Valorización total: <b>$ 89.760.000,00</b>, por los 2.640 bultos, con los $ 13.464.000,00 ya cobrados.' });
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('<div>Los <b>2.244 bultos</b> sin precio, a $ <input type="text" inputmode="decimal" id="cpr-det-val-p"'));
  // La tabla dice lo mismo de lo cobrado y de lo que falta.
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('2.244 bultos todavía sin precio, fuera del promedio.'));
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('<td>$ 13.464.000,00</td></tr></tbody></table>'));
  // Una devolución con precio de una venta de otro día (−10 a $ 30.000) y 20 bultos sin precio: lo cobrado da −$ 300.000.
  // El total lo resta, y lo dice: si no, 20 bultos a $ 30.000 y un total de $ 300.000 no cuadran.
  const d = abrir([R(-10, 30000, { fecha: '2026-12-09', remito: '0001-00000300' }), R(20, 0)], { otros: [OTRO(100, 31000)] });
  d.tildar(true);
  d.escribir('30000');
  assert.deepEqual([d.caja().sinPrecio, d.caja().total], ['$ 600.000,00',
    'Valorización total: <b>$ 300.000,00</b>, por los 10 bultos, con los -$ 300.000,00 ya cobrados: las devoluciones con precio restan.']);
  assert.ok(d.el('cpr-det-cuerpo').innerHTML.includes('<td>-$ 300.000,00</td></tr></tbody></table>'), 'la tabla dice lo mismo');
});

test('«el precio por bulto viene con el promedio de lo que ya tiene precio en esa tabla (si no hay ninguno, o si con las devoluciones no da más de $ 0, con el de la columna Promedio) y se cambia escribiendo»', () => {
  dice('El precio por bulto viene con el promedio de lo que ya tiene precio en esa tabla (si no hay ninguno, o si con las devoluciones no da más de $ 0, con el de la columna Promedio) y se cambia escribiendo.');
  let v = abrir(PABLO(), { otros: [OTRO(100, 40000)] });
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('El precio viene con el promedio de lo que ya tiene precio en esta tabla.'));
  v.tildar(true);
  // Se escribe como plata: con los puntos de los miles mientras se escribe, y la cuenta se rehace.
  v.escribir('30000');
  assert.deepEqual(v.caja(), { ve: true, tilde: true, precio: '30.000', sinPrecio: '$ 67.320.000,00',
    total: 'Valorización total: <b>$ 80.784.000,00</b>, por los 2.640 bultos, con los $ 13.464.000,00 ya cobrados.' });
  v.escribir('33912,48');
  assert.deepEqual([v.caja().precio, v.caja().sinPrecio, v.caja().total], ['33.912,48', '$ 76.099.605,12',
    'Valorización total: <b>$ 89.563.605,12</b>, por los 2.640 bultos, con los $ 13.464.000,00 ya cobrados.']);
  // Sin un precio, no hay cuenta.
  for (const nada of ['', '0', 'abc']) {
    v.escribir(nada);
    assert.deepEqual([v.caja().sinPrecio, v.caja().total], ['—', 'Escribí un precio por bulto para ver la cuenta.'], nada);
  }
  // Un promedio con centavos viene con sus centavos.
  v = abrir([R(100, 33912.48), R(50, 0)]);
  assert.equal(v.caja().precio, '33.912,48');
  // Sin nada con precio en la tabla, el de la columna Promedio, y lo dice. La cuenta no habla de lo cobrado: no hay.
  v = abrir([R(500, 0)], { otros: [OTRO(100, 36000)] });
  assert.equal(v.caja().precio, '36.000');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('El precio viene con el de la columna Promedio: acá todavía no hay nada con precio.'));
  assert.deepEqual([v.caja().sinPrecio, v.caja().total], ['$ 18.000.000,00', 'Valorización total: <b>$ 18.000.000,00</b>, por los 500 bultos.']);
  // Sin nada con precio en ningún lado, en blanco, para escribirlo.
  v = abrir([R(500, 0)], { otros: [OTRO(80, 0)], promedio: true });
  assert.equal(v.caja().precio, '');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('Todavía no hay nada con precio para proponer uno: escribilo.'));
  assert.deepEqual([v.caja().sinPrecio, v.caja().total], ['—', 'Escribí un precio por bulto para ver la cuenta.']);
  v.tildar(true);
  v.escribir('1000');
  assert.deepEqual([v.caja().sinPrecio, v.caja().total], ['$ 580.000,00', 'Valorización total: <b>$ 580.000,00</b>, por los 580 bultos.']);
  // Con devoluciones con precio que pesan más que lo vendido, el promedio de la tabla no pasa de $ 0 (−$ 800, o $ 0
  // justo): no es un precio para proponer, y viene el de la columna Promedio, diciendo por qué.
  const dev = 'El precio viene con el de la columna Promedio: acá, con las devoluciones, lo que tiene precio no da un promedio que sirva.';
  const DEV = (q, p) => R(q, p, { fecha: '2026-12-09', remito: '0001-00000301' });
  v = abrir([R(10, 100), DEV(-9, 200), R(300, 0)], { otros: [OTRO(100, 150)] });
  const leido = (x) => x.el('cpr-det-cuerpo').innerHTML.replace(/<[^>]+>/g, '');   // lo que se lee, sin las etiquetas
  assert.ok(leido(v).includes('Precio promedio: -$ 800,00 por bulto'), 'la tabla lo muestra así');
  assert.equal(v.caja().precio, '140,59');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes(dev));
  v = abrir([R(10, 100), DEV(-5, 200), R(300, 0)], { otros: [OTRO(100, 150)] });
  assert.equal(v.caja().precio, '142,86');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes(dev));
  // Sin el de la columna Promedio, en blanco, y lo dice.
  v = abrir([R(10, 100), DEV(-9, 200), R(300, 0)], { promedio: true });
  assert.equal(v.caja().precio, '');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('Con las devoluciones, lo que tiene precio no da un promedio que sirva para proponer uno: escribilo.'));
  // Si el que no pasa de $ 0 es el de la columna Promedio (otro cliente devolvió más de lo que se le vendió con precio),
  // tampoco: en blanco. Y un remito de 0 bultos con precio no es una devolución: acá sigue sin haber nada con precio.
  v = abrir([R(300, 0)], { otros: [OTRO(10, 100), OTRO(-9, 200, { fecha: '2026-12-09', remito: '0001-00000304' })] });
  assert.equal(v.caja().precio, '');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('Todavía no hay nada con precio para proponer uno: escribilo.'));
  v = abrir([R(500, 0), R(0, 31000)], { otros: [OTRO(100, 36000)] });
  assert.equal(v.caja().precio, '36.000');
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('El precio viene con el de la columna Promedio: acá todavía no hay nada con precio.'));
  // Un promedio con medio centavo viene redondeado como lo muestra la tabla: 1.353.033 / 40 = 33.825,825 es $ 33.825,83
  // arriba y en la fila Total, y en la caja también (redondeando el binario daba 33.825,82).
  v = abrir([R(20, 33825), R(20, 33826.65, { total: 676533 }), R(500, 0)]);
  assert.ok(leido(v).includes('Precio promedio: $ 33.825,83 por bulto'));
  assert.equal(v.caja().precio, '33.825,83');
});

test('«en el renglón de una familia o de un ⭐ grupo ese promedio puede ser de otros productos: si lo sin precio es de varios, o el precio sale de otros, lo avisa»', () => {
  dice('En el renglón de una familia o de un ⭐ grupo ese promedio puede ser de otros productos: si lo sin precio es de varios, o el precio sale de otros, lo avisa (y si ese producto todavía no tiene precio ni en esa columna ni en el Promedio, también lo dice); cada producto se valoriza aparte en su renglón.');
  const ojo = (v) => ((/ (Ojo: .*?) Es una cuenta para ver/.exec(v.el('cpr-det-cuerpo').innerHTML) || [])[1] || '');
  const varios = (n) => 'Ojo: lo sin precio es de ' + n + ' productos y se valoriza todo al mismo precio: para valorizar cada uno aparte, abrí el renglón de cada producto.';
  // Lo sin precio, de dos productos: todo al mismo precio, y lo dice. De tres, «3».
  let v = abrir(PABLO().concat([R(40, 0, { producto: AMARILLO })]));
  assert.equal(ojo(v), varios(2));
  v.tildar(true);
  assert.equal(v.caja().sinPrecio, NUM(2284 * 34000));
  assert.equal(ojo(abrir(PABLO().concat([R(40, 0, { producto: AMARILLO }), R(5, 0, { producto: 'ROCIO' })]))), varios(3));
  // De dos productos, con el precio de un tercero: es «de varios», no «todo de» uno de ellos.
  assert.equal(ojo(abrir([R(100, 0), R(40, 0, { producto: AMARILLO })], { otros: [OTRO(30, 25000, { producto: 'ROCIO' })] })), varios(2));
  // Lo sin precio, todo del blanco; con precio, sólo el amarillo: el precio que viene es el del amarillo, y lo dice. Si el
  // blanco tiene precio en otra columna, manda a su renglón...
  const deOtro = 'Ojo: lo sin precio es todo de MELON · ' + BLANCO + ' y el precio propuesto sale de otros productos: para el suyo, abrí el renglón del producto.';
  v = abrir([R(400, 30000, { producto: AMARILLO }), R(2244, 0)], { otros: [OTRO(100, 31000)] });
  assert.deepEqual([ojo(v), v.caja().precio], [deOtro, '30.000']);
  // ...y ahí está el suyo: el renglón del blanco, en la misma columna, viene con el de la otra.
  v = abrir([R(2244, 0)], { otros: [OTRO(100, 31000)] });
  assert.deepEqual([ojo(v), v.caja().precio], ['', '31.000']);
  // Si el blanco no tiene precio ni en esta columna ni en el Promedio, su renglón viene en blanco: no manda ahí, dice que no
  // tiene. En la columna Promedio, que no lo tiene ahí.
  const sinNinguno = (prod, prom) => 'Ojo: lo sin precio es todo de ' + prod + ', que todavía no tiene precio '
    + (prom ? 'en el Promedio' : 'ni en esta columna ni en el Promedio') + ', y el precio propuesto sale de otros productos.';
  v = abrir([R(400, 30000, { producto: AMARILLO }), R(2244, 0)]);
  assert.deepEqual([ojo(v), v.caja().precio], [sinNinguno('MELON · ' + BLANCO), '30.000']);
  assert.equal(ojo(abrir([R(400, 30000, { producto: AMARILLO }), R(2244, 0)], { promedio: true })), sinNinguno('MELON · ' + BLANCO, true));
  v = abrir([R(2244, 0)]);
  assert.deepEqual([ojo(v), v.caja().precio], ['', '']);
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('Todavía no hay nada con precio para proponer uno: escribilo.'));
  // Con precio, el blanco y el amarillo: el que viene los mezcla.
  const tambien = deOtro.replace('sale de otros', 'sale también de otros');
  assert.equal(ojo(abrir(PABLO().concat([R(40, 30000, { producto: AMARILLO })]))), tambien);
  // Sin nada con precio en la tabla, lo mismo con el de la columna Promedio: de otro producto, avisa; del mismo, no.
  v = abrir([R(500, 0)], { otros: [OTRO(100, 36000, { producto: AMARILLO })] });
  assert.deepEqual([ojo(v), v.caja().precio], [sinNinguno('MELON · ' + BLANCO), '36.000']);
  assert.equal(ojo(abrir([R(500, 0)], { otros: [OTRO(100, 36000, { producto: AMARILLO }), OTRO(10, 31000)] })), tambien);
  assert.equal(ojo(abrir([R(500, 0)], { otros: [OTRO(100, 36000)] })), '');
  // Lo que a otro cliente le falta de otro producto no es de dónde sale el precio.
  assert.equal(ojo(abrir([R(500, 0)], { otros: [OTRO(100, 0, { producto: AMARILLO }), OTRO(100, 36000)] })), '');
  // Con precio en la tabla, cuenta lo de la tabla: lo que tienen o les falta a otros clientes no cambia el aviso...
  assert.equal(ojo(abrir(PABLO(), { otros: [OTRO(100, 30000, { producto: AMARILLO })] })), '');
  assert.equal(ojo(abrir(PABLO(), { otros: [OTRO(100, 0, { producto: AMARILLO })] })), '');
  // ...y en la columna Promedio, que es la de todos, sí.
  assert.equal(ojo(abrir(PABLO(), { otros: [OTRO(100, 30000, { producto: AMARILLO })], promedio: true })), tambien);
  assert.equal(ojo(abrir(PABLO(), { otros: [OTRO(100, 0, { producto: AMARILLO })], promedio: true })), varios(2));
  // Un producto es su familia y su nombre: en un ⭐ grupo de carozos, la CAJA 10 KG del damasco no es la del durazno.
  v = abrir([R(50, 20000, { familia: 'DURAZNO', producto: 'CAJA 10 KG' }), R(100, 0, { familia: 'DAMASCO', producto: 'CAJA 10 KG' })]);
  assert.equal(ojo(v), sinNinguno('DAMASCO · CAJA 10 KG'));
  // Cada producto se cuenta como en su propio renglón. Un remito de 0 bultos (una celda de cantidad vacía en el informe) no
  // le da precio...
  assert.equal(ojo(abrir([R(400, 30000, { producto: AMARILLO }), R(2244, 0)], { otros: [OTRO(0, 31000)] })), sinNinguno('MELON · ' + BLANCO));
  v = abrir([R(2244, 0), R(0, 31000)], { otros: [OTRO(400, 30000, { producto: AMARILLO })] });
  assert.deepEqual([ojo(v), v.caja().precio], [sinNinguno('MELON · ' + BLANCO), '30.000']);
  assert.equal(ojo(abrir([R(2244, 0), R(0, 31000), R(400, 30000, { producto: AMARILLO })], { otros: [OTRO(100, 32000)] })), deOtro);
  // ...ni bultos sin precio...
  assert.equal(ojo(abrir(PABLO().concat([R(0, 0, { producto: 'VERDE' })]))), '');
  // ...y una devolución resta: el blanco tiene precio en esta tabla, aunque en el Promedio se cancele con la de otro cliente.
  // Y al revés: si la devolución de un cliente cancela en el Promedio el precio de otro, el blanco no tiene uno para
  // proponer ni acá ni en el Promedio (aunque la columna del otro lo tenga): eso es lo que dice, no «en ninguna columna».
  assert.equal(ojo(abrir([R(400, 30000, { producto: AMARILLO }), R(2244, 0)],
    { otros: [OTRO(10, 31000), OTRO(-20, 31000, { clave: 'C', cliente: 'C S.A.' })] })), sinNinguno('MELON · ' + BLANCO));
  assert.equal(ojo(abrir([R(2244, 0), R(10, 31000), R(400, 30000, { producto: AMARILLO })], { otros: [OTRO(-10, 31000)] })), tambien);
  assert.equal(abrir([R(2244, 0), R(10, 31000)], { otros: [OTRO(-10, 31000)] }).caja().precio, '31.000');
  // Con la EQ los bultos tienen decimales. El verde por unidad (×7) de dos clientes vuelve todo lo que tenía precio: su
  // renglón dice «sin precio», y el aviso no manda a buscar «el suyo» a un renglón que no lo tiene. Cada producto se suma
  // en el orden en que lo sumó el árbol (el del servidor, por la clave del cliente), y no en el de la tabla (por fecha y
  // por NOMBRE), donde la suma deja un resto de 5,55e-17 (desde la V1176, cprSumar cierra ese resto en cualquier orden).
  // El nombre de ZAPATA va después del de ACOSTA, y su clave, antes.
  const VERDE = 'VERDE X UNIDAD';
  const eq7 = (u, pu, o) => R(u / 7, pu > 0 ? pu * 7 : 0, { producto: VERDE, eq_op: 'x', eq_n: 7, cantidad_orig: u, precio_orig: pu,
    total: pu > 0 ? u * pu : 0, ...o });
  const Z = { clave: 'C1', cliente: 'ZAPATA S.A.' }, AC = { clave: 'C2', cliente: 'ACOSTA S.A.' };
  const devuelto = [eq7(1, 5300, { ...Z, remito: '0001-00000201' }), eq7(5, 5300, { ...AC, remito: '0001-00000202' }),
    eq7(1, 5300, { ...Z, fecha: '2026-12-09', remito: '0001-00000203' }), eq7(-5, 5300, { ...AC, fecha: '2026-12-09', remito: '0001-00000204' }),
    eq7(-2, 5300, { ...Z, fecha: '2026-12-10', remito: '0001-00000205' })];
  const pendiente = [eq7(140, 0, { fecha: '2026-12-11', remito: '0001-00000206' }),
    R(400, 30000, { producto: AMARILLO, fecha: '2026-12-11', remito: '0001-00000207' })];
  assert.equal(ojo(abrir(devuelto.concat(pendiente), { promedio: true })), sinNinguno('MELON · ' + VERDE, true));
  // Y la ventana del verde en esa columna no tiene un precio para proponer: lo que dice el aviso.
  v = abrir(devuelto.concat(pendiente.slice(0, 1)), { promedio: true });
  assert.deepEqual([ojo(v), v.caja().precio], ['', '']);
  // Si las cuentas de cada producto no dieran lo mismo que la tabla (centavos de bulto que se cancelan), no hay Ojo: nunca un
  // error que deje la ventana sin abrir.
  const sola = ventana({});
  assert.ok(!sola.fns.cprDetVal({ cant: 15, cantP: 10, imp: 300000, sinP: 5, rows: [R(10, 30000, { producto: AMARILLO })] }, null).includes('Ojo'));
  // Todo del mismo producto, con precio y sin precio (la foto de Pablo): nada que avisar. Sin precio en ningún lado, tampoco.
  assert.equal(ojo(abrir(PABLO())), '');
  assert.equal(ojo(abrir([R(500, 0)], { otros: [OTRO(80, 0)], promedio: true })), '');
  // Con el árbol de verdad. Una devolución sin precio también es de lo sin precio: resta de los bultos que se valorizan.
  // Las fechas elegidas dejan afuera el remito del amarillo y entra su devolución: la familia tiene 20 bultos sin precio,
  // que son los 30 del blanco menos los 10 del amarillo. Son de dos productos, y lo dice (no «todo del blanco»).
  const conDev = [R(50, 30000, { producto: AMARILLO }), R(30, 0), R(-10, 0, { producto: AMARILLO, fecha: '2026-12-09', remito: '0001-00000302' })];
  const t = arbol(conDev).abrirEn('f|MELON');
  assert.ok(t.el('cpr-det-cuerpo').innerHTML.includes('<div>Los <b>20 bultos</b> sin precio'));
  assert.equal(ojo(t), varios(2));
  assert.ok(t.abrirEn('f|MELON|' + BLANCO).el('cpr-det-cuerpo').innerHTML.includes('<div>Los <b>30 bultos</b> sin precio'));
  assert.equal(t.abrirEn('f|MELON|' + AMARILLO).el('cpr-det-val'), null, 'el amarillo no tiene bultos sin precio para valorizar');
  // En un ⭐ grupo, lo mismo.
  const MPC = [{ id: 7, nombre: 'Melon PC', productos: [{ familia: 'MELON', producto: BLANCO }, { familia: 'MELON', producto: AMARILLO }] }];
  assert.equal(ojo(arbol(conDev, { grupos: MPC }).abrirEn('g|7')), varios(2));
  // Si el blanco sólo tiene una venta y una devolución con precio que la supera (−$ 800 por bulto), su renglón no tiene
  // un precio para proponer: el «Ojo» de la familia no manda ahí, dice que no tiene.
  const conDevP = [R(400, 30000, { producto: AMARILLO }), R(10, 100), R(-9, 200, { fecha: '2026-12-09', remito: '0001-00000303' }), R(300, 0)];
  const tp = arbol(conDevP);
  assert.equal(ojo(tp.abrirEn('f|MELON')), sinNinguno('MELON · ' + BLANCO));
  assert.equal(tp.abrirEn('f|MELON|' + BLANCO).caja().precio, '');
  // Y si el blanco sí tiene precio en el Promedio (otro cliente se lo pagó), el «Ojo» manda a su renglón, y dice bien de
  // dónde sale el precio propuesto: de otros productos, no «también» del blanco, cuyo promedio acá no sirve.
  assert.equal(ojo(abrir(conDevP, { otros: [OTRO(100, 31000)] })), deOtro);
  // El nombre va escapado.
  v = abrir([R(400, 30000, { producto: AMARILLO }), R(10, 0, { producto: 'A<B>&"C"' })]);
  assert.ok(ojo(v).includes('todo de MELON · A&lt;B&gt;&amp;&quot;C&quot;, que todavía'), ojo(v));
});

test('«el tilde queda puesto para los próximos hasta que lo saques o recargues la página»; el precio no: cada tabla trae el suyo', () => {
  dice('El tilde queda puesto para los próximos hasta que lo saques o recargues la página.</li>');
  const v = abrir(PABLO());
  v.tildar(true);
  v.escribir('30000');
  // Otra tabla: con el tilde puesto, la cuenta ya hecha, y su propio precio.
  abrir([R(100, 20000), R(300, 0)], { v });
  assert.deepEqual(v.caja(), { ve: true, tilde: true, precio: '20.000', sinPrecio: '$ 6.000.000,00',
    total: 'Valorización total: <b>$ 8.000.000,00</b>, por los 400 bultos, con los $ 2.000.000,00 ya cobrados.' });
  // La misma de antes, otra vez: con su promedio, no con lo que se escribió.
  abrir(PABLO(), { v });
  assert.equal(v.caja().precio, '34.000');
  // Sacado el tilde, la próxima viene sin.
  v.tildar(false);
  assert.equal(v.caja().ve, false);
  abrir(PABLO(), { v });
  assert.deepEqual([v.caja().tilde, v.caja().ve], [false, false]);
  // Vive en memoria, como el de «sólo los sin precio»: al recargar la página, el CPR que declara el panel no lo trae, y
  // la ventana viene sin el tilde aunque no se lo haya sacado.
  const nuevo = new Function(trozo(PANEL, '\nvar CPR = {', '};') + '\nreturn CPR;')();
  assert.ok(!('detValorizar' in nuevo) && !('detSoloSp' in nuevo));
  const r = abrir(PABLO(), { v: ventana(Object.assign(nuevo, { info: { clientes: [{ clave: 'A', nombre: CLI }] }, cols: ['A'] })) });
  assert.deepEqual([r.caja().tilde, r.caja().ve], [false, false]);
  assert.ok(!/localStorage[^\n]*detValorizar|detValorizar[^\n]*localStorage/.test(PANEL), 'no se guarda en el navegador');
});

test('«es una cuenta sólo para ver: no se guarda, no cambia nada del comparador y no va en la 📷 foto»', () => {
  dice('Es una cuenta <b>sólo para ver</b>: no se guarda, no cambia nada del comparador y no va en la 📷 foto.');
  const sin = abrir(PABLO());
  const v = abrir(PABLO());
  const antes = v.antes;   // de antes de abrir la ventana: abrirla tampoco cambia nada
  v.tildar(true);
  v.escribir('30000');
  v.tildar(false);
  v.tildar(true);
  // No se guarda: ni en el servidor ni en el navegador; nada de avisos.
  assert.deepEqual([v.pasó.api, v.pasó.guardado, v.pasó.toasts], [[], [], []]);
  // No cambia nada del comparador: los renglones y sus casilleros, como estaban.
  assert.equal(JSON.stringify(v.CPR.nodos), antes);
  // La foto: la de la tabla, con la cuenta o sin ella.
  abrir(PABLO(), { v });
  assert.deepEqual(v.CPR.detFoto.tot, { bultos: '2.640', precio: '$ 34.000,00', total: '$ 13.464.000,00' });
  assert.ok(v.CPR.detFoto.nota.endsWith(' Precio promedio: $ 34.000,00 por bulto, sobre 396 bultos con precio. 2.244 bultos todavía sin precio.'),
    v.CPR.detFoto.nota);
  assert.deepEqual(v.CPR.detFoto, sin.CPR.detFoto);
  assert.ok(!/aloriz|cprDetVal/.test(JSON.stringify(v.CPR.detFoto)));
  for (const f of ['cprDetFoto', 'cprDetCanvas', 'cprDetPendientes']) assert.ok(!/detVal|aloriz/.test(fuente('function ' + f + '(')), f);
  assert.ok(v.el('cpr-det-cuerpo').innerHTML.includes('Es una cuenta para ver: no se guarda ni va en la 📷 foto.'));
});

test('con equivalencia (EQ), la cuenta va con los bultos y el precio de la tabla: es la misma plata', () => {
  // El blanco por unidad ×7: 70 melones a $ 5.300 son 10 cajas a $ 37.100; faltan 140 melones, 20 cajas.
  const eq = { eq_op: 'x', eq_n: 7 };
  const v = abrir([R(10, 37100, { ...eq, cantidad_orig: 70, precio_orig: 5300, total: 371000 }),
    R(20, 0, { ...eq, cantidad_orig: 140, precio_orig: 0 })]);
  v.tildar(true);
  assert.deepEqual([v.caja().precio, v.caja().sinPrecio], ['37.100', NUM(140 * 5300)]);
  assert.equal(v.caja().total, 'Valorización total: <b>' + NUM(210 * 5300) + '</b>, por los 30 bultos, con los $ 371.000,00 ya cobrados.');
  // Con la EQ, lo sin precio puede no ser un número entero de bultos: 5 melones son 0,71 cajas, y a $ 37.100 la caja dan
  // lo mismo que 5 melones a $ 5.300.
  const w = abrir([R(10, 37100, { ...eq, cantidad_orig: 70, precio_orig: 5300, total: 371000 }),
    R(5 / 7, 0, { ...eq, cantidad_orig: 5, precio_orig: 0 })]);
  w.tildar(true);
  assert.ok(w.el('cpr-det-cuerpo').innerHTML.includes('<div>Los <b>0,71 bultos</b> sin precio'));
  assert.deepEqual([w.caja().precio, w.caja().sinPrecio], ['37.100', NUM(5 * 5300)]);
});

test('la caja tiene su estilo (el tilde chico y su texto como se escribe), y sus botones llaman a funciones que existen una sola vez', () => {
  const V = trozo(PANEL, '<div class="ab-modal-overlay" id="cpr-det-modal">', '<div id="cpr-det-cuerpo"></div>');
  for (const c of ['.cpr-val{', '.cpr-val>label{', '.cpr-val-in{', '.cpr-val-in input[type=text]{', '.cpr-val b{', '.cpr-val-de{']) {
    assert.ok(V.includes('#cpr-det-modal ' + c), c);
  }
  // El label y el input de todo el panel vienen en mayúsculas y a lo ancho: acá, el tilde en su tamaño y el texto como se
  // escribe (como en los otros tildes del comparador).
  assert.match(PANEL, /\ninput,select,textarea\{[^}]*width:100%/);
  assert.match(PANEL, /\nlabel\{[^}]*text-transform:uppercase/);
  assert.match(V, /#cpr-det-modal \.cpr-val>label\{[^}]*text-transform:none;letter-spacing:normal/);
  assert.match(V, /#cpr-det-modal \.cpr-val>label input\{flex:none;margin:0;width:auto;padding:0\}/);
  // El precio, chico y adentro de la frase: ni a lo ancho ni con el relleno de los inputs de todo el panel.
  assert.match(V, /#cpr-det-modal \.cpr-val-in input\[type=text\]\{[^}]*width:120px[^}]*padding:2px 6px\}/);
  for (const f of ['cprDetVal', 'cprDetValorizar', 'cprDetValCuenta', 'spMontoFormatear', 'spMontoValor', 'spMontoTexto']) fuente('function ' + f + '(');
  // En modo sólo lectura el panel bloquea los inputs que no llevan lnb-ok-readonly. El precio no guarda nada (es una
  // cuenta para ver): lo lleva, y el visor también puede escribir otro. El tilde va adentro de su label, que no se bloquea.
  assert.match(PANEL, /body\.lnb-solo-lectura input:not\(\[type="search"\]\):not\(\[type="checkbox"\]\[readonly\]\):not\(\.lnb-ok-readonly\),/);
  assert.equal(abrir(PABLO()).el('cpr-det-val-p').attrs.class, 'lnb-ok-readonly');
});
