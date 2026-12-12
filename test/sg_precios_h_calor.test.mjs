// ══ COMPARADOR · ANÁLISIS DE CLIENTES: MAPA DE CALOR CLIENTE × PRODUCTO (V1165) ══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · cada casillero es el cociente de sumas del cliente EN ESA COLUMNA, contra los demás sin él,
//     el mismo producto en la misma semana (no un promedio de desvíos);
//   · adentro de una familia la mezcla no cuenta, y el grande no se esconde en el promedio;
//   · lo sin precio cuenta en el volumen y no en el precio, y «s/p», «·» y vacío no se confunden;
//   · poca base: gris en cursiva, sin color, y afuera del «del más bajo al más alto»;
//   · «Todo» es el número de la matriz, no el promedio de la fila;
//   · las filas y columnas que no entran se dicen, y la tabla tiene todo;
//   · cada frase del «Cómo se lee» que se puede chequear, con su assert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const M = await imp('src/servicios/sg_precios_h_calor.js');
const CALOR = M.default;
const MATRIZ = (await imp('src/servicios/sg_precios_h_matriz.js')).default;

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
function correr(filas, opc = {}, op = {}, ancho = 1000) {
  const ctx = A.armarContexto(filas, opc);
  const d = CALOR.analizar(ctx, op);
  return { ctx, d, r: CALOR.dibujar(d, { ancho, op, ctx }) };
}
const cli = (d, k) => d.clientes.find((c) => c.clave === k);
const cas = (d, k, col) => cli(d, k).casilleros.get(col);
// El casillero DIBUJADO: se lo encuentra por su globito, que empieza con «cliente · columna».
function celdaSvg(svg, nombre, col) {
  const pre = 'data-tip="' + A.escTip(nombre + ' · ' + col) + '&#10;';
  const i = svg.indexOf(pre);
  assert.ok(i >= 0, 'no está dibujado el casillero ' + nombre + ' · ' + col);
  return svg.slice(svg.lastIndexOf('<g', i), svg.indexOf('</g>', i) + 4);
}
const fondo = (g) => (/<rect [^>]*fill="([^"]+)"/.exec(g) || [])[1];
const numero = (g) => (/<text [^>]*>([^<]*)<\/text>/.exec(g) || [])[1];

// Dos familias, tres clientes, la misma semana, 10 bultos cada uno.
//   DAMASCO: A 110, B 100, C 90   ·   MELON: A 80, B 100, C 100
const F1 = [
  R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
  R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 80 }),
  R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 100 }),
  R({ cliente: 'C', familia: 'MELON', producto: 'JAULA', precio: 100 }),
];

// ── el casillero ───────────────────────────────────────────────────────────────────
test('cómo se lee 1: cada casillero es lo que pagó por eso contra los demás SIN ÉL, el mismo producto la misma semana', () => {
  const { d, r } = correr(F1);
  assert.equal(d.modo, 'familias');
  assert.deepEqual(d.columnas.map((c) => c.key), ['DAMASCO', 'MELON']);
  // A en DAMASCO: pagó 1.100; a precio de los demás (B y C: 95) habría pagado 950.
  cerca(cas(d, 'A', 'DAMASCO').indice, 110 / 95 * 100);
  cerca(cas(d, 'A', 'DAMASCO').brecha, 150);
  cerca(cas(d, 'C', 'DAMASCO').indice, 90 / 105 * 100);
  cerca(cas(d, 'A', 'MELON').indice, 80);
  cerca(cas(d, 'B', 'MELON').indice, 100 / 90 * 100);
  // Y eso es lo que se dibuja: el número redondeado adentro.
  assert.equal(numero(celdaSvg(r.svg, 'A', 'DAMASCO')), '116');
  assert.equal(numero(celdaSvg(r.svg, 'A', 'MELON')), '80');
  assert.equal(numero(celdaSvg(r.svg, 'C', 'DAMASCO')), '86');
  // El globito: cliente · producto · índice (±%) · bultos comparables · semanas · plata.
  const tip = /data-tip="([^"]*)"/.exec(celdaSvg(r.svg, 'A', 'DAMASCO'))[1];
  assert.match(tip, /^A · DAMASCO&#10;Precio comparable: 115,8 \(\+15,8% contra los demás\)/);
  assert.match(tip, /Comparable: 10 bultos en 1 semana&#10;/);
  assert.match(tip, /Pagó de más: \$ 150/);
});

test('la semana cuenta: el que compró caro en julio no «paga más» que el que compró barato en diciembre', () => {
  const filas = [R({ cliente: 'A', fecha: '2026-07-07', precio: 300 }), R({ cliente: 'C', fecha: '2026-07-08', precio: 300 }),
    R({ cliente: 'B', fecha: '2026-12-01', precio: 100 }), R({ cliente: 'C', fecha: '2026-12-02', precio: 100 })];
  const { d } = correr(filas);
  cerca(cas(d, 'A', 'DAMASCO').indice, 100);
  cerca(cas(d, 'B', 'DAMASCO').indice, 100);
});

