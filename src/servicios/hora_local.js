// ═══════════════════════════════════════════════════════════════════════════
// LA HORA DEL SERVIDOR ES LA DE ARGENTINA (V1164)
// ───────────────────────────────────────────────────────────────────────────
// Railway corre en UTC y nadie le había dicho otra cosa: todo lo que se guardaba
// con datetime('now','localtime') quedaba 3 horas ADELANTADO. Una aprobación hecha
// a las 11:49 figuraba a las 14:49, y «hoy» cambiaba de día a las 21:00.
//
// Desde la V1164 el proceso corre en America/Argentina/Buenos_Aires (lo activa
// servicios/zona_horaria.js al arrancar), así que la hora LOCAL del servidor es la
// de acá. Estas funciones son la forma de pedir «hoy» o «ahora» desde JavaScript
// con el MISMO formato que escribe SQLite.
//
// NUNCA `new Date().toISOString().slice(0, 10)` para «hoy»: toISOString() es UTC
// siempre, y de 21:00 a 24:00 devuelve MAÑANA. Mientras el servidor estuvo en UTC
// daba lo mismo que SQLite y el error no se veía; ahora se vería. Lo clava
// test/hora_argentina.test.mjs, que falla si vuelve a aparecer.
// ═══════════════════════════════════════════════════════════════════════════

const p2 = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' de una fecha, leída en hora local. Sin argumento: hoy. */
export function fechaLocal(d = new Date()) {
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

/** 'YYYY-MM-DD HH:MM:SS' en hora local: lo mismo que datetime('now','localtime'). */
export function fechaHoraLocal(d = new Date()) {
  return fechaLocal(d) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds());
}

/** Hoy, 'YYYY-MM-DD', en hora de Argentina. */
export const hoyLocal = () => fechaLocal(new Date());

/** Ahora, 'YYYY-MM-DD HH:MM:SS', en hora de Argentina. */
export const ahoraLocal = () => fechaHoraLocal(new Date());

/**
 * Un 'YYYY-MM-DD' suelto se lee como medianoche LOCAL, no UTC.
 * `new Date('2026-01-01')` es medianoche UTC, que en Argentina es el 31/12 a las
 * 21:00: getFullYear() devuelve 2025 y toLocaleDateString() muestra el día anterior.
 * Con fecha y hora ('YYYY-MM-DD HH:MM:SS') JavaScript ya la toma como local.
 */
export function parsearFechaLocal(s) {
  if (s instanceof Date) return s;
  const t = String(s == null ? '' : s);
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(t) ? t + 'T00:00:00' : t);
}
