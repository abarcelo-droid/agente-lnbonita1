// ══ COMPARADOR · EL ACUERDO COMERCIAL DE CADA CADENA (V1175) ══════════════════════════
//
// Pablo, 19/12/2026: «en el cluster supermercados necesito que me permitas poner descuentos por
// acuerdos comerciales. Cada cadena tiene un descuento distinto que se ve afectado por el precio: si el
// acuerdo comercial es 7%, el precio que debés mostrarme es el precio descontando un 7% de acuerdo
// comercial, que es lo que realmente terminamos cobrando».
//
// Lo que el manual AFIRMA, contra el código: las funciones del servidor sobre una base en memoria, los
// handlers de la ruta del mapa tal cual están, y las del panel con una pantalla de mentira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const PAR = await imp('src/servicios/sg_precios_parametros.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const PANEL = leer('src/panel.html');
const RUTA = leer('src/rutas/sg_precios.js');

function base() {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, descripcion, familia, producto, envase, cantidad, precio, total)
    VALUES (1, ?, ?, ?, ?, 'x', 'MELON', 'BLANCO 13 KG', 'CAJA', ?, ?, ?)`);
  ins.run('COTO C.I.C. S.A.', 'COTO CIC SA', 'R1', '2026-12-01', 10, 10000, 100000);
  ins.run('COTO C.I.C. S.A.', 'COTO CIC SA', 'R2', '2026-12-02', 5, 0, 0);          // sin precio
  ins.run('ROMERO S.R.L.', 'ROMERO SRL', 'R3', '2026-12-01', 10, 10000, 100000);
  return db;
}

// El handler de una ruta del mapa, tal cual está, sin Express (la técnica de test/sg_precios.test.mjs).
function handler(firma, db) {
  const i = RUTA.indexOf(firma), j = RUTA.indexOf('(req, res) => {', i);
  const re = /\r?\n\}\);/g; re.lastIndex = j;
  const m = re.exec(RUTA);
  // V1176: el mapa lee por prepararFilas (el acuerdo y la equivalencia) y GET / pasa los bultos con la equivalencia.
  const h = new Function('db', 'acuerdosDe', 'prepararFilas', 'ajusteBultosPorCliente', 'bultosConEquivalencia',
    'const FECHA = /^\\d{4}-\\d{2}-\\d{2}$/; function usuarioId(){ return 5; } return '
    + RUTA.slice(j, m.index + m[0].length - 2) + ';')(db, PAR.acuerdosDe, PAR.prepararFilas, PAR.ajusteBultosPorCliente, PAR.bultosConEquivalencia);
  return (query) => {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    h({ query, user: { id: 5 } }, res);
    return res.body;
  };
}

// ══ 1 · EL SERVIDOR ═══════════════════════════════════════════════════════════════════

test('con un acuerdo de 7%, un remito a $ 10.000 se ve a $ 9.300, y lo sin precio sigue sin precio', () => {
  const db = base();
  assert.deepEqual(PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 7 }, 5), { clave: 'COTO CIC SA', acuerdo_pct: 7 });
  const f = CONS.leerFilas(db, {});
  const coto = f.filter((r) => r.clave === 'COTO CIC SA');
  assert.deepEqual(coto.map((r) => [r.precio, r.total, r.precio_lista, r.total_lista, r.acuerdo_pct]),
    [[9300, 93000, 10000, 100000, 7], [0, 0, 0, 0, 7]]);
  const otro = f.find((r) => r.clave === 'ROMERO SRL');
  assert.deepEqual([otro.precio, otro.total, otro.acuerdo_pct], [10000, 100000, undefined], 'le descontó a quien no tiene acuerdo');
});

test('el mapa (/datos) y la lista de clientes (/) también lo ven descontado', () => {
  const db = base();
  PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 7 }, 5);
  const d = handler("router.get('/datos'", db)({ clientes: 'COTO CIC SA,ROMERO SRL' }).data;
  assert.deepEqual(d.map((r) => r.clave + ' ' + r.precio).sort(), ['COTO CIC SA 0', 'COTO CIC SA 9300', 'ROMERO SRL 10000']);
  // La ruta del mapa crea las condiciones también: puede arrancar antes que la del análisis.
  assert.match(RUTA, /crearTablasClusters\(db\);\r?\n.*\r?\ncrearTablasParametros\(db\);/);
  const info = handler("router.get('/',", db)({}).data;
  const coto = info.clientes.find((c) => c.clave === 'COTO CIC SA');
  assert.deepEqual([coto.importe, coto.acuerdo_pct], [93000, 7]);
});

test('las herramientas del análisis leen por el mismo lugar', () => {
  // Una sola lectura de renglones para todo el análisis: la que descuenta (V1176: prepararFilas, que aplica el
  // acuerdo y además la equivalencia de cada producto).
  const C = leer('src/servicios/sg_precios_consultas.js');
  assert.match(C, /return prepararFilas\(db, db\.prepare\(`SELECT cliente, clave, remito/);
  assert.match(leer('src/servicios/sg_precios_parametros.js'), /return aplicarEquivalencia\(aplicarAcuerdo\(filas, acuerdosDe\(db\)\), equivalenciasDe\(db\)\);/);
  assert.equal((C.match(/= leerFilas\(db,/g) || []).length, 1);
});