test('adentro de una familia la mezcla no cuenta: cada producto se compara contra el mismo producto', () => {
  // A paga 10% más por la caja de 10 y lo mismo por la de 5. La familia NO da el promedio de los dos
  // (105) sino el cociente de sumas: (4.400 + 1.000) / (4.000 + 1.000) = 108.
  const F2 = [R({ cliente: 'A', producto: 'CAJA 10', cantidad: 20, precio: 220 }), R({ cliente: 'B', producto: 'CAJA 10', cantidad: 20, precio: 200 }),
    R({ cliente: 'A', producto: 'CAJA 5', precio: 100 }), R({ cliente: 'B', producto: 'CAJA 5', precio: 100 })];
  const { d } = correr(F2);
  cerca(cas(d, 'A', 'DAMASCO').indice, 108);
  cerca(cas(d, 'B', 'DAMASCO').indice, 5000 / 5400 * 100);
  // El que lleva sólo la caja cara, al mismo precio que los demás, da 100: por bulto «paga» 200
  // contra 150 del otro, y no paga más.
  const sola = correr([R({ cliente: 'A', producto: 'CAJA 10', precio: 200 }), R({ cliente: 'B', producto: 'CAJA 10', precio: 200 }),
    R({ cliente: 'B', producto: 'CAJA 5', precio: 100 })]).d;
  cerca(cas(sola, 'A', 'DAMASCO').indice, 100);
});

test('el grande no se esconde: se lo compara contra los demás sin él', () => {
  const { d } = correr([R({ cliente: 'A', cantidad: 1000, precio: 90 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 100 })]);
  cerca(cas(d, 'A', 'DAMASCO').indice, 90);
});

