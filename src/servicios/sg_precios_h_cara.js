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
// base (producto × semana, o el momento que se elija). La opción «misma partida» es la regla
// del USDA para valuar una carga de fruta (PACA): la misma fruta, en el mismo momento.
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
// CUÁNTO CREERLE. Cada par lleva su margen del 90%, armado como el índice de la base:
// volviendo a sortear SUS celdas («bootstrap»), con una semilla fija por par (las dos claves
// en orden alfabético), así el mismo dato da siempre el mismo margen y el casillero de
// enfrente da el margen al revés.
//   · menos de 3 celdas en común o menos de 20 bultos de cada lado → POCA BASE: casillero
//     gris con el número en cursiva. No se pinta lo que no tiene respaldo;
//   · el margen cruza el 100 → PUEDE SER CASUALIDAD: casillero HUECO (el «hueco = dudoso» de
//     todas las herramientas);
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
// porque lo quiere ver). Nada desaparece: lo que no entra va a la tabla con su motivo.
//
// LO SIN PRECIO TODAVÍA (consignación sin liquidar) cuenta en el volumen del cliente y nunca
// en la comparación: un bulto en $0 no es un precio. Los precios raros que aparta la base
// (errores de carga) tampoco entran.

import {
  celdas, comparables, porCliente, ventanaDe, margenIndice, hashTexto,
  MIN_BULTOS_COMPARABLES, MIN_CELDAS,
  fmtNum, fmtPct, itemTxt, corto, esc, escTip, texto, svgDoc, tablaHtml, kpi, resultado, sinDatos,
  tipCliente, colorDesvio, COLOR, anchoTexto,
} from './sg_precios_analisis.js';

export const MAX_CLIENTES = 12;      // más que esto no se lee en una matriz
export const CLIENTES_SOLOS = 8;     // los que se ponen solos si no hay dos elegidos

