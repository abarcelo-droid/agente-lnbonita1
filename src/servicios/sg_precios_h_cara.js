// src/servicios/sg_precios_h_cara.js
// ══ HERRAMIENTA · CARA A CARA ENTRE CLIENTES (V1165) ═══════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto».
//
// DE DÓNDE SALE. Es la comparación DE A PARES CON CANASTA COMÚN con que se comparan los
// precios de dos países (el ICP del Banco Mundial; el Manual del IPC de la OIT y el FMI):
// dos países se miden sólo en los productos que hay en los dos, y con un peso que no
// favorezca a ninguno. Acá los países son dos clientes, y los productos son las celdas de la
// base (producto y envase × semana, o el momento que se elija). La opción «misma partida» es
// la regla del USDA para valuar una carga de fruta (PACA): la misma fruta, en el mismo momento.
//
// LA CUENTA, PARA UN PAR (A en la fila, B en la columna):
//   · entran SÓLO las celdas donde LOS DOS tienen bultos con precio (lo que llevó uno solo
//     no tiene contra qué ponerse);
//   · en cada celda, el peso w es el MENOR de los dos: los bultos con precio del que llevó
//     menos;
//   · relación = Σ precio de A × w / Σ precio de B × w × 100.
// 108 = A pagó 8% más que B por lo mismo. La «base» del par son esas celdas y Σ w (los
// bultos que se ponen uno al lado del otro, de cada lado).
//
// POR QUÉ EL PESO DEL QUE LLEVÓ MENOS. Si se pesara con los bultos de A (un Paasche), el
// producto donde A es grande mandaría, y B contra A daría otra canasta: los dos casilleros
// de un mismo par no dirían lo mismo. Con un peso IGUAL para los dos (como el Fisher, el
// Walsh o el Marshall-Edgeworth del ICP), A contra B × B contra A = 10.000 exacto: el
// casillero de enfrente dice lo mismo al revés. Y «el menor de los dos» se explica en una
// línea: son los bultos que de verdad se pueden poner cara a cara.
// Entre celdas pesa más la de precio más alto (la cuenta es en plata, no en bultos): es lo
// que hacen los índices de precios, y es lo correcto cuando un producto vale el triple que
// otro.
//
// CUÁNTO CREERLE. Cada par lleva su MARGEN DE ERROR del 95% (NIVEL_MARGEN: «19 de cada 20
// veces»), con el MISMO método que el índice de la base, porque es la misma pieza
// (margenIndice): se vuelven a sortear SEMANAS ENTERAS del par (con menos de 3 semanas, sus
// celdas), con una semilla fija por par (las dos claves en orden alfabético: el mismo dato da
// siempre el mismo margen, y el casillero de enfrente da el margen al revés), y nunca queda más
// angosto que lo que la casualidad permite para esa base: el vaivén del par completado con el
// de la cartera (sigmaModerada). La «cartera», acá, son TODOS los pares de clientes que
// llevaron algo en común (dispersion() de la base sobre sus celdas), no sólo los de la matriz:
// así el margen de un par no cambia según quién más esté elegido. (El de cada cliente contra
// todos no sirve de piso: la relación entre dos clientes salta con los dos, y la de uno contra
// el promedio de los demás, con uno solo.)
//   · menos de 3 celdas en común o menos de 20 bultos de cada lado → POCA BASE: casillero
//     gris con el número en cursiva. No se pinta lo que no tiene respaldo;
//   · el margen cruza el 100 → PUEDE SER CASUALIDAD: casillero HUECO (el «hueco = dudoso» de
//     todas las herramientas);
//   · a uno de los dos le falta precio en MÁS DE LA MITAD de sus bultos → PROVISORIO: también
//     hueco. Es la regla de la base (COBERTURA_MINIMA): lo que se liquida primero no tiene por
//     qué parecerse a lo que falta;
//   · si no, la diferencia es FIRME: casillero lleno.
//
// NO SE ENCADENAN. A puede pagar más que B, B más que C y C más que A: cada par se mide en lo
// que ESOS DOS llevaron en común, y la canasta cambia de un par a otro. Por eso el resumen de
// cada cliente (la última columna) es a cuántos les pagó más, y se avisa cuando aparece un
// círculo así.
//
// QUIÉNES. Los clientes elegidos arriba (de 2 a 12; si hay más, los 12 de más volumen, y se
// dice cuántos quedaron afuera). Con menos de dos elegidos, los 8 de más volumen que tienen
// algo con precio (y si hay uno elegido, ése va con los 7 de más volumen: si lo eligió, es
// porque lo quiere ver). El volumen es el VALORIZADO de la base (porCliente().vv: cada bulto
// a lo que valía esa semana): un bin de sandía y una caja de damasco no se suman como dos
// bultos. Nada desaparece: lo que no entra va a la tabla con su motivo.
// Con clusters (V1168) entran sólo los clusters elegidos arriba, también hasta 12, y no se
// completa con nadie: porCliente ya no trae a los que se sacaron. Con uno solo no hay cara a cara,
// y el vacío dice que hay que elegir otro arriba (si queda alguno sacado con remitos).
//
// LO SIN PRECIO TODAVÍA (consignación sin liquidar) cuenta en el volumen del cliente y nunca
// en la comparación: un bulto en $0 no es un precio. Los precios raros que aparta la base
// (errores de carga) tampoco entran.
//
// CON CLUSTERS (V1166). Pablo, 12/12/2026: «comparar clientes dentro de un cluster o comparar
// clusters entre sí». Con «Comparar: Clusters» cada casillero pone cara a cara a DOS CLUSTERS:
// lo de cada uno son los renglones de sus clientes. Y como un cliente puede estar en los dos, es
// la herramienta del «cara a cara» del contrato (AN/specs/CLUSTERS_BASE.md, punto 5): LOS
// CLIENTES QUE LOS DOS COMPARTEN QUEDAN AFUERA DE LAS DOS PUNTAS. Si no, la fruta de un mismo
// cliente estaría a los dos lados y el casillero lo compararía con él mismo. El globito y la
// tabla dicen cuántos quedaron afuera; si dos clusters tienen los mismos clientes, no queda nada
// que comparar, y se dice. Cada cliente cuenta UNA vez en cada punta.
// La casualidad de la cartera (el piso del margen) se mide sobre los pares de clusters Y sobre
// los pares de clientes, y vale la mayor de las dos (pisoDeClientes de la base): con dos o tres
// clusters hay muy pocos pares para medirla, y un cluster junta clientes que no negocian juntos.
// Los pares de clusters son los de TODOS, también los que se sacaron arriba (V1168, conTodos):
// sacar uno no le cambia el margen a ningún par de los que quedan.
// «Contra» elige QUIÉNES van en la matriz (el cara a cara nunca es contra «los demás»):
//   · todos los demás (lo de siempre): los elegidos, o los de más volumen si no hay dos;
//   · sólo los elegidos: sólo los elegidos, sin completar con nadie;
//   · sólo los del cluster X: los clientes de ese cluster, cara a cara entre ellos.
// Con clusters, desde la V1168 «Contra» no cambia quiénes van: los elegidos arriba, siempre.

import {
  aRedondo, cerrarSuma, celdas, comparables, porCliente, ventanaDe, margenIndice, dispersion, pisoDeClientes, hashTexto,
  MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA, NIVEL_MARGEN, nivelTxt, unidadCelda,
  fmtNum, fmtPct, itemTxt, corto, esc, escTip, texto, svgDoc, tablaHtml, kpi, resultado, sinDatos,
  tipCliente, colorDesvio, COLOR, anchoTexto, cortarTexto,
} from './sg_precios_analisis.js';

export const MAX_CLIENTES = 12;      // más que esto no se lee en una matriz
export const CLIENTES_SOLOS = 8;     // los que se ponen solos si no hay dos elegidos

// Lo que cuenta cada casillero, según el momento elegido arriba: «productos-semana» como en
// todas las herramientas (unidadCelda de la base); por partida, «partidas».
const CUANDO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: '' };
const PASO = { dia: ['día', 'días'], semana: ['semana', 'semanas'], mes: ['mes', 'meses'], periodo: null };
function unidadDe(momento, emparejar) {
  const m = momento in CUANDO ? momento : 'semana';
  if (emparejar === 'partida') return { uno: 'partida', varios: 'partidas', cuando: CUANDO[m], paso: ['partida', 'partidas'] };
  return { uno: unidadCelda(m, 1), varios: unidadCelda(m, 2), cuando: CUANDO[m], paso: PASO[m] };
}
const cuantas = (n, u) => fmtNum(n) + ' ' + (n === 1 ? u.uno : u.varios);

// El color de un casillero. colorDesvio mide «puntos lejos de 100», y 108 contra 92,6 (el
// mismo par visto de los dos lados) no están a la misma distancia. En escala logarítmica sí:
// ln(1,08) = −ln(0,926). Así los dos casilleros de un par tienen la misma intensidad y
// colores opuestos.
export function desvioSimetrico(rel) {
  return Number.isFinite(rel) && rel > 0 ? 100 + 100 * Math.log(rel / 100) : NaN;
}

