// ══ COMPARADOR · ANÁLISIS DE CLIENTES: PARETO Y CLASIFICACIÓN ABC (V1165) ══════════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...».
//
// Lo que se clava acá, con números hechos a mano:
//   · las clases: A hasta el 80% (contando al que cruza), B hasta el 95%, C el resto; el que
//     empata queda arriba; y la A es lo que la matriz llama «grande» con «80% del volumen»;
//   · el volumen valorizado: cada bulto a lo de esa semana, con la consignación adentro y sin
//     que pagar más haga más grande;
//   · la escalera: cada barra arranca donde terminó la anterior y su largo es su parte;
//   · el color: el índice comparable contra los demás, hueco si no es sólido, gris sin precio;
//   · el cruce: tramos 97/103 (con el número como se muestra), y la clase entera contra las
//     otras dos (que NO es la suma de los índices de cada uno);
//   · «es como depender de N clientes» = 1 ÷ Σ s²;
//   · cada frase del «Cómo se lee», con su assert contra el código.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const M = await imp('src/servicios/sg_precios_h_pareto.js');
const PARETO = M.default;
const MZ = await imp('src/servicios/sg_precios_h_matriz.js');
const MATRIZ = MZ.default;

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
// n semanas seguidas (desde el lunes 7/9/2026) con lo mismo cada semana: [[cliente, bultos, precio], …].
function semanas(n, spec, extra = {}) {
  const f = [];
  for (let i = 0; i < n; i++) {
    const fe = new Date(Date.UTC(2026, 8, 8 + 7 * i)).toISOString().slice(0, 10);
    for (const [c, q, p] of spec) f.push(R({ cliente: c, fecha: fe, cantidad: q, precio: p, remito: c + i, ...extra }));
  }
  return f;
}
function correr(filas, opc = {}, op = {}, ancho = 1000) {
  const ctx = A.armarContexto(filas, opc);
  const d = PARETO.analizar(ctx, op);
  return { ctx, d, r: PARETO.dibujar(d, { ancho, op, ctx }) };
}
const cli = (d, k) => d.clientes.find((c) => c.clave === k);
// La barra DIBUJADA de un cliente: el <g> con su data-clave que lleva un <path>.
function barra(svg, clave) {
  const re = new RegExp('<g class="cpr-m" data-tip="[^"]*" data-clave="' + A.esc(clave) + '"><path d="([^"]*)" fill="([^"]*)"(?: stroke="([^"]*)")?');
  const m = re.exec(svg);
  assert.ok(m, 'no está la barra de ' + clave);
  const izq = Number(/^M([\d.]+),/.exec(m[1])[1]);
  const der = Number(/Q([\d.]+),/.exec(m[1])[1]);
  return { izq, der, fill: m[2], stroke: m[3] || null, hueca: m[2] === '#fff' };
}

// La cartera de las cuentas: 5 clientes, 6 semanas iguales, un producto.
//   G1 50 · G2 25 · M 13 · P 8 · Q 4 bultos por semana (100). Los tres grandes pagan 90; P y Q, 100.
//   Partes: 50%, 25%, 13%, 8%, 4%. Sumado: 50, 75, 88, 96, 100.
//   A: G1, G2 y M (M cruza el 80%). B: P (cruza el 95%). C: Q.
const CART = [['G1', 50, 90], ['G2', 25, 90], ['M', 13, 90], ['P', 8, 100], ['Q', 4, 100]];
const F = semanas(6, CART);

// ── las clases ──────────────────────────────────────────────────────────────────────
test('cómo se lee 2: A hasta el 80% contando al que cruza la línea, B hasta el 95%, C el resto', () => {
  const { d } = correr(F, {}, { volumen: 'bultos' });
  assert.deepEqual(d.clientes.map((c) => c.clave + c.clase), ['G1A', 'G2A', 'MA', 'PB', 'QC']);
  assert.deepEqual(d.clientes.map((c) => Math.round(c.s * 100)), [50, 25, 13, 8, 4]);
  assert.deepEqual(d.clientes.map((c) => Math.round(c.S1 * 100)), [50, 75, 88, 96, 100]);
  assert.equal(d.clases.A.n, 3);
  cerca(d.clases.A.s, 0.88);
  cerca(d.clases.B.s, 0.08);
  assert.equal(M.CORTE_A, 0.8);
  assert.equal(M.CORTE_B, 0.95);
  // La frase, con los cortes del código: si cambia uno, cambia el texto o se pone rojo.
  assert.ok(PARETO.comoSeLee[1].startsWith('**A** son los que juntos llevan el ' + A.fmtPct(M.CORTE_A * 100) + ' del volumen, contando al que cruza la línea; **B**, los que siguen hasta el ' + A.fmtPct(M.CORTE_B * 100) + '; **C**, el resto.'));
  // Justo en la línea: el que llega exacto al 80% es A, y el siguiente ya no.
  const justo = correr(semanas(1, [['X', 60, 100], ['Y', 20, 100], ['Z', 15, 100], ['W', 5, 100]]), {}, { volumen: 'bultos' }).d;
  assert.deepEqual(justo.clientes.map((c) => c.clase), ['A', 'A', 'B', 'C']);
  // El que empata con el corte queda en la clase de arriba: son igual de grandes.
  assert.equal(M.claseDe(10, 10, 5), 'A');
  assert.equal(M.claseDe(5, 10, 5), 'B');
  assert.equal(M.claseDe(4.99, 10, 5), 'C');
  const emp = correr(semanas(1, [['X', 70, 100], ['Y', 15, 100], ['Z', 15, 100]]), {}, { volumen: 'bultos' }).d;
  assert.deepEqual(emp.clientes.map((c) => c.clase), ['A', 'A', 'A'], 'Y cruza el 80% y Z es igual de grande');
});

test('cómo se lee 2: los A son los mismos que la matriz llama «grandes» con «80% del volumen»', () => {
  const filas = [];
  // Una cartera despareja: 12 clientes, tamaños de 1 a 12 al cuadrado, tres semanas.
  for (let i = 1; i <= 12; i++) filas.push(...semanas(3, [['C' + i, i * i, 100 + (i % 3) * 5]]));
  for (const eje of ['valor', 'bultos']) {
    const ctx = A.armarContexto(filas);
    const d = PARETO.analizar(ctx, { volumen: eje });
    const m = MATRIZ.analizar(A.armarContexto(filas), { ejeX: eje, corte: 'pareto' });
    const grandes = m.puntos.filter((p) => p.cuadrante === 'cuidar' || p.cuadrante === 'negociar').map((p) => p.clave).sort();
    const As = d.clientes.filter((c) => c.clase === 'A').map((c) => c.clave).sort();
    assert.deepEqual(As, grandes);
    assert.equal(d.cortes.A, m.corteX);
    assert.ok(As.length > 1 && As.length < 12);
  }
  assert.match(PARETO.comoSeLee[1], /Los A son los mismos que la matriz llama «grandes» con «80% del volumen»\./);
  assert.equal(M.CORTE_A, MZ.PARETO);
});

// ── el volumen ──────────────────────────────────────────────────────────────────────
test('cómo se lee 3: el valorizado pone cada bulto a lo que valía esa semana; la consignación cuenta y pagar más no agranda', () => {
  // X paga 120, Y paga 80, Z se llevó lo mismo en consignación (sin precio). Esa semana se pagó 100.
  const f = [R({ cliente: 'X', precio: 120 }), R({ cliente: 'Y', precio: 80 }), R({ cliente: 'Z', precio: 0, total: 0 })];
  const { d, r } = correr(f);
  assert.equal(d.eje, 'valor');
  for (const k of ['X', 'Y', 'Z']) cerca(cli(d, k).x, 1000);
  // La semana manda: el mismo producto en otra semana vale lo de esa semana.
  const g = correr(f.concat([R({ cliente: 'X', fecha: '2026-11-10', precio: 300 }), R({ cliente: 'Z', fecha: '2026-11-11', precio: 0, total: 0 })])).d;
  cerca(cli(g, 'Z').x, 1000 + 3000);
  cerca(cli(g, 'X').x, 1000 + 3000);
  // Z no tiene precio: entra en el volumen y en las clases, y no se compara (gris).
  const z = cli(d, 'Z');
  assert.equal(z.estado, 'sin');
  assert.equal(z.motivo, 'todo sin precio todavía');
  const b = barra(r.svg, 'Z');
  assert.ok(b.hueca);
  assert.equal(b.stroke, A.COLOR.neutro);
  assert.ok(r.leyenda.some((l) => l.t === 'Gris: sin precio para comparar'));
  // Por defecto, valorizado; con kilos, los kilos del envase.
  assert.equal(PARETO.controles[0].def, 'valor');
  const kg = correr(f, {}, { volumen: 'kg' }).d;
  cerca(cli(kg, 'X').x, 50);
  assert.match(PARETO.comoSeLee[2], /El volumen \*\*valorizado\*\* pone cada bulto a lo que valía esa semana, tenga precio o no: la consignación cuenta y se pueden sumar familias\. No es la plata cobrada: pagar más no hace más grande a nadie\./);
});

test('sumar kilos o bultos de familias distintas se avisa; con valorizado no', () => {
  const f = [R({ cliente: 'X' }), R({ cliente: 'Y', familia: 'SANDIA', producto: 'GRANDE', envase: 'BIN', precio: 9000 })];
  assert.ok(correr(f, {}, { volumen: 'bultos' }).r.avisos.some((a) => a.includes('bultos de 2 familias distintas')));
  assert.ok(correr(f, {}, { volumen: 'kg' }).r.avisos.some((a) => a.includes('kilos de 2 familias distintas')));
  assert.ok(!correr(f).r.avisos.some((a) => a.includes('familias distintas')));
  // Con valorizado, el bin de sandía pesa lo que vale.
  const d = correr(f).d;
  assert.deepEqual(d.clientes.map((c) => c.clave), ['Y', 'X']);
});

