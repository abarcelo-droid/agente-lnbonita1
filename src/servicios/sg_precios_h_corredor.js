// src/servicios/sg_precios_h_corredor.js
// ══ HERRAMIENTA · CORREDOR DE PRECIOS: PISO, OBJETIVO Y TECHO (V1165) ══════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera clientes
// con otros... producto por producto. Evaluá herramientas que usen empresas que hacen
// consultoría en administración de la venta... y subilas todas».
//
// LA PREGUNTA. Para cada producto y semana, ¿qué precio es bajo, cuál es el normal y cuál es
// bueno, según lo que pagaron los demás? ¿A quién se le vendió debajo del piso, y cuánta plata
// faltó para llegar? Es la GUÍA de precio por producto y semana y el semáforo de cada renglón.
// No es la «Banda de precios» (otra herramienta): la banda muestra cómo se reparten los
// precios; el corredor dice dónde está el piso, el objetivo y el techo, y quién quedó afuera.
//
// DE DÓNDE SALE. Las guías de precio por segmento de los programas de pricing: Pricefx
// (percentiles por segmento, «Negotiation Guidance»), Zilliant (floor / target / start),
// Vendavo (floor / target / stretch y el «Target Price Yield»), PROS y el PeerPricing de
// Simon-Kucher: lo que pagaron los pares por lo mismo marca un corredor, y la regla de mesa es
// abrir en el techo, cerrar en el objetivo y no bajar del piso.
//
// LA CUENTA.
//   · La celda es la de la base: producto (familia|producto) × envase × SEMANA. Siempre semana:
//     la herramienta NO usa «Comparar en». Por día casi nunca hay 4 clientes (en los datos de
//     prueba, 2,6% de los bultos con precio), y por mes o período se juntan semanas de precios
//     distintos: la ficha lo prohíbe («nunca un corredor de toda la temporada en pesos»).
//   · Percentiles PONDERADOS POR BULTOS sobre los RENGLONES con precio (la definición de la
//     ficha): se ordenan por precio, se acumulan los bultos, y P_x es el primer precio donde el
//     acumulado llega al x% del total. PISO = P25, OBJETIVO = P50, TECHO = P75.
//   · Para JUZGAR a un cliente, el corredor se arma SIN sus renglones (como la referencia de la
//     base: el grande no se esconde en su propio precio). Para PUBLICAR el corredor de la semana
//     (la vista «Productos», la guía) van todos.
//   · Mínimo de la ficha: 4 clientes con precio y 30 bultos con precio. Para juzgar a uno,
//     4 clientes MÁS, sin él. Si no alcanza, se sube UN nivel (el árbol de Pricefx): la semana y
//     la anterior juntas, cada precio dividido por lo del medio (P50) de SU semana, y el
//     corredor relativo se vuelve a pesos con lo del medio de la semana que se juzga. Eso es
//     APROXIMADO y se marca. Para que «lo del medio» de una semana no sea el precio de un solo
//     cliente, cada semana tiene que tener al menos 2 clientes (MIN_ANCLA). En los datos de
//     prueba la semana sola juzga el 72-90% de los bultos con precio y las dos semanas suben a
//     94-98%: lo que se pierde sin subir de nivel son sobre todo los GRANDES (al sacarlos de
//     una semana de 4 o 5 clientes quedan menos de 4).
//   · El tercer nivel de la ficha (familia × semana en $/kg) NO va: mezcla productos de la
//     misma familia (la bandeja de 5 kg y la caja de 10 kg no valen lo mismo por kilo), y eso
//     rompe «lo mismo contra lo mismo». Lo que no alcanza queda sin juzgar y se cuenta.
//   · Semáforo de cada renglón contra SU corredor: rojo < piso ≤ amarillo < objetivo ≤ verde ≤
//     techo < azul.
//   · Por cliente: los bultos de cada color, la PLATA QUE FALTÓ PARA EL PISO = Σ bultos ×
//     (piso − precio) en los rojos (literal: lo que habrían pagado al precio del piso menos lo
//     que pagaron; sin el factor «D» de la ficha, que no se define), y el CUMPLIMIENTO DEL
//     OBJETIVO (el «Target Price Yield» de Vendavo) = 100 × Σ lo que pagó ÷ Σ bultos × objetivo.
//     Es un cociente de sumas como el índice de la base, así que su margen es EL MISMO método:
//     margenIndice() (semanas enteras, piso de sigmaModerada con dispersion() de la cartera,
//     95%). Hueco = !sólido = poca base, más de la mitad sin precio, o un margen que cruza 100.
//   · Con un cliente que paga como los demás, alrededor de 1 de cada 4 de sus bultos cae
//     debajo del piso (el piso deja abajo a la cuarta parte de los demás; con 4 a 8 clientes
//     por semana, entre 1 de cada 5 y 1 de cada 3). El % en rojo de TODOS juntos no es un
//     termómetro: con el corredor sin él, un grande que paga más le sube el piso a los demás
//     (en los datos de prueba da 33%). Lo que dice algo es POR CLIENTE y la plata.
//   · Lo sin precio (consignación sin liquidar) cuenta en lo remitido y nunca en el corredor;
//     se dice qué parte de cada semana está sin precio. Los precios raros (ctx.raros) ya
//     quedaron afuera del precio en la base y el catálogo los avisa.
//   · «Qué pedir la semana que viene» NO es una predicción: es lo que pagaron los clientes la
//     última semana con corredor, con su fecha.
//   · Lo que NO va, y por qué: el rombo y el ajuste con el Mercado Central (publica por kilo y
//     por especie, no por producto y envase; lo compara la herramienta «Contra el mercado»); la
//     «posición entre pares» de Pepper (con P10 y P90 de 4 a 6 clientes, los extremos son el
//     precio de un solo cliente; y dice lo mismo que el cumplimiento del objetivo); los
//     percentiles alternativos (P30, P10, P60, P90): con tan pocos clientes por semana, más
//     afuera del 25-75 vuelve a ser el precio de uno solo.

import {
  aRedondo, cerrarSuma, cerrarSumas, ventanaDe, ventanaTxt, valorDeBulto, itemTxt, fmtDia, unidadCelda, dispersion, margenIndice,
  hashTexto, sumar, MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA, NIVEL_MARGEN, nivelTxt,
  fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice, COLOR, esc, escTip, texto, svgDoc,
  anchoTexto, cortarTexto, escalaLineal, ejeX, ejeY, punto, tablaHtml, kpi,
  resultado, sinDatos, corto, pisoDeClientes, SIN_CLUSTER,
} from './sg_precios_analisis.js';

export const MIN_CLIENTES = 4;    // la ficha: con menos clientes con precio no se publica corredor
export const MIN_BULTOS = 30;     // la ficha: ni con menos de 30 bultos con precio
export const MIN_ANCLA = 2;       // dos semanas: cada semana con al menos 2 clientes
export const P_PISO = 0.25, P_OBJETIVO = 0.5, P_TECHO = 0.75;
export const FILAS_DEF = 15;
export const MAX_PUNTOS = 3;      // en «Productos», los puntos de los primeros 3 elegidos (con más, no se ve la franja)

// Los cuatro colores, en el orden en que se apilan. Validados con la herramienta de paletas
// (deuteranopía y protanopía ΔE ≥ 15, visión normal ≥ 26). El amarillo no llega a 3:1 contra el
// blanco: por eso cada tramo lleva su % escrito, su nombre en la leyenda y la tabla.
export const TRAMOS = [
  { id: 'rojo', t: 'Debajo del piso', col: 'Debajo del piso', color: COLOR.menos, tinta: '#ffffff' },
  { id: 'amarillo', t: 'Entre el piso y el objetivo', col: 'Piso a objetivo', color: COLOR.serie[3], tinta: COLOR.tinta },
  { id: 'verde', t: 'Entre el objetivo y el techo', col: 'Objetivo a techo', color: COLOR.serie[5], tinta: '#ffffff' },
  { id: 'azul', t: 'Arriba del techo', col: 'Arriba del techo', color: COLOR.serie[0], tinta: '#ffffff' },
];
const TR = Object.fromEntries(TRAMOS.map((t) => [t.id, t]));
// La franja del corredor es gris: es la referencia, no un cliente. Así los puntos de los elegidos
// (azul, naranja...) no se confunden con ella.
const BANDA = '#cfd4dc';          // la franja del corredor en «Productos»
const RAYA_OBJ = COLOR.tinta;     // la raya del objetivo
const BORDE_APROX = COLOR.neutro; // la franja aproximada: hueca y punteada

// anchoTexto mide la letra normal; en negrita, DM Sans ocupa hasta 8% más.
const NEGRITA = 1.08;
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const r1 = (v) => Math.round(v * 10) / 10;
const ceros = () => ({ rojo: 0, amarillo: 0, verde: 0, azul: 0 });
const plural = (n, uno, varios) => fmtNum(n) + ' ' + (n === 1 ? uno : varios);

// ══ LAS CUENTAS (puras: se prueban sueltas) ═════════════════════════════════════════════

// rs: [{ p, q }] ordenados por precio. P_x = el primer precio donde el acumulado de bultos
// llega al x% del total (la definición de la ficha: sin interpolar, siempre un precio que se
// pagó de verdad).
export function percentilPesado(rs, x) {
  let tot = 0;
  for (const r of rs || []) tot += r.q;
  if (!(tot > 0)) return null;
  const meta = x * tot * (1 - 1e-12);
  let acc = 0;
  for (const r of rs) { acc += r.q; if (acc >= meta) return r.p; }
  return rs[rs.length - 1].p;
}

export function corredorDe(rs) {
  return { piso: percentilPesado(rs, P_PISO), objetivo: percentilPesado(rs, P_OBJETIVO), techo: percentilPesado(rs, P_TECHO) };
}

// El color de un precio contra un corredor. Un precio justo en el piso ya es amarillo; justo en
// el objetivo, verde; justo en el techo, todavía verde.
const EPS = 1e-9;
export function tramoDe(p, c) {
  if (p < c.piso * (1 - EPS)) return 'rojo';
  if (p < c.objetivo * (1 - EPS)) return 'amarillo';
  if (p <= c.techo * (1 + EPS)) return 'verde';
  return 'azul';
}

// k: la clave de un cliente, o (con clusters) el Set de los clientes del cluster que se juzga.
const sinEl = (rs, k) => (k == null ? rs || [] : k instanceof Set ? (rs || []).filter((x) => !k.has(x.clave)) : (rs || []).filter((x) => x.clave !== k));
const cuantos = (rs) => new Set(rs.map((x) => x.clave)).size;
const porPrecio = (a, b) => (a.p - b.p) || cmp(a.clave, b.clave) || (a.q - b.q);

// El corredor de UNA semana con los renglones de rs, sin los del cliente k (k = null: todos).
// Devuelve el corredor, o { ok: false } con cuántos clientes y bultos había.
export function corredorSemana(rs, k = null) {
  const ref = sinEl(rs, k);
  const n = cuantos(ref), q = cerrarSuma(sumar(ref, (x) => x.q));
  if (n < MIN_CLIENTES || !(q >= MIN_BULTOS)) return { ok: false, n, q };
  return { ok: true, nivel: 'semana', n, q, ...corredorDe(ref) };
}

// Un nivel más arriba: la semana y la anterior. Cada precio se divide por lo del medio de SU
// semana (así no importa que la fruta haya subido o bajado de una semana a la otra), el
// corredor se arma con esos relativos y se vuelve a pesos con lo del medio de la semana que se
// juzga. Cada semana tiene que tener al menos MIN_ANCLA clientes, y las dos juntas el mínimo de
// la ficha. Si no alcanza, null.
export function corredorDosSemanas(rs, rsAntes, k = null) {
  const a = sinEl(rs, k), b = sinEl(rsAntes, k);
  if (cuantos(a) < MIN_ANCLA || cuantos(b) < MIN_ANCLA) return null;
  const mA = percentilPesado(a, P_OBJETIVO), mB = percentilPesado(b, P_OBJETIVO);
  if (!(mA > 0) || !(mB > 0)) return null;
  const rel = a.map((x) => ({ clave: x.clave, p: x.p / mA, q: x.q })).concat(b.map((x) => ({ clave: x.clave, p: x.p / mB, q: x.q })));
  const n = cuantos(rel), q = cerrarSuma(sumar(rel, (x) => x.q));
  if (n < MIN_CLIENTES || !(q >= MIN_BULTOS)) return null;
  rel.sort(porPrecio);
  const r = corredorDe(rel);
  return { ok: true, nivel: 'dos', n, q, mediana: mA, rel: r, piso: mA * r.piso, objetivo: mA * r.objetivo, techo: mA * r.techo };
}