// ── LAS CELDAS «MISMA PARTIDA» ──────────────────────────────────────────────────────
// Las de la base (producto y envase × momento) partidas además por número de partida. La base
// no las arma porque ninguna otra herramienta las pide; tienen la misma forma (cli: clave →
// { q, qP, imp }) para que el cruce sea uno solo. Llevan el ENVASE como las de la base: una
// misma partida embalada en cajas de 5 y de 10 kg son dos cosas distintas «por bulto». Un
// renglón sin número de partida no se puede emparejar por partida: queda afuera, y se avisa
// cuántos bultos con precio eran (la partida ya viene recortada: normalizarFila). Una partida
// que se vendió en dos semanas cuenta como dos comparaciones: el mercado se movió entre una y
// otra.
function celdasPorPartida(ctx) {
  const m = new Map();
  for (const r of ctx.filas) {
    if (!r.partida) continue;
    const v = ventanaDe(r.fecha, ctx.momento);
    const k = r.item + '|' + r.env + '|' + v + '|' + r.partida;
    let c = m.get(k);
    if (!c) { c = { key: k, item: r.item, env: r.env, ventana: v, partida: r.partida, cli: new Map() }; m.set(k, c); }
    let x = c.cli.get(r.clave);
    if (!x) { x = { q: 0, qP: 0, imp: 0 }; c.cli.set(r.clave, x); }
    x.q += r.q;
    if (r.conPrecio) { x.qP += r.q; x.imp += r.imp; }
  }
  return m;
}

// ── EL CRUCE ────────────────────────────────────────────────────────────────────────
// Para cada par de clientes que llevaron algo en común (TODOS, no sólo los de la matriz: con
// todos se mide la casualidad de la cartera), lo que pagó cada uno en las celdas donde los
// dos tienen bultos con precio. Cada celda queda con la forma que usa margenIndice de la base:
// un «pagado» (lo de A) contra un «a precio del otro» (lo de B), con su ventana para sortear
// semanas enteras. El par se guarda en un orden fijo (las claves en orden alfabético): el
// sorteo del margen no puede depender del orden en que se dibujan.
// Con clusters, el par es de dos clusters, y cada punta junta a sus clientes MENOS los que están
// en los dos (ctx.comparten): esos quedan afuera de las dos puntas. Cada cliente suma una vez.
const cmpTxt = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
function cruzar(C, ctx) {
  const pares = new Map();
  const agregar = (ka, pa, kb, pb, w, c) => {
    const key = ka + '\u0000' + kb;
    let o = pares.get(key);
    if (!o) { o = { a: ka, b: kb, cs: [] }; pares.set(key, o); }
    o.cs.push({ imp: w * pa, aRef: w * pb, ventana: c.ventana, item: c.item, w });
  };
  const porUnidades = !!ctx && ctx.unidad === 'clusters';
  const fueraDe = new Map();
  const compartidos = (a, b) => {
    const k = a + '\u0000' + b;
    if (!fueraDe.has(k)) fueraDe.set(k, ctx.comparten(a, b));
    return fueraDe.get(k);
  };
  for (const c of C.values()) {
    // Lo de cada CLIENTE (con clusters, celdas() deja lo de cada cliente en `clientes`).
    const fuente = c.clientes || c.cli;
    if (!porUnidades) {
      const ps = [];
      for (const [k, x] of fuente) if (x.qP > 0) ps.push({ k, qP: x.qP, p: x.imp / x.qP });
      if (ps.length < 2) continue;
      ps.sort((x, y) => cmpTxt(x.k, y.k));
      for (let u = 0; u < ps.length; u++) {
        for (let v = u + 1; v < ps.length; v++) {
          const a = ps[u], b = ps[v];
          agregar(a.k, a.p, b.k, b.p, Math.min(a.qP, b.qP), c);
        }
      }
      continue;
    }
    // Con clusters: los clientes con precio de cada cluster en esta celda.
    const uni = new Map();
    for (const [k, x] of fuente) {
      if (!(x.qP > 0)) continue;
      for (const u of ctx.unidadesDe(k)) {
        if (!uni.has(u)) uni.set(u, []);
        uni.get(u).push([k, x]);
      }
    }
    if (uni.size < 2) continue;
    const us = [...uni.keys()].sort(cmpTxt);
    for (let i = 0; i < us.length; i++) {
      for (let j = i + 1; j < us.length; j++) {
        const fuera = compartidos(us[i], us[j]);
        const lado = (u) => {
          let qP = 0, imp = 0;
          for (const [k, x] of uni.get(u)) if (!fuera.has(k)) { qP += x.qP; imp += x.imp; }
          return { qP, imp };
        };
        const a = lado(us[i]), b = lado(us[j]);
        if (!(a.qP > 0 && b.qP > 0)) continue;
        agregar(us[i], a.imp / a.qP, us[j], b.imp / b.qP, Math.min(a.qP, b.qP), c);
      }
    }
  }
  return pares;
}

// Con clusters, para cruzar entre TODOS los clusters (V1168): ctx.unidadesDe reparte un renglón sólo
// entre los elegidos arriba, y la casualidad de la cartera tiene que ser la misma elija quien elija
// (si no, sacar un cluster le cambia el margen a un par que queda). Reparte como hasta la V1167:
// cada cliente en todos sus clusters, y el que no está en ninguno en «Sin cluster». Cada par se
// cuenta igual que con ctx (sólo depende de sus dos clusters); sólo se suman los pares de los
// sacados. Sin nada sacado, ctx tal cual.
function conTodos(ctx) {
  if (!ctx || ctx.unidad !== 'clusters' || !(ctx.sacados && ctx.sacados.length)) return ctx;
  const de = new Map();
  for (const c of ctx.clusters || []) {
    for (const k of c.claves) {
      if (!de.has(k)) de.set(k, []);
      de.get(k).push(c.clave);
    }
  }
  const sin = ['cl:sin'];
  return { unidad: ctx.unidad, comparten: ctx.comparten, unidadesDe: (k) => de.get(k) || sin };
}

// Un par, cerrado: las sumas, producto por producto, su margen y cuánto creerle.
function cerrar(o, disp, provisorio) {
  let sA = 0, sB = 0, w = 0;
  const items = new Map();
  for (const x of o.cs) {
    sA += x.imp; sB += x.aRef; w += x.w;
    let it = items.get(x.item);
    if (!it) { it = { item: x.item, sA: 0, sB: 0, w: 0, n: 0 }; items.set(x.item, it); }
    it.sA += x.imp; it.sB += x.aRef; it.w += x.w; it.n++;
  }
  const n = o.cs.length;
  const ic = margenIndice(o.cs, { semilla: hashTexto(o.a + '|' + o.b), sigma: disp });
  const pocaBase = n < MIN_CELDAS || cerrarSuma(w) < MIN_BULTOS_COMPARABLES;
  const firme = !!(ic && (ic.lo > 100 || ic.hi < 100));
  return {
    a: o.a, b: o.b, sA, sB, w, n, ic, pocaBase, firme, provisorio, solido: !pocaBase && firme && !provisorio,
    items: [...items.values()].map((it) => ({ ...it, w: cerrarSuma(it.w) })).sort((x, y) => (y.w - x.w) || (x.item < y.item ? -1 : 1)),   // V1176: cerrados
  };
}

// ── QUIÉNES ENTRAN ──────────────────────────────────────────────────────────────────
// «De más volumen» es el valorizado de la base (cada bulto a lo que valía esa semana): suma
// familias distintas sin que un bin valga lo mismo que una caja.
const porVolumen = (a, b) => (b.vv - a.vv) || (b.q - a.q) || (b.qP - a.qP) || (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
function elegir(ctx, pc) {
  const elegidos = ctx.seguidos || [];
  const conFilas = elegidos.filter((k) => pc.has(k)).map((k) => pc.get(k)).sort(porVolumen);
  const sinFilas = elegidos.filter((k) => !pc.has(k));
  // Con «Contra: sólo los elegidos» (o «sólo los del cluster X», que llega como elegidos) van
  // ellos solos: no se completa con nadie de afuera.
  if (conFilas.length >= 2 || ctx.baseRestringida) {
    return { modo: 'elegidos', lista: conFilas.slice(0, MAX_CLIENTES), recortados: conFilas.slice(MAX_CLIENTES), sinFilas };
  }
  const fijos = new Set(conFilas.map((c) => c.clave));
  const resto = [...pc.values()].filter((c) => c.qP > 0 && !fijos.has(c.clave)).sort(porVolumen);
  return {
    modo: conFilas.length ? 'uno' : 'volumen',
    lista: conFilas.concat(resto.slice(0, CLIENTES_SOLOS - conFilas.length)),
    recortados: [], sinFilas,
  };
}

// Un par visto desde uno de los dos (la relación, el margen y cada producto, al derecho o al
// revés). Se cuenta otra vez desde las sumas, no con 10.000 / relación.
function visto(par, desdeA) {
  const s1 = desdeA ? par.sA : par.sB, s2 = desdeA ? par.sB : par.sA;
  return {
    rel: s2 > 0 ? aRedondo(s1 / s2 * 100) : null,
    // El margen al revés es el inverso (10.000 / …): lo de abajo pasa arriba. Conserva nivel,
    // porVentanas y piso, que dicen cómo se armó.
    ic: !par.ic ? null : desdeA ? { ...par.ic } : { ...par.ic, lo: 10000 / par.ic.hi, hi: 10000 / par.ic.lo },
    items: par.items.map((it) => ({ item: it.item, n: it.n, w: it.w, rel: aRedondo((desdeA ? it.sA / it.sB : it.sB / it.sA) * 100) })),
  };
}

// Busca un círculo A > B > C > A entre los pares con base suficiente (con 12 clientes son
// 220 ternas: se miran todas).
function buscarCirculo(N, gana) {
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      if (b === a || !gana(a, b)) continue;
      for (let c = 0; c < N; c++) {
        if (c === a || c === b) continue;
        if (gana(b, c) && gana(c, a)) return [a, b, c];
      }
    }
  }
  return null;
}

