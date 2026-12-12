// ══ COMPARADOR · ANÁLISIS DE CLIENTES: RANKING DE PRECIO COMPARABLE (V1165) ═════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · las cuatro fórmulas (Paasche, Laspeyres, Fisher y la regresión) en una canasta donde
//     dan distinto, y la plata de cada una;
//   · la regresión conecta a los que nunca coincidieron, cierra (ecuaciones normales) y
//     separa los grupos que no se tocan;
//   · el margen sale de los mismos sorteos que la base;
//   · la plata de más, la de menos (la fuga, y cuánto es firme) y la dispersión;
//   · quiénes entran en el gráfico (los de más plata en juego y los elegidos siempre) y que
//     lo que no entra se dice;
//   · lo sin precio cuenta en el volumen y nunca en el precio;
//   · el dibujo: barras desde 100, colores, huecos, margen, escape y anchos.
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
const desescapar = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function textos(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>([^<]*)<\/text>/g)) {
    const anc = (/text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start';
    out.push({ x: Number(m[1]), y: Number(m[2]), tam: Number(m[3]), ancla: anc, peso: (/font-weight="(\d+)"/.exec(m[4]) || [])[1] || '400', t: desescapar(m[5]) });
  }
  return out;
}

// ══ LAS CUATRO FÓRMULAS ══════════════════════════════════════════════════════════
// A lleva mucho de X, donde paga 20% más que B, y poco de Y, donde paga 20% menos. B, al revés.
const CANASTA = [
  R({ cliente: 'A', producto: 'X', cantidad: 90, precio: 120 }),
  R({ cliente: 'B', producto: 'X', cantidad: 10, precio: 100 }),
  R({ cliente: 'A', producto: 'Y', cantidad: 10, precio: 80 }),
  R({ cliente: 'B', producto: 'Y', cantidad: 90, precio: 100 }),
];

test('las cuatro fórmulas, a mano: Paasche 116, Laspeyres 84, Fisher 98,7 y regresión 98,0 (comoSeLee[3])', () => {
  const d = analizar(CANASTA);
  const a = por(d, 'A'), b = por(d, 'B');
  // Paasche: lo que compró A (90 de X y 10 de Y) a su precio contra el de B: (120×90 + 80×10) / (100×90 + 100×10).
  cerca(a.P, 116);
  // Laspeyres: lo que compró B (10 de X y 90 de Y) a los dos precios: (120×10 + 80×90) / (100×10 + 100×90).
  cerca(a.L, 84);
  cerca(a.F, Math.sqrt(116 * 84));
  // La regresión: con dos clientes, el promedio geométrico de las diferencias celda por celda
  // (cada celda pesa 90×10/100 = 9 en las dos): √(1,2 × 0,8).
  cerca(a.R, 100 * Math.sqrt(0.96));
  cerca(b.P, 10000 / 84);
  cerca(b.L, 10000 / 116);
  cerca(b.F, 10000 / Math.sqrt(116 * 84));
  cerca(b.R, 100 / Math.sqrt(0.96));
  // Paasche es el índice de la base: el mismo número que la matriz.
  cerca(a.P, A.comparables(A.armarContexto(CANASTA)).get('A').indice);
  // 116 contra 84: el resultado depende de qué compra.
  assert.equal(a.canasta, true);
  assert.equal(MOD.DIF_CANASTA, 5);
});

