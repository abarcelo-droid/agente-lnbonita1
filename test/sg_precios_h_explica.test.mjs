// ══ COMPARADOR · «POR QUÉ PAGA DISTINTO: MEZCLA, MOMENTO Y PRECIO» (V1165) ═══════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · cada pedazo mide lo que dice: llevar la caja cara es MEZCLA, comprar en julio es
//     MOMENTO, pagar más por lo mismo la misma semana es PRECIO;
//   · mezcla + momento + precio = la diferencia por bulto, EXACTO;
//   · el precio, por todos sus bultos, es la plata de más o de menos de comparables() (la
//     misma que muestra la matriz);
//   · la vara son los demás SIN él: el cliente grande no inventa «momento»;
//   · lo sin precio cuenta en el volumen y no en el precio; lo que no se puede comparar va a
//     la tabla con su motivo; lo dudoso va hueco;
//   · el dibujo: la misma escala en las cuatro columnas, nada se sale a ningún ancho, nada de
//     lo que trae el Excel se cuela como HTML.
// Y cada frase de «Cómo se lee» que se puede verificar, verificada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const MOD = await imp('src/servicios/sg_precios_h_explica.js');
const H = MOD.default;
const CAT = await imp('src/servicios/sg_precios_herramientas.js');

// Un renglón del informe. precio por bulto; total = precio × bultos salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5 KG', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
// El lunes de la semana i, desde el 5/10/2026 (un lunes).
const sem = (i, dia = 0) => new Date(Date.UTC(2026, 9, 5 + 7 * i + dia)).toISOString().slice(0, 10);
function correr(filas, opc = {}, op = {}) {
  const ctx = A.armarContexto(filas, opc);
  const d = H.analizar(ctx, CAT.opcionesDe(H, op));
  return { ctx, d, por: Object.fromEntries(d.clientes.map((c) => [c.clave, c])) };
}
const dibujo = (d, ancho = 900, op = {}) => H.dibujar(d, { ancho, op: CAT.opcionesDe(H, op) });

// La barra de un cliente en una columna: dónde está el cero y dónde la punta. barraH empieza el
// camino en la base (el cero) y la curva de la punta va en la «Q».
function barra(svg, col, clave) {
  const re = new RegExp('<g data-col="' + col + '"><g class="cpr-m" data-tip="[^"]*" data-clave="' + clave
    + '"><path d="M([\\d.]+),[\\d.]+H[\\d.]+Q([\\d.]+),[^"]*" fill="([^"]+)"([^/]*)/>');
  const m = re.exec(svg);
  if (!m) return null;
  return { cero: Number(m[1]), punta: Number(m[2]), largo: Math.abs(Number(m[2]) - Number(m[1])), fill: m[3], hueco: /stroke=/.test(m[4]) };
}

// Un mercado chico de mentira, siempre el mismo: seis clientes, tres productos, ocho semanas,
// precios que bajan con la temporada, y una cuarta parte sin precio.
function mercado(semilla = 3) {
  const rnd = A.sorteador(semilla);
  const prods = [['DAMASCO', 'CAJA 5 KG', 20000], ['DAMASCO', 'CAJA 10 KG', 34000], ['MELON', 'JAULA', 12000]];
  const filas = [];
  for (let w = 0; w < 8; w++) {
    for (const cli of ['A', 'B', 'C', 'D', 'E', 'F']) {
      for (const [familia, producto, base] of prods) {
        if (rnd() < 0.35) continue;
        const q = 1 + Math.floor(rnd() * 40);
        const precio = rnd() < 0.25 ? 0 : Math.round(base * (1.3 - w * 0.06) * (0.85 + rnd() * 0.3));
        filas.push(R({ cliente: cli, remito: cli + w + producto, fecha: sem(w, Math.floor(rnd() * 5)), familia, producto, cantidad: q, precio }));
      }
    }
  }
  return filas;
}

// ── lo que mide cada pedazo ─────────────────────────────────────────────────────────
test('la MEZCLA: el que lleva la caja cara «paga más por bulto», y es toda mezcla', () => {
  // A lleva sólo la caja de 10 (200) y B sólo la de 5 (100); C lleva las dos al MISMO precio.
  const { d, por } = correr([
    R({ cliente: 'A', producto: 'CAJA 10 KG', precio: 200 }), R({ cliente: 'C', producto: 'CAJA 10 KG', precio: 200 }),
    R({ cliente: 'B', producto: 'CAJA 5 KG', precio: 100 }), R({ cliente: 'C', producto: 'CAJA 5 KG', precio: 100 }),
  ]);
  // A pagó 200 por bulto; los demás (B y C: 10×100 + 10×200 + 10×100 en 30 bultos), 133,33.
  cerca(por.A.pc, 200);
  cerca(por.A.pd, 4000 / 30);
  cerca(por.A.dif, 200 - 4000 / 30);
  cerca(por.A.mezcla, por.A.dif);
  cerca(por.A.momento, 0);
  cerca(por.A.precio, 0);
  // B, al revés: lleva la barata, y también es toda mezcla.
  cerca(por.B.mezcla, 100 - 5000 / 30);
  cerca(por.B.precio, 0);
  // C lleva de las dos como los demás: no hay nada que explicar.
  cerca(por.C.dif, 0);
  cerca(por.C.mezcla, 0);
  // De las diferencias por bulto entre clientes, el 100% es mezcla.
  cerca(d.participacion.mezcla, 1);
  assert.match(MOD.mezclaTxt(por.A.mezclaPor), /^lleva más DAMASCO · CAJA 10 KG que los demás \(100% de sus bultos; en los demás, 33%\), que vale más que el bulto promedio$/);
});

test('el MOMENTO: el que compra en julio, cuando todo vale más, «paga más», y es todo momento', () => {
  const { d, por } = correr([
    R({ cliente: 'A', fecha: '2026-07-07', precio: 300 }), R({ cliente: 'C', fecha: '2026-07-08', precio: 300 }),
    R({ cliente: 'B', fecha: '2026-12-01', precio: 100 }), R({ cliente: 'C', fecha: '2026-12-02', precio: 100 }),
  ]);
  // Los demás de A (B y C): 1.000 + 3.000 + 1.000 en 30 bultos = 166,67, y el mismo producto
  // a precio de ellos en toda la temporada también 166,67: no hay mezcla. En su semana, los
  // demás pagaron 300.
  cerca(por.A.pd, 5000 / 30);
  cerca(por.A.mezcla, 0);
  cerca(por.A.momento, 300 - 5000 / 30);
  cerca(por.A.precio, 0);
  cerca(por.B.momento, 100 - 7000 / 30);
  cerca(d.participacion.momento, 1);
  assert.equal(por.A.momentoMes, '2026-07');
  assert.equal(MOD.momentoTxt(por.A), 'compra cuando lo mismo vale más, sobre todo en julio 2026');
  assert.equal(MOD.momentoTxt(por.B), 'compra cuando lo mismo vale menos, sobre todo en diciembre 2026');
});

test('el PRECIO de verdad: el que paga 10% más por lo mismo la misma semana', () => {
  const { ctx, d, por } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 })]);
  cerca(por.A.dif, 10);
  cerca(por.A.precio, 10);
  cerca(por.A.mezcla, 0);
  cerca(por.A.momento, 0);
  // Por sus 10 bultos, la misma plata de más que comparables() (y que la matriz).
  cerca(por.A.precio * por.A.qP, A.comparables(ctx).get('A').brecha);
  cerca(por.A.precio * por.A.qP, 100);
  cerca(d.participacion.precio, 1);
});

