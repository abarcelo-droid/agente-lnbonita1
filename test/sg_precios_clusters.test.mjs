// ══ COMPARADOR · LOS CLUSTERS DE CLIENTES (V1166) ═════════════════════════════════
//
// Pablo, 12/12/2026: «AGRUPAR LOS CLIENTES EN DISTINTOS CLUSTERS Y QUE QUEDEN GUARDADOS EN LA
// CONFIGURACIÓN Y PODER COMPARAR. CADA CLIENTE PUEDE ESTAR EN MÁS DE UN CLUSTER... COMPARAR
// CLIENTES DENTRO DE UN CLUSTER O COMPARAR CLUSTERS ENTRE SÍ».
//
// Lo que se clava, con números hechos a mano:
//   · un cluster se compara contra los clientes de AFUERA, nunca contra sí mismo;
//   · un cliente de dos clusters suma en lo suyo de los dos, y en «los demás» cuenta UNA vez;
//   · «Sin cluster» junta a los que no están en ninguno;
//   · «Sólo los del cluster X» compara a sus clientes entre ellos;
//   · un cluster borrado no aparece más;
//   · el guardado con sus validaciones, la API y el nivel que pide cada dirección;
//   · y con «Comparar: Clientes» TODO da igual que antes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAR = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/sg_precios_parametros.js')).href);
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const CAT = await imp('src/servicios/sg_precios_herramientas.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const CL = await imp('src/servicios/sg_precios_clusters.js');

// Un renglón del informe: 10 bultos de DAMASCO CAJA 5 la semana del 2/11, a 100 salvo que se diga.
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
const ctxCl = (filas, clusters, opc = {}) => A.armarContexto(filas, { unidad: 'clusters', clusters, ...opc });

// ── un cluster contra los demás ─────────────────────────────────────────────────────
test('un cluster se compara contra los clientes de afuera, nunca contra él mismo', () => {
  // Cluster 1 = {A, B}. Lo suyo: 1.200 + 1.000 = $ 2.200 por 20 bultos.
  // Los demás (C y D, «Sin cluster»): (800 + 1.000) / 20 = $ 90 el bulto → a precio de los demás,
  // sus 20 bultos valen 1.800. Índice = 2.200 / 1.800 × 100 = 122,2; pagó $ 400 de más.
  // Y «Sin cluster» al revés: 1.800 contra 20 × 110 = 2.200 → 81,8; $ 400 de menos.
  const ctx = ctxCl(CUATRO, [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }]);
  assert.deepEqual(ctx.unidades, ['cl:1', 'cl:sin']);
  const c = A.comparables(ctx);
  assert.deepEqual([...c.keys()].sort(), ['cl:1', 'cl:sin'], 'se comparan las unidades, no los clientes');
  cerca(c.get('cl:1').indice, 2200 / 1800 * 100);
  cerca(c.get('cl:1').brecha, 400);
  assert.equal(c.get('cl:1').nombre, 'Súper');
  assert.equal(c.get('cl:1').celdas[0].nOtros, 2, 'los demás son dos clientes: C y D');
  cerca(c.get('cl:1').celdas[0].ref, 90);
  cerca(c.get('cl:sin').indice, 1800 / 2200 * 100);
  cerca(c.get('cl:sin').brecha, -400);
  assert.equal(c.get('cl:sin').nombre, 'Sin cluster');
  // Lo de cada unidad es la suma de sus clientes; dos remitos «R1» de dos clientes son dos remitos.
  const pc = A.porUnidad(ctx);
  assert.equal(pc.get('cl:1').q, 20);
  assert.equal(pc.get('cl:1').imp, 2200);
  assert.equal(pc.get('cl:1').nClientes, 2);
  assert.equal(pc.get('cl:1').remitos, 2);
  assert.equal(c.get('cl:1').nClientes, 2);
  assert.match(A.tipCliente(c.get('cl:1')), /^Súper\nCluster de 2 clientes con remitos\n20 bultos remitidos/);
  assert.doesNotMatch(A.tipCliente(A.comparables(A.armarContexto(CUATRO)).get('A')), /Cluster/, 'de a un cliente, nada cambia');
});

// ── dos clusters que comparten un cliente ───────────────────────────────────────────
test('dos clusters que comparten un cliente: ninguno contra sí mismo, y cada renglón cuenta una vez en los demás', () => {
  // Cluster 1 = {A, B}, cluster 2 = {B, C}; D no está en ninguno.
  //   cl:1 → lo suyo A+B = 2.200; los demás C y D = 1.800/20 = 90 → 2.200 / 1.800 = 122,2.
  //          (Si B, que también es del 2, entrara en los demás: (1.800 + 1.000)/30 = 93,3. No entra.)
  //   cl:2 → lo suyo B+C = 1.800; los demás A y D = 2.200/20 = 110 → 1.800 / 2.200 = 81,8.
  //   cl:sin → lo suyo D = 1.000; los demás A, B y C = 3.000/30 = 100 → 100,0, con 3 clientes:
  //          B cuenta UNA vez (sumando los dos clusters serían 4.000/40 y 4 clientes).
  const ctx = ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }]);
  assert.deepEqual(ctx.unidadesDe('B'), ['cl:1', 'cl:2']);
  assert.deepEqual(ctx.unidadesDe('D'), ['cl:sin']);
  assert.deepEqual([...ctx.comparten('cl:1', 'cl:2')], ['B']);
  assert.deepEqual([...ctx.comparten('cl:1', 'cl:sin')], []);
  const cel = [...A.celdas(ctx).values()][0];
  assert.deepEqual(cel.tot, { q: 40, qP: 40, imp: 4000, nP: 4 }, 'el total suma cada cliente una vez');
  assert.equal(cel.cli.get('cl:1').n, 2);
  assert.equal(cel.clientes.get('B').imp, 1000, 'lo de cada cliente sigue a mano en la celda');
  const c = A.comparables(ctx);
  cerca(c.get('cl:1').celdas[0].ref, 90);
  cerca(c.get('cl:1').indice, 2200 / 1800 * 100);
  cerca(c.get('cl:2').celdas[0].ref, 110);
  cerca(c.get('cl:2').indice, 1800 / 2200 * 100);
  cerca(c.get('cl:sin').celdas[0].ref, 100);
  assert.equal(c.get('cl:sin').celdas[0].nOtros, 3);
  cerca(c.get('cl:sin').indice, 100);
  // El volumen de B suma en los dos clusters.
  assert.equal(A.porUnidad(ctx).get('cl:1').q + A.porUnidad(ctx).get('cl:2').q, 40);
});

// ── «Sin cluster» ───────────────────────────────────────────────────────────────────
test('«Sin cluster» aparece sólo si alguien no está en ninguno, y los elegidos son clusters', () => {
  const todos = ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C', 'D'] }]);
  assert.deepEqual(todos.unidades, ['cl:1', 'cl:2'], 'todos tienen cluster: no hay «Sin cluster»');
  assert.deepEqual(todos.seguidos, ['cl:1', 'cl:2'], 'sin elegir nada, están todos elegidos');
  const ctx = ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }], { clustersSel: ['sin'] });
  assert.deepEqual(ctx.seguidos, ['cl:sin']);
  assert.equal(ctx.esSeguido('cl:sin'), true);
  assert.equal(ctx.esSeguido('cl:1'), false);
  assert.equal(ctx.nombre('cl:sin'), A.SIN_CLUSTER_TXT);
  assert.deepEqual([...ctx.miembros('cl:sin')].sort(), ['C', 'D']);
  // Un id que no existe se ignora; si no queda ninguno válido, van todos.
  assert.deepEqual(ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A'] }], { clustersSel: ['99', 'x'] }).seguidos, ['cl:1', 'cl:sin']);
});

