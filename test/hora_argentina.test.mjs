// ══ LA HORA DEL SERVIDOR ES LA DE ARGENTINA (V1164) ═══════════════════════════
//
// Pablo, 11/12/2026: una aprobación hecha a las 11:49 figuraba a las 14:49. Railway
// corre en UTC y datetime('now','localtime') es la hora del SERVIDOR.
//
// Lo que se clava acá, ejecutándolo y no leyendo el texto:
//   · la migración corre 3 horas lo que se guardó en UTC, y SÓLO eso;
//   · corre una sola vez, y deja backup;
//   · los tokens de contraseña, que viven en UTC a propósito, no se tocan;
//   · ningún módulo del servidor vuelve a pedir «hoy» con toISOString(), que es UTC;
//   · index.js activa la zona antes de atender y antes de programar tareas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const zona = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/zona_horaria.js')).href);
const hora = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/hora_local.js')).href);
const silencio = { log() {}, warn() {}, error() {} };

function baseDePrueba() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE sp_eventos (id INTEGER PRIMARY KEY, accion TEXT,
      creado_en TEXT DEFAULT (datetime('now','localtime')));
    CREATE TABLE sg_oc (id INTEGER PRIMARY KEY, fecha TEXT, notas TEXT,
      creado_en TEXT DEFAULT (datetime('now','localtime')),
      anulado_en TEXT, vence_en TEXT, revisado_en TEXT, cantidad_en INTEGER);
    CREATE TABLE usuarios (id INTEGER PRIMARY KEY, ultimo_acceso TEXT);
    CREATE TABLE sg_precios_cargas (id INTEGER PRIMARY KEY, creado_en TEXT DEFAULT (datetime('now')));
    CREATE TABLE password_reset_tokens (id INTEGER PRIMARY KEY, expira_en TEXT, creado_en TEXT DEFAULT (datetime('now')));
    CREATE TABLE con_trigger (id INTEGER PRIMARY KEY, creado_en TEXT, n INTEGER DEFAULT 0);
    CREATE TRIGGER t_upd AFTER UPDATE ON con_trigger BEGIN UPDATE con_trigger SET n = n + 1 WHERE id = NEW.id; END;
  `);
  return db;
}

test('el caso de Pablo: la aprobación de las 14:49 pasa a las 11:49', () => {
  const db = baseDePrueba();
  db.prepare("INSERT INTO sp_eventos (accion, creado_en) VALUES ('aprobar', '2026-12-11 14:49:56')").run();
  db.prepare("INSERT INTO sp_eventos (accion, creado_en) VALUES ('crear', '2026-12-11 13:20:04')").run();
  const r = zona.migrarHorasAArgentina(db, { log: silencio });
  assert.equal(r.ok, true);
  const filas = db.prepare('SELECT accion, creado_en FROM sp_eventos ORDER BY id').all().map((x) => ({ ...x }));
  assert.deepEqual(filas, [
    { accion: 'aprobar', creado_en: '2026-12-11 11:49:56' },
    { accion: 'crear', creado_en: '2026-12-11 10:20:04' },
  ]);
});

test('corre lo que tiene fecha y hora, en los tres formatos, y cruza la medianoche', () => {
  const db = baseDePrueba();
  const ins = db.prepare('INSERT INTO sg_oc (fecha, notas, creado_en, anulado_en, vence_en, revisado_en, cantidad_en) VALUES (?,?,?,?,?,?,?)');
  ins.run('2026-12-11', '2026-12-11 10:00:00', '2026-12-11 01:30:00', '2026-12-11 10:15', '2026-03-01 00:00:00.250',
          '2026-12-11T10:00:00.000Z', 5);
  zona.migrarHorasAArgentina(db, { log: silencio });
  const f = { ...db.prepare('SELECT * FROM sg_oc').get() };
  assert.equal(f.creado_en, '2026-12-10 22:30:00', 'a la 01:30 UTC acá eran las 22:30 del día anterior');
  assert.equal(f.anulado_en, '2026-12-11 07:15', 'sin segundos sigue sin segundos');
  assert.equal(f.vence_en, '2026-02-28 21:00:00.250', 'con milisegundos los conserva, y cruza el mes');
  // Lo que NO se toca:
  assert.equal(f.fecha, '2026-12-11', 'una fecha sola no tiene hora que corregir');
  assert.equal(f.notas, '2026-12-11 10:00:00', 'una columna que no es marca de tiempo no se toca aunque parezca una');
  assert.equal(f.revisado_en, '2026-12-11T10:00:00.000Z', 'lo que ya dice que es UTC se deja: quien lo lea lo convierte');
  assert.equal(f.cantidad_en, 5);
});

test('entran las columnas sin DEFAULT que se llaman como marca, y los DEFAULT en UTC', () => {
  const db = baseDePrueba();
  db.prepare("INSERT INTO usuarios (ultimo_acceso) VALUES ('2026-12-11 12:00:00')").run();
  db.prepare("INSERT INTO sg_precios_cargas (creado_en) VALUES ('2026-12-11 12:00:00')").run();
  zona.migrarHorasAArgentina(db, { log: silencio });
  assert.equal(db.prepare('SELECT ultimo_acceso FROM usuarios').get().ultimo_acceso, '2026-12-11 09:00:00');
  assert.equal(db.prepare('SELECT creado_en FROM sg_precios_cargas').get().creado_en, '2026-12-11 09:00:00');
});

test('los tokens de «olvidé mi contraseña» viven en UTC a propósito y no se tocan', () => {
  const db = baseDePrueba();
  db.prepare("INSERT INTO password_reset_tokens (expira_en, creado_en) VALUES ('2026-12-11 15:00:00', '2026-12-11 14:00:00')").run();
  zona.migrarHorasAArgentina(db, { log: silencio });
  const t = { ...db.prepare('SELECT expira_en, creado_en FROM password_reset_tokens').get() };
  assert.deepEqual(t, { expira_en: '2026-12-11 15:00:00', creado_en: '2026-12-11 14:00:00' });
  assert.ok(zona.TABLAS_EXCLUIDAS.has('password_reset_tokens'));
});

test('una tabla con trigger de UPDATE se saltea: correr la hora dispararía otra cosa', () => {
  const db = baseDePrueba();
  db.prepare("INSERT INTO con_trigger (creado_en) VALUES ('2026-12-11 12:00:00')").run();
  const avisos = [];
  zona.migrarHorasAArgentina(db, { log: { ...silencio, warn: (m) => avisos.push(m) } });
  const f = { ...db.prepare('SELECT creado_en, n FROM con_trigger').get() };
  assert.deepEqual(f, { creado_en: '2026-12-11 12:00:00', n: 0 });
  assert.ok(avisos.some((m) => m.includes('con_trigger')), 'y se avisa cuál quedó afuera');
});

test('corre UNA sola vez: el segundo arranque no vuelve a restar 3 horas', () => {
  const db = baseDePrueba();
  db.prepare("INSERT INTO sp_eventos (accion, creado_en) VALUES ('crear', '2026-12-11 13:00:00')").run();
  const a = zona.migrarHorasAArgentina(db, { log: silencio });
  const b = zona.migrarHorasAArgentina(db, { log: silencio });
  assert.equal(a.ya, false);
  assert.equal(b.ya, true);
  assert.equal(db.prepare('SELECT creado_en FROM sp_eventos').get().creado_en, '2026-12-11 10:00:00');
  const flag = db.prepare('SELECT valor FROM sistema_flags WHERE key = ?').get(zona.FLAG_MIGRACION);
  assert.equal(JSON.parse(flag.valor).filas, 1);
});

test('deja backup ANTES de tocar nada, y si no puede, no toca nada', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lnb-hora-'));
  try {
    const archivo = path.join(dir, 'clientes.db');
    const db = new DatabaseSync(archivo);
    db.exec("CREATE TABLE sp_eventos (id INTEGER PRIMARY KEY, creado_en TEXT DEFAULT (datetime('now','localtime')))");
    db.prepare("INSERT INTO sp_eventos (creado_en) VALUES ('2026-12-11 13:00:00')").run();
    const r = zona.migrarHorasAArgentina(db, { dirBackup: dir, log: silencio });
    assert.equal(r.ok, true);
    const bk = new DatabaseSync(r.backup);
    assert.equal(bk.prepare('SELECT creado_en FROM sp_eventos').get().creado_en, '2026-12-11 13:00:00',
      'el backup tiene lo de ANTES');
    bk.close();

    // Sin dónde escribir el backup: aborta sin migrar ni marcar.
    const db2 = new DatabaseSync(':memory:');
    db2.exec("CREATE TABLE sp_eventos (id INTEGER PRIMARY KEY, creado_en TEXT DEFAULT (datetime('now','localtime')))");
    db2.prepare("INSERT INTO sp_eventos (creado_en) VALUES ('2026-12-11 13:00:00')").run();
    const r2 = zona.migrarHorasAArgentina(db2, { dirBackup: path.join(dir, 'no', 'existe'), log: silencio });
    assert.equal(r2.ok, false);
    assert.equal(db2.prepare('SELECT creado_en FROM sp_eventos').get().creado_en, '2026-12-11 13:00:00');
    assert.equal(db2.prepare('SELECT 1 FROM sistema_flags WHERE key = ?').get(zona.FLAG_MIGRACION), undefined);
    db.close(); db2.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('los helpers dan hoy y ahora en hora LOCAL, con el formato de SQLite', () => {
  const d = new Date(2026, 11, 11, 22, 30, 5);   // 22:30 local: en UTC ya es mañana
  assert.equal(hora.fechaLocal(d), '2026-12-11');
  assert.equal(hora.fechaHoraLocal(d), '2026-12-11 22:30:05');
  assert.match(hora.hoyLocal(), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(hora.ahoraLocal(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  // Un 'YYYY-MM-DD' suelto es medianoche de ACÁ, no de Greenwich: el 1/1 sigue siendo del año que dice.
  assert.equal(hora.parsearFechaLocal('2026-01-01').getFullYear(), 2026);
  assert.equal(hora.parsearFechaLocal('2026-01-01').getDate(), 1);
});

test('ningún módulo del servidor pide «hoy» o «ahora» con toISOString(), que es UTC', () => {
  const archivos = ['src/index.js',
    ...['src/rutas', 'src/servicios'].flatMap((d) =>
      fs.readdirSync(path.join(RAIZ, d)).filter((f) => f.endsWith('.js')).map((f) => d + '/' + f))];
  const PROHIBIDO = /new Date\(\)\.toISOString\(\)\.(slice\(0, ?(10|19)\)|substring\(0, ?10\)|split\('T'\)\[0\]|replace\('T')/;
  const malos = [];
  for (const f of archivos) {
    fs.readFileSync(path.join(RAIZ, f), 'utf8').split('\n').forEach((l, i) => {
      if (PROHIBIDO.test(l) && !/^\s*(\/\/|\*)/.test(l)) malos.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(malos, [], 'usá hoyLocal() / ahoraLocal() de servicios/hora_local.js');
});

test('index.js activa la hora argentina antes de atender y de programar tareas', () => {
  const src = fs.readFileSync(path.join(RAIZ, 'src/index.js'), 'utf8');
  const activa = src.indexOf('activarHoraArgentina(db');
  assert.ok(activa > 0, 'index.js tiene que llamar a activarHoraArgentina');
  for (const despues of ['app.listen(', 'setTimeout(', 'programarSnapshotCRM();']) {
    assert.ok(src.indexOf(despues) > activa, `${despues} tiene que ir DESPUÉS de activar la zona`);
  }
});

test('el archivo de zona que viaja con el repo es un TZif válido de UTC-3', () => {
  const b = fs.readFileSync(path.join(RAIZ, 'src/zoneinfo', zona.ZONA));
  assert.equal(b.subarray(0, 4).toString('latin1'), 'TZif');
  assert.ok(b.toString('latin1').endsWith('\n<-03>3\n'), 'el pie POSIX dice -03 fijo');
  assert.equal(b.readInt32BE(44), -10800, 'el único tipo es -3 horas');
});

test('el manual común lo cuenta, y lo que afirma es lo que hace el código', () => {
  const PANEL = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');
  const i = PANEL.indexOf('var SG_MANUAL_COMUN =');
  const j = PANEL.indexOf(';', PANEL.indexOf('corrido, es eso.', i));
  const manual = new Function(PANEL.slice(i, j + 1) + '\nreturn SG_MANUAL_COMUN;')();
  assert.match(manual, /Las horas son las de Argentina <span class="ver">V1164/);
  // «3 horas adelantado» y «una aprobación de las 11:49 decía 14:49»: el desfase que corrige la migración.
  assert.match(manual, /3 horas adelantado/);
  assert.equal(zona.DESFASE_HORAS, -3);
  // «se corrigieron una sola vez»: la marca existe y la migración la respeta (test de arriba).
  assert.equal(zona.FLAG_MIGRACION, 'hora_argentina_v1');
});
