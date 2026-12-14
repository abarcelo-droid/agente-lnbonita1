// ══ COMPARADOR · ANÁLISIS DE CLIENTES: MAPA DE CALOR CLIENTE × PRODUCTO (V1165) ══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · cada casillero es el cociente de sumas del cliente EN ESA COLUMNA, contra los demás sin él,
//     el mismo producto en la misma semana (no un promedio de desvíos);
//   · adentro de una familia la mezcla no cuenta, y el grande no se esconde en el promedio;
//   · lo sin precio cuenta en el volumen y no en el precio, y «s/p», «·» y vacío no se confunden;
//   · poca base: gris en cursiva, sin color, y afuera del «del más bajo al más alto»;
//   · «Todo» es el número de la matriz, no el promedio de la fila;
//   · las filas y columnas que no entran se dicen, y la tabla tiene todo;
//   · cada frase del «Cómo se lee» que se puede chequear, con su assert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const M = await imp('src/servicios/sg_precios_h_calor.js');
const CALOR = M.default;
const MATRIZ = (await imp('src/servicios/sg_precios_h_matriz.js')).default;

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
  const d = CALOR.analizar(ctx, op);
  return { ctx, d, r: CALOR.dibujar(d, { ancho, op, ctx }) };
}
const cli = (d, k) => d.clientes.find((c) => c.clave === k);
const cas = (d, k, col) => cli(d, k).casilleros.get(col);
// El casillero DIBUJADO: se lo encuentra por su globito, que empieza con «cliente · columna».
function celdaSvg(svg, nombre, col) {
  const pre = 'data-tip="' + A.escTip(nombre + ' · ' + col) + '&#10;';
  const i = svg.indexOf(pre);
  assert.ok(i >= 0, 'no está dibujado el casillero ' + nombre + ' · ' + col);
  return svg.slice(svg.lastIndexOf('<g', i), svg.indexOf('</g>', i) + 4);
}
const fondo = (g) => (/<rect [^>]*fill="([^"]+)"/.exec(g) || [])[1];
const numero = (g) => (/<text [^>]*>([^<]*)<\/text>/.exec(g) || [])[1];

// Dos familias, tres clientes, la misma semana, 10 bultos cada uno.
//   DAMASCO: A 110, B 100, C 90   ·   MELON: A 80, B 100, C 100
const F1 = [
  R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
  R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 80 }),
  R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 100 }),
  R({ cliente: 'C', familia: 'MELON', producto: 'JAULA', precio: 100 }),
];

// ── el casillero ───────────────────────────────────────────────────────────────────
test('cómo se lee 1: cada casillero es lo que pagó por eso contra los demás SIN ÉL, el mismo producto la misma semana', () => {
  const { d, r } = correr(F1);
  assert.equal(d.modo, 'familias');
  assert.deepEqual(d.columnas.map((c) => c.key), ['DAMASCO', 'MELON']);
  // A en DAMASCO: pagó 1.100; a precio de los demás (B y C: 95) habría pagado 950.
  cerca(cas(d, 'A', 'DAMASCO').indice, 110 / 95 * 100);
  cerca(cas(d, 'A', 'DAMASCO').brecha, 150);
  cerca(cas(d, 'C', 'DAMASCO').indice, 90 / 105 * 100);
  cerca(cas(d, 'A', 'MELON').indice, 80);
  cerca(cas(d, 'B', 'MELON').indice, 100 / 90 * 100);
  // Y eso es lo que se dibuja: el número redondeado adentro.
  assert.equal(numero(celdaSvg(r.svg, 'A', 'DAMASCO')), '116');
  assert.equal(numero(celdaSvg(r.svg, 'A', 'MELON')), '80');
  assert.equal(numero(celdaSvg(r.svg, 'C', 'DAMASCO')), '86');
  // El globito: cliente · producto · índice (±%) · bultos comparables · semanas · plata.
  const tip = /data-tip="([^"]*)"/.exec(celdaSvg(r.svg, 'A', 'DAMASCO'))[1];
  assert.match(tip, /^A · DAMASCO&#10;Precio comparable: 115,8 \(\+15,8% contra los demás\)/);
  assert.match(tip, /Comparable: 10 bultos en 1 semana&#10;/);
  assert.match(tip, /Pagó de más: \$ 150/);
});

test('la semana cuenta: el que compró caro en julio no «paga más» que el que compró barato en diciembre', () => {
  const filas = [R({ cliente: 'A', fecha: '2026-07-07', precio: 300 }), R({ cliente: 'C', fecha: '2026-07-08', precio: 300 }),
    R({ cliente: 'B', fecha: '2026-12-01', precio: 100 }), R({ cliente: 'C', fecha: '2026-12-02', precio: 100 })];
  const { d } = correr(filas);
  cerca(cas(d, 'A', 'DAMASCO').indice, 100);
  cerca(cas(d, 'B', 'DAMASCO').indice, 100);
});

test('adentro de una familia la mezcla no cuenta: cada producto se compara contra el mismo producto', () => {
  // A paga 10% más por la caja de 10 y lo mismo por la de 5. La familia NO da el promedio de los dos
  // (105) sino el cociente de sumas: (4.400 + 1.000) / (4.000 + 1.000) = 108.
  const F2 = [R({ cliente: 'A', producto: 'CAJA 10', cantidad: 20, precio: 220 }), R({ cliente: 'B', producto: 'CAJA 10', cantidad: 20, precio: 200 }),
    R({ cliente: 'A', producto: 'CAJA 5', precio: 100 }), R({ cliente: 'B', producto: 'CAJA 5', precio: 100 })];
  const { d } = correr(F2);
  cerca(cas(d, 'A', 'DAMASCO').indice, 108);
  cerca(cas(d, 'B', 'DAMASCO').indice, 5000 / 5400 * 100);
  // El que lleva sólo la caja cara, al mismo precio que los demás, da 100: por bulto «paga» 200
  // contra 150 del otro, y no paga más.
  const sola = correr([R({ cliente: 'A', producto: 'CAJA 10', precio: 200 }), R({ cliente: 'B', producto: 'CAJA 10', precio: 200 }),
    R({ cliente: 'B', producto: 'CAJA 5', precio: 100 })]).d;
  cerca(cas(sola, 'A', 'DAMASCO').indice, 100);
});

test('el grande no se esconde: se lo compara contra los demás sin él', () => {
  const { d } = correr([R({ cliente: 'A', cantidad: 1000, precio: 90 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 100 })]);
  cerca(cas(d, 'A', 'DAMASCO').indice, 90);
});

