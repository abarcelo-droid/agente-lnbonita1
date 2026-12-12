// ══ COMPARADOR · ANÁLISIS DE CLIENTES: LA BASE Y LA MATRIZ (V1165) ══════════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto... una matriz con 4 cuadrantes, los ejes son Volumen y precio».
//
// Lo que se clava acá es lo que hace VALEDERA la comparación, con números hechos a mano:
//   · la mezcla no cuenta (el que lleva la caja cara no «paga más» por eso);
//   · el momento no cuenta (el que compra en julio no «paga más» por eso);
//   · el cliente no se compara contra sí mismo (el grande no se esconde en el promedio);
//   · lo que no tiene precio cuenta en el volumen y no en el precio;
//   · lo dudoso se marca como dudoso, y el margen da siempre lo mismo.
// Y la matriz, la ruta sobre una base en memoria, y el cableado del panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const MATRIZ = (await imp('src/servicios/sg_precios_h_matriz.js')).default;
const MZ = await imp('src/servicios/sg_precios_h_matriz.js');
const CAT = await imp('src/servicios/sg_precios_herramientas.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const PAR = await imp('src/servicios/sg_precios_parametros.js');
const PANEL = leer('src/panel.html');

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const comp = (filas, opc = {}) => A.comparables(A.armarContexto(filas, opc));
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);

// ── la regla de oro ────────────────────────────────────────────────────────────────
test('lo mismo contra lo mismo: el que paga 10% más por el mismo producto la misma semana da 110', () => {
  const c = comp([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 })]);
  cerca(c.get('A').indice, 110);
  cerca(c.get('B').indice, 100 / 110 * 100);
  // La plata de más: lo que pagó (1.100) contra lo que habría pagado al precio del otro (1.000).
  cerca(c.get('A').brecha, 100);
  cerca(c.get('B').brecha, -100);
});

test('la MEZCLA no cuenta: llevar la caja cara no es pagar más', () => {
  // A lleva sólo la caja de 10 kg (cara) y B sólo la de 5 kg (barata), cada uno al MISMO precio
  // que el otro cliente que llevó lo mismo. Por bulto, A «paga» el doble; comparado, los dos dan 100.
  const filas = [
    R({ cliente: 'A', producto: 'CAJA 10', precio: 200 }), R({ cliente: 'C', producto: 'CAJA 10', precio: 200 }),
    R({ cliente: 'B', producto: 'CAJA 5', precio: 100 }), R({ cliente: 'C', producto: 'CAJA 5', precio: 100 }),
  ];
  const ctx = A.armarContexto(filas);
  const pc = A.porCliente(ctx), c = A.comparables(ctx);
  assert.equal(pc.get('A').precioMedio, 200);
  assert.equal(pc.get('B').precioMedio, 100);
  cerca(c.get('A').indice, 100);
  cerca(c.get('B').indice, 100);
});

test('el MOMENTO no cuenta: comprar en julio, cuando todo vale más, no es pagar más', () => {
  const filas = [
    R({ cliente: 'A', fecha: '2026-07-07', precio: 300 }), R({ cliente: 'C', fecha: '2026-07-08', precio: 300 }),
    R({ cliente: 'B', fecha: '2026-12-01', precio: 100 }), R({ cliente: 'C', fecha: '2026-12-02', precio: 100 }),
  ];
  const c = comp(filas);
  cerca(c.get('A').indice, 100);
  cerca(c.get('B').indice, 100);
  // Comparando «todo el período junto» la estacionalidad vuelve a aparecer: por eso es una opción
  // y no la manera de comparar.
  const p = comp(filas, { momento: 'periodo' });
  assert.ok(p.get('A').indice > 140 && p.get('B').indice < 60);
});

test('la semana es de lunes a domingo; el día y el mes se pueden elegir', () => {
  // Lunes 2/11 y domingo 8/11 son la misma semana; el lunes 9/11 ya es otra.
  const filas = [R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-08', precio: 100 }),
    R({ cliente: 'B', fecha: '2026-11-09', precio: 50 })];
  cerca(comp(filas).get('A').indice, 120);
  assert.equal(comp(filas, { momento: 'dia' }).get('A').indice, null, 'el mismo día no hubo nadie más');
  cerca(comp(filas, { momento: 'mes' }).get('A').indice, 120 / 75 * 100);
  assert.equal(A.ventanaDe('2026-11-08', 'semana'), '2026-11-02');
  assert.equal(A.ventanaDe('2026-11-09', 'semana'), '2026-11-09');
});

test('el cliente NO se compara contra sí mismo: el grande no se esconde en el promedio', () => {
  // A lleva 1.000 bultos a 90 y B y C llevan 10 cada uno a 100. Con A adentro del promedio, la
  // referencia sería ~90,2 y A parecería pagar «como todos». Sin él, A paga 10% menos.
  const filas = [R({ cliente: 'A', cantidad: 1000, precio: 90 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 100 })];
  const c = comp(filas);
  cerca(c.get('A').indice, 90);
  // Para B, la referencia son A y C juntos: (90×1000 + 100×10) / 1010.
  cerca(c.get('B').indice, 100 / ((90 * 1000 + 100 * 10) / 1010) * 100);
});

test('lo que no tiene precio todavía cuenta en el volumen y no en el precio', () => {
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'A', remito: 'R2', cantidad: 90, precio: 0, total: 0 }),
    R({ cliente: 'B', precio: 100 })];
  const ctx = A.armarContexto(filas);
  const a = A.porCliente(ctx).get('A');
  assert.equal(a.q, 100);
  assert.equal(a.qP, 10);
  assert.equal(a.qSin, 90);
  cerca(A.comparables(ctx).get('A').indice, 110);
  cerca(A.comparables(ctx).get('A').cobertura, 1);
});

