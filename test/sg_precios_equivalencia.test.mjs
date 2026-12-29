// ══ COMPARADOR · LA EQUIVALENCIA DE CADA PRODUCTO (V1176) ══════════════════════════════════
//
// Pablo, 28/12/2026: «en el comparador de precios necesito modificar algo para que los números sean
// comparables. Hay productos que están puestos por "unidad" los precios de sistema, pero yo necesito verlo
// por caja, por favor agregame un botón en cada producto para hacer una Equivalencia (EQ). Entonces por
// ejemplo en un producto el precio se multiplica o divide "x" cantidad de veces (yo lo parametrizo producto
// por producto) para que sea comparable con el resto... el melón por unidad lo puedo multiplicar por 7 y me
// queda el precio por caja, debes recordarlo para ese producto en las comparaciones que hagamos».
//
// Cada frase del manual («Equivalencias (EQ)», en SG_MANUAL.precios), contra el código: el servidor sobre una
// base en memoria, los handlers de las rutas tal cual están, exigirNivel de verdad, y las funciones del panel
// con una pantalla de mentira.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const PAR = await imp('src/servicios/sg_precios_parametros.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const A = await imp('src/servicios/sg_precios_analisis.js');
const CL = await imp('src/servicios/sg_precios_clusters.js');
const AR = await imp('src/servicios/sg_precios_articulos.js');
const MCBA = (await imp('src/servicios/sg_precios_h_mcba.js')).default;
const PANEL = leer('src/panel.html');
const RUTA = leer('src/rutas/sg_precios.js');
const RUTA_AN = leer('src/rutas/sg_precios_analisis.js');

const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i >= 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i + desde.length);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
// El manual, leído corrido (está escrito como cadenas de JS sumadas).
const MANUAL = trozo(PANEL, "SG_MANUAL.precios = { titulo: 'Comparador de precios'", '\n};');
const corrido = (s) => s.replace(/'\r?\n\s*\+ '/g, '');
const EQ_MAN = corrido(trozo(MANUAL, '<h3>Equivalencias (EQ) <span class="ver">V1176</span></h3>', "'</ul>'"));
const dice = (frase) => assert.ok(EQ_MAN.includes(frase), 'el manual ya no dice: «' + frase.slice(0, 90) + '…»');

// ── la base ──────────────────────────────────────────────────────────────────────────────
// Las tablas de la ruta del mapa y las del análisis, y los renglones como los guarda la carga.
function base(filas = []) {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion, familia, producto,
      envase, cantidad, precio, total) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const r of filas) {
    ins.run(r.cliente, r.clave, r.remito, r.fecha, r.partida, r.familia + ' ' + r.producto, r.familia, r.producto, r.envase,
      r.cantidad, r.precio, r.total);
  }
  return db;
}
let ID = 0;
const R = (clave, producto, cantidad, precio, o = {}) => {
  const r = { clave, cliente: 'Cliente ' + clave, remito: 'R' + (++ID), fecha: '2026-12-01', partida: '1', familia: 'MELON', producto,
    envase: 'UNIDAD', cantidad, precio, ...o };
  if (r.total == null) r.total = r.cantidad * r.precio;
  return r;
};
const BLANCO = 'BLANCO UNIDAD', AMARILLO = 'AMARILLO 13 KG';
// El melón blanco viene por unidad; el amarillo, por caja. D lleva sólo blanco: con sus unidades es el más
// grande, y en cajas, el tercero.
const CARGA = () => [
  R('A', BLANCO, 350, 5300), R('A', AMARILLO, 100, 40000, { envase: 'CAJA 13 KG' }),
  R('B', BLANCO, 210, 5000), R('B', AMARILLO, 60, 42000, { envase: 'CAJA 13 KG' }),
  R('C', BLANCO, 140, 4800), R('C', AMARILLO, 40, 38000, { envase: 'CAJA 13 KG' }),
  R('D', BLANCO, 490, 5100),
];
const X7 = { familia: 'MELON', producto: BLANCO, op: 'x', n: 7 };

// El handler de una ruta del mapa, tal cual está, sin Express (la técnica de test/sg_precios.test.mjs).
function handler(firma, db) {
  const i = RUTA.indexOf(firma), j = RUTA.indexOf('(req, res) => {', i);
  const re = /\r?\n\}\);/g; re.lastIndex = j;
  const m = re.exec(RUTA);
  const h = new Function('db', 'acuerdosDe', 'prepararFilas', 'ajusteBultosPorCliente', 'bultosConEquivalencia',
    'const FECHA = /^\\d{4}-\\d{2}-\\d{2}$/; function usuarioId(){ return 5; } return ' + RUTA.slice(j, m.index + m[0].length - 2) + ';')(
    db, PAR.acuerdosDe, PAR.prepararFilas, PAR.ajusteBultosPorCliente, PAR.bultosConEquivalencia);
  return (query) => {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    h({ query, user: { id: 5 } }, res);
    assert.equal(res.code, 200, JSON.stringify(res.body));
    return res.body.data;
  };
}
const datos = (db, claves = 'A,B,C,D') => handler("router.get('/datos'", db)({ clientes: claves });

// ══ 1 · EL SERVIDOR ═══════════════════════════════════════════════════════════════════

test('«el melón por unidad ×7: 3.304 bultos a $ 5.300 se ven como 472 a $ 37.100; los bultos van al revés que el precio, así que lo cobrado es lo mismo»', () => {
  dice('<li>Por ejemplo, el melón por unidad <b>×7</b>: 3.304 bultos a $ 5.300 se ven como 472 a $ 37.100. <b>Los bultos van al revés que el precio</b>, así que lo cobrado es lo mismo.</li>');
  dice('La <b>equivalencia (EQ)</b> de un producto multiplica o divide su precio por un número, para que se pueda comparar.</p>');
  const db = base([R('A', BLANCO, 3304, 5300)]);
  assert.deepEqual(PAR.guardarEquivalencia(db, X7, 5), X7);
  const [r] = CONS.leerFilas(db, {});
  assert.deepEqual([r.cantidad, r.precio, r.total], [472, 37100, 3304 * 5300], 'lo cobrado no cambia');
  // Y guarda cómo era, para poder mostrarlo.
  assert.deepEqual([r.eq_op, r.eq_n, r.cantidad_orig, r.precio_orig], ['x', 7, 3304, 5300]);
  // Dividir es al revés: ÷2 es el precio a la mitad y el doble de bultos.
  PAR.guardarEquivalencia(db, { ...X7, op: '/', n: 2 }, 5);
  const [d] = CONS.leerFilas(db, {});
  assert.deepEqual([d.cantidad, d.precio, d.total, d.eq_op], [6608, 2650, 3304 * 5300, '/']);
});

test('lo sin precio sigue sin precio (pero sus bultos también se pasan); y con el acuerdo comercial, los dos', () => {
  const db = base([R('A', BLANCO, 21, 0, { total: 0 }), R('COTO', BLANCO, 50, 5300, { cliente: 'COTO C.I.C. S.A.' })]);
  PAR.guardarAcuerdo(db, { clave: 'COTO', pct: 7 }, 5);
  PAR.guardarEquivalencia(db, X7, 5);
  const [sp, coto] = CONS.leerFilas(db, {});
  assert.deepEqual([sp.cantidad, sp.precio, sp.total], [3, 0, 0]);
  // El acuerdo descuenta 7%: $ 4.929 por unidad; la EQ, por siete: $ 34.503 la caja. El de lista, $ 37.100.
  assert.equal(coto.precio, 34503);
  assert.equal(coto.precio_lista, 37100);
  assert.equal(coto.total, 246450, 'lo cobrado, con el acuerdo y sin cambiar por la EQ');
  assert.ok(Math.abs(coto.cantidad - 50 / 7) < 1e-12);
  // Cómo era sin la EQ: el precio del remito con el acuerdo descontado, como todo precio del comparador.
  assert.deepEqual([coto.cantidad_orig, coto.precio_orig], [50, 4929]);
});

test('los bultos pasados van sin redondear, un precio de verdad no se vuelve cero, y nada se pasa dos veces', () => {
  const eqs = new Map([['MELON\u0001' + BLANCO, { familia: 'MELON', producto: BLANCO, op: 'x', n: 7 }]]);
  const f = [{ familia: 'MELON', producto: BLANCO, cantidad: 10, precio: 100, total: 1000 }];
  PAR.aplicarEquivalencia(f, eqs);
  assert.equal(f[0].cantidad, 10 / 7, 'redondeado a seis decimales, catorce de éstos sumarían 19,999994');
  PAR.aplicarEquivalencia(f, eqs);
  assert.equal(f[0].precio, 700, 'convertido dos veces sería ×49');
  const chico = [{ familia: 'MELON', producto: BLANCO, cantidad: 1, precio: 0.004, total: 0.004 }];
  PAR.aplicarEquivalencia(chico, new Map([['MELON\u0001' + BLANCO, { op: '/', n: 1000 }]]));
  assert.ok(chico[0].precio > 0, 'redondeado a centavos sería «sin precio»');
  // Sin ninguna, los renglones quedan como vinieron.
  const igual = [{ familia: 'MELON', producto: BLANCO, cantidad: 10, precio: 100, total: 1000 }];
  assert.deepEqual(PAR.aplicarEquivalencia(igual, new Map()), [{ familia: 'MELON', producto: BLANCO, cantidad: 10, precio: 100, total: 1000 }]);
  // Y una base sin la tabla no tiene ninguna (no se cae).
  assert.equal(PAR.equivalenciasDe(new DatabaseSync(':memory:')).size, 0);
  assert.deepEqual(PAR.listaEquivalencias(new DatabaseSync(':memory:')), []);
});

test('«vale para todo el producto: todos sus envases y todos sus remitos, también los viejos; es del producto escrito tal cual»', () => {
  dice('<li>Vale para <b>todo el producto</b>: todos sus envases y todos sus remitos, también los viejos. Es del producto <b>escrito tal cual</b>: si el informe lo trae con otro nombre, es otro producto.</li>');
  const db = base([R('A', BLANCO, 70, 5300), R('A', BLANCO, 14, 5300, { envase: 'BOLSA', fecha: '2025-01-10' }),
    R('A', 'BLANCO UNIDAD.', 70, 5300), R('A', 'blanco unidad', 70, 5300), R('A', BLANCO, 70, 5300, { familia: 'MELÓN' })]);
  PAR.guardarEquivalencia(db, X7, 5);
  const f = CONS.leerFilas(db, {});
  const pasados = f.filter((r) => r.eq_op).map((r) => [r.familia, r.producto, r.envase, r.fecha, r.cantidad]);
  assert.deepEqual(pasados, [['MELON', BLANCO, 'BOLSA', '2025-01-10', 2], ['MELON', BLANCO, 'UNIDAD', '2026-12-01', 10]]);
  assert.equal(f.filter((r) => !r.eq_op).length, 3, 'otro texto, otra familia: otro producto');
  // Para ponerla, el producto tiene que estar en lo cargado, letra por letra.
  assert.deepEqual(PAR.guardarEquivalencia(db, { ...X7, producto: 'BLANCO UNIDAD ' + 'X' }, 5), { error: 'Ese producto no está en lo cargado' });
});

test('se valida: un número de 0,01 a 1.000, que multiplica o divide; vacío, 0 o 1 la saca; un producto es un texto', () => {
  const db = base([R('A', BLANCO, 70, 5300)]);
  const g = (o) => PAR.guardarEquivalencia(db, { ...X7, ...o }, 5);
  for (const n of [0.005, 1000.5, -3, 'siete', NaN, Infinity, [7], { n: 7 }, true]) {
    assert.match(g({ n }).error || '', /entre 0,01 y 1\.000/, 'aceptó ' + String(n));
  }
  for (const op of ['+', 'por', 7]) assert.equal(g({ op }).error, 'La equivalencia multiplica o divide el precio', 'aceptó ' + op);
  // Las maneras de escribirlo: ×, *, x o nada multiplican; ÷ o / dividen. Con coma también, y a cuatro decimales.
  assert.equal(g({ op: '×' }).op, 'x');
  assert.equal(g({ op: '*' }).op, 'x');
  assert.equal(g({ op: '' }).op, 'x');
  assert.equal(g({ op: '÷' }).op, '/');
  assert.equal(g({ n: '1,5' }).n, 1.5);
  assert.equal(g({ n: 2.123456 }).n, 2.1235);
  assert.equal(g({ n: 0.01 }).n, 0.01);
  assert.equal(g({ n: 1000 }).n, 1000);
  // Sacarla: n vacío, null, 0 o 1.
  for (const n of ['', null, 0, 1, '1']) {
    g({ n: 7 });
    assert.deepEqual(g({ n }), { familia: 'MELON', producto: BLANCO, op: null, n: null });
    assert.equal(PAR.equivalenciasDe(db).size, 0, 'no la sacó con ' + JSON.stringify(n));
  }
  // La familia y el producto llegan como texto (recortado): una lista o un objeto no es un producto.
  assert.equal(g({ familia: ['MELON'] }).error, 'Hay un producto que no se reconoce');
  assert.equal(g({ producto: { a: 1 } }).error, 'Hay un producto que no se reconoce');
  assert.equal(g({ producto: '' }).error, 'Falta el producto');
  assert.equal(g({ familia: '  MELON ', producto: ' ' + BLANCO + ' ' }).producto, BLANCO);
});

test('la de un producto que ya no está en lo cargado se puede sacar igual; ponerla no', () => {
  const db = base([R('A', BLANCO, 70, 5300)]);
  PAR.guardarEquivalencia(db, X7, 5);
  db.exec('DELETE FROM sg_precios_remitos');   // una carga nueva lo dejó afuera
  assert.equal(PAR.listaEquivalencias(db).length, 1, 'sigue en la lista, para poder sacarla');
  assert.deepEqual(PAR.guardarEquivalencia(db, { ...X7, n: 8 }, 5), { error: 'Ese producto no está en lo cargado' });
  assert.deepEqual(PAR.guardarEquivalencia(db, { ...X7, n: '' }, 5), { familia: 'MELON', producto: BLANCO, op: null, n: null });
  assert.deepEqual(PAR.listaEquivalencias(db), []);
});

