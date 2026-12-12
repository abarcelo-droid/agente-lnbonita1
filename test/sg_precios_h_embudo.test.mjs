// ══ COMPARADOR · ANÁLISIS DE CLIENTES: EL EMBUDO DE CONFIANZA (V1165) ═══════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto». El embudo (Spiegelhalter, 2005) contesta qué diferencias de precio
// son de verdad y cuáles pueden ser casualidad, según cuánta base hay detrás.
//
// Lo que se clava acá, con números hechos a mano:
//   · la base cuenta celdas pesadas como en el índice, no bultos sueltos (Kish);
//   · la casualidad se mide alrededor del nivel de CADA cliente: el que paga siempre más no la
//     agranda (si se midiera alrededor de 100, el embudo escondería a los que pagan distinto);
//   · un chico muy apartado puede ser casualidad y un grande poco apartado no;
//   · el ajuste abre el embudo cuando los productos de una semana se mueven juntos, y no cuando
//     se compensan; «contra lo común» es la receta de Spiegelhalter y no dice «casualidad»;
//   · lo dudoso va hueco, lo que no se compara va a la tabla con su motivo, y nada del Excel
//     se cuela en el dibujo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const EM = await imp('src/servicios/sg_precios_h_embudo.js');
const EMBUDO = EM.default;
const CAT = await imp('src/servicios/sg_precios_herramientas.js');
const FUENTE = fs.readFileSync(path.join(RAIZ, 'src/servicios/sg_precios_h_embudo.js'), 'utf8');

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-02', partida: '1', familia: 'DAMASCO',
    producto: 'P1', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const lunes = (i) => new Date(Date.UTC(2026, 6, 6 + 7 * i)).toISOString().slice(0, 10);   // 6/7/2026 es lunes
const cerca = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
const OP = (o = {}) => CAT.opcionesDe(EMBUDO, o);
const correr = (filas, opc = {}, op = {}) => EMBUDO.analizar(A.armarContexto(filas, opc), OP(op));
const dibujar = (d, ancho = 900, op = {}) => EMBUDO.dibujar(d, { ancho, op: OP(op) });
const por = (d) => Object.fromEntries(d.puntos.map((p) => [p.clave, p]));

// ── EL MERCADO DE PRUEBA: un chico muy apartado y un grande poco apartado ────────────
// Cuatro productos, 20 semanas. M1…M4 son «el mercado»: saltan ±15% de una celda a otra, pero
// se compensan entre ellos (la referencia del resto queda fija en 100·cosh(0,15)) y dentro de
// cada semana (dos productos arriba y dos abajo: ninguna semana entera se mueve junta).
// GRANDE compra todo, todas las semanas, a 93 con saltos de ±10%: paga ≈ 93·cosh(0,1)/cosh(0,15)
// = 92,4. CHICO compra tres veces el P1 a 118 (≈ 117 contra los demás): se aparta más del doble,
// con 3 celdas.
function mercado() {
  const f = [];
  for (let w = 0; w < 20; w++) {
    ['P1', 'P2', 'P3', 'P4'].forEach((pr, j) => {
      const s = (w % 2 ? -1 : 1) * (j % 2 ? -1 : 1);
      for (const [m, sg] of [['M1', s], ['M2', s], ['M3', -s], ['M4', -s]]) {
        f.push(R({ cliente: m, fecha: lunes(w), producto: pr, cantidad: 50, precio: 100 * Math.exp(sg * 0.15), remito: m + w + pr }));
      }
      const g = (w % 2 ? -1 : 1) * (j === 0 || j === 3 ? 1 : -1);
      f.push(R({ cliente: 'GRANDE', fecha: lunes(w), producto: pr, cantidad: 10, precio: 93 * Math.exp(g * 0.1), remito: 'G' + w + pr }));
    });
  }
  for (const w of [0, 5, 10]) f.push(R({ cliente: 'CHICO', fecha: lunes(w), producto: 'P1', cantidad: 10, precio: 118, remito: 'S' + w }));
  return f;
}

