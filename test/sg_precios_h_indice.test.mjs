// ══ COMPARADOR · ANÁLISIS DE CLIENTES: RANKING DE PRECIO COMPARABLE (V1165) ═════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · las cuatro fórmulas («lo que compró él», «lo que compraron los demás», el punto medio y
//     «todos juntos») en canastas donde dan distinto, y la plata de cada una;
//   · «todos juntos» (la regresión) conecta a los que nunca coincidieron, cierra (ecuaciones
//     normales) y separa los grupos que no se tocan;
//   · el margen: el de «lo que compró él» es EXACTAMENTE el de la base, y los otros salen con
//     el mismo método (semanas enteras, el piso de la cartera, el nivel de la base);
//   · hueco = no decidir: poca base, provisorio (más de la mitad sin precio) o margen que cruza;
//   · la plata de más, la de menos (la fuga, y cuánto es firme) y la dispersión; con otra
//     fórmula, la plata es estimada y se dice;
//   · quiénes entran en el gráfico (los de más plata en juego, o más volumen VALORIZADO, y los
//     elegidos siempre) y que lo que no entra se dice;
//   · lo sin precio cuenta en el volumen y nunca en el precio; el envase separa; el motivo de
//     los de afuera es LA razón;
//   · el dibujo: barras desde 100, colores, huecos, margen, escape, nombres larguísimos, anchos;
//   · sin jerga en pantalla.
// Cada frase de «Cómo se lee» tiene acá su assert (se marca con «comoSeLee[n]»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const MOD = await imp('src/servicios/sg_precios_h_indice.js');
const IND = MOD.default;
// El catálogo importa TODAS las herramientas: se carga sólo en los tests que lo usan, para que
// una herramienta vecina a medio hacer no tire abajo este archivo entero.
const catalogo = () => imp('src/servicios/sg_precios_herramientas.js');
// «95%»: el nivel del margen sale de la constante de la base, nunca escrito a mano.
const NIVEL = A.fmtPct(A.NIVEL_MARGEN * 100);

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
// Los lunes desde el 5/10/2026: cada uno es una semana distinta.
const sem = (i) => new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
// Las opciones por defecto, las mismas que declaran los controles (lo clava un test).
const OP = (o = {}) => ({ formula: 'paasche', orden: 'indice', cuantos: '25', margen: 'si', ...o });
const analizar = (filas, opc = {}, op = {}) => IND.analizar(A.armarContexto(filas, opc), OP(op));
const por = (d, clave) => d.medidos.find((m) => m.clave === clave);

// Un cliente contra «el otro» semana a semana (como en la base).
function semanas(cliente, n, precio, otros = 100, q = 10) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(R({ cliente, fecha: sem(i), cantidad: q, precio: typeof precio === 'function' ? precio(i) : precio, remito: cliente + i }));
    out.push(R({ cliente: 'OTRO', fecha: sem(i), cantidad: q, precio: otros, remito: 'O' + i }));
  }
  return out;
}
// Muchos clientes, cada uno con SU producto, y un MERCADO que lleva de todo a 100: el índice
// de cada cliente es exactamente su precio.
function contraMercado(precios, { q = 10, semanas: n = 3 } = {}) {
  const f = [];
  precios.forEach((p, i) => {
    const c = 'C' + String(i).padStart(2, '0');
    for (let w = 0; w < n; w++) {
      f.push(R({ cliente: c, producto: 'P' + i, fecha: sem(w), cantidad: typeof q === 'function' ? q(i) : q, precio: p, remito: c + '-' + w }));
      f.push(R({ cliente: 'MERCADO', producto: 'P' + i, fecha: sem(w), cantidad: 10, precio: 100, remito: 'M' + i + '-' + w }));
    }
  });
  return f;
}

// ── Para leer el dibujo ────────────────────────────────────────────────────────────
const barra = (svg, clave) => {
  const m = new RegExp('data-clave="' + clave + '"><path d="(M([\\d.]+),[^"]+)" fill="([^"]+)"(?: stroke="([^"]+)")?').exec(svg);
  return m && { d: m[1], x0: m[2], fill: m[3], stroke: m[4] || null };
};
const x100 = (svg) => {
  const m = /<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)" y2="[\d.]+" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"\/>/.exec(svg);
  return m && m[1] === m[2] ? m[1] : null;
};
const desescapar = (s) => s.replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function textos(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>([^<]*)<\/text>/g)) {
    const anc = (/text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start';
    out.push({ x: Number(m[1]), y: Number(m[2]), tam: Number(m[3]), ancla: anc, peso: (/font-weight="(\d+)"/.exec(m[4]) || [])[1] || '400', t: desescapar(m[5]) });
  }
  return out;
}
const tipDe = (svg, clave) => desescapar(new RegExp('data-tip="([^"]+)" data-clave="' + clave + '"><rect').exec(svg)[1]);
// Lo que se LEE de un pedazo de HTML: el texto y los globitos (data-tip, title, aria-label).
const visibles = (html) => [...String(html || '').matchAll(/>([^<]+)</g)].map((m) => m[1])
  .concat([...String(html || '').matchAll(/(?:data-tip|title|aria-label)="([^"]*)"/g)].map((m) => m[1]))
  .map(desescapar).join('\n');

// ══ LAS CUATRO FÓRMULAS ══════════════════════════════════════════════════════════
// A lleva mucho de X, donde paga 20% más que B, y poco de Y, donde paga 20% menos. B, al revés.
const CANASTA = [
  R({ cliente: 'A', producto: 'X', cantidad: 90, precio: 120 }),
  R({ cliente: 'B', producto: 'X', cantidad: 10, precio: 100 }),
  R({ cliente: 'A', producto: 'Y', cantidad: 10, precio: 80 }),
  R({ cliente: 'B', producto: 'Y', cantidad: 90, precio: 100 }),
];

test('las cuatro fórmulas, a mano: lo que compró él 116, lo que compraron los demás 84, el punto medio 98,7 y todos juntos 98,0 (comoSeLee[3])', () => {
  const d = analizar(CANASTA);
  const a = por(d, 'A'), b = por(d, 'B');
  // Lo que compró él: 90 de X y 10 de Y, a su precio contra el de B: (120×90 + 80×10) / (100×90 + 100×10).
  cerca(a.P, 116);
  // Lo que compraron los demás: lo de B (10 de X y 90 de Y) a los dos precios: (120×10 + 80×90) / (100×10 + 100×90).
  cerca(a.L, 84);
  cerca(a.F, Math.sqrt(116 * 84));
  // Todos juntos: con dos clientes, el promedio geométrico de las diferencias celda por celda
  // (cada celda pesa 90×10/100 = 9 en las dos): √(1,2 × 0,8).
  cerca(a.R, 100 * Math.sqrt(0.96));
  cerca(b.P, 10000 / 84);
  cerca(b.L, 10000 / 116);
  cerca(b.F, 10000 / Math.sqrt(116 * 84));
  cerca(b.R, 100 / Math.sqrt(0.96));
  // «Lo que compró él» es el índice de la base: el mismo número que la matriz.
  cerca(a.P, A.comparables(A.armarContexto(CANASTA)).get('A').indice);
  // 116 contra 84: el resultado depende de qué compra.
  assert.equal(a.canasta, true);
  assert.equal(MOD.DIF_CANASTA, 5);
});

test('otro caso chico rehecho a mano: tres clientes, dos productos, uno que no lleva todo', () => {
  // Una semana. X: A 20 a 110, B 10 a 100, C 10 a 90. Y: A 10 a 80, B 30 a 100 (C no lleva Y).
  const f = [
    R({ cliente: 'A', producto: 'X', cantidad: 20, precio: 110 }), R({ cliente: 'B', producto: 'X', cantidad: 10, precio: 100 }),
    R({ cliente: 'C', producto: 'X', cantidad: 10, precio: 90 }), R({ cliente: 'A', producto: 'Y', cantidad: 10, precio: 80 }),
    R({ cliente: 'B', producto: 'Y', cantidad: 30, precio: 100 }),
  ];
  const d = analizar(f);
  const a = por(d, 'A'), b = por(d, 'B'), c = por(d, 'C');
  // A. En X los demás pagaron (10×100 + 10×90)/20 = 95; en Y, B solo: 100.
  //   Lo suyo: (20×110 + 10×80) / (20×95 + 10×100) = 3.000 / 2.900.
  //   Lo de otros (20 de X y 30 de Y): (110×20 + 80×30) / (95×20 + 100×30) = 4.600 / 4.900.
  cerca(a.P, 3000 / 2900 * 100);
  cerca(a.L, 4600 / 4900 * 100);
  cerca(a.F, Math.sqrt(3000 / 2900 * 4600 / 4900) * 100);
  cerca(a.brecha, 100);                                   // pagó 3.000 por lo que a los demás les costó 2.900
  // B. En X los demás: (20×110 + 10×90)/30 = 103,33; en Y, A solo: 80.
  //   Lo suyo: (10×100 + 30×100) / (10×103,33 + 30×80) = 4.000 / 3.433,33.
  //   Lo de otros (30 de X y 10 de Y): (100×30 + 100×10) / (103,33×30 + 80×10) = 4.000 / 3.900.
  cerca(b.P, 4000 / (10 * 3100 / 30 + 2400) * 100);
  cerca(b.L, 4000 / 3900 * 100);
  cerca(b.brecha, 4000 - (10 * 3100 / 30 + 2400));
  // C. Sólo X; los demás: (20×110 + 10×100)/30 = 106,67. Con un producto, las tres canastas dan igual.
  for (const k of ['P', 'L', 'F']) cerca(c[k], 900 / (10 * 3200 / 30) * 100);
  cerca(c.brecha, 900 - 10 * 3200 / 30);
  // Todos juntos (pesos por bultos). A y B coinciden en X y en Y: cada celda pesa qA·qB/(qA+qB),
  // X 20×10/30 = 6,67 e Y 10×30/40 = 7,5, y a_A − a_B = (6,67·ln 1,1 + 7,5·ln 0,8) / 14,17.
  // C sólo está en X: a_C − a_A = ln 90 − (20·ln 110 + 10·ln 100)/30 + (a_B − a_A)/3.
  // Cada uno contra los OTROS, pesados por sus bultos con precio (A 30, B 40, C 10).
  const hX = 20 * 10 / 30, hY = 10 * 30 / 40;
  const aA = 0, aB = -(hX * Math.log(1.1) + hY * Math.log(0.8)) / (hX + hY);
  const aC = Math.log(90) - (20 * Math.log(110) + 10 * Math.log(100)) / 30 + (aB - aA) / 3;
  cerca(a.R, 100 * Math.exp(aA - (40 * aB + 10 * aC) / 50));
  cerca(b.R, 100 * Math.exp(aB - (30 * aA + 10 * aC) / 40));
  cerca(c.R, 100 * Math.exp(aC - (30 * aA + 40 * aB) / 70));
  cerca(a.R, 97.0706, 1e-4);
  cerca(b.R, 111.5610, 1e-4);
  cerca(c.R, 82.9984, 1e-4);
});

test('la plata de cada fórmula: con «lo que compró él» es lo que pagó contra lo que habrían pagado los demás (comoSeLee[1])', () => {
  const ctx = A.armarContexto(CANASTA);
  const a = por(IND.analizar(ctx, OP()), 'A');
  // A pagó 120×90 + 80×10 = 11.600; al precio de B lo mismo valía 100×100 = 10.000.
  cerca(a.pagado, 11600);
  cerca(a.aRef, 10000);
  cerca(a.plata.P, 1600);
  // Las otras: la diferencia del índice aplicada a esos mismos 10.000. («Todos juntos» cierra a
  // 1e-9 en logaritmos: en pesos, unos centavos de millonésimo.)
  cerca(a.plata.L, -1600);
  cerca(a.plata.F, 10000 * (Math.sqrt(0.9744) - 1));
  cerca(a.plata.R, 10000 * (Math.sqrt(0.96) - 1), 1e-4);
  // La fórmula elegida manda en el índice y en la plata que se dibujan.
  for (const [f, k] of [['paasche', 'P'], ['laspeyres', 'L'], ['fisher', 'F'], ['cpd', 'R']]) {
    const x = por(IND.analizar(ctx, OP({ formula: f })), 'A');
    cerca(x.indice, a[k]);
    cerca(x.brecha, a.plata[k]);
  }
});

test('con otra fórmula la plata es estimada y la pantalla lo dice; con «lo que compró él», «pagó» (comoSeLee[1])', () => {
  const ctx = A.armarContexto(CANASTA);
  const conP = IND.dibujar(IND.analizar(ctx, OP()), { ancho: 900, op: OP() });
  assert.match(tipDe(conP.svg, 'A'), /\nPagó de más: \$ 1\.600\n/);
  assert.ok(!conP.kpis.some((k) => /estimad/.test(k.s)));
  for (const formula of ['laspeyres', 'fisher', 'cpd']) {
    const r = IND.dibujar(IND.analizar(ctx, OP({ formula })), { ancho: 900, op: OP({ formula }) });
    const t = MOD.FORMULAS.find((x) => x.v === formula).t;
    assert.match(tipDe(r.svg, 'A'), /\nDe (más|menos) \(estimado\): \$ [\d.]+\n/, formula);
    assert.ok(!/Pagó de/.test(tipDe(r.svg, 'A')), formula);
    // Toda ficha con plata dice que es estimada (con «lo que compraron los demás» nadie paga de
    // más en esta canasta: esa ficha dice «nadie pagó más» y no lleva plata que estimar).
    const conPlata = r.kpis.filter((x) => /^Plata de/.test(x.t) && x.v !== '$ 0');
    assert.ok(conPlata.length >= 1, formula);
    for (const k of conPlata) assert.ok(k.s.startsWith('estimada con «' + t + '»: '), k.t + ' con ' + formula);
    assert.ok(r.notas.some((n) => /\*\*La fuga:\*\*/.test(n) && n.includes('(estimado con «' + t + '»)')), formula);
    assert.match(r.tabla, /title="De más \(\+\) o de menos \(−\)[^"]*es una estimación/);
  }
});

test('elegir la canasta da vuelta la barra: con «lo que compró él» A paga más, con «lo que compraron los demás» paga menos', () => {
  const ctx = A.armarContexto(CANASTA);
  const conP = IND.dibujar(IND.analizar(ctx, OP()), { ancho: 900, op: OP() });
  const conL = IND.dibujar(IND.analizar(ctx, OP({ formula: 'laspeyres' })), { ancho: 900, op: OP({ formula: 'laspeyres' }) });
  // Con dos celdas no hay margen posible (poca base): las barras van huecas, con el color en el borde.
  assert.equal(barra(conP.svg, 'A').stroke, A.COLOR.mas);
  assert.equal(barra(conL.svg, 'A').stroke, A.COLOR.menos);
  assert.match(conL.svg, /\(Lo que compraron los demás\)<\/title>/);
});