const NIVEL = fmtPct(NIVEL_MARGEN * 100);

const cara = {
  id: 'cara',
  titulo: 'Cara a cara entre clientes',
  corto: 'Cara a cara',
  grupo: 'precio',
  orden: 7,
  origen: 'Comparación de a pares con canasta común, la de los índices de precios entre países (ICP del Banco Mundial, Manual del IPC): sólo cuenta lo que los dos compraron, con el mismo peso para los dos. Emparejar por partida es la regla del USDA para valuar fruta (PACA): la misma fruta, en el mismo momento.',
  pregunta: 'Elegidos de a dos: cuando los dos llevaron lo mismo en el mismo momento, ¿quién pagó más y por cuánto?',
  comoSeLee: [
    'Cada casillero pone **cara a cara** al cliente de la fila con el de la columna, sólo en lo que **llevaron los dos**: el mismo producto, en el mismo envase y en el mismo momento (la semana, o lo que se elija arriba).',
    '**+8%** es que el de la fila pagó 8% más que el de la columna por lo mismo; **−7%**, que pagó 7% menos. Verde, pagó más; rojo, pagó menos; cuanto más fuerte, más diferencia.',
    'En cada producto y momento se comparan **los bultos del que llevó menos**: así ninguno pesa más que el otro, y el casillero de enfrente dice lo mismo al revés.',
    'Lo que está **sin precio todavía** no entra en la comparación (sí en los bultos de la tabla).',
    'Casillero **hueco**: no decidir todavía (la diferencia puede ser casualidad, o a uno de los dos le falta precio en más de la mitad de lo que se llevó). **Gris con el número en cursiva**: poca base (menos de '
      + MIN_CELDAS + ' productos-semana en común o menos de ' + MIN_BULTOS_COMPARABLES + ' bultos de cada lado). Un **punto** solo: no llevaron nada en común.',
    'El **margen de error** de cada casillero (en el globito y en la tabla) acierta ' + nivelTxt() + ': si va de un menos a un más, la diferencia puede ser casualidad.',
    'La última columna dice **a cuántos les pagó más** el de la fila, entre los que tiene base suficiente. Arriba quedan los que más pagan.',
    // V1168: completar con los de más volumen es sólo con clientes; con clusters van los elegidos arriba.
    // Nombra los dos valores de «Comparar»: con clusters, el panel antepone «donde dice cliente, leé cluster».
    'Con **Comparar: Clientes**, si no hay dos elegidos se muestran **los ' + CLIENTES_SOLOS + ' de más volumen** (valorizado: cada bulto a lo que valía esa semana), y con más de '
      + MAX_CLIENTES + ' elegidos entran los ' + MAX_CLIENTES + ' de más volumen. Con **Comparar: Clusters** van sólo los clusters elegidos arriba, sin completar con otros (con más de '
      + MAX_CLIENTES + ', los ' + MAX_CLIENTES + ' de más volumen): con uno solo no hay cara a cara.',
    '**Emparejar por partida** es más estricto: sólo compara la misma partida (la misma fruta), en el mismo envase y en el mismo momento.',
    'Un clic en un nombre abre la ficha del cliente.',
    'Con **Comparar: Clusters**, cada casillero pone cara a cara a dos clusters. Los clientes que están en los dos quedan **afuera de las dos puntas** (el globito y la tabla dicen cuántos); si dos clusters tienen los mismos clientes, no hay nada que comparar y el casillero lleva un **=**.',
    'Con **Comparar: Adentro de un cluster**, van cara a cara los clientes de ese cluster; con **Contra: sólo los elegidos**, los elegidos y nadie más.',
  ],
  // «Contra» (base) elige quiénes van en la matriz: con «sólo los del cluster X», los clientes de
  // ese cluster cara a cara entre ellos.
  usa: ['momento', 'base'],
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'emparejar', t: 'Emparejar por', tipo: 'seg', def: 'producto', opciones: [{ v: 'producto', t: 'Producto' }, { v: 'partida', t: 'Partida' }] },
  ],

  analizar(ctx, op = {}) {
    const emparejar = op.emparejar === 'partida' ? 'partida' : 'producto';
    const porUnidades = ctx.unidad === 'clusters';
    const pc = porCliente(ctx);
    const sel = elegir(ctx, pc);
    const claves = sel.lista.map((c) => c.clave);
    const C = emparejar === 'partida' ? celdasPorPartida(ctx) : celdas(ctx, ctx.momento, 'todos');
    // Con clusters, los pares de TODOS los clusters (V1168): los de la matriz se cuentan igual, y los
    // de los sacados sólo suman a la casualidad de la cartera.
    const todos = cruzar(C, conTodos(ctx));
    // La casualidad de la cartera, para el piso del margen: cuánto salta la relación de cada par
    // alrededor de su propio nivel, juntando todos los pares (por semanas y por celdas). Con
    // clusters, la de los pares de clusters con el piso de la de los pares de clientes.
    let disp = dispersion([...todos.values()].map((o) => o.cs));
    if (porUnidades) disp = pisoDeClientes(disp, dispersion([...cruzar(C, ctx.comoClientes()).values()].map((o) => o.cs)));
    // Provisorio: más de la mitad de sus bultos sin precio todavía (la regla de la base).
    const provisorio = (k) => { const c = pc.get(k); return !!c && c.qP > 0 && c.cobPrecio < COBERTURA_MINIMA; };

    // Cada par de la matriz, cerrado: la relación (en el orden fijo), su margen y cuánto creerle.
    const dentro = new Set(claves);
    const cerrados = new Map();
    for (const [key, o] of todos) {
      if (dentro.has(o.a) && dentro.has(o.b)) cerrados.set(key, cerrar(o, disp, provisorio(o.a) || provisorio(o.b)));
    }
    const parDe = (k1, k2) => cerrados.get(k1 < k2 ? k1 + '\u0000' + k2 : k2 + '\u0000' + k1) || null;

    // Cada cliente: a cuántos les pagó más y a cuántos menos, sólo con base suficiente.
    const resumen = new Map(sel.lista.map((c) => [c.clave, {
      clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, qRaro: c.qRaro, vv: c.vv,
      cobPrecio: c.cobPrecio, provisorio: provisorio(c.clave),
      conBase: 0, gana: 0, pierde: 0, firmesGana: 0, firmesPierde: 0, pocas: 0, nadas: 0, _logs: [],
    }]));
    for (let u = 0; u < claves.length; u++) {
      for (let v = u + 1; v < claves.length; v++) {
        const p = parDe(claves[u], claves[v]);
        const A = resumen.get(claves[u]), B = resumen.get(claves[v]);
        if (!p) { A.nadas++; B.nadas++; continue; }
        if (p.pocaBase) { A.pocas++; B.pocas++; continue; }
        const [x, y] = p.a === A.clave ? [A, B] : [B, A];   // x es el «a» del par
        x.conBase++; y.conBase++;
        const dif = aRedondo(p.sA - p.sB, p.sB);   // 0 justo si pagaron lo mismo (V1176)
        if (dif > 0) { x.gana++; y.pierde++; if (p.solido) { x.firmesGana++; y.firmesPierde++; } }
        else if (dif < 0) { y.gana++; x.pierde++; if (p.solido) { y.firmesGana++; x.firmesPierde++; } }
        const l = Math.log(aRedondo(p.sA / p.sB));
        x._logs.push(l); y._logs.push(-l);
      }
    }
    // Para el globito de cada cliente: su índice contra TODOS los demás (el de la matriz y el
    // ranking), así se ve al lado de su cara a cara. Siempre contra todos: el «contra» de
    // arriba no aplica a esta herramienta y puede venir con cualquier cosa.
    const comp = comparables(ctx, ctx.momento, 'todos');
    const lista = [...resumen.values()].map((c) => {
      const { _logs, ...r } = c;
      r.general = comp.get(c.clave) || null;
      // El promedio (geométrico) de sus cara a cara con base: sólo para desempatar el orden.
      r.nivel = _logs.length ? 100 * Math.exp(_logs.reduce((s, x) => s + x, 0) / _logs.length) : null;
      r.motivo = !(c.qP > 0) ? 'Todo sin precio todavía: no se lo puede comparar'
        : c.nadas === claves.length - 1 ? 'No llevó con precio lo mismo que ningún otro de la matriz'
          : !c.conBase ? 'Sin base suficiente con ninguno' : '';
      return r;
    });
    // El orden: primero los que tienen con quién compararse; después, de los que más pagan a
    // los que menos (cuántos le ganó menos cuántos le perdió; el promedio desempata), y por
    // último el volumen.
    const nv = (c) => (c.nivel == null ? -Infinity : c.nivel);
    lista.sort((x, y) => ((y.conBase > 0) - (x.conBase > 0)) || ((y.gana - y.pierde) - (x.gana - x.pierde))
      || (nv(y) - nv(x)) || porVolumen(x, y));
    lista.forEach((c, i) => { c.num = i + 1; });

    // Con clusters, cada par sabe cuántos clientes están en los dos (quedaron afuera de las dos
    // puntas) y si a alguna punta no le quedó nadie: «mismos» si los dos tienen los mismos
    // clientes, 'i' o 'j' si todos los de ese están también en el otro.
    // Se cuentan los clientes CON REMITOS en lo que se mira: uno dado de alta en el cluster que no
    // vendió en estas fechas no quedó afuera de nada, y un cluster cuyos clientes con remitos están
    // todos en el otro se quedó sin nada aunque tenga otro sin ventas (revisión V1166).
    const conRemitos = new Set(ctx.filas.map((r) => r.clave));
    const conR = (u) => [...ctx.miembros(u)].filter((k) => conRemitos.has(k)).length;
    const compartido = (i, j) => {
      if (!porUnidades) return null;
      const fuera = [...ctx.comparten(lista[i].clave, lista[j].clave)].filter((k) => conRemitos.has(k));
      const ni = conR(lista[i].clave), nj = conR(lista[j].clave);
      const n = fuera.length;
      return { comparten: n, vacio: n && n === ni && n === nj ? 'mismos' : n && n === ni ? 'i' : n && n === nj ? 'j' : null };
    };
    // Los pares, en el orden en que se dibujan (i antes que j), cada uno visto desde los dos.
    const pares = [];
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const p = parDe(lista[i].clave, lista[j].clave);
        const sh = compartido(i, j);
        if (!p) {
          pares.push({ i, j, comun: false, n: 0, w: 0, rel: null, relInv: null, ic: null, icInv: null, pocaBase: false, firme: false, provisorio: false, solido: false, items: [], ...sh });
          continue;
        }
        const desdeA = p.a === lista[i].clave;
        const ida = visto(p, desdeA), vuelta = visto(p, !desdeA);
        pares.push({
          i, j, comun: true, n: p.n, w: p.w, rel: ida.rel, relInv: vuelta.rel, ic: ida.ic, icInv: vuelta.ic,
          pocaBase: p.pocaBase, firme: p.firme, provisorio: p.provisorio, solido: p.solido,
          items: ida.items.map((it, k) => ({ ...it, relInv: vuelta.items[k].rel })), ...sh,
        });
      }
    }

    // El par más desparejo con base firme (la distancia se mide en escala logarítmica, igual
    // de los dos lados), contado desde el que pagó más.
    let desparejo = null;
    for (const p of pares) {
      if (!p.solido) continue;
      const d = Math.abs(Math.log(p.rel / 100));
      if (!desparejo || d > desparejo.d) {
        desparejo = p.rel >= 100
          ? { d, mas: p.i, menos: p.j, rel: p.rel, n: p.n, w: p.w }
          : { d, mas: p.j, menos: p.i, rel: p.relInv, n: p.n, w: p.w };
        if (p.comparten) desparejo.comparten = p.comparten;
      }
    }
    // ¿Hay un círculo A > B > C > A entre los pares con base suficiente?
    const M = new Map(pares.map((p) => [p.i * lista.length + p.j, p]));
    const gana = (a, b) => {
      const p = a < b ? M.get(a * lista.length + b) : M.get(b * lista.length + a);
      if (!p || !p.comun || p.pocaBase) return false;
      return a < b ? p.rel > 100 : p.relInv > 100;
    };
    const circulo = buscarCirculo(lista.length, gana);

    // Lo que queda afuera, con su motivo.
    const afuera = sel.recortados.map((c) => ({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP,
      motivo: 'Elegido, pero la matriz muestra hasta ' + MAX_CLIENTES + ': entran los de más volumen' }))
      .concat(sel.sinFilas.map((k) => ({ clave: k, nombre: ctx.nombre(k), q: 0, qP: 0,
        motivo: 'Sin remitos en lo que se está mirando (fechas, familia o producto)' })));

    // Por partida: los bultos con precio de los de la matriz que no traen número de partida.
    let sinPartida = 0;
    if (emparejar === 'partida') {
      // Cada renglón una vez, aunque su cliente esté en dos clusters de la matriz.
      for (const r of ctx.filas) if (r.conPrecio && !r.partida && ctx.unidadesDe(r.clave).some((u) => dentro.has(u))) sinPartida += r.q;
    }

    let conPrecio = 0;
    for (const c of pc.values()) if (c.qP > 0) conPrecio++;
    // Los clusters sacados arriba que tienen remitos en lo que se mira (V1168): con alguno de ésos,
    // si en la matriz no quedan dos, la salida es elegir más arriba. Uno sin remitos no la da.
    const sacados = porUnidades
      ? (ctx.sacados || []).filter((u) => [...ctx.miembros(u)].some((k) => conRemitos.has(k))).length : 0;
    // Los clientes que están en más de un cluster de la matriz (para el aviso).
    let enVarios = 0;
    if (porUnidades) {
      const cuenta = new Map();
      const conRemitos = new Set(ctx.filas.map((r) => r.clave));
      for (const k of claves) for (const m of ctx.miembros(k)) if (conRemitos.has(m)) cuenta.set(m, (cuenta.get(m) || 0) + 1);
      for (const n of cuenta.values()) if (n > 1) enVarios++;
    }
    return {
      momento: ctx.momento, emparejar, unidad: unidadDe(ctx.momento, emparejar),
      modo: sel.modo, nElegidos: (ctx.seguidos || []).length,
      hayFilas: ctx.filas.length > 0, nClientes: pc.size, conPrecio,
      clientes: lista, pares, afuera, desparejo, circulo, sinPartida,
      quien: quienDe(ctx, sel, sacados), enVarios,
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    if (!d.hayFilas) {
      return sinDatos('No hay remitos para comparar', 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    }
    const u = d.unidad;
    const q = d.quien || QUIEN_CLIENTES;
    const N = d.clientes.length;
    const avisos = armarAvisos(d);
    const tabla = armarTabla(d, ancho);
    const conP = d.clientes.filter((c) => c.qP > 0).length;
    if (N < 2 || conP < 2) {
      const elegidos = d.modo === 'elegidos';
      let titulo = conP === 0 ? 'No hay precios para comparar' : 'Hace falta más de un ' + q.uno;
      // De quiénes se habla: los elegidos, los del cluster de «Contra» o los clusters elegidos.
      const deQuienes = q.cluster ? 'de los clientes del cluster «' + q.cluster + '»' : 'de los ' + q.varios + ' elegidos';
      let textoVacio = conP === 0
        ? 'Todo lo ' + (elegidos ? deQuienes : 'que se está mirando') + ' está sin precio todavía (consignación sin liquidar): cuenta en el volumen, pero no hay precios para poner cara a cara. Probá con otras fechas'
          + (elegidos ? ' o con otros ' + q.varios + '.' : '.')
        : elegidos
          ? 'De los ' + q.varios + ' elegidos, uno solo tiene precio en lo que se está mirando, y hacen falta dos para ponerlos cara a cara.'
          : 'En lo que se está mirando hay un solo ' + q.uno + ' con precio, y hacen falta dos para ponerlos cara a cara. Probá con otras fechas u otra familia.';
      // «Sólo los del cluster X»: el cluster necesita dos clientes con remitos (con precio).
      // Con menos de dos para poner en la matriz, eso es lo que falta (antes que el precio).
      if (N < 2 && (q.cluster || q.clusters || q.restringida)) titulo = 'Hace falta más de un ' + q.uno;
      if (q.cluster && N < 2) textoVacio = 'El cluster «' + q.cluster + '» necesita al menos dos clientes con remitos en lo que se está mirando para ponerlos cara a cara.';
      else if (q.cluster && conP > 0) textoVacio = 'El cluster «' + q.cluster + '» necesita al menos dos clientes con remitos con precio en lo que se está mirando para ponerlos cara a cara.';
      else if (q.clusters && N < 2) {
        // Con clusters van sólo los elegidos arriba (V1168), con cualquier «Contra»: el cara a cara
        // nunca es contra los de afuera, así que «Contra: todos» no lo arregla. Si arriba se sacó
        // alguno con remitos que alcance para dos, la salida es elegir más; si no, de verdad no hay
        // dos con remitos en lo que se mira.
        const salida = N + (q.sacados || 0) < 2 ? '.'
          : (d.nElegidos || 0) < 2 ? ': elegí arriba al menos dos.'
            : N === 1 ? ': elegí arriba otro que tenga remitos.' : ': elegí arriba dos que tengan remitos.';
        textoVacio = 'Hacen falta al menos dos clusters con remitos en lo que se está mirando para ponerlos cara a cara' + salida;
      } else if (q.restringida && N < 2) textoVacio = 'Con «Contra: sólo los elegidos» van cara a cara sólo los ' + q.varios + ' elegidos, y hacen falta al menos dos con remitos en lo que se está mirando: elegí arriba al menos dos.';
      return resultado({ vacio: { titulo, texto: textoVacio }, tabla, avisos });
    }
    if (!d.pares.some((p) => p.comun)) {
      // Con clusters: si a todos los pares no les quedó nada de un lado (comparten todos sus
      // clientes), no es que no coincidieron: no hay nada que comparar.
      if (d.pares.every((p) => p.vacio)) {
        const mismos = d.pares.every((p) => p.vacio === 'mismos');
        return resultado({
          vacio: { titulo: 'No queda nada que poner cara a cara',
            texto: (mismos ? (N === 2 ? 'Los dos clusters tienen' : 'Estos clusters tienen') + ' los mismos clientes'
              : 'Los clientes de un cluster están todos también en el otro')
              + ': los clientes que están en los dos quedan afuera de las dos puntas, y no queda nada que comparar.' },
          tabla, avisos,
        });
      }
      return resultado({
        vacio: { titulo: 'No llevaron lo mismo en el mismo momento',
          texto: 'Ninguno de estos ' + q.varios + ' llevó con precio ' + (d.emparejar === 'partida' ? 'la misma partida' : 'el mismo producto') + ' que otro'
            + (u.cuando ? ' ' + u.cuando : '') + '. ' + probarCon(d) },
        tabla, avisos,
      });
    }

    const nom = (i) => d.clientes[i].nombre;

    // ── LAS MEDIDAS ──
    // Los nombres a la izquierda, la matriz, y la columna «paga más que» a la derecha. Todo se
    // mide con anchoTexto (la letra del panel). Primero los nombres toman su ancho (hasta un
    // cuarto o un tercio de la pantalla) y los casilleros el resto, de 20 a 92 px (120 si son 4
    // clientes o menos: entra el nombre arriba). Si así el número no entra en el casillero ni en
    // su tamaño más chico, los nombres se achican (hasta 4 letras, recortados con «…»); y si ni
    // así, la fila va sólo con su N°: el número de cada cliente lo identifica igual, y el nombre
    // completo está en el globito y en la tabla. Si ni sin nombres entra el número, no va en
    // ningún casillero (y se dice abajo).
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const angosto = W < 600;
    const PAD = angosto ? 2 : 4;
    const GAP = angosto ? 3 : 10;
    const tamNom = angosto ? 11 : 11.5;
    const tamR = angosto ? 10.5 : 11.5;
    const textoR = (c) => (c.conBase ? c.gana + ' de ' + c.conBase : '—');
    const numW = Math.ceil(anchoTexto(String(N), 11));
    const Rw = angosto ? Math.ceil(Math.max(anchoTexto('más que', 10), ...d.clientes.map((c) => anchoTexto(textoR(c), tamR)))) + 2 : 92;
    const sobra = W - 2 * PAD - GAP - Rw;            // para los nombres y los casilleros
    const areaDe = (lw) => lw - numW - 7;           // el nombre va 4 px después del N° y 3 px antes de la matriz
    const nombreMax = Math.max(...d.clientes.map((c) => anchoTexto(c.nombre, tamNom)));
    const nombreMin = Math.max(...d.clientes.map((c) => anchoTexto(c.nombre.length > 4 ? c.nombre.slice(0, 4).trimEnd() + '…' : c.nombre, tamNom)));
    // El número de los casilleros, PAREJO en toda la matriz: con % si entran todos; si no, sin %;
    // si no, más chico. Mezclar casilleros con número y sin número se leería como que faltan datos.
    const numeros = d.pares.filter((p) => p.comun).flatMap((p) => [dif(p.rel), dif(p.relInv)]);
    const FORMATOS = [{ pct: true, tam: 12, min: 44 }, { pct: true, tam: 11 }, { pct: false, tam: 10 }, { pct: false, tam: 8.5 }];
    const enFormato = (t, f) => (f.pct ? t : t.replace('%', ''));
    const pide = FORMATOS.map((f) => Math.max(f.min || 0, Math.ceil(Math.max(...numeros.map((t) => anchoTexto(enFormato(t, f), f.tam))) + 4)));
    const formatoPara = (c) => FORMATOS.find((_, k) => c >= pide[k]) || null;
    const MIN_CW = 20;
    const tope = N <= 4 ? 120 : 92;
    const cwCon = (lw) => Math.min(tope, Math.floor((sobra - lw) / N));
    let Lw = Math.min(Math.round(W * (angosto ? 0.34 : 0.26)), Math.ceil(numW + 7 + nombreMax), 250);
    let cw = cwCon(Lw);
    if (cw < MIN_CW || !formatoPara(cw)) {
      const cwNum = Math.max(MIN_CW, pide[pide.length - 1]);     // lo que pide el número más chico
      const lwNombres = sobra - N * cwNum;
      if (areaDe(lwNombres) >= nombreMin) Lw = Math.min(Lw, lwNombres);
      else if (cwCon(numW + 4) >= cwNum) Lw = numW + 4;           // sin nombres, pero con números
      else Lw = Math.max(numW + 4, Math.min(Lw, sobra - N * MIN_CW));   // sin números: que el color se vea
      cw = cwCon(Lw);
    }
    const conNombres = areaDe(Lw) >= nombreMin;
    if (!conNombres) Lw = numW + 4;
    cw = Math.max(8, cwCon(Lw));
    const formato = formatoPara(cw);
    const sinNumeros = !formato;
    // El hueco lleva el borde de 2 px adentro del casillero, y eso le saca 2 px al número. Si con
    // ese borde el número más ancho quedaría a menos de 1 px de tocarlo (pasa en los casilleros
    // chicos de un teléfono), el borde va de 1 px y pegado al del casillero: el número tiene el
    // mismo lugar que en uno lleno.
    const anchoNum = formato ? Math.max(...numeros.map((t) => anchoTexto(enFormato(t, formato), formato.tam))) : 0;
    const bordeFino = !!formato && cw - anchoNum < 8;
    const ch = Math.max(22, Math.min(40, Math.round(cw * 0.56)));
    const xM = PAD + Lw;                    // donde empieza la matriz
    const xR = xM + N * cw + GAP;           // la columna de la derecha
    const Wc = Math.ceil(xR + Rw + PAD);    // el ancho que de verdad se usa (≤ W)

    const conNombreArriba = cw >= 58;
    const yCab = 24;
    const Hh = conNombreArriba ? 36 : angosto ? 28 : 20;
    const yM = yCab + Hh + 4;
    const H = Math.ceil(yM + N * ch + 8);

    let s = '';
    // El rótulo de arriba: el más largo que entre.
    const rotulos = ['Cada casillero: cuánto pagó el de la fila contra el de la columna, en lo que llevaron los dos',
      'Cuánto pagó el de la fila contra el de la columna', 'Fila contra columna'];
    const rotulo = rotulos.find((t) => anchoTexto(t, 11) <= Wc - 2 * PAD) || rotulos[rotulos.length - 1];
    s += texto(PAD, 14, rotulo, { tam: 11, color: COLOR.tinta2, peso: 600 });

    // Los globitos de cada cliente: lo de siempre (tipCliente) más su cara a cara.
    const tipDe = (c) => {
      const o = c.general;
      const extra = ['Cara a cara (N° ' + c.num + '): ' + (c.conBase
        ? 'pagó más que ' + c.gana + ' de los ' + c.conBase + ' con base suficiente (firme en ' + c.firmesGana + ') y menos que ' + c.pierde + ' (firme en ' + c.firmesPierde + ')'
        : 'sin base suficiente con ninguno')];
      if (c.pocas || c.nadas) {
        extra.push([c.pocas ? 'poca base con ' + c.pocas : '', c.nadas ? 'nada en común con ' + c.nadas : ''].filter(Boolean).join(' · '));
      }
      if (c.motivo) extra.push(c.motivo);
      return tipCliente(o ? { ...o, nombre: c.nombre } : { nombre: c.nombre, q: c.q, qP: c.qP }, extra);
    };

    // ── LAS COLUMNAS: el número (y el nombre si entra) ──
    for (let j = 0; j < N; j++) {
      const c = d.clientes[j];
      const x = xM + j * cw;
      let g = texto(x + cw / 2, yCab + 12, String(c.num), { tam: 11, color: COLOR.tinta, ancla: 'middle', peso: 700 });
      if (conNombreArriba) g += texto(x + cw / 2, yCab + 26, cortarTexto(c.nombre, cw - 6, 10), { tam: 10, color: COLOR.tinta2, ancla: 'middle' });
      s += '<g class="cpr-m" data-tip="' + escTip(tipDe(c)) + '" data-clave="' + esc(c.clave) + '">'
        + '<rect x="' + r1(x) + '" y="' + yCab + '" width="' + r1(cw) + '" height="' + Hh + '" fill="transparent" class="cpr-hit"/>' + g + '</g>';
    }
    // La cabecera de la columna de la derecha.
    if (angosto) {
      s += texto(xR + Rw / 2, yCab + 11, 'Paga', { tam: 10, color: COLOR.tinta2, ancla: 'middle', peso: 600 })
        + texto(xR + Rw / 2, yCab + 23, 'más que', { tam: 10, color: COLOR.tinta2, ancla: 'middle', peso: 600 });
    } else {
      s += texto(xR + Rw / 2, yCab + 12, 'Paga más que', { tam: 11, color: COLOR.tinta2, ancla: 'middle', peso: 600 });
    }

    // ── LAS FILAS ──
    const numeroEn = (rel) => (formato ? { t: enFormato(dif(rel), formato), tam: formato.tam } : null);
    const verPar = (i, j) => {
      const p = i < j ? d.pares.find((x) => x.i === i && x.j === j) : d.pares.find((x) => x.i === j && x.j === i);
      if (!p || !p.comun) return { p, rel: null, ic: null, items: [] };
      const ida = i < j;
      return {
        p, rel: ida ? p.rel : p.relInv, ic: ida ? p.ic : p.icInv,
        items: p.items.map((it) => ({ item: it.item, n: it.n, w: it.w, rel: ida ? it.rel : it.relInv })),
      };
    };
    for (let i = 0; i < N; i++) {
      const c = d.clientes[i];
      const y = yM + i * ch;
      // El nombre (con su número), que abre la ficha.
      s += '<g class="cpr-m" data-tip="' + escTip(tipDe(c)) + '" data-clave="' + esc(c.clave) + '">'
        + '<rect x="' + PAD + '" y="' + r1(y) + '" width="' + r1(Lw - 2) + '" height="' + ch + '" fill="transparent" class="cpr-hit"/>'
        + texto(PAD + numW, y + ch / 2 + 4, String(c.num), { tam: 11, color: conNombres ? COLOR.tinta2 : COLOR.tinta, ancla: 'end', peso: 700 })
        + (conNombres ? texto(PAD + numW + 4, y + ch / 2 + 4, cortarTexto(c.nombre, areaDe(Lw), tamNom), { tam: tamNom, color: COLOR.tinta }) : '') + '</g>';

      for (let j = 0; j < N; j++) {
        const x = xM + j * cw;
        if (i === j) {
          // La diagonal: el cliente contra sí mismo no se compara.
          s += '<line x1="' + r1(x + 4) + '" y1="' + r1(y + ch - 4) + '" x2="' + r1(x + cw - 4) + '" y2="' + r1(y + 4) + '" stroke="' + COLOR.grilla + '" stroke-width="1"/>';
          continue;
        }
        const v = verPar(i, j);
        const p = v.p;
        const rect = (fill) => '<rect x="' + r1(x + 1) + '" y="' + r1(y + 1) + '" width="' + r1(cw - 2) + '" height="' + r1(ch - 2) + '" fill="' + fill + '"/>';
        const cx = x + cw / 2;
        let cuerpo, tip;
        if (!p || !p.comun) {
          // «=»: dos clusters con los mismos clientes (no hay nada que comparar); «·»: nada en común.
          cuerpo = rect('#fafafa') + texto(cx, y + ch / 2 + 4, p && p.vacio === 'mismos' ? '=' : '·', { tam: 13, color: COLOR.tinta2, ancla: 'middle', peso: 700 });
          tip = fraseNada(c, d.clientes[j], d, p);
        } else {
          const num = numeroEn(v.rel);
          const fill = colorDesvio(desvioSimetrico(v.rel));
          if (p.pocaBase) {
            cuerpo = rect('#efefef');
            if (num) cuerpo += texto(cx, y + ch / 2 + num.tam * 0.36, num.t, { tam: num.tam, color: COLOR.tinta2, ancla: 'middle', cursiva: true });
          } else if (!p.firme || p.provisorio) {
            // Hueco: el borde del color, adentro blanco (el «hueco = no decidir» de todas). El color
            // del «igual» (menos de medio punto de diferencia) no se ve contra el blanco: ese borde
            // va gris, el mismo que le pone el panel en la leyenda a un color muy claro.
            const [ins, trazo] = bordeFino ? [1.5, 1] : [2, 2];
            const borde = fill === colorDesvio(100) ? BORDE_IGUAL : fill;
            cuerpo = '<rect x="' + r1(x + ins) + '" y="' + r1(y + ins) + '" width="' + r1(cw - 2 * ins) + '" height="' + r1(ch - 2 * ins) + '" fill="#fff" stroke="' + borde + '" stroke-width="' + trazo + '"/>';
            if (num) cuerpo += texto(cx, y + ch / 2 + num.tam * 0.36, num.t, { tam: num.tam, color: COLOR.tinta, ancla: 'middle' });
          } else {
            cuerpo = rect(fill);
            if (num) cuerpo += texto(cx, y + ch / 2 + num.tam * 0.36, num.t, { tam: num.tam, color: COLOR.tinta, ancla: 'middle', peso: 600 });
          }
          tip = tipPar(c, d.clientes[j], v, p, d);
        }
        s += '<g class="cpr-m" style="cursor:default" data-tip="' + escTip(tip) + '">' + cuerpo + '</g>';
      }

      // La columna de la derecha: a cuántos les pagó más (con base suficiente).
      const tipR = c.nombre + '\n' + (c.conBase
        ? 'Pagó más que ' + c.gana + ' de los ' + c.conBase + ' ' + q.varios + ' con los que tiene base suficiente (firme en ' + c.firmesGana + '), y menos que ' + c.pierde + ' (firme en ' + c.firmesPierde + ').'
        : 'No tiene base suficiente con ninguno de la matriz.')
        + (c.pocas ? '\nCon ' + c.pocas + ' más hay poca base' : '') + (c.nadas ? '\nCon ' + c.nadas + ' no llevó nada en común' : '');
      s += '<g class="cpr-m" data-tip="' + escTip(tipR) + '" data-clave="' + esc(c.clave) + '">'
        + '<rect x="' + r1(xR) + '" y="' + r1(y) + '" width="' + Rw + '" height="' + ch + '" fill="transparent" class="cpr-hit"/>'
        + texto(xR + Rw / 2, y + ch / 2 + 4, textoR(c), { tam: tamR, color: c.conBase ? COLOR.tinta : COLOR.tinta2, ancla: 'middle', peso: c.conBase ? 600 : 400 }) + '</g>';
    }

    const svg = svgDoc({ ancho: Wc, alto: H, titulo: 'Cara a cara entre ' + N + ' ' + q.varios,
      desc: 'Cada casillero: cuánto pagó el ' + q.uno + ' de la fila contra el de la columna, en lo que llevaron los dos.', cuerpo: s });

    // ── LAS FICHAS DE ARRIBA ──
    const nPares = d.pares.length;
    const conBase = d.pares.filter((p) => p.comun && !p.pocaBase).length;
    const poca = d.pares.filter((p) => p.comun && p.pocaBase).length;
    const iguales = d.pares.filter((p) => !p.comun && p.vacio === 'mismos').length;
    const nada = d.pares.filter((p) => !p.comun).length - iguales;
    const firmes = d.pares.filter((p) => p.solido).length;
    const firmesProv = d.pares.filter((p) => p.comun && !p.pocaBase && p.firme && p.provisorio).length;
    const des = d.desparejo;
    // Quiénes van en la matriz: los elegidos arriba, los del cluster de «Contra» o los clusters elegidos.
    const quienesSon = q.cluster ? 'los del cluster «' + q.cluster + '»' : q.clusters ? 'los clusters elegidos' : 'los elegidos arriba';
    const kpis = [
      kpi(q.Varios + ' cara a cara', fmtNum(N), d.modo === 'elegidos' ? quienesSon : d.modo === 'uno' ? 'el elegido y los ' + (N - 1) + ' de más volumen' : 'los ' + N + ' de más volumen'),
      kpi('Pares con base', conBase + ' de ' + nPares, [poca ? poca + ' con poca base' : '', nada ? nada + ' sin nada en común' : '',
        iguales ? iguales + ' con los mismos clientes' : ''].filter(Boolean).join(' · ') || 'todos se pueden comparar'),
      kpi('Diferencias firmes', fmtNum(firmes) + (firmes === 1 ? ' par' : ' pares'), firmes ? 'que no son casualidad' : firmesProv ? 'todavía ninguna: falta precio' : 'todavía ninguna'),
      kpi('El par más desparejo', des ? dif(des.rel) : '—',
        des ? corto(nom(des.mas), 18) + ' sobre ' + corto(nom(des.menos), 18) : 'ninguno con diferencia firme', des ? 'mas' : ''),
    ];

    // ── LO QUE DICE ──
    const notas = [];
    if (des) notas.push('**El par más desparejo con base firme:** ' + frase(nom(des.mas), nom(des.menos), des.rel, des.n, des.w, d)
      + (des.comparten ? ' ' + compartenTxt(des.comparten) : ''));
    else if (firmesProv) {
      notas.push('Ningún par tiene todavía una diferencia **firme** que no dependa de lo que falta liquidar: ' + (firmesProv === 1 ? 'el que la tiene es provisorio' : 'los ' + firmesProv + ' que la tienen son provisorios')
        + ' (a uno de los dos le falta precio en más de la mitad de lo que se llevó).');
    } else notas.push('Ningún par tiene todavía una diferencia **firme** (que no pueda ser casualidad). ' + seAfirma(d));
    const todos = d.clientes.filter((c) => c.conBase >= 2 && c.gana === c.conBase);
    // Si lo que se dice depende de un provisorio (él, o uno de con quienes tiene base suficiente),
    // se dice al lado: lo que falta liquidar puede cambiarlo.
    const ojoProv = (cs) => {
      const idx = new Set(cs.map((c) => d.clientes.indexOf(c)));
      const ps = new Set();
      for (const p of d.pares) {
        if (!p.comun || p.pocaBase || !(idx.has(p.i) || idx.has(p.j))) continue;
        for (const k of [p.i, p.j]) if (d.clientes[k].provisorio) ps.add(d.clientes[k]);
      }
      if (!ps.size) return '';
      return ' Provisorio: ' + (ps.size === 1 ? faltaPrecio([...ps]) : listaNombres([...ps].map((c) => c.nombre), 3) + ' tienen más de la mitad sin precio todavía') + '.';
    };
    if (todos.length) notas.push(listaNombres(todos.map((c) => c.nombre), 2) + (todos.length === 1 ? ' pagó' : ' pagaron') + ' más que todos los demás con los que hay base suficiente.' + ojoProv(todos));
    const nadie = d.clientes.filter((c) => c.conBase >= 2 && c.pierde === c.conBase);
    if (nadie.length) notas.push(listaNombres(nadie.map((c) => c.nombre), 2) + (nadie.length === 1 ? ' pagó' : ' pagaron') + ' menos que todos los demás con los que hay base suficiente.' + ojoProv(nadie));
    if (d.circulo) {
      const [a, b, c] = d.circulo.map(nom);
      notas.push('**Ojo, no se encadenan:** ' + a + ' pagó más que ' + b + ', ' + b + ' más que ' + c + ' y ' + c + ' más que ' + conPunto(a)
        + ' Cada casillero mide sólo lo que esos dos llevaron en común, y eso cambia de un par a otro.');
    }
    if (!conNombres) notas.push('Con la pantalla angosta cada fila va con su N° y sin el nombre: el nombre está en el globito y en la tabla («Cada ' + q.uno + '»).');
    if (sinNumeros) notas.push('Con la pantalla angosta los números no entran en los casilleros: están en el globito y en la tabla.');

    const leyenda = [
      { color: colorDesvio(116), t: 'La fila pagó más que la columna' },
      { color: colorDesvio(84), t: 'Pagó menos (más fuerte, más diferencia)' },
      { color: COLOR.tinta2, hueco: true, t: 'Hueco: no decidir todavía (casualidad o falta precio)' },
      { color: '#efefef', t: 'Gris, en cursiva: poca base' },
      { color: '#fafafa', t: '· nada en común' },
    ];
    if (iguales) leyenda.push({ color: '#fafafa', t: '= los mismos clientes' });
    return resultado({ svg, alto: H, kpis, tabla, avisos, notas, leyenda });
  },
};