test('el promedio por bulto ENGAÑA: paga más por bulto y menos por lo mismo', () => {
  // B y C llevan mitad caja de 10 (30.000) y mitad caja de 5 (15.000). A lleva 80% de la cara
  // y paga 5% menos por cada una, tres semanas seguidas.
  const f = [];
  for (let w = 0; w < 3; w++) {
    f.push(R({ cliente: 'A', remito: 'a1' + w, fecha: sem(w), producto: 'CAJA 10 KG', cantidad: 16, precio: 28500 }));
    f.push(R({ cliente: 'A', remito: 'a2' + w, fecha: sem(w), producto: 'CAJA 5 KG', cantidad: 4, precio: 14250 }));
    for (const c of ['B', 'C']) {
      f.push(R({ cliente: c, remito: c + '1' + w, fecha: sem(w), producto: 'CAJA 10 KG', cantidad: 10, precio: 30000 }));
      f.push(R({ cliente: c, remito: c + '2' + w, fecha: sem(w), producto: 'CAJA 5 KG', cantidad: 10, precio: 15000 }));
    }
  }
  const { d, por } = correr(f);
  const a = por.A;
  // Por bulto: (16 × 28.500 + 4 × 14.250) / 20 = 25.650; los demás, 22.500: +3.150.
  cerca(a.pc, 25650);
  cerca(a.pd, 22500);
  cerca(a.dif, 3150);
  // Su mezcla a precio de los demás: (16 × 30.000 + 4 × 15.000) / 20 = 27.000 → +4.500.
  cerca(a.mezcla, 4500);
  cerca(a.momento, 0);
  // Y por lo mismo paga 5% menos: −1.350 por bulto, −81.000 en sus 60 bultos.
  cerca(a.precio, -1350);
  cerca(a.indice, 95);
  cerca(a.brecha, -81000);
  assert.equal(a.solido, true, 'paga 5% menos todas las semanas: es firme');
  // Y el espejo: B (y C, igual) lleva mitad y mitad, más barato que los demás (que tienen el 65%
  // de caja cara, por A), así que «paga menos por bulto»; pero los demás tienen el descuento de
  // A adentro, y por lo mismo B paga MÁS. Los demás de B: A y C, 2.889.000 en 120 bultos.
  const prefCara = (48 * 28500 + 30 * 30000) / 78, prefBarata = (12 * 14250 + 30 * 15000) / 42;
  cerca(por.B.pd, 2889000 / 120);
  cerca(por.B.mezcla, (prefCara + prefBarata) / 2 - 2889000 / 120);
  cerca(por.B.precio, 22500 - (prefCara + prefBarata) / 2);
  assert.ok(por.B.dif < 0 && por.B.precio > 0);
  assert.deepEqual(d.vueltas, ['A', 'B', 'C']);
  assert.equal(d.parece, 'A');
  assert.equal(d.pareceMenos, 'B');
  // El caso más grande: A, que es el que más plata «mueve» la mezcla (4.500 × 60 bultos).
  assert.equal(d.caso, 'A');
  // Lo que más empuja la mezcla: la caja de 10 (lleva 80%; los demás, 50%).
  assert.equal(a.mezclaPor.item, 'DAMASCO|CAJA 10 KG');
  cerca(a.mezclaPor.wc, 0.8);
  cerca(a.mezclaPor.wo, 0.5);
  const r = dibujo(d, 1200);
  const k = r.kpis.find((x) => x.t === 'Parece que paga más, y no');
  assert.equal(k.v, 'A');
  assert.equal(k.s, 'paga $ 3.150 más por bulto que los demás, pero por lo mismo paga 5,0% menos');
  assert.equal(r.notas[0], '**El promedio por bulto engaña.** A pagó $ 25.650 por bulto, $ 3.150 más que los demás (+14,0%).'
    + ' La mezcla le sube el bulto $ 4.500: lleva más DAMASCO · CAJA 10 KG que los demás (80% de sus bultos; en los demás, 50%), que vale más que el bulto promedio.'
    + ' Y por lo mismo, la misma semana, paga 5,0% menos que los demás (-$ 1.350 por bulto): parece que paga más y paga menos.');
  assert.match(r.notas[1], /En \*\*3 de 3 clientes\*\* el promedio por bulto dice lo contrario/);
});

test('una vuelta de centavos no es «parece que paga más, y no»: hace falta más de un 1% de cada lado', () => {
  // B y C: 10 cajas de 10 a 100 y 10 de 5 a 50 por semana. A lleva una caja cara de más y la
  // paga 99,9: por bulto le da +1,14 (1,5%) y por lo mismo −0,05 (0,07%). B, al revés: −0,58
  // (0,8%) por bulto y unos centavos de más por lo mismo. Signos opuestos, pero es ruido.
  const f = [];
  for (let w = 0; w < 3; w++) {
    f.push(R({ cliente: 'A', remito: 'a1' + w, fecha: sem(w), producto: 'CAJA 10 KG', cantidad: 11, precio: 99.9 }));
    f.push(R({ cliente: 'A', remito: 'a2' + w, fecha: sem(w), producto: 'CAJA 5 KG', cantidad: 10, precio: 50 }));
    for (const c of ['B', 'C']) {
      f.push(R({ cliente: c, remito: c + '1' + w, fecha: sem(w), producto: 'CAJA 10 KG', cantidad: 10, precio: 100 }));
      f.push(R({ cliente: c, remito: c + '2' + w, fecha: sem(w), producto: 'CAJA 5 KG', cantidad: 10, precio: 50 }));
    }
  }
  const { d, por } = correr(f);
  cerca(por.A.dif, 1598.9 / 21 - 75);
  cerca(por.A.precio, (1598.9 - 1600) / 21);
  assert.ok(por.A.dif > 0 && por.A.precio < 0 && !por.A.pocaBase, 'los signos van al revés, con base');
  assert.ok(por.B.dif < 0 && por.B.precio > 0 && Math.abs(por.B.dif) < 0.01 * por.B.pd);
  assert.deepEqual(d.vueltas, []);
  assert.equal(d.parece, null);
  assert.equal(d.pareceMenos, null);
  const k = dibujo(d, 1200).kpis[3];
  assert.equal(k.t, 'El promedio por bulto');
  assert.equal(k.v, 'No engaña');
});

test('mezcla + momento + precio = la diferencia por bulto, EXACTO; y el precio por sus bultos es la plata de comparables()', () => {
  for (const momento of ['semana', 'dia', 'mes', 'periodo']) {
    for (const semilla of [3, 8, 21]) {
      const { ctx, d } = correr(mercado(semilla), { momento });
      const comp = A.comparables(ctx, momento, 'todos', ctx.minOtros);
      assert.ok(d.clientes.length >= 4, momento + ': hay clientes para explicar');
      for (const c of d.clientes) {
        cerca(c.mezcla + c.momento + c.precio, c.dif, 1e-6);
        cerca(c.dif, c.pc - c.pd, 1e-6);
        cerca(c.precio * c.qP, comp.get(c.clave).brecha, 1e-4);
        cerca(c.indice, comp.get(c.clave).indice, 1e-9);
      }
    }
  }
});

test('lo que se dice de la mezcla («lleva más X») sale de aportes que suman exacto la mezcla', () => {
  // El aporte de cada producto: (su parte − la de los demás) × (lo que vale − el bulto promedio
  // de los demás). Se rearma acá con TODOS los productos y tiene que dar la mezcla.
  const { ctx, por } = correr(mercado(5));
  const P = A.celdas(ctx, 'periodo', 'todos');
  const qT = A.sumar([...A.porCliente(ctx).values()], (y) => y.qP);
  for (const c of Object.values(por)) {
    let s = 0;
    for (const cel of P.values()) {
      const x = cel.cli.get(c.clave);
      const mio = x && x.qP > 0 ? x : null;
      const ref = A.referenciaEnCelda(cel, c.clave, { base: 'todos', minOtros: 1 });
      const pref = ref ? ref.precio : mio ? mio.imp / mio.qP : null;
      if (pref == null) continue;
      const qO = qT - c.qP;
      s += ((mio ? mio.qP : 0) / c.qP - (cel.tot.qP - (mio ? mio.qP : 0)) / qO) * (pref - c.pd);
    }
    cerca(s, c.mezcla, 1e-6);
    // Y el que se nombra empuja para el mismo lado que la mezcla.
    if (c.mezclaPor) assert.equal(Math.sign(c.mezclaPor.aporte), Math.sign(c.mezcla));
  }
});

test('el mes del momento: una semana es del mes de su jueves (mesDe de la base); un día, el suyo', () => {
  // A compra caro sólo la semana del lunes 30/11 al domingo 6/12 (el lunes, en noviembre); B y C
  // compran también una semana barata de octubre.
  const f = [R({ cliente: 'A', fecha: '2026-11-30', precio: 300 }), R({ cliente: 'C', fecha: '2026-11-30', precio: 300 }),
    R({ cliente: 'B', fecha: '2026-10-05', precio: 100 }), R({ cliente: 'C', fecha: '2026-10-06', precio: 100 })];
  const sem_ = correr(f).por.A;
  assert.ok(sem_.momento > 0);
  assert.equal(sem_.momentoMes, A.mesDe('2026-11-30'));
  assert.equal(sem_.momentoMes, '2026-12', 'del lunes 30/11 al domingo 6/12: diciembre');
  assert.equal(MOD.momentoTxt(sem_), 'compra cuando lo mismo vale más, sobre todo en diciembre 2026');
  assert.equal(correr(f, { momento: 'dia' }).por.A.momentoMes, '2026-11', 'por día, el 30/11 es de noviembre');
  assert.ok(!('mesDe' in MOD), 'sin copia propia de mesDe');
});

