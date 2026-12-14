// ══ COMPARADOR · ANÁLISIS DE CLIENTES: EVOLUCIÓN DEL PRECIO COMPARABLE (V1165) ══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · cada punto es el índice de la base en UNA semana: lo que pagó contra los demás sin él, el
//     mismo producto en el mismo envase; un precio de temporada que baja para todos no mueve nada;
//   · «Junta 4 semanas» suma lo pagado y lo que habrían pagado los demás (no promedia números);
//   · hueco = no decidir: poco dato, un solo remito o más de la mitad sin liquidar; la línea se
//     corta donde no hay semanas;
//   · la tendencia (pendiente pesada, «cada 4 semanas», 6 semanas o más) y su margen, con el
//     método de la base (semanas enteras sorteadas, el piso de la cartera, el 95%);
//   · los tres porqués de «para llamar», cada uno solo, y el ruido que NO llama;
//   · la plata acumulada es la literal de la base;
//   · lo sin precio, los elegidos, los de afuera con LA razón, casos borde, escape, anchos.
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
const MOD = await imp('src/servicios/sg_precios_h_evolucion.js');
const EVO = MOD.default;
// El catálogo importa TODAS las herramientas: se carga sólo en los tests que lo usan.
const catalogo = () => imp('src/servicios/sg_precios_herramientas.js');
const NIVEL = A.fmtPct(A.NIVEL_MARGEN * 100);

const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'X', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
// Los lunes desde el 6/7/2026: cada uno es una semana distinta.
const sem = (i) => new Date(Date.UTC(2026, 6, 6 + 7 * i)).toISOString().slice(0, 10);
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
const OP = (o = {}) => ({ puntos: '4', ...o });
const analizar = (filas, opc = {}, op = {}) => EVO.analizar(A.armarContexto(filas, opc), OP(op));
const por = (d, clave) => d.clientes.find((c) => c.clave === clave);
const correr = (filas, opc = {}, op = {}, ancho = 1000) => {
  const ctx = A.armarContexto(filas, opc);
  const d = EVO.analizar(ctx, OP(op));
  return { ctx, d, r: EVO.dibujar(d, { ancho, op: OP(op), ctx }) };
};

// A contra OTRO: cada semana los dos llevan X e Y (20 bultos de cada uno, un remito por producto);
// OTRO paga 100 siempre, A paga lo que diga la lista (null = esa semana no compró).
// Así el índice de A en una semana es exactamente su precio.
function serie(precios, { q = 20, cliente = 'A', otro = 'OTRO', remitos = 'dos' } = {}) {
  const f = [];
  precios.forEach((p, i) => {
    if (p == null) return;
    for (const prod of ['X', 'Y']) {
      f.push(R({ cliente, fecha: sem(i), producto: prod, precio: p, cantidad: q, remito: remitos === 'uno' ? cliente + i : cliente + i + prod }));
      f.push(R({ cliente: otro, fecha: sem(i), producto: prod, precio: 100, cantidad: q, remito: otro + i + prod }));
    }
  });
  return f;
}

