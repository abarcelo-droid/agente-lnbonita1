// ══ COMPARADOR · ANÁLISIS DE CLIENTES: CONTRA EL MERCADO CENTRAL (V1165) ═══════════════
//
// Pablo, 12/12/2026: «opciones para comparar de manera valedera clientes con otros...
// producto por producto».
//
// Lo que se clava acá, con números hechos a mano:
//   · la moda de una fruta una semana: lo del medio de las modas por kilo de sus filas, nunca el
//     «Prom.Esp.»; el piso, el mínimo más bajo; y cuándo un salto de la moda es de la MEZCLA del
//     mercado (entró una variedad cara) y no del precio;
//   · el punto (lo que pagó, % de la moda), la rayita (lo que cobró el resto por lo mismo) y
//     «contra el resto»: con «la misma semana» es EXACTAMENTE el índice de la base, con la misma
//     plata y el mismo margen; con «el mismo mes» cada venta va contra el mercado de su semana;
//   · lo mismo contra lo mismo: producto y envase, no la familia (la caja de cubetas);
//   · lo sin precio no entra en el precio; lo sin kilos y lo sin mercado se dicen con su motivo;
//   · debajo de lo más barato del mercado;
//   · vacíos, un cliente, elegidos, escape, anchos de 320 a 1.800, la vista semana a semana;
//   · cada frase de «Cómo se lee», con su assert (se marca con «comoSeLee[n]»).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const M = await imp('src/servicios/sg_precios_h_mcba.js');
const MCBA = M.default;
// El catálogo importa TODAS las herramientas: se carga sólo en los tests que lo usan.
const catalogo = () => imp('src/servicios/sg_precios_herramientas.js');
const NIVEL = A.fmtPct(A.NIVEL_MARGEN * 100);

// Un renglón del informe: una caja de 10 kg de damasco. precio por bulto; total = precio × bultos.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-10-06', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 10', envase: 'CAJA 10 KG', cantidad: 10, precio: 4000 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
// Una fila del Mercado Central (por kilo).
const MC = (o) => Object.assign({ fecha: '2026-10-06', especie: 'DAMASCO', variedad: 'OUARDY', procedencia: 'SAN JUAN', envase: 'BA',
  kg: 10, calidad: 'EL', tamano: 'MEDIANO', grado: '', max_bulto: null, mo_bulto: null, min_bulto: null,
  max_kg: null, mo_kg: 400, min_kg: 350, promedio: 0 }, o);
// Los lunes desde el 5/10/2026 y sus días.
const sem = (i) => new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
const dia = (i, d = 1) => new Date(Date.UTC(2026, 9, 5 + 7 * i + d)).toISOString().slice(0, 10);
// El Mercado Central de las semanas 0, 1, 2…: una fila por día hábil con la moda de esa semana y,
// cada día, su «Prom.Esp.» con un número absurdo: si se usara, se vería.
function mercado(modas, { especie = 'DAMASCO', piso = (m) => m * 0.875, variedad = 'OUARDY' } = {}) {
  const out = [];
  modas.forEach((mo, i) => {
    if (mo == null) return;
    for (let d = 0; d < 5; d++) {
      out.push(MC({ fecha: dia(i, d), especie, variedad, mo_kg: mo, min_kg: piso(mo) }));
      out.push(MC({ fecha: dia(i, d), especie, variedad: 'Prom.Esp.', procedencia: '', envase: '', kg: null, calidad: '', tamano: '',
        mo_kg: 99999, min_kg: null, promedio: 1 }));
    }
  });
  return out;
}
const cerca = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' no es ' + b);
const OP = (o = {}) => ({ ver: 'clientes', cuantos: '25', ...o });
const ctxDe = (filas, mcba, opc = {}) => A.armarContexto(filas, { ...opc,
  fuentes: { mcba, mcbaEstado: { dias: new Set((mcba || []).filter((m) => m && m.fecha).map((m) => m.fecha)).size }, kg: new Map(), ...(opc.fuentes || {}) } });
function correr(filas, mcba, opc = {}, op = {}, ancho = 1000) {
  const ctx = ctxDe(filas, mcba, opc);
  const d = MCBA.analizar(ctx, OP(op));
  return { ctx, d, r: MCBA.dibujar(d, { ancho, op: OP(op), ctx }) };
}
const por = (d, clave) => d.medidos.find((m) => m.clave === clave);

// ── Para leer el dibujo ────────────────────────────────────────────────────────────
const desescapar = (s) => s.replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// Los textos del dibujo (los girados, como el título del eje vertical, aparte: se miden distinto).
function textos(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)"([^>]*)>([^<]*)<\/text>/g)) {
    if (/transform=/.test(m[4])) continue;
    const anc = (/text-anchor="(\w+)"/.exec(m[4]) || [])[1] || 'start';
    out.push({ x: Number(m[1]), y: Number(m[2]), tam: Number(m[3]), ancla: anc, peso: (/font-weight="(\d+)"/.exec(m[4]) || [])[1] || '400', t: desescapar(m[5]) });
  }
  return out;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// El punto de un cliente: su centro, su color y si va hueco.