test('lo mismo es el producto EN SU ENVASE: llevar la caja de 10 kg o la de 5 del mismo producto es mezcla', () => {
  // Hecho a mano, un producto en dos envases y una sola semana. A lleva la caja de 10 kg a 200, B
  // la de 5 kg a 100, C las dos al mismo precio que ellos («CAJA CARTON 10KG» es la de 10 kg).
  const f = [R({ cliente: 'A', producto: 'DAMASCO', envase: 'CAJA 10 KG', precio: 200 }),
    R({ cliente: 'C', producto: 'DAMASCO', envase: 'CAJA CARTON 10KG', precio: 200 }),
    R({ cliente: 'B', producto: 'DAMASCO', envase: 'CAJA 5 KG', precio: 100 }),
    R({ cliente: 'C', producto: 'DAMASCO', envase: 'CAJA 5KG.', precio: 100 })];
  const { por } = correr(f);
  // A: 200 por bulto; los demás (B y C) 4.000 / 30 = 133,33. Todo mezcla de envase.
  cerca(por.A.dif, 200 - 4000 / 30);
  cerca(por.A.mezcla, por.A.dif);
  cerca(por.A.momento, 0);
  cerca(por.A.precio, 0);
  // C lleva de las dos como los demás y paga lo mismo: nada que explicar (si se mezclaran los
  // envases, salía mezcla −50 y momento +50 en una sola semana).
  cerca(por.C.dif, 0);
  cerca(por.C.mezcla, 0);
  cerca(por.C.momento, 0);
  // Y el texto nombra el envase, porque ese producto viene en dos.
  assert.equal(MOD.mezclaTxt(por.A.mezclaPor), 'lleva más DAMASCO · DAMASCO en CAJA 10 KG que los demás (100% de sus bultos; en los demás, 33%), que vale más que el bulto promedio');
});

test('el aviso del mes y del período lo da la herramienta (avisaMomento), más preciso, y una sola vez', () => {
  assert.equal(H.avisaMomento, true);
  const filas = mercado(3);
  const av = (momento) => CAT.correrHerramienta('explica', filas, { momento }, { ancho: 900 }).avisos;
  const mes = av('mes');
  assert.ok(mes.some((a) => /^Comparando \*\*el mismo mes\*\*, «por el momento» separa sólo un mes de otro/.test(a)));
  assert.ok(!mes.includes(CAT.AVISO_MOMENTO.mes), 'sin el del catálogo repetido');
  const per = av('periodo');
  assert.ok(per.some((a) => /^Comparando \*\*todo el período junto\*\* no se puede separar el momento/.test(a)));
  assert.ok(!per.includes(CAT.AVISO_MOMENTO.periodo));
  for (const m of ['semana', 'dia']) assert.ok(!av(m).some((a) => /el mismo mes\*\*|todo el período junto\*\*/.test(a)), m + ': no avisa del mes');
});

test('el provisorio (más de la mitad sin precio) va hueco y lo dicen la tabla y el globito, como en la matriz', () => {
  // A: cada semana 10 bultos a 120 y 30 sin precio (75% sin precio); B y C, 10 a 100.
  const f = [];
  for (let w = 0; w < 4; w++) {
    f.push(R({ cliente: 'A', remito: 'a' + w, fecha: sem(w), precio: 120 }));
    f.push(R({ cliente: 'A', remito: 'z' + w, fecha: sem(w), cantidad: 30, precio: 0, total: 0 }));
    for (const c of ['B', 'C']) f.push(R({ cliente: c, remito: c + w, fecha: sem(w), precio: 100 }));
  }
  const { ctx, d, por } = correr(f);
  const o = A.comparables(ctx, 'semana', 'todos').get('A');
  assert.equal(o.provisorio, true);
  assert.equal(o.pocaBase, false);
  assert.equal(o.firme, true, 'paga 20% más todas las semanas');
  assert.equal(por.A.provisorio, true);
  assert.equal(por.A.solido, false);
  const r = dibujo(d, 1400);
  assert.equal(barra(r.svg, 'precio', 'A').hueco, true);
  assert.match(r.tabla, /data-clave="A"[\s\S]*?>Provisorio<\/td>/);
  assert.match(dibujo(d, 720).tabla, /data-clave="A"[\s\S]*?provisorio<\/small>/);
  // El globito de la barra de precio y el del nombre lo dicen con el % sin precio.
  assert.match(r.svg, /⚠ Provisorio: 75% de sus bultos todavía no tiene precio/);
  assert.match(r.svg, /data-tip="A&#10;Por bulto pagó[^"]*⚠ Provisorio: 75%/);
});

test('el globito del precio es el de la base: su margen (95%), su base y el momento elegido', () => {
  const { ctx, d } = correr(mercado(3), { momento: 'dia' });
  const c = d.clientes.find((x) => x.ic);
  const o = A.comparables(ctx, 'dia', 'todos').get(c.clave);
  assert.equal(o.ic.nivel, 0.95);
  const r = dibujo(d, 1400);
  const tip = new RegExp('<g data-col="precio"><g class="cpr-m" data-tip="([^"]*)" data-clave="' + c.clave + '"').exec(r.svg)[1];
  assert.ok(tip.includes('Margen de error: entre ' + A.fmtIndice(o.ic.lo) + ' y ' + A.fmtIndice(o.ic.hi)));
  assert.ok(tip.includes(A.unidadCelda('dia', o.celdas.length)), 'dice «productos-día», no «productos-semana»');
  // Y en ningún lado un margen escrito a mano.
  const fuente = H.dibujar.toString() + H.analizar.toString() + H.comoSeLee.join(' ');
  assert.ok(!/90 ?%|9 de cada 10|1[.,]645/.test(fuente + r.svg + r.tabla + r.notas.join(' ') + r.avisos.join(' ')));
});

// ── contra quién ────────────────────────────────────────────────────────────────────
test('la vara son los DEMÁS, sin él: el cliente grande no inventa «momento»', () => {
  // A lleva 1.000 bultos a 90 y B y C 10 cada uno a 100, una sola semana y un solo producto. No
  // hay momento posible. Contra el promedio de TODOS (92.000 / 1.020 = 90,2) A habría dado
  // «+9,8 por el momento»; contra los demás (100), cero.
  const { d, por } = correr([R({ cliente: 'A', cantidad: 1000, precio: 90 }), R({ cliente: 'B', precio: 100 }), R({ cliente: 'C', precio: 100 })]);
  cerca(por.A.pd, 100);
  cerca(por.A.dif, -10);
  cerca(por.A.mezcla, 0);
  cerca(por.A.momento, 0);
  cerca(por.A.precio, -10);
  // El promedio de todos se sigue mostrando (al pie de la tabla), pero no es la vara.
  cerca(d.general.precio, 92000 / 1020);
  assert.match(dibujo(d, 1200).tabla, /Promedio de todos los clientes<\/td><td style="text-align:right">1\.020<\/td><td style="text-align:right">\$ 90<\/td>/);
});

test('«Contra» no se usa en esta herramienta: con «sólo los elegidos» da lo mismo que contra todos', () => {
  const filas = mercado(4);
  const todos = correr(filas).d;
  const eleg = correr(filas, { base: 'elegidos', seguidos: ['A', 'B'] }).d;
  const num = (d) => d.clientes.map((c) => [c.clave, c.dif, c.mezcla, c.momento, c.precio]);
  assert.deepEqual(num(eleg), num(todos));
  assert.deepEqual(H.usa, ['momento']);
});

test('«todo el período junto»: el momento no se puede separar (da cero) y se avisa', () => {
  const filas = [R({ cliente: 'A', fecha: '2026-07-07', precio: 300 }), R({ cliente: 'C', fecha: '2026-07-08', precio: 300 }),
    R({ cliente: 'B', fecha: '2026-12-01', precio: 100 }), R({ cliente: 'C', fecha: '2026-12-02', precio: 100 })];
  const { d, por } = correr(filas, { momento: 'periodo' });
  for (const c of d.clientes) cerca(c.momento, 0);
  // Lo de julio queda adentro del precio: por eso no es la manera de comparar.
  cerca(por.A.precio, por.A.dif);
  assert.ok(dibujo(d).avisos.some((a) => /todo el período junto\*\* no se puede separar el momento/.test(a)));
  assert.ok(!dibujo(correr(filas).d).avisos.some((a) => /todo el período/.test(a)));
});

// ── lo que no tiene precio, lo que no se puede comparar, lo dudoso ───────────────────
test('lo sin precio cuenta en el volumen y nunca en un precio', () => {
  const { por } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'A', remito: 'R2', cantidad: 90, precio: 0, total: 0 }),
    R({ cliente: 'B', precio: 100 })]);
  assert.equal(por.A.q, 100);
  assert.equal(por.A.qP, 10);
  assert.equal(por.A.qSin, 90);
  cerca(por.A.pc, 110);
  cerca(por.A.precio, 10);
});