// ── Para leer el dibujo ────────────────────────────────────────────────────────────
const desescapar = (s) => s.replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function textos(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>([^<]*)<\/text>/g)) {
    if (/transform=/.test(m[4])) continue;   // el título girado del eje: se mira aparte
    const anc = (/text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start';
    out.push({ x: Number(m[1]), y: Number(m[2]), tam: Number(m[3]), ancla: anc, peso: (/font-weight="(\d+)"/.exec(m[4]) || [])[1] || '400',
      clase: (/class="([^"]+)"/.exec(m[4]) || [])[1] || '', t: desescapar(m[5]) });
  }
  return out;
}
const linea = (svg, clave) => {
  const m = new RegExp('<g class="cpr-m cpr-evo-linea" data-tip="([^"]*)" data-clave="' + clave + '">(.*?)</g>').exec(svg);
  return m && { tip: desescapar(m[1]), cuerpo: m[2], tramos: [...m[2].matchAll(/<line [^>]*>/g)].map((x) => x[0]) };
};
const gris = (svg, clave) => new RegExp('<g class="cpr-m cpr-evo-gris" data-tip="[^"]*" data-clave="' + clave + '"><path d="[^"]*" fill="none" stroke="' + MOD.GRIS + '"').test(svg);
// Los puntos de un cliente: [{ x, y, hueco, tip }].
const puntosDe = (svg, clave) => [...svg.matchAll(new RegExp('<g class="cpr-m" data-tip="([^"]*)" data-clave="' + clave
  + '"><circle cx="([\\d.]+)" cy="([\\d.]+)" r="[\\d.]+" fill="#fff"/><circle [^>]* fill="([^"]+)"', 'g'))]
  .map((m) => ({ tip: desescapar(m[1]), x: Number(m[2]), y: Number(m[3]), hueco: m[4] === '#fff' }));
const visibles = (html) => [...String(html || '').matchAll(/>([^<]+)</g)].map((m) => m[1])
  .concat([...String(html || '').matchAll(/(?:data-tip|title|aria-label)="([^"]*)"/g)].map((m) => m[1]))
  .map(desescapar).join('\n');

// La pendiente pesada, a mano: y = ln(I/100), peso a = lo que habrían pagado los demás.
function pendienteAMano(us) {
  const W = us.reduce((s, u) => s + u.a, 0);
  const tm = us.reduce((s, u) => s + u.a * u.t, 0) / W, ym = us.reduce((s, u) => s + u.a * u.y, 0) / W;
  const sxy = us.reduce((s, u) => s + u.a * (u.t - tm) * (u.y - ym), 0), sxx = us.reduce((s, u) => s + u.a * (u.t - tm) ** 2, 0);
  return sxy / sxx;
}

// ══ CADA PUNTO ══════════════════════════════════════════════════════════════════════
test('cada punto: lo que pagó contra los demás sin él, el mismo producto en el mismo envase y la misma semana (comoSeLee[0])', () => {
  // A 120, B 100 y C 80 por lo mismo, 10 bultos cada uno. A contra B y C: 1.200 / (90 × 10) = 133,3.
  // B contra A y C: 100. C contra A y B: 800 / 1.100 = 72,7. Y A lleva sola una caja de 10 kg:
  // nadie más la llevó, así que no entra (si entrara, 500 contra nada).
  const f = [];
  for (let i = 0; i < 2; i++) {
    f.push(R({ cliente: 'A', fecha: sem(i), precio: 120, remito: 'a' + i }), R({ cliente: 'A', fecha: sem(i), precio: 120, remito: 'a2' + i, cantidad: 10 }));
    f.push(R({ cliente: 'B', fecha: sem(i), precio: 100, remito: 'b' + i, cantidad: 20 }));
    f.push(R({ cliente: 'C', fecha: sem(i), precio: 80, remito: 'c' + i, cantidad: 20 }));
    f.push(R({ cliente: 'A', fecha: sem(i), envase: 'CAJA 10 KG', precio: 500, remito: 'a' + i }));
  }
  const d = analizar(f, {}, { puntos: '1' });
  for (const u of por(d, 'A').semanas) cerca(u.indice, 2400 / 1800 * 100);
  for (const u of por(d, 'B').semanas) cerca(u.indice, 100);
  for (const u of por(d, 'C').semanas) cerca(u.indice, 1600 / 2200 * 100);
  // «CAJA CARTON 5KG» es la misma caja que «CAJA 5 KG.»: B escrito distinto se compara igual.
  const f2 = f.map((r) => (r.cliente === 'B' ? { ...r, envase: 'CAJA CARTON 5KG' } : r));
  cerca(por(analizar(f2, {}, { puntos: '1' }), 'A').semanas[0].indice, 2400 / 1800 * 100);
  // Es el índice de la base, comparando por semana: el número de todo el período es el de comparables().
  const ctx = A.armarContexto(f);
  const comp = A.comparables(ctx, 'semana');
  for (const k of ['A', 'B', 'C']) cerca(por(EVO.analizar(ctx, OP()), k).o.indice, comp.get(k).indice);
});

test('un precio de temporada que baja para todos no mueve la línea: cada semana se mide contra esa semana (comoSeLee[0])', () => {
  // A paga 10% más que B todas las semanas, y la fruta vale 200, 150, 100 y 60.
  const f = [];
  [200, 150, 100, 60].forEach((p, i) => {
    f.push(R({ cliente: 'A', fecha: sem(i), precio: p * 1.1, cantidad: 30, remito: 'a' + i }));
    f.push(R({ cliente: 'B', fecha: sem(i), precio: p, cantidad: 30, remito: 'b' + i }));
  });
  const d = analizar(f, {}, { puntos: '1' });
  assert.equal(por(d, 'A').semanas.length, 4);
  for (const p of por(d, 'A').puntos) cerca(p.indice, 110);
  for (const p of por(d, 'B').puntos) cerca(p.indice, 100 / 1.1);
  // 100 es «como los demás»: una referencia rotulada en el dibujo, no un cliente.
  const r = EVO.dibujar(d, { ancho: 900 });
  assert.ok(textos(r.svg).some((t) => t.t === 'Los demás = 100'));
  assert.ok(EVO.comoSeLee[0].includes('**100 = como los demás.**'));
});

test('«Junta 4 semanas» suma lo pagado y lo que habrían pagado los demás, no promedia números (comoSeLee[1])', () => {
  // Semana 0: A lleva 10 a 120 (B, 100) → 1.200 contra 1.000. Semana 1: A lleva 90 a 90 → 8.100
  // contra 9.000. Juntas: 9.300 / 10.000 = 93 (el promedio de 120 y 90 daría 105).
  const f = [
    R({ cliente: 'A', fecha: sem(0), cantidad: 10, precio: 120, remito: 'a0' }), R({ cliente: 'A', fecha: sem(0), cantidad: 10, precio: 120, remito: 'a0b', producto: 'Y' }),
    R({ cliente: 'B', fecha: sem(0), cantidad: 10, precio: 100, remito: 'b0' }), R({ cliente: 'B', fecha: sem(0), cantidad: 10, precio: 100, remito: 'b0b', producto: 'Y' }),
    R({ cliente: 'A', fecha: sem(1), cantidad: 90, precio: 90, remito: 'a1' }), R({ cliente: 'A', fecha: sem(1), cantidad: 90, precio: 90, remito: 'a1b', producto: 'Y' }),
    R({ cliente: 'B', fecha: sem(1), cantidad: 90, precio: 100, remito: 'b1' }), R({ cliente: 'B', fecha: sem(1), cantidad: 90, precio: 100, remito: 'b1b', producto: 'Y' }),
  ];
  const cuatro = por(analizar(f), 'A').puntos;
  cerca(cuatro[0].indice, 120);
  cerca(cuatro[1].indice, 93);
  assert.equal(cuatro[1].nSem, 2);
  cerca(cuatro[1].semana.indice, 90);
  const una = por(analizar(f, {}, { puntos: '1' }), 'A').puntos;
  cerca(una[1].indice, 90);
  // Cuántas semanas junta: la de esa semana y las 3 anteriores (la quinta para atrás ya no).
  const g = serie([80, 100, 100, 100, 100]);
  const p = por(analizar(g), 'A').puntos;
  cerca(p[3].indice, 95);    // 80, 100, 100, 100
  cerca(p[4].indice, 100);   // la de 80 ya quedó afuera
  assert.equal(MOD.SEMANAS_JUNTAS, 4);
  assert.match(EVO.comoSeLee[1], /«Junta 4 semanas», cada punto suma esa semana y las 3 anteriores/);
});

test('acá se compara siempre la misma semana: «Comparar en» no cambia nada y no se avisa (comoSeLee[1])', async () => {
  assert.deepEqual(EVO.usa, ['base']);
  assert.match(EVO.comoSeLee[1], /^Acá se compara siempre \*\*la misma semana\*\*/);
  const CAT = await catalogo();
  const f = serie([100, 90, 110, 95, 105, 100, 92]);
  const semana = CAT.correrHerramienta('evolucion', f, { momento: 'semana' }, { ancho: 900 });
  for (const momento of ['dia', 'mes', 'periodo']) {
    const r = CAT.correrHerramienta('evolucion', f, { momento }, { ancho: 900 });
    assert.equal(r.momento, 'semana');
    assert.equal(r.svg, semana.svg);
    assert.ok(!r.avisos.some((a) => /el mismo mes|todo el período junto/.test(a)));
  }
  // Aunque el contexto venga armado por mes, la herramienta compara por semana.
  const ctxMes = A.armarContexto(f, { momento: 'mes' });
  const dMes = EVO.analizar(ctxMes, OP());
  assert.equal(por(dMes, 'A').semanas.length, 7);
});

// ══ LO QUE NO SE DECIDE ═══════════════════════════════════════════════════════════
test('hueco: menos de 20 bultos comparados, un solo remito, o más de la mitad sin liquidar (comoSeLee[3])', () => {
  // Semana a semana (una sola), para ver cada motivo solo.
  const f = serie([100, 100, 100, 100], { q: 20 });
  // Semana 1: sólo 4 bultos de cada producto (8 comparados).
  for (const r of f) if (r.fecha === sem(1) && r.cliente === 'A') { r.cantidad = 4; r.total = r.precio * 4; }
  // Semana 2: un solo remito con los dos productos.
  for (const r of f) if (r.fecha === sem(2) && r.cliente === 'A') r.remito = 'UNO';
  // Semana 3: además de lo que tiene precio (40), 50 bultos en consignación sin liquidar.
  f.push(R({ cliente: 'A', fecha: sem(3), producto: 'X', cantidad: 50, precio: 0, total: 0, remito: 'cons' }));
  const p = por(analizar(f, {}, { puntos: '1' }), 'A').puntos;
  assert.deepEqual(p.map((x) => x.hueco), [false, true, true, true]);
  assert.deepEqual(p.map((x) => [x.poca, x.unRemito, x.sinLiquidar]),
    [[false, false, false], [true, false, false], [false, true, false], [false, false, true]]);
  // El borde: 20 bultos comparados ya alcanzan; 19 no.
  const borde = (q) => por(analizar(serie([100], { q: q / 2 }).concat(serie([null]), {}), {}, { puntos: '1' }), 'A').puntos[0].poca;
  assert.equal(borde(20), false);
  assert.equal(borde(19), true);
  assert.equal(MOD.MIN_REMITOS, 2);
  assert.equal(A.MIN_BULTOS_COMPARABLES, 20);
  assert.match(EVO.comoSeLee[3], /menos de 20 bultos comparados, \*\*un solo remito\*\*, o más de la mitad/);
  // En el dibujo: el punto hueco va en blanco con borde, y el tramo que llega a él, punteado.
  const ctx = A.armarContexto(f, { seguidos: ['A'] });
  const d = EVO.analizar(ctx, OP({ puntos: '1' }));
  const r = EVO.dibujar(d, { ancho: 1000 });
  assert.deepEqual(puntosDe(r.svg, 'A').map((x) => x.hueco), [false, true, true, true]);
  const ts = linea(r.svg, 'A').tramos;
  assert.equal(ts.length, 3);
  assert.deepEqual(ts.map((t) => /stroke-dasharray="2 3"/.test(t)), [true, true, true]);
  // Y el globito dice por qué.
  const tips = puntosDe(r.svg, 'A').map((x) => x.tip);
  assert.match(tips[1], /⚠ Poco dato: menos de 20 bultos comparados/);
  assert.match(tips[2], /⚠ Un solo remito: puede ser una venta suelta/);
  assert.match(tips[3], /⚠ Falta liquidar más de la mitad de lo que se llevó/);
  // Con dos semanas sanas seguidas, el tramo es lleno.
  const sano = EVO.dibujar(EVO.analizar(A.armarContexto(serie([100, 95, 105]), { seguidos: ['A'] }), OP({ puntos: '1' })), { ancho: 1000 });
  assert.deepEqual(linea(sano.svg, 'A').tramos.map((t) => /dasharray/.test(t)), [false, false]);
});

test('las semanas sin nada comparable quedan vacías: la línea se corta, no se inventa (comoSeLee[3])', () => {
  // Compra las semanas 0, 1, 2 y después la 7 y la 8.
  const f = serie([100, 95, 105, null, null, null, null, 90, 92]);
  const una = correr(f, { seguidos: ['A'] }, { puntos: '1' });
  assert.deepEqual(por(una.d, 'A').puntos.map((p) => p.i), [0, 1, 2, 7, 8]);
  assert.equal(linea(una.r.svg, 'A').tramos.length, 3);   // 0-1, 1-2, 7-8
  // Juntando 4 semanas, dos puntos se unen si comparten alguna semana: la 2 (0 a 2) y la 7 (4 a 7) no.
  const cuatro = correr(f, { seguidos: ['A'] });
  assert.equal(linea(cuatro.r.svg, 'A').tramos.length, 3);
  const g = serie([100, null, null, null, 100]);   // la 0 y la 4: tampoco comparten
  assert.equal(linea(correr(g, { seguidos: ['A'] }).r.svg, 'A'), null);
  const h = serie([100, null, null, 100]);         // la 0 y la 3: la 3 junta de la 0 a la 3
  assert.equal(linea(correr(h, { seguidos: ['A'] }).r.svg, 'A').tramos.length, 1);
});

// ══ LA TENDENCIA ══════════════════════════════════════════════════════════════════
test('la tendencia: cuánto sube o baja cada 4 semanas, pesada por lo que pesa cada semana, con 6 semanas o más (comoSeLee[4])', () => {
  // A paga 3% menos cada semana: 100, 97, 94,09... El cambio cada 4 semanas es 0,97⁴ − 1 = −11,47%.
  const pr = [0, 1, 2, 3, 4, 5, 6].map((t) => 100 * 0.97 ** t);
  const c = por(analizar(serie(pr)), 'A');
  cerca(c.tendencia.b, Math.log(0.97), 1e-9);
  cerca(c.tendencia.cambio, 100 * (0.97 ** 4 - 1), 1e-6);
  cerca(MOD.cambioCada(Math.log(0.97)), -11.4707, 1e-3);
  // Pesada: una semana grande pesa más. Seis semanas, la última con 5 veces más bultos.
  const f = [];
  const ps = [100, 104, 98, 103, 99, 90];
  ps.forEach((p, t) => {
    const q = t === 5 ? 100 : 20;
    for (const prod of ['X', 'Y']) {
      f.push(R({ cliente: 'A', fecha: sem(t), producto: prod, precio: p, cantidad: q, remito: 'a' + t + prod }));
      f.push(R({ cliente: 'OTRO', fecha: sem(t), producto: prod, precio: 100, cantidad: 20, remito: 'o' + t + prod }));
    }
  });
  const b = por(analizar(f), 'A').tendencia.b;
  const us = ps.map((p, t) => ({ t, y: Math.log(p / 100), a: 100 * (t === 5 ? 100 : 20) * 2 }));
  cerca(b, pendienteAMano(us), 1e-9);
  assert.ok(Math.abs(b - pendienteAMano(us.map((u) => ({ ...u, a: 1 })))) > 1e-3, 'sin pesos daría otra cosa');
  // Con 5 semanas no hay tendencia; con 6, sí.
  assert.equal(por(analizar(serie(pr.slice(0, 5))), 'A').tendencia, null);
  assert.ok(por(analizar(serie(pr.slice(0, 6))), 'A').tendencia);
  assert.equal(MOD.MIN_SEMANAS_TENDENCIA, 6);
  assert.match(EVO.comoSeLee[4], /cada 4 semanas, mirando todas sus semanas \(hacen falta 6 o más\)/);
  // Las semanas sin compra no cuentan como semanas: 6 compras en 10 semanas tienen tendencia.
  assert.ok(por(analizar(serie([100, null, 99, null, 98, null, 97, null, 96, 95])), 'A').tendencia);
});

test('el margen de la tendencia: semanas enteras sorteadas, el piso de la cartera y el 95% de la base (comoSeLee[4])', () => {
  const ps = [100, 120, 85, 110, 90, 115, 95, 105, 88, 112];
  const ctx = A.armarContexto(serie(ps));
  const c = por(EVO.analizar(ctx, OP()), 'A');
  // Lo mismo, a mano con las piezas de la base: se sortean las semanas (sorteador con la clave),
  // REMUESTREOS veces, y se cortan las puntas del NIVEL_MARGEN.
  const us = ps.map((p, t) => ({ t, imp: p * 40, aRef: 4000, y: Math.log(p / 100), a: 4000 }));
  const rnd = A.sorteador(A.hashTexto('A'));
  const vals = [];
  for (let b = 0; b < A.REMUESTREOS; b++) {
    const m = us.map(() => us[(rnd() * us.length) | 0]);
    const W = m.reduce((s, u) => s + u.a, 0), tm = m.reduce((s, u) => s + u.a * u.t, 0) / W;
    if (m.reduce((s, u) => s + u.a * (u.t - tm) ** 2, 0) > W * 1e-9) vals.push(pendienteAMano(m));
  }
  vals.sort((x, y) => x - y);
  const al = (1 - A.NIVEL_MARGEN) / 2;
  const lo = A.percentil(vals, al), hi = A.percentil(vals, 1 - al);
  // El piso: z × σ × √(Σa²(t−t̄)²) / Σa(t−t̄)², con σ el de la base (el cliente con la cartera).
  const comp = A.comparables(ctx, 'semana');
  const s = A.sigmaModerada(us, comp.dispersion.ventanas);
  const W = us.reduce((x, u) => x + u.a, 0), tm = us.reduce((x, u) => x + u.a * u.t, 0) / W;
  const sxx = us.reduce((x, u) => x + u.a * (u.t - tm) ** 2, 0), s2 = us.reduce((x, u) => x + u.a * u.a * (u.t - tm) ** 2, 0);
  const h = A.zDe(A.NIVEL_MARGEN) * s * Math.sqrt(s2) / sxx;
  const b = pendienteAMano(us);
  cerca(c.tendencia.lo, MOD.cambioCada(Math.min(lo, b - h)), 1e-9);
  cerca(c.tendencia.hi, MOD.cambioCada(Math.max(hi, b + h)), 1e-9);
  assert.equal(c.tendencia.firme, false);   // con este ruido, puede ser casualidad
  assert.ok(EVO.comoSeLee[4].includes('(' + NIVEL + ': acierta ' + A.nivelTxt() + ')'));
  // Sin el piso, una caída exacta de 3% por semana daría un margen de cero (todos los sorteos dan
  // la misma pendiente): el piso de la cartera lo abre, y es exactamente b ± z × σ × √(Σa²(t−t̄)²) / Σa(t−t̄)².
  const exacta = [0, 1, 2, 3, 4, 5].map((t) => 100 * 0.97 ** t);
  const ctxE = A.armarContexto(serie(exacta));
  const tE = por(EVO.analizar(ctxE, OP()), 'A').tendencia;
  const uE = exacta.map((p, t) => ({ t, imp: p * 40, aRef: 4000 }));
  const sE = A.sigmaModerada(uE, A.comparables(ctxE, 'semana').dispersion.ventanas);
  const tmE = 2.5, sxxE = uE.reduce((x, u) => x + 4000 * (u.t - tmE) ** 2, 0), s2E = uE.reduce((x, u) => x + 4000 * 4000 * (u.t - tmE) ** 2, 0);
  const hE = A.zDe(A.NIVEL_MARGEN) * sE * Math.sqrt(s2E) / sxxE;
  assert.ok(hE > 0);
  cerca(tE.lo, MOD.cambioCada(Math.log(0.97) - hE), 1e-6);
  cerca(tE.hi, MOD.cambioCada(Math.log(0.97) + hE), 1e-6);
  // Firme si el margen entero queda de un lado del cero.
  const baja = por(analizar(serie([106, 105.5, 105, 104.5, 104, 103.5, 103, 102.5, 102, 101.5, 101, 100.5, 100, 99.5])), 'A').tendencia;
  assert.ok(baja.hi < 0 && baja.firme && baja.baja);
});

// ══ PARA LLAMAR ═══════════════════════════════════════════════════════════════════
const CASOS = {
  baja: [106, 105.5, 105, 104.5, 104, 103.5, 103, 102.5, 102, 101.5, 101, 100.5, 100, 99.5],
  racha: [95, 95, 96, 100, 101, 99, 100, 101, 99, 100, 101, 95, 95, 95],
  cayo: [103, 103, 104, 110, 111, 109, 110, 111, 109, 110, 102, 102, 102, 102],
  ruido: [100, 120, 85, 110, 90, 115, 95, 105, 88, 112],
};
test('para llamar: el que viene bajando firme, el que cayó más de 5 puntos, el que pagó menos de 97 tres semanas seguidas (comoSeLee[5])', () => {
  const c = (k) => por(analizar(serie(CASOS[k])), 'A');
  // Cada motivo, solo.
  assert.deepEqual(c('baja').motivos, ['baja']);
  assert.deepEqual(c('racha').motivos, ['racha']);
  assert.deepEqual(c('cayo').motivos, ['cayo']);
  for (const k of ['baja', 'racha', 'cayo']) assert.equal(c(k).estado, 'llamar');
  // El ruido, aunque salte de 85 a 120, no llama.
  assert.equal(c('ruido').estado, 'sinCambio');
  assert.deepEqual(c('ruido').motivos, []);
  // Cayó: las últimas 4 (102) contra sus 10 semanas de antes (108): −6 puntos, firme.
  const cy = c('cayo').caida;
  cerca(cy.reciente, 102); cerca(cy.antes, 108); cerca(cy.d, -6);
  assert.ok(cy.hi < 0);
  // Con 5 puntos justos no llama: tiene que ser MÁS de 5.
  const cinco = por(analizar(serie(CASOS.cayo.map((p, i) => (i >= 10 ? 103 : p)))), 'A');
  cerca(cinco.caida.d, -5);
  assert.ok(!cinco.motivos.includes('cayo'));
  assert.equal(MOD.CAIDA, 5);
  // La racha: las 3 últimas, seguidas, cada una abajo de 97. 96,5 cuenta; 97,5 no.
  assert.deepEqual(c('racha').racha.indices.map((v) => Math.round(v)), [95, 95, 95]);
  const conRacha = (v) => por(analizar(serie([100, 100, 100, 100, 100, 100, 100, v, v, v])), 'A').racha;
  assert.ok(conRacha(96.5));
  assert.equal(conRacha(97.5), null);
  assert.equal(MOD.BANDA.lo, 97);
  // Seguidas: con un hueco en el medio, no.
  assert.equal(por(analizar(serie([100, 100, 100, 100, 100, 100, 95, null, 95, 95])), 'A').racha, null);
  // Y la frase dice lo mismo.
  assert.match(EVO.comoSeLee[5], /\*\*viene bajando\*\* firme; .*\*\*cayó más de 5 puntos\*\*.*\*\*pagó menos de 97 las últimas 3 semanas seguidas\*\*/);
  // En pantalla: la ficha de arriba, la nota con el porqué y la plata, y qué hacer.
  const r = correr(serie(CASOS.cayo)).r;
  assert.equal(r.kpis[0].t, 'Para llamar');
  assert.equal(r.kpis[0].v, '1 cliente');
  assert.ok(r.notas.some((n) => n.startsWith('**Para llamar, A:** las últimas 4 semanas pagó 102,0, 6,0 puntos menos que antes (108,0)')));
  assert.ok(r.notas.some((n) => /llamarlos y revisar la calidad de las partidas que reciben, las condiciones y las liquidaciones/.test(n)));
});

test('para llamar necesita base: más de la mitad sin liquidar no llama, y lo que no es firme tampoco (comoSeLee[5])', () => {
  // La misma caída, con mucha consignación sin liquidar en las últimas semanas.
  const f = serie(CASOS.cayo);
  for (let i = 10; i < 14; i++) f.push(R({ cliente: 'A', fecha: sem(i), cantidad: 200, precio: 0, total: 0, remito: 'c' + i }));
  const c = por(analizar(f), 'A');
  assert.ok(c.caida.sinLiquidar);
  assert.ok(!c.motivos.includes('cayo'));
});

// ══ LA PLATA ══════════════════════════════════════════════════════════════════════
test('la plata acumulada es lo que pagó contra lo que habrían pagado los demás, semana a semana (comoSeLee[6])', () => {
  // Semana 0: 40 bultos a 110 contra 100 → +400. Semana 1: a 95 → −200. Semana 2: a 100 → 0.
  const f = serie([110, 95, 100]);
  const { ctx, d, r } = correr(f, { seguidos: ['A'] });
  const c = por(d, 'A');
  assert.deepEqual(c.semanas.map((u) => Math.round(u.brecha)), [400, -200, 0]);
  assert.deepEqual(c.semanas.map((u) => Math.round(u.acumulado)), [400, 200, 200]);
  cerca(c.plata, A.comparables(ctx, 'semana').get('A').brecha);
  // Abajo, la escalera de los resaltados, con su globito literal.
  const m = /<g class="cpr-m cpr-evo-plata" data-tip="([^"]*)" data-clave="A">/.exec(r.svg);
  assert.ok(m);
  assert.match(desescapar(m[1]), /acumulada: \+\$ 200 \(pagó de más que los demás por lo mismo\)/);
  assert.match(desescapar(m[1]), /En pesos de cada semana, sin ajustar por inflación/);
  assert.match(EVO.comoSeLee[6], /plata de más o de menos acumulada\*\* de las líneas resaltadas/);
  // Sin nadie resaltado, no hay escalera.
  assert.ok(!/cpr-evo-plata/.test(correr(serie(CASOS.ruido)).r.svg));
});

