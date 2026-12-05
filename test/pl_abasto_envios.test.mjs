// ══ P&L ABASTO · «↩ A AJUSTE»: EL GASTO QUE NO ES DE ESTA SOCIEDAD (V1159) ═════════
//
// Pablo, 5/12/2026: «hay ciertos gastos que no necesariamente corresponden a esta sociedad sino
// que son compartidos con otras sociedades... debo tener un botoncito al lado del movimiento para
// enviarlo a Ajuste, siempre con el signo contrario, y respetando dónde está imputado ese gasto
// dentro del rubro... deberá generarme un nuevo ajuste con lo que voy mandando».
//
// Se prueban las rutas REALES sobre una base en memoria, el armado REAL de los ajustes del
// cuadro, y el botón REAL de la ventana de asientos.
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

const HON = '4.2.05.01.000.0000', FLE = '4.2.04.05.000.0000', GEN = '2.1.01.01.000.0001';
function base() {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  db.exec("CREATE TABLE usuarios (id INTEGER PRIMARY KEY, nombre TEXT); INSERT INTO usuarios VALUES (5, 'Pablo');");
  db.transaction = (fn) => (...a) => {
    db.exec('BEGIN');
    try { const r = fn(...a); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  for (const [c, n] of [[HON, 'G - Honorarios'], [FLE, 'G - Fletes'], [GEN, 'GENERICO']]) {
    db.prepare('INSERT INTO pl_abasto_cuentas (cuenta, nombre) VALUES (?, ?)').run(c, n);
  }
  db.prepare("INSERT INTO pl_abasto_rubros (cuenta, rubro) VALUES (?, 'costos_variables'), (?, 'costos_ventas')").run(HON, FLE);
  const mov = db.prepare('INSERT INTO pl_abasto_movimientos (fecha, mes, asiento, cuenta, debe, haber) VALUES (?,?,?,?,?,?)');
  for (const [f, a, c, d, h] of [
    ['2026-11-05', '390110', HON, 1500000, 0], ['2026-11-05', '390110', GEN, 0, 1500000],
    ['2026-11-05', '390463', HON, 0, 3100000], ['2026-11-05', '390463', GEN, 3100000, 0],
    ['2026-10-12', '380001', HON, 928813.5, 0], ['2026-10-12', '380001', GEN, 0, 928813.5],
    ['2026-10-03', '380002', FLE, 200000, 0], ['2026-10-03', '380002', GEN, 0, 200000],
    ['2026-10-04', '', FLE, 10, 0]]) mov.run(f, f.slice(0, 7), a, c, d, h);
  return db;
}
function rutas(db) {
  return new Function('db', 'SVC', [
    'const { RUBROS, SIN_ASIGNAR, esRubro, esCuentaDeResultado, rubroPorDefecto, validarAjuste } = SVC;',
    lineaConst('FECHA'),
    lineaConst('ENVIOS_AJUSTE_NOMBRE'),
    fuente(RUTA, 'function ajusteDeMovimientos('),
    fuente(RUTA, 'function contrapartidas('),
    fuente(RUTA, 'function r2('),
    fuente(RUTA, 'function usuarioId('),
    fuente(RUTA, 'function rubrosDeCuentas('),
    fuente(RUTA, 'function ajusteVivo('),
    fuente(RUTA, 'function escribirMesesDeAjuste('),
    fuente(RUTA, 'function filasDeReglas('),
    fuente(RUTA, 'function ajustesDelPeriodo('),
    'return {',
    '  lista: ' + handler("router.get('/ajustes/envios'") + ',',
    '  mandar: ' + handler("router.post('/ajustes/envios'") + ',',
    '  sacar: ' + handler("router.delete('/ajustes/envios/:id'") + ',',
    '  corregir: ' + handler("router.put('/ajustes/:id'") + ',',
    '  eliminar: ' + handler("router.delete('/ajustes/:id'") + ',',
    '  ajustes: ajustesDelPeriodo,',
    '};',
  ].join('\n'))(db, SVC);
}
const llamar = (h, req) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  h(Object.assign({ body: {}, query: {}, params: {}, user: { id: 5 } }, req), res);
  return res;
};
const R1 = { asiento: '390110', fecha: '2026-11-05', cuenta: HON, debe: 1500000, haber: 0 };
const delCuadro = (R, db) => R.ajustes(db, '2026-07', '2026-12').filter((a) => a.movs);

test('se manda un gasto y entra con el signo contrario, en su mes y en el rubro de su cuenta', () => {
  const db = base(), R = rutas(db);
  const r = llamar(R.mandar, { body: R1 });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.data.importe, 1500000, 'en el cuadro el gasto vale -1.500.000: el ajuste tiene que ser +1.500.000');
  assert.equal(r.body.data.mes, '2026-11');
  assert.deepEqual(r.body.data.ajuste, { id: r.body.data.ajuste.id, nombre: 'COMPARTIDO CON OTRAS SOCIEDADES', rubro: 'costos_variables' });
  const a = delCuadro(R, db);
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].meses, { '2026-11': 1500000 });
  assert.equal(a[0].pendiente, 0);
});

