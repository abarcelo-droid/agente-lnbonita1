// ══ COMPARADOR · ANÁLISIS DE CLIENTES: MISMO LOTE, DISTINTO CLIENTE (V1165) ══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano, es lo que hace valedera la comparación por
// lote y lo que el manual («Cómo se lee») afirma de ella:
//   · el lote es la partida + el producto: otra partida u otro envase no es la misma fruta;
//   · el punto va contra el promedio del lote, el índice contra los DEMÁS sin él;
//   · un lote vendido en más de 7 días se compara semana por semana;
//   · lo sin precio cuenta en los bultos y nunca en el precio;
//   · lo dudoso va hueco, nada desaparece sin decirlo, y lo que trae el Excel no se cuela;
//   · con clusters (V1166): cada cluster contra los clientes que no están en él, un cliente de dos
//     clusters cuenta una vez, «sólo los del cluster X» y el piso de la casualidad de los clientes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const L = await imp('src/servicios/sg_precios_h_lote.js');
const LOTE = L.default;
const CAT = await imp('src/servicios/sg_precios_herramientas.js');

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: 'P1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const correr = (filas, op = {}, opc = {}) => {
  const ctx = A.armarContexto(filas, opc);
  const o = CAT.opcionesDe(LOTE, op);
  const d = LOTE.analizar(ctx, o);
  return { ctx, d, op: o, r: (ancho = 900) => LOTE.dibujar(d, { ancho, op: o, ctx }) };
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
const cli = (d, k) => d.clientes.find((c) => c.clave === k);
const enLote = (l, k) => l.clientes.find((c) => c.clave === k);