test('depende de qué compra: si las dos canastas se separan 5 puntos o más, se dice (comoSeLee[3])', () => {
  const r = IND.dibujar(analizar(CANASTA), { ancho: 1100, op: OP() });
  // Las dos se separan; el que más es B: 10.000/84 = 119,0 contra 10.000/116 = 86,2.
  assert.ok(r.notas.some((n) => /Depende de qué compra:\*\* en 2 clientes/.test(n) && n.includes('B: 119,0 con lo suyo y 86,2 con lo de otros')));
  assert.match(r.tabla, /depende de qué compra/);
  assert.match(r.svg, /Entre lo suyo y lo de otros hay 32,0 puntos: paga distinto según el producto/);
  // «Cómo se lee» dice los mismos puntos que usa la cuenta.
  assert.ok(IND.comoSeLee[3].includes(MOD.DIF_CANASTA + ' puntos o más'));
  // Si las dos canastas dan parecido, también se dice: el orden no depende de qué compra.
  const parejo = IND.dibujar(analizar(semanas('A', 6, 110)), { ancho: 900, op: OP() });
  assert.ok(parejo.notas.some((n) => /Con lo suyo o con lo de otros da parecido/.test(n)));
});

// ══ TODOS JUNTOS (LA REGRESIÓN) ══════════════════════════════════════════════════
test('todos juntos conecta a los que nunca coincidieron: A y B, a través de C (comoSeLee[4])', () => {
  // A paga 110 donde C paga 100 (semana 1); B paga 90 donde C paga 100 (semana 2). A y B nunca
  // compraron lo mismo en la misma semana.
  const CADENA = [
    R({ cliente: 'A', producto: 'X', fecha: sem(0), precio: 110 }),
    R({ cliente: 'C', producto: 'X', fecha: sem(0), precio: 100 }),
    R({ cliente: 'C', producto: 'Y', fecha: sem(1), precio: 100 }),
    R({ cliente: 'B', producto: 'Y', fecha: sem(1), precio: 90 }),
  ];
  const ctx = A.armarContexto(CADENA);
  const comp = A.comparables(ctx);
  const celdasA = new Set(comp.get('A').celdas.map((c) => c.key));
  assert.ok(comp.get('B').celdas.every((c) => !celdasA.has(c.key)), 'A y B no comparten ninguna celda');
  // La regresión los pone en la misma escala: A paga 1,1 / 0,9 = 22% más que B.
  const reg = MOD.regresionCPD([
    { c: 'A', g: 'X', y: Math.log(110), w: 10 }, { c: 'C', g: 'X', y: Math.log(100), w: 10 },
    { c: 'C', g: 'Y', y: Math.log(100), w: 10 }, { c: 'B', g: 'Y', y: Math.log(90), w: 10 },
  ]);
  cerca(reg.a.get('A') - reg.a.get('B'), Math.log(110 / 90), 1e-9);
  assert.equal(reg.grupos, 1);
  const d = IND.analizar(ctx, OP({ formula: 'cpd' }));
  // Lo suyo compara a A sólo con C (110) y a B sólo con C (90)...
  cerca(por(d, 'A').P, 110);
  cerca(por(d, 'B').P, 90);
  // ...todos juntos, con TODOS los demás sin él, pesados por bultos (B 10, C 20):
  // 100·exp(ln 1,1 − (10·ln 0,9 + 20·0) / 30) = 110 × 0,9^(−1/3).
  cerca(por(d, 'A').R, 110 * Math.pow(0.9, -1 / 3));
  cerca(por(d, 'B').R, 90 * Math.pow(1.1, -1 / 3));
  cerca(por(d, 'C').R, 100 / Math.sqrt(0.99));
  cerca(por(d, 'A').indice, por(d, 'A').R);
});

test('todos juntos pesa cada celda por sus bultos', () => {
  // En X, A lleva 30 bultos a 110 contra 10 de B a 100; en Y, 10 a 90 contra 10 a 100. Con dos
  // clientes, cada celda pesa qA·qB / (qA + qB): X 7,5 e Y 5. Sin pesar, las dos valdrían igual
  // y A daría 99,5 (paga menos); pesando, 101,5 (paga más, porque lo caro es donde lleva más).
  const d = analizar([
    R({ cliente: 'A', producto: 'X', cantidad: 30, precio: 110 }), R({ cliente: 'B', producto: 'X', cantidad: 10, precio: 100 }),
    R({ cliente: 'A', producto: 'Y', cantidad: 10, precio: 90 }), R({ cliente: 'B', producto: 'Y', cantidad: 10, precio: 100 }),
  ], {}, { formula: 'cpd' });
  cerca(por(d, 'A').R, 100 * Math.exp((7.5 * Math.log(1.1) + 5 * Math.log(0.9)) / 12.5));
  cerca(por(d, 'B').R, 100 * Math.exp(-(7.5 * Math.log(1.1) + 5 * Math.log(0.9)) / 12.5));
});

test('todos juntos cierra: sin ruido encuentra los niveles exactos; con ruido cumple las ecuaciones normales', () => {
  const rnd = A.sorteador(12345);
  const verdad = { M: 0, A: 0.08, B: -0.05, C: 0.12, D: -0.1, E: 0.02 };
  const limpio = [], sucio = [];
  for (let g = 0; g < 30; g++) {
    const bg = Math.log(20000 + 1000 * g);
    for (const [c, t] of Object.entries(verdad)) {
      if (c !== 'M' && rnd() < 0.45) continue;   // M está en todas: todo queda conectado
      const w = 1 + Math.floor(rnd() * 60);
      limpio.push({ c, g: 'g' + g, y: bg + t, w });
      sucio.push({ c, g: 'g' + g, y: bg + t + (rnd() - 0.5) * 0.1, w });
    }
  }
  const r = MOD.regresionCPD(limpio);
  assert.equal(r.convergio, true);
  assert.ok(r.vueltas <= MOD.CPD_VUELTAS);
  for (const c of Object.keys(verdad)) cerca(r.a.get(c) - r.a.get('M'), verdad[c], 1e-7);
  // Con ruido: los residuos ponderados suman cero en cada cliente y en cada celda (es la
  // solución de cuadrados mínimos ponderados, no una aproximación).
  const q = MOD.regresionCPD(sucio);
  assert.equal(q.convergio, true);
  const sumaC = new Map(), sumaG = new Map();
  for (const o of sucio) {
    const e = o.w * (o.y - q.a.get(o.c) - q.b.get(o.g));
    sumaC.set(o.c, (sumaC.get(o.c) || 0) + e);
    sumaG.set(o.g, (sumaG.get(o.g) || 0) + e);
  }
  for (const v of [...sumaC.values(), ...sumaG.values()]) assert.ok(Math.abs(v) < 1e-6, 'residuo ' + v);
  // Con una sola vuelta no llega: lo dice.
  const corta = MOD.regresionCPD(sucio, { maxVueltas: 1 });
  assert.equal(corta.convergio, false);
  assert.equal(corta.vueltas, 1);
  assert.equal(MOD.CPD_TOL, 1e-9);
  assert.equal(MOD.CPD_VUELTAS, 500);
});

test('todos juntos: los que nunca se cruzan forman grupos aparte, se miden en el suyo y se avisa', () => {
  const SUELTOS = [
    R({ cliente: 'A', producto: 'X', precio: 110 }), R({ cliente: 'B', producto: 'X', precio: 100 }),
    R({ cliente: 'C', producto: 'Y', precio: 95 }), R({ cliente: 'D', producto: 'Y', precio: 100 }),
  ];
  const d = analizar(SUELTOS, {}, { formula: 'cpd' });
  assert.equal(d.cpd.grupos, 2);
  cerca(por(d, 'A').R, 110);
  cerca(por(d, 'C').R, 95);
  assert.notEqual(por(d, 'A').grupo, por(d, 'C').grupo);
  const r = IND.dibujar(d, { ancho: 800, op: OP({ formula: 'cpd' }) });
  assert.ok(r.avisos.some((a) => /2 grupos de clientes que nunca coinciden/.test(a)));
  // Con otra fórmula no hace falta el aviso: no se usa la regresión.
  assert.ok(!IND.dibujar(analizar(SUELTOS), { ancho: 800, op: OP() }).avisos.some((a) => /grupos/.test(a)));
  // Si la cuenta no cerrara, también se avisa.
  const r2 = IND.dibujar({ ...d, cpd: { ...d.cpd, grupos: 1, convergio: false } }, { ancho: 800, op: OP({ formula: 'cpd' }) });
  assert.ok(r2.avisos.some((a) => /no terminó de cerrar/.test(a)));
});

// ══ EL MARGEN ════════════════════════════════════════════════════════════════════
test('el margen: el de «lo que compró él» es EXACTAMENTE el de la base; los otros, del mismo método y los mismos sorteos (comoSeLee[2])', () => {
  // A paga 108, 109 y 110 contra OTRO (100) en su producto, doce semanas. B salta entre 70 y 130
  // contra OTRO en otro producto: no está en la referencia de A, pero sí agranda la casualidad
  // de la cartera (el piso).
  const filas = semanas('A', 12, (i) => 108 + (i % 3));
  for (let i = 0; i < 12; i++) {
    filas.push(R({ cliente: 'B', producto: 'OTRA', fecha: sem(i), precio: [80, 125, 95, 130, 70, 110][i % 6], remito: 'B' + i }));
    filas.push(R({ cliente: 'OTRO', producto: 'OTRA', fecha: sem(i), precio: 100, remito: 'OB' + i }));
  }
  const ctx = A.armarContexto(filas);
  const comp = A.comparables(ctx);
  const d = IND.analizar(ctx, OP());
  const a = por(d, 'A'), b = por(d, 'B');
  // Lo que se muestra es el margen de la base tal cual (el de la matriz).
  assert.deepEqual(a.margenes.P, comp.get('A').ic);
  // El sorteo propio de la herramienta lo reproduce IDÉNTICO: semanas enteras, la misma
  // semilla, el mismo piso de la cartera. Así se sabe que las otras tres salen del mismo método.
  const enOrden = [...comp.values()].filter((o) => o.indice != null).map((o) => por(d, o.clave).celdas);
  const sigma = { P: comp.dispersion, L: MOD.sigmaCartera(enOrden, 'L'), R: MOD.sigmaCartera(enOrden, 'R') };
  const mio = MOD.margenesJuntos(a.celdas, { semilla: A.hashTexto('A'), sigma, refR: a.refR });
  assert.deepEqual(mio.P, comp.get('A').ic);
  assert.equal(mio.P.porVentanas, true, 'con 12 semanas se sortean semanas enteras');
  assert.deepEqual({ L: mio.L, F: mio.F, R: mio.R }, { L: a.margenes.L, F: a.margenes.F, R: a.margenes.R });
  // La cartera se mide como la mide la base (dispersion()).
  cerca(MOD.sigmaCartera(enOrden, 'P').celdas, comp.dispersion.celdas, 1e-12);
  cerca(MOD.sigmaCartera(enOrden, 'P').ventanas, comp.dispersion.ventanas, 1e-12);
  // «Lo que compraron los demás» es margenIndice() de la base con la canasta de los demás.
  const lasp = A.margenIndice(a.celdas.map((c) => ({ ventana: c.ventana, imp: c.precio * c.qOtros, aRef: c.ref * c.qOtros })),
    { semilla: A.hashTexto('A'), sigma: sigma.L });
  assert.deepEqual(a.margenes.L, lasp);
  // Lo mismo para TODOS, también para los que saltan tanto solos que el piso no los alcanza
  // (B): ahí manda el sorteo, y sus cortes son los del nivel de la base.
  for (const m of d.medidos) {
    const mm = MOD.margenesJuntos(m.celdas, { semilla: A.hashTexto(m.clave), sigma, refR: m.refR });
    assert.deepEqual(mm.P, comp.get(m.clave).ic, m.clave);
    assert.deepEqual(m.margenes.L, A.margenIndice(m.celdas.map((c) => ({ ventana: c.ventana, imp: c.precio * c.qOtros, aRef: c.ref * c.qOtros })),
      { semilla: A.hashTexto(m.clave), sigma: sigma.L }), m.clave);
  }
  // Con el piso solo, el margen sería parejo en logaritmos alrededor del índice; en B, abajo
  // manda el sorteo (sale más ancho que el piso), así que sus cortes también quedan clavados.
  const parejo = (ic, I) => Math.abs(Math.log(ic.hi / I) + Math.log(ic.lo / I)) < 1e-9;
  assert.ok(!parejo(b.margenes.P, b.P) && !parejo(b.margenes.L, b.L), 'en B manda el sorteo');
  assert.ok(parejo(a.margenes.P, a.P), 'en A manda el piso');
  // Al nivel de la base (NIVEL_MARGEN), en las cuatro.
  for (const k of ['P', 'L', 'F', 'R']) assert.equal(a.margenes[k].nivel, A.NIVEL_MARGEN);
  // A paga más todas las semanas: las cuatro fórmulas dan firme.
  for (const k of ['P', 'L', 'F', 'R']) assert.ok(a.margenes[k].lo > 100, k + ' no es firme');
  assert.equal(a.solido, true);
  // B una semana arriba y otra abajo: puede ser casualidad.
  assert.ok(b.ic.lo < 100 && b.ic.hi > 100);
  assert.equal(b.solido, false);
  // Hueco = lo mismo que la base (o.solido), para todos.
  for (const m of d.medidos) assert.equal(m.solido, comp.get(m.clave).solido, m.clave);
  // Repetible: el mismo dato, el mismo margen.
  assert.deepEqual(por(IND.analizar(A.armarContexto(filas), OP()), 'A').margenes, a.margenes);
  // En el dibujo: A con barra llena, B hueca; y la rayita del margen, sólo si se pide.
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.equal(barra(r.svg, 'A').fill, A.COLOR.mas);
  assert.equal(barra(r.svg, 'A').stroke, null);
  assert.equal(barra(r.svg, 'B').fill, '#fff');
  assert.equal((r.svg.match(/class="cpr-ic"/g) || []).length, d.mostrados.filter((m) => m.ic).length);
  assert.ok(r.leyenda.some((l) => l.t === 'Margen de error (' + NIVEL + ')' && l.linea === true));
  const sin = IND.dibujar(d, { ancho: 900, op: OP({ margen: 'no' }) });
  assert.equal((sin.svg.match(/class="cpr-ic"/g) || []).length, 0);
  assert.ok(!sin.leyenda.some((l) => /Margen/.test(l.t)));
  assert.ok(r.leyenda.some((l) => l.hueco && /no decidir con él todavía/.test(l.t)));
  // «Cómo se lee» dice el nivel de la base con palabras («19 de cada 20 veces»), no «90%».
  assert.ok(IND.comoSeLee[2].includes('(' + NIVEL + ': acierta ' + A.nivelTxt() + ')'));
  assert.match(IND.dibujar(d, { ancho: 1400, op: OP() }).tabla, new RegExp('>Margen ' + NIVEL + '<'));
});

