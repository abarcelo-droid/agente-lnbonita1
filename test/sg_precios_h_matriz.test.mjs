// ══ COMPARADOR · ANÁLISIS DE CLIENTES: LA MATRIZ CON CLUSTERS (V1166) ═══════════════
//
// Pablo, 12/12/2026: «AGRUPAR LOS CLIENTES EN DISTINTOS CLUSTERS... CADA CLIENTE PUEDE ESTAR EN
// MÁS DE UN CLUSTER... COMPARAR CLIENTES DENTRO DE UN CLUSTER O COMPARAR CLUSTERS ENTRE SÍ».
//
// La matriz de a un cliente está clavada en test/sg_precios_analisis.test.mjs (sin cambios). Acá,
// con números hechos a mano, lo que cambia con clusters:
//   · cada punto es un cluster, contra los clientes de AFUERA de él;
//   · la línea del volumen se calcula entre los clusters que se dibujan;
//   · dos clusters que comparten un cliente: ninguno contra sí mismo, cada renglón una vez en el
//     total, y se avisa que el volumen del compartido cuenta en los dos;
//   · «Sólo los del cluster X»: sus clientes entre ellos;
//   · lo que se dice cuando no hay clusters, o hay uno solo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const MATRIZ = (await imp('src/servicios/sg_precios_h_matriz.js')).default;
// El catálogo importa TODAS las herramientas: se carga sólo en los tests que lo usan.
const catalogo = () => imp('src/servicios/sg_precios_herramientas.js');

// Un renglón: 10 bultos de DAMASCO CAJA 5 la semana del 2/11, a 100 salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
// A paga 120, B 100, C 80 y D 100: 10 bultos cada uno, lo mismo, la misma semana.
const CUATRO = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }),
  R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
const OP = { ejeX: 'bultos', corte: 'mediana', quienes: 'todos', margen: 'no', tendencia: 'no' };
const conClusters = (filas, clusters, opc = {}) => A.armarContexto(filas, { unidad: 'clusters', clusters, ...opc });
const por = (d) => Object.fromEntries(d.puntos.map((p) => [p.clave, p]));
const desescapar = (s) => s.replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

