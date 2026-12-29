// ══ EL «¿CÓMO SE USA?» DE «ADENTRO DE UN CLUSTER» Y DE LA CANASTA (V1167) ════════════════════
//
// Pablo, 12/12/2026: «RECORDÁ QUE TAMBIÉN DEBO PODER COMPARAR ADENTRO DE UN CLUSTER... O SEA PUEDO
// COMPARAR VARIOS CLUSTERS O LAS COSAS QUE ESTÁN ADENTRO DEL CLUSTER, QUIERO ESAS OPCIONES». Y en PALTA,
// que mezcla la «UNIDAD» (unos $ 1.025 el bulto) con cajas de $ 25.000 a $ 51.000, el renglón de la
// familia decía «▲1369%» o «▼57%»: comparaba el promedio de cosas distintas. Ahora compara por canasta.
//
// ESTE TEST NO CONTROLA QUE EL TEXTO EXISTA. Controla que lo que el manual AFIRMA de «Adentro de un
// cluster» y de la canasta siga siendo cierto en el código: las funciones del panel se CORREN (sacadas de
// panel.html, con un DOM de mentira) y las herramientas del servidor también. Molde:
// test/manual_comparador_clusters.test.mjs. Se corre también sobre una copia (LNB_RAIZ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const PANEL = leer('src/panel.html');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const CAT = await imp('src/servicios/sg_precios_herramientas.js');

const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i > 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
// Las secciones del manual, leídas corridas (están escritas como cadenas de JS sumadas).
const corrido = (s) => s.replace(/'\r?\n\s*\+ '/g, '');
const MANUAL = trozo(PANEL, "SG_MANUAL.precios = { titulo: 'Comparador de precios'", '\n};');
const DENTRO = corrido(trozo(MANUAL, '<h3>Adentro de un cluster <span class="ver">V1167</span></h3>', '// ── LAS HERRAMIENTAS, UNA POR UNA (V1165) ──'));
const MAPA = corrido(trozo(MANUAL, '<h3>Leer el mapa</h3>', '<h3>Mapa de precios o Análisis de clientes'));
const dice = (sec, frase) => assert.ok(sec.includes(frase), 'el manual ya no dice: «' + frase.slice(0, 90) + '…»');
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ' ' + a + ' ≠ ' + b);
const tic = () => new Promise((r) => setTimeout(r, 0));

// ── las funciones del panel, corridas ──────────────────────────────────────────────
// Una función de panel.html por su firma, balanceando llaves.
function fuente(firma) {
  const i = PANEL.indexOf(firma);
  assert.ok(i >= 0, 'no está en el panel: ' + firma);
  let prof = 0, k = PANEL.indexOf('{', i);
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}') { prof--; if (prof === 0) break; }
  }
  return PANEL.slice(i, k + 1);
}
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Los números se escriben con los formateadores de verdad del panel.
const NUM = new Function(fuente('function cprPlata(') + '\n' + fuente('function cprCant(') + '\nreturn { cprPlata: cprPlata, cprCant: cprCant };')();
// Las constantes del comparador, tal cual están en el panel (una por renglón).
const CONSTANTES = [...PANEL.matchAll(/\nvar CPR_[A-Z_]+ = [^\n]*;/g)].map((m) => m[0]).join('');
const constante = (n) => new Function(CONSTANTES + '\nreturn ' + n + ';')();

// Arma un panel chiquito: las funciones pedidas, el estado y un DOM de mentira. Lo que no se incluye y se
// llama va en `stubs` (y queda anotado en `llamadas`, igual que los toast).
function panel(fns, { CPR = {}, CPRA = {}, puede = true, guardado = {}, api = null, stubs = {}, vars = {} } = {}) {
  const dom = {};
  const el = (id) => dom[id] || (dom[id] = { id, value: '', innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} }, focus() {} });
  const llamadas = [];
  const pedidos = [];
  const st = { ...stubs };
  for (const n of Object.keys(st)) { const f = st[n]; st[n] = (...a) => { llamadas.push([n, ...a]); return f(...a); }; }
  const env = {
    CPR, CPRA, eid: el, escH, cprPlata: NUM.cprPlata, cprCant: NUM.cprCant, lnbPuedeOperar: () => puede,
    toast: (...a) => { llamadas.push(['toast', ...a]); }, closeMB() {}, plaFechaTxt: (f) => f, confirm: () => true,
    document: { querySelectorAll: () => [] }, window: { innerWidth: 1400 },
    localStorage: { getItem: (k) => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); } },
    api: (url, method, body) => { pedidos.push({ url, method, body }); return Promise.resolve(api ? api(url, method, body) : { ok: true, data: [] }); },
    ...st, ...vars,
  };
  const cuerpo = CONSTANTES + '\n' + fns.map((f) => fuente('function ' + f + '(')).join('\n') + '\nreturn {' + fns.join(',') + '};';
  const f = new Function(...Object.keys(env), cuerpo)(...Object.values(env));
  return { ...f, dom, el, llamadas, pedidos, guardado, CPR, CPRA };
}
const HELPERS = ['cprClPorClave', 'cprClDe', 'cprClSueltos', 'cprClUnidades', 'cprClElegidos', 'cprClNombre', 'cprClMiembros', 'cprClColumnas'];
const ARBOL = ['cprArbol', 'cprCelda', 'cprSumar', 'cprPrecio', 'cprLunes', 'cprSemanaTxt', 'cprDiaTxt', 'cprOrdenCols', 'cprVolumen'];
const FILA = ['cprFila', 'cprAbierto', 'cprCanasta', 'cprPct', 'cprCanastaTxt', 'cprDesvio', 'cprColor', 'cprNombre', 'cprPromTxt', 'cprRestoTxt', 'cprEqTxt'];
const MAPA_FNS = [...HELPERS, ...ARBOL, ...FILA, 'cprPintar', 'cprKpis', 'cprLeyenda', 'cprDet', 'cprDetVal', 'cprDetValCuenta', 'spMontoTexto', 'spMontoValor', 'cprAcuNota', 'cprEqNota', 'cprOcultosBarra', 'cprClComoArmar',
  'cprDentroCl', 'cprDentroArbol', 'cprDentroVacio', 'cprDentroSeFue', 'cprColNombre', 'cprDentroMax', 'cprDentroOyente'];
const AN_FNS = ['cprAnPintar', 'cprAnH', 'cprRico', 'cprAnAlDia', 'cprAnSinDentro', 'cprBaseVieja', 'cprDentroCl', 'cprDentroSeFue',
  'cprKpisHtml', 'cprLeyHtml', 'cprLeyClaro', ...HELPERS];
const AN_STUBS = { cprAnSelects() {}, cprClCargar: () => Promise.resolve({ ok: true }), cprChips() {}, cprAnBases() {}, cprCargarDatos() {},
  cprUnidad() {}, cprUnidadBotones() {} };

// El estado del mapa, como lo deja el panel.
const mapa = (o = {}) => ({ info: { clientes: [] }, datos: [], seguidos: [], ocultos: {}, porDefecto: false, nivel: 1, abiertos: {}, nodos: [],
  cols: [], vista: 'mapa', unidad: 'clientes', clusters: [], clClientes: [], clFuera: [], dentro: null, dentroNombre: '', resto: [], ...o });
const padron = (claves) => ({ clientes: claves.map((k) => ({ clave: k, nombre: 'Cliente ' + k, bultos: 1 })) });
// Un renglón de remito, como lo trae /datos: diez bultos de DAMASCO CAJA 5 la semana del 2/11.
let ID = 0;
const fila = (clave, q, precio, o = {}) => {
  const r = { id: ++ID, cliente: 'Cliente ' + clave, clave, remito: 'R' + ID, fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: '', cantidad: q, precio, ...o };
  r.total = r.cantidad * r.precio;
  return r;
};
// «Interior»: 17 clientes. C01 lleva 40 bultos, C02 38… C16 10; C17 no tiene remitos. X no es del cluster.
const INTERIOR = Array.from({ length: 17 }, (_, i) => 'C' + String(i + 1).padStart(2, '0'));
const filasInterior = () => INTERIOR.slice(0, 16).map((k, i) => fila(k, 40 - 2 * i, 100 + i)).concat([fila('X', 100, 500)]);
const conInterior = (o = {}) => mapa({ unidad: 'dentro', dentro: 4, info: padron(INTERIOR.concat(['X'])),
  clusters: [{ id: 4, nombre: 'Interior', claves: INTERIOR.slice() }], datos: filasInterior(), ...o });
// Para el análisis: A paga 120, B 100, C 80 y D 100, diez bultos cada uno. «Súper» = {A, B, C}; D afuera.
const R = (o) => fila(o.cliente, 10, o.precio, { cliente: o.cliente, remito: 'R1' });
const CUATRO = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
const SUPER = [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }];

// ── 1 · ADENTRO DE UN CLUSTER ─────────────────────────────────────────────────────────

