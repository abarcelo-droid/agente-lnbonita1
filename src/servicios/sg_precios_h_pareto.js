// src/servicios/sg_precios_h_pareto.js
// ══ HERRAMIENTA · PARETO Y CLASIFICACIÓN ABC (V1165) ══════════════════════════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// Evaluá herramientas que usen empresas que hacen consultoría en administración de la venta».
//
// LA PREGUNTA: ¿cuántos clientes hacen el 80% del volumen, cuánto depende el negocio de pocos,
// y los grandes pagan mejor o peor que los demás por lo mismo?
//
// DE DÓNDE SALE. El principio de Pareto (80/20) y la clasificación ABC de SAP; la «pirámide de
// clientes» de Zeithaml, Lemon y Rust (California Management Review, 2001); y el índice de
// concentración de Herfindahl-Hirschman.
//
// EL VOLUMEN se mide como en la matriz, con sus mismas tres maneras (EJES de la matriz):
//   · VALORIZADO (la que viene puesta): cada bulto a lo que se pagó POR LO MISMO ESA SEMANA,
//     entre todos (valorDeBulto). Cuenta la consignación sin precio y suma familias distintas.
//     NUNCA la plata cobrada: con ella la consignación pesaría cero (casi la mitad de los
//     bultos) y el que paga más «sería más grande».
//   · KILOS, para una familia; BULTOS, para un producto. Sumar kilos o bultos de familias (o
//     bultos de productos) distintos se avisa.
//
// LAS CLASES, de mayor a menor volumen:
//   · A: los que juntos llevan el 80%, CONTANDO AL QUE CRUZA LA LÍNEA. Es el corte de la matriz
//     (corteVolumen 'pareto'): la clase A es lo que la matriz llama «grande» con «80% del volumen»;
//   · B: los que siguen, hasta el 95% (el 15% siguiente);
//   · C: el resto (el último 5%).
//   El que empata con un corte queda en la clase de arriba: son igual de grandes. Los cortes NO
//   se pueden cambiar, a propósito: una clase que cambia de corte de un período a otro no se
//   puede comparar consigo misma, y el 80% tiene que ser el de la matriz.
//
// CUÁNTO DEPENDE DE POCOS: la parte de los 5 más grandes y «es como depender de N clientes del
// mismo tamaño», N = 1 ÷ Σ s² (s = la parte de cada uno). Es el índice de Herfindahl-Hirschman
// (HHI = Σ (100·s)² = 10.000 ÷ N) dicho al revés, en clientes: en pantalla no va la sigla.
//
// EL CRUCE CON EL PRECIO. El precio de cada cliente es el ÍNDICE COMPARABLE de siempre
// (comparables(): el mismo producto, en el mismo envase y el mismo momento, contra los demás SIN
// ÉL), partido en tres tramos: menos de 97, de 97 a 103, más de 103 (con el número redondeado a
// un decimal, como se muestra). Hueco si no es sólido.
//   Y LA CLASE ENTERA contra las otras dos: lo que pagaron los A contra lo que habrían pagado al
//   precio de los B y los C, en los mismos productos-semana (indicesDeClase). NO es la suma de
//   los índices de cada A: a un A se lo compara sobre todo contra OTROS A (llevan el 80% de cada
//   producto-semana), y si todos los A pagan 10% menos que los B y C, cada uno da ~97 contra «los
//   demás». Sumados dirían «parecido», y la pregunta («¿los A pagan mejor o peor que los B y los
//   C?») quedaría sin contestar. Con los datos de prueba la suma da 100,3 y la clase contra las
//   otras, 98,6: hasta el signo cambia. El margen es el de todas las herramientas: semanas
//   enteras sorteadas (margenIndice), 95%, con el piso del vaivén de la cartera
//   (comparables().dispersion). La plata de cada casillero del cruce sí es la suma de la de cada
//   cliente (cada uno contra los demás), que es literal.
//
// POR FAMILIA. Un cliente puede ser A en uva y C en durazno: la misma clasificación adentro de
// cada familia (o de cada producto, si arriba se eligió una familia), con la misma medida.
//
// POR SEMANA. El que empezó a comprar tarde queda abajo en el total aunque por semana lleve como
// un grande: su volumen ÷ las semanas desde su primer remito, y se dice quién.
//
// LO QUE QUEDA AFUERA (y por qué): «pesos constantes» (no hay un índice de precios en los datos:
// el valorizado es el de la semana de cada remito, el mismo de la matriz) y la rentabilidad (no
// hay costos por cliente: esto mide tamaño, y se dice).
//
// CON CLUSTERS (V1166). Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar
// clientes dentro de un cluster o comparar clusters entre sí».
//   · «Comparar: Clusters»: cada barra es un CLUSTER ELEGIDO (de oficio, todos, «Sin cluster»
//     incluido), con el volumen de sus clientes. La escalera tiene que sumar el 100%: eso pide que
//     los clusters de la escalera NO compartan clientes. Si se pisan, un cliente sumaría dos veces y
//     la escalera pasaría del 100% (el A, el B y el C no querrían decir nada): no se dibuja, se dice
//     qué clusters se pisan y cuántos clientes comparten, y la tabla muestra cada cluster por su
//     lado. Si no se pisan, todo es igual que con clientes. Si los elegidos no son todos, el 100% es
//     lo de los clusters elegidos y se dice cuántos clientes quedan afuera.
//     El precio de cada cluster es el de la base (comparables: contra los clientes de AFUERA del
//     cluster, con el piso de casualidad de los clientes); la clase contra las otras clases suma a
//     cada cluster una vez (no se pisan, así que ningún cliente cuenta dos veces).
//   · «Sólo los del cluster X» (base 'c:<id>', comparando clientes): la escalera es la de LOS
//     CLIENTES DEL CLUSTER, el 100% es lo del cluster y el precio es entre ellos. Los demás clientes
//     no entran en ninguna cuenta (se dice cuántos son y cuánto llevan). Con «sólo los elegidos» a
//     mano, en cambio, sigue como siempre: el volumen y las clases cuentan a todos.

import {
  aRedondo, cerrarSuma, cerrarSumas, comparables, porCliente, valorDeBulto, kgDeFila, celdas, margenIndice, hashTexto, ventanaDe, sumar,
  fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice, fmtFecha, esc, escTip, COLOR, colorDesvio,
  escalaLineal, ejeX, lineaRef, punto, barraH, texto, anchoTexto, cortarTexto, svgDoc, tablaHtml,
  TABLA_ANGOSTA, kpi, resultado, sinDatos, tipCliente, unidadCelda, NIVEL_MARGEN, nivelTxt,
  MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA,
} from './sg_precios_analisis.js';
import { corteVolumen, PARETO, EJES } from './sg_precios_h_matriz.js';

export const CORTE_A = PARETO;          // 0,80: el mismo de la matriz
export const CORTE_B = 0.95;
export const TRAMO = 3;                 // «parecido»: de 97 a 103
export const SATURA = 15;               // el color de la barra llega a su máximo a 15 puntos de 100
export const FILAS_GRAFICO = 25;        // barras en el dibujo, más «los otros»
export const FILAS_MAX = 40;            // si los A no entran en 25, se dibujan hasta 40
export const COLUMNAS_GRUPO = 8;        // familias (o productos) en la tabla de letras
export const CLASES = ['A', 'B', 'C'];
export const TRAMOS = ['menos', 'igual', 'mas'];
export const TRAMO_TXT = {
  menos: { t: 'Paga menos', d: 'menos de ' + (100 - TRAMO) },
  igual: { t: 'Parecido', d: 'de ' + (100 - TRAMO) + ' a ' + (100 + TRAMO) },
  mas: { t: 'Paga más', d: 'más de ' + (100 + TRAMO) },
};
// Qué hacer con cada clase (la pirámide de clientes).
export const CLASE_TXT = {
  A: { t: 'cuentas clave', d: 'seguir cada semana su precio comparable y que no les falte mercadería. Un A que paga poco cuesta mucho.' },
  B: { t: 'para desarrollar', d: 'los que pueden pasar a A.' },
  C: { t: 'servicio estándar', d: 'mínimo por remito y, mejor, venta en firme. Rescatar a los C que pagan bien.' },
};
const COLOR_RESTO = '#b8c0cc';
const FONDO_TRAMO = { menos: '#fdf1f1', igual: COLOR.cuadrante, mas: '#edf8f6' };
const FONDO_CLASE = '#eef2f7';
const CUANDO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };
const TITULO_EJE = {
  valor: ['Volumen valorizado, sumado del más grande al más chico', 'Volumen valorizado, sumado', '% del volumen'],
  kg: ['Kilos, sumados del más grande al más chico', 'Kilos, sumados', '% de los kilos'],
  bultos: ['Bultos, sumados del más grande al más chico', 'Bultos, sumados', '% de los bultos'],
};

const cmpTxt = (a, b) => String(a).localeCompare(String(b), 'es');
const plural = (n, uno, varios) => fmtNum(n) + ' ' + (n === 1 ? uno : varios);
// «3 clientes» o «3 clusters», según lo que se compara (d.u1 / d.uN; sin eso, clientes).
const plU = (d, n) => plural(n, (d && d.u1) || 'cliente', (d && d.uN) || 'clientes');
const u1 = (d) => (d && d.u1) || 'cliente';
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Los clusters de la escalera que comparten clientes (con remitos en lo mirado), de a pares.
export function pisadosDe(ctx, us) {
  const conRemitos = new Set(ctx.filas.map((r) => r.clave));
  const pares = [];
  for (let i = 0; i < us.length; i++) {
    for (let j = i + 1; j < us.length; j++) {
      const n = [...ctx.comparten(us[i], us[j])].filter((k) => conRemitos.has(k)).length;
      if (n) pares.push({ a: us[i], b: us[j], nombreA: ctx.nombre(us[i]), nombreB: ctx.nombre(us[j]), n });
    }
  }
  return pares;
}
// La parte de un cliente: «30%», «4,6%», «< 0,1%».
export function fmtParte(fr) {
  const p = fr * 100;
  if (p > 0 && p < 0.05) return '< 0,1%';
  return fmtPct(p, p < 10 ? 1 : 0);
}
// El primero de los textos que entra en `max` px; si ninguno, el último recortado con «…».
function queEntre(variantes, max, tam = 11) {
  for (const v of variantes) if (anchoTexto(v, tam) <= max) return v;
  return cortarTexto(variantes[variantes.length - 1], max, tam);
}
function nombres(cs, n = 3) {
  const ns = cs.slice(0, n).map((c) => c.nombre);
  const mas = cs.length - ns.length;
  if (mas > 0) return ns.join(', ') + ' y ' + plural(mas, 'más', 'más');
  return ns.length > 1 ? ns.slice(0, -1).join(', ') + ' y ' + ns[ns.length - 1] : ns.join('');
}