test('con clusters y «sólo los elegidos», la base son los clientes de los clusters elegidos', () => {
  // Cluster 1 = {A, B}, cluster 2 = {C}; D sin cluster; se eligen 1 y 2.
  //   cl:1 → los demás de la base: sólo C = 80 → 2.200 / 1.600 = 137,5.
  //   cl:2 → los demás de la base: A y B = 110 → 800 / 1.100 = 72,7.
  //   D no está en la base: no entra en el total ni se compara.
  const ctx = ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }],
    { base: 'elegidos', clustersSel: [1, 2] });
  assert.equal(ctx.baseRestringida, true);
  assert.equal(ctx.baseTxt, 'los clusters elegidos');
  assert.equal(ctx.enBase('A'), true);
  assert.equal(ctx.enBase('D'), false);
  assert.deepEqual([...A.celdas(ctx).values()][0].tot, { q: 30, qP: 30, imp: 3000, nP: 3 });
  const c = A.comparables(ctx);
  assert.deepEqual([...c.keys()].sort(), ['cl:1', 'cl:2']);
  cerca(c.get('cl:1').indice, 2200 / 1600 * 100);
  cerca(c.get('cl:2').indice, 800 / 1100 * 100);
});

test('una unidad que está a medias en la base: se le resta sólo lo suyo que está en la base', () => {
  // Se elige el cluster 1 = {A, B}; el 2 = {B, C} no está elegido. La base: A y B (2.200 por 20).
  // Desde la V1168 un cluster sin elegir no es una unidad (no entra); lo es si se lo pide igual, que
  // es lo que hace la ficha de un cluster (opc.incluir). Lo suyo en la base es sólo B, así que los
  // demás son A = $ 120, un cliente. Restarle también C (que no está en el total) daría
  // (2.200 − 1.800) / 0 → nada. Y pedirlo no agranda la base: C sigue afuera del total.
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const sinPedir = ctxCl(CUATRO, clusters, { base: 'elegidos', clustersSel: [1] });
  assert.deepEqual(sinPedir.unidades, ['cl:1'], 'el 2 no está elegido: no entra');
  assert.deepEqual(sinPedir.unidadesDe('C'), [], 'C sólo está en el 2: no suma a ninguna unidad, y no es «Sin cluster»');
  assert.equal([...A.celdas(sinPedir).values()][0].cli.has('cl:2'), false);
  const ctx = ctxCl(CUATRO, clusters, { base: 'elegidos', clustersSel: [1], incluir: 'cl:2' });
  assert.deepEqual(ctx.unidades, ['cl:1', 'cl:2']);
  assert.equal(ctx.enBase('C'), false, 'el incluido para su ficha no agranda la base');
  const cel = [...A.celdas(ctx).values()][0];
  assert.deepEqual(cel.tot, { q: 20, qP: 20, imp: 2200, nP: 2 });
  const ref = A.referenciaEnCelda(cel, 'cl:2');
  cerca(ref.precio, 120);
  assert.equal(ref.nOtros, 1);
  assert.equal(ref.qOtros, 10);
  // Lo mismo de a un cliente: C no está elegido, así que su referencia es la base entera, (1.200 + 1.000) / 20.
  const k = A.armarContexto(CUATRO, { base: 'elegidos', seguidos: ['A', 'B'] });
  const rc = A.referenciaEnCelda([...A.celdas(k).values()][0], 'C', { base: 'elegidos', esSeguido: k.esSeguido });
  cerca(rc.precio, 110);
  assert.equal(rc.nOtros, 2);
});

// ── «Sólo los del cluster X» ────────────────────────────────────────────────────────
test('«Sólo los del cluster X»: cada cliente contra los otros del mismo cluster, y los de afuera no cuentan', () => {
  // Cluster 1 = {A, B, C}; D afuera.
  //   A → B y C: 1.800/20 = 90 → 1.200 / 900 = 133,3.
  //   B → A y C: 2.000/20 = 100 → 100,0.
  //   C → A y B: 2.200/20 = 110 → 800 / 1.100 = 72,7.
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }];
  const ctx = A.armarContexto(CUATRO, { base: 'c:1', clusters });
  assert.equal(ctx.base, 'elegidos', 'funciona como «sólo los elegidos»…');
  assert.equal(ctx.basePedida, 'c:1');
  assert.deepEqual(ctx.seguidos, ['A', 'B', 'C'], '…con los clientes del cluster como elegidos');
  assert.equal(ctx.baseTxt, 'los del cluster «Súper»');
  assert.equal(ctx.ningunOtroTxt, 'ningún otro del cluster «Súper»');
  const c = A.comparables(ctx);
  assert.deepEqual([...c.keys()].sort(), ['A', 'B', 'C']);
  cerca(c.get('A').indice, 1200 / 900 * 100);
  cerca(c.get('B').indice, 100);
  cerca(c.get('C').indice, 800 / 1100 * 100);
  // Da lo mismo que elegir a mano A, B y C con «sólo los elegidos», en cualquier herramienta.
  const a = CAT.correrHerramienta('matriz', CUATRO, { base: 'c:1' }, { clusters });
  const b = CAT.correrHerramienta('matriz', CUATRO, { base: 'elegidos', seguidos: ['A', 'B', 'C'] });
  assert.equal(a.base, 'c:1');
  assert.equal(a.svg, b.svg);
  assert.equal(a.tabla, b.tabla);
  // Un cluster que no existe, o la base de cluster comparando clusters: contra todos.
  assert.equal(A.armarContexto(CUATRO, { base: 'c:99', clusters }).base, 'todos');
  assert.equal(A.armarContexto(CUATRO, { base: 'c:1', clusters, unidad: 'clusters' }).base, 'todos');
  assert.equal(A.armarContexto(CUATRO, { base: 'c:1' }).basePedida, 'todos');
});

// ── los textos y los helpers ────────────────────────────────────────────────────────
test('los textos de la unidad y de la base', () => {
  const k = A.armarContexto(CUATRO);
  assert.equal(k.unidad, 'clientes');
  assert.equal(k.unidadTxt(1), 'cliente');
  assert.equal(k.unidadTxt(3), 'clientes');
  assert.equal(k.baseTxt, 'todos los demás');
  assert.equal(k.ningunOtroTxt, 'nadie más');
  assert.equal(A.armarContexto(CUATRO, { base: 'elegidos', seguidos: ['A'] }).baseTxt, 'los elegidos');
  assert.equal(A.armarContexto(CUATRO, { base: 'elegidos', seguidos: ['A'] }).ningunOtroTxt, 'ningún otro elegido');
  assert.deepEqual(k.unidadesDe('A'), ['A']);
  assert.deepEqual([...k.miembros('A')], ['A']);
  assert.deepEqual([...k.comparten('A', 'B')], []);
  assert.equal(k.enBase('Z'), true);
  const c = ctxCl(CUATRO, [{ id: 3, nombre: 'Tres', claves: ['A'] }]);
  assert.equal(c.unidadTxt(1), 'cluster');
  assert.equal(c.unidadTxt(2), 'clusters');
  assert.equal(c.ningunOtroTxt, 'nadie de afuera del cluster');
  assert.equal(ctxCl(CUATRO, [{ id: 3, nombre: 'Tres', claves: ['A'] }], { base: 'elegidos' }).ningunOtroTxt, 'nadie de los otros clusters elegidos');
  assert.equal(c.nombre('cl:3'), 'Tres');
  assert.equal(c.nombre('A'), 'A', 'nombre sirve también para un cliente');
  assert.equal(c.nombreCliente('A'), 'A');
  // La ficha de un cluster se pide con su clave: los helpers la entienden en las dos unidades.
  assert.deepEqual([...k.miembros('cl:9')], ['cl:9'], 'sin clusters, una clave de cluster no tiene miembros');
  const kc = A.armarContexto(CUATRO, { clusters: [{ id: 3, nombre: 'Tres', claves: ['A', 'B'] }] });
  assert.deepEqual([...kc.miembros('cl:3')], ['A', 'B']);
  assert.equal(kc.nombre('cl:3'), 'Tres');
  // Las claves de las unidades no chocan con las de los clientes (mayúsculas, números y espacios).
  assert.equal(A.esClaveCluster('cl:3'), true);
  assert.equal(A.esClaveCluster('cl:sin'), true);
  assert.equal(A.esClaveCluster('CL 3'), false);
});