test('el acuerdo se valida, es del cliente, y sacarlo no borra las otras condiciones', () => {
  const db = base();
  assert.match(PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 61 }).error, /entre 0 y 60/);
  assert.match(PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 'x' }).error, /entre 0 y 60/);
  assert.match(PAR.guardarAcuerdo(db, { clave: 'NADIE', pct: 5 }).error, /no está en lo cargado/);
  assert.equal(PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: '7,5' }).acuerdo_pct, 7.5);
  // Con otras condiciones cargadas, cambiar el acuerdo no las toca, y sacarlo deja la fila.
  PAR.guardarCondiciones(db, { condiciones: [{ clave: 'COTO CIC SA', acuerdo_pct: 7.5, dias_cobro: 60, nota: 'paga a 60' }] });
  PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 0 });
  const f = db.prepare('SELECT * FROM sg_precios_condiciones WHERE clave = ?').get('COTO CIC SA');
  assert.deepEqual([f.acuerdo_pct, f.dias_cobro, f.nota], [0, 60, 'paga a 60']);
  // Sin ninguna otra, sacarlo borra la fila.
  PAR.guardarAcuerdo(db, { clave: 'ROMERO SRL', pct: 4 });
  PAR.guardarAcuerdo(db, { clave: 'ROMERO SRL', pct: '' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_condiciones WHERE clave = ?').get('ROMERO SRL').n, 0);
});

test('la ventana de condiciones lo muestra, y guardarla no lo borra', () => {
  const db = base();
  PAR.guardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 7 });
  const c = CONS.atenderCondiciones(db).body.data;
  assert.equal(c.campos[0].id, 'acuerdo_pct');
  assert.equal(c.campos[0].corto, 'Acuerdo (%)');
  assert.equal(c.clientes.find((k) => k.clave === 'COTO CIC SA').acuerdo_pct, 7);
  // La ventana manda TODOS los campos de la fila que cambió: el acuerdo viaja y se conserva.
  CONS.atenderGuardarCondiciones(db, { condiciones: [{ clave: 'COTO CIC SA', acuerdo_pct: 7, flete_bulto: 300 }] });
  assert.equal(PAR.acuerdosDe(db).get('COTO CIC SA'), 7);
});

test('una base que ya tenía la tabla de condiciones recibe la columna al arrancar', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE sg_precios_condiciones (clave TEXT PRIMARY KEY, comision_pct REAL NOT NULL DEFAULT 0, flete_bulto REAL NOT NULL DEFAULT 0, dias_cobro REAL NOT NULL DEFAULT 0, bonif_pct REAL NOT NULL DEFAULT 0, merma_pct REAL NOT NULL DEFAULT 0, nota TEXT, usuario_id INTEGER, actualizado_en TEXT)');
  PAR.crearTablasParametros(db);
  PAR.crearTablasParametros(db);   // dos veces no rompe
  assert.ok(db.prepare('PRAGMA table_info(sg_precios_condiciones)').all().some((c) => c.name === 'acuerdo_pct'));
  // Y sin la tabla, no hay acuerdos (no se cae).
  assert.equal(PAR.acuerdosDe(new DatabaseSync(':memory:')).size, 0);
});

