// ══ COMPARADOR · ANÁLISIS DE CLIENTES: LA FICHA DEL CLIENTE (V1165) ═══════════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se abre con un clic en cualquier cliente. Lo que se clava acá, con números a mano:
//   · producto por producto: su precio, el de los demás (SIN él y pesado con SUS bultos), el
//     índice y la plata; la plata de los productos suma EXACTO la del cliente y el índice de
//     «todos sus productos» es el de la matriz, en cualquier momento y contra quien sea;
//   · cuánto creerle a cada producto: el margen de la base con su semilla, poca base,
//     provisorio; hueco = no decidir;
//   · semana por semana: el índice de cada ventana, el punto hueco, la línea que se corta;
//   · lo sin precio cuenta en el volumen y nunca en el precio; lo que no se compara va a la
//     tabla con LA razón (con «sólo los elegidos», el que no está elegido no se compara);
//   · mira lo mismo que la pantalla (fechas, familia, producto, momento, contra quién);
//   · el dibujo: barras desde 100, colores, huecos, los de más plata, la leyenda adentro
//     (el panel no la pinta en la ficha); escape; anchos de 320 a 1800; la tabla a cada ancho;
//   · sin jerga en pantalla; el contrato con el catálogo y con el panel; pura y rápida.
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
const MOD = await imp('src/servicios/sg_precios_h_ficha.js');
const FICHA = MOD.default;
// El catálogo importa TODAS las herramientas: se carga sólo en los tests que lo usan, para que
// una herramienta vecina a medio hacer no tire abajo este archivo entero.
const catalogo = () => imp('src/servicios/sg_precios_herramientas.js');
// «95%»: el nivel del margen sale de la constante de la base, nunca escrito a mano.
const NIVEL = A.fmtPct(A.NIVEL_MARGEN * 100);
const NB = String.fromCharCode(160);   // en las notas la plata va con espacios que no se cortan
const G = String.fromCharCode(173);    // guion invisible de los encabezados largos
const MENOS = String.fromCharCode(8722);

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
const dia = (i, d) => new Date(Date.UTC(2026, 9, 5 + 7 * i + d)).toISOString().slice(0, 10);
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
const sumar = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
const analizar = (filas, cliente, opc = {}) => FICHA.analizar(A.armarContexto(filas, opc), { cliente });
const prod = (d, producto) => d.productos.find((p) => p.producto === producto);

// Una temporada de mentira, repetible (sin azar de verdad): clientes que pagan más o menos,
// productos de dos familias, semanas salteadas, consignación sin precio y algún envase doble.
function temporada({ clientes = 12, productos = 6, semanas: S = 8, porSemana = 1, semilla = 7 } = {}) {
  let x = semilla >>> 0;
  const azar = () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
  const f = [];
  for (let c = 0; c < clientes; c++) {
    const nivel = 0.85 + 0.3 * azar();
    const consig = azar() < 0.2 ? 0.7 : 0.1;
    for (let p = 0; p < productos; p++) {
      if (azar() < 0.3) continue;
      const envase = p === 0 && c % 3 === 0 ? 'CAJA 8 KG' : 'CAJA ' + (5 + (p % 3)) + ' KG';
      for (let s = 0; s < S; s++) {
        if (azar() < 0.25) continue;
        for (let k = 0; k < porSemana; k++) {
          const q = 2 + Math.floor(azar() * 30);
          const sin = azar() < consig;
          const precio = sin ? 0 : Math.round(100 * (1 + p * 0.4) * (1 + 0.02 * s) * nivel * (0.95 + 0.1 * azar()));
          f.push(R({ cliente: 'CLIENTE ' + String(c).padStart(2, '0'), producto: 'P' + p, familia: p % 2 ? 'DAMASCO' : 'DURAZNO',
            envase, fecha: dia(s, k % 5), cantidad: q, precio, total: sin ? 0 : undefined, remito: c + '-' + p + '-' + s + '-' + k }));
        }
      }
    }
  }
  return f;
}

