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
// LAS CUATRO FÓRMULAS. Todas sobre LAS MISMAS CELDAS (producto × momento) que la base: las
// que comparables() encontró con quién comparar. Ninguna mira otra cosa; cambian sólo en
// cómo se suman las celdas de un cliente.
//   · PAASCHE (la de la base, la de todas las herramientas): LA CANASTA DEL CLIENTE —sus
//     productos, sus semanas, sus bultos— valuada a su precio y al de los demás:
//       Σ p_cliente·q_cliente / Σ p_demás·q_cliente.
//     Contesta «¿cuánto más o menos pagó por lo que compró?». Su plata es plata de verdad.
//   · LASPEYRES: LA CANASTA DE LOS DEMÁS en esas mismas celdas (q_otros = los bultos con
//     precio de los demás en la celda), valuada a los dos precios:
//       Σ p_cliente·q_otros / Σ p_demás·q_otros.
//   · FISHER: √(Paasche × Laspeyres). El que recomienda el Manual del IPC (OIT/FMI 2004):
//     no le da la razón a ninguna de las dos canastas.
//   · REGRESIÓN CON EFECTOS FIJOS («CPD», Summers 1973; la usa el Banco Mundial para comparar
//     precios entre países): log p(cliente, celda) = a_cliente + b_celda, todos a la vez,
//     ponderada por bultos. b_celda absorbe lo que vale ese producto esa semana, y a_cliente
//     queda como el nivel de precio del cliente. Sirve cuando dos clientes nunca coinciden
//     en un producto y una semana: los conecta a través de los que coincidieron con los dos.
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
// EL MARGEN (90%). Las cuatro fórmulas sortean LAS MISMAS celdas (la misma semilla por
// cliente que la base, el mismo orden de sorteo): el margen de Paasche sale idéntico al de la
// matriz, y los otros tres se arman con los mismos remuestreos. Para la regresión se deja
// fijo lo de los demás (los b y los a de los otros) y se sortean las celdas del cliente: es
// lo mismo que hace la base con Paasche, que deja fijo el precio de los demás.
// Una barra HUECA tiene poca base o un margen que cruza el 100: puede ser casualidad.
//
// LA PLATA. Para cada fórmula, «de más / de menos» es la diferencia del índice aplicada a lo
// que el cliente compró, valuado al precio de los demás: (índice/100 − 1) × Σ p_demás·q_cliente.
// Con Paasche es exactamente lo que pagó menos lo que habría pagado a precio de los demás.
//
// LA FUGA (plata de menos) es lo que entraría si los que pagan menos pagaran como los demás.
// Contra un promedio SIEMPRE hay alguien abajo, aunque todo fuera casualidad: por eso se dice
// también cuánto de esa plata es de diferencias FIRMES (margen entero abajo de 100 y base).
//
// QUIÉNES ENTRAN EN EL GRÁFICO. Con 50 clientes no se lee ninguno: entran los de más plata en
// juego (o más volumen, si se ordena por volumen) hasta «cuántos», y LOS ELEGIDOS SIEMPRE.
// Los demás están en la tabla y el gráfico lo dice («y N más en la tabla»). Los que no se
// pueden comparar (todo sin precio, nadie más llevó lo mismo) van a la tabla con su motivo.
//
// UN BULTO EN $0 ES MERCADERÍA SIN PRECIO TODAVÍA: cuenta en el volumen (el orden por volumen
// usa todo lo remitido) y nunca en un precio (la base ya no lo pone en ninguna celda).

import {
  comparables, celdas, porCliente, referenciaEnCelda, sorteador, hashTexto, percentil, sumar,
  REMUESTREOS, NIVEL_MARGEN, MIN_CELDAS,
  fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice,
  escalaLineal, ticksLindos, ejeX, lineaRef, barraH, texto, anchoTexto, svgDoc, tablaHtml,
  kpi, resultado, tipCliente, COLOR, corto, esc, escTip,
} from './sg_precios_analisis.js';

export const FORMULAS = [
  { v: 'paasche', t: 'Paasche: lo que compró él', nombre: 'Paasche', canasta: 'valuando lo que compró él' },
  { v: 'laspeyres', t: 'Laspeyres: lo que compraron los demás', nombre: 'Laspeyres', canasta: 'valuando lo que compraron los demás' },
  { v: 'fisher', t: 'Fisher: las dos canastas', nombre: 'Fisher', canasta: 'el punto medio de las dos canastas' },
  { v: 'cpd', t: 'Regresión: todos juntos', nombre: 'Regresión', canasta: 'todos los clientes juntos, conectados entre sí' },
];
const FORMULA = Object.fromEntries(FORMULAS.map((f) => [f.v, f]));
// La letra de cada fórmula adentro de un cliente (P, L, F y R de regresión).
const LETRA = { paasche: 'P', laspeyres: 'L', fisher: 'F', cpd: 'R' };
const ORDENES = ['indice', 'plata', 'volumen'];

