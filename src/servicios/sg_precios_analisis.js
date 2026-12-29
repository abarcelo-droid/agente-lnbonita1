// src/servicios/sg_precios_analisis.js
// ══ COMPARADOR DE PRECIOS · ANÁLISIS DE CLIENTES: LA BASE (V1165) ═════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto. Evaluá herramientas que usen empresas que
// hacen consultoría en administración de la venta... y subilas todas, las quiero usar y
// después voy a decirte con cuál me quedo. A mí me sirve en principio una matriz con 4
// cuadrantes, los ejes son Volumen y precio, y ver dónde cae cada uno de los clientes».
//
// Acá vive lo que comparten TODAS las herramientas: cómo se lee un renglón, con quién se
// compara cada cliente, cuánto se puede confiar en la comparación, y el juego de piezas con
// que se dibujan los gráficos. Cada herramienta es un archivo aparte
// (sg_precios_h_<id>.js) y el catálogo que las junta es sg_precios_herramientas.js.
// Nada de esto toca la base: la ruta lee los renglones y se los pasa.
//
// ── LA REGLA DE ORO: LO MISMO CONTRA LO MISMO, EN EL MISMO MOMENTO ───────────────
// El promedio por bulto de un cliente NO se puede comparar con el de otro:
//   · MEZCLA. El que lleva la caja de 10 kg «paga más por bulto» que el que lleva la de 5,
//     y no paga mejor. Se compara PRODUCTO POR PRODUCTO (familia + producto, la misma
//     clave que el renglón del mapa).
//   · MOMENTO. La fruta vale el doble al principio de la temporada que en el pico. El que
//     compró en julio «paga más» que el que compró en diciembre, y no paga mejor. Se
//     compara en la MISMA SEMANA (o el mismo día, o el mismo mes: se elige).
//   · ENVASE. El mismo producto puede salir en cajas de distinto peso, y entonces «por bulto»
//     vale distinto. Adentro del producto se separa por envase: por los kilos que dice el
//     texto del envase («CAJA 10 KG» y «CAJA CARTON 10KG» son la misma caja) o, si no dice
//     kilos, por el texto mismo («JAULA», «BIN»).
// Esas cosas juntas son una CELDA: producto (y envase) × semana. Adentro de una celda el
// precio de un cliente sí se puede poner al lado del de otro.
//
// ── CONTRA QUIÉN: LOS DEMÁS, SIN ÉL MISMO ────────────────────────────────────────
// La referencia de un cliente en una celda es el precio promedio ponderado de los DEMÁS
// clientes en esa celda, sin contarlo a él. Si se lo contara, el cliente grande arrastraría
// el promedio hacia su propio precio y siempre parecería «en el promedio»: justo el que más
// importa quedaría escondido. (Los consultores lo llaman «leave-one-out».)
//
// ── EL ÍNDICE: CUÁNTO PAGÓ CONTRA LO QUE HABRÍAN PAGADO LOS DEMÁS POR LO MISMO ────
//   índice = Σ lo que pagó / Σ (precio de los demás × sus bultos) × 100
// sumado sobre las celdas en que hubo con quién compararlo. 100 = paga como los demás;
// 105 = paga 5% más; 93 = paga 7% menos. Y en plata: «plata de más o de menos» es
// Σ lo que pagó − Σ lo que habría pagado a precio de los demás. Es la canasta del
// cliente (sus productos, sus semanas, sus bultos) valuada a los dos precios.
//
// ── CUÁNTO CREERLE ───────────────────────────────────────────────────────────────
// Un cliente con 8 bultos comparables en 2 semanas no dice nada todavía. Cada índice va con
// su MARGEN: un intervalo del 95% («19 de cada 20 veces») que se arma así:
//   · se vuelven a sortear SEMANAS ENTERAS del cliente («bootstrap» por conglomerados): los
//     productos de una misma semana suben y bajan juntos (ese día se negoció todo junto), y
//     sortearlos sueltos daría un margen falsamente chico. Con menos de 3 semanas, celdas;
//   · y nunca queda más angosto que lo que la casualidad de TODA la cartera permite para esa
//     base (dispersion()): con 3 semanas que por casualidad se parecen, el sorteo solo no ve
//     variación y declararía firme lo que no lo es. Es el mismo criterio del embudo.
// Si el margen entero queda arriba de 100 (o abajo), la diferencia es FIRME; si cruza el 100,
// puede ser casualidad: se dibuja HUECO y se dice. El sorteo usa una semilla fija por
// cliente: el mismo dato da siempre el mismo margen.
// Al 95% y no al 90%: con 50 clientes, al 90% salen unas 5 diferencias «firmes» que son pura
// casualidad; al 95%, 2 o 3 (y el embudo marca además las del 99,8%).
//
// UN BULTO EN $0 ES MERCADERÍA SIN PRECIO TODAVÍA (consignación sin liquidar): cuenta en el
// VOLUMEN y queda afuera de todo precio, igual que en el mapa. Y si a un cliente le falta
// liquidar MÁS DE LA MITAD de lo que se llevó, su índice es PROVISORIO: lo que se liquida
// primero no tiene por qué parecerse a lo que falta (se dibuja hueco y se dice).

import { lunesDe } from './sg_precios.js';
import { kgDeTexto, factorEq } from './sg_precios_parametros.js';

export const MIN_BULTOS_COMPARABLES = 20;   // menos que esto, «poca base»
export const MIN_CELDAS = 3;                // menos celdas que esto, no hay margen posible
export const MIN_VENTANAS = 3;              // con menos semanas, el sorteo va por celdas
export const COBERTURA_MINIMA = 0.5;        // menos bultos con precio que esto: «provisorio»
export const REMUESTREOS = 400;
export const NIVEL_MARGEN = 0.95;
// El z de la normal para cada nivel que se usa (sin tablas externas).
const ZS = { 0.8: 1.2816, 0.9: 1.6449, 0.95: 1.96, 0.99: 2.5758, 0.998: 3.0902 };
export function zDe(nivel) { return ZS[nivel] || 1.96; }
// «19 de cada 20 veces»: el nivel dicho con palabras de todos los días.
export function nivelTxt(nivel = NIVEL_MARGEN) {
  return nivel === 0.95 ? '19 de cada 20 veces' : nivel === 0.9 ? '9 de cada 10 veces' : fmtPct(nivel * 100, 1) + ' de las veces';
}

export const MOMENTOS = [
  { v: 'dia', t: 'El mismo día' },
  { v: 'semana', t: 'La misma semana' },
  { v: 'mes', t: 'El mismo mes' },
  { v: 'periodo', t: 'Todo el período junto' },
];
export const BASES = [
  { v: 'todos', t: 'Todos los demás clientes' },
  { v: 'elegidos', t: 'Sólo los clientes elegidos' },
];

// ── QUÉ SE COMPARA: CLIENTES O CLUSTERS (V1166) ─────────────────────────────────────
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters y que queden guardados... cada
// cliente puede estar en más de un cluster... comparar clientes dentro de un cluster o comparar
// clusters entre sí».
// Un CLUSTER es un grupo de clientes con nombre (sg_precios_clusters.js lo guarda). Con
// «Comparar: Clusters», cada cluster es una UNIDAD que se compara como si fuera un cliente:
//   · LO SUYO son los renglones de sus clientes;
//   · LOS DEMÁS son los renglones de los clientes que NO están en él (y, con una base restringida,
//     que además están en la base). Un cliente que está en dos clusters cuenta en lo suyo de los
//     dos, pero en «los demás» cuenta UNA sola vez, y nunca un cluster se compara contra sí mismo;
//   · «Sin cluster» junta a los clientes que no están en ninguno (si hay alguno): así «los
//     supermercados contra el resto» sale armando un solo cluster.
// Las claves de las unidades son 'cl:<id>' y 'cl:sin'. No chocan con la de un cliente, que es
// todo mayúsculas, números y espacios (claveCliente en sg_precios.js).
export const UNIDADES = [
  { v: 'clientes', t: 'Clientes' },
  { v: 'clusters', t: 'Clusters' },
];
export const SIN_CLUSTER = 'cl:sin';
export const SIN_CLUSTER_TXT = 'Sin cluster';
export function claveCluster(id) { return 'cl:' + id; }
export function esClaveCluster(k) { return /^cl:(\d+|sin)$/.test(String(k)); }
// «Sólo los del cluster X»: la base de comparar clientes DENTRO de un cluster.
export function baseDeCluster(id) { return 'c:' + id; }
const BASE_CLUSTER = /^c:(\d+)$/;

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

// ══ FORMATO (es-AR, a mano: el mismo resultado con o sin ICU) ═════════════════════
export function fmtNum(v, dec = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  const s = Math.abs(n).toFixed(dec);
  const [ent, fr] = s.split('.');
  const conPuntos = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const neg = n < 0 && Number(s) !== 0;
  return (neg ? '-' : '') + conPuntos + (fr ? ',' + fr : '');
}
export function fmtPlata(v, dec = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return (n < 0 && Math.abs(n) >= 0.5 * Math.pow(10, -dec) ? '-' : '') + '$ ' + fmtNum(Math.abs(n), dec);
}
// Para los ejes y las fichas: «$ 850 mil», «$ 12,3 M».
export function fmtPlataCorta(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n), sg = n < 0 ? '-' : '';
  if (a >= 1e6) return sg + '$ ' + fmtNum(a / 1e6, a >= 1e8 ? 0 : 1) + ' M';
  if (a >= 1e4) return sg + '$ ' + fmtNum(a / 1e3, 0) + ' mil';
  return sg + '$ ' + fmtNum(a, 0);
}
// Con signo siempre: «+4,2%», «-7%». Recibe el porcentaje ya multiplicado por 100.
export function fmtPct(v, dec = 0, signo = false) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  const r = Number(n.toFixed(dec));
  return (signo && r > 0 ? '+' : '') + fmtNum(r, dec) + '%';
}
export function fmtIndice(v) { return Number.isFinite(Number(v)) ? fmtNum(v, 1) : '—'; }
export function fmtDia(f) {
  const m = FECHA.exec(String(f || ''));
  return m ? Number(f.slice(8, 10)) + '/' + Number(f.slice(5, 7)) : '—';
}
export function fmtFecha(f) {
  return FECHA.test(String(f || '')) ? fmtDia(f) + '/' + f.slice(0, 4) : '—';
}

// Todo texto que sale hacia el panel pasa por acá: el nombre de un cliente viene de un
// Excel y puede traer cualquier cosa.
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Para un atributo data-tip de varias líneas.
export function escTip(s) { return esc(s).replace(/\r?\n/g, '&#10;'); }

// ══ LOS RENGLONES ═════════════════════════════════════════════════════════════════
// Un renglón del informe, leído una sola vez y de una sola manera para todas las
// herramientas. Lo cobrado es el TOTAL del renglón si viene; si no, precio × bultos (la
// misma regla que el mapa del panel, cprSumar).
export function normalizarFila(r) {
  const q = Number(r && r.cantidad) || 0;
  const precio = Number(r && r.precio) || 0;
  const total = Number(r && r.total) || 0;
  const conPrecio = precio > 0 && q > 0;
  const familia = String((r && r.familia) || '');
  const producto = String((r && r.producto) || '');
  const envase = String((r && r.envase) || '');
  return {
    clave: String((r && r.clave) || ''),
    nombre: String((r && r.cliente) || (r && r.clave) || ''),
    remito: String((r && r.remito) || ''),
    fecha: String((r && r.fecha) || ''),
    // Recortada como al importar (sg_precios.js): « 123» y «123» son el mismo lote.
    partida: String((r && r.partida) || '').trim(),
    familia, producto, envase,
    item: familia + '|' + producto,
    env: envaseClave(envase),
    q,
    conPrecio,
    imp: conPrecio ? (total > 0 ? total : precio * q) : 0,
    precio,
    // V1176: la equivalencia del producto (aplicarEquivalencia ya pasó q y el precio a la unidad de comparar): por
    // cuánto se multiplicó el precio (1 sin equivalencia). Los kilos de un bulto del remito se multiplican por
    // eso (kgDeFila), y la cabeza de cada herramienta dice qué productos la tienen.
    eq: Number(r && r.eq_n) > 0 ? factorEq(r.eq_op, r.eq_n) : 1,
    eqOp: r && r.eq_op ? (r.eq_op === '/' ? '/' : 'x') : null,
    eqN: Number(r && r.eq_n) > 0 ? Number(r.eq_n) : null,
  };
}