// ── Leer el dibujo: los puntos, las barras, la línea de referencia, los textos ──────
const desEsc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function puntos(svg) {
  const re = /<g class="cpr-m" data-tip="[^"]*" data-clave="([^"]*)"><circle cx="([\d.-]+)" cy="([\d.-]+)" r="7" fill="#fff"\/><circle cx="[\d.-]+" cy="[\d.-]+" r="(\d+)" fill="([^"]+)"/g;
  return [...svg.matchAll(re)].map((m) => ({ clave: desEsc(m[1]), x: Number(m[2]), y: Number(m[3]), r: Number(m[4]), fill: m[5] }));
}
function barras(svg) {
  const re = /<g class="cpr-m" data-tip="[^"]*" data-clave="([^"]*)"><path d="([^"]+)" fill="([^"]+)"(?: stroke="([^"]+)")?/g;
  return [...svg.matchAll(re)].map((m) => {
    const xs = [];
    for (const t of m[2].match(/[MHVQ][^MHVQZ]*/g)) {
      const n = t.slice(1).split(/[ ,]/).filter(Boolean).map(Number);
      if (t[0] === 'M') xs.push(n[0]); else if (t[0] === 'H') xs.push(n[0]); else if (t[0] === 'Q') xs.push(n[0], n[2]);
    }
    return { clave: desEsc(m[1]), x0: Math.min(...xs), x1: Math.max(...xs), fill: m[3], stroke: m[4] || null };
  });
}
const xRef = (svg) => Number(/<line x1="([\d.-]+)" y1="[\d.-]+" x2="[\d.-]+" y2="[\d.-]+" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"\/>/.exec(svg)[1]);
function textos(svg) {
  const re = /<text x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"([^>]*)>([^<]*)<\/text>/g;
  return [...svg.matchAll(re)].map((m) => ({ x: Number(m[1]), y: Number(m[2]), tam: Number(m[3]),
    ancla: (/ text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start', peso: Number((/ font-weight="(\d+)"/.exec(m[4]) || [])[1] || 400), s: desEsc(m[5]) }));
}
// Lotes P1..Pn, cada uno con los clientes que se pidan (q y precio por cliente).
function lotes(n, f) {
  const out = [];
  for (let i = 0; i < n; i++) for (const r of f(i)) out.push(R({ partida: 'P' + (i + 1), remito: 'R' + i + r.cliente, ...r }));
  return out;
}

// ── LA REGLA: LA MISMA FRUTA, CONTRA LOS DEMÁS ─────────────────────────────────────
test('cada renglón es un lote y cada punto un cliente: el punto contra el promedio del lote, el índice contra los demás sin él', () => {
  // Partida P1, el mismo día: A 10 bultos a 110, B 10 a 100, C 20 a 90.
  // Promedio del lote: (1.100 + 1.000 + 1.800) / 40 = 97,5.
  const { d, r } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', cantidad: 20, precio: 90 })]);
  assert.equal(d.lotes.length, 1);
  const l = d.lotes[0];
  assert.equal(l.partida, 'P1');
  assert.equal(l.nP, 3);
  cerca(l.promedio, 97.5);
  assert.equal(l.min, 90);
  assert.equal(l.max, 110);
  cerca(l.dif, 20 / 97.5 * 100);                       // (máximo − mínimo) / promedio
  cerca(enLote(l, 'A').pos, (110 / 97.5 - 1) * 100);   // +12,8% contra el promedio del lote
  cerca(enLote(l, 'C').pos, (90 / 97.5 - 1) * 100);    // -7,7%
  // El índice: contra los DEMÁS, sin él. Para A, los demás son B y C: (1.000 + 1.800) / 30.
  cerca(cli(d, 'A').indice, 1100 / (2800 / 30 * 10) * 100);
  cerca(cli(d, 'B').indice, 1000 / (2900 / 30 * 10) * 100);
  cerca(cli(d, 'C').indice, 1800 / (2100 / 20 * 20) * 100);   // 85,7: los demás pagaron 105
  cerca(cli(d, 'C').plata, 1800 - 2100);
  // El dibujo: un renglón, tres puntos, cada uno con su globito y su ficha.
  const g = r();
  assert.equal((g.svg.match(/<g data-tip="[^"]*"><rect x="0"/g) || []).length, 1, 'un renglón por lote');
  assert.deepEqual(puntos(g.svg).map((p) => p.clave).sort(), ['A', 'B', 'C']);
});

test('la partida manda: el mismo producto, el mismo día, de otra partida no se pone cara a cara', () => {
  const filas = [R({ cliente: 'A', partida: 'P1', precio: 110 }), R({ cliente: 'B', partida: 'P2', precio: 100 })];
  const { ctx, d, r } = correr(filas);
  assert.equal(d.lotes.length, 0);
  // La base (el mismo producto en la misma semana) sí los compara: acá no, no es la misma fruta.
  cerca(A.comparables(ctx).get('A').indice, 110);
  assert.match(d.vacio.titulo, /Cada partida se vendió a un solo cliente/);
  const g = r();
  assert.match(g.vacio.texto, /^Hay 2 lotes con precio y cada uno lo llevó un solo cliente: no hay con quién ponerlo cara a cara\./);
  // Nada desaparece: los dos van a la tabla con su motivo.
  assert.equal((g.tabla.match(/nadie más llevó sus lotes con precio/g) || []).length, 2);
});

test('el producto también: la misma partida de otro producto es otro lote', () => {
  const { d } = correr([R({ cliente: 'A', producto: 'CAJA 5', precio: 100 }), R({ cliente: 'B', producto: 'CAJA 10', precio: 200 })]);
  assert.equal(d.lotes.length, 0);
  assert.equal(d.resumen.lotesConPrecio, 2);
});

test('lo sin precio todavía cuenta en los bultos del lote y nunca en su precio', () => {
  // A: 10 a 110 y 30 sin precio; B: 10 a 100; C: sólo 5 sin precio.
  const { d, r } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'A', remito: 'R2', cantidad: 30, precio: 0, total: 0 }),
    R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', cantidad: 5, precio: 0, total: 0 })]);
  const l = d.lotes[0];
  assert.equal(l.q, 55, 'los bultos del lote cuentan todo');
  assert.equal(l.qP, 20, 'el precio, sólo lo que tiene precio');
  assert.equal(enLote(l, 'A').precio, 110, 'los 30 bultos en $0 no le bajan el precio');
  assert.equal(enLote(l, 'A').qSin, 30);
  cerca(cli(d, 'A').indice, 110);
  assert.equal(enLote(l, 'C'), undefined, 'sin precio no hay punto');
  assert.deepEqual(l.sinPrecio.map((x) => x.clave), ['C']);
  assert.equal(d.afuera.find((x) => x.clave === 'C').motivo, 'todo sin precio todavía');
  const g = r();
  assert.equal(puntos(g.svg).filter((p) => p.clave === 'C').length, 0);
  assert.match(g.tabla, /title="20 bultos con precio y 35 sin precio"/);
  assert.match(g.tabla, /<span>C<\/span>sin precio/);
  // Y en «Sin comparar», con sus bultos y el motivo.
  assert.match(g.tabla, /Sin comparar<\/div><table class="cpr-at">[\s\S]*data-clave="C">C<\/a><\/td><td style="text-align:right" title="0 con precio y 5 sin precio">5<\/td><td style="text-align:left"><div class="cpr-lote-l">todo sin precio todavía<\/div>/);
});

// ── EL MOMENTO ADENTRO DEL LOTE ────────────────────────────────────────────────────
test('con «todo el lote», un lote vendido en más de 7 días se compara semana por semana', () => {
  // P1: A el lunes 2/11 a 120, B el martes 3/11 a 100, C el viernes 20/11 a 60. Del 2 al 20
  // son 18 días: si se comparara todo junto, C «pagaría menos» por comprar en el pico.
  const { d, r } = correr([R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-03', precio: 100 }),
    R({ cliente: 'C', fecha: '2026-11-20', precio: 60 })]);
  assert.equal(d.lotes.length, 1);
  assert.equal(d.lotes[0].partido, true);
  assert.equal(d.lotes[0].ventana, '2026-11-02');
  cerca(cli(d, 'A').indice, 120);
  cerca(cli(d, 'B').indice, 100 / 120 * 100);
  assert.equal(cli(d, 'C'), undefined);
  assert.equal(d.afuera.find((x) => x.clave === 'C').motivo, 'otros llevaron sus lotes, pero no en la misma semana');
  assert.equal(d.resumen.lotesPartidos, 1);
  assert.ok(r().notas.includes('**1 lote** con dos clientes o más se vendió a lo largo de más de 7 días: se compara semana por semana, para que no gane el que compró cuando el mercado estaba más alto.'));
  // El corte: del día 0 al 6 (7 días) se compara entero; del 0 al 7 (8 días) ya se parte.
  const entero = correr([R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-08', precio: 100 })]).d;
  assert.equal(entero.lotes[0].partido, false);
  const partido = correr([R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-09', precio: 100 })]).d;
  assert.equal(partido.lotes.length, 0, '2/11 y 9/11 son 8 días y dos semanas distintas');
  assert.equal(L.DIAS_LOTE, 7);
});

test('un lote vendido en pocos días se compara entero aunque cruce un lunes; «misma semana» y «mismo día» lo parten', () => {
  // Viernes 6/11 y martes 10/11: 5 días, pero dos semanas distintas.
  const filas = [R({ cliente: 'A', fecha: '2026-11-06', precio: 110 }), R({ cliente: 'B', fecha: '2026-11-10', precio: 100 })];
  const lote = correr(filas).d;
  assert.equal(lote.lotes.length, 1);
  cerca(cli(lote, 'A').indice, 110);
  const sem = correr(filas, { dentro: 'semana' });
  assert.equal(sem.d.lotes.length, 0);
  assert.match(sem.d.vacio.titulo, /Ningún lote se vendió a dos clientes en la misma semana/);
  assert.match(sem.d.vacio.texto, /Probá con «todo el lote»/);
  // El mismo día es lo más estricto: dos días distintos de la misma semana no se comparan.
  const mismaSemana = [R({ cliente: 'A', fecha: '2026-11-03', precio: 110 }), R({ cliente: 'B', fecha: '2026-11-04', precio: 100 })];
  assert.equal(correr(mismaSemana, { dentro: 'semana' }).d.lotes.length, 1);
  assert.equal(correr(mismaSemana, { dentro: 'dia' }).d.lotes.length, 0);
  assert.equal(correr([...mismaSemana, R({ cliente: 'C', fecha: '2026-11-04', precio: 90 })], { dentro: 'dia' }).d.lotes.length, 1);
});

// ── EL ÍNDICE DE LOTE ──────────────────────────────────────────────────────────────
test('el índice de lote suma la canasta del cliente: lo que pagó contra lo que habrían pagado los demás', () => {
  // A en P1: 10 a 110 (B pagó 100). A en P2: 30 a 90 (C pagó 100).
  // Pagó 1.100 + 2.700 = 3.800; a precio de los demás, 1.000 + 3.000 = 4.000 → 95.
  const { d } = correr([R({ cliente: 'A', partida: 'P1', precio: 110 }), R({ cliente: 'B', partida: 'P1', precio: 100 }),
    R({ cliente: 'A', partida: 'P2', remito: 'R2', cantidad: 30, precio: 90 }), R({ cliente: 'C', partida: 'P2', precio: 100 })]);
  const a = cli(d, 'A');
  cerca(a.indice, 95);
  cerca(a.plata, -200);
  assert.equal(a.nLotes, 2);
  assert.equal(a.qComp, 40);
});

test('el grande no se esconde: su índice va contra los demás aunque el lote sea casi todo suyo', () => {
  // A se lleva 1.000 bultos a 90; B y C, 10 cada uno a 100. El promedio del lote es casi el de A
  // (90,2), así que su punto queda pegado al cero; su índice dice la verdad: 10% menos.
  const { d } = correr([R({ cliente: 'A', cantidad: 1000, precio: 90 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 100 })]);
  cerca(cli(d, 'A').indice, 90);
  const pos = enLote(d.lotes[0], 'A').pos;
  assert.ok(pos < 0 && pos > -0.3, 'en el gráfico queda cerca del promedio: ' + pos);
  cerca(enLote(d.lotes[0], 'A').vsOtros, -10);
  cerca(cli(d, 'B').indice, 100 / ((90000 + 1000) / 1010) * 100);
});

// ── CUÁNTO CREERLE ─────────────────────────────────────────────────────────────────
test('cuánto creerle: firme si el margen no toca el 100, poca base con menos de 3 lotes o 20 bultos, y la barra va hueca', () => {
  // A, en 6 lotes de 10 bultos, paga 108 a 110 contra B a 100. D, en sólo 2 lotes, paga 120.
  const filas = lotes(6, (i) => [{ cliente: 'A', precio: 108 + (i % 3) }, { cliente: 'B', precio: 100 }])
    .concat(lotes(2, (i) => [{ cliente: 'D', precio: 120 }, { cliente: 'E', precio: 100 }]).map((r) => ({ ...r, partida: 'Q' + r.partida })));
  const { d, r } = correr(filas, { vista: 'clientes' });
  const a = cli(d, 'A');
  assert.ok(a.ic && a.ic.lo > 100, 'paga más en todos sus lotes: el margen no toca el 100');
  assert.equal(a.firme, true);
  assert.equal(a.pocaBase, false);
  assert.equal(a.solido, true);
  const dd = cli(d, 'D');
  assert.equal(dd.nLotes, 2);
  assert.equal(dd.pocaBase, true, 'dos lotes no alcanzan');
  assert.equal(dd.ic, null, 'con dos lotes no hay margen');
  assert.equal(dd.solido, false);
  // Con 3 lotes pero 15 bultos también es poca base.
  const chico = correr(lotes(3, () => [{ cliente: 'F', cantidad: 5, precio: 110 }, { cliente: 'G', precio: 100 }])).d;
  assert.equal(cli(chico, 'F').qComp, 15);
  assert.equal(cli(chico, 'F').pocaBase, true);
  assert.equal(A.MIN_CELDAS, 3);
  assert.equal(A.MIN_BULTOS_COMPARABLES, 20);
  // Repetible: el mismo dato, el mismo margen.
  assert.deepEqual(correr(filas).d.clientes.find((c) => c.clave === 'A').ic, a.ic);
  // La barra: llena si es firme, hueca si es dudosa.
  const b = Object.fromEntries(barras(r().svg).map((x) => [x.clave, x]));
  assert.equal(b.A.fill, A.COLOR.mas);
  assert.equal(b.A.stroke, null);
  assert.equal(b.D.fill, '#fff');
  assert.equal(b.D.stroke, A.COLOR.mas);
  // Con base de sobra pero una diferencia que va y viene (un lote 10% más, otro 10% menos), el
  // margen toca el 100: «puede ser casualidad», y la barra también va hueca.
  const vaiven = correr(lotes(6, (i) => [{ cliente: 'G', precio: i % 2 ? 112 : 90 }, { cliente: 'H', precio: 100 }]), { vista: 'clientes' });
  const gg = cli(vaiven.d, 'G');
  assert.equal(gg.pocaBase, false);
  assert.ok(gg.ic && gg.ic.lo < 100 && gg.ic.hi > 100, 'el margen cruza el 100');
  assert.equal(gg.firme, false);
  const bg = barras(vaiven.r().svg).find((x) => x.clave === 'G');
  assert.equal(bg.fill, '#fff');
  assert.match(vaiven.r().tabla, /data-clave="G">G<\/a>[\s\S]*?Puede ser casualidad/);
});

// ── EL DIBUJO ──────────────────────────────────────────────────────────────────────
test('el punto va a la derecha si pagó más que el promedio del lote y a la izquierda si pagó menos; la línea va del mínimo al máximo', () => {
  const { r } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', cantidad: 20, precio: 90 })]);
  const g = r(900);
  const p = Object.fromEntries(puntos(g.svg).map((x) => [x.clave, x]));
  const x0 = xRef(g.svg);
  assert.ok(p.A.x > x0 && p.B.x > x0 && p.C.x < x0, 'A y B arriba del promedio (97,5), C abajo');
  assert.ok(p.A.x > p.B.x);
  assert.equal(p.A.fill, A.COLOR.mas);
  assert.equal(p.C.fill, A.COLOR.menos);
  assert.ok(p.A.r >= 4, 'puntos de 8 px o más');
  const linea = /<line x1="([\d.-]+)" x2="([\d.-]+)" y1="[\d.-]+" y2="[\d.-]+" stroke="#8a94a3" stroke-width="2"/.exec(g.svg);
  cerca(Number(linea[1]), p.C.x, 0.11);
  cerca(Number(linea[2]), p.A.x, 0.11);
  // El cero es el promedio del lote, con su nombre y su número.
  assert.ok(textos(g.svg).some((t) => t.s === 'Promedio del lote = 0%'));
  // La escala: 12,8% más → hasta ±15%; las marcas, redondas y con signo.
  assert.equal(g.datos.escala, 15);
  assert.ok(textos(g.svg).some((t) => t.s === '+10%') && textos(g.svg).some((t) => t.s === '-10%'));
  // Dos precios iguales caen en el cero, en gris («igual al promedio»), y la leyenda lo dice.
  const igual = correr([R({ cliente: 'A', precio: 100 }), R({ cliente: 'B', precio: 100 })]).r();
  assert.ok(puntos(igual.svg).every((x) => x.fill === A.COLOR.neutro));
  assert.ok(igual.leyenda.some((x) => x.t === 'Igual al promedio'));
});

test('el gráfico de lotes muestra los 25 de más bultos (primero los de los elegidos) y dice cuántos más hay en la tabla', () => {
  // 30 lotes de A contra B, cada uno con más bultos que el anterior; Z (elegido) sólo en el más chico.
  const filas = lotes(30, (i) => [{ cliente: 'A', cantidad: 10 + i, precio: 105 }, { cliente: 'B', cantidad: 10 + i, precio: 100 }]);
  filas.push(R({ cliente: 'Z', partida: 'P1', remito: 'RZ', precio: 95 }));
  const { d, r } = correr(filas, {}, { seguidos: ['Z'] });
  assert.equal(d.lotes.length, 30);
  assert.equal(d.lotes[0].partida, 'P1', 'el lote del elegido va primero aunque sea el más chico');
  assert.deepEqual(d.lotes.slice(1, 4).map((l) => l.partida), ['P30', 'P29', 'P28'], 'después, de más a menos bultos');
  const g = r(1000);
  assert.equal(g.datos.dibujados.length, 25);
  assert.equal((g.svg.match(/<g data-tip="[^"]*"><rect x="0"/g) || []).length, 25);
  assert.ok(textos(g.svg).some((t) => t.s === 'y 5 lotes más en la tabla'));
  assert.ok(g.notas.some((n) => /Se dibujan los 25 lotes con más bultos compartidos, empezando por los que llevó algún cliente elegido; y 5 lotes más en la tabla/.test(n)));
  assert.equal((g.tabla.match(/<b>P\d+<\/b>/g) || []).length, 30, 'la tabla los tiene todos');
  // El elegido va con su nombre.
  assert.ok(textos(g.svg).some((t) => t.s === 'Z'));
  assert.equal(L.MAX_LOTES_GRAFICO, 25);
});

test('la tabla de lotes tiene techo, y lo que no entra se dice', () => {
  const filas = lotes(L.MAX_LOTES_TABLA + 1, (i) => [{ cliente: 'A', cantidad: 10 + i, precio: 105 }, { cliente: 'B', precio: 100 }]);
  const g = correr(filas).r();
  assert.equal((g.tabla.match(/<b>P\d+<\/b>/g) || []).length, L.MAX_LOTES_TABLA);
  assert.match(g.tabla, /Y 1 lote más, de menos bultos: achicá las fechas o elegí una familia para verlos/);
});

test('en Clientes, cada barra sale del 100: a la derecha el que paga más que los demás, a la izquierda el que paga menos', () => {
  const filas = lotes(4, () => [{ cliente: 'A', precio: 110 }, { cliente: 'B', precio: 100 }, { cliente: 'C', precio: 90 }]);
  const { d, r } = correr(filas, { vista: 'clientes' }, { seguidos: ['C'] });
  assert.deepEqual(d.clientes.map((c) => c.clave), ['A', 'B', 'C'], 'ordenados del que más paga al que menos');
  const g = r(900);
  const x100 = xRef(g.svg);
  const b = Object.fromEntries(barras(g.svg).map((x) => [x.clave, x]));
  cerca(b.A.x0, x100, 0.11);
  assert.ok(b.A.x1 > x100);
  cerca(b.C.x1, x100, 0.11);
  assert.ok(b.C.x0 < x100);
  assert.equal(b.C.fill, A.COLOR.menos);
  // 105 = 5% más: A pagó 110 contra 95 de los demás.
  cerca(cli(d, 'A').indice, 110 / 95 * 100);
  assert.ok(textos(g.svg).some((t) => t.s === 'Los demás = 100'));
  assert.ok(textos(g.svg).some((t) => t.s === A.fmtIndice(cli(d, 'A').indice)), 'el número en la punta');
  assert.ok(textos(g.svg).some((t) => t.s === '4 lotes'));
  // El nombre del elegido va en negrita y también abre su ficha.
  assert.match(g.svg, /<g class="cpr-m" data-tip="[^"]*" data-clave="C"><text [^>]*font-weight="700"[^>]*>C<\/text>/);
});

test('un clic en un punto, una barra o un nombre de la tabla abre la ficha: todos llevan data-clave y globito', () => {
  const filas = lotes(3, () => [{ cliente: 'A', precio: 110 }, { cliente: 'B', precio: 100 }]);
  for (const vista of ['lotes', 'clientes']) {
    const g = correr(filas, { vista }).r();
    for (const k of ['A', 'B']) {
      assert.match(g.svg, new RegExp('<g class="cpr-m" data-tip="[^"]+" data-clave="' + k + '">'), vista + ': ' + k + ' sin marca con ficha');
      assert.match(g.tabla, new RegExp('<a class="cpr-at-cli" data-clave="' + k + '">'), vista + ': ' + k + ' sin nombre en la tabla');
    }
  }
});

test('en un teléfono la tabla esconde las columnas de apoyo y deja quién pagó más y cuánto', () => {
  // La marca `chica: false` de tablaHtml (la de la base): con menos de TABLA_ANGOSTA px se sacan.
  const { r } = correr(lotes(3, () => [{ cliente: 'A', precio: 110 }, { cliente: 'B', precio: 100 }]));
  const encabezados = (g, cls) => [...new RegExp('<div class="' + cls + '"><table[\\s\\S]*?</thead>').exec(g.tabla)[0].matchAll(/<th [^>]*>([^<]*)<\/th>/g)]
    .map((m) => m[1].replace(/\u00ad/g, ''));
  const margen = 'Margen ' + A.fmtPct(A.NIVEL_MARGEN * 100);
  const ancha = r(900), tel = r(360);
  assert.deepEqual(encabezados(ancha, 'cpr-lote-tl'), ['Lote', 'Clientes (contra el promedio del lote)', 'Bultos', 'Mínimo', 'Máximo', 'Diferencia']);
  assert.deepEqual(encabezados(ancha, 'cpr-lote-tc'), ['Cliente', 'Lotes', 'Bultos comparados', 'Índice', margen, 'De más / de menos', 'Confianza']);
  assert.deepEqual(encabezados(tel, 'cpr-lote-tl'), ['Lote', 'Clientes (contra el promedio del lote)', 'Diferencia']);
  assert.deepEqual(encabezados(tel, 'cpr-lote-tc'), ['Cliente', 'Índice', 'De más / de menos', 'Confianza']);
  // Y cada renglón lleva las mismas celdas que su encabezado (nada corrido de columna).
  for (const g of [ancha, tel]) {
    for (const cls of ['cpr-lote-tl', 'cpr-lote-tc']) {
      const t = new RegExp('<div class="' + cls + '">([\\s\\S]*?)</table>').exec(g.tabla)[1];
      const n = encabezados(g, cls).length;
      assert.equal((t.match(/<col[ >]/g) || []).length, n);
      for (const tr of t.split('<tbody>')[1].split('</tr>').filter((x) => x.includes('<td'))) assert.equal((tr.match(/<td/g) || []).length, n, cls);
    }
  }
  assert.ok(!/@container/.test(tel.tabla), 'sin consulta de contenedor propia: la de la base');
});

test('el margen de error es el de la base: el mismo método, al 95%, y nunca «90%» escrito a mano', () => {
  // A paga 106 a 111 contra B a 100, en 6 lotes de 3 semanas distintas (dos lotes por semana).
  const sem = ['2026-11-02', '2026-11-09', '2026-11-16'];
  const filas = lotes(6, (i) => [{ cliente: 'A', fecha: sem[i >> 1], precio: 106 + i }, { cliente: 'B', fecha: sem[i >> 1], precio: 100 }]);
  const { d, r } = correr(filas, { vista: 'clientes' });
  const a = cli(d, 'A');
  assert.equal(a.ic.nivel, A.NIVEL_MARGEN);
  assert.equal(A.NIVEL_MARGEN, 0.95);
  // Lo que se sortea: lo de A en cada lote, puesto en su semana; con 3 semanas, semanas enteras.
  assert.equal(a.ic.porVentanas, true, 'tres semanas: se sortean semanas enteras');
  const unidades = (k) => d.lotes.flatMap((l) => l.clientes.filter((c) => c.clave === k).map((c) => ({
    lote: l.lote, ventana: A.ventanaDe(l.d0, 'semana'), imp: c.imp, aRef: c.ref * c.qP, qP: c.qP })));
  const disp = A.dispersion(['A', 'B'].map(unidades));
  assert.deepEqual(d.dispersion, disp);
  assert.deepEqual(a.ic, A.margenIndice(unidades('A'), { semilla: A.hashTexto('A'), sigma: disp }), 'margenIndice de la base, con el piso de la cartera');
  // Sin el piso de la cartera el margen no es nunca más ancho.
  const sinPiso = A.margenIndice(unidades('A'), { semilla: A.hashTexto('A') });
  assert.ok(a.ic.hi - a.ic.lo >= sinPiso.hi - sinPiso.lo - 1e-9);
  // En pantalla: «Margen de error: entre X y Y (19 de cada 20 veces)» y la columna «Margen 95%».
  const g = r(900);
  const tip = desEsc(/<g class="cpr-m" data-tip="([^"]*)" data-clave="A">/.exec(g.svg)[1]);
  assert.ok(tip.includes('Margen de error: entre ' + A.fmtIndice(a.ic.lo) + ' y ' + A.fmtIndice(a.ic.hi) + ' (' + A.nivelTxt() + ')'), tip);
  assert.ok(g.tabla.includes('>Margen ' + A.fmtPct(A.NIVEL_MARGEN * 100) + '<'));
  for (const s of [g.svg, g.tabla, JSON.stringify(g.kpis), JSON.stringify(g.notas), JSON.stringify(g.avisos), JSON.stringify(g.leyenda), JSON.stringify(LOTE.comoSeLee)]) {
    assert.ok(!/(^|[^\d,.])90\s?%|9 de cada 10/.test(s), 'dice «90%»: ' + (/.{0,40}(90\s?%|9 de cada 10).{0,20}/.exec(s) || [])[0]);
  }
});

test('provisorio: si le falta liquidar más de la mitad de lo que se llevó, la barra va hueca y se dice', () => {
  // P va en 4 lotes a 110 contra Q a 100 (40 bultos con precio), y además se llevó 41 sin precio.
  const filas = lotes(4, () => [{ cliente: 'P', precio: 110 }, { cliente: 'Q', precio: 100 }]);
  filas.push(R({ cliente: 'P', partida: 'P1', remito: 'RS', cantidad: 41, precio: 0, total: 0 }));
  const { d, r } = correr(filas, { vista: 'clientes' });
  const p = cli(d, 'P');
  assert.equal(p.pocaBase, false);
  assert.equal(p.firme, true, 'paga 10% más en todos: firme');
  assert.equal(p.provisorio, true, '40 con precio de 81: menos de la mitad');
  assert.equal(p.solido, false);
  cerca(p.indice, 110, 1e-9);
  const g = r(900);
  const b = barras(g.svg).find((x) => x.clave === 'P');
  assert.equal(b.fill, '#fff', 'hueca');
  assert.match(g.tabla, /data-clave="P">P<\/a>[\s\S]*?Provisorio/);
  assert.match(desEsc(/<g class="cpr-m" data-tip="([^"]*)" data-clave="P">/.exec(g.svg)[1]), /⚠ Provisorio: 51% de sus bultos todavía no tiene precio/);
  // Con 40 sin precio (la mitad justa) todavía no es provisorio.
  filas[filas.length - 1] = R({ cliente: 'P', partida: 'P1', remito: 'RS', cantidad: 40, precio: 0, total: 0 });
  assert.equal(cli(correr(filas).d, 'P').provisorio, false);
  assert.equal(A.COBERTURA_MINIMA, 0.5);
});

test('«más de la mitad de las barras son huecas» cuenta sólo las barras que se dibujan', () => {
  // B lleva 100 en todos los lotes. S1..S30: 6 lotes cada uno, pagan 110 a 112 (firmes, con base).
  // H1..H40: un solo lote de 5 bultos cada uno (poca base). Se dibujan 30: B y los S de más bultos.
  const filas = [];
  for (let s = 1; s <= 30; s++) {
    for (let i = 0; i < 6; i++) {
      const partida = 'S' + s + '-' + i;
      filas.push(R({ cliente: 'S' + s, partida, remito: partida + 'a', cantidad: 10 + s, precio: 110 + (i % 3) }), R({ cliente: 'B', partida, remito: partida + 'b', precio: 100 }));
    }
  }
  for (let h = 1; h <= 40; h++) {
    const partida = 'H' + h;
    filas.push(R({ cliente: 'H' + h, partida, remito: partida + 'a', cantidad: 5, precio: 105 }), R({ cliente: 'B', partida, remito: partida + 'b', precio: 100 }));
  }
  const { d, r } = correr(filas, { vista: 'clientes' });
  assert.equal(d.clientes.length, 71);
  assert.ok(d.clientes.filter((c) => !c.solido).length > d.clientes.length / 2, 'en total, más de la mitad son dudosos');
  const g = r(900);
  assert.equal(g.datos.dibujados.length, L.MAX_CLIENTES_GRAFICO);
  const dib = d.clientes.filter((c) => g.datos.dibujados.includes(c.clave));
  assert.ok(dib.filter((c) => !c.solido).length <= dib.length / 2, 'de las dibujadas, no');
  assert.ok(!g.avisos.some((a) => /Más de la mitad de las barras/.test(a)), 'el aviso no habla de barras que no se ven');
  // Y con las dibujadas huecas, sí avisa.
  const pocas = correr(lotes(3, () => [{ cliente: 'A', cantidad: 5, precio: 110 }, { cliente: 'B', cantidad: 5, precio: 100 }]), { vista: 'clientes' }).r();
  assert.ok(pocas.avisos.some((a) => /Más de la mitad de las barras son \*\*huecas\*\*/.test(a)));
});

test('cómo se lee: los números del texto son los del código', () => {
  const txt = LOTE.comoSeLee.join(' ');
  assert.match(txt, new RegExp('más de ' + L.DIAS_LOTE + ' días'));
  assert.match(txt, new RegExp('menos de ' + A.MIN_CELDAS + ' lotes o de ' + A.MIN_BULTOS_COMPARABLES + ' bultos'));
  assert.equal(A.COBERTURA_MINIMA, 0.5, 'el texto dice «más de la mitad»');
  assert.match(txt, /más de la mitad de lo que llevó todavía sin precio/);
  assert.match(txt, /la misma partida del mismo producto en el mismo envase/);
});

// ── EL ENVASE Y UN CASO A MANO ─────────────────────────────────────────────────────
test('el envase también: la misma partida y el mismo producto en otra caja es otro lote; la misma caja escrita distinto, no', () => {
  const base = { familia: 'DURAZNO', producto: 'AMARILLO' };
  const otro = correr([R({ ...base, cliente: 'A', envase: 'CAJA 5 KG', precio: 100 }), R({ ...base, cliente: 'B', envase: 'CAJA 10 KG', precio: 200 })]).d;
  assert.equal(otro.lotes.length, 0, 'caja de 5 y de 10: no es el mismo bulto');
  assert.equal(otro.resumen.lotesConPrecio, 2);
  const igual = correr([R({ ...base, cliente: 'A', envase: 'CAJA 5 KG.', precio: 110 }), R({ ...base, cliente: 'B', envase: 'CAJA CARTON 5KG', precio: 100 })]).d;
  assert.equal(igual.lotes.length, 1, '«CAJA 5 KG.» y «CAJA CARTON 5KG» son la misma caja');
  cerca(cli(igual, 'A').indice, 110);
});

test('un caso a mano: dos envases, un lote partido por semana y uno con consignación', () => {
  // Partida « L7 » (con espacios: la base la recorta), DURAZNO AMARILLO.
  //   A: CAJA 10 KG, lunes 16/11, 8 a 150 (1.200).   B: CAJA CARTON 10KG, 18/11, 12 a 140 (1.680) y 13 sin precio.
  //   C: CAJA 10 KG, 19/11, 20 a 130 (2.600).         D: BIN, 18/11, 2 a 900 (otro lote, solo).
  //   E: CAJA 10 KG, 30/11, 10 a 100: el lote va del 16 al 30 (14 días) → se parte por semana y E queda solo.
  const f = (cliente, envase, fecha, cantidad, precio) => R({ cliente, remito: cliente + fecha + envase, fecha, partida: ' L7 ',
    familia: 'DURAZNO', producto: 'AMARILLO', envase, cantidad, precio });
  const { d, r } = correr([f('A', 'CAJA 10 KG', '2026-11-16', 8, 150), f('B', 'CAJA CARTON 10KG', '2026-11-18', 12, 140),
    f('B', 'CAJA CARTON 10KG', '2026-11-18', 13, 0), f('C', 'CAJA 10 KG', '2026-11-19', 20, 130), f('D', 'BIN', '2026-11-18', 2, 900),
    f('E', 'CAJA 10 KG', '2026-11-30', 10, 100)], { vista: 'clientes' });
  assert.equal(d.lotes.length, 1);
  const l = d.lotes[0];
  assert.equal(l.partida, 'L7');
  assert.equal(l.partido, true);
  assert.equal(l.q, 53);                       // 8 + 25 + 20
  assert.equal(l.qP, 40);
  cerca(l.promedio, 137);                      // 5.480 / 40
  cerca(l.dif, 20 / 137 * 100);                // 14,6%
  cerca(enLote(l, 'A').pos, (150 / 137 - 1) * 100);
  // Contra los demás sin él: A → (1.680 + 2.600) / 32 = 133,75; 1.200 / 1.070 = 112,15.
  cerca(cli(d, 'A').indice, 1200 / 1070 * 100);
  cerca(cli(d, 'A').plata, 130);
  cerca(cli(d, 'B').indice, 1680 / (3800 / 28 * 12) * 100);   // 103,16
  cerca(cli(d, 'C').indice, 2600 / 2880 * 100);              // 90,28: los demás pagaron 144
  cerca(cli(d, 'C').plata, -280);
  assert.equal(cli(d, 'B').provisorio, true, '12 con precio de 25');
  assert.equal(cli(d, 'A').provisorio, false);
  assert.deepEqual(d.afuera.map((a) => a.clave + ': ' + a.motivo),
    ['E: otros llevaron sus lotes, pero no en la misma semana', 'D: nadie más llevó sus lotes con precio']);
  assert.equal(d.resumen.lotesConPrecio, 2);
  cerca(d.resumen.cobertura, 40 / 52);
  assert.equal(d.peor, 'C');
  // El envase va en el rótulo porque la partida L7 salió en dos (caja y bin).
  const g = correr([f('A', 'CAJA 10 KG', '2026-11-16', 8, 150), f('C', 'CAJA 10 KG', '2026-11-19', 20, 130), f('D', 'BIN', '2026-11-18', 2, 900)]).r(900);
  assert.ok(textos(g.svg).some((t) => t.s === 'DURAZNO · AMARILLO · CAJA 10 KG'));
  assert.ok(textos(r(900).svg).some((t) => t.s === 'C'), 'el nombre del de la ficha «el que más paga de menos»');
});

// ── LAS FICHAS DE ARRIBA ───────────────────────────────────────────────────────────
test('las fichas: lotes compartidos de cuántos con precio, diferencia típica, clientes comparados y el que más paga de menos', () => {
  // P1: A 110 y B 100 (diferencia 10/105). P2: A 100 y C 80 (20/90). P3: D solo. P4: E sin precio.
  const { d, r } = correr([R({ cliente: 'A', partida: 'P1', precio: 110 }), R({ cliente: 'B', partida: 'P1', precio: 100 }),
    R({ cliente: 'A', partida: 'P2', remito: 'R2', precio: 100 }), R({ cliente: 'C', partida: 'P2', precio: 80 }),
    R({ cliente: 'D', partida: 'P3', precio: 100 }), R({ cliente: 'E', partida: 'P4', precio: 0, total: 0 })]);
  const s = d.resumen;
  assert.equal(s.lotesCompartidos, 2);
  assert.equal(s.lotesConPrecio, 3);
  cerca(s.difTipica, (10 / 105 * 100 + 20 / 90 * 100) / 2);
  assert.equal(s.clientesComp, 3);
  assert.equal(s.clientesConPrecio, 4);
  // Nadie tiene base (todos con 1 o 2 lotes): el que más pagó de menos es C (-200), y se marca.
  assert.equal(d.peor, 'C');
  const k = Object.fromEntries(r().kpis.map((x) => [x.t, x]));
  assert.equal(k['Lotes compartidos'].v, '2');
  assert.equal(k['Lotes compartidos'].s, 'de 3 lotes con precio');
  assert.equal(k['Diferencia dentro de un lote'].v, A.fmtPct(s.difTipica, 1));
  assert.equal(k['Clientes con lotes compartidos'].s, 'de 4 con precio');
  assert.equal(k['El que más paga de menos'].v, 'C');
  assert.equal(k['El que más paga de menos'].s, 'pagó $ 200 menos que los demás por la misma fruta, en 1 lote (poca base)');
  assert.equal(k['El que más paga de menos'].tono, 'menos');
});

test('el que más paga de menos sale de los que tienen base, aunque otro sin base haya pagado más plata de menos', () => {
  const filas = lotes(3, () => [{ cliente: 'F', precio: 99 }, { cliente: 'G', precio: 100 }]);
  filas.push(R({ cliente: 'H', partida: 'X1', producto: 'JAULA', precio: 50 }), R({ cliente: 'I', partida: 'X1', producto: 'JAULA', precio: 100 }));
  const { d } = correr(filas);
  assert.equal(cli(d, 'H').plata, -500);
  assert.equal(cli(d, 'H').pocaBase, true);
  assert.equal(cli(d, 'F').pocaBase, false);
  assert.equal(d.peor, 'F', 'con dos lotes no se decide; con tres y 30 bultos, sí');
});

// ── LO QUE NO SE PUEDE COMPARAR ────────────────────────────────────────────────────
test('sin datos, un solo cliente, todo sin precio o sin partida: un cartel que dice por qué', () => {
  assert.equal(correr([]).r().vacio.titulo, 'No hay remitos para mirar');
  const uno = correr([R({ cliente: 'A' }), R({ cliente: 'A', partida: 'P2', remito: 'R2' })]).r();
  assert.equal(uno.vacio.titulo, 'Cada partida se vendió a un solo cliente');
  assert.ok(uno.tabla.includes('nadie más llevó sus lotes con precio'), 'y el cliente queda en la tabla con su motivo');
  const sinPrecio = correr([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })]).r();
  assert.equal(sinPrecio.vacio.titulo, 'Todavía no hay precios');
  assert.match(sinPrecio.vacio.texto, /Los 20 bultos remitidos están sin precio todavía/);
  const sinPartida = correr([R({ cliente: 'A', partida: '' }), R({ cliente: 'B', partida: '0' })]).r();
  assert.equal(sinPartida.vacio.titulo, 'Los remitos no traen número de partida');
  assert.equal(L.sinPartida('000'), true);
  assert.equal(L.sinPartida(' 1260014507 '), false);
  // Si sólo algunos vienen sin partida, se cuenta y se dice.
  const algunos = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', partida: '', cantidad: 7 })]).r();
  assert.ok(algunos.notas.some((n) => n === '7 bultos vinieron sin número de partida: no entran acá (sí en las otras herramientas).'));
});

test('lo que llevaron varios clientes pero no en la misma semana se dice, y lo que se vendió a uno solo también', () => {
  const { r } = correr([R({ cliente: 'A', partida: 'P1', fecha: '2026-11-03', precio: 110 }), R({ cliente: 'B', partida: 'P1', fecha: '2026-11-04', precio: 100 }),
    R({ cliente: 'A', partida: 'P2', fecha: '2026-11-03', precio: 110 }), R({ cliente: 'C', partida: 'P2', fecha: '2026-11-20', precio: 90 }),
    R({ cliente: 'D', partida: 'P3', precio: 100 })]);
  const n = r().notas;
  assert.ok(n.includes('**1 lote** con dos clientes o más se vendió a lo largo de más de 7 días: se compara semana por semana, para que no gane el que compró cuando el mercado estaba más alto. No tuvo dos clientes con precio en la misma semana: queda sin comparar.'), n.join('\n'));
  assert.ok(n.includes('1 lote con precio fue a un solo cliente: no hay con quién compararlo.'), n.join('\n'));
  // En plural, y lo que llevaron varios pero no en la misma semana, con «misma semana».
  const sem = correr([R({ cliente: 'A', partida: 'P1', fecha: '2026-11-06', precio: 110 }), R({ cliente: 'B', partida: 'P1', fecha: '2026-11-10', precio: 100 }),
    R({ cliente: 'A', partida: 'P2', precio: 110 }), R({ cliente: 'B', partida: 'P2', precio: 100 }),
    R({ cliente: 'D', partida: 'P3', precio: 100 }), R({ cliente: 'D', partida: 'P4', precio: 100 })], { dentro: 'semana' }).r().notas;
  assert.ok(sem.includes('Otro lote lo llevaron dos clientes o más, pero no en la misma semana: no se ponen cara a cara.'), sem.join('\n'));
  assert.ok(sem.includes('2 lotes con precio fueron a un solo cliente cada uno: no hay con quién compararlos.'), sem.join('\n'));
  // Si ningún lote se puede comparar porque todos se vendieron a lo largo de semanas, el cartel lo dice.
  const largo = correr([R({ cliente: 'A', fecha: '2026-11-02', precio: 120 }), R({ cliente: 'B', fecha: '2026-11-20', precio: 60 })]).d;
  assert.equal(largo.vacio.titulo, 'Ningún lote se vendió a dos clientes en la misma semana');
  assert.match(largo.vacio.texto, /^1 lote lo llevaron dos clientes o más, pero se vendió a lo largo de más de 7 días y nunca a dos en la misma semana/);
});

// ── SEGURIDAD ──────────────────────────────────────────────────────────────────────
test('lo que trae el Excel no se cuela: nombres, partidas y productos con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  // Tres lotes con partida y producto envenenados, cada uno llevado por MALO (a 120) y por B (a 100).
  const filas = [];
  for (let i = 0; i < 3; i++) {
    const partida = '<b>9</b>' + i, producto = '<svg onload=x>';
    const envase = '<i>CAJA</i> "&\' 5 KG';
    filas.push(R({ cliente: malo, clave: 'MALO', remito: 'M' + i, partida, producto, envase, precio: 120 }),
      R({ cliente: 'B', remito: 'B' + i, partida, producto, envase, precio: 100 }),
      // La misma partida en otro envase (con su veneno): el rótulo muestra el envase.
      R({ cliente: 'C', remito: 'C' + i, partida, producto, envase: '<script>BIN</script>', precio: 50 }));
  }
  for (const vista of ['lotes', 'clientes']) {
    const { d, r } = correr(filas, { vista }, { seguidos: ['MALO'] });
    assert.equal(d.lotes.length, 3);
    const g = r(800);
    for (const txt of [g.svg, g.tabla, JSON.stringify(g.kpis)]) {
      assert.ok(!txt.includes('<img'), vista + ': se coló una etiqueta');
      assert.ok(!txt.includes('<svg onload'), vista + ': se coló el producto');
      assert.ok(!txt.includes('<b>9</b>'), vista + ': se coló la partida');
      assert.ok(!txt.includes('<i>CAJA') && !txt.includes('<script'), vista + ': se coló el envase');
    }
    assert.ok(d.lotes.every((l) => l.verEnvase), 'la partida salió en dos envases');
    assert.ok(g.tabla.includes('&lt;i&gt;CAJA&lt;/i&gt; &quot;&amp;&#39; 5 KG'), 'el envase escrito como texto');
    assert.ok(g.svg.includes('&lt;img') && g.tabla.includes('&lt;img'));
    // En el globito (data-tip) las comillas también van escapadas: ningún atributo se corta.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(g.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
  }
});

// ── PURA Y REPETIBLE ───────────────────────────────────────────────────────────────
test('analizar es pura: no toca los renglones, no usa la hora ni el azar, y da siempre lo mismo', () => {
  const filas = lotes(5, (i) => [{ cliente: 'A', precio: 100 + i }, { cliente: 'B', precio: 100 }, { cliente: 'C', precio: 0, total: 0 }]);
  const ctx = A.armarContexto(filas, { seguidos: ['A'] });
  const antes = JSON.stringify(ctx.filas);
  const reloj = Date.now, azar = Math.random, Fecha = globalThis.Date;
  Date.now = () => { throw new Error('usó la hora'); };
  Math.random = () => { throw new Error('usó el azar'); };
  globalThis.Date = class extends Fecha { constructor(...a) { if (!a.length) throw new Error('usó new Date()'); super(...a); } };
  let d1, g1;
  try {
    d1 = LOTE.analizar(ctx, { dentro: 'lote', vista: 'lotes' });
    g1 = LOTE.dibujar(d1, { ancho: 900 });
    LOTE.dibujar(LOTE.analizar(ctx, { dentro: 'semana', vista: 'clientes' }), { ancho: 400 });
  } finally { Date.now = reloj; Math.random = azar; globalThis.Date = Fecha; }
  assert.equal(JSON.stringify(ctx.filas), antes, 'los renglones quedan como estaban');
  const d2 = LOTE.analizar(A.armarContexto(filas, { seguidos: ['A'] }), { dentro: 'lote', vista: 'lotes' });
  assert.equal(JSON.stringify(d2), JSON.stringify(d1));
  assert.equal(LOTE.dibujar(d2, { ancho: 900 }).svg, g1.svg);
});

// ── EL ANCHO ───────────────────────────────────────────────────────────────────────
test('se dibuja al ancho que llega (320 a 1800) y ningún texto se sale, ni en un teléfono', () => {
  const LARGO = 'BANDEJA <b>"&\' DE TELGOPOR CON FILM MUY MUY MUY LARGA';
  const nombres = ['DISTRIBUIDORA FRUTIHORTICOLA DEL OESTE SRL', 'ROMERO S.R.L.', 'BENDITA TIERRA SRL', 'AGRO JP S.A.S.',
    '<img src=x onerror=alert(1)> "&\' WWWWWWWWWWMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM'];
  const filas = lotes(30, (i) => nombres.map((n, j) => ({ cliente: n, cantidad: 10 + i, precio: 100 + ((i + j) % 5) * 7 - 10,
    producto: 'LNB 10 CUBETAS BANDEJA CARTON MUY LARGO', envase: LARGO, fecha: j % 2 ? '2026-11-03' : '2026-11-05' })))
    // La misma partida en otro envase: el rótulo muestra el larguísimo (y lo tiene que recortar).
    .concat(lotes(30, () => [{ cliente: 'OTRO', producto: 'LNB 10 CUBETAS BANDEJA CARTON MUY LARGO', remito: 'X' }]));
  for (const vista of ['lotes', 'clientes']) {
    for (const ancho of [200, 320, 360, 720, 1400, 1800, 5000]) {
      const g = correr(filas, { vista }, { seguidos: [nombres[0], nombres[1], nombres[4]] }).r(ancho);
      const W = Math.max(320, Math.min(1800, ancho));
      // Con un producto tan largo el envase no entra en el rótulo (se corta con «…»), pero va en el globito.
      if (vista === 'lotes') assert.ok(desEsc(/<g data-tip="([^"]*)"><rect x="0"/.exec(g.svg)[1]).includes(' · ' + LARGO), 'el envase en el globito del lote');
      assert.match(g.svg, new RegExp('^<svg [^>]*width="' + W + '"'), vista + ' a ' + ancho);
      for (const t of textos(g.svg)) {
        const w = A.anchoTexto(t.s, t.tam);
        const x0 = t.ancla === 'start' ? t.x : t.ancla === 'middle' ? t.x - w / 2 : t.x - w;
        assert.ok(x0 >= -1 && x0 + w <= W + 1, vista + ' a ' + W + ' px se sale «' + t.s + '» (' + Math.round(x0) + ' a ' + Math.round(x0 + w) + ')');
      }
    }
  }
});

// ── CON CLUSTERS (V1166) ───────────────────────────────────────────────────────────
// Pablo, 12/12/2026: «comparar clientes dentro de un cluster o comparar clusters entre sí».
// Cluster 1 «Uno» = {A, B}; cluster 2 «Dos» = {B, C}; D no está en ninguno («Sin cluster»).
//   P1 (el mismo día, 10 bultos cada uno): A a 120, B a 100, C a 80, D a 100. El lote: 40 bultos
//     con precio y $ 4.000 (B cuenta UNA vez) → promedio 100.
//       Uno = A+B: 20 bultos, $ 2.200 → 110 (+10% contra el promedio). Los demás = C+D (los que no
//         están en Uno): 20 bultos, $ 1.800 → 90. Contra ellos, 110 / 90 = +22,2%.
//       Dos = B+C: 20 bultos, $ 1.800 → 90 (−10%). Los demás = A+D: $ 2.200 / 20 = 110.
//       Sin cluster = D: 100. Los demás = A, B y C (3 clientes): $ 3.000 / 30 = 100.
//     Si el total sumara a los clusters (B dos veces) sería 50 bultos y $ 5.000, y los demás de
//     Uno, $ 2.800 / 30 = 93,3.
//   P2: sólo B (10 a 100). B está en Uno y en Dos, pero es UN cliente: el lote no se compara.
//   P3 (B a 100 y C a 80, 10 cada uno): Uno = B, contra C (el único que no es de Uno) → 80. Dos =
//     B+C tiene a todos los del lote: no tiene contra quién (su punto va, sin «los demás»).
//   Índice de Uno = (2.200 + 1.000) / (90 × 20 + 80 × 10) × 100 = 3.200 / 2.600 = 123,08.
//   Índice de Dos = 1.800 / (110 × 20) × 100 = 81,82 (sólo P1).
const CLU = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
const PRECIO_CLU = { A: 120, B: 100, C: 80, D: 100 };
function conClusters() {
  return Object.keys(PRECIO_CLU).map((k) => R({ cliente: k, precio: PRECIO_CLU[k], remito: 'p1' + k }))
    .concat([R({ cliente: 'B', partida: 'P2', remito: 'p2B' })])
    .concat([R({ cliente: 'B', partida: 'P3', remito: 'p3B' }), R({ cliente: 'C', partida: 'P3', precio: 80, remito: 'p3C' })]);
}
const loteDe = (d, partida) => d.lotes.find((l) => l.partida === partida);

test('con clusters, cada punto es un cluster contra lo que pagaron por el mismo lote los clientes que no están en él', () => {
  const { d, r } = correr(conClusters(), {}, { unidad: 'clusters', clusters: CLU });
  const p1 = loteDe(d, 'P1');
  cerca(p1.promedio, 100);
  const uno = enLote(p1, 'cl:1'), dos = enLote(p1, 'cl:2'), sin = enLote(p1, 'cl:sin');
  cerca(uno.precio, 110); cerca(uno.pos, 10); cerca(uno.ref, 90); cerca(uno.vsOtros, 100 * (110 / 90 - 1));
  cerca(dos.precio, 90); cerca(dos.pos, -10); cerca(dos.ref, 110);
  cerca(sin.precio, 100); cerca(sin.ref, 100);
  assert.equal(sin.nOtros, 3, 'los demás de «Sin cluster» son tres clientes: A, B y C');
  assert.equal(sin.nombre, 'Sin cluster');
  cerca(cli(d, 'cl:1').indice, 3200 / 2600 * 100);
  cerca(cli(d, 'cl:2').indice, 1800 / 2200 * 100);
  cerca(cli(d, 'cl:sin').indice, 100);
  const g = r();
  assert.ok(puntos(g.svg).some((x) => x.clave === 'cl:1'));
  assert.equal(g.kpis[2].t, 'Clusters con lotes compartidos');
  assert.match(g.svg, /Cuánto pagó cada cluster contra el promedio de su lote/);
  assert.match(g.tabla, /Clusters \(contra el promedio del lote\)/);
  // El globito del punto dice qué clientes del cluster llevaron el lote, y contra quiénes va.
  assert.match(g.svg, /data-tip="Uno&#10;Sus clientes en este lote: A, B&#10;[^"]*Los demás, sin sus clientes, pagaron \$ 90: 22,2% más que ellos"/);
  // En Clientes, la barra del cluster dice cuántos clientes junta.
  const gc = correr(conClusters(), { vista: 'clientes' }, { unidad: 'clusters', clusters: CLU }).r();
  assert.ok(barras(gc.svg).some((b) => b.clave === 'cl:1'));
  assert.match(gc.svg, /data-tip="Uno&#10;Cluster de 2 clientes con remitos&#10;Precio en los mismos lotes: 123,1/);
});

test('dos clusters que comparten un cliente: cuenta una vez en el lote, ningún cluster se compara contra sí mismo, y un lote de un solo cliente no son dos clusters', () => {
  const { d, r } = correr(conClusters(), {}, { unidad: 'clusters', clusters: CLU });
  const p1 = loteDe(d, 'P1');
  assert.equal(p1.qP, 40, 'B cuenta una vez: 4 clientes × 10 bultos');
  cerca(p1.imp, 4000);
  assert.equal(p1.nP, 4);
  // Los demás de Uno son C y D: B no se resta dos veces (con el total de los clusters sería 93,3).
  cerca(enLote(p1, 'cl:1').ref, 90);
  // P2 lo llevó sólo B: aunque esté en dos clusters, no hay con quién ponerlo cara a cara.
  assert.equal(loteDe(d, 'P2'), undefined);
  assert.equal(d.resumen.lotesConPrecio, 3);
  assert.equal(d.resumen.lotesVarios, 2);
  assert.ok(r().notas.includes('1 lote con precio lo llevaron sólo clientes de un mismo cluster: no hay con quién compararlo.'));
  // P3: Uno (B) contra C. Dos tiene a los dos clientes del lote: su punto va, sin «los demás», y
  // ese lote no le suma al índice (Dos tiene un solo lote comparado, P1).
  const p3 = loteDe(d, 'P3');
  cerca(enLote(p3, 'cl:1').ref, 80);
  assert.equal(enLote(p3, 'cl:2').ref, null);
  assert.equal(cli(d, 'cl:1').nLotes, 2);
  assert.equal(cli(d, 'cl:2').nLotes, 1);
  assert.match(r().svg, /Todos los clientes con precio de este lote están en Dos: acá no tiene con quién compararse/);
  // Los bultos que se comparan: los de los lotes, cada cliente una vez (40 + 20 de 60 con precio).
  assert.equal(d.resumen.qPComp, 60);
  assert.equal(d.resumen.qPTotal, 70);
  // Un lote que llevaron sólo clientes de un mismo cluster (y nadie más), tampoco.
  const solo = correr([R({ cliente: 'A' }), R({ cliente: 'B', precio: 90, remito: 'b' })], {}, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }] });
  assert.equal(solo.d.lotes.length, 0);
  assert.equal(solo.d.vacio.titulo, 'Hace falta más de un cluster');
});

test('«sólo los del cluster X»: los clientes de ese cluster entre ellos; los demás no entran en la cuenta, y se dice', () => {
  // Cluster «Dos» = {B, C}. P1: el lote, para esta cuenta, son B y C: 20 bultos, $ 1.800 → 90.
  // B (100) contra C (80) = +25%; C contra B = −20%. A y D no entran.
  const { d, r } = correr(conClusters(), {}, { base: 'c:2', clusters: CLU });
  const p1 = loteDe(d, 'P1');
  assert.deepEqual(p1.clientes.map((c) => c.clave), ['B', 'C']);
  cerca(p1.promedio, 90);
  cerca(enLote(p1, 'B').vsOtros, 25);
  cerca(enLote(p1, 'C').vsOtros, -20);
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['B', 'C']);
  assert.deepEqual(d.afuera, [], 'los que no son del cluster no van a «Sin comparar» con un motivo falso');
  assert.ok(r().avisos.includes('Se compara sólo entre los del cluster «Dos»: 2 otros clientes con remitos no entran en la cuenta.'));
  // Por donde la corre la ruta: «Contra» llega (la herramienta lo declara) y vuelve el 'c:2'.
  const rr = CAT.correrHerramienta('lote', conClusters(), { base: 'c:2' }, { ancho: 900, clusters: CLU });
  assert.equal(rr.base, 'c:2');
  assert.match(rr.svg, /data-clave="B"/);
  assert.doesNotMatch(rr.svg, /data-clave="A"/);
  // Un cluster con un solo cliente con remitos no tiene contra quién.
  const SOLO = CLU.concat([{ id: 3, nombre: 'Solo', claves: ['A', 'NADIE'] }]);
  const s = correr(conClusters(), {}, { base: 'c:3', clusters: SOLO });
  assert.equal(s.d.vacio.titulo, 'Hace falta más de un cliente');
  assert.equal(s.d.vacio.texto, 'El cluster «Solo» necesita al menos dos clientes con remitos con precio en lo que se está mirando para compararlos entre sí.');
  // Con clientes y «todos», lo de siempre: A, B, C y D, y el promedio de los cuatro.
  const t = correr(conClusters(), {}, {});
  cerca(loteDe(t.d, 'P1').promedio, 100);
  assert.equal(loteDe(t.d, 'P1').clientes.length, 4);
});

test('sin clusters armados se dice, y con clusters la herramienta los sabe comparar', () => {
  const sin = CAT.correrHerramienta('lote', conClusters(), { unidad: 'clusters' }, { ancho: 900, clusters: [] });
  assert.equal(sin.sinClusters, 'ninguno');
  assert.equal(sin.vacio.titulo, 'Todavía no hay clusters');
  const con = CAT.correrHerramienta('lote', conClusters(), { unidad: 'clusters' }, { ancho: 900, clusters: CLU });
  assert.equal(con.sinClusters, undefined);
  assert.equal(con.unidad, 'clusters');
  assert.match(con.svg, /^<svg /);
  assert.deepEqual(CAT.catalogo().herramientas.find((h) => h.id === 'lote').unidades, ['clientes', 'clusters']);
  // Un solo cluster que tiene a todos: no hay dos para comparar.
  const uno = correr(conClusters(), {}, { unidad: 'clusters', clusters: [{ id: 9, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }] });
  assert.equal(uno.d.vacio.titulo, 'Hace falta más de un cluster');
  assert.equal(uno.d.vacio.texto, 'Para comparar por clusters hacen falta al menos dos clusters con remitos con precio en lo que se está mirando.');
});

test('con clusters, el margen de cada cluster tiene de piso la casualidad de los clientes', () => {
  // Cuatro lotes, uno por semana, 10 bultos cada uno. A: 100, 130, 100, 130; B: 130, 100, 130, 100
  // → «Uno» = {A, B} paga 115 en todos; C y D a 100 → «Dos» = {C, D} paga 100. Entre clusters la
  // relación no se mueve (115 / 100 siempre): medida sólo entre clusters, el margen sería 115 a 115.
  // Entre clientes sí se mueve (A contra B, C y D: 100 / 110, 130 / 100...): ése es el piso.
  const P = { A: [100, 130, 100, 130], B: [130, 100, 130, 100], C: [100, 100, 100, 100], D: [100, 100, 100, 100] };
  const lunesDe = (i) => new Date(Date.UTC(2026, 6, 6 + 7 * i)).toISOString().slice(0, 10);
  const f = [];
  for (let s = 0; s < 4; s++) for (const k of 'ABCD') f.push(R({ cliente: k, partida: 'P' + s, fecha: lunesDe(s), precio: P[k][s], remito: k + s }));
  const CL2 = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C', 'D'] }];
  const { d } = correr(f, {}, { unidad: 'clusters', clusters: CL2 });
  const uno = cli(d, 'cl:1');
  cerca(uno.indice, 115);
  const sem = (s) => A.ventanaDe(lunesDe(s), 'semana');
  // Lo que se sortea, por lote: Uno 20 bultos a 115 contra los demás (C y D) a 100; Dos al revés.
  const deUnidades = [[0, 1, 2, 3].map((s) => ({ ventana: sem(s), imp: 2300, aRef: 2000 })), [0, 1, 2, 3].map((s) => ({ ventana: sem(s), imp: 2000, aRef: 2300 }))];
  // Por cliente: lo suyo contra el promedio de los otros tres del lote.
  const deClientes = Object.keys(P).map((k) => [0, 1, 2, 3].map((s) => {
    const otros = Object.keys(P).filter((x) => x !== k).map((x) => P[x][s]);
    return { ventana: sem(s), imp: 10 * P[k][s], aRef: 10 * otros.reduce((a, b) => a + b, 0) / 3 };
  }));
  const sigma = A.pisoDeClientes(A.dispersion(deUnidades), A.dispersion(deClientes));
  const esperado = A.margenIndice(deUnidades[0], { semilla: A.hashTexto('cl:1'), sigma });
  cerca(uno.ic.lo, esperado.lo, 1e-9);
  cerca(uno.ic.hi, esperado.hi, 1e-9);
  const sinPiso = A.margenIndice(deUnidades[0], { semilla: A.hashTexto('cl:1'), sigma: A.dispersion(deUnidades) });
  cerca(sinPiso.hi - sinPiso.lo, 0, 1e-9);
  assert.ok(uno.ic.hi - uno.ic.lo > 5, 'con el piso de los clientes el margen se abre');
});

// ── EL CATÁLOGO ────────────────────────────────────────────────────────────────────
test('el catálogo la ofrece lista: grupo precio, orden 8, sin «Comparar en», con «Contra», y con sus dos controles', () => {
  const h = CAT.herramienta('lote');
  assert.equal(h, LOTE);
  const c = CAT.catalogo().herramientas.find((x) => x.id === 'lote');
  assert.equal(c.pendiente, false);
  assert.equal(c.grupo, 'precio');
  assert.equal(c.orden, 8);
  // «Contra» (V1166): sólo los elegidos, o sólo los del cluster X, se comparan entre ellos.
  assert.deepEqual(c.usa, ['base']);
  assert.ok(c.comoSeLee.length >= 5);
  assert.deepEqual(CAT.opcionesDe(LOTE, {}), { vista: 'lotes', dentro: 'lote' });
  assert.deepEqual(CAT.opcionesDe(LOTE, { vista: 'clientes', dentro: '<script>' }), { vista: 'clientes', dentro: 'lote' });
  // Y corre de punta a punta como la corre la ruta.
  const r = CAT.correrHerramienta('lote', [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 })], { dentro: 'dia' }, { ancho: 600 });
  assert.equal(r.id, 'lote');
  assert.equal(r.pendiente, false);
  assert.match(r.svg, /^<svg /);
  assert.equal(r.op.dentro, 'dia');
});

// ── REVISIÓN ADVERSARIA DE CLUSTERS (V1166) ─────────────────────────────────────────
// Con «Comparar: Clusters», de oficio están todos elegidos: la negrita de «elegido» no distingue a
// nadie (iban TODOS los nombres en negrita), y el orden de los lotes no puede decir «empezando por
// los que llevó algún cluster elegido». Si se eligen algunos, ésos sí van en negrita.
// Y un nombre en negrita es más ancho (hasta 8% en la letra del panel): a 1.400 px la columna de
// nombres mide 300, y uno de 40 letras anchas en negrita no puede pasarse del borde izquierdo.
test('con clusters todos elegidos no va nadie en negrita, y un nombre largo en negrita no se sale por la izquierda', () => {
  const nombresEnNegrita = (svg) => textos(svg).filter((t) => t.ancla === 'end' && t.peso === 700).map((t) => t.s);
  const todos = correr(conClusters(), { vista: 'clientes' }, { unidad: 'clusters', clusters: CLU });
  assert.ok(todos.d.clientes.every((c) => !c.seguido));
  assert.deepEqual(nombresEnNegrita(todos.r(1400).svg), []);
  // V1168: con clusters entran sólo los elegidos, así que tampoco va nadie en negrita al sacar alguno.
  // Y se dibuja: con «Contra: todos», «Uno» va contra los de afuera (C y D) con el mismo número que con
  // todos elegidos, 3.200 / 2.600 = 123,1 (ver arriba). Hasta este arreglo el gráfico quedaba vacío
  // («Hace falta más de un cluster») y este test pasaba igual, porque un svg vacío no tiene negritas.
  const uno = correr(conClusters(), { vista: 'clientes' }, { unidad: 'clusters', clusters: CLU, clustersSel: ['1'] });
  assert.equal(uno.d.vacio, null);
  assert.ok(uno.d.clientes.every((c) => c.clave === 'cl:1' && !c.seguido), uno.d.clientes.map((c) => c.clave).join(','));
  cerca(cli(uno.d, 'cl:1').indice, 3200 / 2600 * 100);
  assert.deepEqual(barras(uno.r(1400).svg).map((b) => b.clave), ['cl:1']);
  assert.deepEqual(nombresEnNegrita(uno.r(1400).svg), []);
  // Un elegido de 40 letras anchas: el texto, en negrita, entra en la columna de nombres (x ≥ 0).
  const LARGO = 'W'.repeat(40);
  const f = conClusters().map((r) => (r.clave === 'A' ? { ...r, cliente: LARGO } : r));
  for (const W of [360, 900, 1400, 1800]) {
    const g = correr(f, { vista: 'clientes' }, { seguidos: ['A'] }).r(W);
    const t = textos(g.svg).find((x) => x.ancla === 'end' && x.peso === 700);
    assert.ok(t, 'el elegido va en negrita');
    assert.ok(t.x - A.anchoTexto(t.s, t.tam) * 1.08 >= 0, W + ': ' + t.s + ' se sale por la izquierda');
  }
});

// ── V1168: CON CLUSTERS ENTRAN SÓLO LOS ELEGIDOS ARRIBA ─────────────────────────────
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Desde la
// V1168 el cluster sacado no es una unidad, pero sus clientes siguen en la base: con «Contra: todos»,
// cada cluster que queda va contra los clientes de afuera de él, también los de un sacado.
// Supermercados = {A, B}, Verdulerías = {C}, Mayoristas = {D}; E no está en ninguno («Sin cluster»).
//   P1 (10 bultos cada uno): A 120, B 100, C 80, D 100 → el lote: $ 4.000 / 40 = 100 de promedio.
//     Supermercados = A+B: $ 2.200 / 20 = 110 (+10% contra el promedio). Los de afuera (C y D):
//     $ 1.800 / 20 = 90.
//   P2: A 110 y C 100 → Supermercados (A) 110 contra C 100; el promedio, $ 2.100 / 20 = 105.
//   P3: sólo B (100): no tiene con quién.
//   P4: D 500 bultos a 90 y E 500 a 110: no lo llevó nadie de Supermercados ni de Verdulerías.
//   Índice de Supermercados = (2.200 + 1.100) / (90 × 20 + 100 × 10) × 100 = 3.300 / 2.800 = 117,86,
//   y de más, 3.300 − 2.800 = $ 500: con todos elegidos o con él solo, el mismo (C, D y E son de
//   afuera de él igual, se los saque o no).
const CL3 = [{ id: 1, nombre: 'Supermercados', claves: ['A', 'B'] }, { id: 2, nombre: 'Verdulerías', claves: ['C'] },
  { id: 3, nombre: 'Mayoristas', claves: ['D'] }];
function tresClusters() {
  const f = (cliente, partida, precio, cantidad = 10) => R({ cliente, partida, precio, cantidad, remito: cliente + partida });
  return [f('A', 'P1', 120), f('B', 'P1', 100), f('C', 'P1', 80), f('D', 'P1', 100),
    f('A', 'P2', 110), f('C', 'P2', 100),
    f('B', 'P3', 100),
    f('D', 'P4', 90, 500), f('E', 'P4', 110, 500)];
}

test('V1168: con «Contra: todos», un solo cluster elegido se compara contra los clientes de afuera, en las dos vistas y con los mismos números que con todos', () => {
  // Hasta este arreglo: «Hace falta más de un cluster: hacen falta al menos dos clusters con remitos
  // con precio», con otros dos clusters con remitos (sacados arriba) y un cliente sin cluster.
  for (const sel of [undefined, ['1'], ['1', '2'], ['1', '3'], ['1', 'sin']]) {
    const s = cli(correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3, clustersSel: sel }).d, 'cl:1');
    cerca(s.indice, 3300 / 2800 * 100);
    cerca(s.plata, 500);
  }
  for (const vista of ['lotes', 'clientes']) {
    const { d, r } = correr(tresClusters(), { vista }, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] });
    assert.equal(d.vacio, null, vista + ': ' + JSON.stringify(d.vacio));
    assert.deepEqual(d.clientes.map((c) => c.clave), ['cl:1']);
    const s = cli(d, 'cl:1');
    assert.equal(s.nLotes, 2);
    assert.equal(s.qComp, 30, 'P1 (A y B, 20) y P2 (A, 10)');
    const g = r(900);
    // «Por cluster»: 2 lotes, 30 de sus 40 bultos con precio (75%), 117,9 y $ 500 de más.
    assert.match(g.tabla, /data-clave="cl:1">Supermercados<\/a><\/td><td[^>]*>2<\/td><td[^>]*>30 b\. \(75%\)<\/td><td[^>]*><b>117,9<\/b><\/td>[\s\S]*?\+\$ 500/);
    if (vista === 'lotes') assert.deepEqual(puntos(g.svg).map((p) => p.clave), ['cl:1', 'cl:1'], 'un punto en P1 y otro en P2');
    else assert.deepEqual(barras(g.svg).map((b) => b.clave), ['cl:1']);
    // En P1 va +10% contra el promedio del lote, que cuenta a C y a D: los demás pagaron 90.
    if (vista === 'lotes') {
      const p1 = loteDe(d, 'P1');
      cerca(p1.promedio, 100);
      cerca(enLote(p1, 'cl:1').pos, 10);
      cerca(enLote(p1, 'cl:1').ref, 90);
    }
  }
  // Con un solo cluster de los que se miran en el lote no hay «del que menos pagó al que más»: ni
  // mínimo, ni máximo, ni diferencia. Antes daba 0% («pagaron todos igual»), y en P1 A pagó 120 y C 80.
  // La tabla pone «—» con el porqué, la ficha de arriba lo dice, y no se dibuja la línea gris.
  const uno = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] });
  for (const l of uno.d.lotes) assert.deepEqual([l.min, l.max, l.dif], [null, null, null], l.partida);
  assert.equal(uno.d.resumen.difTipica, null);
  const g = uno.r(900);
  const k = Object.fromEntries(g.kpis.map((x) => [x.t, x]));
  assert.equal(k['Diferencia dentro de un lote'].v, '—');
  assert.equal(k['Diferencia dentro de un lote'].s, 'en ningún lote hay dos de los clusters que se miran');
  assert.equal((g.tabla.match(/title="De los clusters que se miran, sólo uno llevó este lote: va contra los clientes de afuera">—</g) || []).length, 6, 'tres rayas por lote, dos lotes');
  assert.ok(!new RegExp('stroke="' + A.COLOR.neutro + '" stroke-width="2"').test(g.svg), 'sin línea del que menos al que más');
  assert.ok(!g.leyenda.some((x) => /Del que menos pagó/.test(x.t)));
  assert.ok(!desEsc(g.svg).includes('Del que menos pagó'));
  // Con todos elegidos, cada lote comparado tiene dos o más: P1 de 80 a 110 (30%), como siempre.
  const t = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3 }).d;
  cerca(loteDe(t, 'P1').dif, 30);
  // Y lo sacado no aparece en ningún lado, por donde la corre la ruta.
  for (const vista of ['lotes', 'clientes']) {
    const rr = CAT.correrHerramienta('lote', tresClusters(), { unidad: 'clusters', clustersSel: ['1'], vista }, { ancho: 900, clusters: CL3 });
    assert.equal(rr.vacio, null);
    const todo = JSON.stringify([rr.svg, rr.tabla, rr.kpis, rr.notas, rr.avisos, rr.leyenda, rr.vacio]);
    for (const x of ['Verdulerías', 'Mayoristas', 'Sin cluster', 'cl:2', 'cl:3', 'cl:sin']) assert.ok(!todo.includes(x), vista + ': aparece ' + x);
  }
});

