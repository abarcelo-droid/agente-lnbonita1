// src/servicios/sg_precios_h_matriz.js
// ══ HERRAMIENTA · MATRIZ VOLUMEN × PRECIO (V1165) ═══════════════════════════════════
//
// Pablo, 12/12/2026: «A mí me sirve en principio una matriz con 4 cuadrantes, los ejes son
// Volumen y precio, y ver dónde cae cada uno de los clientes».
//
// DE DÓNDE SALE. Es la nube «precio contra volumen» de McKinsey («The Price Advantage»,
// Marn, Roegner y Zawada): cada cliente es un punto; lo esperable es que el que lleva más
// pague un poco menos, y lo que se aparta de eso es plata que se regala o una oportunidad.
// Partida en cuatro con una línea en el volumen y otra en el precio de los demás, es la
// matriz de cartera de clientes de 2×2 que usan todas las consultoras comerciales.
//
// EL PRECIO NO ES EL PROMEDIO POR BULTO: es el ÍNDICE COMPARABLE (sg_precios_analisis.js),
// el mismo producto, en el mismo envase y la misma semana, contra los demás clientes, sin él.
// 100 = paga como los demás. Con el promedio por bulto, el que lleva la caja grande o compra
// en julio quedaría arriba sin pagar mejor.
//
// EL VOLUMEN ES TODO LO REMITIDO, con precio o sin él: lo que mide es cuánto pesa el cliente,
// y la consignación sin liquidar también es mercadería que se llevó. Se mide de tres maneras:
//   · VALORIZADO (la que viene puesta): cada bulto a lo que se pagó POR LO MISMO ESA SEMANA,
//     entre todos los clientes (valorDeBulto, en la base). Es la única que suma bien una caja
//     de damasco con un bin de sandía. NO es la plata cobrada: con lo cobrado, el que paga más
//     «sería más grande» —los dos ejes quedarían atados— y la consignación sin precio no
//     pesaría nada.
//   · KILOS: para mirar una familia (el kilo de sandía y el de cereza no valen lo mismo). Sale
//     de lo cargado en «Kilos por bulto» o de lo que dice el envase.
//   · BULTOS: para un producto, o una familia de cajas parecidas.
//
// LA LÍNEA DEL VOLUMEN parte a TODOS los clientes de lo que se está mirando —también a los que
// quedan afuera de la matriz y a los que no están elegidos—: así el cuadrante de un cliente no
// cambia por mirar sólo a los elegidos. Dos maneras: la MEDIANA (mitad y mitad) o el 80% (a la
// derecha quedan los más grandes que juntos llevan el 80% del volumen: el Pareto). Nunca el
// promedio: un cliente gigante lo arrastra y deja a casi todos del lado de los chicos.
//
// LOS CUATRO CUADRANTES:
//   · CUIDAR (mucho volumen, paga más): los mejores. Atenderlos primero.
//   · NEGOCIAR (mucho volumen, paga menos): puede ser un descuento por volumen; si no se
//     justifica, es plata que se va. Es donde más plata hay en juego.
//   · HACER CRECER (poco volumen, paga más): pagan bien y llevan poco.
//   · REVISAR (poco volumen, paga menos): llevan poco y pagan menos.
// Un punto HUECO no se puede dar por cierto todavía: poca base, más de la mitad de lo suyo
// sin precio, o una diferencia que cabe en el margen. Está ahí para no esconderlo, no para
// decidir con él.
//
// CON «COMPARAR: CLUSTERS» (V1166, contrato en AN/specs/CLUSTERS_BASE.md) cada punto es un
// cluster: su volumen es la suma del de sus clientes y su precio, el índice de la base contra los
// clientes de AFUERA de él (porUnidad y comparables ya lo dan por unidad; un cluster nunca se
// compara contra sí mismo y un cliente compartido no se resta dos veces). Cambian dos cosas:
//   · LA LÍNEA DEL VOLUMEN se calcula entre los clusters que se dibujan, no entre todos los
//     clientes: con clientes, el cuadrante de uno no tiene que cambiar por mirar sólo a los
//     elegidos; con clusters, la pregunta es cuál de ESTOS grupos es grande, y un cluster no se
//     puede poner en la misma vara que un cliente suelto.
//   · Un cliente que está en dos clusters suma su volumen en los dos: los volúmenes de los
//     clusters no suman el total, y se avisa. Por eso la parte del volumen de cada cuadrante se
//     cuenta en CLIENTES DISTINTOS (cada cliente una vez), sobre el volumen de todos los clientes.
// «Sólo los del cluster X» (base 'c:<id>') llega como «sólo los elegidos» con los clientes del
// cluster como elegidos: las cuentas son las mismas, cambian los textos (ctx.baseTxt).
// Desde la V1168 entran SÓLO los clusters elegidos arriba: el que se saca no es punto ni va a la tabla.
// Con «Contra: sólo los clusters elegidos», cada uno se compara contra los clientes de los otros
// elegidos que no están en él: lo dicen la nota y el aviso de la base (ctx.avisoBase, del catálogo).
// Con un solo elegido, el vacío dice cómo salir (elegir más arriba) o la razón de ese cluster: «Armá
// otro cluster» queda para cuando de verdad hay uno solo y no se sacó ninguno.