test('«con Comparar: Adentro de un cluster se mira un cluster por dentro: sus clientes, uno por uno»', () => {
  dice(DENTRO, '<p>Con <b>Comparar: Adentro de un cluster</b> se mira <b>un cluster por dentro</b>: sus clientes, uno por uno, cada uno contra los otros del mismo cluster.</p>');
  // El tercer botón de «Comparar», al lado de Clientes y Clusters.
  const arriba = trozo(PANEL, '<div class="cpr-arriba">', '<div class="cpr-card">');
  assert.match(arriba, /<div class="cpr-seg" id="cpr-unidad"><button data-u="clientes"[^>]*>👤 Clientes<\/button><button data-u="clusters"[^>]*>🧩 Clusters<\/button><button data-u="dentro" onclick="cprUnidad\('dentro'\)"[^>]*>🔎 Adentro de un cluster<\/button><\/div>/);
  // Lo elige y lo guarda; con cualquier otra cosa, clientes.
  const p = panel(['cprUnidad', 'cprDentroValido', 'cprDentroCl'], { CPR: mapa({ clusters: SUPER }),
    stubs: { cprUnidadBotones() {}, cprChips() {}, cprCargarDatos() {} } });
  p.cprUnidad('dentro');
  assert.equal(p.CPR.unidad, 'dentro');
  assert.equal(p.guardado.cpr_unidad, 'dentro');
  p.cprUnidad('otra cosa');
  assert.equal(p.CPR.unidad, 'clientes');
});

test('«arriba, en Cluster a mirar por dentro, se elige cuál; se acuerda del último; si ya no existe, el primero; «Sin cluster» no está»', () => {
  dice(DENTRO, 'Arriba, en <b>Cluster a mirar por dentro</b>, se elige cuál. La pantalla se acuerda del último; si ya no existe, arranca con el primero de la lista. «Sin cluster» no está: no es un grupo que alguien armó.');
  const CLS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Solo', claves: ['C'] }, { id: 3, nombre: 'Vacío', claves: [] }];
  const p = panel(['cprChips', 'cprChipsDentro', 'cprUnidad', 'cprDentroValido', 'cprDentroCl', ...HELPERS], {
    CPR: mapa({ info: padron(['A', 'B', 'C', 'D']), clusters: CLS, dentro: 2 }),
    stubs: { cprUnidadBotones() {}, cprCargarDatos() {}, cprChipsCl: () => '' } });
  p.cprUnidad('dentro');
  assert.equal(p.CPR.dentro, 2, 'el último que se miró');
  assert.equal(p.guardado.cpr_dentro, '2');
  assert.equal(p.el('cpr-chips-lbl').innerHTML, 'Cluster a mirar por dentro');
  const sel = p.el('cpr-chips').innerHTML;
  assert.match(sel, /<select id="cpr-dentro-sel" title="Cluster a mirar por dentro" onchange="cprDentroDe\(this\.value\)">/);
  assert.match(sel, /<option value="1">Uno — 2 clientes<\/option><option value="2" selected>Solo — 1 cliente<\/option><option value="3">Vacío — 0 clientes<\/option><\/select>/);
  assert.ok(!sel.includes('Sin cluster'), 'D no está en ninguno, y aun así «Sin cluster» no se mira por dentro');
  // Si el guardado ya no existe, el primero de la lista (y se guarda ése).
  p.CPR.dentro = 99;
  p.cprUnidad('dentro');
  assert.equal(p.CPR.dentro, 1);
  assert.equal(p.guardado.cpr_dentro, '1');
  // Al volver a entrar: lo guardado, validado cuando llega la lista.
  const ini = fuente('function cprInit(){');
  assert.match(ini, /CPR\.dentro = localStorage\.getItem\('cpr_dentro'\) \|\| null;/);
  assert.match(ini, /if \(CPR\.unidad === 'dentro'\) cprDentroValido\(\);/);
  // Sin clusters, lo dice.
  const n = panel(['cprChipsDentro', 'cprDentroCl'], { CPR: mapa({ info: padron(['A']), unidad: 'dentro' }) });
  assert.match(n.cprChipsDentro(), /Todavía no hay clusters: armalos con <b>🧩 Clusters<\/b>, arriba a la derecha\./);
});

test('«quién está se cambia en 🧩 Clusters; si el cluster todavía no tiene clientes, la pantalla lo dice y lleva a 🧩 Clusters»', async () => {
  dice(DENTRO, 'Quién está en el cluster se cambia en <b>🧩 Clusters</b>, como siempre. Si el cluster todavía no tiene clientes, la pantalla lo dice y lleva a «🧩 Clusters».');
  const CLS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }, { id: 3, nombre: 'Vacío', claves: [] }];
  const p = panel(['cprChipsDentro', 'cprDentroCl'], { CPR: mapa({ info: padron(['A', 'B', 'C']), clusters: CLS, unidad: 'dentro', dentro: 1 }) });
  assert.match(p.cprChipsDentro(), /Quién está se cambia en <button class="btn bo bs" onclick="cprClAbrir\(\)">🧩 Clusters<\/button>/);
  p.CPR.dentro = 3;
  assert.match(p.cprChipsDentro(), /«Vacío» todavía no tiene clientes: se le ponen en <button class="btn bo bs" onclick="cprClAbrir\(\)">🧩 Clusters<\/button>/);
  // El mapa de un cluster vacío: lo dice, sin fichas, con el botón que abre ESE cluster.
  const m = panel(MAPA_FNS, { CPR: mapa({ info: padron(['A', 'B', 'C']), clusters: CLS, unidad: 'dentro', dentro: 3 }) });
  m.cprPintar();
  assert.equal(m.el('cpr-mapa').innerHTML, '<div class="cpr-vacio"><b>«Vacío» todavía no tiene clientes</b>Para mirarlo por dentro, ponele clientes en «🧩 Clusters».'
    + '<br><button class="btn bb bs" onclick="cprClAbrir(3)">🧩 Clusters</button></div>');
  assert.equal(m.el('cpr-kpis').innerHTML, '');
  const v = panel(MAPA_FNS, { puede: false, CPR: mapa({ info: padron(['A']), clusters: CLS, unidad: 'dentro', dentro: 3 }) });
  v.cprPintar();
  assert.match(v.el('cpr-mapa').innerHTML, /Se los pone quien puede operar el comparador, con «🧩 Clusters»\.<\/div>$/);
  // La ventana se abre en el cluster pedido; sin pedir, en el que se mira por dentro.
  const CPRC = { sel: null };
  const a = panel(['cprClAbrir'], { CPR: mapa({ clusters: CLS, unidad: 'dentro', dentro: 2 }), vars: { CPRC },
    stubs: { cprClCargar: () => Promise.resolve({ ok: true }), cprClPintar() {} } });
  a.cprClAbrir(3);
  await tic();
  assert.equal(CPRC.sel, 3);
  a.cprClAbrir();
  await tic();
  assert.equal(CPRC.sel, 2);
  // Lo que se cambia en «🧩 Clusters» se ve en el mapa de adentro: un rato después del último cambio, la pantalla de
  // atrás vuelve a pedir sus datos, como con Comparar: Clusters. Con clientes no hace falta: sus columnas no cambian.
  // (Tercera revisión V1167: mutando cprClRefrescarLuego para que adentro no se pusiera al día, ningún test lo notaba.)
  const alCambiar = (unidad) => {
    const q = panel(['cprClRefrescarLuego', 'cprDentroCl'], { CPR: mapa({ unidad, dentro: 1, clusters: CLS.slice(), vista: 'mapa' }), CPRA: {},
      vars: { CPRC: { luego: null }, setTimeout: (f) => f(), clearTimeout() {} },
      stubs: { cprChips() {}, cprAnBases() {}, cprCargarDatos() {}, cprAnPedir() {}, cprDentroSeFue() {} } });
    q.cprClRefrescarLuego();
    return q.llamadas.map((x) => x[0]);
  };
  assert.deepEqual(alCambiar('dentro'), ['cprChips', 'cprCargarDatos']);
  assert.deepEqual(alCambiar('clusters'), ['cprChips', 'cprCargarDatos']);
  assert.deepEqual(alCambiar('clientes'), ['cprChips']);
});