// Los puntos del SVG: clave, posición, y si van llenos o huecos.
function puntosDelSvg(svg) {
  const re = /<g class="cpr-m" data-tip="[^"]*" data-clave="([^"]*)"><circle cx="([-\d.]+)" cy="([-\d.]+)" r="[\d.]+" fill="#fff"\/><circle cx="[-\d.]+" cy="[-\d.]+" r="([\d.]+)" fill="([^"]+)" stroke="([^"]+)" stroke-width="([\d.]+)"\/>/g;
  const out = {};
  for (const m of svg.matchAll(re)) out[m[1]] = { cx: Number(m[2]), cy: Number(m[3]), r: Number(m[4]), fill: m[5], stroke: m[6] };
  return out;
}

// ── la base efectiva ───────────────────────────────────────────────────────────────
test('la base cuenta celdas, pesadas como en el índice: diez parejas valen 10; si una pesa el 90%, poco más de 1', () => {
  assert.equal(EM.baseEfectiva([{ aRef: 100 }, { aRef: 100 }, { aRef: 100 }, { aRef: 100 }]), 4);
  cerca(EM.baseEfectiva([{ aRef: 900 }, { aRef: 100 }]), 1e6 / 820000);
  const una = [{ aRef: 900 }].concat(Array.from({ length: 9 }, () => ({ aRef: 100 / 9 })));
  const b = EM.baseEfectiva(una);
  assert.ok(b > 1 && b < 1.3, 'una celda que pesa el 90% deja la base en ' + b);
  // Por el camino entero: seis semanas del mismo producto contra el mismo precio valen 6, con
  // 10 bultos o con 100 (cuenta celdas, no bultos sueltos).
  const f = [];
  for (let w = 0; w < 6; w++) {
    f.push(R({ cliente: 'A', fecha: lunes(w), cantidad: 100, precio: 104 + (w % 2), remito: 'a' + w }));
    f.push(R({ cliente: 'B', fecha: lunes(w), cantidad: 10, precio: 100, remito: 'b' + w }));
  }
  const d = por(correr(f));
  cerca(d.A.nef, 6);
  assert.equal(d.A.nCeldas, 6);
  assert.equal(d.A.qComp, 600);
});

// ── la casualidad ──────────────────────────────────────────────────────────────────
test('la casualidad se mide alrededor del nivel de cada cliente: el que paga siempre 22% más no la agranda', () => {
  // A salta ±0,1 alrededor de 100. B salta igual, pero alrededor de 122 (e^0,2): paga más SIEMPRE.
  // Varianza dentro de A: 4 celdas con desvío 0,1 → Σ = 0,04 con 3 grados de libertad.
  // La σ es la de la base (dispersion().celdas); el embudo sólo cuenta los grados de libertad.
  const cel = (x, v) => ({ precio: 100 * Math.exp(x), imp: 100 * Math.exp(x), ref: 100, aRef: 100, ventana: v });
  const a = [cel(0.1, 'w1'), cel(-0.1, 'w2'), cel(0.1, 'w3'), cel(-0.1, 'w4')];
  const b = [cel(0.3, 'w1'), cel(0.1, 'w2'), cel(0.3, 'w3'), cel(0.1, 'w4')];
  const s1 = A.dispersion([a]).celdas, s2 = A.dispersion([a, b]).celdas;
  cerca(s1, Math.sqrt(0.04 / 3));
  cerca(EM.gradosDe([a]), 3);
  cerca(s2, s1, 1e-12);
  cerca(EM.gradosDe([a, b]), 6);
  // Medida alrededor de 100 (como si todo fuera casualidad), la diferencia de B se mezclaría:
  const xs = [0.1, -0.1, 0.1, -0.1, 0.3, 0.1, 0.3, 0.1];
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const total = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
  assert.ok(total > s2 * 1.2, 'alrededor de 100 daría ' + total + ' en vez de ' + s2);
  // Con una sola celda por cliente no hay con qué medir: no se inventa.
  assert.equal(A.dispersion([[cel(0.1, 'w1')], [cel(0.2, 'w1')]]).celdas, null);
  assert.equal(EM.gradosDe([[cel(0.1, 'w1')], [cel(0.2, 'w1')]]), 0);
});

test('la casualidad del embudo es la de la base: la misma que pone el piso del margen de la matriz', () => {
  for (const momento of ['dia', 'semana', 'mes']) {
    for (const base of ['todos', 'elegidos']) {
      const ctx = A.armarContexto(mercado(), { momento, base, seguidos: ['GRANDE', 'M1', 'M3', 'CHICO'] });
      const d = EMBUDO.analizar(ctx, OP());
      assert.equal(d.sigma, A.comparables(ctx).dispersion.celdas, momento + '/' + base);
    }
  }
});

test('por el camino entero: un mercado aparte donde alguien paga 22% más deja la casualidad igual', () => {
  // Dos mercados que no se tocan (familias distintas). En el segundo, C paga e^0,2 = 22% más que en
  // el primero, con los mismos saltos. La casualidad no se mueve; la diferencia de C es de verdad.
  const mercadoDe = (fam, cli, otro, nivel) => {
    const f = [];
    for (let w = 0; w < 6; w++) {
      f.push(R({ cliente: cli, familia: fam, fecha: lunes(w), precio: 100 * Math.exp(nivel + (w % 2 ? -0.1 : 0.1)), remito: cli + w }));
      f.push(R({ cliente: otro, familia: fam, fecha: lunes(w), precio: 100, remito: otro + w }));
    }
    return f;
  };
  const uno = correr(mercadoDe('DAMASCO', 'A', 'O1', 0));
  const dos = correr(mercadoDe('DAMASCO', 'A', 'O1', 0).concat(mercadoDe('MELON', 'C', 'O2', 0.2)));
  // Casi igual: la base junta a los clientes pesando su plata, y las celdas de O2 (que se compara
  // contra C, 22% más caro) pesan un poco más que las de O1. Es una parte en diez mil.
  cerca(dos.sigma / uno.sigma, 1, 1e-3);
  const c = por(dos).C;
  cerca(c.indice, 100 * Math.exp(0.2) * Math.cosh(0.1), 1e-9);
  assert.equal(c.veredicto, 'mas', 'paga 22% más en 6 semanas: es de verdad');
  assert.equal(por(dos).A.veredicto, 'adentro');
});

// ── el embudo ──────────────────────────────────────────────────────────────────────
test('los límites: 100·exp(±z·σ/√n), más angostos con más base; el 99,8% más ancho que el 95%', () => {
  const l = EM.limites(4, 0.1, 1.96);
  cerca(l.lo, 100 * Math.exp(-0.098));
  cerca(l.hi, 100 * Math.exp(0.098));
  // Cuatro veces más base, la mitad de ancho (en logaritmo).
  const l16 = EM.limites(16, 0.1, 1.96);
  cerca(Math.log(l.hi / 100) / Math.log(l16.hi / 100), 2);
  assert.ok(EM.limites(4, 0.1, EM.Z998).hi > l.hi && EM.limites(4, 0.1, EM.Z998).lo < l.lo);
  // El 95% es el del margen de la base (NIVEL_MARGEN), no uno escrito a mano; el 99,8%, su z.
  assert.equal(EM.Z95, A.zDe(A.NIVEL_MARGEN));
  assert.equal(EM.Z95, 1.96);
  assert.equal(EM.Z998, A.zDe(0.998));
  assert.equal(EM.P95, '95%');
  assert.equal(EM.P998, '99,8%');
  // Un chico en 120 con base 2 puede ser casualidad; un grande en 97 con base 100, no.
  const chico = EM.limites(2, 0.15, 1.96), grande = EM.limites(100, 0.15, 1.96);
  assert.ok(chico.lo < 120 && 120 < chico.hi, '120 cae adentro de ' + JSON.stringify(chico));
  assert.ok(97 < grande.lo, '97 cae afuera de ' + JSON.stringify(grande));
});

test('un chico muy apartado puede ser casualidad y un grande poco apartado es de verdad', () => {
  const d = correr(mercado());
  const p = por(d);
  // GRANDE paga ≈ 93·cosh(0,1)/cosh(0,15) = 92,4 con 80 celdas; CHICO, 117 con 3.
  cerca(p.GRANDE.indice, 92.4, 0.1);
  cerca(p.GRANDE.nef, 80, 0.001);   // 80 celdas casi parejas (en 3, CHICO mueve un poco la referencia)
  cerca(p.CHICO.nef, 3, 0.001);
  assert.ok(p.CHICO.indice > 116);
  assert.ok(Math.abs(p.CHICO.indice - 100) > 2 * Math.abs(p.GRANDE.indice - 100), 'el chico se aparta más del doble');
  assert.equal(p.CHICO.veredicto, 'adentro');
  assert.ok(p.CHICO.lim95.lo < p.CHICO.indice && p.CHICO.indice < p.CHICO.lim95.hi);
  assert.equal(p.GRANDE.veredicto, 'menos');
  assert.ok(p.GRANDE.indice < p.GRANDE.lim95.lo);
  assert.ok(p.GRANDE.lim95.hi - p.GRANDE.lim95.lo < (p.CHICO.lim95.hi - p.CHICO.lim95.lo) / 4, 'el embudo del grande es mucho más angosto');
  // La plata: lo que GRANDE pagó de menos sale en la ficha de «paga menos».
  assert.equal(d.resumen.menos.n, 1);
  cerca(d.resumen.menos.brecha, p.GRANDE.brecha, 1e-6);
  assert.ok(d.resumen.menos.brecha < 0);
  // Y la nota lo cuenta con esos dos clientes.
  assert.deepEqual([d.ejemplo.chico.clave, d.ejemplo.grande.clave], ['CHICO', 'GRANDE']);
  const r = dibujar(d);
  assert.ok(r.notas.some((n) => n.includes('CHICO tiene base 3,0') && n.includes('cae adentro') && n.includes('GRANDE tiene base 80,0') && n.includes('cae afuera')));
});

// ── el ajuste ──────────────────────────────────────────────────────────────────────
// Seis clientes, dos productos, ocho semanas. Con los productos de una semana moviéndose JUNTOS
// (+e los dos, una semana sí y otra no), las dos mitades salteadas de cada cliente quedan una toda
// arriba y otra toda abajo: d = 2e con 8 celdas por lado. σ² = 16e²/15, así que z² = 15 justo.
// Con los productos COMPENSÁNDOSE (uno +e y otro −e), cada mitad da 0: no hay nada que ajustar.
// En los dos casos cada celda salta lo mismo: la casualidad «celda por celda» es idéntica.
function semanasDe(juntas, e = 0.05) {
  return Array.from({ length: 6 }, (_, k) => {
    const out = [];
    for (let w = 0; w < 8; w++) {
      const par = w % 2 ? -1 : 1;
      for (const j of [0, 1]) {
        const x = juntas ? par * e * (k % 2 ? -1 : 1) : par * e * (j ? -1 : 1);
        out.push({ precio: 100 * Math.exp(x), imp: 100 * Math.exp(x), ref: 100, aRef: 100, ventana: 'w' + w });
      }
    }
    return out;
  });
}

test('el ajuste: si los productos de una semana se mueven juntos, la casualidad es más grande y el embudo se abre', () => {
  const juntas = semanasDe(true), sueltas = semanasDe(false);
  const sJ = A.dispersion(juntas).celdas, sS = A.dispersion(sueltas).celdas;
  cerca(sJ, 0.05 * Math.sqrt(16 / 15));
  cerca(sS, sJ, 1e-12);
  const rJ = EM.phiRuido(juntas, sJ), rS = EM.phiRuido(sueltas, sS);
  cerca(rJ.phi, 15, 1e-9);
  assert.equal(rJ.k, 6);
  cerca(rS.phi, 0, 1e-9);
  // Con menos de 5 clientes no se mide (y no se ajusta).
  assert.equal(EM.phiRuido(juntas.slice(0, 4), sJ).phi, null);
  // Por el camino entero: cada cliente con su mercado aparte.
  const pares = (j) => {
    const f = [];
    for (let k = 0; k < 6; k++) for (let w = 0; w < 8; w++) for (const [i, pr] of [[0, 'Q1'], [1, 'Q2']]) {
      const par = w % 2 ? -1 : 1;
      const x = j ? par * 0.05 * (k % 2 ? -1 : 1) : par * 0.05 * (i ? -1 : 1);
      f.push(R({ cliente: 'C' + k, familia: 'F' + k, producto: pr, fecha: lunes(w), precio: 100 * Math.exp(x), remito: 'c' + k + w + pr }));
      f.push(R({ cliente: 'O' + k, familia: 'F' + k, producto: pr, fecha: lunes(w), precio: 100, remito: 'o' + k + w + pr }));
    }
    return f;
  };
  const dJ = correr(pares(true)), dS = correr(pares(false));
  cerca(dJ.sigma, dS.sigma, 1e-12);
  assert.ok(dJ.phiRuido > 10, 'φ = ' + dJ.phiRuido);
  cerca(dJ.sigmaUsada, dJ.sigma * Math.sqrt(dJ.phiRuido), 1e-12);
  cerca(dS.sigmaUsada, dS.sigma, 1e-12);
  // «Sin ajustar» no abre nada.
  cerca(correr(pares(true), {}, { ajuste: 'no' }).sigmaUsada, dJ.sigma, 1e-12);
  const notaJ = dibujar(dJ).notas.find((n) => n.startsWith('**Ajuste:**'));
  assert.match(notaJ, /dos mitades salteadas/);
  assert.match(notaJ, /el embudo se abrió eso/);
  assert.match(dibujar(dS).notas.find((n) => n.startsWith('**Ajuste:**')), /no necesitó abrirse/);
});

test('el recorte del 10% (Spiegelhalter) y su corrección: sin nada raro, el ajuste da 1 y no 0,68', () => {
  const zs = [-3, -1, -1, 0, 0, 0, 1, 1, 2, 5];
  // De diez, se lleva el más chico al segundo y el más grande al penúltimo: [−1 … 2].
  assert.deepEqual(EM.recortar(zs), [-1, -1, -1, 0, 0, 0, 1, 1, 2, 2]);
  cerca(EM.phiRecortado(zs), 13 / 10);
  // Lo que da z² recortado cuando z es casualidad pura: 0,679 con el 10%; 1 sin recorte.
  cerca(EM.consistenciaRecorte(0.1), 0.6786548, 1e-6);
  assert.equal(EM.consistenciaRecorte(0), 1);
});

test('«contra lo común» es la sobredispersión de Spiegelhalter: σ se cancela, por eso no dice «casualidad»', () => {
  const zs = [-3, -1, -1, 0, 0, 0, 1, 1, 2, 5];
  const pts = zs.map((z) => ({ indice: 100 * Math.exp(z), nef: 1 }));
  cerca(EM.phiEntre(pts, 1), 1.3);
  cerca(EM.phiEntre(pts, 0.5), 5.2);
  // σ·√φ da lo mismo con cualquier σ: el embudo «ajustado entre clientes» no mide la casualidad.
  cerca(1 * Math.sqrt(EM.phiEntre(pts, 1)), 0.5 * Math.sqrt(EM.phiEntre(pts, 0.5)));
  // En el mercado de prueba los clientes se separan más que la casualidad: el embudo se abre hasta
  // lo común, y lo que queda adentro se llama «dentro de lo común», nunca «casualidad».
  const d = correr(mercado(), {}, { ajuste: 'comun' });
  assert.equal(d.modo, 'comun');
  assert.ok(d.phiEntre > 1);
  cerca(d.sigmaUsada, d.sigmaAjustada * Math.sqrt(d.phiEntre), 1e-9);
  assert.ok(d.sigmaUsada > d.sigma);
  const r = dibujar(d, 900, { ajuste: 'comun' });
  const visible = [r.tabla, r.svg, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]), ...r.leyenda.map((l) => l.t)].join(' ');
  assert.ok(!/casualidad/i.test(visible.replace(/la casualidad sola es/g, '')), 'en «contra lo común» no se habla de casualidad');
  assert.ok(r.tabla.includes('Dentro de lo común'));
  assert.ok(r.notas.some((n) => n.includes('adentro no quiere decir que pague igual')));
  assert.equal(r.kpis[2].t, 'Dentro de lo común');
});