test('el margen nunca es más angosto que la casualidad de la cartera, en las cuatro fórmulas (el piso de la base)', () => {
  // A paga 110 en X y en Y todas las semanas; B y C se turnan 95 y 105 (lo de los demás, para A,
  // da 100 justo). El sorteo solo no ve ninguna variación en A, pero B y C saltan: el margen de
  // A no puede quedar en «110 a 110».
  const f = [];
  for (let w = 0; w < 6; w++) {
    const pb = w % 2 ? 105 : 95, pc = w % 2 ? 95 : 105;
    f.push(R({ cliente: 'A', producto: 'X', fecha: sem(w), cantidad: 30, precio: 110, remito: 'a' + w }));
    f.push(R({ cliente: 'A', producto: 'Y', fecha: sem(w), cantidad: 10, precio: 110, remito: 'a' + w }));
    for (const [cl, p] of [['B', pb], ['C', pc]]) {
      f.push(R({ cliente: cl, producto: 'X', fecha: sem(w), cantidad: 10, precio: p, remito: cl + w }));
      f.push(R({ cliente: cl, producto: 'Y', fecha: sem(w), cantidad: 10, precio: p, remito: cl + w }));
    }
  }
  const ctx = A.armarContexto(f);
  const comp = A.comparables(ctx);
  const d = IND.analizar(ctx, OP());
  const a = por(d, 'A');
  for (const k of ['P', 'L', 'F']) cerca(a[k], 110, 1e-9);
  const enOrden = [...comp.values()].filter((o) => o.indice != null).map((o) => por(d, o.clave).celdas);
  // El piso, con las piezas de la base: I·exp(±z·σ/√n), σ = el de A completado con el de la
  // cartera (sigmaModerada), n = la base efectiva de sus semanas ((Σa)²/Σa²).
  const piso = (u, sPool) => {
    const n = A.sumar(u, (x) => x.aRef) ** 2 / A.sumar(u, (x) => x.aRef ** 2);
    return A.zDe(A.NIVEL_MARGEN) * A.sigmaModerada(u, sPool) / Math.sqrt(n);
  };
  const hP = piso(A.porVentana(a.celdas), comp.dispersion.ventanas);
  const sL = A.dispersion(enOrden.map((cs) => cs.map((c) => ({ ventana: c.ventana, imp: c.precio * c.qOtros, aRef: c.ref * c.qOtros }))));
  const hL = piso(A.porVentana(a.celdas.map((c) => ({ ventana: c.ventana, imp: c.precio * c.qOtros, aRef: c.ref * c.qOtros }))), sL.ventanas);
  assert.ok(hP > 0.02 && hL > 0.02 && Math.abs(hP - hL) > 0.003, 'los dos pisos existen y son distintos: ' + hP + ' / ' + hL);
  for (const [k, h] of [['P', hP], ['L', hL], ['F', (hP + hL) / 2]]) {
    assert.equal(a.margenes[k].piso, true, k);
    assert.equal(a.margenes[k].porVentanas, true, k);
    cerca(a.margenes[k].lo, 110 * Math.exp(-h), 1e-9);
    cerca(a.margenes[k].hi, 110 * Math.exp(h), 1e-9);
  }
  // Todos juntos: lo mismo con su cuenta (el promedio de d = log p − b de cada semana, pesado por bultos).
  const semR = (cs) => {
    const m = new Map();
    for (const c of cs) { const x = m.get(c.ventana) || { w: 0, wd: 0 }; x.w += c.qP; x.wd += c.qP * c.d; m.set(c.ventana, x); }
    return [...m.values()].map((x) => ({ imp: x.w * Math.exp(x.wd / x.w), aRef: x.w }));
  };
  const sR = A.dispersion(enOrden.map(semR)).celdas;
  const hR = piso(semR(a.celdas), sR);
  assert.ok(hR > 0);
  assert.ok(a.margenes.R.lo <= a.R * Math.exp(-hR) + 1e-9 && a.margenes.R.hi >= a.R * Math.exp(hR) - 1e-9, 'el de todos juntos respeta su piso');
  assert.equal(a.margenes.R.piso, true);
  // Y A, que paga 10% más todas las semanas con base suficiente, es firme en las cuatro.
  for (const k of ['P', 'L', 'F', 'R']) assert.ok(a.margenes[k].lo > 100, k);
});

test('provisorio: con más de la mitad sin precio la barra va hueca aunque el margen sea firme, y se dice (comoSeLee[2])', () => {
  // A paga 120 contra 100, doce semanas: firme. Pero se llevó además 130 bultos sin precio:
  // 120 con precio de 250, el 48%.
  const filas = semanas('A', 12, 120).concat([R({ cliente: 'A', fecha: sem(0), cantidad: 130, precio: 0, total: 0, remito: 'SIN' })]);
  const ctx = A.armarContexto(filas);
  const d = IND.analizar(ctx, OP());
  const a = por(d, 'A');
  assert.equal(a.firme, true);
  assert.equal(a.provisorio, true);
  assert.equal(a.solido, false);
  assert.equal(A.comparables(ctx).get('A').solido, false, 'la misma regla que la base');
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.equal(barra(r.svg, 'A').fill, '#fff');
  assert.equal(barra(r.svg, 'A').stroke, A.COLOR.mas);
  assert.match(tipDe(r.svg, 'A'), /⚠ Provisorio: 52% de sus bultos todavía no tiene precio/);
  assert.match(r.tabla, /Provisorio: falta precio/);
  assert.ok(r.notas.some((n) => n.startsWith('**Provisorios:** 1 cliente tiene más de la mitad de lo suyo todavía sin precio')));
  // Lo firme no cuenta al provisorio.
  assert.ok(d.mas > 0);
  assert.equal(d.masFirme, 0);
  // Sin esos bultos sin precio, el mismo A es firme y lleno.
  const lleno = analizar(semanas('A', 12, 120));
  assert.equal(por(lleno, 'A').solido, true);
  cerca(lleno.masFirme, lleno.mas);
});

// ══ LA PLATA ═════════════════════════════════════════════════════════════════════
test('la plata de menos (la fuga) y la de más, contra los demás sin él (comoSeLee[0] y [5])', () => {
  // A lleva 1.000 bultos a 90 y B y C 10 cada uno a 100. Sin A en su propio promedio, A paga 90:
  // el grande no se esconde.
  const d = analizar([R({ cliente: 'A', cantidad: 1000, precio: 90 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 100 })]);
  cerca(por(d, 'A').indice, 90);
  // Si A pagara como los demás: 1.000 × (100 − 90) = 10.000 más.
  cerca(d.menos, 10000);
  // B y C pagan 100 contra (90×1.000 + 100×10) / 1.010 de los demás.
  cerca(d.mas, 2 * (1000 - 10 * 91000 / 1010));
  assert.equal(d.nMenos, 1);
  assert.equal(d.nMas, 2);
  // Con una semana sola ninguna diferencia es firme, y se dice.
  assert.equal(d.menosFirme, 0);
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.equal(k['Plata de menos'].v, '$ 10 mil');
  assert.equal(k['Plata de menos'].tono, 'menos');
  assert.match(k['Plata de menos'].s, /^si los que pagan menos pagaran como los demás: \$ 10\.000 más/);
  assert.match(k['Plata de menos'].s, /ninguna diferencia firme todavía/);
  assert.equal(k['Plata de más'].v, '$ 198');
  assert.equal(k['Plata de más'].tono, 'mas');
  assert.match(k['Plata de más'].s, /^2 clientes pagaron más que los demás por lo mismo/);
  // Con uno solo, en singular.
  assert.match(IND.dibujar(analizar(semanas('A', 6, 110)), { ancho: 900, op: OP() }).kpis.find((x) => x.t === 'Plata de más').s,
    /^1 cliente pagó más que los demás por lo mismo/);
  assert.ok(r.notas.some((n) => /\*\*La fuga:\*\*/.test(n) && /pueden ser casualidad/.test(n)));
  // En las notas que se parten en renglones, la plata no se separa de su signo ni de su número
  // (una unión invisible entre «−» y «$», y un espacio que no corta entre «$» y la cifra).
  const UNION = String.fromCharCode(0x2060), DURO = String.fromCharCode(160);
  assert.ok(r.notas.includes('**Los que más pagan de menos:** A (−' + UNION + '$' + DURO + '10' + DURO + 'mil, índice 90,0, poca base).'),
    r.notas.find((n) => /pagan de menos/.test(n)));
  assert.ok(r.notas.some((n) => n.includes('(+' + UNION + '$' + DURO)));
  // 97 = se le cobra el 97% de lo que pagan los demás (la realización de precio).
  cerca(por(analizar([R({ cliente: 'A', precio: 97 }), R({ cliente: 'B', precio: 100 })]), 'A').indice, 97);
});

test('la fuga firme: lo que cae entero abajo de 100 con base se cuenta aparte (comoSeLee[5])', () => {
  // A paga 90, 91 y 92 (cuatro veces cada uno) donde OTRO paga 100, 10 bultos por semana.
  const d = analizar(semanas('A', 12, (i) => 90 + (i % 3)));
  // Lo que dejó: (10 + 9 + 8) × 4 semanas × 10 bultos.
  cerca(d.menos, 1080);
  cerca(d.menosFirme, 1080);
  cerca(d.mas, 1080, 1e-6);
  cerca(d.masFirme, 1080, 1e-6);
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.match(r.kpis.find((x) => x.t === 'Plata de menos').s, /firme: \$ 1\.080/);
  assert.ok(r.notas.some((n) => /De eso, \$ 1\.080 son diferencias firmes/.test(n)));
});

test('la dispersión: el que paga caro contra el que paga barato, sin el 10% de cada punta, a mano', () => {
  // Once clientes que pagan 90, 92, ... 110 por su producto y un MERCADO que paga 100 en todos
  // (su índice da 100 justo). Ordenados: 90 92 94 96 98 100 100 102 104 106 108 110.
  const d = analizar(contraMercado([90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110]));
  cerca(por(d, 'MERCADO').indice, 100);
  cerca(por(d, 'C03').indice, 96);
  assert.equal(d.dispersion.n, 12);
  assert.equal(d.dispersion.soloConBase, true);
  assert.equal(MOD.PUNTA, 0.1);
  // El de arriba (dejando afuera el 10% más caro): 106 + 0,9 × (108 − 106) = 107,8.
  // El de abajo (dejando afuera el 10% más barato): 92 + 0,1 × (94 − 92) = 92,2.
  cerca(d.dispersion.arriba, 107.8);
  cerca(d.dispersion.abajo, 92.2);
  cerca(d.dispersion.razon, 107.8 / 92.2);
  const k = IND.dibujar(d, { ancho: 900, op: OP() }).kpis.find((x) => x.t === 'Dispersión');
  assert.equal(k.v, '17%');
  assert.match(k.s, /sin el 10% de cada punta \(1,17 veces, entre 12 clientes con base\)/);
  // Los provisorios (más de la mitad sin precio) no cuentan como «con base»: dos más que se
  // comparan entre ellos, uno pagando el doble y otro la mitad, con casi todo sin precio, no la mueven.
  const prov = [];
  for (let w = 0; w < 3; w++) {
    prov.push(R({ cliente: 'PROV1', producto: 'PZ', fecha: sem(w), precio: 200, remito: 'p1-' + w }));
    prov.push(R({ cliente: 'PROV2', producto: 'PZ', fecha: sem(w), precio: 100, remito: 'p2-' + w }));
  }
  for (const cl of ['PROV1', 'PROV2']) prov.push(R({ cliente: cl, producto: 'PZ', fecha: sem(0), cantidad: 40, precio: 0, total: 0, remito: cl + '-sin' }));
  const dp = analizar(contraMercado([90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110]).concat(prov));
  for (const cl of ['PROV1', 'PROV2']) assert.ok(por(dp, cl).provisorio && !por(dp, cl).pocaBase, cl);
  cerca(por(dp, 'PROV1').indice, 200);
  assert.equal(dp.provisorios, 2);
  assert.equal(dp.dispersion.n, 12);
  cerca(dp.dispersion.arriba, 107.8);
  cerca(dp.dispersion.abajo, 92.2);
  // Con menos de cinco clientes no se inventa.
  assert.equal(analizar(CANASTA).dispersion, null);
  assert.equal(IND.dibujar(analizar(CANASTA), { ancho: 900, op: OP() }).kpis.find((x) => x.t === 'Dispersión').v, '—');
});

// ══ QUIÉNES ENTRAN EN EL GRÁFICO ═════════════════════════════════════════════════
// Treinta clientes que pagan 70, 72, ... 128 (cada uno 30 bultos) y MERCADO, que lleva de todo.
const TREINTA = contraMercado(Array.from({ length: 30 }, (_, i) => 70 + 2 * i));

test('entran los de más plata en juego, los elegidos siempre, y el gráfico dice cuántos quedaron afuera (comoSeLee[6])', () => {
  // C15 paga 100 justo: su plata en juego es 0, y entra igual porque está elegido.
  const ctx = A.armarContexto(TREINTA, { seguidos: ['C15'] });
  const d = IND.analizar(ctx, OP());
  assert.equal(d.medidos.length, 31);
  assert.equal(d.mostrados.length, 25);
  assert.ok(d.mostrados.some((m) => m.clave === 'C15'));
  // Afuera quedan los seis de menos plata en juego: los que pagan 94, 96, 98, 102, 104 y 106.
  assert.deepEqual(d.medidos.filter((m) => !d.mostrados.includes(m)).map((m) => m.clave).sort(),
    ['C12', 'C13', 'C14', 'C16', 'C17', 'C18']);
  assert.equal(d.ocultos, 6);
  const r = IND.dibujar(d, { ancho: 1000, op: OP() });
  assert.ok(textos(r.svg).some((t) => /^Y 6 clientes más en la tabla \(los de menos plata en juego\)/.test(t.t)));
  // El elegido va con el nombre en negrita; los demás, no.
  assert.equal(textos(r.svg).find((t) => t.t === 'C15').peso, '700');
  assert.equal(textos(r.svg).find((t) => t.t === 'C00').peso, '400');
  // La tabla los tiene a TODOS: los 25 del gráfico y los 6 que no entraron.
  for (const m of d.medidos) assert.ok(r.tabla.includes('data-clave="' + m.clave + '"'), 'falta ' + m.clave + ' en la tabla');
  assert.match(r.kpis[0].s, /25 en el gráfico y 6 más en la tabla/);
  // Con «Todos» entran los 31 y no se recorta nada.
  const todos = IND.analizar(ctx, OP({ cuantos: 'todos' }));
  assert.equal(todos.mostrados.length, 31);
  assert.ok(!/más en la tabla/.test(IND.dibujar(todos, { ancho: 1000, op: OP({ cuantos: 'todos' }) }).svg));
  // Ordenado por índice: el que más paga arriba.
  assert.deepEqual(d.mostrados.map((m) => m.indice), d.mostrados.map((m) => m.indice).slice().sort((x, y) => y - x));
  assert.equal(d.mostrados[0].clave, 'C29');
  assert.equal(d.medidos[0].puesto, 1);
});

test('«más de la mitad de las barras son huecas» habla de las barras que se ven, no de los que quedaron en la tabla', () => {
  // 25 clientes grandes y firmes (cada uno con su producto, 3 semanas, contra MERCADO) y 30
  // chiquitos de una sola vez (poca base, poca plata en juego): de 56 medidos, 30 son huecos,
  // pero en el gráfico (25) entran los grandes.
  const f = [];
  for (let i = 0; i < 25; i++) {
    const p = i < 12 ? 80 + i : 108 + i;
    for (let w = 0; w < 3; w++) {
      f.push(R({ cliente: 'G' + String(i).padStart(2, '0'), producto: 'P' + i, fecha: sem(w), precio: p, remito: 'g' + i + '-' + w }));
      f.push(R({ cliente: 'MERCADO', producto: 'P' + i, fecha: sem(w), precio: 100, remito: 'm' + i + '-' + w }));
    }
  }
  for (let i = 0; i < 30; i++) {
    f.push(R({ cliente: 'CH' + String(i).padStart(2, '0'), producto: 'Q' + i, cantidad: 2, precio: 101, remito: 'ch' + i }));
    f.push(R({ cliente: 'MERCADO', producto: 'Q' + i, cantidad: 2, precio: 100, remito: 'mq' + i }));
  }
  const d = analizar(f);
  assert.equal(d.medidos.length, 56);
  assert.equal(d.medidos.filter((m) => !m.solido).length, 30);
  assert.equal(d.mostrados.length, 25);
  assert.ok(d.mostrados.every((m) => m.solido));
  const HUECAS = /Más de la mitad de las barras son \*\*huecas\*\*/;
  assert.ok(!IND.dibujar(d, { ancho: 1000, op: OP() }).avisos.some((a) => HUECAS.test(a)), 'las 25 barras son llenas');
  // Con «Todos» las 56 están en el gráfico, 30 huecas: ahora sí.
  const todos = analizar(f, {}, { cuantos: 'todos' });
  assert.ok(IND.dibujar(todos, { ancho: 1000, op: OP({ cuantos: 'todos' }) }).avisos.some((a) => HUECAS.test(a)));
});

