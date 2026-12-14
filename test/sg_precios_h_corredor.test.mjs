// ══ COMPARADOR · ANÁLISIS DE CLIENTES: CORREDOR DE PRECIOS (PISO, OBJETIVO Y TECHO) (V1165) ═══
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · el corredor de una semana: piso = P25, objetivo = P50 y techo = P75 de lo que pagaron, contando
//     BULTOS y siempre un precio que se pagó de verdad;
//   · a cada cliente se lo juzga SIN ÉL, con otros 4 clientes y 30 bultos; si no alcanza, la semana
//     con la anterior (cada precio contra lo del medio de su semana), marcado aproximado;
//   · el color de cada renglón, la plata que faltó para el piso (literal) y el cumplimiento del
//     objetivo con el margen de la base (las mismas semanas sorteadas, 95%);
//   · lo sin precio y lo raro, afuera del corredor y adentro de lo remitido;
//   · cada frase del «Cómo se lee», con su assert contra el código.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const M = await imp('src/servicios/sg_precios_h_corredor.js');
const COR = M.default;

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
  const d = COR.analizar(ctx, op);
  return { ctx, d, r: COR.dibujar(d, { ancho, op, ctx }) };
}
const cli = (d, k) => d.clientes.find((c) => c.clave === k);
const fuera = (d, k) => d.afuera.find((c) => c.clave === k);
const tramos = (c) => Object.entries(c.por).filter(([, q]) => q > 0).map(([t]) => t).join(',');
const terna = (k) => [k.piso, k.objetivo, k.techo];
const semana = (i) => new Date(Date.UTC(2026, 8, 8 + 7 * i)).toISOString().slice(0, 10);   // martes 8/9, 15/9...

// Seis clientes la misma semana, 10 bultos cada uno: A 90, B 95, C 100, D 105, E 110, F 120.
// Con todos: piso 95 (el 2º de 6), objetivo 100 (el 3º), techo 110 (el 5º).
// A cada uno sin él (5 de 10 bultos): piso = el 2º, objetivo = el 3º y techo = el 4º de los otros.
//   A: 100/105/110 → 90 rojo      B: 100/105/110 → 95 rojo       C: 95/105/110 → 100 amarillo
//   D: 95/100/110 → 105 verde     E: 95/100/105 → 110 azul       F: 95/100/105 → 120 azul
const P6 = { A: 90, B: 95, C: 100, D: 105, E: 110, F: 120 };
const seis = (fecha = '2026-11-03', suba = 0) =>
  Object.entries(P6).map(([k, p]) => R({ cliente: k, fecha, precio: p + suba, remito: k + fecha }));
const seisSemanas = () => [0, 1, 2, 3, 4, 5].flatMap((i) => seis(semana(i)));

// Las piezas del dibujo.
function segmentos(svg, clave) {
  const out = [];
  const re = new RegExp('<g class="cpr-m" data-tip="[^"]*" data-clave="' + A.esc(clave) + '" data-tramo="(\\w+)">(.*?)</g>', 'g');
  for (const m of svg.matchAll(re)) {
    const rect = /<rect x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)" height="[\d.]+" rx="[\d.]+" fill="([^"]+)"(?: stroke="([^"]+)")?/.exec(m[2]);
    // La hueca lleva el borde por dentro (0,75 px de cada lado): x0 y w0 son los de la caja de afuera.
    const hueca = rect[3] === '#fff';
    out.push({ tramo: m[1], x: Number(rect[1]), w: Number(rect[2]), x0: Number(rect[1]) - (hueca ? 0.75 : 0), w0: Number(rect[2]) + (hueca ? 1.5 : 0), fill: rect[3], stroke: rect[4] || null,
      txt: (/<text [^>]*>([^<]*)<\/text>/.exec(m[2]) || [])[1] || null });
  }
  return out;
}
const desc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function textos(svg) {
  return [...svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map((m) => {
    const atr = (n) => (new RegExp('(?:^| )' + n + '="([^"]*)"').exec(m[1]) || [])[1];
    return { x: Number(atr('x')), y: Number(atr('y')), ancla: atr('text-anchor') || 'start', tam: Number(atr('font-size')),
      negrita: Number(atr('font-weight') || 400) >= 600, t: desc(m[2]) };
  });
}

// ── el corredor ──────────────────────────────────────────────────────────────────────
test('cómo se lee 1: el piso deja abajo la cuarta parte de los bultos, el objetivo es lo del medio y el techo deja arriba la cuarta parte; cuentan los bultos, no los remitos', () => {
  const rs = Object.values(P6).map((p) => ({ p, q: 10 }));
  assert.deepEqual(M.corredorDe(rs), { piso: 95, objetivo: 100, techo: 110 });
  // Cuentan los bultos: tres remitos de 1 bulto a 100 y uno de 97 bultos a 200. Por remitos, lo
  // del medio sería 100; por bultos, todo el corredor es 200.
  assert.deepEqual(M.corredorDe([{ p: 100, q: 1 }, { p: 100, q: 1 }, { p: 100, q: 1 }, { p: 200, q: 97 }]),
    { piso: 200, objetivo: 200, techo: 200 });
  // Siempre un precio que se pagó: entre 100 y 120 con los mismos bultos, lo del medio es 100 (no 110).
  assert.equal(M.percentilPesado([{ p: 100, q: 10 }, { p: 120, q: 10 }], 0.5), 100);
  assert.equal(M.percentilPesado([], 0.5), null);
  assert.deepEqual([M.P_PISO, M.P_OBJETIVO, M.P_TECHO], [0.25, 0.5, 0.75]);
  // En la herramienta: la franja que se publica para esa semana es la de todos.
  const { d } = correr(seis());
  const g = d.productos[0].guia.corredor;
  assert.deepEqual(terna(g), [95, 100, 110]);
  assert.equal(g.nivel, 'semana');
  assert.equal(g.n, 6);
  assert.equal(g.q, 60);
  // La celda es producto (familia|producto) × envase × semana: la del lunes 2/11.
  assert.equal(d.productos[0].guia.ventana, '2026-11-02');
  assert.equal(d.productos[0].nombre, 'DAMASCO · CAJA 5');
});

test('cómo se lee 2: a cada cliente se lo juzga con el corredor de los demás, sin él, y el más grande no se esconde en lo suyo', () => {
  const { d } = correr(seis());
  const celda = d.productos[0].celdas[0];
  assert.deepEqual(terna(celda.juzgados.get('A').cor), [100, 105, 110]);
  assert.deepEqual(terna(celda.juzgados.get('C').cor), [95, 105, 110]);
  assert.deepEqual(terna(celda.juzgados.get('D').cor), [95, 100, 110]);
  assert.deepEqual(terna(celda.juzgados.get('E').cor), [95, 100, 105]);
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F'].map((k) => tramos(cli(d, k))),
    ['rojo', 'rojo', 'amarillo', 'verde', 'azul', 'azul']);
  // El grande: G lleva 100 bultos a 130 y cuatro chicos llevan 10 a 100. Con G adentro, su corredor
  // sería 100/130/130 y G quedaría «verde»; sin él, los demás pagaron 100: G paga arriba del techo.
  const g = [R({ cliente: 'G', cantidad: 100, precio: 130 })].concat(['H', 'I', 'J', 'K'].map((k) => R({ cliente: k, precio: 100 })));
  const x = correr(g).d;
  const rs = x.productos[0].celdas[0].rs;
  assert.equal(M.tramoDe(130, M.corredorSemana(rs, null)), 'verde');
  assert.deepEqual(terna(M.corredorSemana(rs, 'G')), [100, 100, 100]);
  assert.equal(tramos(cli(x, 'G')), 'azul');
  assert.equal(cli(x, 'G').por.azul, 100);
  // Y a cada chico se lo juzga contra el grande (los 100 bultos de G pesan): 100 queda debajo del piso.
  assert.equal(tramos(cli(x, 'H')), 'rojo');
  cerca(cli(x, 'H').plata, 10 * (130 - 100));
});

test('cómo se lee 3: hacen falta otros 4 clientes y 30 bultos con precio esa semana', () => {
  assert.equal(M.MIN_CLIENTES, 4);
  assert.equal(M.MIN_BULTOS, 30);
  // Cuatro clientes: el corredor de la semana sale (4 clientes, 40 bultos), pero a cada uno le quedan 3.
  const cuatro = ['A', 'B', 'C', 'D'].map((k, i) => R({ cliente: k, precio: 100 + 10 * i }));
  const { d, r } = correr(cuatro);
  assert.ok(d.productos[0].guia, 'la franja de la semana se publica');
  assert.equal(d.clientes.length, 0);
  assert.equal(d.afuera.length, 4);
  assert.equal(fuera(d, 'A').motivo, 'nunca hubo otros 4 clientes con precio en lo mismo la misma semana, y sumando la anterior tampoco alcanzó');
  assert.equal(r.vacio.titulo, 'No hay con qué armar el corredor');
  assert.match(r.tabla, /nunca hubo otros 4 clientes/);
  // En «Productos» la franja de esa semana sí se dibuja (con todos hay 4 clientes y 40 bultos).
  const p4 = correr(cuatro, {}, { vista: 'productos' }).r;
  assert.equal(p4.vacio, null);
  assert.match(p4.svg, /Sem\. del 2\/11: piso \$ 100 · objetivo \$ 110 · techo \$ 120/);
  // 30 bultos: sin A quedan 7 + 7 + 7 + 8 = 29 y no alcanza; sin B quedan 10 + 7 + 7 + 8 = 32.
  const pocos = [R({ cliente: 'A', cantidad: 10, precio: 90 })]
    .concat([['B', 7], ['C', 7], ['D', 7], ['E', 8]].map(([k, q], i) => R({ cliente: k, cantidad: q, precio: 100 + i })));
  const x = correr(pocos).d;
  assert.deepEqual(M.corredorSemana(x.productos[0].celdas[0].rs, 'A'), { ok: false, n: 4, q: 29 });
  // El motivo es LA razón: había otros 4 clientes; lo que faltó fueron bultos.
  assert.equal(fuera(x, 'A').motivo, 'hubo otros 4 clientes con precio en lo mismo la misma semana, pero entre ellos no llegaron a 30 bultos, y sumando la anterior tampoco alcanzó');
  assert.ok(cli(x, 'B'));
  // Con 30 justos, alcanza.
  const justos = pocos.map((f) => (f.cliente === 'E' ? R({ ...f, cantidad: 9, total: null }) : f));
  assert.ok(cli(correr(justos).d, 'A'));
});

