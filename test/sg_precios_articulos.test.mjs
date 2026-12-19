// ══ COMPARADOR · LOS ARTÍCULOS DE INTERÉS (V1167) ═════════════════════════════════
//
// Pablo, 12/12/2026: «ASÍ COMO TENGO CLUSTERS PARA LOS CLIENTES QUIERO "ARTÍCULOS DE INTERÉS"
// PARA METER LOS PRODUCTOS A COMPARAR CON LA MISMA LÓGICA QUE PARA LOS CLUSTERS».
//
// Lo que se clava, con números hechos a mano:
//   · con un grupo elegido, el análisis mira SÓLO los renglones de sus productos, como si los
//     demás no existieran; las listas de familias y productos traen sólo las del grupo;
//   · un producto puede estar en dos grupos; un grupo borrado (o que no existe) no filtra y avisa;
//   · TODAS las herramientas, la ficha incluida, dicen qué grupo se miró;
//   · el guardado (sg_precios_articulos.js) con las reglas de nombre de los clusters, el tope de
//     grupos y el producto que tiene que estar en lo cargado; el borrado suave;
//   · las formas de respuesta de la API y el nivel que pide cada dirección (exigirNivel de verdad);
//     y las seis direcciones corridas por el archivo de la ruta, con un Express de mentira;
//   · que el producto guardado es el MISMO texto con que lo leen el mapa (/datos) y el análisis,
//     también con acentos descompuestos, letras invisibles y minúsculas;
//   · un cuerpo armado a mano (revisión del 12/12/2026): un nombre o un producto que no son texto no
//     se guardan, un producto de diez mil letras no vuelve entero en el aviso, miles repetidos entran
//     una vez cada uno;
//   · y la velocidad: con 14.000 renglones sigue siendo rápido, y el análisis lee de la base sólo lo
//     que mira (sin grupo, ni los grupos; con uno, ése y los renglones de sus productos), dando lo
//     mismo, herramienta por herramienta, que si sólo existieran esos renglones.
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
const AR = await imp('src/servicios/sg_precios_articulos.js');
const SG = await imp('src/servicios/sg_precios.js');

// Un renglón del informe: 10 bultos de PALTA HASS la semana del 2/11, a 100 salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'PALTA',
    producto: 'HASS', envase: 'CAJA 10 KG', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const P = (familia, producto) => ({ familia, producto });
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);

// La misma semana, diez bultos cada renglón. A y B compran palta y mango; C, sólo damasco.
//   PALTA HASS:  A 110, B 100   ·   PALTA UNIDAD: A 12, B 10   ·   PALTA CAJA 10: A 50, B 100
//   MANGO TOMMY: A 30,  B 30    ·   DAMASCO CAJA 5: C 100
const FILAS = [
  R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
  R({ cliente: 'A', producto: 'UNIDAD', precio: 12 }), R({ cliente: 'B', producto: 'UNIDAD', precio: 10 }),
  R({ cliente: 'A', producto: 'CAJA 10', precio: 50 }), R({ cliente: 'B', producto: 'CAJA 10', precio: 100 }),
  R({ cliente: 'A', familia: 'MANGO', producto: 'TOMMY', precio: 30 }), R({ cliente: 'B', familia: 'MANGO', producto: 'TOMMY', precio: 30 }),
  R({ cliente: 'C', familia: 'DAMASCO', producto: 'CAJA 5', envase: 'CAJA 5 KG', precio: 100 }),
];
// «Paltas» = HASS y UNIDAD; «Exportación» = HASS y TOMMY: la HASS está en los dos.
const PALTAS = { id: 1, nombre: 'Paltas', productos: [P('PALTA', 'HASS'), P('PALTA', 'UNIDAD')] };
const EXPO = { id: 2, nombre: 'Exportación', productos: [P('PALTA', 'HASS'), P('MANGO', 'TOMMY')] };
const ARTS = [PALTAS, EXPO];
const ctxArt = (articulo, opc = {}) => A.armarContexto(FILAS, { articulos: ARTS, articulo, ...opc });
const delGrupo = (g) => (r) => g.productos.some((p) => p.familia === r.familia && p.producto === r.producto);
const INFO_PALTAS = { id: 1, nombre: 'Paltas', productos: 2, conRemitos: 2 };

// ── el filtro del análisis ──────────────────────────────────────────────────────────
test('con un grupo, el análisis mira sólo sus productos: lo de afuera no entra, como si no existiera', () => {
  // Sin grupo, A: (1.100 + 120 + 500 + 300) / (1.000 + 100 + 1.000 + 300) = 2.020 / 2.400 = 84,2.
  // Con «Paltas» (HASS y UNIDAD): (1.100 + 120) / (1.000 + 100) = 1.220 / 1.100 = 110,9; y B, al
  // revés, 1.100 / 1.220 = 90,2. La CAJA 10, donde A paga la mitad, ya no cuenta.
  // Con «Exportación» (HASS y TOMMY): (1.100 + 300) / (1.000 + 300) = 1.400 / 1.300 = 107,7.
  cerca(A.comparables(A.armarContexto(FILAS)).get('A').indice, 2020 / 2400 * 100);
  const ctx = ctxArt('1');
  assert.equal(ctx.filas.length, 4);
  assert.ok(ctx.filas.every((r) => r.familia === 'PALTA' && ['HASS', 'UNIDAD'].includes(r.producto)));
  const c = A.comparables(ctx);
  cerca(c.get('A').indice, 1220 / 1100 * 100);
  cerca(c.get('A').brecha, 120);
  cerca(c.get('B').indice, 1100 / 1220 * 100);
  assert.equal(c.has('C'), false, 'C no compró nada del grupo');
  cerca(A.comparables(ctxArt('2')).get('A').indice, 1400 / 1300 * 100);
  // Exactamente lo mismo que si sólo existieran esos renglones.
  const solo = A.armarContexto(FILAS.filter(delGrupo(PALTAS)));
  assert.deepEqual([...c.entries()], [...A.comparables(solo).entries()]);
  assert.deepEqual(c.dispersion, A.comparables(solo).dispersion);
  assert.deepEqual(ctx.seguidos, solo.seguidos);
});

test('las listas de familias y productos traen sólo las del grupo, con sus bultos; un producto puede estar en dos grupos', () => {
  assert.deepEqual(A.armarContexto(FILAS).familias, [{ v: 'PALTA', n: 60 }, { v: 'MANGO', n: 20 }, { v: 'DAMASCO', n: 10 }]);
  assert.deepEqual(ctxArt('1').familias, [{ v: 'PALTA', n: 40 }], 'la CAJA 10 no está en «Paltas»: sus 20 bultos no cuentan');
  assert.deepEqual(A.armarContexto(FILAS, { familia: 'PALTA' }).productos.map((p) => p.v), ['CAJA 10', 'HASS', 'UNIDAD']);
  assert.deepEqual(ctxArt('1', { familia: 'PALTA' }).productos, [{ v: 'HASS', n: 20 }, { v: 'UNIDAD', n: 20 }]);
  // La HASS está en los dos: mirando «Exportación» también aparece (empate de bultos: por nombre).
  assert.deepEqual(ctxArt('2').familias, [{ v: 'MANGO', n: 20 }, { v: 'PALTA', n: 20 }]);
  assert.deepEqual(ctxArt('2', { familia: 'PALTA' }).productos, [{ v: 'HASS', n: 20 }]);
  // La familia elegida sigue filtrando adentro del grupo, como siempre.
  assert.deepEqual(ctxArt('2', { familia: 'MANGO' }).filas.map((r) => r.clave + ' ' + r.producto), ['A TOMMY', 'B TOMMY']);
});