test('V1168: un lote que llevaron sólo clientes de clusters sacados no cuenta como lote con precio, y la cobertura es la de los clusters que se miran', () => {
  // Supermercados y Verdulerías elegidos (Mayoristas y «Sin cluster», sacados), «Contra: todos»:
  //   P1: Supermercados 110 contra C y D (90); Verdulerías (C) 80 contra A, B y D: $ 3.200 / 30 =
  //       106,67. Del que menos pagó al que más: (110 − 80) / 100 = 30%.
  //   P2: Supermercados (A) 110 contra C; Verdulerías (C) 100 contra A. (110 − 100) / 105 = 9,52%.
  //   P3: sólo B: lo llevó un solo cluster.   P4: D y E, los dos sacados: no es de lo que se mira.
  // Lotes con precio: P1, P2 y P3 = 3 (antes 4, y P4 contaba como «llevado por un mismo cluster»,
  // cuando lo llevaron dos distintos, los dos sacados).
  // Bultos con precio de lo que se mira: A 20 + B 20 + C 20 = 60 (antes, con D y E: 1.070).
  // Comparados, cada cliente una vez y sólo los de lo que se mira: P1 A, B y C = 30; P2 A y C = 20 → 50.
  // Cobertura: 50 / 60 = 83% (antes 60 / 1.070 = 6%, y avisaba «sólo el 6% se puede poner cara a cara»).
  const { d, r } = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3, clustersSel: ['1', '2'] });
  assert.equal(d.resumen.lotesConPrecio, 3);
  assert.equal(d.resumen.lotesVarios, 2);
  assert.equal(d.resumen.qPTotal, 60);
  assert.equal(d.resumen.qPComp, 50);
  cerca(d.resumen.cobertura, 50 / 60);
  cerca(d.resumen.difTipica, (30 + 10 / 105 * 100) / 2);
  cerca(cli(d, 'cl:1').indice, 3300 / 2800 * 100);
  cerca(cli(d, 'cl:2').indice, 1800 / (3200 / 3 + 1100) * 100);   // 83,08
  const g = r(900);
  const k = Object.fromEntries(g.kpis.map((x) => [x.t, x]));
  assert.equal(k['Lotes compartidos'].v, '2');
  assert.equal(k['Lotes compartidos'].s, 'de 3 lotes con precio');
  assert.equal(k['Diferencia dentro de un lote'].v, A.fmtPct((30 + 10 / 105 * 100) / 2, 1));
  assert.ok(g.notas.includes('1 lote con precio lo llevaron sólo clientes de un mismo cluster: no hay con quién compararlo.'), g.notas.join('\n'));
  assert.ok(!g.avisos.some((a) => /Sólo el \*\*/.test(a)), g.avisos.join('\n'));
  // Con todos elegidos, P4 sí es de lo que se mira (Mayoristas contra E): 4 lotes y 1.070 bultos
  // (A 20, B 20, C 20, D 510, E 500), 1.060 comparados (P1 40, P2 20, P4 1.000), como siempre.
  const t = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3 }).d;
  assert.deepEqual([t.resumen.lotesConPrecio, t.resumen.qPTotal, t.resumen.qPComp], [4, 1070, 1060]);
  // Con Supermercados solo: P1, P2 y P3; 40 bultos con precio (A y B) y 30 comparados.
  const s = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] }).d;
  assert.deepEqual([s.resumen.lotesConPrecio, s.resumen.qPTotal, s.resumen.qPComp], [3, 40, 30]);
});