// ── la escalera ─────────────────────────────────────────────────────────────────────
test('cómo se lee 1: cada barra es un cliente, del que más lleva al que menos, y arranca donde terminó la anterior', () => {
  const { d, r } = correr(F, {}, { volumen: 'bultos' }, 1000);
  const bs = d.clientes.map((c) => barra(r.svg, c.clave));
  for (let i = 1; i < bs.length; i++) cerca(bs[i].izq, bs[i - 1].der, 0.11);
  // El largo es su parte: el de G1 (50%) es el doble del de G2 (25%), y la última termina en el 100%.
  const L = bs.map((b) => b.der - b.izq);
  cerca(L[0] / L[1], 2, 0.01);
  cerca(L[0] / L[4], 50 / 4, 0.1);
  const total = bs[4].der - bs[0].izq;
  cerca(L[2] / total, 0.13, 0.002);
  // El orden: del más grande al más chico.
  assert.deepEqual(d.clientes.map((c) => c.puesto), [1, 2, 3, 4, 5]);
  // Las líneas del 80% y del 95%, con cuántos clientes hacen falta.
  assert.match(r.svg, />3 clientes = 80%</);
  assert.match(r.svg, />(4 clientes = )?95%</);
  // La frase dice lo que se acaba de medir.
  assert.match(PARETO.comoSeLee[0], /Cada barra es un cliente, del que más lleva al que menos\. \*\*El largo es su parte del volumen\*\* y arranca donde terminó la anterior: la escalera va sumando hasta el 100%\./);
});