test('lo cobrado es el TOTAL del renglón; si no vino, precio × bultos (como el mapa)', () => {
  assert.equal(A.normalizarFila(R({ precio: 100, total: 950 })).imp, 950);
  assert.equal(A.normalizarFila(R({ precio: 100, total: 0 })).imp, 1000);
  assert.equal(A.normalizarFila(R({ precio: 0, total: 0 })).conPrecio, false);
});

test('contra «los elegidos»: sólo se comparan entre ellos', () => {
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 50 })];
  const todos = comp(filas);
  cerca(todos.get('A').indice, 110 / 75 * 100);
  const eleg = comp(filas, { base: 'elegidos', seguidos: ['A', 'B'] });
  cerca(eleg.get('A').indice, 110);
  assert.equal(eleg.has('C'), false, 'el que no se eligió no se mide');
});

test('lo escondido no entra, y las listas de familia y producto se arman antes de filtrar', () => {
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 10 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 20 })];
  const ctx = A.armarContexto(filas, { familia: 'DAMASCO' });
  assert.deepEqual(ctx.familias.map((f) => f.v).sort(), ['DAMASCO', 'MELON']);
  assert.deepEqual(ctx.productos.map((p) => p.v), ['CAJA 5']);
  cerca(A.comparables(ctx).get('A').indice, 110);
  const sin = A.armarContexto(filas, { ocultos: ['f|DAMASCO'] });
  cerca(A.comparables(sin).get('A').indice, 50);
  assert.deepEqual(sin.familias.map((f) => f.v), ['MELON']);
  const sinProd = A.armarContexto(filas, { ocultos: ['f|MELON|JAULA'] });
  cerca(A.comparables(sinProd).get('A').indice, 110);
});

test('el nombre que se muestra es el último con que vino escrito', () => {
  const ctx = A.armarContexto([R({ cliente: 'ROMERO SRL', clave: 'ROMERO SRL', fecha: '2026-11-01' }),
    R({ cliente: 'ROMERO S.R.L.', clave: 'ROMERO SRL', fecha: '2026-11-20' })]);
  assert.equal(ctx.nombre('ROMERO SRL'), 'ROMERO S.R.L.');
});

// ── cuánto creerle ─────────────────────────────────────────────────────────────────
function semanas(cliente, n, precio, otros = 100, q = 10) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = new Date(Date.UTC(2026, 6, 6 + 7 * i)).toISOString().slice(0, 10);
    out.push(R({ cliente, fecha: f, cantidad: q, precio: typeof precio === 'function' ? precio(i) : precio, remito: cliente + i }));
    out.push(R({ cliente: 'OTRO', fecha: f, cantidad: q, precio: otros, remito: 'O' + i }));
  }
  return out;
}

test('el margen: firme si queda entero de un lado del 100, y da siempre lo mismo', () => {
  const firme = comp(semanas('A', 12, (i) => 108 + (i % 3)));
  const a = firme.get('A');
  assert.ok(a.ic && a.ic.lo > 100, 'paga más todas las semanas: el margen no toca el 100');
  assert.equal(a.firme, true);
  assert.equal(a.solido, true);
  assert.ok(a.ic.lo <= a.indice && a.indice <= a.ic.hi);
  // Una semana arriba y otra abajo: no se puede decir que pague más.
  const duda = comp(semanas('B', 12, (i) => (i % 2 ? 125 : 80))).get('B');
  assert.ok(duda.ic.lo < 100 && duda.ic.hi > 100);
  assert.equal(duda.firme, false);
  // Repetible: el mismo dato, el mismo margen.
  assert.deepEqual(comp(semanas('A', 12, (i) => 108 + (i % 3))).get('A').ic, a.ic);
});

test('poca base: menos de 20 bultos comparables o menos de 3 celdas', () => {
  const poco = comp(semanas('A', 2, 120, 100, 50)).get('A');
  assert.equal(poco.ic, null, 'con dos semanas no hay margen posible');
  assert.equal(poco.pocaBase, true);
  const chico = comp(semanas('B', 5, 120, 100, 3)).get('B');
  assert.equal(chico.qComp, 15);
  assert.equal(chico.pocaBase, true);
  assert.equal(chico.solido, false);
  assert.equal(A.MIN_BULTOS_COMPARABLES, 20);
  assert.equal(A.MIN_CELDAS, 3);
});

