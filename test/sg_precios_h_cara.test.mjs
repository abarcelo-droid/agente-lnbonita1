// ══ COMPARADOR · ANÁLISIS DE CLIENTES: CARA A CARA ENTRE CLIENTES (V1165) ═══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · un par se mide SÓLO en lo que llevaron los dos (mismo producto, mismo momento), con el
//     peso del que llevó menos, y A contra B × B contra A da 10.000;
//   · lo sin precio no entra en la cuenta (sí en los bultos);
//   · lo dudoso se ve dudoso (hueco, gris en cursiva, «·») y no suma en la última columna;
//   · quiénes entran (elegidos, los 8 de más volumen, hasta 12) y que nada se pierde callado;
//   · emparejar por partida, los casos borde, el escape y que se dibuja a cualquier ancho.
// Cada frase de «Cómo se lee» que se puede chequear tiene su assert (se cita al lado).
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
  const ab = casillero(r.svg, 'A pagó 8,3% más que B en 3 semanas-producto que llevaron los dos (40 bultos de cada lado).');
  assert.match(ab, />\+8%<\/text>/);
  const ba = casillero(r.svg, 'B pagó 7,7% menos que A en 3 semanas-producto que llevaron los dos (40 bultos de cada lado).');
  assert.match(ba, />−8%<\/text>/, '92,3 es 7,7% menos: redondeado, −8%');
  // Producto por producto en el globito.
  assert.ok(r.svg.includes('Producto por producto:&#10;· DAMASCO · CAJA 5: +13,3% (2 semanas)&#10;· DAMASCO · CAJA 10: −16,7% (1 semana)'));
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
  assert.match(pb, /<text font-style="italic" [^>]*fill="#666666"[^>]*>\+30%<\/text>/);
  assert.ok(r.svg.includes('⚠ Poca base: tomarlo con pinzas'));
  // Nada en común: un punto.
  assert.match(casillero(r.svg, 'X y W no llevaron con precio ningún producto en común la misma semana.'), />·<\/text>/);
  // La diagonal, vacía: N líneas finas y ningún globito de un cliente contra sí mismo.
  assert.equal((r.svg.match(new RegExp('stroke="' + A.COLOR.grilla + '" stroke-width="1"/>', 'g')) || []).length, 4);
  assert.ok(!/X pagó [^"]* que X /.test(r.svg));
  // La tabla dice lo mismo, con palabras, y con el margen al lado.
  assert.ok(r.tabla.includes('Firme') && r.tabla.includes('Puede ser casualidad') && r.tabla.includes('Poca base') && r.tabla.includes('Nada en común'));
  const fila = (ka, kb) => {
    const m = new RegExp('<tr[^>]*><td[^>]*><div[^>]*><a class="cpr-at-cli" data-clave="' + ka + '"[^>]*>[^<]*</a></div></td><td[^>]*><div[^>]*><a class="cpr-at-cli" data-clave="' + kb + '".*?</tr>').exec(r.tabla);
    assert.ok(m, 'falta la fila ' + ka + '-' + kb);
    return m[0];
  };
  assert.match(fila('X', 'Y'), />Firme: entre \+\d+% y \+\d+%</);
  assert.match(fila('X', 'Z'), />Puede ser casualidad: entre −\d+% y \+\d+%</);
  // Producto por producto, uno por renglón: el número entre paréntesis son las semanas.
  assert.match(fila('X', 'Y'), /<div[^>]*>DAMASCO · CAJA 5: \+10% \(12\)<\/div>/);
  assert.ok(r.tabla.includes('>Semanas-producto en común</th>'));
  assert.match(fila('X', 'W'), />Nada en común<.*>X y W no llevaron con precio ningún producto en común la misma semana\.</);
});