// La semana del 26/10: R 80, P 100, S 100, Q 120 (lo del medio, 100). La del 2/11: A 99, P 110 y Q 132.
// A, sin él, tiene 2 clientes en su semana: se suma la anterior. Sin A, lo del medio de su semana es
// 110 (P) y de la anterior 100. Los relativos: 1 y 1,2 | 0,8, 1, 1 y 1,2 (10 bultos cada uno) →
// piso 1, objetivo 1, techo 1,2 → en pesos de su semana: 110 / 110 / 132. A pagó 99: rojo, y le
// faltaron 10 × (110 − 99) = 110.
const DOS = [
  R({ cliente: 'R', fecha: '2026-10-27', precio: 80 }), R({ cliente: 'P', fecha: '2026-10-27', precio: 100 }),
  R({ cliente: 'S', fecha: '2026-10-27', precio: 100 }), R({ cliente: 'Q', fecha: '2026-10-27', precio: 120 }),
  R({ cliente: 'A', precio: 99 }), R({ cliente: 'P', precio: 110 }), R({ cliente: 'Q', precio: 132 }),
];
test('cómo se lee 3: si no alcanza se suma la semana anterior, cada precio contra lo del medio de su semana, y es aproximado', () => {
  const { d, r } = correr(DOS);
  const celda = d.productos[0].celdas.find((c) => c.ventana === '2026-11-02');
  const cor = celda.juzgados.get('A').cor;
  assert.equal(cor.nivel, 'dos');
  assert.equal(cor.mediana, 110);
  assert.deepEqual(terna(cor.rel), [1, 1, 1.2]);
  cerca(cor.piso, 110); cerca(cor.objetivo, 110); cerca(cor.techo, 132);
  assert.equal(tramos(cli(d, 'A')), 'rojo');
  cerca(cli(d, 'A').plata, 110);
  assert.equal(cli(d, 'A').qAprox, 10);
  // Se dice: en el aviso (todo lo juzgado fue aproximado), en el globito y en la tabla de productos.
  assert.ok(r.avisos.some((a) => /se juzgó con la semana anterior sumada.*\*\*aproximado\*\*/.test(a)));
  assert.match(r.svg, /% juzgado con la semana anterior \(aproximado\)/);
  // Y la plata que faltó contra ese piso se dice estimada (regla 10: literal o «estimada»).
  cerca(cli(d, 'A').plataAprox, 110);
  assert.match(r.svg, /Faltó para llegar al piso: \$ 110 \(todo estimado con la semana anterior\)/);
  assert.ok(!/Faltó para llegar al piso: \$ 100 \(/.test(correr(seis()).r.svg), 'con la semana sola la plata no es estimada');
  const p = correr(DOS, {}, { vista: 'productos' }).r;
  assert.match(p.tabla, /Con la anterior \(aprox\.\)/);
  assert.match(p.svg, /Sem\. del 2\/11 \(aprox\.\): piso \$ 99 · objetivo \$ 110 · techo \$ 132/);
  // Cada semana tiene que tener al menos 2 clientes además del juzgado: sin Q en la del 2/11, A queda afuera.
  assert.equal(M.MIN_ANCLA, 2);
  const sinQ = correr(DOS.filter((f) => !(f.cliente === 'Q' && f.fecha === '2026-11-03'))).d;
  assert.ok(fuera(sinQ, 'A'));
  assert.equal(M.semanaAnterior('2026-11-02'), '2026-10-26');
  assert.equal(M.semanaAnterior('2027-01-04'), '2026-12-28');
});

test('cómo se lee 4: cada renglón cae en un color: rojo debajo del piso, amarillo hasta el objetivo, verde hasta el techo, azul arriba', () => {
  const c = { piso: 100, objetivo: 110, techo: 120 };
  assert.equal(M.tramoDe(99.99, c), 'rojo');
  assert.equal(M.tramoDe(100, c), 'amarillo');      // justo en el piso ya no es rojo
  assert.equal(M.tramoDe(109.99, c), 'amarillo');
  assert.equal(M.tramoDe(110, c), 'verde');         // justo en el objetivo, verde
  assert.equal(M.tramoDe(120, c), 'verde');         // justo en el techo, todavía verde
  assert.equal(M.tramoDe(120.01, c), 'azul');
  // Los colores, en ese orden, con su nombre en la leyenda (el color nunca va solo).
  const { r } = correr(seisSemanas());
  assert.deepEqual(r.leyenda.slice(0, 4).map((l) => l.t),
    ['Debajo del piso', 'Entre el piso y el objetivo', 'Entre el objetivo y el techo', 'Arriba del techo']);
  assert.deepEqual(M.TRAMOS.map((t) => t.color), [A.COLOR.menos, A.COLOR.serie[3], A.COLOR.serie[5], A.COLOR.serie[0]]);
  // Cada cliente, su color: A todo rojo, C todo amarillo, D todo verde, F todo azul.
  for (const [k, t, color] of [['A', 'rojo', A.COLOR.menos], ['C', 'amarillo', A.COLOR.serie[3]], ['D', 'verde', A.COLOR.serie[5]], ['F', 'azul', A.COLOR.serie[0]]]) {
    const sg = segmentos(r.svg, k);
    assert.equal(sg.length, 1, k);
    assert.equal(sg[0].tramo, t);
    assert.equal(sg[0].fill, color);
    assert.equal(sg[0].txt, '100%');
  }
});

// ── «Clientes» ───────────────────────────────────────────────────────────────────────
test('cómo se lee 5: en «Clientes» cada barra es lo juzgado de un cliente partido por color, arriba los de más rojo, y la raya marca 1 de cada 4', () => {
  // Seis semanas; X paga 90 las semanas pares y 115 las impares: mitad rojo, mitad azul.
  const filas = seisSemanas().concat([0, 1, 2, 3, 4, 5].map((i) => R({ cliente: 'X', fecha: semana(i), precio: i % 2 ? 115 : 90, remito: 'x' + i })));
  const { d, r } = correr(filas);
  const x = cli(d, 'X');
  cerca(x.parte.rojo, 0.5); cerca(x.parte.azul, 0.5);
  // Arriba los de más rojo: el orden dibujado es el del rojo, de más a menos.
  const orden = r.datos.filas.map((k) => cli(d, k).parte.rojo);
  for (let i = 1; i < orden.length; i++) assert.ok(orden[i - 1] >= orden[i], 'el orden no es por el rojo');
  assert.equal(r.datos.filas[0], 'A');
  // La barra entera es lo juzgado: los pedazos de X, rojo y azul, la mitad cada uno (con 2 px de aire).
  const sx = segmentos(r.svg, 'X');
  assert.deepEqual(sx.map((s) => s.tramo), ['rojo', 'azul']);
  const sa = segmentos(r.svg, 'A')[0];      // A: una sola parte, la barra entera
  cerca(sx[0].x0, sa.x0, 0.11);
  cerca(sx[1].x0 + sx[1].w0, sa.x0 + sa.w0, 0.11);
  cerca(sx[0].w0 + 1, sa.w0 / 2, 0.2);
  // La raya: al 25% de la barra.
  const raya = /<line class="cpr-cor-ref" x1="([\d.]+)"/.exec(r.svg);
  assert.ok(raya, 'falta la raya del 1 de cada 4');
  cerca(Number(raya[1]), sa.x0 + 0.25 * sa.w0, 0.11);
  assert.ok(textos(r.svg).some((t) => t.t === '1 de cada 4'));
  assert.ok(r.svg.indexOf('cpr-cor-ref') < r.svg.indexOf('data-tramo='), 'la raya va detrás de las barras');
});

test('cómo se lee 5: a uno que paga como los demás le toca alrededor de 1 de cada 4 en rojo; al que paga menos, mucho más', () => {
  // Ochenta semanas, de 5 a 9 clientes de 12, cada uno con un precio al azar alrededor del de la
  // semana (todos «como los demás»), más Z que paga 12% menos y W que paga 12% más.
  const rnd = A.sorteador(7);
  const filas = [];
  const pool = 'ABCDEFGHIJKL'.split('');
  for (let s = 0; s < 80; s++) {
    const f = new Date(Date.UTC(2025, 0, 7 + 7 * s)).toISOString().slice(0, 10);
    const base = 100 * (1 + 0.3 * Math.sin(s / 6));
    const ks = pool.slice();
    for (let i = ks.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ks[i], ks[j]] = [ks[j], ks[i]]; }
    for (const k of ks.slice(0, 5 + Math.floor(rnd() * 5))) {
      filas.push(R({ cliente: k, fecha: f, remito: k + s, cantidad: 5 + Math.floor(rnd() * 26), precio: Math.round(base * (0.9 + 0.2 * rnd())) }));
    }
    if (s % 2 === 0) filas.push(R({ cliente: 'Z', fecha: f, remito: 'z' + s, cantidad: 10, precio: Math.round(base * 0.88) }));
    if (s % 2 === 1) filas.push(R({ cliente: 'W', fecha: f, remito: 'w' + s, cantidad: 10, precio: Math.round(base * 1.12) }));
  }
  const { d } = correr(filas);
  const comoTodos = d.clientes.filter((c) => pool.includes(c.clave));
  assert.equal(comoTodos.length, 12);
  const q = A.sumar(comoTodos, (c) => c.qJ), rojo = A.sumar(comoTodos, (c) => c.por.rojo);
  assert.ok(rojo / q > 0.2 && rojo / q < 0.32, 'entre todos los parejos: ' + rojo / q);
  for (const c of comoTodos) assert.ok(c.parte.rojo > 0.1 && c.parte.rojo < 0.5, c.clave + ': ' + c.parte.rojo);
  assert.ok(cli(d, 'Z').parte.rojo > 0.75, 'el que paga menos: ' + cli(d, 'Z').parte.rojo);
  assert.ok(cli(d, 'W').parte.rojo < 0.05, 'el que paga más: ' + cli(d, 'W').parte.rojo);
  assert.ok(cli(d, 'Z').cumplimiento < 95 && cli(d, 'W').cumplimiento > 105);
});

test('cómo se lee 6: «Faltó para el piso» es lo que habrían pagado esos bultos al precio del piso menos lo que pagaron; contra el objetivo, 100 es lo del medio y 96 es 4% menos', () => {
  const { d, r } = correr(seis());
  cerca(cli(d, 'A').plata, 10 * (100 - 90));
  cerca(cli(d, 'B').plata, 10 * (100 - 95));
  assert.equal(cli(d, 'C').plata, 0);            // amarillo: no le faltó para el piso
  cerca(d.tot.plata, 150);
  assert.equal(r.kpis[0].t, 'Faltó para llegar al piso');
  assert.equal(r.kpis[0].v, '$ 150');
  assert.match(r.kpis[0].s, /^en 2 clientes: /);
  // Contra el objetivo: lo que pagó sobre lo que habría pagado a lo del medio de los demás.
  cerca(cli(d, 'A').cumplimiento, 900 / 1050 * 100);
  cerca(cli(d, 'D').cumplimiento, 105);
  assert.match(r.tabla, /<b>85,7<\/b>/);
  assert.match(r.tabla, /<b>105,0<\/b>/);
  // 96 = 4% menos: G paga 96 y los otros cuatro, 100.
  const g = ['H', 'I', 'J', 'K'].map((k) => R({ cliente: k, precio: 100 })).concat(R({ cliente: 'G', precio: 96 }));
  const x = correr(g);
  cerca(cli(x.d, 'G').cumplimiento, 96);
  assert.match(x.r.svg, /Contra el objetivo: 96,0 \(-4,0%\)/);
  // «En el globito de cada barra»: el de la barra misma (cada pedazo de color), no sólo el del nombre.
  const tipBarra = /<g class="cpr-m" data-tip="([^"]*)" data-clave="G" data-tramo="rojo">/.exec(x.r.svg);
  assert.ok(tipBarra, 'falta la barra de G');
  assert.match(tipBarra[1], /Contra el objetivo: 96,0 \(-4,0%\)/);
  assert.match(x.r.svg, /Faltó para llegar al piso: \$ 40/);
  // En la columna de la plata del dibujo, lo de cada uno; el que no tuvo rojo, una raya.
  const t = textos(r.svg);
  assert.ok(t.some((z) => z.t === '$ 100' && z.ancla === 'end'));
  assert.ok(t.some((z) => z.t === '—' && z.ancla === 'end'));
  assert.ok(t.some((z) => z.t === 'Faltó para el piso'));
});

test('cómo se lee 7: la barra hueca es poca base, más de la mitad sin precio o una diferencia que puede ser casualidad (el margen de la base, al 95%)', () => {
  // Una semana: 10 bultos juzgados, poca base. Hueca: blanca por dentro, el borde de su color.
  const una = correr(seis());
  assert.equal(cli(una.d, 'A').pocaBase, true);
  assert.equal(cli(una.d, 'A').solido, false);
  const h = segmentos(una.r.svg, 'A')[0];
  assert.equal(h.fill, '#fff');
  assert.equal(h.stroke, A.COLOR.menos);
  // Seis semanas iguales: base firme, la barra llena.
  const seisS = correr(seisSemanas());
  const a = cli(seisS.d, 'A');
  assert.equal(a.pocaBase, false);
  assert.equal(a.firme, true);
  assert.equal(a.solido, true);
  assert.equal(segmentos(seisS.r.svg, 'A')[0].fill, A.COLOR.menos);
  // Poca base también con 3 semanas, si son menos de 20 bultos: Y lleva 5 por semana.
  const chico = correr(seisSemanas().concat([0, 1, 2].map((i) => R({ cliente: 'Y', fecha: semana(i), cantidad: 5, remito: 'y' + i }))));
  assert.equal(cli(chico.d, 'Y').nCeldas, 3);
  assert.equal(cli(chico.d, 'Y').qJ, 15);
  assert.equal(cli(chico.d, 'Y').pocaBase, true);
  // Más de la mitad de lo suyo sin precio: provisorio, hueca aunque la base alcance.
  const prov = correr(seisSemanas().concat(R({ cliente: 'A', precio: 0, total: 0, cantidad: 70, remito: 'sp' })));
  assert.equal(cli(prov.d, 'A').provisorio, true);
  assert.equal(segmentos(prov.r.svg, 'A')[0].fill, '#fff');
  // Puede ser casualidad: ocho semanas en que X paga 90, 115, 100, 120, 95, 108, 92 y 111 (los demás,
  // siempre lo mismo): su margen cruza el 100.
  const PX = [90, 115, 100, 120, 95, 108, 92, 111];
  const filas = PX.flatMap((p, i) => seis(semana(i)).concat(R({ cliente: 'X', fecha: semana(i), precio: p, remito: 'x' + i })));
  const { d, r } = correr(filas);
  const x = cli(d, 'X');
  assert.ok(x.ic.lo < 100 && x.ic.hi > 100, 'el margen de X tendría que cruzar el 100');
  assert.equal(x.firme, false);
  assert.ok(segmentos(r.svg, 'X').every((s) => s.fill === '#fff'));
  assert.match(r.svg, /Puede ser casualidad: el margen de error cruza el 100/);
  // El margen es el de la base: las semanas sorteadas con semilla fija, el piso con la dispersión
  // de toda la cartera y el 95%. Se rearma con lo juzgado en cada celda y da exactamente lo mismo.
  const cs = new Map();
  for (const p of d.productos) {
    for (const c of p.celdas) {
      for (const [k, j] of c.juzgados) {
        if (!cs.has(k)) cs.set(k, []);
        cs.get(k).push({ key: c.key, ventana: c.ventana, imp: j.imp, aRef: j.aObj, qP: j.q });
      }
    }
  }
  const disp = A.dispersion([...cs.values()]);
  for (const c of d.clientes) {
    const mio = cs.get(c.clave).sort((u, v) => (u.key < v.key ? -1 : 1));
    assert.deepEqual(c.ic, A.margenIndice(mio, { semilla: A.hashTexto('corredor|' + c.clave), sigma: disp }), c.clave);
  }
  assert.equal(x.ic.nivel, 0.95);
  assert.match(r.tabla, /Margen 95%/);
});

