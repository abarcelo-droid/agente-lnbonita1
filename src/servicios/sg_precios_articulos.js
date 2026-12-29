// src/servicios/sg_precios_articulos.js
// ══ COMPARADOR DE PRECIOS · LOS ARTÍCULOS DE INTERÉS (V1167) ═══════════════════════
//
// Pablo, 12/12/2026: «ASÍ COMO TENGO CLUSTERS PARA LOS CLIENTES QUIERO "ARTÍCULOS DE INTERÉS"
// PARA METER LOS PRODUCTOS A COMPARAR CON LA MISMA LÓGICA QUE PARA LOS CLUSTERS».
//
// Un GRUPO de artículos de interés es una lista de productos con nombre («Paltas», «Lo que
// llevan los súper»). Como un cluster, es un dato del NEGOCIO y no de cada usuario: lo arma uno
// y lo ven todos los que miran el comparador. Un producto puede estar en varios grupos.
//
// UN PRODUCTO ES LA PAREJA (familia, producto) TAL CUAL QUEDÓ EN sg_precios_remitos al cargar el
// informe (partirDescripcion en sg_precios.js): la misma que leen el mapa del panel (cprArbol, que
// arma el renglón 'f|familia|producto' con r.familia y r.producto de /datos) y el análisis
// (normalizarFila en sg_precios_analisis.js). Se guarda ESE texto, letra por letra: con otro, ni el
// mapa ni el análisis lo encontrarían. El envase no es parte del producto (el mapa tampoco lo
// separa). Por eso acá no se «arregla» nada adentro del texto (ni mayúsculas, ni acentos, ni
// letras invisibles), y por eso leerFilas (sg_precios_consultas.js) puede traer de la base los
// renglones de un grupo comparando la pareja tal cual.
//
// Cómo se mira con ellos vive en el panel (el mapa, «Filas: Artículos de interés») y en
// sg_precios_analisis.js (armarContexto: con un grupo elegido entran sólo los renglones de sus
// productos). Acá sólo se guarda:
//   · sg_precios_articulos: el grupo. Se borra con eliminado_en (baja lógica, la regla del repo):
//     un grupo borrado no se lee más, pero sus productos quedan anotados por si hace falta
//     reconstruirlo.
//   · sg_precios_articulo_productos: qué productos tiene cada uno. Sacar un producto de un grupo
//     sí borra su renglón: no es anular nada, es cambiar el grupo.
// Sin foreign keys hacia tablas de otro módulo (regla del repo); el producto se valida contra
// sg_precios_remitos al ponerlo.
//
// El nombre sigue las reglas de los clusters (limpiarNombre y claveNombre, de
// sg_precios_clusters.js, sin tocarles nada): sin espacios de más ni caracteres invisibles, hasta
// NOMBRE_MAX letras, y no se repite sin mayúsculas ni acentos, con la ñ intacta.
//
// Las funciones reciben el handle de la base (la ruta les pasa el de db.js y los tests uno de
// node:sqlite en memoria) y NUNCA tiran: devuelven { error } con un texto para la pantalla.

import { limpiarNombre, claveNombre, NOMBRE_MAX } from './sg_precios_clusters.js';
import { equivalenciasDe, eqDe, factorEq } from './sg_precios_parametros.js';

export { NOMBRE_MAX };
export const GRUPOS_MAX = 50;        // grupos vivos a la vez
export const NO_EXISTE = 'No existe ese grupo';
// Lo que la pantalla ya escribe para «ningún grupo en particular»: el análisis ofrece «Todos los
// productos» y el mapa «Todos los grupos». Un grupo con uno de esos nombres no se distinguiría en
// la lista (la misma razón por la que un cluster no se puede llamar «Sin cluster»).
export const NOMBRES_RESERVADOS = ['Todos los productos', 'Todos los grupos'];