// ── el dibujo ──────────────────────────────────────────────────────────────────────
test('cada punto es un cliente: más arriba paga más, más a la derecha tiene más base, y un clic abre su ficha', () => {
  const d = correr(mercado());
  const r = dibujar(d, 900);
  const pts = puntosDelSvg(r.svg);
  assert.deepEqual(Object.keys(pts).sort(), d.puntos.map((p) => p.clave).sort(), 'un punto por cliente, con su data-clave');
  assert.ok(pts.CHICO.cy < pts.M1.cy && pts.M1.cy < pts.GRANDE.cy, 'arriba el que paga más');
  assert.ok(pts.CHICO.cx < pts.GRANDE.cx, 'a la derecha el de más base');
  for (const p of d.puntos) assert.ok(r.tabla.includes('data-clave="' + p.clave + '"'), 'la tabla también abre la ficha de ' + p.clave);
});

test('lleno si cae afuera del embudo (verde azulado paga más, rojo paga menos); hueco gris si adentro o con poca base', () => {
  const f = mercado();
  // POCO: dos celdas a 150, afuera de todo embudo… pero con poca base: hueco y sin veredicto.
  for (const w of [2, 3]) f.push(R({ cliente: 'POCO', fecha: lunes(w), producto: 'P2', cantidad: 5, precio: 150, remito: 'p' + w }));
  const d = correr(f);
  const p = por(d);
  assert.equal(p.POCO.pocaBase, true);
  assert.ok(p.POCO.indice > p.POCO.lim95.hi, 'cae afuera del embudo');
  assert.equal(p.POCO.veredicto, 'poca');
  const pts = puntosDelSvg(dibujar(d).svg);
  for (const q of d.puntos) {
    const s = pts[q.clave];
    if (q.veredicto === 'mas') assert.equal(s.fill, A.COLOR.mas);
    else if (q.veredicto === 'menos') assert.equal(s.fill, A.COLOR.menos);
    else { assert.equal(s.fill, '#fff', q.clave + ' va hueco'); assert.equal(s.stroke, A.COLOR.neutro); }
  }
  assert.equal(pts.GRANDE.fill, A.COLOR.menos);
  assert.equal(pts.CHICO.fill, '#fff');
  assert.equal(pts.POCO.fill, '#fff');
  // Puntos de 8 px o más, con su aro blanco y su área de toque de 24 px.
  assert.ok(Object.values(pts).every((s) => s.r * 2 + (s.fill === '#fff' ? 2 : 0) >= 8));
  assert.match(dibujar(d).svg, /r="12" fill="transparent" class="cpr-hit"/);
});

test('las curvas: el 95% cortada 6/4 y el 99,8% punteada 2/3, en tinta secundaria, con su nombre; la línea 100 y la zona', () => {
  const r = dibujar(correr(mercado()), 900);
  const c95 = [...r.svg.matchAll(/<path class="cpr-emb-95" d="([^"]+)" fill="none" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"\/>/g)];
  const c998 = [...r.svg.matchAll(/<path class="cpr-emb-998" d="([^"]+)" fill="none" stroke="#666666" stroke-width="1.5" stroke-dasharray="2 3"\/>/g)];
  assert.equal(c95.length, 2, 'las dos ramas del 95%');
  assert.equal(c998.length, 2, 'las dos ramas del 99,8%');
  assert.match(r.svg, />95%<\/text>/);
  assert.match(r.svg, />99,8%<\/text>/);
  assert.match(r.svg, />Los demás = 100<\/text>/);
  assert.match(r.svg, /stroke-dasharray="6 4"\/>/);
  // La zona sombreada es la de adentro del 95%: termina, a la derecha, donde terminan sus curvas.
  const zona = /<path d="([^"]+)Z" fill="#f6f8fb"/.exec(r.svg);
  assert.ok(zona, 'falta la zona sombreada');
  for (const m of c95) {
    const fin = m[1].slice(m[1].lastIndexOf('L') + 1);
    assert.ok(zona[1].includes(fin), 'la zona no llega a ' + fin);
  }
  // El texto va en tinta, nunca del color de la serie.
  for (const m of r.svg.matchAll(/<text [^>]*fill="([^"]+)"/g)) assert.ok([A.COLOR.tinta, A.COLOR.tinta2].includes(m[1]), 'texto en ' + m[1]);
});

test('las fichas de arriba: cuántos pagan más y menos de verdad, la plata de menos, cuántos adentro y la casualidad', () => {
  const d = correr(mercado());
  const r = dibujar(d);
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.equal(k['Pagan más, de verdad'].v, '0 clientes');
  assert.equal(k['Pagan menos, de verdad'].v, '1 cliente');
  // Uno solo va en singular: «1 cliente · pagó $ … menos».
  assert.equal(k['Pagan menos, de verdad'].s, 'pagó ' + A.fmtPlataCorta(-d.resumen.menos.brecha) + ' menos que los demás por lo mismo');
  assert.equal(k['Puede ser casualidad'].v, d.resumen.adentro + ' clientes');
  assert.equal(d.resumen.adentro, 5);
  assert.equal(k['Dispersión típica'].v, '±' + A.fmtNum(d.sigmaUsada * 100, 1) + '%');
  assert.equal(k['Pagan menos, de verdad'].tono, 'menos');
  assert.equal(k['Pagan más, de verdad'].tono, 'mas');
});