// ── Para leer el dibujo y la tabla ──────────────────────────────────────────────────
const desescapar = (s) => s.replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function textos(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>([^<]*)<\/text>/g)) {
    const anc = (/text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start';
    out.push({ x: Number(m[1]), y: Number(m[2]), tam: Number(m[3]), ancla: anc, peso: (/font-weight="(\d+)"/.exec(m[4]) || [])[1] || '400', t: desescapar(m[5]) });
  }
  return out;
}
// Las barras (barraH): el globito, de dónde sale, hasta dónde llega, el color y si es hueca.
function barras(svg) {
  const out = [];
  for (const m of svg.matchAll(/<g class="cpr-m" data-tip="([^"]*)"><path d="([^"]+)" fill="([^"]+)"(?: stroke="([^"]+)")?/g)) {
    const xs = [...m[2].matchAll(/([\d.]+),[\d.]+/g)].map((z) => Number(z[1])).concat([...m[2].matchAll(/H([\d.]+)/g)].map((z) => Number(z[1])));
    const x0 = Number(/^M([\d.]+)/.exec(m[2])[1]);
    const otro = xs.reduce((a, v) => (Math.abs(v - x0) > Math.abs(a - x0) ? v : a), x0);
    out.push({ tip: desescapar(m[1]), nombre: desescapar(m[1]).split('\n')[0], x0, x1: otro, fill: m[3], stroke: m[4] || null,
      izq: Math.min(...xs), der: Math.max(...xs) });
  }
  return out;
}
// Los puntos de «semana por semana» (punto de la base).
function puntos(svg) {
  return [...svg.matchAll(/<g class="cpr-m" data-tip="([^"]*)"><circle cx="([\d.]+)" cy="([\d.]+)" r="[\d.]+" fill="#fff"\/><circle cx="[\d.]+" cy="[\d.]+" r="[\d.]+" fill="([^"]+)" stroke="([^"]+)" stroke-width="([\d.]+)"/g)]
    .map((m) => ({ tip: desescapar(m[1]), x: Number(m[2]), y: Number(m[3]), fill: m[4], stroke: m[5], hueco: m[4] === '#fff' }));
}
// La línea del 100 del dibujo de productos: la vertical cortada 6/4.
const x100 = (svg) => {
  for (const m of svg.matchAll(/<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)" y2="[\d.]+" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"\/>/g)) {
    if (m[1] === m[2]) return Number(m[1]);
  }
  return null;
};
const celdasDe = (tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => desescapar(m[1].replace(/<[^>]+>/g, '')));
// La tabla n-ésima del HTML: encabezados (sin guiones invisibles), filas, pie y anchos.
function tabla(html, n = 0) {
  const t = String(html).split('<table').slice(1)[n];
  if (!t) return null;
  const cab = [...t.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => desescapar(m[1]).split(G).join(''));
  const cuerpo = t.split('<tbody>')[1].split('</tbody>')[0];
  const filas = cuerpo.split('</tr>').slice(0, -1).map((tr) => ({ clase: (/<tr[^>]*class="([^"]+)"/.exec(tr) || [])[1] || '', celdas: celdasDe(tr), crudo: tr }));
  const pie = t.includes('<tfoot>') ? t.split('<tfoot>')[1].split('</tfoot>')[0].split('</tr>').slice(0, -1).map(celdasDe) : [];
  const anchos = [...t.matchAll(/<col style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
  return { cab, filas, pie, anchos, crudo: t };
}
const filaDe = (t, empieza) => t.filas.find((f) => f.celdas[0].startsWith(empieza));
// Lo que se LEE de un pedazo de HTML: el texto y los globitos (data-tip, title, aria-label).
const visibles = (html) => [...String(html || '').matchAll(/>([^<]+)</g)].map((m) => m[1])
  .concat([...String(html || '').matchAll(/(?:data-tip|title|aria-label)="([^"]*)"/g)].map((m) => m[1]))
  .map(desescapar).join('\n');

// ══ LOS NÚMEROS, A MANO ═══════════════════════════════════════════════════════════
// Cuatro semanas, tres clientes, dos productos.
//   X: A lleva 10, 20, 30 y 40 bultos a 125; B y C, 10 cada uno a 100, 110, 120 y 130.
//   Y: A lleva 20 por semana a 90; B 10 y C 30, a 100.
const MANO = (() => {
  const f = [];
  for (let i = 0; i < 4; i++) {
    f.push(R({ cliente: 'A', producto: 'X', fecha: sem(i), cantidad: 10 * (i + 1), precio: 125, remito: 'ax' + i }));
    f.push(R({ cliente: 'B', producto: 'X', fecha: sem(i), cantidad: 10, precio: 100 + 10 * i, remito: 'bx' + i }));
    f.push(R({ cliente: 'C', producto: 'X', fecha: sem(i), cantidad: 10, precio: 100 + 10 * i, remito: 'cx' + i }));
    f.push(R({ cliente: 'A', producto: 'Y', fecha: sem(i), cantidad: 20, precio: 90, remito: 'ay' + i }));
    f.push(R({ cliente: 'B', producto: 'Y', fecha: sem(i), cantidad: 10, precio: 100, remito: 'by' + i }));
    f.push(R({ cliente: 'C', producto: 'Y', fecha: sem(i), cantidad: 30, precio: 100, remito: 'cy' + i }));
  }
  return f;
})();

test('producto por producto, a mano: su precio, el de los demás sin él y pesado con SUS bultos, el índice y la plata (comoSeLee[0], [1] y [2])', () => {
  const d = analizar(MANO, 'A');
  assert.equal(d.estado, 'ok');
  assert.equal(d.nombre, 'A');
  const x = prod(d, 'X'), y = prod(d, 'Y');
  // X: pagó 125 × 100 bultos; a precio de los demás, 10×100 + 20×110 + 30×120 + 40×130.
  cerca(x.pagado, 12500);
  cerca(x.aRef, 12000);
  cerca(x.indice, 12500 / 12000 * 100);
  cerca(x.brecha, 500);
  cerca(x.suPrecio, 125);
  // El de los demás, pesado con SUS bultos de cada semana: 120. El promedio simple de las
  // cuatro semanas daría 115, y con él adentro, otra cosa: (comoSeLee[0]: «sin contarlo a él»).
  cerca(x.demas, 120);
  const conEl = sumar([0, 1, 2, 3], (i) => {
    const qA = 10 * (i + 1), ref = (125 * qA + 2 * 10 * (100 + 10 * i)) / (qA + 20);
    return qA * ref;
  }) / 100;
  assert.ok(Math.abs(conEl - 120) > 1, 'contándolo a él daría ' + conEl);
  assert.equal(x.qComp, 100);
  assert.equal(x.nCeldas, 4);
  assert.equal(x.otros, 2);
  // Y: 90 contra 100, en 80 bultos.
  cerca(y.indice, 90);
  cerca(y.brecha, -800);
  cerca(y.suPrecio, 90);
  cerca(y.demas, 100);
  // Su precio dividido el de los demás da el índice, exacto (comoSeLee[2]).
  for (const p of [x, y]) cerca(p.suPrecio / p.demas * 100, p.indice);
  // Arriba el que más paga.
  assert.deepEqual(d.productos.map((p) => p.producto), ['X', 'Y']);
  // Todos sus productos: el número de la matriz; su plata, la suma de la de cada producto (comoSeLee[1]).
  const o = A.comparables(A.armarContexto(MANO)).get('A');
  cerca(d.general.indice, o.indice);
  cerca(d.general.indice, 19700 / 20000 * 100);
  cerca(d.general.brecha, x.brecha + y.brecha);
  cerca(d.general.brecha, -300);
  assert.equal(d.general.ventanas, 4);
  assert.equal(d.general.nCeldas, 8);
  // En pantalla: las fichas de arriba.
  const r = FICHA.dibujar(d, { ancho: 1120 });
  assert.deepEqual(r.kpis.map((k) => k.t), ['Precio comparable', 'Pagó de menos', 'Volumen valorizado', 'Sin precio todavía']);
  assert.equal(r.kpis[0].v, A.fmtIndice(98.5));
  assert.match(r.kpis[0].s, /^paga 1,5% menos que los demás por lo mismo; margen de error: [\d,]+ a [\d,]+ \(/);
  assert.equal(r.kpis[1].v, A.fmtPlataCorta(300));
  assert.equal(r.kpis[1].s, 'contra lo que habrían pagado los demás por lo mismo, en 180 bultos comparados');
  assert.equal(r.kpis[2].v, A.fmtPlataCorta(A.porCliente(A.armarContexto(MANO)).get('A').vv));
  // La tabla: su precio y el de los demás por bulto en cada producto, y el índice al lado (comoSeLee[2]).
  const t = tabla(r.tabla);
  assert.deepEqual(t.cab, ['Producto', 'Bultos', 'Sin precio', 'Comparados', 'Su precio', 'Los demás', 'Índice', 'Margen ' + NIVEL,
    'De más / de menos', 'Confianza']);
  const fx = filaDe(t, 'DAMASCO · X').celdas;
  assert.deepEqual(fx.slice(0, 7), ['DAMASCO · X · CAJA 5 KG.', '100', '0', '100 · 4 sem.', '$ 125', '$ 120', '104,2']);
  assert.equal(fx[8], '+$ 500');
  const fy = filaDe(t, 'DAMASCO · Y').celdas;
  assert.deepEqual(fy.slice(4, 7), ['$ 90', '$ 100', '90,0']);
  assert.equal(fy[8], MENOS + '$ 800');
  // «Todos sus productos»: el precio por bulto de productos distintos NUNCA se promedia (comoSeLee[2]).
  assert.equal(t.pie.length, 1);
  assert.deepEqual(t.pie[0].slice(0, 7), ['Todos sus productos', '180', '0', '180 · 4 sem.', '—', '—', '98,5']);
  assert.equal(t.pie[0][8], MENOS + '$ 300');
  // La plata exacta, en el globito de la plata corta.
  assert.match(filaDe(t, 'DAMASCO · X').crudo, /title="Pagó de más: \$ 500"/);
});

test('la plata de los productos suma exacto la del cliente y el índice de «todos sus productos» es el de la matriz, en cualquier momento y contra quien sea (comoSeLee[1])', () => {
  const T = temporada({ clientes: 14, productos: 6, semanas: 10, porSemana: 2 });
  const seguidos = ['CLIENTE 00', 'CLIENTE 03', 'CLIENTE 04', 'CLIENTE 07', 'CLIENTE 09'];
  let vistos = 0;
  for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
    for (const base of ['todos', 'elegidos']) {
      for (const minOtros of [1, 2]) {
        const ctx = A.armarContexto(T, { momento, base, seguidos, minOtros });
        const comp = A.comparables(ctx);
        for (const [k, o] of comp) {
          if (o.indice == null) continue;
          const d = FICHA.analizar(ctx, { cliente: k });
          assert.equal(d.estado, 'ok');
          const ps = d.productos.filter((p) => p.indice != null);
          cerca(d.general.indice, o.indice, 1e-9);
          cerca(sumar(ps, (p) => p.brecha), o.brecha, 1e-6);
          cerca(sumar(ps, (p) => p.pagado), o.pagado, 1e-6);
          cerca(sumar(ps, (p) => p.aRef), o.aRef, 1e-6);
          assert.equal(sumar(ps, (p) => p.qComp), o.qComp);
          assert.equal(sumar(ps, (p) => p.nCeldas), o.celdas.length);
          // Semana por semana, lo mismo: cada ventana es un pedazo de la misma cuenta.
          const vs = d.ventanas.filter((v) => v.indice != null);
          cerca(sumar(vs, (v) => v.brecha), o.brecha, 1e-6);
          assert.equal(vs.length, o.ventanas);
          // Los bultos de cada producto suman los del cliente (adentro de un producto sí se suman).
          assert.equal(sumar(d.productos, (p) => p.q), d.cli.q);
          vistos++;
        }
      }
    }
  }
  assert.ok(vistos > 150, 'se miraron ' + vistos + ' fichas');
});

// ══ CUÁNTO CREERLE A CADA PRODUCTO ═════════════════════════════════════════════════
// A contra B. FIRME: 6 semanas pagando 130 contra 100. P19 y P20: 19 y 20 bultos en 3 semanas.
// DOS: 30 bultos en 2 semanas. PROV: 30 con precio y 31 sin. MITAD: 30 y 30. CASI: 101 de
// promedio, una semana arriba y otra abajo.
const CREER = (() => {
  const f = [];
  const fila = (cliente, producto, i, cantidad, precio, extra = {}) => f.push(R({ cliente, producto, fecha: sem(i), cantidad, precio,
    remito: cliente + producto + i + (extra.sufijo || ''), total: extra.total }));
  for (let i = 0; i < 6; i++) { fila('A', 'FIRME', i, 20, 130); fila('B', 'FIRME', i, 20, 100); }
  [7, 6, 6].forEach((q, i) => { fila('A', 'P19', i, q, 110); fila('B', 'P19', i, 10, 100); });
  [7, 7, 6].forEach((q, i) => { fila('A', 'P20', i, q, 110); fila('B', 'P20', i, 10, 100); });
  [15, 15].forEach((q, i) => { fila('A', 'DOS', i, q, 110); fila('B', 'DOS', i, 10, 100); });
  for (let i = 0; i < 3; i++) { fila('A', 'PROV', i, 10, 110); fila('B', 'PROV', i, 10, 100); }
  fila('A', 'PROV', 0, 31, 0, { total: 0, sufijo: 'sin' });
  for (let i = 0; i < 3; i++) { fila('A', 'MITAD', i, 10, 110); fila('B', 'MITAD', i, 10, 100); }
  fila('A', 'MITAD', 0, 30, 0, { total: 0, sufijo: 'sin' });
  [105, 97, 104, 98, 106, 96].forEach((p, i) => { fila('A', 'CASI', i, 20, p); fila('B', 'CASI', i, 20, 100); });
  return f;
})();

test('cuánto creerle a cada producto: el margen de la base con su semilla, poca base con menos de 20 bultos o de 3 semanas, provisorio con más de la mitad sin precio, y hueco si no se decide (comoSeLee[3])', () => {
  const ctx = A.armarContexto(CREER);
  const comp = A.comparables(ctx);
  const d = FICHA.analizar(ctx, { cliente: 'A' });
  // El margen de cada producto es el de la base, con sus semanas y su semilla fija. El piso de la
  // cartera se mide sobre LAS MISMAS unidades que se sortean: cada producto de cada cliente, semana a
  // semana (dispersion de la base agrupando por producto). El de comparables() mide semanas con todos
  // los productos juntos, y acá es otro número: con ése el margen de un producto sale más angosto.
  const grupos = [];
  for (const o of comp.values()) {
    const g = new Map();
    for (const c of o.celdas) g.set(c.item + '|' + c.env, (g.get(c.item + '|' + c.env) || []).concat([c]));
    grupos.push(...g.values());
  }
  const dispProd = A.dispersion(grupos);
  assert.ok(Math.abs(dispProd.ventanas - comp.dispersion.ventanas) > 1e-3, 'acá las dos maneras de medir dan distinto');
  for (const p of d.productos.filter((x) => x.indice != null)) {
    const cs = comp.get('A').celdas.filter((c) => c.item + '|' + c.env === p.key);
    assert.deepEqual(p.ic, A.margenIndice(cs, { semilla: A.hashTexto('A|' + p.key), sigma: dispProd }), p.producto);
    assert.equal(p.firme, !!(p.ic && (p.ic.lo > 100 || p.ic.hi < 100)));
    assert.equal(p.solido, !p.pocaBase && p.firme && !p.provisorio);
  }
  assert.ok(prod(d, 'FIRME').ic.piso, 'en FIRME manda el piso de la cartera: el sorteo solo no ve variación');
  const P = (n) => prod(d, n);
  // Poca base: menos de 20 bultos o de 3 semanas (los umbrales de la base).
  assert.equal(A.MIN_BULTOS_COMPARABLES, 20);
  assert.equal(A.MIN_CELDAS, 3);
  assert.equal(P('P19').qComp, 19);
  assert.equal(P('P19').pocaBase, true);
  assert.equal(P('P20').qComp, 20);
  assert.equal(P('P20').pocaBase, false);
  assert.equal(P('DOS').nCeldas, 2);
  assert.equal(P('DOS').pocaBase, true);
  // Provisorio: más de la mitad de ESE producto sin precio. La mitad justa, no.
  assert.equal(P('PROV').provisorio, true);
  assert.equal(P('MITAD').provisorio, false);
  assert.equal(A.COBERTURA_MINIMA, 0.5);
  // FIRME se decide; CASI todavía puede ser casualidad.
  assert.equal(P('FIRME').solido, true);
  assert.equal(P('CASI').firme, false);
  cerca(P('CASI').indice, 101);
  // En el dibujo: lleno si se decide, hueco si no (comoSeLee[3]).
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const bs = barras(r.svg);
  const b = (n) => bs.find((z) => z.nombre.startsWith('DAMASCO · ' + n + ' '));
  assert.equal(b('FIRME').fill, A.COLOR.mas);
  assert.equal(b('FIRME').stroke, null);
  for (const n of ['P19', 'DOS', 'PROV', 'CASI']) {
    assert.equal(b(n).fill, '#fff', n + ' va hueco');
    assert.equal(b(n).stroke, A.COLOR.mas, n + ': el borde dice de qué lado está');
  }
  // En la tabla: la confianza con la palabra de la matriz, y la fila gris si no se decide.
  const t = tabla(r.tabla);
  const conf = (n) => filaDe(t, 'DAMASCO · ' + n).celdas[9];
  assert.equal(conf('FIRME'), 'Firme');
  assert.equal(conf('P19'), 'Poca base');
  assert.equal(conf('DOS'), 'Poca base');
  assert.equal(conf('PROV'), 'Provisorio: falta precio');
  assert.equal(conf('CASI'), 'Puede ser casualidad');
  assert.equal(filaDe(t, 'DAMASCO · FIRME').clase, '');
  for (const n of ['P19', 'DOS', 'PROV', 'CASI']) assert.equal(filaDe(t, 'DAMASCO · ' + n).clase, 'cpr-at-dudoso');
  // El margen, al lado (ancha) y en el globito del índice.
  const fm = filaDe(t, 'DAMASCO · FIRME');
  assert.equal(fm.celdas[7], A.fmtIndice(P('FIRME').ic.lo) + ' a ' + A.fmtIndice(P('FIRME').ic.hi));
  assert.match(fm.crudo, new RegExp('title="Margen de error \\(' + NIVEL + '\\): [\\d,]+ a [\\d,]+ · comparados 120 de 120 bultos con precio, en 6 semanas"'));
  // El globito de la barra dice por qué no decidir.
  assert.match(b('P19').tip, /⚠ Poca base: tomarlo con pinzas/);
  assert.match(b('PROV').tip, /⚠ Provisorio: \d+% de esos bultos todavía no tiene precio/);
  assert.match(b('CASI').tip, /La diferencia todavía puede ser casualidad/);
  // La frase de «Cómo se lee» sale de las mismas constantes.
  assert.ok(FICHA.comoSeLee[3].includes('menos de ' + A.MIN_BULTOS_COMPARABLES + ' bultos o de ' + A.MIN_CELDAS + ' semanas comparadas'));
  assert.ok(FICHA.comoSeLee[3].includes('margen de error del ' + NIVEL));
  assert.ok(FICHA.comoSeLee[3].includes('más de la mitad sin precio'));
});

test('cada barra sale de 100: a la derecha verde azulado si paga más, a la izquierda roja si paga menos, y abajo «todos sus productos» (comoSeLee[0] y [1])', () => {
  const r = FICHA.dibujar(analizar(MANO, 'A'), { ancho: 1120 });
  const x = x100(r.svg);
  assert.ok(x, 'la línea del 100 está, cortada 6/4');
  const ts = textos(r.svg);
  assert.ok(ts.some((t) => t.t === 'Los demás = 100'));
  const bs = barras(r.svg);
  const bx = bs.find((z) => z.nombre === 'DAMASCO · X · CAJA 5 KG.');
  const by = bs.find((z) => z.nombre === 'DAMASCO · Y · CAJA 5 KG.');
  const bt = bs.find((z) => z.nombre === 'Todos sus productos');
  for (const z of [bx, by, bt]) cerca(z.x0, x, 0.11);
  assert.ok(bx.der > x + 5 && by.izq < x - 5, 'X a la derecha, Y a la izquierda');
  assert.equal(bx.fill === '#fff' ? bx.stroke : bx.fill, A.COLOR.mas);
  assert.equal(by.fill === '#fff' ? by.stroke : by.fill, A.COLOR.menos);
  assert.equal(bt.fill === '#fff' ? bt.stroke : bt.fill, A.COLOR.menos);
  // «Todos sus productos» va abajo de todo, en negrita, con el índice y la plata de la matriz.
  const nombres = ts.filter((t) => ['DAMASCO · X', 'DAMASCO · Y', 'Todos sus productos'].includes(t.t));
  assert.deepEqual(nombres.sort((a, b) => a.y - b.y).map((t) => t.t), ['DAMASCO · X', 'DAMASCO · Y', 'Todos sus productos']);
  assert.equal(nombres[2].peso, '700');
  assert.ok(ts.some((t) => t.t === '98,5' && t.peso === '700'));
  assert.ok(ts.some((t) => t.t === MENOS + '$ 300' && t.peso === '700'));
  // Al costado, el índice y la plata de cada producto (comoSeLee[1]).
  assert.ok(ts.some((t) => t.t === '104,2') && ts.some((t) => t.t === '+$ 500'));
  assert.ok(ts.some((t) => t.t === '90,0') && ts.some((t) => t.t === MENOS + '$ 800'));
  // Arriba, «◀ paga menos · Los demás = 100 · paga más ▶», cada uno de su lado de la línea.
  const menos = ts.find((t) => t.t === '◀ paga menos'), mas = ts.find((t) => t.t === 'paga más ▶');
  assert.ok(menos.x <= x && mas.x >= x);
  // El globito de la barra: el producto con su envase, los dos precios, el índice, el margen,
  // la plata y contra cuántos se comparó.
  assert.match(bx.tip, /^DAMASCO · X · CAJA 5 KG\.\nSu precio: \$ 125 por bulto · los demás: \$ 120\nPrecio comparable: 104,2 \(\+4,2% contra los demás\)\n/);
  assert.match(bx.tip, /\nPagó de más: \$ 500\nComparado: 100 bultos en 4 semanas, contra 2 clientes/);
  // La leyenda va ADENTRO del dibujo: el panel no la pinta en la ficha.
  for (const l of ['Paga más que los demás por lo mismo', 'Paga menos', 'Hueco: no decidir con esto todavía']) {
    assert.ok(ts.some((t) => t.t === l), 'la leyenda «' + l + '» está en el dibujo');
  }
  assert.ok(!r.leyenda || r.leyenda.length === 0);
  // Adentro de la ficha un clic no abre otra: ninguna marca lleva data-clave.
  assert.ok(!/data-clave=/.test(r.svg + r.tabla));
});

// ══ SEMANA POR SEMANA ══════════════════════════════════════════════════════════════
// A contra B. Semana 0: X 10 a 110 e Y 10 a 90 (los demás, 100) → 100. Semana 1: X 30 a 120 →
// 120. Semana 2: X 10 a 80 → 80 con 10 bultos (poca base). Semana 3: X 15 sin precio. Semana 4:
// Y 25 a 110 → 110. Semana 5: X 20 a 100 → 100.
const SEMANAS = (() => {
  const f = [];
  const a = (producto, i, cantidad, precio, total) => f.push(R({ cliente: 'A', producto, fecha: sem(i), cantidad, precio, total, remito: 'a' + producto + i }));
  const b = (producto, i) => f.push(R({ cliente: 'B', producto, fecha: sem(i), cantidad: 10, precio: 100, remito: 'b' + producto + i }));
  a('X', 0, 10, 110); a('Y', 0, 10, 90); b('X', 0); b('Y', 0);
  a('X', 1, 30, 120); b('X', 1);
  a('X', 2, 10, 80); b('X', 2);
  a('X', 3, 15, 0, 0); b('X', 3);
  a('Y', 4, 25, 110); b('Y', 4);
  a('X', 5, 20, 100); b('X', 5);
  return f;
})();

test('semana por semana: todos sus productos juntos contra los demás, punto hueco con menos de 20 bultos, y la línea se corta donde no hubo con qué comparar (comoSeLee[4])', () => {
  const d = analizar(SEMANAS, 'A');
  assert.deepEqual(d.ventanas.map((v) => v.ventana), [0, 1, 2, 3, 4, 5].map(sem));
  const idx = d.ventanas.map((v) => (v.indice == null ? null : Math.round(v.indice * 1000) / 1000));
  assert.deepEqual(idx, [100, 120, 80, null, 110, 100]);
  assert.deepEqual(d.ventanas.map((v) => (v.brecha == null ? null : Math.round(v.brecha))), [0, 600, -200, null, 250, 0]);
  assert.deepEqual(d.ventanas.map((v) => v.pocaBase), [false, false, true, true, false, false]);
  assert.deepEqual(d.ventanas.map((v) => v.nProd), [2, 1, 1, 0, 1, 1]);
  assert.equal(d.ventanas[3].motivo, 'todo sin precio todavía');
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const ts = textos(r.svg);
  assert.ok(ts.some((t) => t.t === 'Semana por semana'));
  assert.ok(ts.some((t) => t.t === 'todos sus productos juntos, contra los demás'));
  // Un punto por semana con índice; hueco el de poca base; del color de su lado del 100.
  const ps = puntos(r.svg);
  assert.equal(ps.length, 5);
  assert.deepEqual(ps.map((p) => p.hueco), [false, false, true, false, false]);
  assert.deepEqual(ps.map((p) => p.stroke), [A.COLOR.mas, A.COLOR.mas, A.COLOR.menos, A.COLOR.mas, A.COLOR.mas]);
  assert.ok(ps.every((p, i) => !i || p.x > ps[i - 1].x), 'de izquierda a derecha, en el tiempo');
  // La semana 3 no se inventa: la línea se corta (dos tramos) y deja el hueco en el tiempo.
  const linea = /<path d="([^"]+)" fill="none" stroke="#666666" stroke-width="1.5" stroke-opacity=".55"/.exec(r.svg)[1];
  assert.equal((linea.match(/M/g) || []).length, 2);
  assert.equal((linea.match(/L/g) || []).length, 3);
  cerca((ps[3].x - ps[2].x) / (ps[1].x - ps[0].x), 2, 1e-2);
  // El 100 de los demás, con su nombre, donde no tape ningún punto ni lo cruce la línea: acá
  // hay un lugar libre (abajo a la derecha), y ése es el que se usa.
  const ref = ts.find((t) => t.t === 'Los demás = 100' && t.y > ts.find((z) => z.t === 'Semana por semana').y);
  assert.ok(ref);
  const wRef = A.anchoTexto(ref.t, 11) * 1.1;
  const [ra, rb] = ref.ancla === 'end' ? [ref.x - wRef, ref.x] : [ref.x, ref.x + wRef];
  for (const p of ps) {
    const dx = Math.max(ra - p.x, 0, p.x - rb), dy = Math.max(ref.y - 10 - p.y, 0, p.y - ref.y - 2);
    assert.ok(dx * dx + dy * dy >= 36, 'el nombre del 100 tapa el punto de ' + p.tip.split('\n')[0]);
  }
  const tramos = linea.split('M').filter(Boolean).flatMap((tr) => {
    const xy = tr.split('L').map((z) => z.split(',').map(Number));
    return xy.slice(1).map((b, k) => [xy[k], b]);
  });
  assert.equal(tramos.length, 3);
  for (const [[xa, ya], [xb, yb]] of tramos) {
    for (let k = 0; k <= 50; k++) {
      const x = xa + (xb - xa) * k / 50, y = ya + (yb - ya) * k / 50;
      assert.ok(!(x >= ra && x <= rb && y >= ref.y - 10 && y <= ref.y + 2), 'la línea cruza el nombre del 100');
    }
  }
  // El globito de la semana: cuál es, el índice, la plata, cuánto se comparó y por qué es hueco.
  assert.equal(ps[2].tip, 'Semana del 19/10 al 25/10\nPrecio comparable: 80,0 (-20,0% contra los demás)\nPagó de menos: $ 200\nComparado: 10 bultos en 1 producto\n⚠ Poca base: menos de 20 bultos comparados esa semana');
  // La tabla de la semana: TODAS las semanas en que llevó algo; la que no se comparó, con el motivo.
  const t = tabla(r.tabla, 1);
  assert.deepEqual(t.cab, ['Semana', 'Bultos', 'Sin precio', 'Comparados', 'Productos', 'Índice', 'De más / de menos', 'Nota']);
  assert.equal(t.filas.length, 6);
  assert.deepEqual(t.filas[3].celdas, ['Semana del 26/10 al 1/11', '15', '15', '—', '—', '—', '—', 'todo sin precio todavía']);
  assert.equal(t.filas[3].clase, 'cpr-at-afuera');
  assert.deepEqual(t.filas[2].celdas.slice(5), ['80,0', MENOS + '$ 200', 'poca base']);
  assert.equal(t.filas[2].clase, 'cpr-at-dudoso');
  assert.deepEqual(t.filas[1].celdas.slice(5), ['120,0', '+$ 600', '']);
  // Día por día y mes por mes, con su nombre; con «todo el período junto» no hay evolución.
  const porDia = FICHA.dibujar(analizar(SEMANAS, 'A', { momento: 'dia' }), { ancho: 1120 });
  assert.ok(textos(porDia.svg).some((t) => t.t === 'Día por día'));
  assert.equal(tabla(porDia.tabla, 1).cab[0], 'Día');
  const periodo = FICHA.dibujar(analizar(SEMANAS, 'A', { momento: 'periodo' }), { ancho: 1120 });
  assert.ok(!/Semana por semana|Día por día|Mes por mes/.test(periodo.svg));
  assert.equal(tabla(periodo.tabla, 1), null);
  assert.ok(periodo.notas.includes('Con «todo el período junto» no hay evolución en el tiempo: para verla, compará «la misma semana».'));
  // Con una sola semana comparable no hay línea que dibujar.
  const una = FICHA.dibujar(analizar(MANO.filter((f) => f.fecha === sem(0)), 'A'), { ancho: 1120 });
  assert.equal(puntos(una.svg).length, 0);
  // La frase de «Cómo se lee» sale de la constante.
  assert.ok(FICHA.comoSeLee[4].includes('menos de ' + A.MIN_BULTOS_COMPARABLES + ' bultos comparados'));
  assert.ok(FICHA.comoSeLee[4].includes('donde no hubo con qué comparar la línea se corta'));
});

// ══ LO SIN PRECIO Y LO QUE NO SE COMPARA ═══════════════════════════════════════════
test('lo sin precio todavía cuenta en el volumen y nunca en el precio (comoSeLee[5])', () => {
  const d0 = analizar(MANO, 'A');
  // 50 bultos de X sin precio la primera semana, y un producto Z con todo sin precio.
  const mas = MANO.concat([R({ cliente: 'A', producto: 'X', fecha: sem(0), cantidad: 50, precio: 0, total: 0, remito: 'consig' }),
    R({ cliente: 'A', producto: 'Z', fecha: sem(1), cantidad: 12, precio: 0, total: 0, remito: 'consigZ' })]);
  const d = analizar(mas, 'A');
  // El precio no se mueve: ni el índice, ni la plata, ni su precio, ni el de los demás.
  for (const k of ['indice', 'brecha', 'suPrecio', 'demas', 'qComp']) cerca(prod(d, 'X')[k], prod(d0, 'X')[k]);
  cerca(d.general.indice, d0.general.indice);
  cerca(d.general.brecha, d0.general.brecha);
  // El volumen sí: los bultos y el valorizado (cada bulto a lo que se pagó por lo mismo esa semana).
  assert.equal(d.cli.q, d0.cli.q + 62);
  assert.equal(d.cli.qSin, 62);
  assert.equal(prod(d, 'X').q, 150);
  assert.equal(prod(d, 'X').qSin, 50);
  const valorX0 = (125 * 10 + 100 * 10 + 100 * 10) / 30;
  const valorZ = null;   // nadie pagó Z nunca: no se puede valorizar
  assert.equal(valorZ, null);
  cerca(d.cli.vv - d0.cli.vv, 50 * valorX0, 1e-6);
  assert.equal(d.cli.qSinValor, 12);
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const k = r.kpis.find((x) => x.t === 'Sin precio todavía');
  assert.equal(k.v, A.fmtPct(62 / 242 * 100));
  assert.equal(k.s, '62 bultos en consignación sin liquidar: cuentan en el volumen, no en el precio');
  assert.match(r.kpis.find((x) => x.t === 'Volumen valorizado').s, /^242 bultos, cada uno a lo que valía esa semana: el [\d,]+% de lo de todos los clientes \(12 bultos sin valorizar\)$/);
  assert.ok(r.notas.some((n) => n.endsWith('Los 62 bultos sin precio todavía cuentan en el volumen y no en el precio.')));
  // Z, todo sin precio, está en la tabla con su motivo, y el dibujo dice que está ahí (comoSeLee[5]).
  const t = tabla(r.tabla);
  const fz = filaDe(t, 'DAMASCO · Z');
  assert.equal(fz.clase, 'cpr-at-afuera');
  assert.deepEqual(fz.celdas, ['DAMASCO · Z · CAJA 5 KG.', '12', '12', '—', '—', '—', '—', '—', '—', 'todo sin precio todavía']);
  assert.ok(textos(r.svg).some((x) => x.t === '1 producto con todo sin precio todavía: en la tabla, con el motivo.'));
  assert.ok(!barras(r.svg).some((b) => b.nombre.startsWith('DAMASCO · Z')));
  // La columna «Sin precio» y el pie con los del cliente.
  assert.equal(filaDe(t, 'DAMASCO · X').celdas[2], '50');
  assert.deepEqual(t.pie[0].slice(0, 3), ['Todos sus productos', '242', '62']);
  // Todo lo suyo sin precio: no hay precio que comparar, y se dice eso (no «nadie más llevó»).
  const todo = analizar(MANO.filter((f) => f.cliente !== 'A').concat([R({ cliente: 'A', producto: 'X', fecha: sem(0), cantidad: 40, precio: 0, total: 0 })]), 'A');
  assert.equal(todo.estado, 'sinComparar');
  const rt = FICHA.dibujar(todo, { ancho: 900 });
  assert.equal(rt.vacio.titulo, 'Todo sin precio todavía');
  assert.equal(rt.svg, '');
  assert.equal(rt.kpis.find((x) => x.t === 'Sin precio todavía').v, '100%');
  assert.equal(filaDe(tabla(rt.tabla), 'DAMASCO · X').celdas[9], 'todo sin precio todavía');
});

test('el motivo de lo que no se compara es LA razón, y con «sólo los elegidos» el que no está elegido no se compara (comoSeLee[5] y [6])', () => {
  const f = MANO.concat([
    // SOLO: nadie más lo llevó.
    R({ cliente: 'A', producto: 'SOLO', fecha: sem(0), cantidad: 10, precio: 100, remito: 's' }),
    // RARO: A lo cargó a 1.000 y B y C a 100: queda afuera del precio.
    R({ cliente: 'A', producto: 'RARO', fecha: sem(0), cantidad: 10, precio: 1000, remito: 'r1' }),
    R({ cliente: 'B', producto: 'RARO', fecha: sem(0), cantidad: 10, precio: 100, remito: 'r2' }),
    R({ cliente: 'C', producto: 'RARO', fecha: sem(0), cantidad: 10, precio: 102, remito: 'r3' }),
    // MEZCLA: un renglón raro y otro sin precio.
    R({ cliente: 'A', producto: 'MEZCLA', fecha: sem(0), cantidad: 10, precio: 1000, remito: 'm1' }),
    R({ cliente: 'A', producto: 'MEZCLA', fecha: sem(1), cantidad: 10, precio: 0, total: 0, remito: 'm2' }),
    R({ cliente: 'B', producto: 'MEZCLA', fecha: sem(0), cantidad: 10, precio: 100, remito: 'm3' }),
    R({ cliente: 'C', producto: 'MEZCLA', fecha: sem(0), cantidad: 10, precio: 101, remito: 'm4' }),
    // DEB: sólo B lo lleva además de A, y en otro día de la misma semana.
    R({ cliente: 'A', producto: 'DEB', fecha: dia(0, 0), cantidad: 10, precio: 100, remito: 'd1' }),
    R({ cliente: 'B', producto: 'DEB', fecha: dia(0, 2), cantidad: 10, precio: 100, remito: 'd2' }),
    // CSOLO: sólo C lo lleva además de A.
    R({ cliente: 'A', producto: 'CSOLO', fecha: sem(0), cantidad: 10, precio: 100, remito: 'c1' }),
    R({ cliente: 'C', producto: 'CSOLO', fecha: sem(0), cantidad: 10, precio: 100, remito: 'c2' }),
  ]);
  const mot = (d, n) => prod(d, n).motivo;
  const d = analizar(f, 'A');
  assert.equal(mot(d, 'SOLO'), 'nadie más llevó lo mismo la misma semana');
  assert.equal(mot(d, 'RARO'), 'su precio quedó afuera por raro');
  assert.equal(mot(d, 'MEZCLA'), 'sin precio todavía o con un precio raro');
  assert.equal(prod(d, 'DEB').motivo, null);
  // Con «el mismo día», DEB ya no tiene con quién: el motivo dice el momento.
  assert.equal(mot(analizar(f, 'A', { momento: 'dia' }), 'DEB'), 'nadie más llevó lo mismo el mismo día');
  assert.equal(mot(analizar(f, 'A', { momento: 'mes' }), 'SOLO'), 'nadie más llevó lo mismo el mismo mes');
  // «Al menos 2 clientes más»: DEB y CSOLO tienen uno solo CON PRECIO (lo que cuenta).
  const d2 = analizar(f, 'A', { minOtros: 2 });
  assert.equal(mot(d2, 'DEB'), 'nunca hubo 2 clientes más con precio en lo mismo la misma semana');
  assert.equal(mot(d2, 'CSOLO'), 'nunca hubo 2 clientes más con precio en lo mismo la misma semana');
  // Y si había dos más pero uno sin precio, también: decir «con lo mismo» sería falso.
  const d2b = analizar(f.concat([R({ cliente: 'C', producto: 'DEB', fecha: dia(0, 1), cantidad: 10, precio: 0, total: 0, remito: 'd3' })]), 'A', { minOtros: 2 });
  assert.equal(mot(d2b, 'DEB'), 'nunca hubo 2 clientes más con precio en lo mismo la misma semana');
  assert.equal(mot(analizar(f, 'A', { minOtros: 2, base: 'elegidos', seguidos: ['A', 'B', 'C'] }), 'DEB'),
    'nunca hubo 2 elegidos más con precio en lo mismo la misma semana');
  // Contra los elegidos (A y B): CSOLO sólo lo llevó C, que no está elegido.
  const de = analizar(f, 'A', { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.equal(mot(de, 'CSOLO'), 'ningún otro elegido llevó lo mismo la misma semana');
  assert.equal(prod(de, 'X').otros, 1, 'contra B solo');
  assert.ok(FICHA.dibujar(de, { ancho: 900 }).notas.includes('**Contra sólo los elegidos:** se lo compara con el otro cliente elegido; los demás no cuentan.'));
  // Y si A no está elegido, no se compara: se dice eso y nada más (decir «nadie más llevó» sería mentir).
  const fuera = analizar(f, 'A', { base: 'elegidos', seguidos: ['B', 'C'] });
  assert.equal(fuera.estado, 'sinComparar');
  assert.equal(fuera.seCompara, false);
  assert.ok(fuera.productos.every((p) => p.motivo === 'no se compara: no está entre los elegidos'));
  const rf = FICHA.dibujar(fuera, { ancho: 900 });
  assert.equal(rf.vacio.titulo, 'No se lo compara');
  assert.match(rf.vacio.texto, /Contra: todos los demás clientes/);
  assert.ok(!/nadie más|ningún otro/.test(visibles(rf.tabla) + rf.notas.join('\n') + rf.avisos.join('\n')));
  // Elegido, pero ningún otro elegido llevó lo mismo: lo que falta son elegidos, no fechas.
  const solo = analizar(f, 'A', { base: 'elegidos', seguidos: ['A', 'NADIE'] });
  assert.equal(solo.estado, 'sinComparar');
  assert.equal(solo.seCompara, true);
  const rs = FICHA.dibujar(solo, { ancho: 900 });
  assert.equal(rs.vacio.titulo, 'No hay con qué comparar');
  assert.match(rs.vacio.texto, /^Ningún otro cliente elegido llevó lo mismo en el mismo momento\. Sumá más clientes a los elegidos/);
  assert.ok(solo.productos.every((p) => p.motivo === 'ningún otro elegido llevó lo mismo la misma semana' || /raro|sin precio/.test(p.motivo)));
  // Sin elegidos de por medio, lo que se sugiere es mirar más fechas.
  const r1 = FICHA.dibujar(analizar([R({ cliente: 'SOLO', precio: 100 })], 'SOLO'), { ancho: 900 });
  assert.match(r1.vacio.texto, /Probá con «el mismo mes» o con más fechas/);
  // En la tabla, el motivo va en la última columna y la fila en gris itálica.
  const t = tabla(FICHA.dibujar(d, { ancho: 1120 }).tabla);
  const fr = filaDe(t, 'DAMASCO · RARO');
  assert.equal(fr.clase, 'cpr-at-afuera');
  assert.equal(fr.celdas[9], 'su precio quedó afuera por raro');
  // Los que no se compararon van después, de más a menos bultos.
  const orden = d.productos.map((p) => p.producto);
  assert.ok(orden.indexOf('Y') < orden.indexOf('SOLO'));
});

test('si los demás llevaron lo mismo pero todavía sin precio, el motivo lo dice (no «nadie más llevó»), y lo raro se dice como raro (comoSeLee[5])', () => {
  const f = MANO.concat([
    // CONSIG: A con precio; B se llevó lo mismo esa semana, en consignación sin liquidar.
    R({ cliente: 'A', producto: 'CONSIG', fecha: sem(0), cantidad: 10, precio: 100, remito: 'k1' }),
    R({ cliente: 'B', producto: 'CONSIG', fecha: sem(0), cantidad: 10, precio: 0, total: 0, remito: 'k2' }),
    // RAROTRO: A tres renglones a 100; B uno a 1.000 (más del triple de lo del medio): el de B queda afuera.
    ...[1, 2, 3].map((i) => R({ cliente: 'A', producto: 'RAROTRO', fecha: dia(0, i), cantidad: 5, precio: 100, remito: 'ro' + i })),
    R({ cliente: 'B', producto: 'RAROTRO', fecha: sem(0), cantidad: 5, precio: 1000, remito: 'ro4' }),
  ]);
  const d = analizar(f, 'A');
  assert.equal(prod(d, 'CONSIG').motivo, 'los demás que llevaron lo mismo la misma semana todavía no tienen precio');
  assert.equal(prod(d, 'RAROTRO').motivo, 'los demás que llevaron lo mismo la misma semana no tienen precio todavía, o el suyo quedó afuera por raro');
  // Contra los elegidos, lo mismo con sus palabras; si B no está elegido, sí: ningún otro elegido lo llevó.
  assert.equal(prod(analizar(f, 'A', { base: 'elegidos', seguidos: ['A', 'B'] }), 'CONSIG').motivo,
    'los otros elegidos que llevaron lo mismo la misma semana todavía no tienen precio');
  assert.equal(prod(analizar(f, 'A', { base: 'elegidos', seguidos: ['A', 'C'] }), 'CONSIG').motivo,
    'ningún otro elegido llevó lo mismo la misma semana');
  // Con «al menos 2 más», si los que lo llevaron no tienen precio, el motivo es ése.
  assert.equal(prod(analizar(f, 'A', { minOtros: 2 }), 'CONSIG').motivo, 'los demás que llevaron lo mismo la misma semana todavía no tienen precio');
  // Un renglón de 0 bultos no es «llevar lo mismo».
  const cero = [R({ cliente: 'A', precio: 100, remito: 'z1' }), R({ cliente: 'B', cantidad: 0, precio: 0, total: 0, remito: 'z2' })];
  assert.equal(analizar(cero, 'A').productos[0].motivo, 'nadie más llevó lo mismo la misma semana');
  // Contra los elegidos (A y B): el precio raro de C, que no está elegido, no es motivo de nada.
  const conC = [1, 2, 3].map((i) => R({ cliente: 'A', fecha: dia(0, i), cantidad: 5, precio: 100, remito: 'q' + i }))
    .concat([R({ cliente: 'B', fecha: sem(0), cantidad: 5, precio: 0, total: 0, remito: 'qb' }), R({ cliente: 'C', fecha: sem(0), cantidad: 5, precio: 1000, remito: 'qc' })]);
  assert.equal(A.armarContexto(conC).raros.length, 1, 'el de C es raro');
  assert.equal(analizar(conC, 'A', { base: 'elegidos', seguidos: ['A', 'B'] }).productos[0].motivo,
    'los otros elegidos que llevaron lo mismo la misma semana todavía no tienen precio');
  assert.equal(analizar(conC, 'A').productos[0].motivo,
    'los demás que llevaron lo mismo la misma semana no tienen precio todavía, o el suyo quedó afuera por raro');
  // La semana entera: si todo lo suyo con precio quedó sin con quién, el motivo de la semana es el mismo.
  const sola = [R({ cliente: 'A', fecha: sem(0), cantidad: 10, precio: 100, remito: 's1' }), R({ cliente: 'B', fecha: sem(0), cantidad: 10, precio: 0, total: 0, remito: 's2' }),
    R({ cliente: 'A', fecha: sem(1), cantidad: 30, precio: 110, remito: 's3' }), R({ cliente: 'B', fecha: sem(1), cantidad: 30, precio: 100, remito: 's4' }),
    R({ cliente: 'A', fecha: sem(2), cantidad: 30, precio: 90, remito: 's5' }), R({ cliente: 'B', fecha: sem(2), cantidad: 30, precio: 100, remito: 's6' })];
  const ds = analizar(sola, 'A');
  assert.equal(ds.ventanas[0].motivo, 'los demás que llevaron lo mismo la misma semana todavía no tienen precio');
  assert.equal(tabla(FICHA.dibujar(ds, { ancho: 1120 }).tabla, 1).filas[0].celdas.at(-1), 'los demás que llevaron lo mismo la misma semana todavía no tienen precio');
  // Si es lo único que tiene, el vacío dice lo que hay que hacer: esperar que se liquide (no «más fechas»).
  const espera = analizar([R({ cliente: 'A', precio: 100, remito: 'e1' }), R({ cliente: 'B', precio: 0, total: 0, remito: 'e2' })], 'A');
  assert.equal(espera.estado, 'sinComparar');
  const re = FICHA.dibujar(espera, { ancho: 900 });
  assert.equal(re.vacio.titulo, 'Los demás todavía no tienen precio');
  assert.match(re.vacio.texto, /^Los clientes que llevaron lo mismo que él en el mismo momento todavía no tienen precio \(consignación sin liquidar\): cuando se liquide/);
  assert.ok(!/nadie más|ningún otro|Probá con/.test(re.vacio.texto + visibles(re.tabla)));
  // Todo lo suyo con un precio raro: se dice eso, con cualquier base (antes decía «ningún otro elegido llevó lo mismo»).
  const raro = [R({ cliente: 'A', precio: 1000, remito: 'r1' }), R({ cliente: 'B', precio: 100, remito: 'r2' }), R({ cliente: 'C', precio: 102, remito: 'r3' })];
  for (const base of ['todos', 'elegidos']) {
    const rr = FICHA.dibujar(analizar(raro, 'A', { base, seguidos: ['A', 'B', 'C'] }), { ancho: 900 });
    assert.equal(rr.vacio.titulo, 'Su precio quedó afuera', base);
    assert.match(rr.vacio.texto, /^Lo que pagó es más del triple o menos de un tercio de lo que se pagó por lo mismo esa semana: casi seguro son errores de carga/);
    assert.ok(!/nadie más|ningún otro|Probá con|Sumá más/.test(rr.vacio.texto), base);
  }
  // Raro y sin precio a la vez.
  const mezcla = FICHA.dibujar(analizar(raro.concat([R({ cliente: 'A', fecha: sem(1), precio: 0, total: 0, remito: 'r4' })]), 'A'), { ancho: 900 });
  assert.equal(mezcla.vacio.titulo, 'Sin un precio que comparar');
  assert.match(mezcla.vacio.texto, /sin precio todavía \(consignación sin liquidar\) o tiene un precio raro/);
});

test('mira lo mismo que la pantalla: las fechas, la familia, el producto, el momento y contra quién (comoSeLee[6])', async () => {
  const f = MANO.concat([
    R({ cliente: 'A', familia: 'DURAZNO', producto: 'D1', fecha: sem(1), cantidad: 20, precio: 110, remito: 'd1' }),
    R({ cliente: 'B', familia: 'DURAZNO', producto: 'D1', fecha: sem(1), cantidad: 20, precio: 100, remito: 'd2' }),
  ]);
  // Las fechas: hasta la segunda semana, X e Y tienen dos semanas.
  const dh = analizar(f, 'A', { hasta: sem(1) });
  assert.equal(prod(dh, 'X').nCeldas, 2);
  assert.deepEqual(dh.ventanas.map((v) => v.ventana), [sem(0), sem(1)]);
  // La familia: sólo DURAZNO, y el nombre del producto sin la familia (es la misma en todos).
  const df = analizar(f, 'A', { familia: 'DURAZNO' });
  assert.deepEqual(df.productos.map((p) => p.producto), ['D1']);
  assert.equal(df.familia, 'DURAZNO');
  const rf = FICHA.dibujar(df, { ancho: 1120 });
  assert.equal(filaDe(tabla(rf.tabla), 'D1').celdas[0], 'D1 · CAJA 5 KG.');
  // El producto elegido.
  assert.deepEqual(analizar(f, 'A', { familia: 'DAMASCO', producto: 'Y' }).productos.map((p) => p.producto), ['Y']);
  // Lo escondido no entra.
  assert.deepEqual(analizar(f, 'A', { ocultos: ['f|DAMASCO'] }).productos.map((p) => p.producto), ['D1']);
  // El momento: A y B el mismo producto en dos días de la misma semana.
  const dias = [R({ cliente: 'A', fecha: dia(0, 0), precio: 110, remito: 'x' }), R({ cliente: 'B', fecha: dia(0, 3), precio: 100, remito: 'y' })];
  assert.equal(analizar(dias, 'A').estado, 'ok');
  assert.equal(analizar(dias, 'A', { momento: 'dia' }).estado, 'sinComparar');
  // El catálogo le pasa todo eso a la ficha, igual que a las demás herramientas.
  const CAT = await catalogo();
  const pedido = { cliente: 'A', familia: 'DAMASCO', momento: 'mes', base: 'elegidos', seguidos: ['A', 'C'], hasta: sem(2) };
  const r = CAT.correrHerramienta('ficha', f, pedido, { ancho: 900 });
  const ctx = A.armarContexto(f, { familia: 'DAMASCO', momento: 'mes', base: 'elegidos', seguidos: ['A', 'C'], hasta: sem(2) });
  const d = FICHA.analizar(ctx, { cliente: 'A' });
  assert.equal(r.momento, 'mes');
  assert.equal(r.base, 'elegidos');
  assert.deepEqual(r.kpis, FICHA.dibujar(d, { ancho: 900 }).kpis);
  assert.equal(prod(d, 'X').otros, 1);
  // Por mes o por período, el aviso lo pone el catálogo, una sola vez.
  for (const momento of ['mes', 'periodo']) {
    const rm = CAT.correrHerramienta('ficha', f, { cliente: 'A', momento }, { ancho: 900 });
    assert.equal(rm.avisos.filter((a) => a === CAT.AVISO_MOMENTO[momento]).length, 1);
  }
  assert.ok(!('avisaMomento' in FICHA));
});

// ══ EL DIBUJO ════════════════════════════════════════════════════════════════════
test('el mismo producto en otro envase es otra barra, y el mismo envase escrito distinto es el mismo (comoSeLee[0])', () => {
  const f = [];
  for (let i = 0; i < 3; i++) {
    f.push(R({ cliente: 'A', producto: 'X', envase: 'CAJA 5 KG.', fecha: sem(i), cantidad: 10, precio: 110, remito: 'a5' + i }));
    f.push(R({ cliente: 'A', producto: 'X', envase: 'CAJA 10 KG', fecha: sem(i), cantidad: 10, precio: 180, remito: 'a10' + i }));
    f.push(R({ cliente: 'B', producto: 'X', envase: 'CAJA CARTON 5KG', fecha: sem(i), cantidad: 10, precio: 100, remito: 'b5' + i }));
    f.push(R({ cliente: 'B', producto: 'X', envase: '10 KILOS', fecha: sem(i), cantidad: 10, precio: 200, remito: 'b10' + i }));
  }
  const d = analizar(f, 'A');
  assert.equal(d.productos.length, 2);
  const p5 = d.productos.find((p) => p.env === '5KG'), p10 = d.productos.find((p) => p.env === '10KG');
  cerca(p5.indice, 110);
  cerca(p10.indice, 90);
  // Como lleva el mismo producto en dos envases, el nombre dice cuál es (el envase como lo escribe él).
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const ts = textos(r.svg).map((t) => t.t);
  assert.ok(ts.includes('DAMASCO · X · CAJA 5 KG.') && ts.includes('DAMASCO · X · CAJA 10 KG'));
  assert.equal(FICHA.comoSeLee[0].startsWith('Cada barra es un producto, en su envase'), true);
});

test('los productos del dibujo: los 15 de más plata en juego, ordenados por índice, y el resto se dice (comoSeLee[0])', () => {
  // 18 productos: A paga 80 + 2·i contra 100, con más bultos cuanto más lejos de 100 (la plata
  // en juego crece con la distancia y con los bultos).
  const f = [];
  for (let i = 0; i < 18; i++) {
    for (let w = 0; w < 3; w++) {
      f.push(R({ cliente: 'A', producto: 'P' + String(i).padStart(2, '0'), fecha: sem(w), cantidad: 10 + i, precio: 80 + 2.5 * i, remito: 'a' + i + w }));
      f.push(R({ cliente: 'B', producto: 'P' + String(i).padStart(2, '0'), fecha: sem(w), cantidad: 10, precio: 100, remito: 'b' + i + w }));
    }
  }
  const d = analizar(f, 'A');
  assert.equal(MOD.TOPE_BARRAS, 15);
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const bs = barras(r.svg).filter((b) => b.nombre !== 'Todos sus productos');
  assert.equal(bs.length, MOD.TOPE_BARRAS);
  // Entran los de más plata en juego (|lo que pagó − lo que habrían pagado los demás|).
  const porPlata = d.productos.slice().sort((a, b) => Math.abs(b.brecha) - Math.abs(a.brecha));
  const quedan = new Set(porPlata.slice(0, 15).map((p) => 'DAMASCO · ' + p.producto + ' · CAJA 5 KG.'));
  assert.deepEqual(new Set(bs.map((b) => b.nombre)), quedan);
  // Ordenados por índice: arriba el que más paga.
  const ys = textos(r.svg).filter((t) => /^DAMASCO · P\d\d$/.test(t.t)).sort((a, b) => a.y - b.y).map((t) => t.t.slice(-3));
  const esperado = d.productos.filter((p) => quedan.has('DAMASCO · ' + p.producto + ' · CAJA 5 KG.')).map((p) => p.producto);
  assert.deepEqual(ys, esperado);
  for (let i = 1; i < esperado.length; i++) assert.ok(prod(d, esperado[i - 1]).indice >= prod(d, esperado[i]).indice);
  // Abajo, «todos sus productos», y lo que no entró se dice en el dibujo; en la tabla están todos.
  assert.ok(barras(r.svg).some((b) => b.nombre === 'Todos sus productos'));
  assert.ok(textos(r.svg).some((t) => t.t === 'Y 3 productos más en la tabla (los de menos plata en juego).'));
  assert.equal(tabla(r.tabla).filas.length, 18);
  // Con un solo producto comparable no hay «todos sus productos» (sería la misma barra).
  const uno = FICHA.dibujar(analizar(MANO.filter((x) => x.producto === 'X'), 'A'), { ancho: 1120 });
  assert.ok(!barras(uno.svg).some((b) => b.nombre === 'Todos sus productos'));
  assert.equal(barras(uno.svg).length, 1);
});

test('las notas dicen dónde paga de más y de menos, con la plata primero, y contra qué se comparó', () => {
  const r = FICHA.dibujar(analizar(MANO, 'A'), { ancho: 1120 });
  const conf = '( \\((poca base|provisorio: falta precio|puede ser casualidad)\\))?';
  assert.match(r.notas[0], new RegExp('^\\*\\*Donde más paga de más:\\*\\* DAMASCO · X: \\+\\$' + NB + '500, índice 104,2' + conf + '\\.$'));
  assert.match(r.notas[1], new RegExp('^\\*\\*Donde más paga de menos:\\*\\* DAMASCO · Y: ' + MENOS + '\\$' + NB + '800, índice 90,0' + conf + '\\.$'));
  assert.equal(r.notas[2], '**Base:** se compararon 180 de sus 180 bultos con precio (100%), en 8 productos-semana, contra 2 clientes.');
  // Con un solo producto comparable no hay «dónde»: sólo la base.
  const uno = FICHA.dibujar(analizar(MANO.filter((x) => x.producto === 'X'), 'A'), { ancho: 1120 });
  assert.ok(!uno.notas.some((n) => /Donde más/.test(n)));
  // Los avisos: provisorio y poca base, con lo que hay que hacer.
  const prov = FICHA.dibujar(analizar(CREER.concat([R({ cliente: 'A', producto: 'FIRME', fecha: sem(0), cantidad: 500, precio: 0, total: 0, remito: 'mucho' })]), 'A'), { ancho: 900 });
  assert.ok(prov.avisos.some((a) => /todavía no tiene precio: su índice es \*\*provisorio\*\*/.test(a)));
  const poca = FICHA.dibujar(analizar([R({ cliente: 'A', cantidad: 5, precio: 110 }), R({ cliente: 'B', cantidad: 5, precio: 100 })], 'A'), { ancho: 900 });
  assert.ok(poca.avisos.some((a) => a.startsWith('**Poca base:** se compararon sólo 5 bultos en 1 producto-semana.')));
});

test('casos borde: sin cliente, un cliente sin remitos, sin datos, un solo cliente', () => {
  const sin = FICHA.dibujar(FICHA.analizar(A.armarContexto(MANO), {}), { ancho: 900 });
  assert.equal(sin.vacio.titulo, 'Falta elegir el cliente');
  assert.equal(sin.svg, '');
  const nadie = FICHA.dibujar(analizar(MANO, 'NO EXISTE'), { ancho: 900 });
  assert.equal(nadie.vacio.titulo, 'Sin remitos de este cliente');
  assert.equal(nadie.svg, '');
  assert.equal(nadie.kpis.length, 0);
  const vacio = FICHA.dibujar(analizar([], 'A'), { ancho: 900 });
  assert.equal(vacio.vacio.titulo, 'Sin remitos de este cliente');
  // Un solo cliente: no tiene con quién compararse, pero se ve lo suyo y por qué.
  const uno = analizar([R({ cliente: 'SOLO', precio: 100 })], 'SOLO');
  assert.equal(uno.estado, 'sinComparar');
  const r1 = FICHA.dibujar(uno, { ancho: 900 });
  assert.equal(r1.vacio.titulo, 'No hay con qué comparar');
  assert.match(r1.vacio.texto, /En la tabla está cada producto con su motivo\.$/);
  assert.equal(r1.kpis.map((k) => k.t).join('|'), 'Volumen valorizado|Sin precio todavía');
  assert.equal(filaDe(tabla(r1.tabla), 'DAMASCO').celdas.at(-1), 'nadie más llevó lo mismo la misma semana');
  assert.deepEqual(tabla(r1.tabla).pie[0].slice(0, 3), ['Todos sus productos', '10', '0']);
  // Nada de NaN, undefined ni Infinity en ningún caso.
  for (const r of [sin, nadie, vacio, r1]) assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(r)));
});

test('el dibujo no deja pasar nada de lo que trae el Excel: nombres de cliente y de producto con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const prodMalo = '<script>alert(2)</script>';
  const f = [];
  for (let i = 0; i < 4; i++) {
    f.push(R({ cliente: malo, clave: 'MALO', fecha: sem(i), cantidad: 30, precio: 120, remito: 'm' + i }));
    f.push(R({ cliente: 'B', fecha: sem(i), cantidad: 30, precio: 100, remito: 'b' + i }));
    f.push(R({ cliente: malo, clave: 'MALO', producto: prodMalo, envase: '<i>CAJA</i> 5 KG', fecha: sem(i), cantidad: 30, precio: 90, remito: 'n' + i }));
    f.push(R({ cliente: 'B', producto: prodMalo, envase: '<i>CAJA</i> 5 KG', fecha: sem(i), cantidad: 30, precio: 100, remito: 'c' + i }));
  }
  f.push(R({ cliente: malo, clave: 'MALO', producto: '"&<b>', fecha: sem(0), cantidad: 5, precio: 0, total: 0, remito: 'x' }));
  for (const ancho of [360, 800, 1400]) {
    const d = analizar(f, 'MALO');
    const r = FICHA.dibujar(d, { ancho });
    for (const txt of [r.svg, r.tabla]) {
      assert.ok(!txt.includes('<img') && !txt.includes('<script') && !txt.includes('<i>CAJA') && !txt.includes('"&<b>'), 'se coló una etiqueta a ' + ancho);
      assert.ok(txt.includes('&lt;script&gt;'), 'el producto está, escrito como texto');
    }
    assert.ok(r.svg.includes('aria-label="Ficha de &lt;img src=x onerror=alert(1)&gt; &quot;&amp;&#39;'), 'el nombre del cliente, escapado');
    // En los globitos (data-tip, title) las comillas también van escapadas: ningún atributo se corta.
    assert.ok(!/data-tip="[^"]*"[^ >]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
    assert.ok(!/title="[^"]*"[^ >]/.test(r.tabla.replace(/title="[^"]*"/g, 'title=""')));
    for (const m of r.svg.matchAll(/data-tip="([^"]*)"/g)) assert.ok(!/[<>]/.test(m[1]), 'un globito con < o >');
    // Las fichas, notas y avisos son TEXTO (el panel los escapa): van tal cual, sin escapar dos veces.
    const sueltos = r.notas.concat(r.avisos, r.kpis.flatMap((k) => [k.t, k.v, k.s])).join('\n');
    assert.ok(sueltos.includes(prodMalo), 'el producto, tal cual, en las notas');
    assert.ok(!/&lt;|&amp;|&quot;|&#39;/.test(sueltos), 'escapado dos veces');
  }
});

test('el ancho: de 320 a 1800 px nada se sale del dibujo ni se pisa, y la tabla deja lo esencial a cada ancho', () => {
  const T = temporada({ clientes: 10, productos: 7, semanas: 12, porSemana: 1, semilla: 3 });
  // Nombres de producto larguísimos, en mayúsculas anchas.
  const LARGOS = ['MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM', 'LNB 10 CUBETAS BANDEJA CARTON EXPORTACION PRIMERA CALIDAD SELECCIONADA',
    '<img src=x onerror=alert(1)> "&\' WWWWWWWWWWWWWWWWWWWW'];
  const largos = [];
  LARGOS.forEach((p, i) => {
    for (let w = 0; w < 4; w++) {
      largos.push(R({ cliente: 'A', producto: p, fecha: sem(w), cantidad: 30, precio: 60 + 50 * i, remito: 'a' + i + w }));
      largos.push(R({ cliente: 'B', producto: p, fecha: sem(w), cantidad: 30, precio: 100, remito: 'b' + i + w }));
    }
  });
  const casos = [[T, 'CLIENTE 00'], [T, 'CLIENTE 05'], [largos, 'A'], [MANO, 'A'], [CREER, 'A'], [SEMANAS, 'A']];
  const anchos = [100, 320, 360, 480, 559, 560, 640, 719, 720, 899, 900, 1120, 1400, 1800, 5000];
  let mirados = 0, arriba = 0;
  for (const [filas, cli] of casos) {
    for (const momento of ['semana', 'mes']) {
      const d = analizar(filas, cli, { momento });
      for (const ancho of anchos) {
        const r = FICHA.dibujar(d, { ancho });
        const W = Math.max(320, Math.min(1800, ancho));
        const donde = cli + '/' + momento + '/' + ancho;
        if (d.estado !== 'ok') continue;
        assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '"'), donde);
        const ts = textos(r.svg);
        for (const t of ts) {
          // La negrita (700) es más ancha que lo que mide la base.
          const w = A.anchoTexto(t.t, t.tam) * (t.peso === '700' ? 1.1 : 1);
          const izq = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
          assert.ok(izq >= -1 && izq + w <= W + 1, '«' + t.t + '» se sale a ' + donde + ' (' + izq.toFixed(0) + ' a ' + (izq + w).toFixed(0) + ')');
          assert.ok(t.y > 0 && t.y <= r.alto, '«' + t.t + '» se sale por arriba o por abajo a ' + donde);
          assert.ok(!/NaN|undefined|Infinity|null/.test(t.t), 'un texto roto: ' + t.t);
        }
        for (const m of r.svg.matchAll(/ (?:x|x1|x2|cx)="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= -2 && Number(m[1]) <= W + 2, 'una marca se sale: ' + m[0] + ' a ' + donde);
        for (const m of r.svg.matchAll(/<rect x="(-?[\d.]+)" y="[^"]+" width="([\d.]+)"/g)) assert.ok(Number(m[1]) + Number(m[2]) <= W + 2, 'un rectángulo se sale a ' + donde);
        // Ninguna barra pasa de 24 px de alto.
        for (const m of r.svg.matchAll(/<path d="M[\d.]+,([\d.]+)H[^"]*V([\d.]+)/g)) assert.ok(Number(m[2]) - Number(m[1]) <= 24);
        // Arriba de las barras: el nombre de la línea del 100, las flechas y los encabezados no se pisan
        // (los anchos, estimados con un 12% de más).
        const yCab = ts.find((t) => t.t === 'Índice').y;
        const caja = (t) => { const w = A.anchoTexto(t.t, t.tam) * 1.12; const i = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x; return [i, i + w]; };
        const fila = ts.filter((t) => Math.abs(t.y - yCab) < 8);
        assert.ok(fila.some((t) => t.t === 'Los demás = 100'), 'el nombre de la línea del 100 está a ' + donde);
        for (let i = 0; i < fila.length; i++) {
          for (let j = i + 1; j < fila.length; j++) {
            const [a0, a1] = caja(fila[i]), [b0, b1] = caja(fila[j]);
            assert.ok(a1 <= b0 || b1 <= a0, '«' + fila[i].t + '» pisa a «' + fila[j].t + '» a ' + donde);
          }
        }
        // Con el nombre al costado (720 px o más), el nombre no se mete en la zona de las barras;
        // más angosto, el nombre va arriba de su barra, entero si entra.
        const bs = barras(r.svg);
        const xBarras = Math.min(...bs.map((b) => b.izq));
        const nombres = ts.filter((t) => bs.some((b) => b.nombre.startsWith(t.t.replace(/…$/, ''))) && t.t !== 'Los demás = 100');
        assert.ok(nombres.length >= bs.length, 'cada barra con su nombre a ' + donde);
        // 720: con una ventana de 720 px el panel pide 641, y ahí el nombre al costado ya no entraba.
        if (W >= 720) {
          for (const t of nombres) assert.ok(t.ancla === 'end' && t.x <= xBarras - 8, 'un nombre pisa las barras: ' + t.t + ' a ' + donde);
        } else {
          for (const t of nombres) {
            assert.ok(t.ancla === 'start' && t.x === 4, 'arriba de la barra, desde el borde: ' + t.t);
            // Con un fondo blanco que lo tapa entero, dibujado DESPUÉS de la línea del 100 y de la
            // grilla: la línea pasa por detrás y no tacha ninguna letra.
            const re = new RegExp('<rect x="2" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)" fill="#fff"/><text x="4" y="' + t.y + '"');
            const m = re.exec(r.svg);
            assert.ok(m, 'el nombre «' + t.t + '» tiene su fondo blanco a ' + donde);
            const [ry, rw, rh] = m.slice(1).map(Number);
            assert.ok(ry <= t.y - t.tam * 0.8 && ry + rh >= t.y + 2, 'el fondo tapa la altura de la letra');
            assert.ok(rw >= A.anchoTexto(t.t, t.tam) * (t.peso === '700' ? 1.1 : 1), 'el fondo tapa el ancho del nombre');
            assert.ok(m.index > r.svg.indexOf('stroke-dasharray="6 4"'), 'el fondo va después de la línea del 100');
          }
          arriba++;
        }
        mirados++;
      }
    }
  }
  assert.ok(mirados >= 150 && arriba >= 60, mirados + ' dibujos mirados, ' + arriba + ' con el nombre arriba');
  assert.equal(MOD.ANCHO_NOMBRE_ARRIBA, 720);
  // Los nombres larguísimos se cortan con «…» y se leen enteros en el globito.
  for (const ancho of [360, 900]) {
    const r = FICHA.dibujar(analizar(largos, 'A'), { ancho });
    const bs = barras(r.svg);
    for (const p of LARGOS) {
      const b = bs.find((z) => z.nombre === 'DAMASCO · ' + p + ' · CAJA 5 KG.');
      assert.ok(b, 'la barra de ' + p);
      const t = textos(r.svg).find((z) => ('DAMASCO · ' + p).startsWith(z.t.replace(/…$/, '')) && z.t.length > 12);
      assert.ok(t && t.t.endsWith('…'), 'se corta con «…» a ' + ancho + ': ' + (t && t.t));
    }
  }
  // La tabla a cada ancho: las columnas que entran; lo demás, en los globitos.
  const d = analizar(SEMANAS, 'A');
  const columnas = (ancho, n) => tabla(FICHA.dibujar(d, { ancho }).tabla, n).cab;
  assert.deepEqual(columnas(360, 0), ['Producto', 'Su precio', 'Los demás', 'Índice', 'Plata', 'Confianza']);
  assert.deepEqual(columnas(360, 1), ['Semana', 'Índice', 'Plata', 'Nota']);
  assert.deepEqual(columnas(720, 0), ['Producto', 'Bultos', 'Su precio', 'Los demás', 'Índice', 'Plata', 'Confianza']);
  assert.deepEqual(columnas(720, 1), ['Semana', 'Bultos', 'Comparados', 'Índice', 'Plata', 'Nota']);
  assert.deepEqual(columnas(1400, 0), ['Producto', 'Bultos', 'Sin precio', 'Comparados', 'Su precio', 'Los demás', 'Índice', 'Margen ' + NIVEL,
    'De más / de menos', 'Confianza']);
  assert.deepEqual(columnas(1400, 1), ['Semana', 'Bultos', 'Sin precio', 'Comparados', 'Productos', 'Índice', 'De más / de menos', 'Nota']);
  // A 720, lo que no entra va en el globito de los bultos (cuántos se compararon) y en el del índice (el margen).
  const media = tabla(FICHA.dibujar(analizar(MANO, 'A'), { ancho: 720 }).tabla);
  assert.match(filaDe(media, 'DAMASCO · X').crudo, /title="Remitidos: 100 bultos · comparados 100 de 100 bultos con precio, en 4 semanas"/);
  assert.match(filaDe(media, 'DAMASCO · X').crudo, new RegExp('title="Margen de error \\(' + NIVEL + '\\): '));
  // En todas: los anchos suman 100%, cada fila tiene tantas celdas como columnas, y ningún
  // encabezado se corta (van en mayúscula y espaciados: unos 8 px por letra, más el relleno;
  // en un teléfono la tabla mide al menos 540 px, y se desliza adentro de su recuadro).
  for (const [filas, cli] of casos) {
    for (const ancho of [320, 360, 525, 559, 560, 640, 720, 899, 900, 1120, 1400]) {
      const r = FICHA.dibujar(analizar(filas, cli), { ancho });
      const anchoTabla = ancho <= 524 ? 540 : ancho;
      for (const n of [0, 1]) {
        const t = tabla(r.tabla, n);
        if (!t) continue;
        cerca(t.anchos.reduce((a, b) => a + b, 0), 100);
        for (const f of t.filas) assert.equal(f.celdas.length, t.cab.length, cli + ' a ' + ancho);
        for (const p of t.pie) assert.equal(p.length, t.cab.length);
        t.cab.forEach((c, i) => {
          const palabra = Math.max(...c.split(' ').map((w) => w.length));
          assert.ok(palabra * 8 + 12 <= t.anchos[i] / 100 * anchoTabla + 0.5, '«' + c + '» no entra a ' + ancho + ' (' + (t.anchos[i] / 100 * anchoTabla).toFixed(0) + ' px)');
        });
        // Los números no se cortan: cada celda de una columna que no parte entra en su ancho.
        const partir = [...t.crudo.split('<tbody>')[1].matchAll(/<td style="text-align:\w+(;white-space:normal[^"]*)?"/g)];
        // (El pie y el índice van en negrita: 10% más anchos.)
        for (const f of t.filas.concat(t.pie.map((celdas) => ({ celdas, pie: true })))) {
          f.celdas.forEach((v, i) => {
            if (i === 0 || /Nota|Confianza/.test(t.cab[i])) return;
            const negrita = f.pie || t.cab[i] === 'Índice' ? 1.1 : 1;
            assert.ok(A.anchoTexto(v, 12) * negrita + 12 <= t.anchos[i] / 100 * anchoTabla + 0.5, '«' + v + '» no entra en «' + t.cab[i] + '» a ' + ancho);
          });
        }
        assert.ok(partir.length > 0);
      }
    }
  }
});

test('sin jerga en pantalla y sin «90%»: ni en el catálogo, ni en el dibujo, ni en la tabla, ni en los textos', async () => {
  const JERGA = /Paasche|Laspeyres|Fisher|regresi[oó]n|percentil|bootstrap|\bceldas?\b|outlier|\bIC\b|efectos fijos|\bCPD\b|leave-one-out|remuestreo/i;
  const NOVENTA = /margen[^\n·:]{0,30}\b90\b|9 de cada 10|\b90 ?%/i;
  const mirar = (txt, donde) => {
    assert.ok(!JERGA.test(txt), 'jerga en ' + donde + ': «' + (txt.match(JERGA) || [])[0] + '»');
    assert.ok(!NOVENTA.test(txt), '«90%» en ' + donde);
  };
  const CAT = await catalogo();
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'ficha');
  mirar([h.titulo, h.corto, h.pregunta, h.origen, ...h.comoSeLee, ...h.controles.map((c) => c.t)].join('\n'), 'el catálogo');
  const datos = temporada({ clientes: 10, productos: 5, semanas: 8, semilla: 11 }).concat(CREER, [
    R({ cliente: 'A', producto: 'RARO', precio: 1000 }), R({ cliente: 'B', producto: 'RARO', precio: 100 }), R({ cliente: 'C', producto: 'RARO', precio: 101 }),
  ]);
  for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
    for (const base of ['todos', 'elegidos']) {
      for (const cliente of ['A', 'CLIENTE 01', 'CLIENTE 04', 'NADIE']) {
        for (const ancho of [360, 720, 1400]) {
          const r = CAT.correrHerramienta('ficha', datos, { cliente, momento, base, seguidos: ['A', 'B', 'CLIENTE 01'] }, { ancho });
          mirar([visibles(r.svg), visibles(r.tabla), ...r.notas, ...r.avisos, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]),
            r.vacio ? r.vacio.titulo + '\n' + r.vacio.texto : ''].join('\n'), cliente + '/' + momento + '/' + base + '/' + ancho);
          assert.ok(r.kpis.length <= 4, 'como mucho cuatro fichas');
          assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(r)), 'algo roto en ' + cliente + '/' + momento + '/' + base + '/' + ancho);
        }
      }
    }
  }
});