// El envase como clave para comparar: los KILOS si el texto los dice («CAJA 10 KG», «CAJA
// CARTON 10KG» y «10 KILOS» son la misma caja), y si no, el texto sin signos ni espacios
// («JAULA», «BIN»). Sin envase, vacío: todo ese producto va junto.
const KG_ENVASE = /(\d+(?:[.,]\d+)?)\s*(?:KGS?|KILOS?|K)\b\.?/;
export function envaseClave(envase) {
  const s = String(envase || '').toUpperCase();
  const m = KG_ENVASE.exec(s);
  if (m) return Number(m[1].replace(',', '.')) + 'KG';
  return s.replace(/[^A-Z0-9Ñ]+/g, '');
}

export function ventanaDe(fecha, momento) {
  if (momento === 'dia') return fecha;
  if (momento === 'mes') return String(fecha).slice(0, 7);
  if (momento === 'periodo') return 'todo';
  return lunesGuardado(fecha);
}
// El lunes de una fecha se pide una vez por renglón y por herramienta (14.000 renglones en una
// temporada) y hay pocas fechas distintas: la cuenta se hace una vez por fecha.
const LUNES = new Map();
function lunesGuardado(fecha) {
  let l = LUNES.get(fecha);
  if (l === undefined) {
    l = lunesDe(fecha) || fecha;
    if (LUNES.size > 20000) LUNES.clear();
    LUNES.set(fecha, l);
  }
  return l;
}
export function ventanaTxt(v, momento) {
  if (momento === 'dia') return fmtFecha(v);
  if (momento === 'mes') {
    const M = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
      'octubre', 'noviembre', 'diciembre'];
    return (M[Number(String(v).slice(5, 7)) - 1] || v) + ' ' + String(v).slice(0, 4);
  }
  if (momento === 'periodo') return 'todo el período';
  const d = new Date(v + 'T00:00:00Z');
  if (isNaN(d)) return String(v);
  d.setUTCDate(d.getUTCDate() + 6);
  return 'semana del ' + fmtDia(v) + ' al ' + fmtDia(d.toISOString().slice(0, 10));
}
export function itemTxt(item) {
  const i = String(item).indexOf('|');
  return i < 0 ? String(item) : item.slice(0, i) + ' · ' + item.slice(i + 1);
}
// El mes de una semana: el de su JUEVES (la regla ISO). La semana del 30/11 al 6/12 tiene
// cuatro días de diciembre, así que es de diciembre. Recibe el lunes (ventanaDe 'semana').
export function mesDe(lunes) {
  const d = new Date(String(lunes) + 'T00:00:00Z');
  if (isNaN(d)) return String(lunes).slice(0, 7);
  d.setUTCDate(d.getUTCDate() + 3);
  return d.toISOString().slice(0, 7);
}
// Cómo se llama, en pantalla, una celda: «8 productos-semana comparados».
export function unidadCelda(momento, n = 2) {
  const u = { dia: 'producto-día', semana: 'producto-semana', mes: 'producto-mes', periodo: 'producto' }[momento] || 'producto-semana';
  return n === 1 ? u : u.replace(/^producto/, 'productos');
}