test('la base mínima de un par: 3 cruces en común y 20 bultos de cada lado («Cómo se lee» 5)', () => {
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

test('la última columna cuenta a cuántos les pagó más, sólo con base suficiente; arriba los que más pagan («Cómo se lee» 6)', () => {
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

test('si no hay dos elegidos, los 8 de más volumen; con uno, ése y los 7 de más volumen («Cómo se lee» 7)', () => {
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

test('con más de 12 elegidos entran los 12 de más volumen, y el resto no se pierde: aviso y tabla («Cómo se lee» 7)', () => {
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

// ── emparejar por partida ───────────────────────────────────────────────────────────
test('emparejar por partida sólo compara la misma partida en el mismo momento («Cómo se lee» 8)', () => {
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
  assert.ok(mes.svg.includes('A pagó 20,0% más que B en 1 mes-producto que llevaron los dos (10 bultos de cada lado).'));
  const per = CAT.correrHerramienta('cara', f, { seguidos: ['A', 'B'], momento: 'periodo' }, { ancho: 700 });
  assert.ok(per.svg.includes('en 1 producto que llevaron los dos'));
  assert.ok(per.avisos.some((a) => /todo el período junto/.test(a)));
});

// ── lo que dice ─────────────────────────────────────────────────────────────────────
test('las notas: el par más desparejo con base FIRME (no el más grande con poca base)', () => {
  const d = analizar(cuatro(), { seguidos: ['X', 'Y', 'Z', 'W'] });
  assert.deepEqual([d.clientes[d.desparejo.mas].clave, d.clientes[d.desparejo.menos].clave], ['X', 'Y'], 'Y-W da 30% pero con poca base');
  const r = CARA.dibujar(d, { ancho: 1000 });
  assert.equal(r.notas[0], '**El par más desparejo con base firme:** X pagó 10,0% más que Y en 12 semanas-producto que llevaron los dos (120 bultos de cada lado).');
  assert.ok(r.notas.includes('X pagó más que todos los demás con los que hay base suficiente.'));
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.equal(k['El par más desparejo'].v, '+10%');
  assert.equal(k['El par más desparejo'].s, 'X sobre Y');
  assert.equal(k['Pares con base'].v, '2 de 6');
  assert.equal(k['Pares con base'].s, '1 con poca base · 3 sin nada en común');
  assert.equal(k['Diferencias firmes'].v, '1 par');
  // La tabla de pares va de la diferencia más grande a la más chica, primero los que tienen base.
  const orden = [...r.tabla.split('Cada par')[1].matchAll(/<tr[^>]*><td[^>]*><div[^>]*><a class="cpr-at-cli" data-clave="([^"]+)"[^>]*>[^<]*<\/a><\/div><\/td><td[^>]*><div[^>]*><a class="cpr-at-cli" data-clave="([^"]+)"/g)]
    .map((m) => m[1] + '-' + m[2]);
  assert.deepEqual(orden.slice(0, 3), ['X-Y', 'X-Z', 'Y-W']);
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

test('un clic en un nombre abre la ficha: los nombres llevan data-clave, los casilleros su globito («Cómo se lee» 9)', () => {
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
test('se dibuja al ancho que manda el panel, de 320 a 1.800 px, sin que nada se salga', () => {
  const f = [];
  const ks = Array.from({ length: 12 }, (_, i) => 'CLIENTE CON UN NOMBRE LARGUÍSIMO ' + String(i + 1).padStart(2, '0'));
  for (let s = 0; s < 5; s++) {
    ks.forEach((k, i) => f.push(R({ cliente: k, fecha: lunes(s), cantidad: 10 + i, precio: 90 + (i * 7) % 25 + s, remito: k + s })));
  }
  for (const ancho of [320, 360, 720, 1400, 1800]) {
    const r = CARA.dibujar(analizar(f, { seguidos: ks }), { ancho });
    const W = nadaSeSale(r.svg);
    assert.ok(W <= ancho, 'a ' + ancho + ' px el dibujo mide ' + W);
    assert.equal((r.svg.match(/<g class="cpr-m" style="cursor:default"/g) || []).length, 132, '12 × 11 casilleros a ' + ancho);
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

// ── el catálogo ─────────────────────────────────────────────────────────────────────
test('el catálogo la ofrece lista: precio, orden 6, usa el momento y no está «en construcción»', () => {
  const h = CAT.herramienta('cara');
  assert.equal(h, CARA);
  assert.equal(h.pendiente, undefined);
  assert.equal(h.grupo, 'precio');
  assert.equal(h.orden, 6);
  assert.deepEqual(h.usa, ['momento']);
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
