// src/servicios/sg_precios_h_embudo.js
// ══ HERRAMIENTA · EMBUDO DE CONFIANZA (V1165) ═══════════════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto. Evaluá herramientas que usen empresas que
// hacen consultoría en administración de la venta... y subilas todas, las quiero usar y
// después voy a decirte con cuál me quedo».
//
// LA PREGUNTA. La matriz pone a cada cliente arriba o abajo de 100. Pero no es lo mismo un
// cliente que compró tres semanas y quedó en 115 que uno que compró todas las semanas y quedó
// en 97: con poca base, una diferencia grande puede salir de pura casualidad (le tocó una
// semana cara, un producto que justo ese día valía más); con mucha base, hasta una diferencia
// chica es de verdad. Esta herramienta dibuja hasta dónde llega la casualidad según la base.
//
// DE DÓNDE SALE. Es el «funnel plot» de David Spiegelhalter («Funnel plots for comparing
// institutional performance», Statistics in Medicine 24, 2005), el gráfico con que el NHS
// inglés compara hospitales (paquete FunnelPlotR de NHS-R; guía de Verburg y otros, Stat
// Methods Med Res 2018): cada hospital es un punto, su resultado contra su tamaño, y dos
// curvas que se cierran hacia la derecha marcan lo que cabe en la casualidad.
//
// LAS CUENTAS, todas sobre comparables() de la base: el mismo producto en el mismo momento,
// contra los DEMÁS clientes sin él (si se contara a sí mismo, el grande se escondería en su
// propio promedio). Lo que no tiene precio todavía cuenta en el volumen y nunca en el precio.
//   · Cada CELDA de un cliente (un producto en una semana) da un salto x = ln(precio/ref).
//   · BASE EFECTIVA de un cliente: cuántas celdas «parejas» valen las suyas, n = (Σa)²/Σa²
//     (Kish), con a = lo que habría pagado a precio de los demás en esa celda (aRef). Es el
//     MISMO peso que tiene cada celda en su índice, así que la casualidad del índice es
//     exactamente σ/√n. (La especificación decía pesar por bultos: un bulto de sandía no pesa
//     en el índice lo que uno de damasco, y la base tiene que medir la precisión del índice que
//     se dibuja.) Cuenta celdas y no bultos sueltos: los bultos de una misma semana se parecen
//     entre sí. Diez celdas parejas valen 10; diez donde una pesa el 90%, poco más de 1.
//   · DISPERSIÓN TÍPICA σ: cuánto salta el precio de un cliente de una celda a otra
//     ALREDEDOR DE SU PROPIO NIVEL, juntando a todos los clientes. Es la de la base,
//     dispersion().celdas (la misma que pone el piso del margen de la matriz): varianza «dentro»
//     de cada cliente, con la corrección por grados de libertad. NO se mide alrededor de 100: el
//     que paga siempre 10% más no «salta», es así, y eso es justo lo que se quiere encontrar.
//     Medida alrededor de 100, σ mezclaría las diferencias de verdad con la casualidad: en los
//     datos de prueba daba 10,1% en vez de 5,5% y escondía a más de la mitad de los que pagan
//     distinto. (Hasta la revisión del 12/12 el embudo tenía su propia cuenta, que juntaba a los
//     clientes pesando sus grados de libertad en vez de su plata: daba lo mismo salvo décimas.)
//     NO se usa sigmaModerada (el σ de cada cliente completado con el de la cartera): el embudo
//     es UNA curva para todos, y eso pide una sola casualidad. Con la de cada cliente, cada uno
//     tendría su propio embudo y no habría curva que dibujar.
//   · EL EMBUDO para una base n: 100·exp(±z·σ/√n), z = el del margen de la base (NIVEL_MARGEN,
//     95%) y 3,09 (99,8%). Con ~50 clientes, al 95% caen afuera unos 2 ó 3 por casualidad; al
//     99,8%, ninguno: por eso las dos curvas.
//
// «EMBUDO: AJUSTADO» (lo normal). La cuenta de arriba supone que cada celda es independiente
// de las otras. Si los productos de una misma semana de un cliente se mueven juntos (le tocó
// una partida mejor, cerró todo junto ese día), la casualidad es más grande de lo que parece.
// Se mide en los datos: las semanas de cada cliente se parten en dos mitades salteadas (1ª,
// 3ª, 5ª… y 2ª, 4ª, 6ª…). Al restar una mitad de la otra, el nivel del cliente se cancela y
// queda casualidad pura, de la que se sabe cuánto debería dar si las celdas fueran
// independientes. φ = promedio de z² de esas diferencias, con el 10% de cada punta recortado
// como hace Spiegelhalter, y dividido por lo que ese recorte da cuando no hay nada (0,68 con
// 10%): sin la corrección, el recorte solo ya da 0,68 y el ajuste no saltaría nunca. Si φ > 1,
// σ se multiplica por √φ. Es el «efecto de diseño» de Kish para celdas que vienen en grupos,
// medido en vez de supuesto.
//
// «CONTRA LO COMÚN» es la sobredispersión de Spiegelhalter tal cual la pidió la
// especificación: φ = promedio de los z² de los CLIENTES (z = ln(índice/100)·√n/σ) con el 10%
// de cada punta recortado; si da más de 1, σ se multiplica por √φ. NO es el modo de entrada,
// y en pantalla no dice «casualidad», porque con ese ajuste σ se cancela: σ·√φ no depende de
// σ (en los datos de prueba da 0,1799 con σ = 0,055, 0,111 ó 0,028). El embudo deja de medir
// la casualidad y pasa a medir lo común entre clientes. Llamar «puede ser casualidad» a lo
// que queda adentro habría sido falso: en los datos de prueba quedaban adentro 42 de 47
// clientes, y 27 de ellos tienen una diferencia que no es casualidad. Sirve para otra cosa:
// cuando casi todos pagan distinto de verdad, marca a los que se salen de lo común.
//
// POCA BASE (menos de 3 celdas o de 20 bultos comparables, la regla de la base): se dibujan
// huecos y no reciben veredicto, caigan donde caigan. Una celda sola puede ser una partida de
// otra calidad, y con tan poco el supuesto de que la casualidad «se porta normal» no aguanta.
// PROVISORIO (más de la mitad de sus bultos sin precio todavía, o.provisorio de la base): lo
// mismo. Lo que se liquida primero no tiene por qué parecerse a lo que falta, y eso no es
// casualidad que el embudo pueda medir.
//
// En pantalla no se dice «celda»: se dice «producto-semana» (unidadCelda de la base).
//
// CON «COMPARAR: CLUSTERS» (V1166, contrato en AN/specs/CLUSTERS_BASE.md) cada punto es un
// cluster, contra los clientes de AFUERA de él (comparables por unidad: un cluster nunca se
// compara contra sí mismo y un cliente compartido no se resta dos veces). La casualidad no puede
// salir sólo de los clusters: con 2 o 3 hay muy pocos para medirla, y un cluster junta clientes
// que se compensan y salta menos que cada uno sin negociar junto (ver «LA CASUALIDAD CON
// CLUSTERS» en la base). Por eso, igual que la base:
//   · σ es la de comparables(), que ya trae el piso de los clientes (pisoDeClientes);
//   · el ajuste por semanas parecidas (φ) es el MAYOR entre el de los clusters y el de los
//     clientes (ctx.comoClientes()), y lo mismo los grados de libertad con que se midió.
// «Contra lo común» sigue siendo entre las unidades que se dibujan (es lo común entre ELLAS).
// Desde la V1168 entran SÓLO los clusters elegidos arriba: el que se saca no es punto ni va a la tabla.
// Con «Contra: sólo los clusters elegidos», cada uno se compara contra los clientes de los otros
// elegidos que no están en él: lo dicen la nota y el aviso de la base (ctx.avisoBase, del catálogo).
// Con un solo elegido, el vacío dice cómo salir (elegir más arriba) o la razón de ese cluster: «Armá
// otro cluster» queda para cuando de verdad hay uno solo y no se sacó ninguno.

