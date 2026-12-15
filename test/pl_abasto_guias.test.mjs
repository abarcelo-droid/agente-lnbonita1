// ══ P&L ABASTO · LA MERCADERÍA SIN PRECIO FIJADO (V1157) ═════════════════════════
//
// Pablo, 5/12/2026: «te voy a subir un Excel con toda la mercadería que aún no tiene precio
// FIJADO por algún tipo de comprobante, ordenado por proveedor y por fecha. Preparás un detalle
// de cuánto tenemos pendiente por proveedor y por mes, y mandás a cada mes del P&L el ajuste
// correspondiente en negativo... siempre pisa según la última info que te mando».
//
// Se prueba el lector REAL del panel sobre hojas con la forma del archivo real
// (guiassincomprob.xls: encabezado con Desde/Hasta, proveedor suelto, número de guía como
// texto, subtotal como número suelto, TOTAL al pie), el validador REAL y las rutas REALES
// sobre una base en memoria.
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

// ── el lector del panel ─────────────────────────────────────────────────────────
const LECTOR = new Function(['function plaFecha(v){', 'function plaNumero(v){', 'function plaImporte(v, usd){',
  'function plaLeerGuias(hojas){', 'function plaGuiaPendiente(g){', 'function plaGuiasPivot(guias, criterio){',
  'function plaGuiasRevision(p, mes, revisados){']
  .map((f) => fuente(PANEL, f)).join('\n') + '\nreturn { plaLeerGuias, plaGuiaPendiente, plaGuiasPivot, plaGuiasRevision };')();

// Como lo entrega SheetJS con cellDates: la fecha es la medianoche de Buenos Aires (03:00 UTC).
const dia = (s) => new Date(s + 'T03:00:00.000Z');
const ARCHIVO = () => [[
  ['SAN GERONIMO SA', 'GUIAS PENDIENTES DE COMPROBANTES ', 'Desde', '1/7/2026', 'Hasta', '31/8/2026', null],
  ['Cantidad', 'Cant Resto', null, null, null, null, null],
  ['ANTONIO SILLERO', null, null, null, null, null, null],
  ['10459', null, null, null, null, null, null],
  [1264742703, dia('2026-07-04'), 'CEBOLLA VERDEO ... 30 PAQUETES IFCO', 8, 8, 11250, 90000],
  [1264742705, dia('2026-07-04'), 'CEBOLLA VERDEO ... CAJA', 23, 23, 6521.739, 149999.997],
  ['10744', null, null, null, null, null, null],
  [1264743301, dia('2026-08-12'), 'CEBOLLA VERDEO ... CAJA', 11, 11, 12363.64, 136000.04],
  [376000.037, null, null, null, null, null, null],
  ['CECHETTO SRL', null, null, null, null, null, null],
  ['10634', null, null, null, null, null, null],
  [1264702909, dia('2026-07-17'), 'POMELO ... IFCO', 40, 40, 0, 0],
  [0, null, null, null, null, null, null],
  ['PEÑA DANIEL', null, null, null, null, null, null],
  ['10819', null, null, null, null, null, null],
  [1264043401, dia('2026-08-22'), 'ESPARRAGO ... CAJA', 12, 12, 37500, 450000],
  [450000, null, null, null, null, null, null],
  ['TOTAL:', 826000.037, null, null, null, null, null],
]];

test('el lector entiende el listado: proveedor, guía, fecha, y el período del encabezado', () => {
  const L = LECTOR.plaLeerGuias(ARCHIVO());
  assert.equal(L.error, undefined);
  assert.equal(L.empresa, 'SAN GERONIMO SA');
  assert.equal(L.desde, '2026-07-01');
  assert.equal(L.hasta, '2026-08-31');
  assert.equal(L.guias.length, 5);
  assert.deepEqual(L.guias[0], { proveedor: 'ANTONIO SILLERO', guia: '10459', linea: '1264742703', fecha: '2026-07-04',
    producto: 'CEBOLLA VERDEO ... 30 PAQUETES IFCO', cantidad: 8, resto: 8, precio: 11250, importe: 90000 });
  assert.equal(L.guias[2].guia, '10744', 'la guía nueva no reemplazó a la anterior');
  assert.equal(L.guias[4].proveedor, 'PEÑA DANIEL');
  assert.equal(L.total, 826000.04);
  assert.deepEqual(L.avisos, []);
});

