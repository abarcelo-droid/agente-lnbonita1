// ══ COMPARADOR · LO QUE QUEDA DE DIVIDIR CON LA EQ (V1176) ═══════════════════════════════════
//
// Con la equivalencia (EQ) los bultos de un producto se dividen y van sin redondear: con el melón por unidad ×7,
// una unidad es 0,142857… de caja. La máquina no escribe exacto un séptimo, y la misma suma hecha en otro orden
// cambia el último decimal: 1/7 + 5/7 + 1/7 − 5/7 − 2/7 da 0 en un orden y 0,0000000000000000555 en otro. Escrito
// no se ve (se redondea), pero decidía: el cliente que devolvió todo seguía «con precio» (uno inventado, con su
// color y la ★), un índice de 99,99999999999996 iba a «Negociar», 19,999999999999996 bultos eran «poca base».
//
// Ahora lo que en exacto da redondo se cierra antes de decidir: en el servidor, cerrarSuma y aRedondo; en el panel,
// cprSumar, el orden por volumen y la ★. Cada caso va con su cuenta exacta, y la pantalla tiene que decir lo mismo
// que sin la EQ, sumado en el orden que sea. El servidor corre sobre una base en memoria (atenderAnalisis y el
// handler de /datos tal cual). Las funciones del panel corren con una pantalla de mentira y con lo que manda /datos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const PAR = await imp('src/servicios/sg_precios_parametros.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const A = await imp('src/servicios/sg_precios_analisis.js');
const HER = await imp('src/servicios/sg_precios_herramientas.js');
const CL = await imp('src/servicios/sg_precios_clusters.js');
const PANEL = leer('src/panel.html');
const RUTA = leer('src/rutas/sg_precios.js');

// El manual, leído corrido (está escrito como cadenas de JS sumadas).
const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i >= 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i + desde.length);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
const EQ_MAN = trozo(PANEL, '<h3>Equivalencias (EQ) <span class="ver">V1176</span></h3>', "'</ul>'").replace(/'\r?\n\s*\+ '/g, '');

test('el manual lo cuenta: «lo que en la cuenta da justo se toma justo»', () => {
  assert.ok(EQ_MAN.includes('<li>Los bultos pasados llevan decimales: un melón ×7 es 0,14 de caja. Lo que en la cuenta da justo se toma '
    + 'justo: el que devolvió todo queda en 0 bultos y sin precio, 140 melones son 20 cajas (no 19,99) y el que paga lo mismo que '
    + 'los demás tiene índice 100.</li>'), 'el manual ya no lo dice');
  // Un melón ×7, en cajas: lo que escribe el panel.
  const cprCant = new Function(PANEL.slice(PANEL.indexOf('function cprCant('), PANEL.indexOf('\n}', PANEL.indexOf('function cprCant(')) + 2)
    + '\nreturn cprCant;')();
  assert.equal(cprCant(1 / 7), '0,14');
});

// ── la base ──────────────────────────────────────────────────────────────────────────────
// Las tablas de la ruta del mapa y las del análisis, y los renglones como los guarda la carga, en ese orden: el id
// sale de ahí, y el comparador suma por fecha y, en el mismo día, por id.
function base(filas = []) {
  const db = new DatabaseSync(':memory:');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion, familia, producto,
      envase, cantidad, precio, total) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const r of filas) {
    ins.run(r.cliente, r.clave, r.remito, r.fecha, r.partida, r.familia + ' ' + r.producto, r.familia, r.producto, r.envase,
      r.cantidad, r.precio, r.total);
  }
  return db;
}
let ID = 0;
const R = (clave, producto, cantidad, precio, o = {}) => {
  const r = { clave, cliente: 'CLIENTE ' + clave, remito: '0001-' + String(++ID).padStart(8, '0'), fecha: '2026-12-01',
    partida: String(1000 + ID), familia: 'MELON', producto, envase: 'UNIDAD', cantidad, precio, ...o };
  if (r.total == null) r.total = r.precio > 0 ? r.cantidad * r.precio : 0;
  return r;
};
const VERDE = 'VERDE X UNIDAD', AMARILLO = 'AMARILLO 13 KG', BLANCO3 = 'BLANCO X 3 UNID', GALIA = 'GALIA X UNIDAD', PALTA = 'PALTA X UNIDAD';
const X7 = { familia: 'MELON', producto: VERDE, op: 'x', n: 7 };
const LUNES = ['2026-11-16', '2026-11-23', '2026-11-30'];
const poner = (db, e) => { const r = PAR.guardarEquivalencia(db, e, 5); assert.ok(!r.error, r.error); };
// La base con el melón verde ×7 (o sin EQ) y sus kilos: 2 por melón.
function preparar(filas, { eq = true } = {}) {
  const db = base(filas);
  if (eq) poner(db, X7);
  db.prepare('INSERT INTO sg_precios_kg (item, kg) VALUES (?, 2)').run('MELON|' + VERDE);
  return db;
}

// ══ 1 · EL SERVIDOR ═══════════════════════════════════════════════════════════════════

const correr = (db, h, q = {}) => {
  const r = CONS.atenderAnalisis(db, { h, ...q });
  assert.equal(r.status, 200, h + ' ' + JSON.stringify(q) + ': ' + JSON.stringify(r.body));
  return r.body.data;
};
// Todo lo que se lee de una herramienta, en renglones de texto: fichas, avisos, notas, la tabla, el vacío, los
// globitos y los textos del dibujo.
const sinTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&#10;/g, ' / ').replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
function leible(d) {
  const L = [];
  for (const k of d.kpis || []) L.push('KPI ' + k.t + ' = ' + k.v + ' · ' + sinTags(k.s));
  for (const a of d.avisos || []) L.push('AVISO ' + sinTags(a));
  for (const n of d.notas || []) L.push('NOTA ' + sinTags(n));
  if (d.vacio) L.push('VACIO ' + d.vacio.titulo + ' · ' + d.vacio.texto);
  for (const tr of String(d.tabla || '').split(/<tr[ >]/).slice(1)) L.push('FILA ' + sinTags('<tr ' + tr));
  const svg = String(d.svg || '');
  for (const m of svg.matchAll(/data-tip="([^"]*)"/g)) L.push('TIP ' + sinTags(m[1]));
  for (const m of svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) L.push('SVG ' + sinTags(m[1]));
  return L;
}
const renglonesDe = (d, re) => leible(d).filter((x) => re.test(x));
const contexto = (db) => A.armarContexto(CONS.leerFilas(db, {}), {});

// Todos los pedidos que se le pueden hacer a cada herramienta activa: cada opción de cada control, con y sin la
// familia y el producto, por clientes y por clusters, y la ficha de los clientes que se dicen.
function pedidos({ fichas = [], ids = [] }) {
  const out = [];
  for (const h of HER.HERRAMIENTAS.filter((x) => !x.pendiente)) {
    const variantes = [{}];
    for (const c of h.controles || []) {
      if (c.tipo === 'texto') continue;
      for (const o of c.opciones || []) if (String(o.v) !== String(c.def)) variantes.push({ [c.id]: o.v });
    }
    const unidades = (h.unidades || ['clientes']).includes('clusters') && ids.length ? [{}, { unidad: 'clusters', clusters: ids.join(',') }] : [{}];
    for (const f of [{}, { familia: 'MELON' }, { familia: 'MELON', producto: VERDE }]) for (const v of variantes) for (const u of unidades) {
      if (h.id !== 'ficha') { out.push([h.id, { ...f, ...v, ...u }]); continue; }
      for (const k of fichas) out.push([h.id, { ...f, ...v, cliente: k }]);
      if (u.unidad) for (const id of ids) out.push([h.id, { ...f, ...v, ...u, cliente: 'cl:' + id }]);
    }
  }
  return out;
}
// Lo que una herramienta dice distinto en dos bases (renglón por renglón, sin mirar el orden de los renglones). Y lo que
// no se escribe nunca, en ninguna de las dos: un resto que en exacto es 0 no son «0 bultos con precio» que no se compararon.
const NUNCA = /(^|[^\d.,])0 bultos con precio no tuvieron/;
function distinto(db1, db2, lista) {
  const out = [];
  for (const [h, q] of lista) {
    const a = leible(correr(db1, h, q)).sort(), b = leible(correr(db2, h, q)).sort();
    for (const x of a.concat(b).filter((y) => NUNCA.test(y))) out.push(h + ' ' + JSON.stringify(q) + ' · ' + x.slice(0, 300));
    const sa = new Set(b), sb = new Set(a);
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out.push(h + ' ' + JSON.stringify(q) + ' · ' + a.filter((x) => !sa.has(x)).concat(b.filter((x) => !sb.has(x))).slice(0, 2).join(' ↔ ').slice(0, 400));
    }
  }
  return out;
}
const mcba = (db, lunes = LUNES, especie = 'MELON') => {
  const ins = db.prepare(`INSERT INTO sg_mcba_precios (fecha, fila, especie, variedad, procedencia, envase, kg, calidad, tamano, grado,
      max_bulto, mo_bulto, min_bulto, max_kg, mo_kg, min_kg, promedio) VALUES (?, ?, ?, 'X', 'P', 'BA', 10, 'EL', 'M', '', NULL, NULL, NULL, 2200, 2000, 1800, 0)`);
  let fila = 0;
  for (const l of lunes) for (let i = 0; i < 5; i++) {
    const d = new Date(l + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + i);
    ins.run(d.toISOString().slice(0, 10), ++fila, especie);
  }
};
const clusters = (db, grupos) => {
  for (const [nombre, claves] of grupos) { const r = CL.crearCluster(db, { nombre, claves }, 5); assert.ok(!r.error, r.error); }
  return CL.leerClusters(db).map((c) => c.id);
};

test('los mismos remitos cargados en otro orden dicen lo mismo en todas las herramientas: también el que devolvió todo, con precio o en consignación', () => {
  // A, B, C y D compran con precio las tres semanas. E también (70 melones por semana) y la última se lleva 70 en
  // consignación que devuelve en dos remitos, 30 y 40. F se lleva 210 con precio (30 cajas) y los devuelve todos:
  // 149 y 61. G, lo mismo en consignación. Las dos bases tienen los mismos renglones: sólo cambia qué devolución
  // entró primero. Con el Mercado Central y dos clusters.
  const filas = (primero) => {
    const f = [], par = (a, b) => (primero ? [a, b] : [b, a]);
    for (const l of LUNES) {
      for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]]) f.push(R(k, VERDE, u, p, { fecha: l }));
      f.push(R('E', VERDE, 70, 5150, { fecha: l }));
    }
    f.push(R('E', VERDE, 70, 0, { fecha: '2026-12-01' }), R('F', VERDE, 210, 5100, { fecha: '2026-11-30' }), R('G', VERDE, 210, 0, { fecha: '2026-11-30' }));
    for (const a of par(30, 40)) f.push(R('E', VERDE, -a, 0, { fecha: '2026-12-03' }));
    for (const a of par(149, 61)) f.push(R('F', VERDE, -a, 5100, { fecha: '2026-12-02' }));
    for (const a of par(149, 61)) f.push(R('G', VERDE, -a, 0, { fecha: '2026-12-02' }));
    return f;
  };
  const db1 = preparar(filas(true)), db2 = preparar(filas(false));
  mcba(db1); mcba(db2);
  const GRUPOS = [['SUPER', ['A', 'E', 'F']], ['RESTO', ['B', 'C', 'D', 'G']]];
  const ids = clusters(db1, GRUPOS);
  assert.deepEqual(clusters(db2, GRUPOS), ids);
  const lista = pedidos({ fichas: ['A', 'E', 'F', 'G'], ids });
  assert.ok(lista.length > 150, 'se pide de todo: ' + lista.length);
  assert.deepEqual(distinto(db1, db2, lista), []);
  // Y lo que en exacto es 0 es 0: lo que E dejó en consignación, y lo que F y G se llevaron.
  for (const db of [db1, db2]) {
    const pc = A.porCliente(contexto(db));
    assert.deepEqual(['E', 'F', 'G'].map((k) => [k, pc.get(k).q, pc.get(k).qP]), [['E', 30, 30], ['F', 0, 30], ['G', 0, 0]]);
    assert.deepEqual(['E', 'F', 'G'].map((k) => [k, pc.get(k).qSin]), [['E', 0], ['F', -30], ['G', 0]]);
    assert.deepEqual([pc.get('F').vv, pc.get('G').vv], [0, 0]);
  }
});

test('lo mismo en los lotes: la partida que un cliente devolvió entera, con precio o en consignación, no cambia nada según el orden', () => {
  const filas = (primero) => {
    const f = [], par = (a, b) => (primero ? [a, b] : [b, a]);
    for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]]) f.push(R(k, VERDE, u, p, { fecha: '2026-11-30', partida: '7001' }));
    f.push(R('F', VERDE, 210, 5100, { fecha: '2026-11-30', partida: '7001' }));
    for (const a of par(149, 61)) f.push(R('F', VERDE, -a, 5100, { fecha: '2026-12-02', partida: '7001' }));
    for (const [k, u, p] of [['A', 100, 5200], ['B', 80, 5000], ['C', 50, 5300]]) f.push(R(k, VERDE, u, p, { fecha: '2026-12-01', partida: '7002' }));
    f.push(R('G', VERDE, 210, 0, { fecha: '2026-12-01', partida: '7002' }));
    for (const a of par(149, 61)) f.push(R('G', VERDE, -a, 0, { fecha: '2026-12-03', partida: '7002' }));
    return f;
  };
  const db1 = preparar(filas(true)), db2 = preparar(filas(false));
  const GRUPOS = [['SUPER', ['A', 'F']], ['RESTO', ['B', 'C', 'D', 'G']]];
  const ids = clusters(db1, GRUPOS);
  clusters(db2, GRUPOS);
  const lista = pedidos({ fichas: ['F', 'G'], ids }).filter(([h]) => ['lote', 'cara', 'corredor', 'embudo', 'explica'].includes(h));
  assert.deepEqual(distinto(db1, db2, lista), []);
});

// A precio de lista: A, B, C y D pagan los cuatro $ 5.300 el melón ($ 37.100 la caja), tres semanas, con cantidades
// distintas. B lleva 23 + 115 + 2 = 140 melones: 20 cajas justas.
const CIEN = { A: [149, 61, 88], B: [23, 115, 2], C: [301, 47, 90], D: [12, 210, 33] };
const cien = () => {
  const f = [];
  LUNES.forEach((l, i) => { for (const k of ['A', 'B', 'C', 'D']) f.push(R(k, VERDE, CIEN[k][i], 5300, { fecha: l })); });
  return f;
};