import {
  aRedondo, cerrarSuma, comparables, porCliente, sumar, fmtNum, fmtPlata, fmtPlataCorta, fmtPct, fmtIndice, escalaLineal, escalaLog,
  ejeX, ejeY, lineaRef, punto, texto, ubicarEtiquetas, svgDoc, tablaHtml, kpi, resultado, COLOR,
  corto, esc, anchoTexto, unidadCelda, NIVEL_MARGEN, zDe as zNivel, MIN_CELDAS, MIN_BULTOS_COMPARABLES,
  TABLA_ANGOSTA,
} from './sg_precios_analisis.js';

// La curva de adentro es el MISMO nivel que el margen de la matriz (95%); la de afuera, la de
// Spiegelhalter (99,8%, unos «3 desvíos»).
export const Z95 = zNivel(NIVEL_MARGEN);
export const Z998 = zNivel(0.998);
export const P95 = fmtPct(NIVEL_MARGEN * 100, 1).replace(/,0%$/, '%');   // «95%»
export const P998 = fmtPct(99.8, 1);                                       // «99,8%»
export const RECORTE = 0.1;         // Spiegelhalter: el 10% de cada punta, recortado
export const MIN_CLIENTES = 5;      // menos clientes que esto, φ no se puede medir
export const POCOS_GL = 10;         // menos «celdas repetidas» que esto, la casualidad es aproximada

const MODOS = ['si', 'no', 'comun'];
const POCA = 'Poca base: no alcanza para decir';
const PROVISORIO = 'Provisorio: falta precio en más de la mitad';
export const VEREDICTOS = {
  casualidad: { mas: 'Paga más, de verdad', menos: 'Paga menos, de verdad', adentro: 'Puede ser casualidad',
    poca: POCA, provisorio: PROVISORIO },
  comun: { mas: 'Paga más que lo común', menos: 'Paga menos que lo común', adentro: 'Dentro de lo común',
    poca: POCA, provisorio: PROVISORIO },
};
const QUE = { dia: 'días', semana: 'semanas', mes: 'meses', periodo: 'momentos' };
const MISMO = { dia: 'un mismo día', semana: 'una misma semana', mes: 'un mismo mes', periodo: 'un mismo momento' };
const pocaTxt = (m) => 'menos de ' + MIN_CELDAS + ' ' + unidadCelda(m, MIN_CELDAS) + ' o de ' + MIN_BULTOS_COMPARABLES + ' bultos comparables';

// ══ LAS CUENTAS (puras: se prueban sueltas) ═════════════════════════════════════════
const salto = (c) => Math.log(aRedondo(c.precio / c.ref));
const celdaValida = (c) => c && c.precio > 0 && c.ref > 0 && c.aRef > 0 && Number.isFinite(Math.log(c.precio / c.ref));

// Base efectiva (Kish) de un juego de celdas, pesadas como en el índice.
export function baseEfectiva(cs) {
  let a = 0, b = 0;
  for (const c of cs || []) {
    const w = Number(c && c.aRef) || 0;
    if (w > 0) { a += w; b += w * w; }
  }
  return b > 0 ? a * a / b : 0;
}

function mediaPesada(cs) {
  const A = sumar(cs, (c) => c.aRef);
  return A > 0 ? sumar(cs, (c) => c.aRef * salto(c)) / A : 0;
}

// Con cuántos «grados de libertad» se midió la casualidad (la σ es la de la base,
// dispersion().celdas): cada cliente con dos celdas o más aporta su base efectiva menos una
// (gasta una en su propio nivel). Con menos de POCOS_GL, el embudo es aproximado.
export function gradosDe(grupos) {
  let gl = 0;
  for (const cs0 of grupos || []) {
    const cs = (cs0 || []).filter(celdaValida);
    if (cs.length >= 2) gl += baseEfectiva(cs) - 1;
  }
  return gl;
}

// Los límites del embudo para una base n.
export function limites(n, sigma, z) {
  const h = n > 0 && sigma >= 0 ? z * sigma / Math.sqrt(n) : Infinity;
  return { lo: 100 * Math.exp(-h), hi: 100 * Math.exp(h) };
}

// Cuántas «casualidades» se aparta un índice de 100 con esa base.
export function zDe(indice, n, sigma) {
  const y = Math.log(indice / 100);
  if (sigma > 0 && n > 0) return y * Math.sqrt(n) / sigma;
  return y === 0 ? 0 : Math.sign(y) * Infinity;
}

// Recorte de Spiegelhalter: lo de las puntas se lleva al valor del 10% (y del 90%).
export function recortar(zs, p = RECORTE) {
  const s = (zs || []).slice().sort((a, b) => a - b);
  const K = s.length;
  if (!K) return [];
  const k = Math.floor(K * p);
  const lo = s[k], hi = s[K - 1 - k];
  return zs.map((z) => Math.min(hi, Math.max(lo, z)));
}

// Promedio de z² con las puntas recortadas: la receta publicada, tal cual.
export function phiRecortado(zs, p = RECORTE) {
  const K = (zs || []).length;
  if (!K) return null;
  return sumar(recortar(zs, p), (z) => z * z) / K;
}

