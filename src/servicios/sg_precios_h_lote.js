// src/servicios/sg_precios_h_lote.js
// ══ HERRAMIENTA · MISMO LOTE, DISTINTO CLIENTE (V1165) ═════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto. Evaluá herramientas que usen empresas que
// hacen consultoría en administración de la venta... y subilas todas».
//
// LA COMPARACIÓN MÁS LIMPIA QUE PERMITEN LOS DATOS. El informe trae la PARTIDA de cada
// renglón: el lote de fruta del que salió. Cuando la misma partida del mismo producto se les
// vendió a dos clientes, los dos se llevaron LA MISMA FRUTA: misma calidad, mismo calibre,
// mismo origen, la misma cosecha. Ahí la diferencia de precio no la explica la mercadería:
// es el cliente. Es lo más parecido a un experimento que se puede tener sin hacer uno.
//
// DE DÓNDE SALE. Es la versión más estricta de la regla de comparabilidad del PACA (la ley de
// comercio de frutas y verduras del USDA: un precio se compara contra otro del mismo
// producto, origen, calidad y fecha) y del «modelo emparejado» con que el BLS arma sus
// índices de precios (el mismo artículo contra sí mismo, nunca contra uno parecido). El PACA
// además pide rendir la cuenta de venta de una consignación POR LOTE, y Fedefruta (Chile)
// compara a las exportadoras sobre la misma fruta y la misma semana.
//
// QUÉ ES UN LOTE: la partida + el producto (familia|producto, la misma clave del mapa) + el
// envase (envaseClave de la base, la misma regla que la celda del resto del comparador). La
// misma partida embalada en caja de 5 kg y en caja de 10 kg son dos lotes aunque el producto
// se llame igual: el bulto no es el mismo y «por bulto» vale distinto. «CAJA 5 KG.» y «CAJA
// CARTON 5KG» sí son la misma caja. La partida llega recortada de la base (normalizarFila).
// Un renglón sin partida (vacía o sólo ceros, que es lo que pone un sistema cuando no la
// tiene) no se puede poner en ningún lote: se cuenta, se avisa, y sigue entrando en las
// demás herramientas.
//
// EL MOMENTO TAMBIÉN CUENTA ADENTRO DEL LOTE. Una partida que se vendió en tres días es la
// misma fruta en el mismo mercado. Una que se vendió a lo largo de un mes, no: el mercado se
// movió (la fruta vale el doble al principio de la temporada que en el pico) y la fruta
// envejeció. Compararla toda junta haría ganar al que compró primero. Por eso, con «todo el
// lote», un lote cuyas ventas con precio entran en 7 días se compara ENTERO —aunque cruce un
// lunes, que «la misma semana» lo partiría en dos— y uno que se vendió a lo largo de más de 7
// días se compara SEMANA POR SEMANA, como el resto del comparador. Con «misma semana» o
// «mismo día» se parte siempre.
//
// CONTRA QUIÉN: LOS DEMÁS DEL MISMO LOTE, SIN ÉL. La referencia de un cliente en un lote es
// el precio promedio ponderado de los OTROS clientes en ese lote (referenciaEnCelda de la
// base: los consultores lo llaman «leave-one-out»). Si se lo contara a él, el que se llevó
// medio lote arrastraría el promedio hacia su propio precio y parecería pagar «como todos».
//   índice de lote = Σ lo que pagó / Σ (precio de los demás en ese lote × sus bultos) × 100
// sobre sus lotes compartidos. 100 = pagó lo mismo que los demás por la misma fruta. Y en
// plata: lo que pagó menos lo que habría pagado al precio de los demás.
//
// EL PUNTO DEL GRÁFICO, EN CAMBIO, VA CONTRA EL PROMEDIO DEL LOTE (con él adentro). En un
// renglón todos los puntos tienen que estar en la MISMA regla para que la distancia entre dos
// clientes sea la diferencia de precio entre ellos; contra «los demás» cada uno tendría su
// propio cero y la distancia se inflaría (con dos clientes, casi al doble). El signo es el
// mismo con las dos varas: el que pagó menos que el promedio del lote también pagó menos que
// los demás. La línea gris va del que menos pagó al que más, y su largo es la diferencia
// dentro del lote, (máximo − mínimo) / promedio.
//
// UN BULTO EN $0 ES MERCADERÍA SIN PRECIO TODAVÍA (consignación sin liquidar): cuenta en los
// bultos del lote y nunca en su precio. Un lote es comparable cuando hay AL MENOS DOS clientes
// con bultos con precio.
//
// CUÁNTO CREERLE. El índice de cada cliente va con su margen de error, con EL MISMO método que
// el resto del comparador (margenIndice de la base: NIVEL_MARGEN, 19 de cada 20 veces, semilla
// fija por cliente, y el piso de sigmaModerada con la casualidad de toda la cartera medida con
// dispersion() sobre lo mismo que se sortea). Lo que se sortea: lo de cada cliente en cada
// LOTE se suma primero (dos semanas del mismo lote son la misma fruta y se parecen entre sí), y
// cada lote se pone en la SEMANA en que empezó a compararse; con 3 semanas o más se sortean
// semanas enteras (lo de una misma semana se negoció junto), con menos, lotes.
// Con menos de 3 lotes o de 20 bultos comparados es «poca base» (los mismos umbrales que el
// resto del comparador); si le falta liquidar más de la mitad de lo que se llevó, es
// «provisorio» (COBERTURA_MINIMA). Hueca = !solido = poca base, provisorio o un margen que toca
// el 100.
//
// LA TRAMPA QUE QUEDA: la selección adentro del lote. Si a un cliente se le mandó lo mejor de
// la partida (o lo que sobró), la diferencia también es la fruta. Los datos no lo dicen: se
// avisa en las notas.

import {
  aRedondo, cerrarSuma, cerrarSumas, porCliente, referenciaEnCelda, ventanaDe, margenIndice, dispersion, pisoDeClientes, hashTexto, mediana, sumar,
  MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA, NIVEL_MARGEN, nivelTxt, COLOR,
  fmtNum, fmtPlata, fmtPct, fmtIndice, fmtDia, fmtFecha, corto, esc, escTip,
  escalaLineal, ticksLindos, ejeX, TABLA_ANGOSTA, lineaRef, punto, barraH, texto, anchoTexto, cortarTexto,
  svgDoc, tablaHtml, kpi, resultado, sinDatos,
} from './sg_precios_analisis.js';

// Un lote cuyas ventas con precio entran en esta cantidad de días se compara entero.
export const DIAS_LOTE = 7;
export const MAX_LOTES_GRAFICO = 25;
export const MAX_CLIENTES_GRAFICO = 30;
// La tabla de lotes tiene un techo para que la respuesta no pese medio mega: con toda la
// temporada puede haber miles. Si se corta, se dice cuántos quedaron afuera y cómo verlos.
export const MAX_LOTES_TABLA = 200;
export const DENTRO = [
  { v: 'lote', t: 'Todo el lote' },
  { v: 'semana', t: 'Misma semana' },
  { v: 'dia', t: 'Mismo día' },
];
const DENTRO_TXT = { lote: '', semana: 'en la misma semana', dia: 'el mismo día' };

const n1 = (v) => Math.round(v * 10) / 10;
// Orden fijo, sin depender del idioma de la máquina: el mismo dato, el mismo orden.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
// anchoTexto mide la letra normal; en negrita, la del panel ocupa hasta 8% más (como en el corredor).
const NEGRITA = 1.08;
const plural = (n, uno, varios) => fmtNum(n) + ' ' + (n === 1 ? uno : varios);
const losLlevaron = (n, q = QUIEN_CLIENTES) => (n === 1 ? '1 lote lo llevaron' : fmtNum(n) + ' lotes los llevaron') + ' dos ' + q.varios + ' o más';

// Una partida vacía o hecha sólo de ceros es «sin partida».
export function sinPartida(p) { return /^[\s0]*$/.test(String(p == null ? '' : p)); }

export function diasEntre(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
}

export function fechasTxt(d0, d1) {
  if (!d0) return '—';
  const f = String(d0).slice(0, 4) === String(d1).slice(0, 4) ? fmtDia : fmtFecha;
  return d0 === d1 ? f(d0) : f(d0) + ' al ' + f(d1);
}

// ── LOS LOTES Y SUS CELDAS ──────────────────────────────────────────────────────────
// Devuelve las celdas con la MISMA forma que las de la base ({ tot: {q, qP, imp, nP}, cli:
// Map(clave → {q, qP, imp}) }), para que la referencia de los demás la calcule
// referenciaEnCelda y no una cuenta paralela. Sólo lee ctx.filas: no les cambia nada.
export function armarLotes(ctx, dentro = 'lote') {
  const porLote = new Map();
  const sinP = { filas: 0, q: 0, qP: 0 };
  const envases = new Map();   // partida|item → claves de envase: para decir el envase sólo si hace falta
  for (const r of ctx.filas) {
    const partida = r.partida;   // ya recortada por la base
    if (sinPartida(partida)) {
      sinP.filas++; sinP.q += r.q; if (r.conPrecio) sinP.qP += r.q;
      continue;
    }
    // El lote es partida + producto + envase: la misma partida en otra caja es otro bulto.
    const k = partida + '|' + r.item + '|' + r.env;
    let L = porLote.get(k);
    if (!L) {
      L = { lote: k, partida, item: r.item, familia: r.familia, producto: r.producto, env: r.env, envase: r.envase,
        filas: [], d0: null, d1: null, cliP: new Set() };
      porLote.set(k, L);
      const pk = partida + '|' + r.item;
      if (!envases.has(pk)) envases.set(pk, new Set());
      envases.get(pk).add(r.env);
    }
    L.filas.push(r);
    if (r.conPrecio) {
      if (!L.d0 || r.fecha < L.d0) L.d0 = r.fecha;
      if (!L.d1 || r.fecha > L.d1) L.d1 = r.fecha;
      L.cliP.add(r.clave);
    }
  }
  const celdas = new Map();
  for (const L of porLote.values()) {
    // El lote se parte por semana si sus ventas con precio no entran en DIAS_LOTE días.
    L.partido = dentro === 'lote' && !!L.d0 && diasEntre(L.d0, L.d1) >= DIAS_LOTE;
    // El envase se muestra cuando la misma partida del mismo producto salió en más de uno.
    L.verEnvase = envases.get(L.partida + '|' + L.item).size > 1;
    for (const r of L.filas) {
      const v = dentro === 'dia' ? r.fecha
        : (dentro === 'semana' || L.partido) ? ventanaDe(r.fecha, 'semana') : 'todo';
      const k = L.lote + '|' + v;
      let c = celdas.get(k);
      if (!c) {
        c = { key: k, lote: L.lote, partida: L.partida, item: L.item, familia: L.familia, producto: L.producto,
          env: L.env, envase: L.envase, verEnvase: L.verEnvase,
          ventana: v, partido: L.partido, loteD0: L.d0, loteD1: L.d1, d0: null, d1: null,
          tot: { q: 0, qP: 0, imp: 0, nP: 0 }, cli: new Map() };
        celdas.set(k, c);
      }
      let x = c.cli.get(r.clave);
      if (!x) { x = { q: 0, qP: 0, imp: 0, qSin: 0, qRaro: 0 }; c.cli.set(r.clave, x); }
      x.q += r.q;
      if (r.conPrecio) {
        x.qP += r.q; x.imp += r.imp;
        if (!c.d0 || r.fecha < c.d0) c.d0 = r.fecha;
        if (!c.d1 || r.fecha > c.d1) c.d1 = r.fecha;
      } else if (r.raro) x.qRaro += r.q;
      else x.qSin += r.q;
    }
  }
  for (const c of celdas.values()) {
    for (const x of c.cli.values()) {
      c.tot.q += x.q;
      if (x.qP > 0) { c.tot.qP += x.qP; c.tot.imp += x.imp; c.tot.nP++; }
    }
  }
  return { porLote, celdas, sinPartida: cerrarSumas(sinP) };
}