test('cómo se lee 1: con familia elegida las columnas son sus productos; con producto elegido, sus semanas', () => {
  const F2 = [R({ cliente: 'A', producto: 'CAJA 10', cantidad: 20, precio: 220 }), R({ cliente: 'B', producto: 'CAJA 10', cantidad: 20, precio: 200 }),
    R({ cliente: 'A', producto: 'CAJA 5', precio: 100 }), R({ cliente: 'B', producto: 'CAJA 5', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 50 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 100 })];
  const p = correr(F2, { familia: 'DAMASCO' });
  assert.equal(p.d.modo, 'productos');
  assert.deepEqual(p.d.columnas.map((c) => c.key), ['CAJA 10', 'CAJA 5'], 'por volumen: 40 bultos y 20');
  cerca(cas(p.d, 'A', 'CAJA 10').indice, 110);
  cerca(cas(p.d, 'A', 'CAJA 5').indice, 100);
  assert.ok(celdaSvg(p.r.svg, 'A', 'DAMASCO · CAJA 10'));
  // Un producto elegido: las columnas son las semanas, en orden; A paga 110, 100 y 90.
  const sem = [];
  [['2026-11-03', 110], ['2026-11-10', 100], ['2026-11-17', 90]].forEach(([f, pa], i) => {
    sem.push(R({ cliente: 'A', fecha: f, precio: pa, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }));
  });
  const v = correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5' });
  assert.equal(v.d.modo, 'ventanas');
  assert.deepEqual(v.d.columnas.map((c) => c.key), ['2026-11-02', '2026-11-09', '2026-11-16'], 'cada semana por su lunes');
  assert.deepEqual(v.d.columnas.map((c) => c.t), ['sem. 2/11', 'sem. 9/11', 'sem. 16/11']);
  assert.deepEqual(v.d.columnas.map((c) => Math.round(cas(v.d, 'A', c.key).indice)), [110, 100, 90]);
  cerca(cli(v.d, 'A').indice, 100);
  assert.match(v.r.kpis[0].t, /semanas/);
  // Por mes, las columnas son los meses; con «todo el período» vuelve a ser un solo producto.
  assert.equal(correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5', momento: 'mes' }).d.columnas[0].t, 'noviembre 2026');
  assert.equal(correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5', momento: 'periodo' }).d.modo, 'productos');
});

// ── el color ───────────────────────────────────────────────────────────────────────
test('cómo se lee 2: verde azulado paga más, rojo paga menos, casi blanco igual; de 80 y de 120 no pasa', () => {
  // A paga 130 y B 100: A da 130 y B 100/130 = 76,9. Los dos pasan el tope de la escala.
  const { r } = correr([R({ cliente: 'A', precio: 130 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 102 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 101.8 })]);
  const caro = fondo(celdaSvg(r.svg, 'A', 'DAMASCO')), barato = fondo(celdaSvg(r.svg, 'B', 'DAMASCO'));
  assert.equal(caro, A.colorDesvio(130));
  assert.equal(caro, A.colorDesvio(120), 'de 120 para arriba, el mismo color');
  assert.equal(barato, A.colorDesvio(80), 'de 80 para abajo, el mismo color');
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  assert.ok(rgb(caro)[1] > rgb(caro)[0], 'paga más: verde azulado');
  assert.ok(rgb(barato)[0] > rgb(barato)[1], 'paga menos: rojo');
  // A 100,2 de los demás: casi blanco.
  assert.equal(fondo(celdaSvg(r.svg, 'A', 'MELON')), '#f4f4f4');
  // La leyenda es la misma escala: de 80 a 120, con sus tres nombres.
  for (const v of [80, 100, 120]) assert.ok(r.svg.includes('fill="' + A.colorDesvio(v) + '"'), 'falta el tramo ' + v);
  for (const t of ['paga menos', 'como los demás', 'paga más', '≤80', '≥120']) assert.ok(r.svg.includes('>' + t + '<'), 'falta ' + t);
});

test('el número se escribe en la tinta que más contraste da: oscuro sobre claro, blanco sobre lo muy intenso', () => {
  for (let v = 60; v <= 140; v += 0.5) {
    const f = A.colorDesvio(v);
    assert.equal(M.tintaSobre(f), A.COLOR.tinta, 'con la escala de la base gana siempre la tinta (' + v + ')');
    assert.ok(M.contraste(f, M.tintaSobre(f)) >= 4.5, 'contraste corto en ' + v);
  }
  assert.equal(M.tintaSobre('#0e3d7e'), '#ffffff');
  const { r } = correr(F1);
  assert.match(celdaSvg(r.svg, 'A', 'DAMASCO'), new RegExp('<text [^>]*fill="' + A.COLOR.tinta + '"'));
});

// ── lo que no tiene número ─────────────────────────────────────────────────────────
test('cómo se lee 3: «s/p» es todo sin precio, «·» es nadie con quién comparar, vacío es que no llevó; lo sin precio cuenta en el volumen', () => {
  const filas = [
    R({ cliente: 'A', precio: 110 }), R({ cliente: 'A', remito: 'R2', cantidad: 90, precio: 0, total: 0 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 80 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 100 }),
    // D: 500 bultos en consignación, todos sin precio todavía.
    R({ cliente: 'D', cantidad: 500, precio: 0, total: 0 }),
    // E: llevó damasco con precio una semana en que nadie más llevó.
    R({ cliente: 'E', fecha: '2026-11-17', cantidad: 20, precio: 100 }),
  ];
  const { d, r } = correr(filas);
  // A: lo sin precio no toca su precio (110 contra 100 de B) pero sí su volumen.
  cerca(cas(d, 'A', 'DAMASCO').indice, 110);
  assert.equal(cas(d, 'A', 'DAMASCO').q, 100);
  assert.equal(cas(d, 'A', 'DAMASCO').qSin, 90);
  assert.equal(cas(d, 'A', 'DAMASCO').qComp, 10);
  // D lleva más que nadie: va primero, aunque no tenga precio.
  assert.equal(d.clientes[0].clave, 'D');
  assert.equal(cas(d, 'D', 'DAMASCO').estado, 'sinprecio');
  assert.equal(cli(d, 'D').motivo, 'todo sin precio todavía');
  assert.equal(cas(d, 'E', 'DAMASCO').estado, 'sinref');
  assert.equal(cas(d, 'E', 'MELON').estado, 'nada');
  const gD = celdaSvg(r.svg, 'D', 'DAMASCO'), gE = celdaSvg(r.svg, 'E', 'DAMASCO'), gV = celdaSvg(r.svg, 'E', 'MELON');
  assert.equal(numero(gD), 's/p');
  assert.equal(numero(gE), '·');
  assert.equal(numero(gV), undefined, 'el que no llevó no tiene nada escrito');
  for (const g of [gD, gE]) assert.equal(fondo(g), '#fff', 'sin número no hay color');
  assert.equal(fondo(gV), 'transparent');
  assert.match(gV, /No llevó/);
  // En la tabla, lo mismo con su motivo.
  assert.match(r.tabla, /<td style="text-align:right" title="Llevó 500 bultos, todos sin precio todavía">s\/p<\/td>/);
  assert.match(r.tabla, /title="Llevó 20 bultos con precio, pero nadie más llevó lo mismo en el mismo momento">·<\/td>/);
});

test('cómo se lee 3: con menos de 10 bultos para comparar el número va gris, en cursiva y sin color', () => {
  // F lleva 5 bultos a 150. Los demás: A 110, B 100, C 90 (10 bultos cada uno).
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
    R({ cliente: 'F', cantidad: 5, precio: 150 })];
  const { d, r } = correr(filas);
  assert.equal(M.MIN_BULTOS_CASILLERO, 10);
  assert.equal(cas(d, 'F', 'DAMASCO').estado, 'poca');
  cerca(cas(d, 'F', 'DAMASCO').indice, 150);
  assert.equal(cas(d, 'A', 'DAMASCO').estado, 'medido', '10 bultos justos ya alcanzan');
  const g = celdaSvg(r.svg, 'F', 'DAMASCO');
  assert.equal(fondo(g), '#fff');
  assert.match(g, /font-style="italic"/);
  assert.match(g, new RegExp('<text [^>]*fill="' + A.COLOR.tinta2 + '"[^>]*>150</text>'));
  assert.match(g, /Poca base/);
  assert.doesNotMatch(celdaSvg(r.svg, 'A', 'DAMASCO'), /italic/);
});

test('cómo se lee 3: en «Todo» la poca base es la de la matriz (menos de 20 bultos o menos de 3 comparaciones)', () => {
  const { ctx, d, r } = correr(F1);
  // Cada cliente tiene 2 celdas comparables (dos familias, una semana): poca base en la matriz y acá.
  assert.equal(A.comparables(ctx).get('A').pocaBase, true);
  assert.equal(cli(d, 'A').pocaBase, true);
  assert.match(celdaSvg(r.svg, 'A', 'todo junto'), /font-style="italic"/);
  // Con tres semanas de 10 bultos (30 bultos, 3 celdas) ya tiene base: va con color.
  const filas = [];
  ['2026-11-03', '2026-11-10', '2026-11-17'].forEach((f, i) => filas.push(R({ cliente: 'A', fecha: f, precio: 110, remito: 'a' + i }),
    R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i })));
  const b = correr(filas);
  assert.equal(cli(b.d, 'A').pocaBase, false);
  const g = celdaSvg(b.r.svg, 'A', 'todo junto');
  assert.doesNotMatch(g, /italic/);
  assert.equal(fondo(g), A.colorDesvio(110));
  // Tres semanas pero de 5 bultos: 15 bultos para comparar, menos de 20. Poca base otra vez.
  const chico = [];
  ['2026-11-03', '2026-11-10', '2026-11-17'].forEach((f, i) => chico.push(R({ cliente: 'A', fecha: f, cantidad: 5, precio: 110, remito: 'a' + i }),
    R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i })));
  const c = correr(chico);
  assert.equal(cli(c.d, 'A').nCeldas, 3);
  assert.equal(cli(c.d, 'A').pocaBase, true);
  assert.match(celdaSvg(c.r.svg, 'A', 'todo junto'), /font-style="italic"/);
});