test('con clusters, la casualidad de la cartera tiene como piso la de los clientes', () => {
  // Dos semanas y dos productos, para que haya vaivén que medir.
  const f = [];
  const precios = { A: [120, 90, 110, 95], B: [100, 115, 90, 105], C: [80, 100, 95, 85], D: [100, 95, 105, 110] };
  for (const [k, ps] of Object.entries(precios)) {
    ['2026-11-03', '2026-11-10'].forEach((fecha, i) => ['CAJA 5', 'CAJA 10'].forEach((producto, j) => f.push(R({ cliente: k, fecha, producto, precio: ps[i * 2 + j] }))));
  }
  const ctx = ctxCl(f, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }]);
  const d = A.comparables(ctx).dispersion;
  const dk = A.comparables(ctx.comoClientes()).dispersion;
  assert.equal(d.celdas, Math.max(d.deUnidades.celdas ?? 0, dk.celdas ?? 0));
  assert.ok(d.celdas >= dk.celdas, 'nunca más angosta que la de los clientes');
  assert.deepEqual(A.pisoDeClientes({ celdas: 0.02, ventanas: null }, { celdas: 0.05, ventanas: 0.03 }),
    { celdas: 0.05, ventanas: 0.03, deUnidades: { celdas: 0.02, ventanas: null }, deClientes: { celdas: 0.05, ventanas: 0.03 } });
  // Y comoClientes mira lo mismo de a un cliente, con la misma base.
  assert.equal(ctx.comoClientes().unidad, 'clientes');
  assert.deepEqual([...A.comparables(ctx.comoClientes()).keys()].sort(), ['A', 'B', 'C', 'D']);
});

// ── con «Comparar: Clientes» no cambia nada ─────────────────────────────────────────
function cartera() {
  const f = [];
  const cli = ['ROMERO', 'AGRO JP', 'LA ESQUINA', 'FRUTAS DEL SOL', 'DON PEPE', 'MERCADITO'];
  let n = 0;
  for (let s = 0; s < 6; s++) {
    const fecha = new Date(Date.UTC(2026, 9, 5 + 7 * s)).toISOString().slice(0, 10);
    cli.forEach((c, i) => {
      for (const [p, base] of [['CAJA 5', 100], ['CAJA 10', 190], ['JAULA', 60]]) {
        if ((i + s + p.length) % 4 === 0) continue;
        n++;
        const precio = (i + s) % 7 === 0 ? 0 : Math.round(base * (0.85 + ((i * 7 + s * 3 + p.length) % 11) / 30));
        f.push(R({ cliente: c, remito: 'R' + n, fecha, producto: p, envase: p === 'JAULA' ? 'JAULA' : p + ' KG', cantidad: 5 + ((i + s) % 6) * 3, precio }));
      }
    });
  }
  return f;
}
const CLUSTERS_CARTERA = [{ id: 1, nombre: 'Grandes', claves: ['ROMERO', 'AGRO JP'] }, { id: 2, nombre: 'Barrio', claves: ['AGRO JP', 'DON PEPE', 'MERCADITO'] }];

test('con «Comparar: Clientes», pasar clusters no cambia ni un número', () => {
  const f = cartera();
  for (const opc of [{}, { base: 'elegidos', seguidos: ['ROMERO', 'DON PEPE'] }, { momento: 'mes' }]) {
    const sin = A.comparables(A.armarContexto(f, opc));
    const con = A.comparables(A.armarContexto(f, { ...opc, unidad: 'clientes', clusters: CLUSTERS_CARTERA, clustersSel: [1] }));
    assert.deepEqual([...con.entries()], [...sin.entries()]);
    assert.deepEqual(con.dispersion, sin.dispersion);
  }
  // Las doce herramientas terminadas, contra todos y contra los elegidos.
  const hechas = CAT.catalogo().herramientas.filter((h) => !h.pendiente);
  assert.equal(hechas.length, 12);
  for (const h of hechas) {
    for (const pedido of [{}, { base: 'elegidos', seguidos: ['ROMERO', 'DON PEPE'] }, { cliente: 'ROMERO' }]) {
      const a = CAT.correrHerramienta(h.id, f, pedido);
      const b = CAT.correrHerramienta(h.id, f, { ...pedido, unidad: 'clientes', clustersSel: [1] }, { clusters: CLUSTERS_CARTERA });
      assert.deepEqual(b, a, h.id + ' cambió con clusters cargados');
      assert.equal(a.unidad, 'clientes');
    }
  }
});

// ── el catálogo ─────────────────────────────────────────────────────────────────────
test('el catálogo dice qué unidades sabe cada herramienta, y la que no sabe clusters lo dice', () => {
  const c = CAT.catalogo();
  assert.deepEqual(c.unidades, [{ v: 'clientes', t: 'Clientes' }, { v: 'clusters', t: 'Clusters' }]);
  for (const h of c.herramientas) assert.ok(h.unidades.includes('clientes'), h.id);
  assert.deepEqual(CAT.unidadesDe({}), ['clientes'], 'sin declarar, sólo clientes');
  assert.deepEqual(CAT.unidadesDe({ unidades: ['clusters', 'raro'] }), ['clusters']);
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }];
  const h = CAT.herramienta('matriz');
  const antes = h.unidades;
  try {
    h.unidades = ['clientes'];
    const r = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters' }, { clusters });
    assert.equal(r.sinClusters, 'no-sabe');
    assert.equal(r.svg, '', 'ni un número mezclado');
    assert.equal(r.tabla, '');
    assert.match(r.vacio.texto, /«Matriz|no sabe comparar clusters/);
    assert.equal(r.unidad, 'clusters');
    assert.deepEqual(r.unidades, [{ clave: 'cl:1', nombre: 'Súper', clientes: 2, elegido: true },
      { clave: 'cl:sin', nombre: 'Sin cluster', clientes: 2, elegido: true }]);
    // Una que sí sabe, pero sin ningún cluster armado: se dice.
    h.unidades = ['clientes', 'clusters'];
    const s = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters' }, { clusters: [] });
    assert.equal(s.sinClusters, 'ninguno');
    assert.equal(s.vacio.titulo, 'Todavía no hay clusters');
    // Y con clusters, corre sobre las unidades (la matriz no está adaptada: sólo que no se rompe).
    const t = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters' }, { clusters });
    assert.ok(t.svg.startsWith('<svg'));
    assert.match(t.svg, /data-clave="cl:1"/);
  } finally {
    if (antes === undefined) delete h.unidades; else h.unidades = antes;
  }
});

test('el pedido: unidad, clusters elegidos y la base de un cluster', () => {
  const p = CONS.leerPedido({ unidad: 'clusters', clusters: '3, 7,sin,x,0,-1,3', base: 'c:3' });
  assert.equal(p.unidad, 'clusters');
  assert.deepEqual(p.clustersSel, ['3', '7', 'sin']);
  assert.equal(p.base, 'c:3');
  assert.equal(CONS.leerPedido({ unidad: 'otra' }).unidad, 'clientes');
  assert.deepEqual(CONS.leerPedido({}).clustersSel, []);
});