test('a precio de lista el índice es 100 justo: nadie queda para «Negociar» y ninguno tiene poca base por un resto, igual que sin la EQ', () => {
  const f = cien();
  const lado = (db) => {
    const comp = A.comparables(contexto(db));
    const d = correr(db, 'matriz', {});
    return { indices: ['A', 'B', 'C', 'D'].map((k) => comp.get(k).indice), negociar: renglonesDe(d, /^KPI Negociar/),
      cuadrantes: renglonesDe(d, /^FILA CLIENTE/).map((x) => x.split(' $ ')[0] + ' · ' + x.split(' ').pop()).sort(),
      // La fila entera, menos sus bultos: también «+$ 0», lo pagado de más o de menos, que con un resto sería «−$ 0».
      filas: renglonesDe(d, /^FILA CLIENTE/).map((x) => x.replace(/ [\d.]+ b\. \(/, ' N b. (')).sort() };
  };
  const con = lado(preparar(f)), sin = lado(preparar(f, { eq: false }));
  assert.deepEqual(con.indices, [100, 100, 100, 100]);
  assert.deepEqual(con.negociar, ['KPI Negociar = 0 clientes · sin plata de menos']);
  assert.deepEqual(con, sin);
  assert.deepEqual(con.cuadrantes, ['FILA CLIENTE A Cuidar · casualidad', 'FILA CLIENTE B Hacer crecer · casualidad',
    'FILA CLIENTE C Cuidar · casualidad', 'FILA CLIENTE D Hacer crecer · casualidad']);
  assert.ok(con.filas.every((x) => x.includes(' +$ 0 N b. (100%) ')), con.filas.join(' | '));
});

test('a precio de lista nadie paga distinto en ninguna herramienta: ni «$ 0 de menos», ni diferencias para repartir, ni un hueco con 20 cajas justas', () => {
  const db = preparar(cien());
  // El embudo: ninguno tiene semanas que se muevan distinto, así que no hay con qué ajustarlo (igual que sin la EQ).
  assert.deepEqual(renglonesDe(correr(db, 'embudo', {}), /^NOTA \*\*Ajuste/), ['NOTA **Ajuste:** hacen falta al menos 5 clientes '
    + 'con dos semanas o más para medir si sus productos de una misma semana se mueven juntos; hay 0: el embudo va sin ajustar.']);
  // El calor: el que menos paga y el que más empatan en 100, y en el empate van el primero y el último (igual que sin
  // la EQ). Cada uno pagó «de más: $ 0», no «de menos».
  const calor = correr(db, 'calor', {});
  assert.deepEqual(renglonesDe(calor, /^TIP MELON, entre/), ['TIP MELON, entre los 4 clientes que no van en gris: / El que menos paga: '
    + 'CLIENTE A (100,0) / El que más: CLIENTE D (100,0) / Diferencia: 0 puntos']);
  const tips = renglonesDe(calor, /^TIP CLIENTE . · MELON /);
  assert.equal(tips.length, 4);
  assert.ok(tips.every((x) => x.includes(' / Pagó de más: $ 0 / ')), tips.join(' | '));
  // El cara a cara por mes: todos los pares en 0,0%, cada uno con los dos en el orden de la tabla de arriba (de más a
  // menos volumen: C, A, D, B). B, el que menos lleva, siempre del lado de «contra».
  assert.deepEqual(renglonesDe(correr(db, 'cara', { momento: 'mes' }), /^FILA CLIENTE . CLIENTE . /).map((x) => x.split(' 0,0% ')[0]),
    ['FILA CLIENTE C CLIENTE A', 'FILA CLIENTE C CLIENTE D', 'FILA CLIENTE C CLIENTE B', 'FILA CLIENTE A CLIENTE D', 'FILA CLIENTE A CLIENTE B',
      'FILA CLIENTE D CLIENTE B']);
  // La evolución: cada uno «+$ 0». Contra los elegidos, B junta las tres semanas para llegar a 20 cajas justas y no es
  // un hueco «de poco dato».
  assert.deepEqual(renglonesDe(correr(db, 'evolucion', {}), /^FILA CLIENTE /).map((x) => x.split(' — — ')[1]), Array(4).fill('+$ 0 Pocas semanas (3)'));
  const elegidos = correr(db, 'evolucion', { base: 'elegidos', clientes: 'A,B,C' });
  assert.deepEqual(renglonesDe(elegidos, /huecos/), []);
  assert.deepEqual(renglonesDe(elegidos, /^TIP CLIENTE B · semana del 30\/11/), ['TIP CLIENTE B · semana del 30/11 al 6/12 / Junta las '
    + 'semanas del 16/11 al 6/12: 100,0 (0,0% contra los demás) / Esa semana sola: 100,0 / Comparado: 20 bultos en 3 productos-semana, '
    + '3 remitos, contra 2 clientes / Esa semana pagó de más: $ 0 · acumulado: +$ 0']);
  // La explicación: no hay diferencias que repartir entre la mezcla, el momento y el precio (no salen esas fichas), y
  // la nota nombra al primero, que pagó «$ 0 más», como sin la EQ.
  const ex = correr(db, 'explica', {});
  assert.deepEqual(renglonesDe(ex, /^KPI Por /), []);
  assert.deepEqual(renglonesDe(ex, /^NOTA \*\*El promedio por bulto engaña/), ['NOTA **El promedio por bulto engaña.** CLIENTE A pagó '
    + '$ 37.100 por bulto, $ 0 más que los demás (0,0%). Y por lo mismo, la misma semana, paga como los demás ($ 0 por bulto).']);
});

test('a precio de lista, también en la ficha, el índice, el Mercado Central y el pareto: «+$ 0», el orden de siempre, y 20 cajas justas no son poca base', () => {
  const db = preparar(cien());
  mcba(db);
  const ids = clusters(db, [['SUPER', ['A', 'C']], ['RESTO', ['B', 'D']]]);
  // Las fichas: nadie pagó «de menos», ni por producto, ni por semana, ni adentro de un cluster.
  for (const cliente of ['A', 'B', 'C', 'D', ...ids.map((id) => 'cl:' + id)]) {
    const q = cliente.startsWith('cl:') ? { unidad: 'clusters', clusters: ids.join(','), cliente } : { cliente };
    assert.deepEqual(leible(correr(db, 'ficha', q)).filter((x) => /−\$ 0(?![\d.,])|de menos: \$ 0(?![\d.,])/.test(x)), [], cliente);
  }
  // B, con sus 20 cajas justas, se puede juzgar: «puede ser casualidad», no «poca base».
  assert.deepEqual(renglonesDe(correr(db, 'ficha', { cliente: 'B' }), /^FILA MELON/), ['FILA MELON · VERDE X UNIDAD · UNIDAD 20 0 20 · 3 sem. '
    + '$ 37.100 $ 37.100 100,0 100,0 a 100,0 +$ 0 Puede ser casualidad']);
  // El índice, con cada fórmula, y el Mercado Central: empatados en 100, van en orden alfabético. B, «Dudoso» como los
  // demás (que el Mercado Central les queda lejos), no «poca base».
  for (const formula of ['paasche', 'laspeyres', 'fisher', 'cpd']) {
    assert.deepEqual(renglonesDe(correr(db, 'indice', { formula }), /^FILA \d/).map((x) => x.split(' 100,0 ')[0]),
      ['FILA 1 CLIENTE A', 'FILA 2 CLIENTE B', 'FILA 3 CLIENTE C', 'FILA 4 CLIENTE D'], formula);
  }
  assert.deepEqual(renglonesDe(correr(db, 'mcba', {}), /^FILA \d/), ['A', 'B', 'C', 'D'].map((k, i) => 'FILA ' + (i + 1) + ' CLIENTE ' + k
    + ' 100,0 133% +$ 0 0% Dudoso'));
  // El pareto: la clase B (B solo, con 20 cajas justas) se compara con la A, «puede ser casualidad», y paga «0,0% más»,
  // «de más: $ 0». También contra los elegidos.
  for (const q of [{}, { base: 'elegidos', clientes: 'A,B,C' }]) {
    const p = correr(db, 'pareto', q);
    assert.deepEqual(renglonesDe(p, /^FILA B /).map((x) => x.split(' — ')[0]),
      ['FILA B 1 12% 100,0 (0,0% contra A), margen 100,0 a 100,0 · puede ser casualidad'], JSON.stringify(q));
    assert.deepEqual(renglonesDe(p, /^SVG pagan/).sort(), ['SVG pagan 0,0% más que A', 'SVG pagan 0,0% más que B'], JSON.stringify(q));
    assert.ok(renglonesDe(p, /^TIP Clase B/)[0].includes(' / Pagaron de más: $ 0 (contra el precio de A) / '), JSON.stringify(q));
  }
});

// ── una cartera al azar, a precio de lista ─────────────────────────────────────────────────
// Ocho clientes (A a H), diez semanas desde el 28/9. Casi todas las semanas, cada uno se lleva de 1 a 500 melones a
// $ 5.300, a veces en consignación; y casi la mitad de las veces devuelve todo o una parte, en dos o tres remitos, el
// mismo día, a los dos días o a la semana. La misma semilla da siempre la misma cartera.
const azar = (a) => () => {
  a |= 0; a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const masDias = (f, d) => { const x = new Date(f + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
function carteraALista(semilla) {
  const rnd = azar(semilla * 7919 + 4), ent = (a, b) => a + Math.floor(rnd() * (b - a + 1)), f = [];
  for (const k of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
    for (let s = 0; s < 10; s++) {
      if (rnd() < 0.22) continue;
      const u = ent(1, 500), precio = rnd() < 0.15 ? 0 : 5300, fecha = masDias(masDias('2026-09-28', 7 * s), ent(0, 2));
      const partida = String(7000 + ent(0, 3));
      f.push(R(k, VERDE, u, precio, { fecha, partida }));
      if (rnd() < 0.45) {
        const total = rnd() < 0.5 ? u : ent(1, u), partes = ent(2, 3), cortes = [];
        let resto = total;
        for (let i = 0; i < partes - 1 && resto > 1; i++) { const c = ent(1, resto - 1); cortes.push(c); resto -= c; }
        cortes.push(resto);
        const fd = masDias(fecha, [0, 2, 7][ent(0, 2)]);
        for (const c of cortes) f.push(R(k, VERDE, -c, precio, { fecha: fd, total: -c * precio, partida }));
      }
    }
  }
  return f;
}
// Los mismos remitos, con los de cada día cargados en otro orden.
function barajar(f, rnd) {
  const porDia = new Map();
  for (const r of f) { if (!porDia.has(r.fecha)) porDia.set(r.fecha, []); porDia.get(r.fecha).push(r); }
  const out = [];
  for (const d of [...porDia.keys()].sort()) {
    const xs = porDia.get(d).slice();
    for (let i = xs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [xs[i], xs[j]] = [xs[j], xs[i]]; }
    out.push(...xs);
  }
  return out;
}

test('una cartera al azar a precio de lista: nadie paga distinto, así que nadie es «Firme» ni «pagó de menos», en los empates va el orden de siempre, y la semana que uno devolvió todo «no llevó»', () => {
  for (const [nombre, f] of [['1', carteraALista(1)], ['1 en otro orden', barajar(carteraALista(1), azar(104729))], ['2', carteraALista(2)]]) {
    const db = preparar(f);
    const ids = clusters(db, [['SUPER', ['A', 'C', 'E', 'G']], ['RESTO', ['B', 'D', 'F', 'H']]]);
    const porClusters = { unidad: 'clusters', clusters: ids.join(',') };
    const dice = [];
    const pedir = (h, q = {}) => { const L = leible(correr(db, h, q)); dice.push(...L.map((x) => h + ' ' + JSON.stringify(q) + ' · ' + x)); return L; };
    const y = (re) => dice.filter((x) => re.test(x));
    // Nadie pagó de menos: ni «−$ 0», ni «−0,0», ni «de menos: $ 0», ni «0,0% menos».
    for (const q of [{}, { momento: 'dia' }]) { pedir('matriz', q); pedir('calor', q); }
    for (const formula of ['paasche', 'laspeyres', 'fisher', 'cpd']) pedir('indice', { formula });
    pedir('evolucion'); pedir('evolucion', porClusters); pedir('lote'); pedir('lote', { vista: 'clientes' });
    assert.deepEqual(y(/−\$ 0(?![\d.,])|−0,0(?!\d)|de menos: \$ 0(?![\d.,])|\$ 0 menos|0,0% menos/), [], nombre);
    // Con el margen de 100,0 a 100,0, nadie es «Firme» en la matriz ni en el índice, nadie «se viene quedando atrás» y
    // nadie «viene subiendo».
    assert.deepEqual(y(/^(matriz|indice) .* · FILA .* Firme$/), [], nombre);
    assert.deepEqual(y(/^evolucion .* · KPI (Para llamar|Vienen subiendo) = [1-9]/), [], nombre);
    // Los clientes del lote, todos en 100: en orden alfabético.
    const lote = y(/^lote \{"vista":"clientes"\} · FILA CLIENTE . \d+ [\d.]+ b\. \(/).map((x) => x.split(' · FILA ')[1].slice(0, 9));
    assert.ok(lote.length > 3, nombre + ': ' + lote.length);
    assert.deepEqual(lote, lote.slice().sort(), nombre);
    // El cara a cara por mes, por clientes y por clusters: nadie pagó más ni menos que nadie, y los que tienen con quién
    // compararse van de más a menos bultos.
    for (const q of [{ momento: 'mes' }, { momento: 'mes', ...porClusters }]) {
      const filas = pedir('cara', q).map((x) => /^FILA \d+ (.+?) (\d+) \d+ \(\d+%\) (\d+) de (\d+) (\d+) de \d+ (\d+) (\d+)/.exec(x)).filter(Boolean);
      assert.ok(filas.length >= 2, nombre + ' ' + JSON.stringify(q));
      assert.deepEqual(filas.filter((m) => m[3] !== '0' || m[5] !== '0' || m[6] !== '0' || m[7] !== '0').map((m) => m[0]), [], nombre);
      const q2 = filas.filter((m) => m[4] !== '0').map((m) => +m[2]);
      assert.deepEqual(q2, q2.slice().sort((a, b) => b - a), nombre + ' ' + JSON.stringify(q));
    }
    // El calor, semana por semana: la semana en que un cliente devolvió todo lo que se llevó (o más, de la semana
    // anterior), «no llevó»; si le quedó algo, sí. Se cuenta en melones, que son enteros.
    const neto = new Map();
    for (const r of f) {
      const d = new Date(r.fecha + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
      const k = r.clave + ' ' + d.toISOString().slice(8, 10).replace(/^0/, '') + '/' + d.toISOString().slice(5, 7).replace(/^0/, '');
      neto.set(k, (neto.get(k) || 0) + r.cantidad);
    }
    const semanas = pedir('calor', { familia: 'MELON', producto: VERDE }).map((x) => /^TIP CLIENTE (.) · semana del (\d+\/\d+) al \d+\/\d+ \/ (.*)/.exec(x)).filter(Boolean);
    assert.ok(semanas.length > 40, nombre + ': ' + semanas.length);
    const mal = semanas.filter((m) => neto.has(m[1] + ' ' + m[2]) && (neto.get(m[1] + ' ' + m[2]) <= 0) !== m[3].startsWith('No llevó en lo que se está mirando'));
    assert.deepEqual(mal.map((m) => m[0]), [], nombre);
  }
});

test('otra cartera al azar a precio de lista, con el Mercado Central de sus diez semanas: día por día, ni el índice con cada fórmula ni el Mercado Central dicen «Firme» ni «−$ 0»', () => {
  // Un empate de precio, no de volumen: en algunos días, el margen del índice (de 100,0 a 100,0) y lo que se pagó contra
  // el Mercado Central quedaban a un pelo de lo justo.
  const db = preparar(carteraALista(14));
  mcba(db, Array.from({ length: 10 }, (_, s) => masDias('2026-09-28', 7 * s)));
  const dice = [];
  for (const formula of ['paasche', 'laspeyres', 'fisher', 'cpd']) dice.push(...leible(correr(db, 'indice', { formula, momento: 'dia' })).map((x) => 'indice ' + formula + ' · ' + x));
  dice.push(...leible(correr(db, 'mcba', { momento: 'dia' })).map((x) => 'mcba · ' + x));
  assert.ok(dice.filter((x) => /^mcba · FILA \d/.test(x)).length >= 6, 'el Mercado Central tiene que comparar');
  assert.deepEqual(dice.filter((x) => /· FILA .* Firme$|−\$ 0(?![\d.,])|de menos: \$ 0(?![\d.,])/.test(x)), []);
});

test('el corredor por producto: la semana en que se devolvió todo lo que se llevó, «Sin precio» dice «—», no un porcentaje', () => {
  // K se lleva 1 + 5 melones con precio y devuelve los 6 la misma semana. La semana siguiente, cuatro clientes con
  // precio le dan corredor al producto.
  const f = [R('K', VERDE, 1, 5300, { fecha: '2026-12-01' }), R('K', VERDE, 5, 5300, { fecha: '2026-12-01' }), R('K', VERDE, -6, 5300, { fecha: '2026-12-02' })];
  for (const [k, u, p] of [['A', 70, 5300], ['B', 140, 5200], ['C', 210, 5400], ['D', 105, 5300]]) f.push(R(k, VERDE, u, p, { fecha: '2026-12-08' }));
  for (const eq of [true, false]) {
    const fila = renglonesDe(correr(preparar(f, { eq }), 'corredor', { vista: 'productos' }), /^FILA MELON · VERDE X UNIDAD sem\. 30\/11 /);
    assert.equal(fila.length, 1, 'eq ' + eq);
    assert.ok(!fila[0].includes('%'), fila[0]);
  }
});

test('en el lote, dos que pagaron lo mismo por bulto quedan empatados: el renglón va por orden y el mínimo y el máximo nombran a los dos', () => {
  // Partida 8888 a $ 810 el melón ($ 5.670 la caja). M se lleva 84 melones (12 cajas) en tres remitos, 2 + 58 + 24, y
  // N los 84 de una vez. Sumando séptimos, lo de M da un pelo más de 12 cajas: dividido, $ 5.669,999…
  const o = { fecha: '2026-12-03', partida: '8888' };
  const d = correr(preparar([2, 58, 24].map((a) => R('M', VERDE, a, 810, o)).concat([R('N', VERDE, 84, 810, o)])), 'lote', {});
  assert.deepEqual(renglonesDe(d, /^FILA 8888 /), ['FILA 8888 · 3/12 MELON · VERDE X UNIDAD CLIENTE M 0,0% CLIENTE N 0,0% 24 $ 5.670 $ 5.670 0,0% Por cliente']);
  const globitos = [...String(d.tabla).matchAll(/(?:title|data-tip)="([^"]*)"/g)].map((m) => sinTags(m[1])).filter((x) => /CLIENTE/.test(x));
  assert.deepEqual(globitos, ['CLIENTE M, CLIENTE N', 'CLIENTE M, CLIENTE N']);
  // Y con una EQ que divide por un número con decimales: la uva por caja ÷13,3333. En la partida 7777, A y B pagan
  // $ 65.000 la caja y C $ 61.000. El precio justo por bulto pasado (4.875,0121875…) no es redondo: cerrar el cociente no
  // alcanza, y lo de B en 4 + 6 cajas (133,33299999999997 bultos contra los 133,333 de A) lo dejaba un pelo arriba, 1,8e-12:
  // más que una billonésima, por eso la tolerancia va en proporción al precio. El renglón va por clave aunque B llegue
  // primero, y el máximo nombra a los dos, se carguen como se carguen.
  const U = { fecha: '2026-11-03', partida: '7777', familia: 'UVA', envase: 'CAJA' };
  const DOS = 'CLIENTE A +2,1% CLIENTE B +2,1% CLIENTE C -4,2% 400 $ 4.575 $ 4.875 6,3%';
  for (const [as, bs, esperado] of [[[10], [4, 6], DOS], [[10], [6, 4], DOS], [[4, 6], [10], DOS], [[10], [10], DOS],
    [[10], [30], 'CLIENTE A +1,2% CLIENTE B +1,2% CLIENTE C -5,0% 667 $ 4.575 $ 4.875 6,2%']]) {
    const caso = 'A en ' + as.join(' + ') + ', B en ' + bs.join(' + ');
    const db = base([...bs.map((u) => R('B', 'UVA RACIMO', u, 65000, U)), ...as.map((u) => R('A', 'UVA RACIMO', u, 65000, U)), R('C', 'UVA RACIMO', 10, 61000, U)]);
    poner(db, { familia: 'UVA', producto: 'UVA RACIMO', op: '/', n: 13.3333 });
    const d2 = correr(db, 'lote', {});
    assert.deepEqual(renglonesDe(d2, /^FILA 7777 /), ['FILA 7777 · 3/11 UVA · UVA RACIMO ' + esperado + ' Por cliente'], caso);
    const g2 = [...String(d2.tabla).matchAll(/(?:title|data-tip)="([^"]*)"/g)].map((m) => sinTags(m[1])).filter((x) => /CLIENTE/.test(x));
    assert.deepEqual(g2, ['CLIENTE C', 'CLIENTE A, CLIENTE B'], caso);
  }
});

test('los desplegables y los colores del Mercado Central: a igual volumen redondo van por nombre, partido en remitos o de una vez', () => {
  // AMARILLO lleva 15 cajas justas. VERDE (×7), 105 melones = 15 cajas: en tres remitos, 2 + 76 + 27, que sumando
  // séptimos dan un pelo más de 15, o en uno solo; su primer remito llega antes que el AMARILLO, que por nombre va primero.
  // Y KIWI, 30 bultos, como toda la familia MELON, que sumada en ese orden (2 melones, el AMARILLO, 76 y 27) también da
  // un pelo más de 30.
  const filas = (verde) => [R('A', VERDE, verde[0], 760, { fecha: '2026-12-01' }), R('B', AMARILLO, 15, 31000, { fecha: '2026-12-01', envase: 'CAJA 13 KG' })].concat(
    verde.slice(1).map((a) => R('A', VERDE, a, 760, { fecha: '2026-12-01' })),
    [R('D', 'SUELTA', 30, 4000, { fecha: '2026-12-01', familia: 'KIWI', envase: 'CAJA' })]);
  const lado = (verde) => {
    const db = preparar(filas(verde));
    db.prepare('INSERT INTO sg_precios_kg (item, kg) VALUES (?, 13)').run('MELON|' + AMARILLO);
    const d = correr(db, 'matriz', { familia: 'MELON' });
    correr(db, 'mcba', { ver: 'semanas', familia: 'MELON' });   // crea las tablas del Mercado Central
    mcba(db);
    const m = correr(db, 'mcba', { ver: 'semanas', familia: 'MELON' });
    return { familias: d.familias, productos: d.productos, colores: (m.leyenda || []).filter((x) => !/Hueco/.test(x.t || '')).map((x) => x.t + ' = ' + x.color) };
  };
  const partido = lado([2, 76, 27]);
  assert.deepEqual(partido.productos, [{ v: AMARILLO, n: 15 }, { v: VERDE, n: 15 }]);
  assert.deepEqual(partido.familias.slice(0, 2), [{ v: 'KIWI', n: 30 }, { v: 'MELON', n: 30 }]);
  assert.deepEqual(partido.colores, [AMARILLO + ' · CAJA 13 KG = ' + A.COLOR.serie[0], VERDE + ' = ' + A.COLOR.serie[1]]);
  assert.deepEqual(partido, lado([105]));
});

test('el cara a cara, «Producto por producto»: a igual volumen redondo, los productos van por nombre, se sumen como se sumen los remitos', () => {
  // A y B llevan 20 cajas de melón verde (×7) y 20 bandejas de uva sin EQ. A, sus 140 melones en tres remitos: 1 + 129 + 10
  // da, sumando séptimos, 19,999999999999996 cajas, y 1 + 10 + 129, 20. En exacto empatan con la uva, que llega antes: va
  // primero el melón, por nombre.
  const D = { fecha: '2026-11-03' }, UVA = { ...D, familia: 'UVA', envase: 'BANDEJA' };
  for (const partes of [[1, 129, 10], [1, 10, 129]]) {
    const L = leible(correr(preparar([R('A', 'UVA RACIMO', 20, 2000, UVA), R('B', 'UVA RACIMO', 20, 2150, UVA)].concat(
      partes.map((u) => R('A', VERDE, u, 750, D)), [R('B', VERDE, 140, 790, D)])), 'cara', {}));
    assert.deepEqual(L.filter((x) => /^FILA CLIENTE/.test(x)),
      ['FILA CLIENTE B CLIENTE A +5,9% 2 40 Poca base MELON · VERDE X UNIDAD: +5% (1) UVA · UVA RACIMO: +8% (1)'], partes.join(' + '));
  }
});

test('el Mercado Central: el aviso de lo que no tiene kilos nombra a los de más bultos y, a igual volumen redondo, va por nombre', () => {
  // Sin kilos por bulto: uva 30 bandejas, pera 25 cajones, y empatados en 20 el melón verde (×7: 140 melones en tres
  // remitos) y el zapallo (20 bolsas, sin EQ). 1 + 129 + 10 melones da 19,999999999999996 cajas y 1 + 10 + 129, 20. El aviso
  // nombra tres: va el melón, por nombre, aunque llegue después del zapallo. El amarillo tiene kilos (13 KG en el envase):
  // está puesto al lado del mercado.
  const D = { fecha: '2026-11-03' };
  for (const partes of [[1, 129, 10], [1, 10, 129]]) {
    const db = base([R('A', AMARILLO, 30, 26000, { ...D, envase: 'CAJA 13 KG' }), R('B', AMARILLO, 30, 27000, { ...D, envase: 'CAJA 13 KG' }),
      R('A', 'UVA RACIMO', 30, 2100, { ...D, familia: 'UVA', envase: 'BANDEJA' }), R('B', 'PERA WILLIAMS', 25, 9000, { ...D, familia: 'PERA', envase: 'CAJON' }),
      R('B', 'ANCO', 20, 4000, { ...D, familia: 'ZAPALLO', envase: 'BOLSA' }), ...partes.map((u) => R('A', VERDE, u, 760, D))]);
    poner(db, X7);
    mcba(db, ['2026-11-02']);
    for (const q of [{}, { ver: 'semanas' }]) {
      const aviso = renglonesDe(correr(db, 'mcba', q), /^AVISO .*no tienen los kilos por bulto/);
      assert.equal(aviso.length, 1, partes.join(' + ') + ' ' + JSON.stringify(q));
      assert.ok(aviso[0].includes('(4 productos; los de más bultos: UVA · UVA RACIMO, PERA · PERA WILLIAMS, MELON · VERDE X UNIDAD)'), aviso[0]);
    }
  }
});

test('el pareto por familia, en bultos: a igual volumen redondo, las familias van por nombre', () => {
  // Melón verde (×7) entre A, B y C contra otra familia sin EQ con 20 bultos (D 12 y E 8). 59 + 57 + 24 melones dan,
  // sumando séptimos, 19,999999999999996 cajas, y 58 + 57 + 25, 20,000000000000004: en exacto, 20 contra 20 las dos veces.
  const D = { fecha: '2026-11-03' };
  for (const [partes, otra, orden] of [[[59, 57, 24], 'UVA', ['MELON', 'UVA']], [[58, 57, 25], 'DURAZNO', ['DURAZNO', 'MELON']],
    [[60, 50, 30], 'UVA', ['MELON', 'UVA']]]) {
    const J = { ...D, familia: otra, envase: 'JAULA' };
    const L = leible(correr(preparar(partes.map((u, i) => R('ABC'[i], VERDE, u, 760, D)).concat([R('D', otra + ' COMUN', 12, 3000, J),
      R('E', otra + ' COMUN', 8, 3100, J)])), 'pareto', { volumen: 'bultos' }));
    assert.deepEqual(L.filter((x) => /^FILA (MELON|UVA|DURAZNO) /.test(x)).map((x) => x.split(' ')[1]), orden, partes.join(' + '));
    assert.ok(L.includes('FILA Cliente En total ' + orden.join(' ')), partes.join(' + '));
  }
});

test('el Mercado Central: el que paga justo el piso por kilo no está «debajo de lo más barato», aunque los kilos de la EQ tengan resto', () => {
  // A paga justo $ 1.800 el kilo, lo más barato del mercado esa semana; B, más. Con la EQ, los kilos del renglón son
  // (c / k) × (kg × k): la uva ÷13,3333 con 0,5 kg la bandeja da 5,000000000000001 kg y el melón ×7 con 2 kg,
  // 116,00000000000001; lo pagado por kilo, 1.799,9999999999998. Con la EQ y sin ella.
  const D = { fecha: '2026-11-03' };
  const CASOS = [{ fam: 'UVA', prod: 'UVA RACIMO', env: 'BANDEJA', kg: 0.5, op: '/', n: 13.3333, a: [10, 900], b: [10, 1000] },
    { fam: 'MELON', prod: VERDE, env: 'UNIDAD', kg: 2, op: 'x', n: 7, a: [58, 3600], b: [30, 4000] }];
  for (const c of CASOS) for (const eq of [true, false]) {
    const o = { ...D, familia: c.fam, envase: c.env };
    const db = base([R('A', c.prod, c.a[0], c.a[1], o), R('B', c.prod, c.b[0], c.b[1], o)]);
    if (eq) poner(db, { familia: c.fam, producto: c.prod, op: c.op, n: c.n });
    db.prepare('INSERT INTO sg_precios_kg (item, kg) VALUES (?, ?)').run(c.fam + '|' + c.prod, c.kg);
    mcba(db, ['2026-11-02'], c.fam);
    for (const q of [{}, { ver: 'semanas' }]) {
      const caso = c.fam + (eq ? ' con EQ ' : ' sin EQ ') + JSON.stringify(q), L = leible(correr(db, 'mcba', q));
      assert.deepEqual(L.filter((x) => /^KPI Debajo de lo más barato/.test(x)).map((x) => x.split(' · ')[0]), ['KPI Debajo de lo más barato = 0%'], caso);
      assert.deepEqual(L.filter((x) => /debajo de lo más barato del Mercado Central:/.test(x)), [], caso);
    }
  }
});

test('un precio justo en el triple (o en el tercio) de lo que se pagó esa semana no es raro: con la EQ tampoco, se parta como se parta', () => {
  // La regla es MÁS del triple o MENOS de un tercio de la mediana del producto, envase y semana: el justo queda adentro.
  // Con la EQ el precio por bulto pasado es lo cobrado / (cantidad / k): 17 melones ×7 a $ 2.100 dan 14.700,000000000002
  // contra 3 × 4.900; 3 bandejas ÷13,3333 a $ 700, 52,50013125032813 contra 157,50039375098441 / 3 = 52,50013125032814.
  // Los dos quedaban «raros»: afuera del precio en todas las herramientas, con el aviso de error de carga.
  const D = { fecha: '2026-11-03' }, U = { ...D, familia: 'UVA', envase: 'BANDEJA' }, UVA = 'UVA RACIMO';
  const CASOS = [
    { t: 'melón ×7, C al triple en un remito', e: X7, f: () => [R('A', VERDE, 1, 700, D), R('B', VERDE, 1, 700, D), R('C', VERDE, 17, 2100, D)] },
    { t: 'melón ×7, C al triple en 10 + 7', e: X7, f: () => [R('A', VERDE, 1, 700, D), R('B', VERDE, 1, 700, D), R('C', VERDE, 10, 2100, D), R('C', VERDE, 7, 2100, D)] },
    { t: 'uva ÷13,3333, C al tercio', e: { familia: 'UVA', producto: UVA, op: '/', n: 13.3333 },
      f: () => [R('A', UVA, 1, 2100, U), R('B', UVA, 1, 2100, U), R('C', UVA, 3, 700, U)] },
  ];
  for (const c of CASOS) for (const eq of [true, false]) {
    const db = base(c.f());
    if (eq) poner(db, c.e);
    const caso = c.t + (eq ? ' con EQ' : ' sin EQ');
    assert.deepEqual(contexto(db).raros.map((r) => r.clave), [], caso);
    const L = leible(correr(db, 'matriz', {}));
    assert.deepEqual(L.filter((x) => /\braros?\b/.test(x)), [], caso);
    assert.ok(L.includes('KPI Clientes en la matriz = 3 · todos los que tienen precio'), caso + ': ' + L.filter((x) => /^KPI Clientes/.test(x)));
  }
});

test('el Mercado Central: el que tiene justo el 25% de sus kilos debajo de lo más barato no tiene «más del 25%», aunque los kilos de la EQ tengan resto', () => {
  // A vende 29 melones a $ 3.000 (1.500 el kilo, debajo del piso de 1.800) y 1 + 86 a $ 4.000: 58 kg debajo de 232, el 25%
  // justo. Con la EQ, los kilos del renglón de 29 son (29 / 7) × 14 = 58,00000000000001, y la parte, 0,25000000000000006:
  // el KPI salía en rojo y la nota lo nombraba «con más del 25%… (25%)». B, 100 melones a $ 4.200. Con la EQ y sin ella, y
  // con los 29 en dos remitos.
  const D = { fecha: '2026-11-03' };
  for (const [eq, debajo] of [[true, [29]], [true, [10, 19]], [false, [29]]]) for (const conB of [false, true]) {
    const f = [...debajo.map((u) => R('A', VERDE, u, 3000, D)), R('A', VERDE, 1, 4000, D), R('A', VERDE, 86, 4000, D)];
    if (conB) f.push(R('B', VERDE, 100, 4200, D));
    const db = preparar(f, { eq });
    mcba(db, ['2026-11-02']);
    const caso = (eq ? 'con EQ, ' : 'sin EQ, ') + debajo.join(' + ') + (conB ? ', con B' : '');
    for (const q of [{}, { ver: 'semanas' }]) {
      const d = correr(db, 'mcba', q);
      assert.deepEqual(d.kpis.filter((k) => /^Debajo/.test(k.t)).map((k) => k.v + ' «' + k.tono + '»'), [conB ? '13% «»' : '25% «»'], caso + ' ' + JSON.stringify(q));
      assert.deepEqual(renglonesDe(d, /debajo de lo más barato del Mercado Central:/), [], caso + ' ' + JSON.stringify(q));
    }
  }
});

test('el Mercado Central: el que no tuvo con quién compararse y tiene justo el 25% de sus kilos debajo de lo más barato tampoco entra en «más del 25%»', () => {
  // A lleva sólo melón verde (×7, 2 kg) y nadie más lo lleva esa semana: queda afuera de la comparación, pero sus kilos se
  // ponen al lado del mercado y la nota también lo mira. 29 melones a $ 3.000 (1.500 el kilo, debajo del piso de 1.800) y
  // 1 + 86 a $ 4.000: 58 kg debajo de 232, el 25% justo; con la EQ, los kilos del renglón de 29 dan 58,00000000000001. B y C
  // llevan melón amarillo arriba del piso, y ésos sí se comparan.
  const D = { fecha: '2026-11-03' }, CAJA = { ...D, envase: 'CAJA 13 KG' };
  for (const [eq, debajo] of [[true, [29]], [true, [10, 19]], [false, [29]]]) {
    const db = preparar([...debajo.map((u) => R('A', VERDE, u, 3000, D)), R('A', VERDE, 1, 4000, D), R('A', VERDE, 86, 4000, D),
      R('B', AMARILLO, 20, 26000, CAJA), R('C', AMARILLO, 20, 27000, CAJA)], { eq });
    mcba(db, ['2026-11-02']);
    const caso = (eq ? 'con EQ, ' : 'sin EQ, ') + debajo.join(' + ');
    const d = correr(db, 'mcba', {});
    assert.equal(renglonesDe(d, /^FILA — CLIENTE A — \d+% — 25% Afuera: nadie más llevó lo mismo la misma semana/).length, 1, caso);
    for (const q of [{}, { ver: 'semanas' }]) {
      assert.deepEqual(renglonesDe(correr(db, 'mcba', q), /debajo de lo más barato del Mercado Central:/), [], caso + ' ' + JSON.stringify(q));
    }
  }
});

test('el Mercado Central: la fruta que se vende justo a la moda no es «la que la cartera vende más barata», aunque los kilos de la EQ tengan resto', () => {
  // A vende 29 melones a $ 4.000 (2 kg: $ 2.000 el kilo, la moda justa) y 20 bandejas de uva (0,5 kg, sin EQ) a $ 1.100, el
  // 110% de la moda. Con la EQ, los kilos del renglón de 29 dan 58,00000000000001 y el nivel del melón, 99,99999999999999:
  // salía «la fruta que la cartera vende más barata contra la moda es MELON (100%)». Con la EQ y sin ella, y en dos remitos.
  const D = { fecha: '2026-11-03' }, U = { ...D, familia: 'UVA', envase: 'BANDEJA' };
  for (const [eq, mel] of [[true, [29]], [true, [10, 19]], [false, [29]]]) {
    const db = preparar([...mel.map((u) => R('A', VERDE, u, 4000, D)), R('A', 'UVA RACIMO', 20, 1100, U)], { eq });
    db.prepare('INSERT INTO sg_precios_kg (item, kg) VALUES (?, ?)').run('UVA|UVA RACIMO', 0.5);
    mcba(db, ['2026-11-02']);
    const uva = db.prepare(`INSERT INTO sg_mcba_precios (fecha, fila, especie, variedad, procedencia, envase, kg, calidad, tamano, grado,
        max_bulto, mo_bulto, min_bulto, max_kg, mo_kg, min_kg, promedio) VALUES (?, ?, 'UVA', 'X', 'P', 'BA', 10, 'EL', 'M', '', NULL, NULL, NULL, 2200, 2000, 1800, 0)`);
    for (let i = 0; i < 5; i++) uva.run('2026-11-0' + (2 + i), 100 + i);
    const caso = (eq ? 'con EQ, ' : 'sin EQ, ') + mel.join(' + ');
    const L = leible(correr(db, 'mcba', {}));
    assert.deepEqual(L.filter((x) => /^NOTA \*\*La fruta que la cartera vende más barata/.test(x)), [], caso);
    assert.ok(L.some((x) => /^NOTA \*\*La cartera\*\* vendió al 101% .*Por fruta: MELON 100%, UVA 110%\./.test(x)), caso + ': ' + L.filter((x) => /^NOTA \*\*La cartera/.test(x)));
  }
});

test('los ayudantes del servidor cierran lo que está a un pelo de un número redondo, y nada más', () => {
  // Al millonésimo, y nunca -0.
  assert.equal(A.cerrarSuma(19.999999999999996), 20);
  assert.ok(Object.is(A.cerrarSuma(5.551115123125783e-17), 0) && Object.is(A.cerrarSuma(-5.551115123125783e-17), 0), 'ni -0');
  assert.equal(A.cerrarSuma(1 / 64 + 3e-18 * 1000), 1 / 64, 'al millonésimo: 0,015625 es redondo (×64)');
  // Un número que no está pegado a uno redondo queda como está: 20 melones son 2,857142857142857 cajas.
  assert.equal(A.cerrarSuma(20 / 7), 20 / 7);
  assert.equal(A.cerrarSuma(0.0000005), 0.0000005, 'un bulto de verdad, aunque sea chico');
  // Las proporciones y los índices: 99,99999999999996 es 100 y 0,4999999999999999 es la mitad; un tercio, un tercio.
  assert.deepEqual([A.aRedondo(99.99999999999996), A.aRedondo(0.4999999999999999), A.aRedondo(1 / 3)], [100, 0.5, 1 / 3]);
  // Lo pagado de más o de menos se cierra según la plata de la que sale: 0,0000000001 de $ 1.000.000 es 0.
  assert.ok(Object.is(A.aRedondo(1.1641532182693481e-10, 1e6), 0));
  assert.equal(A.aRedondo(1.1641532182693481e-10), 1.1641532182693481e-10, 'sola, sin la plata de la que sale, no');
  assert.deepEqual([A.aRedondo(NaN), A.aRedondo(Infinity)].map(String), ['NaN', 'Infinity']);
  // Las sumas de un cliente: los bultos se cierran, la plata y los kilos van al millonésimo, y lo remitido es la suma.
  const o = A.cerrarSumas({ q: 9.9e-16, qP: 7.105427357601002e-15, qSin: -1.1102230246251565e-16, qRaro: 0, vv: 1.1641532182693481e-10,
    kg: 1.4210854715202004e-14, nombre: 'X' });
  assert.deepEqual(o, { q: 0, qP: 0, qSin: 0, qRaro: 0, vv: 0, kg: 0, nombre: 'X' });
  assert.deepEqual(A.cerrarSumas({ q: 40, qP: 19.999999999999996, qSin: 20, qRaro: 0 }), { q: 40, qP: 20, qSin: 20, qRaro: 0 });
});

test('20 cajas justas no son «poca base», y la mitad justa con precio no es «provisorio», se sumen como se sumen', () => {
  // X lleva 2 + 115 + 23 melones con precio y Z 50 + 50 + 40: los dos, 140 = 20 cajas, el mínimo para no tener poca
  // base. La última semana los dos se llevan además 140 en consignación: la mitad justa tiene precio (la regla es
  // «MÁS de la mitad sin precio»).
  const f = [];
  LUNES.forEach((l, i) => {
    for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]]) f.push(R(k, VERDE, u, p, { fecha: l }));
    f.push(R('X', VERDE, [2, 115, 23][i], 5250, { fecha: l }), R('Z', VERDE, [50, 50, 40][i], 5250, { fecha: l }));
  });
  f.push(R('X', VERDE, 140, 0, { fecha: '2026-12-02' }), R('Z', VERDE, 140, 0, { fecha: '2026-12-02' }));
  // Y, la mitad justa con bultos que no son redondos: con precio 1 y 12 melones (1/7 + 12/7 = 1,857142857142857), sin
  // precio 13 (13/7 = 1,8571428571428572). Dividido, 0,49999999999999994.
  f.push(R('Y', VERDE, 1, 5250, { fecha: LUNES[2] }), R('Y', VERDE, 12, 5250, { fecha: LUNES[2] }), R('Y', VERDE, 13, 0, { fecha: '2026-12-02' }));
  const db = preparar(f);
  const ctx = contexto(db), pc = A.porCliente(ctx), comp = A.comparables(ctx);
  for (const k of ['X', 'Z']) {
    assert.deepEqual([pc.get(k).q, pc.get(k).qP, pc.get(k).cobPrecio], [40, 20, 0.5], k);
    assert.deepEqual([comp.get(k).qComp, comp.get(k).pocaBase, comp.get(k).provisorio, comp.get(k).solido], [20, false, false, true], k);
  }
  assert.deepEqual([pc.get('Y').cobPrecio, comp.get('Y').cobPrecio, comp.get('Y').provisorio], [0.5, 0.5, false]);
  assert.deepEqual(renglonesDe(correr(db, 'matriz', {}), /^FILA CLIENTE [XZ]/).map((x) => x.split(' ').slice(0, 3).join(' ') + ' · ' + x.split(' ').pop()),
    ['FILA CLIENTE X · Firme', 'FILA CLIENTE Z · Firme']);
  // La ficha de X no avisa que su índice es provisorio.
  assert.deepEqual(renglonesDe(correr(db, 'ficha', { cliente: 'X' }), /provisorio/), []);
});

test('20 cajas justas juzgadas son «Firme» en el corredor y alcanzan para un par del cara a cara; y si todo lo que tiene precio se comparó, nadie «no tuvo con quién»', () => {
  // Los de arriba, X y Z, y más clientes chicos con partes que no son redondas: M (12, 1 y 8 melones), N (7 por
  // semana), Y, W (20 con precio y 29 en consignación) y V (5 en consignación que devuelve, y 3 + 11 con precio). Dos
  // clusters, y todo lo que tiene precio se compara con alguien.
  const f = [];
  LUNES.forEach((l, i) => {
    for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]]) f.push(R(k, VERDE, u, p, { fecha: l }));
    f.push(R('X', VERDE, [2, 115, 23][i], 5250, { fecha: l }), R('Z', VERDE, [50, 50, 40][i], 5250, { fecha: l }));
    f.push(R('M', VERDE, [12, 1, 8][i], 5300, { fecha: l }), R('N', VERDE, 7, 5300, { fecha: l }));
  });
  f.push(R('X', VERDE, 140, 0, { fecha: '2026-12-02' }), R('Z', VERDE, 140, 0, { fecha: '2026-12-02' }));
  f.push(R('Y', VERDE, 1, 5250, { fecha: LUNES[2] }), R('Y', VERDE, 12, 5250, { fecha: LUNES[2] }), R('Y', VERDE, 13, 0, { fecha: '2026-12-02' }));
  f.push(R('W', VERDE, 20, 5200, { fecha: LUNES[1] }), R('W', VERDE, 29, 0, { fecha: LUNES[2] }));
  f.push(R('V', VERDE, 5, 0, { fecha: LUNES[1] }), R('V', VERDE, -5, 0, { fecha: '2026-11-25' }), R('V', VERDE, 3, 5300, { fecha: LUNES[1] }),
    R('V', VERDE, 11, 5300, { fecha: LUNES[2] }));
  const db = preparar(f);
  mcba(db);
  const ids = clusters(db, [['SUPER', ['A', 'C', 'M', 'V', 'X', 'Z']], ['RESTO', ['B', 'D', 'N', 'W', 'Y']]]);
  // El corredor juzga los 20 bultos con precio de X: le alcanzan para ser «Firme».
  assert.deepEqual(renglonesDe(correr(db, 'corredor', {}), /^FILA CLIENTE X /), ['FILA CLIENTE X 20 0% 100% 0% 0% — 99,1 98,5 a 99,6 Firme']);
  // En el cara a cara, A y X tienen base: 20 bultos o más de cada lado.
  const cara = correr(db, 'cara', {});
  assert.deepEqual(renglonesDe(cara, /^FILA CLIENTE A CLIENTE X /), ['FILA CLIENTE A CLIENTE X +1,0% 3 20 Firme: entre +1% y +1% MELON · VERDE X UNIDAD: +1% (3)']);
  assert.deepEqual(renglonesDe(cara, /^KPI Pares con base/), ['KPI Pares con base = 7 de 28 · 20 con poca base · 1 sin nada en común']);
  // Todo lo que tiene precio se comparó: ni el calor ni la ficha del cluster dicen que «0 bultos con precio no tuvieron
  // con quién compararse».
  const nadie = /(^|\/ )0 bultos con precio no tuvieron/;
  assert.deepEqual(renglonesDe(correr(db, 'calor', { unidad: 'clusters', clusters: ids.join(',') }), nadie), []);
  for (const id of ids) {
    assert.deepEqual(renglonesDe(correr(db, 'ficha', { unidad: 'clusters', clusters: ids.join(','), cliente: 'cl:' + id }), nadie), [], 'cl:' + id);
  }
});