// Lo que cuenta cada casillero, según el momento elegido arriba.
const UNIDAD = {
  dia: { uno: 'día-producto', varios: 'días-producto', cuando: 'el mismo día', paso: ['día', 'días'] },
  semana: { uno: 'semana-producto', varios: 'semanas-producto', cuando: 'la misma semana', paso: ['semana', 'semanas'] },
  mes: { uno: 'mes-producto', varios: 'meses-producto', cuando: 'el mismo mes', paso: ['mes', 'meses'] },
  periodo: { uno: 'producto', varios: 'productos', cuando: '', paso: null },
};
function unidadDe(momento, emparejar) {
  const u = UNIDAD[momento] || UNIDAD.semana;
  if (emparejar === 'partida') return { uno: 'partida', varios: 'partidas', cuando: u.cuando, paso: ['partida', 'partidas'] };
  return u;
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
// Las de la base (producto × momento) partidas además por número de partida. La base no
// las arma porque ninguna otra herramienta las pide; tienen la misma forma (cli: clave →
// { q, qP, imp }) para que el cruce sea uno solo. Un renglón sin número de partida no se
// puede emparejar por partida: queda afuera, y se avisa cuántos bultos con precio eran.
// Una partida que se vendió en dos semanas cuenta como dos comparaciones: el mercado se movió
// entre una y otra.
function celdasPorPartida(ctx) {
  const m = new Map();
  for (const r of ctx.filas) {
    const partida = String(r.partida || '').trim();
    if (!partida) continue;
    const v = ventanaDe(r.fecha, ctx.momento);
    const k = r.item + '|' + v + '|' + partida;
    let c = m.get(k);
    if (!c) { c = { key: k, item: r.item, ventana: v, partida, cli: new Map() }; m.set(k, c); }
    let x = c.cli.get(r.clave);
    if (!x) { x = { q: 0, qP: 0, imp: 0 }; c.cli.set(r.clave, x); }
    x.q += r.q;
    if (r.conPrecio) { x.qP += r.q; x.imp += r.imp; }
  }
  return m;
}

// ── EL CRUCE ────────────────────────────────────────────────────────────────────────
// Para cada par de clientes de la matriz, lo que pagó cada uno en las celdas donde los dos
// tienen bultos con precio. El par se guarda en un orden fijo (las claves en orden
// alfabético): el sorteo del margen no puede depender del orden en que se dibujan.
function cruzar(C, claves) {
  const dentro = new Set(claves);
  const pares = new Map();
  for (const c of C.values()) {
    const ps = [];
    for (const [k, x] of c.cli) if (dentro.has(k) && x.qP > 0) ps.push({ k, qP: x.qP, p: x.imp / x.qP });
    if (ps.length < 2) continue;
    for (let u = 0; u < ps.length; u++) {
      for (let v = u + 1; v < ps.length; v++) {
        const [a, b] = ps[u].k < ps[v].k ? [ps[u], ps[v]] : [ps[v], ps[u]];
        const key = a.k + '\u0000' + b.k;
        let o = pares.get(key);
        if (!o) { o = { a: a.k, b: b.k, sA: 0, sB: 0, w: 0, n: 0, cs: [], items: new Map() }; pares.set(key, o); }
        const w = Math.min(a.qP, b.qP);
        o.sA += w * a.p; o.sB += w * b.p; o.w += w; o.n++;
        // Para el margen: cada celda es un «pagado» (lo de A) contra un «a precio del otro»
        // (lo de B), la misma forma que usa margenIndice de la base.
        o.cs.push({ imp: w * a.p, aRef: w * b.p });
        let it = o.items.get(c.item);
        if (!it) { it = { item: c.item, sA: 0, sB: 0, w: 0, n: 0 }; o.items.set(c.item, it); }
        it.sA += w * a.p; it.sB += w * b.p; it.w += w; it.n++;
      }
    }
  }
  return pares;
}

// ── QUIÉNES ENTRAN ──────────────────────────────────────────────────────────────────
function elegir(ctx, pc) {
  const porVolumen = (a, b) => (b.q - a.q) || (b.qP - a.qP) || (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
  const elegidos = ctx.seguidos || [];
  const conFilas = elegidos.filter((k) => pc.has(k)).map((k) => pc.get(k)).sort(porVolumen);
  const sinFilas = elegidos.filter((k) => !pc.has(k));
  if (conFilas.length >= 2) {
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
    rel: s2 > 0 ? s1 / s2 * 100 : null,
    ic: !par.ic ? null : desdeA ? { lo: par.ic.lo, hi: par.ic.hi } : { lo: 10000 / par.ic.hi, hi: 10000 / par.ic.lo },
    items: par.items.map((it) => ({ item: it.item, n: it.n, w: it.w, rel: (desdeA ? it.sA / it.sB : it.sB / it.sA) * 100 })),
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

const cara = {
  id: 'cara',
  titulo: 'Cara a cara entre clientes',
  corto: 'Cara a cara',
  grupo: 'precio',
  orden: 7,
  origen: 'Comparación de a pares con canasta común, la de los índices de precios entre países (ICP del Banco Mundial, Manual del IPC): sólo cuenta lo que los dos compraron, con el mismo peso para los dos. Emparejar por partida es la regla del USDA para valuar fruta (PACA): la misma fruta, en el mismo momento.',
  pregunta: 'Elegidos de a dos: cuando los dos llevaron lo mismo en el mismo momento, ¿quién pagó más y por cuánto?',
  comoSeLee: [
    'Cada casillero pone **cara a cara** al cliente de la fila con el de la columna, sólo en lo que **llevaron los dos**: el mismo producto en el mismo momento (la semana, o lo que se elija arriba).',
    '**+8%** es que el de la fila pagó 8% más que el de la columna por lo mismo; **−7%**, que pagó 7% menos. Verde, pagó más; rojo, pagó menos; cuanto más fuerte, más diferencia.',
    'En cada producto y momento se comparan **los bultos del que llevó menos**: así ninguno pesa más que el otro, y el casillero de enfrente dice lo mismo al revés.',
    'Lo que está **sin precio todavía** no entra en la comparación (sí en los bultos de la tabla).',
    'Casillero **hueco**: la diferencia todavía puede ser casualidad. **Gris con el número en cursiva**: poca base (menos de 3 cruces en común o menos de 20 bultos de cada lado). Un **punto** solo: no llevaron nada en común.',
    'La última columna dice **a cuántos les pagó más** el de la fila, entre los que tiene base suficiente. Arriba quedan los que más pagan.',
    'Si no hay dos clientes elegidos, se muestran **los 8 de más volumen**. Con más de 12 elegidos, entran los 12 de más volumen.',
    '**Emparejar por partida** es más estricto: sólo compara la misma partida (la misma fruta) en el mismo momento.',
    'Un clic en un nombre abre la ficha del cliente.',
  ],
  usa: ['momento'],
  controles: [
    { id: 'emparejar', t: 'Emparejar por', tipo: 'seg', def: 'producto', opciones: [{ v: 'producto', t: 'Producto' }, { v: 'partida', t: 'Partida' }] },
  ],

  analizar(ctx, op = {}) {
    const emparejar = op.emparejar === 'partida' ? 'partida' : 'producto';
    const pc = porCliente(ctx);
    const sel = elegir(ctx, pc);
    const claves = sel.lista.map((c) => c.clave);
    const C = emparejar === 'partida' ? celdasPorPartida(ctx) : celdas(ctx, ctx.momento, 'todos');
    const crudos = cruzar(C, claves);

    // Cada par, cerrado: la relación (en el orden fijo), su margen y cuánto creerle.
    const cerrados = new Map();
    for (const [key, o] of crudos) {
      const ic = margenIndice(o.cs, { semilla: hashTexto(o.a + '|' + o.b) });
      const pocaBase = o.n < MIN_CELDAS || o.w < MIN_BULTOS_COMPARABLES;
      const firme = !!(ic && (ic.lo > 100 || ic.hi < 100));
      cerrados.set(key, {
        a: o.a, b: o.b, sA: o.sA, sB: o.sB, w: o.w, n: o.n, ic, pocaBase, firme, solido: !pocaBase && firme,
        items: [...o.items.values()].sort((x, y) => (y.w - x.w) || (x.item < y.item ? -1 : 1)),
      });
    }
    const parDe = (k1, k2) => cerrados.get(k1 < k2 ? k1 + '\u0000' + k2 : k2 + '\u0000' + k1) || null;

    // Cada cliente: a cuántos les pagó más y a cuántos menos, sólo con base suficiente.
    const resumen = new Map(sel.lista.map((c) => [c.clave, {
      clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, qRaro: c.qRaro,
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
        if (p.sA > p.sB) { x.gana++; y.pierde++; if (p.solido) { x.firmesGana++; y.firmesPierde++; } }
        else if (p.sA < p.sB) { y.gana++; x.pierde++; if (p.solido) { y.firmesGana++; x.firmesPierde++; } }
        const l = Math.log(p.sA / p.sB);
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
          : !c.conBase ? 'Poca base con todos' : '';
      return r;
    });
    // El orden: primero los que tienen con quién compararse; después, de los que más pagan a
    // los que menos (cuántos le ganó menos cuántos le perdió; el promedio desempata), y por
    // último el volumen.
    const nv = (c) => (c.nivel == null ? -Infinity : c.nivel);
    lista.sort((x, y) => ((y.conBase > 0) - (x.conBase > 0)) || ((y.gana - y.pierde) - (x.gana - x.pierde))
      || (nv(y) - nv(x)) || (y.q - x.q) || (x.clave < y.clave ? -1 : x.clave > y.clave ? 1 : 0));
    lista.forEach((c, i) => { c.num = i + 1; });

    // Los pares, en el orden en que se dibujan (i antes que j), cada uno visto desde los dos.
    const pares = [];
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const p = parDe(lista[i].clave, lista[j].clave);
        if (!p) {
          pares.push({ i, j, comun: false, n: 0, w: 0, rel: null, relInv: null, ic: null, icInv: null, pocaBase: false, firme: false, solido: false, items: [] });
          continue;
        }
        const desdeA = p.a === lista[i].clave;
        const ida = visto(p, desdeA), vuelta = visto(p, !desdeA);
        pares.push({
          i, j, comun: true, n: p.n, w: p.w, rel: ida.rel, relInv: vuelta.rel, ic: ida.ic, icInv: vuelta.ic,
          pocaBase: p.pocaBase, firme: p.firme, solido: p.solido,
          items: ida.items.map((it, k) => ({ ...it, relInv: vuelta.items[k].rel })),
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
      const dentro = new Set(claves);
      for (const r of ctx.filas) if (dentro.has(r.clave) && r.conPrecio && !String(r.partida || '').trim()) sinPartida += r.q;
    }

    let conPrecio = 0;
    for (const c of pc.values()) if (c.qP > 0) conPrecio++;
    return {
      momento: ctx.momento, emparejar, unidad: unidadDe(ctx.momento, emparejar),
      modo: sel.modo, nElegidos: (ctx.seguidos || []).length,
      hayFilas: ctx.filas.length > 0, nClientes: pc.size, conPrecio,
      clientes: lista, pares, afuera, desparejo, circulo, sinPartida,
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    if (!d.hayFilas) {
      return sinDatos('No hay remitos para comparar', 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    }
    const u = d.unidad;
    const N = d.clientes.length;
    const avisos = armarAvisos(d);
    const tabla = armarTabla(d, ancho);
    const conP = d.clientes.filter((c) => c.qP > 0).length;
    if (N < 2 || conP < 2) {
      const elegidos = d.modo === 'elegidos';
      const titulo = conP === 0 ? 'No hay precios para comparar' : 'Hace falta más de un cliente';
      const textoVacio = conP === 0
        ? 'Todo lo ' + (elegidos ? 'de los clientes elegidos' : 'que se está mirando') + ' está sin precio todavía (consignación sin liquidar): cuenta en el volumen, pero no hay precios para poner cara a cara. Probá con otras fechas'
          + (elegidos ? ' o con otros clientes.' : '.')
        : elegidos
          ? 'De los clientes elegidos, uno solo tiene precio en lo que se está mirando, y hacen falta dos para ponerlos cara a cara.'
          : 'En lo que se está mirando hay un solo cliente con precio, y hacen falta dos para ponerlos cara a cara. Probá con otras fechas u otra familia.';
      return resultado({ vacio: { titulo, texto: textoVacio }, tabla, avisos });
    }
    if (!d.pares.some((p) => p.comun)) {
      return resultado({
        vacio: { titulo: 'No llevaron lo mismo en el mismo momento',
          texto: 'Ninguno de estos clientes llevó con precio ' + (d.emparejar === 'partida' ? 'la misma partida' : 'el mismo producto') + ' que otro'
            + (u.cuando ? ' ' + u.cuando : '') + '. ' + (d.momento === 'periodo' ? 'Probá con más fechas.' : 'Probá con «el mismo mes» o con más fechas.') },
        tabla, avisos,
      });
    }

    const nom = (i) => d.clientes[i].nombre;

    // ── LAS MEDIDAS ──
    // Los nombres a la izquierda, la matriz, y la columna «paga más que» a la derecha. Las
    // celdas van de 20 a 92 px (120 si son 4 clientes o menos: entra el nombre arriba); si no
    // entran con el nombre entero, se achica el nombre (el número de cada cliente lo
    // identifica igual, y el nombre completo está en el globito y en la tabla).
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const PAD = 4;
    const angosto = W < 600;
    const tamNom = angosto ? 11 : 11.5;
    const numW = Math.ceil(anchoTexto(String(N), 11)) + 8;
    const Rw = angosto ? 50 : 92;
    const GAP = angosto ? 4 : 10;
    const sobra = W - 2 * PAD - GAP - Rw;
    const nombreMax = Math.max(...d.clientes.map((c) => anchoTexto(corto(c.nombre, 28), tamNom)));
    let Lw = Math.min(Math.round(W * (angosto ? 0.34 : 0.26)), Math.ceil(numW + nombreMax + 10), 250);
    const MIN_CW = 20;
    if ((sobra - Lw) / N < MIN_CW) Lw = Math.max(numW + 30, sobra - MIN_CW * N);
    // Un nombre de menos de 5 letras no dice nada: entonces la fila va sólo con su N° (el
    // nombre está en el globito y en la tabla) y ese lugar se lo llevan los casilleros, para
    // que entren los números.
    const letras = Math.floor((Lw - numW - 6) / (tamNom * 0.56));
    const conNombres = letras >= 5;
    if (!conNombres) Lw = numW + 2;
    const cw = Math.max(8, Math.min(N <= 4 ? 120 : 92, Math.floor((sobra - Lw) / N)));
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
      if (conNombreArriba) {
        const chars = Math.max(3, Math.floor((cw - 6) / (10 * 0.56)));
        g += texto(x + cw / 2, yCab + 26, corto(c.nombre, chars), { tam: 10, color: COLOR.tinta2, ancla: 'middle' });
      }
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
    // El número del casillero, PAREJO en toda la matriz: con % si entran todos; si no, sin %;
    // si no, más chico; y si ni así, ninguno (quedan en el globito y en la tabla, y se dice
    // abajo). Mezclar casilleros con número y sin número se leería como que faltan datos.
    const numTxt = (rel) => dif(rel);
    const todosLosNumeros = d.pares.filter((p) => p.comun).flatMap((p) => [numTxt(p.rel), numTxt(p.relInv)]);
    const formato = [{ pct: true, tam: cw >= 44 ? 12 : 11 }, { pct: false, tam: 10 }, { pct: false, tam: 8.5 }]
      .find((f) => todosLosNumeros.every((t) => anchoTexto(f.pct ? t : t.replace('%', ''), f.tam) <= cw - 4)) || null;
    const sinNumeros = !formato;
    const numeroEn = (rel) => (formato ? { t: formato.pct ? numTxt(rel) : numTxt(rel).replace('%', ''), tam: formato.tam } : null);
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
        + texto(PAD + numW - 5, y + ch / 2 + 4, String(c.num), { tam: 11, color: conNombres ? COLOR.tinta2 : COLOR.tinta, ancla: 'end', peso: 700 })
        + (conNombres ? texto(PAD + numW + 1, y + ch / 2 + 4, corto(c.nombre, letras), { tam: tamNom, color: COLOR.tinta }) : '') + '</g>';

      for (let j = 0; j < N; j++) {
        const x = xM + j * cw;
        if (i === j) {
          // La diagonal: el cliente contra sí mismo no se compara.
          s += '<line x1="' + r1(x + 4) + '" y1="' + r1(y + ch - 4) + '" x2="' + r1(x + cw - 4) + '" y2="' + r1(y + 4) + '" stroke="' + COLOR.grilla + '" stroke-width="1"/>';
          continue;
        }
        const v = verPar(i, j);
        const p = v.p;
        const rect = (fill, extra = '') => '<rect x="' + r1(x + 1) + '" y="' + r1(y + 1) + '" width="' + r1(cw - 2) + '" height="' + r1(ch - 2) + '" fill="' + fill + '"' + extra + '/>';
        const cx = x + cw / 2;
        let cuerpo, tip;
        if (!p || !p.comun) {
          cuerpo = rect('#fafafa') + texto(cx, y + ch / 2 + 4, '·', { tam: 13, color: COLOR.tinta2, ancla: 'middle', peso: 700 });
          tip = fraseNada(c, d.clientes[j], d);
        } else {
          const num = numeroEn(v.rel);
          const fill = colorDesvio(desvioSimetrico(v.rel));
          if (p.pocaBase) {
            cuerpo = rect('#efefef');
            if (num) cuerpo += texto(cx, y + ch / 2 + num.tam * 0.36, num.t, { tam: num.tam, color: COLOR.tinta2, ancla: 'middle' }).replace('<text ', '<text font-style="italic" ');
          } else if (!p.firme) {
            // Hueco: el borde del color, adentro blanco (el «hueco = dudoso» de todas).
            cuerpo = '<rect x="' + r1(x + 2) + '" y="' + r1(y + 2) + '" width="' + r1(cw - 4) + '" height="' + r1(ch - 4) + '" fill="#fff" stroke="' + fill + '" stroke-width="2"/>';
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
      const tR = c.conBase ? c.gana + ' de ' + c.conBase : '—';
      const tipR = c.nombre + '\n' + (c.conBase
        ? 'Pagó más que ' + c.gana + ' de los ' + c.conBase + ' clientes con los que tiene base suficiente (firme en ' + c.firmesGana + '), y menos que ' + c.pierde + ' (firme en ' + c.firmesPierde + ').'
        : 'No tiene base suficiente con ninguno de la matriz.')
        + (c.pocas ? '\nCon ' + c.pocas + ' más hay poca base' : '') + (c.nadas ? '\nCon ' + c.nadas + ' no llevó nada en común' : '');
      s += '<g class="cpr-m" data-tip="' + escTip(tipR) + '" data-clave="' + esc(c.clave) + '">'
        + '<rect x="' + r1(xR) + '" y="' + r1(y) + '" width="' + Rw + '" height="' + ch + '" fill="transparent" class="cpr-hit"/>'
        + texto(xR + Rw / 2, y + ch / 2 + 4, tR, { tam: angosto ? 10.5 : 11.5, color: c.conBase ? COLOR.tinta : COLOR.tinta2, ancla: 'middle', peso: c.conBase ? 600 : 400 }) + '</g>';
    }

    const svg = svgDoc({ ancho: Wc, alto: H, titulo: 'Cara a cara entre ' + N + ' clientes',
      desc: 'Cada casillero: cuánto pagó el cliente de la fila contra el de la columna, en lo que llevaron los dos.', cuerpo: s });

    // ── LAS FICHAS DE ARRIBA ──
    const nPares = d.pares.length;
    const conBase = d.pares.filter((p) => p.comun && !p.pocaBase).length;
    const poca = d.pares.filter((p) => p.comun && p.pocaBase).length;
    const nada = d.pares.filter((p) => !p.comun).length;
    const firmes = d.pares.filter((p) => p.solido).length;
    const des = d.desparejo;
    const kpis = [
      kpi('Clientes cara a cara', fmtNum(N), d.modo === 'elegidos' ? 'los elegidos arriba' : d.modo === 'uno' ? 'el elegido y los ' + (N - 1) + ' de más volumen' : 'los ' + N + ' de más volumen'),
      kpi('Pares con base', conBase + ' de ' + nPares, [poca ? poca + ' con poca base' : '', nada ? nada + ' sin nada en común' : ''].filter(Boolean).join(' · ') || 'todos se pueden comparar'),
      kpi('Diferencias firmes', fmtNum(firmes) + (firmes === 1 ? ' par' : ' pares'), firmes ? 'que no son casualidad' : 'todavía ninguna'),
      kpi('El par más desparejo', des ? dif(des.rel) : '—',
        des ? corto(nom(des.mas), 18) + ' sobre ' + corto(nom(des.menos), 18) : 'ninguno con diferencia firme', des ? 'mas' : ''),
    ];

    // ── LO QUE DICE ──
    const notas = [];
    if (des) notas.push('**El par más desparejo con base firme:** ' + frase(nom(des.mas), nom(des.menos), des.rel, des.n, des.w, d));
    else notas.push('Ningún par tiene todavía una diferencia **firme** (que no pueda ser casualidad). Con más fechas, o con «el mismo mes», la comparación se afirma.');
    const todos = d.clientes.filter((c) => c.conBase >= 2 && c.gana === c.conBase);
    if (todos.length) notas.push(listaNombres(todos.map((c) => c.nombre), 2) + (todos.length === 1 ? ' pagó' : ' pagaron') + ' más que todos los demás con los que hay base suficiente.');
    const nadie = d.clientes.filter((c) => c.conBase >= 2 && c.pierde === c.conBase);
    if (nadie.length) notas.push(listaNombres(nadie.map((c) => c.nombre), 2) + (nadie.length === 1 ? ' pagó' : ' pagaron') + ' menos que todos los demás con los que hay base suficiente.');
    if (d.circulo) {
      const [a, b, c] = d.circulo.map(nom);
      notas.push('**Ojo, no se encadenan:** ' + a + ' pagó más que ' + b + ', ' + b + ' más que ' + c + ' y ' + c + ' más que ' + a
        + '. Cada casillero mide sólo lo que esos dos llevaron en común, y eso cambia de un par a otro.');
    }
    if (!conNombres) notas.push('Con la pantalla angosta cada fila va con su N° y sin el nombre: el nombre está en el globito y en la tabla («Cada cliente»).');
    if (sinNumeros) notas.push('Con la pantalla angosta los números no entran en los casilleros: están en el globito y en la tabla.');

    return resultado({
      svg, alto: H, kpis, tabla, avisos, notas,
      leyenda: [
        { color: colorDesvio(116), t: 'La fila pagó más que la columna' },
        { color: colorDesvio(84), t: 'Pagó menos (más fuerte, más diferencia)' },
        { color: COLOR.tinta2, hueco: true, t: 'Hueco: puede ser casualidad' },
        { color: '#e4e4e4', t: 'Gris, en cursiva: poca base' },
        { color: '#fafafa', t: '· nada en común' },
      ],
    });
  },
};

const r1 = (v) => Math.round(v * 10) / 10;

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
function fraseNada(A, B, d) {
  if (!(A.qP > 0)) return A.nombre + ' tiene todo sin precio todavía: no se lo puede comparar.';
  if (!(B.qP > 0)) return B.nombre + ' tiene todo sin precio todavía: no se lo puede comparar.';
  return A.nombre + ' y ' + B.nombre + ' no llevaron con precio ' + (d.emparejar === 'partida' ? 'ninguna partida' : 'ningún producto') + ' en común'
    + (d.unidad.cuando ? ' ' + d.unidad.cuando : '') + '.';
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
  if (v.ic) l.push('Margen del 90%: entre ' + dif(v.ic.lo, 1) + ' y ' + dif(v.ic.hi, 1));
  if (v.items.length) {
    l.push('Producto por producto:');
    for (const it of v.items.slice(0, MAX_PRODUCTOS_TIP)) l.push('· ' + lineaProducto(it, d));
    if (v.items.length > MAX_PRODUCTOS_TIP) l.push('· y ' + (v.items.length - MAX_PRODUCTOS_TIP) + ' productos más (en la tabla)');
  }
  l.push(p.pocaBase ? '⚠ Poca base: tomarlo con pinzas' : p.firme ? 'Diferencia firme' : 'La diferencia todavía puede ser casualidad');
  return l.join('\n');
}

// ── LOS AVISOS ──────────────────────────────────────────────────────────────────────
function armarAvisos(d) {
  const avisos = [];
  const N = d.clientes.length;
  if (d.modo === 'volumen' && N >= 2) {
    avisos.push('No hay dos clientes elegidos: se muestran **los ' + N + ' de más volumen** que tienen algo con precio. Elegí arriba los que quieras poner cara a cara (de 2 a ' + MAX_CLIENTES + ').');
  }
  if (d.modo === 'uno' && N >= 2) {
    avisos.push('Hay un solo cliente elegido: va cara a cara con **los ' + (N - 1) + ' de más volumen**. Elegí arriba los que quieras (de 2 a ' + MAX_CLIENTES + ').');
  }
  const rec = d.afuera.filter((a) => a.q > 0);
  if (rec.length) {
    avisos.push('Elegiste ' + d.nElegidos + ' clientes y la matriz muestra hasta ' + MAX_CLIENTES + ': entran los ' + MAX_CLIENTES + ' de más volumen y **'
      + rec.length + (rec.length === 1 ? ' queda afuera' : ' quedan afuera') + '** (en la tabla).');
  }
  const sin = d.afuera.filter((a) => !(a.q > 0));
  if (sin.length) {
    avisos.push(listaNombres(sin.map((a) => a.nombre), 3) + (sin.length === 1 ? ' no tiene' : ' no tienen') + ' remitos en lo que se está mirando: '
      + (sin.length === 1 ? 'no entra' : 'no entran') + ' en la matriz (en la tabla).');
  }
  if (d.momento === 'periodo') {
    avisos.push('Comparar **todo el período junto** mezcla el principio y el pico de la temporada: el que compró temprano va a parecer que pagó más. Para decidir, mejor «la misma semana».');
  }
  if (d.emparejar === 'partida' && d.sinPartida > 0) {
    avisos.push(fmtNum(d.sinPartida) + ' bultos con precio no traen número de partida: quedan afuera de la comparación por partida.');
  }
  const comunes = d.pares.filter((p) => p.comun);
  const pocas = comunes.filter((p) => p.pocaBase).length;
  if (comunes.length && pocas > comunes.length / 2) {
    avisos.push('La mayoría de los pares tiene **poca base** (menos de ' + MIN_CELDAS + ' cruces en común o menos de ' + MIN_BULTOS_COMPARABLES + ' bultos de cada lado). '
      + (d.emparejar === 'partida' ? 'Por partida hay menos cruces: probá emparejar por producto.' : d.momento === 'mes' || d.momento === 'periodo' ? 'Con más fechas se afirma.' : 'Con más fechas, o con «el mismo mes», se afirma.'));
  }
  return avisos;
}

// ── LA TABLA (la versión para leer sin colores) ─────────────────────────────────────
// Dos: cada cliente (con el número que lleva en la matriz) y cada par, de la diferencia más
// grande a la más chica. Lo que quedó afuera va al final de la primera, con su motivo.
function linkCli(c) {
  return '<a class="cpr-at-cli" data-clave="' + esc(c.clave) + '" title="' + esc(c.nombre) + '">' + esc(c.nombre) + '</a>';
}
// En la tabla del panel cada celda va en un renglón y lo que no entra se corta con «…». Los
// nombres, la confianza y los productos no se pueden leer a medias: ésos parten renglón (y
// una palabra que no entra ni sola, también), así en una pantalla angosta no se pierde nada.
// Recibe HTML ya escapado.
const partible = (html) => ({ h: '<div style="white-space:normal;overflow-wrap:anywhere">' + html + '</div>' });

function armarTabla(d, ancho = 900) {
  const u = d.unidad;
  const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
  const filas1 = d.clientes.map((c) => {
    const nota = c.motivo || [c.pocas ? 'poca base con ' + c.pocas : '', c.nadas ? 'nada en común con ' + c.nadas : ''].filter(Boolean).join(' · ');
    return {
      clave: c.clave, clase: c.conBase ? '' : 'cpr-at-dudoso', celdas: [
        String(c.num), partible(linkCli(c)), fmtNum(c.q),
        c.q > 0 ? fmtNum(c.qP) + ' (' + fmtPct(c.qP / c.q * 100) + ')' : '—',
        c.conBase ? c.gana + ' de ' + c.conBase : '—',
        c.conBase ? c.pierde + ' de ' + c.conBase : '—',
        c.conBase ? String(c.firmesGana) : '—',
        c.conBase ? String(c.firmesPierde) : '—',
        partible(esc(nota)),
      ],
    };
  });
  for (const a of d.afuera) {
    filas1.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
      '—', partible(linkCli(a)), a.q > 0 ? fmtNum(a.q) : '—', a.q > 0 ? fmtNum(a.qP) : '—', '—', '—', '—', '—', partible(esc(a.motivo))] });
  }
  const t1 = tablaHtml({
    columnas: [
      { t: 'N°', a: 'r', w: '4%' }, { t: 'Cliente', a: 'l', w: '24%' }, { t: 'Bultos', a: 'r', w: '9%' },
      { t: 'Con precio', a: 'r', w: '13%', tip: 'Los bultos con precio: lo único que se compara' },
      { t: 'Paga más que', a: 'r', w: '10%', tip: 'A cuántos de los que tiene base suficiente les pagó más' },
      { t: 'Paga menos que', a: 'r', w: '10%' },
      { t: 'Firmes, más', a: 'r', w: '8%', tip: 'De los que les pagó más, en cuántos la diferencia no puede ser casualidad' },
      { t: 'Firmes, menos', a: 'r', w: '8%', tip: 'De los que les pagó menos, en cuántos la diferencia no puede ser casualidad' },
      { t: 'Nota', a: 'l', w: '14%' },
    ],
    filas: filas1,
    vacio: 'No hay clientes para poner cara a cara',
  });

  const grupo = (p) => (!p.comun ? 2 : p.pocaBase ? 1 : 0);
  const orden = d.pares.slice().sort((x, y) => (grupo(x) - grupo(y))
    || ((y.comun ? Math.abs(Math.log(y.rel / 100)) : 0) - (x.comun ? Math.abs(Math.log(x.rel / 100)) : 0)) || (x.i - y.i) || (x.j - y.j));
  const filas2 = orden.map((p) => {
    const A = d.clientes[p.i], B = d.clientes[p.j];
    if (!p.comun) {
      return { clase: 'cpr-at-afuera', celdas: [partible(linkCli(A)), partible(linkCli(B)), '—', '0', '—', partible('Nada en común'), partible(esc(fraseNada(A, B, d)))] };
    }
    const ida = p.rel >= 100;   // primero el que pagó más
    const [X, Y] = ida ? [A, B] : [B, A];
    const rel = ida ? p.rel : p.relInv, ic = ida ? p.ic : p.icInv;
    // La confianza en palabras, con el margen al lado: «Firme: entre +26% y +31%».
    const conf = (p.pocaBase ? 'Poca base' : p.firme ? 'Firme' : 'Puede ser casualidad') + (ic ? ': entre ' + dif(ic.lo) + ' y ' + dif(ic.hi) : '');
    // Todos los productos, uno por renglón y del de más bultos al de menos (el globito muestra
    // los 3 primeros y manda acá por el resto). La unidad del número entre paréntesis va en el
    // encabezado. Si uno no entra en un renglón, lo que sigue va con sangría: así se ve dónde
    // empieza el próximo.
    const prods = p.items.map((it) => '<div style="padding-left:1em;text-indent:-1em">' + esc(itemTxt(it.item) + ': ' + dif(ida ? it.rel : it.relInv)
      + (u.paso ? ' (' + fmtNum(it.n) + ')' : '')) + '</div>').join('');
    return {
      clase: p.solido ? '' : 'cpr-at-dudoso', celdas: [
        partible(linkCli(X)), partible(linkCli(Y)),
        { h: '<b>' + esc(dif(rel, 1)) + '</b>' },
        fmtNum(p.n), fmtNum(p.w),
        partible(esc(conf)),
        partible(prods),
      ],
    };
  });
  // Con lugar, el ancho va para los productos; en una pantalla angosta, para los nombres.
  const ancha = W >= 1000;
  const t2 = tablaHtml({
    columnas: [
      { t: 'Cliente', a: 'l', w: ancha ? '12%' : '15%' }, { t: 'Contra', a: 'l', w: ancha ? '12%' : '15%' },
      { t: 'Pagó de más', a: 'r', w: ancha ? '8%' : '10%', tip: 'Cuánto más pagó el primero que el segundo por lo mismo' },
      { t: u.varios.charAt(0).toUpperCase() + u.varios.slice(1) + ' en común', a: 'r', w: ancha ? '9%' : '12%',
        tip: 'Cada ' + u.uno + ' que llevaron los dos cuenta una vez' },
      { t: 'Bultos de cada lado', a: 'r', w: ancha ? '8%' : '9%', tip: 'En cada cruce se comparan los bultos con precio del que llevó menos' },
      { t: 'Confianza', a: 'l', w: '15%', tip: 'Entre qué valores puede estar la diferencia (margen del 90%): si va de un menos a un más, puede ser casualidad' },
      { t: 'Producto por producto' + (u.paso ? ' (' + u.paso[1] + ')' : ''), a: 'l', w: ancha ? '36%' : '24%' },
    ],
    filas: filas2,
    vacio: 'No hay pares para comparar',
  });
  return '<div class="cpr-lbl">Cada cliente (el N° es el de la matriz)</div>' + t1
    + '<div class="cpr-lbl" style="margin-top:14px">Cada par, de la diferencia más grande a la más chica</div>' + t2;
}

export default cara;