function puntoDe(svg, clave) {
  const m = new RegExp('data-clave="' + escRe(A.esc(clave)) + '"><circle cx="([\\d.]+)" cy="([\\d.]+)" r="[\\d.]+" fill="#fff"/><circle cx="[\\d.]+" cy="[\\d.]+" r="([\\d.]+)" fill="([^"]+)" stroke="([^"]+)"').exec(svg);
  return m && { x: Number(m[1]), y: Number(m[2]), r: Number(m[3]), fill: m[4], stroke: m[5], hueco: m[4] === '#fff' };
}
// La rayita gris de la fila que pasa por y.
function rayitaEn(svg, y) {
  for (const m of svg.matchAll(/<rect class="cpr-mcba-resto" x="([\d.-]+)" y="([\d.-]+)" width="2.5" height="([\d.]+)"/g)) {
    if (Math.abs(Number(m[2]) + Number(m[3]) / 2 - y) < 0.2) return Number(m[1]) + 1.25;
  }
  return null;
}
// La línea del 100: la única vertical cortada 6/4.
const x100 = (svg) => {
  const m = /<line x1="([\d.]+)" y1="[\d.]+" x2="([\d.]+)" y2="[\d.]+" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"\/>/.exec(svg);
  return m && m[1] === m[2] ? Number(m[1]) : null;
};
const tipDe = (svg, clave) => desescapar(new RegExp('data-tip="([^"]+)" data-clave="' + escRe(A.esc(clave)) + '"><rect').exec(svg)[1]);
const visibles = (html) => [...String(html || '').matchAll(/>([^<]+)</g)].map((m) => m[1])
  .concat([...String(html || '').matchAll(/(?:data-tip|title|aria-label)="([^"]*)"/g)].map((m) => m[1]))
  .map(desescapar).join('\n');
const G = String.fromCharCode(173);
const columnas = (tabla) => [...tabla.matchAll(/<th [^>]*>([^<]*)<\/th>/g)].map((m) => m[1].split(G).join(''));
const filaDe = (tabla, clave) => {
  const i = tabla.indexOf('<tr data-clave="' + A.esc(clave) + '"');
  assert.ok(i >= 0, 'falta ' + clave + ' en la tabla');
  return [...tabla.slice(i, tabla.indexOf('</tr>', i)).matchAll(/<td [^>]*>(.*?)<\/td>/g)].map((m) => desescapar(m[1].replace(/<[^>]+>/g, '')));
};

// ══ LA MODA DEL MERCADO CENTRAL ══════════════════════════════════════════════════
test('la moda de una fruta una semana es lo del medio de sus modas por kilo, sin el «Prom.Esp.»; el piso, el mínimo más bajo (comoSeLee[3])', () => {
  const mc = [
    MC({ fecha: '2026-11-02', mo_kg: 380, min_kg: 360 }),
    MC({ fecha: '2026-11-03', mo_kg: 400, min_kg: 350 }),
    MC({ fecha: '2026-11-04', variedad: 'CASTEL BRI', kg: 5, tamano: 'GRANDE', mo_kg: 1000, min_kg: 900 }),
    // El promedio del Mercado: con la marca, o sin la marca pero con el nombre. Nunca cuenta.
    MC({ fecha: '2026-11-03', variedad: 'Prom.Esp.', mo_kg: 9999, min_kg: 1, promedio: 1 }),
    MC({ fecha: '2026-11-05', variedad: 'Prom. Esp.', mo_kg: 9999, min_kg: 1, promedio: 0 }),
    // Sin moda (el lector guarda null, no 0): no cuenta.
    MC({ fecha: '2026-11-05', mo_kg: null, min_kg: 10 }),
    MC({ fecha: '2026-11-09', mo_kg: 500, min_kg: 480 }),             // otra semana
    MC({ fecha: '2026-11-05', especie: 'DURAZNO', mo_kg: 50 }),       // otra fruta
    MC({ fecha: '2026-11-05', especie: 'PI¥A', mo_kg: 700 }),         // la Ñ del Excel viejo
  ];
  const refs = M.referenciasMcba(mc);
  const r = refs.get('DAMASCO|2026-11-02');
  assert.equal(r.moda, 400);          // lo del medio de 380, 400 y 1.000
  assert.equal(r.piso, 350);          // el mínimo más bajo de esas tres filas
  assert.equal(r.filas, 3);
  assert.equal(r.dias, 3);
  assert.equal(refs.get('DAMASCO|2026-11-09').moda, 500);
  assert.equal(refs.get('DURAZNO|2026-11-02').moda, 50);
  assert.ok(refs.has('PIÑA|2026-11-02'));
  // Con un número par de filas, el punto medio de las dos del medio.
  assert.equal(M.referenciasMcba([MC({ mo_kg: 400 }), MC({ mo_kg: 900, variedad: 'X' })]).get('DAMASCO|2026-10-05').moda, 650);
  // El nombre de la familia se pone al lado del de la especie sin acentos, sin plural y con la Ñ.
  assert.equal(M.especieClave(' melón '), 'MELON');
  assert.equal(M.especieClave('PI¥A'), 'PIÑA');
  assert.ok(M.esPromedio({ variedad: 'PROM.ESP.' }) && M.esPromedio({ promedio: 1 }) && !M.esPromedio({ variedad: 'OUARDY' }));
  const fams = [R({ familia: 'UVAS', producto: 'RED GLOBE', envase: 'CAJA 8 KG', cliente: 'A' }), R({ familia: 'UVAS', producto: 'RED GLOBE', envase: 'CAJA 8 KG', cliente: 'B' }),
    R({ familia: 'MELÓN', producto: 'ROCIO', envase: 'CAJA 10 KG', cliente: 'A' }), R({ familia: 'MELÓN', producto: 'ROCIO', envase: 'CAJA 10 KG', cliente: 'B' })];
  const { d } = correr(fams, mercado([400], { especie: 'UVA' }).concat(mercado([300], { especie: 'MELON' })));
  assert.deepEqual(d.familias.map((f) => f.familia + '→' + f.especie).sort(), ['MELÓN→MELON', 'UVAS→UVA']);
  assert.equal(d.cartera.kgSinMercado, 0);
});

// Tres clientes la misma semana, 10 cajas de 10 kg cada uno. La moda: 400 el kilo.
//   A paga 4.400 la caja (440 el kilo, 110% de la moda) · B 4.000 (100%) · C 3.600 (90%).
const TRES = [R({ cliente: 'A', precio: 4400 }), R({ cliente: 'B', precio: 4000 }), R({ cliente: 'C', precio: 3600 })];

test('el punto es lo que pagó por kilo como % de la moda, y la línea cortada del 100 es la moda (comoSeLee[0])', () => {
  const { d, r } = correr(TRES, mercado([400]));
  cerca(por(d, 'A').dot, 110);
  cerca(por(d, 'B').dot, 100);
  cerca(por(d, 'C').dot, 90);
  cerca(d.cartera.nivel, 100);
  assert.equal(r.kpis[0].t, 'La cartera, contra el Mercado Central');
  assert.equal(r.kpis[0].v, '100% de la moda');
  // En el dibujo: B cae en la línea del 100; A y C, a la misma distancia de cada lado.
  const x = x100(r.svg);
  assert.ok(x != null, 'está la línea del 100');
  const pa = puntoDe(r.svg, 'A'), pb = puntoDe(r.svg, 'B'), pc = puntoDe(r.svg, 'C');
  cerca(pb.x, x, 0.11);
  cerca(pa.x - x, x - pc.x, 0.2);
  assert.ok(pa.x > x && pc.x < x);
  assert.ok(textos(r.svg).some((t) => t.t === 'Moda del Mercado Central = 100'), 'la línea del 100 dice qué es');
  assert.ok(textos(r.svg).some((t) => /^% de la moda del Mercado Central/.test(t.t)), 'el eje dice qué mide');
});

test('la rayita gris es lo que cobró el resto por lo mismo; punto a la derecha (verde azulado) paga más, a la izquierda (rojo) paga menos (comoSeLee[1])', () => {
  const { d, r } = correr(TRES, mercado([400]));
  // El resto de A (B y C) cobró 3.800 la caja: 380 el kilo, el 95% de la moda.
  cerca(por(d, 'A').tick, 95);
  cerca(por(d, 'C').tick, 105);
  cerca(por(d, 'B').tick, 100);
  const x = x100(r.svg);
  const pa = puntoDe(r.svg, 'A'), pc = puntoDe(r.svg, 'C');
  const ra = rayitaEn(r.svg, pa.y), rc = rayitaEn(r.svg, pc.y);
  // La escala es la misma para los dos: 10 puntos de moda entre A y el 100, 5 entre la rayita de A y el 100.
  cerca((x - ra) / (pa.x - x), 0.5, 0.03);
  cerca((rc - x) / (x - pc.x), 0.5, 0.03);
  assert.ok(pa.x > ra, 'el punto de A, a la derecha de su rayita');
  assert.ok(pc.x < rc, 'el de C, a la izquierda de la suya');
  // El color va en el borde del punto (una semana sola es poca base: van huecos, pero con su color).
  assert.equal(pa.stroke, A.COLOR.mas);
  assert.equal(pc.stroke, A.COLOR.menos);
  assert.ok(pa.hueco && pc.hueco && por(d, 'A').pocaBase);
  // El tramo de la rayita al punto, en el color del punto.
  const tramos = [...r.svg.matchAll(/<line class="cpr-mcba-tramo" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)"[^>]*stroke="([^"]+)"/g)];
  const tA = tramos.find((m) => Math.abs(Number(m[2]) - pa.y) < 0.2);
  cerca(Number(tA[1]), ra, 0.11);
  cerca(Number(tA[3]), pa.x, 0.11);
  assert.equal(tA[4], A.COLOR.mas);
  assert.equal(tramos.find((m) => Math.abs(Number(m[2]) - pc.y) < 0.2)[4], A.COLOR.menos);
  // Y el globito lo dice con palabras.
  assert.match(tipDe(r.svg, 'A'), /\nContra el Mercado Central: pagó el 110% de la moda; el resto de la cartera, por lo mismo, el 95%\n/);
  assert.deepEqual(r.leyenda.slice(0, 2).map((l) => l.color), [A.COLOR.mas, A.COLOR.menos]);
  assert.ok(r.leyenda.some((l) => /^Rayita gris: lo que cobró el resto por lo mismo$/.test(l.t)));
});

test('el número de la derecha es «contra el resto»: A pagó 4.400 donde el resto 3.800, 115,8 (comoSeLee[2])', () => {
  const { d, r } = correr(TRES, mercado([400]));
  cerca(por(d, 'A').indice, 4400 / 3800 * 100);
  cerca(por(d, 'C').indice, 3600 / 4200 * 100);
  cerca(por(d, 'A').brecha, 6000);
  const pa = puntoDe(r.svg, 'A');
  const fila = textos(r.svg).filter((t) => Math.abs(t.y - (pa.y + 11 * 0.36)) < 0.2);
  assert.deepEqual(fila.map((t) => t.t), ['A', '115,8', '+$ 6.000']);
  // Ordenados por «contra el resto», el que más paga arriba.
  assert.deepEqual(d.medidos.map((m) => m.clave), ['A', 'B', 'C']);
  assert.ok(puntoDe(r.svg, 'A').y < puntoDe(r.svg, 'B').y && puntoDe(r.svg, 'B').y < puntoDe(r.svg, 'C').y);
  // Los encabezados de las columnas de la derecha.
  const ts = textos(r.svg).map((t) => t.t);
  for (const t of ['Contra', 'el resto', 'De más /', 'de menos']) assert.ok(ts.includes(t), 'falta el encabezado ' + t);
  // Un cliente que lleva frutas que se venden lejos de la moda tiene su punto lejos del 100, pero
  // «contra el resto» lo compara por lo mismo: en la caja de cubetas todos pagan 500% de la moda.
  const cub = ['A', 'B', 'C'].map((c, i) => R({ cliente: c, producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 10000 + 100 * (i - 1) }));
  const { d: dc } = correr(cub, mercado([400]));
  cerca(por(dc, 'B').dot, 500);
  cerca(por(dc, 'B').indice, 100);
});

// ══ CONTRA EL RESTO ES EL ÍNDICE DE LA BASE ══════════════════════════════════════
// Cinco clientes, cinco semanas, dos cajas, precios y cantidades que cambian; el mercado se mueve.
// Cada cliente compra un día distinto de la semana (con dias = 2, dos grupos que coinciden el día).
function variados(dias = 5) {
  const f = [];
  const clientes = ['A', 'B', 'C', 'D', 'E'];
  for (let w = 0; w < 5; w++) {
    clientes.forEach((c, i) => {
      if ((w + i) % 4 === 3) return;   // no todos van todas las semanas
      f.push(R({ cliente: c, fecha: dia(w, i % dias), cantidad: 8 + 3 * i + w, precio: Math.round(3800 * (1 + 0.04 * (i - 2) + 0.02 * ((w * 7 + i * 3) % 5 - 2))), remito: c + w }));
      if (i !== 1) f.push(R({ cliente: c, fecha: dia(w, i % dias), producto: 'CUBETAS', envase: 'CAJA 5 KG.', cantidad: 5 + i, precio: 9000 + 150 * i - 100 * w, remito: c + w + 'b' }));
    });
  }
  return f;
}
const MODAS5 = [400, 420, 380, 450, 430];

test('con «la misma semana» (o el mismo día), «contra el resto» es EXACTAMENTE el índice de la base, con la misma plata y el mismo margen (comoSeLee[2])', () => {
  for (const [momento, f] of [['semana', variados()], ['dia', variados(2)]]) {
    const { ctx, d, r } = correr(f, mercado(MODAS5), { momento });
    const comp = A.comparables(ctx, momento);
    assert.ok(d.medidos.length >= 4, momento);
    for (const m of d.medidos) {
      const b = comp.get(m.clave);
      cerca(m.indice, b.indice, 1e-9);
      cerca(m.brecha, b.brecha, 1e-6);
      assert.equal(m.qComp, b.qComp);
      assert.equal(m.celdas.length, b.celdas.length);
      if (b.ic) { cerca(m.ic.lo, b.ic.lo, 1e-9); cerca(m.ic.hi, b.ic.hi, 1e-9); } else assert.equal(m.ic, null);
      assert.equal(m.firme, b.firme);
      assert.equal(m.solido, b.solido, m.clave);
    }
    // La plata es literal: «pagó de más», no «estimado».
    assert.equal(d.estimada, false);
    assert.match(tipDe(r.svg, d.mostrados[0].clave), /\nPagó de (más|menos): \$ [\d.]+\n/);
    assert.ok(columnas(r.tabla).includes('De más / de menos'));
  }
});

test('con «el mismo mes», cada venta va contra el mercado de su semana: el que compró en la semana cara no parece que paga más (comoSeLee[4])', () => {
  // Octubre: la semana del 5/10 la moda es 400; la del 12/10, 600 (el mercado subió 50%).
  // B compra sólo la primera a 4.000 (100% de la moda); A sólo la segunda a 6.600 (110%);
  // C las dos, a 4.000 y a 6.000 (100% las dos).
  const f = [
    R({ cliente: 'B', fecha: dia(0), precio: 4000 }),
    R({ cliente: 'C', fecha: dia(0), precio: 4000, remito: 'c0' }),
    R({ cliente: 'C', fecha: dia(1), precio: 6000, remito: 'c1' }),
    R({ cliente: 'A', fecha: dia(1), precio: 6600 }),
  ];
  const mc = mercado([400, 600]);
  const { ctx, d, r } = correr(f, mc, { momento: 'mes' });
  // A, en el mes: pagó 66.000 por lo que valía 60.000 de mercado (100 kg a 600); el resto cobró
  // 140.000 por 140.000 de mercado (k = 1): habría pagado 60.000. Contra el resto: 110, como en la semana.
  cerca(por(d, 'A').indice, 110);
  cerca(por(d, 'A').brecha, 6000);
  cerca(por(d, 'B').indice, 40000 / (40000 * (66000 + 100000) / (60000 + 100000)) * 100);
  // Sin el mercado (el índice de la base comparando el mes), A parecería pagar 41% más.
  cerca(A.comparables(ctx, 'mes').get('A').indice, 66000 / (10 * 140000 / 30) * 100);
  cerca(por(correr(f, mc, { momento: 'semana' }).d, 'A').indice, 110);
  // La plata es estimada y se dice.
  assert.equal(d.estimada, true);
  assert.match(tipDe(r.svg, 'A'), /\nDe más \(estimado\): \$ 6\.000\n/);
  assert.ok(columnas(r.tabla).includes('Plata (estimada)'));
  assert.ok(textos(r.svg).some((t) => t.t === '(estimada)'));
  assert.ok(r.avisos.some((a) => /^Comparando \*\*el mismo mes\*\*, cada venta se pone al lado del Mercado Central de su semana/.test(a)));
  // Todo el período, lo mismo: contra su semana, y la plata también estimada.
  const p = correr(f, mc, { momento: 'periodo' });
  cerca(por(p.d, 'A').indice, 110);
  assert.equal(p.d.estimada, true);
  assert.match(tipDe(p.r.svg, 'A'), /\nDe más \(estimado\): \$ 6\.000\n/);
  assert.ok(columnas(p.r.tabla).includes('Plata (estimada)'));
  assert.ok(p.r.avisos.some((a) => /^Comparando \*\*todo el período junto\*\*/.test(a)));
  // Y con la misma semana o el mismo día, ese aviso no va.
  for (const momento of ['semana', 'dia']) assert.ok(!correr(f, mc, { momento }).r.avisos.some((a) => /^Comparando/.test(a)), momento);
});

test('lo mismo contra lo mismo es el producto en su envase, no la familia: el que lleva la caja de cubetas no «paga más» (comoSeLee[1])', () => {
  // La caja de cubetas (5 kg) vale 10.000 (2.000 el kilo); la de 10 kg, 4.000 (400 el kilo).
  // Todos pagan lo mismo por lo mismo. A sólo lleva cubetas; B sólo la de 10 kg; C y D, las dos.
  const f = [
    R({ cliente: 'A', producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 10000 }),
    R({ cliente: 'B', precio: 4000 }),
    R({ cliente: 'C', producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 10000, remito: 'c1' }), R({ cliente: 'C', precio: 4000, remito: 'c2' }),
    R({ cliente: 'D', producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 10000, remito: 'd1' }), R({ cliente: 'D', precio: 4000, remito: 'd2' }),
  ];
  const { d } = correr(f, mercado([400]));
  for (const c of ['A', 'B', 'C', 'D']) cerca(por(d, c).indice, 100);
  // A paga el 500% de la moda, y el resto, por lo mismo, también.
  cerca(por(d, 'A').dot, 500);
  cerca(por(d, 'A').tick, 500);
  // Con un solo «resto» por familia (como decía la ficha), A habría dado 250: el resto de la
  // familia cobró 320.000 por 160.000 de mercado (k = 2) y A, 100.000 por 20.000.
  cerca((100000 / 20000) / ((40000 + 140000 + 140000) / (40000 + 60000 + 60000)) * 100, 250);
});

// ══ SIN PRECIO, SIN KILOS, SIN MERCADO ═══════════════════════════════════════════
test('lo sin precio todavía no entra en ningún precio; con más de la mitad sin precio, el punto va hueco (comoSeLee[7] y [5])', () => {
  const f = [];
  for (let w = 0; w < 3; w++) {
    f.push(R({ cliente: 'A', fecha: dia(w), precio: 4400, remito: 'a' + w }));
    f.push(R({ cliente: 'B', fecha: dia(w), precio: 4000, remito: 'b' + w }));
  }
  const mc = mercado([400, 400, 400]);
  const sin = f.concat([R({ cliente: 'A', fecha: dia(0), cantidad: 40, precio: 0, total: 0, remito: 'consig' })]);
  const { d: d0, r: r0 } = correr(f, mc);
  const { d, r } = correr(sin, mc);
  cerca(por(d, 'A').indice, 110);
  cerca(por(d, 'A').indice, por(d0, 'A').indice, 1e-12);
  cerca(d.cartera.nivel, d0.cartera.nivel, 1e-12);
  assert.equal(r.kpis[2].v, r0.kpis[2].v, 'lo puesto al lado del mercado no cambia');
  // 30 con precio de 70: provisorio, hueco aunque la diferencia sea firme.
  assert.ok(por(d0, 'A').solido && !puntoDe(r0.svg, 'A').hueco);
  assert.ok(por(d, 'A').provisorio && por(d, 'A').firme && !por(d, 'A').solido);
  assert.ok(puntoDe(r.svg, 'A').hueco);
  assert.equal(puntoDe(r.svg, 'A').stroke, A.COLOR.mas);
  assert.match(tipDe(r.svg, 'A'), /\n70 bultos remitidos \(30 con precio\)\n/);
  assert.match(tipDe(r.svg, 'A'), /\n⚠ Provisorio: 57% de sus bultos todavía no tiene precio/);
  assert.ok(r.leyenda.some((l) => l.hueco && /^Hueco: no decidir con él todavía$/.test(l.t)));
});

test('lo que no tiene kilos por bulto no se pone al lado del Mercado Central: se dice cuánto y dónde se carga (comoSeLee[7])', () => {
  // Damasco en caja de 10 kg; melón en jaula (no dice kilos).
  const f = TRES.concat([
    R({ cliente: 'D', familia: 'MELON', producto: 'ROCIO DE MIEL', envase: 'JAULA', precio: 2000 }),
    R({ cliente: 'E', familia: 'MELON', producto: 'ROCIO DE MIEL', envase: 'JAULA', precio: 2000 }),
  ]);
  const mc = mercado([400]).concat(mercado([300], { especie: 'MELON' }));
  const { d, r } = correr(f, mc);
  // Cuántos bultos, de qué producto (es lo que hay que ir a cargar) y dónde.
  assert.ok(r.avisos.includes('**20 bultos con precio** no tienen los kilos por bulto (MELON · ROCIO DE MIEL): no se pueden poner al lado del Mercado Central, que publica por kilo. Se cargan en «⚖️ Kilos por bulto».'));
  // Lo puesto al lado del mercado, en volumen valorizado (cada bulto a lo que valía esa semana):
  // damasco 30 cajas a 4.000 = 120.000; melón 20 jaulas a 2.000 = 40.000 → 75%.
  assert.equal(r.kpis[2].t, 'Puesto al lado del mercado');
  assert.equal(r.kpis[2].v, '75%');
  assert.match(r.kpis[2].s, /lo demás está sin kilos por bulto$/);
  for (const c of ['D', 'E']) assert.equal(d.afuera.find((a) => a.clave === c).motivo, 'sus bultos no tienen los kilos cargados');
  // La ficha no dice que son «sin con quién comparar»: dice cuántos no se pueden comparar (el
  // motivo de cada uno está en la tabla).
  assert.equal(r.kpis[1].s, 'todos en el gráfico · 2 no se pueden comparar');
  assert.deepEqual(filaDe(r.tabla, 'D').slice(-1), ['Afuera: sus bultos no tienen los kilos cargados']);
  // Con los kilos cargados en «Kilos por bulto» (8 kg la jaula), entran.
  const kg = new Map([['MELON|ROCIO DE MIEL', 8]]);
  const { d: d2, r: r2 } = correr(f, mc, { fuentes: { kg } });
  cerca(por(d2, 'D').indice, 100);
  cerca(por(d2, 'D').dot, 2000 / 8 / 300 * 100);
  assert.equal(r2.kpis[2].v, '100%');
  assert.ok(!r2.avisos.some((a) => /kilos por bulto/.test(a)));
});

test('la fruta sin precios del Mercado Central esas semanas queda afuera con su motivo, y se dice cuál y por qué', () => {
  const f = TRES.concat(TRES.map((r) => ({ ...r, fecha: dia(1), remito: r.remito + 'w1' })), [
    R({ cliente: 'F', familia: 'PALTA', producto: 'HASS', envase: 'CAJA 4 KG', precio: 9000 }),
    R({ cliente: 'G', familia: 'PALTA', producto: 'HASS', envase: 'CAJA 4 KG', precio: 9000 }),
  ]);
  const { d, r } = correr(f, mercado([400]));   // sólo la primera semana, y nada de palta
  const av = r.avisos.find((a) => /^Quedaron afuera, sin precio del Mercado Central: /.test(a));
  assert.ok(av, 'está el aviso');
  assert.match(av, /\*\*DAMASCO\*\* \(1 semana sin precios guardados\)/);
  // Sólo se conocen los precios de estas fechas: la palta puede figurar en otras.
  assert.match(av, /\*\*PALTA\*\* \(no figura con ese nombre en los precios de estas fechas\)/);
  assert.match(av, /se trae con «🏛️ Precios del Mercado Central»\.$/);
  assert.equal(d.afuera.find((a) => a.clave === 'F').motivo, 'su fruta no tiene precios del Mercado Central esas semanas');
  assert.match(r.kpis[2].s, /sin precios del Mercado Central esas semanas$/);
  // Lo de la semana sin mercado no entra en ninguna cuenta: A queda en 115,8 con una sola semana.
  cerca(por(d, 'A').indice, 4400 / 3800 * 100);
  assert.equal(por(d, 'A').qComp, 10);
});

// ══ EL MARGEN ════════════════════════════════════════════════════════════════════
test('el margen de error es el de la base: 95%, semanas enteras, el piso de la cartera; firme o hueco (comoSeLee[5])', () => {
  const f = variados();
  const { d, r } = correr(f, mercado(MODAS5));
  const disp = A.dispersion(d.medidos.map((m) => m.celdas));
  for (const m of d.medidos) {
    const ic = A.margenIndice(m.celdas, { semilla: A.hashTexto(m.clave), sigma: disp });
    if (ic) { cerca(m.ic.lo, ic.lo, 1e-9); cerca(m.ic.hi, ic.hi, 1e-9); assert.equal(m.ic.nivel, A.NIVEL_MARGEN); }
    assert.equal(m.firme, !!(ic && (ic.lo > 100 || ic.hi < 100)));
    assert.equal(m.solido, !m.pocaBase && m.firme && !m.provisorio);
    assert.equal(puntoDe(r.svg, m.clave).hueco, !m.solido, m.clave);
  }
  // Dibujado en la misma escala que el punto: de la rayita × lo a la rayita × hi, y pasa por el punto.
  const m = d.mostrados.find((x) => x.ic);
  const p = puntoDe(r.svg, m.clave);
  const ic = [...r.svg.matchAll(/<g class="cpr-ic"[^>]*><line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)"/g)].find((x) => Math.abs(Number(x[2]) - p.y) < 0.2);
  assert.ok(Number(ic[1]) <= p.x + 0.1 && Number(ic[3]) >= p.x - 0.1, 'el margen pasa por el punto');
  assert.match(tipDe(r.svg, m.clave), /\nMargen de error: entre [\d,]+ y [\d,]+\n/);
  assert.ok(r.leyenda.some((l) => l.linea && l.t === 'Margen de error del ' + NIVEL));
  // Repetible: el mismo dato da el mismo margen.
  assert.deepEqual(correr(f, mercado(MODAS5)).d.medidos.map((x) => x.ic), d.medidos.map((x) => x.ic));
});

// ══ DEBAJO DE LO MÁS BARATO ══════════════════════════════════════════════════════
test('debajo de lo más barato: los kilos vendidos por debajo del mínimo más bajo de esa fruta esa semana (comoSeLee[6])', () => {
  // El mínimo más bajo del mercado: 350 el kilo. C paga 3.400 la caja: 340 el kilo.
  const f = [R({ cliente: 'A', precio: 4400 }), R({ cliente: 'B', precio: 4000 }), R({ cliente: 'C', precio: 3400 })];
  const { d, r } = correr(f, mercado([400]));
  assert.equal(por(d, 'C').pctDebajo, 1);
  assert.equal(por(d, 'A').pctDebajo, 0);
  cerca(d.cartera.pctDebajo, 1 / 3);
  const k = r.kpis[3];
  assert.equal(k.t, 'Debajo de lo más barato');
  assert.equal(k.v, '33%');
  assert.equal(k.tono, 'menos');
  assert.ok(r.notas.some((n) => n.startsWith('**Con más del 25% de sus kilos debajo de lo más barato del Mercado Central:** C (100%).')));
  assert.equal(filaDe(r.tabla, 'C')[8], '100%');
  assert.match(tipDe(r.svg, 'C'), /\nDebajo de lo más barato del mercado: 100% de sus kilos\n/);
  // Justo en el mínimo no es «debajo»; y con poco debajo, la ficha no va en rojo.
  const f2 = [R({ cliente: 'A', precio: 4400, cantidad: 90 }), R({ cliente: 'B', precio: 3500 }), R({ cliente: 'C', precio: 3490 })];
  const { d: d2, r: r2 } = correr(f2, mercado([400]));
  assert.equal(por(d2, 'B').pctDebajo, 0);
  cerca(d2.cartera.pctDebajo, 100 / 1100);
  assert.equal(r2.kpis[3].tono, '');
});

// ══ CUANDO NO HAY CON QUÉ ════════════════════════════════════════════════════════
test('sin precios del Mercado Central: se dice qué apretar y qué período traer', () => {
  const vacio = (mc, estado) => MCBA.dibujar(MCBA.analizar(A.armarContexto(TRES, { fuentes: { mcba: mc, mcbaEstado: estado } }), OP()), { ancho: 900 });
  const r = vacio([], { dias: 0 });
  assert.equal(r.vacio.titulo, 'Faltan los precios del Mercado Central');
  assert.equal(r.vacio.texto, 'Todavía no se trajo ningún precio del Mercado Central. Apretá «🏛️ Precios del Mercado Central» y traé el período que estás mirando (del 6/10/2026 al 6/10/2026).');
  assert.equal(r.svg, '');
  const r2 = vacio([], { dias: 20, desde: '2026-07-01', hasta: '2026-07-28' });
  assert.equal(r2.vacio.texto, 'Los precios del Mercado Central que hay guardados son de 20 días, del 1/7/2026 al 28/7/2026, y no caen en lo que se está mirando (del 6/10/2026 al 6/10/2026). Apretá «🏛️ Precios del Mercado Central» y traé ese período.');
  // Sólo el promedio del Mercado no alcanza: es como no tener nada.
  assert.equal(vacio(mercado([400]).filter((m) => m.promedio), { dias: 5 }).vacio.titulo, 'Faltan los precios del Mercado Central');
  // Sin nada en fuentes (la ruta no las mandó), lo mismo.
  assert.equal(MCBA.dibujar(MCBA.analizar(A.armarContexto(TRES), OP()), { ancho: 900 }).vacio.titulo, 'Faltan los precios del Mercado Central');
  // Hay precios del Mercado Central, pero de otras semanas: se dice que no caen y qué traer.
  const otra = correr(TRES, mercado([null, null, 400]));
  assert.equal(otra.r.vacio.titulo, 'No hay nada para poner al lado del Mercado Central');
  assert.equal(otra.r.vacio.texto, 'Los precios del Mercado Central que hay guardados no caen en las semanas de estos remitos (del 6/10/2026 al 6/10/2026). Apretá «🏛️ Precios del Mercado Central» y traé ese período.');
  // Hay precios, pero de ninguna de estas frutas: se dice cuáles no figuran.
  const palta = correr(TRES.map((r) => ({ ...r, familia: 'PALTA', producto: 'HASS', envase: 'CAJA 4 KG' })), mercado([400]));
  assert.equal(palta.r.vacio.texto, 'Ninguna de estas frutas figura con ese nombre en los precios del Mercado Central de estas fechas: PALTA. Si faltan esas fechas, se traen con «🏛️ Precios del Mercado Central».');
});

test('casos borde: sin remitos, un solo cliente, todo sin precio, un solo elegido', () => {
  const mc = mercado([400]);
  assert.equal(correr([], mc).r.vacio.titulo, 'No hay remitos para mirar');
  // Un cliente: no hay con quién compararlo, pero se dice a cuánto de la moda vendió.
  const uno = correr([R({ cliente: 'A', precio: 4400 })], mc);
  assert.equal(uno.r.vacio.titulo, 'No hay con quién comparar');
  assert.equal(uno.r.vacio.texto, 'Hay un solo cliente en lo que se está mirando: no hay con quién compararlo. Contra el Mercado Central, vendió al 110% de la moda.');
  assert.equal(uno.r.kpis[0].v, '110% de la moda');
  assert.deepEqual(filaDe(uno.r.tabla, 'A').slice(-1), ['Afuera: nadie más llevó lo mismo la misma semana']);
  // Todo sin precio (consignación sin liquidar).
  const sin = correr(TRES.map((r) => ({ ...r, precio: 0, total: 0 })), mc);
  assert.equal(sin.r.vacio.titulo, 'No hay nada para poner al lado del Mercado Central');
  assert.match(sin.r.vacio.texto, /^Todo lo que hay en lo que se está mirando está sin precio todavía \(consignación sin liquidar\)/);
  assert.equal(sin.d.afuera.find((a) => a.clave === 'A').motivo, 'todo sin precio todavía');
  assert.equal(sin.r.kpis[0].v, '—');
  // Un precio raro (más del triple que los demás por lo mismo esa semana) queda afuera, y se dice.
  const raro = correr(TRES.concat([R({ cliente: 'D', precio: 40000 })]), mc);
  assert.equal(raro.d.afuera.find((a) => a.clave === 'D').motivo, 'su precio quedó afuera por raro');
  cerca(por(raro.d, 'A').indice, 4400 / 3800 * 100);
  // Todo sin kilos.
  const sinKg = correr(TRES.map((r) => ({ ...r, envase: 'JAULA', producto: 'ROCIO' })), mc);
  assert.match(sinKg.r.vacio.texto, /^Ningún bulto con precio tiene los kilos por bulto/);
  // Contra los elegidos, con uno solo elegido.
  const el = correr(TRES, mc, { base: 'elegidos', seguidos: ['A'] });
  assert.equal(el.r.vacio.titulo, 'No hay con quién comparar');
  assert.match(el.r.vacio.texto, /^Comparando contra «Sólo los clientes elegidos» hacen falta al menos dos clientes elegidos/);
  // La vista semanal también se queda en el vacío cuando no hay nada.
  assert.equal(correr([], mc, {}, { ver: 'semanas' }).r.vacio.titulo, 'No hay remitos para mirar');
  for (const x of [uno, sin, sinKg, el]) assert.ok(x.r.tabla.startsWith('<table'), 'el vacío trae su tabla');
});

// ══ CONTRA QUIÉN ═════════════════════════════════════════════════════════════════
test('contra «los elegidos»: se comparan entre ellos, la cartera son ellos, y se dice', () => {
  const f = TRES.concat([R({ cliente: 'D', precio: 3000 })]);
  const { d, r } = correr(f, mercado([400]), { base: 'elegidos', seguidos: ['A', 'B', 'C'] });
  assert.deepEqual(d.medidos.map((m) => m.clave), ['A', 'B', 'C']);
  cerca(por(d, 'A').indice, 4400 / 3800 * 100);    // D no cuenta para nadie
  cerca(d.cartera.nivel, 100);
  assert.equal(d.noElegidos, 1);
  assert.ok(r.avisos.includes('Se mira **sólo a los clientes elegidos**: la cartera son ellos, y cada uno se compara contra los otros elegidos. El otro cliente no entra en ninguna cuenta.'));
  assert.match(r.kpis[1].s, /\b1 no elegido, sin medir/, 'uno solo va en singular: ' + r.kpis[1].s);
  // Un elegido que no se puede ubicar se avisa con LA razón.
  const g = correr(f.concat([R({ cliente: 'P', familia: 'PALTA', producto: 'HASS', envase: 'CAJA 4 KG', precio: 9000 })]), mercado([400]), { seguidos: ['A', 'P'] });
  assert.ok(g.r.avisos.includes('No se puede ubicar un cliente elegido: P (su fruta no tiene precios del Mercado Central esas semanas). Están en la tabla.'));
  // Con «al menos 2 clientes más»: los motivos lo dicen.
  const dos = correr([R({ cliente: 'A' }), R({ cliente: 'B' })], mercado([400]), { minOtros: 2 });
  assert.equal(dos.d.afuera[0].motivo, 'nunca hubo 2 clientes más con lo mismo la misma semana');
  const eleg = correr([R({ cliente: 'A' }), R({ cliente: 'B', fecha: dia(1) })], mercado([400, 400]), { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.equal(eleg.d.afuera[0].motivo, 'ningún otro elegido llevó lo mismo la misma semana');
});

// Treinta clientes, cada uno con su caja, contra MERCADO que lleva de todo: contra el resto, el
// cliente i paga 70 + 2·i.
function treinta() {
  const f = [];
  for (let i = 0; i < 30; i++) {
    const c = 'C' + String(i).padStart(2, '0');
    for (let w = 0; w < 3; w++) {
      f.push(R({ cliente: c, producto: 'P' + i, fecha: dia(w), precio: 40 * (70 + 2 * i), remito: c + w }));
      f.push(R({ cliente: 'MERCADO', producto: 'P' + i, fecha: dia(w), precio: 4000, remito: 'M' + i + w }));
    }
  }
  return f;
}

test('entran en el gráfico los de más plata en juego y los elegidos siempre; lo que no entra se dice y está en la tabla', () => {
  const f = treinta();
  const { d, r } = correr(f, mercado([400, 400, 400]), { seguidos: ['C15'] });
  assert.equal(d.medidos.length, 31);
  assert.equal(d.mostrados.length, M.TOPE_GRAFICO);
  assert.ok(d.mostrados.some((m) => m.clave === 'C15'), 'el elegido entra aunque pague justo como el resto');
  assert.deepEqual(d.medidos.filter((m) => !d.mostrados.includes(m)).map((m) => m.clave).sort(), ['C12', 'C13', 'C14', 'C16', 'C17', 'C18']);
  assert.ok(textos(r.svg).some((t) => t.t === 'Y 6 clientes más en la tabla (los de menos plata en juego).'));
  assert.equal(textos(r.svg).find((t) => t.t === 'C15').peso, '700');
  for (const m of d.medidos) assert.ok(r.tabla.includes('data-clave="' + m.clave + '"'));
  assert.match(r.kpis[1].s, /^25 en el gráfico y 6 más en la tabla$/);
  const todos = correr(f, mercado([400, 400, 400]), { seguidos: ['C15'] }, { cuantos: 'todos' });
  assert.equal(todos.d.mostrados.length, 31);
  assert.ok(!/más en la tabla/.test(todos.r.svg));
});

test('un clic en un cliente abre su ficha: cada fila del dibujo y cada nombre de la tabla llevan su clave (comoSeLee[9])', () => {
  const { d, r } = correr(variados(), mercado(MODAS5));
  for (const m of d.mostrados) {
    assert.ok(r.svg.includes('data-clave="' + m.clave + '"><rect x="0"'), 'la fila entera de ' + m.clave);
    assert.ok(puntoDe(r.svg, m.clave), 'el punto de ' + m.clave);
    assert.ok(r.tabla.includes('<a class="cpr-at-cli" data-clave="' + m.clave + '"'), 'el nombre en la tabla');
    assert.match(tipDe(r.svg, m.clave), /\nClic: abre su ficha$/);
  }
});

// ══ LA CARTERA SEMANA A SEMANA ═══════════════════════════════════════════════════
// Diez semanas de damasco y de durazno. Durazno: 90% de la moda las primeras cuatro, 85% las dos
// del medio y 80% las últimas cuatro. Damasco: siempre 90%, pero la semana 3 con poco (5 cajas) y
// la semana 5 el Mercado Central vende además CASTEL BRI a 1.000: lo del medio salta a 700.
function diezSemanas() {
  const f = [];
  for (let w = 0; w < 10; w++) {
    const pd = w < 4 ? 4500 : w < 6 ? 4250 : 4000;
    for (const c of ['X', 'Y']) f.push(R({ cliente: c, familia: 'DURAZNO', producto: 'PRIMOR', envase: 'CAJA 10 KG', fecha: dia(w), cantidad: 15, precio: pd, remito: 'd' + c + w }));
    for (const c of ['A', 'B']) {
      f.push(R({ cliente: c, fecha: dia(w, 2), cantidad: w === 3 ? (c === 'A' ? 3 : 2) : 15, precio: 3600, remito: 'a' + c + w }));
    }
  }
  const mc = mercado(Array(10).fill(500), { especie: 'DURAZNO' }).concat(mercado(Array(10).fill(400)));
  for (let d = 0; d < 5; d++) mc.push(MC({ fecha: dia(5, d), variedad: 'CASTEL BRI', kg: 5, mo_kg: 1000, min_kg: 900 }));
  return { f, mc };
}
const segmentos = (svg, color) => [...svg.matchAll(new RegExp('<line x1="([\\d.]+)" y1="[\\d.]+" x2="([\\d.]+)" y2="[\\d.]+" stroke="' + color + '" stroke-width="2"([^>]*)/>', 'g'))]
  .map((m) => ({ x1: Number(m[1]), x2: Number(m[2]), punteado: /stroke-dasharray="2 3"/.test(m[3]) }));

test('la cartera semana a semana: una línea por fruta, a cuánto de la moda vendió cada semana (comoSeLee[8])', () => {
  const { f, mc } = diezSemanas();
  const { ctx, d, r } = correr(f, mc, {}, { ver: 'semanas' });
  assert.equal(d.semanas.length, 10);
  const dur = d.series.find((s) => s.id === 'DURAZNO'), dam = d.series.find((s) => s.id === 'DAMASCO');
  cerca(dur.puntos[0].indice, 90);
  cerca(dur.puntos[5].indice, 85);
  cerca(dur.puntos[9].indice, 80);
  cerca(dam.puntos[0].indice, 90);
  cerca(dam.puntos[5].indice, 3600 / 10 / 700 * 100);   // la moda de esa semana es 700
  // Los colores, en el orden fijo de las familias (el del selector), no por puesto.
  assert.deepEqual(ctx.familias.map((x) => x.v), ['DURAZNO', 'DAMASCO']);
  assert.equal(dur.color, A.COLOR.serie[0]);
  assert.equal(dam.color, A.COLOR.serie[1]);
  assert.deepEqual(r.leyenda.filter((l) => l.linea).map((l) => [l.t, l.color]), [['DURAZNO', A.COLOR.serie[0]], ['DAMASCO', A.COLOR.serie[1]]]);
  // El principio contra el final, con números.
  assert.ok(r.notas.includes('**DURAZNO:** 90% de la moda en las primeras 4 semanas con dato y 80% en las últimas 4.'));
  // La línea del 100 y la tabla gemela: una fila por semana y el período entero al pie.
  assert.ok(textos(r.svg).some((t) => t.t === 'Moda del Mercado Central = 100'));
  assert.deepEqual(columnas(r.tabla), ['Semana', 'DURAZNO', 'DAMASCO']);
  assert.equal((r.tabla.split('<tbody>')[1].split('</tbody>')[0].match(/<tr[ >]/g) || []).length, 10);
  assert.match(r.tabla, /<tfoot><tr><td [^>]*>Todo el período<\/td><td [^>]*>85%<\/td>/);
  assert.match(r.kpis[1].t, /^Semanas con mercado$/);
  assert.equal(r.kpis[1].v, '10');
  // Nunca un cliente al lado de otro: acá no hay nombres de clientes.
  for (const c of ['X', 'Y', 'A', 'B']) assert.ok(!textos(r.svg).some((t) => t.t === c));
  assert.ok(r.notas.some((n) => /^Acá no se pone un cliente al lado de otro/.test(n)));
});

test('semana a semana: el color de cada fruta es el de su lugar en el selector de familias, no el de su puesto', () => {
  // Durazno: más bultos y menos plata; damasco: menos bultos y más plata. En el gráfico va primero
  // el damasco (más volumen valorizado), pero los colores siguen el orden de las familias.
  const f = [];
  for (let w = 0; w < 3; w++) {
    for (const c of ['A', 'B']) {
      f.push(R({ cliente: c, familia: 'DURAZNO', producto: 'PRIMOR', fecha: dia(w), cantidad: 40, precio: 1000, remito: 'd' + c + w }));
      f.push(R({ cliente: c, fecha: dia(w), cantidad: 20, precio: 4000, remito: 'a' + c + w }));
    }
  }
  const mc = mercado([400, 400, 400]).concat(mercado([100, 100, 100], { especie: 'DURAZNO' }));
  const { ctx, d } = correr(f, mc, {}, { ver: 'semanas' });
  assert.deepEqual(ctx.familias.map((x) => x.v), ['DURAZNO', 'DAMASCO']);
  assert.deepEqual(d.series.map((s) => s.id), ['DAMASCO', 'DURAZNO']);
  assert.equal(d.series.find((s) => s.id === 'DURAZNO').color, A.COLOR.serie[0]);
  assert.equal(d.series.find((s) => s.id === 'DAMASCO').color, A.COLOR.serie[1]);
});

test('semana a semana: las semanas con poco dato van huecas y punteadas (comoSeLee[8])', () => {
  const { f, mc } = diezSemanas();
  const { d, r } = correr(f, mc, {}, { ver: 'semanas' });
  const dam = d.series.find((s) => s.id === 'DAMASCO');
  assert.equal(dam.puntos[3].q, 5);
  assert.ok(dam.puntos[3].poco && !dam.puntos[2].poco);
  const seg = segmentos(r.svg, dam.color);
  // Los dos tramos que tocan la semana 3, punteados; los demás, llenos.
  assert.equal(seg.filter((s) => s.punteado).length, 2);
  const huecos = [...r.svg.matchAll(new RegExp('r="3" fill="#fff" stroke="' + dam.color + '"', 'g'))];
  assert.equal(huecos.length, 1);
  assert.ok(r.leyenda.some((l) => l.hueco && /^Hueco y punteado: semana con poco dato \(menos de 20 bultos con precio\)$/.test(l.t)));
  assert.match(r.tabla, /<i style="color:#64748b">90%<\/i>/);
  // «Menos de 20»: una semana con 20 cajas justas (10 y 10) ya no es poco dato; con 19, sí.
  const borde = (qB) => correr([R({ cliente: 'A' }), R({ cliente: 'B', cantidad: qB })], mercado([400]), {}, { ver: 'semanas' }).d.series[0].puntos[0];
  assert.equal(borde(10).q, 20);
  assert.equal(borde(10).poco, false);
  assert.equal(borde(9).poco, true);
});

test('cuando cambia lo que vende el Mercado Central (entra una variedad cara), la línea se corta: ese salto es del mercado, no de la cartera', () => {
  const { f, mc } = diezSemanas();
  // La semana 5 tiene OUARDY a 400 (igual que la 4) y CASTEL BRI a 1.000: lo del medio, 700.
  const refs = M.referenciasMcba(mc);
  const r5 = refs.get('DAMASCO|' + sem(5)), r6 = refs.get('DAMASCO|' + sem(6));
  assert.equal(r5.moda, 700);
  cerca(r5.mezcla, 0.75);              // el OUARDY no se movió: todo el 75% es de la mezcla
  assert.ok(r5.saltoMezcla && r6.saltoMezcla);
  cerca(r6.mezcla, 400 / 700 - 1);
  assert.ok(!refs.get('DAMASCO|' + sem(4)).saltoMezcla);
  const { d, r } = correr(f, mc, {}, { ver: 'semanas' });
  const dam = d.series.find((s) => s.id === 'DAMASCO');
  // Diez semanas son nueve tramos; sin el 4→5 y el 5→6, siete.
  assert.equal(segmentos(r.svg, dam.color).length, 7);
  const durS = segmentos(r.svg, d.series.find((s) => s.id === 'DURAZNO').color);
  assert.equal(durS.length, 9);
  // Y son JUSTO esos dos: el que llega a la semana del cambio (4→5) y el que sale de ella hacia una
  // semana que también cambió (5→6). El 6→7 está: la 7 vende lo mismo que la 6.
  const desde = (segs) => segs.map((s) => durS.findIndex((x) => Math.abs(x.x1 - s.x1) < 0.2));
  assert.deepEqual(desde(segmentos(r.svg, dam.color)), [0, 1, 2, 3, 6, 7, 8]);
  assert.ok(r.notas.some((n) => n.startsWith('**La línea se corta** donde cambió lo que vendía el Mercado Central')
    && n.includes('DAMASCO (sem. 9/11, sem. 16/11)')));
  // Con un salto en el medio, el principio y el final de damasco no se comparan.
  assert.ok(!r.notas.some((n) => n.startsWith('**DAMASCO:**')));
  // La tabla lo marca con asterisco y lo explica en el globito.
  assert.match(r.tabla, /title="[^"]*\* Esa semana cambió lo que vendía el Mercado Central de esta fruta: no se compara con la semana anterior">51%\*</);
  // Y comparando por mes, el aviso dice que ahí el ajuste por el mercado se equivoca.
  const mes = correr(f, mc, { momento: 'mes' });
  assert.ok(mes.r.avisos.some((a) => a.includes('Y donde cambió lo que vendía el mercado, el ajuste se equivoca: DAMASCO (sem. 9/11, sem. 16/11).')));
});

test('el salto de la mezcla, a mano: las mismas filas las dos semanas dicen cuánto se movió el precio; el resto es mezcla', () => {
  const s0 = '2026-11-02', s1 = '2026-11-09';
  const mc = [
    MC({ fecha: s0, mo_kg: 400 }), MC({ fecha: s0, variedad: 'B', mo_kg: 600 }),
    // La semana siguiente: OUARDY +10%, B +10%, y entra C, muy cara.
    MC({ fecha: s1, mo_kg: 440 }), MC({ fecha: s1, variedad: 'B', mo_kg: 660 }), MC({ fecha: s1, variedad: 'C', mo_kg: 2000 }),
  ];
  const r1 = M.referenciasMcba(mc).get('DAMASCO|' + s1);
  assert.equal(r1.moda, 660);                // lo del medio de 440, 660 y 2.000 (la de antes: 500)
  cerca(r1.mezcla, (660 / 500) / 1.1 - 1);   // +32% de moda, +10% de precio: +20% de mezcla
  assert.ok(r1.saltoMezcla);
  // Si sólo se mueve el precio, no hay salto aunque la moda suba 30%.
  const precio = M.referenciasMcba([MC({ fecha: s0, mo_kg: 400 }), MC({ fecha: s1, mo_kg: 520 })]).get('DAMASCO|' + s1);
  cerca(precio.mezcla, 0);
  assert.equal(precio.saltoMezcla, false);
  // Sin ninguna fila en común no se puede separar: si la moda se movió más de 15%, cuenta como salto.
  const otra = M.referenciasMcba([MC({ fecha: s0, mo_kg: 400 }), MC({ fecha: s1, variedad: 'C', mo_kg: 470 })]).get('DAMASCO|' + s1);
  assert.equal(otra.mezcla, null);
  assert.equal(otra.saltoMezcla, true);
  assert.equal(M.referenciasMcba([MC({ fecha: s0, mo_kg: 400 }), MC({ fecha: s1, variedad: 'C', mo_kg: 450 })]).get('DAMASCO|' + s1).saltoMezcla, false);
  // Contra una semana que no es la anterior no se mide (el hueco ya corta la línea).
  const lejos = M.referenciasMcba([MC({ fecha: s0, mo_kg: 400 }), MC({ fecha: '2026-11-23', variedad: 'C', mo_kg: 2000 })]).get('DAMASCO|2026-11-23');
  assert.equal(lejos.saltoMezcla, false);
  assert.equal(M.CAMBIO_MEZCLA, 0.15);
});

test('semana a semana, con una familia elegida: una línea por producto; y con más de 8 frutas, las otras van a la tabla', () => {
  const f = [];
  for (let w = 0; w < 3; w++) {
    for (const c of ['A', 'B']) {
      f.push(R({ cliente: c, fecha: dia(w), precio: 3600, remito: 'a' + c + w }));
      f.push(R({ cliente: c, fecha: dia(w), producto: 'CUBETAS', envase: 'CAJA 5 KG.', cantidad: 30, precio: 9000, remito: 'b' + c + w }));
    }
  }
  const { d, r } = correr(f, mercado([400, 400, 400]), { familia: 'DAMASCO' }, { ver: 'semanas' });
  assert.deepEqual(d.series.map((s) => s.nombre).sort(), ['CAJA 10 · CAJA 10 KG', 'CUBETAS · CAJA 5 KG.']);
  cerca(d.series.find((s) => s.nombre.startsWith('CUBETAS')).puntos[0].indice, 9000 / 5 / 400 * 100);
  assert.ok(!r.notas.some((n) => /^Cada línea junta los productos de esa fruta/.test(n)), 'con productos no hay mezcla que avisar');
  // Nueve frutas: entran ocho líneas (los ocho colores) y la novena se dice.
  const FR = ['DAMASCO', 'DURAZNO', 'CIRUELA', 'MELON', 'SANDIA', 'UVA', 'PALTA', 'PERA', 'KIWI'];
  const g = [], mc = [];
  FR.forEach((fr, i) => {
    for (const c of ['A', 'B']) g.push(R({ cliente: c, familia: fr, producto: 'P' + fr, cantidad: 30 - i, precio: 4000, remito: fr + c }));
    mc.push(...mercado([400], { especie: fr }));
  });
  const n = correr(g, mc, {}, { ver: 'semanas' });
  assert.equal(n.d.series.filter((s) => s.enGrafico).length, M.MAX_LINEAS);
  assert.equal(new Set(n.d.series.filter((s) => s.enGrafico).map((s) => s.color)).size, M.MAX_LINEAS);
  assert.ok(textos(n.r.svg).some((t) => t.t === 'y 1 fruta más en la tabla (las de menos volumen)'));
  assert.equal(columnas(n.r.tabla).length, 10);
  assert.ok(n.r.notas.some((nn) => /^Cada línea junta los productos de esa fruta/.test(nn)));
  // «Comparar en» no cambia esta vista, y se dice.
  assert.ok(correr(g, mc, { momento: 'mes' }, { ver: 'semanas' }).r.notas.includes('Esta vista va siempre semana por semana: «Comparar en» cambia «Cada cliente», no esto.'));
});

// ══ LO QUE TRAE EL EXCEL ═════════════════════════════════════════════════════════
test('el dibujo no deja pasar nada de lo que trae el Excel: nombres y productos con < " & se escriben como texto', () => {
  const malo = '<img src=x onerror=alert(1)> "&\'';
  const prod = '<script>alert(2)</script>';
  const f = [];
  for (let w = 0; w < 4; w++) {
    f.push(R({ cliente: malo, clave: 'MALO', fecha: dia(w), cantidad: 30, precio: 4400, remito: 'm' + w }));
    f.push(R({ cliente: 'B', fecha: dia(w), cantidad: 30, precio: 4000, remito: 'b' + w }));
    f.push(R({ cliente: 'B', fecha: dia(w), producto: prod, cantidad: 30, precio: 4000, remito: 'p' + w }));
    f.push(R({ cliente: malo, clave: 'MALO', fecha: dia(w), producto: prod, cantidad: 30, precio: 3000, remito: 'q' + w }));
    f.push(R({ cliente: 'C', familia: 'PALTA', producto: prod, envase: 'CAJA 4 KG', cantidad: 5, precio: 9000, remito: 'c' + w }));
  }
  f.push(R({ cliente: malo + ' 2', clave: 'MALO2', cantidad: 5, precio: 0, total: 0, remito: 'x' }));
  for (const [opc, op] of [[{}, {}], [{}, { ver: 'semanas' }], [{ familia: 'DAMASCO' }, { ver: 'semanas' }], [{ momento: 'mes' }, {}]]) {
    for (const ancho of [360, 800, 1400]) {
      const { r } = correr(f, mercado([400, 400, 400, 400]), { seguidos: ['MALO', 'MALO2'], ...opc }, op, ancho);
      for (const txt of [r.svg, r.tabla]) {
        assert.ok(!txt.includes('<img') && !txt.includes('<script'), 'se coló una etiqueta a ' + ancho);
      }
      // Semana a semana sin una familia elegida no hay nombres ni productos: sólo frutas.
      if (op.ver !== 'semanas' || opc.familia) assert.ok(r.svg.includes('&lt;') && r.tabla.includes('&lt;'), 'lo raro está, escrito como texto');
      assert.ok(!/data-tip="[^"]*"[^ >/]/.test(r.svg.replace(/data-tip="[^"]*"/g, 'data-tip=""')));
      assert.ok(!/title="[^"]*"[^ >]/.test(r.tabla.replace(/title="[^"]*"/g, 'title=""')));
      // Notas, avisos, fichas y leyenda son texto (el panel los escapa): sin escapar dos veces.
      const sueltos = r.notas.concat(r.avisos, r.leyenda.map((l) => l.t), r.kpis.flatMap((k) => [k.t, k.v, k.s])).join('\n');
      assert.ok(!/&lt;|&amp;|&quot;|&#39;/.test(sueltos), 'escapado dos veces');
    }
  }
  const { r } = correr(f, mercado([400, 400, 400, 400]), { seguidos: ['MALO', 'MALO2'], familia: 'DAMASCO' }, { ver: 'semanas' }, 900);
  assert.ok(r.leyenda.some((l) => l.t.includes(prod)), 'el producto va tal cual en la leyenda (texto)');
  const c = correr(f, mercado([400, 400, 400, 400]), { seguidos: ['MALO', 'MALO2'] }, {}, 900).r;
  assert.ok(c.avisos.some((a) => a.includes(malo + ' 2 (todo sin precio todavía)')), 'el elegido de afuera, con su nombre tal cual');
});

// ══ EL ANCHO ═════════════════════════════════════════════════════════════════════
test('el ancho: de 320 a 1.800 px nada se sale ni se pisa, en las dos vistas, y la tabla deja lo esencial', () => {
  const LARGOS = ['MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM', 'DISTRIBUIDORA FRUTIHORTÍCOLA DEL GRAN BUENOS AIRES SOCIEDAD ANÓNIMA COMERCIAL',
    '<img src=x onerror=alert(1)> "&\' WWWWWWWWWWWWWWWWWWWW', 'COMEX FRUTICOLA S.A.'];
  const f = treinta();
  LARGOS.forEach((nombre, i) => {
    for (let w = 0; w < 3; w++) f.push(R({ cliente: nombre, clave: 'L' + i, producto: 'P' + i, fecha: dia(w), precio: 3400 + 400 * i, remito: 'l' + i + w }));
  });
  // Dos que llevan una caja que se vende a cinco veces la moda: el punto se pasa del dibujo y se
  // marca con una flecha. (Uno solo pagando el triple que los demás sería un precio raro: afuera.)
  for (let w = 0; w < 3; w++) {
    for (const c of ['CARO', 'CARO2']) f.push(R({ cliente: c, producto: 'CUBETAS', envase: 'CAJA 5 KG.', fecha: dia(w), precio: c === 'CARO' ? 10200 : 9800, remito: c + w }));
  }
  const { f: f2, mc: mc2 } = diezSemanas();
  const casos = [[f, mercado([400, 400, 400]), { seguidos: ['L0', 'L2'] }, {}], [f, mercado([400, 400, 400]), { seguidos: ['L0'], momento: 'mes' }, { cuantos: 'todos' }],
    [f2, mc2, {}, { ver: 'semanas' }], [f2, mc2, { familia: 'DAMASCO' }, { ver: 'semanas' }]];
  for (const ancho of [100, 320, 360, 480, 560, 720, 1000, 1400, 1800, 5000]) {
    for (const [filas, mc, opc, op] of casos) {
      const { r } = correr(filas, mc, opc, op, ancho);
      const W = Math.max(320, Math.min(1800, ancho));
      const donde = ancho + ' px ' + JSON.stringify(op);
      assert.match(r.svg, new RegExp('^<svg [^>]*width="' + W + '" height="' + r.alto + '"'), donde);
      const ts = textos(r.svg);
      for (const t of ts) {
        const w = A.anchoTexto(t.t, t.tam) * (t.peso === '700' ? 1.05 : 1);
        const izq = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
        assert.ok(izq >= -1 && izq + w <= W + 1, '«' + t.t + '» se sale a ' + donde + ' (' + izq.toFixed(0) + ' a ' + (izq + w).toFixed(0) + ')');
        assert.ok(t.y > 0 && t.y <= r.alto, '«' + t.t + '» se sale por arriba o por abajo a ' + donde);
      }
      for (const m of r.svg.matchAll(/ (?:x[12]?|cx)="(-?[\d.]+)"/g)) assert.ok(Number(m[1]) >= -2 && Number(m[1]) <= W + 2, 'una marca se sale: ' + m[0] + ' a ' + donde);
      // Los títulos de los ejes entran enteros (si no hay lugar, uno más corto; nunca con «…»).
      for (const t of ts.filter((x) => /^(% de la moda|Semana)/.test(x.t))) assert.ok(!t.t.endsWith('…'), 'el título se corta a ' + donde + ': ' + t.t);
      // Arriba de las filas: encabezados y el nombre de la línea del 100 no se pisan.
      const caja = (t) => { const w = A.anchoTexto(t.t, t.tam) * 1.12; const i = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x; return [i, i + w]; };
      const arriba = ts.filter((t) => t.y < 40);
      for (let i = 0; i < arriba.length; i++) {
        for (let j = i + 1; j < arriba.length; j++) {
          if (Math.abs(arriba[i].y - arriba[j].y) > 8) continue;
          const [a0, a1] = caja(arriba[i]), [b0, b1] = caja(arriba[j]);
          assert.ok(a1 <= b0 || b1 <= a0, '«' + arriba[i].t + '» pisa a «' + arriba[j].t + '» a ' + donde);
        }
      }
      if (op.ver !== 'semanas') {
        assert.ok(arriba.some((t) => /^Moda/.test(t.t)), 'la línea del 100 tiene nombre a ' + donde);
        // Los nombres de los clientes terminan antes de que empiece el dibujo.
        const x0 = Math.min(...[...r.svg.matchAll(/<line x1="([\d.]+)" x2="[\d.]+" y1="[\d.]+" y2="[\d.]+" stroke="#c2c2c2"\/>/g)].map((m) => Number(m[1])));
        for (const t of ts.filter((z) => z.ancla === 'end' && z.y > 40 && z.x < x0)) assert.ok(t.x <= x0, 'un nombre pisa el dibujo: ' + t.t);
      }
      // La tabla: los anchos de las columnas suman 100% y cada fila tiene una celda por columna.
      cerca([...r.tabla.matchAll(/<col style="width:([\d.]+)%"/g)].reduce((a, m) => a + Number(m[1]), 0), 100, 0.05);
      const n = columnas(r.tabla).length;
      for (const fila of r.tabla.split('<tbody>')[1].split('</tbody>')[0].split('</tr>').slice(0, -1)) assert.equal((fila.match(/<td /g) || []).length, n, donde);
    }
  }
  // Los nombres larguísimos se cortan con «…» y se leen enteros en el globito (elegidos: entran seguro).
  const { r } = correr(f, mercado([400, 400, 400]), { seguidos: ['L0', 'L1', 'L2', 'L3'] }, {}, 360);
  for (const [i, nombre] of LARGOS.entries()) {
    const t = textos(r.svg).find((x) => x.ancla === 'end' && x.t.length > 1 && nombre.startsWith(x.t.replace(/…$/, '')));
    assert.ok(t, 'está el nombre de ' + nombre);
    if (A.anchoTexto(nombre, 10.5) > 84) assert.ok(t.t.endsWith('…'), 'se corta con «…»: ' + t.t);
    assert.ok(tipDe(r.svg, 'L' + i).startsWith(nombre + '\n'), 'entero en el globito');
  }
  // El que paga el triple: el punto queda en el borde, con su flecha.
  assert.ok(textos(correr(f, mercado([400, 400, 400]), {}, { cuantos: 'todos' }, 1000).r.svg).some((t) => t.t === '▶'));
  // La tabla, según el ancho.
  const tabla = (ancho) => correr(f, mercado([400, 400, 400]), {}, {}, ancho).r.tabla;
  assert.deepEqual(columnas(tabla(360)), ['#', 'Cliente', 'Contra el resto', 'De más / de menos', 'Confianza']);
  assert.deepEqual(columnas(tabla(720)), ['#', 'Cliente', 'Contra el resto', 'Pagó (% de la moda)', 'De más / de menos', 'Debajo del más barato', 'Confianza']);
  assert.deepEqual(columnas(tabla(1400)), ['#', 'Cliente', 'Contra el resto', 'Margen ' + NIVEL, 'Pagó (% de la moda)', 'El resto (% de la moda)',
    'De más / de menos', 'Base comparable', 'Debajo del más barato', 'Confianza']);
  assert.ok(tabla(360).includes('>Con' + G + 'fian' + G + 'za<'), '«Confianza» se puede partir');
  // A 360 la plata va corta y la confianza en una palabra (entera en el globito).
  assert.match(tabla(360), /<td style="text-align:left;white-space:normal;overflow-wrap:anywhere" title="(Firme|Puede ser casualidad|Poca base|Provisorio: falta precio)">(Firme|Dudoso|Poca base|Provisorio)<\/td>/);
});

// ══ MÁS CUENTAS A MANO (las del revisor) ═════════════════════════════════════════
// El Mercado Central como lo guarda el lector: null donde no hay dato (no 0).
const MCN = (o) => Object.assign({ fecha: '2026-10-06', especie: 'DAMASCO', variedad: 'OUARDY', procedencia: null, envase: null, kg: null,
  calidad: null, tamano: null, grado: null, max_bulto: null, mo_bulto: null, min_bulto: null, max_kg: null, mo_kg: 400, min_kg: null, promedio: null }, o);
const mercadoN = (modas, o = {}) => modas.flatMap((mo, i) => [0, 1, 2].map((dd) => MCN({ fecha: dia(i, dd), mo_kg: mo, ...o })));

test('a mano: el color va por «contra el resto», no por la moda; y el punto es lo comparado, no todo lo suyo', () => {
  // Moda 400 el kilo, cajas de 10 kg. A paga 3.800 (95% de la moda), B y C 3.400 (85%).
  //   A: el resto (B y C) cobró 3.400 → rayita en 85; contra el resto 3.800 ÷ 3.400 = 111,76;
  //      de más: 10 × (3.800 − 3.400) = 4.000. Paga MENOS que la moda y MÁS que el resto: verde azulado.
  //   B: el resto (A y C) cobró 3.600 → rayita en 90; 3.400 ÷ 3.600 = 94,44; de menos: 2.000. Rojo.
  //   La cartera: 106.000 ÷ (300 kg × 400) = 88,33% de la moda. Debajo del mínimo (350): B y C, 200 de 300 kg.
  const f = [R({ cliente: 'A', precio: 3800 }), R({ cliente: 'B', precio: 3400 }), R({ cliente: 'C', precio: 3400 })];
  const { d, r } = correr(f, mercado([400]));
  cerca(por(d, 'A').dot, 95); cerca(por(d, 'A').tick, 85); cerca(por(d, 'A').indice, 3800 / 3400 * 100); cerca(por(d, 'A').brecha, 4000);
  cerca(por(d, 'B').dot, 85); cerca(por(d, 'B').tick, 90); cerca(por(d, 'B').indice, 3400 / 3600 * 100); cerca(por(d, 'B').brecha, -2000);
  cerca(d.cartera.nivel, 106000 / 120000 * 100);
  cerca(d.cartera.pctDebajo, 2 / 3);
  assert.equal(puntoDe(r.svg, 'A').stroke, A.COLOR.mas, 'A está debajo de la moda pero paga más que el resto');
  assert.ok(puntoDe(r.svg, 'A').x < x100(r.svg));
  assert.equal(puntoDe(r.svg, 'B').stroke, A.COLOR.menos);
  // A además lleva 10 cajas de un producto que nadie más lleva, a 6.000 (150% de la moda): no tiene
  // con quién compararse, así que no mueve el punto (95) ni el número; sí su nivel contra el mercado.
  const g = f.concat([R({ cliente: 'A', producto: 'SOLO EL', precio: 6000, remito: 'solo' })]);
  const { d: dg, r: rg } = correr(g, mercado([400]));
  cerca(por(dg, 'A').dot, 95);
  cerca(por(dg, 'A').indice, por(dg, 'A').dot / por(dg, 'A').tick * 100);
  cerca(por(dg, 'A').nivel, (38000 + 60000) / 80000 * 100);
  assert.equal(filaDe(rg.tabla, 'A')[4], '95%');
});

test('a mano: el mismo producto en otro envase es otra cosa (la caja de 5 kg se compara con la de 5 kg)', () => {
  // OUARDY en caja de 5 kg a 2.500 (500 el kilo) y en caja de 10 kg a 4.000 (400 el kilo); moda 400.
  // A lleva sólo la de 5; B sólo la de 10; C y D las dos. Todos pagan lo mismo por lo mismo: 100.
  //   A: 25.000 ÷ (50 kg × 400) = 125% de la moda; el resto, por la caja de 5, también 125%.
  //   C: (25.000 + 40.000) ÷ (150 kg × 400) = 108,33%. La cartera: 195.000 ÷ 180.000 = 108,33%.
  // Sin el envase, A daría 25.000 ÷ (20.000 × 170.000 / 160.000) = 117,6: «pagaría más» sin pagar más.
  const E5 = { producto: 'OUARDY', envase: 'CAJA 5 KG' }, E10 = { producto: 'OUARDY', envase: 'CAJA 10 KG' };
  const f = [R({ cliente: 'A', ...E5, precio: 2500 }), R({ cliente: 'B', ...E10 }),
    R({ cliente: 'C', ...E5, precio: 2500, remito: 'c1' }), R({ cliente: 'C', ...E10, remito: 'c2' }),
    R({ cliente: 'D', ...E5, precio: 2500, remito: 'd1' }), R({ cliente: 'D', ...E10, remito: 'd2' })];
  const { d } = correr(f, mercado([400]));
  for (const c of ['A', 'B', 'C', 'D']) cerca(por(d, c).indice, 100);
  cerca(por(d, 'A').dot, 125); cerca(por(d, 'A').tick, 125);
  cerca(por(d, 'C').dot, 65000 / 60000 * 100);
  cerca(d.cartera.nivel, 195000 / 180000 * 100);
});

test('a mano: 20 bultos justos no es poca base y la mitad justa sin precio no es provisorio (como en la base)', () => {
  // A: 8 + 6 + 6 = 20 cajas a 4.400 en tres semanas y 20 más sin precio (la mitad justa).
  // B: 10 cajas por semana a 4.000. Contra el resto: A 110 (de más 20 × 400 = 8.000), B 90,9 (−12.000).
  const f = [];
  [8, 6, 6].forEach((q, w) => {
    f.push(R({ cliente: 'A', fecha: dia(w), cantidad: q, precio: 4400, remito: 'a' + w }));
    f.push(R({ cliente: 'B', fecha: dia(w), precio: 4000, remito: 'b' + w }));
  });
  f.push(R({ cliente: 'A', fecha: dia(0), cantidad: 20, precio: 0, total: 0, remito: 'consig' }));
  const { ctx, d, r } = correr(f, mercado([400, 400, 400]));
  const a = por(d, 'A');
  cerca(a.indice, 110); cerca(a.brecha, 8000); cerca(por(d, 'B').brecha, -12000);
  assert.equal(a.qComp, 20);
  assert.equal(a.cobPrecio, 0.5);
  assert.equal(a.pocaBase, false, '20 bultos justos alcanzan');
  assert.equal(a.provisorio, false, 'la mitad justa sin precio no es «más de la mitad»');
  assert.equal(a.solido, true);
  assert.equal(puntoDe(r.svg, 'A').hueco, false);
  const b = A.comparables(ctx, 'semana').get('A');
  assert.deepEqual([a.pocaBase, a.provisorio, a.solido], [b.pocaBase, b.provisorio, b.solido]);
});

test('el Mercado Central con null donde no hay dato (como lo guarda el lector): no rompe nada y lo que falta no cuenta', () => {
  // Damasco sin mínimo publicado (min_kg null); durazno con mínimo 350. A vende damasco a 340 el
  // kilo y durazno a 300; B, los dos a 400. Debajo de lo más barato: sólo se mide el durazno
  // (200 kg) y ahí A vendió 100 kg debajo: 50%. El damasco de A a 340 no cuenta: no hay mínimo.
  const f = [R({ cliente: 'A', precio: 3400 }), R({ cliente: 'B' }),
    R({ cliente: 'A', familia: 'DURAZNO', producto: 'P', precio: 3000, remito: 'x' }), R({ cliente: 'B', familia: 'DURAZNO', producto: 'P', remito: 'y' })];
  const basura = [null, MCN({ fecha: null }), MCN({ especie: null }), MCN({ mo_kg: null }), MCN({ variedad: null, kg: null }), {}];
  const mc = mercadoN([400]).concat(mercadoN([400], { especie: 'DURAZNO', min_kg: 350 }), basura);
  const { d, r } = correr(f, mc);
  assert.equal(M.referenciasMcba(mc).get('DAMASCO|' + sem(0)).piso, null);
  assert.equal(M.referenciasMcba(mc).get('DAMASCO|' + sem(0)).moda, 400);
  assert.equal(d.cartera.kg, 400);
  assert.equal(d.cartera.kgPiso, 200);
  assert.equal(d.cartera.kgDebajo, 100);
  assert.equal(por(d, 'A').pctDebajo, 1);
  assert.equal(r.kpis[3].v, '50%');
  assert.equal(r.kpis[3].s, 'de los kilos se vendieron por debajo del precio más bajo de esa fruta en el Mercado Central esa semana (medido sobre el 50% de los kilos: el resto es de frutas sin mínimo publicado)');
  // Con mínimo en todo, la ficha no lleva la aclaración.
  assert.ok(!/medido sobre/.test(correr(TRES, mercado([400])).r.kpis[3].s));
  // Sin ningún mínimo: no se inventa un porcentaje.
  const sinMin = correr(TRES, mercadoN([400]));
  assert.equal(sinMin.r.kpis[3].v, '—');
  assert.equal(sinMin.r.kpis[3].s, 'el Mercado Central no trajo el mínimo de esas frutas');
  assert.ok(sinMin.r.svg.startsWith('<svg'));
  // Y sin nada puesto al lado del mercado, la ficha dice eso (no que faltó el mínimo).
  const otra = correr(TRES, mercadoN([null, 400]));
  assert.equal(otra.r.kpis[3].s, 'no hay nada puesto al lado del mercado');
  // La vista semanal y la tabla, con los null, también.
  const s = correr(f, mc, {}, { ver: 'semanas' });
  assert.ok(s.r.svg.startsWith('<svg') && s.r.tabla.startsWith('<table'));
});

test('principio contra final: hacen falta 8 semanas con dato, y un cambio del mercado en una semana SIN ventas también lo corta', () => {
  // Damasco a 90% de la moda (3.600 la caja de 10 kg, moda 400) en semanas 0 a 5: seis semanas, no se compara.
  const seis = [];
  for (let w = 0; w < 6; w++) for (const c of ['A', 'B']) seis.push(R({ cliente: c, fecha: dia(w), cantidad: 15, precio: 3600, remito: c + w }));
  const r6 = correr(seis, mercado(Array(6).fill(400)), {}, { ver: 'semanas' });
  assert.equal(r6.d.series[0].nSemanas, 6);
  assert.equal(r6.d.series[0].primeras, null);
  assert.ok(!r6.r.notas.some((n) => n.startsWith('**DAMASCO:**')));
  // Ocho semanas: sí (90% y 90%).
  const ocho = [];
  for (let w = 0; w < 8; w++) for (const c of ['A', 'B']) ocho.push(R({ cliente: c, fecha: dia(w), cantidad: 15, precio: 3600, remito: c + w }));
  assert.ok(correr(ocho, mercado(Array(8).fill(400)), {}, { ver: 'semanas' }).r.notas.includes('**DAMASCO:** 90% de la moda en las primeras 4 semanas con dato y 90% en las últimas 4.'));
  // Diez semanas, pero la cartera no vende damasco la semana 5, que es justo cuando entra el
  // CASTEL BRI a 1.000 y se queda: de la 5 en adelante lo del medio es 700. La semana 6 ya no
  // cambia contra la 5, así que en las semanas CON ventas no hay ningún salto; pero el final
  // queda medido contra otro mercado (3.600 ÷ 7.000 = 51%) y no se puede poner al lado del principio.
  const f = [], mc = mercado(Array(10).fill(400));
  for (let w = 0; w < 10; w++) {
    if (w === 5) continue;
    for (const c of ['A', 'B']) f.push(R({ cliente: c, fecha: dia(w), cantidad: 15, precio: 3600, remito: c + w }));
  }
  for (let w = 5; w < 10; w++) for (let dd = 0; dd < 5; dd++) mc.push(MC({ fecha: dia(w, dd), variedad: 'CASTEL BRI', kg: 5, mo_kg: 1000, min_kg: 900 }));
  const { d, r } = correr(f, mc, {}, { ver: 'semanas' });
  const dam = d.series[0];
  assert.equal(dam.nSemanas, 9);
  assert.ok(!dam.puntos.some((p) => p && p.salto), 'en las semanas con ventas no hay salto');
  cerca(dam.puntos[9].indice, 3600 / 10 / 700 * 100);
  assert.equal(dam.primeras, null);
  assert.ok(!r.notas.some((n) => n.startsWith('**DAMASCO:**')));
});

test('las ayudas que se dicen sólo cuando son ciertas: la fruta más barata, los huecos, la tabla angosta, los elegidos', () => {
  // La fruta que la cartera vende más barata contra la moda: se nombra sólo si está DEBAJO de la moda.
  const dos = (pDam, pDur) => [R({ cliente: 'A', precio: pDam }), R({ cliente: 'B', precio: pDam }),
    R({ cliente: 'A', familia: 'DURAZNO', producto: 'P', precio: pDur, remito: 'x' }), R({ cliente: 'B', familia: 'DURAZNO', producto: 'P', precio: pDur, remito: 'y' })];
  const mc2 = mercado([400]).concat(mercado([400], { especie: 'DURAZNO' }));
  const NOTA = /^\*\*La fruta que la cartera vende más barata contra la moda\*\* es /;
  assert.ok(correr(dos(3600, 4800), mc2).r.notas.includes('**La fruta que la cartera vende más barata contra la moda** es DAMASCO (90%): ahí vende así toda la cartera, así que es tema de esa fruta (variedad, tamaño, calidad o canal), no de un cliente.'));
  assert.ok(!correr(dos(4400, 4800), mc2).r.notas.some((n) => NOTA.test(n)), 'las dos arriba de la moda: no hay nada que revisar');
  // «Más de la mitad de los puntos son huecos» habla de los puntos del GRÁFICO. 13 grandes que
  // pagan 70% o 130% del resto (firmes) y 21 chicos (2 cajas: poca base) contra MERCADO, que lleva
  // de todo: de los 35 medidos, 21 huecos; de los 25 del gráfico, 11.
  const f = [];
  for (let i = 0; i < 34; i++) {
    const c = 'C' + String(i).padStart(2, '0'), grande = i < 13;
    for (let w = 0; w < 3; w++) {
      f.push(R({ cliente: c, producto: 'P' + i, fecha: dia(w), cantidad: grande ? 30 : 2, precio: grande ? (i % 2 ? 5200 : 2800) : 4000 + 10 * i, remito: c + w }));
      f.push(R({ cliente: 'MERCADO', producto: 'P' + i, fecha: dia(w), cantidad: 30, precio: 4000, remito: 'M' + i + w }));
    }
  }
  const HUECOS = /^Más de la mitad de los puntos son \*\*huecos\*\*/;
  const g = correr(f, mercado([400, 400, 400]));
  assert.equal(g.d.medidos.filter((m) => !m.solido).length, 21);
  assert.equal(g.d.mostrados.filter((m) => !m.solido).length, 11);
  assert.ok(!g.r.avisos.some((a) => HUECOS.test(a)), '11 de 25 en el gráfico no es más de la mitad');
  const todos = correr(f, mercado([400, 400, 400]), {}, { cuantos: 'todos' });
  assert.ok(todos.r.avisos.includes('Más de la mitad de los puntos son **huecos** (poca base, mucho sin precio todavía, o una diferencia que puede ser casualidad). Con más fechas, o con «el mismo mes» (ahí la plata es estimada), la comparación se afirma.'));
  // Comparando ya por mes, no se le sugiere el mes.
  const mes = correr(f, mercado([400, 400, 400]), { momento: 'mes' }, { cuantos: 'todos' });
  const am = mes.r.avisos.find((a) => HUECOS.test(a));
  assert.ok(!am || !/el mismo mes/.test(am), am);
  // La tabla angosta no lleva pie: ninguna de sus columnas tiene un número de la cartera entera.
  assert.ok(!correr(TRES, mercado([400]), {}, {}, 360).r.tabla.includes('<tfoot>'));
  assert.match(correr(TRES, mercado([400]), {}, {}, 720).r.tabla, /<tfoot><tr>.*Toda la cartera.*100%/);
  // Con «sólo los elegidos» y ningún elegido con remitos: se dice eso, no un motivo falso.
  const nadie = correr(TRES, mercado([400]), { base: 'elegidos', seguidos: ['Z'] });
  assert.equal(nadie.r.vacio.titulo, 'No hay clientes elegidos para comparar');
  assert.equal(nadie.r.kpis[0].v, '0');
  assert.equal(nadie.r.kpis[0].s, '3 no elegidos, sin medir');
  assert.deepEqual(nadie.d.afuera, []);
  // Con «sólo los elegidos» y lo de los elegidos todo sin precio: se habla de ellos, no de todo.
  const sinP = TRES.map((x) => (x.cliente === 'C' ? x : { ...x, precio: 0, total: 0 }));
  const el = correr(sinP, mercado([400]), { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.match(el.r.vacio.texto, /^Todo lo de los clientes elegidos está sin precio todavía/);
});

test('la flecha del borde va también cuando lo que se sale es la rayita y no el punto', () => {
  // La caja de cubetas (5 kg): B y C pagan 10.000 (500% de la moda) y A 6.000 (300%). A queda
  // adentro del dibujo, pero su rayita (lo que cobró el resto: 500%) se pasa: va la flecha en SU fila.
  const f = [R({ cliente: 'A', producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 6000 }),
    R({ cliente: 'B', producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 10000 }), R({ cliente: 'C', producto: 'CUBETAS', envase: 'CAJA 5 KG.', precio: 10000 })];
  const { d, r } = correr(f, mercado([400]));
  cerca(por(d, 'A').dot, 300); cerca(por(d, 'A').tick, 500);
  const [lo, hi] = r.datos.escala;
  assert.ok(por(d, 'A').dot <= hi && por(d, 'A').tick > hi && lo < 300);
  const y = puntoDe(r.svg, 'A').y;
  assert.ok(textos(r.svg).some((t) => t.t === '▶' && Math.abs(t.y - (y + 3)) < 0.2), 'la flecha en la fila de A');
});

// ══ LA HERRAMIENTA EN EL CATÁLOGO ════════════════════════════════════════════════
test('la herramienta: lo que el panel necesita para armarla, sus valores por defecto y de punta a punta', async () => {
  assert.equal(MCBA.id, 'mcba');
  assert.equal(MCBA.grupo, 'mercado');
  assert.equal(MCBA.orden, 15);
  assert.equal('pendiente' in MCBA, false);
  assert.deepEqual(MCBA.usa, ['momento', 'base']);
  assert.deepEqual(MCBA.necesita, ['mcba', 'kg']);
  assert.equal(MCBA.avisaMomento, true);
  const c = Object.fromEntries(MCBA.controles.map((x) => [x.id, x]));
  assert.deepEqual(c.ver.opciones.map((o) => o.v), ['clientes', 'semanas']);
  assert.deepEqual(c.cuantos.opciones.map((o) => o.v), ['25', 'todos']);
  assert.deepEqual(Object.fromEntries(MCBA.controles.map((x) => [x.id, x.def])), OP());
  const CAT = await catalogo();
  assert.equal(CAT.herramienta('mcba'), MCBA);
  assert.deepEqual(CAT.opcionesDe(MCBA, { ver: '<script>', cuantos: '7' }), OP());
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'mcba');
  assert.equal(h.pendiente, false);
  assert.ok(h.comoSeLee.length >= 8);
  // De punta a punta, como la corre la ruta (con las fuentes que pidió).
  const r = CAT.correrHerramienta('mcba', variados(), { ver: 'clientes' }, { ancho: 700, fuentes: { mcba: mercado(MODAS5), kg: new Map() } });
  assert.match(r.svg, /^<svg /);
  assert.equal(r.kpis.length, 4);
  const s = CAT.correrHerramienta('mcba', variados(), { ver: 'semanas' }, { ancho: 700, fuentes: { mcba: mercado(MODAS5) } });
  assert.equal(s.op.ver, 'semanas');
  assert.match(s.svg, /La cartera contra el Mercado Central, semana a semana/);
});

test('comparar por mes o por período: el aviso del catálogo no va (no es cierto acá) y la herramienta dice el suyo', async () => {
  const CAT = await catalogo();
  for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
    const r = CAT.correrHerramienta('mcba', variados(), { momento }, { ancho: 900, fuentes: { mcba: mercado(MODAS5) } });
    for (const txt of Object.values(CAT.AVISO_MOMENTO)) assert.ok(!r.avisos.includes(txt), momento);
    assert.equal(r.avisos.filter((a) => /^Comparando \*\*/.test(a)).length, momento === 'mes' || momento === 'periodo' ? 1 : 0, momento);
  }
});

test('sin jerga en pantalla y sin «90%»: ni en el catálogo, ni en el dibujo, ni en la tabla, ni en los textos', async () => {
  const JERGA = /Paasche|Laspeyres|regresi[oó]n|percentil|bootstrap|\bceldas?\b|outlier|\bIC\b|leave-one-out|benchmark|matching|\bmatch\b|IMr|mediana/i;
  const NOVENTA = /margen[^\n·:]{0,30}\b90\b|9 de cada 10/i;
  const mirar = (txt, donde) => {
    assert.ok(!JERGA.test(txt), 'jerga en ' + donde + ': «' + (txt.match(JERGA) || [])[0] + '»');
    assert.ok(!NOVENTA.test(txt), '«90» en el margen, en ' + donde);
  };
  const CAT = await catalogo();
  const h = CAT.catalogo().herramientas.find((x) => x.id === 'mcba');
  mirar([h.titulo, h.corto, h.pregunta, h.origen, ...h.comoSeLee, ...h.controles.flatMap((x) => [x.t, ...x.opciones.map((o) => o.t)])].join('\n'), 'el catálogo');
  const { f, mc } = diezSemanas();
  const datos = variados().concat(f, [R({ cliente: 'S', familia: 'PALTA', producto: 'H', envase: 'CAJA 4 KG' }),
    R({ cliente: 'J', familia: 'MELON', producto: 'R', envase: 'JAULA' }), R({ cliente: 'CONSIG', cantidad: 50, precio: 0, total: 0 })]);
  const merc = mercado(MODAS5).concat(mc);
  for (const ver of ['clientes', 'semanas']) {
    for (const momento of ['dia', 'semana', 'mes', 'periodo']) {
      for (const base of ['todos', 'elegidos']) {
        for (const ancho of [360, 1400]) {
          const r = CAT.correrHerramienta('mcba', datos, { ver, momento, base, seguidos: ['A', 'B', 'S'] }, { ancho, fuentes: { mcba: merc } });
          mirar([visibles(r.svg), visibles(r.tabla), ...r.notas, ...r.avisos, ...r.kpis.flatMap((k) => [k.t, k.v, k.s]),
            ...r.leyenda.map((l) => l.t), r.vacio ? r.vacio.titulo + '\n' + r.vacio.texto : ''].join('\n'), ver + '/' + momento + '/' + base + '/' + ancho);
        }
      }
    }
  }
});

test('analizar es pura y repetible, sin reloj ni azar, y rápida con una temporada entera', () => {
  const ctx = ctxDe(variados(), mercado(MODAS5));
  const filas0 = JSON.stringify(ctx.filas);
  const d1 = MCBA.analizar(ctx, OP());
  const d2 = MCBA.analizar(ctx, OP());
  assert.deepEqual(d1, d2);
  assert.equal(JSON.stringify(ctx.filas), filas0);
  assert.equal(JSON.stringify(MCBA.dibujar(d1, { ancho: 900 })), JSON.stringify(MCBA.dibujar(d2, { ancho: 900 })));
  const src = fs.readFileSync(path.join(RAIZ, 'src/servicios/sg_precios_h_mcba.js'), 'utf8');
  assert.ok(!/Date\.now|Math\.random|new Date\(\s*\)/.test(src));
  // Los renglones del pie se parten con la pieza de la base, no con una copia propia.
  assert.ok(!/function renglones\b/.test(src) && /\brenglones\b[^;]*\} from '\.\/sg_precios_analisis\.js'/s.test(src));
  // Una temporada: 48 clientes, 24 semanas, 6 frutas, unos 14.000 renglones, y el mercado de todas.
  let s = 7;
  const azar = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const FR = ['DAMASCO', 'DURAZNO', 'CIRUELA', 'UVA', 'PALTA', 'MELON'];
  const filas = [], mc = [];
  for (let w = 0; w < 24; w++) {
    FR.forEach((fr) => { for (let dd = 0; dd < 5; dd++) for (const v of ['V1', 'V2', 'V3']) mc.push(MC({ fecha: dia(w, dd), especie: fr, variedad: v, mo_kg: 300 + 100 * azar() })); });
    for (let c = 0; c < 48; c++) {
      for (let k = 0; k < 12; k++) {
        const fr = FR[(c + k) % 6];
        filas.push(R({ cliente: 'C' + c, familia: fr, producto: 'P' + (k % 3), fecha: dia(w, k % 6), cantidad: 1 + Math.floor(40 * azar()),
          precio: azar() < 0.4 ? 0 : Math.round(3500 + 1000 * azar()), remito: w + '-' + c + '-' + k }));
      }
    }
  }
  assert.ok(filas.length >= 13800);
  const t0 = performance.now();
  const ctxG = ctxDe(filas, mc);
  const r = MCBA.dibujar(MCBA.analizar(ctxG, OP()), { ancho: 1400 });
  const ms = performance.now() - t0;
  assert.ok(r.svg && r.tabla);
  assert.ok(ms < 1000, 'tardó ' + ms.toFixed(0) + ' ms');
});

// ══ CON CLUSTERS (V1166) ════════════════════════════════════════════════════════════
// Pablo, 12/12/2026: «agrupar los clientes en distintos clusters... comparar clientes dentro de un
// cluster o comparar clusters entre sí».
// A paga 4.800 la caja de 10 kg, B 4.000, C 3.200 y D 4.000 (10 cajas cada uno, la semana del
// 5/10); la moda del Mercado Central es 400 el kilo (4.000 la caja). «Uno» = {A, B} y «Dos» = {B, C}:
// comparten B. D, «Sin cluster».
const CUATRO_MC = [R({ cliente: 'A', precio: 4800 }), R({ cliente: 'B', precio: 4000 }), R({ cliente: 'C', precio: 3200 }), R({ cliente: 'D', precio: 4000 })];
const UNO_DOS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];

