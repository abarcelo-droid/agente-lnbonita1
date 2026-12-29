// src/servicios/sg_precios_h_calor.js
// ══ HERRAMIENTA · MAPA DE CALOR CLIENTE × PRODUCTO (V1165) ═══════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera clientes
// con otros... producto por producto».
//
// ES LA RESPUESTA DIRECTA A «PRODUCTO POR PRODUCTO». La matriz de 4 cuadrantes dice si un
// cliente paga más o menos EN GENERAL; este mapa abre ese número en sus productos. Una fila por
// cliente, una columna por familia (por producto, si se eligió una familia; por semana, si se
// eligió un producto) y en cada casillero cuánto pagó ese cliente por eso contra lo que pagaron
// los demás por lo mismo en el mismo momento.
//
// DE DÓNDE SALE. Es el «heatmap» cliente × producto de las herramientas de pricing (el Data
// Analyzer de Pricefx, Vendavo, PROS) y la «highlight table» de Tableau: una tabla de dos
// entradas con el valor como color, en una escala DIVERGENTE centrada en un número que significa
// algo —acá el 100, «como los demás»— y con el mínimo, el centro y el máximo FIJOS (80, 100, 120):
// si la escala se estirara a lo que haya, el mismo color querría decir otra cosa con cada
// filtro. El número va escrito adentro porque el color solo es malo para diferencias finas (el
// «Visual Vocabulary» del Financial Times). Contesta dos preguntas a la vez: ¿el problema es UN
// CLIENTE en todo (una fila roja) o UN PRODUCTO en todos (una columna roja)?
//
// EL CASILLERO. Para el cliente c y la columna j, con las celdas comparables de c que caen en j
// (producto × semana, contra los DEMÁS sin él: comparables() de la base):
//     índice = Σ lo que pagó / Σ (precio de los demás × sus bultos) × 100
// Es el mismo cociente de sumas que el índice general, recortado a esa columna. NO es el
// promedio de los desvíos semana por semana: eso le daría el mismo peso a una semana de 5 bultos
// que a una de 500. Adentro de una familia cada producto se compara contra el MISMO producto, así
// que llevar la caja cara no es pagar más.
//
// «TODO» es el índice general de comparables(): el MISMO número que la matriz. No es el promedio
// de la fila —pesa más lo que más plata movió— y entra también lo que no cupo en el ancho.
//
// CUÁNTO CREERLE. Un casillero con menos de 10 bultos para comparar, o con más de la mitad de lo
// que llevó sin precio todavía (provisorio, la misma regla que el índice general), va en gris y
// cursiva, SIN color: está para no esconderlo, no para decidir con él. «Todo» va en gris con la
// regla de la matriz (hueco = !solido: poca base, provisorio o que todavía puede ser casualidad),
// para que un cliente no sea firme acá y dudoso allá. El margen de cada casillero es el de la base
// (semanas enteras, piso de la cartera, 95%). Y las tres maneras de NO tener número se
// distinguen, porque dicen cosas distintas:
//   · «·»   llevó con precio, pero nadie más llevó lo mismo en el mismo momento;
//   · «s/p» llevó, pero todo sin precio todavía (consignación sin liquidar: cuenta en el volumen
//           y nunca en el precio);
//   · vacío no llevó: un hueco en blanco es una venta que no se hizo.
//
// ABAJO NO VA UN PROMEDIO, a propósito: cada cliente se mide contra los demás, así que el
// promedio ponderado de una columna da siempre cerca de 100 y no dice nada (con los datos de
// prueba, entre 99,8 y 100,8 en todas las familias). Va cuántos clientes se pudieron medir y del
// más bajo al más alto sin los de poca base, contado sobre TODOS los medidos y no sólo los que
// entran en pantalla: lo que se dice de un producto no puede cambiar porque se vean 15 filas o 30.
//
// LA FILA Y LA COLUMNA. Una fila toda roja es un cliente que paga menos en todo: es un tema de
// condiciones con ESE cliente. Una columna casi toda roja es un producto donde el precio que
// pagan unos pocos (casi siempre los grandes) no lo sostiene el resto. Una columna no puede ser
// roja ENTERA: en cada semana, el que más paga siempre paga más que el promedio de los demás.

import {
  aRedondo, cerrarSuma, cerrarSumas, comparables, porCliente, valorDeBulto, ventanaDe, ventanaTxt, margenIndice, hashTexto, MIN_CELDAS,
  NIVEL_MARGEN, nivelTxt, COBERTURA_MINIMA, anchoTexto, cortarTexto, renglones,
  fmtNum, fmtPlata, fmtPct, fmtIndice, fmtDia, colorDesvio, COLOR, esc, escTip, texto, svgDoc,
  tablaHtml, kpi, resultado, sinDatos, tipCliente, corto,
} from './sg_precios_analisis.js';

export const MIN_BULTOS_CASILLERO = 10;   // menos bultos que esto para comparar: «poca base»
export const ANCHO_MIN_COLUMNA = 56;      // por debajo de esto el número ya no se lee
const ANCHO_MAX_COLUMNA = 128;
const ALTO_FILA = 26;                     // casillero de 24 px + 2 de aire
const ALTO_PIE = 22;
const ANCHO_TODO = 60;
const SEP_TODO = 10;
const FILAS_DEF = 15;

const MOMENTO_TXT = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };
const VENTANAS = { dia: ['día', 'días'], semana: ['semana', 'semanas'], mes: ['mes', 'meses'] };

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const r1 = (v) => Math.round(v * 10) / 10;

// ── Qué son las columnas ────────────────────────────────────────────────────────────
// Sin familia elegida, las familias. Con familia, sus productos. Con un producto elegido, una
// sola columna de producto no dice nada: las columnas pasan a ser los momentos de comparación
// (las semanas, o los días o los meses, según «Comparar en»), en orden.
export function modoColumnas(ctx) {
  const o = (ctx && ctx.opc) || {};
  if (o.familia && o.producto && ctx.momento !== 'periodo') return 'ventanas';
  if (o.familia) return 'productos';
  return 'familias';
}
function nombresDe(modo, momento) {
  if (modo === 'familias') return { uno: 'familia', varios: 'familias', los: 'las', otros: 'otras', ese: 'esa', un: 'una' };
  if (modo === 'productos') return { uno: 'producto', varios: 'productos', los: 'los', otros: 'otros', ese: 'ese', un: 'un' };
  const v = VENTANAS[momento] || VENTANAS.semana;
  const fem = momento !== 'dia' && momento !== 'mes';
  return { uno: v[0], varios: v[1], los: fem ? 'las' : 'los', otros: fem ? 'otras' : 'otros', ese: fem ? 'esa' : 'ese', un: fem ? 'una' : 'un' };
}
function etiquetaColumna(modo, momento, key, familia) {
  if (modo === 'ventanas') {
    if (momento === 'mes') return { t: ventanaTxt(key, 'mes'), largo: ventanaTxt(key, 'mes') };
    if (momento === 'dia') return { t: fmtDia(key), largo: ventanaTxt(key, 'dia') };
    return { t: 'sem. ' + fmtDia(key), largo: ventanaTxt(key, 'semana') };
  }
  const t = key || '(sin nombre)';
  return { t, largo: modo === 'productos' && familia ? familia + ' · ' + t : t };
}