test('cómo se lee 1: con familia elegida las columnas son sus productos; con producto elegido, sus semanas', () => {
  const F2 = [R({ cliente: 'A', producto: 'CAJA 10', cantidad: 20, precio: 220 }), R({ cliente: 'B', producto: 'CAJA 10', cantidad: 20, precio: 200 }),
    R({ cliente: 'A', producto: 'CAJA 5', precio: 100 }), R({ cliente: 'B', producto: 'CAJA 5', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 50 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 100 })];
  const p = correr(F2, { familia: 'DAMASCO' });
  assert.equal(p.d.modo, 'productos');
  assert.deepEqual(p.d.columnas.map((c) => c.key), ['CAJA 10', 'CAJA 5'], 'por volumen: 40 bultos y 20');
  cerca(cas(p.d, 'A', 'CAJA 10').indice, 110);
  cerca(cas(p.d, 'A', 'CAJA 5').indice, 100);
  assert.ok(celdaSvg(p.r.svg, 'A', 'DAMASCO · CAJA 10'));
  // Un producto elegido: las columnas son las semanas, en orden; A paga 110, 100 y 90.
  const sem = [];
  [['2026-11-03', 110], ['2026-11-10', 100], ['2026-11-17', 90]].forEach(([f, pa], i) => {
    sem.push(R({ cliente: 'A', fecha: f, precio: pa, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }));
  });
  const v = correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5' });
  assert.equal(v.d.modo, 'ventanas');
  assert.deepEqual(v.d.columnas.map((c) => c.key), ['2026-11-02', '2026-11-09', '2026-11-16'], 'cada semana por su lunes');
  assert.deepEqual(v.d.columnas.map((c) => c.t), ['sem. 2/11', 'sem. 9/11', 'sem. 16/11']);
  assert.deepEqual(v.d.columnas.map((c) => Math.round(cas(v.d, 'A', c.key).indice)), [110, 100, 90]);
  cerca(cli(v.d, 'A').indice, 100);
  assert.match(v.r.kpis[0].t, /semanas/);
  // Por mes, las columnas son los meses; con «todo el período» vuelve a ser un solo producto.
  assert.equal(correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5', momento: 'mes' }).d.columnas[0].t, 'noviembre 2026');
  assert.equal(correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5', momento: 'periodo' }).d.modo, 'productos');
});

// Un caso hecho a mano, distinto de los de arriba: el MISMO producto en dos envases de 10 kg
// escritos distinto («CAJA 10 KG» y «CAJA CARTON 10KG», la misma caja) y uno de 5 kg, dos semanas,
// y un cliente con casi todo sin precio.
//   semana 1, 10 kg:  A 10 a 200 · B 20 a 180 · C 30 sin precio
//   semana 1,  5 kg:  A 30 a 120 · B 10 a 100 · C 10 a 110
//   semana 2, 10 kg:  A 10 a 210 · B 10 a 190
// A: pagó 2.000 + 3.600 + 2.100 = 7.700; a precio de los demás 10×180 + 30×105 + 10×190 = 6.850 → 112,41
// B: 3.600 + 1.000 + 1.900 = 6.500 contra 20×200 + 10×117,5 + 10×210 = 7.275 → 89,35
// C: 1.100 contra 10×115 = 1.150 → 95,65, pero 30 de sus 40 bultos no tienen precio: provisorio.
const MANO = [
  R({ cliente: 'A', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 10 KG', cantidad: 10, precio: 200, fecha: '2026-11-03' }),
  R({ cliente: 'B', familia: 'DURAZNO', producto: 'P', envase: 'CAJA CARTON 10KG', cantidad: 20, precio: 180, fecha: '2026-11-04' }),
  R({ cliente: 'C', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 10 KG', cantidad: 30, precio: 0, total: 0, fecha: '2026-11-04' }),
  R({ cliente: 'A', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 5 KG', cantidad: 30, precio: 120, fecha: '2026-11-05' }),
  R({ cliente: 'B', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100, fecha: '2026-11-05' }),
  R({ cliente: 'C', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 5KG', cantidad: 10, precio: 110, fecha: '2026-11-06' }),
  R({ cliente: 'A', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 10 KG', cantidad: 10, precio: 210, fecha: '2026-11-10' }),
  R({ cliente: 'B', familia: 'DURAZNO', producto: 'P', envase: 'CAJA 10 KG', cantidad: 10, precio: 190, fecha: '2026-11-11' }),
];
test('hecho a mano: cada envase con su envase, cada semana con su semana, y el que casi no tiene precio va en gris', () => {
  for (const opc of [{}, { familia: 'DURAZNO' }]) {
    const { d, r } = correr(MANO, opc);
    const col = opc.familia ? 'P' : 'DURAZNO';
    cerca(cas(d, 'A', col).indice, 7700 / 6850 * 100);
    cerca(cas(d, 'A', col).brecha, 850);
    cerca(cas(d, 'B', col).indice, 6500 / 7275 * 100);
    cerca(cas(d, 'B', col).brecha, -775);
    cerca(cas(d, 'C', col).indice, 1100 / 1150 * 100);
    assert.equal(cas(d, 'A', col).qComp, 50);
    assert.equal(cas(d, 'B', col).qComp, 40);
    // Una sola columna: el casillero y «Todo» son el mismo número.
    cerca(cli(d, 'A').indice, cas(d, 'A', col).indice);
    assert.equal(numero(celdaSvg(r.svg, 'A', opc.familia ? 'DURAZNO · P' : 'DURAZNO')), '112');
    // C: 10 de 40 con precio (25%): provisorio, en gris y en cursiva, aunque tenga 10 bultos para comparar.
    assert.equal(cas(d, 'C', col).estado, 'poca');
    assert.equal(cas(d, 'C', col).duda, 'provisorio');
    const g = celdaSvg(r.svg, 'C', opc.familia ? 'DURAZNO · P' : 'DURAZNO');
    assert.equal(fondo(g), '#fff');
    assert.match(g, /font-style="italic"/);
    assert.match(g, /⚠ Provisorio: 75% de lo que llevó todavía no tiene precio/);
    assert.match(r.tabla, /title="Provisorio: 75% de lo que llevó todavía no tiene precio"><i/);
  }
  // Sin separar el envase, A en la semana 1 (40 bultos) se compararía contra (4.600 + 1.100) / 40 =
  // 142,5 por bulto y daría 7.700 / (5.700 + 1.900) = 101,3: casi «como los demás». El 112 sólo sale
  // comparando caja con caja.
  const sinEnvase = correr(MANO.map((x) => ({ ...x, envase: '' }))).d;
  cerca(cas(sinEnvase, 'A', 'DURAZNO').indice, 7700 / 7600 * 100);
});

test('el margen de cada casillero es el de la base: semanas enteras, piso de la cartera y 95%', () => {
  const sem = [];
  for (let i = 0; i < 6; i++) {
    const f = new Date(Date.UTC(2026, 8, 1 + 7 * i)).toISOString().slice(0, 10);
    // A paga 4% más TODAS las semanas: el sorteo solo no ve variación. En melón, D salta de 85 a 115:
    // esa es la casualidad de la cartera, y es el piso del margen de A.
    sem.push(R({ cliente: 'A', fecha: f, precio: 104, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }),
      R({ cliente: 'D', fecha: f, familia: 'MELON', producto: 'J', precio: [85, 115, 95, 110, 90, 105][i], remito: 'dm' + i }),
      R({ cliente: 'E', fecha: f, familia: 'MELON', producto: 'J', precio: 100, remito: 'em' + i }));
  }
  const { ctx, d, r } = correr(sem);
  const comp = A.comparables(ctx);
  const celdasA = comp.get('A').celdas.filter((c) => c.item === 'DAMASCO|CAJA 5');
  const esperado = A.margenIndice(celdasA, { semilla: A.hashTexto('A|DAMASCO'), sigma: comp.dispersion });
  const m = cas(d, 'A', 'DAMASCO');
  assert.deepEqual(m.ic, esperado);
  assert.equal(m.ic.nivel, A.NIVEL_MARGEN);
  assert.equal(A.NIVEL_MARGEN, 0.95);
  assert.equal(m.ic.porVentanas, true, 'sortea semanas enteras');
  // El piso de la cartera lo abre: sin él, sale más angosto.
  const sinPiso = A.margenIndice(celdasA, { semilla: A.hashTexto('A|DAMASCO') });
  assert.ok(m.ic.hi - m.ic.lo > sinPiso.hi - sinPiso.lo + 1e-9, 'el piso no se aplicó');
  // El globito lo dice con el nivel de la base, nunca «90%».
  const tip = /data-tip="([^"]*)"/.exec(celdaSvg(r.svg, 'A', 'DAMASCO'))[1];
  assert.ok(tip.includes('Margen de error (95%): entre ' + A.fmtIndice(m.ic.lo) + ' y ' + A.fmtIndice(m.ic.hi)));
  const todoTexto = r.svg + r.tabla + JSON.stringify([r.kpis, r.notas, r.avisos, CALOR.comoSeLee]);
  assert.ok(!/90%|9 de cada 10|90 %/.test(todoTexto), 'quedó un «90%»');
});

// Una temporada chica de mentira, repetible: 14 clientes, 3 familias, 10 semanas; cada cliente con su
// propio nivel de precio, ruido semana a semana y una parte en consignación sin precio.
function temporada() {
  const rnd = A.sorteador(20261212), out = [];
  const fams = [['DAMASCO', '10 KG CAJA', 'CAJA 10 KG', 30000], ['MELON', 'ROCIO DE MIEL', 'JAULA', 18000], ['DAMASCO', 'LNB 10 CUBETAS', 'CAJA 5 KG.', 45000], ['PALTA', 'HASS', 'CAJA 4 KG', 21000]];
  const nombres = ['ROMERO S.R.L.', 'AGRO JP S.A.S.', 'BENDITA TIERRA SRL'];
  for (let i = 0; i < 14; i++) {
    const k = nombres[i] || 'CLIENTE ' + (i + 1), prima = (rnd() - 0.5) * 0.3, cons = i % 4 === 0 ? 0.7 : 0.1, peso = 1 / (i + 1);
    for (let w = 0; w < 10; w++) {
      const f = new Date(Date.UTC(2026, 8, 7 + 7 * w + (i % 5))).toISOString().slice(0, 10);
      for (const [fam, prod, env, p0] of fams) {
        if (rnd() > Math.min(0.95, peso * 4)) continue;
        const q = 5 + Math.round(rnd() * 60 * peso + rnd() * 10);
        const precio = rnd() < cons ? 0 : Math.round(p0 * (1 - w * 0.03) * (1 + prima + (rnd() - 0.5) * 0.1));
        out.push(R({ cliente: k, fecha: f, familia: fam, producto: prod, envase: env, cantidad: q, precio, total: precio * q, remito: k + w + prod }));
      }
    }
  }
  return out;
}

test('«Todo» va en gris exactamente cuando la matriz lo dibuja hueco (poca base, provisorio o casualidad)', async () => {
  const filas = temporada();
  for (const opc of [{}, { familia: 'DAMASCO' }, { momento: 'mes' }]) {
    const ctx = A.armarContexto(filas, opc);
    const d = CALOR.analizar(ctx, { filas: 'todos' });
    const r = CALOR.dibujar(d, { ancho: 1400 });
    const mz = MATRIZ.analizar(A.armarContexto(filas, opc), {});
    let grises = 0;
    for (const p of mz.puntos) {
      const cl = cli(d, p.clave);
      cerca(cl.indice, p.indice);
      const g = celdaSvg(r.svg, cl.nombre, 'todo junto');
      assert.equal(/font-style="italic"/.test(g), !p.solido, cl.nombre + ': la matriz dice ' + (p.solido ? 'firme' : 'hueco'));
      if (!p.solido) grises++;
    }
    // Y los grises no cuentan en «del más bajo al más alto».
    assert.equal(d.todo.nConBase, mz.puntos.length - grises);
    if (!opc.familia) {
      assert.ok(grises > 0 && grises < mz.puntos.length, 'hacen falta firmes y huecos para que la prueba diga algo: ' + grises + '/' + mz.puntos.length);
      assert.ok(mz.puntos.some((p) => !p.pocaBase && !p.provisorio && !p.firme), 'falta uno que sea gris sólo por casualidad');
      assert.ok(mz.puntos.some((p) => !p.pocaBase && p.provisorio), 'falta uno provisorio con base');
    }
  }
  // Uno provisorio con base y firme igual va en gris: más de la mitad sin precio.
  const prov = [];
  ['2026-11-03', '2026-11-10', '2026-11-17'].forEach((f, i) => prov.push(R({ cliente: 'A', fecha: f, precio: 130, cantidad: 10, remito: 'a' + i }),
    R({ cliente: 'A', fecha: f, precio: 0, total: 0, cantidad: 20, remito: 'as' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i })));
  const p = correr(prov);
  assert.equal(cli(p.d, 'A').pocaBase, false);
  assert.equal(cli(p.d, 'A').provisorio, true);
  assert.match(celdaSvg(p.r.svg, 'A', 'todo junto'), /font-style="italic"/);
  assert.match(celdaSvg(p.r.svg, 'A', 'todo junto'), /⚠ Provisorio/);
});

test('el volumen que ordena filas y columnas es el valorizado: un bin de sandía no pesa como una caja de damasco', () => {
  // A: 100 bines de sandía a $ 10 ($ 1.000). C: 20 cajas de damasco a $ 1.000 ($ 20.000). Con sus pares.
  const filas = [R({ cliente: 'A', familia: 'SANDIA', producto: 'BIN', envase: 'BIN', cantidad: 100, precio: 10 }),
    R({ cliente: 'B', familia: 'SANDIA', producto: 'BIN', envase: 'BIN', cantidad: 10, precio: 10 }),
    R({ cliente: 'C', cantidad: 20, precio: 1000 }), R({ cliente: 'B', cantidad: 2, precio: 1000 })];
  const { d, r } = correr(filas, {}, { filas: '15' });
  assert.deepEqual(d.columnas.map((c) => c.key), ['DAMASCO', 'SANDIA'], 'damasco vale 22.000; sandía, 1.100');
  assert.deepEqual(d.clientes.map((c) => c.clave), ['C', 'B', 'A'], 'C vale 20.000, B 2.100, A 1.000');
  assert.deepEqual(r.datos.filas, ['C', 'B', 'A']);
  // La consignación pesa lo que vale: 50 cajas sin precio valen 50 × lo que se pagó esa semana.
  const con = correr(filas.concat([R({ cliente: 'D', cantidad: 50, precio: 0, total: 0 })])).d;
  assert.equal(con.clientes[0].clave, 'D');
  cerca(cli(con, 'D').vv, 50 * 1000);
  // En la tabla, los bultos de familias distintas sumados se dicen.
  assert.match(r.tabla, /title="Todo lo remitido, con precio o sin él \(bultos de familias distintas sumados/);
});

test('«sólo los elegidos»: los demás no se comparan, y se cuenta cuántos quedaron afuera (sin un motivo falso)', () => {
  const filas = F1.concat([R({ cliente: 'D', precio: 100 }), R({ cliente: 'E', familia: 'MELON', producto: 'JAULA', precio: 100 })]);
  const { r } = correr(filas, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.ok(r.avisos.includes('Comparando **sólo entre los elegidos**: 3 clientes que no están elegidos no se comparan ni se muestran acá.'));
  assert.ok(!/nadie más llevó/.test(r.tabla));
  const uno = correr(F1, { base: 'elegidos', seguidos: ['A', 'B', 'C'] }).r;
  assert.ok(!uno.avisos.some((a) => a.includes('sólo entre los elegidos')), 'no hay no elegidos: no se avisa');
  assert.ok(correr(F1, { base: 'elegidos', seguidos: ['A', 'B'] }).r.avisos.includes('Comparando **sólo entre los elegidos**: 1 cliente que no está elegido no se compara ni se muestra acá.'));
});

test('el momento: corre en día, semana, mes y período, y el aviso de mes/período lo pone el catálogo una sola vez', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
    const directo = correr(F1, { momento }).r;
    assert.ok(!directo.avisos.some((a) => /todo el período junto|el mismo mes/.test(a)), 'la herramienta no repite el aviso del catálogo');
    const r = CAT.correrHerramienta('calor', F1, { momento }, { ancho: 900 });
    assert.equal(r.momento, momento);
    const av = r.avisos.filter((a) => a === CAT.AVISO_MOMENTO[momento]);
    assert.equal(av.length, CAT.AVISO_MOMENTO[momento] ? 1 : 0);
    cerca(r.svg.length > 0 ? 1 : 0, 1);
  }
  assert.ok(!CALOR.avisaMomento);
});

test('la tabla usa la pieza de la base: anchos en %, «Bultos» se va en angosto, sin pie pegado a mano', () => {
  const ancha = correr(F1, {}, {}, 1000).r.tabla, angosta = correr(F1, {}, {}, 400).r.tabla;
  assert.ok(!/width:\d+px/.test(ancha + angosta), 'quedó un ancho en px');
  assert.match(ancha, /<col style="width:[\d.]+%">/);
  assert.ok(ancha.includes('>Bultos</th>') && ancha.includes('>De más / de menos</th>'));
  assert.ok(!angosta.includes('>Bultos</th>') && !angosta.includes('>De más / de menos</th>'));
  assert.equal((angosta.match(/<tr><td [^>]*>(Clientes medidos|Del más bajo al más alto)<\/td>/g) || []).length, 2);
  // El nombre largo parte renglón en vez de cortarse.
  assert.match(ancha, /<td style="text-align:left;white-space:normal;overflow-wrap:anywhere"[^>]*><a class="cpr-at-cli"/);
});

test('sin jerga en pantalla: nada de «celda», «IC», «percentil», «bootstrap», «outlier» ni «Paasche»', async () => {
  const filas = temporada();
  const JERGA = /celda|\bIC\b|percentil|bootstrap|outlier|paasche|leave-one-out/i;
  const visible = (t) => t.replace(/<[^>]+>/g, ' ') + ' ' + [...t.matchAll(/(?:data-tip|title)="([^"]*)"/g)].map((m) => m[1]).join(' ');
  for (const opc of [{}, { familia: 'DAMASCO' }, { familia: 'DAMASCO', producto: '10 KG CAJA' }, { base: 'elegidos', seguidos: ['ROMERO S.R.L.', 'AGRO JP S.A.S.'] }]) {
    const { r } = correr(filas, opc, {}, 900);
    const t = visible(r.svg) + visible(r.tabla) + JSON.stringify([r.kpis, r.notas, r.avisos, r.vacio]);
    assert.ok(!JERGA.test(t), 'jerga: ' + (JERGA.exec(t) || [])[0]);
  }
  const textos = JSON.stringify([CALOR.comoSeLee, CALOR.pregunta, CALOR.controles, CALOR.titulo]);
  assert.ok(!JERGA.test(textos));
});

// ── el color ───────────────────────────────────────────────────────────────────────
test('cómo se lee 2: verde azulado paga más, rojo paga menos, casi blanco igual; de 80 y de 120 no pasa', () => {
  // A paga 130 y B 100: A da 130 y B 100/130 = 76,9. Los dos pasan el tope de la escala.
  const { r } = correr([R({ cliente: 'A', precio: 130 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 102 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 101.8 })]);
  const caro = fondo(celdaSvg(r.svg, 'A', 'DAMASCO')), barato = fondo(celdaSvg(r.svg, 'B', 'DAMASCO'));
  assert.equal(caro, A.colorDesvio(130));
  assert.equal(caro, A.colorDesvio(120), 'de 120 para arriba, el mismo color');
  assert.equal(barato, A.colorDesvio(80), 'de 80 para abajo, el mismo color');
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  assert.ok(rgb(caro)[1] > rgb(caro)[0], 'paga más: verde azulado');
  assert.ok(rgb(barato)[0] > rgb(barato)[1], 'paga menos: rojo');
  // A 100,2 de los demás: casi blanco.
  assert.equal(fondo(celdaSvg(r.svg, 'A', 'MELON')), '#f4f4f4');
  // La leyenda es la misma escala: de 80 a 120, con sus tres nombres.
  for (const v of [80, 100, 120]) assert.ok(r.svg.includes('fill="' + A.colorDesvio(v) + '"'), 'falta el tramo ' + v);
  for (const t of ['paga menos', 'como los demás', 'paga más', '≤80', '≥120']) assert.ok(r.svg.includes('>' + t + '<'), 'falta ' + t);
});

test('el número se escribe en la tinta que más contraste da: oscuro sobre claro, blanco sobre lo muy intenso', () => {
  for (let v = 60; v <= 140; v += 0.5) {
    const f = A.colorDesvio(v);
    assert.equal(M.tintaSobre(f), A.COLOR.tinta, 'con la escala de la base gana siempre la tinta (' + v + ')');
    assert.ok(M.contraste(f, M.tintaSobre(f)) >= 4.5, 'contraste corto en ' + v);
  }
  assert.equal(M.tintaSobre('#0e3d7e'), '#ffffff');
  const { r } = correr(F1);
  assert.match(celdaSvg(r.svg, 'A', 'DAMASCO'), new RegExp('<text [^>]*fill="' + A.COLOR.tinta + '"'));
});

// ── lo que no tiene número ─────────────────────────────────────────────────────────
test('cómo se lee 3: «s/p» es todo sin precio, «·» es nadie con quién comparar, vacío es que no llevó; lo sin precio cuenta en el volumen', () => {
  const filas = [
    R({ cliente: 'A', precio: 110 }), R({ cliente: 'A', remito: 'R2', cantidad: 90, precio: 0, total: 0 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', familia: 'MELON', producto: 'JAULA', precio: 80 }), R({ cliente: 'B', familia: 'MELON', producto: 'JAULA', precio: 100 }),
    // D: 500 bultos en consignación, todos sin precio todavía.
    R({ cliente: 'D', cantidad: 500, precio: 0, total: 0 }),
    // E: llevó damasco con precio una semana en que nadie más llevó.
    R({ cliente: 'E', fecha: '2026-11-17', cantidad: 20, precio: 100 }),
  ];
  const { d, r } = correr(filas);
  // A: lo sin precio no toca su precio (110 contra 100 de B) pero sí su volumen.
  cerca(cas(d, 'A', 'DAMASCO').indice, 110);
  assert.equal(cas(d, 'A', 'DAMASCO').q, 100);
  assert.equal(cas(d, 'A', 'DAMASCO').qSin, 90);
  assert.equal(cas(d, 'A', 'DAMASCO').qComp, 10);
  // D lleva más que nadie: va primero, aunque no tenga precio.
  assert.equal(d.clientes[0].clave, 'D');
  assert.equal(cas(d, 'D', 'DAMASCO').estado, 'sinprecio');
  assert.equal(cli(d, 'D').motivo, 'todo sin precio todavía');
  assert.equal(cas(d, 'E', 'DAMASCO').estado, 'sinref');
  assert.equal(cas(d, 'E', 'MELON').estado, 'nada');
  const gD = celdaSvg(r.svg, 'D', 'DAMASCO'), gE = celdaSvg(r.svg, 'E', 'DAMASCO'), gV = celdaSvg(r.svg, 'E', 'MELON');
  assert.equal(numero(gD), 's/p');
  assert.equal(numero(gE), '·');
  assert.equal(numero(gV), undefined, 'el que no llevó no tiene nada escrito');
  for (const g of [gD, gE]) assert.equal(fondo(g), '#fff', 'sin número no hay color');
  assert.equal(fondo(gV), 'transparent');
  assert.match(gV, /No llevó/);
  // En la tabla, lo mismo con su motivo.
  assert.match(r.tabla, /<td style="text-align:right" title="Llevó 500 bultos, todos sin precio todavía">s\/p<\/td>/);
  assert.match(r.tabla, /title="Llevó 20 bultos con precio, pero nadie más llevó lo mismo en el mismo momento">·<\/td>/);
});

test('cómo se lee 3: con menos de 10 bultos para comparar el número va gris, en cursiva y sin color', () => {
  // F lleva 5 bultos a 150. Los demás: A 110, B 100, C 90 (10 bultos cada uno).
  const filas = [R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
    R({ cliente: 'F', cantidad: 5, precio: 150 })];
  const { d, r } = correr(filas);
  assert.equal(M.MIN_BULTOS_CASILLERO, 10);
  assert.equal(cas(d, 'F', 'DAMASCO').estado, 'poca');
  cerca(cas(d, 'F', 'DAMASCO').indice, 150);
  assert.equal(cas(d, 'A', 'DAMASCO').estado, 'medido', '10 bultos justos ya alcanzan');
  const g = celdaSvg(r.svg, 'F', 'DAMASCO');
  assert.equal(fondo(g), '#fff');
  assert.match(g, /font-style="italic"/);
  assert.match(g, new RegExp('<text [^>]*fill="' + A.COLOR.tinta2 + '"[^>]*>150</text>'));
  assert.match(g, /Poca base/);
  assert.doesNotMatch(celdaSvg(r.svg, 'A', 'DAMASCO'), /italic/);
});

test('cómo se lee 3: en «Todo» la poca base es la de la matriz (menos de 20 bultos o menos de 3 comparaciones)', () => {
  const { ctx, d, r } = correr(F1);
  // Cada cliente tiene 2 celdas comparables (dos familias, una semana): poca base en la matriz y acá.
  assert.equal(A.comparables(ctx).get('A').pocaBase, true);
  assert.equal(cli(d, 'A').pocaBase, true);
  assert.match(celdaSvg(r.svg, 'A', 'todo junto'), /font-style="italic"/);
  // Con tres semanas de 10 bultos (30 bultos, 3 celdas) ya tiene base: va con color.
  const filas = [];
  ['2026-11-03', '2026-11-10', '2026-11-17'].forEach((f, i) => filas.push(R({ cliente: 'A', fecha: f, precio: 110, remito: 'a' + i }),
    R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i })));
  const b = correr(filas);
  assert.equal(cli(b.d, 'A').pocaBase, false);
  const g = celdaSvg(b.r.svg, 'A', 'todo junto');
  assert.doesNotMatch(g, /italic/);
  assert.equal(fondo(g), A.colorDesvio(110));
  // Tres semanas pero de 5 bultos: 15 bultos para comparar, menos de 20. Poca base otra vez.
  const chico = [];
  ['2026-11-03', '2026-11-10', '2026-11-17'].forEach((f, i) => chico.push(R({ cliente: 'A', fecha: f, cantidad: 5, precio: 110, remito: 'a' + i }),
    R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i })));
  const c = correr(chico);
  assert.equal(cli(c.d, 'A').nCeldas, 3);
  assert.equal(cli(c.d, 'A').pocaBase, true);
  assert.match(celdaSvg(c.r.svg, 'A', 'todo junto'), /font-style="italic"/);
});

// ── «Todo» ─────────────────────────────────────────────────────────────────────────
test('cómo se lee 4: «Todo» es el número de la matriz, no el promedio de la fila', () => {
  const { ctx, d, r } = correr(F1);
  // A: (1.100 + 800) / (950 + 1.000) = 97,44. El promedio de su fila daría (115,8 + 80) / 2 = 97,9.
  cerca(cli(d, 'A').indice, 1900 / 1950 * 100);
  cerca(cli(d, 'A').indice, A.comparables(ctx).get('A').indice);
  const mz = MATRIZ.analizar(A.armarContexto(F1), {}).puntos.find((p) => p.clave === 'A');
  cerca(cli(d, 'A').indice, mz.indice);
  assert.ok(Math.abs(cli(d, 'A').indice - (cas(d, 'A', 'DAMASCO').indice + cas(d, 'A', 'MELON').indice) / 2) > 0.4);
  assert.equal(numero(celdaSvg(r.svg, 'A', 'todo junto')), '97');
});

test('cómo se lee 4: «Todo» incluye también lo que no entró en el ancho', () => {
  const filas = [];
  for (let i = 1; i <= 8; i++) {
    const fam = 'FAM' + i;
    // FAM8 es la que menos vale (10 bultos por cliente): queda afuera del ancho.
    const q = i === 8 ? 10 : 100 - i;
    filas.push(R({ cliente: 'A', familia: fam, producto: 'P', cantidad: q, precio: i === 8 ? 150 : 100, remito: 'a' + i }),
      R({ cliente: 'B', familia: fam, producto: 'P', cantidad: q, precio: 100, remito: 'b' + i }));
  }
  const { ctx, d, r } = correr(filas, {}, {}, 360);
  assert.ok(!r.datos.columnas.includes('FAM8'), 'FAM8 (la de menos volumen) no entra a 360 px');
  // A pagó 50% más en FAM8: eso está en su «Todo» aunque la columna no se vea.
  cerca(cli(d, 'A').indice, A.comparables(ctx).get('A').indice);
  // (67.200 + 1.500) / (67.200 + 1.000) = 100,73, aunque en todo lo que se ve pague 100 justo.
  cerca(cli(d, 'A').indice, 68700 / 68200 * 100);
  for (const k of r.datos.columnas) cerca(cas(d, 'A', k).indice, 100);
});

// ── las filas y las columnas ───────────────────────────────────────────────────────
// 20 clientes en la misma semana: C01 lleva 200 bultos, C02 190… C20 10. El precio sube con el
// número del cliente salvo C18, el más caro de todos.
function veinte() {
  const out = [];
  for (let i = 1; i <= 20; i++) {
    const k = 'C' + String(i).padStart(2, '0');
    out.push(R({ cliente: k, cantidad: 210 - 10 * i, precio: i === 18 ? 150 : 90 + i, remito: k }));
  }
  return out;
}

test('cómo se lee 5: se ven los que más llevan, los elegidos siempre (marcados) y lo demás está en la tabla', () => {
  const { d, r } = correr(veinte(), { seguidos: ['C20'] }, { filas: '15' });
  assert.equal(r.datos.filas.length, 16);
  assert.deepEqual(r.datos.filas.slice(0, 15), d.clientes.slice(0, 15).map((c) => c.clave));
  assert.equal(r.datos.filas[0], 'C01');
  assert.ok(r.datos.filas.includes('C20'), 'el elegido entra aunque sea el que menos lleva');
  assert.ok(!r.datos.filas.includes('C16'));
  assert.equal(r.datos.filasOcultas, 4);
  assert.ok(r.svg.includes('>y 4 clientes más en la tabla<'));
  assert.ok(r.notas.some((n) => /los 15 clientes que más llevan y 1 elegido; los otros 4 están en la tabla/.test(n)));
  // El elegido lleva su raya a la izquierda y el nombre en negrita.
  const nom = r.svg.slice(r.svg.indexOf('<g class="cpr-m" data-tip="C20&#10;'), r.svg.indexOf('</g>', r.svg.indexOf('<g class="cpr-m" data-tip="C20&#10;')));
  assert.match(nom, /class="cpr-calor-eleg"/);
  assert.match(nom, /font-weight="700"/);
  assert.equal((r.svg.match(/cpr-calor-eleg/g) || []).length, 1);
  // La tabla tiene a los 20.
  assert.equal((r.tabla.match(/<tr data-clave=/g) || []).length, 20);
  // «Todos» los muestra a todos, sin aviso.
  const t = correr(veinte(), {}, { filas: 'todos' }).r;
  assert.equal(t.datos.filas.length, 20);
  assert.ok(!/más en la tabla/.test(t.svg));
  // «Los 30»: con 35 clientes se ven 30 y se avisan 5.
  const muchos = veinte().concat(Array.from({ length: 15 }, (_, i) => R({ cliente: 'D' + String(i + 1).padStart(2, '0'), cantidad: 5, precio: 100, remito: 'd' + i })));
  const t30 = correr(muchos, {}, { filas: '30' }).r;
  assert.equal(t30.datos.filas.length, 30);
  assert.ok(t30.svg.includes('>y 5 clientes más en la tabla<'));
  assert.equal((t30.tabla.match(/<tr data-clave=/g) || []).length, 35);
});

test('cómo se lee 5: las columnas que no entran en el ancho se avisan y están en la tabla', () => {
  const filas = [];
  for (let i = 1; i <= 8; i++) {
    filas.push(R({ cliente: 'A', familia: 'FAM' + i, producto: 'P', cantidad: 100 - i, precio: 100 + i, remito: 'a' + i }),
      R({ cliente: 'B', familia: 'FAM' + i, producto: 'P', cantidad: 100 - i, precio: 100, remito: 'b' + i }));
  }
  const chico = correr(filas, {}, {}, 360).r;
  assert.deepEqual(chico.datos.columnas, ['FAM1', 'FAM2', 'FAM3'], 'a 360 px entran 3, las de más volumen');
  assert.equal(M.ANCHO_MIN_COLUMNA, 56);
  assert.ok(chico.datos.colW >= M.ANCHO_MIN_COLUMNA);
  assert.ok(chico.svg.includes('>y 5 familias más en la tabla<'));
  for (let i = 1; i <= 8; i++) assert.ok(chico.tabla.includes('>FAM' + i + '</th>'), 'la tabla no tiene FAM' + i);
  // La tabla del teléfono se reparte sobre sus 540 px mínimos: 8 familias en dos tablas de 4, no en cuatro de 2.
  assert.ok(chico.tabla.includes('>Familias 1 a 4 de 8<') && chico.tabla.includes('>Familias 5 a 8 de 8<'));
  const grande = correr(filas, {}, {}, 1400).r;
  assert.equal(grande.datos.columnas.length, 8);
  assert.ok(!/familias más en la tabla/.test(grande.svg));
  // Por semanas, si no entran, se ven las últimas.
  const sem = [];
  for (let i = 0; i < 10; i++) {
    const f = new Date(Date.UTC(2026, 8, 1 + 7 * i)).toISOString().slice(0, 10);
    sem.push(R({ cliente: 'A', fecha: f, precio: 110, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }));
  }
  const v = correr(sem, { familia: 'DAMASCO', producto: 'CAJA 5' }, {}, 360);
  assert.equal(v.r.datos.columnas[v.r.datos.columnas.length - 1], v.d.columnas[v.d.columnas.length - 1].key, 'la última semana se ve');
  assert.ok(v.r.svg.includes('>y ' + v.r.datos.columnasOcultas + ' semanas más en la tabla<'));
});

test('un producto que nadie pudo comparar no se dibuja, pero se avisa y está en la tabla con su «·»', () => {
  const { d, r } = correr(F1.concat([R({ cliente: 'A', familia: 'SANDIA', producto: 'GRANDE', cantidad: 400, precio: 30 })]));
  const s = d.columnas.find((c) => c.key === 'SANDIA');
  assert.equal(s.sinComparar, true);
  assert.equal(s.motivo, 'nadie llevó lo mismo en el mismo momento que otro cliente');
  assert.ok(!r.datos.columnas.includes('SANDIA'));
  assert.ok(r.avisos.some((a) => a.includes('**SANDIA**')));
  assert.ok(r.tabla.includes('>SANDIA</th>'));
});

test('ordenar «por precio» pone arriba al que más paga contra los demás', () => {
  // B: (1.000 + 1.000) / (1.000 + 900) = 105,3; A y C: 97,4 (empatan: van por volumen y nombre).
  const { d, r } = correr(F1, {}, { orden: 'indice' });
  assert.deepEqual(d.clientes.map((c) => c.clave), ['B', 'A', 'C']);
  assert.deepEqual(r.datos.filas, ['B', 'A', 'C']);
  assert.ok(r.svg.includes('>por precio<'));
  // Los que no se pueden medir van al final.
  const con = correr(F1.concat([R({ cliente: 'D', cantidad: 900, precio: 0, total: 0 })]), {}, { orden: 'indice' }).d;
  assert.equal(con.clientes[con.clientes.length - 1].clave, 'D');
});

// ── el pie ─────────────────────────────────────────────────────────────────────────
test('cómo se lee 6: abajo, cuántos se midieron y del más bajo al más alto, sin los de poca base y sobre TODOS', () => {
  // A 110, B 100, C 90 (10 bultos) y F 150 (5 bultos, poca base):
  //   A = 110 / ((3.750 − 1.100) / 25) = 103,8   B = 100 / 110 = 90,9   C = 90 / 114 = 78,9
  const { d, r } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 }),
    R({ cliente: 'F', cantidad: 5, precio: 150 })]);
  const c = d.columnas[0];
  assert.equal(c.nMedidos, 4);
  assert.equal(c.nConBase, 3);
  assert.equal(c.lo.clave, 'C');
  assert.equal(c.hi.clave, 'A', 'el 150 de F es de poca base: no cuenta');
  cerca(c.lo.indice, 90 / 114 * 100);
  cerca(c.hi.indice, 110 / 106 * 100);
  assert.ok(r.svg.includes('>79–104<'));
  assert.ok(r.svg.includes('>Del más bajo al más alto<'));
  // El pie de la tabla: dos filas, con el pie de la base (tablaHtml), no pegado a mano.
  assert.match(r.tabla, /<tfoot><tr><td [^>]*>Clientes medidos<\/td><td style="text-align:right"><\/td><td style="text-align:right">4<\/td>/);
  assert.match(r.tabla, /<\/tr><tr><td [^>]*>Del más bajo al más alto<\/td><td style="text-align:right"><\/td><td style="text-align:right">79–104<\/td>.*<\/tfoot>/);
  assert.equal((r.tabla.match(/<tfoot>/g) || []).length, 1);
  // Sobre TODOS los medidos, no sólo los que se ven: el más caro (C18) queda fuera de las 15 filas.
  const v = correr(veinte(), {}, { filas: '15' });
  assert.ok(!v.r.datos.filas.includes('C18'));
  assert.equal(v.d.columnas[0].nMedidos, 20);
  assert.equal(v.d.columnas[0].hi.clave, 'C18');
  assert.equal(v.d.columnas[0].lo.clave, 'C01');
  // Y no va un promedio: daría casi 100 siempre.
  assert.ok(!/>Promedio</.test(v.r.svg));
  assert.ok(v.r.notas.some((n) => n.startsWith('Abajo no va un promedio a propósito')));
  // En F1, DAMASCO: lo que pagaron todos contra lo que habrían pagado a precio de los demás da 100 justo.
  const dam = correr(F1).d.clientes.map((x) => x.casilleros.get('DAMASCO'));
  cerca(dam.reduce((s, x) => s + x.imp, 0) / dam.reduce((s, x) => s + x.aRef, 0) * 100, 100);
});

test('cómo se lee 7: un clic en el nombre o en un casillero abre la ficha (data-clave en cada marca)', () => {
  const { r } = correr(F1);
  assert.ok(/<g class="cpr-m" data-tip="A&#10;[^"]*" data-clave="A">/.test(r.svg), 'el nombre');
  assert.match(celdaSvg(r.svg, 'A', 'DAMASCO'), /data-clave="A"/);
  assert.match(celdaSvg(r.svg, 'A', 'MELON'), /data-clave="A"/);
  assert.match(celdaSvg(r.svg, 'A', 'todo junto'), /data-clave="A"/);
  // Cada casillero, cada nombre y cada «Todo» tiene su globito.
  const marcas = r.svg.match(/<g class="cpr-m"[^>]*>/g);
  assert.equal(marcas.length, 3 * (1 + 2 + 1));
  for (const m of marcas) assert.match(m, /data-tip="[^"]+"/);
  assert.match(r.tabla, /<a class="cpr-at-cli" data-clave="A">A<\/a>/);
});

// ── las fichas de arriba y las notas ───────────────────────────────────────────────
test('las fichas: clientes × productos medidos, el producto más disparejo y el cliente más parejo y más desparejo', () => {
  // DAMASCO: A 100, B 120, C 80 → 100; 133,3; 72,7     MELON: todos 100 → 100
  // UVA:     A 100, B 85, C 120 → 97,6; 77,3; 129,7
  const filas = [];
  const P = { DAMASCO: [100, 120, 80], MELON: [100, 100, 100], UVA: [100, 85, 120] };
  for (const [fam, ps] of Object.entries(P)) ['A', 'B', 'C'].forEach((k, i) => filas.push(R({ cliente: k, familia: fam, producto: 'P', precio: ps[i] })));
  const { d, r } = correr(filas);
  cerca(cas(d, 'B', 'DAMASCO').indice, 120 / 90 * 100);
  cerca(cas(d, 'C', 'UVA').indice, 120 / 92.5 * 100);
  const k = Object.fromEntries(r.kpis.map((x) => [x.t, x]));
  assert.equal(k['Clientes × familias medidos'].v, '3 × 3');
  assert.match(k['Clientes × familias medidos'].s, /^9 casilleros con comparación/);
  assert.equal(k['Más diferencia entre clientes'].v, 'DAMASCO');
  // 133,3 − 72,7 = 60,6; pero se muestran 73 y 133, así que los puntos son 60: la cuenta que hace el que lee.
  assert.match(k['Más diferencia entre clientes'].s, /^del 73 al 133: 60 puntos/);
  assert.equal(k['El más parejo'].v, 'A');
  assert.equal(k['El más parejo'].s, 'entre 98 y 100 en sus 3 familias');
  assert.equal(k['El más desparejo'].v, 'C');
  assert.equal(k['El más desparejo'].s, '73 en DAMASCO, 130 en UVA');
  // Si el más parejo paga lo mismo en todo, no dice «entre 110 y 110».
  //   DAMASCO: A 110, B 100, C 100 → A 110     MELON: A 110, B 90, C 110 → A 110
  const igual = [];
  for (const [fam, ps] of Object.entries({ DAMASCO: [110, 100, 100], MELON: [110, 90, 110] })) {
    ['A', 'B', 'C'].forEach((x, i) => igual.push(R({ cliente: x, familia: fam, producto: 'P', precio: ps[i] })));
  }
  const ki = Object.fromEntries(correr(igual).r.kpis.map((x) => [x.t, x]));
  assert.equal(ki['El más parejo'].v, 'A');
  assert.equal(ki['El más parejo'].s, '110 en sus 2 familias');
  assert.equal(ki['El más desparejo'].v, 'C');
  assert.equal(ki['El más desparejo'].s, '95 en DAMASCO, 110 en MELON');
});

test('las notas nombran las filas todas rojas y las columnas casi todas rojas', () => {
  // A paga 90 en las dos familias (85,7 contra los demás): toda roja. C paga 110: toda verde.
  const filas = [];
  for (const fam of ['DAMASCO', 'MELON']) [['A', 90], ['B', 100], ['C', 110]].forEach(([k, p]) => filas.push(R({ cliente: k, familia: fam, producto: 'P', precio: p })));
  const { r } = correr(filas);
  assert.ok(r.notas.some((n) => n.startsWith('**Una fila toda roja**') && n.includes('Entre los que se ven: A.')));
  assert.ok(r.notas.some((n) => n.startsWith('**Una fila toda verde**') && n.includes(': C.')));
  // Un grande que paga 120 y tres chicos a 100: para los chicos, «los demás» son sobre todo el grande.
  const col = correr([R({ cliente: 'G', cantidad: 100, precio: 120 }), R({ cliente: 'P', precio: 100 }), R({ cliente: 'Q', precio: 100 }),
    R({ cliente: 'S', precio: 100 })]).r;
  assert.ok(col.notas.some((n) => n.startsWith('**Una columna casi toda roja**') && n.includes('DAMASCO (3 de 4 clientes pagan menos)')));
});

// ── seguridad, bordes, pureza ──────────────────────────────────────────────────────
test('lo que trae el Excel se escribe como texto: nombres con < " & no se cuelan en el dibujo ni en la tabla', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const f = [];
  for (let i = 0; i < 4; i++) {
    const fe = new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
    f.push(R({ cliente: malo, clave: 'MALO"<x>', fecha: fe, cantidad: 30, precio: 120, remito: 'm' + i, familia: 'F<b>', producto: '<i>P</i>' }));
    f.push(R({ cliente: 'B', fecha: fe, cantidad: 30, precio: 100, remito: 'b' + i, familia: 'F<b>', producto: '<i>P</i>' }));
  }
  for (const opc of [{ seguidos: ['MALO"<x>'] }, { seguidos: ['MALO"<x>'], familia: 'F<b>' }, { familia: 'F<b>', producto: '<i>P</i>' }]) {
    const { r } = correr(f, opc, {}, 800);
    for (const t of [r.svg, r.tabla]) {
      assert.ok(!t.includes('<img'), 'se coló una etiqueta');
      assert.ok(!t.includes('F<b>') && !t.includes('<i>P'), 'se coló el producto');
      assert.ok(!t.includes('data-clave="MALO"<'), 'se coló la clave');
    }
    assert.ok(r.svg.includes('&lt;img'));
    // Los globitos y las claves: las comillas también van escapadas.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(r.svg.includes('data-clave="MALO&quot;&lt;x&gt;"'));
  }
});

test('casos borde: sin remitos, un solo cliente, todo sin precio, y «sólo los elegidos» con uno solo', () => {
  const nada = correr([]).r;
  assert.equal(nada.vacio.titulo, 'No hay remitos para mirar');
  assert.equal(nada.svg, '');
  const uno = correr([R({ cliente: 'A' }), R({ cliente: 'A', familia: 'MELON', producto: 'JAULA' })]).r;
  assert.equal(uno.vacio.titulo, 'No hay con qué comparar');
  assert.match(uno.vacio.texto, /un solo cliente/);
  assert.match(uno.tabla, /nadie más llevó lo mismo en el mismo momento/, 'el que no se puede comparar va a la tabla con su motivo');
  const sinP = correr([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })]).r;
  assert.match(sinP.vacio.texto, /sin precio todavía/);
  assert.match(sinP.tabla, /s\/p/);
  assert.equal((sinP.tabla.match(/<tr data-clave=/g) || []).length, 2);
  const eleg = correr(F1, { base: 'elegidos', seguidos: ['A'] }).r;
  assert.match(eleg.vacio.texto, /sólo entre los elegidos/);
  // Un elegido que no tiene remitos en lo que se mira, se avisa.
  assert.ok(correr(F1, { seguidos: ['ZZZ'] }).r.avisos.some((a) => a.startsWith('**ZZZ** (elegido) no tiene remitos')));
});

test('contra «sólo los elegidos»: se comparan entre ellos y los demás no entran ni a la tabla', () => {
  const { d, r } = correr(F1, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['A', 'B']);
  cerca(cas(d, 'A', 'DAMASCO').indice, 110);   // contra B solo: C no cuenta
  assert.ok(!r.tabla.includes('data-clave="C"'));
});

test('analizar es pura y repetible: el mismo dato da lo mismo, y no toca los renglones', () => {
  const filas = veinte().concat(F1.map((x) => ({ ...x, clave: 'Z' + x.clave, cliente: 'Z' + x.cliente })));
  const ctx1 = A.armarContexto(filas), ctx2 = A.armarContexto(filas);
  const antes = JSON.stringify(ctx1.filas);
  const d1 = CALOR.analizar(ctx1, { filas: '15', orden: 'indice' });
  assert.equal(JSON.stringify(ctx1.filas), antes);
  assert.deepEqual(d1, CALOR.analizar(ctx2, { filas: '15', orden: 'indice' }));
  assert.deepEqual(CALOR.dibujar(d1, { ancho: 900 }), CALOR.dibujar(CALOR.analizar(ctx2, { filas: '15', orden: 'indice' }), { ancho: 900 }));
  // El margen de cada casillero se sortea con semilla fija: da siempre lo mismo.
  const sem = [];
  for (let i = 0; i < 6; i++) {
    const f = new Date(Date.UTC(2026, 8, 1 + 7 * i)).toISOString().slice(0, 10);
    sem.push(R({ cliente: 'A', fecha: f, precio: 105 + (i % 3) * 5, remito: 'a' + i }), R({ cliente: 'B', fecha: f, precio: 100, remito: 'b' + i }));
  }
  const m1 = cas(correr(sem).d, 'A', 'DAMASCO'), m2 = cas(correr(sem).d, 'A', 'DAMASCO');
  assert.ok(m1.ic && m1.ic.lo > 100, 'paga más todas las semanas: el margen no toca el 100');
  assert.equal(m1.firme, true);
  assert.deepEqual(m1.ic, m2.ic);
});

test('el ancho: se dibuja al ancho recibido, entre 320 y 1.800, y a 360 px nada se sale', () => {
  const filas = [];
  for (let i = 1; i <= 8; i++) {
    filas.push(R({ cliente: 'COMERCIALIZADORA DEL NORTE GRANDE S.A.', familia: 'FAMILIA DE NOMBRE LARGO ' + i, producto: 'P', cantidad: 100 - i, precio: 100 + i, remito: 'a' + i }),
      R({ cliente: 'B', familia: 'FAMILIA DE NOMBRE LARGO ' + i, producto: 'P', cantidad: 100 - i, precio: 100, remito: 'b' + i }));
  }
  for (const [pedido, W] of [[100, 320], [360, 360], [720, 720], [1400, 1400], [5000, 1800]]) {
    const { r } = correr(filas, { seguidos: ['B'] }, {}, pedido);
    assert.ok(dentro(r, W) > 30, 'no se encontraron los textos');
  }
});

// Nada del dibujo se sale del ancho: los rectángulos y los textos (medidos con anchoTexto de la base).
function dentro(r, W) {
  assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '" viewBox="0 0 ' + W + ' ' + r.alto + '"'));
  for (const m of r.svg.matchAll(/<rect x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"/g)) {
    assert.ok(Number(m[1]) >= 0 && Number(m[1]) + Number(m[2]) <= W + 0.5, 'un casillero se sale a ' + W + ' px');
  }
  let nTextos = 0;
  for (const m of r.svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)) {
    const atr = (n) => (new RegExp('(?:^| )' + n + '="([^"]*)"').exec(m[1]) || [])[1];
    const x = Number(atr('x')), ancla = atr('text-anchor') || 'start';
    const w = A.anchoTexto(m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), Number(atr('font-size')));
    const x0 = ancla === 'end' ? x - w : ancla === 'middle' ? x - w / 2 : x;
    assert.ok(x0 >= -0.5 && x0 + w <= W + 0.5, '«' + m[2] + '» se sale a ' + W + ' px');
    nTextos++;
  }
  return nTextos;
}