// ══ LO SIN PRECIO ═════════════════════════════════════════════════════════════════
test('lo sin precio no entra en ningún punto; un clic en la línea o el punto abre la ficha (comoSeLee[7])', () => {
  const f = serie([100, 95, 105, 98]);
  const sin = f.concat([R({ cliente: 'A', fecha: sem(1), cantidad: 10, precio: 0, total: 0, remito: 'cons' }),
    R({ cliente: 'OTRO', fecha: sem(2), producto: 'X', cantidad: 10, precio: 0, total: 0, remito: 'cons2' })]);
  const a = por(analizar(f, {}, { puntos: '1' }), 'A'), b = por(analizar(sin, {}, { puntos: '1' }), 'A');
  assert.deepEqual(b.puntos.map((p) => p.indice), a.puntos.map((p) => p.indice));
  assert.deepEqual(b.puntos.map((p) => p.qComp), a.puntos.map((p) => p.qComp));
  // Pero el volumen lo cuenta: 10 bultos más remitidos.
  assert.equal(b.o.q, a.o.q + 10);
  // El clic: líneas, puntos y escalera llevan la clave del cliente.
  const r = correr(f, { seguidos: ['A'] }).r;
  assert.ok(linea(r.svg, 'A'));
  assert.equal(puntosDe(r.svg, 'A').length, 4);
  assert.match(r.tabla, /<a class="cpr-at-cli" data-clave="A"/);
  assert.match(EVO.comoSeLee[7], /\*\*sin precio\*\* todavía no entra en ningún punto/);
});

// ══ LOS COLORES ═══════════════════════════════════════════════════════════════════
test('los elegidos en color con el nombre al final; los de llamar en negro; el resto en gris; la franja de 97 a 103 (comoSeLee[2])', () => {
  // A baja (para llamar), B y C elegidos, D ruido (gris).
  const f = serie(CASOS.baja, { cliente: 'A', otro: 'OTRO' })
    .concat(serie(CASOS.ruido.concat([100, 101, 99, 100]), { cliente: 'B', otro: 'OTRO2' }))
    .concat(serie([100, 101, 99, 100, 102, 98, 100, 101, 99, 100, 101, 99, 100, 100], { cliente: 'C', otro: 'OTRO3' }));
  const { d, r } = correr(f, { seguidos: ['C', 'B'] }, {}, 1200);
  // Los colores van por el lugar en la lista de elegidos, nunca por puesto.
  assert.deepEqual(d.resaltados.map((x) => [x.clave, x.color, x.tipo]),
    [['C', A.COLOR.serie[0], 'elegido'], ['B', A.COLOR.serie[1], 'elegido'], ['A', A.COLOR.tinta, 'llamar']]);
  assert.match(linea(r.svg, 'C').cuerpo, new RegExp('stroke="' + A.COLOR.serie[0] + '" stroke-width="2.25"'));
  assert.match(linea(r.svg, 'A').cuerpo, new RegExp('stroke="' + A.COLOR.tinta + '" stroke-width="2"'));
  // El nombre de los elegidos al final de la línea, en la columna de la derecha (negrita).
  const ts = textos(r.svg).filter((t) => t.clase === 'cpr-lbl-pt');
  for (const k of ['B', 'C']) assert.ok(ts.some((t) => t.t === k && t.peso === '700' && t.x > r.datos.ancho * 0.75), 'el nombre de ' + k);
  assert.deepEqual(r.datos.rotulados.slice().sort(), ['A', 'B', 'C']);
  // El resto, en gris: los OTRO.
  for (const k of ['OTRO', 'OTRO2', 'OTRO3']) assert.ok(gris(r.svg, k), k + ' en gris');
  // La franja de 97 a 103.
  const [lo, hi] = r.datos.escala;
  const m = new RegExp('<rect x="[\\d.]+" y="([\\d.]+)" width="[\\d.]+" height="([\\d.]+)" fill="' + MOD.FRANJA + '"/>').exec(r.svg);
  assert.ok(m);
  const ejeY = [...r.svg.matchAll(/<text x="[\d.]+" y="([\d.]+)" font-size="11" fill="#666666" text-anchor="end">(\d+)<\/text>/g)];
  // y del eje: lineal entre lo y hi; se mide con dos marcas.
  const [a1, a2] = [ejeY[0], ejeY[ejeY.length - 1]].map((x) => ({ y: Number(x[1]) - 4, v: Number(x[2]) }));
  const yDe = (v) => a1.y + (v - a1.v) * (a2.y - a1.y) / (a2.v - a1.v);
  cerca(Number(m[1]), yDe(103), 0.2);
  cerca(Number(m[1]) + Number(m[2]), yDe(97), 0.2);
  assert.ok(lo <= 80 && hi >= 120);
  assert.ok(r.leyenda.some((l) => l.t === 'Franja de 97 a 103: parecido a los demás'));
  assert.ok(r.leyenda.some((l) => l.t === 'Negro: para llamar (no elegido)' && l.color === A.COLOR.tinta));
  assert.match(EVO.comoSeLee[2], /franja de \*\*97 a 103\*\*/);
  // Sin elegidos, los de llamar van en negro igual, y su nombre también.
  const solo = correr(f).r;
  assert.ok(linea(solo.svg, 'A'));
  assert.ok(gris(solo.svg, 'B') && gris(solo.svg, 'C'));
});

test('más de 8 elegidos: van en color los primeros 8 y se avisa; el resto de los colores no se repite', () => {
  let f = [];
  const ks = [];
  for (let i = 0; i < 10; i++) { const k = 'E' + i; ks.push(k); f = f.concat(serie([100 + i, 99, 101, 100], { cliente: k, otro: 'OT' + i })); }
  const { d, r } = correr(f, { seguidos: ks });
  assert.equal(d.resaltados.length, 8);
  assert.deepEqual(d.resaltados.map((x) => x.color), A.COLOR.serie);
  assert.ok(r.avisos.some((a) => /Van en color los primeros 8 elegidos: los otros 2 van en gris/.test(a)));
  assert.ok(gris(r.svg, 'E9'));
});