test('con clusters: el punto es lo de sus clientes y la rayita gris lo que cobraron los clientes de afuera del cluster; ninguno contra sí mismo y cada renglón una vez', () => {
  // Uno: sus clientes pagaron 48.000 + 40.000 = 88.000 por 200 kg = 110% de la moda (80.000).
  //   Los de afuera (C y D): 72.000 por 200 kg = 90% de la moda. Contra el resto: 110 ÷ 90 = 122,2;
  //   de más: 88.000 − 80.000 × 0,9 = $ 16.000. Los demás son 2 clientes: B no es «otro» de Uno.
  // Dos: 72.000 → 90%; afuera (A y D) 88.000 → 110%. 81,8; $ 16.000 de menos.
  // Sin cluster (D): 100%; afuera A, B y C: 120.000 por 300 kg = 100%. 100, contra 3 clientes.
  // La cartera cuenta a B UNA vez: 160.000 por 400 kg = 100% de la moda (no 200.000 por 500).
  const { d, r } = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS });
  assert.deepEqual(d.medidos.map((m) => m.clave), ['cl:1', 'cl:sin', 'cl:2']);
  const uno = por(d, 'cl:1'), dos = por(d, 'cl:2'), sin = por(d, 'cl:sin');
  cerca(uno.dot, 110); cerca(uno.tick, 90); cerca(uno.indice, 110 / 90 * 100); cerca(uno.brecha, 16000);
  cerca(dos.dot, 90); cerca(dos.tick, 110); cerca(dos.indice, 90 / 110 * 100); cerca(dos.brecha, -16000);
  cerca(sin.indice, 100);
  assert.deepEqual([uno, dos, sin].map((m) => m.celdas[0].nOtros), [2, 2, 3]);
  assert.equal(uno.nClientes, 2);
  cerca(d.cartera.P, 160000); cerca(d.cartera.V, 160000); cerca(d.cartera.nivel, 100);
  assert.equal(d.compartidos, 1);
  // El dibujo: el punto de Uno a la derecha de su rayita, el de Dos a la izquierda.
  const pU = puntoDe(r.svg, 'cl:1'), pD = puntoDe(r.svg, 'cl:2');
  // (Una sola semana: van huecos, con el color en el borde.)
  assert.ok(rayitaEn(r.svg, pU.y) < pU.x && pU.stroke === A.COLOR.mas);
  assert.ok(rayitaEn(r.svg, pD.y) > pD.x && pD.stroke === A.COLOR.menos);
  const tip = tipDe(r.svg, 'cl:1');
  assert.ok(tip.startsWith('Uno\nCluster de 2 clientes con remitos'));
  assert.ok(tip.includes('Contra el Mercado Central: sus clientes pagaron el 110% de la moda; los clientes de afuera del cluster, por lo mismo, el 90%'));
  assert.ok(r.leyenda.some((l) => l.t === 'Rayita gris: lo que cobraron los clientes de afuera del cluster por lo mismo'));
  assert.ok(r.notas.includes('**Con clusters, el resto de cada uno son los clientes de afuera del cluster.** 1 cliente está en más de un cluster: cuenta en lo de cada uno de sus clusters y nunca en el resto de ellos, así que esos clusters se parecen más entre sí.'));
  assert.match(r.svg, /Contra el Mercado Central: 3 clusters/);
  assert.equal(r.kpis[1].t, 'Clusters medidos');
  assert.deepEqual(columnas(r.tabla).slice(0, 2), ['#', 'Cluster']);
  // Contra «sólo los elegidos» (Uno y Dos): los demás de Uno son sólo C (80%) → 137,5; los de Dos,
  // sólo A (120%) → 75. D no entra en la cartera: 120.000 por 300 kg.
  const e = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', '2'] });
  assert.deepEqual(e.d.medidos.map((m) => m.clave).sort(), ['cl:1', 'cl:2']);
  cerca(por(e.d, 'cl:1').indice, 110 / 80 * 100);
  cerca(por(e.d, 'cl:2').indice, 90 / 120 * 100);
  cerca(e.d.cartera.P, 120000);
  // V1168: «Sin cluster», que no se eligió, no entra (no hay «no elegidos» que contar), pero se sacó
  // arriba: se avisa que la cartera y el resto de cada uno son los de los elegidos. Sin el viejo final
  // «El otro cluster no se compara»: lo sacado no está.
  assert.ok(e.r.avisos.includes('Se mira **sólo a los clusters elegidos**: la cartera son sus clientes, y cada cluster se compara contra los clientes de los otros clusters elegidos.'), e.r.avisos.join(' | '));
  assert.ok(!e.r.avisos.some((a) => /no se compara/.test(a)), e.r.avisos.join(' | '));
  assert.equal(e.d.noElegidos, 0);
  assert.equal(e.d.sacados, 1);
  // Nada se sale, de 320 a 1.800.
  for (const ancho of [320, 360, 720, 1400, 1800]) {
    const { r: rr } = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS }, {}, ancho);
    for (const t of textos(rr.svg)) {
      const w = A.anchoTexto(t.t, t.tam) * (t.peso === '700' ? 1.05 : 1);
      const izq = t.ancla === 'end' ? t.x - w : t.ancla === 'middle' ? t.x - w / 2 : t.x;
      assert.ok(izq >= -1 && izq + w <= ancho + 1, '«' + t.t + '» se sale a ' + ancho);
    }
  }
});