test('cómo se lee 8: lo sin precio cuenta en lo remitido y nunca en el corredor; los precios raros tampoco', () => {
  const sin = seis().concat(R({ cliente: 'G', precio: 0, total: 0, cantidad: 100, remito: 'g' }),
    R({ cliente: 'A', precio: 0, total: 0, cantidad: 50, remito: 'a2' }));
  const { d, r } = correr(sin);
  // El corredor no se movió: los mismos números que sin esos renglones.
  assert.deepEqual(terna(d.productos[0].guia.corredor), [95, 100, 110]);
  assert.deepEqual(terna(d.productos[0].celdas[0].juzgados.get('A').cor), [100, 105, 110]);
  assert.deepEqual(['A', 'B', 'C', 'D', 'E', 'F'].map((k) => tramos(cli(d, k))), ['rojo', 'rojo', 'amarillo', 'verde', 'azul', 'azul']);
  // Pero cuenta en lo remitido.
  assert.equal(cli(d, 'A').q, 60);
  assert.equal(cli(d, 'A').qP, 10);
  assert.equal(cli(d, 'A').qJ, 10);
  assert.equal(fuera(d, 'G').motivo, 'todo sin precio todavía');
  assert.equal(d.tot.qSin, 150);
  assert.equal(d.tot.qTot, 210);
  assert.ok(r.avisos.some((a) => a.startsWith('**71% de lo remitido está sin precio todavía** (150 bultos')));
  assert.equal(r.kpis[3].s, 'de los que tienen precio; 71% de lo remitido está sin precio todavía');
  assert.match(correr(sin, {}, { vista: 'productos' }).r.tabla, />71%</);
  // Un precio raro (diez veces lo de la semana) queda afuera del precio: el corredor es el mismo.
  const raro = seis().concat(R({ cliente: 'H', precio: 1000, remito: 'h' }));
  const x = correr(raro);
  assert.equal(x.ctx.raros.length, 1);
  assert.deepEqual(terna(x.d.productos[0].guia.corredor), [95, 100, 110]);
  assert.equal(fuera(x.d, 'H').motivo, 'su precio quedó afuera por raro');
});

// ── «Productos» ──────────────────────────────────────────────────────────────────────
test('cómo se lee 9: en «Productos» cada semana tiene su franja del piso al techo con la raya del objetivo, arriba la última semana con datos (referencia, no predicción) y los puntos son los elegidos', () => {
  // Dos semanas: la segunda, todo 20 más caro → 115 / 120 / 130.
  const filas = seis('2026-11-03').concat(seis('2026-11-10', 20));
  const { d, r } = correr(filas, { seguidos: ['A'] }, { vista: 'productos' }, 1000);
  const p = d.productos[0];
  assert.equal(p.guia.ventana, '2026-11-09');
  assert.deepEqual(terna(p.guia.corredor), [115, 120, 130]);
  assert.match(r.svg, /Sem\. del 9\/11: piso \$ 115 · objetivo \$ 120 · techo \$ 130/);
  assert.match(r.svg, /Lo que pagaron los clientes la última semana con datos \(semana del 9\/11[^)]*\):&#10;piso \$ 115 · objetivo \$ 120 · techo \$ 130/);
  assert.match(r.svg, /Es una referencia, no una predicción/);
  // Las franjas: una por semana, del techo al piso, y la raya del objetivo adentro, a su altura.
  const franjas = [...r.svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)" rx="2" fill="#cfd4dc"\/><line x1="[\d.]+" x2="[\d.]+" y1="([\d.]+)"/g)]
    .map((m) => ({ y: Number(m[1]), h: Number(m[2]), yObj: Number(m[3]) }));
  assert.equal(franjas.length, 2);
  // Semana 1: 95 a 110 con el objetivo en 100 (un tercio desde abajo); semana 2: 115 a 130, objetivo 120.
  for (const f of franjas) cerca((f.y + f.h - f.yObj) / f.h, 1 / 3, 0.02);
  cerca(franjas[0].h, franjas[1].h, 0.2);
  assert.ok(franjas[1].y < franjas[0].y, 'la segunda semana va más arriba: es más cara');
  // Los puntos: lo que pagó A cada semana (90 y 110), con su clave para abrir la ficha.
  const puntos = [...r.svg.matchAll(/<g class="cpr-m" data-tip="([^"]*)" data-clave="A"><circle cx="[\d.]+" cy="([\d.]+)"/g)];
  assert.equal(puntos.length, 2);
  assert.match(puntos[0][1], /^A · DAMASCO · CAJA 5&#10;semana del 2\/11[^&]*&#10;Pagó \$ 90 por bulto/);
  assert.ok(r.leyenda.some((l) => l.t === 'A'), 'el elegido está en la leyenda');
  // Sin elegidos, no hay puntos.
  assert.ok(!/<circle/.test(correr(filas, {}, { vista: 'productos' }).r.svg));
  // Puntos, de los primeros 3 elegidos (con más no se vería la franja); el cuarto se nombra en una nota.
  assert.equal(M.MAX_PUNTOS, 3);
  const cuatro = correr(filas, { seguidos: ['A', 'B', 'C', 'D'] }, { vista: 'productos' }, 1000).r;
  const xs = (k) => [...cuatro.svg.matchAll(new RegExp('data-clave="' + k + '"><circle cx="([\\d.]+)"', 'g'))].map((m) => Number(m[1]));
  for (const k of 'ABC') assert.equal(xs(k).length, 2, k);
  assert.ok(!cuatro.svg.includes('data-clave="D"'));
  assert.ok(cuatro.notas.some((n) => n.startsWith('**Los puntos son de los primeros 3 elegidos:**') && n.includes('D se ve en «Clientes»')));
  // Cada uno corrido a su lado, siempre el mismo: en la misma semana no se tapan.
  assert.ok(xs('A')[0] < xs('B')[0] && xs('B')[0] < xs('C')[0]);
  // La franja aproximada va hueca y punteada.
  const ap = correr(DOS, {}, { vista: 'productos' }).r;
  assert.match(ap.svg, /fill="#fff" stroke="[^"]+" stroke-width="1\.5" stroke-dasharray="3 2"/);
  assert.ok(ap.leyenda.some((l) => l.hueco && l.t === 'Aproximado: con la semana anterior'));
});

test('cómo se lee 10: un clic en una barra, en un nombre o en un punto abre la ficha (data-clave en cada marca y en la tabla)', () => {
  const filas = seisSemanas();
  const { r } = correr(filas, { seguidos: ['A'] });
  const marcas = [...r.svg.matchAll(/<g class="cpr-m"([^>]*)>/g)];
  assert.ok(marcas.length >= 6 * 3);
  for (const m of marcas) {
    assert.match(m[1], / data-tip="[^"]+"/);
    assert.match(m[1], / data-clave="[A-F]"/);
  }
  for (const k of 'ABCDEF') assert.ok(r.tabla.includes('<a class="cpr-at-cli" data-clave="' + k + '"'), k);
  const p = correr(filas, { seguidos: ['A', 'F'] }, { vista: 'productos' }).r;
  assert.equal((p.svg.match(/data-clave="A"/g) || []).length, 6);
  assert.equal((p.svg.match(/data-clave="F"/g) || []).length, 6);
  // Cada semana de la franja tiene su globito, aunque no abra ninguna ficha.
  assert.equal((p.svg.match(/<g class="cpr-m" data-tip="DAMASCO · CAJA 5 · semana/g) || []).length, 6);
});

// ── lo demás ─────────────────────────────────────────────────────────────────────────
test('siempre por semana: «Comparar en» no cambia nada y no se avisa', () => {
  assert.deepEqual(COR.usa, ['base']);
  const filas = seisSemanas().concat(DOS);
  const base = correr(filas).d;
  for (const momento of ['dia', 'mes', 'periodo']) assert.deepEqual(correr(filas, { momento }).d, base, momento);
});

test('contra «sólo los elegidos»: el corredor se arma entre ellos, los otros se cuentan, y con menos de 5 no hay corredor', () => {
  const filas = seis();
  const { d, r } = correr(filas, { base: 'elegidos', seguidos: ['A', 'B', 'C', 'D', 'E'] });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['A', 'B', 'C', 'D', 'E']);
  assert.equal(d.noElegidos, 1);
  // E, sin F: los otros son A 90, B 95, C 100 y D 105 → 90 / 95 / 100: E (110) paga arriba del techo.
  assert.deepEqual(terna(d.productos[0].celdas[0].juzgados.get('E').cor), [90, 95, 100]);
  assert.ok(!r.tabla.includes('data-clave="F"'));
  assert.ok(r.avisos.some((a) => a.startsWith('Se compara **sólo entre los clientes elegidos**') && a.includes('El otro cliente no entra.')));
  const cuatro = correr(filas, { base: 'elegidos', seguidos: ['A', 'B', 'C', 'D'] }).r;
  assert.equal(cuatro.vacio.titulo, 'No hay con qué armar el corredor');
  assert.match(cuatro.vacio.texto, /hacen falta al menos 5 clientes elegidos/);
});

test('las fichas de arriba: la plata que faltó, qué parte quedó debajo, a quién le faltó más (con base firme) y cuánto se pudo juzgar', () => {
  const { r } = correr(seisSemanas());
  assert.deepEqual(r.kpis.map((k) => k.t), ['Faltó para llegar al piso', 'Debajo del piso', 'A quién le faltó más', 'Bultos juzgados']);
  assert.equal(r.kpis[0].v, '$ 900');           // seis semanas × (100 de A + 50 de B)
  assert.equal(r.kpis[0].tono, 'menos');
  assert.equal(r.kpis[1].v, '33%');
  assert.equal(r.kpis[1].s, '120 de 360 bultos juzgados; a uno que paga como los demás le toca alrededor de 1 de cada 4');
  assert.equal(r.kpis[2].v, 'A');
  assert.equal(r.kpis[2].s, '$ 600 para el piso; 100% de sus bultos juzgados debajo');
  assert.equal(r.kpis[3].v, '100%');
  // Con barras huecas solamente, no se nombra a nadie.
  assert.equal(correr(seis()).r.kpis[2].v, '—');
  // Se nombra al que más plata dejó, no al de más rojo. B lleva 100 bultos por semana, la mitad a 95
  // (debajo de su piso, 100) y la mitad a 101: 50% en rojo y 6 × 50 × 5 = $ 1.500. A, todo en rojo,
  // pero con 10 bultos contra un piso de 95: 6 × 10 × 5 = $ 300.
  const bb = [0, 1, 2, 3, 4, 5].flatMap((i) => seis(semana(i)).filter((f) => f.cliente !== 'B')
    .concat(R({ cliente: 'B', fecha: semana(i), cantidad: 50, precio: 95, remito: 'b1' + i }), R({ cliente: 'B', fecha: semana(i), cantidad: 50, precio: 101, remito: 'b2' + i })));
  const k = correr(bb);
  cerca(cli(k.d, 'A').parte.rojo, 1);
  cerca(cli(k.d, 'A').plata, 300);
  cerca(cli(k.d, 'B').parte.rojo, 0.5);
  cerca(cli(k.d, 'B').plata, 1500);
  assert.ok(cli(k.d, 'A').solido && cli(k.d, 'B').solido);
  assert.equal(k.r.kpis[2].v, 'B');
  assert.equal(k.r.kpis[2].s, '$ 1.500 para el piso; 50% de sus bultos juzgados debajo');
  // En «Productos», el producto donde más faltó.
  const p = correr(seisSemanas().concat(seisSemanas().map((f) => ({ ...f, producto: 'CAJA 10', envase: 'CAJA 10 KG', precio: f.precio * 3, total: f.total * 3 }))), {}, { vista: 'productos' }).r;
  assert.equal(p.kpis[2].t, 'Donde más faltó');
  assert.equal(p.kpis[2].v, 'DAMASCO · CAJA 10');
  assert.equal(p.kpis[2].s, '$ 2.700 para el piso; 33% de sus bultos juzgados debajo');
});

test('se ven los 15 que más llevan y los elegidos; los demás están en la tabla y se avisa cuántos', () => {
  const filas = [];
  for (let i = 0; i < 6; i++) {
    for (let k = 1; k <= 20; k++) filas.push(R({ cliente: 'C' + String(k).padStart(2, '0'), fecha: semana(i), cantidad: 10 + k, precio: 90 + ((k * 7 + i * 3) % 30), remito: k + '-' + i }));
  }
  const { d, r } = correr(filas, { seguidos: ['C01'] });
  assert.equal(r.datos.filas.length, 16);           // los 15 que más llevan (C06 a C20) y C01, elegido
  assert.ok(r.datos.filas.includes('C01'));
  assert.ok(!r.datos.filas.includes('C02'));
  assert.equal(r.datos.ocultos, 4);
  assert.ok(textos(r.svg).some((t) => t.t === 'y 4 clientes más en la tabla'));
  assert.ok(r.notas.some((n) => n.includes('los otros 4 están en la tabla')));
  for (const c of d.clientes) assert.ok(r.tabla.includes('data-clave="' + c.clave + '"'));
  const todos = correr(filas, { seguidos: ['C01'] }, { filas: 'todos' }).r;
  assert.equal(todos.datos.filas.length, 20);
  assert.equal(correr(filas, {}, { filas: '30' }).r.datos.filas.length, 20);
});

test('lo que trae el Excel se escribe como texto: nombres con < " & no se cuelan en el dibujo ni en la tabla', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const filas = [];
  for (let i = 0; i < 4; i++) {
    for (const [k, p] of [['MALO"<x>', 80], ['B', 100], ['C', 105], ['D', 110], ['E', 115]]) {
      filas.push(R({ cliente: k === 'MALO"<x>' ? malo : k, clave: k, fecha: semana(i), cantidad: 30, precio: p, remito: k + i, familia: 'F<b>', producto: '<i>P</i>', envase: '<script>alert(2)</script>' }));
      // El mismo producto en otro envase: el nombre del producto lleva el envase entre paréntesis.
      filas.push(R({ cliente: k === 'MALO"<x>' ? malo : k, clave: k, fecha: semana(i), cantidad: 30, precio: p * 2, remito: k + i + 'b', familia: 'F<b>', producto: '<i>P</i>', envase: '<img src=y onerror=alert(3)> "&\' 9 KG' }));
    }
  }
  for (const vista of ['clientes', 'productos']) {
    const { r } = correr(filas, { seguidos: ['MALO"<x>', 'ZZ<s>'] }, { vista }, 800);
    for (const t of [r.svg, r.tabla]) {
      assert.ok(!t.includes('<img') && !t.includes('<script') && !t.includes('onerror=alert(1)>') && !t.includes('onerror=alert(3)>'), 'se coló una etiqueta');
      assert.ok(!t.includes('F<b>') && !t.includes('<i>P'), 'se coló el producto');
      assert.ok(!t.includes('data-clave="MALO"<'), 'se coló la clave');
    }
    assert.ok(r.svg.includes('data-clave="MALO&quot;&lt;x&gt;"'));
    assert.ok(!/data-tip="[^"]*[<>]/.test(r.svg));
    // Lo que el panel escribe como texto va sin escapar (lo escapa el panel): ni &lt; ni &amp;.
    for (const s of [...r.avisos, ...r.notas, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]), ...r.leyenda.map((l) => l.t)]) {
      assert.ok(!/&lt;|&amp;|&quot;/.test(s), 'escapado dos veces: ' + s);
    }
    assert.ok(r.avisos.some((a) => a.startsWith('**ZZ<s>** (elegido) no tiene remitos')));
  }
  // El envase se ve, escapado, en la tabla de productos.
  const tp = correr(filas, {}, { vista: 'productos' }, 1400).r.tabla;
  assert.ok(tp.includes('(&lt;img src=y onerror=alert(3)&gt; &quot;&amp;&#39; 9 KG)'), 'el envase no se ve o no se escapó');
});