test('el orden: por índice, por plata o por volumen valorizado; por volumen entran los que más llevan, con lo sin precio (comoSeLee[6])', () => {
  const porPlata = analizar(TREINTA, {}, { orden: 'plata' });
  assert.deepEqual(porPlata.mostrados.map((m) => m.brecha), porPlata.mostrados.map((m) => m.brecha).slice().sort((x, y) => y - x));
  // MERCADO pagó 90.000 por lo que a precio de los demás valía 30 × (70 + 72 + ... + 128) = 89.100.
  assert.equal(porPlata.mostrados[0].clave, 'MERCADO');
  cerca(porPlata.mostrados[0].brecha, 900);
  // Por volumen: cada uno lleva 5 + i bultos por semana de SU producto (a 96 o 104), MERCADO 10
  // de cada uno a 100. Cada bulto vale lo que se pagó por lo mismo esa semana entre todos:
  // (q·p + 10×100) / (q + 10). C00 lleva además 1.000 bultos sin precio, que valen lo mismo.
  const f = contraMercado(Array.from({ length: 30 }, (_, i) => (i % 2 ? 104 : 96)), { q: (i) => 5 + i });
  f.push(R({ cliente: 'C00', producto: 'P0', fecha: sem(0), cantidad: 1000, precio: 0, total: 0, remito: 'SIN' }));
  const v = analizar(f, {}, { orden: 'volumen' });
  assert.equal(v.mostrados[0].clave, 'C00', 'lo sin precio cuenta en el volumen');
  assert.equal(v.mostrados[0].q, 1015);
  cerca(v.mostrados[0].vv, 1015 * (5 * 96 + 1000) / 15);
  let vvMercado = 0;
  for (let i = 0; i < 30; i++) vvMercado += 3 * 10 * ((5 + i) * (i % 2 ? 104 : 96) + 1000) / (5 + i + 10);
  assert.equal(v.mostrados[1].clave, 'MERCADO');
  cerca(v.mostrados[1].vv, vvMercado);
  assert.deepEqual(v.mostrados.map((m) => m.vv), v.mostrados.map((m) => m.vv).slice().sort((x, y) => y - x));
  assert.deepEqual(v.medidos.filter((m) => !v.mostrados.includes(m)).map((m) => m.clave).sort(), ['C01', 'C02', 'C03', 'C04', 'C05', 'C06']);
  const r = IND.dibujar(v, { ancho: 900, op: OP({ orden: 'volumen' }) });
  assert.ok(textos(r.svg).some((t) => /los de menos volumen/.test(t.t)));
  assert.match(tipDe(r.svg, 'C00'), /\nVolumen valorizado: \$ 100\.147\n/);
});

test('el volumen es el valorizado: 100 bultos baratos pesan menos que 20 caros (regla del volumen)', () => {
  // BARATO lleva 100 bultos de P a 10; CARO, 20 de Q a 100; MERCADO, 10 de cada uno al mismo precio.
  // En bultos: BARATO 100, CARO 20, MERCADO 20. Valorizado: CARO 2.000, MERCADO 1.100, BARATO 1.000.
  const f = [];
  for (let w = 0; w < 3; w++) {
    f.push(R({ cliente: 'BARATO', producto: 'P', fecha: sem(w), cantidad: 100, precio: 10, remito: 'b' + w }));
    f.push(R({ cliente: 'CARO', producto: 'Q', fecha: sem(w), cantidad: 20, precio: 100, remito: 'c' + w }));
    f.push(R({ cliente: 'MERCADO', producto: 'P', fecha: sem(w), cantidad: 10, precio: 10, remito: 'm' + w }));
    f.push(R({ cliente: 'MERCADO', producto: 'Q', fecha: sem(w), cantidad: 10, precio: 100, remito: 'm' + w }));
  }
  const v = analizar(f, {}, { orden: 'volumen' });
  assert.deepEqual(v.medidos.map((m) => m.clave), ['CARO', 'MERCADO', 'BARATO']);
  cerca(por(v, 'CARO').vv, 3 * 2000);
  cerca(por(v, 'BARATO').vv, 3 * 1000);
  // Con dos lugares entran los dos más grandes en plata, no en bultos.
  assert.deepEqual(analizar(f, {}, { orden: 'volumen', cuantos: '2' }).mostrados.map((m) => m.clave), ['CARO', 'MERCADO']);
});

// ══ LO SIN PRECIO Y LO QUE NO SE PUEDE COMPARAR ═══════════════════════════════════
test('lo sin precio todavía cuenta en el volumen y nunca en el precio (comoSeLee[7])', () => {
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'A', remito: 'R2', cantidad: 90, precio: 0, total: 0 }),
    R({ cliente: 'B', precio: 100 }), R({ cliente: 'CONSIG', cantidad: 50, precio: 0, total: 0 })];
  const d = analizar(filas);
  const a = por(d, 'A');
  assert.equal(a.q, 100);
  assert.equal(a.qP, 10);
  assert.equal(a.qSin, 90);
  for (const k of ['P', 'L', 'F', 'R']) cerca(a[k], 110);
  cerca(a.brecha, 100);
  const consig = d.afuera.find((x) => x.clave === 'CONSIG');
  assert.equal(consig.motivo, 'todo sin precio todavía');
  const r = IND.dibujar(d, { ancho: 1100, op: OP() });
  assert.ok(r.notas.some((n) => n.includes('Los 140 bultos sin precio todavía cuentan en el volumen y no en el precio')));
  assert.match(r.tabla, /Fuera del ranking: todo sin precio todavía/);
  assert.match(r.tabla, /50 b\. remitidos/);
  // Con la tabla más angosta no hay columna de base: los bultos van con el motivo.
  for (const ancho of [360, 720]) {
    assert.match(IND.dibujar(d, { ancho, op: OP() }).tabla, /Fuera del ranking: todo sin precio todavía \(50 b\. remitidos\)/);
  }
  // Por volumen, lo que no se puede valorizar (un producto que nadie tiene con precio) no suma,
  // y se avisa (en singular o en plural).
  const sinValor = (q) => {
    const dz = analizar(filas.concat([R({ cliente: 'A', producto: 'Z', remito: 'RZ', cantidad: q, precio: 0, total: 0 })]), {}, { orden: 'volumen' });
    return IND.dibujar(dz, { ancho: 900, op: OP({ orden: 'volumen' }) }).avisos;
  };
  assert.ok(sinValor(7).includes('**7 bultos** no se pudieron valorizar (de ese producto no hay ningún precio en lo que se está mirando): no cuentan en el volumen.'), sinValor(7).join(' | '));
  assert.ok(sinValor(1).includes('**1 bulto** no se pudo valorizar (de ese producto no hay ningún precio en lo que se está mirando): no cuenta en el volumen.'), sinValor(1).join(' | '));
});

test('el mismo producto en otra caja no se compara; la misma caja escrita distinto, sí (comoSeLee[0])', () => {
  const otraCaja = analizar([R({ cliente: 'A', precio: 120, envase: 'CAJA 5 KG.' }), R({ cliente: 'B', precio: 100, envase: 'CAJA 10 KG' })]);
  assert.equal(otraCaja.medidos.length, 0);
  assert.deepEqual(otraCaja.afuera.map((x) => x.motivo), ['nadie más llevó lo mismo la misma semana', 'nadie más llevó lo mismo la misma semana']);
  const mismaCaja = analizar([R({ cliente: 'A', precio: 120, envase: 'CAJA 5 KG.' }), R({ cliente: 'B', precio: 100, envase: 'CAJA CARTON 5KG' })]);
  cerca(por(mismaCaja, 'A').indice, 120);
  cerca(por(mismaCaja, 'A').L, 120);
  // «Todos juntos» tampoco las mezcla: A paga 20% más que B en la caja de 5 kg y 20% más que C
  // en la de 10. B y C nunca coinciden; en la escala común quedan iguales, y cada uno se mide
  // contra los demás pesados por sus bultos (A, que está en las dos cajas, pesa el doble que C):
  // 100 × 1,2^(−2/3) = 88,55.
  const dos = analizar([
    R({ cliente: 'A', precio: 120, envase: 'CAJA 5 KG.' }), R({ cliente: 'B', precio: 100, envase: 'CAJA 5 KG.' }),
    R({ cliente: 'A', precio: 240, envase: 'CAJA 10 KG' }), R({ cliente: 'C', precio: 200, envase: 'CAJA 10 KG' })]);
  cerca(por(dos, 'A').R, 120);
  cerca(por(dos, 'B').R, 100 * 1.2 ** (-2 / 3));
  cerca(por(dos, 'C').R, 100 * 1.2 ** (-2 / 3));
});

test('el momento lo elige la pantalla: la misma semana compara lo que el mismo día no', () => {
  // Lunes 2/11 y domingo 8/11 son la misma semana, pero no el mismo día.
  const filas = [R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-08', precio: 100 })];
  cerca(por(analizar(filas), 'A').indice, 120);
  const dia = analizar(filas, { momento: 'dia' });
  assert.equal(dia.medidos.length, 0);
  assert.equal(dia.afuera.find((x) => x.clave === 'A').motivo, 'nadie más llevó lo mismo el mismo día');
});

test('comparar por mes o por período: el aviso lo pone el catálogo, una sola vez, y la herramienta no lo repite', async () => {
  const CAT = await catalogo();
  const filas = semanas('A', 6, 110);
  for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
    const r = CAT.correrHerramienta('indice', filas, { momento }, { ancho: 900 });
    for (const [m, txt] of Object.entries(CAT.AVISO_MOMENTO)) {
      assert.equal(r.avisos.filter((a) => a === txt).length, m === momento ? 1 : 0, momento + ' / ' + m);
    }
    const propio = IND.dibujar(IND.analizar(A.armarContexto(filas, { momento }), OP()), { ancho: 900, op: OP() }).avisos;
    assert.ok(!propio.some((a) => /todo el período junto|el mismo mes\*\*|semanas distintas|principio y el pico/.test(a)), momento);
  }
  assert.equal(IND.avisaMomento, undefined);
});

test('el globito dice cómo se comparó: productos-día, productos-semana, productos-mes', () => {
  for (const [momento, u] of [['dia', '6 productos-día'], ['semana', '6 productos-semana'], ['mes', '2 productos-mes'], ['periodo', '1 producto']]) {
    const r = IND.dibujar(analizar(semanas('A', 6, 110), { momento }), { ancho: 900, op: OP() });
    assert.match(tipDe(r.svg, 'A'), new RegExp('\\nComparado: 60 bultos en ' + u + ' \\('), momento);
  }
});

test('contra «los elegidos»: se comparan entre ellos y se dice cuántos quedaron sin medir', () => {
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 50 })];
  const d = analizar(filas, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.deepEqual(d.medidos.map((m) => m.clave).sort(), ['A', 'B']);
  cerca(por(d, 'A').indice, 110);
  assert.equal(d.noElegidos, 1);
  assert.ok(!d.afuera.some((x) => x.clave === 'C'), 'el no elegido no va como «afuera» con un motivo falso');
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.ok(r.notas.includes('**Sólo los elegidos:** se comparan entre ellos; el otro cliente no entra en la cuenta (para medirlo, elegí «Contra: todos los demás clientes»).'), r.notas.join(' | '));
  assert.match(r.kpis[0].s, /1 no elegido, sin medir/);
  // Con dos afuera, en plural.
  const d2 = analizar(filas.concat([R({ cliente: 'D', precio: 70 })]), { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.ok(IND.dibujar(d2, { ancho: 900, op: OP() }).notas.some((n) => n.includes('; los otros 2 clientes no entran en la cuenta (para medirlos,')));
  // Sin ningún elegido, la pantalla lo dice (no «no hay remitos»).
  const nadie = IND.dibujar(analizar(filas, { base: 'elegidos', seguidos: [] }), { ancho: 900, op: OP() });
  assert.equal(nadie.vacio.titulo, 'No hay clientes elegidos para comparar');
  assert.ok(!/No hay remitos/.test(nadie.vacio.texto));
  assert.match(nadie.kpis[0].s, /^3 no elegidos, sin medir$/);
});

test('el motivo de los que quedan afuera es LA razón: con los elegidos, con los demás sin precio, con «al menos N»', () => {
  // A y B elegidos; A lleva X, B lleva Y; C (no elegido) lleva X. Contra los elegidos, A no tiene
  // con quién: «ningún otro elegido» (decir «nadie más» sería falso: C llevó lo mismo).
  const f = [R({ cliente: 'A', producto: 'X', precio: 110 }), R({ cliente: 'B', producto: 'Y', precio: 100 }), R({ cliente: 'C', producto: 'X', precio: 100 })];
  const el = analizar(f, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.equal(el.afuera.find((x) => x.clave === 'A').motivo, 'ningún otro elegido llevó lo mismo la misma semana');
  cerca(por(analizar(f, { seguidos: ['A', 'B'] }), 'A').indice, 110, 1e-9);
  // Los demás lo llevaron, pero sin precio todavía.
  const sinP = analizar([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 0, total: 0 })]);
  assert.equal(sinP.afuera.find((x) => x.clave === 'A').motivo, 'los demás que llevaron lo mismo la misma semana todavía no tienen precio');
  assert.equal(sinP.afuera.find((x) => x.clave === 'B').motivo, 'todo sin precio todavía');
  // Pidiendo al menos dos más con precio.
  const dos = analizar([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 })], { minOtros: 2 });
  assert.equal(dos.afuera.find((x) => x.clave === 'A').motivo, 'nunca hubo 2 clientes más con precio en lo mismo la misma semana');
  // Por mes, el motivo dice «el mismo mes».
  const mes = analizar([R({ cliente: 'A', producto: 'X', precio: 110 }), R({ cliente: 'B', producto: 'Y', precio: 100 })], { momento: 'mes' });
  assert.equal(mes.afuera.find((x) => x.clave === 'A').motivo, 'nadie más llevó lo mismo el mismo mes');
});

test('un elegido que no se puede ubicar se avisa con su motivo', () => {
  const d = analizar([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'ROMERO', cantidad: 40, precio: 0, total: 0 })], { seguidos: ['ROMERO'] });
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.ok(r.avisos.includes('No se puede ubicar un cliente elegido: ROMERO (todo sin precio todavía). Está en la tabla.'), r.avisos.join(' | '));
  // Con dos, en plural.
  const d2 = analizar([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'ROMERO', cantidad: 40, precio: 0, total: 0 }), R({ cliente: 'AGRO', producto: 'OTRA', precio: 90 })], { seguidos: ['ROMERO', 'AGRO'] });
  const r2 = IND.dibujar(d2, { ancho: 900, op: OP() });
  assert.ok(r2.avisos.some((x) => /^No se pueden ubicar 2 clientes elegidos: .*ROMERO \(todo sin precio todavía\).*AGRO \(nadie más llevó lo mismo la misma semana\).*\. Están en la tabla\.$/.test(x)
    || /^No se pueden ubicar 2 clientes elegidos: .*AGRO \(nadie más llevó lo mismo la misma semana\).*ROMERO \(todo sin precio todavía\).*\. Están en la tabla\.$/.test(x)), r2.avisos.join(' | '));
});