test('con clusters, el margen de error lleva el piso de la casualidad de los clientes', () => {
  // Uno = {A, B}: A y B se turnan, una semana A paga 4.400 y B 3.600, la otra al revés. El cluster
  // paga siempre 4.000 (lo mismo que C y D): por cluster no se mueve nada, pero sus clientes sí.
  // El margen de Uno se mide con la casualidad MAYOR entre la de los clusters y la de los clientes.
  const f = [], modas = [];
  for (let w = 0; w < 6; w++) {
    modas.push(400);
    const [pa, pb] = w % 2 ? [3600, 4400] : [4400, 3600];
    for (const [c, p] of [['A', pa], ['B', pb], ['C', 4000], ['D', 4100]]) f.push(R({ cliente: c, fecha: dia(w), precio: p, remito: c + w }));
  }
  const cl = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }];
  const { d } = correr(f, mercado(modas), { unidad: 'clusters', clusters: cl });
  const dCli = correr(f, mercado(modas)).d;
  const dU = A.dispersion(d.medidos.map((m) => m.celdas));
  const dC = A.dispersion(dCli.medidos.map((m) => m.celdas));
  assert.ok(dC.ventanas > dU.ventanas * 2, 'los clientes se mueven más que los clusters');
  const uno = por(d, 'cl:1');
  const conPiso = A.margenIndice(uno.celdas, { semilla: A.hashTexto('cl:1'), sigma: A.pisoDeClientes(dU, dC) });
  const sinPiso = A.margenIndice(uno.celdas, { semilla: A.hashTexto('cl:1'), sigma: dU });
  cerca(uno.ic.lo, conPiso.lo); cerca(uno.ic.hi, conPiso.hi);
  assert.ok(uno.ic.hi - uno.ic.lo > (sinPiso.hi - sinPiso.lo) + 1, 'con el piso, el margen es más ancho');
});