test('un bulto que nadie más llevó en ese momento: va entero al momento, la barra va hueca, y la suma sigue cerrando', () => {
  // Semana 1: A 10 a 110 y B 10 a 100. Semana 2: A 40 a 120, solo.
  const { d, por } = correr([R({ cliente: 'A', fecha: sem(0), precio: 110 }), R({ cliente: 'B', fecha: sem(0), precio: 100 }),
    R({ cliente: 'A', remito: 'R2', fecha: sem(1), cantidad: 40, precio: 120 })]);
  const a = por.A;
  // A pagó (1.100 + 4.800) / 50 = 118 por bulto; los demás, 100.
  cerca(a.pc, 118);
  cerca(a.pd, 100);
  cerca(a.mezcla, 0);
  // Lo de la semana 2 no se puede partir: va entero a «momento» ((4.800 − 100 × 40) / 50 = 16)...
  cerca(a.momento, 16);
  cerca(a.sinComp, 16);
  assert.equal(a.qSinComp, 40);
  // ...y el precio es sólo lo comparable: 100 de más en la semana 1, repartidos en 50 bultos.
  cerca(a.precio, 2);
  cerca(a.precio * a.qP, a.brecha);
  cerca(a.cobertura, 0.2);
  const r = dibujo(d, 900);
  assert.equal(barra(r.svg, 'momento', 'A').hueco, true, 'con 80% sin comparar, el momento va hueco');
  assert.equal(barra(r.svg, 'momento', 'B').hueco, false);
  const aviso = r.avisos.find((x) => /no tuvo con quién compararse la misma semana/.test(x));
  assert.ok(aviso);
  // Sugiere la ventana que sigue, más ancha, y no la que ya está elegida.
  assert.match(aviso, /Con «el mismo mes» se separa mejor\.$/);
  assert.match(r.tabla, /80% sin comparar/);
  const porDia = dibujo(correr([R({ cliente: 'A', fecha: sem(0), precio: 110 }), R({ cliente: 'B', fecha: sem(0), precio: 100 }),
    R({ cliente: 'A', remito: 'R2', fecha: sem(1), cantidad: 40, precio: 120 })], { momento: 'dia' }).d, 900);
  assert.ok(porDia.avisos.some((x) => /compararse el mismo día: .* Con «la misma semana» se separa mejor\.$/.test(x)));
});

test('el precio va HUECO si tiene poca base o puede ser casualidad (como en la matriz), y lleno si es firme', () => {
  const f = [];
  for (let w = 0; w < 6; w++) {
    f.push(R({ cliente: 'FIRME', remito: 'f' + w, fecha: sem(w), cantidad: 20, precio: 112 }));
    f.push(R({ cliente: 'OTRO', remito: 'o' + w, fecha: sem(w), cantidad: 20, precio: 100 }));
    f.push(R({ cliente: 'OTRO2', remito: 'p' + w, fecha: sem(w), cantidad: 20, precio: 100 }));
  }
  f.push(R({ cliente: 'CHICO', remito: 'c', fecha: sem(0), cantidad: 3, precio: 130 }));
  const { d, por } = correr(f);
  assert.equal(por.FIRME.solido, true);
  assert.equal(por.CHICO.pocaBase, true);
  const r = dibujo(d, 1200);
  const firme = barra(r.svg, 'precio', 'FIRME');
  assert.equal(firme.fill, A.COLOR.mas);
  assert.equal(firme.hueco, false);
  const chico = barra(r.svg, 'precio', 'CHICO');
  assert.equal(chico.hueco, true);
  assert.equal(chico.fill, '#fff');
  assert.match(r.tabla, /data-clave="CHICO"[\s\S]*?Poca base<\/td>/);
  assert.match(r.tabla, /data-clave="FIRME"[\s\S]*?Firme<\/td>/);
  assert.ok(!r.avisos.some((x) => /huecas/.test(x)), 'una hueca de cuatro no es para avisar');
  // Con base de sobra pero una semana 25% arriba y otra 15% abajo: paga 5% más, y puede ser casualidad.
  const g = [];
  for (let w = 0; w < 4; w++) {
    g.push(R({ cliente: 'CASUAL', remito: 'x' + w, fecha: sem(w), cantidad: 10, precio: w % 2 ? 85 : 125 }));
    g.push(R({ cliente: 'B', remito: 'b' + w, fecha: sem(w), cantidad: 10, precio: 100 }));
    g.push(R({ cliente: 'C', remito: 'c' + w, fecha: sem(w), cantidad: 10, precio: 100 }));
  }
  const cas = correr(g);
  cerca(cas.por.CASUAL.indice, 105);
  assert.equal(cas.por.CASUAL.pocaBase, false);
  assert.equal(cas.por.CASUAL.firme, false);
  const rc = dibujo(cas.d, 1200);
  assert.equal(barra(rc.svg, 'precio', 'CASUAL').hueco, true);
  assert.equal(barra(rc.svg, 'precio', 'CASUAL').fill, '#fff');
  assert.match(rc.tabla, /data-clave="CASUAL"[\s\S]*?Puede ser casualidad<\/td>/);
  // Si son huecas más de la mitad, se avisa, sugiriendo una ventana más ancha que la elegida.
  const chicos = [R({ cliente: 'A', precio: 110, cantidad: 5 }), R({ cliente: 'B', precio: 100, cantidad: 5 }), R({ cliente: 'C', precio: 105, cantidad: 5 })];
  assert.ok(dibujo(correr(chicos).d).avisos.includes('Más de la mitad de las barras de precio son **huecas** (poca base o diferencia que puede ser casualidad). Con más fechas, o con «el mismo mes», la comparación se afirma.'));
  assert.ok(dibujo(correr(chicos, { momento: 'mes' }).d).avisos.includes('Más de la mitad de las barras de precio son **huecas** (poca base o diferencia que puede ser casualidad). Con más fechas la comparación se afirma.'));
});

test('el que no se puede explicar no desaparece: va a la tabla con su motivo, y el gráfico lo dice', () => {
  const { d } = correr([R({ cliente: 'A', precio: 110 }), R({ cliente: 'B', precio: 100 }),
    R({ cliente: 'SOLO', producto: 'RARO', precio: 999 }), R({ cliente: 'CONSIG', precio: 0, total: 0 })]);
  const motivos = Object.fromEntries(d.afuera.map((a) => [a.clave, a.motivo]));
  assert.equal(motivos.SOLO, 'nadie más llevó lo mismo la misma semana');
  assert.equal(motivos.CONSIG, 'todo sin precio todavía');
  for (const ancho of [1200, 700, 360]) {
    const r = dibujo(d, ancho);
    assert.match(r.tabla, /SOLO[\s\S]*nadie más llevó lo mismo/);
    assert.match(r.tabla, /CONSIG[\s\S]*todo sin precio todavía/);
  }
  // En la tabla completa el motivo va en una columna angosta: si se corta, se lee en el globito.
  assert.match(dibujo(d, 1200).tabla, /title="SOLO: nadie más llevó lo mismo la misma semana">nadie más llevó lo mismo la misma semana<\/td>/);
  assert.match(dibujo(d, 1200).svg, /2 clientes no se pueden explicar/);
});

test('sin datos, un solo cliente, todo sin precio, nadie comparable: se dice por qué', () => {
  const v = (filas, opc) => dibujo(correr(filas, opc).d).vacio;
  assert.equal(v([]).titulo, 'No hay remitos para explicar');
  assert.equal(v([R({ cliente: 'A' }), R({ cliente: 'A', remito: 'R2', fecha: '2026-11-10' })]).titulo, 'Hace falta más de un cliente con precio');
  const sin = dibujo(correr([R({ cliente: 'A', precio: 0, total: 0 }), R({ cliente: 'B', precio: 0, total: 0 })]).d);
  assert.equal(sin.vacio.titulo, 'Todavía no hay precios para explicar');
  assert.match(sin.tabla, /todo sin precio todavía/, 'y los clientes están en la tabla con el motivo');
  const dos = [R({ cliente: 'A', producto: 'X' }), R({ cliente: 'B', producto: 'Y' })];
  const nadie = dibujo(correr(dos).d);
  assert.equal(nadie.vacio.titulo, 'Nadie se puede comparar');
  // Sugiere una ventana más ancha que la elegida, nunca la misma.
  assert.match(nadie.vacio.texto, /ninguno llevó lo mismo la misma semana que otro\. Probá con «el mismo mes» o con más fechas\.$/);
  assert.match(dibujo(correr(dos, { momento: 'dia' }).d).vacio.texto, /Probá con «la misma semana»/);
  assert.match(dibujo(correr(dos, { momento: 'mes' }).d).vacio.texto, /Probá con más fechas, o con «todo el período junto»/);
  assert.match(dibujo(correr(dos, { momento: 'periodo' }).d).vacio.texto, /Probá con más fechas u otra familia\.$/);
  // Y la tabla de los que quedaron afuera, en % (sin anchos fijos que la rompan a 320 px).
  const ws = [...nadie.tabla.matchAll(/<col style="width:([\d.]+)%">/g)].map((m) => Number(m[1]));
  assert.equal(ws.length, 4);
  cerca(ws.reduce((a, b) => a + b, 0), 100);
  assert.ok(!/width:\d+px/.test(nadie.tabla));
});

