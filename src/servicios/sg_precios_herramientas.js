// src/servicios/sg_precios_herramientas.js
// ══ COMPARADOR DE PRECIOS · EL CATÁLOGO DE HERRAMIENTAS (V1165) ═════════════════════
//
// Pablo, 12/12/2026: «subilas todas, las quiero usar y después voy a decirte con cuál me
// quedo». Cada herramienta es un archivo (sg_precios_h_<id>.js) que exporta:
//   { id, titulo, corto, grupo, orden, origen, pregunta, comoSeLee[], usa[], controles[],
//     necesita?[], avisaMomento?, avisaRaros?, analizar(ctx, op), dibujar(datos, { ancho, op, ctx }) }
// El panel NO sabe nada de cada una: pide el catálogo, arma los botones y los controles con
// lo que dice `controles`, y pega lo que vuelve. Agregar una herramienta es agregar un
// archivo y una línea acá; sacar la que no sirva, lo mismo al revés.
//
// Está aparte de sg_precios_analisis.js a propósito: las herramientas importan la base, y si
// la base importara las herramientas, importar una herramienta sola (como hacen los tests)
// sería un ciclo.

import { armarContexto, MOMENTOS, BASES, UNIDADES, fmtNum, sinDatos } from './sg_precios_analisis.js';
import matriz from './sg_precios_h_matriz.js';
import indice from './sg_precios_h_indice.js';
import explica from './sg_precios_h_explica.js';
import banda from './sg_precios_h_banda.js';
import lote from './sg_precios_h_lote.js';
import evolucion from './sg_precios_h_evolucion.js';
import bolsillo from './sg_precios_h_bolsillo.js';
import mcba from './sg_precios_h_mcba.js';
import pareto from './sg_precios_h_pareto.js';
import rfm from './sg_precios_h_rfm.js';
import costo from './sg_precios_h_costo.js';
import crecimiento from './sg_precios_h_crecimiento.js';
import blancos from './sg_precios_h_blancos.js';
import ficha from './sg_precios_h_ficha.js';
import embudo from './sg_precios_h_embudo.js';
import calor from './sg_precios_h_calor.js';
import cara from './sg_precios_h_cara.js';
import ballena from './sg_precios_h_ballena.js';
import consignacion from './sg_precios_h_consignacion.js';
import corredor from './sg_precios_h_corredor.js';
import fuga from './sg_precios_h_fuga.js';
import operacion from './sg_precios_h_operacion.js';
import cpd from './sg_precios_h_cpd.js';

export const HERRAMIENTAS = [matriz, indice, explica, banda, lote, evolucion, bolsillo, mcba,
  pareto, rfm, costo, crecimiento, blancos, ficha, embudo, calor, cara, ballena, consignacion, corredor, fuga, operacion,
  cpd].sort((a, b) => a.orden - b.orden);
const POR_ID = new Map(HERRAMIENTAS.map((h) => [h.id, h]));

export const GRUPOS = [
  { id: 'precio', t: 'Precio: ¿paga bien por lo mismo?' },
  { id: 'mesa', t: 'Corredor: ¿cuánta plata queda en la mesa?' },
  { id: 'mercado', t: 'Contra el mercado' },
  { id: 'cartera', t: 'Cartera: ¿qué clientes convienen?' },
];

export function herramienta(id) { return POR_ID.get(String(id || '')) || null; }

// Qué sabe comparar cada herramienta: `unidades: ['clientes']` o `['clientes', 'clusters']`
// (V1166). La que no lo declara, sólo clientes: una herramienta que arma sus cuentas por
// r.clave, corrida con clusters, mezclaría números de clientes con nombres de clusters.
export function unidadesDe(h) {
  const u = Array.isArray(h && h.unidades) ? h.unidades.filter((x) => UNIDADES.some((d) => d.v === x)) : [];
  return u.length ? u : ['clientes'];
}

// Lo que el panel necesita para armar la pantalla. La «ficha» no va en la lista: se abre con
// un clic en un cliente.
export function catalogo() {
  return {
    grupos: GRUPOS,
    momentos: MOMENTOS,
    bases: BASES,
    unidades: UNIDADES,
    herramientas: HERRAMIENTAS.map((h) => ({
      id: h.id, titulo: h.titulo, corto: h.corto || h.titulo, grupo: h.grupo, orden: h.orden,
      pendiente: !!h.pendiente, origen: h.origen, pregunta: h.pregunta, comoSeLee: h.comoSeLee || [],
      usa: h.usa || [], controles: h.controles || [], necesita: h.necesita || [],
      unidades: unidadesDe(h),
    })),
  };
}