// ── LOS CORTES ──────────────────────────────────────────────────────────────────────
// El volumen del cliente que hace llegar el acumulado a `fr` del total (contándolo a él). Con
// fr = 0,8 es exactamente corteVolumen(…, 'pareto') de la matriz (el test lo clava).
export function corteAcumulado(xs, fr) {
  const v = (xs || []).filter((x) => x > 0).sort((a, b) => b - a);
  if (!v.length) return null;
  const tot = sumar(v);
  let acc = 0;
  for (const x of v) { acc += x; if (acc >= tot * fr * (1 - 1e-12)) return x; }
  return v[v.length - 1];
}
// A: desde el corte del 80%; B: desde el del 95%; C: el resto. El que empata queda arriba.
export function claseDe(x, corteA, corteB) {
  if (corteA != null && x >= corteA) return 'A';
  if (corteB != null && x >= corteB) return 'B';
  return 'C';
}
// El tramo de precio, con el número como se muestra (un decimal): un 96,96 se ve «97,0» y va en
// «parecido», no en «paga menos».
export function tramoDe(indice) {
  if (!Number.isFinite(indice)) return null;
  const r = Math.round(indice * 10) / 10;
  return r < 100 - TRAMO ? 'menos' : r > 100 + TRAMO ? 'mas' : 'igual';
}
// Cuánto se concentra: la parte del más grande, la de los 5 más grandes, y «como N iguales».
export function concentracion(xs) {
  const v = (xs || []).filter((x) => x > 0).sort((a, b) => b - a);
  const tot = sumar(v);
  if (!(tot > 0)) return null;
  const s = v.map((x) => x / tot);
  const s2 = sumar(s, (x) => x * x);
  return { n: v.length, s1: s[0], s5: sumar(s.slice(0, 5)), hhi: 10000 * s2, equivalentes: 1 / s2 };
}
// Semanas desde el lunes de `l0` hasta el de `l1`, las dos incluidas.
export function semanasEntre(l0, l1) {
  const a = Date.parse(l0 + 'T00:00:00Z'), b = Date.parse(l1 + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1;
  return Math.max(1, Math.round((b - a) / (7 * 86400000)) + 1);
}

// ── LA CLASE ENTERA CONTRA LAS OTRAS DOS ───────────────────────────────────────────
// clase: Map clave → 'A'|'B'|'C'. En cada producto-semana (la celda de comparables), lo que
// pagaron los de la clase contra el precio de los de las otras clases: ellos mismos nunca entran
// en su referencia. Con «Contra: sólo los elegidos», sólo cuentan los elegidos, de los dos lados.
// El margen, con el método de todas: semanas enteras (margenIndice), 95%, piso de la cartera.
export function indicesDeClase(ctx, clase, disp = null) {
  const eleg = ctx.base === 'elegidos';
  const cuenta = (k) => !eleg || ctx.esSeguido(k);
  const minOtros = ctx.minOtros || 1;
  const out = {};
  for (const K of CLASES) out[K] = { clase: K, cs: [], pagado: 0, aRef: 0, qComp: 0, q: 0, qP: 0 };
  for (const c of celdas(ctx).values()) {
    const por = {};
    for (const K of CLASES) por[K] = { imp: 0, q: 0, n: 0 };
    for (const [k, x] of c.cli) {
      const K = clase.get(k);
      if (!K || !(x.qP > 0) || !cuenta(k)) continue;
      // n cuenta CLIENTES (con clusters, los del cluster que tienen precio): «al menos N más».
      por[K].imp += x.imp; por[K].q += x.qP; por[K].n += x.nPB ?? 1;
    }
    for (const K of CLASES) {
      const yo = por[K];
      if (!(yo.q > 0)) continue;
      let imp = 0, q = 0, n = 0;
      for (const J of CLASES) if (J !== K) { imp += por[J].imp; q += por[J].q; n += por[J].n; }
      if (!(q > 0) || n < minOtros) continue;
      const ref = imp / q, o = out[K];
      o.cs.push({ ventana: c.ventana, imp: yo.imp, aRef: ref * yo.q, qP: yo.q });
      o.pagado += yo.imp; o.aRef += ref * yo.q; o.qComp += yo.q;
    }
  }
  const pc = porCliente(ctx);
  for (const K of CLASES) {
    const o = out[K];
    for (const [k, K2] of clase) {
      if (K2 !== K || !cuenta(k)) continue;
      const c = pc.get(k);
      if (c) { o.q += c.q; o.qP += c.qP; }
    }
    cerrarSumas(o);
    o.momento = ctx.momento;
    o.indice = o.aRef > 0 ? aRedondo(o.pagado / o.aRef * 100) : null;
    o.brecha = o.aRef > 0 ? aRedondo(o.pagado - o.aRef, o.aRef) : null;
    o.cobPrecio = o.q > 0 ? aRedondo(o.qP / o.q) : 0;
    o.cobertura = o.qP > 0 ? o.qComp / o.qP : 0;
    o.ic = o.indice == null ? null : margenIndice(o.cs, { semilla: hashTexto('pareto|clase ' + K), sigma: disp });
    o.pocaBase = o.qComp < MIN_BULTOS_COMPARABLES || o.cs.length < MIN_CELDAS;
    o.provisorio = o.cobPrecio < COBERTURA_MINIMA;
    o.firme = !!(o.ic && (o.ic.lo > 100 || o.ic.hi < 100));
    o.solido = !o.pocaBase && o.firme && !o.provisorio;
  }
  return out;
}

// ── POR FAMILIA (o por producto) ───────────────────────────────────────────────────
// La misma clasificación adentro de cada grupo, con la misma medida que el total.
function porGrupo(ctx, eje, dim, claseTotal, enEscalera = () => true) {
  const valor = valorDeBulto(ctx), kgDe = kgDeFila(ctx);
  const medir = eje === 'valor' ? (r) => { const v = valor(r); return v == null ? 0 : r.q * v; }
    : eje === 'kg' ? (r) => { const k = kgDe(r); return k == null ? 0 : r.q * k; }
      : (r) => r.q;
  const m = new Map();
  for (const r of ctx.filas) {
    const g = dim === 'familia' ? r.familia : r.producto;
    let x = m.get(g);
    if (!x) { x = new Map(); m.set(g, x); }
    // Con clusters, el renglón va a su cluster de la escalera (no se pisan: a uno solo).
    const v = medir(r);
    for (const u of ctx.unidadesDe(r.clave)) if (enEscalera(u)) x.set(u, (x.get(u) || 0) + v);
  }
  const lista = [];
  for (const [g, porCli] of m) {
    const orden = [...porCli.entries()].map(([k, v]) => [k, cerrarSuma(v)]).filter(([, v]) => v > 0)
      .sort((a, b) => (b[1] - a[1]) || cmpTxt(ctx.nombre(a[0]), ctx.nombre(b[0])) || cmpTxt(a[0], b[0]));
    const xs = orden.map(([, v]) => v);
    const tot = cerrarSuma(sumar(xs));   // V1176: el total de la familia, cerrado: a igual volumen redondo va por nombre
    const cA = corteVolumen(xs, 'pareto'), cB = corteAcumulado(xs, CORTE_B);
    const letras = new Map(orden.map(([k, v]) => [k, claseDe(v, cA, cB)]));
    const nA = orden.filter(([k]) => letras.get(k) === 'A').length;
    lista.push({
      g, tot, n: orden.length, nA, letras,
      mayor: orden.length ? { clave: orden[0][0], nombre: ctx.nombre(orden[0][0]), s: orden[0][1] / tot } : null,
      nuevosA: orden.filter(([k]) => letras.get(k) === 'A' && claseTotal.get(k) !== 'A').map(([k]) => k),
    });
  }
  lista.sort((a, b) => (b.tot - a.tot) || cmpTxt(a.g, b.g));
  return lista;
}

// Por qué un cliente no tiene precio comparable: LA razón (con «sólo los elegidos», decir
// «nadie más llevó lo mismo» sería falso).
function motivoSin(c, ctx) {
  if (!(c.qP > 0)) return c.qRaro > 0 && !(c.qSin > 0) ? 'su precio quedó afuera por raro' : 'todo sin precio todavía';
  const cuando = CUANDO[ctx.momento] || 'en el mismo momento';
  // ningunOtroTxt: «ningún otro elegido», «ningún otro del cluster «X»», «nadie de afuera del
  // cluster»… (la base lo arma según lo que se compara y contra quién).
  if (ctx.baseRestringida) return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
  if (ctx.minOtros > 1) return 'nunca hubo ' + ctx.minOtros + (ctx.unidad === 'clusters' ? ' clientes de afuera del cluster' : ' clientes más') + ' con lo mismo ' + cuando;
  return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
}

const pareto = {
  id: 'pareto',
  titulo: 'Pareto y clasificación ABC',
  corto: 'Pareto ABC',
  grupo: 'cartera',
  orden: 16,
  origen: 'Principio de Pareto (80/20) y clasificación ABC de clientes (SAP), la «pirámide de clientes» de Zeithaml, Lemon y Rust (California Management Review, 2001) y el índice de concentración de Herfindahl-Hirschman.',
  pregunta: '¿Cuántos clientes hacen el 80% del volumen, cuánto depende el negocio de pocos, y los grandes pagan mejor o peor que los demás por lo mismo?',
  comoSeLee: [
    'Cada barra es un cliente, del que más lleva al que menos. **El largo es su parte del volumen** y arranca donde terminó la anterior: la escalera va sumando hasta el 100%.',
    '**A** son los que juntos llevan el 80% del volumen, contando al que cruza la línea; **B**, los que siguen hasta el 95%; **C**, el resto. Los A son los mismos que la matriz llama «grandes» con «80% del volumen».',
    'El volumen **valorizado** pone cada bulto a lo que valía esa semana, tenga precio o no: la consignación cuenta y se pueden sumar familias. No es la plata cobrada: pagar más no hace más grande a nadie.',
    'El color es el **precio comparable** contra los demás, por lo mismo: rojo paga menos, verde azulado paga más, más intenso cuanto más lejos de 100. **Hueca**: no decidir con él todavía; gris, sin precio para comparar.',
    'En el cruce, cada cliente va por su clase y por cuánto paga contra los demás (**menos de 97, de 97 a 103, más de 103**). En cada fila, la clase entera contra las otras dos: lo que pagaron los A contra lo que habrían pagado al precio de los B y los C.',
    '«Es como depender de N clientes»: esta cartera depende de pocos tanto como una de N clientes del mismo tamaño. **Cuanto más chico el número, más depende de pocos.**',
    'Mide tamaño, no ganancia. Un clic en una barra, un punto o un nombre abre la ficha del cliente.',
  ],
  usa: ['momento', 'base'],
  necesita: ['kg'],
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'volumen', t: 'Volumen en', tipo: 'seg', def: 'valor', opciones: [{ v: 'valor', t: 'Valorizado' }, { v: 'kg', t: 'Kilos' }, { v: 'bultos', t: 'Bultos' }] },
  ],

  analizar(ctx, op = {}) {
    const eje = EJES[op.volumen] ? op.volumen : 'valor';
    const E = EJES[eje];
    const pc = porCliente(ctx);
    const comp = comparables(ctx);
    const eleg = ctx.base === 'elegidos';
    // Qué va en la escalera. Con clientes, todos (como siempre). Con clusters, los clusters
    // elegidos. Con «Sólo los del cluster X», los clientes del cluster: el 100% es lo del cluster.
    const porClusters = ctx.unidad === 'clusters';
    const dentro = !porClusters && ctx.baseCluster ? ctx.baseCluster : null;
    const enEscalera = porClusters || dentro ? (u) => ctx.esSeguido(u) : () => true;
    // Los nombres en negrita (y «elegidos que no están en el dibujo»): sólo los elegidos a mano.
    const resaltar = !porClusters && !dentro;
    const todos = [...pc.values()].filter((c) => enEscalera(c.clave));
    // Los clientes que quedan afuera de la escalera (de ningún cluster elegido, o de afuera del
    // cluster X), con lo que llevan, contra el volumen de todo lo que se está mirando.
    const pcc = porCliente(ctx.comoClientes ? ctx.comoClientes() : ctx);
    const deCli = [...pcc.values()];
    const entraCli = (k) => ctx.unidadesDe(k).some(enEscalera);
    const xTodo = sumar(deCli, (c) => E.de(c) || 0);
    const cliFuera = deCli.filter((c) => !entraCli(c.clave));
    const fuera = { n: cliFuera.length, x: sumar(cliFuera, (c) => E.de(c) || 0) };
    fuera.s = xTodo > 0 ? fuera.x / xTodo : 0;
    const filasEsc = resaltar ? ctx.filas : ctx.filas.filter((r) => entraCli(r.clave));
    const textos = {
      unidad: ctx.unidad, u1: ctx.unidadTxt ? ctx.unidadTxt(1) : 'cliente', uN: ctx.unidadTxt ? ctx.unidadTxt(2) : 'clientes',
      resaltar, dentro: dentro ? dentro.nombre : null, fuera, nFilasTodo: ctx.filas.length,
    };
    // Con clusters, si dos de la escalera comparten clientes, la escalera pasaría del 100%: no se
    // arma. Se dice cuáles se pisan y se muestra cada cluster por su lado (con su precio, que no
    // depende de la escalera).
    const pisados = porClusters ? pisadosDe(ctx, todos.map((c) => c.clave)) : [];
    if (pisados.length) {
      const xElegidos = sumar(deCli.filter((c) => entraCli(c.clave)), (c) => E.de(c) || 0);
      const cada = todos.slice().sort((a, b) => ((E.de(b) || 0) - (E.de(a) || 0)) || cmpTxt(a.nombre, b.nombre) || cmpTxt(a.clave, b.clave))
        .map((c) => {
          const o = comp.get(c.clave) || null;
          const conIndice = !!(o && o.indice != null);
          return { clave: c.clave, nombre: c.nombre, nClientes: c.nClientes, x: E.de(c) || 0, s: xElegidos > 0 ? (E.de(c) || 0) / xElegidos : 0,
            o: conIndice ? o : null, motivo: conIndice ? '' : motivoSin(c, ctx) };
        });
      const compartidos = new Set();
      for (const p of pisados) for (const k of ctx.comparten(p.a, p.b)) if (pcc.has(k)) compartidos.add(k);
      return {
        ...textos, eje, pisados, compartidos: compartidos.size, cada, xElegidos, n: 0, nFilas: filasEsc.length,
        elegSinRemitos: [], delClusterSinRemitos: [], sinMedir: [],
        momento: ctx.momento, base: ctx.base, minOtros: ctx.minOtros,
      };
    }
    const medibles = todos.filter((c) => E.de(c) > 0)
      .sort((a, b) => (E.de(b) - E.de(a)) || cmpTxt(a.nombre, b.nombre) || cmpTxt(a.clave, b.clave));
    const xs = medibles.map((c) => E.de(c));
    const tot = sumar(xs);
    const corteA = corteVolumen(xs, 'pareto');
    const corteB = corteAcumulado(xs, CORTE_B);
    const semHasta = ctx.hasta ? ventanaDe(ctx.hasta, 'semana') : null;
    const semanasTot = ctx.desde ? semanasEntre(ventanaDe(ctx.desde, 'semana'), semHasta) : 0;
    let acc = 0;
    const clientes = medibles.map((c, i) => {
      const x = E.de(c);
      const S0 = acc / tot;
      acc += x;
      const seguido = ctx.esSeguido(c.clave);
      const o = comp.get(c.clave) || null;
      let estado, motivo = '';
      if (eleg && !seguido) { estado = 'noEleg'; motivo = 'no está elegido: con «Contra: sólo los elegidos» no se compara su precio'; }
      else if (!o || o.indice == null) { estado = 'sin'; motivo = motivoSin(c, ctx); }
      else estado = tramoDe(o.indice);
      const semanas = semanasEntre(ventanaDe(c.primero, 'semana'), semHasta);
      return {
        clave: c.clave, nombre: c.nombre, puesto: i + 1, clase: claseDe(x, corteA, corteB),
        x, s: x / tot, S0, S1: i === medibles.length - 1 ? 1 : acc / tot,
        q: c.q, qP: c.qP, qSin: c.qSin, vv: c.vv, kg: c.kg, qSinKg: c.qSinKg, primero: c.primero, ultimo: c.ultimo,
        semanas, porSemana: x / semanas, seguido: resaltar && seguido,
        ...(c.nClientes != null ? { nClientes: c.nClientes } : {}),
        o: estado === 'noEleg' ? null : o, estado, motivo,
        solido: estado !== 'noEleg' && estado !== 'sin' && !!o.solido,
      };
    });
    const sinMedir = todos.filter((c) => !(E.de(c) > 0)).sort((a, b) => (b.q - a.q) || cmpTxt(a.nombre, b.nombre))
      .map((c) => ({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, seguido: ctx.esSeguido(c.clave),
        motivo: eje === 'kg' ? 'sus bultos no tienen los kilos cargados' : eje === 'valor' ? 'de lo que llevó no hay ningún precio para valorizarlo' : 'no tiene bultos' }));
    const clases = {};
    for (const K of CLASES) {
      const cs = clientes.filter((c) => c.clase === K);
      clases[K] = { n: cs.length, x: sumar(cs, (c) => c.x), s: sumar(cs, (c) => c.s), hasta: cs.length ? cs[cs.length - 1].S1 : null };
    }
    const cruce = {};
    for (const K of CLASES) {
      cruce[K] = {};
      for (const T of [...TRAMOS, 'sin', 'noEleg']) {
        const cs = clientes.filter((c) => c.clase === K && c.estado === T);
        cruce[K][T] = { n: cs.length, solidos: cs.filter((c) => c.solido).length, x: sumar(cs, (c) => c.x), s: sumar(cs, (c) => c.s),
          brecha: sumar(cs, (c) => (c.o && c.o.brecha) || 0), claves: cs.map((c) => c.clave) };
      }
    }
    const claseMap = new Map(clientes.map((c) => [c.clave, c.clase]));
    const deClase = indicesDeClase(ctx, claseMap, comp.dispersion);
    const dim = !ctx.opc.familia ? 'familia' : !ctx.opc.producto ? 'producto' : null;
    const grupos = dim ? porGrupo(ctx, eje, dim, claseMap, enEscalera) : [];
    // Los que empezaron tarde: por semana llevan tanto como el más chico de los A.
    const ratesA = clientes.filter((c) => c.clase === 'A').map((c) => c.porSemana);
    const minA = ratesA.length ? Math.min(...ratesA) : null;
    const tarde = minA == null ? [] : clientes.filter((c) => c.clase !== 'A' && c.semanas < semanasTot && c.porSemana >= minA)
      .sort((a, b) => (b.porSemana - a.porSemana) || (a.puesto - b.puesto));
    const conRemitos = new Set(todos.map((c) => c.clave));
    // Los del cluster X sin remitos en lo mirado no son «elegidos» que faltan: se cuentan aparte.
    const sinRemitos = ctx.seguidos.filter((k) => !conRemitos.has(k)).map((k) => ctx.nombre(k));
    return {
      ...textos,
      eje, n: clientes.length, tot, cortes: { A: corteA, B: corteB }, clientes, sinMedir, clases, cruce, deClase,
      conc: concentracion(xs), dim, grupos, tarde, minA,
      momento: ctx.momento, base: ctx.base, minOtros: ctx.minOtros,
      nElegidos: ctx.seguidos.length, noElegidos: eleg ? todos.filter((c) => !ctx.esSeguido(c.clave)).length : 0,
      elegSinRemitos: dentro ? [] : sinRemitos,
      delClusterSinRemitos: dentro ? sinRemitos : [],
      pisados,
      familias: new Set(filasEsc.map((r) => r.familia)).size,
      productos: new Set(filasEsc.map((r) => r.item)).size,
      nFilas: filasEsc.length, desde: ctx.desde, hasta: ctx.hasta, semanasTot,
      qTot: cerrarSuma(sumar(todos, (c) => c.q)), qSinKg: cerrarSuma(sumar(todos, (c) => c.qSinKg)), qSinValor: cerrarSuma(sumar(todos, (c) => c.qSinValor)),
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    const E = EJES[d.eje] || EJES.valor;
    if (!d.nFilas) {
      // Hay remitos, pero no de los que van en la escalera: se dice de quién faltan.
      if (d.nFilasTodo && d.dentro) return sinDatos('El cluster «' + d.dentro + '» no tiene remitos', 'Ninguno de los clientes del cluster «' + d.dentro + '» tiene remitos en lo que se está mirando. Probá con otras fechas, o poné «Comparar: Clientes».');
      if (d.nFilasTodo && d.unidad === 'clusters') {
        // Con uno solo elegido, en singular (V1168: ahora se puede elegir uno solo y que no tenga).
        const uno = d.nElegidos === 1;
        return sinDatos(uno ? 'El cluster elegido no tiene remitos' : 'Los clusters elegidos no tienen remitos',
          'Ninguno de los clientes ' + (uno ? 'del cluster elegido' : 'de los clusters elegidos') + ' tiene remitos en lo que se está mirando. Elegí '
          + (uno ? 'otro cluster' : 'otros clusters') + ' arriba, o probá con otras fechas.');
      }
      return sinDatos('No hay remitos para mirar', 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    }
    if (d.pisados && d.pisados.length) return dibujarPisados(d, ancho, E);
    const avisos = armarAvisos(d);
    if (!d.n) {
      const txt = d.eje === 'valor'
        ? 'Ningún bulto se puede valorizar: no hay ningún precio en lo que se está mirando (todo sin liquidar todavía). Probá con «Volumen en: Bultos» o «Kilos».'
        : d.eje === 'kg' ? 'Ningún bulto tiene los kilos: se cargan en «Kilos por bulto». Mientras tanto, probá con «Valorizado» o «Bultos».'
          : 'Los remitos no tienen bultos.';
      return resultado({ vacio: { titulo: 'No hay volumen para ordenar', texto: txt }, tabla: tablaClientes(d, ancho, E), avisos });
    }
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    // Al costado si hay lugar (el cruce necesita 560 px para ir con las clases a la izquierda);
    // si no, abajo.
    const lado = W >= 1100;
    const WG = lado ? Math.max(560, Math.round(W * 0.42)) : W;
    const WP = lado ? W - WG - 28 : W;
    const par = dibujarPareto(d, WP, E);
    const cru = dibujarCruce(d, lado ? WP + 28 : 0, lado ? 0 : par.h + 14, WG);
    const H = Math.round(lado ? Math.max(par.h, cru.h) : par.h + 14 + cru.h);
    const svg = svgDoc({ ancho: W, alto: H,
      titulo: 'Pareto de ' + plU(d, d.n) + ': ' + plural(d.clases.A.n, 'hace', 'hacen') + ' el 80% del volumen',
      desc: 'Cada barra es un ' + u1(d) + ', del más grande al más chico, y arranca donde terminó la anterior. Abajo o al costado, cada clase contra el precio de los demás.',
      cuerpo: par.s + cru.s });
    const leyenda = [
      { color: colorDesvio(100 + SATURA * 0.6, SATURA), t: 'Paga más que los demás por lo mismo' },
      { color: colorDesvio(100 - SATURA * 0.6, SATURA), t: 'Paga menos (más intenso, más diferencia)' },
      { color: COLOR.tinta2, hueco: true, t: 'Hueca: no decidir con él todavía' },
    ];
    if (d.clientes.some((c) => c.estado === 'sin' || c.estado === 'noEleg')) {
      leyenda.push({ color: COLOR.neutro, hueco: true, t: d.base === 'elegidos' && d.resaltar !== false ? 'Gris: no se compara (no elegido o sin precio)' : 'Gris: sin precio para comparar' });
    }
    return resultado({ svg, alto: H, kpis: armarKpis(d), leyenda, tabla: armarTabla(d, ancho, E), avisos, notas: armarNotas(d, par) });
  },
};

// ── EL DIBUJO: LA ESCALERA ─────────────────────────────────────────────────────────
function colorBarra(c) {
  if (c.estado === 'sin' || c.estado === 'noEleg') return COLOR.neutro;
  if (!c.solido) return c.o.indice >= 100 ? COLOR.mas : COLOR.menos;
  return colorDesvio(c.o.indice, SATURA);
}
function volTxt(d, c, E) {
  if (d.eje === 'valor') return 'Volumen valorizado: ' + fmtPlata(c.vv);
  if (d.eje === 'kg') return 'Kilos: ' + fmtNum(c.kg) + (c.qSinKg > 0 ? ' (' + fmtNum(c.qSinKg) + ' bultos sin kilos, no cuentan)' : '');
  return 'Bultos: ' + E.fmtLargo(c.x);
}
function tipDe(d, c, E) {
  const extra = [
    'Puesto ' + fmtNum(c.puesto) + ' · clase ' + c.clase,
    volTxt(d, c, E) + ' (' + fmtParte(c.s) + ' del total; sumando desde el primero, ' + fmtParte(c.S1) + ')',
    'Por semana: ' + E.fmtLargo(c.porSemana) + ' (' + plural(c.semanas, 'semana', 'semanas') + ' desde su primer remito, el ' + fmtFecha(c.primero) + ')',
  ];
  if (c.o && c.o.indice != null && c.estado !== 'noEleg') return tipCliente(c.o, extra);
  // Un cluster dice cuántos clientes junta (lo mismo que tipCliente cuando hay índice).
  const cuantos = c.nClientes != null ? ['Cluster de ' + plural(c.nClientes, 'cliente', 'clientes') + ' con remitos'] : [];
  return [c.nombre, ...cuantos, fmtNum(c.q) + ' bultos remitidos' + (cerrarSuma(c.q - c.qP) > 0 ? ' (' + fmtNum(c.qP) + ' con precio)' : ''), ...extra,
    'Sin precio comparable: ' + c.motivo].join('\n');
}
// El porcentaje al lado de la barra: a la derecha si entra; si no, a la izquierda; si tampoco,
// adentro. Con la línea del 80% o la del 95% (`lineas`) encima, «0,8%» se lee mal: primero se
// busca un lado libre pegado a la barra; si no hay, se corre del otro lado de la línea en el mismo
// renglón (el más cerca de la barra); si tampoco entra, al lado de la barra igual.
// Devuelve { lado: 'der'|'izq'|'dentro', x } (x: el comienzo con 'der', el final con 'izq').
export function ladoRotulo(w, xa, xb, X0, WP, lineas = []) {
  const choca = (a) => lineas.filter((x) => x > a - 2 && x < a + w + 2);
  const entra = (a) => a >= X0 && a + w <= WP - 2;
  if (entra(xb + 4) && !choca(xb + 4).length) return { lado: 'der', x: xb + 4 };
  if (entra(xa - 4 - w) && !choca(xa - 4 - w).length) return { lado: 'izq', x: xa - 4 };
  const cand = [];
  let a = xb + 4;
  for (let k = 0, c; k < 4 && (c = choca(a)).length; k++) a = Math.max(...c) + 4;
  if (entra(a) && !choca(a).length) cand.push({ lado: 'der', x: a, lejos: a - xb });
  a = xa - 4 - w;
  for (let k = 0, c; k < 4 && (c = choca(a)).length; k++) a = Math.min(...c) - 4 - w;
  if (entra(a) && !choca(a).length) cand.push({ lado: 'izq', x: a + w, lejos: xa - (a + w) });
  if (cand.length) { const m = cand.sort((p, q) => p.lejos - q.lejos)[0]; return { lado: m.lado, x: m.x }; }
  if (entra(xb + 4)) return { lado: 'der', x: xb + 4 };
  if (entra(xa - 4 - w)) return { lado: 'izq', x: xa - 4 };
  return { lado: 'dentro', x: xa + 4 };
}
function rotuloParte(fr, xa, xb, yt, X0, WP, lineas = []) {
  const t = fmtParte(fr), w = anchoTexto(t, 10.5);
  const r = ladoRotulo(w, xa, xb, X0, WP, lineas);
  if (r.lado === 'der') return texto(r.x, yt, t, { tam: 10.5, color: COLOR.tinta2, halo: true });
  if (r.lado === 'izq') return texto(r.x, yt, t, { tam: 10.5, color: COLOR.tinta2, ancla: 'end', halo: true });
  return texto(r.x, yt, t, { tam: 10.5, color: COLOR.tinta, halo: true });
}
function titulosClase(d, K) {
  const z = d.clases[K], n = z.n, p = fmtParte(z.s), cl = plU(d, n);
  if (K === 'A') {
    return [(n === 1 ? 'A · un ' + u1(d) + ' que solo lleva el ' + p + ' del volumen' : 'A · los ' + plU(d, n) + ' que juntos llevan el ' + p + ' del volumen'),
      'A · ' + cl + ' = ' + p + ' del volumen', 'A · ' + cl + ' = ' + p, 'A · ' + fmtNum(n) + ' = ' + p];
  }
  if (K === 'B') {
    return [(n === 1 ? 'B · el que sigue' : 'B · los ' + fmtNum(n) + ' que siguen') + ': ' + p + ' más, hasta el ' + fmtParte(z.hasta),
      'B · ' + cl + ' = ' + p + ' más', 'B · ' + cl + ' = ' + p, 'B · ' + fmtNum(n) + ' = ' + p];
  }
  return ['C · el resto: ' + cl + ', el ' + p + ' del volumen', 'C · ' + cl + ' = ' + p + ' del volumen', 'C · ' + cl + ' = ' + p, 'C · ' + fmtNum(n) + ' = ' + p];
}

// Los rótulos de las líneas del 80% y del 95%: «7 clientes = 80%» a la izquierda de su línea; el
// del 95%, a la derecha de la suya si entra antes del borde, si no a la izquierda (entre las dos
// líneas). Si el largo no entra, sólo el porcentaje; si tampoco, nada (la franja de la clase lo
// dice igual).
export function rotulosCorte(d, xA, xB, WP) {
  const nAB = d.clases.A.n + d.clases.B.n;
  const w = (t) => anchoTexto(t, 11);
  const a = [plU(d, d.clases.A.n) + ' = 80%', '80%'].find((t) => xA - 4 - w(t) >= 2) || '';
  const finA = xA + 4;   // el del 95% a la izquierda no puede pisar la línea del 80%
  for (const t of [plU(d, nAB) + ' = 95%', '95%']) {
    if (xB + 4 + w(t) <= WP - 2) return { a, b: { t, ancla: 'start' } };
    if (xB - 4 - w(t) >= finA) return { a, b: { t, ancla: 'end' } };
  }
  return { a, b: { t: '', ancla: 'end' } };
}

function dibujarPareto(d, WP, E) {
  const LW = Math.round(Math.max(112, Math.min(250, WP * 0.3)));
  const X0 = LW + 6, X1 = WP - 18;
  const sx = escalaLineal(0, 1, X0, X1);
  const RH = 20, BAR = 13, HH = 22, T = 28;
  // Los 25 más grandes; si los A son más, hasta 40 (que se vea dónde cruza el 80%). «Los otros 1»
  // no: se lo dibuja.
  let nVer = Math.min(d.n, Math.max(FILAS_GRAFICO, Math.min(d.clases.A.n, FILAS_MAX)));
  if (d.n - nVer === 1) nVer = d.n;
  const ver = d.clientes.slice(0, nVer), resto = d.clientes.slice(nVer);
  const items = [];
  let ant = null;
  for (const c of ver) {
    if (c.clase !== ant) { items.push({ tipo: 'clase', K: c.clase }); ant = c.clase; }
    items.push({ tipo: 'cli', c });
  }
  const restoKs = CLASES.filter((K) => resto.some((c) => c.clase === K));
  if (resto.length) {
    if (restoKs.length === 1 && restoKs[0] !== ant) items.push({ tipo: 'clase', K: restoKs[0] });
    items.push({ tipo: 'resto' });
  }
  let y = T;
  for (const it of items) { it.y = y; y += it.tipo === 'clase' ? HH : RH; }
  const Y1 = y + 4, H = Y1 + 44;

  let s = '';
  const tit = TITULO_EJE[d.eje] || TITULO_EJE.valor;
  s += ejeX(sx, { y: Y1, y0: T, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1], fmt: (v) => fmtPct(v * 100), titulo: queEntre(tit, X1 - X0, 11.5) });
  // Las franjas de cada clase tapan la grilla: separan A, B y C de un vistazo.
  for (const it of items) if (it.tipo === 'clase') s += '<rect x="0" y="' + it.y + '" width="' + WP + '" height="' + (HH - 3) + '" rx="4" fill="' + FONDO_CLASE + '"/>';
  // Las líneas del 80% y el 95%, con cuántos clientes hacen falta para llegar.
  const xA = sx(CORTE_A), xB = sx(CORTE_B);
  const r80 = rotulosCorte(d, xA, xB, WP);
  s += lineaRef(xA, T - 4, xA, Y1, r80.a);
  s += lineaRef(xB, T - 4, xB, Y1, r80.b.t, { ancla: r80.b.ancla, dx: r80.b.ancla === 'start' ? 4 : -4 });

  for (const it of items) {
    const yb = it.y + (RH - BAR) / 2, yt = it.y + 14;
    if (it.tipo === 'clase') {
      s += texto(8, it.y + 14, queEntre(titulosClase(d, it.K), WP - 16, 11.5), { tam: 11.5, peso: 600, color: COLOR.tinta, halo: true });
    } else if (it.tipo === 'cli') {
      const c = it.c, tip = tipDe(d, c, E);
      s += '<g class="cpr-m" data-tip="' + escTip(tip) + '" data-clave="' + esc(c.clave) + '">'
        + '<rect x="0" y="' + it.y + '" width="' + LW + '" height="' + RH + '" fill="transparent"/>'
        + texto(22, yt, fmtNum(c.puesto), { tam: 10.5, color: COLOR.tinta2, ancla: 'end' })
        + texto(27, yt, cortarTexto(c.nombre, LW - 31, 11), { tam: 11, color: COLOR.tinta, peso: c.seguido ? 600 : 400 }) + '</g>';
      const xa = sx(c.S0), xb = sx(c.S1);
      s += barraH(xa, xb, yb, BAR, { color: colorBarra(c), hueco: !c.solido, tip, clave: c.clave });
      s += rotuloParte(c.s, xa, xb, yt, X0, WP, [xA, xB]);
    } else {
      const fr = sumar(resto, (c) => c.s);
      const cuantos = restoKs.length > 1 ? ' (' + restoKs.map((K) => fmtNum(resto.filter((c) => c.clase === K).length) + ' ' + K).join(', ') + ')' : '';
      const tip = 'Los otros ' + plU(d, resto.length) + cuantos + '\nJuntos: ' + fmtParte(fr) + ' del volumen ('
        + E.fmtLargo(sumar(resto, (c) => c.x)) + ')\nUno por uno, en la tabla';
      s += '<g class="cpr-m" data-tip="' + escTip(tip) + '">'
        + '<rect x="0" y="' + it.y + '" width="' + LW + '" height="' + RH + '" fill="transparent"/>'
        + texto(27, yt, queEntre(['Los otros ' + fmtNum(resto.length) + cuantos, 'Los otros ' + fmtNum(resto.length)], LW - 31, 11),
          { tam: 11, color: COLOR.tinta2, cursiva: true }) + '</g>';
      const xa = sx(resto[0].S0), xb = sx(1);
      s += barraH(xa, xb, yb, BAR, { color: COLOR_RESTO, tip });
      s += rotuloParte(fr, xa, xb, yt, X0, WP, [xA, xB]);
    }
  }
  return { s, h: H, dibujados: ver.map((c) => c.clave), resto: resto.map((c) => c.clave) };
}