test('con «Sólo los del cluster X»: la cartera son sus clientes y cada uno va contra los otros del cluster', () => {
  // Uno = {A, B}: A 4.800 contra B 4.000 → 120; B 4.000 contra 4.800 → 83,3. C y D no cuentan.
  const { d, r } = correr(CUATRO_MC, mercado([400]), { base: 'c:1', clusters: UNO_DOS });
  assert.deepEqual(d.medidos.map((m) => m.clave), ['A', 'B']);
  cerca(por(d, 'A').indice, 120);
  cerca(por(d, 'B').indice, 4000 / 4800 * 100);
  cerca(d.cartera.P, 88000);
  assert.ok(r.avisos.includes('Se mira **sólo el cluster «Uno»**: la cartera son sus clientes, y cada uno se compara contra los otros del cluster. Los otros 2 clientes no entran en ninguna cuenta.'));
  assert.ok(!r.avisos.some((t) => /elegido/.test(t)), 'no se habla de elegidos');
  assert.equal(r.kpis[1].s, 'todos en el gráfico · 2 de afuera del cluster, sin medir');
  // E lleva la caja de 5 kg, que en el cluster no lleva nadie más (D sí, pero no cuenta): el motivo verdadero.
  const conE = CUATRO_MC.concat([R({ cliente: 'E', producto: 'CAJA 5', envase: 'CAJA 5 KG', precio: 2000 }), R({ cliente: 'D', producto: 'CAJA 5', envase: 'CAJA 5 KG', precio: 2000, remito: 'R2' })]);
  const e = correr(conE, mercado([400]), { base: 'c:1', clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B', 'E'] }] });
  assert.equal(e.d.afuera.find((a) => a.clave === 'E').motivo, 'ningún otro del cluster «Uno» llevó lo mismo la misma semana');
  // Un cluster con un solo cliente con remitos: se dice que necesita dos.
  const u = correr(CUATRO_MC, mercado([400]), { base: 'c:5', clusters: [{ id: 5, nombre: 'Solito', claves: ['C', 'NADIE'] }] });
  assert.ok(u.r.vacio.texto.startsWith('El cluster «Solito» necesita al menos dos clientes con remitos en estas fechas para comparar a uno contra otro.'));
});

test('con clusters y ninguno armado, se dice que todavía no hay clusters; con clusters armados, la herramienta los sabe comparar', async () => {
  const CAT = await catalogo();
  const fuentes = { mcba: mercado([400]), kg: new Map() };
  const sinCl = CAT.correrHerramienta('mcba', CUATRO_MC, { unidad: 'clusters', ver: 'clientes' }, { ancho: 900, fuentes, clusters: [] });
  assert.equal(sinCl.sinClusters, 'ninguno');
  assert.equal(sinCl.vacio.titulo, 'Todavía no hay clusters');
  assert.ok(!sinCl.svg);
  assert.deepEqual(MCBA.unidades, ['clientes', 'clusters']);
  assert.deepEqual(CAT.catalogo().herramientas.find((h) => h.id === 'mcba').unidades, ['clientes', 'clusters']);
  const con = CAT.correrHerramienta('mcba', CUATRO_MC, { unidad: 'clusters', ver: 'clientes' }, { ancho: 900, fuentes, clusters: UNO_DOS });
  assert.equal(con.sinClusters, undefined);
  assert.deepEqual(con.unidades.map((x) => x.clave + ' ' + x.clientes), ['cl:1 2', 'cl:2 2', 'cl:sin 1']);
  assert.match(con.svg, /data-clave="cl:2"/);
});

// ── REVISIÓN ADVERSARIA DE CLUSTERS (V1166) ─────────────────────────────────────────
// Con CUATRO_MC (A 4.800, B 4.000, C 3.200, D 4.000; moda 4.000 la caja):
//   · «Todos» = {A, B, C, D} y «Chico» = {A}; elegido sólo Todos (Contra: todos). Todos no tiene a
//     nadie afuera: no se lo puede ubicar, y el aviso habla de UN CLUSTER elegido, no de un cliente.
//     Chico (A, 120%) contra B, C y D (4.000 + 3.200 + 4.000 = 11.200 por 300 kg = 93,3%): 128,6.
//   · Uno = {A, B}, Dos = {B, C}, contra «sólo los elegidos» con Uno y Sin cluster (D): B está en Uno
//     y en Dos, pero Dos no se compara. Entre los que se comparan nadie está en dos: la nota de los
//     compartidos no va (decía «1 cliente está en más de un cluster... esos clusters se parecen más
//     entre sí», y no hay dos clusters comparados que lo compartan).
test('con clusters, los avisos hablan de clusters, y los compartidos son los de los clusters que se comparan', () => {
  const T = [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }, { id: 2, nombre: 'Chico', claves: ['A'] }];
  // V1168: con clusters entran sólo los elegidos, así que ninguno es «el elegido» que hay que avisar:
  // el que no se puede ubicar va con los que no se pueden comparar (el pie y la tabla, con su motivo).
  const { d, r } = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: T, clustersSel: ['1', '2'] });
  cerca(por(d, 'cl:2').indice, 4800 / (11200 / 3) * 100);
  assert.deepEqual(d.afuera.map((a) => a.clave), ['cl:1']);
  assert.ok(!r.avisos.some((a) => a.startsWith('No se puede ubicar un cluster elegido')), r.avisos.join(' | '));
  assert.match(r.tabla, /nadie de afuera del cluster llevó lo mismo la misma semana/);
  // Sacar a «Chico» deja sólo a «Todos», que no se puede ubicar: y no aparece «Chico».
  const solo = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: T, clustersSel: ['1'] });
  assert.ok(!por(solo.d, 'cl:2'));
  assert.deepEqual(solo.d.afuera.map((a) => a.clave), ['cl:1']);
  // Con clientes, el mismo aviso sigue hablando de clientes.
  const c = correr(CUATRO_MC.concat([R({ cliente: 'E', producto: 'OTRA', precio: 4000 })]), mercado([400]), { seguidos: ['E'] });
  assert.ok(c.r.avisos.some((a) => a.startsWith('No se puede ubicar un cliente elegido: E (')), c.r.avisos.join(' | '));
  // Los compartidos: sólo entre los clusters que se comparan.
  const e = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', 'sin'] });
  assert.equal(e.d.compartidos, 0);
  assert.ok(!e.r.notas.some((n) => /en más de un cluster/.test(n)), e.r.notas.join(' | '));
  // Con los dos elegidos, B sí está en dos clusters que se comparan.
  const e2 = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', '2'] });
  assert.equal(e2.d.compartidos, 1);
});