test('con muchos clientes se dibujan los 25 más grandes y «los otros»; si los A son más, hasta 40', () => {
  const spec = [];
  for (let i = 1; i <= 60; i++) spec.push(['K' + String(i).padStart(2, '0'), 100 - i, 100]);
  const { d, r } = correr(semanas(1, spec), {}, { volumen: 'bultos' });
  const dib = (r.svg.match(/<g class="cpr-m" data-tip="[^"]*" data-clave="[^"]*"><path/g) || []).length;
  assert.ok(d.clases.A.n > 25, 'parejos: los A son ' + d.clases.A.n);
  assert.equal(dib, Math.min(d.clases.A.n, M.FILAS_MAX));
  assert.match(r.svg, />Los otros \d+/);
  // Todos están en la tabla, uno por uno.
  assert.equal((r.tabla.match(/<tr data-clave="K/g) || []).length, 60);
  const pocos = correr(semanas(1, spec.slice(0, 26).map(([k, q], i) => [k, i < 2 ? 1000 : q, 100])), {}, { volumen: 'bultos' });
  assert.equal((pocos.r.svg.match(/<g class="cpr-m" data-tip="[^"]*" data-clave="[^"]*"><path/g) || []).length, 26, '«los otros 1» no: se lo dibuja');
});

// ── el color ────────────────────────────────────────────────────────────────────────
test('cómo se lee 4: el color es el precio comparable contra los demás; rojo menos, verde azulado más, más intenso más lejos; hueca no decidir', () => {
  const { d, r } = correr(F, {}, { volumen: 'bultos' });
  // G1 paga 90; los demás le pagan (25·90 + 13·90 + 8·100 + 4·100) ÷ 50 = 92,4 → 97,40.
  cerca(cli(d, 'G1').o.indice, 90 / 92.4 * 100);
  // Q paga 100; los demás, (50·90 + 25·90 + 13·90 + 8·100) ÷ 96 = 90,83 → 110,09.
  cerca(cli(d, 'Q').o.indice, 100 / (8720 / 96) * 100);
  for (const k of ['G1', 'Q']) {
    const c = cli(d, k);
    assert.equal(c.solido, true, k + ' paga igual las 6 semanas');
    assert.equal(barra(r.svg, k).fill, A.colorDesvio(c.o.indice, 15));
  }
  assert.match(barra(r.svg, 'Q').fill, /^#[0-9a-f]{6}$/);
  // Q (110) es verde azulado y más intenso que G1 (97,4), que es rojo claro.
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [qr, qg] = rgb(barra(r.svg, 'Q').fill), [gr, gg] = rgb(barra(r.svg, 'G1').fill);
  assert.ok(qg > qr, 'Q verde');
  assert.ok(gr > gg, 'G1 rojo');
  assert.ok(255 * 3 - rgb(barra(r.svg, 'Q').fill).reduce((a, b) => a + b) > 255 * 3 - rgb(barra(r.svg, 'G1').fill).reduce((a, b) => a + b));
  // Una sola semana: no hay margen posible → hueca, con el color de su lado.
  const una = correr(semanas(1, CART), {}, { volumen: 'bultos' });
  const g1 = barra(una.r.svg, 'G1');
  assert.equal(cli(una.d, 'G1').solido, false);
  assert.ok(g1.hueca);
  assert.equal(g1.stroke, A.COLOR.menos);
  assert.equal(barra(una.r.svg, 'Q').stroke, A.COLOR.mas);
  assert.ok(una.r.leyenda.some((l) => l.hueco && l.t.startsWith('Hueca: no decidir')));
  assert.equal(M.SATURA, 15);
  assert.match(PARETO.comoSeLee[3], /rojo paga menos, verde azulado paga más, más intenso cuanto más lejos de 100\. \*\*Hueca\*\*: no decidir con él todavía; gris, sin precio para comparar\./);
});

// ── el cruce ────────────────────────────────────────────────────────────────────────
test('cómo se lee 5: los tramos son menos de 97, de 97 a 103 y más de 103, con el número como se muestra', () => {
  assert.equal(M.tramoDe(96.94), 'menos');
  assert.equal(M.tramoDe(96.96), 'igual', 'se ve «97,0»');
  assert.equal(M.tramoDe(100), 'igual');
  assert.equal(M.tramoDe(103.04), 'igual');
  assert.equal(M.tramoDe(103.06), 'mas');
  assert.equal(M.tramoDe(null), null);
  assert.deepEqual([M.TRAMO_TXT.menos.d, M.TRAMO_TXT.igual.d, M.TRAMO_TXT.mas.d], ['menos de 97', 'de 97 a 103', 'más de 103']);
  const { d, r } = correr(F, {}, { volumen: 'bultos' });
  // G1 97,4 · G2 98,25 · M 98,49 → parecido; P 110,6 y Q 110,1 → paga más.
  assert.deepEqual(d.clientes.map((c) => c.estado), ['igual', 'igual', 'igual', 'mas', 'mas']);
  assert.equal(d.cruce.A.igual.n, 3);
  assert.equal(d.cruce.B.mas.n, 1);
  assert.equal(d.cruce.C.mas.n, 1);
  // La plata del casillero es la suma de la de cada uno, contra los demás.
  cerca(d.cruce.A.igual.brecha, ['G1', 'G2', 'M'].reduce((s, k) => s + cli(d, k).o.brecha, 0));
  // Y el casillero lo dice con el verbo que corresponde: el de B que paga más es UNO, los tres A
  // parecidos son varios.
  const plata = [...r.svg.matchAll(/>((?:pagó|pagaron) [^<]*)</g)].map((m) => m[1]);
  assert.ok(plata.some((t) => /^pagó \$/.test(t)), 'un cliente solo: «pagó» · ' + plata.join(' | '));
  assert.ok(plata.some((t) => /^pagaron \$/.test(t)), 'tres clientes: «pagaron» · ' + plata.join(' | '));
  assert.match(r.tabla, /Paga menos \(menos de 97\)/);
  assert.match(r.svg, />de 97 a 103</);
  assert.ok(PARETO.comoSeLee[4].includes('**' + [M.TRAMO_TXT.menos.d, M.TRAMO_TXT.igual.d, M.TRAMO_TXT.mas.d].join(', ') + '**'));
});

test('cómo se lee 5: al costado, la clase entera contra las otras dos (no la suma de los índices de cada uno)', () => {
  const { d, r } = correr(F, {}, { volumen: 'bultos' });
  // Los A pagan 90 y los B y C, 100: la clase A contra las otras da 90, aunque cada A, contra
  // «los demás» (sobre todo otros A), dé entre 97 y 99.
  cerca(d.deClase.A.indice, 90);
  // B: 8 × 100 contra el precio de A y C juntos, (88 × 90 + 4 × 100) ÷ 92.
  cerca(d.deClase.B.indice, 800 / (8 * (8320 / 92)) * 100);
  cerca(d.deClase.C.indice, 400 / (4 * (8720 / 96)) * 100);
  cerca(d.deClase.A.brecha, 6 * (88 * 90 - 88 * 100));
  assert.equal(d.deClase.A.cs.length, 6);
  assert.ok(d.deClase.A.ic && d.deClase.A.ic.hi < 100, 'seis semanas iguales: firme');
  assert.equal(d.deClase.A.solido, true);
  assert.match(r.svg, /pagan 10,0% menos que B y C/);
  assert.match(PARETO.comoSeLee[4], /\*\*menos de 97, de 97 a 103, más de 103\*\*/);
  assert.match(PARETO.comoSeLee[4], /lo que pagaron los A contra lo que habrían pagado al precio de los B y los C/);
  const k = r.kpis.find((x) => x.t === 'Los A contra B y C');
  assert.equal(k.v, '-10,0%');
  assert.equal(k.tono, 'menos');
  // Contra «sólo los elegidos», la clase sólo cuenta a sus elegidos, de los dos lados.
  const e = correr(F, { base: 'elegidos', seguidos: ['G1', 'P'] }, { volumen: 'bultos' }).d;
  cerca(e.deClase.A.indice, 90);
  assert.equal(e.deClase.C.indice, null, 'Q no está elegido');
  assert.equal(cli(e, 'G2').estado, 'noEleg');
  // El margen es el de todas las herramientas: 95%.
  assert.equal(d.deClase.A.ic.nivel, A.NIVEL_MARGEN);
});

test('las notas del cruce: A que pagan menos (revisar descuentos), C que pagan menos y C que pagan más, sólo con los sólidos', () => {
  // Seis semanas. G paga 80 y es A; los C: Ch paga 120, Cl paga 80.
  const spec = [['G', 600, 80], ['H', 300, 100], ['B1', 50, 100], ['Ch', 30, 120], ['Cl', 20, 80]];
  const { d, r } = correr(semanas(6, spec), {}, { volumen: 'bultos' });
  assert.equal(cli(d, 'G').clase, 'A');
  assert.equal(cli(d, 'Ch').clase, 'C');
  assert.ok(r.notas.some((n) => n.startsWith('**A que pagan menos que los demás: revisar los descuentos.** G')));
  assert.ok(r.notas.some((n) => n.startsWith('**C que pagan más: hacerlos crecer.** Ch')));
  assert.ok(r.notas.some((n) => n.startsWith('**C que pagan menos: alinear el precio o dejarlos.** Cl')));
  // Con una sola semana nadie es sólido: no se nombra a nadie.
  const una = correr(semanas(1, spec), {}, { volumen: 'bultos' }).r;
  assert.ok(!una.notas.some((n) => n.includes('revisar los descuentos') || n.includes('hacerlos crecer')));
});

// ── cuánto depende de pocos ─────────────────────────────────────────────────────────
test('cómo se lee 6: «es como depender de N clientes» es 1 ÷ la suma de las partes al cuadrado; cuanto más chico, más depende de pocos', () => {
  const c = M.concentracion([50, 25, 13, 8, 4]);
  // 0,25 + 0,0625 + 0,0169 + 0,0064 + 0,0016 = 0,3374
  cerca(c.equivalentes, 1 / 0.3374);
  cerca(c.hhi, 3374);
  cerca(c.s1, 0.5);
  cerca(M.concentracion([1, 1, 1, 1, 1, 1, 1]).s5, 5 / 7);
  cerca(M.concentracion([10, 10, 10, 10]).equivalentes, 4);
  const { r } = correr(F, {}, { volumen: 'bultos' });
  assert.equal(r.kpis.find((k) => k.t === 'Es como depender de').v, '3 clientes');
  const parejo = correr(semanas(1, [['X', 10, 100], ['Y', 10, 100], ['Z', 10, 100], ['W', 10, 100]]), {}, { volumen: 'bultos' }).r;
  assert.equal(parejo.kpis.find((k) => k.t === 'Es como depender de').v, '4 clientes');
  // La respuesta de un vistazo: cuántos hacen el 80%.
  assert.equal(r.kpis[0].t, 'Hacen el 80% del volumen');
  assert.equal(r.kpis[0].v, '3 clientes');
  assert.match(PARETO.comoSeLee[5], /«Es como depender de N clientes»: esta cartera depende de pocos tanto como una de N clientes del mismo tamaño\. \*\*Cuanto más chico el número, más depende de pocos\.\*\*/);
});

// ── por familia, por semana ─────────────────────────────────────────────────────────
test('por familia: un cliente puede ser A en una fruta y C en otra, y la tabla de letras lo muestra', () => {
  const f = semanas(1, [['X', 90, 100], ['Y', 10, 100]])
    .concat(semanas(1, [['X', 1, 100], ['Y', 30, 100], ['Z', 30, 100]], { familia: 'UVA', producto: 'RED', envase: 'CAJA 8 KG' }));
  const { d, r } = correr(f, {}, { volumen: 'bultos' });
  assert.equal(d.dim, 'familia');
  const uva = d.grupos.find((g) => g.g === 'UVA');
  const dam = d.grupos.find((g) => g.g === 'DAMASCO');
  assert.equal(dam.letras.get('X'), 'A');
  assert.equal(uva.letras.get('X'), 'C');
  assert.equal(uva.letras.get('Y'), 'A');
  assert.match(r.tabla, /La letra de cada cliente en cada familia/);
  assert.ok(r.notas.some((n) => n.startsWith('**Cambia según la fruta:**')));
  // Con una familia elegida, por producto.
  assert.equal(correr(f, { familia: 'DAMASCO' }, { volumen: 'bultos' }).d.dim, 'producto');
});

test('el que empezó tarde: su volumen por semana, desde su primer remito, y se lo nombra si lleva como un A', () => {
  const f = semanas(10, [['V1', 50, 100], ['V2', 40, 100], ['V3', 10, 100]]);
  // N arranca en la novena semana y lleva 60 por semana: en el total es chico.
  f.push(...semanas(2, [['N', 60, 100]]).map((r) => ({ ...r, fecha: new Date(Date.parse(r.fecha) + 8 * 7 * 86400000).toISOString().slice(0, 10) })));
  const { d, r } = correr(f, {}, { volumen: 'bultos' });
  const n = cli(d, 'N');
  assert.equal(n.semanas, 2);
  cerca(n.porSemana, 60);
  assert.notEqual(n.clase, 'A');
  assert.deepEqual(d.tarde.map((c) => c.clave), ['N']);
  assert.ok(r.notas.some((x) => x.startsWith('**Empezaron más tarde y, por semana, llevan tanto como un A:** N')));
  assert.equal(M.semanasEntre('2026-09-07', '2026-09-14'), 2);
});

// ── el clic, el texto, los bordes ───────────────────────────────────────────────────
test('cómo se lee 7: mide tamaño, no ganancia; un clic en una barra, un punto o un nombre abre la ficha', () => {
  const { r } = correr(F, {}, { volumen: 'bultos' });
  assert.match(PARETO.comoSeLee[6], /Mide tamaño, no ganancia/);
  for (const k of ['G1', 'Q']) {
    assert.ok(r.svg.includes('data-clave="' + k + '"><path'), 'barra de ' + k);
    assert.ok(r.svg.includes('data-clave="' + k + '"><rect'), 'nombre de ' + k);
    assert.ok(r.svg.includes('data-clave="' + k + '"><circle'), 'punto de ' + k);
    assert.ok(r.tabla.includes('<a class="cpr-at-cli" data-clave="' + k + '"'), 'tabla de ' + k);
  }
});

test('contra «sólo los elegidos»: el volumen y las clases cuentan a todos, el precio sólo a los elegidos, y se avisa', () => {
  const { d, r } = correr(F, { base: 'elegidos', seguidos: ['G1', 'P'] }, { volumen: 'bultos' });
  assert.deepEqual(d.clientes.map((c) => c.clase), ['A', 'A', 'A', 'B', 'C']);
  cerca(cli(d, 'G1').o.indice, 90);
  assert.equal(d.noElegidos, 3);
  assert.ok(r.avisos.some((a) => a.includes('sólo entre los clientes elegidos') && a.includes('3 clientes no se comparan')));
  assert.ok(!r.tabla.includes('nadie más llevó lo mismo'), 'a los no elegidos no se les inventa un motivo');
  assert.match(r.tabla, /No elegido/);
  assert.ok(correr(F, { seguidos: ['ZZZ'] }).r.avisos.some((a) => a.startsWith('**ZZZ** (elegido) no tiene remitos')));
});

test('el momento cambia el precio, nunca el volumen ni las clases', () => {
  const base = correr(F, {}, { volumen: 'bultos' }).d;
  for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
    const d = correr(F, { momento }, { volumen: 'bultos' }).d;
    assert.deepEqual(d.clientes.map((c) => c.clave + c.clase + c.x), base.clientes.map((c) => c.clave + c.clase + c.x));
    assert.equal(d.momento, momento);
  }
  assert.deepEqual(PARETO.usa, ['momento', 'base']);
});

test('lo que trae el Excel se escribe como texto: nombres con < " & no se cuelan en el dibujo ni en la tabla', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const f = semanas(4, [['B', 30, 100]], { familia: 'F<b>', producto: '<i>P</i>' })
    .concat(semanas(4, [['x', 30, 120]], { familia: 'F<b>', producto: '<i>P</i>' }).map((r) => ({ ...r, cliente: malo, clave: 'MALO"<x>' })))
    .concat(semanas(1, [['B', 3, 100]], { familia: 'OTRA', producto: 'Q' }));
  for (const ancho of [360, 1400]) {
    const { r } = correr(f, { seguidos: ['MALO"<x>'] }, {}, ancho);
    for (const t of [r.svg, r.tabla]) {
      assert.ok(!t.includes('<img'), 'se coló una etiqueta');
      assert.ok(!t.includes('F<b>') && !t.includes('<i>P'), 'se coló el producto');
      assert.ok(!t.includes('data-clave="MALO"<'), 'se coló la clave');
    }
    assert.ok(r.svg.includes('&lt;img'));
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(r.svg.includes('data-clave="MALO&quot;&lt;x&gt;"'));
  }
});

test('casos borde: sin remitos, un solo cliente, todo sin precio, y valorizado sin ningún precio', () => {
  const nada = correr([]).r;
  assert.equal(nada.vacio.titulo, 'No hay remitos para mirar');
  assert.equal(nada.svg, '');
  const uno = correr(semanas(2, [['X', 10, 100]]));
  assert.equal(uno.d.clases.A.n, 1);
  assert.ok(uno.r.svg.startsWith('<svg'));
  assert.equal(uno.r.kpis[1].t, 'El más grande');
  assert.equal(uno.d.deClase.A.indice, null);
  const sinP = correr([R({ cliente: 'X', precio: 0, total: 0 }), R({ cliente: 'Y', precio: 0, total: 0 })]);
  assert.equal(sinP.r.vacio.titulo, 'No hay volumen para ordenar');
  assert.match(sinP.r.vacio.texto, /Bultos/);
  assert.match(sinP.r.tabla, /Sin medir: de lo que llevó no hay ningún precio/);
  // En bultos sí se ordenan, todos grises.
  const enB = correr([R({ cliente: 'X', precio: 0, total: 0 }), R({ cliente: 'Y', cantidad: 5, precio: 0, total: 0 })], {}, { volumen: 'bultos' });
  assert.deepEqual(enB.d.clientes.map((c) => c.estado), ['sin', 'sin']);
  assert.ok(enB.r.svg.startsWith('<svg'));
});

test('analizar es pura y repetible: el mismo dato da lo mismo, y no toca los renglones', () => {
  const ctx1 = A.armarContexto(F), ctx2 = A.armarContexto(F);
  const antes = JSON.stringify(ctx1.filas);
  const d1 = PARETO.analizar(ctx1, {});
  assert.equal(JSON.stringify(ctx1.filas), antes);
  const d2 = PARETO.analizar(ctx2, {});
  assert.deepEqual(d1, d2);
  assert.deepEqual(PARETO.dibujar(d1, { ancho: 900 }), PARETO.dibujar(d2, { ancho: 900 }));
});

test('el ancho: se dibuja al ancho recibido, entre 320 y 1.800, y nada se sale', () => {
  const spec = [];
  for (let i = 1; i <= 34; i++) spec.push([(i % 4 === 0 ? 'COMERCIALIZADORA DEL NORTE GRANDE S.A. ' : 'CLIENTE ') + i, Math.round(400 / i), 90 + (i % 5) * 5]);
  const filas = semanas(4, spec).concat(semanas(2, spec.slice(0, 6), { familia: 'FAMILIA DE NOMBRE MUY LARGO', producto: 'P', envase: 'BIN' }));
  for (const [pedido, W] of [[100, 320], [360, 360], [720, 720], [1099, 1099], [1100, 1100], [1400, 1400], [5000, 1800]]) {
    for (const opc of [{}, { base: 'elegidos', seguidos: ['CLIENTE 1', 'CLIENTE 30'] }]) {
      const { r } = correr(filas, opc, {}, pedido);
      assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '" viewBox="0 0 ' + W + ' ' + r.alto + '"'));
      for (const m of r.svg.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
        if (m[0].includes('transparent')) continue;
        assert.ok(Number(m[1]) >= -0.5 && Number(m[1]) + Number(m[3]) <= W + 0.5, 'un recuadro se sale a ' + W + ' px');
        assert.ok(Number(m[2]) + Number(m[4]) <= r.alto + 0.5, 'un recuadro se sale por abajo a ' + W + ' px');
      }
      for (const m of r.svg.matchAll(/<path d="M([\d.]+),[\d.]+H[\d.]+Q([\d.]+),/g)) {
        assert.ok(Number(m[1]) >= 0 && Number(m[2]) <= W, 'una barra se sale a ' + W + ' px');
      }
      let nTextos = 0;
      for (const m of r.svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
        const atr = (n) => (new RegExp('(?:^| )' + n + '="([^"]*)"').exec(m[1]) || [])[1];
        if (atr('transform')) continue;
        const x = Number(atr('x')), y = Number(atr('y')), ancla = atr('text-anchor') || 'start';
        const w = A.anchoTexto(m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), Number(atr('font-size')));
        const x0 = ancla === 'end' ? x - w : ancla === 'middle' ? x - w / 2 : x;
        assert.ok(x0 >= -0.5 && x0 + w <= W + 0.5, '«' + m[2] + '» se sale a ' + W + ' px');
        assert.ok(y > 0 && y <= r.alto, '«' + m[2] + '» se sale por arriba o por abajo a ' + W + ' px');
        nTextos++;
      }
      assert.ok(nTextos > 60, 'no se encontraron los textos');
    }
  }
});