// ── el dibujo ───────────────────────────────────────────────────────────────────────
test('las cuatro columnas tienen la MISMA escala, simétrica: el doble de plata es el doble de barra', () => {
  // Del caso «engaña»: A tiene diferencia +3.150, mezcla +4.500 y precio −1.350.
  const f = [];
  for (let w = 0; w < 3; w++) {
    f.push(R({ cliente: 'A', remito: 'a1' + w, fecha: sem(w), producto: 'CAJA 10 KG', cantidad: 16, precio: 28500 }));
    f.push(R({ cliente: 'A', remito: 'a2' + w, fecha: sem(w), producto: 'CAJA 5 KG', cantidad: 4, precio: 14250 }));
    for (const c of ['B', 'C']) {
      f.push(R({ cliente: c, remito: c + '1' + w, fecha: sem(w), producto: 'CAJA 10 KG', cantidad: 10, precio: 30000 }));
      f.push(R({ cliente: c, remito: c + '2' + w, fecha: sem(w), producto: 'CAJA 5 KG', cantidad: 10, precio: 15000 }));
    }
  }
  const { d, por } = correr(f);
  for (const ancho of [1400, 720, 360]) {
    const r = dibujo(d, ancho);
    const dif = barra(r.svg, 'dif', 'A'), mez = barra(r.svg, 'mezcla', 'A'), pre = barra(r.svg, 'precio', 'A');
    // Pesos por píxel, iguales en las tres columnas.
    const k = mez.largo / por.A.mezcla;
    cerca(dif.largo / por.A.dif, k, k * 0.02);
    cerca(pre.largo / Math.abs(por.A.precio), k, k * 0.02);
    // El cero en el medio de cada columna: lo que sube y lo que baja tienen el mismo lugar.
    const { M, panelW } = r.datos.escala;
    cerca(k, (panelW - 4) / (2 * M), k * 0.02);
    assert.ok(pre.punta < pre.cero, 'el precio que baja va para la izquierda');
    assert.ok(mez.punta > mez.cero);
  }
});

test('colores: diferencia gris pizarra, mezcla y momento azules en los dos signos, precio verde azulado o rojo', () => {
  const { d } = correr([
    R({ cliente: 'A', producto: 'CAJA 10 KG', precio: 220 }), R({ cliente: 'C', producto: 'CAJA 10 KG', precio: 200 }),
    R({ cliente: 'B', producto: 'CAJA 5 KG', precio: 90 }), R({ cliente: 'C', producto: 'CAJA 5 KG', precio: 100 }),
  ]);
  const r = dibujo(d, 1000);
  assert.equal(barra(r.svg, 'dif', 'A').fill, MOD.COLOR_DIFERENCIA);
  assert.equal(barra(r.svg, 'mezcla', 'A').fill, A.COLOR.serie[0]);
  assert.equal(barra(r.svg, 'mezcla', 'B').fill, A.COLOR.serie[0], 'la mezcla que baja también es azul: explica, no es mala');
  assert.ok(barra(r.svg, 'mezcla', 'B').punta < barra(r.svg, 'mezcla', 'B').cero);
  // El precio (hueco: con una semana hay poca base) se pinta por su borde.
  assert.match(r.svg, new RegExp('<g data-col="precio"><g class="cpr-m" data-tip="[^"]*" data-clave="A"><path d="[^"]*" fill="#fff" stroke="' + A.COLOR.mas + '"'));
  assert.match(r.svg, new RegExp('<g data-col="precio"><g class="cpr-m" data-tip="[^"]*" data-clave="B"><path d="[^"]*" fill="#fff" stroke="' + A.COLOR.menos + '"'));
  // El texto, siempre en tinta: ningún <text> del color de una serie.
  for (const m of r.svg.matchAll(/<text [^>]*fill="([^"]+)"/g)) assert.ok([A.COLOR.tinta, A.COLOR.tinta2].includes(m[1]), 'texto en ' + m[1]);
  assert.equal(r.leyenda.length, 5);
});

test('el número va sólo en la columna del precio', () => {
  const { d, por } = correr(mercado(3));
  const r = dibujo(d, 1400);
  const etiquetas = [...r.svg.matchAll(/<text [^>]*class="cpr-lbl-pt">([^<]*)<\/text>/g)].map((m) => m[1]);
  const lista = r.datos.filas;
  assert.equal(etiquetas.length, lista.length, 'a este ancho entran todas');
  for (const k of lista) assert.ok(etiquetas.includes((Math.round(por[k].precio) > 0 ? '+' : '') + A.fmtNum(por[k].precio)), 'falta el precio de ' + k);
});

test('entran los 15 de más volumen y los elegidos; los demás, en la tabla y dicho', () => {
  const f = [];
  for (let i = 0; i < 20; i++) {
    const cli = 'C' + String(i).padStart(2, '0');
    for (let w = 0; w < 3; w++) f.push(R({ cliente: cli, remito: cli + w, fecha: sem(w), cantidad: 200 - i * 9, precio: 100 + (i % 5) }));
  }
  const { d } = correr(f, { seguidos: ['C19'] });
  assert.equal(MOD.TOPE_FILAS, 15);
  const r = dibujo(d, 1200);
  assert.equal(r.datos.filas.length, 16);
  assert.ok(r.datos.filas.includes('C19'), 'el elegido entra aunque sea el más chico');
  assert.ok(!r.datos.filas.includes('C15'));
  assert.equal(r.datos.resto, 4);
  assert.match(r.svg, /Y 4 clientes más en la tabla\./);
  for (let i = 0; i < 20; i++) assert.match(r.tabla, new RegExp('data-clave="C' + String(i).padStart(2, '0') + '"'));
  // Con «Todos», entran todos y no hay nada que decir.
  const t = dibujo(d, 1200, { cuantos: 'todos' });
  assert.equal(t.datos.filas.length, 20);
  assert.ok(!/más en la tabla/.test(t.svg));
  // Cada barra y cada nombre abren la ficha del cliente.
  assert.ok((r.svg.match(/data-clave="C19"/g) || []).length >= 5);
});

test('ordenar: por volumen (de oficio), por la diferencia por bulto o por el precio de verdad', () => {
  const { d } = correr(mercado(6));
  const vol = dibujo(d, 1000).datos.filas;
  assert.deepEqual(vol, d.clientes.slice().sort((a, b) => b.vv - a.vv).map((c) => c.clave));
  const pc = A.porCliente(correr(mercado(6)).ctx);
  for (const c of d.clientes) cerca(c.vv, pc.get(c.clave).vv);
  const porPrecio = dibujo(d, 1000, { orden: 'precio' }).datos.filas.map((k) => d.clientes.find((c) => c.clave === k).precio);
  assert.deepEqual(porPrecio, porPrecio.slice().sort((a, b) => b - a));
  const porDif = dibujo(d, 1000, { orden: 'diferencia' }).datos.filas.map((k) => d.clientes.find((c) => c.clave === k).dif);
  assert.deepEqual(porDif, porDif.slice().sort((a, b) => b - a));
  assert.equal(CAT.opcionesDe(H, { orden: '<script>' }).orden, 'volumen', 'una opción rara toma el valor de oficio');
});