test('V1168: con «Contra: sólo los clusters elegidos» y un solo cluster con precio, el cartel dice de dónde salir: elegir más arriba o comparar contra todos', () => {
  // Supermercados solo: la base son sus clientes, no hay con quién.
  const uno = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'], base: 'elegidos' }).d;
  assert.equal(uno.vacio.titulo, 'Hace falta más de un cluster');
  assert.equal(uno.vacio.texto, 'Con «Contra: sólo los clusters elegidos» se comparan los clusters elegidos entre ellos, y hacen falta al menos dos con remitos con precio en lo que se está mirando. Elegí arriba al menos dos clusters, o compará contra todos los demás.');
  // Dos elegidos, pero «Nuevos» (Z) no tiene remitos en lo que se mira: «elegí otro».
  const CL4 = CL3.concat([{ id: 4, nombre: 'Nuevos', claves: ['Z'] }]);
  const dos = correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL4, clustersSel: ['1', '4'], base: 'elegidos' }).d;
  assert.match(dos.vacio.texto, /hacen falta al menos dos con remitos con precio en lo que se está mirando\. Elegí arriba otro cluster, o compará contra todos los demás\.$/);
  // Todos elegidos y uno solo con precio: elegir no ayuda, y no se lo aconseja.
  const solo = correr([R({ cliente: 'A' }), R({ cliente: 'B', precio: 90, remito: 'b' })], {},
    { unidad: 'clusters', base: 'elegidos', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }] }).d;
  assert.equal(solo.vacio.texto, 'Para comparar por clusters hacen falta al menos dos clusters con remitos con precio en lo que se está mirando.');
  // Por donde la corre la ruta: la base restringida la avisa el registro una vez (ctx.avisoBase), y
  // el cartel no la contradice.
  const ped = { unidad: 'clusters', clustersSel: ['1'], base: 'elegidos' };
  const rr = CAT.correrHerramienta('lote', tresClusters(), ped, { ancho: 900, clusters: CL3 });
  const ctx = A.armarContexto(tresClusters(), { ...ped, clusters: CL3 });
  assert.deepEqual(rr.avisos.filter((a) => /sólo entre los clusters elegidos/.test(a)), [ctx.avisoBase]);
  assert.equal(rr.vacio.texto, uno.vacio.texto);
});