test('casos borde: sin datos, un solo cliente, todo sin precio', () => {
  const vacio = analizar([]);
  assert.equal(vacio.medidos.length, 0);
  const rv = IND.dibujar(vacio, { ancho: 900, op: OP() });
  assert.ok(rv.vacio && /No hay clientes/.test(rv.vacio.titulo));
  assert.match(rv.vacio.texto, /No hay remitos/);
  assert.equal(rv.svg, '');
  // Un solo cliente: no tiene con quién compararse, pero no desaparece.
  const uno = analizar([R({ cliente: 'SOLO', precio: 100 })]);
  assert.equal(uno.medidos.length, 0);
  const r1 = IND.dibujar(uno, { ancho: 900, op: OP() });
  assert.ok(r1.vacio);
  assert.match(r1.vacio.texto, /^Hay 1 cliente con remitos, pero no se puede comparar: en la tabla está con su motivo\./);
  assert.match(r1.tabla, /data-clave="SOLO"/);
  assert.match(r1.tabla, /nadie más llevó lo mismo la misma semana/);
  assert.equal(r1.kpis[0].v, '0');
  assert.equal(r1.kpis[0].s, '1 no se puede comparar (en la tabla)');
  // Todo sin precio: los dos van a la tabla con su motivo.
  const sin = analizar([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })]);
  assert.deepEqual(sin.afuera.map((x) => x.motivo), ['todo sin precio todavía', 'todo sin precio todavía']);
  assert.ok(IND.dibujar(sin, { ancho: 900, op: OP() }).vacio);
  // Un precio que parece error de carga no es «sin precio»: se dice qué es.
  const raro = analizar([R({ cliente: 'A', precio: 1000 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 105 })]);
  assert.equal(raro.afuera.find((x) => x.clave === 'A').motivo, 'sus precios parecen errores de carga');
});

// ══ EL DIBUJO ════════════════════════════════════════════════════════════════════
test('cada barra sale de 100: a la derecha verde azulado si paga más, a la izquierda roja si paga menos (comoSeLee[0])', () => {
  const filas = semanas('MAS', 6, 112).concat(semanas('MENOS', 6, 88).filter((r) => r.cliente === 'MENOS'));
  const d = analizar(filas);
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  const x = x100(r.svg);
  assert.ok(x, 'la línea del 100 está, cortada 6/4');
  assert.match(r.svg, />Los demás = 100</);
  const mas = barra(r.svg, 'MAS'), menos = barra(r.svg, 'MENOS');
  assert.equal(mas.x0, x, 'la barra del que paga más arranca en el 100');
  assert.equal(menos.x0, x, 'la del que paga menos, también');
  assert.equal(mas.fill, A.COLOR.mas);
  assert.equal(menos.fill, A.COLOR.menos);
  // Hacia la derecha y hacia la izquierda: el otro extremo de cada barra.
  const fin = (b) => Number(/H([\d.]+)/.exec(b.d)[1]);
  assert.ok(fin(mas) > Number(x) && fin(menos) < Number(x));
  // Arriba, «◀ paga menos · Los demás = 100 · paga más ▶», cada flecha de su lado de la línea.
  const t = textos(r.svg);
  const hMenos = t.find((z) => z.t === '◀ paga menos'), hMas = t.find((z) => z.t === 'paga más ▶');
  assert.ok(hMenos && hMenos.ancla === 'end' && hMenos.x < Number(x), 'la flecha de «paga menos», a la izquierda del 100');
  assert.ok(hMas && hMas.ancla === 'start' && hMas.x > Number(x), 'la de «paga más», a la derecha');
  // A la derecha de cada fila, el índice y la plata (comoSeLee[1]); en tinta, nunca del color de la barra.
  const m = por(d, 'MAS');
  assert.ok(t.some((z) => z.t === A.fmtIndice(m.indice)));
  assert.ok(t.some((z) => z.t === '+' + A.fmtPlataCorta(m.brecha)));
  assert.ok(t.some((z) => z.t === '−' + A.fmtPlataCorta(-por(d, 'MENOS').brecha)));
  for (const c of r.svg.matchAll(/<text [^>]*fill="([^"]+)"/g)) assert.ok([A.COLOR.tinta, A.COLOR.tinta2].includes(c[1]), 'texto en ' + c[1]);
  // Un clic en la barra (o en la fila) abre la ficha: data-clave y data-tip en cada marca (comoSeLee[7]).
  assert.match(r.svg, /<g class="cpr-m" data-tip="[^"]+" data-clave="MAS"><path/);
  assert.match(r.svg, /<g class="cpr-m" data-tip="[^"]+" data-clave="MAS"><rect x="0"/);
  assert.match(r.tabla, /<a class="cpr-at-cli" data-clave="MAS"/);
  // Barras de hasta 24 px con la punta redondeada (la base recta, en el 100).
  assert.match(mas.d, /Q/);
});

test('el globito trae las cuatro fórmulas, el margen, la plata y el puesto', () => {
  const r = IND.dibujar(analizar(CANASTA), { ancho: 900, op: OP() });
  const tip = tipDe(r.svg, 'A');
  assert.match(tip, /^A\n/);
  assert.match(tip, /Precio comparable: 116,0 \(\+16,0% contra los demás\)/);
  assert.match(tip, /\nFórmula: Lo que compró él \(su compra, a su precio y al de los demás\)\n/);
  assert.match(tip, /\nLo suyo 116,0 · Lo de otros 84,0 · Punto medio 98,7 · Todos juntos 98,0\n/);
  assert.match(tip, /Pagó de más: \$ 1\.600/);
  assert.match(tip, /Puesto 2 de 2 por índice/);
  // Con margen, el globito lo trae (la pieza de la base: «Margen de error: entre X y Y»).
  const conMargen = IND.dibujar(analizar(semanas('A', 12, (i) => 108 + (i % 3))), { ancho: 900, op: OP() });
  assert.match(tipDe(conMargen.svg, 'A'), /\nMargen de error: entre [\d,]+ y [\d,]+\n/);
});

test('el dibujo no deja pasar nada de lo que trae el Excel: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const f = [];
  for (let i = 0; i < 4; i++) {
    f.push(R({ cliente: malo, clave: 'MALO', fecha: sem(i), cantidad: 30, precio: 120, remito: 'm' + i }));
    f.push(R({ cliente: 'B', fecha: sem(i), cantidad: 30, precio: 100, remito: 'b' + i, producto: '<b>P"&\'</b>', envase: '<i>CAJA</i> 5 KG' }));
    f.push(R({ cliente: malo, clave: 'MALO', fecha: sem(i), cantidad: 30, precio: 90, remito: 'm' + i, producto: '<b>P"&\'</b>', envase: '<i>CAJA</i> 5 KG' }));
  }
  f.push(R({ cliente: malo + ' 2', clave: 'MALO2', cantidad: 5, precio: 0, total: 0, remito: 'x' }));
  for (const ancho of [360, 800, 1200]) {
    const d = analizar(f, { seguidos: ['MALO', 'MALO2'] });
    const r = IND.dibujar(d, { ancho, op: OP() });
    for (const txt of [r.svg, r.tabla]) {
      // Hoy el producto y el envase no salen en esta herramienta; si mañana salen, que sea como texto.
      assert.ok(!txt.includes('<img') && !txt.includes('<b>P') && !txt.includes('<i>CAJA'), 'se coló una etiqueta a ' + ancho);
      assert.ok(txt.includes('&lt;img'), 'el nombre está, escrito como texto');
    }
    // En el globito (data-tip) y en los atributos, las comillas también van escapadas.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(!/title="[^"]*"[^ >]/.test(r.tabla.replace(/title="[^"]*"/g, 'title=""')));
    // Las notas y los avisos son texto (el panel los escapa): llevan el nombre tal cual, sin HTML armado.
    const sueltos = r.notas.concat(r.avisos).join('\n');
    assert.ok(sueltos.includes(malo));
    assert.ok(!/&lt;|&amp;|&quot;/.test(sueltos), 'escapado dos veces');
    assert.ok(!/<(?!img src=x onerror=alert\(1\)> ")/.test(sueltos.split(malo).join('')));
  }
});

test('el ancho: de 320 a 1800 px nada se sale del dibujo (también con nombres larguísimos), y a 360 la tabla deja lo esencial', () => {
  const ctx = A.armarContexto(TREINTA, { seguidos: ['C15'] });
  // Diez que pagan parecido y dos muy abajo: la línea del 100 queda contra el borde derecho,
  // y su nombre se tiene que correr para no pisar el encabezado «Índice».
  const contraElBorde = [];
  for (let i = 0; i < 12; i++) {
    for (let w = 0; w < 3; w++) {
      contraElBorde.push(R({ cliente: 'K' + String(i).padStart(2, '0'), fecha: sem(w), precio: i < 2 ? 60 : 100 + (i % 3), remito: 'k' + i + '-' + w }));
    }
  }
  const ctxBorde = A.armarContexto(contraElBorde);
  // Nombres larguísimos, en mayúsculas anchas, y con lo que puede traer un Excel. El primero, elegido (negrita).
  const LARGOS = ['MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM', 'DISTRIBUIDORA FRUTIHORTÍCOLA DEL GRAN BUENOS AIRES SOCIEDAD ANÓNIMA COMERCIAL',
    '<img src=x onerror=alert(1)> "&\' WWWWWWWWWWWWWWWWWWWW', 'COMEX FRUTICOLA S.A.'];
  const largos = [];
  LARGOS.forEach((nombre, i) => {
    for (let w = 0; w < 4; w++) largos.push(R({ cliente: nombre, clave: 'L' + i, fecha: sem(w), precio: 85 + 9 * i, remito: 'l' + i + w }));
  });
  for (let w = 0; w < 4; w++) largos.push(R({ cliente: 'OTRO', fecha: sem(w), precio: 100, remito: 'o' + w }));
  const ctxLargos = A.armarContexto(largos, { seguidos: ['L0'] });
  const anchos = [100, 320, 360, 480, 560, 720, 1000, 1400, 1800, 5000];
  for (const [c, ancho] of anchos.flatMap((a) => [[ctx, a], [ctxBorde, a], [ctxLargos, a]])) {
    const r = IND.dibujar(IND.analizar(c, OP()), { ancho, op: OP() });
    const W = Math.max(320, Math.min(1800, ancho));
    assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '"'));
    for (const t of textos(r.svg)) {
      // La negrita (700) es un poco más ancha que la semibold con que mide la base.
      const w = A.anchoTexto(t.t, t.tam) * (t.peso === '700' ? 1.05 : 1);
      const izq = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
      assert.ok(izq >= -1 && izq + w <= W + 1, '«' + t.t + '» se sale a ' + ancho + ' px (' + izq.toFixed(0) + ' a ' + (izq + w).toFixed(0) + ')');
      assert.ok(t.y > 0 && t.y <= r.alto, '«' + t.t + '» se sale por arriba o por abajo');
    }
    for (const m of r.svg.matchAll(/ x[12]?="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= -2 && Number(m[1]) <= W + 2, 'una marca se sale: ' + m[0]);
    // El título del eje entra entero: el largo si hay lugar, y si no uno más corto (nunca con «…»).
    const tit = textos(r.svg).find((t) => /^Índice.*\(100 = /.test(t.t));
    assert.ok(tit && !tit.t.endsWith('…'), 'el título del eje se corta a ' + ancho + ' px: ' + (tit && tit.t));
    if (W >= 1000) assert.equal(tit.t, 'Índice de precio comparable (100 = lo que pagan los demás por lo mismo)');
    // Arriba de las filas, el nombre de la línea del 100, las flechas y los encabezados de
    // las columnas no se pisan entre ellos (los anchos, estimados con un 12% de más).
    const ts = textos(r.svg);
    const yCab = ts.find((t) => t.t === 'Índice').y;
    const caja = (t) => { const w = A.anchoTexto(t.t, t.tam) * 1.12; const i = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x; return [i, i + w]; };
    const arriba = ts.filter((t) => t.y <= yCab);
    assert.ok(arriba.some((t) => t.t === 'Los demás = 100'), 'el nombre de la línea del 100 está arriba a ' + ancho);
    for (let i = 0; i < arriba.length; i++) {
      for (let j = i + 1; j < arriba.length; j++) {
        if (Math.abs(arriba[i].y - arriba[j].y) > 8) continue;
        const [a0, a1] = caja(arriba[i]), [b0, b1] = caja(arriba[j]);
        assert.ok(a1 <= b0 || b1 <= a0, '«' + arriba[i].t + '» pisa a «' + arriba[j].t + '» a ' + ancho + ' px');
      }
    }
    // En cada fila, el nombre no se mete en la zona de las barras.
    const x0Barras = Math.min(...[...r.svg.matchAll(/<path d="M([\d.]+),[\d.]+H([\d.]+)/g)].flatMap((m) => [Number(m[1]), Number(m[2])]));
    for (const t of ts.filter((z) => z.ancla === 'end' && z.y > yCab && z.tam <= 11 && /^[^+−\d]/.test(z.t))) {
      if (t.x < x0Barras) assert.ok(t.x <= x0Barras, 'un nombre pisa las barras: ' + t.t);
    }
    // Las barras nunca pasan de 24 px de alto.
    for (const m of r.svg.matchAll(/<path d="M[\d.]+,([\d.]+)H[^"]*V([\d.]+)/g)) assert.ok(Number(m[2]) - Number(m[1]) <= 24);
  }
  // Los nombres larguísimos se cortan con «…» y se leen enteros en el globito.
  const rl = IND.dibujar(IND.analizar(ctxLargos, OP()), { ancho: 360, op: OP() });
  for (const [i, nombre] of LARGOS.entries()) {
    const corto = textos(rl.svg).find((t) => t.ancla === 'end' && nombre.startsWith(t.t.replace(/…$/, '')) && t.t.length > 1);
    assert.ok(corto, 'el nombre de ' + nombre + ' está');
    if (A.anchoTexto(nombre, 10.5) > 84) assert.ok(corto.t.endsWith('…'), 'se corta con «…»: ' + corto.t);
    assert.ok(tipDe(rl.svg, 'L' + i).startsWith(nombre + '\n'), 'entero en el globito');
  }
  // La tabla: a cada ancho, las columnas que entran; lo demás, en el globito del índice.
  // («Confianza» trae guiones invisibles para partirse; se sacan para leerla.)
  const G = String.fromCharCode(173);
  const sinGuiones = (s) => s.split(G).join('');
  for (const ancho of [360, 720, 1400]) {
    const crudo = IND.dibujar(IND.analizar(ctx, OP()), { ancho, op: OP() }).tabla;
    assert.ok(crudo.includes('>Con' + G + 'fian' + G + 'za<'), '«Confianza» se puede partir a ' + ancho);
    assert.ok(!new RegExp('title="[^"]*' + G).test(crudo), 'un globito con guion invisible a ' + ancho);
    // Lo largo parte renglón con la pieza de la base (partir), no con un span propio.
    assert.ok(!/<span style="white-space:normal">/.test(crudo));
    assert.match(crudo, /<td style="text-align:left;white-space:normal;overflow-wrap:anywhere">(Firme|Puede ser casualidad|Poca base)/);
  }
  const tablaA = (ancho) => sinGuiones(IND.dibujar(IND.analizar(ctx, OP()), { ancho, op: OP() }).tabla);
  const cols = (t) => [...t.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
  const angosta = tablaA(360);
  assert.deepEqual(cols(angosta), ['#', 'Cliente', 'Índice', 'Plata', 'Confianza']);
  assert.match(angosta, new RegExp('title="Lo que compró él\\. Lo suyo [\\d,]+ · Lo de otros [\\d,]+ · Punto medio [\\d,]+ · Todos juntos [\\d,]+ · Margen de error \\(' + NIVEL + '\\): [\\d,]+ a [\\d,]+ · Base: [\\d.]+ bultos"'));
  const media = tablaA(720);
  assert.deepEqual(cols(media), ['#', 'Cliente', 'Índice', 'Lo suyo', 'Lo de otros', 'Punto medio', 'Todos juntos', 'Plata', 'Confianza']);
  assert.match(media, new RegExp('title="Lo que compró él\\. [^"]*Margen de error \\(' + NIVEL + '\\): [\\d,]+ a [\\d,]+ · Base: [\\d.]+ bultos"'));
  const ancha = tablaA(1400);
  assert.deepEqual(cols(ancha), ['#', 'Cliente', 'Índice', 'Lo suyo', 'Lo de otros', 'Punto medio', 'Todos juntos', 'Margen ' + NIVEL,
    'De más / de menos', 'Base comparable', 'Confianza']);
  // Los anchos de las columnas suman 100% en los tres casos.
  for (const t of [angosta, media, ancha]) {
    cerca([...t.matchAll(/<col style="width:([\d.]+)%"/g)].reduce((a, m) => a + Number(m[1]), 0), 100);
  }
  // Y cada fila tiene tantas celdas como columnas.
  for (const t of [angosta, media, ancha]) {
    const n = cols(t).length;
    for (const fila of t.split('<tbody>')[1].split('</tr>').slice(0, -1)) assert.equal((fila.match(/<td /g) || []).length, n);
  }
});

test('sin jerga en pantalla y sin «90%»: ni en el catálogo, ni en el dibujo, ni en la tabla, ni en los textos', async () => {
  const JERGA = /Paasche|Laspeyres|Fisher|regresi[oó]n|percentil|bootstrap|\bceldas?\b|outlier|\bIC\b|efectos fijos|\bCPD\b|leave-one-out/i;
  const NOVENTA = /margen[^\n·:]{0,30}\b90\b|9 de cada 10/i;
  const mirar = (txt, donde) => {
    assert.ok(!JERGA.test(txt), 'jerga en ' + donde + ': «' + (txt.match(JERGA) || [])[0] + '»');
    assert.ok(!NOVENTA.test(txt), '«90» en el margen, en ' + donde);
  };
  const CAT = await catalogo();
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'indice');
  mirar([h.titulo, h.corto, h.pregunta, h.origen, ...h.comoSeLee, ...h.controles.flatMap((c) => [c.t, ...c.opciones.map((o) => o.t)])].join('\n'), 'el catálogo');
  // Datos que prenden casi todos los textos: canastas que se separan, grupos que no se cruzan,
  // sin precio, un precio raro, un provisorio, un elegido que no se puede ubicar.
  const datos = TREINTA.concat(CANASTA, [
    R({ cliente: 'S1', producto: 'Z', precio: 110 }), R({ cliente: 'S2', producto: 'Z', precio: 100 }),
    R({ cliente: 'CONSIG', cantidad: 50, precio: 0, total: 0 }), R({ cliente: 'ROMERO', producto: 'W', cantidad: 5, precio: 100 }),
  ], semanas('PROV', 4, 120).filter((r) => r.cliente === 'PROV'), [R({ cliente: 'PROV', fecha: sem(0), cantidad: 60, precio: 0, total: 0 })]);
  for (const formula of ['paasche', 'laspeyres', 'fisher', 'cpd']) {
    for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
      for (const base of ['todos', 'elegidos']) {
        for (const ancho of [360, 720, 1400]) {
          const r = CAT.correrHerramienta('indice', datos, { formula, momento, base, seguidos: ['C15', 'ROMERO', 'A', 'B'], orden: 'volumen' }, { ancho });
          mirar([visibles(r.svg), visibles(r.tabla), ...r.notas, ...r.avisos, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]),
            ...r.leyenda.map((l) => l.t), r.vacio ? r.vacio.titulo + '\n' + r.vacio.texto : ''].join('\n'), formula + '/' + momento + '/' + base + '/' + ancho);
        }
      }
    }
  }
  // Los avisos de «todos juntos» (grupos sueltos, cuenta que no cierra).
  const d = analizar(datos, {}, { formula: 'cpd' });
  const r = IND.dibujar({ ...d, cpd: { ...d.cpd, grupos: 3, convergio: false } }, { ancho: 900, op: OP({ formula: 'cpd' }) });
  assert.equal(r.avisos.filter((a) => /Todos juntos/.test(a)).length, 2);
  mirar(r.avisos.join('\n'), 'los avisos de todos juntos');
});

// ══ LA HERRAMIENTA EN EL CATÁLOGO ════════════════════════════════════════════════
test('la herramienta: lo que el panel necesita para armarla, y sus valores por defecto', async () => {
  assert.equal(IND.id, 'indice');
  assert.equal(IND.grupo, 'precio');
  assert.equal(IND.orden, 4);
  assert.equal('pendiente' in IND, false);
  assert.deepEqual(IND.usa, ['momento', 'base']);
  const c = Object.fromEntries(IND.controles.map((x) => [x.id, x]));
  assert.deepEqual(c.formula.opciones.map((o) => o.v), ['paasche', 'laspeyres', 'fisher', 'cpd']);
  assert.deepEqual(c.formula.opciones.map((o) => o.t), ['Lo que compró él', 'Lo que compraron los demás', 'Punto medio de las dos', 'Todos juntos']);
  assert.deepEqual(c.orden.opciones.map((o) => o.v), ['indice', 'plata', 'volumen']);
  assert.deepEqual(c.cuantos.opciones.map((o) => o.v), ['25', '50', 'todos']);
  assert.deepEqual(c.margen.opciones.map((o) => o.v), ['si', 'no']);
  const defs = Object.fromEntries(IND.controles.map((x) => [x.id, x.def]));
  assert.deepEqual(defs, OP());
  const CAT = await catalogo();
  assert.deepEqual(CAT.opcionesDe(IND, { formula: '<script>', cuantos: '7', orden: 'plata' }), OP({ orden: 'plata' }));
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'indice');
  assert.equal(h.pendiente, false);
  assert.ok(h.comoSeLee.length >= 6);
  // De punta a punta, como la corre la ruta.
  const r = CAT.correrHerramienta('indice', CANASTA, { formula: 'fisher' }, { ancho: 700 });
  assert.equal(r.op.formula, 'fisher');
  assert.match(r.svg, /^<svg /);
  assert.equal(r.kpis.length, 4);
});

