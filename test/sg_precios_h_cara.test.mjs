// ══ COMPARADOR · ANÁLISIS DE CLIENTES: CARA A CARA ENTRE CLIENTES (V1165) ═══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · un par se mide SÓLO en lo que llevaron los dos (mismo producto, mismo ENVASE, mismo
//     momento; por partida, también el envase), con el peso del que llevó menos, y A contra B ×
//     B contra A da 10.000;
//   · el margen es EXACTAMENTE margenIndice de la base (95%, semanas enteras, piso con la
//     casualidad de todos los pares) y no depende de quién más esté en la matriz;
//   · lo sin precio no entra en la cuenta (sí en los bultos), y más de la mitad sin precio es
//     PROVISORIO: hueco;
//   · lo dudoso se ve dudoso (hueco, gris en cursiva, «·») y no suma en la última columna;
//   · quiénes entran (elegidos, los 8 de más volumen VALORIZADO, hasta 12) y que nada se pierde callado;
//   · el aviso de mes o período lo pone el catálogo (una vez); lo que se sugiere probar no es lo
//     que ya está elegido; sin jerga ni «90%»;
//   · emparejar por partida, los casos borde, el escape y que se dibuja a cualquier ancho sin
//     que nada se salga ni un número pise el borde de su casillero; si los números no entran, no
//     va ninguno y se dice; en angosto la tabla deja afuera sólo las columnas de apoyo;
//   · el globito de cada cliente es contra todos aunque arriba diga «contra los elegidos»;
//   · con clusters (V1166): dos clusters cara a cara, los clientes que comparten afuera de las dos
//     puntas (y se dice cuántos), «=» si tienen los mismos clientes, «sólo los del cluster X» y el piso
//     de la casualidad de los clientes (20 mutaciones en AN/cl-cara-lote/mutar.mjs, todas rojas);
//   · con clusters (V1168): entran sólo los elegidos arriba, sin completar (con uno solo, el vacío dice
//     que hay que elegir otro arriba), y sacar uno no le cambia el margen a los pares que quedan.
// Cada frase de «Cómo se lee» que se puede chequear tiene su assert (se cita al lado). Se probó
// mutando el módulo (69 cambios: AN/rev-cara/mutaciones-cara.json y mutaciones2/3/4.mjs): todos rojos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const CA = await imp('src/servicios/sg_precios_h_cara.js');
const CARA = CA.default;
const CAT = await imp('src/servicios/sg_precios_herramientas.js');

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
const lunes = (i) => new Date(Date.UTC(2026, 6, 6 + 7 * i)).toISOString().slice(0, 10);   // 6/7/2026 es lunes
const OP = { emparejar: 'producto' };
const analizar = (filas, opc = {}, op = OP) => CARA.analizar(A.armarContexto(filas, opc), op);
// El par (ka, kb) visto desde ka.
function par(d, ka, kb) {
  const i = d.clientes.findIndex((c) => c.clave === ka), j = d.clientes.findIndex((c) => c.clave === kb);
  assert.ok(i >= 0 && j >= 0, 'falta ' + ka + ' o ' + kb);
  const p = d.pares.find((x) => (x.i === i && x.j === j) || (x.i === j && x.j === i));
  const ida = p.i === i;
  return { ...p, rel: ida ? p.rel : p.relInv, relInv: ida ? p.relInv : p.rel, ic: ida ? p.ic : p.icInv, icInv: ida ? p.icInv : p.ic,
    items: p.items.map((it) => ({ ...it, rel: ida ? it.rel : it.relInv })) };
}
const cli = (d, k) => d.clientes.find((c) => c.clave === k);
// El casillero de un par en el dibujo: se lo encuentra por el comienzo de su globito.
function casillero(svg, comienzo) {
  const m = new RegExp('<g class="cpr-m" style="cursor:default" data-tip="' + comienzo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^"]*">(.*?)</g>').exec(svg);
  assert.ok(m, 'no está el casillero «' + comienzo + '»');
  return m[1];
}

// ── el par hecho a mano ─────────────────────────────────────────────────────────────
// A y B llevan lo mismo en tres celdas (producto × semana):
//   CAJA 5,  semana 1: A 10 a 120, B 40 a 100 → w = 10
//   CAJA 10, semana 1: A 30 a  50, B 10 a  60 → w = 10
//   CAJA 5,  semana 2: A 20 a 110, B 20 a 100 → w = 20
// relación = (10·120 + 10·50 + 20·110) / (10·100 + 10·60 + 20·100) × 100 = 3.900 / 3.600 × 100.
// Además: A lleva sola la JAULA (no entra), B lleva sola la CAJA 5 de la semana 3 (no entra) y A
// tiene 100 bultos SIN PRECIO en la primera celda (cuentan en el volumen, no en la cuenta).
const MANO = [
  R({ cliente: 'A', fecha: '2026-11-03', producto: 'CAJA 5', cantidad: 10, precio: 120, remito: 'a1' }),
  R({ cliente: 'B', fecha: '2026-11-04', producto: 'CAJA 5', cantidad: 40, precio: 100, remito: 'b1' }),
  R({ cliente: 'A', fecha: '2026-11-03', producto: 'CAJA 10', cantidad: 30, precio: 50, remito: 'a2' }),
  R({ cliente: 'B', fecha: '2026-11-05', producto: 'CAJA 10', cantidad: 10, precio: 60, remito: 'b2' }),
  R({ cliente: 'A', fecha: '2026-11-10', producto: 'CAJA 5', cantidad: 20, precio: 110, remito: 'a3' }),
  R({ cliente: 'B', fecha: '2026-11-12', producto: 'CAJA 5', cantidad: 20, precio: 100, remito: 'b3' }),
  R({ cliente: 'A', fecha: '2026-11-04', producto: 'JAULA', cantidad: 50, precio: 999, remito: 'a4' }),
  R({ cliente: 'B', fecha: '2026-11-17', producto: 'CAJA 5', cantidad: 30, precio: 70, remito: 'b4' }),
  R({ cliente: 'A', fecha: '2026-11-03', producto: 'CAJA 5', cantidad: 100, precio: 0, total: 0, remito: 'a5' }),
];

test('un par se mide sólo en lo que llevaron los dos, con los bultos del que llevó menos («Cómo se lee» 1 y 3)', () => {
  const d = analizar(MANO, { seguidos: ['A', 'B'] });
  const ab = par(d, 'A', 'B');
  cerca(ab.rel, 3900 / 3600 * 100);
  assert.equal(ab.n, 3, 'tres celdas en común: la JAULA de A y la semana 3 de B no entran');
  assert.equal(ab.w, 40, 'Σ del menor de los dos: 10 + 10 + 20');
  assert.equal(ab.pocaBase, false);
  // No es el promedio pesado con los bultos de A (Paasche daría 4.900 / 4.800 = 102,1), ni el
  // promedio por bulto de cada uno.
  assert.ok(Math.abs(ab.rel - 4900 / 4800 * 100) > 5);
  // Producto por producto: CAJA 5 = (10·120 + 20·110) / (10·100 + 20·100); CAJA 10 = 50 / 60.
  const items = Object.fromEntries(ab.items.map((it) => [it.item, it]));
  cerca(items['DAMASCO|CAJA 5'].rel, 3400 / 3000 * 100);
  assert.equal(items['DAMASCO|CAJA 5'].n, 2);
  cerca(items['DAMASCO|CAJA 10'].rel, 50 / 60 * 100);
  assert.equal(ab.items[0].item, 'DAMASCO|CAJA 5', 'primero el producto con más bultos comparados');
});

test('el casillero de enfrente dice lo mismo al revés: A contra B × B contra A = 10.000 («Cómo se lee» 3)', () => {
  const d = analizar(MANO, { seguidos: ['A', 'B'] });
  const ab = par(d, 'A', 'B'), ba = par(d, 'B', 'A');
  cerca(ab.rel * ba.rel, 10000, 1e-9);
  cerca(ba.rel, 3600 / 3900 * 100);
  // Y con muchos clientes y precios cualquiera, en todos los pares.
  const rnd = A.sorteador(11);
  const f = [];
  for (let s = 0; s < 6; s++) {
    for (const k of ['P1', 'P2', 'P3', 'P4', 'P5']) {
      for (const prod of ['CAJA 5', 'CAJA 10', 'JAULA']) {
        if (rnd() < 0.3) continue;
        f.push(R({ cliente: k, fecha: lunes(s), producto: prod, cantidad: 1 + Math.floor(rnd() * 60), precio: Math.round(80 + rnd() * 60), remito: k + s + prod }));
      }
    }
  }
  const dd = analizar(f, { seguidos: ['P1', 'P2', 'P3', 'P4', 'P5'] });
  assert.equal(dd.pares.length, 10);
  for (const p of dd.pares) {
    if (!p.comun) continue;
    cerca(p.rel * p.relInv, 10000, 1e-9);
    if (p.ic) { cerca(p.ic.lo * p.icInv.hi, 10000, 1e-6); cerca(p.ic.hi * p.icInv.lo, 10000, 1e-6); }
  }
});

test('lo que está sin precio todavía no entra en la comparación, y sí en los bultos de la tabla («Cómo se lee» 4)', () => {
  const sinConsig = MANO.filter((r) => r.remito !== 'a5');
  const con = analizar(MANO, { seguidos: ['A', 'B'] }), sin = analizar(sinConsig, { seguidos: ['A', 'B'] });
  cerca(par(con, 'A', 'B').rel, par(sin, 'A', 'B').rel);
  assert.equal(par(con, 'A', 'B').w, 40, 'los 100 bultos sin precio no agrandan el peso de la primera celda');
  assert.equal(cli(con, 'A').q, 210);
  assert.equal(cli(con, 'A').qP, 110);
  // Y la semana en que A llevó SÓLO sin precio lo que B llevó con precio no es un cruce.
  const soloSin = analizar(MANO.concat([R({ cliente: 'A', fecha: '2026-11-18', producto: 'CAJA 5', cantidad: 25, precio: 0, total: 0, remito: 'a6' })]), { seguidos: ['A', 'B'] });
  assert.equal(par(soloSin, 'A', 'B').n, 3);
  cerca(par(soloSin, 'A', 'B').rel, 3900 / 3600 * 100);
  const r = CARA.dibujar(con, { ancho: 900 });
  assert.match(r.tabla, />210<\/td><td style="text-align:right">110 \(52%\)</, 'la tabla muestra los bultos y los que tienen precio');
});

test('el globito dice la frase con la base del par, y el número del casillero es la diferencia («Cómo se lee» 2)', () => {
  const d = analizar(MANO, { seguidos: ['A', 'B'] });
  const r = CARA.dibujar(d, { ancho: 900 });
  const ab = casillero(r.svg, 'A pagó 8,3% más que B en 3 productos-semana que llevaron los dos (40 bultos de cada lado).');
  assert.match(ab, />\+8%<\/text>/);
  const ba = casillero(r.svg, 'B pagó 7,7% menos que A en 3 productos-semana que llevaron los dos (40 bultos de cada lado).');
  assert.match(ba, />−8%<\/text>/, '92,3 es 7,7% menos: redondeado, −8%');
  // Producto por producto en el globito.
  assert.ok(r.svg.includes('Producto por producto:&#10;· DAMASCO · CAJA 5: +13,3% (2 semanas)&#10;· DAMASCO · CAJA 10: −16,7% (1 semana)'));
  // Y el margen, con las palabras de la base («Margen de error: entre…»), nunca «Margen del 90%».
  assert.ok(/data-tip="A pagó 8,3% más que B[^"]*&#10;Margen de error: entre [−+]?\d+,\d% y [−+]?\d+,\d%&#10;/.test(r.svg));
  assert.ok(!/Margen del/.test(r.svg));
  // Al mismo precio, «pagó lo mismo» (no «pagó 0,0% más»), y el casillero dice 0%.
  const igual = CARA.dibujar(analizar([R({ cliente: 'A' }), R({ cliente: 'B', remito: 'b' })], { seguidos: ['A', 'B'] }), { ancho: 900 });
  assert.match(casillero(igual.svg, 'A pagó lo mismo que B en 1 producto-semana que llevaron los dos (10 bultos de cada lado).'), />0%<\/text>/);
  assert.ok(!/pagó 0,0%/.test(igual.svg));
  // Con más de 3 productos, el globito muestra los 3 de más bultos y manda a la tabla, que los tiene todos.
  const g = [];
  ['P1', 'P2', 'P3', 'P4', 'P5'].forEach((p, i) => g.push(R({ cliente: 'A', producto: p, cantidad: 50 - 5 * i, precio: 110 + i, remito: 'a' + p }),
    R({ cliente: 'B', producto: p, cantidad: 50 - 5 * i, precio: 100, remito: 'b' + p })));
  const cinco = CARA.dibujar(analizar(g, { seguidos: ['A', 'B'] }), { ancho: 900 });
  assert.ok(cinco.svg.includes('Producto por producto:&#10;· DAMASCO · P1: +10,0% (1 semana)&#10;· DAMASCO · P2: +11,0% (1 semana)&#10;· DAMASCO · P3: +12,0% (1 semana)&#10;· y 2 productos más (en la tabla)&#10;'));
  assert.equal((cinco.tabla.split('Cada par')[1].match(/<div style="padding-left:1em[^>]*>DAMASCO · P\d: /g) || []).length, 5);
});

// ── el mismo envase ─────────────────────────────────────────────────────────────────
// P, Q y R llevan DURAZNO PRIMOR en dos envases. «CAJA 10 KG», «CAJA CARTON 10KG» y «10 KILOS»
// son la misma caja; «CAJA 5 KG.» y «CAJA 5 KG», otra.
//   semana del 2/11: P 12 a 200 (10 kg) y 8 sin precio · Q 5 a 180 (10 kg) y 10 a 110 (5 kg) · R 20 a 100 (5 kg)
//   semana del 9/11: P 6 a 210 · Q 9 a 200 · R 3 a 190 (los tres, 10 kg)
// A mano (el peso es el menor de los dos en cada producto, envase y semana):
//   P-Q: 10 kg s1 w=5 (1.000 contra 900) + 10 kg s2 w=6 (1.260 contra 1.200) → 2.260 / 2.100 = 107,62
//   P-R: 10 kg s2 w=3 (630 contra 570) → 110,53: la caja de 5 de R no se pone contra la de 10 de P
//   Q-R: 5 kg s1 w=10 (1.100 contra 1.000) + 10 kg s2 w=3 (600 contra 570) → 1.700 / 1.570 = 108,28
// Por partida (todo de la L1 la semana 1, de la L2 la semana 2) da lo mismo. Si la partida juntara
// envases, Q en la L1 serían 15 bultos a 133,3 y P-R pondría la caja de 10 de P contra la de 5 de R
// (200 contra 100): daba P-Q 130,7 y P-R 171,2.
const F = (cliente, fecha, envase, cantidad, precio, partida, remito) => R({ cliente, fecha, envase, cantidad, precio, partida, remito, familia: 'DURAZNO', producto: 'PRIMOR' });
const ENVASES = [
  F('P', '2026-11-03', 'CAJA 10 KG', 12, 200, 'L1', 'p1'), F('P', '2026-11-03', 'CAJA 10 KG', 8, 0, 'L1', 'p2'),
  F('Q', '2026-11-04', 'CAJA CARTON 10KG', 5, 180, 'L1', 'q1'), F('Q', '2026-11-04', 'CAJA 5 KG.', 10, 110, 'L1', 'q2'),
  F('R', '2026-11-05', 'CAJA 5 KG', 20, 100, 'L1', 'r1'),
  F('P', '2026-11-10', 'CAJA 10 KG', 6, 210, 'L2', 'p3'), F('Q', '2026-11-11', 'CAJA 10 KG', 9, 200, 'L2', 'q3'),
  F('R', '2026-11-12', '10 KILOS', 3, 190, 'L2', 'r2'),
];

test('lo mismo es el mismo producto EN EL MISMO ENVASE, también emparejando por partida («Cómo se lee» 1 y 9)', () => {
  for (const emparejar of ['producto', 'partida']) {
    const d = analizar(ENVASES, { seguidos: ['P', 'Q', 'R'] }, { emparejar });
    const pq = par(d, 'P', 'Q'), pr = par(d, 'P', 'R'), qr = par(d, 'Q', 'R');
    cerca(pq.rel, 2260 / 2100 * 100); assert.deepEqual([pq.n, pq.w], [2, 11], emparejar);
    cerca(pr.rel, 630 / 570 * 100); assert.deepEqual([pr.n, pr.w], [1, 3], emparejar + ': la caja de 5 de R no va contra la de 10 de P');
    cerca(qr.rel, 1700 / 1570 * 100); assert.deepEqual([qr.n, qr.w], [2, 13], emparejar);
    // Los 8 bultos sin precio de P cuentan en sus bultos y no en el peso.
    assert.deepEqual([cli(d, 'P').q, cli(d, 'P').qP], [26, 18]);
  }
});

// ── firme, casualidad, poca base, nada en común ─────────────────────────────────────
// X y Y: CAJA 5, 12 semanas, X a 110 y Y a 100 → +10% firme.
// X y Z: CAJA 10, 12 semanas, X una semana a 125 y otra a 80, Z a 100 → +2,5% que puede ser casualidad.
// Y y W: JAULA, 2 semanas, Y a 130 y W a 100 → poca base (y aunque Y pague más, no cuenta).
// X-W, Y-Z, Z-W: nada en común.
function cuatro() {
  const f = [];
  for (let s = 0; s < 12; s++) {
    f.push(R({ cliente: 'X', fecha: lunes(s), producto: 'CAJA 5', precio: 110, remito: 'x5' + s }));
    f.push(R({ cliente: 'Y', fecha: lunes(s), producto: 'CAJA 5', precio: 100, remito: 'y5' + s }));
    f.push(R({ cliente: 'X', fecha: lunes(s), producto: 'CAJA 10', precio: s % 2 ? 125 : 80, remito: 'x10' + s }));
    f.push(R({ cliente: 'Z', fecha: lunes(s), producto: 'CAJA 10', precio: 100, remito: 'z10' + s }));
  }
  for (let s = 0; s < 2; s++) {
    f.push(R({ cliente: 'Y', fecha: lunes(s), producto: 'JAULA', precio: 130, remito: 'yj' + s }));
    f.push(R({ cliente: 'W', fecha: lunes(s), producto: 'JAULA', precio: 100, remito: 'wj' + s }));
  }
  return f;
}

test('firme, puede ser casualidad, poca base y nada en común se ven distintos («Cómo se lee» 5)', () => {
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  const xy = par(d, 'X', 'Y'), xz = par(d, 'X', 'Z'), yw = par(d, 'Y', 'W'), xw = par(d, 'X', 'W');
  cerca(xy.rel, 110);
  assert.equal(xy.solido, true);
  cerca(xz.rel, 102.5);
  assert.equal(xz.pocaBase, false);
  assert.equal(xz.firme, false, 'una semana arriba y otra abajo: el margen cruza el 100');
  assert.ok(xz.ic.lo < 100 && xz.ic.hi > 100);
  assert.equal(yw.pocaBase, true, 'dos semanas en común son poca base');
  assert.equal(xw.comun, false);
  const r = CARA.dibujar(d, { ancho: 1000 });
  // Firme: lleno con el color del desvío.
  const fXY = A.colorDesvio(CA.desvioSimetrico(110));
  assert.match(casillero(r.svg, 'X pagó 10,0% más que Y'), new RegExp('<rect [^>]*fill="' + fXY + '"/>'));
  // Puede ser casualidad: hueco (blanco con el borde del color).
  assert.match(casillero(r.svg, 'X pagó 2,5% más que Z'), new RegExp('fill="#fff" stroke="' + A.colorDesvio(CA.desvioSimetrico(102.5)) + '" stroke-width="2"'));
  // Poca base: gris, con el número en cursiva y en tinta secundaria.
  const pb = casillero(r.svg, 'Y pagó 30,0% más que W');
  assert.match(pb, /fill="#efefef"/);
  assert.match(pb, /<text [^>]*fill="#666666"[^>]*font-style="italic"[^>]*>\+30%<\/text>/);
  assert.ok(r.svg.includes('⚠ Poca base: tomarlo con pinzas'));
  // Nada en común: un punto.
  assert.match(casillero(r.svg, 'X y W no llevaron con precio ningún producto en común la misma semana.'), />·<\/text>/);
  // La diagonal, vacía: N líneas finas y ningún globito de un cliente contra sí mismo.
  assert.equal((r.svg.match(new RegExp('stroke="' + A.COLOR.grilla + '" stroke-width="1"/>', 'g')) || []).length, 4);
  assert.ok(!/X pagó [^"]* que X /.test(r.svg));
  // La tabla dice lo mismo, con palabras, y con el margen al lado.
  assert.ok(r.tabla.includes('Firme') && r.tabla.includes('Puede ser casualidad') && r.tabla.includes('Poca base') && r.tabla.includes('Nada en común'));
  const fila = (ka, kb) => {
    // Los nombres parten renglón (partir de la base) en vez de cortarse con «…».
    const m = new RegExp('<tr[^>]*><td style="[^"]*white-space:normal[^"]*"><a class="cpr-at-cli" data-clave="' + ka + '"[^>]*>[^<]*</a></td><td style="[^"]*white-space:normal[^"]*"><a class="cpr-at-cli" data-clave="' + kb + '".*?</tr>').exec(r.tabla);
    assert.ok(m, 'falta la fila ' + ka + '-' + kb);
    return m[0];
  };
  assert.match(fila('X', 'Y'), />Firme: entre \+\d+% y \+\d+%</);
  assert.match(fila('X', 'Z'), />Puede ser casualidad: entre −\d+% y \+\d+%</);
  // Producto por producto, uno por renglón: el número entre paréntesis son las semanas.
  assert.match(fila('X', 'Y'), /<div[^>]*>DAMASCO · CAJA 5: \+10% \(12\)<\/div>/);
  assert.ok(r.tabla.includes('>Productos-semana en común</th>'));
  assert.match(fila('X', 'W'), />Nada en común<.*>X y W no llevaron con precio ningún producto en común la misma semana\.</);
  // Firme también si el que pagó MENOS es el primero del par (el margen entero abajo de 100):
  // A pagó 100 y B 110, doce semanas.
  const h = [];
  for (let s = 0; s < 12; s++) h.push(R({ cliente: 'A', fecha: lunes(s), precio: 100, remito: 'a' + s }), R({ cliente: 'B', fecha: lunes(s), precio: 110, remito: 'b' + s }));
  const dh = analizar(h, { seguidos: ['A', 'B'] });
  const ab = par(dh, 'A', 'B');
  assert.ok(ab.ic.hi < 100, JSON.stringify(ab.ic));
  assert.deepEqual([ab.firme, ab.solido], [true, true], 'A pagó menos que B, firme');
  const rh = CARA.dibujar(dh, { ancho: 900 });
  assert.match(casillero(rh.svg, 'A pagó 9,1% menos que B'), new RegExp('^<rect [^>]*fill="' + A.colorDesvio(CA.desvioSimetrico(10000 / 110)) + '"/>'));
  assert.match(casillero(rh.svg, 'B pagó 10,0% más que A'), new RegExp('^<rect [^>]*fill="' + A.colorDesvio(CA.desvioSimetrico(110)) + '"/>'));
  // Un hueco sin diferencia (A a 90 y a 110, B siempre a 100): el color del «igual» no se ve contra
  // el blanco, así que el borde va gris (el de la leyenda del panel para un color muy claro).
  const cero = [];
  for (let s = 0; s < 12; s++) cero.push(R({ cliente: 'A', fecha: lunes(s), precio: s % 2 ? 110 : 90, remito: 'a' + s }), R({ cliente: 'B', fecha: lunes(s), precio: 100, remito: 'b' + s }));
  const rc = CARA.dibujar(analizar(cero, { seguidos: ['A', 'B'] }), { ancho: 900 });
  assert.match(casillero(rc.svg, 'A pagó lo mismo que B'), /^<rect [^>]*fill="#fff" stroke="#cbd5e1" stroke-width="2"\/><text[^>]*>0%<\/text>$/);
  assert.equal(A.colorDesvio(100), '#f4f4f4');
});

test('la base mínima de un par: 3 productos-semana en común y 20 bultos de cada lado («Cómo se lee» 5)', () => {
  const f = (semanas, q) => {
    const o = [];
    for (let s = 0; s < semanas; s++) {
      o.push(R({ cliente: 'A', fecha: lunes(s), cantidad: q, precio: 110, remito: 'a' + s }));
      o.push(R({ cliente: 'B', fecha: lunes(s), cantidad: q + 50, precio: 100, remito: 'b' + s }));
    }
    return o;
  };
  assert.equal(par(analizar(f(2, 30), { seguidos: ['A', 'B'] }), 'A', 'B').pocaBase, true, '2 semanas: poca base aunque haya 60 bultos');
  assert.equal(par(analizar(f(3, 5), { seguidos: ['A', 'B'] }), 'A', 'B').pocaBase, true, '3 semanas de 5 bultos son 15: poca base');
  assert.equal(par(analizar(f(3, 7), { seguidos: ['A', 'B'] }), 'A', 'B').pocaBase, false, '3 semanas de 7 bultos son 21: alcanza');
  assert.equal(A.MIN_CELDAS, 3);
  assert.equal(A.MIN_BULTOS_COMPARABLES, 20);
});

// ── el margen ───────────────────────────────────────────────────────────────────────
// A, B y C, una sola caja, 6 semanas. A siempre 10% arriba de B: la relación A-B no se mueve.
// C salta de una semana a otra (100, 130, 85, 120, 90, 125), así que A-C y B-C sí se mueven.
const PRECIOS_C = [100, 130, 85, 120, 90, 125];
function tres() {
  const f = [];
  for (let s = 0; s < 6; s++) {
    f.push(R({ cliente: 'A', fecha: lunes(s), cantidad: 10, precio: 110, remito: 'a' + s }));
    f.push(R({ cliente: 'B', fecha: lunes(s), cantidad: 20, precio: 100, remito: 'b' + s }));
    f.push(R({ cliente: 'C', fecha: lunes(s), cantidad: 15, precio: PRECIOS_C[s], remito: 'c' + s }));
  }
  return f;
}

test('el margen de cada par es el de la base: 95%, semanas enteras y el piso de toda la cartera («Cómo se lee» 6)', () => {
  const d = analizar(tres(), { seguidos: ['A', 'B', 'C'] });
  // Las celdas de cada par, a mano: el peso es el menor de los dos, y cada una con su semana.
  const cs = (pa, qa, pb, qb) => pa.map((x, s) => ({ imp: Math.min(qa, qb) * x, aRef: Math.min(qa, qb) * pb[s], ventana: lunes(s) }));
  const pA = Array(6).fill(110), pB = Array(6).fill(100);
  const ab = cs(pA, 10, pB, 20), ac = cs(pA, 10, PRECIOS_C, 15), bc = cs(pB, 20, PRECIOS_C, 15);
  // EXACTAMENTE margenIndice de la base, con la casualidad de TODOS los pares de piso.
  const esperado = A.margenIndice(ab, { semilla: A.hashTexto('A|B'), sigma: A.dispersion([ab, ac, bc]) });
  const p = par(d, 'A', 'B');
  cerca(p.ic.lo, esperado.lo, 1e-9);
  cerca(p.ic.hi, esperado.hi, 1e-9);
  assert.equal(p.ic.nivel, A.NIVEL_MARGEN);
  assert.equal(A.NIVEL_MARGEN, 0.95);
  assert.equal(p.ic.porVentanas, true, 'seis semanas: se sortean semanas enteras');
  // A-B no se mueve nunca: sorteando sólo sus semanas el margen sería de ancho cero (110 a 110).
  // El piso de la cartera (C salta) lo abre, y aun así la diferencia es firme.
  const solo = A.margenIndice(ab, { semilla: A.hashTexto('A|B') });
  cerca(solo.lo, 110); cerca(solo.hi, 110);
  assert.ok(p.ic.piso && p.ic.lo < 109 && p.ic.hi > 111, 'el piso abre el margen: ' + JSON.stringify(p.ic));
  assert.equal(p.firme, true);
  assert.equal(par(d, 'A', 'C').firme, false, 'C salta: A-C puede ser casualidad');
  // El margen de un par no depende de quién más esté en la matriz (el piso se mide con todos).
  assert.deepEqual(par(analizar(tres(), { seguidos: ['A', 'B'] }), 'A', 'B').ic, p.ic);
  // Un par que SÍ se mueve (A-C): ahí el sorteo pesa, y es el de la base con la semilla del par
  // (los dos nombres en orden), así que da lo mismo en cada carga y elegidos en cualquier orden.
  const ac0 = A.margenIndice(ac, { semilla: A.hashTexto('A|C'), sigma: A.dispersion([ab, ac, bc]) });
  const pac = par(d, 'A', 'C');
  cerca(pac.ic.lo, ac0.lo, 1e-9);
  cerca(pac.ic.hi, ac0.hi, 1e-9);
  assert.ok(pac.ic.hi - pac.ic.lo > p.ic.hi - p.ic.lo + 5, 'A-C, que salta, tiene un margen más ancho que A-B');
  assert.deepEqual(par(analizar(tres(), { seguidos: ['C', 'B', 'A'] }), 'A', 'C').ic, pac.ic, 'el orden de elección no cambia el margen');
  assert.deepEqual(par(analizar(tres(), { seguidos: ['C', 'B', 'A'] }), 'C', 'A').ic, pac.icInv, 'visto desde C es el mismo margen dado vuelta');
  // En pantalla: «Margen de error», con el nivel de la base y nunca «90%».
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.match(casillero(r.svg, 'A pagó 10,0% más que B'), /^<rect [^>]*fill="#[0-9a-f]{6}"\/>/);
  assert.ok(r.svg.includes('A pagó 10,0% más que B en 6 productos-semana que llevaron los dos (60 bultos de cada lado).&#10;Margen de error: entre '
    + '+' + A.fmtNum(p.ic.lo - 100, 1) + '% y +' + A.fmtNum(p.ic.hi - 100, 1) + '%'));
  assert.ok(r.tabla.includes('margen de error del ' + A.fmtPct(A.NIVEL_MARGEN * 100)) && r.tabla.includes(A.nivelTxt()));
  assert.ok(CARA.comoSeLee.some((t) => t.includes('acierta ' + A.nivelTxt())));
});

// ── provisorio ──────────────────────────────────────────────────────────────────────
// X-Y es la diferencia firme de cuatro() (+10% doce semanas). Y tiene 140 bultos con precio; se le
// suman n sin precio. Con 140, la mitad justa: no es provisorio. Con 200, el 59% sin precio: sí.
const conConsignacion = (n) => cuatro().concat([R({ cliente: 'Y', fecha: lunes(0), producto: 'CAJA 5', cantidad: n, precio: 0, total: 0, remito: 'y-consig' })]);

test('provisorio: si a uno de los dos le falta precio en más de la mitad de lo suyo, el casillero va hueco («Cómo se lee» 5)', () => {
  const justa = analizar(conConsignacion(140), { seguidos: ['X', 'Y', 'Z', 'W'] });
  assert.equal(cli(justa, 'Y').provisorio, false, 'la mitad justa no es «más de la mitad»');
  assert.equal(par(justa, 'X', 'Y').solido, true);
  assert.equal(A.COBERTURA_MINIMA, 0.5);
  assert.equal(cli(analizar(conConsignacion(141), { seguidos: ['X', 'Y'] }), 'Y').provisorio, true, '141 de 281: más de la mitad');

  const d = analizar(conConsignacion(200), { seguidos: ['X', 'Y', 'Z', 'W'] });
  const xy = par(d, 'X', 'Y');
  cerca(xy.rel, 110, 1e-9);
  assert.deepEqual([xy.firme, xy.provisorio, xy.solido], [true, true, false], 'firme con lo que tiene precio, pero provisorio');
  assert.equal(par(d, 'X', 'Z').provisorio, false, 'X y Z tienen todo con precio');
  assert.equal(d.desparejo, null, 'el único par firme es provisorio');
  const r = CARA.dibujar(d, { ancho: 1000 });
  // Hueco, con el borde del color.
  assert.match(casillero(r.svg, 'X pagó 10,0% más que Y'), new RegExp('fill="#fff" stroke="' + A.colorDesvio(CA.desvioSimetrico(110)) + '" stroke-width="2"'));
  assert.ok(r.svg.includes('⚠ Provisorio: el 59% de lo de Y todavía no tiene precio, y lo que falta liquidar puede cambiarlo'));
  assert.match(r.tabla, />Provisorio: entre \+\d+% y \+\d+%</);
  assert.match(r.tabla, /provisorio: 59% sin precio todavía/);
  assert.ok(r.avisos.some((a) => /^Y tiene más de la mitad de sus bultos \*\*sin precio todavía\*\*: sus casilleros van huecos/.test(a)));
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.deepEqual([k['Diferencias firmes'].v, k['Diferencias firmes'].s], ['0 pares', 'todavía ninguna: falta precio']);
  assert.match(r.notas[0], /que no dependa de lo que falta liquidar: el que la tiene es provisorio/);
  // Sigue contando en «Paga más que» (tiene base suficiente), pero no en los firmes; y la nota de
  // «más que todos» dice de quién depende.
  assert.deepEqual([cli(d, 'X').gana, cli(d, 'X').firmesGana], [2, 0]);
  assert.ok(r.notas.includes('X pagó más que todos los demás con los que hay base suficiente. Provisorio: el 59% de lo de Y todavía no tiene precio.'), r.notas.join(' | '));
  // Con dos provisorios, los nombra (en el orden de la matriz: Z es el 2 y Y el 3).
  const dos = analizar(conConsignacion(200).concat(R({ cliente: 'Z', fecha: lunes(0), producto: 'CAJA 10', cantidad: 500, precio: 0, total: 0, remito: 'z-consig' })), { seguidos: ['X', 'Y', 'Z', 'W'] });
  assert.ok(CARA.dibujar(dos, { ancho: 1000 }).notas.includes('X pagó más que todos los demás con los que hay base suficiente. Provisorio: Z y Y tienen más de la mitad sin precio todavía.'));
});

test('la última columna cuenta a cuántos les pagó más, sólo con base suficiente; arriba los que más pagan («Cómo se lee» 7)', () => {
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  const x = cli(d, 'X'), y = cli(d, 'Y'), z = cli(d, 'Z'), w = cli(d, 'W');
  assert.deepEqual([x.gana, x.conBase], [2, 2], 'X le pagó más a Y (firme) y a Z (puede ser casualidad): a X-W no hay con qué');
  assert.deepEqual([y.gana, y.pierde, y.conBase], [0, 1, 1], 'Y le pagó más a W, pero con poca base: no cuenta');
  assert.deepEqual([x.firmesGana, y.firmesPierde], [1, 1]);
  assert.equal(w.conBase, 0);
  // El orden: X (le ganó a dos); Z y Y perdieron uno cada uno, y Z por menos (2,5% contra 10%);
  // W, sin base con nadie, al final.
  assert.deepEqual(d.clientes.map((c) => c.clave), ['X', 'Z', 'Y', 'W']);
  assert.deepEqual(d.clientes.map((c) => c.num), [1, 2, 3, 4]);
  void z;
  const r = CARA.dibujar(d, { ancho: 1000 });
  assert.ok(r.svg.includes('>Paga más que</text>'));
  assert.match(r.svg, /data-tip="X&#10;Pagó más que 2 de los 2 clientes con los que tiene base suficiente \(firme en 1\)[^"]*" data-clave="X">.*?>2 de 2<\/text>/);
  assert.match(r.svg, /data-clave="W">.*?>—<\/text>/);
});

test('los colores: verde si la fila pagó más, rojo si pagó menos, y el mismo tono de los dos lados («Cómo se lee» 2)', () => {
  // El desvío se mide en escala logarítmica: 110 y 90,9 (el mismo par al revés) quedan a la
  // misma distancia de 100.
  cerca(CA.desvioSimetrico(110) - 100, -(CA.desvioSimetrico(10000 / 110) - 100), 1e-9);
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  const r = CARA.dibujar(d, { ancho: 1000 });
  const fill = (comienzo) => /<rect [^>]*fill="(#[0-9a-f]{6})"\/>/.exec(casillero(r.svg, comienzo))[1];
  const mas = fill('X pagó 10,0% más que Y'), menos = fill('Y pagó 9,1% menos que X');
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = rgb(mas), [r2, g2, b2] = rgb(menos);
  assert.ok(g1 > r1 && b1 > r1, 'pagó más: verde azulado (' + mas + ')');
  assert.ok(r2 > g2 && r2 > b2, 'pagó menos: rojo (' + menos + ')');
  // La misma intensidad: lo que se alejan del blanco es igual (el color base de cada lado es
  // COLOR.mas y COLOR.menos mezclados con el blanco en la misma proporción). Se mide en el canal
  // donde cada uno más se aleja del blanco: el rojo del verde azulado, el verde del rojo.
  const t = (h, base, k) => (255 - rgb(h)[k]) / (255 - rgb(base)[k]);
  cerca(t(mas, A.COLOR.mas, 0), t(menos, A.COLOR.menos, 1), 0.01);
  // Y más fuerte cuanto más diferencia.
  assert.ok(t(A.colorDesvio(CA.desvioSimetrico(120)), A.COLOR.mas, 0) > t(A.colorDesvio(CA.desvioSimetrico(105)), A.COLOR.mas, 0));
});

// ── quiénes entran ──────────────────────────────────────────────────────────────────
function muchos(n, extra = []) {
  const f = [];
  for (let i = 1; i <= n; i++) {
    const k = 'C' + String(i).padStart(2, '0');
    f.push(R({ cliente: k, cantidad: 200 - i * 10, precio: 100 + i, remito: k }));
  }
  return f.concat(extra);
}

test('si no hay dos elegidos, los 8 de más volumen; con uno, ése y los 7 de más volumen («Cómo se lee» 8)', () => {
  // Uno enorme pero todo en consignación: no tiene con qué compararse y no le quita el lugar a otro.
  const consig = R({ cliente: 'CONSIG', cantidad: 5000, precio: 0, total: 0, remito: 'k' });
  let d = analizar(muchos(10, [consig]));
  assert.equal(d.modo, 'volumen');
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08']);
  let r = CARA.dibujar(d, { ancho: 900 });
  assert.ok(r.avisos.some((a) => /No hay dos clientes elegidos: se muestran \*\*los 8 de más volumen\*\*/.test(a)));
  assert.equal(r.kpis[0].s, 'los 8 de más volumen');
  d = analizar(muchos(10), { seguidos: ['C10'] });
  assert.equal(d.modo, 'uno');
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C10']);
  r = CARA.dibujar(d, { ancho: 900 });
  assert.ok(r.avisos.some((a) => /un solo cliente elegido: va cara a cara con \*\*los 7 de más volumen\*\*/.test(a)));
  assert.equal(CA.CLIENTES_SOLOS, 8);
});

test('con más de 12 elegidos entran los 12 de más volumen, y el resto no se pierde: aviso y tabla («Cómo se lee» 8)', () => {
  const todos = Array.from({ length: 14 }, (_, i) => 'C' + String(i + 1).padStart(2, '0'));
  const d = analizar(muchos(14), { seguidos: todos.slice(0, 13).concat('FANTASMA') });
  assert.equal(d.clientes.length, 12);
  assert.ok(!d.clientes.some((c) => c.clave === 'C13'), 'C13 es el de menos volumen de los elegidos');
  const motivos = Object.fromEntries(d.afuera.map((a) => [a.clave, a.motivo]));
  assert.match(motivos.C13, /hasta 12/);
  assert.match(motivos.FANTASMA, /Sin remitos en lo que se está mirando/);
  assert.equal('C14' in motivos, false, 'el que no se eligió no es «afuera»');
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.ok(r.avisos.some((a) => /Elegiste 14 clientes .*\*\*1 queda afuera\*\* \(en la tabla\)/.test(a)));
  assert.ok(r.avisos.some((a) => /FANTASMA no tiene remitos en lo que se está mirando/.test(a)));
  assert.match(r.tabla, /<tr data-clave="C13" class="cpr-at-afuera">/);
  assert.match(r.tabla, /<tr data-clave="FANTASMA" class="cpr-at-afuera">/);
  assert.equal(CA.MAX_CLIENTES, 12);
});

test('«de más volumen» es el valorizado: 500 bultos de algo barato no le ganan a 100 de algo caro («Cómo se lee» 8)', () => {
  // C1…C8 llevan 100 cajas de damasco a ~1.000 (valen ~100.000 cada uno); GRANEL, 500 bins de sandía
  // a 10 (valen 5.000). Contando bultos, GRANEL sería el más grande; valorizado, el más chico.
  const f = [];
  for (let i = 1; i <= 8; i++) f.push(R({ cliente: 'C' + i, cantidad: 100, precio: 1000 + i, remito: 'c' + i }));
  f.push(R({ cliente: 'GRANEL', familia: 'SANDIA', producto: 'GRANDE', envase: 'BIN', cantidad: 500, precio: 10, remito: 'g' }));
  const ocho = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8'];
  assert.deepEqual(analizar(f).clientes.map((c) => c.clave).sort(), ocho);
  // Con uno elegido, lo mismo: él y los 7 de más volumen valorizado.
  assert.deepEqual(analizar(f, { seguidos: ['C8'] }).clientes.map((c) => c.clave).sort(), ocho);
  const r = CARA.dibujar(analizar(f), { ancho: 900 });
  assert.ok(r.avisos.some((a) => a.includes('(el volumen, valorizado: cada bulto a lo que valía esa semana)')));
  assert.ok(CARA.comoSeLee.some((t) => t.includes('**los ' + CA.CLIENTES_SOLOS + ' de más volumen** (valorizado: cada bulto a lo que valía esa semana)')));
});

// ── emparejar por partida ───────────────────────────────────────────────────────────
test('emparejar por partida sólo compara la misma partida en el mismo momento («Cómo se lee» 9)', () => {
  // Semana 1: los dos de la partida 100. Semana 2: A de la 101 y B de la 102. Semana 3: sin número.
  const f = [
    R({ cliente: 'A', fecha: lunes(0), partida: '100', precio: 120, remito: 'a1' }), R({ cliente: 'B', fecha: lunes(0), partida: '100', precio: 100, remito: 'b1' }),
    R({ cliente: 'A', fecha: lunes(1), partida: '101', precio: 130, remito: 'a2' }), R({ cliente: 'B', fecha: lunes(1), partida: '102', precio: 100, remito: 'b2' }),
    R({ cliente: 'A', fecha: lunes(2), partida: '', precio: 110, remito: 'a3' }), R({ cliente: 'B', fecha: lunes(2), partida: '', precio: 100, remito: 'b3' }),
  ];
  const prod = par(analizar(f, { seguidos: ['A', 'B'] }), 'A', 'B');
  assert.equal(prod.n, 3);
  cerca(prod.rel, 360 / 300 * 100);
  const d = analizar(f, { seguidos: ['A', 'B'] }, { emparejar: 'partida' });
  const pt = par(d, 'A', 'B');
  assert.equal(pt.n, 1, 'sólo la partida 100 la llevaron los dos');
  cerca(pt.rel, 120);
  assert.equal(d.sinPartida, 20, 'los 20 bultos con precio sin número de partida quedan afuera');
  // Se cuentan sólo los de la matriz: C no está elegido y sus renglones sin partida no suman.
  const conC = f.concat(R({ cliente: 'C', fecha: lunes(2), partida: '', precio: 90, remito: 'c3' }));
  assert.equal(analizar(conC, { seguidos: ['A', 'B'] }, { emparejar: 'partida' }).sinPartida, 20);
  const r = CARA.dibujar(d, { ancho: 800 });
  assert.ok(r.avisos.some((a) => /20 bultos con precio no traen número de partida/.test(a)));
  assert.ok(r.svg.includes('A pagó 20,0% más que B en 1 partida que llevaron los dos la misma semana (10 bultos de cada lado).'));
  // La misma partida en semanas distintas no se compara: el mercado se movió entre una y otra.
  const g = [R({ cliente: 'A', fecha: lunes(0), partida: '7', precio: 120, remito: 'a' }), R({ cliente: 'B', fecha: lunes(1), partida: '7', precio: 100, remito: 'b' })];
  const v = CARA.dibujar(analizar(g, { seguidos: ['A', 'B'] }, { emparejar: 'partida' }), { ancho: 800 });
  assert.equal(v.vacio.titulo, 'No llevaron lo mismo en el mismo momento');
  // La opción está declarada para el panel, y una rara cae en «producto».
  assert.deepEqual(CARA.controles.find((c) => c.id === 'emparejar').opciones.map((o) => o.v), ['producto', 'partida']);
  assert.equal(CAT.opcionesDe(CARA, { emparejar: '<x>' }).emparejar, 'producto');
});

// ── el momento ──────────────────────────────────────────────────────────────────────
test('el momento de arriba manda: la misma semana no es el mismo mes, y todo el período se avisa', () => {
  const f = [R({ cliente: 'A', fecha: '2026-11-03', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-17', precio: 100 })];
  const sem = CAT.correrHerramienta('cara', f, { seguidos: ['A', 'B'] }, { ancho: 700 });
  assert.equal(sem.vacio.titulo, 'No llevaron lo mismo en el mismo momento', 'semanas distintas: nada en común');
  const mes = CAT.correrHerramienta('cara', f, { seguidos: ['A', 'B'], momento: 'mes' }, { ancho: 700 });
  assert.equal(mes.vacio, null);
  assert.ok(mes.svg.includes('A pagó 20,0% más que B en 1 producto-mes que llevaron los dos (10 bultos de cada lado).'));
  const per = CAT.correrHerramienta('cara', f, { seguidos: ['A', 'B'], momento: 'periodo' }, { ancho: 700 });
  assert.ok(per.svg.includes('en 1 producto que llevaron los dos'));
  assert.ok(per.avisos.some((a) => /todo el período junto/.test(a)));
});

test('el aviso de comparar por mes o por todo el período lo pone el catálogo, y una sola vez', () => {
  const f = [R({ cliente: 'A', fecha: '2026-11-03', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-17', precio: 100 })];
  assert.ok(!CARA.avisaMomento, 'no tiene nada más preciso que decir que el aviso de todas');
  for (const momento of ['mes', 'periodo']) {
    const r = CAT.correrHerramienta('cara', f, { seguidos: ['A', 'B'], momento }, { ancho: 700 });
    assert.equal(r.avisos.filter((a) => a === CAT.AVISO_MOMENTO[momento]).length, 1, momento);
    assert.equal(r.avisos.filter((a) => /todo el período junto|\*\*el mismo mes\*\*/.test(a)).length, 1, momento + ': uno solo');
  }
  const sem = CAT.correrHerramienta('cara', f, { seguidos: ['A', 'B'] }, { ancho: 700 });
  assert.ok(!sem.avisos.some((a) => /todo el período junto|\*\*el mismo mes\*\*/.test(a)));
});

test('lo que sugiere probar nunca es lo que ya está elegido', () => {
  // Nada en común: con «el mismo mes» ya puesto no se sugiere «el mismo mes»; por partida, producto.
  const f = [R({ cliente: 'A', producto: 'CAJA 5' }), R({ cliente: 'B', producto: 'JAULA' })];
  const mes = CARA.dibujar(analizar(f, { seguidos: ['A', 'B'], momento: 'mes' }), { ancho: 700 });
  assert.equal(mes.vacio.titulo, 'No llevaron lo mismo en el mismo momento');
  assert.match(mes.vacio.texto, /el mismo mes\. Probá con más fechas\.$/);
  const pt = CARA.dibujar(analizar(f, { seguidos: ['A', 'B'] }, { emparejar: 'partida' }), { ancho: 700 });
  assert.match(pt.vacio.texto, /Probá emparejar por producto, o con más fechas\.$/);
  // Pares con poca base y ninguno firme, comparando por mes: la nota y el aviso tampoco lo sugieren.
  const g = [R({ cliente: 'A', fecha: lunes(0), precio: 110 }), R({ cliente: 'B', fecha: lunes(1), precio: 100 })];
  for (const momento of ['mes', 'periodo']) {
    const r = CARA.dibujar(analizar(g, { seguidos: ['A', 'B'], momento }), { ancho: 700 });
    assert.ok(r.notas.some((n) => /Ningún par tiene todavía una diferencia \*\*firme\*\*.*Con más fechas la comparación se afirma\./.test(n)), momento);
    assert.ok(r.avisos.some((a) => /\*\*poca base\*\*.*Con más fechas la comparación se afirma\./.test(a)), momento);
    assert.ok(![...r.notas, ...r.avisos].some((t) => /«el mismo mes»/.test(t)), momento);
  }
  const sem = CARA.dibujar(analizar(g.map((r) => ({ ...r, fecha: lunes(0) })), { seguidos: ['A', 'B'] }), { ancho: 700 });
  assert.ok(sem.notas.some((n) => /Con más fechas, o con «el mismo mes», la comparación se afirma\./.test(n)));
});

// ── lo que dice ─────────────────────────────────────────────────────────────────────
test('las notas: el par más desparejo con base FIRME (no el más grande con poca base)', () => {
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  assert.deepEqual([d.clientes[d.desparejo.mas].clave, d.clientes[d.desparejo.menos].clave], ['X', 'Y'], 'Y-W da 30% pero con poca base');
  const r = CARA.dibujar(d, { ancho: 1000 });
  assert.equal(r.notas[0], '**El par más desparejo con base firme:** X pagó 10,0% más que Y en 12 productos-semana que llevaron los dos (120 bultos de cada lado).');
  assert.ok(r.notas.includes('X pagó más que todos los demás con los que hay base suficiente.'));
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.equal(k['El par más desparejo'].v, '+10%');
  assert.equal(k['El par más desparejo'].s, 'X sobre Y');
  assert.equal(k['Pares con base'].v, '2 de 6');
  assert.equal(k['Pares con base'].s, '1 con poca base · 3 sin nada en común');
  assert.equal(k['Diferencias firmes'].v, '1 par');
  // La tabla de pares va de la diferencia más grande a la más chica, primero los que tienen base.
  const orden = [...r.tabla.split('Cada par')[1].matchAll(/<tr[^>]*><td[^>]*><a class="cpr-at-cli" data-clave="([^"]+)"[^>]*>[^<]*<\/a><\/td><td[^>]*><a class="cpr-at-cli" data-clave="([^"]+)"/g)]
    .map((m) => m[1] + '-' + m[2]);
  assert.deepEqual(orden.slice(0, 3), ['X-Y', 'X-Z', 'Y-W']);
  // «Más (o menos) que todos los demás» pide base con dos por lo menos: con uno solo, «todos» es uno.
  const g = [];
  for (let s = 0; s < 6; s++) g.push(R({ cliente: 'A', fecha: lunes(s), precio: 110, remito: 'a' + s }), R({ cliente: 'B', fecha: lunes(s), precio: 100, remito: 'b' + s }));
  g.push(R({ cliente: 'C', producto: 'JAULA', remito: 'c' }));
  const dg = analizar(g, { seguidos: ['A', 'B', 'C'] });
  assert.deepEqual([cli(dg, 'A').conBase, cli(dg, 'A').gana, cli(dg, 'B').pierde], [1, 1, 1]);
  const rg = CARA.dibujar(dg, { ancho: 900 });
  assert.ok(!rg.notas.some((n) => /que todos los demás/.test(n)), rg.notas.join(' | '));
  // Un provisorio con el que hay POCA base no cambia la nota: habla de los que tienen base (el
  // provisorio que sí la cambia está en el test del provisorio).
  const conW = cuatro().concat([0, 1].map((s) => R({ cliente: 'X', fecha: lunes(s), producto: 'JAULA', precio: 120, remito: 'xj' + s })),
    R({ cliente: 'W', fecha: lunes(0), producto: 'JAULA', cantidad: 100, precio: 0, total: 0, remito: 'w-consig' }));
  const dw = analizar(conW, { seguidos: ['X', 'Y', 'Z', 'W'] });
  assert.deepEqual([cli(dw, 'W').provisorio, par(dw, 'X', 'W').pocaBase, cli(dw, 'X').gana, cli(dw, 'X').conBase], [true, true, 2, 2]);
  assert.ok(CARA.dibujar(dw, { ancho: 1000 }).notas.includes('X pagó más que todos los demás con los que hay base suficiente.'));
  // Ni un provisorio que tiene base con OTRO (W con Y): la nota de X habla sólo de los pares de X.
  const conYW = cuatro().concat([2, 3, 4, 5].flatMap((s) => [R({ cliente: 'Y', fecha: lunes(s), producto: 'JAULA', precio: 130, remito: 'yj' + s }),
    R({ cliente: 'W', fecha: lunes(s), producto: 'JAULA', precio: 100, remito: 'wj' + s })]),
  R({ cliente: 'W', fecha: lunes(0), producto: 'JAULA', cantidad: 100, precio: 0, total: 0, remito: 'w-consig' }));
  const dyw = analizar(conYW, { seguidos: ['X', 'Y', 'Z', 'W'] });
  assert.deepEqual([cli(dyw, 'W').provisorio, par(dyw, 'Y', 'W').pocaBase, par(dyw, 'X', 'W').comun], [true, false, false]);
  assert.ok(CARA.dibujar(dyw, { ancho: 1000 }).notas.includes('X pagó más que todos los demás con los que hay base suficiente.'));
});

test('si las comparaciones dan la vuelta (A > B > C > A) se avisa que no se encadenan', () => {
  // Cada par comparte un solo producto: A-B la CAJA 5, B-C la CAJA 10, C-A la JAULA.
  const f = [];
  for (let s = 0; s < 4; s++) {
    f.push(R({ cliente: 'A', fecha: lunes(s), producto: 'CAJA 5', precio: 110, remito: 'a5' + s }), R({ cliente: 'B', fecha: lunes(s), producto: 'CAJA 5', precio: 100, remito: 'b5' + s }));
    f.push(R({ cliente: 'B', fecha: lunes(s), producto: 'CAJA 10', precio: 110, remito: 'b10' + s }), R({ cliente: 'C', fecha: lunes(s), producto: 'CAJA 10', precio: 100, remito: 'c10' + s }));
    f.push(R({ cliente: 'C', fecha: lunes(s), producto: 'JAULA', precio: 110, remito: 'cj' + s }), R({ cliente: 'A', fecha: lunes(s), producto: 'JAULA', precio: 100, remito: 'aj' + s }));
  }
  const d = analizar(f, { seguidos: ['A', 'B', 'C'] });
  assert.ok(d.circulo);
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.ok(r.notas.some((n) => /\*\*Ojo, no se encadenan:\*\* \w pagó más que \w, \w más que \w y \w más que \w\./.test(n)));
  // Un nombre que termina en punto («S.A.») no lleva otro.
  const conPuntos = f.map((x) => ({ ...x, cliente: x.cliente + ' S.A.' }));
  const rp = CARA.dibujar(analizar(conPuntos, { seguidos: ['A', 'B', 'C'] }), { ancho: 900 });
  const circ = rp.notas.find((n) => n.startsWith('**Ojo, no se encadenan:**'));
  assert.match(circ, / más que [ABC] S\.A\. Cada casillero mide/);
  assert.ok(!circ.includes('..'));
  // Sin el círculo, no se dice.
  assert.equal(analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] }).circulo, null);
  // Y un círculo que se cierra con un par de POCA BASE no es un círculo: ese par no cuenta.
  const g = f.filter((r) => !(r.producto === 'JAULA' && r.fecha > lunes(1)));
  const dg = analizar(g, { seguidos: ['A', 'B', 'C'] });
  assert.equal(par(dg, 'C', 'A').pocaBase, true);
  assert.equal(dg.circulo, null);
});

// ── casos borde ─────────────────────────────────────────────────────────────────────
test('casos borde: sin datos, un solo cliente, todo sin precio, nada en común', () => {
  let r = CARA.dibujar(analizar([]), { ancho: 600 });
  assert.equal(r.vacio.titulo, 'No hay remitos para comparar');
  assert.equal(r.svg, '');
  r = CARA.dibujar(analizar([R({ cliente: 'SOLO' }), R({ cliente: 'SOLO', remito: 'R2', fecha: '2026-11-10' })]), { ancho: 600 });
  assert.equal(r.vacio.titulo, 'Hace falta más de un cliente');
  const consig = [R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })];
  r = CARA.dibujar(analizar(consig), { ancho: 600 });
  assert.equal(r.vacio.titulo, 'No hay precios para comparar');
  assert.match(r.vacio.texto, /sin precio todavía/);
  // Elegidos, pero todo en consignación: también se dice por qué, y la tabla los muestra.
  r = CARA.dibujar(analizar(consig, { seguidos: ['A', 'B'] }), { ancho: 600 });
  assert.equal(r.vacio.titulo, 'No hay precios para comparar');
  assert.match(r.tabla, /Todo sin precio todavía: no se lo puede comparar/);
  // Elegidos con precio que nunca coincidieron.
  r = CARA.dibujar(analizar([R({ cliente: 'A', producto: 'CAJA 5' }), R({ cliente: 'B', producto: 'JAULA' })], { seguidos: ['A', 'B'] }), { ancho: 600 });
  assert.equal(r.vacio.titulo, 'No llevaron lo mismo en el mismo momento');
  assert.match(r.vacio.texto, /el mismo producto que otro la misma semana\. Probá con «el mismo mes»/);
  assert.match(r.tabla, /no llevaron con precio ningún producto en común/);
  // Uno que no coincidió con ninguno, entre dos que sí (con poca base): la tabla dice por qué, a cada uno.
  const d = analizar([R({ cliente: 'A' }), R({ cliente: 'B', remito: 'b' }), R({ cliente: 'C', producto: 'JAULA', remito: 'c' })], { seguidos: ['A', 'B', 'C'] });
  assert.equal(cli(d, 'C').motivo, 'No llevó con precio lo mismo que ningún otro de la matriz');
  assert.equal(cli(d, 'A').motivo, 'Sin base suficiente con ninguno');
  r = CARA.dibujar(d, { ancho: 600 });
  assert.match(r.tabla, /<tr data-clave="C"[^>]*>(?:(?!<\/tr>).)*No llevó con precio lo mismo que ningún otro de la matriz/);
  assert.match(r.tabla, /<tr data-clave="A"[^>]*>(?:(?!<\/tr>).)*Sin base suficiente con ninguno/);
});

test('el globito de cada cliente es el de siempre, contra todos: «contra los elegidos» no se aplica acá', () => {
  // A, B y C la misma semana a 120, 100 y 80. Elegidos A y B: contra todos, A pagó 120 contra 90
  // de los demás; contra los elegidos sería 120 contra 100. El globito tiene que decir lo primero.
  const f = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100, remito: 'b' }), R({ cliente: 'C', precio: 80, remito: 'c' })];
  const ctxE = A.armarContexto(f, { seguidos: ['A', 'B'], base: 'elegidos' });
  assert.notEqual(A.comparables(ctxE, 'semana', 'elegidos').get('A').indice, A.comparables(ctxE, 'semana', 'todos').get('A').indice);
  const conE = CARA.dibujar(CARA.analizar(ctxE, OP), { ancho: 900 });
  const conT = CARA.dibujar(analizar(f, { seguidos: ['A', 'B'] }), { ancho: 900 });
  assert.equal(conE.svg, conT.svg);
  assert.match(conT.svg, /data-tip="A&#10;[^"]*133,3/);
});

test('repetible y sin tocar lo que recibe: el mismo dato da lo mismo, y los renglones quedan como estaban', () => {
  const filas = cuatro();
  const ctx = A.armarContexto(filas, { seguidos: ['X', 'Y', 'Z', 'W'] });
  const antes = JSON.stringify(ctx.filas);
  const d1 = CARA.analizar(ctx, OP);
  const d2 = CARA.analizar(A.armarContexto(filas, { seguidos: ['X', 'Y', 'Z', 'W'] }), OP);
  assert.equal(JSON.stringify(ctx.filas), antes);
  assert.deepEqual(d1.pares, d2.pares);
  assert.deepEqual(CARA.dibujar(d1, { ancho: 900 }), CARA.dibujar(d2, { ancho: 900 }));
  // El orden en que se eligen no cambia los números (el margen tiene semilla por par).
  const d3 = CARA.analizar(A.armarContexto(filas, { seguidos: ['W', 'Z', 'Y', 'X'] }), OP);
  assert.deepEqual(par(d3, 'X', 'Z').ic, par(d1, 'X', 'Z').ic);
});

// ── seguridad ───────────────────────────────────────────────────────────────────────
test('el dibujo no deja pasar nada de lo que trae el Excel: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const claveMala = '<b>"MALO"&\'';
  const f = [];
  for (let s = 0; s < 4; s++) {
    f.push(R({ cliente: malo, clave: claveMala, fecha: lunes(s), cantidad: 30, precio: 120, remito: 'm' + s, producto: 'CAJA <5>' }));
    f.push(R({ cliente: 'B', fecha: lunes(s), cantidad: 30, precio: 100, remito: 'b' + s, producto: 'CAJA <5>' }));
  }
  // Y uno que no llevó nada en común con el malo: su renglón de la tabla dice los dos nombres.
  f.push(R({ cliente: 'C', remito: 'c', producto: 'JAULA' }));
  const r = CARA.dibujar(analizar(f, { seguidos: [claveMala, 'B', 'C'] }), { ancho: 800 });
  assert.ok(r.tabla.includes('no llevaron con precio ningún producto en común'));
  for (const txt of [r.svg, r.tabla]) {
    assert.ok(!txt.includes('<img'), 'se coló una etiqueta');
    assert.ok(!txt.includes('<b>"MALO'), 'se coló la clave');
    assert.ok(!txt.includes('CAJA <5>'), 'se coló el producto');
    // Todo atributo se cierra donde tiene que cerrarse.
    const limpio = txt.replace(/ (data-tip|data-clave|title)="[^"]*"/g, ' $1=""');
    assert.ok(!/(data-tip|data-clave|title)=""[^ >\/]/.test(limpio), 'un atributo quedó abierto');
  }
  assert.ok(r.svg.includes('&lt;img src=x onerror=alert(1)&gt; &quot;&amp;'));
  assert.ok(r.svg.includes('data-clave="&lt;b&gt;&quot;MALO&quot;&amp;&#39;"'));
  // Las etiquetas del SVG quedan parejas.
  assert.equal((r.svg.match(/<g[ >]/g) || []).length, (r.svg.match(/<\/g>/g) || []).length);
  assert.equal((r.svg.match(/<text[ >]/g) || []).length, (r.svg.match(/<\/text>/g) || []).length);
});

test('en pantalla, sin jerga y sin «90%»: castellano de todos los días', () => {
  const JERGA = /\bceldas?\b|bootstrap|\bIC\b|percentil|outlier|Paasche|leave-one-out|\b90 ?%|9 de cada 10|\bcruces?\b/i;
  const textos = [CARA.titulo, CARA.corto, CARA.pregunta, CARA.origen, ...CARA.comoSeLee,
    ...CARA.controles.flatMap((c) => [c.t, ...c.opciones.map((o) => o.t)])];
  const casos = [
    analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] }), analizar(conConsignacion(200), { seguidos: ['X', 'Y', 'Z', 'W'] }),
    analizar(ENVASES, { seguidos: ['P', 'Q', 'R'] }, { emparejar: 'partida' }), analizar(tres(), { momento: 'mes' }), analizar(muchos(10)),
    analizar([R({ cliente: 'A', producto: 'CAJA 5' }), R({ cliente: 'B', producto: 'JAULA' })], { seguidos: ['A', 'B'] }, { emparejar: 'partida' }),
  ];
  for (const d of casos) {
    for (const ancho of [360, 1000]) {
      const r = CARA.dibujar(d, { ancho });
      textos.push(...r.notas, ...r.avisos, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]), ...r.leyenda.map((l) => l.t), r.svg, r.tabla);
      if (r.vacio) textos.push(r.vacio.titulo, r.vacio.texto);
    }
  }
  for (const t of textos) assert.ok(!JERGA.test(t), 'jerga en pantalla: «' + (JERGA.exec(t) || [])[0] + '» en «' + String(t).slice(0, 160) + '…»');
});