test('la mitad justa con precio no es «provisorio» ni «falta liquidar» en ninguna herramienta, aunque las cajas no sean redondas', () => {
  // W lleva con precio 1, 114 y 30 melones, uno por semana (145 = 20,71 cajas), y 145 en consignación: la mitad justa.
  // Sumando séptimos, la parte con precio da 0,4999999999999999. V lleva 40, 50 y 61 con precio y 151 en consignación
  // la última semana: lo sin liquidar da 0,5000000000000001. La regla es «más de la mitad».
  const f = [];
  LUNES.forEach((l, i) => {
    for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]]) f.push(R(k, VERDE, u, p, { fecha: l }));
    f.push(R('W', VERDE, [1, 114, 30][i], 5200, { fecha: l }), R('V', VERDE, [40, 50, 61][i], 5250, { fecha: l }));
  });
  f.push(R('W', VERDE, 145, 0, { fecha: '2026-12-01' }), R('V', VERDE, 151, 0, { fecha: LUNES[2] }));
  const db = preparar(f);
  mcba(db);
  const MAL = /[Pp]rovisorio|falta precio|[Ff]alta liquidar|mucho sin liquidar/;
  const malos = [];
  // En las herramientas, los renglones que nombran a W o a V; en sus fichas, el renglón de su producto (en total: una
  // semana sola sí puede ser provisoria) y las fichas de arriba.
  for (const h of ['calor', 'corredor', 'evolucion', 'mcba', 'pareto']) {
    for (const q of [{}, { momento: 'dia' }, { momento: 'mes' }, { momento: 'periodo' }, { clientes: 'W,V' }]) {
      malos.push(...renglonesDe(correr(db, h, q), new RegExp('CLIENTE [WV]\\b.*(' + MAL.source + ')')).map((x) => h + ' ' + JSON.stringify(q) + ' · ' + x.slice(0, 160)));
    }
  }
  for (const cliente of ['W', 'V']) {
    for (const q of [{}, { momento: 'dia' }, { momento: 'mes' }]) {
      malos.push(...renglonesDe(correr(db, 'ficha', { ...q, cliente }), new RegExp('^(FILA (MELON|VERDE)|KPI).*(' + MAL.source + ')')).map((x) => 'ficha ' + cliente + ' · ' + x.slice(0, 160)));
    }
  }
  assert.deepEqual(malos, []);
  // Y en el pareto, si W solo es la clase A, la clase tampoco es «provisorio».
  const g = [];
  LUNES.forEach((l, i) => {
    for (const [k, u, p] of [['A', 5, 5300], ['B', 4, 4900], ['C', 3, 5400], ['D', 2, 5000]]) g.push(R(k, VERDE, u, p, { fecha: l }));
    g.push(R('W', VERDE, [1, 114, 30][i], 5250, { fecha: l }));
  });
  g.push(R('W', VERDE, 145, 0, { fecha: '2026-12-01' }));
  assert.deepEqual(renglonesDe(correr(preparar(g), 'pareto', {}), /^KPI Los A contra/), ['KPI Los A contra B y C = +1,7% · pagan más por lo mismo · firme']);
  // Y una semana sola, en la ficha: W lleva 20 melones con precio una semana y, la siguiente, 1, 114 y 30 con precio el
  // lunes, el martes y el miércoles, y 145 en consignación el jueves. Esa semana tiene la mitad justa con precio: su punto
  // no es «provisorio». Con la EQ y sin ella.
  const s = [];
  LUNES.forEach((l) => { for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]]) s.push(R(k, VERDE, u, p, { fecha: l })); });
  s.push(R('W', VERDE, 20, 5200, { fecha: LUNES[1] }), R('W', VERDE, 1, 5200, { fecha: '2026-11-30' }), R('W', VERDE, 114, 5200, { fecha: '2026-12-01' }),
    R('W', VERDE, 30, 5200, { fecha: '2026-12-02' }), R('W', VERDE, 145, 0, { fecha: '2026-12-03' }));
  for (const eq of [true, false]) {
    const d = correr(preparar(s, { eq }), 'ficha', { cliente: 'W' });
    assert.ok(renglonesDe(d, /^TIP Semana del 30\/11/).length >= 1, 'no está el punto de la semana');
    assert.deepEqual(renglonesDe(d, /[Pp]rovisorio|más de la mitad/), [], eq ? 'con EQ' : 'sin EQ');
  }
});