// Lo que se contesta cuando se pide comparar clusters y no se puede. Nunca números mezclados.
export const SIN_CLUSTERS_TXT = {
  noSabe: (titulo) => ({
    titulo: 'Esta herramienta todavía compara de a un cliente',
    texto: '«' + titulo + '» no sabe comparar clusters todavía. Para usarla, poné «Comparar: Clientes»; para comparar clusters, elegí otra herramienta.',
  }),
  ninguno: {
    titulo: 'Todavía no hay clusters',
    texto: 'Un cluster es un grupo de clientes con nombre (por ejemplo, «Supermercados»). Armá al menos uno para comparar por clusters; mientras tanto, poné «Comparar: Clientes».',
  },
};

// ── LAS OPCIONES DE UNA HERRAMIENTA, LEÍDAS DEL PEDIDO ──────────────────────────────
// Sólo valen las que la herramienta declara, y sólo con los valores que declara. Lo que no
// viene o no se reconoce toma su valor por defecto: un parámetro raro en la dirección no
// puede romper la cuenta.
// Un control que declara `unidades` (V1168) vale sólo comparando eso: con otra unidad la pantalla no
// lo muestra y acá queda en su valor de oficio, para que no cambie una cuenta que nadie ve. Por
// ejemplo «Clientes: Todos | Sólo los elegidos» de la matriz, que con clusters no tiene sentido:
// desde la V1168 entran sólo los clusters elegidos.
export function opcionesDe(h, q = {}, unidad = 'clientes') {
  const op = {};
  for (const c of h.controles || []) {
    if (Array.isArray(c.unidades) && !c.unidades.includes(unidad)) { op[c.id] = c.def; continue; }
    const v = q[c.id] == null ? undefined : String(q[c.id]);
    if (c.tipo === 'seg' || c.tipo === 'select') {
      op[c.id] = (c.opciones || []).some((o) => String(o.v) === v) ? v : c.def;
    } else if (c.tipo === 'numero') {
      const n = Number(v);
      op[c.id] = v !== undefined && v !== '' && Number.isFinite(n) ? Math.max(c.min ?? -Infinity, Math.min(c.max ?? Infinity, n)) : c.def;
    } else if (c.tipo === 'texto') {
      op[c.id] = v !== undefined ? v.slice(0, c.max || 200) : (c.def || '');
    }
  }
  return op;
}

// ── LO QUE SE AVISA AL COMPARAR POR MES O POR PERÍODO ───────────────────────────────
// El precio de la fruta se mueve semana a semana. Con «el mismo mes» o «todo el período», dos
// clientes que compraron en semanas distintas quedan en la misma comparación, y el que compró
// en la semana cara parece que paga más sin pagar mejor.
export const AVISO_MOMENTO = {
  mes: 'Comparar **el mismo mes** junta semanas distintas: si el precio subió o bajó adentro del mes, el que compró en la semana cara va a parecer que paga más. Para decidir, mejor «la misma semana».',
  periodo: 'Comparar **todo el período junto** mezcla el principio y el pico de la temporada: el que compró temprano va a parecer que paga más. Para decidir, mejor «la misma semana».',
};

