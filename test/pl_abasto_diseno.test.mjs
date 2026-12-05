// ══ P&L ABASTO · EL DISEÑO DEL CUADRO Y LA LUPA «CONTIENE» (V1158) ═════════════════
//
// Pablo, 5/12/2026: «mejorame bastante la visualización del P&L, se ve bastante mal... busquemos
// un diseño más lindo». Y en el mismo pedido: «la lupa me debe permitir buscar algo súper
// amplio, tipo "contiene": fijate que en "generico" no encuentro nada, pero sí hay».
//
// GENERICO no es una cuenta del cuadro: es la contrapartida de asientos que tocan Honorarios.
// Se prueba la ruta REAL sobre una base en memoria, el filtro REAL de la pantalla y la franja
// de arriba REAL contra los mismos totales que el cuadro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const RUTA = leer('src/rutas/pl_abasto.js');
const PANEL = leer('src/panel.html');
const SVC = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/pl_abasto.js')).href);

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
function hasta(txt, desde, fin) {
  const i = txt.indexOf(desde);
  assert.ok(i >= 0, 'no está: ' + desde.slice(0, 60));
  const j = txt.indexOf(fin, i);
  return txt.slice(i, j + fin.length);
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
const lineaConst = (nombre) => {
  const m = new RegExp('^const ' + nombre + ' = .*;\\r?$', 'm').exec(RUTA);
  assert.ok(m, 'no está ' + nombre);
  return m[0];
};

// ── la búsqueda adentro de los asientos ─────────────────────────────────────────
function base() {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  const cta = db.prepare('INSERT INTO pl_abasto_cuentas (cuenta, nombre) VALUES (?, ?)');
  for (const [c, n] of [['4.2.05.01.000.0000', 'G - Honorarios'], ['4.2.05.02.000.0000', 'G - Fletes'],
    ['2.1.01.01.000.0001', 'GENERICO'], ['2.1.01.01.000.0002', 'HEREDIA CARLA LUCIANA'],
    ['2.1.01.01.000.0003', 'PEÑA DANIEL'], ['1.1.01.01.000.0000', 'Caja']]) cta.run(c, n);
  const mov = db.prepare(`INSERT INTO pl_abasto_movimientos (fecha, mes, asiento, cuenta, debe, haber)
    VALUES (?, ?, ?, ?, ?, ?)`);
  const asiento = (fecha, n, renglones) => renglones.forEach(([c, d, h]) => mov.run(fecha, fecha.slice(0, 7), n, c, d, h));
  asiento('2026-11-05', '390110', [['4.2.05.01.000.0000', 1500000, 0], ['2.1.01.01.000.0001', 0, 1500000]]);
  asiento('2026-11-05', '390109', [['4.2.05.01.000.0000', 928813, 0], ['2.1.01.01.000.0001', 0, 928813]]);
  asiento('2026-11-26', '392064', [['4.2.05.01.000.0000', 1500000, 0], ['2.1.01.01.000.0002', 0, 1500000]]);
  asiento('2026-10-02', '380001', [['4.2.05.02.000.0000', 200000, 0], ['2.1.01.01.000.0001', 0, 200000]]);
  asiento('2026-10-03', '380002', [['4.2.05.02.000.0000', 50000, 0], ['2.1.01.01.000.0003', 0, 50000]]);
  // El mismo número en otra fecha es otro asiento: no se mezcla, aunque caiga en el mismo mes.
  asiento('2026-11-20', '390110', [['4.2.05.01.000.0000', 999, 0], ['1.1.01.01.000.0000', 0, 999]]);
  return db;
}
const BUSCA = (db) => new Function('db', 'SVC', [
  'const { RUBROS, SIN_ASIGNAR, esRubro, esCuentaDeResultado, rubroPorDefecto } = SVC;',
  lineaConst('MES'),
  hasta(RUTA, 'const SIN_ACENTO = [', '];'),
  fuente(RUTA, 'function normSql(x) {'),
  hasta(RUTA, 'const CUENTAS_BUSCA = `', '`;'),
  lineaConst('BUSCA_SQL'),
  fuente(RUTA, 'function palabrasDeBusqueda(texto) {'),
  lineaConst('BUSCA_PALABRAS_MAX'),
  fuente(RUTA, 'function rubrosDeCuentas('),
  'return ' + handler("router.get('/busca-cuadro'") + ';',
].join('\n'))(db, SVC);
const llamar = (h, query) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  h({ query, user: { id: 5 } }, res);
  return res;
};
const cuentasDe = (r) => Object.fromEntries(r.body.data.cuentas.map((c) => [c.nombre, c.meses]));