test('un clic en un nombre abre la ficha: los nombres llevan data-clave, los casilleros su globito («Cómo se lee» 10)', () => {
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  const r = CARA.dibujar(d, { ancho: 1000 });
  for (const k of ['X', 'Y', 'Z', 'W']) {
    // El nombre de la fila, el número de la columna y la columna de la derecha.
    assert.equal((r.svg.match(new RegExp('data-clave="' + k + '"', 'g')) || []).length, 3, k);
    assert.match(r.tabla, new RegExp('<a class="cpr-at-cli" data-clave="' + k + '"'));
  }
  // Cada casillero fuera de la diagonal lleva su globito: 4 × 3.
  assert.equal((r.svg.match(/<g class="cpr-m" style="cursor:default" data-tip="/g) || []).length, 12);
  // Y los casilleros no abren ficha (son de dos clientes, no de uno).
  assert.ok(!/style="cursor:default" data-tip="[^"]*" data-clave/.test(r.svg));
});

// ── el dibujo a cualquier ancho ─────────────────────────────────────────────────────
const desc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function nadaSeSale(svg) {
  const W = Number(/^<svg[^>]* width="(\d+)"/.exec(svg)[1]);
  const H = Number(/^<svg[^>]* height="(\d+)"/.exec(svg)[1]);
  for (const m of svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
    const [x, y, w, h] = m.slice(1).map(Number);
    assert.ok(x >= -0.01 && x + w <= W + 0.5 && y >= -0.01 && y + h <= H + 0.5, 'un rectángulo se sale: ' + m[0] + ' en ' + W + '×' + H);
  }
  for (const m of svg.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)) {
    const at = m[1];
    const x = Number(/ x="([-\d.]+)"/.exec(at)[1]), tam = Number(/font-size="([\d.]+)"/.exec(at)[1]);
    const ancla = (/text-anchor="(\w+)"/.exec(at) || [])[1] || 'start';
    const w = A.anchoTexto(desc(m[2]), tam);
    const [x0, x1] = ancla === 'middle' ? [x - w / 2, x + w / 2] : ancla === 'end' ? [x - w, x] : [x, x + w];
    assert.ok(x0 >= -0.5 && x1 <= W + 0.5, 'un texto se sale: «' + m[2] + '» de ' + x0.toFixed(1) + ' a ' + x1.toFixed(1) + ' en ' + W);
  }
  return W;
}
// Y el número de cada casillero no pisa su borde: en uno lleno (o gris) le queda 1 px de cada lado
// del color; en uno hueco, entra adentro del trazo (2 px, o 1 px si el casillero es chico).
function numerosAdentro(svg) {
  let n = 0;
  for (const m of svg.matchAll(/<g class="cpr-m" style="cursor:default" data-tip="[^"]*">(.*?)<\/g>/g)) {
    const r = /<rect x="[-\d.]+" y="[-\d.]+" width="([\d.]+)" height="[\d.]+" fill="[^"]*"(?: stroke="[^"]*" stroke-width="([\d.]+)")?\/>/.exec(m[1]);
    const t = /<text[^>]*font-size="([\d.]+)"[^>]*>([^<]*)<\/text>/.exec(m[1]);
    if (!r || !t || t[2] === '·') continue;
    const lugar = Number(r[1]) - (r[2] ? Number(r[2]) : 2);
    const w = A.anchoTexto(desc(t[2]), Number(t[1]));
    assert.ok(w <= lugar + 1e-9, 'el número «' + t[2] + '» (' + w.toFixed(1) + ' px) pisa el borde de su casillero (' + lugar.toFixed(1) + ' px)');
    n++;
  }
  return n;
}
test('se dibuja al ancho que manda el panel, de 320 a 1.800 px, sin que nada se salga', () => {
  const f = [];
  const ks = Array.from({ length: 12 }, (_, i) => 'CLIENTE CON UN NOMBRE LARGUÍSIMO ' + String(i + 1).padStart(2, '0'));
  for (let s = 0; s < 5; s++) {
    ks.forEach((k, i) => f.push(R({ cliente: k, fecha: lunes(s), cantidad: 10 + i, precio: 90 + (i * 7) % 25 + s, remito: k + s })));
  }
  // Con casilleros huecos (SALTA va de 70 a 130: con él todo puede ser casualidad) y grises (POCO
  // llevó una sola semana: poca base con todos).
  const g = f.concat(Array.from({ length: 5 }, (_, s) => R({ cliente: 'SALTA', fecha: lunes(s), cantidad: 30, precio: s % 2 ? 130 : 70, remito: 'salta' + s })),
    [R({ cliente: 'POCO', fecha: lunes(0), cantidad: 5, precio: 150, remito: 'poco' })]);
  for (const ancho of [320, 360, 720, 1400, 1800]) {
    const r = CARA.dibujar(analizar(f, { seguidos: ks }), { ancho });
    const W = nadaSeSale(r.svg);
    assert.ok(W <= ancho, 'a ' + ancho + ' px el dibujo mide ' + W);
    assert.equal((r.svg.match(/<g class="cpr-m" style="cursor:default"/g) || []).length, 132, '12 × 11 casilleros a ' + ancho);
    assert.equal(numerosAdentro(r.svg), 132, 'los 132 números, adentro de su casillero a ' + ancho);
    const r2 = CARA.dibujar(analizar(g, { seguidos: ks.slice(2).concat('SALTA', 'POCO') }), { ancho });
    nadaSeSale(r2.svg);
    assert.ok(/stroke-width="[12]"/.test(r2.svg) && /fill="#efefef"/.test(r2.svg), 'hay huecos y grises a ' + ancho);
    assert.equal(numerosAdentro(r2.svg), 132, 'con huecos y grises, adentro a ' + ancho);
  }
  // A 360 px con 12 clientes los números todavía entran (más chicos) y el nombre, recortado.
  const r360 = CARA.dibujar(analizar(f, { seguidos: ks }), { ancho: 360 });
  assert.ok(!r360.notas.some((n) => /no entran en los casilleros|sin el nombre/.test(n)));
  assert.match(r360.svg, /font-size="8.5"/);
  assert.match(r360.svg, />CLIE…<\/text>/);
  // A 320 un nombre de 3 letras no dice nada: va el N° solo, y el lugar es para los números.
  const r320 = CARA.dibujar(analizar(f, { seguidos: ks }), { ancho: 320 });
  assert.ok(r320.notas.some((n) => /cada fila va con su N° y sin el nombre/.test(n)));
  assert.ok(!r320.notas.some((n) => /no entran en los casilleros/.test(n)));
  assert.ok(!/>CLI/.test(r320.svg));
});

test('si los números no entran en los casilleros ni sin los nombres, no va ninguno y se dice dónde están', () => {
  // 12 clientes de 112 a 390 (cada uno 12% arriba del anterior): diferencias de tres cifras.
  const ks = Array.from({ length: 12 }, (_, i) => 'K' + String(i + 1).padStart(2, '0'));
  const f = [];
  for (let s = 0; s < 4; s++) ks.forEach((k, i) => f.push(R({ cliente: k, fecha: lunes(s), precio: Math.round(100 * 1.12 ** (i + 1)), remito: k + s })));
  const d = analizar(f, { seguidos: ks });
  const conNumero = (svg) => [...svg.matchAll(/<g class="cpr-m" style="cursor:default" data-tip="[^"]*">(.*?)<\/g>/g)].filter((m) => /<text/.test(m[1])).length;
  const NO_ENTRAN = 'Con la pantalla angosta los números no entran en los casilleros: están en el globito y en la tabla.';
  for (const ancho of [320, 360]) {
    const r = CARA.dibujar(d, { ancho });
    nadaSeSale(r.svg);
    assert.equal(conNumero(r.svg), 0, 'parejo: ningún casillero con número a ' + ancho);
    assert.ok(r.notas.includes(NO_ENTRAN), ancho + ': ' + r.notas.join(' | '));
    assert.ok(r.svg.includes('K12 pagó 248,2% más que K01'), 'el número sigue en el globito (390 contra 112)');
  }
  const ancha = CARA.dibujar(d, { ancho: 1000 });
  assert.equal(conNumero(ancha.svg), 132);
  assert.ok(!ancha.notas.includes(NO_ENTRAN));
});

test('en una pantalla angosta la tabla deja afuera sólo las columnas de apoyo', () => {
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  const ths = (t) => [...t.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
  const apoyo = ['Firmes, más', 'Firmes, menos', 'Bultos de cada lado'];
  const ancha = CARA.dibujar(d, { ancho: 1000 }).tabla, angosta = CARA.dibujar(d, { ancho: 360 }).tabla;
  for (const t of apoyo) assert.ok(ths(ancha).includes(t), t);
  assert.deepEqual(ths(angosta), ths(ancha).filter((t) => !apoyo.includes(t)));
  // Y cada fila con tantas celdas como encabezados.
  for (const tabla of [ancha, angosta]) {
    for (const parte of tabla.split('<table').slice(1)) {
      const nTh = (parte.match(/<th /g) || []).length;
      const filas = parte.split('<tbody>')[1].match(/<tr[^>]*>(?:(?!<\/tr>).)*<\/tr>/g);
      assert.ok(filas.length >= 4);
      for (const tr of filas) assert.equal((tr.match(/<td /g) || []).length, nTh, tr);
    }
  }
});

test('de 320 a 1.800 px, con nombres larguísimos y con <img…> y "&\' en nombres, productos y envases: nada se sale ni se cuela', () => {
  const MALO = '<img src=x onerror=alert(1)> "&\'';
  const ks = Array.from({ length: 12 }, (_, i) => (i % 3 === 0 ? MALO + ' ' : '') + 'DISTRIBUIDORA FRUTIHORTÍCOLA DEL NOROESTE ARGENTINO S.R.L. N° ' + (i + 1));
  const f = [];
  for (let s = 0; s < 5; s++) {
    ks.forEach((k, i) => {
      f.push(R({ cliente: k, fecha: lunes(s), cantidad: 10 + i, precio: 90 + (i * 7) % 25 + s, remito: 'r' + i + '-' + s, partida: '7' }));
      // Los impares llevan además un producto con un nombre, un envase y una partida maliciosos.
      if (i % 2) f.push(R({ cliente: k, fecha: lunes(s), cantidad: 5 + i, precio: 200 + i * 3, remito: 'm' + i + '-' + s, producto: 'CAJA ' + MALO, envase: 'CAJA "5" KG &', partida: '<b>P"1</b>' }));
    });
  }
  for (const emparejar of ['producto', 'partida']) {
    for (const n of [2, 5, 12]) {
      const d = analizar(f, { seguidos: ks.slice(0, n) }, { emparejar });
      for (let ancho = 320; ancho <= 1800; ancho += 40) {
        const r = CARA.dibujar(d, { ancho });
        assert.equal(r.vacio, null, n + ' a ' + ancho);
        const W = nadaSeSale(r.svg);
        assert.ok(W <= ancho, 'a ' + ancho + ' px el dibujo mide ' + W);
        numerosAdentro(r.svg);
        for (const txt of [r.svg, r.tabla]) {
          assert.ok(!/<img|<b>P/.test(txt), 'se coló una etiqueta a ' + ancho);
          const limpio = txt.replace(/ (data-tip|data-clave|title)="[^"]*"/g, ' $1=""');
          assert.ok(!/(data-tip|data-clave|title)=""[^ >\/]/.test(limpio), 'un atributo quedó abierto a ' + ancho);
        }
        // Lo que es TEXTO (lo escapa el panel) no llega escapado.
        assert.ok(![...r.notas, ...r.avisos, ...r.kpis.flatMap((k) => [k.t, k.v, k.s])].some((t) => /&lt;|&amp;|&quot;|&#39;/.test(t)));
      }
    }
  }
});

// ── CON CLUSTERS (V1166) ────────────────────────────────────────────────────────────
// Pablo, 12/12/2026: «comparar clientes dentro de un cluster o comparar clusters entre sí».
// Cuatro clientes, tres semanas, 10 bultos de DAMASCO CAJA 5 cada uno por semana: A a 120, B a
// 100, C a 80 y D a 100. Cluster 1 «Uno» = {A, B}; cluster 2 «Dos» = {B, C}; D no está en
// ninguno («Sin cluster»).
//   Uno contra Sin cluster: A+B (20 bultos a 110) contra D (10 a 100): w = 10 por semana →
//     3·10·110 / 3·10·100 × 100 = 110; 3 productos-semana, 30 bultos de cada lado.
//   Dos contra Sin cluster: B+C (20 a 90) contra D (100) → 90.
//   Uno contra Dos: B está en los dos y queda AFUERA de las dos puntas → A (120) contra C (80):
//     w = 10 → 3·10·120 / 3·10·80 × 100 = 150 (30 bultos de cada lado). Si B quedara de los dos
//     lados, sería A+B (110) contra B+C (90) = 122,2, con 20 bultos por semana (60 de cada lado).
const CL = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
const PRECIO_CL = { A: 120, B: 100, C: 80, D: 100 };
function cuatroCl() {
  const f = [];
  for (let s = 0; s < 3; s++) for (const k of 'ABCD') f.push(R({ cliente: k, fecha: lunes(s), precio: PRECIO_CL[k], remito: k + s }));
  return f;
}
const conCl = (opc = {}) => ({ unidad: 'clusters', clusters: CL, ...opc });

test('con clusters, cada casillero pone cara a cara a dos clusters: lo de cada uno son los renglones de sus clientes, y «Sin cluster» los que no están en ninguno', () => {
  const d = analizar(cuatroCl(), conCl());
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['cl:1', 'cl:2', 'cl:sin']);
  assert.equal(cli(d, 'cl:sin').nombre, 'Sin cluster');
  assert.equal(cli(d, 'cl:1').nombre, 'Uno');
  const us = par(d, 'cl:1', 'cl:sin');
  cerca(us.rel, 110);
  assert.equal(us.n, 3);
  assert.equal(us.w, 30, 'en cada semana, los 10 bultos de D (el que llevó menos)');
  assert.equal(us.comparten, 0);
  cerca(par(d, 'cl:2', 'cl:sin').rel, 90);
  // Tres clusters: tres pares, y ninguno de un cluster contra sí mismo.
  assert.equal(d.pares.length, 3);
  assert.ok(d.pares.every((p) => p.i !== p.j));
  // Lo de cada cluster es la suma de sus clientes (B suma en los dos).
  assert.equal(cli(d, 'cl:1').q, 60);
  assert.equal(cli(d, 'cl:2').q, 60);
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.equal(r.kpis[0].t, 'Clusters cara a cara');
  assert.equal(r.kpis[0].s, 'los clusters elegidos');
  assert.match(r.svg, /<title>Cara a cara entre 3 clusters<\/title>/);
  assert.match(r.svg, /data-clave="cl:1"/);
  assert.match(r.svg, /data-clave="cl:sin"/);
  // El globito de cada cluster dice cuántos clientes junta (tipCliente de la base).
  assert.match(r.svg, /data-tip="Uno&#10;Cluster de 2 clientes con remitos/);
  assert.match(r.tabla, /Cada cluster \(el N° es el de la matriz\)/);
  assert.equal((r.tabla.match(/<th[^>]*>Cluster<\/th>/g) || []).length, 2, 'las dos tablas dicen «Cluster»');
  // Con clientes, lo de siempre: el mismo dato da los mismos cuatro clientes, sin «comparten».
  const dc = analizar(cuatroCl(), { seguidos: ['A', 'B', 'C', 'D'] });
  assert.deepEqual(dc.clientes.map((c) => c.clave).sort(), ['A', 'B', 'C', 'D']);
  assert.ok(dc.pares.every((p) => p.comparten === undefined));
});

test('dos clusters que comparten un cliente: queda afuera de las dos puntas, cada renglón cuenta una vez y ningún cluster se compara contra sí mismo', () => {
  const d = analizar(cuatroCl(), conCl());
  const ud = par(d, 'cl:1', 'cl:2');
  cerca(ud.rel, 150);                       // A contra C; con B de los dos lados sería 122,2
  assert.ok(Math.abs(ud.rel - 110 / 90 * 100) > 20);
  assert.equal(ud.w, 30, 'B no pone bultos en ninguna de las dos puntas');
  assert.equal(ud.n, 3);
  assert.equal(ud.comparten, 1);
  assert.equal(ud.vacio, null);
  cerca(par(d, 'cl:2', 'cl:1').rel, 100 * 80 / 120);
  // El globito y la tabla dicen cuántos quedaron afuera.
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.match(casillero(r.svg, 'Uno pagó 50,0% más que Dos en 3 productos-semana'), /fill="/);
  assert.match(r.svg, /data-tip="Uno pagó 50,0% más que Dos en 3 productos-semana que llevaron los dos \(30 bultos de cada lado\)\.&#10;1 cliente está en los dos y quedó afuera de las dos puntas\./);
  assert.match(r.tabla, /Firme[^<]*· 1 cliente está en los dos y quedó afuera de las dos puntas\./);
  assert.ok(r.avisos.includes('**1 cliente está en más de un cluster** de la matriz: cuando dos clusters se ponen cara a cara, los clientes que están en los dos quedan afuera de las dos puntas (el globito y la tabla dicen cuántos).'));
  assert.ok(r.notas[0].endsWith('(30 bultos de cada lado). 1 cliente está en los dos y quedó afuera de las dos puntas.'), r.notas[0]);
  // Por partida: un renglón de B sin partida (7 bultos con precio) cuenta UNA vez en el aviso,
  // aunque B esté en dos clusters de la matriz.
  const dp = analizar(cuatroCl().concat([R({ cliente: 'B', fecha: lunes(0), partida: '', cantidad: 7, remito: 'b-sp' })]), conCl(), { emparejar: 'partida' });
  assert.equal(dp.sinPartida, 7);
});

test('si dos clusters tienen los mismos clientes no hay nada que comparar, y se dice', () => {
  const MISMOS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Otro', claves: ['B', 'A'] }];
  // Los dos solos: no queda nada que poner cara a cara.
  const d2 = analizar(cuatroCl(), { unidad: 'clusters', clusters: MISMOS, clustersSel: ['1', '2'] });
  assert.equal(d2.pares.length, 1);
  assert.equal(d2.pares[0].comun, false);
  assert.equal(d2.pares[0].vacio, 'mismos');
  assert.equal(d2.pares[0].comparten, 2);
  const r2 = CARA.dibujar(d2, { ancho: 900 });
  assert.equal(r2.vacio.titulo, 'No queda nada que poner cara a cara');
  assert.equal(r2.vacio.texto, 'Los dos clusters tienen los mismos clientes: los clientes que están en los dos quedan afuera de las dos puntas, y no queda nada que comparar.');
  assert.match(r2.tabla, /Mismos clientes/);
  // Con «Sin cluster» en la matriz: ese casillero lleva un «=» y su globito lo dice.
  const d = analizar(cuatroCl(), { unidad: 'clusters', clusters: MISMOS });
  const r = CARA.dibujar(d, { ancho: 900 });
  const igual = casillero(r.svg, 'Uno y Otro tienen los mismos clientes');
  assert.match(igual, />=<\/text>/);
  assert.match(r.svg, /data-tip="Uno y Otro tienen los mismos clientes: 2 clientes están en los dos y quedaron afuera de las dos puntas\. No queda nada que poner cara a cara\."/);
  assert.ok(r.leyenda.some((l) => l.t === '= los mismos clientes'));
  assert.match(r.kpis[1].s, /1 con los mismos clientes/);
  // Si todos los de uno están también en el otro, a esa punta no le queda nada: se dice cuál.
  const ADENTRO = [{ id: 1, nombre: 'Chico', claves: ['A'] }, { id: 2, nombre: 'Grande', claves: ['A', 'B'] }];
  const da = analizar(cuatroCl(), { unidad: 'clusters', clusters: ADENTRO });
  const ra = CARA.dibujar(da, { ancho: 900 });
  assert.match(ra.svg, /data-tip="Todos los clientes de Chico están también en Grande: 1 cliente está en los dos y quedó afuera de las dos puntas\. No queda nada de Chico para poner cara a cara\."/);
});

test('«sólo los del cluster X»: van cara a cara los clientes de ese cluster, y nadie de afuera', () => {
  // Cluster «Dos» = {B, C}: B (100) contra C (80) = 125; A y D no entran.
  const d = analizar(cuatroCl(), { base: 'c:2', clusters: CL });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['B', 'C']);
  assert.equal(d.modo, 'elegidos');
  cerca(par(d, 'B', 'C').rel, 125);
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.equal(r.kpis[0].t, 'Clientes cara a cara');
  assert.equal(r.kpis[0].s, 'los del cluster «Dos»');
  // Por donde la corre la ruta: «Contra» llega (la herramienta lo declara) y vuelve el 'c:2'.
  const rr = CAT.correrHerramienta('cara', cuatroCl(), { base: 'c:2' }, { ancho: 900, clusters: CL });
  assert.equal(rr.base, 'c:2');
  assert.match(rr.svg, /data-clave="B"/);
  assert.match(rr.svg, /data-clave="C"/);
  assert.doesNotMatch(rr.svg, /data-clave="A"/);
  assert.doesNotMatch(rr.svg, /data-clave="D"/);
  // Un cluster con un solo cliente con remitos: no se completa con los de más volumen.
  const SOLO = CL.concat([{ id: 3, nombre: 'Solo', claves: ['A', 'NADIE'] }]);
  const ds = analizar(cuatroCl(), { base: 'c:3', clusters: SOLO });
  assert.deepEqual(ds.clientes.map((c) => c.clave), ['A']);
  const rs = CARA.dibujar(ds, { ancho: 900 });
  assert.equal(rs.vacio.titulo, 'Hace falta más de un cliente');
  assert.equal(rs.vacio.texto, 'El cluster «Solo» necesita al menos dos clientes con remitos en lo que se está mirando para ponerlos cara a cara.');
  // Y «sólo los elegidos» con uno solo elegido, tampoco.
  const de = analizar(cuatroCl(), { base: 'elegidos', seguidos: ['A'] });
  assert.equal(de.clientes.length, 1);
  assert.equal(CARA.dibujar(de, { ancho: 900 }).vacio.titulo, 'Hace falta más de un cliente');
});

test('sin clusters armados se dice, y con clusters la herramienta los sabe comparar', () => {
  const sin = CAT.correrHerramienta('cara', cuatroCl(), { unidad: 'clusters' }, { ancho: 900, clusters: [] });
  assert.equal(sin.sinClusters, 'ninguno');
  assert.equal(sin.vacio.titulo, 'Todavía no hay clusters');
  assert.equal(sin.svg, '');
  const con = CAT.correrHerramienta('cara', cuatroCl(), { unidad: 'clusters' }, { ancho: 900, clusters: CL });
  assert.equal(con.sinClusters, undefined);
  assert.equal(con.unidad, 'clusters');
  assert.ok(con.svg.startsWith('<svg'));
  assert.deepEqual(con.unidades.map((u) => u.clave), ['cl:1', 'cl:2', 'cl:sin']);
  assert.deepEqual(CAT.catalogo().herramientas.find((h) => h.id === 'cara').unidades, ['clientes', 'clusters']);
  // Con un solo cluster que tiene a todos, no hay dos para poner cara a cara.
  const uno = analizar(cuatroCl(), { unidad: 'clusters', clusters: [{ id: 5, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }] });
  const r = CARA.dibujar(uno, { ancho: 900 });
  assert.equal(r.vacio.titulo, 'Hace falta más de un cluster');
  assert.equal(r.vacio.texto, 'Hacen falta al menos dos clusters con remitos en lo que se está mirando para ponerlos cara a cara.');
});

test('con clusters, el margen de cada par tiene de piso la casualidad de los pares de clientes', () => {
  // Cuatro semanas, 10 bultos cada uno. A: 100, 130, 100, 130; B: 130, 100, 130, 100 → «Uno» =
  // {A, B} paga 115 TODAS las semanas. C y D: 100 siempre → «Dos» = {C, D} paga 100. Entre los
  // clusters la relación es 115 todas las semanas: medida sólo entre clusters, la casualidad es
  // cero y el margen sería 115 a 115. Entre clientes, A contra C salta de 100 a 130: ése es el piso.
  const P = { A: [100, 130, 100, 130], B: [130, 100, 130, 100], C: [100, 100, 100, 100], D: [100, 100, 100, 100] };
  const f = [];
  for (let s = 0; s < 4; s++) for (const k of 'ABCD') f.push(R({ cliente: k, fecha: lunes(s), precio: P[k][s], remito: k + s }));
  const CL2 = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C', 'D'] }];
  const d = analizar(f, { unidad: 'clusters', clusters: CL2 });
  const p = par(d, 'cl:1', 'cl:2');
  cerca(p.rel, 115);
  // Lo que sortea el par: cada semana, 20 bultos a 115 contra 20 a 100 (w = 20).
  const cs = [0, 1, 2, 3].map((s) => ({ imp: 20 * 115, aRef: 20 * 100, ventana: A.ventanaDe(lunes(s), 'semana') }));
  // Los pares de clientes (en orden alfabético), cada semana con w = 10.
  const ks = ['A', 'B', 'C', 'D'], porPar = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    porPar.push([0, 1, 2, 3].map((s) => ({ imp: 10 * P[ks[i]][s], aRef: 10 * P[ks[j]][s], ventana: A.ventanaDe(lunes(s), 'semana') })));
  }
  const sigma = A.pisoDeClientes(A.dispersion([cs]), A.dispersion(porPar));
  const esperado = A.margenIndice(cs, { semilla: A.hashTexto('cl:1|cl:2'), sigma });
  cerca(p.ic.lo, esperado.lo, 1e-9);
  cerca(p.ic.hi, esperado.hi, 1e-9);
  // Sin el piso, el margen sería un punto.
  const sinPiso = A.margenIndice(cs, { semilla: A.hashTexto('cl:1|cl:2'), sigma: A.dispersion([cs]) });
  cerca(sinPiso.hi - sinPiso.lo, 0, 1e-9);
  assert.ok(p.ic.hi - p.ic.lo > 5, 'con el piso de los clientes el margen se abre');
});

// ── el catálogo ─────────────────────────────────────────────────────────────────────
test('el catálogo la ofrece lista: precio, orden 7, usa el momento y «Contra», y no está «en construcción»', () => {
  const h = CAT.herramienta('cara');
  assert.equal(h, CARA);
  assert.equal(h.pendiente, undefined);
  assert.equal(h.grupo, 'precio');
  assert.equal(h.orden, 7);
  // «Contra» (V1166) elige quiénes van en la matriz: con «sólo los del cluster X», los de ese cluster.
  assert.deepEqual(h.usa, ['momento', 'base']);
  assert.ok(h.comoSeLee.length >= 5 && h.origen && h.pregunta);
  const c = CAT.catalogo().herramientas.find((x) => x.id === 'cara');
  assert.equal(c.pendiente, false);
  // Y corre entera por donde la corre la ruta, con los avisos de la base (los precios raros: un
  // 1.100 donde los demás renglones de esa semana andan por 100).
  const f = cuatro().concat([R({ cliente: 'Y', fecha: lunes(0), producto: 'CAJA 5', precio: 102, remito: 'y-otro' }),
    R({ cliente: 'X', fecha: lunes(0), producto: 'CAJA 5', precio: 1100, remito: 'raro' })]);
  const r = CAT.correrHerramienta('cara', f, { seguidos: ['X', 'Y', 'Z', 'W'] }, { ancho: 900 });
  assert.ok(r.svg.startsWith('<svg'));
  assert.ok(r.avisos.some((a) => /afuera del precio 1 renglón/.test(a)));
});

// ── REVISIÓN ADVERSARIA DE CLUSTERS (V1166) ─────────────────────────────────────────
// Un cluster puede tener clientes sin remitos en lo que se está mirando (ZZZ: dado de alta en el
// cluster, sin ventas en estas fechas). «Quedaron afuera de las dos puntas» y «todos los de Uno
// están también en Dos» se cuentan con los clientes que tienen remitos: uno sin remitos no quedó
// afuera de nada.
//   Uno = {A, ZZZ}, Dos = {A, B}: lo único de Uno con remitos es A, que está en Dos → a Uno no le
//     queda nada. Antes decía «Uno y Dos no llevaron con precio ningún producto en común», que es
//     falso: A llevó lo mismo que B las tres semanas.
//   Tres = {A, B, ZZZ}, Cuatro = {A, B, ZZZ, C}: comparten A y B con remitos (2, no 3); a Tres no le
//     queda nada, y Cuatro pone a C.
test('clusters con clientes sin remitos: lo compartido se cuenta con los que tienen remitos, y el motivo es LA razón', () => {
  const CLZ = [{ id: 1, nombre: 'Uno', claves: ['A', 'ZZZ'] }, { id: 2, nombre: 'Dos', claves: ['A', 'B'] }];
  const d = analizar(cuatroCl(), { unidad: 'clusters', clusters: CLZ, clustersSel: ['1', '2'] });
  const p = d.pares.find((x) => [d.clientes[x.i].clave, d.clientes[x.j].clave].sort().join() === 'cl:1,cl:2');
  assert.equal(p.comun, false);
  assert.equal(p.comparten, 1);
  assert.equal(d.clientes[p.vacio === 'i' ? p.i : p.j].clave, 'cl:1', 'a Uno no le queda nadie con remitos');
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.equal(r.vacio.titulo, 'No queda nada que poner cara a cara');
  assert.equal(r.vacio.texto, 'Los clientes de un cluster están todos también en el otro: los clientes que están en los dos quedan afuera de las dos puntas, y no queda nada que comparar.');
  // Con «Sin cluster» (C y D) en la matriz, el casillero de Uno y Dos dice cuál se quedó sin nada.
  const d3 = analizar(cuatroCl(), { unidad: 'clusters', clusters: CLZ });
  const r3 = CARA.dibujar(d3, { ancho: 900 });
  assert.match(r3.svg, /data-tip="Todos los clientes de Uno están también en Dos: 1 cliente está en los dos y quedó afuera de las dos puntas\. No queda nada de Uno para poner cara a cara\."/);
  assert.ok(!/no llevaron con precio ningún producto en común/.test(r3.svg));
  // Lo compartido sin remitos no cuenta: Tres y Cuatro comparten 2 clientes con remitos (A y B).
  const CL34 = [{ id: 3, nombre: 'Tres', claves: ['A', 'B', 'ZZZ'] }, { id: 4, nombre: 'Cuatro', claves: ['A', 'B', 'ZZZ', 'C'] }];
  const d4 = analizar(cuatroCl(), { unidad: 'clusters', clusters: CL34 });
  const p4 = par(d4, 'cl:3', 'cl:4');
  assert.equal(p4.comparten, 2);
  assert.equal(p4.vacio, 'i');
  assert.equal(d4.enVarios, 2, 'A y B; ZZZ no tiene remitos');
  const r4 = CARA.dibujar(d4, { ancho: 900 });
  assert.ok(r4.avisos.some((a) => a.startsWith('**2 clientes están en más de un cluster** de la matriz')));
  assert.match(r4.svg, /Todos los clientes de Tres están también en Cuatro: 2 clientes están en los dos/);
});

// ── V1168: CON CLUSTERS ENTRAN SÓLO LOS ELEGIDOS ARRIBA ─────────────────────────────
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Desde la
// V1168 el cluster que se saca de arriba no entra, y el cara a cara no completa con nadie: con un
// solo cluster elegido no hay cara a cara. La salida es elegir otro arriba, con el «Contra» que sea:
// el cara a cara nunca es contra los de afuera, así que «Contra: todos» no lo arregla.
//   cuatroCl() de arriba: Uno = {A, B}, Dos = {B, C}, D sin cluster; los cuatro con remitos.
//   Arriba sólo Uno: en la matriz queda Uno solo (1). Sacados con remitos: Dos (B y C) y «Sin
//   cluster» (D): 1 + 2 = 3, alcanza con elegir otro arriba.
//   Arriba Uno y Tres = {ZZZ}, que no tiene remitos: en la matriz queda Uno solo; falta otro que tenga.
//   Sólo los renglones de A: Uno tiene remitos, Dos (B y C) no, y no hay nadie sin cluster: elegir
//   a Dos no daría dos (1 + 0 = 1), así que no se lo ofrece.
test('V1168: con un solo cluster elegido no hay cara a cara, y el vacío dice que hay que elegir otro arriba, con «Contra» que sea', () => {
  const TXT = 'Hacen falta al menos dos clusters con remitos en lo que se está mirando para ponerlos cara a cara';
  for (const base of ['todos', 'elegidos']) {
    const d = analizar(cuatroCl(), conCl({ clustersSel: ['1'], base }));
    assert.deepEqual(d.clientes.map((c) => c.clave), ['cl:1'], base + ': no se completa con los de más volumen');
    const r = CARA.dibujar(d, { ancho: 900 });
    assert.equal(r.vacio.titulo, 'Hace falta más de un cluster');
    assert.equal(r.vacio.texto, TXT + ': elegí arriba al menos dos.', base);
  }
  // Por donde la corre la ruta: lo sacado no aparece en ningún lado.
  const rr = CAT.correrHerramienta('cara', cuatroCl(), { unidad: 'clusters', clustersSel: ['1'] }, { ancho: 900, clusters: CL });
  assert.equal(rr.vacio.texto, TXT + ': elegí arriba al menos dos.');
  const todo = JSON.stringify([rr.svg, rr.tabla, rr.kpis, rr.avisos, rr.notas, rr.leyenda, rr.vacio]);
  assert.ok(!/Dos|Sin cluster|cl:2|cl:sin/.test(todo), todo);
  // Dos elegidos, pero Tres sin remitos en lo que se mira: falta otro que tenga.
  const CL3 = CL.concat({ id: 3, nombre: 'Tres', claves: ['ZZZ'] });
  const r3 = CARA.dibujar(analizar(cuatroCl(), { unidad: 'clusters', clusters: CL3, clustersSel: ['1', '3'] }), { ancho: 900 });
  assert.equal(r3.vacio.texto, TXT + ': elegí arriba otro que tenga remitos.');
  assert.ok(r3.avisos.includes('Tres no tiene remitos en lo que se está mirando: no entra en la matriz (en la tabla).'), r3.avisos.join(' | '));
  // Lo sacado sin remitos en lo que se mira no arregla nada: no se ofrece elegirlo.
  const soloA = cuatroCl().filter((x) => x.cliente === 'A');
  const ra = CARA.dibujar(analizar(soloA, conCl({ clustersSel: ['1'] })), { ancho: 900 });
  assert.equal(ra.vacio.titulo, 'Hace falta más de un cluster');
  assert.equal(ra.vacio.texto, TXT + '.');
});

// «Cómo se lee» 8 con clusters: completar con los de más volumen es sólo comparando clientes; con
// clusters van los elegidos arriba, hasta 12. Trece clusters de un cliente cada uno (muchos(13): C01
// lleva 190 bultos, C02 180… C13 70, todos la misma semana y a 101…113): con los trece elegidos
// entran los 12 de más volumen y K13 queda afuera, con su motivo; con uno solo elegido no se
// completa con nadie (con clientes iría con los 7 de más volumen).
test('V1168: con clusters van sólo los elegidos arriba, hasta 12 y sin completar con los de más volumen («Cómo se lee» 8)', () => {
  const lee = CARA.comoSeLee.find((t) => t.includes('de más volumen**'));
  assert.ok(lee.startsWith('Con **Comparar: Clientes**, si no hay dos elegidos se muestran **los 8 de más volumen**'), lee);
  assert.ok(lee.endsWith('Con **Comparar: Clusters** van sólo los clusters elegidos arriba, sin completar con otros (con más de 12, los 12 de más volumen): con uno solo no hay cara a cara.'), lee);
  const TRECE = Array.from({ length: 13 }, (_, i) => ({ id: i + 1, nombre: 'K' + (i + 1), claves: ['C' + String(i + 1).padStart(2, '0')] }));
  const d = analizar(muchos(13), { unidad: 'clusters', clusters: TRECE });
  assert.equal(d.clientes.length, 12);
  assert.deepEqual(d.afuera.map((a) => [a.clave, a.motivo]), [['cl:13', 'Elegido, pero la matriz muestra hasta 12: entran los de más volumen']]);
  const r = CARA.dibujar(d, { ancho: 900 });
  assert.ok(r.avisos.includes('Hay 13 clusters elegidos y la matriz muestra hasta 12: entran los 12 de más volumen y **1 queda afuera** (en la tabla).'), r.avisos.join(' | '));
  const uno = analizar(muchos(13), { unidad: 'clusters', clusters: TRECE, clustersSel: ['13'] });
  assert.deepEqual(uno.clientes.map((c) => c.clave), ['cl:13']);
});

// Sacar un cluster de arriba no le cambia el margen a ningún par de los que quedan (V1168): la
// casualidad de la cartera se mide sobre los pares de TODOS los clusters, como hasta la V1167.
//   Seis clientes, seis semanas, 10 bultos cada uno. X = {A, B}, Y = {C, D}, Z = {E, F}; los dos de
//   cada cluster pagan lo mismo: X 100, 130, 95, 125, 100, 128; Y 100 siempre; Z 130, 95, 125, 100,
//   130, 96. X contra Y: 678 / 600 × 100 = 113, con 20 bultos de cada lado por semana.
//   El piso del margen es la mayor de dos casualidades: la de los pares de clusters (X-Y, X-Z, Y-Z) y
//   la de los pares de clientes (A-B, …, E-F). Adentro de cada cluster los dos pagan igual: esos
//   pares no saltan, y la de los clientes (0,189) queda más chica que la de los clusters (0,211).
//   Medida sólo con X-Y (sin Z, el sacado) daría 0,145 y manda la de los clientes: el margen de X
//   contra Y pasaría de 98,0 a 130,3 a 98,9 a 129,1 por sacar a Z.
test('V1168: sacar un cluster de arriba no le cambia el margen a los pares que quedan: la casualidad es la de todos los clusters', () => {
  const P = { X: [100, 130, 95, 125, 100, 128], Y: [100, 100, 100, 100, 100, 100], Z: [130, 95, 125, 100, 130, 96] };
  const G = { A: 'X', B: 'X', C: 'Y', D: 'Y', E: 'Z', F: 'Z' };
  const f = [];
  for (let s = 0; s < 6; s++) for (const k of 'ABCDEF') f.push(R({ cliente: k, fecha: lunes(s), precio: P[G[k]][s], remito: k + s }));
  const XYZ = [{ id: 1, nombre: 'X', claves: ['A', 'B'] }, { id: 2, nombre: 'Y', claves: ['C', 'D'] }, { id: 3, nombre: 'Z', claves: ['E', 'F'] }];
  const S = [0, 1, 2, 3, 4, 5];
  const v = (s) => A.ventanaDe(lunes(s), 'semana');
  const parCl = (a, b) => S.map((s) => ({ imp: 20 * P[a][s], aRef: 20 * P[b][s], ventana: v(s) }));
  const ks = Object.keys(G), parK = [];
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) parK.push(S.map((s) => ({ imp: 10 * P[G[ks[i]]][s], aRef: 10 * P[G[ks[j]]][s], ventana: v(s) })));
  const dCl = A.dispersion([parCl('X', 'Y'), parCl('X', 'Z'), parCl('Y', 'Z')]), dK = A.dispersion(parK);
  assert.ok(dCl.ventanas > dK.ventanas && A.dispersion([parCl('X', 'Y')]).ventanas < dK.ventanas, 'manda la de los clusters, y sin Z mandaría la de los clientes');
  const esperado = A.margenIndice(parCl('X', 'Y'), { semilla: A.hashTexto('cl:1|cl:2'), sigma: A.pisoDeClientes(dCl, dK) });
  for (const opc of [{}, { clustersSel: ['1', '2'] }, { clustersSel: ['1', '2'], base: 'elegidos' }]) {
    const d = analizar(f, { unidad: 'clusters', clusters: XYZ, ...opc });
    assert.deepEqual(d.clientes.map((c) => c.clave).sort(), opc.clustersSel ? ['cl:1', 'cl:2'] : ['cl:1', 'cl:2', 'cl:3']);
    const p = par(d, 'cl:1', 'cl:2');
    cerca(p.rel, 113);
    cerca(p.ic.lo, esperado.lo, 1e-9);
    cerca(p.ic.hi, esperado.hi, 1e-9);
  }
  // Z entra en la casualidad, pero no se dibuja ni se nombra en ningún lado.
  const rr = CAT.correrHerramienta('cara', f, { unidad: 'clusters', clustersSel: ['1', '2'] }, { ancho: 900, clusters: XYZ });
  assert.match(rr.svg, /<title>Cara a cara entre 2 clusters<\/title>/);
  const todo = JSON.stringify([rr.svg, rr.tabla, rr.kpis, rr.avisos, rr.notas, rr.leyenda, rr.vacio]);
  assert.ok(!/cl:3|>Z<|\bZ (?:pagó|y )/.test(todo), todo.slice(0, 300));
});
