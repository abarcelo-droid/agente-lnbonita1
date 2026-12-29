// src/rutas/sg_precios.js
// ══ COMPARADOR DE PRECIOS ENTRE CLIENTES (V1160) ═══════════════════════════════════
//
// Pablo, 5/12/2026: «dentro del menú de ventas vamos a agregar un submenú para comparar
// precios entre clientes... cuánto nos está pagando cada cliente, por familia de productos».
//
// LA FUENTE ES EL «INFORME DE VENTAS» DEL OTRO SISTEMA, no las ventas de este panel: el
// panel lee el Excel y manda los renglones (cliente, remito, fecha, partida, cantidad,
// descripción, precio). Por qué ése y no otro, en servicios/sg_precios.js.
//
// CADA CARGA PISA SU PERÍODO, de la primera a la última fecha del archivo, para TODOS los
// clientes. Así un remito que se liquidó después —y ahora trae precio— se completa con la
// carga siguiente, y uno que se anuló en el otro sistema desaparece. Lo que está fuera de
// ese período no se toca.
//
// QUÉ CLIENTES VE CADA UNO es de cada usuario (sg_precios_seguidos): Pablo mira a los
// suyos y el vendedor a los de él, sin pisarse.
//
// El nivel lo decide exigirNivel por la dirección (/api/sg/precios, declarada en
// ensure_api_prefijos.js y con la lectura controlada en permisos.js): 'ver' mira el mapa;
// subir el Excel pide 'operar'. Lo que cada uno elige ver —sus clientes, lo que esconde— se
// guarda con PUT y también pide 'operar': el que sólo puede ver lo usa igual en la pantalla,
// pero no queda guardado.
import express from 'express';
import db from '../servicios/db.js';
import { validarCargaPrecios, RENGLONES_MAX } from '../servicios/sg_precios.js';
import { crearTablasClusters } from '../servicios/sg_precios_clusters.js';
import { crearTablasParametros, acuerdosDe, prepararFilas, ajusteBultosPorCliente, bultosConEquivalencia } from '../servicios/sg_precios_parametros.js';

const router = express.Router();

// Mismo requireAuth que el resto de los routers, letra por letra.
function requireAuth(req, res, next) {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.status(401).json({ ok: false, error: 'No autenticado' });
  try {
    req.user = JSON.parse(cookie);
    next();
  } catch (e) { res.status(401).json({ ok: false, error: 'Sesión inválida' }); }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS sg_precios_cargas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    desde TEXT NOT NULL,
    hasta TEXT NOT NULL,
    archivo TEXT,
    renglones INTEGER NOT NULL DEFAULT 0,
    clientes INTEGER NOT NULL DEFAULT 0,
    remitos INTEGER NOT NULL DEFAULT 0,
    sin_precio INTEGER NOT NULL DEFAULT 0,
    reemplazados INTEGER NOT NULL DEFAULT 0,
    usuario_id INTEGER,
    usuario_nombre TEXT,
    creado_en TEXT DEFAULT (datetime('now','localtime'))   -- V1164: hora de Argentina, como el resto (el INSERT ya la manda)
  );
  CREATE TABLE IF NOT EXISTS sg_precios_remitos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    carga_id INTEGER NOT NULL,
    cliente TEXT NOT NULL,
    clave TEXT NOT NULL,
    remito TEXT NOT NULL,
    fecha TEXT NOT NULL,
    partida TEXT,
    descripcion TEXT NOT NULL,
    familia TEXT NOT NULL,
    producto TEXT NOT NULL,
    envase TEXT,
    cantidad REAL NOT NULL DEFAULT 0,
    precio REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_sg_precios_rem_fecha ON sg_precios_remitos(fecha);
  CREATE INDEX IF NOT EXISTS idx_sg_precios_rem_clave ON sg_precios_remitos(clave, fecha);
  CREATE TABLE IF NOT EXISTS sg_precios_seguidos (
    usuario_id INTEGER NOT NULL,
    clave TEXT NOT NULL,
    orden INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (usuario_id, clave)
  );
  -- Lo que cada usuario escondió del mapa (V1161): una familia ('f|DAMASCO') o un producto
  -- ('f|DAMASCO|10 KG CAJA'). Es la misma clave con que el panel arma el renglón.
  CREATE TABLE IF NOT EXISTS sg_precios_ocultos (
    usuario_id INTEGER NOT NULL,
    clave TEXT NOT NULL,
    PRIMARY KEY (usuario_id, clave)
  );