test('el corredor: 30 cajas justas de los demás alcanzan para juzgar, y lo juzgado con la semana anterior, si es el 20% justo, va como nota', () => {
  // La semana del 30/11, A, B, C y D compran con precio 110 + 20 + 53 + 27 = 210 melones: 30 cajas justas. K compra 50:
  // se lo juzga contra el corredor de los demás.
  const db = preparar([['A', 110, 5200], ['B', 20, 5300], ['C', 53, 5400], ['D', 27, 5500], ['K', 50, 5350]]
    .map(([k, u, p]) => R(k, VERDE, u, p, { fecha: '2026-11-30' })));
  const k = renglonesDe(correr(db, 'corredor', {}), /^FILA CLIENTE K/);
  assert.equal(k.length, 1);
  assert.doesNotMatch(k[0], /no llegaron a 30 bultos/);
  assert.match(k[0], /^FILA CLIENTE K 7 /);
  // La semana del 23/11 todos (A, B, C, D, K) y la del 30/11, A, B y K, que se juzgan con las dos semanas sumadas. Lo de la
  // primera semana es 4 veces lo de la segunda: lo juzgado con la anterior es el 20% justo. Sin la EQ, nota; con la EQ, igual.
  const w1 = { A: 399, B: 440, C: 154, D: 229, K: 442 }, w2 = { A: 133, B: 172, K: 111 };
  const P = { A: 5200, B: 5300, C: 5400, D: 5500, K: 5350 };
  const f = Object.entries(w1).map(([c, u]) => R(c, VERDE, u, P[c], { fecha: '2026-11-23' }))
    .concat(Object.entries(w2).map(([c, u]) => R(c, VERDE, u, P[c], { fecha: '2026-11-30' })));
  for (const eq of [true, false]) {
    const d = correr(preparar(f, { eq }), 'corredor', {});
    assert.deepEqual(renglonesDe(d, /^(AVISO|NOTA) .*semana anterior sumada/).map((x) => x.split(' ')[0]), ['NOTA'], eq ? 'con EQ' : 'sin EQ');
  }
  // Con la semana anterior también alcanzan 30 cajas justas: esta semana A lleva 2 melones y B 115; la anterior, C 23 y D
  // 70 (210 = 30 cajas; sumando séptimos, 29,999999999999996). K lleva 70 esta semana y se lo juzga con las dos.
  const dos = [R('A', VERDE, 2, 5300, { fecha: LUNES[1] }), R('B', VERDE, 115, 4900, { fecha: LUNES[1] }),
    R('C', VERDE, 23, 5400, { fecha: LUNES[0] }), R('D', VERDE, 70, 5000, { fecha: LUNES[0] }), R('K', VERDE, 70, 5150, { fecha: LUNES[1] })];
  assert.deepEqual(renglonesDe(correr(preparar(dos), 'corredor', {}), /^KPI Debajo del piso/),
    ['KPI Debajo del piso = 0% · 0 de 10 bultos juzgados; a uno que paga como los demás le toca alrededor de 1 de cada 4']);
});