// ── la matriz ──────────────────────────────────────────────────────────────────────
test('la matriz: cada cliente cae en su cuadrante por volumen (mediana) y precio (100)', () => {
  // Cuatro clientes y el resto del mercado. G1 grande y caro, G2 grande y barato, C1 chico y caro,
  // C2 chico y barato. La mediana del volumen queda entre los chicos y los grandes.
  const f = [];
  for (let i = 0; i < 6; i++) {
    const fe = new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
    f.push(R({ cliente: 'G1', fecha: fe, cantidad: 100, precio: 112, remito: 'g1' + i }));
    f.push(R({ cliente: 'G2', fecha: fe, cantidad: 100, precio: 90, remito: 'g2' + i }));
    f.push(R({ cliente: 'C1', fecha: fe, cantidad: 10, precio: 115, remito: 'c1' + i }));
    f.push(R({ cliente: 'C2', fecha: fe, cantidad: 10, precio: 88, remito: 'c2' + i }));
  }
  const ctx = A.armarContexto(f, { seguidos: ['G2'] });
  // En bultos, la mediana es exacta: entre los 60 de los chicos y los 600 de los grandes.
  const dB = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, { ejeX: 'bultos' }));
  const cuadB = Object.fromEntries(dB.puntos.map((p) => [p.clave, p.cuadrante]));
  assert.deepEqual(cuadB, { G1: 'cuidar', G2: 'negociar', C1: 'crecer', C2: 'revisar' });
  assert.equal(dB.corteX, (60 + 600) / 2);
  // Lo que viene puesto es el volumen VALORIZADO: cada bulto a lo que valió esa semana entre
  // todos (el promedio de 112, 90, 115 y 88 ponderado por bultos), no a lo que pagó cada uno.
  const d = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, {}));
  assert.equal(d.eje, 'valor');
  const cuad = Object.fromEntries(d.puntos.map((p) => [p.clave, p.cuadrante]));
  assert.deepEqual(cuad, { G1: 'cuidar', G2: 'negociar', C1: 'crecer', C2: 'revisar' });
  const vale = (100 * 112 + 100 * 90 + 10 * 115 + 10 * 88) / 220;
  const g1 = d.puntos.find((p) => p.clave === 'G1'), g2 = d.puntos.find((p) => p.clave === 'G2');
  cerca(g1.x, 600 * vale, 1e-6);
  cerca(g2.x, g1.x, 1e-6);   // el caro y el barato llevaron lo mismo: el mismo volumen
  assert.equal(MZ.cuadranteDe(600, 100, 330), 'cuidar', 'el 100 justo es «paga como los demás»: arriba');
  // La plata en juego de los que negociar: lo que G2 pagó de menos.
  assert.ok(d.por.negociar.brecha < 0);
  const r = MATRIZ.dibujar(d, { ancho: 900, op: CAT.opcionesDe(MATRIZ, {}) });
  assert.match(r.svg, /^<svg /);
  for (const k of ['CUIDAR', 'NEGOCIAR', 'HACER CRECER', 'REVISAR']) assert.ok(r.svg.includes(k), 'falta ' + k);
  assert.match(r.svg, /Los demás = 100/);
  assert.ok(r.svg.includes('data-clave="G2"'), 'cada punto abre su ficha');
  assert.ok(r.tabla.includes('Negociar'));
  assert.ok(r.kpis.find((k) => k.t === 'Negociar').s.includes('menos que los demás'));
});

test('la matriz: el que no se puede comparar no desaparece, va a la tabla con el motivo', () => {
  const f = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'SOLO', producto: 'RARO', precio: 999 }), R({ cliente: 'CONSIG', precio: 0, total: 0 })];
  const d = MATRIZ.analizar(A.armarContexto(f), CAT.opcionesDe(MATRIZ, {}));
  const motivos = Object.fromEntries(d.afuera.map((a) => [a.clave, a.motivo]));
  assert.match(motivos.SOLO, /nadie más llevó lo mismo/);
  assert.match(motivos.CONSIG, /sin precio/);
  const r = MATRIZ.dibujar(d, { ancho: 700, op: {} });
  assert.ok(r.tabla.includes('>Afuera<'));
  assert.ok(r.kpis[0].s.includes('2 sin con quién comparar'));
});

test('el margen: tres semanas que por casualidad dan igual no dan un margen de cero', () => {
  // Sorteando tres semanas idénticas sale siempre 110: el margen sería [110, 110] y el punto,
  // «firme» sin ninguna razón. El vaivén de la cartera pone el piso.
  const cs = ['2026-11-02', '2026-11-09', '2026-11-16'].map((v) => ({ ventana: v, imp: 1100, aRef: 1000, qP: 10 }));
  assert.deepEqual([A.margenIndice(cs).lo, A.margenIndice(cs).hi].map((x) => Math.round(x * 1000) / 1000), [110, 110]);
  const m = A.margenIndice(cs, { sigma: { ventanas: 0.1, celdas: 0.1 } });
  assert.ok(m.lo < 105 && m.hi > 115 && m.piso, m.lo + ' a ' + m.hi);
});

test('el margen: el vaivén de cada cliente se completa con el de la cartera según cuántas semanas tiene', () => {
  const semanas = (n, f) => Array.from({ length: n }, (_, i) => ({ ventana: 'v' + i, imp: 1000 * f(i), aRef: 1000 }));
  const parejo = (i) => (i % 2 ? 1.11 : 1.09);
  const pool = 0.2;
  // Con 2 semanas casi manda la cartera; con 40, casi él solo.
  const s2 = A.sigmaModerada(semanas(2, parejo), pool), s40 = A.sigmaModerada(semanas(40, parejo), pool);
  assert.ok(s2 > 0.15, 'con dos semanas: ' + s2);
  assert.ok(s40 < 0.07, 'con cuarenta: ' + s40);
  assert.equal(A.PESO_CARTERA, 4);
  // Sin vaivén de la cartera, el suyo: medio salto entre 1,09 y 1,11 (en logaritmos), con la
  // corrección por contar desde su propio promedio (40 semanas, 39 grados de libertad).
  cerca(A.sigmaModerada(semanas(40, parejo), 0), (Math.log(1.11) - Math.log(1.09)) / 2 * Math.sqrt(40 / 39), 1e-9);
});

test('la línea del volumen: la mediana parte mitad y mitad; el 80% deja a la derecha a los que juntos llevan el 80%', () => {
  assert.equal(MZ.corteVolumen([10, 20, 30, 40]), 25);
  // 100 + 50 = 150 de 200 (75%): falta; con el de 30 llega a 180 (90%). Los tres grandes a la derecha.
  assert.equal(MZ.corteVolumen([100, 50, 30, 15, 5], 'pareto'), 30);
  // Uno solo que ya hace el 80%: él solo a la derecha.
  assert.equal(MZ.corteVolumen([900, 50, 30, 20], 'pareto'), 900);
  // Los ceros y lo que no se pudo medir no cuentan; sin nada, no hay línea.
  assert.equal(MZ.corteVolumen([0, null, 10]), 10);
  assert.equal(MZ.corteVolumen([]), null);
});