test('por proveedor y por mes, y las guías sin precio se cuentan aparte', () => {
  const P = LECTOR.plaGuiasPivot(LECTOR.plaLeerGuias(ARCHIVO()).guias);
  assert.deepEqual(P.meses, ['2026-08', '2026-07'], 'los meses van del más nuevo al más viejo, como el cuadro');
  assert.deepEqual(P.totMes, { '2026-07': 240000, '2026-08': 586000.04 });
  assert.equal(P.total, 826000.04);
  // V1173: los de más guías pendientes arriba; a igual cantidad, el de más importe.
  assert.deepEqual(P.provs.map((p) => p.proveedor), ['ANTONIO SILLERO', 'PEÑA DANIEL', 'CECHETTO SRL']);
  assert.equal(P.provs[2].sinPrecio, 1, 'el pomelo sin precio pasa como «nada pendiente»');
  assert.equal(P.sinPrecio, 1);
});

test('si lo leído no da el TOTAL del archivo, no se guarda nada', () => {
  const h = ARCHIVO();
  h[0].splice(7, 1);   // se pierde una guía de 136.000
  const L = LECTOR.plaLeerGuias(h);
  assert.match(L.error || '', /no da el TOTAL/);
});

test('si no da el subtotal de un proveedor, se avisa', () => {
  const h = ARCHIVO();
  h[0][8] = [999999, null, null, null, null, null, null];
  const L = LECTOR.plaLeerGuias(h);
  assert.equal(L.error, undefined);
  assert.match(L.avisos.join(';'), /ANTONIO SILLERO/);
});

test('un archivo que no es el listado se rechaza', () => {
  assert.ok(LECTOR.plaLeerGuias([[['Fecha', 'Asiento', 'Cuenta'], ['x', 'y', 'z']]]).error);
});

// ── el validador ────────────────────────────────────────────────────────────────
const G = (o) => Object.assign({ proveedor: 'PEÑA DANIEL', guia: '1', linea: '9', fecha: '2026-08-22', producto: 'X',
  cantidad: 10, resto: 10, precio: 100, importe: 1000 }, o);

test('lo pendiente es lo que RESTA, en proporción del importe', () => {
  assert.equal(SVC.pendienteDeGuia(10, 10, 1000), 1000);
  assert.equal(SVC.pendienteDeGuia(10, 4, 1000), 400);
  assert.equal(SVC.pendienteDeGuia(10, 0, 1000), 0);
  assert.equal(SVC.pendienteDeGuia(23, 23, 149999.997), 150000);
  // La pantalla calcula lo mismo, para el resumen antes de guardar.
  for (const [c, r, i] of [[10, 10, 1000], [10, 4, 1000], [10, 0, 1000], [3, 1, 100]]) {
    assert.equal(LECTOR.plaGuiaPendiente({ cantidad: c, resto: r, importe: i }), SVC.pendienteDeGuia(c, r, i));
  }
});

test('el validador pide el período, y una guía fuera de él no entra', () => {
  assert.match(SVC.validarGuias({ guias: [] }).error, /período/);
  assert.match(SVC.validarGuias({ desde: '2026-08-31', hasta: '2026-07-01', guias: [] }).error, /al revés/);
  const v = SVC.validarGuias({ desde: '2026-08-01', hasta: '2026-08-31', guias: [G({ fecha: '2026-07-31' })] });
  assert.match(v.error, /fuera del período/);
  assert.match(SVC.validarGuias({ desde: '2026-08-01', hasta: '2026-08-31', guias: [G({ proveedor: ' ' })] }).error, /proveedor/);
  assert.match(SVC.validarGuias({ desde: '2026-08-01', hasta: '2026-08-31', guias: [G({ importe: 'abc' })] }).error, /importe/);
});