test('el ancho, de 320 a 1.800 de a 40 px, con nombres larguísimos y con <img…> "&\' en clientes, productos y envases', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const filas = [];
  const clientes = ['COOPERATIVA FRUTIHORTICOLA DEL VALLE INFERIOR DEL RIO NEGRO LIMITADA ' + malo, malo, 'B', 'CC "&\' S.A.'];
  const prods = ['PRODUCTO ' + malo + ' DE NOMBRE MUY MUY LARGO', 'SUPERCALIFRAGILISTICOESPIALIDOSO_SIN_ESPACIOS_NI_NADA', 'P'];
  for (let w = 0; w < 4; w++) {
    const f = new Date(Date.UTC(2026, 9, 5 + 7 * w)).toISOString().slice(0, 10);
    clientes.forEach((c, i) => prods.forEach((p, j) => filas.push(R({ cliente: c, clave: 'K' + i + malo, fecha: f, familia: j ? 'FAM ' + malo : malo,
      producto: p, envase: 'CAJA ' + malo + ' 5 KG', cantidad: 20 + i, precio: 100 + 3 * i + j, remito: 'r' + w + i + j }))));
  }
  for (let W = 320; W <= 1800; W += 40) {
    for (const opc of [{ seguidos: ['K0' + malo] }, { familia: 'FAM ' + malo }, { familia: malo, producto: prods[0] }]) {
      const { r } = correr(filas, opc, {}, W);
      dentro(r, W);
      for (const t of [r.svg, r.tabla]) {
        assert.ok(!/<img|onerror=alert\(1\)>| "&'/.test(t), 'se coló algo a ' + W);
        assert.ok(!/data-(?:tip|clave)="[^"]*"[^ >\/]/.test(t) && !/title="[^"]*"[^ >\/]/.test(t), 'una comilla rompió un atributo a ' + W);
      }
    }
  }
});