test('analizar es pura y repetible: no toca los renglones ni lo que calculó la base', () => {
  const ctx = A.armarContexto(TREINTA, { seguidos: ['C15'] });
  const filas0 = JSON.stringify(ctx.filas);
  const comp0 = JSON.stringify([...A.comparables(ctx)]);
  const d1 = IND.analizar(ctx, OP({ formula: 'cpd' }));
  const d2 = IND.analizar(ctx, OP({ formula: 'cpd' }));
  assert.deepEqual(d1, d2);
  assert.equal(JSON.stringify(ctx.filas), filas0);
  assert.equal(JSON.stringify([...A.comparables(ctx)]), comp0);
  // Ni reloj ni azar: «hoy» y los sorteos salen de los datos.
  const src = fs.readFileSync(path.join(RAIZ, 'src/servicios/sg_precios_h_indice.js'), 'utf8');
  assert.ok(!/Date\.now|Math\.random|new Date\(\s*\)/.test(src));
});

// ══ CON CLUSTERS (V1166) ═════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «AGRUPAR LOS CLIENTES EN DISTINTOS CLUSTERS... CADA CLIENTE PUEDE ESTAR EN
// MÁS DE UN CLUSTER... COMPARAR CLIENTES DENTRO DE UN CLUSTER O COMPARAR CLUSTERS ENTRE SÍ».
// A paga 120, B 100, C 80 y D 100: 10 bultos cada uno, lo mismo, la misma semana.
const CUATRO = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }),
  R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
const conClusters = (clusters, opc = {}) => ({ unidad: 'clusters', clusters, ...opc });

test('con clusters, cada barra es un cluster contra los clientes de afuera, y «todos juntos» se arma con los clientes', async () => {
  // Cluster 1 = «Súper» = {A, B}; C y D van a «Sin cluster».
  //   Lo que compró él: Súper pagó 2.200 por 20 bultos; los de afuera (C y D) pagan 1.800/20 = 90 →
  //     2.200 / 1.800 = 122,2, $ 400 de más. Sin cluster: 1.800 / (20 × 110) = 81,8, $ 400 de menos.
  //   Lo que compraron los demás: los de afuera llevaron 20 bultos → 110 × 20 / (90 × 20) = 122,2.
  //   Todos juntos, con los CLIENTES: un solo producto-semana, así que cada cliente vale su log
  //     precio menos el del producto. Súper pagó 110 el bulto; los de afuera, en promedio de los
  //     logaritmos, √(80 × 100) = 89,44 → 110 / 89,44 = 122,98. Sin cluster: 90 / √(120 × 100) =
  //     90 / 109,54 = 82,16. (Con la regresión de los clusters sería 110 / 90 = 122,2: daría lo
  //     mismo que «lo que compró él» porque cada cluster sería un solo precio.)
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }];
  const d = analizar(CUATRO, conClusters(clusters));
  assert.deepEqual(d.medidos.map((m) => m.clave), ['cl:1', 'cl:sin']);
  const s = por(d, 'cl:1'), sin = por(d, 'cl:sin');
  assert.equal(s.nombre, 'Súper');
  assert.equal(sin.nombre, 'Sin cluster');
  cerca(s.P, 2200 / 1800 * 100);
  cerca(s.L, 110 * 20 / (90 * 20) * 100);
  cerca(s.R, 110 / Math.sqrt(80 * 100) * 100);
  cerca(sin.R, 90 / Math.sqrt(120 * 100) * 100);
  cerca(s.brecha, 400);
  cerca(sin.brecha, -400);
  assert.equal(s.nClientes, 2);
  // Con clusters, de oficio están todos elegidos: ninguno va en negrita ni entra «por elegido».
  assert.equal(s.seguido, false);
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.equal(r.kpis[0].t, 'Clusters medidos');
  assert.match(r.kpis[1].s, /^1 cluster pagó más que los demás por lo mismo$/);
  assert.match(tipDe(r.svg, 'cl:1'), /^Súper\nCluster de 2 clientes con remitos\n20 bultos remitidos/);
  assert.match(r.tabla, />Cluster</);
  assert.ok(r.svg.includes('Ranking de precio comparable de 2 clusters'));
  // Por el catálogo: declara que sabe comparar clusters.
  const CAT = await catalogo();
  assert.deepEqual(CAT.herramienta('indice').unidades, ['clientes', 'clusters']);
  const res = CAT.correrHerramienta('indice', CUATRO, { unidad: 'clusters' }, { clusters });
  assert.equal(res.sinClusters, undefined);
  assert.match(res.svg, /data-clave="cl:1"/);
});

test('dos clusters que comparten un cliente: ninguno contra sí mismo, cada renglón cuenta una vez, y la plata del compartido se avisa', () => {
  // Cluster 1 = {A, B}, cluster 2 = {B, C}; D no está en ninguno.
  //   cl:1 → los de afuera C y D: 90 → 122,2. Lo de los demás: 20 bultos (C y D), no 30 (B no
  //          entra por estar también en el 2). Todos juntos: 110 / √(80 × 100) = 122,98.
  //   cl:2 → B + C = 1.800 por 20 → 90 el bulto; los de afuera A y D: 110 → 81,8. Todos juntos:
  //          90 / √(120 × 100) = 82,16.
  //   Sin cluster (D) → los de afuera A, B y C: 100 → 100. Todos juntos: 100 / ∛(120·100·80) = 101,37.
  // Los bultos comparados son 40 (los cuatro clientes, B una vez), no 50.
  const d = analizar(CUATRO, conClusters([{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }]));
  const uno = por(d, 'cl:1'), dos = por(d, 'cl:2'), sin = por(d, 'cl:sin');
  cerca(uno.P, 2200 / 1800 * 100);
  assert.equal(uno.celdas[0].qOtros, 20, 'lo de los demás: C y D, sin B');
  assert.equal(uno.celdas[0].nOtros, 2);
  cerca(uno.R, 110 / Math.sqrt(80 * 100) * 100);
  cerca(dos.P, 1800 / 2200 * 100);
  assert.equal(dos.celdas[0].qOtros, 20, 'lo de los demás: A y D, sin B');
  cerca(dos.R, 90 / Math.sqrt(120 * 100) * 100);
  cerca(sin.P, 100);
  cerca(sin.R, 100 / Math.cbrt(120 * 100 * 80) * 100);
  assert.equal(d.qComp, 40, 'cada renglón una vez');
  cerca(d.cobertura, 1);
  assert.equal(d.compartidos, 1);
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.ok(r.notas.some((n) => n.startsWith('**Base:** se compararon 40 bultos, el 100% de los que tienen precio.')), r.notas.join(' | '));
  assert.ok(r.avisos.some((a) => a.startsWith('**1 cliente está** en más de un cluster: su plata cuenta en todos sus clusters')), r.avisos.join(' | '));
});

test('con clusters, el margen de cada fórmula nunca es más angosto que la casualidad de los clientes', () => {
  // Cluster 1 = {A1, A2}, cluster 2 = {B1, B2}. Cada semana A1 paga 130 y A2 90 (o al revés), y lo
  // mismo B1 y B2 alrededor de 100: cada cluster paga PAREJO (110 y 100 todas las semanas), pero
  // sus clientes saltan ±20. Medida sólo entre los clusters, la casualidad da cero y cualquier
  // diferencia saldría firme; con el piso de los clientes, no.
  //   Lo que compró él: 110 contra 100 = 110 (y 100 contra 110 = 90,9).
  const f = [];
  for (let w = 0; w < 6; w++) {
    const s = w % 2 ? 1 : -1;
    f.push(R({ cliente: 'A1', fecha: sem(w), precio: 110 + 20 * s, remito: 'a1' + w }));
    f.push(R({ cliente: 'A2', fecha: sem(w), precio: 110 - 20 * s, remito: 'a2' + w }));
    f.push(R({ cliente: 'B1', fecha: sem(w), precio: 100 + 20 * s, remito: 'b1' + w }));
    f.push(R({ cliente: 'B2', fecha: sem(w), precio: 100 - 20 * s, remito: 'b2' + w }));
  }
  const ctx = A.armarContexto(f, conClusters([{ id: 1, nombre: 'Uno', claves: ['A1', 'A2'] }, { id: 2, nombre: 'Dos', claves: ['B1', 'B2'] }]));
  const disp = A.comparables(ctx).dispersion;
  assert.ok(disp.deUnidades.ventanas < 1e-9 && disp.deClientes.ventanas > 0.2, 'los clusters no saltan, los clientes sí');
  const d = IND.analizar(ctx, OP());
  const uno = por(d, 'cl:1');
  cerca(uno.P, 110);
  cerca(uno.L, 110);
  for (const x of ['P', 'L', 'F']) {
    const m = uno.margenes[x];
    assert.ok(m.lo < 100 && m.hi > 120 && m.piso, x + ': ' + m.lo + ' a ' + m.hi);
  }
  assert.ok(uno.margenes.R.hi - uno.margenes.R.lo > 20 && uno.margenes.R.piso, 'R: ' + uno.margenes.R.lo + ' a ' + uno.margenes.R.hi);
  assert.equal(uno.solido, false, 'puede ser casualidad: va hueca');
  // La fórmula elegida no cambia eso.
  assert.equal(por(IND.analizar(ctx, OP({ formula: 'laspeyres' })), 'cl:1').firme, false);
});

