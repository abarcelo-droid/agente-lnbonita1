// ═══════════════════════════════════════════════════════════════════════════
// EL SERVIDOR CORRE EN HORA DE ARGENTINA (V1164)
// ───────────────────────────────────────────────────────────────────────────
// Pablo, 11/12/2026: «fijate por qué los horarios de las aprobaciones no coinciden
// con mi horario de la computadora». Una aprobación hecha a las 11:49 figuraba a
// las 14:49.
//
// Railway corre en UTC. Todo el panel guarda las horas con
// datetime('now','localtime') —más de 700 lugares—, y «localtime» es la hora del
// SERVIDOR: quedaba todo 3 horas adelantado, y «hoy» cambiaba de día a las 21:00.
//
// Se arregla el mecanismo, no las 700 llamadas: el proceso pasa a correr en
// America/Argentina/Buenos_Aires y «localtime» pasa a ser la hora de acá.
//
// Tres cosas que tienen que salir bien JUNTAS, y por eso viven en un solo lugar:
//
// 1. CAMBIAR LA ZONA. Se cambia DESPUÉS de importar todos los módulos (index.js lo
//    llama primero en el cuerpo): así todo lo que se escribió hasta ese momento es
//    hora UTC, y la migración lo puede correr sin mirar fila por fila.
//
// 2. VERIFICAR QUE LAS DOS MITADES LA ENTIENDEN. JavaScript usa su propia base de
//    zonas (ICU); SQLite usa la del sistema operativo. Si el contenedor no trae la
//    tabla de zonas, JavaScript quedaría en -3 y SQLite en UTC: peor que antes. Por
//    eso viaja una copia del archivo de zona en src/zoneinfo, y por eso se MIDE el
//    desfase en las dos mitades. Si alguna no da -3, se vuelve a UTC —el estado de
//    antes, que funcionaba— y no se migra nada.
//
// 3. MIGRAR LO GUARDADO, UNA SOLA VEZ. Lo de antes está en UTC; se le restan 3
//    horas para que lo viejo y lo nuevo hablen la misma hora. Backup antes, todo en
//    una transacción, y marca en sistema_flags.
// ═══════════════════════════════════════════════════════════════════════════

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

export const ZONA = 'America/Argentina/Buenos_Aires';
export const DESFASE_HORAS = -3;          // Argentina: UTC-3 fijo desde 2009, sin horario de verano
export const FLAG_MIGRACION = 'hora_argentina_v1';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ZONEINFO_PROPIO = path.join(__dirname, '..', 'zoneinfo');

// ── Qué columnas se corren ──────────────────────────────────────────────────
// Una columna entra si su valor por defecto es «ahora» (lo escribe el servidor), o
// si se llama como las marcas de tiempo del panel (creado_en, eliminado_en,
// anulado_en…), que se llenan con datetime('now','localtime') en un UPDATE y no
// tienen DEFAULT. Una lista escrita a mano se queda atrás con la próxima tabla.
//
// Y de cada columna se corre SÓLO lo que tiene fecha Y hora con espacio
// ('YYYY-MM-DD HH:MM[:SS[.mmm]]'), que es lo que escribe SQLite:
//   · una fecha sola ('2026-12-11') no tiene hora que corregir y se deja;
//   · lo que vino de JavaScript con toISOString() ('…T…Z') ya dice que es UTC y se
//     deja: quien lo lea lo convierte bien.
const NOMBRE_MARCA = /_(en|at)$/i;
const NOMBRES_EXTRA = new Set(['actualizado', 'ultimo_acceso']);
const DEFAULT_AHORA = /localtime|datetime\s*\(\s*'now'\s*\)|CURRENT_TIMESTAMP/i;

// UTC A PROPÓSITO, no se tocan: los tokens de «olvidé mi contraseña» se escriben y
// se comparan contra datetime('now') —UTC— en rutas/auth.js. Corridos, vencerían
// tres horas antes.
export const TABLAS_EXCLUIDAS = new Set(['password_reset_tokens']);

const D = '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]';
const HM = '[0-2][0-9]:[0-5][0-9]';
const FORMATOS = [
  // largo, GLOB exacto, formato de salida
  [16, `${D} ${HM}`,                              '%Y-%m-%d %H:%M'],
  [19, `${D} ${HM}:[0-5][0-9]`,                   '%Y-%m-%d %H:%M:%S'],
  [23, `${D} ${HM}:[0-5][0-9].[0-9][0-9][0-9]`,   '%Y-%m-%d %H:%M:%f'],
];