test('el volumen es el VALORIZADO: 10 bins de melón pesan más que 100 cajas de damasco', () => {
  // Hecho a mano. BIN lleva 10 jaulas de melón a 20.000 ($ 200.000); CAJA, 100 cajas de damasco a
  // 100 ($ 10.000). En bultos CAJA es 10 veces más grande; en lo que vale, BIN es 20 veces más.
  const f = [R({ cliente: 'BIN', familia: 'MELON', producto: 'JAULA', envase: 'JAULA', precio: 20000 }),
    R({ cliente: 'OTRO', familia: 'MELON', producto: 'JAULA', envase: 'JAULA', precio: 20000 }),
    R({ cliente: 'CAJA', cantidad: 100, precio: 100 }), R({ cliente: 'OTRO', remito: 'R2', precio: 100 })];
  const { d, por } = correr(f);
  cerca(por.BIN.vv, 200000);
  cerca(por.CAJA.vv, 10000);
  assert.deepEqual(d.clientes.map((c) => c.clave), ['OTRO', 'BIN', 'CAJA']);
  assert.deepEqual(dibujo(d, 1000).datos.filas, ['OTRO', 'BIN', 'CAJA']);
  assert.match(H.comoSeLee.join(' '), /El volumen es \*\*valorizado\*\*: cada bulto a lo que valía esa semana/);
});

test('una barra que se pasa de la escala no aplasta a las demás: llega al borde con un corte', () => {
  const e = MOD.escalaSimetrica([100, 120, -90, 110, 95, -105, 100, 98, 5000]);
  assert.equal(e.recorta, true);
  assert.ok(e.M < 5000 && e.M >= 120);
  assert.deepEqual(MOD.escalaSimetrica([100, -250]), { M: 250, recorta: false });
  assert.deepEqual(MOD.escalaSimetrica([0, 0]), { M: 1, recorta: false });
  // Y en el dibujo: la barra que se pasa llega al borde de su columna, con dos rayitas blancas.
  const { d } = correr(mercado(3));
  const k0 = d.clientes[0].clave;
  const d2 = { ...d, clientes: d.clientes.map((c) => (c.clave === k0 ? { ...c, dif: c.dif + 1e6, mezcla: c.mezcla + 1e6 } : c)) };
  const r = dibujo(d2, 1200);
  const { M, panelW, nombreW } = r.datos.escala;
  assert.ok(M < 1e5, 'la escala no se estiró por él');
  cerca(barra(r.svg, 'dif', k0).punta, nombreW + panelW - 2, 0.6);
  assert.equal((r.svg.match(/stroke="#fff" stroke-width="1.6" fill="none"\/>/g) || []).length, 2, 'un corte por cada barra que se pasa');
  assert.equal((dibujo(d, 1200).svg.match(/stroke-width="1.6" fill="none"\/>/g) || []).length, 0, 'sin nada que se pase, no hay cortes');
});

test('los títulos de las columnas se parten parejo: no queda una palabra sola abajo', () => {
  const s = 'contra lo que pagaron los demás por bulto';
  const ancho = A.anchoTexto('contra lo que pagaron los demás por', 10.5) + 2; // entra todo menos «bulto»
  assert.deepEqual(MOD.partir(s, ancho, 10.5), ['contra lo que pagaron los demás por', 'bulto'], 'de corrido');
  const [a, b] = MOD.partir(s, ancho, 10.5, 2, 1, true);
  assert.equal(a + ' ' + b, s, 'no se pierde ni se repite nada');
  assert.ok(b.split(' ').length >= 3, 'abajo quedan varias palabras: «' + b + '»');
  assert.ok(Math.abs(A.anchoTexto(a, 10.5) - A.anchoTexto(b, 10.5)) < A.anchoTexto('pagaron ', 10.5) * 1.5);
  assert.deepEqual(MOD.partir('Por el precio', 500, 12, 2, 1, true), ['Por el precio'], 'si entra en uno, va en uno');
});

test('a cualquier ancho, nada se sale del dibujo (de 320 a 1.800 px)', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  // Nombres larguísimos, de letras anchas («W», «M»: un recorte por cantidad de letras se salía) y
  // elegidos (en negrita); lo raro también en el producto y el envase.
  const nom = { A: 'DISTRIBUIDORA FRUTICOLA DEL GRAN BUENOS AIRES S.R.L.', B: malo, C: 'W'.repeat(60), D: 'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM' };
  const filas = mercado(9).map((r) => ({ ...r, cliente: nom[r.clave] || r.cliente, producto: r.familia === 'MELON' ? malo : r.producto, envase: r.familia === 'MELON' ? malo + "'" : r.envase }));
  const { d } = correr(filas, { seguidos: ['A', 'B', 'C'] });
  const des = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  for (const [pedido, W] of [[100, 320], [320, 320], [360, 360], [400, 400], [500, 500], [639, 639], [640, 640], [720, 720], [1000, 1000], [1400, 1400], [5000, 1800]]) {
    const r = dibujo(d, pedido);
    assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '"'), 'dibuja al ancho recibido');
    for (const m of r.svg.matchAll(/ (x|x1|x2|cx)="(-?[\d.]+)"/g)) {
      const v = Number(m[2]);
      assert.ok(v >= -0.5 && v <= W + 0.5, W + ' px: ' + m[0]);
    }
    for (const m of r.svg.matchAll(/<text x="(-?[\d.]+)" y="[-\d.]+" font-size="([\d.]+)" fill="[^"]*"(?: text-anchor="(\w+)")?([^>]*)>([^<]*)<\/text>/g)) {
      // La negrita (700) es un poco más ancha que lo que mide anchoTexto (semibold).
      const x = Number(m[1]), w = A.anchoTexto(des(m[5]), Number(m[2])) * (/font-weight="700"/.test(m[4]) ? 1.05 : 1);
      const x0 = m[3] === 'middle' ? x - w / 2 : m[3] === 'end' ? x - w : x;
      assert.ok(x0 >= -1 && x0 + w <= W + 1, W + ' px: se sale «' + des(m[5]) + '» (' + Math.round(x0) + ' a ' + Math.round(x0 + w) + ')');
    }
  }
});

test('nada de lo que trae el Excel se cuela como HTML: nombres con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const f = [];
  for (let w = 0; w < 4; w++) {
    f.push(R({ cliente: malo, clave: 'MALO', remito: 'm' + w, fecha: sem(w), cantidad: 30, precio: 120 }));
    f.push(R({ cliente: 'B', remito: 'b' + w, fecha: sem(w), cantidad: 30, precio: 100 }));
    f.push(R({ cliente: 'C', remito: 'c' + w, fecha: sem(w), producto: malo, envase: malo, cantidad: 30, precio: 50 }));
    f.push(R({ cliente: 'B', remito: 'd' + w, fecha: sem(w), producto: malo, envase: malo + ' 10 KG', cantidad: 30, precio: 60 }));
  }
  const { d } = correr(f, { seguidos: ['MALO'] });
  for (const ancho of [1400, 720, 360]) {
    const r = dibujo(d, ancho);
    for (const txt of [r.svg, r.tabla]) {
      assert.ok(!txt.includes('<img'), 'se coló una etiqueta');
      assert.ok(txt.includes('&lt;img'), 'el nombre está, escrito como texto');
    }
    // En el globito (data-tip) y en el title de la tabla las comillas también van escapadas.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(!/title="[^"]*"[^ >]/.test(r.tabla.replace(/title="[^"]*"/g, 'title=""')));
  }
});

test('la tabla: completa, mediana o de teléfono según el ancho, con los mismos números y sin barra lateral', () => {
  const { d, por } = correr(mercado(3));
  assert.equal(MOD.modoTabla(1400), 'completa');
  assert.equal(MOD.modoTabla(720), 'media');
  assert.equal(MOD.modoTabla(360), 'chica');
  const cols = (t) => (t.match(/<th /g) || []).length;
  const anchos = (t) => [...t.match(/<colgroup>([\s\S]*?)<\/colgroup>/)[1].matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]));
  for (const [ancho, n] of [[1400, 10], [720, 6], [360, 4]]) {
    const t = dibujo(d, ancho).tabla;
    assert.equal(cols(t), n);
    // En % y sumando 100: la tabla nunca es más ancha que su caja.
    cerca(anchos(t).reduce((s, x) => s + x, 0), 100, 1e-9);
    const c = por.B;
    assert.ok(t.includes(A.fmtNum(Math.abs(c.precio))), ancho + ': falta el precio de B');
    assert.ok(t.includes(A.fmtNum(Math.abs(c.mezcla))), ancho + ': falta la mezcla de B');
  }
});

// ── la herramienta en el catálogo ───────────────────────────────────────────────────
test('el catálogo la arma sola: grupo precio, orden 6, usa el momento, controles sanos y ya no está pendiente', () => {
  assert.equal(H.id, 'explica');
  assert.equal(H.grupo, 'precio');
  assert.equal(H.orden, 6);
  assert.ok(!('pendiente' in H));
  const c = CAT.catalogo().herramientas.find((h) => h.id === 'explica');
  assert.equal(c.pendiente, false);
  for (const k of H.controles) assert.ok(k.opciones.some((o) => o.v === k.def), k.id + ': el valor de oficio no es una opción');
  // De punta a punta, por el catálogo (con los precios raros apartados y avisados).
  const r = CAT.correrHerramienta('explica', mercado(3), { momento: 'semana' }, { ancho: 800 });
  assert.match(r.svg, /^<svg /);
  assert.ok(r.kpis.length === 4);
});