test('los rótulos de las líneas: «N clientes = 80%» si entra, si no el porcentaje, y nunca se pisan', () => {
  const d = { clases: { A: { n: 7 }, B: { n: 17 } } };
  const ancho = M.rotulosCorte(d, 600, 900, 1100);
  assert.equal(ancho.a, '7 clientes = 80%');
  assert.deepEqual(ancho.b, { t: '24 clientes = 95%', ancla: 'start' });
  const medio = M.rotulosCorte(d, 600, 670, 720);
  assert.equal(medio.a, '7 clientes = 80%');
  assert.deepEqual(medio.b, { t: '95%', ancla: 'start' });
  // Sin lugar a la derecha, va entre las dos líneas sin pisar la del 80%.
  const justo = M.rotulosCorte(d, 600, 670, 700);
  assert.deepEqual(justo.b, { t: '95%', ancla: 'end' });
  assert.ok(670 - 4 - A.anchoTexto('95%', 11) >= 604);
  const angosto = M.rotulosCorte(d, 60, 70, 75);
  assert.equal(angosto.a, '80%');
  assert.equal(angosto.b.t, '');
});

test('el catálogo la tiene lista: sin «pendiente», en «cartera», con sus controles, y corre de punta a punta', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  const h = CAT.herramienta('pareto');
  assert.equal(h, PARETO);
  assert.ok(!('pendiente' in h));
  assert.equal(h.id, 'pareto');
  assert.equal(h.grupo, 'cartera');
  assert.equal(h.orden, 16);
  assert.equal(h.comoSeLee.length, 7);
  assert.deepEqual(CAT.opcionesDe(h, {}), { volumen: 'valor' });
  assert.deepEqual(CAT.opcionesDe(h, { volumen: 'kg' }), { volumen: 'kg' });
  assert.deepEqual(CAT.opcionesDe(h, { volumen: '<script>' }), { volumen: 'valor' });
  const r = CAT.correrHerramienta('pareto', F, { seguidos: ['G1'], volumen: 'bultos' }, { ancho: 700 });
  assert.equal(r.pendiente, false);
  assert.ok(r.svg.startsWith('<svg'));
  assert.equal(r.op.volumen, 'bultos');
  // Sin jerga en pantalla.
  const todo = JSON.stringify([h.comoSeLee, h.pregunta, r.kpis, r.notas, r.avisos, r.leyenda]) + r.svg + r.tabla;
  for (const j of ['HHI', 'Herfindahl', 'percentil', 'bootstrap', 'Paasche', 'outlier', 'celda', '90%', '9 de cada 10']) {
    assert.ok(!todo.includes(j), 'jerga en pantalla: ' + j);
  }
});

// ── cuentas a mano de la revisión (casos distintos de los de arriba) ────────────────────
// Caso 1: dos familias, una semana, consignación y un cliente con la mitad sin precio.
//   DAMASCO (caja 5 kg): X 10 a 100 + 10 sin precio · Y 20 a 130 · Z 30 sin precio.
//   UVA (caja 8 kg): X 5 a 400 · W 15 a 300.
//   Lo que valía esa semana: damasco (1.000 + 2.600) ÷ 30 = 120; uva (2.000 + 4.500) ÷ 20 = 325.
//   Valorizado: W 15·325 = 4.875 · X 20·120 + 5·325 = 4.025 · Z 30·120 = 3.600 · Y 20·120 = 2.400.
//   Total 14.900; sumado 32,7% · 59,7% · 83,9% (Z cruza el 80%) · 100% → A, A, A, B.
//   Índices: X (1.000 + 2.000) ÷ (10·130 + 5·300) = 107,14 · Y 2.600 ÷ (20·100) = 130 · W 4.500 ÷ (15·400) = 75.
//   La clase A contra la B: en el damasco, lo de X con precio (10 a 100) contra Y (130): 1.000 ÷ 1.300
//   = 76,92 (los 10 sin precio de X NO entran). La uva no tiene B: no cuenta. La B: 2.600 ÷ (20 × 100) = 130.
//   La A tiene 30 de 70 bultos con precio: provisoria.
const U8 = { familia: 'UVA', producto: 'RED', envase: 'CAJA 8 KG' };
const CASO1 = [R({ cliente: 'X', cantidad: 10, precio: 100 }), R({ cliente: 'X', cantidad: 10, precio: 0, total: 0, remito: 'R2' }),
  R({ cliente: 'Y', cantidad: 20, precio: 130 }), R({ cliente: 'Z', cantidad: 30, precio: 0, total: 0 }),
  R({ cliente: 'X', cantidad: 5, precio: 400, ...U8 }), R({ cliente: 'W', cantidad: 15, precio: 300, ...U8 })];

test('cuenta a mano 1: valorizado con consignación, índices y la clase contra la otra, sin lo que no tiene precio', () => {
  const { d } = correr(CASO1);
  assert.deepEqual(d.clientes.map((c) => c.clave + c.clase), ['WA', 'XA', 'ZA', 'YB']);
  for (const [k, x] of [['W', 4875], ['X', 4025], ['Z', 3600], ['Y', 2400]]) cerca(cli(d, k).x, x);
  cerca(d.tot, 14900);
  cerca(cli(d, 'Z').S1, (4875 + 4025 + 3600) / 14900);
  cerca(cli(d, 'X').o.indice, 3000 / 2800 * 100);
  cerca(cli(d, 'Y').o.indice, 130);
  cerca(cli(d, 'W').o.indice, 75);
  assert.equal(cli(d, 'Z').estado, 'sin');
  cerca(d.deClase.A.indice, 1000 / 1300 * 100);
  cerca(d.deClase.A.brecha, -300);
  cerca(d.deClase.B.indice, 130);
  cerca(d.deClase.B.brecha, 600);
  assert.equal(d.deClase.A.cs.length, 1, 'la uva no tiene B: no se compara');
  assert.equal(d.deClase.A.provisorio, true, '30 de 70 bultos con precio');
  assert.equal(d.deClase.B.provisorio, false);
  cerca(d.conc.hhi, 10000 * [4875, 4025, 3600, 2400].reduce((s, v) => s + (v / 14900) ** 2, 0));
  // En kilos: Z 150 · X 20·5 + 5·8 = 140 · W 120 · Y 100 (total 510): sumado 29,4 · 56,9 · 80,4 → A, A, A, B.
  const kg = correr(CASO1, {}, { volumen: 'kg' });
  assert.deepEqual(kg.d.clientes.map((c) => c.clave + c.x + c.clase), ['Z150A', 'X140A', 'W120A', 'Y100B']);
  assert.ok(kg.r.avisos.some((a) => a.includes('kilos de 2 familias distintas')));
});