test('la tabla: índice, base, el embudo de su base y el veredicto; y lo que no se compara, con su motivo', () => {
  const f = mercado().concat([
    R({ cliente: 'SOLO', familia: 'SANDIA', producto: 'BIN', fecha: lunes(3), precio: 999, remito: 'solo' }),
    R({ cliente: 'CONSIG', fecha: lunes(3), cantidad: 40, precio: 0, total: 0, remito: 'cons' }),
  ]);
  const d = correr(f);
  const r = dibujar(d);
  const motivos = Object.fromEntries(d.afuera.map((a) => [a.clave, a.motivo]));
  assert.equal(motivos.SOLO, 'nadie más llevó lo mismo en el mismo momento');
  assert.equal(motivos.CONSIG, 'todo sin precio todavía');
  assert.ok(r.tabla.includes('No se puede comparar: todo sin precio todavía'));
  assert.ok(!r.tabla.includes('Fuera del embudo'), '«afuera del embudo» quiere decir «de verdad»: no se usa para lo que no se compara');
  const g = por(d).GRANDE;
  assert.ok(r.tabla.includes(A.fmtIndice(g.lim95.lo) + ' a ' + A.fmtIndice(g.lim95.hi)));
  assert.ok(r.tabla.includes('Paga menos, de verdad · muy claro'), 'GRANDE cae afuera también del 99,8%');
  assert.ok(g.muyClaro);
  assert.ok(r.tabla.includes('Puede ser casualidad'));
  // Una fila por cliente: los del embudo y los de afuera.
  assert.equal((r.tabla.match(/<tr data-clave=/g) || []).length, d.puntos.length + d.afuera.length);
  // El que se compara primero: el que paga menos de verdad.
  assert.ok(r.tabla.indexOf('data-clave="GRANDE"') < r.tabla.indexOf('data-clave="CHICO"'));
});

test('lo que no tiene precio todavía cuenta en el volumen y nunca en el precio', () => {
  const f = mercado();
  // GRANDE además se llevó 5.000 bultos en consignación, sin precio todavía.
  f.push(R({ cliente: 'GRANDE', fecha: lunes(4), cantidad: 5000, precio: 0, total: 0, remito: 'gsin' }));
  const antes = por(correr(mercado())).GRANDE, d = correr(f), g = por(d).GRANDE;
  assert.equal(g.q, antes.q + 5000, 'el volumen sí');
  assert.equal(g.qSin, 5000);
  cerca(g.indice, antes.indice, 1e-12);
  cerca(g.nef, antes.nef, 1e-12);
  assert.ok(dibujar(d).tabla.includes(A.fmtNum(g.q)), 'la tabla muestra todo lo remitido');
});

test('con muchos clientes, alguno cae afuera del 95% por casualidad: se dice cuántos, y cuántos afuera del 99,8%', () => {
  const d = correr(mercado());
  const r = dibujar(d);
  const nota = r.notas.find((n) => n.startsWith('**Con muchos clientes'));
  assert.ok(nota.includes('con 6 clientes'));
  assert.ok(nota.includes('uno o ninguno'), '6 × 5% = 0,3');
  assert.ok(nota.includes('Hay 1 afuera del 99,8%'));
  assert.equal(d.resumen.muyClaro, 1);
  // Con 40 clientes con veredicto, al 95% caen afuera unos 2 por casualidad (40 × 5%).
  const f = [];
  for (let k = 0; k < 40; k++) for (let w = 0; w < 4; w++) {
    f.push(R({ cliente: 'K' + k, fecha: lunes(w), cantidad: 10, precio: 100 * Math.exp((A.sorteador(A.hashTexto('k' + k + w))() - 0.5) * 0.1), remito: 'k' + k + w }));
  }
  const d40 = correr(f);
  assert.equal(d40.puntos.filter((p) => !p.pocaBase && !p.provisorio).length, 40);
  assert.ok(dibujar(d40).notas.some((n) => n.includes('con 40 clientes, al 95% pueden caer afuera unos 2 sin que signifique nada')));
});

// ── los casos borde ────────────────────────────────────────────────────────────────
test('sin datos, un solo cliente, todo sin precio o sin con qué medir la casualidad: se dice, y la tabla no se pierde', () => {
  let r = dibujar(correr([]));
  assert.match(r.vacio.titulo, /No hay clientes/);
  assert.match(r.vacio.texto, /No hay remitos/);
  r = dibujar(correr([R({ cliente: 'A' }), R({ cliente: 'A', remito: 'R2', fecha: lunes(1) })]));
  assert.ok(r.vacio, 'un solo cliente no tiene con quién compararse');
  assert.ok(r.tabla.includes('nadie más llevó lo mismo en el mismo momento'));
  r = dibujar(correr([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0, cantidad: 30 })]));
  assert.ok(r.vacio);
  assert.ok(r.tabla.includes('todo sin precio todavía'));
  assert.ok(r.tabla.includes('>30<'), 'los bultos sin precio igual se ven');
  // Cada cliente con una sola celda: hay índice, pero no hay con qué medir la casualidad.
  const d = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 })]);
  assert.equal(d.sigma, null);
  r = dibujar(d);
  assert.match(r.vacio.titulo, /no se puede medir la casualidad/);
  assert.ok(r.tabla.includes('No se pudo medir la casualidad'));
  // Sólo los elegidos, con menos de dos elegidos.
  r = dibujar(correr(mercado(), { base: 'elegidos', seguidos: ['GRANDE'] }));
  assert.match(r.vacio.texto, /al menos dos clientes elegidos/);
});

test('contra «sólo los elegidos»: se comparan entre ellos y se dice cuántos quedan afuera', () => {
  // Seis clientes en el mercado; se eligen tres: los otros tres (M2, M4 y CHICO) no se miden.
  const d = correr(mercado(), { base: 'elegidos', seguidos: ['GRANDE', 'M1', 'M3'] });
  assert.deepEqual(d.puntos.map((p) => p.clave).sort(), ['GRANDE', 'M1', 'M3']);
  assert.equal(d.noElegidos, 3);
  assert.ok(dibujar(d).avisos.some((a) => a.includes('los otros 3 clientes no entran')));
  // La referencia de GRANDE son sólo M1 y M3, que saltan al revés uno del otro: 100·cosh(0,15) en
  // cada celda (CHICO, que no se eligió, ya no la mueve). GRANDE paga 93·cosh(0,1) en promedio.
  cerca(por(d).GRANDE.indice, 93 * Math.cosh(0.1) / Math.cosh(0.15), 1e-9);
});

test('comparar todo el período junto se avisa, y el ajuste dice por qué no se pudo medir', () => {
  const d = correr(mercado(), { momento: 'periodo' });
  const r = dibujar(d);
  // El aviso lo pone el catálogo (AVISO_MOMENTO), una sola vez; la herramienta no lo repite.
  assert.ok(!r.avisos.some((a) => a.includes('todo el período junto')), 'el aviso propio sobra');
  assert.ok(!EMBUDO.avisaMomento);
  for (const momento of ['mes', 'periodo']) {
    const rc = CAT.correrHerramienta('embudo', mercado(), { momento }, { ancho: 800 });
    assert.equal(rc.avisos.filter((a) => a === CAT.AVISO_MOMENTO[momento]).length, 1, momento);
  }
  assert.equal(d.phiRuido, null);
  assert.ok(r.notas.some((n) => n.includes('cada cliente tiene un solo momento')));
});

test('los nombres van sólo en algunos puntos; si alguno no entra, se dice', () => {
  // Ocho clientes elegidos, idénticos: caen en el mismo lugar y no entran todos los nombres.
  const f = [];
  for (let w = 0; w < 6; w++) {
    for (let k = 1; k <= 8; k++) f.push(R({ cliente: 'IGUAL ' + k, fecha: lunes(w), precio: 100, remito: 'i' + k + w }));
    f.push(R({ cliente: 'OTRO', fecha: lunes(w), precio: w % 2 ? 90 : 110, remito: 'o' + w }));
  }
  const seguidos = Array.from({ length: 8 }, (_, k) => 'IGUAL ' + (k + 1));
  const r = dibujar(correr(f, { seguidos }), 700);
  const puestos = (r.svg.match(/class="cpr-lbl-pt"/g) || []).length;
  assert.ok(puestos >= 1 && puestos < 8);
  const nota = r.notas.find((n) => /no entr/.test(n));
  assert.ok(nota && nota.startsWith(String(8 - puestos) + ' nombre'), nota);
});

