// src/servicios/sg_precios_h_mcba.js
// ══ HERRAMIENTA · CONTRA EL MERCADO CENTRAL (V1165) ═══════════════════════════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto. Evaluá herramientas que usen empresas que hacen consultoría en
// administración de la venta... subilas todas».
//
// LA PREGUNTA: frente al Mercado Central, ¿cada cliente paga más o menos que el resto de la
// cartera por la misma fruta? ¿Y a cuánto de la moda del mercado vende la cartera?
//
// DE DÓNDE SALE. El «valor de mercado» del mercado terminal: el USDA (Market News, PACA) juzga un
// precio contra lo que valía esa fruta en el mercado mayorista ese día; GrubMarket mide así a cada
// cliente; Farris («Marketing Metrics») lo llama precio relativo. Acá el mercado es el Mercado
// Central de Buenos Aires, que publica cada día, por kilo, el máximo, la moda y el mínimo de cada
// especie, variedad, tamaño y calidad (los trae sg_mcba.js; llegan en ctx.fuentes.mcba).
//
// LA REFERENCIA: LA MODA DE ESA FRUTA ESA SEMANA. Para cada especie (= la familia) y cada semana (de
// lunes a domingo, la misma de la base): la mediana («lo del medio») de las modas por kilo de todas
// sus filas de esa semana —variedades, tamaños, calidades y días—. Nunca la fila «Prom.Esp.»: es el
// promedio SIMPLE de las modas del día (se verificó en 562 de 562 especie-días de noviembre) y en
// sandía promedia ceros.
//   · Por SEMANA y no por día: damasco, ciruela y melón traen de 1 a 5 filas por día, y la mediana
//     de una o dos filas salta con la variedad que entró ese día; la moda, en cambio, cambia poco de
//     un día a otro. Con la semana entera hay más filas y el número se queda quieto.
//   · Por ESPECIE y no por variedad: todavía no hay una tabla que diga qué variedad, tamaño y calidad
//     del Mercado Central es cada producto nuestro (es el nivel «D» de la ficha, «match débil»). Por
//     eso el NIVEL contra la moda es APROXIMADO: en noviembre, Elegido contra Comercial dio +27% y
//     Grande contra Mediano +20%.
//
// EL NIVEL («% de la moda») = 100 × Σ lo cobrado ÷ Σ (kilos × moda de esa fruta esa semana), sobre los
// renglones con precio que tienen kilos y mercado. De la cartera, de cada fruta y de cada cliente.
//
// CONTRA EL RESTO: lo que se compara entre clientes. El nivel de un cliente depende de qué frutas
// lleva (en sandía, por ejemplo, la cartera entera vende lejos de la moda), así que entre clientes
// se compara esto:
//     contra el resto = 100 × Σ lo que pagó ÷ Σ (kilos × moda × k)
// donde k es lo que cobró EL RESTO de la cartera (sin él) por cada peso de mercado, en la MISMA
// CELDA de la base: el mismo producto, en el mismo envase, en el mismo momento («Comparar en»).
// Es la referencia de la base (referenciaEnCelda) con el valor de mercado en el lugar de los bultos.
//   · Con «la misma semana» (o el mismo día) la moda es una sola dentro de la celda y se cancela: el
//     número es EXACTAMENTE el índice de la matriz y la plata es la de siempre (literal), sobre lo
//     que tiene kilos y mercado (lo que no, queda afuera y se dice).
//   · Con «el mismo mes» o «todo el período», cada venta se pone al lado del mercado de SU semana: el
//     que compró en la semana cara no parece que paga más por eso. Lo que el mercado no ajusta es que
//     la cartera cobre distinto contra él según la semana; y la plata ahí es estimada.
//   · k va por producto y envase, no por familia como decía la ficha: con k por familia, el que
//     lleva la caja de cubetas, que vale más por kilo, parecería pagar mejor sin pagar mejor.
// El margen de error es el de la base, con el mismo método (95%, sorteando semanas enteras, con el
// piso del vaivén de la cartera): margenIndice() y dispersion() sobre estas mismas celdas.
//
// EL DIBUJO. Cada cliente es una fila: un PUNTO en lo que pagó (% de la moda) y una RAYITA GRIS en lo
// que cobró el resto de la cartera por lo mismo (también % de la moda). Punto a la derecha de la
// rayita: paga más que el resto (verde azulado); a la izquierda, menos (rojo). La línea del 100 es
// la moda del mercado. Así se ven las dos cosas juntas: dónde está cada uno contra el mercado y
// contra el resto. El número de la derecha es «contra el resto».
// Y la otra vista, «La cartera semana a semana»: una línea por fruta (o por producto, si se eligió
// una familia) con el % de la moda de cada semana. Nunca un cliente al lado de otro ahí: los
// productos de una fruta se mezclan distinto en cada cliente.
//
// DEBAJO DE LO MÁS BARATO: los kilos vendidos por debajo del precio más bajo que tuvo esa fruta en el
// Mercado Central esa semana (el mínimo de todas sus filas). Es un hecho, no una estimación.
//
// LO QUE LA FICHA PEDÍA Y NO SE HACE (y por qué, en el resumen de la herramienta):
//   · emparejar por variedad, tamaño y calidad: falta la tabla de equivalencias;
//   · el desfase de 0 a 3 días elegido por correlación: con la moda de la semana no pesa;
//   · la posición dentro de la banda mínimo–máximo y la plata contra la moda: con el emparejamiento
//     por especie dirían más de lo que se sabe;
//   · la paridad con comisión y flete: es la herramienta «Bolsillo»;
//   · el semáforo con umbrales fijos (95 y 100): el margen de error ya separa lo firme de lo que
//     puede ser casualidad.
//
// UN BULTO EN $0 ES MERCADERÍA SIN PRECIO TODAVÍA (consignación sin liquidar): no entra en ningún
// precio. Y si a un cliente le falta liquidar más de la mitad, lo suyo es provisorio (hueco).
//
// CON CLUSTERS (V1166). Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar
// clientes dentro de un cluster o comparar clusters entre sí».
//   · «Comparar: Clusters»: cada fila es un cluster. El punto es lo que pagaron SUS clientes (% de la
//     moda) y la RAYITA GRIS es lo que cobraron los clientes DE AFUERA DEL CLUSTER por lo mismo. En
//     cada producto-semana, lo de los demás = el total de la cartera (cada cliente UNA vez) menos lo
//     del cluster: un cliente que está en dos clusters suma en lo suyo de los dos, nunca se resta dos
//     veces y ningún cluster se compara contra sí mismo (referenciaEnCelda con qPB/impB/nPB, como
//     las celdas de la base). El margen lleva el piso de la casualidad de los CLIENTES
//     (pisoDeClientes): un cluster junta clientes que no negocian juntos.
//   · «Sólo los del cluster X» (base 'c:<id>', comparando clientes): la base lo pasa como «sólo los
//     elegidos» con los clientes del cluster: la cartera son ellos y cada uno va contra los otros del
//     cluster. Cambian los textos, no las cuentas.
//
// CON CLUSTERS SACADOS ARRIBA (V1168). Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los
// saca del gráfico de abajo». Las filas son sólo los clusters elegidos; los clientes de los sacados
// siguen en la base (ctx.enBase mira al cliente), así que:
//   · con «Contra: todos los demás clientes», la rayita de cada uno sigue siendo lo de TODOS los de
//     afuera, también los de un cluster sacado, y LA CARTERA es la base entera: su nivel, sus frutas y
//     «La cartera semana a semana» no cambian al sacar uno. Se dice donde se habla de ella («todos los
//     clientes, también los de los clusters que sacaste arriba»): si no, parece que sacarlo no hizo nada;
//   · con «Contra: sólo los clusters elegidos» y alguno sacado, la cartera son los clientes de los
//     elegidos y cada uno va contra los de los otros elegidos. Se avisa aunque ya no haya «N no
//     elegidos» que contar, y «el resto» se nombra así (ctx.otrosTxt) en las notas, la leyenda y los
//     globitos;
//   · un solo cluster elegido no quiere decir que no haya nadie afuera: si no se lo puede comparar, se
//     dice su motivo. «Hacen falta al menos dos clusters» queda para cuando de verdad hay uno solo con
//     remitos, y «elegí más arriba» para cuando se sacó alguno que los tiene (volver a elegirlo sirve).

import {
  aRedondo, cerrarSuma, porCliente, kgDeFila, valorDeBulto, ventanaDe, ventanaTxt, itemTxt, referenciaEnCelda, dispersion, pisoDeClientes, margenIndice, hashTexto,
  mediana, sumar, MIN_BULTOS_COMPARABLES, MIN_CELDAS, COBERTURA_MINIMA, NIVEL_MARGEN, nivelTxt,
  fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice, fmtDia, fmtFecha, esc, escTip, COLOR,
  escalaLineal, ejeX, ejeY, lineaRef, punto, texto, anchoTexto, cortarTexto, renglones, svgDoc, tablaHtml,
  TABLA_ANGOSTA, kpi, resultado, sinDatos, tipCliente, corto, SIN_CLUSTER,
} from './sg_precios_analisis.js';

export const DEBAJO_MUCHO = 0.25;   // más de esto de los kilos debajo de lo más barato: se nombra
export const TOPE_GRAFICO = 25;     // clientes en el gráfico (los elegidos, siempre)
export const MAX_LINEAS = 8;        // líneas en «semana a semana» (los colores de la base son 8)
export const SEMANAS_PUNTA = 4;     // «las primeras 4 semanas y las últimas 4»

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const CUANDO = { dia: 'el mismo día', semana: 'la misma semana', mes: 'el mismo mes', periodo: 'en todo el período' };
// Con mes o período la moda cambia adentro de la celda: la plata de más o de menos es estimada.
const ESTIMADA = { mes: true, periodo: true };
const BOTON = '«🏛️ Precios del Mercado Central»';

// ══ EL MERCADO CENTRAL ═══════════════════════════════════════════════════════════════
// El nombre de una especie o de una familia, para ponerlos uno al lado del otro: mayúsculas, sin
// acentos, sin signos, y la Ñ que el Excel viejo trae como «¥» («PI¥A»). La Ñ queda: es una letra.
const VOCAL = { Á: 'A', À: 'A', Ä: 'A', Â: 'A', É: 'E', È: 'E', Ë: 'E', Ê: 'E', Í: 'I', Ì: 'I', Ï: 'I', Î: 'I',
  Ó: 'O', Ò: 'O', Ö: 'O', Ô: 'O', Ú: 'U', Ù: 'U', Ü: 'U', Û: 'U' };
export function especieClave(s) {
  return String(s == null ? '' : s).toUpperCase().replace(/¥/g, 'Ñ')
    .replace(/[ÁÀÄÂÉÈËÊÍÌÏÎÓÒÖÔÚÙÜÛ]/g, (c) => VOCAL[c]).replace(/[^A-Z0-9Ñ]+/g, ' ').trim();
}
// La familia como la escribe el Mercado Central (en singular): «UVAS» → UVA, «MELONES» → MELON.
function candidatas(familia) {
  const k = especieClave(familia);
  const out = [k];
  if (k.length > 4 && k.endsWith('ES')) out.push(k.slice(0, -2));
  if (k.length > 3 && k.endsWith('S')) out.push(k.slice(0, -1));
  return out;
}
// La fila «Prom.Esp.» no es una fruta: es el promedio simple de las modas del día.
export function esPromedio(m) {
  return Number(m && m.promedio) === 1 || /PROM\.?\s*ESP/i.test(String((m && m.variedad) || ''));
}