test('«queda guardada para todos y vale en todo el comparador: el mapa, el Promedio, los clusters, las herramientas del análisis y la ficha»', () => {
  dice('<li>Queda guardada <b>para todos</b> y vale en <b>todo el comparador</b>: el mapa, el Promedio, los clusters, las herramientas del análisis y la ficha. El producto con EQ lo dice en su renglón («EQ ×7»), siempre a la vista, y en el análisis arriba de cada herramienta.</li>');
  const db = base(CARGA());
  // La guarda el usuario 5; la lectura no pregunta quién es.
  assert.equal(CONS.atenderGuardarEquivalencia(db, X7, { id: 5 }).status, 200);
  assert.equal(db.prepare('SELECT usuario_id FROM sg_precios_equivalencias').get().usuario_id, 5);
  assert.equal(PAR.equivalenciasDe.length, 1, 'leerlas no recibe el usuario');
  // El mapa —y con él el Promedio y los clusters, que salen de /datos— la trae aplicada.
  const d = datos(db).filter((r) => r.producto === BLANCO).map((r) => r.clave + ' ' + r.cantidad + ' a ' + r.precio).sort();
  assert.deepEqual(d, ['A 50 a 37100', 'B 30 a 35000', 'C 20 a 33600', 'D 70 a 35700']);
  assert.match(RUTA, /const data = prepararFilas\(db, db\.prepare\(`/);
  // El análisis y la ficha leen todo por leerFilas, que pasa por el mismo lugar.
  assert.equal(CONS.leerFilas(db, {}).filter((r) => r.eq_op).length, 4);
  assert.match(leer('src/servicios/sg_precios_parametros.js'),
    /export function prepararFilas\(db, filas\) \{\r?\n  return aplicarEquivalencia\(aplicarAcuerdo\(filas, acuerdosDe\(db\)\), equivalenciasDe\(db\)\);/);
  // Y la cabeza de cada herramienta dice qué productos de lo que se mira la tienen.
  const an = CONS.atenderAnalisis(db, { h: 'matriz' });
  assert.equal(an.status, 200, JSON.stringify(an.body));
  assert.deepEqual(an.body.data.eqs, [X7]);
  // Lo escondido no la nombra.
  const esc = CONS.atenderAnalisis(db, { h: 'matriz', ocultos: 'f|MELON|' + BLANCO });
  assert.deepEqual(esc.body.data.eqs, []);
});

test('los bultos que se suman en SQL —la lista de clientes, los clusters, los artículos y las condiciones— son los del mapa', () => {
  const db = base(CARGA());
  const orden = (l) => l.map((c) => c.clave + ' ' + c.bultos);
  // Sin EQ, D (490 unidades) es el más grande.
  assert.deepEqual(orden(handler("router.get('/',", db)({}).clientes), ['D 490', 'A 450', 'B 270', 'C 180']);
  PAR.guardarEquivalencia(db, X7, 5);
  // Con EQ ×7, en cajas: A 50 + 100, B 30 + 60, D 70, C 20 + 40. Es lo que ordena y elige «los de más volumen».
  assert.deepEqual(orden(handler("router.get('/',", db)({}).clientes), ['A 150', 'B 90', 'D 70', 'C 60']);
  assert.deepEqual(orden(CL.clientesParaClusters(db)), ['A 150', 'B 90', 'D 70', 'C 60']);
  assert.deepEqual(orden(CONS.atenderCondiciones(db).body.data.clientes), ['A 150', 'B 90', 'D 70', 'C 60']);
  // Los productos para armar los artículos de interés: el blanco, en cajas, pasa abajo del amarillo.
  assert.deepEqual(AR.productosParaArticulos(db).map((p) => p.producto + ' ' + p.bultos), [AMARILLO + ' 200', BLANCO + ' 170']);
  // Dividir va al revés: el amarillo ÷2 (medias cajas) duplica sus bultos, y A pasa a D.
  PAR.guardarEquivalencia(db, { ...X7, n: '' }, 5);
  PAR.guardarEquivalencia(db, { familia: 'MELON', producto: AMARILLO, op: '/', n: 2 }, 5);
  assert.deepEqual(orden(handler("router.get('/',", db)({}).clientes), ['A 550', 'D 490', 'B 330', 'C 220']);
  assert.deepEqual(orden(CL.clientesParaClusters(db)), ['A 550', 'D 490', 'B 330', 'C 220']);
  assert.deepEqual(orden(CONS.atenderCondiciones(db).body.data.clientes), ['A 550', 'D 490', 'B 330', 'C 220']);
  assert.deepEqual(AR.productosParaArticulos(db).map((p) => p.producto + ' ' + p.bultos), [BLANCO + ' 1190', AMARILLO + ' 400']);
  // Las dos a la vez, de la misma familia (el blanco ×7 y el amarillo ÷2): cada renglón pasa por la suya, una sola vez.
  PAR.guardarEquivalencia(db, X7, 5);
  assert.deepEqual(orden(handler("router.get('/',", db)({}).clientes), ['A 250', 'B 150', 'C 100', 'D 70']);
  assert.deepEqual(orden(CL.clientesParaClusters(db)), ['A 250', 'B 150', 'C 100', 'D 70']);
  assert.deepEqual(orden(CONS.atenderCondiciones(db).body.data.clientes), ['A 250', 'B 150', 'C 100', 'D 70']);
  // El mismo texto en otra familia es otro producto, con su propia EQ.
  const db2 = base([R('A', 'UNIDAD', 700, 5300), R('B', 'UNIDAD', 450, 900, { familia: 'SANDIA' })]);
  PAR.guardarEquivalencia(db2, { familia: 'MELON', producto: 'UNIDAD', op: 'x', n: 7 }, 5);
  PAR.guardarEquivalencia(db2, { familia: 'SANDIA', producto: 'UNIDAD', op: 'x', n: 3 }, 5);
  assert.deepEqual(orden(handler("router.get('/',", db2)({}).clientes), ['B 150', 'A 100']);
  assert.deepEqual(orden(CL.clientesParaClusters(db2)), ['B 150', 'A 100']);
  assert.deepEqual(orden(CONS.atenderCondiciones(db2).body.data.clientes), ['B 150', 'A 100']);
  // A igual volumen queda el orden de antes.
  assert.deepEqual(PAR.bultosConEquivalencia([{ clave: 'X', bultos: 7 }, { clave: 'Y', bultos: 1 }], new Map([['X', -6]])).map((c) => c.clave), ['X', 'Y']);
});

test('con más de mil equivalencias, la lista de clientes, los clusters y las condiciones siguen abriendo', () => {
  // Un «(familia = ? AND producto = ?) OR …» por equivalencia, con mil, pasa la profundidad que SQLite le deja a una
  // expresión: no abría ni el mapa. Las de productos que ya no están en lo cargado cuentan igual (no se borran solas).
  const db = base(CARGA());
  PAR.guardarEquivalencia(db, X7, 5);
  const ins = db.prepare("INSERT INTO sg_precios_equivalencias (familia, producto, op, n, usuario_id) VALUES ('VIEJA', ?, 'x', 3, 5)");
  for (let i = 0; i < 1200; i++) ins.run('PRODUCTO ' + i);
  assert.equal(PAR.equivalenciasDe(db).size, 1201);
  const orden = (l) => l.map((c) => c.clave + ' ' + c.bultos);
  assert.deepEqual(orden(handler("router.get('/',", db)({}).clientes), ['A 150', 'B 90', 'D 70', 'C 60']);
  assert.deepEqual(orden(CL.clientesParaClusters(db)), ['A 150', 'B 90', 'D 70', 'C 60']);
  assert.deepEqual(orden(CONS.atenderCondiciones(db).body.data.clientes), ['A 150', 'B 90', 'D 70', 'C 60']);
});

// Tres semanas; cada cliente lleva 30 melones por semana, cobrados por unidad. Un melón pesa 2 kg, y el Mercado Central
// lo publica por kilo, de lunes a viernes. Sin EQ son 90 bultos por cliente, en tres semanas: base de sobra.
const LUNES = ['2026-11-16', '2026-11-23', '2026-11-30'];
const SEMANAS = () => LUNES.flatMap((l) => [['A', 5300], ['B', 5000], ['C', 4800]].map(([k, p]) => R(k, BLANCO, 30, p, { fecha: l })));
const DIAS_MC = LUNES.flatMap((l) => [0, 1, 2, 3, 4].map((i) => {
  const d = new Date(l + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + i);
  return d.toISOString().slice(0, 10);
}));
const MC = DIAS_MC.map((d) => ({ fecha: d, especie: 'MELON', variedad: 'X', procedencia: 'P', envase: 'BA', kg: 10,
  calidad: 'EL', tamano: 'M', grado: '', mo_kg: 2000, min_kg: 1800, promedio: 0 }));
const conEq = (filas, op, n) => PAR.aplicarEquivalencia(filas, new Map([['MELON\u0001' + BLANCO, { op, n }]]));

test('«con el Mercado Central, el índice y el % de la moda no cambian: los kilos siguen siendo los de un bulto como viene en el remito, y el comparador los pasa solo; los bultos sí: un cliente puede quedar con poca base, y una semana, con poco dato»', () => {
  dice('<li>Con el Mercado Central, el índice y el % de la moda <b>no cambian</b>: los <b>⚖️ Kilos por bulto</b> siguen siendo los de un bulto como viene en el remito, y el comparador los pasa solo. Los bultos sí, como en todo el análisis: un cliente puede quedar con poca base, y una semana, con poco dato.</li>');
  const kg = new Map([['MELON|' + BLANCO, 2]]);
  const mirar = (f) => {
    const ctx = A.armarContexto(f, { fuentes: { mcba: MC, mcbaEstado: { dias: DIAS_MC.length }, kg } });
    const d = MCBA.analizar(ctx, { ver: 'clientes', cuantos: '25' });
    return { d, kgA: A.porCliente(ctx).get('A').kg, kgFila: A.kgDeFila(ctx)(ctx.filas[0]), q: ctx.filas[0].q };
  };
  const sin = mirar(SEMANAS()), x7 = mirar(conEq(SEMANAS(), 'x', 7)), d2 = mirar(conEq(SEMANAS(), '/', 2));
  // El bulto pasado pesa siete melones (o medio); los kilos de cada cliente son los mismos.
  assert.deepEqual([sin.q, sin.kgFila, x7.q, x7.kgFila, d2.q, d2.kgFila], [30, 2, 30 / 7, 14, 60, 1]);
  assert.deepEqual([x7.kgA, d2.kgA], [sin.kgA, sin.kgA], 'los kilos del cliente no cambian');
  // El índice y el % de la moda (el punto de cada cliente), los mismos. La cartera también, salvo sus bultos.
  const nivel = (v) => v.d.medidos.map((m) => [m.clave, +m.indice.toFixed(9), +m.dot.toFixed(9)]);
  assert.deepEqual(nivel(x7), nivel(sin));
  assert.deepEqual(nivel(d2), nivel(sin));
  // (A seis decimales: el volumen valorizado, que suma bultos pasados por precios pasados, puede dar 1.358.999,9999999998.)
  const cartera = (v) => { const { q: _q, qP: _qP, ...resto } = v.d.cartera;
    return Object.fromEntries(Object.entries(resto).map(([k, x]) => [k, typeof x === 'number' ? +x.toFixed(6) : x])); };
  assert.deepEqual(cartera(x7), cartera(sin), 'contra el Mercado Central, lo mismo');
  assert.deepEqual(cartera(d2), cartera(sin));
  assert.deepEqual([sin, x7, d2].map((v) => +v.d.cartera.qP.toFixed(3)), [270, 38.571, 540]);
  // Los bultos sí: en cajas de siete, los 90 melones de cada uno son 12,86 bultos, menos de 20, y el cliente queda con
  // poca base (hueco, nunca «firme»). Partidos en dos, el doble.
  const confianza = (v) => v.d.medidos.map((m) => [m.clave, +m.qComp.toFixed(3), m.pocaBase, m.solido]);
  assert.deepEqual(confianza(sin), [['A', 90, false, true], ['B', 90, false, true], ['C', 90, false, true]]);
  assert.deepEqual(confianza(x7), [['A', 12.857, true, false], ['B', 12.857, true, false], ['C', 12.857, true, false]]);
  assert.deepEqual(confianza(d2), [['A', 180, false, true], ['B', 180, false, true], ['C', 180, false, true]]);
  // Y la cartera semana a semana: 90 melones son 12,86 cajas, poco dato (hueca y punteada); el nivel de la semana, igual.
  const semanas = (v) => v.d.series.flatMap((s) => s.puntos.filter(Boolean)).map((p) => [+p.indice.toFixed(9), p.poco]);
  assert.deepEqual(semanas(sin).map((p) => p[1]), [false, false, false]);
  assert.deepEqual(semanas(x7).map((p) => p[1]), [true, true, true]);
  assert.deepEqual(semanas(x7).map((p) => p[0]), semanas(sin).map((p) => p[0]));
  assert.deepEqual(semanas(d2), semanas(sin));
  // La ventana de los kilos: los bultos y los kilos del REMITO, y además cómo quedan en el comparador.
  const db = base([R('A', BLANCO, 70, 5300), R('B', BLANCO, 70, 5000), R('C', BLANCO, 70, 4800)]);
  db.prepare("INSERT INTO sg_precios_kg (item, kg) VALUES (?, 2)").run('MELON|' + BLANCO);
  PAR.guardarEquivalencia(db, X7, 5);
  let p = CONS.atenderKg(db, {}).body.data.productos[0];
  assert.deepEqual([p.q, p.kg, p.eq, p.q_eq, p.kg_eq], [210, 2, { op: 'x', n: 7 }, 30, 14]);
  PAR.guardarEquivalencia(db, { ...X7, op: '/', n: 2 }, 5);
  p = CONS.atenderKg(db, {}).body.data.productos[0];
  assert.deepEqual([p.q, p.kg, p.eq, p.q_eq, p.kg_eq], [210, 2, { op: '/', n: 2 }, 420, 1]);
  // Los kilos se multiplican en un solo lugar: kgDeFila, por renglón y fuera de lo guardado por texto.
  const kdf = trozo(leer('src/servicios/sg_precios_analisis.js'), 'export function kgDeFila(ctx) {', '\n}');
  assert.match(kdf, /return kg != null && r\.eq > 0 && r\.eq !== 1 \? kg \* r\.eq : kg;/);
  assert.match(kdf, /if \(!porTexto\.has\(k\)\) porTexto\.set\(k, kgDeTexto\(r\.envase, r\.producto\)\);/);
});

test('«en el análisis, el producto pesa por sus bultos pasados: la base se cuenta en bultos, así que con menos bultos un cliente puede quedar con poca base»', () => {
  dice('En el análisis, el producto pesa por sus bultos pasados: la base se cuenta en bultos, así que con menos bultos un cliente puede quedar con <b>poca base</b> (en hueco).</li>');
  const db = base(CARGA());
  const q = (db0) => A.porCliente(A.armarContexto(CONS.leerFilas(db0, {}))).get('A').q;
  assert.equal(q(db), 450);
  PAR.guardarEquivalencia(db, X7, 5);
  assert.equal(q(db), 150, '50 cajas de blanco y 100 de amarillo');
  // La base de las herramientas (comparables): 90 melones de cada uno en tres semanas alcanzan; en cajas de siete, no.
  const pocaBase = (f) => [...A.comparables(A.armarContexto(f)).values()].map((o) => [o.clave, +o.qComp.toFixed(3), o.pocaBase]);
  assert.deepEqual(pocaBase(SEMANAS()), [['A', 90, false], ['B', 90, false], ['C', 90, false]]);
  assert.deepEqual(pocaBase(conEq(SEMANAS(), 'x', 7)), [['A', 12.857, true], ['B', 12.857, true], ['C', 12.857, true]]);
  assert.deepEqual(pocaBase(conEq(SEMANAS(), '/', 2)), [['A', 180, false], ['B', 180, false], ['C', 180, false]]);
});

// ── el permiso, con exigirNivel de verdad ────────────────────────────────────────────────
async function permisosReales(filas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-equivalencia-'));
  for (const f of fs.readdirSync(path.join(RAIZ, 'src/servicios'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(RAIZ, 'src/servicios', f), path.join(dir, f));
  }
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
  fs.rmSync(dir, { recursive: true, force: true });
  return mod;
}

test('«se cambia o se saca con el mismo botón; pide poder operar el comparador: el que sólo puede mirar la ve, pero no la cambia» (el servidor)', async () => {
  dice('<li>Se cambia o se saca con el mismo botón; sacarla vuelve el precio y los bultos a los del remito. Pide poder operar el comparador: el que sólo puede mirar la ve, pero no la cambia.</li>');
  // Las dos direcciones, a su función: leer es GET; poner, cambiar y sacar, un solo PUT (sin DELETE ni «borrar» en la URL,
  // que pedirían «anular»).
  assert.ok(RUTA_AN.includes("router.get('/equivalencias', requireAuth, (req, res) => mandar(res, () => atenderEquivalencias(db)));"));
  assert.ok(RUTA_AN.includes("router.put('/equivalencia', requireAuth, (req, res) => mandar(res, () => atenderGuardarEquivalencia(db, req.body || {}, req.user)));"));
  assert.ok(!/router\.delete\('\/equivalencia/.test(RUTA_AN));
  const { exigirNivel } = await permisosReales([{ usuario_id: 10, modulo: 'sg-precios', nivel: 'ver' }, { usuario_id: 20, modulo: 'sg-precios', nivel: 'operar' }]);
  const pasa = (metodo, url, uid) => {
    let paso = false;
    const res = { status() { return this; }, json() { return this; } };
    exigirNivel({ method: metodo, originalUrl: url, url, cookies: { lnb_user: JSON.stringify({ id: uid, rol: 'usuario' }) } }, res, () => { paso = true; });
    return paso;
  };
  const B = '/api/sg/precios/analisis/equivalencia';
  assert.equal(pasa('GET', B + 's', 10), true, 'el que sólo mira, las ve');
  assert.equal(pasa('PUT', B, 10), false, 'el que sólo mira no la cambia');
  assert.equal(pasa('PUT', B, 20), true, 'el que opera, sí: poner, cambiar y sacar');
  // Sacarla vuelve el precio y los bultos a los del remito; la respuesta trae la lista entera.
  const db = base([R('A', BLANCO, 70, 5300)]);
  let r = CONS.atenderGuardarEquivalencia(db, X7, { id: 20 });
  assert.deepEqual(r.body.data, { ...X7, equivalencias: [{ ...X7, actualizado_en: r.body.data.equivalencias[0].actualizado_en }] });
  r = CONS.atenderGuardarEquivalencia(db, { ...X7, n: null }, { id: 20 });
  assert.deepEqual(r.body.data, { familia: 'MELON', producto: BLANCO, op: null, n: null, equivalencias: [] });
  const [f] = CONS.leerFilas(db, {});
  assert.deepEqual([f.cantidad, f.precio, f.eq_op], [70, 5300, undefined]);
  assert.equal(CONS.atenderGuardarEquivalencia(db, { ...X7, n: 5000 }, { id: 20 }).status, 400);
  assert.deepEqual(CONS.atenderEquivalencias(db).body.data, { equivalencias: [] });
});

// ══ 2 · LA PANTALLA ═══════════════════════════════════════════════════════════════════
// Una función de panel.html por su firma, balanceando llaves.
function fuente(firma) {
  const i = PANEL.indexOf(firma);
  assert.ok(i >= 0, 'no está en el panel: ' + firma);
  let prof = 0, k = PANEL.indexOf('{', i);
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}') { prof--; if (prof === 0) break; }
  }
  return PANEL.slice(i, k + 1);
}
const sgNorm = new Function(fuente('function sgNorm(') + '\nreturn sgNorm;')();
const escH = new Function(fuente('function escH(') + '\nreturn escH;')();
const desH = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const NUM = new Function(fuente('function cprPlata(') + '\n' + fuente('function cprCant(') + '\nreturn { cprPlata: cprPlata, cprCant: cprCant };')();
const CONSTANTES = [...PANEL.matchAll(/\nvar CPR_[A-Z_]+ = [^\n]*;/g)].map((m) => m[0]).join('');
const ESTADO = ['var CPR = {', 'var CPRA = {', 'var CPRAR = {', 'var CPREQ = {'].map((x) => trozo(PANEL, x, '};')).join('\n');
const estado = () => new Function(ESTADO + '\nreturn { CPR: CPR, CPRA: CPRA, CPRAR: CPRAR, CPREQ: CPREQ };')();
const clases = (inicial = '') => {
  const s = new Set(String(inicial).split(/\s+/).filter(Boolean));
  return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c),
    toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); } };
};
const VENTANA = trozo(PANEL, '<div class="ab-modal-overlay" id="cpr-eq-modal">', '<!-- ══');
const SEG_OP = [...trozo(VENTANA, '<div class="cpr-seg" id="cpr-eq-op">', '</div>').matchAll(/<button([^>]*)>([^<]*)<\/button>/g)]
  .map((m) => ({ attrs: Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])), texto: m[2] }));

// Un panel chiquito: las funciones pedidas, el estado y un DOM de mentira. Lo que no se incluye y se llama va en
// `stubs` (y queda anotado en `llamadas`, igual que los toast, los confirm y los closeMB).
function panel(fns, { CPR = estado().CPR, CPRA = estado().CPRA, CPREQ = estado().CPREQ, puede = true, api = null, stubs = {}, confirma = () => true } = {}) {
  const dom = {};
  const el = (id) => dom[id] || (dom[id] = { id, value: '', innerHTML: '', textContent: '', title: '', disabled: false, style: {},
    classList: clases(), focus() { document.activeElement = this; }, select() {}, querySelectorAll: () => [] });
  const llamadas = [], pedidos = [];
  const st = {};
  for (const [n, f] of Object.entries(stubs)) st[n] = (...a) => { llamadas.push([n, ...a]); return f(...a); };
  const botonesOp = SEG_OP.map((b) => ({ textContent: b.texto, disabled: false, classList: clases(b.attrs.class),
    getAttribute: (k) => (k in b.attrs ? b.attrs[k] : null), onclick: b.attrs.onclick }));
  const document = { activeElement: null, querySelectorAll: (s) => (s === '#cpr-eq-op button' ? botonesOp : []), querySelector: () => null };
  const env = {
    CPR, CPRA, CPREQ, eid: el, escH, sgNorm, cprPlata: NUM.cprPlata, cprCant: NUM.cprCant,
    lnbPuedeOperar: (m) => m === 'sg-precios' && puede,
    toast: (...a) => { llamadas.push(['toast', ...a]); },
    closeMB: (id) => { llamadas.push(['closeMB', id]); el(id).classList.remove('on'); },
    plaFechaTxt: (f) => f,
    confirm: (m) => { llamadas.push(['confirm', m]); return confirma(m); },
    document, window: { innerWidth: 1400 },
    localStorage: { getItem: () => null, setItem() {} },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
    api: (url, method, body) => { pedidos.push({ url, method, body }); return Promise.resolve(api ? api(url, method, body) : { ok: true, data: {} }); },
    ...st,
  };
  const cuerpo = CONSTANTES + '\n' + fns.map((f) => fuente('function ' + f + '(')).join('\n') + '\nreturn {' + fns.join(',') + '};';
  const f = new Function(...Object.keys(env), cuerpo)(...Object.values(env));
  return { ...f, el, dom, llamadas, pedidos, botonesOp, CPR, CPRA, CPREQ, document };
}
const tic = () => new Promise((r) => setTimeout(r, 0));
const toasts = (p) => p.llamadas.filter((x) => x[0] === 'toast');
// Lo que hace un clic: corre el onclick escrito en el HTML, con `this` = el elemento.
const clic = (p, codigo, este = {}) => {
  const fns = Object.entries(p).filter(([k, v]) => /^cpr/.test(k) && typeof v === 'function');
  return new Function(...fns.map((x) => x[0]), 'event', 'return function(){ ' + desH(codigo) + ' };')(
    ...fns.map((x) => x[1]), { key: 'Enter', stopPropagation() { clic.paro = true; } }).call(este);
};

// ── el mapa ──────────────────────────────────────────────────────────────────────────────
const HELPERS = ['cprClPorClave', 'cprClDe', 'cprClSueltos', 'cprClUnidades', 'cprClElegidos', 'cprClNombre', 'cprClMiembros', 'cprClColumnas'];
const ARBOL = ['cprArbol', 'cprCelda', 'cprSumar', 'cprPrecio', 'cprLunes', 'cprSemanaTxt', 'cprDiaTxt', 'cprOrdenCols', 'cprVolumen'];
const FILA = ['cprFila', 'cprAbierto', 'cprCanasta', 'cprPct', 'cprCanastaTxt', 'cprDesvio', 'cprColor', 'cprNombre', 'cprPromTxt', 'cprRestoTxt', 'cprEqTxt'];
const AR_FNS = ['cprArbolGrupos', 'cprArValidar', 'cprArSelGrupo', 'cprArVacio', 'cprArComoArmar', 'cprArSinRemitos', 'cprArLeyenda',
  'cprArPorId', 'cprArClave', 'cprArMapa'];
const MAPA_FNS = [...HELPERS, ...ARBOL, ...FILA, ...AR_FNS, 'cprPintar', 'cprKpis', 'cprLeyenda', 'cprDet', 'cprDetVal', 'cprDetValCuenta', 'spMontoTexto', 'spMontoValor', 'cprAcuNota', 'cprEqNota', 'cprOcultosBarra',
  'cprOcultoTxt', 'cprEsconder', 'cprClComoArmar', 'cprDentroCl', 'cprDentroArbol', 'cprDentroVacio', 'cprDentroSeFue', 'cprColNombre', 'cprDentroMax',
  'cprDentroOyente'];
const MAPA_STUBS = { cprOcultosGuardar() {}, cprArAbrir() {}, cprFilas() {}, cprEqDesdeFila() {} };
const padron = (claves) => ({ clientes: claves.map((k) => ({ clave: k, nombre: 'Cliente ' + k, bultos: 1 })) });
// El mapa pintado con lo que manda /datos, por familias, abierto hasta el día.
const pintado = (filas, { puede = true, nivel = 3 } = {}) => {
  const p = panel(MAPA_FNS, { CPR: Object.assign(estado().CPR, { info: padron(['A', 'B', 'C', 'D']), seguidos: ['A', 'B', 'C', 'D'],
    filas: 'familias', nivel, datos: filas }), stubs: MAPA_STUBS, puede });
  p.cprPintar();
  return p;
};
// Los renglones del mapa como se ven: el nivel, el HTML, el nombre y los casilleros (sin el nombre ni el Promedio).
const renglones = (p) => p.el('cpr-mapa').innerHTML.split('<tr class="cpr-l').slice(1).map((t) => {
  const celda = /<td class="cpr-n"[^>]*>(.*?)<\/td>/.exec(t)[1];
  return { nivel: Number(t[0]), html: t, celda,
    texto: celda.replace(/<button[^>]*>.*?<\/button>/g, '').replace(/<span class="cpr-car">[^<]*<\/span>/, '').replace(/<[^>]+>/g, ''),
    // Uno por columna, también el vacío de quien no llevó («·»).
    casilleros: t.split('<td ').slice(2).filter((x) => !x.startsWith('class="cpr-c cpr-prom"')) };
});

test('«al pasar el mouse por el renglón de un producto aparece EQ, al lado del 🙈»: sólo en el renglón del producto, y sólo para quien puede ponerla', () => {
  dice('<li>Al pasar el mouse por el renglón de un producto aparece <b>EQ</b>, al lado del 🙈. Se toca, se elige <b>× Multiplicar</b> o <b>÷ Dividir</b>, se escribe el número y se guarda.');
  const db = base(CARGA());
  const rs = renglones(pintado(datos(db)));
  const deNivel = (n) => rs.filter((r) => r.nivel === n);
  assert.deepEqual(deNivel(1).map((r) => r.texto), [BLANCO, AMARILLO]);
  for (const r of deNivel(1)) {
    const b = /<button class="cpr-esc"[^>]*>🙈<\/button><button class="cpr-eqb" onclick="([^"]*)" title="([^"]*)">EQ<\/button><span class="cpr-car">/.exec(r.celda);
    assert.ok(b, 'al lado del 🙈: ' + r.celda);
    assert.match(b[1], /^event\.stopPropagation\(\);cprEqDesdeFila\(\d+\)$/, 'el clic no abre ni cierra el renglón');
    assert.match(desH(b[2]), /multiplicar o dividir el precio de este producto/);
  }
  // En la familia (muchos productos) y en las semanas y los días (el mismo producto de arriba), no.
  assert.ok(rs.filter((r) => r.nivel !== 1).every((r) => !r.html.includes('cpr-eqb')));
  assert.ok(deNivel(2).length && deNivel(3).length);
  // Aparece al pasar el mouse, como el 🙈.
  assert.match(PANEL, /#sec-sg-precios \.cpr-eqb\{float:right;[^}]*opacity:0;/);
  assert.match(PANEL, /#sec-sg-precios tr:hover \.cpr-eqb\{opacity:\.85\}/);
  // El que sólo puede mirar no ve el botón de un producto sin EQ.
  assert.ok(renglones(pintado(datos(db), { puede: false })).every((r) => !r.html.includes('cpr-eqb')));
  // El botón lleva el número del renglón, y la ventana lee la familia y el producto de sus remitos, tal cual.
  const p = pintado(datos(db));
  const llamado = [];
  const ab = panel(['cprEqDesdeFila'], { CPR: p.CPR, stubs: { cprEqAbrir: (...a) => llamado.push(a) } });
  const i = p.CPR.nodos.findIndex((n) => n.nivel === 1 && n.label === BLANCO);
  ab.cprEqDesdeFila(i);
  assert.equal(llamado.length, 1);
  assert.deepEqual(llamado[0].slice(0, 2), ['MELON', BLANCO]);
  assert.equal(llamado[0][2].length, 4, 'sus remitos del mapa, de muestra');
  ab.cprEqDesdeFila(p.CPR.nodos.findIndex((n) => n.nivel === 0));
  assert.equal(llamado.length, 1, 'el renglón de una familia no abre nada');
});

test('«el producto con EQ lo dice en su renglón («EQ ×7»), siempre a la vista»; el que sólo mira también la ve', () => {
  const db = base(CARGA());
  PAR.guardarEquivalencia(db, X7, 5);
  for (const puede of [true, false]) {
    const rs = renglones(pintado(datos(db), { puede }));
    const bl = rs.find((r) => r.nivel === 1 && r.texto === BLANCO);
    const b = /<button class="cpr-eqb si" onclick="event\.stopPropagation\(\);cprEqDesdeFila\(\d+\)" title="([^"]*)">EQ ×7<\/button>/.exec(bl.celda);
    assert.ok(b, bl.celda);
    assert.match(desH(b[1]), puede ? /Clic para cambiarla o sacarla\.$/ : /Clic para verla\.$/);
    // Sus semanas y sus días también lo dicen, en el globito.
    const sem = rs.filter((r) => r.nivel >= 2 && r.html.includes('EQ ×7'));
    assert.ok(sem.length >= 2, 'el globito de sus semanas y días');
    assert.ok(rs.filter((r) => r.nivel === 1 && r.texto === AMARILLO).every((r) => !r.html.includes('EQ ×')));
  }
  assert.match(PANEL, /#sec-sg-precios \.cpr-eqb\.si\{opacity:1;/);
  // La leyenda lo explica, sólo si algún producto tiene una.
  const con = pintado(datos(db)).el('cpr-ley').innerHTML;
  assert.match(con, /<span>EQ: el producto tiene equivalencia; su precio y sus bultos van pasados para compararlo, y lo cobrado es lo mismo<\/span>/);
  PAR.guardarEquivalencia(db, { ...X7, n: '' }, 5);
  assert.ok(!pintado(datos(db)).el('cpr-ley').innerHTML.includes('EQ:'));
});

test('«en el mapa, lo que compara a un cliente con los demás no cambia: el color, el %, la ★ y la canasta salen igual; cambian el precio que se lee, los bultos, el precio promedio de la familia y el orden por volumen»', () => {
  dice('<li>En el mapa, lo que compara a un cliente con los demás <b>no cambia</b>: el color, el %, la ★ y la canasta salen igual, porque todo el producto se pasa por el mismo número. Cambian el precio que se lee, los bultos, el precio promedio de la familia y el orden por volumen. En el análisis, el producto pesa por sus bultos pasados: la base se cuenta en bultos, así que con menos bultos un cliente puede quedar con <b>poca base</b> (en hueco).</li>');
  const db = base(CARGA());
  const sinR = renglones(pintado(datos(db), { nivel: 1 }));
  const sinCols = pintado(datos(db), { nivel: 1 }).CPR.cols.slice();
  PAR.guardarEquivalencia(db, X7, 5);
  const p = pintado(datos(db), { nivel: 1 });
  const conR = renglones(p);
  // El orden por volumen: sin EQ el blanco (700 unidades) va arriba del amarillo (200 cajas); con EQ, abajo (100 cajas).
  assert.deepEqual(sinR.map((r) => r.texto), ['MELON', BLANCO, AMARILLO]);
  assert.deepEqual(conR.map((r) => r.texto), ['MELON', AMARILLO, BLANCO]);
  // Y las columnas: D, el que más unidades llevó, pasa del primero al tercero.
  assert.deepEqual(sinCols, ['D', 'A', 'B', 'C']);
  assert.deepEqual(p.CPR.cols, ['A', 'B', 'D', 'C']);
  // Lo que compara: el color, el ▲▼ % y la ★ de cada casillero, por cliente.
  const compara = (r, cols) => Object.fromEntries(r.casilleros.map((c, j) => [cols[j],
    [(/style="background:[^"]*"/.exec(c) || [''])[0], (/[▲▼]\d+%/.exec(c) || [''])[0], c.startsWith('class="cpr-c cpr-max"') ? '★' : '']]));
  const fila = (rs, t) => rs.find((r) => r.texto === t);
  for (const t of ['MELON', BLANCO, AMARILLO]) {
    assert.deepEqual(compara(fila(conR, t), p.CPR.cols), compara(fila(sinR, t), sinCols), t);
  }
  // La canasta de la familia, cliente por cliente: el mismo índice.
  const can = (q) => q.cprCanasta(q.CPR.nodos.find((n) => n.nivel === 0), q.CPR.cols);
  const c0 = can(pintado((() => { const d = base(CARGA()); return datos(d); })(), { nivel: 1 })), c1 = can(p);
  for (const k of ['A', 'B', 'C', 'D']) assert.ok(Math.abs(c0[k].indice - c1[k].indice) < 1e-12, k);
  // Lo que se lee sí cambia: el precio del blanco, por caja, y sus bultos.
  const bl = fila(conR, BLANCO).casilleros[p.CPR.cols.indexOf('A')];
  assert.ok(bl.includes('<div class="cpr-p">' + NUM.cprPlata(37100) + '</div>') && bl.includes('50 b.'), bl);
  // Y el precio promedio de la familia (que mezcla todo): A llevaba 350 unidades y 100 cajas; ahora, 150 cajas.
  const famA = (rs, cols) => fila(rs, 'MELON').casilleros[cols.indexOf('A')];
  assert.ok(famA(sinR, sinCols).includes(NUM.cprPlata((350 * 5300 + 100 * 40000) / 450)));
  assert.ok(famA(conR, p.CPR.cols).includes(NUM.cprPlata((350 * 5300 + 100 * 40000) / 150)));
});

// ── la ventana ───────────────────────────────────────────────────────────────────────────
const VENTANA_FNS = ['cprEqTxt', 'cprEqCargar', 'cprEqGuardarLista', 'cprEqPoner', 'cprEqMuestra', 'cprEqAbrir', 'cprEqElegir', 'cprEqDe', 'cprEqOtro', 'cprEqOp',
  'cprEqOpPintar', 'cprEqLeer', 'cprEqPrevia', 'cprEqGuardar', 'cprEqQuitar', 'cprEqMandar', 'cprEqRefrescar', 'cprEqProductos', 'cprEqPintarLista',
  'cprArClave', 'cprArCargar', 'cprArGuardarLista', 'cprEqEnCamino', 'cprEqLeerProductos', 'cprEqCabeza', 'cprEqAlDia', 'cprEqReleer',
  'cprEqTomarProductos', 'cprEqEditorAlDia', 'cprEqEscribio'];
// Lo que contesta el servidor de verdad a lo que pide la ventana.
const servidor = (db) => (url, method, body) => {
  const cuerpo = body == null ? {} : JSON.parse(JSON.stringify(body));   // por el cable
  if (url === '/api/sg/precios/analisis/equivalencias' && method == null) return CONS.atenderEquivalencias(db).body;
  if (url === '/api/sg/precios/analisis/equivalencia' && method === 'PUT') return CONS.atenderGuardarEquivalencia(db, cuerpo, { id: 5 }).body;
  if (url === '/api/sg/precios/analisis/articulos' && method == null) return CONS.atenderArticulos(db).body;
  if (url === '/api/sg/precios' && method == null) return { ok: true, data: handler("router.get('/',", db)({}) };
  throw new Error('la ventana pidió algo que no existe: ' + method + ' ' + url);
};
// Lo de la pantalla de atrás que la ventana pone al día (y lo que repinta cprArReleer si cambiaron los grupos).
const VENTANA_STUBS = { cprCargarDatos() {}, cprAnPedir() {}, cprChips() {}, cprArValidar() {}, cprArSelGrupo() {}, cprAnArtSel() {}, cprPintar() {} };
const ventana = (db, o = {}) => panel(VENTANA_FNS, { api: servidor(db), stubs: VENTANA_STUBS, ...o });
// Los productos para elegir, como se leen: «producto [EQ ×7] bultos».
const filasElegir = (v) => [...v.el('cpr-eq-prods').innerHTML.matchAll(/<span class="cpr-eq-fam">[^<]* · <\/span>([^<]+)<\/span>(?:<span class="cpr-eq-tag">([^<]*)<\/span>)?<span class="cpr-eq-b">([^<]+)<\/span>/g)]
  .map((m) => m[1] + (m[2] ? ' ' + m[2] : '') + ' ' + m[3]);
// Escribir en el buscador de los productos: lo que hace su oninput, tal cual está en la ventana.
const ON_BUSCAR = /<input type="text" id="cpr-eq-buscar"[^>]*oninput="([^"]*)"/.exec(VENTANA)[1];
const buscar = (v, txt) => { v.el('cpr-eq-buscar').value = txt; clic(v, ON_BUSCAR); };
// Escribir el número y apretar × o ÷: lo que hacen su oninput y su onclick, tal cual están en la ventana.
const ON_N = /<input type="number" id="cpr-eq-n"[^>]*oninput="([^"]*)"/.exec(VENTANA)[1];
const escribir = (v, txt) => { v.el('cpr-eq-n').value = txt; clic(v, ON_N); };
const apretar = (v, op) => clic(v, v.botonesOp.find((b) => b.getAttribute('data-op') === op).onclick);
// La lista de abajo, como se lee: «producto [su marca] EQ».
const pintadas = (v) => [...v.el('cpr-eq-lista').innerHTML.matchAll(/<div class="cpr-eq-it">.*?<\/span>([^<]+?)\s*(?:<small[^>]*>([^<]*)<\/small>)?<\/span><span class="cpr-eq-tag">EQ ([^<]+)<\/span>/g)]
  .map((m) => m[1] + (m[2] ? ' [' + m[2] + ']' : '') + ' ' + m[3]);
// Un remito más en la base, como lo guarda la carga.
const agregar = (db, r) => db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion, familia, producto,
    envase, cantidad, precio, total) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(r.cliente, r.clave, r.remito, r.fecha, r.partida,
  r.familia + ' ' + r.producto, r.familia, r.producto, r.envase, r.cantidad, r.precio, r.total);

test('«antes de guardar se ve cómo queda: el precio promedio y los bultos, antes y después»; guardar manda el número como número y vuelve a pedir el comparador', async () => {
  dice('Antes de guardar se ve cómo queda: el precio promedio y los bultos, antes y después.');
  const db = base([R('A', BLANCO, 3304, 5300)]);
  const v = ventana(db);
  // Desde el renglón: con sus remitos del mapa de muestra.
  v.cprEqAbrir('MELON', BLANCO, CONS.leerFilas(db, {}));
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'));
  await tic();
  assert.equal(v.el('cpr-eq-editor').style.display, '');
  assert.equal(v.el('cpr-eq-elegir').style.display, 'none');
  assert.equal(v.el('cpr-eq-prod').innerHTML, '<span class="cpr-eq-fam">MELON · </span>' + BLANCO);
  assert.match(v.el('cpr-eq-dato').innerHTML, /<b>3\.304 bultos<\/b> a <b>\$ 5\.300<\/b> de promedio\./);
  // Multiplicar, de entrada; se escribe el 7 y se ve cómo queda.
  assert.deepEqual(v.botonesOp.map((b) => [b.textContent, b.classList.contains('on')]), [['× Multiplicar', true], ['÷ Dividir', false]]);
  v.el('cpr-eq-n').value = '7';
  v.cprEqPrevia();
  const pv = v.el('cpr-eq-previa').innerHTML;
  assert.ok(pv.includes('<div><span>Precio promedio</span>$ 5.300 ×7 = <b>$ 37.100</b></div>'), pv);
  assert.ok(pv.includes('<div><span>Bultos</span>3.304 ÷7 = <b>472</b></div>'), pv);
  assert.ok(pv.includes('Lo cobrado es lo mismo.'));
  // Dividir lo da vuelta.
  clic(v, v.botonesOp[1].onclick);
  assert.ok(v.el('cpr-eq-previa').innerHTML.includes('$ 5.300 ÷7 = <b>$ 757</b>'));
  clic(v, v.botonesOp[0].onclick);
  // Fuera de rango, lo dice y no manda nada.
  v.el('cpr-eq-n').value = '1001';
  v.cprEqPrevia();
  assert.match(v.el('cpr-eq-previa').innerHTML, /entre 0,01 y 1\.000/);
  v.cprEqGuardar();
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 0);
  // Guardar: el número va como número.
  v.el('cpr-eq-n').value = '7';
  await v.cprEqGuardar();
  const put = v.pedidos.find((x) => x.method === 'PUT');
  assert.deepEqual(put, { url: '/api/sg/precios/analisis/equivalencia', method: 'PUT', body: { familia: 'MELON', producto: BLANCO, op: 'x', n: 7 } });
  assert.equal(typeof put.body.n, 'number', '«1.000» como texto el servidor lo leería 1, y eso es sacarla');
  assert.deepEqual(PAR.listaEquivalencias(db).map((e) => [e.op, e.n]), [['x', 7]]);
  // Se cierra, avisa, y el comparador se vuelve a pedir: cambiaron precios y bultos.
  assert.ok(v.llamadas.some((x) => x[0] === 'closeMB' && x[1] === 'cpr-eq-modal'));
  assert.match(toasts(v).at(-1)[1], /^MELON · BLANCO UNIDAD: equivalencia ×7\. El comparador ya la usa\.$/);
  assert.ok(v.llamadas.some((x) => x[0] === 'cprCargarDatos'));
  assert.match(fuente('function cprEqRefrescar('), /cprCargarDatos\(\);\r?\n    if \(CPR\.vista === 'an'\) cprAnPedir\(\);/);
});

test('se abre en blanco, va a la equivalencia que tiene, y sacarla pide confirmar y manda n vacío', async () => {
  const db = base([R('A', BLANCO, 70, 5300), R('A', AMARILLO, 10, 40000)]);
  PAR.guardarEquivalencia(db, X7, 5);
  const v = ventana(db);
  v.el('cpr-eq-n').value = '99';
  v.el('cpr-eq-msg').textContent = 'lo de antes';
  // Desde el botón de arriba: a elegir el producto, con la lista de las que hay.
  v.cprEqAbrir();
  assert.equal(v.el('cpr-eq-n').value, '', 'en blanco');
  assert.equal(v.el('cpr-eq-msg').textContent, '');
  await tic();
  assert.equal(v.el('cpr-eq-elegir').style.display, '');
  assert.equal(v.el('cpr-eq-editor').style.display, 'none');
  assert.match(v.el('cpr-eq-lista').innerHTML, /<span class="cpr-eq-fam">MELON · <\/span>BLANCO UNIDAD<\/span><span class="cpr-eq-tag">EQ ×7<\/span><button class="btn bo bs" data-f="MELON" data-p="BLANCO UNIDAD" onclick="cprEqDe\(this\)">Cambiar<\/button>/);
  // La búsqueda: los productos de lo cargado, cada uno con su EQ.
  v.el('cpr-eq-buscar').value = 'amar';
  v.cprEqProductos();
  assert.equal((v.el('cpr-eq-prods').innerHTML.match(/<button class="cpr-eq-p"/g) || []).length, 1);
  v.el('cpr-eq-buscar').value = '';
  v.cprEqProductos();
  assert.match(v.el('cpr-eq-prods').innerHTML, /BLANCO UNIDAD<\/span><span class="cpr-eq-tag">EQ ×7<\/span><span class="cpr-eq-b">10 b\.<\/span>/);
  // Elegido: con su ×7 puesto, y el botón de sacarla.
  v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': BLANCO })[k] });
  assert.equal(v.el('cpr-eq-n').value, '7');
  assert.equal(v.el('cpr-eq-quitar').style.display, '');
  assert.match(v.el('cpr-eq-prod').innerHTML, /<span class="cpr-eq-tag">EQ ×7<\/span>/);
  // Guardar lo mismo no manda nada.
  v.cprEqGuardar();
  assert.equal(v.el('cpr-eq-msg').textContent, 'No hay cambios para guardar.');
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 0);
  // Sacarla: pregunta, manda n vacío y el producto queda sin EQ.
  await v.cprEqQuitar();
  assert.match(v.llamadas.find((x) => x[0] === 'confirm')[1], /^¿Sacar la equivalencia de MELON · BLANCO UNIDAD\?/);
  assert.deepEqual(v.pedidos.find((x) => x.method === 'PUT').body, { familia: 'MELON', producto: BLANCO, op: 'x', n: null });
  assert.deepEqual(PAR.listaEquivalencias(db), []);
  assert.match(toasts(v).at(-1)[1], /quedó sin equivalencia\.$/);
  // Si el servidor no la toma, la ventana queda abierta con el error.
  const w = ventana(base([R('A', BLANCO, 70, 5300)]), { api: () => ({ ok: false, error: 'Ese producto no está en lo cargado' }) });
  w.CPREQ.fam = 'MELON'; w.CPREQ.prod = BLANCO;
  w.el('cpr-eq-n').value = '7';
  w.el('cpr-eq-modal').classList.add('on');
  await w.cprEqGuardar();
  assert.ok(w.el('cpr-eq-modal').classList.contains('on'));
  assert.match(w.el('cpr-eq-msg').innerHTML, /Ese producto no está en lo cargado/);
});

test('el que sólo puede mirar abre la ventana y ve la equivalencia, pero no la cambia', async () => {
  const db = base([R('A', BLANCO, 70, 5300)]);
  PAR.guardarEquivalencia(db, X7, 5);
  assert.match(VENTANA, /<div class="cpr-an-aviso" id="cpr-eq-solo" style="display:none">Podés mirarlas, pero no cambiarlas: poner una equivalencia pide poder operar el comparador\.<\/div>/);
  const v = ventana(db, { puede: false });
  v.cprEqAbrir('MELON', BLANCO);
  await tic();
  assert.equal(v.el('cpr-eq-solo').style.display, '');
  assert.equal(v.el('cpr-eq-n').value, '7');
  assert.equal(v.el('cpr-eq-n').disabled, true);
  assert.equal(v.el('cpr-eq-guardar').style.display, 'none');
  assert.equal(v.el('cpr-eq-quitar').style.display, 'none');
  assert.ok(v.botonesOp.every((b) => b.disabled));
  v.cprEqGuardar();
  v.cprEqQuitar();
  v.cprEqOp('/');
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 0);
  assert.equal(v.CPREQ.op, 'x');
  // Desde arriba, sin buscador: la lista, con «Ver».
  const w = ventana(db, { puede: false });
  w.cprEqAbrir();
  await tic();
  assert.equal(w.el('cpr-eq-elegir').style.display, 'none');
  assert.match(w.el('cpr-eq-lista').innerHTML, />Ver<\/button>/);
});

test('un guardado que vuelve tarde no toca la ventana si ya muestra otro producto: avisa con el nombre del suyo; y no se manda dos veces', async () => {
  // El PUT del blanco se demora. «llega»: el servidor lo recibe tarde (lo guarda recién al soltarlo). «vuelve»: lo guarda
  // en el momento, pero la respuesta vuelve tarde. Lo demás, en el momento.
  const armar = (db, modo = 'llega') => {
    const real = servidor(db), w = { suelta: null };
    w.v = ventana(db, { api: (url, method, body) => {
      if (!(method === 'PUT' && body.producto === BLANCO)) return real(url, method, body);
      const ya = modo === 'vuelve' ? real(url, method, body) : null;
      return new Promise((ok) => { w.suelta = (r) => ok(r || ya || real(url, method, body)); });
    } });
    return w;
  };
  const dos = () => base([R('A', BLANCO, 70, 5300), R('A', AMARILLO, 10, 40000)]);
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const enLista = (v) => v.CPR.eqLista.map((e) => e.producto + ' ' + e.op + e.n);
  const guardados = (db) => PAR.listaEquivalencias(db).map((e) => e.producto + ' ' + e.op + e.n);
  const blancoX7 = async (v) => {
    v.cprEqAbrir('MELON', BLANCO);
    await tic();
    v.el('cpr-eq-n').value = '7';
    v.cprEqGuardar();
  };

  // 1) El blanco ×7, y Enter otra vez mientras tanto no manda otro. Se cierra con la × y se abre con el amarillo, se
  // escribe un 2; vuelve el del blanco: se avisa con su nombre, y la ventana sigue con el amarillo y el 2.
  let db = dos(), w = armar(db), v = w.v;
  await blancoX7(v);
  v.cprEqGuardar();
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 1, 'lo mismo no se manda dos veces');
  assert.equal(v.el('cpr-eq-msg').textContent, 'Esperá: todavía se está guardando.', 'y lo dice');
  assert.equal(v.el('cpr-eq-guardar').disabled, true);
  v.el('cpr-eq-modal').classList.remove('on');   // la ×
  v.cprEqAbrir('MELON', AMARILLO);
  await tic();
  v.el('cpr-eq-n').value = '2';
  assert.equal(v.el('cpr-eq-guardar').disabled, false, 'el Guardar del amarillo anda');
  assert.equal(v.el('cpr-eq-msg').textContent, '');
  w.suelta();
  await tic();
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'), 'no la cerró');
  assert.equal(v.llamadas.filter((x) => x[0] === 'closeMB').length, 0);
  assert.deepEqual([v.CPREQ.prod, v.el('cpr-eq-n').value, v.el('cpr-eq-msg').textContent, v.el('cpr-eq-guardar').disabled], [AMARILLO, '2', '', false]);
  assert.match(toasts(v).at(-1)[1], /^MELON · BLANCO UNIDAD: equivalencia ×7\. El comparador ya la usa\.$/);
  assert.deepEqual(enLista(v), [BLANCO + ' x7'], 'la lista de acá, al día');
  // Guardar el amarillo, ahora sí, la cierra.
  v.cprEqGuardar();
  await tic();
  assert.ok(!v.el('cpr-eq-modal').classList.contains('on'));
  assert.deepEqual(enLista(v), [AMARILLO + ' x2', BLANCO + ' x7']);

  // 2) Con los dos en camino, la lista de acá queda con los dos, llegue primero al servidor el que llegue y vuelva
  // primero la respuesta que vuelva: cada respuesta pone lo de su producto, no la lista entera que trae.
  for (const modo of ['llega', 'vuelve']) {
    db = dos(); w = armar(db, modo); v = w.v;
    await blancoX7(v);
    v.el('cpr-eq-modal').classList.remove('on');
    v.cprEqAbrir('MELON', AMARILLO);
    await tic();
    v.el('cpr-eq-n').value = '2';
    v.cprEqGuardar();
    await tic();
    w.suelta();
    await tic();
    assert.deepEqual(guardados(db), [AMARILLO + ' x2', BLANCO + ' x7'], modo);
    assert.deepEqual(enLista(v), [AMARILLO + ' x2', BLANCO + ' x7'], modo);
  }

  // 3) Elegido otro desde la lista de abajo, sin «← Otro producto», pasa lo mismo: ni se cierra ni le habla al amarillo
  // de lo del blanco. Aunque el amarillo ya tenga el mismo ×7 que se mandó para el blanco.
  db = dos();
  PAR.guardarEquivalencia(db, { familia: 'MELON', producto: AMARILLO, op: 'x', n: 7 }, 5);
  w = armar(db); v = w.v;
  await blancoX7(v);
  elegir(v, AMARILLO);
  assert.equal(v.el('cpr-eq-n').value, '7');
  assert.equal(v.el('cpr-eq-guardar').disabled, false, 'el Guardar del amarillo anda');
  w.suelta();
  await tic();
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'), 'no la cerró');
  assert.deepEqual([v.CPREQ.prod, v.el('cpr-eq-msg').textContent], [AMARILLO, '']);

  // 4) «← Otro producto» mientras tanto, y el del blanco no se guarda: el error va en un aviso con su nombre, no en la
  // ventana del amarillo.
  db = dos(); w = armar(db); v = w.v;
  await blancoX7(v);
  v.cprEqOtro();
  elegir(v, AMARILLO);
  assert.equal(v.el('cpr-eq-guardar').disabled, false, 'el Guardar del amarillo anda');
  w.suelta({ ok: false, error: 'Se cortó la luz' });
  await tic();
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'));
  assert.ok(!v.el('cpr-eq-msg').innerHTML.includes('Se cortó'), v.el('cpr-eq-msg').innerHTML);
  assert.deepEqual(toasts(v).at(-1).slice(1), ['MELON · BLANCO UNIDAD: la equivalencia no se guardó. Se cortó la luz', 'er']);

  // 5) Sin moverse de la ventana, el error sí va en ella (y el aviso, sin repetir el producto), y se puede volver a probar.
  db = dos(); w = armar(db); v = w.v;
  await blancoX7(v);
  w.suelta({ ok: false, error: 'Se cortó la luz' });
  await tic();
  assert.match(v.el('cpr-eq-msg').innerHTML, /⚠️ Se cortó la luz/);
  assert.deepEqual(toasts(v).at(-1).slice(1), ['Se cortó la luz', 'er']);
  assert.equal(v.el('cpr-eq-guardar').disabled, false);
  v.cprEqGuardar();
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 2);
});

test('lo que vuelve con la ventana en otra cosa la pone al día sin tocar lo escrito; y lo cambiado después de mandar no se pierde', async () => {
  // El primer PUT del blanco queda en camino hasta soltarlo (el servidor lo guarda recién ahí); los demás, en el momento.
  const armar = (db) => {
    const real = servidor(db), w = { suelta: null, puts: 0 };
    w.v = ventana(db, { api: (url, method, body) => (method === 'PUT' && body.producto === BLANCO && w.puts++ === 0
      ? new Promise((ok) => { w.suelta = () => ok(real(url, method, body)); }) : real(url, method, body)) });
    return w;
  };
  const conCinco = () => {
    const db = base([R('A', BLANCO, 70, 5300), R('A', AMARILLO, 10, 40000)]);
    PAR.guardarEquivalencia(db, { ...X7, n: 5 }, 5);
    return db;
  };
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const guardados = (db) => PAR.listaEquivalencias(db).map((e) => e.producto + ' ' + e.op + e.n);
  const mandarSiete = async (v) => {
    v.cprEqAbrir('MELON', BLANCO);
    await tic();
    v.el('cpr-eq-n').value = '7';
    v.cprEqGuardar();
  };

  // 1) El blanco tenía ×5. Se manda ×7 y, mientras tanto, se vuelve a elegir el blanco desde la lista de abajo: la
  // ventana pone el 5 de ese momento. Al volver, su EQ de ahora es ×7: la etiqueta, el botón de sacarla y el número,
  // que nadie tocó.
  let db = conCinco(), w = armar(db), v = w.v;
  await mandarSiete(v);
  elegir(v, BLANCO);
  assert.equal(v.el('cpr-eq-n').value, '5');
  w.suelta();
  await tic();
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'));
  assert.deepEqual(v.CPREQ.antes, { op: 'x', n: 7 });
  assert.equal(v.el('cpr-eq-prod').innerHTML, '<span class="cpr-eq-fam">MELON · </span>' + BLANCO + ' <span class="cpr-eq-tag">EQ ×7</span>');
  assert.equal(v.el('cpr-eq-quitar').style.display, '');
  assert.equal(v.el('cpr-eq-n').value, '7');
  v.cprEqGuardar();
  assert.equal(v.el('cpr-eq-msg').textContent, 'No hay cambios para guardar.');
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 1);
  // Lo mismo si después no se pudo volver a leer nada: lo que volvió ya alcanza para decirlo.
  db = conCinco();
  {
    const real = servidor(db);
    let suelta = null, falla = false;
    v = ventana(db, { api: (url, method, body) => {
      if (method === 'PUT') return new Promise((ok) => { suelta = () => { falla = true; ok(real(url, method, body)); }; });
      return falla && url !== '/api/sg/precios' ? {} : real(url, method, body);
    } });
    await mandarSiete(v);
    elegir(v, BLANCO);
    suelta();
    await tic();
    assert.deepEqual([v.CPREQ.antes, v.el('cpr-eq-n').value, v.el('cpr-eq-quitar').style.display], [{ op: 'x', n: 7 }, '7', '']);
    assert.match(v.el('cpr-eq-prod').innerHTML, /<span class="cpr-eq-tag">EQ ×7<\/span>$/);
  }
  // Si después de elegirlo se escribió otro número, ése queda, y guardarlo lo manda.
  db = conCinco(); w = armar(db); v = w.v;
  await mandarSiete(v);
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '9';
  w.suelta();
  await tic();
  assert.deepEqual([v.CPREQ.antes, v.el('cpr-eq-n').value], [{ op: 'x', n: 7 }, '9']);
  v.cprEqGuardar();
  await tic();
  assert.deepEqual(guardados(db), [BLANCO + ' x9']);
  // Uno que no tenía EQ, guardado y vuelto a elegir: aparece el botón de sacarla, y sacarla anda.
  db = base([R('A', BLANCO, 70, 5300)]); w = armar(db); v = w.v;
  await mandarSiete(v);
  v.cprEqOtro();
  elegir(v, BLANCO);
  assert.equal(v.el('cpr-eq-quitar').style.display, 'none');
  w.suelta();
  await tic();
  assert.equal(v.el('cpr-eq-quitar').style.display, '');
  v.cprEqQuitar();
  await tic();
  assert.deepEqual(guardados(db), []);

  // 2) En la lista para elegir, lo que vuelve se ve: la lista de abajo y los productos dicen ×7.
  db = conCinco(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  v.cprEqGuardar();
  v.cprEqOtro();
  assert.match(v.el('cpr-eq-lista').innerHTML, /BLANCO UNIDAD<\/span><span class="cpr-eq-tag">EQ ×5<\/span>/);
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×5 14 b.', AMARILLO + ' 10 b.']);
  w.suelta();
  await tic();
  assert.match(v.el('cpr-eq-lista').innerHTML, /BLANCO UNIDAD<\/span><span class="cpr-eq-tag">EQ ×7<\/span>/);
  assert.ok(!v.el('cpr-eq-lista').innerHTML.includes('EQ ×5'));
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 10 b.', AMARILLO + ' 10 b.'], 'con los bultos del ×7, cada uno en su lugar');
  buscar(v, '');
  assert.deepEqual(filasElegir(v), [AMARILLO + ' 10 b.', BLANCO + ' EQ ×7 10 b.'], 'y al volver a pintarlos, en el orden del ×7');

  // 3) Lo cambiado después de mandar no se pierde: Enter con otro número mientras tanto no manda nada (lo dice), y al
  // volver la ventana queda abierta, con lo escrito, diciendo que eso todavía no se guardó.
  db = base([R('A', BLANCO, 70, 5300)]); w = armar(db); v = w.v;
  await mandarSiete(v);
  v.el('cpr-eq-n').value = '8';
  v.cprEqGuardar();
  assert.equal(v.pedidos.filter((x) => x.method === 'PUT').length, 1);
  assert.equal(v.el('cpr-eq-msg').textContent, 'Esperá: todavía se está guardando.');
  w.suelta();
  await tic();
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'), 'el 8 todavía no se guardó');
  assert.equal(v.el('cpr-eq-msg').textContent, 'Se guardó ×7. Lo que cambiaste después todavía no está guardado: apretá Guardar.');
  assert.deepEqual([v.CPREQ.antes, v.el('cpr-eq-n').value, v.el('cpr-eq-guardar').disabled, v.el('cpr-eq-quitar').style.display],
    [{ op: 'x', n: 7 }, '8', false, '']);
  v.cprEqGuardar();
  await tic();
  assert.ok(!v.el('cpr-eq-modal').classList.contains('on'));
  assert.deepEqual(guardados(db), [BLANCO + ' x8']);
  // Volver a escribir lo de antes también es cambiarlo: no se pisa con lo que volvió.
  db = conCinco(); w = armar(db); v = w.v;
  await mandarSiete(v);
  v.el('cpr-eq-n').value = '5';
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-modal').classList.contains('on'), v.el('cpr-eq-n').value], [true, '5']);
  // Lo mismo con el × o ÷, y sacándola.
  db = base([R('A', BLANCO, 70, 5300)]); w = armar(db); v = w.v;
  await mandarSiete(v);
  v.cprEqOp('/');
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-modal').classList.contains('on'), v.CPREQ.op], [true, '/']);
  db = conCinco(); w = armar(db); v = w.v;
  v.cprEqAbrir('MELON', BLANCO);
  await tic();
  v.cprEqQuitar();
  v.el('cpr-eq-n').value = '3';
  w.suelta();
  await tic();
  assert.equal(v.el('cpr-eq-msg').textContent, 'Se sacó la equivalencia. Lo que cambiaste después todavía no está guardado: apretá Guardar.');
  assert.deepEqual([v.CPREQ.antes, v.el('cpr-eq-quitar').style.display, v.el('cpr-eq-n').value], [null, 'none', '3']);
});

test('si se vuelve a abrir mientras vuelve un guardado de antes, dice «Cargando…» hasta que termina de cargar: no aparece nada para tocar que la carga después deshaga', async () => {
  // El PUT del blanco queda en camino hasta soltarlo; al volver a abrir, también lo que lee la ventana (el servidor lo
  // contesta recién al soltarlo).
  const armar = (db, falla = false) => {
    const real = servidor(db), w = { put: null, gets: [], retener: false };
    w.v = ventana(db, { api: (url, method, body) => {
      if (method === 'PUT' && body.producto === BLANCO) return new Promise((ok) => { w.put = () => ok(real(url, method, body)); });
      if (method == null && w.retener && url !== '/api/sg/precios') return new Promise((ok) => {
        w.gets.push(() => ok(falla && url === '/api/sg/precios/analisis/equivalencias' ? {} : real(url, method, body)));
      });
      return real(url, method, body);
    } });
    w.soltarGets = () => w.gets.splice(0).forEach((f) => f());
    return w;
  };
  const datos = () => base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000)]);
  const guardados = (db) => PAR.listaEquivalencias(db).map((e) => e.producto + ' ' + e.op + e.n);
  // Desde el renglón del blanco, ×7; se cierra con la × antes de que vuelva, y se vuelve a abrir.
  const mandarYVolver = async (w, ...abrir) => {
    w.v.cprEqAbrir('MELON', BLANCO);
    await tic();
    w.v.el('cpr-eq-n').value = '7';
    w.v.cprEqGuardar();
    w.v.el('cpr-eq-modal').classList.remove('on');
    w.retener = true;
    w.v.cprEqAbrir(...abrir);
  };
  const CARGANDO = '<div class="cpr-eq-nota">Cargando…</div>';
  const vista = (v) => [v.el('cpr-eq-lista').innerHTML, v.el('cpr-eq-editor').style.display, v.el('cpr-eq-elegir').style.display];

  // 1) Desde 🔁 Equivalencias: vuelve el PUT mientras carga; se avisa, y la ventana sigue en «Cargando…», sin botones.
  let db = datos(), w = armar(db), v = w.v;
  await mandarYVolver(w);
  assert.deepEqual(vista(v), [CARGANDO, 'none', 'none']);
  w.put();
  await tic();
  assert.deepEqual(guardados(db), [BLANCO + ' x7']);
  assert.match(toasts(v).at(-1)[1], /^MELON · BLANCO UNIDAD: equivalencia ×7\. El comparador ya la usa\.$/);
  assert.deepEqual(vista(v), [CARGANDO, 'none', 'none'], 'nada para tocar mientras carga');
  // Cargada: a elegir, con el ×7 en la lista de abajo y en los productos.
  w.soltarGets();
  await tic();
  assert.deepEqual([v.el('cpr-eq-elegir').style.display, v.el('cpr-eq-editor').style.display, v.CPREQ.prod], ['', 'none', null]);
  assert.match(v.el('cpr-eq-lista').innerHTML, /BLANCO UNIDAD<\/span><span class="cpr-eq-tag">EQ ×7<\/span><button/);
  assert.deepEqual(filasElegir(v), [AMARILLO + ' 25 b.', BLANCO + ' EQ ×7 20 b.']);

  // 2) Desde el renglón del blanco: lo mismo, y al terminar va al blanco con su ×7.
  db = datos(); w = armar(db); v = w.v;
  await mandarYVolver(w, 'MELON', BLANCO);
  w.put();
  await tic();
  assert.deepEqual(vista(v), [CARGANDO, 'none', 'none']);
  w.soltarGets();
  await tic();
  assert.deepEqual([v.CPREQ.prod, v.el('cpr-eq-n').value, v.CPREQ.antes, v.el('cpr-eq-quitar').style.display], [BLANCO, '7', { op: 'x', n: 7 }, '']);

  // 3) Si la carga no pudo leer la lista, el error queda: la de acá puede estar vieja (otro usuario sacó la del amarillo).
  db = datos();
  PAR.guardarEquivalencia(db, { familia: 'MELON', producto: AMARILLO, op: 'x', n: 2 }, 5);
  w = armar(db, true); v = w.v;
  await mandarYVolver(w);
  PAR.guardarEquivalencia(db, { familia: 'MELON', producto: AMARILLO, op: 'x', n: '' }, 6);
  w.soltarGets();
  await tic();
  const ERROR = '<div class="cpr-eq-nota" style="color:var(--err,#dc2626)">No se pudo cargar</div>';
  assert.deepEqual(vista(v), [ERROR, 'none', 'none']);
  // Los productos sí se leyeron, y quedan (para «⭐ Artículos de interés»): el amarillo, sin el ×2 que le sacaron.
  assert.deepEqual(v.CPR.arProductos.map((p) => p.producto + ' ' + p.bultos), [BLANCO + ' 140', AMARILLO + ' 25']);
  w.put();
  await tic();
  assert.deepEqual(vista(v), [ERROR, 'none', 'none'], 'no ofrece «Cambiar» con la lista vieja');
});

test('con la ventana abierta, lo que se guarda se ve en los productos para elegir con sus bultos nuevos (se vuelven a leer), cada uno en su lugar; el orden nuevo, la próxima vez que se pintan', async () => {
  // El blanco: 140 melones por unidad; el amarillo, 25 cajas. Con ×5 el blanco son 28 bultos; con ×7, 20, y pasa abajo.
  const datos = () => base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000)]);
  // retener(url, method) dice qué se demora: «llega», el servidor lo contesta al soltarlo; «vuelve», lo contesta ya y la
  // respuesta vuelve al soltarla. Se sueltan en el orden en que se pidieron; soltar(x) contesta x en su lugar.
  const armar = (db) => {
    const real = servidor(db), w = { sueltas: [], retener: () => false };
    w.v = ventana(db, { api: (url, method, body) => {
      const modo = w.retener(url, method);
      if (!modo) return real(url, method, body);
      const ya = modo === 'vuelve' ? real(url, method, body) : null;
      return new Promise((ok) => { w.sueltas.push((x) => ok(x || ya || real(url, method, body))); });
    } });
    w.soltar = (x) => w.sueltas.shift()(x);
    return w;
  };
  const PRODS = '/api/sg/precios/analisis/articulos', EQS = '/api/sg/precios/analisis/equivalencias';
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const leidas = (v) => v.pedidos.filter((x) => x.url === PRODS).length;

  // A) Se manda el ×7 y se pasa a «← Otro producto» antes de que vuelva. Vuelve: la lista de abajo dice ×7 en el momento;
  // los productos para elegir, hasta que vuelven a leerse, siguen como estaban (no la EQ nueva al lado de los bultos de
  // antes), y después van con los bultos nuevos, cada uno en su lugar. Al buscar, en el orden nuevo.
  let db = datos(), w = armar(db), v = w.v;
  v.cprEqAbrir();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' 140 b.', AMARILLO + ' 25 b.']);
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  w.retener = (url, method) => (method === 'PUT' || url === PRODS) && 'llega';
  v.cprEqGuardar();
  v.cprEqOtro();
  w.soltar();
  await tic();
  assert.match(v.el('cpr-eq-lista').innerHTML, /BLANCO UNIDAD<\/span><span class="cpr-eq-tag">EQ ×7<\/span>/);
  assert.deepEqual(filasElegir(v), [BLANCO + ' 140 b.', AMARILLO + ' 25 b.'], 'hasta que vuelven, como estaban');
  w.soltar();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', AMARILLO + ' 25 b.'], 'con sus bultos nuevos, cada uno en su lugar');
  assert.equal(leidas(v), 2, 'al abrir y al volver el guardado');
  buscar(v, '');
  assert.deepEqual(filasElegir(v), [AMARILLO + ' 25 b.', BLANCO + ' EQ ×7 20 b.'], 'al buscar, en el orden nuevo');

  // B) Con lo escrito cambiado mientras se guardaba, la ventana queda abierta: «← Otro producto» ya muestra el ×7.
  db = datos();
  PAR.guardarEquivalencia(db, { ...X7, n: 5 }, 5);
  w = armar(db); v = w.v;
  v.cprEqAbrir('MELON', BLANCO);
  await tic();
  v.el('cpr-eq-n').value = '7';
  w.retener = (url, method) => method === 'PUT' && 'llega';
  v.cprEqGuardar();
  v.el('cpr-eq-n').value = '8';
  w.soltar();
  await tic();
  assert.ok(v.el('cpr-eq-modal').classList.contains('on'));
  v.cprEqOtro();
  assert.deepEqual(filasElegir(v), [AMARILLO + ' 25 b.', BLANCO + ' EQ ×7 20 b.'], 'no los 28 del ×5');

  // C) Elegido otro producto mientras tanto: al pasar a «← Otro producto», el blanco ya va con sus bultos nuevos.
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir('MELON', BLANCO);
  await tic();
  v.el('cpr-eq-n').value = '7';
  w.retener = (url, method) => method === 'PUT' && 'llega';
  v.cprEqGuardar();
  elegir(v, AMARILLO);
  w.soltar();
  await tic();
  assert.equal(v.CPREQ.prod, AMARILLO);
  v.cprEqOtro();
  assert.deepEqual(filasElegir(v), [AMARILLO + ' 25 b.', BLANCO + ' EQ ×7 20 b.']);

  // D) Dos guardados seguidos: los productos leídos después del primero, si vuelven tarde, no pisan los leídos después
  // del segundo.
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  w.retener = (url, method) => method === 'PUT' && 'llega';
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  v.cprEqGuardar();
  v.cprEqOtro();
  elegir(v, AMARILLO);
  v.cprEqOp('/');
  v.el('cpr-eq-n').value = '2';
  v.cprEqGuardar();
  v.cprEqOtro();
  w.retener = (url, method) => (method === 'PUT' ? 'llega' : url === PRODS && 'vuelve');
  w.soltar();   // el del blanco: los productos se leen ya (con el ×7 solo) y la respuesta se demora
  await tic();
  w.retener = () => false;
  w.soltar();   // el del amarillo: los productos, con los dos
  await tic();
  const ambos = [BLANCO + ' EQ ×7 20 b.', AMARILLO + ' EQ ÷2 50 b.'];
  assert.deepEqual(filasElegir(v), ambos);
  w.soltar();   // vuelve la lectura de antes
  await tic();
  assert.deepEqual(filasElegir(v), ambos, 'la de antes no los pisa');
  assert.deepEqual(v.CPR.arProductos.map((p) => p.producto + ' ' + p.bultos), [AMARILLO + ' 50', BLANCO + ' 20']);

  // E) Si no se pudieron volver a leer, quedan los que había, con la EQ nueva a la vista (y no dice que no hay productos).
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  w.retener = (url, method) => (method === 'PUT' || url === PRODS) && 'llega';
  v.cprEqGuardar();
  v.cprEqOtro();
  w.soltar();
  await tic();
  w.soltar({});
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 140 b.', AMARILLO + ' 25 b.']);
  assert.deepEqual(pintadas(v), [BLANCO + ' ×7']);
  assert.deepEqual(v.CPR.arProductos.map((p) => p.producto + ' ' + p.bultos), [BLANCO + ' 140', AMARILLO + ' 25']);

  // F) Y si la que no se pudo leer es la lista, tampoco se toman los productos (serían bultos sin su EQ al lado): queda
  // lo que había, con la EQ que se guardó a la vista.
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  w.retener = (url, method) => (method === 'PUT' || url === EQS) && 'llega';
  v.cprEqGuardar();
  v.cprEqOtro();
  w.soltar();
  await tic();
  w.soltar({});
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 140 b.', AMARILLO + ' 25 b.']);
  assert.deepEqual(pintadas(v), [BLANCO + ' ×7']);
  assert.deepEqual(v.CPR.arProductos.map((p) => p.producto + ' ' + p.bultos), [BLANCO + ' 140', AMARILLO + ' 25']);
});

test('después de guardar, lo que cambió otro usuario mientras tanto también se ve, y entero: cada producto con su EQ al lado de sus bultos, en la lista de abajo y en el que se está mirando', async () => {
  const datos = () => base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000)]);
  const AM2 = { familia: 'MELON', producto: AMARILLO, op: '/', n: 2 };
  // El PUT del blanco queda en camino hasta soltarlo (el servidor lo guarda recién ahí); lo demás, en el momento.
  const armar = (db) => {
    const real = servidor(db), w = { suelta: null };
    w.v = ventana(db, { api: (url, method, body) => (method === 'PUT' && body.producto === BLANCO
      ? new Promise((ok) => { w.suelta = () => ok(real(url, method, body)); }) : real(url, method, body)) });
    return w;
  };
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const blancoX7 = (v) => { elegir(v, BLANCO); v.el('cpr-eq-n').value = '7'; v.cprEqGuardar(); };

  // 1) Mientras se guarda el blanco ×7, otro usuario le pone ÷2 al amarillo. En «← Otro producto», al volver: el
  // amarillo dice su ÷2 al lado de sus 50 bultos (no los 50 sin la etiqueta), y la lista de abajo tiene las dos.
  let db = datos(), w = armar(db), v = w.v;
  v.cprEqAbrir();
  await tic();
  blancoX7(v);
  v.cprEqOtro();
  PAR.guardarEquivalencia(db, AM2, 6);
  w.suelta();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', AMARILLO + ' EQ ÷2 50 b.']);
  assert.deepEqual(pintadas(v), [AMARILLO + ' ÷2', BLANCO + ' ×7']);

  // 2) Al revés: el amarillo tenía ÷2 y otro usuario se la sacó. Vuelve sin la etiqueta, con sus 25 bultos, y en la
  // lista de abajo queda sólo el blanco.
  db = datos();
  PAR.guardarEquivalencia(db, AM2, 6);
  w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' 140 b.', AMARILLO + ' EQ ÷2 50 b.']);
  blancoX7(v);
  v.cprEqOtro();
  PAR.guardarEquivalencia(db, { ...AM2, n: '' }, 6);
  w.suelta();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', AMARILLO + ' 25 b.']);
  assert.deepEqual(pintadas(v), [BLANCO + ' ×7']);

  // 3) Mirando el amarillo (elegido mientras tanto): pasa a decir su ÷2, con su etiqueta y el botón de sacarla; y si no
  // se escribió nada, también el número y el ÷. Lo escrito queda.
  for (const escrito of [null, '3']) {
    db = datos(); w = armar(db); v = w.v;
    v.cprEqAbrir('MELON', BLANCO);
    await tic();
    v.el('cpr-eq-n').value = '7';
    v.cprEqGuardar();
    elegir(v, AMARILLO);
    if (escrito) v.el('cpr-eq-n').value = escrito;
    PAR.guardarEquivalencia(db, AM2, 6);
    w.suelta();
    await tic();
    assert.deepEqual([v.CPREQ.prod, v.CPREQ.antes, v.el('cpr-eq-quitar').style.display], [AMARILLO, { op: '/', n: 2 }, ''], String(escrito));
    assert.equal(v.el('cpr-eq-prod').innerHTML, '<span class="cpr-eq-fam">MELON · </span>' + AMARILLO + ' <span class="cpr-eq-tag">EQ ÷2</span>');
    assert.deepEqual([v.CPREQ.op, v.el('cpr-eq-n').value], escrito ? ['x', '3'] : ['/', '2'], String(escrito));
  }
});

test('lo que se escribe o se aprieta es de quien lo tocó, aunque vuelva a decir lo que había puesto la ventana: lo que vuelve no lo cambia', async () => {
  const AM = (op, n) => ({ familia: 'MELON', producto: AMARILLO, op, n });
  const datos = () => { const db = base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000)]); PAR.guardarEquivalencia(db, AM('x', 2), 6); return db; };
  // Los PUT quedan en camino hasta soltarlos (el servidor guarda recién ahí); con `espera`, también lo que se lee.
  const armar = (db) => {
    const real = servidor(db), w = { puts: [], leer: [], espera: false };
    w.v = ventana(db, { api: (url, method, body) => (method === 'PUT' ? new Promise((ok) => w.puts.push(() => ok(real(url, method, body))))
      : w.espera ? new Promise((ok) => w.leer.push(() => ok(real(url, method, body)))) : real(url, method, body)) });
    w.suelta = () => w.puts.splice(0).forEach((f) => f());
    w.lee = () => w.leer.splice(0).forEach((f) => f());
    return w;
  };
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const guardadas = (db) => PAR.listaEquivalencias(db).map((e) => e.producto + ' ' + e.op + e.n);
  const cabeza = (eq) => '<span class="cpr-eq-fam">MELON · </span>' + AMARILLO + ' <span class="cpr-eq-tag">EQ ' + eq + '</span>';
  // El amarillo tiene ×2: se le manda ×7 y, mientras se guarda, se lo vuelve a elegir (la ventana pone el 2 de ese momento).
  const sieteYVolver = async (w) => {
    const v = w.v;
    v.cprEqAbrir();
    await tic();
    elegir(v, AMARILLO);
    escribir(v, '7');
    v.cprEqGuardar();
    v.cprEqOtro();
    elegir(v, AMARILLO);
    assert.deepEqual([v.el('cpr-eq-n').value, v.CPREQ.op], ['2', 'x']);
  };

  // 1) Se escribe 9; vuelve el ×7 (la etiqueta lo dice, y lo que muestra la ventana se vuelve a leer); se escribe 2,
  // para volver a ×2. Lo leído después no lo cambia por el 7, y Guardar manda el ×2.
  let db = datos(), w = armar(db), v = w.v;
  await sieteYVolver(w);
  escribir(v, '9');
  w.espera = true;
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-prod').innerHTML, v.el('cpr-eq-n').value], [cabeza('×7'), '9']);
  escribir(v, '2');
  w.espera = false;
  w.lee();
  await tic();
  assert.deepEqual([v.el('cpr-eq-n').value, v.CPREQ.op, v.CPREQ.antes], ['2', 'x', { op: 'x', n: 7 }]);
  v.cprEqGuardar();
  assert.equal(v.el('cpr-eq-msg').textContent, 'Guardando…');
  w.suelta();
  await tic();
  assert.deepEqual(guardadas(db), [AMARILLO + ' x2']);

  // 2) Lo mismo si el 9 y el 2 se escriben antes de que vuelva el ×7.
  db = datos(); w = armar(db); v = w.v;
  await sieteYVolver(w);
  escribir(v, '9');
  escribir(v, '2');
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-prod').innerHTML, v.el('cpr-eq-n').value, v.CPREQ.op], [cabeza('×7'), '2', 'x']);
  v.cprEqGuardar();
  w.suelta();
  await tic();
  assert.deepEqual(guardadas(db), [AMARILLO + ' x2']);

  // 3) El × o ÷: se aprieta ÷ y después × otra vez, mientras vuelve un guardado del blanco y otro usuario le pone ÷3 al
  // amarillo. Lo que se vuelve a leer lo dice en la etiqueta, pero el × y el 2 quedan: son de quien los apretó. Sin
  // tocarlos, en cambio, pasan a decir el ÷3: los había puesto la ventana.
  for (const toca of [true, false]) {
    db = datos(); w = armar(db); v = w.v;
    v.cprEqAbrir();
    await tic();
    elegir(v, BLANCO);
    escribir(v, '7');
    v.cprEqGuardar();
    v.cprEqOtro();
    elegir(v, AMARILLO);
    if (toca) { apretar(v, '/'); apretar(v, 'x'); }
    PAR.guardarEquivalencia(db, AM('/', 3), 6);
    w.suelta();
    await tic();
    assert.equal(v.el('cpr-eq-prod').innerHTML, cabeza('÷3'), String(toca));
    assert.deepEqual([v.el('cpr-eq-n').value, v.CPREQ.op], toca ? ['2', 'x'] : ['3', '/'], String(toca));
  }
});

test('el número que la ventana cambia mientras se lo está por escribir queda marcado, como al elegir el producto (lo que se escribe lo reemplaza); si no lo cambia, queda como estaba', async () => {
  const AM = (op, n) => ({ familia: 'MELON', producto: AMARILLO, op, n });
  const datos = () => { const db = base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000)]); PAR.guardarEquivalencia(db, AM('x', 2), 6); return db; };
  // Los PUT quedan en camino hasta soltarlos; con `espera`, también lo que se lee. Lo demás, en el momento.
  const armar = (db) => {
    const real = servidor(db), w = { puts: [], leer: [], espera: false };
    w.v = ventana(db, { api: (url, method, body) => (method === 'PUT' ? new Promise((ok) => w.puts.push(() => ok(real(url, method, body))))
      : w.espera ? new Promise((ok) => w.leer.push(() => ok(real(url, method, body)))) : real(url, method, body)) });
    w.suelta = () => w.puts.splice(0).forEach((f) => f());
    w.lee = () => w.leer.splice(0).forEach((f) => f());
    // El casillero del número como en el navegador: select() lo marca entero; cambiarlo desde el código por otro número lo
    // desmarca; una tecla reemplaza lo marcado o se agrega al final, y avisa (oninput).
    let valor = '', marcado = false;
    const v = w.v, n = v.el('cpr-eq-n');
    Object.defineProperty(n, 'value', { get: () => valor, set: (x) => { x = String(x); if (x !== valor) marcado = false; valor = x; } });
    n.select = () => { marcado = true; };
    w.tecla = (ch) => { valor = marcado ? ch : valor + ch; marcado = false; clic(v, ON_N); };
    w.fin = () => { marcado = false; };   // Fin, o un clic al final: el cursor, después del número (no escribe nada)
    return w;
  };
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const guardadas = (db) => PAR.listaEquivalencias(db).map((e) => e.producto + ' ' + e.op + e.n);

  // 1) El amarillo tiene ×2. Se manda ×7 y, mientras se guarda, se lo vuelve a elegir: la ventana pone el 2, marcado. Vuelve
  // el ×7 y el 2, que nadie tocó, pasa a 7: sigue marcado, y el 6 que se escribe para ×6 lo reemplaza (no queda «76»).
  let db = datos(), w = armar(db), v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, AMARILLO);
  w.tecla('7');
  v.cprEqGuardar();
  v.cprEqOtro();
  elegir(v, AMARILLO);
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-n').value, v.CPREQ.antes], ['7', { op: 'x', n: 7 }]);
  w.tecla('6');
  assert.equal(v.el('cpr-eq-n').value, '6');
  v.cprEqGuardar();
  w.suelta();
  await tic();
  assert.deepEqual(guardadas(db), [AMARILLO + ' x6']);

  // 2) Lo mismo con lo que cambió otro usuario (÷3), que llega con lo que se vuelve a leer después de guardar el blanco: el
  // 5 escrito para ÷5 reemplaza el 3.
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, BLANCO);
  w.tecla('7');
  v.cprEqGuardar();
  v.cprEqOtro();
  elegir(v, AMARILLO);
  PAR.guardarEquivalencia(db, AM('/', 3), 6);
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-n').value, v.CPREQ.op], ['3', '/']);
  w.tecla('5');
  v.cprEqGuardar();
  w.suelta();
  await tic();
  assert.deepEqual(guardadas(db), [AMARILLO + ' /5', BLANCO + ' x7']);

  // 3) Si no cambió, queda como lo dejó el que lo estaba por escribir. Elegido el amarillo (2, marcado), se va con Fin al
  // final para escribir ×25; vuelve el guardado del blanco y lo que se vuelve a leer trae el mismo ×2: el 5 va después.
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, BLANCO);
  w.tecla('7');
  v.cprEqGuardar();
  v.cprEqOtro();
  elegir(v, AMARILLO);
  w.fin();
  w.suelta();
  await tic();
  assert.deepEqual([v.el('cpr-eq-n').value, v.CPREQ.op], ['2', 'x']);
  w.tecla('5');
  assert.equal(v.el('cpr-eq-n').value, '25');
  v.cprEqGuardar();
  w.suelta();
  await tic();
  assert.deepEqual(guardadas(db), [AMARILLO + ' x25', BLANCO + ' x7']);

  // 4) Después del guardado propio: vuelve el ×7 (el 2 pasa a 7, marcado), se va con Fin al final, y lo que se vuelve a
  // leer trae el mismo 7: el 5 va después (×75), no en lugar del 7.
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, AMARILLO);
  w.tecla('7');
  v.cprEqGuardar();
  v.cprEqOtro();
  elegir(v, AMARILLO);
  w.espera = true;
  w.suelta();
  await tic();
  assert.equal(v.el('cpr-eq-n').value, '7');
  w.fin();
  w.espera = false;
  w.lee();
  await tic();
  w.tecla('5');
  assert.equal(v.el('cpr-eq-n').value, '75');
  v.cprEqGuardar();
  w.suelta();
  await tic();
  assert.deepEqual(guardadas(db), [AMARILLO + ' x75']);
});

test('los productos para elegir no se mueven solos bajo el mouse: lo que se vuelve a leer los deja en su lugar, y el orden nuevo se ve la próxima vez que se pintan', async () => {
  // El blanco: 140 por unidad (con ×7, 20 bultos); el cantalupe, 60; el amarillo, 25.
  const CANTALUPE = 'CANTALUPE';
  const datos = () => base([R('A', BLANCO, 140, 5300), R('A', CANTALUPE, 60, 30000), R('A', AMARILLO, 25, 40000)]);
  const armar = (db) => {
    const real = servidor(db), w = { suelta: null };
    w.v = ventana(db, { api: (url, method, body) => (method === 'PUT'
      ? new Promise((ok) => { w.suelta = () => ok(real(url, method, body)); }) : real(url, method, body)) });
    return w;
  };
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  // Se manda el blanco ×7 y se pasa a «← Otro producto» antes de que vuelva: el mouse va al segundo renglón.
  const mandar = async (db) => {
    const w = armar(db), v = w.v;
    v.cprEqAbrir();
    await tic();
    elegir(v, BLANCO);
    v.el('cpr-eq-n').value = '7';
    v.cprEqGuardar();
    v.cprEqOtro();
    assert.deepEqual(filasElegir(v), [BLANCO + ' 140 b.', CANTALUPE + ' 60 b.', AMARILLO + ' 25 b.']);
    return w;
  };
  const nuevo = [CANTALUPE + ' 60 b.', AMARILLO + ' 25 b.', BLANCO + ' EQ ×7 20 b.'];

  // 1) Vuelve, y se vuelven a leer: cada uno en su lugar (el segundo sigue siendo el cantalupe), con sus bultos nuevos.
  // Al buscar, el orden nuevo: el blanco, con 20 bultos, abajo. Con «← Otro producto», también.
  let w = await mandar(datos()), v = w.v;
  w.suelta();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', CANTALUPE + ' 60 b.', AMARILLO + ' 25 b.']);
  buscar(v, 'melon');
  assert.deepEqual(filasElegir(v), nuevo);
  w = await mandar(datos()); v = w.v;
  w.suelta();
  await tic();
  v.cprEqOtro();
  assert.deepEqual(filasElegir(v), nuevo);

  // 2) Con algo buscado, lo mismo con los que se ven: con «u», el blanco (UNIDAD) y el cantalupe.
  w = armar(datos()); v = w.v;
  v.cprEqAbrir();
  await tic();
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  v.cprEqGuardar();
  v.cprEqOtro();
  buscar(v, 'u');
  assert.deepEqual(filasElegir(v), [BLANCO + ' 140 b.', CANTALUPE + ' 60 b.']);
  w.suelta();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', CANTALUPE + ' 60 b.']);
  buscar(v, 'u');
  assert.deepEqual(filasElegir(v), [CANTALUPE + ' 60 b.', BLANCO + ' EQ ×7 20 b.']);

  // 3) Uno que no estaba (alguien subió remitos mientras tanto) va al final, aunque sea el que más se mueve.
  const db = datos();
  w = await mandar(db); v = w.v;
  agregar(db, R('B', 'ROCIO DE MIEL', 500, 1000));
  w.suelta();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', CANTALUPE + ' 60 b.', AMARILLO + ' 25 b.', 'ROCIO DE MIEL 500 b.']);
  buscar(v, '');
  assert.deepEqual(filasElegir(v), ['ROCIO DE MIEL 500 b.', ...nuevo]);

  // 4) Si al abrir no se pudieron leer, no había ninguno a la vista: cuando se leen, van en su orden.
  const db4 = datos(), real4 = servidor(db4);
  PAR.guardarEquivalencia(db4, { familia: 'MELON', producto: AMARILLO, op: '/', n: 2 }, 6);
  let falla = true, suelta4 = null;
  v = ventana(db4, { api: (url, method, body) => {
    if (method === 'PUT') return new Promise((ok) => { suelta4 = () => ok(real4(url, method, body)); });
    return falla && url === '/api/sg/precios/analisis/articulos' ? {} : real4(url, method, body);
  } });
  v.cprEqAbrir();
  await tic();
  // Desde la lista de abajo: el amarillo ÷2 pasa a ÷4, y mientras se guarda, «← Otro producto».
  elegir(v, AMARILLO);
  v.el('cpr-eq-n').value = '4';
  v.cprEqGuardar();
  v.cprEqOtro();
  assert.match(v.el('cpr-eq-prods').innerHTML, /No se pudieron leer los productos/);
  falla = false;
  suelta4();
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' 140 b.', AMARILLO + ' EQ ÷4 100 b.', CANTALUPE + ' 60 b.']);
});

test('lo que se leyó antes nunca pinta encima de lo de ahora: ni lo de un guardado anterior, ni lo de antes de cerrar la ventana, ni lo de una vuelta vieja que termina de cargar tarde', async () => {
  const datos = () => base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000)]);
  const EQS = '/api/sg/precios/analisis/equivalencias', PRODS = '/api/sg/precios/analisis/articulos';
  const AM2 = { familia: 'MELON', producto: AMARILLO, op: '/', n: 2 };
  // retener(url, method): «llega», el servidor lo contesta al soltarlo; «vuelve», lo contesta ya y la respuesta vuelve
  // al soltarla. Se sueltan en el orden en que se pidieron.
  const armar = (db) => {
    const real = servidor(db), w = { sueltas: [], retener: () => false };
    w.v = ventana(db, { api: (url, method, body) => {
      const modo = w.retener(url, method);
      if (!modo) return real(url, method, body);
      const ya = modo === 'vuelve' ? real(url, method, body) : null;
      return new Promise((ok) => { w.sueltas.push(() => ok(ya || real(url, method, body))); });
    } });
    w.soltar = (k = 1) => { for (let i = 0; i < k; i++) w.sueltas.shift()(); };
    return w;
  };
  const LEER = (url, method) => (method === 'PUT' ? 'llega' : (url === EQS || url === PRODS) && 'vuelve');
  const elegir = (v, producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const ambas = [AMARILLO + ' ÷2', BLANCO + ' ×7'];

  // 1) Dos guardados seguidos. Lo que se leyó después del primero vuelve cuando el segundo ya volvió, pero antes que lo
  // que se leyó después del segundo: no pinta nada. La lista de abajo no pierde el ÷2 que acaba de volver, y los
  // productos quedan como estaban hasta que vuelve lo último.
  let db = datos(), w = armar(db), v = w.v;
  v.cprEqAbrir();
  await tic();
  w.retener = LEER;
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  v.cprEqGuardar();
  v.cprEqOtro();
  elegir(v, AMARILLO);
  v.cprEqOp('/');
  v.el('cpr-eq-n').value = '2';
  v.cprEqGuardar();
  v.cprEqOtro();
  const antes = [BLANCO + ' 140 b.', AMARILLO + ' 25 b.'];
  assert.deepEqual(filasElegir(v), antes);
  w.soltar();   // el PUT del blanco: lo que se lee después (sólo con el ×7) queda en camino
  await tic();
  w.soltar();   // el del amarillo: la lista de acá ya tiene las dos; lo que se lee después, también en camino
  await tic();
  assert.deepEqual(pintadas(v), ambas);
  w.soltar(2);   // vuelve lo leído después del primero
  await tic();
  assert.deepEqual(pintadas(v), ambas, 'no pierde el ÷2');
  assert.deepEqual(filasElegir(v), antes, 'ni pinta los productos');
  w.soltar(2);   // y lo del segundo
  await tic();
  assert.deepEqual(filasElegir(v), [BLANCO + ' EQ ×7 20 b.', AMARILLO + ' EQ ÷2 50 b.']);
  assert.deepEqual(pintadas(v), ambas);

  // 2) Lo que se leyó antes de cerrar la ventana, si vuelve con la ventana abierta otra vez, no toca nada: la ventana
  // ya leyó todo de nuevo (y otro usuario, mientras tanto, le puso ÷2 al amarillo).
  db = datos(); w = armar(db); v = w.v;
  v.cprEqAbrir();
  await tic();
  w.retener = LEER;
  elegir(v, BLANCO);
  v.el('cpr-eq-n').value = '7';
  v.cprEqGuardar();
  v.cprEqOtro();
  w.soltar();   // vuelve el PUT: lo que se lee después queda en camino
  await tic();
  v.el('cpr-eq-modal').classList.remove('on');   // la ×
  PAR.guardarEquivalencia(db, AM2, 6);
  w.retener = () => false;
  v.cprEqAbrir();
  await tic();
  const ahora = [AMARILLO + ' EQ ÷2 50 b.', BLANCO + ' EQ ×7 20 b.'];
  assert.deepEqual([filasElegir(v), pintadas(v)], [ahora, ambas]);
  w.soltar(2);   // vuelve lo de antes de cerrar, sin el ÷2
  await tic();
  assert.deepEqual([filasElegir(v), pintadas(v)], [ahora, ambas]);

  // 3) Una vuelta vieja de la ventana que termina de cargar tarde no pisa lo que cargó la nueva: ni la lista ni los
  // productos.
  db = datos(); w = armar(db); v = w.v;
  w.retener = LEER;
  v.cprEqAbrir();   // lo que lee queda en camino, sin el ÷2
  v.el('cpr-eq-modal').classList.remove('on');
  PAR.guardarEquivalencia(db, AM2, 6);
  w.retener = () => false;
  v.cprEqAbrir();
  await tic();
  w.soltar(2);   // vuelve lo de la primera vuelta
  await tic();
  assert.deepEqual(v.CPR.eqLista.map((e) => e.producto + ' ' + e.op + e.n), [AMARILLO + ' /2']);
  assert.deepEqual(v.CPR.arProductos.map((p) => p.producto + ' ' + p.bultos), [BLANCO + ' 140', AMARILLO + ' 50']);
  elegir(v, AMARILLO);
  assert.deepEqual([v.CPREQ.antes, v.el('cpr-eq-n').value], [{ op: '/', n: 2 }, '2']);
});

test('si no se pudo volver a leer, queda lo que había: también lo que dice de las que ya no tienen remitos', async () => {
  // VIEJO tenía remitos y su ×3; la carga nueva ya no lo trae.
  const db = base([R('A', BLANCO, 140, 5300), R('A', AMARILLO, 25, 40000), R('A', 'VIEJO', 10, 1000)]);
  PAR.guardarEquivalencia(db, { familia: 'MELON', producto: 'VIEJO', op: 'x', n: 3 }, 5);
  db.prepare("DELETE FROM sg_precios_remitos WHERE producto = 'VIEJO'").run();
  const real = servidor(db);
  let suelta = null, falla = false;
  const v = ventana(db, { api: (url, method, body) => {
    if (method === 'PUT') return new Promise((ok) => { suelta = () => { falla = true; ok(real(url, method, body)); }; });
    return falla && url === '/api/sg/precios/analisis/articulos' ? {} : real(url, method, body);
  } });
  const elegir = (producto) => v.cprEqDe({ getAttribute: (k) => ({ 'data-f': 'MELON', 'data-p': producto })[k] });
  const MARCA = 'VIEJO [sin remitos en lo cargado] ×3';
  v.cprEqAbrir();
  await tic();
  assert.deepEqual(pintadas(v), [MARCA]);
  elegir(BLANCO);
  v.el('cpr-eq-n').value = '7';
  v.cprEqGuardar();
  v.cprEqOtro();
  suelta();   // vuelve, y los productos no se pueden volver a leer
  await tic();
  assert.deepEqual(pintadas(v), [BLANCO + ' ×7', MARCA]);
  assert.equal(v.CPREQ.prodsOk, true, 'se leyeron al abrir');
  v.cprEqPintarLista();   // la próxima vez que se pinta, la marca sigue
  assert.deepEqual(pintadas(v), [BLANCO + ' ×7', MARCA]);
});

test('abrir la ventana lee los productos para elegir y no toca los grupos de artículos de interés', async () => {
  // Se miraba el grupo «Carozos» y otro usuario lo borró: eso lo pone al día su pantalla, con lo que haya que volver a
  // pedir; esta ventana sólo necesita los productos.
  const db = base(CARGA());
  const e = estado();
  const CPR = Object.assign(e.CPR, { articulos: [{ id: 3, nombre: 'Carozos', productos: [] }], arLeido: true });
  const CPRA = Object.assign(e.CPRA, { art: '3' });
  const v = ventana(db, { CPR, CPRA });
  v.cprEqAbrir();
  await tic();
  assert.deepEqual(CPR.articulos.map((g) => g.nombre), ['Carozos']);
  assert.equal(CPRA.art, '3');
  assert.deepEqual(v.llamadas.filter((x) => /^(cprAr|cprAn|cprPintar|toast)/.test(x[0])), []);
  assert.deepEqual(CPR.arProductos.map((p) => p.producto), [BLANCO, AMARILLO]);
});

test('después de guardar, la lista de clientes de arriba va con los bultos pasados; y si nadie eligió todavía, «los de más volumen» son otros', async () => {
  // U se lleva 1.000 melones por unidad; C1 a C6, cajas de amarillo (de 900 a 400). En unidades U es el más grande; en
  // cajas de siete, 142,86: el último.
  const db = base([R('U', BLANCO, 1000, 5300)].concat([900, 800, 700, 600, 500, 400].map((q, i) => R('C' + (i + 1), AMARILLO, q, 40000, { envase: 'CAJA 13 KG' }))));
  const { cprChips: _c, ...stubs } = VENTANA_STUBS;
  const armar = (porDefecto, seguidos) => {
    const info = { clientes: handler("router.get('/',", db)({}).clientes };
    return panel([...VENTANA_FNS, 'cprChips', 'cprNombre'], { CPR: Object.assign(estado().CPR, { info, porDefecto,
      seguidos: seguidos || info.clientes.slice(0, 6).map((c) => c.clave) }), api: servidor(db), stubs });
  };
  // El blanco ×7, desde la ventana.
  const guardar = async (v) => {
    v.cprEqAbrir('MELON', BLANCO);
    await tic();
    v.el('cpr-eq-n').value = '7';
    v.cprEqGuardar();
    await tic();
  };
  // Nadie eligió todavía: arriba van los seis de más volumen (U y C1 a C5). Con la EQ son otros, y el mapa se pide con ellos.
  const v = armar(true);
  assert.deepEqual(v.CPR.seguidos, ['U', 'C1', 'C2', 'C3', 'C4', 'C5']);
  await guardar(v);
  assert.ok(v.pedidos.some((x) => x.url === '/api/sg/precios' && x.method == null), 'la lista de clientes, otra vez');
  assert.deepEqual(v.CPR.info.clientes.map((c) => c.clave + ' ' + c.bultos),
    ['C1 900', 'C2 800', 'C3 700', 'C4 600', 'C5 500', 'C6 400', 'U 142.857143']);
  assert.deepEqual(v.CPR.seguidos, ['C1', 'C2', 'C3', 'C4', 'C5', 'C6']);
  assert.equal(v.llamadas.filter((x) => x[0] === 'cprCargarDatos').length, 2, 'una con los de antes y otra con los nuevos');
  // «＋ Agregar cliente…», con los bultos pasados.
  assert.ok(v.el('cpr-chips').innerHTML.includes('<option value="U">Cliente U — 142,86 bultos</option>'), v.el('cpr-chips').innerHTML);
  // Con los elegidos a mano, quedan ésos (y el mapa se pide una sola vez); «Los de más volumen» ya no traería a U.
  PAR.guardarEquivalencia(db, { ...X7, n: '' }, 5);
  const w = armar(false, ['C1', 'C2']);
  await guardar(w);
  assert.deepEqual(w.CPR.seguidos, ['C1', 'C2']);
  assert.equal(w.llamadas.filter((x) => x[0] === 'cprCargarDatos').length, 1);
  assert.ok(!w.CPR.info.clientes.slice(0, 6).some((c) => c.clave === 'U'));
  assert.ok(w.el('cpr-chips').innerHTML.includes('<option value="U">Cliente U — 142,86 bultos</option>'));
  assert.match(fuente('function cprMasVolumen('), /CPR\.info && CPR\.info\.clientes\) \|\| \[\]\)\.slice\(0, 6\)/);
});

test('los productos para elegir se leen cada vez que se abre la ventana: sus bultos y su orden cambian con cada equivalencia', async () => {
  const db = base(CARGA());
  const v = ventana(db);
  const elegibles = async () => {
    v.cprEqAbrir();
    await tic();
    return [...v.el('cpr-eq-prods').innerHTML.matchAll(/<span class="cpr-eq-fam">MELON · <\/span>([^<]+)<\/span>(?:<span class="cpr-eq-tag">[^<]*<\/span>)?<span class="cpr-eq-b">([^<]+)<\/span>/g)]
      .map((m) => m[1] + ' ' + m[2]);
  };
  assert.deepEqual(await elegibles(), [BLANCO + ' 1.190 b.', AMARILLO + ' 200 b.']);
  PAR.guardarEquivalencia(db, X7, 5);   // desde esta ventana o desde la de otro usuario
  assert.deepEqual(await elegibles(), [AMARILLO + ' 200 b.', BLANCO + ' 170 b.']);
  assert.equal(v.pedidos.filter((x) => x.url === '/api/sg/precios/analisis/articulos').length, 2);
});

test('si no se pudieron leer los productos, la ventana lo dice (y no manda a subir el informe)', async () => {
  const db = base(CARGA());
  const real = servidor(db);
  const v = ventana(db, { api: (url, method, body) => (url === '/api/sg/precios/analisis/articulos' ? {} : real(url, method, body)) });
  v.cprEqAbrir();
  await tic();
  assert.equal(v.el('cpr-eq-prods').innerHTML,
    '<div class="cpr-eq-nota" style="color:var(--err,#dc2626)">No se pudieron leer los productos. Cerrá la ventana y volvé a abrirla.</div>');
  // Leídos y sin ninguno, sí: todavía no se subió el informe.
  let falla = false;
  const db0 = base([]), real0 = servidor(db0);
  const w = ventana(db0, { api: (url, method, body) => (falla && url === '/api/sg/precios/analisis/articulos' ? {} : real0(url, method, body)) });
  w.cprEqAbrir();
  await tic();
  assert.equal(w.el('cpr-eq-prods').innerHTML, '<div class="cpr-eq-nota">Todavía no hay productos: subí el informe de ventas.</div>');
  // Y si la vez siguiente no se pudieron leer, dice eso: lo que se leyó la vez anterior no cuenta.
  falla = true;
  w.cprEqAbrir();
  await tic();
  assert.equal(w.el('cpr-eq-prods').innerHTML,
    '<div class="cpr-eq-nota" style="color:var(--err,#dc2626)">No se pudieron leer los productos. Cerrá la ventana y volvé a abrirla.</div>');
});

test('la ventana es una ventana: afuera de la pantalla, con su encabezado, y se sale con la ×, con Cerrar o guardando', () => {
  // Justo después de la de los artículos de interés, con su propio encabezado: lo que mira la de artículos termina acá.
  const art = PANEL.indexOf('<div class="ab-modal-overlay" id="cpr-art-modal">');
  const enc = PANEL.indexOf('<!-- ══ COMPARADOR · LA EQUIVALENCIA DE CADA PRODUCTO (V1176)');
  assert.ok(art > 0 && enc > art && PANEL.indexOf('<!-- ══', art) === enc);
  assert.ok(PANEL.indexOf('<div class="ab-modal-overlay" id="cpr-eq-modal">') > enc);
  assert.match(VENTANA, /<div class="ab-modal" style="width:min\(760px,98vw\);max-width:98vw;max-height:92vh;overflow-y:auto;overflow-x:hidden;box-sizing:border-box">/);
  assert.match(VENTANA, /<button class="mcl" onclick="closeMB\('cpr-eq-modal'\)">×<\/button>/);
  assert.match(VENTANA, /<button class="btn bo" onclick="closeMB\('cpr-eq-modal'\)">Cerrar<\/button>/);
  assert.match(VENTANA, /<button class="btn bb" id="cpr-eq-guardar" onclick="cprEqGuardar\(\)">Guardar<\/button>/);
  assert.match(VENTANA, /<input type="number" id="cpr-eq-n" min="0\.01" max="1000" step="any"/);
  // «También se abre con 🔁 Equivalencias, arriba a la derecha, que además muestra las que hay.»
  dice('También se abre con <b>🔁 Equivalencias</b>, arriba a la derecha, que además muestra las que hay.</li>');
  const ini = PANEL.indexOf('<div class="sec sg-mod" id="sec-sg-precios">'), cab = PANEL.slice(ini, ini + 2500);
  assert.match(cab, />⭐ Artículos de interés<\/button>\s*<button class="btn bo bs" onclick="cprEqAbrir\(\)"[^>]*>🔁 Equivalencias<\/button>/);
  assert.match(VENTANA, /<div class="cpr-eq-lbl" style="margin-top:14px">Equivalencias cargadas<\/div>/);
});

test('en el análisis, arriba de cada herramienta dice qué productos tienen EQ, y el desplegable de productos la marca', () => {
  const db = base(CARGA());
  PAR.guardarEquivalencia(db, X7, 5);
  const d = CONS.atenderAnalisis(db, { h: 'matriz', familia: 'MELON' }).body.data;
  const e = estado();
  const p = panel(['cprAnSelects', 'cprAnArtSel', 'cprAnArtTxt', 'cprArPorId', 'cprAnEqTxt', 'cprEqTxt'], { CPRA: Object.assign(e.CPRA, { fam: 'MELON' }) });
  p.cprAnSelects(d);
  assert.equal(p.el('cpr-an-eq-txt').innerHTML, '🔁 Con equivalencia (EQ): MELON · BLANCO UNIDAD <b>×7</b>. Sus precios y sus bultos van pasados para compararlos; '
    + 'lo cobrado es lo mismo. <button class="btn bo bs" onclick="cprEqAbrir()">Ver equivalencias</button>');
  assert.ok(p.el('cpr-an-prod').innerHTML.includes('<option value="BLANCO UNIDAD">BLANCO UNIDAD · EQ ×7</option>'), 'el valor sigue siendo el nombre');
  assert.ok(p.el('cpr-an-prod').innerHTML.includes('<option value="AMARILLO 13 KG">AMARILLO 13 KG</option>'));
  // Mirando otro producto, no dice nada.
  p.CPRA.prod = AMARILLO;
  assert.equal(p.cprAnEqTxt(d), '');
  assert.match(PANEL, /<div class="cpr-solo-an cpr-an-art-txt" id="cpr-an-eq-txt"><\/div>/);
});

test('«en la ventana de los remitos, el renglón de un producto con EQ dice abajo cómo es sin la EQ; la 📷 foto lo lleva sin la EQ»', () => {
  dice('<li>En la ventana de los remitos, el renglón de un producto con EQ dice abajo cómo es <b>sin la EQ</b>: los bultos y el precio del remito. La <b>📷 foto</b> lo lleva sin la EQ.</li>');
  // El foto, con el acuerdo: «Un producto con equivalencia (EQ) sale en la foto sin la EQ: con los bultos del remito y su
  // precio por bulto (con el acuerdo descontado, si el cliente tiene uno)».
  assert.ok(corrido(MANUAL).includes('<li><span class="ver">V1176</span> Un producto con <b>equivalencia (EQ)</b> sale en la foto <b>sin la EQ</b>: con los '
    + 'bultos del remito y su precio por bulto (con el acuerdo descontado, si el cliente tiene uno), que es lo que el cliente tiene en la mano. Lo cobrado es lo mismo.</li>'));
  const db = base([R('COTO', BLANCO, 50, 5300, { cliente: 'COTO C.I.C. S.A.' }), R('COTO', AMARILLO, 10, 40000, { envase: 'CAJA 13 KG' })]);
  PAR.guardarAcuerdo(db, { clave: 'COTO', pct: 7 }, 5);
  PAR.guardarEquivalencia(db, X7, 5);
  const p = panel(['cprDet', 'cprDetVal', 'cprDetValCuenta', 'spMontoTexto', 'spMontoValor', 'cprAcuNota', 'cprEqNota', 'cprEqTxt', 'cprCelda', 'cprSumar', 'cprPrecio', 'cprNombre'],
    { CPR: Object.assign(estado().CPR, { info: padron(['COTO']), cols: ['COTO'] }) });
  // La familia entera, en la columna del cliente: el blanco con EQ y el amarillo sin.
  const c = { cant: 0, cantP: 0, imp: 0, sinP: 0, rows: [] };
  const fam = { key: 'f|MELON', nivel: 0, label: 'MELON', celdas: { COTO: c }, tot: c };
  const SUM = new Function(fuente('function cprSumar(') + '\nreturn cprSumar;')();
  for (const r of datos(db, 'COTO')) SUM(c, r);
  p.CPR.nodos = [fam];
  p.cprDet(0, 0);
  const html = p.el('cpr-det-cuerpo').innerHTML;
  assert.ok(html.includes('<div style="font-size:11px;color:#9a3412">EQ ×7 · sin la EQ: 50 b. a $\u00a04.929,00</div>'), html);   // el precio no se parte en dos renglones
  assert.ok(html.includes('Con equivalencia (EQ): MELON · BLANCO UNIDAD ×7.'), 'la nota de arriba');
  assert.ok(html.includes('La 📷 foto los lleva sin la EQ.'));
  assert.ok(html.includes('<td>7,14</td>'), 'en la tabla, los bultos pasados');
  // La foto: los bultos y el precio del remito (con el acuerdo), lo cobrado igual; el total y el promedio, sumados así.
  const f = p.CPR.detFoto;
  const bl = f.filas.find((x) => x.producto === 'MELON ' + BLANCO);
  assert.deepEqual([bl.bultos, bl.cant, bl.precio, bl.total], ['50', 50, '$ 4.929,00', '$ 246.450,00']);
  const am = f.filas.find((x) => x.producto === 'MELON ' + AMARILLO);
  assert.deepEqual([am.bultos, am.precio], ['10', '$ 37.200,00'], 'el que no tiene EQ, igual que en la tabla');
  assert.deepEqual(f.tot, { bultos: '60', precio: NUM.cprPlata((246450 + 372000) / 60, 1), total: '$ 618.450,00' });
  assert.match(f.nota, /^2 renglones de remito\. Precio promedio: .* por bulto, sobre 60 bultos con precio\.$/);
  // Sin ninguna EQ, la foto es la tabla, sin volver a sumar nada.
  assert.match(fuente('function cprDet(i, j){'), /var cp = c, pp = p;\r?\n  if \(conEq\) \{ cp = cprCelda\(\); papel\.forEach\(function\(r\)\{ cprSumar\(cp, r\); \}\); pp = cprPrecio\(cp\); \}/);
});

test('los kilos de cada bulto: los del remito, y en un producto con EQ, cómo quedan en el comparador', async () => {
  const db = base([R('A', BLANCO, 70, 5300)]);
  db.prepare("INSERT INTO sg_precios_kg (item, kg) VALUES (?, 2)").run('MELON|' + BLANCO);
  PAR.guardarEquivalencia(db, X7, 5);
  const p = panel(['cprKgAbrir', 'cprEqTxt'], { api: () => CONS.atenderKg(db, {}).body });
  p.cprKgAbrir();
  await tic();
  const h = p.el('cpr-kg-cuerpo').innerHTML;
  assert.ok(h.includes('Los kilos son los de un bulto como viene en el remito.'), h);
  assert.ok(h.includes(BLANCO + '<div style="font-size:11px;color:#9a3412">EQ ×7: 10 bultos de 14 kg</div>'), h);
  assert.ok(h.includes('<td style="text-align:right">70</td>'), 'los bultos del remito');
});

test('el manual lo cuenta con su versión, y la versión no pasa la del panel', () => {
  assert.ok(MANUAL.includes('// ── LA EQUIVALENCIA DE CADA PRODUCTO (V1176) ── Cada frase, con su test en test/sg_precios_equivalencia.test.mjs.'));
  dice('<p>Hay productos que el sistema trae <b>por unidad</b> y conviene mirarlos <b>por caja</b>, como los demás.');
  // Antes de «Mapa de precios o Análisis de clientes», fuera de la sección de clusters (que no deja decir «unidad»).
  const i = MANUAL.indexOf('<h3>Equivalencias (EQ) <span class="ver">V1176</span></h3>');
  assert.ok(i > 0 && i < MANUAL.indexOf('<h3>Mapa de precios o Análisis de clientes') && i < MANUAL.indexOf('<h3>Clusters <span class="ver">V1166</span></h3>'));
  const v = Number((leer('src/sidebar-v2.js').match(/const VERSION = 'V(\d+)'/) || [])[1]);
  assert.ok(v >= 1176, 'el panel va en la V' + v + ' y el manual cita la V1176');
});
