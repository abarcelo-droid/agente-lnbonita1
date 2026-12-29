// ══ COMPARADOR DE PRECIOS ENTRE CLIENTES (V1160) ═══════════════════════════════════
//
// Pablo, 5/12/2026: «comparar de manera rápida cuánto nos está pagando cada cliente, por
// familia de productos... por semana primero y por fecha después». La fuente es el «Informe
// de ventas» del otro sistema (informeventas.xls): cliente → remito con su fecha → lo que llevó.
//
// Se prueba el lector REAL del panel sobre una hoja con la forma del archivo real, el armado
// REAL del mapa, las reglas REALES del servicio y las rutas REALES sobre una base en memoria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const RUTA = leer('src/rutas/sg_precios.js');
const PANEL = leer('src/panel.html');
const SVC = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/sg_precios.js')).href);
const PAR = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/sg_precios_parametros.js')).href);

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
function handler(firma) {
  const i = RUTA.indexOf(firma);
  assert.ok(i >= 0, 'no está la ruta: ' + firma);
  const j = RUTA.indexOf('(req, res) => {', i);
  const re = /\r?\n\}\);/g;
  re.lastIndex = j;
  const m = re.exec(RUTA);
  return RUTA.slice(j, m.index + m[0].length - 2);
}

// ── el panel ───────────────────────────────────────────────────────────────────
const FRONT = new Function([
  'function plaFecha(v){', 'function plaNumero(v){', 'function cprPlata(v, dec){', 'function cprCant(v){',
  'function cprDiaTxt(f){', 'function cprLunes(fecha){', 'function cprSemanaTxt(lunes){', 'function cprLeerExcel(hojas){',
  'function cprCelda(){', 'function cprSumar(c, r){', 'function cprPrecio(c){', 'function cprArbol(rows, claves, familia, ocultos, de){',
  'function cprDesvio(c, nodo){', 'function cprColor(desvio){', 'function cprOrdenCols(arbol, claves){',
  'function cprVolumen(arbol, clave){', 'function cprOcultoTxt(k){',
].map((f) => fuente(PANEL, f)).join('\n')
  + '\nreturn { cprLeerExcel, cprArbol, cprPrecio, cprDesvio, cprColor, cprLunes, cprSemanaTxt, cprOrdenCols, cprVolumen, cprOcultoTxt };')();

// Como lo entrega SheetJS con cellDates: la fecha es la medianoche de Buenos Aires (03:00 UTC).
const dia = (s) => new Date(s + 'T03:00:00.000Z');
const INFORME = () => [[
  ['Partida', 'Id_Grupo', 'Cantidad', 'Precio Sug', 'Total Sug', null],
  ['BENDITA TIERRA SRL', null, null, null, null, null],
  ['0005-00004652', dia('2026-10-31'), null, null, null, null],
  [1260014412, 0, 30, 'DAMASCO ... LNB 10 CUBETAS BANDEJA CARTON  CAJA', 60000, 1800000],
  ['0005-00004674', dia('2026-11-08'), null, null, null, null],
  [1260014601, 0, 80, 'DAMASCO ... LNB 10 CUBETAS BANDEJA CARTON  CAJA 5 KG.', 48000, 3840000],
  [110, 5640000, null, null, null, null],
  ['ROMERO S.R.L.', null, null, null, null, null],
  ['0005-00004659', dia('2026-11-04'), null, null, null, null],
  [1260014507, 0, 8, 'DAMASCO ... ... 10 KG CAJA  CAJA 10 KG', 30000, 240000],
  [1260014506, 0, 80, 'DAMASCO ... LNB 10 CUBETAS BANDEJA CARTON  CAJA 5 KG.', 46000, 3680000],
  ['0005-00004746', dia('2026-11-18'), null, null, null, null],
  [1260014706, 0, 110, 'DAMASCO ... LNB 10 CUBETAS BANDEJA CARTON  CAJA 5 KG.', 0, 0],
  [198, 3920000.02, null, null, null, null],
  ['Pagina', 1, 'de', 1, null, null],
]];