// La moda de cada especie cada semana: { especie, lunes, moda, piso, filas, dias, mezcla, saltoMezcla }.
//   moda: la mediana de las modas por kilo de sus filas de la semana;
//   piso: lo más barato que se vendió esa fruta esa semana (el mínimo por kilo más bajo);
//   mezcla: cuánto movió la moda, contra la SEMANA ANTERIOR (la de justo antes, si tiene datos), el
//     CAMBIO DE LO QUE VENDÍA el Mercado Central (variedades, tamaños, calidades u orígenes que
//     entraron o salieron), y no el precio. Se mide así: el precio se mueve lo que se movieron las
//     MISMAS filas (misma variedad, origen, envase, kilos, calidad, tamaño y grado) presentes las dos
//     semanas; lo que falta para llegar a lo que se movió la moda es la mezcla. Sin ninguna fila en
//     común no se puede separar: queda null y, si la moda se movió más que CAMBIO_MEZCLA, cuenta
//     como salto. Contra una semana más vieja no se mide: ahí la línea ya está cortada por el hueco.
//   saltoMezcla: la mezcla movió la moda más que CAMBIO_MEZCLA (para arriba o para abajo).
// Ejemplo real (noviembre de 2026): el damasco de la semana del 2/11 era todo OUARDY (caja de 10 kg)
// a 4.500 el kilo; el 10/11 entra CASTEL BRI (caja de 5 kg) a 9.200 y lo del medio pasa a 6.800:
// +51% de moda con el OUARDY en -4%. Ese salto es del mercado, no de la cartera.
export const CAMBIO_MEZCLA = 0.15;
function lunesMas(lunes, dias) {
  const d = new Date(lunes + 'T00:00:00Z');
  if (isNaN(d)) return '';
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
const idFila = (m) => [m.variedad, m.procedencia, m.envase, m.kg, m.calidad, m.tamano, m.grado]
  .map((x) => String(x == null ? '' : x).trim().toUpperCase()).join('|');
export function referenciasMcba(filas) {
  const por = new Map();
  for (const m of filas || []) {
    if (!m || esPromedio(m)) continue;
    const f = String(m.fecha || '');
    const mo = Number(m.mo_kg);
    const esp = especieClave(m.especie);
    if (!FECHA.test(f) || !(mo > 0) || !esp) continue;
    const lunes = ventanaDe(f, 'semana');
    const k = esp + '|' + lunes;
    let x = por.get(k);
    if (!x) { x = { especie: esp, lunes, modas: [], porFila: new Map(), piso: null, dias: new Set() }; por.set(k, x); }
    x.modas.push(mo);
    const id = idFila(m);
    if (!x.porFila.has(id)) x.porFila.set(id, []);
    x.porFila.get(id).push(mo);
    x.dias.add(f);
    const mi = Number(m.min_kg);
    if (mi > 0 && (x.piso == null || mi < x.piso)) x.piso = mi;
  }
  const out = new Map();
  const porEspecie = new Map();
  for (const [k, x] of por) {
    const r = { especie: x.especie, lunes: x.lunes, moda: mediana(x.modas), piso: x.piso, filas: x.modas.length, dias: x.dias.size,
      mezcla: null, saltoMezcla: false, _porFila: x.porFila };
    out.set(k, r);
    if (!porEspecie.has(x.especie)) porEspecie.set(x.especie, []);
    porEspecie.get(x.especie).push(r);
  }
  const tope = Math.log(1 + CAMBIO_MEZCLA);
  for (const rs of porEspecie.values()) {
    rs.sort((a, b) => (a.lunes < b.lunes ? -1 : 1));
    for (let i = 1; i < rs.length; i++) {
      const a = rs[i - 1], b = rs[i];
      if (lunesMas(a.lunes, 7) !== b.lunes) continue;
      const razones = [];
      for (const [id, vs] of b._porFila) if (a._porFila.has(id)) razones.push(mediana(vs) / mediana(a._porFila.get(id)));
      const total = b.moda / a.moda;
      if (razones.length) {
        b.mezcla = total / mediana(razones) - 1;
        b.saltoMezcla = Math.abs(Math.log(1 + b.mezcla)) > tope;
      } else b.saltoMezcla = Math.abs(Math.log(total)) > tope;
    }
  }
  for (const r of out.values()) delete r._porFila;
  return out;
}

// ══ LAS CUENTAS ══════════════════════════════════════════════════════════════════════
// qP: bultos con precio · qSinKg: de ésos, sin kilos · kgP: kilos con precio · kgSinMercado: de ésos,
// sin mercado esa semana · q, kg, P (lo cobrado), V (kilos × moda): lo que sí se puso al lado del
// mercado · vvP y vvM: lo mismo en VOLUMEN VALORIZADO (cada bulto a lo que valía esa semana), que es
// como se suman frutas distintas · kgPiso, kgDebajo: los kilos con mínimo del mercado y los de abajo.
const cuenta = () => ({ qP: 0, qSinKg: 0, kgP: 0, kgSinMercado: 0, q: 0, kg: 0, P: 0, V: 0, vvP: 0, vvM: 0, kgPiso: 0, kgDebajo: 0 });
const nivelDe = (x) => (x && x.V > 0 ? aRedondo(x.P / x.V * 100) : null);   // V1176: cerrado: vendido justo a la moda es 100, no 99,99…
const desempate = (a, b) => (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0);
const clientesTxt = (n) => fmtNum(n) + (n === 1 ? ' cliente' : ' clientes');
// «3 clientes» o «3 clusters», según lo que se compara (d.u1 / d.uN; sin eso, clientes).
const unidadesTxt = (d, n) => fmtNum(n) + ' ' + (n === 1 ? (d.u1 || 'cliente') : (d.uN || 'clientes'));
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Lo que es «el resto» de una fila: el resto de la cartera, o, con clusters, los otros de la base
// (ctx.otrosTxt): los clientes de afuera del cluster, o con «Contra: sólo los clusters elegidos», los
// de los otros clusters elegidos (V1168: con alguno sacado, «de afuera» es falso: ésos no cuentan).
const restoTxt = (d) => (d.unidad === 'clusters' ? d.otrosTxt || 'los clientes de afuera del cluster' : 'el resto de la cartera');

function motivoAfuera(c, s, ctx) {
  if (!(c.qP > 0)) {
    if (s.qRaro > 0 && s.qSin > 0) return 'sin precio todavía, o con un precio raro que quedó afuera';
    if (s.qRaro > 0) return 'su precio quedó afuera por raro';
    return 'todo sin precio todavía';
  }
  if (!(c.kgP > 0)) return 'sus bultos no tienen los kilos cargados';
  if (!(c.kg > 0)) {
    return c.qSinKg > 0 ? 'una parte no tiene los kilos cargados y el resto no tiene precios del Mercado Central esas semanas'
      : 'su fruta no tiene precios del Mercado Central esas semanas';
  }
  const cuando = CUANDO[ctx.momento] || 'en el mismo momento';
  // ningunOtroTxt: «ningún otro elegido», «ningún otro del cluster «X»», «nadie de afuera del
  // cluster»… (la base lo arma según lo que se compara y contra quién).
  if (ctx.baseRestringida) return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
  if (ctx.minOtros > 1) return 'nunca hubo ' + ctx.minOtros + (ctx.unidad === 'clusters' ? ' clientes de afuera del cluster' : ' clientes más') + ' con lo mismo ' + cuando;
  return ctx.ningunOtroTxt + ' llevó lo mismo ' + cuando;
}

// Las mismas cuentas, de a un cliente: cada cliente de la base contra los otros clientes de la base
// en su producto-semana (el total de la celda menos él). Para el piso de la casualidad con clusters.
// Lo de cada unidad en una celda: la suma de sus clientes, y cuánto de lo suyo está en la base
// (qPB, impB, nPB: todo, porque a la celda sólo entra lo de la base). unidadesDe: a qué unidades
// suma cada cliente.
function aUnidades(clientes, unidadesDe) {
  const uni = new Map();
  for (const [k, x] of clientes) {
    for (const u of unidadesDe(k)) {
      let y = uni.get(u);
      if (!y) { y = { q: 0, qP: 0, imp: 0, kg: 0, bultos: 0, qPB: 0, impB: 0, nPB: 0, n: 0 }; uni.set(u, y); }
      y.q += x.q; y.qP += x.qP; y.imp += x.imp; y.kg += x.kg; y.bultos += x.bultos;
      y.qPB += x.qP; y.impB += x.imp; y.nPB += x.qP > 0 ? 1 : 0; y.n++;
    }
  }
  return uni;
}
// Las celdas de cada unidad contra el resto, con otro reparto de los clientes en unidades (V1168:
// el de todos los clusters, para la casualidad con «Contra: todos»). Lo mismo que el paso 2 de
// analizar, sin lo que no usa dispersion().
function celdasDeUnidades(C, unidadesDe, opRef) {
  const por = new Map();
  for (const c of C.values()) {
    const cc = { cli: aUnidades(c.clientes, unidadesDe), tot: c.tot };
    for (const [u, x] of cc.cli) {
      if (!(x.qP > 0)) continue;
      const ref = referenciaEnCelda(cc, u, opRef);
      if (!ref) continue;
      if (!por.has(u)) por.set(u, []);
      por.get(u).push({ ventana: c.ventana, imp: x.imp, aRef: x.qP * ref.precio });
    }
  }
  return [...por.values()];
}
function celdasDeClientes(C, minOtros) {
  const por = new Map();
  for (const c of C.values()) {
    const cc = { cli: c.clientes, tot: c.tot };
    for (const [k, x] of c.clientes) {
      if (!(x.qP > 0)) continue;
      const ref = referenciaEnCelda(cc, k, { base: 'todos', minOtros });
      if (!ref) continue;
      if (!por.has(k)) por.set(k, []);
      por.get(k).push({ ventana: c.ventana, imp: x.imp, aRef: x.qP * ref.precio });
    }
  }
  return [...por.values()];
}

const mcba = {
  id: 'mcba',
  titulo: 'Contra el Mercado Central',
  corto: 'Mercado Central',
  grupo: 'mercado',
  orden: 15,
  origen: 'Comparación contra un precio de mercado externo: el «valor de mercado» del mercado mayorista con que el USDA (Market News, PACA) juzga un precio, el precio relativo de Farris («Marketing Metrics») y la medición de cada cliente contra ese precio (GrubMarket). Acá, los precios mayoristas que publica cada día el Mercado Central de Buenos Aires, por kilo.',
  pregunta: 'Frente al Mercado Central, ¿cada cliente paga más o menos que el resto de la cartera por la misma fruta? ¿Y a cuánto de la moda del mercado vende la cartera?',
  comoSeLee: [
    'Cada fila es un cliente. El **punto** es lo que pagó por kilo, como porcentaje de la **moda del Mercado Central** para esa misma fruta esa misma semana. La línea cortada del **100** es la moda.',
    'La **rayita gris** es lo que cobró **el resto de la cartera** por lo mismo (el mismo producto, en el mismo envase y el mismo momento), también como porcentaje de la moda. **Punto a la derecha de la rayita** (verde azulado): paga más que el resto; **a la izquierda** (rojo): paga menos.',
    'El número de la derecha es **contra el resto**: 100 = paga como el resto de la cartera; 108 = 8% más; 93 = 7% menos. Es el que sirve para comparar clientes: el porcentaje de la moda depende de qué frutas lleva cada uno.',
    'La moda de una fruta en una semana es **lo del medio** de las modas por kilo de todas sus variedades, tamaños y calidades en el Mercado Central (sin el «Prom.Esp.»). Por eso el porcentaje de la moda es **aproximado**: nuestra fruta puede ser de otra variedad o calidad que la del mercado.',
    'Con **«el mismo mes»** o **«todo el período»**, cada venta se pone al lado del Mercado Central de su semana: el que compró en la semana cara no parece que paga más por eso. Ahí la plata de más o de menos es **estimada**.',
    // El nivel sale de la base (NIVEL_MARGEN): escrito a mano, se queda atrás el día que cambie.
    'La rayita fina con topes es el **margen de error del ' + fmtPct(NIVEL_MARGEN * 100) + '**. Un punto **hueco** tiene poca base, más de la mitad de lo suyo todavía sin precio, o un margen que pasa por la rayita gris: puede ser casualidad.',
    '**Debajo de lo más barato**: los kilos que se vendieron por debajo del precio más bajo que tuvo esa fruta en el Mercado Central esa semana.',
    'Lo que está **sin precio todavía** no entra en ningún precio. Lo que no tiene los kilos por bulto no se puede poner al lado del Mercado Central, que publica por kilo: se carga en «⚖️ Kilos por bulto».',
    'En **«La cartera semana a semana»** cada línea es una fruta (o un producto, si elegís una familia) y dice a cuánto de la moda vendió la cartera cada semana. Las semanas con poco dato van huecas y punteadas.',
    'Un clic en un cliente abre su ficha, producto por producto.',
  ],
  usa: ['momento', 'base'],
  necesita: ['mcba', 'kg'],
  unidades: ['clientes', 'clusters'],
  // El aviso del catálogo («el que compró en la semana cara va a parecer que paga más») acá no es
  // cierto: el mercado de cada semana lo corrige. Esta herramienta dice lo suyo (avisosClientes).
  avisaMomento: true,
  controles: [
    { id: 'ver', t: 'Ver', tipo: 'seg', def: 'clientes', opciones: [{ v: 'clientes', t: 'Cada cliente' }, { v: 'semanas', t: 'La cartera semana a semana' }] },
    { id: 'cuantos', t: 'Clientes en el gráfico', tipo: 'seg', def: String(TOPE_GRAFICO), opciones: [{ v: String(TOPE_GRAFICO), t: 'Los ' + TOPE_GRAFICO + ' de más plata en juego' }, { v: 'todos', t: 'Todos' }] },
  ],

  analizar(ctx, op = {}) {
    const ver = op.ver === 'semanas' ? 'semanas' : 'clientes';
    const tope = op.cuantos === 'todos' ? Infinity : TOPE_GRAFICO;
    const fu = ctx.fuentes || {};
    const refs = referenciasMcba(Array.isArray(fu.mcba) ? fu.mcba : []);
    const especies = new Set([...refs.values()].map((x) => x.especie));
    const { momento, base } = ctx;
    // La base mira el CLIENTE (enBase); la elección es de la UNIDAD (esSeguido). Con clientes son lo
    // mismo. Con clusters, un renglón entra si su cliente está en la base, y suma a cada cluster suyo.
    const porClusters = ctx.unidad === 'clusters';
    const entra = (k) => ctx.enBase(k);
    const entraU = (u) => base !== 'elegidos' || ctx.esSeguido(u);
    const kgDe = kgDeFila(ctx);
    const valor = valorDeBulto(ctx);
    const pc = porCliente(ctx);
    const espDe = new Map();
    const especieDe = (fam) => {
      if (!espDe.has(fam)) espDe.set(fam, candidatas(fam).find((e) => especies.has(e)) || null);
      return espDe.get(fam);
    };
    const porFamilia = !(ctx.opc && ctx.opc.familia);

    // 1) Cada renglón con precio: sus kilos, la moda de su fruta esa semana, su celda y su serie.
    const cartera = cuenta();
    const fams = new Map(), clis = new Map(), C = new Map(), series = new Map(), saltos = new Map(), sinKg = new Map();
    // Los clientes de la cartera que no están en ninguno de los clusters que se miran (V1168: los de un
    // cluster sacado arriba, o los sueltos si se sacó «Sin cluster»). Sólo con «Contra: todos»: con
    // «sólo los elegidos», los de la base son justamente los de los elegidos.
    const fuera = new Set();
    for (const r of ctx.filas) {
      if (!entra(r.clave)) continue;
      let fa = fams.get(r.familia);
      if (!fa) { fa = { familia: r.familia, especie: especieDe(r.familia), semanasSin: new Set(), ...cuenta() }; fams.set(r.familia, fa); }
      // Lo suyo: con clusters, el renglón suma a cada cluster de su cliente (la cartera y la fruta,
      // una sola vez).
      const cls = ctx.unidadesDe(r.clave).map((u) => {
        let cl = clis.get(u);
        if (!cl) { cl = { clave: u, ...cuenta() }; clis.set(u, cl); }
        return cl;
      });
      if (porClusters && !cls.length) fuera.add(r.clave);
      if (!r.conPrecio) continue;
      const todas = [cartera, fa, ...cls];
      const vv = r.q * (valor(r) || 0);
      for (const x of todas) { x.qP += r.q; x.vvP += vv; }
      const kgB = kgDe(r);
      if (!(kgB > 0)) { for (const x of todas) x.qSinKg += r.q; sinKg.set(r.item, (sinKg.get(r.item) || 0) + r.q); continue; }
      const kg = r.q * kgB;
      for (const x of todas) x.kgP += kg;
      const lunes = ventanaDe(r.fecha, 'semana');
      const ref = fa.especie ? refs.get(fa.especie + '|' + lunes) : null;
      if (!ref) { for (const x of todas) x.kgSinMercado += kg; fa.semanasSin.add(lunes); continue; }
      const V = kg * ref.moda;
      if (ref.saltoMezcla) saltos.set(ref.especie + '|' + lunes, { familia: r.familia, lunes, mezcla: ref.mezcla });
      const debajo = ref.piso != null && aRedondo(r.imp / kg) < ref.piso;   // V1176: justo en el piso no es «debajo» (con la EQ, los kilos tienen resto)
      for (const x of todas) {
        x.q += r.q; x.kg += kg; x.P += r.imp; x.V += V; x.vvM += vv;
        if (ref.piso != null) { x.kgPiso += kg; if (debajo) x.kgDebajo += kg; }
      }
      // La celda de la base: producto, envase y momento. referenciaEnCelda() suma «qP» e «imp»:
      // acá «qP» lleva el VALOR DE MERCADO (kilos × moda), así el «precio de los demás» que
      // devuelve es lo que cobró el resto por cada peso de mercado (k), sin él y con las mismas
      // reglas de la base (sólo los elegidos, cuántos otros como mínimo).
      const v = ventanaDe(r.fecha, momento);
      const key = r.item + '|' + r.env + '|' + v;
      let c = C.get(key);
      if (!c) { c = { key, item: r.item, env: r.env, familia: r.familia, ventana: v, cli: new Map(), tot: { q: 0, qP: 0, imp: 0, nP: 0 } }; C.set(key, c); }
      let x = c.cli.get(r.clave);
      if (!x) { x = { q: 0, qP: 0, imp: 0, kg: 0, bultos: 0 }; c.cli.set(r.clave, x); }
      x.qP += V; x.imp += r.imp; x.kg += kg; x.bultos += r.q; x.q += r.q;
      // La serie semanal: la fruta (o el producto en su envase, si se eligió una familia).
      const sk = porFamilia ? r.familia : r.item + '|' + r.env;
      let se = series.get(sk);
      if (!se) {
        se = { id: sk, familia: r.familia, producto: r.producto, envase: r.envase, porFamilia, semanas: new Map(), P: 0, V: 0, q: 0, kg: 0, vv: 0 };
        series.set(sk, se);
      }
      let w = se.semanas.get(lunes);
      if (!w) {
        w = { lunes, P: 0, V: 0, q: 0, kg: 0, moda: ref.moda, piso: ref.piso, filas: ref.filas, dias: ref.dias, salto: ref.saltoMezcla, mezcla: ref.mezcla };
        se.semanas.set(lunes, w);
      }
      w.P += r.imp; w.V += V; w.q += r.q; w.kg += kg;
      se.P += r.imp; se.V += V; se.q += r.q; se.kg += kg; se.vv += vv;
    }
    for (const c of C.values()) {
      for (const x of c.cli.values()) if (x.qP > 0) { c.tot.q += x.q; c.tot.qP += x.qP; c.tot.imp += x.imp; c.tot.nP++; }
      // Con clusters, `cli` pasa a ser por cluster (la suma de sus clientes) y cada uno sabe cuánto
      // de lo suyo está en la base (qPB, impB, nPB: todo, porque acá sólo entró lo de la base). El
      // total cuenta cada cliente una vez: «los demás» = total − lo del cluster.
      c.clientes = c.cli;
      if (porClusters) c.cli = aUnidades(c.clientes, ctx.unidadesDe);
    }

    // 2) Cada cliente contra el resto, celda por celda.
    const opRef = { base, esSeguido: ctx.esSeguido, minOtros: ctx.minOtros };
    const conCeldas = new Map();
    for (const c of C.values()) {
      for (const [k, x] of c.cli) {
        if (!(x.qP > 0) || !entraU(k)) continue;
        const ref = referenciaEnCelda(c, k, opRef);
        if (!ref) continue;
        if (!conCeldas.has(k)) conCeldas.set(k, []);
        conCeldas.get(k).push({ key: c.key, item: c.item, env: c.env, familia: c.familia, ventana: c.ventana,
          imp: x.imp, aRef: x.qP * ref.precio, V: x.qP, kg: x.kg, qP: x.bultos, nOtros: ref.nOtros });
      }
    }
    // V1168: con «Contra: todos los demás clientes» y clusters sacados arriba, la casualidad de los
    // clusters se mide con TODOS (ctx.conTodas(): los sacados también son unidad), como en la base:
    // cada uno que queda se compara contra los mismos clientes de siempre, y sacar a otro no le puede
    // cambiar el margen de error. Con «sólo los clusters elegidos», con los elegidos.
    const deTodos = porClusters && base === 'todos' && (ctx.sacados || []).length && ctx.conTodas
      ? ctx.conTodas().unidadesDe : null;
    let disp = dispersion(deTodos ? celdasDeUnidades(C, deTodos, opRef) : [...conCeldas.values()]);
    // Con clusters, la casualidad tiene de piso la de los CLIENTES (cada uno contra los otros de la
    // base, en estas mismas cuentas), como en la base: un cluster nunca queda más firme de lo que
    // permite el vaivén de sus clientes.
    if (porClusters) disp = pisoDeClientes(disp, dispersion(celdasDeClientes(C, ctx.minOtros)));
    // Los nombres en negrita y siempre en el gráfico: los elegidos a mano. Con «Sólo los del cluster
    // X» todos son «elegidos», y con clusters de oficio están todos elegidos: no se destaca a nadie.
    const destacar = !ctx.baseCluster && (!porClusters || ctx.seguidos.length < (ctx.unidades || []).length);
    const medidos = [];
    for (const [k, cs] of conCeldas) {
      const s = pc.get(k) || {}, cl = clis.get(k);
      const pagado = sumar(cs, (c) => c.imp), aRef = sumar(cs, (c) => c.aRef), V = sumar(cs, (c) => c.V);
      const qComp = cerrarSuma(sumar(cs, (c) => c.qP));
      const ic = margenIndice(cs, { semilla: hashTexto(k), sigma: disp });
      const pocaBase = qComp < MIN_BULTOS_COMPARABLES || cs.length < MIN_CELDAS;
      const cobPrecio = s.q > 0 ? aRedondo(s.qP / s.q) : 0;
      const provisorio = cobPrecio < COBERTURA_MINIMA;
      const indice = aRedondo(pagado / aRef * 100);
      const firme = !!(ic && (ic.lo > 100 || ic.hi < 100));
      medidos.push({
        clave: k, nombre: ctx.nombre(k), seguido: destacar && ctx.esSeguido(k),
        ...(s.nClientes != null ? { nClientes: s.nClientes } : {}),
        q: s.q || 0, qP: s.qP || 0, qSin: s.qSin || 0,
        celdas: cs, ventanas: new Set(cs.map((c) => c.ventana)).size,
        pagado, aRef, V, kgComp: sumar(cs, (c) => c.kg), qComp,
        indice, dot: pagado / V * 100, tick: aRef / V * 100,
        brecha: aRedondo(pagado - aRef, aRef), ic, pocaBase, provisorio, cobPrecio,
        cobertura: s.qP > 0 ? qComp / s.qP : 0,
        firme, solido: !pocaBase && firme && !provisorio,
        nivel: nivelDe(cl), kgPiso: cl.kgPiso, kgDebajo: cl.kgDebajo,
        pctDebajo: cl.kgPiso > 0 ? aRedondo(cl.kgDebajo / cl.kgPiso) : null,   // V1176: cerrada: el 25% justo no es «más del 25%»
      });
    }
    medidos.sort((a, b) => (b.indice - a.indice) || desempate(a, b));
    medidos.forEach((m, i) => { m.puesto = i + 1; });

    // 3) Quiénes entran en el gráfico: los elegidos siempre, y después los de más plata en juego.
    const entranG = new Set(medidos.filter((m) => m.seguido).map((m) => m.clave));
    for (const m of medidos.slice().sort((a, b) => (Math.abs(b.brecha) - Math.abs(a.brecha)) || desempate(a, b))) {
      if (entranG.size >= tope) break;
      entranG.add(m.clave);
    }
    const mostrados = medidos.filter((m) => entranG.has(m.clave));

    // 4) Los que no se pueden comparar, con LA razón. (enCuenta: los clientes que entran en la
    //    cuenta; con «sólo los elegidos», los elegidos con remitos en lo mirado.)
    const afuera = [];
    let noElegidos = 0, enCuenta = 0;
    for (const s of pc.values()) {
      if (!entraU(s.clave)) { noElegidos++; continue; }
      enCuenta++;
      if (conCeldas.has(s.clave)) continue;
      const cl = clis.get(s.clave) || cuenta();
      afuera.push({ clave: s.clave, nombre: s.nombre, q: s.q, qP: s.qP, qSin: s.qSin, seguido: destacar && ctx.esSeguido(s.clave),
        nivel: nivelDe(cl), kg: cl.kg, pctDebajo: cl.kgPiso > 0 ? aRedondo(cl.kgDebajo / cl.kgPiso) : null, motivo: motivoAfuera(cl, s, ctx) });
    }
    afuera.sort((a, b) => (b.q - a.q) || desempate(a, b));

    // 5) La cartera semana a semana. Los colores, por fruta (o producto) en un orden fijo: el de
    //    las familias de lo mirado (la base las ordena por volumen antes de filtrar).
    const ordenColor = porFamilia
      ? new Map((ctx.familias || []).map((f, i) => [f.v, i]))
      : new Map(ordenProductos(ctx.filas).map((k, i) => [k, i]));
    // Las 8 que van al dibujo: las de más volumen valorizado (los kilos no se suman entre frutas).
    const todasSeries = [...series.values()].sort((a, b) => (b.vv - a.vv) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const lunesTodos = todasSeries.flatMap((se) => [...se.semanas.keys()]).sort();
    const semanas = lunesTodos.length ? lunesEntre(lunesTodos[0], lunesTodos[lunesTodos.length - 1]) : [];
    const usados = new Set();
    const listaSeries = todasSeries.map((se, i) => {
      const enGrafico = i < MAX_LINEAS;
      let color = null;
      if (enGrafico) {
        let j = ordenColor.has(se.id) ? ordenColor.get(se.id) % COLOR.serie.length : i % COLOR.serie.length;
        while (usados.has(j)) j = (j + 1) % COLOR.serie.length;
        usados.add(j);
        color = COLOR.serie[j];
      }
      const puntos = semanas.map((l) => {
        const w = se.semanas.get(l);
        return w ? { ...w, indice: w.P / w.V * 100, poco: cerrarSuma(w.q) < MIN_BULTOS_COMPARABLES } : null;
      });
      const con = puntos.filter(Boolean);
      const punta = (xs) => (xs.length ? sumar(xs, (p) => p.P) / sumar(xs, (p) => p.V) * 100 : null);
      // El principio contra el final sólo si en el medio no cambió lo que vendía el mercado. Se
      // mira en TODAS las semanas del mercado entre la primera y la última con dato, no sólo en las
      // que vendió la cartera: si la variedad cara entra una semana en que la cartera no vendió esa
      // fruta, el final igual queda medido contra otro mercado.
      const esp = especieDe(se.familia);
      const cambio = con.length > 1 && esp && semanas.some((l) => l > con[0].lunes && l <= con[con.length - 1].lunes
        && (refs.get(esp + '|' + l) || {}).saltoMezcla);
      const comparable = con.length >= 2 * SEMANAS_PUNTA && !cambio;
      return {
        id: se.id, nombre: se.porFamilia ? se.familia : nombreProducto(se), familia: se.familia,
        enGrafico, color, puntos, nivel: se.P / se.V * 100, kg: se.kg, q: se.q,
        nSemanas: con.length,
        primeras: comparable ? punta(con.slice(0, SEMANAS_PUNTA)) : null,
        ultimas: comparable ? punta(con.slice(-SEMANAS_PUNTA)) : null,
      };
    });

    const familias = [...fams.values()].map((f) => ({
      familia: f.familia, especie: f.especie, kg: f.kg, kgP: f.kgP, kgSinMercado: f.kgSinMercado, qSinKg: f.qSinKg,
      vvP: f.vvP, vvM: f.vvM, semanasSin: f.semanasSin.size, nivel: nivelDe(f),
    })).sort((a, b) => (b.vvP - a.vvP) || (a.familia < b.familia ? -1 : a.familia > b.familia ? 1 : 0));

    // Los clientes (de la base, con remitos) que están en más de un cluster: suman en cada uno.
    // Sólo cuentan los clusters que se COMPARAN (con «sólo los elegidos», un cliente que está en un
    // elegido y en uno que no, no está «en dos» de los que se miran).
    const compartidos = porClusters ? [...new Set(ctx.filas.map((r) => r.clave))].filter((k) => entra(k) && ctx.unidadesDe(k).filter(entraU).length > 1).length : 0;
    // Con clusters (V1168): cuántos se sacaron arriba (de ésos, cuántos son clusters de verdad y no
    // «Sin cluster», y cuántos tienen remitos en lo que se mira: elegirlos de nuevo serviría), los
    // elegidos, «el resto» con las palabras de la base, y si la cartera tiene clientes de afuera de
    // los elegidos (de clusters sacados o sueltos) para decirlo.
    const sacados = porClusters ? ctx.sacados || [] : [];
    const sueltos = porClusters ? ctx.miembros(SIN_CLUSTER) : new Set();
    const conRemitos = new Set(ctx.filas.map((r) => r.clave));
    return {
      unidad: ctx.unidad, u1: ctx.unidadTxt(1), uN: ctx.unidadTxt(2), compartidos,
      sacados: sacados.length, sacadosClusters: sacados.filter((u) => u !== SIN_CLUSTER).length,
      sacadosConRemitos: sacados.filter((u) => [...ctx.miembros(u)].some((k) => conRemitos.has(k))).length,
      elegidos: porClusters ? (ctx.unidades || []).map((u) => ctx.nombre(u)) : [],
      otrosTxt: ctx.otrosTxt,
      carteraFuera: fuera.size ? { deClusters: [...fuera].some((k) => !sueltos.has(k)), sueltos: [...fuera].some((k) => sueltos.has(k)) } : null,
      dentro: ctx.baseCluster ? ctx.baseCluster.nombre : null,
      ver, momento, base, minOtros: ctx.minOtros, estimada: !!ESTIMADA[momento], tope: Number.isFinite(tope) ? tope : null,
      desde: ctx.desde, hasta: ctx.hasta,
      hayFilas: ctx.filas.length > 0,
      // Los productos con precio que no tienen kilos por bulto, de más bultos a menos: cuáles cargar.
      sinKg: [...sinKg.entries()].map(([item, q]) => [item, cerrarSuma(q)]).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).map(([item, q]) => ({ item, q })),   // V1176: cerrados
      hayMcba: refs.size > 0,
      estado: fu.mcbaEstado || null,
      cartera: { ...cartera, nivel: nivelDe(cartera), pctDebajo: cartera.kgPiso > 0 ? aRedondo(cartera.kgDebajo / cartera.kgPiso) : null },
      familias,
      medidos, mostrados, afuera, noElegidos, enCuenta, ocultos: medidos.length - mostrados.length,
      porFamilia, semanas, series: listaSeries,
      saltos: [...saltos.values()].sort((a, b) => (a.familia < b.familia ? -1 : a.familia > b.familia ? 1 : a.lunes < b.lunes ? -1 : 1)),
      qComp: sumar(medidos, (m) => m.qComp),
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    if (!d.hayFilas) return sinDatos('No hay remitos para mirar', 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
    if (!d.hayMcba) return sinDatos('Faltan los precios del Mercado Central', textoFaltaMercado(d));
    // Con «sólo los elegidos» y ningún elegido con remitos, no hay cartera: se dice ESO (y no que
    // todo está sin precio, que sería un motivo falso).
    if (d.base === 'elegidos' && !d.enCuenta) {
      // Con clusters (V1168) entran sólo los elegidos: «compará contra todos los demás» ya no trae a
      // otros clusters (los elegidos seguirían sin remitos), y no hay «no elegidos» que contar.
      const vacio = d.dentro ? { titulo: 'El cluster «' + d.dentro + '» no tiene clientes con remitos',
        texto: 'Adentro del cluster «' + d.dentro + '» se compara a sus clientes entre ellos, y en lo que se está mirando ninguno tiene remitos. Probá con otras fechas, o poné «Comparar: Clientes».' }
        : d.unidad === 'clusters' ? { titulo: 'No hay clusters elegidos para comparar',
          texto: 'Con «Contra: sólo los elegidos» se compara a los clusters elegidos entre ellos, y en lo que se está mirando ninguno tiene remitos. Elegí otros clusters arriba, o probá con otras fechas.' }
          : { titulo: 'No hay clientes elegidos para comparar',
            texto: 'Con «Contra: sólo los clientes elegidos» se compara a los elegidos entre ellos, y en lo que se está mirando no hay ningún elegido con remitos. Elegí clientes arriba, o compará contra «Todos los demás clientes».' };
      return resultado({ vacio,
        kpis: [kpi(mayus(d.uN || 'clientes') + ' medidos', '0', d.unidad === 'clusters' ? 'ninguno de los elegidos tiene remitos'
          : fmtNum(d.noElegidos) + (d.dentro ? ' de afuera del cluster' : d.noElegidos === 1 ? ' no elegido' : ' no elegidos') + ', sin medir')] });
    }
    const kpis = kpisDe(d);
    if (!(d.cartera.kg > 0)) {
      return resultado({ vacio: { titulo: 'No hay nada para poner al lado del Mercado Central', texto: textoSinCruce(d) },
        kpis, tabla: tablaClientes(d, W), avisos: avisosComunes(d) });
    }
    if (d.ver === 'semanas') return dibujarSemanas(d, W, kpis);
    if (!d.medidos.length) {
      // Con clusters y «Contra: todos», los elegidos pueden no tener remitos aunque la cartera sí (los
      // de los sacados): se dice eso, no que no hubo con quién compararlos.
      const sinRemitos = d.unidad === 'clusters' && !d.enCuenta;
      const titulo = !sinRemitos ? 'No hay con quién comparar'
        : d.elegidos.length === 1 ? 'El cluster elegido no tiene remitos' : 'Los clusters elegidos no tienen remitos';
      return resultado({ vacio: { titulo, texto: textoSinComparar(d) },
        kpis, tabla: tablaClientes(d, W), avisos: avisosClientes(d), notas: notasNivel(d) });
    }
    return dibujarClientes(d, W, kpis);
  },
};

// ══ AYUDAS ═══════════════════════════════════════════════════════════════════════════
// Los productos de la familia elegida, por bultos (todo lo remitido): el orden de sus colores.
function ordenProductos(filas) {
  const m = new Map();
  for (const r of filas) { const k = r.item + '|' + r.env; m.set(k, (m.get(k) || 0) + r.q); }
  return [...m.entries()].map(([k, v]) => [k, cerrarSuma(v)]).sort((a, b) => (b[1] - a[1]) || (a[0] < b[0] ? -1 : 1)).map((x) => x[0]);   // V1176: cerrados
}
function nombreProducto(se) { return se.producto + (se.envase && !se.producto.includes(se.envase) ? ' · ' + se.envase : ''); }
// Todos los lunes de una punta a la otra (las semanas sin dato también: la línea se corta ahí).
function lunesEntre(a, b) {
  const out = [];
  for (let l = a; l && l <= b && out.length < 600; l = lunesMas(l, 7)) out.push(l);
  return out.length ? out : [a];
}
// «DAMASCO (sem. 9/11 y 30/11), DURAZNO (sem. 16/11)».
function saltosTxt(saltos) {
  const por = new Map();
  for (const x of saltos) { if (!por.has(x.familia)) por.set(x.familia, []); por.get(x.familia).push('sem. ' + fmtDia(x.lunes)); }
  const partes = [...por.entries()].map(([f, ls]) => f + ' (' + (ls.length > 4 ? ls.slice(0, 4).join(', ') + ' y ' + (ls.length - 4) + ' más' : ls.join(', ')) + ')');
  return partes.length > 5 ? partes.slice(0, 5).join(', ') + ' y ' + (partes.length - 5) + ' frutas más' : partes.join(', ');
}
const plataSigno = (b, corta = true) => (b >= 0 ? '+' : '−') + (corta ? fmtPlataCorta(Math.abs(b)) : fmtPlata(Math.abs(b)));
const confianzaTxt = (m) => (m.pocaBase ? 'Poca base' : m.provisorio ? 'Provisorio: falta precio' : m.firme ? 'Firme' : 'Puede ser casualidad');
// De quién es la cartera con una base restringida: «los clientes elegidos», «los clientes del
// cluster «X»», «los clientes de los clusters elegidos».
const baseClientesTxt = (d) => (d.dentro ? 'los clientes del cluster «' + d.dentro + '»' : d.unidad === 'clusters' ? 'los clientes de los clusters elegidos' : 'los clientes elegidos');
// De quién es la cartera cuando tiene clientes de afuera de los clusters que se miran (V1168: con
// «Contra: todos», los de un cluster sacado arriba o los sueltos): «todos los clientes, también los
// del cluster que sacaste arriba». Sin nombrar a ninguno: lo sacado no aparece. Sin eso, ''.
function carteraTxt(d) {
  const f = d.carteraFuera;
  if (!f) return '';
  return 'todos los clientes, también ' + (!f.deClusters ? 'los que no están en ningún cluster'
    : d.sacadosClusters === 1 && !f.sueltos ? 'los del cluster que sacaste arriba' : 'los de los clusters que sacaste arriba');
}
const periodoTxt = (d) => (d.desde && d.hasta ? 'del ' + fmtFecha(d.desde) + ' al ' + fmtFecha(d.hasta) : 'el que estás mirando');

// ══ CUANDO NO HAY CON QUÉ ════════════════════════════════════════════════════════════
function textoFaltaMercado(d) {
  const e = d.estado;
  if (e && Number(e.dias) > 0 && e.desde && e.hasta) {
    return 'Los precios del Mercado Central que hay guardados son de ' + fmtNum(e.dias) + (Number(e.dias) === 1 ? ' día' : ' días')
      + ', del ' + fmtFecha(e.desde) + ' al ' + fmtFecha(e.hasta) + ', y no caen en lo que se está mirando (' + periodoTxt(d)
      + '). Apretá ' + BOTON + ' y traé ese período.';
  }
  return 'Todavía no se trajo ningún precio del Mercado Central. Apretá ' + BOTON + ' y traé el período que estás mirando (' + periodoTxt(d) + ').';
}
function textoSinCruce(d) {
  const c = d.cartera;
  // Con «sólo los elegidos» la cartera son ellos: lo que se dice es de ellos, no de todo lo mirado.
  const eleg = d.base === 'elegidos';
  if (!(c.qP > 0)) {
    return (eleg ? 'Todo lo de ' + baseClientesTxt(d) : 'Todo lo que hay en lo que se está mirando')
      + ' está sin precio todavía (consignación sin liquidar): no hay precio para poner al lado del Mercado Central.';
  }
  if (!(c.kgP > 0)) return 'Ningún bulto con precio' + (eleg ? ' de ' + baseClientesTxt(d) : '') + ' tiene los kilos por bulto, y el Mercado Central publica por kilo. Cargalos en «⚖️ Kilos por bulto».';
  const sinEsp = d.familias.filter((f) => f.kgSinMercado > 0 && !f.especie).map((f) => f.familia);
  if (sinEsp.length && sinEsp.length === d.familias.filter((f) => f.kgSinMercado > 0).length) {
    // Sólo se sabe de los precios de ESTAS fechas (la ruta trae los del período mirado): la fruta
    // puede figurar en otras.
    return 'Ninguna de estas frutas figura con ese nombre en los precios del Mercado Central de estas fechas: ' + sinEsp.slice(0, 6).join(', ')
      + (sinEsp.length > 6 ? ' y ' + (sinEsp.length - 6) + ' más' : '') + '. Si faltan esas fechas, se traen con ' + BOTON + '.';
  }
  return 'Los precios del Mercado Central que hay guardados no caen en las semanas de estos remitos (' + periodoTxt(d) + '). Apretá ' + BOTON + ' y traé ese período.';
}
function textoSinComparar(d) {
  const nivel = d.cartera.nivel != null ? ' Contra el Mercado Central, ' + (d.afuera.length === 1 ? 'vendió' : 'la cartera vendió') + ' al '
    + fmtPct(d.cartera.nivel) + ' de la moda.' : '';
  const cl = d.unidad === 'clusters';
  // Con clusters entran sólo los elegidos arriba (V1168): con uno solo, puede que se hayan sacado
  // otros. «Elegí más arriba» sólo si se sacó alguno con remitos en lo que se mira (elegirlo de nuevo
  // sirve); si no, de verdad hay un solo cluster con remitos y no hay nada más que elegir.
  if (d.base === 'elegidos' && d.afuera.length < 2 && (!cl || d.sacadosConRemitos > 0)) {
    if (d.dentro) return 'El cluster «' + d.dentro + '» necesita al menos dos clientes con remitos en estas fechas para comparar a uno contra otro. Probá con más fechas, o poné «Comparar: Clientes».' + nivel;
    if (cl) return 'Comparando contra «Sólo los elegidos» hacen falta al menos dos clusters elegidos con remitos en estas fechas. Elegí más clusters arriba, o compará contra «Todos los demás».' + nivel;
    return 'Comparando contra «Sólo los clientes elegidos» hacen falta al menos dos clientes elegidos con remitos en estas fechas. Elegí más clientes arriba, o compará contra «Todos los demás clientes».' + nivel;
  }
  // Ningún cluster elegido tiene remitos (con «Contra: todos»; con «sólo los elegidos» lo dice
  // dibujar): la cartera, si hay, es de los clientes de afuera de ellos.
  if (cl && !d.enCuenta) {
    const n = d.elegidos.length;
    return (n === 1 ? '«' + d.elegidos[0] + '», el único cluster elegido arriba, no tiene' : 'Ninguno de los ' + fmtNum(n) + ' clusters elegidos arriba tiene')
      + ' remitos en lo que se está mirando. Probá con otras fechas, o elegí arriba otros clusters.';
  }
  if (d.afuera.length === 1) {
    if (cl) {
      // Uno solo y con clientes afuera (los de los clusters sacados): no es que no haya con quién, es
      // que no se lo pudo comparar con ellos. Su motivo, y su nivel (el de la cartera es de todos).
      const a = d.afuera[0];
      if (d.carteraFuera) {
        return 'No se puede comparar a «' + a.nombre + '», ' + (d.elegidos.length === 1 ? 'el único cluster elegido' : 'el único de los clusters elegidos con remitos') + ': ' + a.motivo + '.'
          + (a.kg > 0 ? (d.estimada ? ' Probá con más fechas.' : ' Probá con «el mismo mes» o con más fechas.') : '')
          + (a.nivel != null ? ' Contra el Mercado Central, sus clientes pagaron el ' + fmtPct(a.nivel) + ' de la moda.' : '');
      }
      // Nadie afuera, pero se sacó un cluster con remitos (sus clientes están también en éste): elegido
      // de nuevo, se lo compara contra los otros clientes de éste.
      if (d.sacadosConRemitos > 0) {
        return 'Hay un solo cluster elegido con remitos, «' + a.nombre + '», y ningún cliente afuera de él: no hay con quién compararlo. '
          + (d.elegidos.length < 2 ? 'Elegí arriba al menos dos clusters.' : 'Elegí arriba otro cluster que tenga remitos.') + nivel;
      }
      return 'Hay un solo cluster con remitos en lo que se está mirando, y ningún cliente afuera de él: hacen falta al menos dos clusters para comparar.' + nivel;
    }
    return 'Hay un solo cliente en lo que se está mirando: no hay con quién compararlo.' + nivel;
  }
  if (cl) return 'Ningún cluster llevó lo mismo en el mismo momento que algún cliente ' + (d.base === 'elegidos' ? 'de los otros clusters elegidos' : 'de afuera') + ', con precio, kilos y mercado. Probá con «el mismo mes» o con más fechas.' + nivel;
  return 'Ningún cliente llevó lo mismo en el mismo momento que otro, con precio, kilos y mercado. Probá con «el mismo mes» o con más fechas.' + nivel;
}

// ══ LAS FICHAS DE ARRIBA (las mismas en las dos vistas) ══════════════════════════════
function kpisDe(d) {
  const c = d.cartera;
  const out = [];
  // Con clusters sacados y «Contra: todos», la cartera sigue siendo de todos los clientes: se dice.
  const deQuien = carteraTxt(d);
  out.push(kpi('La cartera, contra el Mercado Central', c.nivel != null ? fmtPct(c.nivel) + ' de la moda' : '—',
    (deQuien ? deQuien + '; ' : '') + (c.nivel != null ? 'por kilo, la misma fruta la misma semana; aproximado: contra toda esa fruta del mercado, sin separar variedad ni calidad'
      : 'ningún renglón con precio tiene kilos y mercado')));
  if (d.ver === 'semanas') {
    const conDato = d.semanas.filter((l) => d.series.some((s) => s.puntos[d.semanas.indexOf(l)]));
    out.push(kpi('Semanas con mercado', fmtNum(conDato.length), conDato.length ? 'del ' + fmtDia(conDato[0]) + ' al ' + fmtDia(conDato[conDato.length - 1]) + ' (cada una desde el lunes)' : 'ninguna'));
  } else {
    const det = [];
    if (d.medidos.length) det.push(d.ocultos ? fmtNum(d.mostrados.length) + ' en el gráfico y ' + fmtNum(d.ocultos) + ' más en la tabla' : 'todos en el gráfico');
    // No todos los de afuera son «sin con quién»: hay sin precio, sin kilos o sin mercado. La
    // razón de cada uno está en la tabla.
    if (d.afuera.length) det.push(fmtNum(d.afuera.length) + (d.afuera.length === 1 ? ' no se puede comparar' : ' no se pueden comparar'));
    // Con «Sólo los del cluster X», los que no entran no son «no elegidos»: son de afuera del cluster.
    if (d.noElegidos) det.push(fmtNum(d.noElegidos) + (d.dentro ? ' de afuera del cluster' : d.noElegidos === 1 ? ' no elegido' : ' no elegidos') + ', sin medir');
    out.push(kpi(mayus(d.uN || 'clientes') + ' medidos', fmtNum(d.medidos.length), det.join(' · ') || 'nadie'));
  }
  // Cuánto de lo vendido se pudo poner al lado del mercado. Frutas distintas no se suman en kilos
  // ni en bultos: se suman en volumen valorizado (cada bulto a lo que valía esa semana).
  const falta = [];
  if (c.qSinKg > 0) falta.push('sin kilos por bulto');
  if (c.kgSinMercado > 0) falta.push('sin precios del Mercado Central esas semanas');
  out.push(kpi('Puesto al lado del mercado', c.vvP > 0 ? fmtPct(c.vvM / c.vvP * 100) : '—',
    c.vvP > 0 ? 'de lo vendido con precio (cada bulto a lo que valía esa semana)' + (falta.length ? '; lo demás está ' + falta.join(' o ') : '')
      : 'no hay nada vendido con precio'));
  // El porcentaje es sobre los kilos de las frutas que tienen mínimo publicado esa semana: si
  // alguna no lo trae (el lector guarda null), se dice sobre cuánto se midió.
  const parte = c.pctDebajo != null && c.kgPiso < c.kg ? ' (medido sobre el ' + fmtPct(c.kgPiso / c.kg * 100) + ' de los kilos: el resto es de frutas sin mínimo publicado)' : '';
  out.push(kpi('Debajo de lo más barato', c.pctDebajo != null ? fmtPct(c.pctDebajo * 100) : '—',
    c.pctDebajo != null ? 'de los kilos se vendieron por debajo del precio más bajo de esa fruta en el Mercado Central esa semana' + parte
      : c.kg > 0 ? 'el Mercado Central no trajo el mínimo de esas frutas' : 'no hay nada puesto al lado del mercado', c.pctDebajo > DEBAJO_MUCHO ? 'menos' : ''));
  return out;
}

// ══ LOS AVISOS ═══════════════════════════════════════════════════════════════════════
function avisosComunes(d) {
  const av = [];
  const c = d.cartera;
  // La base restringida. Con clientes (y adentro de un cluster), con cuántos no entran. Con clusters
  // (V1168) no hay «no elegidos» que contar —entran sólo los elegidos—, pero si se sacó alguno arriba
  // la cartera y el resto de cada uno son sólo los de los elegidos: se dice igual. (Con «sólo a los
  // clusters elegidos» el catálogo no le suma su ctx.avisoBase: sería decirlo dos veces.)
  if (d.base === 'elegidos' && (d.unidad === 'clusters' ? d.sacados > 0 : d.noElegidos)) {
    if (d.dentro) {
      av.push('Se mira **sólo el cluster «' + d.dentro + '»**: la cartera son sus clientes, y cada uno se compara contra los otros del cluster. '
        + (d.noElegidos === 1 ? 'El otro cliente no entra' : 'Los otros ' + clientesTxt(d.noElegidos) + ' no entran') + ' en ninguna cuenta.');
    } else if (d.unidad === 'clusters') {
      av.push('Se mira **sólo a los clusters elegidos**: la cartera son sus clientes, y cada cluster se compara contra los clientes de los otros clusters elegidos.');
    } else {
      av.push('Se mira **sólo a los clientes elegidos**: la cartera son ellos, y cada uno se compara contra los otros elegidos. '
        + (d.noElegidos === 1 ? 'El otro cliente no entra' : 'Los otros ' + clientesTxt(d.noElegidos) + ' no entran') + ' en ninguna cuenta.');
    }
  }
  if (c.qSinKg > 0) {
    // Cuáles: es lo que hay que ir a cargar (hasta tres por nombre, de más bultos a menos).
    const ps = d.sinKg || [];
    const nom = ps.slice(0, 3).map((p) => itemTxt(p.item)).join(', ');
    const cuales = ps.length <= 3 ? ' (' + nom + ')' : ' (' + fmtNum(ps.length) + ' productos; los de más bultos: ' + nom + ')';
    av.push('**' + fmtNum(c.qSinKg) + ' bultos con precio** no tienen los kilos por bulto' + (ps.length ? cuales : '')
      + ': no se pueden poner al lado del Mercado Central, que publica por kilo. Se cargan en «⚖️ Kilos por bulto».');
  }
  const sinMer = d.familias.filter((f) => f.kgSinMercado > 0);
  if (sinMer.length) {
    const uno = (f) => '**' + f.familia + '** (' + (!f.especie ? 'no figura con ese nombre en los precios de estas fechas'
      : f.semanasSin === 1 ? '1 semana sin precios guardados' : f.semanasSin + ' semanas sin precios guardados') + ')';
    av.push('Quedaron afuera, sin precio del Mercado Central: ' + sinMer.slice(0, 6).map(uno).join(', ')
      + (sinMer.length > 6 ? ' y ' + (sinMer.length - 6) + ' frutas más' : '') + '. Si falta el período, se trae con ' + BOTON + '.');
  }
  return av;
}
function avisosClientes(d) {
  const av = [];
  if (d.momento === 'mes' || d.momento === 'periodo') {
    av.push('Comparando **' + (d.momento === 'mes' ? 'el mismo mes' : 'todo el período junto') + '**, cada venta se pone al lado del Mercado Central de su semana: el que compró en la semana cara no parece que paga más por eso. Lo que no se corrige es que la cartera cobre distinto contra el mercado según la semana, y la plata de más o de menos es **estimada**.'
      + (d.saltos.length ? ' Y donde cambió lo que vendía el mercado, el ajuste se equivoca: ' + saltosTxt(d.saltos) + '.' : '') + ' Para decidir, mejor «la misma semana».');
  }
  av.push(...avisosComunes(d));
  // «Los puntos» son los del gráfico (como en el ranking): los de la tabla no se ven huecos.
  if (d.mostrados.length) {
    const dudosos = d.mostrados.filter((m) => !m.solido).length;
    // Comparando ya por mes o por período, sugerir «el mismo mes» sería mandarlo adonde está (y
    // el otro aviso le dice que para decidir es mejor la semana).
    const sug = d.estimada ? 'Con más fechas' : 'Con más fechas, o con «el mismo mes» (ahí la plata es estimada)';
    if (dudosos > d.mostrados.length / 2) av.push('Más de la mitad de los puntos son **huecos** (poca base, mucho sin precio todavía, o una diferencia que puede ser casualidad). ' + sug + ', la comparación se afirma.');
  }
  const elegAfuera = d.afuera.filter((a) => a.seguido);
  if (elegAfuera.length) {
    // Con clusters, los elegidos son clusters (revisión V1166: decía «clientes elegidos»).
    av.push('No se ' + (elegAfuera.length === 1 ? 'puede ubicar un ' + (d.u1 || 'cliente') + ' elegido' : 'pueden ubicar ' + unidadesTxt(d, elegAfuera.length) + ' elegidos') + ': '
      + elegAfuera.slice(0, 5).map((a) => a.nombre + ' (' + a.motivo + ')').join('; ') + (elegAfuera.length > 5 ? ' y ' + (elegAfuera.length - 5) + ' más' : '') + '. Están en la tabla.');
  }
  return av;
}

// ══ LAS NOTAS ════════════════════════════════════════════════════════════════════════
function notasNivel(d) {
  const notas = [];
  const fs = d.familias.filter((f) => f.nivel != null);
  if (d.cartera.nivel != null) {
    // Con clusters sacados y «Contra: todos», también sus frutas: se dice de quién es (V1168).
    const deQuien = carteraTxt(d);
    notas.push('**La cartera**' + (deQuien ? ', que son ' + deQuien + ',' : '') + ' vendió al ' + fmtPct(d.cartera.nivel) + ' de la moda del Mercado Central (por kilo, la misma fruta la misma semana).'
      + (fs.length > 1 ? ' Por fruta: ' + fs.slice(0, 6).map((f) => f.familia + ' ' + fmtPct(f.nivel)).join(', ') + (fs.length > 6 ? ' y ' + (fs.length - 6) + ' más (en la tabla de «semana a semana»)' : '') + '.' : ''));
  }
  // La de nivel más bajo (no «la más lejos»: con todas arriba de la moda, la más baja es la más
  // cerca). Sólo si queda debajo de la moda: arriba no hay nada que revisar.
  const baja = fs.slice().sort((a, b) => (a.nivel - b.nivel) || (a.familia < b.familia ? -1 : 1))[0];
  if (fs.length > 1 && baja.nivel < 100) {
    notas.push('**La fruta que la cartera vende más barata contra la moda** es ' + baja.familia + ' (' + fmtPct(baja.nivel) + '): ahí vende así toda la cartera, así que es tema de esa fruta (variedad, tamaño, calidad o canal), no de un cliente.');
  }
  return notas;
}
function notasClientes(d) {
  const notas = notasNivel(d);
  const nom = (m) => m.nombre + ' (' + fmtPct(m.indice - 100, 1, true) + ')';
  const lista = (xs) => xs.slice(0, 5).map(nom).join(', ') + (xs.length > 5 ? ' y ' + (xs.length - 5) + ' más' : '');
  const firmesMenos = d.medidos.filter((m) => m.solido && m.indice < 100).sort((a, b) => (a.indice - b.indice) || desempate(a, b));
  const firmesMas = d.medidos.filter((m) => m.solido && m.indice > 100).sort((a, b) => (b.indice - a.indice) || desempate(a, b));
  if (firmesMenos.length) {
    notas.push('**Pagan menos que el resto, y es firme:** ' + lista(firmesMenos) + '. Al negociar, mostrarles lo que pagó el resto de la cartera por lo mismo frente al Mercado Central; si además venden debajo de lo más barato del mercado, revisar la calidad de lo que se les manda.');
  }
  if (firmesMas.length) notas.push('**Pagan más que el resto, y es firme:** ' + lista(firmesMas) + ': sostener el precio.');
  if (!firmesMenos.length && !firmesMas.length) notas.push('**Ninguna diferencia contra el resto es firme todavía:** todas pueden ser casualidad. Con más fechas se afirman.');
  if (d.unidad === 'clusters') {
    // Con «Contra: sólo los clusters elegidos», los de los otros elegidos (V1168: con alguno sacado,
    // «de afuera del cluster» sería falso).
    notas.push('**Con clusters, el resto de cada uno son ' + restoTxt(d) + '.**'
      + (d.compartidos ? ' ' + (d.compartidos === 1 ? '1 cliente está' : fmtNum(d.compartidos) + ' clientes están') + ' en más de un cluster: cuenta' + (d.compartidos === 1 ? '' : 'n')
        + ' en lo de cada uno de sus clusters y nunca en el resto de ellos, así que esos clusters se parecen más entre sí.' : ''));
  }
  const mucho = d.medidos.concat(d.afuera.filter((a) => a.nivel != null)).filter((m) => m.pctDebajo != null && m.pctDebajo > DEBAJO_MUCHO)
    .sort((a, b) => (b.pctDebajo - a.pctDebajo) || desempate(a, b));
  if (mucho.length) {
    notas.push('**Con más del ' + fmtPct(DEBAJO_MUCHO * 100) + ' de sus kilos debajo de lo más barato del Mercado Central:** '
      + mucho.slice(0, 5).map((m) => m.nombre + ' (' + fmtPct(m.pctDebajo * 100) + ')').join(', ') + (mucho.length > 5 ? ' y ' + (mucho.length - 5) + ' más' : '')
      + '. Venderle por debajo de la peor fruta del mercado es para revisar la calidad de esa partida.');
  }
  return notas;
}

// ══ LA VISTA DE CADA CLIENTE ═════════════════════════════════════════════════════════
const NEGRITA = 1.12;   // los anchos en negrita se estiman un 12% más largos
function tipDe(f, d) {
  const extra = ['Contra el Mercado Central: ' + (d.unidad === 'clusters' ? 'sus clientes pagaron' : 'pagó') + ' el ' + fmtPct(f.dot) + ' de la moda; ' + restoTxt(d) + ', por lo mismo, el ' + fmtPct(f.tick)];
  if (f.pctDebajo != null) extra.push('Debajo de lo más barato del mercado: ' + fmtPct(f.pctDebajo * 100) + ' de sus kilos');
  extra.push('Puesto ' + fmtNum(f.puesto) + ' de ' + fmtNum(d.medidos.length) + ' contra el resto');
  extra.push('Clic: abre su ficha');
  return tipCliente({ nombre: f.nombre, nClientes: f.nClientes, q: f.q, qP: f.qP, indice: f.indice, ic: f.ic, brecha: f.brecha, brechaEstimada: d.estimada,
    qComp: f.qComp, celdas: f.celdas, momento: d.momento, cobertura: f.cobertura, pocaBase: f.pocaBase, provisorio: f.provisorio,
    cobPrecio: f.cobPrecio, firme: f.firme }, extra);
}

function dibujarClientes(d, W, kpis) {
  const filas = d.mostrados;
  const n = filas.length;
  const angosto = W < 560;
  const tam = angosto ? 10.5 : 11;
  const altoFila = angosto ? 24 : 26;

  // ── Las columnas: nombre | dibujo | contra el resto | plata. Lo de la derecha se mide con lo
  //    que va a decir; los encabezados van en dos renglones para no comerse el dibujo.
  const tIdx = filas.map((f) => fmtIndice(f.indice));
  const tPla = filas.map((f) => plataSigno(f.brecha));
  const cIdx = ['Contra', 'el resto'];
  const cPla = d.estimada ? ['Plata', '(estimada)'] : ['De más /', 'de menos'];
  const wIdx = Math.max(...cIdx.map((t) => anchoTexto(t, 10.5) * NEGRITA), ...tIdx.map((t) => anchoTexto(t, tam + 0.5) * NEGRITA));
  const wPla = Math.max(...cPla.map((t) => anchoTexto(t, 10.5) * NEGRITA), ...tPla.map((t) => anchoTexto(t, tam)));
  const anchoNombre = Math.max(84, Math.min(230, Math.round(W * 0.2)));
  const X0 = anchoNombre + 10;
  const gap = angosto ? 10 : 16;
  let conPlata = W >= 480;
  let xPla = W - 4, xIdx = conPlata ? xPla - wPla - gap : W - 4;
  let X1 = xIdx - wIdx - gap;
  if (conPlata && X1 - X0 < 160) { conPlata = false; xIdx = W - 4; X1 = xIdx - wIdx - gap; }

  // ── La escala, en % de la moda: incluye el 100, todos los puntos y rayitas, y el margen hasta
  //    un 30% más del ancho de los puntos (lo que se pasa se corta sin tope: «sigue»).
  const vs = filas.flatMap((f) => [f.dot, f.tick]);
  const mn0 = Math.max(10, Math.min(100, ...vs)), mx0 = Math.min(300, Math.max(100, ...vs));
  let mn = mn0, mx = mx0;
  const ext = Math.max(6, (mx0 - mn0) * 0.3);
  for (const f of filas) {
    if (!f.ic) continue;
    mn = Math.min(mn, Math.max(f.tick * f.ic.lo / 100, mn0 - ext));
    mx = Math.max(mx, Math.min(f.tick * f.ic.hi / 100, mx0 + ext));
  }
  const pad = Math.max(1.5, (mx - mn) * 0.05);
  let lo = Math.max(0, mn - pad), hi = mx + pad;
  if (100 - lo < 4) lo = 96;
  if (hi - 100 < 4) hi = 104;
  const sx = escalaLineal(lo, hi, X0, X1);
  const xDe = (v) => sx(Math.max(lo, Math.min(hi, v)));
  const x100 = sx(100);

  const Y0 = 44, Y1 = Y0 + n * altoFila;
  const yC1 = 17, yC2 = 31;
  const yEje = Y1 + 6;
  let s = '';
  const nTicks = Math.max(3, Math.min(10, Math.floor((X1 - X0) / 64)));
  s += ejeX(sx, { y: yEje, y0: Y0 - 2, ticks: sx.ticks(nTicks), fmt: (v) => fmtNum(v),
    titulo: ['% de la moda del Mercado Central, por kilo (la misma fruta la misma semana)', '% de la moda del Mercado Central, por kilo',
      '% de la moda del Mercado Central', '% de la moda'].find((t) => anchoTexto(t, 11.5) <= X1 - X0 + 36) || '% de la moda' });

  // ── El encabezado: los nombres de las columnas de la derecha y el de la línea del 100, que va
  //    centrado arriba de ella y corrido lo justo para no salirse ni pisar «Contra el resto».
  s += texto(xIdx, yC1, cIdx[0], { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 })
    + texto(xIdx, yC2, cIdx[1], { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 });
  if (conPlata) {
    s += texto(xPla, yC1, cPla[0], { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 })
      + texto(xPla, yC2, cPla[1], { tam: 10.5, color: COLOR.tinta2, ancla: 'end', peso: 600 });
  }
  const topeDer = xIdx - wIdx - 8;
  const lRef = ['Moda del Mercado Central = 100', 'Moda del Mercado Central', 'Moda del mercado', 'Moda']
    .find((t) => anchoTexto(t, 11) * NEGRITA <= topeDer - 2) || 'Moda';
  const wRef = anchoTexto(lRef, 11) * NEGRITA;
  const refIzq = Math.max(2, Math.min(topeDer - wRef, x100 - wRef / 2));

  // ── Las filas.
  filas.forEach((f, i) => {
    const yT = Y0 + i * altoFila, yM = yT + altoFila / 2, yTx = yM + tam * 0.36;
    const tip = tipDe(f, d);
    const color = f.indice >= 100 ? COLOR.mas : COLOR.menos;
    // La fila entera responde al mouse y al clic, no sólo el punto.
    s += '<g class="cpr-m" data-tip="' + escTip(tip) + '" data-clave="' + esc(f.clave) + '">'
      + '<rect x="0" y="' + yT.toFixed(1) + '" width="' + W + '" height="' + altoFila + '" fill="transparent" class="cpr-hit"/>'
      + texto(anchoNombre, yTx, cortarTexto(f.nombre, (anchoNombre - 4) / (f.seguido ? NEGRITA : 1), tam), { tam, color: COLOR.tinta, ancla: 'end', peso: f.seguido ? 700 : 400 })
      + texto(xIdx, yTx, tIdx[i], { tam: tam + 0.5, color: COLOR.tinta, ancla: 'end', peso: 600 })
      + (conPlata ? texto(xPla, yTx, tPla[i], { tam, color: COLOR.tinta2, ancla: 'end' }) : '')
      + '</g>';
    const xT = xDe(f.tick), xP = xDe(f.dot);
    let m = '<g pointer-events="none">';
    // El margen de error, en la misma escala: la rayita × el margen de «contra el resto».
    if (f.ic) {
      const a = f.tick * f.ic.lo / 100, b = f.tick * f.ic.hi / 100;
      const xa = xDe(a), xb = xDe(b);
      m += '<g class="cpr-ic" stroke="' + COLOR.tinta + '" stroke-width="1.5" stroke-linecap="round" stroke-opacity=".75">'
        + '<line x1="' + xa.toFixed(1) + '" y1="' + yM.toFixed(1) + '" x2="' + xb.toFixed(1) + '" y2="' + yM.toFixed(1) + '"/>'
        + (a >= lo ? '<line x1="' + xa.toFixed(1) + '" y1="' + (yM - 4).toFixed(1) + '" x2="' + xa.toFixed(1) + '" y2="' + (yM + 4).toFixed(1) + '"/>' : '')
        + (b <= hi ? '<line x1="' + xb.toFixed(1) + '" y1="' + (yM - 4).toFixed(1) + '" x2="' + xb.toFixed(1) + '" y2="' + (yM + 4).toFixed(1) + '"/>' : '')
        + '</g>';
    }
    // De la rayita al punto: lo que se aparta del resto, en su color.
    if (Math.abs(xP - xT) >= 1) {
      m += '<line class="cpr-mcba-tramo" x1="' + xT.toFixed(1) + '" y1="' + yM.toFixed(1) + '" x2="' + xP.toFixed(1) + '" y2="' + yM.toFixed(1)
        + '" stroke="' + color + '" stroke-width="' + (angosto ? 3 : 4) + '" stroke-opacity=".55" stroke-linecap="round"/>';
    }
    // La rayita gris: lo que cobró el resto de la cartera por lo mismo.
    const hR = angosto ? 12 : 16;
    m += '<rect class="cpr-mcba-resto" x="' + (xT - 1.25).toFixed(1) + '" y="' + (yM - hR / 2).toFixed(1) + '" width="2.5" height="' + hR
      + '" fill="' + COLOR.tinta2 + '"/>';
    // La flecha: el punto, o la rayita, sigue más allá del dibujo (la distancia que se ve es menor).
    if (f.dot > hi || f.tick > hi) m += texto(X1 + 3, yM + 3, '▶', { tam: 8, color: COLOR.tinta2 });
    if (f.dot < lo || f.tick < lo) m += texto(X0 - 3, yM + 3, '◀', { tam: 8, color: COLOR.tinta2, ancla: 'end' });
    s += m + '</g>';
    s += punto(xP, yM, { r: angosto ? 4.5 : 5, color, hueco: !f.solido, tip, clave: f.clave });
  });
  // La línea del 100 (la moda), encima, con su nombre arriba.
  s += '<g pointer-events="none">' + lineaRef(x100, Y0 - 4, x100, Y1 + 2, '')
    + texto(refIzq + wRef / 2, yC2, lRef, { tam: 11, color: COLOR.tinta2, peso: 600, halo: true, ancla: 'middle' }) + '</g>';

  // Lo que no entró en el gráfico se dice en el gráfico.
  const pie = [];
  if (d.ocultos > 0) pie.push('y ' + unidadesTxt(d, d.ocultos) + ' más en la tabla (los de menos plata en juego)');
  if (d.afuera.length) pie.push(unidadesTxt(d, d.afuera.length) + (d.afuera.length === 1 ? ' que no se puede comparar' : ' que no se pueden comparar') + ', también en la tabla (con el motivo)');
  let H = yEje + 44;
  if (pie.length) {
    const txt = pie.join(' · ');
    const ls = renglones(txt.charAt(0).toUpperCase() + txt.slice(1) + '.', W - 8, 11);
    ls.forEach((l, i) => { s += texto(4, yEje + 58 + i * 15, l, { tam: 11, color: COLOR.tinta2, clase: 'cpr-pie' }); });
    H = yEje + 58 + (ls.length - 1) * 15 + 10;
  }
  const svg = svgDoc({ ancho: W, alto: H, titulo: 'Contra el Mercado Central: ' + unidadesTxt(d, n),
    desc: d.unidad === 'clusters'
      ? 'Cada fila es un cluster: el punto es lo que pagaron sus clientes como porcentaje de la moda del Mercado Central; la rayita gris, lo que cobraron ' + restoTxt(d) + ' por lo mismo.'
      : 'Cada fila es un cliente: el punto es lo que pagó como porcentaje de la moda del Mercado Central; la rayita gris, lo que cobró el resto de la cartera por lo mismo.',
    cuerpo: s });

  const leyenda = [
    { color: COLOR.mas, t: d.unidad === 'clusters' ? 'Paga más que ' + restoTxt(d) + ' por lo mismo' : 'Paga más que el resto de la cartera por lo mismo' },
    { color: COLOR.menos, t: 'Paga menos' },
    { color: COLOR.tinta2, hueco: true, t: 'Hueco: no decidir con él todavía' },
    { color: COLOR.tinta2, rayita: true, t: d.unidad === 'clusters' ? 'Rayita gris: lo que cobraron ' + restoTxt(d) + ' por lo mismo' : 'Rayita gris: lo que cobró el resto por lo mismo' },
    { color: COLOR.tinta, linea: true, t: 'Margen de error del ' + fmtPct(NIVEL_MARGEN * 100) },
  ];
  return resultado({ svg, alto: H, kpis, tabla: tablaClientes(d, W), notas: notasClientes(d), avisos: avisosClientes(d), leyenda,
    datos: { ver: 'clientes', ancho: W, mostrados: filas.map((f) => f.clave), conPlata, escala: [lo, hi] } });
}

// La tabla gemela: TODOS los medidos (no sólo los del gráfico), los de afuera con su motivo y, al
// pie, la cartera entera. Las columnas, según el ancho (como en el ranking del índice):
//   · ancha (1000 px o más): las diez;
//   · media (600 a 999): contra el resto, lo que pagó contra la moda, la plata, debajo de lo más
//     barato y la confianza; el margen, lo del resto y la base quedan en el globito del gráfico;
//   · angosta (menos de 600): contra el resto, la plata y la confianza.
// «Confianza» lleva guiones invisibles en el encabezado (la base no parte los encabezados): se
// corta sólo si no entra.
const GUION = String.fromCharCode(173);
function tablaClientes(d, W) {
  const modo = W >= 1000 ? 'ancha' : W >= 600 ? 'media' : 'angosta';
  const nivel = fmtPct(NIVEL_MARGEN * 100);
  const nombre = (x) => ({ h: '<a class="cpr-at-cli" data-clave="' + esc(x.clave) + '" title="' + esc(x.nombre) + '">' + esc(x.nombre) + '</a>' });
  const plata = (b) => ({ h: '<span style="color:' + (b >= 0 ? COLOR.mas : COLOR.menos) + '">' + esc(plataSigno(b, modo !== 'ancha')) + '</span>' });
  const confCorta = (m) => (m.pocaBase ? 'Poca base' : m.provisorio ? 'Provisorio' : m.firme ? 'Firme' : 'Dudoso');
  const pct = (v) => (v != null ? fmtPct(v) : '—');
  const c = d.cartera;
  // Cada columna: su encabezado, lo de un medido, lo de uno de afuera y lo del pie.
  const COLS = {
    puesto: { t: '#', a: 'r', tip: 'Puesto contra ' + restoTxt(d), m: (m) => String(m.puesto), a_: () => '—', pie: '' },
    cliente: { t: mayus(d.u1 || 'cliente'), a: 'l', m: nombre, a_: nombre, pie: 'Toda la cartera' },
    indice: { t: 'Contra el resto', a: 'r', tip: '100 = paga como ' + restoTxt(d) + ' por lo mismo, frente al Mercado Central',
      m: (m) => ({ h: '<b>' + esc(fmtIndice(m.indice)) + '</b>' }), a_: () => '—', pie: '' },
    margen: { t: 'Margen ' + nivel, a: 'r', tip: 'Entre estos dos números está «contra el resto» ' + nivelTxt() + ': lo que puede moverse por casualidad',
      m: (m) => (m.ic ? fmtIndice(m.ic.lo) + ' a ' + fmtIndice(m.ic.hi) : '—'), a_: () => '—', pie: '' },
    pago: { t: 'Pagó (% de la moda)', a: 'r', tip: 'Lo que pagó por kilo, como porcentaje de la moda del Mercado Central de esa fruta esa semana (aproximado)',
      m: (m) => fmtPct(m.dot), a_: (a) => pct(a.nivel), pie: pct(c.nivel) },
    resto: { t: 'El resto (% de la moda)', a: 'r', tip: 'Lo que ' + (d.unidad === 'clusters' ? 'cobraron ' : 'cobró ') + restoTxt(d) + ' por lo mismo, como porcentaje de la moda (aproximado)',
      m: (m) => fmtPct(m.tick), a_: () => '—', pie: '' },
    plata: { t: d.estimada ? 'Plata (estimada)' : 'De más / de menos', a: 'r',
      tip: d.estimada ? 'Estimada: lo que pagó contra lo que habría pagado al nivel del resto, frente al mercado de cada semana'
        : 'Lo que pagó contra lo que habrían pagado los demás por lo mismo',
      m: (m) => plata(m.brecha), a_: () => '—', pie: '' },
    base: { t: 'Base comparable', a: 'r', tip: 'Bultos con precio, kilos y mercado que encontraron con quién compararse (y qué parte de lo suyo con precio son)',
      m: (m) => fmtNum(m.qComp) + ' b. (' + fmtPct(m.cobertura * 100) + ')', a_: (a) => fmtNum(a.q) + ' b. remitidos', pie: '' },
    debajo: { t: 'Debajo del más barato', a: 'r', tip: 'De sus kilos con precio, los que se vendieron por debajo del precio más bajo de esa fruta en el Mercado Central esa semana',
      m: (m) => (m.pctDebajo != null ? fmtPct(m.pctDebajo * 100) : '—'), a_: (a) => (a.pctDebajo != null ? fmtPct(a.pctDebajo * 100) : '—'),
      pie: c.pctDebajo != null ? fmtPct(c.pctDebajo * 100) : '—' },
    conf: { t: ['Con', 'fian', 'za'].join(GUION), a: 'l', partir: true,
      m: (m) => (modo === 'ancha' ? confianzaTxt(m) : { t: confCorta(m), tip: confianzaTxt(m) }),
      a_: (a) => 'Afuera: ' + a.motivo + (modo === 'ancha' ? '' : ' (' + fmtNum(a.q) + ' b. remitidos)'), pie: '' },
  };
  const elegidas = modo === 'ancha'
    ? [['puesto', '4%'], ['cliente', '18%'], ['indice', '8%'], ['margen', '10%'], ['pago', '8%'], ['resto', '8%'], ['plata', '11%'], ['base', '10%'], ['debajo', '9%'], ['conf', '14%']]
    : modo === 'media'
      ? [['puesto', '5%'], ['cliente', '24%'], ['indice', '12%'], ['pago', '12%'], ['plata', '15%'], ['debajo', '13%'], ['conf', '19%']]
      : [['puesto', '8%'], ['cliente', '33%'], ['indice', '17%'], ['plata', '22%'], ['conf', '20%']];
  const cols = elegidas.map(([k, w]) => ({ ...COLS[k], w }));
  const filas = [];
  for (const m of d.medidos) filas.push({ clave: m.clave, clase: m.solido ? '' : 'cpr-at-dudoso', celdas: cols.map((x) => x.m(m)) });
  for (const a of d.afuera) filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: cols.map((x) => x.a_(a)) });
  // El pie, sólo si dice algún número (angosta no lleva ninguna columna de la cartera entera).
  const pie = cols.map((x) => x.pie);
  return tablaHtml({
    ancho: W,
    columnas: cols.map((x) => ({ t: x.t, a: x.a, w: x.w, tip: x.tip, partir: x.partir })),
    filas,
    pie: c.nivel != null && pie.filter(Boolean).length > 1 ? pie : null,
    vacio: 'No hay ' + (d.uN || 'clientes') + ' en lo que se está mirando',
  });
}

// ══ LA VISTA «LA CARTERA SEMANA A SEMANA» ════════════════════════════════════════════
function tipSemana(se, p) {
  const l = [se.nombre + ' · ' + ventanaTxt(p.lunes, 'semana'),
    'La cartera vendió al ' + fmtPct(p.indice) + ' de la moda del Mercado Central',
    'Pagaron ' + fmtPlata(p.P / p.kg) + ' por kilo; la moda: ' + fmtPlata(p.moda) + ' por kilo',
    fmtNum(p.q) + ' bultos con precio (' + fmtNum(p.kg) + ' kg)',
    'Mercado: ' + fmtNum(p.filas) + (p.filas === 1 ? ' fila' : ' filas') + ' de ' + fmtNum(p.dias) + (p.dias === 1 ? ' día' : ' días')];
  if (p.poco) l.push('⚠ Poco dato: menos de ' + MIN_BULTOS_COMPARABLES + ' bultos con precio');
  if (p.salto) {
    l.push('⚠ Esa semana cambió lo que vendía el Mercado Central de esta fruta' + (p.mezcla != null ? ' (eso solo movió la moda un ' + fmtPct(p.mezcla * 100, 0, true) + ')' : '')
      + ': el salto es del mercado, no de la cartera. La línea se corta acá.');
  }
  return l.join('\n');
}

function dibujarSemanas(d, W, kpis) {
  const enG = d.series.filter((s) => s.enGrafico);
  const sem = d.semanas, n = sem.length;
  const angosto = W < 560;
  const H = Math.round(Math.max(320, Math.min(540, W * 0.52)));
  const X0 = 60, X1 = W - 14, Y0 = 30, Y1 = H - 58;
  const sx = n > 1 ? escalaLineal(0, n - 1, X0 + 10, X1 - 10) : escalaLineal(-1, 1, X0, X1);
  const vals = enG.flatMap((se) => se.puntos.filter(Boolean).map((p) => p.indice));
  const mn = Math.max(10, Math.min(100, ...vals)), mx = Math.min(300, Math.max(100, ...vals));
  const pad = Math.max(3, (mx - mn) * 0.08);
  const lo = Math.max(0, mn - pad), hi = mx + pad;
  const sy = escalaLineal(lo, hi, Y1, Y0);
  const yDe = (v) => sy(Math.max(lo, Math.min(hi, v)));
  let s = ejeY(sy, { x: X0, x1: X1, ticks: sy.ticks(angosto ? 4 : 6), fmt: (v) => fmtNum(v), titulo: angosto ? '% de la moda' : '% de la moda del Mercado Central' });
  // Las semanas: tantas marcas como entran sin pisarse.
  const wEt = anchoTexto('30/12', 11) + 14;
  const paso = Math.max(1, Math.ceil(n * wEt / Math.max(1, X1 - X0)));
  const ticks = [];
  for (let i = 0; i < n; i += paso) ticks.push(i);
  s += ejeX(sx, { y: Y1, y0: Y0, ticks, fmt: (i) => fmtDia(sem[i]), titulo: angosto ? 'Semana (desde el lunes)' : 'Semana (la fecha es la del lunes)' });
  const lRef = angosto ? 'Moda = 100' : 'Moda del Mercado Central = 100';
  s += lineaRef(X0, yDe(100), X1, yDe(100), lRef, { ancla: 'end', dx: -4, dy: -5 });
  // Las líneas primero y los puntos después: ninguna línea tapa el punto de otra fruta.
  let lineas = '', puntos = '';
  for (const se of enG) {
    for (let i = 0; i + 1 < n; i++) {
      const a = se.puntos[i], b = se.puntos[i + 1];
      if (!a || !b || b.salto) continue;
      lineas += '<line x1="' + sx(i).toFixed(1) + '" y1="' + yDe(a.indice).toFixed(1) + '" x2="' + sx(i + 1).toFixed(1) + '" y2="' + yDe(b.indice).toFixed(1)
        + '" stroke="' + se.color + '" stroke-width="2"' + (a.poco || b.poco ? ' stroke-dasharray="2 3" class="cpr-mcba-poco"' : '') + ' stroke-linecap="round"/>';
    }
    se.puntos.forEach((p, i) => {
      if (!p) return;
      puntos += punto(sx(i), yDe(p.indice), { r: 4, color: se.color, hueco: p.poco, tip: tipSemana(se, p) });
      if (p.indice > hi || p.indice < lo) puntos += texto(sx(i) + 7, yDe(p.indice) + 4, p.indice > hi ? '▲' : '▼', { tam: 9, color: COLOR.tinta2 });
    });
  }
  s += '<g pointer-events="none">' + lineas + '</g>' + puntos;
  const fuera = d.series.length - enG.length;
  let HH = H;
  if (fuera > 0) {
    s += texto(4, H - 6, cortarTexto('y ' + fuera + (d.porFamilia ? (fuera === 1 ? ' fruta más' : ' frutas más') : (fuera === 1 ? ' producto más' : ' productos más')) + ' en la tabla (' + (d.porFamilia ? 'las' : 'los') + ' de menos volumen)', W - 8, 11),
      { tam: 11, color: COLOR.tinta2, clase: 'cpr-pie' });
    HH = H + 4;
  }
  const svg = svgDoc({ ancho: W, alto: HH, titulo: 'La cartera contra el Mercado Central, semana a semana',
    desc: 'Cada línea es ' + (d.porFamilia ? 'una fruta' : 'un producto') + ': a cuánto de la moda del Mercado Central vendió la cartera cada semana. 100 = la moda.',
    cuerpo: s });
  const leyenda = enG.map((se) => ({ color: se.color, linea: true, t: se.nombre }))
    .concat([{ color: COLOR.tinta2, hueco: true, t: 'Hueco y punteado: semana con poco dato (menos de ' + MIN_BULTOS_COMPARABLES + ' bultos con precio)' }]);
  const notas = [];
  // Con clusters sacados y «Contra: todos», esta vista es de toda la cartera y no cambia al sacar uno
  // (V1168: «no me los saca del gráfico de abajo»): se dice, y cómo ver sólo la de los elegidos.
  const deQuien = carteraTxt(d);
  if (deQuien) {
    notas.push('**La cartera son ' + deQuien + ':** con «Contra: todos los demás clientes», sacar un cluster no cambia esta vista. Para ver sólo la de los clusters elegidos, poné «Contra: sólo los clusters elegidos».');
  }
  for (const se of d.series.filter((x) => x.primeras != null).slice(0, 4)) {
    notas.push('**' + se.nombre + ':** ' + fmtPct(se.primeras) + ' de la moda en las primeras ' + SEMANAS_PUNTA + ' semanas con dato y ' + fmtPct(se.ultimas) + ' en las últimas ' + SEMANAS_PUNTA + '.');
  }
  if (d.saltos.length) notas.push('**La línea se corta** donde cambió lo que vendía el Mercado Central (entró o salió una variedad, un tamaño, una calidad o un origen) y eso solo movió la moda más de un ' + fmtPct(CAMBIO_MEZCLA * 100) + ': ' + saltosTxt(d.saltos) + '. Ese salto es del mercado, no de la cartera (en la tabla, con asterisco).');
  if (d.porFamilia) notas.push('Cada línea junta los productos de esa fruta como salieron esa semana: si una semana se vendió más de la caja que vale más por kilo, la línea sube sin que nadie pague mejor. Para ver cada producto, elegí la familia arriba.');
  notas.push('Acá no se pone un cliente al lado de otro: para eso está «Cada cliente», que compara a cada uno con el resto por lo mismo.');
  if (d.momento !== 'semana') notas.push('Esta vista va siempre semana por semana: «Comparar en» cambia «Cada cliente», no esto.');
  return resultado({ svg, alto: HH, kpis, tabla: tablaSemanas(d, W), notas, avisos: avisosComunes(d), leyenda,
    datos: { ver: 'semanas', ancho: W, series: enG.map((x) => x.id), semanas: sem } });
}

// La tabla gemela: una fila por semana y una columna por fruta (o producto), con TODAS las series.
function tablaSemanas(d, W) {
  const S = d.series;
  const wSem = W < TABLA_ANGOSTA ? 22 : 16;
  const wCol = ((100 - wSem) / Math.max(1, S.length)).toFixed(2) + '%';
  const columnas = [{ t: 'Semana', a: 'l', w: wSem + '%' }].concat(S.map((se) => ({ t: corto(se.nombre, 26), a: 'r', w: wCol,
    tip: se.nombre + ': a cuánto de la moda del Mercado Central vendió la cartera esa semana (100 = la moda)' })));
  const filas = d.semanas.map((l, i) => ({ celdas: [{ t: 'sem. ' + fmtDia(l), tip: ventanaTxt(l, 'semana') }].concat(S.map((se) => {
    const p = se.puntos[i];
    if (!p) return '—';
    // El asterisco: esa semana cambió lo que vendía el mercado (en el dibujo, la línea se corta).
    const v = fmtPct(p.indice) + (p.salto ? '*' : '');
    const tip = fmtNum(p.q) + ' bultos con precio (' + fmtNum(p.kg) + ' kg)' + (p.poco ? ': poco dato' : '')
      + (p.salto ? '. * Esa semana cambió lo que vendía el Mercado Central de esta fruta: no se compara con la semana anterior' : '');
    if (p.poco) return { h: '<i style="color:#64748b">' + esc(v) + '</i>', tip };
    return { t: v, tip };
  })) }));
  const pie = ['Todo el período'].concat(S.map((se) => fmtPct(se.nivel)));
  return tablaHtml({ ancho: W, columnas, filas, pie, vacio: 'No hay semanas con precio del Mercado Central' });
}

export default mcba;