test('la línea del volumen de la matriz: dos clientes con los mismos bultos quedan los dos en la línea, igual que sin la EQ', () => {
  // B y C llevan 1.060 melones cada uno en el período, repartidos distinto: B 407 + 168 + 485 y C 409 + 293 + 358. Con
  // cuatro clientes la línea del volumen es el promedio de B y C: los dos quedan en ella, y C, que paga de menos, es
  // «Negociar». Sumando séptimos, B da 151,42857142857144 y C 151,42857142857142.
  const f = [];
  LUNES.forEach((l, i) => {
    f.push(R('A', VERDE, 480, 5300, { fecha: l }), R('B', VERDE, [407, 168, 485][i], 5450, { fecha: l }));
    f.push(R('C', VERDE, [409, 293, 358][i], 5150, { fecha: l }), R('D', VERDE, 40, 5000, { fecha: l }));
  });
  // Y la línea vertical del dibujo va ENTRE D y los dos de la línea, no encima de ellos (en el dibujo, x de la línea y
  // x de cada punto).
  const lado = (eq, filas = f) => {
    const d = correr(preparar(filas, { eq }), 'matriz', { ejeX: 'bultos' });
    const svg = String(d.svg), linea = [...svg.matchAll(/<line x1="([\d.]+)" y1="[\d.]+" x2="\1"/g)].map((m) => m[1]);
    const puntos = new Set([...svg.matchAll(/<circle cx="([\d.]+)"/g)].map((m) => m[1]));
    return { negociar: renglonesDe(d, /^KPI Negociar/), cuadrantes: renglonesDe(d, /^FILA CLIENTE [ABC] /).map((x) => x.split(' ').slice(0, 4).join(' ')),
      linea, encima: linea.filter((x) => puntos.has(x)) };
  };
  const con = lado(true);
  assert.deepEqual(con, lado(false));
  assert.deepEqual(con.cuadrantes, ['FILA CLIENTE A Cuidar', 'FILA CLIENTE B Cuidar', 'FILA CLIENTE C Negociar']);
  assert.ok(con.linea.length >= 1, 'no hay línea vertical');
  assert.deepEqual(con.encima, [], 'la línea pasa por encima de un punto');
  // Y si B lleva lo mismo pero todo en consignación, no es un punto pero cuenta para la mediana, que cae justo en él: C
  // queda un pelo abajo de la línea y es igual el primero de los grandes. La línea va entre D y C, igual que sin la EQ.
  const g = f.map((r) => (r.clave === 'B' ? { ...r, precio: 0, total: 0 } : r));
  const con2 = lado(true, g);
  assert.deepEqual(con2, lado(false, g));
  assert.ok(con2.linea.length >= 1, 'no hay línea vertical (B en consignación)');
  assert.deepEqual(con2.encima, [], 'la línea pasa por encima de un punto (B en consignación)');
});

test('«Por qué» por clusters: si nadie de afuera del cluster tiene precio, lo dice', () => {
  // Todo lo con precio es de SUPER (A, B y C); RESTO (D y E) sólo lleva en consignación. Para SUPER lo que hay para
  // comparar afuera es lo con precio de todos menos lo suyo: 0 en exacto.
  // Tres sorteos en los que la cuenta, sumando séptimos, no daba 0.
  const CASOS = [
    { A: [[100, 5455], [133, 5497], [63, 5444]], B: [[463, 5498], [323, 5214], [97, 5247]], C: [[315, 5419], [318, 5134], [18, 5238]], D: [219, 111, 296], E: [275, 217, 39] },
    { A: [[388, 5049], [410, 5023], [377, 5401]], B: [[139, 5167], [77, 5356], [495, 5214]], C: [[492, 5385], [380, 5442], [138, 5386]], D: [494, 391, 36], E: [278, 188, 412] },
    { A: [[426, 5218], [369, 5179], [139, 5578]], B: [[40, 5288], [44, 5309], [98, 5093]], C: [[227, 5151], [453, 5568], [97, 5330]], D: [150, 183, 43], E: [376, 357, 365] },
  ];
  for (const caso of CASOS) {
    const f = [];
    LUNES.forEach((l, i) => {
      for (const k of ['A', 'B', 'C']) f.push(R(k, VERDE, caso[k][i][0], caso[k][i][1], { fecha: l }));
      for (const k of ['D', 'E']) f.push(R(k, VERDE, caso[k][i], 0, { fecha: l }));
    });
    const db = preparar(f);
    const ids = clusters(db, [['SUPER', ['A', 'B', 'C']], ['RESTO', ['D', 'E']]]);
    const fila = renglonesDe(correr(db, 'explica', { unidad: 'clusters', clusters: ids.join(',') }), /^FILA SUPER/);
    assert.equal(fila.length, 1, JSON.stringify(caso));
    assert.match(fila[0], /ningún cliente de afuera del cluster tiene precio/, JSON.stringify(caso));
  }
});

// ══ 2 · LA PANTALLA ═══════════════════════════════════════════════════════════════════
// Una función de panel.html por su firma, balanceando llaves (y que esté una sola vez).
function fuente(firma) {
  const i = PANEL.indexOf(firma);
  assert.ok(i >= 0, 'no está en el panel: ' + firma);
  assert.equal(PANEL.indexOf(firma, i + 1), -1, 'dos veces en el panel: ' + firma);
  let prof = 0, k = PANEL.indexOf('{', i);
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}') { prof--; if (prof === 0) break; }
  }
  return PANEL.slice(i, k + 1);
}
const desH = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const CONSTANTES = [...PANEL.matchAll(/\nvar CPR_[A-Z_]+ = [^\n]*;/g)].map((m) => m[0]).join('');
// Los armadores del árbol, el renglón, la ventana de los remitos y las fichas de arriba, de verdad. Las de la caja
// para valorizar lo sin precio, si están.
const FNS = ['cprDet', 'cprAcuNota', 'cprEqNota', 'cprEqTxt', 'cprCelda', 'cprSumar', 'cprPrecio', 'cprNombre', 'cprPlata', 'cprCant',
  'spMontoFormatear', 'spMontoValor', 'spMontoTexto', 'escH', 'plaFechaTxt', 'cprArbol', 'cprArbolGrupos', 'cprLunes', 'cprSemanaTxt',
  'cprDiaTxt', 'cprArMapa', 'cprArClave', 'cprOrdenCols', 'cprVolumen', 'cprClPorClave', 'cprClDe', 'cprClSueltos', 'cprClUnidades',
  'cprClElegidos', 'cprClNombre', 'cprClMiembros', 'cprClColumnas', 'cprDentroCl', 'cprDentroArbol', 'cprRestoTxt', 'cprFila',
  'cprCanasta', 'cprDesvio', 'cprColor', 'cprPromTxt', 'cprCanastaTxt', 'cprPct', 'cprAbierto', 'cprKpis', 'cprDetPendientes',
  'cprEqMuestra'].concat(['cprDetVal', 'cprDetValorizar', 'cprDetValCuenta'].filter((f) => PANEL.includes('function ' + f + '(')));
