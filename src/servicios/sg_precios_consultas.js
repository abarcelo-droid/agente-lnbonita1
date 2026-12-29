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
import { crearTablasParametros, kgPorItem, guardarKg, mapaKg, leerCondiciones, guardarCondiciones, CAMPOS_CONDICION,
  acuerdosDe, guardarAcuerdo, prepararFilas, listaEquivalencias, guardarEquivalencia, equivalenciasDe, eqDe, factorEq,
  ajusteBultosPorCliente, bultosConEquivalencia } from './sg_precios_parametros.js';
import { crearTablasMcba, estadoMcba, importarMcba, leerMcba } from './sg_mcba.js';
import { lunesDe } from './sg_precios.js';
import {
  crearTablasClusters, leerClusters, clientesParaClusters, crearCluster, renombrarCluster, borrarCluster,
  ponerCliente, sacarCliente,
} from './sg_precios_clusters.js';
import {
  crearTablasArticulos, leerArticulos, leerArticulo, productosParaArticulos, crearArticulo, renombrarArticulo,
  borrarArticulo, ponerProducto, sacarProducto,
} from './sg_precios_articulos.js';
import { idArticuloPedido } from './sg_precios_analisis.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const ok = (data) => ({ status: 200, body: { ok: true, data } });
const mal = (status, error) => ({ status, body: { ok: false, error } });

export function crearTablasAnalisis(db) {
  crearTablasParametros(db);
  crearTablasMcba(db);
  crearTablasClusters(db);
  crearTablasArticulos(db);
}