// ── CORRER UNA HERRAMIENTA ──────────────────────────────────────────────────────────
// filas: los renglones de sg_precios_remitos (ya acotados a las fechas).
// pedido: { desde, hasta, familia, producto, momento, base, minOtros, seguidos[], ocultos[],
//           unidad, clustersSel[], articulo, ...controles }
// fuentes: lo que la herramienta pidió en `necesita` (mcba, kg, condiciones), lo carga la ruta.
// clusters: los clusters guardados ([{ id, nombre, claves }], sin los borrados), los lee la ruta.
// articulos (V1167): los grupos de «Artículos de interés» ([{ id, nombre, productos: [{ familia,
//   producto }] }], sin los borrados), los lee la ruta: sólo el pedido, que es el único que se usa
//   (armarContexto lo busca por su id; los demás sobran). Con pedido.articulo = el id de uno, TODAS
//   las herramientas (la ficha también) miran sólo los renglones de sus productos (armarContexto), y
//   la respuesta lo dice: articulo (null o { id, nombre, productos, conRemitos }) y articuloNoExiste.
export function correrHerramienta(id, filas, pedido = {}, { ancho = 900, fuentes = {}, clusters = [], articulos = [] } = {}) {
  const h = herramienta(id);
  if (!h) return { error: 'No existe esa herramienta' };
  const unidad = pedido.unidad === 'clusters' ? 'clusters' : 'clientes';
  const op = opcionesDe(h, pedido, unidad);
  // Lo que la pantalla no muestra no puede cambiar la cuenta: «Comparar en» y «Contra» se esconden
  // en las herramientas que no los declaran en `usa` (cprAnCabeza), y ahí valen los de oficio (la
  // misma semana, contra todos). Si no, una herramienta que llama a comparables() sin decir la base
  // heredaría un «sólo los elegidos» que el usuario no ve.
  const usa = h.usa || [];
  const ctx = armarContexto(filas, {
    desde: pedido.desde, hasta: pedido.hasta, familia: pedido.familia || '', producto: pedido.producto || '',
    ocultos: pedido.ocultos || [], seguidos: pedido.seguidos || [],
    momento: usa.includes('momento') ? pedido.momento : undefined,
    base: usa.includes('base') ? pedido.base : undefined,
    minOtros: pedido.minOtros, fuentes,
    raros: pedido.raros === 'dejar' ? 'dejar' : 'sacar',
    unidad, clusters, clustersSel: pedido.clustersSel,
    // Con clusters entran sólo los elegidos (V1168): la ficha de un cluster lo mira aunque no lo esté.
    incluir: h.id === 'ficha' && unidad === 'clusters' ? op.cliente : undefined,
    articulo: pedido.articulo, articulos,
  });
  const cabeza = {
    id: h.id, titulo: h.titulo, pendiente: !!h.pendiente, op,
    momento: ctx.momento, base: ctx.basePedida, unidad: ctx.unidad,
    periodo: { desde: ctx.desde, hasta: ctx.hasta },
    familias: ctx.familias, productos: ctx.productos,
    // V1176: los productos con equivalencia de lo que se mira ([{ familia, producto, op, n }]): sus precios y
    // bultos vienen pasados, y la pantalla lo dice arriba de cualquier herramienta.
    eqs: ctx.eqs || [],
    // Va en la cabeza para que lo traigan todas las salidas, también la que no corre nada.
    articulo: ctx.articulo, articuloNoExiste: ctx.articuloNoExiste,
  };
  if (ctx.unidad === 'clusters') {
    // elegido: elegido arriba (V1168: el cluster que se suma para mirar su ficha no lo está).
    cabeza.unidades = ctx.unidades.map((u) => ({ clave: u, nombre: ctx.nombre(u), clientes: ctx.miembros(u).size, elegido: (ctx.esElegido || ctx.esSeguido)(u) }));
    // Pedirle clusters a una herramienta que no los sabe hacer, o comparar clusters sin ninguno
    // armado: se dice, y no se corre nada.
    if (!unidadesDe(h).includes('clusters')) {
      const t = SIN_CLUSTERS_TXT.noSabe(h.titulo);
      return { ...cabeza, ...sinDatos(t.titulo, t.texto), sinClusters: 'no-sabe' };
    }
    if (!ctx.clusters.length) {
      return { ...cabeza, ...sinDatos(SIN_CLUSTERS_TXT.ninguno.titulo, SIN_CLUSTERS_TXT.ninguno.texto), sinClusters: 'ninguno' };
    }
  }
  const datos = h.analizar(ctx, op);
  const r = h.dibujar(datos, { ancho, op, ctx });
  // Los precios raros se avisan en TODAS las herramientas, con la regla en una línea: si no se
  // dijera, un cliente con un error de carga tendría un número distinto en el mapa y acá. La que
  // los cuenta a su manera (la ficha: sólo los del cliente) lo declara con `avisaRaros`.
  if (ctx.raros.length && !h.avisaRaros) {
    const b = ctx.raros.reduce((s, x) => s + x.q, 0);
    r.avisos = (r.avisos || []).concat('Se dejaron **afuera del precio ' + ctx.raros.length + ' renglón(es)** (' + fmtNum(b)
      + ' bultos) con un precio raro: más del triple o menos de un tercio de lo que se pagó por lo mismo esa semana. Casi seguro son errores de carga; siguen contando en el volumen. Se ven en el «Mapa de precios».');
  }
  // Comparar por mes o por período junta precios de semanas distintas: se avisa en TODAS las
  // herramientas que comparan «en el mismo momento», con el mismo texto. La que tenga algo más
  // preciso que decir sobre eso lo declara con `avisaMomento` y se encarga ella.
  const avMomento = (h.usa || []).includes('momento') && !h.avisaMomento ? AVISO_MOMENTO[ctx.momento] : null;
  if (avMomento) r.avisos = (r.avisos || []).concat(avMomento);
  // Con clusters sacados y «Contra: sólo los clusters elegidos», la base se avisa en TODAS las que la
  // usan (V1168). Antes la decía cada una al contar «N clusters no elegidos», que ya no hay. La que ya
  // la dice con sus palabras (pareto, mcba) no la repite; la ficha la explica en sus notas.
  if (ctx.avisoBase && usa.includes('base') && h.id !== 'ficha'
    && !(r.avisos || []).some((a) => /sólo (?:entre|a) los clusters elegidos/.test(a))) {
    r.avisos = [ctx.avisoBase].concat(r.avisos || []);
  }
  // El mismo aviso dos veces (la herramienta y el catálogo) se dice una sola.
  if (r.avisos) r.avisos = [...new Set(r.avisos)];
  return { ...cabeza, ...r };
}