test('la ventana de clusters recibe los acuerdos, y guardarlo contesta con la lista entera', () => {
  const db = base();
  const r = CONS.atenderGuardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 7 }, { id: 5 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.acuerdos, { 'COTO CIC SA': 7 });
  assert.equal(r.body.data.acuerdo_pct, 7);
  assert.ok(Array.isArray(r.body.data.clusters));
  assert.deepEqual(CONS.atenderClusters(db).body.data.acuerdos, { 'COTO CIC SA': 7 });
  assert.equal(CONS.atenderGuardarAcuerdo(db, { clave: 'COTO CIC SA', pct: 99 }, { id: 5 }).status, 400);
  // Es un PUT: pide poder operar el comparador.
  assert.match(leer('src/rutas/sg_precios_analisis.js'), /router\.put\('\/acuerdo', requireAuth, \(req, res\) => mandar\(res, \(\) => atenderGuardarAcuerdo\(db, req\.body \|\| \{\}, req\.user\)\)\);/);
});

// ══ 2 · LA PANTALLA ═══════════════════════════════════════════════════════════════════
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
function pantalla(acuerdos) {
  const pasó = { mandado: [], toasts: [], pintado: 0, refresco: 0 };
  const CPR = { acuerdos, clClientes: [{ clave: 'COTO CIC SA', nombre: 'COTO C.I.C. S.A.' }] };
  const F = new Function('CPR', 'escH', 'toast', 'cprClMandar', 'cprClPintar', 'cprAcuRefrescar', 'cprCant',
    [fuente('function cprClNombreCli(clave){'), fuente('function cprAcuChip(k, puede){'), fuente('function cprAcuGuardar(k, valor){'),
      fuente('function cprAcuNota(rows){'), 'return { cprAcuChip, cprAcuGuardar, cprAcuNota };'].join('\n'))(
    CPR, (s) => String(s), (m) => pasó.toasts.push(m),
    (url, metodo, body, okTxt) => { pasó.mandado.push({ url, metodo, body, txt: okTxt({ acuerdo_pct: body.pct }) }); return { then: (fn) => fn({}) }; },
    () => pasó.pintado++, () => pasó.refresco++, (v) => new Intl.NumberFormat('es-AR').format(v));
  return { F, pasó };
}

test('cada cliente del cluster muestra su acuerdo, o «+ acuerdo»; el que sólo mira no lo puede tocar', () => {
  const { F } = pantalla({ 'COTO CIC SA': 7 });
  assert.match(F.cprAcuChip('COTO CIC SA', true), /class="cpr-cl-acu si" data-k="COTO CIC SA" onclick="cprAcuEditar\(this\)"[^>]*>−7%<\/button>/);
  assert.match(F.cprAcuChip('OTRO', true), />\+ acuerdo<\/button>/);
  assert.match(F.cprAcuChip('COTO CIC SA', false), /^<em class="cpr-cl-acu"[^>]*>−7%<\/em>$/);
  assert.equal(F.cprAcuChip('OTRO', false), '');
  assert.match(fuente('function cprClPintar(){'), /\+ cprAcuChip\(k, puede\)/);
});