test('el lector entiende el informe: cliente, remito con su fecha, y lo que llevó cada uno', () => {
  const L = FRONT.cprLeerExcel(INFORME());
  assert.equal(L.error, undefined);
  assert.equal(L.renglones.length, 5);
  assert.deepEqual(L.renglones[2], { cliente: 'ROMERO S.R.L.', remito: '0005-00004659', fecha: '2026-11-04',
    partida: '1260014507', cantidad: 8, descripcion: 'DAMASCO ... ... 10 KG CAJA  CAJA 10 KG', precio: 30000, total: 240000 });
  // El período es la primera y la última fecha de remito: el informe no trae Desde/Hasta.
  assert.equal(L.desde, '2026-10-31');
  assert.equal(L.hasta, '2026-11-18');
  assert.equal(L.clientes, 2);
  assert.equal(L.remitos, 4);
  assert.equal(L.sin_precio, 1);
  assert.equal(L.subtotales, 2);
  // Dos centavos de diferencia con el subtotal son redondeo del otro sistema: no se avisan.
  assert.deepEqual(L.avisos, []);
});

test('si lo leído no cierra con el subtotal del cliente, lo avisa antes de guardar', () => {
  const h = INFORME();
  h[0][6] = [110, 5000000, null, null, null, null];   // Bendita: el informe dice otra plata
  const L = FRONT.cprLeerExcel(h);
  assert.equal(L.avisos.length, 1);
  assert.match(L.avisos[0], /BENDITA TIERRA SRL/);
  const h2 = INFORME();
  h2[0][13] = [200, 3920000, null, null, null, null];  // Romero: otros bultos
  assert.match(FRONT.cprLeerExcel(h2).avisos[0], /ROMERO S\.R\.L\..*200 bultos/);
});

test('el lector rechaza lo que no es el informe, y un remito sin cliente o sin fecha', () => {
  assert.match(FRONT.cprLeerExcel([[['SAN GERONIMO SA', 'Cuenta Corriente de', 'ROMERO']]]).error, /Informe de ventas/);
  const sinCli = [[['Partida', 'Id_Grupo', 'Cantidad'], ['0005-00004652', dia('2026-10-31')]]];
  assert.match(FRONT.cprLeerExcel(sinCli).error, /antes de cualquier cliente/);
  const sinFecha = INFORME(); sinFecha[0][2] = ['0005-00004652', 'sin fecha', null, null, null, null];
  assert.match(FRONT.cprLeerExcel(sinFecha).error, /sin una fecha/);
  const sinRem = [[['Partida'], ['ROMERO'], [1260014507, 0, 8, 'DAMASCO', 1, 8]]];
  assert.match(FRONT.cprLeerExcel(sinRem).error, /antes de cualquier remito/);
  const malNum = INFORME(); malNum[0][3] = [1260014412, 0, 'treinta', 'DAMASCO ...', 60000, 1800000];
  assert.match(FRONT.cprLeerExcel(malNum).error, /no es un número/);
});

// ── las reglas del servicio ────────────────────────────────────────────────────
test('el mismo cliente escrito de dos maneras es uno solo; la ñ distingue', () => {
  assert.equal(SVC.claveCliente('BORGO JORGE RAMON.'), SVC.claveCliente('BORGO JORGE RAMON'));
  assert.equal(SVC.claveCliente('COMEX FRUTICOLA S.A'), SVC.claveCliente('COMEX FRUTICOLA S.A.'));
  assert.equal(SVC.claveCliente('PATRICIO GASPARRI  SAS'), 'PATRICIO GASPARRI SAS');
  assert.equal(SVC.claveCliente('Chango Más'), 'CHANGO MAS');
  assert.notEqual(SVC.claveCliente('PEÑA'), SVC.claveCliente('PENA'));
});