test('qué se mira: el grupo, cuántos productos tiene y cuántos tienen remitos en lo que se mira', () => {
  assert.deepEqual(ctxArt('1').articulo, INFO_PALTAS);
  assert.equal(ctxArt('1').articuloNoExiste, false);
  assert.equal(ctxArt(1).articulo.id, 1, 'el id puede venir como número');
  assert.equal(ctxArt('1', { familia: 'PALTA', producto: 'HASS' }).articulo.conRemitos, 1, 'con un producto elegido, uno');
  assert.deepEqual(ctxArt('1', { ocultos: ['f|PALTA|UNIDAD'] }).articulo, { ...INFO_PALTAS, conRemitos: 1 }, 'lo escondido no entra');
  assert.equal(ctxArt('1', { hasta: '2026-11-01' }).articulo.conRemitos, 0, 'antes de la primera fecha, ninguno');
  // Un producto del grupo sin remitos cuenta en el grupo, no en lo que se mira.
  const con3 = A.armarContexto(FILAS, { articulos: [{ ...PALTAS, productos: PALTAS.productos.concat([P('PALTA', 'FUERTE')]) }], articulo: '1' });
  assert.deepEqual(con3.articulo, { ...INFO_PALTAS, productos: 3 });
  // Sin grupo elegido: nada que decir, y todo entra.
  const sin = A.armarContexto(FILAS, { articulos: ARTS });
  assert.equal(sin.articulo, null);
  assert.equal(sin.articuloNoExiste, false);
  assert.equal(sin.filas.length, FILAS.length);
});

test('un grupo que no existe (lo borró otro) no filtra nada y lo avisa; sin elegir ninguno, nada cambia', () => {
  for (const id of ['9', 'abc', '0', '-1', ' ']) {
    const c = ctxArt(id);
    assert.equal(c.articulo, null, id);
    assert.equal(c.articuloNoExiste, id.trim() !== '', id);
    assert.equal(c.filas.length, FILAS.length, id);
  }
  assert.equal(A.armarContexto(FILAS, { articulo: '1' }).articuloNoExiste, true, 'sin grupos guardados, tampoco existe');
  // Pasar los grupos sin elegir ninguno no cambia ni un número.
  for (const opc of [{}, { base: 'elegidos', seguidos: ['A', 'B'] }, { familia: 'PALTA' }, { momento: 'mes' }]) {
    const a = A.comparables(A.armarContexto(FILAS, opc));
    const b = A.comparables(A.armarContexto(FILAS, { ...opc, articulos: ARTS, articulo: '' }));
    assert.deepEqual([...b.entries()], [...a.entries()]);
    assert.deepEqual(b.dispersion, a.dispersion);
  }
});

test('con clusters y un grupo: lo de cada cluster son sólo los productos del grupo, y «Sin cluster» aparece si compró algo de él', () => {
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }];
  const sin = A.armarContexto(FILAS, { unidad: 'clusters', clusters });
  assert.deepEqual(sin.unidades, ['cl:1', 'cl:sin'], 'C no está en ningún cluster');
  assert.equal(A.porUnidad(sin).get('cl:1').q, 80);
  const con = A.armarContexto(FILAS, { unidad: 'clusters', clusters, articulos: ARTS, articulo: '1' });
  assert.deepEqual(con.unidades, ['cl:1'], 'C no compró nada de «Paltas»: como si no estuviera');
  assert.equal(A.porUnidad(con).get('cl:1').q, 40, 'la HASS y la UNIDAD de A y B');
  // Y comparando clientes adentro de un cluster (base 'c:1'), lo mismo: A contra B por las paltas.
  const dentro = A.comparables(A.armarContexto(FILAS, { base: 'c:1', clusters, articulos: ARTS, articulo: '1' }));
  cerca(dentro.get('A').indice, 1220 / 1100 * 100);
  assert.equal(dentro.has('C'), false);
});

// ── por el catálogo: todas las herramientas ─────────────────────────────────────────
test('por el catálogo: la matriz con un grupo es la matriz de sus productos, y dice qué grupo se miró', () => {
  const a = CAT.correrHerramienta('matriz', FILAS, { articulo: '1' }, { articulos: ARTS });
  const b = CAT.correrHerramienta('matriz', FILAS.filter(delGrupo(PALTAS)));
  assert.ok(a.svg.startsWith('<svg'));
  assert.equal(a.svg, b.svg);
  assert.equal(a.tabla, b.tabla);
  assert.deepEqual(a.articulo, INFO_PALTAS);
  assert.equal(a.articuloNoExiste, false);
  assert.deepEqual(a.familias, [{ v: 'PALTA', n: 40 }]);
  assert.equal(b.articulo, null);
  assert.equal(b.articuloNoExiste, false);
  const n = CAT.correrHerramienta('matriz', FILAS, { articulo: '9' }, { articulos: ARTS });
  assert.equal(n.articulo, null);
  assert.equal(n.articuloNoExiste, true);
  assert.equal(n.svg, CAT.correrHerramienta('matriz', FILAS).svg, 'un grupo que no existe no filtra');
});

test('TODAS las herramientas (la ficha también) dicen qué grupo se miró, aunque no corran', () => {
  assert.equal(CAT.HERRAMIENTAS.length, 23);
  assert.ok(CAT.HERRAMIENTAS.some((h) => h.id === 'ficha'));
  for (const h of CAT.HERRAMIENTAS) {
    const r = CAT.correrHerramienta(h.id, FILAS, { articulo: '1', cliente: 'A' }, { articulos: ARTS });
    assert.deepEqual(r.articulo, INFO_PALTAS, h.id);
    assert.equal(r.articuloNoExiste, false, h.id);
    assert.deepEqual(r.familias, [{ v: 'PALTA', n: 40 }], h.id);
    const x = CAT.correrHerramienta(h.id, FILAS, { articulo: '9', cliente: 'A' }, { articulos: ARTS });
    assert.equal(x.articulo, null, h.id);
    assert.equal(x.articuloNoExiste, true, h.id);
    const s = CAT.correrHerramienta(h.id, FILAS, { cliente: 'A' });
    assert.equal(s.articulo, null, h.id);
    assert.equal(s.articuloNoExiste, false, h.id);
  }
  // También la salida que no corre nada: clusters pedidos a una que no los sabe, o sin clusters armados.
  const pend = CAT.catalogo().herramientas.find((h) => !h.unidades.includes('clusters'));
  const r = CAT.correrHerramienta(pend.id, FILAS, { unidad: 'clusters', articulo: '1' },
    { articulos: ARTS, clusters: [{ id: 1, nombre: 'Súper', claves: ['A'] }] });
  assert.equal(r.sinClusters, 'no-sabe');
  assert.deepEqual(r.articulo, INFO_PALTAS);
  const z = CAT.correrHerramienta('matriz', FILAS, { unidad: 'clusters', articulo: '1' }, { articulos: ARTS, clusters: [] });
  assert.equal(z.sinClusters, 'ninguno');
  assert.deepEqual(z.articulo, INFO_PALTAS);
});

// ── la base en memoria ──────────────────────────────────────────────────────────────
function base() {
  const db = new DatabaseSync(':memory:');
  const RUTA = leer('src/rutas/sg_precios.js');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion,
    familia, producto, envase, cantidad, precio, total) VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.cargar = (filas) => {
    for (const r of filas) {
      ins.run(r.cliente, r.clave, r.remito, r.fecha, r.partida ?? null, r.descripcion || (r.familia + ' ' + r.producto),
        r.familia, r.producto, r.envase ?? null, r.cantidad, r.precio, r.total);
    }
  };
  return db;
}