// ── la seguridad ───────────────────────────────────────────────────────────────────
test('el dibujo no deja pasar nada de lo que trae el Excel: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const f = [];
  for (let w = 0; w < 5; w++) {
    f.push(R({ cliente: malo, clave: 'MALO', fecha: lunes(w), cantidad: 30, precio: 120 + (w % 2) * 4, remito: 'm' + w }));
    f.push(R({ cliente: 'B', fecha: lunes(w), cantidad: 30, precio: 100, remito: 'b' + w }));
    f.push(R({ cliente: 'C', fecha: lunes(w), cantidad: 30, precio: 98 + (w % 2) * 5, remito: 'c' + w }));
  }
  // Producto y envase también vienen del Excel (el embudo no los muestra, pero no se pueden colar).
  for (let w = 0; w < 4; w++) for (const c of ['B', 'C']) f.push(R({ cliente: c, fecha: lunes(w), producto: '<script>alert(2)</script>', envase: '<b>"&\'</b>', precio: 100 + w, remito: c + 'x' + w }));
  const r = CAT.correrHerramienta('embudo', f, { seguidos: ['MALO'] }, { ancho: 800 });
  for (const txt of [r.svg, r.tabla]) {
    assert.ok(!txt.includes('<script') && !txt.includes('<b>"'), 'se coló el producto o el envase');
    assert.ok(!txt.includes('<img'), 'se coló una etiqueta');
    assert.ok(!/onerror=alert\(1\)>/.test(txt.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, '')));
  }
  assert.ok(r.svg.includes('&lt;img'), 'el nombre está, escrito como texto');
  assert.ok(r.tabla.includes('&lt;img src=x onerror=alert(1)&gt; &quot;&amp;&#39;'));
  // En el globito (data-tip) las comillas también van escapadas: ningún atributo se corta.
  assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
  assert.ok(r.svg.includes('data-clave="MALO"'));
});

// ── el ancho, la pureza y el catálogo ───────────────────────────────────────────────
test('se dibuja al ancho recibido (320 a 1800) y nada se sale del dibujo', () => {
  const f = conProvisorio();
  const malo = 'COOPERATIVA FRUTIHORTÍCOLA <img src=x onerror=alert(1)> "&\' DEL VALLE MEDIO SOCIEDAD ANÓNIMA';
  for (const w of [1, 2, 3]) f.push(R({ cliente: 'UN NOMBRE MUY LARGO DE CLIENTE MAYORISTA SRL', fecha: lunes(w), producto: 'P3', precio: 104, remito: 'l' + w }));
  for (const w of [4, 5, 6, 7]) f.push(R({ cliente: malo, clave: 'MALO', fecha: lunes(w), producto: 'P4', precio: 96, remito: 'x' + w }));
  const d = correr(f, { seguidos: ['UN NOMBRE MUY LARGO DE CLIENTE MAYORISTA SRL', 'GRANDE', 'MALO', 'PROV'] });
  const des = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  for (const [pide, W] of [[200, 320], [320, 320], [360, 360], [720, 720], [1400, 1400], [5000, 1800]]) {
    const r = dibujar(d, pide);
    assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '"'));
    for (const m of r.svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([\d.]+)"([^>]*)>([^<]*)<\/text>/g)) {
      if (m[4].includes('transform')) continue;   // el título del eje vertical va girado: se mide aparte
      const x = Number(m[1]), y = Number(m[2]), tam = Number(m[3]);
      const ancla = (/text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start';
      const w = A.anchoTexto(des(m[5]), tam);
      const izq = ancla === 'start' ? x : ancla === 'end' ? x - w : x - w / 2;
      assert.ok(izq >= -0.5 && izq + w <= W + 0.5, W + ' px: «' + m[5] + '» se sale (' + izq.toFixed(1) + ' a ' + (izq + w).toFixed(1) + ')');
      assert.ok(y >= 0 && y <= r.alto, W + ' px: «' + m[5] + '» se sale por arriba o abajo');
    }
    for (const m of r.svg.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)"/g)) {
      assert.ok(Number(m[1]) >= 0 && Number(m[1]) <= W && Number(m[2]) >= 0 && Number(m[2]) <= r.alto);
    }
  }
});

test('analizar es pura y repetible: no toca los renglones, no sortea, no mira el reloj', () => {
  const ctx = A.armarContexto(mercado(), { seguidos: ['GRANDE'] });
  const foto = JSON.stringify(ctx.filas);
  const d1 = EMBUDO.analizar(ctx, OP());
  const d2 = EMBUDO.analizar(A.armarContexto(mercado(), { seguidos: ['GRANDE'] }), OP());
  assert.deepEqual(d1, d2);
  assert.equal(JSON.stringify(ctx.filas), foto);
  assert.ok(!/Math\.random|Date\.now|new Date\(\s*\)/.test(FUENTE), 'nada de azar ni de reloj');
  // Los datos de la base no se tocan: comparables() sigue dando lo mismo después.
  const c = A.comparables(ctx).get('GRANDE');
  assert.equal(c.celdas.length, 80);
  assert.ok(!('veredicto' in c));
});

test('el catálogo: la herramienta está, se arma sola en el panel y una opción rara toma el valor por defecto', () => {
  const h = CAT.herramienta('embudo');
  assert.equal(h, EMBUDO);
  assert.equal(h.grupo, 'precio');
  assert.equal(h.orden, 2);
  assert.ok(!('pendiente' in h));
  assert.deepEqual(h.usa, ['momento', 'base']);
  const c = CAT.catalogo().herramientas.find((x) => x.id === 'embudo');
  assert.equal(c.pendiente, false);
  assert.deepEqual(c.controles.map((k) => k.id), ['ajuste']);
  assert.deepEqual(c.controles[0].opciones.map((o) => o.v), ['si', 'no', 'comun']);
  assert.equal(OP({ ajuste: '<script>' }).ajuste, 'si');
  assert.equal(OP({ ajuste: 'comun' }).ajuste, 'comun');
  const r = CAT.correrHerramienta('embudo', mercado(), { ajuste: 'no', momento: 'semana' }, { ancho: 700 });
  assert.equal(r.id, 'embudo');
  assert.equal(r.pendiente, false);
  assert.match(r.svg, /^<svg /);
});

test('en pantalla, palabras de todos los días: nada de jerga de estadístico, ni «celda», ni un 90% escrito a mano', () => {
  // Todo lo que se ve, en cada modo, cada momento y cada base; con provisorios, poca base, gente
  // afuera y las pantallas vacías.
  const f = conProvisorio().concat([
    R({ cliente: 'SOLO', familia: 'SANDIA', producto: 'BIN', fecha: lunes(3), precio: 999, remito: 'solo' }),
    R({ cliente: 'CONSIG', fecha: lunes(3), cantidad: 40, precio: 0, total: 0, remito: 'cons' }),
  ]);
  for (const w of [2, 3]) f.push(R({ cliente: 'POCO', fecha: lunes(w), producto: 'P2', cantidad: 5, precio: 150, remito: 'p' + w }));
  const rs = [];
  for (const ajuste of ['si', 'no', 'comun']) for (const momento of ['dia', 'semana', 'mes', 'periodo']) for (const base of ['todos', 'elegidos']) {
    rs.push(CAT.correrHerramienta('embudo', f, { ajuste, momento, base, seguidos: ['GRANDE', 'M1', 'PROV', 'CHICO'] }, { ancho: 900 }));
  }
  rs.push(CAT.correrHerramienta('embudo', f, {}, { ancho: 360 }));
  rs.push(dibujar(correr([])), dibujar(correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 })])));
  rs.push(dibujar(correr(mercado(), { base: 'elegidos', seguidos: ['GRANDE'] })));
  const textos = [EMBUDO.titulo, EMBUDO.corto, EMBUDO.pregunta, ...EMBUDO.comoSeLee, ...EMBUDO.controles.flatMap((k) => [k.t, ...k.opciones.map((o) => o.t)])];
  for (const x of rs) {
    textos.push(x.svg, x.tabla, ...x.notas, ...x.avisos, ...x.kpis.flatMap((k) => [k.t, k.v, k.s]), ...x.leyenda.map((l) => l.t));
    if (x.vacio) textos.push(x.vacio.titulo, x.vacio.texto);
  }
  // En el HTML, sólo lo que se lee: textos, globitos y títulos (no los nombres de clase «cpr-…»).
  const visible = (t) => String(t).replace(/class="[^"]*"/g, '');
  for (const t of textos) {
    assert.ok(!/bootstrap|leave-one-out|winsor|sobredispers|sigma|σ|φ|desv[ií]o est[aá]ndar|Kish|percentil|outlier|Paasche|\bIC\b/i.test(visible(t)), 'jerga en: ' + t.slice(0, 120));
    assert.ok(!/celda/i.test(visible(t)), '«celda» en pantalla: ' + visible(t).match(/.{0,60}celda.{0,40}/i)?.[0]);
    assert.ok(!/\b90 ?%|9 de cada 10/.test(visible(t)), '«90%» a mano en: ' + t.slice(0, 120));
  }
  // Los porcentajes del embudo salen de la base: el de adentro es el del margen (NIVEL_MARGEN).
  assert.ok(rs[0].svg.includes('>' + A.fmtPct(A.NIVEL_MARGEN * 100) + '</text>'));
});