test('la plata de cada fórmula: con Paasche es lo que pagó contra lo que habrían pagado los demás (comoSeLee[1])', () => {
  const ctx = A.armarContexto(CANASTA);
  const a = por(IND.analizar(ctx, OP()), 'A');
  // A pagó 120×90 + 80×10 = 11.600; al precio de B lo mismo valía 100×100 = 10.000.
  cerca(a.pagado, 11600);
  cerca(a.aRef, 10000);
  cerca(a.plata.P, 1600);
  // Las otras: la diferencia del índice aplicada a esos mismos 10.000. (La regresión cierra a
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

test('elegir la canasta da vuelta la barra: con Paasche A paga más, con Laspeyres paga menos', () => {
  const ctx = A.armarContexto(CANASTA);
  const conP = IND.dibujar(IND.analizar(ctx, OP()), { ancho: 900, op: OP() });
  const conL = IND.dibujar(IND.analizar(ctx, OP({ formula: 'laspeyres' })), { ancho: 900, op: OP({ formula: 'laspeyres' }) });
  // Con dos celdas no hay margen posible (poca base): las barras van huecas, con el color en el borde.
  assert.equal(barra(conP.svg, 'A').stroke, A.COLOR.mas);
  assert.equal(barra(conL.svg, 'A').stroke, A.COLOR.menos);
  assert.match(conL.svg, /Laspeyres/);
});

test('depende de qué compra: si Paasche y Laspeyres se separan 5 puntos o más, se dice (comoSeLee[3])', () => {
  const r = IND.dibujar(analizar(CANASTA), { ancho: 1100, op: OP() });
  // Los dos se separan; el que más es B: 10.000/84 = 119,0 contra 10.000/116 = 86,2.
  assert.ok(r.notas.some((n) => /Depende de qué compra:\*\* en 2 clientes/.test(n) && n.includes('B: 119,0 contra 86,2')));
  assert.match(r.tabla, /depende de qué compra/);
  assert.match(r.svg, /Paasche y Laspeyres se separan 32,0 puntos/);
  // Si las dos canastas dan parecido, también se dice: el orden no depende de qué compra.
  const parejo = IND.dibujar(analizar(semanas('A', 6, 110)), { ancho: 900, op: OP() });
  assert.ok(parejo.notas.some((n) => /Paasche y Laspeyres dan parecido/.test(n)));
});

// ══ LA REGRESIÓN ═════════════════════════════════════════════════════════════════
test('la regresión conecta a los que nunca coincidieron: A y B, a través de C (comoSeLee[4])', () => {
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
  // Paasche compara a A sólo con C (110) y a B sólo con C (90)...
  cerca(por(d, 'A').P, 110);
  cerca(por(d, 'B').P, 90);
  // ...la regresión, con TODOS los demás sin él, pesados por bultos (B 10, C 20):
  // 100·exp(ln 1,1 − (10·ln 0,9 + 20·0) / 30) = 110 × 0,9^(−1/3).
  cerca(por(d, 'A').R, 110 * Math.pow(0.9, -1 / 3));
  cerca(por(d, 'B').R, 90 * Math.pow(1.1, -1 / 3));
  cerca(por(d, 'C').R, 100 / Math.sqrt(0.99));
  cerca(por(d, 'A').indice, por(d, 'A').R);
});

test('la regresión pesa cada celda por sus bultos', () => {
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

test('la regresión cierra: sin ruido encuentra los niveles exactos; con ruido cumple las ecuaciones normales', () => {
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

test('la regresión: los que nunca se cruzan forman grupos aparte, se miden en el suyo y se avisa', () => {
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
test('el margen: el de Paasche es el de la base y los otros salen de los mismos sorteos; firme o hueco (comoSeLee[2])', () => {
  const filas = semanas('A', 12, (i) => 108 + (i % 3)).concat(
    semanas('B', 12, (i) => (i % 2 ? 125 : 80)).filter((r) => r.cliente === 'B'));
  const ctx = A.armarContexto(filas);
  const d = IND.analizar(ctx, OP());
  const a = por(d, 'A'), b = por(d, 'B');
  const base = A.comparables(ctx).get('A');
  assert.deepEqual(a.margenes.P, base.ic);
  // Repetir los sorteos acá da lo mismo que la base (misma semilla, mismo orden)...
  const mio = MOD.margenesJuntos(a.celdas, A.hashTexto('A'), null);
  assert.deepEqual(mio.P, base.ic);
  // ...y Laspeyres sale de esos mismos sorteos: es margenIndice con la canasta de los demás.
  const lasp = A.margenIndice(a.celdas.map((c) => ({ imp: c.precio * c.qOtros, aRef: c.ref * c.qOtros })), { semilla: A.hashTexto('A') });
  assert.deepEqual(a.margenes.L, lasp);
  // A paga más todas las semanas: las cuatro fórmulas dan firme.
  for (const k of ['P', 'L', 'F', 'R']) assert.ok(a.margenes[k].lo > 100, k + ' no es firme');
  assert.equal(a.solido, true);
  // B una semana arriba y otra abajo: puede ser casualidad.
  assert.ok(b.ic.lo < 100 && b.ic.hi > 100);
  assert.equal(b.solido, false);
  // Repetible: el mismo dato, el mismo margen.
  assert.deepEqual(por(IND.analizar(A.armarContexto(filas), OP()), 'A').margenes, a.margenes);
  // En el dibujo: A con barra llena, B hueca; y la rayita del margen, sólo si se pide.
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.equal(barra(r.svg, 'A').fill, A.COLOR.mas);
  assert.equal(barra(r.svg, 'A').stroke, null);
  assert.equal(barra(r.svg, 'B').fill, '#fff');
  assert.equal((r.svg.match(/class="cpr-ic"/g) || []).length, d.mostrados.filter((m) => m.ic).length);
  assert.ok(r.leyenda.some((l) => /Margen del 90%/.test(l.t)));
  const sin = IND.dibujar(d, { ancho: 900, op: OP({ margen: 'no' }) });
  assert.equal((sin.svg.match(/class="cpr-ic"/g) || []).length, 0);
  assert.ok(!sin.leyenda.some((l) => /Margen/.test(l.t)));
  assert.ok(r.leyenda.some((l) => l.hueco && /poca base o puede ser casualidad/.test(l.t)));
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
  assert.match(k['Plata de menos'].s, /si los que pagan menos pagaran como los demás: \$\u00a010\.000 más/);
  assert.match(k['Plata de menos'].s, /ninguna diferencia firme todavía/);
  assert.equal(k['Plata de más'].v, '$ 198');
  assert.equal(k['Plata de más'].tono, 'mas');
  assert.ok(r.notas.some((n) => /\*\*La fuga:\*\*/.test(n) && /pueden ser casualidad/.test(n)));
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
  assert.match(r.kpis.find((x) => x.t === 'Plata de menos').s, /firme: \$\u00a01\.080/);
  assert.ok(r.notas.some((n) => /De eso, \$\u00a01\.080 son diferencias firmes/.test(n)));
});

test('la dispersión: el índice del percentil 90 dividido el del 10, a mano', () => {
  // Once clientes que pagan 90, 92, ... 110 por su producto y un MERCADO que paga 100 en todos
  // (su índice da 100 justo). Ordenados: 90 92 94 96 98 100 100 102 104 106 108 110.
  const d = analizar(contraMercado([90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110]));
  cerca(por(d, 'MERCADO').indice, 100);
  cerca(por(d, 'C03').indice, 96);
  assert.equal(d.dispersion.n, 12);
  assert.equal(d.dispersion.soloConBase, true);
  // Percentil 90: 106 + 0,9 × (108 − 106) = 107,8. Percentil 10: 92 + 0,1 × (94 − 92) = 92,2.
  cerca(d.dispersion.p90, 107.8);
  cerca(d.dispersion.p10, 92.2);
  cerca(d.dispersion.razon, 107.8 / 92.2);
  const k = IND.dibujar(d, { ancho: 900, op: OP() }).kpis.find((x) => x.t === 'Dispersión');
  assert.equal(k.v, '17%');
  assert.match(k.s, /percentil 90 ÷ 10 = 1,17/);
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

test('el orden: por índice, por plata o por volumen; por volumen entran los que más llevan', () => {
  const porPlata = analizar(TREINTA, {}, { orden: 'plata' });
  assert.deepEqual(porPlata.mostrados.map((m) => m.brecha), porPlata.mostrados.map((m) => m.brecha).slice().sort((x, y) => y - x));
  // MERCADO pagó 90.000 por lo que a precio de los demás valía 30 × (70 + 72 + ... + 128) = 89.100.
  assert.equal(porPlata.mostrados[0].clave, 'MERCADO');
  cerca(porPlata.mostrados[0].brecha, 900);
  // Por volumen: cada uno lleva 5 + i bultos por semana; entran los 25 que más llevan (todo lo
  // remitido, con precio o sin él). C00 lleva además 1.000 bultos sin precio: 1.015 contra los
  // 900 de MERCADO.
  const f = contraMercado(Array.from({ length: 30 }, (_, i) => (i % 2 ? 104 : 96)), { q: (i) => 5 + i });
  f.push(R({ cliente: 'C00', producto: 'P0', fecha: sem(0), cantidad: 1000, precio: 0, total: 0, remito: 'SIN' }));
  const v = analizar(f, {}, { orden: 'volumen' });
  assert.equal(v.mostrados[0].clave, 'C00', 'lo sin precio cuenta en el volumen');
  assert.equal(v.mostrados[0].q, 1015);
  assert.equal(v.mostrados[1].clave, 'MERCADO');
  assert.deepEqual(v.mostrados.map((m) => m.q), v.mostrados.map((m) => m.q).slice().sort((x, y) => y - x));
  assert.deepEqual(v.medidos.filter((m) => !v.mostrados.includes(m)).map((m) => m.clave).sort(), ['C01', 'C02', 'C03', 'C04', 'C05', 'C06']);
  assert.ok(textos(IND.dibujar(v, { ancho: 900, op: OP({ orden: 'volumen' }) }).svg).some((t) => /los de menos volumen/.test(t.t)));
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
});

test('el momento lo elige la pantalla: la misma semana compara lo que el mismo día no', () => {
  // Lunes 2/11 y domingo 8/11 son la misma semana, pero no el mismo día.
  const filas = [R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-08', precio: 100 })];
  cerca(por(analizar(filas), 'A').indice, 120);
  const dia = analizar(filas, { momento: 'dia' });
  assert.equal(dia.medidos.length, 0);
  assert.equal(dia.afuera.find((x) => x.clave === 'A').motivo, 'nadie más llevó lo mismo en el mismo momento');
  assert.ok(IND.dibujar(analizar(filas, { momento: 'periodo' }), { ancho: 900, op: OP() }).avisos.some((x) => /todo el período junto/.test(x)));
});

test('contra «los elegidos»: se comparan entre ellos y se dice cuántos quedaron sin medir', () => {
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 50 })];
  const d = analizar(filas, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.deepEqual(d.medidos.map((m) => m.clave).sort(), ['A', 'B']);
  cerca(por(d, 'A').indice, 110);
  assert.equal(d.noElegidos, 1);
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.ok(r.notas.some((n) => /Sólo los elegidos/.test(n) && /1 cliente no entran/.test(n)));
  assert.match(r.kpis[0].s, /1 no elegidos, sin medir/);
});

test('un elegido que no se puede ubicar se avisa con su motivo', () => {
  const d = analizar([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'ROMERO', cantidad: 40, precio: 0, total: 0 })], { seguidos: ['ROMERO'] });
  const r = IND.dibujar(d, { ancho: 900, op: OP() });
  assert.ok(r.avisos.some((x) => /No se pueden ubicar un cliente elegido: ROMERO \(todo sin precio todavía\)/.test(x)));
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
  assert.match(r1.tabla, /data-clave="SOLO"/);
  assert.match(r1.tabla, /nadie más llevó lo mismo en el mismo momento/);
  assert.equal(r1.kpis[0].v, '0');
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
  // Barras de hasta 24 px con la punta redondeada (la base recta, en el 100).
  assert.match(mas.d, /Q/);
});

test('el globito trae las cuatro fórmulas, el margen, la plata y el puesto', () => {
  const r = IND.dibujar(analizar(CANASTA), { ancho: 900, op: OP() });
  const tip = desescapar(/data-tip="([^"]+)" data-clave="A"><rect/.exec(r.svg)[1]).replace(/&#10;/g, '\n');
  assert.match(tip, /^A\n/);
  assert.match(tip, /Precio comparable: 116,0 \(\+16,0% contra los demás\)/);
  assert.match(tip, /Paasche 116,0 · Laspeyres 84,0 · Fisher 98,7 · Regresión 98,0/);
  assert.match(tip, /Pagó de más: \$ 1\.600/);
  assert.match(tip, /Puesto 2 de 2 por índice/);
});

test('el dibujo no deja pasar nada de lo que trae el Excel: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const f = [];
  for (let i = 0; i < 4; i++) {
    f.push(R({ cliente: malo, clave: 'MALO', fecha: sem(i), cantidad: 30, precio: 120, remito: 'm' + i }));
    f.push(R({ cliente: 'B', fecha: sem(i), cantidad: 30, precio: 100, remito: 'b' + i }));
  }
  f.push(R({ cliente: malo + ' 2', clave: 'MALO2', cantidad: 5, precio: 0, total: 0, remito: 'x' }));
  for (const ancho of [360, 800, 1200]) {
    const d = analizar(f, { seguidos: ['MALO', 'MALO2'] });
    const r = IND.dibujar(d, { ancho, op: OP() });
    for (const txt of [r.svg, r.tabla]) {
      assert.ok(!txt.includes('<img'), 'se coló una etiqueta a ' + ancho);
      assert.ok(txt.includes('&lt;img'), 'el nombre está, escrito como texto');
    }
    // En el globito (data-tip) y en los atributos, las comillas también van escapadas.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(!/title="[^"]*"[^ >]/.test(r.tabla.replace(/title="[^"]*"/g, 'title=""')));
    // Las notas y los avisos son texto (el panel los escapa): llevan el nombre tal cual, sin HTML armado.
    const sueltos = r.notas.concat(r.avisos).join('\n');
    assert.ok(sueltos.includes(malo));
    assert.ok(!/<(?!img src=x onerror=alert\(1\)> ")/.test(sueltos.split(malo).join('')));
  }
});

test('el ancho: de 320 a 1800 px nada se sale del dibujo, y a 360 la tabla deja lo esencial', () => {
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
  for (const [c, ancho] of [100, 320, 360, 560, 720, 1000, 1400, 1800, 5000].flatMap((a) => [[ctx, a], [ctxBorde, a]])) {
    const r = IND.dibujar(IND.analizar(c, OP()), { ancho, op: OP() });
    const W = Math.max(320, Math.min(1800, ancho));
    assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '"'));
    for (const t of textos(r.svg)) {
      const w = A.anchoTexto(t.t, t.tam);
      const izq = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
      assert.ok(izq >= -1 && izq + w <= W + 1, '«' + t.t + '» se sale a ' + ancho + ' px (' + izq.toFixed(0) + ' a ' + (izq + w).toFixed(0) + ')');
      assert.ok(t.y > 0 && t.y <= r.alto, '«' + t.t + '» se sale por arriba o por abajo');
    }
    for (const m of r.svg.matchAll(/ x[12]?="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= -2 && Number(m[1]) <= W + 2, 'una marca se sale: ' + m[0]);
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
    // Las barras nunca pasan de 24 px de alto.
    for (const m of r.svg.matchAll(/<path d="M[\d.]+,([\d.]+)H[^"]*V([\d.]+)/g)) assert.ok(Number(m[2]) - Number(m[1]) <= 24);
  }
  // La tabla: a cada ancho, las columnas que entran; lo demás, en el globito del índice.
  // (Los encabezados largos traen guiones invisibles para partirse; se sacan para leerlos.)
  const G = String.fromCharCode(173);
  const sinGuiones = (s) => s.split(G).join('');
  for (const ancho of [360, 720, 1400]) {
    const crudo = IND.dibujar(IND.analizar(ctx, OP()), { ancho, op: OP() }).tabla;
    assert.ok(crudo.includes('>Las' + G + 'pey' + G + 'res<') || ancho < 600, 'Laspeyres se puede partir a ' + ancho);
    assert.ok(!new RegExp('title="[^"]*' + G).test(crudo), 'un globito con guion invisible a ' + ancho);
  }
  const tablaA = (ancho) => sinGuiones(IND.dibujar(IND.analizar(ctx, OP()), { ancho, op: OP() }).tabla);
  const cols = (t) => [...t.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
  const angosta = tablaA(360);
  assert.deepEqual(cols(angosta), ['#', 'Cliente', 'Índice', 'Plata', 'Confianza']);
  assert.match(angosta, /title="Paasche\. Paasche [\d,]+ · Laspeyres [\d,]+ · Fisher [\d,]+ · Regresión [\d,]+ · Margen 90%: [\d,]+ a [\d,]+ · Base: [\d.]+ bultos"/);
  const media = tablaA(720);
  assert.deepEqual(cols(media), ['#', 'Cliente', 'Índice', 'Paasche', 'Laspeyres', 'Fisher', 'Regresión', 'Plata', 'Confianza']);
  assert.match(media, /title="Paasche\. [^"]*Margen 90%: [\d,]+ a [\d,]+ · Base: [\d.]+ bultos"/);
  const ancha = tablaA(1400);
  assert.deepEqual(cols(ancha), ['#', 'Cliente', 'Índice', 'Paasche', 'Laspeyres', 'Fisher', 'Regresión', 'Margen 90%',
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

// ══ LA HERRAMIENTA EN EL CATÁLOGO ════════════════════════════════════════════════
test('la herramienta: lo que el panel necesita para armarla, y sus valores por defecto', async () => {
  assert.equal(IND.id, 'indice');
  assert.equal(IND.grupo, 'precio');
  assert.equal(IND.orden, 4);
  assert.equal('pendiente' in IND, false);
  assert.deepEqual(IND.usa, ['momento', 'base']);
  const c = Object.fromEntries(IND.controles.map((x) => [x.id, x]));
  assert.deepEqual(c.formula.opciones.map((o) => o.v), ['paasche', 'laspeyres', 'fisher', 'cpd']);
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
