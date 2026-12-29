// src/servicios/sg_precios_h_explica.js
// ══ HERRAMIENTA · POR QUÉ PAGA DISTINTO: MEZCLA, MOMENTO Y PRECIO (V1165) ═══════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto. Evaluá herramientas que usen empresas que
// hacen consultoría en administración de la venta... y subilas todas».
//
// LA PREGUNTA. En el mapa de precios, el que lleva la caja de 10 kg «paga más por bulto» que
// el que lleva la de 5, y el que compró en julio «paga más» que el que compró en el pico. Esta
// herramienta parte la diferencia por bulto de cada cliente en tres pedazos:
//   · POR LA MEZCLA: lleva productos más caros o más baratos que los demás;
//   · POR EL MOMENTO: compra cuando la fruta vale más o menos;
//   · POR EL PRECIO: paga distinto que los demás por LO MISMO EN EL MISMO MOMENTO.
// Los dos primeros EXPLICAN la diferencia: no son ni buenos ni malos (por eso van en azul en
// los dos signos). El tercero es el que se negocia (verde azulado / rojo, como en la matriz).
//
// DE DÓNDE SALE. Es la descomposición precio–volumen–mezcla («PVM») con que las áreas de
// finanzas y las consultoras explican una diferencia de facturación (FTI Consulting, «A
// Quantifiable Approach to Price Volume Mix Analysis», 2024; Vendavo; las variaciones de
// precio y de mezcla de la contabilidad de gestión, CPA Ireland), puesta ENTRE CLIENTES en
// vez de entre períodos y con el calendario aparte de la mezcla de productos (la versión que
// separa «dentro del producto» y «mezcla», Haltiwanger y otros, AEA 2026). El dibujo es el
// puente de precio de McKinsey («pocket price waterfall») en múltiplos chicos con la misma
// escala, como el «Waterfall Comparison» de Pricefx. La razón de fondo es la paradoja de
// Simpson: el promedio de todo junto puede decir lo contrario de lo que dice cada producto.
//
// LA CUENTA, en $ por bulto y sólo con los bultos que tienen precio (lo sin precio cuenta en el
// volumen y nunca en un precio). La canasta de cada cliente —sus bultos con precio— se valúa
// cuatro veces, cambiando UNA cosa por vez:
//   P  = lo que pagaron por bulto LOS DEMÁS (todos los clientes menos él);
//   R  = sus bultos de cada producto, al precio que pagaron los demás por ese producto en todo
//        lo mirado: su MEZCLA a precio de los demás. Si nadie más llevó ese producto, a su
//        propio precio (no hay otro: es mezcla igual, lleva algo que nadie lleva);
//   E  = sus bultos de cada celda (producto × semana, la de la base), al precio que pagaron
//        los demás en ESA celda: su mezcla Y su MOMENTO a precio de los demás. Si en la celda
//        no hubo nadie más, su propio precio: así esa celda no inventa diferencia de precio;
//   Pc = lo que pagó él por bulto.
// Y la suma cierra EXACTA, porque cada paso cancela al anterior:
//   diferencia = Pc − P = (R − P) + (E − R) + (Pc − E) = mezcla + momento + precio.
// El precio, por todos sus bultos, es la «plata de más o de menos» de comparables(): lo mismo
// contra lo mismo, en el mismo momento, contra los demás. El MISMO número que la matriz.
//
// POR QUÉ LA VARA SON «LOS DEMÁS» Y NO EL PROMEDIO DE TODOS. El precio se mide contra los
// demás sin él (la regla de toda la base: si no, el grande se esconde en el promedio). Si el
// punto de partida fuera el promedio de TODOS, con él adentro, la distancia entre «todos» y
// «los demás» —el peso del propio cliente en el promedio— tendría que caer en alguna columna,
// y caía en «momento». Ejemplo: A lleva 1.000 bultos a 90 y B y C 10 cada uno a 100, en una
// sola semana y un solo producto. No hay momento posible, y contra el promedio de todos (90,2)
// A daba «+9,8 por el momento». Contra los demás (100): mezcla 0, momento 0, precio −10. Con
// los datos de prueba, los dos clientes más grandes daban el momento con el signo cambiado.
// La mezcla y el momento se valúan también a precio de los demás, por lo mismo: con su propio
// precio adentro, el que paga menos y concentra sus compras en pocas semanas «compraría en
// semanas baratas» sólo porque él mismo las abarata. La vara cambia un poco de un cliente a
// otro (más en los grandes): es la misma regla que el resto del comparador.
//
// LO QUE NO SE PUEDE SEPARAR. Un bulto que nadie más llevó en esa celda no tiene con qué
// partirse en momento y precio: va entero a «momento» (la regla de E, arriba) y se dice.
// Cuando eso pasa con más de una quinta parte de los bultos de un cliente (MIN_COBERTURA), su
// barra de momento va HUECA y la tabla lo dice; si pasa con muchos bultos (comparando el mismo
// día, típicamente), hay un aviso. Con «la misma semana» casi no pasa.

import {
  aRedondo, cerrarSuma, celdas, comparables, porCliente, referenciaEnCelda, percentil, sumar, fmtNum, fmtPlata, fmtPlataCorta, fmtPct,
  ventanaTxt, itemTxt, mesDe, corto, esc, escTip, texto, barraH, svgDoc, tablaHtml, kpi,
  resultado, tipCliente, anchoTexto, cortarTexto, renglones, ticksLindos, COLOR,
} from './sg_precios_analisis.js';

// Gris pizarra para la diferencia: es el TOTAL del puente (los totales van en gris, como en
// las cascadas). Un paso más oscuro que el pedido (#64748b): ése quedaba a ΔE 13,6 del azul de
// la mezcla —abajo del piso de 15 para distinguirlos— y éste a más de 15 (validado).
export const COLOR_DIFERENCIA = '#475569';
export const TOPE_FILAS = 15;          // los de más volumen que entran al gráfico (más los elegidos)
export const MIN_COBERTURA = 0.8;      // menos que esto comparable: el momento puede tener precio adentro
export const MIN_DIVERGE = 0.01;       // «dice lo contrario» si las dos partes pasan el 1% de los demás

const EN_MOMENTO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };

export const COLUMNAS = [
  { id: 'dif', t: 'Diferencia por bulto', s: 'contra lo que pagaron los demás por bulto' },
  { id: 'mezcla', t: 'Por la mezcla', s: 'lleva productos más caros o más baratos' },
  { id: 'momento', t: 'Por el momento', s: 'compra cuando la fruta vale más o menos' },
  { id: 'precio', t: 'Por el precio', s: 'paga distinto por lo mismo, ' },
];