test('los títulos largos se parten en renglones (con las piezas de la base) y lo que no entra termina en «…»', () => {
  // Sin copias propias: medir, cortar y partir son los de la base.
  for (const f of ['anchoEst', 'cortarAncho', 'renglones']) assert.ok(!(f in M), 'copia propia de ' + f);
  // Un producto de nombre largo, a 720 px, sale en hasta 3 renglones medidos con anchoTexto.
  const largo = 'LNB 10 CUBETAS BANDEJA CARTON CON SEPARADOR';
  const filas = [];
  for (const [k, p] of [['A', 110], ['B', 100]]) {
    filas.push(R({ cliente: k, producto: largo, precio: p }), R({ cliente: k, producto: 'CAJA 5', precio: 100 }), R({ cliente: k, producto: 'X', precio: 100 }));
  }
  for (const W of [360, 720]) {
    const { d, r } = correr(filas, { familia: 'DAMASCO' }, {}, W);
    const colW = r.datos.colW;
    const esperado = A.renglones(largo, colW - 4, 11, 3).length ? A.renglones(largo, colW - 4, 11, 3) : A.renglones(largo, colW - 4, 10, 3);
    const g = r.svg.slice(r.svg.indexOf('data-tip="' + A.escTip('DAMASCO · ' + largo)), r.svg.indexOf('</g>', r.svg.indexOf('data-tip="' + A.escTip('DAMASCO · ' + largo))));
    const ls = [...g.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
    assert.ok(ls.length >= 2 && ls.length <= 3, 'renglones: ' + ls.join(' / '));
    const tam = Number(/font-size="([\d.]+)"/.exec(g)[1]);
    assert.deepEqual(ls, A.renglones(largo, colW - 4, tam, 3));
    for (const l of ls) assert.ok(A.anchoTexto(l, tam) <= colW - 4);
    if (W === 360) assert.ok(ls[ls.length - 1].endsWith('…'), 'a 360 no entra todo: termina en «…»');
    assert.ok(d.columnas.length === 3 && esperado.length);
  }
});

test('a 360 px, el nombre cede lo justo para que «DAMASCO» entre entero en su columna', () => {
  const filas = [];
  for (const fam of ['DAMASCO', 'MELON', 'UVA', 'PALTA']) {
    filas.push(R({ cliente: 'COMERCIALIZADORA DEL NORTE GRANDE S.A.', familia: fam, precio: 110 }), R({ cliente: 'B', familia: fam, precio: 100 }));
  }
  const { r } = correr(filas, {}, {}, 360);
  assert.ok(r.datos.columnas.includes('DAMASCO'));
  assert.match(r.svg, />DAMASCO<\/text>/);
  assert.ok(!/DAMASC…/.test(r.svg));
});

test('el «Cómo se lee» dice los números que usa el código', () => {
  const cs = CALOR.comoSeLee.join('\n');
  // 10 bultos para comparar; la mitad sin precio (COBERTURA_MINIMA); 80 y 120 (colorDesvio satura en 20).
  assert.ok(cs.includes('menos de ' + M.MIN_BULTOS_CASILLERO + ' bultos para comparar'));
  assert.equal(A.COBERTURA_MINIMA, 0.5);
  assert.ok(cs.includes('más de la mitad de lo que llevó todavía sin precio'));
  assert.equal(A.colorDesvio(75), A.colorDesvio(80));
  assert.notEqual(A.colorDesvio(81), A.colorDesvio(80));
  assert.equal(A.colorDesvio(125), A.colorDesvio(120));
  assert.ok(cs.includes('de 80 para abajo y de 120 para arriba ya no se pone más fuerte'));
  assert.ok(cs.includes('**margen de error** (95%, «19 de cada 20 veces»)'));
  assert.ok(cs.includes('sin contar los que van en gris'));
  // 108 = 8% más, 93 = 7% menos: lo que dice el globito con el mismo número.
  assert.equal(A.fmtPct(108 - 100, 0, true), '+8%');
  assert.equal(A.fmtPct(93 - 100, 0, true), '-7%');
});

test('el catálogo la tiene lista: sin «pendiente», en «precio», con sus controles, y corre de punta a punta', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  const h = CAT.herramienta('calor');
  assert.equal(h, CALOR);
  assert.ok(!('pendiente' in h));
  assert.equal(h.grupo, 'precio');
  assert.equal(h.orden, 3);
  assert.deepEqual(h.usa, ['momento', 'base']);
  assert.ok(h.comoSeLee.length >= 5);
  assert.deepEqual(CAT.opcionesDe(h, {}), { filas: '15', orden: 'volumen' });
  assert.deepEqual(CAT.opcionesDe(h, { filas: 'todos', orden: 'indice' }), { filas: 'todos', orden: 'indice' });
  assert.deepEqual(CAT.opcionesDe(h, { filas: '99', orden: '<script>' }), { filas: '15', orden: 'volumen' });
  const r = CAT.correrHerramienta('calor', F1, { seguidos: ['A'], filas: '30' }, { ancho: 700 });
  assert.equal(r.pendiente, false);
  assert.ok(r.svg.startsWith('<svg'));
  assert.equal(r.op.filas, '30');
});