// ── EL DIBUJO: EL CRUCE CLASE × PRECIO ─────────────────────────────────────────────
function otrasTxt(d, K) {
  const o = CLASES.filter((J) => J !== K && d.clases[J].n > 0);
  return o.length === 2 ? o[0] + ' y ' + o[1] : o.join('');
}
function estadoDe(o, corto = false) {
  if (o.pocaBase) return 'poca base';
  if (o.provisorio) return corto ? 'provisorio' : 'provisorio: falta precio';
  if (!o.firme) return corto ? 'dudoso' : 'puede ser casualidad';
  return 'firme';
}
function motivoClase(d, K) {
  const z = d.clases[K];
  if (!z.n) return 'ningún ' + u1(d) + ' en esta clase';
  if (!otrasTxt(d, K)) return 'no hay otra clase con quien comparar';
  if (d.base === 'elegidos' && d.resaltar !== false) {
    const elegK = d.clientes.some((c) => c.clase === K && c.seguido), elegO = d.clientes.some((c) => c.clase !== K && c.seguido);
    if (!elegK) return 'ningún elegido en esta clase';
    if (!elegO) return 'ningún elegido en las otras clases';
  }
  const cuando = CUANDO[d.momento] || 'en el mismo momento';
  // Con «al menos N clientes más», «nunca llevaron lo mismo» podría ser falso: lo que faltó fue gente.
  if (d.minOtros > 1) return 'nunca hubo ' + fmtNum(d.minOtros) + ' clientes de ' + otrasTxt(d, K) + ' con lo mismo ' + cuando;
  return 'nunca llevaron lo mismo ' + cuando;
}
function contraTxt(d, K) {
  const o = d.deClase[K], otras = otrasTxt(d, K);
  if (o.indice == null) return null;
  const p = fmtPct(Math.abs(o.indice - 100), 1);
  return {
    largo: 'pagan ' + p + (o.indice < 100 ? ' menos' : ' más') + ' que ' + otras,
    medio: fmtPct(o.indice - 100, 1, true) + ' contra ' + otras,
    corto: fmtPct(o.indice - 100, 1, true) + ' vs ' + otras,
  };
}
function sinTxt(d, K, corto = false) {
  const z = d.cruce[K], l = [];
  if (z.noEleg.n) l.push(plural(z.noEleg.n, 'no elegido', 'no elegidos'));
  if (z.sin.n) l.push(fmtNum(z.sin.n) + (corto ? ' sin precio' : ' sin precio para comparar'));
  return l.join(', ');
}
function tipClase(d, K) {
  const z = d.clases[K], o = d.deClase[K], otras = otrasTxt(d, K);
  const l = ['Clase ' + K + ': ' + plU(d, z.n) + ', ' + fmtParte(z.s) + ' del volumen'];
  if (o.indice != null) {
    l.push('Contra ' + otras + ', por lo mismo: ' + fmtIndice(o.indice) + ' (' + fmtPct(o.indice - 100, 1, true) + ')');
    if (o.ic) l.push('Margen de error: entre ' + fmtIndice(o.ic.lo) + ' y ' + fmtIndice(o.ic.hi));
    l.push((o.brecha >= 0 ? 'Pagaron de más: ' : 'Pagaron de menos: ') + fmtPlata(Math.abs(o.brecha)) + ' (contra el precio de ' + otras + ')');
    l.push('Comparado: ' + fmtNum(o.qComp) + ' bultos en ' + fmtNum(o.cs.length) + ' ' + unidadCelda(d.momento, o.cs.length));
    l.push(o.pocaBase ? '⚠ Poca base: tomarlo con pinzas' : o.provisorio ? '⚠ Provisorio: más de la mitad de sus bultos todavía no tiene precio'
      : !o.firme ? 'La diferencia todavía puede ser casualidad' : 'Firme: el margen de error no toca el 100');
  } else l.push('Sin precio comparable: ' + motivoClase(d, K));
  const st = sinTxt(d, K);
  if (st) l.push(st);
  return l.join('\n');
}
function cabezaAncha(d, K, x, y, w, h) {
  const z = d.clases[K], o = d.deClase[K], ct = contraTxt(d, K), mx = w - 16;
  let s = '<g class="cpr-m" data-tip="' + escTip(tipClase(d, K)) + '">'
    + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="' + FONDO_CLASE + '"/>';
  s += texto(x + 10, y + 23, K, { tam: 17, peso: 700, color: COLOR.tinta });
  s += texto(x + 30, y + 22, queEntre([plU(d, z.n), fmtNum(z.n)], w - 38, 11.5), { tam: 11.5, peso: 600, color: COLOR.tinta });
  s += texto(x + 10, y + 40, queEntre([fmtParte(z.s) + ' del volumen', fmtParte(z.s) + ' del vol.', fmtParte(z.s)], mx, 11), { tam: 11, color: COLOR.tinta });
  if (ct) {
    s += texto(x + 10, y + 56, queEntre([ct.largo, ct.medio, ct.corto], mx, 11), { tam: 11, color: COLOR.tinta });
    s += texto(x + 10, y + 71, queEntre([estadoDe(o), estadoDe(o, true)], mx, 10.5), { tam: 10.5, color: COLOR.tinta2 });
  } else {
    s += texto(x + 10, y + 56, queEntre(['sin precio comparable', 'sin comparar'], mx, 11), { tam: 11, color: COLOR.tinta2 });
  }
  const st = sinTxt(d, K);
  // «16 no elegidos, 1 sin precio» no entra en el recuadro a 1.400: entonces, juntos, «17 sin comparar».
  const nSin = d.cruce[K].sin.n + d.cruce[K].noEleg.n;
  if (st) s += texto(x + 10, y + 85, queEntre([st, sinTxt(d, K, true), fmtNum(nSin) + ' sin comparar'], mx, 10.5), { tam: 10.5, color: COLOR.tinta2 });
  return s + '</g>';
}
function cabezaAngosta(d, K, x, y, w) {
  const z = d.clases[K], o = d.deClase[K], ct = contraTxt(d, K), mx = w - 16;
  const cl = plU(d, z.n);
  let s = '<g class="cpr-m" data-tip="' + escTip(tipClase(d, K)) + '">'
    + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="34" rx="6" fill="' + FONDO_CLASE + '"/>';
  s += texto(x + 8, y + 14, queEntre([K + ' · ' + cl + ' · ' + fmtParte(z.s) + ' del volumen', K + ' · ' + cl + ' · ' + fmtParte(z.s), K + ' · ' + fmtNum(z.n)], mx, 11.5),
    { tam: 11.5, peso: 600, color: COLOR.tinta });
  const l2 = ct ? [ct.largo + ' · ' + estadoDe(o), ct.medio + ' · ' + estadoDe(o), ct.medio + ' · ' + estadoDe(o, true), ct.corto + ' · ' + estadoDe(o, true), ct.corto]
    : ['sin precio comparable', 'sin comparar'];
  s += texto(x + 8, y + 28, queEntre(l2, mx, 11), { tam: 11, color: ct ? COLOR.tinta : COLOR.tinta2 });
  return s + '</g>';
}
function celdaCruce(d, K, T, cx, cy, cw, ch) {
  const z = d.cruce[K][T];
  const cs = d.clientes.filter((c) => c.clase === K && c.estado === T);
  let s = '<rect x="' + cx.toFixed(1) + '" y="' + cy + '" width="' + cw.toFixed(1) + '" height="' + ch + '" rx="6" fill="' + FONDO_TRAMO[T] + '"/>';
  // Un punto por cliente, del más grande al más chico: lleno si es sólido, hueco si no.
  const k = Math.max(3, Math.floor((cw - 24) / 13) + 1);
  const sobra = cs.length > 2 * k;
  const ver = sobra ? cs.slice(0, 2 * k - 2) : cs;
  ver.forEach((c, i) => {
    const px = cx + 12 + (i % k) * 13, py = cy + 14 + Math.floor(i / k) * 14;
    const extra = ['Clase ' + c.clase + ' · ' + TRAMO_TXT[T].t.toLowerCase() + ' (' + TRAMO_TXT[T].d + ')'];
    s += punto(px, py, { r: 4.5, color: c.o.indice >= 100 ? COLOR.mas : COLOR.menos, hueco: !c.solido, tip: tipCliente(c.o, extra), clave: c.clave });
  });
  if (sobra) s += texto(cx + cw - 7, cy + 32, '+' + fmtNum(cs.length - ver.length), { tam: 10.5, color: COLOR.tinta2, ancla: 'end' });
  const mx = cw - 14;
  if (!z.n) return s + texto(cx + 8, cy + 48, 'ninguno', { tam: 11, color: COLOR.tinta2 });
  s += texto(cx + 8, cy + 48, queEntre([plU(d, z.n), fmtNum(z.n)], mx, 11), { tam: 11, color: COLOR.tinta });
  s += texto(cx + 8, cy + 62, queEntre([fmtParte(z.s) + ' del volumen', fmtParte(z.s) + ' del vol.', fmtParte(z.s)], mx, 11), { tam: 11, color: COLOR.tinta2 });
  const b = z.brecha, pl = fmtPlataCorta(Math.abs(b));
  const lp = Math.abs(b) < 0.5 ? ['sin plata de más ni de menos', '$ 0'] : [(z.n === 1 ? 'pagó ' : 'pagaron ') + pl + (b < 0 ? ' de menos' : ' de más'), pl + (b < 0 ? ' de menos' : ' de más'), (b < 0 ? '-' : '+') + pl];
  s += texto(cx + 8, cy + 76, queEntre(lp, mx, 11), { tam: 11, color: COLOR.tinta2 });
  return s;
}
function dibujarCruce(d, X, Y, w) {
  const ancha = w >= 560;
  const G = 6;
  const RW = ancha ? Math.round(Math.max(140, Math.min(230, w * 0.26))) : 0;
  const x0 = X + (ancha ? RW + G : 0);
  const CW = (X + w - x0 - 2 * G) / 3;
  const CH = 88;
  let s = '', y = Y;
  s += texto(X, y + 14, queEntre(['¿Los grandes pagan mejor? Cada ' + u1(d) + ' contra los demás, por lo mismo', '¿Los grandes pagan mejor?'], w - 4, 12.5), { tam: 12.5, peso: 600, color: COLOR.tinta });
  s += texto(X, y + 30, queEntre(['El mismo producto, ' + (CUANDO[d.momento] || '') + ', contra los demás sin él', 'Contra los demás, por lo mismo'], w - 4, 11), { tam: 11, color: COLOR.tinta2 });
  y += 40;
  TRAMOS.forEach((T, j) => {
    const cx = x0 + j * (CW + G);
    s += texto(cx + CW / 2, y + 12, cortarTexto(TRAMO_TXT[T].t, CW - 6, 11.5), { tam: 11.5, peso: 600, color: COLOR.tinta, ancla: 'middle' });
    s += texto(cx + CW / 2, y + 26, cortarTexto(TRAMO_TXT[T].d, CW - 6, 10.5), { tam: 10.5, color: COLOR.tinta2, ancla: 'middle' });
  });
  y += 34;
  for (const K of CLASES) {
    if (!ancha) { s += cabezaAngosta(d, K, X, y, w); y += 38; }
    else s += cabezaAncha(d, K, X, y, RW, CH);
    TRAMOS.forEach((T, j) => { s += celdaCruce(d, K, T, x0 + j * (CW + G), y, CW, CH); });
    y += CH + G;
  }
  return { s, h: y - Y };
}

