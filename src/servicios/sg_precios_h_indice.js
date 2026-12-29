// src/servicios/sg_precios_h_indice.js
// ══ HERRAMIENTA · RANKING DE PRECIO COMPARABLE (V1165) ═════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto. Evaluá herramientas que usen empresas que
// hacen consultoría en administración de la venta... y subilas todas».
//
// LA PREGUNTA: ¿quién paga más y quién menos por lo mismo, y cuánta plata es eso?
//
// DE DÓNDE SALE. Dos análisis de las auditorías de precios, juntos en un gráfico:
//   · el ÍNDICE DE PRECIO RELATIVO «igual con igual» (Farris, Bendle, Pfeifer y Reibstein,
//     «Marketing Metrics»; FTI, Vendavo, Umbrex): cada cliente contra los demás en el mismo
//     producto y el mismo momento, no el promedio por bulto;
//   · la REALIZACIÓN DE PRECIO Y LA FUGA (Bain con PricefxPlasma, «68 centavos por dólar»;
//     PROS, Vendavo, Zilliant): qué parte del precio de referencia se le cobra a cada uno y
//     cuántos pesos quedan en la mesa. Acá la referencia es LO QUE PAGARON LOS DEMÁS (sin
//     él), así que 97 es «se le cobra el 97% de lo que pagan los demás por lo mismo».
// Ordenados, son el «ranking de realización» con que arranca una auditoría de precios.
//
// LAS CUATRO FÓRMULAS. Todas sobre LAS MISMAS CELDAS (producto × envase × momento) que la
// base: las que comparables() encontró con quién comparar. Ninguna mira otra cosa; cambian
// sólo en cómo se suman las celdas de un cliente. En pantalla van con su nombre de todos los
// días (los de los libros son jerga y no se muestran):
//   · PAASCHE («Lo que compró él»; la de la base y la de todas las herramientas): LA CANASTA
//     DEL CLIENTE —sus productos, sus semanas, sus bultos— valuada a su precio y al de los demás:
//       Σ p_cliente·q_cliente / Σ p_demás·q_cliente.
//     Contesta «¿cuánto más o menos pagó por lo que compró?». Su plata es plata de verdad.
//   · LASPEYRES («Lo que compraron los demás»): LA CANASTA DE LOS DEMÁS en esas mismas celdas
//     (q_otros = los bultos con precio de los demás en la celda), valuada a los dos precios:
//       Σ p_cliente·q_otros / Σ p_demás·q_otros.
//   · FISHER («Punto medio de las dos»): √(Paasche × Laspeyres). El que recomienda el Manual
//     del IPC (OIT/FMI 2004): no le da la razón a ninguna de las dos canastas.
//   · REGRESIÓN CON EFECTOS FIJOS («Todos juntos»; «CPD», Summers 1973; la usa el Banco
//     Mundial para comparar precios entre países): log p(cliente, celda) = a_cliente + b_celda,
//     todos a la vez, ponderada por bultos. b_celda absorbe lo que vale ese producto esa
//     semana, y a_cliente queda como el nivel de precio del cliente. Sirve cuando dos clientes
//     nunca coinciden en un producto y una semana: los conecta a través de los que coincidieron
//     con los dos.
// SI PAASCHE Y LASPEYRES DAN MUY DISTINTO, el resultado depende de QUÉ compra: el cliente
// lleva mucho justo donde paga caro (o barato). No es un error de la cuenta: es la señal
// de mirarlo producto por producto (su ficha). Se marca con DIF_CANASTA puntos o más.
//
// LA REGRESIÓN, PUNTO POR PUNTO:
//   · se resuelve por MEDIAS ALTERNADAS: con los a fijos, cada b es el promedio ponderado de
//     (log p − a) en su celda; con los b fijos, cada a es el promedio ponderado de (log p − b)
//     de sus celdas; y así hasta que ningún a se mueva más de CPD_TOL (o CPD_VUELTAS vueltas,
//     y entonces se avisa). Es la misma solución que cuadrados mínimos ponderados.
//   · 100 = LOS DEMÁS SIN ÉL: el índice es 100·exp(a − promedio ponderado por bultos de los
//     a de los OTROS clientes). Si el promedio lo incluyera, el cliente grande se arrastraría
//     el promedio y parecería «en el promedio», que es lo que la base evita en todo
//     (leave-one-out). Así las cuatro fórmulas dicen lo mismo con el 100.
//   · LOS QUE NUNCA SE CRUZAN NI A TRAVÉS DE OTROS forman GRUPOS aparte (componentes del
//     grafo cliente–celda). Entre grupos no hay manera de comparar: cada uno se mide contra
//     los demás de SU grupo, y se avisa.
//
// EL MARGEN (el de la base: NIVEL_MARGEN, hoy 95%). El de Paasche ES el de la base
// (comparables().ic, el mismo de la matriz). Los otros tres salen con EL MISMO MÉTODO y de LOS
// MISMOS SORTEOS (margenesJuntos): se vuelven a sortear SEMANAS ENTERAS del cliente (con menos
// de MIN_VENTANAS, celdas), con la misma semilla y en el mismo orden que margenIndice(); y
// ninguno queda más angosto que lo que la casualidad de toda la cartera permite
// (sigmaModerada sobre el vaivén de la cartera medido con dispersion(), cada fórmula con sus
// propios pesos). Para la regresión se deja fijo lo de los demás (los b y los a de los otros)
// y se sortean las semanas del cliente: lo mismo que hace la base con Paasche, que deja fijo el
// precio de los demás. El punto medio usa de piso el punto medio de los dos pisos.
// Una barra HUECA tiene poca base, más de la mitad de lo suyo sin precio (provisorio) o un
// margen que cruza el 100: no decidir con ella todavía (o.solido de la base, por fórmula).
//
// LA PLATA. Para cada fórmula, «de más / de menos» es la diferencia del índice aplicada a lo
// que el cliente compró, valuado al precio de los demás: (índice/100 − 1) × Σ p_demás·q_cliente.
// Con Paasche es exactamente lo que pagó menos lo que habría pagado a precio de los demás; con
// las otras es una estimación y la pantalla lo dice (brechaEstimada en el globito).
//
// LA FUGA (plata de menos) es lo que entraría si los que pagan menos pagaran como los demás.
// Contra un promedio SIEMPRE hay alguien abajo, aunque todo fuera casualidad: por eso se dice
// también cuánto de esa plata es de diferencias FIRMES (margen entero abajo de 100, con base
// y no provisorio).
//
// QUIÉNES ENTRAN EN EL GRÁFICO. Con 50 clientes no se lee ninguno: entran los de más plata en
// juego (o más volumen, si se ordena por volumen) hasta «cuántos», y LOS ELEGIDOS SIEMPRE.
// Los demás están en la tabla y el gráfico lo dice («y N más en la tabla»). Los que no se
// pueden comparar (todo sin precio, nadie más llevó lo mismo) van a la tabla con su motivo.
// EL VOLUMEN es el VALORIZADO de la base (porCliente().vv: cada bulto a lo que se pagó por lo
// mismo esa semana): es el único que suma bien productos distintos, y la consignación sin
// precio también pesa.
//
// UN BULTO EN $0 ES MERCADERÍA SIN PRECIO TODAVÍA: cuenta en el volumen (el orden por volumen
// usa todo lo remitido) y nunca en un precio (la base ya no lo pone en ninguna celda).
//
// CON «COMPARAR: CLUSTERS» (V1166, contrato en AN/specs/CLUSTERS_BASE.md) cada barra es un
// cluster, contra los clientes de AFUERA de él:
//   · «Lo que compró él» es el índice de la base por unidad (comparables). «Lo que compraron los
//     demás» usa los bultos de los demás que da referenciaEnCelda: el total de la base menos lo
//     del cluster que está en la base, así un cliente que está en dos clusters no se resta dos
//     veces y un cluster nunca entra en su propia canasta de «los demás».
//   · «Todos juntos» se arma con los CLIENTES (ctx.comoClientes()), nunca con los clusters: con
//     clusters que se pisan, el mismo renglón entraría dos veces en la regresión y el nivel de un
//     producto-semana quedaría pesado de más hacia el cliente compartido. Con los niveles de los
//     clientes, el de un cluster es el promedio (por bultos) de (log precio − nivel del producto en
//     esa semana) de sus renglones juntos, y el de los demás, el promedio ponderado de los niveles
//     de los clientes de AFUERA de él, en el mismo grupo.
//   · La casualidad de la cartera para cada fórmula tiene como piso la de los clientes
//     (pisoDeClientes de la base), igual que la de «lo que compró él».
//   · Con clusters todos van elegidos de oficio: ninguno va en negrita ni entra «por elegido»
//     mientras estén todos (si no, «los elegidos siempre» haría entrar a todos).
//   · Un cliente que está en dos clusters suma su plata en los dos: se avisa que la plata de los
//     clusters no se puede sumar como si fueran clientes distintos.

import {
  aRedondo, cerrarSuma, comparables, celdas, porCliente, referenciaEnCelda, dispersion, sigmaModerada, sorteador, hashTexto,
  percentil, sumar, zDe, nivelTxt, REMUESTREOS, NIVEL_MARGEN, MIN_CELDAS, MIN_VENTANAS,
  fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice,
  escalaLineal, ticksLindos, ejeX, lineaRef, barraH, texto, anchoTexto, cortarTexto, svgDoc, tablaHtml,
  kpi, resultado, tipCliente, COLOR, esc, escTip, pisoDeClientes,
} from './sg_precios_analisis.js';

// Las cuatro maneras de sumar las celdas. `t` es lo que se lee en pantalla (el desplegable),
// `col` el nombre corto (la tabla y el globito); `v` es el de los libros y no se muestra.
export const FORMULAS = [
  { v: 'paasche', t: 'Lo que compró él', col: 'Lo suyo', canasta: 'su compra, a su precio y al de los demás' },
  { v: 'laspeyres', t: 'Lo que compraron los demás', col: 'Lo de otros', canasta: 'lo que compraron los demás en esos mismos productos y momentos, a los dos precios' },
  { v: 'fisher', t: 'Punto medio de las dos', col: 'Punto medio', canasta: 'el punto medio entre lo suyo y lo de otros' },
  { v: 'cpd', t: 'Todos juntos', col: 'Todos juntos', canasta: 'todos los clientes en una misma escala, conectados entre sí' },
];
const FORMULA = Object.fromEntries(FORMULAS.map((f) => [f.v, f]));
// La letra de cada fórmula adentro de un cliente (P, L, F y R de regresión).
const LETRA = { paasche: 'P', laspeyres: 'L', fisher: 'F', cpd: 'R' };
const ORDENES = ['indice', 'plata', 'volumen'];