// ── la revisión del 12/12 ──────────────────────────────────────────────────────────
// PROV paga 25% más todas las semanas (diez), pero le falta precio a 300 de sus 400 bultos.
function conProvisorio(sinPrecio = 300) {
  const f = mercado();
  for (let w = 0; w < 10; w++) f.push(R({ cliente: 'PROV', fecha: lunes(w), producto: 'P2', cantidad: 10, precio: 125 + (w % 2) * 4, remito: 'pv' + w }));
  if (sinPrecio) f.push(R({ cliente: 'PROV', fecha: lunes(4), producto: 'P2', cantidad: sinPrecio, precio: 0, total: 0, remito: 'pvsin' }));
  return f;
}

test('provisorio: si le falta precio a más de la mitad de lo que llevó, va hueco y sin veredicto aunque caiga afuera', () => {
  const sano = por(correr(conProvisorio(0))).PROV;
  assert.equal(sano.veredicto, 'mas', 'con todo liquidado, paga más de verdad');
  const d = correr(conProvisorio());
  const p = por(d).PROV;
  cerca(p.indice, sano.indice, 1e-9);          // lo sin precio no mueve el índice…
  assert.equal(p.q, sano.q + 300);              // …y sí el volumen
  assert.equal(p.provisorio, true);
  assert.ok(p.indice > p.lim95.hi, 'cae afuera del embudo');
  assert.equal(p.veredicto, 'provisorio');
  assert.equal(d.resumen.provisorio, 1);
  assert.equal(d.resumen.mas.n, 0, 'no se cuenta entre los que pagan más de verdad');
  const r = dibujar(d);
  assert.equal(puntosDelSvg(r.svg).PROV.fill, '#fff', 'va hueco');
  assert.ok(r.tabla.includes('Provisorio: falta precio en más de la mitad'));
  assert.ok(r.tabla.includes('75% de sus bultos todavía sin precio'));
  assert.match(r.svg, /⚠ Provisorio: 75% de sus bultos todavía no tiene precio/);
  assert.match(r.kpis[2].s, /1 provisorio, sin veredicto/);
  assert.ok(r.leyenda.some((l) => l.hueco && /provisorio/.test(l.t)));
  // En la tabla va después de los que tienen veredicto.
  assert.ok(r.tabla.indexOf('data-clave="PROV"') > r.tabla.indexOf('data-clave="CHICO"'));
});

test('un caso chico hecho a mano: tres clientes, un producto, cuatro semanas', () => {
  // X paga 110, 110, 121 y 99; Y siempre 100; Z 100, 100, 110 y 90 (10 bultos cada uno).
  // Contra los demás (el promedio de los otros dos, sin él):
  //   X: referencias 100, 100, 105, 95 → a precio de los demás 4.000; pagó 4.400 → 110,0 y $ 400 de más.
  //   Y: referencias 105, 105, 115,5, 94,5 → 4.200; pagó 4.000 → 95,24 (= 100/1,05), $ 200 de menos.
  //   Z: referencias 105, 105, 110,5, 99,5 → 4.200; pagó 4.000 → 95,24.
  // Base de X: 4.000² / (1.000² + 1.000² + 1.050² + 950²) = 16 / 4,005 = 3,995.
  const P = { X: [110, 110, 121, 99], Y: [100, 100, 100, 100], Z: [100, 100, 110, 90] };
  const f = [];
  for (const [c, ps] of Object.entries(P)) ps.forEach((p, w) => f.push(R({ cliente: c, fecha: lunes(w), precio: p, remito: c + w })));
  const d = correr(f);
  const p = por(d);
  cerca(p.X.indice, 110, 1e-9);
  cerca(p.X.brecha, 400, 1e-9);
  cerca(p.Y.indice, 100 / 1.05, 1e-9);
  cerca(p.Z.indice, 100 / 1.05, 1e-9);
  cerca(p.Y.brecha, -200, 1e-9);
  cerca(p.X.nef, 16 / 4.005, 1e-9);
  // La casualidad, a mano: cada salto ln(pagó/referencia) alrededor del nivel de su cliente,
  // pesado por lo que habría pagado a precio de los demás, juntando a los tres.
  const refs = { X: [100, 100, 105, 95], Y: [105, 105, 115.5, 94.5], Z: [105, 105, 110.5, 99.5] };
  let num = 0, den = 0;
  for (const c of 'XYZ') {
    const a = refs[c].map((x) => x * 10), x = P[c].map((v, w) => Math.log(v / refs[c][w]));
    const Aa = a.reduce((s, v) => s + v, 0), A2 = a.reduce((s, v) => s + v * v, 0);
    const m = a.reduce((s, v, k) => s + v * x[k], 0) / Aa;
    num += a.reduce((s, v, k) => s + v * (x[k] - m) ** 2, 0);
    den += Aa - A2 / Aa;
  }
  const sigma = Math.sqrt(num / den);
  cerca(d.sigma, sigma, 1e-12);
  cerca(sigma, 0.0575838, 1e-6);
  // Tres clientes: no alcanza para medir si las semanas se mueven juntas → sin ajustar.
  assert.equal(d.phiRuido, null);
  cerca(d.sigmaUsada, sigma, 1e-12);
  // El embudo de X: 100·exp(±1,96·σ/√3,995) = 94,5 a 105,8. X (110) cae afuera, y también del 99,8%.
  cerca(p.X.lim95.hi, 100 * Math.exp(1.96 * sigma / Math.sqrt(16 / 4.005)), 1e-9);
  cerca(p.X.lim95.hi, 105.81, 0.01);
  assert.equal(p.X.veredicto, 'mas');
  assert.equal(p.X.muyClaro, true);
  // Y y Z (95,24) quedan adentro por poco: su embudo baja hasta 94,5.
  assert.ok(p.Y.lim95.lo < p.Y.indice);
  assert.equal(p.Y.veredicto, 'adentro');
  assert.equal(p.Z.veredicto, 'adentro');
  assert.equal(d.resumen.mas.n, 1);
  cerca(d.resumen.mas.brecha, 400, 1e-9);
});

test('con la matriz: la misma casualidad; si alguno difiere, la nota dice cuántos y quiénes', () => {
  // Un mercado común: diez clientes, dos productos, ocho semanas, cada precio con su ruido de ±10%
  // (sorteado con semilla fija). Embudo y matriz coinciden en 9 de 10; el que no, B (103,5), está en
  // el borde del embudo (103,1).
  const f = [];
  const niveles = [['A', 0], ['B', 0], ['C', 0.15], ['D', -0.12], ['E', 0.02], ['F', 0.05], ['G', -0.03], ['H', 0], ['I', 0.01], ['J', -0.2]];
  for (let w = 0; w < 8; w++) for (const [k, nivel] of niveles) for (const pr of ['Q1', 'Q2']) {
    const ruido = (A.sorteador(A.hashTexto(k + w + pr))() - 0.5) * 0.2;
    f.push(R({ cliente: k, fecha: lunes(w), producto: pr, cantidad: 20, precio: 100 * Math.exp(nivel + ruido), remito: k + w + pr }));
  }
  const ctx = A.armarContexto(f, {});
  const d = EMBUDO.analizar(ctx, OP());
  const comp = A.comparables(ctx);
  const difieren = d.puntos.filter((p) => (p.veredicto === 'mas' || p.veredicto === 'menos') !== comp.get(p.clave).solido).map((p) => p.clave);
  assert.deepEqual(difieren, ['B']);
  assert.deepEqual(d.resumen.distintosMatriz.map((x) => x.clave), ['B']);
  // B cae afuera del 95% pero no del 99,8%: es de verdad, pero no «muy claro».
  const pb = por(d).B;
  assert.equal(pb.veredicto, 'mas');
  assert.ok(pb.indice > pb.lim95.hi && pb.indice < pb.lim998.hi);
  assert.equal(pb.muyClaro, false);
  for (const p of d.puntos) assert.equal(p.muyClaro, p.indice > p.lim998.hi || p.indice < p.lim998.lo, p.clave);
  cerca(pb.lim998.hi, 100 * Math.exp(A.zDe(0.998) * d.sigmaUsada / Math.sqrt(pb.nef)), 1e-9);
  assert.match(dibujar(d).tabla, /data-clave="B"[^]*?>Paga más, de verdad</);
  const nb = dibujar(d).notas.find((n) => n.startsWith('**No coincide con la matriz'));
  assert.equal(nb, '**No coincide con la matriz en 1 de 10 clientes** (B): ' + EM.notaMatriz('semana'));
  assert.match(EM.notaMatriz('semana'), /semana a semana/);
  assert.match(EM.notaMatriz('mes'), /mes a mes/);
  // Si coinciden en todos, no hace falta decirlo.
  const igual = { ...d, resumen: { ...d.resumen, distintosMatriz: [] } };
  assert.ok(!dibujar(igual).notas.some((n) => /matriz/.test(n)));
  // En el mercado de prueba los productos de cada semana se compensan justo: la matriz, que suma la
  // semana entera, ve poca casualidad y da firmes a M1…M4 y a CHICO; el embudo no. Se dice y se nombran.
  const dm = correr(mercado());
  const cm = A.comparables(A.armarContexto(mercado(), {}));
  const distintos = dm.puntos.filter((p) => (p.veredicto === 'mas' || p.veredicto === 'menos') !== cm.get(p.clave).solido).map((p) => p.clave).sort();
  assert.deepEqual(dm.resumen.distintosMatriz.map((x) => x.clave).sort(), distintos);
  assert.ok(distintos.length > 0);
  const nota = dibujar(dm).notas.find((n) => n.startsWith('**No coincide con la matriz'));
  assert.ok(nota.startsWith('**No coincide con la matriz en ' + distintos.length + ' de 6 clientes**'), nota);
  assert.ok(nota.includes(dm.resumen.distintosMatriz[0].nombre));
  // «Contra lo común» no se compara con la matriz (mide otra cosa).
  assert.deepEqual(correr(mercado(), {}, { ajuste: 'comun' }).resumen.distintosMatriz, []);
});