// Caso 2: un producto, dos semanas, un precio raro, consignación y tres clases.
//   Semana 1 (3/11): G 100 a 100 · H 50 a 110 · I 20 a 120 · J 10 a 90 · K 5 a 100.
//   Semana 2 (10/11): G 100 a 100 · H 50 a 110 · I 20 sin precio y 5 a 1.000 (raro: la mediana es 105)
//   · J 10 a 95.
//   Bultos: G 200 · H 100 · I 45 · J 20 · K 5 (370): sumado 54,1 · 81,1 · 93,2 · 98,6 · 100 → A A B B C.
//   La clase A por semana: s1 contra B y C (2.400 + 900 + 500) ÷ 35 = 108,57 → 150 × 108,57 = 16.285,71;
//   s2 contra J (95) → 150 × 95 = 14.250. A = 31.000 ÷ 30.535,71 = 101,52.
//   En el mes, todo junto: contra (2.400 + 1.850 + 500) ÷ 45 = 105,56 → 31.000 ÷ 31.666,67 = 97,89.
//   Con «al menos 3 más», la semana 2 no cuenta para la A (sólo J): 15.500 ÷ 16.285,71 = 95,18.
const CASO2 = [['2026-11-03', [['G', 100, 100], ['H', 50, 110], ['I', 20, 120], ['J', 10, 90], ['K', 5, 100]]],
  ['2026-11-10', [['G', 100, 100], ['H', 50, 110], ['I', 20, 0], ['I', 5, 1000], ['J', 10, 95]]]]
  .flatMap(([fecha, xs]) => xs.map(([c, q, p], i) => R({ cliente: c, fecha, cantidad: q, precio: p, total: p * q, remito: c + fecha + i })));

test('cuenta a mano 2: el raro queda fuera del precio y dentro del volumen; la clase cambia con el momento', () => {
  const { ctx, d } = correr(CASO2, {}, { volumen: 'bultos' });
  assert.equal(ctx.raros.length, 1);
  assert.deepEqual(d.clientes.map((c) => c.clave + c.x + c.clase), ['G200A', 'H100A', 'I45B', 'J20B', 'K5C']);
  // G: s1 contra (19.300 − 10.000) ÷ 85; s2 contra (16.450 − 10.000) ÷ 60.
  cerca(cli(d, 'G').o.indice, 20000 / (100 * 9300 / 85 + 100 * 6450 / 60) * 100);
  // I: sólo la semana 1 (en la 2, lo suyo es sin precio o raro): 2.400 ÷ (20 × 16.900 ÷ 165).
  cerca(cli(d, 'I').o.indice, 2400 / (20 * 16900 / 165) * 100);
  cerca(d.deClase.A.indice, 31000 / (150 * 3800 / 35 + 150 * 95) * 100);
  cerca(d.deClase.B.indice, 4250 / (30 * 16000 / 155 + 10 * 15500 / 150) * 100);
  cerca(d.deClase.C.indice, 500 / (5 * 18800 / 180) * 100);
  // El mes: las clases y el volumen no se mueven; el precio sí.
  const mes = correr(CASO2, { momento: 'mes' }, { volumen: 'bultos' }).d;
  assert.deepEqual(mes.clientes.map((c) => c.clave + c.x + c.clase), d.clientes.map((c) => c.clave + c.x + c.clase));
  cerca(mes.deClase.A.indice, 31000 / (300 * 4750 / 45) * 100);
  cerca(cli(mes, 'G').o.indice, 20000 / (200 * 15750 / 145) * 100);
  // «Al menos 3 clientes más»: la semana 2 de la A no tiene contra quién.
  const tres = correr(CASO2, { minOtros: 3 }, { volumen: 'bultos' }).d;
  cerca(tres.deClase.A.indice, 15500 / (150 * 3800 / 35) * 100);
  assert.equal(tres.deClase.A.cs.length, 1);
  // Con «al menos 5», la C (K) nunca tuvo 5 de las otras clases al lado: se dice eso, no «nunca llevaron lo mismo».
  const cinco = correr(CASO2, { minOtros: 5 }, { volumen: 'bultos' });
  assert.equal(cinco.d.deClase.C.indice, null);
  assert.match(cinco.r.tabla, /nunca hubo 5 clientes de A y B con lo mismo la misma semana/);
  assert.ok(!cinco.r.tabla.includes('nunca llevaron lo mismo'));
});

test('cuenta a mano 2, contra «sólo los elegidos» con 3 y con 1: el precio entre ellos, el motivo verdadero, el resto en gris', () => {
  // Elegidos G, I y K. G: s1 contra I y K (2.900 ÷ 25 = 116), s2 nadie → 10.000 ÷ 11.600.
  const { d, r } = correr(CASO2, { base: 'elegidos', seguidos: ['G', 'I', 'K'] }, { volumen: 'bultos' });
  cerca(cli(d, 'G').o.indice, 10000 / 11600 * 100);
  cerca(cli(d, 'I').o.indice, 120);
  cerca(cli(d, 'K').o.indice, 500 / (5 * 12400 / 120) * 100);
  cerca(d.deClase.A.indice, 10000 / 11600 * 100);
  cerca(d.deClase.B.indice, 120);
  // K: 500 ÷ 516,67 = 96,8 → «paga menos» (menos de 97).
  assert.deepEqual(d.clientes.map((c) => c.estado), ['menos', 'noEleg', 'mas', 'noEleg', 'menos']);
  for (const k of ['H', 'J']) {
    const b = barra(r.svg, k);
    assert.ok(b.hueca && b.stroke === A.COLOR.neutro, k + ' no elegido: gris');
  }
  assert.ok(r.avisos.some((a) => a.includes('Los otros 2 clientes no se comparan (van en gris)')));
  assert.ok(r.leyenda.some((l) => l.t === 'Gris: no se compara (no elegido o sin precio)'));
  // Con uno solo elegido no hay contra quién: se dice ESO, no «nadie más llevó lo mismo».
  const uno = correr(CASO2, { base: 'elegidos', seguidos: ['G'] }, { volumen: 'bultos' });
  assert.equal(cli(uno.d, 'G').motivo, 'ningún otro elegido llevó lo mismo la misma semana');
  assert.ok(uno.r.tabla.includes('ningún otro elegido llevó lo mismo'));
  assert.ok(!uno.r.tabla.includes('nadie más llevó lo mismo'));
  assert.equal(uno.r.kpis[3].v, '—');
  assert.equal(uno.r.kpis[3].s, 'ningún elegido en las otras clases');
  assert.ok(uno.r.avisos.some((a) => a.includes('Los otros 4 clientes no se comparan')));
  const dos = correr(CASO2, { base: 'elegidos', seguidos: ['G', 'H', 'I', 'J'] }, { volumen: 'bultos' });
  assert.ok(dos.r.avisos.some((a) => a.includes('El otro cliente no se compara (va en gris).')));
});

test('por familia, cuenta a mano: la misma medida que el total (valorizado no es kilos) y el mismo corte del 80%', () => {
  // DAMASCO con dos productos: caja 5 kg a 100 y caja 2 kg a 400.
  //   X 50 de 5 kg · Y 10 de 2 kg · Z 10 de 5 kg · W 2 de 2 kg · V 1 de 5 kg.
  //   Valorizado: X 5.000 · Y 4.000 · Z 1.000 · W 800 · V 100 (10.900): sumado 45,9 · 82,6 · 91,7 · 99,1 · 100
  //     → A A B B C (la mitad de los clientes no: es el 80%).
  //   Kilos: X 250 · Z 50 · Y 20 · V 5 · W 4 (329): sumado 76,0 · 91,2 · 97,3 · 98,8 · 100 → A A B C C.
  const C2 = { producto: 'CAJA 2', envase: 'CAJA 2 KG' };
  const f = [R({ cliente: 'X', cantidad: 50 }), R({ cliente: 'Y', cantidad: 10, precio: 400, ...C2 }), R({ cliente: 'Z', cantidad: 10 }),
    R({ cliente: 'W', cantidad: 2, precio: 400, ...C2 }), R({ cliente: 'V', cantidad: 1 }), R({ cliente: 'X', cantidad: 3, ...U8 }), R({ cliente: 'Y', cantidad: 1, ...U8 })];
  const letras = (d) => ['X', 'Y', 'Z', 'W', 'V'].map((k) => k + d.grupos.find((g) => g.g === 'DAMASCO').letras.get(k)).join(' ');
  const v = correr(f).d;
  assert.equal(letras(v), 'XA YA ZB WB VC');
  const kg = correr(f, {}, { volumen: 'kg' }).d;
  assert.equal(letras(kg), 'XA YB ZA WC VC');
  const dam = v.grupos.find((g) => g.g === 'DAMASCO');
  cerca(dam.tot, 10900);
  assert.equal(dam.nA, 2);
  // Con una familia elegida, por producto, y el texto concuerda con «producto».
  // V es el único que lleva la caja de 1 kg: es A en ese producto y C en el total, y se lo nombra.
  const p = correr(f.concat([R({ cliente: 'V', producto: 'CAJA 1', envase: 'CAJA 1 KG', cantidad: 1, precio: 50 })]), { familia: 'DAMASCO' });
  assert.equal(p.d.dim, 'producto');
  assert.ok(p.r.notas.some((n) => n.includes('Son A en un producto sin ser A en el total: V (CAJA 1)')), JSON.stringify(p.r.notas));
  assert.match(p.r.tabla, /Por producto: cuántos hacen el 80% en cada uno/);
  assert.ok(!/en una producto|esta producto/.test(p.r.tabla + JSON.stringify(p.r.notas)));
});