// ── LOS TEXTOS DEL GLOBITO ──────────────────────────────────────────────────────────
// En el globito y en el title, el envase siempre; en el rótulo, sólo si la misma partida del
// mismo producto salió en más de un envase (si no, es ruido).
function nombreLote(l) { return 'Partida ' + l.partida + ' · ' + l.familia + ' · ' + l.producto + (l.envase ? ' · ' + l.envase : ''); }
function productoTxt(l) { return l.familia + ' · ' + l.producto + (l.verEnvase && l.envase ? ' · ' + l.envase : ''); }

function tipLote(l) {
  const t = [nombreLote(l), 'Con precio: ' + fechasTxt(l.d0, l.d1)];
  if (l.partido) t.push('El lote se vendió del ' + fechasTxt(l.loteD0, l.loteD1) + ': se compara semana por semana');
  t.push(plural(l.nP, 'cliente', 'clientes') + ' con precio · ' + plural(l.qP, 'bulto', 'bultos') + ' con precio'
    + (cerrarSuma(l.q - l.qP) > 0 ? ' · ' + fmtNum(l.q - l.qP) + ' sin precio' : ''));
  t.push('Promedio del lote: ' + fmtPlata(l.promedio) + ' por bulto');
  // Con un solo cluster de los que se miran no hay «del que menos al que más» (ver compararLotes).
  if (l.dif != null) t.push('Del que menos pagó (' + fmtPlata(l.min) + ') al que más (' + fmtPlata(l.max) + '): ' + fmtPct(l.dif, 1));
  const MAX = 8;
  for (const c of l.clientes.slice(0, MAX)) t.push('· ' + c.nombre + ': ' + fmtPlata(c.precio) + ' (' + fmtPct(c.pos, 1, true) + ')');
  if (l.clientes.length > MAX) t.push('y ' + (l.clientes.length - MAX) + ' más (en la tabla)');
  return t.join('\n');
}

function tipPunto(c, l, q = QUIEN_CLIENTES) {
  const t = [c.nombre];
  // Un cluster: cuáles de sus clientes llevaron este lote con precio.
  if (c.de) t.push((c.de.length === 1 ? 'Su cliente en este lote: ' : 'Sus clientes en este lote: ') + c.de.slice(0, 4).join(', ') + (c.de.length > 4 ? ' y ' + (c.de.length - 4) + ' más' : ''));
  t.push(nombreLote(l) + ' (' + fechasTxt(l.d0, l.d1) + ')',
    plural(c.qP, 'bulto', 'bultos') + ' con precio' + (c.qSin > 0 ? ' (y ' + fmtNum(c.qSin) + ' sin precio todavía)' : ''),
    'Pagó ' + fmtPlata(c.precio) + ' por bulto: ' + fmtPct(c.pos, 1, true) + ' contra el promedio del lote (' + fmtPlata(l.promedio) + ')');
  if (c.ref == null) t.push('Todos los clientes con precio de este lote están en ' + c.nombre + ': acá no tiene con quién compararse');
  else {
    t.push('Los demás, ' + (q.clusters ? 'sin sus clientes' : 'sin él') + ', pagaron ' + fmtPlata(c.ref) + ': '
      + (Math.abs(c.vsOtros) < 0.05 ? 'lo mismo' : fmtPct(Math.abs(c.vsOtros), 1) + (c.vsOtros > 0 ? ' más' : ' menos') + ' que ellos'));
  }
  return t.join('\n');
}

function tipCli(o) {
  const t = [o.nombre];
  if (o.nClientes != null) t.push('Cluster de ' + plural(o.nClientes, 'cliente', 'clientes') + ' con remitos');
  t.push(
    'Precio en los mismos lotes: ' + fmtIndice(o.indice) + ' (' + fmtPct(o.indice - 100, 1, true) + ' contra los demás)');
  // El mismo renglón que tipCliente de la base (el nivel sale de NIVEL_MARGEN, nunca a mano).
  if (o.ic) t.push('Margen de error: entre ' + fmtIndice(o.ic.lo) + ' y ' + fmtIndice(o.ic.hi) + ' (' + nivelTxt(o.ic.nivel) + ')');
  t.push((o.plata >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(o.plata)));
  t.push('Comparado: ' + plural(o.qComp, 'bulto', 'bultos') + ' en ' + plural(o.nLotes, 'lote', 'lotes')
    + ' (' + fmtPct(o.cobertura * 100) + ' de lo que tiene precio)');
  if (o.qSin > 0) t.push(fmtNum(o.q) + ' bultos remitidos en total, ' + fmtNum(o.qSin) + ' sin precio todavía');
  if (o.pocaBase) t.push('⚠ Poca base: tomarlo con pinzas');
  else {
    if (o.provisorio) t.push('⚠ Provisorio: ' + fmtPct((1 - o.cobPrecio) * 100) + ' de sus bultos todavía no tiene precio');
    if (!o.firme) t.push('La diferencia todavía puede ser casualidad');
  }
  return t.join('\n');
}

// Los nombres de un renglón de lotes. El que menos pagó lo lleva a la izquierda y el que más a
// la derecha (afuera de la línea); uno del medio, del lado con más aire. El nombre tiene que
// quedar pegado a SU punto y a 8 px por lo menos de cualquier otro, para que no se lea como de
// otro. Si el nombre entero no entra, se prueba recortado; si tampoco, no se pone: está en el
// globito y en la tabla. Cada nombre lleva un fondo del color de la franja, que tapa la línea
// gris si le pasa por debajo.
// cands: [{ x, y, textos: [largo, corto], lado: 'izq'|'der'|'aire', clave }]; puntos: [{ x, y, clave }]
function etiquetasFila(cands, caja, puntos, ocupados = []) {
  const cajas = ocupados.slice(), out = [];
  const pisa = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const c of cands) {
    const otros = puntos.filter((p) => p.clave !== c.clave).map((p) => ({ x: p.x - 15, y: p.y - 7, w: 30, h: 14 }));
    let lado = c.lado;
    if (lado === 'aire') {
      const a = (f) => Math.min(Infinity, ...puntos.filter((p) => p.clave !== c.clave && f(p.x - c.x)).map((p) => Math.abs(p.x - c.x)));
      lado = a((dx) => dx < 0) > a((dx) => dx > 0) ? 'izq' : 'der';
    }
    let puesta = null;
    for (const s of c.textos) {
      const w = anchoTexto(s, 11), h = 14;
      const der = { x: c.x + 9, ancla: 'start', bx: c.x + 9 };
      const izq = { x: c.x - 9, ancla: 'end', bx: c.x - 9 - w };
      for (const o of (lado === 'izq' ? [izq, der] : [der, izq])) {
        const k = { x: o.bx - 2, y: c.y - h / 2, w: w + 4, h };
        if (k.x < caja.x0 || k.x + k.w > caja.x1) continue;
        if (cajas.some((z) => pisa(z, k)) || otros.some((z) => pisa(z, k))) continue;
        puesta = { x: o.x, y: c.y + 4, ancla: o.ancla, texto: s, caja: k };
        break;
      }
      if (puesta) break;
    }
    if (puesta) { cajas.push(puesta.caja); out.push(puesta); }
  }
  return out;
}

// Línea de referencia vertical con su nombre arriba, sin que el nombre se salga del gráfico.
function refVertical(x, yTop, yBot, etiqueta, x0, x1) {
  const w = anchoTexto(etiqueta, 11);
  const lx = Math.max(x0 + w / 2, Math.min(x1 - w / 2, x));
  return lineaRef(x, yTop, x, yBot, '')
    + texto(lx, yTop - 6, etiqueta, { tam: 11, color: COLOR.tinta2, ancla: 'middle', peso: 600, halo: true });
}