test('lo que se va mandando se suma en el MISMO ajuste del rubro; otro rubro tiene el suyo', () => {
  const db = base(), R = rutas(db);
  llamar(R.mandar, { body: R1 });
  // Un recupero (haber) también se da vuelta: +3.100.000 en el cuadro → -3.100.000 en el ajuste.
  llamar(R.mandar, { body: { asiento: '390463', fecha: '2026-11-05', cuenta: HON, debe: 0, haber: 3100000 } });
  llamar(R.mandar, { body: { asiento: '380001', fecha: '2026-10-12', cuenta: HON, debe: 928813.5, haber: 0 } });
  llamar(R.mandar, { body: { asiento: '380002', fecha: '2026-10-03', cuenta: FLE, debe: 200000, haber: 0 } });
  const a = delCuadro(R, db).sort((x, y) => x.rubro.localeCompare(y.rubro));
  assert.deepEqual(a.map((x) => [x.rubro, x.meses]), [
    ['costos_variables', { '2026-10': 928813.5, '2026-11': -1600000 }],
    ['costos_ventas', { '2026-10': 200000 }],
  ]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pl_abasto_ajustes WHERE fuente = 'movimientos'").get().n, 2);
  // No aparecen dos veces: los automáticos no salen por la consulta de los manuales.
  assert.equal(R.ajustes(db, '2026-07', '2026-12').length, 2);
});

test('el mismo renglón no se manda dos veces, y lo que no está en el libro o no tiene rubro no entra', () => {
  const db = base(), R = rutas(db);
  llamar(R.mandar, { body: R1 });
  const otra = llamar(R.mandar, { body: R1 });
  assert.equal(otra.code, 409);
  assert.deepEqual(delCuadro(R, db)[0].meses, { '2026-11': 1500000 }, 'se restó dos veces');
  assert.equal(llamar(R.mandar, { body: Object.assign({}, R1, { debe: 1500001 }) }).code, 404,
    'el importe tiene que ser el del libro, no el que manda la pantalla');
  const gen = llamar(R.mandar, { body: { asiento: '390110', fecha: '2026-11-05', cuenta: GEN, debe: 0, haber: 1500000 } });
  assert.equal(gen.code, 400);
  assert.match(gen.body.error, /Configurar rubros/);
  assert.equal(llamar(R.mandar, { body: { asiento: '', fecha: '2026-10-04', cuenta: FLE, debe: 10, haber: 0 } }).code, 400);
});

test('sacarlo del ajuste devuelve el gasto; un ajuste vacío no se dibuja', () => {
  const db = base(), R = rutas(db);
  const id = llamar(R.mandar, { body: R1 }).body.data.id;
  const l = llamar(R.lista, {}).body.data;
  assert.equal(l.length, 1);
  assert.equal(l[0].nombre, 'G - Honorarios');
  assert.equal(l[0].usuario_nombre, 'Pablo');
  assert.equal(l[0].en_libro, 1);
  assert.equal(llamar(R.sacar, { params: { id: String(id) } }).code, 200);
  assert.equal(delCuadro(R, db).length, 0);
  assert.equal(llamar(R.sacar, { params: { id: String(id) } }).code, 404);
  // Y se puede volver a mandar.
  assert.equal(llamar(R.mandar, { body: R1 }).code, 200);
});

test('se avisa si el otro sistema cambió un renglón ya mandado', () => {
  const db = base(), R = rutas(db);
  llamar(R.mandar, { body: R1 });
  db.prepare("DELETE FROM pl_abasto_movimientos WHERE asiento = '390110'").run();
  assert.equal(llamar(R.lista, {}).body.data[0].en_libro, 0);
  assert.deepEqual(delCuadro(R, db)[0].meses, { '2026-11': 1500000 }, 'lo mandado no se pierde solo');
});

test('se le cambia el nombre sin escribirle importes, y eliminado deja volver a mandar todo', () => {
  const db = base(), R = rutas(db);
  const aj = llamar(R.mandar, { body: R1 }).body.data.ajuste;
  const c = llamar(R.corregir, { params: { id: String(aj.id) },
    body: { nombre: 'Gastos de Puente Cordón', rubro: 'costos_variables', meses: { '2026-11': -5 } } });
  assert.equal(c.code, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM pl_abasto_ajuste_meses').get().n, 0);
  assert.equal(delCuadro(R, db)[0].nombre, 'Gastos de Puente Cordón');
  assert.deepEqual(delCuadro(R, db)[0].meses, { '2026-11': 1500000 });
  llamar(R.eliminar, { params: { id: String(aj.id) } });
  assert.equal(delCuadro(R, db).length, 0);
  const otra = llamar(R.mandar, { body: R1 });
  assert.equal(otra.code, 200, 'un renglón de un ajuste eliminado quedó trabado');
  assert.notEqual(otra.body.data.ajuste.id, aj.id);
});

// ── la ventana de asientos ──────────────────────────────────────────────────────
const BOTON = (PLA, anular = true) => new Function('PLA', 'escH', 'lnbPuedeAnular', [
  fuente(PANEL, 'function plaEnvioClave(f){'),
  fuente(PANEL, 'function plaEnvioDe(f){'),
  fuente(PANEL, 'function plaEnvioBoton(f, env){'),
  'return { boton: plaEnvioBoton, de: plaEnvioDe, clave: plaEnvioClave };',
].join('\n'))(PLA, (x) => String(x), () => anular);

test('el botón aparece donde va a funcionar, y lo ya mandado se marca', () => {
  const PLA = { op: true, datos: { cuentas: [{ cuenta: HON, rubro: 'costos_variables' }, { cuenta: GEN, rubro: 'sin_asignar' }] } };
  const B = BOTON(PLA);
  const f = { asiento: '390110', fecha: '2026-11-05', cuenta: HON, debe: 1500000, haber: 0 };
  assert.match(B.boton(f, null), /onclick="event\.stopPropagation\(\);plaEnviar\(this\)" data-a="390110" data-f="2026-11-05" data-c="4\.2\.05\.01\.000\.0000" data-d="1500000" data-h="0"/);
  assert.equal(B.boton(Object.assign({}, f, { cuenta: GEN }), null), '', 'una cuenta sin título no tiene a qué rubro ir');
  assert.equal(B.boton(Object.assign({}, f, { asiento: '' }), null), '');
  assert.equal(BOTON(Object.assign({}, PLA, { op: false })).boton(f, null), '', 'sin Operar no se ofrece');
  // La clave de la pantalla es la misma que la de lo que devuelve el servidor.
  PLA.envios = { [B.clave({ asiento: '390110', fecha: '2026-11-05', cuenta: HON, debe: 1500000, haber: 0 })]: { id: 7, ajuste: 'X' } };
  const env = B.de(f);
  assert.equal(env.id, 7);
  assert.match(B.boton(f, env), /plaEnvioQuitar\(7\)[^>]*>✓ En ajuste/);
  assert.match(BOTON(PLA, false).boton(f, env), /disabled[^>]*>✓ En ajuste/, 'sin Anular no se puede sacar');
});

test('la ventana tiene la columna, y el renglón del cuadro abre la lista del ajuste', () => {
  const p = fuente(PANEL, 'function plaDetallePintar(){');
  assert.match(p, /'<td>' \+ plaEnvioBoton\(f, env\) \+ '<\/td><\/tr>'/);
  assert.match(fuente(PANEL, 'function plaDetPedir(){'), /plaEnviosCargar\(\)\.then/);
  assert.match(PANEL, /x\.a\.movs \? 'plaEnviosAbrir\(' \+ Number\(x\.a\.id\) \+ '\)'/);
  assert.match(fuente(PANEL, 'function plaEnvioQuitar(id){'), /'DELETE'/);
});

test('el manual lo cuenta con su versión', () => {
  assert.match(PANEL, /<h3>Gastos que no son de esta sociedad: «↩ A ajuste»<\/h3>'[^]*?V1159[^]*?signo contrario/);
});