// ══ ELEGIDOS, AFUERA Y BORDES ═════════════════════════════════════════════════════
test('contra «sólo los elegidos»: se comparan entre ellos y los demás se cuentan en un aviso, no como «afuera»', () => {
  const f = serie([100, 110, 90, 105], { cliente: 'A', otro: 'B' })
    .concat(serie([100, 100, 100, 100], { cliente: 'C', otro: 'D' }));
  const d = analizar(f, { seguidos: ['A', 'B'], base: 'elegidos' });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['A', 'B']);
  assert.equal(d.afuera.length, 0);
  assert.equal(d.noElegidos, 2);
  const r = EVO.dibujar(d, { ancho: 900 });
  assert.ok(r.avisos.some((a) => /sólo contra los clientes elegidos\*\*.*Los otros 2 clientes no entran/.test(a)));
  // Un elegido que no se puede comparar, con su motivo.
  const g = f.concat([R({ cliente: 'SOLO', producto: 'Z', fecha: sem(0), remito: 's' })]);
  const d2 = analizar(g, { seguidos: ['A', 'B', 'SOLO'], base: 'elegidos' });
  const r2 = EVO.dibujar(d2, { ancho: 900 });
  assert.ok(r2.avisos.some((a) => a.includes('Un cliente elegido no tiene línea: SOLO (ningún otro elegido llevó lo mismo la misma semana)')));
});

test('el motivo de los que quedan afuera es LA razón', () => {
  const f = serie([100, 100, 100]).concat([
    R({ cliente: 'UNICO', producto: 'Z', fecha: sem(0), remito: 'u' }),
    R({ cliente: 'CONSIG', fecha: sem(0), precio: 0, total: 0, remito: 'k' }),
    R({ cliente: 'P', producto: 'W', fecha: sem(1), remito: 'p' }),
    R({ cliente: 'Q', producto: 'W', fecha: sem(1), precio: 0, total: 0, remito: 'q' }),
  ]);
  const d = analizar(f);
  const mot = Object.fromEntries(d.afuera.map((a) => [a.clave, a.motivo]));
  assert.equal(mot.UNICO, 'nadie más llevó lo mismo la misma semana');
  assert.equal(mot.CONSIG, 'todo sin precio todavía');
  assert.equal(mot.P, 'los demás que llevaron lo mismo la misma semana todavía no tienen precio');
  const t = EVO.dibujar(d, { ancho: 1400 }).tabla;
  assert.match(t, /Afuera: nadie más llevó lo mismo la misma semana \(10 bultos\)/);
  // «al menos N clientes más»
  const d3 = analizar(f, { minOtros: 2 });
  assert.equal(d3.afuera.find((a) => a.clave === 'UNICO').motivo, 'nunca hubo 2 clientes más con precio en lo mismo la misma semana');
});

test('casos borde: sin datos, un solo cliente, todo sin precio, una sola semana', () => {
  const vacio = correr([]).r;
  assert.equal(vacio.vacio.titulo, 'No hay remitos para mirar');
  const uno = correr([R({ cliente: 'A' }), R({ cliente: 'A', fecha: '2026-11-10', remito: 'R2' })]).r;
  assert.equal(uno.vacio.titulo, 'No hay con qué comparar');
  assert.match(uno.tabla, /nadie más llevó lo mismo/);
  const sinPrecio = correr([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })]).r;
  assert.equal(sinPrecio.vacio.titulo, 'No hay con qué comparar');
  assert.match(sinPrecio.tabla, /todo sin precio todavía/);
  const elegidosSinNadie = correr(serie([100, 100]), { base: 'elegidos', seguidos: ['NADIE'] }).r;
  assert.equal(elegidosSinNadie.vacio.titulo, 'No hay clientes elegidos para comparar');
  // Una sola semana: se dibuja (en el medio) y se avisa que no alcanza para la tendencia.
  const unaSem = correr(serie([110]), { seguidos: ['A'] }).r;
  assert.match(unaSem.svg, /^<svg /);
  assert.ok(unaSem.avisos.some((a) => /tiene \*\*1 semana\*\*: para ver hacia dónde va cada uno hacen falta 6/.test(a)));
  assert.equal(puntosDe(unaSem.svg, 'A').length, 1);
});

// ══ EL DIBUJO ═════════════════════════════════════════════════════════════════════
test('el dibujo no deja pasar nada de lo que trae el Excel: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const f = serie(CASOS.cayo, { cliente: 'MALO' }).map((r) => (r.cliente === 'MALO' ? { ...r, cliente: malo } : r))
    .concat(serie(CASOS.ruido, { cliente: 'B', otro: 'OTRO' }).map((r) => ({ ...r, producto: '<b>P"&\'</b>', envase: '<i>CAJA</i> 5 KG' })));
  for (const ancho of [360, 800, 1400]) {
    const r = correr(f, { seguidos: ['MALO'] }, {}, ancho).r;
    for (const txt of [r.svg, r.tabla]) {
      assert.ok(!txt.includes('<img') && !txt.includes('<b>P') && !txt.includes('<i>CAJA'), 'se coló una etiqueta a ' + ancho);
      assert.ok(txt.includes('&lt;img'));
    }
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(!/title="[^"]*"[^ >]/.test(r.tabla.replace(/title="[^"]*"/g, 'title=""')));
    const sueltos = r.notas.concat(r.avisos, r.kpis.map((k) => k.s), r.leyenda.map((l) => l.t)).join('\n');
    assert.ok(sueltos.includes(malo), 'las notas llevan el nombre tal cual');
    assert.ok(!/&lt;|&amp;|&quot;/.test(sueltos), 'escapado dos veces');
  }
});

test('el ancho: de 320 a 1800 px nada se sale del dibujo, los nombres no se pisan, y la tabla se acomoda', () => {
  const LARGOS = ['MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM', 'DISTRIBUIDORA FRUTIHORTÍCOLA DEL GRAN BUENOS AIRES SOCIEDAD ANÓNIMA',
    '<img src=x onerror=alert(1)> "&\' WWWWWWWWWWWWWWWWWWWW', 'COMEX FRUTICOLA S.A.', 'B', 'C', 'D', 'E', 'F'];
  let f = [];
  LARGOS.forEach((nombre, i) => {
    const ps = CASOS[['baja', 'racha', 'cayo', 'ruido'][i % 4]].map((p) => p + (i % 3) * 0.5);
    f = f.concat(serie(ps, { cliente: 'L' + i, otro: 'O' + (i % 3) }).map((r) => (r.cliente === 'L' + i ? { ...r, cliente: nombre, clave: 'L' + i } : r)));
  });
  // Uno que se dispara a 160 y otro a 40: la escala se estira hasta 50-200 y lo demás se recorta.
  f = f.concat(serie([100, 160, 100, 40, 100, 100, 100, 100, 100, 100], { cliente: 'SALTA', otro: 'O9' }));
  const casos = [{ seguidos: ['L0', 'L1', 'L2', 'L3', 'SALTA'] }, {}, { seguidos: LARGOS.map((_, i) => 'L' + i) }];
  for (const opc of casos) {
    for (const ancho of [100, 320, 360, 480, 560, 720, 1000, 1400, 1800, 5000]) {
      for (const puntos of ['4', '1']) {
        const r = correr(f, opc, { puntos }, ancho).r;
        const W = Math.max(320, Math.min(1800, ancho));
        assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '"'));
        const ts = textos(r.svg);
        for (const t of ts) {
          const w = A.anchoTexto(t.t, t.tam) * (t.peso === '700' ? 1.05 : 1);
          const izq = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
          assert.ok(izq >= -1 && izq + w <= W + 1, '«' + t.t + '» se sale a ' + ancho + ' px (' + izq.toFixed(0) + ' a ' + (izq + w).toFixed(0) + ')');
          assert.ok(t.y > 0 && t.y <= r.alto, '«' + t.t + '» se sale por arriba o por abajo a ' + ancho);
        }
        for (const m of r.svg.matchAll(/ (?:x[12]?|cx)="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= -2 && Number(m[1]) <= W + 2, 'una marca se sale: ' + m[0]);
        for (const m of r.svg.matchAll(/ (?:y[12]?|cy)="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= -2 && Number(m[1]) <= r.alto + 2, 'una marca se sale por abajo: ' + m[0]);
        // El título girado del eje vertical entra a lo alto y no se va por la izquierda.
        for (const m of r.svg.matchAll(/transform="translate\(([\d.]+),([\d.]+)\) rotate\(-90\)">([^<]*)</g)) {
          const w = A.anchoTexto(desescapar(m[3]), 11.5);
          assert.ok(Number(m[1]) - 9 >= 0, 'el título del eje se sale por la izquierda a ' + ancho);
          assert.ok(Number(m[2]) - w / 2 >= 0 && Number(m[2]) + w / 2 <= r.alto, 'el título del eje se sale a lo alto a ' + ancho);
        }
        // Los nombres de la columna de la derecha no se pisan entre ellos.
        const col = ts.filter((t) => t.clase === 'cpr-lbl-pt' || t.clase === 'cpr-lbl-plata');
        for (let i = 0; i < col.length; i++) {
          for (let j = i + 1; j < col.length; j++) {
            const a = col[i], b = col[j];
            const wa = A.anchoTexto(a.t, a.tam) * 1.05, wb = A.anchoTexto(b.t, b.tam) * 1.05;
            const xa = a.ancla === 'end' ? a.x - wa : a.ancla === 'middle' ? a.x - wa / 2 : a.x;
            const xb = b.ancla === 'end' ? b.x - wb : b.ancla === 'middle' ? b.x - wb / 2 : b.x;
            const seTocan = xa < xb + wb && xb < xa + wa && Math.abs(a.y - b.y) < 11;
            assert.ok(!seTocan, '«' + a.t + '» pisa a «' + b.t + '» a ' + ancho + ' px');
          }
        }
        // Los títulos entran enteros, sin «…» (en el teléfono, el corto).
        for (const t of ts.filter((x) => /^(Plata de más|Semana)/.test(x.t))) assert.ok(!t.t.endsWith('…'), 'se corta «' + t.t + '» a ' + ancho);
        // El pie del dibujo (lo que no se ve) entra en renglones.
        for (const t of ts.filter((x) => x.clase === 'cpr-pie')) assert.ok(A.anchoTexto(t.t, 11) <= W - 7);
        // La tabla: anchos que suman 100% y tantas celdas como columnas.
        for (const tb of r.tabla.split('<table').slice(1)) {
          const cols = [...tb.matchAll(/<col style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
          cerca(cols.reduce((a, b) => a + b, 0), 100, 0.05);
          for (const fila of tb.split('<tbody>')[1].split('</tbody>')[0].split('</tr>').slice(0, -1)) {
            assert.equal((fila.match(/<td /g) || []).length, cols.length);
          }
        }
      }
    }
  }
  // En angosto, la tabla deja lo esencial.
  const cols = (ancho) => [...correr(f, { seguidos: ['L0'] }, {}, ancho).r.tabla.split('</table>')[0].matchAll(/<th [^>]*>([^<]*)<\/th>/g)]
    .map((m) => m[1].split(String.fromCharCode(173)).join(''));
  assert.deepEqual(cols(360), ['Cliente', 'Últimas 4', 'Tendencia', 'Qué pasa']);
  assert.deepEqual(cols(720), ['Cliente', 'Todo', 'Últimas 4', 'Cambio', 'Tendencia', 'Plata', 'Qué pasa']);
  assert.deepEqual(cols(1400), ['Cliente', 'Semanas', 'Todo', 'Antes', 'Últimas 4', 'Cambio', 'Tendencia', 'Plata', 'Qué pasa']);
});

test('la tabla es la gemela del dibujo: todos los clientes, y semana por semana los números de las líneas', () => {
  const f = serie([110, 95, 100, 102, 98, 101], { cliente: 'A', otro: 'OTRO' })
    .concat([R({ cliente: 'UNICO', producto: 'Z', fecha: sem(0), remito: 'u' })]);
  const { d, r } = correr(f, { seguidos: ['A'] }, { puntos: '1' }, 1400);
  // Todos los medidos (también los grises) y los de afuera.
  for (const k of ['A', 'OTRO', 'UNICO']) assert.match(r.tabla, new RegExp('data-clave="' + k + '"'));
  // Semana por semana: los mismos números que los puntos, y cuántos clientes hubo esa semana.
  const filas = r.tabla.split('Semana por semana')[1].split('<tbody>')[1].split('</tbody>')[0].split('</tr>').slice(0, -1);
  assert.equal(filas.length, d.n);
  por(d, 'A').puntos.forEach((p, i) => {
    assert.ok(filas[i].includes('>' + A.fmtIndice(p.indice) + '<'), 'la semana ' + i);
    assert.match(filas[i], /<td style="text-align:right">2<\/td>/);
  });
  assert.equal(d.porSemana[0].nClientes, 2);
});

test('sin jerga en pantalla y sin «90%»', async () => {
  const JERGA = /Paasche|Laspeyres|regresi[oó]n|percentil|bootstrap|\bceldas?\b|outlier|\bIC\b|leave-one-out|pendiente|logaritm/i;
  const NOVENTA = /margen[^\n·:]{0,30}\b90\b|9 de cada 10/i;
  const mirar = (txt, donde) => {
    assert.ok(!JERGA.test(txt), 'jerga en ' + donde + ': «' + (txt.match(JERGA) || [])[0] + '»');
    assert.ok(!NOVENTA.test(txt), '«90» en el margen, en ' + donde);
  };
  const CAT = await catalogo();
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'evolucion');
  mirar([h.titulo, h.corto, h.pregunta, h.origen, ...h.comoSeLee, ...h.controles.flatMap((c) => [c.t, ...c.opciones.map((o) => o.t)])].join('\n'), 'el catálogo');
  let datos = [];
  for (const [i, k] of Object.keys(CASOS).entries()) datos = datos.concat(serie(CASOS[k], { cliente: k.toUpperCase(), otro: 'O' + i }));
  datos.push(R({ cliente: 'CONSIG', precio: 0, total: 0, fecha: sem(2) }), R({ cliente: 'UNICO', producto: 'Z', fecha: sem(1) }));
  for (const base of ['todos', 'elegidos']) {
    for (const puntos of ['4', '1']) {
      for (const ancho of [360, 720, 1400]) {
        const r = CAT.correrHerramienta('evolucion', datos, { base, puntos, seguidos: ['RUIDO', 'CAYO', 'UNICO'] }, { ancho });
        mirar([visibles(r.svg), visibles(r.tabla), ...r.notas, ...r.avisos, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]),
          ...r.leyenda.map((l) => l.t), r.vacio ? r.vacio.titulo + '\n' + r.vacio.texto : ''].join('\n'), base + '/' + puntos + '/' + ancho);
      }
    }
  }
});

// ══ LA HERRAMIENTA EN EL CATÁLOGO ════════════════════════════════════════════════
test('la herramienta: lo que el panel necesita para armarla, y sus valores por defecto', async () => {
  assert.equal(EVO.id, 'evolucion');
  assert.equal(EVO.grupo, 'precio');
  assert.equal(EVO.orden, 9);
  assert.equal('pendiente' in EVO, false);
  assert.ok(!EVO.usa.includes('momento'));
  assert.deepEqual(EVO.controles.map((c) => [c.id, c.def, c.opciones.map((o) => o.v)]), [['puntos', '4', ['4', '1']]]);
  assert.deepEqual(EVO.controles[0].opciones.map((o) => o.t), ['Junta 4 semanas', 'Una semana sola']);
  const CAT = await catalogo();
  assert.deepEqual(CAT.opcionesDe(EVO, { puntos: '<script>' }), OP());
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'evolucion');
  assert.equal(h.pendiente, false);
  assert.equal(h.comoSeLee.length, 8);
  const r = CAT.correrHerramienta('evolucion', serie(CASOS.baja), { puntos: '1' }, { ancho: 700 });
  assert.equal(r.op.puntos, '1');
  assert.match(r.svg, /^<svg /);
  assert.equal(r.kpis.length, 4);
});