test('V1168: el «Cómo se lee» dice contra quién va un cluster con cada «Contra», y los números lo cumplen', () => {
  // Supermercados y Verdulerías elegidos, Mayoristas sacado (los lotes de tresClusters, arriba):
  //   «Contra: todos»: los de afuera de Supermercados son C, D y E (D es de un cluster sacado):
  //     P1 2.200 contra (800 + 1.000) / 20 = 90 × 20 = 1.800; P2 1.100 contra C a 100 × 10 = 1.000
  //     → 3.300 / 2.800 = 117,86.
  //   «Contra: sólo los clusters elegidos»: sólo C (D es de Mayoristas, sacado; E no está en ninguno):
  //     P1 2.200 contra C a 80 × 20 = 1.600; P2 1.100 contra 1.000 → 3.300 / 2.600 = 126,92.
  // Hasta este arreglo el «Cómo se lee» decía sólo «los clientes que no están en él», sin decir que con
  // la base restringida son los de los otros clusters elegidos (lo que dice el aviso de la base).
  const lee = CAT.catalogo().herramientas.find((h) => h.id === 'lote').comoSeLee.join('\n');
  assert.match(lee, /con «Contra: todos los demás clientes», todos los de afuera \(también los de un cluster que se sacó arriba\), y alcanza con elegir uno solo;/);
  assert.match(lee, /con «Contra: sólo los clusters elegidos», sólo los de los otros clusters elegidos\./);
  const indice = (base) => cli(correr(tresClusters(), {}, { unidad: 'clusters', clusters: CL3, clustersSel: ['1', '2'], base }).d, 'cl:1').indice;
  cerca(indice('todos'), 3300 / 2800 * 100);
  cerca(indice('elegidos'), 3300 / 2600 * 100);
});