import {
  cerrarSuma, comparables, porCliente, mediana, sumar, fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice,
  escalaLineal, escalaLog, ejeX, ejeY, lineaRef, punto, texto, ubicarEtiquetas, svgDoc, tablaHtml,
  kpi, resultado, sinDatos, tipCliente, COLOR, corto, esc, anchoTexto, NIVEL_MARGEN, nivelTxt,
  TABLA_ANGOSTA,
} from './sg_precios_analisis.js';

export const CUADRANTES = {
  cuidar: { t: 'Cuidar', d: 'Llevan mucho y pagan más que los demás por lo mismo: los que hay que atender primero.' },
  negociar: { t: 'Negociar', d: 'Llevan mucho pero pagan menos que los demás por lo mismo. Si no es un descuento que se justifica por el volumen, es plata que se va.' },
  crecer: { t: 'Hacer crecer', d: 'Pagan más que los demás pero llevan poco: ofrecerles más volumen y otros productos.' },
  revisar: { t: 'Revisar', d: 'Llevan poco y pagan menos: ver si conviene seguir con las mismas condiciones.' },
};
const ORDEN = ['cuidar', 'negociar', 'crecer', 'revisar'];

// Las tres maneras de medir el volumen. `de` lo saca del resumen del cliente (porCliente).
export const EJES = {
  valor: { de: (c) => c.vv, fmt: (v) => fmtPlataCorta(v), fmtLargo: (v) => fmtPlata(v),
    titulo: 'Volumen valorizado: cada bulto a lo que valía esa semana', tituloCorto: 'Volumen valorizado', col: 'Valorizado' },
  kg: { de: (c) => c.kg, fmt: (v) => fmtNum(v), fmtLargo: (v) => fmtNum(v) + ' kg',
    titulo: 'Volumen en kilos', tituloCorto: 'Kilos', col: 'Kilos' },
  bultos: { de: (c) => c.q, fmt: (v) => fmtNum(v), fmtLargo: (v) => fmtNum(v) + ' bultos',
    titulo: 'Volumen en bultos remitidos', tituloCorto: 'Bultos', col: 'Bultos' },
};

export const PARETO = 0.8;
// Dónde va la línea del volumen. Mediana: la mitad de los clientes a cada lado. Pareto: a la
// derecha, los más grandes que juntos llevan el 80% (el que lo completa, incluido). El que
// empata con el corte queda a la derecha: son igual de grandes y no se los puede separar.
export function corteVolumen(xs, modo = 'mediana') {
  const v = (xs || []).filter((x) => x > 0).sort((a, b) => b - a);
  if (!v.length) return null;
  if (modo === 'pareto') {
    const tot = sumar(v);
    let acc = 0;
    for (const x of v) { acc += x; if (acc >= tot * PARETO * (1 - 1e-12)) return x; }
    return v[v.length - 1];
  }
  return mediana(v);
}

export function cuadranteDe(x, indice, corteX) {
  // V1176: con la EQ, dos clientes con los mismos bultos en exacto (1.060 melones a ×7, en remitos distintos) pueden
  // diferir en el último decimal, y la mediana cae entre los dos: se compara la resta cerrada, como sin la EQ.
  const alto = cerrarSuma(x - corteX) >= 0;
  if (indice >= 100) return alto ? 'cuidar' : 'crecer';
  return alto ? 'negociar' : 'revisar';
}

// La tendencia: recta del índice contra log10(volumen), por cuadrados mínimos. Dice si a
// más volumen se cobra menos (pendiente negativa) y cuánto.
export function tendencia(puntos) {
  const p = puntos.filter((c) => c.x > 0 && Number.isFinite(c.indice));
  if (p.length < 4) return null;
  const xs = p.map((c) => Math.log10(c.x)), ys = p.map((c) => c.indice);
  const mx = sumar(xs) / xs.length, my = sumar(ys) / ys.length;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  if (!(sxx > 0)) return null;
  const b = sxy / sxx, a = my - b * mx;
  return { a, b, porDiezVeces: b };   // cuánto cambia el índice cuando el volumen se multiplica por 10
}

const CUANDO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };

// «cliente» o «cluster», según lo que se compara (d.unidad).
const uTxt = (d, n) => (d.unidad === 'clusters' ? (n === 1 ? 'cluster' : 'clusters') : (n === 1 ? 'cliente' : 'clientes'));
const uN = (d, n) => n + ' ' + uTxt(d, n);

// Por qué un cliente (o un cluster) con remitos no tiene punto. Lo que se dice tiene que ser LA
// razón: con «comparar sólo contra los elegidos», decir «nadie más llevó lo mismo» sería falso.
// ctx.ningunOtroTxt lo dice según la base: «nadie más», «ningún otro elegido», «ningún otro del
// cluster «X»», «nadie de afuera del cluster»...
function motivoAfuera(c, o, x, ctx, eje) {
  if (!(c.qP > 0)) {
    return c.qRaro > 0 && !(c.qSin > 0) ? 'su precio quedó afuera por raro (ver el aviso)' : 'todo sin precio todavía';
  }
  if (!o || o.indice == null) {
    const cuando = CUANDO[ctx.momento] || 'en el mismo momento';
    if (ctx.baseRestringida) return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
    if (ctx.minOtros > 1) {
      return 'nunca hubo ' + ctx.minOtros + (ctx.unidad === 'clusters' ? ' clientes de afuera del cluster' : ' clientes más') + ' con lo mismo ' + cuando;
    }
    return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
  }
  if (eje === 'kg') return 'sus bultos no tienen los kilos cargados';
  return 'sus bultos no se pueden valorizar';
}