test('con clusters, cada punto es un cluster contra los clientes de afuera, y la línea del volumen se calcula entre los clusters del dibujo', async () => {
  // Cluster 1 = «Súper» = {A, B}; C y D no están en ninguno: van a «Sin cluster».
  //   Súper: pagó 1.200 + 1.000 = 2.200 por 20 bultos; los de afuera (C y D) pagan (800 + 1.000)/20
  //          = 90 el bulto → 2.200 / (20 × 90) = 122,2. Pagó $ 400 de más.
  //   Sin cluster: 1.800 contra 20 × 110 (A y B) = 2.200 → 81,8; $ 400 de menos.
  // Volumen en bultos: 20 y 20. La línea entre los dos clusters del dibujo es la mediana de
  // {20, 20} = 20 → los dos a la derecha: Súper «Cuidar», Sin cluster «Negociar».
  // (Entre los cuatro clientes la línea sería la mediana de {10, 10, 10, 10} = 10.)
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }];
  const d = MATRIZ.analizar(conClusters(CUATRO, clusters), OP);
  const p = por(d);
  assert.deepEqual(Object.keys(p).sort(), ['cl:1', 'cl:sin']);
  assert.equal(p['cl:1'].nombre, 'Súper');
  assert.equal(p['cl:sin'].nombre, 'Sin cluster');
  cerca(p['cl:1'].indice, 2200 / 1800 * 100);
  cerca(p['cl:sin'].indice, 1800 / 2200 * 100);
  cerca(p['cl:1'].brecha, 400);
  assert.equal(p['cl:1'].x, 20);
  assert.equal(d.corteX, 20, 'la línea, entre los clusters del dibujo');
  assert.equal(p['cl:1'].cuadrante, 'cuidar');
  assert.equal(p['cl:sin'].cuadrante, 'negociar');
  // Cuidar: los clientes de Súper (A y B, 20 bultos) sobre los de todos los clientes (40) = 50%.
  const r = MATRIZ.dibujar(d, { ancho: 900, op: OP });
  assert.ok(r.svg.includes('data-clave="cl:1"') && r.svg.includes('data-clave="cl:sin"'), 'un clic abre la ficha del cluster');
  assert.ok(r.svg.includes('Matriz volumen × precio de 2 clusters'));
  assert.equal(r.kpis[0].t, 'Clusters en la matriz');
  assert.equal(r.kpis[2].v, '1 cluster');
  assert.equal(r.kpis[2].s, '50% del volumen de todos los clientes');
  // Negociar: Sin cluster, que pagó $ 400 de menos. Uno solo va en singular.
  assert.equal(r.kpis[3].v, '1 cluster');
  assert.match(r.kpis[3].s, /^pagó \$\s?400 menos que los demás por lo mismo$/, r.kpis[3].s);
  // Y con dos, en plural: C y D pagan 80 contra los 120 de A y B, con el mismo volumen (todos a la
  // derecha de la línea): los dos a «Negociar».
  const dos = MATRIZ.dibujar(MATRIZ.analizar(A.armarContexto([R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 120 }),
    R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 80 })], {}), OP), { ancho: 900, op: OP });
  assert.equal(dos.kpis[3].v, '2 clientes');
  assert.match(dos.kpis[3].s, /^pagaron \$\s?\S+ menos que los demás por lo mismo$/, dos.kpis[3].s);
  assert.match(r.tabla, />Cluster</);
  const tip = desescapar(/data-tip="([^"]+)"[^>]*data-clave="cl:1"/.exec(r.svg)[1]);
  assert.match(tip, /^Súper\nCluster de 2 clientes con remitos\n20 bultos remitidos/);
  assert.ok(r.notas.some((n) => /La línea del volumen parte a los 2 clusters del dibujo/.test(n)), r.notas.join(' | '));
  // Un cluster que no se puede comparar no mueve la línea. «Raro» = {E}, que llevó 200 bultos de
  // algo que nadie más llevó: queda afuera. Con «80% del volumen», entre los dos del dibujo
  // ({20, 20}: el primero hace 20 de 40, el segundo completa 40 ≥ 32) la línea va en 20; si contara
  // a Raro ({200, 20, 20}: 200 ya es más del 80% de 240) iría en 200 y nadie sería grande.
  const conRaro = CUATRO.concat(R({ cliente: 'E', producto: 'OTRO', cantidad: 200 }));
  const dR = MATRIZ.analizar(conClusters(conRaro, clusters.concat({ id: 2, nombre: 'Raro', claves: ['E'] })), { ...OP, corte: 'pareto' });
  assert.deepEqual(dR.afuera.map((a) => a.clave), ['cl:2']);
  assert.equal(dR.corteX, 20);
  assert.equal(por(dR)['cl:1'].cuadrante, 'cuidar');
  // Por el catálogo: la matriz declara que sabe comparar clusters, y la respuesta lo dice.
  const CAT = await catalogo();
  assert.deepEqual(CAT.herramienta('matriz').unidades, ['clientes', 'clusters']);
  const res = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters', ejeX: 'bultos' }, { clusters });
  assert.equal(res.unidad, 'clusters');
  assert.equal(res.sinClusters, undefined);
  assert.match(res.svg, /data-clave="cl:1"/);
});

test('dos clusters que comparten un cliente: ninguno se compara contra sí mismo, cada renglón cuenta una vez, y el volumen del compartido cuenta en los dos', () => {
  // Cluster 1 = {A, B}, cluster 2 = {B, C}; D no está en ninguno.
  //   cl:1 → los de afuera son C y D: 90 el bulto → 2.200 / 1.800 = 122,2 (si B entrara en «los
  //          demás» por estar también en el 2, serían 2.800/30 = 93,3 y daría 117,9: no entra).
  //   cl:2 → B + C = 1.800; los de afuera A y D: 110 → 1.800 / 2.200 = 81,8.
  //   Sin cluster (D) → los de afuera A, B y C: 3.000/30 = 100 → 100.
  // Volumen: cl:1 = 20, cl:2 = 20, Sin cluster = 10 → la línea es la mediana de {20, 20, 10} = 20.
  // El volumen de todos los clientes es 40 (B cuenta UNA vez, no 50); Cuidar (cl:1: A y B) = 20 →
  // 50%; Negociar (cl:2: B y C) = 20 → 50%.
  const ctx = conClusters(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }]);
  const d = MATRIZ.analizar(ctx, OP);
  const p = por(d);
  cerca(p['cl:1'].indice, 2200 / 1800 * 100);
  cerca(p['cl:2'].indice, 1800 / 2200 * 100);
  cerca(p['cl:sin'].indice, 100);
  cerca(p['cl:1'].celdas[0].ref, 90);
  assert.equal(p['cl:1'].celdas[0].nOtros, 2, 'los de afuera de Uno son dos clientes: C y D');
  cerca(p['cl:2'].celdas[0].ref, 110);
  assert.deepEqual([p['cl:1'].cuadrante, p['cl:2'].cuadrante, p['cl:sin'].cuadrante], ['cuidar', 'negociar', 'crecer']);
  assert.equal(d.corteX, 20);
  assert.equal(d.totX, 40, 'cada renglón una vez en el total');
  assert.equal(d.por.cuidar.x, 20);
  assert.equal(d.compartidos, 1);
  const r = MATRIZ.dibujar(d, { ancho: 900, op: OP });
  assert.equal(r.kpis[2].s, '50% del volumen de todos los clientes');
  assert.ok(r.avisos.some((a) => /\*\*1 cliente está\*\* en más de un cluster del dibujo: su volumen cuenta en todos sus clusters/.test(a)), r.avisos.join(' | '));
  // Sin clientes compartidos no hay nada que avisar.
  const solo = MATRIZ.dibujar(MATRIZ.analizar(conClusters(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }]), OP), { ancho: 900, op: OP });
  assert.ok(!solo.avisos.some((a) => /más de un cluster/.test(a)));
});