test('el pedido lleva &articulo=<id>, y el análisis lee los grupos guardados (la ficha también)', () => {
  assert.equal(CONS.leerPedido({ articulo: ' 7 ' }).articulo, '7');
  assert.equal(CONS.leerPedido({}).articulo, '');
  const db = base();
  db.cargar(FILAS);
  const id = AR.crearArticulo(db, { nombre: 'Paltas', productos: PALTAS.productos }).articulo.id;
  const info = { ...INFO_PALTAS, id };
  let r = CONS.atenderAnalisis(db, { h: 'matriz', articulo: String(id) }, null);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.articulo, info);
  assert.equal(r.body.data.articuloNoExiste, false);
  assert.deepEqual(r.body.data.familias, [{ v: 'PALTA', n: 40 }]);
  r = CONS.atenderAnalisis(db, { h: 'matriz', articulo: String(id), familia: 'PALTA' }, null);
  assert.deepEqual(r.body.data.productos.map((p) => p.v), ['HASS', 'UNIDAD']);
  // La ficha de un cliente mira lo mismo.
  const f = CONS.atenderAnalisis(db, { h: 'ficha', cliente: 'A', articulo: String(id) }, null);
  assert.equal(f.status, 200);
  assert.deepEqual(f.body.data.articulo, info);
  assert.equal(f.body.data.svg, CONS.atenderAnalisis(db, { h: 'ficha', cliente: 'A', articulo: String(id) }, null).body.data.svg);
  assert.notEqual(f.body.data.svg, CONS.atenderAnalisis(db, { h: 'ficha', cliente: 'A' }, null).body.data.svg, 'sin el grupo, la ficha es otra');
  // Sin grupo: todo, y nada que decir.
  r = CONS.atenderAnalisis(db, { h: 'matriz' }, null);
  assert.equal(r.body.data.articulo, null);
  assert.equal(r.body.data.articuloNoExiste, false);
  assert.equal(r.body.data.familias.length, 3);
  // Lo borró otro: no filtra, y lo avisa para que la pantalla vuelva a «Todos los productos».
  AR.borrarArticulo(db, id);
  r = CONS.atenderAnalisis(db, { h: 'matriz', articulo: String(id) }, null);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.articulo, null);
  assert.equal(r.body.data.articuloNoExiste, true);
  assert.equal(r.body.data.familias.length, 3);
});

// Una base que anota cuántos renglones devolvió cada lectura, por la tabla de su primer FROM.
function espiar(db) {
  const leido = new Map();
  const anotar = (sql, n) => {
    const t = /\bFROM\s+(\w+)/i.exec(sql);
    leido.set(t ? t[1] : '?', (leido.get(t ? t[1] : '?') || 0) + n);
  };
  return {
    leido,
    exec: (s) => db.exec(s),
    prepare(sql) {
      const st = db.prepare(sql);
      return {
        all: (...a) => { const r = st.all(...a); anotar(sql, r.length); return r; },
        get: (...a) => { const r = st.get(...a); anotar(sql, r ? 1 : 0); return r; },
        run: (...a) => st.run(...a),
      };
    },
  };
}

// Revisión del 12/12/2026, la velocidad: el análisis leía los cincuenta grupos con todos sus
// productos en cada pregunta (aunque no se mirara ninguno), y mirando un grupo chico leía y armaba
// la temporada entera para tirar casi todo.
test('el análisis lee de la base sólo lo que mira: sin grupo, ni los grupos; con uno, ése y los renglones de sus productos', () => {
  const db = base();
  db.cargar(FILAS);
  const id = AR.crearArticulo(db, { nombre: 'Paltas', productos: PALTAS.productos }).articulo.id;
  const todos = AR.productosParaArticulos(db).map((p) => P(p.familia, p.producto));
  AR.crearArticulo(db, { nombre: 'Todo', productos: todos });
  AR.crearArticulo(db, { nombre: 'Todo otra vez', productos: todos });
  // Sin grupo: los nueve renglones, y de los grupos, nada.
  let e = espiar(db);
  let r = CONS.atenderAnalisis(e, { h: 'matriz' }, null);
  assert.equal(r.status, 200);
  assert.equal(e.leido.get('sg_precios_remitos'), FILAS.length);
  assert.equal(e.leido.has('sg_precios_articulos'), false);
  assert.equal(e.leido.has('sg_precios_articulo_productos'), false);
  // Con «Paltas»: el grupo, sus dos productos (no los diez de los otros dos grupos) y sus cuatro renglones.
  e = espiar(db);
  r = CONS.atenderAnalisis(e, { h: 'matriz', articulo: String(id) }, null);
  assert.deepEqual(r.body.data.articulo, { ...INFO_PALTAS, id });
  assert.deepEqual([e.leido.get('sg_precios_articulos'), e.leido.get('sg_precios_articulo_productos'), e.leido.get('sg_precios_remitos')], [1, 2, 4]);
  assert.deepEqual(CONS.leerFilas(db, { articulo: id }).map((x) => x.clave + ' ' + x.producto), ['A HASS', 'B HASS', 'A UNIDAD', 'B UNIDAD']);
  // La ruta y armarContexto leen el pedido con UNA regla: nunca un análisis filtrado que diga que el
  // grupo no existe, ni uno entero que diga que lo miró.
  for (const x of ['0' + id, ' ' + id + ' ', id + 'e0', '0x' + id, '+' + id, id + '.0', id + ',' + id, '-' + id]) {
    e = espiar(db);
    const d = CONS.atenderAnalisis(e, { h: 'matriz', articulo: x }, null).body.data;
    const filtrado = e.leido.get('sg_precios_remitos') === 4;
    assert.equal(d.articulo !== null, filtrado, JSON.stringify(x));
    assert.equal(d.articuloNoExiste, !filtrado, JSON.stringify(x));
    assert.equal(d.familias.length, filtrado ? 1 : 3, JSON.stringify(x));
  }
  // Borrado: no filtra (los nueve renglones), no lee sus productos, y lo dice.
  AR.borrarArticulo(db, id);
  e = espiar(db);
  r = CONS.atenderAnalisis(e, { h: 'matriz', articulo: String(id) }, null);
  assert.equal(r.body.data.articuloNoExiste, true);
  assert.equal(e.leido.get('sg_precios_remitos'), FILAS.length);
  assert.equal(e.leido.has('sg_precios_articulo_productos'), false);
});

test('con un grupo, cada herramienta da lo mismo que si en la base hubiera sólo los renglones de sus productos', () => {
  const todo = base();
  todo.cargar(FILAS);
  const id = AR.crearArticulo(todo, { nombre: 'Paltas', productos: PALTAS.productos }).articulo.id;
  AR.crearArticulo(todo, { nombre: 'Exportación', productos: EXPO.productos });
  const borrado = AR.crearArticulo(todo, { nombre: 'Viejo', productos: EXPO.productos }).articulo.id;
  AR.borrarArticulo(todo, borrado);
  const solo = base();
  solo.cargar(FILAS.filter(delGrupo(PALTAS)));
  const sinGrupo = ({ articulo, articuloNoExiste, ...resto }) => resto;
  for (const h of CAT.HERRAMIENTAS) {
    for (const extra of [{}, { momento: 'mes' }, { base: 'elegidos', clientes: 'A,B' }, { familia: 'PALTA', producto: 'HASS' }]) {
      const q = { h: h.id, cliente: 'A', ...extra };
      const a = CONS.atenderAnalisis(todo, { ...q, articulo: String(id) }, null);
      assert.equal(a.status, 200, h.id);
      assert.equal(a.body.data.articulo.id, id, h.id);
      assert.deepEqual(sinGrupo(a.body.data), sinGrupo(CONS.atenderAnalisis(solo, q, null).body.data), h.id + ' ' + JSON.stringify(extra));
      // Uno borrado no filtra: lo mismo que sin pedir ninguno, y lo dice.
      const b = CONS.atenderAnalisis(todo, { ...q, articulo: String(borrado) }, null).body.data;
      assert.equal(b.articuloNoExiste, true, h.id);
      assert.deepEqual(sinGrupo(b), sinGrupo(CONS.atenderAnalisis(todo, q, null).body.data), h.id + ' borrado');
    }
  }
});