test('casos borde: sin remitos, un solo cliente, todo sin precio y nadie con 4 más', () => {
  const nada = correr([]).r;
  assert.equal(nada.vacio.titulo, 'No hay remitos para mirar');
  assert.equal(nada.svg, '');
  const uno = correr([R({ cliente: 'A' }), R({ cliente: 'A', fecha: '2026-11-10' })]).r;
  assert.equal(uno.vacio.titulo, 'No hay con qué armar el corredor');
  assert.match(uno.vacio.texto, /un solo cliente/);
  assert.match(uno.tabla, /data-clave="A"/);
  const sinP = correr(['A', 'B', 'C', 'D', 'E'].map((k) => R({ cliente: k, precio: 0, total: 0 }))).r;
  assert.match(sinP.vacio.texto, /sin precio todavía/);
  assert.equal((sinP.tabla.match(/<tr data-clave=/g) || []).length, 5);
  assert.match(sinP.tabla, /todo sin precio todavía/);
  const pocos = correr(['A', 'B', 'C'].map((k) => R({ cliente: k }))).r;
  assert.match(pocos.vacio.texto, /Ninguna semana hubo otros 4 clientes con precio/);
  // Un elegido que no tiene remitos en lo que se mira, se avisa.
  assert.ok(correr(seis(), { seguidos: ['ZZZ'] }).r.avisos.some((a) => a.startsWith('**ZZZ** (elegido) no tiene remitos')));
});

test('analizar es pura y repetible: el mismo dato da lo mismo y no toca los renglones', () => {
  const filas = seisSemanas().concat(DOS);
  const ctx1 = A.armarContexto(filas), ctx2 = A.armarContexto(filas);
  const antes = JSON.stringify(ctx1.filas);
  const d1 = COR.analizar(ctx1, { vista: 'clientes', filas: '15' });
  assert.equal(JSON.stringify(ctx1.filas), antes);
  const d2 = COR.analizar(ctx2, { vista: 'clientes', filas: '15' });
  assert.deepEqual(d1, d2);
  assert.deepEqual(COR.dibujar(d1, { ancho: 900 }), COR.dibujar(d2, { ancho: 900 }));
});

// Veintiséis semanas, cinco productos de nombre largo y nueve clientes (algunos de nombre largo).
function temporada() {
  const rnd = A.sorteador(11);
  const filas = [];
  const nombres = ['COMERCIALIZADORA DEL NORTE GRANDE S.A.', 'LA QUINTA DE PEÑA', 'DISTRIBUIDORA OESTE', 'AGRO JP S.A.S.', 'B'];
  const prods = [['DAMASCO', 'LNB 10 CUBETAS BANDEJA CARTON'], ['MELON', 'ROCIO DE MIEL'], ['UVA', 'RED GLOBE 8 KG'], ['SANDIA', 'GRANDE'], ['CIRUELA', 'D AGEN 10 KG']];
  for (let s = 0; s < 26; s++) {
    for (const [fa, pr] of prods) {
      for (let k = 0; k < 9; k++) {
        const n = k < nombres.length ? nombres[k] : 'CLIENTE ' + k;
        filas.push(R({ cliente: n, fecha: new Date(Date.UTC(2026, 5, 2 + 7 * s)).toISOString().slice(0, 10), familia: fa, producto: pr, envase: '',
          cantidad: 5 + Math.floor(rnd() * 40), precio: Math.round(9000 + 60000 * rnd()), remito: s + '-' + k }));
      }
    }
  }
  return filas;
}
const LARGOS = ['COMERCIALIZADORA DEL NORTE GRANDE S.A.', 'LA QUINTA DE PEÑA'];
// Un producto chico: tres clientes por semana, que cambian de una semana a la otra. Ninguna semana
// alcanza sola: la primera queda «No alcanza» y las otras se arman con la anterior (aproximado).
const kiwi = () => [0, 1, 2, 3].flatMap((s) => [0, 1, 2].map((i) => R({ cliente: 'KIWI ' + 'AB'[s % 2] + (i + 1),
  fecha: new Date(Date.UTC(2026, 5, 2 + 7 * s)).toISOString().slice(0, 10), familia: 'KIWI', producto: 'GRANDE', envase: '',
  cantidad: 10, precio: 20000 + 1000 * i, remito: 'K' + s + i })));

test('el ancho: se dibuja al ancho recibido, entre 320 y 1.800, y en las dos vistas nada se sale', () => {
  const filas = temporada();
  for (const vista of ['clientes', 'productos']) {
    for (const [pedido, W] of [[100, 320], [360, 360], [720, 720], [1400, 1400], [5000, 1800]]) {
      const { r } = correr(filas, { seguidos: LARGOS }, { vista }, pedido);
      assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '" viewBox="0 0 ' + W + ' ' + r.alto + '"'));
      for (const m of r.svg.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
        assert.ok(Number(m[1]) >= -0.5 && Number(m[1]) + Number(m[3]) <= W + 0.5, vista + ': una barra se sale a ' + W + ' px');
        assert.ok(Number(m[2]) >= -0.5 && Number(m[2]) + Number(m[4]) <= r.alto + 0.5, vista + ': una barra se sale por abajo a ' + W + ' px');
      }
      // Los textos: ninguno empieza antes de 0 ni termina después del ancho (la negrita, 8% más ancha).
      const ts = textos(r.svg);
      assert.ok(ts.length > 20, 'no se encontraron los textos');
      for (const t of ts) {
        const w = A.anchoTexto(t.t, t.tam) * (t.negrita ? 1.08 : 1);
        const x0 = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
        assert.ok(x0 >= -0.5 && x0 + w <= W + 0.5, vista + ': «' + t.t + '» se sale a ' + W + ' px');
        assert.ok(t.y <= r.alto, vista + ': «' + t.t + '» queda abajo del dibujo');
      }
      // En «Clientes» el nombre no pisa la barra.
      if (vista === 'clientes') {
        const x0Barra = Math.min(...[...r.svg.matchAll(/data-tramo="\w+"><rect x="([\d.]+)"/g)].map((m) => Number(m[1])));
        for (const t of ts.filter((z) => z.x === 8 && z.y > 38)) {
          assert.ok(8 + A.anchoTexto(t.t, t.tam) * (t.negrita ? 1.08 : 1) <= x0Barra, '«' + t.t + '» pisa la barra a ' + W + ' px');
        }
      }
    }
  }
});

test('la tabla entra en su ancho: ningún título ni número se corta, y lo que no entra queda en el globito', () => {
  // Y uno que no se puede juzgar: es el único que lleva peras.
  const filas = temporada().concat(kiwi(), R({ cliente: 'SOLITARIO', fecha: '2026-06-02', familia: 'PERA', producto: 'UNICA', envase: '', cantidad: 10, precio: 15000, remito: 'S1' }));
  // Lo mínimo que mide en el navegador (anchoTexto mide de más: títulos hasta 14%, números hasta 21%).
  const titulo = (t) => Math.max(...t.split(/\s+/).map((p) => (A.anchoTexto(p.toUpperCase(), 10.5) + 0.84 * p.length) / 1.14));
  const valor = (t) => A.anchoTexto(t, 12) / 1.21;
  const vistas = {};
  for (const vista of ['clientes', 'productos']) {
    for (const W of [360, 650, 1000, 1400]) {
      const { r } = correr(filas, { seguidos: LARGOS }, { vista }, W);
      const T = Math.max(540, W);   // en un teléfono el panel la deja en 540 y la desliza adentro de su recuadro
      const pct = [...r.tabla.matchAll(/<col style="width:([\d.]+)%">/g)].map((m) => Number(m[1]));
      assert.ok(A.sumar(pct) <= 100.01, vista + ' ' + W + ': suman ' + A.sumar(pct) + '%');
      const px = pct.map((p) => p / 100 * T - 12);
      const th = [...r.tabla.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => desc(m[1]));
      assert.equal(th.length, pct.length);
      th.forEach((t, i) => assert.ok(px[i] >= titulo(t), vista + ' ' + W + ': el título «' + t + '» no entra'));
      // Los números: ninguno se corta (el nombre sí, con «…» y su title; lo que se parte, en renglones).
      for (const fila of r.tabla.split('<tbody>')[1].split('</tbody>')[0].split('</tr>').filter((x) => x.includes('<td'))) {
        [...fila.matchAll(/<td style="([^"]*)"[^>]*>(.*?)<\/td>/g)].forEach((m, i) => {
          if (i === 0) return;
          const t = desc(m[2].replace(/<[^>]*>/g, ''));
          // Lo que se parte, se parte en los espacios comunes: cada pedazo entra entero.
          const pedazos = m[1].includes('white-space:normal') ? t.split(/[ \t\n]+/) : [t];
          for (const p of pedazos) assert.ok(px[i] >= valor(p), vista + ' ' + W + ': «' + p + '» no entra en «' + th[i] + '»');
        });
      }
      vistas[vista + W] = { th, r, px };
    }
  }
  // Ancho: todas las columnas.
  assert.equal(vistas.clientes1400.th.length, 10);
  assert.equal(vistas.productos1400.th.length, 10);
  // A 650 no entran «Contra el objetivo» ni el margen: los dos quedan en el globito de «Confianza».
  assert.ok(!vistas.clientes650.th.includes('Contra el objetivo'));
  assert.ok(vistas.clientes650.th.includes('Piso a objetivo'));
  assert.match(vistas.clientes650.r.tabla, /title="[^"]*Contra el objetivo: [\d,]+ \(margen de error: [\d,]+ a [\d,]+\)/);
  // En un teléfono, de los cuatro colores queda el rojo, y los cuatro van en su globito.
  assert.deepEqual(vistas.clientes360.th.filter((t) => /piso|techo|objetivo/i.test(t)), ['Debajo del piso', 'Faltó para el piso', 'Contra el objetivo']);
  assert.match(vistas.clientes360.r.tabla, /title="Debajo del piso: [^"]*&#10;Entre el piso y el objetivo: [^"]*&#10;Entre el objetivo y el techo: [^"]*&#10;Arriba del techo: /);
  // «Esa semana» va siempre en un renglón (con espacio duro). Y con lugar de sobra, lo que se parte
  // entra entero en uno: a 1.000 y a 1.400, «Con la anterior (aprox.)» y «Puede ser casualidad».
  const entero = (t) => A.anchoTexto(t, 12) / 1.05;   // lo más que mide en el navegador
  for (const W of [360, 650, 1000, 1400]) {
    const v = vistas['productos' + W], i = v.th.indexOf('Cómo se armó');
    assert.ok(v.px[i] >= valor('Esa semana'), W + ': «Esa semana» se parte');
    assert.ok(v.r.tabla.includes('Esa\u00a0semana') && v.r.tabla.includes('Con la anterior (aprox.)') && v.r.tabla.includes('No\u00a0alcanza'));
  }
  for (const W of [1000, 1400]) {
    const p = vistas['productos' + W], c = vistas['clientes' + W];
    assert.ok(p.px[p.th.indexOf('Cómo se armó')] >= entero('Con la anterior (aprox.)'), W + ': «Con la anterior (aprox.)» se parte');
    assert.ok(c.px[c.th.indexOf('Confianza')] >= entero('Puede ser casualidad'), W + ': «Puede ser casualidad» se parte');
  }
  // Una razón larga (la de uno que no se pudo juzgar) se parte en renglones: no se come la tabla.
  const razon = 'nunca hubo otros 4 clientes con precio en lo mismo la misma semana, y sumando la anterior tampoco alcanzó';
  const c14 = vistas.clientes1400;
  assert.ok(c14.r.tabla.includes(razon));
  assert.ok(c14.px[c14.th.indexOf('Confianza')] < entero(razon), 'la razón larga se come la tabla');
  // En «Productos», lo que no entra (clientes y bultos de la semana) va en el globito de la semana.
  assert.ok(!vistas.productos360.th.includes('Clientes'));
  assert.match(vistas.productos360.r.tabla, /title="semana del [^"]*&#10;\d+ clientes con precio; [\d.]+ bultos con precio/);
});