test('analizar es pura, repetible y rápida (una temporada en menos de 1 s)', () => {
  let f = [];
  for (const [i, k] of Object.keys(CASOS).entries()) f = f.concat(serie(CASOS[k], { cliente: k, otro: 'O' + i }));
  const ctx = A.armarContexto(f, { seguidos: ['cayo'] });
  const filas0 = JSON.stringify(ctx.filas);
  const d1 = EVO.analizar(ctx, OP()), d2 = EVO.analizar(ctx, OP());
  assert.deepEqual(d1, d2);
  assert.equal(JSON.stringify(ctx.filas), filas0);
  assert.equal(EVO.dibujar(d1, { ancho: 900 }).svg, EVO.dibujar(d2, { ancho: 900 }).svg);
  const src = fs.readFileSync(path.join(RAIZ, 'src/servicios/sg_precios_h_evolucion.js'), 'utf8');
  assert.ok(!/Date\.now|Math\.random|new Date\(\s*\)/.test(src));
  // No trae su propia copia de las piezas de la base.
  assert.ok(!/function (renglones|cortarTexto|anchoTexto|tablaHtml|percentil|sorteador)\b/.test(src));
  // 14.000 renglones: 60 clientes, 26 semanas, 3 productos.
  const g = [];
  for (let c = 0; c < 60; c++) {
    for (let w = 0; w < 26; w++) {
      for (let p = 0; p < 3; p++) {
        for (let k = 0; k < 3; k++) g.push(R({ cliente: 'C' + c, fecha: sem(w), producto: 'P' + p, precio: 100 + ((c * 7 + w * 3 + p + k) % 13), cantidad: 5 + k, remito: c + '-' + w + '-' + k }));
      }
    }
  }
  const t0 = performance.now();
  const ctxG = A.armarContexto(g, { seguidos: ['C1', 'C2'] });
  EVO.dibujar(EVO.analizar(ctxG, OP()), { ancho: 1400 });
  const ms = performance.now() - t0;
  assert.ok(g.length >= 14000);
  assert.ok(ms < 1000, 'tardó ' + ms.toFixed(0) + ' ms');
});

// ══ LA REVISIÓN: cuentas a mano distintas de las de arriba, y lo que las mutaciones dejaban pasar ══
// Cada cliente en su propio producto (así no se cruza con los demás de la prueba).
const aparte = (f, tag) => f.map((r) => ({ ...r, producto: tag + r.producto }));

test('a mano: tres clientes, dos productos, un precio raro y consignación a la mitad', () => {
  // Semana 0. X: A 10 a 120, B 30 a 100, C 10 a 90 y E 5 a 1.000 (raro: más del triple de 110, la
  // mediana de 120, 100, 90 y 1.000). Y: A 10 a 50, B 10 a 60.
  //   A: X contra B y C = (3.000 + 900) / 40 = 97,5 → 975; Y contra B = 60 → 600.
  //      1.700 / 1.575 = 107,937. Plata: +125.
  //   B: X contra A y C = 2.100 / 20 = 105 → 3.150; Y contra A = 50 → 500. 3.600 / 3.650 = 98,630.
  //   C: X contra A y B = 4.200 / 40 = 105 → 1.050. 900 / 1.050 = 85,714 (10 bultos: poco dato).
  // Semana 1. X: A 20 a 100 y 20 sin precio (otro remito), B 10 a 110. C lleva sólo Y: nadie más.
  //   A: contra B = 110 → 2.200. 2.000 / 2.200 = 90,909. Plata: −200 (acumulada −75).
  //      La mitad justa sin liquidar NO es «más de la mitad»; un solo remito con precio: hueco.
  //   B: contra A = 100 (sólo lo que tiene precio) → 1.000. 1.100 / 1.000 = 110.
  //   Juntando: A = 3.700 / 3.775 = 98,013; B = 4.700 / 4.650 = 101,075.
  const S = (cliente, i, producto, cantidad, precio, remito) => R({ cliente, fecha: sem(i), producto, cantidad, precio, total: precio * cantidad, remito });
  const f = [S('A', 0, 'X', 10, 120, 'a1'), S('A', 0, 'Y', 10, 50, 'a2'), S('B', 0, 'X', 30, 100, 'b1'), S('B', 0, 'Y', 10, 60, 'b2'),
    S('C', 0, 'X', 10, 90, 'c1'), S('E', 0, 'X', 5, 1000, 'e1'),
    S('A', 1, 'X', 20, 100, 'a3'), S('A', 1, 'X', 20, 0, 'a4'), S('B', 1, 'X', 10, 110, 'b3'), S('C', 1, 'Y', 10, 55, 'c2')];
  const una = analizar(f, {}, { puntos: '1' });
  const a = por(una, 'A'), b = por(una, 'B'), c = por(una, 'C');
  cerca(a.puntos[0].indice, 1700 / 1575 * 100); cerca(a.puntos[1].indice, 2000 / 2200 * 100);
  cerca(b.puntos[0].indice, 3600 / 3650 * 100); cerca(b.puntos[1].indice, 110);
  assert.equal(c.puntos.length, 1); cerca(c.puntos[0].indice, 900 / 1050 * 100);
  assert.deepEqual(a.semanas.map((u) => Math.round(u.acumulado)), [125, -75]);
  assert.deepEqual([a.puntos[1].sinLiquidar, a.puntos[1].unRemito, a.puntos[1].hueco], [false, true, true]);
  assert.equal(a.puntos[1].nRem, 1);
  // Contra cuántos: A la semana 0, contra B y C (nunca contra él mismo).
  assert.deepEqual(a.puntos.map((p) => p.nRef), [2, 1]);
  assert.deepEqual(una.porSemana.map((x) => x.nClientes), [3, 2]);
  const cuatro = analizar(f);
  cerca(por(cuatro, 'A').puntos[1].indice, 3700 / 3775 * 100);
  cerca(por(cuatro, 'B').puntos[1].indice, 4700 / 4650 * 100);
  assert.equal(por(cuatro, 'A').puntos[1].hueco, false);   // 40 comparados, 3 remitos
  // Las fechas de la ficha «Semanas», con el año (una temporada cruza el 31/12).
  assert.match(correr(f).r.kpis[3].s, /^del 6\/7\/2026 al 13\/7\/2026 · 3 clientes comparados por semana \(lo del medio\)$/);
  // E no tiene línea: su único precio es un error de carga, y lo dice.
  assert.deepEqual(una.afuera.map((x) => [x.clave, x.motivo]), [['E', 'sus precios parecen errores de carga']]);
  // Los renglones en otro orden dan lo mismo.
  assert.deepEqual(analizar(f.slice().reverse(), {}, { puntos: '1' }).clientes.map((x) => x.puntos), una.clientes.map((x) => x.puntos));
  assert.deepEqual(por(analizar(serie([100, 95, 105, 98]).reverse()), 'A').puntos.map((p) => p.i), [0, 1, 2, 3]);
});

test('a mano, sólo los elegidos: con 3 elegidos cada uno contra los otros dos; con 1, no hay con quién', () => {
  // X la misma semana: A 100, B 110, C 120 y D 50, 10 bultos cada uno. Elegidos A, B y C:
  //   A contra B y C = 115 → 86,957; B contra A y C = 110 → 100; C contra A y B = 105 → 114,286.
  // D no entra en la cuenta (contra todos, A daría 1.000 / (2.800 / 30 × 10) = 107,143).
  const f = ['A', 'B', 'C', 'D'].map((k, i) => R({ cliente: k, fecha: sem(0), precio: [100, 110, 120, 50][i], remito: k }));
  const d = analizar(f, { base: 'elegidos', seguidos: ['A', 'B', 'C'] }, { puntos: '1' });
  cerca(por(d, 'A').puntos[0].indice, 1000 / 1150 * 100);
  cerca(por(d, 'B').puntos[0].indice, 100);
  cerca(por(d, 'C').puntos[0].indice, 1200 / 1050 * 100);
  assert.deepEqual(d.clientes.map((c) => c.puntos[0].nRef), [2, 2, 2]);
  assert.equal(d.noElegidos, 1);
  cerca(por(analizar(f, {}, { puntos: '1' }), 'A').puntos[0].indice, 1000 / (2800 / 30 * 10) * 100);
  // Con un solo elegido: no hay con quién compararlo, y el cartel no dice «hay 1 cliente con
  // remitos» (hay 4): dice que hay 1 elegido.
  const r1 = correr(f, { base: 'elegidos', seguidos: ['A'] }).r;
  assert.equal(r1.vacio.titulo, 'No hay con qué comparar');
  assert.match(r1.vacio.texto, /^Hay 1 cliente elegido con remitos, pero no se puede comparar/);
  assert.ok(r1.avisos.some((a) => /Los otros 3 clientes no entran/.test(a)));
  assert.ok(r1.avisos.some((a) => a.includes('A (ningún otro elegido llevó lo mismo la misma semana)')));
  assert.match(correr([R({ cliente: 'A' }), R({ cliente: 'A', fecha: '2026-11-10', remito: 'R2' })]).r.vacio.texto, /^Hay 1 cliente con remitos/);
});

