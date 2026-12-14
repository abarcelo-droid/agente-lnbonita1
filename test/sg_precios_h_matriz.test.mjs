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

// ══ V1168: CON CLUSTERS ENTRAN SÓLO LOS ELEGIDOS ARRIBA ═════════════════════════════
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Desde la V1168 el
// cluster que se saca no es un punto. Lo que se clava acá: con «Contra: sólo los clusters elegidos» los textos
// dicen contra quién se compara de verdad; con un solo elegido, el vacío dice cómo salir; y el control
// «Clientes: Todos | Sólo los elegidos» no corre con clusters.
// Uno = {A, B}, Dos = {B, C} (B está en los dos) y Tres = {D}: nadie queda sin cluster.
const UDT = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }, { id: 3, nombre: 'Tres', claves: ['D'] }];
// Todo lo que se lee de una respuesta.
const textos = (r) => [r.svg, r.tabla, ...r.avisos, ...r.notas, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]), ...r.leyenda.map((l) => l.t),
  ...(r.vacio ? [r.vacio.titulo, r.vacio.texto] : [])].join('\n');

test('con «Contra: sólo los clusters elegidos» y un cluster sacado, la nota y el aviso del compartido dicen contra quién se compara: los otros clusters elegidos, no «los de afuera» (V1168)', async () => {
  const CAT = await catalogo();
  // Elegidos Uno y Dos; Tres (D) sacado. La base son los clientes de los elegidos: A, B y C.
  //   Uno (A y B): 2.200 por 20 bultos = 110 el bulto; los de la base que no están en Uno: C, a 80 → 137,5.
  //   Dos (B y C): 1.800 / 20 = 90; los de la base que no están en Dos: A, a 120 → 75.
  const ctx = conClusters(CUATRO, UDT, { base: 'elegidos', clustersSel: ['1', '2'] });
  const d = MATRIZ.analizar(ctx, OP);
  cerca(por(d)['cl:1'].indice, 110 / 80 * 100);
  cerca(por(d)['cl:2'].indice, 90 / 120 * 100);
  const pedido = { unidad: 'clusters', base: 'elegidos', clustersSel: ['1', '2'], ejeX: 'bultos' };
  const r = CAT.correrHerramienta('matriz', CUATRO, pedido, { clusters: UDT });
  // El aviso de la base lo pone el catálogo, una vez; la nota y el aviso del compartido dicen lo mismo.
  assert.equal(r.avisos.filter((a) => a === ctx.avisoBase).length, 1, r.avisos.join(' | '));
  assert.ok(r.notas.includes('**Clusters:** cada punto es un cluster. Su volumen es el de sus clientes juntos y su precio se compara contra los clientes de los otros clusters elegidos que no están en él. La línea del volumen parte a los 2 clusters del dibujo.'), r.notas.join(' | '));
  assert.ok(r.avisos.some((a) => a.startsWith('**1 cliente está** en más de un cluster del dibujo')
    && a.endsWith('En el precio, cada cluster se compara sólo contra los clientes de los otros clusters elegidos que no están en él.')), r.avisos.join(' | '));
  assert.ok(!/afuera de él|afuera del cluster/.test(textos(r)), 'con la base acotada, nada dice «los de afuera»');
  assert.ok(!/cl:3|Tres/.test(textos(r)), 'el sacado no aparece');
  // Contra todos, con la misma elección: «los de afuera», como siempre, y sin aviso de la base. D (de Tres,
  // sacado) sigue entre los de afuera de cada uno, así que sacar a Tres no cambia a Uno ni a Dos:
  //   Uno contra C y D: 1.800 / 20 = 90 → 122,2.   Dos contra A y D: 2.200 / 20 = 110 → 81,8.
  const t = CAT.correrHerramienta('matriz', CUATRO, { ...pedido, base: 'todos' }, { clusters: UDT });
  assert.ok(t.notas.some((n) => n.includes('su precio se compara contra los clientes de afuera de él.')), t.notas.join(' | '));
  assert.ok(t.avisos.some((a) => a.endsWith('En el precio, cada cluster se compara sólo contra los clientes de afuera de él.')), t.avisos.join(' | '));
  assert.ok(!t.avisos.some((a) => /sólo entre los clusters elegidos/.test(a)));
  const dt = MATRIZ.analizar(conClusters(CUATRO, UDT, { clustersSel: ['1', '2'] }), OP);
  const dTodos = MATRIZ.analizar(conClusters(CUATRO, UDT), OP);
  cerca(por(dt)['cl:1'].indice, 110 / 90 * 100);
  cerca(por(dt)['cl:2'].indice, 90 / 110 * 100);
  cerca(por(dTodos)['cl:1'].indice, por(dt)['cl:1'].indice);
  cerca(por(dTodos)['cl:2'].indice, por(dt)['cl:2'].indice);
});

