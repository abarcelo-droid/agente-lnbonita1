// src/servicios/sg_precios_h_ficha.js
// ══ HERRAMIENTA · FICHA DEL CLIENTE (V1165) ═════════════════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto».
//
// QUÉ ES. Lo que se abre con un clic en CUALQUIER cliente de cualquier herramienta (todo lo que
// lleva data-clave). No está en la lista de botones (grupo «oculta»): es adonde lleva cada
// pregunta que deja otra herramienta. Contesta una sola: ¿cómo paga ESTE cliente, producto por
// producto, contra los demás?
//
// EL CONTRATO CON EL PANEL (cprFicha, en panel.html): la pide con &cliente=<clave> y
// &ancho=<320 a 1120>, y pinta kpis, svg (o vacio), avisos + notas y tabla. El nombre y el
// período los pone él. NO pinta la leyenda: por eso la leyenda va ADENTRO del dibujo. Y adentro
// de la ficha un clic no abre otra (CLAUDE.md: «adentro de una ficha no se abre otra ventana»):
// las marcas llevan globito pero no data-clave.
//
// LA CUENTA ES LA DE LA BASE, ABIERTA POR PRODUCTO. Las celdas comparables del cliente son las
// de comparables(): el mismo producto, en el mismo envase y el mismo momento, contra los DEMÁS
// sin él (si se contara a sí mismo, el cliente grande se escondería en su propio promedio). Acá
// se agrupan por PRODUCTO (item|env):
//     índice del producto = Σ lo que pagó / Σ (precio de los demás × sus bultos) × 100
//     plata del producto  = Σ lo que pagó − Σ lo que habría pagado a precio de los demás
// Como son LAS MISMAS celdas, la plata de los productos suma EXACTO la plata del cliente, y el
// índice de «todos sus productos» es el MISMO número que la matriz (o.indice de la base).
//   · SU PRECIO y EL DE LOS DEMÁS van por bulto y sólo adentro de un producto (ahí el bulto es el
//     mismo): su precio = lo que pagó ÷ sus bultos comparados; el de los demás = lo que habría
//     pagado a precio de los demás ÷ esos mismos bultos (el precio de los demás de cada semana,
//     pesado con SUS bultos de esa semana). Así su precio ÷ el de los demás = el índice, exacto.
//     Un precio por bulto NUNCA se promedia entre productos distintos: en «todos» va «—».
//   · CUÁNTO CREERLE A CADA PRODUCTO: el MISMO método que al cliente entero (margenIndice de la
//     base: semanas enteras sorteadas, al 95%, con el piso del vaivén moderado con el de la
//     cartera), con una semilla fija por cliente y producto. El piso se mide sobre LAS MISMAS
//     unidades que se sortean: el vaivén de UN producto semana a semana alrededor de lo que ese
//     cliente paga por ESE producto, juntando toda la cartera (dispersion() de la base sobre los
//     productos de cada cliente). El de comparables() mide semanas con todos los productos juntos:
//     en el banco da 0,039 contra 0,053 de un producto solo, y dejaba el margen de cada producto
//     un 26% más angosto de lo que la casualidad permite. Poca base con menos de 20 bultos o de 3
//     semanas comparadas (los umbrales de la base); provisorio si más de la mitad de ESE producto
//     está sin precio (o con un precio raro). Hueco = no sólido.
//   · SEMANA POR SEMANA: lo del cliente en cada ventana (porVentana de la base), todos sus
//     productos juntos contra los demás en la misma ventana. No se le saca margen a una semana
//     sola: un punto va HUECO si esa semana tuvo menos de 20 bultos comparados, o si más de la
//     mitad de lo que llevó esa semana está sin precio (provisorio, como el cliente). La línea une
//     sólo ventanas SEGUIDAS: la semana siguiente, el mes siguiente o el día siguiente en que
//     hubo remitos (un domingo sin movimiento no corta; un martes en que él llevó algo que no se
//     pudo comparar, o en que otros compraron y él no, sí). No se inventa. Con «todo el período
//     junto» hay una sola ventana y no hay evolución.
//
// EL VOLUMEN va VALORIZADO (porCliente().vv: cada bulto a lo que se pagó por lo mismo esa
// semana entre todos), lo único que suma bien familias distintas. Los bultos se dan como cuenta
// (diciendo de cuántas familias son) y, producto por producto, en la tabla: adentro de un
// producto sí se suman. Lo SIN PRECIO TODAVÍA (consignación sin liquidar) cuenta en el volumen
// y nunca en un precio. Los precios raros los aparta la base; el aviso lo da la ficha y no el
// catálogo (avisaRaros): sólo los DEL CLIENTE, con sus bultos. El aviso del catálogo cuenta los
// renglones raros de todos, y en la ficha de un cliente sin ninguno hablaría de otros.
//
// LO QUE NO SE PUDO COMPARAR va a la tabla con SU motivo: todo sin precio todavía, el precio
// quedó afuera por raro, nadie más (o ningún otro elegido) llevó lo mismo en el mismo momento, o
// los que lo llevaron todavía no tienen precio (si B se llevó lo mismo esa semana en consignación,
// «nadie más llevó lo mismo» es falso, y «probá con otras fechas» no lo arregla: hay que esperar
// que se liquide). Con «al menos N clientes más», lo que faltó son N con PRECIO.
// Con «Contra: sólo los elegidos», un cliente que no está elegido NO se compara: se dice eso y
// nada más (decir «nadie más llevó lo mismo» sería mentir). Con clusters, lo mismo un cluster que
// no está elegido arriba, aunque la base lo sume para abrir su ficha (V1168: ctx.esElegido).
//
// QUIÉNES ENTRAN EN EL DIBUJO. Con muchos productos no se lee ninguno: van con barra los
// TOPE_BARRAS de más plata en juego, ordenados por índice (arriba el que más paga), y abajo la
// barra de «todos sus productos». El resto está en la tabla, y el dibujo dice cuántos son.

import {
  aRedondo, cerrarSuma, cerrarSumas, comparables, celdas, porCliente, margenIndice, dispersion, pisoDeClientes, hashTexto, porVentana, ventanaDe, ventanaTxt, itemTxt,
  MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA, NIVEL_MARGEN, nivelTxt,
  fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice, fmtDia,
  escalaLineal, ticksLindos, ejeX, ejeY, lineaRef, barraH, punto, texto, anchoTexto, cortarTexto, svgDoc,
  tablaHtml, kpi, resultado, sinDatos, tipCliente, COLOR, esc, escTip, sumar, unidadCelda, renglones,
} from './sg_precios_analisis.js';

export const TOPE_BARRAS = 15;          // productos con barra; el resto, en la tabla
export const ANCHO_NOMBRE_ARRIBA = 720; // menos que esto: el nombre del producto va arriba de su barra, entero
export const ANCHO_ANGOSTO = 560;       // menos que esto: letra más chica y la tabla liviana (la de la base)

const CUANDO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };
const VENTANA = { dia: ['día', 'días'], semana: ['semana', 'semanas'], mes: ['mes', 'meses'] };
const ESA = { dia: 'ese día', semana: 'esa semana', mes: 'ese mes', periodo: 'en el período' };
export const POR_VENTANA = { dia: 'Día por día', semana: 'Semana por semana', mes: 'Mes por mes' };
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// ── Textos chicos que se repiten ─────────────────────────────────────────────────────
const cmpTxt = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// En lo que el panel parte en renglones (fichas y notas), la plata va con espacios que no se
// cortan: «$» en un renglón y el número en el otro no se lee.
const pegado = (s) => String(s).replace(/ /g, ' ');
const plataSigno = (b, corta = true) => (b >= 0 ? '+' : '−') + (corta ? fmtPlataCorta(Math.abs(b)) : fmtPlata(Math.abs(b)));
const mayuscula = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);
const clientesTxt = (n) => fmtNum(n) + (n === 1 ? ' cliente' : ' clientes');
const productosTxt = (n) => fmtNum(n) + (n === 1 ? ' producto' : ' productos');
// «en 6 semanas», «en 1 día», «en todo el período».
function ventanasTxt(momento, n) {
  if (momento === 'periodo') return 'todo el período';
  const u = VENTANA[momento] || VENTANA.semana;
  return fmtNum(n) + ' ' + (n === 1 ? u[0] : u[1]);
}
// Lo mismo, corto, para la tabla: «6 sem.», «4 días», «2 meses» (con todo el período junto, nada).
function ventanasCorto(momento, n) {
  if (momento === 'periodo') return '';
  if (momento === 'semana') return fmtNum(n) + ' sem.';
  return ventanasTxt(momento, n);
}
// Firme, dudoso, poca base o provisorio: el mismo orden que la matriz.
function confianza(x) {
  if (x.pocaBase) return { largo: 'Poca base', corto: 'Poca base' };
  if (x.provisorio) return { largo: 'Provisorio: falta precio', corto: 'Provisorio' };
  if (x.firme) return { largo: 'Firme', corto: 'Firme' };
  return { largo: 'Puede ser casualidad', corto: 'Dudoso' };
}
const tonoDe = (x) => (x && x.solido ? (x.indice >= 100 ? 'mas' : 'menos') : '');

// El nombre de un producto. Con una familia elegida, la familia sobra (es la misma en todos);
// el envase se agrega cuando el cliente llevó el mismo producto en más de un envase.
function nombreProducto(p, d, { envase = p.otroEnvase } = {}) {
  const base = d.familia ? p.producto : itemTxt(p.item);
  return envase && p.envase ? base + ' · ' + p.envase : base;
}

// Por qué un producto (o una semana) no tiene índice. Tiene que ser LA razón. x trae lo suyo (qP,
// qSin, qRaro) y, de lo que tuvo precio y no se comparó, quiénes más llevaron lo mismo (sinRef:
// cuántos de esos productos-semana tuvieron a otro, y a otro con precio; si alguno de los otros
// tenía un precio raro).
function razonDe(x, d) {
  if (!d.seCompara) return 'noElegido';
  if (!(x.qP > 0)) {
    if (x.qRaro > 0) return x.qSin > 0 ? 'sinPrecioYRaro' : 'raro';
    return x.qSin > 0 ? 'sinPrecio' : 'sinBultos';
  }
  const s = x.sinRef || {};
  if (!(s.otros > 0)) return 'nadie';
  // Hubo otros con precio, pero menos de los que se piden («al menos N clientes más»).
  if (s.conPrecio > 0) return 'pocos';
  return s.raro ? 'otrosSinPrecioORaro' : 'otrosSinPrecio';
}
function motivoDe(razon, d) {
  const cuando = CUANDO[d.momento] || 'en el mismo momento';
  const T = d.txt || textosDe(null, d.base);
  switch (razon) {
    case 'noElegido': return T.noElegido;
    case 'sinPrecioYRaro': return 'sin precio todavía o con un precio raro';
    case 'raro': return 'su precio quedó afuera por raro';
    case 'sinPrecio': return 'todo sin precio todavía';
    case 'sinBultos': return 'sin bultos con precio';
    case 'pocos': return 'nunca hubo ' + d.minOtros + T.pocos + ' con precio en lo mismo ' + cuando;
    case 'otrosSinPrecio': return T.otros + ' que llevaron lo mismo ' + cuando + ' todavía no tienen precio';
    case 'otrosSinPrecioORaro': return T.otros + ' que llevaron lo mismo ' + cuando + ' no tienen precio todavía, o el suyo quedó afuera por raro';
    default: return T.ningun + ' llevó lo mismo ' + cuando;
  }
}