const r1 = (v) => Math.round(v * 10) / 10;
// El borde de un hueco sin diferencia (el color del «igual» no se ve contra el blanco): el gris con
// que el panel bordea en la leyenda un color muy claro (cprLeyClaro).
const BORDE_IGUAL = '#cbd5e1';

// Qué probar cuando no hay con qué comparar: nunca lo que ya está elegido.
function probarCon(d) {
  if (d.emparejar === 'partida') return 'Probá emparejar por producto, o con más fechas.';
  return d.momento === 'dia' || d.momento === 'semana' ? 'Probá con «el mismo mes» o con más fechas.' : 'Probá con más fechas.';
}
function seAfirma(d) {
  if (d.emparejar === 'partida') return 'Por partida hay menos en común: emparejando por producto, o con más fechas, la comparación se afirma.';
  return d.momento === 'dia' || d.momento === 'semana' ? 'Con más fechas, o con «el mismo mes», la comparación se afirma.' : 'Con más fechas la comparación se afirma.';
}

// Cierra una oración que termina en un nombre: «AGRO JP S.A.S.» no lleva otro punto.
const conPunto = (s) => (/[.!?…]$/.test(s) ? s : s + '.');

// «A, B y C», y si son más, «A, B y 3 más».
function listaNombres(ns, max = 3) {
  if (ns.length <= max) return ns.length > 1 ? ns.slice(0, -1).join(', ') + ' y ' + ns[ns.length - 1] : (ns[0] || '');
  return ns.slice(0, max).join(', ') + ' y ' + (ns.length - max) + ' más';
}