// Contra quién se compara cada cluster, según «Contra» (V1168): con «todos los demás clientes», los
// clientes de afuera de él; con «sólo los clusters elegidos», los de los otros clusters elegidos que no
// están en él (ctx.otrosTxt). Es lo que dice el aviso de la base (ctx.avisoBase, lo pone el catálogo):
// una nota que dijera «los de afuera» con la base acotada lo contradiría.
const contraQuien = (d) => (d.baseRestringida && d.otrosTxt ? d.otrosTxt + ' que no están en él' : 'los clientes de afuera de él');

// Por qué no hay ningún cluster para ubicar. Desde la V1168 entran sólo los clusters elegidos arriba, y
// uno solo ya no quiere decir que haya un solo cluster armado. «Armá otro cluster» queda para cuando de
// verdad es así: con uno solo y ninguno sacado. Si se sacaron: con «Contra: sólo los clusters elegidos»,
// que necesita dos, elegir más arriba; con «Contra: todos», el que quedó se compara contra los clientes
// de afuera, así que se dice SU razón (la misma de la tabla) o que no tiene remitos.
function vacioDeClusters(d) {
  if (d.nUnidades < 2 && !d.sacados) {
    return 'Para comparar clusters hacen falta al menos dos clusters con remitos (los clientes que no están en ningún cluster cuentan como «Sin cluster»). Armá otro cluster, o probá con otras fechas.';
  }
  // Sin ninguno elegido con remitos se dice eso (abajo): comparar contra todos no lo arregla. Con dos
  // elegidos y uno sin remitos, falta uno que tenga.
  if (d.nUnidades === 1 && d.baseRestringida) {
    return 'Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos, así que hacen falta al menos dos elegidos con remitos en lo que se está mirando. '
      + (d.nElegidos < 2 ? 'Elegí arriba al menos dos clusters' : 'Elegí arriba otro cluster que tenga remitos') + ', o compará contra todos los demás.';
  }
  if (d.nUnidades === 1 && d.afuera.length === 1) {
    return '«' + d.afuera[0].nombre + '» tiene remitos, pero no se puede ubicar: ' + d.afuera[0].motivo + '. Probá con «el mismo mes» o con más fechas, o agregá arriba otro cluster.';
  }
  if (d.nUnidades === 0) {
    return (d.nElegidos > 1 ? 'Los ' + d.nElegidos + ' clusters elegidos arriba no tienen' : 'El cluster elegido arriba no tiene')
      + ' remitos en lo que se está mirando. Probá con otras fechas, o agregá arriba otro cluster.';
  }
  return 'Hay ' + uN(d, d.afuera.length) + ' con remitos, pero ninguno se puede comparar: o está todo sin precio todavía, o '
    + (d.ningunOtroTxt || 'nadie de afuera del cluster') + ' llevó lo mismo en el mismo momento. Probá con «el mismo mes» o con más fechas.';
}

