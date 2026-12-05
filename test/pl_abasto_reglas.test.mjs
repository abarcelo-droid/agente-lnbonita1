// ══ P&L ABASTO · LAS REGLAS DE «↩ A AJUSTE», Y QUÉ DESCUENTA CADA AJUSTE (V1161) ════
//
// Pablo, 5/12/2026: «cuando generamos un ajuste desde el rubro debe especificarme ahí qué rubro es
// el que estoy ajustando... y cuando hacemos doble clic debe mostrarme el total del asiento, así sé
// qué rubro y proveedor es el que se ajusta. Además está bueno poder generar una especie de regla:
// todo lo que esté registrado de igual manera enviarlo a ajuste, porque en general se repite».
//
// Se prueban las rutas REALES sobre una base en memoria, el armado REAL del cuadro y las funciones
// REALES del panel.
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

const HON = '4.2.05.01.000.0000', FLE = '4.2.04.05.000.0000', IVA = '1.1.04.01.000.0001';
const PA = '2.1.01.01.000.0101', PB = '2.1.01.01.000.0102';
function base() {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  db.exec("CREATE TABLE usuarios (id INTEGER PRIMARY KEY, nombre TEXT); INSERT INTO usuarios VALUES (5, 'Pablo');");
  db.transaction = (fn) => (...a) => {
    db.exec('BEGIN');
    try { const r = fn(...a); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  for (const [c, n] of [[HON, 'G - Honorarios'], [FLE, 'G - Fletes'], [IVA, 'IVA CREDITO FISCAL'],
    [PA, 'GRBAVAC ELIANA'], [PB, 'GESSAGHI LUCAS']]) {
    db.prepare('INSERT INTO pl_abasto_cuentas (cuenta, nombre) VALUES (?, ?)').run(c, n);
  }
  db.prepare("INSERT INTO pl_abasto_rubros (cuenta, rubro) VALUES (?, 'costos_variables'), (?, 'costos_ventas')").run(HON, FLE);
  for (const r of [
    ['2026-07-31', '376180', HON, 1776886, 0], ['2026-07-31', '376180', IVA, 373146, 0], ['2026-07-31', '376180', PA, 0, 2150032],
    ['2026-08-31', '380100', HON, 1800000, 0], ['2026-08-31', '380100', PA, 0, 1800000],
    ['2026-09-30', '384000', HON, 900000, 0], ['2026-09-30', '384000', PB, 0, 900000],
    ['2026-10-31', '388000', HON, 0, 100000], ['2026-10-31', '388000', PA, 100000, 0],
    ['2026-10-31', '', HON, 50, 0],
    // Un renglón suelto del proveedor, también sin asiento y el mismo día: no lo hace «del mismo asiento».
    ['2026-10-31', '', PA, 0, 50],
    // El mismo número de asiento en otra fecha (otro ejercicio) CON el proveedor: el 384000 del 30/9 sigue siendo de otro.
    ['2026-09-15', '384000', FLE, 5, 0], ['2026-09-15', '384000', PA, 0, 5],
    ['2026-08-15', '381000', FLE, 300000, 0], ['2026-08-15', '381000', PA, 0, 300000],
  ]) mov(db, ...r);
  return db;
}
function mov(db, f, a, c, d, h) {
  db.prepare('INSERT INTO pl_abasto_movimientos (fecha, mes, asiento, cuenta, debe, haber) VALUES (?,?,?,?,?,?)')
    .run(f, f.slice(0, 7), a, c, d, h);
}
function rutas(db) {
  return new Function('db', 'SVC', [
    'const { RUBROS, SIN_ASIGNAR, esRubro, esCuentaDeResultado, rubroPorDefecto, validarAjuste } = SVC;',
    lineaConst('FECHA'),
    lineaConst('ENVIOS_AJUSTE_NOMBRE'),
    fuente(RUTA, 'function r2('),
    fuente(RUTA, 'function usuarioId('),
    fuente(RUTA, 'function rubrosDeCuentas('),
    fuente(RUTA, 'function contrapartidas('),
    fuente(RUTA, 'function ajusteDeMovimientos('),
    fuente(RUTA, 'function filasDeReglas('),
    fuente(RUTA, 'function reglasConTotales('),
    fuente(RUTA, 'function ajustesDelPeriodo('),
    'return {',
    '  lista: ' + handler("router.get('/ajustes/envios'") + ',',
    '  mandar: ' + handler("router.post('/ajustes/envios'") + ',',
    '  reglas: ' + handler("router.get('/ajustes/reglas'") + ',',
    '  previa: ' + handler("router.get('/ajustes/reglas/previa'") + ',',
    '  crear: ' + handler("router.post('/ajustes/reglas'") + ',',
    '  quitar: ' + handler("router.delete('/ajustes/reglas/:id'") + ',',
    '  ajustes: ajustesDelPeriodo,',
    '};',
  ].join('\n'))(db, SVC);
}
const llamar = (h, req) => {
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  h(Object.assign({ body: {}, query: {}, params: {}, user: { id: 5 } }, req), res);
  return res;
};
const delCuadro = (R, db) => R.ajustes(db, '2026-07', '2026-12').filter((a) => a.movs);

test('una regla agarra la cuenta en los asientos que llevan a ese proveedor, en todos los meses', () => {
  const db = base(), R = rutas(db);
  const p = llamar(R.previa, { query: { cuenta: HON, contra: PA } }).body.data;
  // 376180 (jul), 380100 (ago) y el recupero 388000 (oct). NO: el de otro proveedor (384000), el
  // renglón sin asiento, ni los fletes de ese mismo proveedor.
  assert.deepEqual(p, { renglones: 3, meses: 3, importe: 1776886 + 1800000 - 100000 });
  const r = llamar(R.crear, { body: { cuenta: HON, contra: PA } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.data.renglones, r.body.data.meses, r.body.data.importe], [p.renglones, p.meses, p.importe]);
  assert.equal(r.body.data.ajuste.rubro, 'costos_variables');
  const a = delCuadro(R, db);
  assert.equal(a.length, 1);
  // El signo contrario: el gasto (debe) suma en el ajuste; el recupero (haber) resta.
  assert.deepEqual(a[0].meses, { '2026-07': 1776886, '2026-08': 1800000, '2026-10': -100000 });
  // Y dice qué descuenta.
  assert.deepEqual(a[0].cuentas, ['G - Honorarios']);
});

test('sin contra es la cuenta entera: también el renglón sin asiento y el de otro proveedor', () => {
  const db = base(), R = rutas(db);
  llamar(R.crear, { body: { cuenta: HON, contra: null } });
  assert.deepEqual(delCuadro(R, db)[0].meses,
    { '2026-07': 1776886, '2026-08': 1800000, '2026-09': 900000, '2026-10': -100000 + 50 });
});

test('lo que entra en la próxima carga del libro entra solo', () => {
  const db = base(), R = rutas(db);
  llamar(R.crear, { body: { cuenta: HON, contra: PA } });
  mov(db, '2026-12-31', '399000', HON, 2000000, 0);
  mov(db, '2026-12-31', '399000', PA, 0, 2000000);
  assert.equal(delCuadro(R, db)[0].meses['2026-12'], 2000000);
});

test('no se resta dos veces: lo mandado a mano y lo que cae en dos reglas cuenta una sola vez', () => {
  const db = base(), R = rutas(db);
  assert.equal(llamar(R.mandar, { body: { asiento: '376180', fecha: '2026-07-31', cuenta: HON, debe: 1776886, haber: 0 } }).code, 200);
  const r = llamar(R.crear, { body: { cuenta: HON, contra: PA } });
  assert.equal(r.body.data.renglones, 2, 'el de julio ya estaba mandado a mano');
  llamar(R.crear, { body: { cuenta: HON } });   // la cuenta entera, encima de la otra
  assert.deepEqual(delCuadro(R, db)[0].meses,
    { '2026-07': 1776886, '2026-08': 1800000, '2026-09': 900000, '2026-10': -100000 + 50 });
  const regs = llamar(R.reglas, {}).body.data;
  assert.deepEqual(regs.map((g) => [g.contra_nombre, g.renglones]), [['GRBAVAC ELIANA', 2], [null, 2]],
    'la cuenta entera sólo se queda con lo que la regla más vieja no agarró');
});

test('una regla igual no se repite, y no se crea sobre lo que no puede descontar', () => {
  const db = base(), R = rutas(db);
  llamar(R.crear, { body: { cuenta: HON, contra: PA } });
  assert.equal(llamar(R.crear, { body: { cuenta: HON, contra: PA } }).code, 409);
  assert.equal(llamar(R.crear, { body: { cuenta: HON, contra: HON } }).code, 400);
  assert.equal(llamar(R.crear, { body: { cuenta: PA, contra: HON } }).code, 400, 'el proveedor no tiene título en el cuadro');
  assert.equal(llamar(R.crear, { body: { cuenta: '9.9.99' } }).code, 404);
  assert.equal(llamar(R.crear, { body: { cuenta: HON, contra: '9.9.99' } }).code, 404);
  assert.equal(llamar(R.crear, { body: {} }).code, 400);
});

test('quitar la regla devuelve lo que agarraba; queda dada de baja, con quién la quitó', () => {
  const db = base(), R = rutas(db);
  const id = llamar(R.crear, { body: { cuenta: HON, contra: PA } }).body.data.id;
  assert.equal(llamar(R.quitar, { params: { id } }).code, 200);
  assert.deepEqual(delCuadro(R, db), []);
  assert.equal(llamar(R.quitar, { params: { id } }).code, 404);
  const g = db.prepare('SELECT eliminado_por, eliminado_en FROM pl_abasto_ajuste_reglas WHERE id = ?').get(id);
  assert.equal(g.eliminado_por, 5);
  assert.ok(g.eliminado_en);
  // Y se puede volver a crear.
  assert.equal(llamar(R.crear, { body: { cuenta: HON, contra: PA } }).code, 200);
});

test('la lista del ajuste trae el proveedor, y lo que entra por regla marcado', () => {
  const db = base(), R = rutas(db);
  llamar(R.mandar, { body: { asiento: '384000', fecha: '2026-09-30', cuenta: HON, debe: 900000, haber: 0 } });
  const rid = llamar(R.crear, { body: { cuenta: HON, contra: PA } }).body.data.id;
  const L = llamar(R.lista, {}).body.data;
  const mano = L.filter((e) => !e.regla_id), regla = L.filter((e) => e.regla_id);
  assert.equal(mano.length, 1);
  assert.equal(mano[0].contrapartida, 'GESSAGHI LUCAS');
  assert.equal(regla.length, 3);
  assert.ok(regla.every((e) => e.regla_id === rid && e.id === null && e.en_libro === 1 && e.nombre === 'G - Honorarios'));
  assert.equal(regla.find((e) => e.asiento === '376180').contrapartida, 'IVA CREDITO FISCAL · GRBAVAC ELIANA');
});

// ── el panel ───────────────────────────────────────────────────────────────────
const FRONT = new Function('PLA', 'lnbPuedeAnular', [
  'function escH(s){ return String(s == null ? "" : s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }',
  fuente(PANEL, 'function plaEnvioClave(f){'), fuente(PANEL, 'function plaEnvioBoton(f, env){'),
  fuente(PANEL, 'function plaEnvioContraOpts(a, b){'), fuente(PANEL, 'function plaAjusteCuentasTxt(cs){'),
  'return { boton: plaEnvioBoton, contra: plaEnvioContraOpts, cuentas: plaAjusteCuentasTxt };',
].join('\n'))({ op: 1, datos: { cuentas: [{ cuenta: HON, rubro: 'costos_variables' }] } }, () => true);

test('lo que entra por regla se marca y no se ofrece sacar de a uno', () => {
  const f = { asiento: '376180', fecha: '2026-07-31', cuenta: HON, debe: 1776886, haber: 0 };
  const b = FRONT.boton(f, { regla_id: 4, ajuste: 'COMPARTIDO CON OTRAS SOCIEDADES' });
  assert.match(b, /✓ Por regla/);
  assert.match(b, /disabled/);
  assert.doesNotMatch(b, /plaEnvioQuitar/);
  assert.match(FRONT.boton(f, { id: 3, ajuste: 'X' }), /plaEnvioQuitar\(3\)/);
});

test('para la regla se propone primero el proveedor: el de más importe del lado contrario', () => {
  const a = { renglones: [{ cuenta: HON, nombre: 'G - Honorarios', debe: 1776886, haber: 0 },
    { cuenta: IVA, nombre: 'IVA CREDITO FISCAL', debe: 373146, haber: 0 },
    { cuenta: PA, nombre: 'GRBAVAC ELIANA', debe: 0, haber: 2150032 }] };
  const o = FRONT.contra(a, { cuenta: HON, debe: 1776886, haber: 0 });
  const vals = [...o.matchAll(/value="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(vals, [PA, IVA, ''], 'el proveedor primero, la cuenta entera al final');
  assert.match(o, /cualquier asiento: toda la cuenta/);
});

test('el renglón del cuadro dice qué cuentas descuenta', () => {
  assert.equal(FRONT.cuentas(['G - Honorarios']), 'G - Honorarios');
  assert.equal(FRONT.cuentas(['A', 'B', 'C', 'D']), 'A, B y 2 más');
  assert.equal(FRONT.cuentas([]), '');
  assert.match(PANEL, /'↩ Ajuste de ' \+ cTxt \+ ' · '/);
  // La ventana del ajuste: proveedor, el asiento entero con un clic, y las reglas.
  const p = fuente(PANEL, 'function plaEnviosPintar(){');
  assert.match(p, /Proveedor \(el resto del asiento\)/);
  assert.match(p, /plaEnvAsiento\(this,/);
  // V1162: los asientos vienen abiertos; sólo se salta el que el usuario cerró.
  assert.match(p, /querySelectorAll\('tr\.pla-env-fila'\)[^]*?!\(V\.cerrados \|\| \{\}\)\[k\]\) plaEnvAsiento\(tr,/);
  assert.doesNotMatch(p, /V\.abiertos/);
  assert.match(fuente(PANEL, 'function plaEnvAsiento(tr, asiento, fecha){'), /V\.cerrados\[k\] = 1/);
  assert.match(p, /plaReglaQuitar\(/);
  assert.match(fuente(PANEL, 'function plaEnvioMandar(){'), /\/api\/pl-abasto\/ajustes\/reglas', 'POST'/);
  assert.match(fuente(PANEL, 'function plaReglaQuitar(id){'), /'DELETE'/);
  // La ventana de mandar se abre en blanco: «sólo este renglón» elegido.
  assert.match(fuente(PANEL, 'function plaEnviar(btn){'), /eid\('pla-envio-solo'\)\.checked = true/);
});

test('el manual cuenta las reglas con su versión', () => {
  const m = fuente(PANEL, 'SG_MANUAL.plabasto = {');
  assert.match(m, /V1161[^]*?regla/i);
});