test('un listado SIN guías es válido: es un período que ya tiene todo con precio', () => {
  const v = SVC.validarGuias({ desde: '2026-08-01', hasta: '2026-08-31', guias: [] });
  assert.equal(v.error, undefined);
  assert.equal(v.guias.length, 0);
});

// ── las rutas, sobre una base en memoria ────────────────────────────────────────
function base() {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  db.exec("CREATE TABLE usuarios (id INTEGER PRIMARY KEY, nombre TEXT); INSERT INTO usuarios VALUES (5, 'Pablo');");
  db.transaction = (fn) => (...a) => {
    db.exec('BEGIN');
    try { const r = fn(...a); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return db;
}
function rutas(db) {
  return new Function('db', 'SVC', [
    'const { validarAjuste, validarGuias } = SVC;',
    lineaConst('FECHA'),
    lineaConst('GUIAS_AJUSTE_NOMBRE'),
    fuente(RUTA, 'function r2('),
    fuente(RUTA, 'function usuarioId('),
    fuente(RUTA, 'function ajusteVivo('),
    fuente(RUTA, 'function escribirMesesDeAjuste('),
    fuente(RUTA, 'function filasDeReglas('),
    fuente(RUTA, 'function ajustesDelPeriodo('),
    fuente(RUTA, 'function ajusteDeGuias('),
    fuente(RUTA, 'function migrarFuenteAjustes('),
    'return {',
    '  ver: ' + handler("router.get('/guias'") + ',',
    '  subir: ' + handler("router.post('/guias'") + ',',
    '  revisar: ' + handler("router.post('/guias/revisado'") + ',',
    '  ajusteNuevo: ' + handler("router.post('/ajustes'") + ',',
    '  ajusteCorregir: ' + handler("router.put('/ajustes/:id'") + ',',
    '  ajustes: ajustesDelPeriodo,',
    '  migrar: migrarFuenteAjustes,',
    '};',
  ].join('\n'))(db, SVC);
}
const llamar = (h, req) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  h(Object.assign({ body: {}, query: {}, params: {}, user: { id: 5 } }, req), res);
  return res;
};
const LISTADO = () => ({ archivo: 'guiassincomprob.xls', empresa: 'SAN GERONIMO SA', desde: '2026-07-01', hasta: '2026-08-31',
  guias: [G({ proveedor: 'ANTONIO SILLERO', fecha: '2026-07-04', importe: 90000, cantidad: 8, resto: 8 }),
    G({ proveedor: 'ANTONIO SILLERO', fecha: '2026-08-12', importe: 136000.04 }),
    G({ proveedor: 'PEÑA DANIEL', fecha: '2026-08-22', importe: 450000, cantidad: 12, resto: 6 })] });
const guiasDelCuadro = (R, db) => R.ajustes(db, '2026-07', '2026-12').filter((a) => a.guias)[0];

test('la primera vez hay que decir a qué ajuste va; con «nuevo» se crea en UTILIDAD', () => {
  const db = base(), R = rutas(db);
  const sin = llamar(R.subir, { body: LISTADO() });
  assert.equal(sin.code, 400);
  assert.match(sin.body.error, /a qué ajuste/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pl_abasto_guias').get().n, 0, 'sin ajuste se guardaron guías igual');
  const r = llamar(R.subir, { body: Object.assign(LISTADO(), { ajuste: 'nuevo' }) });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.ajuste.nombre, 'COSTO DE MERCADERIA SIN LIQ NI FACTURA');
  assert.equal(r.body.data.ajuste.rubro, 'utilidad');
  assert.equal(r.body.data.guias, 3);
  assert.equal(r.body.data.pendiente, 451000.04);
});

test('el ajuste toma cada mes de las guías, EN NEGATIVO, y no se lo puede cargar a mano', () => {
  const db = base(), R = rutas(db);
  // El ajuste que Pablo ya tenía anotado como pendiente en UTILIDAD.
  const nuevo = llamar(R.ajusteNuevo, { body: { nombre: 'COSTO DE MERCADERIA SIN LIQ NI FACTURA', rubro: 'utilidad',
    meses: {}, pendiente: true } });
  const id = nuevo.body.data.id;
  assert.equal(llamar(R.subir, { body: Object.assign(LISTADO(), { ajuste: id }) }).code, 200);
  const a = guiasDelCuadro(R, db);
  assert.equal(a.id, id, 'no se vinculó el ajuste elegido');
  assert.equal(a.pendiente, 0);
  assert.deepEqual(a.meses, { '2026-07': -90000, '2026-08': -361000.04 });
  // No aparece dos veces: el de las guías no sale por la consulta de los manuales.
  assert.equal(R.ajustes(db, '2026-07', '2026-12').filter((x) => x.id === id).length, 1);
  // Corregirlo renombra, pero los importes escritos a mano no se guardan.
  const c = llamar(R.ajusteCorregir, { params: { id: String(id) },
    body: { nombre: 'Mercadería sin precio', rubro: 'utilidad', meses: { '2026-07': -1 } } });
  assert.equal(c.code, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pl_abasto_ajuste_meses WHERE ajuste_id = ?').get(id).n, 0);
  assert.equal(guiasDelCuadro(R, db).nombre, 'Mercadería sin precio');
  assert.deepEqual(guiasDelCuadro(R, db).meses['2026-07'], -90000);
});

test('cada listado pisa SU período entero: agosto vacío deja agosto en cero y julio como estaba', () => {
  const db = base(), R = rutas(db);
  llamar(R.subir, { body: Object.assign(LISTADO(), { ajuste: 'nuevo' }) });
  // Pide cuántas se van a pisar antes de guardar.
  const prev = llamar(R.ver, { query: { desde: '2026-08-01', hasta: '2026-08-31' } });
  assert.equal(prev.body.data.existentes, 2);
  // En agosto ya llegó todo: el listado de agosto viene sin guías.
  const r = llamar(R.subir, { body: { desde: '2026-08-01', hasta: '2026-08-31', guias: [] } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.reemplazadas, 2);
  assert.deepEqual(guiasDelCuadro(R, db).meses, { '2026-07': -90000 });
  // Y uno nuevo de julio reemplaza a julio, sin sumar al anterior.
  llamar(R.subir, { body: { desde: '2026-07-01', hasta: '2026-07-31',
    guias: [G({ proveedor: 'MIDARCHI ANDRES', fecha: '2026-07-02', importe: 620000 })] } });
  assert.deepEqual(guiasDelCuadro(R, db).meses, { '2026-07': -620000 });
  const ver = llamar(R.ver, {}).body.data;
  assert.deepEqual(ver.guias.map((g) => g.proveedor), ['MIDARCHI ANDRES']);
  assert.equal(ver.cargas.length, 3);
  assert.equal(ver.cargas[0].usuario_nombre, 'Pablo');
});

test('el listado sale ordenado por proveedor y por fecha', () => {
  const db = base(), R = rutas(db);
  const L = LISTADO();
  L.guias.reverse();
  llamar(R.subir, { body: Object.assign(L, { ajuste: 'nuevo' }) });
  const g = llamar(R.ver, {}).body.data.guias;
  assert.deepEqual(g.map((x) => x.proveedor + ' ' + x.fecha),
    ['ANTONIO SILLERO 2026-07-04', 'ANTONIO SILLERO 2026-08-12', 'PEÑA DANIEL 2026-08-22']);
  assert.equal(g[2].pendiente, 225000, 'lo que resta: 6 de 12');
});

test('una base que ya tenía ajustes recibe la columna fuente al arrancar', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE pl_abasto_ajustes (id INTEGER PRIMARY KEY, rubro TEXT, nombre TEXT, eliminado_en TEXT)');
  rutas(db).migrar(db);
  assert.ok(db.prepare('PRAGMA table_info(pl_abasto_ajustes)').all().some((c) => c.name === 'fuente'));
  rutas(db).migrar(db);   // dos veces no rompe
});

// ── la pantalla ─────────────────────────────────────────────────────────────────
test('en el cuadro, el renglón del ajuste de las guías abre el detalle, no la carga a mano', () => {
  assert.match(PANEL, /abrir = x\.a\.guias \? 'plaGuiasAbrir\(\)'\r?\n\s+: \(x\.a\.movs \? 'plaEnviosAbrir\(' \+ Number\(x\.a\.id\) \+ '\)' : 'plaAjusteAbrir\(' \+ Number\(x\.a\.id\) \+ '\)'\);/);
  assert.match(PANEL, /onclick="plaGuiasAbrir\(\)"[^>]*>🧾 Guías sin comprobante<\/button>/);
});

test('guardar manda el período del encabezado y el ajuste elegido', () => {
  const f = fuente(PANEL, 'function plaGuiasGuardar(){');
  assert.match(f, /api\('\/api\/pl-abasto\/guias', 'POST', \{ archivo: lec\.archivo, empresa: lec\.empresa, desde: lec\.desde, hasta: lec\.hasta,/);
  assert.match(f, /ajuste: sel \? sel\.value : undefined/);
});

test('el manual lo cuenta con su versión', () => {
  assert.match(PANEL, /<h3>Mercadería sin precio fijado<\/h3>'[^]*?V1157[^]*?pisa el período de su encabezado/);
});

// ── «REVISADO» (V1163) ──────────────────────────────────────────────────────────
// Pablo, 9/12/2026: «permitime poner un tilde o un Revisado si ya lo revisé con el proveedor y está
// ok que figure sin precio. Debo poder poner uno por proveedor por mes».
const CON_SIN_PRECIO = () => ({ desde: '2026-07-01', hasta: '2026-08-31', ajuste: 'nuevo',
  guias: [G({ proveedor: 'ANTONIO SILLERO', fecha: '2026-07-04', importe: 90000 }),
    G({ proveedor: 'CECHETTO SRL', fecha: '2026-07-17', precio: 0, importe: 0, cantidad: 40, resto: 40 }),
    G({ proveedor: 'CECHETTO SRL', fecha: '2026-08-02', precio: 0, importe: 0, cantidad: 5, resto: 5 }),
    // Sin precio pero sin resto: ya tiene comprobante, no es un aviso.
    G({ proveedor: 'PEÑA DANIEL', fecha: '2026-07-20', precio: 0, importe: 0, cantidad: 5, resto: 0 })] });

test('Revisado va por proveedor y mes, lo cuenta el servidor y se puede sacar', () => {
  const db = base(), R = rutas(db);
  assert.equal(llamar(R.subir, { body: CON_SIN_PRECIO() }).code, 200);
  const no = llamar(R.revisar, { body: { proveedor: 'ANTONIO SILLERO', mes: '2026-07', revisado: true } });
  assert.equal(no.code, 400, 'un mes con todo con precio no tiene nada que revisar');
  assert.equal(llamar(R.revisar, { body: { proveedor: 'PEÑA DANIEL', mes: '2026-07', revisado: true } }).code, 400,
    'sin precio pero sin resto no es un aviso');
  assert.equal(llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-13', revisado: true } }).code, 400);
  assert.equal(llamar(R.revisar, { body: { proveedor: ' ', mes: '2026-07', revisado: true } }).code, 400);
  const ok = llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-07', revisado: true, renglones: 99 } });
  assert.equal(ok.code, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.data.renglones, 1, 'los renglones los cuenta el servidor, no la pantalla');
  // Dos veces no duplica.
  assert.equal(llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-07', revisado: true } }).code, 200);
  let rv = llamar(R.ver, {}).body.data.revisados;
  assert.deepEqual(rv.map((x) => [x.proveedor, x.mes, x.renglones, x.usuario_nombre]), [['CECHETTO SRL', '2026-07', 1, 'Pablo']]);
  // Agosto es otra marca.
  llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-08', revisado: true } });
  assert.equal(llamar(R.ver, {}).body.data.revisados.length, 2);
  assert.equal(llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-08', revisado: false } }).code, 200);
  rv = llamar(R.ver, {}).body.data.revisados;
  assert.deepEqual(rv.map((x) => x.mes), ['2026-07']);
  // No toca ningún importe del ajuste.
  assert.deepEqual(guiasDelCuadro(R, db).meses, { '2026-07': -90000 });
});

test('la marca sobrevive al Excel nuevo, pero si trae MÁS sin precio vuelve a «Revisar»', () => {
  const db = base(), R = rutas(db);
  llamar(R.subir, { body: CON_SIN_PRECIO() });
  llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-07', revisado: true } });
  const estado = () => {
    const d = llamar(R.ver, {}).body.data;
    const P = LECTOR.plaGuiasPivot(d.guias), p = P.provs.find((x) => x.proveedor === 'CECHETTO SRL');
    return LECTOR.plaGuiasRevision(p, '2026-07', d.revisados);
  };
  assert.equal(estado().ok, true);
  // El mismo listado otra vez: borra y reescribe las guías, la marca sigue.
  llamar(R.subir, { body: CON_SIN_PRECIO() });
  assert.equal(estado().ok, true);
  // Uno nuevo de julio con otro renglón sin precio: ése nadie lo miró.
  const L = CON_SIN_PRECIO();
  L.guias.push(G({ proveedor: 'CECHETTO SRL', fecha: '2026-07-28', precio: 0, importe: 0 }));
  llamar(R.subir, { body: L });
  const e = estado();
  assert.equal(e.n, 2);
  assert.equal(e.ok, false);
  assert.equal(e.rev.renglones, 1);
  // Revisarlo de nuevo cuenta los que hay ahora, y vuelve a valer.
  llamar(R.revisar, { body: { proveedor: 'CECHETTO SRL', mes: '2026-07', revisado: true } });
  assert.equal(estado().ok, true);
  assert.equal(estado().rev.renglones, 2);
  // Un mes sin renglones sin precio no lleva marca.
  const P = LECTOR.plaGuiasPivot(llamar(R.ver, {}).body.data.guias);
  assert.equal(LECTOR.plaGuiasRevision(P.provs.find((x) => x.proveedor === 'ANTONIO SILLERO'), '2026-07', []), null);
  assert.deepEqual(P.provs.find((x) => x.proveedor === 'CECHETTO SRL').sinPrecioMes, { '2026-07': 2, '2026-08': 1 });
});

test('la celda dice Revisar o Revisado, el clic no abre el proveedor, y quien sólo ve no la toca', () => {
  const M = new Function(['function plaGuiasRevision(p, mes, revisados){', 'function plaGuiasMarca(i, p, mes, revisados, puede){']
    .map((f) => fuente(PANEL, f)).join('\n')
    + '\nfunction escH(s){ return String(s); } function plaFechaTxt(s){ return s; } function plaMesCorto(m){ return m; }'
    + '\nreturn plaGuiasMarca;')();
  const p = { proveedor: 'CECHETTO SRL', sinPrecioMes: { '2026-07': 2 } };
  assert.equal(M(0, p, '2026-08', [], true), '');
  const pend = M(3, p, '2026-07', [], true);
  assert.match(pend, /<button[^>]*onclick="event\.stopPropagation\(\);plaGuiaRevisar\(3,'2026-07',true,this\)">☐ Revisar ⚠️2/);
  const ok = M(3, p, '2026-07', [{ proveedor: 'CECHETTO SRL', mes: '2026-07', renglones: 2, usuario_nombre: 'Pablo' }], true);
  assert.match(ok, /plaGuiaRevisar\(3,'2026-07',false,this\)">✓ Revisado/);
  assert.match(ok, /por Pablo/);
  const lee = M(3, p, '2026-07', [], false);
  assert.doesNotMatch(lee, /<button|onclick/);
  assert.match(fuente(PANEL, 'function plaGuiaRevisar(i, mes, si, btn){'), /api\('\/api\/pl-abasto\/guias\/revisado', 'POST', \{ proveedor: p\.proveedor, mes: mes, revisado: si \}/);
  assert.match(PANEL, /V1163<\/span> <b>☐ Revisar → ✓ Revisado<\/b>/);
});

// ══ EL ORDEN DE LOS PROVEEDORES (V1173) ═══════════════════════════════════════════
// Pablo, 15/12/2026: «este listado ordenémoslo así: los que tengan más pendientes arriba, los que tengan
// menos pendientes abajo».
const GU = (proveedor, n, importe, precio = 1) => Array.from({ length: n }, (_, i) => ({ proveedor,
  fecha: '2026-07-0' + (i + 1), mes: '2026-07', cantidad: 1, resto: 1, precio, importe }));
const SURTIDO = () => [...GU('ALFA', 1, 900000), ...GU('BETA', 5, 10), ...GU('GAMA', 3, 0, 0),
  ...GU('DELTA', 3, 50), ...GU('EPSILON', 1, 100)];

test('por defecto, arriba los de más guías pendientes y abajo los de menos', () => {
  const P = LECTOR.plaGuiasPivot(SURTIDO());
  assert.deepEqual(P.provs.map((p) => p.proveedor + ' ' + p.guias.length),
    ['BETA 5', 'DELTA 3', 'GAMA 3', 'ALFA 1', 'EPSILON 1']);
  // Las sin precio también cuentan: GAMA no tiene un peso y tiene tres guías por fijar.
  assert.deepEqual(LECTOR.plaGuiasPivot(SURTIDO(), 'cantidad').provs.map((p) => p.proveedor),
    P.provs.map((p) => p.proveedor));
});

test('a igual cantidad desempata el importe, y a igual importe el nombre', () => {
  const P = LECTOR.plaGuiasPivot([...GU('ZETA', 2, 5), ...GU('ETA', 2, 5), ...GU('IOTA', 2, 7)]);
  assert.deepEqual(P.provs.map((p) => p.proveedor), ['IOTA', 'ETA', 'ZETA']);
});

test('«Más importe pendiente» pone arriba la plata, y «Por nombre» es el orden de antes', () => {
  assert.deepEqual(LECTOR.plaGuiasPivot(SURTIDO(), 'importe').provs.map((p) => p.proveedor),
    ['ALFA', 'DELTA', 'EPSILON', 'BETA', 'GAMA']);
  assert.deepEqual(LECTOR.plaGuiasPivot(SURTIDO(), 'nombre').provs.map((p) => p.proveedor),
    ['ALFA', 'BETA', 'DELTA', 'EPSILON', 'GAMA']);
});

test('la pantalla, el botón de revisar, el abrir y el Excel usan el MISMO orden', () => {
  // Las filas se abren y se marcan por su posición: si una llamada ordenara distinto, el clic caería en otro
  // proveedor.
  const llamadas = PANEL.match(/plaGuiasPivot\((?!guias, criterio\))[^\n]*/g);
  assert.equal(llamadas.length, 4);
  llamadas.forEach((x) => assert.match(x, /^plaGuiasPivot\([^\n]*\.guias, PLA_GUIAS\.orden\)/));
  assert.match(PANEL, /var PLA_GUIAS = \{ datos: null, lectura: null, abiertos: \{\}, orden: 'cantidad' \};/);
  assert.match(PANEL, /<select id="pla-guias-orden" onchange="PLA_GUIAS\.orden = this\.value; plaGuiasPintar\(\)">/);
});

test('el manual lo cuenta con su versión', () => {
  assert.match(PANEL, /<span class="ver">V1173<\/span> <b>Los proveedores van ordenados por cuántas guías pendientes tienen<\/b>/);
});