test('«Sólo los del cluster X»: sus clientes se comparan entre ellos, y los de afuera no entran en la cuenta', async () => {
  // Cluster 1 = «Súper» = {A, B, C}; base 'c:1' (comparando clientes).
  //   A: los otros del cluster son B y C → 90 → 1.200 / 900 = 133,3.
  //   B: A y C → 100 → 100.
  //   C: A y B → 110 → 800 / 1.100 = 72,7.
  //   D no es del cluster: no es punto ni va «afuera».
  // La línea del volumen, como con «sólo los elegidos», se calcula con todos los clientes.
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }];
  const ctx = A.armarContexto(CUATRO, { base: 'c:1', clusters });
  const d = MATRIZ.analizar(ctx, OP);
  const p = por(d);
  assert.deepEqual(Object.keys(p).sort(), ['A', 'B', 'C']);
  cerca(p.A.indice, 1200 / 900 * 100);
  cerca(p.B.indice, 100);
  cerca(p.C.indice, 800 / 1100 * 100);
  assert.equal(d.afuera.length, 0, 'D no está en el cluster: no tiene un motivo inventado');
  assert.equal(d.noElegidos, 1);
  assert.equal(d.nClientes, 4, 'la línea cuenta a los cuatro');
  const r = MATRIZ.dibujar(d, { ancho: 900, op: OP });
  assert.ok(r.avisos.some((a) => a.startsWith('Se compara **sólo contra los del cluster «Súper»**') && /El otro cliente no entra/.test(a)), r.avisos.join(' | '));
  // Uno del cluster que llevó algo que nadie más del cluster llevó: el motivo dice LA razón.
  const f = CUATRO.concat(R({ cliente: 'E', producto: 'OTRO', precio: 50 }), R({ cliente: 'D', producto: 'OTRO', precio: 60 }));
  const d2 = MATRIZ.analizar(A.armarContexto(f, { base: 'c:1', clusters: [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'E'] }] }), OP);
  assert.equal(d2.afuera.find((a) => a.clave === 'E').motivo, 'ningún otro del cluster «Súper» llevó lo mismo la misma semana');
  // Un cluster con un solo cliente con remitos no tiene adentro con quién comparar: se dice.
  const d3 = MATRIZ.analizar(A.armarContexto(CUATRO, { base: 'c:2', clusters: [{ id: 2, nombre: 'Solo', claves: ['A', 'Z'] }] }), OP);
  const v = MATRIZ.dibujar(d3, { ancho: 900, op: OP }).vacio;
  assert.equal(v.texto, 'El cluster «Solo» necesita al menos dos clientes con remitos en lo que se está mirando para comparar a sus clientes entre ellos.');
  // La respuesta dice la base como vino.
  const CAT = await catalogo();
  assert.equal(CAT.correrHerramienta('matriz', CUATRO, { base: 'c:1' }, { clusters }).base, 'c:1');
});

test('sin clusters armados, o con uno solo que tiene a todos: se dice, y no se inventan números', async () => {
  const CAT = await catalogo();
  const r = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters' }, { clusters: [] });
  assert.equal(r.sinClusters, 'ninguno');
  assert.equal(r.vacio.titulo, 'Todavía no hay clusters');
  assert.ok(!r.svg && !r.tabla, 'nada de números');
  // Un solo cluster con los cuatro: no queda nadie afuera, y no hay «Sin cluster».
  const d = MATRIZ.analizar(conClusters(CUATRO, [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }]), OP);
  assert.equal(d.puntos.length, 0);
  assert.equal(d.afuera[0].motivo, 'nadie de afuera del cluster llevó lo mismo la misma semana');
  const v = MATRIZ.dibujar(d, { ancho: 900, op: OP }).vacio;
  assert.equal(v.titulo, 'No hay clusters para ubicar');
  assert.match(v.texto, /^Para comparar clusters hacen falta al menos dos clusters con remitos/);
});