test('con 14.000 renglones tarda menos de un segundo', () => {
  const rnd = A.sorteador(3);
  const filas = [];
  for (let s = 0; s < 26; s++) {
    const f = new Date(Date.UTC(2026, 5, 2 + 7 * s)).toISOString().slice(0, 10);
    for (let pr = 0; pr < 8; pr++) {
      for (let i = 0; i < 68; i++) {
        const k = Math.floor(rnd() * 48);
        filas.push(R({ cliente: 'CLIENTE ' + k, fecha: f, producto: 'P' + pr, envase: '', cantidad: 1 + Math.floor(rnd() * 30),
          precio: rnd() < 0.45 ? 0 : Math.round(20000 + 5000 * rnd()), total: null, remito: s + '-' + pr + '-' + i }));
      }
    }
  }
  assert.ok(filas.length > 14000);
  for (const vista of ['clientes', 'productos']) {
    let mejor = Infinity;
    for (let i = 0; i < 2; i++) {
      const t0 = performance.now();
      correr(filas, { seguidos: ['CLIENTE 1'] }, { vista }, 1400);
      mejor = Math.min(mejor, performance.now() - t0);
    }
    assert.ok(mejor < 1000, vista + ': tardó ' + Math.round(mejor) + ' ms');
  }
});

test('el catálogo la tiene lista: sin «pendiente», en «mesa», con sus controles, y corre de punta a punta', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  const h = CAT.herramienta('corredor');
  assert.equal(h, COR);
  assert.ok(!('pendiente' in h));
  assert.equal(h.grupo, 'mesa');
  assert.equal(h.orden, 10);
  assert.equal(h.comoSeLee.length, 10);
  assert.deepEqual(CAT.opcionesDe(h, {}), { vista: 'clientes', filas: '15' });
  assert.deepEqual(CAT.opcionesDe(h, { vista: 'productos', filas: 'todos' }), { vista: 'productos', filas: 'todos' });
  assert.deepEqual(CAT.opcionesDe(h, { vista: '<script>', filas: '99' }), { vista: 'clientes', filas: '15' });
  const r = CAT.correrHerramienta('corredor', seisSemanas(), { seguidos: ['A'], momento: 'mes', vista: 'productos' }, { ancho: 700 });
  assert.equal(r.pendiente, false);
  assert.ok(r.svg.startsWith('<svg'));
  assert.equal(r.op.vista, 'productos');
  // No usa «Comparar en»: el aviso del mes no aparece.
  assert.ok(!r.avisos.includes(CAT.AVISO_MOMENTO.mes));
});

test('el «Cómo se lee» dice los números del código', () => {
  const c = COR.comoSeLee.join(' ');
  assert.match(COR.comoSeLee[2], new RegExp('otros ' + M.MIN_CLIENTES + ' clientes\\*\\*.*\\*\\*' + M.MIN_BULTOS + ' bultos\\*\\*'));
  assert.match(COR.comoSeLee[0], /cuarta parte de los bultos.*lo del medio.*cuarta parte/);
  assert.match(COR.comoSeLee[4], /\*\*1 de cada 4\*\*/);
  assert.match(COR.comoSeLee[8], new RegExp('Los puntos son los primeros ' + M.MAX_PUNTOS + ' clientes elegidos'));
  assert.match(c, /\*\*rojo\*\*, debajo del piso; \*\*amarillo\*\*, entre el piso y el objetivo; \*\*verde\*\*, entre el objetivo y el techo; \*\*azul\*\*, arriba del techo/);
  assert.ok(!/90 ?%/.test(c), 'el margen es al 95%, nunca «90%»');
});

// ── La cuenta a mano, con casos que no son los de arriba (los hizo el revisor) ─────────────────
test('la cuenta a mano: bultos desparejos en una semana', () => {
  // A 20 bultos a 50, B 5 a 60, C 10 a 55, D 15 a 70, E 10 a 65 (60 bultos).
  // Con todos, ordenados: 50 (20) · 55 (30) · 60 (35) · 65 (45) · 70 (60). Piso: el primero que llega a 15 → 50;
  // objetivo, a 30 → 55; techo, a 45 → 65.
  // Sin A (40): 55 (10) · 60 (15) · 65 (25) · 70 (40) → piso 55 (llega a 10), objetivo 65 (a 20), techo 70 (a 30).
  //   A paga 50: rojo; faltó 20 × (55 − 50) = 100; contra el objetivo 1.000 ÷ (20 × 65) = 76,9.
  // Sin C (50): 50 (20) · 60 (25) · 65 (35) · 70 (50) → 50 / 60 / 70: C paga 55, amarillo; 550 ÷ 600 = 91,7.
  // Sin D (45): 50 (20) · 55 (30) · 60 (35) · 65 (45) → 50 / 55 / 60: D paga 70, azul.
  // Sin B (55): 50 (20) · 55 (30) · 65 (40) · 70 (55) → 50 / 55 / 70: B paga 60, verde.
  // Sin E (50): 50 (20) · 55 (30) · 60 (35) · 70 (50) → 50 / 55 / 70: E paga 65, verde.
  const filas = [['A', 20, 50], ['B', 5, 60], ['C', 10, 55], ['D', 15, 70], ['E', 10, 65]].map(([k, q, p]) => R({ cliente: k, cantidad: q, precio: p, remito: k }));
  const { d, r } = correr(filas);
  const celda = d.productos[0].celdas[0];
  assert.deepEqual(terna(celda.corredor), [50, 55, 65]);
  assert.deepEqual(terna(celda.juzgados.get('A').cor), [55, 65, 70]);
  assert.deepEqual(terna(celda.juzgados.get('C').cor), [50, 60, 70]);
  assert.deepEqual(terna(celda.juzgados.get('D').cor), [50, 55, 60]);
  assert.deepEqual(terna(celda.juzgados.get('B').cor), [50, 55, 70]);
  assert.deepEqual(terna(celda.juzgados.get('E').cor), [50, 55, 70]);
  assert.deepEqual(['A', 'B', 'C', 'D', 'E'].map((k) => tramos(cli(d, k))), ['rojo', 'verde', 'amarillo', 'azul', 'verde']);
  cerca(cli(d, 'A').plata, 100);
  cerca(cli(d, 'A').cumplimiento, 1000 / 1300 * 100);
  cerca(cli(d, 'C').cumplimiento, 550 / 600 * 100);
  assert.deepEqual(d.tot.por, { rojo: 20, amarillo: 10, verde: 15, azul: 15 });
  assert.equal(r.kpis[1].v, '33%');
  // Lo sin precio de A (40 bultos) y un F no elegido que regala la fruta no mueven nada contra «sólo los elegidos».
  const mas = filas.concat(R({ cliente: 'F', cantidad: 100, precio: 10, remito: 'F' }), R({ cliente: 'A', cantidad: 40, precio: 0, total: 0, remito: 'A2' }));
  const e = correr(mas, { base: 'elegidos', seguidos: ['A', 'B', 'C', 'D', 'E'] });
  assert.deepEqual(terna(e.d.productos[0].celdas[0].juzgados.get('A').cor), [55, 65, 70]);
  assert.equal(cli(e.d, 'A').provisorio, true);     // 20 con precio de 60 remitidos
  assert.ok(e.r.avisos.some((a) => a.startsWith('**40% de lo remitido está sin precio todavía** (40 bultos')));
});

test('la cuenta a mano: dos semanas con bultos desparejos', () => {
  // Semana del 26/10: P 10 a 100, S 5 a 105, Q 30 a 110, R 10 a 120. Lo del medio: 110 (llega a 27,5 con Q).
  // Semana del 2/11: A 10 a 95, P 20 a 121, Q 10 a 99. A, sin él, tiene 2 clientes: se suma la anterior.
  // Sin A, lo del medio de su semana: Q 99 (10) · P 121 (30) → 121. Relativos: Q 99/121 = 0,818 (10),
  // P 1 (20) | P 100/110 = 0,909 (10), S 0,955 (5), Q 1 (30), R 1,091 (10). 85 bultos, 4 clientes.
  // Ordenados: 0,818 (10) · 0,909 (20) · 0,955 (25) · 1 (45, P) · 1 (75, Q) · 1,091 (85).
  // Piso: llega a 21,25 → 0,955 → 121 × 105/110 = 115,5; objetivo: a 42,5 → 1 → 121; techo: a 63,75 → 1 → 121.
  // A paga 95: rojo; faltó 10 × (115,5 − 95) = 205; contra el objetivo 950 ÷ 1.210 = 78,5.
  const filas = [R({ cliente: 'P', fecha: '2026-10-27', cantidad: 10, precio: 100 }), R({ cliente: 'S', fecha: '2026-10-27', cantidad: 5, precio: 105 }),
    R({ cliente: 'Q', fecha: '2026-10-27', cantidad: 30, precio: 110 }), R({ cliente: 'R', fecha: '2026-10-27', cantidad: 10, precio: 120 }),
    R({ cliente: 'A', cantidad: 10, precio: 95 }), R({ cliente: 'P', cantidad: 20, precio: 121 }), R({ cliente: 'Q', cantidad: 10, precio: 99 })];
  const { d } = correr(filas);
  const cor = d.productos[0].celdas.find((c) => c.ventana === '2026-11-02').juzgados.get('A').cor;
  assert.equal(cor.nivel, 'dos');
  assert.equal(cor.n, 4);
  assert.equal(cor.q, 85);
  cerca(cor.piso, 121 * 105 / 110); cerca(cor.objetivo, 121); cerca(cor.techo, 121);
  cerca(cli(d, 'A').plata, 205);
  cerca(cli(d, 'A').cumplimiento, 950 / 1210 * 100);
  // La semana del 26/10 publica su franja (4 clientes, 55 bultos: 105 / 110 / 110), pero a ninguno se lo
  // puede juzgar: sin él quedan 3, y no hay semana anterior. Su motivo es ése.
  assert.deepEqual(terna(d.productos[0].celdas[0].corredor), [105, 110, 110]);
  assert.equal(fuera(d, 'R').motivo, 'nunca hubo otros 4 clientes con precio en lo mismo la misma semana, y sumando la anterior tampoco alcanzó');
});

test('«los que más llevan» se cuentan en plata de esa semana y no en bultos; si se mezclan familias, se avisa', () => {
  // Dieciséis clientes llevan damasco (de 10 a 25 cajas a $ 100) y cinco llevan sandía (8 bines a $ 5.000).
  // Por bultos, los 15 primeros serían todos de damasco; valorizado, los de sandía llevan 40.000 cada uno.
  const filas = [];
  for (let k = 0; k < 16; k++) filas.push(R({ cliente: 'D' + String(k).padStart(2, '0'), cantidad: 10 + k, precio: 100 + (k % 5), remito: 'd' + k }));
  for (let k = 0; k < 5; k++) filas.push(R({ cliente: 'S' + k, familia: 'SANDIA', producto: 'BIN', envase: 'BIN', cantidad: 8, precio: 5000 + 10 * k, remito: 's' + k }));
  const { d, r, ctx } = correr(filas);
  assert.equal(d.clientes.length, 21);
  // El valorizado es el de la base (porCliente().vv), aunque acá se pida una vez por celda.
  const pcB = A.porCliente(ctx);
  for (const c of d.clientes) cerca(c.vv, pcB.get(c.clave).vv, 1e-6);
  const t = correr(temporada().concat(R({ cliente: 'B', precio: 0, total: 0, cantidad: 40, remito: 'sp' }))), pcT = A.porCliente(t.ctx);
  for (const c of [...t.d.clientes, ...t.d.afuera]) cerca(c.vv, pcT.get(c.clave).vv, 1e-6);
  assert.equal(r.datos.filas.length, 15);
  for (let k = 0; k < 5; k++) assert.ok(r.datos.filas.includes('S' + k), 'S' + k + ' lleva más que cualquiera de damasco');
  assert.equal(d.familiasJuzgadas, 2);
  assert.ok(r.avisos.some((a) => a.startsWith('Lo juzgado es de **2 familias**: las partes de cada barra')));
  assert.ok(correr(filas, {}, { vista: 'productos' }).r.avisos.some((a) => a.startsWith('Lo juzgado es de **2 familias**: la ficha «Debajo del piso» cuenta bultos')));
  assert.ok(!correr(seis()).r.avisos.some((a) => a.includes('familias**')));
  // Los productos también se ordenan por lo que valen: la sandía (200.000) antes que el damasco (~28.000).
  assert.equal(d.productos[0].item, 'SANDIA|BIN');
});