test('sin liquidar es lo que está en $0, no un precio raro; la mitad justa no alcanza; juntando, mira las 4 semanas', () => {
  // A lleva 10 bultos a 100 y 30 a 1.000 (raro: la mediana de 100, 100, 100, 1.000 es 100).
  const f = serie([100, 100]).concat([R({ cliente: 'A', fecha: sem(1), producto: 'X', cantidad: 60, precio: 1000, remito: 'raro' }),
    R({ cliente: 'B', fecha: sem(1), producto: 'X', cantidad: 5, precio: 100, remito: 'b' })]);
  const ctx = A.armarContexto(f);
  assert.equal(ctx.raros.length, 1);
  const p = por(EVO.analizar(ctx, OP({ puntos: '1' })), 'A').puntos[1];
  assert.equal(p.sinLiquidar, false, 'un error de carga no es «falta liquidar»');
  // Juntando 4 semanas, lo sin liquidar de una semana anterior cuenta en el punto: 3 semanas de 40
  // con precio y 200 sin precio en la del medio → 200 de 320, más de la mitad.
  const g = serie([100, 100, 100]).concat([R({ cliente: 'A', fecha: sem(1), cantidad: 200, precio: 0, total: 0, remito: 'cons' })]);
  const pg = por(analizar(g), 'A').puntos;
  assert.deepEqual(pg.map((x) => x.sinLiquidar), [false, true, true]);
  assert.deepEqual(por(analizar(g, {}, { puntos: '1' }), 'A').puntos.map((x) => x.sinLiquidar), [false, true, false]);
});

test('para llamar: lo de antes pide 3 semanas, la caída pide 20 bultos, la racha tiene que ser reciente y firme', () => {
  // Con 2 semanas antes de las últimas 4 no hay «lo de antes»; con 3, sí (y cayó 8 puntos).
  assert.equal(por(analizar(serie([110, 110, 102, 102, 102, 102])), 'A').caida, null);
  cerca(por(analizar(serie([110, 110, 110, 102, 102, 102, 102])), 'A').caida.d, -8);
  assert.equal(MOD.MIN_SEMANAS_ANTES, 3);
  // La misma caída de 6 puntos, firme, pero con 2 bultos por producto en las últimas 4 semanas
  // (16 comparados): no llama.
  const cy = CASOS.cayo;
  const chica = [];
  cy.forEach((p, i) => { for (const prod of ['X', 'Y']) { chica.push(R({ cliente: 'A', fecha: sem(i), producto: prod, precio: p, cantidad: i >= 10 ? 2 : 20, remito: 'a' + i + prod }), R({ cliente: 'OTRO', fecha: sem(i), producto: prod, precio: 100, cantidad: 20, remito: 'o' + i + prod })); } });
  const c = por(analizar(chica), 'A');
  cerca(c.caida.d, -6);
  assert.ok(c.caida.hi < 0 && !c.caida.conBase && !c.caida.alerta);
  assert.deepEqual(c.motivos, []);
  // La racha tiene que llegar a las últimas 4 semanas del período: 3 semanas a 95 que terminaron
  // hace un mes no llaman.
  const vieja = serie([100, 100, 100, 95, 95, 95]).concat(aparte(serie([100, 100, 100, 100, 100, 100, 100, 100, 100, 100], { cliente: 'B', otro: 'OB' }), 'Z'));
  assert.equal(por(analizar(vieja), 'A').racha, null);
  // Y tiene que ser firme: 96 tres semanas, con una cartera que salta de 70 a 135, puede ser casualidad.
  const base = [100, 100, 100, 100, 100, 100, 100, 96, 96, 96];
  const tranquila = por(analizar(serie(base)), 'A');
  assert.ok(tranquila.racha.firme && tranquila.motivos.includes('racha'));
  const ruidosa = por(analizar(serie(base).concat(aparte(serie([100, 130, 75, 125, 80, 135, 70, 120, 80, 130], { cliente: 'B', otro: 'OB' }), 'Z'))), 'A');
  assert.deepEqual(ruidosa.racha.indices.map((v) => Math.round(v)), [96, 96, 96]);
  assert.ok(ruidosa.racha.ic.lo < 100 && ruidosa.racha.ic.hi > 100);
  assert.equal(ruidosa.racha.alerta, false);
  assert.notEqual(ruidosa.estado, 'llamar');
});

test('«viene subiendo» pide base: firme pero con 12 bultos comparados en todo, es «poca base»', () => {
  const c = por(analizar(serie([100, 101, 102, 103, 104, 105, 106, 107], { q: 1 })), 'A');
  assert.ok(c.tendencia.firme && c.tendencia.sube);
  assert.ok(c.o.pocaBase);
  assert.equal(c.estado, 'pocas');
  assert.equal(MOD.estadoTxt(c), 'Poca base');
});

test('los colores van por elegido (su lugar en la lista), y con elegidos van en negro a lo sumo 3 de los de llamar', () => {
  // El primer elegido no tiene remitos: el segundo igual lleva el SEGUNDO color, no el primero.
  let f = aparte(serie([100, 101, 99, 100], { cliente: 'B', otro: 'OB' }), 'B');
  // Cinco clientes que vienen bajando, cada uno en lo suyo.
  for (let i = 0; i < 5; i++) f = f.concat(aparte(serie(CASOS.baja, { cliente: 'L' + i, otro: 'OL' + i }), 'L' + i));
  const { d, r } = correr(f, { seguidos: ['NADIE', 'B'] });
  assert.deepEqual(d.resaltados.filter((x) => x.tipo === 'elegido').map((x) => [x.clave, x.color]), [['B', A.COLOR.serie[1]]]);
  assert.equal(d.clientes.filter((c) => c.estado === 'llamar').length, 5);
  assert.equal(d.resaltados.filter((x) => x.tipo === 'llamar').length, 3);
  assert.equal(d.llamarSinDibujar, 2);
  assert.ok(textos(r.svg).some((t) => t.clase === 'cpr-pie' && /2 clientes más para llamar, en la tabla/.test(t.t)));
  // Sin elegidos, hasta 6 en negro: van los 5.
  assert.equal(correr(f).d.resaltados.length, 5);
});

test('un remito sin precio no cuenta como otro remito: la semana sigue siendo de un solo remito', () => {
  const f = serie([100, 100], { remitos: 'uno' }).concat([R({ cliente: 'A', fecha: sem(1), cantidad: 5, precio: 0, total: 0, remito: 'cons' })]);
  const p = por(analizar(f, {}, { puntos: '1' }), 'A').puntos;
  assert.deepEqual(p.map((x) => [x.nRem, x.unRemito]), [[1, true], [1, true]]);
});

test('la plata acumulada lleva el nombre al lado (no sólo el color), y los puntos se achican si las semanas no entran', () => {
  const f = serie([110, 95, 100]).concat(aparte(serie([90, 100, 100], { cliente: 'BENDITA TIERRA SRL', otro: 'OB' }), 'Z'));
  const plata = (ancho) => textos(correr(f, { seguidos: ['A', 'BENDITA TIERRA SRL'] }, {}, ancho).r.svg).filter((t) => t.clase === 'cpr-lbl-plata').map((t) => t.t).sort();
  assert.deepEqual(plata(1400), ['A +$ 200', 'BENDITA TIERRA SRL −$ 400']);
  assert.deepEqual(plata(360), ['+$ 200', '−$ 400']);
  // Puntos de 8 px (r 4) cuando hay lugar; con 26 semanas en 360 px, de 5 (r 2,5).
  const radio = (ps, ancho) => Number(/<circle cx="[\d.]+" cy="[\d.]+" r="([\d.]+)" fill="#fff"\/>/.exec(correr(serie(ps), { seguidos: ['A'] }, {}, ancho).r.svg)[1]) - 2;
  assert.equal(radio([100, 101, 99], 1000), 4);
  assert.equal(radio(Array.from({ length: 26 }, (_, i) => 100 + (i % 3)), 360), 2.5);
});

// ══ CLUSTERS (V1166) ═════════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de un
// cluster o comparar clusters entre sí». Con «Comparar: Clusters», cada línea es un cluster: lo que
// pagaron sus clientes contra lo que pagaron los clientes de afuera de él.
const UNO_DOS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
// Cada cliente lleva X e Y cada semana, 10 bultos de cada uno, a su precio.
function cuatro(precios = { A: 120, B: 110, C: 80, D: 100 }, semanas = 2) {
  const f = [];
  for (let i = 0; i < semanas; i++) {
    for (const [k, p] of Object.entries(precios)) {
      for (const prod of ['X', 'Y']) f.push(R({ cliente: k, fecha: sem(i), producto: prod, precio: p, cantidad: 10, remito: k + i + prod }));
    }
  }
  return f;
}

test('con clusters, cada línea es un cluster: lo que pagaron sus clientes contra los clientes de afuera de él, y un cliente que está en dos nunca se compara contra sí mismo', () => {
  // A paga 120, B 110, C 80 y D 100. Uno = {A, B}, Dos = {B, C}; D no está en ninguno («Sin cluster»).
  //   Uno: lo suyo (120 + 110) / 2 = 115; los de afuera, C y D: 90           → 100 × 115 / 90  = 127,78
  //   Dos: lo suyo (110 + 80) / 2 = 95; los de afuera, A y D: 110            → 100 × 95 / 110  = 86,36
  //   Sin cluster: D, 100; los de afuera, A, B y C (B UNA vez): 310 / 3      → 100 × 100 / 103,33 = 96,77
  //   (con B dos veces, los de afuera de «Sin cluster» serían 420 / 4 = 105 y daría 95,24).
  // Contra cuántos se compara, en CLIENTES de afuera: Uno 2 (C y D), Dos 2 (A y D), Sin cluster 3.
  // La plata de Uno, cada semana: 40 bultos × (115 − 90) = 1.000; en dos semanas, 2.000.
  const { d, r } = correr(cuatro(), { unidad: 'clusters', clusters: UNO_DOS }, { puntos: '1' });
  assert.equal(d.unidad, 'clusters');
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['cl:1', 'cl:2', 'cl:sin']);
  const u = (k) => por(d, k);
  for (const s of u('cl:1').semanas) { cerca(s.indice, 100 * 115 / 90); assert.equal(s.nRef, 2); }
  for (const s of u('cl:2').semanas) { cerca(s.indice, 100 * 95 / 110); assert.equal(s.nRef, 2); }
  for (const s of u('cl:sin').semanas) { cerca(s.indice, 100 * 100 / (310 / 3)); assert.equal(s.nRef, 3); }
  cerca(u('cl:1').plata, 2000);
  assert.deepEqual(['cl:1', 'cl:2', 'cl:sin'].map((k) => [u(k).nombre, u(k).o.nClientes]), [['Uno', 2], ['Dos', 2], ['Sin cluster', 1]]);
  // El clic abre la ficha del cluster, el globito dice cuántos clientes junta, y la pantalla habla de clusters.
  assert.match(r.svg, /data-clave="cl:1"/);
  assert.match(r.svg, /Cluster de 2 clientes con remitos/);
  assert.equal(r.kpis[0].v, '0 clusters');
  assert.match(r.kpis[3].s, /3 clusters comparados por semana/);
  assert.ok(r.notas.some((n) => n.startsWith('**1 cliente está en más de un cluster:**')));
  assert.match(r.tabla, /<th[^>]*>Cluster</);
});