// ── Contraste del número sobre el color ─────────────────────────────────────────────
// El número va en tinta oscura sobre lo claro y en blanco sobre lo muy intenso: se elige el que
// más contraste da (WCAG). Con la escala de la base gana siempre la tinta —en el rojo más fuerte,
// 5,3 a 1 contra 3,3 a 1 del blanco—, pero la regla queda por si la escala cambia.
function luminancia(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  const lin = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
export function contraste(a, b) {
  const la = luminancia(a), lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export function tintaSobre(fondo) {
  return contraste(fondo, '#ffffff') > contraste(fondo, COLOR.tinta) ? '#ffffff' : COLOR.tinta;
}

// Medir, cortar y partir texto, y escribirlo: las piezas de la base (anchoTexto, cortarTexto,
// renglones, texto). Acá casi todo va centrado en su casillero, así que el ancla de oficio es
// «middle».
const tx = (x, y, s, o = {}) => texto(x, y, s, { ancla: 'middle', ...o });
const atrTip = (tip) => ' data-tip="' + escTip(tip) + '"';
const atrClave = (k) => ' data-clave="' + esc(k) + '"';

// Rojo, nada o verde, como lo pinta colorDesvio (blanco a menos de medio punto del 100).
const lado = (i) => (i < 99.5 ? -1 : i > 100.5 ? 1 : 0);

// ── Un casillero: cliente × columna ─────────────────────────────────────────────────
// x: lo remitido (todo, con o sin precio); y: lo comparable (las celdas de comparables()).
// sigma: la casualidad de la cartera (comparables().dispersion), el piso del margen.
// Gris («poca», con su `duda`): menos de 10 bultos para comparar, o más de la mitad de lo que
// llevó sin precio todavía (provisorio: lo que se liquida primero no tiene por qué parecerse a
// lo que falta; la misma regla que el índice general).
function casillero(x, y, semilla, sigma) {
  if (!x || !(x.q > 0)) return { estado: 'nada', q: 0, qP: 0, qSin: 0, qRaro: 0, qComp: 0 };
  const rem = { q: x.q, qP: x.qP, qSin: x.qSin, qRaro: x.qRaro };
  if (y && y.aRef > 0) {
    // El margen, el MISMO del índice general: semanas enteras, piso de la cartera, 95%, semilla fija.
    const ic = y.celdas.length >= MIN_CELDAS ? margenIndice(y.celdas, { semilla: hashTexto(semilla), sigma }) : null;
    const provisorio = aRedondo(x.qP / x.q) < COBERTURA_MINIMA;
    const duda = y.qComp < MIN_BULTOS_CASILLERO ? 'base' : provisorio ? 'provisorio' : '';
    return { ...rem, estado: duda ? 'poca' : 'medido', duda, provisorio, qComp: y.qComp,
      imp: y.imp, aRef: y.aRef, indice: aRedondo(y.imp / y.aRef * 100), brecha: aRedondo(y.imp - y.aRef, y.aRef),
      ventanas: y.ventanas.size, nCeldas: y.celdas.length, ic, firme: !!(ic && (ic.lo > 100 || ic.hi < 100)) };
  }
  return { ...rem, estado: x.qP > 0 ? 'sinref' : 'sinprecio', qComp: 0 };
}
const conNumero = (cs) => cs.estado === 'medido' || cs.estado === 'poca';

function motivoCliente(c, T) {
  if (!(c.qP > 0)) {
    if (c.qRaro > 0 && c.qSin > 0) return 'sin precio todavía, o con un precio raro que quedó afuera';
    if (c.qRaro > 0) return 'su precio quedó afuera por raro';
    return 'todo sin precio todavía';
  }
  return T.ningunOtro + ' llevó lo mismo en el mismo momento';
}

// ── Clientes o clusters: las palabras ───────────────────────────────────────────────
// Con «Comparar: Clusters» cada fila es un cluster y se compara contra los clientes de afuera
// (los de ningún cluster suyo). Las palabras salen del contexto (unidadTxt, baseTxt,
// ningunOtroTxt): con clientes dicen exactamente lo de siempre.
const may = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function textosDe(ctx) {
  const cl = ctx.unidad === 'clusters';
  const elegidos = ctx.base === 'elegidos';
  const uno = ctx.unidadTxt ? ctx.unidadTxt(1) : 'cliente', varios = ctx.unidadTxt ? ctx.unidadTxt(2) : 'clientes';
  return {
    cl, uno, varios, Varios: may(varios),
    baseCluster: ctx.baseCluster ? ctx.baseCluster.nombre : null,
    baseTxt: ctx.baseTxt || (elegidos ? 'los elegidos' : 'todos los demás'),
    ningunOtro: ctx.ningunOtroTxt || (elegidos ? 'ningún otro elegido' : 'nadie más'),
    // En el globito de «·»: con clientes, como siempre; con clusters o adentro de un cluster, LA razón.
    nadie: cl || ctx.baseCluster ? ctx.ningunOtroTxt : 'nadie más',
    // Contra quién se compara cada cluster, con la base restringida (V1168): «los clientes de los
    // otros clusters elegidos», no los de afuera. Con «Contra: todos», null: la nota dice lo de siempre.
    otros: cl && elegidos ? ctx.otrosTxt || 'los clientes de los otros clusters elegidos' : null,
  };
}

const calor = {
  id: 'calor',
  titulo: 'Mapa de calor cliente × producto',
  corto: 'Cliente × producto',
  grupo: 'precio',
  orden: 3,
  origen: 'El mapa de calor cliente × producto de las herramientas de pricing (el «heatmap» de Pricefx, Vendavo y PROS; la «highlight table» de Tableau): cada casillero es el índice comparable de ese cliente en ese producto, pintado con una escala fija centrada en 100.',
  pregunta: 'Producto por producto, ¿cuánto paga cada cliente contra los demás? El que paga menos, ¿paga menos en todo o en un producto?',
  comoSeLee: [
    'Cada fila es un cliente y cada columna una familia (si elegís una familia, sus productos; si elegís un producto, sus semanas, o sus días o meses según «Comparar en»). El número es lo que pagó contra lo que pagaron **los demás por lo mismo en el mismo momento**: 100 = igual, 108 = 8% más, 93 = 7% menos.',
    '**Verde azulado**, paga más que los demás; **rojo**, paga menos; casi blanco, igual. Cuanto más fuerte el color, más lejos de 100; de 80 para abajo y de 120 para arriba ya no se pone más fuerte.',
    'Un número **gris en cursiva** no es para decidir: en un casillero, menos de ' + MIN_BULTOS_CASILLERO + ' bultos para comparar o más de la mitad de lo que llevó todavía sin precio; en «Todo», lo que la matriz dibuja hueco (poca base, provisorio o que todavía puede ser casualidad). El globito dice cuál. Un **«·»** quiere decir que nadie más llevó lo mismo en el mismo momento; **«s/p»**, que está todo sin precio todavía; vacío, que no llevó.',
    '**Todo** es el cliente con todos sus productos juntos, también los que no entran en el ancho. No es el promedio de la fila: pesa más lo que más plata movió.',
    'Se ven los clientes que más llevan, medido en lo que vale lo que llevó a precio de esa semana (un bin de sandía y una caja de damasco no se suman como dos bultos); los **elegidos** entran siempre, con una raya a la izquierda del nombre. Lo que no entra se avisa y está en la tabla, completo.',
    'Abajo de cada columna: cuántos clientes se pudieron medir y **del más bajo al más alto**, sin contar los que van en gris.',
    'El globito de cada casillero trae el **margen de error** (' + fmtPct(NIVEL_MARGEN * 100) + ', «' + nivelTxt() + '»): si no toca el 100 es firme; si lo cruza, puede ser casualidad.',
    'Un clic en un nombre o en un casillero abre la ficha del cliente.',
  ],
  usa: ['momento', 'base'],
  // Compara clientes o clusters (cada cluster contra los clientes de afuera: AN/specs/CLUSTERS_BASE.md).
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'filas', t: 'Clientes que se ven', tipo: 'seg', def: '15', opciones: [{ v: '15', t: 'Los 15 que más llevan' }, { v: '30', t: 'Los 30' }, { v: 'todos', t: 'Todos' }] },
    { id: 'orden', t: 'Ordenar', tipo: 'seg', def: 'volumen', opciones: [{ v: 'volumen', t: 'Por volumen' }, { v: 'indice', t: 'Por precio' }] },
  ],

  analizar(ctx, op = {}) {
    const modo = modoColumnas(ctx);
    const momento = ctx.momento, base = ctx.base;
    const comp = comparables(ctx);
    const pc = porCliente(ctx);
    const valor = valorDeBulto(ctx);
    const T = textosDe(ctx);
    // Con «sólo los elegidos», los demás no se miden: ni filas ni columnas de ellos. La base mira
    // el CLIENTE de cada renglón (enBase); la fila es la UNIDAD (un cliente o un cluster) y entra si
    // está elegida (esSeguido). Con clientes, las dos cosas son la misma.
    const entra = (u) => base !== 'elegidos' || ctx.esSeguido(u);
    const enBase = ctx.enBase || entra;
    const unidadesDe = ctx.unidadesDe || ((k) => [k]);
    // Con clusters, todos elegidos (lo de oficio) no es «elegir»: ninguna fila se marca.
    const marcado = (u) => ctx.esSeguido(u) && !(T.cl && ctx.seguidos.length >= (ctx.unidades || []).length);

    // 1) Lo remitido por cliente y columna, con precio o sin él: para separar «no llevó» de
    //    «sin precio» y de «nadie con quién comparar», y para ordenar las columnas por volumen.
    //    El volumen es VALORIZADO (cada bulto a lo que se pagó por lo mismo esa semana, la base):
    //    un bin de sandía y una caja de damasco no se suman como dos bultos, y la consignación
    //    pesa lo que vale. Los bultos quedan para mostrar, no para ordenar.
    //    Con clusters, cada renglón va a cada cluster de su cliente (lo suyo de cada uno), pero a
    //    la columna UNA sola vez: un cliente de dos clusters no duplica lo remitido de un producto.
    //    Las columnas y su volumen salen de lo que se MIRA (V1168): de los renglones que suman a
    //    alguna fila. Con «Contra: todos», el cliente de un cluster sacado arriba sigue en la base
    //    (es de «los demás» de cada uno, y eso lo pone comparables()), pero lo que llevó sólo él no
    //    es una columna: sería una columna vacía, con un motivo inventado, de un cluster que no se
    //    ve. Con clientes, y adentro de un cluster, sumar a una fila es lo mismo que estar en la base.
    const deItem = new Map();
    const colDeFila = modo === 'familias' ? (r) => r.familia : modo === 'productos' ? (r) => r.producto : (r) => ventanaDe(r.fecha, momento);
    const rem = new Map(), cols = new Map();
    for (const r of ctx.filas) {
      if (!deItem.has(r.item)) deItem.set(r.item, { familia: r.familia, producto: r.producto });
      const enLaBase = enBase(r.clave);
      const us = unidadesDe(r.clave).filter(entra);
      if (!us.length) continue;
      const k = colDeFila(r);
      if (enLaBase) {
        let c = cols.get(k);
        if (!c) { c = { key: k, familia: r.familia, q: 0, qP: 0, qSin: 0, vv: 0 }; cols.set(k, c); }
        c.q += r.q;
        c.vv += r.q * (valor(r) || 0);
        if (r.conPrecio) c.qP += r.q; else if (!r.raro) c.qSin += r.q;
      }
      for (const u of us) {
        let m = rem.get(u);
        if (!m) { m = new Map(); rem.set(u, m); }
        let x = m.get(k);
        if (!x) { x = { q: 0, qP: 0, qSin: 0, qRaro: 0 }; m.set(k, x); }
        x.q += r.q;
        if (r.conPrecio) x.qP += r.q; else if (r.raro) x.qRaro += r.q; else x.qSin += r.q;
      }
    }
    for (const c of cols.values()) cerrarSumas(c);
    for (const m of rem.values()) for (const x of m.values()) cerrarSumas(x);

    // 2) Lo comparable: las celdas de comparables() (producto × momento, contra los demás sin
    //    él), sumadas por columna. Nada se recalcula: la referencia de cada celda es la de la base.
    const colDeCelda = modo === 'ventanas' ? (c) => c.ventana
      : (c) => { const f = deItem.get(c.item) || {}; return modo === 'familias' ? f.familia : f.producto; };
    const comparado = new Map();
    for (const o of comp.values()) {
      const m = new Map();
      for (const c of o.celdas) {
        const k = colDeCelda(c);
        let y = m.get(k);
        if (!y) { y = { imp: 0, aRef: 0, qComp: 0, celdas: [], ventanas: new Set() }; m.set(k, y); }
        y.imp += c.imp; y.aRef += c.aRef; y.qComp += c.qP; y.celdas.push(c); y.ventanas.add(c.ventana);
      }
      for (const y of m.values()) y.qComp = cerrarSuma(y.qComp);
      comparado.set(o.clave, m);
    }

    // Las columnas: por volumen valorizado (todo lo remitido), o en orden de fecha si son momentos.
    const columnas = [...cols.values()]
      .sort(modo === 'ventanas' ? (a, b) => cmp(a.key, b.key) : (a, b) => (b.vv - a.vv) || (b.q - a.q) || cmp(a.key, b.key))
      .map((c) => ({ ...c, ...etiquetaColumna(modo, momento, c.key, c.familia) }));

    // 3) Cada cliente, con sus casilleros.
    const clientes = [];
    for (const c of pc.values()) {
      if (!entra(c.clave)) continue;
      const o = comp.get(c.clave);
      const medido = !!(o && o.indice != null);
      const remC = rem.get(c.clave) || new Map(), compC = comparado.get(c.clave) || new Map();
      const casilleros = new Map();
      for (const col of columnas) casilleros.set(col.key, casillero(remC.get(col.key), compC.get(col.key), c.clave + '|' + col.key, comp.dispersion));
      clientes.push({
        clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, qRaro: c.qRaro, vv: c.vv,
        nClientes: c.nClientes,
        seguido: marcado(c.clave), medido,
        indice: medido ? o.indice : null, brecha: medido ? o.brecha : null, ic: medido ? o.ic : null,
        qComp: o ? o.qComp : 0, nCeldas: o ? o.celdas.length : 0, cobertura: o ? o.cobertura : 0,
        cobPrecio: c.cobPrecio, momento,
        pocaBase: medido ? o.pocaBase : true, firme: medido ? o.firme : false,
        provisorio: medido ? o.provisorio : false, solido: medido ? o.solido : false,
        motivo: medido ? '' : motivoCliente(c, T),
        casilleros,
      });
    }

    // 4) Lo de cada columna, sobre TODOS los clientes medidos (no sólo los que se ven).
    for (const col of columnas) {
      const con = clientes.filter((cl) => conNumero(cl.casilleros.get(col.key)));
      const firmes = con.filter((cl) => cl.casilleros.get(col.key).estado === 'medido')
        .map((cl) => ({ clave: cl.clave, nombre: cl.nombre, indice: cl.casilleros.get(col.key).indice }))
        .sort((a, b) => (a.indice - b.indice) || cmp(a.clave, b.clave));
      col.nMedidos = con.length;
      col.nConBase = firmes.length;
      col.lo = firmes.length ? firmes[0] : null;
      col.hi = firmes.length ? firmes[firmes.length - 1] : null;
      col.rango = firmes.length >= 2 ? col.hi.indice - col.lo.indice : null;
      col.nRojos = firmes.filter((f) => lado(f.indice) < 0).length;
      col.nVerdes = firmes.filter((f) => lado(f.indice) > 0).length;
      col.sinComparar = con.length === 0;
      col.motivo = !col.sinComparar ? '' : col.qP > 0 ? 'nadie llevó lo mismo en el mismo momento que otro ' + T.uno : 'todo sin precio todavía';
    }
    // La columna «Todo»: lo mismo con el índice general de cada cliente. Lo que va en gris es lo que
    // la matriz dibuja hueco (!solido), y eso no entra en «del más bajo al más alto».
    const conTodo = clientes.filter((cl) => cl.medido);
    const firmesTodo = conTodo.filter((cl) => cl.solido)
      .map((cl) => ({ clave: cl.clave, nombre: cl.nombre, indice: cl.indice }))
      .sort((a, b) => (a.indice - b.indice) || cmp(a.clave, b.clave));
    const todo = {
      nMedidos: conTodo.length, nConBase: firmesTodo.length,
      lo: firmesTodo[0] || null, hi: firmesTodo[firmesTodo.length - 1] || null,
      rango: firmesTodo.length >= 2 ? firmesTodo[firmesTodo.length - 1].indice - firmesTodo[0].indice : null,
    };

    // 5) Qué filas se ven: los que más llevan (todo lo remitido, con precio o sin él, VALORIZADO:
    //    las familias se mezclan) y los elegidos siempre. Después, el orden pedido.
    const porVolumen = (a, b) => (b.vv - a.vv) || (b.q - a.q) || cmp(a.nombre, b.nombre) || cmp(a.clave, b.clave);
    const porVol = clientes.slice().sort(porVolumen);
    const tope = op.filas === 'todos' ? null : (Number(op.filas) > 0 ? Math.floor(Number(op.filas)) : FILAS_DEF);
    const visibles = new Set(porVol.filter((cl, i) => tope == null || i < tope || cl.seguido).map((cl) => cl.clave));
    const porIndice = (a, b) => (Number(b.medido) - Number(a.medido))
      || (a.medido && b.medido ? b.indice - a.indice : 0) || porVolumen(a, b);
    const enOrden = op.orden === 'indice' ? clientes.slice().sort(porIndice) : porVol;
    for (const cl of enOrden) cl.visible = visibles.has(cl.clave);
    const extra = porVol.filter((cl, i) => tope != null && i >= tope && cl.seguido).length;
    // Lo que se mira (V1168): con clusters, los renglones de los clientes de los clusters elegidos;
    // con clientes, todos los renglones.
    const enUnidad = ctx.enUnidad || (() => true);
    const mirado = ctx.filas.filter((r) => enUnidad(r.clave));

    return {
      modo, momento, base, txt: T, nombres: nombresDe(modo, momento), orden: op.orden === 'indice' ? 'indice' : 'volumen',
      familia: ctx.opc.familia || '', producto: ctx.opc.producto || '',
      columnas, todo, clientes: enOrden, tope, extraElegidos: extra,
      medidos: conTodo.length,
      hayFilas: ctx.filas.length > 0,
      // «Todo sin precio» es de lo que se mira, sobre sus renglones (V1168). Si los clusters elegidos
      // no tienen ni un remito no es eso (antes, sumar nada daba 0 y lo decía): es que no tienen
      // remitos, y lo dice textoVacio. Si lo suyo está todo sin precio, lo está aunque los de afuera
      // tengan precio. Con clientes son todos los renglones: lo de siempre.
      todoSinPrecio: mirado.length > 0 && !mirado.some((r) => r.conPrecio),
      faltan: ctx.seguidos.filter((k) => !pc.has(k)).map((k) => ({ clave: k, nombre: ctx.nombre(k) })),
      // Con «sólo los elegidos», los que no lo son no se comparan ni se muestran: se cuentan. Con
      // clusters siempre es 0 (V1168: entran sólo los elegidos), y la base restringida la avisa el
      // registro para todas las herramientas (ctx.avisoBase).
      noElegidos: base === 'elegidos' ? [...pc.keys()].filter((k) => !ctx.esSeguido(k)).length : 0,
      // Con clusters, cuántos se sacaron arriba (V1168): con uno solo elegido, el vacío dice que se
      // elija otro arriba, y no que se arme otro cluster ni que no hay nadie afuera.
      sacados: T.cl ? (ctx.sacados || []).length : 0,
      // Con clusters: cuántos clientes con remitos están en más de un cluster.
      compartidos: T.cl ? new Set(ctx.filas.map((r) => r.clave).filter((k) => unidadesDe(k).length > 1)).size : 0,
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    if (!d.hayFilas) {
      return sinDatos('No hay remitos para mirar', 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    }
    if (!d.medidos) {
      // Nada se puede comparar, pero cada cliente va a la tabla con su motivo.
      return resultado({ vacio: { titulo: 'No hay con qué comparar', texto: textoVacio(d) }, tabla: tablaCalor(d, W), avisos: avisosCalor(d, [], []) });
    }
    const N = d.nombres;
    const filas = d.clientes.filter((c) => c.visible);
    const colsMedidas = d.columnas.filter((c) => !c.sinComparar);

    // ── A lo ancho: el nombre, las columnas que entran (≥ 56 px cada una) y «Todo» ──
    const total = W - 8 - SEP_TODO - ANCHO_TODO - 2;   // lo que se reparten el nombre y las columnas
    const maxCols = Math.max(1, Math.floor((total - 96) / ANCHO_MIN_COLUMNA));
    // Si no entran todas: las de más volumen; si son semanas, las últimas (lo más nuevo).
    const vis = colsMedidas.length <= maxCols ? colsMedidas
      : d.modo === 'ventanas' ? colsMedidas.slice(-maxCols) : colsMedidas.slice(0, maxCols);
    const nColOcultas = colsMedidas.length - vis.length;
    // El nombre se lleva lo que pide el más largo (de 96 a 210 px) sin bajar ninguna columna de
    // 56; las columnas, lo que queda (hasta 128: más ancha ya no se lee mejor). También pide lo
    // del rótulo del pie, «Del más bajo al más alto»: si hay lugar, va entero y no abreviado.
    const pideNombre = Math.ceil(Math.max(anchoTexto('Del más bajo al más alto', 11) + 6,
      ...filas.map((c) => anchoTexto(c.nombre, 11.5) + 16)));
    // Y las columnas piden lo de su palabra más larga a 10 px (hasta 128): a 360 px «DAMASCO» entra
    // entero si el nombre cede dos píxeles, en vez de cortarse en «DAMASC…».
    const pideCol = Math.min(ANCHO_MAX_COLUMNA, Math.max(ANCHO_MIN_COLUMNA,
      ...vis.map((c) => Math.ceil(Math.max(...String(c.t).split(/\s+/).map((p) => anchoTexto(p, 10))) + 4))));
    const nombreW = Math.max(96, Math.min(210, pideNombre, total - vis.length * pideCol));
    const colW = Math.max(ANCHO_MIN_COLUMNA, Math.min(ANCHO_MAX_COLUMNA, Math.floor((total - nombreW) / Math.max(1, vis.length))));
    const X0 = nombreW + 8;
    const XG1 = X0 + vis.length * colW;
    const XT = XG1 + SEP_TODO;
    const XF = XT + ANCHO_TODO;

    let s = '';
    // ── La leyenda: la escala de 80 a 120 y las marcas de «no hay número» ──
    const T = d.txt;
    const ley = leyendaSvg(W, filas.some((c) => c.seguido), T);
    s += ley.svg;
    let y = ley.alto + 6;

    // ── Lo que no entró a lo ancho se dice arriba, donde se lo busca ──
    if (nColOcultas) {
      const t = 'y ' + nColOcultas + ' ' + (nColOcultas === 1 ? N.uno : N.varios) + ' más en la tabla';
      const w = anchoTexto(t, 11);
      s += tx(w <= XG1 ? XG1 : 0, y + 11, t, { tam: 11, color: COLOR.tinta2, ancla: w <= XG1 ? 'end' : 'start' });
      y += 18;
    }

    // ── Los títulos de las columnas, partidos en renglones ──
    // Una palabra que no entra a 11 px se prueba a 10 antes de cortarla con «…».
    const entra = (tam) => vis.every((c) => String(c.t).split(/\s+/).every((p) => anchoTexto(p, tam) <= colW - 4));
    const tamCab = entra(11) ? 11 : 10;
    const lineas = vis.map((c) => renglones(c.t, colW - 4, tamCab, 3));
    const nLin = Math.max(2, ...lineas.map((l) => l.length));
    const Y0 = y + nLin * 13 + 8;
    s += tx(9, Y0 - 20, T.Varios, { tam: 11, color: COLOR.tinta2, ancla: 'start', peso: 600 });
    s += tx(9, Y0 - 7, cortarTexto(d.orden === 'indice' ? 'por precio' : 'por volumen', nombreW - 12, 10.5), { tam: 10.5, color: COLOR.tinta2, ancla: 'start' });
    vis.forEach((c, i) => {
      const cx = X0 + i * colW + colW / 2;
      const ls = lineas[i];
      s += '<g' + atrTip(tipColumna(c, d)) + '><rect x="' + r1(X0 + i * colW) + '" y="' + r1(y) + '" width="' + r1(colW) + '" height="' + r1(Y0 - y) + '" fill="transparent"/>';
      ls.forEach((l, j) => { s += tx(cx, Y0 - 7 - (ls.length - 1 - j) * 13, l, { tam: tamCab, color: COLOR.tinta, peso: 600 }); });
      s += '</g>';
    });
    s += '<g' + atrTip('Todo junto: el ' + T.uno + ' con todos sus ' + N.varios + ' (también ' + N.los + ' que no entran en el gráfico). Es el mismo número que en la matriz.') + '>'
      + '<rect x="' + r1(XT) + '" y="' + r1(y) + '" width="' + ANCHO_TODO + '" height="' + r1(Y0 - y) + '" fill="transparent"/>'
      + tx(XT + ANCHO_TODO / 2, Y0 - 7, 'Todo', { tam: 11.5, color: COLOR.tinta, peso: 700 }) + '</g>';

    // ── Las filas ──
    filas.forEach((cl, i) => {
      const yy = Y0 + i * ALTO_FILA;
      s += nombreSvg(cl, yy, nombreW, T);
      vis.forEach((c, j) => {
        const cs = cl.casilleros.get(c.key);
        s += casilleroSvg(X0 + j * colW + 1, yy + 1, colW - 2, ALTO_FILA - 2, cs, tipCasillero(cl, c, cs, d), cl.clave, false);
      });
      s += casilleroSvg(XT + 1, yy + 1, ANCHO_TODO - 2, ALTO_FILA - 2, casilleroTodo(cl), tipTodo(cl, d), cl.clave, true);
    });
    y = Y0 + filas.length * ALTO_FILA;
    const nFilasOcultas = d.clientes.length - filas.length;
    if (nFilasOcultas) {
      s += tx(9, y + 15, 'y ' + nFilasOcultas + ' ' + (nFilasOcultas === 1 ? T.uno : T.varios) + ' más en la tabla', { tam: 11, color: COLOR.tinta2, ancla: 'start' });
      y += 20;
    }

    // ── El pie: cuántos se midieron y del más bajo al más alto (sobre todos los medidos) ──
    y += 6;
    s += '<line x1="0" x2="' + r1(XF) + '" y1="' + r1(y) + '" y2="' + r1(y) + '" stroke="' + COLOR.eje + '"/>';
    const etRango = anchoTexto('Del más bajo al más alto', 11) <= nombreW - 6 ? 'Del más bajo al más alto' : 'Mín. – máx.';
    s += tx(9, y + 15, anchoTexto(T.Varios + ' medidos', 11) <= nombreW - 6 ? T.Varios + ' medidos' : 'Medidos', { tam: 11, color: COLOR.tinta2, ancla: 'start' });
    s += tx(9, y + ALTO_PIE + 15, etRango, { tam: 11, color: COLOR.tinta2, ancla: 'start' });
    const pie = (x0, w, cuenta, rango, tip1, tip2) => '<g' + atrTip(tip1) + '><rect x="' + r1(x0) + '" y="' + r1(y + 1) + '" width="' + r1(w) + '" height="' + (ALTO_PIE - 2) + '" fill="transparent"/>'
      + tx(x0 + w / 2, y + 15, fmtNum(cuenta), { tam: 11, color: COLOR.tinta }) + '</g>'
      + '<g' + atrTip(tip2) + '><rect x="' + r1(x0) + '" y="' + r1(y + ALTO_PIE + 1) + '" width="' + r1(w) + '" height="' + (ALTO_PIE - 2) + '" fill="transparent"/>'
      + tx(x0 + w / 2, y + ALTO_PIE + 15, rango, { tam: 11, color: COLOR.tinta }) + '</g>';
    vis.forEach((c, j) => { s += pie(X0 + j * colW, colW, c.nMedidos, rangoTxt(c), tipMedidos(c.largo, c, T), tipRango(c.largo, c, T)); });
    s += pie(XT, ANCHO_TODO, d.todo.nMedidos, rangoTxt(d.todo), tipMedidos('Todo junto', d.todo, T, true), tipRango('Todo junto', d.todo, T));
    const H = Math.round(y + 2 * ALTO_PIE + 8);

    const svg = svgDoc({ ancho: W, alto: H,
      titulo: 'Mapa de calor: ' + filas.length + ' ' + T.varios + ' × ' + vis.length + ' ' + N.varios,
      desc: 'Cada casillero es lo que pagó ese ' + T.uno + ' por ese ' + N.uno + ' contra lo que pagaron los demás por lo mismo en el mismo momento; 100 = igual.',
      cuerpo: s });

    const kpis = kpisCalor(d, filas, colsMedidas);
    const avisos = avisosCalor(d, filas, vis);
    const notas = notasCalor(d, filas, colsMedidas, vis, nColOcultas, nFilasOcultas);
    return resultado({
      svg, alto: H, kpis, tabla: tablaCalor(d, W), notas, avisos, leyenda: [],
      datos: { ancho: W, colW, columnas: vis.map((c) => c.key), columnasOcultas: nColOcultas,
        filas: filas.map((c) => c.clave), filasOcultas: nFilasOcultas },
    });
  },
};

// ══ LAS PIEZAS DEL DIBUJO ═══════════════════════════════════════════════════════════

// La escala, dibujada con la MISMA función que pinta los casilleros (colorDesvio), un tramo por
// punto de 80 a 120. Al lado, lo que quiere decir cada manera de no tener color.
function leyendaSvg(W, conElegidos, T) {
  const barW = Math.min(240, W - 24), x0 = 1, x1 = x0 + barW;
  const xv = (v) => x0 + (v - 79.5) / 41 * barW;
  let s = '<g class="cpr-calor-ley">';
  s += tx(x0, 11, 'paga menos', { tam: 11, color: COLOR.tinta2, ancla: 'start', peso: 600 });
  s += tx(xv(100), 11, 'como los demás', { tam: 11, color: COLOR.tinta2 });
  s += tx(x1, 11, 'paga más', { tam: 11, color: COLOR.tinta2, ancla: 'end', peso: 600 });
  const seg = barW / 41;
  for (let i = 0; i <= 40; i++) {
    s += '<rect x="' + r1(x0 + i * seg) + '" y="17" width="' + r1(seg + 0.6) + '" height="12" fill="' + colorDesvio(80 + i) + '"/>';
  }
  s += '<rect x="' + r1(x0) + '" y="17" width="' + r1(barW) + '" height="12" fill="none" stroke="' + COLOR.grilla + '"/>';
  s += '<line x1="' + r1(xv(100)) + '" x2="' + r1(xv(100)) + '" y1="15" y2="31" stroke="' + COLOR.tinta2 + '" stroke-width="1"/>';
  for (const v of [80, 90, 100, 110, 120]) {
    s += tx(v === 80 ? x0 : v === 120 ? x1 : xv(v), 43, v === 80 ? '≤80' : v === 120 ? '≥120' : String(v),
      { tam: 10.5, color: COLOR.tinta2, ancla: v === 80 ? 'start' : v === 120 ? 'end' : 'middle' });
  }
  // Las muestras, una al lado de la otra; si no entran, abajo.
  const items = [
    { m: 'poca', t: 'en gris: no decidir con eso (ver el globito)' },
    { m: 'sinref', t: 'nadie con quién comparar' },
    { m: 'sinprecio', t: 'todo sin precio todavía' },
    { m: 'nada', t: 'vacío: no llevó' },
  ];
  if (conElegidos) items.push({ m: 'elegido', t: T.uno + ' elegido' });
  let x = x1 + 28, yc = 23, alto = 47;
  for (const it of items) {
    const caja = it.m === 'nada' ? 0 : it.m === 'elegido' ? 8 : 30;
    const w = caja + (caja ? 6 : 0) + anchoTexto(it.t, 11) + 18;
    if (x + w > W && x > 0) { x = 0; yc = (yc === 23 ? 47 : yc) + 22; alto = yc + 10; }
    if (it.m === 'poca' || it.m === 'sinref' || it.m === 'sinprecio') {
      s += '<rect x="' + r1(x + 0.5) + '" y="' + r1(yc - 9.5) + '" width="' + (caja - 1) + '" height="19" rx="3" fill="#fff" stroke="' + COLOR.grilla + '"/>';
      s += it.m === 'poca' ? tx(x + caja / 2, yc + 4, '97', { tam: 11.5, color: COLOR.tinta2, cursiva: true })
        : it.m === 'sinref' ? tx(x + caja / 2, yc + 5, '·', { tam: 16, color: COLOR.tinta2, peso: 700 })
          : tx(x + caja / 2, yc + 3.5, 's/p', { tam: 10, color: COLOR.tinta2 });
    } else if (it.m === 'elegido') {
      s += '<rect x="' + r1(x) + '" y="' + r1(yc - 7) + '" width="3" height="14" rx="1.5" fill="' + COLOR.tinta + '"/>';
    }
    s += tx(x + caja + (caja ? 6 : 0), yc + 4, it.t, { tam: 11, color: COLOR.tinta2, ancla: 'start' });
    x += w;
  }
  return { svg: s + '</g>', alto: Math.max(47, alto) };
}

function nombreSvg(cl, y, nombreW, T) {
  const neg = cl.seguido;
  return '<g class="cpr-m"' + atrTip(tipNombre(cl, T)) + atrClave(cl.clave) + '>'
    + '<rect x="0" y="' + r1(y + 1) + '" width="' + r1(nombreW) + '" height="' + (ALTO_FILA - 2) + '" fill="transparent"/>'
    + (neg ? '<rect x="0" y="' + r1(y + 6) + '" width="3" height="' + (ALTO_FILA - 12) + '" rx="1.5" fill="' + COLOR.tinta + '" class="cpr-calor-eleg"/>' : '')
    + texto(9, y + 17, cortarTexto(cl.nombre, nombreW - 14, 11.5), { tam: 11.5, color: cl.medido ? COLOR.tinta : COLOR.tinta2, peso: neg ? 700 : 400 })
    + '</g>';
}

// Un casillero. Medido: el color de la escala y el número en la tinta que más contraste da. Poca
// base: blanco, número gris en cursiva. Sin número: «·» o «s/p». No llevó: nada (sólo el globito).
function casilleroSvg(x, y, w, h, cs, tip, clave, todo) {
  const cx = x + w / 2, cy = y + h / 2;
  let fondo = '', borde = false, marca = '';
  if (cs.estado === 'medido') {
    fondo = colorDesvio(cs.indice);
    marca = tx(cx, cy + 4, fmtNum(cs.indice, 0), { tam: 11.5, color: tintaSobre(fondo), peso: todo ? 700 : 600 });
  } else if (cs.estado === 'poca') {
    fondo = '#fff'; borde = true;
    marca = tx(cx, cy + 4, fmtNum(cs.indice, 0), { tam: 11.5, color: COLOR.tinta2, cursiva: true });
  } else if (cs.estado === 'sinref') {
    fondo = '#fff'; borde = true;
    marca = tx(cx, cy + 5.5, '·', { tam: 18, color: COLOR.tinta2, peso: 700 });
  } else if (cs.estado === 'sinprecio') {
    fondo = '#fff'; borde = true;
    marca = tx(cx, cy + 3.5, 's/p', { tam: 10, color: COLOR.tinta2 });
  }
  const caja = borde
    ? '<rect x="' + r1(x + 0.5) + '" y="' + r1(y + 0.5) + '" width="' + r1(w - 1) + '" height="' + r1(h - 1) + '" rx="3" fill="' + fondo + '" stroke="' + COLOR.grilla + '"/>'
    : '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" rx="3" fill="' + (fondo || 'transparent') + '"/>';
  return '<g class="cpr-m"' + atrTip(tip) + atrClave(clave) + ' data-estado="' + cs.estado + '">' + caja + marca + '</g>';
}

// «Todo» va en gris con la regla de la matriz: hueco = !solido (poca base, provisorio o que
// todavía puede ser casualidad). El globito dice cuál de las tres.
function casilleroTodo(cl) {
  if (cl.medido) return { estado: cl.solido ? 'medido' : 'poca', indice: cl.indice };
  return { estado: cl.qP > 0 ? 'sinref' : 'sinprecio' };
}

const rangoTxt = (c) => (c.rango == null ? '—' : fmtNum(c.lo.indice, 0) + '–' + fmtNum(c.hi.indice, 0));

// ── Los globitos ──────────────────────────────────────────────────────────────────────
function tipCasillero(cl, col, cs, d) {
  const l = [cl.nombre + ' · ' + col.largo];
  const vn = d.modo === 'ventanas' ? null : VENTANAS[d.momento];
  if (cs.estado === 'nada') {
    l.push('No llevó en lo que se está mirando.');
  } else if (cs.estado === 'sinprecio') {
    l.push('Llevó ' + fmtNum(cs.q) + ' bultos, ' + (cs.qRaro > 0 && !(cs.qSin > 0) ? 'con un precio raro que quedó afuera' : 'todos sin precio todavía')
      + ': cuentan en el volumen, no en el precio.');
  } else if (cs.estado === 'sinref') {
    l.push('Llevó ' + fmtNum(cs.qP) + ' bultos con precio, pero ' + d.txt.nadie + ' llevó lo mismo ' + MOMENTO_TXT[d.momento] + ': no hay con quién comparar.');
  } else {
    l.push('Precio comparable: ' + fmtIndice(cs.indice) + ' (' + fmtPct(cs.indice - 100, 1, true) + ' contra los demás)');
    if (d.modo !== 'familias') l.push('Pagó ' + fmtPlata(cs.imp / cs.qComp) + ' por bulto; los demás, por lo mismo, ' + fmtPlata(cs.aRef / cs.qComp));
    if (cs.ic) l.push('Margen de error (' + fmtPct(NIVEL_MARGEN * 100) + '): entre ' + fmtIndice(cs.ic.lo) + ' y ' + fmtIndice(cs.ic.hi) + (cs.firme ? ' (firme)' : ' (puede ser casualidad)'));
    l.push('Comparable: ' + fmtNum(cs.qComp) + ' bultos' + (vn ? ' en ' + cs.ventanas + ' ' + (cs.ventanas === 1 ? vn[0] : vn[1]) : ''));
    l.push((cs.brecha >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(cs.brecha)));
    if (cs.qSin > 0) l.push('Además llevó ' + fmtNum(cs.qSin) + ' bultos sin precio todavía (no cuentan en el precio)');
    if (cerrarSuma(cs.qP - cs.qComp) > 0) l.push(fmtNum(cs.qP - cs.qComp) + ' bultos con precio no tuvieron con quién compararse');
    if (cs.duda === 'base') l.push('⚠ Poca base: menos de ' + MIN_BULTOS_CASILLERO + ' bultos para comparar. No decidir con esto.');
    else if (cs.duda === 'provisorio') l.push('⚠ Provisorio: ' + fmtPct((1 - cs.qP / cs.q) * 100) + ' de lo que llevó todavía no tiene precio. No decidir con esto.');
  }
  l.push('Clic: abre su ficha');
  return l.join('\n');
}
function objTip(cl) {
  return { nombre: cl.nombre, q: cl.q, qP: cl.qP, indice: cl.indice, ic: cl.ic, brecha: cl.brecha, qComp: cl.qComp,
    nCeldas: cl.nCeldas, momento: cl.momento, cobertura: cl.cobertura, cobPrecio: cl.cobPrecio,
    pocaBase: cl.pocaBase, provisorio: cl.provisorio, firme: cl.firme, nClientes: cl.nClientes };
}
function tipNombre(cl, T) {
  if (cl.medido) return tipCliente(objTip(cl), [cl.seguido ? 'Es uno de los ' + T.varios + ' elegidos' : '', 'Clic: abre su ficha'].filter(Boolean));
  return [cl.nombre, fmtNum(cl.q) + ' bultos remitidos', 'Sin comparación: ' + cl.motivo, 'Clic: abre su ficha'].join('\n');
}
function tipTodo(cl) {
  if (!cl.medido) return [cl.nombre + ' · todo junto', 'Sin comparación: ' + cl.motivo, 'Clic: abre su ficha'].join('\n');
  const l = tipCliente(objTip(cl)).split('\n').slice(1);
  return [cl.nombre + ' · todo junto'].concat(l, ['Clic: abre su ficha']).join('\n');
}
function tipColumna(c, d) {
  const l = [c.largo, fmtNum(c.q) + ' bultos remitidos' + (c.qSin > 0 ? ' (' + fmtNum(c.qSin) + ' sin precio todavía)' : '')];
  l.push(c.nMedidos + ' ' + (c.nMedidos === 1 ? d.txt.uno + ' medido' : d.txt.varios + ' medidos') + (c.nMedidos > c.nConBase ? ' (' + (c.nMedidos - c.nConBase) + ' en gris)' : ''));
  if (d.modo === 'ventanas') l.push('Cada ' + d.txt.uno + ' contra lo que pagaron los demás ' + (d.momento === 'semana' ? 'esa semana' : d.momento === 'mes' ? 'ese mes' : 'ese día'));
  return l.join('\n');
}
function tipMedidos(nombre, c, T, todo = false) {
  return nombre + ': ' + c.nMedidos + ' ' + (c.nMedidos === 1 ? T.uno + ' medido' : T.varios + ' medidos')
    + (c.nMedidos > c.nConBase ? ' (' + (c.nMedidos - c.nConBase) + ' en gris, que no cuentan para el más bajo y el más alto)' : '')
    + '.\nCuenta a todos' + (todo ? '' : ' los que llevaron') + ', no sólo a los que se ven.';
}
function tipRango(nombre, c, T) {
  if (c.rango == null) return nombre + ': hacen falta dos ' + T.varios + ' que no vayan en gris para decir del más bajo al más alto.';
  return nombre + ', entre los ' + c.nConBase + ' ' + T.varios + ' que no van en gris:\nEl que menos paga: ' + c.lo.nombre + ' (' + fmtIndice(c.lo.indice) + ')\n'
    + 'El que más: ' + c.hi.nombre + ' (' + fmtIndice(c.hi.indice) + ')\nDiferencia: ' + fmtNum(c.rango, 0) + ' puntos';
}

// ══ LAS FICHAS DE ARRIBA, LOS AVISOS Y LAS NOTAS ══════════════════════════════════════
function kpisCalor(d, filas, colsMedidas) {
  const N = d.nombres;
  let cruces = 0, pocas = 0;
  for (const cl of d.clientes) {
    for (const c of colsMedidas) {
      const e = cl.casilleros.get(c.key).estado;
      if (e === 'medido') cruces++;
      else if (e === 'poca') { cruces++; pocas++; }
    }
  }
  const T = d.txt;
  const out = [kpi(T.Varios + ' × ' + N.varios + ' medidos', fmtNum(d.medidos) + ' × ' + fmtNum(colsMedidas.length),
    fmtNum(cruces) + ' casilleros con comparación' + (pocas ? ' (' + fmtNum(pocas) + ' en gris)' : ''))];

  // El producto donde más distinto pagan los clientes: del más bajo al más alto, con 3 o más con base.
  const conRango = colsMedidas.filter((c) => c.rango != null && c.nConBase >= 3).sort((a, b) => (b.rango - a.rango) || cmp(a.key, b.key));
  // Los puntos son la resta de los dos números que se muestran (redondeados): «del 80 al 116: 36»,
  // y no 37 por los decimales que no se ven.
  const ent = (v) => Math.round(v);
  out.push(conRango.length
    ? kpi('Más diferencia entre ' + T.varios, corto(conRango[0].t, 22), 'del ' + fmtNum(ent(conRango[0].lo.indice)) + ' al ' + fmtNum(ent(conRango[0].hi.indice))
      + ': ' + fmtNum(ent(conRango[0].hi.indice) - ent(conRango[0].lo.indice)) + ' puntos entre el que menos y el que más paga')
    : kpi('Más diferencia entre ' + T.varios, '—', 'hace falta medir a 3 ' + T.varios + ' o más con base en ' + (N.un === 'una' ? 'una misma ' : 'un mismo ') + N.uno));

  // El más parejo y el más desparejo, entre los que se ven, con 3 columnas medidas o más.
  const minCols = Math.min(3, colsMedidas.length);
  const cands = [];
  if (minCols >= 2) {
    for (const cl of filas) {
      const vals = colsMedidas.map((c) => [c, cl.casilleros.get(c.key)]).filter(([, x]) => x.estado === 'medido');
      if (vals.length < minCols) continue;
      vals.sort((a, b) => (a[1].indice - b[1].indice) || cmp(a[0].key, b[0].key));
      const lo = vals[0], hi = vals[vals.length - 1];
      cands.push({ cl, n: vals.length, lo, hi, rango: hi[1].indice - lo[1].indice });
    }
  }
  if (cands.length >= 2) {
    const orden = cands.slice().sort((a, b) => (a.rango - b.rango) || cmp(a.cl.clave, b.cl.clave));
    const p = orden[0], q = orden[orden.length - 1];
    const lo = (x) => ent(x.lo[1].indice), hi = (x) => ent(x.hi[1].indice);
    out.push(kpi('El más parejo', corto(p.cl.nombre, 22), (lo(p) === hi(p) ? fmtNum(lo(p)) : 'entre ' + fmtNum(lo(p)) + ' y ' + fmtNum(hi(p))) + ' en sus ' + p.n + ' ' + N.varios));
    out.push(lo(q) === hi(q)
      ? kpi('El más desparejo', '—', 'todos los que se ven pagan parejo en sus ' + N.varios)
      : kpi('El más desparejo', corto(q.cl.nombre, 22), fmtNum(lo(q)) + ' en ' + corto(q.lo[0].t, 16) + ', ' + fmtNum(hi(q)) + ' en ' + corto(q.hi[0].t, 16)));
  } else {
    const falta = minCols >= 2 ? 'hace falta medir a dos ' + T.varios + ' en ' + minCols + ' ' + N.varios + ' o más' : 'hace falta más de ' + N.un + ' ' + N.uno + ' para comparar';
    out.push(kpi('El más parejo', '—', falta));
    out.push(kpi('El más desparejo', '—', falta));
  }
  return out;
}

function avisosFaltan(d) {
  const T = d.txt;
  // Con clusters y ningún elegido con remitos, lo dice el vacío con sus nombres (V1168): repetirlo
  // abajo, uno por uno, es decir dos veces lo mismo.
  if (T.cl && !d.clientes.length) return [];
  const que = T.cl ? 'cluster' : T.baseCluster ? 'del cluster «' + T.baseCluster + '»' : 'elegido';
  return d.faltan.map((f) => '**' + f.nombre + '** (' + que + ') no tiene remitos en lo que se está mirando.');
}
function avisosCalor(d, filas, vis) {
  const avisos = [];
  // El aviso de «el mismo mes» / «todo el período» lo pone el catálogo (AVISO_MOMENTO).
  const T = d.txt;
  // Con clusters no sale nunca (V1168: entran sólo los elegidos). Contra quién se compara con
  // «Contra: sólo los clusters elegidos» lo avisa el registro (ctx.avisoBase), y la nota de abajo.
  if (d.noElegidos) {
    const uno = d.noElegidos === 1;
    avisos.push('Comparando **sólo entre ' + T.baseTxt + '**: ' + d.noElegidos + ' ' + (uno ? T.uno : T.varios)
      + (T.baseCluster ? (uno ? ' que no está en el cluster no se compara' : ' que no están en el cluster no se comparan')
        : (uno ? ' que no está elegido no se compara' : ' que no están elegidos no se comparan'))
      + ' ni se muestra' + (uno ? '' : 'n') + ' acá.');
  }
  const sinComp = d.columnas.filter((c) => c.sinComparar);
  if (sinComp.length) {
    const N = d.nombres;
    avisos.push((sinComp.length === 1 ? may(N.un) + ' ' + N.uno + ' no se pudo comparar en ningún ' + T.uno + ': ' : sinComp.length + ' ' + N.varios + ' no se pudieron comparar en ningún ' + T.uno + ': ')
      + sinComp.slice(0, 6).map((c) => '**' + c.t + '** (' + c.motivo + ')').join(', ') + (sinComp.length > 6 ? ' y ' + (sinComp.length - 6) + ' más' : '')
      + '. Están en la tabla.');
  }
  let n = 0, pocas = 0;
  for (const cl of filas) for (const c of vis) { const e = cl.casilleros.get(c.key).estado; if (e === 'medido' || e === 'poca') n++; if (e === 'poca') pocas++; }
  if (n && pocas > n / 2) avisos.push('Más de la mitad de los casilleros que se ven van **en gris**: menos de ' + MIN_BULTOS_CASILLERO + ' bultos para comparar, o más de la mitad de lo que llevó todavía sin precio. No decidir con ellos.');
  return avisos.concat(avisosFaltan(d));
}

function listaNombres(xs, n = 5) {
  return xs.slice(0, n).join(', ') + (xs.length > n ? ' y ' + (xs.length - n) + ' más' : '');
}
function notasCalor(d, filas, colsMedidas, vis, nColOcultas, nFilasOcultas) {
  const N = d.nombres;
  const queEs = d.modo === 'ventanas' ? (d.momento === 'mes' ? 'un mes' : d.momento === 'dia' ? 'un día' : 'una semana') : d.modo === 'productos' ? 'un producto' : 'una familia';
  // Las filas todas rojas (o todas verdes): dos columnas con base o más, todas del mismo lado.
  const todas = (signo) => filas.filter((cl) => {
    const xs = colsMedidas.map((c) => cl.casilleros.get(c.key)).filter((x) => x.estado === 'medido');
    return xs.length >= 2 && xs.every((x) => lado(x.indice) === signo);
  }).map((cl) => cl.nombre);
  const rojas = todas(-1), verdes = todas(1);
  // Las columnas casi todas rojas: dos tercios o más de los clientes con base, y al menos 4.
  const colsRojas = colsMedidas.filter((c) => c.nConBase >= 4 && c.nRojos >= c.nConBase * 2 / 3);
  const T = d.txt;
  const notas = [];
  notas.push('**Una fila toda roja** es un ' + T.uno + ' que paga menos que los demás en todo: es un tema de ' + (T.cl ? 'esos clientes' : 'ese cliente') + ' y sus condiciones, no de ' + N.un + ' ' + N.uno + '.'
    + (rojas.length ? ' Entre los que se ven: ' + listaNombres(rojas) + '.' : ' Entre los que se ven no hay ninguna.'));
  if (verdes.length) notas.push('**Una fila toda verde** es al revés: paga más que los demás en todo. Entre los que se ven: ' + listaNombres(verdes) + '. Ver qué valoran (calidad, regularidad, servicio) para llevarlo a otros.');
  notas.push('**Una columna casi toda roja** es ' + queEs + ' donde el precio que pagan unos pocos (casi siempre los grandes) no lo sostiene el resto: revisar el precio de salida o la calidad de esas partidas.'
    + (colsRojas.length ? ' Acá: ' + colsRojas.slice(0, 5).map((c) => c.t + ' (' + c.nRojos + ' de ' + c.nConBase + ' ' + T.varios + ' pagan menos)').join(', ') + '.' : ''));
  notas.push('**Un casillero rojo suelto** en un ' + T.uno + ' que en lo demás paga bien: mirar ' + N.ese + ' ' + N.uno + ' puntual' + (d.modo === 'ventanas' ? ' (qué partida fue, qué calidad).' : ' y negociarlo.'));
  if (nColOcultas) {
    const ocultas = colsMedidas.filter((c) => !vis.includes(c)).map((c) => c.t);
    notas.push('Se ven ' + N.los + ' ' + vis.length + ' ' + N.varios + (d.modo === 'ventanas' ? ' más recientes' : ' de más volumen') + ' que entran en el ancho; '
      + N.los + ' ' + N.otros + ' ' + nColOcultas + ' están en la tabla (' + listaNombres(ocultas, 6) + ').');
  }
  if (nFilasOcultas) {
    notas.push('Se ven los ' + d.tope + ' ' + T.varios + ' que más llevan' + (d.extraElegidos ? ' y ' + d.extraElegidos + (d.extraElegidos === 1 ? ' elegido' : ' elegidos') : '')
      + '; los otros ' + nFilasOcultas + ' están en la tabla.');
  }
  notas.push('Abajo no va un promedio a propósito: cada ' + T.uno + ' se mide contra los demás, así que el promedio de una columna da siempre cerca de 100.');
  // Con clusters, «los demás» de cada uno son los clientes de afuera (con «Contra: sólo los clusters
  // elegidos», los de los otros clusters elegidos: V1168): dicho una vez, con números.
  if (T.cl) notas.push('Cada cluster se compara contra **' + (T.otros || 'los clientes que no están en él') + '**: un cliente que está en dos clusters cuenta en los dos, pero nunca contra sí mismo.' + (d.compartidos ? ' Acá hay ' + d.compartidos + (d.compartidos === 1 ? ' cliente que está' : ' clientes que están') + ' en más de un cluster.' : ''));
  return notas;
}

function textoVacio(d) {
  const T = d.txt;
  // Con clusters y nada sacado arriba, «sólo los clusters elegidos» es lo mismo que contra todos
  // (todo cliente con remitos está en alguno): no hay más que elegir, y lo dicen los de abajo.
  // Con clusters y ningún elegido con remitos, eso es lo que pasa (lo dice el de abajo): comparar
  // contra todos no lo arregla.
  if (d.base === 'elegidos' && d.clientes.length < 2 && !(T.cl && (!d.sacados || !d.clientes.length))) {
    if (T.baseCluster) return 'El cluster «' + T.baseCluster + '» necesita al menos dos clientes con remitos en estas fechas para compararlos entre ellos. Elegí otro cluster, o poné «Comparar: Clientes».';
    // Con otro elegido sin remitos, ya hay dos elegidos: falta uno que tenga remitos.
    if (T.cl) return 'Comparando «sólo entre los clusters elegidos» hacen falta al menos dos clusters elegidos con remitos en estas fechas. '
      + (d.faltan.length ? 'Elegí arriba otro cluster que tenga remitos' : 'Elegí arriba al menos dos clusters') + ', o compará contra todos los demás.';
    return 'Comparando «sólo entre los elegidos» hacen falta al menos dos clientes elegidos con remitos en estas fechas. Elegí más clientes arriba, o compará contra todos.';
  }
  // Con clusters entran sólo los elegidos arriba (V1168). Si ninguno tiene remitos en lo que se mira
  // (los clientes de afuera sí), es eso lo que pasa: no que esté todo sin precio ni que nadie coincida.
  if (T.cl && !d.clientes.length) {
    const uno = d.faltan.length === 1;
    return (uno ? '«' + d.faltan[0].nombre + '», el único elegido arriba, no tiene' : 'Ninguno de los clusters elegidos arriba tiene')
      + ' remitos en lo que se está mirando. Elegí arriba ' + (uno ? 'otro cluster' : 'otros clusters') + ', o probá con otras fechas.';
  }
  if (d.todoSinPrecio) return 'Todo lo que hay en lo que se está mirando está sin precio todavía (consignación sin liquidar): cuenta en el volumen, pero no hay precio para comparar.';
  if (d.clientes.length === 1 && T.cl) {
    // Con clusters sacados arriba hay clientes afuera: no es «nadie afuera de él» ni hay que armar
    // otro cluster. Es que ninguno de ellos llevó lo mismo en el mismo momento (lo suyo tiene precio:
    // si no, era «todo sin precio»). Sólo con contra todos: con la base restringida salió arriba.
    if (d.sacados) {
      return '«' + d.clientes[0].nombre + '» es el único cluster elegido con remitos en lo que se está mirando, y ' + T.ningunOtro
        + ' llevó lo mismo en el mismo momento: no hay con quién compararlo. Elegí arriba otro cluster, o probá con «el mismo mes» o con más fechas.';
    }
    return 'Hay un solo cluster con remitos en lo que se está mirando, y nadie afuera de él: hacen falta al menos dos clusters. Armá otro cluster, o dejá algún cliente afuera (va a aparecer «Sin cluster»).';
  }
  if (d.clientes.length === 1) return 'Hay un solo cliente en lo que se está mirando: no hay con quién compararlo. Probá con más fechas o con todas las familias.';
  return 'Ningún ' + T.uno + ' llevó lo mismo en el mismo momento que otro. Probá con «el mismo mes» o con más fechas.';
}

// ══ LA TABLA GEMELA ══════════════════════════════════════════════════════════════════
// La misma matriz con números, con TODAS las columnas y TODOS los clientes. Sin barra lateral:
// si no entran a lo ancho, se parte en varias tablas una debajo de la otra (cada una con el
// nombre y «Todo»), en vez de achicar los números hasta cortarlos. Los anchos van en % (la tabla
// del teléfono se desliza adentro de su recuadro, de 540 px como mínimo); «Bultos» es de apoyo
// (se va en angosto, chica: false) y «De más / de menos» aparece desde 760 px.
const TABLA_MIN = 540;
function tablaCalor(d, W) {
  const N = d.nombres;
  // La tabla nunca mide menos de 540 px (en el teléfono se desliza adentro de su recuadro): se
  // reparte sobre eso, y no sobre los 360 del dibujo, para que el nombre no se coma la pantalla.
  const Wt = Math.max(W, TABLA_MIN);
  const conBultos = W >= 560, conPlata = W >= 760;
  const fijo = (W >= 560 ? 150 : 110) + (conBultos ? 66 : 0) + 58 + (conPlata ? 116 : 0) + 4;
  const porTabla = Math.max(2, Math.floor((Wt - fijo) / 64));
  const cols = d.columnas;
  const nTablas = Math.max(1, Math.ceil(cols.length / porTabla));
  const tam = Math.max(1, Math.ceil(cols.length / nTablas));
  const anchoCol = Math.max(64, Math.min(88, Math.floor((Wt - fijo) / tam)));
  const pct = (px) => Math.round(px / Wt * 1000) / 10 + '%';
  let html = '';
  for (let t = 0; t < nTablas; t++) {
    const parte = cols.slice(t * tam, (t + 1) * tam);
    if (nTablas > 1) {
      html += '<div class="cpr-lbl" style="margin:' + (t ? '14px' : '0') + ' 0 4px">' + esc(N.varios.charAt(0).toUpperCase() + N.varios.slice(1)
        + ' ' + (t * tam + 1) + ' a ' + (t * tam + parte.length) + ' de ' + cols.length) + '</div>';
    }
    html += tablaParte(d, parte, { conPlata, anchoCol, pct, W });
  }
  return html;
}
function celdaTabla(cs) {
  if (cs.estado === 'medido') return { t: fmtIndice(cs.indice), tip: fmtNum(cs.qComp) + ' bultos para comparar' };
  if (cs.estado === 'poca') {
    return { h: '<i style="color:#64748b">' + esc(fmtIndice(cs.indice)) + '</i>',
      tip: cs.duda === 'provisorio' ? 'Provisorio: ' + fmtPct((1 - cs.qP / cs.q) * 100) + ' de lo que llevó todavía no tiene precio' : 'Poca base: ' + fmtNum(cs.qComp) + ' bultos para comparar' };
  }
  if (cs.estado === 'sinref') return { t: '·', tip: 'Llevó ' + fmtNum(cs.qP) + ' bultos con precio, pero nadie más llevó lo mismo en el mismo momento' };
  if (cs.estado === 'sinprecio') return { t: 's/p', tip: 'Llevó ' + fmtNum(cs.q) + ' bultos, todos sin precio todavía' };
  return '';
}
// Por qué «Todo» va en gris: la misma regla y las mismas palabras que la matriz.
const dudaTodo = (cl) => (cl.pocaBase ? 'Poca base' : cl.provisorio ? 'Provisorio: falta precio' : 'Puede ser casualidad');
function tablaParte(d, parte, { conPlata, anchoCol, pct, W }) {
  const T = d.txt;
  const columnas = [{ t: may(T.uno), a: 'l', partir: true }];
  columnas.push({ t: 'Bultos', a: 'r', w: pct(66), chica: false,
    tip: 'Todo lo remitido, con precio o sin él' + (d.modo === 'familias' ? ' (bultos de familias distintas sumados: sólo de referencia; el orden va por lo que vale lo que llevó)' : '') });
  for (const c of parte) columnas.push({ t: corto(c.t, 30), a: 'r', w: pct(anchoCol), tip: c.largo + ': lo que pagó cada ' + T.uno + ' contra los demás por lo mismo (100 = igual)' });
  columnas.push({ t: 'Todo', a: 'r', w: pct(58), tip: 'El ' + T.uno + ' con todo junto: el mismo número que en la matriz' });
  if (conPlata) columnas.push({ t: 'De más / de menos', a: 'r', w: pct(116), tip: 'Lo que pagó contra lo que habrían pagado los demás por lo mismo' });
  const filas = d.clientes.map((cl) => {
    const celdas = [{ h: '<a class="cpr-at-cli" data-clave="' + esc(cl.clave) + '">' + esc(cl.nombre) + '</a>'
      + (cl.seguido ? ' <small style="color:#64748b;font-weight:400">elegido</small>' : ''), tip: cl.nombre + (cl.motivo ? ': ' + cl.motivo : '') }];
    celdas.push(fmtNum(cl.q));
    for (const c of parte) celdas.push(celdaTabla(cl.casilleros.get(c.key)));
    celdas.push(cl.medido
      ? (!cl.solido ? { h: '<i style="color:#64748b">' + esc(fmtIndice(cl.indice)) + '</i>', tip: dudaTodo(cl) } : { h: '<b>' + esc(fmtIndice(cl.indice)) + '</b>' })
      : { t: cl.qP > 0 ? '·' : 's/p', tip: cl.motivo });
    if (conPlata) {
      celdas.push(cl.medido
        ? { h: '<span style="color:' + (cl.brecha >= 0 ? COLOR.mas : COLOR.menos) + '">' + (cl.brecha >= 0 ? '+' : '−') + esc(fmtPlata(Math.abs(cl.brecha))) + '</span>' }
        : { t: cl.motivo, tip: cl.motivo });
    }
    return { clave: cl.clave, clase: !cl.medido ? 'cpr-at-afuera' : !cl.solido ? 'cpr-at-dudoso' : '', celdas };
  });
  const pie1 = [T.Varios + ' medidos', ''], pie2 = ['Del más bajo al más alto', ''];
  for (const c of parte) { pie1.push(fmtNum(c.nMedidos)); pie2.push(rangoTxt(c)); }
  pie1.push(fmtNum(d.todo.nMedidos)); pie2.push(rangoTxt(d.todo));
  if (conPlata) { pie1.push(''); pie2.push(''); }
  return tablaHtml({ columnas, filas, pie: [pie1, pie2], vacio: 'No hay ' + T.varios + ' en lo que se está mirando', ancho: W });
}

export default calor;
