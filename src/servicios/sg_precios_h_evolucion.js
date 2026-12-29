// src/servicios/sg_precios_h_evolucion.js
// ══ HERRAMIENTA · EVOLUCIÓN DEL PRECIO COMPARABLE, SEMANA A SEMANA (V1165) ══════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// LA PREGUNTA: ¿el precio comparable de cada cliente mejora o empeora semana a semana? ¿Hay
// alguien que se viene quedando atrás?
//
// DE DÓNDE SALE. El seguimiento de la «realización de precio» en el tiempo de los tableros de
// precios de las consultoras (Simon-Kucher, Vendavo): el índice de precio relativo «igual con
// igual» de cada cliente (Farris y otros, «Marketing Metrics») puesto semana a semana como una
// serie con base 100, como las series semanales de precio de la fruta (Agronometrics con datos
// del USDA; los gráficos de índice de Datawrapper).
//
// CADA PUNTO ES EL ÍNDICE DE LA BASE, EN UNA SEMANA. comparables(ctx, 'semana') ya arma, por
// cliente, las celdas producto × envase × semana con la referencia de LOS DEMÁS SIN ÉL (el
// mismo índice de la matriz). Acá esas celdas se suman semana por semana:
//   I(c, s) = 100 × Σ lo que pagó en la semana s ÷ Σ (bultos × precio de los demás) en s.
// El momento es SIEMPRE la semana (la fruta cambia de precio de una semana a otra): la
// herramienta no declara 'momento' y no lo lee.
// LOS DEMÁS SON 100 POR CONSTRUCCIÓN: cada cliente se mide contra los demás esa misma semana, así
// que «los demás» no se dibujan como un dato (sería una línea plana que nadie midió): van como
// la línea de referencia. (La cartera sumada no da exactamente 100, porque cada uno se mide sin
// él; por eso en pantalla no se dice «la cartera da 100».) Una línea que baja es un cliente que se queda atrás DE LOS DEMÁS, no un
// precio que baja; por eso el índice no se ajusta por inflación (cada punto ya es relativo a su
// semana).
//
// JUNTAR 4 SEMANAS («acumulado móvil»). Con «Junta 4 semanas», el punto de la semana s suma lo de
// s y las 3 anteriores: lo pagado con lo pagado y lo que habrían pagado los demás con lo que
// habrían pagado los demás (nunca un promedio de índices: una semana de 10 bultos pesaría como
// una de 500). Las semanas sin nada comparable quedan VACÍAS: no se inventa un punto. La línea
// une dos puntos sólo si sus cuatro semanas comparten alguna (con «Una semana sola», sólo
// semanas seguidas): un hueco más largo la corta.
//
// HUECO = NO DECIDIR CON ÉL. Un punto (y el tramo que llega a él, punteado) es hueco si junta
// menos de MIN_BULTOS_COMPARABLES bultos comparados, si sale de UN SOLO REMITO (una venta suelta:
// un solo precio negociado), o si a esas semanas les falta liquidar más de la mitad de lo que se
// llevó (COBERTURA_MINIMA: lo que se liquida primero no tiene por qué parecerse a lo que falta).
//
// LA TENDENCIA (hacen falta MIN_SEMANAS_TENDENCIA semanas con dato). Pendiente b de
// ln(I/100) contra el número de semana, por cuadrados mínimos pesados por Σ (bultos × precio de
// los demás) de cada semana (lo que pesa esa semana en plata). Se dice como «cambio cada 4
// semanas»: 100 × (e^(4b) − 1), en %. Su margen de error es el de la base con otro número
// adentro: se vuelven a sortear SEMANAS ENTERAS del cliente (sorteador(hashTexto(clave)),
// REMUESTREOS veces), se recalcula la pendiente y se cortan las puntas al NIVEL_MARGEN; y nunca
// queda más angosto que lo que la casualidad permite: el desvío de la pendiente con el vaivén
// semanal del cliente COMPLETADO con el de la cartera (sigmaModerada sobre dispersion().ventanas),
//   EE(b) = σ × √(Σ a²·(t − t̄)²) ÷ Σ a·(t − t̄)²,  piso = b ± z·EE  (z = zDe(NIVEL_MARGEN)).
// Ese σ es el vaivén del cliente alrededor de SU nivel (el de la base): si de verdad hay una
// tendencia, la incluye y el margen sale un poco más ancho. Se eligió a propósito: equivocarse
// para el lado de «puede ser casualidad». Es FIRME si el margen entero queda de un lado del cero.
// (La ficha pedía «|b| > 2 × EE(b)»: es la misma idea, con el método y el nivel de la base.)
//
// PARA LLAMAR (lo que se viene quedando atrás). Cualquiera de estas tres, firme, con base y sin
// más de la mitad sin liquidar:
//   · VIENE BAJANDO: la tendencia, firme hacia abajo;
//   · CAYÓ: las últimas SEMANAS_JUNTAS semanas del período juntas quedan más de CAIDA puntos
//     abajo de lo suyo de antes (sus semanas anteriores juntas; hacen falta MIN_SEMANAS_ANTES), y
//     el margen de esa diferencia no cruza el cero. Margen: semanas de cada lado sorteadas por
//     separado, con el piso de la base para cada lado;
//   · PAGA MENOS HACE 3 SEMANAS: sus últimas SEMANAS_SEGUIDAS semanas con dato son semanas
//     seguidas, la última es de las últimas 4 del período, cada una dio menos de BANDA.lo, y
//     juntas quedan firmes abajo de 100 con el margen de la base tal cual (margenIndice).
// Con 50 clientes, al 95% alguno puede salir firme por casualidad (como en la matriz): por eso
// cada uno dice su porqué, y la plata.
//
// LA PLATA de cada semana es la de la base: lo que pagó contra lo que habrían pagado los demás
// por lo mismo esa semana (literal: «pagó de más / de menos»). Abajo se dibuja ACUMULADA, en
// pesos de cada semana: pasarla a pesos constantes pediría el IPC, que no está.
//
// LO QUE QUEDÓ AFUERA DE LA FICHA DE LA INVESTIGACIÓN:
//   · los pequeños múltiplos por familia: el filtro de familia de arriba ya muestra una familia
//     sola, y ocho gráficos chicos con 50 clientes no se leen en un teléfono;
//   · la primera mitad contra la segunda: la tendencia mide lo mismo con todas las semanas y no
//     depende de dónde cae el corte; «se viene quedando atrás» pregunta por AHORA, y eso lo
//     contesta «las últimas 4 semanas contra lo de antes»;
//   · los pesos constantes (falta el IPC) y las barras semanales de plata de cada cliente (con
//     varios clientes por semana no se leen): va la plata acumulada, una línea por cliente.
//
// LO SIN PRECIO (consignación sin liquidar) no entra en ningún punto: no tiene precio que
// comparar. Sí cuenta para saber si a esas semanas les falta liquidar más de la mitad.

import {
  aRedondo, cerrarSuma, comparables, celdas, porCliente, margenIndice, sigmaModerada, sorteador, hashTexto, percentil, sumar, mediana,
  zDe, nivelTxt, REMUESTREOS, NIVEL_MARGEN, MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA,
  ventanaDe, ventanaTxt, unidadCelda, fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice, fmtDia, fmtFecha,
  escalaLineal, ticksLindos, ejeX, ejeY, lineaRef, punto, texto, anchoTexto, cortarTexto, renglones, ubicarEtiquetas, svgDoc,
  tablaHtml, kpi, resultado, tipCliente, corto, COLOR, esc, escTip,
} from './sg_precios_analisis.js';

export const SEMANAS_JUNTAS = 4;          // el acumulado móvil y «las últimas 4 semanas»
export const MIN_SEMANAS_TENDENCIA = 6;   // con menos semanas con dato no hay tendencia
export const BANDA = { lo: 97, hi: 103 }; // «parecido a los demás»; abajo de 97, «paga menos»
export const SEMANAS_SEGUIDAS = 3;        // «3 semanas seguidas por debajo de 97»
export const CAIDA = 5;                   // puntos de caída contra lo suyo de antes
export const MIN_SEMANAS_ANTES = 3;       // semanas con dato antes de las últimas 4, para tener «lo de antes»
export const MIN_REMITOS = 2;             // con un solo remito, el punto va hueco
export const MAX_RESALTADOS = 8;          // los colores de COLOR.serie
const MAX_LLAMAR_SOLOS = 6;               // sin elegidos, cuántos «para llamar» van en negro
const MAX_LLAMAR_CON_ELEGIDOS = 3;        // con elegidos, cuántos más
export const GRIS = '#c3c9d1';
export const FRANJA = '#e8edf3';
const DIA = 86400000;

// ══ LAS CUENTAS ═════════════════════════════════════════════════════════════════════════