// ══ LA CUENTA, A MANO, EN TRES CASOS MÁS (los del revisor) ═══════════════════════════
// CASO 1 (la misma semana). CIRUELA · X en CAJA 10 KG e Y en BIN. Lunes 2/11, 9/11 y 16/11.
//   X 2/11:  A 10 a 200 (2.000) · B 5 a 180 (900) · C 15 a 220 (3.300) y 5 sin precio.
//            Los demás para A: (900 + 3.300) / (5 + 15) = 210 → a precio de ellos, 10 × 210 = 2.100.
//   X 9/11:  A 20 a 150 (3.000) · B 10 a 160 → 20 × 160 = 3.200.
//   X 16/11: A 10 SIN precio · B 10 a 170 → A no se compara esa semana (cuenta en el volumen).
//   Y 2/11:  A 8 a 50 (400) · B 12 a 60 → 8 × 60 = 480.
//   X: 5.000 / 5.300 = 94,34 · −$ 300 · su precio 5.000/30 = 166,67 · los demás 5.300/30 = 176,67.
//   Y: 400 / 480 = 83,33 · −$ 80.   Todos: 5.400 / 5.780 = 93,43 · −$ 380.
//   Semanas: 2/11 (2.000 + 400) / (2.100 + 480) = 93,02 con 18 bultos (poca base); 9/11 3.000 / 3.200 =
//   93,75 con 20; 16/11 sin índice: todo sin precio todavía.
//   Volumen valorizado: X 2/11 vale 6.200/30 el bulto (todos, él incluido) → 10 × 206,67; X 9/11
//   4.600/30 → 20 × 153,33; X 16/11 1.700/10 → 10 × 170 (lo sin precio también); Y 1.120/20 → 8 × 56.
const CASO1 = [
  R({ cliente: 'A', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-02', cantidad: 10, precio: 200, remito: 'a0' }),
  R({ cliente: 'B', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-03', cantidad: 5, precio: 180, remito: 'b0' }),
  R({ cliente: 'C', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-04', cantidad: 15, precio: 220, remito: 'c0' }),
  R({ cliente: 'C', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-04', cantidad: 5, precio: 0, total: 0, remito: 'c0s' }),
  R({ cliente: 'A', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-09', cantidad: 20, precio: 150, remito: 'a1' }),
  R({ cliente: 'B', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-10', cantidad: 10, precio: 160, remito: 'b1' }),
  R({ cliente: 'A', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-16', cantidad: 10, precio: 0, total: 0, remito: 'a2' }),
  R({ cliente: 'B', familia: 'CIRUELA', producto: 'X', envase: 'CAJA 10 KG', fecha: '2026-11-16', cantidad: 10, precio: 170, remito: 'b2' }),
  R({ cliente: 'A', familia: 'CIRUELA', producto: 'Y', envase: 'BIN', fecha: '2026-11-02', cantidad: 8, precio: 50, remito: 'ay' }),
  R({ cliente: 'B', familia: 'CIRUELA', producto: 'Y', envase: 'BIN', fecha: '2026-11-05', cantidad: 12, precio: 60, remito: 'by' }),
];
// CASO 3 (contra quién). Un solo producto-semana: A 10 a 100 · B 10 a 120 · C 10 a 80 · D 20 a 90.
//   Contra todos: (1.200 + 800 + 1.800) / 40 = 95 → 1.000 / 950 = 105,26 · +$ 50.
//   Contra los elegidos A, B y D: (1.200 + 1.800) / 30 = 100 → 100,0 · $ 0 (C no cuenta).
//   Su volumen valorizado: 10 × 96 (4.800 / 50, todos) = 960, el 20% de los 4.800 de TODOS los
//   clientes, se compare contra quien se compare.
const CASO3 = [R({ cliente: 'A', cantidad: 10, precio: 100, remito: 'a' }), R({ cliente: 'B', cantidad: 10, precio: 120, remito: 'b' }),
  R({ cliente: 'C', cantidad: 10, precio: 80, remito: 'c' }), R({ cliente: 'D', cantidad: 20, precio: 90, remito: 'd' })];

test('la cuenta a mano, tres casos más: dos envases y consignación; el mismo mes con el envase escrito distinto; contra todos, contra 3 elegidos y contra 1', () => {
  // CASO 1.
  const d = analizar(CASO1, 'A');
  assert.equal(d.estado, 'ok');
  const x = d.productos.find((p) => p.producto === 'X'), y = d.productos.find((p) => p.producto === 'Y');
  cerca(x.pagado, 5000); cerca(x.aRef, 5300); cerca(x.indice, 5000 / 5300 * 100); cerca(x.brecha, -300);
  cerca(x.suPrecio, 5000 / 30); cerca(x.demas, 5300 / 30);
  assert.deepEqual([x.q, x.qP, x.qSin, x.qComp, x.nCeldas, x.otros], [40, 30, 10, 30, 2, 2]);
  assert.equal(x.pocaBase, true, 'dos semanas: poca base');
  cerca(y.indice, 400 / 480 * 100); cerca(y.brecha, -80); cerca(y.suPrecio, 50); cerca(y.demas, 60);
  assert.equal(y.otros, 1);
  cerca(d.general.indice, 5400 / 5780 * 100); cerca(d.general.brecha, -380);
  assert.deepEqual([d.general.qComp, d.general.nCeldas, d.general.ventanas, d.general.otros], [38, 3, 2, 2]);
  assert.deepEqual(d.ventanas.map((w) => (w.indice == null ? null : Math.round(w.indice * 100) / 100)), [93.02, 93.75, null]);
  assert.deepEqual(d.ventanas.map((w) => w.brecha), [-180, -200, null]);
  assert.deepEqual(d.ventanas.map((w) => w.pocaBase), [true, false, true]);
  assert.equal(d.ventanas[2].motivo, 'todo sin precio todavía');
  cerca(d.cli.vv, 10 * 6200 / 30 + 20 * 4600 / 30 + 10 * 170 + 8 * 56, 1e-6);
  const t = tabla(FICHA.dibujar(d, { ancho: 1120 }).tabla);
  assert.deepEqual(filaDe(t, 'CIRUELA · X').celdas, ['CIRUELA · X · CAJA 10 KG', '40', '10', '30 · 2 sem.', '$ 167', '$ 177', '94,3', '—', MENOS + '$ 300', 'Poca base']);
  // En «todos», los dos precios por bulto van con «—»: X e Y no se promedian.
  assert.deepEqual(t.pie[0].slice(0, 7), ['Todos sus productos', '48', '10', '38 · 2 sem.', '—', '—', '93,4']);
  assert.equal(t.pie[0][8], MENOS + '$ 380');
  // CASO 2: el mismo mes. A 10 a 100 (2/11) y 30 a 120 (23/11) en «CAJA 10 KG» y «CAJA CARTON 10KG»; B
  // 20 a 110 (9/11) en «10 KILOS»: la misma caja. 4.600 / (40 × 110) = 104,55 · +$ 200. La misma semana, no.
  const c2 = [R({ cliente: 'A', fecha: '2026-11-02', cantidad: 10, precio: 100, envase: 'CAJA 10 KG', remito: 'a0' }),
    R({ cliente: 'A', fecha: '2026-11-23', cantidad: 30, precio: 120, envase: 'CAJA CARTON 10KG', remito: 'a3' }),
    R({ cliente: 'B', fecha: '2026-11-09', cantidad: 20, precio: 110, envase: '10 KILOS', remito: 'b1' })];
  const dm = analizar(c2, 'A', { momento: 'mes' });
  assert.equal(dm.productos.length, 1);
  cerca(dm.productos[0].indice, 4600 / 4400 * 100); cerca(dm.productos[0].brecha, 200);
  cerca(dm.productos[0].suPrecio, 115); cerca(dm.productos[0].demas, 110);
  assert.equal(analizar(c2, 'A').productos[0].motivo, 'nadie más llevó lo mismo la misma semana');
  // CASO 3: contra todos, contra tres elegidos (A, B y D) y contra uno solo (A).
  cerca(analizar(CASO3, 'A').general.indice, 1000 / 950 * 100);
  cerca(analizar(CASO3, 'A').general.brecha, 50);
  const tres = analizar(CASO3, 'A', { base: 'elegidos', seguidos: ['A', 'B', 'D'] });
  cerca(tres.general.indice, 100); cerca(tres.general.brecha, 0);
  assert.equal(tres.general.otros, 2);
  const rt = FICHA.dibujar(tres, { ancho: 900 });
  assert.equal(rt.kpis[0].v, '100,0');
  assert.equal(rt.kpis[1].t, 'Pagó como los demás');
  // El volumen es contra TODOS los clientes, se compare contra quien se compare.
  assert.equal(rt.kpis[2].s, '10 bultos, cada uno a lo que valía esa semana: el 20% de lo de todos los clientes');
  assert.ok(rt.notas.includes('**Contra sólo los elegidos:** se lo compara con los otros 2 clientes elegidos; los demás no cuentan.'));
  const uno = analizar(CASO3, 'A', { base: 'elegidos', seguidos: ['A'] });
  assert.equal(uno.estado, 'sinComparar');
  assert.equal(uno.productos[0].motivo, 'ningún otro elegido llevó lo mismo la misma semana');
  assert.match(FICHA.dibujar(uno, { ancho: 900 }).vacio.texto, /^Ningún otro cliente elegido llevó lo mismo en el mismo momento\. Sumá más clientes a los elegidos/);
});

test('día por día: la línea une el día siguiente con remitos (un domingo sin movimiento no corta) y se corta si en el medio hubo un día con remitos (comoSeLee[4])', () => {
  // A contra B. Lun 2/11 110 · mar 3/11 A sin precio (B sí) · jue 5/11 90 · sáb 7/11 105 · lun 9/11 95
  // (el domingo 8 no hubo remitos) · mar 10/11 sólo B · mié 11/11 100 · lun 16/11 100 (cinco días sin nada).
  const f = [];
  const par = (fecha, pa, i) => {
    f.push(R({ cliente: 'A', fecha, cantidad: 30, precio: pa, total: pa ? undefined : 0, remito: 'a' + i }));
    f.push(R({ cliente: 'B', fecha, cantidad: 30, precio: 100, remito: 'b' + i }));
  };
  par('2026-11-02', 110, 1); par('2026-11-03', 0, 2); par('2026-11-05', 90, 3); par('2026-11-07', 105, 4); par('2026-11-09', 95, 5);
  f.push(R({ cliente: 'B', fecha: '2026-11-10', cantidad: 30, precio: 100, remito: 'b-sola' }));
  par('2026-11-11', 100, 6); par('2026-11-16', 100, 7);
  const d = analizar(f, 'A', { momento: 'dia' });
  assert.deepEqual(d.ventanas.map((w) => w.ventana), ['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-07', '2026-11-09', '2026-11-11', '2026-11-16']);
  assert.equal(d.ventanas[1].motivo, 'todo sin precio todavía');
  // 2→5: el martes A llevó algo que no se comparó (se corta). 5→7: el viernes nadie remitió (une).
  // 7→9: el domingo nadie remitió (une). 9→11: el martes remitió B (se corta). 11→16: cinco días (se corta).
  assert.deepEqual(d.ventanas.filter((w) => w.indice != null).map((w) => w.une), [false, false, true, true, false, false]);
  const r = FICHA.dibujar(d, { ancho: 1120 });
  assert.ok(textos(r.svg).some((t) => t.t === 'Día por día'));
  const linea = /<path d="([^"]+)" fill="none" stroke="#666666" stroke-width="1.5" stroke-opacity=".55"/.exec(r.svg)[1];
  assert.equal((linea.match(/M/g) || []).length, 4);
  assert.equal((linea.match(/L/g) || []).length, 2);
  // La semana y el mes, como siempre: la siguiente, o se corta.
  const ds = analizar(SEMANAS, 'A');
  assert.deepEqual(ds.ventanas.filter((w) => w.indice != null).map((w) => w.une), [false, true, true, false, true]);
});

test('lo que el color dice y lo que se sale del dibujo: la ficha de arriba sólo se pinta si se decide, y una flechita marca lo que pasa del borde', () => {
  // La ficha de arriba va de color (verde azulado o rojo) sólo si el número es sólido: si no, en tinta.
  const firme = (p) => {
    const f = [];
    for (let i = 0; i < 6; i++) { f.push(R({ cliente: 'A', fecha: sem(i), cantidad: 20, precio: p, remito: 'a' + i })); f.push(R({ cliente: 'B', fecha: sem(i), cantidad: 20, precio: 100, remito: 'b' + i })); }
    return FICHA.dibujar(analizar(f, 'A'), { ancho: 900 });
  };
  assert.deepEqual(firme(130).kpis.slice(0, 2).map((k) => k.tono), ['mas', 'mas']);
  assert.deepEqual(firme(70).kpis.slice(0, 2).map((k) => k.tono), ['menos', 'menos']);
  const casi = FICHA.dibujar(analizar(CREER.filter((r) => r.producto === 'CASI'), 'A'), { ancho: 900 });
  assert.equal(casi.kpis[0].s.endsWith('(puede ser casualidad)'), true);
  assert.deepEqual(casi.kpis.slice(0, 2).map((k) => k.tono), ['', '']);
  // Sin margen no es «exacto»: con tan poca base todavía no se puede calcular.
  const poca = FICHA.dibujar(analizar([R({ cliente: 'A', cantidad: 30, precio: 110 }), R({ cliente: 'B', cantidad: 30, precio: 100 })], 'A'), { ancho: 900 });
  assert.equal(poca.kpis[0].s, 'paga 10,0% más que los demás por lo mismo; todavía no se puede calcular el margen de error (poca base)');
  // Un índice de 300 o de 40 va al borde, con su flechita y el número de verdad al costado y en el globito.
  const f = [];
  for (let i = 0; i < 3; i++) {
    f.push(R({ cliente: 'A', producto: 'CARO', fecha: sem(i), cantidad: 10, precio: 300, remito: 'ac' + i }), R({ cliente: 'B', producto: 'CARO', fecha: sem(i), cantidad: 10, precio: 100, remito: 'bc' + i }));
    f.push(R({ cliente: 'A', producto: 'BARATO', fecha: sem(i), cantidad: 10, precio: 40, remito: 'ab' + i }), R({ cliente: 'B', producto: 'BARATO', fecha: sem(i), cantidad: 10, precio: 100, remito: 'bb' + i }));
  }
  const r = FICHA.dibujar(analizar(f, 'A'), { ancho: 1120 });
  const ts = textos(r.svg);
  assert.ok(ts.some((t) => t.t === '▶') && ts.some((t) => t.t === '◀'), 'las dos flechitas');
  assert.ok(ts.some((t) => t.t === '300,0') && ts.some((t) => t.t === '40,0'));
  assert.match(barras(r.svg).find((b) => b.nombre.startsWith('DAMASCO · CARO')).tip, /Precio comparable: 300,0 \(\+200,0% contra los demás\)/);
  // En «semana por semana», lo mismo hacia arriba y hacia abajo.
  const g = [];
  [[250, 30], [100, 30], [30, 30]].forEach(([p, q], i) => { g.push(R({ cliente: 'A', fecha: sem(i), cantidad: q, precio: p, remito: 'ga' + i }), R({ cliente: 'B', fecha: sem(i), cantidad: q, precio: 100, remito: 'gb' + i })); });
  const rg = textos(FICHA.dibujar(analizar(g, 'A'), { ancho: 1120 }).svg);
  assert.ok(rg.some((t) => t.t === '▲') && rg.some((t) => t.t === '▼'), 'las flechitas de la semana que se pasa');
});

test('las tablas cambian a los 560 y a los 900 px justos, y una temporada que cruza el año dice «ene» con el año', () => {
  const d = analizar(SEMANAS, 'A');
  const cab = (ancho) => tabla(FICHA.dibujar(d, { ancho }).tabla).cab;
  assert.deepEqual(cab(559), ['Producto', 'Su precio', 'Los demás', 'Índice', 'Plata', 'Confianza']);
  assert.deepEqual(cab(560), ['Producto', 'Bultos', 'Su precio', 'Los demás', 'Índice', 'Plata', 'Confianza']);
  assert.deepEqual(cab(899), cab(560));
  assert.equal(cab(900).length, 10);
  assert.equal(MOD.ANCHO_ANGOSTO, A.TABLA_ANGOSTA, 'el mismo corte que la tabla de la base');
  // Doce semanas de noviembre a enero: las marcas del tiempo son los meses, y enero lleva el año.
  const f = [];
  for (let i = 0; i < 13; i++) {
    const fecha = new Date(Date.UTC(2026, 10, 2 + 7 * i)).toISOString().slice(0, 10);
    f.push(R({ cliente: 'A', fecha, cantidad: 30, precio: 100 + (i % 3), remito: 'a' + i }), R({ cliente: 'B', fecha, cantidad: 30, precio: 100, remito: 'b' + i }));
  }
  for (const momento of ['semana', 'mes']) {
    const ts = textos(FICHA.dibujar(analizar(f, 'A', { momento }), { ancho: 1120 }).svg).map((t) => t.t);
    assert.ok(ts.includes('ene 2027') && ts.includes('dic'), momento + ': ' + ts.filter((t) => /^(nov|dic|ene)/.test(t)).join(','));
  }
});

test('los raros del cliente no se cuentan como «sin precio todavía», y el aviso de provisorio lo dice', () => {
  // A: tres semanas de 20 a 105 contra B y C a 100; además, 10 a 1.000 la primera semana (raro: más del
  // triple de lo del medio, 102,5) y 55 sin precio la segunda. 125 bultos: 60 con precio, 55 sin, 10 raros.
  const f = [];
  for (let i = 0; i < 3; i++) {
    for (const [c, p] of [['A', 105], ['B', 100], ['C', 100]]) f.push(R({ cliente: c, fecha: sem(i), cantidad: 20, precio: p, remito: c + i }));
  }
  f.push(R({ cliente: 'A', fecha: sem(0), cantidad: 10, precio: 1000, remito: 'araro' }), R({ cliente: 'A', fecha: sem(1), cantidad: 55, precio: 0, total: 0, remito: 'asin' }));
  const d = analizar(f, 'A');
  assert.deepEqual([d.cli.q, d.cli.qP, d.cli.qSin, d.cli.qRaro], [125, 60, 55, 10]);
  const r = FICHA.dibujar(d, { ancho: 900 });
  const k = r.kpis.find((x) => x.t === 'Sin precio todavía');
  assert.equal(k.v, A.fmtPct(55 / 125 * 100));
  assert.equal(k.s, '55 bultos en consignación sin liquidar: cuentan en el volumen, no en el precio. 10 más con un precio raro, afuera del precio');
  // Provisorio: 65 de 125 sin un precio que sirva (52%): 55 sin liquidar y 10 raros. El aviso lo dice.
  assert.ok(r.avisos.some((a) => a.startsWith('Más de la mitad de lo que se llevó (**' + A.fmtPct(65 / 125 * 100) + '**) todavía no tiene precio o lo tiene raro: su índice es **provisorio**.')), r.avisos.join(' | '));
  assert.match(barras(r.svg)[0].tip, /\n⚠ Provisorio: 52% de esos bultos todavía no tiene precio o lo tiene raro/);
  // Sin raros (esos 10, sin liquidar), sin la aclaración.
  const sinRaro = FICHA.dibujar(analizar(f.filter((x) => x.remito !== 'araro').concat([R({ cliente: 'A', fecha: sem(0), cantidad: 10, precio: 0, total: 0, remito: 'asin2' })]), 'A'), { ancho: 900 });
  assert.ok(sinRaro.avisos.some((a) => a.startsWith('Más de la mitad de lo que se llevó (**52%**) todavía no tiene precio: su índice es **provisorio**.')), sinRaro.avisos.join(' | '));
});

// ══ REVISIÓN: OTRAS CUENTAS A MANO Y LO QUE LAS MUTACIONES DEJABAN PASAR ═══════════════
// CASO H1 (la semana del 2/11, PERA, todos, al menos 1 cliente más).
//   X «CAJA 5 KG.», semana del 2/11: A 10 bultos a $ 100 con TOTAL $ 1.100 (manda el total) · B 5 a 90
//     y 5 sin precio · C 15 a 110 · E 3 sin precio (llevó lo mismo, pero no cuenta: sin precio).
//     Los demás para A: (450 + 1.650) / (5 + 15) = 105 el bulto → a precio de los demás 1.050.
//     Índice 1.100 / 1.050 = 104,76 · +$ 50 · su precio 1.100 / 10 = 110 · los demás 105.
//   X, semana del 9/11: A 20 a 100; B 10 sin precio → sin con qué comparar (los demás sin precio).
//     Su precio NO es 3.100 / 30: lo no comparado no entra (es 110, el de lo comparado).
//   Y «BIN», semana del 2/11: A 4 a 50 · C 6 a 40 · D 10 a 46 → (240 + 460) / 16 = 43,75; 4 × 43,75 = 175.
//     Índice 200 / 175 = 114,29 · +$ 25.
//   Él: (1.100 + 200) / (1.050 + 175) = 1.300 / 1.225 = 106,12 · +$ 75 · 14 de 34 bultos con precio
//     comparados (41%), contra 3 clientes (B, C y D; E no, que no tenía precio).
//   Volumen valorizado: X 2/11 a 3.200 / 30 (todos con precio, él incluido) = 106,67 → 10 × 106,67;
//     X 9/11 2.000 / 20 = 100 → 20 × 100; Y 900 / 20 = 45 → 4 × 45: 1.066,67 + 2.000 + 180 = 3.246,67.
//     De todos: B 10 × 106,67 + 10 × 100 = 2.066,67 · C 15 × 106,67 + 6 × 45 = 1.870 · D 450 ·
//     E 3 × 106,67 = 320 → 7.953,33; el 40,8% es de A.
const H = (o) => R({ familia: 'PERA', producto: 'X', envase: 'CAJA 5 KG.', fecha: '2026-11-02', ...o });
const H1 = [
  H({ cliente: 'A', cantidad: 10, precio: 100, total: 1100, remito: 'a0' }),
  H({ cliente: 'B', cantidad: 5, precio: 90, remito: 'b0', fecha: '2026-11-03' }),
  H({ cliente: 'B', cantidad: 5, precio: 0, total: 0, remito: 'b0s', fecha: '2026-11-03' }),
  H({ cliente: 'C', cantidad: 15, precio: 110, remito: 'c0', fecha: '2026-11-04' }),
  H({ cliente: 'E', cantidad: 3, precio: 0, total: 0, remito: 'e0', fecha: '2026-11-04' }),
  H({ cliente: 'A', cantidad: 20, precio: 100, remito: 'a1', fecha: '2026-11-09' }),
  H({ cliente: 'B', cantidad: 10, precio: 0, total: 0, remito: 'b1', fecha: '2026-11-10' }),
  H({ cliente: 'A', producto: 'Y', envase: 'BIN', cantidad: 4, precio: 50, remito: 'ay' }),
  H({ cliente: 'C', producto: 'Y', envase: 'BIN', cantidad: 6, precio: 40, remito: 'cy' }),
  H({ cliente: 'D', producto: 'Y', envase: 'BIN', cantidad: 10, precio: 46, remito: 'dy' }),
];
// CASO H2 (el mismo mes, contra los elegidos A, B y D; NADIE está elegido y no compró nada).
//   Z, noviembre: A 8 a 200 («CAJA 10 KG») y 12 a 180 («CAJA CARTON 10KG»: la misma caja) = 3.760 ·
//     B 10 a 220 · C 30 a 150 (no elegido) · D 10 a 240 y 10 sin precio.
//   Contra los elegidos: (2.200 + 2.400) / 20 = 230 → 20 × 230 = 4.600: índice 81,74 · −$ 840 · su
//     precio 188 · los demás 230. Contra todos: (2.200 + 4.500 + 2.400) / 50 = 182 → 3.640: índice
//     103,30 · +$ 120. El envase que se muestra es el más llevado: «CAJA CARTON 10KG» (12 contra 8).
const Z = (o) => R({ familia: 'PERA', producto: 'Z', ...o });
const H2 = [
  Z({ cliente: 'A', envase: 'CAJA 10 KG', fecha: '2026-11-02', cantidad: 8, precio: 200, remito: 'a1' }),
  Z({ cliente: 'A', envase: 'CAJA CARTON 10KG', fecha: '2026-11-20', cantidad: 12, precio: 180, remito: 'a2' }),
  Z({ cliente: 'B', envase: 'CAJA 10 KG', fecha: '2026-11-05', cantidad: 10, precio: 220, remito: 'b' }),
  Z({ cliente: 'C', envase: 'CAJA 10 KG', fecha: '2026-11-06', cantidad: 30, precio: 150, remito: 'c' }),
  Z({ cliente: 'D', envase: 'CAJA 10KG', fecha: '2026-11-25', cantidad: 10, precio: 240, remito: 'd' }),
  Z({ cliente: 'D', envase: 'CAJA 10KG', fecha: '2026-11-25', cantidad: 10, precio: 0, total: 0, remito: 'ds' }),
];

test('la cuenta a mano, otros dos casos: lo que manda el total, lo no comparado fuera de su precio, «contra cuántos» sólo con precio, y el mismo mes contra los elegidos', () => {
  const d = analizar(H1, 'A');
  assert.equal(d.estado, 'ok');
  cerca(d.general.indice, 1300 / 1225 * 100);
  cerca(d.general.brecha, 75);
  assert.deepEqual([d.general.qComp, d.general.qP, d.general.otros], [14, 34, 3]);
  cerca(d.general.cobertura, 14 / 34);
  const X = prod(d, 'X'), Y = prod(d, 'Y');
  cerca(X.indice, 1100 / 1050 * 100); cerca(X.brecha, 50); cerca(X.suPrecio, 110); cerca(X.demas, 105);
  assert.deepEqual([X.qComp, X.qP, X.q, X.nCeldas, X.otros], [10, 30, 30, 1, 2]);
  cerca(Y.indice, 200 / 175 * 100); cerca(Y.brecha, 25); cerca(Y.suPrecio, 50); cerca(Y.demas, 43.75);
  assert.deepEqual(d.productos.map((p) => p.producto), ['Y', 'X'], 'arriba el que más paga');
  cerca(sumar(d.productos, (p) => p.brecha || 0), d.general.brecha);
  assert.deepEqual(d.ventanas.map((w) => w.indice == null ? w.motivo : Math.round(w.indice * 100) / 100),
    [106.12, 'los demás que llevaron lo mismo la misma semana todavía no tienen precio']);
  cerca(d.cli.vv, 1066.6666666666667 + 2000 + 180, 1e-6);
  cerca(d.cli.parte, 3246.6666666666667 / 7953.333333333333, 1e-9);
  const r = FICHA.dibujar(d, { ancho: 1120 });
  assert.equal(r.kpis[2].s, '34 bultos, cada uno a lo que valía esa semana: el 41% de lo de todos los clientes');
  assert.equal(r.notas[0], '**Donde más paga de más:** PERA · X: +$' + NB + '50, índice 104,8 (poca base); PERA · Y: +$' + NB + '25, índice 114,3 (poca base).');
  assert.equal(r.notas[1], '**Base:** se compararon 14 de sus 34 bultos con precio (41%), en 2 productos-semana, contra 3 clientes.');
  const t = tabla(r.tabla);
  assert.deepEqual(filaDe(t, 'PERA · X').celdas.slice(0, 9), ['PERA · X · CAJA 5 KG.', '30', '0', '10 · 1 sem.', '$ 110', '$ 105', '104,8', '—', '+$ 50']);
  // H2: el mismo mes, contra los elegidos y contra todos.
  const opc = { momento: 'mes', seguidos: ['A', 'B', 'D', 'NADIE'] };
  const de = analizar(H2, 'A', { ...opc, base: 'elegidos' });
  const pz = de.productos[0];
  cerca(de.general.indice, 3760 / 4600 * 100); cerca(de.general.brecha, -840);
  cerca(pz.suPrecio, 188); cerca(pz.demas, 230);
  assert.equal(pz.envase, 'CAJA CARTON 10KG', 'el envase más llevado');
  assert.equal(de.general.otros, 2);
  assert.equal(de.ventanas.length, 1);
  const rde = FICHA.dibujar(de, { ancho: 900 });
  // NADIE está elegido pero no compró en lo que se mira: «los otros 2», no «los otros 3».
  assert.ok(rde.notas.includes('**Contra sólo los elegidos:** se lo compara con los otros 2 clientes elegidos; los demás no cuentan.'), rde.notas.join(' | '));
  assert.ok(rde.avisos.some((a) => a.endsWith('con más fechas, la comparación se afirma; también sumando clientes a los elegidos.')), rde.avisos.join(' | '));
  const dt = analizar(H2, 'A', { ...opc, base: 'todos' });
  cerca(dt.general.indice, 3760 / 3640 * 100); cerca(dt.general.brecha, 120); cerca(dt.productos[0].demas, 182);
  assert.equal(dt.general.otros, 3);
  assert.ok(FICHA.dibujar(dt, { ancho: 900 }).avisos.some((a) => a.endsWith('con más fechas, la comparación se afirma.')));
  // C, que no está elegido: no se compara; contra todos, 150 contra (3.760 + 2.200 + 2.400) / 40 = 209.
  assert.equal(FICHA.dibujar(analizar(H2, 'C', { ...opc, base: 'elegidos' }), { ancho: 900 }).vacio.titulo, 'No se lo compara');
  cerca(analizar(H2, 'C', { ...opc, base: 'todos' }).general.indice, 150 / 209 * 100);
});

test('los precios raros los cuenta la ficha (avisaRaros): sólo los del cliente, con la regla, y el catálogo no repite el suyo', async () => {
  assert.equal(FICHA.avisaRaros, true);
  const CAT = await catalogo();
  // W, semana del 2/11: A 10 a 100 y 2 a 1.000 (raro: lo del medio es 102,5) · B 10 a 95 · C 10 a 105.
  //   A contra (950 + 1.050) / 20 = 100: índice 100,0 y $ 0. B contra (1.000 + 1.050) / 20 = 102,5: 92,7.
  const W = (o) => R({ producto: 'W', fecha: '2026-11-02', ...o });
  const f = [W({ cliente: 'A', cantidad: 10, precio: 100, remito: 'a' }), W({ cliente: 'A', cantidad: 2, precio: 1000, remito: 'ar' }),
    W({ cliente: 'B', cantidad: 10, precio: 95, remito: 'b' }), W({ cliente: 'C', cantidad: 10, precio: 105, remito: 'c' })];
  const raroDe = (r) => r.avisos.filter((a) => /precio raro/.test(a));
  const ra = CAT.correrHerramienta('ficha', f, { cliente: 'A' }, { ancho: 900 });
  assert.equal(ra.kpis[0].v, '100,0');
  assert.equal(ra.kpis[1].t, 'Pagó como los demás');
  assert.deepEqual(raroDe(ra), ['Se dejaron **afuera del precio 2 bultos suyos** con un precio raro: ' + MOD.AVISO_RARO]);
  // Lo sin precio no es raro: no se suma a ese número.
  const conSin = f.concat([W({ cliente: 'A', cantidad: 7, precio: 0, total: 0, remito: 'as' })]);
  assert.deepEqual(raroDe(CAT.correrHerramienta('ficha', conSin, { cliente: 'A' }, { ancho: 900 })), ['Se dejaron **afuera del precio 2 bultos suyos** con un precio raro: ' + MOD.AVISO_RARO]);
  assert.match(MOD.AVISO_RARO, /^más del triple o menos de un tercio de lo que se pagó por lo mismo esa semana\. .*siguen contando en el volumen/);
  // B no tiene raros: el de A no es de su ficha (el catálogo, sin avisaRaros, lo habría avisado igual).
  const rb = CAT.correrHerramienta('ficha', f, { cliente: 'B' }, { ancho: 900 });
  assert.equal(rb.kpis[0].v, '92,7');
  assert.deepEqual(raroDe(rb), []);
  // Uno solo: «1 bulto suyo».
  const uno = f.map((x) => (x.remito === 'ar' ? { ...x, cantidad: 1, total: 1000 } : x));
  assert.deepEqual(raroDe(CAT.correrHerramienta('ficha', uno, { cliente: 'A' }, { ancho: 900 })), ['Se dejaron **afuera del precio 1 bulto suyo** con un precio raro: ' + MOD.AVISO_RARO]);
  // Si no se lo compara (no está entre los elegidos), nada de raros: se dice eso y nada más.
  const fuera = CAT.correrHerramienta('ficha', f, { cliente: 'A', base: 'elegidos', seguidos: ['B', 'C'] }, { ancho: 900 });
  assert.equal(fuera.vacio.titulo, 'No se lo compara');
  assert.deepEqual(raroDe(fuera), []);
  // Si TODO lo suyo con precio es raro, el cartel ya lo explica: el aviso no lo repite.
  const todo = CAT.correrHerramienta('ficha', f.filter((x) => x.remito !== 'a'), { cliente: 'A' }, { ancho: 900 });
  assert.equal(todo.vacio.titulo, 'Su precio quedó afuera');
  assert.deepEqual(raroDe(todo), []);
  // Tiene precio pero nada se pudo comparar, y además un raro: el aviso sí va (el cartel habla de otra cosa).
  const sinRef = [W({ cliente: 'A', cantidad: 10, precio: 100, remito: 'a1' }), W({ cliente: 'A', cantidad: 10, precio: 100, remito: 'a2' }),
    W({ cliente: 'A', cantidad: 2, precio: 1000, remito: 'ar' }), W({ cliente: 'A', producto: 'V', cantidad: 5, precio: 80, remito: 'v' })];
  const rs = CAT.correrHerramienta('ficha', sinRef, { cliente: 'A' }, { ancho: 900 });
  assert.equal(rs.vacio.titulo, 'No hay con qué comparar');
  assert.equal(raroDe(rs).length, 1);
});

test('lo que la revisión encontró sin clavar: el piso por producto Y envase, el envase más llevado, el mes salteado, el orden de lo no comparado, el raro de los demás por mes y el volumen', () => {
  // 1. El piso del margen se mide producto Y envase: A paga 20% más en la caja de 5 y 10% menos en la de 8,
  //    las dos parejas todas las semanas. Juntando los envases, el vaivén sería enorme.
  const f = [];
  for (let i = 0; i < 5; i++) {
    f.push(R({ cliente: 'A', envase: 'CAJA 5 KG', fecha: sem(i), cantidad: 20, precio: 120 + i % 2, remito: 'a5' + i }));
    f.push(R({ cliente: 'B', envase: 'CAJA 5 KG', fecha: sem(i), cantidad: 20, precio: 100, remito: 'b5' + i }));
    f.push(R({ cliente: 'A', envase: 'CAJA 8 KG', fecha: sem(i), cantidad: 20, precio: 90 - i % 2, remito: 'a8' + i }));
    f.push(R({ cliente: 'B', envase: 'CAJA 8 KG', fecha: sem(i), cantidad: 20, precio: 100, remito: 'b8' + i }));
  }
  const ctx = A.armarContexto(f);
  const comp = A.comparables(ctx);
  const grupos = (clave) => {
    const out = [];
    for (const o of comp.values()) {
      const g = new Map();
      for (const c of o.celdas) g.set(clave(c), (g.get(clave(c)) || []).concat([c]));
      out.push(...g.values());
    }
    return out;
  };
  const bien = A.dispersion(grupos((c) => c.item + '|' + c.env)), mal = A.dispersion(grupos((c) => c.item));
  const d = FICHA.analizar(ctx, { cliente: 'A' });
  assert.equal(d.productos.length, 2);
  for (const p of d.productos) {
    const cs = comp.get('A').celdas.filter((c) => c.item + '|' + c.env === p.key);
    const sem_ = { semilla: A.hashTexto('A|' + p.key) };
    assert.deepEqual(p.ic, A.margenIndice(cs, { ...sem_, sigma: bien }));
    assert.notDeepEqual(p.ic, A.margenIndice(cs, { ...sem_, sigma: mal }), 'la prueba distingue las dos maneras');
    assert.equal(p.otroEnvase, true);
  }
  // 2. El envase que se muestra es el más llevado (y con empate, el primero en orden alfabético).
  const env = [R({ cliente: 'A', envase: 'CAJA 10 KG', cantidad: 3, remito: 'e1' }), R({ cliente: 'A', envase: 'CAJA CARTON 10KG', cantidad: 9, remito: 'e2' }),
    R({ cliente: 'B', envase: 'CAJA 10KG', cantidad: 50, remito: 'e3' })];
  assert.equal(analizar(env, 'A').productos[0].envase, 'CAJA CARTON 10KG');
  assert.equal(analizar(env.map((x) => ({ ...x, cantidad: 5, total: 500 })), 'A').productos[0].envase, 'CAJA 10 KG');
  // 3. Mes por mes: octubre y noviembre van unidos; de noviembre a enero (diciembre sin nada) se corta.
  const meses = [];
  ['2026-10-06', '2026-11-03', '2027-01-05'].forEach((fe, i) => {
    meses.push(R({ cliente: 'A', fecha: fe, cantidad: 20, precio: 110, remito: 'ma' + i }), R({ cliente: 'B', fecha: fe, cantidad: 20, precio: 100, remito: 'mb' + i }));
  });
  assert.deepEqual(analizar(meses, 'A', { momento: 'mes' }).ventanas.map((w) => [w.ventana, w.une]),
    [['2026-10', false], ['2026-11', true], ['2027-01', false]]);
  // 4. Lo que no se pudo comparar va después, de más a menos bultos.
  const solos = MANO.concat([R({ cliente: 'A', producto: 'POCO', fecha: sem(0), cantidad: 5, remito: 'p1' }),
    R({ cliente: 'A', producto: 'MUCHO', fecha: sem(0), cantidad: 30, remito: 'p2' })]);
  assert.deepEqual(analizar(solos, 'A').productos.map((p) => p.producto), ['X', 'Y', 'MUCHO', 'POCO']);
  //    Y el dibujo lo dice abajo, partido en los renglones que hagan falta (renglones de la base), sin perder nada.
  const sinP = MANO.concat([R({ cliente: 'A', producto: 'CONSIGNADO UNO', fecha: sem(0), cantidad: 5, precio: 0, total: 0, remito: 'p3' }),
    R({ cliente: 'A', producto: 'CONSIGNADO DOS', fecha: sem(0), cantidad: 5, precio: 0, total: 0, remito: 'p4' })]);
  for (const ancho of [320, 1120]) {
    const svg = FICHA.dibujar(analizar(sinP, 'A'), { ancho }).svg;
    const pie = [...svg.matchAll(/<text [^>]*class="cpr-pie">([^<]*)<\/text>/g)].map((m) => desescapar(m[1]));
    assert.equal(pie.join(' '), '2 productos con todo sin precio todavía: en la tabla, con el motivo.', 'a ' + ancho);
    assert.equal(pie.length, ancho === 320 ? 2 : 1, 'a ' + ancho);
  }
  // 5. Con «el mismo mes», el precio raro de otro también es motivo (se mira en su mes, no en su semana).
  const rm = [R({ cliente: 'A', fecha: '2026-11-03', cantidad: 5, precio: 100, remito: 'r1' }), R({ cliente: 'A', fecha: '2026-11-04', cantidad: 5, precio: 100, remito: 'r2' }),
    R({ cliente: 'B', fecha: '2026-11-05', cantidad: 5, precio: 1000, remito: 'r3' })];
  assert.equal(A.armarContexto(rm).raros.length, 1);
  assert.equal(analizar(rm, 'A', { momento: 'mes' }).productos[0].motivo,
    'los demás que llevaron lo mismo el mismo mes no tienen precio todavía, o el suyo quedó afuera por raro');
  // 6. El volumen: si mezcla familias lo dice; con un solo cliente, no dice «de lo de todos».
  const dos = MANO.concat([R({ cliente: 'A', familia: 'DURAZNO', producto: 'D', fecha: sem(0), cantidad: 10, remito: 'dd' })]);
  assert.match(FICHA.dibujar(analizar(dos, 'A'), { ancho: 900 }).kpis.find((k) => k.t === 'Volumen valorizado').s, /^190 bultos de 2 familias, cada uno/);
  const solo = FICHA.dibujar(analizar([R({ cliente: 'SOLO', precio: 100 })], 'SOLO'), { ancho: 900 });
  assert.equal(solo.kpis.find((k) => k.t === 'Volumen valorizado').s, '10 bultos, cada uno a lo que valía esa semana');
});

test('semana por semana: la semana con más de la mitad sin precio va hueca y dice «provisorio», como el cliente entero (comoSeLee[4])', () => {
  // Semana 0: A 20 a 110 y 25 sin precio (25 de 45 sin precio: 56%) · semana 1: A 30 a 110 · semana 2: A 20 a 110
  //   y 20 sin precio (la mitad justa: no es «más de la mitad»). B, 20 o 30 a 100 cada semana.
  const f = [R({ cliente: 'A', fecha: sem(0), cantidad: 20, precio: 110, remito: 'a0' }), R({ cliente: 'A', fecha: sem(0), cantidad: 25, precio: 0, total: 0, remito: 'a0s' }),
    R({ cliente: 'B', fecha: sem(0), cantidad: 20, precio: 100, remito: 'b0' }),
    R({ cliente: 'A', fecha: sem(1), cantidad: 30, precio: 110, remito: 'a1' }), R({ cliente: 'B', fecha: sem(1), cantidad: 30, precio: 100, remito: 'b1' }),
    R({ cliente: 'A', fecha: sem(2), cantidad: 20, precio: 110, remito: 'a2' }), R({ cliente: 'A', fecha: sem(2), cantidad: 20, precio: 0, total: 0, remito: 'a2s' }),
    R({ cliente: 'B', fecha: sem(2), cantidad: 20, precio: 100, remito: 'b2' })];
  const d = analizar(f, 'A');
  assert.deepEqual(d.ventanas.map((w) => [w.pocaBase, w.provisorio]), [[false, true], [false, false], [false, false]]);
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const ps = puntos(r.svg);
  assert.deepEqual(ps.map((p) => p.hueco), [true, false, false]);
  assert.match(ps[0].tip, /\n⚠ Provisorio: 56% de lo que llevó esa semana todavía no tiene precio$/);
  const t = tabla(r.tabla, 1);
  assert.equal(t.filas[0].celdas.at(-1), 'provisorio');
  assert.equal(t.filas[0].clase, 'cpr-at-dudoso');
  assert.equal(t.filas[1].clase, '');
  assert.ok(FICHA.comoSeLee[4].includes('o con más de la mitad sin precio todavía'));
});

// ══ EL CONTRATO: CATÁLOGO Y PANEL ══════════════════════════════════════════════════
test('la herramienta en el catálogo: id, grupo y orden de siempre, sin «pendiente», y la clave del cliente llega a la cuenta', async () => {
  assert.equal(FICHA.id, 'ficha');
  assert.equal(FICHA.grupo, 'oculta');
  assert.equal(FICHA.orden, 99);
  assert.equal('pendiente' in FICHA, false);
  assert.deepEqual(FICHA.usa, ['momento', 'base']);
  assert.ok(!('necesita' in FICHA));
  assert.deepEqual(FICHA.controles, [{ id: 'cliente', t: 'Cliente', tipo: 'texto', def: '', max: 300 }]);
  assert.equal(FICHA.comoSeLee.length, 7);
  const CAT = await catalogo();
  assert.deepEqual(CAT.opcionesDe(FICHA, {}), { cliente: '' });
  assert.equal(CAT.opcionesDe(FICHA, { cliente: 'X'.repeat(400) }).cliente.length, 300);
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'ficha');
  assert.equal(h.pendiente, false);
  assert.equal(h.grupo, 'oculta');
  // De punta a punta, como la corre la ruta.
  const r = CAT.correrHerramienta('ficha', MANO, { cliente: 'A' }, { ancho: 700 });
  assert.equal(r.op.cliente, 'A');
  assert.match(r.svg, /^<svg /);
  assert.equal(r.kpis.length, 4);
  assert.ok(r.tabla.includes('<table class="cpr-at">'));
  assert.equal(CAT.correrHerramienta('ficha', MANO, {}, { ancho: 700 }).vacio.titulo, 'Falta elegir el cliente');
});

test('el panel la pide con &cliente= y pinta lo que devuelve: fichas, dibujo o vacío, avisos, notas y tabla, sin leyenda (por eso va adentro del dibujo)', () => {
  const html = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');
  const i = html.indexOf('function cprFicha(clave)');
  assert.ok(i > 0, 'cprFicha está en el panel');
  const cuerpo = html.slice(i, i + /\r?\n\}\r?\n/.exec(html.slice(i)).index);
  assert.ok(cuerpo.includes("cprAnQuery('ficha')"));
  assert.ok(cuerpo.includes("'&cliente=' + encodeURIComponent(clave)"));
  assert.match(cuerpo, /Math\.max\(320, Math\.min\(1120,/);
  for (const k of ['d.kpis', 'd.vacio', 'd.svg', 'd.avisos', 'd.notas', 'd.tabla']) assert.ok(cuerpo.includes(k), 'el panel pinta ' + k);
  assert.ok(!cuerpo.includes('leyenda'), 'si el panel pinta la leyenda, sacarla del dibujo');
  // Adentro de la ficha un clic no abre otra (los oyentes de la ficha no llevan el clic).
  assert.match(html, /if \(id\.indexOf\('ficha'\) < 0\) el\.addEventListener\('click', cprAnClic\)/);
  // Y lo que devuelve la herramienta es eso: kpis, svg o vacío, avisos, notas y tabla.
  const r = FICHA.dibujar(analizar(MANO, 'A'), { ancho: 1120 });
  for (const k of ['kpis', 'svg', 'avisos', 'notas', 'tabla']) assert.ok(k in r, k);
  assert.ok(r.svg.includes('Paga más que los demás por lo mismo'));
});

test('analizar es pura y repetible, sin reloj ni azar, y una temporada grande (14.000 renglones) sale en menos de un segundo', () => {
  const ctx = A.armarContexto(MANO);
  const filas0 = JSON.stringify(ctx.filas);
  const comp0 = JSON.stringify([...A.comparables(ctx)]);
  const d1 = FICHA.analizar(ctx, { cliente: 'A' });
  const d2 = FICHA.analizar(ctx, { cliente: 'A' });
  assert.deepEqual(d1, d2);
  assert.equal(JSON.stringify(ctx.filas), filas0);
  assert.equal(JSON.stringify([...A.comparables(ctx)]), comp0);
  assert.equal(FICHA.dibujar(d1, { ancho: 900 }).svg, FICHA.dibujar(d2, { ancho: 900 }).svg);
  const src = fs.readFileSync(path.join(RAIZ, 'src/servicios/sg_precios_h_ficha.js'), 'utf8');
  assert.ok(!/Date\.now|Math\.random|new Date\(\s*\)/.test(src));
  // Una temporada grande: 48 clientes, 8 productos, 24 semanas, varios remitos por semana.
  const T = temporada({ clientes: 48, productos: 8, semanas: 24, porSemana: 3, semilla: 5 });
  assert.ok(T.length > 13000, T.length + ' renglones');
  const vol = new Map();
  for (const r of T) vol.set(r.clave, (vol.get(r.clave) || 0) + r.cantidad);
  const grande = [...vol.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const t0 = performance.now();
  const c = A.armarContexto(T);
  const d = FICHA.analizar(c, { cliente: grande });
  const r = FICHA.dibujar(d, { ancho: 1120 });
  const ms = performance.now() - t0;
  assert.equal(d.estado, 'ok');
  assert.ok(r.svg.length > 0);
  assert.ok(ms < 1000, 'tardó ' + Math.round(ms) + ' ms');
});

// ══ LA FICHA DE UN CLUSTER (V1166) ═════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de
// un cluster o comparar clusters entre sí». El contrato: AN/specs/CLUSTERS_BASE.md (punto 9).
// Hecho a mano. Una semana, dos productos, 10 bultos por renglón:
//   A: DAMASCO a 120.   B: DAMASCO a 100 y MELON a 200.   C: MELON a 180.   D: DAMASCO a 100 y MELON a 200.
//   Cluster 1 «Uno» = {A, B}; cluster 2 «Dos» = {B, C}; D en ninguno.
//   Ficha de Uno, contra los de afuera (C y D; B es suyo):
//     DAMASCO: A + B = 2.200 en 20 bultos (110); los demás, sólo D (C no llevó): 100 → 110,0, +$ 200.
//     MELON:   B = 2.000 en 10 (200); los demás, C y D: 3.800 / 20 = 190 → 105,3, +$ 100.
//     Todos sus productos: 4.200 / 3.900 → 107,7, +$ 300, contra 2 clientes (C y D).
//     Sus clientes, contra esos mismos precios: A 1.200 contra 1.000 → +$ 200; B 3.000 contra
//     2.900 → +$ 100. Suman los 300 del cluster. El volumen valorizado (cada bulto a lo que valió
//     esa semana entre todos: DAMASCO 3.200 / 30, MELON 5.800 / 30): A 1.066,7 y B 3.000 → B pesa
//     el 74% y A el 26%.
//   Ficha de Dos, contra A y D: DAMASCO B 1.000 contra 110 × 10 = 1.100 → −$ 100; MELON B + C =
//     3.800 contra 200 × 20 = 4.000 → −$ 200. Sus clientes: B −$ 100 (1.000 + 2.000 contra
//     1.100 + 2.000), C −$ 200 (1.800 contra 2.000). B pone +$ 100 en Uno y −$ 100 en Dos: en cada
//     uno se lo compara contra los de afuera de ESE cluster.
const CLF = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
const MELF = { familia: 'MELON', producto: 'JAULA', envase: 'JAULA' };
const FCF = [
  R({ cliente: 'A', precio: 120 }),
  R({ cliente: 'B', precio: 100 }), R({ cliente: 'B', ...MELF, precio: 200 }),
  R({ cliente: 'C', ...MELF, precio: 180 }),
  R({ cliente: 'D', precio: 100 }), R({ cliente: 'D', ...MELF, precio: 200 }),
];
const fichaCl = (cliente, opc = {}) => {
  const ctx = A.armarContexto(FCF, { unidad: 'clusters', clusters: CLF, ...opc });
  const d = FICHA.analizar(ctx, { cliente });
  return { ctx, d, r: FICHA.dibujar(d, { ancho: 1000 }) };
};
const prodF = (d, familia) => d.productos.find((p) => p.familia === familia);

test('ficha de un cluster: dice que es un cluster y cuántos clientes tiene, y va producto por producto contra los de afuera', () => {
  const { d, r } = fichaCl('cl:1');
  assert.equal(d.estado, 'ok');
  assert.equal(d.nombre, 'Uno');
  // El encabezado: la ficha de arriba y el título del dibujo.
  assert.equal(r.kpis[2].t, 'Cluster de 2 clientes');
  assert.match(r.kpis[2].s, /^volumen valorizado: 30 bultos de 2 familias, cada uno a lo que valía esa semana: el 45% de lo de todos los clientes$/);
  assert.match(r.svg, /<title>Ficha del cluster Uno \(2 clientes\): producto por producto, contra los demás<\/title>/);
  // Producto por producto, contra los clientes que no están en el cluster.
  const dam = prodF(d, 'DAMASCO'), mel = prodF(d, 'MELON');
  cerca(dam.indice, 110); cerca(dam.brecha, 200); cerca(dam.suPrecio, 110); cerca(dam.demas, 100);
  cerca(mel.indice, 2000 / 1900 * 100); cerca(mel.brecha, 100); cerca(mel.demas, 190);
  cerca(d.general.indice, 4200 / 3900 * 100);
  cerca(d.general.brecha, 300);
  assert.equal(d.general.otros, 2);
  assert.ok(r.notas.some((n) => n.startsWith('**Base:** se compararon 30 de sus 30 bultos con precio (100%), en 2 productos-semana, contra 2 clientes.')));
});

test('ficha de un cluster: dice qué clientes del cluster pesan más, y su plata suma la del cluster', () => {
  const { d, r } = fichaCl('cl:1');
  const cl = d.cluster;
  assert.equal(cl.n, 2);
  assert.deepEqual(cl.clientes.map((y) => y.clave), ['B', 'A']);
  cerca(cl.clientes[0].parte, 3000 / (3000 + 3200 / 3));
  cerca(cl.clientes[0].brecha, 100);
  cerca(cl.clientes[1].brecha, 200);
  cerca(cl.clientes[1].indice, 120);
  cerca(sumar(cl.clientes, (y) => y.brecha), d.general.brecha);
  assert.ok(r.notas.includes('**Los que más pesan en el cluster:** B (74% del volumen; +$' + NB + '100), A (26% del volumen; +$' + NB + '200). La plata de cada uno es contra los mismos clientes de afuera, y entre todos suman la del cluster. Uno de sus clientes está también en otro cluster: cuenta en los dos, pero nunca contra sí mismo.'));
  // Y en la tabla, «Sus clientes», sin data-clave (adentro de una ficha no se abre otra).
  const t = r.tabla.slice(r.tabla.indexOf('>Sus clientes<'));
  assert.match(t, /<td[^>]*>B<\/td><td[^>]*>20<\/td><td[^>]*>74%<\/td><td[^>]*>103,4<\/td>/);
  assert.match(t, /también en otro cluster/);
  assert.ok(!/data-clave/.test(r.tabla));
});

test('ficha de un cluster: con dos clusters que comparten un cliente, ninguno se compara contra sí mismo y cada renglón cuenta una vez', () => {
  const uno = fichaCl('cl:1').d, dos = fichaCl('cl:2').d;
  // B es de los dos: está en lo suyo de los dos (20 bultos en Uno con A; 20 en Dos con C)...
  assert.equal(uno.cli.q, 30);
  assert.equal(dos.cli.q, 30);
  // ...y nunca en «los demás» de un cluster suyo: el DAMASCO de Uno se compara sólo contra D.
  assert.equal(prodF(uno, 'DAMASCO').otros, 1);
  assert.equal(prodF(uno, 'MELON').otros, 2);
  cerca(prodF(dos, 'DAMASCO').demas, 110);
  cerca(prodF(dos, 'MELON').demas, 200);
  cerca(dos.general.brecha, -300);
  // B pone +$ 100 en Uno y −$ 100 en Dos: en cada uno, contra los de afuera de ese cluster.
  cerca(uno.cluster.clientes.find((y) => y.clave === 'B').brecha, 100);
  cerca(dos.cluster.clientes.find((y) => y.clave === 'B').brecha, -100);
  // La parte del volumen de todos se cuenta con cada cliente UNA vez: Uno, 4.066,7 de 9.000.
  cerca(uno.cli.parte, (3000 + 3200 / 3) / 9000);
  assert.equal(uno.cli.nClientes, 4);
  // «Sin cluster» es D solo, contra A, B y C.
  const sin = fichaCl('cl:sin');
  assert.equal(sin.r.kpis[2].t, 'Sin cluster: 1 cliente');
  assert.equal(sin.d.general.otros, 3);
  assert.match(sin.r.notas.join(' '), /\*\*Los que más pesan entre los clientes sin cluster:\*\* D \(100% del volumen/);
});

test('ficha de un cluster: no queda más firme que lo que permite el vaivén de sus clientes', () => {
  // Cuatro semanas de DAMASCO. A paga 120, 80, 120, 80 y B al revés: el cluster Uno = {A, B} paga
  // 100 parejo, pero sus clientes saltan un 20%. C (cluster Dos) y D (sin cluster) pagan 100.
  const f = [];
  for (let w = 0; w < 4; w++) {
    f.push(R({ cliente: 'A', fecha: sem(w), remito: 'a' + w, precio: w % 2 ? 80 : 120 }), R({ cliente: 'B', fecha: sem(w), remito: 'b' + w, precio: w % 2 ? 120 : 80 }),
      R({ cliente: 'C', fecha: sem(w), remito: 'c' + w, precio: 100 }), R({ cliente: 'D', fecha: sem(w), remito: 'd' + w, precio: 100 }));
  }
  const ctx = A.armarContexto(f, { unidad: 'clusters', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }] });
  const p = FICHA.analizar(ctx, { cliente: 'cl:1' }).productos[0];
  const comp = A.comparables(ctx), compK = A.comparables(ctx.comoClientes());
  const dU = A.dispersion([...comp.values()].map((o) => o.celdas));
  const dK = A.dispersion([...compK.values()].map((o) => o.celdas));
  assert.ok(dK.celdas > 0.1 && !(dU.celdas > 0.01), 'los clientes saltan y los clusters no');
  const cs = comp.get('cl:1').celdas, semilla = A.hashTexto('cl:1|' + p.key);
  const conPiso = A.margenIndice(cs, { semilla, sigma: A.pisoDeClientes(dU, dK) });
  const sinPiso = A.margenIndice(cs, { semilla, sigma: dU });
  assert.deepEqual(p.ic, conPiso);
  assert.ok(conPiso.hi - conPiso.lo > 2 * (sinPiso.hi - sinPiso.lo));
  assert.equal(p.firme, false);
});

test('ficha adentro de un cluster («Sólo los del cluster X»): cada cliente contra los otros del mismo cluster', () => {
  // Dos = {B, C}. B contra C: DAMASCO, C no llevó → sin comparar, con LA razón; MELON 200 contra
  // 180 → 111,1. A no es del cluster: no se lo compara.
  const ctx = A.armarContexto(FCF, { clusters: CLF, base: 'c:2' });
  const b = FICHA.analizar(ctx, { cliente: 'B' });
  const rb = FICHA.dibujar(b, { ancho: 1000 });
  cerca(prodF(b, 'MELON').indice, 200 / 180 * 100);
  assert.equal(prodF(b, 'DAMASCO').motivo, 'ningún otro cliente del cluster «Dos» llevó lo mismo la misma semana');
  assert.ok(rb.notas.includes('**Adentro del cluster «Dos»:** se lo compara con el otro cliente del cluster; los de afuera no cuentan.'));
  const ra = FICHA.dibujar(FICHA.analizar(ctx, { cliente: 'A' }), { ancho: 1000 });
  assert.equal(ra.vacio.titulo, 'No se lo compara');
  assert.equal(ra.vacio.texto, 'Se está comparando sólo adentro del cluster «Dos», y este cliente no está en él. Para verlo contra los demás, poné «Comparar: Clientes».');
  assert.match(ra.tabla, /no se compara: no está en el cluster «Dos»/);
});

test('ficha de un cluster: sin clusters armados lo dice, y un cluster sin remitos también', async () => {
  const CAT = await catalogo();
  const r0 = CAT.correrHerramienta('ficha', FCF, { unidad: 'clusters', cliente: 'cl:1' }, { clusters: [] });
  assert.equal(r0.sinClusters, 'ninguno');
  assert.equal(r0.vacio.titulo, 'Todavía no hay clusters');
  const r1 = CAT.correrHerramienta('ficha', FCF, { unidad: 'clusters', cliente: 'cl:1' }, { clusters: CLF });
  assert.equal(r1.sinClusters, undefined);
  assert.deepEqual(CAT.unidadesDe(FICHA), ['clientes', 'clusters']);
  assert.equal(r1.kpis[2].t, 'Cluster de 2 clientes');
  // Uno = {A, B} mirando sólo MELON: A no llevó, B sí. Tres = {A}: nada.
  const { r } = fichaCl('cl:3', { familia: 'MELON', clusters: CLF.concat({ id: 3, nombre: 'Tres', claves: ['A'] }) });
  assert.equal(r.vacio.titulo, 'Sin remitos de este cluster');
});

test('ficha de un cluster: de 320 a 1.120 px nada se sale', () => {
  const d = fichaCl('cl:1').d;
  for (const W of [320, 360, 559, 720, 899, 1120]) {
    const r = FICHA.dibujar(d, { ancho: W });
    assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '"'));
    for (const m of r.svg.matchAll(/<text x="(-?[\d.]+)" y="[-\d.]+" font-size="([\d.]+)" fill="[^"]*"(?: text-anchor="(\w+)")?([^>]*)>([^<]*)<\/text>/g)) {
      const x = Number(m[1]), w = A.anchoTexto(m[5], Number(m[2])) * (/font-weight="700"/.test(m[4]) ? 1.1 : 1);
      const x0 = m[3] === 'middle' ? x - w / 2 : m[3] === 'end' ? x - w : x;
      assert.ok(x0 >= -1 && x0 + w <= W + 1, W + ' px: se sale «' + m[5] + '»');
    }
  }
});

// ══ V1168: LA FICHA DE UN CLUSTER QUE NO ESTÁ ELEGIDO ARRIBA ═══════════════════════
// Desde la V1168, con clusters entran sólo los elegidos arriba, y la ficha de un cluster se abre
// igual aunque no lo esté: la base lo suma para mirarlo (opc.incluir, que pone correrHerramienta) y
// entonces ctx.esSeguido lo cuenta. Con «Contra: sólo los clusters elegidos» a ése NO se lo compara,
// como en la V1167: no es uno de los elegidos (ctx.esElegido), ni cuenta entre «los otros elegidos».
//   FCF y CLF de arriba, y arriba Uno y «Sin cluster» (Dos, sacado). La base son los clientes de los
//   elegidos: A y B (Uno) y D (Sin cluster); C, que sólo está en Dos, no cuenta.
//   Ficha de Dos: no se compara. Comparado (lo que mostraba la V1168 sin esto) sería contra A y D:
//     DAMASCO, B 1.000 contra (1.200 + 1.000) / 20 = 110 × 10 = 1.100; MELON, B + C 3.800 contra D
//     200 × 20 = 4.000 → 4.800 / 5.100 = 94,1, y la nota hablaba de «los otros 2 clusters elegidos».
//   Ficha de Uno (elegido): contra D, el único de la base que no está en Uno. DAMASCO, A + B 2.200
//     contra D 100 × 20 = 2.000; MELON, B 2.000 contra D 200 × 10 = 2.000 → 4.200 / 4.000 = 105,0,
//     +$ 200, contra 1 cliente. Los elegidos con remitos son Uno y Sin cluster: «el otro cluster elegido».
test('V1168: la ficha de un cluster que no está elegido arriba, con «Contra: sólo los clusters elegidos», dice «No se lo compara»', async () => {
  const CAT = await catalogo();
  const pedido = { unidad: 'clusters', base: 'elegidos', clustersSel: ['1', 'sin'] };
  const r = CAT.correrHerramienta('ficha', FCF, { ...pedido, cliente: 'cl:2' }, { clusters: CLF, ancho: 1000 });
  assert.equal(r.vacio.titulo, 'No se lo compara');
  assert.equal(r.vacio.texto, 'Se está comparando sólo entre los clusters elegidos, y este cluster no está entre ellos. Para verlo, elegilo arriba o elegí «Contra: todos los demás».');
  assert.deepEqual(r.kpis.map((k) => k.t), ['Cluster de 2 clientes', 'Sin precio todavía'], 'sin índice ni plata');
  assert.equal((r.tabla.match(/no se compara: no es uno de los clusters elegidos/g) || []).length, 2, 'DAMASCO y MELON, con su motivo');
  assert.deepEqual(r.notas, []);
  // Armado a mano: la base lo mira (esSeguido) pero no está elegido (esElegido).
  const ctx = A.armarContexto(FCF, { unidad: 'clusters', clusters: CLF, base: 'elegidos', clustersSel: ['1', 'sin'], incluir: 'cl:2' });
  assert.equal(ctx.esSeguido('cl:2'), true);
  const d = FICHA.analizar(ctx, { cliente: 'cl:2' });
  assert.equal(d.elegido, false);
  assert.equal(d.seCompara, false);
  assert.equal(d.general, null);
  assert.equal(d.nElegidos, 2, 'Uno y Sin cluster: el de la ficha no es otro elegido');
  // Uno, que sí está elegido, se compara contra D.
  const u = FICHA.analizar(A.armarContexto(FCF, { unidad: 'clusters', clusters: CLF, base: 'elegidos', clustersSel: ['1', 'sin'], incluir: 'cl:1' }), { cliente: 'cl:1' });
  assert.equal(u.seCompara, true);
  cerca(u.general.indice, 4200 / 4000 * 100);
  cerca(u.general.brecha, 200);
  assert.equal(u.general.otros, 1);
  const ru = CAT.correrHerramienta('ficha', FCF, { ...pedido, cliente: 'cl:1' }, { clusters: CLF, ancho: 1000 });
  assert.equal(ru.vacio, null);
  assert.ok(ru.notas.includes('**Contra sólo los clusters elegidos:** se lo compara con los clientes del otro cluster elegido que no están en él; los demás no cuentan.'), ru.notas.join(' | '));
  // Con «Contra: todos» se lo compara aunque no esté elegido arriba (contra todos los de afuera).
  const rt = CAT.correrHerramienta('ficha', FCF, { unidad: 'clusters', clustersSel: ['1', 'sin'], cliente: 'cl:2' }, { clusters: CLF, ancho: 1000 });
  assert.equal(rt.vacio, null);
  assert.equal(rt.kpis[0].t, 'Precio comparable');
});

// ══ V1168: CON «CONTRA: TODOS», LA FICHA DE UN CLUSTER NO DEPENDE DE LOS OTROS ELEGIDOS ARRIBA ═════
// La ficha de un cluster lo compara contra los clientes de afuera de él, también los de un cluster
// sacado arriba: elegir o sacar otros no cambia contra quién se lo compara, y tampoco su margen. El de
// todos sus productos es el de la base (comparables(), que mide la casualidad de la cartera con todos
// los clusters) y el de cada producto tiene como piso la casualidad por producto de TODOS los
// clusters, los sacados también (ctx.conTodas()).
//   Cuatro semanas de DAMASCO y de MELON. Súper = {A, B} paga siempre 110 el DAMASCO y 200 el MELON, y
//   Mayoristas = {C, D}, 100 y 180: 10 bultos de cada uno por semana. Verdulerías = {E, F} también paga
//   siempre lo mismo (E, 150 y 260; F, 80 y 150), pero sus dos clientes se turnan: en las semanas 1 y 3
//   E lleva 30 bultos de DAMASCO y 10 de MELON, y F 10 y 30; en la 2 y la 4, al revés.
//   Ficha de Mayoristas, contra A, B, E y F:
//   · DAMASCO: 2.000 por semana contra (2.200 + 4.500 + 800) / 60 = 125 en las semanas 1 y 3 y
//     (2.200 + 1.500 + 2.400) / 60 = 101,67 en la 2 y la 4 → 8.000 / 9.066,7 = 88,2, −$ 1.066,7.
//   · MELON: 3.600 por semana contra (4.000 + 2.600 + 4.500) / 60 = 185 y (4.000 + 7.800 + 1.500) / 60
//     = 221,67 → 14.400 / 16.266,7 = 88,5, −$ 1.866,7.
//   · Todos sus productos: 22.400 / 25.333,3 = 88,4, −$ 2.933,3, firme.
//   Con sólo Mayoristas arriba, con Súper y Mayoristas, o con sólo Súper (la ficha de Mayoristas se
//   abre igual): lo mismo, margen incluido. Los dos productos «pueden ser casualidad»: su margen pasa
//   de 100. Medido sólo con los clusters que se ven, el piso de cada producto se angostaba y los dos
//   salían firmes.
const TURNOS = [];
for (let w = 0; w < 4; w++) {
  const unoYtres = w % 2 === 0;   // las semanas 1 y 3
  // [cliente, precio del DAMASCO, sus bultos, precio del MELON, sus bultos]
  for (const [k, pd, qd, pm, qm] of [['A', 110, 10, 200, 10], ['B', 110, 10, 200, 10], ['C', 100, 10, 180, 10], ['D', 100, 10, 180, 10],
    ['E', 150, unoYtres ? 30 : 10, 260, unoYtres ? 10 : 30], ['F', 80, unoYtres ? 10 : 30, 150, unoYtres ? 30 : 10]]) {
    TURNOS.push(R({ cliente: k, fecha: sem(w), remito: k + w, precio: pd, cantidad: qd }),
      R({ cliente: k, fecha: sem(w), remito: k + w, ...MELF, precio: pm, cantidad: qm }));
  }
}
const CL_TURNOS = [{ id: 1, nombre: 'Súper', claves: ['A', 'B'] }, { id: 2, nombre: 'Mayoristas', claves: ['C', 'D'] },
  { id: 3, nombre: 'Verdulerías', claves: ['E', 'F'] }];

test('V1168: con «Contra: todos», la ficha de un cluster da lo mismo con o sin los otros elegidos arriba, margen incluido', async () => {
  const CAT = await catalogo();
  // Como la arma el catálogo: con clusters entran los elegidos arriba, y el de la ficha aunque no lo esté.
  const ctxDe = (clustersSel) => A.armarContexto(TURNOS, { unidad: 'clusters', clusters: CL_TURNOS, clustersSel, incluir: 'cl:2' });
  const fichaDe = (clustersSel) => FICHA.analizar(ctxDe(clustersSel), { cliente: 'cl:2' });
  // Lo que se ve, pedido como lo pide el panel, sin la lista de clusters de la cabeza (lo único que
  // tiene que cambiar).
  const loQueSeVe = (clustersSel) => {
    const { unidades, ...r } = CAT.correrHerramienta('ficha', TURNOS, { unidad: 'clusters', clustersSel, cliente: 'cl:2' }, { clusters: CL_TURNOS, ancho: 1000 });
    return r;
  };
  const todos = fichaDe(undefined);
  const dam = prodF(todos, 'DAMASCO'), mel = prodF(todos, 'MELON');
  cerca(dam.indice, 8000 / (40 * (125 + 6100 / 60)) * 100);
  cerca(dam.brecha, 8000 - 40 * (125 + 6100 / 60));
  cerca(mel.indice, 14400 / (40 * (185 + 13300 / 60)) * 100);
  cerca(mel.brecha, 14400 - 40 * (185 + 13300 / 60));
  cerca(todos.general.indice, 22400 / (40 * (125 + 6100 / 60 + 185 + 13300 / 60)) * 100);
  cerca(todos.general.brecha, 22400 - 40 * (125 + 6100 / 60 + 185 + 13300 / 60));
  assert.equal(todos.general.otros, 4);
  assert.equal(todos.general.firme, true);
  assert.deepEqual([dam.firme, mel.firme], [false, false], 'los dos productos pueden ser casualidad');
  const visto = loQueSeVe(undefined);
  for (const sel of [['2'], ['1', '2'], ['1']]) {
    const que = 'arriba ' + sel.map((x) => CL_TURNOS[x - 1].nombre).join(' y ');
    const d = fichaDe(sel);
    // Él entero (índice, plata, margen, contra cuántos) y cada producto (índice, plata, su precio y el de
    // los demás, margen, poca base, firme): lo mismo.
    assert.deepEqual(d.general, todos.general, que);
    assert.deepEqual(d.productos, todos.productos, que);
    // Y lo que se ve, entero: las fichas de arriba, el dibujo (con la rayita del margen), las notas y la
    // tabla.
    assert.deepEqual(loQueSeVe(sel), visto, que);
  }
  // Los datos sirven para esto: medido sólo con los que se ven (Súper y Mayoristas), el piso de cada
  // producto es otro, y los dos productos quedan enteros abajo de 100: «firmes» sólo por haber sacado
  // a Verdulerías.
  const porProducto = (comp) => A.dispersion([...comp.values()].flatMap((o) => {
    const g = new Map();
    for (const c of o.celdas) g.set(c.item + '|' + c.env, (g.get(c.item + '|' + c.env) || []).concat([c]));
    return [...g.values()];
  }));
  const ctx = ctxDe(['1', '2']);
  const soloLosQueSeVen = A.pisoDeClientes(porProducto(A.comparables(ctx)), porProducto(A.comparables(ctx.comoClientes())));
  for (const p of todos.productos) {
    const cs = A.comparables(ctx).get('cl:2').celdas.filter((c) => c.item + '|' + c.env === p.key);
    const antes = A.margenIndice(cs, { semilla: A.hashTexto('cl:2|' + p.key), sigma: soloLosQueSeVen });
    assert.ok(antes.hi < 100, p.familia + ': medido sólo con los que se ven, salía firme');
    assert.ok(p.ic.lo < 100 && p.ic.hi > 100, p.familia + ': con todos, puede ser casualidad');
  }
});