// ══ CON CLUSTERS SACADOS ARRIBA (V1168) ═════════════════════════════════════════════
// Pablo, 13/12/2026: «saqué unos cluster arriba pero no me los saca del gráfico de abajo». Entran sólo
// los clusters elegidos; los clientes de los sacados siguen en la base (con «Contra: todos» son de los
// de afuera de cada uno, y de la cartera).
const AVISO_ELEGIDOS = 'Se mira **sólo a los clusters elegidos**: la cartera son sus clientes, y cada cluster se compara contra los clientes de los otros clusters elegidos.';
// Lo que se ve de un resultado, junto, para buscar lo que no tiene que estar.
const todoLoQueSeVe = (x) => [visibles(x.svg), visibles(x.tabla), ...x.notas, ...x.avisos, ...x.kpis.flatMap((k) => [k.t, k.v, k.s]),
  ...x.leyenda.map((l) => l.t), x.vacio ? x.vacio.titulo + '\n' + x.vacio.texto : ''].join('\n');

test('V1168: con «Contra: sólo los clusters elegidos» y alguno sacado, se avisa que la cartera son los de los elegidos, y «el resto» se nombra así', async () => {
  // CUATRO_MC (A 4.800, B 4.000, C 3.200, D 4.000 la caja; moda 4.000 la caja), Uno = {A, B} y
  // Dos = {B, C}, elegidos los dos: se sacó «Sin cluster» (D).
  //   Uno: 88.000 por 200 kg = 110% de la moda. El resto son los clientes de los OTROS clusters
  //   elegidos que no están en Uno: sólo C, 80%. Contra el resto: 110 ÷ 80 = 137,5. D no cuenta.
  //   La cartera: A, B y C, 120.000 por 300 kg = 100%.
  const { d, r } = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', '2'] });
  cerca(por(d, 'cl:1').dot, 110);
  cerca(por(d, 'cl:1').tick, 80);
  cerca(por(d, 'cl:1').indice, 137.5);
  cerca(d.cartera.nivel, 100);
  assert.ok(r.avisos.includes(AVISO_ELEGIDOS), r.avisos.join(' | '));
  assert.equal(d.sacados, 1);
  // Lo que se lee abajo no dice «de afuera del cluster» (D está afuera y no cuenta): dice contra quién.
  assert.ok(r.notas.includes('**Con clusters, el resto de cada uno son los clientes de los otros clusters elegidos.** 1 cliente está en más de un cluster: cuenta en lo de cada uno de sus clusters y nunca en el resto de ellos, así que esos clusters se parecen más entre sí.'), r.notas.join(' | '));
  assert.ok(r.leyenda.some((l) => l.t === 'Paga más que los clientes de los otros clusters elegidos por lo mismo'));
  assert.ok(r.leyenda.some((l) => l.t === 'Rayita gris: lo que cobraron los clientes de los otros clusters elegidos por lo mismo'));
  assert.ok(tipDe(r.svg, 'cl:1').includes('sus clientes pagaron el 110% de la moda; los clientes de los otros clusters elegidos, por lo mismo, el 80%'), tipDe(r.svg, 'cl:1'));
  assert.ok(!/afuera del cluster/.test(todoLoQueSeVe(r)), 'nada dice «de afuera del cluster»');
  // La vista semana a semana también lo avisa: la cartera son ellos.
  const s = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos', clustersSel: ['1', '2'] }, { ver: 'semanas' });
  assert.ok(s.r.avisos.includes(AVISO_ELEGIDOS), s.r.avisos.join(' | '));
  // De punta a punta: el catálogo no le suma su aviso de la base (sería decirlo dos veces).
  const CAT = await catalogo();
  const rr = CAT.correrHerramienta('mcba', CUATRO_MC, { unidad: 'clusters', base: 'elegidos', clustersSel: ['1', '2'], ver: 'clientes' },
    { ancho: 900, fuentes: { mcba: mercado([400]), kg: new Map() }, clusters: UNO_DOS });
  assert.deepEqual(rr.avisos.filter((a) => /sólo (?:entre|a) los clusters elegidos/.test(a)), [AVISO_ELEGIDOS]);
  // Sin nada sacado (D, «Sin cluster», también elegido) la base son todos: no hay nada que avisar.
  const t = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, base: 'elegidos' });
  assert.equal(t.d.sacados, 0);
  assert.ok(!t.r.avisos.some((a) => /sólo a los clusters elegidos/.test(a)), t.r.avisos.join(' | '));
  // Con «Contra: todos», sacar «Sin cluster» no cambia contra quién: Uno sigue contra C y D (90%),
  // 110 ÷ 90 = 122,2, y el resto sigue siendo «los clientes de afuera del cluster». Nada que avisar.
  const o = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: UNO_DOS, clustersSel: ['1', '2'] });
  cerca(por(o.d, 'cl:1').indice, 110 / 90 * 100);
  assert.ok(!o.r.avisos.some((a) => /sólo a los clusters elegidos/.test(a)), o.r.avisos.join(' | '));
  assert.ok(o.r.notas.some((n) => n.startsWith('**Con clusters, el resto de cada uno son los clientes de afuera del cluster.**')), o.r.notas.join(' | '));
  assert.ok(o.r.leyenda.some((l) => l.t === 'Rayita gris: lo que cobraron los clientes de afuera del cluster por lo mismo'));
});