test('V1168: con «Contra: todos» y un cluster solo sin con quién compararlo, el cartel dice la causa de verdad y no «hace falta más de un cluster»', () => {
  const corre = (filas) => correr(filas, {}, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] });
  const f = (cliente, partida, precio) => R({ cliente, partida, precio, remito: cliente + partida });
  // Sólo A y B (Supermercados) tienen remitos: Verdulerías y Mayoristas, sacados, no tienen nada en lo
  // que se mira. Elegirlos arriba no cambiaría nada: nadie de afuera tiene precio.
  const nadie = corre([f('A', 'P1', 120), f('B', 'P1', 100)]).d;
  assert.equal(nadie.vacio.titulo, 'Nadie de afuera del cluster tiene remitos con precio');
  assert.equal(nadie.vacio.texto, 'En lo que se está mirando, sólo los clientes de «Supermercados» tienen remitos con precio: no hay nadie de afuera del cluster contra quién compararlo. Probá con otras fechas u otra familia.');
  // Supermercados no tiene remitos (sólo C y D): elegir otro arriba sí sirve.
  const sinRem = corre([f('C', 'P1', 80), f('D', 'P1', 100)]).d;
  assert.equal(sinRem.vacio.titulo, 'El cluster elegido no tiene remitos');
  assert.equal(sinRem.vacio.texto, 'Ningún cliente del cluster elegido tiene remitos en lo que se está mirando. Elegí arriba otro cluster, o probá con otras fechas.');
  // A (Supermercados) se llevó 10 bultos sin precio todavía; C y D, 20 con precio: los sin precio son
  // los 10 de Supermercados, no los 30 del lote.
  const sinPrecio = corre([f('A', 'P1', 0), f('C', 'P1', 80), f('D', 'P1', 100)]).d;
  assert.equal(sinPrecio.vacio.titulo, 'Todavía no hay precios');
  assert.equal(sinPrecio.vacio.texto, 'Los 10 bultos que remitieron los clientes del cluster elegido están sin precio todavía (consignación sin liquidar). Cuando se liquiden, se van a poder comparar.');
  // C tiene precio, pero en otra partida: Supermercados no comparte ningún lote con los de afuera.
  const otra = corre([f('A', 'P1', 120), f('C', 'P2', 100)]);
  assert.equal(otra.d.vacio.titulo, 'Nadie de afuera del cluster llevó los mismos lotes');
  assert.match(otra.d.vacio.texto, /^Hay 1 lote con precio y lo llevaron clientes de un mismo cluster: no hay con quién ponerlo cara a cara\./);
  assert.deepEqual(otra.d.afuera.map((a) => a.clave + ': ' + a.motivo), ['cl:1: nadie de afuera del cluster llevó sus lotes con precio']);
  for (const x of [nadie, sinRem, sinPrecio, otra.d]) {
    assert.ok(!/más de un cluster|armá otro/i.test(x.vacio.titulo + ' ' + x.vacio.texto), x.vacio.titulo);
  }
  // Lo sacado no aparece: ni en el cartel ni en las fichas ni en la tabla que lo acompañan.
  const g = otra.r(900);
  const todo = JSON.stringify([g.svg, g.tabla, g.kpis, g.notas, g.avisos, g.leyenda, g.vacio]);
  for (const x of ['Verdulerías', 'Mayoristas', 'cl:2', 'cl:3']) assert.ok(!todo.includes(x), 'aparece ' + x);
});