// ── el guardado ─────────────────────────────────────────────────────────────────────
test('crear, renombrar, poner, sacar y borrar, con las reglas de nombre de los clusters', () => {
  const db = base();
  db.cargar(FILAS);
  assert.equal(AR.NOMBRE_MAX, CL.NOMBRE_MAX, 'la misma regla de largo que un cluster');
  assert.equal(AR.NOMBRE_MAX, 40);
  assert.match(AR.crearArticulo(db, { nombre: '   ' }).error, /Poné un nombre para el grupo/);
  assert.match(AR.crearArticulo(db, { nombre: '​‎' }).error, /Poné un nombre/, 'hecho de caracteres invisibles, está vacío');
  assert.match(AR.crearArticulo(db, { nombre: 'x'.repeat(41) }).error, /hasta 40 letras/);
  assert.ok(AR.crearArticulo(db, { nombre: 'y'.repeat(40) }).articulo, '40 letras entran');
  // Se crea ya con productos: sin repetir, sin espacios en las puntas, en orden de familia y producto.
  const s = AR.crearArticulo(db, { nombre: '  Limón   y palta ', productos: [P('PALTA', 'UNIDAD'), P(' PALTA ', 'HASS'), P('PALTA', 'UNIDAD'), null] }, 5);
  assert.deepEqual(s.articulo, { id: s.articulo.id, nombre: 'Limón y palta', orden: 2, productos: [P('PALTA', 'HASS'), P('PALTA', 'UNIDAD')] });
  assert.match(AR.crearArticulo(db, { nombre: 'LIMON Y PALTA' }).error, /Ya hay un grupo que se llama «Limón y palta»/, 'sin mayúsculas ni acentos');
  assert.ok(AR.crearArticulo(db, { nombre: 'Año' }).articulo);
  assert.ok(AR.crearArticulo(db, { nombre: 'Ano' }).articulo, 'la ñ es otra letra');
  assert.match(AR.crearArticulo(db, { nombre: 'Año' }).error, /Ya hay un grupo que se llama «Año»/, 'la ñ con la tilde suelta es la misma ñ');
  assert.equal(AR.crearArticulo(db, { nombre: 'Ver​des' }).articulo.nombre, 'Verdes');
  // Los nombres que la pantalla ya usa para «todos».
  for (const n of ['Todos los productos', 'TODOS LOS PRODUCTOS', 'todos  los grupos']) {
    assert.match(AR.crearArticulo(db, { nombre: n }).error, /ya es una opción de la pantalla/, n);
  }
  // El producto tiene que estar en lo cargado; si uno no está, no se crea nada.
  assert.match(AR.crearArticulo(db, { nombre: 'Otro', productos: [P('PALTA', 'HASS'), P('PALTA', 'FUERTE')] }).error,
    /No hay ningún producto «PALTA · FUERTE» en lo cargado/);
  assert.match(AR.crearArticulo(db, { nombre: 'Otro', productos: [{ familia: 'PALTA' }] }).error, /Falta el producto/);
  assert.equal(AR.leerArticulos(db).some((a) => a.nombre === 'Otro'), false, 'si falla, no queda nada a medias');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_articulo_productos').get().n, 2, 'ni un producto suelto');
  const id = s.articulo.id;
  // Renombrar: a su propio nombre con otras mayúsculas, sí; al de otro, al de la pantalla o uno que no existe, no.
  assert.deepEqual(AR.renombrarArticulo(db, id, 'LIMÓN Y PALTA'), { articulo: { id, nombre: 'LIMÓN Y PALTA' } });
  assert.match(AR.renombrarArticulo(db, id, 'año').error, /Ya hay un grupo que se llama «Año»/);
  assert.match(AR.renombrarArticulo(db, id, 'Todos los grupos').error, /ya es una opción/);
  assert.match(AR.renombrarArticulo(db, 999, 'X').error, /No existe ese grupo/);
  assert.equal(AR.renombrarArticulo(db, 999, 'X').noExiste, true);
  // Poner y sacar.
  assert.deepEqual(AR.ponerProducto(db, id, 'MANGO', 'TOMMY'), { articulo: { id, nombre: 'LIMÓN Y PALTA' }, familia: 'MANGO', producto: 'TOMMY', puesto: true });
  assert.equal(AR.ponerProducto(db, id, ' MANGO', 'TOMMY ').puesto, false, 'ya estaba: no es un error');
  assert.match(AR.ponerProducto(db, id, 'PALTA', 'FUERTE').error, /No hay ningún producto «PALTA · FUERTE» en lo cargado/);
  assert.match(AR.ponerProducto(db, id, 'HASS', 'PALTA').error, /«HASS · PALTA»/, 'la familia y el producto no se mezclan');
  assert.match(AR.ponerProducto(db, id, 'PALTA', ' ').error, /Falta el producto/);
  assert.equal(AR.sacarProducto(db, id, 'PALTA', 'UNIDAD').sacado, true);
  assert.equal(AR.sacarProducto(db, id, 'PALTA', 'UNIDAD').sacado, false);
  assert.equal(AR.sacarProducto(db, id, 'PALTA', 'YA NO ESTA').sacado, false, 'se puede sacar aunque no esté en lo cargado');
  assert.match(AR.sacarProducto(db, id, '', 'HASS').error, /Falta el producto/);
  assert.deepEqual(AR.leerArticulos(db).find((a) => a.id === id).productos, [P('MANGO', 'TOMMY'), P('PALTA', 'HASS')]);
  // Un producto puede estar en varios grupos.
  const ano = AR.leerArticulos(db).find((a) => a.nombre === 'Año').id;
  assert.equal(AR.ponerProducto(db, ano, 'PALTA', 'HASS').puesto, true);
  assert.deepEqual(AR.leerArticulos(db).filter((a) => a.productos.some((p) => p.producto === 'HASS')).map((a) => a.id), [id, ano]);
  // Se agregan al final del orden, y queda quién lo armó.
  assert.deepEqual(AR.leerArticulos(db).map((a) => [a.orden, a.nombre]), [[1, 'y'.repeat(40)], [2, 'LIMÓN Y PALTA'], [3, 'Año'], [4, 'Ano'], [5, 'Verdes']]);
  assert.equal(db.prepare('SELECT creado_por FROM sg_precios_articulos WHERE id = ?').get(id).creado_por, 5);
});

// Revisión del 12/12/2026: un cuerpo armado a mano no puede dejar guardado un grupo que no se pidió.
test('el nombre de un grupo llega como texto: un objeto, una lista o un sí/no no son un nombre', () => {
  const db = base();
  // Antes: {} quedaba guardado como «[object Object]», ['a','b'] como «a,b», true como «true», y un
  // objeto con su toString roto contestaba «Cannot convert object to primitive value».
  for (const nombre of [{}, ['Paltas'], ['a', 'b'], true, 123, { toString: 1 }, { nombre: 'Paltas' }]) {
    assert.equal(AR.crearArticulo(db, { nombre }).error, 'Poné un nombre para el grupo', JSON.stringify(nombre));
  }
  assert.deepEqual(AR.leerArticulos(db), [], 'no quedó ningún grupo con un nombre que nadie escribió');
  const id = AR.crearArticulo(db, { nombre: 'Paltas' }).articulo.id;
  for (const nombre of [{}, ['Otro'], false, 7]) {
    assert.equal(AR.renombrarArticulo(db, id, nombre).error, 'Poné un nombre para el grupo', JSON.stringify(nombre));
  }
  assert.equal(AR.leerArticulos(db)[0].nombre, 'Paltas');
  assert.deepEqual(CONS.atenderCrearArticulo(db, { nombre: { toString: 1 } }),
    { status: 400, body: { ok: false, error: 'Poné un nombre para el grupo' } });
  assert.equal(CONS.atenderRenombrarArticulo(db, id, { nombre: ['Otro'] }).status, 400);
});