// ── «Todo» ─────────────────────────────────────────────────────────────────────────
test('cómo se lee 4: «Todo» es el número de la matriz, no el promedio de la fila', () => {
  const { ctx, d, r } = correr(F1);
  // A: (1.100 + 800) / (950 + 1.000) = 97,44. El promedio de su fila daría (115,8 + 80) / 2 = 97,9.
  cerca(cli(d, 'A').indice, 1900 / 1950 * 100);
  cerca(cli(d, 'A').indice, A.comparables(ctx).get('A').indice);
  const mz = MATRIZ.analizar(A.armarContexto(F1), {}).puntos.find((p) => p.clave === 'A');
  cerca(cli(d, 'A').indice, mz.indice);
  assert.ok(Math.abs(cli(d, 'A').indice - (cas(d, 'A', 'DAMASCO').indice + cas(d, 'A', 'MELON').indice) / 2) > 0.4);
  assert.equal(numero(celdaSvg(r.svg, 'A', 'todo junto')), '97');
});

test('cómo se lee 4: «Todo» incluye también lo que no entró en el ancho', () => {
  const filas = [];
  for (let i = 1; i <= 8; i++) {
    const fam = 'FAM' + i;
    filas.push(R({ cliente: 'A', familia: fam, producto: 'P', cantidad: 100 - i, precio: i === 8 ? 150 : 100, remito: 'a' + i }),
      R({ cliente: 'B', familia: fam, producto: 'P', cantidad: 100 - i, precio: 100, remito: 'b' + i }));
  }
  const { ctx, d, r } = correr(filas, {}, {}, 360);
  assert.ok(!r.datos.columnas.includes('FAM8'), 'FAM8 (la de menos volumen) no entra a 360 px');
  // A pagó 50% más en FAM8: eso está en su «Todo» aunque la columna no se vea.
  cerca(cli(d, 'A').indice, A.comparables(ctx).get('A').indice);
  assert.ok(cli(d, 'A').indice > 105);
});

// ── las filas y las columnas ───────────────────────────────────────────────────────
// 20 clientes en la misma semana: C01 lleva 200 bultos, C02 190… C20 10. El precio sube con el
// número del cliente salvo C18, el más caro de todos.
function veinte() {
  const out = [];
  for (let i = 1; i <= 20; i++) {
    const k = 'C' + String(i).padStart(2, '0');
    out.push(R({ cliente: k, cantidad: 210 - 10 * i, precio: i === 18 ? 150 : 90 + i, remito: k }));
  }
  return out;
}

test('cómo se lee 5: se ven los que más llevan, los elegidos siempre (marcados) y lo demás está en la tabla', () => {
  const { d, r } = correr(veinte(), { seguidos: ['C20'] }, { filas: '15' });
  assert.equal(r.datos.filas.length, 16);
  assert.deepEqual(r.datos.filas.slice(0, 15), d.clientes.slice(0, 15).map((c) => c.clave));
  assert.equal(r.datos.filas[0], 'C01');
  assert.ok(r.datos.filas.includes('C20'), 'el elegido entra aunque sea el que menos lleva');
  assert.ok(!r.datos.filas.includes('C16'));
  assert.equal(r.datos.filasOcultas, 4);
  assert.ok(r.svg.includes('>y 4 clientes más en la tabla<'));
  assert.ok(r.notas.some((n) => /los 15 clientes que más llevan y 1 elegido; los otros 4 están en la tabla/.test(n)));
  // El elegido lleva su raya a la izquierda y el nombre en negrita.
  const nom = r.svg.slice(r.svg.indexOf('<g class="cpr-m" data-tip="C20&#10;'), r.svg.indexOf('</g>', r.svg.indexOf('<g class="cpr-m" data-tip="C20&#10;')));
  assert.match(nom, /class="cpr-calor-eleg"/);
  assert.match(nom, /font-weight="700"/);
  assert.equal((r.svg.match(/cpr-calor-eleg/g) || []).length, 1);
  // La tabla tiene a los 20.
  assert.equal((r.tabla.match(/<tr data-clave=/g) || []).length, 20);
  // «Todos» los muestra a todos, sin aviso.
  const t = correr(veinte(), {}, { filas: 'todos' }).r;
  assert.equal(t.datos.filas.length, 20);
  assert.ok(!/más en la tabla/.test(t.svg));
  // «Los 30»: con 35 clientes se ven 30 y se avisan 5.
  const muchos = veinte().concat(Array.from({ length: 15 }, (_, i) => R({ cliente: 'D' + String(i + 1).padStart(2, '0'), cantidad: 5, precio: 100, remito: 'd' + i })));
  const t30 = correr(muchos, {}, { filas: '30' }).r;
  assert.equal(t30.datos.filas.length, 30);
  assert.ok(t30.svg.includes('>y 5 clientes más en la tabla<'));
  assert.equal((t30.tabla.match(/<tr data-clave=/g) || []).length, 35);
});