const q = (id) => '"' + String(id).replace(/"/g, '""') + '"';

export function columnasAMigrar(db) {
  const tablas = db.prepare(
    "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ).all();
  const out = [];
  for (const t of tablas) {
    if (TABLAS_EXCLUIDAS.has(t.name)) continue;
    if (/^\s*CREATE\s+VIRTUAL/i.test(t.sql || '')) continue;
    // Un UPDATE dispararía el trigger, y eso ya no es correr una hora: se avisa y se saltea.
    const triggers = db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name=?").all(t.name);
    if (triggers.some((tr) => /\b(BEFORE|AFTER|INSTEAD\s+OF)\s+UPDATE\b/i.test(tr.sql || ''))) {
      out.push({ tabla: t.name, columna: null, salteada: 'tiene un trigger de UPDATE' });
      continue;
    }
    for (const c of db.prepare(`PRAGMA table_info(${q(t.name)})`).all()) {
      if (/INT|REAL|NUM|BLOB/i.test(c.type || '')) continue;
      const porDefault = DEFAULT_AHORA.test(String(c.dflt_value || '')) && !/date\s*\(\s*'now'/i.test(String(c.dflt_value || ''));
      if (porDefault || NOMBRE_MARCA.test(c.name) || NOMBRES_EXTRA.has(c.name)) out.push({ tabla: t.name, columna: c.name });
    }
  }
  return out;
}

/**
 * Corre DESFASE_HORAS todas las marcas de tiempo guardadas en UTC. Una sola vez.
 * Devuelve { ok, ya, filas, columnas, backup, error }.
 */
export function migrarHorasAArgentina(db, { dirBackup, log = console } = {}) {
  db.exec(`CREATE TABLE IF NOT EXISTS sistema_flags (
    key TEXT PRIMARY KEY, valor TEXT, ejecutado_en TEXT DEFAULT (datetime('now','localtime')))`);
  if (db.prepare('SELECT 1 FROM sistema_flags WHERE key = ?').get(FLAG_MIGRACION)) return { ok: true, ya: true };

  // 1) Backup ANTES. Si no se puede, no se toca nada y se reintenta en el próximo arranque.
  let backup = null;
  if (dirBackup) {
    backup = path.join(dirBackup, 'clientes-pre-hora-argentina.db');
    if (!fs.existsSync(backup)) {
      try { db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`); }
      catch (e) { return { ok: false, error: 'no se pudo crear el backup: ' + e.message }; }
    }
  }

  // 2) Todo o nada.
  const cols = columnasAMigrar(db);
  const mod = `'${DESFASE_HORAS} hours'`;
  let filas = 0;
  const detalle = {};
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const { tabla, columna, salteada } of cols) {
      if (salteada) { log.warn(`[HORA] ${tabla} salteada: ${salteada}`); continue; }
      const c = q(columna);
      for (const [largo, glob, fmt] of FORMATOS) {
        const r = db.prepare(
          `UPDATE ${q(tabla)} SET ${c} = COALESCE(strftime('${fmt}', ${c}, ${mod}), ${c})
            WHERE typeof(${c}) = 'text' AND length(${c}) = ${largo} AND ${c} GLOB '${glob}'`
        ).run();
        const n = Number(r.changes || 0);
        if (n) { filas += n; detalle[tabla + '.' + columna] = (detalle[tabla + '.' + columna] || 0) + n; }
      }
    }
    db.prepare('INSERT INTO sistema_flags (key, valor) VALUES (?, ?)').run(
      FLAG_MIGRACION, JSON.stringify({ filas, columnas: Object.keys(detalle).length, desfase_horas: DESFASE_HORAS })
    );
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    return { ok: false, error: e.message, backup };
  }
  return { ok: true, ya: false, filas, columnas: detalle, backup };
}

/** Cuántas horas mide cada mitad respecto de UTC. Las dos tienen que dar DESFASE_HORAS. */
export function medirDesfase(db) {
  const js = -new Date().getTimezoneOffset() / 60;
  const sqlite = db.prepare(
    "SELECT CAST(ROUND((julianday('now','localtime') - julianday('now')) * 24) AS INTEGER) AS h"
  ).get().h;
  return { js, sqlite };
}

/**
 * Pone el proceso en hora de Argentina, verifica y migra. Se llama UNA vez, al
 * arrancar, antes de atender pedidos y antes de programar tareas.
 */
export function activarHoraArgentina(db, { dirBackup, log = console } = {}) {
  // En Windows (las máquinas de desarrollo) el sistema ya está en hora de Argentina
  // y su C runtime no entiende nombres de zona como 'America/...': se usa la del sistema.
  if (process.platform !== 'win32') {
    const tzdir = process.env.TZDIR || '/usr/share/zoneinfo';
    if (!fs.existsSync(path.join(tzdir, ZONA))) process.env.TZDIR = ZONEINFO_PROPIO;
    process.env.TZ = ZONA;   // Node llama a tzset(): cambia JavaScript y SQLite a la vez
  }

  const m = medirDesfase(db);
  if (m.js !== DESFASE_HORAS || m.sqlite !== DESFASE_HORAS) {
    const yaMigrado = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sistema_flags'").get()
      && !!db.prepare('SELECT 1 FROM sistema_flags WHERE key = ?').get(FLAG_MIGRACION);
    if (process.platform !== 'win32') { process.env.TZ = 'UTC'; }
    log.error(`[HORA] No se pudo poner el servidor en hora de Argentina (JavaScript ${m.js} h, SQLite ${m.sqlite} h).`
      + (yaMigrado ? ' ATENCIÓN: lo guardado YA está en hora argentina y lo nuevo va a salir en UTC.'
                   : ' Sigue en UTC como antes y no se migró nada.'));
    return { activa: false, desfase: m };
  }

  const r = migrarHorasAArgentina(db, { dirBackup, log });
  if (!r.ok) {
    // Sin migrar, lo nuevo en hora argentina quedaría mezclado con lo viejo en UTC.
    // Se vuelve al estado de antes y se reintenta en el próximo arranque.
    if (process.platform !== 'win32') { process.env.TZ = 'UTC'; }
    log.error('[HORA] La migración de horarios falló — el servidor sigue en UTC, no se tocó nada:', r.error);
    return { activa: false, desfase: m, migracion: r };
  }
  if (!r.ya) {
    log.log(`[HORA] Horarios guardados pasados a hora de Argentina: ${r.filas} valores en `
      + `${Object.keys(r.columnas).length} columnas. Backup: ${r.backup || '(sin backup)'}`);
  }
  log.log(`[HORA] Servidor en hora de Argentina (${ZONA}).`);
  return { activa: true, desfase: m, migracion: r };
}