// ── QUIÉNES SE COMPARAN: CLIENTES O CLUSTERS (V1166) ────────────────────────────────
// Con «Comparar: Clusters» cada cluster (y «Sin cluster») es una unidad que se compara como si
// fuera un cliente: LO SUYO en un lote son los renglones de sus clientes, y LOS DEMÁS, los de los
// clientes de la base que NO están en él. El total del lote cuenta cada CLIENTE una vez, y lo de
// cada unidad lleva cuánto de lo suyo está en la base (qPB, impB, nPB): la forma de celdas() de
// la base, así referenciaEnCelda resta a sus clientes una sola vez. Un cliente que está en dos
// clusters suma en lo suyo de los dos, pero nunca se resta dos veces, y un cluster nunca se
// compara contra sí mismo (AN/specs/CLUSTERS_BASE.md, puntos 2 a 4).
// Con «Contra» restringido (sólo los elegidos, o sólo los del cluster X, que llega como elegidos)
// se comparan las unidades elegidas, y los demás son los clientes de la base (ctx.enBase): la base
// mira el CLIENTE, la elección es de la UNIDAD.
function comparadaDe(ctx) {
  return ctx.baseRestringida ? (u) => ctx.esSeguido(u) : () => true;
}
// Quién va destacado (en negrita, primero en el orden): los elegidos. Con clusters, de oficio están
// todos elegidos y destacarlos a todos no distingue a nadie: entonces ninguno (revisión V1166).
function destacadoDe(ctx) {
  const todos = ctx.unidad === 'clusters' && Array.isArray(ctx.unidades) && (ctx.seguidos || []).length >= ctx.unidades.length;
  return todos ? () => false : (u) => ctx.esSeguido(u);
}
// La misma mirada con TODOS los clusters como unidades, los elegidos y los sacados arriba, en el
// orden de siempre (el de los clusters, «Sin cluster» al final): para medir la casualidad de la
// cartera con «Contra: todos» (ver analizar). La base es la misma; cambia sólo quiénes son unidad.
function conTodos(ctx) {
  const hay = new Set([...(ctx.unidades || []), ...(ctx.sacados || [])]);
  const claves = (ctx.clusters || []).map((c) => c.clave);
  const todas = claves.filter((u) => hay.has(u)).concat([...hay].filter((u) => !claves.includes(u)));
  const de = new Map();
  for (const u of todas) for (const k of ctx.miembros(u)) {
    if (!de.has(k)) de.set(k, []);
    de.get(k).push(u);
  }
  return { ...ctx, unidades: todas, seguidos: todas, unidadesDe: (k) => de.get(k) || [] };
}
function porUnidadEnLote(ctx, c, comparada) {
  const enBase = ctx.enBase || (() => true);
  const unidadesDe = ctx.unidadesDe || ((k) => [k]);
  const tot = { q: 0, qP: 0, imp: 0, nP: 0 };
  const cli = new Map();
  for (const [k, x] of c.cli) {
    if (!enBase(k)) continue;              // fuera de la base: no se compara ni es «los demás»
    tot.q += x.q;
    if (x.qP > 0) { tot.qP += x.qP; tot.imp += x.imp; tot.nP++; }
    for (const u of unidadesDe(k)) {
      if (!comparada(u)) continue;
      let y = cli.get(u);
      if (!y) { y = { q: 0, qP: 0, imp: 0, qSin: 0, qRaro: 0, qB: 0, qPB: 0, impB: 0, nPB: 0, de: [] }; cli.set(u, y); }
      y.q += x.q; y.qP += x.qP; y.imp += x.imp; y.qSin += x.qSin; y.qRaro += x.qRaro;
      // Todo lo de una unidad que se compara está en la base (sus clientes son de la base).
      y.qB += x.q; y.qPB += x.qP; y.impB += x.imp;
      if (x.qP > 0) { y.nPB++; y.de.push(k); }
    }
  }
  return { tot, cli };
}

// Lote por lote: lo de cada unidad contra el promedio del lote y contra los demás. Devuelve los
// lotes que se pueden poner cara a cara (alguna unidad tiene «los demás») y lo de cada unidad en
// cada lote, para su índice.
export function compararLotes(ctx, B) {
  const comparada = comparadaDe(ctx);
  const destacado = destacadoDe(ctx);
  const porUnidades = ctx.unidad === 'clusters';
  const lotes = [];
  const porCli = new Map();
  for (const c of B.celdas.values()) {
    const e = porUnidadEnLote(ctx, c, comparada);
    // Los demás del lote, sin ella (con clusters: sin ninguno de sus clientes).
    const refs = new Map();
    for (const [u, y] of e.cli) {
      if (!(y.qP > 0)) continue;
      const ref = referenciaEnCelda(e, u);
      if (ref) refs.set(u, ref);
    }
    // Un lote se compara si alguna unidad tiene con quién: con clientes, dos clientes o más con
    // precio; con clusters, clientes de dos clusters distintos.
    if (!refs.size) continue;
    const promedio = e.tot.imp / e.tot.qP;
    const clientes = [], sinPrecio = [];
    for (const [k, x] of e.cli) {
      if (!(x.qP > 0)) { sinPrecio.push({ clave: k, nombre: ctx.nombre(k), q: cerrarSuma(x.q) }); continue; }
      const ref = refs.get(k) || null;   // null: todos los del lote con precio son suyos
      const precio = aRedondo(x.imp / x.qP);   // V1176: dos que pagaron lo mismo, empatados (el orden y el Mín/Máx)
      const p = { clave: k, nombre: ctx.nombre(k), seguido: destacado(k), q: cerrarSuma(x.q), qP: cerrarSuma(x.qP), qSin: cerrarSuma(x.qSin),
        qRaro: cerrarSuma(x.qRaro), imp: x.imp, precio, pos: (precio / promedio - 1) * 100, ref: ref ? ref.precio : null,
        vsOtros: ref ? (precio / ref.precio - 1) * 100 : null, nOtros: ref ? ref.nOtros : 0 };
      if (porUnidades) p.de = x.de.map((kk) => ctx.nombreCliente(kk));
      clientes.push(p);
      if (!ref) continue;
      let o = porCli.get(k);
      if (!o) { o = { clave: k, nombre: ctx.nombre(k), seguido: destacado(k), pagado: 0, aRef: 0, qComp: 0, comparaciones: 0, porLote: new Map() }; porCli.set(k, o); }
      o.pagado += x.imp; o.aRef += ref.precio * x.qP; o.qComp += x.qP; o.comparaciones++;
      // Lo del cliente en cada lote, sumado (la unidad del margen), en la semana en que ese
      // lote empezó a compararse: margenIndice sortea esas semanas enteras (porVentana).
      const sem = ventanaDe(c.d0, 'semana');
      const pl = o.porLote.get(c.lote) || { lote: c.lote, ventana: sem, imp: 0, aRef: 0, qP: 0 };
      pl.imp += x.imp; pl.aRef += ref.precio * x.qP; pl.qP += x.qP;
      if (sem < pl.ventana) pl.ventana = sem;
      o.porLote.set(c.lote, pl);
    }
    // V1176: los precios, con tolerancia: con una EQ que divide por un número con decimales (÷13,3333), dos que pagaron
    // lo mismo quedan a un pelo según cómo se partieron sus remitos, y aRedondo no los junta (el precio justo no es redondo).
    clientes.sort((a, b) => aRedondo(b.precio - a.precio, a.precio) || cmp(a.clave, b.clave));
    // El mínimo, el máximo y la diferencia del lote son ENTRE LOS PUNTOS DEL RENGLÓN: la línea gris va
    // del que menos pagó al que más, y su largo es la diferencia. Con clientes, y con clusters cuando
    // se miran todos o con «Contra» restringido, un lote que se compara tiene siempre dos o más (el de
    // afuera de uno es de otro). Desde la V1168, con «Contra: todos» y clusters sacados arriba, un lote
    // puede tener UN SOLO cluster de los que se miran, comparado contra clientes de afuera (también los
    // de un cluster sacado). Entre uno solo la diferencia daría 0%, que se lee «pagaron todos igual», y
    // medirla con todos los clientes del lote hablaría de puntos que no se ven (y el mínimo podría ser
    // un cliente de un cluster sacado, que no tiene que aparecer). Lo que es cierto es que ahí no hay
    // entre quiénes medirla: el lote va sin mínimo, máximo ni diferencia (null), la tabla pone «—» y la
    // diferencia típica de arriba se mide en los lotes que tienen dos o más.
    const solo = clientes.length < 2;
    const max = solo ? null : clientes[0].precio, min = solo ? null : clientes[clientes.length - 1].precio;
    lotes.push({ key: c.key, lote: c.lote, partida: c.partida, item: c.item, familia: c.familia, producto: c.producto,
      env: c.env, envase: c.envase, verEnvase: c.verEnvase, ventana: c.ventana, partido: c.partido, d0: c.d0, d1: c.d1, loteD0: c.loteD0, loteD1: c.loteD1,
      q: cerrarSuma(e.tot.q), qP: cerrarSuma(e.tot.qP), imp: e.tot.imp, nP: e.tot.nP, promedio, min, max, dif: solo ? null : (max - min) / promedio * 100,
      clientes, sinPrecio, conElegido: clientes.some((x) => x.seguido) });
  }
  return { lotes, porCli };
}

// De quiénes se habla en pantalla: clientes o clusters, y qué se eligió en «Contra».
const may = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function quienDe(ctx) {
  const uno = ctx.unidadTxt ? ctx.unidadTxt(1) : 'cliente', varios = ctx.unidadTxt ? ctx.unidadTxt(2) : 'clientes';
  return { uno, varios, Uno: may(uno), Varios: may(varios), clusters: ctx.unidad === 'clusters',
    cluster: ctx.baseCluster ? ctx.baseCluster.nombre : null, restringida: !!ctx.baseRestringida,
    baseTxt: ctx.baseTxt || 'todos los demás' };
}
const QUIEN_CLIENTES = { uno: 'cliente', varios: 'clientes', Uno: 'Cliente', Varios: 'Clientes', clusters: false, cluster: null, restringida: false, baseTxt: 'todos los demás' };

