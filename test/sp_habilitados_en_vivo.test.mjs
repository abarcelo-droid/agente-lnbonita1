// ══ QUIÉN RESUELVE UN PASO ES EL DE HOY, NO EL DEL DÍA QUE SE PIDIÓ (V1154) ══
//
// Pablo, 2/12/2026: «si hoy la firma la tiene Pablo, y ponemos a Andrés como
// firmante, que automáticamente todo lo que está pendiente de firma también le
// aparezca a Andrés, porque si no en el medio perdemos circuito».
//
// La lista de habilitados viajaba congelada en cada solicitud (def_snapshot_json),
// así que reasignar un paso sólo valía para lo que se pidiera después. SP-2026-0558
// quedó en «Fechas de pago» esperando a quien tenía el paso cuando se pidió,
// mientras «Circuito y avisos» ya decía otra persona.
//
// CÓMO CORRE SIN node_modules: se copian sp_motor.js y sp_grafo.js a un temporal y
// se reemplaza SÓLO db_sp.js por una base node:sqlite. El motor que corre es el de
// verdad: la misma consulta de los habilitados vigentes, la misma resolución y las
// mismas acciones que ve la bandeja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const SP = leer('src/rutas/sp.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-vivos-'));
for (const f of ['sp_motor.js', 'sp_grafo.js']) {
  fs.copyFileSync(path.join(RAIZ, 'src/servicios', f), path.join(tmp, f));
}
fs.writeFileSync(path.join(tmp, 'db_sp.js'), `
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
db.exec(\`
  CREATE TABLE usuarios (id INTEGER PRIMARY KEY, nombre TEXT, email TEXT, rol TEXT, activo INTEGER DEFAULT 1);
  CREATE TABLE sp_flujos (id INTEGER PRIMARY KEY, clave TEXT, activo INTEGER DEFAULT 1);
  CREATE TABLE sp_flujo_versiones (id INTEGER PRIMARY KEY, flujo_id INTEGER, estado TEXT);
  CREATE TABLE sp_pasos (id INTEGER PRIMARY KEY, version_id INTEGER, clave TEXT, hito TEXT);
  CREATE TABLE sp_paso_autorizados (id INTEGER PRIMARY KEY AUTOINCREMENT, paso_id INTEGER,
    tipo TEXT, usuario_id INTEGER, rol TEXT, area_id INTEGER, watcher INTEGER DEFAULT 0);
  CREATE TABLE sp_eventos (id INTEGER PRIMARY KEY, solicitud_id INTEGER, actor_id INTEGER, hito TEXT);
  INSERT INTO usuarios (id, nombre, email, rol) VALUES
    (1,'Pablo','p@lnb.com','usuario'), (2,'Andres','a@lnb.com','usuario'),
    (3,'Sergio','s@lnb.com','usuario'), (9,'Comprador','c@lnb.com','usuario');
  INSERT INTO sp_flujos (id, clave) VALUES (1, 'pago_proveedor');
  INSERT INTO sp_flujo_versiones (id, flujo_id, estado) VALUES (1, 1, 'activa');
  INSERT INTO sp_pasos (id, version_id, clave, hito) VALUES
    (10,1,'solicitud','solicitud'), (11,1,'autorizacion','autorizacion'),
    (12,1,'fechas','fechas'), (13,1,'firma','firma');
\`);
export default db;
`);
const M = await import(pathToFileURL(path.join(tmp, 'sp_motor.js')).href);
const db = (await import(pathToFileURL(path.join(tmp, 'db_sp.js')).href)).default;

// El snapshot que la solicitud se guardó el día que se pidió: la firma era de Pablo.
const SNAP = {
  pasos: [
    { clave: 'solicitud', nombre: 'Solicitud', tipo: 'inicio', hito: 'solicitud' },
    { clave: 'autorizacion', nombre: 'OK', tipo: 'normal', hito: 'autorizacion' },
    { clave: 'fechas', nombre: 'Fechas de pago', tipo: 'normal', hito: 'fechas' },
    { clave: 'firma', nombre: 'Firma', tipo: 'normal', hito: 'firma' },
    { clave: 'fin', nombre: 'Pagada', tipo: 'final_ok', hito: null },
  ],
  transiciones: [
    { desde: 'firma', hasta: 'fin', accion: 'firmar', etiqueta: 'Firmar', clase: 'avanza' },
  ],
  autorizados: {
    solicitud: [{ tipo: 'solicitante', watcher: 0 }],
    autorizacion: [{ tipo: 'usuario', usuario_id: 1, watcher: 0 }],
    fechas: [{ tipo: 'usuario', usuario_id: 2, watcher: 0 }],
    firma: [{ tipo: 'usuario', usuario_id: 1, watcher: 0 }],
  },
  incompatibilidades: [{ hito_a: 'autorizacion', hito_b: 'firma' }],
  plantillas: [],
};
const SOL = { id: 558, solicitante_id: 9, paso_actual_clave: 'firma', estado_global: 'en_curso' };

// Lo que hace defDe() en el router, con las funciones reales del motor.
const defDe = () => M.conHabilitadosVigentes(JSON.parse(JSON.stringify(SNAP)), M.habilitadosVigentes());
const asignar = (clave, uids) => {
  const paso = db.prepare('SELECT id FROM sp_pasos WHERE clave=?').get(clave);
  db.prepare('DELETE FROM sp_paso_autorizados WHERE paso_id=?').run(paso.id);
  for (const u of uids) {
    db.prepare("INSERT INTO sp_paso_autorizados (paso_id, tipo, usuario_id, watcher) VALUES (?,'usuario',?,0)").run(paso.id, u);
  }
  M.olvidarHabilitadosVigentes();
};
const resuelven = (clave) => M.resolverAutorizados(defDe(), clave, SOL).resolutores.map(u => u.nombre).sort();
const puede = (uid) => M.accionesDisponibles(defDe(), SOL, { id: uid, rol: 'usuario' }).length > 0;