test('la descripción se parte en familia, producto y envase', () => {
  assert.deepEqual(SVC.partirDescripcion('DAMASCO ... LNB 10 CUBETAS BANDEJA CARTON  CAJA 5 KG.'),
    { familia: 'DAMASCO', producto: 'LNB 10 CUBETAS BANDEJA CARTON', envase: 'CAJA 5 KG.' });
  assert.deepEqual(SVC.partirDescripcion('DAMASCO ... ... 10 KG CAJA  CAJA 10 KG'),
    { familia: 'DAMASCO', producto: '10 KG CAJA', envase: 'CAJA 10 KG' });
  assert.deepEqual(SVC.partirDescripcion('PALTA HASS PROPAL 84 ..  CAJA 10,5 KG.'),
    { familia: 'PALTA', producto: 'HASS PROPAL 84', envase: 'CAJA 10,5 KG.' });
  assert.deepEqual(SVC.partirDescripcion('BATATA ... ...  BOLSA'),
    { familia: 'BATATA', producto: '(sin descripción)', envase: 'BOLSA' });
});

test('la semana va de lunes a domingo, en el panel y en el servidor', () => {
  for (const [f, l] of [['2026-11-02', '2026-11-02'], ['2026-11-04', '2026-11-02'], ['2026-11-08', '2026-11-02'],
    ['2026-11-09', '2026-11-09'], ['2026-03-01', '2026-02-23']]) {
    assert.equal(SVC.lunesDe(f), l, f);
    assert.equal(FRONT.cprLunes(f), l, f);
  }
  assert.equal(FRONT.cprSemanaTxt('2026-11-02'), 'Semana del 2/11 al 8/11');
});

test('validar la carga: el período sale de las fechas y un renglón malo frena todo', () => {
  const L = FRONT.cprLeerExcel(INFORME());
  const v = SVC.validarCargaPrecios({ archivo: 'informeventas.xls', renglones: L.renglones });
  assert.equal(v.error, undefined);
  assert.equal(v.desde, '2026-10-31');
  assert.equal(v.hasta, '2026-11-18');
  assert.equal(v.clientes, 2);
  assert.equal(v.remitos, 4);
  assert.equal(v.sin_precio, 1);
  assert.equal(v.renglones[2].familia, 'DAMASCO');
  assert.equal(v.renglones[2].clave, 'ROMERO S R L');
  const roto = (cambio) => SVC.validarCargaPrecios({ renglones: [Object.assign({}, L.renglones[0], cambio)] }).error;
  assert.match(roto({ cliente: ' ' }), /no trae cliente/);
  assert.match(roto({ remito: '' }), /número de remito/);
  assert.match(roto({ fecha: '31/10/2026' }), /fecha válida/);
  assert.match(roto({ fecha: '2026-02-31' }), /fecha válida/);
  assert.match(roto({ descripcion: '' }), /descripción/);
  assert.match(roto({ precio: 'mucho' }), /no es un número/);
  assert.match(SVC.validarCargaPrecios({ renglones: [] }).error, /ningún remito/);
});

// ── el mapa ────────────────────────────────────────────────────────────────────
const R = (o) => Object.assign({ familia: 'DAMASCO', producto: 'LNB 10 CUBETAS', envase: '', partida: '1', remito: 'R' }, o);
const FILAS = () => [
  R({ clave: 'ROMERO', cliente: 'ROMERO', fecha: '2026-11-04', cantidad: 80, precio: 46000, total: 3680000 }),
  R({ clave: 'ROMERO', cliente: 'ROMERO', fecha: '2026-11-18', cantidad: 110, precio: 0, total: 0 }),
  R({ clave: 'ROMERO', cliente: 'ROMERO', fecha: '2026-11-04', cantidad: 8, precio: 30000, total: 240000, producto: '10 KG CAJA' }),
  R({ clave: 'BENDITA', cliente: 'BENDITA', fecha: '2026-11-08', cantidad: 80, precio: 48000, total: 3840000 }),
  R({ clave: 'BENDITA', cliente: 'BENDITA', fecha: '2026-11-03', cantidad: 20, precio: 38000, total: 760000 }),
  R({ clave: 'OTRO', cliente: 'OTRO', fecha: '2026-11-03', cantidad: 500, precio: 1000, total: 500000 }),
  R({ clave: 'BENDITA', cliente: 'BENDITA', fecha: '2026-11-05', cantidad: 120, precio: 0, total: 0, familia: 'MELON', producto: 'BLANCO' }),
];