// ── UN CLIENTE O UN CLUSTER: LAS PALABRAS ────────────────────────────────────────────
// La ficha de un cluster (&unidad=clusters&cliente=cl:3) es la misma cuenta con el cluster como
// unidad: lo suyo son los renglones de sus clientes, y «los demás» los clientes que NO están en
// él (y están en la base). Adentro de un cluster («Sólo los del cluster X», base 'c:<id>') la
// cuenta es la de «sólo los elegidos»: cambian sólo las palabras. Con clientes, las de siempre.
function textosDe(ctx, base) {
  const cl = !!ctx && ctx.unidad === 'clusters';
  const bc = ctx && ctx.baseCluster ? ctx.baseCluster.nombre : null;
  const eleg = (ctx ? ctx.base : base) === 'elegidos';
  if (cl) {
    return { cl, bc, eleg,
      otros: eleg ? 'los clientes de los otros clusters elegidos' : 'los clientes de afuera del cluster',
      ningun: eleg ? 'nadie de los otros clusters elegidos' : 'nadie de afuera del cluster',
      pocos: eleg ? ' clientes de los otros clusters elegidos' : ' clientes de afuera del cluster',
      noElegido: 'no se compara: no es uno de los clusters elegidos' };
  }
  if (bc) {
    return { cl, bc, eleg,
      otros: 'los otros clientes del cluster «' + bc + '»', ningun: 'ningún otro cliente del cluster «' + bc + '»',
      pocos: ' clientes más del cluster «' + bc + '»', noElegido: 'no se compara: no está en el cluster «' + bc + '»' };
  }
  return { cl, bc, eleg,
    otros: eleg ? 'los otros elegidos' : 'los demás', ningun: eleg ? 'ningún otro elegido' : 'nadie más',
    pocos: eleg ? ' elegidos más' : ' clientes más', noElegido: 'no se compara: no está entre los elegidos' };
}
const OTROS_SIN_PRECIO = new Set(['otrosSinPrecio', 'otrosSinPrecioORaro']);

// Dos ventanas con índice van unidas por la línea si son SEGUIDAS: la semana siguiente, el mes
// siguiente, o el día siguiente en que hubo remitos (de quien sea: un domingo o un feriado sin
// movimiento no corta, hasta 4 días). Un día con remitos en el medio —él llevó algo que no se pudo
// comparar, o los demás compraron y él no— corta la línea: no se inventa lo que no se midió.
function diaMas(f, n) {
  const t = Date.parse(f + 'T00:00:00Z');
  return Number.isFinite(t) ? new Date(t + n * 864e5).toISOString().slice(0, 10) : '';
}
function seguidas(a, b, momento, conRemitos) {
  if (momento === 'mes') {
    const m = (v) => Number(String(v).slice(0, 4)) * 12 + Number(String(v).slice(5, 7));
    return m(b) - m(a) === 1;
  }
  const dd = Math.round(tVentana(b, momento) - tVentana(a, momento));
  if (momento === 'semana') return dd === 7;
  if (!(dd >= 1 && dd <= 4)) return false;
  for (let i = 1; i < dd; i++) if (!conRemitos || conRemitos.has(diaMas(a, i))) return false;
  return true;
}

// El piso del margen de UN producto: el vaivén de un producto semana a semana alrededor de lo que
// ese cliente paga por ESE producto, juntando todos los productos de todos los clientes. Es la
// dispersion() de la base sobre las mismas unidades que sortea margenIndice (un producto-semana).
function dispersionPorProducto(comp) {
  const grupos = [];
  for (const x of comp.values()) {
    const g = new Map();
    for (const c of x.celdas) {
      const k = c.item + '|' + c.env;
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(c);
    }
    for (const cs of g.values()) grupos.push(cs);
  }
  return dispersion(grupos);
}

// El detalle de un cluster: cada uno de sus clientes con remitos, cuánto pesa en el volumen del
// cluster (valorizado: cada bulto a lo que valía esa semana) y cuánto pone en la plata de más o de
// menos. La plata de cada cliente es la de SUS bultos en LAS celdas comparadas del cluster, contra
// el MISMO precio de los demás (los clientes de afuera del cluster): así la de todos suma EXACTO la
// del cluster, y su índice dice si tira el cluster para arriba o para abajo. No es su índice de
// cliente (ése es contra todos los demás, también los de su cluster): para eso, su propia ficha.
export function clientesDelCluster(ctx, clave, suyos, pcUna, o, C) {
  const xs = new Map();
  for (const k of suyos) {
    const s = pcUna.get(k);
    if (!s) continue;
    xs.set(k, { clave: k, nombre: ctx.nombreCliente(k), q: s.q, qP: s.qP, qSin: s.qSin, vv: s.vv,
      pagado: 0, aRef: 0, qComp: 0, otrosClusters: ctx.unidadesDe(k).filter((u) => u !== clave && u !== SIN).length });
  }
  for (const cel of (o ? o.celdas : [])) {
    const cc = C.get(cel.key);
    for (const [k, x] of cc.clientes || cc.cli) {
      const y = xs.get(k);
      if (!y || !(x.qP > 0)) continue;
      y.pagado += x.imp; y.aRef += cel.ref * x.qP; y.qComp += x.qP;
    }
  }
  const lista = [...xs.values()];
  const vvCl = sumar(lista, (y) => y.vv);
  for (const y of lista) {
    y.qComp = cerrarSuma(y.qComp);
    y.parte = vvCl > 0 ? y.vv / vvCl : null;
    y.indice = y.aRef > 0 ? aRedondo(y.pagado / y.aRef * 100) : null;
    y.brecha = y.aRef > 0 ? aRedondo(y.pagado - y.aRef, y.aRef) : null;
    y.pocaBase = y.qComp < MIN_BULTOS_COMPARABLES;
  }
  lista.sort((a, b) => (b.vv - a.vv) || (b.q - a.q) || cmpTxt(a.clave, b.clave));
  return { sin: clave === SIN, n: suyos.size, nConRemitos: lista.length, clientes: lista,
    compartidos: lista.filter((y) => y.otrosClusters > 0).length };
}
const SIN = 'cl:sin';