const n1 = (v) => Math.round(v * 10) / 10;
const porClave = (a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
// La plata con su signo siempre: «+$ 1.234», «-$ 1.234», «$ 0».
const conSigno = (v) => (v >= 0.5 ? '+' : '') + fmtPlata(v);
// Un número con su signo, para las marcas y las etiquetas del gráfico (el $ lo dice el eje).
const numSigno = (v) => (Math.round(v) > 0 ? '+' : '') + fmtNum(v);
const masMenos = (v) => (v >= 0 ? 'más' : 'menos');
const pct1 = (v) => fmtPct(v, Math.abs(v) < 10 && Math.abs(v) >= 0.05 ? 1 : 0);

// El mes de una ventana. Una semana es del mes de su JUEVES (mesDe de la base): la del lunes
// 30/11 al domingo 6/12 es de diciembre. Un día o un mes, el suyo.
const mesVentana = (v, momento) => (momento === 'semana' ? mesDe(v) : String(v).slice(0, 7));
// Lo mismo es el producto EN SU ENVASE (la celda de la base es item|env|ventana): la caja de 10 kg
// y la de 5 kg del mismo producto valen distinto por bulto, y llevar una u otra es mezcla.
const claveProd = (cel) => cel.item + '|' + cel.env;
// Los nombres en negrita (los elegidos) son un poco más anchos que lo que mide anchoTexto.
const NEGRITA = 1.05;

// ── CLIENTES O CLUSTERS: LAS PALABRAS ───────────────────────────────────────────────
// Con «Comparar: Clusters» cada renglón es un cluster, y «los demás» son los clientes que no
// están en él. Esta herramienta compara SIEMPRE contra todos (no usa «Contra»), así que con
// clientes las palabras son las de siempre.
const may = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function textosDe(ctx) {
  const cl = ctx.unidad === 'clusters';
  const uno = cl ? 'cluster' : 'cliente', varios = cl ? 'clusters' : 'clientes';
  return { cl, uno, varios, Uno: may(uno), Varios: may(varios), nadie: cl ? 'nadie de afuera del cluster' : 'nadie más' };
}

// ── LA CUENTA DE UN CLIENTE ─────────────────────────────────────────────────────────
// Devuelve null si no se puede explicar, con el motivo en `afuera`.
function explicarCliente(c, { qT, impT, porProd, suyas, comp, minOtros, momento, envaseDe }) {
  const qO = cerrarSuma(qT - c.qP);   // V1176: con la EQ, 0 justo y no 5,7e-14 cuando todos los de afuera no tienen precio
  const pd = (impT - c.imp) / qO;
  // La mezcla: el precio de los demás por cada producto, en todo lo mirado (una celda de
  // producto × «todo»), y cuánto pesa cada producto en él y en los demás.
  const prefDe = new Map();
  const aportes = [];
  for (const cel of porProd) {
    const x = cel.cli.get(c.clave);
    const mio = x && x.qP > 0 ? x : null;
    const ref = referenciaEnCelda(cel, c.clave, { base: 'todos', minOtros: 1 });
    const pref = ref ? ref.precio : (mio ? mio.imp / mio.qP : null);
    if (pref == null) continue;   // nadie tiene precio de esto todavía
    if (mio) prefDe.set(claveProd(cel), pref);
    const wc = mio ? mio.qP / c.qP : 0;
    const qOtros = cel.tot.qP - (mio ? mio.qP : 0);
    const wo = qOtros > 0 ? qOtros / qO : 0;
    // El aporte de cada producto a la mezcla: lleva más (o menos) que los demás de algo que
    // vale más (o menos) que el bulto promedio de los demás. Suman exacto la mezcla.
    const aporte = (wc - wo) * (pref - pd);
    if (Math.abs(aporte) > 1e-9) aportes.push({ item: cel.item, env: cel.env, envase: envaseDe.get(claveProd(cel)) || '', wc, wo, pref, aporte });
  }
  let R = 0, E = 0, qSin = 0, sinComp = 0;
  const porMes = new Map();
  for (const { cel, x } of suyas) {
    const pref = prefDe.get(claveProd(cel));
    const ref = referenciaEnCelda(cel, c.clave, { base: 'todos', minOtros });
    R += pref * x.qP;
    if (ref) {
      E += ref.precio * x.qP;
      if (momento !== 'periodo') {
        const mes = mesVentana(cel.ventana, momento);
        porMes.set(mes, (porMes.get(mes) || 0) + (ref.precio - pref) * x.qP);
      }
    } else {
      E += x.imp;
      qSin += x.qP;
      sinComp += x.imp - pref * x.qP;
    }
  }
  const o = comp.get(c.clave);
  const pc = c.imp / c.qP, r = R / c.qP, e = E / c.qP;
  const mezcla = aRedondo(r - pd, pd), mom = aRedondo(e - r, pd), precio = aRedondo(pc - e, pd);
  aportes.sort((a, b) => (Math.abs(b.aporte) - Math.abs(a.aporte)) || (a.item + '|' + a.env < b.item + '|' + b.env ? -1 : 1));
  // Lo que más empuja la mezcla para su lado, y el mes que más empuja el momento.
  const mezclaPor = Math.abs(mezcla) >= 0.5 ? aportes.find((a) => Math.sign(a.aporte) === Math.sign(mezcla)) || null : null;
  let momentoMes = null, mejor = 0.5;   // medio peso en el mes: menos es el residuo de la coma (V1176)
  if (Math.abs(mom) >= 0.5) {
    for (const [mes, v] of [...porMes.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      if (Math.sign(v) === Math.sign(mom) && Math.abs(v) > mejor) { mejor = Math.abs(v); momentoMes = mes; }
    }
  }
  return {
    pc, pd, r, e,
    dif: aRedondo(pc - pd, pd), mezcla, momento: mom, precio,
    sinComp: sinComp / c.qP, qSinComp: qSin,
    indice: o.indice, ic: o.ic, brecha: o.brecha, qComp: o.qComp, nCeldas: o.celdas.length, momentoCmp: o.momento,
    cobertura: o.cobertura, pocaBase: o.pocaBase, firme: o.firme, solido: o.solido,
    provisorio: o.provisorio, cobPrecio: o.cobPrecio,
    aportes: aportes.slice(0, 5).map((a) => ({ ...a, pd })), mezclaPor: mezclaPor ? { ...mezclaPor, pd } : null,
    momentoMes,
  };
}

// Tres fracciones que suman 1 → tres enteros que suman 100 (el resto va a los de más decimales).
export function porcentajesQueSuman(fr) {
  const raw = fr.map((f) => f * 100);
  const piso = raw.map(Math.floor);
  const falta = 100 - sumar(piso);
  const orden = raw.map((v, i) => [v - piso[i], i]).sort((a, b) => (b[0] - a[0]) || (a[1] - b[1]));
  for (let k = 0; k < falta; k++) piso[orden[k % orden.length][1]]++;
  return piso;
}

// ── QUÉ ENTRA AL GRÁFICO Y EN QUÉ ORDEN ─────────────────────────────────────────────
// Los TOPE_FILAS de más volumen valorizado (o todos), más los elegidos aunque sean chicos. El resto está
// en la tabla, y el gráfico lo dice.
export function elegirFilas(d, op = {}) {
  const todos = d.clientes;
  const lista = op.cuantos === 'todos' ? todos.slice() : todos.slice(0, TOPE_FILAS);
  const ya = new Set(lista.map((c) => c.clave));
  for (const c of todos) if (c.seguido && !ya.has(c.clave)) { lista.push(c); ya.add(c.clave); }
  return { lista: ordenar(lista, op.orden), resto: todos.length - lista.length };
}
export function ordenar(xs, orden) {
  // El volumen es el VALORIZADO (porCliente().vv: cada bulto a lo que valía esa semana), como en la
  // matriz: así se suman familias distintas (un bin de sandía no es una caja de damasco).
  const f = orden === 'diferencia' ? (c) => c.dif : orden === 'precio' ? (c) => c.precio : (c) => c.vv;
  return xs.slice().sort((a, b) => (f(b) - f(a)) || (b.q - a.q) || porClave(a, b));
}

// ── LA ESCALA: la misma para las cuatro columnas, simétrica alrededor del cero ─────────
// Si un solo valor es mucho más grande que el resto (más de 2,5 veces el 90% de los demás),
// la escala no se estira por él: esa barra llega al borde con un corte y el número real va en
// el globito y en la tabla. Si no, un cliente raro aplastaría a todos los otros.
function techoLindo(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v * (1 - 1e-9)) return m * p;
  return 10 * p;
}
export function escalaSimetrica(valores) {
  const xs = valores.map(Math.abs).filter(Number.isFinite).sort((a, b) => a - b);
  if (!xs.length || !(xs[xs.length - 1] > 0)) return { M: 1, recorta: false };
  const max = xs[xs.length - 1];
  const p90 = percentil(xs, 0.9);
  if (xs.length >= 8 && p90 > 0 && max > 2.5 * p90) return { M: techoLindo(p90 * 1.3), recorta: true };
  return { M: techoLindo(max), recorta: false };
}

// Texto partido en renglones que entran en `ancho` (como mucho `max`; el último termina en «…»):
// los renglones de la base (factor: la negrita, un poco más ancha que lo que mide anchoTexto).
// Lo que agrega: con `parejo`, si salen dos renglones se corta donde quedan más parejos: «contra
// lo que pagaron / los demás por bulto» y no «contra lo que pagaron los demás por / bulto».
export function partir(s, ancho, tam, max = 2, factor = 1, parejo = false) {
  const pal = String(s).split(/\s+/).filter(Boolean);
  const mide = (t) => anchoTexto(t, tam) * factor;
  const out = renglones(s, ancho / factor, tam);
  if (out.length > max) return renglones(s, ancho / factor, tam, max);
  if (parejo && out.length === 2) {
    let mejor = null;
    for (let k = 1; k < pal.length; k++) {
      const a = pal.slice(0, k).join(' '), b = pal.slice(k).join(' ');
      const peor = Math.max(mide(a), mide(b));
      if (peor <= ancho && (!mejor || peor < mejor.peor)) mejor = { peor, r: [a, b] };
    }
    if (mejor) return mejor.r;
  }
  return out;
}

// ── LOS TEXTOS QUE EXPLICAN ─────────────────────────────────────────────────────────
export function mezclaTxt(a) {
  if (!a) return '';
  // El envase se nombra sólo si ese producto viene en más de uno (si no, sobra).
  return 'lleva ' + (a.wc > a.wo ? 'más' : 'menos') + ' ' + itemTxt(a.item) + (a.envase ? ' en ' + a.envase : '') + ' que los demás (' + pct1(a.wc * 100)
    + ' de sus bultos; en los demás, ' + pct1(a.wo * 100) + '), que vale ' + (a.pref > a.pd ? 'más' : 'menos') + ' que el bulto promedio';
}
export function momentoTxt(c) {
  if (!c.momentoMes) return '';
  return 'compra cuando lo mismo vale ' + masMenos(c.momento) + ', sobre todo en ' + ventanaTxt(c.momentoMes, 'mes');
}
function precioTxt(c) {
  if (c.indice == null) return '';
  const d = c.indice - 100;
  if (Math.abs(d) < 0.05) return 'por lo mismo paga como los demás';
  return 'por lo mismo paga ' + fmtPct(Math.abs(d), 1) + ' ' + masMenos(d) + ' que los demás';
}
// «El promedio por bulto engaña», con el caso más grande de los datos: una oración por pedazo.
export function notaEngania(k, vuelta, enMomento) {
  const sube = (v) => (v >= 0 ? 'sube' : 'baja');
  let n = '**El promedio por bulto engaña.** ' + k.nombre + ' pagó ' + fmtPlata(k.pc) + ' por bulto, ' + fmtPlata(Math.abs(k.dif)) + ' '
    + masMenos(k.dif) + ' que los demás (' + fmtPct(k.dif / k.pd * 100, 1, true) + ').';
  if (Math.abs(k.mezcla) >= 0.5) n += ' La mezcla le ' + sube(k.mezcla) + ' el bulto ' + fmtPlata(Math.abs(k.mezcla)) + (k.mezclaPor ? ': ' + mezclaTxt(k.mezclaPor) : '') + '.';
  if (Math.abs(k.momento) >= 0.5) n += ' El momento se lo ' + sube(k.momento) + ' ' + fmtPlata(Math.abs(k.momento)) + (k.momentoMes ? ': ' + momentoTxt(k) : '') + '.';
  const d = k.indice - 100;
  n += ' Y por lo mismo, ' + enMomento + ', paga ' + (Math.abs(d) < 0.05 ? 'como los demás' : fmtPct(Math.abs(d), 1) + ' ' + masMenos(d) + ' que los demás')
    + ' (' + conSigno(k.precio) + ' por bulto)';
  n += vuelta ? ': parece que paga ' + masMenos(k.dif) + ' y paga ' + masMenos(k.precio) + '.' : '.';
  return n;
}

// El mismo orden que el hueco (!solido) y que tipCliente: poca base, provisorio, casualidad.
function confianzaTxt(c) {
  const base = c.pocaBase ? 'Poca base' : c.provisorio ? 'Provisorio' : !c.firme ? 'Puede ser casualidad' : 'Firme';
  return c.cobertura < MIN_COBERTURA ? base + ' · ' + fmtPct((1 - c.cobertura) * 100) + ' sin comparar' : base;
}

function tipResumen(c, enMomento) {
  const l = [c.nombre];
  if (c.nClientes != null) l.push('Cluster de ' + fmtNum(c.nClientes) + (c.nClientes === 1 ? ' cliente' : ' clientes') + ' con remitos; los demás son los clientes de afuera');
  l.push('Por bulto pagó ' + fmtPlata(c.pc) + '; los demás, ' + fmtPlata(c.pd) + ' (' + fmtPct(c.dif / c.pd * 100, 1, true) + ')');
  l.push('· Por la mezcla: ' + conSigno(c.mezcla) + (c.mezclaPor ? ' — ' + mezclaTxt(c.mezclaPor) : ''));
  l.push('· Por el momento: ' + conSigno(c.momento) + (c.momentoMes ? ' — ' + momentoTxt(c) : ''));
  l.push('· Por el precio: ' + conSigno(c.precio) + (c.indice != null ? ' — ' + precioTxt(c) + ', ' + enMomento : ''));
  if (c.brecha != null) l.push((c.brecha >= 0 ? 'De más: ' : 'De menos: ') + fmtPlata(Math.abs(c.brecha)) + ' en lo que se está mirando');
  l.push(fmtNum(c.qP) + ' bultos con precio' + (cerrarSuma(c.q - c.qP) > 0 ? ' (de ' + fmtNum(c.q) + ' remitidos: lo sin precio no entra en esta cuenta)' : ''));
  if (c.pocaBase) l.push('⚠ Poca base: tomarlo con pinzas');
  else {
    if (c.provisorio) l.push('⚠ Provisorio: ' + fmtPct((1 - (c.cobPrecio || 0)) * 100) + ' de sus bultos todavía no tiene precio');
    if (!c.firme) l.push('El precio todavía puede ser casualidad');
  }
  if (c.cobertura < MIN_COBERTURA) l.push('⚠ ' + fmtPct((1 - c.cobertura) * 100) + ' de sus bultos no tuvo con quién compararse ' + enMomento + ': lo de esos bultos queda en «momento» y puede ser precio');
  l.push('Un clic abre su ficha, producto por producto');
  return l.join('\n');
}

function tipColumna(col, c, enMomento) {
  if (col === 'dif') {
    return c.nombre + '\nDiferencia por bulto: ' + conSigno(c.dif) + ' (' + fmtPct(c.dif / c.pd * 100, 1, true) + ')\nPagó ' + fmtPlata(c.pc)
      + ' por bulto; los demás, sin él, ' + fmtPlata(c.pd) + '\n= mezcla ' + conSigno(c.mezcla) + ' + momento ' + conSigno(c.momento) + ' + precio ' + conSigno(c.precio);
  }
  if (col === 'mezcla') {
    return c.nombre + '\nPor la mezcla: ' + conSigno(c.mezcla) + ' por bulto' + (c.mezclaPor ? '\n' + mezclaTxt(c.mezclaPor) : '')
      + '\nNo es bueno ni malo: es lo que lleva.';
  }
  if (col === 'momento') {
    return c.nombre + '\nPor el momento: ' + conSigno(c.momento) + ' por bulto' + (c.momentoMes ? '\n' + momentoTxt(c) : '')
      + (c.cobertura < MIN_COBERTURA ? '\n⚠ ' + fmtPct((1 - c.cobertura) * 100) + ' de sus bultos no tuvo con quién compararse ' + enMomento + ': lo de esos bultos queda acá y puede ser precio' : '')
      + '\nNo es bueno ni malo: es cuándo compra.';
  }
  return tipCliente({ nombre: c.nombre, nClientes: c.nClientes, q: c.q, qP: c.qP, indice: c.indice, ic: c.ic, brecha: c.brecha, qComp: c.qComp,
    celdas: { length: c.nCeldas }, momento: c.momentoCmp, cobertura: c.cobertura, pocaBase: c.pocaBase, firme: c.firme,
    provisorio: c.provisorio, cobPrecio: c.cobPrecio },
  ['Por el precio: ' + conSigno(c.precio) + ' por bulto (' + enMomento + ')']);
}

// Dos rayitas blancas cerca de la punta: la barra sigue más allá del borde.
function corte(x1, y, h, haciaDer, color) {
  const x = haciaDer ? x1 - 10 : x1 + 6;
  return '<path d="M' + n1(x) + ',' + n1(y + h + 1) + 'L' + n1(x + 3) + ',' + n1(y - 1) + 'M' + n1(x + 4) + ',' + n1(y + h + 1)
    + 'L' + n1(x + 7) + ',' + n1(y - 1) + '" stroke="' + color + '" stroke-width="1.6" fill="none"/>';
}

// Las marcas del eje que entran en una columna sin pisarse, siempre con el cero. La del borde
// se apoya hacia adentro (si no, en una columna angosta sólo entraría el cero y no se vería la
// escala). Devuelve [{ t, a: ancla }].
export function marcasDelEje(M, ancho, fmt) {
  const sx = (v) => (v + M) / (2 * M) * ancho;
  const caja = (t) => {
    const w = anchoTexto(fmt(t), 10), x = sx(t);
    if (x <= 2 && x - w / 2 < 0) return { t, a: 'start', x0: x, x1: x + w };
    if (x >= ancho - 2 && x + w / 2 > ancho) return { t, a: 'end', x0: x - w, x1: x };
    return { t, a: 'middle', x0: x - w / 2, x1: x + w / 2 };
  };
  for (const n of [8, 6, 4, 3, 2]) {
    const ts = ticksLindos(-M, M, n);
    if (!ts.some((t) => Math.abs(t) < 1e-9) || ts.length < 3) continue;
    const cs = ts.map(caja);
    if (cs.some((c) => c.x0 < -0.5 || c.x1 > ancho + 0.5)) continue;
    let ok = true;
    for (let i = 1; i < cs.length && ok; i++) if (cs[i].x0 - cs[i - 1].x1 < 5) ok = false;
    if (ok) return cs.map(({ t, a }) => ({ t, a }));
  }
  return [{ t: 0, a: 'middle' }];
}

const explica = {
  id: 'explica',
  titulo: 'Por qué paga distinto: mezcla, momento y precio',
  corto: 'Mezcla, momento y precio',
  grupo: 'precio',
  orden: 6,
  origen: 'La descomposición precio-volumen-mezcla (PVM) de las áreas de finanzas y las consultoras (FTI Consulting 2024, Vendavo), aplicada entre clientes en vez de entre períodos, con el momento de la temporada aparte; dibujada como el puente de precio de McKinsey en columnas con la misma escala (el «Waterfall Comparison» de Pricefx). Separa lo que es mezcla, lo que es momento y lo que es precio de verdad (la paradoja de Simpson).',
  pregunta: 'Cuando un cliente «paga más por bulto», ¿es porque lleva otros productos, porque compra en otro momento de la temporada, o porque de verdad paga más?',
  comoSeLee: [
    'Cada renglón es un cliente y cada columna es un pedazo de su diferencia, en **$ por bulto**. Las cuatro columnas tienen **la misma escala**: una barra el doble de larga es el doble de plata.',
    '**Diferencia por bulto** (gris): lo que pagó por bulto menos lo que pagaron por bulto **los demás clientes, sin él**.',
    '**Por la mezcla** (azul): lleva productos más caros o más baratos que los demás, como la caja de 10 kg contra la de 5. **Por el momento** (azul): compra cuando la fruta vale más o menos, como julio contra el pico. Las dos **explican** la diferencia: no son ni buenas ni malas.',
    '**Por el precio**: lo que paga distinto que los demás **por el mismo producto en el mismo momento**. Verde azulado si paga más, rojo si paga menos. **Es la que importa**: por todos sus bultos da la misma plata de más o de menos que la matriz.',
    'Mezcla + momento + precio suman **exacto** la diferencia por bulto.',
    'Una barra de precio **hueca** tiene poca base, más de la mitad de sus bultos sin precio todavía (provisorio) o una diferencia que puede ser casualidad. Una de momento hueca tiene muchos bultos que nadie más llevó en ese momento: ahí el momento y el precio no se pueden separar.',
    'Entran los 15 de más volumen y los elegidos; el resto está en la tabla. El volumen es **valorizado**: cada bulto a lo que valía esa semana, así se suman familias distintas. Lo que no tiene precio todavía no entra en esta cuenta. Un clic en un cliente abre su ficha.',
  ],
  usa: ['momento'],
  // Compara clientes o clusters: cada cluster contra los clientes de afuera (AN/specs/CLUSTERS_BASE.md).
  unidades: ['clientes', 'clusters'],
  // El aviso de «el mismo mes» / «todo el período» lo da esta herramienta, más preciso que el
  // del catálogo: acá lo que se pierde es la columna del momento, que queda adentro del precio.
  avisaMomento: true,
  controles: [
    { id: 'orden', t: 'Ordenar por', tipo: 'seg', def: 'volumen', opciones: [{ v: 'volumen', t: 'Volumen' }, { v: 'diferencia', t: 'Diferencia por bulto' }, { v: 'precio', t: 'Precio de verdad' }] },
    { id: 'cuantos', t: 'Clientes', tipo: 'seg', def: '15', opciones: [{ v: '15', t: 'Los 15 de más volumen' }, { v: 'todos', t: 'Todos' }] },
  ],

  analizar(ctx) {
    const momento = ctx.momento;
    const enMomento = EN_MOMENTO[momento] || EN_MOMENTO.semana;
    const pc = porCliente(ctx);
    // SIEMPRE contra todos los demás: esta herramienta no usa «Contra» (usa: ['momento']) y un
    // control que no se ve no puede cambiar el resultado.
    const C = celdas(ctx, momento, 'todos');
    const porProd = [...celdas(ctx, 'periodo', 'todos').values()];
    const comp = comparables(ctx, momento, 'todos', ctx.minOtros);
    const T = textosDe(ctx);
    // Con clusters, todos elegidos (lo de oficio) no es «elegir»: ninguno va en negrita.
    const marcado = (u) => ctx.esSeguido(u) && !(T.cl && ctx.seguidos.length >= (ctx.unidades || []).length);
    // Lo de TODOS, con cada cliente UNA vez: con clusters, un cliente que está en dos clusters
    // suma en lo suyo de los dos, pero en el total (de donde sale «los demás») una sola vez. Así
    // «los demás» de un cluster son los clientes de afuera, y nunca se resta dos veces a nadie.
    const pcUna = ctx.comoClientes ? porCliente(ctx.comoClientes()) : pc;
    let qT = 0, impT = 0;
    for (const c of pcUna.values()) { qT += c.qP; impT += c.imp; }
    // Cómo se llama cada envase (el texto que más bultos trae), para decirlo sólo en los productos
    // que vienen en más de uno: «lleva más DAMASCO · CAJA en CAJA 10 KG».
    const cuentaEnv = new Map(), envsDe = new Map();
    for (const r of ctx.filas) {
      const k = r.item + '|' + r.env;
      if (!cuentaEnv.has(k)) cuentaEnv.set(k, new Map());
      const m = cuentaEnv.get(k);
      m.set(r.envase, (m.get(r.envase) || 0) + r.q);
      if (!envsDe.has(r.item)) envsDe.set(r.item, new Set());
      envsDe.get(r.item).add(r.env);
    }
    const envaseDe = new Map();
    for (const [k, m] of cuentaEnv) {
      const item = k.slice(0, k.lastIndexOf('|'));
      if (envsDe.get(item).size < 2) continue;
      const [txt] = [...m.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0];
      envaseDe.set(k, txt.trim() || 'sin envase');
    }
    const suyas = new Map();
    for (const cel of C.values()) {
      for (const [k, x] of cel.cli) {
        if (!(x.qP > 0)) continue;
        if (!suyas.has(k)) suyas.set(k, []);
        suyas.get(k).push({ cel, x });
      }
    }
    const clientes = [], afuera = [];
    const ordenados = [...pc.values()].sort((a, b) => (b.vv - a.vv) || (b.q - a.q) || porClave(a, b));
    for (const c of ordenados) {
      const fila = { clave: c.clave, nombre: c.nombre, seguido: marcado(c.clave), nClientes: c.nClientes, q: c.q, vv: c.vv, qP: c.qP, qSin: c.qSin, qRaro: c.qRaro, imp: c.imp };
      if (!(c.qP > 0)) {
        afuera.push({ ...fila, motivo: c.qRaro > 0 && !c.qSin ? 'sus precios quedaron afuera por raros' : 'todo sin precio todavía' });
        continue;
      }
      if (!(cerrarSuma(qT - c.qP) > 0)) {
        afuera.push({ ...fila, pc: c.imp / c.qP, motivo: T.cl ? 'ningún cliente de afuera del cluster tiene precio para comparar' : 'ningún otro cliente tiene precio para comparar' });
        continue;
      }
      const o = comp.get(c.clave);
      if (!o || o.indice == null) {
        afuera.push({ ...fila, pc: c.imp / c.qP, motivo: T.nadie + ' llevó lo mismo ' + enMomento });
        continue;
      }
      clientes.push({ ...fila, ...explicarCliente(c, { qT, impT, porProd, suyas: suyas.get(c.clave) || [], comp, minOtros: ctx.minOtros, momento, envaseDe }) });
    }

    // De TODAS las diferencias por bulto entre clientes (pesadas por sus bultos), cuánto es
    // cada cosa. Se suman en valor absoluto: un +100 y un −100 son 200 de diferencia, no cero.
    const peso = (k) => sumar(clientes, (c) => Math.abs(c[k]) * c.qP);
    const tot = { mezcla: peso('mezcla'), momento: peso('momento'), precio: peso('precio') };
    const S = tot.mezcla + tot.momento + tot.precio;
    const participacion = S > 0 ? { mezcla: tot.mezcla / S, momento: tot.momento / S, precio: tot.precio / S } : null;

    // Donde el promedio por bulto dice lo CONTRARIO que la comparación de lo mismo contra lo
    // mismo (paga más por bulto y menos por lo mismo, o al revés). Con algo de base y con las
    // dos partes de más del 1% (si no, es ruido).
    const firmes = clientes.filter((c) => !c.pocaBase);
    const vueltas = firmes.filter((c) => Math.sign(c.dif) * Math.sign(c.precio) < 0
      && Math.abs(c.dif) >= MIN_DIVERGE * c.pd && Math.abs(c.precio) >= MIN_DIVERGE * c.pd);
    const plata = (c) => Math.abs(c.dif - c.precio) * c.qP;
    const mayor = (xs, f) => xs.slice().sort((a, b) => (f(b) - f(a)) || porClave(a, b))[0] || null;
    // El que más «parece» pagar más y en realidad no (la mayor diferencia por bulto en plata).
    // Sale de las vueltas: con el umbral del 1%, para no mostrar «+$ 3 por bulto y 0,0% menos».
    const parece = mayor(vueltas.filter((c) => c.dif > 0), (c) => c.dif * c.qP);
    const pareceMenos = mayor(vueltas.filter((c) => c.dif < 0), (c) => -c.dif * c.qP);
    // El caso más grande de los datos: el que más plata «mueve» la mezcla y el momento.
    const caso = mayor(vueltas, plata) || mayor(firmes, plata);
    const qSinComp = sumar(clientes, (c) => c.qSinComp), qPExpl = sumar(clientes, (c) => c.qP);
    return {
      momento, enMomento, minOtros: ctx.minOtros, txt: T,
      compartidos: T.cl ? [...pcUna.keys()].filter((k) => ctx.unidadesDe(k).length > 1).length : 0,
      general: { qP: qT, imp: impT, precio: qT > 0 ? impT / qT : null },
      clientes, afuera, participacion,
      vueltas: vueltas.map((c) => c.clave),
      parece: parece ? parece.clave : null,
      pareceMenos: pareceMenos ? pareceMenos.clave : null,
      caso: caso ? caso.clave : null,
      sinComparar: { q: qSinComp, frac: qPExpl > 0 ? aRedondo(qSinComp / qPExpl) : 0 },
      hayRemitos: pc.size > 0,
      // V1168: con clusters entran sólo los elegidos arriba. Para el vacío: cuántos se sacaron, cuáles
      // quedaron, y si hay remitos de clientes que no están en ninguno de ellos (siguen entre «los
      // demás»: acá se compara siempre contra todos).
      sacados: T.cl ? (ctx.sacados || []).length : 0,
      elegidos: T.cl ? (ctx.unidades || []).map((u) => ctx.nombre(u)) : [],
      hayRemitosAfuera: T.cl && ctx.filas.some((r) => !ctx.unidadesDe(r.clave).length),
    };
  },

  dibujar(d, { ancho = 900, op = {} } = {}) {
    if (!d.clientes.length) return vacio(d, ancho);
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const angosto = W < 640;
    const nCol = angosto ? 2 : 4;
    const { lista, resto } = elegirFilas(d, op);
    const porK = new Map(d.clientes.map((c) => [c.clave, c]));

    // ── Medidas ──
    // El nombre se mide y se recorta con la MISMA vara: anchoTexto letra por letra (una «W» no
    // mide lo que una «I»), un poco más ancho en los elegidos, que van en negrita.
    const TAM_N = 11.5;
    const factorN = (c) => (c.seguido ? NEGRITA : 1);
    const largo = Math.max(...lista.map((c) => anchoTexto(c.nombre, TAM_N) * factorN(c)));
    const nombreW = Math.round(Math.max(76, Math.min(angosto ? W * 0.3 : Math.min(230, W * 0.2), largo + 16)));
    // Va apoyado a la derecha en nombreW − 10: entra en nombreW − 12 (2 px de aire a la izquierda).
    const nombreTxt = (c) => cortarTexto(c.nombre, (nombreW - 12) / factorN(c), TAM_N);
    const gap = angosto ? 10 : 16;
    const der = 8;
    const panelW = (W - nombreW - gap * (nCol - 1) - der) / nCol;
    const rowH = angosto ? 24 : 26, barH = 14;
    const enMomento = d.enMomento;
    const cols = COLUMNAS.map((c) => ({ ...c, s: c.id === 'precio' ? c.s + enMomento : c.s }));
    const cab = cols.map((c) => ({ t: partir(c.t, panelW - 4, 12, 2, 1.08, true), s: partir(c.s, panelW - 4, 10.5, 2, 1, true) }));
    const bandas = [];
    for (let i = 0; i < cols.length; i += nCol) bandas.push(cols.slice(i, i + nCol).map((c, j) => ({ ...c, cab: cab[i + j] })));
    const altoCab = (b) => Math.max(...b.map((c) => c.cab.t.length * 15 + c.cab.s.length * 13)) + 8;

    // ── La escala: una sola para las cuatro columnas, simétrica ──
    const { M } = escalaSimetrica(lista.flatMap((c) => [c.dif, c.mezcla, c.momento, c.precio]));
    // Las marcas van sin «+»: el lado ya lo dice, y así entran más en una columna angosta.
    const fmtEje = (t) => (Math.abs(t) < 1e-9 ? '0' : fmtNum(t));
    const marcas = marcasDelEje(M, panelW - 4, fmtEje);

    let s = '';
    let y = 4;
    const zebra = [], cuerpo = [];
    for (const [bi, banda] of bandas.entries()) {
      const yCab = y;
      const yR = yCab + altoCab(banda);
      const yFin = yR + lista.length * rowH;
      for (let i = 1; i < lista.length; i += 2) {
        zebra.push('<rect x="0" y="' + n1(yR + i * rowH) + '" width="' + W + '" height="' + rowH + '" fill="' + COLOR.cuadrante + '"/>');
      }
      for (const [j, col] of banda.entries()) {
        const px0 = nombreW + j * (panelW + gap), px1 = px0 + panelW;
        const sx = (v) => px0 + 2 + (Math.max(-M, Math.min(M, v)) + M) / (2 * M) * (panelW - 4);
        let yy = yCab + 12;
        for (const t of col.cab.t) { cuerpo.push(texto(px0 + panelW / 2, yy, t, { tam: 12, color: COLOR.tinta, ancla: 'middle', peso: 700 })); yy += 15; }
        for (const t of col.cab.s) { cuerpo.push(texto(px0 + panelW / 2, yy - 2, t, { tam: 10.5, color: COLOR.tinta2, ancla: 'middle' })); yy += 13; }
        // La grilla de un pelo y el cero (el eje), detrás de las barras.
        for (const { t } of marcas) {
          if (Math.abs(t) < 1e-9) continue;
          cuerpo.push('<line x1="' + n1(sx(t)) + '" x2="' + n1(sx(t)) + '" y1="' + n1(yR) + '" y2="' + n1(yFin) + '" stroke="' + COLOR.grilla + '" stroke-width="1"/>');
        }
        cuerpo.push('<line x1="' + n1(sx(0)) + '" x2="' + n1(sx(0)) + '" y1="' + n1(yR - 3) + '" y2="' + n1(yFin + 3) + '" stroke="' + COLOR.eje + '" stroke-width="1"/>');
        for (const { t, a } of marcas) cuerpo.push(texto(sx(t), yFin + 15, fmtEje(t), { tam: 10, color: COLOR.tinta2, ancla: a }));
        // Las barras.
        for (const [i, c] of lista.entries()) {
          const v = c[col.id];
          const yb = yR + i * rowH + (rowH - barH) / 2, mid = yR + i * rowH + rowH / 2;
          const color = col.id === 'dif' ? COLOR_DIFERENCIA : col.id === 'precio' ? (v >= 0 ? COLOR.mas : COLOR.menos) : COLOR.serie[0];
          const hueco = col.id === 'precio' ? !c.solido : col.id === 'momento' ? c.cobertura < MIN_COBERTURA : false;
          const x0 = sx(0), x1 = sx(v);
          cuerpo.push('<g data-col="' + col.id + '">' + barraH(x0, x1, yb, barH, { color, tip: tipColumna(col.id, c, enMomento), clave: c.clave, hueco }) + '</g>');
          if (Math.abs(v) > M) cuerpo.push(corte(x1, yb, barH, v > 0, hueco ? color : '#fff'));
          // El número, sólo en la columna del precio y sólo si entra: en la punta, o si no del
          // otro lado del cero. Si no entra en ninguno, queda en el globito y en la tabla.
          if (col.id === 'precio') {
            const txt = numSigno(v), w = anchoTexto(txt, 10.5);
            const punta = v >= 0 ? { x: x1 + 4, a: 'start', ok: x1 + 4 + w <= px1 } : { x: x1 - 4, a: 'end', ok: x1 - 4 - w >= px0 };
            const otro = v >= 0 ? { x: x0 - 4, a: 'end', ok: x0 - 4 - w >= px0 } : { x: x0 + 4, a: 'start', ok: x0 + 4 + w <= px1 };
            const e = punta.ok ? punta : otro.ok ? otro : null;
            if (e) cuerpo.push(texto(e.x, mid + 3.5, txt, { tam: 10.5, color: COLOR.tinta, ancla: e.a, halo: true, clase: 'cpr-lbl-pt' }));
          }
        }
      }
      // Los nombres, a la izquierda de cada banda: un clic abre la ficha.
      for (const [i, c] of lista.entries()) {
        const yRow = yR + i * rowH;
        cuerpo.push('<g class="cpr-m" data-tip="' + escTip(tipResumen(c, enMomento)) + '" data-clave="' + esc(c.clave) + '">'
          + '<rect x="0" y="' + n1(yRow) + '" width="' + (nombreW - 4) + '" height="' + rowH + '" fill="transparent" class="cpr-hit"/>'
          + texto(nombreW - 10, yRow + rowH / 2 + 4, nombreTxt(c), { tam: TAM_N, color: COLOR.tinta, ancla: 'end', peso: c.seguido ? 700 : 400 })
          + '</g>');
      }
      y = yFin + 24 + (bi < bandas.length - 1 ? 14 : 0);
    }
    // Lo que dice el pie: la unidad, la misma escala, y lo que no entró.
    const pie = ['En $ por bulto. Las cuatro columnas tienen la misma escala.'];
    const T = d.txt;
    if (resto > 0) pie.push('Y ' + resto + ' ' + (resto === 1 ? T.uno : T.varios) + ' más en la tabla.');
    if (d.afuera.length) {
      pie.push(d.afuera.length + ' ' + (d.afuera.length === 1 ? T.uno + ' no se puede explicar' : T.varios + ' no se pueden explicar')
        + ' (sin precio todavía, o sin nadie con quién compararlo): está' + (d.afuera.length === 1 ? '' : 'n') + ' en la tabla con el motivo.');
    }
    for (const linea of pie) {
      for (const t of partir(linea, W - 12, 11, 3)) { y += 15; cuerpo.push(texto(6, y, t, { tam: 11, color: COLOR.tinta2 })); }
    }
    const H = Math.round(y + 10);
    s = zebra.join('') + cuerpo.join('');
    const svg = svgDoc({ ancho: W, alto: H, titulo: 'Por qué paga distinto: mezcla, momento y precio de ' + lista.length + ' ' + T.varios,
      desc: 'Por cada ' + T.uno + ', la diferencia por bulto contra los demás partida en mezcla, momento y precio, en pesos por bulto y con la misma escala.', cuerpo: s });

    // ── Las fichas de arriba ──
    const kpis = [];
    if (d.participacion) {
      const [pm, pt, pp] = porcentajesQueSuman([d.participacion.mezcla, d.participacion.momento, d.participacion.precio]);
      kpis.push(kpi('Por la mezcla', pm + '%', 'de las diferencias por bulto entre ' + T.varios + ': llevan otros productos'));
      kpis.push(kpi('Por el momento', pt + '%', 'compran en otra época de la temporada'));
      kpis.push(kpi('Por el precio de verdad', pp + '%', 'pagan distinto por lo mismo, ' + enMomento));
    }
    const pa = d.parece ? porK.get(d.parece) : null, pm = d.pareceMenos ? porK.get(d.pareceMenos) : null;
    const porLoMismo = (c) => fmtPct(Math.abs(c.indice - 100), 1) + ' ' + masMenos(c.indice - 100);
    if (pa) {
      kpis.push(kpi('Parece que paga más, y no', corto(pa.nombre, 30), 'paga ' + fmtPlata(pa.dif) + ' más por bulto que los demás, pero por lo mismo paga ' + porLoMismo(pa)));
    } else if (pm) {
      kpis.push(kpi('Parece que paga menos, y no', corto(pm.nombre, 30), 'paga ' + fmtPlata(-pm.dif) + ' menos por bulto que los demás, pero por lo mismo paga ' + porLoMismo(pm)));
    } else {
      kpis.push(kpi('El promedio por bulto', 'No engaña', 'ningún ' + T.uno + ' parece pagar más y paga menos por lo mismo, o al revés (por más de un 1%)'));
    }

    const tabla = tablaExplica(d, op, W);

    // ── Lo que dice ──
    const notas = [];
    const k = d.caso ? porK.get(d.caso) : null;
    if (k) notas.push(notaEngania(k, d.vueltas.includes(k.clave), enMomento));
    if (d.vueltas.length) {
      notas.push('En **' + d.vueltas.length + ' de ' + d.clientes.length + ' ' + T.varios + '** el promedio por bulto dice lo contrario que la comparación de lo mismo contra lo mismo: paga más por bulto y menos por lo mismo, o al revés.');
    }
    notas.push('**Lo que se negocia es «por el precio»:** la mezcla y el momento explican por qué el bulto de un ' + T.uno + ' vale distinto, pero no son plata que se pierde ni que se gana.');
    notas.push('El bulto promedio de todos los clientes salió ' + fmtPlata(d.general.precio) + '. Cada ' + T.uno + ' se compara con lo que pagaron **los demás, sin él**, así que la vara cambia un poco de uno a otro (más en los grandes): si se lo contara, el grande arrastraría el promedio hacia su propio precio.');
    // Con clusters, quiénes son «los demás» de un cluster, dicho una vez y con el número.
    if (T.cl) notas.push('**Los demás de un cluster** son los clientes que no están en él: un cliente que está en dos clusters suma en lo de los dos, pero nunca se compara contra sí mismo y en «los demás» cuenta una sola vez.' + (d.compartidos ? ' Acá hay ' + d.compartidos + (d.compartidos === 1 ? ' cliente que está' : ' clientes que están') + ' en más de un cluster.' : ''));

    const avisos = [];
    // Lo que el catálogo avisa con el mes y el período (AVISO_MOMENTO), dicho para esta herramienta:
    // lo que se pierde es justo la columna del momento.
    if (d.momento === 'periodo') avisos.push('Comparando **todo el período junto** no se puede separar el momento: lo que es por comprar en otra época queda adentro de «por el precio». Para separar los tres, elegí «la misma semana».');
    if (d.momento === 'mes') avisos.push('Comparando **el mismo mes**, «por el momento» separa sólo un mes de otro: si adentro del mes el precio subió o bajó, lo que es por comprar en la semana cara o en la barata queda adentro de «por el precio». Para separar los tres, elegí «la misma semana».');
    // Lo que se sugiere es la ventana que sigue, más ancha: nunca la que ya está elegida.
    const masAncha = { dia: 'la misma semana', semana: 'el mismo mes' }[d.momento];
    if (d.sinComparar.frac > 0.1) {
      avisos.push('El **' + fmtPct(d.sinComparar.frac * 100) + ' de los bultos con precio** no tuvo con quién compararse ' + enMomento
        + ': lo de esos bultos queda en «por el momento» y puede ser precio.' + (masAncha ? ' Con «' + masAncha + '» se separa mejor.' : ''));
    }
    const dudosos = lista.filter((c) => !c.solido).length;
    if (dudosos > lista.length / 2) {
      avisos.push('Más de la mitad de las barras de precio son **huecas** (poca base o diferencia que puede ser casualidad). Con más fechas'
        + (masAncha ? ', o con «' + masAncha + '»,' : '') + ' la comparación se afirma.');
    }

    return resultado({
      svg, alto: H, kpis, tabla, notas, avisos,
      leyenda: [
        { color: COLOR_DIFERENCIA, t: 'Diferencia por bulto' },
        { color: COLOR.serie[0], t: 'Mezcla y momento: explican, no son buenos ni malos' },
        { color: COLOR.mas, t: 'Por el precio: paga más por lo mismo' },
        { color: COLOR.menos, t: 'Paga menos por lo mismo' },
        { color: COLOR.tinta2, hueco: true, t: 'Hueco: no darlo por cierto todavía' },
      ],
      datos: { filas: lista.map((c) => c.clave), resto, escala: { M, panelW, nombreW, columnasPorBanda: nCol } },
    });
  },
};

// ── LA TABLA: todos los clientes, en el mismo orden que el gráfico ──────────────────
// Sin barra lateral (regla del panel): las columnas van en % y lo que no entra se corta con «…».
// Pero diez columnas de plata en una pantalla de 700 px son diez «$ 1…»: la tabla se arma
// para el ancho que hay. Completa desde TABLA_COMPLETA px; en una pantalla mediana, seis
// columnas (el precio por bulto y el de los demás van debajo del nombre); en un teléfono,
// cuatro y sin el «$» (lo dice el título). Los números son los mismos.
export const TABLA_COMPLETA = 980, TABLA_CHICA = 560;
export function modoTabla(W) { return W >= TABLA_COMPLETA ? 'completa' : W >= TABLA_CHICA ? 'media' : 'chica'; }

export function tablaExplica(d, op, W) {
  const modo = modoTabla(W);
  const T = d.txt;
  const chica = modo === 'chica';
  const P = chica ? numSigno : conSigno;
  const sub = (s) => '<br><small style="color:' + COLOR.tinta2 + '">' + esc(s) + '</small>';
  const marca = (v) => '<i style="display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:4px;background:' + (v >= 0 ? COLOR.mas : COLOR.menos) + '"></i>';
  const link = (x) => '<a class="cpr-at-cli" data-clave="' + esc(x.clave) + '">' + esc(x.nombre) + '</a>';
  const contra = (c) => (chica ? fmtNum(c.pc) + ' contra ' + fmtNum(c.pd) : fmtPlata(c.pc) + ' contra ' + fmtPlata(c.pd));
  const tipCli = (c) => c.nombre + ': pagó ' + fmtPlata(c.pc) + ' por bulto; los demás, sin él, ' + fmtPlata(c.pd) + '. '
    + fmtNum(c.qP) + ' bultos con precio de ' + fmtNum(c.q) + ' remitidos.';
  const plata = (c) => (c.brecha != null
    // Corta («$ 6,9 M») para que entre; la cifra entera, al pasar el mouse.
    ? { h: marca(c.brecha) + esc((c.brecha >= 0.5 ? '+' : '') + fmtPlataCorta(c.brecha)) + (modo === 'media' ? sub(confianzaCorta(c)) : ''),
      tip: (c.brecha >= 0 ? 'De más: ' : 'De menos: ') + fmtPlata(Math.abs(c.brecha)) + ' · ' + confianzaTxt(c) }
    : '—');
  const precio = (c) => ({ h: marca(c.precio) + '<b>' + esc(P(c.precio)) + '</b>'
    + sub(c.indice != null ? fmtPct(c.indice - 100, 1, true) + (modo === 'completa' ? ' por lo mismo' : '') : '—') });
  const dif = (c) => ({ h: esc(P(c.dif)) + sub(fmtPct(c.dif / c.pd * 100, 1, true)) });

  let columnas, celdas, celdasAfuera, pie;
  if (modo === 'completa') {
    columnas = [
      { t: T.Uno, a: 'l', w: '17%', partir: true },
      { t: 'Bultos con precio', a: 'r', w: '7.5%', tip: 'Lo que no tiene precio todavía cuenta en el volumen, pero no en esta cuenta' },
      { t: 'Por bulto', a: 'r', w: '8.5%', tip: 'Lo que pagó por bulto, en promedio' },
      { t: 'Los demás', a: 'r', w: '8.5%', tip: (T.cl ? 'Lo que pagaron por bulto los clientes de afuera del cluster' : 'Lo que pagaron por bulto los demás clientes, sin él') },
      { t: 'Diferencia', a: 'r', w: '9%', tip: 'Por bulto contra los demás; abajo, en % de lo que pagaron los demás por bulto' },
      { t: 'Por la mezcla', a: 'r', w: '8.5%', tip: 'Lleva productos más caros o más baratos que los demás ($ por bulto)' },
      { t: 'Por el momento', a: 'r', w: '8.5%', tip: 'Compra cuando la fruta vale más o menos ($ por bulto)' },
      { t: 'Por el precio', a: 'r', w: '10%', tip: 'Paga distinto por lo mismo en el mismo momento ($ por bulto); abajo, el % por lo mismo, igual que el índice de la matriz' },
      { t: 'De más / de menos', a: 'r', w: '11%', tip: 'Por el precio, por todos sus bultos: lo que pagó contra lo que habrían pagado los demás por lo mismo' },
      { t: 'Confianza', a: 'l', w: '11.5%', partir: true },
    ];
    celdas = (c) => [{ h: link(c), tip: tipCli(c) }, { t: fmtNum(c.qP), tip: fmtNum(c.q) + ' bultos remitidos, ' + fmtNum(c.qP) + ' con precio' },
      fmtPlata(c.pc), fmtPlata(c.pd), dif(c), conSigno(c.mezcla), conSigno(c.momento), precio(c), plata(c), { t: confianzaTxt(c), tip: confianzaTxt(c) }];
    // El motivo y la confianza, con su globito: si la columna los corta con «…», se leen enteros ahí.
    celdasAfuera = (a) => [{ h: link(a), tip: a.nombre }, { t: fmtNum(a.qP), tip: fmtNum(a.q) + ' bultos remitidos, ' + fmtNum(a.qP) + ' con precio' },
      a.pc != null ? fmtPlata(a.pc) : '—', '—', '—', '—', '—', '—', '—', { t: a.motivo, tip: a.nombre + ': ' + a.motivo }];
    pie = ['Promedio de todos los clientes', fmtNum(d.general.qP), fmtPlata(d.general.precio), '', '', '', '', '', '', ''];
  } else if (modo === 'media') {
    columnas = [
      { t: T.Uno + ' (por bulto contra los demás)', a: 'l', w: '30%', partir: true },
      { t: 'Diferencia', a: 'r', w: '14%', tip: 'Por bulto contra los demás; abajo, en % de lo que pagaron los demás por bulto' },
      { t: 'Por la mezcla', a: 'r', w: '12%' },
      { t: 'Por el momento', a: 'r', w: '12%' },
      { t: 'Por el precio', a: 'r', w: '15%', tip: 'Abajo, el % por lo mismo, igual que el índice de la matriz' },
      { t: 'De más / de menos', a: 'r', w: '17%' },
    ];
    celdas = (c) => [{ h: link(c) + sub(contra(c)), tip: tipCli(c) }, dif(c), conSigno(c.mezcla), conSigno(c.momento), precio(c), plata(c)];
    celdasAfuera = (a) => [{ h: link(a) + sub(a.motivo), tip: a.nombre + ': ' + a.motivo }, '—', '—', '—', '—', '—'];
    pie = ['Todos: ' + fmtPlata(d.general.precio) + ' por bulto', '', '', '', '', ''];
  } else {
    columnas = [
      { t: T.Uno + ' ($ por bulto)', a: 'l', w: '40%', partir: true },
      { t: 'Diferencia', a: 'r', w: '20%' },
      { t: 'Mezcla / momento', a: 'r', w: '20%' },
      { t: 'Precio', a: 'r', w: '20%' },
    ];
    celdas = (c) => [{ h: link(c) + sub(contra(c)), tip: tipCli(c) }, dif(c),
      { h: esc(P(c.mezcla)) + '<br>' + esc(P(c.momento)) }, precio(c)];
    celdasAfuera = (a) => [{ h: link(a) + sub(a.motivo), tip: a.nombre + ': ' + a.motivo }, '—', '—', '—'];
    pie = ['Todos: ' + fmtNum(d.general.precio) + ' por bulto', '', '', ''];
  }
  const filas = ordenar(d.clientes, op.orden).map((c) => ({ clave: c.clave,
    clase: c.solido && c.cobertura >= MIN_COBERTURA ? '' : 'cpr-at-dudoso', celdas: celdas(c) }));
  for (const a of d.afuera) filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: celdasAfuera(a) });
  return tablaHtml({ columnas, filas, pie, ancho: W });
}
function confianzaCorta(c) {
  const base = c.pocaBase ? 'poca base' : c.provisorio ? 'provisorio' : !c.firme ? 'quizá casualidad' : 'firme';
  return c.cobertura < MIN_COBERTURA ? base + ' · ' + fmtPct((1 - c.cobertura) * 100) + ' sin comparar' : base;
}