test('«generico» encuentra Honorarios y Fletes por su contrapartida, con el importe de ESOS asientos', () => {
  const db = base();
  const r = llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: 'generico' });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.deepEqual(cuentasDe(r), {
    'G - Honorarios': { '2026-11': -2428813 },   // los dos de GENERICO, no el de HEREDIA
    'G - Fletes': { '2026-10': -200000 },        // el de GENERICO, no el de PEÑA
  });
  assert.ok(r.body.data.cuentas.every((c) => c.contra === 1));
  // GENERICO es del patrimonio y no tiene título: no entra al cuadro.
  assert.ok(!r.body.data.cuentas.some((c) => c.nombre === 'GENERICO'));
});

test('es por palabras sueltas y cada una puede estar en otro renglón del mismo asiento', () => {
  const db = base();
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: 'honorarios GENERICO' })),
    { 'G - Honorarios': { '2026-11': -2428813 } });
  // Sin acentos y con la ñ: «pena» no es «peña».
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: 'peña' })),
    { 'G - Fletes': { '2026-10': -50000 } });
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: 'heredía' })),
    { 'G - Honorarios': { '2026-11': -1500000 } });
  // Un pedazo de palabra alcanza: es «contiene».
  assert.deepEqual(Object.keys(cuentasDe(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: 'gener' }))).sort(),
    ['G - Fletes', 'G - Honorarios']);
  // Y el número de asiento también se busca.
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-11', hasta: '2026-11', q: '390109' })),
    { 'G - Honorarios': { '2026-11': -928813 } });
});

test('sólo el período pedido, y un asiento de otra fecha con el mismo número no se cuela', () => {
  const db = base();
  // El 390110 del 20/11 es otro asiento (contra Caja): buscar GENERICO no se lo lleva.
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-11', hasta: '2026-11', q: 'generico' })),
    { 'G - Honorarios': { '2026-11': -2428813 } });
  // Y el número solo trae los dos, que es lo que dicen.
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-11', hasta: '2026-11', q: '390110' })),
    { 'G - Honorarios': { '2026-11': -1500999 } });
  assert.deepEqual(cuentasDe(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-10', q: 'generico' })),
    { 'G - Fletes': { '2026-10': -200000 } });
  assert.equal(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: 'nadie dice esto' }).body.data.cuentas.length, 0);
  assert.equal(llamar(BUSCA(db), { q: 'generico' }).code, 400);
  // El % y el _ son texto, no comodines.
  assert.equal(llamar(BUSCA(db), { desde: '2026-10', hasta: '2026-11', q: '%' }).body.data.cuentas.length, 0);
});

// ── el filtro de la pantalla ────────────────────────────────────────────────────
const F = new Function('PLA', [
  fuente(PANEL, 'function sgNorm(s){'),
  fuente(PANEL, 'function plaCoincide(txt, partes){'),
  fuente(PANEL, 'function plaTextoCuenta(c, rubro){'),
  fuente(PANEL, 'function plaTextoAjuste(a, rubro){'),
  fuente(PANEL, 'function plaFiltrar(d, q, extra){'),
  fuente(PANEL, 'function plaBuscaCartel(d, q){'),
  'return { filtrar: plaFiltrar, cartel: plaBuscaCartel };',
].join('\n'));

test('la lupa suma lo encontrado adentro de los asientos a lo que coincide por nombre', () => {
  const PLA = { buscaSrv: { q: 'generico', cargando: 0 } };
  const { filtrar, cartel } = F(PLA);
  const d = { rubros: [{ k: 'costos_variables', label: 'COSTOS VARIABLES' }], meses: ['2026-11'], ajustes: [],
    cuentas: [{ cuenta: '4.2.05.01.000.0000', nombre: 'G - Honorarios', rubro: 'costos_variables', meses: { '2026-11': -19500325 } },
      { cuenta: '4.2.09.00.000.0000', nombre: 'GENERICO VARIOS', rubro: 'costos_variables', meses: { '2026-11': -10 } }] };
  const extra = [{ cuenta: '4.2.05.01.000.0000', nombre: 'G - Honorarios', rubro: 'costos_variables', meses: { '2026-11': -2428813 }, contra: 1 },
    { cuenta: '4.2.09.00.000.0000', nombre: 'GENERICO VARIOS', rubro: 'costos_variables', meses: { '2026-11': -10 }, contra: 1 }];
  const r = filtrar(d, 'generico', extra);
  assert.deepEqual(r.cuentas.map((c) => [c.nombre, c.meses['2026-11'], !!c.contra]),
    [['GENERICO VARIOS', -10, false], ['G - Honorarios', -2428813, true]],
    'la que coincide por nombre va entera y una sola vez; la otra, con lo de sus asientos');
  assert.match(cartel(r, 'generico'), /2 cuentas<\/b> <span[^>]*>\(1 por un asiento que lo dice\)/);
  // Mientras el servidor no contestó, se dice que todavía se está buscando.
  PLA.buscaSrv = { q: 'generico', cargando: 1 };
  assert.match(cartel(filtrar(d, 'zzz'), 'generico'), /Buscando también adentro de los asientos/);
  PLA.buscaSrv = { q: 'zzz', cargando: 0 };
  assert.match(cartel(filtrar(d, 'zzz'), 'zzz'), /ni en las cuentas ni adentro de los asientos/);
});