// ── EL CONTEXTO: lo que se está mirando ─────────────────────────────────────────────
// opc: { desde, hasta, familia, producto, ocultos[], seguidos[], soloElegidos, momento,
//        base, minOtros, unidad, clusters[], clustersSel[], articulo, articulos[] }
//   unidad: 'clientes' (de oficio) | 'clusters'. clusters: [{ id, nombre, claves[] }], los no
//   borrados (lo manda el servidor). clustersSel: los ids elegidos en pantalla ('sin' = «Sin
//   cluster»); sin ninguno válido, todos. base: 'todos' | 'elegidos' | 'c:<id>'.
// Con 'c:<id>' (sólo comparando clientes, y si el cluster existe) ctx.base queda 'elegidos' y los
// elegidos SON los clientes del cluster: toda herramienta que ya respeta «sólo los elegidos»
// compara adentro del cluster sin cambiar una línea. ctx.basePedida guarda el 'c:<id>'.
// Lo escondido no entra (la misma regla que el mapa: «esto no lo miro»). Las listas de
// familias y productos se arman ANTES de filtrar por familia, para poder cambiar de una a
// otra.
//
// LOS ARTÍCULOS DE INTERÉS (V1167). opc.articulos: los grupos de productos guardados
// ([{ id, nombre, productos: [{ familia, producto }] }], sin los borrados; lo manda el servidor,
// sg_precios_articulos.js). opc.articulo: el id del grupo que se mira (vacío: todos los productos).
// Con un grupo elegido entran SÓLO los renglones de sus productos, como si los demás no existieran:
// el corte va junto con lo escondido, ANTES de armar las listas de familias y productos (así la
// pantalla ofrece sólo las del grupo) y antes de los nombres y de «Sin cluster». El producto es la
// pareja (familia, producto) exacta del renglón (normalizarFila), la misma con que se guardó.
// ctx.articulo: null, o { id, nombre, productos: cuántos tiene el grupo, conRemitos: cuántos de
// ésos tienen renglones en lo que se mira (fechas, lo escondido, la familia y el producto) }.
// Un id que no es de ningún grupo vivo (lo borró otro) no filtra nada, y ctx.articuloNoExiste lo
// dice para que la pantalla avise y vuelva a «Todos los productos».
export function armarContexto(filasCrudas, opc = {}) {
  const ocultos = new Set((opc.ocultos || []).map(String));
  const artPedido = String(opc.articulo == null ? '' : opc.articulo).trim();
  const artId = idArticuloPedido(artPedido);
  const artSel = artId ? normalizarArticulos(opc.articulos).find((a) => a.id === artId) || null : null;
  const enGrupo = artSel ? artSel.enGrupo : null;
  const unidad = opc.unidad === 'clusters' ? 'clusters' : 'clientes';
  const clusters = normalizarClusters(opc.clusters);
  const clusterPorId = new Map(clusters.map((c) => [String(c.id), c]));
  const momento = MOMENTOS.some((m) => m.v === opc.momento) ? opc.momento : 'semana';
  let base = BASES.some((b) => b.v === opc.base) ? opc.base : 'todos';
  // «Sólo los del cluster X» (base 'c:<id>'): funciona como «sólo los elegidos», con los clientes
  // del cluster como elegidos. Sólo comparando clientes, y si el cluster existe; si no, contra todos.
  const mBase = BASE_CLUSTER.exec(String(opc.base || ''));
  const baseCluster = mBase && unidad === 'clientes' && clusterPorId.has(mBase[1]) ? clusterPorId.get(mBase[1]) : null;
  if (baseCluster) base = 'elegidos';
  const seguidos0 = baseCluster ? baseCluster.claves : [...new Set((opc.seguidos || []).map(String).filter(Boolean))];
  const segSet = new Set(seguidos0);
  const minOtros = Math.max(1, Math.min(10, Math.floor(Number(opc.minOtros) || 1)));
  const nombres = new Map(), ultimaVez = new Map();
  const fam = new Map(), prod = new Map(), eqVistas = new Map();
  const filas = [];
  let desde = null, hasta = null;
  for (const r0 of filasCrudas || []) {
    const r = normalizarFila(r0);
    if (!r.clave || !FECHA.test(r.fecha)) continue;
    if (opc.desde && r.fecha < opc.desde) continue;
    if (opc.hasta && r.fecha > opc.hasta) continue;
    if (ocultos.has('f|' + r.familia) || ocultos.has('f|' + r.familia + '|' + r.producto)) continue;
    if (enGrupo) {
      const ps = enGrupo.get(r.familia);
      if (!ps || !ps.has(r.producto)) continue;
    }
    // El nombre que se muestra es el ÚLTIMO con que vino escrito (como en el resto del comparador).
    if (!ultimaVez.has(r.clave) || r.fecha >= ultimaVez.get(r.clave)) {
      ultimaVez.set(r.clave, r.fecha); nombres.set(r.clave, r.nombre);
    }
    fam.set(r.familia, (fam.get(r.familia) || 0) + r.q);
    // V1176: los productos con equivalencia de lo que se mira (sin lo escondido, adentro del grupo), de todas las
    // familias: la pantalla dice cuáles son y los marca en el desplegable de productos.
    if (r.eqOp && !eqVistas.has(r.item)) eqVistas.set(r.item, { familia: r.familia, producto: r.producto, op: r.eqOp, n: r.eqN });
    if (opc.familia && r.familia !== opc.familia) continue;
    prod.set(r.producto, (prod.get(r.producto) || 0) + r.q);
    if (opc.producto && r.producto !== opc.producto) continue;
    filas.push(r);
    if (!desde || r.fecha < desde) desde = r.fecha;
    if (!hasta || r.fecha > hasta) hasta = r.fecha;
  }
  // V1176: los bultos, cerrados: a igual volumen redondo decide el nombre, no el resto de la EQ.
  const lista = (m) => [...m.entries()].map(([v, n]) => [v, cerrarSuma(n)]).sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
    .map(([v, n]) => ({ v, n }));
  // El grupo que se mira: cuántos productos tiene y cuántos aparecen en lo que se mira.
  let articulo = null;
  if (artSel) {
    const vistos = new Map();
    for (const r of filas) {
      if (!vistos.has(r.familia)) vistos.set(r.familia, new Set());
      vistos.get(r.familia).add(r.producto);
    }
    let conRemitos = 0;
    for (const ps of vistos.values()) conRemitos += ps.size;
    articulo = { id: artSel.id, nombre: artSel.nombre, productos: artSel.n, conRemitos };
  }
  const raros = opc.raros === 'dejar' ? [] : apartarRaros(filas);
  const nombreCliente = (k) => nombres.get(k) || k;

  // ── LAS UNIDADES ──────────────────────────────────────────────────────────────────
  // De qué clusters es cada cliente (en el orden de los clusters), y quiénes no son de ninguno.
  const deCliente = new Map();
  for (const c of clusters) for (const k of c.claves) {
    if (!deCliente.has(k)) deCliente.set(k, []);
    deCliente.get(k).push(c.clave);
  }
  const sinCluster = new Set([...nombres.keys()].filter((k) => !deCliente.has(k)));
  // CON CLUSTERS ENTRAN SÓLO LOS ELEGIDOS (V1168). Pablo, 13/12/2026: «saqué unos cluster arriba pero
  // no me los saca del gráfico de abajo». Hasta la V1167 entraban todos y los elegidos iban con su
  // nombre, como con los clientes; ahora el que se saca no es una unidad: no se dibuja ni se cuenta.
  // Sus clientes SIGUEN en la base (enBase mira al cliente, no a la unidad): con «Contra: todos los
  // demás», cada cluster se compara contra todos los clientes de afuera de él, también los de un
  // cluster sacado o sin cluster; así lo de los que quedan no cambia por sacar a otro. Sin ninguno
  // válido, todos (lo de oficio). opc.incluir: una unidad que entra aunque no esté elegida (la ficha
  // de un cluster, que se abre por su clave).
  // sel: las unidades que se miran. selBase: los clusters ELEGIDOS, cuyos clientes son la base de
  // «Contra: sólo los clusters elegidos»; el incluido para su ficha no la agranda (lo de los demás
  // es lo mismo, pero el total de la base no tiene por qué cambiar por abrir una ficha).
  // «Sin cluster» pedido vale aunque en lo que se mira no haya clientes sueltos: entonces es una
  // unidad sin remitos, como un cluster elegido sin remitos en estas fechas. Si se validara contra
  // los renglones, pedir sólo «Sin cluster» caería en «ninguno válido» y volverían todos los
  // clusters sacados. La caída a todos queda para cuando no llega ningún id que exista (un cluster
  // borrado por otro, o la pantalla vieja).
  let sel = null, selBase = null, todas = null;
  if (unidad === 'clusters') {
    const pedidos = Array.isArray(opc.clustersSel) ? opc.clustersSel.map((x) => String(x).trim()) : [];
    const validos = new Set(pedidos.map((x) => (x === 'sin' || x === SIN_CLUSTER ? SIN_CLUSTER : clusterPorId.has(x) ? claveCluster(x) : null))
      .filter(Boolean));
    todas = clusters.map((c) => c.clave).concat(sinCluster.size || validos.has(SIN_CLUSTER) ? [SIN_CLUSTER] : []);
    selBase = validos.size ? validos : new Set(todas);
    sel = new Set(selBase);
    const incluir = String(opc.incluir == null ? '' : opc.incluir);
    if (incluir && (todas.includes(incluir) || incluir === SIN_CLUSTER)) {
      if (!todas.includes(incluir)) todas.push(incluir);
      sel.add(incluir);
    }
  }
  const unidades = unidad === 'clusters' ? todas.filter((u) => sel.has(u)) : null;
  // Lo que se sacó arriba (V1168): las unidades que podían mirarse y no se eligieron. «Sin cluster»
  // cuenta si tiene clientes en lo que se mira. Las herramientas lo usan para decir «elegí más
  // arriba» en vez de «armá otro cluster», y para la frase de la base restringida (avisoBase).
  const sacados = unidad === 'clusters' ? todas.filter((u) => !sel.has(u) && (u !== SIN_CLUSTER || sinCluster.size)) : [];
  const miembrosDe = new Map(clusters.map((c) => [c.clave, new Set(c.claves)]));
  miembrosDe.set(SIN_CLUSTER, sinCluster);
  const miembros = (u) => miembrosDe.get(u) || new Set([u]);
  // A qué unidades suma un renglón: sus clusters ELEGIDOS. El de un cliente que sólo está en clusters
  // sacados no suma a ninguna ([]), y tampoco es «Sin cluster»: tiene cluster, pero no se mira.
  const deClienteSel = new Map();
  if (unidad === 'clusters') for (const [k, us] of deCliente) deClienteSel.set(k, us.filter((u) => sel.has(u)));
  const SOLO_SIN = unidad === 'clusters' && sel.has(SIN_CLUSTER) ? [SIN_CLUSTER] : [];
  const unidadesDe = unidad === 'clusters' ? (k) => deClienteSel.get(k) || SOLO_SIN : (k) => [k];
  // ¿El cliente es parte de LO QUE SE MIRA (suma a alguna unidad)? Con clientes, siempre. Con
  // clusters, no el que sólo está en clusters sacados: sigue en la base (con «Contra: todos» es de
  // los de afuera de cada uno), pero no es de lo que se mira. Para los totales que describen lo
  // mirado («bultos comparados, el X% de lo remitido», las columnas de una tabla, los lotes):
  // contarlo ahí haría parecer que lo mirado tiene bultos que no encontraron con quién compararse.
  const enUnidad = unidad === 'clusters' ? (k) => unidadesDe(k).length > 0 : () => true;
  const nombre = (u) => {
    if (u === SIN_CLUSTER) return SIN_CLUSTER_TXT;
    const m = /^cl:(\d+)$/.exec(String(u));
    if (m && clusterPorId.has(m[1])) return clusterPorId.get(m[1]).nombre;
    return nombreCliente(u);
  };

  // ── LOS ELEGIDOS Y LA BASE ────────────────────────────────────────────────────────
  // Con clientes: los elegidos son los de la pantalla, o los del cluster de «Sólo los del cluster X».
  // Con clusters: los clusters elegidos (por defecto todos, «Sin cluster» incluido), que son las
  // unidades (V1168: el resto no entra), y la base restringida son los clientes de esos clusters.
  let seguidos, esSeguido, enElegidos;
  let esElegido;
  if (unidad === 'clusters') {
    seguidos = unidades;
    esSeguido = (u) => sel.has(u);
    // Elegido de verdad (arriba): el incluido para su ficha se mira, pero no está elegido. Es lo que
    // decide si se lo compara con «Contra: sólo los clusters elegidos».
    esElegido = (u) => selBase.has(u);
    enElegidos = (k) => (deCliente.get(k) || [SIN_CLUSTER]).some((u) => selBase.has(u));
  } else {
    seguidos = seguidos0;
    esSeguido = (k) => segSet.has(k);
    esElegido = esSeguido;
    enElegidos = esSeguido;
  }
  const enBase = base === 'todos' ? () => true : enElegidos;
  const baseTxt = base === 'todos' ? 'todos los demás'
    : baseCluster ? 'los del cluster «' + baseCluster.nombre + '»'
      : unidad === 'clusters' ? 'los clusters elegidos' : 'los elegidos';
  const ningunOtroTxt = unidad === 'clusters'
    ? (base === 'todos' ? 'nadie de afuera del cluster' : 'nadie de los otros clusters elegidos')
    : (base === 'todos' ? 'nadie más' : baseCluster ? 'ningún otro del cluster «' + baseCluster.nombre + '»' : 'ningún otro elegido');
  const unidadTxt = (n = 2) => (unidad === 'clusters' ? (n === 1 ? 'cluster' : 'clusters') : (n === 1 ? 'cliente' : 'clientes'));
  const comparten = (u1, u2) => {
    const a = miembros(u1), b = miembros(u2);
    return new Set([...a].filter((k) => b.has(k)));
  };
  const basePedida = baseCluster ? baseDeCluster(baseCluster.id) : base;
  // La base restringida con clusters sacados (V1168). Antes la decía cada herramienta al contar
  // «N clusters no elegidos»; ahora no quedan unidades sin elegir, así que la frase sale de acá y la
  // herramienta la pone en sus avisos. Sin clusters sacados, o con «Contra: todos», vacía.
  const avisoBase = unidad === 'clusters' && base !== 'todos' && sacados.length
    ? 'Se compara **sólo entre los clusters elegidos**: cada uno contra los clientes de los otros clusters elegidos. Un cliente que no está en ninguno de los elegidos no entra en la comparación.'
    : '';
  // «Los otros» de la base, para un texto como «… que los otros elegidos» (el pedido de evolución y
  // corredor, que se lo armaban cada una).
  const otrosTxt = unidad === 'clusters'
    ? (base === 'todos' ? 'los clientes de afuera del cluster' : 'los clientes de los otros clusters elegidos')
    : (base === 'todos' ? 'los demás' : baseCluster ? 'los otros del cluster «' + baseCluster.nombre + '»' : 'los otros elegidos');
  // Los clientes CON RENGLONES en lo que se mira que están en dos o más de las unidades de la lista
  // (el doble for con comparten() que tenía cada herramienta). Con clientes, vacío.
  const conFilas = new Set(filas.map((r) => r.clave));
  const compartidosEntre = (us) => {
    const veces = new Map();
    for (const u of new Set(us || [])) {
      for (const k of miembros(u)) if (conFilas.has(k)) veces.set(k, (veces.get(k) || 0) + 1);
    }
    return new Set([...veces].filter(([, n]) => n > 1).map(([k]) => k));
  };
  // Con clusters: cuántos clientes con renglones están en más de uno de los clusters que se miran (para
  // la nota «N clientes están en más de un cluster»). Con clientes, 0.
  const compartidos = unidad === 'clusters' ? [...conFilas].filter((k) => unidadesDe(k).length > 1).length : 0;
  // Con clusters, ¿están elegidos todos los que se miran? Desde la V1168 siempre: las unidades SON los
  // elegidos, así que «elegido» no distingue a nadie: no se marca ninguno en negrita ni entra «por
  // elegido». Con clientes, false.
  const todosElegidos = unidad === 'clusters' && seguidos.length === unidades.length;

  const ctx = {
    filas,
    raros,
    opc: { ...opc, momento, base, minOtros, seguidos, unidad, basePedida },
    momento, base, minOtros,
    desde, hasta,
    familias: lista(fam),
    productos: opc.familia ? lista(prod) : [],
    eqs: [...eqVistas.values()].sort((a, b) => (a.familia < b.familia ? -1 : a.familia > b.familia ? 1 : 0)
      || (a.producto < b.producto ? -1 : a.producto > b.producto ? 1 : 0)),
    seguidos,
    esSeguido,
    nombre,
    nombreCliente,
    fuentes: opc.fuentes || {},
    // Las unidades (ver UNIDADES y el contrato en AN/specs/CLUSTERS_BASE.md).
    unidad, unidades, clusters, baseCluster, basePedida,
    baseRestringida: base !== 'todos',
    unidadesDe, miembros, enBase, comparten, compartidosEntre, compartidos, todosElegidos,
    // V1168: lo que se sacó arriba, si un cliente es de lo que se mira, y si una unidad está elegida
    // de verdad (la ficha suma la suya sin elegirla). Ver arriba.
    sacados, enUnidad, esElegido, avisoBase,
    baseTxt, ningunOtroTxt, otrosTxt, unidadTxt,
    // El grupo de «Artículos de interés» que se mira (V1167; ver arriba).
    articulo, articuloNoExiste: artPedido !== '' && !artSel,
    _enElegidos: enElegidos,
    _cache: new Map(),
  };
  // La misma mirada, de a un cliente: para el piso de la casualidad con clusters (comparables) y
  // para la herramienta que quiera medir algo «de los clientes» adentro de los clusters. La base
  // restringida sigue siendo la misma: los clientes de los clusters elegidos.
  ctx.comoClientes = () => (unidad === 'clientes' ? ctx : memo(ctx, 'comoClientes', () => {
    const cc = {
      ...ctx,
      opc: { ...ctx.opc, unidad: 'clientes' },
      unidad: 'clientes', unidades: null,
      seguidos: [...nombres.keys()].filter(enElegidos),
      esSeguido: enElegidos,
      esElegido: enElegidos,
      nombre: nombreCliente,
      unidadesDe: (k) => [k],
      miembros: (k) => new Set([k]),
      baseTxt: base === 'todos' ? baseTxt : 'los clientes de los clusters elegidos',
      ningunOtroTxt: base === 'todos' ? 'nadie más' : 'ningún otro cliente de los clusters elegidos',
      otrosTxt: base === 'todos' ? 'los demás' : 'los otros clientes de los clusters elegidos',
      unidadTxt: (n = 2) => (n === 1 ? 'cliente' : 'clientes'),
      comparten: (a, b) => new Set(a === b ? [a] : []),
      compartidosEntre: () => new Set(),
      compartidos: 0,
      _cache: new Map(),
    };
    cc.comoClientes = () => cc;
    return cc;
  }));
  // La misma mirada con TODOS los clusters como unidades, los elegidos y los sacados arriba (V1168):
  // lo que era la mirada hasta la V1167, con todos elegidos. Es para medir la casualidad de la
  // cartera con «Contra: todos los demás clientes»: sacar un cluster no cambia contra quién se
  // compara cada uno de los que quedan, y tampoco tiene que cambiarles el margen de error (ver
  // comparables()). Cada cliente suma a todos sus clusters, y el que no está en ninguno, a «Sin
  // cluster». La base y lo elegido de verdad (esSeguido, para «Contra: sólo los clusters elegidos»)
  // son los mismos. Con su propio _cache: lo guardado en ctx es de las unidades elegidas. Con
  // clientes, o sin nada sacado, el mismo ctx.
  ctx.conTodas = () => (unidad !== 'clusters' || !sacados.length ? ctx : memo(ctx, 'conTodas', () => {
    const us = clusters.map((c) => c.clave).concat(sinCluster.size ? [SIN_CLUSTER] : []);
    const deTodos = (k) => deCliente.get(k) || [SIN_CLUSTER];
    const ct = {
      ...ctx,
      opc: { ...ctx.opc, seguidos: us.filter((u) => selBase.has(u)) },
      unidades: us,
      seguidos: us.filter((u) => selBase.has(u)),
      esSeguido: (u) => selBase.has(u),
      esElegido: (u) => selBase.has(u),
      unidadesDe: deTodos,
      enUnidad: () => true,
      sacados: [],
      avisoBase: '',
      compartidos: [...conFilas].filter((k) => deTodos(k).length > 1).length,
      _cache: new Map(),
    };
    ct.todosElegidos = ct.seguidos.length === us.length;
    ct.conTodas = () => ct;
    return ct;
  }));
  return ctx;
}

