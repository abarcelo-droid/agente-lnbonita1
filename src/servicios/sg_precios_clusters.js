// src/servicios/sg_precios_clusters.js
// ══ COMPARADOR DE PRECIOS · LOS CLUSTERS DE CLIENTES (V1166) ═══════════════════════
//
// Pablo, 12/12/2026: «ESTARÍA BUENO PODER AGRUPAR LOS CLIENTES EN DISTINTOS CLUSTERS Y QUE
// QUEDEN GUARDADOS EN LA CONFIGURACIÓN Y PODER COMPARAR. CADA CLIENTE PUEDE ESTAR EN MÁS DE UN
// CLUSTER... ASÍ TAMBIÉN PODEMOS COMPARAR CLIENTES DENTRO DE UN CLUSTER O PODEMOS COMPARAR
// CLUSTERS ENTRE SÍ».
//
// Un CLUSTER es un grupo de clientes con nombre («Supermercados», «Verdulerías de Mendoza»).
// Es un dato del NEGOCIO, no de cada usuario: lo arma uno y lo ven todos los que miran el
// comparador. Un cliente puede estar en varios.
//
// Cómo se compara con ellos vive en sg_precios_analisis.js (la UNIDAD «clusters» y la base
// «Sólo los del cluster X»). Acá sólo se guarda:
//   · sg_precios_clusters: el grupo. Se borra con eliminado_en (baja lógica, la regla del
//     repo): un cluster borrado no se lee más, pero sus clientes quedan anotados por si hace
//     falta reconstruirlo.
//   · sg_precios_cluster_clientes: quién está en cada uno, por la CLAVE del cliente
//     (claveCliente en sg_precios.js: la misma con que se lo sigue en el mapa). Sacar a un
//     cliente de un cluster sí borra su renglón: no es anular nada, es cambiar el grupo.
// Sin foreign keys hacia tablas de otro módulo (regla del repo); la clave se valida contra
// sg_precios_remitos al ponerla.
//
// Las funciones reciben el handle de la base (la ruta les pasa el de db.js y los tests uno de
// node:sqlite en memoria) y NUNCA tiran: devuelven { error } con un texto para la pantalla.

import { SIN_CLUSTER_TXT } from './sg_precios_analisis.js';
import { ajusteBultosPorCliente, bultosConEquivalencia } from './sg_precios_parametros.js';

export const NOMBRE_MAX = 40;        // letras del nombre de un cluster
export const CLUSTERS_MAX = 50;      // clusters vivos a la vez
export const NO_EXISTE = 'No existe ese cluster';