// ── el guardado ─────────────────────────────────────────────────────────────────────
function base() {
  const db = new DatabaseSync(':memory:');
  const RUTA = leer('src/rutas/sg_precios.js');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion,
    familia, producto, envase, cantidad, precio, total) VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.cargar = (filas) => { for (const r of filas) ins.run(r.cliente, r.clave, r.remito, r.fecha, r.partida, r.familia + ' ' + r.producto, r.familia, r.producto, r.envase, r.cantidad, r.precio, r.total); };
  return db;
}

test('crear, renombrar, poner, sacar y borrar, con sus validaciones', () => {
  const db = base();
  db.cargar(CUATRO);
  // El nombre: no vacío, hasta NOMBRE_MAX letras, único sin mayúsculas ni acentos (la ñ cuenta).
  assert.equal(CL.NOMBRE_MAX, 40);
  assert.match(CL.crearCluster(db, { nombre: '   ' }).error, /Poné un nombre/);
  assert.match(CL.crearCluster(db, { nombre: 'x'.repeat(41) }).error, /hasta 40 letras/);
  const s = CL.crearCluster(db, { nombre: '  Súper   mercados ', claves: ['A', 'B', 'A'] }, { id: 5 }.id);
  assert.equal(s.cluster.nombre, 'Súper mercados');
  assert.deepEqual(s.cluster.claves, ['A', 'B']);
  assert.match(CL.crearCluster(db, { nombre: 'SUPER MERCADOS' }).error, /Ya hay un cluster que se llama «Súper mercados»/);
  assert.ok(CL.crearCluster(db, { nombre: 'Año' }).cluster);
  assert.ok(CL.crearCluster(db, { nombre: 'Ano' }).cluster, 'la ñ es otra letra');
  assert.ok(CL.crearCluster(db, { nombre: 'y'.repeat(40) }).cluster, '40 letras entran');
  assert.match(CL.crearCluster(db, { nombre: 'Otro', claves: ['NADIE'] }).error, /NADIE/, 'la clave tiene que ser de un cliente cargado');
  assert.equal(CL.leerClusters(db).some((c) => c.nombre === 'Otro'), false, 'si falla, no queda nada a medias');
  const id = s.cluster.id;
  // Renombrar: a su propio nombre con otras mayúsculas, sí; al de otro, no.
  assert.equal(CL.renombrarCluster(db, id, 'SÚPER MERCADOS').cluster.nombre, 'SÚPER MERCADOS');
  assert.match(CL.renombrarCluster(db, id, 'año').error, /Ya hay/);
  assert.match(CL.renombrarCluster(db, 999, 'X').error, /No existe/);
  // Poner y sacar.
  assert.equal(CL.ponerCliente(db, id, 'C').puesto, true);
  assert.equal(CL.ponerCliente(db, id, 'C').puesto, false, 'ya estaba: no es un error');
  assert.match(CL.ponerCliente(db, id, 'NADIE').error, /NADIE/);
  assert.match(CL.ponerCliente(db, id, ' ').error, /Falta el cliente/);
  assert.equal(CL.sacarCliente(db, id, 'B').sacado, true);
  assert.equal(CL.sacarCliente(db, id, 'B').sacado, false);
  assert.equal(CL.sacarCliente(db, id, 'YA NO ESTA').sacado, false, 'se puede sacar aunque no esté cargado');
  const leido = CL.leerClusters(db).find((c) => c.id === id);
  assert.deepEqual(leido.claves, ['A', 'C']);
  // Un cliente puede estar en varios.
  const ano = CL.leerClusters(db).find((c) => c.nombre === 'Año').id;
  assert.equal(CL.ponerCliente(db, ano, 'A').puesto, true);
  assert.deepEqual(CL.leerClusters(db).filter((c) => c.claves.includes('A')).map((c) => c.id).sort(), [id, ano].sort());
  // El orden: se agregan al final.
  assert.deepEqual(CL.leerClusters(db).map((c) => c.nombre), ['SÚPER MERCADOS', 'Año', 'Ano', 'y'.repeat(40)]);
  assert.equal(db.prepare('SELECT creado_por FROM sg_precios_clusters WHERE id = ?').get(id).creado_por, 5);
});

test('un cluster borrado: queda la fila con su fecha, no se lee más, libera el nombre y no compara', () => {
  const db = base();
  db.cargar(CUATRO);
  const id = CL.crearCluster(db, { nombre: 'Viejo', claves: ['A', 'B'] }).cluster.id;
  assert.deepEqual(CL.borrarCluster(db, id).borrado, { id, nombre: 'Viejo' });
  assert.match(CL.borrarCluster(db, id).error, /No existe/, 'dos veces, no');
  const fila = db.prepare('SELECT * FROM sg_precios_clusters WHERE id = ?').get(id);
  assert.ok(fila && fila.eliminado_en, 'baja lógica: la fila sigue, con eliminado_en');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_cluster_clientes WHERE cluster_id = ?').get(id).n, 2, 'sus clientes quedan anotados');
  assert.deepEqual(CL.leerClusters(db), []);
  assert.match(CL.ponerCliente(db, id, 'C').error, /No existe/);
  assert.match(CL.renombrarCluster(db, id, 'Nuevo').error, /No existe/);
  assert.ok(CL.crearCluster(db, { nombre: 'viejo' }).cluster, 'el nombre de un borrado se puede usar');
  // «Sólo los del cluster» borrado: contra todos. Y no aparece entre las unidades.
  const r = CONS.atenderAnalisis(db, { h: 'matriz', base: 'c:' + id }, null);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.base, 'todos');
  const u = CONS.atenderAnalisis(db, { h: 'matriz', unidad: 'clusters' }, null).body.data.unidades.map((x) => x.nombre);
  assert.deepEqual(u, ['viejo', 'Sin cluster']);
});

test('hasta CLUSTERS_MAX clusters vivos; y ninguna función tira', () => {
  const db = base();
  assert.equal(CL.CLUSTERS_MAX, 50);
  for (let i = 1; i <= 50; i++) assert.ok(CL.crearCluster(db, { nombre: 'G' + i }).cluster);
  assert.match(CL.crearCluster(db, { nombre: 'G51' }).error, /hasta 50 clusters/);
  CL.borrarCluster(db, CL.leerClusters(db)[0].id);
  assert.ok(CL.crearCluster(db, { nombre: 'G51' }).cluster, 'borrando uno, entra otro');
  // Una base sin las tablas: { error }, nunca una excepción.
  const vacia = new DatabaseSync(':memory:');
  for (const r of [CL.leerClusters(vacia), CL.clientesParaClusters(vacia), CL.crearCluster(vacia, { nombre: 'X' }),
    CL.renombrarCluster(vacia, 1, 'X'), CL.borrarCluster(vacia, 1), CL.ponerCliente(vacia, 1, 'A'), CL.sacarCliente(vacia, 1, 'A')]) {
    assert.ok(r && r.error, JSON.stringify(r));
  }
});