test('el cuadro pide la búsqueda al servidor y la mezcla, convertida a la moneda que se mira', () => {
  const p = fuente(PANEL, 'function plaPintar(){');
  assert.match(p, /var S = plaBuscaServidor\(q, d\);/);
  assert.match(p, /plaEnMoneda\(Object\.assign\(\{\}, PLA\.datos, \{ cuentas: extra, ajustes: \[\] \}\), PLA\.moneda\)/);
  assert.match(p, /d = plaFiltrar\(d, q, extra\);/);
  const s = fuente(PANEL, 'function plaBuscaServidor(q, d){');
  assert.match(s, /\/api\/pl-abasto\/busca-cuadro\?desde=/);
  assert.match(s, /if \(PLA\.buscaSrv !== S\) return;/, 'una respuesta vieja pisaría a la nueva');
});

// ── la franja de arriba ─────────────────────────────────────────────────────────
const K = new Function([
  /^var PLA_MES = .*;\r?$/m.exec(PANEL)[0],
  fuente(PANEL, 'function plaMesCorto(m){'),
  fuente(PANEL, 'function plaImporte(v, usd){'),
  fuente(PANEL, 'function plaKpiCifra(v, usd){'),
  fuente(PANEL, 'function plaKpiBarras(vals){'),
  fuente(PANEL, 'function plaKpis(T, meses, usd){'),
  'return { kpis: plaKpis, cifra: plaKpiCifra };',
].join('\n'))();

test('la franja dice ventas, margen bruto, EBITDA y resultado neto, con su % sobre ventas', () => {
  const meses = ['2026-07', '2026-08'];
  const T = { rubros: { ventas: { '2026-07': 1000e6, '2026-08': 3000e6, TOTAL: 4000e6 } },
    subtotales: { margen: { '2026-07': 100e6, '2026-08': 900e6, TOTAL: 1000e6 },
      ebitda: { '2026-07': -50e6, '2026-08': 650e6, TOTAL: 600e6 },
      neto: { '2026-07': -200e6, '2026-08': 400e6, TOTAL: 200e6 } } };
  const h = K.kpis(T, meses, false);
  assert.deepEqual([...h.matchAll(/class="pla-kpi-t">([^<]+)</g)].map((m) => m[1]),
    ['Ventas', 'Margen bruto', 'EBITDA', 'Resultado neto']);
  assert.deepEqual([...h.matchAll(/class="pla-kpi-p (pos|neg)">([^<]+)</g)].map((m) => m[2]), ['25%', '15%', '5%']);
  assert.match(h, /\$ 4\.000,0 M/);
  // Una barra por mes, roja si ese mes perdió.
  const neto = h.slice(h.indexOf('Resultado neto'));
  assert.equal((neto.match(/<rect /g) || []).length, 2);
  assert.match(neto, /fill="#ef4444"/);
  assert.match(neto, /<span>Jul 26<\/span><span>Ago 26<\/span>/);
  assert.equal(K.cifra(-1234567, true), '-U$S 1,2 M');
  assert.equal(K.kpis(T, [], false), '');
});

test('con la lupa puesta la franja no se dibuja: lo encontrado no es un margen', () => {
  assert.match(fuente(PANEL, 'function plaPintar(){'), /kp\.innerHTML = q \? '' : plaKpis\(T, d\.meses, PLA\.moneda === 'usd'\)/);
});

test('el manual cuenta el diseño y la lupa con su versión', () => {
  assert.match(PANEL, /<span class="ver">V1158<\/span>[^]*?adentro de los asientos/);
});