// La frase de un par, la misma en el globito, las notas y la tabla.
function frase(nA, nB, rel, n, w, d) {
  const x = rel - 100;
  const cuanto = Math.abs(x) < 0.05 ? 'pagó lo mismo que' : 'pagó ' + fmtPct(Math.abs(x), 1) + (x > 0 ? ' más' : ' menos') + ' que';
  return nA + ' ' + cuanto + ' ' + nB + ' en ' + cuantas(n, d.unidad) + ' que llevaron los dos'
    + (d.emparejar === 'partida' && d.unidad.cuando ? ' ' + d.unidad.cuando : '') + ' (' + fmtNum(w) + ' bultos de cada lado).';
}
// p: el par (con clusters trae cuántos clientes comparten y si a una punta no le quedó nadie).
function fraseNada(A, B, d, p = null) {
  if (p && p.vacio === 'mismos') {
    return A.nombre + ' y ' + B.nombre + ' tienen los mismos clientes: ' + compartenTxt(p.comparten) + ' No queda nada que poner cara a cara.';
  }
  if (p && p.vacio) {
    const X = d.clientes[p.vacio === 'i' ? p.i : p.j], Y = X === A ? B : A;
    return 'Todos los clientes de ' + X.nombre + ' están también en ' + Y.nombre + ': ' + compartenTxt(p.comparten) + ' No queda nada de ' + X.nombre + ' para poner cara a cara.';
  }
  const extra = p && p.comparten ? ' ' + compartenTxt(p.comparten) : '';
  if (!(A.qP > 0)) return A.nombre + ' tiene todo sin precio todavía: no se lo puede comparar.' + extra;
  if (!(B.qP > 0)) return B.nombre + ' tiene todo sin precio todavía: no se lo puede comparar.' + extra;
  return A.nombre + ' y ' + B.nombre + ' no llevaron con precio ' + (d.emparejar === 'partida' ? 'ninguna partida' : 'ningún producto') + ' en común'
    + (d.unidad.cuando ? ' ' + d.unidad.cuando : '') + '.' + extra;
}
// Cara a cara entre dos clusters: los clientes que están en los dos quedan afuera de las dos puntas.
function compartenTxt(n) {
  return n === 1 ? '1 cliente está en los dos y quedó afuera de las dos puntas.' : fmtNum(n) + ' clientes están en los dos y quedaron afuera de las dos puntas.';
}
// Quiénes se ponen cara a cara: clientes o clusters, y qué se eligió en «Contra».
const may = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// sacados: cuántos clusters sacados arriba tienen remitos en lo que se mira (V1168; con clientes, 0).
function quienDe(ctx, sel, sacados = 0) {
  const uno = ctx.unidadTxt ? ctx.unidadTxt(1) : 'cliente', varios = ctx.unidadTxt ? ctx.unidadTxt(2) : 'clientes';
  return { uno, varios, Uno: may(uno), Varios: may(varios), clusters: ctx.unidad === 'clusters',
    cluster: ctx.baseCluster ? ctx.baseCluster.nombre : null, restringida: !!ctx.baseRestringida,
    conFilas: sel.lista.length + sel.recortados.length, sacados };
}
const QUIEN_CLIENTES = { uno: 'cliente', varios: 'clientes', Uno: 'Cliente', Varios: 'Clientes', clusters: false, cluster: null, restringida: false, conFilas: 0, sacados: 0 };
// «el 62% de lo de A y el 55% de lo de B todavía no tienen precio».
function faltaPrecio(cs) {
  const ps = cs.filter((c) => c.provisorio);
  return ps.map((c) => 'el ' + fmtPct((1 - c.cobPrecio) * 100) + ' de lo de ' + c.nombre).join(' y ')
    + (ps.length === 1 ? ' todavía no tiene precio' : ' todavía no tienen precio');
}
// Una diferencia con su signo, y el menos de verdad (−), igual en el casillero, el globito y la tabla.
const dif = (rel, dec = 0) => fmtPct(rel - 100, dec, true).replace('-', '−');
const MAX_PRODUCTOS_TIP = 3;
function lineaProducto(it, d) {
  const paso = d.unidad.paso;
  return itemTxt(it.item) + ': ' + dif(it.rel, 1) + (paso ? ' (' + fmtNum(it.n) + ' ' + (it.n === 1 ? paso[0] : paso[1]) + ')' : '');
}
function tipPar(A, B, v, p, d) {
  const l = [frase(A.nombre, B.nombre, v.rel, p.n, p.w, d)];
  if (p.comparten) l.push(compartenTxt(p.comparten));
  if (v.ic) l.push('Margen de error: entre ' + dif(v.ic.lo, 1) + ' y ' + dif(v.ic.hi, 1));
  if (v.items.length) {
    l.push('Producto por producto:');
    for (const it of v.items.slice(0, MAX_PRODUCTOS_TIP)) l.push('· ' + lineaProducto(it, d));
    if (v.items.length > MAX_PRODUCTOS_TIP) l.push('· y ' + (v.items.length - MAX_PRODUCTOS_TIP) + ' productos más (en la tabla)');
  }
  if (p.pocaBase) l.push('⚠ Poca base: tomarlo con pinzas');
  else {
    if (p.provisorio) l.push('⚠ Provisorio: ' + faltaPrecio([A, B]) + ', y lo que falta liquidar puede cambiarlo');
    if (!p.firme) l.push('La diferencia todavía puede ser casualidad');
    else if (!p.provisorio) l.push('Diferencia firme');
  }
  return l.join('\n');
}