// ── LAS FICHAS, LOS AVISOS Y LAS NOTAS ────────────────────────────────────────────
function armarKpis(d) {
  const A = d.clases.A, c = d.conc, o = d.deClase.A;
  const k = [kpi('Hacen el 80% del volumen', plU(d, A.n), 'de ' + fmtNum(d.n) + ': son los A (juntos, ' + fmtParte(A.s) + ')')];
  if (d.n > 5) k.push(kpi('Los 5 más grandes', fmtParte(c.s5), 'del volumen; el más grande solo, ' + fmtParte(c.s1)));
  else k.push(kpi('El más grande', fmtParte(c.s1), 'del volumen: ' + d.clientes[0].nombre));
  k.push(kpi('Es como depender de', plU(d, Math.max(1, Math.round(c.equivalentes))), 'del mismo tamaño: cuanto menos, más depende de pocos'));
  const otras = otrasTxt(d, 'A');
  if (o.indice == null) k.push(kpi('Los A, en precio', '—', motivoClase(d, 'A')));
  else {
    k.push(kpi('Los A contra ' + otras, fmtPct(o.indice - 100, 1, true), 'pagan ' + (o.indice < 100 ? 'menos' : 'más') + ' por lo mismo · ' + estadoDe(o),
      o.solido ? (o.indice >= 100 ? 'mas' : 'menos') : ''));
  }
  return k;
}
function armarAvisos(d) {
  const av = [];
  const fu = d.fuera || { n: 0 };
  if (d.dentro) {
    // «Sólo los del cluster X»: la escalera, las clases y el precio son de sus clientes.
    // Con uno solo con remitos no hay «cada uno contra los otros» (revisión V1166: decía «sus 1 cliente»).
    const nDentro = d.n + d.sinMedir.length;
    av.push('Se mira **sólo el cluster «' + d.dentro + '»**: el volumen, las clases y el precio son de '
      + (nDentro === 1 ? 'su único cliente con remitos, y no hay otro del cluster con quién comparar su precio.'
        : 'sus ' + plural(nDentro, 'cliente', 'clientes') + ', y cada uno se compara contra los otros del cluster.')
      + (fu.n ? ' ' + (fu.n === 1 ? 'El otro cliente' : 'Los otros ' + fmtNum(fu.n) + ' clientes') + ' (' + fmtParte(fu.s) + ' del volumen de lo que se está mirando) no ' + (fu.n === 1 ? 'entra' : 'entran') + ' en ninguna cuenta.' : ''));
    if (d.delClusterSinRemitos.length) {
      const ns = d.delClusterSinRemitos;
      av.push((ns.length === 1 ? '**1 cliente del cluster** no tiene' : '**' + fmtNum(ns.length) + ' clientes del cluster** no tienen') + ' remitos en lo que se está mirando: '
        + ns.slice(0, 3).join(', ') + (ns.length > 3 ? ' y ' + fmtNum(ns.length - 3) + ' más' : '') + '.');
    }
  } else if (d.unidad === 'clusters') {
    if (d.base === 'elegidos') av.push('Se compara el precio **sólo entre los clusters elegidos**: cada uno contra los clientes de los otros clusters elegidos.');
    if (fu.n) {
      av.push('El 100% es lo de **los clusters elegidos**: ' + (fu.n === 1 ? '1 cliente' : fmtNum(fu.n) + ' clientes') + ' (' + fmtParte(fu.s) + ' del volumen de lo que se está mirando) no '
        + (fu.n === 1 ? 'está' : 'están') + ' en ninguno y no ' + (fu.n === 1 ? 'entra' : 'entran') + ' en la escalera'
        + (d.base === 'elegidos' ? ' ni en el precio.' : '; en el precio sí cuentan, entre los de afuera de cada cluster.'));
    }
  } else if (d.base === 'elegidos') {
    av.push(d.nElegidos
      ? 'Se compara el precio **sólo entre los clientes elegidos**: el volumen y las clases cuentan a todos, pero el precio sólo a los elegidos. '
        + (d.noElegidos === 1 ? 'El otro cliente no se compara (va en gris).' : 'Los otros ' + fmtNum(d.noElegidos) + ' clientes no se comparan (van en gris).')
      : 'Se compara el precio **sólo entre los clientes elegidos** y no hay ninguno elegido: el volumen y las clases están, pero sin precio. Elegí clientes arriba o volvé a «Todos los demás clientes».');
  }
  if ((d.eje === 'kg' || d.eje === 'bultos') && d.familias > 1) {
    av.push('Se están sumando **' + (d.eje === 'kg' ? 'kilos' : 'bultos') + ' de ' + fmtNum(d.familias) + ' familias distintas**: '
      + (d.eje === 'kg' ? 'un kilo de cereza y uno de sandía pesan lo mismo' : 'un bin de sandía y una caja de damasco cuentan igual')
      + ' en el volumen. Para mezclar familias, mejor «Valorizado»; si no, elegí una familia.');
  } else if (d.eje === 'bultos' && d.productos > 1) {
    av.push('Se están sumando **bultos de ' + fmtNum(d.productos) + ' productos distintos**: una caja de 5 kg y una de 10 cuentan igual. Para una familia, mejor «Kilos» o «Valorizado»; si no, elegí un producto.');
  }
  if (d.eje === 'kg' && d.qSinKg > 0) {
    av.push('**' + fmtNum(d.qSinKg) + ' bultos** (' + fmtParte(d.qSinKg / Math.max(d.qTot, 1)) + ' de lo remitido) no tienen los kilos: no cuentan en el volumen. Se cargan en «Kilos por bulto».');
  }
  if (d.eje === 'valor' && d.qSinValor > 0) {
    av.push('**' + fmtNum(d.qSinValor) + ' bultos** no se pudieron valorizar: de ese producto no hay ningún precio en lo que se está mirando. No cuentan en el volumen.');
  }
  if (d.n && d.sinMedir.length) {
    av.push('**' + plural(d.sinMedir.length, u1(d) + ' no entra', ((d && d.uN) || 'clientes') + ' no entran') + '** en el orden: ' + d.sinMedir[0].motivo + '. Están al final de la tabla.');
  }
  for (const nom of d.elegSinRemitos) av.push('**' + nom + '** (elegido) no tiene remitos en lo que se está mirando.');
  return av;
}
function armarNotas(d, par) {
  const notas = [];
  for (const K of CLASES) {
    const n = d.clases[K].n;
    if (n) notas.push('**' + K + ' · ' + CLASE_TXT[K].t + ' (' + plU(d, n) + '):** ' + CLASE_TXT[K].d);
  }
  // Lo que dice el cruce, sólo con los sólidos (con un hueco no se decide).
  const firmes = (K, T) => d.clientes.filter((c) => c.clase === K && c.estado === T && c.solido);
  const am = firmes('A', 'menos');
  if (am.length) {
    notas.push('**A que pagan menos que los demás: revisar los descuentos.** ' + nombres(am) + (am.length > 1 ? ': entre ' + (am.length === 2 ? 'los dos' : 'todos') + ', ' : ': ')
      + fmtPlata(-sumar(am, (c) => c.o.brecha)) + ' menos de lo que habrían pagado los demás por lo mismo.');
  }
  const cm = firmes('C', 'menos');
  if (cm.length) notas.push('**C que pagan menos: alinear el precio o dejarlos.** ' + nombres(cm) + '.');
  const cM = firmes('C', 'mas');
  if (cM.length) notas.push('**C que pagan más: hacerlos crecer.** ' + nombres(cM) + '.');
  // Por familia (o por producto).
  const gs = d.grupos.filter((g) => g.n > 0);
  if (gs.length > 1) {
    const fam = d.dim === 'familia';
    const dimTxt = fam ? 'familia' : 'producto', unaDim = fam ? 'una familia' : 'un producto';
    const lo = gs.slice().sort((a, b) => (a.nA - b.nA) || (b.tot - a.tot))[0], hi = gs.slice().sort((a, b) => (b.nA - a.nA) || (b.tot - a.tot))[0];
    const hace = (n) => (n === 1 ? 'hace ' : 'hacen ') + plU(d, n);
    // «Cambia» sólo si cambia: con el mismo número en todas, se dice eso.
    let t = lo.nA === hi.nA ? '**Por ' + (fam ? 'fruta' : 'producto') + ':** en cada ' + dimTxt + ' el 80% lo ' + hace(lo.nA) + '.'
      : '**Cambia según ' + (fam ? 'la fruta' : 'el producto') + ':** en ' + lo.g + ' el 80% lo ' + hace(lo.nA) + '; en ' + hi.g + ', ' + fmtNum(hi.nA) + '.';
    const nuevos = new Map();
    for (const g of gs) for (const k of g.nuevosA) { if (!nuevos.has(k)) nuevos.set(k, []); nuevos.get(k).push(g.g); }
    if (nuevos.size) {
      const ls = [...nuevos.entries()].map(([k, g]) => ({ c: d.clientes.find((x) => x.clave === k), g })).filter((x) => x.c)
        .sort((a, b) => a.c.puesto - b.c.puesto);
      const ns = ls.slice(0, 3).map((x) => x.c.nombre + ' (' + x.g.slice(0, 2).join(', ') + (x.g.length > 2 ? '…' : '') + ')');
      t += ' Son A en ' + unaDim + ' sin ser A en el total: ' + ns.join(', ') + (ls.length > 3 ? ' y ' + plural(ls.length - 3, 'más', 'más') : '') + '.';
    }
    notas.push(t);
  }
  if (d.tarde.length) {
    const ls = d.tarde.slice(0, 3).map((c) => c.nombre + ' (desde el ' + fmtFecha(c.primero) + ')');
    notas.push('**Empezaron más tarde y, por semana, llevan tanto como un A:** ' + ls.join(', ') + (d.tarde.length > 3 ? ' y ' + plural(d.tarde.length - 3, 'más', 'más') : '')
      + '. En el total quedan más abajo porque compraron menos semanas.');
  }
  const fuera = d.clientes.filter((c) => c.seguido && par && !par.dibujados.includes(c.clave));
  if (fuera.length) {
    notas.push('**Elegidos que no están en el dibujo:** ' + fuera.slice(0, 4).map((c) => c.nombre + ' (puesto ' + c.puesto + ', ' + c.clase + ', ' + fmtParte(c.s) + ')').join(', ')
      + (fuera.length > 4 ? ' y ' + plural(fuera.length - 4, 'más', 'más') : '') + '. Uno por uno, en la tabla.');
  }
  return notas;
}