test('la matriz: la línea del volumen se calcula con TODOS, así mirar sólo a los elegidos no les cambia el cuadrante', () => {
  const f = [];
  const q = { A: 100, B: 80, C: 10, D: 5 };
  for (const [cli, n] of Object.entries(q)) f.push(R({ cliente: cli, cantidad: n, precio: cli === 'C' ? 120 : 100 }));
  const ctx = A.armarContexto(f, { seguidos: ['C'] });
  const todos = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, { ejeX: 'bultos' }));
  const elegidos = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, { ejeX: 'bultos', quienes: 'elegidos' }));
  assert.equal(elegidos.corteX, todos.corteX);
  assert.deepEqual(elegidos.puntos.map((p) => p.clave), ['C']);
  assert.equal(elegidos.puntos[0].cuadrante, todos.puntos.find((p) => p.clave === 'C').cuadrante);
  // Los no elegidos no van a la tabla como «afuera»: no tienen nada que no haya funcionado.
  assert.equal(elegidos.afuera.length, 0);
  const r = MATRIZ.dibujar(elegidos, { ancho: 900, op: {} });
  assert.ok(r.avisos.some((a) => /sólo los elegidos/.test(a) && /4 clientes/.test(a)), r.avisos.join(' | '));
});

test('la matriz: comparando sólo contra los elegidos, a los demás no se les inventa un motivo', () => {
  // B y C llevaron lo mismo que A la misma semana; sólo A y B están elegidos. Con base
  // «elegidos», C no tiene índice porque no se lo compara, no porque «nadie más llevó lo mismo».
  const f = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
    R({ cliente: 'E', producto: 'OTRO', precio: 50 })];
  const ctx = A.armarContexto(f, { seguidos: ['A', 'B', 'E'], base: 'elegidos' });
  const d = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, {}));
  assert.deepEqual(d.puntos.map((p) => p.clave).sort(), ['A', 'B']);
  assert.ok(!d.afuera.some((a) => a.clave === 'C'), 'C no está elegido: no es «afuera»');
  // E sí está elegido y no tiene con quién: el motivo dice la verdad de la base elegida.
  assert.match(d.afuera.find((a) => a.clave === 'E').motivo, /ningún otro elegido llevó lo mismo la misma semana/);
  const r = MATRIZ.dibujar(d, { ancho: 900, op: {} });
  assert.ok(r.avisos.some((a) => /sólo contra los clientes elegidos/.test(a)));
});

test('la matriz en kilos: manda lo cargado a mano, si no lo que dice el envase; lo que no tiene kilos se avisa', () => {
  const f = [
    R({ cliente: 'A', familia: 'DAMASCO', producto: 'CAJA', envase: 'CAJA 5 KG.', cantidad: 10 }),
    R({ cliente: 'B', familia: 'DAMASCO', producto: 'CAJA', envase: 'CAJA 5 KG.', cantidad: 10, precio: 90 }),
    R({ cliente: 'A', familia: 'SANDIA', producto: 'BIN', envase: 'BIN', cantidad: 2, precio: 5000 }),
    R({ cliente: 'B', familia: 'SANDIA', producto: 'BIN', envase: 'BIN', cantidad: 3, precio: 5000 }),
  ];
  // Sin nada cargado: el damasco sale del envase (5 kg) y la sandía no dice cuánto pesa.
  let ctx = A.armarContexto(f);
  let d = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, { ejeX: 'kg' }));
  assert.equal(d.puntos.find((p) => p.clave === 'A').x, 50);
  assert.equal(d.qSinKg, 5);
  let r = MATRIZ.dibujar(d, { ancho: 900, op: {} });
  assert.ok(r.avisos.some((a) => /5 bultos/.test(a) && /Kilos por bulto/.test(a)), r.avisos.join(' | '));
  assert.ok(r.avisos.some((a) => /2 familias distintas/.test(a)), 'kilos de familias distintas: se avisa');
  // Con lo cargado a mano: manda sobre el envase (el damasco pesa 4,5 neto) y completa la sandía.
  ctx = A.armarContexto(f, { fuentes: { kg: new Map([['DAMASCO|CAJA', 4.5], ['SANDIA|BIN', 400]]) } });
  d = MATRIZ.analizar(ctx, CAT.opcionesDe(MATRIZ, { ejeX: 'kg' }));
  assert.equal(d.puntos.find((p) => p.clave === 'A').x, 45 + 800);
  assert.equal(d.qSinKg, 0);
  // Y la matriz pide los kilos a la ruta.
  assert.ok(MATRIZ.necesita.includes('kg'));
});

test('el dibujo no deja pasar nada de lo que trae el Excel: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const f = [];
  for (let i = 0; i < 4; i++) {
    const fe = new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
    f.push(R({ cliente: malo, clave: 'MALO', fecha: fe, cantidad: 30, precio: 120, remito: 'm' + i }));
    f.push(R({ cliente: 'B', fecha: fe, cantidad: 30, precio: 100, remito: 'b' + i }));
  }
  const ctx = A.armarContexto(f, { seguidos: ['MALO'] });
  const r = MATRIZ.dibujar(MATRIZ.analizar(ctx, {}), { ancho: 800, op: {} });
  for (const txt of [r.svg, r.tabla]) {
    assert.ok(!txt.includes('<img'), 'se coló una etiqueta');
    assert.ok(!/onerror=alert\(1\)>/.test(txt.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, '')));
  }
  assert.ok(r.svg.includes('&lt;img'));
  // En el globito (data-tip) las comillas también van escapadas.
  assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
});