test('V1168: los renglones sin partida que se cuentan son los de los clusters que se miran, no los de un cluster sacado', () => {
  const corre = (filas, sel) => correr(filas, {}, { unidad: 'clusters', clusters: CL3, clustersSel: sel });
  const NOTA = (n) => n + ' bultos vinieron sin número de partida: no entran acá (sí en las otras herramientas).';
  // Los lotes de tresClusters, más dos renglones sin partida: A (Supermercados) 3 bultos y D
  // (Mayoristas) 7. Con todos elegidos la nota cuenta 3 + 7 = 10; con sólo Supermercados, 3: los 7 de
  // D son de un cluster sacado. Hasta este arreglo decía 10 también con Supermercados solo. El índice
  // no se mueve (lo sin partida no entra en ningún lote): 3.300 / 2.800, como arriba.
  const filas = tresClusters().concat([R({ cliente: 'A', partida: '', cantidad: 3, remito: 'Asp' }),
    R({ cliente: 'D', partida: '', cantidad: 7, remito: 'Dsp' })]);
  const todos = corre(filas);
  assert.deepEqual(todos.d.resumen.sinPartida, { filas: 2, q: 10, qP: 10 });
  assert.ok(todos.r().notas.includes(NOTA(10)), todos.r().notas.join(' | '));
  const uno = corre(filas, ['1']);
  assert.equal(uno.d.vacio, null);
  assert.deepEqual(uno.d.resumen.sinPartida, { filas: 1, q: 3, qP: 3 });
  const notas = uno.r().notas;
  assert.ok(notas.includes(NOTA(3)) && !notas.includes(NOTA(10)), notas.join(' | '));
  cerca(cli(uno.d, 'cl:1').indice, 3300 / 2800 * 100);
  // Ningún renglón trae la partida: A, B (Supermercados) y D (Mayoristas sacado). Con todos, los 3
  // renglones (lo de siempre); con Supermercados solo, sus 2. Hasta este arreglo: «los 3 renglones».
  const sinNinguna = [R({ cliente: 'A', partida: '', remito: 'a' }), R({ cliente: 'B', partida: '', remito: 'b' }),
    R({ cliente: 'D', partida: '', remito: 'd' })];
  assert.equal(corre(sinNinguna).d.vacio.texto, 'Ninguno de los 3 renglones trae la partida, así que no se puede saber qué fruta salió del mismo lote. Las otras herramientas comparan el mismo producto en la misma semana.');
  const v = corre(sinNinguna, ['1']).d.vacio;
  assert.equal(v.titulo, 'Los remitos no traen número de partida');
  assert.equal(v.texto, 'Ninguno de los 2 renglones de los clientes del cluster elegido trae la partida, así que no se puede saber qué fruta salió del mismo lote. Las otras herramientas comparan el mismo producto en la misma semana.');
  // Lo con precio de Supermercados no trae partida (A, 10 bultos a 120); lo que sí la trae (A en P1)
  // está sin precio, y C (Verdulerías, sacado) tiene precio en P1: ningún lote con precio de lo que se
  // mira. Son 10 bultos con precio sin partida, no «todavía no hay precios».
  const conPrecioSinPartida = corre([R({ cliente: 'A', partida: '', precio: 120, remito: 'a1' }),
    R({ cliente: 'A', partida: 'P1', precio: 0, remito: 'a2' }), R({ cliente: 'C', partida: 'P1', precio: 80, remito: 'c1' })], ['1']).d;
  assert.equal(conPrecioSinPartida.vacio.titulo, 'Los remitos con precio no traen número de partida');
  assert.equal(conPrecioSinPartida.vacio.texto, 'Los 10 bultos con precio de los clientes del cluster elegido no traen la partida, así que no se puede saber qué fruta salió del mismo lote. Las otras herramientas comparan el mismo producto en la misma semana.');
  for (const x of [v, conPrecioSinPartida.vacio]) assert.ok(!/Verdulerías|Mayoristas/.test(x.titulo + ' ' + x.texto));
});