test('contra «sólo los elegidos»: el que no tiene con quién compararse lo dice con LA razón', () => {
  const f = mercado();
  // ELE (elegido) y NOELE (no elegido) son los únicos que llevan KIWI: contra todos se comparan;
  // contra los elegidos, ELE no tiene con quién, porque ningún OTRO ELEGIDO llevó kiwi.
  for (const w of [0, 1, 2]) {
    f.push(R({ cliente: 'ELE', familia: 'KIWI', producto: 'K', fecha: lunes(w), precio: 100, remito: 'e' + w }));
    f.push(R({ cliente: 'NOELE', familia: 'KIWI', producto: 'K', fecha: lunes(w), precio: 100, remito: 'n' + w }));
  }
  const seguidos = ['GRANDE', 'M1', 'ELE'];
  const todos = correr(f, { seguidos });
  assert.ok(por(todos).ELE, 'contra todos, ELE se compara');
  const eleg = correr(f, { base: 'elegidos', seguidos });
  const a = eleg.afuera.find((x) => x.clave === 'ELE');
  assert.equal(a.motivo, 'ningún otro elegido llevó lo mismo en el mismo momento');
  assert.ok(!eleg.afuera.some((x) => x.clave === 'NOELE'), 'el no elegido no va «afuera»: se cuenta en el aviso');
  assert.ok(dibujar(eleg).tabla.includes('No se puede comparar: ningún otro elegido llevó lo mismo'));
});

test('la tabla al ancho del panel: en angosto saca las columnas de apoyo y parte el nombre', () => {
  const malo = 'UN NOMBRE LARGUÍSIMO DE CLIENTE MAYORISTA DEL MERCADO CENTRAL <img src=x onerror=alert(1)> "&\'';
  const f = conProvisorio();
  for (const w of [1, 2, 3, 4]) f.push(R({ cliente: malo, clave: 'LARGO', fecha: lunes(w), producto: 'P3', precio: 104, remito: 'l' + w }));
  const ancha = CAT.correrHerramienta('embudo', f, {}, { ancho: 1400 }).tabla;
  const angosta = CAT.correrHerramienta('embudo', f, {}, { ancho: 360 }).tabla;
  const cab = (t) => [...t.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => m[1]);
  assert.deepEqual(cab(ancha), ['Cliente', 'Bultos', 'Índice', 'Base', 'Embudo 95%', 'Veredicto', 'De más / de menos']);
  assert.deepEqual(cab(angosta), ['Cliente', 'Índice', 'Embudo 95%', 'Veredicto', 'De más / de menos']);
  // Anchos en %, y los de la angosta suman menos de 100 (lo que sobra es del nombre).
  const anchos = (t) => [...t.matchAll(/<col style="width:([\d.]+)%">/g)].map((m) => Number(m[1]));
  assert.ok(anchos(angosta).reduce((s, v) => s + v, 0) < 100);
  assert.ok(!/<col style="width:\d+px/.test(ancha + angosta), 'nada de anchos en px');
  // El nombre parte renglón y lleva su globito, escapado.
  assert.match(angosta, /<td style="text-align:left;white-space:normal;overflow-wrap:anywhere" title="UN NOMBRE LARGUÍSIMO[^"]*&lt;img src=x onerror=alert\(1\)&gt; &quot;&amp;&#39;"><a class="cpr-at-cli" data-clave="LARGO">/);
  assert.ok(!angosta.includes('<img'));
  // En angosto el veredicto largo se abrevia, y el globito lo dice entero.
  assert.match(angosta, /title="Provisorio: falta precio en más de la mitad \(75% de sus bultos todavía sin precio\)">Provisorio</);
});

test('los nombres no se ponen arriba de una curva del embudo ni de un punto', () => {
  const f = conProvisorio();
  for (let k = 0; k < 12; k++) for (let w = 0; w < 3 + k; w++) {
    f.push(R({ cliente: 'CLIENTE NÚMERO ' + k, fecha: lunes(w), producto: 'P' + (1 + (k + w) % 4), cantidad: 10 + k, precio: 100 * Math.exp((k % 5 - 2) * 0.03 + (w % 2 ? 0.02 : -0.02)), remito: 'k' + k + w }));
  }
  const seguidos = Array.from({ length: 12 }, (_, k) => 'CLIENTE NÚMERO ' + k);
  const d = correr(f, { seguidos });
  const des = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  let puestos = 0;
  for (const W of [360, 720, 1400]) {
    const r = dibujar(d, W);
    const curvas = [...r.svg.matchAll(/<path class="cpr-emb-(?:95|998)" d="([^"]+)"/g)]
      .map((m) => m[1].split(/[ML]/).filter(Boolean).map((p) => p.split(',').map(Number)));
    const pts = Object.values(puntosDelSvg(r.svg));
    for (const m of r.svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="11"([^>]*) class="cpr-lbl-pt">([^<]*)<\/text>/g)) {
      puestos++;
      const x = Number(m[1]), y = Number(m[2]);
      const ancla = (/text-anchor="(\w+)"/.exec(m[3]) || [])[1] || 'start';
      const w = A.anchoTexto(des(m[4]), 11);
      const izq = ancla === 'start' ? x : ancla === 'end' ? x - w : x - w / 2;
      const caja = { x0: izq + 1, x1: izq + w - 1, y0: y - 9, y1: y + 1 };
      for (const c of curvas) for (let i = 1; i < c.length; i++) for (let t = 0; t <= 1; t += 0.1) {
        const px = c[i - 1][0] + (c[i][0] - c[i - 1][0]) * t, py = c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t;
        assert.ok(!(px > caja.x0 && px < caja.x1 && py > caja.y0 && py < caja.y1), W + ' px: una curva tacha «' + m[4] + '»');
      }
      for (const p of pts) assert.ok(!(p.cx > caja.x0 - 4 && p.cx < caja.x1 + 4 && p.cy > caja.y0 - 4 && p.cy < caja.y1 + 4), W + ' px: «' + m[4] + '» pisa un punto');
    }
  }
  assert.ok(puestos >= 6, 'algún nombre tiene que entrar (' + puestos + ')');
});

// ══ CON CLUSTERS (V1166) ═════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «AGRUPAR LOS CLIENTES EN DISTINTOS CLUSTERS... CADA CLIENTE PUEDE ESTAR EN
// MÁS DE UN CLUSTER... COMPARAR CLIENTES DENTRO DE UN CLUSTER O COMPARAR CLUSTERS ENTRE SÍ».
// A paga 120, B 100, C 80 y D 100: 10 bultos cada uno del P1, la misma semana.
const CUATRO = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }),
  R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
const conClusters = (clusters, opc = {}) => ({ unidad: 'clusters', clusters, ...opc });

test('con clusters, cada punto es un cluster contra los clientes de afuera', async () => {
  // Cluster 1 = «Súper» = {A, B}; C y D van a «Sin cluster».
  //   Súper: 2.200 por 20 bultos; los de afuera (C y D) pagan 1.800/20 = 90 → 2.200/1.800 = 122,2.
  //   Sin cluster: 1.800 contra 20 × 110 (A y B) = 2.200 → 81,8.
  // Un solo producto-semana cada uno: no hay con qué medir la casualidad (el dibujo, más abajo,
  // con más semanas).
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }];
  const d = correr(CUATRO, conClusters(clusters));
  const p = por(d);
  assert.deepEqual(Object.keys(p).sort(), ['cl:1', 'cl:sin']);
  assert.equal(p['cl:1'].nombre, 'Súper');
  assert.equal(p['cl:sin'].nombre, 'Sin cluster');
  cerca(p['cl:1'].indice, 2200 / 1800 * 100);
  cerca(p['cl:sin'].indice, 1800 / 2200 * 100);
  cerca(p['cl:1'].brecha, 400);
  assert.equal(p['cl:1'].veredicto, 'sinmedir');
  const r = dibujar(d);
  assert.match(r.tabla, />Cluster</);
  assert.match(r.tabla, /data-clave="cl:1">Súper</);
  // Por el catálogo: declara que sabe comparar clusters.
  assert.deepEqual(CAT.herramienta('embudo').unidades, ['clientes', 'clusters']);
  const res = CAT.correrHerramienta('embudo', CUATRO, { unidad: 'clusters' }, { clusters });
  assert.equal(res.sinClusters, undefined);
  assert.match(res.tabla, /data-clave="cl:sin">Sin cluster</);
});