test('cómo se lee 5: las columnas que no entran en el ancho se avisan y están en la tabla', () => {
  const filas = [];
  for (let i = 1; i <= 8; i++) {
    filas.push(R({ cliente: 'A', familia: 'FAM' + i, producto: 'P', cantidad: 100 - i, precio: 100 + i, remito: 'a' + i }),
      R({ cliente: 'B', familia: 'FAM' + i, producto: 'P', cantidad: 100 - i, precio: 100, remito: 'b' + i }));
  }
  const chico = correr(filas, {}, {}, 360).r;
  assert.deepEqual(chico.datos.columnas, ['FAM1', 'FAM2', 'FAM3'], 'a 360 px entran 3, las de más volumen');
  assert.equal(M.ANCHO_MIN_COLUMNA, 56);
  assert.ok(chico.datos.colW >= M.ANCHO_MIN_COLUMNA);
  assert.ok(chico.svg.includes('>y 5 familias más en la tabla<'));
  for (let i = 1; i <= 8; i++) assert.ok(chico.tabla.includes('>FAM' + i + '</th>'), 'la tabla no tiene FAM' + i);
  const grande = correr(filas, {}, {}, 1400).r;
  assert.equal(grande.datos.columnas.length, 8);
  assert.ok(!/familias más en la tabla/.test(grande.svg));
  // Por semanas, si no entran, se ven las últimas.
  const sem = [];
  for (let i = 0; i < 10; i++) {
    const f = new Date(Date.UTC(2026, 8, 1 + 7 * i)).toISOString().slice(0, 10);
    sem.push(R({ cliente: 'A', fecha: f, precio: 110, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }));
  }
  const v = correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5' }, {}, 360);
  assert.equal(v.r.datos.columnas[v.r.datos.columnas.length - 1], v.d.columnas[v.d.columnas.length - 1].key, 'la última semana se ve');
  assert.ok(v.r.svg.includes('>y ' + v.r.datos.columnasOcultas + ' semanas más en la tabla<'));
});

test('un producto que nadie pudo comparar no se dibuja, pero se avisa y está en la tabla con su «·»', () => {
  const { d, r } = correr(F1.concat([R({ cliente: 'A', familia: 'SANDIA', producto: 'GRANDE', cantidad: 400, precio: 30 })]));
  const s = d.columnas.find((c) => c.key === 'SANDIA');
  assert.equal(s.sinComparar, true);
  assert.equal(s.motivo, 'nadie llevó lo mismo en el mismo momento que otro cliente');
  assert.ok(!r.datos.columnas.includes('SANDIA'));
  assert.ok(r.avisos.some((a) => a.includes('**SANDIA**')));
  assert.ok(r.tabla.includes('>SANDIA</th>'));
});

test('ordenar «por precio» pone arriba al que más paga contra los demás', () => {
  // B: (1.000 + 1.000) / (1.000 + 900) = 105,3; A y C: 97,4 (empatan: van por volumen y nombre).
  const { d, r } = correr(F1, {}, { orden: 'indice' });
  assert.deepEqual(d.clientes.map((c) => c.clave), ['B', 'A', 'C']);
  assert.deepEqual(r.datos.filas, ['B', 'A', 'C']);
  assert.ok(r.svg.includes('>por precio<'));
  // Los que no se pueden medir van al final.
  const con = correr(F1.concat([R({ cliente: 'D', cantidad: 900, precio: 0, total: 0 })]), {}, { orden: 'indice' }).d;
  assert.equal(con.clientes[con.clientes.length - 1].clave, 'D');
});