export function crearTablasArticulos(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sg_precios_articulos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      orden INTEGER NOT NULL DEFAULT 0,
      creado_por INTEGER,
      creado_en TEXT DEFAULT (datetime('now','localtime')),
      eliminado_en TEXT
    );
    CREATE TABLE IF NOT EXISTS sg_precios_articulo_productos (
      articulo_id INTEGER NOT NULL,
      familia TEXT NOT NULL,            -- r.familia del renglón, tal cual
      producto TEXT NOT NULL,           -- r.producto del renglón, tal cual
      PRIMARY KEY (articulo_id, familia, producto)
    );
  `);
}

// ── EL NOMBRE ───────────────────────────────────────────────────────────────────────
// Tiene que llegar como TEXTO. Pasados a texto, un objeto era «[object Object]», una lista
// «a,b» y un sí/no «true», y quedaban guardados como nombre de un grupo; un objeto con su
// toString roto contestaba un error de JavaScript. Lo que no es texto es que no hay nombre.
function validarNombre(db, nombre, idPropio = null) {
  const n = typeof nombre === 'string' ? limpiarNombre(nombre) : '';
  if (!n) return { error: 'Poné un nombre para el grupo' };
  if ([...n].length > NOMBRE_MAX) return { error: 'El nombre puede tener hasta ' + NOMBRE_MAX + ' letras' };
  const k = claveNombre(n);
  const reservado = NOMBRES_RESERVADOS.find((r) => claveNombre(r) === k);
  if (reservado) return { error: '«' + reservado + '» ya es una opción de la pantalla: elegí otro nombre' };
  const otro = vivos(db).find((a) => a.id !== idPropio && claveNombre(a.nombre) === k);
  if (otro) return { error: 'Ya hay un grupo que se llama «' + otro.nombre + '»' };
  return { nombre: n };
}

function vivos(db) {
  return db.prepare('SELECT id, nombre, orden FROM sg_precios_articulos WHERE eliminado_en IS NULL ORDER BY orden, id').all()
    .map((a) => ({ id: Number(a.id), nombre: a.nombre, orden: Number(a.orden) }));
}
function idValido(id) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}
function vivo(db, id) {
  const n = idValido(id);
  if (!n) return null;
  const a = db.prepare('SELECT id, nombre FROM sg_precios_articulos WHERE id = ? AND eliminado_en IS NULL').get(n);
  return a ? { id: Number(a.id), nombre: a.nombre } : null;
}

// ── EL PRODUCTO ─────────────────────────────────────────────────────────────────────
// Los espacios de las puntas se van (partirDescripcion ya los saca al cargar, así que lo guardado
// nunca los tiene); adentro, el texto queda como vino.
// La familia y el producto llegan como TEXTO: la ventana manda los que leyó de acá. Lo demás —una
// lista, un objeto, un número, un sí/no— no es un producto y se dice (raro). Pasado a texto,
// ['PALTA'] se volvía «PALTA» y entraba, y un objeto se buscaba como «[object Object]».
export const NO_SE_RECONOCE = 'Hay un producto que no se reconoce';
const limpiarTxt = (s) => (s == null ? '' : typeof s === 'string' ? s.trim() : null);
function limpiarProducto(p) {
  const familia = limpiarTxt(p && p.familia), producto = limpiarTxt(p && p.producto);
  if (familia === null || producto === null) return { raro: true, familia: '', producto: '' };
  return { familia, producto };
}
// En un aviso, cada parte va entera si es de un largo de verdad; una de diez mil letras (un pedido
// armado a mano) se corta: el aviso es para leerlo, no para devolver lo que llegó.
export const TXT_AVISO_MAX = 80;
function cortar(s) {
  if (s.length <= TXT_AVISO_MAX) return s;
  const letras = [];
  for (const c of s) { letras.push(c); if (letras.length > TXT_AVISO_MAX) break; }
  return letras.length <= TXT_AVISO_MAX ? s : letras.slice(0, TXT_AVISO_MAX - 1).join('') + '…';
}
const productoTxt = (p) => cortar(p.familia) + ' · ' + cortar(p.producto);
const cmpTxt = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const cmpProducto = (a, b) => cmpTxt(a.familia, b.familia) || cmpTxt(a.producto, b.producto);
// Tiene que ser un producto que exista en lo cargado del informe de ventas.
function productoExiste(db, p) {
  return !!db.prepare('SELECT 1 AS si FROM sg_precios_remitos WHERE familia = ? AND producto = ? LIMIT 1').get(p.familia, p.producto);
}
// Lo mismo para muchos de una vez: una sola lectura de lo cargado (sg_precios_remitos no tiene
// índice por producto, y preguntar de a uno la recorrería entera por cada producto).
function hayEnLoCargado(db) {
  const m = new Map();
  for (const r of db.prepare('SELECT DISTINCT familia, producto FROM sg_precios_remitos').all()) {
    if (!m.has(r.familia)) m.set(r.familia, new Set());
    m.get(r.familia).add(r.producto);
  }
  return (p) => !!(m.get(p.familia) && m.get(p.familia).has(p.producto));
}

// Cualquier error de la base vuelve como { error }, con la transacción deshecha.
function seguro(db, fn, { transaccion = false, leyendo = false } = {}) {
  try {
    if (transaccion) db.exec('BEGIN');
    const r = fn();
    if (transaccion) db.exec(r && r.error ? 'ROLLBACK' : 'COMMIT');
    return r;
  } catch (e) {
    if (transaccion) { try { db.exec('ROLLBACK'); } catch { /* ya estaba deshecha */ } }
    return { error: (leyendo ? 'No se pudieron leer los artículos de interés: ' : 'No se pudo guardar el grupo: ')
      + (e && e.message ? e.message : String(e)) };
  }
}

// ── LEER ────────────────────────────────────────────────────────────────────────────
// Los grupos vivos, en su orden, cada uno con sus productos (por familia y producto).
// [{ id, nombre, orden, productos: [{ familia, producto }] }]
export function leerArticulos(db) {
  return seguro(db, () => {
    const por = new Map(vivos(db).map((a) => [a.id, { ...a, productos: [] }]));
    for (const r of db.prepare(`SELECT ap.articulo_id, ap.familia, ap.producto FROM sg_precios_articulo_productos ap
        JOIN sg_precios_articulos a ON a.id = ap.articulo_id WHERE a.eliminado_en IS NULL`).all()) {
      const a = por.get(Number(r.articulo_id));
      if (a) a.productos.push({ familia: r.familia, producto: r.producto });
    }
    for (const a of por.values()) a.productos.sort(cmpProducto);
    return [...por.values()];
  }, { leyendo: true });
}

// UN grupo vivo con sus productos, con la forma de leerArticulos: [grupo], o [] si no existe o lo
// borraron. Es lo que lee el análisis, que mira un grupo por vez: leer los cincuenta con todos sus
// productos en cada pregunta —aunque no se mirara ninguno— era trabajo tirado.
export function leerArticulo(db, id) {
  return seguro(db, () => {
    const n = idValido(id);
    if (!n) return [];
    const a = db.prepare('SELECT id, nombre, orden FROM sg_precios_articulos WHERE id = ? AND eliminado_en IS NULL').get(n);
    if (!a) return [];
    const productos = db.prepare('SELECT familia, producto FROM sg_precios_articulo_productos WHERE articulo_id = ?').all(n)
      .map((r) => ({ familia: r.familia, producto: r.producto })).sort(cmpProducto);
    return [{ id: Number(a.id), nombre: a.nombre, orden: Number(a.orden), productos }];
  }, { leyendo: true });
}

// Los productos para armar los grupos: todos los que tienen remitos en lo cargado, con los bultos
// de todo lo cargado (los que más se mueven primero). [{ familia, producto, bultos }]
// V1176: los bultos de un producto con equivalencia, pasados (el melón por unidad, en cajas), como en el mapa; y
// la lista vuelta a ordenar de más a menos, con el mismo desempate que la consulta.
export function productosParaArticulos(db) {
  return seguro(db, () => {
    const eqs = equivalenciasDe(db);
    const lista = db.prepare(`SELECT familia, producto, SUM(cantidad) AS bultos FROM sg_precios_remitos
      GROUP BY familia, producto ORDER BY bultos DESC, familia, producto`).all()
      .map((p) => {
        const e = eqDe(eqs, p.familia, p.producto), q = Number(p.bultos) || 0;
        return { familia: p.familia, producto: p.producto, bultos: e ? Math.round(q / factorEq(e.op, e.n) * 1e6) / 1e6 : q };
      });
    return eqs.size ? lista.sort((a, b) => (b.bultos - a.bultos) || cmpProducto(a, b)) : lista;
  }, { leyendo: true });
}

// ── CREAR ───────────────────────────────────────────────────────────────────────────
// { nombre, productos? }: se puede crear ya con sus productos ([{ familia, producto }]). Va al
// final del orden. Si un producto no está en lo cargado, o no se reconoce, no se crea nada: antes,
// unos productos que no venían en una lista, o un renglón que no era un { familia, producto },
// se salteaban callados y quedaba creado un grupo vacío como si estuviera todo bien. Un renglón
// vacío (null, o sin familia ni producto) sí se saltea: no pide ningún producto.
export function crearArticulo(db, { nombre, productos } = {}, usuarioId = null) {
  return seguro(db, () => {
    const v = validarNombre(db, nombre);
    if (v.error) return v;
    if (vivos(db).length >= GRUPOS_MAX) return { error: 'Se pueden tener hasta ' + GRUPOS_MAX + ' grupos a la vez' };
    if (productos != null && !Array.isArray(productos)) return { error: NO_SE_RECONOCE };
    const lista = [], vistos = new Set();
    for (const p0 of productos || []) {
      if (p0 == null) continue;
      if (typeof p0 !== 'object' || Array.isArray(p0)) return { error: NO_SE_RECONOCE };
      const p = limpiarProducto(p0);
      if (p.raro) return { error: NO_SE_RECONOCE };
      if (!p.familia && !p.producto) continue;
      if (!p.familia || !p.producto) return { error: 'Falta el producto' };
      const k = JSON.stringify([p.familia, p.producto]);
      if (vistos.has(k)) continue;
      vistos.add(k);
      lista.push(p);
    }
    const hay = lista.length ? hayEnLoCargado(db) : null;
    const falta = lista.find((p) => !hay(p));
    if (falta) return { error: 'No hay ningún producto «' + productoTxt(falta) + '» en lo cargado' };
    const orden = Number(db.prepare('SELECT COALESCE(MAX(orden), 0) AS m FROM sg_precios_articulos').get().m) + 1;
    const r = db.prepare('INSERT INTO sg_precios_articulos (nombre, orden, creado_por) VALUES (?, ?, ?)')
      .run(v.nombre, orden, idValido(usuarioId));
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT OR IGNORE INTO sg_precios_articulo_productos (articulo_id, familia, producto) VALUES (?, ?, ?)');
    for (const p of lista) ins.run(id, p.familia, p.producto);
    return { articulo: { id, nombre: v.nombre, orden, productos: lista.sort(cmpProducto) } };
  }, { transaccion: true });
}

// ── RENOMBRAR ───────────────────────────────────────────────────────────────────────
export function renombrarArticulo(db, id, nombre) {
  return seguro(db, () => {
    const a = vivo(db, id);
    if (!a) return { error: NO_EXISTE, noExiste: true };
    const v = validarNombre(db, nombre, a.id);
    if (v.error) return v;
    db.prepare('UPDATE sg_precios_articulos SET nombre = ? WHERE id = ?').run(v.nombre, a.id);
    return { articulo: { id: a.id, nombre: v.nombre } };
  });
}

// ── BORRAR ──────────────────────────────────────────────────────────────────────────
// Baja lógica: queda la fila con eliminado_en. El nombre se libera para uno nuevo.
export function borrarArticulo(db, id) {
  return seguro(db, () => {
    const a = vivo(db, id);
    if (!a) return { error: NO_EXISTE, noExiste: true };
    db.prepare("UPDATE sg_precios_articulos SET eliminado_en = datetime('now','localtime') WHERE id = ? AND eliminado_en IS NULL").run(a.id);
    return { articulo: { id: a.id, nombre: a.nombre } };
  });
}

// ── PONER Y SACAR UN PRODUCTO ───────────────────────────────────────────────────────
// Poner uno que ya está, o sacar uno que no está, no es un error: queda como se pidió
// (puesto/sacado dice si cambió algo).
export function ponerProducto(db, id, familia, producto) {
  return seguro(db, () => {
    const a = vivo(db, id);
    if (!a) return { error: NO_EXISTE, noExiste: true };
    const p = limpiarProducto({ familia, producto });
    if (p.raro) return { error: NO_SE_RECONOCE };
    if (!p.familia || !p.producto) return { error: 'Falta el producto' };
    if (!productoExiste(db, p)) return { error: 'No hay ningún producto «' + productoTxt(p) + '» en lo cargado' };
    const r = db.prepare('INSERT OR IGNORE INTO sg_precios_articulo_productos (articulo_id, familia, producto) VALUES (?, ?, ?)')
      .run(a.id, p.familia, p.producto);
    return { articulo: a, familia: p.familia, producto: p.producto, puesto: Number(r.changes) > 0 };
  });
}
// Se puede sacar aunque ya no esté en lo cargado (una carga nueva puede haberlo dejado afuera):
// si no, quedaría pegado al grupo para siempre.
export function sacarProducto(db, id, familia, producto) {
  return seguro(db, () => {
    const a = vivo(db, id);
    if (!a) return { error: NO_EXISTE, noExiste: true };
    const p = limpiarProducto({ familia, producto });
    if (p.raro) return { error: NO_SE_RECONOCE };
    if (!p.familia || !p.producto) return { error: 'Falta el producto' };
    const r = db.prepare('DELETE FROM sg_precios_articulo_productos WHERE articulo_id = ? AND familia = ? AND producto = ?')
      .run(a.id, p.familia, p.producto);
    return { articulo: a, familia: p.familia, producto: p.producto, sacado: Number(r.changes) > 0 };
  });
}