test('guardar manda sólo el acuerdo de ese cliente, y después se vuelven a pedir los precios', () => {
  const { F, pasó } = pantalla({ 'COTO CIC SA': 7 });
  F.cprAcuGuardar('COTO CIC SA', '8,5');
  assert.deepEqual(pasó.mandado.map((m) => [m.url, m.metodo, m.body]), [['/api/sg/precios/analisis/acuerdo', 'PUT', { clave: 'COTO CIC SA', pct: 8.5 }]]);
  assert.match(pasó.mandado[0].txt, /COTO C\.I\.C\. S\.A\.: acuerdo comercial de 8,5%\. Los precios ya se ven con el descuento\./);
  assert.equal(pasó.refresco, 1);
  // Lo mismo que estaba: no se manda nada.
  F.cprAcuGuardar('COTO CIC SA', '7');
  assert.equal(pasó.mandado.length, 1);
  // Fuera de rango: avisa y no manda.
  F.cprAcuGuardar('COTO CIC SA', '75');
  assert.equal(pasó.mandado.length, 1);
  assert.match(pasó.toasts.at(-1), /entre 0 y 60/);
  // Vacío lo saca.
  F.cprAcuGuardar('COTO CIC SA', '');
  assert.deepEqual(pasó.mandado.at(-1).body, { clave: 'COTO CIC SA', pct: 0 });
  assert.match(pasó.mandado.at(-1).txt, /quedó sin acuerdo comercial/);
  // Refrescar vuelve a pedir lo que se mira, comparando por lo que sea (también por clientes).
  const r = fuente('function cprAcuRefrescar(){');
  assert.match(r, /cprCargarDatos\(\);/);
  assert.ok(!/CPR\.unidad/.test(r), 'sólo refresca comparando por clusters');
});

test('la ventana de remitos dice qué acuerdos están descontados, y el precio de lista pasando el mouse', () => {
  const { F } = pantalla({});
  const rows = [{ clave: 'COTO CIC SA', cliente: 'COTO C.I.C. S.A.', acuerdo_pct: 7 }, { clave: 'COTO CIC SA', cliente: 'COTO C.I.C. S.A.', acuerdo_pct: 7 },
    { clave: 'ROMERO SRL', cliente: 'ROMERO' }];
  assert.match(F.cprAcuNota(rows), /Precios con el acuerdo comercial descontado: COTO C\.I\.C\. S\.A\. 7%\. Pasando el mouse por un precio se ve el de lista\./);
  assert.equal(F.cprAcuNota([{ clave: 'X' }]), '');
  assert.match(fuente('function cprDet(i, j){'), /title="' \+ escH\('De lista ' \+ cprPlata\(r\.precio_lista, 1\) \+ ', menos ' \+ cprCant\(r\.acuerdo_pct\) \+ '% de acuerdo comercial'\)/);
  assert.match(fuente('function cprDet(i, j){'), /\+ cprAcuNota\(rows\) \+ '<\/div>'/);
});

test('en el mapa, el encabezado de un cliente con acuerdo lo dice', () => {
  const p = PANEL.slice(PANEL.indexOf('var ncol = CPR.cols.length, acus = {};'));
  assert.match(p.slice(0, 4000), /\(acu \? ' · acuerdo −' \+ cprCant\(acu\) \+ '%' : ''\)/);
  assert.match(p.slice(0, 400), /if \(r\.acuerdo_pct\) acus\[r\.clave\] = Number\(r\.acuerdo_pct\);/);
});

test('el manual lo cuenta con su versión', () => {
  const M = PANEL.slice(PANEL.indexOf("<h3>Acuerdos comerciales <span class=\"ver\">V1175</span></h3>"));
  assert.ok(M.length > 100, 'no está la sección del acuerdo comercial');
  const S = M.slice(0, M.indexOf("'</ul>'")).replace(/'\r?\n\s*\+ '/g, '');
  for (const frase of ['con un acuerdo de 7%, un remito a $ 10.000 se ve a $ 9.300',
    'El acuerdo es <b>del cliente</b>, no del cluster', 'Se descuenta <b>en todo el comparador</b>',
    'Vacío o 0 lo saca', 'pasando el mouse por un precio se ve el <b>de lista</b>']) {
    assert.ok(S.includes(frase), 'el manual ya no dice: ' + frase);
  }
  // V1176: decía que también se cambia en la ventana de condiciones de cada cliente, y esa ventana la abre sólo una
  // herramienta que la pida (`necesita: ['condiciones']`), y hoy ninguna la pide. El manual no manda a donde no se llega.
  const hs = fs.readdirSync(path.join(RAIZ, 'src/servicios')).filter((f) => /^sg_precios_h_.*\.js$/.test(f))
    .map((f) => leer('src/servicios/' + f)).join('\n');
  const seAbre = /necesita: \[[^\]]*'condiciones'/.test(hs);
  assert.ok(seAbre || !/condiciones de cada cliente/.test(S), 'el manual manda a la ventana de condiciones, que ninguna herramienta abre');
});