// ── la API ──────────────────────────────────────────────────────────────────────────
test('la API: listar con los clientes para armarlos, y cada cambio contesta la lista entera', () => {
  const db = base();
  db.cargar(CUATRO.concat([R({ cliente: 'A', cantidad: 5, fecha: '2026-11-10' })]));
  let r = CONS.atenderClusters(db);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.clusters, []);
  assert.deepEqual(r.body.data.clientes[0], { clave: 'A', nombre: 'A', bultos: 15 }, 'el más grande primero');
  r = CONS.atenderCrearCluster(db, { nombre: 'Súper', claves: ['A'] }, { id: 7 });
  assert.equal(r.status, 200);
  const id = r.body.data.cluster.id;
  assert.deepEqual(r.body.data.clusters.map((c) => [c.nombre, c.claves]), [['Súper', ['A']]]);
  assert.equal(r.body.data.clientes.length, 4);
  assert.equal(CONS.atenderPonerCliente(db, id, { clave: 'B' }).body.data.clusters[0].claves.join(), 'A,B');
  assert.equal(CONS.atenderSacarCliente(db, id, { clave: 'A' }).body.data.clusters[0].claves.join(), 'B');
  assert.equal(CONS.atenderRenombrarCluster(db, id, { nombre: 'Súpers' }).body.data.clusters[0].nombre, 'Súpers');
  assert.equal(CONS.atenderCrearCluster(db, { nombre: 'súpers' }).status, 400);
  assert.equal(CONS.atenderRenombrarCluster(db, 99, { nombre: 'X' }).status, 404);
  assert.equal(CONS.atenderPonerCliente(db, 'abc', { clave: 'B' }).status, 404);
  assert.equal(CONS.atenderPonerCliente(db, id, { clave: 'NADIE' }).status, 400);
  r = CONS.atenderBorrarCluster(db, id);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.clusters, []);
  assert.equal(CONS.atenderBorrarCluster(db, id).status, 404);
});

test('el análisis lee los clusters guardados: «Comparar: Clusters» y «Sólo los del cluster X»', () => {
  const db = base();
  db.cargar(CUATRO);
  const id = CL.crearCluster(db, { nombre: 'Súper', claves: ['A', 'B', 'C'] }).cluster.id;
  const r = CONS.atenderAnalisis(db, { h: 'matriz', base: 'c:' + id }, null);
  assert.equal(r.body.data.base, 'c:' + id);
  const b = CONS.atenderAnalisis(db, { h: 'matriz', base: 'elegidos', clientes: 'A,B,C' }, null);
  assert.equal(r.body.data.svg, b.body.data.svg);
  const c = CONS.atenderAnalisis(db, { h: 'matriz', unidad: 'clusters', clusters: String(id) }, null);
  assert.equal(c.status, 200);
  assert.equal(c.body.data.unidad, 'clusters');
  // La matriz ya sabe clusters (V1166): corre, y cada punto es un cluster.
  assert.equal(c.body.data.sinClusters, undefined, 'la matriz sabe clusters: no dice «no-sabe»');
  assert.match(c.body.data.svg, new RegExp('data-clave="cl:' + id + '"'));
  // V1168: entran sólo los elegidos. «Sin cluster» (D) no se eligió: no viene, ni sin marcar.
  assert.deepEqual(c.body.data.unidades.map((u) => [u.clave, u.elegido]), [['cl:' + id, true]]);
  assert.ok(!/data-clave="cl:sin"/.test(c.body.data.svg), 'lo que no se eligió no se dibuja');
  const todos = CONS.atenderAnalisis(db, { h: 'matriz', unidad: 'clusters', clusters: id + ',sin' }, null);
  assert.deepEqual(todos.body.data.unidades.map((u) => [u.clave, u.elegido]), [['cl:' + id, true], ['cl:sin', true]]);
  // Una herramienta que todavía compara de a un cliente (una «en construcción»), pedida con clusters:
  // lo dice y no corre.
  const pend = CAT.catalogo().herramientas.find((h) => !h.unidades.includes('clusters'));
  assert.ok(pend, 'hay al menos una herramienta que no sabe clusters');
  const n = CONS.atenderAnalisis(db, { h: pend.id, unidad: 'clusters', clusters: String(id) }, null);
  assert.equal(n.status, 200);
  assert.equal(n.body.data.sinClusters, 'no-sabe');
  assert.equal(n.body.data.svg, '');
});

// El handler de /datos, tal cual está en la ruta, corrido sobre la base en memoria (sin Express:
// la misma técnica de test/sg_precios.test.mjs).
function handlerDatos(db) {
  const RUTA = leer('src/rutas/sg_precios.js');
  const i = RUTA.indexOf("router.get('/datos'");
  const j = RUTA.indexOf('(req, res) => {', i);
  const re = /\r?\n\}\);/g;
  re.lastIndex = j;
  const m = re.exec(RUTA);
  const h = new Function('db', 'acuerdosDe', 'aplicarAcuerdo', 'const FECHA = /^\\d{4}-\\d{2}-\\d{2}$/; return ' + RUTA.slice(j, m.index + m[0].length - 2) + ';')(db, PAR.acuerdosDe, PAR.aplicarAcuerdo);
  return (query) => {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    h({ query, user: { id: 5 } }, res);
    assert.equal(res.code, 200, JSON.stringify(res.body));
    return [...new Set(res.body.data.map((x) => x.clave))].sort();
  };
}

test('el Mapa de precios por cluster: /datos trae todos los clientes de los clusters, sin el tope de 40', () => {
  const db = base();
  const muchos = [];
  for (let i = 0; i < 45; i++) muchos.push(R({ cliente: 'CLIENTE ' + i, precio: 100 + i }));
  db.cargar(muchos.concat([R({ cliente: 'SUELTO' }), R({ cliente: 'OTRO' }), R({ cliente: 'OTRO', fecha: '2026-12-01' })]));
  const grande = CL.crearCluster(db, { nombre: 'Grande', claves: muchos.map((r) => r.clave) }).cluster.id;
  const chico = CL.crearCluster(db, { nombre: 'Chico', claves: ['OTRO'] }).cluster.id;
  const borrado = CL.crearCluster(db, { nombre: 'Borrado', claves: ['SUELTO'] }).cluster.id;
  CL.borrarCluster(db, borrado);
  const datos = handlerDatos(db);
  assert.equal(datos({ clusters: String(grande) }).length, 45, 'los 45, sin tope');
  assert.equal(datos({ clientes: muchos.map((r) => r.clave).join(',') }).length, 40, 'los elegidos sueltos, con el tope de siempre');
  assert.deepEqual(datos({ clientes: 'SUELTO', clusters: String(chico) }), ['OTRO', 'SUELTO'], 'los del cluster más los elegidos');
  assert.deepEqual(datos({ clusters: String(borrado) }), [], 'un cluster borrado no trae nada');
  assert.deepEqual(datos({ clusters: 'x,-1,0' }), []);
  assert.deepEqual(datos({ clusters: chico + ',' + chico, hasta: '2026-11-30' }), ['OTRO'], 'con las fechas de siempre');
  // El tope de ids es el de clusters vivos.
  assert.match(leer('src/rutas/sg_precios.js'), new RegExp('\\.slice\\(0, ' + CL.CLUSTERS_MAX + '\\);'));
  // Y la ruta crea las tablas, por si el análisis no arrancó antes.
  assert.match(leer('src/rutas/sg_precios.js'), /crearTablasClusters\(db\)/);
});