export const DIF_CANASTA = 5;        // puntos entre Paasche y Laspeyres para decir «depende de qué compra»
export const CPD_TOL = 1e-9;         // cuánto puede moverse un a entre dos vueltas para darla por cerrada
export const CPD_VUELTAS = 500;      // tope de vueltas de las medias alternadas
export const MIN_DISPERSION = 5;     // con menos clientes, «el caro contra el barato» no dice nada
export const PUNTA = 0.1;            // la dispersión deja afuera el 10% de cada punta (el de arriba contra el de abajo)

const desempate = (a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
const ORDENAR = {
  indice: (a, b) => (b.indice - a.indice) || desempate(a, b),
  plata: (a, b) => (b.brecha - a.brecha) || desempate(a, b),
  volumen: (a, b) => (b.vv - a.vv) || (b.q - a.q) || desempate(a, b),
};
const CUANDO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };

// ══ LA REGRESIÓN CON EFECTOS FIJOS (CPD) ═══════════════════════════════════════════
// obs: [{ c: cliente, g: celda, y: log precio, w: bultos con precio }]
// Devuelve los niveles de cada cliente (a) y de cada celda (b), el grupo de cada cliente, y
// refDe(c): el promedio ponderado (por bultos) de los a de los OTROS clientes de su grupo.
export function regresionCPD(obs, { tol = CPD_TOL, maxVueltas = CPD_VUELTAS } = {}) {
  const cli = new Map(), cel = new Map();
  for (const o of obs || []) {
    if (!(o.w > 0) || !Number.isFinite(o.y)) continue;
    let c = cli.get(o.c); if (!c) { c = { obs: [], W: 0 }; cli.set(o.c, c); }
    let g = cel.get(o.g); if (!g) { g = { obs: [], W: 0 }; cel.set(o.g, g); }
    c.obs.push(o); c.W += o.w; g.obs.push(o); g.W += o.w;
  }
  // Los grupos: dos clientes están en el mismo si hay una cadena de celdas compartidas que
  // los une (A con C en una, C con B en otra). Unión de conjuntos, sin recursión.
  const padre = new Map([...cli.keys()].map((k) => [k, k]));
  const raiz = (k) => {
    let r = k;
    while (padre.get(r) !== r) r = padre.get(r);
    while (padre.get(k) !== r) { const s = padre.get(k); padre.set(k, r); k = s; }
    return r;
  };
  for (const g of cel.values()) {
    const r0 = raiz(g.obs[0].c);
    for (const o of g.obs) { const r = raiz(o.c); if (r !== r0) padre.set(r, r0); }
  }
  const idGrupo = new Map(), grupo = new Map();
  for (const k of cli.keys()) {
    const r = raiz(k);
    if (!idGrupo.has(r)) idGrupo.set(r, idGrupo.size + 1);
    grupo.set(k, idGrupo.get(r));
  }

  // Medias alternadas. Después de cada vuelta los a se centran dentro de su grupo (promedio
  // ponderado 0): la regresión sólo identifica DIFERENCIAS entre clientes, y sin centrar el
  // nivel general podría correrse de una vuelta a otra sin que nada cambie de verdad.
  const a = new Map([...cli.keys()].map((k) => [k, 0]));
  const b = new Map();
  const pasoB = () => {
    for (const [g, x] of cel) { let s = 0; for (const o of x.obs) s += o.w * (o.y - a.get(o.c)); b.set(g, s / x.W); }
  };
  let vueltas = 0, delta = Infinity;
  while (vueltas < maxVueltas && cli.size) {
    vueltas++;
    pasoB();
    const nuevo = new Map();
    for (const [k, x] of cli) { let s = 0; for (const o of x.obs) s += o.w * (o.y - b.get(o.g)); nuevo.set(k, s / x.W); }
    const centro = new Map();
    for (const [k, x] of cli) {
      const t = centro.get(grupo.get(k)) || [0, 0];
      t[0] += x.W * nuevo.get(k); t[1] += x.W;
      centro.set(grupo.get(k), t);
    }
    delta = 0;
    for (const k of cli.keys()) {
      const t = centro.get(grupo.get(k));
      const v = nuevo.get(k) - t[0] / t[1];
      delta = Math.max(delta, Math.abs(v - a.get(k)));
      a.set(k, v);
    }
    if (delta < tol) break;
  }
  // Un último paso con los b finales: así cada a es EXACTAMENTE el promedio ponderado de
  // (log p − b) de sus celdas, la misma cuenta que después se sortea para el margen.
  pasoB();
  for (const [k, x] of cli) { let s = 0; for (const o of x.obs) s += o.w * (o.y - b.get(o.g)); a.set(k, s / x.W); }

  const suma = new Map();
  for (const [k, x] of cli) {
    const t = suma.get(grupo.get(k)) || { sa: 0, W: 0, n: 0 };
    t.sa += x.W * a.get(k); t.W += x.W; t.n++;
    suma.set(grupo.get(k), t);
  }
  const refDe = (k) => {
    const x = cli.get(k); if (!x) return null;
    const t = suma.get(grupo.get(k));
    const W = t.W - x.W;
    return W > 0 ? (t.sa - x.W * a.get(k)) / W : null;
  };
  const tamGrupo = new Map([...suma].map(([id, t]) => [id, t.n]));
  return { a, b, grupo, tamGrupo, grupos: idGrupo.size, refDe, W: new Map([...cli].map(([k, x]) => [k, x.W])),
    vueltas, delta: cli.size ? delta : 0, convergio: !cli.size || delta < tol };
}

// ══ EL MARGEN DE LAS CUATRO FÓRMULAS: EL MÉTODO DE LA BASE, CON LOS MISMOS SORTEOS ═════
// Lo que se sortea de un cliente: sus SEMANAS ENTERAS (todas las celdas de esa ventana
// sumadas, en el orden en que aparecen, como porVentana() de la base) o, con menos de
// MIN_VENTANAS, sus celdas. Cada unidad lleva lo que necesita cada fórmula:
//   imp, aRef: lo pagado y lo que valía a precio de los demás (Paasche);
//   impL, aRefL: la canasta de los demás a su precio y al de ellos (Laspeyres);
//   w, wd: los bultos con precio y Σ bultos × d, con d = log p − b (la regresión).
function unidades(cs, porVent) {
  const una = (c) => ({ ventana: c.ventana, imp: c.imp, aRef: c.aRef, impL: c.precio * c.qOtros, aRefL: c.ref * c.qOtros,
    w: c.qP, wd: c.qP * c.d });
  if (!porVent) return cs.map(una);
  const m = new Map();
  for (const c of cs) {
    const x = m.get(c.ventana) || { ventana: c.ventana, imp: 0, aRef: 0, impL: 0, aRefL: 0, w: 0, wd: 0 };
    x.imp += c.imp; x.aRef += c.aRef; x.impL += c.precio * c.qOtros; x.aRefL += c.ref * c.qOtros;
    x.w += c.qP; x.wd += c.qP * c.d;
    m.set(c.ventana, x);
  }
  return [...m.values()];
}
// Cada fórmula escrita como cociente { imp, aRef }, para medirla con las piezas de la base
// (dispersion, sigmaModerada): log(imp/aRef) es lo que salta y aRef, lo que pesa. La regresión
// es el promedio de d pesado por bultos: imp = bultos·e^d, aRef = bultos.
const COCIENTE = {
  P: (x) => ({ ventana: x.ventana, imp: x.imp, aRef: x.aRef }),
  L: (x) => ({ ventana: x.ventana, imp: x.impL, aRef: x.aRefL }),
  R: (x) => ({ ventana: x.ventana, imp: x.w * Math.exp(x.wd / x.w), aRef: x.w }),
};
// El piso del margen, la misma cuenta que margenIndice(): I·exp(±z·σ/√n), con σ el vaivén del
// cliente completado con el de la cartera (sigmaModerada) y n la base efectiva ((Σa)²/Σa²).
function pisoDe(us, sPool) {
  const s = sPool > 0 ? sigmaModerada(us.filter((x) => x.imp > 0 && x.aRef > 0), sPool) : 0;
  const A = sumar(us, (x) => x.aRef), A2 = sumar(us, (x) => x.aRef * x.aRef);
  if (!(s > 0 && A > 0 && A2 > 0)) return null;
  return { I: sumar(us, (x) => x.imp) / A * 100, h: zDe(NIVEL_MARGEN) * s / Math.sqrt(A * A / A2) };
}
// El vaivén de toda la cartera para una fórmula, por celdas y por semanas, medido con
// dispersion() de la base. porCli: las celdas (con d) de cada cliente.
export function sigmaCartera(porCli, f) {
  const como = COCIENTE[f];
  return {
    celdas: dispersion(porCli.map((cs) => unidades(cs, false).map(como))).celdas,
    ventanas: dispersion(porCli.map((cs) => unidades(cs, true).map(como))).celdas,
  };
}
// cs: las celdas del cliente en el orden de la base [{ ventana, imp, aRef, precio, ref, qOtros, qP, d }].
// sigma: { P, L, R } el vaivén de la cartera de cada fórmula ({ celdas, ventanas }).
// refR: el nivel de los demás en la regresión (sin él la regresión no tiene margen).
// Devuelve { P, L, F, R }, cada uno con la forma de margenIndice(): { lo, hi, nivel, porVentanas, piso }.
// Con la misma semilla y el mismo vaivén, P sale IDÉNTICO al de la base (lo clava un test).
export function margenesJuntos(cs, { semilla = 1, sigma = {}, refR = null } = {}) {
  const n = (cs || []).length;
  if (n < MIN_CELDAS) return null;
  const vents = unidades(cs, true);
  const porVent = vents.length >= MIN_VENTANAS;
  const u = porVent ? vents : unidades(cs, false);
  const k = u.length;
  const rnd = sorteador(semilla);
  const vP = [], vL = [], vF = [], vR = [];
  for (let b = 0; b < REMUESTREOS; b++) {
    let p1 = 0, p2 = 0, l1 = 0, l2 = 0, w = 0, wd = 0;
    for (let i = 0; i < k; i++) {
      const c = u[(rnd() * k) | 0];
      p1 += c.imp; p2 += c.aRef; l1 += c.impL; l2 += c.aRefL; w += c.w; wd += c.wd;
    }
    if (p2 > 0) vP.push(p1 / p2 * 100);
    if (l2 > 0) vL.push(l1 / l2 * 100);
    if (p2 > 0 && l2 > 0) vF.push(Math.sqrt(p1 / p2 * 100 * (l1 / l2 * 100)));
    if (w > 0 && refR != null) vR.push(100 * Math.exp(wd / w - refR));
  }
  const de = (s) => s && (porVent ? s.ventanas : s.celdas);
  const pP = pisoDe(u.map(COCIENTE.P), de(sigma.P));
  const pL = pisoDe(u.map(COCIENTE.L), de(sigma.L));
  const pR = refR != null ? pisoDe(u.map(COCIENTE.R), de(sigma.R)) : null;
  const cP = sumar(u, (x) => x.imp) / sumar(u, (x) => x.aRef) * 100;
  const cL = sumar(u, (x) => x.impL) / sumar(u, (x) => x.aRefL) * 100;
  const cR = refR != null ? 100 * Math.exp(sumar(u, (x) => x.wd) / sumar(u, (x) => x.w) - refR) : null;
  const a = (1 - NIVEL_MARGEN) / 2;
  const corte = (vals, centro, h) => {
    if (vals.length < REMUESTREOS / 2) return null;
    vals.sort((x, y) => x - y);
    let lo = percentil(vals, a), hi = percentil(vals, 1 - a), piso = false;
    if (h > 0 && Number.isFinite(centro)) {
      if (centro * Math.exp(-h) < lo) { lo = centro * Math.exp(-h); piso = true; }
      if (centro * Math.exp(h) > hi) { hi = centro * Math.exp(h); piso = true; }
    }
    return { lo: aRedondo(lo), hi: aRedondo(hi), nivel: NIVEL_MARGEN, porVentanas: porVent, piso };
  };
  return {
    P: corte(vP, pP && pP.I, pP && pP.h),
    L: corte(vL, pL && pL.I, pL && pL.h),
    // El punto medio: su piso es el punto medio de los dos pisos (en logaritmos, el promedio).
    F: corte(vF, Math.sqrt(cP * cL), ((pP ? pP.h : 0) + (pL ? pL.h : 0)) / 2),
    R: corte(vR, cR, pR && pR.h),
  };
}