// ── la normal, para saber cuánto da el recorte cuando no hay nada ──
// erf de Abramowitz y Stegun 7.1.26 (error < 1,5e-7): alcanza de sobra para esto.
function erf(x) {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
const normalAcum = (x) => 0.5 * (1 + erf(x / Math.SQRT2));
const normalDens = (x) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
function cuantilNormal(q) {
  let lo = -10, hi = 10;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (normalAcum(m) < q) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// Lo que da en promedio z² recortado cuando z es casualidad pura (normal): 1 sin recorte;
// 0,68 recortando el 10% de cada punta. γ = la fracción que de verdad se recortó (k/K).
export function consistenciaRecorte(gamma) {
  if (!(gamma > 0)) return 1;
  const a = cuantilNormal(1 - gamma);
  return (1 - 2 * gamma) - 2 * a * normalDens(a) + 2 * gamma * a * a;
}

// Las dos mitades salteadas de las semanas (o días, o meses) de un cliente.
export function mitades(cs0) {
  const cs = (cs0 || []).filter(celdaValida);
  const vs = [...new Set(cs.map((c) => String(c.ventana)))].sort();
  if (vs.length < 2) return null;
  const lado = new Map(vs.map((v, i) => [v, i % 2]));
  const h = [[], []];
  for (const c of cs) h[lado.get(String(c.ventana))].push(c);
  return { d: mediaPesada(h[0]) - mediaPesada(h[1]), nA: baseEfectiva(h[0]), nB: baseEfectiva(h[1]) };
}

// El ajuste por semanas parecidas: ¿las dos mitades de cada cliente se separan más de lo que
// daría la casualidad celda por celda? φ ≈ 1 si no; más de 1 si las celdas vienen en grupos.
export function phiRuido(grupos, sigma) {
  if (!(sigma > 0)) return { phi: null, k: 0 };
  const zs = [];
  for (const cs of grupos || []) {
    const m = mitades(cs);
    if (!m || !(m.nA > 0) || !(m.nB > 0)) continue;
    zs.push(m.d / (sigma * Math.sqrt(1 / m.nA + 1 / m.nB)));
  }
  if (zs.length < MIN_CLIENTES) return { phi: null, k: zs.length };
  const gamma = Math.floor(zs.length * RECORTE) / zs.length;
  return { phi: phiRecortado(zs) / consistenciaRecorte(gamma), k: zs.length };
}

// La sobredispersión de Spiegelhalter entre clientes: φ = promedio recortado de los z² de los
// clientes contra 100. puntos: [{ indice, nef }].
export function phiEntre(puntos, sigma) {
  if (!(sigma > 0)) return null;
  const zs = (puntos || []).filter((p) => p.nef > 0 && p.indice > 0).map((p) => zDe(p.indice, p.nef, sigma));
  return zs.length >= MIN_CLIENTES ? phiRecortado(zs) : null;
}

// El motivo tiene que ser LA razón. Con «sólo los elegidos», el que se queda sin con quién
// compararse es porque ningún OTRO ELEGIDO llevó lo mismo (los demás quizá sí). ctx.ningunOtroTxt
// lo dice según la base y lo que se compara («nadie más», «ningún otro del cluster «X»», «nadie de
// afuera del cluster»...).
function motivoAfuera(c, ctx) {
  if (!(c.qP > 0)) return c.qRaro > 0 && !(c.qSin > 0) ? 'sus precios quedaron afuera por raros' : 'todo sin precio todavía';
  return ctx.ningunOtroTxt + ' llevó lo mismo en el mismo momento';
}

const lleno = (p) => p.veredicto === 'mas' || p.veredicto === 'menos';
const fmtSigma = (s) => '±' + fmtNum(s * 100, 1) + '%';
const clientes = (n) => n + (n === 1 ? ' cliente' : ' clientes');
// «cliente» o «cluster», según lo que se compara (d.unidad).
const uTxt = (d, n) => (d.unidad === 'clusters' ? (n === 1 ? 'cluster' : 'clusters') : (n === 1 ? 'cliente' : 'clientes'));
const uN = (d, n) => n + ' ' + uTxt(d, n);
// Contra quién se compara cada cluster, según «Contra» (V1168): con «todos los demás clientes», los
// clientes de afuera de él; con «sólo los clusters elegidos», los de los otros clusters elegidos que no
// están en él (ctx.otrosTxt). Es lo que dice el aviso de la base (ctx.avisoBase, lo pone el catálogo):
// una nota que dijera «los de afuera» con la base acotada lo contradiría.
const contraQuien = (d) => (d.baseRestringida && d.otrosTxt ? d.otrosTxt + ' que no están en él' : 'los clientes de afuera de él');
// Las celdas válidas de cada unidad que encontró la base.
const gruposDe = (comp) => [...comp.values()].filter((o) => o.indice != null).map((o) => o.celdas.filter(celdaValida));
// El índice y la base efectiva de cada unidad que encontró la base, para phiEntre().
const puntosDe = (comp) => [...comp.values()].filter((o) => o.indice != null)
  .map((o) => ({ indice: o.indice, nef: baseEfectiva(o.celdas.filter(celdaValida)) }));
// El mayor de dos φ (null si no se pudo medir).
const mayor = (a, b) => (a.phi == null ? b : b.phi == null ? a : (b.phi > a.phi ? b : a));

// ══ LA HERRAMIENTA ═══════════════════════════════════════════════════════════════════
const embudo = {
  id: 'embudo',
  titulo: 'Embudo de confianza',
  corto: 'Embudo de confianza',
  grupo: 'precio',
  orden: 2,
  origen: 'El gráfico de embudo de David Spiegelhalter («Funnel plots for comparing institutional performance», Statistics in Medicine, 2005), con el que el NHS inglés compara hospitales: con poca base, una diferencia grande puede ser casualidad; con mucha, hasta una chica es de verdad. El ajuste por semanas parecidas es el «efecto de diseño» de Kish (1965), medido en los datos.',
  pregunta: '¿Qué diferencias de precio son de verdad y cuáles pueden ser casualidad, según cuánta base hay detrás?',
  comoSeLee: [
    'Cada punto es un cliente. **Hacia arriba**, paga más que los demás por el mismo producto en el mismo momento (100 = lo que pagan los demás). **Hacia la derecha**, más base: más semanas y productos comparados.',
    'Las dos curvas son el **embudo**: hasta dónde puede llegar un cliente **por pura casualidad** con esa base. La cortada es el ' + P95 + '; la punteada, el ' + P998 + '. La zona sombreada es lo que queda adentro del ' + P95 + '.',
    'El embudo **se angosta hacia la derecha**: con poca base, una diferencia grande puede ser casualidad; con mucha, hasta una chica es de verdad.',
    'Punto **lleno**: cae afuera del embudo y la diferencia es de verdad (verde azulado, paga más; rojo, paga menos). Punto **hueco gris**: cae adentro y puede ser casualidad, tiene poca base, o le falta precio a más de la mitad de lo que llevó (provisorio).',
    'Con muchos clientes, alguno cae afuera del ' + P95 + ' por casualidad; afuera del **' + P998 + '** ya no hay duda.',
    '**Ajustado** (lo normal) abre el embudo si los productos de una misma semana de un cliente se mueven juntos: la casualidad es más grande de lo que parece. **Contra lo común** lo abre hasta lo normal entre clientes y marca sólo a los que se salen de eso: adentro no quiere decir que pague igual.',
    'Un clic en un punto abre la ficha del cliente, producto por producto.',
  ],
  usa: ['momento', 'base'],
  unidades: ['clientes', 'clusters'],
  controles: [
    { id: 'ajuste', t: 'Embudo', tipo: 'seg', def: 'si', opciones: [
      { v: 'si', t: 'Ajustado' }, { v: 'no', t: 'Sin ajustar' }, { v: 'comun', t: 'Contra lo común' }] },
  ],

  analizar(ctx, op = {}) {
    const modo = MODOS.includes(op.ajuste) ? op.ajuste : 'si';
    const comp = comparables(ctx);
    const pc = porCliente(ctx);
    const porClusters = ctx.unidad === 'clusters';
    const puntos = [], afuera = [], grupos = [];
    let noElegidos = 0;
    for (const c of pc.values()) {
      // Con «sólo los elegidos», los demás no se miden: se cuentan y se dice (no van de a uno).
      if (ctx.baseRestringida && !ctx.esSeguido(c.clave)) { noElegidos++; continue; }
      const o = comp.get(c.clave);
      if (!o || o.indice == null) {
        afuera.push({ clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin, motivo: motivoAfuera(c, ctx) });
        continue;
      }
      const cs = o.celdas.filter(celdaValida);
      grupos.push(cs);
      puntos.push({
        clave: c.clave, nombre: c.nombre, q: c.q, qP: c.qP, qSin: c.qSin,
        indice: o.indice, brecha: o.brecha, qComp: o.qComp, nCeldas: cs.length, cobertura: o.cobertura,
        nef: baseEfectiva(cs), pocaBase: !!o.pocaBase, provisorio: !!o.provisorio, cobPrecio: o.cobPrecio,
        seguido: ctx.esSeguido(c.clave), firmeMatriz: !!o.solido, nClientes: c.nClientes,
      });
    }

    // La casualidad es la de la base (la misma que el piso del margen de la matriz). Con clusters,
    // también la de los clientes: los grados de libertad y el ajuste, los mayores de los dos.
    // Con «Contra: todos» y clusters sacados arriba (V1168), los de los clusters se miden sobre TODOS
    // los clusters (ctx.conTodas()), como la casualidad en comparables(), y lo común entre ellos
    // también (más abajo): sacar uno de arriba no les cambia el embudo ni el veredicto a los que
    // quedan, en ninguno de los tres modos. Con «sólo los elegidos», sobre los elegidos.
    const gruposCli = porClusters ? gruposDe(comparables(ctx.comoClientes())) : null;
    const ct = porClusters && !ctx.baseRestringida && (ctx.sacados || []).length && ctx.conTodas ? ctx.conTodas() : null;
    const compU = ct ? comparables(ct) : null;
    const gruposU = compU ? gruposDe(compU) : grupos;
    const gl = porClusters ? Math.max(gradosDe(gruposU), gradosDe(gruposCli)) : gradosDe(grupos);
    const s0 = comp.dispersion ? comp.dispersion.celdas : null;
    const disp = s0 != null && gl > 1e-9 ? { sigma: s0, gl } : { sigma: null, gl: 0 };
    const ruido = !(disp.sigma > 0) ? { phi: null, k: 0 }
      : porClusters ? mayor(phiRuido(gruposU, disp.sigma), phiRuido(gruposCli, disp.sigma)) : phiRuido(grupos, disp.sigma);
    const sigmaAjustada = disp.sigma == null ? null : disp.sigma * Math.sqrt(Math.max(1, ruido.phi == null ? 1 : ruido.phi));
    // Contra lo común: σ·√φ = √(promedio recortado de ln²(índice/100)·n), que no depende de σ.
    // Se calcula así para que también ande si σ diera 0. Con clusters sacados y «Contra: todos»,
    // entre todos los clusters (compU, arriba).
    const phi1 = phiEntre(compU ? puntosDe(compU) : puntos, 1);
    const sigmaComun = sigmaAjustada == null ? null : Math.max(sigmaAjustada, phi1 == null ? 0 : Math.sqrt(phi1));
    const pe = sigmaAjustada > 0 && phi1 != null ? phi1 / (sigmaAjustada * sigmaAjustada) : null;
    const sigmaUsada = disp.sigma == null ? null : modo === 'no' ? disp.sigma : modo === 'comun' ? sigmaComun : sigmaAjustada;

    for (const p of puntos) {
      if (sigmaUsada == null) { p.veredicto = 'sinmedir'; continue; }
      p.lim95 = limites(p.nef, sigmaUsada, Z95);
      p.lim998 = limites(p.nef, sigmaUsada, Z998);
      p.z = zDe(p.indice, p.nef, sigmaUsada);
      p.lado = p.indice > p.lim95.hi ? 'mas' : p.indice < p.lim95.lo ? 'menos' : null;
      p.muyClaro = p.indice > p.lim998.hi || p.indice < p.lim998.lo;
      p.veredicto = p.pocaBase ? 'poca' : p.provisorio ? 'provisorio' : (p.lado || 'adentro');
    }

    const de = (v) => puntos.filter((p) => p.veredicto === v);
    const resumen = {
      mas: { n: de('mas').length, brecha: sumar(de('mas'), (p) => p.brecha) },
      menos: { n: de('menos').length, brecha: sumar(de('menos'), (p) => p.brecha) },
      adentro: de('adentro').length,
      poca: de('poca').length,
      provisorio: de('provisorio').length,
      muyClaro: puntos.filter((p) => lleno(p) && p.muyClaro).length,
      // Los que la matriz ve distinto (firme allá y hueco acá, o al revés): se nombran en una nota.
      distintosMatriz: modo === 'comun' ? [] : puntos.filter((p) => p.veredicto !== 'sinmedir' && lleno(p) !== p.firmeMatriz)
        .sort((a, b) => (b.q - a.q) || a.clave.localeCompare(b.clave)).map((p) => ({ clave: p.clave, nombre: p.nombre, aca: lleno(p) })),
    };

    // El ejemplo para las notas: el más apartado de los que PUEDEN ser casualidad, contra el
    // menos apartado de los que son de verdad. Si el segundo se aparta menos que el primero,
    // es justo el caso «un chico en 115 no dice nada y un grande en 97 sí». Sólo casos que se
    // vean claros con un decimal: el chico, a no más del 90% del borde de su embudo; el grande,
    // por lo menos un 10% más allá del suyo («106,0 con un embudo hasta 106,0» no explica nada).
    const ap = (p) => Math.abs(Math.log(p.indice / 100));
    const porAp = (a, b) => (ap(b) - ap(a)) || a.clave.localeCompare(b.clave);
    const chico = de('adentro').filter((p) => Math.abs(p.z) <= Z95 * 0.9).sort(porAp)[0] || null;
    const grande = chico ? puntos.filter((p) => lleno(p) && Math.abs(p.z) >= Z95 * 1.1 && p.nef > chico.nef && ap(p) < ap(chico))
      .sort((a, b) => -porAp(a, b))[0] || null : null;
    const resumido = (p) => ({ clave: p.clave, nombre: p.nombre, indice: p.indice, nef: p.nef, lim95: p.lim95 });
    const ejemplo = chico && grande ? { chico: resumido(chico), grande: resumido(grande) } : null;

    // Los clientes que están en más de un cluster medido: su plata suma en cada uno.
    const compartidos = new Set();
    if (porClusters) {
      const conRemitos = porCliente(ctx.comoClientes());
      for (let i = 0; i < puntos.length; i++) {
        for (let j = i + 1; j < puntos.length; j++) {
          for (const k of ctx.comparten(puntos[i].clave, puntos[j].clave)) if (conRemitos.has(k)) compartidos.add(k);
        }
      }
    }
    // Con «Sólo los del cluster X» o con clusters, faltan si hay menos de dos con remitos.
    const elegidosConRemitos = [...pc.keys()].filter((k) => ctx.esSeguido(k)).length;
    return {
      modo, momento: ctx.momento, base: ctx.base,
      faltanElegidos: ctx.baseRestringida && (porClusters || ctx.baseCluster ? elegidosConRemitos : ctx.seguidos.length) < 2,
      // Lo que se compara y contra quién, para los textos (dibujar no recibe siempre el ctx).
      unidad: ctx.unidad, baseRestringida: ctx.baseRestringida, baseTxt: ctx.baseTxt,
      baseCluster: ctx.baseCluster ? ctx.baseCluster.nombre : null,
      // Con clusters (V1168) entran sólo los elegidos arriba: cuántos hay elegidos, cuántos se sacaron (con
      // uno solo, la salida es elegir más arriba y no armar otro cluster) y contra quién se compara cada uno.
      nElegidos: ctx.seguidos.length, sacados: (ctx.sacados || []).length,
      otrosTxt: ctx.otrosTxt, ningunOtroTxt: ctx.ningunOtroTxt,
      nUnidades: pc.size, compartidos: compartidos.size,
      sigma: disp.sigma, gl: disp.gl, phiRuido: ruido.phi, kRuido: ruido.k,
      sigmaAjustada, phiEntre: pe, sigmaComun, sigmaUsada,
      puntos, afuera, noElegidos, resumen, ejemplo,
    };
  },

  dibujar(d, { ancho = 900 } = {}) {
    const V = VEREDICTOS[d.modo === 'comun' ? 'comun' : 'casualidad'];
    const W = Math.max(320, Math.min(1800, Math.round(Number(ancho) || 900)));
    const tabla = tablaEmbudo(d, V, W);
    const avisos = avisosDe(d);
    if (!d.puntos.length) {
      let t;
      const cl = d.unidad === 'clusters';
      // Con clusters entran sólo los elegidos arriba (V1168): uno solo ya no quiere decir que haya un solo
      // cluster armado. Si se sacaron otros, primero «Contra: sólo los clusters elegidos», que necesita
      // dos: elegir más arriba. «Armá otro cluster» queda para cuando de verdad hay uno solo y no se sacó
      // ninguno. Con «Contra: todos», el que quedó se compara contra los clientes de afuera: su razón.
      // Sin ninguno elegido con remitos, eso es lo que se dice (más abajo): comparar contra todos no lo
      // arregla. Con dos elegidos y uno sin remitos, falta uno que tenga.
      if (cl && d.faltanElegidos && d.sacados && d.nUnidades > 0) {
        t = 'Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos, así que hacen falta al menos dos elegidos con remitos en lo que se está mirando. '
          + (d.nElegidos < 2 ? 'Elegí arriba al menos dos clusters' : 'Elegí arriba otro cluster que tenga remitos') + ', o compará contra todos los demás.';
      }
      else if (cl && d.nUnidades < 2 && !d.sacados) t = 'Para comparar clusters hacen falta al menos dos clusters con remitos (los clientes que no están en ningún cluster cuentan como «Sin cluster»). Armá otro cluster, o probá con otras fechas.';
      else if (cl && d.nUnidades === 1 && d.afuera.length === 1) t = '«' + d.afuera[0].nombre + '» tiene remitos, pero no se puede comparar: ' + d.afuera[0].motivo + '. Probá con «el mismo mes» o con más fechas, o agregá arriba otro cluster.';
      else if (cl && d.nUnidades === 0) {
        t = (d.nElegidos > 1 ? 'Los ' + d.nElegidos + ' clusters elegidos arriba no tienen' : 'El cluster elegido arriba no tiene')
          + ' remitos en lo que se está mirando. Probá con otras fechas, o agregá arriba otro cluster.';
      } else if (d.faltanElegidos && d.baseCluster) t = 'El cluster «' + d.baseCluster + '» necesita al menos dos clientes con remitos en lo que se está mirando para comparar a sus clientes entre ellos.';
      else if (d.faltanElegidos) t = 'Con «Contra: sólo los clientes elegidos» hacen falta al menos dos clientes elegidos arriba. Elegí más, o compará contra todos los demás.';
      else if (d.afuera.length) {
        t = 'Hay ' + uN(d, d.afuera.length) + ' con remitos, pero ninguno se puede comparar: o está todo sin precio todavía, o '
          + (cl ? d.ningunOtroTxt || 'nadie de afuera del cluster' : 'nadie más') + ' llevó lo mismo en el mismo momento. Probá con «el mismo mes» o con más fechas.';
      } else t = 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.';
      return resultado({ vacio: { titulo: 'No hay ' + uTxt(d, 2) + ' para poner en el embudo', texto: t }, tabla: d.afuera.length ? tabla : '', avisos });
    }
    if (d.sigmaUsada == null) {
      return resultado({
        vacio: { titulo: 'Todavía no se puede medir la casualidad',
          texto: 'Para saber cuánto salta el precio por casualidad hace falta que algún cliente tenga al menos dos ' + unidadCelda(d.momento, 2) + ' comparables (el mismo producto en dos ' + QUE[d.momento] + ', o dos productos). Probá con más fechas.' },
        tabla, avisos,
      });
    }

    const H = Math.round(Math.max(360, Math.min(640, W * 0.56)));
    const angosto = W < 560;
    const M = { l: angosto ? 54 : 66, r: angosto ? 10 : 18, t: 24, b: 54 };
    const X0 = M.l, X1 = W - M.r, Y0 = M.t, Y1 = H - M.b;

    // La base: logarítmica si va de muy poco a mucho (lo normal: muchos chicos, pocos grandes).
    const xs = d.puntos.map((p) => p.nef);
    const xmin = Math.min(...xs), xmax = Math.max(...xs);
    const log = xmax / Math.max(xmin, 1e-9) > 5;
    const sx = log ? escalaLog(xmin / 1.3, xmax * 1.3, X0, X1) : escalaLineal(0, Math.max(xmax * 1.1, 2), X0, X1);

    // El precio: incluye el 100 siempre; lo que pasa de 50 o de 200 va al borde con su flechita.
    const ys = d.puntos.map((p) => p.indice);
    let ymin = Math.max(50, Math.min(100, ...ys)), ymax = Math.min(200, Math.max(100, ...ys));
    const pad = Math.max(3, (ymax - ymin) * 0.1);
    ymin = Math.max(1, ymin - pad); ymax += pad;
    if (ymax - 100 < 8) ymax = 108;
    if (100 - ymin < 8) ymin = 92;
    const sy = escalaLineal(ymin, ymax, Y1, Y0);
    const yDe = (v) => sy(Math.max(ymin, Math.min(ymax, v)));

    // ── el embudo ──
    const k95 = Z95 * d.sigmaUsada, k998 = Z998 * d.sigmaUsada;
    const nA = sx.d[0] > 0 ? sx.d[0] : sx.d[1] / 1000, nB = sx.d[1];
    const muestras = (a, b, N = 80) => { const o = []; for (let i = 0; i <= N; i++) o.push(a * Math.pow(b / a, i / N)); return o; };
    // Cada curva arranca donde entra al gráfico: a la izquierda el embudo es más ancho que todo.
    const curva = (k, signo) => {
      const borde = signo > 0 ? Math.log(ymax / 100) : Math.log(100 / ymin);
      const a = Math.max(nA, k > 0 ? (k / borde) ** 2 : nA);
      if (!(a < nB)) return [];
      return muestras(a, nB).map((n) => [sx(n), sy(100 * Math.exp(signo * k / Math.sqrt(n)))]);
    };
    const camino = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('');
    const c95a = curva(k95, 1), c95b = curva(k95, -1), c998a = curva(k998, 1), c998b = curva(k998, -1);

    let s = '';
    // La zona de la casualidad (adentro del 95%), apenas sombreada y detrás de todo.
    const ns = muestras(nA, nB, 96);
    const zona = ns.map((n) => [sx(n), sy(Math.min(ymax, 100 * Math.exp(k95 / Math.sqrt(n))))])
      .concat(ns.slice().reverse().map((n) => [sx(n), sy(Math.max(ymin, 100 * Math.exp(-k95 / Math.sqrt(n))))]));
    s += '<path d="' + camino(zona) + 'Z" fill="' + COLOR.cuadrante + '" stroke="none"/>';

    s += ejeY(sy, { x: X0, x1: X1, ticks: sy.ticks(angosto ? 5 : 6), fmt: (v) => fmtNum(v), titulo: 'Precio comparable (100 = los demás)' });
    const fmtX = (v) => fmtNum(v, v < 10 && Math.abs(v % 1) > 1e-9 ? 1 : 0);
    const tLargo = 'Base comparable: ' + unidadCelda(d.momento, 2) + (log ? ' (escala logarítmica)' : '');
    const tCorto = 'Base: ' + unidadCelda(d.momento, 2);
    s += ejeX(sx, { y: Y1, y0: Y0, ticks: log ? sx.ticks() : sx.ticks(angosto ? 4 : 6), fmt: fmtX,
      titulo: anchoTexto(tLargo, 11.5) <= X1 - X0 ? tLargo : tCorto });

    for (const [pts, raya] of [[c95a, '6 4'], [c95b, '6 4'], [c998a, '2 3'], [c998b, '2 3']]) {
      if (pts.length > 1) {
        s += '<path class="cpr-emb-' + (raya === '6 4' ? '95' : '998') + '" d="' + camino(pts) + '" fill="none" stroke="' + COLOR.tinta2
          + '" stroke-width="1.5" stroke-dasharray="' + raya + '"/>';
      }
    }
    const y100 = sy(100);
    s += lineaRef(X0, y100, X1, y100, '');

    // ── los puntos: primero los huecos (quedan abajo), después los llenos ──
    const ocupados = [];
    const pos = new Map();
    for (const p of d.puntos) {
      const x = sx(p.nef), y = yDe(p.indice);
      pos.set(p.clave, [x, y]);
      ocupados.push({ x: x - 7, y: y - 7, w: 14, h: 14 });
    }
    const pisa = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const dentro = (k) => k.x >= X0 + 2 && k.x + k.w <= X1 - 2 && k.y >= Y0 + 1 && k.y + k.h <= Y1 - 1;
    // ¿Alguna curva del embudo le pasa por encima a esta caja? (se mira en cinco puntos a lo ancho)
    const curvas = [c95a, c95b, c998a, c998b].filter((c) => c.length > 1);
    const yEn = (pts, x) => {
      if (x < pts[0][0] || x > pts[pts.length - 1][0]) return null;
      let i = 1;
      while (i < pts.length - 1 && pts[i][0] < x) i++;
      const [xa, ya] = pts[i - 1], [xb, yb] = pts[i];
      return xb === xa ? ya : ya + (yb - ya) * (x - xa) / (xb - xa);
    };
    const cruza = (k) => curvas.some((pts) => {
      for (let j = 0; j <= 4; j++) {
        const y = yEn(pts, k.x + k.w * j / 4);
        if (y != null && y >= k.y - 1 && y <= k.y + k.h + 1) return true;
      }
      return false;
    });
    const libre = (k) => dentro(k) && !ocupados.some((o) => pisa(o, k)) && !cruza(k);

    // «Los demás = 100»: se corre a lo largo de la línea, de izquierda a derecha (a la izquierda el
    // embudo es ancho y no lo cruza), arriba o abajo, hasta encontrar un lugar sin puntos ni curvas.
    const r100 = 'Los demás = 100', w100 = anchoTexto(r100, 11) * 1.08;
    let et100 = '';
    for (let i = 0; i <= 12 && !et100; i++) {
      const bx = X0 + 6 + (X1 - X0 - 12 - w100) * i / 12;
      for (const [yy, by] of [[y100 - 5, y100 - 17], [y100 + 14, y100 + 3]]) {
        const caja = { x: bx, y: by, w: w100, h: 13 };
        if (!libre(caja)) continue;
        ocupados.push(caja);
        et100 = texto(bx, yy, r100, { tam: 11, color: COLOR.tinta2, peso: 600, halo: true });
        break;
      }
    }
    if (!et100) et100 = texto(X0 + 6, y100 - 5, r100, { tam: 11, color: COLOR.tinta2, peso: 600, halo: true });

    const orden = d.puntos.slice().sort((a, b) => (lleno(a) - lleno(b)) || (b.q - a.q) || a.clave.localeCompare(b.clave));
    for (const p of orden) {
      const [x, y] = pos.get(p.clave);
      const color = p.veredicto === 'mas' ? COLOR.mas : p.veredicto === 'menos' ? COLOR.menos : COLOR.neutro;
      const fuera = p.indice > ymax || p.indice < ymin;
      s += punto(x, y, { r: 5.5, color, hueco: !lleno(p), tip: tipEmbudo(p, V, fuera, d.momento), clave: p.clave });
      if (fuera) s += texto(x + 9, y + 4, p.indice > ymax ? '▲' : '▼', { tam: 10, color: COLOR.tinta2 });
    }

    // Los nombres de las curvas, donde no pisen puntos: «99,8%» por fuera y «95%» por dentro.
    // Si no hay ningún lugar libre, igual se rotula (una curva sin nombre no se entiende): en el
    // primer lugar que entre en el gráfico, con su halo blanco.
    const rotular = (pts, txt, arriba, forzar = false) => {
      if (pts.length < 2) return '';
      const w = anchoTexto(txt, 11) * 1.08;
      for (const f of [0.04, 0.1, 0.18, 0.28, 0.4, 0.55, 0.7, 0.85]) {
        const [x, y] = pts[Math.min(pts.length - 1, Math.round(f * (pts.length - 1)))];
        const tx = x + 4, ty = arriba ? y - 5 : y + 14;
        const caja = { x: tx, y: ty - 11, w, h: 13 };
        if (forzar ? !dentro(caja) : !libre(caja)) continue;
        ocupados.push(caja);
        return texto(tx, ty, txt, { tam: 11, color: COLOR.tinta2, peso: 600, halo: true, clase: 'cpr-emb-rot' });
      }
      return '';
    };
    const rotularPar = (a, b, txt) => rotular(a, txt, true) || rotular(b, txt, false) || rotular(a, txt, true, true) || rotular(b, txt, false, true);
    const rot = rotularPar(c998a, c998b, P998) + rotularPar(c95a, c95b, P95);
    s += et100 + rot;

    // Los nombres de algunos: los elegidos, los que caen afuera del 99,8% y los 6 de más volumen.
    // El resto está en el globito y en la tabla.
    const cand = [], ya = new Set();
    const sumarCand = (p) => {
      if (ya.has(p.clave)) return;
      ya.add(p.clave);
      const [x, y] = pos.get(p.clave);
      cand.push({ x, y, r: 6, texto: corto(p.nombre, angosto ? 16 : 22), clave: p.clave });
    };
    const porQ = d.puntos.slice().sort((a, b) => (b.q - a.q) || a.clave.localeCompare(b.clave));
    porQ.filter((p) => p.seguido).forEach(sumarCand);
    d.puntos.filter((p) => lleno(p) && p.muyClaro).sort((a, b) => (Math.abs(b.z) - Math.abs(a.z)) || a.clave.localeCompare(b.clave)).forEach(sumarCand);
    const importantes = new Set(cand.map((c) => c.clave));
    porQ.slice(0, 6).forEach(sumarCand);
    // Los nombres tampoco se ponen arriba de una curva (se leía «CLIENTE 19» tachado por el 99,8%):
    // cada tramo de curva es una cajita ocupada.
    const tramos = [];
    for (const pts of curvas) {
      for (let i = 1; i < pts.length; i++) {
        const [xa, ya] = pts[i - 1], [xb, yb] = pts[i];
        tramos.push({ x: Math.min(xa, xb), y: Math.min(ya, yb) - 1, w: Math.abs(xb - xa) + 0.01, h: Math.abs(yb - ya) + 2 });
      }
    }
    const puestas = ubicarEtiquetas(cand, { x0: X0 + 2, y0: Y0 + 2, x1: X1 - 2, y1: Y1 - 2 }, ocupados.concat(tramos));
    for (const e of puestas) s += texto(e.x, e.y, e.texto, { tam: 11, color: COLOR.tinta, ancla: e.ancla, halo: true, clase: 'cpr-lbl-pt' });
    const sinNombre = [...importantes].filter((k) => !puestas.some((e) => e.clave === k)).length;

    const svg = svgDoc({ ancho: W, alto: H, titulo: 'Embudo de confianza de ' + uN(d, d.puntos.length),
      desc: 'Cada punto es un ' + uTxt(d, 1) + ': hacia la derecha más base comparable, hacia arriba paga más que los demás por lo mismo. Las curvas marcan hasta dónde llega '
        + (d.modo === 'comun' ? 'lo común entre clientes.' : 'la casualidad.'), cuerpo: s });

    return resultado({
      svg, alto: H, kpis: kpisDe(d, V), tabla, avisos, notas: notasDe(d, V, sinNombre),
      leyenda: d.modo === 'comun'
        ? [{ color: COLOR.mas, t: 'Paga más que lo común' }, { color: COLOR.menos, t: 'Paga menos que lo común' },
          { color: COLOR.neutro, hueco: true, t: 'Hueco: dentro de lo común, poca base o provisorio' }]
        : [{ color: COLOR.mas, t: 'Paga más, de verdad (afuera del embudo)' }, { color: COLOR.menos, t: 'Paga menos, de verdad' },
          { color: COLOR.neutro, hueco: true, t: 'Hueco: adentro del embudo (puede ser casualidad), poca base o provisorio' }],
      datos: { sigma: d.sigma, sigmaUsada: d.sigmaUsada, phiRuido: d.phiRuido, phiEntre: d.phiEntre, resumen: d.resumen },
    });
  },
};

// ── el globito de cada punto ──
// Propio y no tipCliente de la base: el de la base trae el margen de la matriz («Margen de error:
// entre X y Y», que además sortea las semanas del cliente) y su «puede ser casualidad»; acá el
// veredicto es el del embudo. Dos medidas en el mismo globito se contradirían.
function tipEmbudo(p, V, fuera, momento) {
  const l = [p.nombre];
  if (p.nClientes != null) l.push('Cluster de ' + fmtNum(p.nClientes) + (p.nClientes === 1 ? ' cliente' : ' clientes') + ' con remitos');
  l.push(fmtNum(p.q) + ' bultos remitidos' + (cerrarSuma(p.q - p.qP) > 0 ? ' (' + fmtNum(p.qP) + ' con precio)' : ''));
  l.push('Precio comparable: ' + fmtIndice(p.indice) + ' (' + fmtPct(p.indice - 100, 1, true) + ' contra los demás)' + (fuera ? ', fuera de escala' : ''));
  l.push('Base: ' + fmtNum(p.nef, 1) + ' (' + fmtNum(p.qComp) + ' bultos en ' + fmtNum(p.nCeldas) + ' ' + unidadCelda(momento, p.nCeldas) + ' comparados)');
  if (p.lim95) l.push('Embudo del ' + P95 + ' con esa base: de ' + fmtIndice(p.lim95.lo) + ' a ' + fmtIndice(p.lim95.hi));
  // Poca base y provisorio se dicen abajo, con el porqué (una vez).
  if (!p.pocaBase && !p.provisorio) l.push((V[p.veredicto] || '') + (lleno(p) && p.muyClaro ? ' (afuera también del ' + P998 + ')' : ''));
  if (p.brecha != null) l.push((p.brecha >= 0 ? 'Pagó de más: ' : 'Pagó de menos: ') + fmtPlata(Math.abs(p.brecha)));
  if (p.pocaBase) l.push('⚠ Poca base: ' + pocaTxt(momento));
  else if (p.provisorio) l.push('⚠ Provisorio: ' + fmtPct((1 - (p.cobPrecio || 0)) * 100) + ' de sus bultos todavía no tiene precio');
  return l.join('\n');
}

function kpisDe(d, V) {
  const r = d.resumen;
  const comun = d.modo === 'comun';
  const huecos = [r.poca ? r.poca + ' con poca base' : '', r.provisorio ? r.provisorio + (r.provisorio === 1 ? ' provisorio' : ' provisorios') : '']
    .filter(Boolean).join(' y ');
  const extra = huecos ? ' · ' + huecos + ', sin veredicto' : '';
  const u1 = unidadCelda(d.momento, 1);
  const de1aOtro = 'de un ' + u1 + ' a otro';
  let sub;
  if (comun) sub = 'por ' + u1 + '; la casualidad sola es ' + fmtSigma(d.sigmaAjustada);
  else if (d.modo === 'si' && d.phiRuido > 1) sub = 'lo que salta por casualidad el precio de un cliente ' + de1aOtro + ' (ajustado ×' + fmtNum(Math.sqrt(d.phiRuido), 2) + ')';
  else sub = 'lo que salta por casualidad el precio de un cliente ' + de1aOtro;
  return [
    kpi(comun ? 'Pagan más que lo común' : 'Pagan más, de verdad', uN(d, r.mas.n),
      'afuera del embudo, por arriba' + (r.mas.brecha > 0 ? ': ' + fmtPlataCorta(r.mas.brecha) + ' de más' : ''), 'mas'),
    kpi(comun ? 'Pagan menos que lo común' : 'Pagan menos, de verdad', uN(d, r.menos.n),
      r.menos.brecha < 0 ? (r.menos.n === 1 ? 'pagó ' : 'pagaron ') + fmtPlataCorta(-r.menos.brecha) + ' menos que los demás por lo mismo' : 'afuera del embudo, por abajo', 'menos'),
    kpi(V.adentro, uN(d, r.adentro), 'adentro del embudo' + extra),
    kpi(comun ? 'Lo común entre clientes' : 'Dispersión típica', fmtSigma(d.sigmaUsada), sub),
  ];
}

function notasDe(d, V, sinNombre) {
  const notas = [];
  const comun = d.modo === 'comun';
  const m = d.momento;
  notas.push(comun
    ? '**Qué es el embudo, contra lo común:** hasta dónde llega un cliente si se aparta como se apartan muchos otros, según su base. Lo que queda afuera se sale de lo común; **adentro no quiere decir que pague igual**: puede tener una diferencia de verdad, del tamaño de las de muchos otros.'
    : '**Qué es el embudo:** hasta dónde puede llegar el precio de un cliente por pura casualidad —le tocó una semana cara, un producto que justo ese día valía más— según cuánta base tiene. Con poca base el embudo es ancho; con mucha, angosto.');
  if (!comun && d.ejemplo) {
    const c = d.ejemplo.chico, g = d.ejemplo.grande;
    notas.push('**Por qué un chico puede estar en ' + fmtIndice(c.indice) + ' sin que signifique nada y un grande en ' + fmtIndice(g.indice) + ' sí:** '
      + c.nombre + ' tiene base ' + fmtNum(c.nef, 1) + ' y su embudo va de ' + fmtIndice(c.lim95.lo) + ' a ' + fmtIndice(c.lim95.hi) + ': cae adentro. '
      + g.nombre + ' tiene base ' + fmtNum(g.nef, 1) + ' y su embudo va de ' + fmtIndice(g.lim95.lo) + ' a ' + fmtIndice(g.lim95.hi) + ': cae afuera.');
  } else if (!comun) {
    const a = limites(2, d.sigmaUsada, Z95), b = limites(50, d.sigmaUsada, Z95);
    notas.push('**Por qué un chico en 120 puede no significar nada y un grande en 97 sí:** con esta casualidad, un cliente de base 2 puede caer entre '
      + fmtIndice(a.lo) + ' y ' + fmtIndice(a.hi) + ' sin que signifique nada; uno de base 50, sólo entre ' + fmtIndice(b.lo) + ' y ' + fmtIndice(b.hi) + '.');
  }
  const conVeredicto = d.puntos.filter((p) => !p.pocaBase && !p.provisorio).length;
  if (conVeredicto && !comun) {
    const e95 = conVeredicto * (1 - NIVEL_MARGEN);
    notas.push('**Con muchos ' + uTxt(d, 2) + ', alguno cae afuera por casualidad:** con ' + uN(d, conVeredicto) + ', al ' + P95 + ' pueden caer afuera '
      + (e95 < 1.5 ? 'uno o ninguno' : 'unos ' + Math.round(e95)) + ' sin que signifique nada; afuera del ' + P998 + ', ninguno. '
      + (d.resumen.muyClaro === 1 ? 'Hay 1 afuera del ' + P998 + ': ése es de verdad sin duda.'
        : 'Hay ' + d.resumen.muyClaro + ' afuera del ' + P998 + (d.resumen.muyClaro ? ': ésos son de verdad sin duda.' : '.')));
  }
  // Lo que dice φ entre clientes: de lo que se separan los clientes, la parte que no es
  // casualidad es (φ−1)/φ. «La mayoría son de verdad» recién cuando φ pasa de 2.
  if (d.phiEntre != null) {
    const veces = fmtNum(Math.sqrt(d.phiEntre), 1);
    if (d.phiEntre >= 2) {
      notas.push('**Hay más diferencias entre clientes que las que daría la casualidad sola** (unas ' + veces
        + ' veces más): la mayoría son de verdad —la calidad que se lleva cada uno, cómo paga, lo que se negoció—.'
        + (comun ? '' : ' «Contra lo común» marca sólo a los que se salen de eso.'));
    } else if (d.phiEntre > 1.2) {
      notas.push('**Entre clientes hay algo más de diferencia que la que daría la casualidad sola** (unas ' + veces
        + ' veces): una parte es de verdad, pero muchas diferencias son del tamaño de la casualidad.');
    } else {
      notas.push('**Las diferencias entre clientes son del tamaño de la casualidad:** los precios son parejos.');
    }
  }
  if (d.modo === 'si') {
    if (d.phiRuido == null) {
      notas.push('**Ajuste:** ' + (m === 'periodo'
        ? 'con todo el período junto cada cliente tiene un solo momento y no se puede medir si sus semanas se parecen: el embudo va sin ajustar.'
        : 'hacen falta al menos ' + MIN_CLIENTES + ' clientes con dos ' + QUE[m] + ' o más para medir si sus productos de ' + MISMO[m] + ' se mueven juntos; hay ' + d.kRuido + ': el embudo va sin ajustar.'));
    } else if (d.phiRuido > 1) {
      notas.push('**Ajuste:** se midió cuánto se mueven juntos los productos de ' + MISMO[m] + ' de cada cliente, partiendo sus ' + QUE[m]
        + ' en dos mitades salteadas: la casualidad da ' + fmtNum(Math.sqrt(d.phiRuido), 2) + ' veces la que se ve en cada ' + unidadCelda(m, 1) + ' suelto, y el embudo se abrió eso.');
    } else {
      notas.push('**Ajuste:** se probó si los productos de ' + MISMO[m] + ' de cada cliente se mueven juntos (partiendo sus ' + QUE[m]
        + ' en dos mitades salteadas) y no: el embudo no necesitó abrirse.');
    }
  } else if (d.modo === 'no') {
    notas.push('**Sin ajustar:** el embudo supone que cada ' + unidadCelda(m, 1) + ' es independiente de los otros.'
      + (d.phiRuido > 1 ? ' Con «Ajustado», que mide cuánto se mueven juntos, se abriría ' + fmtNum(Math.sqrt(d.phiRuido), 2) + ' veces.' : ''));
  } else if (d.phiEntre != null && d.phiEntre > 1) {
    notas.push('**Contra lo común:** el embudo se abrió ' + fmtNum(Math.sqrt(d.phiEntre), 1) + ' veces, hasta lo normal entre clientes. Para saber qué es casualidad, volvé a «Ajustado».');
  }
  const dm = d.resumen.distintosMatriz || [];
  if (!comun && dm.length) {
    const nom = dm.slice(0, 3).map((x) => corto(x.nombre, 28)).join(', ') + (dm.length > 3 ? ' y ' + (dm.length - 3) + ' más' : '');
    notas.push('**No coincide con la matriz en ' + dm.length + ' de ' + uN(d, d.puntos.length) + '** (' + nom + '): ' + notaMatriz(m));
  }
  if (d.unidad === 'clusters') {
    notas.push('**Clusters:** cada punto es un cluster, contra ' + contraQuien(d) + '. La casualidad nunca se toma más chica que la de los clientes: un cluster junta clientes que no negocian juntos.');
  }
  if (sinNombre > 0) notas.push(sinNombre === 1 ? '1 nombre no entró en el gráfico sin pisarse: está en el globito y en la tabla.'
    : sinNombre + ' nombres no entraron en el gráfico sin pisarse: están en el globito y en la tabla.');
  return notas;
}
// Embudo y matriz miden la casualidad con la MISMA vara (dispersion() de la base) y al mismo
// nivel, pero la matriz además sortea las semanas de cada cliente y toma lo más ancho, y completa
// su vaivén con el de la cartera: por eso en el borde puede haber alguno que sea firme en uno y
// no en el otro. En los datos de prueba (semillas 3, 7, 11 y 23; por día, semana y mes)
// coinciden lleno/firme y hueco/hueco en 42 a 47 de 46-47 clientes; por semana, en 45 a 47.
// Donde más se separan es cuando los productos de una misma semana se COMPENSAN (uno sube y otro
// baja): la matriz, que suma la semana entera, ve poca casualidad y declara firme; el embudo
// nunca la achica por debajo de la de cada producto-semana suelto. Por eso la nota no dice «en
// el borde»: cuenta y nombra a los que difieren, que es lo único que es cierto siempre.
const A_A = { dia: 'día a día', semana: 'semana a semana', mes: 'mes a mes' };
export function notaMatriz(momento) {
  return (A_A[momento] ? 'la matriz mira además cómo saltó el precio de cada uno ' + A_A[momento] + ', con todos sus productos juntos'
    : 'la matriz mira además cuánto saltó el precio de cada uno, sólo con lo suyo')
    + '; el embudo usa la misma casualidad para todos, producto por producto, y por eso es una sola curva.';
}

function avisosDe(d) {
  const avisos = [];
  // «Todo el período» y «el mismo mes» los avisa el catálogo (AVISO_MOMENTO), con el mismo texto
  // en todas las herramientas.
  if (d.sigma != null && d.gl < POCOS_GL) avisos.push('La casualidad se midió con **muy pocos ' + unidadCelda(d.momento, 2) + ' repetidos**: el embudo es aproximado. Con más fechas se afirma.');
  if (d.puntos.length && d.resumen.poca > d.puntos.length / 2) avisos.push('Más de la mitad de los ' + uTxt(d, 2) + ' tienen **poca base** (' + pocaTxt(d.momento) + '): van huecos y sin veredicto. Con más fechas, o con «el mismo mes», la comparación se afirma.');
  // Con clusters no hay «no elegidos» desde la V1168 (entran sólo los elegidos arriba): la base acotada con
  // clusters sacados la avisa el catálogo, igual en todas las herramientas (ctx.avisoBase).
  if (d.noElegidos > 0 && !d.faltanElegidos && d.unidad !== 'clusters') {
    const entre = d.baseCluster ? 'Se comparan sólo entre ' + d.baseTxt : 'Se comparan sólo entre los clientes elegidos';
    // Adentro de un cluster no está «Contra» (V1167): a todos se los ve con «Comparar: Clientes».
    const verTodos = d.baseCluster ? 'poné «Comparar: Clientes»' : 'elegí «Contra: todos los demás clientes»';
    avisos.push(entre + '; ' + (d.noElegidos === 1 ? 'el otro ' + uTxt(d, 1) + ' no entra' : 'los otros ' + uN(d, d.noElegidos) + ' no entran') + '. Para verlos a todos, ' + verTodos + '.');
  }
  if (d.unidad === 'clusters' && d.compartidos > 0) {
    avisos.push((d.compartidos === 1 ? '**1 cliente está** en más de un cluster: su plata cuenta' : '**' + fmtNum(d.compartidos) + ' clientes están** en más de un cluster: la plata de cada uno cuenta')
      + ' en todos sus clusters. En el precio, cada cluster se compara sólo contra ' + contraQuien(d) + '.');
  }
  return avisos;
}

// ── la tabla: la versión del gráfico para leer sin colores ──
const ORDEN_VER = { menos: 0, mas: 1, adentro: 2, poca: 3, provisorio: 4, sinmedir: 5 };
function tablaEmbudo(d, V, ancho) {
  const filas = [];
  const angosta = ancho < TABLA_ANGOSTA;
  const orden = d.puntos.slice().sort((a, b) => (ORDEN_VER[a.veredicto] - ORDEN_VER[b.veredicto])
    || (Math.abs(b.brecha || 0) - Math.abs(a.brecha || 0)) || a.clave.localeCompare(b.clave));
  const cli = (x) => ({ h: '<a class="cpr-at-cli" data-clave="' + esc(x.clave) + '">' + esc(x.nombre) + '</a>', tip: x.nombre });
  for (const p of orden) {
    const ver = p.veredicto === 'sinmedir' ? 'No se pudo medir la casualidad'
      : (angosta && p.veredicto === 'provisorio' ? 'Provisorio' : angosta && p.veredicto === 'poca' ? 'Poca base' : V[p.veredicto])
        + (lleno(p) && p.muyClaro ? ' · muy claro' : '');
    const porQue = p.pocaBase ? ' (' + pocaTxt(d.momento) + ')'
      : p.provisorio ? ' (' + fmtPct((1 - (p.cobPrecio || 0)) * 100) + ' de sus bultos todavía sin precio)' : '';
    filas.push({ clave: p.clave, clase: lleno(p) ? '' : 'cpr-at-dudoso', celdas: [
      cli(p),
      fmtNum(p.q),
      { h: '<b>' + fmtIndice(p.indice) + '</b>' },
      { t: fmtNum(p.nef, 1), tip: fmtNum(p.nCeldas) + ' ' + unidadCelda(d.momento, p.nCeldas) + ' comparados, ' + fmtNum(p.qComp) + ' bultos' },
      p.lim95 ? fmtIndice(p.lim95.lo) + ' a ' + fmtIndice(p.lim95.hi) : '—',
      { t: ver, tip: (p.veredicto === 'sinmedir' ? ver : V[p.veredicto]) + porQue },
      p.brecha == null ? '—' : { h: '<span style="color:' + (p.brecha >= 0 ? COLOR.mas : COLOR.menos) + '">' + (p.brecha >= 0 ? '+' : '−') + esc(fmtPlata(Math.abs(p.brecha))) + '</span>' },
    ] });
  }
  for (const a of d.afuera) {
    filas.push({ clave: a.clave, clase: 'cpr-at-afuera', celdas: [
      cli(a), fmtNum(a.q), '—', '—', '—', { t: 'No se puede comparar: ' + a.motivo, tip: 'No entra en el embudo: ' + a.motivo }, '—',
    ] });
  }
  return tablaHtml({
    ancho,
    columnas: [
      { t: d.unidad === 'clusters' ? 'Cluster' : 'Cliente', a: 'l', partir: true },
      { t: 'Bultos', a: 'r', w: '9%', chica: false },
      { t: 'Índice', a: 'r', w: angosta ? '13%' : '8%', tip: '100 = lo que pagan los demás por lo mismo, en el mismo momento' },
      { t: 'Base', a: 'r', w: '7%', chica: false, tip: 'Cuántos ' + unidadCelda(d.momento, 2) + ' comparables tiene, contando cuánto pesa cada uno' },
      { t: 'Embudo ' + P95, a: 'r', w: angosta ? '22%' : '13%', tip: d.modo === 'comun' ? 'Hasta dónde llega lo común entre clientes con esa base'
        : 'Hasta dónde puede llegar por casualidad un cliente con esa base' },
      { t: 'Veredicto', a: 'l', w: '24%', partir: true },
      { t: 'De más / de menos', a: 'r', w: angosta ? '18%' : '14%', tip: 'Lo que pagó contra lo que habrían pagado los demás por lo mismo' },
    ],
    filas,
    vacio: 'No hay ' + uTxt(d, 2) + ' con remitos en lo que se está mirando',
  });
}

export default embudo;