test('un producto llega como { familia, producto } de texto: lo demás no se reconoce, y no se crea ni se cambia nada', () => {
  const db = base();
  db.cargar(FILAS);
  // Antes: unos productos que no venían en una lista, o un renglón que no era { familia, producto },
  // se salteaban callados y quedaba creado un grupo vacío; ['PALTA'] pasado a texto era «PALTA» y entraba.
  for (const productos of ['PALTA|HASS', { 0: P('PALTA', 'HASS') }, 5, true]) {
    assert.equal(AR.crearArticulo(db, { nombre: 'Paltas', productos }).error, AR.NO_SE_RECONOCE, JSON.stringify(productos));
  }
  for (const x of ['PALTA HASS', 7, ['PALTA', 'HASS'], { familia: ['PALTA'], producto: ['HASS'] }, { familia: 'PALTA', producto: 12 },
    { familia: { v: 'PALTA' }, producto: 'HASS' }, { familia: 'PALTA', producto: true }]) {
    assert.equal(AR.crearArticulo(db, { nombre: 'Paltas', productos: [P('PALTA', 'UNIDAD'), x] }).error, AR.NO_SE_RECONOCE, JSON.stringify(x));
  }
  assert.deepEqual(AR.leerArticulos(db), [], 'no se creó ninguno, ni vacío ni a medias');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_articulo_productos').get().n, 0);
  // Un renglón vacío no pide ningún producto: se saltea, como siempre.
  const id = AR.crearArticulo(db, { nombre: 'Paltas', productos: [null, {}, P('', ''), P('PALTA', 'HASS')] }).articulo.id;
  assert.deepEqual(AR.leerArticulos(db)[0].productos, [P('PALTA', 'HASS')]);
  // Poner y sacar: lo mismo. Una lista no pone ni saca la HASS.
  for (const [f, p] of [[['PALTA'], ['UNIDAD']], [{}, {}], [1, 2], ['PALTA', ['UNIDAD']], [true, 'UNIDAD'], [['PALTA'], ['HASS']]]) {
    assert.equal(AR.ponerProducto(db, id, f, p).error, AR.NO_SE_RECONOCE, 'poner ' + JSON.stringify([f, p]));
    assert.equal(AR.sacarProducto(db, id, f, p).error, AR.NO_SE_RECONOCE, 'sacar ' + JSON.stringify([f, p]));
  }
  assert.deepEqual(AR.leerArticulos(db)[0].productos, [P('PALTA', 'HASS')]);
  assert.equal(AR.ponerProducto(db, id, null, 'UNIDAD').error, 'Falta el producto', 'lo que no vino es que falta');
  // Por la API: 400, con el aviso para la pantalla.
  assert.deepEqual(CONS.atenderPonerProducto(db, id, { familia: ['PALTA'], producto: ['UNIDAD'] }),
    { status: 400, body: { ok: false, error: AR.NO_SE_RECONOCE } });
  assert.equal(CONS.atenderSacarProducto(db, id, { familia: 'PALTA', producto: { p: 'HASS' } }).status, 400);
  assert.equal(CONS.atenderCrearArticulo(db, { nombre: 'Otro', productos: 'PALTA|HASS' }).status, 400);
});

test('miles de productos en el cuerpo, repetidos y con espacios de más: cada uno entra una vez, y rápido', () => {
  const db = base();
  db.cargar(FILAS);
  const cinco = AR.productosParaArticulos(db).map((p) => P(p.familia, p.producto));
  const muchos = [];
  for (let i = 0; i < 40000; i++) {
    const p = cinco[i % 5];
    muchos.push(i % 2 ? p : P(' ' + p.familia, p.producto + '  '));
  }
  const t0 = performance.now();
  const r = CONS.atenderCrearArticulo(db, { nombre: 'Todos', productos: muchos }, null);
  const ms = performance.now() - t0;
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.articulo.productos.map((p) => p.familia + ' · ' + p.producto),
    ['DAMASCO · CAJA 5', 'MANGO · TOMMY', 'PALTA · CAJA 10', 'PALTA · HASS', 'PALTA · UNIDAD']);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_articulo_productos').get().n, 5);
  assert.ok(ms < 1500, ms + ' ms');
  // Y uno solo que no está en lo cargado, perdido entre los cuarenta mil: no se crea nada.
  muchos.splice(31234, 0, P('PALTA', 'FUERTE'));
  assert.match(CONS.atenderCrearArticulo(db, { nombre: 'Otro', productos: muchos }, null).body.error, /«PALTA · FUERTE»/);
  assert.equal(AR.leerArticulos(db).length, 1);
});

test('un producto de diez mil letras no vuelve entero en el aviso: cada parte, hasta 80 letras', () => {
  const db = base();
  db.cargar(FILAS);
  const largo = 'X'.repeat(10000);
  const id = AR.crearArticulo(db, { nombre: 'Paltas' }).articulo.id;
  // Antes el aviso devolvía las diez mil letras (y un pedido de 20 MB, los 20 MB).
  for (const r of [AR.ponerProducto(db, id, 'PALTA', largo), AR.ponerProducto(db, id, largo, 'HASS'),
    AR.crearArticulo(db, { nombre: 'Otro', productos: [P('PALTA', largo)] }),
    CONS.atenderPonerProducto(db, id, { familia: 'PALTA', producto: largo }).body]) {
    assert.match(r.error, /^No hay ningún producto «.+» en lo cargado$/);
    assert.ok(r.error.length < 2 * AR.TXT_AVISO_MAX + 60, r.error.length + ' letras');
    assert.match(r.error, /X{79}…/);
  }
  // Uno de un largo de verdad va entero; y una letra de dos mitades (😀) no se parte al cortar.
  assert.ok(AR.ponerProducto(db, id, 'PALTA', 'Y'.repeat(80)).error.includes('«PALTA · ' + 'Y'.repeat(80) + '»'));
  assert.ok(AR.ponerProducto(db, id, 'PALTA', '😀'.repeat(80)).error.includes('«PALTA · ' + '😀'.repeat(80) + '»'));
  const emoji = AR.ponerProducto(db, id, 'PALTA', '😀'.repeat(81)).error;
  assert.ok(emoji.includes('😀'.repeat(79) + '…»'), emoji);
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(emoji), false, 'sin una mitad suelta');
});

test('un grupo borrado: queda la fila con su fecha y sus productos anotados, no se lee más y libera el nombre', () => {
  const db = base();
  db.cargar(FILAS);
  const id = AR.crearArticulo(db, { nombre: 'Viejo', productos: PALTAS.productos }).articulo.id;
  assert.deepEqual(AR.borrarArticulo(db, id), { articulo: { id, nombre: 'Viejo' } });
  assert.match(AR.borrarArticulo(db, id).error, /No existe ese grupo/, 'dos veces, no');
  const fila = db.prepare('SELECT * FROM sg_precios_articulos WHERE id = ?').get(id);
  assert.ok(fila && fila.eliminado_en, 'baja lógica: la fila sigue, con eliminado_en');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_articulo_productos WHERE articulo_id = ?').get(id).n, 2, 'sus productos quedan anotados');
  assert.deepEqual(AR.leerArticulos(db), []);
  assert.match(AR.ponerProducto(db, id, 'MANGO', 'TOMMY').error, /No existe/);
  assert.match(AR.sacarProducto(db, id, 'PALTA', 'HASS').error, /No existe/);
  assert.match(AR.renombrarArticulo(db, id, 'Nuevo').error, /No existe/);
  const nuevo = AR.crearArticulo(db, { nombre: 'viejo' });
  assert.ok(nuevo.articulo, 'el nombre de un borrado se puede usar');
  assert.deepEqual(AR.leerArticulos(db).map((a) => [a.nombre, a.productos.length]), [['viejo', 0]], 'el nuevo no hereda los productos del borrado');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_remitos').get().n, FILAS.length, 'los remitos ni se enteran');
});

test('hasta GRUPOS_MAX grupos vivos; y ninguna función tira', () => {
  const db = base();
  assert.equal(AR.GRUPOS_MAX, 50);
  for (let i = 1; i <= 50; i++) assert.ok(AR.crearArticulo(db, { nombre: 'G' + i }).articulo);
  assert.match(AR.crearArticulo(db, { nombre: 'G51' }).error, /hasta 50 grupos/);
  AR.borrarArticulo(db, AR.leerArticulos(db)[0].id);
  assert.ok(AR.crearArticulo(db, { nombre: 'G51' }).articulo, 'borrando uno, entra otro');
  // Una base sin las tablas, o con lo que sea: { error }, nunca una excepción.
  const vacia = new DatabaseSync(':memory:');
  for (const r of [AR.leerArticulos(vacia), AR.productosParaArticulos(vacia), AR.crearArticulo(vacia, { nombre: 'X' }),
    AR.crearArticulo(vacia), AR.renombrarArticulo(vacia, 1, 'X'), AR.borrarArticulo(vacia, 1), AR.ponerProducto(vacia, 1, 'A', 'B'),
    AR.ponerProducto(vacia), AR.sacarProducto(vacia, 1, 'A', 'B'), AR.crearArticulo(db, { nombre: 'Z', productos: [P('A', 'B')] })]) {
    assert.ok(r && r.error, JSON.stringify(r));
  }
});

