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
  const cel = (x, v) => ({ precio: 100 * Math.exp(x), ref: 100, aRef: 100, ventana: v });
  const a = [cel(0.1, 'w1'), cel(-0.1, 'w2'), cel(0.1, 'w3'), cel(-0.1, 'w4')];
  const b = [cel(0.3, 'w1'), cel(0.1, 'w2'), cel(0.3, 'w3'), cel(0.1, 'w4')];
  const s1 = EM.dispersionDentro([a]), s2 = EM.dispersionDentro([a, b]);
  cerca(s1.sigma, Math.sqrt(0.04 / 3));
  assert.equal(s1.gl, 3);
  cerca(s2.sigma, s1.sigma, 1e-12);
  assert.equal(s2.gl, 6);
  // Medida alrededor de 100 (como si todo fuera casualidad), la diferencia de B se mezclaría:
  const xs = [0.1, -0.1, 0.1, -0.1, 0.3, 0.1, 0.3, 0.1];
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  const total = Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
  assert.ok(total > s2.sigma * 1.2, 'alrededor de 100 daría ' + total + ' en vez de ' + s2.sigma);
  // Con una sola celda por cliente no hay con qué medir: no se inventa.
  assert.deepEqual(EM.dispersionDentro([[cel(0.1, 'w1')], [cel(0.2, 'w1')]]), { sigma: null, gl: 0 });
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
  cerca(dos.sigma, uno.sigma, 1e-9);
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
  assert.equal(EM.Z95, 1.96);
  assert.equal(EM.Z998, 3.09);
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
        out.push({ precio: 100 * Math.exp(x), ref: 100, aRef: 100, ventana: 'w' + w });
      }
    }
    return out;
  });
}

test('el ajuste: si los productos de una semana se mueven juntos, la casualidad es más grande y el embudo se abre', () => {
  const juntas = semanasDe(true), sueltas = semanasDe(false);
  const sJ = EM.dispersionDentro(juntas).sigma, sS = EM.dispersionDentro(sueltas).sigma;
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
  assert.equal(k['Pagan menos, de verdad'].s, 'pagaron ' + A.fmtPlataCorta(-d.resumen.menos.brecha) + ' menos que los demás por lo mismo');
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
  assert.ok(r.avisos.some((a) => a.includes('todo el período junto')));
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
  const r = CAT.correrHerramienta('embudo', f, { seguidos: ['MALO'] }, { ancho: 800 });
  for (const txt of [r.svg, r.tabla]) {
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
  const f = mercado();
  for (const w of [1, 2, 3]) f.push(R({ cliente: 'UN NOMBRE MUY LARGO DE CLIENTE MAYORISTA SRL', fecha: lunes(w), producto: 'P3', precio: 104, remito: 'l' + w }));
  const d = correr(f, { seguidos: ['UN NOMBRE MUY LARGO DE CLIENTE MAYORISTA SRL', 'GRANDE'] });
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

test('en pantalla, palabras de todos los días: nada de jerga de estadístico', () => {
  const r = dibujar(correr(mercado()));
  const rc = dibujar(correr(mercado(), {}, { ajuste: 'comun' }), 900, { ajuste: 'comun' });
  const textos = [EMBUDO.titulo, EMBUDO.corto, EMBUDO.pregunta, ...EMBUDO.comoSeLee, ...EMBUDO.controles.flatMap((k) => [k.t, ...k.opciones.map((o) => o.t)])];
  for (const x of [r, rc]) textos.push(x.svg, x.tabla, ...x.notas, ...x.avisos, ...x.kpis.flatMap((k) => [k.t, k.v, k.s]), ...x.leyenda.map((l) => l.t));
  for (const t of textos) assert.ok(!/bootstrap|leave-one-out|winsor|sobredispers|sigma|σ|φ|desv[ií]o est[aá]ndar|Kish/i.test(t), 'jerga en: ' + t.slice(0, 120));
});