// ══ CLUSTERS (V1166) ═══════════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de
// un cluster o comparar clusters entre sí». El contrato: AN/specs/CLUSTERS_BASE.md.
// Los datos del contrato, hechos a mano: una semana, DAMASCO, 10 bultos cada uno.
//   A paga 120, B 100, C 80, D 100. Cluster 1 «Uno» = {A, B}; cluster 2 «Dos» = {B, C}; D en ninguno.
//   Uno: lo suyo, A + B = 2.200 en 20 bultos; los demás son C y D (sin B): 1.800 / 20 = 90 el bulto
//        → 2.200 / (90 × 20) = 122,2, y pagó 400 de más.
//   Dos: lo suyo, B + C = 1.800; los demás son A y D: 2.200 / 20 = 110 → 1.800 / 2.200 = 81,8.
//   Sin cluster: D = 1.000; los demás, A, B y C: 3.000 / 30 = 100 → 100.
//   La columna DAMASCO lleva 40 bultos: B está en dos clusters y cuenta UNA sola vez.
const CL = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
const FC = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
const conClusters = (opc = {}) => ({ unidad: 'clusters', clusters: CL, ...opc });

test('clusters: cada fila es un cluster, comparado contra los clientes que no están en él', () => {
  const { d, r } = correr(FC, conClusters());
  // El orden es el volumen valorizado (Uno y Dos, 2.000 cada uno; empatan y va el nombre).
  assert.deepEqual(d.clientes.map((c) => [c.clave, c.nombre]), [['cl:2', 'Dos'], ['cl:1', 'Uno'], ['cl:sin', 'Sin cluster']]);
  cerca(cas(d, 'cl:1', 'DAMASCO').indice, 2200 / 1800 * 100);
  cerca(cas(d, 'cl:2', 'DAMASCO').indice, 1800 / 2200 * 100);
  cerca(cas(d, 'cl:sin', 'DAMASCO').indice, 100);
  cerca(cli(d, 'cl:1').brecha, 400);
  // «Todo» es el número de la base por cluster (el mismo que la matriz con clusters).
  const comp = A.comparables(A.armarContexto(FC, conClusters()));
  cerca(cli(d, 'cl:1').indice, comp.get('cl:1').indice);
  // Lo dibujado: el número adentro, el clic con la clave del cluster, y las palabras.
  assert.equal(numero(celdaSvg(r.svg, 'Uno', 'DAMASCO')), '122');
  assert.equal(numero(celdaSvg(r.svg, 'Dos', 'DAMASCO')), '82');
  assert.match(r.svg, /data-clave="cl:1"/);
  assert.match(r.svg, />Clusters<\/text>/);
  assert.equal(r.kpis[0].t, 'Clusters × familias medidos');
  assert.equal(r.kpis[1].t, 'Más diferencia entre clusters');
  assert.match(r.svg, /Cluster de 2 clientes con remitos/);
  assert.ok(!/>Clientes</.test(r.svg) && !/clientes medidos/i.test(r.svg), 'con clusters no dice «clientes» donde son clusters');
  // De oficio están todos elegidos: eso no es elegir, y ninguna fila va marcada.
  assert.ok(!/cpr-calor-eleg/.test(r.svg));
  // V1168: el cluster que se saca arriba no entra (antes entraba sin marcar). Lo de los que quedan no
  // cambia: Uno se sigue comparando contra C y D, aunque D sea de «Sin cluster», que se sacó.
  const uno = correr(FC, conClusters({ clustersSel: ['1'] }));
  assert.deepEqual(uno.d.clientes.map((c) => c.clave), ['cl:1']);
  cerca(cas(uno.d, 'cl:1', 'DAMASCO').indice, 2200 / 1800 * 100);
  cerca(cli(uno.d, 'cl:1').brecha, 400);
  assert.ok(!/cpr-calor-eleg/.test(uno.r.svg) && !/>cluster elegido</.test(uno.r.svg), 'todos los que entran están elegidos: ninguno va marcado');
  assert.ok(!/data-clave="cl:2"/.test(uno.r.svg) && !/data-clave="cl:sin"/.test(uno.r.svg));
});