test('analizar es pura: no toca los renglones y da siempre lo mismo', () => {
  const filas = mercado(7);
  const ctx = A.armarContexto(filas);
  const antes = JSON.stringify(ctx.filas);
  const d1 = H.analizar(ctx, {});
  assert.equal(JSON.stringify(ctx.filas), antes);
  const d2 = H.analizar(A.armarContexto(mercado(7)), {});
  assert.deepEqual(JSON.parse(JSON.stringify(d1)), JSON.parse(JSON.stringify(d2)));
  assert.equal(dibujo(d1, 900).svg, dibujo(d2, 900).svg);
});

// ── «Cómo se lee», frase por frase ──────────────────────────────────────────────────
test('«Cómo se lee» dice lo que el código hace', () => {
  const lee = H.comoSeLee.join(' ');
  // «la misma escala» → test de la escala; «los demás clientes, sin él» → test de la vara.
  assert.match(lee, /misma escala/);
  assert.match(lee, /los demás clientes, sin él/);
  // «Mezcla + momento + precio suman exacto la diferencia» → test de la suma.
  assert.match(lee, /Mezcla \+ momento \+ precio suman \*\*exacto\*\* la diferencia/);
  // «la misma plata de más o de menos que la matriz» → test del precio de verdad.
  assert.match(lee, /misma plata de más o de menos que la matriz/);
  // «Entran los 15 de más volumen y los elegidos» → TOPE_FILAS.
  assert.match(lee, new RegExp('Entran los ' + MOD.TOPE_FILAS + ' de más volumen y los elegidos'));
  assert.match(lee, /volumen es \*\*valorizado\*\*/);
  // Los colores que nombra son los que pinta.
  assert.match(lee, /\(gris\)/);
  assert.match(lee, /\(azul\)/);
  assert.match(lee, /Verde azulado si paga más, rojo si paga menos/);
  // «hueca: poca base, provisorio o casualidad» → tests del hueco y del provisorio: el hueco es !solido de comparables().
  assert.match(lee, /\*\*hueca\*\* tiene poca base, más de la mitad de sus bultos sin precio todavía \(provisorio\) o una diferencia que puede ser casualidad/);
});

// ══ CLUSTERS (V1166) ═══════════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de
// un cluster o comparar clusters entre sí». El contrato: AN/specs/CLUSTERS_BASE.md.
// Hecho a mano. Una semana, dos productos, 10 bultos por renglón:
//   A: DAMASCO a 120.   B: DAMASCO a 100 y MELON a 200.   C: MELON a 180.   D: DAMASCO a 100 y MELON a 200.
//   Cluster 1 «Uno» = {A, B}; cluster 2 «Dos» = {B, C}; D en ninguno. Todos: 60 bultos, $ 9.000 ($ 150).
//   Uno: lo suyo, A y B: 30 bultos, $ 4.200 → 140 por bulto. Los demás, C y D (B NO, es suyo):
//        30 bultos, $ 4.800 → 160. Diferencia −20.
//        Su mezcla a precio de los demás: DAMASCO a 100 (D) × 20 + MELON a 190 (C y D) × 10 =
//        3.900 → 130: mezcla 130 − 160 = −30; momento 0 (una sola semana); precio 140 − 130 = +10.
//   Dos: lo suyo, B y C: 30 bultos, $ 4.800 → 160. Los demás, A y D: $ 4.200 → 140. Diferencia +20.
//        Mezcla: DAMASCO a 110 (A y D) × 10 + MELON a 200 (D) × 20 = 5.100 → 170: mezcla +30;
//        precio 160 − 170 = −10.
//   Sin cluster (D): 20 bultos, $ 3.000 → 150; los demás (A, B y C): $ 6.000 en 40 → 150. Todo 0.
const CLU = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
const MEL = { familia: 'MELON', producto: 'JAULA', envase: 'JAULA' };
const FCL = [
  R({ cliente: 'A', precio: 120 }),
  R({ cliente: 'B', precio: 100 }), R({ cliente: 'B', ...MEL, precio: 200 }),
  R({ cliente: 'C', ...MEL, precio: 180 }),
  R({ cliente: 'D', precio: 100 }), R({ cliente: 'D', ...MEL, precio: 200 }),
];
const conClu = (opc = {}) => ({ unidad: 'clusters', clusters: CLU, ...opc });

test('clusters: cada renglón es un cluster, y su diferencia por bulto se parte contra los clientes de afuera', () => {
  const { d, por } = correr(FCL, conClu());
  const ver = (k, pc, pd, mezcla, precio) => {
    const c = por[k];
    cerca(c.pc, pc); cerca(c.pd, pd); cerca(c.dif, pc - pd);
    cerca(c.mezcla, mezcla); cerca(c.momento, 0); cerca(c.precio, precio);
    cerca(c.mezcla + c.momento + c.precio, c.dif);
  };
  ver('cl:1', 140, 160, -30, 10);
  ver('cl:2', 160, 140, 30, -10);
  ver('cl:sin', 150, 150, 0, 0);
  cerca(por['cl:1'].indice, 4200 / 3900 * 100);
  cerca(por['cl:2'].indice, 4800 / 5100 * 100);
  assert.equal(por['cl:1'].nombre, 'Uno');
  assert.equal(por['cl:sin'].nombre, 'Sin cluster');
  // Lo dibujado: el clic lleva a la ficha del cluster, y las palabras son de clusters.
  const r = dibujo(d);
  assert.match(r.svg, /data-clave="cl:2"/);
  assert.match(r.svg, /<title>[^<]*de 3 clusters<\/title>/);
  assert.equal(r.kpis[0].s, 'de las diferencias por bulto entre clusters: llevan otros productos');
  assert.match(r.svg, /Cluster de 2 clientes con remitos; los demás son los clientes de afuera/);
  assert.match(dibujo(d, 1000).tabla, /title="Lo que pagaron por bulto los clientes de afuera del cluster">Los demás</);
});

test('clusters: dos clusters que comparten un cliente, ninguno se compara contra sí mismo y cada renglón cuenta una vez', () => {
  const { d, por } = correr(FCL, conClu());
  // B suma en lo suyo de los dos: 30 bultos con precio cada uno (A 10 + B 20; B 20 + C 10).
  assert.equal(por['cl:1'].qP, 30);
  assert.equal(por['cl:2'].qP, 30);
  // Pero en el total de todos, B cuenta UNA vez: 60 bultos, no 80.
  assert.equal(d.general.qP, 60);
  cerca(d.general.precio, 150);
  // «Los demás» de Uno son C y D (160): si B, que es suyo, contara, darían (9.000 − 1.200) / 50 = 156.
  cerca(por['cl:1'].pd, 160);
  cerca(por['cl:2'].pd, 140);
  // El peso del DAMASCO en los demás de Uno: D, 10 de sus 30 bultos (B no está).
  const dam = por['cl:1'].aportes.find((a) => a.item.startsWith('DAMASCO'));
  cerca(dam.wo, 10 / 30);
  assert.equal(d.compartidos, 1);
  assert.ok(dibujo(d).notas.includes('**Los demás de un cluster** son los clientes que no están en él: un cliente que está en dos clusters suma en lo de los dos, pero nunca se compara contra sí mismo y en «los demás» cuenta una sola vez. Acá hay 1 cliente que está en más de un cluster.'));
});

test('«Sólo los del cluster X» no cambia esta herramienta: compara siempre contra todos', () => {
  // No usa «Contra» (usa: ['momento']): el panel lo esconde, y lo escondido no cambia la cuenta.
  const conX = CAT.correrHerramienta('explica', FCL, { base: 'c:2' }, { clusters: CLU });
  const sinX = CAT.correrHerramienta('explica', FCL, {}, { clusters: CLU });
  assert.equal(conX.base, 'todos');
  assert.deepEqual(conX.datos.filas.slice().sort(), ['A', 'B', 'C', 'D']);
  assert.deepEqual(conX.datos.filas, sinX.datos.filas);
  assert.equal(conX.tabla, sinX.tabla);
  assert.ok(!H.usa.includes('base'));
});