// ── el pie ─────────────────────────────────────────────────────────────────────────
test('cómo se lee 6: abajo, cuántos se midieron y del más bajo al más alto, sin los de poca base y sobre TODOS', () => {
  // A 110, B 100, C 90 (10 bultos) y F 150 (5 bultos, poca base):
  //   A = 110 / ((3.750 − 1.100) / 25) = 103,8   B = 100 / 110 = 90,9   C = 90 / 114 = 78,9
  const { d, r } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
    R({ cliente: 'F', cantidad: 5, precio: 150 })]);
  const c = d.columnas[0];
  assert.equal(c.nMedidos, 4);
  assert.equal(c.nConBase, 3);
  assert.equal(c.lo.clave, 'C');
  assert.equal(c.hi.clave, 'A', 'el 150 de F es de poca base: no cuenta');
  cerca(c.lo.indice, 90 / 114 * 100);
  cerca(c.hi.indice, 110 / 106 * 100);
  assert.ok(r.svg.includes('>79–104<'));
  assert.ok(r.svg.includes('>Del más bajo al más alto<'));
  assert.match(r.tabla, /<tfoot><tr><td style="text-align:left">Clientes medidos<\/td><td style="text-align:right"><\/td><td style="text-align:right">4<\/td>/);
  assert.match(r.tabla, /<td style="text-align:left">Del más bajo al más alto<\/td>.*79–104/);
  // Sobre TODOS los medidos, no sólo los que se ven: el más caro (C18) queda fuera de las 15 filas.
  const v = correr(veinte(), {}, { filas: '15' });
  assert.ok(!v.r.datos.filas.includes('C18'));
  assert.equal(v.d.columnas[0].nMedidos, 20);
  assert.equal(v.d.columnas[0].hi.clave, 'C18');
  assert.equal(v.d.columnas[0].lo.clave, 'C01');
  // Y no va un promedio: daría casi 100 siempre.
  assert.ok(!/>Promedio</.test(v.r.svg));
  assert.ok(v.r.notas.some((n) => n.startsWith('Abajo no va un promedio a propósito')));
  // En F1, DAMASCO: lo que pagaron todos contra lo que habrían pagado a precio de los demás da 100 justo.
  const dam = correr(F1).d.clientes.map((x) => x.casilleros.get('DAMASCO'));
  cerca(dam.reduce((s, x) => s + x.imp, 0) / dam.reduce((s, x) => s + x.aRef, 0) * 100, 100);
});

test('cómo se lee 7: un clic en el nombre o en un casillero abre la ficha (data-clave en cada marca)', () => {
  const { r } = correr(F1);
  assert.ok(/<g class="cpr-m" data-tip="A&#10;[^"]*" data-clave="A">/.test(r.svg), 'el nombre');
  assert.match(celdaSvg(r.svg, 'A', 'DAMASCO'), /data-clave="A"/);
  assert.match(celdaSvg(r.svg, 'A', 'MELON'), /data-clave="A"/);
  assert.match(celdaSvg(r.svg, 'A', 'todo junto'), /data-clave="A"/);
  // Cada casillero, cada nombre y cada «Todo» tiene su globito.
  const marcas = r.svg.match(/<g class="cpr-m"[^>]*>/g);
  assert.equal(marcas.length, 3 * (1 + 2 + 1));
  for (const m of marcas) assert.match(m, /data-tip="[^"]+"/);
  assert.match(r.tabla, /<a class="cpr-at-cli" data-clave="A">A<\/a>/);
});

// ── las fichas de arriba y las notas ───────────────────────────────────────────────
test('las fichas: clientes × productos medidos, el producto más disparejo y el cliente más parejo y más desparejo', () => {
  // DAMASCO: A 100, B 120, C 80 → 100; 133,3; 72,7     MELON: todos 100 → 100
  // UVA:     A 100, B 85, C 120 → 97,6; 77,3; 129,7
  const filas = [];
  const P = { DAMASCO: [100, 120, 80], MELON: [100, 100, 100], UVA: [100, 85, 120] };
  for (const [fam, ps] of Object.entries(P)) ['A', 'B', 'C'].forEach((k, i) => filas.push(R({ cliente: k, familia: fam, producto: 'P', precio: ps[i] })));
  const { d, r } = correr(filas);
  cerca(cas(d, 'B', 'DAMASCO').indice, 120 / 90 * 100);
  cerca(cas(d, 'C', 'UVA').indice, 120 / 92.5 * 100);
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.equal(k['Clientes × familias medidos'].v, '3 × 3');
  assert.match(k['Clientes × familias medidos'].s, /^9 casilleros con comparación/);
  assert.equal(k['Más diferencia entre clientes'].v, 'DAMASCO');
  // 133,3 − 72,7 = 60,6; pero se muestran 73 y 133, así que los puntos son 60: la cuenta que hace el que lee.
  assert.match(k['Más diferencia entre clientes'].s, /^del 73 al 133: 60 puntos/);
  assert.equal(k['El más parejo'].v, 'A');
  assert.equal(k['El más parejo'].s, 'entre 98 y 100 en sus 3 familias');
  assert.equal(k['El más desparejo'].v, 'C');
  assert.equal(k['El más desparejo'].s, '73 en DAMASCO, 130 en UVA');
  // Si el más parejo paga lo mismo en todo, no dice «entre 110 y 110».
  //   DAMASCO: A 110, B 100, C 100 → A 110     MELON: A 110, B 90, C 110 → A 110
  const igual = [];
  for (const [fam, ps] of Object.entries({ DAMASCO: [110, 100, 100], MELON: [110, 90, 110] })) {
    ['A', 'B', 'C'].forEach((x, i) => igual.push(R({ cliente: x, familia: fam, producto: 'P', precio: ps[i] })));
  }
  const ki = Object.fromEntries(correr(igual).r.kpis.map((x) => [x.t, x]));
  assert.equal(ki['El más parejo'].v, 'A');
  assert.equal(ki['El más parejo'].s, '110 en sus 2 familias');
  assert.equal(ki['El más desparejo'].v, 'C');
  assert.equal(ki['El más desparejo'].s, '95 en DAMASCO, 110 en MELON');
});