const matriz = {
  id: 'matriz',
  titulo: 'Matriz volumen × precio',
  corto: 'Matriz 4 cuadrantes',
  grupo: 'precio',
  orden: 1,
  origen: 'McKinsey, «The Price Advantage» (Marn, Roegner y Zawada): la nube precio-volumen; partida en cuatro como la matriz de cartera de clientes que usan las consultoras comerciales.',
  pregunta: '¿Dónde cae cada cliente: lleva mucho o poco, y paga más o menos que los demás por lo mismo?',
  comoSeLee: [
    'Cada punto es un cliente. **Hacia la derecha**, más volumen; **hacia arriba**, paga más que los demás por el mismo producto en la misma semana.',
    'La línea horizontal es **100 = lo que pagan los demás**. 110 es 10% más; 92 es 8% menos.',
    'La línea vertical parte a los clientes por volumen: con «Mediana», mitad y mitad; con «80% del volumen», a la derecha quedan los más grandes, que juntos llevan el 80%.',
    'El volumen **valorizado** pone cada bulto a lo que valía esa semana: así se suman familias distintas. Para una sola familia sirven también los kilos o los bultos.',
    'Un punto **hueco** tiene poca base, más de la mitad de lo suyo todavía sin precio, o una diferencia que puede ser casualidad: no decidir con él todavía.',
    'Un clic en un punto abre la ficha del cliente, producto por producto.',
  ],
  usa: ['momento', 'base'],
  unidades: ['clientes', 'clusters'],
  necesita: ['kg'],
  controles: [
    { id: 'ejeX', t: 'Volumen en', tipo: 'seg', def: 'valor', opciones: [{ v: 'valor', t: 'Valorizado' }, { v: 'kg', t: 'Kilos' }, { v: 'bultos', t: 'Bultos' }] },
    { id: 'corte', t: 'Línea del volumen', tipo: 'seg', def: 'mediana', opciones: [{ v: 'mediana', t: 'Mediana' }, { v: 'pareto', t: '80% del volumen' }] },
    // Sólo comparando clientes (V1168): con clusters entran sólo los elegidos arriba, así que «Sólo los
    // elegidos» no cambiaría nada. La pantalla no lo muestra y opcionesDe lo deja en «todos».
    { id: 'quienes', t: 'Clientes', tipo: 'seg', def: 'todos', unidades: ['clientes'], opciones: [{ v: 'todos', t: 'Todos' }, { v: 'elegidos', t: 'Sólo los elegidos' }] },
    { id: 'margen', t: 'Margen de error', tipo: 'seg', def: 'no', opciones: [{ v: 'no', t: 'No' }, { v: 'si', t: 'Mostrar' }] },
    { id: 'tendencia', t: 'Tendencia', tipo: 'seg', def: 'no', opciones: [{ v: 'no', t: 'No' }, { v: 'si', t: 'Mostrar' }] },
  ],

  analizar(ctx, op = {}) {
    const comp = comparables(ctx);
    const pc = porCliente(ctx);
    const eje = EJES[op.ejeX] ? op.ejeX : 'valor';
    const E = EJES[eje];
    const corte = op.corte === 'pareto' ? 'pareto' : 'mediana';
    // Con «comparar sólo contra los elegidos» los demás no tienen índice: no son puntos, y
    // tampoco van a la tabla como «afuera» con una razón que no es la de ellos.
    const soloElegidos = op.quienes === 'elegidos' || ctx.baseRestringida;
    const porClusters = ctx.unidad === 'clusters';
    const puntos = [], afuera = [];
    let noElegidos = 0;
    const todos = [...pc.values()];
    for (const c of todos) {
      const seguido = ctx.esSeguido(c.clave);
      if (soloElegidos && !seguido) { noElegidos++; continue; }
      const o = comp.get(c.clave);
      const x = E.de(c);
      if (!o || o.indice == null || !(x > 0)) {
        afuera.push({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, x: x > 0 ? x : null,
          seguido, motivo: motivoAfuera(c, o, x, ctx, eje) });
        continue;
      }
      puntos.push({ ...o, x, q: c.q, qP: c.qP, qSin: c.qSin, imp: c.imp, vv: c.vv, kg: c.kg, qSinKg: c.qSinKg,
        remitos: c.remitos, seguido });
    }
    // La línea del volumen: con clientes, entre TODOS; con clusters, entre los que se dibujan
    // (ver arriba).
    const xsTodos = porClusters ? puntos.map((p) => p.x) : todos.map((c) => E.de(c)).filter((x) => x > 0);
    const corteX = corteVolumen(xsTodos, corte);
    for (const p of puntos) p.cuadrante = cuadranteDe(p.x, p.indice, corteX);
    // Con clusters, la parte del volumen de un cuadrante se cuenta en clientes DISTINTOS: un
    // cliente de dos clusters del mismo cuadrante cuenta una vez. Y el total es el de todos los
    // clientes, como con clientes.
    const volCli = porClusters ? porCliente(ctx.comoClientes()) : null;
    const volDeClientes = (ks) => sumar([...ks], (k) => { const c = volCli.get(k); const v = c ? E.de(c) : 0; return v > 0 ? v : 0; });
    const volDeUnidades = (us) => { const ks = new Set(); for (const u of us) for (const k of ctx.miembros(u)) ks.add(k); return volDeClientes(ks); };
    const por = {};
    for (const k of ORDEN) {
      const ps = puntos.filter((p) => p.cuadrante === k);
      por[k] = { n: ps.length, x: porClusters ? volDeUnidades(ps.map((p) => p.clave)) : sumar(ps, (p) => p.x),
        brecha: sumar(ps, (p) => p.brecha), firmes: ps.filter((p) => p.solido).length };
    }
    // Los clientes que están en más de un cluster del dibujo: su volumen cuenta en cada uno.
    const compartidos = new Set();
    if (porClusters) {
      const us = puntos.map((p) => p.clave);
      for (let i = 0; i < us.length; i++) {
        for (let j = i + 1; j < us.length; j++) for (const k of ctx.comparten(us[i], us[j])) if (volCli.has(k)) compartidos.add(k);
      }
    }
    const mirados = soloElegidos ? todos.filter((c) => ctx.esSeguido(c.clave)) : todos;
    const qPMirados = sumar(mirados, (c) => c.qP);
    // Los bultos remitidos, sin kilos o sin valor se dicen en bultos de VERDAD: con clusters, de los
    // clientes de los clusters mirados, cada uno una vez (sumar los clusters contaría dos veces los
    // bultos de un cliente que está en dos).
    let miradosVol = mirados;
    if (porClusters) {
      const ks = new Set();
      for (const c of mirados) for (const k of ctx.miembros(c.clave)) if (volCli.has(k)) ks.add(k);
      miradosVol = [...ks].map((k) => volCli.get(k));
    }
    const familias = new Set(ctx.filas.map((r) => r.familia)).size;
    return {
      eje, corte, corteX, puntos, afuera, por,
      totX: porClusters ? volDeClientes(volCli.keys()) : sumar(xsTodos),
      nClientes: xsTodos.length,
      cobertura: qPMirados > 0 ? sumar(puntos, (p) => p.qComp) / qPMirados : 0,
      tendencia: tendencia(puntos),
      momento: ctx.momento, base: ctx.base, soloElegidos, noElegidos, nElegidos: ctx.seguidos.length,
      // Lo que se compara y contra quién, para los textos (dibujar no recibe siempre el ctx).
      unidad: ctx.unidad, baseRestringida: ctx.baseRestringida, baseTxt: ctx.baseTxt,
      baseCluster: ctx.baseCluster ? ctx.baseCluster.nombre : null,
      // Con clusters (V1168) entran sólo los elegidos arriba: cuántos se sacaron (con uno solo, la salida
      // es elegir más arriba y no armar otro cluster) y contra quién se compara cada uno con esta base.
      sacados: (ctx.sacados || []).length, otrosTxt: ctx.otrosTxt, ningunOtroTxt: ctx.ningunOtroTxt,
      nUnidades: todos.length,
      nElegidosConRemitos: todos.filter((c) => ctx.esSeguido(c.clave)).length,
      compartidos: compartidos.size,
      familias,
      qTot: cerrarSuma(sumar(miradosVol, (c) => c.q)),
      qSinKg: cerrarSuma(sumar(miradosVol, (c) => c.qSinKg)),
      qSinValor: cerrarSuma(sumar(miradosVol, (c) => c.qSinValor)),
    };
  },

  dibujar(d, { ancho = 900, op = {} } = {}) {
    const E = EJES[d.eje] || EJES.valor;
    if (!d.puntos.length) {
      if (d.unidad === 'clusters') return sinDatos('No hay clusters para ubicar', vacioDeClusters(d));
      if (d.baseCluster && d.nElegidosConRemitos < 2) {
        return sinDatos('No hay con quién comparar adentro del cluster',
          'El cluster «' + d.baseCluster + '» necesita al menos dos clientes con remitos en lo que se está mirando para comparar a sus clientes entre ellos.');
      }
      if (d.soloElegidos && !d.nElegidos) {
        return sinDatos('No hay clientes elegidos',
          'Para mirar sólo a los elegidos, primero hay que elegir algunos clientes arriba, en «Clientes elegidos».');
      }
      return sinDatos('No hay clientes para ubicar',
        d.afuera.length
          ? 'Hay ' + d.afuera.length + ' cliente(s) con remitos, pero ninguno se puede comparar: o está todo sin precio todavía, o nadie más llevó lo mismo en el mismo momento. Probá con «el mismo mes» o con más fechas.'
          : 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    }
    const W = Math.max(360, Math.min(1800, Math.round(ancho)));
    const H = Math.round(Math.max(380, Math.min(640, W * 0.58)));
    const M = { l: 70, r: 18, t: 34, b: 56 };
    const X0 = M.l, X1 = W - M.r, Y0 = M.t, Y1 = H - M.b;

    // El eje del volumen: logarítmico si va de muy poco a mucho (lo normal: pocos clientes
    // grandes y muchos chicos), para que los chicos no queden todos apilados contra el borde.
    const xs = d.puntos.map((p) => p.x);
    const xmin = Math.min(...xs), xmax = Math.max(...xs);
    const log = xmax / Math.max(xmin, 1e-9) > 30;
    const sx = log ? escalaLog(xmin / 1.35, xmax * 1.35, X0, X1) : escalaLineal(0, xmax * 1.06, X0, X1);

    // El eje del precio: incluye el 100 siempre; recorta los extremos raros (se dibujan en el
    // borde con una flechita y su número real en el globito).
    const conMargen = op.margen === 'si';
    const ys = d.puntos.flatMap((p) => (conMargen && p.ic ? [p.indice, p.ic.lo, p.ic.hi] : [p.indice]));
    let ymin = Math.min(100, ...ys), ymax = Math.max(100, ...ys);
    ymin = Math.max(ymin, 50); ymax = Math.min(ymax, 200);
    const pad = Math.max(3, (ymax - ymin) * 0.08);
    ymin = Math.max(0, ymin - pad); ymax = ymax + pad;
    if (ymax - 100 < 8) ymax = 108;
    if (100 - ymin < 8) ymin = 92;
    const sy = escalaLineal(ymin, ymax, Y1, Y0);
    const yDe = (v) => sy(Math.max(ymin, Math.min(ymax, v)));

    let s = '';
    s += ejeY(sy, { x: X0, x1: X1, ticks: sy.ticks(6), fmt: (v) => fmtNum(v), titulo: 'Precio comparable (100 = los demás)' });
    const largo = X1 - X0 > 460;
    s += ejeX(sx, { y: Y1, y0: Y0, ticks: log ? sx.ticks() : sx.ticks(6), fmt: E.fmt,
      titulo: (largo ? E.titulo : E.tituloCorto) + (log ? (largo ? ' (escala logarítmica)' : ' (log.)') : '') });

    // Las dos líneas que parten la matriz. La vertical va ENTRE el último de los chicos y el
    // primero de los grandes, así ningún punto queda encima de la línea sin saber de qué lado
    // está. Su rótulo va arriba, afuera del dibujo: adentro chocaba con los cuadrantes.
    const grandes = xs.filter((x) => cerrarSuma(x - d.corteX) >= 0), chicos = xs.filter((x) => cerrarSuma(x - d.corteX) < 0);
    let xLinea = d.corteX;
    if (grandes.length && chicos.length) {
      const a = Math.min(...grandes), b = Math.max(...chicos);
      xLinea = log ? Math.sqrt(a * b) : (a + b) / 2;
    }
    const xc = Math.max(X0, Math.min(X1, sx(xLinea))), yc = sy(100);
    s += lineaRef(X0, yc, X1, yc, 'Los demás = 100', { ancla: 'end', dx: -4, dy: -5 });
    s += lineaRef(xc, Y0, xc, Y1, '');
    const rotulo = (d.corte === 'pareto' ? 'Hacen el 80%: desde ' : 'Mediana: ') + E.fmt(d.corteX);
    const wR = anchoTexto(rotulo, 11);
    s += texto(Math.max(X0 + wR / 2, Math.min(X1 - wR / 2, xc)), Y0 - 9, rotulo, { tam: 11, color: COLOR.tinta2, ancla: 'middle', peso: 600, halo: true });

    // Los nombres de los cuadrantes, en las esquinas, con cuántos clientes caen. Si un punto cae
    // justo ahí (en la esquina suelen estar los extremos: el más grande, el que menos paga), el
    // rótulo se corre hacia adentro de su cuadrante hasta encontrar lugar: un rótulo no tapa un
    // cliente.
    const pts = d.puntos.map((p) => ({ x: sx(p.x), y: yDe(p.indice) }));
    const cajasEsquina = [];
    const esquina = (k, x, y, ancla, paso) => {
      const q = d.por[k];
      const t1 = CUADRANTES[k].t.toUpperCase(), t2 = uN(d, q.n);
      const w = Math.max(anchoTexto(t1, 11.5) * 1.06, anchoTexto(t2, 11));
      const bx = ancla === 'end' ? x - w : x;
      const libre = (yy) => !pts.some((p) => p.x > bx - 7 && p.x < bx + w + 7 && p.y > yy - 18 && p.y < yy + 24);
      let yy = y;
      for (let i = 1; !libre(yy) && i < 12; i++) {
        const prueba = y + paso * i;
        if (paso > 0 ? prueba + 20 > yc - 6 : prueba - 14 < yc + 6) break;
        if (libre(prueba)) { yy = prueba; break; }
      }
      cajasEsquina.push({ x: bx - 2, y: yy - 13, w: w + 4, h: 32 });
      return texto(x, yy, t1, { tam: 11.5, color: COLOR.tinta, ancla, peso: 700, halo: true })
        + texto(x, yy + 14, t2, { tam: 11, color: COLOR.tinta2, ancla, halo: true });
    };
    const rotulosEsquina = esquina('crecer', X0 + 8, Y0 + 14, 'start', 16) + esquina('cuidar', X1 - 8, Y0 + 14, 'end', 16)
      + esquina('revisar', X0 + 8, Y1 - 22, 'start', -16) + esquina('negociar', X1 - 8, Y1 - 22, 'end', -16);
    s += rotulosEsquina;

    // La tendencia (si se pidió): una recta fina en tinta secundaria, con lo que dice.
    if (op.tendencia === 'si' && d.tendencia) {
      const t = d.tendencia;
      const xa = sx.d[0], xb = sx.d[1];
      const f = (x) => t.a + t.b * Math.log10(Math.max(x, 1e-9));
      if (log) {
        s += '<line x1="' + sx(xa) + '" y1="' + yDe(f(xa)) + '" x2="' + sx(xb) + '" y2="' + yDe(f(xb)) + '" stroke="' + COLOR.tinta2 + '" stroke-width="1.5"/>';
      } else {
        let dd = '';
        for (let i = 0; i <= 40; i++) {
          const x = Math.max(xmin, xa + (xb - xa) * i / 40);
          dd += (dd ? 'L' : 'M') + sx(x).toFixed(1) + ',' + yDe(f(x)).toFixed(1);
        }
        s += '<path d="' + dd + '" fill="none" stroke="' + COLOR.tinta2 + '" stroke-width="1.5"/>';
      }
    }

    // El margen de error, detrás de los puntos.
    if (conMargen) {
      for (const p of d.puntos) {
        if (!p.ic) continue;
        const c = p.indice >= 100 ? COLOR.mas : COLOR.menos;
        s += '<line x1="' + sx(p.x).toFixed(1) + '" x2="' + sx(p.x).toFixed(1) + '" y1="' + yDe(p.ic.lo).toFixed(1) + '" y2="' + yDe(p.ic.hi).toFixed(1)
          + '" stroke="' + c + '" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>';
      }
    }

    // Los puntos: primero los dudosos (quedan abajo), después los firmes; el más chico encima.
    const volTxt = (p) => {
      if (d.eje === 'valor') return 'Volumen valorizado: ' + fmtPlata(p.vv);
      if (d.eje === 'kg') return 'Kilos: ' + fmtNum(p.kg) + (p.qSinKg > 0 ? ' (' + fmtNum(p.qSinKg) + ' bultos sin kilos, no cuentan)' : '');
      return null;   // los bultos ya los dice el globito
    };
    const orden = d.puntos.slice().sort((a, b) => (a.solido - b.solido) || (b.x - a.x));
    const ocupados = cajasEsquina.slice();
    for (const p of orden) {
      const x = sx(p.x), y = yDe(p.indice);
      const fuera = p.indice > ymax || p.indice < ymin;
      const extra = [volTxt(p), 'Cuadrante: ' + CUADRANTES[p.cuadrante].t + (fuera ? ' (el punto está en el borde: fuera de escala)' : '')].filter(Boolean);
      s += punto(x, y, { r: 5.5, color: p.indice >= 100 ? COLOR.mas : COLOR.menos, hueco: !p.solido, tip: tipCliente(p, extra), clave: p.clave });
      if (fuera) s += texto(x + 9, y + 4, p.indice > ymax ? '▲' : '▼', { tam: 10, color: COLOR.tinta2 });
      ocupados.push({ x: x - 7, y: y - 7, w: 14, h: 14 });
    }

    // Los nombres, sólo de algunos (con todos no se lee ninguno): los elegidos, los diez de más
    // volumen, el que más paga y el que menos, y los tres con más plata de más o de menos. El
    // resto está en el globito y en la tabla.
    const prio = d.puntos.slice().sort((a, b) => (b.seguido - a.seguido) || (b.x - a.x));
    const extremos = [...d.puntos].sort((a, b) => b.indice - a.indice);
    const porPlata = [...d.puntos].sort((a, b) => Math.abs(b.brecha) - Math.abs(a.brecha));
    const cand = [];
    const ya = new Set();
    const sumarCand = (p) => { if (!ya.has(p.clave)) { ya.add(p.clave); cand.push({ x: sx(p.x), y: yDe(p.indice), r: 6, texto: corto(p.nombre, 24), clave: p.clave }); } };
    prio.filter((p) => p.seguido).forEach(sumarCand);
    prio.slice(0, 10).forEach(sumarCand);
    if (extremos.length) { sumarCand(extremos[0]); sumarCand(extremos[extremos.length - 1]); }
    porPlata.slice(0, 3).forEach(sumarCand);
    for (const e of ubicarEtiquetas(cand, { x0: X0 + 2, y0: Y0 + 2, x1: X1 - 2, y1: Y1 - 2 }, ocupados)) {
      s += texto(e.x, e.y, e.texto, { tam: 11, color: COLOR.tinta, ancla: e.ancla, halo: true, clase: 'cpr-lbl-pt' });
    }

    const svg = svgDoc({ ancho: W, alto: H, titulo: 'Matriz volumen × precio de ' + uN(d, d.puntos.length),
      desc: 'Cada punto es un ' + uTxt(d, 1) + ': hacia la derecha más volumen, hacia arriba paga más que los demás por lo mismo.', cuerpo: s });

    // ── Las fichas de arriba ──
    const neg = d.por.negociar, cui = d.por.cuidar;
    const kpis = [
      kpi(d.unidad === 'clusters' ? 'Clusters en la matriz' : 'Clientes en la matriz', fmtNum(d.puntos.length), d.afuera.length ? d.afuera.length + ' sin con quién comparar (abajo, en la tabla)' : 'todos los que tienen precio'),
      kpi('Bultos comparables', fmtPct(d.cobertura * 100), 'de los bultos con precio encontraron con quién compararse'),
      kpi('Cuidar', uN(d, cui.n), (d.totX > 0 ? fmtPct(cui.x / d.totX * 100) : '—') + ' del volumen de todos los clientes', 'mas'),
      kpi('Negociar', uN(d, neg.n), neg.brecha < 0 ? (neg.n === 1 ? 'pagó ' : 'pagaron ') + fmtPlata(-neg.brecha) + ' menos que los demás por lo mismo' : 'sin plata de menos', 'menos'),
    ];

    // ── La tabla ──
    const angosta = ancho < TABLA_ANGOSTA;
    const fP = angosta ? fmtPlataCorta : fmtPlata;
    const fX = angosta || d.eje !== 'valor' ? E.fmt : E.fmtLargo;
    const confLargo = (p) => (p.pocaBase ? 'Poca base' : p.provisorio ? 'Provisorio: falta precio' : p.firme ? 'Firme' : 'Puede ser casualidad');
    const confianza = (p) => (angosta ? { t: p.pocaBase ? 'Poca base' : p.provisorio ? 'Provisorio' : p.firme ? 'Firme' : 'Dudoso', tip: confLargo(p) } : confLargo(p));
    const filas = [];
    const ordenTabla = d.puntos.slice().sort((a, b) => (ORDEN.indexOf(a.cuadrante) - ORDEN.indexOf(b.cuadrante)) || (b.x - a.x));
    for (const p of ordenTabla) {
      filas.push({ clave: p.clave, clase: p.solido ? '' : 'cpr-at-dudoso', celdas: [
        { h: '<a class="cpr-at-cli" data-clave="' + esc(p.clave) + '" title="' + esc(p.nombre) + '">' + esc(p.nombre) + '</a>' },
        CUADRANTES[p.cuadrante].t,
        fX(p.x),
        { h: '<b>' + fmtIndice(p.indice) + '</b>' },
        p.ic ? fmtIndice(p.ic.lo) + ' a ' + fmtIndice(p.ic.hi) : '—',
        { h: '<span style="color:' + (p.brecha >= 0 ? COLOR.mas : COLOR.menos) + '">' + (p.brecha >= 0 ? '+' : '−') + esc(fP(Math.abs(p.brecha))) + '</span>' },
        fmtNum(p.qComp) + ' b. (' + fmtPct(p.cobertura * 100) + ')',
        confianza(p),
      ] });
    }
    for (const a of d.afuera) {
      filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
        { h: '<a class="cpr-at-cli" data-clave="' + esc(a.clave) + '" title="' + esc(a.nombre) + '">' + esc(a.nombre) + '</a>' },
        'Afuera', a.x ? fX(a.x) : '—', '—', '—', '—', '—', a.motivo,
      ] });
    }
    const nivel = fmtPct(NIVEL_MARGEN * 100);
    const tabla = tablaHtml({
      ancho,
      columnas: [
        { t: d.unidad === 'clusters' ? 'Cluster' : 'Cliente', a: 'l', w: '22%' },
        { t: 'Cuadrante', a: 'l', w: '12%' },
        { t: E.col, a: 'r', w: '12%', tip: d.eje === 'valor' ? 'Cada bulto a lo que se pagó por lo mismo esa semana, entre todos los clientes' : '' },
        { t: 'Índice', a: 'r', w: '8%', tip: '100 = lo que pagan los demás por lo mismo, en el mismo momento' },
        { t: 'Margen ' + nivel, a: 'r', w: '12%', chica: false, tip: 'Entre estos dos números está el índice ' + nivelTxt() + ': lo que puede moverse por casualidad' },
        { t: angosta ? 'De más/menos' : 'De más / de menos', a: 'r', w: '12%', tip: 'Lo que pagó contra lo que habrían pagado los demás por lo mismo' },
        { t: 'Base comparable', a: 'r', w: '12%', chica: false, tip: 'Bultos que encontraron con quién compararse (y qué parte de lo que tiene precio son)' },
        { t: 'Confianza', a: 'l', w: '10%', partir: true },
      ],
      filas,
    });

    // ── Lo que hay que saber ──
    const avisos = [];
    // Con clusters no hay «no elegidos» desde la V1168 (entran sólo los elegidos arriba): la base acotada
    // con clusters sacados la avisa el catálogo, igual en todas las herramientas (ctx.avisoBase).
    if (d.soloElegidos && d.noElegidos > 0 && d.unidad !== 'clusters') {
      if (d.baseCluster) {
        avisos.push('Se compara **sólo contra ' + d.baseTxt + '**: en la matriz están sus clientes solos, cada uno contra los otros del cluster. ' + (d.noElegidos === 1 ? 'El otro cliente no entra' : 'Los otros ' + fmtNum(d.noElegidos) + ' clientes no entran') + '; la línea del volumen igual los cuenta, para que el cuadrante no cambie.');
      } else {
        avisos.push(d.baseRestringida
          ? 'Se compara **sólo contra los clientes elegidos**: en la matriz están ellos solos, cada uno contra los otros elegidos. Los otros ' + fmtNum(d.noElegidos) + ' clientes no entran; la línea del volumen igual los cuenta, para que el cuadrante no cambie.'
          : 'Se muestran **sólo los elegidos**, cada uno contra todos los demás clientes. La línea del volumen se calcula con todos (' + fmtNum(d.nClientes) + ' clientes), para que el cuadrante de cada uno no cambie.');
      }
    }
    if (d.unidad === 'clusters' && d.compartidos > 0) {
      avisos.push((d.compartidos === 1 ? '**1 cliente está** en más de un cluster del dibujo: su volumen cuenta' : '**' + fmtNum(d.compartidos) + ' clientes están** en más de un cluster del dibujo: el volumen de cada uno cuenta')
        + ' en todos sus clusters, así que los volúmenes de los clusters no suman el total. En el precio, cada cluster se compara sólo contra ' + contraQuien(d) + '.');
    }
    if ((d.eje === 'bultos' || d.eje === 'kg') && d.familias > 1) {
      avisos.push('Se están sumando **' + (d.eje === 'kg' ? 'kilos' : 'bultos') + ' de ' + d.familias + ' familias distintas**: '
        + (d.eje === 'kg' ? 'un kilo de cereza y uno de sandía pesan lo mismo' : 'un bin de sandía y una caja de damasco cuentan igual')
        + ' en el volumen. Para mezclar familias, mejor «Valorizado»; si no, elegí una familia.');
    }
    if (d.eje === 'kg' && d.qSinKg > 0) {
      avisos.push('**' + fmtNum(d.qSinKg) + ' bultos** (' + fmtPct(d.qSinKg / Math.max(d.qTot, 1) * 100) + ' de lo remitido) no tienen los kilos: no cuentan en el volumen. Se cargan en «Kilos por bulto».');
    }
    if (d.eje === 'valor' && d.qSinValor > 0) {
      avisos.push('**' + fmtNum(d.qSinValor) + ' bultos** no se pudieron valorizar: de ese producto no hay ningún precio en lo que se está mirando. No cuentan en el volumen.');
    }
    const dudosos = d.puntos.filter((p) => !p.solido).length;
    if (dudosos > d.puntos.length / 2) avisos.push('Más de la mitad de los puntos son **huecos** (poca base, mucho sin precio todavía, o una diferencia que puede ser casualidad). Con más fechas, o con «el mismo mes», la comparación se afirma.');
    const notas = [];
    if (op.tendencia === 'si' && d.tendencia) {
      const b = d.tendencia.b;
      notas.push('**Tendencia:** cuando un ' + uTxt(d, 1) + ' lleva diez veces más, paga en promedio ' + fmtNum(Math.abs(b), 1)
        + ' puntos ' + (b < 0 ? 'menos' : 'más') + '. ' + (b < -1 ? 'Hay un descuento por volumen, aunque nadie lo haya escrito.' : b > 1 ? 'Los grandes pagan MÁS: el volumen no está comprando descuento.' : 'El volumen casi no cambia el precio.'));
    }
    if (d.unidad === 'clusters') {
      notas.push('**Clusters:** cada punto es un cluster. Su volumen es el de sus clientes juntos y su precio se compara contra ' + contraQuien(d) + '. La línea del volumen parte a los ' + uN(d, d.nClientes) + ' del dibujo.');
    }
    for (const k of ORDEN) if (d.por[k].n) notas.push('**' + CUADRANTES[k].t + ':** ' + CUADRANTES[k].d);
    const leyenda = [
      { color: COLOR.mas, t: 'Paga más que los demás por lo mismo' },
      { color: COLOR.menos, t: 'Paga menos' },
      { color: COLOR.tinta2, hueco: true, t: 'Hueco: no decidir con él todavía' },
    ];
    if (op.tendencia === 'si' && d.tendencia) leyenda.push({ color: COLOR.tinta2, linea: true, t: 'Tendencia' });
    return resultado({ svg, alto: H, kpis, tabla, avisos, notas, leyenda });
  },
};

export default matriz;