test('la clase entera: el margen lleva el piso de la cartera (tres semanas parejas no alcanzan si los clientes saltan)', () => {
  // G paga 98 las tres semanas; B1 y B2 saltan 80/120/100 y 120/80/100: los dos juntos pagan 100
  // todas las semanas. La A contra las otras da 98 justo cada semana: sorteando sólo esas tres, el
  // margen sería 98 a 98 («firme»). Con el piso del vaivén de la cartera, no se puede decir todavía.
  const f = [];
  [[80, 120], [120, 80], [100, 100]].forEach(([p1, p2], i) => {
    const fecha = new Date(Date.UTC(2026, 10, 3 + 7 * i)).toISOString().slice(0, 10);
    f.push(R({ cliente: 'G', fecha, cantidad: 200, precio: 98, remito: 'G' + i }), R({ cliente: 'B1', fecha, cantidad: 10, precio: p1, remito: 'B' + i }),
      R({ cliente: 'B2', fecha, cantidad: 10, precio: p2, remito: 'C' + i }));
  });
  const { d } = correr(f, {}, { volumen: 'bultos' });
  // G 600 de 660 (90,9%); B1 cruza el 95% y B2 lleva lo mismo: los dos B.
  assert.deepEqual(d.clientes.map((c) => c.clase), ['A', 'B', 'B']);
  cerca(d.deClase.A.indice, 98);
  assert.ok(d.deClase.A.ic.lo < 100 && d.deClase.A.ic.hi > 100, 'margen ' + d.deClase.A.ic.lo + ' a ' + d.deClase.A.ic.hi);
  assert.equal(d.deClase.A.firme, false);
  assert.equal(d.deClase.A.solido, false);
});

test('los kilos que faltan y «los otros» del dibujo', () => {
  // La sandía en BIN no dice los kilos: no cuenta en el volumen y se avisa, con su parte.
  const f = [R({ cliente: 'X' }), R({ cliente: 'Y', familia: 'SANDIA', producto: 'GRANDE', envase: 'BIN', precio: 9000 })];
  assert.ok(correr(f, {}, { volumen: 'kg' }).r.avisos.some((a) => a.startsWith('**10 bultos** (50% de lo remitido) no tienen los kilos')));
  // «Los otros»: arranca donde terminó la última barra dibujada y llega al 100%.
  const spec = [];
  for (let i = 1; i <= 40; i++) spec.push(['K' + String(i).padStart(2, '0'), i <= 3 ? 1000 : 50 - i, 100]);
  const { d, r } = correr(semanas(1, spec), {}, { volumen: 'bultos' });
  const ultima = barra(r.svg, d.clientes[24].clave);
  const m = /<g class="cpr-m" data-tip="Los otros [^"]*"><path d="M([\d.]+),[\d.]+H([\d.]+)Q([\d.]+),/.exec(r.svg);
  assert.ok(m, 'no está la barra de los otros');
  cerca(Number(m[1]), ultima.der, 0.11);
  const fin = barra(r.svg, d.clientes[0].clave).izq + (ultima.der - barra(r.svg, d.clientes[0].clave).izq) / d.clientes[24].S1;
  cerca(Number(m[3]), fin, 0.3);
});

test('rápido: una temporada (14.000 renglones) en menos de 1 s', () => {
  const f = [];
  for (let s = 0; s < 30; s++) {
    const fecha = new Date(Date.UTC(2026, 6, 6 + 7 * s)).toISOString().slice(0, 10);
    for (let c = 0; c < 60; c++) for (let p = 0; p < 8; p++) {
      f.push(R({ cliente: 'C' + c, fecha, producto: 'P' + p, envase: 'CAJA ' + (p + 2) + ' KG', cantidad: 1 + ((c * 7 + p * 3 + s) % 11), precio: (c + p * 5 + s) % 9 === 0 ? 0 : 100 + ((c * 13 + p * 7 + s * 3) % 21), remito: 'R' + s + '-' + c }));
    }
  }
  assert.ok(f.length >= 14000);
  const t0 = performance.now();
  const ctx = A.armarContexto(f);
  const d = PARETO.analizar(ctx, {});
  PARETO.dibujar(d, { ancho: 1400 });
  const ms = performance.now() - t0;
  assert.ok(ms < 1000, ms + ' ms');
});

test('el porcentaje de cada barra va del lado donde no lo cruza la línea del 80% ni la del 95%', () => {
  assert.deepEqual(M.ladoRotulo(20, 100, 200, 0, 1000, [600, 700]), { lado: 'der', x: 204 });
  // A la derecha lo cruzaría la línea del 600: va a la izquierda, donde no hay nada.
  assert.deepEqual(M.ladoRotulo(20, 560, 590, 0, 1000, [600, 700]), { lado: 'izq', x: 556 });
  // Entre dos líneas que lo cruzan de los dos lados: del otro lado de la línea, el más cerca de la barra que entre.
  assert.deepEqual(M.ladoRotulo(20, 603, 606, 0, 1000, [590, 610]), { lado: 'der', x: 614 });
  assert.deepEqual(M.ladoRotulo(20, 603, 606, 0, 630, [590, 610]), { lado: 'izq', x: 586 });
  // Sin lugar a la derecha, a la izquierda; sin lugar en ninguno, adentro.
  assert.equal(M.ladoRotulo(20, 900, 990, 0, 1000, []).lado, 'izq');
  assert.equal(M.ladoRotulo(20, 10, 990, 0, 1000, []).lado, 'dentro');
  // En el dibujo, a 360, 720 y 1.400: ningún porcentaje queda cruzado por una línea.
  const spec = [];
  for (let i = 1; i <= 34; i++) spec.push(['CLIENTE ' + i, Math.round(400 / i), 100]);
  for (const ancho of [320, 360, 720, 1400]) {
    const { r } = correr(semanas(2, spec), {}, { volumen: 'bultos' }, ancho);
    const lineas = [...r.svg.matchAll(/<line x1="([\d.]+)" y1="24" x2="\1"/g)].map((m) => Number(m[1]));
    assert.equal(lineas.length, 2);
    let cruzados = 0, n = 0;
    for (const m of r.svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="10.5" fill="[^"]*"( text-anchor="end")?[^>]*>([\d,<> ]+%)<\/text>/g)) {
      const w = A.anchoTexto(m[3], 10.5), x = Number(m[1]);
      const x0 = m[2] ? x - w : x;
      n++;
      if (lineas.some((l) => l > x0 - 1 && l < x0 + w + 1)) cruzados++;
    }
    assert.ok(n >= 25, 'no se encontraron los porcentajes');
    assert.equal(cruzados, 0, cruzados + ' porcentajes cruzados por una línea a ' + ancho + ' px');
  }
});

test('el recuadro de la clase: lo que no se compara se dice entero o junto, nunca cortado con «…»', () => {
  // 30 clientes, uno solo elegido: en la B hay no elegidos y uno sin precio.
  const spec = [];
  for (let i = 1; i <= 30; i++) spec.push(['K' + String(i).padStart(2, '0'), Math.round(600 / i), i === 9 ? 0 : 100]);
  for (const ancho of [1100, 1400, 1800]) {
    const { d, r } = correr(semanas(2, spec), { base: 'elegidos', seguidos: ['K02'] }, { volumen: 'bultos' }, ancho);
    assert.ok(d.cruce.B.noEleg.n > 0 && d.cruce.B.sin.n + d.cruce.B.noEleg.n > 1);
    const txt = [...r.svg.matchAll(/<text [^>]*>([^<]*(?:no elegido|sin precio|sin comparar)[^<]*)<\/text>/g)].map((m) => m[1]);
    assert.ok(txt.length >= 3, 'están los textos');
    for (const t of txt) assert.ok(!t.endsWith('…'), '«' + t + '» cortado a ' + ancho);
  }
});

// ══ CON CLUSTERS (V1166) ════════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de un
// cluster o comparar clusters entre sí».
const CAT_ = () => imp('src/servicios/sg_precios_herramientas.js');
// Que nada se salga del dibujo, a cualquier ancho (la misma regla del test del ancho).
function nadaSeSale(r, W) {
  assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '"'));
  for (const m of r.svg.matchAll(/<rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)" height="([\d.]+)"/g)) {
    if (m[0].includes('transparent')) continue;
    assert.ok(Number(m[1]) >= -0.5 && Number(m[1]) + Number(m[3]) <= W + 0.5, 'un recuadro se sale a ' + W + ' px');
  }
  for (const m of r.svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    const atr = (n) => (new RegExp('(?:^| )' + n + '="([^"]*)"').exec(m[1]) || [])[1];
    if (atr('transform')) continue;
    const x = Number(atr('x')), ancla = atr('text-anchor') || 'start';
    const w = A.anchoTexto(m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), Number(atr('font-size')));
    const x0 = ancla === 'end' ? x - w : ancla === 'middle' ? x - w / 2 : x;
    assert.ok(x0 >= -0.5 && x0 + w <= W + 0.5, '«' + m[2] + '» se sale a ' + W + ' px');
  }
}

// La cartera de los clusters: 4 semanas iguales, un producto, bultos por semana:
//   A 50 a 90 · B 25 a 100 · C 15 a 110 · D 10 a 100.
const CL4 = semanas(4, [['A', 50, 90], ['B', 25, 100], ['C', 15, 110], ['D', 10, 100]]);