test('las tablas: un grupo no es de un usuario, sin foreign keys, baja lógica en TEXT, y las crea el arranque del análisis', () => {
  const db = new DatabaseSync(':memory:');
  CONS.crearTablasAnalisis(db);
  CONS.crearTablasAnalisis(db);
  const cols = (t) => db.prepare('PRAGMA table_info(' + t + ')').all();
  assert.deepEqual(cols('sg_precios_articulos').map((c) => c.name), ['id', 'nombre', 'orden', 'creado_por', 'creado_en', 'eliminado_en']);
  assert.equal(cols('sg_precios_articulos').find((c) => c.name === 'eliminado_en').type, 'TEXT');
  assert.deepEqual(cols('sg_precios_articulo_productos').map((c) => c.name), ['articulo_id', 'familia', 'producto']);
  assert.deepEqual(cols('sg_precios_articulo_productos').filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name),
    ['articulo_id', 'familia', 'producto']);
  for (const t of ['sg_precios_articulos', 'sg_precios_articulo_productos']) {
    assert.equal(db.prepare('PRAGMA foreign_key_list(' + t + ')').all().length, 0, t + ' sin foreign keys');
  }
  // El router del análisis las crea al arrancar (crearTablasAnalisis), antes de la primera pregunta.
  assert.match(leer('src/rutas/sg_precios_analisis.js'), /\ncrearTablasAnalisis\(db\);/);
});

// ── la API ──────────────────────────────────────────────────────────────────────────
test('la API: la forma de cada respuesta, y cada cambio contesta la lista entera', () => {
  const db = base();
  db.cargar(FILAS.concat([R({ cliente: 'A', remito: 'R2', fecha: '2026-11-10', cantidad: 5 })]));
  let r = CONS.atenderArticulos(db);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulos', 'productos']);
  assert.deepEqual(r.body.data.articulos, []);
  // Todos los productos con remitos, de más a menos bultos (los empates, por familia y producto).
  assert.deepEqual(r.body.data.productos, [
    { familia: 'PALTA', producto: 'HASS', bultos: 25 }, { familia: 'MANGO', producto: 'TOMMY', bultos: 20 },
    { familia: 'PALTA', producto: 'CAJA 10', bultos: 20 }, { familia: 'PALTA', producto: 'UNIDAD', bultos: 20 },
    { familia: 'DAMASCO', producto: 'CAJA 5', bultos: 10 }]);
  // POST /articulos → { articulo, articulos, productos }.
  r = CONS.atenderCrearArticulo(db, { nombre: 'Paltas', productos: [P('PALTA', 'UNIDAD'), P('PALTA', 'HASS')] }, { id: 7 });
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
  const id = r.body.data.articulo.id;
  const paltas = { id, nombre: 'Paltas', orden: 1, productos: [P('PALTA', 'HASS'), P('PALTA', 'UNIDAD')] };
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulo', 'articulos', 'productos']);
  assert.deepEqual(r.body.data.articulo, paltas);
  assert.deepEqual(r.body.data.articulos, [paltas]);
  assert.equal(r.body.data.productos.length, 5);
  assert.equal(db.prepare('SELECT creado_por FROM sg_precios_articulos WHERE id = ?').get(id).creado_por, 7);
  // PUT /articulos/:id → { articulo: { id, nombre }, articulos, productos }.
  r = CONS.atenderRenombrarArticulo(db, id, { nombre: 'Paltas ricas' });
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulo', 'articulos', 'productos']);
  assert.deepEqual(r.body.data.articulo, { id, nombre: 'Paltas ricas' });
  assert.equal(r.body.data.articulos[0].nombre, 'Paltas ricas');
  // POST /articulos/:id/poner y /sacar → { articulo, familia, producto, puesto | sacado, articulos, productos }.
  r = CONS.atenderPonerProducto(db, String(id), { familia: 'MANGO', producto: 'TOMMY' });
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulo', 'articulos', 'familia', 'producto', 'productos', 'puesto']);
  assert.deepEqual([r.body.data.articulo, r.body.data.familia, r.body.data.producto, r.body.data.puesto],
    [{ id, nombre: 'Paltas ricas' }, 'MANGO', 'TOMMY', true]);
  assert.deepEqual(r.body.data.articulos[0].productos, [P('MANGO', 'TOMMY'), P('PALTA', 'HASS'), P('PALTA', 'UNIDAD')]);
  r = CONS.atenderSacarProducto(db, id, { familia: 'PALTA', producto: 'UNIDAD' });
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulo', 'articulos', 'familia', 'producto', 'productos', 'sacado']);
  assert.equal(r.body.data.sacado, true);
  assert.deepEqual(r.body.data.articulos[0].productos, [P('MANGO', 'TOMMY'), P('PALTA', 'HASS')]);
  // Los errores: { ok: false, error }; 400 si está mal, 404 si el grupo no existe.
  const e = CONS.atenderCrearArticulo(db, { nombre: 'paltas RICAS' });
  assert.equal(e.status, 400);
  assert.deepEqual(e.body, { ok: false, error: 'Ya hay un grupo que se llama «Paltas ricas»' });
  assert.equal(CONS.atenderCrearArticulo(db, {}).status, 400);
  assert.equal(CONS.atenderRenombrarArticulo(db, 99, { nombre: 'X' }).status, 404);
  assert.equal(CONS.atenderPonerProducto(db, 'abc', P('PALTA', 'HASS')).status, 404);
  assert.equal(CONS.atenderPonerProducto(db, id, P('PALTA', 'NADA')).status, 400);
  assert.equal(CONS.atenderSacarProducto(db, id, {}).status, 400);
  // POST /articulos/:id/descartar → { articulo: { id, nombre }, articulos, productos }.
  r = CONS.atenderBorrarArticulo(db, id);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulo', 'articulos', 'productos']);
  assert.deepEqual(r.body.data.articulo, { id, nombre: 'Paltas ricas' });
  assert.deepEqual(r.body.data.articulos, []);
  assert.deepEqual(CONS.atenderBorrarArticulo(db, id), { status: 404, body: { ok: false, error: 'No existe ese grupo' } });
});