// Los clusters que manda el servidor ([{ id, nombre, claves }]), limpios: id entero positivo,
// sin repetidos; las claves como texto y sin repetir.
function normalizarClusters(lista) {
  const out = [], vistos = new Set();
  for (const c of Array.isArray(lista) ? lista : []) {
    const id = Number(c && c.id);
    if (!Number.isInteger(id) || id <= 0 || vistos.has(id)) continue;
    vistos.add(id);
    const claves = [...new Set((Array.isArray(c.claves) ? c.claves : []).map((k) => String(k)).filter(Boolean))];
    out.push({ id, clave: claveCluster(id), nombre: String((c && c.nombre) || ('Cluster ' + id)), claves });
  }
  return out;
}

// El id del grupo de «Artículos de interés» pedido (&articulo=<id>): un número entero positivo, o
// null si no se pidió ninguno o lo que vino no es un id. Es UNA regla para los dos que leen el
// pedido: armarContexto y la ruta (sg_precios_consultas.js, que con un grupo trae de la base sólo
// los renglones de sus productos). Si leyeran distinto, una filtraría por un grupo y la otra diría
// que ese grupo no existe.
export function idArticuloPedido(v) {
  const s = String(v == null ? '' : v).trim();
  return /^\d{1,12}$/.test(s) && Number(s) > 0 ? Number(s) : null;
}

// Los grupos de «Artículos de interés» que manda el servidor ([{ id, nombre, productos }]), limpios:
// id entero positivo, sin repetidos. Cada producto queda como familia → productos, con el texto
// leído igual que en normalizarFila (así la pareja de un grupo y la de un renglón son la misma), y
// `n` cuenta los distintos.
function normalizarArticulos(lista) {
  const out = [], vistos = new Set();
  for (const a of Array.isArray(lista) ? lista : []) {
    const id = Number(a && a.id);
    if (!Number.isInteger(id) || id <= 0 || vistos.has(id)) continue;
    vistos.add(id);
    const enGrupo = new Map();
    let n = 0;
    for (const p of Array.isArray(a.productos) ? a.productos : []) {
      const familia = String((p && p.familia) || ''), producto = String((p && p.producto) || '');
      if (!familia && !producto) continue;
      if (!enGrupo.has(familia)) enGrupo.set(familia, new Set());
      const ps = enGrupo.get(familia);
      if (!ps.has(producto)) { ps.add(producto); n++; }
    }
    out.push({ id, nombre: String((a && a.nombre) || ('Grupo ' + id)), enGrupo, n });
  }
  return out;
}

// ── LOS PRECIOS RAROS ───────────────────────────────────────────────────────────────
// Un 45.000 cargado como 450.000 le arruina el índice a un cliente entero. La regla es una que
// se puede explicar en una línea: UN PRECIO QUE ES MÁS DEL TRIPLE, O MENOS DE UN TERCIO, DE LO
// QUE SE PAGÓ POR LO MISMO ESA SEMANA (la mediana de los renglones con precio de ese producto,
// en ese envase, esa semana) queda AFUERA DEL PRECIO: casi seguro es un error de carga. Sigue
// contando en el volumen —la mercadería salió— y se avisa cuántos se apartaron.
// Se mira SIEMPRE por semana, aunque se compare por mes o por período: la estación mueve los
// precios mucho más que eso entre julio y diciembre, y no es un error.
// Hacen falta al menos tres renglones con precio para tener con qué medir. Y la mediana es la
// del GRUPO ENTERO, con el renglón adentro: con la de «los otros», tres renglones como 100, 102
// y 1.100 se llevaban puestos a los dos buenos (para el de 100, la mediana de los otros dos
// es 601, y 100 es menos de un tercio de eso). La del grupo es 102, y sólo el 1.100 queda afuera.
export const RARO_VECES = 3;
export function apartarRaros(filas) {
  const por = new Map();
  for (const r of filas) {
    if (!r.conPrecio) continue;
    const k = r.item + '|' + r.env + '|' + lunesGuardado(r.fecha);
    if (!por.has(k)) por.set(k, []);
    por.get(k).push(r);
  }
  const fuera = [];
  for (const rs of por.values()) {
    if (rs.length < 3) continue;
    const med = mediana(rs.map((x) => x.imp / x.q));
    for (const r of rs) {
      const p = r.imp / r.q;
      // V1176: el justo queda adentro, con un margen relativo: con la EQ, el precio por bulto pasado (lo cobrado dividido por
      // cantidad / k) cae un pelo arriba del triple o abajo del tercio según cómo se partieron los remitos.
      if (med > 0 && (p > med * RARO_VECES * (1 + 1e-12) || p < med / RARO_VECES * (1 - 1e-12))) fuera.push({ r, med, p });
    }
  }
  for (const { r, med, p } of fuera) {
    r.raro = { precio: p, mediana: med };
    r.conPrecio = false;
    r.imp = 0;
  }
  return fuera.map(({ r }) => r);
}

function memo(ctx, clave, fn) {
  if (!ctx._cache.has(clave)) ctx._cache.set(clave, fn());
  return ctx._cache.get(clave);
}

// ── LO QUE VALE UN BULTO ESA SEMANA (para medir el VOLUMEN en plata) ─────────────────
// Un bin de sandía y una caja de damasco no se suman como «2 bultos». Para comparar tamaños
// entre familias, cada bulto se valúa a lo que se pagó POR LO MISMO ESA SEMANA (producto,
// envase y semana; todos los clientes, él incluido): es el «volumen valorizado». Así la
// consignación sin precio pesa lo que vale, y el tamaño no depende de cuánto pagó el propio
// cliente (si se usara lo cobrado, el que paga más «sería más grande»).
// Si esa semana nadie tiene precio, se usa el del producto y envase en todo lo mirado; si
// tampoco, el del producto; si tampoco, ese bulto no se puede valuar y se cuenta aparte.
export function valorDeBulto(ctx) {
  return memo(ctx, 'valorDeBulto', () => {
    const sem = new Map(), env = new Map(), item = new Map();
    const sumar1 = (m, k, r) => { const x = m.get(k) || { imp: 0, q: 0 }; x.imp += r.imp; x.q += r.q; m.set(k, x); };
    for (const r of ctx.filas) {
      if (!r.conPrecio) continue;
      sumar1(sem, r.item + '|' + r.env + '|' + ventanaDe(r.fecha, 'semana'), r);
      sumar1(env, r.item + '|' + r.env, r);
      sumar1(item, r.item, r);
    }
    const p = (x) => (x && x.q > 0 ? x.imp / x.q : null);
    return (r) => p(sem.get(r.item + '|' + r.env + '|' + ventanaDe(r.fecha, 'semana'))) ?? p(env.get(r.item + '|' + r.env)) ?? p(item.get(r.item));
  });
}

// ── CADA CLIENTE: su volumen, lo que pagó, cuándo y cuánto viene ────────────────────
//   q: bultos remitidos (con precio, sin precio y raros) · qP: con precio · qSin: sin precio
//   qRaro: con un precio raro (afuera del precio) · imp: lo cobrado · vv: volumen valorizado
//   qSinValor: bultos que no se pudieron valuar · cobPrecio: qP / q, la parte con un precio que sirve
//   (lo sin liquidar y lo raro, no: con la mayoría afuera, el índice se apoya en una parte chica)
// Con «Comparar: Clusters» es lo mismo POR UNIDAD: lo de cada cluster es la suma de sus clientes
// (un cliente que está en dos clusters suma en los dos), con `nClientes` (cuántos de sus clientes
// tienen renglones en lo que se mira). Las claves son las de la unidad ('cl:3', 'cl:sin').
export function porCliente(ctx) {
  return memo(ctx, 'porCliente', () => {
    const m = new Map();
    const valor = valorDeBulto(ctx);
    const kgDe = kgDeFila(ctx);
    const porUnidades = ctx.unidad === 'clusters';
    const sumarA = (u, r, v, kg) => {
      let c = m.get(u);
      if (!c) {
        c = { clave: u, nombre: ctx.nombre(u), q: 0, qP: 0, qSin: 0, qRaro: 0, imp: 0, vv: 0, qSinValor: 0,
          kg: 0, qSinKg: 0, _rem: new Set(), _dias: new Set(), _items: new Set(), primero: r.fecha, ultimo: r.fecha };
        if (porUnidades) c._cli = new Set();
        m.set(u, c);
      }
      c.q += r.q;
      if (r.conPrecio) { c.qP += r.q; c.imp += r.imp; } else if (r.raro) c.qRaro += r.q; else c.qSin += r.q;
      if (v != null) c.vv += r.q * v; else c.qSinValor += r.q;
      if (kg != null) c.kg += r.q * kg; else c.qSinKg += r.q;
      // Un remito es del cliente: con clusters, dos clientes con el mismo número son dos remitos.
      c._rem.add(porUnidades ? r.clave + '|' + r.remito : r.remito); c._dias.add(r.fecha); c._items.add(r.item);
      if (porUnidades) c._cli.add(r.clave);
      if (r.fecha < c.primero) c.primero = r.fecha;
      if (r.fecha > c.ultimo) c.ultimo = r.fecha;
    };
    for (const r of ctx.filas) {
      const v = valor(r), kg = kgDe(r);
      if (!porUnidades) sumarA(r.clave, r, v, kg);
      else for (const u of ctx.unidadesDe(r.clave)) sumarA(u, r, v, kg);
    }
    for (const c of m.values()) {
      c.remitos = c._rem.size; c.dias = c._dias.size; c.items = c._items.size;
      c.precioMedio = c.qP > 0 ? c.imp / c.qP : null;
      cerrarSumas(c);
      c.cobPrecio = c.q > 0 ? aRedondo(c.qP / c.q) : 0;
      if (porUnidades) { c.nClientes = c._cli.size; delete c._cli; }
      delete c._rem; delete c._dias; delete c._items;
    }
    return m;
  });
}
// El mismo, con el nombre que corresponde cuando se habla de unidades.
export const porUnidad = porCliente;

// ── LOS KILOS DE UN RENGLÓN ─────────────────────────────────────────────────────────
// Para medir el volumen en kilos, o para ponerse al lado del Mercado Central (que publica por
// kilo). Manda lo cargado a mano para el producto en la ventana «Kilos por bulto» (llega en
// ctx.fuentes.kg, si la herramienta lo pidió con `necesita: ['kg']`); si no hay, lo que dice el
// envase del renglón («CAJA 10 KG») o, si tampoco, la descripción del producto: la misma regla
// con que esa ventana propone. Sin nada de eso, null: ese bulto no se puede pasar a kilos.
// V1176: esos kilos son los de UN BULTO DEL REMITO (un melón, si se vende por unidad). Con una equivalencia, el
// bulto del renglón ya es otro (r.q vino dividido por r.eq): sus kilos son los del remito por r.eq, y así los
// kilos de un renglón y el precio por kilo quedan iguales que sin la equivalencia. Se multiplica acá, por renglón
// y FUERA de lo guardado por texto: esa clave (envase|producto) no tiene la familia, y dos productos con el
// mismo texto pueden tener equivalencias distintas. En ningún otro lado: sería ×eq dos veces.
export function kgDeFila(ctx) {
  return memo(ctx, 'kgDeFila', () => {
    const f = ctx.fuentes && ctx.fuentes.kg;
    const cargado = f instanceof Map ? f : new Map(Object.entries(f || {}));
    const porTexto = new Map();
    const delRemito = (r) => {
      const g = Number(cargado.get(r.item));
      if (g > 0) return g;
      const k = (r.envase || '') + '|' + (r.producto || '');
      if (!porTexto.has(k)) porTexto.set(k, kgDeTexto(r.envase, r.producto));
      return porTexto.get(k);
    };
    return (r) => {
      const kg = delRemito(r);
      return kg != null && r.eq > 0 && r.eq !== 1 ? kg * r.eq : kg;
    };
  });
}