`);
// Los clusters (V1166) los guarda el análisis; /datos los lee, así que existen también acá.
crearTablasClusters(db);
// V1175/V1176: el acuerdo de cada cliente y la equivalencia de cada producto, que el mapa aplica.
crearTablasParametros(db);

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const SEGUIDOS_MAX = 12;
const OCULTOS_MAX = 500;

function usuarioId(req) {
  const n = Number(req.user && req.user.id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// ── LO QUE HAY ─────────────────────────────────────────────────────────────────
// Las cargas, el período que cubre todo lo cargado, y cada cliente con su volumen y si
// este usuario lo sigue. El nombre que se muestra es el ÚLTIMO con que vino escrito.
router.get('/', requireAuth, (req, res) => {
  try {
    const uid = usuarioId(req);
    const cargas = db.prepare(
      'SELECT * FROM sg_precios_cargas ORDER BY id DESC LIMIT 15').all();
    const periodo = db.prepare(
      'SELECT MIN(fecha) AS desde, MAX(fecha) AS hasta, COUNT(*) AS renglones FROM sg_precios_remitos').get();
    let clientes = db.prepare(`
      SELECT clave,
             (SELECT r2.cliente FROM sg_precios_remitos r2 WHERE r2.clave = r.clave
               ORDER BY r2.fecha DESC, r2.id DESC LIMIT 1) AS nombre,
             COUNT(*) AS renglones,
             COUNT(DISTINCT remito) AS remitos,
             SUM(cantidad) AS bultos,
             SUM(CASE WHEN precio > 0 THEN total ELSE 0 END) AS importe,
             MAX(fecha) AS ultimo
        FROM sg_precios_remitos r
       GROUP BY clave
       ORDER BY bultos DESC`).all();
    // V1175: lo cobrado de cada cliente, con su acuerdo comercial descontado.
    const acu = acuerdosDe(db);
    for (const c of clientes) {
      const pct = acu.get(c.clave);
      if (pct) { c.acuerdo_pct = pct; c.importe = Math.round((Number(c.importe) || 0) * (1 - pct / 100) * 100) / 100; }
    }
    // V1176: y sus bultos como los cuenta el mapa, con la equivalencia de cada producto (el melón por unidad, en
    // cajas). Es lo que ordena la lista y elige los de más volumen: tiene que ser el mismo volumen de las columnas.
    clientes = bultosConEquivalencia(clientes, ajusteBultosPorCliente(db));
    const seg = uid ? db.prepare(
      'SELECT clave FROM sg_precios_seguidos WHERE usuario_id = ? ORDER BY orden, clave').all(uid) : [];
    const ocu = uid ? db.prepare(
      'SELECT clave FROM sg_precios_ocultos WHERE usuario_id = ? ORDER BY clave').all(uid) : [];
    res.json({ ok: true, data: { cargas, periodo, clientes, seguidos: seg.map((s) => s.clave),
      ocultos: ocu.map((o) => o.clave) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LOS RENGLONES DE LOS CLIENTES ELEGIDOS ─────────────────────────────────────
// El panel arma el mapa (familia → producto → semana → día) con esto. Son los renglones
// tal cual, para que el número de cada casillero se pueda abrir hasta el remito.
// V1166: con clusters=<ids> trae además los de TODOS los clientes de esos clusters (los no
// borrados), sin el tope de 40: el mapa de precios por cluster es el grupo entero. Hasta 50 ids
// (CLUSTERS_MAX de sg_precios_clusters.js: no hay más clusters vivos que eso).
router.get('/datos', requireAuth, (req, res) => {
  try {
    const q = req.query || {};
    const claves = String(q.clientes || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40);
    const ids = [...new Set(String(q.clusters || '').split(',').map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0))].slice(0, 50);
    if (!claves.length && !ids.length) return res.json({ ok: true, data: [] });
    const quienes = [];
    const args = [];
    if (claves.length) { quienes.push('clave IN (' + claves.map(() => '?').join(',') + ')'); args.push(...claves); }
    if (ids.length) {
      quienes.push(`clave IN (SELECT cc.clave FROM sg_precios_cluster_clientes cc
          JOIN sg_precios_clusters c ON c.id = cc.cluster_id
         WHERE c.eliminado_en IS NULL AND c.id IN (${ids.map(() => '?').join(',')}))`);
      args.push(...ids);
    }
    const where = ['(' + quienes.join(' OR ') + ')'];
    if (q.desde) {
      if (!FECHA.test(String(q.desde))) return res.status(400).json({ ok: false, error: 'Fecha desde inválida' });
      where.push('fecha >= ?'); args.push(String(q.desde));
    }
    if (q.hasta) {
      if (!FECHA.test(String(q.hasta))) return res.status(400).json({ ok: false, error: 'Fecha hasta inválida' });
      where.push('fecha <= ?'); args.push(String(q.hasta));
    }
    // V1175: con el acuerdo comercial de cada cliente ya descontado: el mapa muestra lo que se cobra.
    // V1176: y con la equivalencia de cada producto aplicada (precio por el factor, bultos divididos).
    const data = prepararFilas(db, db.prepare(`
      SELECT id, cliente, clave, remito, fecha, partida, familia, producto, envase, cantidad, precio, total
        FROM sg_precios_remitos
       WHERE ${where.join(' AND ')}
       ORDER BY familia, producto, fecha, clave, remito`).all(...args));
    res.json({ ok: true, data });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── CUÁNTO SE VA A PISAR ───────────────────────────────────────────────────────
// Antes de guardar, la ventana muestra cuántos renglones de ese período ya estaban.
router.get('/existentes', requireAuth, (req, res) => {
  try {
    const { desde, hasta } = req.query || {};
    if (!FECHA.test(String(desde || '')) || !FECHA.test(String(hasta || ''))) {
      return res.status(400).json({ ok: false, error: 'Falta el período' });
    }
    const r = db.prepare(`
      SELECT COUNT(*) AS renglones, COUNT(DISTINCT clave || '|' || remito) AS remitos
        FROM sg_precios_remitos WHERE fecha BETWEEN ? AND ?`).get(desde, hasta);
    res.json({ ok: true, data: r });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── SUBIR EL EXCEL ─────────────────────────────────────────────────────────────
// Todo o nada: si un renglón no valida, no se escribe ninguno.
router.post('/carga', requireAuth, (req, res) => {
  try {
    const v = validarCargaPrecios(req.body);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const uid = usuarioId(req);
    const nombre = String((req.user && (req.user.nombre || req.user.usuario)) || '').slice(0, 120) || null;
    const insRen = db.prepare(`
      INSERT INTO sg_precios_remitos
        (carga_id, cliente, clave, remito, fecha, partida, descripcion, familia, producto, envase, cantidad, precio, total)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    const out = db.transaction(() => {
      const borrados = db.prepare(
        'DELETE FROM sg_precios_remitos WHERE fecha BETWEEN ? AND ?').run(v.desde, v.hasta).changes;
      const carga = db.prepare(`
        INSERT INTO sg_precios_cargas
          (desde, hasta, archivo, renglones, clientes, remitos, sin_precio, reemplazados, usuario_id, usuario_nombre, creado_en)
        VALUES (?,?,?,?,?,?,?,?,?,?, datetime('now','localtime'))`).run(v.desde, v.hasta, v.archivo || null, v.renglones.length,
        v.clientes, v.remitos, v.sin_precio, borrados, uid, nombre);
      const cid = Number(carga.lastInsertRowid);
      for (const r of v.renglones) {
        insRen.run(cid, r.cliente, r.clave, r.remito, r.fecha, r.partida || null, r.descripcion,
          r.familia, r.producto, r.envase || null, r.cantidad, r.precio, r.total);
      }
      return { carga_id: cid, borrados };
    })();
    res.json({ ok: true, data: {
      carga_id: out.carga_id, desde: v.desde, hasta: v.hasta, renglones: v.renglones.length,
      clientes: v.clientes, remitos: v.remitos, sin_precio: v.sin_precio, reemplazados: out.borrados,
    } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LOS CLIENTES QUE ESTE USUARIO COMPARA ──────────────────────────────────────
// Reemplaza la lista entera, en el orden en que se eligieron (es el orden de las columnas).
router.put('/seguidos', requireAuth, (req, res) => {
  try {
    const uid = usuarioId(req);
    if (!uid) return res.status(400).json({ ok: false, error: 'No se pudo identificar al usuario' });
    const lista = Array.isArray(req.body && req.body.claves) ? req.body.claves : null;
    if (!lista) return res.status(400).json({ ok: false, error: 'Falta la lista de clientes' });
    const claves = [...new Set(lista.map((c) => String(c == null ? '' : c).trim()).filter(Boolean))];
    if (claves.length > SEGUIDOS_MAX) {
      return res.status(400).json({ ok: false, error: `Se pueden comparar hasta ${SEGUIDOS_MAX} clientes a la vez` });
    }
    db.transaction(() => {
      db.prepare('DELETE FROM sg_precios_seguidos WHERE usuario_id = ?').run(uid);
      const ins = db.prepare('INSERT INTO sg_precios_seguidos (usuario_id, clave, orden) VALUES (?,?,?)');
      claves.forEach((c, i) => ins.run(uid, c, i));
    })();
    res.json({ ok: true, data: { seguidos: claves } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LO QUE ESTE USUARIO ESCONDIÓ DEL MAPA (V1161) ──────────────────────────────
// Pablo, 5/12/2026: «hay algunos productos que en principio no me interesan... sería bueno
// tener algo para esconderlos». Es de cada usuario, como los clientes: lo que uno esconde no
// desaparece de la pantalla del otro. Reemplaza la lista entera.
router.put('/ocultos', requireAuth, (req, res) => {
  try {
    const uid = usuarioId(req);
    if (!uid) return res.status(400).json({ ok: false, error: 'No se pudo identificar al usuario' });
    const lista = Array.isArray(req.body && req.body.claves) ? req.body.claves : null;
    if (!lista) return res.status(400).json({ ok: false, error: 'Falta la lista de productos' });
    const claves = [...new Set(lista.map((c) => String(c == null ? '' : c).trim()).filter(Boolean))];
    if (claves.some((c) => !c.startsWith('f|') || c.length > 400)) {
      return res.status(400).json({ ok: false, error: 'Hay un producto que no se reconoce' });
    }
    if (claves.length > OCULTOS_MAX) {
      return res.status(400).json({ ok: false, error: `Se pueden esconder hasta ${OCULTOS_MAX} productos` });
    }
    db.transaction(() => {
      db.prepare('DELETE FROM sg_precios_ocultos WHERE usuario_id = ?').run(uid);
      const ins = db.prepare('INSERT INTO sg_precios_ocultos (usuario_id, clave) VALUES (?,?)');
      claves.forEach((c) => ins.run(uid, c));
    })();
    res.json({ ok: true, data: { ocultos: claves } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

export { RENGLONES_MAX };
export default router;