test('contra «sólo los elegidos» con 1 y con 3 elegidos: no hay corredor y se dice cuántos hacen falta', () => {
  for (const seg of [['A'], ['A', 'B', 'C']]) {
    const { d, r } = correr(seis(), { base: 'elegidos', seguidos: seg });
    assert.equal(d.clientes.length, 0);
    assert.equal(d.noElegidos, 6 - seg.length);
    assert.match(r.vacio.texto, /hacen falta al menos 5 clientes elegidos/);
    assert.ok(r.avisos.some((a) => a.includes('Los otros ' + (6 - seg.length) + ' clientes no entran.')));
    // Ningún no elegido aparece, ni como «afuera» con un motivo.
    assert.deepEqual(d.afuera.map((a) => a.clave).sort(), seg);
    const p = correr(seis(), { base: 'elegidos', seguidos: seg }, { vista: 'productos' }).r;
    assert.equal(p.vacio.titulo, 'Ningún producto tuvo corredor');
    assert.match(p.vacio.texto, /hacen falta al menos 4 clientes elegidos/);
  }
  // Todo sin precio, en «Productos»: se dice eso.
  const sinP = correr(['A', 'B', 'C', 'D', 'E'].map((k) => R({ cliente: k, precio: 0, total: 0 })), {}, { vista: 'productos' }).r;
  assert.match(sinP.vacio.texto, /sin precio todavía/);
});

// ══ CLUSTERS (V1166) ═════════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de un
// cluster o comparar clusters entre sí». Con «Comparar: Clusters», a cada cluster se lo juzga con el
// corredor de los clientes de afuera de él.
// Siete clientes la misma semana, 10 bultos cada uno: A 90, B 95, C 100, D 105, E 92, F 120, G 130.
// Uno = {A, B}, Dos = {B, C}, Tres = {D}; E, F y G no están en ninguno («Sin cluster»).
const P7 = { A: 90, B: 95, C: 100, D: 105, E: 92, F: 120, G: 130 };
const siete = (fecha = '2026-11-03', precios = P7) => Object.entries(precios).map(([k, p]) => R({ cliente: k, fecha, precio: p, remito: k + fecha }));
const CL3 = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }, { id: 3, nombre: 'Tres', claves: ['D'] }];

test('con clusters, a cada cluster se lo juzga con el corredor de los clientes de afuera de él: un cliente que está en dos nunca entra en el corredor de un cluster suyo, y en el de los otros cuenta una vez', () => {
  // Uno {A, B}: los de afuera C 100, D 105, E 92, F 120, G 130 (50 bultos) → piso 100 (el 2º),
  //   objetivo 105 (el 3º), techo 120 (el 4º). A 90 y B 95, rojos: faltó 10 × 10 + 10 × 5 = 150.
  //   Contra el objetivo: (900 + 950) / (20 × 105) = 88,10.
  // Dos {B, C}: los de afuera A 90, D 105, E 92, F 120, G 130 → piso 92, objetivo 105, techo 120.
  //   B 95 y C 100, amarillos. Contra el objetivo: (950 + 1.000) / 2.100 = 92,86.
  // Tres {D}: los de afuera A, B, C, E, F, G (60 bultos) → piso 92, objetivo 95, techo 120: D 105, verde.
  // Sin cluster {E, F, G}: los de afuera A 90, B 95, C 100, D 105 (B UNA vez: 40 bultos) → piso 90,
  //   objetivo 95, techo 100. E 92 amarillo; F y G azules. Si B contara dos veces (por estar en Uno y
  //   en Dos), el piso sería 95 y E saldría rojo.
  const { d, r } = correr(siete(), { unidad: 'clusters', clusters: CL3 });
  assert.equal(d.unidad, 'clusters');
  const u = (k) => cli(d, k);
  assert.deepEqual(['cl:1', 'cl:2', 'cl:3', 'cl:sin'].map((k) => tramos(u(k))), ['rojo', 'amarillo', 'verde', 'amarillo,azul']);
  const cor = (k) => d.productos[0].celdas[0].juzgados.get(k).cor;
  assert.deepEqual(terna(cor('cl:1')), [100, 105, 120]);
  assert.deepEqual(terna(cor('cl:2')), [92, 105, 120]);
  assert.deepEqual(terna(cor('cl:3')), [92, 95, 120]);
  assert.deepEqual(terna(cor('cl:sin')), [90, 95, 100]);
  assert.deepEqual([cor('cl:1').n, cor('cl:sin').n, cor('cl:sin').q], [5, 4, 40]);
  cerca(u('cl:1').plata, 150);
  cerca(u('cl:1').cumplimiento, 100 * 1850 / 2100);
  cerca(u('cl:2').cumplimiento, 100 * 1950 / 2100);
  assert.deepEqual([u('cl:1').nClientes, u('cl:sin').nClientes, u('cl:sin').nombre], [2, 3, 'Sin cluster']);
  // El globito y la tabla hablan del cluster; el clic abre su ficha.
  assert.match(r.svg, /data-clave="cl:1"/);
  assert.match(r.svg, /Cluster de 2 clientes con remitos, juzgado con el corredor de los clientes de afuera de él/);
  assert.match(r.tabla, />Cluster</);
  assert.equal(r.kpis[0].s, 'en 1 cluster: lo que habrían pagado esos bultos al precio del piso, menos lo que pagaron');
});

test('con clusters, en las fichas de arriba cada renglón cuenta una sola vez: lo de un cliente de dos clusters se reparte entre los dos', () => {
  // Los mismos siete. B está en Uno (rojo, faltaron 50) y en Dos (amarillo): en los totales, mitad y mitad.
  //   Juzgados: 70 bultos (los 7 renglones, una vez cada uno; sumando por cluster serían 80).
  //   Rojo: A 10 + B 5 = 15 · amarillo: B 5 + C 10 + E 10 = 25 · verde: D 10 · azul: F y G, 20.
  //   Faltó para el piso: A 100 + la mitad de los 50 de B = 125 (sumando por cluster, 150).
  //   Lo remitido: 70 bultos, todos con precio.
  const { d, r } = correr(siete(), { unidad: 'clusters', clusters: CL3 });
  cerca(d.tot.qJ, 70);
  assert.deepEqual(Object.values(d.tot.por).map((v) => Math.round(v * 1e9) / 1e9), [15, 25, 10, 20]);
  cerca(d.tot.plata, 125);
  assert.deepEqual([d.tot.qTot, d.tot.qP, d.tot.qSin], [70, 70, 0]);
  assert.equal(r.kpis[0].v, '$ 125');
  assert.equal(r.kpis[3].v, '100%');
  assert.equal(d.compartidos, 1);
  assert.ok(r.notas.some((n) => n.startsWith('**1 cliente está en más de un cluster:**')));
  // Lo de cada cluster, entero: B suma en los dos.
  assert.deepEqual([cli(d, 'cl:1').qJ, cli(d, 'cl:2').qJ], [20, 20]);
});

test('con clusters, la casualidad del margen tiene de piso la de los clientes', () => {
  // Seis semanas de los siete, cada precio movido −5%, 0 o +5% según la semana y el cliente.
  const f = [];
  for (let i = 0; i < 6; i++) {
    const pr = {};
    Object.entries(P7).forEach(([k, p], j) => { pr[k] = p * (1 + 0.05 * (((i * 2 + j) % 3) - 1)); });
    f.push(...siete(semana(i), pr));
  }
  const ctx = A.armarContexto(f, { unidad: 'clusters', clusters: CL3 });
  const d = COR.analizar(ctx, {});
  const deCli = COR.analizar(ctx.comoClientes(), {}).casualidad;
  assert.deepEqual(d.casualidad.deClientes, deCli);
  for (const m of ['celdas', 'ventanas']) assert.equal(d.casualidad[m], Math.max(d.casualidad.deUnidades[m], deCli[m]));
  assert.ok(deCli.ventanas > d.casualidad.deUnidades.ventanas, JSON.stringify(d.casualidad));
});

test('«Sólo los del cluster X»: cada cliente del cluster con el corredor de los otros del mismo cluster, y los de afuera no entran', () => {
  // Súper = los seis de siempre (A 90 … F 120); G y H, de afuera, pagan 200. Con «Sólo los del
  // cluster», G y H no entran: los colores son los de los seis solos (ver arriba): A y B rojos, C
  // amarillo, D verde, E y F azules. Contra todos, F (120) tendría de techo 200 y saldría verde.
  const SUPER = [{ id: 9, nombre: 'Súper', claves: ['A', 'B', 'C', 'D', 'E', 'F'] }];
  const f = seis().concat([R({ cliente: 'G', precio: 200, remito: 'G1' }), R({ cliente: 'H', precio: 200, remito: 'H1' })]);
  const { d, r } = correr(f, { base: 'c:9', clusters: SUPER });
  assert.deepEqual(Object.keys(P6).map((k) => tramos(cli(d, k))), ['rojo', 'rojo', 'amarillo', 'verde', 'azul', 'azul']);
  assert.equal(tramos(cli(correr(f, { clusters: SUPER }).d, 'F')), 'verde');
  assert.deepEqual([d.basePedida, d.noElegidos, d.clientes.length + d.afuera.length], ['c:9', 2, 6]);
  assert.ok(r.avisos.includes('Se compara **sólo entre los del cluster «Súper»**: el corredor se arma con lo que pagaron ellos y cada uno se juzga contra los otros del mismo cluster. Los otros 2 clientes no entran. Hacen falta 5 clientes del cluster o más que lleven lo mismo la misma semana.'));
  // Un cluster de tres: a ninguno le quedan otros 4. Uno de uno: no hay con quién.
  const chico = correr(f, { base: 'c:10', clusters: [{ id: 10, nombre: 'Chico', claves: ['A', 'B', 'C'] }] });
  assert.equal(chico.r.vacio.texto, 'Adentro del cluster «Chico» hacen falta al menos 5 clientes del cluster que lleven lo mismo la misma semana (el cliente y otros 4). Sumale clientes al cluster, o poné «Comparar: Clientes».');
  assert.equal(fuera(chico.d, 'A').motivo, 'nunca hubo otros 4 clientes del cluster «Chico» con precio en lo mismo la misma semana, y sumando la anterior tampoco alcanzó');
  const solo = correr(f, { base: 'c:11', clusters: [{ id: 11, nombre: 'Solo', claves: ['A'] }] }).r;
  assert.match(solo.vacio.texto, /^El cluster «Solo» necesita al menos dos clientes con remitos/);
});

test('sin clusters armados se dice; con un solo cluster que junta a todos, hacen falta al menos dos', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  const sin = CAT.correrHerramienta('corredor', siete(), { unidad: 'clusters' }, { clusters: [] });
  assert.equal(sin.sinClusters, 'ninguno');
  assert.equal(sin.vacio.titulo, 'Todavía no hay clusters');
  const todos = CAT.correrHerramienta('corredor', siete(), { unidad: 'clusters' }, { clusters: [{ id: 1, nombre: 'Todos', claves: Object.keys(P7) }] });
  assert.equal(todos.sinClusters, undefined);
  assert.match(todos.vacio.texto, /^Para comparar clusters hacen falta al menos dos clusters con remitos/);
  const tres = CAT.correrHerramienta('corredor', siete(), { unidad: 'clusters' }, { clusters: CL3 });
  assert.equal(tres.sinClusters, undefined);
  assert.equal(tres.unidad, 'clusters');
  assert.deepEqual(CAT.catalogo().herramientas.find((h) => h.id === 'corredor').unidades, ['clientes', 'clusters']);
});

test('con «Comparar: Clientes», tener clusters armados no cambia nada', () => {
  const f = seisSemanas().concat(siete(semana(2)).map((r) => ({ ...r, cliente: r.cliente + '2', clave: r.clave + '2' })));
  for (const opc of [{}, { base: 'elegidos', seguidos: ['A', 'B', 'C', 'D', 'E', 'F'] }, { seguidos: ['A'] }]) {
    for (const op of [{}, { vista: 'productos' }]) {
      assert.deepEqual(COR.analizar(A.armarContexto(f, { ...opc, clusters: CL3 }), op), COR.analizar(A.armarContexto(f, opc), op));
    }
  }
});

// ── REVISIÓN ADVERSARIA DE CLUSTERS (V1166) ─────────────────────────────────────────
// CL3 (Uno = {A, B}, Dos = {B, C}, Tres = {D}) contra «sólo los elegidos» con Uno y «Sin cluster»
// (E, F, G): B está en Uno y en Dos, pero Dos no se juzga. Entre los que se juzgan nadie está en dos
// y la nota de los compartidos («a cada cluster suyo lo juzga con su corredor... repartido entre sus
// clusters») sería falsa: lo de B va entero a Uno.
test('con clusters y «sólo los elegidos», los compartidos son los de los clusters que se juzgan', () => {
  const { d, r } = correr(siete(), { unidad: 'clusters', clusters: CL3, base: 'elegidos', clustersSel: ['1', 'sin'] });
  assert.equal(d.compartidos, 0);
  assert.ok(!r.notas.some((n) => /en más de un cluster/.test(n)), r.notas.join(' | '));
  const todos = correr(siete(), { unidad: 'clusters', clusters: CL3 });
  assert.equal(todos.d.compartidos, 1);
  assert.ok(todos.r.notas.some((n) => n.startsWith('**1 cliente está en más de un cluster:**')));
});