// E, de «Tres», lleva damasco (4.400 la caja: 110% de la moda) y es el ÚNICO que lleva cereza (2.400
// la caja de 10 kg: 60% de la moda de 400 el kilo). Uno = {A, B}, Dos = {B, C}, Tres = {E}; D, sin cluster.
const CON_E = CUATRO_MC.concat([R({ cliente: 'E', precio: 4400 }), R({ cliente: 'E', familia: 'CEREZA', producto: 'CER', remito: 'E2', precio: 2400 })]);
const TRES_CL = UNO_DOS.concat([{ id: 3, nombre: 'Tres', claves: ['E'] }]);
const MC_DC = mercado([400]).concat(mercado([400], { especie: 'CEREZA' }));

test('V1168: con «Contra: todos», la cartera sigue siendo de todos los clientes, también los de los clusters sacados, y se dice', () => {
  // La cartera con todos: 48.000 + 40.000 + 32.000 + 40.000 + 44.000 + 24.000 = 228.000 por 600 kg,
  // contra 600 × 400 = 240.000 de moda: 95%. Damasco 204.000 ÷ 200.000 = 102%; cereza 24.000 ÷ 40.000 = 60%.
  // Sacando Tres, con «Contra: todos», E sigue en la base: la cartera es la misma (95%, con la cereza),
  // y Uno (110%) sigue contra C, D y E en el damasco: 116.000 ÷ 120.000 = 96,67% → 110 ÷ 96,67 = 113,79,
  // lo mismo que con Tres elegido.
  const todos = correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL });
  const sin3 = correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL, clustersSel: ['1', '2', 'sin'] });
  cerca(todos.d.cartera.nivel, 95);
  cerca(sin3.d.cartera.nivel, 95);
  cerca(por(sin3.d, 'cl:1').indice, 110 / (116000 / 120000 * 100) * 100);
  cerca(por(sin3.d, 'cl:1').indice, por(todos.d, 'cl:1').indice);
  assert.ok(!por(sin3.d, 'cl:3') && !sin3.d.afuera.some((a) => a.clave === 'cl:3'));
  const DICE = 'todos los clientes, también los del cluster que sacaste arriba';
  assert.equal(sin3.r.kpis[0].t, 'La cartera, contra el Mercado Central');
  assert.equal(sin3.r.kpis[0].v, '95% de la moda');
  assert.equal(sin3.r.kpis[0].s, DICE + '; por kilo, la misma fruta la misma semana; aproximado: contra toda esa fruta del mercado, sin separar variedad ni calidad');
  assert.ok(sin3.r.notas.includes('**La cartera**, que son ' + DICE + ', vendió al 95% de la moda del Mercado Central (por kilo, la misma fruta la misma semana). Por fruta: DAMASCO 102%, CEREZA 60%.'), sin3.r.notas.join(' | '));
  // Sin sacar nada no hay nada que aclarar.
  assert.ok(!/también los/.test(todoLoQueSeVe(todos.r)));
  assert.ok(todos.r.notas.includes('**La cartera** vendió al 95% de la moda del Mercado Central (por kilo, la misma fruta la misma semana). Por fruta: DAMASCO 102%, CEREZA 60%.'), todos.r.notas.join(' | '));
  // «La cartera semana a semana»: la misma, con la cereza de E, y lo dice (y cómo ver sólo la de los elegidos).
  const sem = correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL, clustersSel: ['1', '2', 'sin'] }, { ver: 'semanas' });
  assert.deepEqual(sem.d.series.map((x) => x.id).sort(), ['CEREZA', 'DAMASCO']);
  assert.equal(sem.r.notas[0], '**La cartera son ' + DICE + ':** con «Contra: todos los demás clientes», sacar un cluster no cambia esta vista. Para ver sólo la de los clusters elegidos, poné «Contra: sólo los clusters elegidos».');
  assert.ok(sem.r.kpis[0].s.startsWith(DICE + '; '), sem.r.kpis[0].s);
  assert.ok(!correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL }, { ver: 'semanas' }).r.notas.some((n) => /también los/.test(n)));
  // Lo sacado no aparece por su nombre en ningún lado.
  for (const x of [sin3.r, sem.r]) assert.ok(!/\bTres\b|cl:3/.test(todoLoQueSeVe(x)));
  // Con «Contra: sólo los clusters elegidos» la cartera sí se achica: A, B, C y D, 160.000 ÷ 160.000
  // = 100%, sin cereza. Ahí no es «todos los clientes».
  const el = correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL, base: 'elegidos', clustersSel: ['1', '2', 'sin'] });
  cerca(el.d.cartera.nivel, 100);
  assert.deepEqual(el.d.familias.map((f) => f.familia), ['DAMASCO']);
  assert.ok(!/también los/.test(todoLoQueSeVe(el.r)));
  // Según quién quedó afuera: sólo «Sin cluster» (D) → «los que no están en ningún cluster»; Tres y
  // «Sin cluster» → «los de los clusters que sacaste arriba».
  const sinSin = correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL, clustersSel: ['1', '2', '3'] });
  assert.ok(sinSin.r.kpis[0].s.startsWith('todos los clientes, también los que no están en ningún cluster; '), sinSin.r.kpis[0].s);
  const dos = correr(CON_E, MC_DC, { unidad: 'clusters', clusters: TRES_CL, clustersSel: ['1', '2'] });
  assert.ok(dos.r.kpis[0].s.startsWith('todos los clientes, también los de los clusters que sacaste arriba; '), dos.r.kpis[0].s);
  // Con clientes, nada de esto.
  assert.ok(!/también los/.test(todoLoQueSeVe(correr(CON_E, MC_DC).r)));
});