test('con clusters, un remito es del cliente y lo sin liquidar es lo de todos los clientes del cluster', () => {
  // Uno = {A, B}. Una semana: A y B llevan 20 bultos de X cada uno, los dos con el remito número
  // «R1» (son dos remitos: uno de A y uno de B); C y D también llevan X. Además A lleva 50 bultos de Z
  // en consignación ($ 0). Lo del cluster esa semana: 90 bultos, 50 sin liquidar → 56% sin liquidar:
  // el punto va hueco por eso, y no por «un solo remito».
  const f = [
    R({ cliente: 'A', fecha: sem(0), precio: 110, cantidad: 20, remito: 'R1' }),
    R({ cliente: 'B', fecha: sem(0), precio: 90, cantidad: 20, remito: 'R1' }),
    R({ cliente: 'C', fecha: sem(0), precio: 100, cantidad: 20, remito: 'C1' }),
    R({ cliente: 'D', fecha: sem(0), precio: 100, cantidad: 20, remito: 'D1' }),
    R({ cliente: 'A', fecha: sem(0), producto: 'Z', precio: 0, total: 0, cantidad: 50, remito: 'A2' }),
  ];
  const d = analizar(f, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }] }, { puntos: '1' });
  const p = por(d, 'cl:1').puntos[0];
  assert.equal(p.nRem, 2);
  assert.equal(p.unRemito, false);
  assert.equal(p.q, 90);
  assert.equal(p.sinLiquidar, true);
  assert.equal(p.hueco, true);
});

test('«Sólo los del cluster X»: cada cliente del cluster contra los otros del mismo cluster, y los de afuera no entran en la cuenta', () => {
  // Súper = {A, B, C, F}. A 120, B 100, C 80 (X e Y, dos semanas); D y E, de afuera, pagan 200.
  //   A contra B y C: 90 → 133,33     B contra A y C: 100 → 100     C contra A y B: 110 → 72,73
  //   (contra todos, A daría 100 × 120 / 145 = 82,76: D y E lo tapan).
  // F sólo lleva Z, y del cluster nadie más lo lleva (D sí, pero D no entra).
  const SUPER = [{ id: 7, nombre: 'Súper', claves: ['A', 'B', 'C', 'F'] }];
  const f = cuatro({ A: 120, B: 100, C: 80, D: 200, E: 200 })
    .concat([R({ cliente: 'F', fecha: sem(0), producto: 'Z', remito: 'F1' }), R({ cliente: 'D', fecha: sem(0), producto: 'Z', remito: 'D9' })]);
  const { d, r } = correr(f, { base: 'c:7', clusters: SUPER }, { puntos: '1' });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['A', 'B', 'C']);
  cerca(por(d, 'A').o.indice, 100 * 120 / 90);
  cerca(por(d, 'B').o.indice, 100);
  cerca(por(d, 'C').o.indice, 100 * 80 / 110);
  cerca(por(analizar(f, { clusters: SUPER }), 'A').o.indice, 100 * 120 / 145);
  assert.equal(d.basePedida, 'c:7');
  assert.equal(d.noElegidos, 2);
  assert.ok(r.avisos.includes('Se compara **sólo entre los del cluster «Súper»**: cada uno contra los otros del mismo cluster. Los otros 2 clientes no entran en la cuenta (para medirlos, poné «Comparar: Clientes»).'));
  // Con uno solo afuera, en singular: «El otro cliente no entra… (para medirlo…)».
  const unoAfuera = correr(f.filter((x) => x.cliente !== 'E'), { base: 'c:7', clusters: SUPER }, { puntos: '1' }).r;
  assert.ok(unoAfuera.avisos.includes('Se compara **sólo entre los del cluster «Súper»**: cada uno contra los otros del mismo cluster. El otro cliente no entra en la cuenta (para medirlo, poné «Comparar: Clientes»).'), unoAfuera.avisos.join(' | '));
  assert.equal(d.afuera.find((a) => a.clave === 'F').motivo, 'ningún otro del cluster «Súper» llevó lo mismo la misma semana');
  // Un cluster con un solo cliente con remitos: no hay con quién compararlo adentro.
  const solo = correr(f, { base: 'c:8', clusters: [{ id: 8, nombre: 'Solo', claves: ['A'] }] }).r;
  assert.equal(solo.vacio.titulo, 'No hay con quién comparar adentro del cluster');
  assert.match(solo.vacio.texto, /^El cluster «Solo» necesita al menos dos clientes con remitos/);
});

test('sin clusters armados se dice; con un solo cluster que junta a todos, hacen falta al menos dos', async () => {
  const CAT = await catalogo();
  const f = cuatro();
  const sin = CAT.correrHerramienta('evolucion', f, { unidad: 'clusters' }, { clusters: [] });
  assert.equal(sin.sinClusters, 'ninguno');
  assert.equal(sin.vacio.titulo, 'Todavía no hay clusters');
  // Un cluster con los cuatro: no queda nadie afuera con quién compararlo («Sin cluster» no existe).
  const todos = CAT.correrHerramienta('evolucion', f, { unidad: 'clusters' }, { clusters: [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }] });
  assert.equal(todos.sinClusters, undefined);
  assert.equal(todos.vacio.titulo, 'Hacen falta al menos dos clusters');
  assert.match(todos.vacio.texto, /cuentan como uno más: «Sin cluster»/);
  // Con dos, corre: la herramienta sabe comparar clusters.
  const dos = CAT.correrHerramienta('evolucion', f, { unidad: 'clusters' }, { clusters: UNO_DOS });
  assert.equal(dos.sinClusters, undefined);
  assert.equal(dos.unidad, 'clusters');
  assert.deepEqual(CAT.catalogo().herramientas.find((h) => h.id === 'evolucion').unidades, ['clientes', 'clusters']);
});

test('un cluster cuyos clientes se compensan puede verse liso, pero su margen de error es el de los clientes', () => {
  // Uno = {A, B}; C y D, sin cluster, pagan 100. Semana i: A paga 115 − i/2 (pares) u 85 − i/2
  // (impares) y B al revés: cada uno salta 15% de una semana a otra, pero juntos dan 100 − i/2 cada
  // semana, una recta que baja medio punto por semana (−2% cada 4 semanas).
  // Medida sobre los clusters, la casualidad es de 1,2%, y la tendencia saldría firme hacia abajo
  // («para llamar»); con el piso de los clientes (15,5%) puede ser casualidad.
  const f = [];
  for (let i = 0; i < 8; i++) {
    const pa = (i % 2 ? 85 : 115) - 0.5 * i, pb = (i % 2 ? 115 : 85) - 0.5 * i;
    for (const prod of ['X', 'Y']) {
      for (const [k, p] of [['A', pa], ['B', pb], ['C', 100], ['D', 100]]) f.push(R({ cliente: k, fecha: sem(i), producto: prod, precio: p, cantidad: 20, remito: k + i + prod }));
    }
  }
  const d = analizar(f, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }] });
  const c = por(d, 'cl:1');
  c.semanas.forEach((s, i) => cerca(s.indice, 100 - 0.5 * i));
  const k = d.casualidad;
  assert.ok(k.deUnidades.ventanas < 0.02 && k.deClientes.ventanas > 0.15, JSON.stringify(k));
  assert.equal(k.ventanas, Math.max(k.deUnidades.ventanas, k.deClientes.ventanas));
  cerca(c.tendencia.cambio, MOD.cambioCada(Math.log(0.995)), 0.05);
  assert.equal(c.tendencia.firme, false);
  assert.notEqual(c.estado, 'llamar');
  // Sin el piso, la misma recta sí saldría firme: por eso está.
  const us = c.semanas.map((s) => ({ t: s.i, imp: s.imp, aRef: s.aRef }));
  assert.ok(MOD.margenTendencia(us, { semilla: A.hashTexto('cl:1'), sPool: k.deUnidades.ventanas }).hi < 0);
});

test('con «Comparar: Clientes», tener clusters armados no cambia nada', () => {
  const f = serie([110, 95, 100, 92, 90, 88, 99]).concat(cuatro({ A: 100, B: 110, C: 80 }, 7));
  for (const opc of [{}, { base: 'elegidos', seguidos: ['A', 'B', 'C'] }, { seguidos: ['A'] }]) {
    assert.deepEqual(analizar(f, { ...opc, clusters: UNO_DOS }), analizar(f, opc));
  }
});