test('«Sólo los del cluster X»: sus clientes se comparan entre ellos, y los de afuera no entran en la cuenta', () => {
  // Cluster 1 = «Súper» = {A, B, C}; base 'c:1' (comparando clientes).
  //   A: los otros del cluster, B y C → 90 → 1.200 / 900 = 133,3.
  //   B: A y C → 100 → 100.   C: A y B → 110 → 800 / 1.100 = 72,7.   D no se mide.
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }];
  const d = analizar(CUATRO, { base: 'c:1', clusters });
  assert.deepEqual(d.medidos.map((m) => m.clave).sort(), ['A', 'B', 'C']);
  cerca(por(d, 'A').P, 1200 / 900 * 100);
  cerca(por(d, 'B').P, 100);
  cerca(por(d, 'C').P, 800 / 1100 * 100);
  assert.equal(d.noElegidos, 1);
  assert.ok(!d.afuera.some((x) => x.clave === 'D'));
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.ok(r.notas.includes('**Adentro del cluster «Súper»:** sus clientes se comparan entre ellos; el otro cliente no entra en la cuenta (para medirlo, poné «Comparar: Clientes»).'), r.notas.join(' | '));
  // El que no tiene con quién adentro del cluster: el motivo dice LA razón.
  const f = CUATRO.concat(R({ cliente: 'E', producto: 'OTRO', precio: 50 }), R({ cliente: 'D', producto: 'OTRO', precio: 60 }));
  const d2 = analizar(f, { base: 'c:1', clusters: [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'E'] }] });
  assert.equal(d2.afuera.find((x) => x.clave === 'E').motivo, 'ningún otro del cluster «Súper» llevó lo mismo la misma semana');
  // Un cluster con un solo cliente con remitos: se dice.
  const d3 = analizar(CUATRO, { base: 'c:2', clusters: [{ id: 2, nombre: 'Solo', claves: ['A', 'Z'] }] });
  assert.equal(IND.dibujar(d3, { ancho: 900, op: OP() }).vacio.texto,
    'El cluster «Solo» necesita al menos dos clientes con remitos en lo que se está mirando para comparar a sus clientes entre ellos.');
});

test('sin clusters armados, o con uno solo que tiene a todos: se dice, y no se inventan números', async () => {
  const CAT = await catalogo();
  const r = CAT.correrHerramienta('indice', CUATRO, { unidad: 'clusters' }, { clusters: [] });
  assert.equal(r.sinClusters, 'ninguno');
  assert.equal(r.vacio.titulo, 'Todavía no hay clusters');
  assert.ok(!r.svg && !r.tabla);
  const d = analizar(CUATRO, conClusters([{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }]));
  assert.equal(d.medidos.length, 0);
  assert.equal(d.afuera[0].motivo, 'nadie de afuera del cluster llevó lo mismo la misma semana');
  const v = IND.dibujar(d, { ancho: 900, op: OP() }).vacio;
  assert.equal(v.titulo, 'No hay clusters para ordenar');
  assert.match(v.texto, /^Para comparar clusters hacen falta al menos dos clusters con remitos/);
});

test('con clusters, los bultos que no se pueden valorizar se cuentan de los clientes, una vez aunque estén en dos clusters', () => {
  // Uno = {A, B}, Dos = {B, C}; D sin cluster. A 120, B 100, C 80, D 100 (10 bultos cada uno), y B
  // lleva además 7 bultos de SANDIA en JAULA sin precio: nadie tiene precio de eso, no se valoriza.
  // Son 7 bultos (los de B, una vez); sumando los clusters serían 14.
  const filas = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 80 }),
    R({ cliente: 'D', precio: 100 }), R({ cliente: 'B', remito: 'R2', familia: 'SANDIA', producto: 'JAULA', envase: 'JAULA', cantidad: 7, precio: 0 })];
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const d = analizar(filas, { unidad: 'clusters', clusters }, { orden: 'volumen' });
  assert.equal(d.qSinValor, 7);
  assert.equal(d.qSinTot, 7, 'los sin precio, igual: de los clientes');
  const r = IND.dibujar(d, { ancho: 900, op: OP({ orden: 'volumen' }) });
  assert.match(r.avisos.join('\n'), /\*\*7 bultos\*\* no se pudieron valorizar/);
  // De a un cliente, lo mismo de siempre.
  assert.equal(analizar(filas, { clusters }, { orden: 'volumen' }).qSinValor, 7);
});

test('con «Sólo los del cluster X», el que no se puede ubicar es «un cliente del cluster», no «un elegido»', () => {
  // Cluster «Solo» = {A}: A no tiene a ningún otro del cluster con quién compararse.
  const filas = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 })];
  const clusters = [{ id: 1, nombre: 'Solo', claves: ['A'] }];
  const d = analizar(filas, { base: 'c:1', clusters });
  const av = IND.dibujar(d, { ancho: 900, op: OP() }).avisos.join('\n');
  assert.match(av, /No se puede ubicar un cliente del cluster: A \(ningún otro del cluster «Solo» llevó lo mismo/);
  assert.doesNotMatch(av, /elegido:/);
  // Con «sólo los elegidos», como siempre.
  const e = analizar(filas, { base: 'elegidos', seguidos: ['A'] });
  assert.match(IND.dibujar(e, { ancho: 900, op: OP() }).avisos.join('\n'), /No se puede ubicar un cliente elegido: A \(ningún otro elegido llevó lo mismo/);
});

// ══ CON CLUSTERS SACADOS ARRIBA (V1168) ══════════════════════════════════════════════
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Desde la
// V1168 entran sólo los clusters elegidos. Con «Contra: todos», los clientes de un cluster sacado
// siguen siendo de los de afuera de cada uno (lo de los que quedan no cambia), pero no son de lo que
// se mira: no cuentan en la cobertura, en lo sin precio ni en los grupos de «Todos juntos», y el
// sacado no aparece en ningún lado.
// Lo que se LEE de una salida entera del catálogo (para buscar lo que no tiene que aparecer).
const todoLoQueSeLee = (r) => [visibles(r.svg), visibles(r.tabla),
  ...(r.kpis || []).map((k) => k.t + ' ' + k.v + ' ' + k.s), ...(r.notas || []), ...(r.avisos || []),
  ...(r.leyenda || []).map((l) => l.t), r.vacio ? r.vacio.titulo + ' ' + r.vacio.texto : ''].join('\n');
// Súper = {A, B}, Mayoristas = {C, D}, Verdulerías = {E}; F no está en ninguno. DAMASCO, la misma
// semana: A 10 a 120; B 10 a 100 y 4 sin precio; C 30 a 80; D 30 a 100 y 6 sin precio; E 20 a 100 y
// 7 de SANDIA en JAULA sin precio (nadie tiene precio de eso: no se puede valorizar); F 20 a 100 y 5
// sin precio.
const SACADOS = [
  R({ cliente: 'A', cantidad: 10, precio: 120 }),
  R({ cliente: 'B', cantidad: 10, precio: 100 }), R({ cliente: 'B', remito: 'R2', cantidad: 4, precio: 0, total: 0 }),
  R({ cliente: 'C', cantidad: 30, precio: 80 }),
  R({ cliente: 'D', cantidad: 30, precio: 100 }), R({ cliente: 'D', remito: 'R2', cantidad: 6, precio: 0, total: 0 }),
  R({ cliente: 'E', cantidad: 20, precio: 100 }),
  R({ cliente: 'E', remito: 'R2', familia: 'SANDIA', producto: 'JAULA', envase: 'JAULA', cantidad: 7, precio: 0, total: 0 }),
  R({ cliente: 'F', cantidad: 20, precio: 100 }), R({ cliente: 'F', remito: 'R2', cantidad: 5, precio: 0, total: 0 }),
];
const CL_SACADOS = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Mayoristas', claves: ['C', 'D'] },
  { id: 3, nombre: 'Verdulerías', claves: ['E'] }];

test('con clusters sacados arriba y «Contra: todos», la cobertura y lo sin precio son de los clusters que se miran: sacar uno no la baja ni avisa «Sólo el X%» (V1168)', async () => {
  // Con todos elegidos (lo de antes): los 120 bultos con precio (10 + 10 + 30 + 30 + 20 + 20) se
  // compararon, el 100%; sin precio, 4 + 6 + 7 + 5 = 22.
  //   Súper contra C, D, E y F: (30×80 + 30×100 + 20×100 + 20×100) / 100 = 94 → 2.200 / (94 × 20 =
  //   1.880) = 117,02, $ 320 de más.
  const todos = analizar(SACADOS, conClusters(CL_SACADOS));
  assert.equal(todos.qComp, 120);
  cerca(todos.cobertura, 1);
  assert.equal(todos.qSinTot, 22);
  const rTodos = IND.dibujar(todos, { ancho: 900, op: OP() });
  assert.ok(rTodos.notas.includes('**Base:** se compararon 120 bultos, el 100% de los que tienen precio. Los 22 bultos sin precio todavía cuentan en el volumen y no en el precio.'), rTodos.notas.join(' | '));
  // Sólo Súper arriba. Se lo sigue comparando contra C, D, E y F: 117,02 y $ 320, lo mismo. Lo que se
  // mira son A y B: 20 bultos con precio, los 20 comparados → 100%, y 4 sin precio (los de B). Hasta
  // la V1168 se dividía por los 120 de todos: «el 17%», el aviso «Sólo el 17%…» y «Los 22 bultos».
  const uno = analizar(SACADOS, conClusters(CL_SACADOS, { clustersSel: ['1'] }));
  assert.deepEqual(uno.medidos.map((m) => m.clave), ['cl:1']);
  cerca(por(uno, 'cl:1').indice, 2200 / 1880 * 100);
  cerca(por(uno, 'cl:1').indice, por(todos, 'cl:1').indice);
  cerca(por(uno, 'cl:1').brecha, 320);
  assert.equal(uno.qComp, 20);
  cerca(uno.cobertura, 1);
  assert.equal(uno.qSinTot, 4);
  const rUno = IND.dibujar(uno, { ancho: 900, op: OP() });
  assert.ok(rUno.notas.includes('**Base:** se compararon 20 bultos, el 100% de los que tienen precio. Los 4 bultos sin precio todavía cuentan en el volumen y no en el precio.'), rUno.notas.join(' | '));
  assert.ok(!rUno.avisos.some((a) => /^Sólo el \*\*/.test(a)), rUno.avisos.join(' | '));
  assert.ok(rUno.notas.includes('**Clusters:** cada barra es un cluster, contra los clientes de afuera de él. «Todos juntos» se arma con los clientes, y el de cada cluster sale de sus clientes juntos.'));
  // Súper y Mayoristas: A, B, C y D, 80 con precio y los 80 comparados (antes, 80 / 120 = 67%); sin
  // precio, 4 + 6 = 10 (antes, 22).
  const dos = analizar(SACADOS, conClusters(CL_SACADOS, { clustersSel: ['1', '2'] }));
  assert.equal(dos.qComp, 80);
  cerca(dos.cobertura, 1);
  assert.equal(dos.qSinTot, 10);
  // Por volumen: los 7 bultos de SANDIA de E no se pueden valorizar. Con todos elegidos se avisan;
  // sin Verdulerías no son de lo que se mira, y no se avisan.
  assert.equal(analizar(SACADOS, conClusters(CL_SACADOS), { orden: 'volumen' }).qSinValor, 7);
  const vol = analizar(SACADOS, conClusters(CL_SACADOS, { clustersSel: ['1'] }), { orden: 'volumen' });
  assert.equal(vol.qSinValor, 0);
  assert.ok(!IND.dibujar(vol, { ancho: 900, op: OP({ orden: 'volumen' }) }).avisos.some((a) => /valorizar/.test(a)));
  // Con «Contra: sólo los clusters elegidos», como antes: la base son A, B, C y D. Súper contra C y D:
  // 5.400 / 60 = 90 → 2.200 / 1.800 = 122,2. Los 80 comparados de 80; sin precio, 10. Y la nota de los
  // clusters dice contra quién (la misma frase que el aviso de la base, no «los de afuera de él»).
  const el = analizar(SACADOS, conClusters(CL_SACADOS, { clustersSel: ['1', '2'], base: 'elegidos' }));
  cerca(por(el, 'cl:1').indice, 2200 / 1800 * 100);
  assert.equal(el.qComp, 80);
  cerca(el.cobertura, 1);
  assert.equal(el.qSinTot, 10);
  assert.ok(IND.dibujar(el, { ancho: 900, op: OP() }).notas.includes('**Clusters:** cada barra es un cluster, contra los clientes de los otros clusters elegidos. «Todos juntos» se arma con los clientes, y el de cada cluster sale de sus clientes juntos.'));
  // La salida entera: los sacados no aparecen en ningún lado, y no se avisa la cobertura.
  const CAT = await catalogo();
  for (const orden of ['indice', 'volumen']) {
    const res = CAT.correrHerramienta('indice', SACADOS, { unidad: 'clusters', clustersSel: ['1'], orden }, { clusters: CL_SACADOS });
    const leido = todoLoQueSeLee(res);
    assert.ok(!/Mayoristas|Verdulerías|Sin cluster/.test(leido), orden + ': ' + leido);
    assert.ok(!/cl:2|cl:3|cl:sin/.test(res.svg + res.tabla), orden);
    assert.ok(!(res.avisos || []).some((a) => /^Sólo el \*\*|valorizar/.test(a)), orden + ': ' + (res.avisos || []).join(' | '));
  }
});