test('se cambia el firmante y la orden que ya esperaba firma le aparece al nuevo', () => {
  asignar('firma', [2]);   // hoy: Andrés firma, Pablo ya no
  assert.deepEqual(resuelven('firma'), ['Andres'],
    'la orden en vuelo sigue esperando al firmante del día que se pidió');
  assert.equal(puede(2), true, 'Andrés no tiene los botones de la orden que le toca firmar');
  assert.equal(puede(1), false, 'Pablo sigue pudiendo firmar sin estar habilitado ni ser admin');
});

test('se agrega uno más y la ven los dos', () => {
  asignar('firma', [1, 2]);
  assert.deepEqual(resuelven('firma'), ['Andres', 'Pablo']);
  assert.equal(puede(1), true);
  assert.equal(puede(2), true);
});

test('el caso de SP-2026-0558: «Fechas de pago» pasa a quien dice el circuito hoy', () => {
  asignar('fechas', [1]);
  assert.deepEqual(resuelven('fechas'), ['Pablo'], 'quedó esperando a Andrés, que ya no tiene el paso');
});

test('la separación de funciones se sigue mirando en ESTA solicitud', () => {
  // El firmante nuevo autorizó este mismo pago: no lo puede firmar él.
  asignar('firma', [3]);
  db.prepare("INSERT INTO sp_eventos (solicitud_id, actor_id, hito) VALUES (558, 3, 'autorizacion')").run();
  assert.deepEqual(resuelven('firma'), ['Sergio']);
  assert.equal(puede(3), false, 'el que autorizó puede firmar su propia autorización');
  db.prepare('DELETE FROM sp_eventos').run();
});

test('el camino NO cambia: transiciones, pasos y segregación siguen congelados', () => {
  const d = defDe();
  assert.deepEqual(d.pasos, SNAP.pasos);
  assert.deepEqual(d.transiciones, SNAP.transiciones);
  assert.deepEqual(d.incompatibilidades, SNAP.incompatibilidades);
});

// ── La regla de empalme, sin base ─────────────────────────────────────────

test('un paso que ya no existe con esa clave se empalma por hito, si hay uno solo', () => {
  const def = { pasos: [{ clave: 'firma_vieja', hito: 'firma' }], autorizados: { firma_vieja: ['congelado'] } };
  const uno = M.conHabilitadosVigentes(def, {
    pasos: [{ clave: 'firma', hito: 'firma' }], autorizados: { firma: ['hoy'] } });
  assert.deepEqual(uno.autorizados.firma_vieja, ['hoy']);
  // Con dos pasos del mismo hito no se adivina: queda lo congelado.
  const dos = M.conHabilitadosVigentes(def, {
    pasos: [{ clave: 'f1', hito: 'firma' }, { clave: 'f2', hito: 'firma' }],
    autorizados: { f1: ['a'], f2: ['b'] } });
  assert.deepEqual(dos.autorizados.firma_vieja, ['congelado']);
});

test('sin circuito activo legible, queda la lista congelada en vez de nadie', () => {
  assert.equal(M.conHabilitadosVigentes(SNAP, null), SNAP);
});

test('al guardar la memoria de unos segundos se olvida: el cambio se ve en el acto', () => {
  // Se guarda y se lee en el mismo instante, sin olvidar: tiene que seguir la vieja
  // (la memoria existe) — y tras olvidar, la nueva. Si el olvido no hiciera nada,
  // el primer test ya habría fallado; esto clava que la memoria es la que se cree.
  asignar('firma', [1]);
  assert.deepEqual(resuelven('firma'), ['Pablo']);
  const paso = db.prepare("SELECT id FROM sp_pasos WHERE clave='firma'").get();
  db.prepare('UPDATE sp_paso_autorizados SET usuario_id=2 WHERE paso_id=?').run(paso.id);
  assert.deepEqual(resuelven('firma'), ['Pablo'], 'la memoria no está: cada fila de la bandeja consulta la base');
  M.olvidarHabilitadosVigentes();
  assert.deepEqual(resuelven('firma'), ['Andres']);
});

// ── El router usa esto en el único lugar que importa ──────────────────────

test('defDe del router compone el snapshot con los habilitados de hoy', () => {
  assert.match(SP, /const defDe = \(sol\) => conHabilitadosVigentes\(JSON\.parse\(sol\.def_snapshot_json\), habilitadosVigentes\(\)\);/);
  // Y nadie lee el snapshot crudo para decidir a quién le toca: el único JSON.parse
  // directo que queda es el de Tiempos, que sólo saca nombres de pasos.
  const crudos = SP.match(/JSON\.parse\(s(ol)?\.def_snapshot_json\)/g) || [];
  assert.equal(crudos.length, 2, 'apareció otra lectura cruda del snapshot: ¿decide a quién le toca?');
});

test('el guardado de habilitados olvida la memoria y dice cuántas cambiaron de manos', () => {
  const i = SP.indexOf("router.put('/circuito/pasos/:clave/autorizados'");
  const h = SP.slice(i, SP.indexOf('\n}));', i));
  assert.match(h, /olvidarHabilitadosVigentes\(\);/);
  assert.match(h, /en_espera: enEspera/);
});