test('V1168: con un solo cluster elegido que no se puede comparar, se dice su motivo y no que no hay nadie afuera', () => {
  // E es el único que lleva cereza (3.000 la caja de 10 kg: 75% de la moda). Elegido sólo Tres = {E},
  // con «Contra: todos»: afuera están A, B, C y D (de Uno, Dos y sin cluster), pero ninguno llevó
  // cereza esa semana. La cartera (todos): 190.000 por 500 kg = 95%; Tres: 30.000 por 100 kg = 75%.
  const F = CUATRO_MC.concat([R({ cliente: 'E', familia: 'CEREZA', producto: 'CER', remito: 'E2', precio: 3000 })]);
  const solo = correr(F, MC_DC, { unidad: 'clusters', clusters: TRES_CL, clustersSel: ['3'] });
  assert.deepEqual(solo.d.afuera.map((a) => a.clave), ['cl:3']);
  cerca(solo.d.cartera.nivel, 95);
  assert.equal(solo.r.vacio.titulo, 'No hay con quién comparar');
  assert.equal(solo.r.vacio.texto, 'No se puede comparar a «Tres», el único cluster elegido: nadie de afuera del cluster llevó lo mismo la misma semana. Probá con «el mismo mes» o con más fechas. Contra el Mercado Central, sus clientes pagaron el 75% de la moda.');
  assert.ok(!/ningún cliente afuera|hacen falta al menos dos/.test(solo.r.vacio.texto));
  // Comparando por mes no se le sugiere el mes.
  const mes = correr(F, MC_DC, { unidad: 'clusters', clusters: TRES_CL, clustersSel: ['3'], momento: 'mes' });
  assert.equal(mes.r.vacio.texto, 'No se puede comparar a «Tres», el único cluster elegido: nadie de afuera del cluster llevó lo mismo el mismo mes. Probá con más fechas. Contra el Mercado Central, sus clientes pagaron el 75% de la moda.');
  // Con «Contra: sólo los clusters elegidos» sí hacen falta dos: que elija más arriba (o contra todos).
  const el = correr(F, MC_DC, { unidad: 'clusters', clusters: TRES_CL, base: 'elegidos', clustersSel: ['3'] });
  assert.equal(el.r.vacio.texto, 'Comparando contra «Sólo los elegidos» hacen falta al menos dos clusters elegidos con remitos en estas fechas. Elegí más clusters arriba, o compará contra «Todos los demás». Contra el Mercado Central, vendió al 75% de la moda.');
  // De verdad uno solo: un cluster con todos los clientes y nada sacado. Ahí sí, nadie afuera. La
  // cartera es él: 160.000 por 400 kg = 100%.
  const T = [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }];
  const UNO_SOLO = 'Hay un solo cluster con remitos en lo que se está mirando, y ningún cliente afuera de él: hacen falta al menos dos clusters para comparar. Contra el Mercado Central, vendió al 100% de la moda.';
  assert.equal(correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: T }).r.vacio.texto, UNO_SOLO);
  // Con «sólo los elegidos» y nada sacado (Vacío = {Z} no tiene remitos) tampoco hay más que elegir
  // arriba: lo mismo, y no «Elegí más clusters arriba».
  const conVacio = T.concat([{ id: 2, nombre: 'Vacío', claves: ['Z'] }]);
  const nada = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: conVacio, base: 'elegidos' });
  assert.equal(nada.d.sacados, 0);
  assert.equal(nada.r.vacio.texto, UNO_SOLO);
  // Sacar a Vacío, que no tiene remitos, tampoco: volver a elegirlo no da con quién comparar.
  assert.equal(correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: conVacio, base: 'elegidos', clustersSel: ['1'] }).r.vacio.texto, UNO_SOLO);
  assert.equal(correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: conVacio, clustersSel: ['1'] }).r.vacio.texto, UNO_SOLO);
  // Nadie afuera de Todos, pero se sacó Chico = {A}, que tiene remitos: elegido de nuevo, Chico va
  // contra B, C y D. Eso se le dice.
  const solap = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: T.concat([{ id: 2, nombre: 'Chico', claves: ['A'] }]), clustersSel: ['1'] });
  assert.equal(solap.r.vacio.texto, 'Hay un solo cluster elegido con remitos, «Todos», y ningún cliente afuera de él: no hay con quién compararlo. Elegí arriba al menos dos clusters. Contra el Mercado Central, vendió al 100% de la moda.');
  assert.ok(!/Chico/.test(todoLoQueSeVe(solap.r)), 'lo sacado no se nombra');
  // El cluster elegido no tiene remitos en lo que se mira (Nuevo = {Z}), con «Contra: todos»: se dice
  // eso, no que nadie llevó lo mismo que algún cliente de afuera.
  const conNuevo = UNO_DOS.concat([{ id: 3, nombre: 'Nuevo', claves: ['Z'] }]);
  const nuevo = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: conNuevo, clustersSel: ['3'] });
  assert.equal(nuevo.r.vacio.titulo, 'El cluster elegido no tiene remitos');
  assert.equal(nuevo.r.vacio.texto, '«Nuevo», el único cluster elegido arriba, no tiene remitos en lo que se está mirando. Probá con otras fechas, o elegí arriba otros clusters.');
  const dosNuevos = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: conNuevo.concat([{ id: 4, nombre: 'Otro', claves: ['Y'] }]), clustersSel: ['3', '4'] });
  assert.equal(dosNuevos.r.vacio.titulo, 'Los clusters elegidos no tienen remitos');
  assert.equal(dosNuevos.r.vacio.texto, 'Ninguno de los 2 clusters elegidos arriba tiene remitos en lo que se está mirando. Probá con otras fechas, o elegí arriba otros clusters.');
  // Y con «sólo los elegidos»: ni «0 no elegidos», ni «compará contra todos los demás» (los elegidos
  // seguirían sin remitos).
  const nuevoEl = correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: conNuevo, base: 'elegidos', clustersSel: ['3'] });
  assert.equal(nuevoEl.r.vacio.titulo, 'No hay clusters elegidos para comparar');
  assert.equal(nuevoEl.r.vacio.texto, 'Con «Contra: sólo los elegidos» se compara a los clusters elegidos entre ellos, y en lo que se está mirando ninguno tiene remitos. Elegí otros clusters arriba, o probá con otras fechas.');
  assert.deepEqual(nuevoEl.r.kpis.map((k) => [k.t, k.v, k.s]), [['Clusters medidos', '0', 'ninguno de los elegidos tiene remitos']]);
  // Con clientes, lo de siempre: un cliente solo es un cliente solo.
  assert.equal(correr([R({ cliente: 'A', precio: 4400 })], mercado([400])).r.vacio.texto, 'Hay un solo cliente en lo que se está mirando: no hay con quién compararlo. Contra el Mercado Central, vendió al 110% de la moda.');
});

test('V1168: con «Contra: todos», sacar un cluster de arriba no les cambia el margen ni lo firme a los que quedan', () => {
  // Uno = {A}, Dos = {B} y Tres = {C}, tres semanas con la moda a 400 el kilo (4.000 la caja de 10 kg).
  // B lleva 90 cajas por semana a 4.000; A y C, 10 cajas: A a 4.600, 4.100 y 4.100, y C a lo que le
  // falta a A para 8.000 (3.400, 3.900 y 3.900): B paga siempre lo mismo que A y C juntos.
  // Cada uno contra el resto, semana por semana (lo que pagó, contra lo que habría pagado al precio de
  // los otros dos; con la misma fruta y la misma moda, la moda se va de la cuenta):
  //   Uno:  46.000 contra (360.000 + 34.000) / 100 × 10 = 39.400; después 41.000 contra 39.900, dos
  //         veces → 128.000 / 119.200 = 107,38.
  //   Dos:  360.000 contra (46.000 + 34.000) / 20 × 90 = 360.000 las tres semanas → 100, sin moverse.
  //   Tres: 34.000 contra (46.000 + 360.000) / 100 × 10 = 40.600; después 39.000 contra 40.100, dos
  //         veces → 112.000 / 120.800 = 92,72.
  // La casualidad (dispersion de la base: Σ aRef·(ln(pagó/aRef) − m)² sobre Σ (A − Σ aRef² / A), con
  // A = Σ aRef y m el promedio de ln(pagó/aRef) pesado por aRef):
  //   Uno:  m = (39.400·ln(46.000/39.400) + 79.800·ln(41.000/39.900)) / 119.200 = 0,06940; arriba
  //         430,00; abajo 119.200 − (39.400² + 2·39.900²) / 119.200 = 79.465,3.
  //   Tres: m = −0,07809; arriba 603,19; abajo 80.532,0.   Dos: arriba 0; abajo 1.080.000 − 360.000 = 720.000.
  //   Con los tres: √((430,00 + 603,19) / (79.465,3 + 720.000 + 80.532,0)) = 0,034265. Cada cluster es
  //   un cliente: el piso de los clientes da lo mismo.
  //   Medida sólo con los elegidos (lo que pasaba hasta este arreglo): Uno solo, √(430,00 / 79.465,3) =
  //   0,07356; Uno y Tres, 0,08036; Tres solo, 0,08655. Sin Dos, que no se mueve, la casualidad más que
  //   se duplicaba, y Uno y Tres, firmes con los tres, quedaban huecos por haber sacado a otro, aunque
  //   cada uno se sigue comparando contra los mismos clientes.
  const CL = [{ id: 1, nombre: 'Uno', claves: ['A'] }, { id: 2, nombre: 'Dos', claves: ['B'] }, { id: 3, nombre: 'Tres', claves: ['C'] }];
  const filas = [];
  [4600, 4100, 4100].forEach((a, w) => {
    filas.push(R({ cliente: 'A', fecha: dia(w), precio: a, remito: 'A' + w }));
    filas.push(R({ cliente: 'B', fecha: dia(w), precio: 4000, cantidad: 90, remito: 'B' + w }));
    filas.push(R({ cliente: 'C', fecha: dia(w), precio: 8000 - a, remito: 'C' + w }));
  });
  const MC3 = mercado([400, 400, 400]);
  const corre = (sel) => correr(filas, MC3, { unidad: 'clusters', clusters: CL, clustersSel: sel });
  const todos = corre(undefined);
  cerca(por(todos.d, 'cl:1').indice, 128000 / 119200 * 100);
  cerca(por(todos.d, 'cl:2').indice, 100);
  cerca(por(todos.d, 'cl:3').indice, 112000 / 120800 * 100);
  cerca(A.dispersion(todos.d.medidos.map((m) => m.celdas)).ventanas, 0.034265, 1e-6);
  // Con los tres, Uno paga más y Tres menos, y las dos cosas son firmes; Dos paga como el resto.
  assert.deepEqual(todos.d.medidos.map((m) => m.clave + ' ' + m.firme), ['cl:1 true', 'cl:2 false', 'cl:3 true']);
  for (const sel of [['1'], ['3'], ['1', '3'], ['1', '2'], ['2', '3']]) {
    const { d, r } = corre(sel);
    assert.deepEqual(d.medidos.map((m) => m.clave).sort(), sel.map((s) => 'cl:' + s), sel.join(','));
    for (const m of d.medidos) {
      const t = por(todos.d, m.clave);
      assert.deepEqual([m.ic.lo, m.ic.hi, m.firme, m.solido], [t.ic.lo, t.ic.hi, t.firme, t.solido], sel.join(',') + ': ' + m.clave);
      // Y se ve igual: lleno si es firme, hueco si no.
      assert.equal(puntoDe(r.svg, m.clave).hueco, !t.solido, sel.join(',') + ': ' + m.clave);
    }
  }
  // Los datos distinguen: con la casualidad de sólo los elegidos (y el piso de los clientes, como se
  // medía antes), el margen de Uno solo pasa por 100 y deja de ser firme; con la de todos, no.
  const uno = por(todos.d, 'cl:1');
  const deClientes = A.dispersion(correr(filas, MC3).d.medidos.map((m) => m.celdas));
  cerca(deClientes.ventanas, 0.034265, 1e-6);
  cerca(A.dispersion([uno.celdas]).ventanas, 0.07356, 1e-5);
  const antes = A.margenIndice(uno.celdas, { semilla: A.hashTexto('cl:1'), sigma: A.pisoDeClientes(A.dispersion([uno.celdas]), deClientes) });
  assert.ok(antes.lo < 100 && uno.ic.lo > 100, 'con Uno solo, de ' + antes.lo + ' a ' + antes.hi + '; con los tres, de ' + uno.ic.lo + ' a ' + uno.ic.hi);
});

test('V1168: con dos clusters elegidos y uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»', () => {
  // CUATRO_MC con Todos = {A, B, C, D}, Chico = {A} y Nuevo = {Z} (Z no tiene remitos en lo que se mira),
  // con «Contra: todos». Elegidos Todos y Nuevo, Chico sacado: Todos es el único elegido con remitos y
  // no tiene a nadie afuera (A, el de Chico, también está en Todos). Ya hay dos elegidos: «elegí al menos
  // dos» no sirve; sirve elegir otro que tenga remitos, como Chico, que iría contra B, C y D.
  // La cartera: 160.000 por 400 kg = 100% de la moda.
  const T = [{ id: 1, nombre: 'Todos', claves: ['A', 'B', 'C', 'D'] }, { id: 2, nombre: 'Chico', claves: ['A'] }, { id: 3, nombre: 'Nuevo', claves: ['Z'] }];
  const corre = (sel) => correr(CUATRO_MC, mercado([400]), { unidad: 'clusters', clusters: T, clustersSel: sel });
  const dos = corre(['1', '3']);
  assert.deepEqual(dos.d.elegidos, ['Todos', 'Nuevo']);
  assert.equal(dos.d.sacadosConRemitos, 1);
  assert.deepEqual(dos.d.afuera.map((a) => a.clave), ['cl:1']);
  assert.equal(dos.r.vacio.titulo, 'No hay con quién comparar');
  assert.equal(dos.r.vacio.texto, 'Hay un solo cluster elegido con remitos, «Todos», y ningún cliente afuera de él: no hay con quién compararlo. Elegí arriba otro cluster que tenga remitos. Contra el Mercado Central, vendió al 100% de la moda.');
  // Hasta este arreglo decía «Elegí arriba al menos dos clusters» también acá, con dos ya elegidos.
  assert.ok(!/al menos dos/.test(dos.r.vacio.texto), dos.r.vacio.texto);
  // Con Todos solo elegido, sigue pidiendo dos.
  const uno = corre(['1']);
  assert.deepEqual(uno.d.elegidos, ['Todos']);
  assert.equal(uno.r.vacio.texto, 'Hay un solo cluster elegido con remitos, «Todos», y ningún cliente afuera de él: no hay con quién compararlo. Elegí arriba al menos dos clusters. Contra el Mercado Central, vendió al 100% de la moda.');
  // Lo sacado no se nombra.
  for (const x of [dos.r, uno.r]) assert.ok(!/Chico/.test(todoLoQueSeVe(x)), 'lo sacado no se nombra');
});