// Los lunes de lo que se mira, TODOS (también las semanas en que nadie llevó nada).
export function lunesEntre(desde, hasta) {
  if (!desde || !hasta) return [];
  const a = ventanaDe(desde, 'semana'), b = ventanaDe(hasta, 'semana');
  const t0 = Date.parse(a + 'T00:00:00Z'), t1 = Date.parse(b + 'T00:00:00Z');
  if (!Number.isFinite(t0) || !Number.isFinite(t1)) return [];
  const out = [];
  for (let t = t0; t <= t1; t += 7 * DIA) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
function finDeSemana(lunes) {
  const t = Date.parse(lunes + 'T00:00:00Z');
  return Number.isFinite(t) ? new Date(t + 6 * DIA).toISOString().slice(0, 10) : lunes;
}

// La pendiente de ln(imp/aRef) contra t, pesada por aRef. us: [{ t, imp, aRef }].
export function pendiente(us) {
  const A = sumar(us, (u) => u.aRef);
  if (!(A > 0)) return null;
  let st = 0, sy = 0;
  for (const u of us) { st += u.aRef * u.t; sy += u.aRef * Math.log(aRedondo(u.imp / u.aRef)); }
  const tm = st / A, ym = sy / A;
  let sxx = 0, sxy = 0, s2 = 0;
  for (const u of us) {
    const dt = u.t - tm;
    sxx += u.aRef * dt * dt;
    sxy += u.aRef * dt * (Math.log(aRedondo(u.imp / u.aRef)) - ym);
    s2 += u.aRef * u.aRef * dt * dt;
  }
  if (!(sxx > A * 1e-9)) return null;
  return { b: sxy / sxx, tm, ym, sxx, s2 };
}
// «Cambio cada 4 semanas», en %: 100 × (e^(4b) − 1).
export function cambioCada(b, semanas = SEMANAS_JUNTAS) { return 100 * (Math.exp(semanas * b) - 1); }

// El margen de la pendiente: semanas enteras sorteadas y el piso de la base (ver arriba).
export function margenTendencia(us, { semilla = 1, sPool = null } = {}) {
  const p = pendiente(us);
  if (!p || us.length < MIN_SEMANAS_TENDENCIA) return null;
  const k = us.length, rnd = sorteador(semilla), vals = [], m = new Array(k);
  for (let b = 0; b < REMUESTREOS; b++) {
    for (let i = 0; i < k; i++) m[i] = us[(rnd() * k) | 0];
    const q = pendiente(m);
    if (q) vals.push(q.b);
  }
  if (vals.length < REMUESTREOS / 2) return null;
  vals.sort((x, y) => x - y);
  const a = (1 - NIVEL_MARGEN) / 2;
  let lo = percentil(vals, a), hi = percentil(vals, 1 - a), piso = false;
  const s = sPool > 0 ? sigmaModerada(us, sPool) : 0;
  if (s > 0) {
    const h = zDe(NIVEL_MARGEN) * s * Math.sqrt(p.s2) / p.sxx;
    if (p.b - h < lo) { lo = p.b - h; piso = true; }
    if (p.b + h > hi) { hi = p.b + h; piso = true; }
  }
  return { b: p.b, lo, hi, nivel: NIVEL_MARGEN, piso };
}

// Lo de las últimas semanas contra lo de antes, en puntos, con su margen: las semanas de cada
// lado se sortean por separado (las dos con el mismo sorteador), y el piso es el de la base para
// cada lado (I·σ/√n, con σ el vaivén semanal del cliente completado con el de la cartera y n la
// base efectiva de cada lado), sumado como se suman dos cosas que no dependen una de la otra.
export function margenCaida(rec, ant, { semilla = 1, sPool = null, todas = null } = {}) {
  const ind = (xs) => aRedondo(100 * sumar(xs, (u) => u.imp) / sumar(xs, (u) => u.aRef));
  if (!rec.length || !ant.length) return null;
  const Ir = ind(rec), Ia = ind(ant), d = Ir - Ia;
  const rnd = sorteador(semilla), vals = [];
  const kr = rec.length, ka = ant.length;
  for (let b = 0; b < REMUESTREOS; b++) {
    let r1 = 0, r2 = 0, a1 = 0, a2 = 0;
    for (let i = 0; i < kr; i++) { const u = rec[(rnd() * kr) | 0]; r1 += u.imp; r2 += u.aRef; }
    for (let i = 0; i < ka; i++) { const u = ant[(rnd() * ka) | 0]; a1 += u.imp; a2 += u.aRef; }
    if (r2 > 0 && a2 > 0) vals.push(aRedondo(100 * r1 / r2) - aRedondo(100 * a1 / a2));
  }
  if (vals.length < REMUESTREOS / 2) return null;
  vals.sort((x, y) => x - y);
  const a = (1 - NIVEL_MARGEN) / 2;
  let lo = percentil(vals, a), hi = percentil(vals, 1 - a), piso = false;
  const s = sPool > 0 ? sigmaModerada(todas || rec.concat(ant), sPool) : 0;
  const nEf = (xs) => sumar(xs, (u) => u.aRef) ** 2 / sumar(xs, (u) => u.aRef * u.aRef);
  if (s > 0) {
    const h = zDe(NIVEL_MARGEN) * Math.sqrt((Ir * s) ** 2 / nEf(rec) + (Ia * s) ** 2 / nEf(ant));
    if (d - h < lo) { lo = d - h; piso = true; }
    if (d + h > hi) { hi = d + h; piso = true; }
  }
  return { reciente: Ir, antes: Ia, d, lo, hi, nivel: NIVEL_MARGEN, piso };
}

const CUANDO_TXT = 'la misma semana';

// ── CLIENTES O CLUSTERS (V1166) ─────────────────────────────────────────────────────────────
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... poder comparar clientes dentro
// de un cluster o comparar clusters entre sí». Con «Comparar: Clusters» cada línea es un CLUSTER
// (la clave 'cl:3' o 'cl:sin'): comparables() de la base ya arma su índice semana por semana con
// lo suyo (los renglones de sus clientes) contra los clientes que NO están en él (cada renglón de
// ésos, una sola vez; un cluster nunca contra sí mismo). Lo que esta herramienta suma aparte de la
// base (lo sin liquidar de cada semana, los remitos, contra cuántos se compara) se reparte con
// ctx.unidadesDe; «contra cuántos» se cuenta en CLIENTES distintos de afuera. La casualidad de la
// tendencia y de la caída usa la de comparables(), que con clusters ya tiene el piso de la de los
// clientes (pisoDeClientes). Con «Sólo los del cluster X» (base 'c:<id>') la base llega como
// «sólo los elegidos» con los clientes del cluster: las cuentas no cambian, sólo los textos.
// Los textos que cambian según qué se compara (con clientes, los de siempre, letra por letra).
function textosDe(ctx) {
  const cl = ctx.unidad === 'clusters';
  const restr = ctx.baseRestringida != null ? !!ctx.baseRestringida : ctx.base === 'elegidos';
  const bc = !cl && restr && ctx.baseCluster ? ctx.baseCluster.nombre : null;
  return {
    clusters: cl, restringida: restr, baseCluster: bc,
    uno: cl ? 'cluster' : 'cliente', varios: cl ? 'clusters' : 'clientes',
    ningunOtro: ctx.ningunOtroTxt || (restr ? 'ningún otro elegido' : 'nadie más'),
    // «nunca hubo 2 … con precio en lo mismo la misma semana»
    masConPrecio: cl ? (restr ? ' clientes de los otros clusters elegidos' : ' clientes de afuera del cluster')
      : bc ? ' clientes más del cluster «' + bc + '»' : restr ? ' elegidos más' : ' clientes más',
    // «… que llevaron lo mismo la misma semana todavía no tienen precio»
    losOtros: cl ? (restr ? 'los clientes de los otros clusters elegidos' : 'los clientes de afuera del cluster')
      : bc ? 'los otros del cluster «' + bc + '»' : restr ? 'los otros elegidos' : 'los demás',
  };
}
const unTxt = (tx, n) => fmtNum(n) + ' ' + (n === 1 ? tx.uno : tx.varios);

// Por qué un cliente (o un cluster) con remitos no tiene línea. Tiene que ser LA razón (con «sólo
// los elegidos», «nadie más» sería falso; si los demás lo llevaron sin precio, también).
function motivoAfuera(c, tx, minOtros, otrosSinPrecio) {
  if (!(c.qP > 0)) {
    if (c.qRaro > 0) return c.qSin > 0 ? 'sin precio todavía, y lo que tiene precio parece error de carga' : 'sus precios parecen errores de carga';
    return 'todo sin precio todavía';
  }
  if (minOtros > 1) return 'nunca hubo ' + minOtros + tx.masConPrecio + ' con precio en lo mismo ' + CUANDO_TXT;
  if (otrosSinPrecio.has(c.clave)) return tx.losOtros + ' que llevaron lo mismo ' + CUANDO_TXT + ' todavía no tienen precio';
  return tx.ningunOtro + ' llevó lo mismo ' + CUANDO_TXT;
}

const ORDEN_ESTADO = ['llamar', 'sube', 'sinCambio', 'provisorio', 'pocas'];
const desempate = (a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);

function analizar(ctx, op = {}) {
  const juntas = op.puntos === '1' ? 1 : SEMANAS_JUNTAS;
  const comp = comparables(ctx, 'semana', ctx.base, ctx.minOtros);
  const C = celdas(ctx, 'semana', ctx.base);
  const pc = porCliente(ctx);
  const lunes = lunesEntre(ctx.desde, ctx.hasta);
  const n = lunes.length;
  const pos = new Map(lunes.map((l, i) => [l, i]));
  const tx = textosDe(ctx);
  const porUnidades = tx.clusters;
  // La base mira al CLIENTE (enBase: ¿entra en «los demás»?); la elección es de la UNIDAD (un
  // cliente o un cluster: ¿se la compara?). Con clientes, las dos son «elegido».
  const enBase = ctx.enBase || ((k) => !tx.restringida || ctx.esSeguido(k));
  const entra = (u) => !tx.restringida || ctx.esSeguido(u);
  const unidadesDe = ctx.unidadesDe || ((k) => [k]);
  const miembros = ctx.miembros || ((u) => new Set([u]));
  const corte = n - SEMANAS_JUNTAS;   // desde acá, «las últimas 4 semanas»

  // Lo de cada unidad en cada semana del calendario (todo lo que se llevó, con precio o sin él)
  // y los remitos con precio de cada celda: los renglones se leen una sola vez. Con clusters, el
  // renglón de un cliente suma en cada cluster suyo, y un remito es del cliente (dos clientes con
  // el mismo número son dos remitos, como en porCliente de la base).
  // «Sin liquidar» es lo que está en $0 (consignación), NO un precio raro: un error de carga ya
  // tiene precio y decir «falta liquidar» de él sería un motivo falso.
  const porSem = new Map(), remDe = new Map();
  for (const r of ctx.filas) {
    const l = ventanaDe(r.fecha, 'semana');
    const rem = r.remito || 'sin número del ' + r.fecha;
    for (const u of unidadesDe(r.clave)) {
      const k = u + '|' + l;
      const x = porSem.get(k) || { q: 0, qCon: 0, qSin: 0 };
      x.q += r.q; if (r.conPrecio) x.qCon += r.q; else if (!r.raro) x.qSin += r.q;
      porSem.set(k, x);
      if (r.conPrecio) {
        const kc = u + '|' + r.item + '|' + r.env + '|' + l;
        if (!remDe.has(kc)) remDe.set(kc, new Set());
        remDe.get(kc).add(porUnidades ? r.clave + '|' + rem : rem);
      }
    }
  }
  const cobDe = (clave, i0, i1) => {
    let q = 0, qCon = 0, qSin = 0;
    for (let i = Math.max(0, i0); i <= i1; i++) {
      const x = porSem.get(clave + '|' + lunes[i]);
      if (x) { q += x.q; qCon += x.qCon; qSin += x.qSin; }
    }
    q = cerrarSuma(q); qCon = cerrarSuma(qCon); qSin = cerrarSuma(qSin);
    return { q, qCon, qSin, sinLiquidar: q > 0 && aRedondo(qSin / q) > 1 - COBERTURA_MINIMA };
  };
  const sPool = comp.dispersion && comp.dispersion.ventanas;

  const clientes = [];
  for (const o of comp.values()) {
    if (o.indice == null || !o.celdas.length) continue;
    // ── sus semanas ──
    const m = new Map();
    // Contra quiénes: los CLIENTES con precio en la celda que no son de la unidad y están en la base.
    const mios = miembros(o.clave);
    for (const c of o.celdas) {
      let u = m.get(c.ventana);
      if (!u) { u = { lunes: c.ventana, i: pos.get(c.ventana), imp: 0, aRef: 0, qComp: 0, nProd: 0, rem: new Set(), ref: new Set(), celdas: [] }; m.set(c.ventana, u); }
      u.imp += c.imp; u.aRef += c.aRef; u.qComp += c.qP; u.nProd++; u.celdas.push(c);
      for (const x of remDe.get(o.clave + '|' + c.key) || []) u.rem.add(x);
      const cel = C.get(c.key);
      for (const [k2, x] of cel.clientes || cel.cli) if (!mios.has(k2) && x.qP > 0 && enBase(k2)) u.ref.add(k2);
    }
    const sems = [...m.values()].sort((a, b) => a.i - b.i);
    let acc = 0;
    for (const u of sems) { u.indice = aRedondo(100 * u.imp / u.aRef); u.brecha = aRedondo(u.imp - u.aRef, u.aRef); acc += u.brecha; u.acumulado = acc; }

    // ── los puntos: la semana sola o juntando las 3 anteriores ──
    const puntos = sems.map((u) => {
      const vs = sems.filter((v) => v.i > u.i - juntas && v.i <= u.i);
      const imp = sumar(vs, (v) => v.imp), aRef = sumar(vs, (v) => v.aRef), qComp = sumar(vs, (v) => v.qComp);
      const rem = new Set(), ref = new Set();
      for (const v of vs) { for (const x of v.rem) rem.add(x); for (const x of v.ref) ref.add(x); }
      const cob = cobDe(o.clave, u.i - juntas + 1, u.i);
      const poca = cerrarSuma(qComp) < MIN_BULTOS_COMPARABLES, unRemito = rem.size < MIN_REMITOS;
      return {
        i: u.i, lunes: u.lunes, desde: vs[0].lunes, nSem: vs.length,
        indice: aRedondo(100 * imp / aRef), imp, aRef, qComp, nProd: sumar(vs, (v) => v.nProd), nRem: rem.size, nRef: ref.size,
        q: cob.q, qCon: cob.qCon, poca, unRemito, sinLiquidar: cob.sinLiquidar, hueco: poca || unRemito || cob.sinLiquidar,
        semana: { indice: u.indice, brecha: u.brecha, qComp: u.qComp }, acumulado: u.acumulado,
      };
    });

    // ── la tendencia ──
    const us = sems.map((u) => ({ t: u.i, imp: u.imp, aRef: u.aRef, ventana: u.lunes }));
    let tendencia = null;
    const mg = sems.length >= MIN_SEMANAS_TENDENCIA ? margenTendencia(us, { semilla: hashTexto(o.clave), sPool }) : null;
    if (mg) {
      const firme = mg.lo > 0 || mg.hi < 0;
      tendencia = { b: mg.b, cambio: cambioCada(mg.b), lo: cambioCada(mg.lo), hi: cambioCada(mg.hi), piso: mg.piso, firme,
        sube: mg.lo > 0, baja: mg.hi < 0, solido: firme && !o.pocaBase && !o.provisorio };
    }

    // ── las últimas 4 semanas contra lo de antes ──
    const rec = us.filter((u) => u.t >= corte), ant = us.filter((u) => u.t < corte);
    const ind = (xs) => (xs.length ? aRedondo(100 * sumar(xs, (u) => u.imp) / sumar(xs, (u) => u.aRef)) : null);
    const plataReciente = sumar(sems.filter((u) => u.i >= corte), (u) => u.brecha);
    let caida = null;
    if (rec.length && ant.length >= MIN_SEMANAS_ANTES) {
      const mc = margenCaida(rec, ant, { semilla: hashTexto(o.clave), sPool, todas: us });
      if (mc) {
        const qRec = sumar(sems.filter((u) => u.i >= corte), (u) => u.qComp);
        const cob = cobDe(o.clave, corte, n - 1);
        const firme = mc.lo > 0 || mc.hi < 0;
        const conBase = cerrarSuma(qRec) >= MIN_BULTOS_COMPARABLES;
        caida = { ...mc, firme, conBase, sinLiquidar: cob.sinLiquidar,
          alerta: mc.d < -CAIDA && mc.hi < 0 && conBase && !cob.sinLiquidar && !o.provisorio };
      }
    }

    // ── tres semanas seguidas abajo de 97 ──
    let racha = null;
    const ult = sems.slice(-SEMANAS_SEGUIDAS);
    if (ult.length === SEMANAS_SEGUIDAS && ult.every((u, j) => j === 0 || u.i === ult[j - 1].i + 1)
      && ult[ult.length - 1].i >= corte && ult.every((u) => u.indice < BANDA.lo)) {
      const cs = ult.flatMap((u) => u.celdas);
      const ic = margenIndice(cs, { semilla: hashTexto(o.clave), sigma: comp.dispersion });
      const qComp = sumar(ult, (u) => u.qComp);
      const cob = cobDe(o.clave, ult[0].i, ult[ult.length - 1].i);
      const firme = !!(ic && ic.hi < 100);
      const conBase = cerrarSuma(qComp) >= MIN_BULTOS_COMPARABLES && cs.length >= MIN_CELDAS;
      racha = { desde: ult[0].lunes, hasta: ult[ult.length - 1].lunes, indices: ult.map((u) => u.indice),
        indice: aRedondo(100 * sumar(ult, (u) => u.imp) / sumar(ult, (u) => u.aRef)), ic, qComp, firme, conBase, sinLiquidar: cob.sinLiquidar,
        alerta: firme && conBase && !cob.sinLiquidar };
    }

    const motivos = [];
    if (tendencia && tendencia.baja && tendencia.solido) motivos.push('baja');
    if (caida && caida.alerta) motivos.push('cayo');
    if (racha && racha.alerta) motivos.push('racha');
    const estado = motivos.length ? 'llamar'
      : o.provisorio ? 'provisorio'
        : tendencia && tendencia.sube && tendencia.solido ? 'sube'
          : tendencia && !o.pocaBase ? 'sinCambio' : 'pocas';
    const s = pc.get(o.clave) || {};
    clientes.push({
      clave: o.clave, nombre: o.nombre, seguido: ctx.esSeguido(o.clave),
      // Lo de todo el período (el mismo índice de la matriz, comparando por semana), con la forma
      // que pide tipCliente (un cluster, con cuántos clientes junta).
      o: { nombre: o.nombre, q: o.q, qP: o.qP, indice: o.indice, ic: o.ic, brecha: o.brecha, qComp: o.qComp, nCeldas: o.celdas.length,
        momento: 'semana', cobertura: o.cobertura, cobPrecio: o.cobPrecio, pocaBase: o.pocaBase, provisorio: o.provisorio, firme: o.firme,
        ...(porUnidades && s.nClientes != null ? { nClientes: s.nClientes } : {}) },
      vv: s.vv || 0,
      semanas: sems.map((u) => ({ i: u.i, lunes: u.lunes, indice: u.indice, imp: u.imp, aRef: u.aRef, qComp: u.qComp,
        nProd: u.nProd, nRem: u.rem.size, nRef: u.ref.size, brecha: u.brecha, acumulado: u.acumulado })),
      puntos, tendencia, caida, racha,
      reciente: ind(rec), antes: ind(ant), nRecientes: rec.length,
      plata: acc, plataReciente,
      estado, motivos,
    });
  }
  clientes.sort((a, b) => (ORDEN_ESTADO.indexOf(a.estado) - ORDEN_ESTADO.indexOf(b.estado))
    || (a.estado === 'llamar' ? (a.plataReciente - b.plataReciente) : (Math.abs(b.plata) - Math.abs(a.plata))) || desempate(a, b));
  const porClave = new Map(clientes.map((c) => [c.clave, c]));

  // ── la cartera, semana por semana ──
  const porSemana = lunes.map((l, i) => {
    let nCli = 0, qComp = 0;
    for (const c of clientes) { const u = c.semanas.find((x) => x.i === i); if (u) { nCli++; qComp += u.qComp; } }
    return { lunes: l, i, nClientes: nCli, qComp };
  });

  // ── los que se dibujan resaltados: los elegidos en color (por su lugar en la lista de elegidos,
  //    nunca por puesto) y, en negro, los que hay que llamar que no están elegidos ──
  // Con clusters, el color es DEL CLUSTER: su lugar entre todos, también los sacados arriba (V1168).
  // Así sacar uno no les cambia el color a los que quedan. Si hay más clusters que colores, por su
  // lugar entre los elegidos, como con clientes.
  const todasU = ctx.unidad === 'clusters' && ctx.conTodas ? ctx.conTodas().unidades || [] : [];
  const orden = todasU.length && todasU.length <= MAX_RESALTADOS ? todasU : ctx.seguidos;
  const elegidosSet = new Set(ctx.seguidos);
  const colorDe = new Map(orden.slice(0, MAX_RESALTADOS).map((k, i) => [k, COLOR.serie[i]]).filter(([k]) => elegidosSet.has(k)));
  const resaltados = [];
  for (const k of ctx.seguidos) if (colorDe.has(k) && porClave.has(k)) resaltados.push({ clave: k, color: colorDe.get(k), tipo: 'elegido' });
  const llamar = clientes.filter((c) => c.estado === 'llamar');
  const tope = Math.min(resaltados.length ? MAX_LLAMAR_CON_ELEGIDOS : MAX_LLAMAR_SOLOS, MAX_RESALTADOS - resaltados.length);
  let nNegros = 0;
  for (const c of llamar) {
    if (nNegros >= tope) break;
    if (resaltados.some((r) => r.clave === c.clave)) continue;
    resaltados.push({ clave: c.clave, color: COLOR.tinta, tipo: 'llamar' }); nNegros++;
  }
  const llamarSinDibujar = llamar.filter((c) => !resaltados.some((r) => r.clave === c.clave)).length;

  // ── los que no se pueden medir: a la tabla con LA razón ──
  const medidos = new Set(clientes.map((c) => c.clave));
  // Los de afuera de la unidad que llevaron lo mismo sin precio: el total de la base menos la parte
  // de la unidad que está en la base (con clusters, un cliente compartido no se resta dos veces).
  const otrosSinPrecio = new Set();
  for (const cel of C.values()) {
    for (const [k, x] of cel.cli) {
      if (!(x.qP > 0) || medidos.has(k)) continue;
      if (entra(k) && cerrarSuma(cel.tot.q - (x.qB != null ? x.qB : x.q)) > 0) otrosSinPrecio.add(k);
    }
  }
  const afuera = [];
  let noElegidos = 0;
  for (const c of pc.values()) {
    if (medidos.has(c.clave)) continue;
    if (!entra(c.clave)) { noElegidos++; continue; }
    afuera.push({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, vv: c.vv, seguido: ctx.esSeguido(c.clave),
      motivo: motivoAfuera(c, tx, ctx.minOtros, otrosSinPrecio) });
  }
  afuera.sort((a, b) => (b.vv - a.vv) || (b.q - a.q) || desempate(a, b));
  const elegidosAfuera = ctx.seguidos.filter((k) => !medidos.has(k)).map((k) => {
    const a = afuera.find((x) => x.clave === k);
    return { clave: k, nombre: a ? a.nombre : ctx.nombre(k), motivo: a ? a.motivo : 'no tiene remitos en lo que se está mirando' };
  });
  // Con clusters: los clientes (con remitos) que están en más de un cluster. Cuentan en lo de cada
  // uno, y en «los demás» de un tercero una sola vez.
  let compartidos = 0;
  if (porUnidades) {
    const vistos = new Set();
    // Sólo entre los clusters que tienen línea posible (con «sólo los elegidos», los elegidos): un
    // cliente en un elegido y en uno que no se compara tiene UNA línea (revisión V1166).
    for (const r of ctx.filas) if (!vistos.has(r.clave)) { vistos.add(r.clave); if (unidadesDe(r.clave).filter(entra).length > 1) compartidos++; }
  }

  return {
    juntas, lunes, n, corte, desde: ctx.desde, hasta: ctx.hasta,
    clientes, afuera, noElegidos, nElegidos: ctx.seguidos.length, elegidosAfuera,
    elegidosSinColor: ctx.seguidos.slice(MAX_RESALTADOS).filter((k) => medidos.has(k)).length,
    resaltados, llamarSinDibujar, porSemana,
    base: ctx.base, minOtros: ctx.minOtros, hayRemitos: ctx.filas.length > 0,
    // Qué se compara (V1166): los textos, cuántas unidades tienen remitos, cuántos elegidos tienen
    // remitos (con «Sólo los del cluster X», los clientes del cluster) y los compartidos.
    unidad: porUnidades ? 'clusters' : 'clientes', basePedida: ctx.basePedida || ctx.base, tx,
    nUnidades: pc.size, nElegidosConRemitos: ctx.seguidos.filter((k) => pc.has(k)).length, compartidos,
    // V1168: cuántos clusters se sacaron arriba. Con clusters entran sólo los elegidos, así que tener
    // uno solo con remitos ya no quiere decir que haya un solo cluster armado (ver vacioDeClusters).
    sacados: porUnidades ? (ctx.sacados || []).length : 0,
    casualidad: comp.dispersion || null,
  };
}

// ══ LOS TEXTOS ═════════════════════════════════════════════════════════════════════════
const clientesTxt = (n) => fmtNum(n) + (n === 1 ? ' cliente' : ' clientes');
const semanasTxt = (n) => fmtNum(n) + (n === 1 ? ' semana' : ' semanas');
const puntosTxt = (v) => fmtNum(Math.abs(v), 1) + (Math.abs(Number(v.toFixed(1))) === 1 ? ' punto' : ' puntos');
const pctSigno = (v) => fmtPct(v, 1, true).replace(/^-/, '−');
const plataSigno = (b, corta = true) => (b >= 0 ? '+' : '−') + (corta ? fmtPlataCorta(Math.abs(b)) : fmtPlata(Math.abs(b)));
// En las fichas y las notas, la plata con espacios que no se cortan: «$» en un renglón y el
// número en el otro no se lee.
const pegado = (s) => String(s).replace(/ /g, ' ');
const MOTIVO_TXT = {
  baja: 'viene bajando',
  cayo: 'cayó en las últimas ' + SEMANAS_JUNTAS + ' semanas',
  racha: 'pagó menos de ' + BANDA.lo + ' las últimas ' + SEMANAS_SEGUIDAS + ' semanas',
};
export function estadoTxt(c) {
  if (c.estado === 'llamar') return 'Para llamar: ' + c.motivos.map((m) => MOTIVO_TXT[m]).join(', ').replace(/, ([^,]*)$/, ' y $1');
  if (c.estado === 'sube') return 'Viene subiendo';
  if (c.estado === 'sinCambio') return 'Sin cambio firme';
  if (c.estado === 'provisorio') return 'Provisorio: falta liquidar más de la mitad';
  return c.o.pocaBase ? 'Poca base' : 'Pocas semanas (' + c.semanas.length + ')';
}
// La razón de un «para llamar», con sus números.
function porqueLlamar(c) {
  const l = [];
  if (c.motivos.includes('baja')) l.push('viene bajando ' + fmtPct(Math.abs(c.tendencia.cambio), 1) + ' cada ' + SEMANAS_JUNTAS + ' semanas');
  if (c.motivos.includes('cayo')) {
    l.push('las últimas ' + SEMANAS_JUNTAS + ' semanas pagó ' + fmtIndice(c.caida.reciente) + ', ' + puntosTxt(c.caida.d) + ' menos que antes ('
      + fmtIndice(c.caida.antes) + ')');
  }
  if (c.motivos.includes('racha')) l.push('pagó menos de ' + BANDA.lo + ' las últimas ' + SEMANAS_SEGUIDAS + ' semanas (' + c.racha.indices.map((v) => fmtNum(v, 0)).join(', ') + ')');
  return l.join('; ');
}

function tipLinea(c, d) {
  const extra = ['Semanas con algo comparable: ' + c.semanas.length + ' de ' + d.n];
  const t = c.tendencia;
  extra.push(t ? 'Tendencia: ' + pctSigno(t.cambio) + ' cada ' + SEMANAS_JUNTAS + ' semanas (margen de error: entre ' + pctSigno(t.lo) + ' y ' + pctSigno(t.hi) + ')'
    + (t.firme ? '' : ': puede ser casualidad')
    : 'Tendencia: hacen falta ' + MIN_SEMANAS_TENDENCIA + ' semanas con algo comparable');
  if (c.reciente != null) {
    extra.push('Últimas ' + SEMANAS_JUNTAS + ' semanas: ' + fmtIndice(c.reciente)
      + (c.antes != null ? ' · antes: ' + fmtIndice(c.antes) + ' (' + (c.reciente >= c.antes ? '+' : '−') + puntosTxt(c.reciente - c.antes) + ')' : ''));
  } else extra.push('En las últimas ' + SEMANAS_JUNTAS + ' semanas no llevó nada comparable');
  extra.push('Qué pasa: ' + estadoTxt(c));
  return tipCliente(c.o, extra);
}
function tipPunto(c, p, d) {
  const l = [c.nombre + ' · ' + ventanaTxt(p.lunes, 'semana')];
  const contra = ' (' + pctSigno(p.indice - 100) + ' contra los demás)';
  if (d.juntas > 1) {
    l.push((p.nSem === 1 ? 'Sola (no compró nada comparable las ' + (d.juntas - 1) + ' anteriores): ' :'Junta las semanas del ' + fmtDia(p.desde) + ' al ' + fmtDia(finDeSemana(p.lunes)) + ': ')
      + fmtIndice(p.indice) + contra);
    if (p.nSem > 1) l.push('Esa semana sola: ' + fmtIndice(p.semana.indice));
  } else l.push('Esa semana: ' + fmtIndice(p.indice) + contra);
  l.push('Comparado: ' + fmtNum(p.qComp) + ' bultos en ' + fmtNum(p.nProd) + ' ' + unidadCelda('semana', p.nProd) + ', ' + fmtNum(p.nRem)
    + (p.nRem === 1 ? ' remito' : ' remitos') + ', contra ' + clientesTxt(p.nRef));
  l.push((p.semana.brecha >= 0 ? 'Esa semana pagó de más: ' : 'Esa semana pagó de menos: ') + fmtPlata(Math.abs(p.semana.brecha))
    + ' · acumulado: ' + plataSigno(p.acumulado, false));
  if (p.poca) l.push('⚠ Poco dato: menos de ' + MIN_BULTOS_COMPARABLES + ' bultos comparados');
  if (p.unRemito) l.push('⚠ Un solo remito: puede ser una venta suelta');
  if (p.sinLiquidar) l.push('⚠ Falta liquidar más de la mitad de lo que se llevó');
  return l.join('\n');
}

// Un tramo de línea recortado a lo que entra en la escala (para no salirse del dibujo).
function recortar(x1, v1, x2, v2, lo, hi) {
  let t0 = 0, t1 = 1;
  const dv = v2 - v1;
  for (const [p, q] of [[-dv, v1 - lo], [dv, hi - v1]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [x1 + (x2 - x1) * t0, v1 + dv * t0, x1 + (x2 - x1) * t1, v1 + dv * t1];
}
const n1 = (v) => (Math.round(v * 10) / 10).toString();

// ══ EL DIBUJO ═══════════════════════════════════════════════════════════════════════════
// Con clusters, uno solo (o ninguno) con remitos en lo que se mira. Desde la V1168 entran sólo los
// clusters elegidos arriba, así que eso ya no quiere decir que haya un solo cluster armado: «Armá
// otro cluster» queda para cuando de verdad es así (no se sacó ninguno). Si se sacaron: el elegido sin
// remitos lo dice; con «Contra: sólo los clusters elegidos», que necesita dos, hay que elegir más
// arriba; con «Contra: todos», el que quedó se compara contra los clientes de afuera de él (también
// los de los sacados), así que se dice SU motivo, el mismo de la tabla.
function vacioDeClusters(d, tx) {
  if (!d.sacados) {
    return { titulo: 'Hacen falta al menos dos clusters',
      texto: 'Para comparar clusters hacen falta al menos dos clusters con remitos en lo que se está mirando (los clientes que no están en ningún cluster cuentan como uno más: «Sin cluster»). Armá otro cluster, o poné «Comparar: Clientes».' };
  }
  if (!d.nUnidades) {
    const ea = d.elegidosAfuera, uno = ea.length === 1;
    return { titulo: uno ? 'El cluster elegido no tiene remitos' : 'Los clusters elegidos no tienen remitos',
      texto: (uno ? '«' + ea[0].nombre + '», el único cluster elegido arriba, no tiene' : 'Ninguno de los ' + fmtNum(ea.length) + ' clusters elegidos arriba tiene')
        + ' remitos en lo que se está mirando. Elegí arriba ' + (uno ? 'otro cluster' : 'otros clusters') + ', o probá con otras fechas.' };
  }
  if (tx.restringida) {
    return { titulo: 'Hacen falta al menos dos clusters elegidos',
      texto: 'Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos, así que hacen falta al menos dos elegidos con remitos en lo que se está mirando. '
        + (d.nElegidos < 2 ? 'Elegí arriba al menos dos clusters' : 'Elegí más clusters arriba') + ', o compará contra todos los demás.' };
  }
  const a = d.afuera[0];
  return { titulo: 'No hay con qué comparar',
    texto: '«' + a.nombre + '» tiene remitos, pero no se puede comparar semana a semana: ' + a.motivo + '. Probá con más fechas, o agregá arriba otro cluster.' };
}

function dibujar(d, { ancho = 900 } = {}) {
  const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
  const tabla = tablas(d, W);
  const avisos = avisosDe(d);
  const tx = d.tx || textosDe({ base: d.base });
  if (!d.clientes.length) {
    // Con clusters no hay clusters «no elegidos» (V1168: entran sólo los elegidos arriba); el elegido
    // sin remitos lo dice vacioDeClusters.
    const sinElegidos = !tx.clusters && d.base === 'elegidos' && !d.afuera.length && d.noElegidos > 0;
    // Con «sólo los elegidos», los de afuera son sólo elegidos: «Hay 1 cliente con remitos» sería
    // falso si hay 40 (los no elegidos no entran, y lo dice el aviso). Con clusters sacados arriba
    // (V1168), lo mismo: son los elegidos, no todos los clusters con remitos.
    const cuales = tx.clusters ? (tx.restringida || d.sacados ? (d.afuera.length === 1 ? ' elegido' : ' elegidos') : '')
      : tx.baseCluster ? ' del cluster «' + tx.baseCluster + '»'
        : d.base === 'elegidos' ? (d.afuera.length === 1 ? ' elegido' : ' elegidos') : '';
    return resultado({
      vacio: !d.hayRemitos
        ? { titulo: 'No hay remitos para mirar', texto: 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.' }
        : tx.clusters && d.nUnidades < 2
          ? vacioDeClusters(d, tx)
          : tx.baseCluster && d.nElegidosConRemitos < 2
            ? { titulo: 'No hay con quién comparar adentro del cluster',
              texto: 'El cluster «' + tx.baseCluster + '» necesita al menos dos clientes con remitos en lo que se está mirando, para comparar a cada uno contra los otros. Sumale clientes, o poné «Comparar: Clientes».' }
            : sinElegidos
              ? { titulo: 'No hay clientes elegidos para comparar',
                texto: 'Con «Contra: sólo los clientes elegidos» se compara a los elegidos entre ellos, y en lo que se está mirando no hay ninguno elegido con remitos. Elegí clientes arriba, o compará contra todos los demás clientes.' }
              : { titulo: 'No hay con qué comparar',
                texto: 'Hay ' + unTxt(tx, d.afuera.length) + cuales + ' con remitos, pero'
                  + (d.afuera.length === 1 ? ' no se puede comparar' : ' ninguno se puede comparar')
                  + ' semana a semana: en la tabla está cada uno con su motivo. Probá con más fechas.' },
      tabla: d.afuera.length ? tabla : '',
      avisos,
    });
  }
  const angosto = W < 560;
  const RES = d.resaltados.map((r) => ({ ...r, c: d.clientes.find((x) => x.clave === r.clave) }));
  const resSet = new Set(RES.map((r) => r.clave));

  // ── Las escalas ──
  // El índice: de 80 a 120 (con la franja de 97 a 103), estirado para que entren enteros los
  // resaltados, entre 50 y 200. Los grises que se pasan se recortan en el borde.
  let lo = 80, hi = 120;
  for (const r of RES) for (const p of r.c.puntos) { lo = Math.min(lo, p.indice - 2); hi = Math.max(hi, p.indice + 2); }
  lo = Math.max(50, Math.floor(lo / 5) * 5); hi = Math.min(200, Math.ceil(hi / 5) * 5);
  const ticksY = ticksLindos(lo, hi, angosto ? 4 : 6);
  // La plata acumulada (abajo), si hay resaltados.
  const conPlata = RES.length > 0;
  let pLo = 0, pHi = 0;
  for (const r of RES) for (const u of r.c.semanas) { pLo = Math.min(pLo, u.acumulado); pHi = Math.max(pHi, u.acumulado); }
  if (pHi - pLo < 1) { pLo -= 1; pHi += 1; }
  const pPad = (pHi - pLo) * 0.1;
  const ticksP = conPlata ? ticksLindos(pLo - pPad, pHi + pPad, 3) : [];
  // Los márgenes: a la izquierda, lo que mide el número más ancho de los ejes; a la derecha, el
  // lugar de los nombres.
  const wEjes = Math.max(...ticksY.map((v) => anchoTexto(fmtNum(v), 11)), ...ticksP.map((v) => anchoTexto(fmtPlataCorta(v), 11)));
  const X0 = Math.round(Math.max(54, wEjes + 14));
  const Rm = Math.round(Math.max(76, Math.min(190, W * 0.2)));
  const X1 = W - Rm;
  const Y0 = 22;
  const H1 = Math.round(Math.max(240, Math.min(430, W * 0.38)));
  const Y1 = Y0 + H1;
  const H2 = Math.round(Math.max(120, Math.min(190, W * 0.15)));
  const P0 = Y1 + 46, P1 = P0 + H2;
  const yEje = conPlata ? P1 : Y1;
  const sx = d.n > 1 ? escalaLineal(0, d.n - 1, X0 + 6, X1 - 6) : escalaLineal(-1, 1, X0, X1);
  const sy = escalaLineal(lo, hi, Y1, Y0);
  const yDe = (v) => sy(Math.max(lo, Math.min(hi, v)));
  const sp = escalaLineal(pLo - pPad, pHi + pPad, P1, P0);

  // Las semanas que llevan su fecha abajo: tantas como entran sin pisarse, contando desde la
  // última (la más nueva siempre se lee).
  const wEt = anchoTexto('30/12', 11) + 12;
  const paso = Math.max(1, Math.ceil(d.n * wEt / Math.max(1, X1 - X0)));
  const ticksX = [];
  for (let i = d.n - 1; i >= 0; i -= paso) ticksX.unshift(i);

  let s = '';
  // La franja «parecido a los demás», detrás de todo.
  const yB0 = yDe(BANDA.hi), yB1 = yDe(BANDA.lo);
  s += '<rect x="' + X0 + '" y="' + n1(yB0) + '" width="' + (X1 - X0) + '" height="' + n1(Math.max(0, yB1 - yB0)) + '" fill="' + FRANJA + '"/>';
  s += ejeY(sy, { x: X0, x1: X1, ticks: ticksY, fmt: (v) => fmtNum(v), titulo: angosto ? 'Precio comparable' : 'Precio comparable (100 = los demás)' });
  for (const i of ticksX) s += '<line x1="' + n1(sx(i)) + '" x2="' + n1(sx(i)) + '" y1="' + Y0 + '" y2="' + Y1 + '" stroke="' + COLOR.grilla + '" stroke-width="1"/>';
  s += '<line x1="' + X0 + '" x2="' + X1 + '" y1="' + Y1 + '" y2="' + Y1 + '" stroke="' + COLOR.eje + '"/>';

  // Los tramos de un cliente: une dos puntos si comparten alguna semana (o, con «Una semana sola»,
  // si son semanas seguidas); punteado si uno de los dos es hueco.
  const une = Math.max(1, d.juntas - 1);
  const tramos = (c) => {
    const out = [];
    for (let j = 1; j < c.puntos.length; j++) {
      const a = c.puntos[j - 1], b = c.puntos[j];
      if (b.i - a.i > une) continue;
      const t = recortar(sx(a.i), a.indice, sx(b.i), b.indice, lo, hi);
      if (t) out.push({ x1: t[0], y1: sy(t[1]), x2: t[2], y2: sy(t[3]), hueco: a.hueco || b.hueco });
    }
    return out;
  };
  const camino = (ts) => ts.map((t) => 'M' + n1(t.x1) + ',' + n1(t.y1) + 'L' + n1(t.x2) + ',' + n1(t.y2)).join('');

  // El resto, en gris de fondo: una línea fina con su globito y su clic.
  let nGrises = 0;
  for (const c of d.clientes) {
    if (resSet.has(c.clave)) continue;
    const ts = tramos(c);
    if (!ts.length) continue;
    nGrises++;
    const dd = camino(ts);
    s += '<g class="cpr-m cpr-evo-gris" data-tip="' + escTip(tipLinea(c, d)) + '" data-clave="' + esc(c.clave) + '">'
      + '<path d="' + dd + '" fill="none" stroke="' + GRIS + '" stroke-width="1"/>'
      + '<path d="' + dd + '" fill="none" stroke="transparent" stroke-width="8" class="cpr-hit"/></g>';
  }
  // La línea de los demás (100): una referencia, no un dato.
  const y100 = sy(100);
  s += '<g pointer-events="none">' + lineaRef(X0, y100, X1, y100, '') + '</g>';

  // Los resaltados: primero los negros, después los elegidos (quedan arriba).
  const ocupados = [];
  const entreSemanas = d.n > 1 ? (X1 - X0 - 12) / (d.n - 1) : 99;
  const rPunto = Math.round(Math.max(2.5, Math.min(4, entreSemanas * 0.3)) * 2) / 2;
  const orden = RES.slice().sort((a, b) => (a.tipo === 'elegido') - (b.tipo === 'elegido'));
  let puntosSvg = '';
  for (const r of orden) {
    const c = r.c, ts = tramos(c);
    const grosor = r.tipo === 'elegido' ? 2.25 : 2;
    let g = '';
    for (const t of ts) {
      g += '<line x1="' + n1(t.x1) + '" y1="' + n1(t.y1) + '" x2="' + n1(t.x2) + '" y2="' + n1(t.y2) + '" stroke="' + r.color + '" stroke-width="' + grosor + '"'
        + (t.hueco ? ' stroke-dasharray="2 3" class="cpr-evo-punteado"' : '') + ' stroke-linecap="round"/>';
    }
    if (ts.length) {
      s += '<g class="cpr-m cpr-evo-linea" data-tip="' + escTip(tipLinea(c, d)) + '" data-clave="' + esc(c.clave) + '">' + g
        + '<path d="' + camino(ts) + '" fill="none" stroke="transparent" stroke-width="8" class="cpr-hit"/></g>';
    }
    for (const p of c.puntos) {
      const x = sx(p.i), y = yDe(p.indice);
      // 8 px de punto (r 4), la regla de la base, cuando entran; con muchas semanas en un teléfono
      // (8 px entre una y otra) se achican hasta 5 px, o la línea se vuelve una fila de cuentas.
      puntosSvg += punto(x, y, { r: rPunto, color: r.color, hueco: p.hueco, tip: tipPunto(c, p, d), clave: c.clave });
      if (p.indice > hi || p.indice < lo) puntosSvg += texto(x + 7, y + (p.indice > hi ? 9 : -3), p.indice > hi ? '▲' : '▼', { tam: 8, color: COLOR.tinta2 });
      ocupados.push({ x: x - 6, y: y - 6, w: 12, h: 12 });
    }
  }
  s += puntosSvg;
  // El nombre de la línea de los demás, arriba a la izquierda de la línea.
  s += texto(X0 + 4, y100 - 5, 'Los demás = 100', { tam: 11, color: COLOR.tinta2, peso: 600, halo: true });

  // ── Los nombres, al final de cada línea resaltada ──
  // Los que llegan a la última semana van en la columna de la derecha, apilados sin pisarse, con
  // una rayita de su color hasta su último punto. Los que terminan antes llevan el nombre al lado
  // de su último punto, si entra (ubicarEtiquetas); si no, van a la leyenda.
  const PASO = 13;
  const enColumna = [], sueltos = [];
  for (const r of RES) {
    const u = r.c.puntos[r.c.puntos.length - 1];
    (u.i === d.n - 1 ? enColumna : sueltos).push({ r, x: sx(u.i), y: yDe(u.indice) });
  }
  enColumna.sort((a, b) => (a.y - b.y) || desempate(a.r, b.r));
  enColumna.forEach((e, j) => { e.ly = j ? Math.max(e.y, enColumna[j - 1].ly + PASO) : Math.max(e.y, Y0 + 6); });
  for (let j = enColumna.length - 1; j >= 0; j--) {
    const tope = j === enColumna.length - 1 ? Y1 - 4 : enColumna[j + 1].ly - PASO;
    if (enColumna[j].ly > tope) enColumna[j].ly = tope;
  }
  const xNom = X1 + 14, wNom = W - xNom - 3;
  const rotulados = [];
  for (const e of enColumna) {
    const nom = cortarTexto(e.r.c.nombre, wNom / (e.r.tipo === 'elegido' ? 1.05 : 1), 11);
    s += '<line x1="' + n1(e.x + 5) + '" y1="' + n1(e.y) + '" x2="' + n1(X1 + 10) + '" y2="' + n1(e.ly) + '" stroke="' + e.r.color + '" stroke-width="1.5" stroke-linecap="round"/>';
    s += texto(xNom, e.ly + 4, nom, { tam: 11, color: COLOR.tinta, peso: e.r.tipo === 'elegido' ? 700 : 400, halo: true, clase: 'cpr-lbl-pt' });
    rotulados.push(e.r.clave);
  }
  const cand = sueltos.map((e) => ({ x: e.x, y: e.y, r: 5, texto: cortarTexto(e.r.c.nombre, Math.min(150, (X1 - X0) * 0.45), 11), clave: e.r.clave }));
  const ocupNombres = ocupados.concat(enColumna.map((e) => ({ x: xNom, y: e.ly - 9, w: wNom, h: 13 })));
  for (const e of ubicarEtiquetas(cand, { x0: X0 + 2, y0: Y0 + 2, x1: W - 3, y1: Y1 - 2 }, ocupNombres)) {
    const r = RES.find((x) => x.clave === e.clave);
    s += texto(e.x, e.y, e.texto, { tam: 11, color: COLOR.tinta, ancla: e.ancla, peso: r.tipo === 'elegido' ? 700 : 400, halo: true, clase: 'cpr-lbl-pt' });
    rotulados.push(e.clave);
  }

  // ── La plata acumulada (abajo): una escalera por cliente resaltado ──
  if (conPlata) {
    // En el teléfono, sin «contra los demás» (ya lo dice todo el dibujo): entero, no cortado con «…».
    const tit = angosto ? 'Plata de más (+) o de menos (−), acumulada' : 'Plata de más (+) o de menos (−) contra los demás, acumulada';
    s += texto(4, P0 - 14, cortarTexto(tit, W - 8, 11.5), { tam: 11.5, color: COLOR.tinta2, peso: 600 });
    s += ejeY(sp, { x: X0, x1: X1, ticks: ticksP, fmt: (v) => fmtPlataCorta(v) });
    s += '<g pointer-events="none">' + lineaRef(X0, sp(0), X1, sp(0), '') + '</g>';
    const finales = [];
    for (const r of orden) {
      const c = r.c;
      const xFin = sx(d.n - 1);
      let dd = 'M' + n1(sx(c.semanas[0].i)) + ',' + n1(sp(0));
      for (const u of c.semanas) dd += 'H' + n1(sx(u.i)) + 'V' + n1(sp(u.acumulado));
      dd += 'H' + n1(xFin);
      const tip = c.nombre + '\nPlata de más o de menos, acumulada: ' + plataSigno(c.plata, false)
        + (c.plata >= 0 ? ' (pagó de más que los demás por lo mismo)' : ' (pagó de menos que los demás por lo mismo)')
        + '\nEn las últimas ' + SEMANAS_JUNTAS + ' semanas: ' + plataSigno(c.plataReciente, false)
        + '\nEn pesos de cada semana, sin ajustar por inflación';
      s += '<g class="cpr-m cpr-evo-plata" data-tip="' + escTip(tip) + '" data-clave="' + esc(c.clave) + '">'
        + '<path d="' + dd + '" fill="none" stroke="' + r.color + '" stroke-width="' + (r.tipo === 'elegido' ? 2 : 1.75) + '" stroke-linejoin="round"/>'
        + '<path d="' + dd + '" fill="none" stroke="transparent" stroke-width="8" class="cpr-hit"/></g>';
      finales.push({ r, y: sp(c.plata), t: plataSigno(c.plata), nombre: c.nombre });
    }
    finales.sort((a, b) => (a.y - b.y) || desempate(a.r, b.r));
    finales.forEach((e, j) => { e.ly = j ? Math.max(e.y, finales[j - 1].ly + PASO) : Math.max(e.y, P0 + 4); });
    for (let j = finales.length - 1; j >= 0; j--) {
      const tope = j === finales.length - 1 ? P1 + 6 : finales[j + 1].ly - PASO;
      if (finales[j].ly > tope) finales[j].ly = tope;
    }
    for (const e of finales) {
      s += '<line x1="' + n1(sx(d.n - 1) + 2) + '" y1="' + n1(e.y) + '" x2="' + n1(X1 + 10) + '" y2="' + n1(e.ly) + '" stroke="' + e.r.color + '" stroke-width="1.5" stroke-linecap="round"/>';
      // La plata con el nombre adelante, si entra (si no, sólo el color diría de quién es); en el
      // teléfono, sólo la plata: el nombre está arriba, con el mismo color, y en el globito.
      const wPlata = anchoTexto(e.t + ' ', 11), wNomP = wNom - wPlata;
      const et = wNomP >= 40 ? cortarTexto(e.nombre, wNomP, 11) + ' ' + e.t : cortarTexto(e.t, wNom, 11);
      s += texto(xNom, e.ly + 4, et, { tam: 11, color: COLOR.tinta, halo: true, clase: 'cpr-lbl-plata' });
    }
  }

  // El eje de las semanas, abajo de todo (la grilla, en los dos dibujos).
  s += ejeX(sx, { y: yEje, y0: conPlata ? P0 : Y0, ticks: ticksX, fmt: (i) => fmtDia(d.lunes[i]),
    titulo: angosto ? 'Semana (lunes)' : 'Semana (la fecha es la del lunes)' });

  // Lo que no se ve en el dibujo, dicho en el dibujo.
  const pie = [];
  if (nGrises) pie.push('en gris, ' + (nGrises === 1 ? 'otro ' + tx.uno : 'otros ' + unTxt(tx, nGrises)));
  if (d.llamarSinDibujar) pie.push(unTxt(tx, d.llamarSinDibujar) + ' más para llamar, en la tabla');
  let H = yEje + 44;
  if (pie.length) {
    const txt = pie.join(' · ');
    const ls = renglones(txt.charAt(0).toUpperCase() + txt.slice(1) + '.', W - 8, 11);
    ls.forEach((l, i) => { s += texto(4, yEje + 58 + i * 15, l, { tam: 11, color: COLOR.tinta2, clase: 'cpr-pie' }); });
    H = yEje + 58 + (ls.length - 1) * 15 + 10;
  }
  // Contra quiénes se compara un cluster: los clientes de afuera de él; con «Contra: sólo los clusters
  // elegidos», los de los otros clusters elegidos que no están en él (V1168: con clusters sacados
  // arriba eso ya no es lo mismo, y lo avisa el catálogo con ctx.avisoBase).
  const contraCluster = tx.restringida ? tx.losOtros + ' que no están en él' : 'los clientes de afuera de él';
  const svg = svgDoc({ ancho: W, alto: H, titulo: 'Evolución del precio comparable, semana a semana',
    desc: tx.clusters ? 'Cada línea es un cluster: lo que pagaron sus clientes cada semana contra lo que pagaron ' + contraCluster + ' por lo mismo esa semana. 100 = como los demás.'
      : 'Cada línea es un cliente: lo que pagó cada semana contra lo que pagaron los demás por lo mismo esa semana. 100 = como los demás.',
    cuerpo: s });

  // ── Las fichas de arriba ──
  const llamar = d.clientes.filter((c) => c.estado === 'llamar');
  const suben = d.clientes.filter((c) => c.estado === 'sube');
  const sinCambio = d.clientes.filter((c) => c.estado === 'sinCambio');
  const conTendencia = d.clientes.filter((c) => c.tendencia).length;
  const nombres = (cs) => cs.slice(0, 2).map((c) => c.nombre).join(cs.length > 2 ? ', ' : ' y ') + (cs.length > 2 ? ' y ' + (cs.length - 2) + ' más' : '');
  const conDato = d.porSemana.filter((x) => x.nClientes > 0);
  const kpis = [
    kpi('Para llamar', unTxt(tx, llamar.length), llamar.length ? nombres(llamar) + ': se ' + (llamar.length === 1 ? 'viene' : 'vienen') + ' quedando atrás' : 'nadie se viene quedando atrás (firme)', 'menos'),
    kpi('Vienen subiendo', unTxt(tx, suben.length), suben.length ? nombres(suben) + ' (firme)' : 'nadie sube firme', 'mas'),
    kpi('Sin cambio firme', unTxt(tx, sinCambio.length), 'de ' + unTxt(tx, conTendencia) + ' con ' + MIN_SEMANAS_TENDENCIA + ' semanas o más'),
    kpi('Semanas', fmtNum(conDato.length), 'del ' + fmtFecha(d.desde) + ' al ' + fmtFecha(d.hasta) + (conDato.length
      ? ' · ' + fmtNum(mediana(conDato.map((x) => x.nClientes)), 0) + ' ' + tx.varios + ' comparados por semana (lo del medio)' : '')),
  ];

  // ── Lo que dice ──
  const notas = [];
  for (const c of llamar.slice(0, 5)) {
    notas.push('**Para llamar, ' + c.nombre + ':** ' + porqueLlamar(c) + '. En las últimas ' + SEMANAS_JUNTAS + ' semanas, '
      + (c.plataReciente < 0 ? pegado(fmtPlata(-c.plataReciente)) + ' de menos que los demás por lo mismo.' : c.plataReciente > 0 ? pegado(fmtPlata(c.plataReciente)) + ' de más que los demás por lo mismo.' : 'sin plata de diferencia.'));
  }
  if (llamar.length > 5) notas.push('**Y ' + unTxt(tx, llamar.length - 5) + ' más para llamar**, en la tabla.');
  if (llamar.length) notas.push('**Qué hacer con los que hay que llamar:** llamarlos y revisar la calidad de las partidas que reciben, las condiciones y las liquidaciones.');
  if (suben.length) notas.push('**Vienen subiendo:** ' + suben.slice(0, 6).map((c) => c.nombre + ' (' + pctSigno(c.tendencia.cambio) + ' cada ' + SEMANAS_JUNTAS + ' semanas)').join(', ')
    + (suben.length > 6 ? ' y ' + (suben.length - 6) + ' más' : '') + '. Sostener lo que se hizo.');
  const pocas = d.clientes.filter((c) => !c.tendencia).length;
  if (pocas) notas.push('**' + unTxt(tx, pocas) + (pocas === 1 ? ' tiene' : ' tienen') + ' menos de ' + MIN_SEMANAS_TENDENCIA + ' semanas con algo comparable:** no alcanza para ver hacia dónde va' + (pocas === 1 ? '' : 'n') + ' (está' + (pocas === 1 ? '' : 'n') + ' en la tabla).');
  notas.push(tx.clusters
    ? '**Base:** cada punto compara lo que pagaron los clientes del cluster con lo que pagaron ' + contraCluster + ' esa misma semana, por el mismo producto en el mismo envase. Una línea que baja es un cluster que se queda atrás de los demás, no un precio de temporada que baja.'
    : '**Base:** cada punto compara al cliente con los demás esa misma semana, por el mismo producto en el mismo envase. Una línea que baja es un cliente que se queda atrás de los demás, no un precio de temporada que baja.');
  if (tx.clusters && d.compartidos > 0) {
    notas.push('**' + clientesTxt(d.compartidos) + (d.compartidos === 1 ? ' está' : ' están') + ' en más de un cluster:** ' + (d.compartidos === 1 ? 'cuenta' : 'cuentan')
      + ' en la línea de cada uno, nunca en la cuenta de «los demás» de un cluster suyo, y en la de los otros clusters una sola vez.');
  }

  const leyenda = [];
  for (const r of RES) if (!rotulados.includes(r.clave)) leyenda.push({ color: r.color, linea: true, t: r.c.nombre });
  if (RES.some((r) => r.tipo === 'llamar')) leyenda.push({ color: COLOR.tinta, linea: true, t: RES.some((r) => r.tipo === 'elegido') ? 'Negro: para llamar (no elegido)' : 'Negro: para llamar' });
  if (nGrises) leyenda.push({ color: GRIS, linea: true, t: 'Gris: el resto de los ' + tx.varios });
  leyenda.push({ color: FRANJA, t: 'Franja de ' + BANDA.lo + ' a ' + BANDA.hi + ': parecido a los demás' });
  if (RES.length) leyenda.push({ color: COLOR.tinta2, hueco: true, t: 'Hueco y punteado: poco dato, un solo remito o sin liquidar' });
  return resultado({ svg, alto: H, kpis, tabla, notas, avisos, leyenda,
    datos: { ancho: W, resaltados: RES.map((r) => r.clave), rotulados, escala: [lo, hi], ticksX, grises: nGrises } });
}

// ── Los avisos: lo que hay que saber antes de decidir ────────────────────────────────
function avisosDe(d) {
  const av = [];
  const tx = d.tx || textosDe({ base: d.base });
  // Con clusters no hay clusters «no elegidos» que contar (V1168: entran sólo los elegidos arriba). La
  // base restringida con clusters sacados la avisa el catálogo (ctx.avisoBase), igual en todas.
  if (!tx.clusters && d.base === 'elegidos' && d.noElegidos > 0) {
    const otros = d.noElegidos === 1 ? 'El otro ' + tx.uno + ' no entra' : 'Los otros ' + unTxt(tx, d.noElegidos) + ' no entran';
    const medir = d.noElegidos === 1 ? 'medirlo' : 'medirlos';
    av.push(tx.baseCluster
      ? 'Se compara **sólo entre los del cluster «' + tx.baseCluster + '»**: cada uno contra los otros del mismo cluster. '
        + otros + ' en la cuenta (para ' + medir + ', poné «Comparar: Clientes»).'
      : 'Se compara **sólo contra los clientes elegidos**: cada elegido contra los otros elegidos. '
        + otros + ' en la cuenta (para ' + medir + ', elegí «Contra: todos los demás clientes»).');
  }
  if (d.elegidosAfuera.length) {
    const ea = d.elegidosAfuera;
    // Con «Sólo los del cluster X», los elegidos son los clientes del cluster.
    const cuales = tx.baseCluster ? (ea.length === 1 ? 'Un cliente del cluster no tiene' : ea.length + ' clientes del cluster no tienen')
      : ea.length === 1 ? 'Un ' + tx.uno + ' elegido no tiene' : ea.length + ' ' + tx.varios + ' elegidos no tienen';
    av.push(cuales + ' línea: ' + ea.map((a) => a.nombre + ' (' + a.motivo + ')').join('; ') + '.');
  }
  if (d.elegidosSinColor > 0) {
    av.push('Van en color los primeros ' + MAX_RESALTADOS + (tx.clusters ? ' clusters' : tx.baseCluster ? ' clientes del cluster' : ' elegidos') + ': ' + (d.elegidosSinColor === 1 ? 'el otro va' : 'los otros ' + d.elegidosSinColor + ' van') + ' en gris (y en la tabla).');
  }
  if (d.clientes.length && d.n < MIN_SEMANAS_TENDENCIA) {
    av.push('Lo que se está mirando tiene **' + semanasTxt(d.n) + '**: para ver hacia dónde va cada uno hacen falta ' + MIN_SEMANAS_TENDENCIA + ' con algo comparable. Ampliá las fechas.');
  }
  const puntos = d.resaltados.flatMap((r) => (d.clientes.find((c) => c.clave === r.clave) || { puntos: [] }).puntos);
  if (puntos.length >= 4 && puntos.filter((p) => p.hueco).length > puntos.length / 2) {
    av.push('Más de la mitad de los puntos de las líneas resaltadas son **huecos** (poco dato, un solo remito o mucho sin liquidar)'
      + (d.juntas === 1 ? ': con «Junta ' + SEMANAS_JUNTAS + ' semanas» se afirman.' : ': no decidir con esas semanas todavía.'));
  }
  return av;
}

// ══ LAS TABLAS ═════════════════════════════════════════════════════════════════════════
// Dos, como el dibujo: cada cliente (todos los medidos, también los que van en gris, y los que no
// se pueden medir con su motivo) y, semana por semana, los números de las líneas resaltadas.
// Las columnas se ajustan al ancho (tres tamaños, cada uno con anchos que suman 100%); lo que no
// entra va en el globito de la celda.
const GUION = String.fromCharCode(173);
const titular = (t) => '<div style="font-size:12px;font-weight:700;color:#0a2744;margin:14px 0 6px">' + esc(t) + '</div>';
function tablas(d, W) {
  const t1 = tablaClientes(d, W);
  const t2 = d.resaltados.length ? tablaSemanas(d, W) : '';
  if (!t2) return t1;
  return titular('Cada ' + (d.tx ? d.tx.uno : 'cliente')) + t1 + titular('Semana por semana, las líneas resaltadas') + t2;
}
function tablaClientes(d, W) {
  const tx = d.tx || textosDe({ base: d.base });
  const cab = tx.clusters ? 'Cluster' : 'Cliente';
  const modo = W >= 1000 ? 'ancha' : W >= 600 ? 'media' : 'angosta';
  const nivel = fmtPct(NIVEL_MARGEN * 100);
  const nombre = (x) => ({ h: '<a class="cpr-at-cli" data-clave="' + esc(x.clave) + '" title="' + esc(x.nombre) + '">' + esc(x.nombre) + '</a>' });
  const tendencia = (c) => (c.tendencia
    ? { t: pctSigno(c.tendencia.cambio), tip: 'Cada ' + SEMANAS_JUNTAS + ' semanas. Margen de error (' + nivel + '): entre ' + pctSigno(c.tendencia.lo) + ' y ' + pctSigno(c.tendencia.hi)
      + (c.tendencia.firme ? ': firme' : ': puede ser casualidad') }
    : { t: '—', tip: 'Hacen falta ' + MIN_SEMANAS_TENDENCIA + ' semanas con algo comparable; tiene ' + c.semanas.length });
  const cambio = (c) => (c.caida
    ? { t: (c.caida.d >= 0 ? '+' : '−') + fmtNum(Math.abs(c.caida.d), 1), tip: 'Las últimas ' + SEMANAS_JUNTAS + ' semanas contra lo de antes, en puntos. Margen de error ('
      + nivel + '): entre ' + fmtNum(c.caida.lo, 1).replace(/^-/, '−') + ' y ' + fmtNum(c.caida.hi, 1).replace(/^-/, '−') + (c.caida.firme ? ': firme' : ': puede ser casualidad') }
    : { t: '—', tip: c.reciente == null ? 'No llevó nada comparable en las últimas ' + SEMANAS_JUNTAS + ' semanas' : 'Hacen falta ' + MIN_SEMANAS_ANTES + ' semanas antes de las últimas ' + SEMANAS_JUNTAS });
  const idx = (v) => (v == null ? '—' : fmtIndice(v));
  const plata = (c) => ({ t: plataSigno(c.plata, modo === 'ancha' ? false : true), tip: (c.plata >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(c.plata))
    + ' · últimas ' + SEMANAS_JUNTAS + ' semanas: ' + plataSigno(c.plataReciente, false) });
  const que = (c) => ({ t: estadoTxt(c), tip: c.estado === 'llamar' ? porqueLlamar(c) : '' });
  const filas = [];
  for (const c of d.clientes) {
    const clase = c.estado === 'pocas' || c.estado === 'provisorio' ? 'cpr-at-dudoso' : '';
    const celdas = modo === 'ancha'
      ? [nombre(c), fmtNum(c.semanas.length), { h: '<b>' + fmtIndice(c.o.indice) + '</b>' }, idx(c.antes), idx(c.reciente), cambio(c), tendencia(c), plata(c), que(c)]
      : modo === 'media'
        ? [nombre(c), { h: '<b>' + fmtIndice(c.o.indice) + '</b>' }, idx(c.reciente), cambio(c), tendencia(c), plata(c), que(c)]
        : [nombre(c), idx(c.reciente), tendencia(c), que(c)];
    filas.push({ clave: c.clave, clase, celdas });
  }
  for (const a of d.afuera) {
    const mot = 'Afuera: ' + a.motivo + ' (' + fmtNum(a.q) + ' bultos)';
    const celdas = modo === 'ancha' ? [nombre(a), '0', '—', '—', '—', '—', '—', '—', mot]
      : modo === 'media' ? [nombre(a), '—', '—', '—', '—', '—', mot] : [nombre(a), '—', '—', mot];
    filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas });
  }
  const tTodo = 'Todo lo que se está mirando: lo que pagó contra lo que habrían pagado los demás por lo mismo, cada semana (100 = como los demás)';
  const tRec = 'Las últimas ' + SEMANAS_JUNTAS + ' semanas juntas';
  const tAntes = 'Sus semanas anteriores a las últimas ' + SEMANAS_JUNTAS + ', juntas';
  const tCambio = 'Las últimas ' + SEMANAS_JUNTAS + ' semanas contra lo de antes, en puntos';
  const tTend = 'Cuánto sube (+) o baja (−) cada ' + SEMANAS_JUNTAS + ' semanas, con todas sus semanas';
  const tPlata = 'Lo que pagó contra lo que habrían pagado los demás por lo mismo, sumado semana a semana (pesos de cada semana)';
  const cQue = (w) => ({ t: 'Qué pasa', a: 'l', w, partir: true });
  const columnas = modo === 'ancha'
    ? [{ t: cab, a: 'l', w: '19%', partir: true }, { t: 'Semanas', a: 'r', w: '7%', tip: 'Semanas con algo comparable' },
      { t: 'Todo', a: 'r', w: '7%', tip: tTodo }, { t: 'Antes', a: 'r', w: '7%', tip: tAntes },
      { t: 'Últimas ' + SEMANAS_JUNTAS, a: 'r', w: '8%', tip: tRec }, { t: 'Cambio', a: 'r', w: '8%', tip: tCambio },
      { t: 'Ten' + GUION + 'den' + GUION + 'cia', a: 'r', w: '9%', tip: tTend }, { t: 'Plata', a: 'r', w: '12%', tip: tPlata }, cQue('23%')]
    : modo === 'media'
      ? [{ t: cab, a: 'l', w: '22%', partir: true }, { t: 'Todo', a: 'r', w: '9%', tip: tTodo },
        { t: 'Últimas ' + SEMANAS_JUNTAS, a: 'r', w: '10%', tip: tRec }, { t: 'Cambio', a: 'r', w: '9%', tip: tCambio },
        { t: 'Ten' + GUION + 'den' + GUION + 'cia', a: 'r', w: '11%', tip: tTend }, { t: 'Plata', a: 'r', w: '12%', tip: tPlata }, cQue('27%')]
      : [{ t: cab, a: 'l', w: '30%', partir: true }, { t: 'Últimas ' + SEMANAS_JUNTAS, a: 'r', w: '17%', tip: tRec },
        { t: 'Ten' + GUION + 'den' + GUION + 'cia', a: 'r', w: '19%', tip: tTend }, cQue('34%')];
  return tablaHtml({ columnas, filas, ancho: W, vacio: 'No hay ' + tx.varios + ' en lo que se está mirando' });
}
function tablaSemanas(d, W) {
  const tx = d.tx || textosDe({ base: d.base });
  const RES = d.resaltados.map((r) => ({ ...r, c: d.clientes.find((x) => x.clave === r.clave) }));
  const wSem = W < 600 ? 22 : 16, wCli = W < 600 ? 14 : 11;
  const wRes = ((100 - wSem - wCli) / Math.max(1, RES.length)).toFixed(2) + '%';
  const columnas = [{ t: 'Semana', a: 'l', w: wSem + '%' },
    { t: tx.clusters ? 'Clusters' : 'Clientes', a: 'r', w: wCli + '%', tip: 'Cuántos ' + tx.varios + ' tuvieron algo comparable esa semana' }]
    .concat(RES.map((r) => ({ t: corto(r.c.nombre, 14), a: 'r', w: wRes,
      tip: r.c.nombre + (d.juntas > 1 ? ': juntando esa semana y las ' + (d.juntas - 1) + ' anteriores' :': esa semana sola') + ' (100 = como los demás)' })));
  const filas = d.porSemana.map((x) => ({ celdas: [{ t: 'sem. ' + fmtDia(x.lunes), tip: ventanaTxt(x.lunes, 'semana') }, fmtNum(x.nClientes)]
    .concat(RES.map((r) => {
      const p = r.c.puntos.find((q) => q.i === x.i);
      if (!p) return '—';
      const tip = fmtNum(p.qComp) + ' bultos comparados, ' + fmtNum(p.nRem) + (p.nRem === 1 ? ' remito' : ' remitos')
        + (p.hueco ? ': ' + [p.poca ? 'poco dato' : '', p.unRemito ? 'un solo remito' : '', p.sinLiquidar ? 'falta liquidar' : ''].filter(Boolean).join(', ') : '');
      if (p.hueco) return { h: '<i style="color:#64748b">' + esc(fmtIndice(p.indice)) + '</i>', tip };
      return { t: fmtIndice(p.indice), tip };
    })) }));
  const pie = ['Todo', fmtNum(d.clientes.length)].concat(RES.map((r) => fmtIndice(r.c.o.indice)));
  return tablaHtml({ columnas, filas, pie, ancho: W, vacio: 'No hay semanas en lo que se está mirando' });
}

// ══ LA HERRAMIENTA ═════════════════════════════════════════════════════════════════════
const evolucion = {
  id: 'evolucion',
  titulo: 'Evolución del precio comparable',
  corto: 'Evolución semanal',
  grupo: 'precio',
  orden: 9,
  origen: 'El seguimiento de la realización de precio semana a semana de los tableros de precios de las consultoras (Simon-Kucher, Vendavo), con el índice de precio «igual con igual» de cada cliente (Farris y otros, «Marketing Metrics») puesto como una serie con base 100, como las series semanales del precio de la fruta (Agronometrics, con datos del USDA).',
  pregunta: '¿El precio comparable de cada cliente mejora o empeora semana a semana? ¿Hay alguien que se viene quedando atrás?',
  comoSeLee: [
    'Cada línea es un cliente, semana por semana: lo que pagó contra lo que pagaron **los demás por el mismo producto, en el mismo envase y la misma semana**, sin contarlo a él. **100 = como los demás.** Como cada semana se mide contra esa misma semana, una línea que baja es un cliente que **se queda atrás de los demás**, no un precio de temporada que baja.',
    'Acá se compara siempre **la misma semana**. Con «Junta ' + SEMANAS_JUNTAS + ' semanas», cada punto suma esa semana y las ' + (SEMANAS_JUNTAS - 1) + ' anteriores: todo lo que pagó en esas semanas contra todo lo que habrían pagado los demás (no es un promedio de números). Con «Una semana sola», cada punto es su semana.',
    'Los **elegidos** van en color, con el nombre al final de la línea; los que **hay que llamar** y no están elegidos, en negro; el resto, en gris de fondo. La franja de **' + BANDA.lo + ' a ' + BANDA.hi + '** es «parecido a los demás».',
    'Un punto **hueco** (y el tramo **punteado** que llega a él) es una semana para no decidir: menos de ' + MIN_BULTOS_COMPARABLES + ' bultos comparados, **un solo remito**, o más de la mitad de lo que se llevó todavía **sin liquidar**. Las semanas sin nada comparable quedan vacías: la línea se corta, no se inventa.',
    'La **tendencia** dice cuánto sube o baja cada ' + SEMANAS_JUNTAS + ' semanas, mirando todas sus semanas (hacen falta ' + MIN_SEMANAS_TENDENCIA + ' o más). Es **firme** si su margen de error (' + fmtPct(NIVEL_MARGEN * 100) + ': acierta ' + nivelTxt() + ') no cruza el cero; si lo cruza, puede ser casualidad.',
    '**Para llamar**: el que **viene bajando** firme; el que en las últimas ' + SEMANAS_JUNTAS + ' semanas **cayó más de ' + CAIDA + ' puntos** contra lo suyo de antes; o el que **pagó menos de ' + BANDA.lo + ' las últimas ' + SEMANAS_SEGUIDAS + ' semanas seguidas** y, juntas, es firme. Ahí conviene llamarlo y revisar la calidad de lo que recibe, las condiciones y las liquidaciones.',
    'Abajo, la **plata de más o de menos acumulada** de las líneas resaltadas: lo que pagó contra lo que habrían pagado los demás por lo mismo, semana a semana, en pesos de cada semana (sin ajustar por inflación).',
    'Lo que está **sin precio** todavía no entra en ningún punto. Un clic en una línea o en un punto abre la ficha del cliente, producto por producto.',
  ],
  usa: ['base'],
  // V1166: compara clientes o clusters (cada cluster, una línea contra los clientes de afuera de él).
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'puntos', t: 'Cada punto', tipo: 'seg', def: '4', opciones: [{ v: '4', t: 'Junta ' + SEMANAS_JUNTAS + ' semanas' }, { v: '1', t: 'Una semana sola' }] },
  ],
  analizar,
  dibujar,
};

export default evolucion;