test('el mapa: precio promedio ponderado, sin los bultos sin precio, sólo de los elegidos', () => {
  const A = FRONT.cprArbol(FILAS(), ['ROMERO', 'BENDITA'], '');
  assert.deepEqual(A.map((f) => f.label), ['DAMASCO', 'MELON']);   // por volumen
  const dam = A[0];
  // OTRO no está elegido: sus 500 bultos a $1.000 no tiran el promedio para abajo.
  assert.equal(dam.tot.cant, 80 + 110 + 8 + 80 + 20);
  const lnb = dam.hijos.find((p) => p.label === 'LNB 10 CUBETAS');
  // Romero: 80 a 46.000 con precio; los 110 del 18/11 todavía no se liquidaron.
  assert.equal(FRONT.cprPrecio(lnb.celdas.ROMERO), 46000);
  assert.equal(lnb.celdas.ROMERO.sinP, 110);
  // Bendita: 80 a 48.000 y 20 a 38.000 → (3.840.000 + 760.000) / 100.
  assert.equal(FRONT.cprPrecio(lnb.celdas.BENDITA), 46000);
  assert.equal(FRONT.cprPrecio(lnb.tot), (3680000 + 3840000 + 760000) / 180);
  // Melón de Bendita: sólo sin precio → no hay precio, no un cero.
  assert.equal(FRONT.cprPrecio(A[1].celdas.BENDITA), null);
  assert.equal(A[1].celdas.BENDITA.sinP, 120);
});

test('el mapa baja de la familia al producto, a la semana (de lunes) y al día', () => {
  const lnb = FRONT.cprArbol(FILAS(), ['ROMERO', 'BENDITA'], '')[0].hijos.find((p) => p.label === 'LNB 10 CUBETAS');
  assert.deepEqual(lnb.hijos.map((s) => s.label), ['Semana del 2/11 al 8/11', 'Semana del 16/11 al 22/11']);
  const s1 = lnb.hijos[0];
  assert.deepEqual(s1.hijos.map((d) => d.label), ['3/11', '4/11', '8/11']);
  assert.equal(FRONT.cprPrecio(s1.celdas.BENDITA), 46000);
  assert.equal(FRONT.cprPrecio(s1.hijos[0].celdas.BENDITA), 38000);
  assert.equal(s1.hijos[0].celdas.ROMERO, undefined);
  // Cada casillero guarda sus renglones: es lo que muestra el clic.
  assert.equal(s1.hijos[1].celdas.ROMERO.rows.length, 1);
  // Filtrar la familia deja sólo ésa.
  assert.deepEqual(FRONT.cprArbol(FILAS(), ['ROMERO', 'BENDITA'], 'MELON').map((f) => f.label), ['MELON']);
});