const limpio = (s) => desH(String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
// Se buscan una vez: cada pantalla las vuelve a crear desde acá, con su CPR y su DOM.
let CUERPO = null;
const cuerpo = () => CUERPO || (CUERPO = CONSTANTES + '\n' + FNS.map((f) => fuente('function ' + f + '(')).join('\n') + '\nreturn {' + FNS.join(',') + '};');

// El panel con lo que se mira (CPR) y un DOM de mentira: la ventana de los remitos arma sus elementos con lo que
// escribe en su cuerpo.
function pantalla(claves, extra = {}) {
  const CPR = { info: { clientes: claves.map((k) => ({ clave: k, nombre: k })) }, seguidos: claves.slice(), abiertos: {}, nivel: 9,
    clFuera: [], clusters: [], ...extra };
  const dom = {}, hijos = new Set();
  const nuevo = (id, a = {}) => ({ id, attrs: a, value: a.value ?? '', checked: 'checked' in a, textContent: '', innerHTML: '',
    style: { display: /display:\s*none/.test(a.style || '') ? 'none' : '' }, focus() {}, setSelectionRange() {},
    classList: { add() {}, remove() {}, contains() { return false; } } });
  for (const id of ['cpr-det-tit', 'cpr-det-solosp-lbl', 'cpr-det-solosp', 'cpr-det-modal', 'cpr-kpis']) dom[id] = nuevo(id);
  let html = '';
  dom['cpr-det-cuerpo'] = Object.defineProperty(nuevo('cpr-det-cuerpo'), 'innerHTML', {
    get: () => html,
    set: (h) => {
      html = h;
      for (const id of hijos) delete dom[id];
      hijos.clear();
      for (const m of h.matchAll(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)) {
        const a = { tag: m[1] };
        for (const x of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) a[x[1]] = x[2] === undefined ? '' : desH(x[2]);
        if (a.id) { dom[a.id] = nuevo(a.id, a); hijos.add(a.id); }
      }
    },
  });
  const env = { CPR, eid: (id) => dom[id] || null, api: () => Promise.resolve({}), toast() {}, lnbPuedeOperar: () => false,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
  const fns = new Function(...Object.keys(env), cuerpo())(...Object.values(env));
  return {
    fns, CPR,
    // Lo que se lee en cada casillero del renglón (cprFila): el texto, la ★, el color de fondo y el globito.
    fila(n) {
      const guard = CPR.nodos;
      CPR.nodos = [];
      const tr = fns.cprFila(n);
      CPR.nodos = guard;
      const tds = [...tr.matchAll(/<td class="(cpr-(?:c|vac)[^"]*)"([^>]*)>([\s\S]*?)<\/td>/g)].map((m) => {
        const bg = (/background:([^"]*)"/.exec(m[2]) || [])[1] || '';
        return { txt: limpio(m[3]) + (/cpr-max/.test(m[1]) ? ' ★' : '') + (bg ? (bg.startsWith('rgba(22,163') ? ' [verde]' : ' [rojo]') : ''),
          tip: desH((/title="([^"]*)"/.exec(m[2]) || [])[1] || '').replace(/\n/g, ' / ') };
      });
      assert.equal(tds.length, CPR.cols.length + 1, 'un casillero por columna, y el Promedio');
      const out = {};
      CPR.cols.forEach((k, i) => { out[k] = tds[i]; });
      out.Promedio = tds[tds.length - 1];
      return out;
    },
    ver(n) { const f = this.fila(n); return Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.txt])); },
    // La ventana de los remitos (cprDet) de un renglón y una columna (-1: el Promedio): lo de arriba y el Total.
    det(n, j) {
      fns.cprDet(CPR.nodos.indexOf(n), j);
      return { cab: limpio((/<div style="font-size:12.5px[^>]*>([\s\S]*?)<\/div><table/.exec(html) || [])[1] || '').split(' Con equivalencia')[0],
        tot: limpio((/<tr class="tot">([\s\S]*?)<\/tr>/.exec(html) || [])[1] || '') };
    },
    kpis(arbol) { fns.cprKpis(arbol); return limpio(dom['cpr-kpis'].innerHTML); },
    nodo(nivel, label) { return CPR.nodos.find((x) => x.nivel === nivel && x.label === label); },
    // Lo que dice el título de cada columna: «N b.» (cprPintar lo escribe con cprVolumen).
    titulos(arbol) { return CPR.cols.map((k) => k + ' ' + fns.cprCant(fns.cprVolumen(arbol, k)) + ' b.').join(' · '); },
  };
}
// Lo que hace cprPintar con el árbol, según lo que se compara: por clientes, por clusters o adentro de uno.
function pintar(v, datos, { modo = 'clientes', filas = 'familias', familia = '', max = 14 } = {}) {
  const f = v.fns, C = v.CPR;
  C.unidad = modo; C.filas = filas; C.ocultos = {}; C.resto = [];
  const armar = filas === 'articulos' ? f.cprArbolGrupos : f.cprArbol;
  let arbol;
  if (modo === 'dentro') {
    const x = f.cprDentroArbol(datos, f.cprClMiembros('cl:' + f.cprDentroCl().id), familia, {}, armar, max);
    arbol = x.arbol; C.cols = x.cols; C.resto = x.resto;
  } else if (modo === 'clusters') {
    const el = f.cprClElegidos();
    arbol = armar(datos, el, familia, {}, f.cprClColumnas(el));
    C.cols = f.cprOrdenCols(arbol, el);
  } else {
    arbol = armar(datos, C.seguidos, familia, {}, null);
    C.cols = f.cprOrdenCols(arbol, C.seguidos);
  }
  const todos = []; const b = (n) => { todos.push(n); n.hijos.forEach(b); }; arbol.forEach(b);
  C.nodos = todos;
  return arbol;
}
// Lo que manda /datos (el handler de la ruta tal cual, sin Express), pasado por JSON como al navegador.
function handler(firma, db) {
  const i = RUTA.indexOf(firma), j = RUTA.indexOf('(req, res) => {', i);
  const re = /\r?\n\}\);/g; re.lastIndex = j;
  const m = re.exec(RUTA);
  const h = new Function('db', 'acuerdosDe', 'prepararFilas', 'ajusteBultosPorCliente', 'bultosConEquivalencia',
    'const FECHA = /^\\d{4}-\\d{2}-\\d{2}$/; function usuarioId(){ return 5; } return ' + RUTA.slice(j, m.index + m[0].length - 2) + ';')(
    db, PAR.acuerdosDe, PAR.prepararFilas, PAR.ajusteBultosPorCliente, PAR.bultosConEquivalencia);
  return (query) => {
    const res = { code: 200, body: null, status(c) { this.code = c; return this; }, json(o) { this.body = o; return this; } };
    h({ query, user: { id: 5 } }, res);
    assert.equal(res.code, 200, JSON.stringify(res.body));
    return res.body.data;
  };
}
// Con las EQ que se digan, de los productos que están en lo cargado (la de uno que no está, el servidor no la pone).
function datos(filas, eqs = [X7]) {
  const db = base(filas);
  for (const e of eqs) if (filas.some((r) => r.familia === e.familia && r.producto === e.producto)) poner(db, e);
  return JSON.parse(JSON.stringify(handler("router.get('/datos'", db)({ clientes: [...new Set(filas.map((r) => r.clave))].join(',') })));
}
const dia = (d) => ({ fecha: '2026-12-' + String(d).padStart(2, '0') });

test('el que devolvió todo no tiene precio: «sin precio 0 b.», sin color, sin % y sin ★; la ★ es del que más paga', () => {
  // ACOSTA lleva 4 y 13 melones a $ 5.500 y devuelve los 17. MURCIA paga $ 5.500 y PEREZ $ 5.300.
  const d = datos([R('ACOSTA', VERDE, 4, 5500, dia(8)), R('ACOSTA', VERDE, 13, 5500, dia(9)), R('ACOSTA', VERDE, -17, 5500, dia(10)),
    R('MURCIA', VERDE, 20, 5500, dia(8)), R('PEREZ', VERDE, 35, 5300, dia(9)), R('MURCIA', AMARILLO, 400, 30000, dia(9))]);
  const v = pantalla(['ACOSTA', 'MURCIA', 'PEREZ']);
  pintar(v, d);
  const ve = v.nodo(1, VERDE), fam = v.nodo(0, 'MELON');
  assert.deepEqual([ve.celdas.ACOSTA.cant, ve.celdas.ACOSTA.cantP, ve.celdas.ACOSTA.imp], [0, 0, 0]);
  const esperado = { MURCIA: '$ 38.500 ▲2% · 2,86 b. ★ [verde]', PEREZ: '$ 37.100 ▼1% · 5 b. [rojo]', ACOSTA: 'sin precio 0 b.', Promedio: '$ 37.609 7,86 b.' };
  assert.deepEqual(v.ver(ve), esperado);
  assert.deepEqual(v.ver(ve.hijos[0]), esperado, 'su semana');
  assert.deepEqual(v.ver(fam), { MURCIA: '$ 30.060 ▲2% · 402,86 b. ★ [verde]', PEREZ: '$ 37.100 ▼1% · 5 b. [rojo]', ACOSTA: 'sin precio 0 b.',
    Promedio: '$ 30.147 407,86 b.' });
  assert.equal(v.fila(fam).ACOSTA.tip, 'ACOSTA: 0 bultos todavía sin precio');
  // La ventana de sus remitos: ni un precio promedio «sobre 0 bultos», ni un Total con precio.
  assert.deepEqual(v.det(ve, v.CPR.cols.indexOf('ACOSTA')), { cab: '3 renglones de remito.', tot: 'Total 0 — $ 0,00' });
  // Con 1 + 34 devueltas en otro orden (34 y después 1), lo mismo.
  const d2 = datos([R('ACOSTA', VERDE, 1, 5500, dia(8)), R('ACOSTA', VERDE, 34, 5500, dia(9)), R('ACOSTA', VERDE, -34, 5500, dia(10)),
    R('ACOSTA', VERDE, -1, 5500, dia(11)), R('MURCIA', VERDE, 20, 5500, dia(8)), R('PEREZ', VERDE, 35, 5300, dia(9))]);
  const v2 = pantalla(['ACOSTA', 'MURCIA', 'PEREZ']);
  pintar(v2, d2);
  assert.deepEqual(v2.ver(v2.nodo(1, VERDE)), esperado);
  // Y si la devolución deja el precio en negativo (2 y 9, devuelve 9 y después 2), igual.
  const d3 = datos([R('ACOSTA', VERDE, 2, 5500, dia(8)), R('ACOSTA', VERDE, 9, 5500, dia(9)), R('ACOSTA', VERDE, -9, 5500, dia(10)),
    R('ACOSTA', VERDE, -2, 5500, dia(11)), R('MURCIA', VERDE, 20, 5500, dia(8)), R('PEREZ', VERDE, 35, 5300, dia(9))]);
  const v3 = pantalla(['ACOSTA', 'MURCIA', 'PEREZ']);
  pintar(v3, d3);
  const ve3 = v3.nodo(1, VERDE);
  assert.deepEqual(v3.ver(ve3), esperado);
  assert.deepEqual(v3.det(ve3, v3.CPR.cols.indexOf('ACOSTA')), { cab: '4 renglones de remito.', tot: 'Total 0 — $ 0,00' });
});

test('si queda uno solo con precio no lleva ★ ni %: «Sin %: nadie más llevó con precio ninguno de sus productos»; también por clusters', () => {
  // ACOSTA devolvió todo; PEREZ sólo lleva sin precio. MURCIA es el único con precio de verdad.
  const d = datos([R('ACOSTA', VERDE, 4, 5500, dia(8)), R('ACOSTA', VERDE, 13, 5500, dia(9)), R('ACOSTA', VERDE, -17, 5500, dia(10)),
    R('MURCIA', VERDE, 20, 5500, dia(8)), R('PEREZ', VERDE, 140, 0, dia(11)), R('PEREZ', AMARILLO, 400, 30000, dia(11))]);
  const v = pantalla(['ACOSTA', 'MURCIA', 'PEREZ']);
  pintar(v, d);
  const ve = v.nodo(1, VERDE), fam = v.nodo(0, 'MELON');
  assert.deepEqual(v.ver(ve), { ACOSTA: 'sin precio 0 b.', MURCIA: '$ 38.500 2,86 b.', PEREZ: 'sin precio 20 b.', Promedio: '$ 38.500 22,86 b.' });
  assert.equal(v.fila(ve).MURCIA.tip, 'MURCIA · VERDE X UNIDAD · EQ ×7 / $ 38.500,00 por bulto, 2,86 bultos con precio');
  assert.deepEqual(v.ver(fam), { ACOSTA: 'sin precio 0 b.', MURCIA: '$ 38.500 2,86 b.', PEREZ: '$ 30.000 420 b. +20 s/p', Promedio: '$ 30.060 422,86 b.' });
  assert.equal(v.fila(fam).MURCIA.tip.split(' / ').pop(), 'Sin %: nadie más llevó con precio ninguno de sus productos');
  // Por clusters: «Chicos» es ACOSTA (devolvió todo) y RUIZ (no lleva verde); «Grandes», MURCIA y PEREZ.
  const d2 = datos([R('ACOSTA', VERDE, 4, 5500, dia(8)), R('ACOSTA', VERDE, 13, 5500, dia(9)), R('ACOSTA', VERDE, -17, 5500, dia(10)),
    R('RUIZ', AMARILLO, 50, 30000, dia(8)), R('MURCIA', VERDE, 20, 5500, dia(8)), R('PEREZ', VERDE, 35, 5300, dia(9))]);
  const v2 = pantalla(['ACOSTA', 'RUIZ', 'MURCIA', 'PEREZ'], { clusters: [{ id: 1, nombre: 'Chicos', claves: ['ACOSTA', 'RUIZ'] },
    { id: 2, nombre: 'Grandes', claves: ['MURCIA', 'PEREZ'] }] });
  pintar(v2, d2, { modo: 'clusters' });
  assert.deepEqual(v2.ver(v2.nodo(1, VERDE)), { 'cl:1': 'sin precio 0 b.', 'cl:2': '$ 37.609 7,86 b.', Promedio: '$ 37.609 7,86 b.' });
});