// ══ CLUSTERS SACADOS ARRIBA (V1168) ═════════════════════════════════════════════════
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Desde la V1168
// sólo los clusters elegidos se juzgan. Con «Contra: todos los demás clientes», los clientes de un cluster
// sacado siguen armando el corredor de los que quedan (lo de cada uno no cambia), pero no son de lo que se
// mira: no cuentan en las fichas de arriba, ni traen sus productos a «Productos», ni aparecen.
// Hallazgos V1168-L4-03 y F4.
test('con clusters sacados y «Contra: todos los demás clientes», «Bultos juzgados» cuenta sólo lo de los clusters elegidos, cada renglón una vez, y el aviso de lo sin precio habla de todos los que arman el corredor', () => {
  // Los siete de siempre (10 bultos con precio cada uno), más 10 bultos sin precio de A (Uno) y 40 de G
  // (Sin cluster).
  //   Sólo Uno {A, B}: lo suyo son 30 bultos (A 10 y 10 sin precio, B 10): 20 con precio y 10 sin precio.
  //     Su corredor, sin A ni B: E 92, C 100, D 105, F 120 y G 130 → 100 / 105 / 120; A (90) y B (95),
  //     rojos: 20 juzgados, faltaron 10 × 10 + 10 × 5 = 150; contra el objetivo 1.850 ÷ 2.100 = 88,1.
  //     «Bultos juzgados» = 20 ÷ 20 = 100% (antes, 20 ÷ 70 con precio de los siete = 29%), y sin precio,
  //     10 ÷ 30 = 33% (antes, 50 ÷ 120 = 42%).
  //   El corredor lo arman los siete: 120 bultos, 50 sin precio (A 10 + G 40) = 42%. El aviso dice eso,
  //     y que es de todos los que lo arman.
  //   Uno y Dos {B, C}: cada renglón una vez: A 20, B 10, C 10 = 40 bultos, 30 con precio, 10 sin.
  //     Juzgados: A 10 + B 5 + 5 (repartido entre sus dos clusters) + C 10 = 30 → 100% (si B contara dos
  //     veces, 30 ÷ 40 = 75%; antes, 30 ÷ 70 = 43%); sin precio, 10 ÷ 40 = 25%.
  //   Con todos elegidos no hay nadie afuera de lo que se mira: 120 bultos, 70 con precio, 50 sin; el aviso
  //     de siempre.
  const f = siete().concat(R({ cliente: 'A', precio: 0, total: 0, cantidad: 10, remito: 'a-sin' }),
    R({ cliente: 'G', precio: 0, total: 0, cantidad: 40, remito: 'g-sin' }));
  const uno = correr(f, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] });
  assert.deepEqual([uno.d.tot.qTot, uno.d.tot.qP, uno.d.tot.qSin, uno.d.tot.qJ], [30, 20, 10, 20]);
  const bj = (r) => r.kpis.find((k) => k.t === 'Bultos juzgados');
  assert.equal(bj(uno.r).v, '100%');
  assert.equal(bj(uno.r).s, 'de los que tienen precio; 33% de lo remitido está sin precio todavía');
  assert.deepEqual(uno.d.corredorTodos, { q: 120, qP: 70, qSin: 50 });
  assert.ok(uno.r.avisos.includes('**42% de lo remitido a todos los clientes que arman el corredor está sin precio todavía** (50 bultos en consignación sin liquidar), también de los que no están en ningún cluster elegido: no cuenta en el corredor, y cuando se liquide, el corredor puede moverse.'), uno.r.avisos.join(' | '));
  assert.ok(!uno.r.avisos.some((a) => a.startsWith('**42% de lo remitido está sin precio')));
  const dos = correr(f, { unidad: 'clusters', clusters: CL3, clustersSel: ['1', '2'] });
  assert.deepEqual([dos.d.tot.qTot, dos.d.tot.qP, dos.d.tot.qSin], [40, 30, 10]);
  cerca(dos.d.tot.qJ, 30);
  assert.equal(bj(dos.r).v, '100%');
  assert.equal(bj(dos.r).s, 'de los que tienen precio; 25% de lo remitido está sin precio todavía');
  const todos = correr(f, { unidad: 'clusters', clusters: CL3 });
  assert.deepEqual([todos.d.tot.qTot, todos.d.tot.qP, todos.d.tot.qSin], [120, 70, 50]);
  assert.equal(todos.d.corredorTodos, null);
  assert.ok(todos.r.avisos.some((a) => a.startsWith('**42% de lo remitido está sin precio todavía** (50 bultos')));
  // Lo de Uno no cambia por sacar a los otros: el mismo corredor, los mismos colores, la misma plata.
  const deUno = (x) => { const c = cli(x.d, 'cl:1'); return [terna(x.d.productos[0].celdas[0].juzgados.get('cl:1').cor), tramos(c), c.qJ, c.plata, c.cumplimiento]; };
  assert.deepEqual(deUno(uno), deUno(todos));
  assert.deepEqual(deUno(uno).slice(0, 4), [[100, 105, 120], 'rojo', 20, 150]);
  cerca(deUno(uno)[4], 100 * 1850 / 2100);
  // Y los sacados no aparecen en ningún lado, en ninguna de las dos vistas.
  for (const op of [{}, { vista: 'productos' }]) {
    const r = correr(f, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] }, op).r;
    const todo = [r.svg, r.tabla, JSON.stringify([r.kpis, r.notas, r.avisos, r.leyenda, r.vacio])].join('\n');
    assert.ok(!/\bDos\b|\bTres\b|Sin cluster|cl:(?:2|3|sin)\b/.test(todo), JSON.stringify(op) + ': ' + (/.{0,60}(?:\bDos\b|\bTres\b|Sin cluster|cl:(?:2|3|sin)\b).{0,60}/.exec(todo) || [''])[0]);
  }
});

test('con «Contra: todos los demás clientes», sacar clusters arriba no le cambia el margen de error a los que quedan: la casualidad de los clusters se mide con todos', () => {
  // Tres semanas, 10 bultos cada uno. Uno = {A}, que paga 95 las tres; Dos = {B}: 80, 100 y 120; C, D, E,
  // F, G y H (Sin cluster) pagan 100 siempre. Lo del medio de los demás es 100 para todos, todas las semanas.
  // La casualidad es cuánto se mueve ln(lo que pagó ÷ lo del medio) de cada uno de una semana a otra,
  // juntando a todos (dispersion() de la base). Cada semana de cada uno pesa 10 × 100 = 1.000.
  //   Uno: ln 0,95 las tres semanas: no se mueve (0 sobre 2.000).
  //   Dos: ln 0,8 = −0,2231, ln 1 = 0 y ln 1,2 = 0,1823; su promedio, −0,0136; los desvíos al cuadrado
  //   suman 0,04391 + 0,00019 + 0,03839 = 0,08248 → 82,48 sobre 2.000.
  //   Sin cluster no se juzga (sin sus clientes quedan A y B: hacen falta 4).
  //   De los clusters, con todos elegidos: √(82,48 ÷ 4.000) = 0,1436. De los clientes (los 8; C a H no se
  //   mueven): √(82,48 ÷ 16.000) = 0,0718. Se usa la mayor: 0,1436.
  //   Con sólo Uno arriba, medida sólo con los elegidos, la de los clusters daba 0 y quedaba la de los
  //   clientes (0,0718): el margen de Uno se angostaba sin que cambiara nada de lo suyo. Ahora es 0,1436.
  const f = [0, 1, 2].flatMap((i) => Object.entries({ A: 95, B: [80, 100, 120][i], C: 100, D: 100, E: 100, F: 100, G: 100, H: 100 })
    .map(([k, p]) => R({ cliente: k, fecha: semana(i), precio: p, remito: k + i })));
  const CL2 = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }];
  const todos = correr(f, { unidad: 'clusters', clusters: CL2 }).d;
  const uno = correr(f, { unidad: 'clusters', clusters: CL2, clustersSel: ['1'] }).d;
  for (const m of ['celdas', 'ventanas']) {
    cerca(todos.casualidad.deUnidades[m], 0.1436, 1e-4);
    cerca(todos.casualidad.deClientes[m], 0.0718, 1e-4);
    cerca(todos.casualidad[m], 0.1436, 1e-4);
  }
  assert.deepEqual(uno.casualidad, todos.casualidad);
  assert.deepEqual(cli(uno, 'cl:1').ic, cli(todos, 'cl:1').ic);
  assert.deepEqual(uno.clientes.map((c) => c.clave), ['cl:1']);
});

test('con clusters sacados, en «Productos» van los productos que llevaron los clusters elegidos, por lo que valen para ellos; la franja la siguen armando todos', () => {
  // Los siete llevan damasco: DAMASCO · CAJA 5 vale 7.320 ÷ 70 = 104,57 el bulto esa semana. PERA la llevan
  // A (1 bulto) y C, D, E, F y G (100 cada uno), a 100. CIRUELA, sólo C, D, E, F y G (10 cada uno, a 50).
  //   Con todos elegidos, por lo que vale lo de todos: PERA 501 × 100 = 50.100, DAMASCO 7.320 y CIRUELA
  //   50 × 50 = 2.500.
  //   Sólo Uno {A, B}: la ciruela no la llevó ninguno de ellos y no va (ni en el dibujo, ni en la tabla, ni
  //   en las notas). Lo que valen para Uno: DAMASCO 20 × 104,57 = 2.091 y PERA 1 × 100 = 100: primero el
  //   damasco (antes iban los tres, la pera primero).
  //   La franja del damasco es la de los siete, elegidos o no: 90, 92, 95, 100, 105, 120 y 130, 10 bultos
  //   cada uno (70) → piso, el que llega a 17,5: 92; objetivo, a 35: 100; techo, a 52,5: 120.
  const f = siete()
    .concat(['A', 'C', 'D', 'E', 'F', 'G'].map((k) => R({ cliente: k, familia: 'PERA', producto: 'CAJA 18', envase: 'CAJA 18 KG', cantidad: k === 'A' ? 1 : 100, precio: 100, remito: 'p' + k })))
    .concat(['C', 'D', 'E', 'F', 'G'].map((k) => R({ cliente: k, familia: 'CIRUELA', producto: 'CAJA 10', envase: 'CAJA 10 KG', precio: 50, remito: 'c' + k })));
  const op = { vista: 'productos' };
  const todos = correr(f, { unidad: 'clusters', clusters: CL3 }, op);
  assert.deepEqual(todos.d.productos.map((p) => p.nombre), ['PERA · CAJA 18', 'DAMASCO · CAJA 5', 'CIRUELA · CAJA 10']);
  const uno = correr(f, { unidad: 'clusters', clusters: CL3, clustersSel: ['1'] }, op);
  assert.deepEqual(uno.d.productos.map((p) => p.nombre), ['DAMASCO · CAJA 5', 'PERA · CAJA 18']);
  assert.deepEqual(uno.d.productos.map((p) => p.q), [20, 1]);
  for (const x of [uno.r.svg, uno.r.tabla, ...uno.r.notas]) assert.ok(!x.includes('CIRUELA'), x.slice(0, 120));
  assert.match(uno.r.svg, /DAMASCO · CAJA 5/);
  assert.deepEqual(terna(uno.d.productos[0].guia.corredor), [92, 100, 120]);
  assert.deepEqual(terna(todos.d.productos[1].guia.corredor), [92, 100, 120]);
  // Con clientes, todo igual: van los tres, por lo que vale lo de todos.
  assert.deepEqual(correr(f, {}, op).d.productos.map((p) => p.nombre), ['PERA · CAJA 18', 'DAMASCO · CAJA 5', 'CIRUELA · CAJA 10']);
});