test('las notas nombran las filas todas rojas y las columnas casi todas rojas', () => {
  // A paga 90 en las dos familias (85,7 contra los demás): toda roja. C paga 110: toda verde.
  const filas = [];
  for (const fam of ['DAMASCO', 'MELON']) [['A', 90], ['B', 100], ['C', 110]].forEach(([k, p]) => filas.push(R({ cliente: k, familia: fam, producto: 'P', precio: p })));
  const { r } = correr(filas);
  assert.ok(r.notas.some((n) => n.startsWith('**Una fila toda roja**') && n.includes('Entre los que se ven: A.')));
  assert.ok(r.notas.some((n) => n.startsWith('**Una fila toda verde**') && n.includes(': C.')));
  // Un grande que paga 120 y tres chicos a 100: para los chicos, «los demás» son sobre todo el grande.
  const col = correr([R({ cliente: 'G', cantidad: 100, precio: 120 }), R({ cliente: 'P', precio: 100 }), R({ cliente: 'Q', precio: 100 }),
    R({ cliente: 'S', precio: 100 })]).r;
  assert.ok(col.notas.some((n) => n.startsWith('**Una columna casi toda roja**') && n.includes('DAMASCO (3 de 4 clientes pagan menos)')));
});

// ── seguridad, bordes, pureza ──────────────────────────────────────────────────────
test('lo que trae el Excel se escribe como texto: nombres con < " & no se cuelan en el dibujo ni en la tabla', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const f = [];
  for (let i = 0; i < 4; i++) {
    const fe = new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
    f.push(R({ cliente: malo, clave: 'MALO"<x>', fecha: fe, cantidad: 30, precio: 120, remito: 'm' + i, familia: 'F<b>', producto: '<i>P</i>' }));
    f.push(R({ cliente: 'B', fecha: fe, cantidad: 30, precio: 100, remito: 'b' + i, familia: 'F<b>', producto: '<i>P</i>' }));
  }
  for (const opc of [{ seguidos: ['MALO"<x>'] }, { seguidos: ['MALO"<x>'], familia: 'F<b>' }, { familia: 'F<b>', producto: '<i>P</i>' }]) {
    const { r } = correr(f, opc, {}, 800);
    for (const t of [r.svg, r.tabla]) {
      assert.ok(!t.includes('<img'), 'se coló una etiqueta');
      assert.ok(!t.includes('F<b>') && !t.includes('<i>P'), 'se coló el producto');
      assert.ok(!t.includes('data-clave="MALO"<'), 'se coló la clave');
    }
    assert.ok(r.svg.includes('&lt;img'));
    // Los globitos y las claves: las comillas también van escapadas.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(r.svg.includes('data-clave="MALO&quot;&lt;x&gt;"'));
  }
});

test('casos borde: sin remitos, un solo cliente, todo sin precio, y «sólo los elegidos» con uno solo', () => {
  const nada = correr([]).r;
  assert.equal(nada.vacio.titulo, 'No hay remitos para mirar');
  assert.equal(nada.svg, '');
  const uno = correr([R({ cliente: 'A' }), R({ cliente: 'A', familia: 'MELON', producto: 'JAULA' })]).r;
  assert.equal(uno.vacio.titulo, 'No hay con qué comparar');
  assert.match(uno.vacio.texto, /un solo cliente/);
  assert.match(uno.tabla, /nadie más llevó lo mismo en el mismo momento/, 'el que no se puede comparar va a la tabla con su motivo');
  const sinP = correr([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })]).r;
  assert.match(sinP.vacio.texto, /sin precio todavía/);
  assert.match(sinP.tabla, /s\/p/);
  assert.equal((sinP.tabla.match(/<tr data-clave=/g) || []).length, 2);
  const eleg = correr(F1, { base: 'elegidos', seguidos: ['A'] }).r;
  assert.match(eleg.vacio.texto, /sólo entre los elegidos/);
  // Un elegido que no tiene remitos en lo que se mira, se avisa.
  assert.ok(correr(F1, { seguidos: ['ZZZ'] }).r.avisos.some((a) => a.startsWith('**ZZZ** (elegido) no tiene remitos')));
});

test('contra «sólo los elegidos»: se comparan entre ellos y los demás no entran ni a la tabla', () => {
  const { d, r } = correr(F1, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['A', 'B']);
  cerca(cas(d, 'A', 'DAMASCO').indice, 110);   // contra B solo: C no cuenta
  assert.ok(!r.tabla.includes('data-clave="C"'));
});