test('con clusters: cada barra es un cluster con lo de sus clientes, y su precio es contra los clientes de afuera', () => {
  // Cluster 1 «Grandes» = {A}; cluster 2 «Medianos» = {B, C}; D no está en ninguno («Sin cluster»).
  // Por semana: Grandes 50, Medianos 40, Sin cluster 10 (de 100): 50%, 40%, 10%; sumado 50, 90, 100.
  //   A: Grandes y Medianos (Medianos cruza el 80%); B: Sin cluster (cruza el 95%).
  // El precio de cada cluster, contra los clientes de AFUERA (por semana):
  //   Grandes: 4.500 contra 50 × (2.500 + 1.650 + 1.000) ÷ 50 = 50 × 103 = 5.150 → 87,38.
  //   Medianos: 4.150 contra 40 × (4.500 + 1.000) ÷ 60 = 3.666,67 → 113,18.
  //   Sin cluster: 1.000 contra 10 × (4.500 + 2.500 + 1.650) ÷ 90 = 961,11 → 104,05.
  // La clase A (A, B, C) contra la B (D): 8.650 contra 90 × 100 = 9.000 → 96,11.
  const cl = [{ id: 1, nombre: 'Grandes', claves: ['A'] }, { id: 2, nombre: 'Medianos', claves: ['B', 'C'] }];
  const { d, r } = correr(CL4, { unidad: 'clusters', clusters: cl }, { volumen: 'bultos' });
  assert.deepEqual(d.clientes.map((c) => c.clave + ' ' + c.clase), ['cl:1 A', 'cl:2 A', 'cl:sin B']);
  assert.deepEqual(d.clientes.map((c) => c.nombre), ['Grandes', 'Medianos', 'Sin cluster']);
  assert.deepEqual(d.clientes.map((c) => Math.round(c.s * 100)), [50, 40, 10]);
  cerca(cli(d, 'cl:1').o.indice, 4500 / 5150 * 100);
  cerca(cli(d, 'cl:2').o.indice, 4150 / (40 * 5500 / 60) * 100);
  cerca(cli(d, 'cl:sin').o.indice, 1000 / (10 * 8650 / 90) * 100);
  cerca(d.deClase.A.indice, 8650 / 9000 * 100);
  assert.equal(cli(d, 'cl:2').nClientes, 2);
  // Los textos hablan de clusters, y cada barra abre la ficha del cluster.
  assert.match(r.svg, /Pareto de 3 clusters: 2 hacen el 80% del volumen/);
  assert.match(r.svg, /data-clave="cl:2"/);
  assert.match(r.tabla, /<th[^>]*>Cluster<\/th>/);
  assert.match(r.tabla, /Total: 3 clusters/);
  assert.equal(r.kpis[0].v, '2 clusters');
  assert.ok(A.escTip('Cluster de 2 clientes con remitos').length && r.svg.includes(A.escTip('Medianos\nCluster de 2 clientes con remitos')), 'el globito dice cuántos clientes junta');
  assert.ok(!r.avisos.some((t) => /100% es lo de/.test(t)), 'con todos elegidos no queda nadie afuera');
  for (const W of [320, 360, 720, 1400, 1800]) nadaSeSale(correr(CL4, { unidad: 'clusters', clusters: cl }, { volumen: 'bultos' }, W).r, W);
  // Un cluster sin precio para comparar (E, todo en consignación) también dice cuántos clientes junta.
  const conE = CL4.concat(semanas(4, [['E', 5, 0]]).map((r) => ({ ...r, total: 0 })));
  const e = correr(conE, { unidad: 'clusters', clusters: cl.concat([{ id: 3, nombre: 'Consigna', claves: ['E'] }]) }, { volumen: 'bultos' });
  assert.equal(cli(e.d, 'cl:3').estado, 'sin');
  assert.ok(e.r.svg.includes(A.escTip('Consigna\nCluster de 1 cliente con remitos\n20 bultos remitidos (0 con precio)')));
  assert.ok(e.r.svg.includes(A.escTip('Sin precio comparable: todo sin precio todavía')));
});

test('con clusters que comparten un cliente: no se dibuja la escalera, se dice cuáles se pisan y cuántos clientes comparten', () => {
  // A paga 120, B 100, C 80 y D 100: 10 bultos cada uno, la misma semana. «Uno» = {A, B} y
  // «Dos» = {B, C}: comparten B. D, «Sin cluster».
  // Cada cluster por su lado, contra los 40 bultos de los clusters elegidos (cada cliente UNA vez,
  // no 20 + 20 + 10 = 50): Uno 20 → 50%, Dos 20 → 50%, Sin cluster 10 → 25%. Suman 125%: por eso no hay escalera.
  // Y ninguno se compara contra sí mismo (B no está en «los demás» de ninguno de los dos):
  //   Uno: 2.200 contra 20 × (800 + 1.000) ÷ 20 = 1.800 → 122,2 · Dos: 1.800 contra 20 × 110 = 2.200 → 81,8
  //   Sin cluster: 1.000 contra 10 × (1.200 + 1.000 + 800) ÷ 30 = 1.000 → 100.
  const F4 = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
  const cl = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const { d, r } = correr(F4, { unidad: 'clusters', clusters: cl }, { volumen: 'bultos' });
  assert.deepEqual(d.pisados.map((p) => [p.a, p.b, p.n]), [['cl:1', 'cl:2', 1]]);
  assert.equal(d.compartidos, 1);
  assert.ok(!r.svg, 'no hay escalera');
  assert.equal(r.vacio.titulo, 'Los clusters elegidos se pisan: no se puede leer como Pareto');
  assert.ok(r.vacio.texto.startsWith('«Uno» y «Dos» comparten 1 cliente. Un cliente que está en dos clusters sumaría dos veces y la escalera pasaría del 100%'));
  assert.equal(d.xElegidos, 40);
  // (Uno y Dos empatan: van por nombre.)
  assert.deepEqual(d.cada.map((c) => c.clave + ' ' + c.s), ['cl:2 0.5', 'cl:1 0.5', 'cl:sin 0.25']);
  const idx = Object.fromEntries(d.cada.map((c) => [c.clave, c.o.indice]));
  cerca(idx['cl:1'], 2200 / 1800 * 100);
  cerca(idx['cl:2'], 1800 / 2200 * 100);
  cerca(idx['cl:sin'], 100);
  assert.match(r.tabla, /Cada cluster por su lado \(no se suman\)/);
  assert.match(r.tabla, /data-clave="cl:1"/);
  assert.equal(r.kpis[0].v, '1');
  // Eligiendo arriba los que no se pisan, la escalera vuelve: el 100% es lo de los elegidos y se
  // dice quién queda afuera. Uno (A, B: 20) y Sin cluster (D: 10) = 30 → 66,7% y 33,3%. C queda
  // afuera: 10 de 40 bultos = 25%. Con «Contra: todos», el precio de Uno sigue siendo contra C y D.
  const e = correr(F4, { unidad: 'clusters', clusters: cl, clustersSel: ['1', 'sin'] }, { volumen: 'bultos' });
  assert.deepEqual(e.d.pisados, []);
  assert.deepEqual(e.d.clientes.map((c) => c.clave), ['cl:1', 'cl:sin']);
  cerca(e.d.clientes[0].s, 2 / 3);
  cerca(cli(e.d, 'cl:1').o.indice, 2200 / 1800 * 100);
  assert.ok(e.r.svg.startsWith('<svg'));
  assert.ok(e.r.avisos.includes('El 100% es lo de **los clusters elegidos**: 1 cliente (25% del volumen de lo que se está mirando) no está en ninguno y no entra en la escalera; en el precio sí cuentan, entre los de afuera de cada cluster.'));
  for (const W of [320, 1400]) assert.ok(correr(F4, { unidad: 'clusters', clusters: cl }, { volumen: 'bultos' }, W).r.tabla.includes('Uno'));
});