// El archivo de la ruta de verdad, con un Express de mentira: la ruta importa express (que acá no
// está) y db.js (que abre la base con better-sqlite3). Se copia a un temporal con un express falso
// en su node_modules (Node lo busca subiendo desde el archivo) y un db.js que da la base en memoria.
// Así se prueba lo que ningún otro test mira: que cada dirección llega a SU función, con el id, el
// cuerpo y el usuario de la sesión, y contesta lo que dice el contrato.
async function rutaDeVerdad(db) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-articulos-ruta-'));
  for (const d of ['servicios', 'rutas', 'node_modules/express']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  for (const f of fs.readdirSync(path.join(RAIZ, 'src/servicios'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(RAIZ, 'src/servicios', f), path.join(dir, 'servicios', f));
  }
  fs.copyFileSync(path.join(RAIZ, 'src/rutas/sg_precios_analisis.js'), path.join(dir, 'rutas', 'sg_precios_analisis.js'));
  fs.writeFileSync(path.join(dir, 'servicios', 'db.js'), 'export default globalThis.__SG_ARTICULOS_DB;\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'node_modules/express/package.json'), JSON.stringify({ name: 'express', type: 'module', main: 'index.js' }), 'utf8');
  fs.writeFileSync(path.join(dir, 'node_modules/express/index.js'),
    'function Router() {\n  const rutas = [], r = { rutas };\n'
    + "  for (const m of ['get', 'post', 'put', 'patch', 'delete']) r[m] = (camino, ...fns) => { rutas.push({ metodo: m.toUpperCase(), camino, fns }); };\n"
    + '  return r;\n}\nexport default { Router };\n', 'utf8');
  globalThis.__SG_ARTICULOS_DB = db;
  const { default: router } = await import(pathToFileURL(path.join(dir, 'rutas', 'sg_precios_analisis.js')).href);
  fs.rmSync(dir, { recursive: true, force: true });
  // Pegarle a una dirección: la primera ruta que calza, como en Express, con su cadena de funciones.
  return (metodo, url, { body, usuario = { id: 5, rol: 'usuario' } } = {}) => {
    const [camino, qs] = url.split('?');
    for (const r of router.rutas) {
      const m = r.metodo === metodo && new RegExp('^' + r.camino.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$').exec(camino);
      if (!m) continue;
      const req = { method: metodo, params: { ...m.groups }, query: Object.fromEntries(new URLSearchParams(qs || '')), body,
        cookies: usuario ? { lnb_user: JSON.stringify(usuario) } : {} };
      const res = { code: 200, cuerpo: undefined, status(c) { this.code = c; return this; }, json(o) { this.cuerpo = o; return this; } };
      let i = 0;
      const next = () => { const f = r.fns[i++]; if (f) f(req, res, next); };
      next();
      return { status: res.code, body: res.cuerpo };
    }
    return { status: 404, body: 'sin ruta' };
  };
}

test('las seis direcciones, por el archivo de la ruta: cada una llega a lo suyo y contesta lo que dice el contrato', async () => {
  const db = base();
  db.cargar(FILAS);
  const pegar = await rutaDeVerdad(db);
  let r = pegar('GET', '/articulos');
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulos', 'productos']);
  assert.equal(r.body.data.productos.length, 5);
  r = pegar('POST', '/articulos', { body: { nombre: 'Paltas', productos: [P('PALTA', 'HASS')] }, usuario: { id: 9, rol: 'usuario' } });
  assert.equal(r.status, 200);
  const id = r.body.data.articulo.id;
  assert.deepEqual(Object.keys(r.body.data).sort(), ['articulo', 'articulos', 'productos']);
  assert.equal(db.prepare('SELECT creado_por FROM sg_precios_articulos WHERE id = ?').get(id).creado_por, 9, 'quién lo armó sale de la sesión');
  r = pegar('PUT', '/articulos/' + id, { body: { nombre: 'Paltas ricas' } });
  assert.deepEqual([r.status, r.body.data.articulo], [200, { id, nombre: 'Paltas ricas' }]);
  r = pegar('POST', '/articulos/' + id + '/poner', { body: P('PALTA', 'UNIDAD') });
  assert.deepEqual([r.status, r.body.data.puesto, r.body.data.articulos[0].productos], [200, true, [P('PALTA', 'HASS'), P('PALTA', 'UNIDAD')]]);
  r = pegar('POST', '/articulos/' + id + '/sacar', { body: P('PALTA', 'HASS') });
  assert.deepEqual([r.status, r.body.data.sacado, r.body.data.articulos[0].productos], [200, true, [P('PALTA', 'UNIDAD')]]);
  // El análisis con el grupo, por GET /: una lectura más.
  r = pegar('GET', '/?h=matriz&articulo=' + id);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.articulo, { id, nombre: 'Paltas ricas', productos: 1, conRemitos: 1 });
  r = pegar('POST', '/articulos/' + id + '/descartar');
  assert.deepEqual([r.status, r.body.data.articulo, r.body.data.articulos], [200, { id, nombre: 'Paltas ricas' }, []]);
  // Los errores: 404 el grupo que no existe, 400 lo que está mal, sin cuerpo no se cae, 401 sin sesión.
  assert.deepEqual(pegar('POST', '/articulos/' + id + '/descartar'), { status: 404, body: { ok: false, error: 'No existe ese grupo' } });
  assert.deepEqual(pegar('POST', '/articulos', { body: undefined }), { status: 400, body: { ok: false, error: 'Poné un nombre para el grupo' } });
  assert.equal(pegar('PUT', '/articulos/abc', { body: { nombre: 'X' } }).status, 404);
  assert.equal(pegar('POST', '/articulos/' + id + '/poner', { body: undefined }).status, 404);
  assert.deepEqual(pegar('GET', '/articulos', { usuario: null }), { status: 401, body: { ok: false, error: 'No autenticado' } });
});

// El handler de /datos (lo que lee el mapa), tal cual está en la ruta, corrido sobre la base en
// memoria (sin Express: la técnica de test/sg_precios_clusters.test.mjs).
function datos(db, query) {
  const RUTA = leer('src/rutas/sg_precios.js');
  const i = RUTA.indexOf("router.get('/datos'");
  const j = RUTA.indexOf('(req, res) => {', i);
  const re = /\r?\n\}\);/g;
  re.lastIndex = j;
  const m = re.exec(RUTA);
  const h = new Function('db', 'acuerdosDe', 'aplicarAcuerdo', 'const FECHA = /^\\d{4}-\\d{2}-\\d{2}$/; return ' + RUTA.slice(j, m.index + m[0].length - 2) + ';')(db, PAR.acuerdosDe, PAR.aplicarAcuerdo);
  const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
  h({ query, user: { id: 5 } }, res);
  assert.equal(res.code, 200, JSON.stringify(res.body));
  return res.body.data;
}

test('el producto se guarda con el mismo texto con que lo leen el mapa (/datos) y el análisis', () => {
  // Cargado como lo carga la ruta: la descripción del informe, partida por partirDescripcion.
  const v = SG.validarCargaPrecios({ renglones: [
    { cliente: 'Romero S.R.L.', remito: '1', fecha: '2026-11-03', descripcion: 'PALTA ... HASS EXTRA  CAJA 10 KG.', cantidad: 10, precio: 25000 },
    { cliente: 'Agro JP', remito: '2', fecha: '2026-11-04', descripcion: 'PALTA UNIDAD  BULTO', cantidad: 4, precio: 1025 },
    { cliente: 'Agro JP', remito: '2', fecha: '2026-11-04', descripcion: 'MANGO TOMMY  CAJA 4 KG', cantidad: 3, precio: 9000 },
  ] });
  assert.equal(v.error, undefined);
  const db = base();
  db.cargar(v.renglones);
  // La ventana ofrece los productos así, y así se ponen.
  const prods = AR.productosParaArticulos(db);
  assert.deepEqual(prods.map((p) => [p.familia, p.producto, p.bultos]), [['PALTA', 'HASS EXTRA', 10], ['PALTA', 'UNIDAD', 4], ['MANGO', 'TOMMY', 3]]);
  const id = AR.crearArticulo(db, { nombre: 'Paltas' }).articulo.id;
  for (const p of prods.filter((x) => x.familia === 'PALTA')) assert.equal(AR.ponerProducto(db, id, p.familia, p.producto).puesto, true);
  const grupo = AR.leerArticulos(db)[0];
  // El mapa arma el renglón de un producto con 'f|' + r.familia + '|' + r.producto (cprArbol): las
  // claves de los productos del grupo son claves de renglones de /datos.
  const filasMapa = datos(db, { clientes: 'ROMERO S R L,AGRO JP' });
  assert.equal(filasMapa.length, 3);
  const claves = new Set(filasMapa.map((r) => 'f|' + r.familia + '|' + r.producto));
  assert.deepEqual(grupo.productos.map((p) => claves.has('f|' + p.familia + '|' + p.producto)), [true, true]);
  // El análisis (normalizarFila): con el grupo, exactamente sus dos productos.
  const r = CONS.atenderAnalisis(db, { h: 'matriz', articulo: String(id), familia: 'PALTA' }, null);
  assert.deepEqual(r.body.data.productos.map((p) => p.v), ['HASS EXTRA', 'UNIDAD']);
  assert.deepEqual(r.body.data.articulo, { id, nombre: 'Paltas', productos: 2, conRemitos: 2 });
});