test('V1168: con «Contra: todos», sacar clusters no mueve el margen de los que quedan: la casualidad se mide con todos', () => {
  // Uno = {A}, Dos = {B}, Tres = {C}; dos lotes de 10 bultos cada uno, el mismo día.
  //   P1: A 110, B 100, C 90.   P2: A 90, B 100, C 110.
  // Lo de cada cluster en cada lote (lo que pagó, contra lo que habría pagado al precio de los demás):
  //   Uno:  P1 1.100 contra (1.000 + 900) / 20 = 95 × 10 = 950;  P2 900 contra (1.000 + 1.100) / 20 = 105 × 10 = 1.050.
  //   Dos:  P1 1.000 contra 1.000;  P2 1.000 contra 1.000.
  //   Tres: P1 900 contra 1.050;  P2 1.100 contra 950.
  // La casualidad por lotes (dispersion de la base): de cada cluster, Σ aRef·(ln(pagó/aRef) − m)² sobre
  // Σ (A − Σ aRef² / A), con A = Σ aRef y m el promedio de ln(pagó/aRef) pesado por aRef:
  //   Uno y Tres: m = (950·ln(1.100/950) + 1.050·ln(900/1.050)) / 2.000 = −0,0113; arriba 45,113;
  //     abajo 2.000 − (950² + 1.050²) / 2.000 = 997,5.   Dos: arriba 0, abajo 1.000.
  //   Con los tres: √((45,113 + 0 + 45,113) / (997,5 + 1.000 + 997,5)) = 0,17357.
  //   Medida sólo con Uno (lo que pasaba hasta este arreglo con Dos y Tres sacados): √(45,113 / 997,5) =
  //   0,21267: el margen de Uno se ensanchaba por haber sacado a los otros, y su barra podía quedar hueca.
  const CL = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }, { id: 3, nombre: 'Tres', claves: ['C'] }];
  const f = (cliente, partida, precio) => R({ cliente, partida, precio, remito: cliente + partida });
  const filas = [f('A', 'P1', 110), f('B', 'P1', 100), f('C', 'P1', 90), f('A', 'P2', 90), f('B', 'P2', 100), f('C', 'P2', 110)];
  const corre = (sel) => correr(filas, {}, { unidad: 'clusters', clusters: CL, clustersSel: sel }).d;
  const todos = corre(undefined);
  cerca(todos.dispersion.deUnidades.celdas, 0.17357, 1e-5);
  const uno = corre(['1']);
  cerca(uno.dispersion.deUnidades.celdas, 0.17357, 1e-5);
  cerca(uno.dispersion.celdas, 0.17357, 1e-5);
  for (const sel of [['1'], ['1', '2'], ['1', '3']]) {
    const d = corre(sel);
    assert.deepEqual(cli(d, 'cl:1').ic, cli(todos, 'cl:1').ic, sel.join(','));
    assert.equal(cli(d, 'cl:1').solido, cli(todos, 'cl:1').solido, sel.join(','));
  }
  // Con «Contra: sólo los clusters elegidos» la base cambia con la elección, y se mide con los elegidos
  // (lo de siempre). Con Uno y Dos, C no está en la base: Uno va contra B y Dos contra A.
  //   Uno: P1 1.100 contra 1.000, P2 900 contra 1.000 → m = −0,00503; arriba 20,134; abajo 1.000.
  //   Dos: P1 1.000 contra 1.100, P2 1.000 contra 900 → m = −0,00501; arriba 19,933; abajo
  //   2.000 − (1.100² + 900²) / 2.000 = 990.   √((20,134 + 19,933) / (1.000 + 990)) = 0,14190.
  const restringida = correr(filas, {}, { unidad: 'clusters', clusters: CL, clustersSel: ['1', '2'], base: 'elegidos' }).d;
  cerca(restringida.dispersion.deUnidades.celdas, 0.14190, 1e-5);
  const sumarT = (xs, fn) => xs.reduce((s, x) => s + fn(x), 0);
  const g = (pares) => {
    const A = sumarT(pares, (x) => x[1]), A2 = sumarT(pares, (x) => x[1] * x[1]);
    const m = sumarT(pares, (x) => x[1] * Math.log(x[0] / x[1])) / A;
    return [sumarT(pares, (x) => x[1] * (Math.log(x[0] / x[1]) - m) ** 2), A - A2 / A];
  };
  const [n1, d1] = g([[1100, 1000], [900, 1000]]), [n2, d2] = g([[1000, 1100], [1000, 900]]);
  cerca(restringida.dispersion.deUnidades.celdas, Math.sqrt((n1 + n2) / (d1 + d2)));
});

test('V1168: con «Contra: sólo los clusters elegidos» y menos de dos con precio, el vacío dice qué hacer: elegir otro, comparar contra todos, u otras fechas si ninguno tiene precio', () => {
  // Los lotes de tresClusters (arriba), más dos clusters: «Consigna» = {F}, que se llevó 10 bultos de P1
  // todavía sin precio, y «Nuevos» = {Z}, sin remitos en lo que se mira. Con «Contra: sólo los clusters
  // elegidos» se comparan los elegidos entre ellos, y hacen falta dos con remitos con precio:
  //   · Supermercados (A y B, con precio) solo, o con Consigna: UNO con precio. Sirve elegir otro arriba,
  //     y también comparar contra todos: ahí Supermercados va contra los de afuera en sus lotes (C y D;
  //     lo de F no tiene precio): 3.300 / 2.800 = 117,86, como arriba.
  //   · Consigna sola, o con Nuevos: NINGUNO con precio. Comparar contra todos no lo arregla (Consigna
  //     sigue sin precio): queda elegir otros (hacen falta dos con precio), u otras fechas.
  // Hasta este arreglo terminaba siempre en «o compará contra todos los demás», también sin ninguno con precio.
  const CL5 = CL3.concat([{ id: 4, nombre: 'Consigna', claves: ['F'] }, { id: 5, nombre: 'Nuevos', claves: ['Z'] }]);
  const filas = tresClusters().concat([R({ cliente: 'F', partida: 'P1', precio: 0, remito: 'FP1' })]);
  const corre = (sel, base = 'elegidos') => correr(filas, {}, { unidad: 'clusters', clusters: CL5, clustersSel: sel, base });
  const DICE = 'Con «Contra: sólo los clusters elegidos» se comparan los clusters elegidos entre ellos, y hacen falta al menos dos con remitos con precio en lo que se está mirando. ';
  for (const [sel, conPrecio, consejo] of [
    [['1'], 1, 'Elegí arriba al menos dos clusters, o compará contra todos los demás.'],
    [['1', '4'], 1, 'Elegí arriba otro cluster, o compará contra todos los demás.'],
    [['4'], 0, 'Elegí arriba al menos dos clusters, o probá con otras fechas.'],
    [['4', '5'], 0, 'Elegí arriba otros clusters, o probá con otras fechas.'],
  ]) {
    const { d, r } = corre(sel);
    assert.equal(d.resumen.clientesConPrecio, conPrecio, sel.join(','));
    assert.equal(d.vacio.titulo, 'Hace falta más de un cluster', sel.join(','));
    assert.equal(d.vacio.texto, DICE + consejo, sel.join(','));
    // Lo que se ve es ese mismo cartel.
    assert.deepEqual(r(900).vacio, d.vacio, sel.join(','));
  }
  // El porqué de cada consejo, con «Contra: todos»: Supermercados solo se compara; Consigna sola sigue
  // sin nada que comparar, porque no tiene precio.
  const sup = corre(['1'], 'todos').d;
  assert.equal(sup.vacio, null);
  cerca(cli(sup, 'cl:1').indice, 3300 / 2800 * 100);
  assert.equal(corre(['4'], 'todos').d.vacio.titulo, 'Todavía no hay precios');
  // Por donde la corre la ruta, el mismo cartel.
  const rr = CAT.correrHerramienta('lote', filas, { unidad: 'clusters', clustersSel: ['4'], base: 'elegidos' }, { ancho: 900, clusters: CL5 });
  assert.equal(rr.vacio.texto, DICE + 'Elegí arriba al menos dos clusters, o probá con otras fechas.');
});