test('con un solo cluster elegido arriba, el vacío dice cómo salir: elegir más arriba, o la razón de ese cluster; «Armá otro cluster» sólo si de verdad hay uno solo (V1168)', () => {
  // Uno = {A, B}, Dos = {C}; D no está en ninguno. Arriba queda sólo Uno: Dos y «Sin cluster», sacados.
  const UD = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }];
  const vacio = (filas, clusters, opc) => MATRIZ.dibujar(MATRIZ.analizar(conClusters(filas, clusters, opc), OP), { ancho: 900, op: OP }).vacio;
  // 1) Contra sólo los clusters elegidos: la base son A y B, los dos de Uno, y Uno no tiene contra quién.
  const v1 = vacio(CUATRO, UD, { base: 'elegidos', clustersSel: ['1'] });
  assert.equal(v1.titulo, 'No hay clusters para ubicar');
  assert.equal(v1.texto, 'Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos, así que hacen falta al menos dos elegidos con remitos en lo que se está mirando. Elegí arriba al menos dos clusters, o compará contra todos los demás.');
  //    Y la salida es de verdad: contra todos, Uno (2.200 / 20 = 110) va contra C y D (1.800 / 20 = 90) → 122,2.
  const t = MATRIZ.analizar(conClusters(CUATRO, UD, { clustersSel: ['1'] }), OP);
  assert.deepEqual(t.puntos.map((p) => p.clave), ['cl:1']);
  cerca(t.puntos[0].indice, 110 / 90 * 100);
  // 2) Contra todos, pero los clientes de Uno llevaron KIWI, que nadie de afuera llevó: la razón de Uno.
  const kiwi = [R({ cliente: 'A', familia: 'KIWI', producto: 'K', precio: 120 }), R({ cliente: 'B', familia: 'KIWI', producto: 'K', precio: 100 }),
    R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
  const v2 = vacio(kiwi, UD, { clustersSel: ['1'] });
  assert.equal(v2.texto, '«Uno» tiene remitos, pero no se puede ubicar: nadie de afuera del cluster llevó lo mismo la misma semana. Probá con «el mismo mes» o con más fechas, o agregá arriba otro cluster.');
  //    Agregando a Dos arriba hay matriz: Dos (C, 80) contra D (100) → 80, y Uno va a la tabla con su razón.
  const conDos = MATRIZ.analizar(conClusters(kiwi, UD, { clustersSel: ['1', '2'] }), OP);
  assert.deepEqual(conDos.puntos.map((p) => p.clave), ['cl:2']);
  cerca(conDos.puntos[0].indice, 80);
  assert.deepEqual(conDos.afuera.map((a) => [a.clave, a.motivo]), [['cl:1', 'nadie de afuera del cluster llevó lo mismo la misma semana']]);
  // 3) El único elegido no tiene remitos en lo que se mira: Tres = {Z}, que no compró nada.
  const v3 = vacio(CUATRO, UD.concat({ id: 3, nombre: 'Tres', claves: ['Z'] }), { clustersSel: ['3'] });
  assert.equal(v3.texto, 'El cluster elegido arriba no tiene remitos en lo que se está mirando. Probá con otras fechas, o agregá arriba otro cluster.');
  // Ninguno manda a armar un cluster que ya existe, ni nombra a los sacados.
  for (const v of [v1, v2, v3]) assert.ok(!/Armá otro cluster|«Dos»|Sin cluster/.test(v.texto), v.texto);
  assert.ok(!/«Uno»/.test(v3.texto));
  // 4) Con dos elegidos y sin nada en común entre ellos, la razón también es la de la base. Uno = {A} (KIWI) y
  //    Dos = {C} (DAMASCO), contra sólo los clusters elegidos: la base son A y C, y ninguno llevó lo del otro.
  //    («Sin cluster», con B y D, no está elegido arriba: con «Contra: todos», A sí tendría contra quién, B.)
  const v4 = vacio(kiwi, [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['C'] }], { base: 'elegidos', clustersSel: ['1', '2'] });
  assert.equal(v4.texto, 'Hay 2 clusters con remitos, pero ninguno se puede comparar: o está todo sin precio todavía, o nadie de los otros clusters elegidos llevó lo mismo en el mismo momento. Probá con «el mismo mes» o con más fechas.');
  // 5) De verdad uno solo y nada sacado: ahí sí, «Armá otro cluster», con las dos bases.
  for (const base of ['todos', 'elegidos']) {
    const v = vacio(CUATRO, [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }], { base });
    assert.equal(v.texto, 'Para comparar clusters hacen falta al menos dos clusters con remitos (los clientes que no están en ningún cluster cuentan como «Sin cluster»). Armá otro cluster, o probá con otras fechas.');
  }
});