test('el texto exacto también con lo raro: acentos descompuestos, letras invisibles, minúsculas, signos y caracteres de control', () => {
  // Así como vienen del Excel. «LIMÓN» con la tilde suelta (NFD) y «LIMÓN» de una pieza (NFC) se ven
  // igual y son DOS familias en la base: el grupo guarda la que se eligió, sin «arreglarla».
  const v = SG.validarCargaPrecios({ renglones: [
    'LIMÓN eureka  fino  CAJA 18 KG', 'LIMÓN eureka fino  CAJA 18 KG', 'palta\tHass​ EXTRA  CAJA 10 KG',
    'ÑANDÚ ... ... 1|2 «raro»  BULTO', 'X\u0007Y  CAJA',
  ].flatMap((d, i) => [
    { cliente: 'Romero', remito: 'A' + i, fecha: '2026-11-03', descripcion: d, cantidad: 10, precio: 100 + i },
    { cliente: 'Agro JP', remito: 'B' + i, fecha: '2026-11-04', descripcion: d, cantidad: 5, precio: 90 + i },
  ]) });
  assert.equal(v.error, undefined);
  const db = base();
  db.cargar(v.renglones);
  const prods = CONS.atenderArticulos(db).body.data.productos;
  assert.equal(prods.length, 5);
  assert.ok(prods.some((p) => p.familia === 'LIMÓN') && prods.some((p) => p.familia === 'LIMÓN'), 'las dos LIMÓN, cada una con su texto');
  assert.ok(prods.some((p) => p.producto === 'Hass​ EXTRA'), 'la letra invisible y las minúsculas quedan');
  const id = CONS.atenderCrearArticulo(db, { nombre: 'Raros' }, null).body.data.articulo.id;
  // Cada uno, de ida y vuelta por JSON como desde la ventana: se pone, y se guarda letra por letra.
  for (const p of prods) {
    const r = CONS.atenderPonerProducto(db, String(id), JSON.parse(JSON.stringify({ familia: p.familia, producto: p.producto })));
    assert.equal(r.status, 200, JSON.stringify(p));
    assert.equal(r.body.data.puesto, true, JSON.stringify(p));
  }
  const clave = (p) => p.familia + '\u0000' + p.producto;
  const enBase = new Set(db.prepare('SELECT DISTINCT familia, producto FROM sg_precios_remitos').all().map(clave));
  const grupo = CONS.atenderArticulos(db).body.data.articulos[0];
  assert.deepEqual(grupo.productos.map(clave).sort(), [...enBase].sort());
  // El mapa (/datos) y el análisis los encuentran a todos.
  const filasMapa = datos(db, { clientes: 'ROMERO,AGRO JP' });
  assert.ok(grupo.productos.every((p) => filasMapa.some((r) => r.familia === p.familia && r.producto === p.producto)));
  const r = CONS.atenderAnalisis(db, { h: 'matriz', articulo: String(id) }, null);
  assert.deepEqual(r.body.data.articulo, { id, nombre: 'Raros', productos: 5, conRemitos: 5 });
  assert.equal(r.body.data.familias.reduce((s, f) => s + f.n, 0), 75, 'los diez renglones con sus bultos, ninguno afuera');
  // Y se saca con el mismo texto.
  const raro = prods.find((p) => p.producto.includes('​'));
  assert.equal(CONS.atenderSacarProducto(db, id, JSON.parse(JSON.stringify(raro))).body.data.sacado, true);
});

// ── el nivel que pide cada dirección (exigirNivel de verdad, sin Express) ───────────
// permisos.js abre la base con better-sqlite3, que acá no está: se copia servicios/ a un temporal
// y se reemplaza sólo el módulo que abre la base (la técnica de test/sg_precios_clusters.test.mjs).
async function permisosReales(filas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-articulos-'));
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
  const mod = await import(pathToFileURL(path.join(dir, 'permisos.js')).href);
  // Ya cargado (permisos.js importa todo al principio): el temporal no queda tirado en cada corrida.
  fs.rmSync(dir, { recursive: true, force: true });
  return mod;
}

test('mirar los artículos de interés pide «ver»; armarlos y borrarlos pide «operar», no «anular»', async () => {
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
  const rutas = [...RUTA.matchAll(/router\.(get|post|put|patch|delete)\('(\/articulos[^']*)', (\w+)/g)]
    .map((x) => ({ metodo: x[1].toUpperCase(), camino: x[2], guardia: x[3] }));
  assert.deepEqual(rutas.map((r) => r.metodo + ' ' + r.camino), ['GET /articulos', 'POST /articulos', 'PUT /articulos/:id',
    'POST /articulos/:id/descartar', 'POST /articulos/:id/poner', 'POST /articulos/:id/sacar']);
  assert.ok(rutas.every((r) => r.guardia === 'requireAuth'), 'todas con sesión');
  assert.equal(rutas.some((r) => r.metodo === 'DELETE'), false, 'un DELETE pediría «anular»');
  for (const r of rutas) {
    const url = '/api/sg/precios/analisis' + r.camino.replace(':id', '7');
    const ver = correr(r.metodo, url, 10), opera = correr(r.metodo, url, 20), nadie = correr(r.metodo, url, 30);
    if (r.metodo === 'GET') {
      assert.equal(ver.paso, true, 'el que puede ver, mira: ' + url);
      assert.equal(nadie.paso, false, 'el que no tiene el módulo, no: ' + url);
      assert.equal(nadie.status, 403);
    } else {
      assert.equal(ver.paso, false, 'el que sólo ve no cambia: ' + url);
      assert.equal(ver.cuerpo.solo_lectura, true);
      assert.equal(opera.paso, true, 'el que opera, cambia (y borra un grupo) sin ser de «anular»: ' + url + ' ' + JSON.stringify(opera.cuerpo));
      assert.equal(nadie.paso, false);
    }
  }
  // La trampa que se esquivó: la misma baja como DELETE, o con «borrar» en la dirección, pediría anular.
  assert.equal(correr('DELETE', '/api/sg/precios/analisis/articulos/7', 20).paso, false);
  assert.equal(correr('POST', '/api/sg/precios/analisis/articulos/7/borrar', 20).paso, false);
  // Y el análisis con un grupo es una lectura más: «ver» alcanza.
  assert.equal(correr('GET', '/api/sg/precios/analisis?h=matriz&articulo=7', 10).paso, true);
});

// ── rápido ──────────────────────────────────────────────────────────────────────────
test('rápido: una temporada (14.000 renglones) mirando un grupo de artículos, en menos de 1,5 s', () => {
  const f = [];
  for (let i = 0; i < 14000; i++) {
    const c = 'CLIENTE ' + (i % 60);
    const fecha = new Date(Date.UTC(2026, 6, 1 + (i % 150))).toISOString().slice(0, 10);
    f.push(R({ cliente: c, remito: 'R' + i, fecha, producto: 'P' + (i % 12), precio: 100 + (i % 37) }));
  }
  // La mitad de los productos: P0 a P5. Son 1.166 vueltas de doce productos (13.992 renglones) más
  // ocho sueltos (P0 a P7): 1.166 × 6 + 6 = 7.002 renglones del grupo.
  const grupo = { id: 1, nombre: 'Mitad', productos: [0, 1, 2, 3, 4, 5].map((j) => P('PALTA', 'P' + j)) };
  const t0 = performance.now();
  const ctx = A.armarContexto(f, { articulos: [grupo], articulo: '1' });
  const c = A.comparables(ctx);
  const ms = performance.now() - t0;
  assert.equal(ctx.filas.length, 7002);
  assert.deepEqual(ctx.articulo, { id: 1, nombre: 'Mitad', productos: 6, conRemitos: 6 });
  // El cliente k compra siempre el producto P(k mod 12), porque 60 es múltiplo de 12. Del grupo
  // (P0 a P5) compran sólo los 30 clientes con k mod 12 < 6: los otros 30 quedan afuera del análisis.
  assert.equal(c.size, 30);
  assert.ok(ms < 1500, ms + ' ms');
});