// Hallazgos F8, V1168-L4-04 y «vacíos con un solo cluster»: con un solo cluster elegido arriba, el vacío
// decía «hacen falta al menos dos clusters... Armá otro cluster» y nombraba «Sin cluster», cuando los otros
// existen y están sacados arriba.
test('con un solo cluster elegido arriba, el vacío dice elegir otros arriba o el motivo de verdad, y no «Armá otro cluster»', () => {
  // Uno {A, B} lleva CEREZA, que nadie más lleva; los otros cinco, el damasco de siempre.
  //   · Contra todos los demás: a Uno se lo juzga contra los clientes de afuera de él (los cinco), y
  //     ninguno llevó cereza: ése es el motivo, en el vacío y en la tabla.
  //   · Contra sólo los clusters elegidos: con uno solo el corredor es de sus clientes y no hay contra quién
  //     juzgarlo: elegí arriba al menos dos, o compará contra todos los demás. En «Productos», lo mismo
  //     (la franja de la cereza tendría 2 clientes: hacen falta 4).
  const cer = ['A', 'B'].map((k) => R({ cliente: k, familia: 'CEREZA', producto: 'BANDEJA', envase: 'BANDEJA', precio: 50, remito: 'c' + k }))
    .concat(siete().filter((x) => !['A', 'B'].includes(x.cliente)));
  const opc = (base, sel, clusters = CL3) => ({ unidad: 'clusters', clusters, base, clustersSel: sel });
  const todos = correr(cer, opc('todos', ['1']));
  assert.equal(todos.r.vacio.texto, 'Ninguna semana hubo otros 4 clientes de afuera del cluster con precio que sumen 30 bultos en el mismo producto, y sumando la semana anterior tampoco alcanzó. Probá con más fechas o con todas las familias.');
  assert.equal(fuera(todos.d, 'cl:1').motivo, 'nunca hubo otros 4 clientes de afuera del cluster con precio en lo mismo la misma semana, y sumando la anterior tampoco alcanzó');
  const eleg = correr(cer, opc('elegidos', ['1']));
  const elegirMas = 'Con «Contra: sólo los clusters elegidos», el corredor se arma sólo con los clientes de los clusters elegidos, y hay uno solo con remitos en lo que se está mirando. Elegí arriba al menos dos clusters, o compará contra todos los demás.';
  assert.equal(eleg.r.vacio.texto, elegirMas);
  assert.equal(correr(cer, opc('elegidos', ['1']), { vista: 'productos' }).r.vacio.texto, elegirMas);
  //   · Tres {D} elegido solo, sin remitos en lo que se mira: hay que elegir otro arriba. «Productos» no
  //     dibuja el damasco de los clusters sacados (antes, su franja y 4 fichas en cero). Con Tres y Cuatro
  //     (que no tiene a nadie con remitos), ninguno de los dos.
  const sinD = siete().filter((x) => x.cliente !== 'D');
  for (const vista of ['clientes', 'productos']) {
    const r = correr(sinD, opc('todos', ['3']), { vista }).r;
    assert.equal(r.vacio.texto, 'El cluster elegido no tiene remitos en lo que se está mirando. Elegí arriba otros clusters, o probá con otras fechas.');
    assert.equal(r.svg, '');
    assert.deepEqual(r.kpis, []);
    assert.ok(r.avisos.includes('**Tres** no tiene remitos en lo que se está mirando.'), r.avisos.join(' | '));
  }
  const CL4 = CL3.concat({ id: 4, nombre: 'Cuatro', claves: ['Z'] });
  assert.equal(correr(sinD, opc('elegidos', ['3', '4'], CL4)).r.vacio.texto,
    'Ninguno de los clusters elegidos tiene remitos en lo que se está mirando. Elegí arriba otros clusters, o probá con otras fechas.');
  //   · Uno con todo sin precio, contra todos los demás: el corredor lo arman los de afuera, con precio; lo
  //     que falta es precio de Uno, no corredor. En «Productos» la franja del damasco sí sale, con los 5
  //     que tienen precio (50 bultos): E 92, C 100, D 105, F 120 y G 130 → piso, el que llega a 12,5: 100;
  //     objetivo, a 25: 105; techo, a 37,5: 120.
  const unoSin = siete().map((x) => (['A', 'B'].includes(x.cliente) ? R({ ...x, precio: 0, total: 0 }) : x));
  const s = correr(unoSin, opc('todos', ['1']));
  assert.equal(s.r.vacio.texto, 'Todo lo del cluster elegido está sin precio todavía (consignación sin liquidar): cuenta en lo remitido, pero no tiene precio para juzgarlo contra el corredor.');
  assert.equal(fuera(s.d, 'cl:1').motivo, 'todo sin precio todavía');
  const sp = correr(unoSin, opc('todos', ['1']), { vista: 'productos' });
  assert.equal(sp.r.vacio, null);
  assert.deepEqual(terna(sp.d.productos[0].guia.corredor), [100, 105, 120]);
  // Ningún vacío de éstos manda a armar otro cluster ni nombra «Sin cluster», que está sacado.
  for (const t of [todos, eleg, s].map((x) => x.r.vacio.texto)) assert.ok(!/Armá otro cluster|Sin cluster/.test(t), t);
});

test('con «Contra: sólo los clusters elegidos», el globito de cada cluster y la nota de «Productos» hablan de los otros clusters elegidos, como el aviso de la base', () => {
  // Norte = {A, B, C, D, E} a 90, 95, 100, 105 y 110; Sur = {F, G, H, I, J}, todos a 100 (10 bultos cada
  // uno); Chico = {K}, 30 bultos a 250, sacado arriba.
  //   A Norte se lo juzga contra los 5 de Sur: 100 / 100 / 100 → A y B rojos, C verde, D y E azules. Si K
  //   contara: 100 (50) y 250 (80) → el techo, el que llega a 60, sería 250, y D y E saldrían verdes.
  //   La franja de la semana es la de los diez: 90 (10), 95 (20), 100 (80), 105 (90) y 110 (100) → piso, a
  //   25: 100; objetivo, a 50: 100; techo, a 75: 100. Con K (130 bultos) el techo, a 97,5, sería 110.
  //   El aviso de la base dice que cada cluster se juzga contra los clientes de los otros clusters elegidos:
  //   el globito y la nota dicen lo mismo, no «los clientes de afuera de él» ni «todos los clientes».
  const NS = [{ id: 1, nombre: 'Norte', claves: ['A', 'B', 'C', 'D', 'E'] }, { id: 2, nombre: 'Sur', claves: ['F', 'G', 'H', 'I', 'J'] }, { id: 3, nombre: 'Chico', claves: ['K'] }];
  const f = Object.entries({ A: 90, B: 95, C: 100, D: 105, E: 110, F: 100, G: 100, H: 100, I: 100, J: 100 })
    .map(([k, p]) => R({ cliente: k, precio: p, remito: k })).concat(R({ cliente: 'K', precio: 250, cantidad: 30, remito: 'K' }));
  const opc = { unidad: 'clusters', clusters: NS, base: 'elegidos', clustersSel: ['1', '2'] };
  const { d, r, ctx } = correr(f, opc);
  assert.equal(ctx.raros.length, 0);
  assert.deepEqual(terna(d.productos[0].celdas[0].juzgados.get('cl:1').cor), [100, 100, 100]);
  assert.equal(tramos(cli(d, 'cl:1')), 'rojo,verde,azul');
  assert.deepEqual(terna(d.productos[0].guia.corredor), [100, 100, 100]);
  assert.ok(r.avisos.some((a) => a.startsWith('Se compara **sólo entre los clusters elegidos**')));
  assert.match(r.svg, /Cluster de 5 clientes con remitos, juzgado con el corredor de los clientes de los otros clusters elegidos/);
  assert.ok(!r.svg.includes('clientes de afuera de él'));
  const p = correr(f, opc, { vista: 'productos' }).r;
  assert.ok(p.notas.includes('**La franja es la de los clientes de los clusters elegidos**; a cada cluster se lo juzga con la de los clientes de los otros clusters elegidos: por eso un punto justo en el borde puede ser rojo.'), p.notas.join(' | '));
  assert.ok(!p.notas.some((n) => n.includes('todos los clientes')));
  // Contra todos los demás, lo de siempre.
  const t = correr(f, { ...opc, base: 'todos' });
  assert.match(t.r.svg, /juzgado con el corredor de los clientes de afuera de él/);
  assert.ok(correr(f, { ...opc, base: 'todos' }, { vista: 'productos' }).r.notas.some((n) => n.startsWith('**La franja es la de todos los clientes**; a cada cluster')));
});

// En «Productos» van los puntos de los primeros 3 elegidos (MAX_PUNTOS). Con clusters, el color de cada
// punto es DEL CLUSTER: su lugar entre TODOS los clusters, también los sacados arriba, en el orden de los
// clusters y con «Sin cluster» al final (d.ordenColor), si entran en los colores que hay. Antes iba por su
// lugar entre los elegidos: al sacar el primero de arriba, el segundo se quedaba con su color.
//   Los siete de siempre (CL3): Uno, Dos, Tres y Sin cluster (E, F y G) son el 1º, el 2º, el 3º y el 4º:
//   azul, naranja, verde y amarillo. Con todos arriba llevan punto Uno, Dos y Tres (Sin cluster es el 4º
//   elegido: no lleva).
//   Sacando a Uno: Dos sigue naranja, Tres verde, y Sin cluster, que ahora es de los 3 primeros, amarillo
//   (antes: azul, naranja y verde). Con Uno y Tres (sacando a Dos): Tres sigue verde (antes, naranja).
//   Con «Contra: todos los demás», a cada uno se lo juzga contra los clientes de afuera de él, también los
//   de los sacados: los que quedan tienen punto igual que con todos.
//   Con más clusters que colores, por su lugar entre los elegidos, como antes: con 9 clusters (K1 a K9, uno
//   cada uno) y todos arriba menos el 1º, el 2º toma el azul; con 8, sigue naranja.
// Con clientes no cambia nada (d.ordenColor es null): por su lugar en la lista de elegidos. C y A: C azul y
// A naranja; A solo, azul.
test('V1168: con clusters, el punto de cada uno tiene su color: sacar uno de arriba no les cambia el color a los que quedan', () => {
  const S = A.COLOR.serie;
  const op = { vista: 'productos' };
  // El color de los puntos de cada uno en el dibujo (sólo los que tienen alguno).
  const puntos = (x, claves) => Object.fromEntries(claves.map((k) => [k, [...new Set([...x.r.svg.matchAll(new RegExp('<g class="cpr-m" data-tip="[^"]*" data-clave="' + k
    + '"><circle [^>]*/><circle [^>]* fill="([^"]+)"', 'g'))].map((m) => m[1]))]]).filter(([, cs]) => cs.length));
  const TODAS = ['cl:1', 'cl:2', 'cl:3', 'cl:sin'];
  const SUYO = { 'cl:1': S[0], 'cl:2': S[1], 'cl:3': S[2], 'cl:sin': S[3] };
  const NOMBRE = { 'cl:1': 'Uno', 'cl:2': 'Dos', 'cl:3': 'Tres', 'cl:sin': 'Sin cluster' };
  const ley = (x) => x.r.leyenda.filter((l) => Object.values(NOMBRE).includes(l.t)).map((l) => [l.t, l.color]);
  const todos = correr(siete(), { unidad: 'clusters', clusters: CL3 }, op);
  assert.deepEqual(todos.d.ordenColor, TODAS);
  assert.deepEqual(puntos(todos, TODAS), { 'cl:1': [S[0]], 'cl:2': [S[1]], 'cl:3': [S[2]] });
  assert.deepEqual(ley(todos), [['Uno', S[0]], ['Dos', S[1]], ['Tres', S[2]]]);
  for (const [sel, conPunto] of [[['2', '3', 'sin'], ['cl:2', 'cl:3', 'cl:sin']], [['1', '3'], ['cl:1', 'cl:3']]]) {
    const x = correr(siete(), { unidad: 'clusters', clusters: CL3, clustersSel: sel }, op);
    const que = 'con ' + sel.join(', ') + ' arriba';
    assert.deepEqual(x.d.ordenColor, TODAS, que);
    assert.deepEqual(puntos(x, TODAS), Object.fromEntries(conPunto.map((k) => [k, [SUYO[k]]])), que);
    assert.deepEqual(ley(x), conPunto.map((k) => [NOMBRE[k], SUYO[k]]), que);
  }
  // Con más clusters que colores: K1, K2… cada uno solo en su cluster, y arriba todos menos el 1º.
  const delSegundo = (n) => {
    const ks = Array.from({ length: n }, (_, i) => 'K' + (i + 1));
    const cls = ks.map((k, i) => ({ id: i + 1, nombre: 'Grupo ' + (i + 1), claves: [k] }));
    const f = ks.map((k, i) => R({ cliente: k, precio: 90 + 2 * i, remito: k }));
    return puntos(correr(f, { unidad: 'clusters', clusters: cls, clustersSel: cls.slice(1).map((c) => String(c.id)) }, op), ['cl:2'])['cl:2'];
  };
  assert.deepEqual(delSegundo(S.length), [S[1]]);
  assert.deepEqual(delSegundo(S.length + 1), [S[0]]);
  // Con clientes, como siempre: por su lugar en la lista de elegidos (sacar a C le cambia el color a A).
  const cyA = correr(siete(), { seguidos: ['C', 'A'] }, op);
  assert.equal(cyA.d.ordenColor, null);
  assert.deepEqual(puntos(cyA, ['C', 'A']), { C: [S[0]], A: [S[1]] });
  assert.deepEqual(puntos(correr(siete(), { seguidos: ['A'] }, op), ['A']), { A: [S[0]] });
});

// Con «Contra: sólo los clusters elegidos» el corredor se arma con los clientes de los elegidos, así que hacen
// falta dos elegidos con remitos. Con uno solo elegido, el vacío pide elegir «al menos dos»; pero con dos
// elegidos y uno sin remitos ya hay dos: lo que falta es otro que tenga remitos. Decía «Elegí arriba al menos
// dos clusters» igual, y arriba ya había dos.
//   Los siete sin D, con Uno {A, B} y Tres {D} arriba: Uno tiene remitos y Tres no; Dos y «Sin cluster» (E, F
//   y G) están sacados. Elegidos: 2; con remitos: 1; sacados: 2.
test('V1168: con «Contra: sólo los clusters elegidos» y dos elegidos, uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»', async () => {
  const sinD = siete().filter((x) => x.cliente !== 'D');
  const opc = (sel) => ({ unidad: 'clusters', clusters: CL3, base: 'elegidos', clustersSel: sel });
  const otro = 'Con «Contra: sólo los clusters elegidos», el corredor se arma sólo con los clientes de los clusters elegidos, y hay uno solo con remitos en lo que se está mirando. Elegí arriba otro cluster que tenga remitos, o compará contra todos los demás.';
  for (const [vista, titulo] of [['clientes', 'No hay con qué armar el corredor'], ['productos', 'Ningún producto tuvo corredor']]) {
    const { d, r } = correr(sinD, opc(['1', '3']), { vista });
    assert.deepEqual([d.nElegidos, d.nUnidades, d.sacados], [2, 1, 2], vista);
    assert.equal(r.vacio.titulo, titulo);
    assert.equal(r.vacio.texto, otro);
    assert.ok(!/al menos dos/.test(r.vacio.texto), vista);
  }
  // Lo mismo por el catálogo, como lo pide la pantalla.
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  assert.equal(CAT.correrHerramienta('corredor', sinD, { unidad: 'clusters', base: 'elegidos', clustersSel: ['1', '3'] }, { clusters: CL3 }).vacio.texto, otro);
  // Con Uno solo arriba, sí faltan dos: «al menos dos».
  assert.equal(correr(sinD, opc(['1'])).r.vacio.texto, otro.replace('Elegí arriba otro cluster que tenga remitos', 'Elegí arriba al menos dos clusters'));
});