test('con clusters, el control «Clientes: Todos | Sólo los elegidos» no corre: el catálogo lo deja en «todos» y la matriz da lo mismo (V1168)', async () => {
  // Con clusters entran sólo los elegidos arriba: «Sólo los elegidos» no tendría a quién sacar. El control
  // declara unidades: ['clientes'] (la pantalla no lo muestra) y correrHerramienta lo deja en «todos».
  const CAT = await catalogo();
  const pedido = { unidad: 'clusters', clustersSel: ['1', '2'], ejeX: 'bultos' };
  const eleg = CAT.correrHerramienta('matriz', CUATRO, { ...pedido, quienes: 'elegidos' }, { clusters: UDT });
  const todos = CAT.correrHerramienta('matriz', CUATRO, { ...pedido, quienes: 'todos' }, { clusters: UDT });
  assert.equal(eleg.op.quienes, 'todos');
  assert.deepEqual(eleg, todos, 'la respuesta no depende del control');
  assert.deepEqual(eleg.unidades.map((u) => u.clave), ['cl:1', 'cl:2']);
  // Comparando clientes el control sigue andando: con A y B elegidos, sólo ellos son puntos.
  //   A (120) contra B, C y D: 2.800 / 30 = 93,3 → 128,6.   B (100) contra A, C y D: 3.000 / 30 = 100 → 100.
  const c = CAT.correrHerramienta('matriz', CUATRO, { quienes: 'elegidos', seguidos: ['A', 'B'], ejeX: 'bultos' });
  assert.equal(c.op.quienes, 'elegidos');
  assert.deepEqual([...new Set([...c.svg.matchAll(/data-clave="([^"]+)"/g)].map((m) => m[1]))].sort(), ['A', 'B']);
  const dc = MATRIZ.analizar(A.armarContexto(CUATRO, { seguidos: ['A', 'B'] }), { ...OP, quienes: 'elegidos' });
  cerca(por(dc).A.indice, 120 / (2800 / 30) * 100);
  cerca(por(dc).B.indice, 100);
  assert.equal(dc.noElegidos, 2);
});

test('con dos clusters elegidos y uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»; y sin ninguno con remitos, no pide comparar contra todos (V1168)', () => {
  // Uno = {A, B}, Dos = {Z} (Z no compró nada) y Tres = {C, D}. Arriba quedan Uno y Dos; Tres, que tiene remitos, sacado.
  const UZT = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['Z'] }, { id: 3, nombre: 'Tres', claves: ['C', 'D'] }];
  const vacio = (clusters, opc) => MATRIZ.dibujar(MATRIZ.analizar(conClusters(CUATRO, clusters, opc), OP), { ancho: 900, op: OP }).vacio;
  // 1) Contra sólo los clusters elegidos, la base son A y B, los dos de Uno: Uno no tiene contra quién, y Dos no tiene
  //    remitos. Elegidos ya hay dos: lo que falta es uno que tenga remitos, no «al menos dos».
  const v1 = vacio(UZT, { base: 'elegidos', clustersSel: ['1', '2'] });
  assert.equal(v1.titulo, 'No hay clusters para ubicar');
  assert.equal(v1.texto, 'Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos, así que hacen falta al menos dos elegidos con remitos en lo que se está mirando. Elegí arriba otro cluster que tenga remitos, o compará contra todos los demás.');
  assert.ok(!/al menos dos clusters/.test(v1.texto), v1.texto);
  //    Las dos salidas son de verdad. Eligiendo también a Tres: Uno (2.200 / 20 = 110) contra C y D (1.800 / 20 = 90)
  //    → 122,2, y Tres contra A y B → 81,8. Contra todos, con Uno y Dos: Uno contra C y D, que son de Tres → 122,2.
  const conTres = MATRIZ.analizar(conClusters(CUATRO, UZT, { base: 'elegidos', clustersSel: ['1', '2', '3'] }), OP);
  assert.deepEqual(conTres.puntos.map((p) => p.clave), ['cl:1', 'cl:3']);
  cerca(por(conTres)['cl:1'].indice, 110 / 90 * 100);
  cerca(por(conTres)['cl:3'].indice, 90 / 110 * 100);
  const contraTodos = MATRIZ.analizar(conClusters(CUATRO, UZT, { clustersSel: ['1', '2'] }), OP);
  assert.deepEqual(contraTodos.puntos.map((p) => p.clave), ['cl:1']);
  cerca(contraTodos.puntos[0].indice, 110 / 90 * 100);
  // 2) Lo elegido no tiene remitos: Dos solo, o Dos y Cuatro = {Y}, que tampoco compró. Se dice eso, y no se pide
  //    comparar contra todos: con eso tampoco tendrían remitos.
  const v2 = vacio(UZT, { base: 'elegidos', clustersSel: ['2'] });
  assert.equal(v2.texto, 'El cluster elegido arriba no tiene remitos en lo que se está mirando. Probá con otras fechas, o agregá arriba otro cluster.');
  const v3 = vacio(UZT.concat({ id: 4, nombre: 'Cuatro', claves: ['Y'] }), { base: 'elegidos', clustersSel: ['2', '4'] });
  assert.equal(v3.texto, 'Los 2 clusters elegidos arriba no tienen remitos en lo que se está mirando. Probá con otras fechas, o agregá arriba otro cluster.');
  for (const v of [v2, v3]) assert.ok(!/compará contra todos/.test(v.texto), v.texto);
  // Ninguno manda a armar un cluster que ya existe, ni nombra al sacado.
  for (const v of [v1, v2, v3]) assert.ok(!/Armá otro cluster|Tres/.test(v.texto), v.texto);
});

test('con «Contra: todos», sacar un cluster de arriba no le cambia el margen ni lo firme a los que quedan; la línea del volumen sí, porque es de los que se ven (V1168)', () => {
  // Uno = {A}, Dos = {B} y Tres = {C1, C2}. Ocho semanas del mismo producto: A lleva 60 bultos por semana a 104 y B, 40 a
  // 100; C1 lleva 10 a 125 la primera semana, la tercera, la quinta y la séptima, y C2, 10 a 80 las otras cuatro.
  //   Uno contra B y C: (4.000 + 1.250) / 50 = 105 las semanas de C1 y (4.000 + 800) / 50 = 96 las de C2 → 208 / 201 = 103,5.
  //   Dos contra A y C: (6.240 + 1.250) / 70 = 107 y (6.240 + 800) / 70 = 100,6 → 200 / 207,6 = 96,4.
  //   Tres contra A y B: (6.240 + 4.000) / 100 = 102,4 → 205 / 204,8 = 100,1.
  // Cada cliente paga siempre lo mismo, pero Tres salta de 125 a 80 según cuál de los dos compró: la casualidad de los tres
  // clusters es 0,083 por semana; la de Uno y Dos solos, 0,042 (y la de los clientes, que es el piso, 0,041).
  // Contra todos, sacar a Tres no cambia contra quién se compara Uno ni Dos (C1 y C2 siguen entre los de afuera), y la
  // casualidad sigue siendo la de los tres: el mismo margen, y ninguno firme (Uno de 99,1 a 108,1; Dos de 92,7 a 100,2).
  const lunes = (i) => new Date(Date.UTC(2026, 6, 6 + 7 * i)).toISOString().slice(0, 10);   // 6/7/2026 es lunes
  const f = [];
  for (let w = 0; w < 8; w++) {
    f.push(R({ cliente: 'A', fecha: lunes(w), cantidad: 60, precio: 104, remito: 'a' + w }));
    f.push(R({ cliente: 'B', fecha: lunes(w), cantidad: 40, precio: 100, remito: 'b' + w }));
    f.push(R(w % 2 ? { cliente: 'C2', fecha: lunes(w), cantidad: 10, precio: 80, remito: 'c' + w }
      : { cliente: 'C1', fecha: lunes(w), cantidad: 10, precio: 125, remito: 'c' + w }));
  }
  const UDT1 = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }, { id: 3, nombre: 'Tres', claves: ['C1', 'C2'] }];
  const ctxT = conClusters(f, UDT1), ctxS = conClusters(f, UDT1, { clustersSel: ['1', '2'] });
  const dT = MATRIZ.analizar(ctxT, OP), dS = MATRIZ.analizar(ctxS, OP);
  assert.deepEqual(dS.puntos.map((p) => p.clave), ['cl:1', 'cl:2']);
  cerca(por(dT)['cl:1'].indice, 208 / 201 * 100);
  cerca(por(dT)['cl:2'].indice, 200 / (107 + 7040 / 70) * 100);
  cerca(por(dT)['cl:3'].indice, 205 / 204.8 * 100);
  for (const p of dS.puntos) {
    const t = por(dT)[p.clave];
    cerca(p.indice, t.indice);
    cerca(p.ic.lo, t.ic.lo);
    cerca(p.ic.hi, t.ic.hi);
    assert.equal(p.firme, t.firme, p.clave);
    assert.equal(p.firme, false, p.clave + ': su margen cruza el 100');
  }
  cerca(por(dS)['cl:1'].ic.lo, 99.07, 0.01);
  cerca(por(dS)['cl:2'].ic.hi, 100.2, 0.01);
  cerca(A.comparables(ctxS).dispersion.ventanas, A.comparables(ctxT).dispersion.ventanas);
  // Los datos discriminan: medida sólo con los que se ven (Uno y Dos), la casualidad daría 0,042 en vez de 0,083, y los
  // dos saldrían firmes (Uno de 100,2 a 107,1; Dos de 93,9 a 98,8) sin que nada de ellos haya cambiado.
  const vieja = A.pisoDeClientes(A.dispersion(dS.puntos.map((p) => p.celdas)), A.comparables(ctxS.comoClientes()).dispersion);
  cerca(vieja.ventanas, 0.0425, 5e-4);
  cerca(A.comparables(ctxT).dispersion.ventanas, 0.0827, 5e-4);
  for (const p of dS.puntos) {
    const ic = A.margenIndice(p.celdas, { semilla: A.hashTexto(p.clave), sigma: vieja });
    assert.ok(ic.lo > 100 || ic.hi < 100, p.clave + ' saldría firme: ' + ic.lo + ' a ' + ic.hi);
  }
  // La línea del volumen, en cambio, se calcula entre los que se ven. Con los tres, la mediana de {480, 320, 80} bultos =
  // 320, y Dos (320) queda del lado de los grandes: «Negociar». Sin Tres, la de {480, 320} = 400, y Dos pasa a «Revisar».
  assert.equal(dT.corteX, 320);
  assert.equal(dS.corteX, 400);
  assert.deepEqual([dT.nClientes, dS.nClientes], [3, 2]);
  assert.equal(por(dT)['cl:2'].cuadrante, 'negociar');
  assert.equal(por(dS)['cl:2'].cuadrante, 'revisar');
  assert.equal(por(dS)['cl:1'].cuadrante, 'cuidar');
});