// ── LAS TABLAS (la versión del dibujo para leer sin colores) ────────────────────────
const link = (clave, nombre) => ({ h: '<a class="cpr-at-cli" data-clave="' + esc(clave) + '" title="' + esc(nombre) + '">' + esc(nombre) + '</a>' });
function confianza(c, angosta) {
  if (c.estado === 'noEleg') return angosta ? { t: 'No elegido', tip: c.motivo } : 'No elegido';
  if (c.estado === 'sin') return angosta ? { t: 'Sin comparar', tip: c.motivo } : 'Sin comparar: ' + c.motivo;
  const o = c.o;
  const largo = o.pocaBase ? 'Poca base' : o.provisorio ? 'Provisorio: falta precio' : o.firme ? 'Firme' : 'Puede ser casualidad';
  return angosta ? { t: o.pocaBase ? 'Poca base' : o.provisorio ? 'Provisorio' : o.firme ? 'Firme' : 'Dudoso', tip: largo } : largo;
}
function tablaClientes(d, ancho, E) {
  const angosta = ancho < TABLA_ANGOSTA;
  const fX = angosta || d.eje !== 'valor' ? E.fmt : E.fmtLargo;
  const fP = angosta ? fmtPlataCorta : fmtPlata;
  const nivel = fmtPct(NIVEL_MARGEN * 100);
  const filas = [];
  for (const c of d.clientes) {
    const o = c.estado === 'sin' || c.estado === 'noEleg' ? null : c.o;
    filas.push({ clave: c.clave, clase: c.solido ? '' : 'cpr-at-dudoso', celdas: [
      fmtNum(c.puesto), link(c.clave, c.nombre), c.clase, fX(c.x), fmtParte(c.s), fmtParte(c.S1), E.fmt(c.porSemana),
      o ? { h: '<b>' + fmtIndice(o.indice) + '</b>' } : { t: '—', tip: c.motivo },
      o && o.ic ? fmtIndice(o.ic.lo) + ' a ' + fmtIndice(o.ic.hi) : '—',
      o ? { h: '<span style="color:' + (o.brecha >= 0 ? COLOR.mas : COLOR.menos) + '">' + (o.brecha >= 0 ? '+' : '−') + esc(fP(Math.abs(o.brecha))) + '</span>' } : '—',
      confianza(c, angosta),
    ] });
  }
  for (const a of d.sinMedir) {
    filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
      '—', link(a.clave, a.nombre), '—', '—', '—', '—', '—', '—', '—', '—', angosta ? { t: 'Sin medir', tip: a.motivo } : 'Sin medir: ' + a.motivo,
    ] });
  }
  return tablaHtml({
    ancho,
    columnas: [
      { t: '#', a: 'r', w: '5%' },
      { t: mayus(u1(d)), a: 'l', w: '20%' },
      { t: 'Clase', a: 'c', w: '6%', tip: 'A: los que juntos llevan el 80% del volumen; B: hasta el 95%; C: el resto' },
      { t: E.col, a: 'r', w: '11%', tip: d.eje === 'valor' ? 'Cada bulto a lo que se pagó por lo mismo esa semana, entre todos los clientes' : '' },
      { t: '% del total', a: 'r', w: '7%' },
      { t: 'Sumado', a: 'r', w: '7%', tip: 'Lo que llevan él y todos los que están arriba suyo' },
      { t: 'Por semana', a: 'r', w: '9%', chica: false, tip: 'Su volumen dividido por las semanas desde su primer remito' },
      { t: 'Índice', a: 'r', w: '7%', tip: '100 = lo que pagan los demás por lo mismo, en el mismo momento' },
      { t: 'Margen ' + nivel, a: 'r', w: '11%', chica: false, tip: 'Entre estos dos números está el índice ' + nivelTxt() + ': lo que puede moverse por casualidad' },
      { t: angosta ? 'De más/menos' : 'De más / de menos', a: 'r', w: '10%', tip: 'Lo que pagó contra lo que habrían pagado los demás por lo mismo' },
      { t: 'Confianza', a: 'l', w: '7%', partir: true, chica: false },
    ],
    filas,
    pie: d.n ? ['', 'Total: ' + plU(d, d.n), '', fX(d.tot), '100%', '', '', '', '', '', ''] : null,
    vacio: 'No hay ' + ((d && d.uN) || 'clientes') + ' en lo que se está mirando',
  });
}
function tablaCruce(d, ancho) {
  const filas = CLASES.map((K) => {
    const z = d.clases[K], o = d.deClase[K], cr = d.cruce[K];
    const celda = (T) => {
      const x = cr[T];
      if (!x.n) return '—';
      const ns = d.clientes.filter((c) => c.clase === K && c.estado === T).map((c) => c.nombre);
      const pl = Math.abs(x.brecha) < 0.5 ? '$ 0' : (x.brecha < 0 ? '−' : '+') + fmtPlataCorta(Math.abs(x.brecha));
      return { t: plU(d, x.n) + (x.solidos < x.n ? ' (' + plural(x.n - x.solidos, 'hueco', 'huecos') + ')' : '') + ' · ' + fmtParte(x.s) + ' · ' + pl, tip: ns.join(', ') };
    };
    const contra = o.indice == null ? motivoClase(d, K)
      : fmtIndice(o.indice) + ' (' + fmtPct(o.indice - 100, 1, true) + ' contra ' + otrasTxt(d, K) + ')' + (o.ic ? ', margen ' + fmtIndice(o.ic.lo) + ' a ' + fmtIndice(o.ic.hi) : '') + ' · ' + estadoDe(o);
    const sinN = cr.sin.n + cr.noEleg.n;
    return { celdas: [K, fmtNum(z.n), fmtParte(z.s), contra, celda('menos'), celda('igual'), celda('mas'), sinN ? sinTxt(d, K) + ' · ' + fmtParte(cr.sin.s + cr.noEleg.s) : '—'] };
  });
  return tablaHtml({
    ancho,
    columnas: [
      { t: 'Clase', a: 'c', w: '7%' },
      { t: mayus((d && d.uN) || 'clientes'), a: 'r', w: '8%' },
      { t: '% del volumen', a: 'r', w: '9%', chica: false },
      { t: 'La clase contra las otras', a: 'l', w: '22%', partir: true, tip: 'Lo que pagaron los de la clase contra lo que habrían pagado al precio de las otras clases, por lo mismo' },
      { t: TRAMO_TXT.menos.t + ' (' + TRAMO_TXT.menos.d + ')', a: 'l', w: '14%', partir: true },
      { t: TRAMO_TXT.igual.t + ' (' + TRAMO_TXT.igual.d + ')', a: 'l', w: '14%', partir: true },
      { t: TRAMO_TXT.mas.t + ' (' + TRAMO_TXT.mas.d + ')', a: 'l', w: '14%', partir: true },
      { t: 'Sin precio comparable', a: 'l', w: '12%', partir: true, chica: false },
    ],
    filas,
  });
}
function tablaGrupos(d, ancho, E) {
  const dimT = d.dim === 'familia' ? 'Familia' : 'Producto';
  const filas = d.grupos.map((g) => ({ celdas: [
    g.g, d.tot > 0 ? fmtParte(g.tot / d.tot) : '—', fmtNum(g.n),
    g.n ? plU(d, g.nA) : (d.eje === 'kg' ? 'sin kilos' : '—'),
    g.mayor ? link(g.mayor.clave, g.mayor.nombre) : '—', g.mayor ? fmtParte(g.mayor.s) : '—',
  ] }));
  return tablaHtml({
    ancho,
    columnas: [
      { t: dimT, a: 'l', w: '26%', partir: true },
      { t: '% del volumen', a: 'r', w: '12%' },
      { t: mayus((d && d.uN) || 'clientes'), a: 'r', w: '10%' },
      { t: 'Hacen el 80%', a: 'r', w: '14%' },
      { t: 'El más grande', a: 'l', w: '26%', partir: true },
      { t: 'Él solo', a: 'r', w: '12%', tip: 'Su parte del volumen ' + (d.dim === 'familia' ? 'de esta familia' : 'de este producto') },
    ],
    filas,
    vacio: 'Nada',
  });
}
function tablaLetras(d, ancho) {
  const gs = d.grupos.filter((g) => g.n > 0).slice(0, COLUMNAS_GRUPO);
  const ancha = Math.max(8, Math.floor(64 / Math.max(1, gs.length)));
  const filas = d.clientes.map((c) => ({ clave: c.clave, celdas: [link(c.clave, c.nombre), { h: '<b>' + c.clase + '</b>' },
    ...gs.map((g) => g.letras.get(c.clave) || '·')] }));
  return tablaHtml({
    ancho,
    columnas: [
      { t: mayus(u1(d)), a: 'l', w: '26%' },
      { t: 'En total', a: 'c', w: '10%' },
      ...gs.map((g, i) => ({ t: g.g, a: 'c', w: ancha + '%', tip: g.g, chica: i < 3 ? undefined : false })),
    ],
    filas,
  });
}
// ── CLUSTERS QUE SE PISAN: SIN ESCALERA ─────────────────────────────────────────────
// «“Uno” y “Dos” comparten 2 clientes; …»
export function pisadosTxt(d) {
  const ps = d.pisados || [];
  const uno = (p) => '«' + p.nombreA + '» y «' + p.nombreB + '» comparten ' + plural(p.n, 'cliente', 'clientes');
  return ps.slice(0, 4).map(uno).join('; ') + (ps.length > 4 ? '; y ' + plural(ps.length - 4, 'par más', 'pares más') : '');
}
function dibujarPisados(d, ancho, E) {
  const angosta = ancho < TABLA_ANGOSTA;
  const nivel = fmtPct(NIVEL_MARGEN * 100);
  const filas = d.cada.map((c) => ({ clave: c.clave, clase: c.o && c.o.solido ? '' : 'cpr-at-dudoso', celdas: [
    link(c.clave, c.nombre), c.nClientes != null ? fmtNum(c.nClientes) : '—', (angosta || d.eje !== 'valor' ? E.fmt : E.fmtLargo)(c.x), fmtParte(c.s),
    c.o ? { h: '<b>' + fmtIndice(c.o.indice) + '</b>' } : { t: '—', tip: c.motivo },
    c.o && c.o.ic ? fmtIndice(c.o.ic.lo) + ' a ' + fmtIndice(c.o.ic.hi) : '—',
    c.o ? estadoDe(c.o, angosta) : (angosta ? { t: 'Sin comparar', tip: c.motivo } : 'Sin comparar: ' + c.motivo),
  ] }));
  const tabla = '<div class="cpr-lbl">Cada cluster por su lado (no se suman)</div>' + tablaHtml({
    ancho,
    columnas: [
      { t: 'Cluster', a: 'l', w: '26%', partir: true },
      { t: 'Clientes', a: 'r', w: '9%' },
      { t: E.col, a: 'r', w: '14%' },
      { t: '% del volumen', a: 'r', w: '10%', tip: 'Su parte del volumen de los clientes de los clusters elegidos, contando a cada cliente una vez. No se suman: los que comparten clientes pasan del 100%' },
      { t: 'Índice', a: 'r', w: '9%', tip: '100 = lo que pagan los clientes de afuera del cluster por lo mismo, en el mismo momento' },
      { t: 'Margen ' + nivel, a: 'r', w: '14%', chica: false, tip: 'Entre estos dos números está el índice ' + nivelTxt() + ': lo que puede moverse por casualidad' },
      { t: 'Confianza', a: 'l', w: '18%', partir: true },
    ],
    filas,
    vacio: 'No hay clusters en lo que se está mirando',
  });
  return resultado({
    vacio: { titulo: 'Los clusters elegidos se pisan: no se puede leer como Pareto',
      texto: pisadosTxt(d) + '. Un cliente que está en dos clusters sumaría dos veces y la escalera pasaría del 100%: las clases A, B y C no querrían decir nada. Para verlo como Pareto, elegí arriba clusters que no compartan clientes. Abajo, cada cluster por su lado.' },
    kpis: [kpi('Clientes en más de un cluster', fmtNum(d.compartidos), 'de los clusters elegidos: cada uno sumaría en todos los suyos')],
    tabla,
    avisos: armarAvisos(d),
  });
}

function armarTabla(d, ancho, E) {
  let h = '<div class="cpr-lbl">Cada ' + u1(d) + ', del más grande al más chico</div>' + tablaClientes(d, ancho, E)
    + '<div class="cpr-lbl" style="margin-top:14px">El cruce: cada clase por precio, contra los demás</div>' + tablaCruce(d, ancho);
  const gs = d.grupos.filter((g) => g.n > 0);
  if (gs.length > 1) {
    const dimP = d.dim === 'familia' ? 'familia' : 'producto';
    h += '<div class="cpr-lbl" style="margin-top:14px">Por ' + dimP + ': cuántos hacen el 80% en ' + (d.dim === 'familia' ? 'cada una' : 'cada uno') + '</div>' + tablaGrupos(d, ancho, E)
      + '<div class="cpr-lbl" style="margin-top:14px">La letra de cada ' + u1(d) + ' en cada ' + dimP
      + (gs.length > COLUMNAS_GRUPO ? ' (las ' + COLUMNAS_GRUPO + ' más grandes)' : '') + '</div>' + tablaLetras(d, ancho);
  }
  return h;
}

export default pareto;