function usuarioId(user) {
  const n = Number(user && user.id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// Los renglones del período, en el orden en que entraron (el nombre del cliente que se
// muestra es el último).
// articulo (V1167): el id de un grupo VIVO de «Artículos de interés»; trae sólo los renglones de
// sus productos, la misma pareja (familia, producto) letra por letra con que filtra armarContexto
// (que vuelve a filtrar igual). Así mirar un grupo chico no lee ni arma la temporada entera para
// tirar casi todo. Un grupo borrado no filtra: eso lo decide la que llama, que sabe si existe.
export function leerFilas(db, { desde, hasta, articulo } = {}) {
  const where = [], args = [];
  if (desde) { where.push('fecha >= ?'); args.push(desde); }
  if (hasta) { where.push('fecha <= ?'); args.push(hasta); }
  if (articulo) {
    where.push(`EXISTS (SELECT 1 FROM sg_precios_articulo_productos ap WHERE ap.articulo_id = ?
        AND ap.familia = sg_precios_remitos.familia AND ap.producto = sg_precios_remitos.producto)`);
    args.push(articulo);
  }
  // V1175: con el acuerdo comercial de cada cliente ya descontado: lo que se cobra.
  // V1176: y con la equivalencia de cada producto aplicada: el melón por unidad, por caja.
  return prepararFilas(db, db.prepare(`SELECT cliente, clave, remito, fecha, partida, familia, producto, envase, cantidad, precio, total
      FROM sg_precios_remitos ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY fecha, id`).all(...args));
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
  // V1167: el grupo de «Artículos de interés» que se mira (su id, como texto); vacío, todos los
  // productos. Lo valida armarContexto contra los grupos guardados: uno que no existe (lo borró
  // otro) no filtra, y la respuesta lo dice con articuloNoExiste.
  p.articulo = String(q.articulo == null ? '' : q.articulo).trim().slice(0, 20);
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
  // El grupo de «Artículos de interés» que se mira (V1167), si se pidió uno: se lee SÓLO ése, y si
  // está vivo, de la base vienen sólo los renglones de sus productos. Sin grupo pedido no se leen
  // los grupos: no hacen falta. Uno borrado (o un id que no es de nadie) llega como ninguno, y
  // armarContexto lo dice con articuloNoExiste sin filtrar nada.
  const artId = idArticuloPedido(p.articulo);
  const articulos = artId ? leerArticulo(db, artId) : [];
  if (articulos.error) return mal(500, articulos.error);
  // Las herramientas que miden algo en el tiempo (la evolución, el crecimiento) necesitan el
  // período entero aunque se filtren fechas: lo piden con `necesita: ['todo']`.
  const nec = new Set(h.necesita || []);
  const filas = leerFilas(db, { ...(nec.has('todo') ? {} : { desde: p.desde, hasta: p.hasta }),
    articulo: articulos.length ? artId : null });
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
  // Con &articulo=<id>, la cuenta mira sólo los productos de ese grupo (armarContexto, con el
  // grupo leído arriba).
  const r = correrHerramienta(h.id, filas, pedido, { ancho: p.ancho, fuentes, clusters, articulos });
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
    if (!por.has(item)) por.set(item, { item, familia: f.familia, producto: f.producto, q: 0, envases: [] });
    const x = por.get(item);
    x.q += Number(f.q) || 0;
    x.envases.push({ envase: f.envase || '', q: Number(f.q) || 0 });
  }
  for (const x of por.values()) x.envases.sort((a, b) => b.q - a.q);
  const lista = kgPorItem(db, [...por.values()]).sort((a, b) => a.familia.localeCompare(b.familia) || (b.q - a.q));
  // V1176: los kilos y los bultos de acá son los del REMITO (un melón, si se vende por unidad): es lo que dice la
  // descripción y lo que se carga. Un producto con equivalencia trae además cómo queda en el comparador: sus bultos
  // pasados (q_eq) y los kilos de ese bulto (kg_eq), que son los que el análisis usa contra el Mercado Central.
  // La equivalencia se busca con el texto de cada renglón, no partiendo el item (un producto puede traer una barra).
  const eqs = equivalenciasDe(db);
  if (eqs.size) {
    for (const x of lista) {
      const src = por.get(x.item);
      const e = src ? eqDe(eqs, src.familia, src.producto) : null;
      if (!e) continue;
      const k = factorEq(e.op, e.n);
      x.eq = { op: e.op, n: e.n };
      x.q_eq = Math.round(x.q / k * 1e6) / 1e6;
      x.kg_eq = x.kg != null ? Math.round(x.kg * k * 1e6) / 1e6 : null;
    }
  }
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
  // V1176: los bultos de cada cliente con la equivalencia de cada producto, como en el mapa.
  const clientes = bultosConEquivalencia(db.prepare(`SELECT clave,
        (SELECT r2.cliente FROM sg_precios_remitos r2 WHERE r2.clave = r.clave ORDER BY r2.fecha DESC, r2.id DESC LIMIT 1) AS nombre,
        SUM(cantidad) AS bultos
      FROM sg_precios_remitos r GROUP BY clave ORDER BY bultos DESC`).all(), ajusteBultosPorCliente(db));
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
  // V1175: el acuerdo comercial de cada cliente que tiene uno, para mostrarlo y cambiarlo en la ventana.
  return { clusters, clientes, acuerdos: Object.fromEntries(acuerdosDe(db)) };
}
export function atenderClusters(db) {
  const l = listaClusters(db);
  return l.error ? mal(500, l.error) : ok(l);
}
function contestar(db, r, lista = listaClusters) {
  if (r.error) return mal(r.noExiste ? 404 : 400, r.error);
  const l = lista(db);
  if (l.error) return mal(500, l.error);
  const { noExiste, ...resto } = r;
  return ok({ ...resto, ...l });
}
// V1175: el acuerdo comercial de un cliente, desde la ventana de clusters. Pide 'operar' (PUT).
export function atenderGuardarAcuerdo(db, body = {}, user = null) {
  return contestar(db, guardarAcuerdo(db, { clave: body.clave, pct: body.pct }, usuarioId(user)));
}

// ── LA EQUIVALENCIA DE CADA PRODUCTO (V1176) ────────────────────────────────────────
// Mirarlas es GET ('ver'). Ponerla, cambiarla o sacarla es UN PUT ('operar'), también sacarla —con n vacío—: un
// DELETE o una dirección que diga «borrar» exigirNivel la lee como ANULAR, y esto es configuración.
// Contesta la lista entera: la ventana la muestra abajo.
export function atenderEquivalencias(db) {
  return ok({ equivalencias: listaEquivalencias(db) });
}
export function atenderGuardarEquivalencia(db, body = {}, user = null) {
  const r = guardarEquivalencia(db, { familia: body.familia, producto: body.producto, op: body.op, n: body.n }, usuarioId(user));
  if (r.error) return mal(400, r.error);
  return ok({ ...r, equivalencias: listaEquivalencias(db) });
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

// ── LOS ARTÍCULOS DE INTERÉS (V1167) ────────────────────────────────────────────────
// Grupos de productos con nombre (sg_precios_articulos.js), con la misma forma que los clusters:
// leer pide 'ver' (GET); crear, renombrar, borrar, poner y sacar un producto piden 'operar' (POST /
// PUT, y ninguna dirección dice anular/borrar/eliminar/baja/desactivar ni usa DELETE). Cada cambio
// contesta con la lista entera —los grupos y los productos para armarlos—, para que la ventana se
// redibuje con lo que quedó guardado.
function listaArticulos(db) {
  const articulos = leerArticulos(db);
  if (articulos.error) return articulos;
  const productos = productosParaArticulos(db);
  if (productos.error) return productos;
  return { articulos, productos };
}
export function atenderArticulos(db) {
  const l = listaArticulos(db);
  return l.error ? mal(500, l.error) : ok(l);
}
export function atenderCrearArticulo(db, body = {}, user = null) {
  return contestar(db, crearArticulo(db, { nombre: body.nombre, productos: body.productos }, usuarioId(user)), listaArticulos);
}
export function atenderRenombrarArticulo(db, id, body = {}) {
  return contestar(db, renombrarArticulo(db, id, body.nombre), listaArticulos);
}
export function atenderBorrarArticulo(db, id) {
  return contestar(db, borrarArticulo(db, id), listaArticulos);
}
export function atenderPonerProducto(db, id, body = {}) {
  return contestar(db, ponerProducto(db, id, body.familia, body.producto), listaArticulos);
}
export function atenderSacarProducto(db, id, body = {}) {
  return contestar(db, sacarProducto(db, id, body.familia, body.producto), listaArticulos);
}