test('la matriz pinta paga más / paga menos con colores que se distinguen con daltonismo, y lo dudoso hueco', () => {
  assert.equal(A.COLOR.mas, '#0d9488');
  assert.equal(A.COLOR.menos, '#dc2626');
  const p1 = A.punto(10, 10, { color: A.COLOR.mas });
  const p2 = A.punto(10, 10, { color: A.COLOR.mas, hueco: true });
  assert.match(p1, /fill="#0d9488"/);
  assert.match(p2, /fill="#fff" stroke="#0d9488" stroke-width="2"/);
  // El área de toque es de 24 px aunque el punto sea chico.
  assert.match(p1, /r="12" fill="transparent" class="cpr-hit"/);
});

test('números en castellano: punto de miles y coma decimal, y la plata con su signo', () => {
  assert.equal(A.fmtNum(1234567), '1.234.567');
  assert.equal(A.fmtNum(-1234.5, 1), '-1.234,5');
  assert.equal(A.fmtNum(0.04, 1), '0,0');
  assert.equal(A.fmtPlata(-2500), '-$ 2.500');
  assert.equal(A.fmtPlataCorta(12345678), '$ 12,3 M');
  assert.equal(A.fmtPlataCorta(850000), '$ 850 mil');
  assert.equal(A.fmtPct(4.25, 1, true), '+4,3%');
  assert.equal(A.fmtIndice(103.44), '103,4');
});

test('las marcas de los ejes caen en números redondos', () => {
  assert.deepEqual(A.ticksLindos(87, 123, 5), [90, 100, 110, 120]);
  assert.deepEqual(A.ticksLog(3, 40000), [10, 100, 1000, 10000]);
  assert.deepEqual(A.ticksLog(50, 900), [50, 100, 200, 500]);
});

// ── el catálogo ────────────────────────────────────────────────────────────────────
test('el catálogo: cada herramienta declara lo que el panel necesita para armarla', () => {
  const c = CAT.catalogo();
  assert.ok(c.herramientas.length >= 13);
  const ids = new Set();
  for (const h of c.herramientas) {
    assert.ok(!ids.has(h.id), 'repetida: ' + h.id); ids.add(h.id);
    assert.ok(h.titulo && h.pregunta && h.origen, h.id + ' sin título, pregunta u origen');
    assert.ok(c.grupos.some((g) => g.id === h.grupo) || h.grupo === 'oculta', h.id + ': grupo raro');
    for (const k of h.controles) {
      assert.ok(['seg', 'select', 'numero', 'texto'].includes(k.tipo), h.id + '.' + k.id + ': tipo raro');
      if (k.tipo === 'seg' || k.tipo === 'select') assert.ok(k.opciones.some((o) => o.v === k.def), h.id + '.' + k.id + ': el valor por defecto no es una opción');
    }
  }
  assert.ok(ids.has('matriz') && ids.has('ficha'));
  assert.equal(c.herramientas[0].id, 'matriz', 'la matriz, que es la que se pidió, va primero');
});

test('una opción rara en la dirección toma el valor por defecto: no rompe la cuenta', () => {
  const op = CAT.opcionesDe(MATRIZ, { ejeX: 'kg', corte: '<script>', margen: 'si', desconocido: 'x' });
  assert.equal(op.ejeX, 'kg');
  assert.equal(CAT.opcionesDe(MATRIZ, { ejeX: 'plata' }).ejeX, 'valor', 'la plata cobrada ya no es un eje: vuelve a lo de siempre');
  assert.equal(op.corte, 'mediana');
  assert.equal(op.margen, 'si');
  assert.equal('desconocido' in op, false);
});

// ── la ruta, contra una base en memoria ────────────────────────────────────────────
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

