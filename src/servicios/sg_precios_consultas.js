// src/servicios/sg_precios_consultas.js
// ══ COMPARADOR DE PRECIOS · LO QUE ATIENDE LA RUTA DEL ANÁLISIS (V1165) ═════════════
//
// La ruta (rutas/sg_precios_analisis.js) es un cable: recibe el pedido y llama acá. Todo lo
// que decide —qué se lee de la base, qué opción vale, qué contesta— vive en estas funciones,
// que reciben el handle de la base. Así los tests las corren contra node:sqlite en memoria,
// tal cual, sin levantar Express.
//
// Cada una devuelve { status, body }: lo que la ruta manda.

import { correrHerramienta, herramienta, catalogo } from './sg_precios_herramientas.js';
import { crearTablasParametros, kgPorItem, guardarKg, mapaKg, leerCondiciones, guardarCondiciones, CAMPOS_CONDICION } from './sg_precios_parametros.js';
import { crearTablasMcba, estadoMcba, importarMcba, leerMcba } from './sg_mcba.js';
import { lunesDe } from './sg_precios.js';
import {
  crearTablasClusters, leerClusters, clientesParaClusters, crearCluster, renombrarCluster, borrarCluster,
  ponerCliente, sacarCliente,
} from './sg_precios_clusters.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ok = (data) => ({ status: 200, body: { ok: true, data } });
const mal = (status, error) => ({ status, body: { ok: false, error } });

export function crearTablasAnalisis(db) {
  crearTablasParametros(db);
  crearTablasMcba(db);
  crearTablasClusters(db);
}