test('dos clusters que comparten un cliente: ninguno se compara contra sí mismo y la plata del compartido se avisa', () => {
  // Cluster 1 = {A, B}, cluster 2 = {B, C}; D no está en ninguno.
  //   cl:1 → los de afuera, C y D: 90 → 122,2 (con B adentro de «los demás» serían 93,3 y 117,9).
  //   cl:2 → B + C = 1.800; los de afuera, A y D: 110 → 81,8.
  //   Sin cluster (D) → los de afuera, A, B y C: 100 → 100.
  const d = correr(CUATRO, conClusters([{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }]));
  const p = por(d);
  cerca(p['cl:1'].indice, 2200 / 1800 * 100);
  cerca(p['cl:2'].indice, 1800 / 2200 * 100);
  cerca(p['cl:sin'].indice, 100);
  // Cada renglón una vez: los bultos comparados de los tres suman los de sus clientes (B en los dos).
  assert.deepEqual([p['cl:1'].qComp, p['cl:2'].qComp, p['cl:sin'].qComp], [20, 20, 10]);
  assert.equal(d.compartidos, 1);
  const r = dibujar(d);
  assert.ok(r.avisos.some((a) => a.startsWith('**1 cliente está** en más de un cluster: su plata cuenta en todos sus clusters')), r.avisos.join(' | '));
});

test('con clusters, la casualidad nunca es más chica que la de los clientes: el ajuste por semanas se mide también en ellos', () => {
  // Cluster 1 = {A1, A2}, cluster 2 = {B1, B2}, y C sin cluster: tres puntos, menos de los 5 que
  // hacen falta para medir el ajuste entre ellos. Pero son cinco clientes con seis semanas: entre
  // ellos sí se mide. Cada semana A1 paga 130 por los DOS productos y A2 90 (o al revés): sus
  // productos de una misma semana se mueven juntos, y eso abre el embudo.
  const f = [];
  for (let w = 0; w < 6; w++) {
    const s = w % 2 ? 1 : -1;
    for (const pr of ['P1', 'P2']) {
      f.push(R({ cliente: 'A1', fecha: lunes(w), producto: pr, precio: 110 + 20 * s, remito: 'a1' + w }));
      f.push(R({ cliente: 'A2', fecha: lunes(w), producto: pr, precio: 110 - 20 * s, remito: 'a2' + w }));
      f.push(R({ cliente: 'B1', fecha: lunes(w), producto: pr, precio: 100 + 20 * s, remito: 'b1' + w }));
      f.push(R({ cliente: 'B2', fecha: lunes(w), producto: pr, precio: 100 - 20 * s, remito: 'b2' + w }));
      f.push(R({ cliente: 'C', fecha: lunes(w), producto: pr, precio: 100, remito: 'c' + w }));
    }
  }
  const ctx = A.armarContexto(f, conClusters([{ id: 1, nombre: 'Uno', claves: ['A1', 'A2'] }, { id: 2, nombre: 'Dos', claves: ['B1', 'B2'] }]));
  const d = EMBUDO.analizar(ctx, OP());
  assert.equal(d.puntos.length, 3);
  // La casualidad es la de la base, que ya trae el piso de los clientes.
  const disp = A.comparables(ctx).dispersion;
  assert.equal(d.sigma, disp.celdas);
  assert.ok(disp.deClientes.celdas >= disp.deUnidades.celdas);
  // El ajuste: entre los 3 clusters no se puede medir; entre los 5 clientes, sí.
  const grupos = (m) => [...m.values()].map((o) => o.celdas);
  assert.equal(EM.phiRuido(grupos(A.comparables(ctx)), d.sigma).phi, null);
  const deClientes = EM.phiRuido(grupos(A.comparables(ctx.comoClientes())), d.sigma);
  assert.ok(deClientes.phi > 1);
  assert.equal(d.phiRuido, deClientes.phi);
  // Y los grados de libertad con que se midió, los mayores de los dos.
  const valid = (m) => grupos(m).map((cs) => cs.filter((c) => c.precio > 0 && c.ref > 0 && c.aRef > 0));
  const glU = EM.gradosDe(valid(A.comparables(ctx))), glK = EM.gradosDe(valid(A.comparables(ctx.comoClientes())));
  assert.ok(glK > glU);
  cerca(d.gl, glK);
  cerca(d.sigmaUsada, d.sigma * Math.sqrt(deClientes.phi));
  assert.ok(d.puntos.every((p) => p.veredicto === 'adentro'), 'con la casualidad de los clientes, ninguna diferencia es firme');
  // El dibujo: un punto por cluster, y el globito dice de cuántos clientes es (A1 y A2: 12
  // renglones de 10 bultos cada uno = 240).
  const r = dibujar(d);
  assert.ok(r.svg.includes('Embudo de confianza de 3 clusters'));
  assert.match(r.svg, /data-tip="Uno&#10;Cluster de 2 clientes con remitos&#10;240 bultos remitidos/);
  assert.ok(r.svg.includes('data-clave="cl:1"') && r.svg.includes('data-clave="cl:sin"'), 'un clic abre la ficha del cluster');
  assert.equal(r.kpis[2].v, '3 clusters');
});

test('«Sólo los del cluster X»: sus clientes se comparan entre ellos, y los de afuera no entran en la cuenta', () => {
  // Cluster 1 = «Súper» = {A, B, C}; base 'c:1' (comparando clientes).
  //   A: los otros del cluster, B y C → 90 → 133,3.   B: A y C → 100 → 100.
  //   C: A y B → 110 → 72,7.   D no se mide.
  const clusters = [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }];
  const d = correr(CUATRO, { base: 'c:1', clusters });
  const p = por(d);
  assert.deepEqual(Object.keys(p).sort(), ['A', 'B', 'C']);
  cerca(p.A.indice, 1200 / 900 * 100);
  cerca(p.B.indice, 100);
  cerca(p.C.indice, 800 / 1100 * 100);
  assert.equal(d.noElegidos, 1);
  assert.ok(!d.afuera.some((a) => a.clave === 'D'));
  assert.ok(dibujar(d).avisos.includes('Se comparan sólo entre los del cluster «Súper»; el otro cliente no entra. Para verlos a todos, elegí «Contra: todos los demás clientes».'));
  // El que no tiene con quién adentro del cluster: el motivo dice LA razón.
  const f = CUATRO.concat(R({ cliente: 'E', producto: 'OTRO', precio: 50 }), R({ cliente: 'D', producto: 'OTRO', precio: 60 }));
  const d2 = correr(f, { base: 'c:1', clusters: [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'E'] }] });
  assert.equal(d2.afuera.find((a) => a.clave === 'E').motivo, 'ningún otro del cluster «Súper» llevó lo mismo en el mismo momento');
  // Un cluster con un solo cliente con remitos: se dice.
  const d3 = correr(CUATRO, { base: 'c:2', clusters: [{ id: 2, nombre: 'Solo', claves: ['A', 'Z'] }] });
  assert.equal(dibujar(d3).vacio.texto, 'El cluster «Solo» necesita al menos dos clientes con remitos en lo que se está mirando para comparar a sus clientes entre ellos.');
});

test('sin clusters armados, o con uno solo que tiene a todos: se dice, y no se inventan números', () => {
  const r = CAT.correrHerramienta('embudo', CUATRO, { unidad: 'clusters' }, { clusters: [] });
  assert.equal(r.sinClusters, 'ninguno');
  assert.equal(r.vacio.titulo, 'Todavía no hay clusters');
  assert.ok(!r.svg && !r.tabla);
  const d = correr(CUATRO, conClusters([{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }]));
  assert.equal(d.puntos.length, 0);
  assert.equal(d.afuera[0].motivo, 'nadie de afuera del cluster llevó lo mismo en el mismo momento');
  const v = dibujar(d).vacio;
  assert.equal(v.titulo, 'No hay clusters para poner en el embudo');
  assert.match(v.texto, /^Para comparar clusters hacen falta al menos dos clusters con remitos/);
});