const lote = {
  id: 'lote',
  titulo: 'Mismo lote, distinto cliente',
  corto: 'Mismo lote',
  grupo: 'precio',
  orden: 8,
  origen: 'Comparación de lote partido: la regla de comparabilidad del PACA del USDA (mismo producto, origen, calidad y fecha) y el «modelo emparejado» de los índices de precios del BLS, aplicados a la partida. El PACA pide rendir cada consignación por lote, y Fedefruta compara a las exportadoras sobre la misma fruta y la misma semana. Es la prueba más limpia de una auditoría de precios: misma mercadería, misma calidad, mismo momento.',
  pregunta: 'La misma partida, vendida a clientes distintos: ¿cuánto pagó cada uno?',
  comoSeLee: [
    'Cada renglón es **un lote**: la misma partida del mismo producto en el mismo envase, que se les vendió a dos clientes o más. Cada punto es lo que pagó uno de ellos.',
    'El punto va **a la derecha** si pagó más que el promedio del lote y **a la izquierda** si pagó menos; la línea gris va del que menos pagó al que más.',
    'Con «todo el lote», si las ventas con precio de un lote ocupan **más de 7 días**, se compara semana por semana: si no, ganaría el que compró cuando el mercado estaba más alto.',
    'En **Clientes**, cada barra compara lo que pagó cada uno con lo que pagaron **los demás por los mismos lotes, sin contarlo a él**: 100 = lo mismo; 105 = 5% más.',
    'Lo **sin precio todavía** cuenta en los bultos del lote y nunca en su precio.',
    'Una barra **hueca** no es para decidir: poca base (menos de 3 lotes o de 20 bultos comparados), más de la mitad de lo que llevó todavía sin precio, o una diferencia que puede ser casualidad.',
    'Un clic en un punto, en una barra o en un nombre de la tabla abre la ficha del cliente.',
    'Con **Comparar: Clusters**, cada punto y cada barra es un cluster, contra lo que pagaron por el mismo lote **los clientes que no están en él**: con «Contra: todos los demás clientes», todos los de afuera (también los de un cluster que se sacó arriba), y alcanza con elegir uno solo; con «Contra: sólo los clusters elegidos», sólo los de los otros clusters elegidos. Un lote cuenta si lo llevó también alguien de afuera del cluster: un cliente que está en dos clusters, solo, no alcanza. Si de los clusters que se miran uno solo llevó el lote, ese lote no tiene mínimo, máximo ni diferencia.',
    'Con **Comparar: Adentro de un cluster**, se comparan los clientes de ese cluster entre ellos; los demás no entran en la cuenta.',
  ],
  // «Contra» (V1166): sólo los elegidos, o sólo los del cluster X, se comparan entre ellos.
  usa: ['base'],
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'vista', t: 'Ver', tipo: 'seg', def: 'lotes', opciones: [{ v: 'lotes', t: 'Lote por lote' }, { v: 'clientes', t: 'Clientes' }] },
    { id: 'dentro', t: 'Comparar', tipo: 'seg', def: 'lote', opciones: DENTRO },
  ],

  analizar(ctx, op = {}) {
    const dentro = DENTRO.some((o) => o.v === op.dentro) ? op.dentro : 'lote';
    const vista = op.vista === 'clientes' ? 'clientes' : 'lotes';
    const porUnidades = ctx.unidad === 'clusters';
    const B = armarLotes(ctx, dentro);
    const pc = porCliente(ctx);
    const comparada = comparadaDe(ctx);

    // ── Lote por lote, y lo de cada unidad en sus lotes ──
    const { lotes, porCli } = compararLotes(ctx, B);
    // Primero los lotes de los clientes elegidos (son los que se están mirando), después los
    // de más bultos compartidos. Es sólo el orden del dibujo: las cuentas incluyen todos.
    lotes.sort((a, b) => (b.conElegido - a.conElegido) || (b.qP - a.qP) || cmp(a.key, b.key));

    // ── Cada cliente: su índice de lote ──
    // La casualidad de toda la cartera, medida sobre lo mismo que se sortea (lo de cada cliente
    // en cada lote, por semana): el piso del margen, como en comparables() de la base. Con
    // clusters, la de los clusters con el piso de la de los clientes (pisoDeClientes de la base:
    // con pocos clusters hay muy pocos grupos para medirla, y un cluster junta clientes que no
    // negocian juntos).
    // Con clusters y «Contra: todos», la de los clusters se mide sobre TODOS, también los sacados
    // arriba (V1168): siguen siendo parte de la cartera, y lo de cada uno contra los demás no depende
    // de cuáles se miran. Medida sólo sobre los elegidos, sacar un cluster movía el margen de los que
    // quedan y podía volver hueca una barra firme; con «Contra: todos», sacar uno no cambia nada de
    // lo de los demás. Con «Contra» restringido la base cambia con la elección: sobre los elegidos.
    const unidades = new Map([...porCli.values()].map((o) => [o.clave, [...o.porLote.values()]]));
    const deTodos = porUnidades && !ctx.baseRestringida && (ctx.sacados || []).length ? compararLotes(conTodos(ctx), B).porCli : porCli;
    let disp = dispersion([...deTodos.values()].map((o) => [...o.porLote.values()]));
    if (porUnidades && ctx.comoClientes) {
      const deClientes = compararLotes(ctx.comoClientes(), B).porCli;
      disp = pisoDeClientes(disp, dispersion([...deClientes.values()].map((o) => [...o.porLote.values()])));
    }
    const clientes = [];
    for (const o of porCli.values()) {
      const s = pc.get(o.clave) || { q: 0, qP: 0, qSin: 0, cobPrecio: 0 };
      const porLoteCli = unidades.get(o.clave);
      const x = {
        clave: o.clave, nombre: o.nombre, seguido: o.seguido, pagado: o.pagado, aRef: o.aRef, qComp: cerrarSuma(o.qComp),
        nLotes: porLoteCli.length, comparaciones: o.comparaciones,
        q: s.q, qP: s.qP, qSin: s.qSin, cobPrecio: s.cobPrecio,
        indice: aRedondo(o.pagado / o.aRef * 100), plata: aRedondo(o.pagado - o.aRef, o.aRef),
        cobertura: s.qP > 0 ? o.qComp / s.qP : 0,
        ic: margenIndice(porLoteCli, { semilla: hashTexto(o.clave), sigma: disp }),
      };
      if (s.nClientes != null) x.nClientes = s.nClientes;
      x.pocaBase = x.qComp < MIN_BULTOS_COMPARABLES || x.nLotes < MIN_CELDAS;
      x.provisorio = x.cobPrecio < COBERTURA_MINIMA;
      x.firme = !!(x.ic && (x.ic.lo > 100 || x.ic.hi < 100));
      x.solido = !x.pocaBase && x.firme && !x.provisorio;
      clientes.push(x);
    }
    clientes.sort((a, b) => (b.indice - a.indice) || cmp(a.clave, b.clave));

    // ── Los que no se pueden comparar, con su motivo ──
    // Por lote: los clientes con precio que están en la base, las unidades que se comparan entre
    // ellos, y cuáles tienen «otros» (algún cliente con precio que no es de ella). Con clientes,
    // un lote tiene otros si lo llevaron dos clientes o más; con clusters, si lo llevaron clientes
    // de por lo menos dos clusters DISTINTOS: un lote que llevó un solo cliente que está en dos
    // clusters no tiene con quién compararse.
    // Un lote cuenta «con precio» si lo llevó con precio alguien de LO QUE SE MIRA (V1168): con
    // «Contra: todos», el que llevaron sólo clientes de clusters sacados arriba (o sueltos, con «Sin
    // cluster» sacado) no es de ningún cluster que se ve; contarlo inflaba «X de N lotes con precio»
    // y lo daba por «llevado por un mismo cluster». Con clientes, y con clusters cuando se miran todos
    // o con «Contra» restringido, todo cliente con precio en la base es de alguna unidad: no cambia.
    const enBase = ctx.enBase || (() => true);
    const unidadesDe = ctx.unidadesDe || ((k) => [k]);
    const miembros = ctx.miembros || ((k) => new Set([k]));
    const compartio = new Set(), conPartida = new Set();
    let lotesConPrecio = 0, lotesVarios = 0, lotesPartidos = 0;
    for (const L of B.porLote.values()) {
      const ks = [...L.cliP].filter((k) => enBase(k));
      if (!ks.length) continue;
      const us = new Set();
      for (const k of ks) for (const u of unidadesDe(k)) if (comparada(u)) us.add(u);
      if (!us.size) continue;
      lotesConPrecio++;
      let varios = false;
      for (const u of us) {
        conPartida.add(u);
        const m = miembros(u);
        if (ks.some((k) => !m.has(k))) { compartio.add(u); varios = true; }
      }
      if (varios) { lotesVarios++; if (L.partido) lotesPartidos++; }
    }
    const afuera = [];
    let noComparados = 0;
    for (const s of pc.values()) {
      if (!comparada(s.clave)) { noComparados++; continue; }
      if (porCli.has(s.clave)) continue;
      let motivo;
      if (!(s.qP > 0)) motivo = s.qRaro > 0 && !(s.qSin > 0) ? 'su precio quedó afuera por raro' : 'todo sin precio todavía';
      else if (!conPartida.has(s.clave)) motivo = 'sin número de partida';
      // Con «todo el lote», compartir y no compararse sólo pasa en un lote partido por semana.
      // («compartido», en las fichas de arriba, es comparado: acá no se usa la palabra).
      else if (compartio.has(s.clave)) motivo = 'otros llevaron sus lotes, pero no ' + (DENTRO_TXT[dentro] || 'en la misma semana');
      // «nadie más», «ningún otro elegido», «ningún otro del cluster «X»», «nadie de afuera del cluster»...
      else motivo = (ctx.ningunOtroTxt || 'nadie más') + ' llevó sus lotes con precio';
      afuera.push({ clave: s.clave, nombre: s.nombre, q: s.q, qP: s.qP, qSin: s.qSin, motivo });
    }
    afuera.sort((a, b) => (b.q - a.q) || cmp(a.clave, b.clave));

    // ── El resumen ──
    const lotesCompartidos = new Set(lotes.map((l) => l.lote)).size;
    const comparadas = [...pc.values()].filter((s) => comparada(s.clave));
    // Los bultos con precio que se podrían comparar. Con clusters, de los renglones (un cliente de
    // dos clusters no se cuenta dos veces); con clientes, lo de cada uno.
    // Los dos totales de la cobertura son de LO QUE SE MIRA (V1168): el cliente en la base que suma a
    // algún cluster que se ve (ctx.enUnidad). Con «Contra: todos», el de un cluster sacado sigue en el
    // lote (cuenta en su promedio y entre los demás de cada uno), pero sus bultos no son de lo que se
    // mira: contarlos hacía decir «sólo el 6% de los bultos se puede poner cara a cara» por haber
    // sacado un cluster grande. Con clientes, y con clusters cuando se miran todos o con «Contra»
    // restringido, ctx.enUnidad es verdad para todo cliente de la base: lo de siempre.
    const enUnidad = ctx.enUnidad || (() => true);
    const deLoMirado = (k) => enBase(k) && enUnidad(k);
    const qPTotal = porUnidades ? sumar(ctx.filas, (r) => (r.conPrecio && deLoMirado(r.clave) ? r.q : 0)) : sumar(comparadas, (s) => s.qP);
    // Los bultos con precio de los lotes que se comparan: cada CLIENTE una vez (el total del lote, sin
    // los clientes que no son de lo que se mira).
    const qPComp = sumar(lotes, (l) => sumar([...B.celdas.get(l.key).cli], ([k, x]) => (x.qP > 0 && deLoMirado(k) ? x.qP : 0)));
    // El que más plata pagó de menos por la misma fruta. Primero entre los que tienen base
    // (3 lotes y 20 bultos o más): una ficha de arriba es para decidir, y con dos lotes no se
    // decide. Si ninguno con base pagó de menos, el que haya, marcado «poca base».
    let peor = null;
    for (const conBase of [true, false]) {
      for (const x of clientes) {
        if (conBase && x.pocaBase) continue;
        if (x.plata < 0 && (!peor || x.plata < peor.plata)) peor = x;
      }
      if (peor) break;
    }

    const q = quienDe(ctx);
    const conPrecioComp = comparadas.filter((s) => s.qP > 0).length;
    // Lo que se sacó arriba (V1168): con clusters, los que podían mirarse y no se eligieron. Decide si
    // el consejo es «elegí más arriba» (hay de dónde) o no.
    const sacados = porUnidades ? (ctx.sacados || []).length : 0;
    const UN_TEXTO = 'Para comparar por clusters hacen falta al menos dos clusters con remitos con precio en lo que se está mirando.';
    // Los renglones de lo que se mira (V1168): con «Contra: todos», los de los clusters sacados siguen
    // en ctx.filas (son «los demás» de cada lote), pero no son de lo que se mira: «ninguno de los N
    // renglones trae la partida» y la nota de los bultos sin partida contaban también los suyos. Con
    // clientes, y con clusters cuando no se sacó ninguno, son todos los renglones: lo de siempre.
    const filasMir = porUnidades ? ctx.filas.filter((r) => deLoMirado(r.clave)) : ctx.filas;
    const sinPMir = !porUnidades ? B.sinPartida : cerrarSumas(filasMir.reduce((s, r) => {
      if (sinPartida(r.partida)) { s.filas++; s.q += r.q; if (r.conPrecio) s.qP += r.q; }
      return s;
    }, { filas: 0, q: 0, qP: 0 }));
    const uno = (ctx.unidades || []).length === 1;
    const deEllos = uno ? 'del cluster elegido' : 'de los clusters elegidos';
    // Con clusters y «Contra: todos», UN cluster alcanza: se compara contra los clientes de afuera de él
    // (V1168: también los de un cluster sacado arriba, que siguen en la base). Lo que no puede faltar es
    // alguien de afuera con precio. Hasta la V1167 todos los clusters eran unidades y uno solo con
    // precio quería decir que no había nadie afuera; desde que entran sólo los elegidos, ya no.
    let sinAfuera = null;
    if (q.clusters && !q.restringida && conPrecioComp === 1) {
      const u = comparadas.find((s) => s.qP > 0);
      const m = miembros(u.clave);
      if (!ctx.filas.some((r) => r.conPrecio && enBase(r.clave) && !m.has(r.clave))) sinAfuera = u;
    }
    let vacio = null;
    if (!ctx.filas.length) {
      vacio = { titulo: 'No hay remitos para mirar', texto: 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.' };
    } else if (filasMir.length && sinPMir.filas === filasMir.length) {
      vacio = { titulo: 'Los remitos no traen número de partida',
        texto: 'Ninguno de los ' + fmtNum(filasMir.length) + ' renglones' + (sacados ? ' de los clientes ' + deEllos : '') + ' trae la partida, así que no se puede saber qué fruta salió del mismo lote. Las otras herramientas comparan el mismo producto en la misma semana.' };
    } else if (q.restringida && conPrecioComp < 2) {
      // Con «Contra» restringido (sólo los elegidos, o «Adentro de un cluster») se comparan entre ellos:
      // hacen falta dos. Con clusters, si se sacó alguno arriba, se dice de dónde salir: elegir más, o
      // comparar contra todos (ahí un cluster solo va contra los de afuera). Si están todos elegidos,
      // elegir no ayuda: hay uno solo con precio.
      vacio = q.cluster
        ? { titulo: 'Hace falta más de un cliente', texto: 'El cluster «' + q.cluster + '» necesita al menos dos clientes con remitos con precio en lo que se está mirando para compararlos entre sí.' }
        : q.clusters
          ? { titulo: 'Hace falta más de un cluster', texto: sacados
            ? 'Con «Contra: sólo los clusters elegidos» se comparan los clusters elegidos entre ellos, y hacen falta al menos dos con remitos con precio en lo que se está mirando. '
              // Con dos o más elegidos y ninguno con precio, hacen falta dos más con precio: «otros clusters».
              + ((ctx.unidades || []).length < 2 ? 'Elegí arriba al menos dos clusters' : conPrecioComp ? 'Elegí arriba otro cluster' : 'Elegí arriba otros clusters')
              // Sin ninguno con precio, comparar contra todos no lo arregla.
              + (conPrecioComp ? ', o compará contra todos los demás.' : ', o probá con otras fechas.')
            : UN_TEXTO }
          : { titulo: 'Hace falta más de un cliente', texto: 'Con «Contra: sólo los elegidos» se comparan sólo los clientes elegidos, y hacen falta al menos dos con remitos con precio en lo que se está mirando: elegí arriba al menos dos.' };
    } else if (sinAfuera) {
      // Un solo cluster con precio y nadie de afuera con precio. Sin nada sacado arriba es que hay un
      // solo cluster con remitos con precio (lo de siempre). Con clusters sacados, los de afuera no
      // tienen remitos con precio en lo que se mira: elegirlos arriba no cambiaría nada.
      vacio = sacados
        ? { titulo: 'Nadie de afuera del cluster tiene remitos con precio',
          texto: 'En lo que se está mirando, sólo los clientes de «' + sinAfuera.nombre + '» tienen remitos con precio: no hay nadie de afuera del cluster contra quién compararlo. Probá con otras fechas u otra familia.' }
        : { titulo: 'Hace falta más de un cluster', texto: UN_TEXTO };
    } else if (!lotesConPrecio) {
      if (!porUnidades) {
        vacio = { titulo: 'Todavía no hay precios',
          texto: 'Los ' + fmtNum(sumar(ctx.filas, (r) => r.q)) + ' bultos remitidos están sin precio todavía (consignación sin liquidar). Cuando se liquiden, se van a poder comparar.' };
      } else {
        // Con clusters, lo de los clusters que se miran (V1168: con «Contra: todos», los renglones de
        // los sacados también están en ctx.filas, y pueden tener precio y partida).
        const qMir = sumar(filasMir, (r) => r.q);
        const qPMir = sumar(filasMir, (r) => (r.conPrecio ? r.q : 0));
        vacio = !qMir
          ? { titulo: uno ? 'El cluster elegido no tiene remitos' : 'Los clusters elegidos no tienen remitos',
            texto: 'Ningún cliente ' + deEllos + ' tiene remitos en lo que se está mirando. Elegí arriba otro cluster, o probá con otras fechas.' }
          : qPMir > 0
            ? { titulo: 'Los remitos con precio no traen número de partida',
              texto: 'Los ' + fmtNum(qPMir) + ' bultos con precio de los clientes ' + deEllos + ' no traen la partida, así que no se puede saber qué fruta salió del mismo lote. Las otras herramientas comparan el mismo producto en la misma semana.' }
            : { titulo: 'Todavía no hay precios',
              texto: 'Los ' + fmtNum(qMir) + ' bultos ' + (sacados ? 'que remitieron los clientes ' + deEllos : 'remitidos') + ' están sin precio todavía (consignación sin liquidar). Cuando se liquiden, se van a poder comparar.' };
      }
    } else if (!lotes.length) {
      vacio = lotesVarios && dentro !== 'lote'
        ? { titulo: 'Ningún lote se vendió a dos ' + q.varios + ' ' + DENTRO_TXT[dentro],
          texto: losLlevaron(lotesVarios, q) + ', pero no ' + DENTRO_TXT[dentro] + '. Probá con «todo el lote».' }
        : lotesVarios
          ? { titulo: 'Ningún lote se vendió a dos ' + q.varios + ' en la misma semana',
            texto: losLlevaron(lotesVarios, q) + ', pero ' + (lotesVarios === 1 ? 'se vendió' : 'se vendieron') + ' a lo largo de más de 7 días y nunca a dos en la misma semana: para entonces la fruta y el mercado ya no eran los mismos. Las otras herramientas comparan el mismo producto en la misma semana.' }
          // Con clusters y «Contra: todos», un lote se compara si lo llevó alguien de afuera del cluster
          // (V1168: puede ser de un cluster sacado arriba, o el único cluster que se mira contra el resto);
          // «clusters distintos» se leía como «elegí otro», y no hace falta.
          : q.clusters
            ? { titulo: q.restringida ? 'Ningún lote lo llevaron clusters distintos' : 'Nadie de afuera del cluster llevó los mismos lotes',
              texto: (lotesConPrecio === 1 ? 'Hay 1 lote con precio y lo llevaron clientes de un mismo cluster' : 'Hay ' + fmtNum(lotesConPrecio) + ' lotes con precio y cada uno lo llevaron clientes de un mismo cluster')
                + ': no hay con quién ponerlo cara a cara. Un cliente que está en dos clusters no alcanza: la fruta es la de un solo cliente.' }
            : { titulo: 'Cada partida se vendió a un solo cliente' + (q.restringida ? ' de ' + q.baseTxt : ''),
              texto: (lotesConPrecio === 1 ? 'Hay 1 lote con precio y lo llevó un solo cliente' : 'Hay ' + fmtNum(lotesConPrecio) + ' lotes con precio y cada uno lo llevó un solo cliente') + ': no hay con quién ponerlo cara a cara. Para comparar clientes entre sí, usá la matriz o el ranking de precio, que comparan el mismo producto en la misma semana.' };
    }

    return {
      dentro, vista, vacio, lotes, clientes, afuera,
      peor: peor ? peor.clave : null,
      dispersion: disp,
      quien: q,
      resumen: {
        lotesConPrecio, lotesVarios, lotesPartidos, lotesCompartidos, comparaciones: lotes.length,
        sinPartida: sinPMir, qPTotal, qPComp, cobertura: qPTotal > 0 ? aRedondo(qPComp / qPTotal) : 0,
        difTipica: mediana(lotes.map((l) => l.dif)),
        clientesConPrecio: conPrecioComp,
        clientesComp: clientes.length,
        noComparados,
      },
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const kpis = armarKpis(d);
    const tabla = armarTabla(d, W);
    const notas = armarNotas(d);
    if (d.vacio) {
      if (!d.resumen.lotesConPrecio) return sinDatos(d.vacio.titulo, d.vacio.texto);
      return resultado({ vacio: d.vacio, kpis, tabla, notas });
    }
    const g = d.vista === 'clientes' ? dibujarClientes(d, W) : dibujarLotes(d, W);
    const avisos = [];
    const r = d.resumen;
    const q = d.quien || QUIEN_CLIENTES;
    if (r.cobertura < 0.2) {
      avisos.push('Sólo el **' + fmtPct(r.cobertura * 100) + ' de los bultos con precio** se puede poner cara a cara con otro ' + q.uno + ' del mismo lote: esta comparación alcanza a una parte chica de las ventas. Para el resto, la matriz y el ranking de precio comparan el mismo producto en la misma semana.');
    }
    if (d.vista === 'clientes') {
      // Las barras que se DIBUJAN (con más de 30 clientes, no todos): «la mitad de las barras»
      // tiene que ser de las que se ven.
      const dib = new Set(g.dibujados);
      const barras = d.clientes.filter((c) => dib.has(c.clave));
      const dudosos = barras.filter((c) => !c.solido).length;
      if (dudosos > barras.length / 2) avisos.push('Más de la mitad de las barras son **huecas** (pocos lotes compartidos, mucho todavía sin precio o una diferencia que puede ser casualidad). Con más fechas la comparación se afirma.');
    }
    // Con «Contra» restringido, los que no se eligieron no se comparan: se cuentan acá (no van a
    // «Sin comparar» con un motivo que no es). Es de los CLIENTES (los elegidos y «Adentro de un
    // cluster»): con clusters, desde la V1168 entran sólo los elegidos y no queda ninguno sin elegir;
    // con clusters sacados, la base restringida la avisa el registro para todas (ctx.avisoBase).
    if (r.noComparados > 0) {
      avisos.push('Se compara sólo entre ' + q.baseTxt + ': ' + plural(r.noComparados, 'otro ' + q.uno, 'otros ' + q.varios) + ' con remitos no '
        + (r.noComparados === 1 ? 'entra' : 'entran') + ' en la cuenta.');
    }
    return resultado({
      svg: g.svg, alto: g.alto, kpis, tabla, avisos, notas: g.notas.concat(notas), leyenda: g.leyenda,
      datos: { vista: d.vista, dibujados: g.dibujados, escala: g.escala },
    });
  },
};

// ── LOTE POR LOTE: un renglón por lote, un punto por cliente ────────────────────────
function dibujarLotes(d, W) {
  const q = d.quien || QUIEN_CLIENTES;
  const filas = d.lotes.slice(0, MAX_LOTES_GRAFICO);
  // Angosto (un teléfono): el rótulo va arriba de los puntos, a todo el ancho.
  const angosto = W < 560;
  const LW = angosto ? 0 : Math.round(Math.max(190, Math.min(400, W * 0.34)));
  const RH = angosto ? 46 : 36;
  const X0 = angosto ? 16 : LW + 16, X1 = W - 20;
  const marcasArriba = filas.length > 12;      // en un gráfico alto, las marcas también arriba
  const Y0 = marcasArriba ? 44 : 30;
  const Y1 = Y0 + filas.length * RH;
  const corte = d.lotes.length - filas.length;
  const H = Y1 + 46 + (corte > 0 ? 20 : 0);

  // La escala es simétrica: el cero (el promedio del lote) siempre en el medio.
  let maxAbs = 0;
  for (const l of filas) for (const c of l.clientes) maxAbs = Math.max(maxAbs, Math.abs(c.pos));
  const m = [5, 10, 15, 20, 25, 30, 40, 50].find((t) => t >= maxAbs * 1.1) || 50;
  const sx = escalaLineal(-m, m, X0, X1);
  const xDe = (v) => sx(Math.max(-m, Math.min(m, v)));
  const ticks = ticksLindos(-m, m, angosto ? 4 : W >= 1100 ? 8 : 6);
  const fmtX = (v) => (Math.abs(v) < 1e-9 ? '0%' : fmtPct(v, 0, true));

  let s = '';
  filas.forEach((l, i) => {
    if (i % 2) s += '<rect x="0" y="' + (Y0 + i * RH) + '" width="' + W + '" height="' + RH + '" fill="' + COLOR.cuadrante + '"/>';
  });
  s += ejeX(sx, { y: Y1, y0: Y0, ticks, fmt: fmtX,
    titulo: angosto ? 'Contra el promedio de su lote' : 'Cuánto pagó cada ' + q.uno + ' contra el promedio de su lote' });
  if (marcasArriba) {
    for (const t of ticks) if (Math.abs(t) > 1e-9) s += texto(sx(t), Y0 - 8, fmtX(t), { tam: 11, color: COLOR.tinta2, ancla: 'middle' });
  }
  s += refVertical(sx(0), 20, Y1, 'Promedio del lote = 0%', X0, X1);

  let hayIguales = false, hayLinea = false;
  const nombrados = new Set(d.peor ? [d.peor] : []);
  filas.forEach((l, i) => {
    const top = Y0 + i * RH;
    const yc = angosto ? top + 31 : top + RH / 2;
    // El globito del lote vive en todo el renglón; el de cada cliente, en su punto (encima).
    s += '<g data-tip="' + escTip(tipLote(l)) + '"><rect x="0" y="' + top + '" width="' + W + '" height="' + RH + '" fill="transparent"/></g>';
    const fechas = fechasTxt(l.d0, l.d1);
    const ocupados = [];
    if (angosto) {
      // Con halo: la línea cortada del promedio le pasa por debajo y no tiene que tacharlo.
      s += texto(X0, top + 14, cortarTexto(l.partida + ' · ' + fechas + ' · ' + productoTxt(l), W - X0 - 8), { tam: 11, color: COLOR.tinta, halo: true });
      ocupados.push({ x: 0, y: top, w: W, h: 18 });
    } else {
      s += texto(6, yc - 3, cortarTexto(l.partida + ' · ' + fechas, LW - 8, 11.5), { tam: 11.5, color: COLOR.tinta, peso: 600 });
      s += texto(6, yc + 12, cortarTexto(productoTxt(l), LW - 8), { tam: 11, color: COLOR.tinta2 });
    }
    // La línea del que menos pagó al que más (con un solo cluster de los que se miran no hay: ver
    // compararLotes).
    if (l.clientes.length > 1) {
      const xa = xDe(l.clientes[l.clientes.length - 1].pos), xb = xDe(l.clientes[0].pos);
      s += '<line x1="' + n1(xa) + '" x2="' + n1(xb) + '" y1="' + n1(yc) + '" y2="' + n1(yc) + '" stroke="' + COLOR.neutro
        + '" stroke-width="2" stroke-linecap="round"/>';
      hayLinea = true;
    }
    // Los puntos: los grandes abajo, los chicos encima, y los elegidos arriba de todo.
    const orden = l.clientes.slice().sort((a, b) => (a.seguido - b.seguido) || (b.qP - a.qP) || cmp(a.clave, b.clave));
    const puntos = [];
    for (const c of orden) {
      const x = xDe(c.pos);
      const color = c.pos > 0.05 ? COLOR.mas : c.pos < -0.05 ? COLOR.menos : COLOR.neutro;
      if (color === COLOR.neutro) hayIguales = true;
      s += punto(x, yc, { r: 5, color, tip: tipPunto(c, l, q), clave: c.clave });
      if (Math.abs(c.pos) > m) s += texto(c.pos > 0 ? x + 9 : x - 9, yc + 4, c.pos > 0 ? '▶' : '◀', { tam: 9, color: COLOR.tinta2, ancla: c.pos > 0 ? 'start' : 'end' });
      puntos.push({ x, y: yc, clave: c.clave });
    }
    // Con nombre: los elegidos y el que más paga de menos (el de la ficha de arriba).
    const ultimo = l.clientes[l.clientes.length - 1].clave, primero = l.clientes[0].clave;
    const cand = orden.filter((c) => c.seguido || nombrados.has(c.clave)).reverse()
      .map((c) => ({ x: xDe(c.pos), y: yc, clave: c.clave, textos: [cortarTexto(c.nombre, 120), cortarTexto(c.nombre, 66)],
        lado: c.clave === primero && c.clave !== ultimo ? 'der' : c.clave === ultimo && c.clave !== primero ? 'izq' : 'aire' }));
    const fondo = i % 2 ? COLOR.cuadrante : COLOR.fondo;
    for (const e of etiquetasFila(cand, { x0: angosto ? 2 : X0 - 10, x1: W - 2 }, puntos, ocupados)) {
      s += '<rect x="' + n1(e.caja.x) + '" y="' + n1(e.caja.y) + '" width="' + n1(e.caja.w) + '" height="' + n1(e.caja.h) + '" rx="2" fill="' + fondo + '"/>'
        + texto(e.x, e.y, e.texto, { tam: 11, color: COLOR.tinta, ancla: e.ancla, clase: 'cpr-lbl-pt' });
    }
  });
  if (corte > 0) s += texto(angosto ? X0 : 6, Y1 + 60, 'y ' + plural(corte, 'lote', 'lotes') + ' más en la tabla', { tam: 11, color: COLOR.tinta2 });

  const svg = svgDoc({ ancho: W, alto: H, titulo: 'Mismo lote, distinto cliente: ' + plural(filas.length, 'lote', 'lotes'),
    desc: 'Cada renglón es un lote vendido a dos ' + q.varios + ' o más; cada punto es lo que pagó uno de ellos contra el promedio del lote.', cuerpo: s });
  const notas = [];
  if (corte > 0) {
    notas.push('Se dibujan los ' + filas.length + ' lotes con más bultos compartidos'
      + (filas.some((l) => l.conElegido) ? ', empezando por los que llevó algún ' + q.uno + ' elegido' : '')
      + '; y ' + plural(corte, 'lote', 'lotes') + ' más en la tabla.');
  }
  const leyenda = [
    { color: COLOR.mas, t: 'Pagó más que el promedio del lote' },
    { color: COLOR.menos, t: 'Pagó menos' },
  ];
  if (hayIguales) leyenda.push({ color: COLOR.neutro, t: 'Igual al promedio' });
  if (hayLinea) leyenda.push({ color: COLOR.neutro, linea: 'solida', t: 'Del que menos pagó al que más' });
  return { svg, alto: H, notas, leyenda, dibujados: filas.map((l) => l.key), escala: m };
}

// ── CLIENTES: el índice de lote de cada uno, en barras desde 100 ────────────────────
function dibujarClientes(d, W) {
  const q = d.quien || QUIEN_CLIENTES;
  let lista = d.clientes;
  if (lista.length > MAX_CLIENTES_GRAFICO) {
    // Si no entran todos: los elegidos siempre, y después los de más bultos comparados.
    const prio = lista.slice().sort((a, b) => (b.seguido - a.seguido) || (b.qComp - a.qComp) || cmp(a.clave, b.clave));
    const quedan = new Set(prio.slice(0, MAX_CLIENTES_GRAFICO).map((c) => c.clave));
    lista = lista.filter((c) => quedan.has(c.clave));
  }
  const corte = d.clientes.length - lista.length;
  const LW = Math.round(Math.max(110, Math.min(300, W * 0.28)));
  const conLotes = W >= 560;                  // la columna «N lotes», si hay lugar
  const RH = 28, BAR = 16;
  const X0 = LW + 10, X1 = W - (conLotes ? 74 : 14);
  const Y0 = 30, Y1 = Y0 + lista.length * RH;
  const H = Y1 + 46 + (corte > 0 ? 20 : 0);

  // La escala incluye el 100 y deja lugar para el número en la punta de cada barra.
  let lo = Math.min(100, ...lista.map((c) => c.indice)), hi = Math.max(100, ...lista.map((c) => c.indice));
  lo = Math.max(lo, 40); hi = Math.min(hi, 200);
  if (hi - lo < 6) { lo = Math.min(lo, 97); hi = Math.max(hi, 103); }
  const k = (hi - lo) / Math.max(40, X1 - X0 - 88);
  const sx = escalaLineal(lo - 44 * k, hi + 44 * k, X0, X1);
  const xDe = (v) => sx(Math.max(lo, Math.min(hi, v)));

  let s = '';
  s += ejeX(sx, { y: Y1, y0: Y0, ticks: sx.ticks(W < 560 ? 4 : 7), fmt: (v) => fmtNum(v),
    titulo: W < 560 ? '100 = lo que pagaron los demás' : 'Precio en los mismos lotes (100 = lo que pagaron los demás)' });
  s += refVertical(sx(100), 20, Y1, 'Los demás = 100', X0, X1);
  lista.forEach((c, i) => {
    const top = Y0 + i * RH, yc = top + RH / 2;
    const color = c.indice >= 100 ? COLOR.mas : COLOR.menos;
    const tip = tipCli(c);
    s += '<g class="cpr-m" data-tip="' + escTip(tip) + '" data-clave="' + esc(c.clave) + '">'
      + texto(LW, yc + 4, cortarTexto(c.nombre, (LW - 6) / (c.seguido ? NEGRITA : 1)), { tam: 11, color: COLOR.tinta, ancla: 'end', peso: c.seguido ? 700 : 400 })
      + '<rect x="0" y="' + top + '" width="' + (LW + 4) + '" height="' + RH + '" fill="transparent"/></g>';
    s += barraH(sx(100), xDe(c.indice), yc - BAR / 2, BAR, { color, tip, clave: c.clave, hueco: !c.solido });
    const xt = xDe(c.indice);
    s += texto(c.indice >= 100 ? xt + 5 : xt - 5, yc + 4, (c.indice < lo ? '◂ ' : '') + fmtIndice(c.indice) + (c.indice > hi ? ' ▸' : ''),
      { tam: 11, color: COLOR.tinta, ancla: c.indice >= 100 ? 'start' : 'end', halo: true });
    if (conLotes) s += texto(W - 6, yc + 4, plural(c.nLotes, 'lote', 'lotes'), { tam: 10.5, color: COLOR.tinta2, ancla: 'end' });
  });
  if (corte > 0) s += texto(6, Y1 + 60, 'y ' + plural(corte, q.uno, q.varios) + ' más en la tabla', { tam: 11, color: COLOR.tinta2 });

  const svg = svgDoc({ ancho: W, alto: H, titulo: 'Índice de lote de ' + plural(lista.length, q.uno, q.varios),
    desc: 'Cada barra es un ' + q.uno + ': lo que pagó contra lo que pagaron los demás por los mismos lotes. 100 = lo mismo.', cuerpo: s });
  const notas = [];
  if (corte > 0) notas.push('Se dibujan los ' + lista.length + ' ' + q.varios + ' con más bultos comparados (los elegidos, siempre); y ' + plural(corte, q.uno, q.varios) + ' más en la tabla.');
  return {
    svg, alto: H, notas, dibujados: lista.map((c) => c.clave), escala: [lo, hi],
    leyenda: [
      { color: COLOR.mas, t: 'Paga más que los demás por los mismos lotes' },
      { color: COLOR.menos, t: 'Paga menos' },
      { color: COLOR.tinta2, hueco: true, t: 'Hueca: poca base, mucho sin precio o puede ser casualidad' },
    ],
  };
}

// ── LAS FICHAS DE ARRIBA ────────────────────────────────────────────────────────────
function armarKpis(d) {
  const r = d.resumen;
  const q = d.quien || QUIEN_CLIENTES;
  const peor = d.peor ? d.clientes.find((c) => c.clave === d.peor) : null;
  return [
    kpi('Lotes compartidos', fmtNum(r.lotesCompartidos), 'de ' + plural(r.lotesConPrecio, 'lote', 'lotes') + ' con precio'
      + (d.dentro === 'lote' ? '' : ' (' + DENTRO_TXT[d.dentro] + ')')),
    // Sin diferencia típica habiendo lotes comparados: en cada uno hay un solo cluster de los que se
    // miran, contra clientes de afuera (V1168; ver compararLotes). Se dice, en vez de un 0% que no es.
    kpi('Diferencia dentro de un lote', r.difTipica == null ? '—' : fmtPct(r.difTipica, 1),
      r.difTipica == null && d.lotes.length ? 'en ningún lote hay dos de los ' + q.varios + ' que se miran'
        : 'típica (la mediana) entre el que más y el que menos pagó la misma fruta'),
    kpi(q.Varios + ' con lotes compartidos', fmtNum(r.clientesComp), 'de ' + fmtNum(r.clientesConPrecio) + ' con precio'),
    peor
      ? kpi('El que más paga de menos', corto(peor.nombre, 24), 'pagó ' + fmtPlata(-peor.plata) + ' menos que los demás por la misma fruta, en '
        + plural(peor.nLotes, 'lote', 'lotes') + (peor.pocaBase ? ' (poca base)' : peor.provisorio ? ' (provisorio)' : !peor.firme ? ' (puede ser casualidad)' : ''), 'menos')
      : kpi('El que más paga de menos', 'Nadie', 'ningún ' + q.uno + ' pagó menos que los demás por el mismo lote'),
  ];
}

// ── LAS NOTAS ───────────────────────────────────────────────────────────────────────
function armarNotas(d) {
  const r = d.resumen;
  const q = d.quien || QUIEN_CLIENTES;
  const n = [];
  if (d.lotes.length) {
    n.push('**Por qué es la comparación más limpia:** el mismo lote es la misma fruta (misma calidad, mismo calibre, mismo origen), así que la diferencia de precio es el cliente y no la mercadería.');
    n.push('**Ojo:** si a un cliente se le mandó lo mejor del lote, o lo que sobró, la diferencia también es la fruta. Los lotes con mucha diferencia vale la pena mirarlos uno por uno.');
  }
  // Los lotes que llevaron varios clientes y no se pudieron poner cara a cara. Con «todo el
  // lote» son siempre lotes partidos por semana (uno que entra en 7 días se compara entero).
  const varios = r.lotesVarios - r.lotesCompartidos;
  if (d.dentro === 'lote' && r.lotesPartidos > 0) {
    const uno = r.lotesPartidos === 1;
    n.push('**' + plural(r.lotesPartidos, 'lote', 'lotes') + '** con dos ' + q.varios + ' o más ' + (uno ? 'se vendió' : 'se vendieron')
      + ' a lo largo de más de 7 días: ' + (uno ? 'se compara' : 'se comparan') + ' semana por semana, para que no gane el que compró cuando el mercado estaba más alto.'
      + (varios <= 0 ? ''
        : varios >= r.lotesPartidos ? (uno ? ' No tuvo dos ' + q.varios + ' con precio en la misma semana: queda sin comparar.' : ' Ninguno tuvo dos ' + q.varios + ' con precio en la misma semana: quedan sin comparar.')
          : ' ' + fmtNum(varios) + (varios === 1 ? ' de ellos no tuvo dos ' + q.varios + ' con precio en la misma semana: queda sin comparar.' : ' de ellos no tuvieron dos ' + q.varios + ' con precio en la misma semana: quedan sin comparar.')));
  } else if (varios > 0) {
    n.push((varios === 1 ? 'Otro lote lo llevaron' : 'Otros ' + fmtNum(varios) + ' lotes los llevaron') + ' dos ' + q.varios + ' o más, pero no ' + DENTRO_TXT[d.dentro] + ': no se ponen cara a cara.');
  }
  const solos = r.lotesConPrecio - r.lotesVarios;
  if (solos > 0 && d.lotes.length) {
    // Con clusters: un lote que llevaron sólo clientes de un mismo cluster (uno que está en dos
    // clusters no alcanza: la fruta es la de un solo cliente).
    if (q.clusters) {
      n.push(solos === 1 ? '1 lote con precio lo llevaron sólo clientes de un mismo cluster: no hay con quién compararlo.'
        : fmtNum(solos) + ' lotes con precio los llevaron sólo clientes de un mismo cluster: no hay con quién compararlos.');
    } else {
      n.push(solos === 1 ? '1 lote con precio fue a un solo cliente: no hay con quién compararlo.'
        : fmtNum(solos) + ' lotes con precio fueron a un solo cliente cada uno: no hay con quién compararlos.');
    }
  }
  if (r.sinPartida.q > 0) n.push(plural(r.sinPartida.q, 'bulto vino', 'bultos vinieron') + ' sin número de partida: no entran acá (sí en las otras herramientas).');
  return n;
}

// ── LA TABLA: por lote y por cliente ────────────────────────────────────────────────
// Cada cliente de cada lote es un renglón «nombre ... +4,7%» con el nombre cortado con «…» si
// no entra. Esos estilos van UNA vez, en un <style> al principio de la tabla, y no repetidos en
// cada cliente: la tabla viaja en cada pedido y así pesa la mitad. Las clases llevan el prefijo
// de esta herramienta para no tocar nada más de la pantalla.
// En un teléfono (la tabla con menos de 560 px, TABLA_ANGOSTA) no entran siete columnas: los
// números quedaban en «$ …». Ahí se sacan las de apoyo —bultos, mínimo y máximo de cada lote;
// lotes, bultos y margen de cada cliente— con la marca `chica: false` de tablaHtml (la de la
// base, la misma que usan las demás herramientas), y las que quedan se ensanchan.
const ESTILOS_TABLA = '<style>.cpr-lote-c{display:flex;gap:6px}.cpr-lote-c>a,.cpr-lote-c>span,.cpr-lote-p{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
  + '.cpr-lote-s{color:#94a3b8}.cpr-lote-p{display:block;color:#64748b}.cpr-lote-l{white-space:normal}'
  + '</style>';
const linkCli = (clave, nombre) => '<a class="cpr-at-cli" data-clave="' + esc(clave) + '">' + esc(nombre) + '</a>';

// La partida, las fechas y el producto van juntos en la columna «Lote», como en el rótulo del
// gráfico: en tres columnas sueltas no entraban a 720 px sin cortar los encabezados.
function tablaLotes(d, ancho) {
  const q = d.quien || QUIEN_CLIENTES;
  const angosta = ancho < TABLA_ANGOSTA;
  const filas = [];
  for (const l of d.lotes.slice(0, MAX_LOTES_TABLA)) {
    const lineas = l.clientes.map((c) => '<div class="cpr-lote-c">' + linkCli(c.clave, c.nombre) + esc(fmtPct(c.pos, 1, true)) + '</div>').join('')
      + l.sinPrecio.map((c) => '<div class="cpr-lote-c cpr-lote-s"><span>' + esc(c.nombre) + '</span>sin precio</div>').join('');
    const quien = (p) => l.clientes.filter((c) => aRedondo(c.precio - p, p) === 0).map((c) => c.nombre).join(', ');   // V1176: con tolerancia, como el orden
    // Un lote con un solo cluster de los que se miran no tiene mínimo, máximo ni diferencia (ver
    // compararLotes): una raya, y el globito dice por qué.
    const raya = { t: '—', tip: 'De los ' + q.varios + ' que se miran, sólo uno llevó este lote: va contra los clientes de afuera' };
    filas.push({ celdas: [
      { h: '<div class="cpr-lote-l" title="' + esc(nombreLote(l)) + '"><b>' + esc(l.partida) + '</b> · ' + esc(fechasTxt(l.d0, l.d1))
        + (l.partido ? ' <span class="cpr-lote-s">(por semana)</span>' : '')
        + '<span class="cpr-lote-p">' + esc(productoTxt(l)) + '</span></div>' },
      { h: lineas },
      { t: fmtNum(l.qP), tip: fmtNum(l.qP) + ' bultos con precio' + (cerrarSuma(l.q - l.qP) > 0 ? ' y ' + fmtNum(l.q - l.qP) + ' sin precio' : '') },
      l.dif == null ? raya : { t: fmtPlata(l.min), tip: quien(l.min) },
      l.dif == null ? raya : { t: fmtPlata(l.max), tip: quien(l.max) },
      l.dif == null ? raya : { h: '<b>' + esc(fmtPct(l.dif, 1)) + '</b>' },
    ] });
  }
  const resto = d.lotes.length - Math.min(d.lotes.length, MAX_LOTES_TABLA);
  if (resto > 0) {
    filas.push({ clase: 'cpr-at-afuera', celdas: [{ h: '<div style="white-space:normal">Y ' + esc(plural(resto, 'lote', 'lotes')) + ' más, de menos bultos: achicá las fechas o elegí una familia para verlos.</div>' }, '', '', '', '', ''] });
  }
  return tablaHtml({
    columnas: [
      { t: 'Lote', a: 'l', tip: 'Partida · fechas de las ventas con precio · producto' },
      { t: q.Varios + ' (contra el promedio del lote)', a: 'l', w: angosta ? '50%' : '31%' },
      { t: 'Bultos', a: 'r', w: '9%', chica: false, tip: 'Bultos con precio del lote' },
      { t: 'Mínimo', a: 'r', w: '12%', chica: false, tip: 'El que menos pagó, por bulto' },
      { t: 'Máximo', a: 'r', w: '12%', chica: false, tip: 'El que más pagó, por bulto' },
      // Con guion opcional: si la columna queda angosta, la palabra se parte en vez de cortarse.
      { t: 'Dife\u00adrencia', a: 'r', w: angosta ? '22%' : '11%', tip: '(máximo − mínimo) / promedio del lote' },
    ],
    filas, ancho,
    vacio: 'Ningún lote tiene dos ' + q.varios + ' con precio para comparar',
  });
}

function tablaClientes(d, ancho) {
  const q = d.quien || QUIEN_CLIENTES;
  const angosta = ancho < TABLA_ANGOSTA;
  const filas = [];
  for (const c of d.clientes) {
    filas.push({ clave: c.clave, clase: c.solido ? '' : 'cpr-at-dudoso', celdas: [
      { h: linkCli(c.clave, c.nombre) },
      fmtNum(c.nLotes),
      fmtNum(c.qComp) + ' b. (' + fmtPct(c.cobertura * 100) + ')',
      { h: '<b>' + esc(fmtIndice(c.indice)) + '</b>' },
      c.ic ? fmtIndice(c.ic.lo) + ' a ' + fmtIndice(c.ic.hi) : '—',
      { h: '<span style="color:' + (c.plata >= 0 ? COLOR.mas : COLOR.menos) + '">' + (c.plata >= 0 ? '+' : '−') + esc(fmtPlata(Math.abs(c.plata))) + '</span>' },
      c.pocaBase ? 'Poca base' : c.provisorio ? 'Provisorio' : c.firme ? 'Firme' : 'Puede ser casualidad',
    ] });
  }
  return tablaHtml({
    columnas: [
      { t: q.Uno, a: 'l' }, { t: 'Lotes', a: 'r', w: '7%', chica: false },
      { t: 'Bultos comparados', a: 'r', w: '15%', chica: false },
      { t: 'Índice', a: 'r', w: angosta ? '18%' : '9%', tip: '100 = lo que pagaron los demás por los mismos lotes' },
      { t: 'Margen ' + fmtPct(NIVEL_MARGEN * 100), a: 'r', w: '15%', chica: false,
        tip: 'Entre estos dos números está el índice ' + nivelTxt() + ': lo que puede moverse por casualidad' },
      { t: 'De más / de menos', a: 'r', w: angosta ? '30%' : '15%', tip: 'Lo que pagó contra lo que habrían pagado los demás por la misma fruta' },
      { t: 'Confianza', a: 'l', w: angosta ? '26%' : '16%' },
    ],
    filas, ancho,
    vacio: 'Ningún ' + q.uno + ' compartió un lote con otro',
  });
}

// Los que no se pudieron comparar van aparte, con sus bultos y el motivo: metidos en la tabla
// de arriba eran seis rayas por renglón y el motivo, apretado en la última columna, ocupaba
// tres líneas a 720 px.
function tablaAfuera(d, ancho) {
  const q = d.quien || QUIEN_CLIENTES;
  const filas = d.afuera.map((a) => ({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
    { h: linkCli(a.clave, a.nombre) },
    { t: fmtNum(a.q), tip: fmtNum(a.qP) + ' con precio' + (cerrarSuma(a.q - a.qP) > 0 ? ' y ' + fmtNum(a.q - a.qP) + ' sin precio' : '') },
    { h: '<div class="cpr-lote-l">' + esc(a.motivo) + '</div>' },
  ] }));
  return tablaHtml({
    columnas: [
      { t: q.Uno, a: 'l' }, { t: 'Bultos', a: 'r', w: '14%', tip: 'Bultos remitidos en lo que se está mirando' },
      { t: 'Por qué no se compara', a: 'l', w: '50%' },
    ],
    filas, ancho,
  });
}

function armarTabla(d, ancho) {
  const sub = (t) => '<div style="font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.02em;margin:12px 0 6px">' + esc(t) + '</div>';
  const porLote = sub('Por lote' + (d.dentro === 'lote' ? '' : ' (' + DENTRO_TXT[d.dentro] + ')')) + '<div class="cpr-lote-tl">' + tablaLotes(d, ancho) + '</div>';
  const porCli = sub('Por ' + (d.quien || QUIEN_CLIENTES).uno) + '<div class="cpr-lote-tc">' + tablaClientes(d, ancho) + '</div>';
  const afuera = d.afuera.length ? sub('Sin comparar') + tablaAfuera(d, ancho) : '';
  return ESTILOS_TABLA + (d.vista === 'clientes' ? porCli + porLote : porLote + porCli) + afuera;
}

export default lote;