test('con «Sólo los del cluster X»: la escalera es la de sus clientes, el 100% es lo del cluster y cada uno se compara contra los otros del cluster', () => {
  // Cluster 1 «Uno» = {A, B, C}; D afuera. Por semana: A 50, B 25, C 15 = 90 → 55,6%, 27,8%, 16,7%;
  // sumado 55,6, 83,3 (B cruza el 80%), 100 (C cruza el 95%) → A, A, B. D no entra: 10 de 100 = 10%.
  // El precio, entre ellos (D no cuenta):
  //   A: 4.500 contra 50 × (2.500 + 1.650) ÷ 40 = 5.187,5 → 86,75
  //   B: 2.500 contra 25 × (4.500 + 1.650) ÷ 65 = 2.365,38 → 105,69
  //   C: 1.650 contra 15 × (4.500 + 2.500) ÷ 75 = 1.400 → 117,86
  const cl = [{ id: 1, nombre: 'Uno', claves: ['A', 'B', 'C'] }];
  const { d, r } = correr(CL4, { base: 'c:1', clusters: cl }, { volumen: 'bultos' });
  assert.deepEqual(d.clientes.map((c) => c.clave + ' ' + c.clase), ['A A', 'B A', 'C B']);
  cerca(d.tot, 360);
  cerca(cli(d, 'A').s, 200 / 360);
  cerca(cli(d, 'A').o.indice, 4500 / 5187.5 * 100);
  cerca(cli(d, 'B').o.indice, 2500 / (25 * 6150 / 65) * 100);
  cerca(cli(d, 'C').o.indice, 1650 / 1400 * 100);
  assert.ok(!d.clientes.some((c) => c.estado === 'noEleg'), 'D no está en gris: no está');
  assert.ok(r.avisos.includes('Se mira **sólo el cluster «Uno»**: el volumen, las clases y el precio son de sus 3 clientes, y cada uno se compara contra los otros del cluster. El otro cliente (10% del volumen de lo que se está mirando) no entra en ninguna cuenta.'));
  assert.match(r.svg, /Pareto de 3 clientes/);
  // El motivo verdadero de uno sin con quién: E lleva uva, y en el cluster nadie más (D sí, pero no cuenta).
  const conE = CL4.concat(semanas(4, [['E', 5, 100], ['D', 5, 100]], { familia: 'UVA', producto: 'RED', envase: 'CAJA 8 KG' }));
  const e = correr(conE, { base: 'c:1', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B', 'C', 'E'] }] }, { volumen: 'bultos' });
  assert.equal(cli(e.d, 'E').estado, 'sin');
  assert.equal(cli(e.d, 'E').motivo, 'ningún otro del cluster «Uno» llevó lo mismo la misma semana');
  // Con «sólo los elegidos» a mano, en cambio, sigue como siempre: D está, en gris.
  const m = correr(CL4, { base: 'elegidos', seguidos: ['A', 'B', 'C'] }, { volumen: 'bultos' });
  assert.equal(cli(m.d, 'D').estado, 'noEleg');
  cerca(cli(m.d, 'A').o.indice, cli(d, 'A').o.indice);
});

test('con clusters y ninguno armado, se dice que todavía no hay clusters; con clusters armados, la herramienta los sabe comparar', async () => {
  const CAT = await CAT_();
  const sin = CAT.correrHerramienta('pareto', CL4, { unidad: 'clusters', volumen: 'bultos' }, { ancho: 900, clusters: [] });
  assert.equal(sin.sinClusters, 'ninguno');
  assert.equal(sin.vacio.titulo, 'Todavía no hay clusters');
  assert.ok(!sin.svg);
  assert.deepEqual(PARETO.unidades, ['clientes', 'clusters']);
  assert.deepEqual(CAT.catalogo().herramientas.find((h) => h.id === 'pareto').unidades, ['clientes', 'clusters']);
  const con = CAT.correrHerramienta('pareto', CL4, { unidad: 'clusters', volumen: 'bultos' }, { ancho: 900, clusters: [{ id: 7, nombre: 'Súper', claves: ['A', 'B'] }] });
  assert.equal(con.sinClusters, undefined);
  assert.equal(con.unidad, 'clusters');
  assert.deepEqual(con.unidades.map((u) => u.clave + ' ' + u.clientes), ['cl:7 2', 'cl:sin 2']);
  assert.match(con.svg, /data-clave="cl:7"/);
});

// ── REVISIÓN ADVERSARIA DE CLUSTERS (V1166) ─────────────────────────────────────────
// Dos caminos de clusters que no tenían un test propio.
// 1) «Al menos N más» cuenta CLIENTES, no clusters. CL4 (por semana: A 50 a 90, B 25 a 100, C 15 a
//    110, D 10 a 100) con Big = {A, B} y Mid = {C}; D, «Sin cluster». Volumen: Big 75%, Mid 90%
//    (cruza el 80: A), Sin cluster 100% (cruza el 95: B). Con «al menos 3 más»:
//      · la clase B (D) contra la A: los de la A son 3 clientes (A, B, C) en 2 clusters → alcanza.
//        D paga 100 contra (4.500 + 2.500 + 1.650) ÷ 90 = 96,11 → 104,05. Contando clusters (2) no
//        alcanzaría.
//      · la clase A contra la B: un solo cliente (D) → no alcanza: sin índice.
// 2) Por familia, el renglón va a SU cluster: con DURAZNO (C 5 y D 20 por semana), en DAMASCO Big
//    lleva 300 de 400 bultos (75%) y en DURAZNO «Sin cluster» 80 de 100 (80%). Mid es A en DAMASCO
//    (cruza el 80) pero B en el total (Big 300, Sin cluster 120, Mid 80 de 500): «A en una familia
//    sin ser A en el total». Con sólo Big y Mid elegidos (Contra: todos), «Sin cluster» no entra en
//    la escalera de ninguna familia: DAMASCO 360 (Big 83,3%) y DURAZNO 20 (Mid, 100%).
test('con clusters, «al menos N más» cuenta clientes, y por familia cada renglón va a su cluster de la escalera', () => {
  const cl = [{ id: 1, nombre: 'Big', claves: ['A', 'B'] }, { id: 2, nombre: 'Mid', claves: ['C'] }];
  const { d } = correr(CL4, { unidad: 'clusters', clusters: cl, minOtros: 3 }, { volumen: 'bultos' });
  assert.deepEqual(d.clientes.map((c) => c.clave + ' ' + c.clase), ['cl:1 A', 'cl:2 A', 'cl:sin B']);
  cerca(d.deClase.B.indice, 1000 / (10 * 8650 / 90) * 100);
  assert.equal(d.deClase.A.indice, null);
  const F2 = CL4.concat(semanas(4, [['C', 5, 100], ['D', 20, 100]], { familia: 'DURAZNO', producto: 'X', envase: 'X' }));
  const g = correr(F2, { unidad: 'clusters', clusters: cl }, { volumen: 'bultos' }).d;
  assert.equal(g.dim, 'familia');
  const dam = g.grupos.find((x) => x.g === 'DAMASCO'), dur = g.grupos.find((x) => x.g === 'DURAZNO');
  assert.deepEqual([dam.tot, dam.n, dam.mayor.clave, dam.mayor.nombre], [400, 3, 'cl:1', 'Big']);
  cerca(dam.mayor.s, 0.75);
  assert.deepEqual([...dam.letras], [['cl:1', 'A'], ['cl:2', 'A'], ['cl:sin', 'B']]);
  assert.deepEqual(dam.nuevosA, ['cl:2']);
  assert.deepEqual([dur.tot, dur.n, dur.mayor.clave], [100, 2, 'cl:sin']);
  cerca(dur.mayor.s, 0.8);
  const e = correr(F2, { unidad: 'clusters', clusters: cl, clustersSel: ['1', '2'] }, { volumen: 'bultos' }).d;
  assert.deepEqual(e.grupos.map((x) => [x.g, x.tot, x.n, x.mayor.clave]), [['DAMASCO', 360, 2, 'cl:1'], ['DURAZNO', 20, 1, 'cl:2']]);
});

// «Sólo los del cluster X» con un cluster de UN cliente con remitos (Solo = {A, ZZZ}; ZZZ no vendió):
// no es «sus 1 cliente, y cada uno se compara contra los otros»: es su único cliente, sin con quién.
// Los de afuera: B, C y D, 50 de 100 bultos por semana = 50%.
test('«Sólo los del cluster X» con un solo cliente con remitos: se dice en singular y sin «cada uno contra los otros»', () => {
  const { d, r } = correr(CL4, { base: 'c:5', clusters: [{ id: 5, nombre: 'Solo', claves: ['A', 'ZZZ'] }] }, { volumen: 'bultos' });
  assert.deepEqual(d.clientes.map((c) => c.clave + ' ' + c.estado), ['A sin']);
  const av = r.avisos.find((a) => a.startsWith('Se mira **sólo el cluster «Solo»**'));
  assert.equal(av, 'Se mira **sólo el cluster «Solo»**: el volumen, las clases y el precio son de su único cliente con remitos, y no hay otro del cluster con quién comparar su precio. Los otros 3 clientes (50% del volumen de lo que se está mirando) no entran en ninguna cuenta.');
  assert.ok(r.avisos.includes('**1 cliente del cluster** no tiene remitos en lo que se está mirando: ZZZ.'));
});

// ══ CON CLUSTERS SACADOS ARRIBA (V1168) ═════════════════════════════════════════════
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Entran sólo
// los clusters elegidos: ahora se puede elegir uno solo, y que no tenga remitos en lo que se mira.
test('V1168: con clusters, si el único elegido no tiene remitos, el título va en singular y pide elegir otro', async () => {
  // CL4 (A, B, C y D, 4 semanas: 16 renglones) con Grandes = {A} y Medianos = {B, C}, más dos clusters
  // sin remitos en lo que se mira: Nuevo = {Z} y Otro = {Y}. Hay remitos, pero ninguno de los
  // elegidos: la escalera queda vacía y se dice de quién faltan.
  const cl = [{ id: 1, nombre: 'Grandes', claves: ['A'] }, { id: 2, nombre: 'Medianos', claves: ['B', 'C'] },
    { id: 3, nombre: 'Nuevo', claves: ['Z'] }, { id: 4, nombre: 'Otro', claves: ['Y'] }];
  const UNO = { titulo: 'El cluster elegido no tiene remitos',
    texto: 'Ninguno de los clientes del cluster elegido tiene remitos en lo que se está mirando. Elegí otro cluster arriba, o probá con otras fechas.' };
  const VARIOS = { titulo: 'Los clusters elegidos no tienen remitos',
    texto: 'Ninguno de los clientes de los clusters elegidos tiene remitos en lo que se está mirando. Elegí otros clusters arriba, o probá con otras fechas.' };
  // Hasta este arreglo decía siempre lo de VARIOS, en plural, también con uno solo elegido.
  for (const base of ['todos', 'elegidos']) {
    const uno = correr(CL4, { unidad: 'clusters', clusters: cl, clustersSel: ['3'], base }, { volumen: 'bultos' });
    assert.deepEqual([uno.d.nFilas, uno.d.nFilasTodo, uno.d.nElegidos], [0, 16, 1], base);
    assert.deepEqual(uno.r.vacio, UNO, base);
    assert.ok(!uno.r.svg, base);
    const dos = correr(CL4, { unidad: 'clusters', clusters: cl, clustersSel: ['3', '4'], base }, { volumen: 'bultos' });
    assert.deepEqual([dos.d.nFilas, dos.d.nFilasTodo, dos.d.nElegidos], [0, 16, 2], base);
    assert.deepEqual(dos.r.vacio, VARIOS, base);
  }
  // Por donde la corre la ruta, lo mismo.
  const CAT = await CAT_();
  const rr = CAT.correrHerramienta('pareto', CL4, { unidad: 'clusters', clustersSel: ['3'], volumen: 'bultos' }, { ancho: 900, clusters: cl });
  assert.deepEqual(rr.vacio, UNO);
});