export function semanaAnterior(lunes) {
  const d = new Date(String(lunes) + 'T00:00:00Z');
  if (isNaN(d)) return null;
  d.setUTCDate(d.getUTCDate() - 7);
  return d.toISOString().slice(0, 10);
}

// El corredor con que se juzga a k en una celda (o el publicado, con k = null): la semana si
// alcanza; si no, la semana con la anterior; si tampoco, null.
function corredorPara(celda, previa, k, falta = null) {
  const s = corredorSemana(celda.rs, k);
  if (s.ok) return s;
  const dos = corredorDosSemanas(celda.rs, previa ? previa.rs : [], k);
  if (!dos && falta) { if (s.n >= MIN_CLIENTES) falta.bultos = true; else falta.clientes = true; }
  return dos;
}

// El mínimo, dicho siempre entero: los clientes Y los bultos (un texto que nombra sólo a los
// clientes es falso cuando lo que faltó fueron bultos).
const MINIMO_TXT = MIN_CLIENTES + ' clientes con precio que sumen ' + MIN_BULTOS + ' bultos';
const MOTIVO_SIN = 'todo sin precio todavía';
// LA razón de que a un cliente con precio no se lo pudo juzgar nunca (regla 9: un motivo falso no
// va). falta: { clientes, bultos } — en alguna semana faltaron otros clientes / había otros 4 o
// más pero no sumaban los bultos. «Tampoco sumando la anterior» es cierto siempre: si alcanzaba,
// se lo juzgaba.
function motivoAfuera(c, tx, falta = {}) {
  if (!(c.qP > 0)) return c.qRaro > 0 && !(c.qSin > 0) ? 'su precio quedó afuera por raro' : MOTIVO_SIN;
  const quienes = tx.otros;
  const que = falta.bultos && !falta.clientes
    ? 'hubo otros ' + MIN_CLIENTES + ' ' + quienes + ' con precio en lo mismo la misma semana, pero entre ellos no llegaron a ' + MIN_BULTOS + ' bultos'
    : falta.bultos
      ? 'nunca hubo otros ' + MIN_CLIENTES + ' ' + quienes + ' con precio que sumaran ' + MIN_BULTOS + ' bultos de lo mismo la misma semana'
      : 'nunca hubo otros ' + MIN_CLIENTES + ' ' + quienes + ' con precio en lo mismo la misma semana';
  return que + ', y sumando la anterior tampoco alcanzó';
}

function nombreProducto(p) {
  return itemTxt(p.item) + (p.variosEnv ? ' (' + p.envase + ')' : '');
}

// ── CLIENTES O CLUSTERS (V1166) ───────────────────────────────────────────────────────────────
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de un
// cluster o comparar clusters entre sí». Con «Comparar: Clusters», a cada cluster se lo juzga como a
// un cliente: el corredor con que se lo juzga se arma con los renglones de los clientes que NO están
// en él (cada renglón de ésos, una sola vez: un cliente de otros dos clusters no pesa doble), y sus
// renglones son los de todos sus clientes. «Otros 4 clientes» se cuentan en CLIENTES distintos de
// afuera. Un cliente que está en dos clusters se juzga en los dos (contra corredores distintos); en
// los TOTALES (las fichas de arriba, cada semana de «Productos») cada renglón cuenta una sola vez:
// lo suyo se reparte en partes iguales entre los clusters suyos que lo juzgaron esa semana. Con
// «Sólo los del cluster X» (base 'c:<id>') la base llega como «sólo los elegidos» con los clientes
// del cluster: las cuentas no cambian, sólo los textos.
function textosDe(ctx) {
  const cl = ctx.unidad === 'clusters';
  const restr = ctx.baseRestringida != null ? !!ctx.baseRestringida : ctx.base === 'elegidos';
  const bc = !cl && restr && ctx.baseCluster ? ctx.baseCluster.nombre : null;
  return {
    clusters: cl, restringida: restr, baseCluster: bc,
    uno: cl ? 'cluster' : 'cliente', varios: cl ? 'clusters' : 'clientes',
    // «nunca hubo otros 4 … con precio en lo mismo la misma semana»
    otros: cl ? (restr ? 'clientes de los otros clusters elegidos' : 'clientes de afuera del cluster')
      : bc ? 'clientes del cluster «' + bc + '»' : restr ? 'elegidos' : 'clientes',
  };
}

// La misma mirada con todos los clusters elegidos (V1168), para medir la casualidad de los clusters con
// «Contra: todos los demás clientes» sin que dependa de cuáles se sacaron arriba. Cada cliente suma a
// todos sus clusters, y el que no está en ninguno, a «Sin cluster» (lo de armarContexto con todos
// elegidos). Con su propio _cache: lo guardado en el contexto es de las unidades elegidas.
function conTodosLosClusters(ctx) {
  const de = new Map();
  for (const c of ctx.clusters || []) {
    for (const k of c.claves) { if (!de.has(k)) de.set(k, []); de.get(k).push(c.clave); }
  }
  const sin = [SIN_CLUSTER];
  return { ...ctx, unidadesDe: (k) => de.get(k) || sin, esSeguido: () => true, _cache: new Map() };
}

// Pasos 1 y 2: los renglones de cada celda y el juicio de cada unidad. Aparte, para poder medir la
// misma cuenta de a un cliente (ctx.comoClientes()) y usarla de piso de la casualidad.
function juzgar(ctx, tx) {
  const porUnidades = tx.clusters;
  // La base mira al CLIENTE (¿sus renglones entran en el corredor?); la elección es de la UNIDAD
  // (¿se la juzga?). Con clientes, las dos son «elegido».
  const enBase = ctx.enBase || ((k) => !tx.restringida || ctx.esSeguido(k));
  const entraU = (u) => !tx.restringida || ctx.esSeguido(u);
  const unidadesDe = ctx.unidadesDe || ((k) => [k]);
  const miembros = ctx.miembros || ((u) => new Set([u]));
  // Lo de cada unidad (lo remitido, con y sin precio): la misma cuenta que porCliente() de la
  // base, sin los kilos, que acá no se usan y son lo caro (la herramienta tarda el doble).
  // El volumen VALORIZADO (regla 5: un bin y una caja no son «2») sale de valorDeBulto() de la
  // base, pedido una vez por celda y no por renglón: el valor de un bulto depende sólo del
  // producto, el envase y la semana, que son la celda.
  const pc = new Map();
  const pcDe = (u) => {
    let o = pc.get(u);
    if (!o) {
      o = { clave: u, nombre: ctx.nombre(u), q: 0, qP: 0, qSin: 0, qRaro: 0, vv: 0 };
      if (porUnidades) o._cli = new Set();
      pc.set(u, o);
    }
    return o;
  };

  // 1) Los renglones de cada celda (producto × envase × semana), de los que entran.
  const celdas = new Map(), productos = new Map();
  const noEntran = new Set();
  // LO REMITIDO DE LO QUE SE MIRA (V1168): los renglones de los clientes que están en alguna unidad que
  // se juzga, cada renglón una vez. Con clusters sacados arriba y «Contra: todos los demás clientes», los
  // clientes de un cluster sacado siguen armando el corredor (están en la base), pero no son de lo que
  // se mira: sumarlos acá hacía caer «Bultos juzgados» (con sólo Supermercados, su 100% se leía 23%).
  // Lo de TODOS los que arman el corredor va aparte (deBase), para el aviso de lo sin precio que puede
  // moverlo; `fuera` dice si alguno de ellos no es de lo que se mira. Con clientes, o sin nada sacado,
  // las dos cuentas son la misma.
  const remitido = { q: 0, qP: 0, qSin: 0 }, deBase = { q: 0, qP: 0, qSin: 0, fuera: false };
  const sumaRemitido = (o, r) => { o.q += r.q; if (r.conPrecio) o.qP += r.q; else if (!r.raro) o.qSin += r.q; };
  // Los productos que llevó lo que se mira: en «Productos» van sólo ésos, y su volumen es el de ellos.
  // El corredor de cada semana se sigue armando con todos los de la base.
  const prodMira = new Set();
  const compartidos = new Set();
  for (const r of ctx.filas) {
    const us = unidadesDe(r.clave);
    let seMira = false;
    for (const u of us) {
      const o = pcDe(u);
      o.q += r.q;
      if (r.conPrecio) o.qP += r.q; else if (r.raro) o.qRaro += r.q; else o.qSin += r.q;
      if (porUnidades) o._cli.add(r.clave);
      if (entraU(u)) seMira = true; else noEntran.add(u);
    }
    // Sólo entre los clusters que se juzgan (con «sólo los elegidos», los elegidos; revisión V1166).
    if (porUnidades && us.filter(entraU).length > 1) compartidos.add(r.clave);
    if (!enBase(r.clave)) continue;
    sumaRemitido(deBase, r);
    if (seMira) sumaRemitido(remitido, r); else deBase.fuera = true;
    const v = ventanaDe(r.fecha, 'semana');
    const prod = r.item + '|' + r.env;
    const k = prod + '|' + v;
    let c = celdas.get(k);
    if (!c) {
      c = { key: k, prod, item: r.item, env: r.env, familia: r.familia, ventana: v, rs: [], qP: 0, qSin: 0, qRaro: 0, muestra: r, qCli: new Map() };
      celdas.set(k, c);
    }
    let p = productos.get(prod);
    if (!p) {
      p = { prod, item: r.item, env: r.env, familia: r.familia, producto: r.producto, q: 0, qP: 0, qSin: 0, vv: 0, envases: new Map(), celdas: [] };
      productos.set(prod, p);
    }
    c.qCli.set(r.clave, (c.qCli.get(r.clave) || 0) + r.q);
    p.envases.set(r.envase, (p.envases.get(r.envase) || 0) + r.q);
    if (r.conPrecio) c.rs.push({ clave: r.clave, p: r.imp / r.q, q: r.q, imp: r.imp });
    if (r.conPrecio) c.qP += r.q; else if (r.raro) c.qRaro += r.q; else c.qSin += r.q;
    if (seMira) {
      prodMira.add(prod);
      p.q += r.q;
      if (r.conPrecio) p.qP += r.q; else if (!r.raro) p.qSin += r.q;
    }
  }
  const valor = valorDeBulto(ctx);
  for (const c of celdas.values()) {
    c.rs.sort(porPrecio);
    const vb = valor(c.muestra) || 0;
    for (const [k, q] of c.qCli) {
      const us = unidadesDe(k);
      for (const u of us) pc.get(u).vv += q * vb;
      if (us.some(entraU)) productos.get(c.prod).vv += q * vb;
    }
    delete c.muestra; delete c.qCli;
  }
  for (const c of celdas.values()) cerrarSumas(c);
  for (const p of productos.values()) cerrarSumas(p);
  cerrarSumas(remitido); cerrarSumas(deBase);
  for (const o of pc.values()) {
    cerrarSumas(o);
    o.cobPrecio = o.q > 0 ? aRedondo(o.qP / o.q) : 0;
    if (porUnidades) { o.nClientes = o._cli.size; delete o._cli; }
  }
  // El nombre de cada producto: si el mismo producto viene en dos envases, va con el envase.
  const porItem = new Map();
  for (const p of productos.values()) porItem.set(p.item, (porItem.get(p.item) || 0) + 1);
  for (const p of productos.values()) {
    p.envase = [...p.envases.entries()].sort((a, b) => (b[1] - a[1]) || cmp(a[0], b[0]))[0][0] || p.env;
    p.variosEnv = porItem.get(p.item) > 1;
    p.nombre = nombreProducto(p);
    delete p.envases;
  }

  // 2) El corredor publicado de cada celda (todos) y el de cada unidad (sin ella: con clusters,
  //    sin NINGUNO de sus clientes).
  const clientes = new Map();
  const cli = (k) => {
    let o = clientes.get(k);
    if (!o) {
      o = { clave: k, nombre: ctx.nombre(k), qJ: 0, qAprox: 0, por: ceros(), plata: 0, plataAprox: 0, imp: 0, aObj: 0, cs: [] };
      clientes.set(k, o);
    }
    return o;
  };
  const tot = { qJ: 0, qAprox: 0, por: ceros(), plata: 0, plataAprox: 0, imp: 0, aObj: 0 };
  const familiasJ = new Set();
  // Por qué no se pudo juzgar a cada uno (para que el motivo de «afuera» sea LA razón).
  const faltas = new Map();
  for (const c of celdas.values()) {
    const previa = celdas.get(c.prod + '|' + semanaAnterior(c.ventana)) || null;
    c.nClientes = cuantos(c.rs);
    c.corredor = c.rs.length ? corredorPara(c, previa, null) : null;
    c.previa = previa ? previa.ventana : null;
    c.por = ceros(); c.qJ = 0; c.plata = 0; c.juzgados = new Map();
    const claves = [...new Set(c.rs.map((x) => x.clave))].sort(cmp);
    const us = porUnidades ? [...new Set(claves.flatMap((k) => unidadesDe(k)))].filter(entraU).sort(cmp) : claves;
    const conCorredor = [];
    for (const u of us) {
      if (!faltas.has(u)) faltas.set(u, {});
      const cor = corredorPara(c, previa, porUnidades ? miembros(u) : u, faltas.get(u));
      if (cor) conCorredor.push([u, cor]);
    }
    // Con clusters: en cuántos clusters juzgados está cada cliente en esta celda (los totales
    // reparten lo suyo para contar cada renglón una sola vez).
    let veces = null;
    if (porUnidades) {
      veces = new Map();
      for (const [u] of conCorredor) for (const k of miembros(u)) veces.set(k, (veces.get(k) || 0) + 1);
    }
    for (const [u, cor] of conCorredor) {
      const o = cli(u);
      familiasJ.add(c.familia);
      const mios = porUnidades ? miembros(u) : null;
      const x = { q: 0, imp: 0, aObj: 0, por: ceros(), plata: 0, cor };
      // xw: lo mismo, con cada renglón repartido entre los clusters que lo juzgaron (para los totales).
      const xw = porUnidades ? { q: 0, imp: 0, aObj: 0, por: ceros(), plata: 0 } : x;
      for (const r of c.rs) {
        if (porUnidades ? !mios.has(r.clave) : r.clave !== u) continue;
        const t = tramoDe(r.p, cor);
        x.por[t] += r.q;
        if (t === 'rojo') x.plata += r.q * (cor.piso - r.p);
        x.q += r.q; x.imp += r.imp; x.aObj += r.q * cor.objetivo;
        if (porUnidades) {
          const w = 1 / veces.get(r.clave);
          xw.por[t] += r.q * w;
          if (t === 'rojo') xw.plata += r.q * (cor.piso - r.p) * w;
          xw.q += r.q * w; xw.imp += r.imp * w; xw.aObj += r.q * cor.objetivo * w;
        }
      }
      c.juzgados.set(u, x);
      for (const t of TRAMOS) { o.por[t.id] += x.por[t.id]; c.por[t.id] += xw.por[t.id]; tot.por[t.id] += xw.por[t.id]; }
      o.plata += x.plata; c.plata += xw.plata; tot.plata += xw.plata;
      o.qJ += x.q; c.qJ += xw.q; tot.qJ += xw.q;
      o.imp += x.imp; o.aObj += x.aObj; tot.imp += xw.imp; tot.aObj += xw.aObj;
      if (cor.nivel === 'dos') { o.qAprox += x.q; tot.qAprox += xw.q; o.plataAprox += x.plata; tot.plataAprox += xw.plata; }
      o.cs.push({ key: c.key, ventana: c.ventana, imp: x.imp, aRef: x.aObj, qP: x.q });
    }
  }
  return { pc, celdas, productos, prodMira, clientes, tot, familiasJ, faltas, entraU, noElegidos: noEntran.size, remitido, remitidoBase: deBase, compartidos: compartidos.size };
}