test('lo que se canceló no deja «+0 s/p», «0 bultos todavía sin precio» ni «-0 b.»: en el renglón, en el Promedio y en la ventana', () => {
  // GOMEZ: 10 melones con precio, y sin precio 5, 1, −5, 1 y −2, que se cancelan.
  const d = datos([R('GOMEZ', VERDE, 10, 5300, dia(8)), R('GOMEZ', VERDE, 5, 0, dia(8)), R('GOMEZ', VERDE, 1, 0, dia(9)), R('GOMEZ', VERDE, -5, 0, dia(10)),
    R('GOMEZ', VERDE, 1, 0, dia(11)), R('GOMEZ', VERDE, -2, 0, dia(12)), R('MURCIA', VERDE, 21, 5500, dia(8))]);
  const v = pantalla(['GOMEZ', 'MURCIA']);
  pintar(v, d);
  const ve = v.nodo(1, VERDE);
  assert.equal(ve.celdas.GOMEZ.sinP, 0);
  assert.deepEqual(v.ver(ve), { MURCIA: '$ 38.500 ▲1% · 3 b. ★ [verde]', GOMEZ: '$ 37.100 ▼2% · 1,43 b. [rojo]', Promedio: '$ 38.048 4,43 b.' });
  assert.equal(v.fila(ve).GOMEZ.tip, 'GOMEZ · VERDE X UNIDAD · EQ ×7 / $ 37.100,00 por bulto, 1,43 bultos con precio / -2.5% contra el promedio');
  assert.equal(v.det(ve, v.CPR.cols.indexOf('GOMEZ')).cab, '6 renglones de remito. Precio promedio: $ 37.100,00 por bulto, sobre 1,43 bultos con precio.');
  // RUIZ lleva 2 y 3 y devuelve los 5: sin precio, y con precio.
  for (const precio of [0, 5500]) {
    const d2 = datos([R('RUIZ', VERDE, 2, precio, dia(8)), R('RUIZ', VERDE, 3, precio, dia(9)), R('RUIZ', VERDE, -5, precio, dia(10)),
      R('ACOSTA', AMARILLO, 100, 30000, dia(8))]);
    const v2 = pantalla(['RUIZ', 'ACOSTA']);
    const arbol = pintar(v2, d2);
    const ve2 = v2.nodo(1, VERDE);
    assert.deepEqual([ve2.celdas.RUIZ.cant, ve2.celdas.RUIZ.cantP, ve2.celdas.RUIZ.sinP, ve2.tot.cant], [0, 0, 0, 0], 'precio ' + precio);
    assert.deepEqual(v2.ver(ve2), { ACOSTA: '·', RUIZ: 'sin precio 0 b.', Promedio: 'sin precio 0 b.' }, 'precio ' + precio);
    assert.equal(v2.det(ve2, -1).tot, 'Total 0 — $ 0,00', 'precio ' + precio);
    assert.equal(v2.titulos(arbol), 'ACOSTA 100 b. · RUIZ 0 b.', 'precio ' + precio);
  }
});

test('la plata que se cancela da $ 0,00, también con centavos; y un bulto de verdad chico no se cierra', () => {
  // ACOSTA lleva 3 melones a $ 5.300,10 y devuelve 1 y 2: la plata, sumada, da −0,0000000000018. Con la EQ y sin ella.
  for (const eqs of [[X7], []]) {
    const v = pantalla(['ACOSTA', 'MURCIA']);
    pintar(v, datos([R('ACOSTA', VERDE, 3, 5300.1, { ...dia(8), total: 15900.3 }), R('ACOSTA', VERDE, -1, 5300.1, dia(9)), R('ACOSTA', VERDE, -2, 5300.1, dia(10)),
      R('MURCIA', VERDE, 14, 5300, dia(8))], eqs));
    const ve = v.nodo(1, VERDE);
    assert.equal(ve.celdas.ACOSTA.imp, 0, eqs.length ? 'con EQ' : 'sin EQ');
    assert.equal(v.det(ve, v.CPR.cols.indexOf('ACOSTA')).tot, 'Total 0 — $ 0,00', eqs.length ? 'con EQ' : 'sin EQ');
  }
  // El melón por unidad ×1000: una unidad es 0,001 de bulto. Tiene precio, aunque escrito sea «0 b.».
  const v = pantalla(['ACOSTA', 'MURCIA']);
  pintar(v, datos([R('ACOSTA', VERDE, 1, 5, dia(8)), R('MURCIA', VERDE, 2, 6, dia(8))], [{ ...X7, n: 1000 }]));
  assert.deepEqual(v.ver(v.nodo(1, VERDE)), { ACOSTA: '$ 5.000 ▼12% · 0 b. [rojo]', MURCIA: '$ 6.000 ▲6% · 0 b. ★ [verde]', Promedio: '$ 5.667 0 b.' });
});

test('las fichas de arriba: si en lo que se mira se devolvió todo, dicen 0 y el % de lo sin precio es «—»', () => {
  const casos = [
    [[5, 0], [1, 0], [-5, 0], [1, 0], [-2, 0]],
    [[2, 5500], [5, 0], [3, 5500], [1, 0], [-5, 5500], [-5, 0], [1, 0], [-2, 0]],
    [[4, 5500], [13, 5500], [-17, 5500]],
  ];
  for (const qs of casos) {
    const v = pantalla(['ACOSTA']);
    const arbol = pintar(v, datos(qs.map(([q, p], i) => R('ACOSTA', VERDE, q, p, dia(8 + Math.floor(i / 2))))));
    assert.equal(v.kpis(arbol), 'Remitos ' + qs.length + ' 1 cliente elegido Bultos remitidos 0 1 familia Cobrado (con precio) $ 0 0 bultos ya liquidados '
      + 'Todavía sin precio 0 b. —', JSON.stringify(qs));
  }
});

test('las columnas: la de un cliente en 0 dice «0 b.», y a igual volumen van en el orden en que se eligieron; los productos, por orden alfabético', () => {
  // ACOSTA (elegido primero) lleva 2 y 3 sin precio y los devuelve; MURCIA no tiene nada de melón.
  const d = datos([R('ACOSTA', VERDE, 2, 0, dia(8)), R('ACOSTA', VERDE, 3, 0, dia(9)), R('ACOSTA', VERDE, -5, 0, dia(10)),
    R('PEREZ', AMARILLO, 100, 30000, dia(8)), R('MURCIA', 'SANDIA X KG', 50, 900, { ...dia(8), familia: 'SANDIA' })]);
  for (const filas of ['familias', 'articulos']) {
    const v = pantalla(['ACOSTA', 'MURCIA', 'PEREZ'], { articulos: [{ id: 1, nombre: 'Melon PC', productos: [{ familia: 'MELON', producto: VERDE },
      { familia: 'MELON', producto: AMARILLO }] }] });
    const arbol = pintar(v, d, { filas, familia: filas === 'familias' ? 'MELON' : '' });
    assert.equal(v.titulos(arbol), 'PEREZ 100 b. · ACOSTA 0 b. · MURCIA 0 b.', filas);
  }
  // Entre familias: ACOSTA devuelve 5 melones (llevados antes de las fechas) y lleva 2 + 3 paltas, también ×7.
  const d2 = datos([R('ACOSTA', VERDE, -5, 5500, dia(8)), R('ACOSTA', PALTA, 2, 1025, { ...dia(9), familia: 'PALTA' }),
    R('ACOSTA', PALTA, 3, 1025, { ...dia(10), familia: 'PALTA' }), R('PEREZ', AMARILLO, 100, 30000, dia(8)),
    R('MURCIA', 'SANDIA X KG', 0, 900, { ...dia(1), familia: 'SANDIA' })], [X7, { familia: 'PALTA', producto: PALTA, op: 'x', n: 7 }]);
  const v2 = pantalla(['ACOSTA', 'MURCIA', 'PEREZ']);
  assert.equal(v2.titulos(pintar(v2, d2)), 'PEREZ 100 b. · ACOSTA 0 b. · MURCIA 0 b.');
  // Un empate que no es 0: ACOSTA (primero) 12 + 8 melones y MURCIA 20, en cajas 2,86 y 2,86. Y los productos: GALIA 12 + 8
  // y VERDE 20 (alfabético: GALIA primero). Igual que sin la EQ.
  const EQS = [X7, { familia: 'MELON', producto: GALIA, op: 'x', n: 7 }];
  for (const eqs of [EQS, []]) {
    const v3 = pantalla(['ACOSTA', 'MURCIA']);
    pintar(v3, datos([R('ACOSTA', VERDE, 12, 5300, dia(8)), R('ACOSTA', VERDE, 8, 5300, dia(9)), R('MURCIA', VERDE, 20, 5400, dia(8))], eqs));
    assert.deepEqual(v3.CPR.cols, ['ACOSTA', 'MURCIA'], eqs.length ? 'con EQ' : 'sin EQ');
    const v4 = pantalla(['ACOSTA']);
    const a4 = pintar(v4, datos([R('ACOSTA', GALIA, 12, 5300, dia(8)), R('ACOSTA', GALIA, 8, 5300, dia(9)), R('ACOSTA', VERDE, 20, 5300, dia(8))], eqs));
    assert.deepEqual(a4[0].hijos.map((p) => p.label), [GALIA, VERDE], eqs.length ? 'con EQ' : 'sin EQ');
    // Lo mismo en un grupo de Artículos de interés.
    const v4b = pantalla(['ACOSTA'], { articulos: [{ id: 1, nombre: 'Melones', productos: [{ familia: 'MELON', producto: VERDE }, { familia: 'MELON', producto: GALIA }] }] });
    const a4b = pintar(v4b, datos([R('ACOSTA', GALIA, 12, 5300, dia(8)), R('ACOSTA', GALIA, 8, 5300, dia(9)), R('ACOSTA', VERDE, 20, 5300, dia(8))], eqs), { filas: 'articulos' });
    assert.deepEqual(a4b[0].hijos.map((p) => p.label), [GALIA, VERDE], 'Artículos, ' + (eqs.length ? 'con EQ' : 'sin EQ'));
    // Adentro de un cluster con lugar para 2 columnas y «Resto»: PEREZ 100, ACOSTA (primero del cluster) 12 + 8, MURCIA 20 y RUIZ 5.
    const CLI = ['ACOSTA', 'MURCIA', 'PEREZ', 'RUIZ'];
    const v5 = pantalla(CLI, { clusters: [{ id: 1, nombre: 'Todos', claves: CLI.slice() }], dentro: 1 });
    pintar(v5, datos([R('PEREZ', VERDE, 100, 5300, dia(8)), R('ACOSTA', VERDE, 12, 5300, dia(8)), R('ACOSTA', VERDE, 8, 5300, dia(9)),
      R('MURCIA', VERDE, 20, 5400, dia(8)), R('RUIZ', VERDE, 5, 5000, dia(8))], eqs), { modo: 'dentro', max: 3 });
    assert.deepEqual([v5.CPR.cols, v5.CPR.resto], [['PEREZ', 'ACOSTA', 'cl:resto'], ['MURCIA', 'RUIZ']], eqs.length ? 'con EQ' : 'sin EQ');
  }
  // Los productos que se cancelaron: AMARILLO (sin EQ, 3 − 3) y VERDE (×7, 5 + 1 − 5 + 1 − 2), alfabético.
  const v6 = pantalla(['ACOSTA']);
  const a6 = pintar(v6, datos([R('ACOSTA', AMARILLO, 3, 30000, dia(8)), R('ACOSTA', AMARILLO, -3, 30000, dia(9)), R('ACOSTA', VERDE, 5, 0, dia(8)),
    R('ACOSTA', VERDE, 1, 0, dia(9)), R('ACOSTA', VERDE, -5, 0, dia(10)), R('ACOSTA', VERDE, 1, 0, dia(11)), R('ACOSTA', VERDE, -2, 0, dia(12)),
    R('ACOSTA', 'BLANCO 13 KG', 40, 31000, dia(8))]));
  assert.deepEqual(a6[0].hijos.map((p) => p.label + ' ' + p.tot.cant), ['BLANCO 13 KG 40', AMARILLO + ' 0', VERDE + ' 0']);
});

test('a igual volumen, el orden de siempre también cuando el volumen justo cae en medio millonésimo de bulto (×384, ×640, ×3,072)', () => {
  // [n, Q, a]: Q / n cae justo en x,xxxxxx5. Uno lleva Q; el otro lleva Q y a y devuelve a, y su suma da un pelo menos.
  // Redondeados al millonésimo, uno subía y el otro bajaba: se comparan con una tolerancia.
  for (const [n, Q, a] of [[384, 3, 2], [640, 1, 4], [3.072, 3, 2]]) {
    const E = (producto, familia = 'MELON') => ({ familia, producto, op: 'x', n });
    const caso = ' ×' + n;
    const devuelve = (k, p) => [R(k, p, Q, 5300, dia(8)), R(k, p, a, 5300, dia(9)), R(k, p, -a, 5300, dia(10))];
    // Las columnas: MURCIA (elegido primero) Q + a − a y ACOSTA Q.
    const filas = [...devuelve('MURCIA', VERDE), R('ACOSTA', VERDE, Q, 5400, dia(8))];
    const v = pantalla(['MURCIA', 'ACOSTA']);
    pintar(v, datos(filas, [E(VERDE)]));
    assert.deepEqual(v.CPR.cols, ['MURCIA', 'ACOSTA'], 'columnas' + caso);
    // Por clusters: el 1 es MURCIA y el 2 ACOSTA.
    const v1 = pantalla(['MURCIA', 'ACOSTA'], { clusters: [{ id: 1, nombre: 'Uno', claves: ['MURCIA'] }, { id: 2, nombre: 'Dos', claves: ['ACOSTA'] }] });
    pintar(v1, datos(filas, [E(VERDE)]), { modo: 'clusters' });
    assert.deepEqual(v1.CPR.cols, ['cl:1', 'cl:2'], 'clusters' + caso);
    // Adentro de un cluster con lugar para 2 columnas y «Resto»: PEREZ 100, MURCIA (primero) Q + a − a, ACOSTA Q y RUIZ 2 − 2.
    const CLI = ['MURCIA', 'ACOSTA', 'PEREZ', 'RUIZ'];
    const v2 = pantalla(CLI, { clusters: [{ id: 1, nombre: 'Todos', claves: CLI.slice() }], dentro: 1 });
    pintar(v2, datos([...filas, R('PEREZ', VERDE, 100, 5300, dia(8)), R('RUIZ', VERDE, 2, 5000, dia(8)), R('RUIZ', VERDE, -2, 5000, dia(9))],
      [E(VERDE)]), { modo: 'dentro', max: 3 });
    assert.deepEqual([v2.CPR.cols, v2.CPR.resto], [['PEREZ', 'MURCIA', 'cl:resto'], ['ACOSTA', 'RUIZ']], 'Resto' + caso);
    // Los productos: GALIA Q + a − a y VERDE Q, alfabético; también en un grupo de Artículos de interés.
    const prods = [...devuelve('ACOSTA', GALIA), R('ACOSTA', VERDE, Q, 5300, dia(8))];
    const v3 = pantalla(['ACOSTA']);
    assert.deepEqual(pintar(v3, datos(prods, [E(VERDE), E(GALIA)]))[0].hijos.map((p) => p.label), [GALIA, VERDE], 'productos' + caso);
    const v4 = pantalla(['ACOSTA'], { articulos: [{ id: 1, nombre: 'Melones', productos: [{ familia: 'MELON', producto: VERDE },
      { familia: 'MELON', producto: GALIA }] }] });
    assert.deepEqual(pintar(v4, datos(prods, [E(VERDE), E(GALIA)]), { filas: 'articulos' })[0].hijos.map((p) => p.label), [GALIA, VERDE],
      'Artículos' + caso);
    // Las familias: MELON Q + a − a y PALTA Q, alfabético.
    const v5 = pantalla(['ACOSTA']);
    const a5 = pintar(v5, datos([...devuelve('ACOSTA', VERDE), R('ACOSTA', PALTA, Q, 1025, { ...dia(8), familia: 'PALTA' })],
      [E(VERDE), E(PALTA, 'PALTA')]));
    assert.deepEqual(a5.map((f) => f.label), ['MELON', 'PALTA'], 'familias' + caso);
  }
});