// Lo que se sugiere cuando nadie llevó lo mismo en el mismo momento: la ventana que sigue, más ancha
// (nunca la que ya está elegida), o más fechas.
const PROBA_CON = {
  dia: 'Probá con «la misma semana» o con más fechas',
  semana: 'Probá con «el mismo mes» o con más fechas',
  mes: 'Probá con más fechas, o con «todo el período junto» (ahí el momento no se separa)',
};
const probaCon = (momento) => PROBA_CON[momento] || 'Probá con más fechas u otra familia';

// Cuando no hay nada que dibujar, se dice por qué, y lo que hay va a la tabla con su motivo.
function vacio(d, ancho = null) {
  // En %, como la otra tabla: con anchos fijos en px, a 320 px el nombre se quedaba sin lugar.
  const tablaAfuera = d.afuera.length ? tablaHtml({
    columnas: [{ t: d.txt.Uno, a: 'l', w: '38%', partir: true }, { t: 'Bultos', a: 'r', w: '14%' }, { t: 'Con precio', a: 'r', w: '14%' }, { t: 'Por qué no entra', a: 'l', w: '34%' }],
    filas: d.afuera.map((a) => ({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
      { h: '<a class="cpr-at-cli" data-clave="' + esc(a.clave) + '">' + esc(a.nombre) + '</a>', tip: a.nombre }, fmtNum(a.q), fmtNum(a.qP),
      { t: a.motivo, tip: a.motivo }] })),
    ancho,
  }) : '';
  const T = d.txt;
  // Con clusters sacados arriba (V1168) entran sólo los elegidos, y cada uno se sigue comparando contra
  // TODOS los clientes de afuera de él, también los de los sacados (acá siempre es contra todos). Que
  // quede uno solo no quiere decir «nadie afuera» ni que haya que armar otro cluster: se dice lo que
  // pasa (no tiene remitos, o su motivo, el mismo de la tabla). Sin sacados, lo de siempre.
  const sacados = T.cl && d.sacados > 0;
  const conPrecio = d.afuera.filter((a) => a.qP > 0).length;
  let titulo, txt;
  if (!d.hayRemitos && sacados && d.hayRemitosAfuera) {
    const uno = d.elegidos.length === 1;
    titulo = uno ? 'El cluster elegido no tiene remitos' : 'Los clusters elegidos no tienen remitos';
    txt = (uno ? '«' + d.elegidos[0] + '», el único cluster elegido arriba, no tiene' : 'Ninguno de los ' + d.elegidos.length + ' clusters elegidos arriba tiene')
      + ' remitos en lo que se está mirando. Elegí arriba ' + (uno ? 'otro cluster' : 'otros clusters') + ', o probá con otras fechas.';
  } else if (!d.hayRemitos) {
    titulo = 'No hay remitos para explicar';
    txt = 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.';
  } else if (!(d.general.qP > 0)) {
    titulo = 'Todavía no hay precios para explicar';
    txt = 'Hay ' + d.afuera.length + ' ' + (d.afuera.length === 1 ? T.uno : T.varios) + (sacados ? (d.afuera.length === 1 ? ' elegido' : ' elegidos') : '')
      + ' con remitos, pero todo está sin precio todavía (consignación sin liquidar). Esta herramienta explica precios: hace falta mercadería con precio.';
  } else if (sacados && d.afuera.length === 1) {
    // Con precio y alguien de afuera con precio, lo que faltó es llevar lo mismo en el mismo momento:
    // ahí sirve una ventana más ancha. Si no (todo lo suyo sin precio, o nadie de afuera con precio),
    // otras fechas.
    const a = d.afuera[0];
    const sinCruce = a.qP > 0 && cerrarSuma(d.general.qP - a.qP) > 0;
    titulo = 'El cluster elegido no se puede explicar';
    txt = '«' + a.nombre + '» tiene remitos, pero no se puede explicar: ' + a.motivo + '. '
      + (sinCruce ? probaCon(d.momento) : 'Probá con otras fechas') + ', o agregá arriba otro cluster.';
  } else if (sacados && conPrecio <= 1) {
    titulo = 'Ningún cluster elegido se puede explicar';
    txt = 'Hay ' + d.afuera.length + ' clusters elegidos con remitos, pero ninguno se puede explicar: en la tabla está cada uno con su motivo. '
      + probaCon(d.momento) + ', o agregá arriba otro cluster.';
  } else if (conPrecio <= 1) {
    titulo = T.cl ? 'Hacen falta al menos dos clusters con precio' : 'Hace falta más de un cliente con precio';
    txt = T.cl
      ? 'Para explicar por qué un cluster paga distinto hay que tener con quién compararlo: clientes con precio afuera de él. En lo que se está mirando hay un solo cluster con precio y nadie afuera. Armá otro cluster, o dejá algún cliente afuera (va a aparecer «Sin cluster»).'
      : 'Para explicar por qué un cliente paga distinto hay que tener con quién compararlo, y en lo que se está mirando hay un solo cliente con precio.';
  } else {
    titulo = 'Nadie se puede comparar';
    txt = 'Hay ' + T.varios + ' con precio, pero ninguno llevó lo mismo ' + d.enMomento + ' que otro. ' + probaCon(d.momento) + '.';
  }
  return resultado({ vacio: { titulo, texto: txt }, tabla: tablaAfuera });
}

export default explica;