const firmeDe = (ic) => !!(ic && (ic.lo > 100 || ic.hi < 100));

// ── Textos chicos que se repiten ─────────────────────────────────────────────────
// En los textos que el panel parte en renglones (fichas y notas), la plata va con espacios
// que no se cortan: «$» en un renglón y el número en el otro no se lee. Y el signo, pegado al
// «$» con una unión invisible (U+2060): el navegador puede cortar entre «−» y «$», y un «−»
// solo al final del renglón se lee como un guion.
const UNION = String.fromCharCode(0x2060);
const pegado = (s) => String(s).replace(/ /g, ' ').replace(/([+−])\$/g, (m, sg) => sg + UNION + '$');
const pesos = (v) => pegado(fmtPlata(v));
const pesosCortos = (v) => pegado(fmtPlataCorta(v));
const plataSigno = (b, corta = true) => (b >= 0 ? '+' : '−') + (corta ? fmtPlataCorta(Math.abs(b)) : fmtPlata(Math.abs(b)));
const confianzaTxt = (f) => (f.pocaBase ? 'Poca base' : f.provisorio ? 'Provisorio: falta precio' : f.firme ? 'Firme' : 'Puede ser casualidad');
const clientesTxt = (n) => fmtNum(n) + (n === 1 ? ' cliente' : ' clientes');
// «cliente» o «cluster», según lo que se compara (d.unidad).
const uTxt = (d, n) => (d.unidad === 'clusters' ? (n === 1 ? 'cluster' : 'clusters') : (n === 1 ? 'cliente' : 'clientes'));
const uN = (d, n) => fmtNum(n) + ' ' + uTxt(d, n);
const bultosTxt = (n) => fmtNum(n) + (n === 1 ? ' bulto' : ' bultos');
const noSePuede = (n) => (n === 1 ? ' no se puede comparar' : ' no se pueden comparar');
// Parte un texto en renglones que entren en «ancho» px (para lo que va debajo del gráfico).
function renglones(s, ancho, tam) {
  const out = [];
  let r = '';
  for (const p of String(s).split(' ')) {
    const prueba = r ? r + ' ' + p : p;
    if (r && anchoTexto(prueba, tam) > ancho) { out.push(r); r = p; } else r = prueba;
  }
  if (r) out.push(r);
  return out;
}

// Por qué un cliente (o un cluster) con remitos no tiene barra. Tiene que ser LA razón: con
// «sólo los elegidos», «nadie más llevó lo mismo» sería falso; y si los demás lo llevaron pero sin
// precio todavía, también. ctx.ningunOtroTxt lo dice según la base y lo que se compara.
function motivoAfuera(c, ctx, otrosSinPrecio) {
  if (!(c.qP > 0)) {
    if (c.qRaro > 0) return c.qSin > 0 ? 'sin precio todavía, y lo que tiene precio parece error de carga' : 'sus precios parecen errores de carga';
    return 'todo sin precio todavía';
  }
  const cuando = CUANDO[ctx.momento] || 'en el mismo momento';
  const elegidos = ctx.baseRestringida;
  const clusters = ctx.unidad === 'clusters';
  const delCluster = ctx.baseCluster ? ' del cluster «' + ctx.baseCluster.nombre + '»' : '';
  if (ctx.minOtros > 1) {
    return 'nunca hubo ' + ctx.minOtros + (clusters ? ' clientes de afuera del cluster' : delCluster ? ' clientes más' + delCluster : elegidos ? ' elegidos más' : ' clientes más')
      + ' con precio en lo mismo ' + cuando;
  }
  if (otrosSinPrecio.has(c.clave)) {
    return (clusters ? 'los clientes de afuera del cluster' : delCluster ? 'los otros' + delCluster : elegidos ? 'los otros elegidos' : 'los demás')
      + ' que llevaron lo mismo ' + cuando + ' todavía no tienen precio';
  }
  return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
}

// Las celdas de cada unidad que encontró la base, con los bultos de los demás en cada una (para
// Laspeyres). Se copian: los objetos de la base no se tocan.
function celdasConOtros(cx, comp) {
  const C = celdas(cx);
  const opRef = { base: cx.base, esSeguido: cx.esSeguido, minOtros: cx.minOtros };
  const celdasDe = new Map();
  for (const o of comp.values()) {
    if (o.indice == null || !o.celdas.length) continue;
    celdasDe.set(o.clave, o.celdas.map((c) => {
      const ref = referenciaEnCelda(C.get(c.key), o.clave, opRef);
      return { key: c.key, item: c.item, env: c.env, ventana: c.ventana, qP: c.qP, imp: c.imp, precio: c.precio,
        ref: c.ref, aRef: c.aRef, nOtros: c.nOtros, qOtros: ref ? ref.qOtros : 0 };
    }));
  }
  return celdasDe;
}
const obsDe = (celdasDe) => {
  const obs = [];
  for (const [k, cs] of celdasDe) for (const c of cs) obs.push({ c: k, g: c.key, y: Math.log(c.precio), w: c.qP });
  return obs;
};
// d = log p − b: el precio de la unidad contra lo que vale ese producto en ese momento. Sin el
// nivel de la celda (no debería pasar: toda celda de un cluster es de alguno de sus clientes), null.
const conNivel = (celdasDe, b) => {
  const out = new Map();
  for (const [k, cs] of celdasDe) {
    const xs = cs.map((c) => ({ ...c, d: b.has(c.key) ? Math.log(c.precio) - b.get(c.key) : null }));
    out.set(k, xs);
  }
  return out;
};