test('con clusters el dibujo entra de 320 a 1800 px y los nombres de los clusters se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const ctx = conClusters(CUATRO, [{ id: 1, nombre: malo, claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }]);
  const d = MATRIZ.analizar(ctx, { ...OP, ejeX: 'valor' });
  for (const ancho of [320, 360, 560, 900, 1400, 1800]) {
    const r = MATRIZ.dibujar(d, { ancho, op: OP });
    assert.ok(!r.svg.includes('<img') && !r.tabla.includes('<img'), 'el nombre no se cuela como HTML');
    const W = Number(/width="(\d+)"/.exec(r.svg)[1]);
    for (const m of r.svg.matchAll(/<text[^>]* x="([\d.-]+)"/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) <= W, 'texto fuera a ' + ancho);
  }
});

test('con clusters, los bultos sin kilos y sin valor se cuentan de los clientes, una vez aunque estén en dos clusters', () => {
  // Uno = {A, B}, Dos = {B, C}; D sin cluster. B lleva además 7 bultos de SANDIA en JAULA sin
  // precio: nadie tiene precio de eso (no se puede valorizar) y la jaula no dice kilos.
  //   Remitido, cada cliente una vez: A 10 + B 17 + C 10 + D 10 = 47 bultos.
  //   Sin kilos (y sin valor): los 7 de B, una sola vez → 7 / 47 = 14,9% → «15%».
  //   (Sumando los clusters, B contaría dos veces: 14 bultos sobre 64 = 22%.)
  const filas = CUATRO.concat([R({ cliente: 'B', remito: 'R2', familia: 'SANDIA', producto: 'JAULA', envase: 'JAULA', cantidad: 7, precio: 0 })]);
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const ctx = conClusters(filas, clusters);
  const kg = MATRIZ.analizar(ctx, { ...OP, ejeX: 'kg' });
  assert.equal(kg.qSinKg, 7);
  assert.equal(kg.qTot, 47);
  const avKg = MATRIZ.dibujar(kg, { ancho: 900, op: { ...OP, ejeX: 'kg' } }).avisos.join('\n');
  assert.match(avKg, /\*\*7 bultos\*\* \(15% de lo remitido\) no tienen los kilos/);
  const vv = MATRIZ.analizar(ctx, { ...OP, ejeX: 'valor' });
  assert.equal(vv.qSinValor, 7);
  assert.match(MATRIZ.dibujar(vv, { ancho: 900, op: { ...OP, ejeX: 'valor' } }).avisos.join('\n'), /\*\*7 bultos\*\* no se pudieron valorizar/);
  // Con «sólo los clusters elegidos» = Dos: sus clientes B y C, 27 bultos, 7 sin kilos.
  const s = MATRIZ.analizar(conClusters(filas, clusters, { base: 'elegidos', clustersSel: ['2'] }), { ...OP, ejeX: 'kg' });
  assert.equal(s.qTot, 27);
  assert.equal(s.qSinKg, 7);
  // De a un cliente, como siempre: la suma de los clientes.
  const c = MATRIZ.analizar(A.armarContexto(filas, { clusters }), { ...OP, ejeX: 'kg' });
  assert.equal(c.qTot, 47);
  assert.equal(c.qSinKg, 7);
});

test('la nota de la tendencia habla de clusters cuando se comparan clusters', () => {
  // Cinco clusters de un cliente cada uno, con volumen y precio distintos: alcanza para la recta.
  const filas = [], clusters = [];
  ['A', 'B', 'C', 'D', 'E'].forEach((k, i) => {
    filas.push(R({ cliente: k, cantidad: 10 * (i + 1), precio: 100 + 5 * i }));
    clusters.push({ id: i + 1, nombre: 'G' + k, claves: [k] });
  });
  const op = { ...OP, tendencia: 'si' };
  const d = MATRIZ.analizar(conClusters(filas, clusters), op);
  assert.ok(d.tendencia, 'hay tendencia');
  const notas = MATRIZ.dibujar(d, { ancho: 900, op }).notas.join('\n');
  assert.match(notas, /cuando un cluster lleva diez veces más/);
  const dc = MATRIZ.analizar(A.armarContexto(filas), op);
  assert.match(MATRIZ.dibujar(dc, { ancho: 900, op }).notas.join('\n'), /cuando un cliente lleva diez veces más/);
});