test('clusters: dos clusters que comparten un cliente, ninguno se compara contra sí mismo y cada renglón cuenta una vez', () => {
  const { d, r } = correr(FC, conClusters());
  // Lo suyo: B suma en los dos (20 bultos cada uno).
  assert.equal(cli(d, 'cl:1').q, 20);
  assert.equal(cli(d, 'cl:2').q, 20);
  // Lo remitido de la columna: 40, no 50 (B dos veces) ni 60 (Sin cluster aparte).
  assert.equal(d.columnas[0].q, 40);
  // Los demás de Uno son C y D a 90 (sin B, que es suyo); los de Dos, A y D a 110.
  cerca(cas(d, 'cl:1', 'DAMASCO').aRef, 90 * 20);
  cerca(cas(d, 'cl:2', 'DAMASCO').aRef, 110 * 20);
  assert.equal(d.compartidos, 1);
  assert.ok(r.notas.includes('Cada cluster se compara contra **los clientes que no están en él**: un cliente que está en dos clusters cuenta en los dos, pero nunca contra sí mismo. Acá hay 1 cliente que está en más de un cluster.'));
  // «Sólo los clusters elegidos» (Uno y Dos): D queda afuera de la base y de la columna.
  //   Uno contra C (80): 2.200 / 1.600 = 137,5. Dos contra A (120): 1.800 / 2.400 = 75.
  const e = correr(FC, conClusters({ base: 'elegidos', clustersSel: ['1', '2'] }));
  assert.equal(e.d.columnas[0].q, 30);
  cerca(cas(e.d, 'cl:1', 'DAMASCO').indice, 137.5);
  cerca(cas(e.d, 'cl:2', 'DAMASCO').indice, 75);
  assert.ok(!cli(e.d, 'cl:sin'));
  // V1168: «Sin cluster», que no se eligió, ya no entra en ninguna base: no hay «no elegidos» que contar.
  // Contra quién se compara cada uno lo dicen el aviso de la base (el registro) y la nota: ver el test
  // «con «Contra: sólo los clusters elegidos» y un cluster sacado…», más abajo.
  assert.equal(e.d.noElegidos, 0);
  assert.ok(!e.r.avisos.some((a) => /no está elegido|no están elegidos/.test(a)), e.r.avisos.join(' | '));
});