// ── LOS AVISOS ──────────────────────────────────────────────────────────────────────
// El de comparar por mes o por período lo pone el catálogo (AVISO_MOMENTO), igual que en todas.
function armarAvisos(d) {
  const avisos = [];
  const N = d.clientes.length;
  const q = d.quien || QUIEN_CLIENTES;
  if (d.modo === 'volumen' && N >= 2) {
    avisos.push('No hay dos ' + q.varios + ' elegidos: se muestran **los ' + N + ' de más volumen** que tienen algo con precio (el volumen, valorizado: cada bulto a lo que valía esa semana). Elegí arriba los que quieras poner cara a cara (de 2 a ' + MAX_CLIENTES + ').');
  }
  if (d.modo === 'uno' && N >= 2) {
    avisos.push('Hay un solo ' + q.uno + ' elegido: va cara a cara con **los ' + (N - 1) + ' de más volumen** (valorizado). Elegí arriba los que quieras (de 2 a ' + MAX_CLIENTES + ').');
  }
  const rec = d.afuera.filter((a) => a.q > 0);
  if (rec.length) {
    avisos.push((q.cluster ? 'El cluster «' + q.cluster + '» tiene ' + q.conFilas + ' clientes con remitos'
      : q.clusters ? 'Hay ' + d.nElegidos + ' clusters elegidos' : 'Elegiste ' + d.nElegidos + ' clientes') + ' y la matriz muestra hasta ' + MAX_CLIENTES + ': entran los ' + MAX_CLIENTES + ' de más volumen y **'
      + rec.length + (rec.length === 1 ? ' queda afuera' : ' quedan afuera') + '** (en la tabla).');
  }
  const sin = d.afuera.filter((a) => !(a.q > 0));
  if (sin.length) {
    avisos.push(listaNombres(sin.map((a) => a.nombre), 3) + (sin.length === 1 ? ' no tiene' : ' no tienen') + ' remitos en lo que se está mirando: '
      + (sin.length === 1 ? 'no entra' : 'no entran') + ' en la matriz (en la tabla).');
  }
  const prov = d.clientes.filter((c) => c.provisorio);
  if (prov.length && N >= 2) {
    avisos.push(listaNombres(prov.map((c) => c.nombre), 3) + (prov.length === 1 ? ' tiene' : ' tienen') + ' más de la mitad de sus bultos **sin precio todavía**: '
      + 'sus casilleros van huecos (provisorios), porque lo que falta liquidar puede cambiar la comparación.');
  }
  if (d.emparejar === 'partida' && d.sinPartida > 0) {
    avisos.push(fmtNum(d.sinPartida) + ' bultos con precio no traen número de partida: quedan afuera de la comparación por partida.');
  }
  // Con clusters: un cliente que está en dos clusters de la matriz queda afuera de su cara a cara.
  if (d.enVarios > 0) {
    avisos.push('**' + (d.enVarios === 1 ? '1 cliente está' : fmtNum(d.enVarios) + ' clientes están') + ' en más de un cluster** de la matriz: cuando dos clusters se ponen cara a cara, '
      + 'los clientes que están en los dos quedan afuera de las dos puntas (el globito y la tabla dicen cuántos).');
  }
  const comunes = d.pares.filter((p) => p.comun);
  const pocas = comunes.filter((p) => p.pocaBase).length;
  if (comunes.length && pocas > comunes.length / 2) {
    avisos.push('La mayoría de los pares tiene **poca base** (menos de ' + MIN_CELDAS + ' ' + d.unidad.varios + ' en común o menos de ' + MIN_BULTOS_COMPARABLES + ' bultos de cada lado). ' + seAfirma(d));
  }
  return avisos;
}