// ── LAS CELDAS: producto (y envase) × momento ───────────────────────────────────────
// Por celda: lo de cada cliente y el total. Con base «elegidos», el total (de donde sale la
// referencia) sólo suma a los clientes elegidos. La clave es item|envase|ventana; para
// agrupar por producto se usa `item`, que no lleva el envase.
export function celdas(ctx, momento = ctx.momento, base = ctx.base) {
  return memo(ctx, 'celdas|' + momento + '|' + base, () => {
    const m = new Map();
    for (const r of ctx.filas) {
      const v = ventanaDe(r.fecha, momento);
      const k = r.item + '|' + r.env + '|' + v;
      let c = m.get(k);
      if (!c) {
        c = { key: k, item: r.item, env: r.env, familia: r.familia, producto: r.producto, ventana: v,
          tot: { q: 0, qP: 0, imp: 0, nP: 0 }, cli: new Map() };
        m.set(k, c);
      }
      let x = c.cli.get(r.clave);
      if (!x) { x = { q: 0, qP: 0, imp: 0 }; c.cli.set(r.clave, x); }
      x.q += r.q;
      if (r.conPrecio) { x.qP += r.q; x.imp += r.imp; }
    }
    // El total suma cada CLIENTE de la base una sola vez (nP: cuántos clientes distintos con
    // precio). Y cada cliente sabe cuánto de lo suyo está en la base (qB, qPB, impB, nPB): eso es
    // lo que se le resta al total para tener «los demás».
    const enB = base === 'elegidos' ? ctx._enElegidos || ctx.esSeguido : () => true;
    const porUnidades = ctx.unidad === 'clusters';
    for (const c of m.values()) {
      for (const [k, x] of c.cli) {
        const b = enB(k);
        x.qB = b ? x.q : 0; x.qPB = b ? x.qP : 0; x.impB = b ? x.imp : 0; x.nPB = b && x.qP > 0 ? 1 : 0;
        if (!b) continue;
        c.tot.q += x.q;
        if (x.qP > 0) { c.tot.qP += x.qP; c.tot.imp += x.imp; c.tot.nP++; }
      }
      // Lo de cada cliente queda en `clientes`. Con clusters, `cli` pasa a ser POR UNIDAD: la suma
      // de sus clientes (n: cuántos de sus clientes hay en la celda). El total no cambia: un
      // cliente de dos clusters está dos veces en `cli` y una sola en `tot`.
      c.clientes = c.cli;
      if (porUnidades) {
        const uni = new Map();
        for (const [k, x] of c.clientes) {
          for (const u of ctx.unidadesDe(k)) {
            let y = uni.get(u);
            if (!y) { y = { q: 0, qP: 0, imp: 0, qB: 0, qPB: 0, impB: 0, nPB: 0, n: 0 }; uni.set(u, y); }
            y.q += x.q; y.qP += x.qP; y.imp += x.imp;
            y.qB += x.qB; y.qPB += x.qPB; y.impB += x.impB; y.nPB += x.nPB; y.n++;
          }
        }
        c.cli = uni;
      }
    }
    return m;
  });
}

// La referencia de UNA unidad (un cliente o un cluster) en UNA celda: los demás, sin ella.
// «Los demás» = el total de la base menos la parte de la unidad que está en la base. Como el total
// cuenta cada cliente una vez, a un cluster se le restan sus clientes una vez, y un cliente que
// también está en otro cluster no se resta dos veces. Con las celdas de celdas() se usa lo que la
// celda ya sabe (qPB, impB, nPB); con celdas armadas a mano (la de lote, la del Mercado Central),
// se mira la base como siempre.
export function referenciaEnCelda(celda, clave, { base = 'todos', esSeguido = () => true, minOtros = 1 } = {}) {
  const x = celda.cli.get(clave);
  if (x && x.qPB !== undefined) {
    const nOtros = celda.tot.nP - x.nPB;
    const qOtros = celda.tot.qP - x.qPB;
    if (nOtros < minOtros || !(qOtros > 0)) return null;
    return { precio: (celda.tot.imp - x.impB) / qOtros, qOtros, nOtros };
  }
  const cuenta = base !== 'elegidos' || esSeguido(clave);
  const yoQP = cuenta && x ? x.qP : 0;
  const yoImp = cuenta && x ? x.imp : 0;
  const nOtros = celda.tot.nP - (cuenta && x && x.qP > 0 ? 1 : 0);
  const qOtros = celda.tot.qP - yoQP;
  if (nOtros < minOtros || !(qOtros > 0)) return null;
  return { precio: (celda.tot.imp - yoImp) / qOtros, qOtros, nOtros };
}

// ── EL ÍNDICE COMPARABLE DE CADA CLIENTE ────────────────────────────────────────────
export function comparables(ctx, momento = ctx.momento, base = ctx.base, minOtros = ctx.minOtros) {
  return memo(ctx, 'comp|' + momento + '|' + base + '|' + minOtros, () => {
    const C = celdas(ctx, momento, base);
    const pc = porCliente(ctx);
    const out = new Map();
    for (const c of C.values()) {
      for (const [k, x] of c.cli) {
        if (!(x.qP > 0)) continue;
        if (base === 'elegidos' && !ctx.esSeguido(k)) continue;
        const ref = referenciaEnCelda(c, k, { base, esSeguido: ctx.esSeguido, minOtros });
        let o = out.get(k);
        if (!o) { o = { clave: k, nombre: ctx.nombre(k), pagado: 0, aRef: 0, qComp: 0, celdas: [] }; out.set(k, o); }
        if (!ref) continue;
        o.pagado += x.imp; o.aRef += ref.precio * x.qP; o.qComp += x.qP;
        o.celdas.push({ key: c.key, item: c.item, env: c.env, ventana: c.ventana, qP: x.qP, imp: x.imp,
          precio: x.imp / x.qP, ref: ref.precio, aRef: ref.precio * x.qP, nOtros: ref.nOtros });
      }
    }
    let disp;
    if (ctx.unidad === 'clusters' && base === 'todos' && (ctx.sacados || []).length && ctx.conTodas) {
      // V1168: con «Contra: todos los demás clientes», la casualidad de la cartera es la de TODOS los
      // clusters, también los sacados arriba (ctx.conTodas(), que ya trae el piso de los clientes).
      // Medida sólo con los elegidos, sacar un cluster le cambiaba el margen de error (y lo «firme»)
      // a los que quedan, aunque cada uno se siga comparando contra los mismos clientes. Con «Contra:
      // sólo los clusters elegidos», sacar uno sí cambia contra quién se compara: ahí se mide con los
      // elegidos.
      disp = comparables(ctx.conTodas(), momento, base, minOtros).dispersion;
    } else {
      disp = dispersion([...out.values()].map((o) => o.celdas));
      // Con clusters, la casualidad de la cartera tiene como PISO la de los clientes (ver «LA
      // CASUALIDAD CON CLUSTERS», en pisoDeClientes).
      if (ctx.unidad === 'clusters' && ctx.comoClientes) {
        disp = pisoDeClientes(disp, comparables(ctx.comoClientes(), momento, base, minOtros).dispersion);
      }
    }
    for (const o of out.values()) {
      const s = pc.get(o.clave) || { qP: 0, q: 0, qSin: 0, qRaro: 0 };
      o.qP = s.qP; o.q = s.q; o.qSin = s.qSin; o.qRaro = s.qRaro;
      if (s.nClientes != null) o.nClientes = s.nClientes;
      o.qComp = cerrarSuma(o.qComp);
      o.momento = momento;
      o.indice = o.aRef > 0 ? aRedondo(o.pagado / o.aRef * 100) : null;
      o.brecha = o.aRef > 0 ? aRedondo(o.pagado - o.aRef, o.aRef) : null;
      o.cobertura = s.qP > 0 ? aRedondo(o.qComp / s.qP) : 0;
      o.cobPrecio = s.q > 0 ? aRedondo(s.qP / s.q) : 0;
      o.ventanas = new Set(o.celdas.map((c) => c.ventana)).size;
      o.ic = o.indice == null ? null : margenIndice(o.celdas, { semilla: hashTexto(o.clave), sigma: disp });
      o.pocaBase = o.qComp < MIN_BULTOS_COMPARABLES || o.celdas.length < MIN_CELDAS;
      o.provisorio = o.cobPrecio < COBERTURA_MINIMA;
      o.firme = !!(o.ic && (o.ic.lo > 100 || o.ic.hi < 100));
      o.solido = !o.pocaBase && o.firme && !o.provisorio;
    }
    out.dispersion = disp;
    return out;
  });
}

// ── LA CASUALIDAD DE TODA LA CARTERA ────────────────────────────────────────────────
// Cuánto salta el precio de un cliente alrededor de SU propio nivel, juntando a todos los
// clientes: el desvío típico de log(precio / precio de los demás), ponderado como el índice
// (a = precio de los demás × bultos) y con la corrección de grados de libertad de pesos
// desparejos. En logaritmos porque un 10% arriba y un 10% abajo tienen que pesar igual.
// Se mide de dos maneras, porque el margen sortea una de las dos:
//   · por VENTANAS (lo del cliente en cada semana, todos sus productos juntos): incluye que
//     los productos de una misma semana suben y bajan juntos;
//   · por CELDAS (cada producto en cada semana), para cuando hay menos de 3 semanas.
// Un cliente que paga SIEMPRE 20% más no agranda esto: se mide alrededor de su nivel.
export function dispersion(porCli) {
  const medir = (grupos) => {
    let num = 0, den = 0;
    for (const xs of grupos) {
      const A = sumar(xs, (x) => x.aRef);
      if (xs.length < 2 || !(A > 0)) continue;
      const A2 = sumar(xs, (x) => x.aRef * x.aRef);
      const m = sumar(xs, (x) => x.aRef * Math.log(aRedondo(x.imp / x.aRef))) / A;
      for (const x of xs) { const d = Math.log(aRedondo(x.imp / x.aRef)) - m; num += x.aRef * d * d; }
      den += A - A2 / A;
    }
    return den > 0 ? Math.sqrt(num / den) : null;
  };
  const sanas = (porCli || []).map((cs) => (cs || []).filter((c) => c.imp > 0 && c.aRef > 0));
  return { celdas: medir(sanas), ventanas: medir(sanas.map(porVentana)) };
}
// ── LA CASUALIDAD CON CLUSTERS ──────────────────────────────────────────────────────
// La de arriba se mide sobre las UNIDADES que se comparan. Con clusters eso tiene dos problemas:
//   · con 2 o 3 clusters con base hay muy pocos grupos para medirla: puede salir chica de casualidad;
//   · un cluster junta varios clientes y su precio semana a semana se mueve menos que el de cada
//     uno (los saltos de uno se compensan con los de otro), pero esos clientes NO negocian juntos:
//     si en una semana se cruza el que paga caro con el que paga barato, el cluster salta igual.
// Por eso, con clusters, cada medida (por ventanas y por celdas) es la MAYOR entre la de los
// clusters y la de los clientes (ctx.comoClientes(), con la misma base). Es lo conservador: el
// margen de un cluster nunca queda más angosto que lo que permite la casualidad de los clientes, a
// costa de declarar firme un poco menos. Los números (simulación, 150 carteras por caso, con un
// vaivén semanal del 8% por cliente; detalle en AN/specs/CLUSTERS_BASE.md): SIN ninguna diferencia
// de verdad entre clusters, con 2 o 3 clusters y 3 a 8 semanas salían «firmes» entre 9 y 17 de
// cada 100 con la medida de los clusters sola (al 95% tendrían que ser 5 o menos); con el piso,
// menos de 2. Con 6 clusters y 12 semanas, 4,8 sin el piso y 1,1 con él: ahí el piso cuesta algo
// (un cluster que paga 4% más sale firme 55 de cada 100 veces en vez de 71). Se eligió no dar
// nunca una diferencia falsa.
export function pisoDeClientes(dUnidades, dClientes) {
  const mx = (a, b) => (a == null ? (b ?? null) : b == null ? a : Math.max(a, b));
  const u = dUnidades || {}, k = dClientes || {};
  return { celdas: mx(u.celdas, k.celdas), ventanas: mx(u.ventanas, k.ventanas), deUnidades: u, deClientes: k };
}