function usuarioId(user) {
  const n = Number(user && user.id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Los renglones del período, en el orden en que entraron (el nombre del cliente que se
// muestra es el último).
export function leerFilas(db, { desde, hasta } = {}) {
  const where = [], args = [];
  if (desde) { where.push('fecha >= ?'); args.push(desde); }
  if (hasta) { where.push('fecha <= ?'); args.push(hasta); }
  return db.prepare(`SELECT cliente, clave, remito, fecha, partida, familia, producto, envase, cantidad, precio, total
      FROM sg_precios_remitos ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY fecha, id`).all(...args);
}

// Lo escondido: lo que mandó el panel (el que sólo puede ver también esconde, aunque no se le
// guarde), y si no mandó nada, lo guardado del usuario.
function ocultosDe(db, q, uid) {
  if (q.ocultos != null) return String(q.ocultos).split('\n').map((s) => s.trim()).filter((s) => s.startsWith('f|')).slice(0, 500);
  if (!uid) return [];
  return db.prepare('SELECT clave FROM sg_precios_ocultos WHERE usuario_id = ?').all(uid).map((r) => r.clave);
}

// ── EL PEDIDO ───────────────────────────────────────────────────────────────────────
export function leerPedido(q = {}) {
  const p = {};
  for (const k of ['desde', 'hasta']) {
    if (q[k] != null && q[k] !== '') {
      if (!FECHA.test(String(q[k]))) return { error: 'Fecha ' + k + ' inválida' };
      p[k] = String(q[k]);
    }
  }
  if (p.desde && p.hasta && p.desde > p.hasta) return { error: 'La fecha desde es posterior a la fecha hasta' };
  p.familia = String(q.familia || '').slice(0, 200);
  p.producto = p.familia ? String(q.producto || '').slice(0, 300) : '';
  p.momento = String(q.momento || '');
  p.base = String(q.base || '');
  p.minOtros = q.minOtros;
  p.seguidos = String(q.clientes || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40);
  // V1166: qué se compara (clientes o clusters), qué clusters están elegidos (ids, o 'sin' para
  // «Sin cluster»; sin ninguno, todos) y la base 'c:<id>' («Sólo los del cluster X»), que viaja en
  // `base` y la valida armarContexto contra los clusters que existen.
  p.unidad = q.unidad === 'clusters' ? 'clusters' : 'clientes';
  p.clustersSel = [...new Set(String(q.clusters || '').split(',').map((s) => s.trim())
    .filter((s) => s === 'sin' || /^[1-9]\d{0,9}$/.test(s)))].slice(0, 60);
  const ancho = Math.round(Number(q.ancho));
  p.ancho = Number.isFinite(ancho) ? Math.max(320, Math.min(1800, ancho)) : 900;
  return p;
}

export function atenderCatalogo() { return ok(catalogo()); }

// El Mercado Central se mira por SEMANA (de lunes a domingo). Si el período arranca un jueves, la
// primera semana saldría de jueves y viernes nomás: se lee desde el lunes de «desde» hasta el
// domingo de «hasta».
export function rangoMcba(p = {}) {
  const lunes = p.desde ? lunesDe(p.desde) : null;
  const ultimo = p.hasta ? lunesDe(p.hasta) : null;
  let domingo = null;
  if (ultimo) {
    const d = new Date(ultimo + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 6);
    domingo = d.toISOString().slice(0, 10);
  }
  return { desde: lunes || null, hasta: domingo };
}

export function atenderAnalisis(db, q = {}, user = null) {
  const h = herramienta(q.h);
  if (!h) return mal(400, 'No existe esa herramienta');
  const p = leerPedido(q);
  if (p.error) return mal(400, p.error);
  p.ocultos = ocultosDe(db, q, usuarioId(user));
  // Las herramientas que miden algo en el tiempo (la evolución, el crecimiento) necesitan el
  // período entero aunque se filtren fechas: lo piden con `necesita: ['todo']`.
  const nec = new Set(h.necesita || []);
  const filas = leerFilas(db, nec.has('todo') ? {} : { desde: p.desde, hasta: p.hasta });
  const fuentes = {};
  if (nec.has('kg')) fuentes.kg = mapaKg(db);
  if (nec.has('condiciones')) fuentes.condiciones = leerCondiciones(db);
  if (nec.has('mcba')) {
    fuentes.mcba = leerMcba(db, rangoMcba(p));
    fuentes.mcbaEstado = estadoMcba(db);
  }
  const pedido = { ...q, ...p };
  // Los clusters guardados: los usan «Comparar: Clusters», la base «Sólo los del cluster X» y la
  // ficha de un cluster. Son pocos renglones: se leen siempre.
  const clusters = leerClusters(db);
  if (clusters.error) return mal(500, clusters.error);
  const r = correrHerramienta(h.id, filas, pedido, { ancho: p.ancho, fuentes, clusters });
  if (r.error) return mal(400, r.error);
  return ok(r);
}

// ── LOS KILOS POR BULTO ─────────────────────────────────────────────────────────────
// Cada producto con su envase más usado, los bultos que se movieron, y sus kilos:
// cargados, leídos de la descripción, o que faltan.
export function atenderKg(db, q = {}) {
  const p = leerPedido(q);
  if (p.error) return mal(400, p.error);
  const filas = db.prepare(`SELECT familia, producto, envase, SUM(cantidad) AS q FROM sg_precios_remitos
      ${p.desde || p.hasta ? 'WHERE ' + [p.desde ? 'fecha >= ?' : '', p.hasta ? 'fecha <= ?' : ''].filter(Boolean).join(' AND ') : ''}
      GROUP BY familia, producto, envase`).all(...[p.desde, p.hasta].filter(Boolean));
  const por = new Map();
  for (const f of filas) {
    const item = f.familia + '|' + f.producto;
    if (!por.has(item)) por.set(item, { item, q: 0, envases: [] });
    const x = por.get(item);
    x.q += Number(f.q) || 0;
    x.envases.push({ envase: f.envase || '', q: Number(f.q) || 0 });
  }
  for (const x of por.values()) x.envases.sort((a, b) => b.q - a.q);
  const lista = kgPorItem(db, [...por.values()]).sort((a, b) => a.familia.localeCompare(b.familia) || (b.q - a.q));
  return ok({ productos: lista, faltan: lista.filter((x) => x.kg == null).length });
}
export function atenderGuardarKg(db, body = {}, user = null) {
  const r = guardarKg(db, body.items, usuarioId(user));
  if (r.error) return mal(400, r.error);
  return ok(r);
}

// ── LAS CONDICIONES DE CADA CLIENTE ─────────────────────────────────────────────────
export function atenderCondiciones(db) {
  const c = leerCondiciones(db);
  const clientes = db.prepare(`SELECT clave,
        (SELECT r2.cliente FROM sg_precios_remitos r2 WHERE r2.clave = r.clave ORDER BY r2.fecha DESC, r2.id DESC LIMIT 1) AS nombre,
        SUM(cantidad) AS bultos
      FROM sg_precios_remitos r GROUP BY clave ORDER BY bultos DESC`).all();
  return ok({
    campos: CAMPOS_CONDICION,
    tasa_mensual_pct: c.tasaMensualPct,
    clientes: clientes.map((k) => {
      const x = c.porCliente.get(k.clave) || {};
      const o = { clave: k.clave, nombre: k.nombre, bultos: Number(k.bultos) || 0, nota: x.nota || '' };
      for (const f of CAMPOS_CONDICION) o[f.id] = Number(x[f.id]) || 0;
      return o;
    }),
  });
}
export function atenderGuardarCondiciones(db, body = {}, user = null) {
  const r = guardarCondiciones(db, body, usuarioId(user));
  if (r.error) return mal(400, r.error);
  return ok(r);
}

// ── EL MERCADO CENTRAL ──────────────────────────────────────────────────────────────
export function atenderMcbaEstado(db) { return ok(estadoMcba(db)); }
export async function atenderMcbaImportar(db, body = {}, { fetchImpl, log } = {}) {
  const p = leerPedido(body);
  if (p.error) return mal(400, p.error);
  if (!p.desde || !p.hasta) return mal(400, 'Falta el período a traer');
  const r = await importarMcba(db, { desde: p.desde, hasta: p.hasta, fetchImpl, log });
  if (r && r.error) return mal(502, r.error);
  return ok(r);
}

// ── LOS CLUSTERS (V1166) ────────────────────────────────────────────────────────────
// Leer pide 'ver' (GET); crear, renombrar, borrar, poner y sacar un cliente piden 'operar'
// (POST / PUT, y ninguna dirección dice anular/borrar/eliminar/baja/desactivar ni usa DELETE:
// borrar un cluster es CONFIGURAR, no anular trabajo hecho). Cada cambio contesta con la lista
// entera, para que la pantalla se redibuje con lo que quedó guardado.
function listaClusters(db) {
  const clusters = leerClusters(db);
  if (clusters.error) return clusters;
  const clientes = clientesParaClusters(db);
  if (clientes.error) return clientes;
  return { clusters, clientes };
}
export function atenderClusters(db) {
  const l = listaClusters(db);
  return l.error ? mal(500, l.error) : ok(l);
}
function contestar(db, r) {
  if (r.error) return mal(r.noExiste ? 404 : 400, r.error);
  const l = listaClusters(db);
  if (l.error) return mal(500, l.error);
  const { noExiste, ...resto } = r;
  return ok({ ...resto, ...l });
}
export function atenderCrearCluster(db, body = {}, user = null) {
  return contestar(db, crearCluster(db, { nombre: body.nombre, claves: body.claves }, usuarioId(user)));
}
export function atenderRenombrarCluster(db, id, body = {}) {
  return contestar(db, renombrarCluster(db, id, body.nombre));
}
export function atenderBorrarCluster(db, id) {
  return contestar(db, borrarCluster(db, id));
}
export function atenderPonerCliente(db, id, body = {}) {
  return contestar(db, ponerCliente(db, id, body.clave));
}
export function atenderSacarCliente(db, id, body = {}) {
  return contestar(db, sacarCliente(db, id, body.clave));
}