// ── LA TABLA (la versión para leer sin colores) ─────────────────────────────────────
// Dos: cada cliente (con el número que lleva en la matriz) y cada par, de la diferencia más
// grande a la más chica. Lo que quedó afuera va al final de la primera, con su motivo. Los
// nombres, la confianza y los productos parten renglón (`partir` de la base) en vez de cortarse
// con «…»; las columnas de apoyo se van en una pantalla angosta (`chica: false`).
function linkCli(c) {
  return '<a class="cpr-at-cli" data-clave="' + esc(c.clave) + '" title="' + esc(c.nombre) + '">' + esc(c.nombre) + '</a>';
}

function armarTabla(d, ancho = 900) {
  const u = d.unidad;
  const q = d.quien || QUIEN_CLIENTES;
  const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
  const filas1 = d.clientes.map((c) => {
    const detalle = [c.pocas ? 'poca base con ' + c.pocas : '', c.nadas ? 'nada en común con ' + c.nadas : ''].filter(Boolean).join(' · ');
    const claro = c.motivo && c.motivo !== 'Sin base suficiente con ninguno';   // ya dice todo
    const nota = [c.motivo, claro ? '' : detalle,
      c.provisorio ? 'provisorio: ' + fmtPct((1 - c.cobPrecio) * 100) + ' sin precio todavía' : ''].filter(Boolean).join(' · ');
    return {
      clave: c.clave, clase: c.conBase ? '' : 'cpr-at-dudoso', celdas: [
        String(c.num), { h: linkCli(c) }, fmtNum(c.q),
        c.q > 0 ? fmtNum(c.qP) + ' (' + fmtPct(c.qP / c.q * 100) + ')' : '—',
        c.conBase ? c.gana + ' de ' + c.conBase : '—',
        c.conBase ? c.pierde + ' de ' + c.conBase : '—',
        c.conBase ? String(c.firmesGana) : '—',
        c.conBase ? String(c.firmesPierde) : '—',
        nota,
      ],
    };
  });
  for (const a of d.afuera) {
    filas1.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
      '—', { h: linkCli(a) }, a.q > 0 ? fmtNum(a.q) : '—', a.q > 0 ? fmtNum(a.qP) : '—', '—', '—', '—', '—', a.motivo] });
  }
  const t1 = tablaHtml({
    ancho: W,
    columnas: [
      { t: 'N°', a: 'r', w: '4%' }, { t: q.Uno, a: 'l', w: '24%', partir: true },
      { t: 'Bultos', a: 'r', w: '9%', tip: 'Todos los bultos que se llevó, con precio y sin precio, de todos los productos que se están mirando' },
      { t: 'Con precio', a: 'r', w: '13%', tip: 'Los bultos con precio: lo único que se compara' },
      { t: 'Paga más que', a: 'r', w: '10%', tip: 'A cuántos de los que tiene base suficiente les pagó más' },
      { t: 'Paga menos que', a: 'r', w: '10%' },
      { t: 'Firmes, más', a: 'r', w: '8%', chica: false, tip: 'De los que les pagó más, en cuántos la diferencia no puede ser casualidad' },
      { t: 'Firmes, menos', a: 'r', w: '8%', chica: false, tip: 'De los que les pagó menos, en cuántos la diferencia no puede ser casualidad' },
      { t: 'Nota', a: 'l', w: '14%', partir: true },
    ],
    filas: filas1,
    vacio: 'No hay ' + q.varios + ' para poner cara a cara',
  });

  const grupo = (p) => (!p.comun ? 2 : p.pocaBase ? 1 : 0);
  const orden = d.pares.slice().sort((x, y) => (grupo(x) - grupo(y))
    || ((y.comun ? Math.abs(Math.log(y.rel / 100)) : 0) - (x.comun ? Math.abs(Math.log(x.rel / 100)) : 0)) || (x.i - y.i) || (x.j - y.j));
  const filas2 = orden.map((p) => {
    const A = d.clientes[p.i], B = d.clientes[p.j];
    if (!p.comun) {
      return { clase: 'cpr-at-afuera', celdas: [{ h: linkCli(A) }, { h: linkCli(B) }, '—', '0', '—', p.vacio === 'mismos' ? 'Mismos clientes' : 'Nada en común', fraseNada(A, B, d, p)] };
    }
    const ida = p.rel >= 100;   // primero el que pagó más
    const [X, Y] = ida ? [A, B] : [B, A];
    const rel = ida ? p.rel : p.relInv, ic = ida ? p.ic : p.icInv;
    // La confianza en palabras, con el margen al lado: «Firme: entre +26% y +31%».
    const conf = (p.pocaBase ? 'Poca base' : p.provisorio ? 'Provisorio' : p.firme ? 'Firme' : 'Puede ser casualidad') + (ic ? ': entre ' + dif(ic.lo) + ' y ' + dif(ic.hi) : '')
      + (p.comparten ? ' · ' + compartenTxt(p.comparten) : '');
    // Todos los productos, uno por renglón y del de más bultos al de menos (el globito muestra
    // los 3 primeros y manda acá por el resto). La unidad del número entre paréntesis va en el
    // encabezado. Si uno no entra en un renglón, lo que sigue va con sangría: así se ve dónde
    // empieza el próximo (eso la base no lo hace: es una lista adentro de una celda).
    const prods = p.items.map((it) => '<div style="padding-left:1em;text-indent:-1em">' + esc(itemTxt(it.item) + ': ' + dif(ida ? it.rel : it.relInv)
      + (u.paso ? ' (' + fmtNum(it.n) + ')' : '')) + '</div>').join('');
    return {
      clase: p.solido ? '' : 'cpr-at-dudoso', celdas: [
        { h: linkCli(X) }, { h: linkCli(Y) },
        { h: '<b>' + esc(dif(rel, 1)) + '</b>' },
        fmtNum(p.n), fmtNum(p.w),
        conf,
        { h: prods },
      ],
    };
  });
  // Con lugar, el ancho va para los productos; en una pantalla angosta, para los nombres.
  const ancha = W >= 1000;
  const t2 = tablaHtml({
    ancho: W,
    columnas: [
      { t: q.Uno, a: 'l', w: ancha ? '12%' : '15%', partir: true }, { t: 'Contra', a: 'l', w: ancha ? '12%' : '15%', partir: true },
      { t: 'Cuánto más pagó', a: 'r', w: ancha ? '8%' : '10%', tip: 'Cuánto más pagó el primero que el segundo por lo mismo' },
      { t: u.varios.charAt(0).toUpperCase() + u.varios.slice(1) + ' en común', a: 'r', w: ancha ? '9%' : '12%',
        tip: 'Cada ' + u.uno + ' que llevaron los dos cuenta una vez' },
      { t: 'Bultos de cada lado', a: 'r', w: ancha ? '8%' : '9%', chica: false, tip: 'En cada ' + u.uno + ' se comparan los bultos con precio del que llevó menos' },
      { t: 'Confianza', a: 'l', w: '15%', partir: true,
        tip: 'Entre qué valores está la diferencia ' + nivelTxt() + ' (margen de error del ' + NIVEL + '): si va de un menos a un más, puede ser casualidad' },
      { t: 'Producto por producto' + (u.paso ? ' (' + u.paso[1] + ')' : ''), a: 'l', w: ancha ? '36%' : '24%', partir: true },
    ],
    filas: filas2,
    vacio: 'No hay pares para comparar',
  });
  return '<div class="cpr-lbl">Cada ' + q.uno + ' (el N° es el de la matriz)</div>' + t1
    + '<div class="cpr-lbl" style="margin-top:14px">Cada par, de la diferencia más grande a la más chica</div>' + t2;
}

export default cara;