test('con «Contra: todos», un cluster sacado que no se cruza con nadie no es «un grupo aparte» de «Todos juntos» (V1168)', () => {
  // Súper = {A, B} y Mayoristas = {C, D} llevan DAMASCO la misma semana (A 120, B 100, C 80, D 100);
  // Verdulerías = {E1, E2} lleva sólo CEREZA (300 y 280), que nadie más lleva: sus clientes se
  // comparan entre ellos, y en la regresión forman un grupo aparte.
  //   Todos juntos: Súper paga 110 el bulto y los de afuera de su grupo, en promedio de logaritmos,
  //   √(80 × 100) = 89,44 → 122,98. Mayoristas: 90 / √(120 × 100) = 82,16. Lo mismo con o sin
  //   Verdulerías: los clientes de E siguen en la cuenta, pero no tocan el grupo de los otros.
  const f = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 }),
    R({ cliente: 'E1', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG.', precio: 300 }),
    R({ cliente: 'E2', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG.', precio: 280 })];
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Mayoristas', claves: ['C', 'D'] },
    { id: 3, nombre: 'Verdulerías', claves: ['E1', 'E2'] }];
  const GRUPOS = /grupos de clientes que nunca coinciden/;
  // Con todos elegidos, como antes: Verdulerías se mira (no se puede comparar: nadie de afuera lleva
  // CEREZA) y su grupo cuenta. Cobertura: 40 comparados de 60 con precio, el 67%.
  const todos = analizar(f, conClusters(clusters), { formula: 'cpd' });
  assert.equal(todos.cpd.grupos, 2);
  assert.ok(IND.dibujar(todos, { ancho: 900, op: OP({ formula: 'cpd' }) }).avisos.some((a) => GRUPOS.test(a)));
  cerca(todos.cobertura, 40 / 60);
  // Sin Verdulerías: lo que se mira es un solo grupo, y no se avisa. Cobertura: 40 de 40.
  const sin3 = analizar(f, conClusters(clusters, { clustersSel: ['1', '2'] }), { formula: 'cpd' });
  assert.equal(sin3.cpd.grupos, 1);
  assert.equal(Object.keys(sin3.cpd.tamGrupo).length, 1);
  assert.ok(!IND.dibujar(sin3, { ancho: 900, op: OP({ formula: 'cpd' }) }).avisos.some((a) => GRUPOS.test(a)));
  cerca(sin3.cobertura, 1);
  cerca(por(sin3, 'cl:1').R, 110 / Math.sqrt(80 * 100) * 100);
  cerca(por(sin3, 'cl:1').R, por(todos, 'cl:1').R);
  cerca(por(sin3, 'cl:2').R, 90 / Math.sqrt(120 * 100) * 100);
  cerca(por(sin3, 'cl:2').R, por(todos, 'cl:2').R);
});

test('con un solo cluster elegido arriba, el vacío dice qué falta: elegir más arriba, el motivo de ese cluster, o que no tiene remitos; «Armá otro cluster», sólo si no se sacó ninguno (V1168)', async () => {
  // Súper = {A, B} lleva sólo CEREZA (A 300, B 280), que nadie más lleva. Mayoristas = {C, D},
  // Verdulerías = {E} y F (sin cluster) llevan DAMASCO: C 100, D 90, E 110, F 95. Kiwi = {G} no
  // tiene remitos.
  const f = [R({ cliente: 'A', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG.', precio: 300 }),
    R({ cliente: 'B', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG.', precio: 280 }),
    R({ cliente: 'C', precio: 100 }), R({ cliente: 'D', precio: 90 }), R({ cliente: 'E', precio: 110 }), R({ cliente: 'F', precio: 95 })];
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Mayoristas', claves: ['C', 'D'] },
    { id: 3, nombre: 'Verdulerías', claves: ['E'] }, { id: 4, nombre: 'Kiwi', claves: ['G'] }];
  const leidos = [];
  const vacio = (filas, opc) => {
    const v = IND.dibujar(analizar(filas, conClusters(clusters, opc)), { ancho: 900, op: OP() }).vacio;
    leidos.push(v.titulo + ' ' + v.texto);
    return v;
  };
  // «Contra: todos», sólo Súper: se lo compara contra C, D, E y F, que no llevaron CEREZA. Ése es el
  // motivo (hasta la V1168 decía «hacen falta al menos dos clusters… Armá otro cluster»).
  const v1 = vacio(f, { clustersSel: ['1'] });
  assert.equal(v1.titulo, 'No hay clusters para ordenar');
  assert.equal(v1.texto, '«Súper» tiene remitos, pero no se puede comparar: nadie de afuera del cluster llevó lo mismo la misma semana. Está en la tabla. Probá con «el mismo mes» o con más fechas.');
  // «Contra: sólo los clusters elegidos», sólo Súper: no hay otro elegido contra quién. Se elige más
  // arriba, o se compara contra todos.
  const ELEGI = 'Con «Contra: sólo los clusters elegidos» hacen falta al menos dos clusters elegidos con remitos en lo que se está mirando. Elegí arriba al menos dos clusters, o compará contra todos los demás clientes.';
  assert.equal(vacio(f, { clustersSel: ['1'], base: 'elegidos' }).texto, ELEGI);
  // Lo mismo con Mayoristas solo, que contra todos sí se mide: C y D pagan 1.900 por 20 bultos (95) y
  // los de afuera, E y F, (1.100 + 950) / 20 = 102,5 → 1.900 / 2.050 = 92,68.
  assert.equal(vacio(f, { clustersSel: ['2'], base: 'elegidos' }).texto, ELEGI);
  cerca(por(analizar(f, conClusters(clusters, { clustersSel: ['2'] })), 'cl:2').indice, 1900 / 2050 * 100);
  // Con dos elegidos, uno sin remitos (Kiwi): «elegí más».
  assert.equal(vacio(f, { clustersSel: ['2', '4'], base: 'elegidos' }).texto,
    'Con «Contra: sólo los clusters elegidos» hacen falta al menos dos clusters elegidos con remitos en lo que se está mirando. Elegí más clusters arriba, o compará contra todos los demás clientes.');
  // El elegido no tiene remitos en lo que se mira (los otros sí).
  const sinSuper = f.filter((r) => r.cliente !== 'A' && r.cliente !== 'B');
  assert.equal(vacio(sinSuper, { clustersSel: ['1'] }).texto, '«Súper» no tiene remitos en lo que se está mirando. Elegí otros clusters arriba, o probá con otras fechas.');
  assert.equal(vacio(sinSuper, { clustersSel: ['1', '4'] }).texto, 'Ninguno de los clusters elegidos tiene remitos en lo que se está mirando. Elegí otros clusters arriba, o probá con otras fechas.');
  // Nadie tiene remitos.
  assert.equal(vacio([], { clustersSel: ['1'] }).texto, 'No hay remitos en lo que se está mirando. Probá con otras fechas u otra familia.');
  // Un solo cluster que tiene a todos, sin sacar ninguno: ahí sí, «Armá otro cluster».
  const unoSolo = IND.dibujar(analizar(CUATRO, conClusters([{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }], { clustersSel: ['1'] })),
    { ancho: 900, op: OP() }).vacio;
  assert.match(unoSolo.texto, /^Para comparar clusters hacen falta al menos dos clusters con remitos .*Armá otro cluster, o probá con otras fechas\.$/);
  // Ninguno de estos textos dice «Armá otro cluster» ni habla en jerga («unidad» no es una palabra de
  // la pantalla).
  assert.equal(leidos.length, 7);
  for (const t of leidos) assert.ok(!/Armá otro cluster|unidad|celda/i.test(t), t);
  // La salida entera: el sacado no aparece, ni en el vacío ni en la tabla. Con «sólo los elegidos»,
  // el aviso de la base lo pone el catálogo y dice lo mismo que el vacío.
  const CAT = await catalogo();
  for (const base of ['todos', 'elegidos']) {
    const res = CAT.correrHerramienta('indice', f, { unidad: 'clusters', clustersSel: ['1'], base }, { clusters });
    const leido = todoLoQueSeLee(res);
    assert.ok(res.vacio && !/Armá otro cluster/.test(res.vacio.texto), base);
    assert.ok(!/Mayoristas|Verdulerías|Kiwi|Sin cluster/.test(leido), base + ': ' + leido);
    assert.match(res.tabla, /data-clave="cl:1"/);
  }
});

// ══ CON «CONTRA: TODOS», SACAR UN CLUSTER NO LES CAMBIA EL MARGEN A LOS QUE QUEDAN (V1168) ══════
// Cada cluster se compara contra los clientes de afuera de él, también los de un cluster sacado
// arriba: sacarlo no cambia contra quién se compara ninguno de los que quedan, y tampoco tiene que
// cambiarles el margen de error. Por eso la casualidad de la cartera, que es el piso del margen, se
// mide con TODOS los clusters, los sacados también (ctx.conTodas()): la de «lo que compró él» en la
// base (comparables) y la de «lo que compraron los demás» y «Todos juntos» acá; el punto medio usa las
// dos primeras. El puesto sí cambia: es entre los que se ven.
//   Cuatro semanas de DAMASCO, 10 bultos por semana cada uno. Súper = {A, B} paga siempre 110 y
//   Mayoristas = {C, D} siempre 100. Verdulerías = {E, F}: E paga siempre 150 y F siempre 80, pero E
//   lleva 30 bultos en las semanas 1 y 3 y 10 en la 2 y la 4, y F al revés. Ningún cliente cambia de
//   precio; lo que se mueve es Verdulerías, según cuál de los dos compró más: 5.300 / 40 = 132,5 el
//   bulto en las semanas 1 y 3, y 3.900 / 40 = 97,5 en la 2 y la 4.
//   Contra todos los demás clientes (lo que compró él):
//   · Verdulerías, contra A, B, C y D: (2.200 + 2.000) / 40 = 105 todas las semanas → 18.400 / 16.800
//     = 109,5.
//   · Súper, contra C, D, E y F: (2.000 + 5.300) / 60 = 121,67 en las semanas 1 y 3 y (2.000 + 3.900)
//     / 60 = 98,33 en la 2 y la 4 → 8.800 / 8.800 = 100,0.
//   · Mayoristas, contra A, B, E y F: (2.200 + 5.300) / 60 = 125 y (2.200 + 3.900) / 60 = 101,67 →
//     8.000 / 9.066,7 = 88,2.
//   En las cuatro fórmulas el orden es el mismo: Verdulerías 1, Súper 2 y Mayoristas 3. Sacando
//   Verdulerías, Súper 1 y Mayoristas 2; con Mayoristas solo, 1.
//   La casualidad de la cartera con los tres clusters es 0,151 (la de los clientes, cada uno contra los
//   otros cinco, 0,080: no manda). Medida sólo con Súper y Mayoristas daba 0,121, y con «Todos juntos»
//   nada: cada cliente paga siempre lo mismo y la regresión encaja justo. Con eso el margen de
//   Mayoristas quedaba entero abajo de 100 en las cuatro fórmulas: sacar Verdulerías lo volvía «firme».
const TURNOS = [];
for (let w = 0; w < 4; w++) {
  const unoYtres = w % 2 === 0;   // las semanas 1 y 3
  TURNOS.push(R({ cliente: 'A', fecha: sem(w), remito: 'A' + w, precio: 110 }), R({ cliente: 'B', fecha: sem(w), remito: 'B' + w, precio: 110 }),
    R({ cliente: 'C', fecha: sem(w), remito: 'C' + w, precio: 100 }), R({ cliente: 'D', fecha: sem(w), remito: 'D' + w, precio: 100 }),
    R({ cliente: 'E', fecha: sem(w), remito: 'E' + w, precio: 150, cantidad: unoYtres ? 30 : 10 }),
    R({ cliente: 'F', fecha: sem(w), remito: 'F' + w, precio: 80, cantidad: unoYtres ? 10 : 30 }));
}
const CL_TURNOS = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Mayoristas', claves: ['C', 'D'] },
  { id: 3, nombre: 'Verdulerías', claves: ['E', 'F'] }];

test('con «Contra: todos», sacar un cluster de arriba no les cambia el margen a los que quedan, en ninguna fórmula; el puesto sí, porque es entre los que se ven (V1168)', () => {
  const PUESTOS = { 'los tres': [['cl:3', 1], ['cl:1', 2], ['cl:2', 3]], '1,2': [['cl:1', 1], ['cl:2', 2]], '2': [['cl:2', 1]] };
  const nombres = (sel) => sel.map((x) => CL_TURNOS[x - 1].nombre).join(' y ');
  for (const formula of ['paasche', 'laspeyres', 'fisher', 'cpd']) {
    const todos = analizar(TURNOS, conClusters(CL_TURNOS), { formula });
    cerca(por(todos, 'cl:3').P, 18400 / 16800 * 100);
    cerca(por(todos, 'cl:1').P, 100);
    cerca(por(todos, 'cl:2').P, 8000 / (40 * (125 + 6100 / 60)) * 100);
    assert.deepEqual(todos.medidos.map((m) => [m.clave, m.puesto]), PUESTOS['los tres'], formula);
    for (const sel of [['1', '2'], ['2']]) {
      const d = analizar(TURNOS, conClusters(CL_TURNOS, { clustersSel: sel }), { formula });
      // El puesto es entre los que se ven: sin Verdulerías, los que quedan suben.
      assert.deepEqual(d.medidos.map((m) => [m.clave, m.puesto]), PUESTOS[sel.join()], formula + ', arriba ' + nombres(sel));
      for (const m of d.medidos) {
        const t = por(todos, m.clave);
        const que = formula + ', ' + m.nombre + ', arriba ' + nombres(sel);
        // Lo demás, igual que con los tres: los cuatro índices, la plata, el margen de cada fórmula, el de
        // la que está elegida en el control (ic) y lo que se decide con él.
        assert.deepEqual([m.P, m.L, m.F, m.R], [t.P, t.L, t.F, t.R], que);
        assert.deepEqual(m.plata, t.plata, que);
        assert.deepEqual(m.margenes, t.margenes, que);
        assert.deepEqual(m.ic, t.ic, que);
        assert.deepEqual([m.firme, m.solido], [t.firme, t.solido], que);
      }
    }
  }
  // Los datos sirven para esto: medida sólo con los que se ven (Súper y Mayoristas), la casualidad de la
  // cartera da otra en «lo que compró él», en «lo que compraron los demás» y en «Todos juntos», y con
  // ella el margen de Mayoristas queda entero abajo de 100 en las cuatro fórmulas. Con la de todos, en
  // ninguna.
  const tres = analizar(TURNOS, conClusters(CL_TURNOS));
  const dos = analizar(TURNOS, conClusters(CL_TURNOS, { clustersSel: ['1', '2'] }));
  const clientes = analizar(TURNOS);
  const celdasDe = (d) => d.medidos.map((m) => m.celdas);
  const vaiven = (d, x) => (x === 'P' ? A.dispersion(celdasDe(d)) : MOD.sigmaCartera(celdasDe(d), x));
  const casualidad = (d) => Object.fromEntries(['P', 'L', 'R'].map((x) => [x, A.pisoDeClientes(vaiven(d, x), vaiven(clientes, x))]));
  const conTres = casualidad(tres), conDos = casualidad(dos);
  cerca(conTres.P.ventanas, 0.151, 1e-3);
  cerca(conTres.P.deClientes.ventanas, 0.080, 1e-3);
  cerca(conDos.P.ventanas, 0.121, 1e-3);
  assert.ok(conDos.R.ventanas < 1e-6, 'sin Verdulerías, «Todos juntos» no tiene vaivén');
  for (const x of ['P', 'L', 'R']) assert.ok(conDos[x].ventanas < conTres[x].ventanas - 0.01, x);
  const may = por(dos, 'cl:2');
  const antes = MOD.margenesJuntos(may.celdas, { semilla: A.hashTexto('cl:2'), sigma: conDos, refR: may.refR });
  for (const x of ['P', 'L', 'F', 'R']) {
    assert.ok(antes[x].hi < 100, x + ': medida sólo con los que se ven, Mayoristas salía firme');
    assert.ok(may.margenes[x].lo < 100 && may.margenes[x].hi > 100, x + ': con la de todos, puede ser casualidad');
  }
});