test('el color: verde el que paga más, rojo el que paga menos, nada si no hay con quién comparar', () => {
  const dia3 = FRONT.cprArbol(FILAS(), ['ROMERO', 'BENDITA'], '')[0].hijos.find((p) => p.label === 'LNB 10 CUBETAS')
    .hijos[0].hijos;
  // El 3/11 sólo Bendita tiene precio: no se pinta.
  assert.equal(FRONT.cprDesvio(dia3[0].celdas.BENDITA, dia3[0]), null);
  const s = FRONT.cprArbol([
    R({ clave: 'A', fecha: '2026-11-04', cantidad: 10, precio: 50000, total: 500000 }),
    R({ clave: 'B', fecha: '2026-11-04', cantidad: 10, precio: 40000, total: 400000 }),
  ], ['A', 'B'], '')[0];
  const dA = FRONT.cprDesvio(s.celdas.A, s), dB = FRONT.cprDesvio(s.celdas.B, s);
  assert.ok(Math.abs(dA - 50000 / 45000 + 1) < 1e-9);
  assert.ok(dB < 0);
  assert.match(FRONT.cprColor(dA), /^rgba\(22,163,74,/);
  assert.match(FRONT.cprColor(dB), /^rgba\(220,38,38,/);
  assert.equal(FRONT.cprColor(null), '');
  assert.equal(FRONT.cprColor(0.001), '');
});

// ── V1161: el orden de las columnas y lo escondido ─────────────────────────────
test('las columnas van del que más volumen lleva al que menos, en lo que se está mirando', () => {
  const claves = ['ROMERO', 'OTRO', 'BENDITA'];
  // OTRO elegido pero sin nada en la vista va último; BENDITA (300 b.) antes que ROMERO (198 b.).
  const sinOtro = FILAS().filter((r) => r.clave !== 'OTRO');
  assert.deepEqual(FRONT.cprOrdenCols(FRONT.cprArbol(sinOtro, claves, ''), claves), ['BENDITA', 'ROMERO', 'OTRO']);
  // Con OTRO adentro: 500 bultos, primero.
  assert.deepEqual(FRONT.cprOrdenCols(FRONT.cprArbol(FILAS(), claves, ''), claves), ['OTRO', 'BENDITA', 'ROMERO']);
  // Filtrando melón manda el melón: sólo Bendita lleva; los demás, en el orden en que se eligieron.
  assert.deepEqual(FRONT.cprOrdenCols(FRONT.cprArbol(FILAS(), claves, 'MELON'), claves), ['BENDITA', 'ROMERO', 'OTRO']);
  assert.equal(FRONT.cprVolumen(FRONT.cprArbol(FILAS(), claves, ''), 'ROMERO'), 198);
});

test('lo escondido no entra: ni su renglón, ni el total de la familia, ni el volumen', () => {
  const claves = ['ROMERO', 'BENDITA'];
  const oc = { 'f|DAMASCO|10 KG CAJA': 1 };
  const dam = FRONT.cprArbol(FILAS(), claves, '', oc).find((f) => f.label === 'DAMASCO');
  assert.deepEqual(dam.hijos.map((p) => p.label), ['LNB 10 CUBETAS']);
  assert.equal(dam.celdas.ROMERO.cant, 190);   // sin las 8 cajas de 10 kg
  assert.equal(FRONT.cprPrecio(dam.celdas.ROMERO), 46000);
  // La familia entera: se va del mapa y del volumen que ordena.
  const A = FRONT.cprArbol(FILAS(), claves, '', { 'f|DAMASCO': 1 });
  assert.deepEqual(A.map((f) => f.label), ['MELON']);
  assert.equal(FRONT.cprVolumen(A, 'ROMERO'), 0);
  assert.equal(FRONT.cprOcultoTxt('f|DAMASCO|10 KG CAJA'), 'DAMASCO · 10 KG CAJA');
  assert.equal(FRONT.cprOcultoTxt('f|UVA'), 'UVA (toda la familia)');
});

// ── V1166: el mapa por cluster ─────────────────────────────────────────────────
// Con «Comparar: Clusters» cada columna es un cluster: cprArbol recibe en qué columnas suma cada
// cliente (cprClColumnas lo arma con los clusters guardados; ver test/manual_comparador_clusters).
test('por cluster: cada casillero junta a sus clientes, y el Promedio cuenta cada renglón UNA vez', () => {
  // A: 10 bultos a $ 120. B: 30 a $ 130. C: 10 a $ 80. «Uno» = {A, B} y «Dos» = {B, C}: B está en los dos.
  const filas = [
    R({ clave: 'A', cliente: 'A', fecha: '2026-11-04', cantidad: 10, precio: 120, total: 1200 }),
    R({ clave: 'B', cliente: 'B', fecha: '2026-11-04', cantidad: 30, precio: 130, total: 3900 }),
    R({ clave: 'C', cliente: 'C', fecha: '2026-11-04', cantidad: 10, precio: 80, total: 800 }),
    R({ clave: 'D', cliente: 'D', fecha: '2026-11-04', cantidad: 50, precio: 10, total: 500 }),   // en ningún cluster elegido
  ];
  const de = (k) => ({ A: ['cl:1'], B: ['cl:1', 'cl:2'], C: ['cl:2'] })[k] || [];
  const f = FRONT.cprArbol(filas, ['cl:1', 'cl:2'], '', {}, de)[0];
  // Cada casillero, pesado por bultos: «Uno» (1.200 + 3.900) / 40; «Dos» (3.900 + 800) / 40.
  assert.equal(FRONT.cprPrecio(f.celdas['cl:1']), 5100 / 40);
  assert.equal(FRONT.cprPrecio(f.celdas['cl:2']), 4700 / 40);
  assert.equal(f.celdas['cl:1'].rows.length, 2, 'el casillero guarda los remitos de sus clientes');
  // El Promedio: B una sola vez → (1.200 + 3.900 + 800) / 50 = 118. Con B dos veces daría 122,5.
  assert.equal(f.tot.cant, 50);
  assert.equal(FRONT.cprPrecio(f.tot), 118);
  // D no está en ninguna columna: no entra ni al casillero ni al Promedio.
  assert.ok(!f.tot.rows.some((r) => r.clave === 'D'));
  // El color se mide contra ese Promedio.
  assert.ok(Math.abs(FRONT.cprDesvio(f.celdas['cl:1'], f) - (5100 / 40 / 118 - 1)) < 1e-12);
  // Las columnas, del de más volumen al de menos (los dos llevan 40: queda el orden elegido).
  assert.deepEqual(FRONT.cprOrdenCols([f], ['cl:2', 'cl:1']), ['cl:2', 'cl:1']);
  assert.equal(FRONT.cprVolumen([f], 'cl:1'), 40);
  // Sin «de», todo sigue como antes: cada cliente elegido es su columna.
  assert.deepEqual(Object.keys(FRONT.cprArbol(filas, ['A', 'B'], '')[0].celdas).sort(), ['A', 'B']);
});

test('el encabezado del mapa queda fijo: la tabla scrollea adentro de su caja', () => {
  const css = PANEL.slice(PANEL.indexOf('<div class="sec sg-mod" id="sec-sg-precios">'));
  assert.match(css, /\.cpr-wrap\{[^}]*overflow-y:auto;max-height:calc\(100vh - 150px\)/);
  assert.match(css, /\.cpr-tbl thead th\{position:sticky;top:0;z-index:3\}/);
});

// ── las rutas ──────────────────────────────────────────────────────────────────
function base() {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  db.transaction = (fn) => (...a) => {
    db.exec('BEGIN');
    try { const r = fn(...a); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return db;
}
function rutas(db) {
  return new Function('db', 'SVC', 'PAR', [
    'const { validarCargaPrecios } = SVC;',
    // V1175/V1176: el acuerdo de cada cliente y la equivalencia de cada producto (prepararFilas, y los bultos de GET /).
    'const { acuerdosDe, prepararFilas, ajusteBultosPorCliente, bultosConEquivalencia } = PAR;',
    'const FECHA = /^\\d{4}-\\d{2}-\\d{2}$/;',
    /^const SEGUIDOS_MAX = .*;\r?$/m.exec(RUTA)[0],
    /^const OCULTOS_MAX = .*;\r?$/m.exec(RUTA)[0],
    fuente(RUTA, 'function usuarioId('),
    'return {',
    '  info: ' + handler("router.get('/',") + ',',
    '  datos: ' + handler("router.get('/datos'") + ',',
    '  existentes: ' + handler("router.get('/existentes'") + ',',
    '  carga: ' + handler("router.post('/carga'") + ',',
    '  seguidos: ' + handler("router.put('/seguidos'") + ',',
    '  ocultos: ' + handler("router.put('/ocultos'") + ',',
    '};',
  ].join('\n'))(db, SVC, PAR);
}
const llamar = (h, req) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  h(Object.assign({ body: {}, query: {}, params: {}, user: { id: 5, nombre: 'Pablo' } }, req), res);
  return res;
};
const ren = (o) => Object.assign({ cliente: 'ROMERO S.R.L.', remito: '0005-1', fecha: '2026-11-04', partida: '1',
  cantidad: 10, descripcion: 'DAMASCO ... LNB  CAJA', precio: 1000, total: 10000 }, o);

test('cada carga pisa su período, para todos los clientes, y no toca lo de afuera', () => {
  const db = base(), H = rutas(db);
  let r = llamar(H.carga, { body: { archivo: 'oct.xls', renglones: [
    ren({ fecha: '2026-10-05', remito: 'A' }),
    ren({ fecha: '2026-11-04', remito: 'B', precio: 0, total: 0 }),
    ren({ fecha: '2026-11-10', remito: 'C', cliente: 'BENDITA TIERRA SRL' }),
  ] } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.data.desde, r.body.data.hasta, r.body.data.reemplazados], ['2026-10-05', '2026-11-10', 0]);
  // La segunda carga va del 1/11 al 20/11: B ya liquidado; C (Bendita) ya no viene → se va.
  r = llamar(H.existentes, { query: { desde: '2026-11-01', hasta: '2026-11-20' } });
  assert.deepEqual({ ...r.body.data }, { renglones: 2, remitos: 2 });
  r = llamar(H.carga, { body: { archivo: 'nov.xls', renglones: [
    ren({ fecha: '2026-11-01', remito: 'B', precio: 1200, total: 12000 }),
    ren({ fecha: '2026-11-20', remito: 'D', cliente: 'ROMERO SRL' }),
  ] } });
  assert.equal(r.body.data.reemplazados, 2);
  const filas = db.prepare('SELECT remito, fecha, precio, clave FROM sg_precios_remitos ORDER BY fecha').all()
    .map((x) => ({ ...x }));
  assert.deepEqual(filas, [
    { remito: 'A', fecha: '2026-10-05', precio: 1000, clave: 'ROMERO S R L' },   // fuera del período: queda
    { remito: 'B', fecha: '2026-11-01', precio: 1200, clave: 'ROMERO S R L' },
    { remito: 'D', fecha: '2026-11-20', precio: 1000, clave: 'ROMERO SRL' },
  ]);
  const cargas = db.prepare('SELECT archivo, renglones, reemplazados, usuario_nombre FROM sg_precios_cargas ORDER BY id').all()
    .map((x) => ({ ...x }));
  assert.deepEqual(cargas, [
    { archivo: 'oct.xls', renglones: 3, reemplazados: 0, usuario_nombre: 'Pablo' },
    { archivo: 'nov.xls', renglones: 2, reemplazados: 2, usuario_nombre: 'Pablo' },
  ]);
});

test('una carga con un renglón malo no escribe nada', () => {
  const db = base(), H = rutas(db);
  llamar(H.carga, { body: { renglones: [ren({ fecha: '2026-11-04' })] } });
  const r = llamar(H.carga, { body: { renglones: [ren({ fecha: '2026-11-01' }), ren({ fecha: 'ayer' })] } });
  assert.equal(r.code, 400);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_remitos').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_cargas').get().n, 1);
});

test('lo que hay: cada cliente con su volumen y su último nombre; los datos, sólo de los pedidos', () => {
  const db = base(), H = rutas(db);
  llamar(H.carga, { body: { renglones: [
    ren({ cliente: 'COMEX FRUTICOLA S.A', fecha: '2026-11-01', cantidad: 5 }),
    ren({ cliente: 'COMEX FRUTICOLA S.A.', fecha: '2026-11-09', cantidad: 7, precio: 0, total: 0 }),
    ren({ cliente: 'ROMERO S.R.L.', fecha: '2026-11-05', cantidad: 100 }),
  ] } });
  const I = llamar(H.info, {}).body.data;
  assert.deepEqual(I.clientes.map((c) => [c.clave, c.nombre, c.bultos, c.importe]), [
    ['ROMERO S R L', 'ROMERO S.R.L.', 100, 10000],
    ['COMEX FRUTICOLA S A', 'COMEX FRUTICOLA S.A.', 12, 10000],   // lo sin precio no suma plata
  ]);
  assert.deepEqual({ ...I.periodo }, { desde: '2026-11-01', hasta: '2026-11-09', renglones: 3 });
  let d = llamar(H.datos, { query: { clientes: 'COMEX FRUTICOLA S A' } }).body.data;
  assert.equal(d.length, 2);
  assert.equal(d[0].familia, 'DAMASCO');
  d = llamar(H.datos, { query: { clientes: 'COMEX FRUTICOLA S A,ROMERO S R L', desde: '2026-11-02', hasta: '2026-11-08' } }).body.data;
  assert.deepEqual(d.map((x) => x.clave), ['ROMERO S R L']);
  assert.deepEqual(llamar(H.datos, { query: {} }).body.data, []);
  assert.equal(llamar(H.datos, { query: { clientes: 'X', desde: '1/11' } }).code, 400);
});

test('los clientes que se comparan son de cada usuario, en el orden elegido', () => {
  const db = base(), H = rutas(db);
  assert.equal(llamar(H.seguidos, { body: { claves: ['B', 'A', 'B'] } }).code, 200);
  llamar(H.seguidos, { user: { id: 9 }, body: { claves: ['Z'] } });
  assert.deepEqual(llamar(H.info, {}).body.data.seguidos, ['B', 'A']);
  assert.deepEqual(llamar(H.info, { user: { id: 9 } }).body.data.seguidos, ['Z']);
  llamar(H.seguidos, { body: { claves: [] } });
  assert.deepEqual(llamar(H.info, {}).body.data.seguidos, []);
  assert.equal(llamar(H.seguidos, { body: { claves: Array.from({ length: 13 }, (_, i) => 'C' + i) } }).code, 400);
  assert.equal(llamar(H.seguidos, { body: {} }).code, 400);
});

test('lo escondido es de cada usuario y sólo acepta familias o productos', () => {
  const db = base(), H = rutas(db);
  assert.equal(llamar(H.ocultos, { body: { claves: ['f|UVA', 'f|DAMASCO|10 KG CAJA', 'f|UVA'] } }).code, 200);
  llamar(H.ocultos, { user: { id: 9 }, body: { claves: ['f|MELON'] } });
  assert.deepEqual(llamar(H.info, {}).body.data.ocultos, ['f|DAMASCO|10 KG CAJA', 'f|UVA']);
  assert.deepEqual(llamar(H.info, { user: { id: 9 } }).body.data.ocultos, ['f|MELON']);
  llamar(H.ocultos, { body: { claves: [] } });
  assert.deepEqual(llamar(H.info, {}).body.data.ocultos, []);
  assert.equal(llamar(H.ocultos, { body: { claves: ['DROP TABLE'] } }).code, 400);
  assert.equal(llamar(H.ocultos, { body: {} }).code, 400);
});

// ── el cableado ────────────────────────────────────────────────────────────────
test('la pantalla está en el menú de Ventas, con su permiso, su lectura cerrada y su manual', () => {
  assert.match(leer('src/index.js'), /app\.use\("\/api\/sg\/precios",\s*sgPreciosRouter\)/);
  // Antes del router genérico de /api/sg, que si no se la come.
  const idx = leer('src/index.js');
  assert.ok(idx.indexOf('"/api/sg/precios"') < idx.indexOf('app.use("/api/sg",'));
  assert.match(leer('src/servicios/ensure_api_prefijos.js'), /\['sg-precios',\s*'sg\/precios'\]/);
  assert.match(leer('src/servicios/permisos.js'), /'\/api\/sg\/precios',/);
  const sg = leer('src/servicios/ensure_modulo_sg.js');
  assert.match(sg, /\["sg-precios", "⚖️ Comparador de precios", 656\]/);
  assert.match(sg, /\['Administración de Ventas',\s*656,\s*'sg-precios'\]/);
  assert.match(PANEL, /<div class="ni" data-sec="sg-precios"><\/div>/);
  assert.match(PANEL, /'sg-precios': function\(\)\{ cprInit\(\); \}/);
  assert.match(PANEL, /<div class="sec sg-mod" id="sec-sg-precios">/);
  assert.match(PANEL, /sgManualAbrir\('precios'\)/);
  assert.match(PANEL, /SG_MANUAL\.precios = \{ titulo: 'Comparador de precios'/);
  assert.match(fuente(PANEL, 'SG_MANUAL.precios = {'), /V1160/);
  assert.match(fuente(PANEL, 'SG_MANUAL.precios = {'), /V1161[\s\S]*Esconder lo que no interesa/);
  // Subir es de quien puede operar.
  assert.match(fuente(PANEL, 'function cprInit(){'), /lnbPuedeOperar\('sg-precios'\)/);
});

test('la ventana de carga se abre en blanco: lo leído la vez pasada no se puede guardar de nuevo', () => {
  const f = fuente(PANEL, 'function cprCargaAbrir(){');
  assert.match(f, /CPR\.lectura = null/);
  assert.match(f, /cpr-carga-file'\)\.value = ''/);
  assert.match(f, /cpr-carga-guardar'\)\.style\.display = 'none'/);
});