// Lo de un cliente en cada ventana (semana, día o mes): sus celdas sumadas.
export function porVentana(cs) {
  const m = new Map();
  for (const c of cs || []) {
    const x = m.get(c.ventana) || { ventana: c.ventana, imp: 0, aRef: 0, qP: 0 };
    x.imp += c.imp; x.aRef += c.aRef; x.qP += c.qP || 0;
    m.set(c.ventana, x);
  }
  return [...m.values()];
}

// ══ EL MARGEN (bootstrap con semilla fija) ════════════════════════════════════════
export function hashTexto(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
// mulberry32: chico, rápido y repetible.
export function sorteador(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function percentil(ordenados, p) {
  const n = ordenados.length;
  if (!n) return null;
  const i = (n - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return ordenados[lo] + (ordenados[hi] - ordenados[lo]) * (i - lo);
}
// cs: [{ imp, aRef, ventana }] — se sortean SEMANAS ENTERAS (todas las celdas de esa ventana
// juntas), nunca bultos sueltos: lo de una misma semana se parece entre sí y contarlo por
// separado daría un margen falsamente chico. Con menos de MIN_VENTANAS ventanas, celdas.
// sigma: lo que devuelve dispersion(). Si viene, el margen nunca es más angosto que
// I·exp(±z·σ/√n), con n = la base efectiva de lo sorteado ((Σa)²/Σa²): con pocas semanas
// que por casualidad se parecen, el sorteo solo no ve variación (ver «LA CASUALIDAD»).
// Ese σ es el del cliente COMPLETADO con el de la cartera, no el de la cartera solo: con el de
// la cartera solo, un único cliente que salta de 80 a 125 le agrandaba el margen a todos, y el
// que paga 10% más todas las semanas dejaba de ser firme. Se mezclan los dos pesando cuánta
// evidencia trae cada uno: el cliente, sus semanas menos una; la cartera, PESO_CARTERA semanas
// (la «varianza moderada» de Smyth, 2004). Con 2 o 3 semanas manda la cartera; con 20, él.
export const PESO_CARTERA = 4;
export function sigmaModerada(u, sPool, d0 = PESO_CARTERA) {
  const A = sumar(u, (x) => x.aRef), A2 = sumar(u, (x) => x.aRef * x.aRef);
  if (!(A > 0 && A2 > 0)) return sPool;
  const dOwn = Math.max(0, A * A / A2 - 1);
  const m = sumar(u, (x) => x.aRef * Math.log(aRedondo(x.imp / x.aRef))) / A;
  let num = 0;
  for (const x of u) { const dd = Math.log(aRedondo(x.imp / x.aRef)) - m; num += x.aRef * dd * dd; }
  const den = A - A2 / A;
  const sOwn2 = den > 0 ? num / den : 0;
  if (!(sPool > 0)) return dOwn > 0 ? Math.sqrt(sOwn2) : 0;
  return Math.sqrt((dOwn * sOwn2 + d0 * sPool * sPool) / (dOwn + d0));
}
export function margenIndice(cs, { B = REMUESTREOS, nivel = NIVEL_MARGEN, semilla = 1, sigma = null } = {}) {
  const n = (cs || []).length;
  if (n < MIN_CELDAS) return null;
  const vents = porVentana(cs);
  const porVent = vents.length >= MIN_VENTANAS;
  const u = porVent ? vents : cs;
  const k = u.length;
  const rnd = sorteador(semilla);
  const vals = [];
  for (let b = 0; b < B; b++) {
    let s1 = 0, s2 = 0;
    for (let i = 0; i < k; i++) { const c = u[(rnd() * k) | 0]; s1 += c.imp; s2 += c.aRef; }
    if (s2 > 0) vals.push(s1 / s2 * 100);
  }
  if (vals.length < B / 2) return null;
  vals.sort((a, b) => a - b);
  const a = (1 - nivel) / 2;
  let lo = percentil(vals, a), hi = percentil(vals, 1 - a), piso = false;
  const sPool = sigma && (porVent ? sigma.ventanas : sigma.celdas);
  const sanas = u.filter((x) => x.imp > 0 && x.aRef > 0);
  const s = sPool > 0 ? sigmaModerada(sanas, sPool) : 0;
  const A = sumar(u, (x) => x.aRef), A2 = sumar(u, (x) => x.aRef * x.aRef);
  if (s > 0 && A > 0 && A2 > 0) {
    const I = sumar(u, (x) => x.imp) / A * 100;
    const h = zDe(nivel) * s / Math.sqrt(A * A / A2);
    if (I * Math.exp(-h) < lo) { lo = I * Math.exp(-h); piso = true; }
    if (I * Math.exp(h) > hi) { hi = I * Math.exp(h); piso = true; }
  }
  return { lo: aRedondo(lo), hi: aRedondo(hi), nivel, porVentanas: porVent, piso };
}

// ── Utilidades de cuenta ────────────────────────────────────────────────────────────
export function mediana(vs) {
  const a = (vs || []).filter(Number.isFinite).slice().sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
export function sumar(vs, f = (x) => x) { let s = 0; for (const v of vs || []) s += Number(f(v)) || 0; return s; }

// V1176: CERRAR UNA SUMA DE BULTOS. Con una equivalencia, el bulto de un renglón es cantidad / n sin redondear
// (10 melones con ×7 son 10/7 cajas). Sumados, esos números arrastran un residuo de la coma flotante: 210 melones
// que vuelven en dos devoluciones de 149 y 61 dan 0,0000000000000018 cajas (o -0,0000000000000009, según el orden
// de los remitos) y no 0; 2 + 115 + 23 melones dan 19,999999999999996 cajas y no 20. Una suma se cierra cuando se
// USA (para decidir si hay, compararla con un mínimo o con otra suma, dividir por ella o mostrarla), nunca un
// sumando que se sigue sumando. Cerrar es llevarla al millonésimo SÓLO si está a menos de una milmillonésima de él
// (el residuo de sumar bultos es mucho menos), y sin -0: lo que no es redondo (540/7 = 77,142857142857…) queda
// exacto, así los cocientes no se mueven (10/7 contra 20/7 sigue siendo 0,5 justo). Un bulto de verdad (cantidad /
// n, con n hasta 999) nunca está tan cerca del millonésimo sin estar en él.
const alMillonesimo = (v) => { const r = Math.round(v * 1e6) / 1e6; return r === 0 ? 0 : r; };
export function cerrarSuma(v) {
  const r = alMillonesimo(v);
  return Math.abs(v - r) <= 1e-9 ? r : v;
}
// Las sumas de un acumulador ya terminado. Los bultos se cierran como arriba; lo valorizado y los kilos (plata y
// kilos, que nunca se dividen contra un umbral) van al millonésimo. Si el acumulador reparte TODO lo remitido en con
// precio, raro y sin precio, lo remitido es la suma de las tres partes ya cerradas: así «77 remitidos» y «77 con
// precio» son el mismo número cuando lo sin precio se canceló (210 − 149 − 61). La plata cobrada (imp) no se toca.
const SUMAS_DE_BULTOS = ['q', 'qP', 'qSin', 'qRaro', 'qCon', 'qComp', 'qSinValor', 'qSinKg'];
const SUMAS_DE_PLATA = ['vv', 'kg'];
export function cerrarSumas(o) {
  for (const k of SUMAS_DE_BULTOS) if (typeof o[k] === 'number') o[k] = cerrarSuma(o[k]);
  for (const k of SUMAS_DE_PLATA) if (typeof o[k] === 'number') o[k] = alMillonesimo(o[k]);
  if ([o.q, o.qP, o.qSin, o.qRaro].every((x) => typeof x === 'number')) o.q = cerrarSuma(o.qP + o.qSin + o.qRaro);
  return o;
}
// Lo que sale de dividir o restar esas sumas (un índice, la plata de más o de menos, un margen, la relación de dos
// clientes, la parte con precio) queda a un pelo de un número redondo cuando en exacto ES redondo: un cliente que paga
// lo mismo que los demás tiene índice 100 justo y plata 0, pero con la EQ da 99,99999999999996 y −0,0000000002 según
// el orden de los remitos, y eso lo cambia de cuadrante. Va a ese número redondo (al millonésimo) sólo si está a menos
// de una billonésima de la escala de la cuenta (lo comparado, para la plata); si no, queda exacto como estaba.
export function aRedondo(v, escala = v) {
  if (!Number.isFinite(v)) return v;
  const r = alMillonesimo(v);
  return Math.abs(v - r) <= 1e-12 * Math.max(1, Math.abs(escala)) ? r : v;
}

// ══ LAS PIEZAS DEL DIBUJO ═════════════════════════════════════════════════════════
// Los gráficos se dibujan ACÁ, en SVG, y el panel sólo los pega: así se prueban en Node
// contra el número que muestran. Reglas de oficio (las mismas en todas las herramientas):
//   · marcas finas; barras de hasta 24 px con la punta del dato redondeada 4 px;
//   · puntos de 8 px o más con un aro blanco de 2 px, y un área de toque de 24 px;
//   · grilla de un pelo, ejes apagados; líneas de referencia cortadas (6 y 4) con su
//     nombre y su número;
//   · el texto va en tinta, nunca del color de la serie;
//   · un solo eje vertical: dos medidas distintas son dos gráficos;
//   · cada gráfico trae su tabla (la versión para leer sin colores);
//   · paga más = verde azulado, paga menos = rojo (se distinguen también con daltonismo:
//     validado con la herramienta de paletas, ΔE 13 en deuteranopía). Hueco = dudoso.
export const COLOR = {
  tinta: '#191919', tinta2: '#666666', grilla: '#e7e7e7', eje: '#c2c2c2', fondo: '#ffffff',
  mas: '#0d9488', menos: '#dc2626', neutro: '#8a94a3',
  cuadrante: '#f6f8fb',
  // Categóricos, siempre en este orden (nunca se reparten por puesto).
  serie: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  // Secuencial azul, de poco a mucho.
  seq: ['#cce3fd', '#b6d5f8', '#9dc8f7', '#84b9f3', '#6aabf1', '#519ced', '#338ced', '#257de0',
    '#2370cd', '#1b64be', '#1757ac', '#0f4a96', '#0e3d7e'],
};
// Una sola escala divergente para «cuánto se aparta de 100»: blanco en 100, más intenso
// cuanto más lejos, satura en ±satura puntos.
export function colorDesvio(indice, satura = 20) {
  if (!Number.isFinite(indice)) return COLOR.fondo;
  const d = indice - 100;
  const s = Math.min(Math.abs(d) / satura, 1);
  if (s < 0.025) return '#f4f4f4';
  const [r, g, b] = d > 0 ? [13, 148, 136] : [220, 38, 38];
  const mix = (c) => Math.round(255 + (c - 255) * (0.12 + 0.6 * s));
  return '#' + [mix(r), mix(g), mix(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
export function colorSecuencial(t) {
  const x = Math.max(0, Math.min(1, Number(t) || 0));
  return COLOR.seq[Math.round(x * (COLOR.seq.length - 1))];
}

const n1 = (v) => Math.round(v * 10) / 10;

export function escalaLineal(d0, d1, r0, r1) {
  const f = (v) => (d1 === d0 ? (r0 + r1) / 2 : r0 + (v - d0) / (d1 - d0) * (r1 - r0));
  f.d = [d0, d1]; f.r = [r0, r1]; f.log = false;
  f.ticks = (n = 5) => ticksLindos(d0, d1, n);
  return f;
}
export function escalaLog(d0, d1, r0, r1) {
  const a = Math.max(d0, 1e-9), b = Math.max(d1, a * 1.0001);
  const l0 = Math.log10(a), l1 = Math.log10(b);
  const f = (v) => r0 + (Math.log10(Math.max(Number(v) || 0, a)) - l0) / (l1 - l0) * (r1 - r0);
  f.d = [a, b]; f.r = [r0, r1]; f.log = true;
  f.ticks = () => ticksLog(a, b);
  return f;
}
export function ticksLindos(min, max, cuantos = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (!(max > min)) return [min];
  const paso0 = (max - min) / Math.max(1, cuantos);
  const pot = Math.pow(10, Math.floor(Math.log10(paso0)));
  const e = paso0 / pot;
  // Los mismos cortes que d3 (raíz de 50, de 10 y de 2): la cantidad de marcas queda cerca de la pedida.
  const paso = (e >= 7.07 ? 10 : e >= 3.16 ? 5 : e >= 1.41 ? 2 : 1) * pot;
  const out = [];
  const ini = Math.ceil(min / paso - 1e-9);
  for (let i = ini; i * paso <= max + paso * 1e-9; i++) out.push(Number((i * paso).toPrecision(12)));
  return out;
}
export function ticksLog(min, max) {
  const out = [];
  for (let k = Math.floor(Math.log10(min)); k <= Math.ceil(Math.log10(max)); k++) {
    for (const m of [1, 2, 5]) {
      const v = Number((m * Math.pow(10, k)).toPrecision(12));
      if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
    }
  }
  if (out.length > 8) {
    const solo = out.filter((v) => Math.abs(v / Math.pow(10, Math.floor(Math.log10(v) + 1e-9)) - 1) < 1e-9);
    if (solo.length >= 2) return solo;
  }
  return out;
}

// ── Medir texto sin navegador ───────────────────────────────────────────────────────
// El dibujo se arma en el servidor y nadie mide. Para decidir qué entra se usa el ancho de
// cada letra en DM Sans (la letra del panel), medido en el navegador en semibold —la negrita
// más gruesa que usa el panel— con 3% de colchón (lo midió la herramienta del mapa de calor).
// Los nombres de los clientes vienen en MAYÚSCULAS y ahí «0,56 por letra» se quedaba corto:
// «BENDITA TIERRA SRL» mide 112 px a 11 px, no 101.
const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÁÉÍÓÚÑÜabcdefghijklmnopqrstuvwxyzáéíóúñü0123456789 .,:;\'|!·/()-–…<>&"%+=*#@?¿¡$_';
const ANCHOS = [70, 63, 73, 70, 58, 55, 77, 71, 26, 53, 63, 55, 87, 72, 78, 60, 78, 62, 60, 59, 68, 70, 100, 65, 62, 57,
  70, 58, 26, 78, 68, 72, 68,
  57, 65, 60, 65, 59, 36, 59, 61, 26, 27, 56, 25, 93, 61, 61, 65, 65, 40, 52, 42, 60, 55, 80, 55, 59, 48,
  57, 59, 25, 61, 60, 61, 60,
  70, 35, 58, 60, 64, 62, 63, 54, 63, 63,
  27, 24, 23, 24, 26, 19, 26, 29, 24, 42, 40, 40, 57, 69, 65, 57, 57, 77, 35, 87, 57, 57, 50, 84, 103, 54, 54, 29, 60, 71];
const ANCHO_LETRA = new Map([...LETRAS].map((c, i) => [c, ANCHOS[i] / 100]));
export function anchoTexto(s, tam = 11) {
  let w = 0;
  for (const ch of String(s == null ? '' : s)) w += ANCHO_LETRA.get(ch) ?? 0.62;
  return w * tam * 1.03;
}
// Lo recorta con «…» hasta que entre en `max` px.
export function cortarTexto(s, max, tam = 11) {
  const t = String(s == null ? '' : s);
  if (anchoTexto(t, tam) <= max) return t;
  let b = t;
  while (b && anchoTexto(b + '…', tam) > max) b = b.slice(0, -1);
  return b.trimEnd() + '…';
}
// Parte un texto en renglones de a lo sumo `max` px, palabra por palabra; la palabra que sola no
// entra se corta con «…». Con `maxR`, a lo sumo esos renglones, y si sobró texto el último
// termina en «…». Sin texto, ningún renglón ([]).
export function renglones(s, max, tam = 11, maxR = Infinity) {
  // Sólo el espacio común parte: el que no se corta (U+00A0) mantiene «$ 1,2 M» en un renglón.
  const palabras = String(s == null ? '' : s).trim().split(/[ \t\r\n]+/).filter(Boolean);
  const out = [];
  let linea = '';
  for (const p of palabras) {
    const prueba = linea ? linea + ' ' + p : p;
    if (!linea || anchoTexto(prueba, tam) <= max) { linea = prueba; continue; }
    out.push(linea);
    linea = p;
  }
  if (linea) out.push(linea);
  const r = out.map((l) => cortarTexto(l, max, tam));
  if (r.length <= maxR) return r;
  const corto = r.slice(0, Math.max(1, maxR));
  let u = corto[corto.length - 1].replace(/…$/, '');
  while (u && anchoTexto(u + '…', tam) > max) u = u.slice(0, -1);
  corto[corto.length - 1] = u.trimEnd() + '…';
  return corto;
}

export function texto(x, y, s, { tam = 11, color = COLOR.tinta, ancla = 'start', peso = 400, halo = false, clase = '', cursiva = false } = {}) {
  return '<text x="' + n1(x) + '" y="' + n1(y) + '" font-size="' + tam + '" fill="' + color + '"'
    + (ancla !== 'start' ? ' text-anchor="' + ancla + '"' : '') + (peso !== 400 ? ' font-weight="' + peso + '"' : '')
    + (cursiva ? ' font-style="italic"' : '')
    + (halo ? ' stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke"' : '')
    + (clase ? ' class="' + clase + '"' : '') + '>' + esc(s) + '</text>';
}

// El documento entero. ancho y alto en px; el panel lo pega tal cual.
export function svgDoc({ ancho, alto, titulo, desc, cuerpo }) {
  return '<svg xmlns="http://www.w3.org/2000/svg" class="cpr-svg" width="' + Math.round(ancho) + '" height="' + Math.round(alto)
    + '" viewBox="0 0 ' + Math.round(ancho) + ' ' + Math.round(alto) + '" role="img" aria-label="' + esc(titulo) + '"'
    + ' style="max-width:100%;height:auto;font-family:inherit;display:block">'
    + '<title>' + esc(titulo) + '</title>' + (desc ? '<desc>' + esc(desc) + '</desc>' : '') + cuerpo + '</svg>';
}

// Ejes: la grilla es de un pelo y va DETRÁS; el eje, apagado. fmt formatea cada marca.
export function ejeX(esc_, { y, y0, ticks, fmt = (v) => fmtNum(v), titulo = '', grilla = true }) {
  const [x0, x1] = esc_.r;
  let s = '<g class="cpr-eje">';
  for (const t of ticks || esc_.ticks()) {
    const x = esc_(t);
    if (x < Math.min(x0, x1) - 0.5 || x > Math.max(x0, x1) + 0.5) continue;
    if (grilla && y0 != null) s += '<line x1="' + n1(x) + '" x2="' + n1(x) + '" y1="' + n1(y0) + '" y2="' + n1(y) + '" stroke="' + COLOR.grilla + '" stroke-width="1"/>';
    s += '<line x1="' + n1(x) + '" x2="' + n1(x) + '" y1="' + n1(y) + '" y2="' + n1(y + 4) + '" stroke="' + COLOR.eje + '"/>';
    s += texto(x, y + 16, fmt(t), { tam: 11, color: COLOR.tinta2, ancla: 'middle' });
  }
  s += '<line x1="' + n1(Math.min(x0, x1)) + '" x2="' + n1(Math.max(x0, x1)) + '" y1="' + n1(y) + '" y2="' + n1(y) + '" stroke="' + COLOR.eje + '"/>';
  // Un título más largo que el eje se recorta: en un teléfono no se puede salir del dibujo.
  if (titulo) s += texto((x0 + x1) / 2, y + 34, cortarTexto(titulo, Math.abs(x1 - x0) + 40, 11.5), { tam: 11.5, color: COLOR.tinta2, ancla: 'middle', peso: 600 });
  return s + '</g>';
}
export function ejeY(esc_, { x, x1, ticks, fmt = (v) => fmtNum(v), titulo = '', grilla = true }) {
  const [y0, y1] = esc_.r;
  let s = '<g class="cpr-eje">';
  for (const t of ticks || esc_.ticks()) {
    const y = esc_(t);
    if (y < Math.min(y0, y1) - 0.5 || y > Math.max(y0, y1) + 0.5) continue;
    if (grilla && x1 != null) s += '<line x1="' + n1(x) + '" x2="' + n1(x1) + '" y1="' + n1(y) + '" y2="' + n1(y) + '" stroke="' + COLOR.grilla + '" stroke-width="1"/>';
    s += texto(x - 6, y + 4, fmt(t), { tam: 11, color: COLOR.tinta2, ancla: 'end' });
  }
  s += '<line x1="' + n1(x) + '" x2="' + n1(x) + '" y1="' + n1(Math.min(y0, y1)) + '" y2="' + n1(Math.max(y0, y1)) + '" stroke="' + COLOR.eje + '"/>';
  if (titulo) {
    const cy = (y0 + y1) / 2;
    s += '<text x="0" y="0" font-size="11.5" font-weight="600" fill="' + COLOR.tinta2 + '" text-anchor="middle" transform="translate('
      + n1(x - 44) + ',' + n1(cy) + ') rotate(-90)">' + esc(cortarTexto(titulo, Math.abs(y1 - y0) + 20, 11.5)) + '</text>';
  }
  return s + '</g>';
}
// Línea de referencia: cortada 6/4, 1,5 px, en tinta secundaria, con su nombre y su número.
export function lineaRef(x1, y1, x2, y2, etiqueta, { ancla = 'end', dx = -4, dy = -5, color = COLOR.tinta2 } = {}) {
  let s = '<line x1="' + n1(x1) + '" y1="' + n1(y1) + '" x2="' + n1(x2) + '" y2="' + n1(y2)
    + '" stroke="' + color + '" stroke-width="1.5" stroke-dasharray="6 4"/>';
  if (etiqueta) {
    const lx = ancla === 'start' ? Math.min(x1, x2) : ancla === 'middle' ? (x1 + x2) / 2 : Math.max(x1, x2);
    const ly = Math.min(y1, y2);
    s += texto(lx + dx, ly + dy, etiqueta, { tam: 11, color: COLOR.tinta2, ancla, peso: 600, halo: true });
  }
  return s;
}
// Un punto con su aro blanco y un área de toque de 24 px. hueco = dudoso.
export function punto(x, y, { r = 5, color = COLOR.serie[0], hueco = false, tip = '', clave = '', extra = '' } = {}) {
  const dato = (tip ? ' data-tip="' + escTip(tip) + '"' : '') + (clave ? ' data-clave="' + esc(clave) + '"' : '');
  return '<g class="cpr-m"' + dato + extra + '>'
    + '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + (r + 2) + '" fill="#fff"/>'
    + '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + (hueco ? r - 1 : r) + '" fill="' + (hueco ? '#fff' : color)
    + '" stroke="' + color + '" stroke-width="' + (hueco ? 2 : 0) + '"/>'
    + '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="12" fill="transparent" class="cpr-hit"/></g>';
}
// Una barra horizontal de x0 a x1, con la punta del DATO redondeada (4 px) y la base recta.
export function barraH(x0, x1, y, alto, { color = COLOR.serie[0], tip = '', clave = '', hueco = false } = {}) {
  const h = Math.min(24, alto);
  const izq = Math.min(x0, x1), der = Math.max(x0, x1), w = der - izq;
  const r = Math.min(4, w / 2, h / 2);
  const haciaDer = x1 >= x0;
  let d;
  if (w < 0.5) d = '';
  else if (haciaDer) {
    d = 'M' + n1(izq) + ',' + n1(y) + 'H' + n1(der - r) + 'Q' + n1(der) + ',' + n1(y) + ' ' + n1(der) + ',' + n1(y + r)
      + 'V' + n1(y + h - r) + 'Q' + n1(der) + ',' + n1(y + h) + ' ' + n1(der - r) + ',' + n1(y + h) + 'H' + n1(izq) + 'Z';
  } else {
    d = 'M' + n1(der) + ',' + n1(y) + 'H' + n1(izq + r) + 'Q' + n1(izq) + ',' + n1(y) + ' ' + n1(izq) + ',' + n1(y + r)
      + 'V' + n1(y + h - r) + 'Q' + n1(izq) + ',' + n1(y + h) + ' ' + n1(izq + r) + ',' + n1(y + h) + 'H' + n1(der) + 'Z';
  }
  const dato = (tip ? ' data-tip="' + escTip(tip) + '"' : '') + (clave ? ' data-clave="' + esc(clave) + '"' : '');
  return '<g class="cpr-m"' + dato + '>'
    + (d ? '<path d="' + d + '" fill="' + (hueco ? '#fff' : color) + '"' + (hueco ? ' stroke="' + color + '" stroke-width="1.5"' : '') + '/>' : '')
    + '<rect x="' + n1(izq - 2) + '" y="' + n1(y - Math.max(0, (24 - h) / 2)) + '" width="' + n1(Math.max(w + 4, 8)) + '" height="'
    + n1(Math.max(h, 24)) + '" fill="transparent" class="cpr-hit"/></g>';
}

// ── Etiquetas sin pisarse ──────────────────────────────────────────────────────────
// cands en orden de prioridad: [{ x, y, r, texto, tam, clave }]. Prueba a la derecha, a la
// izquierda, arriba y abajo del punto; si ninguna entra sin pisar otra (o un punto), no la
// pone: el nombre igual está en el globito y en la tabla.
export function ubicarEtiquetas(cands, caja, ocupados = []) {
  const cajas = ocupados.slice();
  const puestas = [];
  const pisa = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const c of cands) {
    const tam = c.tam || 11;
    const w = anchoTexto(c.texto, tam), h = tam + 2, r = c.r || 5;
    const prueba = [
      { x: c.x + r + 4, y: c.y + tam / 3, ancla: 'start', bx: c.x + r + 4, by: c.y - h / 2 },
      { x: c.x - r - 4, y: c.y + tam / 3, ancla: 'end', bx: c.x - r - 4 - w, by: c.y - h / 2 },
      { x: c.x, y: c.y - r - 5, ancla: 'middle', bx: c.x - w / 2, by: c.y - r - 5 - h + 3 },
      { x: c.x, y: c.y + r + tam + 2, ancla: 'middle', bx: c.x - w / 2, by: c.y + r + 3 },
    ];
    for (const o of prueba) {
      const k = { x: o.bx, y: o.by, w, h };
      if (k.x < caja.x0 || k.x + w > caja.x1 || k.y < caja.y0 || k.y + h > caja.y1) continue;
      if (cajas.some((z) => pisa(z, k))) continue;
      cajas.push(k);
      puestas.push({ x: o.x, y: o.y, ancla: o.ancla, texto: c.texto, tam, clave: c.clave });
      break;
    }
  }
  return puestas;
}

// ── La tabla (la versión del gráfico para leer sin colores) ─────────────────────────
// columnas: [{ t, a: 'l'|'r'|'c', w, tip, partir, chica }]
//   w: el ancho, MEJOR EN % («18%»): en px, la suma pasa el ancho de un teléfono y se cortan
//      columnas enteras (la tabla no tiene barra lateral, a propósito).
//   partir: true → la celda parte renglón en vez de cortarse con «…» (nombres, listas).
//   chica: false → columna de apoyo: se saca cuando la tabla va angosta (ancho < 560 px).
// filas: [{ celdas: [valor | { h: html, tip } | { t, tip }], clave, clase }]
// pie: una fila [valores] o varias [[valores], [valores]].
// Un texto suelto de más de 12 letras lleva su title: si la columna lo corta con «…», al pasar
// el mouse se lee entero.
export const TABLA_ANGOSTA = 560;
export function tablaHtml({ columnas, filas, pie = null, vacio = 'No hay nada para mostrar', ancho = null }) {
  const al = (a) => (a === 'r' ? 'right' : a === 'c' ? 'center' : 'left');
  const queda = columnas.map((c) => !(ancho != null && ancho < TABLA_ANGOSTA && c.chica === false));
  const cols = columnas.filter((_, i) => queda[i]);
  const filtrar = (vs) => (vs || []).filter((_, i) => i >= columnas.length || queda[i]);
  let enPie = false;   // el pie lleva rótulos fijos y cortos: sin title
  const celda = (v, col, tag = 'td') => {
    const st = ' style="text-align:' + al(col.a) + (col.partir ? ';white-space:normal;overflow-wrap:anywhere' : '') + '"';
    if (v && typeof v === 'object' && 'h' in v) return '<' + tag + st + (v.tip ? ' title="' + escTip(v.tip) + '"' : '') + '>' + v.h + '</' + tag + '>';
    if (v && typeof v === 'object') return '<' + tag + st + (v.tip ? ' title="' + escTip(v.tip) + '"' : '') + '>' + esc(v.t) + '</' + tag + '>';
    const t = v == null ? '' : String(v);
    return '<' + tag + st + (t.length > 12 && !col.partir && tag === 'td' && !enPie ? ' title="' + esc(t) + '"' : '') + '>' + esc(t) + '</' + tag + '>';
  };
  let s = '<table class="cpr-at"><colgroup>' + cols.map((c) => '<col' + (c.w ? ' style="width:' + esc(c.w) + '"' : '') + '>').join('')
    + '</colgroup><thead><tr>' + cols.map((c) => '<th style="text-align:' + al(c.a) + '"' + (c.tip ? ' title="' + escTip(c.tip) + '"' : '') + '>' + esc(c.t) + '</th>').join('')
    + '</tr></thead><tbody>';
  if (!filas.length) s += '<tr><td colspan="' + cols.length + '" class="cpr-at-vacio">' + esc(vacio) + '</td></tr>';
  for (const f of filas) {
    s += '<tr' + (f.clave ? ' data-clave="' + esc(f.clave) + '"' : '') + (f.clase ? ' class="' + esc(f.clase) + '"' : '') + '>'
      + filtrar(f.celdas).map((v, i) => celda(v, cols[i] || {})).join('') + '</tr>';
  }
  s += '</tbody>';
  if (pie && pie.length) {
    const filasPie = Array.isArray(pie[0]) ? pie : [pie];
    enPie = true;
    s += '<tfoot>' + filasPie.map((p) => '<tr>' + filtrar(p).map((v, i) => celda(v, cols[i] || {}, 'td')).join('') + '</tr>').join('') + '</tfoot>';
  }
  return s + '</table>';
}

// Una ficha de arriba: { t: título chico, v: número grande, s: aclaración }.
export function kpi(t, v, s = '', tono = '') { return { t, v, s, tono }; }

// Un pedacito de HTML seguro para las aclaraciones: **negrita** y nada más.
export function textoRico(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); }

// El nombre de un cliente, recortado para una etiqueta.
export function corto(s, n = 22) {
  const t = String(s || '');
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
}

// ── Lo que vuelve al panel ──────────────────────────────────────────────────────────
// Toda herramienta devuelve esta forma; lo que no usa, lo deja vacío.
export function resultado(o) {
  return {
    svg: o.svg || '',
    alto: o.alto || 0,
    kpis: o.kpis || [],
    leyenda: o.leyenda || [],         // [{ color, hueco, t }]
    tabla: o.tabla || '',
    notas: o.notas || [],             // textos cortos debajo del gráfico (**negrita** permitida)
    avisos: o.avisos || [],           // lo que el usuario TIENE que saber (poca base, faltan datos)
    vacio: o.vacio || null,           // si no hay nada que dibujar: { titulo, texto }
    datos: o.datos || null,           // los números crudos, para los tests y la exportación
  };
}

// Lo que se dice cuando no hay con qué dibujar.
export function sinDatos(titulo, textoLargo) {
  return resultado({ vacio: { titulo, texto: textoLargo } });
}

// El texto de un cliente para el globito: el que se repite en todas las herramientas.
// o: lo de comparables() (o algo con la misma forma). La cantidad de celdas sale de
// o.celdas.length o de o.nCeldas; o.momento dice cómo llamarlas («productos-semana»).
export function tipCliente(o, extra = []) {
  const l = [o.nombre];
  // Un cluster (comparables/porUnidad con clusters traen nClientes): cuántos clientes junta.
  if (o.nClientes != null) l.push('Cluster de ' + fmtNum(o.nClientes) + (o.nClientes === 1 ? ' cliente' : ' clientes') + ' con remitos');
  if (o.q != null) l.push(fmtNum(o.q) + ' bultos remitidos' + (o.qP != null && cerrarSuma(o.q - o.qP) > 0 ? ' (' + fmtNum(o.qP) + ' con precio)' : ''));
  if (o.indice != null) {
    l.push('Precio comparable: ' + fmtIndice(o.indice) + ' (' + fmtPct(o.indice - 100, 1, true) + ' contra los demás)');
    if (o.ic) l.push('Margen de error: entre ' + fmtIndice(o.ic.lo) + ' y ' + fmtIndice(o.ic.hi));
    // «Pagó de más» es literal sólo cuando la plata es lo que pagó contra lo que habrían pagado los
    // demás por lo mismo (el índice de siempre). Si la herramienta la estima con otra fórmula, lo
    // dice: o.brechaEstimada.
    if (o.brecha != null) {
      l.push((o.brechaEstimada ? (o.brecha >= 0 ? 'De más (estimado): ' : 'De menos (estimado): ')
        : (o.brecha >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ')) + fmtPlata(Math.abs(o.brecha)));
    }
    const nC = Array.isArray(o.celdas) ? o.celdas.length : (o.nCeldas || (o.celdas && o.celdas.length) || 0);
    l.push('Comparado: ' + fmtNum(o.qComp) + ' bultos en ' + fmtNum(nC) + ' ' + unidadCelda(o.momento, nC)
      + (o.cobertura != null ? ' (' + fmtPct(o.cobertura * 100) + ' de lo que tiene precio)' : ''));
    if (o.pocaBase) l.push('⚠ Poca base: tomarlo con pinzas');
    else {
      if (o.provisorio) l.push('⚠ Provisorio: ' + fmtPct((1 - (o.cobPrecio || 0)) * 100) + ' de sus bultos todavía no tiene precio'
        + (o.qRaro > 0 ? ' o lo tiene raro' : ''));
      if (!o.firme) l.push('La diferencia todavía puede ser casualidad');
    }
  }
  return l.concat(extra).join('\n');
}