// ══ LA HERRAMIENTA ══════════════════════════════════════════════════════════════════════
const corredor = {
  id: 'corredor',
  titulo: 'Corredor de precios: piso, objetivo y techo',
  corto: 'Corredor de precios',
  grupo: 'mesa',
  orden: 10,
  origen: 'Las guías de precio por segmento de los programas de pricing (Pricefx, Zilliant, Vendavo y PROS) y el «PeerPricing» de Simon-Kucher: lo que pagaron los demás clientes por lo mismo, esa semana, marca un piso, un objetivo y un techo. La regla de mesa de Pricefx: abrir en el techo, cerrar en el objetivo y no bajar del piso.',
  pregunta: 'Para cada producto y semana, ¿qué precio es bajo, cuál es el normal y cuál es bueno, según lo que pagaron los demás? ¿A quién se le vendió debajo del piso, y cuánta plata faltó para llegar?',
  comoSeLee: [
    '**El corredor** de un producto, en su envase y en una semana, sale de lo que pagaron los clientes: **el piso** deja abajo a la cuarta parte de los bultos, **el objetivo** es lo del medio y **el techo** deja arriba a la cuarta parte. Cuentan los bultos, no los remitos.',
    'A cada cliente se lo juzga con el corredor **de los demás, sin él**: el más grande no se esconde en lo que pagó él mismo.',
    'Hace falta que esa semana **otros ' + MIN_CLIENTES + ' clientes** hayan llevado lo mismo con precio y que sumen **' + MIN_BULTOS + ' bultos**. Si no alcanza, se suma **la semana anterior**, poniendo cada precio contra lo del medio de su semana: eso es **aproximado** y se avisa.',
    'Cada renglón cae en un color: **rojo**, debajo del piso; **amarillo**, entre el piso y el objetivo; **verde**, entre el objetivo y el techo; **azul**, arriba del techo.',
    'En **«Clientes»**, cada barra es todo lo que se le juzgó a un cliente, partido por color, y arriba van a los que más se les vendió debajo del piso. La raya marca **1 de cada 4**: más o menos lo que le toca en rojo a uno que paga como los demás.',
    '**Faltó para el piso** es lo que habrían pagado esos bultos al precio del piso, menos lo que pagaron. **Contra el objetivo**, en el globito de cada barra y en la tabla: 100 = pagó lo del medio de los demás; 96 = 4% menos.',
    'Una barra **hueca** tiene poca base, más de la mitad de lo suyo sin precio, o una diferencia que puede ser casualidad: no decidir con ella todavía.',
    'Lo que está **sin precio** (consignación sin liquidar) cuenta en lo remitido y nunca en el corredor.',
    'En **«Productos»**, cada semana tiene su franja, del piso al techo, con una raya en el objetivo; arriba dice **lo que pagaron los clientes la última semana con datos**: es una referencia, no una predicción. Los puntos son los primeros ' + MAX_PUNTOS + ' clientes elegidos.',
    'Un clic en una barra, en un nombre o en un punto abre la ficha del cliente.',
  ],
  usa: ['base'],
  // V1166: juzga clientes o clusters (cada cluster, con el corredor de los clientes de afuera de él).
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'vista', t: 'Ver', tipo: 'seg', def: 'clientes', opciones: [{ v: 'clientes', t: 'Clientes' }, { v: 'productos', t: 'Productos' }] },
    { id: 'filas', t: 'Cuántos se ven', tipo: 'seg', def: '15', opciones: [{ v: '15', t: 'Los 15 que más llevan' }, { v: '30', t: 'Los 30' }, { v: 'todos', t: 'Todos' }] },
  ],

  analizar(ctx, op = {}) {
    const base = ctx.base;
    const tx = textosDe(ctx);
    const J = juzgar(ctx, tx);
    const { pc, celdas, productos, clientes, tot, familiasJ, faltas, entraU } = J;

    // 3) Cada cliente (o cluster): lo suyo, el cumplimiento del objetivo y su margen (el método de
    //    la base). Con clusters, la casualidad tiene de piso la de los clientes (la misma cuenta, de
    //    a un cliente, con la misma base): pisoDeClientes de la base.
    let disp = dispersion([...clientes.values()].map((o) => o.cs));
    if (tx.clusters && ctx.comoClientes) {
      // V1168: con «Contra: todos los demás clientes», la de los clusters se mide con TODOS, también los
      // sacados arriba (como hasta la V1167, cuando entraban todos): cada uno que queda se compara contra
      // los mismos de siempre, y sacar a otro no le puede cambiar el margen de error.
      if (!tx.restringida && (ctx.sacados || []).length) {
        disp = dispersion([...juzgar(conTodosLosClusters(ctx), tx).clientes.values()].map((o) => o.cs));
      }
      const cc = juzgar(ctx.comoClientes(), textosDe(ctx.comoClientes()));
      disp = pisoDeClientes(disp, dispersion([...cc.clientes.values()].map((o) => o.cs)));
    }
    const juzgados = [], afuera = [];
    for (const c of pc.values()) {
      if (!entraU(c.clave)) continue;
      const o = clientes.get(c.clave);
      const comun = { clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, qRaro: c.qRaro, vv: c.vv, cobPrecio: c.cobPrecio, seguido: ctx.esSeguido(c.clave),
        ...(tx.clusters ? { nClientes: c.nClientes } : {}) };
      if (!o || !(o.qJ > 0)) { afuera.push({ ...comun, motivo: motivoAfuera(c, tx, faltas.get(c.clave)) }); continue; }
      o.cs.sort((a, b) => cmp(a.key, b.key));
      const ic = margenIndice(o.cs, { semilla: hashTexto('corredor|' + c.clave), sigma: disp });
      o.qJ = cerrarSuma(o.qJ);
      const pocaBase = o.qJ < MIN_BULTOS_COMPARABLES || o.cs.length < MIN_CELDAS;
      const provisorio = c.cobPrecio < COBERTURA_MINIMA;
      const firme = !!(ic && (ic.lo > 100 || ic.hi < 100));
      const parte = {};
      for (const t of TRAMOS) parte[t.id] = aRedondo(o.por[t.id] / o.qJ);   // V1176: la mitad justa es 0,5, también con la EQ
      juzgados.push({
        ...comun, qJ: o.qJ, qAprox: cerrarSuma(o.qAprox), por: o.por, parte, plata: o.plata, plataAprox: o.plataAprox, imp: o.imp, aObj: o.aObj,
        cumplimiento: o.aObj > 0 ? aRedondo(o.imp / o.aObj * 100) : null, ic, nCeldas: o.cs.length,
        semanas: new Set(o.cs.map((x) => x.ventana)).size,
        pocaBase, provisorio, firme, solido: !pocaBase && firme && !provisorio,
        sinCorredor: Math.max(0, c.qP - o.qJ),
      });
    }

    // 4) Cada producto: sus semanas, y la última con corredor (la guía). Van los que llevó lo que se
    //    mira (V1168): con clusters sacados y «Contra: todos los demás clientes», un producto que sólo
    //    llevaron clientes de clusters sacados no es de lo que se mira, aunque tenga corredor. Las
    //    semanas de cada uno, y su corredor, son las de todos los que lo arman.
    for (const c of [...celdas.values()].sort((a, b) => cmp(a.key, b.key))) productos.get(c.prod).celdas.push(c);
    const listaProd = [...productos.values()].filter((p) => J.prodMira.has(p.prod));
    for (const p of listaProd) {
      p.celdas.sort((a, b) => cmp(a.ventana, b.ventana));
      p.por = ceros(); p.qJ = 0; p.plata = 0;
      for (const c of p.celdas) { for (const t of TRAMOS) p.por[t.id] += c.por[t.id]; p.qJ += c.qJ; p.plata += c.plata; }
      p.guia = [...p.celdas].reverse().find((c) => c.corredor) || null;
      p.semanasConCorredor = p.celdas.filter((c) => c.corredor).length;
    }
    listaProd.sort((a, b) => (b.vv - a.vv) || (b.q - a.q) || cmp(a.prod, b.prod));

    // Lo remitido de los que entran. Con clusters, renglón por renglón (un cliente de dos clusters
    // está en los dos, y sumar por cluster lo contaría dos veces), y sólo lo de los clientes de los
    // clusters que se juzgan (V1168: no lo de los clusters sacados arriba).
    const R0 = J.remitido;
    const qTot = cerrarSuma(tx.clusters ? R0.q : sumar(juzgados, (x) => x.q) + sumar(afuera, (x) => x.q));
    const qP = cerrarSuma(tx.clusters ? R0.qP : sumar(juzgados, (x) => x.qP) + sumar(afuera, (x) => x.qP));
    const qSin = cerrarSuma(tx.clusters ? R0.qSin : sumar(juzgados, (x) => x.qSin) + sumar(afuera, (x) => x.qSin));
    // El corredor lo arman TODOS los de la base: con clusters sacados y «Contra: todos los demás
    // clientes», también clientes que no están en ningún cluster elegido. Lo sin precio de todos ellos
    // es lo que puede moverlo cuando se liquide, y el aviso habla de eso (V1168). null: son los mismos
    // que se miran, y alcanza con lo de arriba.
    const RB = J.remitidoBase;
    const corredorTodos = tx.clusters && RB.fuera ? { q: RB.q, qP: RB.qP, qSin: RB.qSin } : null;
    const vista = op.vista === 'productos' ? 'productos' : 'clientes';
    const tope = op.filas === 'todos' ? null : (Number(op.filas) > 0 ? Math.floor(Number(op.filas)) : FILAS_DEF);
    return {
      vista, tope, base, noElegidos: J.noElegidos, nElegidos: ctx.seguidos.length, familiasJuzgadas: familiasJ.size,
      clientes: juzgados, afuera, productos: listaProd,
      tot: { ...tot, qJ: cerrarSuma(tot.qJ), qAprox: cerrarSuma(tot.qAprox), cumplimiento: tot.aObj > 0 ? aRedondo(tot.imp / tot.aObj * 100) : null, qTot, qP, qSin },
      hayFilas: ctx.filas.length > 0,
      faltan: ctx.seguidos.filter((k) => !pc.has(k)).map((k) => ({ clave: k, nombre: ctx.nombre(k) })),
      seguidos: ctx.seguidos.slice(),
      // Con clusters, el orden de TODOS (también los sacados arriba), para que el color de cada uno sea
      // suyo y no cambie al sacar otro (V1168).
      ordenColor: tx.clusters && ctx.conTodas ? (ctx.conTodas().unidades || []).slice() : null,
      // Qué se compara (V1166): los textos, cuántas unidades tienen remitos, cuántos elegidos tienen
      // remitos (con «Sólo los del cluster X», los clientes del cluster), los clientes que están en
      // más de un cluster y la casualidad con que se midió el margen.
      unidad: tx.clusters ? 'clusters' : 'clientes', basePedida: ctx.basePedida || base, tx,
      nUnidades: pc.size, nElegidosConRemitos: ctx.seguidos.filter((k) => pc.has(k)).length,
      compartidos: J.compartidos, casualidad: disp,
      // V1168, con clusters: cuántos se sacaron arriba (los vacíos dicen «elegí arriba» y no «armá otro
      // cluster») y lo de todos los que arman el corredor, si no son sólo los que se miran.
      ...(tx.clusters ? { sacados: (ctx.sacados || []).length, corredorTodos } : {}),
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    if (!d.hayFilas) {
      return sinDatos('No hay remitos para mirar', 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    }
    const avisos = avisosDe(d);
    // «Productos» se dibuja aunque no se haya podido juzgar a nadie: con 4 clientes justos la
    // franja de la semana se publica (van todos), pero a cada uno le quedan 3 para juzgarlo.
    let dib;
    if (d.vista === 'productos') {
      dib = dibujoProductos(d, W);
      if (!dib) {
        return resultado({ vacio: { titulo: 'Ningún producto tuvo corredor', texto: textoVacio(d, true) },
          tabla: tablaProductos(d, W), avisos });
      }
    } else {
      if (!d.clientes.length) {
        return resultado({ vacio: { titulo: 'No hay con qué armar el corredor', texto: textoVacio(d) },
          tabla: tablaClientes(d, W), avisos });
      }
      dib = dibujoClientes(d, W);
    }
    return resultado({
      svg: dib.svg, alto: dib.alto, kpis: kpisDe(d), avisos, notas: notasDe(d, dib), leyenda: dib.leyenda,
      tabla: d.vista === 'productos' ? tablaProductos(d, W) : tablaClientes(d, W),
      datos: dib.datos,
    });
  },
};

// ══ «CLIENTES»: UNA BARRA POR CLIENTE, PARTIDA POR COLOR ══════════════════════════════════
const FILA = 30, BARRA = 22, CABEZA = 38;

function clientesVisibles(d) {
  // «Los que más llevan»: por volumen VALORIZADO (cada bulto a lo que se pagó por lo mismo esa
  // semana), no por bultos: un bin de sandía y una caja de damasco no son «2» (regla 5).
  const porQ = d.clientes.slice().sort((a, b) => (b.vv - a.vv) || (b.qJ - a.qJ) || cmp(a.nombre, b.nombre) || cmp(a.clave, b.clave));
  const ven = new Set(porQ.filter((c, i) => d.tope == null || i < d.tope || c.seguido).map((c) => c.clave));
  return d.clientes.filter((c) => ven.has(c.clave))
    .sort((a, b) => (b.parte.rojo - a.parte.rojo) || (b.qJ - a.qJ) || cmp(a.nombre, b.nombre) || cmp(a.clave, b.clave));
}

function dibujoClientes(d, W) {
  const filas = clientesVisibles(d);
  const ocultos = d.clientes.length - filas.length;
  // A lo ancho: el nombre (lo que pide el más largo, sin pasar de un tercio), la barra y la plata.
  const largo = Math.max(...filas.map((c) => anchoTexto(c.nombre, 11.5) * (c.seguido ? NEGRITA : 1) + 18));
  const nombreW = Math.round(Math.max(90, Math.min(220, W * 0.34, largo)));
  const plataTxt = (c) => (c.plata > 0.5 ? fmtPlataCorta(c.plata) : '—');
  const valW = Math.max(...filas.map((c) => anchoTexto(plataTxt(c), 11)));
  // La columna de la plata lleva su nombre entero si hay lugar (en un teléfono, «Faltó»).
  const cabPlata = W >= 600 ? 'Faltó para el piso' : 'Faltó';
  const plataW = Math.ceil(Math.max(valW, anchoTexto(cabPlata, 11) * NEGRITA) + 8);
  const XB0 = nombreW + 8, XB1 = W - plataW - 10, BW = XB1 - XB0;
  const xDe = (f) => XB0 + f * BW;
  let s = '';

  // La cabecera: de qué se trata la columna del nombre, la raya del 1 de cada 4 y la plata.
  const tx = d.tx || textosDe({ base: d.base });
  s += texto(8, 14, tx.clusters ? 'Clusters' : 'Clientes', { tam: 11, color: COLOR.tinta2, peso: 600 });
  const sub = ['los de más rojo, arriba', 'más rojo, arriba'].find((t) => anchoTexto(t, 10.5) <= nombreW - 10) || 'más rojo, arriba';
  s += texto(8, 29, cortarTexto(sub, nombreW - 10, 10.5), { tam: 10.5, color: COLOR.tinta2 });
  const x25 = xDe(0.25);
  const et = '1 de cada 4', wEt = anchoTexto(et, 11) * NEGRITA;
  s += texto(Math.max(XB0 + wEt / 2, Math.min(XB1 - wEt / 2, x25)), 29, et, { tam: 11, color: COLOR.tinta2, ancla: 'middle', peso: 600 });
  s += texto(W - 4, 29, cabPlata, { tam: 11, color: COLOR.tinta2, ancla: 'end', peso: 600 });
  const yFin = CABEZA + filas.length * FILA;
  // La raya va DETRÁS de las barras: se ve entre una fila y otra y nunca tapa un número.
  s += '<line class="cpr-cor-ref" x1="' + r1(x25) + '" x2="' + r1(x25) + '" y1="' + (CABEZA - 6) + '" y2="' + r1(yFin) + '" stroke="' + COLOR.tinta2 + '" stroke-width="1.5" stroke-dasharray="6 4"/>';

  filas.forEach((c, i) => {
    const y = CABEZA + i * FILA;
    const yb = y + (FILA - BARRA) / 2;
    const tip = tipCliente(c, d);
    // El nombre: los elegidos con una raya a la izquierda y en negrita.
    s += '<g class="cpr-m" data-tip="' + escTip(tip) + '" data-clave="' + esc(c.clave) + '">'
      + '<rect x="0" y="' + r1(y + 1) + '" width="' + r1(nombreW) + '" height="' + (FILA - 2) + '" fill="transparent"/>'
      + (c.seguido ? '<rect class="cpr-cor-eleg" x="0" y="' + r1(y + 7) + '" width="3" height="' + (FILA - 14) + '" rx="1.5" fill="' + COLOR.tinta + '"/>' : '')
      + texto(8, y + 19, cortarTexto(c.nombre, (nombreW - 14) / (c.seguido ? NEGRITA : 1), 11.5), { tam: 11.5, color: c.solido ? COLOR.tinta : COLOR.tinta2, peso: c.seguido ? 700 : 400 })
      + '</g>';
    // Los cuatro tramos, cada uno su bloque, con 2 px de aire entre uno y otro.
    let acc = 0;
    const partes = TRAMOS.filter((t) => c.por[t.id] > 0);
    partes.forEach((t, j) => {
      const f0 = acc, f1 = acc + c.parte[t.id];
      acc = f1;
      const x0 = xDe(f0) + (j > 0 ? 1 : 0), x1 = xDe(f1) - (j < partes.length - 1 ? 1 : 0), w = x1 - x0;
      if (w < 0.5) return;
      const rx = Math.min(4, w / 2);
      const hueco = !c.solido;
      const caja = hueco
        ? '<rect x="' + r1(x0 + 0.75) + '" y="' + r1(yb + 0.75) + '" width="' + r1(Math.max(0, w - 1.5)) + '" height="' + (BARRA - 1.5) + '" rx="' + r1(rx) + '" fill="#fff" stroke="' + t.color + '" stroke-width="1.5"/>'
        : '<rect x="' + r1(x0) + '" y="' + r1(yb) + '" width="' + r1(w) + '" height="' + BARRA + '" rx="' + r1(rx) + '" fill="' + t.color + '"/>';
      const pct = fmtPct(c.parte[t.id] * 100);
      const rot = anchoTexto(pct, 11) + 8 <= w ? texto(x0 + 4, yb + 15, pct, { tam: 11, color: hueco ? COLOR.tinta : t.tinta, peso: 600 }) : '';
      s += '<g class="cpr-m" data-tip="' + escTip(tipTramo(c, t)) + '" data-clave="' + esc(c.clave) + '" data-tramo="' + t.id + '">' + caja + rot + '</g>';
    });
    s += '<g class="cpr-m" data-tip="' + escTip(tipPlata(c)) + '" data-clave="' + esc(c.clave) + '">'
      + '<rect x="' + r1(XB1 + 2) + '" y="' + r1(y + 1) + '" width="' + r1(W - XB1 - 2) + '" height="' + (FILA - 2) + '" fill="transparent"/>'
      + texto(W - 4, y + 19, plataTxt(c), { tam: 11, color: COLOR.tinta, ancla: 'end' }) + '</g>';
  });
  let alto = yFin + 6;
  if (ocultos > 0) {
    s += texto(8, alto + 12, 'y ' + plural(ocultos, tx.uno + ' más', tx.varios + ' más') + ' en la tabla', { tam: 11, color: COLOR.tinta2 });
    alto += 20;
  }
  const H = Math.round(alto + 4);
  const svg = svgDoc({ ancho: W, alto: H, titulo: 'Corredor de precios: ' + plural(filas.length, tx.uno, tx.varios),
    desc: 'Cada barra es un ' + tx.uno + ': qué parte de sus bultos quedó debajo del piso, entre el piso y el objetivo, entre el objetivo y el techo, y arriba del techo.',
    cuerpo: s });
  return {
    svg, alto: H, ocultos,
    leyenda: TRAMOS.map((t) => ({ color: t.color, t: t.t })).concat([{ color: COLOR.tinta2, hueco: true, t: 'Hueca: no decidir con ella todavía' }]),
    datos: { vista: 'clientes', ancho: W, filas: filas.map((c) => c.clave), ocultos },
  };
}

// ══ «PRODUCTOS»: EL CORREDOR DE CADA SEMANA, UN CUADRITO POR PRODUCTO ══════════════════════
const PANEL_MIN = 300, SEP = 16, ALTO_PLOT = 96;

function dibujoProductos(d, W) {
  const conCorr = d.productos.filter((p) => p.semanasConCorredor > 0);
  if (!conCorr.length) return null;
  const vis = d.tope == null ? conCorr : conCorr.slice(0, d.tope);
  const ocultos = d.productos.length - vis.length;
  const nc = Math.max(1, Math.min(4, Math.floor((W + SEP) / (PANEL_MIN + SEP)), vis.length));
  const pw = (W - (nc - 1) * SEP) / nc;
  // Las semanas son las mismas para todos los cuadritos: se comparan mirando de arriba abajo.
  const semanas = [...new Set(vis.flatMap((p) => p.celdas.map((c) => c.ventana)))].sort(cmp);
  const iSem = new Map(semanas.map((v, i) => [v, i]));
  // Los clientes elegidos, cada uno con su color (por quién es, nunca por puesto). Con clusters, el
  // color es del cluster: su lugar entre todos, también los sacados arriba (V1168), así sacar uno no
  // les cambia el color a los que quedan (si hay más clusters que colores, su lugar entre los elegidos).
  // Puntos, sólo de los primeros MAX_PUNTOS: con seis por semana no se ve la franja.
  const lugar = d.ordenColor && d.ordenColor.length <= COLOR.serie.length ? new Map(d.ordenColor.map((k, i) => [k, i])) : null;
  const colorEleg = new Map(d.seguidos.slice(0, MAX_PUNTOS).map((k, i) => [k, COLOR.serie[lugar && lugar.has(k) ? lugar.get(k) : i]]));
  const nombreDe = new Map(d.clientes.map((c) => [c.clave, c.nombre]).concat(d.afuera.map((c) => [c.clave, c.nombre])));
  const conPuntos = new Set();
  const altoPanel = 44 + ALTO_PLOT + 26;
  let s = '';
  vis.forEach((p, n) => {
    const col = n % nc, fila = Math.floor(n / nc);
    const x0 = col * (pw + SEP), y0 = fila * (altoPanel + 14);
    // La escala de la plata, propia de cada producto (cada uno vale distinto).
    const vals = [];
    for (const c of p.celdas) {
      if (c.corredor) vals.push(c.corredor.piso, c.corredor.techo);
      for (const [k, x] of c.juzgados) if (colorEleg.has(k)) vals.push(x.imp / x.q);
    }
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = Math.max((hi - lo) * 0.12, hi * 0.03);
    lo = Math.max(0, lo - pad); hi += pad;
    const ticks = escalaLineal(lo, hi, 0, 1).ticks(3);
    // Todas las marcas en la misma unidad: si alguna pasa de 10 mil, todas en «mil» ($ 8 mil, no $ 8.000).
    const enMil = Math.max(...ticks) >= 1e4;
    const fmtY = (v) => (enMil && v >= 1000 && v < 1e4 ? '$ ' + fmtNum(v / 1e3, v % 1000 ? 1 : 0) + ' mil' : fmtPlataCorta(v));
    const ml = Math.ceil(Math.max(...ticks.map((t) => anchoTexto(fmtY(t), 11))) + 10);
    // A la derecha queda lugar para la mitad de la última fecha (que va centrada en su semana).
    const px0 = x0 + ml, px1 = x0 + pw - 14;
    const py0 = y0 + 44, py1 = py0 + ALTO_PLOT;
    const sy = escalaLineal(lo, hi, py1, py0);
    const paso = (px1 - px0) / semanas.length;
    const sx = escalaLineal(-0.5, semanas.length - 0.5, px0, px1);
    const bw = Math.max(3, Math.min(16, paso * 0.72));

    // El título y la guía: lo que pagaron los clientes la última semana con corredor.
    s += texto(x0 + 2, y0 + 13, cortarTexto(p.nombre, (pw - 4) / NEGRITA, 11.5), { tam: 11.5, color: COLOR.tinta, peso: 700 });
    s += '<g class="cpr-m" data-tip="' + escTip(tipGuia(p)) + '">' + texto(x0 + 2, y0 + 29, guiaTxt(p, pw - 4), { tam: 10.5, color: COLOR.tinta2 }) + '</g>';
    s += ejeY(sy, { x: px0, x1: px1, ticks, fmt: fmtY });
    const marcas = marcasSemana(semanas, px1 - px0);
    s += ejeX(sx, { y: py1, ticks: marcas, fmt: (i) => fmtDia(semanas[i]), grilla: false });

    for (const c of p.celdas) {
      const i = iSem.get(c.ventana);
      const cx = sx(i);
      const tip = tipSemana(p, c);
      let g = '<g class="cpr-m" data-tip="' + escTip(tip) + '"><rect x="' + r1(cx - paso / 2) + '" y="' + r1(py0) + '" width="' + r1(paso) + '" height="' + ALTO_PLOT + '" fill="transparent" class="cpr-hit"/>';
      if (c.corredor) {
        const k = c.corredor, yT = sy(k.techo), yP = sy(k.piso), yO = sy(k.objetivo);
        const h = Math.max(2, yP - yT);
        g += k.nivel === 'dos'
          ? '<rect x="' + r1(cx - bw / 2 + 0.75) + '" y="' + r1(yT) + '" width="' + r1(bw - 1.5) + '" height="' + r1(h) + '" rx="2" fill="#fff" stroke="' + BORDE_APROX + '" stroke-width="1.5" stroke-dasharray="3 2"/>'
          : '<rect x="' + r1(cx - bw / 2) + '" y="' + r1(yT) + '" width="' + r1(bw) + '" height="' + r1(h) + '" rx="2" fill="' + BANDA + '"/>';
        g += '<line x1="' + r1(cx - bw / 2 - 1) + '" x2="' + r1(cx + bw / 2 + 1) + '" y1="' + r1(yO) + '" y2="' + r1(yO) + '" stroke="' + RAYA_OBJ + '" stroke-width="2"/>';
      }
      s += g + '</g>';
    }
    // Los puntos de los elegidos: lo que pagó cada uno esa semana (su precio medio). Cada uno un
    // poco corrido a su lado, siempre el mismo, para que dos precios parecidos no se tapen.
    const corre = Math.min(4, paso * 0.2);
    for (const c of p.celdas) {
      const cx = sx(iSem.get(c.ventana));
      [...colorEleg].forEach(([k, color], j) => {
        const x = c.juzgados.get(k);
        if (!x || !(x.q > 0)) return;
        conPuntos.add(k);
        s += punto(cx + (j - (colorEleg.size - 1) / 2) * corre, sy(x.imp / x.q), { r: 4, color, tip: tipPunto(nombreDe.get(k) || k, p, c, x, !!(d.tx && d.tx.clusters)), clave: k });
      });
    }
  });
  const filasPan = Math.ceil(vis.length / nc);
  let alto = filasPan * (altoPanel + 14) - 14 + 4;
  if (ocultos > 0) {
    s += texto(2, alto + 14, 'y ' + plural(ocultos, 'producto más', 'productos más') + ' en la tabla', { tam: 11, color: COLOR.tinta2 });
    alto += 22;
  }
  const H = Math.round(alto + 4);
  const svg = svgDoc({ ancho: W, alto: H, titulo: 'Corredor de precios por semana de ' + plural(vis.length, 'producto', 'productos'),
    desc: 'Cada cuadrito es un producto; cada semana, una franja del piso al techo con una raya en el objetivo.', cuerpo: s });
  const leyenda = [
    { color: BANDA, t: 'Del piso al techo' },
    { color: RAYA_OBJ, linea: true, t: 'Objetivo' },
    { color: BORDE_APROX, hueco: true, t: 'Aproximado: con la semana anterior' },
  ].concat([...colorEleg].filter(([k]) => conPuntos.has(k)).map(([k, color]) => ({ color, t: nombreDe.get(k) || k })));
  return { svg, alto: H, ocultos, leyenda, datos: { vista: 'productos', ancho: W, productos: vis.map((p) => p.prod), ocultos, columnas: nc } };
}

// Qué semanas llevan su fecha abajo: las que entran sin pisarse (unos 36 px cada una), contando
// desde la última, que es la que más importa.
function marcasSemana(semanas, ancho) {
  const n = semanas.length;
  const cada = Math.max(1, Math.ceil(36 / (ancho / n)));
  const out = [];
  for (let i = n - 1; i >= 0; i -= cada) out.push(i);
  return out.reverse();
}

// La guía, en el ancho que haya: primero entera, después abreviada.
function guiaTxt(p, max) {
  const g = p.guia;
  if (!g) return cortarTexto('Ninguna semana tuvo corredor', max, 10.5);
  const k = g.corredor, ap = k.nivel === 'dos' ? ' (aprox.)' : '';
  const n = (v) => fmtNum(v);
  const variantes = [
    'Sem. del ' + fmtDia(g.ventana) + ap + ': piso ' + fmtPlata(k.piso) + ' · objetivo ' + fmtPlata(k.objetivo) + ' · techo ' + fmtPlata(k.techo),
    fmtDia(g.ventana) + ap + ': piso ' + fmtPlata(k.piso) + ' · objetivo ' + fmtPlata(k.objetivo) + ' · techo ' + fmtPlata(k.techo),
    fmtDia(g.ventana) + ap + ': piso ' + n(k.piso) + ' · objetivo ' + n(k.objetivo) + ' · techo ' + n(k.techo),
    fmtDia(g.ventana) + ap + ': piso ' + n(k.piso) + ' · obj. ' + n(k.objetivo) + ' · techo ' + n(k.techo),
    'piso ' + n(k.piso) + ' · obj. ' + n(k.objetivo) + ' · techo ' + n(k.techo),
  ];
  return variantes.find((v) => anchoTexto(v, 10.5) <= max) || cortarTexto(variantes[variantes.length - 1], max, 10.5);
}

// ══ LOS GLOBITOS ══════════════════════════════════════════════════════════════════════════
function confianzaTxt(c) {
  if (c.pocaBase) return 'Poca base: menos de ' + MIN_BULTOS_COMPARABLES + ' bultos o de ' + MIN_CELDAS + ' ' + unidadCelda('semana') + ' juzgados';
  if (c.provisorio) return 'Provisorio: ' + fmtPct((1 - c.cobPrecio) * 100) + ' de sus bultos todavía no tiene precio';
  if (!c.firme) return 'Puede ser casualidad: el margen de error cruza el 100';
  return c.cumplimiento >= 100 ? 'Firme: paga más que lo del medio' : 'Firme: paga menos que lo del medio';
}
function tipCliente(c, d = {}) {
  const l = [c.nombre];
  // Con «Contra: sólo los clusters elegidos», los de afuera que cuentan son los de los otros elegidos (el aviso de la base).
  if (c.nClientes != null) l.push('Cluster de ' + plural(c.nClientes, 'cliente', 'clientes') + ' con remitos, juzgado con el corredor de los clientes '
    + (d.tx && d.tx.restringida ? 'de los otros clusters elegidos' : 'de afuera de él'));
  l.push(fmtNum(c.q) + ' bultos remitidos' + (cerrarSuma(c.q - c.qP) > 0 ? ' (' + fmtNum(c.qP) + ' con precio)' : ''));
  l.push('Juzgados: ' + fmtNum(c.qJ) + ' bultos en ' + plural(c.nCeldas, unidadCelda('semana', 1), unidadCelda('semana', 2))
    + (c.qP > 0 ? ' (' + fmtPct(c.qJ / c.qP * 100) + ' de lo que tiene precio)' : ''));
  for (const t of TRAMOS) l.push(t.t + ': ' + fmtPct(c.parte[t.id] * 100) + ' (' + fmtNum(c.por[t.id]) + ' bultos)');
  if (c.plata > 0.5) l.push(plataTxt(c));
  if (c.cumplimiento != null) l.push('Contra el objetivo: ' + fmtIndice(c.cumplimiento) + ' (' + fmtPct(c.cumplimiento - 100, 1, true) + ')');
  if (c.ic) l.push('Margen de error: entre ' + fmtIndice(c.ic.lo) + ' y ' + fmtIndice(c.ic.hi));
  if (c.qAprox > 0) l.push(fmtPct(c.qAprox / c.qJ * 100) + ' juzgado con la semana anterior (aproximado)');
  l.push((c.solido ? '' : '⚠ ') + confianzaTxt(c));
  if (c.seguido) l.push(c.nClientes != null ? 'Es uno de los clusters elegidos' : d.tx && d.tx.baseCluster ? 'Es del cluster «' + d.tx.baseCluster + '»' : 'Es uno de los clientes elegidos');
  l.push('Clic: abre su ficha');
  return l.join('\n');
}
// La plata que faltó, y cuánto de eso salió de un corredor aproximado (con la semana anterior):
// la plata es literal contra el piso, pero ese piso es una estimación (regla 10).
function plataTxt(c) {
  return 'Faltó para llegar al piso: ' + fmtPlata(c.plata)
    + (c.plataAprox > 0.5 ? ' (' + (c.plataAprox >= c.plata - 0.5 ? 'todo' : fmtPlata(c.plataAprox)) + ' estimado con la semana anterior)' : '');
}
function tipTramo(c, t) {
  return [c.nombre + ' · ' + t.t,
    fmtPct(c.parte[t.id] * 100) + ' de sus bultos juzgados (' + fmtNum(c.por[t.id]) + ' de ' + fmtNum(c.qJ) + ')']
    .concat(t.id === 'rojo' && c.plata > 0.5 ? [plataTxt(c)] : [])
    .concat(c.cumplimiento != null ? ['Contra el objetivo: ' + fmtIndice(c.cumplimiento) + ' (' + fmtPct(c.cumplimiento - 100, 1, true) + ')'] : [])
    .concat(c.solido ? [] : ['⚠ ' + confianzaTxt(c)], ['Clic: abre su ficha']).join('\n');
}
function tipPlata(c) {
  return [c.nombre, c.plata > 0.5
    ? plataTxt(c) + '\nEs lo que habrían pagado sus ' + fmtNum(c.por.rojo) + ' bultos en rojo al precio del piso, menos lo que pagaron'
    : 'Ningún bulto debajo del piso', 'Clic: abre su ficha'].join('\n');
}
function tipGuia(p) {
  if (!p.guia) return p.nombre + '\nNinguna semana hubo ' + MINIMO_TXT + ', y sumando la anterior tampoco alcanzó';
  const g = p.guia, k = g.corredor;
  return [p.nombre, 'Lo que pagaron los clientes la última semana con datos (' + ventanaTxt(g.ventana, 'semana') + '):',
    'piso ' + fmtPlata(k.piso) + ' · objetivo ' + fmtPlata(k.objetivo) + ' · techo ' + fmtPlata(k.techo),
    k.nivel === 'dos' ? 'Aproximado: con la semana anterior' : plural(k.n, 'cliente', 'clientes') + ', ' + fmtNum(k.q) + ' bultos con precio',
    'Es una referencia, no una predicción'].join('\n');
}
function tipSemana(p, c) {
  const l = [p.nombre + ' · ' + ventanaTxt(c.ventana, 'semana')];
  if (c.corredor) {
    const k = c.corredor;
    l.push('Piso ' + fmtPlata(k.piso) + ' · objetivo ' + fmtPlata(k.objetivo) + ' · techo ' + fmtPlata(k.techo));
    if (k.nivel === 'dos') l.push('Aproximado: esa semana hubo ' + plural(c.nClientes, 'cliente', 'clientes') + ' con precio; se sumó la anterior');
  } else {
    l.push('Sin corredor: ' + plural(c.nClientes, 'cliente', 'clientes') + ' con precio y ' + fmtNum(c.qP) + ' bultos (hacen falta ' + MIN_CLIENTES + ' y ' + MIN_BULTOS + ')');
  }
  l.push(plural(c.nClientes, 'cliente', 'clientes') + ', ' + fmtNum(c.qP) + ' bultos con precio' + (c.qSin > 0 ? ' y ' + fmtNum(c.qSin) + ' sin precio (' + fmtPct(c.qSin / (c.qP + c.qSin) * 100) + ')' : ''));
  if (c.qJ > 0) l.push('Debajo del piso: ' + fmtPct(c.por.rojo / c.qJ * 100) + ' de los bultos juzgados' + (c.plata > 0.5 ? '; faltaron ' + fmtPlata(c.plata) : ''));
  return l.join('\n');
}
function tipPunto(nombre, p, c, x, clusters = false) {
  const k = x.cor, pr = x.imp / x.q;
  const t = TRAMOS.filter((tr) => x.por[tr.id] > 0).map((tr) => tr.t.toLowerCase() + ' ' + fmtNum(x.por[tr.id])).join(', ');
  return [nombre + ' · ' + p.nombre, ventanaTxt(c.ventana, 'semana'),
    'Pagó ' + fmtPlata(pr) + ' por bulto (' + fmtNum(x.q) + ' bultos)',
    (clusters ? 'Su corredor, sin sus clientes' : 'Su corredor, sin él') + (k.nivel === 'dos' ? ' (aproximado)' : '') + ': piso ' + fmtPlata(k.piso) + ' · objetivo ' + fmtPlata(k.objetivo) + ' · techo ' + fmtPlata(k.techo),
    'Bultos: ' + t].concat(x.plata > 0.5 ? ['Faltó para llegar al piso: ' + fmtPlata(x.plata)] : [], ['Clic: abre su ficha']).join('\n');
}

// ══ LAS FICHAS DE ARRIBA, LOS AVISOS Y LAS NOTAS ══════════════════════════════════════════
function kpisDe(d) {
  const T = d.tot;
  const tx = d.tx || textosDe({ base: d.base });
  const nRojo = d.clientes.filter((c) => c.por.rojo > 0).length;
  const out = [
    kpi('Faltó para llegar al piso', fmtPlataCorta(T.plata), 'en ' + plural(nRojo, tx.uno, tx.varios) + ': lo que habrían pagado esos bultos al precio del piso, menos lo que pagaron', 'menos'),
    kpi('Debajo del piso', fmtPct(T.qJ > 0 ? T.por.rojo / T.qJ * 100 : 0), fmtNum(T.por.rojo) + ' de ' + fmtNum(T.qJ) + ' bultos juzgados; a uno que paga como los demás le toca alrededor de 1 de cada 4'),
  ];
  if (d.vista === 'productos') {
    // Dónde quedó más plata: la cuenta literal, no el % (el % de un producto ronda el 25% por cómo se arma el piso).
    const ps = d.productos.filter((p) => p.plata > 0.5).sort((a, b) => (b.plata - a.plata) || cmp(a.prod, b.prod));
    out.push(ps.length
      ? kpi('Donde más faltó', corto(ps[0].nombre, 24), fmtPlataCorta(ps[0].plata) + ' para el piso; ' + fmtPct(ps[0].por.rojo / ps[0].qJ * 100) + ' de sus bultos juzgados debajo')
      : kpi('Donde más faltó', '—', 'ningún producto vendido debajo del piso'));
  } else {
    // A quién le faltó más plata, entre los de barra llena (base firme): la hueca no se usa para decidir.
    const firmes = d.clientes.filter((c) => c.solido && c.plata > 0.5).sort((a, b) => (b.plata - a.plata) || (b.parte.rojo - a.parte.rojo) || cmp(a.clave, b.clave));
    out.push(firmes.length
      ? kpi('A quién le faltó más', corto(firmes[0].nombre, 24), fmtPlataCorta(firmes[0].plata) + ' para el piso; ' + fmtPct(firmes[0].parte.rojo * 100) + ' de sus bultos juzgados debajo')
      : kpi('A quién le faltó más', '—', 'ningún ' + tx.uno + ' con base firme compró debajo del piso'));
  }
  out.push(kpi('Bultos juzgados', fmtPct(T.qP > 0 ? T.qJ / T.qP * 100 : 0), 'de los que tienen precio; '
    + fmtPct(T.qTot > 0 ? T.qSin / T.qTot * 100 : 0) + ' de lo remitido está sin precio todavía'));
  return out;
}

function avisosDe(d) {
  const av = [];
  const tx = d.tx || textosDe({ base: d.base });
  if (d.base === 'elegidos') {
    const otros = d.noElegidos === 1 ? ' El otro ' + tx.uno + ' no entra.' : d.noElegidos > 1 ? ' Los otros ' + fmtNum(d.noElegidos) + ' ' + tx.varios + ' no entran.' : '';
    av.push(tx.clusters
      ? 'Se compara **sólo entre los clusters elegidos**: el corredor se arma con lo que pagaron sus clientes y cada cluster se juzga contra los clientes de los otros clusters elegidos.'
        + otros + ' Hacen falta otros ' + MIN_CLIENTES + ' ' + tx.otros + ' que lleven lo mismo la misma semana.'
      : tx.baseCluster
        ? 'Se compara **sólo entre los del cluster «' + tx.baseCluster + '»**: el corredor se arma con lo que pagaron ellos y cada uno se juzga contra los otros del mismo cluster.'
          + otros + ' Hacen falta ' + (MIN_CLIENTES + 1) + ' clientes del cluster o más que lleven lo mismo la misma semana.'
        : 'Se compara **sólo entre los clientes elegidos**: el corredor se arma con lo que pagaron ellos y cada uno se juzga contra los otros elegidos.'
          + otros + ' Hacen falta ' + (MIN_CLIENTES + 1) + ' elegidos o más que lleven lo mismo la misma semana.');
  }
  const T = d.tot;
  // V1168: con clusters sacados y «Contra: todos los demás clientes», el corredor lo arman también
  // clientes que no son de lo que se mira, y lo suyo sin precio también puede moverlo. Entonces el aviso
  // habla de todos ellos, y lo dice: la ficha «Bultos juzgados» habla sólo de lo que se mira.
  const CT = d.corredorTodos;
  if (CT) {
    if (CT.qSin > 0 && T.qTot > 0) {
      av.push('**' + fmtPct(CT.qSin / Math.max(1, CT.q) * 100) + ' de lo remitido a todos los clientes que arman el corredor está sin precio todavía** ('
        + fmtNum(CT.qSin) + ' bultos en consignación sin liquidar), también de los que no están en ningún cluster elegido: no cuenta en el corredor, y cuando se liquide, el corredor puede moverse.');
    }
  } else if (T.qSin > 0) {
    av.push('**' + fmtPct(T.qSin / Math.max(1, T.qTot) * 100) + ' de lo remitido está sin precio todavía** (' + fmtNum(T.qSin)
      + ' bultos en consignación sin liquidar): cuenta en lo remitido pero no en el corredor. Cuando se liquide, el corredor puede moverse.');
  }
  if (T.qJ > 0 && aRedondo(T.qAprox / T.qJ) > 0.2) {
    av.push('**' + fmtPct(T.qAprox / T.qJ * 100) + ' de los bultos juzgados** se juzgó con la semana anterior sumada, porque esa semana no hubo otros '
      + MINIMO_TXT + ': es **aproximado**.');
  }
  // Regla 5: si lo juzgado es de familias distintas, las barras y las fichas suman bultos que no
  // son iguales (un bin y una caja cuentan uno cada uno). Se dice.
  if (d.familiasJuzgadas > 1) {
    av.push('Lo juzgado es de **' + fmtNum(d.familiasJuzgadas) + ' familias**: ' + (d.vista === 'clientes' ? 'las partes de cada barra y la ficha «Debajo del piso» cuentan' : 'la ficha «Debajo del piso» cuenta')
      + ' bultos, y un bin y una caja cuentan uno cada uno. Para leer el % de una familia, elegila arriba. La plata sí se puede sumar.');
  }
  const vis = d.vista === 'clientes' ? clientesVisibles(d) : [];
  if (vis.length && vis.filter((c) => !c.solido).length > vis.length / 2) {
    av.push('Más de la mitad de las barras son **huecas**: poca base, mucho sin precio todavía, o un precio tan parecido al de los demás que la diferencia puede ser casualidad. No decidir con ellas.');
  }
  // Con clusters van todos elegidos de oficio: el nombre solo; con «Sólo los del cluster X», «(del cluster)».
  const cual = tx.clusters ? '' : tx.baseCluster ? ' (del cluster)' : ' (elegido)';
  for (const f of d.faltan) av.push('**' + f.nombre + '**' + cual + ' no tiene remitos en lo que se está mirando.');
  for (const a of d.afuera) if (a.seguido) av.push('**' + a.nombre + '**' + cual + ' no se pudo juzgar: ' + a.motivo + '.');
  return av;
}

function notasDe(d, dib) {
  const notas = [];
  const tx = d.tx || textosDe({ base: d.base });
  if (d.vista === 'clientes') {
    const mitad = d.clientes.filter((c) => c.solido && c.parte.rojo > 0.5)
      .sort((a, b) => (b.parte.rojo - a.parte.rojo) || cmp(a.clave, b.clave));
    notas.push(mitad.length
      ? '**Más de la mitad debajo del piso** (con base firme): ' + mitad.slice(0, 5).map((c) => c.nombre + ' (' + fmtPct(c.parte.rojo * 100) + ')').join(', ')
        + (mitad.length > 5 ? ' y ' + fmtNum(mitad.length - 5) + ' más' : '') + '. Ahí está la plata que queda en la mesa.'
      : 'Ningún ' + tx.uno + ' con base firme compró más de la mitad debajo del piso.');
  } else {
    notas.push(tx.clusters
      ? (tx.restringida
        ? '**La franja es la de los clientes de los clusters elegidos**; a cada cluster se lo juzga con la de los clientes de los otros clusters elegidos: por eso un punto justo en el borde puede ser rojo.'
        : '**La franja es la de todos los clientes**; a cada cluster se lo juzga con la de los clientes de afuera de él: por eso un punto justo en el borde puede ser rojo.')
      : '**La franja es la de todos los clientes**; a cada uno se lo juzga con la de los demás, sin él: por eso un punto justo en el borde puede ser rojo.');
    const sinCorr = d.productos.filter((p) => !p.semanasConCorredor).length;
    if (sinCorr) notas.push(plural(sinCorr, 'producto no tuvo', 'productos no tuvieron') + ' corredor ninguna semana (nunca hubo ' + MINIMO_TXT + '): ' + (sinCorr === 1 ? 'está' : 'están') + ' en la tabla.');
    if (d.seguidos.length > MAX_PUNTOS) {
      const nombre = (k) => ([...d.clientes, ...d.afuera, ...d.faltan].find((c) => c.clave === k) || { nombre: k }).nombre;
      const otros = d.seguidos.slice(MAX_PUNTOS).map(nombre);
      const lista = otros.length > 1 ? otros.slice(0, -1).join(', ') + ' y ' + otros[otros.length - 1] : otros[0];
      notas.push('**Los puntos son de los primeros ' + MAX_PUNTOS + ' elegidos:** con más, no se vería la franja. ' + lista + (otros.length > 1 ? ' se ven' : ' se ve') + ' en «Clientes» y en su ficha.');
    }
  }
  notas.push('**Qué hacer con cada color:** rojo, vender debajo del piso sólo con un motivo (calidad, mercadería que no se iba a vender, un cliente que conviene cuidar) y con aprobación; amarillo, negociar hacia el objetivo; verde, precio sano; azul, ver qué valora ese cliente y no regalarle bajas.');
  notas.push('**Para negociar:** abrir en el techo, cerrar en el objetivo y no bajar del piso. Medir todos los meses qué parte se va en rojo, cliente por cliente.');
  notas.push('**El corredor muestra lo que se hizo, no lo que se podría lograr:** si todos venden barato, el piso queda bajo. Conviene mirarlo al lado del Mercado Central.');
  notas.push('**Un rojo puede ser calidad:** antes de reclamar, fijate si esa partida era de otra calidad; en el «Mapa de precios», un clic en el precio muestra sus remitos. Y los pisos se ponen de a poco: de golpe, dejan en riesgo muchas ventas.');
  const T = d.tot;
  if (T.qJ > 0 && T.qAprox > 0 && aRedondo(T.qAprox / T.qJ) <= 0.2) notas.push(fmtPct(T.qAprox / T.qJ * 100) + ' de los bultos juzgados usó la semana anterior sumada (aproximado), porque esa semana no hubo otros ' + MINIMO_TXT + '.');
  if (tx.clusters && d.compartidos > 0) {
    notas.push('**' + plural(d.compartidos, 'cliente está', 'clientes están') + ' en más de un cluster:** a cada cluster suyo lo juzga con su corredor, nunca entra en el corredor de un cluster suyo, y en el de los otros clusters cuenta una sola vez. En las fichas de arriba cada bulto suyo cuenta una sola vez, repartido en partes iguales entre sus clusters.');
  }
  if (dib.ocultos > 0 && d.vista === 'clientes') notas.push('Se ven los ' + fmtNum(d.tope) + ' ' + tx.varios + ' que más llevan (cada bulto a lo que valía esa semana) y los elegidos; los otros ' + fmtNum(dib.ocultos) + ' están en la tabla.');
  return notas;
}

// publicar: el corredor de la semana (con todos) y no el de juzgar a uno (con los demás).
function textoVacio(d, publicar = false) {
  const n = publicar ? MIN_CLIENTES : MIN_CLIENTES + 1;
  const tx = d.tx || textosDe({ base: d.base });
  if (tx.clusters && d.nUnidades < 2) {
    // V1168: con clusters sacados arriba, quedar con uno solo (o ninguno) con remitos ya no quiere decir
    // que haya un solo cluster armado: lo que falta es elegir otros arriba. Con «Contra: todos los demás
    // clientes», a uno solo se lo juzga contra los clientes de afuera de él, y el motivo es el de abajo.
    if (!(d.sacados > 0)) {
      return 'Para comparar clusters hacen falta al menos dos clusters con remitos en lo que se está mirando (los clientes que no están en ningún cluster cuentan como uno más: «Sin cluster»). Armá otro cluster, o poné «Comparar: Clientes».';
    }
    if (d.nUnidades === 0) {
      return (d.nElegidos === 1 ? 'El cluster elegido no tiene' : 'Ninguno de los clusters elegidos tiene')
        + ' remitos en lo que se está mirando. Elegí arriba otros clusters, o probá con otras fechas.';
    }
    if (tx.restringida) {
      return 'Con «Contra: sólo los clusters elegidos», el corredor se arma sólo con los clientes de los clusters elegidos, y hay uno solo con remitos en lo que se está mirando. '
        + (d.nElegidos < 2 ? 'Elegí arriba al menos dos clusters' : 'Elegí arriba otro cluster que tenga remitos') + ', o compará contra todos los demás.';
    }
  }
  if (tx.baseCluster && d.nElegidosConRemitos < 2) {
    return 'El cluster «' + tx.baseCluster + '» necesita al menos dos clientes con remitos en lo que se está mirando, para juzgar a cada uno contra los otros. Sumale clientes, o poné «Comparar: Clientes».';
  }
  if (tx.baseCluster && d.nElegidos < n) {
    return 'Adentro del cluster «' + tx.baseCluster + '» hacen falta al menos ' + n + ' clientes del cluster que lleven lo mismo la misma semana'
      + (publicar ? '' : ' (el cliente y otros ' + MIN_CLIENTES + ')') + '. Sumale clientes al cluster, o poné «Comparar: Clientes».';
  }
  if (tx.clusters) {
    // Con clusters sacados y «Contra: todos los demás clientes» (corredorTodos), el corredor lo arman
    // también clientes que no se miran: que lo elegido esté todo sin precio no deja sin corredor, deja
    // sin nada que juzgar. La franja de «Productos» sí necesita precios de alguno de todos ellos.
    const CT = d.corredorTodos;
    if (!((publicar && CT ? CT.qP : d.tot.qP) > 0)) {
      return CT && !publicar
        ? 'Todo lo ' + (d.nElegidos === 1 ? 'del cluster elegido' : 'de los clusters elegidos') + ' está sin precio todavía (consignación sin liquidar): cuenta en lo remitido, pero no tiene precio para juzgarlo contra el corredor.'
        : 'Todo lo que hay en lo que se está mirando está sin precio todavía (consignación sin liquidar): cuenta en lo remitido, pero no hay precios para armar el corredor.';
    }
    if (publicar) return 'Ninguna semana hubo ' + MINIMO_TXT + ' en el mismo producto, y sumando la semana anterior tampoco alcanzó. Probá con más fechas o con todas las familias.';
    return 'Ninguna semana hubo' + (d.nUnidades === 1 ? '' : ', para ningún cluster,') + ' otros ' + MIN_CLIENTES + ' ' + tx.otros + ' con precio que sumen ' + MIN_BULTOS + ' bultos en el mismo producto, y sumando la semana anterior tampoco alcanzó. Probá con más fechas o con todas las familias.';
  }
  if (d.base === 'elegidos' && d.nElegidos < n) {
    return 'Comparando «sólo entre los elegidos» hacen falta al menos ' + n + ' clientes elegidos que lleven lo mismo la misma semana'
      + (publicar ? '' : ' (el cliente y otros ' + MIN_CLIENTES + ')') + '. Elegí más, o compará contra todos.';
  }
  if (!(d.tot.qP > 0)) return 'Todo lo que hay en lo que se está mirando está sin precio todavía (consignación sin liquidar): cuenta en lo remitido, pero no hay precios para armar el corredor.';
  if (d.afuera.length + d.clientes.length === 1) return 'Hay un solo cliente en lo que se está mirando: no hay con quién armarle el corredor. Probá con más fechas o con todas las familias.';
  return 'Ninguna semana hubo ' + (publicar ? '' : 'otros ') + MINIMO_TXT + ' en el mismo producto, y sumando la semana anterior tampoco alcanzó. Probá con más fechas o con todas las familias.';
}

// ══ LAS TABLAS GEMELAS ══════════════════════════════════════════════════════════════════
// Cada columna pide lo que mide su palabra más larga (el panel escribe los títulos en mayúsculas,
// con 0,08 em entre letras, y los parte en renglones; una palabra no se parte) o su valor más
// largo, más los 6 px de relleno de cada lado. El nombre se queda con lo que sobra y tiene que tener
// al menos 100 px: si no alcanza, las columnas que se pueden dejar afuera se suman de la más a la
// menos importante mientras entren, y lo que dicen queda en el globito de otra. En un teléfono la
// tabla mide al menos 540 px (el panel la desliza de costado adentro de su recuadro).
// anchoTexto mide siempre un poco de más (medido en Edge con DM Sans: títulos de 2,5% a 14%,
// números de 5% a 21%): se le saca lo mínimo de esa diferencia, y sigue sobrando.
const MIN_NOMBRE = 100, TABLA_MIN = 540, NOMBRE_MAX = 260, PARTIDA_MAX = 200;
const pideTitulo = (t) => Math.max(...String(t).split(/\s+/).map((p) => (anchoTexto(p.toUpperCase(), 10.5) + 0.84 * p.length) / 1.025)) + 14;
// Se parte sólo en los espacios comunes: lo unido con un espacio duro (NBSP) va siempre junto.
function pideValor(v, partir, negrita) {
  const s = String(v == null ? '' : v);
  const w = partir ? Math.max(0, ...s.split(/[ \t\n]+/).map((p) => anchoTexto(p, 12))) : anchoTexto(s, 12);
  return w * (negrita ? NEGRITA : 1) / 1.05 + 14;
}
// cols: [{ t, a, tip, partir, negrita, valor(fila) → el texto que se escribe, celda(fila), pie,
// imp }]. La primera es el nombre. imp: sin imp, va siempre; 1, 2, 3...: de la más a la menos
// importante. filas: [{ clave, clase, ... }].
function tablaQueEntra(W, cols, filas, { pie = false, vacio }) {
  const T = Math.max(TABLA_MIN, W);
  const pide = new Map(cols.map((c) => [c, Math.max(pideTitulo(c.t), ...filas.map((f) => pideValor(c.valor(f), c.partir, c.negrita)),
    pie && c.pie != null ? pideValor(c.pie, false, true) : 0)]));
  const [nombre, ...otras] = cols;
  const usa = new Set(otras.filter((c) => !c.imp));
  let ocupado = sumar([...usa], (c) => pide.get(c));
  for (const g of [...new Set(otras.filter((c) => c.imp).map((c) => c.imp))].sort((a, b) => a - b)) {
    const grupo = otras.filter((c) => c.imp === g);
    const w = sumar(grupo, (c) => pide.get(c));
    if (T - ocupado - w >= MIN_NOMBRE) { for (const c of grupo) usa.add(c); ocupado += w; }
  }
  const van = [nombre, ...otras.filter((c) => usa.has(c))];
  // Lo que sobra va al nombre hasta 260 px. Más allá, primero a las que se parten, hasta que su
  // valor más largo entre en un renglón (hasta 200 px: una razón larga se parte igual, no se come
  // la tabla); y lo que quede, se reparte entre todas.
  const sobra = T - ocupado, wNombre = Math.max(MIN_NOMBRE / 2, Math.min(sobra, NOMBRE_MAX));
  let extra = sobra - wNombre;
  const w = new Map(van.slice(1).map((c) => [c, pide.get(c)]));
  for (const c of van.slice(1).filter((c) => c.partir)) {
    const entero = Math.min(PARTIDA_MAX, Math.max(0, ...filas.map((f) => pideValor(c.valor(f), false, c.negrita))));
    const mas = Math.min(Math.max(0, extra), Math.max(0, entero - w.get(c)));
    w.set(c, w.get(c) + mas); extra -= mas; ocupado += mas;
  }
  const px = van.map((c, i) => (i === 0 ? wNombre : w.get(c) * (1 + extra / ocupado)));
  return tablaHtml({
    ancho: W,
    columnas: van.map((c, i) => ({ t: c.t, a: c.a, tip: c.tip, partir: c.partir, w: (Math.floor(px[i] / T * 1000) / 10) + '%' })),
    filas: filas.map((f) => ({ clave: f.clave, clase: f.clase, celdas: van.map((c) => c.celda(f)) })),
    pie: pie ? van.map((c) => (c.pie == null ? '' : c.pie)) : null,
    vacio,
  });
}

function enlace(clave, nombre) {
  return { h: '<a class="cpr-at-cli" data-clave="' + esc(clave) + '" title="' + esc(nombre) + '">' + esc(nombre) + '</a>' };
}
const confCorta = (c) => (c.pocaBase ? 'Poca base' : c.provisorio ? 'Provisorio' : c.firme ? 'Firme' : 'Puede ser casualidad');
const margenTxt = (c) => (c.ic ? fmtIndice(c.ic.lo) + ' a ' + fmtIndice(c.ic.hi) : '—');

function tablaClientes(d, W) {
  const fP = W >= 1000 ? fmtPlata : fmtPlataCorta;
  const T = d.tot;
  const orden = d.clientes.slice().sort((a, b) => (b.parte.rojo - a.parte.rojo) || (b.qJ - a.qJ) || cmp(a.nombre, b.nombre) || cmp(a.clave, b.clave));
  const filas = orden.map((c) => ({ c, clave: c.clave, clase: c.solido ? '' : 'cpr-at-dudoso' }))
    .concat(d.afuera.map((a) => ({ a, clave: a.clave, clase: 'cpr-at-afuera' })));
  const num = (f, fn) => (f.c ? fn(f.c) : '—');
  const plata = (c) => (c.plata > 0.5 ? fP(c.plata) : '—');
  const partes = (c) => TRAMOS.map((t) => t.t + ': ' + fmtPct(c.parte[t.id] * 100) + ' (' + fmtNum(c.por[t.id]) + ' bultos)').join('\n');
  const cols = [
    { t: d.tx && d.tx.clusters ? 'Cluster' : 'Cliente', a: 'l', valor: (f) => (f.c || f.a).nombre, celda: (f) => enlace(f.clave, (f.c || f.a).nombre), pie: 'Todos' },
    { t: 'Bultos juzgados', a: 'r', tip: 'Bultos con precio que tuvieron corredor: lo que pagaron los demás por lo mismo esa semana',
      valor: (f) => num(f, (c) => fmtNum(c.qJ)), pie: fmtNum(T.qJ),
      celda: (f) => (f.c ? { t: fmtNum(f.c.qJ), tip: 'de ' + fmtNum(f.c.qP) + ' con precio' + (f.c.qAprox > 0 ? '; ' + fmtNum(f.c.qAprox) + ' con la semana anterior (aproximado)' : '') } : '—') },
    ...TRAMOS.map((t) => ({ t: t.col, a: 'r', imp: t.id === 'rojo' ? 0 : 1, tip: t.t + ': qué parte de sus bultos juzgados',
      valor: (f) => num(f, (c) => fmtPct(c.parte[t.id] * 100)), pie: T.qJ > 0 ? fmtPct(T.por[t.id] / T.qJ * 100) : '—',
      celda: (f) => (f.c ? { t: fmtPct(f.c.parte[t.id] * 100), tip: t.id === 'rojo' ? partes(f.c) : fmtNum(f.c.por[t.id]) + ' bultos' } : '—') })),
    { t: 'Faltó para el piso', a: 'r', tip: 'Lo que habrían pagado sus bultos en rojo al precio del piso, menos lo que pagaron',
      valor: (f) => num(f, plata), celda: (f) => num(f, plata), pie: T.plata > 0.5 ? fP(T.plata) : '—' },
    { t: 'Contra el objetivo', a: 'r', imp: 2, negrita: true, tip: '100 = pagó lo del medio de los demás por lo mismo esa semana',
      valor: (f) => num(f, (c) => fmtIndice(c.cumplimiento)), pie: fmtIndice(T.cumplimiento),
      celda: (f) => (f.c ? { h: '<b>' + fmtIndice(f.c.cumplimiento) + '</b>', tip: 'Margen de error: ' + margenTxt(f.c) } : '—') },
    { t: 'Margen ' + fmtPct(NIVEL_MARGEN * 100), a: 'r', imp: 3, tip: 'Entre estos dos números está «contra el objetivo» ' + nivelTxt() + ': lo que puede moverse por casualidad',
      valor: (f) => num(f, margenTxt), celda: (f) => num(f, margenTxt) },
    { t: 'Confianza', a: 'l', partir: true, valor: (f) => (f.c ? confCorta(f.c) : f.a.motivo),
      celda: (f) => (f.c ? { t: confCorta(f.c), tip: confianzaTxt(f.c) + '\nContra el objetivo: ' + fmtIndice(f.c.cumplimiento) + (f.c.ic ? ' (margen de error: ' + margenTxt(f.c) + ')' : '') }
        : { t: f.a.motivo, tip: f.a.motivo }) },
  ];
  return tablaQueEntra(W, cols, filas, { pie: T.qJ > 0, vacio: 'No hay ' + (d.tx ? d.tx.varios : 'clientes') + ' con remitos en lo que se está mirando' });
}

function tablaProductos(d, W) {
  const filas = [];
  for (const p of d.productos) {
    for (const c of [...p.celdas].reverse()) filas.push({ p, c, k: c.corredor, guia: !!p.guia && c.key === p.guia.key, clase: c.corredor ? (c.corredor.nivel === 'dos' ? 'cpr-at-dudoso' : '') : 'cpr-at-afuera' });
  }
  // «Esa semana» y «No alcanza» van con espacio duro: no se parten en dos renglones.
  const como = (f) => (!f.k ? 'No\u00a0alcanza' : f.k.nivel === 'dos' ? 'Con la anterior (aprox.)' : 'Esa\u00a0semana');
  // V1176: lo con precio y lo sin precio, cerrados juntos: si se devolvió todo, la suma da 0 y no un resto que hace un % absurdo.
  const sinP = (c) => { const t = cerrarSuma(c.qP + c.qSin); return t > 0 ? fmtPct(c.qSin / t * 100) : '—'; };
  const semTxt = (f) => 'sem. ' + fmtDia(f.c.ventana);
  const semTip = (f) => [ventanaTxt(f.c.ventana, 'semana') + (f.guia ? ': la última con corredor' : ''),
    plural(f.c.nClientes, 'cliente', 'clientes') + ' con precio; ' + fmtNum(f.c.qP) + ' bultos con precio' + (f.c.qSin > 0 ? ' y ' + fmtNum(f.c.qSin) + ' sin precio (' + sinP(f.c) + ')' : ''),
    como(f)].join('\n');
  const nivel = (campo, t) => ({ t, a: 'r', negrita: true, valor: (f) => (f.k ? fmtPlata(f.k[campo]) : '—'),
    celda: (f) => (!f.k ? '—' : f.guia ? { h: '<b>' + esc(fmtPlata(f.k[campo])) + '</b>' } : fmtPlata(f.k[campo])) });
  const cols = [
    { t: 'Producto', a: 'l', partir: true, valor: (f) => f.p.nombre, celda: (f) => ({ t: f.p.nombre, tip: f.p.nombre }) },
    { t: 'Semana', a: 'l', valor: semTxt, celda: (f) => ({ t: semTxt(f), tip: semTip(f) }) },
    nivel('piso', 'Piso'), nivel('objetivo', 'Objetivo'), nivel('techo', 'Techo'),
    { t: 'Clientes', a: 'r', imp: 1, tip: 'Clientes con precio esa semana', valor: (f) => fmtNum(f.c.nClientes), celda: (f) => fmtNum(f.c.nClientes) },
    { t: 'Con precio', a: 'r', imp: 3, tip: 'Bultos con precio esa semana', valor: (f) => fmtNum(f.c.qP), celda: (f) => fmtNum(f.c.qP) },
    { t: 'Sin precio', a: 'r', imp: 2, tip: 'Qué parte de los bultos de esa semana está sin precio todavía', valor: (f) => sinP(f.c), celda: (f) => sinP(f.c) },
    { t: 'Debajo del piso', a: 'r', tip: 'Qué parte de los bultos juzgados quedó debajo del piso',
      valor: (f) => (f.c.qJ > 0 ? fmtPct(f.c.por.rojo / f.c.qJ * 100) : '—'),
      celda: (f) => (f.c.qJ > 0 ? { t: fmtPct(f.c.por.rojo / f.c.qJ * 100), tip: fmtNum(f.c.por.rojo) + ' de ' + fmtNum(f.c.qJ) + ' bultos juzgados' } : '—') },
    { t: 'Cómo se armó', a: 'l', partir: true, valor: como,
      celda: (f) => ({ t: como(f), tip: !f.k ? 'Hacen falta ' + MINIMO_TXT + ' (o sumando la semana anterior)' : como(f) }) },
  ];
  return tablaQueEntra(W, cols, filas, { vacio: 'No hay productos en lo que se está mirando' });
}

export default corredor;