// ── REVISIÓN ADVERSARIA DE CLUSTERS (V1166) ─────────────────────────────────────────
// Uno = {A, B}, Dos = {B, C}; contra «sólo los elegidos» con Uno y «Sin cluster» (D). B está en Uno y
// en Dos, pero Dos no se compara: entre las líneas que se dibujan nadie está en dos. La nota «1 cliente
// está en más de un cluster: cuenta en la línea de cada uno» sería falsa (B tiene UNA línea).
//   Uno: A 120 y B 110 → 115, contra D (100) → 115. Sin cluster: D 100 contra A y B (115) → 86,96.
test('con clusters y «sólo los elegidos», los compartidos son los de los clusters que se comparan', () => {
  const { d, r } = correr(cuatro(undefined, 2), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', 'sin'] }, { puntos: '1' });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['cl:1', 'cl:sin']);
  for (const s of por(d, 'cl:1').semanas) cerca(s.indice, 115);
  for (const s of por(d, 'cl:sin').semanas) cerca(s.indice, 100 * 100 / 115);
  assert.equal(d.compartidos, 0);
  assert.ok(!r.notas.some((n) => /en más de un cluster/.test(n)), r.notas.join(' | '));
  // Con los dos elegidos, B sí tiene dos líneas: la nota va.
  const dos = correr(cuatro(undefined, 2), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', '2'] }, { puntos: '1' });
  assert.equal(dos.d.compartidos, 1);
  assert.ok(dos.r.notas.some((n) => n.startsWith('**1 cliente está en más de un cluster:**')));
});

// ══ V1168: CON CLUSTERS ENTRAN SÓLO LOS ELEGIDOS ARRIBA ═══════════════════════════
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». El cluster
// que se saca no entra; sus clientes siguen en la base con «Contra: todos los demás».
// Súper = {A, B}, Verdu = {B, C}, Mayor = {D}; E en ninguno. Cada uno lleva X e Y, 10 bultos de cada
// uno por semana, dos semanas: A a 120, B a 110, C a 80, D a 100 y E a 90.
const SVM = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Verdu', claves: ['B', 'C'] }, { id: 3, nombre: 'Mayor', claves: ['D'] }];
const cinco = () => cuatro({ A: 120, B: 110, C: 80, D: 100, E: 90 }, 2);
const PIDE = (o) => ({ unidad: 'clusters', puntos: '1', ...o });
const BASE_ACOTADA = /sólo entre los clusters elegidos/;

// Súper y Verdu arriba (Mayor y «Sin cluster» sacados) con «Contra: sólo los clusters elegidos»: los
// de afuera de cada uno son los clientes de los otros elegidos que no están en él (D y E no cuentan).
//   Súper: lo suyo, A y B: (120 + 110) / 2 = 115; contra C (de Verdu): 80     → 100 × 115 / 80  = 143,75
//   Verdu: lo suyo, B y C: (110 + 80) / 2 = 95; contra A (de Súper): 120      → 100 × 95 / 120  =  79,17
// La nota decía «contra los clientes de afuera de él», que con la base acotada es falso: con todos los
// de afuera (C, D y E: 90), Súper daría 127,78. Con «Contra: todos» es eso, lo mismo que con todos arriba.
test('V1168: con clusters sacados y «Contra: sólo los clusters elegidos», la nota y el dibujo dicen contra quién se compara, y la base se avisa una vez', async () => {
  const CAT = await catalogo();
  const opc = { unidad: 'clusters', clusters: SVM, base: 'elegidos', clustersSel: ['1', '2'] };
  const { ctx, d } = correr(cinco(), opc, { puntos: '1' });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['cl:1', 'cl:2']);
  for (const s of por(d, 'cl:1').semanas) { cerca(s.indice, 100 * 115 / 80); assert.equal(s.nRef, 1); }
  for (const s of por(d, 'cl:2').semanas) { cerca(s.indice, 100 * 95 / 120); assert.equal(s.nRef, 1); }
  const r = CAT.correrHerramienta('evolucion', cinco(), PIDE({ base: 'elegidos', clustersSel: ['1', '2'] }), { clusters: SVM });
  assert.ok(r.notas.includes('**Base:** cada punto compara lo que pagaron los clientes del cluster con lo que pagaron los clientes de los otros clusters elegidos que no están en él esa misma semana, por el mismo producto en el mismo envase. Una línea que baja es un cluster que se queda atrás de los demás, no un precio de temporada que baja.'), r.notas.join(' | '));
  assert.match(r.svg, /<desc>Cada línea es un cluster: lo que pagaron sus clientes cada semana contra lo que pagaron los clientes de los otros clusters elegidos que no están en él por lo mismo esa semana\./);
  assert.ok(!/afuera de él/.test(r.svg + r.notas.join('\n')));
  // El aviso de la base lo pone el catálogo (ctx.avisoBase), una sola vez: la herramienta ya no cuenta
  // «clusters no elegidos», que con la V1168 no hay.
  assert.equal(r.avisos.filter((a) => BASE_ACOTADA.test(a)).length, 1, r.avisos.join(' | '));
  assert.ok(r.avisos.includes(ctx.avisoBase));
  // Lo sacado no aparece en ningún lado.
  assert.ok(!/Mayor|Sin cluster/.test(JSON.stringify(r)), 'se nombra a un cluster sacado');
  // Con «Contra: todos», contra todos los de afuera (también D y E), lo mismo que con los tres arriba.
  const t = correr(cinco(), { ...opc, base: 'todos' }, { puntos: '1' });
  for (const s of por(t.d, 'cl:1').semanas) { cerca(s.indice, 100 * 115 / 90); assert.equal(s.nRef, 3); }
  assert.deepEqual(por(t.d, 'cl:1').semanas, por(correr(cinco(), { unidad: 'clusters', clusters: SVM }, { puntos: '1' }).d, 'cl:1').semanas);
  assert.ok(t.r.notas.some((n) => n.startsWith('**Base:** cada punto compara lo que pagaron los clientes del cluster con lo que pagaron los clientes de afuera de él esa misma semana,')));
  const rt = CAT.correrHerramienta('evolucion', cinco(), PIDE({ clustersSel: ['1', '2'] }), { clusters: SVM });
  assert.ok(!rt.avisos.some((a) => BASE_ACOTADA.test(a)));
});

// Un solo cluster arriba con «Contra: sólo los clusters elegidos»: no tiene contra quién compararse. Lo
// que falta es elegir otro arriba (Verdu y Mayor están armados, se sacaron), no «armar otro cluster».
test('V1168: un solo cluster elegido con «Contra: sólo los clusters elegidos»: el vacío pide elegir más arriba, no armar otro', async () => {
  const CAT = await catalogo();
  const r = CAT.correrHerramienta('evolucion', cinco(), PIDE({ base: 'elegidos', clustersSel: ['1'] }), { clusters: SVM });
  assert.equal(r.vacio.titulo, 'Hacen falta al menos dos clusters elegidos');
  assert.equal(r.vacio.texto, 'Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos, así que hacen falta al menos dos elegidos con remitos en lo que se está mirando. Elegí arriba al menos dos clusters, o compará contra todos los demás.');
  assert.equal(r.avisos.filter((a) => BASE_ACOTADA.test(a)).length, 1, r.avisos.join(' | '));
  // Súper y Mayor arriba, pero Mayor (D) no tiene remitos en estas fechas: ya hay dos elegidos, falta
  // otro que tenga remitos.
  const sinD = CAT.correrHerramienta('evolucion', cinco().filter((x) => x.cliente !== 'D'), PIDE({ base: 'elegidos', clustersSel: ['1', '3'] }), { clusters: SVM });
  assert.match(sinD.vacio.texto, /hacen falta al menos dos elegidos con remitos en lo que se está mirando\. Elegí más clusters arriba, o compará contra todos los demás\.$/);
  for (const x of [r, sinD]) assert.ok(!/Armá otro cluster|Sin cluster|Verdu/.test(JSON.stringify(x)), JSON.stringify(x.vacio));
});

// Con «Contra: todos», un cluster solo SÍ se compara: contra los clientes de afuera de él, también los
// de los clusters sacados. Si no se puede, el vacío dice por qué (lo mismo que la tabla y el aviso), y
// no «Armá otro cluster»: los otros están armados, se sacaron arriba.
//   Súper solo arriba: contra C, D y E (90) → 100 × 115 / 90 = 127,78, contra 3 clientes, como con todos.
test('V1168: un solo cluster elegido con «Contra: todos»: se compara contra los de afuera, y si no se puede se dice el motivo', async () => {
  const CAT = await catalogo();
  const corre = (f, sel) => CAT.correrHerramienta('evolucion', f, PIDE({ clustersSel: sel }), { clusters: SVM });
  const { d } = correr(cinco(), { unidad: 'clusters', clusters: SVM, clustersSel: ['1'] }, { puntos: '1' });
  assert.deepEqual(d.clientes.map((c) => c.clave), ['cl:1']);
  for (const s of por(d, 'cl:1').semanas) { cerca(s.indice, 100 * 115 / 90); assert.equal(s.nRef, 3); }
  assert.equal(corre(cinco(), ['1']).vacio, null);
  // Súper lleva CEREZA, que nadie de afuera lleva.
  const cereza = cinco().map((x) => (x.cliente === 'A' || x.cliente === 'B' ? { ...x, producto: 'CEREZA' } : x));
  const c = corre(cereza, ['1']);
  assert.equal(c.vacio.titulo, 'No hay con qué comparar');
  assert.equal(c.vacio.texto, '«Súper» tiene remitos, pero no se puede comparar semana a semana: nadie de afuera del cluster llevó lo mismo la misma semana. Probá con más fechas, o agregá arriba otro cluster.');
  // Súper sin remitos en estas fechas (los demás sí): no es que no haya remitos.
  const sinSuper = cinco().filter((x) => x.cliente !== 'A' && x.cliente !== 'B');
  const s1 = corre(sinSuper, ['1']);
  assert.equal(s1.vacio.titulo, 'El cluster elegido no tiene remitos');
  assert.equal(s1.vacio.texto, '«Súper», el único cluster elegido arriba, no tiene remitos en lo que se está mirando. Elegí arriba otro cluster, o probá con otras fechas.');
  const s2 = corre(sinSuper.filter((x) => x.cliente !== 'C'), ['1', '2']);
  assert.equal(s2.vacio.titulo, 'Los clusters elegidos no tienen remitos');
  assert.equal(s2.vacio.texto, 'Ninguno de los 2 clusters elegidos arriba tiene remitos en lo que se está mirando. Elegí arriba otros clusters, o probá con otras fechas.');
  // Súper y Verdu con remitos y ninguno comparable (A, B y C llevan cada uno algo que nadie más lleva):
  // son los 2 elegidos, no «2 clusters con remitos» (Mayor también tiene, y se sacó).
  const propio = { A: 'CEREZA', B: 'MANGO', C: 'KIWI' };
  const g = corre(cinco().map((x) => (propio[x.cliente] ? { ...x, producto: propio[x.cliente] } : x)), ['1', '2']);
  assert.equal(g.vacio.texto, 'Hay 2 clusters elegidos con remitos, pero ninguno se puede comparar semana a semana: en la tabla está cada uno con su motivo. Probá con más fechas.');
  for (const x of [c, s1, s2, g]) assert.ok(!/Armá otro cluster|nadie afuera|Mayor|Sin cluster/.test(JSON.stringify(x)), JSON.stringify(x.vacio));
});

// Con clusters, el color de cada línea es DEL CLUSTER: su lugar entre TODOS los clusters, también los
// sacados arriba, en el orden de los clusters y con «Sin cluster» al final (ctx.conTodas().unidades), si
// son 8 o menos (los colores que hay). Antes iba por su lugar entre los elegidos: al sacar el primero de
// arriba, el segundo se quedaba con su color, y la línea que se venía mirando cambiaba de color sin que
// cambiara nada de ella.
//   Súper, Verdu, Mayor y Sin cluster (E) son el 1º, el 2º, el 3º y el 4º: azul, naranja, verde y amarillo
//   (COLOR.serie[0] a [3]), en la línea, en sus puntos y en su escalera de plata.
//   Sacando a Súper: Verdu sigue naranja, Mayor verde y Sin cluster amarillo (antes: azul, naranja y verde).
//   Con Súper y Mayor (sacando a Verdu): Mayor sigue verde (antes, naranja). Mayor solo: verde (antes, azul).
//   Con más clusters que colores, por su lugar entre los elegidos, como antes: con 9 clusters (K1 a K9, uno
//   cada uno) y todos arriba menos el 1º, el 2º toma el azul; con 8, sigue naranja.
// Con clientes no cambia nada: por su lugar en la lista de elegidos. C y A: C azul y A naranja; A solo, azul.
test('V1168: con clusters, cada uno tiene su color: sacar uno de arriba no les cambia el color a los que quedan', () => {
  const S = A.COLOR.serie;
  const colores = (x) => Object.fromEntries(x.d.resaltados.map((r) => [r.clave, r.color]));
  // Los colores con que se dibuja una línea en el svg: sus tramos, sus puntos y su escalera de plata.
  const enElDibujo = (svg, clave) => {
    const l = linea(svg, clave);
    assert.ok(l && l.tramos.length, 'no se dibujó la línea de ' + clave);
    const cs = new Set(l.tramos.map((t) => /stroke="([^"]+)"/.exec(t)[1]));
    for (const m of svg.matchAll(new RegExp('<g class="cpr-m" data-tip="[^"]*" data-clave="' + clave + '"><circle [^>]*/><circle [^>]* stroke="([^"]+)"', 'g'))) cs.add(m[1]);
    const plata = new RegExp('<g class="cpr-m cpr-evo-plata" data-tip="[^"]*" data-clave="' + clave + '"><path d="[^"]*" fill="none" stroke="([^"]+)"').exec(svg);
    if (plata) cs.add(plata[1]);
    return [...cs];
  };
  const SUYO = { 'cl:1': S[0], 'cl:2': S[1], 'cl:3': S[2], 'cl:sin': S[3] };
  const todos = correr(cinco(), { unidad: 'clusters', clusters: SVM }, { puntos: '1' });
  assert.deepEqual(colores(todos), SUYO);
  for (const k of Object.keys(SUYO)) assert.deepEqual(enElDibujo(todos.r.svg, k), [SUYO[k]], k);
  for (const [sel, quedan] of [[['2', '3', 'sin'], ['cl:2', 'cl:3', 'cl:sin']], [['1', '3'], ['cl:1', 'cl:3']], [['3'], ['cl:3']]]) {
    const x = correr(cinco(), { unidad: 'clusters', clusters: SVM, clustersSel: sel }, { puntos: '1' });
    const que = 'con ' + sel.join(', ') + ' arriba';
    assert.ok(x.ctx.sacados.length > 0, que);
    assert.deepEqual(colores(x), Object.fromEntries(quedan.map((k) => [k, SUYO[k]])), que);
    for (const k of quedan) assert.deepEqual(enElDibujo(x.r.svg, k), [SUYO[k]], que + ': ' + k);
  }
  // Con más clusters que colores: K1, K2… cada uno solo en su cluster, y arriba todos menos el 1º.
  const delSegundo = (n) => {
    const ks = Array.from({ length: n }, (_, i) => 'K' + (i + 1));
    const cls = ks.map((k, i) => ({ id: i + 1, nombre: 'Grupo ' + (i + 1), claves: [k] }));
    const f = cuatro(Object.fromEntries(ks.map((k, i) => [k, 90 + 2 * i])), 2);
    return colores(correr(f, { unidad: 'clusters', clusters: cls, clustersSel: cls.slice(1).map((c) => String(c.id)) }, { puntos: '1' }))['cl:2'];
  };
  assert.equal(delSegundo(MOD.MAX_RESALTADOS), S[1]);
  assert.equal(delSegundo(MOD.MAX_RESALTADOS + 1), S[0]);
  // Con clientes, como siempre: por su lugar en la lista de elegidos (sacar a C le cambia el color a A).
  const cyA = correr(cinco(), { seguidos: ['C', 'A'] }, { puntos: '1' });
  assert.deepEqual(colores(cyA), { C: S[0], A: S[1] });
  assert.deepEqual([enElDibujo(cyA.r.svg, 'C'), enElDibujo(cyA.r.svg, 'A')], [[S[0]], [S[1]]]);
  assert.deepEqual(colores(correr(cinco(), { seguidos: ['A'] }, { puntos: '1' })), { A: S[0] });
});