const ficha = {
  id: 'ficha',
  titulo: 'Ficha del cliente',
  corto: 'Ficha del cliente',
  grupo: 'oculta',
  orden: 99,
  origen: 'El índice comparable abierto por producto: el mismo cálculo que la matriz, producto por producto y semana por semana.',
  pregunta: '¿Cómo paga este cliente, producto por producto, contra los demás?',
  comoSeLee: [
    'Cada barra es un producto, en su envase: sale de **100 = lo que pagaron los demás** por lo mismo, en el mismo momento, sin contarlo a él. **Hacia la derecha** (verde azulado) paga más; **hacia la izquierda** (rojo), paga menos.',
    'Al costado de cada barra, el índice y la **plata de más o de menos**: lo que pagó contra lo que habrían pagado los demás por lo mismo. La última barra, **todos sus productos**, es el mismo número de la matriz, y su plata es la suma de la de cada producto.',
    'En la tabla, **su precio** y **el de los demás** son por bulto, producto por producto: su precio dividido el de los demás da el índice. El precio por bulto de productos distintos nunca se promedia.',
    'Una barra **hueca** tiene poca base (menos de ' + MIN_BULTOS_COMPARABLES + ' bultos o de ' + MIN_CELDAS + ' semanas comparadas), más de la mitad sin precio todavía, o una diferencia que cabe en el margen de error del ' + fmtPct(NIVEL_MARGEN * 100) + ': no decidir con ella todavía.',
    'Abajo, **semana por semana**: todos sus productos juntos, contra los demás en la misma semana. Un punto hueco es una semana con menos de ' + MIN_BULTOS_COMPARABLES + ' bultos comparados o con más de la mitad sin precio todavía, y donde no hubo con qué comparar la línea se corta: no se inventa.',
    'Lo **sin precio todavía** cuenta en el volumen y nunca en el precio. Lo que no se pudo comparar está en la tabla, con el motivo.',
    'Mira lo mismo que la pantalla: las fechas, la familia y el producto elegidos, el momento y contra quién se compara.',
  ],
  usa: ['momento', 'base'],
  // La ficha de un cliente o de un cluster (AN/specs/CLUSTERS_BASE.md, punto 9).
  unidades: ['clientes', 'clusters'],
  // Los precios raros los cuenta ella (sólo los del cliente): el catálogo no agrega el suyo.
  avisaRaros: true,
  // El panel no muestra controles para la ficha: «cliente» está para que la clave llegue a `op`.
  controles: [
    { id: 'cliente', t: 'Cliente', tipo: 'texto', def: '', max: 300 },
  ],

  analizar(ctx, op = {}) {
    const clave = String(op.cliente == null ? '' : op.cliente);
    const d = { clave, momento: ctx.momento, base: ctx.base, minOtros: ctx.minOtros,
      familia: (ctx.opc && ctx.opc.familia) || '', nElegidos: 0, txt: textosDe(ctx) };
    if (!clave) return { ...d, estado: 'sinCliente' };
    const pc = porCliente(ctx);
    // ELEGIDO DE VERDAD (V1168). La ficha de un cluster se abre aunque arriba no esté elegido: la
    // base lo suma a las unidades para poder mirarlo (opc.incluir), y entonces ctx.seguidos y
    // ctx.esSeguido lo cuentan. ctx.esElegido, no. Con «Contra: sólo los clusters elegidos», al que
    // no está elegido no se lo compara (como en la V1167), ni cuenta entre «los otros elegidos». Con
    // clientes, esElegido es esSeguido.
    const esElegido = ctx.esElegido || ctx.esSeguido;
    // Los elegidos que cuentan son los que tienen remitos en lo que se mira: uno elegido que no
    // compró en estas fechas (o en esta familia) no es «otro cliente elegido» contra quien comparar.
    d.nElegidos = ctx.seguidos.filter((k) => pc.has(k) && esElegido(k)).length;
    const c = pc.get(clave);
    if (!c) return { ...d, estado: 'sinRemitos' };
    d.nombre = ctx.nombre(clave);
    d.elegido = esElegido(clave);
    d.seCompara = ctx.base !== 'elegidos' || d.elegido;
    const comp = comparables(ctx);
    const C = celdas(ctx);
    // Al que no se compara no se le toma el índice: comparables() mira esSeguido, y con clusters ahí
    // está también el incluido para su ficha. Con clientes, el no elegido ya no tiene ninguno.
    const o = d.seCompara ? comp.get(clave) || null : null;
    // Con clusters, lo suyo son los renglones de SUS clientes (ctx.miembros), no los de una clave.
    const esCluster = ctx.unidad === 'clusters';
    const suyos = esCluster ? ctx.miembros(clave) : new Set([clave]);
    // Lo de cada cliente UNA vez (con clientes es el mismo porCliente): para la parte del total y
    // para el detalle de los clientes del cluster.
    const pcUna = esCluster ? porCliente(ctx.comoClientes()) : pc;

    // 1. Sus productos (item|env) y sus ventanas, desde los renglones: lo remitido, con precio,
    //    sin precio y con precio raro, y el envase como vino escrito (el más usado). De paso, los
    //    días con remitos (para cortar la línea día por día) y dónde los demás tuvieron un precio
    //    raro (para el motivo de lo que no se comparó).
    const prods = new Map(), vents = new Map(), fams = new Set();
    const conRemitos = ctx.momento === 'dia' ? new Set() : null;
    const rarosOtros = new Set();
    // «Los demás»: nunca él (ni ninguno de sus clientes, si es un cluster); con una base
    // restringida, sólo los clientes que están en la base (enBase mira el CLIENTE).
    const enBase = ctx.enBase || ((k) => ctx.base !== 'elegidos' || ctx.esSeguido(k));
    const esOtro = (k) => !suyos.has(k) && enBase(k);
    const sumarA = (x, r) => {
      x.q += r.q;
      if (r.conPrecio) x.qP += r.q; else if (r.raro) x.qRaro += r.q; else x.qSin += r.q;
    };
    const sinRef = () => ({ otros: 0, conPrecio: 0, raro: false });
    for (const r of ctx.filas) {
      if (conRemitos) conRemitos.add(r.fecha);
      if (!suyos.has(r.clave)) {
        if (r.raro && esOtro(r.clave)) rarosOtros.add(r.item + '|' + r.env + '|' + ventanaDe(r.fecha, ctx.momento));
        continue;
      }
      fams.add(r.familia);
      const k = r.item + '|' + r.env;
      let p = prods.get(k);
      if (!p) {
        p = { key: k, item: r.item, env: r.env, familia: r.familia, producto: r.producto, q: 0, qP: 0, qSin: 0, qRaro: 0,
          _envases: new Map(), _celdas: [], _otros: new Set(), sinRef: sinRef() };
        prods.set(k, p);
      }
      sumarA(p, r);
      p._envases.set(r.envase, (p._envases.get(r.envase) || 0) + r.q);
      const v = ventanaDe(r.fecha, ctx.momento);
      let w = vents.get(v);
      if (!w) { w = { ventana: v, q: 0, qP: 0, qSin: 0, qRaro: 0, sinRef: sinRef() }; vents.set(v, w); }
      sumarA(w, r);
    }
    for (const x of [...prods.values(), ...vents.values()]) cerrarSumas(x);

    // 2. Lo comparado: LAS celdas de comparables() (las de la matriz), repartidas por producto. Y
    //    contra quiénes: los demás con precio en esas celdas (con «sólo los elegidos», elegidos).
    const otrosTodos = new Set();
    const comparadas = new Set();
    for (const cel of (o ? o.celdas : [])) {
      comparadas.add(cel.key);
      const p = prods.get(cel.item + '|' + cel.env);
      if (!p) continue;
      p._celdas.push(cel);
      const cc = C.get(cel.key);
      for (const [k, x] of cc.clientes || cc.cli) {
        if (!esOtro(k) || !(x.qP > 0)) continue;
        p._otros.add(k); otrosTodos.add(k);
      }
    }
    // 2b. Lo que tuvo precio y NO se comparó: en cada uno de esos productos-semana, si alguien más
    //     (de la base) llevó lo mismo, y si con precio. Es lo que hace falta para que el motivo sea
    //     LA razón: si otro lo llevó en consignación, «nadie más llevó lo mismo» es falso.
    if (d.seCompara) {
      for (const cel of C.values()) {
        const yo = cel.cli.get(clave);
        if (!yo || !(yo.qP > 0) || comparadas.has(cel.key)) continue;
        let otros = 0, conPrecio = 0;
        for (const [k, x] of cel.clientes || cel.cli) {
          if (!esOtro(k) || !(cerrarSuma(x.q) > 0)) continue;
          otros++;
          if (x.qP > 0) conPrecio++;
        }
        const raro = rarosOtros.has(cel.key);
        for (const dest of [prods.get(cel.item + '|' + cel.env), vents.get(cel.ventana)]) {
          if (!dest) continue;
          if (otros > 0) dest.sinRef.otros++;
          if (conPrecio > 0) dest.sinRef.conPrecio++;
          if (raro) dest.sinRef.raro = true;
        }
      }
    }

    // 3. Cada producto: su índice, su plata, su precio y el de los demás, y cuánto creerle.
    const porItem = new Map();
    for (const p of prods.values()) porItem.set(p.item, (porItem.get(p.item) || 0) + 1);
    // Con clusters, el piso de la casualidad es la MAYOR entre la de los clusters y la de los
    // clientes (pisoDeClientes de la base): un cluster no queda más firme que lo que permite el
    // vaivén de sus clientes, que no negocian juntos.
    // V1168: con «Contra: todos los demás clientes» y clusters sacados arriba, la de los clusters se
    // mide con TODOS (ctx.conTodas()), como en la base: sacar otro cluster no le cambia el margen a
    // éste.
    const compVaiven = esCluster && !ctx.baseRestringida && (ctx.sacados || []).length && ctx.conTodas
      ? comparables(ctx.conTodas()) : comp;
    const disp = esCluster
      ? pisoDeClientes(dispersionPorProducto(compVaiven), dispersionPorProducto(comparables(ctx.comoClientes())))
      : dispersionPorProducto(comp);
    const productos = [...prods.values()].map((p) => {
      const envase = [...p._envases.entries()].sort((a, b) => (b[1] - a[1]) || cmpTxt(a[0], b[0]))[0][0];
      const cs = p._celdas;
      const pagado = sumar(cs, (x) => x.imp), aRef = sumar(cs, (x) => x.aRef), qComp = cerrarSuma(sumar(cs, (x) => x.qP));
      const out = { key: p.key, item: p.item, env: p.env, familia: p.familia, producto: p.producto, envase,
        otroEnvase: porItem.get(p.item) > 1,
        q: p.q, qP: p.qP, qSin: p.qSin, qRaro: p.qRaro, qComp, nCeldas: cs.length, otros: p._otros.size,
        pagado, aRef, indice: null, brecha: null, suPrecio: null, demas: null, ic: null,
        pocaBase: true, provisorio: false, firme: false, solido: false, razon: null, motivo: null };
      if (aRef > 0 && qComp > 0) {
        out.indice = aRedondo(pagado / aRef * 100);
        out.brecha = aRedondo(pagado - aRef, aRef);
        out.suPrecio = pagado / qComp;
        out.demas = aRef / qComp;
        out.ic = margenIndice(cs, { semilla: hashTexto(clave + '|' + p.key), sigma: disp });
        out.pocaBase = qComp < MIN_BULTOS_COMPARABLES || cs.length < MIN_CELDAS;
        out.provisorio = p.q > 0 && aRedondo(p.qP / p.q) < COBERTURA_MINIMA;
        out.firme = !!(out.ic && (out.ic.lo > 100 || out.ic.hi < 100));
        out.solido = !out.pocaBase && out.firme && !out.provisorio;
      } else {
        out.razon = razonDe(p, d);
        out.motivo = motivoDe(out.razon, d);
      }
      return out;
    });
    // Arriba el que más paga; después, lo que no se pudo comparar, de más a menos bultos.
    productos.sort((a, b) => {
      if ((a.indice == null) !== (b.indice == null)) return a.indice == null ? 1 : -1;
      if (a.indice != null) return (b.indice - a.indice) || cmpTxt(a.key, b.key);
      return (b.q - a.q) || cmpTxt(a.key, b.key);
    });

    // 4. Semana por semana (o el momento que se esté mirando): todos sus productos juntos.
    const porV = new Map(porVentana(o ? o.celdas : []).map((x) => [x.ventana, x]));
    const nProd = new Map();
    for (const cel of (o ? o.celdas : [])) nProd.set(cel.ventana, (nProd.get(cel.ventana) || 0) + 1);
    const ventanas = [...vents.values()].sort((a, b) => cmpTxt(a.ventana, b.ventana)).map((w) => {
      const x = porV.get(w.ventana);
      const hay = !!(x && x.aRef > 0);
      const razon = hay ? null : razonDe(w, d);
      return { ventana: w.ventana, q: w.q, qP: w.qP, qSin: w.qSin, qRaro: w.qRaro,
        qComp: x ? cerrarSuma(x.qP) : 0, nProd: nProd.get(w.ventana) || 0, imp: x ? x.imp : 0, aRef: x ? x.aRef : 0,
        indice: hay ? aRedondo(x.imp / x.aRef * 100) : null, brecha: hay ? aRedondo(x.imp - x.aRef, x.aRef) : null,
        pocaBase: hay ? cerrarSuma(x.qP) < MIN_BULTOS_COMPARABLES : true,
        // La regla del cliente entero, en su semana: más de la mitad sin un precio que sirva
        // (sin liquidar o raro) y el punto de esa semana es provisorio, hueco.
        provisorio: hay && w.q > 0 && aRedondo(w.qP / w.q) < COBERTURA_MINIMA,
        une: false, razon, motivo: hay ? null : motivoDe(razon, d) };
    });
    // La línea une cada ventana con índice con la anterior con índice sólo si son seguidas.
    let previa = null;
    for (const w of ventanas) {
      if (w.indice == null) continue;
      w.une = !!previa && seguidas(previa.ventana, w.ventana, ctx.momento, conRemitos);
      previa = w;
    }

    // 5. Él entero: el número de la matriz.
    const general = o && o.indice != null ? {
      nombre: d.nombre, indice: o.indice, ic: o.ic, brecha: o.brecha, pagado: o.pagado, aRef: o.aRef, qComp: o.qComp,
      q: o.q, qP: o.qP, nCeldas: o.celdas.length, ventanas: o.ventanas, momento: o.momento,
      pocaBase: o.pocaBase, provisorio: o.provisorio, firme: o.firme, solido: o.solido,
      cobertura: o.cobertura, cobPrecio: o.cobPrecio, otros: otrosTodos.size, nClientes: o.nClientes,
    } : null;
    const vvTot = sumar([...pcUna.values()], (x) => x.vv);
    // 6. Si es un cluster: sus clientes, cuánto pesa cada uno y cuánto pone en la plata.
    d.cluster = esCluster ? clientesDelCluster(ctx, clave, suyos, pcUna, o, C) : null;
    return {
      ...d,
      estado: general ? 'ok' : 'sinComparar',
      cli: { q: c.q, qP: c.qP, qSin: c.qSin, qRaro: c.qRaro, vv: c.vv, qSinValor: c.qSinValor, cobPrecio: c.cobPrecio,
        provisorio: c.cobPrecio < COBERTURA_MINIMA, familias: fams.size, parte: vvTot > 0 ? c.vv / vvTot : null,
        nClientes: pcUna.size },
      general, productos, ventanas,
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    if (d.estado === 'sinCliente') {
      return sinDatos('Falta elegir el cliente', 'La ficha se abre con un clic en un cliente, en cualquier herramienta del análisis.');
    }
    if (d.estado === 'sinRemitos' && d.txt && d.txt.cl) {
      return sinDatos('Sin remitos de este cluster',
        'Ninguno de sus clientes tiene remitos en lo que se está mirando (las fechas, la familia o el producto elegidos, o lo escondido). Probá con otras fechas u otra familia.');
    }
    if (d.estado === 'sinRemitos') {
      return sinDatos('Sin remitos de este cliente',
        'No tiene remitos en lo que se está mirando (las fechas, la familia o el producto elegidos, o lo escondido). Probá con otras fechas u otra familia.');
    }
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const kpis = kpisDe(d);
    const avisos = avisosDe(d);
    const notas = notasDe(d);
    const tabla = tablaDe(d, W);
    if (d.estado !== 'ok') return resultado({ vacio: vacioDe(d), kpis, tabla, avisos, notas });

    const ley = leyendaSvg(W, 14);
    const gp = graficoProductos(d, W, ley.y + 10);
    let s = ley.s + gp.s, H = gp.y;
    const ge = graficoEvolucion(d, W, H + 14);
    if (ge) { s += ge.s; H = ge.y; }
    H = Math.ceil(H + 4);
    const svg = svgDoc({ ancho: W, alto: H,
      titulo: (d.cluster ? (d.cluster.sin ? 'Ficha de los clientes sin cluster' : 'Ficha del cluster ' + d.nombre) + ' (' + clientesTxt(d.cluster.n) + ')' : 'Ficha de ' + d.nombre) + ': producto por producto, contra los demás',
      desc: 'Cada barra es un producto: sale de 100, lo que pagaron los demás por lo mismo en el mismo momento; hacia la derecha paga más, hacia la izquierda paga menos.',
      cuerpo: s });
    return resultado({ svg, alto: H, kpis, tabla, avisos, notas });
  },
};

// ══ LAS FICHAS DE ARRIBA ═══════════════════════════════════════════════════════════
function kpisDe(d) {
  const ks = [];
  const g = d.general;
  if (g) {
    const dif = g.indice - 100;
    const cuanto = Math.abs(dif) < 0.05 ? 'paga como los demás por lo mismo'
      : 'paga ' + fmtPct(Math.abs(dif), 1) + (dif > 0 ? ' más' : ' menos') + ' que los demás por lo mismo';
    // Sin margen NO es «exacto»: es que con tan poco todavía no se puede calcular.
    const margen = g.ic ? 'margen de error: ' + fmtIndice(g.ic.lo) + ' a ' + fmtIndice(g.ic.hi) : 'todavía no se puede calcular el margen de error';
    ks.push(kpi('Precio comparable', fmtIndice(g.indice), cuanto + '; ' + margen + ' (' + confianza(g).largo.toLowerCase() + ')', tonoDe(g)));
    const b = g.brecha;
    ks.push(kpi(Math.abs(b) < 0.5 ? 'Pagó como los demás' : b > 0 ? 'Pagó de más' : 'Pagó de menos', fmtPlataCorta(Math.abs(b)),
      'contra lo que habrían pagado los demás por lo mismo, en ' + fmtNum(g.qComp) + ' bultos comparados', tonoDe(g)));
  }
  const c = d.cli;
  // La ficha de un cluster lo dice arriba de todo: que es un cluster y cuántos clientes tiene.
  const cl = d.cluster;
  ks.push(kpi(cl ? (cl.sin ? 'Sin cluster: ' + clientesTxt(cl.n) : 'Cluster de ' + clientesTxt(cl.n)) : 'Volumen valorizado', fmtPlataCorta(c.vv),
    (cl ? (cl.nConRemitos < cl.n ? fmtNum(cl.nConRemitos) + ' con remitos en lo que se mira; ' : '') + 'volumen valorizado: ' : '')
    + fmtNum(c.q) + ' bultos' + (c.familias > 1 ? ' de ' + c.familias + ' familias' : '') + ', cada uno a lo que valía esa semana'
    + (c.parte != null && c.nClientes > 1 ? ': el ' + fmtPct(c.parte * 100, c.parte < 0.1 ? 1 : 0) + ' de lo de todos los clientes' : '')
    + (c.qSinValor > 0 ? ' (' + fmtNum(c.qSinValor) + ' bultos sin valorizar)' : '')));
  // Lo provisorio lo dice el aviso (es la misma cuenta): acá, sólo cuánto falta y qué se hace con eso.
  ks.push(kpi('Sin precio todavía', fmtPct(c.q > 0 ? c.qSin / c.q * 100 : 0),
    fmtNum(c.qSin) + ' bultos en consignación sin liquidar: cuentan en el volumen, no en el precio'
    + (c.qRaro > 0 ? '. ' + fmtNum(c.qRaro) + ' más con un precio raro, afuera del precio' : '')));
  return ks;
}

// ══ LO QUE HAY QUE SABER ═══════════════════════════════════════════════════════════
export const AVISO_RARO = 'más del triple o menos de un tercio de lo que se pagó por lo mismo esa semana. Casi seguro son errores de carga; siguen contando en el volumen. Se ven en el «Mapa de precios».';
function avisosDe(d) {
  const av = [];
  const g = d.general, c = d.cli;
  // Sus precios raros (los de los demás no son de esta ficha). No se dice si no se lo compara, ni
  // cuando TODO lo suyo con precio es raro: eso ya lo cuenta el cartel de «nada que comparar».
  if (c.qRaro > 0 && d.seCompara && (g || c.qP > 0)) {
    av.push('Se dejaron **afuera del precio ' + fmtNum(c.qRaro) + (c.qRaro === 1 ? ' bulto suyo' : ' bultos suyos') + '** con un precio raro: ' + AVISO_RARO);
  }
  if (!g) return av;
  if (g.provisorio) {
    // El porcentaje es el de la base (lo que no tiene precio que sirva: sin liquidar o raro). Si hay
    // raros, se dice: la ficha de «Sin precio todavía» cuenta sólo lo sin liquidar y daría otro número.
    av.push('Más de la mitad de lo que se llevó (**' + fmtPct((1 - g.cobPrecio) * 100) + '**) todavía no tiene precio'
      + (d.cli.qRaro > 0 ? ' o lo tiene raro' : '') + ': su índice es **provisorio**. Lo que se liquida primero no tiene por qué parecerse a lo que falta.');
  }
  if (g.pocaBase) {
    av.push('**Poca base:** se compararon sólo ' + fmtNum(g.qComp) + ' bultos en ' + fmtNum(g.nCeldas) + ' ' + unidadCelda(d.momento, g.nCeldas)
      + '. Tomarlo con pinzas: ' + (d.momento === 'dia' || d.momento === 'semana' ? 'con más fechas, o con «el mismo mes», la comparación se afirma' : 'con más fechas, la comparación se afirma')
      + (d.base !== 'elegidos' ? '.' : d.txt.cl ? '; también eligiendo más clusters.' : d.txt.bc ? '; también comparando contra todos.' : '; también sumando clientes a los elegidos.'));
  }
  return av;
}

function notasDe(d) {
  const notas = [];
  const g = d.general;
  if (g) {
    const conIdx = d.productos.filter((p) => p.indice != null);
    if (conIdx.length >= 2) {
      // «DAMASCO · LNB 10: +$ 1,2 M, índice 112,0 (puede ser casualidad)»: la plata primero, que
      // es por lo que está en la lista; lo que no es firme lo dice con la palabra de la tabla.
      const uno = (p) => nombreProducto(p, d) + ': ' + pegado(plataSigno(p.brecha)) + ', índice ' + fmtIndice(p.indice)
        + (p.solido ? '' : ' (' + confianza(p).largo.toLowerCase() + ')');
      const mas = conIdx.filter((p) => p.brecha > 0).sort((a, b) => (b.brecha - a.brecha) || cmpTxt(a.key, b.key)).slice(0, 3);
      const menos = conIdx.filter((p) => p.brecha < 0).sort((a, b) => (a.brecha - b.brecha) || cmpTxt(a.key, b.key)).slice(0, 3);
      if (mas.length) notas.push('**Donde más paga de más:** ' + mas.map(uno).join('; ') + '.');
      if (menos.length) notas.push('**Donde más paga de menos:** ' + menos.map(uno).join('; ') + '.');
    }
    notas.push('**Base:** se compararon ' + fmtNum(g.qComp) + ' de sus ' + fmtNum(g.qP) + ' bultos con precio (' + fmtPct(g.cobertura * 100) + '), en '
      + fmtNum(g.nCeldas) + ' ' + unidadCelda(d.momento, g.nCeldas) + ', contra ' + clientesTxt(g.otros) + '.'
      + (d.cli.qSin > 0 ? ' Los ' + fmtNum(d.cli.qSin) + ' bultos sin precio todavía cuentan en el volumen y no en el precio.' : ''));
    if (d.base === 'elegidos') {
      const otros = Math.max(0, d.nElegidos - 1);
      if (d.txt.cl) {
        notas.push('**Contra sólo los clusters elegidos:** se lo compara con los clientes ' + (otros === 1 ? 'del otro cluster elegido' : 'de los otros ' + fmtNum(otros) + ' clusters elegidos') + ' que no están en él; los demás no cuentan.');
      } else if (d.txt.bc) {
        notas.push('**Adentro del cluster «' + d.txt.bc + '»:** se lo compara con ' + (otros === 1 ? 'el otro cliente del cluster' : 'los otros ' + fmtNum(otros) + ' clientes del cluster') + '; los de afuera no cuentan.');
      } else {
        notas.push('**Contra sólo los elegidos:** se lo compara con ' + (otros === 1 ? 'el otro cliente elegido' : 'los otros ' + fmtNum(otros) + ' clientes elegidos') + '; los demás no cuentan.');
      }
    }
    if (d.cluster) notas.push(notaCluster(d));
    if (d.momento === 'periodo') notas.push('Con «todo el período junto» no hay evolución en el tiempo: para verla, compará «la misma semana».');
  }
  return notas;
}

// La ficha de un cluster dice qué clientes pesan más adentro: los de más volumen valorizado, con
// cuánto ponen en la plata de más o de menos (contra los mismos de afuera: suman la del cluster).
function notaCluster(d) {
  const cl = d.cluster;
  const uno = (y) => y.nombre + ' (' + fmtPct((y.parte || 0) * 100) + ' del volumen'
    + (y.brecha != null ? '; ' + pegado(plataSigno(y.brecha)) : '; sin comparar') + ')';
  return (cl.sin ? '**Los que más pesan entre los clientes sin cluster:** ' : '**Los que más pesan en el cluster:** ') + cl.clientes.slice(0, 3).map(uno).join(', ')
    + (cl.nConRemitos > 3 ? ' y ' + fmtNum(cl.nConRemitos - 3) + ' más' : '') + '. La plata de cada uno es contra los mismos clientes de afuera'
    + (cl.nConRemitos > 1 ? ', y entre todos suman la ' + (cl.sin ? 'de todos los sin cluster.' : 'del cluster.') : '.')
    + (cl.compartidos ? ' ' + (cl.compartidos === 1 ? 'Uno de sus clientes está' : fmtNum(cl.compartidos) + ' de sus clientes están') + ' también en otro cluster: cuenta' + (cl.compartidos === 1 ? '' : 'n') + ' en los dos, pero nunca contra sí mismo' + (cl.compartidos === 1 ? '' : 's') + '.' : '');
}

function vacioDe(d) {
  if (!d.seCompara) {
    if (d.txt.cl) {
      return { titulo: 'No se lo compara',
        texto: 'Se está comparando sólo entre los clusters elegidos, y este cluster no está entre ellos. Para verlo, elegilo arriba o elegí «Contra: todos los demás».' };
    }
    if (d.txt.bc) {
      return { titulo: 'No se lo compara',
        texto: 'Se está comparando sólo adentro del cluster «' + d.txt.bc + '», y este cliente no está en él. Para verlo contra los demás, poné «Comparar: Clientes».' };
    }
    return { titulo: 'No se lo compara',
      texto: 'Se está comparando sólo contra los clientes elegidos, y este cliente no está entre ellos. Para verlo contra los demás, elegí «Contra: todos los demás clientes» o sumalo a los elegidos.' };
  }
  const c = d.cli;
  if (!(c.qP > 0)) {
    // Sin un precio que sirva: lo dice como es. «Probá con otras fechas» o «nadie más llevó lo mismo»
    // serían falsos (los demás pudieron llevarlo y estar comparados entre ellos).
    if (c.qRaro > 0) {
      const raro = 'más del triple o menos de un tercio de lo que se pagó por lo mismo esa semana: casi seguro son errores de carga, y quedan afuera del precio (siguen contando en el volumen; se ven en el «Mapa de precios»)';
      return c.qSin > 0
        ? { titulo: 'Sin un precio que comparar',
          texto: 'Lo que se llevó está sin precio todavía (consignación sin liquidar) o tiene un precio raro: ' + raro + '. En la tabla está cada producto.' }
        : { titulo: 'Su precio quedó afuera',
          texto: 'Lo que pagó es ' + raro + '. En la tabla está cada producto.' };
    }
    if (c.qSin > 0) {
      return { titulo: 'Todo sin precio todavía',
        texto: 'Todo lo que se llevó está sin precio todavía (consignación sin liquidar): cuenta en el volumen, pero no hay precio que comparar. En la tabla está cada producto.' };
    }
  }
  // Tiene precio, pero los que llevaron lo mismo todavía no: hay que esperar que se liquide (más
  // fechas o «el mismo mes» no lo arreglan).
  const conPrecio = d.productos.filter((p) => p.qP > 0);
  if (conPrecio.length && conPrecio.every((p) => OTROS_SIN_PRECIO.has(p.razon))) {
    return { titulo: 'Los demás todavía no tienen precio',
      texto: (d.txt.cl ? mayuscula(d.txt.otros) : d.txt.bc ? 'Los otros clientes del cluster «' + d.txt.bc + '»' : d.base === 'elegidos' ? 'Los otros clientes elegidos' : 'Los clientes') + ' que llevaron lo mismo que él en el mismo momento todavía no tienen precio (consignación sin liquidar)'
        + (conPrecio.some((p) => p.razon === 'otrosSinPrecioORaro') ? ', o lo tienen raro' : '')
        + ': cuando se liquide, se va a poder comparar. En la tabla está cada producto con su motivo.' };
  }
  // Contra sólo los elegidos, lo que falta son elegidos, no fechas.
  if (d.base === 'elegidos' && (d.txt.cl || d.txt.bc)) {
    const nadie = conPrecio.length && conPrecio.every((p) => p.razon === 'nadie');
    return { titulo: 'No hay con qué comparar',
      texto: (d.txt.cl
        ? (nadie ? 'Ningún cliente de los otros clusters elegidos llevó lo mismo en el mismo momento.' : 'Ninguno de sus productos se pudo poner al lado de lo que pagaron los clientes de los otros clusters elegidos por lo mismo en el mismo momento.')
          + ' Elegí más clusters arriba o elegí «Contra: todos los demás».'
        : (nadie ? 'Ningún otro cliente del cluster «' + d.txt.bc + '» llevó lo mismo en el mismo momento.' : 'Ninguno de sus productos se pudo poner al lado de lo que pagaron los otros clientes del cluster «' + d.txt.bc + '» por lo mismo en el mismo momento.')
          + ' Para verlo contra todos, poné «Comparar: Clientes».')
        + ' En la tabla está cada producto con su motivo.' };
  }
  if (d.base === 'elegidos') {
    return { titulo: 'No hay con qué comparar',
      texto: (conPrecio.length && conPrecio.every((p) => p.razon === 'nadie')
        ? 'Ningún otro cliente elegido llevó lo mismo en el mismo momento.'
        : 'Ninguno de sus productos se pudo poner al lado de lo que pagaron los otros elegidos por lo mismo en el mismo momento.')
        + ' Sumá más clientes a los elegidos o elegí «Contra: todos los demás clientes». En la tabla está cada producto con su motivo.' };
  }
  return { titulo: 'No hay con qué comparar',
    texto: 'Ninguno de sus productos se pudo poner al lado de lo que pagaron ' + (d.txt.cl ? 'los clientes de afuera del cluster' : 'los demás') + ' por lo mismo en el mismo momento'
      + (d.momento === 'dia' || d.momento === 'semana' ? '. Probá con «el mismo mes» o con más fechas' : '. Probá con más fechas')
      + '. En la tabla está cada producto con su motivo.' };
}

// ══ EL DIBUJO ══════════════════════════════════════════════════════════════════════
// La leyenda, arriba y adentro del dibujo (el panel no la pinta en la ficha). Si no entra en un
// renglón, sigue en el de abajo.
function leyendaSvg(W, y0) {
  const items = [
    { c: COLOR.mas, t: 'Paga más que los demás por lo mismo' },
    { c: COLOR.menos, t: 'Paga menos' },
    { c: COLOR.tinta2, hueco: true, t: 'Hueco: no decidir con esto todavía' },
  ];
  let x = 4, y = y0, s = '';
  for (const it of items) {
    const t = cortarTexto(it.t, W - 8 - 15, 11);
    const w = 15 + anchoTexto(t, 11);
    if (x > 4 && x + w > W - 4) { x = 4; y += 17; }
    s += '<rect x="' + (x + 0.75) + '" y="' + (y - 9.25) + '" width="9.5" height="9.5" rx="2" fill="' + (it.hueco ? '#fff' : it.c) + '"'
      + (it.hueco ? ' stroke="' + it.c + '" stroke-width="1.5"' : '') + '/>';
    s += texto(x + 15, y, t, { tam: 11, color: COLOR.tinta2 });
    x += w + 16;
  }
  return { s: '<g class="cpr-ley-svg">' + s + '</g>', y: y + 6 };
}

// ── Producto por producto: barras desde el 100 ──────────────────────────────────────
function graficoProductos(d, W, yTop) {
  const angosto = W < ANCHO_ANGOSTO;
  const arriba = W < ANCHO_NOMBRE_ARRIBA;
  const conIdx = d.productos.filter((p) => p.indice != null);
  const entran = new Set(conIdx.slice().sort((a, b) => (Math.abs(b.brecha) - Math.abs(a.brecha)) || cmpTxt(a.key, b.key))
    .slice(0, TOPE_BARRAS).map((p) => p.key));
  const filas = conIdx.filter((p) => entran.has(p.key)).map((p) => ({ x: p, total: false, nombre: nombreProducto(p, d) }));
  if (conIdx.length >= 2) filas.push({ x: d.general, total: true, nombre: 'Todos sus productos' });
  const n = filas.length;

  const tam = angosto ? 10.5 : 11;
  const altoFila = arriba ? 38 : 26;
  const altoBarra = arriba ? 12 : 14;
  // Las columnas de la derecha se miden con lo que van a decir: nunca se pisan con las barras.
  const tIdx = filas.map((f) => fmtIndice(f.x.indice));
  const tPla = filas.map((f) => plataSigno(f.x.brecha));
  const hIdx = 'Índice', hPla = angosto ? 'Plata' : 'De más / de menos';
  const wIdx = Math.max(anchoTexto(hIdx, 10.5), ...tIdx.map((t) => anchoTexto(t, tam + 0.5))) * 1.1;
  const wPla = Math.max(anchoTexto(hPla, 10.5), ...tPla.map((t) => anchoTexto(t, tam))) * 1.1;
  const xPla = W - 4;
  const xIdx = xPla - wPla - (angosto ? 10 : 16);
  const anchoNombre = arriba ? 0 : Math.max(120, Math.min(300, Math.round(W * 0.26)));
  const X0 = arriba ? 14 : anchoNombre + 12;
  const X1 = xIdx - wIdx - (angosto ? 12 : 18);

  // La escala: siempre el 100 y todos los índices dibujados (lo que pase de 50 o de 200 va al
  // borde con una flechita y su número de verdad en el globito).
  const vs = filas.map((f) => f.x.indice);
  const mn = Math.max(50, Math.min(100, ...vs)), mx = Math.min(200, Math.max(100, ...vs));
  const pad = Math.max(1.5, (mx - mn) * 0.05);
  let lo = mn - pad, hi = mx + pad;
  if (100 - lo < 4) lo = 96;
  if (hi - 100 < 4) hi = 104;
  const sx = escalaLineal(lo, hi, X0, X1);
  const x100 = sx(100);

  const yTitulo = yTop + 13;
  const yCab = yTitulo + 22;
  const Y0 = yCab + 9;
  const yFila = (i) => Y0 + i * altoFila + (filas[i].total ? 8 : 0);
  const Y1 = n ? yFila(n - 1) + altoFila : Y0;
  const yEje = Y1 + 6;

  let s = texto(4, yTitulo, 'Producto por producto', { tam: 12.5, peso: 700 });
  // La grilla y el eje, detrás de todo. El título del eje va centrado debajo de las barras: el
  // más largo que entre entero sin salirse del dibujo (va en negrita: 8% de margen).
  const ticks = ticksLindos(lo, hi, Math.max(3, Math.min(10, Math.floor((X1 - X0) / 64))));
  const xMedio = (X0 + X1) / 2;
  const libre = 2 * Math.min(xMedio - 4, W - 4 - xMedio, (X1 - X0) / 2 + 20);
  const titulos = ['Índice de precio comparable (100 = lo que pagaron los demás por lo mismo)',
    'Índice (100 = lo que pagaron los demás)', 'Índice (100 = los demás)'];
  const tEje = titulos.find((t) => anchoTexto(t, 11.5) * 1.08 <= libre) || cortarTexto(titulos[2], libre / 1.08, 11.5);
  s += ejeX(sx, { y: yEje, y0: Y0 - 2, ticks, fmt: (v) => fmtNum(v), titulo: tEje });

  // El encabezado: «◀ paga menos · Los demás = 100 · paga más ▶», el índice y la plata. El
  // nombre de la línea va centrado arriba de ella, corrido lo justo para no salirse ni pisar
  // «Índice»; las flechas, sólo si entran enteras (los anchos, 12% de más: van en negrita).
  const lRef = 'Los demás = 100';
  const wRef = anchoTexto(lRef, 11) * 1.12;
  const topeDer = xIdx - wIdx - 8;
  const refIzq = Math.max(4, Math.min(topeDer - wRef, x100 - wRef / 2));
  s += texto(xIdx, yCab, hIdx, { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 });
  s += texto(xPla, yCab, hPla, { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 });
  const hMenos = '◀ paga menos', hMas = 'paga más ▶';
  const wMenos = anchoTexto(hMenos, 10.5) * 1.12, wMas = anchoTexto(hMas, 10.5) * 1.12;
  if (refIzq - 10 - wMenos >= 4) s += texto(refIzq - 10, yCab, hMenos, { tam: 10.5, color: COLOR.tinta2, ancla: 'end' });
  if (refIzq + wRef + 10 + wMas <= topeDer) s += texto(refIzq + wRef + 10, yCab, hMas, { tam: 10.5, color: COLOR.tinta2 });

  // Las filas: la fila entera responde al mouse (no sólo la barra: una barra cerca de 100 mide
  // dos píxeles). Sin data-clave: adentro de la ficha un clic no abre otra.
  let barras = '', nombres = '';
  // Arriba de la barra, el nombre tiene todo el renglón (los negrita, 10% más anchos).
  const letrasNombre = arriba ? W - 10 : anchoNombre - 4;
  filas.forEach((f, i) => {
    const x = f.x;
    const yT = yFila(i);
    const yB = arriba ? yT + 17 : yT + (altoFila - altoBarra) / 2;
    const yM = yB + altoBarra / 2, yTx = yM + tam * 0.36;
    const tip = f.total
      ? tipCliente({ ...x, nombre: 'Todos sus productos', nCeldas: x.nCeldas, celdas: undefined })
      : tipProducto(x, d);
    const peso = f.total ? 700 : 400;
    const nombre = cortarTexto(f.nombre, letrasNombre / (f.total ? 1.1 : 1), tam);
    s += '<g class="cpr-m" data-tip="' + escTip(tip) + '">'
      + '<rect x="0" y="' + yT.toFixed(1) + '" width="' + W + '" height="' + altoFila + '" fill="transparent" class="cpr-hit"/>'
      + (arriba ? '' : texto(anchoNombre, yTx, nombre, { tam, color: COLOR.tinta, ancla: 'end', peso }))
      + texto(xIdx, yTx, tIdx[i], { tam: tam + 0.5, color: COLOR.tinta, ancla: 'end', peso: f.total ? 700 : 600 })
      + texto(xPla, yTx, tPla[i], { tam, color: f.total ? COLOR.tinta : COLOR.tinta2, ancla: 'end', peso: f.total ? 700 : 400 })
      + '</g>';
    // El nombre arriba de la barra va sobre un fondo blanco: la línea del 100 y la grilla pasan
    // por detrás y no tachan ninguna letra.
    if (arriba) {
      const wN = Math.min(W - 4, anchoTexto(nombre, tam) * (f.total ? 1.1 : 1.02) + 6);
      nombres += '<rect x="2" y="' + (yT + 1).toFixed(1) + '" width="' + wN.toFixed(1) + '" height="' + (tam + 4)
        + '" fill="#fff"/>' + texto(4, yT + 11, nombre, { tam, color: COLOR.tinta, peso });
    }
    if (f.total) {
      barras += '<line x1="0" x2="' + W + '" y1="' + (yT - 4).toFixed(1) + '" y2="' + (yT - 4).toFixed(1) + '" stroke="' + COLOR.eje + '" stroke-width="1" pointer-events="none"/>';
    }
    const v = Math.max(lo, Math.min(hi, x.indice));
    const xv = sx(v);
    const color = x.indice >= 100 ? COLOR.mas : COLOR.menos;
    if (Math.abs(xv - x100) < 1.5) {
      // Paga casi exacto como los demás: la barra no se vería; una marquita en el 100.
      barras += '<rect x="' + (x100 - 1).toFixed(1) + '" y="' + yB.toFixed(1) + '" width="2" height="' + altoBarra
        + '" fill="' + COLOR.tinta2 + '" pointer-events="none"/>';
    }
    barras += barraH(x100, xv, yB, altoBarra, { color, tip, hueco: !x.solido });
    if (x.indice > hi) barras += '<g pointer-events="none">' + texto(X1 + 3, yM + 3, '▶', { tam: 8, color: COLOR.tinta2 }) + '</g>';
    if (x.indice < lo) barras += '<g pointer-events="none">' + texto(X0 - 3, yM + 3, '◀', { tam: 8, color: COLOR.tinta2, ancla: 'end' }) + '</g>';
  });
  s += barras;
  // La línea del 100, encima de las barras, con su nombre arriba; y con el nombre arriba de la
  // barra, los nombres encima de todo.
  s += '<g pointer-events="none">' + lineaRef(x100, Y0 - 4, x100, Y1 + 2, '')
    + texto(refIzq + wRef / 2, yCab, lRef, { tam: 11, color: COLOR.tinta2, peso: 600, halo: true, ancla: 'middle' })
    + nombres + '</g>';

  // Lo que no entró en el dibujo se dice en el dibujo.
  const pie = [];
  const ocultos = conIdx.length - (filas.length - (conIdx.length >= 2 ? 1 : 0));
  if (ocultos > 0) pie.push('y ' + productosTxt(ocultos) + ' más en la tabla (los de menos plata en juego)');
  const sinComparar = d.productos.filter((p) => p.indice == null);
  if (sinComparar.length) {
    const todosSinPrecio = sinComparar.every((p) => p.motivo === 'todo sin precio todavía');
    pie.push(productosTxt(sinComparar.length) + (todosSinPrecio ? ' con todo sin precio todavía' : ' sin comparar') + ': en la tabla, con el motivo');
  }
  let yFin = yEje + 40;
  if (pie.length) {
    const txt = pie.join(' · ');
    const ls = renglones(mayuscula(txt) + '.', W - 8, 11);
    ls.forEach((l, i) => { s += texto(4, yEje + 56 + i * 15, l, { tam: 11, color: COLOR.tinta2, clase: 'cpr-pie' }); });
    yFin = yEje + 56 + (ls.length - 1) * 15 + 6;
  }
  return { s, y: yFin };
}

// El globito de un producto.
function tipProducto(p, d) {
  const l = [nombreProducto(p, d, { envase: true })];
  l.push('Su precio: ' + fmtPlata(p.suPrecio) + ' por bulto · los demás: ' + fmtPlata(p.demas));
  l.push('Precio comparable: ' + fmtIndice(p.indice) + ' (' + fmtPct(p.indice - 100, 1, true) + ' contra los demás)');
  if (p.ic) l.push('Margen de error: entre ' + fmtIndice(p.ic.lo) + ' y ' + fmtIndice(p.ic.hi));
  l.push((p.brecha >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(p.brecha)));
  l.push('Comparado: ' + fmtNum(p.qComp) + ' bultos en ' + ventanasTxt(d.momento, p.nCeldas) + ', contra ' + clientesTxt(p.otros));
  if (cerrarSuma(p.qP - p.qComp) > 0) l.push(fmtNum(p.qP - p.qComp) + ' bultos con precio no tuvieron con quién compararse');
  if (p.qSin > 0) l.push(fmtNum(p.qSin) + ' bultos sin precio todavía: cuentan en el volumen, no en el precio');
  if (p.qRaro > 0) l.push(fmtNum(p.qRaro) + ' bultos con un precio raro, afuera del precio');
  if (p.pocaBase) l.push('⚠ Poca base: tomarlo con pinzas');
  else {
    if (p.provisorio) l.push('⚠ Provisorio: ' + fmtPct((1 - p.qP / p.q) * 100) + ' de esos bultos todavía no tiene precio' + (p.qRaro > 0 ? ' o lo tiene raro' : ''));
    if (!p.firme) l.push('La diferencia todavía puede ser casualidad');
  }
  return l.join('\n');
}

// ── Semana por semana: un punto por ventana, unidos sólo los seguidos ────────────────
// El día que representa a cada ventana: el del día, el jueves de la semana (el medio), el 15
// del mes. En días desde 1970, para una escala de tiempo de verdad (un hueco se ve hueco).
function tVentana(v, momento) {
  const f = momento === 'mes' ? v + '-15' : v;
  const ms = Date.parse(f + 'T00:00:00Z');
  return Number.isFinite(ms) ? ms / 864e5 + (momento === 'semana' ? 3 : 0) : null;
}
// (Qué ventanas van unidas lo decide analizar: seguidas(), arriba, con los días que tuvieron remitos.)
// Las marcas del eje del tiempo: los meses si son más de diez semanas; si no, cada ventana. Enero
// lleva el año, para que una temporada que cruza el año nuevo se lea sin dudas.
function marcasTiempo(momento, pts, a, b) {
  if (momento === 'mes') {
    return pts.map((p) => {
      const m = Number(p.ventana.slice(5, 7));
      return { t: tVentana(p.ventana, 'mes'), l: m === 1 ? 'ene ' + p.ventana.slice(0, 4) : MES_CORTO[m - 1] || p.ventana };
    });
  }
  if (b - a > 70) {
    const out = [];
    const d0 = new Date(Math.floor(a) * 864e5);
    let y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;
    for (let i = 0; i < 40; i++) {
      if (m > 11) { m = 0; y++; }
      const t = Date.UTC(y, m, 1) / 864e5;
      if (t > b) break;
      out.push({ t, l: m === 0 ? 'ene ' + y : MES_CORTO[m] });
      m++;
    }
    return out;
  }
  return pts.map((p) => ({ t: tVentana(p.ventana, momento), l: fmtDia(p.ventana) }));
}

function graficoEvolucion(d, W, yTop) {
  if (d.momento === 'periodo' || !POR_VENTANA[d.momento]) return null;
  const pts = d.ventanas.filter((v) => v.indice != null);
  if (pts.length < 2) return null;
  const angosto = W < ANCHO_ANGOSTO;
  const yTitulo = yTop + 13;
  const titulo = POR_VENTANA[d.momento];
  let s = texto(4, yTitulo, titulo, { tam: 12.5, peso: 700 });
  const sub = 'todos sus productos juntos, contra los demás';
  const xSub = 4 + anchoTexto(titulo, 12.5) * 1.08 + 8;
  if (xSub + anchoTexto(sub, 11) <= W - 4) s += texto(xSub, yTitulo, sub, { tam: 11, color: COLOR.tinta2 });

  const X0 = 38, X1 = W - 12;
  const Y0 = yTitulo + 18, Y1 = Y0 + (angosto ? 150 : 190);
  const ts = pts.map((p) => tVentana(p.ventana, d.momento));
  const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const padT = Math.max(1, (t1 - t0) * 0.04);
  const sx = escalaLineal(t0 - padT, t1 + padT, X0, X1);
  const vals = pts.map((p) => p.indice);
  let ymin = Math.max(50, Math.min(100, ...vals)), ymax = Math.min(200, Math.max(100, ...vals));
  const pad = Math.max(2, (ymax - ymin) * 0.08);
  ymin -= pad; ymax += pad;
  if (ymax - 100 < 6) ymax = 106;
  if (100 - ymin < 6) ymin = 94;
  const sy = escalaLineal(ymin, ymax, Y1, Y0);
  const yDe = (v) => sy(Math.max(ymin, Math.min(ymax, v)));

  s += ejeY(sy, { x: X0, x1: X1, ticks: ticksLindos(ymin, ymax, angosto ? 4 : 5), fmt: (v) => fmtNum(v) });
  // Las marcas del tiempo, raleadas para que los rótulos no se pisen ni se salgan.
  const kept = [];
  let fin = -Infinity;
  for (const m of marcasTiempo(d.momento, pts, t0 - padT, t1 + padT)) {
    const x = sx(m.t), w = anchoTexto(m.l, 11);
    if (x < X0 - 0.5 || x > X1 + 0.5 || x - w / 2 < 2 || x + w / 2 > W - 2 || x - w / 2 < fin + 8) continue;
    kept.push(m); fin = x + w / 2;
  }
  const etiq = new Map(kept.map((m) => [m.t, m.l]));
  s += ejeX(sx, { y: Y1, ticks: kept.map((m) => m.t), fmt: (t) => etiq.get(t) || '' });
  const y100 = sy(100);
  s += lineaRef(X0, y100, X1, y100, '');

  // La línea, sólo entre ventanas seguidas; después el nombre del 100 y los puntos (hueco: poca
  // base esa semana), que van encima de todo.
  let dd = '';
  const tramos = [];
  pts.forEach((p, i) => {
    const une = i > 0 && p.une;
    if (une) tramos.push([sx(ts[i - 1]), yDe(pts[i - 1].indice), sx(ts[i]), yDe(p.indice)]);
    dd += (une ? 'L' : 'M') + sx(ts[i]).toFixed(1) + ',' + yDe(p.indice).toFixed(1);
  });
  s += '<path d="' + dd + '" fill="none" stroke="' + COLOR.tinta2 + '" stroke-width="1.5" stroke-opacity=".55" stroke-linejoin="round" pointer-events="none"/>';
  // «Los demás = 100» va en la punta de la línea donde no tape nada: a la derecha o a la
  // izquierda, arriba o abajo de la línea. Un punto debajo pesa más que un tramo que la cruza
  // (el halo blanco deja leer la letra, pero un punto tapado es un dato perdido).
  const lRef = 'Los demás = 100';
  const lugares = [
    { x: X1 - 4, y: y100 - 8, ancla: 'end' }, { x: X0 + 6, y: y100 - 8, ancla: 'start' },
    { x: X1 - 4, y: y100 + 17, ancla: 'end' }, { x: X0 + 6, y: y100 + 17, ancla: 'start' },
  ].filter((c) => c.y - 10 >= Y0 - 8 && c.y + 2 <= Y1 - 2);
  const marcas = pts.map((p, i) => [sx(ts[i]), yDe(p.indice)]);
  const lugar = lugares.reduce((m, c) => (m == null || tapaRef(c, lRef, marcas, tramos) < tapaRef(m, lRef, marcas, tramos) ? c : m), null)
    || { x: X1 - 4, y: y100 - 8, ancla: 'end' };
  s += '<g pointer-events="none">' + texto(lugar.x, lugar.y, lRef, { tam: 11, color: COLOR.tinta2, ancla: lugar.ancla, peso: 600, halo: true }) + '</g>';
  pts.forEach((p, i) => {
    const x = sx(ts[i]), y = yDe(p.indice);
    s += punto(x, y, { r: angosto ? 3.5 : 4, color: p.indice >= 100 ? COLOR.mas : COLOR.menos, hueco: p.pocaBase || p.provisorio, tip: tipVentana(p, d) });
    if (p.indice > ymax || p.indice < ymin) {
      const fl = p.indice > ymax ? '▲' : '▼';
      const der = x + 14 <= W - 2;
      s += '<g pointer-events="none">' + texto(der ? x + 7 : x - 7, y + 4, fl, { tam: 9, color: COLOR.tinta2, ancla: der ? 'start' : 'end' }) + '</g>';
    }
  });
  return { s, y: Y1 + 26 };
}

// Cuánto tapa un rótulo puesto en c ({ x, y: renglón, ancla }): los puntos que pisa (con su aro
// blanco, 6 px de radio) pesan 10; cada tramo de la línea que lo cruza, 1. La caja es la de la
// letra: de la altura de una mayúscula arriba del renglón a 2 px abajo.
export function tapaRef(c, t, marcas, tramos) {
  const w = anchoTexto(t, 11) * 1.1;
  const a = (c.ancla === 'end' ? c.x - w : c.x) - 2, b = a + w + 4, y0 = c.y - 10, y1 = c.y + 2;
  const nPts = marcas.filter(([x, y]) => {
    const dx = Math.max(a - x, 0, x - b), dy = Math.max(y0 - y, 0, y - y1);
    return dx * dx + dy * dy < 36;
  }).length;
  const nTramos = tramos.filter(([xa, ya, xb, yb]) => {
    for (let k = 0; k <= 24; k++) {
      const x = xa + (xb - xa) * k / 24, y = ya + (yb - ya) * k / 24;
      if (x >= a && x <= b && y >= y0 && y <= y1) return true;
    }
    return false;
  }).length;
  return nPts * 10 + nTramos;
}

function tipVentana(w, d) {
  const l = [mayuscula(ventanaTxt(w.ventana, d.momento))];
  l.push('Precio comparable: ' + fmtIndice(w.indice) + ' (' + fmtPct(w.indice - 100, 1, true) + ' contra los demás)');
  l.push((w.brecha >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(w.brecha)));
  l.push('Comparado: ' + fmtNum(w.qComp) + ' bultos en ' + productosTxt(w.nProd));
  if (cerrarSuma(w.q - w.qComp) > 0) l.push('Remitido ' + ESA[d.momento] + ': ' + fmtNum(w.q) + ' bultos' + (w.qSin > 0 ? ' (' + fmtNum(w.qSin) + ' sin precio todavía)' : ''));
  if (w.pocaBase) l.push('⚠ Poca base: menos de ' + MIN_BULTOS_COMPARABLES + ' bultos comparados ' + ESA[d.momento]);
  if (w.provisorio) l.push('⚠ Provisorio: ' + fmtPct((1 - w.qP / w.q) * 100) + ' de lo que llevó ' + ESA[d.momento] + ' todavía no tiene precio' + (w.qRaro > 0 ? ' o lo tiene raro' : ''));
  return l.join('\n');
}

// ══ LAS TABLAS: producto por producto y, si hay evolución, semana por semana ═════════
// Las columnas se ajustan al ancho, medidas para que ningún título se corte (van en mayúsculas,
// unos 8 px por letra, y los de dos palabras se parten en dos renglones). Lo que no entra viaja
// en el globito:
//   · ancha (900 px o más): las diez columnas;
//   · media (560 a 899): sin «sin precio», «comparados» ni margen (en el globito de los bultos y
//     en el del índice);
//   · angosta (menos de 560): producto, su precio, el de los demás, índice, plata y confianza.
// La plata va corta («+$ 1,2 M») y exacta en el globito.
function tablaDe(d, W) {
  const modo = W >= 900 ? 'ancha' : W >= ANCHO_ANGOSTO ? 'media' : 'angosta';
  const nivel = fmtPct(NIVEL_MARGEN * 100);
  const margen = (ic) => (ic ? fmtIndice(ic.lo) + ' a ' + fmtIndice(ic.hi) : '—');
  const plata = (b) => ({ h: '<span style="color:' + (b >= 0 ? COLOR.mas : COLOR.menos) + '">' + esc(plataSigno(b)) + '</span>',
    tip: (b >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(b)) });
  // En «todos sus productos» se cuentan semanas (o.ventanas), no productos-semana.
  const nV = (x) => (x.ventanas != null ? x.ventanas : x.nCeldas);
  const comparadosTxt = (x) => fmtNum(x.qComp) + ' de ' + fmtNum(x.qP) + ' bultos con precio'
    + (d.momento === 'periodo' ? '' : ', en ' + ventanasTxt(d.momento, nV(x)));
  const comparados = (x) => {
    const c = ventanasCorto(d.momento, nV(x));
    return { t: fmtNum(x.qComp) + (c ? ' · ' + c : ''), tip: 'Comparados: ' + comparadosTxt(x) };
  };
  const tipIdx = (x) => 'Margen de error (' + nivel + '): ' + margen(x.ic) + ' · comparados ' + comparadosTxt(x);
  const bultos = (q, qSin, x) => ({ t: fmtNum(q), tip: 'Remitidos: ' + fmtNum(q) + ' bultos'
    + (qSin > 0 ? ' (' + fmtNum(qSin) + ' sin precio todavía)' : '') + (x ? ' · comparados ' + comparadosTxt(x) : '') });
  const nombre = (p) => ({ h: esc(d.familia ? p.producto : itemTxt(p.item))
    + (p.envase ? ' <span style="color:#64748b">· ' + esc(p.envase) + '</span>' : '') });
  const conf = (x, corto) => {
    const c = confianza(x);
    return corto ? { t: c.corto, tip: c.largo } : c.largo;
  };
  const filas = [];
  for (const p of d.productos) {
    if (p.indice != null) {
      const idx = { h: '<b>' + fmtIndice(p.indice) + '</b>', tip: tipIdx(p) };
      const celdas = modo === 'ancha'
        ? [nombre(p), fmtNum(p.q), fmtNum(p.qSin), comparados(p), fmtPlata(p.suPrecio), fmtPlata(p.demas), idx, margen(p.ic), plata(p.brecha), conf(p)]
        : modo === 'media'
          ? [nombre(p), bultos(p.q, p.qSin, p), fmtPlata(p.suPrecio), fmtPlata(p.demas), idx, plata(p.brecha), conf(p)]
          : [nombre(p), fmtPlata(p.suPrecio), fmtPlata(p.demas), idx, plata(p.brecha), conf(p, true)];
      filas.push({ clase: p.solido ? '' : 'cpr-at-dudoso', celdas });
    } else {
      const mot = { t: p.motivo };
      const celdas = modo === 'ancha' ? [nombre(p), fmtNum(p.q), fmtNum(p.qSin), '—', '—', '—', '—', '—', '—', mot]
        : modo === 'media' ? [nombre(p), bultos(p.q, p.qSin), '—', '—', '—', '—', mot]
          : [nombre(p), '—', '—', '—', '—', mot];
      filas.push({ clase: 'cpr-at-afuera', celdas });
    }
  }
  const g = d.general, c = d.cli;
  const tPie = modo === 'angosta' ? 'Todos' : 'Todos sus productos';
  const idxG = g && { t: fmtIndice(g.indice), tip: tipIdx(g) };
  const pie = g
    ? (modo === 'ancha'
      ? [tPie, fmtNum(c.q), fmtNum(c.qSin), comparados(g), '—', '—', idxG, margen(g.ic), plata(g.brecha), conf(g)]
      : modo === 'media'
        ? [tPie, bultos(c.q, c.qSin, g), '—', '—', idxG, plata(g.brecha), conf(g)]
        : [tPie, '—', '—', idxG, plata(g.brecha), conf(g, true)])
    : (modo === 'ancha' ? [tPie, fmtNum(c.q), fmtNum(c.qSin), '—', '—', '—', '—', '—', '—', '—']
      : modo === 'media' ? [tPie, bultos(c.q, c.qSin), '—', '—', '—', '—', '—'] : [tPie, '—', '—', '—', '—', '—']);
  const tIdx = '100 = lo que pagaron los demás por lo mismo, en el mismo momento';
  const tPrecio = 'Lo que pagó por bulto en lo comparado';
  const tDemas = 'Lo que pagaron los demás por bulto, por lo mismo y en el mismo momento'
    + (VENTANA[d.momento] ? ', pesado con sus bultos de cada ' + VENTANA[d.momento][0] : '');
  const tPlata = 'Lo que pagó contra lo que habrían pagado los demás por lo mismo';
  const tBultos = 'Remitidos, con precio o sin él';
  const columnas = modo === 'ancha'
    ? [{ t: 'Producto', a: 'l', w: '18%', partir: true }, { t: 'Bultos', a: 'r', w: '7%', tip: tBultos },
      { t: 'Sin precio', a: 'r', w: '7%', tip: 'Bultos en consignación sin liquidar: cuentan en el volumen, no en el precio' },
      { t: 'Comparados', a: 'r', w: '13%', tip: 'Bultos con precio que encontraron con quién compararse' },
      { t: 'Su precio', a: 'r', w: '9%', tip: tPrecio }, { t: 'Los demás', a: 'r', w: '9%', tip: tDemas },
      { t: 'Índice', a: 'r', w: '7%', tip: tIdx },
      { t: 'Margen ' + nivel, a: 'r', w: '11%', tip: 'Entre estos dos números está el índice ' + nivelTxt() + ': lo que puede moverse por casualidad' },
      { t: 'De más / de menos', a: 'r', w: '9%', tip: tPlata }, { t: 'Confianza', a: 'l', w: '10%', partir: true }]
    : modo === 'media'
      ? [{ t: 'Producto', a: 'l', w: '20%', partir: true }, { t: 'Bultos', a: 'r', w: '11%', tip: tBultos + '. En el globito: cuántos se compararon' },
        { t: 'Su precio', a: 'r', w: '13%', tip: tPrecio }, { t: 'Los demás', a: 'r', w: '13%', tip: tDemas },
        { t: 'Índice', a: 'r', w: '11%', tip: tIdx + '. En el globito: el margen de error' },
        { t: 'Plata', a: 'r', w: '14%', tip: tPlata }, { t: 'Confianza', a: 'l', w: '18%', partir: true }]
      : [{ t: 'Producto', a: 'l', w: '27%', partir: true }, { t: 'Su precio', a: 'r', w: '15%', tip: tPrecio },
        { t: 'Los demás', a: 'r', w: '15%', tip: tDemas }, { t: 'Índice', a: 'r', w: '12%', tip: tIdx },
        { t: 'Plata', a: 'r', w: '15%', tip: tPlata }, { t: 'Confianza', a: 'l', w: '16%', partir: true }];
  let html = tablaHtml({ columnas: partible(columnas), filas, pie, ancho: W, vacio: 'No hay productos en lo que se está mirando' });
  const sem = tablaVentanas(d, W);
  if (sem) html = titular('Producto por producto') + html + titular(POR_VENTANA[d.momento]) + sem;
  if (d.cluster) html = (sem ? '' : titular('Producto por producto')) + html + titular('Sus clientes') + tablaClientesCluster(d, W);
  return html;
}
// Los clientes de un cluster: cuánto pesa cada uno y cuánto pone en la plata, contra los de
// afuera. Sin data-clave: adentro de una ficha no se abre otra.
function tablaClientesCluster(d, W) {
  const cl = d.cluster, g = d.general;
  const angosta = W < ANCHO_ANGOSTO;
  const idx = (y) => (y.indice == null ? { t: '—', tip: 'Sin comparar: lo suyo no tuvo con quién compararse afuera del cluster' }
    : y.pocaBase ? { h: '<i style="color:#64748b">' + esc(fmtIndice(y.indice)) + '</i>', tip: 'Poca base: ' + fmtNum(y.qComp) + ' bultos comparados (menos de ' + MIN_BULTOS_COMPARABLES + ')' }
      : { t: fmtIndice(y.indice), tip: fmtNum(y.qComp) + ' bultos comparados contra los clientes de afuera del cluster' });
  const plata = (b) => (b == null ? '—' : { h: '<span style="color:' + (b >= 0 ? COLOR.mas : COLOR.menos) + '">' + esc(plataSigno(b)) + '</span>',
    tip: (b >= 0 ? 'Pone de más: ' : 'Pone de menos: ') + fmtPlata(Math.abs(b)) });
  const nota = (y) => (y.otrosClusters > 0 ? 'también en ' + (y.otrosClusters === 1 ? 'otro cluster' : fmtNum(y.otrosClusters) + ' clusters más') : '');
  const parte = (y) => (y.parte == null ? '—' : fmtPct(y.parte * 100, y.parte < 0.1 ? 1 : 0));
  const tIdx = '100 = lo que pagaron los clientes de afuera del cluster por lo mismo, en el mismo momento';
  const tPla = 'Lo que pagó contra lo que habrían pagado los de afuera por lo mismo: la de todos suma la del cluster';
  const columnas = angosta
    ? [{ t: 'Cliente', a: 'l', w: '40%', partir: true }, { t: 'Volumen', a: 'r', w: '18%', tip: 'Parte del volumen valorizado del cluster' },
      { t: 'Índice', a: 'r', w: '18%', tip: tIdx }, { t: 'Plata', a: 'r', w: '24%', tip: tPla }]
    : [{ t: 'Cliente', a: 'l', w: '30%', partir: true }, { t: 'Bultos', a: 'r', w: '10%', tip: 'Remitidos, con precio o sin él' },
      { t: 'Volumen', a: 'r', w: '12%', tip: 'Parte del volumen valorizado del cluster (cada bulto a lo que valía esa semana)' },
      { t: 'Índice', a: 'r', w: '11%', tip: tIdx }, { t: 'De más / de menos', a: 'r', w: '15%', tip: tPla },
      { t: 'Nota', a: 'l', w: '22%', partir: true }];
  const filas = cl.clientes.map((y) => ({ clase: y.indice == null ? 'cpr-at-afuera' : y.pocaBase ? 'cpr-at-dudoso' : '',
    celdas: angosta ? [{ t: y.nombre, tip: y.nombre }, parte(y), idx(y), plata(y.brecha)]
      : [{ t: y.nombre, tip: y.nombre }, fmtNum(y.q), parte(y), idx(y), plata(y.brecha), nota(y)] }));
  const pie = angosta
    ? [(cl.sin ? 'Todos' : 'Todo el cluster'), '100%', g ? fmtIndice(g.indice) : '—', g ? plata(g.brecha) : '—']
    : [(cl.sin ? 'Todos' : 'Todo el cluster'), fmtNum(d.cli.q), '100%', g ? fmtIndice(g.indice) : '—', g ? plata(g.brecha) : '—', ''];
  return tablaHtml({ columnas, filas, pie, ancho: W, vacio: 'Ninguno de sus clientes tiene remitos en lo que se está mirando' });
}

const titular = (t) => '<div style="font-size:12px;font-weight:700;color:#0a2744;margin:14px 0 6px">' + esc(t) + '</div>';
// Los encabezados de una sola palabra larga llevan guiones invisibles: el panel los pone en mayúscula
// y espaciados, y la base no los parte. Los anchos están medidos para que entren enteros; el guion
// es la red, por si la letra del equipo es más ancha.
const GUION = String.fromCharCode(173);
const PARTIBLE = { Confianza: ['Con', 'fian', 'za'], Comparados: ['Com', 'pa', 'ra', 'dos'], Productos: ['Pro', 'duc', 'tos'] };
const partible = (cols) => cols.map((c) => (PARTIBLE[c.t] ? { ...c, t: PARTIBLE[c.t].join(GUION) } : c));

// La tabla del dibujo de abajo: TODAS las ventanas en que llevó algo, también las que no
// tuvieron con quién comparar, con el motivo en «Nota».
function tablaVentanas(d, W) {
  if (d.estado !== 'ok' || d.momento === 'periodo' || !POR_VENTANA[d.momento]) return '';
  if (d.ventanas.filter((v) => v.indice != null).length < 2) return '';
  const modo = W >= 900 ? 'ancha' : W >= ANCHO_ANGOSTO ? 'media' : 'angosta';
  const unidad = { dia: 'Día', semana: 'Semana', mes: 'Mes' }[d.momento];
  const filas = d.ventanas.map((w) => {
    const t = mayuscula(ventanaTxt(w.ventana, d.momento));
    if (w.indice == null) {
      const mot = { t: w.motivo };
      return { clase: 'cpr-at-afuera', celdas: modo === 'ancha' ? [t, fmtNum(w.q), fmtNum(w.qSin), '—', '—', '—', '—', mot]
        : modo === 'media' ? [t, fmtNum(w.q), '—', '—', '—', mot] : [t, '—', '—', mot] };
    }
    const idx = { h: '<b>' + fmtIndice(w.indice) + '</b>' };
    const pla = { h: '<span style="color:' + (w.brecha >= 0 ? COLOR.mas : COLOR.menos) + '">' + esc(plataSigno(w.brecha)) + '</span>',
      tip: (w.brecha >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(w.brecha)) };
    const nota = w.pocaBase
      ? { t: 'poca base', tip: 'Se compararon ' + fmtNum(w.qComp) + ' bultos ' + ESA[d.momento] + ': menos de ' + MIN_BULTOS_COMPARABLES }
      : w.provisorio
        ? { t: 'provisorio', tip: fmtNum(w.q - w.qP) + ' de los ' + fmtNum(w.q) + ' bultos ' + ESA[d.momento] + ' todavía sin precio' + (w.qRaro > 0 ? ' o con un precio raro' : '') + ': más de la mitad' }
        : '';
    return { clase: w.pocaBase || w.provisorio ? 'cpr-at-dudoso' : '',
      celdas: modo === 'ancha' ? [t, fmtNum(w.q), fmtNum(w.qSin), fmtNum(w.qComp), fmtNum(w.nProd), idx, pla, nota]
        : modo === 'media' ? [t, fmtNum(w.q), fmtNum(w.qComp), idx, pla, nota] : [t, idx, pla, nota] };
  });
  const tCmp = 'Bultos con precio que encontraron con quién compararse';
  const tIdx = '100 = lo que pagaron los demás por lo mismo';
  const tPla = 'Lo que pagó contra lo que habrían pagado los demás por lo mismo';
  const tNota = 'Poca base: menos de ' + MIN_BULTOS_COMPARABLES + ' bultos comparados. Provisorio: más de la mitad sin precio todavía. Los dos, punto hueco. Sin índice: por qué';
  const columnas = modo === 'ancha'
    ? [{ t: unidad, a: 'l', w: '22%', partir: true }, { t: 'Bultos', a: 'r', w: '9%', tip: 'Remitidos, con precio o sin él' },
      { t: 'Sin precio', a: 'r', w: '9%', tip: 'Bultos en consignación sin liquidar' },
      { t: 'Comparados', a: 'r', w: '11%', tip: tCmp }, { t: 'Productos', a: 'r', w: '10%', tip: 'Productos comparados' },
      { t: 'Índice', a: 'r', w: '9%', tip: tIdx }, { t: 'De más / de menos', a: 'r', w: '14%', tip: tPla },
      { t: 'Nota', a: 'l', w: '16%', partir: true, tip: tNota }]
    : modo === 'media'
      ? [{ t: unidad, a: 'l', w: '24%', partir: true }, { t: 'Bultos', a: 'r', w: '11%', tip: 'Remitidos, con precio o sin él' },
        { t: 'Comparados', a: 'r', w: '17%', tip: tCmp }, { t: 'Índice', a: 'r', w: '11%', tip: tIdx },
        { t: 'Plata', a: 'r', w: '14%', tip: tPla }, { t: 'Nota', a: 'l', w: '23%', partir: true, tip: tNota }]
      : [{ t: unidad, a: 'l', w: '30%', partir: true }, { t: 'Índice', a: 'r', w: '15%', tip: tIdx },
        { t: 'Plata', a: 'r', w: '21%', tip: tPla }, { t: 'Nota', a: 'l', w: '34%', partir: true, tip: tNota }];
  return tablaHtml({ columnas: partible(columnas), filas, ancho: W, vacio: 'Sin ventanas' });
}

export default ficha;