test('tres volúmenes en fila (a ≈ b, b ≈ c, a < c): el orden no depende de qué más hay al lado ni de en qué orden llegan los remitos', () => {
  // d = 1/174720 de bulto es la diferencia más chica que dejan ×7, ×6,5, ×384 y ×640: 3/7 + 6/13 + 41/384 + 2/640 − 1. ACOSTA
  // lleva V (≈ 7.975 bultos pasados), BRAVO V + d y CASTRO V + 2d: cada uno queda a menos de la tolerancia (1e-9 × V ≈
  // 0,000008) del vecino y los extremos a más (0,0000114). Comparados de a dos no hay orden: depende de qué más se mira.
  // Agrupando, los tres son el mismo volumen.
  const PRODS = [['MELON', VERDE, 7], ['MELON', GALIA, 6.5], ['MELON', AMARILLO, 384], ['MELON', BLANCO3, 640], ['PAPA', 'BOLSA 25 KG', 0]];
  const BASE = [300, 200, 500, 400, 7900], C = [3, 3, 41, 2, -1];
  const eqs = (fam) => PRODS.filter((p) => p[2]).map(([f, producto, n]) => ({ familia: fam || f, producto, op: 'x', n }));
  const lleva = (k, j, fam, por = 1) => PRODS.map(([f, producto], i) => R(k, producto, por * (BASE[i] + j * C[i]), 5000, { ...dia(8), familia: fam || f }));
  // Las columnas: ZAPATA lleva el triple que ACOSTA. Los tres de la fila, elegidos en ese orden, con ZAPATA en cualquier lugar.
  const d = datos([...lleva('ACOSTA', 0), ...lleva('BRAVO', 1), ...lleva('CASTRO', 2), ...lleva('ZAPATA', 0, '', 3)], eqs());
  for (const el of [['ACOSTA', 'BRAVO', 'CASTRO', 'ZAPATA'], ['ACOSTA', 'ZAPATA', 'BRAVO', 'CASTRO'], ['ZAPATA', 'ACOSTA', 'BRAVO', 'CASTRO'],
    ['ACOSTA', 'BRAVO', 'ZAPATA', 'CASTRO']]) {
    const v = pantalla(el);
    pintar(v, d);
    assert.deepEqual(v.CPR.cols, ['ZAPATA', 'ACOSTA', 'BRAVO', 'CASTRO'], 'columnas, elegidos ' + el.join(','));
    // Adentro de un cluster con lugar para 2 columnas y «Resto»: la columna propia es del primero de la fila.
    const v2 = pantalla(el, { clusters: [{ id: 1, nombre: 'Todos', claves: el.slice() }], dentro: 1 });
    pintar(v2, d, { modo: 'dentro', max: 3 });
    assert.deepEqual([v2.CPR.cols, v2.CPR.resto], [['ZAPATA', 'ACOSTA', 'cl:resto'], ['BRAVO', 'CASTRO']], 'Resto, cluster ' + el.join(','));
  }
  // Las familias: ARANDANO V, CEREZA V + d y DURAZNO V + 2d (sus cuatro productos con EQ y PAPA sin EQ), y BANANA, más grande,
  // entre ARANDANO y CEREZA. Con BANANA a la vista, escondida, y con los remitos llegando en otro orden.
  const filas = [...lleva('ACOSTA', 0, 'ARANDANO'), ...lleva('ACOSTA', 1, 'CEREZA'), ...lleva('ACOSTA', 2, 'DURAZNO'),
    R('ACOSTA', 'CAJA', 20000, 5000, { ...dia(9), familia: 'BANANA' })];
  const d2 = datos(filas, [...eqs('ARANDANO'), ...eqs('CEREZA'), ...eqs('DURAZNO')]);
  const familias = (dd, ocultos = {}) => {
    const v = pantalla(['ACOSTA']);
    v.CPR.unidad = 'clientes'; v.CPR.filas = 'familias';
    return v.fns.cprArbol(dd, ['ACOSTA'], '', ocultos, null).map((f) => f.label).filter((x) => x !== 'PAPA');
  };
  assert.deepEqual(familias(d2), ['BANANA', 'ARANDANO', 'CEREZA', 'DURAZNO'], 'familias');
  assert.deepEqual(familias(d2, { 'f|BANANA': 1 }), ['ARANDANO', 'CEREZA', 'DURAZNO'], 'familias, sin BANANA');
  for (const vuelta of [d2.slice().reverse(), [...d2.filter((r) => r.familia === 'DURAZNO'), ...d2.filter((r) => r.familia !== 'DURAZNO')]]) {
    assert.deepEqual(familias(vuelta), ['BANANA', 'ARANDANO', 'CEREZA', 'DURAZNO'], 'familias, los remitos en otro orden');
  }
});

test('tres volúmenes chicos en fila: entre los productos de una familia y entre los de un grupo de Artículos de interés', () => {
  // ×1000, ×999,9994 y ×999,9988: un bulto pasado de cada uno da 0,001, 0,0010000006 y 0,0010000012 (con volúmenes chicos la
  // tolerancia es 1e-9 justa, no una milmillonésima parte del volumen): X1 ≈ X2, X2 ≈ X3 y X1 < X3. XB, sin EQ, es más grande.
  const prods = ['X1', 'X2', 'X3', 'XB'];
  const filas = prods.map((p) => R('ACOSTA', p, p === 'XB' ? 50 : 1, 5000, { ...dia(9), familia: 'KIWI' }));
  const d = datos(filas, [['X1', 1000], ['X2', 999.9994], ['X3', 999.9988]].map(([producto, n]) => ({ familia: 'KIWI', producto, op: 'x', n })));
  const arts = [{ id: 1, nombre: 'Kiwis', productos: prods.map((producto) => ({ familia: 'KIWI', producto })) }];
  const orden = (dd, ocultos = {}) => pantalla(['ACOSTA'], { articulos: arts }).fns.cprArbolGrupos(dd, ['ACOSTA'], '', ocultos, null)[0].hijos.map((p) => p.label);
  assert.deepEqual(orden(d, { 'f|KIWI|XB': 1 }), ['X1', 'X2', 'X3'], 'sin XB');
  const perms = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  for (const dd of perms(d)) assert.deepEqual(orden(dd), ['XB', 'X1', 'X2', 'X3'], 'llegando ' + dd.map((r) => r.producto).join(','));
  // Los mismos, como productos de la familia KIWI en «Filas: Familias».
  const deFamilia = (dd, ocultos = {}) => {
    const v = pantalla(['ACOSTA']);
    v.CPR.unidad = 'clientes'; v.CPR.filas = 'familias';
    return v.fns.cprArbol(dd, ['ACOSTA'], '', ocultos, null)[0].hijos.map((p) => p.label);
  };
  assert.deepEqual(deFamilia(d, { 'f|KIWI|XB': 1 }), ['X1', 'X2', 'X3'], 'la familia, sin XB');
  for (const dd of perms(d)) assert.deepEqual(deFamilia(dd), ['XB', 'X1', 'X2', 'X3'], 'la familia, llegando ' + dd.map((r) => r.producto).join(','));
});


test('dos que llevaron lo mismo quedan con el mismo volumen y en el orden en que se eligieron, lleguen como lleguen los remitos: la suma se cierra al final, no a medio camino', () => {
  // LIMON: la bolsa de 1 kg ×10 y la de 750 g ×13,3333 (10 / 0,75 con los 4 decimales que se guardan). 4 bolsas de 750 g son
  // 0,300000750001875 de caja: después de devolver 3 bolsas de 1 kg (−0,3), la suma de ACOSTA pasa por 0,00000075, que no es un
  // resto de la coma flotante: es la EQ. Cerrada ahí a 0, ACOSTA (4 + 8) quedaba con 0,00000075 de caja menos que BRAVO (12), que
  // llevó lo mismo: a la derecha de BRAVO aunque se eligió primero, y con otro precio por bulto ($ 19.999,95 contra $ 19.999,93).
  const B1 = 'BOLSA 1 KG', B750 = 'BOLSA 750 G', L = (d) => ({ ...dia(d), familia: 'LIMON', envase: 'BOLSA' });
  const eqs = [{ familia: 'LIMON', producto: B1, op: 'x', n: 10 }, { familia: 'LIMON', producto: B750, op: 'x', n: 13.3333 }];
  const d = datos([R('ACOSTA', B1, -3, 2000, L(1)), R('ACOSTA', B750, 4, 1500, L(2)), R('ACOSTA', B750, 8, 1500, L(3)),
    R('BRAVO', B1, -3, 2000, L(1)), R('BRAVO', B750, 12, 1500, L(2))], eqs);
  const exacto = 12 / 13.3333 - 3 / 10;   // 0,600002250005625 de caja cada uno
  const perms = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])));
  const v = pantalla(['ACOSTA', 'BRAVO']);
  const v2 = pantalla(['ACOSTA', 'BRAVO'], { clusters: [{ id: 1, nombre: 'Uno', claves: ['ACOSTA'] }, { id: 2, nombre: 'Dos', claves: ['BRAVO'] }] });
  for (const dd of perms(d)) {
    const caso = 'llegando ' + dd.map((r) => r.clave[0] + r.cantidad_orig).join(',');
    pintar(v, dd);
    assert.deepEqual(v.CPR.cols, ['ACOSTA', 'BRAVO'], caso);
    const fam = v.nodo(0, 'LIMON'), f = v.fila(fam);
    for (const k of ['ACOSTA', 'BRAVO']) assert.ok(Math.abs(fam.celdas[k].cant - exacto) < 1e-12, caso + ': ' + k + ' ' + fam.celdas[k].cant);
    assert.equal(f.ACOSTA.tip.split(' / ')[1], f.BRAVO.tip.split(' / ')[1], caso);
    // Por clusters: el 1 es ACOSTA y el 2 BRAVO.
    pintar(v2, dd, { modo: 'clusters' });
    assert.deepEqual(v2.CPR.cols, ['cl:1', 'cl:2'], 'clusters, ' + caso);
  }
});

test('el mismo precio el mismo día: la ★ es de todos los que lo pagan, con «+0.0%»; y el que no tiene con quién compararse no la lleva', () => {
  // El 8/12 ACOSTA (12 + 8), MURCIA (20) y PEREZ (10) a $ 5.300 el melón; después, con PEREZ a $ 5.000.
  for (const pPerez of [5300, 5000]) {
    for (const eqs of [[X7], []]) {
      const v = pantalla(['ACOSTA', 'MURCIA', 'PEREZ']);
      pintar(v, datos([R('ACOSTA', VERDE, 12, 5300, dia(8)), R('ACOSTA', VERDE, 8, 5300, dia(8)), R('MURCIA', VERDE, 20, 5300, dia(8)),
        R('PEREZ', VERDE, 6, pPerez, dia(8)), R('PEREZ', VERDE, 4, pPerez, dia(8))], eqs));
      const f = v.fila(v.nodo(1, VERDE).hijos[0].hijos[0]);
      const estrellas = ['ACOSTA', 'MURCIA', 'PEREZ'].filter((k) => f[k].txt.includes('★'));
      const globos = ['ACOSTA', 'MURCIA', 'PEREZ'].map((k) => f[k].tip.split(' / ').pop());
      const caso = '$ ' + pPerez + (eqs.length ? ' con EQ' : ' sin EQ');
      if (pPerez === 5300) {
        assert.deepEqual(estrellas, ['ACOSTA', 'MURCIA', 'PEREZ'], caso);
        assert.deepEqual(globos, ['+0.0% contra el promedio', '+0.0% contra el promedio', '+0.0% contra el promedio'], caso);
      } else {
        assert.deepEqual(estrellas, ['ACOSTA', 'MURCIA'], caso);
        assert.deepEqual(globos, ['+1.1% contra el promedio', '+1.1% contra el promedio', '-4.6% contra el promedio'], caso);
      }
    }
  }
  // ACOSTA y MURCIA pagan los dos $ 5.300; GOMEZ sólo lleva amarillo, que nadie más lleva con precio: no tiene %, y no
  // lleva la ★ aunque los demás estén parejos.
  for (const eqs of [[X7], []]) {
    const v = pantalla(['ACOSTA', 'MURCIA', 'GOMEZ']);
    pintar(v, datos([R('ACOSTA', VERDE, 42, 5300, dia(8)), R('MURCIA', VERDE, 70, 5300, dia(8)), R('GOMEZ', AMARILLO, 50, 30000, dia(8))], eqs));
    const f = v.fila(v.nodo(0, 'MELON'));
    assert.doesNotMatch(f.GOMEZ.txt, /★/, eqs.length ? 'con EQ' : 'sin EQ');
    assert.equal(f.GOMEZ.tip.split(' / ').pop(), 'Sin %: nadie más llevó con precio ninguno de sus productos');
  }
});

test('con ÷3, la plata de una devolución es la del remito: el Total da $ 0,00 y $ 26.500,00, no unos centavos de más o de menos', () => {
  // El blanco viene de a 3 unidades y se compara por unidad (÷3). ACOSTA lleva 5 a $ 5.300 y los devuelve; otra semana
  // lleva 10 y devuelve 5.
  const BL3 = { familia: 'MELON', producto: BLANCO3, op: '/', n: 3 };
  const v = pantalla(['ACOSTA']);
  pintar(v, datos([R('ACOSTA', BLANCO3, 5, 5300, dia(8)), R('ACOSTA', BLANCO3, -5, 5300, dia(9)), R('ACOSTA', BLANCO3, 10, 5300, dia(15)),
    R('ACOSTA', BLANCO3, -5, 5300, dia(16))], [BL3]));
  const bl = v.nodo(1, BLANCO3);
  assert.deepEqual(bl.hijos.map((s) => v.det(s, 0)), [
    { cab: '2 renglones de remito.', tot: 'Total 0 — $ 0,00' },
    { cab: '2 renglones de remito. Precio promedio: $ 1.766,67 por bulto, sobre 15 bultos con precio.', tot: 'Total 15 $ 1.766,67 $ 26.500,00' },
  ]);
});