test('adentro de un cluster («Sólo los del cluster X»): cada cliente contra los otros del mismo cluster, y los de afuera no entran', () => {
  // Cluster Dos = {B, C}: B (100) contra C (80) → 125; C contra B → 80. A y D no entran.
  const { d, r } = correr(FC, { clusters: CL, base: 'c:2' });
  assert.deepEqual(d.clientes.map((c) => c.clave).sort(), ['B', 'C']);
  cerca(cas(d, 'B', 'DAMASCO').indice, 125);
  cerca(cas(d, 'C', 'DAMASCO').indice, 80);
  assert.ok(r.avisos.includes('Comparando **sólo entre los del cluster «Dos»**: 2 clientes que no están en el cluster no se comparan ni se muestran acá.'));
  // Un cluster con un solo cliente con remitos no tiene adentro con quién comparar: se dice así.
  const solo = correr(FC, { clusters: [{ id: 3, nombre: 'Solo', claves: ['A', 'ZZ'] }], base: 'c:3' });
  assert.equal(solo.r.vacio.texto, 'El cluster «Solo» necesita al menos dos clientes con remitos en estas fechas para compararlos entre ellos. Elegí otro cluster, o poné «Comparar: Clientes».');
  // Y el que no tiene con quién compararse adentro dice LA razón, no «nadie más»: en «Cuatro» =
  // {B, E}, E sólo llevó MELON y B sólo DAMASCO (A, C y D llevaron DAMASCO, pero son de afuera).
  const f2 = FC.concat(R({ cliente: 'E', familia: 'MELON', producto: 'JAULA', precio: 90 }));
  const x = correr(f2, { clusters: CL.concat({ id: 4, nombre: 'Cuatro', claves: ['B', 'E'] }), base: 'c:4' });
  assert.equal(cli(x.d, 'E').motivo, 'ningún otro del cluster «Cuatro» llevó lo mismo en el mismo momento');
  assert.equal(cli(x.d, 'B').motivo, 'ningún otro del cluster «Cuatro» llevó lo mismo en el mismo momento');
  assert.match(x.r.tabla, /ningún otro del cluster «Cuatro» llevó lo mismo/);
});

test('clusters: sin clusters armados lo dice, y con un solo cluster que junta a todos pide otro', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  const r0 = CAT.correrHerramienta('calor', FC, { unidad: 'clusters' }, { clusters: [] });
  assert.equal(r0.sinClusters, 'ninguno');
  assert.equal(r0.vacio.titulo, 'Todavía no hay clusters');
  // Con clusters armados, la herramienta corre (declara que sabe compararlos).
  const r1 = CAT.correrHerramienta('calor', FC, { unidad: 'clusters' }, { clusters: CL });
  assert.equal(r1.sinClusters, undefined);
  assert.deepEqual(CAT.unidadesDe(CALOR), ['clientes', 'clusters']);
  assert.match(r1.svg, /data-clave="cl:sin"/);
  // Todos en un mismo cluster: no hay «Sin cluster» ni nadie afuera.
  const { r } = correr(FC, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }] });
  assert.equal(r.vacio.texto, 'Hay un solo cluster con remitos en lo que se está mirando, y nadie afuera de él: hacen falta al menos dos clusters. Armá otro cluster, o dejá algún cliente afuera (va a aparecer «Sin cluster»).');
});