export function crearTablasClusters(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sg_precios_clusters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      orden INTEGER NOT NULL DEFAULT 0,
      creado_por INTEGER,
      creado_en TEXT DEFAULT (datetime('now','localtime')),
      eliminado_en TEXT
    );
    CREATE TABLE IF NOT EXISTS sg_precios_cluster_clientes (
      cluster_id INTEGER NOT NULL,
      clave TEXT NOT NULL,              -- la clave del cliente (claveCliente)
      PRIMARY KEY (cluster_id, clave)
    );
    CREATE INDEX IF NOT EXISTS ix_sg_precios_cluster_clientes_clave ON sg_precios_cluster_clientes (clave);
  `);
}

// ── EL NOMBRE ───────────────────────────────────────────────────────────────────────
// Los espacios de más se van. Para ver si se repite, sin mayúsculas ni acentos pero con la ñ
// intacta (la misma regla que sgNorm en el panel): «Supermercados» y «SÚPERMERCADOS» son el
// mismo; «Año» y «Ano», no.
// Primero NFC: una «ñ» tipeada como «n» + tilde suelta (así la mandan algunos teclados y el
// portapapeles de la Mac) es la misma letra que la «ñ» de una pieza; sin esto «Año» escrito así se
// volvía «Ano» al comparar y chocaba con el cluster «Ano».
export function limpiarNombre(s) {
  // Los caracteres invisibles (espacio de ancho cero, marcas de dirección) se van: un nombre hecho
  // sólo de eso se veía vacío en pantalla y pasaba como nombre.
  return String(s == null ? '' : s).normalize('NFC').replace(/\p{Cf}/gu, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}
export function claveNombre(s) {
  return limpiarNombre(s).toLowerCase()
    .replace(/ñ/g, '\u0001').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\u0001/g, 'ñ');
}
function validarNombre(db, nombre, idPropio = null) {
  const n = limpiarNombre(nombre);
  if (!n) return { error: 'Poné un nombre para el cluster' };
  if ([...n].length > NOMBRE_MAX) return { error: 'El nombre puede tener hasta ' + NOMBRE_MAX + ' letras' };
  const k = claveNombre(n);
  // «Sin cluster» ya es el nombre de los clientes que no están en ninguno: dos «Sin cluster» en la
  // pantalla no se distinguirían.
  if (k === claveNombre(SIN_CLUSTER_TXT)) return { error: '«' + SIN_CLUSTER_TXT + '» es el nombre de los clientes que no están en ningún cluster: elegí otro' };
  const otro = vivos(db).find((c) => c.id !== idPropio && claveNombre(c.nombre) === k);
  if (otro) return { error: 'Ya hay un cluster que se llama «' + otro.nombre + '»' };
  return { nombre: n };
}

function vivos(db) {
  return db.prepare('SELECT id, nombre, orden, creado_por, creado_en FROM sg_precios_clusters WHERE eliminado_en IS NULL ORDER BY orden, id').all()
    .map((c) => ({ ...c, id: Number(c.id), orden: Number(c.orden) }));
}
function idValido(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}
function vivo(db, id) {
  const n = idValido(id);
  if (!n) return null;
  return db.prepare('SELECT id, nombre FROM sg_precios_clusters WHERE id = ? AND eliminado_en IS NULL').get(n) || null;
}
// La clave tiene que ser de un cliente que exista en lo cargado del informe de ventas.
function clienteExiste(db, clave) {
  return !!db.prepare('SELECT 1 AS si FROM sg_precios_remitos WHERE clave = ? LIMIT 1').get(clave);
}
const limpiarClave = (k) => String(k == null ? '' : k).trim();

// Cualquier error de la base vuelve como { error }, con la transacción deshecha.
function seguro(db, fn, { transaccion = false } = {}) {
  try {
    if (transaccion) db.exec('BEGIN');
    const r = fn();
    if (transaccion) db.exec(r && r.error ? 'ROLLBACK' : 'COMMIT');
    return r;
  } catch (e) {
    if (transaccion) { try { db.exec('ROLLBACK'); } catch { /* ya estaba deshecha */ } }
    return { error: 'No se pudo guardar el cluster: ' + (e && e.message ? e.message : String(e)) };
  }
}

// ── LEER ────────────────────────────────────────────────────────────────────────────
// Los clusters vivos, en su orden, cada uno con las claves de sus clientes.
export function leerClusters(db) {
  return seguro(db, () => {
    const lista = vivos(db);
    const por = new Map(lista.map((c) => [c.id, { ...c, claves: [] }]));
    for (const r of db.prepare(`SELECT cc.cluster_id, cc.clave FROM sg_precios_cluster_clientes cc
        JOIN sg_precios_clusters c ON c.id = cc.cluster_id WHERE c.eliminado_en IS NULL ORDER BY cc.clave`).all()) {
      const c = por.get(Number(r.cluster_id));
      if (c) c.claves.push(r.clave);
    }
    return [...por.values()];
  });
}

// Los clientes para armar los clusters: clave, el último nombre con que vino escrito, y los
// bultos de todo lo cargado (los más grandes primero).
// V1176: los bultos, con la equivalencia de cada producto (como los cuenta el mapa). La lista vuelve a quedar de
// más a menos; a igual volumen, por clave, como la ordenaba la consulta.
export function clientesParaClusters(db) {
  return seguro(db, () => bultosConEquivalencia(db.prepare(`SELECT clave,
        (SELECT r2.cliente FROM sg_precios_remitos r2 WHERE r2.clave = r.clave ORDER BY r2.fecha DESC, r2.id DESC LIMIT 1) AS nombre,
        SUM(cantidad) AS bultos
      FROM sg_precios_remitos r GROUP BY clave ORDER BY bultos DESC, clave`).all()
    .map((k) => ({ clave: k.clave, nombre: k.nombre || k.clave, bultos: Number(k.bultos) || 0 })), ajusteBultosPorCliente(db)));
}

// ── CREAR ───────────────────────────────────────────────────────────────────────────
// { nombre, claves? }: se puede crear ya con sus clientes. Va al final del orden.
export function crearCluster(db, { nombre, claves } = {}, usuarioId = null) {
  return seguro(db, () => {
    const v = validarNombre(db, nombre);
    if (v.error) return v;
    if (vivos(db).length >= CLUSTERS_MAX) return { error: 'Se pueden tener hasta ' + CLUSTERS_MAX + ' clusters a la vez' };
    const lista = [...new Set((Array.isArray(claves) ? claves : []).map(limpiarClave).filter(Boolean))];
    const falta = lista.find((k) => !clienteExiste(db, k));
    if (falta) return { error: 'No hay ningún cliente con la clave «' + falta + '» en lo cargado' };
    const orden = Number(db.prepare('SELECT COALESCE(MAX(orden), 0) AS m FROM sg_precios_clusters').get().m) + 1;
    const r = db.prepare('INSERT INTO sg_precios_clusters (nombre, orden, creado_por) VALUES (?, ?, ?)')
      .run(v.nombre, orden, idValido(usuarioId));
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT OR IGNORE INTO sg_precios_cluster_clientes (cluster_id, clave) VALUES (?, ?)');
    for (const k of lista) ins.run(id, k);
    return { cluster: { id, nombre: v.nombre, orden, claves: lista.sort() } };
  }, { transaccion: true });
}

// ── RENOMBRAR ───────────────────────────────────────────────────────────────────────
export function renombrarCluster(db, id, nombre) {
  return seguro(db, () => {
    const c = vivo(db, id);
    if (!c) return { error: NO_EXISTE, noExiste: true };
    const v = validarNombre(db, nombre, Number(c.id));
    if (v.error) return v;
    db.prepare('UPDATE sg_precios_clusters SET nombre = ? WHERE id = ?').run(v.nombre, c.id);
    return { cluster: { id: Number(c.id), nombre: v.nombre } };
  });
}

// ── BORRAR ──────────────────────────────────────────────────────────────────────────
// Baja lógica: queda la fila con eliminado_en. El nombre se libera para uno nuevo.
export function borrarCluster(db, id) {
  return seguro(db, () => {
    const c = vivo(db, id);
    if (!c) return { error: NO_EXISTE, noExiste: true };
    db.prepare("UPDATE sg_precios_clusters SET eliminado_en = datetime('now','localtime') WHERE id = ? AND eliminado_en IS NULL").run(c.id);
    return { borrado: { id: Number(c.id), nombre: c.nombre } };
  });
}

// ── PONER Y SACAR UN CLIENTE ────────────────────────────────────────────────────────
// Poner uno que ya está, o sacar uno que no está, no es un error: queda como se pidió
// (puesto/sacado dice si cambió algo).
export function ponerCliente(db, id, clave) {
  return seguro(db, () => {
    const c = vivo(db, id);
    if (!c) return { error: NO_EXISTE, noExiste: true };
    const k = limpiarClave(clave);
    if (!k) return { error: 'Falta el cliente' };
    if (!clienteExiste(db, k)) return { error: 'No hay ningún cliente con la clave «' + k + '» en lo cargado' };
    const r = db.prepare('INSERT OR IGNORE INTO sg_precios_cluster_clientes (cluster_id, clave) VALUES (?, ?)').run(c.id, k);
    return { cluster: { id: Number(c.id), nombre: c.nombre }, clave: k, puesto: Number(r.changes) > 0 };
  });
}
// Se puede sacar aunque ya no esté en lo cargado (una carga nueva puede haberlo dejado afuera):
// si no, quedaría pegado al cluster para siempre.
export function sacarCliente(db, id, clave) {
  return seguro(db, () => {
    const c = vivo(db, id);
    if (!c) return { error: NO_EXISTE, noExiste: true };
    const k = limpiarClave(clave);
    if (!k) return { error: 'Falta el cliente' };
    const r = db.prepare('DELETE FROM sg_precios_cluster_clientes WHERE cluster_id = ? AND clave = ?').run(c.id, k);
    return { cluster: { id: Number(c.id), nombre: c.nombre }, clave: k, sacado: Number(r.changes) > 0 };
  });
}