// ── el nivel que pide cada dirección (exigirNivel de verdad, sin Express) ───────────
// permisos.js abre la base con better-sqlite3, que acá no está: se copia servicios/ a un temporal
// y se reemplaza sólo el módulo que abre la base (la técnica de test/costo_no_viaja.test.mjs).
async function permisosReales(filas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-clusters-'));
  for (const f of fs.readdirSync(path.join(RAIZ, 'src/servicios'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(RAIZ, 'src/servicios', f), path.join(dir, f));
  }
  // El prefijo del módulo, leído de ensure_api_prefijos.js (no escrito a mano acá).
  const m = /\['sg-precios',\s*'([^']+)'\]/.exec(fs.readFileSync(path.join(dir, 'ensure_api_prefijos.js'), 'utf8'));
  assert.ok(m, 'sg-precios está declarado en ensure_api_prefijos.js');
  fs.writeFileSync(path.join(dir, 'db.js'),
    "import { DatabaseSync } from 'node:sqlite';\n"
    + "const db = new DatabaseSync(':memory:');\n"
    + "db.exec('CREATE TABLE usuario_modulos (usuario_id INTEGER, modulo TEXT, nivel TEXT)');\n"
    + "db.exec('CREATE TABLE modulos_config (modulo TEXT, api_prefijos TEXT, api_lectura TEXT, oculto INTEGER DEFAULT 0, orden INTEGER, label TEXT)');\n"
    + "db.exec('CREATE TABLE sociedades (id INTEGER PRIMARY KEY, nombre TEXT, activa INTEGER)');\n"
    + "db.exec('CREATE TABLE usuario_sociedades (usuario_id INTEGER, sociedad_id INTEGER)');\n"
    + "db.exec('CREATE TABLE usuarios (id INTEGER PRIMARY KEY, secciones TEXT)');\n"
    + "db.prepare('INSERT INTO modulos_config (modulo, api_prefijos) VALUES (?, ?)').run('sg-precios', " + JSON.stringify(m[1]) + ");\n"
    + "for (const p of " + JSON.stringify(filas) + ") db.prepare('INSERT INTO usuario_modulos (usuario_id, modulo, nivel) VALUES (?,?,?)').run(p.usuario_id, p.modulo, p.nivel);\n"
    + "export default db; export const getDb = () => db; export const dbPa = db;\n", 'utf8');
  fs.writeFileSync(path.join(dir, 'db_permisos.js'), 'export default {};\n', 'utf8');
  return import(pathToFileURL(path.join(dir, 'permisos.js')).href);
}

test('mirar los clusters pide «ver»; armarlos y borrarlos pide «operar», no «anular»', async () => {
  const { exigirNivel } = await permisosReales([
    { usuario_id: 10, modulo: 'sg-precios', nivel: 'ver' },
    { usuario_id: 20, modulo: 'sg-precios', nivel: 'operar' },
  ]);
  const correr = (metodo, url, uid) => {
    let paso = false, status = 200, cuerpo = null;
    const res = { status(s) { status = s; return this; }, json(b) { cuerpo = b; return this; } };
    exigirNivel({ method: metodo, originalUrl: url, url, cookies: { lnb_user: JSON.stringify({ id: uid, rol: 'usuario' }) } }, res, () => { paso = true; });
    return { paso, status, cuerpo };
  };
  // Las direcciones, leídas de la ruta: si alguien agrega una, entra sola en la prueba.
  const RUTA = leer('src/rutas/sg_precios_analisis.js');
  const rutas = [...RUTA.matchAll(/router\.(get|post|put|patch|delete)\('(\/clusters[^']*)'/g)].map((x) => ({ metodo: x[1].toUpperCase(), camino: x[2] }));
  assert.deepEqual(rutas.map((r) => r.metodo + ' ' + r.camino), ['GET /clusters', 'POST /clusters', 'PUT /clusters/:id',
    'POST /clusters/:id/descartar', 'POST /clusters/:id/poner', 'POST /clusters/:id/sacar']);
  assert.equal(rutas.some((r) => r.metodo === 'DELETE'), false, 'un DELETE pediría «anular»');
  for (const r of rutas) {
    const url = '/api/sg/precios/analisis' + r.camino.replace(':id', '7');
    const ver = correr(r.metodo, url, 10), opera = correr(r.metodo, url, 20), nadie = correr(r.metodo, url, 30);
    if (r.metodo === 'GET') {
      assert.equal(ver.paso, true, 'el que puede ver, mira: ' + url);
      assert.equal(nadie.paso, false, 'el que no tiene el módulo, no: ' + url);
    } else {
      assert.equal(ver.paso, false, 'el que sólo ve no cambia: ' + url);
      assert.equal(ver.cuerpo.solo_lectura, true);
      assert.equal(opera.paso, true, 'el que opera, cambia (y borra un cluster) sin ser de «anular»: ' + url + ' ' + JSON.stringify(opera.cuerpo));
    }
  }
  // La trampa que se esquivó: la misma baja como DELETE, o con «borrar» en la dirección, pediría anular.
  assert.equal(correr('DELETE', '/api/sg/precios/analisis/clusters/7', 20).paso, false);
  assert.equal(correr('POST', '/api/sg/precios/analisis/clusters/7/borrar', 20).paso, false);
});

// ── rápido ──────────────────────────────────────────────────────────────────────────
test('rápido: una temporada (14.000 renglones) comparando clusters, en menos de 1,5 s', () => {
  const f = [];
  for (let i = 0; i < 14000; i++) {
    const c = 'CLIENTE ' + (i % 60);
    const fecha = new Date(Date.UTC(2026, 6, 1 + (i % 150))).toISOString().slice(0, 10);
    f.push(R({ cliente: c, remito: 'R' + i, fecha, producto: 'P' + (i % 12), precio: 100 + (i % 37) }));
  }
  const clusters = [1, 2, 3, 4, 5].map((id) => ({ id, nombre: 'G' + id, claves: Array.from({ length: 15 }, (_, j) => 'CLIENTE ' + ((id * 9 + j) % 60)) }));
  const t0 = performance.now();
  const c = A.comparables(ctxCl(f, clusters));
  const ms = performance.now() - t0;
  assert.ok(c.size >= 5);
  assert.ok(ms < 1500, ms + ' ms');
});

// ── lo que pidieron las herramientas a la base (revisión V1166) ─────────────────────
test('los helpers que pidieron las herramientas: compartidosEntre, compartidos, todosElegidos y otrosTxt', () => {
  // Cluster 1 = {A, B, Z}, 2 = {B, C}, 3 = {B, D, Z}. Z no tiene remitos. Nadie queda sin cluster.
  //   · B está en los tres y tiene remitos: es EL compartido (compartidos = 1).
  //   · Z está en el 1 y en el 3, pero sin renglones en lo que se mira: no cuenta.
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B', 'Z'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] },
    { id: 3, nombre: 'Tres', claves: ['B', 'D', 'Z'] }];
  const ctx = ctxCl(CUATRO, clusters);
  assert.deepEqual(ctx.unidades, ['cl:1', 'cl:2', 'cl:3'], 'todos tienen cluster');
  assert.equal(ctx.compartidos, 1);
  assert.deepEqual([...ctx.compartidosEntre(['cl:1', 'cl:3'])], ['B'], 'Z se pisa pero no tiene remitos');
  assert.deepEqual([...ctx.compartidosEntre(['cl:1', 'cl:2', 'cl:3'])], ['B']);
  assert.deepEqual([...ctx.compartidosEntre(['cl:1'])], [], 'uno solo no comparte con nadie');
  assert.deepEqual([...ctx.compartidosEntre(['cl:1', 'cl:1'])], [], 'el mismo dos veces no es compartir');
  // Sin B en el 2 y el 3, nadie se comparte.
  const sinPisar = ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }]);
  assert.equal(sinPisar.compartidos, 0);
  assert.deepEqual([...sinPisar.compartidosEntre(['cl:1', 'cl:2', 'cl:sin'])], []);
  // De oficio están todos elegidos. Desde la V1168 también al sacar alguno: entran sólo los elegidos,
  // así que «elegido» no distingue a nadie de lo que se mira.
  assert.equal(ctx.todosElegidos, true);
  const uno = ctxCl(CUATRO, clusters, { clustersSel: ['1'] });
  assert.deepEqual(uno.unidades, ['cl:1']);
  assert.equal(uno.todosElegidos, true);
  assert.equal(ctxCl(CUATRO, clusters, { clustersSel: ['1', '2', '3'] }).todosElegidos, true);
  // Los compartidos se cuentan entre los clusters que se miran: B está en los tres, pero con sólo el 1
  // no se comparte con nadie; con el 1 y el 2, sí.
  assert.equal(uno.compartidos, 0);
  assert.equal(ctxCl(CUATRO, clusters, { clustersSel: ['1', '2'] }).compartidos, 1);
  // «Los otros» de la base, en las cinco situaciones.
  assert.equal(A.armarContexto(CUATRO).otrosTxt, 'los demás');
  assert.equal(A.armarContexto(CUATRO, { base: 'elegidos', seguidos: ['A', 'B'] }).otrosTxt, 'los otros elegidos');
  assert.equal(A.armarContexto(CUATRO, { base: 'c:2', clusters }).otrosTxt, 'los otros del cluster «Dos»');
  assert.equal(ctx.otrosTxt, 'los clientes de afuera del cluster');
  assert.equal(ctxCl(CUATRO, clusters, { base: 'elegidos', clustersSel: ['1'] }).otrosTxt, 'los clientes de los otros clusters elegidos');
  // Con clientes, nada de esto cambia nada: 0 compartidos, ningún «todos elegidos», nada compartido.
  const k = A.armarContexto(CUATRO, { clusters });
  assert.equal(k.compartidos, 0);
  assert.equal(k.todosElegidos, false);
  assert.deepEqual([...k.compartidosEntre(['A', 'B'])], []);
  // Y la mirada de a un cliente habla de clientes.
  const cc = ctxCl(CUATRO, clusters, { base: 'elegidos', clustersSel: ['1'] }).comoClientes();
  assert.equal(cc.otrosTxt, 'los otros clientes de los clusters elegidos');
  assert.equal(cc.compartidos, 0);
  assert.deepEqual([...cc.compartidosEntre(['A', 'B'])], []);
});