// ── V1168: entran sólo los clusters elegidos arriba ─────────────────────────────────
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». El sacado
// no es una fila; sus clientes siguen en la base (con «Contra: todos», son de «los demás» de cada uno).
// Los datos, hechos a mano: una semana, 10 bultos cada uno.
//   DAMASCO: A 120, B 100, C 80, D 100 (los de FC).   CEREZA: E 110, F 100.
//   Uno = {A, B}, Dos = {B, C}, Tres = {E}; D y F en ninguno («Sin cluster» = {D, F}).
const CL3 = CL.concat({ id: 3, nombre: 'Tres', claves: ['E'] });
const FC3 = FC.concat([R({ cliente: 'E', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG', precio: 110 }),
  R({ cliente: 'F', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG', precio: 100 })]);

test('clusters (V1168): lo que llevaron sólo los clusters sacados arriba no es una columna, y cada casillero se sigue comparando contra la base', () => {
  // Todos elegidos: DAMASCO lleva 40 bultos (B, una vez) y CEREZA 20. Tres en CEREZA, contra F (de
  // «Sin cluster»): 1.100 / 1.000 = 110.
  const todos = correr(FC3, conClusters({ clusters: CL3 }));
  assert.deepEqual(todos.d.columnas.map((c) => [c.key, c.q]), [['DAMASCO', 40], ['CEREZA', 20]]);
  cerca(cas(todos.d, 'cl:3', 'CEREZA').indice, 110);
  // Sin Tres ni «Sin cluster», contra todos: CEREZA la llevaron sólo E y F, de los dos sacados. No es
  // columna, ni en la tabla ni en los avisos (antes quedaba vacía, con el aviso «Una familia no se pudo
  // comparar en ningún cluster: **CEREZA** (nadie llevó lo mismo en el mismo momento que otro
  // cluster)», cuando ninguno de los que se ven la llevó). DAMASCO es lo de A, B y C: 30 bultos (D no
  // se mira). Y lo de los que quedan no cambia: Uno sigue contra C y D, 2.200 / (90 × 20) = 122,2; Dos
  // contra A y D, 1.800 / (110 × 20) = 81,8, lo mismo que con todos.
  const dos = correr(FC3, conClusters({ clusters: CL3, clustersSel: ['1', '2'] }));
  assert.deepEqual(dos.d.columnas.map((c) => [c.key, c.q]), [['DAMASCO', 30]]);
  assert.ok(!dos.r.tabla.includes('CEREZA') && !dos.r.svg.includes('CEREZA'));
  assert.ok(!dos.r.avisos.some((a) => /CEREZA|no se pudo comparar/.test(a)), dos.r.avisos.join(' | '));
  cerca(cas(dos.d, 'cl:1', 'DAMASCO').indice, 2200 / 1800 * 100);
  cerca(cas(dos.d, 'cl:2', 'DAMASCO').indice, 1800 / 2200 * 100);
  cerca(cas(dos.d, 'cl:1', 'DAMASCO').indice, cas(todos.d, 'cl:1', 'DAMASCO').indice);
  // Los sacados no aparecen en ningún lado.
  const todo = JSON.stringify([dos.r.svg, dos.r.tabla, dos.r.kpis, dos.r.notas, dos.r.avisos, dos.r.leyenda, dos.r.vacio || null]);
  assert.ok(!/Tres|Sin cluster|cl:3|cl:sin/.test(todo));
  // Sin «Sin cluster» (Tres queda): CEREZA es columna con lo de E (10 bultos: F no se mira), y Tres se
  // sigue comparando contra F, que es de «Sin cluster», sacado: 110, como con todos.
  const tres = correr(FC3, conClusters({ clusters: CL3, clustersSel: ['1', '2', '3'] }));
  assert.deepEqual(tres.d.columnas.map((c) => [c.key, c.q]), [['DAMASCO', 30], ['CEREZA', 10]]);
  cerca(cas(tres.d, 'cl:3', 'CEREZA').indice, 110);
  // Con un producto elegido las columnas son semanas: la del 9/11, en la que sólo llevó D, deja de ser
  // columna al sacar «Sin cluster» (antes quedaba vacía, con su aviso de «nadie llevó lo mismo»).
  const fw = FC.concat(R({ cliente: 'D', remito: 'R2', fecha: '2026-11-10', precio: 100 }));
  const sem = (sel) => correr(fw, conClusters({ familia: 'DAMASCO', producto: 'CAJA 5', clustersSel: sel }));
  assert.deepEqual(sem(undefined).d.columnas.map((c) => c.t), ['sem. 2/11', 'sem. 9/11']);
  const s2 = sem(['1', '2']);
  assert.deepEqual(s2.d.columnas.map((c) => c.t), ['sem. 2/11']);
  assert.ok(!s2.r.tabla.includes('sem. 9/11') && !s2.r.avisos.some((a) => a.includes('sem. 9/11')));
});

test('clusters (V1168): con «Contra: sólo los clusters elegidos» y un cluster sacado, la nota dice contra quién se compara cada uno, y el aviso de la base sale una vez', async () => {
  const CAT = await imp('src/servicios/sg_precios_herramientas.js');
  // Uno y Dos, sin «Sin cluster» (D): Uno contra C solo, 2.200 / (80 × 20) = 137,5; Dos contra A solo,
  // 1.800 / (120 × 20) = 75. D no está en Uno y no cuenta: la nota no puede decir «los clientes que no
  // están en él», como decía.
  const e = correr(FC, conClusters({ base: 'elegidos', clustersSel: ['1', '2'] }));
  cerca(cas(e.d, 'cl:1', 'DAMASCO').indice, 137.5);
  cerca(cas(e.d, 'cl:2', 'DAMASCO').indice, 75);
  assert.ok(e.r.notas.includes('Cada cluster se compara contra **los clientes de los otros clusters elegidos**: un cliente que está en dos clusters cuenta en los dos, pero nunca contra sí mismo. Acá hay 1 cliente que está en más de un cluster.'), e.r.notas.join(' | '));
  assert.ok(!e.r.notas.some((n) => n.includes('no están en él')));
  // Por el registro, como lo pide la pantalla: el aviso de la base (lo pone el registro para todas), una
  // sola vez, y la nota lo dice con las mismas palabras.
  const r = CAT.correrHerramienta('calor', FC, { unidad: 'clusters', base: 'elegidos', clustersSel: ['1', '2'] }, { clusters: CL });
  const aviso = A.armarContexto(FC, conClusters({ base: 'elegidos', clustersSel: ['1', '2'] })).avisoBase;
  assert.match(aviso, /^Se compara \*\*sólo entre los clusters elegidos\*\*: cada uno contra los clientes de los otros clusters elegidos/);
  assert.equal(r.avisos.filter((a) => a === aviso).length, 1, r.avisos.join(' | '));
  assert.ok(r.notas.some((n) => n.startsWith('Cada cluster se compara contra **los clientes de los otros clusters elegidos**')));
  // Con «Contra: todos», lo de siempre, y sin aviso de la base.
  const t = CAT.correrHerramienta('calor', FC, { unidad: 'clusters', clustersSel: ['1', '2'] }, { clusters: CL });
  assert.ok(t.notas.some((n) => n.startsWith('Cada cluster se compara contra **los clientes que no están en él**')));
  assert.ok(!t.avisos.some((a) => a.includes('sólo entre los clusters elegidos')));
});

test('clusters (V1168): con un solo cluster elegido, el vacío dice la causa de verdad y pide elegir otro arriba, no «armá otro cluster»', () => {
  // Uno = {A}, Dos = {B}, Cuatro = {ZZ}, que no tiene remitos; C en ninguno. A llevó sólo CEREZA (110);
  // B y C, DAMASCO (100 y 90). Nadie de afuera de Uno llevó CEREZA.
  const cls = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }, { id: 4, nombre: 'Cuatro', claves: ['ZZ'] }];
  const f = [R({ cliente: 'A', familia: 'CEREZA', producto: 'CAJA 2', envase: 'CAJA 2 KG', precio: 110 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 90 })];
  const con = (opc) => correr(f, { unidad: 'clusters', clusters: cls, ...opc }).r;
  // Sólo Uno, contra todos: hay dos clientes afuera (B, de Dos, y C), así que no es «nadie afuera de él»
  // ni hay que armar otro cluster (Dos existe: se sacó arriba). Es que nadie de afuera llevó CEREZA.
  const uno = con({ clustersSel: ['1'] });
  assert.equal(uno.vacio.texto, '«Uno» es el único cluster elegido con remitos en lo que se está mirando, y nadie de afuera del cluster llevó lo mismo en el mismo momento: no hay con quién compararlo. Elegí arriba otro cluster, o probá con «el mismo mes» o con más fechas.');
  // Con Uno y Cuatro (sin remitos) elegidos es lo mismo: ya hay dos elegidos, así que no puede pedir «al
  // menos dos» (lo decía).
  assert.equal(con({ clustersSel: ['1', '4'] }).vacio.texto, uno.vacio.texto);
  // DAMASCO, que llevaron sólo B y C (de afuera), no es columna ni se avisa: sólo CEREZA, la de Uno.
  assert.ok(uno.tabla.includes('>CEREZA</th>'));
  assert.ok(!uno.tabla.includes('DAMASCO') && !uno.avisos.some((a) => a.includes('DAMASCO')), uno.avisos.join(' | '));
  // El único elegido no tiene remitos en lo que se mira, y eso es lo que se dice. No «todo sin precio
  // todavía» (B y C tienen precio): antes se sumaba el precio de los elegidos, y sumar nada da 0.
  const cuatro = con({ clustersSel: ['4'] });
  assert.equal(cuatro.vacio.texto, '«Cuatro», el único elegido arriba, no tiene remitos en lo que se está mirando. Elegí arriba otro cluster, o probá con otras fechas.');
  assert.ok(!cuatro.tabla.includes('DAMASCO') && !cuatro.tabla.includes('CEREZA'));
  // Y no se repite abajo, como aviso, lo que ya dice el vacío.
  assert.ok(!cuatro.avisos.some((a) => a.includes('no tiene remitos')), cuatro.avisos.join(' | '));
  // Con «Contra: sólo los clusters elegidos» también: lo que pasa es que no tiene remitos, y comparar
  // contra todos no lo arregla (antes pedía eso).
  const cuatroE = con({ clustersSel: ['4'], base: 'elegidos' });
  assert.equal(cuatroE.vacio.texto, cuatro.vacio.texto);
  assert.ok(!cuatroE.avisos.some((a) => a.includes('no tiene remitos')), cuatroE.avisos.join(' | '));
  // Lo mismo con sólo «Sin cluster» y ningún cliente suelto en las fechas (D compró en octubre).
  const sinSueltos = FC.slice(0, 3).concat(R({ cliente: 'D', fecha: '2026-10-06', precio: 100 }));
  const sin = correr(sinSueltos, conClusters({ clustersSel: ['sin'], desde: '2026-11-01' })).r;
  assert.equal(sin.vacio.texto, '«Sin cluster», el único elegido arriba, no tiene remitos en lo que se está mirando. Elegí arriba otro cluster, o probá con otras fechas.');
  assert.ok(!sin.tabla.includes('DAMASCO') && !/data-clave="cl:[12]"/.test(sin.tabla));
  assert.ok(!sin.avisos.some((a) => a.includes('no tiene remitos')), sin.avisos.join(' | '));
  // Contra «sólo los clusters elegidos», con uno solo: elegir más arriba, o comparar contra todos.
  assert.equal(con({ clustersSel: ['1'], base: 'elegidos' }).vacio.texto, 'Comparando «sólo entre los clusters elegidos» hacen falta al menos dos clusters elegidos con remitos en estas fechas. Elegí arriba al menos dos clusters, o compará contra todos los demás.');
  // Con dos elegidos y uno sin remitos, ya hay dos: falta uno que tenga.
  assert.equal(con({ clustersSel: ['1', '4'], base: 'elegidos' }).vacio.texto, 'Comparando «sólo entre los clusters elegidos» hacen falta al menos dos clusters elegidos con remitos en estas fechas. Elegí arriba otro cluster que tenga remitos, o compará contra todos los demás.');
  // Un solo cluster con todos los clientes y nada sacado: no hay a quién elegir, tampoco con «sólo los
  // clusters elegidos» (ahí es lo mismo que contra todos). Ése sí pide armar otro, como siempre (antes:
  // «Elegí más clusters arriba», y no había más).
  const unico = correr(FC, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }], base: 'elegidos' }).r;
  assert.equal(unico.vacio.texto, 'Hay un solo cluster con remitos en lo que se está mirando, y nadie afuera de él: hacen falta al menos dos clusters. Armá otro cluster, o dejá algún cliente afuera (va a aparecer «Sin cluster»).');
  // «Todo sin precio» es de lo que se mira: Uno y Dos (A y B) todo sin precio lo es aunque Tres (C), que
  // se sacó, tenga precio. Que no diga «ningún cluster llevó lo mismo»: el motivo es el precio.
  const sp = [R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 }), R({ cliente: 'C', precio: 80 }), R({ cliente: 'E', precio: 90 })];
  const clsP = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }, { id: 3, nombre: 'Tres', claves: ['C'] }];
  assert.match(correr(sp, { unidad: 'clusters', clusters: clsP, clustersSel: ['1', '2'] }).r.vacio.texto, /^Todo lo que hay en lo que se está mirando está sin precio todavía/);
});

test('clusters: de 320 a 1.800 px nada se sale, con nombres largos y raros', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const cls = [{ id: 1, nombre: 'SUPERMERCADOS DEL GRAN BUENOS AIRES Y ALREDEDORES ' + malo, claves: ['A', 'B'] }, { id: 2, nombre: malo, claves: ['B', 'C'] }];
  for (const W of [320, 360, 720, 1400, 1800]) {
    const { r } = correr(FC, { unidad: 'clusters', clusters: cls }, {}, W);
    assert.ok(dentro(r, W) > 10);
    assert.ok(!r.svg.includes('<img') && !r.tabla.includes('<img'));
  }
});

test('los avisos concuerdan con la columna: «una familia», «un producto»', () => {
  // DAMASCO lo llevan A y B con precio (10 bultos cada uno: poca base, ningún casillero firme);
  // SANDIA, sólo A y sin precio: esa familia no se puede comparar.
  const filas = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', remito: 'R2', familia: 'SANDIA', producto: 'JAULA', envase: 'JAULA', cantidad: 7, precio: 0 })];
  const r = CALOR.dibujar(CALOR.analizar(A.armarContexto(filas), {}), { ancho: 900 });
  assert.match(r.avisos.join('\n'), /^Una familia no se pudo comparar en ningún cliente: \*\*SANDIA\*\* \(todo sin precio todavía\)/m);
  assert.ok(r.kpis.some((k) => /con base en una misma familia$/.test(k.s)), JSON.stringify(r.kpis));
  // Por producto (una familia elegida): «un producto», «un mismo producto».
  const p = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'A', remito: 'R2', producto: 'CAJA 10', envase: 'CAJA 10 KG', precio: 200 })];
  const rp = CALOR.dibujar(CALOR.analizar(A.armarContexto(p, { familia: 'DAMASCO' }), {}), { ancho: 900 });
  assert.match(rp.avisos.join('\n'), /^Un producto no se pudo comparar en ningún cliente: \*\*CAJA 10\*\*/m);
  assert.ok(rp.kpis.some((k) => /con base en un mismo producto$/.test(k.s)), JSON.stringify(rp.kpis));
  // Y con clusters, «en ningún cluster».
  const rc = CALOR.dibujar(CALOR.analizar(A.armarContexto(filas, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Uno', claves: ['A'] }] }), {}), { ancho: 900 });
  assert.match(rc.avisos.join('\n'), /^Una familia no se pudo comparar en ningún cluster: \*\*SANDIA\*\*/m);
});