test('la ruta: corre la herramienta pedida sobre lo cargado, con las fechas y lo escondido', () => {
  const db = base();
  db.cargar([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', fecha: '2026-12-01', precio: 50 }), R({ cliente: 'B', fecha: '2026-12-01', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 10 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 20 })]);
  db.prepare('INSERT INTO sg_precios_ocultos (usuario_id, clave) VALUES (5, ?)').run('f|MELON');
  let r = CONS.atenderAnalisis(db, { h: 'matriz', hasta: '2026-11-30' }, { id: 5 });
  assert.equal(r.status, 200);
  assert.ok(r.body.data.svg.startsWith('<svg'));
  assert.deepEqual(r.body.data.familias.map((f) => f.v), ['DAMASCO'], 'lo escondido del usuario no entra');
  assert.deepEqual(r.body.data.periodo, { desde: '2026-11-03', hasta: '2026-11-03' });
  // Si el panel manda lo escondido, manda eso (el que sólo puede ver también esconde).
  r = CONS.atenderAnalisis(db, { h: 'matriz', ocultos: '' }, { id: 5 });
  assert.deepEqual(r.body.data.familias.map((f) => f.v).sort(), ['DAMASCO', 'MELON']);
  // Lo que no existe o no es una fecha se rechaza antes de leer nada.
  assert.equal(CONS.atenderAnalisis(db, { h: 'nada' }, null).status, 400);
  assert.equal(CONS.atenderAnalisis(db, { h: 'matriz', desde: '1/11/2026' }, null).status, 400);
  assert.equal(CONS.atenderAnalisis(db, { h: 'matriz', desde: '2026-12-01', hasta: '2026-11-01' }, null).status, 400);
  assert.equal(CONS.atenderCatalogo().body.data.herramientas[0].id, 'matriz');
});

test('el ancho que manda el panel se respeta dentro de un rango sano', () => {
  assert.equal(CONS.leerPedido({ ancho: '5000' }).ancho, 1800);
  assert.equal(CONS.leerPedido({ ancho: '10' }).ancho, 320);
  assert.equal(CONS.leerPedido({}).ancho, 900);
  assert.equal(CONS.leerPedido({ clientes: 'A, B,,C' }).seguidos.join('|'), 'A|B|C');
  assert.equal(CONS.leerPedido({ producto: 'X' }).producto, '', 'un producto sin su familia no filtra');
});

// ── lo que el informe no trae ──────────────────────────────────────────────────────
test('los kilos del bulto se leen de la descripción, y un número suelto no son kilos', () => {
  assert.equal(PAR.kgDeTexto('CAJA 5 KG.'), 5);
  assert.equal(PAR.kgDeTexto('10 KG CAJA'), 10);
  assert.equal(PAR.kgDeTexto('CAJA 8,5 KG'), 8.5);
  assert.equal(PAR.kgDeTexto('X 18 KILOS'), 18);
  assert.equal(PAR.kgDeTexto('LNB 10 CUBETAS BANDEJA CARTON'), null);
  assert.equal(PAR.kgDeTexto('JAULA', 'ROCIO DE MIEL'), null);
  assert.equal(PAR.kgDeTexto('', 'PRIMOR 10 KG'), 10, 'si el envase no dice, mira el producto');
});

test('los kilos: lo cargado manda sobre lo leído, y borrarlo vuelve a lo leído', () => {
  const db = base();
  db.cargar([R({ producto: 'LNB 10 CUBETAS', envase: 'CAJA 5 KG.' }), R({ familia: 'MELON', producto: 'ROCIO', envase: 'JAULA' })]);
  let r = CONS.atenderKg(db, {});
  const k = Object.fromEntries(r.body.data.productos.map((p) => [p.item, p]));
  assert.equal(k['DAMASCO|LNB 10 CUBETAS'].kg, 5);
  assert.equal(k['DAMASCO|LNB 10 CUBETAS'].origen, 'descripcion');
  assert.equal(k['MELON|ROCIO'].origen, 'falta');
  assert.equal(r.body.data.faltan, 1);
  assert.equal(CONS.atenderGuardarKg(db, { items: [{ item: 'MELON|ROCIO', kg: 14 }, { item: 'DAMASCO|LNB 10 CUBETAS', kg: 4.5 }] }, { id: 5 }).status, 200);
  r = CONS.atenderKg(db, {});
  const k2 = Object.fromEntries(r.body.data.productos.map((p) => [p.item, p]));
  assert.equal(k2['MELON|ROCIO'].kg, 14);
  assert.equal(k2['DAMASCO|LNB 10 CUBETAS'].kg, 4.5);
  assert.equal(k2['DAMASCO|LNB 10 CUBETAS'].origen, 'cargado');
  CONS.atenderGuardarKg(db, { items: [{ item: 'DAMASCO|LNB 10 CUBETAS', kg: '' }] }, { id: 5 });
  assert.equal(CONS.atenderKg(db, {}).body.data.productos.find((p) => p.item === 'DAMASCO|LNB 10 CUBETAS').kg, 5);
  assert.equal(CONS.atenderGuardarKg(db, { items: [{ item: 'X|Y', kg: -3 }] }, null).status, 400);
  assert.equal(CONS.atenderGuardarKg(db, { items: [{ item: 'sin barra', kg: 3 }] }, null).status, 400);
});

test('las condiciones de cada cliente: se guardan, se validan, y todo en cero es no tenerlas', () => {
  const db = base();
  db.cargar([R({ cliente: 'A' }), R({ cliente: 'B' })]);
  let r = CONS.atenderGuardarCondiciones(db, { condiciones: [{ clave: 'A', comision_pct: 8, dias_cobro: 45, flete_bulto: 300 }], tasa_mensual_pct: 3.5 }, { id: 5 });
  assert.equal(r.status, 200);
  r = CONS.atenderCondiciones(db).body.data;
  const a = r.clientes.find((c) => c.clave === 'A');
  assert.equal(a.comision_pct, 8);
  assert.equal(a.dias_cobro, 45);
  assert.equal(r.tasa_mensual_pct, 3.5);
  assert.equal(r.clientes.find((c) => c.clave === 'B').comision_pct, 0);
  CONS.atenderGuardarCondiciones(db, { condiciones: [{ clave: 'A', comision_pct: 0, dias_cobro: 0, flete_bulto: 0 }] }, { id: 5 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_condiciones').get().n, 0);
  assert.equal(CONS.atenderGuardarCondiciones(db, { condiciones: [{ clave: 'A', comision_pct: 90 }] }, null).status, 400);
  assert.equal(CONS.atenderGuardarCondiciones(db, { tasa_mensual_pct: 'x' }, null).status, 400);
});

// ── el cableado ────────────────────────────────────────────────────────────────────
test('el análisis cuelga del comparador: mismo permiso, antes de su router, mirar es ver y guardar es operar', () => {
  const idx = leer('src/index.js');
  assert.match(idx, /app\.use\("\/api\/sg\/precios\/analisis", sgPreciosAnalisisRouter\);/);
  assert.ok(idx.indexOf('"/api/sg/precios/analisis"') < idx.indexOf('app.use("/api/sg/precios",'));
  const ruta = leer('src/rutas/sg_precios_analisis.js');
  // Toda ruta pasa por requireAuth; lo que escribe es PUT/POST (exigirNivel pide «operar»).
  const rutas = [...ruta.matchAll(/router\.(get|put|post|delete)\('([^']+)', (\w+)/g)];
  assert.ok(rutas.length >= 8);
  for (const m of rutas) assert.equal(m[3], 'requireAuth', m[2] + ' sin requireAuth');
  const escriben = rutas.filter((m) => /kg|condiciones|importar/.test(m[2]) && m[1] !== 'get').map((m) => m[1]);
  assert.deepEqual([...new Set(escriben)].sort(), ['post', 'put']);
  assert.match(leer('src/servicios/ensure_api_prefijos.js'), /\['sg-precios',\s*'sg\/precios'\]/);
});

test('el panel: la vista de análisis se arma con lo que manda el servidor, sin nada de cada herramienta', () => {
  assert.match(PANEL, /<button data-v="an" onclick="cprVista\('an'\)">📊 Análisis de clientes<\/button>/);
  assert.match(PANEL, /api\('\/api\/sg\/precios\/analisis\/herramientas'\)/);
  // Ningún id de herramienta escrito a mano en el panel, salvo la matriz (la de entrada) y la ficha.
  const js = PANEL.slice(PANEL.indexOf('// ══ COMPARADOR · ANÁLISIS DE CLIENTES (V1165)'), PANEL.indexOf('function cmAbrirModulo('));
  for (const id of ['indice', 'explica', 'banda', 'lote', 'evolucion', 'bolsillo', 'pareto', 'rfm', 'costo', 'crecimiento', 'blancos']) {
    assert.ok(!new RegExp("['\"]" + id + "['\"]").test(js), 'el panel nombra a mano la herramienta ' + id);
  }
  // Las ventanas nuevas: afuera de toda pantalla (lo audita ventanas_del_panel) y presentes.
  for (const id of ['cpr-ficha-modal', 'cpr-kg-modal', 'cpr-cond-modal', 'cpr-mcba-modal']) {
    assert.match(PANEL, new RegExp('<div class="ab-modal-overlay" id="' + id + '">'));
  }
  // Lo escondido y los clientes elegidos viajan en el pedido.
  const q = js.slice(js.indexOf('function cprAnQuery('), js.indexOf('function cprAnPedir('));
  assert.match(q, /&ocultos=/);
  assert.match(q, /&clientes=/);
  // El texto que vuelve del servidor se escapa también en el panel (los avisos traen nombres).
  const rico = js.slice(js.indexOf('function cprRico('), js.indexOf('\n', js.indexOf('function cprRico(')));
  assert.match(rico, /escH\(s\)/);
});

test('el panel: el globito y el clic se enganchan una sola vez, y la ficha cuelga del body', () => {
  const js = PANEL.slice(PANEL.indexOf('// ══ COMPARADOR · ANÁLISIS DE CLIENTES (V1165)'), PANEL.indexOf('function cmAbrirModulo('));
  assert.match(js, /if \(CPRA\.oyentes\) return;/);
  assert.match(js, /document\.body\.appendChild\(t\)/);
  assert.match(js, /t\.textContent = m\.getAttribute\('data-tip'\)/, 'el globito se escribe como texto, no como HTML');
});

test('un precio raro (más del triple o menos de un tercio de lo de esa semana) queda afuera del precio y se avisa', () => {
  // A cargó 1.000 en vez de 100: con eso adentro, A «pagaría» diez veces más que todos.
  const filas = [R({ cliente: 'A', precio: 1000 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 105 }),
    R({ cliente: 'A', remito: 'R2', fecha: '2026-11-05', precio: 110 })];
  const ctx = A.armarContexto(filas);
  assert.equal(ctx.raros.length, 1);
  assert.equal(ctx.raros[0].raro.precio, 1000);
  const a = A.porCliente(ctx).get('A');
  assert.equal(a.q, 20, 'sigue contando en el volumen');
  assert.equal(a.qRaro, 10);
  assert.equal(a.qSin, 0, 'no se confunde con la mercadería sin precio');
  cerca(A.comparables(ctx).get('A').indice, 110 / 102.5 * 100);
  // Con dos renglones no hay con qué medir: no se aparta nada.
  assert.equal(A.armarContexto([R({ cliente: 'A', precio: 1000 }), R({ cliente: 'B', precio: 100 })]).raros.length, 0);
  // Se mira por SEMANA aunque se compare por período: la estación no es un error.
  const temporada = [R({ cliente: 'A', fecha: '2026-07-06', precio: 400 }), R({ cliente: 'B', fecha: '2026-07-07', precio: 390 }),
    R({ cliente: 'C', fecha: '2026-07-08', precio: 410 }), R({ cliente: 'A', fecha: '2026-12-01', precio: 100 })];
  assert.equal(A.armarContexto(temporada, { momento: 'periodo' }).raros.length, 0);
  // Y todas las herramientas lo avisan.
  const r = CAT.correrHerramienta('matriz', filas, {}, { ancho: 600 });
  assert.ok(r.avisos.some((x) => /afuera del precio 1 renglón/.test(x)));
});

test('lo que la pantalla esconde no cambia la cuenta: sin «Comparar en» ni «Contra», la misma semana y contra todos', () => {
  const filas = [R({ cliente: 'A', precio: 100 }), R({ cliente: 'B', precio: 110 }), R({ cliente: 'C', precio: 120 })];
  const pedido = { momento: 'periodo', base: 'elegidos', seguidos: ['A', 'B'] };
  for (const h of CAT.catalogo().herramientas.filter((x) => !x.pendiente)) {
    const r = CAT.correrHerramienta(h.id, filas, { ...pedido }, { ancho: 600 });
    assert.equal(r.momento, h.usa.includes('momento') ? 'periodo' : 'semana', h.id + ': el momento');
    assert.equal(r.base, h.usa.includes('base') ? 'elegidos' : 'todos', h.id + ': contra quién');
  }
});

test('los precios raros los avisa el catálogo, salvo la herramienta que declara que los cuenta ella (avisaRaros)', () => {
  const filas = [R({ cliente: 'A', precio: 1000 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 105 }),
    R({ cliente: 'A', remito: 'R2', fecha: '2026-11-05', precio: 110 })];
  for (const h of CAT.HERRAMIENTAS.filter((x) => !x.pendiente)) {
    const r = CAT.correrHerramienta(h.id, filas, h.id === 'ficha' ? { cliente: 'A' } : {}, { ancho: 600 });
    const dice = (r.avisos || []).some((x) => /afuera del precio 1 renglón/.test(x));
    assert.equal(dice, !h.avisaRaros, h.id + (h.avisaRaros ? ': lo avisa ella y el catálogo no lo repite' : ': el catálogo lo avisa'));
  }
});

test('renglones: parte el texto palabra por palabra sin pasarse del ancho, y con tope termina en «…»', () => {
  assert.deepEqual(A.renglones('', 100), []);
  assert.deepEqual(A.renglones('   ', 100), []);
  assert.deepEqual(A.renglones('Hola', 100), ['Hola']);
  const largo = 'Lo que pagaron los demás por lo mismo en el mismo momento, sin contarlo a él';
  for (const max of [40, 80, 120, 200, 600]) {
    const r = A.renglones(largo, max, 11);
    for (const l of r) assert.ok(A.anchoTexto(l, 11) <= max, max + ': «' + l + '» se pasa');
    if (max >= 120) assert.equal(r.join(' '), largo, max + ': no se pierde ninguna palabra');
  }
  // Una palabra que sola no entra se corta con «…».
  const [una] = A.renglones('COMERCIALIZADORA', 40, 11);
  assert.ok(una.endsWith('…') && A.anchoTexto(una, 11) <= 40);
  // Con tope de renglones: a lo sumo esos, y el último avisa que sobró.
  const dos = A.renglones(largo, 120, 11, 2);
  assert.equal(dos.length, 2);
  assert.ok(dos[1].endsWith('…') && A.anchoTexto(dos[1], 11) <= 120);
  assert.deepEqual(A.renglones('Dos palabras', 600, 11, 2), ['Dos palabras'], 'si entra, no se toca');
});

test('el Mercado Central se lee por semanas enteras: desde el lunes de «desde» hasta el domingo de «hasta»', () => {
  // El 1/11/2026 fue domingo: el jueves 5 es de la semana del lunes 2, y el miércoles 18, de la del 16 (domingo 22).
  assert.deepEqual(CONS.rangoMcba({ desde: '2026-11-05', hasta: '2026-11-18' }), { desde: '2026-11-02', hasta: '2026-11-22' });
  assert.deepEqual(CONS.rangoMcba({ desde: '2026-11-02', hasta: '2026-11-22' }), { desde: '2026-11-02', hasta: '2026-11-22' }, 'lunes y domingo quedan');
  assert.deepEqual(CONS.rangoMcba({ desde: '2026-12-31', hasta: '2026-12-31' }), { desde: '2026-12-28', hasta: '2027-01-03' }, 'cruza el año');
  assert.deepEqual(CONS.rangoMcba({}), { desde: null, hasta: null }, 'sin fechas, todo');
  // Y es lo que usa la ruta para las herramientas que lo piden.
  assert.match(leer('src/servicios/sg_precios_consultas.js'), /fuentes\.mcba = leerMcba\(db, rangoMcba\(p\)\)/);
});

test('«provisorio»: más de la mitad sin un precio que sirva; si parte es un precio raro, el globito lo dice', () => {
  // A: 60 bultos con un precio raro (error de carga) y 40 con precio sano. Nada en consignación, pero
  // su índice se apoya en 40 de 100 bultos: provisorio, y el motivo no puede decir «sin precio» a secas.
  const filas = [R({ cliente: 'A', cantidad: 60, precio: 1000 }), R({ cliente: 'A', remito: 'R2', cantidad: 40, precio: 102 }),
    R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 105 }), R({ cliente: 'D', precio: 98 })];
  const o = A.comparables(A.armarContexto(filas)).get('A');
  assert.deepEqual([o.q, o.qP, o.qSin, o.qRaro], [100, 40, 0, 60]);
  assert.equal(o.provisorio, true);
  assert.match(A.tipCliente({ ...o, pocaBase: false }), /Provisorio: 60% de sus bultos todavía no tiene precio o lo tiene raro/);
  // Con 60 en consignación (precio 0): provisorio, y el motivo es sólo «sin precio».
  const filas2 = [R({ cliente: 'A', cantidad: 60, precio: 0 }), R({ cliente: 'A', remito: 'R2', cantidad: 40, precio: 102 }),
    R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 105 })];
  const o2 = A.comparables(A.armarContexto(filas2)).get('A');
  assert.equal(o2.provisorio, true);
  const tip2 = A.tipCliente({ ...o2, pocaBase: false });
  assert.match(tip2, /Provisorio: 60% de sus bultos todavía no tiene precio/);
  assert.ok(!tip2.includes('raro'), tip2);
});

test('renglones: el espacio que no se corta mantiene junto lo que va junto', () => {
  const r = A.renglones('Pagó de menos $ 1,2 M en total', 70, 11);
  assert.ok(r.some((l) => l.includes('$ 1,2 M')), JSON.stringify(r));
});