const indice = {
  id: 'indice',
  titulo: 'Ranking de precio comparable',
  corto: 'Ranking de precio',
  grupo: 'precio',
  orden: 4,
  origen: 'Índice de precio «igual con igual» (Farris y otros, «Marketing Metrics») y realización de precio y fuga de las auditorías de precios (Bain con PricefxPlasma, Vendavo, PROS, Umbrex). Las maneras de sumar la canasta —lo que compró él, lo que compraron los demás y el punto medio de las dos— son las del Manual del índice de precios al consumidor (OIT/FMI, 2004); «Todos juntos» es la comparación con que el Banco Mundial compara precios entre países (Summers, 1973; Diewert, 2005).',
  pregunta: '¿Quién paga más y quién menos por lo mismo, y cuánta plata es eso?',
  comoSeLee: [
    'Cada barra es un cliente y sale de **100 = lo que pagaron los demás** por el mismo producto, en el mismo envase y el mismo momento, sin contarlo a él. **Hacia la derecha** (verde azulado) paga más; **hacia la izquierda** (rojo), paga menos. 97 quiere decir que se le cobra el 97% de lo que pagan los demás: los consultores lo llaman **realización de precio**.',
    'A la derecha de cada barra, el índice y la **plata de más o de menos**: la diferencia del índice aplicada a lo que el cliente compró, al precio de los demás. Con «' + FORMULA.paasche.t + '» es exactamente lo que pagó contra lo que habrían pagado los demás por lo mismo; con las otras fórmulas es una **estimación**, y la pantalla lo dice.',
    'La rayita fina con topes es el **margen de error** (' + fmtPct(NIVEL_MARGEN * 100) + ': acierta ' + nivelTxt() + '). Una barra **hueca** tiene poca base, más de la mitad de lo suyo todavía sin precio, o un margen que cruza el 100: no decidir con ella todavía.',
    'La **fórmula** elige qué canasta se valúa a los dos precios: **lo que compró él**, **lo que compraron los demás** en esos mismos productos y momentos, o el **punto medio de las dos**. Si las dos primeras se separan ' + DIF_CANASTA + ' puntos o más, el resultado **depende de qué compra**: paga distinto según el producto, y conviene abrir su ficha.',
    '**Todos juntos** pone a todos los clientes en una misma escala: sirve cuando dos clientes nunca compraron lo mismo en el mismo momento, porque los conecta a través de los que coincidieron con los dos.',
    'La **plata de menos** es lo que entraría si los que pagan menos pagaran como los demás. Contra un promedio siempre hay alguien abajo: no es plata perdida, es hasta dónde se puede negociar; lo **firme** es la parte que se puede reclamar con datos.',
    'Entran en el gráfico los de **más plata en juego** (o más volumen, si se ordena por volumen) y los **elegidos siempre**, con el nombre en negrita. El volumen pone cada bulto a lo que valía esa semana, así se suman productos distintos. El resto está en la tabla, y el gráfico dice cuántos quedaron afuera.',
    'Lo que está **sin precio todavía** cuenta en el volumen y nunca en el precio. Un clic en una barra abre la ficha del cliente, producto por producto.',
  ],
  usa: ['momento', 'base'],
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'formula', t: 'Fórmula', tipo: 'select', def: 'paasche', opciones: FORMULAS.map((f) => ({ v: f.v, t: f.t })) },
    { id: 'orden', t: 'Ordenar por', tipo: 'seg', def: 'indice', opciones: [{ v: 'indice', t: 'Índice' }, { v: 'plata', t: 'Plata' }, { v: 'volumen', t: 'Volumen' }] },
    { id: 'cuantos', t: 'Cuántos', tipo: 'seg', def: '25', opciones: [{ v: '25', t: '25' }, { v: '50', t: '50' }, { v: 'todos', t: 'Todos' }] },
    { id: 'margen', t: 'Margen de error', tipo: 'seg', def: 'si', opciones: [{ v: 'si', t: 'Mostrar' }, { v: 'no', t: 'No' }] },
  ],

  analizar(ctx, op = {}) {
    const formula = FORMULA[op.formula] ? op.formula : 'paasche';
    const orden = ORDENES.includes(op.orden) ? op.orden : 'indice';
    const tope = op.cuantos === 'todos' ? Infinity : Math.max(1, Math.floor(Number(op.cuantos) || 25));
    const comp = comparables(ctx);
    const C = celdas(ctx);
    const pc = porCliente(ctx);
    const porClusters = ctx.unidad === 'clusters';
    // ¿El cliente es de LO QUE SE MIRA? (V1168) Con clusters entran sólo los elegidos arriba: el
    // cliente que sólo está en clusters sacados sigue en la base (con «Contra: todos» es de los de
    // afuera de cada uno), pero no es de lo que se mira, y no cuenta en los totales que lo describen.
    // Con clientes, o con todos los clusters elegidos, todos lo son.
    const enUnidad = ctx.enUnidad || (() => true);

    // 1. Las celdas de cada unidad: las MISMAS que encontró la base (mismo producto, mismo
    //    envase, mismo momento, con los demás sin ella), más los bultos de los demás en cada una
    //    (para Laspeyres).
    const celdasDe = celdasConOtros(ctx, comp);

    // 2. La regresión, con todas las celdas de los CLIENTES a la vez (con clusters también: ver
    //    arriba), y lo de cada unidad en ella: d = log p − b (su precio contra lo que vale ese
    //    producto en ese momento).
    const cc = ctx.comoClientes();
    const celdasCli = porClusters ? celdasConOtros(cc, comparables(cc)) : celdasDe;
    const reg = regresionCPD(obsDe(celdasCli));
    const conD = conNivel(celdasDe, reg.b);
    const conDCli = porClusters ? conNivel(celdasCli, reg.b) : conD;
    // El nivel de los demás de cada unidad en la regresión. Con clientes, el de la regresión (los
    // otros clientes de su grupo). Con clusters, el de los clientes de AFUERA del cluster en los
    // grupos de sus clientes.
    const refRDe = (k) => {
      if (!porClusters) return reg.refDe(k);
      const mios = ctx.miembros(k);
      const grupos = new Set([...mios].filter((x) => reg.a.has(x)).map((x) => reg.grupo.get(x)));
      let sa = 0, W = 0;
      for (const [x, a] of reg.a) {
        if (mios.has(x) || !grupos.has(reg.grupo.get(x))) continue;
        sa += reg.W.get(x) * a; W += reg.W.get(x);
      }
      return W > 0 ? sa / W : null;
    };
    // El vaivén de la cartera de cada fórmula (el de Paasche, el mismo de la base). Con clusters,
    // con el piso de los clientes, como el de la base. V1168: con «Contra: todos los demás clientes»
    // y clusters sacados arriba, el de los clusters se mide con TODOS (ctx.conTodas()), como el de la
    // base: sacar un cluster no le cambia el margen de error a los que quedan.
    const ct = porClusters && !ctx.baseRestringida && (ctx.sacados || []).length && ctx.conTodas ? ctx.conTodas() : null;
    const conDVaiven = ct ? conNivel(celdasConOtros(ct, comparables(ct)), reg.b) : conD;
    const sigmaDe = (f) => {
      const u = sigmaCartera([...conDVaiven.values()], f);
      return porClusters ? pisoDeClientes(u, sigmaCartera([...conDCli.values()], f)) : u;
    };
    const sigma = { P: comp.dispersion, L: sigmaDe('L'), R: sigmaDe('R') };
    // Con clusters, todos van elegidos de oficio: mientras estén todos, ninguno se destaca.
    const todosElegidos = porClusters && ctx.seguidos.length === (ctx.unidades || []).length;
    const destacado = (k) => ctx.esSeguido(k) && !todosElegidos;

    // 3. Cada cliente: los cuatro índices, sus márgenes y su plata.
    const medidos = [];
    for (const [k, cs] of conD) {
      const o = comp.get(k), s = pc.get(k) || {};
      let l1 = 0, l2 = 0;
      for (const c of cs) { l1 += c.precio * c.qOtros; l2 += c.ref * c.qOtros; }
      // El nivel de la unidad: con clientes, el de la regresión; con clusters, el promedio por
      // bultos de los d de sus celdas (la misma cuenta que el último paso de la regresión).
      const sinNivel = cs.some((c) => c.d == null);
      const refR = sinNivel ? null : refRDe(k);
      const aK = porClusters ? sumar(cs, (c) => c.qP * c.d) / sumar(cs, (c) => c.qP) : reg.a.get(k);
      const P = o.indice;
      const L = l2 > 0 ? aRedondo(l1 / l2 * 100) : null;
      const F = L != null ? aRedondo(Math.sqrt(P * L)) : null;
      const R = refR != null ? aRedondo(100 * Math.exp(aK - refR)) : null;
      const m = margenesJuntos(cs, { semilla: hashTexto(k), sigma, refR });
      // El margen de Paasche es el de la base (el mismo de la matriz); los otros, del mismo
      // método y de los mismos sorteos.
      const margenes = { P: o.ic, L: m && m.L, F: m && m.F, R: m && m.R };
      const valores = { P, L, F, R };
      const plata = {};
      for (const x of ['P', 'L', 'F', 'R']) plata[x] = valores[x] == null ? null : x === 'P' ? o.brecha : aRedondo(o.aRef * (valores[x] / 100 - 1), o.aRef);
      const x = LETRA[formula];
      const firme = firmeDe(margenes[x]);
      medidos.push({
        clave: k, nombre: o.nombre, seguido: destacado(k), nClientes: s.nClientes,
        q: s.q || 0, qP: s.qP || 0, qSin: s.qSin || 0, qRaro: s.qRaro || 0, imp: s.imp || 0, vv: s.vv || 0, qSinValor: s.qSinValor || 0,
        qComp: o.qComp, cobertura: o.cobertura, cobPrecio: o.cobPrecio, provisorio: o.provisorio, celdas: cs, pocaBase: o.pocaBase,
        pagado: o.pagado, aRef: o.aRef,
        P, L, F, R, margenes, plata, refR,
        indice: valores[x], ic: margenes[x], brecha: plata[x], firme,
        // Hueco = no decidir con él: la regla de la base (o.solido), con el margen de la fórmula elegida.
        solido: !o.pocaBase && firme && !o.provisorio,
        canasta: L != null && Math.abs(P - L) >= DIF_CANASTA,
        grupo: porClusters ? reg.grupo.get([...ctx.miembros(k)].find((x) => reg.grupo.has(x))) : reg.grupo.get(k),
      });
    }
    // Una fórmula que no se pudo calcular para alguien (no debería pasar: todas usan las
    // mismas celdas) lo manda a la tabla con su motivo antes que dibujarlo sin número.
    const sinFormula = medidos.filter((m) => m.indice == null);
    const conIndice = medidos.filter((m) => m.indice != null);

    // 4. El orden y el puesto, entre todos los medidos.
    conIndice.sort(ORDENAR[orden]);
    conIndice.forEach((m, i) => { m.puesto = i + 1; });

    // 5. Quiénes entran en el gráfico: los elegidos siempre, y después los de más plata en
    //    juego (o más volumen valorizado, si se ordena por volumen) hasta el tope.
    const relevancia = orden === 'volumen'
      ? ORDENAR.volumen
      : (a, b) => (Math.abs(b.brecha) - Math.abs(a.brecha)) || desempate(a, b);
    const entran = new Set(conIndice.filter((m) => m.seguido).map((m) => m.clave));
    for (const m of conIndice.slice().sort(relevancia)) {
      if (entran.size >= tope) break;
      entran.add(m.clave);
    }
    const mostrados = conIndice.filter((m) => entran.has(m.clave));

    // 6. Los que no se pueden comparar: a la tabla, con el motivo. Con «sólo los elegidos», los
    //    no elegidos no se miden por decisión: se cuentan aparte, no van como «afuera».
    const otrosSinPrecio = new Set();
    for (const cel of C.values()) {
      for (const [k, x] of cel.cli) {
        if (!(x.qP > 0) || celdasDe.has(k)) continue;
        const cuenta = !ctx.baseRestringida || ctx.esSeguido(k);
        // Lo de los demás: el total de la base menos lo suyo que está en ella (con clusters, un
        // cliente compartido no se resta dos veces).
        if (cuenta && cerrarSuma(cel.tot.q - (x.qB !== undefined ? x.qB : x.q)) > 0) otrosSinPrecio.add(k);
      }
    }
    const afuera = sinFormula.map((m) => ({ clave: m.clave, nombre: m.nombre, q: m.q, qP: m.qP, qSin: m.qSin, vv: m.vv, seguido: m.seguido,
      motivo: 'no se pudo calcular con esta fórmula' }));
    let noElegidos = 0;
    for (const c of pc.values()) {
      if (celdasDe.has(c.clave)) continue;
      if (ctx.baseRestringida && !ctx.esSeguido(c.clave)) { noElegidos++; continue; }
      afuera.push({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, vv: c.vv, seguido: destacado(c.clave),
        motivo: motivoAfuera(c, ctx, otrosSinPrecio) });
    }
    afuera.sort((a, b) => (b.vv - a.vv) || (b.q - a.q) || desempate(a, b));

    // 7. Lo de arriba: la plata de más, la de menos (la fuga) y cuánto separa al que paga caro
    //    del que paga barato.
    const masL = conIndice.filter((m) => m.brecha > 0), menosL = conIndice.filter((m) => m.brecha < 0);
    const mas = sumar(masL, (m) => m.brecha);
    const menos = sumar(menosL, (m) => -m.brecha);
    const masFirme = sumar(masL.filter((m) => m.solido), (m) => m.brecha);
    const menosFirme = sumar(menosL.filter((m) => m.solido), (m) => -m.brecha);
    // «Con base»: ni poca base ni provisorio (el número de un provisorio puede cambiar al liquidarse).
    const conBase = conIndice.filter((m) => !m.pocaBase && !m.provisorio);
    const paraDisp = conBase.length >= MIN_DISPERSION ? conBase : conIndice;
    let dispersion = null;
    if (paraDisp.length >= MIN_DISPERSION) {
      const vs = paraDisp.map((m) => m.indice).sort((a, b) => a - b);
      const arriba = percentil(vs, 1 - PUNTA), abajo = percentil(vs, PUNTA);
      if (abajo > 0) dispersion = { arriba, abajo, razon: arriba / abajo, n: vs.length, soloConBase: paraDisp === conBase };
    }
    const mirados = [...pc.values()].filter((c) => !ctx.baseRestringida || ctx.esSeguido(c.clave));
    // Con clusters, los bultos se cuentan de los CLIENTES (cada uno una vez): un cliente de dos
    // clusters no tiene el doble de bultos. Y sólo los de los clusters que se miran (V1168): con
    // «Contra: todos», los bultos de un cluster sacado arriba no son de lo que se mira, y contarlos
    // acá bajaba la cobertura por sacarlo («Sólo el 23% encontró con quién compararse», con lo de los
    // que quedan comparado entero). Lo comparado (qComp) ya era sólo de los clusters medidos. Con
    // todos elegidos, todo cliente es de alguno (o de «Sin cluster»): da lo mismo que antes.
    const pcCli = porClusters ? porCliente(cc) : null;
    const miradosCli = porClusters
      ? [...pcCli.values()].filter((c) => enUnidad(c.clave) && (!ctx.baseRestringida || ctx.enBase(c.clave)))
      : mirados;
    const qPTot = sumar(miradosCli, (c) => c.qP);
    const qSinTot = cerrarSuma(sumar(miradosCli, (c) => c.qSin));
    // Lo comparado: con clusters, los bultos de cada cliente en las celdas donde su cluster
    // encontró con quién (una vez aunque esté en dos clusters).
    let qComp = sumar(conIndice, (m) => m.qComp);
    if (porClusters) {
      const ya = new Set();
      qComp = 0;
      for (const m of conIndice) {
        for (const c of m.celdas) {
          const cel = C.get(c.key);
          for (const k of ctx.miembros(m.clave)) {
            const x = cel && cel.clientes.get(k);
            if (!x || !(x.qP > 0) || ya.has(k + '|' + c.key)) continue;
            ya.add(k + '|' + c.key); qComp += x.qP;
          }
        }
      }
    }
    // Los clientes que están en más de un cluster medido: su plata suma en cada uno.
    const compartidos = new Set();
    if (porClusters) {
      const us = conIndice.map((m) => m.clave);
      for (let i = 0; i < us.length; i++) {
        for (let j = i + 1; j < us.length; j++) for (const k of ctx.comparten(us[i], us[j])) if (pcCli.has(k)) compartidos.add(k);
      }
    }
    // Los grupos de «Todos juntos» que tocan lo que se mira (V1168). Con clusters y «Contra: todos»,
    // la regresión lleva también a los clientes de los clusters sacados (son de los demás de cada
    // uno). Si ellos solos forman un grupo aparte, no separa a ninguno de los que se ven: avisar
    // «2 grupos que nunca coinciden» sería hablar de un cluster que no está. Con clientes, o con todos
    // elegidos, son todos los grupos.
    const gruposMirados = new Set([...reg.grupo].filter(([k]) => enUnidad(k)).map(([, g]) => g));

    return {
      formula, orden, tope: Number.isFinite(tope) ? tope : null,
      medidos: conIndice, mostrados, afuera, noElegidos, nElegidos: ctx.seguidos.length,
      ocultos: conIndice.length - mostrados.length,
      mas, menos, masFirme, menosFirme, nMas: masL.length, nMenos: menosL.length,
      dispersion,
      canasta: conIndice.filter((m) => m.canasta).sort((a, b) => (Math.abs(b.P - b.L) - Math.abs(a.P - a.L)) || desempate(a, b)),
      provisorios: conIndice.filter((m) => m.provisorio && !m.pocaBase).length,
      cobertura: qPTot > 0 ? aRedondo(qComp / qPTot) : 0, qComp, qSinTot,
      // Con clusters, de los clientes (cada uno una vez), como qPTot y qSinTot.
      qSinValor: cerrarSuma(sumar(miradosCli, (c) => c.qSinValor)),
      cpd: { convergio: reg.convergio, vueltas: reg.vueltas, delta: reg.delta, grupos: gruposMirados.size,
        tamGrupo: Object.fromEntries([...reg.tamGrupo].filter(([g]) => gruposMirados.has(g))) },
      momento: ctx.momento, base: ctx.base, minOtros: ctx.minOtros,
      // Lo que se compara y contra quién, para los textos (dibujar no recibe siempre el ctx).
      unidad: ctx.unidad, baseRestringida: ctx.baseRestringida, baseTxt: ctx.baseTxt,
      baseCluster: ctx.baseCluster ? ctx.baseCluster.nombre : null,
      nUnidades: pc.size, compartidos: compartidos.size,
      nElegidosConRemitos: [...pc.keys()].filter((k) => ctx.esSeguido(k)).length,
      // Para el vacío con clusters (V1168): cuántos se sacaron arriba, si hay algún remito en lo que
      // se mira y los nombres de los elegidos (el que no tiene remitos se nombra).
      nSacados: porClusters ? (ctx.sacados || []).length : 0,
      hayRemitos: ctx.filas.length > 0,
      nombresElegidos: porClusters ? (ctx.unidades || []).map((u) => ctx.nombre(u)) : null,
    };
  },

  dibujar(d, { ancho = 900, op = {} } = {}) {
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const F = FORMULA[d.formula] || FORMULA.paasche;
    // Con otra fórmula que no sea «lo que compró él», la plata es una estimación (regla 10).
    const est = d.formula !== 'paasche';
    const conEst = est ? ' (estimado con «' + F.t + '»)' : '';
    const tabla = tablaDelRanking(d, W);
    const avisos = avisosDe(d);
    if (!d.medidos.length) {
      // Nada que dibujar, pero nada desaparece: la tabla lleva a cada uno con su motivo.
      const sinElegidos = d.baseRestringida && !d.afuera.length && d.noElegidos > 0;
      const vacioU = d.unidad === 'clusters' ? vacioDeClusters(d)
        : d.baseCluster && d.nElegidosConRemitos < 2
          ? { titulo: 'No hay con quién comparar adentro del cluster',
            texto: 'El cluster «' + d.baseCluster + '» necesita al menos dos clientes con remitos en lo que se está mirando para comparar a sus clientes entre ellos.' }
          : null;
      return resultado({
        vacio: vacioU || (sinElegidos
          ? { titulo: 'No hay clientes elegidos para comparar',
            texto: 'Con «Contra: sólo los clientes elegidos» se compara a los elegidos entre ellos, y en lo que se está mirando no hay ninguno elegido con remitos. Elegí clientes arriba, o compará contra todos los demás clientes.' }
          : { titulo: 'No hay clientes para ordenar',
            texto: d.afuera.length
              ? 'Hay ' + clientesTxt(d.afuera.length) + ' con remitos, pero'
                + (d.afuera.length === 1 ? ' no se puede comparar: en la tabla está con su motivo.' : ' ninguno se puede comparar: en la tabla está cada uno con su motivo.')
                + ' Probá con «el mismo mes» o con más fechas.'
              : 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.' }),
        tabla: d.afuera.length ? tabla : '',
        kpis: d.afuera.length ? [kpi(d.unidad === 'clusters' ? 'Clusters medidos' : 'Clientes medidos', '0', fmtNum(d.afuera.length) + noSePuede(d.afuera.length) + ' (en la tabla)')]
          : sinElegidos ? [kpi('Clientes medidos', '0', fmtNum(d.noElegidos) + (d.noElegidos === 1 ? ' no elegido' : ' no elegidos') + ', sin medir')] : [],
        avisos,
      });
    }

    const conMargen = op.margen !== 'no';
    const filas = d.mostrados;
    const n = filas.length;
    const angosto = W < 560;
    const tam = angosto ? 10.5 : 11;
    const altoFila = angosto ? 24 : 26;
    const altoBarra = angosto ? 12 : 14;

    // ── Las columnas: nombre | barras | índice | plata. Lo de la derecha se mide con lo que
    //    va a decir, así nunca se pisa con las barras ni se sale del dibujo.
    const tIdx = filas.map((f) => fmtIndice(f.indice));
    const tPla = filas.map((f) => plataSigno(f.brecha));
    const hIdx = 'Índice', hPla = angosto ? 'Plata' : 'De más / de menos';
    const wIdx = Math.max(anchoTexto(hIdx, 10.5), ...tIdx.map((t) => anchoTexto(t, tam + 0.5)));
    const wPla = Math.max(anchoTexto(hPla, 10.5), ...tPla.map((t) => anchoTexto(t, tam)));
    const xPla = W - 4;
    const xIdx = xPla - wPla - (angosto ? 8 : 16);
    const anchoNombre = Math.max(84, Math.min(230, Math.round(W * 0.2)));
    const X0 = anchoNombre + 10, X1 = xIdx - wIdx - (angosto ? 12 : 18);
    // El nombre, medido con la letra del panel (anchoTexto): en MAYÚSCULAS una letra pesa
    // mucho más que un promedio. El de un elegido va en negrita (700), un poco más ancha que
    // la semibold con que mide la base: se le deja un 5% de aire.
    const nombreQueEntra = (f) => cortarTexto(f.nombre, (anchoNombre - 2) / (f.seguido ? 1.05 : 1), tam);

    // ── La escala: incluye siempre el 100 y todos los índices dibujados. El margen la puede
    //    estirar un poco (hasta un 30% del ancho de los índices), no tanto como para aplastar
    //    las barras: lo que se pasa se corta en el borde SIN tope (el tope dice «acá termina»;
    //    sin tope, «sigue»).
    const vs = filas.map((f) => f.indice);
    const mn0 = Math.min(100, ...vs), mx0 = Math.max(100, ...vs);
    let mn = mn0, mx = mx0;
    if (conMargen) {
      const ext = Math.max(6, (mx0 - mn0) * 0.3);
      for (const f of filas) {
        if (!f.ic) continue;
        mn = Math.min(mn, Math.max(f.ic.lo, mn0 - ext));
        mx = Math.max(mx, Math.min(f.ic.hi, mx0 + ext));
      }
    }
    mn = Math.max(mn, 50); mx = Math.min(mx, 200);
    const pad = Math.max(1.5, (mx - mn) * 0.05);
    let lo = mn - pad, hi = mx + pad;
    if (100 - lo < 4) lo = 96;
    if (hi - 100 < 4) hi = 104;
    const sx = escalaLineal(lo, hi, X0, X1);
    const x100 = sx(100);

    // ── El encabezado: el nombre de la línea del 100 va centrado arriba de ella, corrido lo
    //    justo para no salirse del dibujo ni pisar el encabezado «Índice» (a 320 px queda
    //    lugar de sobra: unos 200 px para una etiqueta de 104). Las flechas «paga menos /
    //    paga más» van sólo si entran sin pisar nada. Los anchos se estiman un 12% más
    //    largos: la etiqueta va en negrita.
    const lRef = 'Los demás = 100';
    const wRef = anchoTexto(lRef, 11) * 1.12;
    const topeDer = xIdx - Math.max(wIdx, anchoTexto(hIdx, 10.5) * 1.12) - 8;
    const refIzq = Math.max(2, Math.min(topeDer - wRef, x100 - wRef / 2));
    const Y0 = 30, Y1 = Y0 + n * altoFila;
    const yCab = Y0 - 10;
    const yEje = Y1 + 6;

    let s = '';
    // La grilla y el eje (abajo), detrás de todo.
    const ticks = ticksLindos(lo, hi, Math.max(3, Math.min(10, Math.floor((X1 - X0) / 64))));
    // El título del eje más largo que entre entero (ejeX recorta con «…» lo que no entra).
    const titulos = ['Índice de precio comparable (100 = lo que pagan los demás por lo mismo)',
      'Índice (100 = lo que pagan los demás por lo mismo)', 'Índice (100 = los demás)'];
    const tituloEje = titulos.find((t) => anchoTexto(t, 11.5) * 1.12 <= Math.abs(X1 - X0) + 40) || titulos[titulos.length - 1];
    s += ejeX(sx, { y: yEje, y0: Y0 - 2, ticks, fmt: (v) => fmtNum(v), titulo: tituloEje });

    s += texto(xIdx, yCab, hIdx, { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 });
    s += texto(xPla, yCab, hPla, { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 });
    // Las flechas, pegadas al nombre de la línea y cada una de SU lado («◀ paga menos ·
    // Los demás = 100 · paga más ▶»): se leen como una sola frase. Van si entran enteras.
    const hMenos = '◀ paga menos', hMas = 'paga más ▶';
    const wMenos = anchoTexto(hMenos, 10.5) * 1.12, wMas = anchoTexto(hMas, 10.5) * 1.12;
    if (refIzq - 10 - wMenos >= 4) s += texto(refIzq - 10, yCab, hMenos, { tam: 10.5, color: COLOR.tinta2, ancla: 'end' });
    if (refIzq + wRef + 10 + wMas <= topeDer) s += texto(refIzq + wRef + 10, yCab, hMas, { tam: 10.5, color: COLOR.tinta2 });

    // Las filas.
    const nTot = d.medidos.length;
    filas.forEach((f, i) => {
      const yT = Y0 + i * altoFila, yM = yT + altoFila / 2, yTx = yM + tam * 0.36;
      const tip = tipDelCliente(f, F, nTot, d);
      // La fila entera responde al mouse y al clic (el nombre y los números también), no
      // sólo la barra: una barra de un índice cerca de 100 mide dos píxeles.
      s += '<g class="cpr-m" data-tip="' + escTip(tip) + '" data-clave="' + esc(f.clave) + '">'
        + '<rect x="0" y="' + yT.toFixed(1) + '" width="' + W + '" height="' + altoFila + '" fill="transparent" class="cpr-hit"/>'
        + texto(anchoNombre, yTx, nombreQueEntra(f), { tam, color: COLOR.tinta, ancla: 'end', peso: f.seguido ? 700 : 400 })
        + texto(xIdx, yTx, tIdx[i], { tam: tam + 0.5, color: COLOR.tinta, ancla: 'end', peso: 600 })
        + texto(xPla, yTx, tPla[i], { tam, color: COLOR.tinta2, ancla: 'end' })
        + '</g>';
      const v = Math.max(lo, Math.min(hi, f.indice));
      const color = f.indice >= 100 ? COLOR.mas : COLOR.menos;
      const xv = sx(v);
      if (Math.abs(xv - x100) < 1.5) {
        // Paga casi exacto como los demás: la barra no se vería; una marquita en el 100.
        s += '<rect x="' + (x100 - 1).toFixed(1) + '" y="' + (yM - altoBarra / 2).toFixed(1) + '" width="2" height="' + altoBarra
          + '" fill="' + COLOR.tinta2 + '" pointer-events="none"/>';
      }
      s += barraH(x100, xv, yM - altoBarra / 2, altoBarra, { color, tip, clave: f.clave, hueco: !f.solido });
      if (f.indice > hi) s += '<g pointer-events="none">' + texto(X1 + 3, yM + 3, '▶', { tam: 8, color: COLOR.tinta2 }) + '</g>';
      if (f.indice < lo) s += '<g pointer-events="none">' + texto(X0 - 3, yM + 3, '◀', { tam: 8, color: COLOR.tinta2, ancla: 'end' }) + '</g>';
      if (conMargen && f.ic) {
        const xa = sx(Math.max(lo, f.ic.lo)), xb = sx(Math.min(hi, f.ic.hi));
        s += '<g class="cpr-ic" pointer-events="none" stroke="' + COLOR.tinta + '" stroke-width="1.5" stroke-linecap="round" stroke-opacity=".75">'
          + '<line x1="' + xa.toFixed(1) + '" y1="' + yM.toFixed(1) + '" x2="' + xb.toFixed(1) + '" y2="' + yM.toFixed(1) + '"/>'
          + (f.ic.lo >= lo ? '<line x1="' + xa.toFixed(1) + '" y1="' + (yM - 4).toFixed(1) + '" x2="' + xa.toFixed(1) + '" y2="' + (yM + 4).toFixed(1) + '"/>' : '')
          + (f.ic.hi <= hi ? '<line x1="' + xb.toFixed(1) + '" y1="' + (yM - 4).toFixed(1) + '" x2="' + xb.toFixed(1) + '" y2="' + (yM + 4).toFixed(1) + '"/>' : '')
          + '</g>';
      }
    });
    // La línea del 100, encima de las barras, con su nombre y su número (el nombre se pone
    // aparte para poder correrlo sin despegarlo de la línea).
    s += '<g pointer-events="none">' + lineaRef(x100, Y0 - 4, x100, Y1 + 2, '')
      + texto(refIzq + wRef / 2, yCab, lRef, { tam: 11, color: COLOR.tinta2, peso: 600, halo: true, ancla: 'middle' }) + '</g>';

    // Lo que no entró en el gráfico se dice en el gráfico.
    const pie = [];
    if (d.ocultos > 0) {
      pie.push('y ' + uN(d, d.ocultos) + ' más en la tabla (' + (d.orden === 'volumen' ? 'los de menos volumen' : 'los de menos plata en juego') + ')');
    }
    if (d.afuera.length) pie.push(uN(d, d.afuera.length) + ' que' + noSePuede(d.afuera.length) + ', también en la tabla');
    // El título del eje cae en yEje + 34; el pie va un renglón entero más abajo.
    let H = yEje + 44;
    if (pie.length) {
      const txt = pie.join(' · ');
      const ls = renglones(txt.charAt(0).toUpperCase() + txt.slice(1) + '.', W - 8, 11);
      ls.forEach((l, i) => { s += texto(4, yEje + 58 + i * 15, l, { tam: 11, color: COLOR.tinta2, clase: 'cpr-pie' }); });
      H = yEje + 58 + (ls.length - 1) * 15 + 10;
    }

    const svg = svgDoc({ ancho: W, alto: H,
      titulo: 'Ranking de precio comparable de ' + uN(d, n) + ' (' + F.t + ')',
      desc: 'Cada barra es un ' + uTxt(d, 1) + ': sale de 100, lo que pagan los demás por lo mismo; hacia la derecha paga más, hacia la izquierda paga menos.',
      cuerpo: s });

    // ── Las fichas de arriba ──
    const kpis = [];
    const detMed = [n < d.medidos.length ? fmtNum(n) + ' en el gráfico y ' + fmtNum(d.ocultos) + ' más en la tabla' : 'todos en el gráfico'];
    if (d.afuera.length) detMed.push(fmtNum(d.afuera.length) + noSePuede(d.afuera.length));
    if (d.noElegidos) detMed.push(fmtNum(d.noElegidos) + (d.noElegidos === 1 ? ' no elegido' : ' no elegidos') + ', sin medir');
    kpis.push(kpi(d.unidad === 'clusters' ? 'Clusters medidos' : 'Clientes medidos', fmtNum(d.medidos.length), detMed.join(' · ')));
    const kEst = est ? 'estimada con «' + F.t + '»: ' : '';
    kpis.push(kpi('Plata de más', fmtPlataCorta(d.mas),
      d.nMas ? kEst + uN(d, d.nMas) + (d.nMas === 1 ? ' pagó' : ' pagaron') + ' más que los demás por lo mismo' + (d.masFirme > 0 ? ' (firme: ' + pesosCortos(d.masFirme) + ')' : '') : 'nadie pagó más que los demás', 'mas'));
    kpis.push(kpi('Plata de menos', fmtPlataCorta(d.menos),
      d.nMenos ? kEst + 'si los que pagan menos pagaran como los demás: ' + pesos(d.menos) + ' más; '
        + (d.menosFirme > 0 ? 'firme: ' + pesos(d.menosFirme) : 'ninguna diferencia firme todavía') : 'nadie pagó menos que los demás', 'menos'));
    kpis.push(d.dispersion
      ? kpi('Dispersión', fmtPct((d.dispersion.razon - 1) * 100),
        'el que paga caro contra el que paga barato por lo mismo, sin el ' + fmtPct(PUNTA * 100) + ' de cada punta (' + fmtNum(d.dispersion.razon, 2) + ' veces, entre '
        + uN(d, d.dispersion.n) + (d.dispersion.soloConBase ? ' con base' : '') + ')')
      : kpi('Dispersión', '—', 'hacen falta ' + MIN_DISPERSION + ' ' + uTxt(d, 2) + ' medidos o más'));

    // ── Lo que dice ──
    const notas = [];
    const uno = (m) => m.nombre + ' (' + pegado(plataSigno(m.brecha)) + ', índice ' + fmtIndice(m.indice)
      + (m.pocaBase ? ', poca base' : m.provisorio ? ', provisorio' : !m.firme ? ', puede ser casualidad' : '') + ')';
    const deMenos = d.medidos.filter((m) => m.brecha < 0).sort((a, b) => (a.brecha - b.brecha) || desempate(a, b)).slice(0, 3);
    const deMas = d.medidos.filter((m) => m.brecha > 0).sort((a, b) => (b.brecha - a.brecha) || desempate(a, b)).slice(0, 3);
    if (deMenos.length) notas.push('**Los que más pagan de menos:** ' + deMenos.map(uno).join('; ') + '.');
    if (deMas.length) notas.push('**Los que más pagan de más:** ' + deMas.map(uno).join('; ') + '.');
    if (d.menos > 0) {
      notas.push('**La fuga:** si los que pagan menos hubieran pagado como los demás, habrían entrado ' + pesos(d.menos) + ' más' + conEst + '. '
        + (d.menosFirme > 0 ? 'De eso, ' + pesos(d.menosFirme) + ' son diferencias firmes; el resto todavía puede ser casualidad.'
          : 'Ninguna de esas diferencias es firme todavía: pueden ser casualidad.'));
    }
    if (d.canasta.length) {
      const c = d.canasta[0];
      notas.push('**Depende de qué compra:** en ' + uN(d, d.canasta.length) + ', valuar lo que compró él y valuar lo que compraron los demás se separan '
        + DIF_CANASTA + ' puntos o más (el que más, ' + c.nombre + ': ' + fmtIndice(c.P) + ' con lo suyo y ' + fmtIndice(c.L)
        + ' con lo de otros). Pagan distinto según el producto: conviene abrir su ficha antes de decidir con un solo número.');
    } else {
      notas.push('**Con lo suyo o con lo de otros da parecido** para todos (menos de ' + DIF_CANASTA + ' puntos): el orden no depende de qué compra cada uno.');
    }
    notas.push('**Base:** se compararon ' + bultosTxt(d.qComp) + ', el ' + fmtPct(d.cobertura * 100) + ' de los que tienen precio.'
      + (d.qSinTot > 1 ? ' Los ' + fmtNum(d.qSinTot) + ' bultos sin precio todavía cuentan en el volumen y no en el precio.'
        : d.qSinTot > 0 ? ' El bulto sin precio todavía cuenta en el volumen y no en el precio.' : ''));
    if (d.provisorios) {
      notas.push('**Provisorios:** ' + uN(d, d.provisorios) + (d.provisorios === 1 ? ' tiene' : ' tienen')
        + ' más de la mitad de lo suyo todavía sin precio: su número puede cambiar cuando se liquide (van huecos).');
    }
    if (d.baseRestringida) {
      const quien = d.unidad === 'clusters' ? '**Sólo los clusters elegidos:** se comparan entre ellos, cada uno contra los clientes de los otros clusters elegidos'
        : d.baseCluster ? '**Adentro del cluster «' + d.baseCluster + '»:** sus clientes se comparan entre ellos'
          : '**Sólo los elegidos:** se comparan entre ellos';
      // «Comparar: Adentro de un cluster» (V1167) no tiene «Contra»: a los de afuera se los mide con clientes.
      const para = d.baseCluster && d.unidad !== 'clusters' ? 'poné «Comparar: Clientes»' : 'elegí «Contra: todos los demás clientes»';
      notas.push(quien + (!d.noElegidos ? ''
        : d.noElegidos === 1 ? '; el otro ' + uTxt(d, 1) + ' no entra en la cuenta (para medirlo, ' + para + ')'
          : '; los otros ' + uN(d, d.noElegidos) + ' no entran en la cuenta (para medirlos, ' + para + ')') + '.');
    }
    if (d.unidad === 'clusters') {
      // Con «Contra: sólo los clusters elegidos», los de afuera que cuentan son sólo los de los otros
      // elegidos (lo mismo que dicen la nota de arriba y el aviso de la base): «los de afuera de él»
      // incluiría a los clientes de los clusters sacados, que no entran en la comparación.
      notas.push('**Clusters:** cada barra es un cluster, contra ' + (d.baseRestringida ? 'los clientes de los otros clusters elegidos' : 'los clientes de afuera de él')
        + '. «Todos juntos» se arma con los clientes, y el de cada cluster sale de sus clientes juntos.');
    }

    const leyenda = [
      { color: COLOR.mas, t: 'Paga más que los demás por lo mismo' },
      { color: COLOR.menos, t: 'Paga menos' },
      { color: COLOR.tinta2, hueco: true, t: 'Hueco: no decidir con él todavía' },
    ];
    if (conMargen) leyenda.push({ color: COLOR.tinta, linea: true, t: 'Margen de error (' + fmtPct(NIVEL_MARGEN * 100) + ')' });
    return resultado({ svg, alto: H, kpis, tabla, notas, avisos, leyenda });
  },
};

// ── El globito de cada barra: el de todas las herramientas, más las cuatro fórmulas ─────
function tipDelCliente(f, F, nTot, d) {
  const extra = ['Fórmula: ' + F.t + ' (' + F.canasta + ')',
    FORMULAS.map((x) => x.col + ' ' + fmtIndice(f[LETRA[x.v]])).join(' · ')];
  if (f.canasta) extra.push('Entre lo suyo y lo de otros hay ' + fmtNum(Math.abs(f.P - f.L), 1) + ' puntos: paga distinto según el producto');
  if (d.orden === 'volumen') extra.push('Volumen valorizado: ' + fmtPlata(f.vv));
  extra.push('Puesto ' + f.puesto + ' de ' + nTot + (d.orden === 'plata' ? ' por plata' : d.orden === 'volumen' ? ' por volumen' : ' por índice'));
  return tipCliente({ nombre: f.nombre, nClientes: f.nClientes, q: f.q, qP: f.qP, indice: f.indice, ic: f.ic, brecha: f.brecha,
    brechaEstimada: d.formula !== 'paasche', qComp: f.qComp, celdas: f.celdas, momento: d.momento, cobertura: f.cobertura,
    pocaBase: f.pocaBase, provisorio: f.provisorio, cobPrecio: f.cobPrecio, firme: f.firme }, extra);
}

// ── Los avisos: lo que hay que saber antes de decidir con este gráfico ────────────────
// (El de comparar por mes o por período lo agrega el catálogo, con el mismo texto en todas.)
function avisosDe(d) {
  const av = [];
  if (d.medidos.length) {
    // «Las barras» son las que se ven: los que quedaron en la tabla tienen su confianza al lado.
    const dudosos = d.mostrados.filter((m) => !m.solido).length;
    if (dudosos > d.mostrados.length / 2) av.push('Más de la mitad de las barras son **huecas** (poca base, mucho sin precio todavía, o una diferencia que puede ser casualidad). Con más fechas, o con «el mismo mes», la comparación se afirma.');
    if (d.cobertura < 0.5) av.push('Sólo el **' + fmtPct(d.cobertura * 100) + ' de los bultos con precio** encontró con quién compararse en el mismo producto y el mismo momento: el resto no entra en ningún índice.');
  }
  if (d.formula === 'cpd' && d.cpd.grupos > 1) {
    av.push('«Todos juntos» encontró **' + d.cpd.grupos + ' grupos de clientes que nunca coinciden**, ni siquiera a través de otros: cada cliente se mide contra los demás de su grupo, y los números de grupos distintos no se pueden poner uno al lado del otro.');
  }
  if (d.formula === 'cpd' && !d.cpd.convergio) {
    av.push('La cuenta de «Todos juntos» no terminó de cerrar en ' + CPD_VUELTAS + ' vueltas (los clientes están muy poco conectados entre sí): tomar sus números con pinzas y mirar «Punto medio de las dos».');
  }
  if (d.orden === 'volumen' && d.qSinValor > 0) {
    av.push('**' + bultosTxt(d.qSinValor) + '**' + (d.qSinValor === 1 ? ' no se pudo' : ' no se pudieron') + ' valorizar (de ese producto no hay ningún precio en lo que se está mirando): '
      + (d.qSinValor === 1 ? 'no cuenta en el volumen.' : 'no cuentan en el volumen.'));
  }
  const elegidosAfuera = d.afuera.filter((a) => a.seguido);
  if (elegidosAfuera.length) {
    // Con «Sólo los del cluster X», los «elegidos» son los clientes del cluster: se dice así.
    const eleg = d.baseCluster ? [' del cluster', ' del cluster'] : [' elegido', ' elegidos'];
    av.push((elegidosAfuera.length === 1 ? 'No se puede ubicar un ' + uTxt(d, 1) + eleg[0] : 'No se pueden ubicar ' + elegidosAfuera.length + ' ' + uTxt(d, 2) + eleg[1]) + ': '
      + elegidosAfuera.map((a) => a.nombre + ' (' + a.motivo + ')').join('; ') + (elegidosAfuera.length === 1 ? '. Está en la tabla.' : '. Están en la tabla.'));
  }
  if (d.unidad === 'clusters' && d.compartidos > 0) {
    av.push((d.compartidos === 1 ? '**1 cliente está** en más de un cluster: su plata cuenta' : '**' + fmtNum(d.compartidos) + ' clientes están** en más de un cluster: la plata de cada uno cuenta')
      + ' en todos sus clusters, así que la plata de más y de menos de los clusters no se puede sumar como si fueran clientes distintos. En el precio, cada cluster se compara sólo contra los clientes de afuera de él.');
  }
  return av;
}

// ── Con clusters, por qué no hay ninguna barra ────────────────────────────────────────
// Desde la V1168 entran sólo los clusters elegidos arriba, así que «un solo cluster con remitos» ya
// no quiere decir que haya uno solo armado: puede ser que se sacaron los otros. Entonces la salida
// no es armar otro. Con «Contra: sólo los clusters elegidos» cada uno se compara sólo con los otros
// elegidos: hay que elegir más arriba, o compararlo contra todos. Con «Contra: todos» un cluster solo
// se compara contra los clientes de afuera de él (también los de los clusters sacados): si no se
// pudo, es por su motivo, y se dice ése. «Armá otro cluster» queda para cuando no se sacó ninguno.
function vacioDeClusters(d) {
  const titulo = 'No hay clusters para ordenar';
  if (!d.nUnidades) {
    // Ningún elegido tiene remitos: o no hay ninguno en lo que se mira, o están en otros clusters.
    if (!d.hayRemitos) return { titulo, texto: 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.' };
    const nom = d.nombresElegidos || [];
    return { titulo, texto: (nom.length === 1 ? '«' + nom[0] + '» no tiene' : 'Ninguno de los clusters elegidos tiene')
      + ' remitos en lo que se está mirando. Elegí otros clusters arriba, o probá con otras fechas.' };
  }
  if (d.nUnidades < 2 && !d.nSacados) {
    return { titulo, texto: 'Para comparar clusters hacen falta al menos dos clusters con remitos (los clientes que no están en ningún cluster cuentan como «Sin cluster»). Armá otro cluster, o probá con otras fechas.' };
  }
  if (d.nUnidades < 2 && d.baseRestringida) {
    return { titulo, texto: 'Con «Contra: sólo los clusters elegidos» hacen falta al menos dos clusters elegidos con remitos en lo que se está mirando. '
      + (d.nElegidos < 2 ? 'Elegí arriba al menos dos clusters' : 'Elegí más clusters arriba') + ', o compará contra todos los demás clientes.' };
  }
  if (d.nUnidades < 2 && d.afuera.length === 1) {
    const a = d.afuera[0];
    return { titulo, texto: '«' + a.nombre + '» tiene remitos, pero no se puede comparar: ' + a.motivo + '. Está en la tabla. Probá con «el mismo mes» o con más fechas.' };
  }
  return { titulo, texto: 'Hay ' + uN(d, d.afuera.length) + ' con remitos, pero'
    + (d.afuera.length === 1 ? ' no se puede comparar: en la tabla está con su motivo.' : ' ninguno se puede comparar: en la tabla está cada uno con su motivo.')
    + ' Probá con «el mismo mes» o con más fechas.' };
}

// ── La tabla gemela: TODOS los medidos (no sólo los del gráfico) y los de afuera ─────
// Las columnas se ajustan al ancho, y lo que no entra viaja en el globito de la celda del
// índice (nada se pierde). La base sólo sabe sacar columnas de apoyo por debajo de
// TABLA_ANGOSTA; acá hacen falta TRES tamaños, cada uno con sus anchos que suman 100%:
//   · ancha (1000 px o más): las once columnas;
//   · media (600 a 999): las cuatro fórmulas, la plata y la confianza; el margen y la base,
//     en el globito;
//   · angosta (menos de 600): índice, plata y confianza; las fórmulas, el margen y la base,
//     en el globito.
// Los textos largos (la confianza, el motivo de los de afuera) parten renglón con `partir` de
// la base. «Confianza» lleva guiones invisibles en el ENCABEZADO (la base no parte los
// encabezados, y el panel los pone en mayúscula y espaciados): se corta sólo si no entra.
const GUION = String.fromCharCode(173);
const PARTIBLE = { Confianza: ['Con', 'fian', 'za'].join(GUION) };
function tablaDelRanking(d, W) {
  const F = FORMULA[d.formula] || FORMULA.paasche;
  const est = d.formula !== 'paasche';
  const modo = W >= 1000 ? 'ancha' : W >= 600 ? 'media' : 'angosta';
  const nivel = fmtPct(NIVEL_MARGEN * 100);
  const nombre = (x) => ({ h: '<a class="cpr-at-cli" data-clave="' + esc(x.clave) + '" title="' + esc(x.nombre) + '">' + esc(x.nombre) + '</a>' });
  const margen = (ic) => (ic ? fmtIndice(ic.lo) + ' a ' + fmtIndice(ic.hi) : '—');
  const base = (m) => fmtNum(m.qComp) + ' b. (' + fmtPct(m.cobertura * 100) + ')';
  const tipIdx = (m) => F.t + '. ' + FORMULAS.map((x) => x.col + ' ' + fmtIndice(m[LETRA[x.v]])).join(' · ')
    + ' · Margen de error (' + nivel + '): ' + margen(m.ic) + ' · Base: ' + bultosTxt(m.qComp);
  const filas = [];
  for (const m of d.medidos) {
    const clase = m.solido ? '' : 'cpr-at-dudoso';
    const idx = { h: '<b>' + fmtIndice(m.indice) + '</b>', tip: tipIdx(m) };
    const conf = confianzaTxt(m) + (m.canasta ? ' · depende de qué compra' : '');
    const formulas = FORMULAS.map((x) => fmtIndice(m[LETRA[x.v]]));
    const celdas = modo === 'angosta' ? [String(m.puesto), nombre(m), idx, plataSigno(m.brecha), conf]
      : modo === 'media' ? [String(m.puesto), nombre(m), idx, ...formulas, plataSigno(m.brecha), conf]
        : [String(m.puesto), nombre(m), idx, ...formulas, margen(m.ic), plataSigno(m.brecha, false), base(m), conf];
    filas.push({ clave: m.clave, clase, celdas });
  }
  for (const a of d.afuera) {
    const remitidos = fmtNum(a.q) + ' b. remitidos';
    const celdas = modo === 'ancha'
      ? ['—', nombre(a), '—', '—', '—', '—', '—', '—', '—', remitidos, 'Fuera del ranking: ' + a.motivo]
      : ['—', nombre(a), ...Array(modo === 'media' ? 6 : 2).fill('—'), 'Fuera del ranking: ' + a.motivo + ' (' + remitidos + ')'];
    filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas });
  }
  const cTip = '100 = lo que pagan los demás por lo mismo, en el mismo momento';
  const col = (t, a, w, tip, extra = {}) => ({ t: PARTIBLE[t] || t, a, w, tip, ...extra });
  const cPuesto = (w) => col('#', 'r', w, 'Puesto en el orden elegido');
  const cIndice = (w) => col('Índice', 'r', w, 'Con la fórmula elegida (' + F.t + ') · ' + cTip
    + (modo === 'ancha' ? '' : '. En el globito de cada uno: las cuatro fórmulas, el margen y la base'));
  const cFormulas = (ws) => FORMULAS.map((x, i) => col(x.col, 'r', ws[i], x.t + ': ' + x.canasta));
  const tPlata = 'De más (+) o de menos (−): la diferencia del índice aplicada a lo que compró, al precio de los demás. '
    + (est ? 'Con «' + F.t + '» es una estimación; con «' + FORMULA.paasche.t + '», lo que pagó de verdad.' : 'Es lo que pagó de verdad contra lo que habrían pagado los demás.');
  const cConf = (w) => col('Confianza', 'l', w, '', { partir: true });
  const cliT = d.unidad === 'clusters' ? 'Cluster' : 'Cliente';
  const columnas = modo === 'angosta'
    ? [cPuesto('10%'), col(cliT, 'l', '28%'), cIndice('17%'), col('Plata', 'r', '25%', tPlata), cConf('20%')]
    : modo === 'media'
      ? [cPuesto('5%'), col(cliT, 'l', '20%'), cIndice('10%'), ...cFormulas(['9%', '10%', '8%', '10%']),
        col('Plata', 'r', '14%', tPlata), cConf('14%')]
      : [cPuesto('3%'), col(cliT, 'l', '19%'), cIndice('7%'), ...cFormulas(['7%', '7.5%', '6.5%', '7.5%']),
        col('Margen ' + nivel, 'r', '9%', 'Dónde puede estar de verdad el índice elegido (acierta ' + nivelTxt() + '): si cruza el 100, puede ser casualidad'),
        col('De más / de menos', 'r', '11%', tPlata),
        col('Base comparable', 'r', '11.5%', 'Bultos con precio que encontraron con quién compararse (y qué parte de los suyos con precio son)'),
        cConf('11%')];
  return tablaHtml({ columnas, filas, ancho: W, vacio: 'No hay ' + uTxt(d, 2) + ' en lo que se está mirando' });
}

export default indice;