test('el nombre se compara con la ñ entera aunque venga como «n» + tilde suelta', () => {
  const db = base();
  db.cargar(CUATRO);
  assert.ok(CL.crearCluster(db, { nombre: 'Año' }).cluster);
  // «An\u0303o»: la misma palabra, con la tilde como letra aparte (así pega la Mac).
  assert.match(CL.crearCluster(db, { nombre: 'An\u0303o' }).error, /Ya hay un cluster que se llama «Año»/);
  const ano = CL.crearCluster(db, { nombre: 'Ano' });
  assert.ok(ano.cluster, 'y «Ano» sigue siendo otro nombre');
  assert.equal(CL.limpiarNombre('An\u0303o'), 'Año', 'se guarda con la ñ de una pieza');
  assert.match(CL.renombrarCluster(db, ano.cluster.id, 'An\u0303o').error, /Ya hay/);
});

test('un cluster no se puede llamar «Sin cluster», ni tener un nombre hecho de caracteres invisibles', () => {
  const db = base();
  db.cargar(CUATRO);
  // «Sin cluster» es la unidad de los clientes sin cluster: dos iguales en pantalla no se distinguen.
  for (const n of [A.SIN_CLUSTER_TXT, 'sin  CLUSTER', 'Sín cluster']) {
    assert.match(CL.crearCluster(db, { nombre: n }).error, /«Sin cluster» es el nombre de los clientes que no están en ningún cluster/, n);
  }
  const id = CL.crearCluster(db, { nombre: 'Súper' }).cluster.id;
  assert.match(CL.renombrarCluster(db, id, 'Sin cluster').error, /«Sin cluster» es el nombre/);
  assert.ok(CL.crearCluster(db, { nombre: 'Sin cluster 2' }).cluster, 'algo más largo sí');
  // Un espacio de ancho cero o una marca de dirección no son letras: solos, el nombre está vacío.
  assert.match(CL.crearCluster(db, { nombre: '\u200b\u200e' }).error, /Poné un nombre/);
  assert.equal(CL.crearCluster(db, { nombre: 'Ver\u200bdulerías' }).cluster.nombre, 'Verdulerías');
});

// ══ V1168: LA CASUALIDAD DE LA CARTERA CON CLUSTERS SACADOS ARRIBA ═════════════════════════
// Con clusters entran sólo los elegidos arriba, pero con «Contra: todos» cada uno se sigue comparando
// contra todos los clientes de afuera de él, también los de un cluster sacado: sacar uno no cambia
// contra quién se compara ninguno de los que quedan, y tampoco tiene que cambiarles el margen de
// error. Por eso la casualidad de la cartera (el piso del margen) se mide con TODOS los clusters, con
// ctx.conTodas(): la misma mirada con todos los clusters como unidades. Con «Contra: sólo los clusters
// elegidos», sacar uno sí cambia contra quién se compara: ahí se mide con los elegidos.
//   Dos semanas de DAMASCO, 10 bultos cada uno. Súper = {A, B} y Mayoristas = {C, D} pagan 100 las dos
//   semanas; Verdulerías = {E, F} paga 120 la primera y 80 la segunda.
//   Contra todos, cada cluster contra los clientes de afuera: Súper contra C, D, E y F, 110 y 90 →
//   log(100 / 110) = −0,095 y log(100 / 90) = +0,105 (Mayoristas, igual); Verdulerías contra A, B, C y
//   D, 100 las dos → log 1,2 = +0,182 y log 0,8 = −0,223. El vaivén de los tres: 0,202. El de los
//   clientes, cada uno contra los otros cinco (A contra 108 y 92, E contra 104 y 96): 0,162. La
//   casualidad es la mayor de las dos: 0,202.
//   Sacando Verdulerías arriba, la misma: 0,202. Medida sólo con Súper y Mayoristas daba 0,142, y con el
//   piso de los clientes 0,162: el margen de los que quedan se angostaba por sacar a otro.
//   Con «Contra: sólo los clusters elegidos» (Súper y Mayoristas), la base son A, B, C y D, que pagan
//   100 las dos semanas: entre ellos no hay vaivén (0), y E y F no entran en la cuenta.
const VAIVEN = [];
for (const [k, ps] of Object.entries({ A: [100, 100], B: [100, 100], C: [100, 100], D: [100, 100], E: [120, 80], F: [120, 80] })) {
  ['2026-11-03', '2026-11-10'].forEach((fecha, i) => VAIVEN.push(R({ cliente: k, fecha, remito: k + i, precio: ps[i] })));
}
const CL_VAIVEN = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Mayoristas', claves: ['C', 'D'] },
  { id: 3, nombre: 'Verdulerías', claves: ['E', 'F'] }];