test('clusters: sin clusters armados lo dice, y con un solo cluster que junta a todos pide otro', () => {
  const r0 = CAT.correrHerramienta('explica', FCL, { unidad: 'clusters' }, { clusters: [] });
  assert.equal(r0.sinClusters, 'ninguno');
  assert.equal(r0.vacio.titulo, 'Todavía no hay clusters');
  const r1 = CAT.correrHerramienta('explica', FCL, { unidad: 'clusters' }, { clusters: CLU });
  assert.equal(r1.sinClusters, undefined);
  assert.deepEqual(CAT.unidadesDe(H), ['clientes', 'clusters']);
  assert.match(r1.svg, /data-clave="cl:1"/);
  // Todos en un mismo cluster: no hay nadie afuera con quién compararlo.
  const { d } = correr(FCL, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }] });
  assert.equal(d.afuera[0].motivo, 'ningún cliente de afuera del cluster tiene precio para comparar');
  const v = dibujo(d).vacio;
  assert.equal(v.titulo, 'Hacen falta al menos dos clusters con precio');
  assert.match(v.texto, /Armá otro cluster, o dejá algún cliente afuera \(va a aparecer «Sin cluster»\)/);
});

// ── V1168: con clusters entran sólo los elegidos arriba ──
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». El que se
// saca no entra, pero sus clientes siguen entre «los demás» (acá se compara siempre contra todos). Con
// un solo cluster arriba, eso ya no quiere decir «un solo cluster y nadie afuera»: hay que decir lo que
// pasa de verdad.
//   Sólo «Uno» arriba (se sacan «Dos» y «Sin cluster»): Uno contra C y D, como con todos arriba
//   (140 contra 160: mezcla −30, momento 0, precio +10; la cuenta, arriba).
const vacioDe = (filas, sel) => CAT.correrHerramienta('explica', filas, { unidad: 'clusters', clustersSel: sel }, { clusters: CLU });
const SACADOS = /\bDos\b|Sin cluster|Armá otro cluster|nadie afuera/;
test('clusters, V1168: con un solo cluster elegido arriba, el vacío dice lo que pasa (su motivo, o que no tiene remitos), no «nadie afuera» ni «Armá otro cluster»', () => {
  const uno = correr(FCL, conClu({ clustersSel: ['1'] }));
  assert.deepEqual(uno.d.clientes.map((c) => c.clave), ['cl:1']);
  const c = uno.por['cl:1'];
  cerca(c.pc, 140); cerca(c.pd, 160); cerca(c.mezcla, -30); cerca(c.momento, 0); cerca(c.precio, 10);
  assert.deepEqual(c, correr(FCL, conClu()).por['cl:1']);
  // Uno lleva CEREZA, que no lleva nadie de afuera (C y D tienen precio, pero de otra cosa).
  const cer = { familia: 'CEREZA', producto: 'CAJA 5 KG', envase: 'CAJA 5 KG.' };
  const r1 = vacioDe(FCL.map((x) => (x.cliente === 'A' || x.cliente === 'B' ? { ...x, ...cer } : x)), ['1']);
  assert.equal(r1.vacio.titulo, 'El cluster elegido no se puede explicar');
  assert.equal(r1.vacio.texto, '«Uno» tiene remitos, pero no se puede explicar: nadie de afuera del cluster llevó lo mismo la misma semana. Probá con «el mismo mes» o con más fechas, o agregá arriba otro cluster.');
  // Uno sin remitos en estas fechas, y los demás sí: no es que no haya remitos.
  const r2 = vacioDe(FCL.filter((x) => x.cliente !== 'A' && x.cliente !== 'B'), ['1']);
  assert.equal(r2.vacio.titulo, 'El cluster elegido no tiene remitos');
  assert.equal(r2.vacio.texto, '«Uno», el único cluster elegido arriba, no tiene remitos en lo que se está mirando. Elegí arriba otro cluster, o probá con otras fechas.');
  // Lo de Uno, todo sin precio (los de afuera sí tienen): no es «un solo cluster con precio».
  const r3 = vacioDe(FCL.map((x) => (x.cliente === 'A' || x.cliente === 'B' ? { ...x, precio: 0, total: 0 } : x)), ['1']);
  assert.equal(r3.vacio.texto, '«Uno» tiene remitos, pero no se puede explicar: todo sin precio todavía. Probá con otras fechas, o agregá arriba otro cluster.');
  // Uno con precio y los de afuera (C, de Dos, y D, sin cluster) todo sin precio: hay clientes afuera, sin precio.
  const r4 = vacioDe(FCL.map((x) => (x.cliente === 'C' || x.cliente === 'D' ? { ...x, precio: 0, total: 0 } : x)), ['1']);
  assert.equal(r4.vacio.texto, '«Uno» tiene remitos, pero no se puede explicar: ningún cliente de afuera del cluster tiene precio para comparar. Probá con otras fechas, o agregá arriba otro cluster.');
  for (const r of [r1, r2, r3, r4]) assert.ok(!SACADOS.test(JSON.stringify(r)), JSON.stringify(r.vacio));
});

// Lo mismo con más de un elegido: lo que hay son los clusters elegidos, no todos los que tienen remitos.
test('clusters, V1168: con clusters sacados y nada que explicar, se habla de los clusters elegidos', () => {
  // Uno y Dos arriba, «Sin cluster» (D) sacado, y ninguno de los dos con remitos: sólo D tiene.
  const r1 = vacioDe(FCL.filter((x) => x.cliente === 'D'), ['1', '2']);
  assert.equal(r1.vacio.titulo, 'Los clusters elegidos no tienen remitos');
  assert.equal(r1.vacio.texto, 'Ninguno de los 2 clusters elegidos arriba tiene remitos en lo que se está mirando. Elegí arriba otros clusters, o probá con otras fechas.');
  // Todo sin precio, de todos: hay 1 cluster elegido con remitos (Dos también tiene, pero se sacó).
  const r2 = vacioDe(FCL.map((x) => ({ ...x, precio: 0, total: 0 })), ['1']);
  assert.equal(r2.vacio.titulo, 'Todavía no hay precios para explicar');
  assert.equal(r2.vacio.texto, 'Hay 1 cluster elegido con remitos, pero todo está sin precio todavía (consignación sin liquidar). Esta herramienta explica precios: hace falta mercadería con precio.');
  // Uno (A lleva CEREZA con precio; B, sin precio) y Dos (B y C, sin precio) arriba, D sacado con precio:
  // Uno no tiene con quién (nadie de afuera lleva CEREZA) y Dos no tiene precio.
  const r3 = vacioDe(FCL.map((x) => (x.cliente === 'A' ? { ...x, familia: 'CEREZA' } : x.cliente === 'D' ? x : { ...x, precio: 0, total: 0 })), ['1', '2']);
  assert.equal(r3.vacio.titulo, 'Ningún cluster elegido se puede explicar');
  assert.equal(r3.vacio.texto, 'Hay 2 clusters elegidos con remitos, pero ninguno se puede explicar: en la tabla está cada uno con su motivo. Probá con «el mismo mes» o con más fechas, o agregá arriba otro cluster.');
  assert.match(r3.tabla, /Uno<\/a>[\s\S]*?nadie de afuera del cluster llevó lo mismo la misma semana/);
  assert.match(r3.tabla, /Dos<\/a>[\s\S]*?todo sin precio todavía/);
  for (const r of [r1, r3]) assert.ok(!/Sin cluster|Armá otro cluster|nadie afuera/.test(JSON.stringify(r)), JSON.stringify(r.vacio));
  assert.ok(!SACADOS.test(JSON.stringify(r2)), JSON.stringify(r2.vacio));
});

test('clusters: de 320 a 1.800 px nada se sale, con nombres de cluster largos y raros', () => {
  const malo = '<img src=x onerror=alert(1)> "&';
  const cls = [{ id: 1, nombre: 'SUPERMERCADOS DEL GRAN BUENOS AIRES Y ALREDEDORES', claves: ['A', 'B'] }, { id: 2, nombre: malo, claves: ['B', 'C'] }];
  const { d } = correr(FCL, { unidad: 'clusters', clusters: cls });
  const des = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  for (const W of [320, 360, 640, 1400, 1800]) {
    const r = dibujo(d, W);
    assert.ok(!r.svg.includes('<img') && !r.tabla.includes('<img'));
    for (const m of r.svg.matchAll(/<text x="(-?[\d.]+)" y="[-\d.]+" font-size="([\d.]+)" fill="[^"]*"(?: text-anchor="(\w+)")?([^>]*)>([^<]*)<\/text>/g)) {
      const x = Number(m[1]), w = A.anchoTexto(des(m[5]), Number(m[2])) * (/font-weight="700"/.test(m[4]) ? 1.05 : 1);
      const x0 = m[3] === 'middle' ? x - w / 2 : m[3] === 'end' ? x - w : x;
      assert.ok(x0 >= -1 && x0 + w <= W + 1, W + ' px: se sale «' + des(m[5]) + '»');
    }
  }
});