export const DIF_CANASTA = 5;        // puntos entre Paasche y Laspeyres para decir «depende de qué compra»
export const CPD_TOL = 1e-9;         // cuánto puede moverse un a entre dos vueltas para darla por cerrada
export const CPD_VUELTAS = 500;      // tope de vueltas de las medias alternadas
export const MIN_DISPERSION = 5;     // con menos clientes, un «percentil 90 contra 10» no dice nada

const desempate = (a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
const ORDENAR = {
  indice: (a, b) => (b.indice - a.indice) || desempate(a, b),
  plata: (a, b) => (b.brecha - a.brecha) || desempate(a, b),
  volumen: (a, b) => (b.q - a.q) || desempate(a, b),
};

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

// ══ EL MARGEN DE LAS CUATRO FÓRMULAS, CON LOS MISMOS SORTEOS ═══════════════════════
// cs: las celdas del cliente [{ imp, aRef, precio, ref, qOtros, qP, d }] en el orden de la
// base. Se sortean celdas enteras, como margenIndice() de la base y con su misma semilla:
// por eso el margen de Paasche que sale de acá es idéntico al de la base.
export function margenesJuntos(cs, semilla, refR) {
  const n = (cs || []).length;
  if (n < MIN_CELDAS) return null;
  const rnd = sorteador(semilla);
  const vP = [], vL = [], vF = [], vR = [];
  for (let k = 0; k < REMUESTREOS; k++) {
    let p1 = 0, p2 = 0, l1 = 0, l2 = 0, w = 0, wd = 0;
    for (let i = 0; i < n; i++) {
      const c = cs[(rnd() * n) | 0];
      p1 += c.imp; p2 += c.aRef;
      l1 += c.precio * c.qOtros; l2 += c.ref * c.qOtros;
      w += c.qP; wd += c.qP * c.d;
    }
    if (p2 > 0) vP.push(p1 / p2 * 100);
    if (p2 > 0 && l2 > 0) {
      const L = l1 / l2 * 100;
      vL.push(L);
      vF.push(Math.sqrt(p1 / p2 * 100 * L));
    }
    if (w > 0 && refR != null) vR.push(100 * Math.exp(wd / w - refR));
  }
  const corte = (vals) => {
    if (vals.length < REMUESTREOS / 2) return null;
    vals.sort((x, y) => x - y);
    const a = (1 - NIVEL_MARGEN) / 2;
    return { lo: percentil(vals, a), hi: percentil(vals, 1 - a), nivel: NIVEL_MARGEN };
  };
  return { P: corte(vP), L: corte(vL), F: corte(vF), R: corte(vR) };
}

const firmeDe = (ic) => !!(ic && (ic.lo > 100 || ic.hi < 100));

// ── Textos chicos que se repiten ─────────────────────────────────────────────────
// En los textos que el panel parte en renglones (fichas y notas), la plata va con espacios
// que no se cortan: «$» en un renglón y el número en el otro no se lee.
const pegado = (s) => String(s).replace(/ /g, '\u00a0');
const pesos = (v) => pegado(fmtPlata(v));
const pesosCortos = (v) => pegado(fmtPlataCorta(v));
const plataSigno = (b, corta = true) => (b >= 0 ? '+' : '−') + (corta ? fmtPlataCorta(Math.abs(b)) : fmtPlata(Math.abs(b)));
const confianzaTxt = (f) => (f.pocaBase ? 'Poca base' : f.firme ? 'Firme' : 'Puede ser casualidad');
const clientesTxt = (n) => fmtNum(n) + (n === 1 ? ' cliente' : ' clientes');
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

const indice = {
  id: 'indice',
  titulo: 'Ranking de precio comparable',
  corto: 'Ranking de precio',
  grupo: 'precio',
  orden: 4,
  origen: 'Índice de precio «igual con igual» (Farris y otros, «Marketing Metrics») y realización de precio y fuga de las auditorías de pricing (Bain con PricefxPlasma, Vendavo, PROS, Umbrex). Las fórmulas Paasche, Laspeyres y Fisher son las del Manual del IPC (OIT/FMI, 2004); la regresión con efectos fijos (CPD) es la que usa el Banco Mundial para comparar precios entre países (Summers, 1973; Diewert, 2025).',
  pregunta: '¿Quién paga más y quién menos por lo mismo, y cuánta plata es eso?',
  comoSeLee: [
    'Cada barra es un cliente y sale de **100 = lo que pagaron los demás** por el mismo producto en el mismo momento, sin contarlo a él. **Hacia la derecha** (verde azulado) paga más; **hacia la izquierda** (rojo), paga menos. 97 quiere decir que se le cobra el 97% de lo que pagan los demás: los consultores lo llaman **realización de precio**.',
    'A la derecha de cada barra, el índice y la **plata de más o de menos**: la diferencia del índice aplicada a lo que el cliente compró, al precio de los demás. Con Paasche es exactamente lo que pagó contra lo que habrían pagado los demás por lo mismo.',
    'La rayita fina con topes es el **margen del 90%**. Una barra **hueca** tiene poca base o un margen que cruza el 100: esa diferencia todavía puede ser casualidad.',
    '**Paasche** valúa lo que compró él; **Laspeyres**, lo que compraron los demás en esos mismos productos y semanas; **Fisher** es el punto medio de las dos. Si Paasche y Laspeyres se separan ' + DIF_CANASTA + ' puntos o más, el resultado **depende de qué compra**: paga distinto según el producto, y conviene abrir su ficha.',
    'La **regresión** pone a todos juntos en una misma escala: sirve cuando dos clientes nunca compraron lo mismo en la misma semana, porque los conecta a través de los que coincidieron con los dos.',
    'La **plata de menos** es lo que entraría si los que pagan menos pagaran como los demás. Contra un promedio siempre hay alguien abajo: no es plata perdida, es hasta dónde se puede negociar; lo **firme** es la parte que se puede reclamar con datos.',
    'Entran en el gráfico los de **más plata en juego** (o más volumen, si se ordena por volumen) y los **elegidos siempre**, con el nombre en negrita. El resto está en la tabla, y el gráfico dice cuántos quedaron afuera.',
    'Lo que está **sin precio todavía** cuenta en el volumen y nunca en el precio. Un clic en una barra abre la ficha del cliente, producto por producto.',
  ],
  usa: ['momento', 'base'],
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
    const opRef = { base: ctx.base, esSeguido: ctx.esSeguido, minOtros: ctx.minOtros };

    // 1. Las celdas de cada cliente: las MISMAS que encontró la base (mismo producto, mismo
    //    momento, con los demás sin él), más los bultos de los demás en cada una (para
    //    Laspeyres). Se copian: los objetos de la base no se tocan.
    const celdasDe = new Map();
    for (const o of comp.values()) {
      if (o.indice == null || !o.celdas.length) continue;
      celdasDe.set(o.clave, o.celdas.map((c) => {
        const ref = referenciaEnCelda(C.get(c.key), o.clave, opRef);
        return { key: c.key, item: c.item, ventana: c.ventana, qP: c.qP, imp: c.imp, precio: c.precio,
          ref: c.ref, aRef: c.aRef, nOtros: c.nOtros, qOtros: ref ? ref.qOtros : 0 };
      }));
    }

    // 2. La regresión, con todas esas celdas a la vez.
    const obs = [];
    for (const [k, cs] of celdasDe) for (const c of cs) obs.push({ c: k, g: c.key, y: Math.log(c.precio), w: c.qP });
    const reg = regresionCPD(obs);

    // 3. Cada cliente: los cuatro índices, sus márgenes y su plata.
    const medidos = [];
    for (const [k, cs0] of celdasDe) {
      const o = comp.get(k), s = pc.get(k) || {};
      let l1 = 0, l2 = 0;
      for (const c of cs0) { l1 += c.precio * c.qOtros; l2 += c.ref * c.qOtros; }
      const refR = reg.refDe(k);
      const cs = cs0.map((c) => ({ ...c, d: Math.log(c.precio) - reg.b.get(c.key) }));
      const P = o.indice;
      const L = l2 > 0 ? l1 / l2 * 100 : null;
      const F = L != null ? Math.sqrt(P * L) : null;
      const R = refR != null ? 100 * Math.exp(reg.a.get(k) - refR) : null;
      const m = margenesJuntos(cs, hashTexto(k), refR);
      // El margen de Paasche es el de la base (el mismo de la matriz); los otros, de los
      // mismos sorteos.
      const margenes = { P: o.ic, L: m && m.L, F: m && m.F, R: m && m.R };
      const valores = { P, L, F, R };
      const plata = {};
      for (const x of ['P', 'L', 'F', 'R']) plata[x] = valores[x] == null ? null : x === 'P' ? o.brecha : o.aRef * (valores[x] / 100 - 1);
      const x = LETRA[formula];
      const firme = firmeDe(margenes[x]);
      medidos.push({
        clave: k, nombre: o.nombre, seguido: ctx.esSeguido(k),
        q: s.q || 0, qP: s.qP || 0, qSin: s.qSin || 0, qRaro: s.qRaro || 0, imp: s.imp || 0,
        qComp: o.qComp, cobertura: o.cobertura, celdas: cs, pocaBase: o.pocaBase,
        pagado: o.pagado, aRef: o.aRef,
        P, L, F, R, margenes, plata,
        indice: valores[x], ic: margenes[x], brecha: plata[x], firme, solido: !o.pocaBase && firme,
        canasta: L != null && Math.abs(P - L) >= DIF_CANASTA,
        grupo: reg.grupo.get(k),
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
    //    juego (o más volumen, si se ordena por volumen) hasta el tope.
    const relevancia = orden === 'volumen'
      ? (a, b) => (b.q - a.q) || desempate(a, b)
      : (a, b) => (Math.abs(b.brecha) - Math.abs(a.brecha)) || desempate(a, b);
    const entran = new Set(conIndice.filter((m) => m.seguido).map((m) => m.clave));
    for (const m of conIndice.slice().sort(relevancia)) {
      if (entran.size >= tope) break;
      entran.add(m.clave);
    }
    const mostrados = conIndice.filter((m) => entran.has(m.clave));

    // 6. Los que no se pueden comparar: a la tabla, con el motivo.
    const afuera = sinFormula.map((m) => ({ clave: m.clave, nombre: m.nombre, q: m.q, qP: m.qP, qSin: m.qSin, seguido: m.seguido,
      motivo: 'no se pudo calcular con esta fórmula' }));
    let noElegidos = 0;
    for (const c of pc.values()) {
      if (celdasDe.has(c.clave)) continue;
      if (ctx.base === 'elegidos' && !ctx.esSeguido(c.clave)) { noElegidos++; continue; }
      afuera.push({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, seguido: ctx.esSeguido(c.clave),
        motivo: !(c.qP > 0)
          ? (c.qRaro > 0 && !(c.qSin > 0) ? 'sus precios parecen errores de carga' : 'todo sin precio todavía')
          : ctx.minOtros > 1 ? 'menos de ' + ctx.minOtros + ' clientes más llevaron lo mismo en el mismo momento'
            : 'nadie más llevó lo mismo en el mismo momento' });
    }
    afuera.sort((a, b) => (b.q - a.q) || desempate(a, b));

    // 7. Lo de arriba: la plata de más, la de menos (la fuga) y cuánto separa al que paga caro
    //    del que paga barato.
    const masL = conIndice.filter((m) => m.brecha > 0), menosL = conIndice.filter((m) => m.brecha < 0);
    const mas = sumar(masL, (m) => m.brecha);
    const menos = sumar(menosL, (m) => -m.brecha);
    const masFirme = sumar(masL.filter((m) => m.solido), (m) => m.brecha);
    const menosFirme = sumar(menosL.filter((m) => m.solido), (m) => -m.brecha);
    const conBase = conIndice.filter((m) => !m.pocaBase);
    const paraDisp = conBase.length >= MIN_DISPERSION ? conBase : conIndice;
    let dispersion = null;
    if (paraDisp.length >= MIN_DISPERSION) {
      const vs = paraDisp.map((m) => m.indice).sort((a, b) => a - b);
      const p90 = percentil(vs, 0.9), p10 = percentil(vs, 0.1);
      if (p10 > 0) dispersion = { p90, p10, razon: p90 / p10, n: vs.length, soloConBase: paraDisp === conBase };
    }
    const qPTot = sumar([...pc.values()].filter((c) => ctx.base !== 'elegidos' || ctx.esSeguido(c.clave)), (c) => c.qP);
    const qSinTot = sumar([...pc.values()].filter((c) => ctx.base !== 'elegidos' || ctx.esSeguido(c.clave)), (c) => c.qSin);
    const qComp = sumar(conIndice, (m) => m.qComp);

    return {
      formula, orden, tope: Number.isFinite(tope) ? tope : null,
      medidos: conIndice, mostrados, afuera, noElegidos,
      ocultos: conIndice.length - mostrados.length,
      mas, menos, masFirme, menosFirme, nMas: masL.length, nMenos: menosL.length,
      dispersion,
      canasta: conIndice.filter((m) => m.canasta).sort((a, b) => (Math.abs(b.P - b.L) - Math.abs(a.P - a.L)) || desempate(a, b)),
      cobertura: qPTot > 0 ? qComp / qPTot : 0, qComp, qSinTot,
      cpd: { convergio: reg.convergio, vueltas: reg.vueltas, delta: reg.delta, grupos: reg.grupos,
        tamGrupo: Object.fromEntries(reg.tamGrupo) },
      momento: ctx.momento, base: ctx.base, minOtros: ctx.minOtros,
    };
  },

  dibujar(d, { ancho = 900, op = {} } = {}) {
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const F = FORMULA[d.formula] || FORMULA.paasche;
    const tabla = tablaDelRanking(d, W);
    const avisos = avisosDe(d);
    if (!d.medidos.length) {
      // Nada que dibujar, pero nada desaparece: la tabla lleva a cada uno con su motivo.
      return resultado({
        vacio: {
          titulo: 'No hay clientes para ordenar',
          texto: d.afuera.length
            ? 'Hay ' + clientesTxt(d.afuera.length) + ' con remitos, pero ninguno se puede comparar: o está todo sin precio todavía, o nadie más llevó lo mismo en el mismo momento. Probá con «el mismo mes» o con más fechas. En la tabla está cada uno con su motivo.'
            : 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.',
        },
        tabla: d.afuera.length ? tabla : '',
        kpis: d.afuera.length ? [kpi('Clientes medidos', '0', d.afuera.length + ' sin con quién comparar (en la tabla)')] : [],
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
    const letras = Math.max(8, Math.floor((anchoNombre - 2) / (tam * 0.6)));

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
    s += ejeX(sx, { y: yEje, y0: Y0 - 2, ticks, fmt: (v) => fmtNum(v),
      titulo: angosto ? 'Índice (100 = los demás)' : 'Índice de precio comparable (100 = lo que pagan los demás por lo mismo)' });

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
      const tip = tipDelCliente(f, F, nTot, d.orden);
      // La fila entera responde al mouse y al clic (el nombre y los números también), no
      // sólo la barra: una barra de un índice cerca de 100 mide dos píxeles.
      s += '<g class="cpr-m" data-tip="' + escTip(tip) + '" data-clave="' + esc(f.clave) + '">'
        + '<rect x="0" y="' + yT.toFixed(1) + '" width="' + W + '" height="' + altoFila + '" fill="transparent" class="cpr-hit"/>'
        + texto(anchoNombre, yTx, corto(f.nombre, letras), { tam, color: COLOR.tinta, ancla: 'end', peso: f.seguido ? 700 : 400 })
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
      pie.push('y ' + clientesTxt(d.ocultos) + ' más en la tabla (' + (d.orden === 'volumen' ? 'los de menos volumen' : 'los de menos plata en juego') + ')');
    }
    if (d.afuera.length) pie.push(clientesTxt(d.afuera.length) + ' sin con quién comparar, también en la tabla');
    // El título del eje cae en yEje + 34; el pie va un renglón entero más abajo.
    let H = yEje + 44;
    if (pie.length) {
      const txt = pie.join(' · ');
      const ls = renglones(txt.charAt(0).toUpperCase() + txt.slice(1) + '.', W - 8, 11);
      ls.forEach((l, i) => { s += texto(4, yEje + 58 + i * 15, l, { tam: 11, color: COLOR.tinta2, clase: 'cpr-pie' }); });
      H = yEje + 58 + (ls.length - 1) * 15 + 10;
    }

    const svg = svgDoc({ ancho: W, alto: H,
      titulo: 'Ranking de precio comparable de ' + clientesTxt(n) + ' (' + F.nombre + ')',
      desc: 'Cada barra es un cliente: sale de 100, lo que pagan los demás por lo mismo; hacia la derecha paga más, hacia la izquierda paga menos.',
      cuerpo: s });

    // ── Las fichas de arriba ──
    const kpis = [];
    const detMed = [n < d.medidos.length ? fmtNum(n) + ' en el gráfico y ' + fmtNum(d.ocultos) + ' más en la tabla' : 'todos en el gráfico'];
    if (d.afuera.length) detMed.push(d.afuera.length + ' sin con quién comparar');
    if (d.noElegidos) detMed.push(d.noElegidos + ' no elegidos, sin medir');
    kpis.push(kpi('Clientes medidos', fmtNum(d.medidos.length), detMed.join(' · ')));
    kpis.push(kpi('Plata de más', fmtPlataCorta(d.mas),
      d.nMas ? clientesTxt(d.nMas) + ' pagaron más que los demás por lo mismo' + (d.masFirme > 0 ? ' (firme: ' + pesosCortos(d.masFirme) + ')' : '') : 'nadie pagó más que los demás', 'mas'));
    kpis.push(kpi('Plata de menos', fmtPlataCorta(d.menos),
      d.nMenos ? 'si los que pagan menos pagaran como los demás: ' + pesos(d.menos) + ' más; '
        + (d.menosFirme > 0 ? 'firme: ' + pesos(d.menosFirme) : 'ninguna diferencia firme todavía') : 'nadie pagó menos que los demás', 'menos'));
    kpis.push(d.dispersion
      ? kpi('Dispersión', fmtPct((d.dispersion.razon - 1) * 100),
        'separa al que paga caro del que paga barato por lo mismo (percentil 90 ÷ 10 = ' + fmtNum(d.dispersion.razon, 2) + ', entre '
        + clientesTxt(d.dispersion.n) + (d.dispersion.soloConBase ? ' con base' : '') + ')')
      : kpi('Dispersión', '—', 'hacen falta ' + MIN_DISPERSION + ' clientes medidos o más'));

    // ── Lo que dice ──
    const notas = [];
    const uno = (m) => m.nombre + ' (' + pegado(plataSigno(m.brecha)) + ', índice ' + fmtIndice(m.indice)
      + (m.pocaBase ? ', poca base' : !m.firme ? ', puede ser casualidad' : '') + ')';
    const deMenos = d.medidos.filter((m) => m.brecha < 0).sort((a, b) => (a.brecha - b.brecha) || desempate(a, b)).slice(0, 3);
    const deMas = d.medidos.filter((m) => m.brecha > 0).sort((a, b) => (b.brecha - a.brecha) || desempate(a, b)).slice(0, 3);
    if (deMenos.length) notas.push('**Los que más pagan de menos:** ' + deMenos.map(uno).join('; ') + '.');
    if (deMas.length) notas.push('**Los que más pagan de más:** ' + deMas.map(uno).join('; ') + '.');
    if (d.menos > 0) {
      notas.push('**La fuga:** si los que pagan menos hubieran pagado como los demás, habrían entrado ' + pesos(d.menos) + ' más. '
        + (d.menosFirme > 0 ? 'De eso, ' + pesos(d.menosFirme) + ' son diferencias firmes; el resto todavía puede ser casualidad.'
          : 'Ninguna de esas diferencias es firme todavía: pueden ser casualidad.'));
    }
    if (d.canasta.length) {
      const c = d.canasta[0];
      notas.push('**Depende de qué compra:** en ' + clientesTxt(d.canasta.length) + ' Paasche y Laspeyres se separan ' + DIF_CANASTA
        + ' puntos o más (el que más, ' + c.nombre + ': ' + fmtIndice(c.P) + ' contra ' + fmtIndice(c.L)
        + '). Pagan distinto según el producto: conviene abrir su ficha antes de decidir con un solo número.');
    } else {
      notas.push('**Paasche y Laspeyres dan parecido** para todos (menos de ' + DIF_CANASTA + ' puntos): el orden no depende de qué compra cada uno.');
    }
    notas.push('**Base:** se compararon ' + fmtNum(d.qComp) + ' bultos, el ' + fmtPct(d.cobertura * 100) + ' de los que tienen precio.'
      + (d.qSinTot > 0 ? ' Los ' + fmtNum(d.qSinTot) + ' bultos sin precio todavía cuentan en el volumen y no en el precio.' : ''));
    if (d.base === 'elegidos') {
      notas.push('**Sólo los elegidos:** se comparan entre ellos' + (d.noElegidos ? '; los otros ' + clientesTxt(d.noElegidos) + ' no entran en la cuenta (para medirlos, elegí «Contra: todos los demás clientes»)' : '') + '.');
    }

    const leyenda = [
      { color: COLOR.mas, t: 'Paga más que los demás por lo mismo' },
      { color: COLOR.menos, t: 'Paga menos' },
      { color: COLOR.tinta2, hueco: true, t: 'Hueco: poca base o puede ser casualidad' },
    ];
    if (conMargen) leyenda.push({ color: COLOR.tinta, linea: 'solida', t: 'Margen del 90%' });
    return resultado({ svg, alto: H, kpis, tabla, notas, avisos, leyenda });
  },
};

// ── El globito de cada barra: el de todas las herramientas, más las cuatro fórmulas ─────
function tipDelCliente(f, F, nTot, orden) {
  const extra = ['Fórmula: ' + F.nombre + ' (' + F.canasta + ')',
    'Paasche ' + fmtIndice(f.P) + ' · Laspeyres ' + fmtIndice(f.L) + ' · Fisher ' + fmtIndice(f.F) + ' · Regresión ' + fmtIndice(f.R)];
  if (f.canasta) extra.push('Paasche y Laspeyres se separan ' + fmtNum(Math.abs(f.P - f.L), 1) + ' puntos: paga distinto según el producto');
  extra.push('Puesto ' + f.puesto + ' de ' + nTot + (orden === 'plata' ? ' por plata' : orden === 'volumen' ? ' por volumen' : ' por índice'));
  return tipCliente({ nombre: f.nombre, q: f.q, qP: f.qP, indice: f.indice, ic: f.ic, brecha: f.brecha, qComp: f.qComp,
    celdas: f.celdas, cobertura: f.cobertura, pocaBase: f.pocaBase, firme: f.firme }, extra);
}

// ── Los avisos: lo que hay que saber antes de decidir con este gráfico ────────────────
function avisosDe(d) {
  const av = [];
  if (d.momento === 'periodo') av.push('Comparar **todo el período junto** mezcla el principio y el pico de la temporada: el que compró temprano va a parecer que paga más. Para decidir, mejor «la misma semana».');
  if (d.medidos.length) {
    const dudosos = d.medidos.filter((m) => !m.solido).length;
    if (dudosos > d.medidos.length / 2) av.push('Más de la mitad de las barras son **huecas** (poca base o diferencia que puede ser casualidad). Con más fechas, o con «el mismo mes», la comparación se afirma.');
    if (d.cobertura < 0.5) av.push('Sólo el **' + fmtPct(d.cobertura * 100) + ' de los bultos con precio** encontró con quién compararse en el mismo producto y el mismo momento: el resto no entra en ningún índice.');
  }
  if (d.formula === 'cpd' && d.cpd.grupos > 1) {
    av.push('La regresión encontró **' + d.cpd.grupos + ' grupos de clientes que nunca coinciden**, ni siquiera a través de otros: cada cliente se mide contra los demás de su grupo, y los números de grupos distintos no se pueden poner uno al lado del otro.');
  }
  if (d.formula === 'cpd' && !d.cpd.convergio) {
    av.push('La cuenta de la regresión no terminó de cerrar en ' + CPD_VUELTAS + ' vueltas (los clientes están muy poco conectados entre sí): tomar sus números con pinzas y mirar Fisher.');
  }
  const elegidosAfuera = d.afuera.filter((a) => a.seguido);
  if (elegidosAfuera.length) {
    av.push('No se pueden ubicar ' + (elegidosAfuera.length === 1 ? 'un cliente elegido' : elegidosAfuera.length + ' clientes elegidos') + ': '
      + elegidosAfuera.map((a) => a.nombre + ' (' + a.motivo + ')').join('; ') + '. Están en la tabla.');
  }
  return av;
}

// ── La tabla gemela: TODOS los medidos (no sólo los del gráfico) y los de afuera ─────
// Las columnas se ajustan al ancho, y lo que no entra viaja en el globito de la celda del
// índice (nada se pierde):
//   · ancha (1000 px o más): las once columnas;
//   · media (600 a 999): las cuatro fórmulas, la plata y la confianza; el margen y la base,
//     en el globito;
//   · angosta (menos de 600): índice, plata y confianza; las fórmulas, el margen y la base,
//     en el globito.
// Los encabezados largos llevan guiones invisibles: el panel los pone en mayúscula y
// espaciados, y así se parten en dos renglones antes de meterse en la columna de al lado. Lo
// mismo «casualidad», que en la tabla angosta no entra entera en la columna de la confianza.
const GUION = String.fromCharCode(173); // el guion invisible: corta la palabra sólo si no entra
const PARTIBLE = Object.fromEntries(['Paas-che', 'Las-pey-res', 'Fi-sher', 'Re-gre-sión', 'Con-fian-za', 'casua-li-dad']
  .map((s) => [s.replace(/-/g, ''), s.replace(/-/g, GUION)]));
function tablaDelRanking(d, W) {
  const F = FORMULA[d.formula] || FORMULA.paasche;
  const modo = W >= 1000 ? 'ancha' : W >= 600 ? 'media' : 'angosta';
  const partir = (s) => ({ h: '<span style="white-space:normal">' + esc(s.replace(/casualidad/g, PARTIBLE.casualidad)) + '</span>', tip: s });
  const nombre = (x) => ({ h: '<a class="cpr-at-cli" data-clave="' + esc(x.clave) + '" title="' + esc(x.nombre) + '">' + esc(x.nombre) + '</a>' });
  const margen = (ic) => (ic ? fmtIndice(ic.lo) + ' a ' + fmtIndice(ic.hi) : '—');
  const base = (m) => fmtNum(m.qComp) + ' b. (' + fmtPct(m.cobertura * 100) + ')';
  const tipIdx = (m) => F.nombre + '. Paasche ' + fmtIndice(m.P) + ' · Laspeyres ' + fmtIndice(m.L) + ' · Fisher ' + fmtIndice(m.F)
    + ' · Regresión ' + fmtIndice(m.R) + ' · Margen 90%: ' + margen(m.ic) + ' · Base: ' + fmtNum(m.qComp) + ' bultos';
  const filas = [];
  for (const m of d.medidos) {
    const clase = m.solido ? '' : 'cpr-at-dudoso';
    const idx = { h: '<b>' + fmtIndice(m.indice) + '</b>', tip: tipIdx(m) };
    const conf = partir(confianzaTxt(m) + (m.canasta ? ' · depende de qué compra' : ''));
    const formulas = [fmtIndice(m.P), fmtIndice(m.L), fmtIndice(m.F), fmtIndice(m.R)];
    const celdas = modo === 'angosta' ? [String(m.puesto), nombre(m), idx, plataSigno(m.brecha), conf]
      : modo === 'media' ? [String(m.puesto), nombre(m), idx, ...formulas, plataSigno(m.brecha), conf]
        : [String(m.puesto), nombre(m), idx, ...formulas, margen(m.ic), plataSigno(m.brecha, false), base(m), conf];
    filas.push({ clave: m.clave, clase, celdas });
  }
  for (const a of d.afuera) {
    const remitidos = fmtNum(a.q) + ' b. remitidos';
    const celdas = modo === 'ancha'
      ? ['—', nombre(a), '—', '—', '—', '—', '—', '—', '—', remitidos, partir('Fuera del ranking: ' + a.motivo)]
      : ['—', nombre(a), ...Array(modo === 'media' ? 6 : 2).fill('—'), partir('Fuera del ranking: ' + a.motivo + ' (' + remitidos + ')')];
    filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas });
  }
  const cTip = '100 = lo que pagan los demás por lo mismo, en el mismo momento';
  const col = (t, a, w, tip) => ({ t: PARTIBLE[t] || t, a, w, tip });
  const cPuesto = (w) => col('#', 'r', w, 'Puesto en el orden elegido');
  const cIndice = (w) => col('Índice', 'r', w, 'Con la fórmula elegida (' + F.nombre + ') · ' + cTip
    + (modo === 'ancha' ? '' : '. En el globito de cada uno: las cuatro fórmulas, el margen y la base'));
  const cFormulas = (wP, wL, wF, wR) => [
    col('Paasche', 'r', wP, 'Valuando lo que compró él'),
    col('Laspeyres', 'r', wL, 'Valuando lo que compraron los demás en esos mismos productos y semanas'),
    col('Fisher', 'r', wF, 'El punto medio de Paasche y Laspeyres'),
    col('Regresión', 'r', wR, 'Todos los clientes juntos en una misma escala (efectos fijos)'),
  ];
  const tPlata = 'De más (+) o de menos (−): la diferencia del índice aplicada a lo que compró, al precio de los demás';
  const columnas = modo === 'angosta'
    ? [cPuesto('10%'), col('Cliente', 'l', '28%'), cIndice('17%'), col('Plata', 'r', '25%', tPlata), col('Confianza', 'l', '20%')]
    : modo === 'media'
      ? [cPuesto('5%'), col('Cliente', 'l', '20%'), cIndice('10%'), ...cFormulas('9%', '10%', '8%', '10%'),
        col('Plata', 'r', '14%', tPlata), col('Confianza', 'l', '14%')]
      : [cPuesto('3%'), col('Cliente', 'l', '19%'), cIndice('7%'), ...cFormulas('7%', '7.5%', '6.5%', '7.5%'),
        col('Margen 90%', 'r', '9%', 'Dónde puede estar de verdad el índice elegido: si cruza el 100, puede ser casualidad'),
        col('De más / de menos', 'r', '11%', tPlata),
        col('Base comparable', 'r', '11.5%', 'Bultos con precio que encontraron con quién compararse (y qué parte de los suyos con precio son)'),
        col('Confianza', 'l', '11%')];
  return tablaHtml({ columnas, filas, vacio: 'No hay clientes en lo que se está mirando' });
}

export default indice;