test('V1168: con «Contra: todos» y clusters sacados, la casualidad de la cartera es la de todos los clusters; con «sólo los elegidos», la de los elegidos', () => {
  const todos = ctxCl(VAIVEN, CL_VAIVEN);
  const dTodos = A.comparables(todos).dispersion;
  cerca(dTodos.celdas, 0.202, 1e-3);
  cerca(dTodos.deClientes.celdas, 0.162, 1e-3);
  assert.equal(dTodos.celdas, dTodos.deUnidades.celdas, 'manda la de los clusters');
  // Sacando Verdulerías: la misma, la de los tres.
  const sin3 = ctxCl(VAIVEN, CL_VAIVEN, { clustersSel: ['1', '2'] });
  assert.deepEqual(sin3.unidades, ['cl:1', 'cl:2']);
  assert.deepEqual(sin3.sacados, ['cl:3']);
  assert.deepEqual(A.comparables(sin3).dispersion, dTodos);
  // Los datos sirven para esto: medida sólo con los que se ven, daba otra.
  const soloLosQueSeVen = A.pisoDeClientes(A.dispersion([...A.comparables(sin3).values()].map((o) => o.celdas)),
    A.comparables(sin3.comoClientes()).dispersion);
  cerca(soloLosQueSeVen.deUnidades.celdas, 0.142, 1e-3);
  cerca(soloLosQueSeVen.celdas, 0.162, 1e-3);
  // Con «Contra: sólo los clusters elegidos», la de los elegidos: entre A, B, C y D no hay vaivén.
  const el = ctxCl(VAIVEN, CL_VAIVEN, { clustersSel: ['1', '2'], base: 'elegidos' });
  assert.deepEqual(el.sacados, ['cl:3']);
  const cero = { celdas: 0, ventanas: 0 };
  assert.deepEqual(A.comparables(el).dispersion, { ...cero, deUnidades: cero, deClientes: cero });

  // ctx.conTodas(): la misma mirada, con TODOS los clusters como unidades. Con clientes, o sin nada
  // sacado arriba, es el mismo ctx.
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const k = A.armarContexto(CUATRO, { clusters, clustersSel: ['1'] });
  assert.equal(k.conTodas(), k, 'con clientes');
  for (const sel of [undefined, ['1', '2', 'sin']]) {
    const c = ctxCl(CUATRO, clusters, { clustersSel: sel });
    assert.deepEqual(c.sacados, []);
    assert.equal(c.conTodas(), c, 'sin nada sacado');
  }
  // CUATRO con Uno = {A, B} y Dos = {B, C}; D no está en ninguno. Arriba, sólo Uno: Dos y «Sin cluster»
  // quedan sacados. conTodas() trae todas las unidades, los clusters en su orden y «Sin cluster» al
  // final; cada cliente suma a todos sus clusters (B, a los dos), y el que no está en ninguno, a «Sin
  // cluster». Lo elegido sigue siendo lo de arriba (Uno), y no queda nada sacado.
  const uno = ctxCl(CUATRO, clusters, { clustersSel: ['1'] });
  assert.deepEqual(uno.unidades, ['cl:1']);
  assert.deepEqual(uno.sacados, ['cl:2', 'cl:sin']);
  const ct = uno.conTodas();
  assert.notEqual(ct, uno);
  assert.equal(uno.conTodas(), ct, 'se arma una sola vez');
  assert.equal(ct.conTodas(), ct);
  assert.deepEqual(ct.unidades, ['cl:1', 'cl:2', 'cl:sin']);
  assert.deepEqual(ct.seguidos, ['cl:1']);
  assert.deepEqual(ct.unidades.map((u) => [ct.esSeguido(u), ct.esElegido(u)]), [[true, true], [false, false], [false, false]]);
  assert.deepEqual(ct.sacados, []);
  assert.equal(ct.avisoBase, '');
  assert.equal(ct.todosElegidos, false);
  assert.equal(ct.compartidos, 1, 'B está en los dos');
  assert.deepEqual(['A', 'B', 'C', 'D'].map((x) => ct.unidadesDe(x)), [['cl:1'], ['cl:1', 'cl:2'], ['cl:2'], ['cl:sin']]);
  assert.deepEqual(['A', 'B', 'C', 'D'].map((x) => ct.enUnidad(x)), [true, true, true, true]);
  // En la mirada de arriba, C y D no son de nada de lo que se mira.
  assert.deepEqual(['A', 'B', 'C', 'D'].map((x) => uno.unidadesDe(x)), [['cl:1'], ['cl:1'], [], []]);
  assert.deepEqual(['A', 'B', 'C', 'D'].map((x) => uno.enUnidad(x)), [true, true, false, false]);
  // Con su propio _cache: lo guardado en ctx es de las unidades elegidas.
  assert.notEqual(ct._cache, uno._cache);
  assert.deepEqual([...A.comparables(ct).keys()], ['cl:1', 'cl:2', 'cl:sin']);
  assert.deepEqual([...A.comparables(uno).keys()], ['cl:1']);
  // Uno, contra los mismos clientes en las dos (C y D, a 90): 2.200 / 1.800 = 122,2.
  cerca(A.comparables(ct).get('cl:1').indice, 2200 / 1800 * 100);
  cerca(A.comparables(uno).get('cl:1').indice, 2200 / 1800 * 100);
  // «Sin cluster» va sólo si hay clientes sin cluster.
  const sinSueltos = ctxCl(CUATRO, [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C', 'D'] }], { clustersSel: ['1'] });
  assert.deepEqual(sinSueltos.conTodas().unidades, ['cl:1', 'cl:2']);
});

// ══ V1168: LA CABEZA Y EL AVISO DE LA BASE ═════════════════════════════════════════════════
// La ficha de un cluster se abre aunque arriba no esté elegido: correrHerramienta lo suma a lo que se
// mira (opc.incluir) para poder armarla, y entonces está en ctx.unidades y ctx.esSeguido lo cuenta.
// Pero no está elegido (ctx.esElegido): en la cabeza, que es lo que la pantalla marca arriba, va con
// elegido false. Y con «Contra: sólo los clusters elegidos» y algo sacado arriba, el aviso de la base
// (ctx.avisoBase, que el catálogo pone primero en las herramientas que usan la base) termina en «no
// entra en la comparación» (antes decía «no entra en ninguna cuenta»).
//   CUATRO, con Uno = {A, B} y Dos = {C}; D no está en ninguno. Arriba, sólo Uno.
test('V1168: la cabeza marca como elegidos sólo los clusters elegidos arriba, no el que se suma para abrir su ficha; y el aviso de la base dice que el que no está en ninguno no entra en la comparación', () => {
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }];
  const UNO = { clave: 'cl:1', nombre: 'Uno', clientes: 2, elegido: true };
  const unidades = (id, pedido) => CAT.correrHerramienta(id, CUATRO, { unidad: 'clusters', ...pedido }, { clusters }).unidades;
  for (const base of ['todos', 'elegidos']) {
    // La ficha de Dos, que no está elegido: se suma para abrirla, sin marcar.
    assert.deepEqual(unidades('ficha', { clustersSel: ['1'], cliente: 'cl:2', base }),
      [UNO, { clave: 'cl:2', nombre: 'Dos', clientes: 1, elegido: false }], base);
    // La de Uno, que sí lo está: ella sola, marcada.
    assert.deepEqual(unidades('ficha', { clustersSel: ['1'], cliente: 'cl:1', base }), [UNO], base);
    // Otra herramienta no suma a nadie por el cliente del pedido.
    assert.deepEqual(unidades('indice', { clustersSel: ['1'], cliente: 'cl:2', base }), [UNO], base);
  }
  // El aviso de la base, con «Contra: sólo los clusters elegidos» y algo sacado arriba. En la ficha de
  // Dos que pide el panel, «Sin cluster» (D) queda sacado; eligiendo Uno y Dos, también.
  const AVISO = 'Se compara **sólo entre los clusters elegidos**: cada uno contra los clientes de los otros clusters elegidos. Un cliente que no está en ninguno de los elegidos no entra en la comparación.';
  const ficha = ctxCl(CUATRO, clusters, { clustersSel: ['1'], base: 'elegidos', incluir: 'cl:2' });
  assert.deepEqual(ficha.sacados, ['cl:sin']);
  assert.equal(ficha.avisoBase, AVISO);
  const ctx = ctxCl(CUATRO, clusters, { clustersSel: ['1', '2'], base: 'elegidos' });
  assert.deepEqual(ctx.sacados, ['cl:sin']);
  assert.equal(ctx.avisoBase, AVISO);
  // Sin nada sacado, o contra todos, no hay aviso.
  assert.equal(ctxCl(CUATRO, clusters, { base: 'elegidos' }).avisoBase, '');
  assert.equal(ctxCl(CUATRO, clusters, { clustersSel: ['1', '2'] }).avisoBase, '');
  // En pantalla: el catálogo lo pone primero, una sola vez, en las que usan la base.
  const r = CAT.correrHerramienta('indice', CUATRO, { unidad: 'clusters', clustersSel: ['1', '2'], base: 'elegidos' }, { clusters });
  assert.equal(r.avisos[0], AVISO);
  assert.equal(r.avisos.filter((a) => /sólo entre los clusters elegidos/.test(a)).length, 1, r.avisos.join(' | '));
  assert.ok(!r.avisos.some((a) => /ninguna cuenta/.test(a)), r.avisos.join(' | '));
});