test('«en el Mapa, cada columna es un cliente del cluster con remitos, de más a menos volumen, y el Promedio es el del cluster entero»', () => {
  dice(DENTRO, 'En el <b>Mapa de precios</b>, cada columna es un cliente del cluster con remitos en lo que se está mirando, de más a menos volumen, y el <b>Promedio</b> es el del cluster entero: cada remito una vez.');
  // «Uno» = {A, B, C}: C no tiene remitos; X no es del cluster y lleva más que todos.
  const filas = [fila('A', 10, 100), fila('B', 30, 120), fila('X', 50, 300)];
  const p = panel(MAPA_FNS, { CPR: mapa({ unidad: 'dentro', dentro: 1, datos: filas, info: padron(['A', 'B', 'C', 'X']),
    clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B', 'C'] }] }) });
  p.cprPintar();
  assert.deepEqual(p.CPR.cols, ['B', 'A'], 'los del cluster con remitos, de más a menos volumen');
  const fam = p.CPR.nodos[0];
  assert.equal(fam.tot.cant, 40, 'X no entra en el Promedio');
  assert.equal(p.cprPrecio(fam.tot), (1000 + 3600) / 40);
  const html = p.el('cpr-mapa').innerHTML;
  assert.ok(html.includes('<th class="cpr-prom" title="Promedio ponderado de los clientes de «Uno»: cada remito una vez">Promedio</th>'));
  assert.ok(!html.includes('Cliente X') && !html.includes('Cliente C'), 'ni el de afuera ni el que no tiene remitos');
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>Columnas: los clientes de «Uno», de más a menos volumen</span>'));
  // Los datos: /datos?clusters=<id> trae los renglones de TODOS sus clientes (sin el tope de 40 por nombre).
  const d = panel(['cprCargarDatosDentro', 'cprDentroCl'], { CPR: mapa({ unidad: 'dentro', dentro: 1, clusters: [{ id: 1, nombre: 'Uno', claves: ['A'] }] }),
    stubs: { cprClCargar: () => Promise.resolve({ ok: true }), cprChips() {}, cprFamilias() {}, cprPintar() {} } });
  d.el('cpr-desde').value = '2026-11-01';
  d.el('cpr-hasta').value = '2026-11-30';
  d.cprCargarDatosDentro();
  assert.equal(d.pedidos[0].url, '/api/sg/precios/datos?clusters=1&desde=2026-11-01&hasta=2026-11-30');
  assert.match(leer('src/rutas/sg_precios.js'), /String\(q\.clusters \|\| ''\)/);
});

test('«si son más de 14, van los 13 de más volumen y «Resto»; las columnas suman justo el Promedio; un clic en «Resto» muestra los remitos con el cliente»', () => {
  dice(DENTRO, 'Entran hasta 14 columnas, las que caben con cada precio entero: en una pantalla angosta, menos (en el teléfono no, porque ahí la tabla se desliza de costado). Si no entran todos los clientes, van los de más volumen y una última columna, <b>Resto</b>, que junta a los demás: las columnas suman justo el Promedio. Un clic en un precio de «Resto» muestra sus remitos con el nombre de cada cliente.');
  assert.equal(constante('CPR_MAX_DENTRO'), 14);
  const p = panel(MAPA_FNS, { CPR: conInterior() });
  p.cprPintar();
  assert.deepEqual(p.CPR.cols, INTERIOR.slice(0, 13).concat(['cl:resto']));
  assert.deepEqual(p.CPR.resto, ['C14', 'C15', 'C16'], 'C17 no tiene remitos: no va ni en «Resto»');
  // Cada renglón suma en UNA columna: en todos los niveles, las columnas suman justo el Promedio.
  const nodos = [];
  const bajar = (n) => { nodos.push(n); n.hijos.forEach(bajar); };
  bajar(p.CPR.nodos[0]);
  assert.equal(nodos.length, 4, 'familia, producto, semana y día');
  for (const n of nodos) {
    let cant = 0, imp = 0;
    for (const k of p.CPR.cols) if (n.celdas[k]) { cant += n.celdas[k].cant; imp += n.celdas[k].imp; }
    assert.equal(cant, n.tot.cant, n.key);
    cerca(imp, n.tot.imp, n.key);
  }
  assert.ok(nodos[0].tot.rows.every((r) => r.clave !== 'X'), 'X no es del cluster');
  // La columna: su nombre, cuántos junta y su volumen (14 + 12 + 10 bultos).
  const html = p.el('cpr-mapa').innerHTML;
  assert.ok(html.includes('<th title="Resto: 3 clientes de «Interior», los de menos volumen, juntos · 36 bultos en lo que se está mirando">Resto (3 clientes)<div'), html.slice(0, 3000));
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>Columnas: los clientes de «Interior», de más a menos volumen; los de menos, juntos en «Resto»</span>'));
  // Un clic en un precio de «Resto»: sus remitos, con la columna Cliente.
  const j = p.CPR.cols.indexOf('cl:resto');
  assert.ok(html.includes('onclick="cprDet(0,' + j + ')"'));
  p.cprDet(0, j);
  assert.equal(p.el('cpr-det-tit').textContent, 'Resto (3 clientes) · DAMASCO');
  const det = p.el('cpr-det-cuerpo').innerHTML;
  assert.match(det, /<th class="t">Cliente<\/th>/);
  for (const k of ['C14', 'C15', 'C16']) assert.ok(det.includes('>Cliente ' + k + '</td>'), k);
  assert.ok(!det.includes('>Cliente C13</td>'));
  assert.match(det, /^<div[^>]*>3 renglones de remito\. Junta los remitos de los clientes de menos volumen de «Interior»: la columna Cliente dice de quién es cada uno\./);
  // Un cliente solo no necesita la columna; el Promedio sí, y dice de quién es.
  p.cprDet(0, 0);
  assert.ok(!p.el('cpr-det-cuerpo').innerHTML.includes('<th class="t">Cliente</th>'));
  p.cprDet(0, -1);
  assert.equal(p.el('cpr-det-tit').textContent, 'Todos los clientes de «Interior» · DAMASCO');
  assert.match(p.el('cpr-det-cuerpo').innerHTML, /<th class="t">Cliente<\/th>/);
  // Con 14 o menos no hay «Resto».
  const q = panel(MAPA_FNS, { CPR: conInterior({ datos: filasInterior().filter((r) => !['C15', 'C16'].includes(r.clave)) }) });
  q.cprPintar();
  assert.deepEqual(q.CPR.cols, INTERIOR.slice(0, 14));
  assert.ok(!q.el('cpr-mapa').innerHTML.includes('Resto') && !q.el('cpr-ley').innerHTML.includes('Resto'));
  // En el teléfono la tabla se desliza adentro de su recuadro, con lugar para el precio entero de cada columna.
  assert.ok(html.startsWith('<table class="cpr-tbl" style="--cpr-minw:' + (200 + 118 + 14 * constante('CPR_COL_MIN')) + 'px">'));
  assert.match(PANEL, /@media\(max-width:900px\)\{\s*#sec-sg-precios \.cpr-wrap\{overflow-x:auto !important\}\s*#sec-sg-precios \.cpr-tbl\{min-width:max\(760px,var\(--cpr-minw,760px\)\)\}/);
});

test('en una pantalla angosta entran menos columnas, las que caben con cada precio entero: «Resto» junta a los demás y la leyenda lo dice', async () => {
  // El comparador se mira al lado del menú (268 px) y con el margen de la pantalla (64 px): en una de 1366 quedan
  // unos 1034 px para el mapa. Con 14 columnas eran 51 px cada una, y 155 de 170 precios se cortaban callados.
  const MIN = constante('CPR_COL_MIN'), TOPE = constante('CPR_MAX_DENTRO');
  // Lo que pide un precio entero en la letra del panel (DM Sans, medida en el navegador): «$ 99.999» 51,7 px más la
  // ★ 8,3 px, o «$ 123.456» 56,1 px; más 6 px de relleno de cada lado.
  assert.ok(MIN >= Math.ceil(51.7 + 8.3 + 12) && MIN >= Math.ceil(56.1 + 12), 'una columna tiene lugar para el precio entero');
  const pintar = (ancho, ventana = 1400, o = {}) => {
    const p = panel(MAPA_FNS, { CPR: conInterior(o), vars: { window: { innerWidth: ventana } } });
    p.el('cpr-mapa').clientWidth = ancho;
    p.cprPintar();
    return p;
  };
  const col = (p, w, n) => (w - p.cprColNombre(n) - 118) / n;
  // 1034 px: entran 9 columnas, 8 clientes y «Resto» con los otros 8. Cada una con su precio entero; una más no entra.
  const p = pintar(1034);
  assert.equal(p.CPR.dentroMax, 9);
  assert.deepEqual(p.CPR.cols, INTERIOR.slice(0, 8).concat(['cl:resto']));
  assert.deepEqual(p.CPR.resto, INTERIOR.slice(8, 16));
  assert.ok(col(p, 1034, 9) >= MIN && col(p, 1034, 10) < MIN);
  assert.ok(p.el('cpr-mapa').innerHTML.startsWith('<table class="cpr-tbl" style="--cpr-minw:' + (p.cprColNombre(9) + 118 + 9 * MIN)
    + 'px"><colgroup><col style="width:' + p.cprColNombre(9) + 'px">'));
  // Las columnas siguen sumando justo el Promedio.
  const fam = p.CPR.nodos[0];
  assert.equal(p.CPR.cols.reduce((s, k) => s + (fam.celdas[k] ? fam.celdas[k].cant : 0), 0), fam.tot.cant);
  assert.ok(p.el('cpr-mapa').innerHTML.includes('>Resto (8 clientes)<div'));
  // La leyenda dice por qué hay menos.
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>Columnas: los clientes de «Interior», de más a menos volumen; los de menos, juntos en «Resto» (con la ventana más ancha, entran más)</span>'));
  // Más ancho, más columnas, cada una con su precio entero; nunca más que el tope.
  for (const [w, n] of [[1108, 10], [1204, 11], [1588, 14], [2400, 14]]) {
    const q = pintar(w);
    assert.equal(q.CPR.dentroMax, n, w + ' px');
    assert.ok(col(q, w, n) >= MIN, w + ' px: cada precio entero');
    if (n < TOPE) assert.ok(col(q, w, n + 1) < MIN, w + ' px: una más no entra');
  }
  const ancho = pintar(1700);
  assert.deepEqual(ancho.CPR.cols, INTERIOR.slice(0, 13).concat(['cl:resto']));
  assert.ok(!ancho.el('cpr-ley').innerHTML.includes('con la ventana más ancha'), 'con el tope no hay nada que decir');
  // Si entran todos, no hay «Resto».
  const pocos = pintar(1034, 1400, { datos: filasInterior().filter((r) => ['C01', 'C02', 'C03', 'X'].includes(r.clave)) });
  assert.deepEqual(pocos.CPR.cols, ['C01', 'C02', 'C03']);
  assert.ok(!pocos.el('cpr-ley').innerHTML.includes('Resto'));
  // En el teléfono (900 px o menos) la tabla se desliza adentro de su recuadro: entran todas, hasta el tope. Y sin
  // saber el ancho (el mapa no se ve), también el tope.
  assert.equal(pintar(300, 800).CPR.dentroMax, TOPE);
  assert.equal(pintar(870, 900).CPR.dentroMax, TOPE);
  assert.equal(pintar(0).CPR.dentroMax, TOPE);
  // Si cambia el ancho —se agranda la ventana, se esconde el menú— se vuelve a pintar con las que entran ahora.
  const oyentes = [];
  class RO { constructor(f) { this.f = f; oyentes.push(this); } observe(el) { this.el = el; } }
  const v = panel(MAPA_FNS, { CPR: conInterior(), vars: { window: { innerWidth: 1400, ResizeObserver: RO } } });
  const caja = v.el('cpr-mapa');
  caja.clientWidth = 1034;
  v.cprPintar();
  v.cprPintar();
  assert.equal(oyentes.length, 1, 'uno solo para toda la pantalla');
  assert.equal(oyentes[0].el, caja);
  assert.equal(v.CPR.cols.length, 9);
  const avisar = async (w, o = {}) => {
    caja.clientWidth = w;
    Object.assign(v.CPR, o);
    v.CPR.nodos.marca = true;   // si se vuelve a pintar, la marca se pierde
    oyentes[0].f();
    await new Promise((r) => setTimeout(r, 300));
    return !v.CPR.nodos.marca;
  };
  assert.equal(await avisar(1700), true);
  assert.equal(v.CPR.cols.length, 14, 'con más ancho, más columnas');
  assert.equal(await avisar(1720), false, 'otro ancho donde entran las mismas: no se vuelve a pintar');
  assert.equal(await avisar(0), false, 'el mapa no se ve: no se pinta');
  assert.equal(await avisar(1034, { vista: 'an' }), false, 'mirando el análisis, no');
  assert.equal(await avisar(1034, { vista: 'mapa', unidad: 'clientes' }), false, 'comparando clientes, no');
  assert.equal(await avisar(1034, { unidad: 'dentro' }), true);
  assert.equal(v.CPR.cols.length, 9);
  // Y si un precio igual no entra (comparando 12 clientes elegidos a mano, por ejemplo), se ve el «…»: no se corta
  // callado. El precio, «sin precio» y el renglón de abajo son bloques adentro del casillero.
  assert.match(PANEL, /#sec-sg-precios \.cpr-tbl td>div\{overflow:hidden;text-overflow:ellipsis\}/);
  const fila0 = p.el('cpr-mapa').innerHTML.split('<tr class="cpr-l')[1].split('<td class="cpr-c').slice(1).map((t) => '<td class="cpr-c' + t);
  assert.equal(fila0.length, 10, 'las 9 columnas y el Promedio');
  assert.ok(fila0.every((c) => /^<td class="cpr-c[^"]*"[^>]*><div class="cpr-(p|sp)">[^<]*<\/div><div class="cpr-b">/.test(c)), 'el precio va en un div del casillero');
});

test('«las fichas de arriba dicen cuántos clientes del cluster tienen remitos en lo que se mira y cuántos no»', () => {
  dice(DENTRO, 'Las fichas de arriba dicen cuántos clientes del cluster tienen remitos en lo que se mira y cuántos no.');
  const kpis = (claves, datos = filasInterior()) => {
    const p = panel(MAPA_FNS, { CPR: conInterior({ datos, clusters: [{ id: 4, nombre: 'Interior', claves }] }) });
    p.cprPintar();
    return p.el('cpr-kpis').innerHTML;
  };
  const k = kpis(INTERIOR);
  assert.match(k, /<small>Remitos<\/small><b>16<\/b><small>16 de sus 17 clientes; 1 no tiene remitos en lo que se mira<\/small>/, 'X no cuenta');
  assert.match(kpis(INTERIOR.concat(['C18'])), /<small>16 de sus 18 clientes; 2 no tienen remitos en lo que se mira<\/small>/);
  assert.match(kpis(INTERIOR, filasInterior().filter((r) => r.clave === 'C01')), /<small>1 de sus 17 clientes; 16 no tienen remitos en lo que se mira<\/small>/);
  assert.match(kpis(INTERIOR.slice(0, 16)), /<small>De sus 16 clientes<\/small>/);
  assert.match(kpis(['C01']), /<small>De su único cliente<\/small>/);
  assert.match(kpis(['C17']), /<small>Su único cliente no tiene remitos en lo que se mira<\/small>/);
  // Cada renglón cuenta una vez, aunque aparezca en dos renglones de arriba (por ejemplo, dos grupos).
  const p = panel(MAPA_FNS, { CPR: conInterior() });
  const r = fila('C01', 10, 100);
  const nodo = (key) => ({ key, nivel: 0, label: key, hijos: [], celdas: {}, tot: { cant: 10, cantP: 10, imp: 1000, sinP: 0, rows: [r] } });
  p.cprKpis([nodo('f|G1'), nodo('f|G2')]);
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>10<\/b><small>2 familias<\/small>/);
});

test('«con Comparar: Clusters, un clic en el nombre de un cluster lo abre por dentro; la ficha de un cluster tiene «🔎 Ver sus clientes por dentro»»', async () => {
  dice(DENTRO, 'Con <b>Comparar: Clusters</b>, un clic en el <b>nombre de un cluster</b>, arriba de su columna, lo abre por dentro. La ficha de un cluster tiene el botón <b>🔎 Ver sus clientes por dentro</b>, que hace lo mismo.');
  // El mapa con clusters: «Uno» y «Dos» llevan su nombre para tocar; «Sin cluster» (D) no.
  const CLS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const filas = [fila('A', 10, 100), fila('B', 10, 120), fila('C', 10, 80), fila('D', 10, 90)];
  const p = panel(MAPA_FNS, { CPR: mapa({ unidad: 'clusters', datos: filas, info: padron(['A', 'B', 'C', 'D']), clusters: CLS }) });
  p.cprPintar();
  const html = p.el('cpr-mapa').innerHTML;
  for (const [id, nom] of [[1, 'Uno'], [2, 'Dos']]) {
    assert.ok(html.includes('<span class="cpr-th-a" data-id="' + id + '" onclick="cprDentroDe(this.getAttribute(\'data-id\'))" title="Ver los clientes de ' + nom + ', uno por uno">' + nom + '</span>'), nom);
  }
  assert.equal((html.match(/class="cpr-th-a"/g) || []).length, 2, '«Sin cluster» no es un grupo armado: no se abre');
  assert.ok(html.includes('>Sin cluster<div'));
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>Un clic en el nombre de un cluster muestra sus clientes</span>'));
  assert.match(PANEL, /#sec-sg-precios \.cpr-th-a\{cursor:pointer;text-decoration:underline dotted/);
  // El clic: lo mira por dentro, y lo guarda.
  const dentroDe = () => panel(['cprDentroDe', 'cprUnidad', 'cprDentroValido', 'cprDentroCl', 'cprClPorClave'], { CPR: mapa({ unidad: 'clusters', clusters: CLS }),
    stubs: { cprUnidadBotones() {}, cprChips() {}, cprCargarDatos() {} } });
  const d = dentroDe();
  d.cprDentroDe('2');
  assert.equal(d.CPR.unidad, 'dentro');
  assert.equal(d.CPR.dentro, 2);
  assert.equal(d.guardado.cpr_dentro, '2');
  assert.equal(d.guardado.cpr_unidad, 'dentro');
  assert.ok(d.llamadas.some((x) => x[0] === 'cprCargarDatos'), 'y se piden sus datos');
  const e = dentroDe();
  e.cprDentroDe('99');
  assert.deepEqual(e.llamadas.find((x) => x[0] === 'toast'), ['toast', 'Ese cluster ya no existe', 'er']);
  assert.equal(e.CPR.unidad, 'clusters', 'uno que ya no está no cambia nada');
  // La ficha de un cluster: el botón, que cierra la ficha y hace lo mismo. «Sin cluster» y un cliente, no.
  const f = panel(['cprFicha', 'cprNombre', 'cprRestoTxt', 'cprRico', 'cprDentroCl', ...HELPERS], {
    CPR: mapa({ unidad: 'clusters', info: padron(['A', 'B', 'C', 'D']), clusters: CLS }), CPRA: { fam: '', prod: '', base: 'todos' },
    stubs: { cprAnQuery: () => '?h=ficha', cprKpisHtml: () => '' },
    api: () => ({ ok: true, data: { periodo: {}, kpis: [], unidad: 'clusters', unidades: [] } }) });
  f.cprFicha('cl:2');
  assert.equal(f.el('cpr-ficha-acc').innerHTML, '<button class="btn bo bs" data-id="2" onclick="closeMB(\'cpr-ficha-modal\');cprDentroDe(this.getAttribute(\'data-id\'))"'
    + ' title="Cada uno de sus clientes contra los otros del mismo cluster">🔎 Ver sus clientes por dentro</button>');
  f.cprFicha('cl:sin');
  assert.equal(f.el('cpr-ficha-acc').innerHTML, '');
  f.cprFicha('A');
  assert.equal(f.el('cpr-ficha-acc').innerHTML, '');
  await tic();
  // Su lugar está en la ventana de la ficha, y vacío no ocupa lugar.
  const v = trozo(PANEL, '<div class="ab-modal-overlay" id="cpr-ficha-modal">', '<!-- ══');
  assert.match(v, /<div id="cpr-ficha-acc"[^>]*><\/div>/);
  assert.match(PANEL, /#cpr-ficha-modal #cpr-ficha-acc:empty\{display:none\}/);
});

test('«en el Análisis, cada herramienta pone a cada cliente contra los otros del mismo cluster; por eso no está «Contra»; «Cómo se lee» lo aclara»', () => {
  dice(DENTRO, 'En el <b>Análisis de clientes</b>, cada herramienta pone a cada cliente del cluster contra los otros del mismo cluster: los de afuera no entran en ninguna cuenta, y por eso no está «Contra». «Cómo se lee» empieza aclarándolo.');
  // La cuenta: con la base del cluster, A contra B y C (90) → 133,3; C contra A y B (110) → 72,7; D no entra.
  const c = A.comparables(A.armarContexto(CUATRO, { base: 'c:1', clusters: SUPER }));
  assert.deepEqual([...c.keys()].sort(), ['A', 'B', 'C']);
  cerca(c.get('A').indice, 1200 / 900 * 100);
  cerca(c.get('C').indice, 800 / 1100 * 100);
  // Cada herramienta terminada que usa «Contra» recibe la base del cluster y la contesta.
  const cat = CAT.catalogo();
  const conBase = cat.herramientas.filter((h) => !h.pendiente && h.usa.includes('base'));
  assert.ok(conBase.length >= 10, 'son casi todas: ' + conBase.map((h) => h.id));
  for (const h of conBase) assert.equal(CAT.correrHerramienta(h.id, CUATRO, { base: 'c:1', unidad: 'clientes', cliente: 'A' }, { clusters: SUPER }).base, 'c:1', h.id);
  // El panel: adentro de «Súper» pide clientes con la base c:1, y «Contra» ni se ve ni se toca.
  const p = panel(['cprAnQuery', 'cprAnCabeza', 'cprAnH', 'cprAnTxtU', 'cprAnBases', 'cprDentroCl', ...HELPERS], {
    CPR: mapa({ unidad: 'dentro', dentro: 1, clusters: SUPER }),
    CPRA: { cat, h: 'matriz', ops: {}, fam: '', prod: '', momento: 'semana', base: 'elegidos' } });
  const q = p.cprAnQuery('matriz');
  assert.match(q, /&base=c%3A1&/);
  assert.match(q, /&unidad=clientes/);
  assert.ok(!q.includes('&clusters='));
  p.cprAnCabeza();
  assert.equal(p.el('cpr-an-f-base').style.display, 'none', 'sin «Contra»');
  assert.equal(p.CPRA.base, 'elegidos', 'lo elegido para «Comparar: Clientes» queda como estaba');
  p.CPR.unidad = 'clientes';
  p.cprAnCabeza();
  assert.equal(p.el('cpr-an-f-base').style.display, '', 'con clientes, «Contra» vuelve');
  assert.match(p.cprAnQuery('matriz'), /&base=elegidos&/);
  // «Cómo se lee» empieza aclarándolo, cuando el servidor contestó con la base del cluster.
  const lee = (d) => {
    const x = panel(AN_FNS, { CPR: mapa({ unidad: 'dentro', dentro: 1, clusters: SUPER }),
      CPRA: { cat: { herramientas: [{ id: 'matriz', usa: ['base'], comoSeLee: ['Cada punto es un cliente.'] }] }, tabla: false }, stubs: AN_STUBS });
    x.cprAnPintar(d);
    return x.el('cpr-an-lee').innerHTML;
  };
  assert.ok(lee({ id: 'matriz', svg: '<svg></svg>', base: 'c:1', unidad: 'clientes' }).startsWith('<div class="cpr-lbl">Cómo se lee</div><ul><li><b>Adentro de un cluster:</b> cada punto, barra o fila es un cliente del cluster, y se compara sólo contra los otros clientes del mismo cluster. Los de afuera no entran en ninguna cuenta: donde abajo dice «los demás», leé «los otros del cluster».</li><li>Cada punto es un cliente.</li>'));
  // Y la ficha de un cliente lo dice con el nombre del cluster.
  assert.match(fuente('function cprFicha('), /'Cada producto, contra lo que pagaron los otros clientes de «' \+ escH\(cd\.nombre\) \+ '» por lo mismo en el mismo momento\.'/);
});

// Revisión V1167: adentro de un cluster «Contra» no está, y ocho herramientas seguían mandando a elegir
// «Contra: todos los demás clientes» (o nombraban «Contra: sólo los del cluster X», que ya no existe): un
// callejón sin salida. Para ver a todos, se sale del cluster con «Comparar: Clientes».
test('adentro de un cluster ninguna herramienta manda a «Contra», que no está: para ver a todos, «Comparar: Clientes»', () => {
  // A a G llevan DAMASCO tres semanas; H, sólo CIRUELA (nada en común con nadie); Z no tiene remitos.
  const dia = (i, d = 1) => new Date(Date.UTC(2026, 9, 5 + 7 * i + d)).toISOString().slice(0, 10);
  const F = [];
  'ABCDEFG'.split('').forEach((c, k) => {
    for (let i = 0; i < 3; i++) F.push(fila(c, 10 + k, 3600 + 100 * k + 50 * i, { fecha: dia(i), partida: String(i + 1), producto: 'CAJA 10', envase: 'CAJA 10 KG' }));
  });
  for (let i = 0; i < 3; i++) F.push(fila('H', 8, 5000, { fecha: dia(i), familia: 'CIRUELA', producto: 'CAJA 8', envase: 'CAJA 8 KG' }));
  // El Mercado Central de esas semanas, para que «Contra el mercado» llegue a decir lo suyo.
  const mcba = [];
  [400, 410, 420].forEach((mo, i) => {
    for (let d = 0; d < 5; d++) mcba.push({ fecha: dia(i, d), especie: 'DAMASCO', variedad: 'OUARDY', procedencia: 'SAN JUAN', envase: 'BA', kg: 10,
      calidad: 'EL', tamano: 'MEDIANO', grado: '', max_bulto: null, mo_bulto: null, min_bulto: null, max_kg: null, mo_kg: mo, min_kg: mo * 0.875, promedio: 0 });
  });
  const CL = [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }, { id: 2, nombre: 'Uno', claves: ['A'] },
    { id: 3, nombre: 'Vacío', claves: ['Z'] }, { id: 4, nombre: 'Raro', claves: ['A', 'H'] }];
  const cat = CAT.catalogo();
  const conBase = cat.herramientas.filter((h) => !h.pendiente && h.usa.includes('base'));
  const MAL = /«Contra|Contra:|Todos los demás clientes|compará contra todos|sólo los del cluster/i;
  const salen = new Set();
  for (const cl of CL) for (const h of conBase) for (const cliente of ['A', 'D']) {
    const r = CAT.correrHerramienta(h.id, F.map((x) => ({ ...x })), { base: 'c:' + cl.id, unidad: 'clientes', cliente },
      { clusters: CL, fuentes: { mcba, mcbaEstado: { dias: 15 }, kg: new Map() }, ancho: 900 });
    assert.equal(r.base, 'c:' + cl.id, h.id);
    for (const t of [r.vacio && r.vacio.titulo, r.vacio && r.vacio.texto, ...(r.avisos || []), ...(r.notas || [])]) {
      if (!t) continue;
      assert.ok(!MAL.test(t), h.id + ' adentro de «' + cl.nombre + '» manda a «Contra»: ' + t);
      if (t.includes('poné «Comparar: Clientes»')) salen.add(h.id);
    }
  }
  // Y lo dice en cada una que tiene por qué decirlo: los de afuera no entran, el cluster tiene uno solo
  // con remitos o ninguno, el cliente de la ficha no es del cluster, o no lleva nada en común con los otros.
  for (const id of ['calor', 'corredor', 'embudo', 'evolucion', 'ficha', 'indice', 'mcba', 'pareto']) assert.ok(salen.has(id), id + ' no dice cómo salir del cluster');
  // Lo que dice el manual, caso por caso: para medir a los de afuera, para la ficha de un cliente que no es
  // del cluster, y con uno solo con remitos.
  dice(DENTRO, '<li>Para ver a todos los clientes se sale con <b>Comparar: Clientes</b>. Cuando hace falta salir del cluster —para medir a los de afuera, para la ficha de un cliente que no es de él, o porque el cluster tiene uno solo con remitos—, la herramienta lo dice con esas palabras.</li>');
  const correr = (h, id, cliente = 'A') => CAT.correrHerramienta(h, F.map((x) => ({ ...x })), { base: 'c:' + id, unidad: 'clientes', cliente },
    { clusters: CL, fuentes: { mcba, mcbaEstado: { dias: 15 }, kg: new Map() }, ancho: 900 });
  assert.ok(correr('embudo', 1).avisos.includes('Se comparan sólo entre los del cluster «Súper»; los otros 5 clientes no entran. Para verlos a todos, poné «Comparar: Clientes».'));
  assert.equal(correr('ficha', 1, 'D').vacio.texto, 'Se está comparando sólo adentro del cluster «Súper», y este cliente no está en él. Para verlo contra los demás, poné «Comparar: Clientes».');
  assert.equal(correr('calor', 2).vacio.texto, 'El cluster «Uno» necesita al menos dos clientes con remitos en estas fechas para compararlos entre ellos. Elegí otro cluster, o poné «Comparar: Clientes».');
});

// Revisión V1167: el «Cómo se lee» de «Cara a cara» y de «Mismo lote» seguía diciendo «Con Contra: sólo los
// del cluster X…», una opción que ya no está, y contradecía al manual, que ya dice «Comparar: Adentro de un cluster».
test('«Cómo se lee» de Cara a cara y de Mismo lote ya no nombra «Contra: sólo los del cluster X»: dice «Comparar: Adentro de un cluster»', () => {
  const cat = CAT.catalogo();
  for (const h of cat.herramientas) for (const t of h.comoSeLee || []) assert.ok(!/sólo los del cluster/i.test(t), h.id + ': ' + t);
  const lee = (id) => cat.herramientas.find((h) => h.id === id).comoSeLee;
  assert.ok(lee('cara').includes('Con **Comparar: Adentro de un cluster**, van cara a cara los clientes de ese cluster; con **Contra: sólo los elegidos**, los elegidos y nadie más.'));
  assert.ok(lee('lote').includes('Con **Comparar: Adentro de un cluster**, se comparan los clientes de ese cluster entre ellos; los demás no entran en la cuenta.'));
  // Lo mismo que dice el manual de cada una (la parte generada, con su V1167).
  assert.ok(MANUAL.includes('Con «Comparar: Adentro de un cluster», van cara a cara los clientes de ese cluster y nadie de afuera.'));
  assert.ok(MANUAL.includes('Con «Comparar: Adentro de un cluster», se comparan los clientes de ese cluster entre ellos.'));
});

test('«las que comparan siempre contra todos, como Mezcla, momento y precio, quedan en gris; si se abre una, lo dice»', () => {
  dice(DENTRO, 'Las herramientas que comparan siempre contra todos, como «Mezcla, momento y precio», quedan <b>en gris</b>; si se abre una, lo dice.');
  const cat = CAT.catalogo();
  // Las que no usan «Contra»: el servidor no les pasa la base y comparan contra todos.
  const explica = cat.herramientas.find((h) => h.id === 'explica');
  assert.ok(explica && !explica.pendiente && !explica.usa.includes('base'), '«Mezcla, momento y precio» no tiene «Contra»');
  const r = CAT.correrHerramienta('explica', CUATRO, { base: 'c:1', unidad: 'clientes' }, { clusters: SUPER });
  assert.equal(r.base, 'todos', 'aunque se le pida el cluster, compara contra todos');
  // En el panel quedan en gris exactamente ésas (las que están en construcción contestan lo suyo).
  const p = panel(['cprAnPicker', 'cprAnTxtU', 'cprAnSinDentro', 'cprDentroCl'], { CPR: mapa({ unidad: 'dentro', dentro: 1, clusters: SUPER }), CPRA: { cat, h: 'matriz' } });
  p.cprAnPicker();
  const html = p.el('cpr-an-picker').innerHTML;
  const grises = [...html.matchAll(/class="cpr-an-b[^"]* nodentro" data-h="([^"]+)"/g)].map((m) => m[1]).sort();
  const esperadas = cat.herramientas.filter((h) => cat.grupos.some((g) => g.id === h.grupo) && !h.pendiente && !h.usa.includes('base')).map((h) => h.id).sort();
  assert.deepEqual(grises, esperadas);
  assert.ok(grises.includes('explica'));
  assert.match(html, /data-h="explica"[^>]*title="[^"]*\nCompara siempre contra todos los clientes: adentro de un cluster no se puede usar\. Para usarla, poné «Comparar: Clientes»\.">/);
  assert.match(PANEL, /#sec-sg-precios \.cpr-an-b\.nodentro\{opacity:\.45/);
  p.CPR.unidad = 'clientes';
  p.cprAnPicker();
  assert.ok(!p.el('cpr-an-picker').innerHTML.includes('nodentro'), 'con clientes, ninguna en gris');
  // Si se abre: lo dice con la salida, y no muestra la cartera entera con el nombre del cluster arriba.
  const x = panel(AN_FNS, { CPR: mapa({ unidad: 'dentro', dentro: 1, clusters: SUPER }), CPRA: { cat, tabla: false }, stubs: AN_STUBS });
  x.cprAnPintar(r);
  assert.equal(x.el('cpr-an-graf').innerHTML, '<div class="cpr-vacio"><b>Esta herramienta compara siempre contra todos</b>' + escH(constante('CPR_NO_DENTRO'))
    + '<br><button class="btn bo bs" onclick="cprUnidad(\'clientes\')">👤 Comparar clientes</button></div>');
  assert.ok((r.kpis || []).length, 'la herramienta trajo sus números…');
  assert.equal(x.el('cpr-an-kpis').innerHTML, '', '…y no se muestran');
  // La sección de la herramienta en el manual dice lo mismo (frase generada, V1167).
  assert.ok(MANUAL.includes("+ '<li><span class=\"ver\">V1167</span> «Mezcla, momento y precio» compara siempre contra todos: por eso, con «Comparar: Adentro de un cluster», queda en gris.</li>'"));
});

test('«si alguien borra el cluster que estás mirando por dentro, la pantalla lo avisa y pasa a Comparar: Clusters; no elige otro»', async () => {
  dice(DENTRO, 'Si alguien borra el cluster que estás mirando por dentro, la pantalla lo avisa y pasa a <b>Comparar: Clusters</b>. No elige otro en silencio.');
  const CLS = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }];
  const sefue = (p, texto) => {
    assert.equal(p.CPR.unidad, 'clusters');
    assert.equal(p.CPR.dentro, null, 'no elige otro');
    assert.equal(p.guardado.cpr_unidad, 'clusters');
    assert.equal(p.guardado.cpr_dentro, '');
    assert.deepEqual(p.llamadas.find((x) => x[0] === 'toast'), ['toast', texto, 'er']);
    assert.deepEqual(p.llamadas.filter((x) => x[0] === 'cprUnidad'), [['cprUnidad', 'clusters']], 'con la lista recién leída');
  };
  const stubs = (CPR) => ({ cprClCargar: () => { CPR.clusters = [CLS[1]]; return Promise.resolve({ ok: true }); }, cprUnidad() {}, cprUnidadBotones() {},
    cprChips() {}, cprFamilias() {}, cprPintar() {}, cprAnBases() {}, cprCargarDatos() {}, cprAnPedir() {} });
  // 1. El mapa relee la lista junto con los datos, y «Uno» ya no viene.
  let CPR = mapa({ unidad: 'dentro', dentro: 1, clusters: CLS.slice() });
  let p = panel(['cprCargarDatosDentro', 'cprDentroCl', 'cprDentroSeFue'], { CPR, stubs: stubs(CPR) });
  p.cprCargarDatosDentro();
  await tic(); await tic();
  sefue(p, 'El cluster «Uno» ya no existe (lo borró otro usuario): se pasa a «Comparar: Clusters»');
  assert.ok(!p.llamadas.some((x) => x[0] === 'cprPintar'), 'no se pinta nada con su nombre');
  // 2. Se borró en la ventana «🧩 Clusters», mientras se lo miraba por dentro.
  CPR = mapa({ unidad: 'dentro', dentro: 1, clusters: [CLS[1]], dentroNombre: 'Uno' });
  p = panel(['cprClRefrescarLuego', 'cprDentroCl', 'cprDentroSeFue'], { CPR, CPRA: {}, stubs: stubs(CPR),
    vars: { CPRC: { luego: null }, setTimeout: (f) => f(), clearTimeout() {} } });
  p.cprClRefrescarLuego();
  await tic();
  sefue(p, 'Se borró «Uno», que mirabas por dentro: se pasa a «Comparar: Clusters»');
  // 3. Y si al pintar el mapa ya no está en la lista, igual.
  CPR = mapa({ unidad: 'dentro', dentro: 1, clusters: [CLS[1]], dentroNombre: 'Uno', info: padron(['A', 'B']) });
  p = panel(MAPA_FNS, { CPR, stubs: stubs(CPR) });
  p.cprPintar();
  await tic();
  sefue(p, 'El cluster «Uno» ya no existe (lo borró otro usuario): se pasa a «Comparar: Clusters»');
});

test('una base de cluster en «Contra» (la de la V1166) pasa una vez a «Adentro de un cluster», y «Contra» no trae una opción por cluster', () => {
  // El manual lo dice en la sección de clusters (V1167).
  assert.ok(corrido(MANUAL).includes('<li><span class="ver">V1167</span> Para comparar <b>clientes dentro de un cluster</b> está <b>Comparar: Adentro de un cluster</b> (más abajo)'));
  const p = panel(['cprBaseVieja'], { CPR: mapa(), CPRA: { base: 'c:3' } });
  assert.equal(p.cprBaseVieja(p.CPRA.base), true);
  assert.equal(p.CPRA.base, 'todos');
  assert.equal(p.CPR.unidad, 'dentro');
  assert.equal(p.CPR.dentro, 3);
  assert.equal(p.guardado.cpr_unidad, 'dentro');
  assert.equal(p.guardado.cpr_dentro, '3');
  assert.equal(p.cprBaseVieja(p.CPRA.base), false, 'una vez');
  for (const b of ['todos', 'elegidos', '', null, undefined, 'c:x', 'c:']) assert.equal(p.cprBaseVieja(b), false, String(b));
  assert.match(fuente('function cprInit(){'), /cprBaseVieja\(CPRA\.base\);\s*if \(CPR\.unidad === 'dentro'\) cprDentroValido\(\);/);
  // Si vuelve del servidor comparando clientes: se pasa, y lo que llegó no se pinta.
  const x = panel(AN_FNS, { CPR: mapa({ unidad: 'clientes', clusters: SUPER }),
    CPRA: { cat: { herramientas: [{ id: 'matriz', usa: ['base'], comoSeLee: [] }] }, base: 'todos', tabla: false }, stubs: AN_STUBS });
  x.cprAnPintar({ id: 'matriz', svg: '<svg></svg>', base: 'c:1', unidad: 'clientes' });
  assert.deepEqual(x.llamadas.filter((l) => l[0] === 'cprUnidad'), [['cprUnidad', 'dentro']]);
  assert.equal(x.CPR.dentro, 1);
  assert.equal(x.el('cpr-an-graf').innerHTML, '');
  // «Contra», con clientes, es el del catálogo: ninguna opción por cluster.
  const b = panel(['cprAnBases'], { CPR: mapa({ clusters: SUPER }), CPRA: { cat: { bases: A.BASES }, base: 'todos' } });
  b.cprAnBases();
  assert.equal(b.el('cpr-an-base').innerHTML, A.BASES.map((o) => '<option value="' + o.v + '">' + o.t + '</option>').join(''));
});

// ── 2 · LA CANASTA ────────────────────────────────────────────────────────────────────

// El ejemplo del manual: PALTA. «Supers» lleva UNIDAD y HASS UNIDAD; «Córdoba», lo mismo y una caja.
const PALTA = () => [
  fila('SUPERS', 100, 1025, { familia: 'PALTA', producto: 'UNIDAD' }),
  fila('SUPERS', 100, 1200, { familia: 'PALTA', producto: 'HASS UNIDAD' }),
  fila('CORDOBA', 100, 1025, { familia: 'PALTA', producto: 'UNIDAD' }),
  fila('CORDOBA', 100, 1200, { familia: 'PALTA', producto: 'HASS UNIDAD' }),
  fila('CORDOBA', 12, 51000, { familia: 'PALTA', producto: 'HASS CAJA 10 KG' }),
];
const conClientes = (datos, seguidos) => mapa({ datos, seguidos, info: padron(seguidos) });
// La celda de un cliente en el renglón (el <td> entero), del HTML de cprFila.
const celda = (html, j) => html.split('<td').slice(2)[j];

test('«en el renglón de la familia se compara por canasta» — el ejemplo de PALTA: ▼57% contra el promedio, 0% por canasta', () => {
  dice(MAPA, '<li><span class="ver">V1167</span> <b>En el renglón de la familia se compara por canasta.</b> El precio que se ve sigue siendo su promedio, pero el color, el ▲ / ▼ y la ★ van <b>producto por producto</b>: lo que pagó cada uno, contra lo que habrían costado esos mismos bultos al precio del Promedio de cada producto.</li>');
  dice(MAPA, '<b>Un ejemplo de canasta.</b> En PALTA, «Supers» llevó 100 bultos de UNIDAD a $ 1.025 y 100 de HASS UNIDAD a $ 1.200; «Córdoba», lo mismo y además 12 de HASS CAJA 10 KG a $ 51.000. Contra el promedio de la familia, «Supers» daba ▼57%. Por canasta da 0%, sin rojo: por cada producto pagó lo mismo que «Córdoba». La caja no entra en la cuenta porque la lleva uno solo.');
  dice(MAPA, 'El <b>precio</b> del renglón de la familia mezcla todos sus productos y envases: una caja de 10 kg y una de 5 kg pesan igual en ese promedio. Por eso el color y el porcentaje de la familia no salen de ese precio, sino de la canasta. Para ver el precio de cada cosa, abrí el <b>producto</b>.');
  const p = panel(MAPA_FNS, { CPR: conClientes(PALTA(), ['SUPERS', 'CORDOBA']) });
  p.cprPintar();
  const fam = p.CPR.nodos[0];
  assert.equal(fam.label, 'PALTA');
  assert.deepEqual(p.CPR.cols, ['CORDOBA', 'SUPERS']);
  // Antes: el promedio de «Supers» contra el de la familia.
  const viejo = p.cprDesvio(fam.celdas.SUPERS, fam);
  assert.equal('▼' + Math.abs(viejo * 100).toFixed(0) + '%', '▼57%', 'lo que el manual dice que daba antes');
  assert.match(p.cprColor(viejo), /^rgba\(220,38,38,/, 'y en rojo');
  // Ahora: por canasta, producto por producto, 0 para los dos. La caja no entra: la lleva uno solo.
  const can = p.cprCanasta(fam, p.CPR.cols);
  cerca(can.SUPERS.indice, 0);
  cerca(can.CORDOBA.indice, 0);
  assert.deepEqual([can.SUPERS.comparados, can.SUPERS.productos, can.CORDOBA.comparados, can.CORDOBA.productos], [2, 2, 2, 3]);
  // La fórmula del manual, a mano: lo pagado contra esos bultos al precio del Promedio de cada producto.
  const prom = Object.fromEntries(fam.hijos.map((h) => [h.label, p.cprPrecio(h.tot)]));
  assert.deepEqual(prom, { UNIDAD: 1025, 'HASS UNIDAD': 1200, 'HASS CAJA 10 KG': 51000 });
  cerca(can.SUPERS.indice, (100 * 1025 + 100 * 1200) / (100 * prom.UNIDAD + 100 * prom['HASS UNIDAD']) - 1);
  // En la pantalla: el precio es su promedio, sin rojo y sin ▼.
  const html = p.el('cpr-mapa').innerHTML;
  const fil = html.slice(html.indexOf('<tr class="cpr-l0">'), html.indexOf('</tr>', html.indexOf('<tr class="cpr-l0">')));
  const sup = celda(fil, p.CPR.cols.indexOf('SUPERS'));
  assert.ok(sup.includes('<div class="cpr-p">' + NUM.cprPlata(p.cprPrecio(fam.celdas.SUPERS)) + '</div>'), 'el precio que se ve es su promedio: ' + sup);
  assert.ok(sup.includes('style="background:"'), 'sin color');
  assert.ok(!/[▲▼]/.test(sup), 'sin ▲ ni ▼');
  assert.ok(sup.includes('0,0% contra el promedio por los mismos productos · comparado en sus 2 productos'));
  assert.ok(celda(fil, p.CPR.cols.indexOf('CORDOBA')).includes('comparado en 2 de sus 3 productos'));
  // El producto sigue como siempre: su precio contra el Promedio de ese renglón.
  const caja = fam.hijos.find((h) => h.label === 'HASS CAJA 10 KG');
  assert.equal(p.cprDesvio(caja.celdas.CORDOBA, caja), null, 'con uno solo no hay contra quién');
  assert.equal(p.cprColor(0), '');
});

test('«en la canasta entran sólo los productos con precio que otra columna también tiene con precio; sin ninguno, sin %, sin color y sin ★»', () => {
  dice(MAPA, '<li><span class="ver">V1167</span> En la canasta entran sólo los productos que tiene con precio y que al menos otra columna también tiene con precio. Si no le queda ninguno, va sin porcentaje, sin color y sin ★. Pasando el mouse se ve el porcentaje y en cuántos de sus productos se comparó.</li>');
  // P1: A a 100 y B a 120 (Promedio 110). P2: A a 200; B lo tiene sin precio. P3: sólo C.
  const filas = [
    fila('A', 10, 100, { producto: 'P1' }), fila('B', 10, 120, { producto: 'P1' }),
    fila('A', 10, 200, { producto: 'P2' }), fila('B', 5, 0, { producto: 'P2' }),
    fila('C', 10, 300, { producto: 'P3' }),
  ];
  const p = panel(MAPA_FNS, { CPR: conClientes(filas, ['A', 'B', 'C']) });
  p.cprPintar();
  const fam = p.CPR.nodos[0];
  const can = p.cprCanasta(fam, p.CPR.cols);
  cerca(can.A.indice, 1000 / 1100 - 1);
  cerca(can.B.indice, 1200 / 1100 - 1);
  assert.equal(can.C.indice, null, 'C sólo tiene lo que nadie más lleva');
  assert.deepEqual([can.A.comparados, can.A.productos, can.B.comparados, can.B.productos, can.C.comparados], [1, 2, 1, 2, 0]);
  const html = p.el('cpr-mapa').innerHTML;
  const fil = html.slice(html.indexOf('<tr class="cpr-l0">'), html.indexOf('</tr>', html.indexOf('<tr class="cpr-l0">')));
  const td = (k) => celda(fil, p.CPR.cols.indexOf(k));
  assert.ok(td('C').includes('style="background:"') && !/[▲▼]/.test(td('C')) && !td('C').includes('cpr-max'), 'sin %, sin color y sin ★: ' + td('C'));
  assert.ok(td('C').includes('Sin %: nadie más llevó con precio ninguno de sus productos'));
  assert.ok(td('B').includes('cpr-max'), 'la ★ va al índice más alto');
  assert.ok(!td('A').includes('cpr-max'));
  assert.ok(td('B').includes('▲9%') && td('B').includes('rgba(22,163,74,'), 'verde: paga más');
  assert.ok(td('A').includes('▼9%') && td('A').includes('rgba(220,38,38,'), 'rojo: paga menos');
  assert.ok(td('A').includes('-9,1% contra el promedio por los mismos productos · comparado en 1 de sus 2 productos'));
  // Con uno solo con índice no hay ★: no hay con quién.
  const q = panel(MAPA_FNS, { CPR: conClientes(filas.filter((r) => r.clave !== 'B'), ['A', 'C']) });
  q.cprPintar();
  assert.ok(!q.el('cpr-mapa').innerHTML.includes('cpr-max'));
  // Los demás niveles, como siempre: el precio contra el Promedio de su renglón.
  const p1 = fam.hijos.find((h) => h.label === 'P1');
  cerca(p.cprDesvio(p1.celdas.A, p1), 100 / 110 - 1);
  assert.match(fuente('function cprFila('), /var can = n\.nivel === 0 \? cprCanasta\(n, CPR\.cols\) : null;/);
  // La leyenda lo dice en una línea.
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>En la familia, el % compara producto por producto: la misma canasta</span>'));
});

// Tercera revisión V1167. «Sólo los productos que tiene CON PRECIO»: lo que una columna lleva todavía sin liquidar
// no entra en su canasta, ni en la cuenta ni en «comparado en». Y debajo del renglón de la familia todo sigue como
// estaba: cada producto, semana y día compara su precio contra el Promedio de su renglón, con su color, su ▲ / ▼ y
// la ★ al que mejor paga. (Mutando el código, ninguno de los tests de arriba notaba ni lo uno ni lo otro.)
test('la canasta mira sólo lo que tiene con precio, y debajo de la familia cada renglón compara su precio como siempre', () => {
  dice(MAPA, 'En la canasta entran sólo los productos que tiene con precio y que al menos otra columna también tiene con precio.');
  // P1: A 10 a $ 100 y 5 todavía sin precio; B 10 a $ 120; C 4, todos sin precio. Su Promedio: $ 110 (lo sin precio,
  // afuera). P2: B 10 a $ 60 y C 10 a $ 50. Su Promedio: $ 55.
  const filas = [
    fila('A', 10, 100, { producto: 'P1' }), fila('A', 5, 0, { producto: 'P1' }), fila('B', 10, 120, { producto: 'P1' }),
    fila('C', 4, 0, { producto: 'P1' }), fila('B', 10, 60, { producto: 'P2' }), fila('C', 10, 50, { producto: 'P2' }),
  ];
  const pintar = (nivel) => {
    const p = panel(MAPA_FNS, { CPR: { ...conClientes(filas.map((r) => ({ ...r })), ['A', 'B', 'C']), nivel } });
    p.cprPintar();
    return p;
  };
  const p = pintar(1);
  assert.deepEqual(p.CPR.cols, ['B', 'A', 'C']);
  const fam = p.CPR.nodos[0];
  const can = p.cprCanasta(fam, p.CPR.cols);
  // A: lo que cobró (1.000) contra sus 10 bultos CON precio al Promedio de P1 (1.100): los 5 sin liquidar no suman.
  cerca(can.A.indice, 1000 / (10 * 110) - 1);
  assert.deepEqual([can.A.comparados, can.A.productos], [1, 1]);
  // B: 1.200 + 600 contra 1.100 + 550.
  cerca(can.B.indice, 1800 / (10 * 110 + 10 * 55) - 1);
  assert.deepEqual([can.B.comparados, can.B.productos], [2, 2]);
  // C: P1 la tiene sólo sin precio y no entra; se compara en P2, 1 de sus 2 productos.
  cerca(can.C.indice, 500 / (10 * 55) - 1);
  assert.deepEqual([can.C.comparados, can.C.productos], [1, 2]);
  // Los casilleros de un renglón, en el orden de las columnas (y el Promedio al final).
  const casilleros = (q, n) => {
    const html = q.el('cpr-mapa').innerHTML, i = q.CPR.nodos.indexOf(n);
    const a = html.indexOf('<td class="cpr-n" onclick="cprToggle(' + i + ')"');
    assert.ok(i >= 0 && a >= 0, 'el renglón se ve: ' + (n && n.key));
    return html.slice(a, html.indexOf('</tr>', a)).split('<td').slice(2);
  };
  const verde = ' style="background:rgba(22,163,74,', rojo = ' style="background:rgba(220,38,38,';
  // La familia: la ★ va al índice más alto (B), aunque el precio promedio más alto sea el de A ($ 100).
  const [fB, fA, fC] = casilleros(p, fam);
  assert.ok(fB.startsWith(' class="cpr-c cpr-max"' + verde), fB);
  assert.ok(fB.includes('<div class="cpr-b">▲9% · 20 b.</div>') && fB.includes('+9,1% contra el promedio por los mismos productos · comparado en sus 2 productos'), fB);
  assert.ok(fA.startsWith(' class="cpr-c"' + rojo), fA);
  assert.ok(fA.includes('<div class="cpr-p">' + NUM.cprPlata(100) + '</div>'), 'su precio promedio es el más alto: ' + fA);
  assert.ok(fA.includes('<div class="cpr-b">▼9% · 15 b. <span class="cpr-sp">+5 s/p</span></div>'), fA);
  assert.ok(fA.includes('-9,1% contra el promedio por los mismos productos · comparado en su único producto'), fA);
  assert.ok(fC.includes('-9,1% contra el promedio por los mismos productos · comparado en 1 de sus 2 productos'), fC);
  // Los productos, como siempre: el precio de cada uno contra el Promedio de su renglón; la ★, al precio más alto.
  const [p1, p2] = fam.hijos;
  assert.deepEqual([p1.label, p2.label], ['P1', 'P2']);
  assert.equal(p.cprPrecio(p1.tot), 110, 'el Promedio de P1 deja afuera lo sin precio');
  const [aB, aA, aC] = casilleros(p, p1);
  assert.ok(aB.startsWith(' class="cpr-c cpr-max"' + verde) && aB.includes('<div class="cpr-b">▲9% · 10 b.</div>'), aB);
  assert.ok(aB.includes('+9.1% contra el promedio') && !aB.includes('por los mismos productos'), 'el globito de siempre: ' + aB);
  assert.ok(aA.startsWith(' class="cpr-c"' + rojo) && aA.includes('<div class="cpr-b">▼9% · 15 b. <span class="cpr-sp">+5 s/p</span></div>'), aA);
  assert.ok(aC.startsWith(' class="cpr-c" onclick=') && aC.includes('<div class="cpr-sp">sin precio</div><div class="cpr-b">4 b.</div>'), aC);
  const [bB, bA, bC] = casilleros(p, p2);
  assert.ok(bB.startsWith(' class="cpr-c cpr-max"' + verde) && bB.includes('<div class="cpr-b">▲9% · 10 b.</div>'), bB);
  assert.equal(bA, ' class="cpr-vac">·</td>');
  assert.ok(bC.startsWith(' class="cpr-c"' + rojo) && bC.includes('<div class="cpr-b">▼9% · 10 b.</div>'), bC);
  // La semana y el día de P1, igual que su producto.
  const q = pintar(3);
  const sem = q.CPR.nodos[0].hijos[0].hijos[0];
  for (const n of [sem, sem.hijos[0]]) {
    const [xB, xA] = casilleros(q, n);
    assert.ok(xB.startsWith(' class="cpr-c cpr-max"' + verde) && xB.includes('▲9% · 10 b.'), n.key + ': ' + xB);
    assert.ok(xA.startsWith(' class="cpr-c"' + rojo) && xA.includes('▼9% · 15 b.'), n.key + ': ' + xA);
  }
});

test('la canasta es una sola para todo renglón de arriba: clientes, clusters, adentro de un cluster (con «Resto») y un grupo armado a mano', () => {
  // Con clusters: «Uno» = {A, B} lleva P1 a 100 y 120; «Dos» = {C}, P1 a 90 y una CAJA que nadie más lleva.
  // Promedio de P1: 100.
  const filas = [fila('A', 10, 100, { producto: 'P1' }), fila('B', 10, 120, { producto: 'P1' }), fila('C', 20, 90, { producto: 'P1' }),
    fila('C', 5, 5000, { producto: 'CAJA' })];
  const CLS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }];
  const p = panel(MAPA_FNS, { CPR: mapa({ unidad: 'clusters', datos: filas, info: padron(['A', 'B', 'C']), clusters: CLS }) });
  p.cprPintar();
  const fam = p.CPR.nodos[0];
  const can = p.cprCanasta(fam, p.CPR.cols);
  cerca(can['cl:1'].indice, 2200 / (20 * 100) - 1);
  cerca(can['cl:2'].indice, 1800 / (20 * 100) - 1, 'la caja la lleva uno solo: no entra');
  // Adentro de un cluster, también la columna «Resto».
  const d = panel(MAPA_FNS, { CPR: conInterior() });
  d.cprPintar();
  const cd = d.cprCanasta(d.CPR.nodos[0], d.CPR.cols);
  const prom = d.cprPrecio(d.CPR.nodos[0].hijos[0].tot);
  cerca(cd['cl:resto'].indice, (14 * 113 + 12 * 114 + 10 * 115) / (36 * prom) - 1);
  assert.ok(d.el('cpr-mapa').innerHTML.includes('contra el promedio por los mismos productos'));
  // Un renglón de arriba armado a mano —por ejemplo, un grupo de productos de familias distintas—: lo
  // único que pide es que sus hijos sean los productos.
  const prod = (nom, celdas) => {
    const tot = { cant: 0, cantP: 0, imp: 0, sinP: 0, rows: [] };
    for (const c of Object.values(celdas)) { tot.cant += c.cant; tot.cantP += c.cantP; tot.imp += c.imp; }
    return { key: 'g|' + nom, nivel: 1, label: nom, hijos: [], celdas, tot };
  };
  const c = (q, precio) => ({ cant: q, cantP: q, imp: q * precio, sinP: 0, rows: [] });
  const grupo = { key: 'g', nivel: 0, label: 'Grupo', celdas: {}, tot: {}, hijos: [prod('DAMASCO CAJA', { A: c(10, 100), B: c(10, 140) }), prod('PALTA UNIDAD', { A: c(50, 1000), B: c(10, 1000) })] };
  const g = p.cprCanasta(grupo, ['A', 'B']);
  cerca(g.A.indice, (1000 + 50000) / (10 * 120 + 50 * 1000) - 1);
  cerca(g.B.indice, (1400 + 10000) / (10 * 120 + 10 * 1000) - 1);
  assert.equal(p.cprCanastaTxt(g.A), p.cprPct(g.A.indice) + ' contra el promedio por los mismos productos · comparado en sus 2 productos');
  assert.equal(p.cprCanastaTxt({ indice: 0.032, comparados: 4, productos: 6 }), '+3,2% contra el promedio por los mismos productos · comparado en 4 de sus 6 productos');
  assert.equal(p.cprCanastaTxt({ indice: -0.5, comparados: 1, productos: 1 }), '-50,0% contra el promedio por los mismos productos · comparado en su único producto');
});