test('analizar es pura y repetible: el mismo dato da lo mismo, y no toca los renglones', () => {
  const filas = veinte().concat(F1.map((x) => ({ ...x, clave: 'Z' + x.clave, cliente: 'Z' + x.cliente })));
  const ctx1 = A.armarContexto(filas), ctx2 = A.armarContexto(filas);
  const antes = JSON.stringify(ctx1.filas);
  const d1 = CALOR.analizar(ctx1, { filas: '15', orden: 'indice' });
  assert.equal(JSON.stringify(ctx1.filas), antes);
  assert.deepEqual(d1, CALOR.analizar(ctx2, { filas: '15', orden: 'indice' }));
  assert.deepEqual(CALOR.dibujar(d1, { ancho: 900 }), CALOR.dibujar(CALOR.analizar(ctx2, { filas: '15', orden: 'indice' }), { ancho: 900 }));
  // El margen de cada casillero se sortea con semilla fija: da siempre lo mismo.
  const sem = [];
  for (let i = 0; i < 6; i++) {
    const f = new Date(Date.UTC(2026, 8, 1 + 7 * i)).toISOString().slice(0, 10);
    sem.push(R({ cliente: 'A', fecha: f, precio: 105 + (i % 3) * 5, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }));
  }
  const m1 = cas(correr(sem).d, 'A', 'DAMASCO'), m2 = cas(correr(sem).d, 'A', 'DAMASCO');
  assert.ok(m1.ic && m1.ic.lo > 100, 'paga más todas las semanas: el margen no toca el 100');
  assert.equal(m1.firme, true);
  assert.deepEqual(m1.ic, m2.ic);
});

test('el ancho: se dibuja al ancho recibido, entre 320 y 1.800, y a 360 px nada se sale', () => {
  const filas = [];
  for (let i = 1; i <= 8; i++) {
    filas.push(R({ cliente: 'COMERCIALIZADORA DEL NORTE GRANDE S.A.', familia: 'FAMILIA DE NOMBRE LARGO ' + i, producto: 'P', cantidad: 100 - i, precio: 100 + i, remito: 'a' + i }),
      R({ cliente: 'B', familia: 'FAMILIA DE NOMBRE LARGO ' + i, producto: 'P', cantidad: 100 - i, precio: 100, remito: 'b' + i }));
  }
  for (const [pedido, W] of [[100, 320], [360, 360], [720, 720], [1400, 1400], [5000, 1800]]) {
    const { r } = correr(filas, { seguidos: ['B'] }, {}, pedido);
    assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '" viewBox="0 0 ' + W + ' ' + r.alto + '"'));
    for (const m of r.svg.matchAll(/<rect x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"/g)) {
      assert.ok(Number(m[1]) >= 0 && Number(m[1]) + Number(m[2]) <= W + 0.5, 'un casillero se sale a ' + W + ' px');
    }
    // Los textos: ninguno empieza antes de 0 ni termina después del ancho (con la medida de DM Sans).
    let nTextos = 0;
    for (const m of r.svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
      const atr = (n) => (new RegExp('(?:^| )' + n + '="([^"]*)"').exec(m[1]) || [])[1];
      const x = Number(atr('x')), ancla = atr('text-anchor') || 'start';
      const w = M.anchoEst(m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), Number(atr('font-size')));
      const x0 = ancla === 'end' ? x - w : ancla === 'middle' ? x - w / 2 : x;
      assert.ok(x0 >= -0.5 && x0 + w <= W + 0.5, '«' + m[2] + '» se sale a ' + W + ' px');
      nTextos++;
    }
    assert.ok(nTextos > 30, 'no se encontraron los textos');
  }
});

test('los títulos largos se parten en renglones y lo que no entra termina en «…»', () => {
  assert.deepEqual(M.renglones('LNB 10 CUBETAS BANDEJA CARTON', 122, 11, 3), ['LNB 10 CUBETAS', 'BANDEJA CARTON']);
  const tres = M.renglones('LNB 10 CUBETAS BANDEJA CARTON', 50, 11, 3);
  assert.equal(tres.length, 3);
  assert.ok(tres[2].endsWith('…'));
  for (const l of tres) assert.ok(M.anchoEst(l, 11) <= 50);
  assert.equal(M.cortarAncho('ROMERO S.R.L.', 200, 11.5), 'ROMERO S.R.L.');
  assert.ok(M.cortarAncho('DISTRIBUIDORA OESTE', 80, 11.5).endsWith('…'));
  // La medida es la de DM Sans semibold, con 3% de colchón (medida en el navegador: 55,3 px).
  const w = M.anchoEst('DAMASCO', 11);
  assert.ok(w > 55.3 && w < 55.3 * 1.06, 'DAMASCO mide ' + w);
});

test('el catálogo la tiene lista: sin «pendiente», en «precio», con sus controles, y corre de punta a punta', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  const h = CAT.herramienta('calor');
  assert.equal(h, CALOR);
  assert.ok(!('pendiente' in h));
  assert.equal(h.grupo, 'precio');
  assert.equal(h.orden, 3);
  assert.deepEqual(h.usa, ['momento', 'base']);
  assert.ok(h.comoSeLee.length >= 5);
  assert.deepEqual(CAT.opcionesDe(h, {}), { filas: '15', orden: 'volumen' });
  assert.deepEqual(CAT.opcionesDe(h, { filas: 'todos', orden: 'indice' }), { filas: 'todos', orden: 'indice' });
  assert.deepEqual(CAT.opcionesDe(h, { filas: '99', orden: '<script>' }), { filas: '15', orden: 'volumen' });
  const r = CAT.correrHerramienta('calor', F1, { seguidos: ['A'], filas: '30' }, { ancho: 700 });
  assert.equal(r.pendiente, false);
  assert.ok(r.svg.startsWith('<svg'));
  assert.equal(r.op.filas, '30');
});
