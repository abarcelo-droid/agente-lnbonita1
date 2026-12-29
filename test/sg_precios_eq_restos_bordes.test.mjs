// ══ COMPARADOR · LO QUE QUEDA DE DIVIDIR CON LA EQ: LOS CIERRES QUE HAY QUE MIRAR DE A UNO (V1176) ═══════════
//
// Con la equivalencia (EQ) el melón por unidad ×7 se compara por caja: una unidad es 1/7 de caja, y la suma de
// séptimos arrastra un resto de la coma flotante. 2 + 115 + 23 melones dan 19,999999999999996 cajas y no 20; 210
// melones devueltos en 149 y 61 dejan 0,0000000000000018 y no 0. El arreglo cierra ese resto donde la suma se USA:
// los bultos con cerrarSuma y cerrarSumas, y lo que sale de dividirlos o restarlos (un índice, una parte, la plata de
// más o de menos) con aRedondo. Está en sg_precios_analisis.js y en cada herramienta (sg_precios_h_*.js).
//
// sg_precios_eq_restos.test.mjs mira el conjunto: cada herramienta dice lo mismo con la EQ y sin ella, sumado en el
// orden que sea. Este archivo mira de a uno los cierres que ese conjunto no nota cuando falta uno solo: cada caso es
// un escenario chico donde sacar ese cierre del arreglo cambia lo que dice una herramienta. Sin ese cierre la
// herramienta dice otra cosa: «poca base» con 20 cajas justas, «0 sin precio», un aviso que sobra, dos empatados en
// otro orden. Cada caso dice qué cierre protege (el archivo y la cuenta que cierra), la cuenta exacta del resto y
// qué se leía sin el cierre. Unos pocos pasan también sin el arreglo, porque ahí ese resto no aparecía o la cuenta
// caía justa por casualidad: cada uno lo dice. Las herramientas corren sobre una base en memoria (atenderAnalisis
// tal cual), con clientes inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const PAR = await imp('src/servicios/sg_precios_parametros.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const CL = await imp('src/servicios/sg_precios_clusters.js');
const RUTA = fs.readFileSync(path.join(RAIZ, 'src/rutas/sg_precios.js'), 'utf8');

// ── la base ──────────────────────────────────────────────────────────────────────────────
// Las tablas de la ruta del mapa y las del análisis, y los renglones como los guarda la carga, en ese orden: el id
// sale de ahí, y el comparador suma por fecha y, en el mismo día, por id.
function base(filas) {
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
const VERDE = 'VERDE X UNIDAD', GALIA = 'GALIA X UNIDAD', AMARILLO_U = 'AMARILLO X UNIDAD', AMARILLO_13 = 'AMARILLO 13 KG';
// El melón por unidad ×7: una unidad es 1/7 de caja.
const EQ = (producto) => ({ familia: 'MELON', producto, op: 'x', n: 7 });
const X7 = EQ(VERDE), G7 = EQ(GALIA);
const CON_Y_SIN = [['EQ', [X7, G7]], ['sin EQ', []]];
const LUNES = ['2026-11-16', '2026-11-23', '2026-11-30'];
const semanas = (desde, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(desde + 'T00:00:00Z') + i * 7 * 86400000).toISOString().slice(0, 10));
// Los kilos por bulto, cuando el caso los tiene: 2 el melón verde y, a veces, 1,5 el galia.
const KILOS_VERDE = { [VERDE]: 2 }, KILOS_VERDE_GALIA = { [VERDE]: 2, [GALIA]: 1.5 };
// La base con las EQ que se digan (sólo las de los productos que están en lo cargado: la de uno que no está, el
// servidor no la pone) y los kilos que se digan.
function preparar(filas, { eqs = [X7], kilos = {} } = {}) {
  const db = base(filas);
  for (const e of eqs) {
    if (!filas.some((r) => r.familia === e.familia && r.producto === e.producto)) continue;
    const r = PAR.guardarEquivalencia(db, e, 5);
    assert.ok(!r.error, r.error);
  }
  const kg = db.prepare('INSERT INTO sg_precios_kg (item, kg) VALUES (?, ?)');
  for (const [producto, n] of Object.entries(kilos)) kg.run('MELON|' + producto, n);
  return db;
}
// Los clusters, en el orden en que se crean; devuelve sus ids.
const clusters = (db, grupos) => {
  for (const [nombre, claves] of grupos) { const r = CL.crearCluster(db, { nombre, claves }, 5); assert.ok(!r.error, r.error); }
  return CL.leerClusters(db).map((c) => c.id);
};
const idCluster = (db, nombre) => String(CL.leerClusters(db).find((c) => c.nombre === nombre).id);
// El Mercado Central de las semanas que se digan: melón, de lunes a viernes.
function mcba(db, lunes) {
  const ins = db.prepare(`INSERT INTO sg_mcba_precios (fecha, fila, especie, variedad, procedencia, envase, kg, calidad, tamano, grado,
      max_bulto, mo_bulto, min_bulto, max_kg, mo_kg, min_kg, promedio) VALUES (?, ?, 'MELON', 'X', 'P', 'BA', 10, 'EL', 'M', '', NULL, NULL, NULL, 2200, 2000, 1800, 0)`);
  let fila = 0;
  for (const l of lunes) for (let i = 0; i < 5; i++) {
    const d = new Date(l + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + i);
    ins.run(d.toISOString().slice(0, 10), ++fila);
  }
}
// A, B, C y D llevan melón verde con precio (la referencia de los demás, y el corredor).
const LOS_CUATRO = [['A', 120, 5300], ['B', 90, 4900], ['C', 60, 5400], ['D', 30, 5000]];
const cuatro = (f, o) => { for (const [k, u, p] of LOS_CUATRO) f.push(R(k, VERDE, u, p, o)); };

// ── lo que se lee ────────────────────────────────────────────────────────────────────────
const correr = (db, h, q = {}) => {
  const r = CONS.atenderAnalisis(db, { h, ...q });
  assert.equal(r.status, 200, h + ' ' + JSON.stringify(q) + ': ' + JSON.stringify(r.body));
  return r.body.data;
};
const sinTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&#10;/g, ' / ').replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
// Todo lo que se lee de una herramienta, en renglones de texto: fichas, avisos, notas, el vacío, la tabla, y los
// globitos y los textos del dibujo. Con globitosTabla, también los globitos de los casilleros de la tabla (TTIP).
function leible(d, { globitosTabla = false } = {}) {
  const L = [];
  for (const k of d.kpis || []) L.push('KPI ' + k.t + ' = ' + k.v + ' · ' + sinTags(k.s));
  for (const a of d.avisos || []) L.push('AVISO ' + sinTags(a));
  for (const n of d.notas || []) L.push('NOTA ' + sinTags(n));
  if (d.vacio) L.push('VACIO ' + d.vacio.titulo + ' · ' + d.vacio.texto);
  const t = String(d.tabla || '');
  for (const tr of t.split(/<tr[ >]/).slice(1)) L.push('FILA ' + sinTags('<tr ' + tr));
  if (globitosTabla) for (const m of t.matchAll(/(?:title|data-tip)="([^"]*)"/g)) L.push('TTIP ' + sinTags(m[1]));
  const svg = String(d.svg || '');
  for (const m of svg.matchAll(/data-tip="([^"]*)"/g)) L.push('TIP ' + sinTags(m[1]));
  for (const m of svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) L.push('SVG ' + sinTags(m[1]));
  return L;
}
const renglones = (d, re) => leible(d).filter((x) => re.test(x));
// Lo que se lee de un pedido, con los globitos de la tabla; y que un renglón esté (una) o no esté (ninguna).
const lineas = (db, h, q) => leible(correr(db, h, q), { globitosTabla: true });
const una = (L, re, que) => { const x = L.filter((y) => re.test(y)); assert.equal(x.length >= 1, true, 'no está ' + que + '\n' + L.join('\n')); return x; };
const ninguna = (L, re, que) => { const x = L.filter((y) => re.test(y)); assert.deepEqual(x, [], que); };
// Sólo el title de cada casillero de la tabla.
const titulos = (d) => [...String(d.tabla || '').matchAll(/title="([^"]*)"/g)].map((m) => sinTags(m[1]));
// Las fichas de arriba y las notas, sin la marca del renglón.
const kpisDe = (d) => (d.kpis || []).map((k) => k.t + ' = ' + k.v + ' · ' + sinTags(k.s));
const notasDe = (d) => (d.notas || []).map(sinTags);
const NADIE_LLAMAR = 'KPI Para llamar = 0 clientes · nadie se viene quedando atrás (firme)';

// ══ EN VARIAS HERRAMIENTAS A LA VEZ ═════════════════════════════════════════════════════════

test('lo raro y lo devuelto se cancelan: en la matriz, el corredor y el embudo, el globito dice «14 bultos remitidos» y no agrega «(14 con precio)»', () => {
  // Protege el «(N con precio)» del globito del cliente, que se escribe si lo remitido menos lo con precio, cerrado
  // (cerrarSuma(q − qP)), es más que 0: en tipCliente de sg_precios_analisis.js (el globito de la matriz), en el del
  // corredor (sg_precios_h_corredor.js) y en el del embudo (sg_precios_h_embudo.js). X lleva 100 melones a $ 5.250 la
  // primera semana; la segunda, 19 a $ 52.500 (un cero de más: precio raro), y la tercera los devuelve. Lo raro y lo
  // devuelto se cancelan: todo lo remitido (100/7 cajas, «14») tiene precio. Pero cerrarSumas rehace lo remitido como
  // con precio + sin precio + raro, y la devolución cuenta como sin precio: (100/7 − 19/7) + 19/7 da 14,285714285714288
  // y lo con precio, 100/7, 14,285714285714286. La resta da 0,0000000000000018 y no 0, y sin el cierre se leía «14
  // bultos remitidos (14 con precio)». Ese resto lo crea el propio arreglo al rehacer lo remitido: en la base sin el
  // arreglo el caso pasa también.
  const f = [];
  LUNES.forEach((l) => cuatro(f, { fecha: l }));
  f.push(R('X', VERDE, 100, 5250, { fecha: LUNES[0] }), R('X', VERDE, 19, 52500, { fecha: LUNES[1] }), R('X', VERDE, -19, 52500, { fecha: LUNES[2] }));
  const db = preparar(f, { kilos: KILOS_VERDE_GALIA });
  for (const h of ['matriz', 'corredor', 'embudo']) {
    const L = lineas(db, h, {});
    una(L, /^TIP CLIENTE X \/ 14 bultos remitidos \/ /, h + ': el globito de X');
    ninguna(L, /bultos remitidos \(\d+ con precio\)/, h + ': todo lo remitido tiene precio');
  }
});

test('el que llevó en consignación y devolvió todo esa misma semana no cuenta como «los demás todavía no tienen precio»: ni en la evolución, ni en el índice, ni en la ficha', () => {
  // Protege lo que llevaron los demás en la misma semana, cerrado antes de decidir si alguien más llevó lo mismo: en
  // sg_precios_h_evolucion.js y en sg_precios_h_indice.js, lo del producto en la semana menos lo suyo
  // (cerrarSuma(cel.tot.q − lo suyo), que arma «los demás todavía no tienen precio»); en sg_precios_h_ficha.js, lo de
  // cada uno de los demás (cerrarSuma(x.q)). K es el único con precio en el galia (14 melones). J se llevó 210 en
  // consignación y los devolvió esa misma semana, 149 y 61: en exacto nadie más llevó galia, pero en séptimos
  // 210/7 − 149/7 − 61/7 da 0,0000000000000018 y no 0. Sin el cierre, la evolución y el índice decían «los demás que
  // llevaron lo mismo la misma semana todavía no tienen precio», y la ficha, «Los demás todavía no tienen precio».
  const f = [];
  semanas('2026-11-16', 3).forEach((s, i) => {
    for (const [k, u, p] of LOS_CUATRO) f.push(R(k, VERDE, u + i, p, { fecha: s }));
  });
  f.push(R('J', GALIA, 210, 0, { fecha: '2026-11-23' }), R('J', GALIA, -149, 0, { fecha: '2026-11-25' }), R('J', GALIA, -61, 0, { fecha: '2026-11-26' }));
  f.push(R('K', GALIA, 14, 5600, { fecha: '2026-11-24' }));
  const db = preparar(f, { eqs: [X7, G7] });
  const NADIE = /nadie más llevó lo mismo la misma semana/, SIN = /todavía no tienen precio/;
  const ev = renglones(correr(db, 'evolucion', {}), /^FILA CLIENTE K /);
  assert.deepEqual(ev, ['FILA CLIENTE K — — — — — Afuera: nadie más llevó lo mismo la misma semana (2 bultos)']);
  const ix = renglones(correr(db, 'indice', {}), /CLIENTE K/).filter((x) => x.startsWith('FILA'));
  assert.equal(ix.length, 1); assert.match(ix[0], NADIE); assert.doesNotMatch(ix[0], SIN);
  const fi = leible(correr(db, 'ficha', { cliente: 'K' }));
  assert.match(fi.find((x) => x.startsWith('VACIO')), /^VACIO No hay con qué comparar · /);
  assert.match(fi.find((x) => x.startsWith('FILA MELON · GALIA')), NADIE);
  assert.deepEqual(fi.filter((x) => SIN.test(x)), []);
});

test('el lote y el pareto: K, con un remito de precio raro devuelto entero, no tiene «sin precio» ni «(… con precio)» de más', () => {
  // Protege lo sin precio de un cliente, cerrado (cerrarSuma(q − qP)) antes de escribirlo: en sg_precios_h_lote.js, el
  // globito de su renglón en «Sin comparar» («N con precio y M sin precio»); en sg_precios_h_pareto.js, el globito del
  // que no tiene precio comparable («N bultos remitidos (M con precio)»). K lleva 10 melones a $ 53.000 (raro) y los
  // devuelve, y 25 a $ 5.300 en otro lote: todo lo remitido tiene precio. Pero lo remitido que rehace cerrarSumas,
  // (25/7 − 10/7) + 10/7 (la devolución cuenta como sin precio), da 3,571428571428572 y lo con precio, 25/7,
  // 3,5714285714285716: la resta da 0,00000000000000044 y no 0, y sin el cierre se leía «4 con precio y 0 sin precio»
  // en el lote y «4 bultos remitidos (4 con precio)» en el pareto. Ese resto lo crea el propio arreglo al rehacer lo
  // remitido: en la base sin el arreglo el caso pasa también.
  const f = [];
  for (const [k, u, p] of LOS_CUATRO.slice(0, 3)) f.push(R(k, VERDE, u, p, { fecha: '2026-12-01', partida: '7001' }));
  f.push(R('K', VERDE, 10, 53000, { fecha: '2026-12-02', partida: '7001' }), R('K', VERDE, -10, 53000, { fecha: '2026-12-03', partida: '7001' }),
    R('K', VERDE, 25, 5300, { fecha: '2026-12-08', partida: '9001' }));
  for (const [caso, eqs] of CON_Y_SIN) {
    const db = preparar(f, { eqs, kilos: KILOS_VERDE });
    const n = caso === 'EQ' ? '4' : '25';
    const d = correr(db, 'lote', {});
    assert.ok(leible(d).some((x) => x.startsWith('FILA CLIENTE K ' + n + ' ')), caso + ': K en «Sin comparar»');
    assert.deepEqual(titulos(d).filter((x) => /^\d+ con precio/.test(x)), [n + ' con precio'], caso + ': globito de K');
    const tips = leible(correr(db, 'pareto', {})).filter((x) => x.startsWith('TIP CLIENTE K '));
    assert.ok(tips.length > 0, caso + ': falta el globito de K en pareto');
    for (const t of tips) assert.equal(t.split(' / ')[1], n + ' bultos remitidos', caso + ': ' + t);
  }
});

test('la matriz y el pareto: lo sin kilos y sin valorizar que se cancela (galia ×7: 5 de E, y F devuelve 1 y 4) no se avisa', () => {
  // Protege los totales de lo que no tiene kilos y de lo que no se pudo valorizar (cerrarSuma de la suma de qSinKg y de
  // qSinValor de los clientes): en sg_precios_h_matriz.js y en sg_precios_h_pareto.js. Desde el 30/11, E se lleva 5
  // galia en consignación y F devuelve 1 y 4 (de los 5 que se había llevado el 20/11, antes de lo que se mira): el
  // galia no tiene kilos ni precio, y se cancela. En séptimos, cliente por cliente, 5/7 + (−1/7 − 4/7) da
  // 0,00000000000000011 y no 0, y sin el cierre se avisaba de «**0 bultos**» sin kilos o sin valorizar.
  const f = [];
  cuatro(f, { fecha: '2026-11-30' });
  f.push(R('F', GALIA, 5, 0, { fecha: '2026-11-20' }), R('E', GALIA, 5, 0, { fecha: '2026-12-01' }),
    R('F', GALIA, -1, 0, { fecha: '2026-12-02' }), R('F', GALIA, -4, 0, { fecha: '2026-12-02' }));
  for (const [caso, eqs] of CON_Y_SIN) {
    const db = preparar(f, { eqs, kilos: KILOS_VERDE });
    for (const [h, q] of [['matriz', {}], ['matriz', { ejeX: 'kg' }], ['pareto', {}], ['pareto', { volumen: 'kg' }]]) {
      const L = leible(correr(db, h, { desde: '2026-11-30', ...q }));
      assert.deepEqual(L.filter((x) => /^AVISO \*\*[\d.,]+ bultos\*\* .*(no tienen los kilos|no se pudieron valorizar)/.test(x)), [],
        caso + ' · ' + h + ' ' + JSON.stringify(q));
    }
  }
});

// ══ EL CALOR ════════════════════════════════════════════════════════════════════════════

test('el calor: 70 melones comparados son 10 cajas justas y alcanzan para pintar el casillero, que no queda en gris', () => {
  // Protege, en sg_precios_h_calor.js, lo comparado de cada casillero (cerrarSuma(y.qComp)), que se mide contra el
  // mínimo para pintarlo (MIN_BULTOS_CASILLERO, 10 bultos). X lleva 1, 57 y 12 melones con precio, uno por semana: 70
  // melones son 10 cajas, pero en séptimos 1/7 + 57/7 + 12/7 da 9,999999999999998, y sin el cierre el casillero quedaba
  // en gris («Poca base: 10 bultos para comparar»; la ficha, «(1 en gris)»).
  const f = [];
  LUNES.forEach((l, i) => { cuatro(f, { fecha: l }); f.push(R('X', VERDE, [1, 57, 12][i], 5250, { fecha: l })); });
  const db = preparar(f, { kilos: KILOS_VERDE_GALIA });
  const L = lineas(db, 'calor', {});
  una(L, /^KPI Clientes × familias medidos = 5 × 1 · 5 casilleros con comparación$/, 'la ficha sin «en gris»');
  una(L, /^TTIP 10 bultos para comparar$/, 'el globito del casillero de X');
  ninguna(L, /Poca base: 10 bultos/, 'el casillero de X no tiene poca base');
});

test('el calor por familia: dos productos con el mismo volumen van por nombre, como sin la EQ', () => {
  // Protege, en sg_precios_h_calor.js, las sumas de cada columna (cerrarSumas de cada producto), que deciden su orden:
  // por volumen valorizado, por bultos y, si empatan, por nombre. VERDE (A 1, B 12 y C 1 melón) y GALIA (A 7 y B 7) a
  // $ 760 el melón: 14 melones cada uno, 2 cajas a $ 5.320, el mismo volumen valorizado ($ 10.640), y empatan en
  // bultos: van por nombre, como sin la EQ. En séptimos VERDE suma 1/7 + 12/7 + 1/7 = 1,9999999999999998 cajas y
  // $ 10.640,000000000002, contra 2 y $ 10.640 justos de GALIA: sin el cierre VERDE pasaba adelante.
  const o = { fecha: '2026-12-01' };
  const f = [R('A', VERDE, 1, 760, o), R('B', VERDE, 12, 760, o), R('C', VERDE, 1, 760, o), R('A', GALIA, 7, 760, o), R('B', GALIA, 7, 760, o)];
  for (const eqs of [[], [X7, G7]]) {
    const L = lineas(preparar(f, { eqs, kilos: KILOS_VERDE_GALIA }), 'calor', { familia: 'MELON' });
    const [cab] = una(L, /^FILA Cliente Bultos /, 'la cabecera');
    assert.ok(cab.startsWith('FILA Cliente Bultos GALIA X UNIDAD VERDE X UNIDAD'), (eqs.length ? 'con' : 'sin') + ' la EQ: ' + cab);
  }
});

// ══ EL CORREDOR ═════════════════════════════════════════════════════════════════════════

test('el corredor por productos: la consignación devuelta en la misma semana no deja «0 sin precio» en el globito de la semana', () => {
  // Protege, en sg_precios_h_corredor.js, las sumas de cada producto en cada semana (cerrarSumas de cada celda). G se
  // lleva 1 + 5 melones en consignación y devuelve los 6 la misma semana: lo sin precio de esa semana es 0, pero en
  // séptimos 1/7 + 5/7 − 6/7 da 0,00000000000000011 y no 0, y el globito decía «4 clientes, 43 bultos con precio y 0
  // sin precio (0%)».
  const f = [];
  LUNES.forEach((l) => cuatro(f, { fecha: l }));
  f.push(R('G', VERDE, 1, 0, { fecha: LUNES[2] }), R('G', VERDE, 5, 0, { fecha: LUNES[2] }), R('G', VERDE, -6, 0, { fecha: '2026-12-02' }));
  const L = lineas(preparar(f, { kilos: KILOS_VERDE_GALIA }), 'corredor', { vista: 'productos' });
  una(L, /^TIP MELON · VERDE X UNIDAD · semana del 30\/11 al 6\/12 \/ .* \/ 4 clientes, 43 bultos con precio$/, 'el globito de la semana');
  ninguna(L, /sin precio \(0%\)/, 'nada sin precio esa semana');
});

test('el corredor por productos: dos productos con el mismo volumen van por nombre, como sin la EQ', () => {
  // Protege, en sg_precios_h_corredor.js, las sumas de cada producto (cerrarSumas de cada producto), que deciden el
  // orden de los renglones: por volumen valorizado, por bultos y por nombre. El caso del calor: VERDE (A 1, B 12 y C 1
  // melón) y GALIA (A 7 y B 7) a $ 760 el melón, 2 cajas cada uno y $ 10.640. En séptimos VERDE suma 1,9999999999999998
  // cajas y $ 10.640,000000000002: sin el cierre pasaba adelante de GALIA.
  const o = { fecha: '2026-12-01' };
  const f = [R('A', VERDE, 1, 760, o), R('B', VERDE, 12, 760, o), R('C', VERDE, 1, 760, o), R('A', GALIA, 7, 760, o), R('B', GALIA, 7, 760, o)];
  for (const eqs of [[], [X7, G7]]) {
    const L = lineas(preparar(f, { eqs, kilos: KILOS_VERDE_GALIA }), 'corredor', { vista: 'productos' });
    const g = L.findIndex((x) => x.startsWith('FILA MELON · GALIA X UNIDAD')), v = L.findIndex((x) => x.startsWith('FILA MELON · VERDE X UNIDAD'));
    assert.ok(g >= 0 && v > g, (eqs.length ? 'con' : 'sin') + ' la EQ, GALIA va antes que VERDE:\n' + L.join('\n'));
  }
});

test('el corredor con un cluster sacado: la consignación devuelta no deja el aviso de lo «sin precio todavía» de los que arman el corredor', () => {
  // Protege, en sg_precios_h_corredor.js, las sumas de todos los que arman el corredor (cerrarSumas(deBase)). Clusters
  // SUPER (A, B, E, H) y RESTO (C, D, F, I, G); se mira sólo SUPER, contra los de afuera (los de RESTO, que arman el
  // corredor). G se lleva 1 + 5 melones en consignación y los devuelve la misma semana: lo sin precio de los que arman
  // el corredor es 0, pero en séptimos 1/7 + 5/7 − 6/7 da 0,00000000000000011 y no 0, y salía el aviso de «0% de lo
  // remitido a todos los clientes que arman el corredor está sin precio todavía (0 bultos en consignación sin
  // liquidar)».
  const f = [];
  LUNES.forEach((l) => {
    cuatro(f, { fecha: l });
    for (const [k, u, p] of [['E', 50, 5200], ['F', 60, 5100], ['H', 70, 5250], ['I', 70, 5150]]) f.push(R(k, VERDE, u, p, { fecha: l }));
  });
  f.push(R('G', VERDE, 1, 0, { fecha: LUNES[2] }), R('G', VERDE, 5, 0, { fecha: LUNES[2] }), R('G', VERDE, -6, 0, { fecha: '2026-12-02' }));
  const db = preparar(f, { kilos: KILOS_VERDE_GALIA });
  clusters(db, [['SUPER', ['A', 'B', 'E', 'H']], ['RESTO', ['C', 'D', 'F', 'I', 'G']]]);
  for (const vista of ['clientes', 'productos']) {
    const L = lineas(db, 'corredor', { vista, unidad: 'clusters', clusters: idCluster(db, 'SUPER') });
    una(L, /^KPI Bultos juzgados = 100% · /, vista + ': SUPER se juzga');
    ninguna(L, /sin precio todavía\*\*/, vista + ': no queda nada sin precio');
  }
});

test('el corredor: el que devolvió todo queda en 0 bultos y sin precio («Provisorio»), no «Puede ser casualidad»', () => {
  // Protege, en sg_precios_h_corredor.js, las sumas de cada cliente (cerrarSumas de cada uno, antes de sacar su parte
  // con precio). Z lleva 40, 40 y 70 melones con precio y devuelve los 150 el jueves de la última semana: queda en 0
  // bultos y sin precio, «Provisorio» (lo dice el manual de la EQ). La devolución cuenta como sin precio: lo con
  // precio, 40/7 + 40/7 + 70/7, da 21,42857142857143, lo devuelto, −150/7, da −21,428571428571427, y lo remitido queda
  // en 0,0000000000000036 y no 0. Sin el cierre la parte con precio, dividida por eso, salía enorme y Z pasaba a «Puede
  // ser casualidad».
  const f = [];
  LUNES.forEach((l, i) => { cuatro(f, { fecha: l }); f.push(R('Z', VERDE, [40, 40, 70][i], 5250, { fecha: l })); });
  f.push(R('Z', VERDE, -150, 5250, { fecha: '2026-12-03' }));
  const L = lineas(preparar(f, { kilos: KILOS_VERDE_GALIA }), 'corredor', {});
  const [fila] = una(L, /^FILA CLIENTE Z /, 'el renglón de Z');
  assert.match(fila, / Provisorio$/, fila);
  una(L, /^TIP CLIENTE Z \/ 0 bultos remitidos \/ .*⚠ Provisorio: 100% de sus bultos todavía no tiene precio/, 'el globito de Z');
  ninguna(L, /Puede ser casualidad/, 'Z no tiene precio: no se juzga la casualidad');
});

test('el corredor: la mitad justa debajo del piso no es «más de la mitad»', () => {
  // Protege, en sg_precios_h_corredor.js, la parte de lo juzgado que cae en cada tramo (aRedondo(lo del tramo / lo
  // juzgado)). K lleva cada semana la mitad a $ 4.000 (debajo del piso) y la mitad a $ 5.300: 36, 38 y 31 melones de
  // cada uno. Tiene base firme y paga menos, pero lo suyo debajo del piso es la mitad justa (15 de 30 cajas), no «más
  // de la mitad». En séptimos, 36/7 + 38/7 + 31/7 da 15,000000000000002, y sobre las 30 cajas juzgadas (ya cerradas),
  // 0,5000000000000001: sin el cierre la nota ponía «CLIENTE K (50%)» en «Más de la mitad debajo del piso». En la base
  // sin el arreglo lo juzgado tampoco estaba cerrado (30,000000000000004) y la división daba 0,5 justo por casualidad:
  // ahí el caso pasa igual.
  const f = [];
  LUNES.forEach((l, i) => {
    cuatro(f, { fecha: l });
    f.push(R('K', VERDE, [36, 38, 31][i], 4000, { fecha: l }), R('K', VERDE, [36, 38, 31][i], 5300, { fecha: l }));
  });
  const L = lineas(preparar(f, { kilos: KILOS_VERDE_GALIA }), 'corredor', {});
  una(L, /^TIP CLIENTE K \/ .*Debajo del piso: 50% \(15 bultos\).*Firme: paga menos que lo del medio/, 'K tiene base firme y la mitad debajo');
  const [nota] = una(L, /^NOTA (\*\*Más de la mitad debajo del piso\*\*|Ningún cliente con base firme)/, 'la nota de la mitad');
  assert.ok(!nota.includes('CLIENTE K'), nota);
});

test('el corredor: si lo devuelto iguala lo comprado, la ficha dice «0% de lo remitido está sin precio todavía»', () => {
  // Protege, en sg_precios_h_corredor.js, el total remitido de la ficha «Bultos juzgados» (cerrarSuma de lo de los
  // juzgados más lo de los de afuera). A, B, C, D y K compran 120, 90, 62, 30 y 50 melones; M devuelve 352 que se había
  // llevado antes: lo remitido en lo que se mira es 0, pero en séptimos (120 + 90 + 62 + 30 + 50)/7 − 352/7, sumado
  // cliente por cliente, da 0,0000000000000071 y no 0, y lo sin precio, dividido por eso, daba
  // «-707.708.512.872.506.496% de lo remitido está sin precio todavía».
  const o = { fecha: LUNES[2] };
  const f = [];
  for (const [k, u, p] of [['A', 120, 5300], ['B', 90, 4900], ['C', 62, 5400], ['D', 30, 5000], ['K', 50, 5350]]) f.push(R(k, VERDE, u, p, o));
  f.push(R('M', VERDE, -352, 5300, { fecha: '2026-12-02' }));
  const db = preparar(f, { kilos: KILOS_VERDE_GALIA });
  for (const vista of ['clientes', 'productos']) {
    const L = lineas(db, 'corredor', { vista });
    una(L, /^KPI Bultos juzgados = 100% · de los que tienen precio; 0% de lo remitido está sin precio todavía$/, vista + ': la ficha');
  }
});

test('el corredor: lo sin precio que se cancela entre dos clientes no deja el aviso de «0% sin precio todavía»', () => {
  // Protege, en sg_precios_h_corredor.js, el total sin precio de la ficha «Bultos juzgados» (cerrarSuma de lo sin
  // precio de los juzgados y de los de afuera). E tiene 1 + 5 melones en consignación; F compró 6 con precio y los
  // devolvió, y la devolución cuenta como sin precio: lo sin precio se cancela entre los dos, pero en séptimos
  // (1/7 + 5/7) + (−6/7) da 0,00000000000000011 y no 0, y salía el aviso de «0% de lo remitido está sin precio todavía
  // (0 bultos en consignación sin liquidar)».
  const f = [];
  LUNES.forEach((l) => cuatro(f, { fecha: l }));
  f.push(R('F', VERDE, 6, 5300, { fecha: LUNES[1] }), R('F', VERDE, -6, 5300, { fecha: '2026-11-25' }));
  f.push(R('E', VERDE, 1, 0, { fecha: LUNES[2] }), R('E', VERDE, 5, 0, { fecha: LUNES[2] }));
  const db = preparar(f, { kilos: KILOS_VERDE_GALIA });
  for (const vista of ['clientes', 'productos']) {
    const L = lineas(db, 'corredor', { vista });
    una(L, /^KPI Bultos juzgados = /, vista + ': la ficha');
    ninguna(L, /sin precio todavía\*\*/, vista + ': no queda nada sin precio');
  }
});

// ══ LA EVOLUCIÓN ════════════════════════════════════════════════════════════════════════

test('la evolución: la caída con el margen alto en 0 justo no es firme (los sorteos de 100 contra 100 dan 0)', () => {
  // Protege, en sg_precios_h_evolucion.js, los índices de cada sorteo de la caída (aRedondo(100 × pagado / referencia)
  // de las semanas de «ahora» y de las de «antes»). X pagó a precio de lista la primera semana (8 melones), 10% más las
  // dos siguientes (50 y 50 a 5830) y a precio de lista las 4 últimas (300 por semana). Los sorteos que sacan tres
  // veces la primera semana de «antes» dan 100 − 100 = 0 justo (son 15 de 400): el margen alto de la caída es 0 y no
  // hay alerta. Los demás llevan 13, 11 y 5 la primera semana y 17, 99 y 24 las últimas, y sumados en séptimos el
  // índice crudo de esas semanas tiene un pelo de más o de menos: las de «ahora» dan 99,99999999999999 y
  // 99,99999999999997, y las de «antes», 100,00000000000003, 100,00000000000001 y 100,00000000000004. Sin cerrar unas u
  // otras, esos sorteos caen debajo de 0 y se leía «Para llamar = 1 cliente · CLIENTE X: se viene quedando atrás».
  const S = semanas('2026-10-06', 7);
  const plan = [[[['A', 13], ['B', 11], ['C', 5]], 8, 5300], [[['A', 120], ['B', 90], ['C', 60]], 50, 5830],
    [[['A', 120], ['B', 90], ['C', 60]], 50, 5830], ...Array(4).fill([[['A', 17], ['B', 99], ['C', 24]], 300, 5300])];
  const f = [];
  plan.forEach(([otros, qx, px], i) => {
    for (const [k, u] of otros) f.push(R(k, VERDE, u, 5300, { fecha: S[i] }));
    f.push(R('X', VERDE, qx, px, { fecha: S[i] }));
  });
  const d = correr(preparar(f), 'evolucion', {});
  assert.deepEqual(renglones(d, /^KPI Para llamar/), [NADIE_LLAMAR]);
  assert.deepEqual(renglones(d, /^NOTA \*\*Para llamar/), []);
  assert.match(renglones(d, /^FILA CLIENTE X /)[0], /−9,3 .* Sin cambio firme$/);
});

test('la evolución: tres semanas pagando el 97% justo no son «menos de 97»', () => {
  // Protege, en sg_precios_h_evolucion.js, el índice de cada semana (aRedondo(100 × pagado / referencia)). X paga a
  // precio de lista dos semanas y 5141 (el 97% de 5300) las tres últimas, 70 melones (×7) por semana. Sin cerrar, las
  // del 97% dan 96,99999999999999 (y las de lista, 99,99999999999997 y 99,99999999999999): eran «menos de 97» y se leía
  // «Para llamar = 1 cliente · CLIENTE X: se viene quedando atrás».
  const S = semanas('2026-10-20', 5);
  const f = [];
  S.forEach((s, i) => {
    for (const [k, u] of [['A', 17], ['B', 99], ['C', 24]]) f.push(R(k, VERDE, u, 5300, { fecha: s }));
    f.push(R('X', VERDE, 70, i < 2 ? 5300 : 5141, { fecha: s }));
  });
  const d = correr(preparar(f), 'evolucion', {});
  assert.deepEqual(renglones(d, /^KPI Para llamar/), [NADIE_LLAMAR]);
  assert.deepEqual(renglones(d, /^NOTA \*\*Para llamar/), []);
  assert.match(renglones(d, /^FILA CLIENTE X /)[0], /Pocas semanas \(5\)$/);
});

test('la evolución: un elegido que paga el 82% justo deja el eje en 80', () => {
  // Protege, en sg_precios_h_evolucion.js, el índice de cada punto del dibujo (aRedondo(100 × pagado / referencia) de
  // las semanas que junta). X (elegido) paga 4346 (el 82% de 5300) tres semanas: sus puntos dan 82 y el eje va de 80 a
  // 120, de 5 en 5. Sin cerrar dan 81,99999999999999 y las marcas del eje pasaban a ir de 10 en 10 (80, 90, 100, 110,
  // 120).
  const f = [];
  for (const s of semanas('2026-11-03', 3)) {
    for (const [k, u] of [['A', 17], ['B', 99], ['C', 24]]) f.push(R(k, VERDE, u, 5300, { fecha: s }));
    f.push(R('X', VERDE, 70, 4346, { fecha: s }));
  }
  const db = preparar(f);
  for (const q of [{ clientes: 'X' }, { clientes: 'X', puntos: '1' }]) {
    const ticks = renglones(correr(db, 'evolucion', q), /^SVG \d+$/).map((x) => Number(x.slice(4)));
    assert.deepEqual(ticks, [80, 85, 90, 95, 100, 105, 110, 115, 120], JSON.stringify(q));
  }
});

test('la evolución: 20 cajas justas en las últimas semanas alcanzan para la caída y para la racha', () => {
  // Protege, en sg_precios_h_evolucion.js, lo comparado de las últimas semanas, cerrado antes de medirlo contra el
  // mínimo de 20 bultos: el de la caída (cerrarSuma(qRec)) y el de la racha (cerrarSuma(qComp)). X pagó 10% más tres
  // semanas (70 melones), no llevó la cuarta y las tres últimas pagó el 80% (4240): 17, 99 y 24 melones = 20 cajas, que
  // sumadas semana por semana dan 19,999999999999996. Sin el cierre de la caída, el renglón perdía «cayó en las últimas
  // 4 semanas»; sin el de la racha, «pagó menos de 97 las últimas 3 semanas».
  const S = semanas('2026-10-06', 7);
  const QX = [70, 70, 70, 0, 17, 99, 24], PX = [5830, 5830, 5830, 0, 4240, 4240, 4240];
  const f = [];
  S.forEach((s, i) => {
    for (const [k, u] of [['A', 120], ['B', 90], ['C', 60]]) f.push(R(k, VERDE, u, 5300, { fecha: s }));
    if (QX[i]) f.push(R('X', VERDE, QX[i], PX[i], { fecha: s }));
  });
  const d = correr(preparar(f), 'evolucion', {});
  assert.match(renglones(d, /^FILA CLIENTE X /)[0], /Para llamar: cayó en las últimas 4 semanas y pagó menos de 97 las últimas 3 semanas$/);
  assert.match(renglones(d, /^NOTA \*\*Para llamar, CLIENTE X/)[0], /puntos menos que antes \(110,0\); pagó menos de 97 las últimas 3 semanas \(80, 80, 80\)/);
});

test('la evolución: la tendencia con los sorteos de pendiente 0 justa no es firme', () => {
  // Protege, en sg_precios_h_evolucion.js, el índice de cada semana dentro de la pendiente (el logaritmo de
  // aRedondo(pagado / referencia)). E pagó 30% más las tres primeras de doce semanas (6890) y a precio de lista las
  // nueve siguientes, 300 melones (×7) por semana. Los sorteos de semanas que caen sólo en las de lista dan pendiente 0
  // justa (son más de 10 de 400 con la semilla de E): el margen alto de la tendencia queda en 0 y no es firme. Sin
  // cerrar, las semanas de lista dan 0,9999999999999999, 0,9999999999999998 o 0,9999999999999997 (y las del 30% más,
  // 1,2999999999999996): esos sorteos dejan de dar 0 justo y se leía «Para llamar = 1 cliente · CLIENTE E: se viene
  // quedando atrás».
  const f = [];
  semanas('2026-08-04', 12).forEach((s, i) => {
    for (const [k, u] of [['A', 17], ['B', 99], ['C', 24]]) f.push(R(k, VERDE, u, 5300, { fecha: s }));
    f.push(R('E', VERDE, 300, i < 3 ? 6890 : 5300, { fecha: s }));
  });
  const d = correr(preparar(f), 'evolucion', {});
  assert.deepEqual(renglones(d, /^KPI Para llamar/), [NADIE_LLAMAR]);
  assert.match(renglones(d, /^FILA CLIENTE E /)[0], /Sin cambio firme$/);
  assert.match(renglones(d, /^KPI Vienen subiendo/)[0], /= 1 cliente · CLIENTE A \(firme\)$/);
});

// ══ «POR QUÉ PAGA DISTINTO» ═════════════════════════════════════════════════════════════

test('«Por qué»: el que compara el 80% justo de lo suyo con precio no queda con un «20% sin comparar»', () => {
  // Protege, en sg_precios_analisis.js, la parte de lo suyo con precio que cada cliente compara (aRedondo(qComp / qP)
  // en comparables). El 80% es lo que pide «Por qué paga distinto» (MIN_COBERTURA): con el 80% no se avisa. X lleva con
  // precio 40, 40 y 80 melones verdes (uno por semana, contra A, B, C y D) y 40 galia que no lleva nadie más: compara
  // 160 de 200 melones, el 80% justo. En séptimos es 22,857142857142858 / 28,571428571428573, que da
  // 0,7999999999999999, y sin el cierre X quedaba «firme · 20% sin comparar».
  const f = [];
  LUNES.forEach((l, i) => { cuatro(f, { fecha: l }); f.push(R('X', VERDE, [40, 40, 80][i], 5250, { fecha: l })); });
  f.push(R('X', GALIA, 40, 4000, { fecha: '2026-12-02' }));
  const db = preparar(f, { eqs: [X7, G7], kilos: KILOS_VERDE_GALIA });
  for (const q of [{}, { orden: 'diferencia' }]) {
    const L = lineas(db, 'explica', q);
    const [fila] = una(L, /^FILA CLIENTE X /, 'el renglón de X');
    assert.match(fila, / firme$/, fila);
    ninguna(L, /sin comparar|no tuvo con quién compararse/, 'X compara el 80% justo: no se avisa');
  }
});

test('«Por qué»: lo raro y lo devuelto que se cancelan no son «remitidos sin precio» en el globito del cliente', () => {
  // Protege, en sg_precios_h_explica.js, el «(de N remitidos: lo sin precio no entra en esta cuenta)» del globito, que
  // se escribe si lo remitido menos lo con precio, cerrado (cerrarSuma(q − qP)), es más que 0. K llevó 20 verdes con
  // precio, 5 con un precio mal cargado (53: raro), 1 en consignación y devolvió 6 con precio: lo remitido es lo con
  // precio (20 + 5 + 1 − 6). Pero cerrarSumas rehace lo remitido como con precio + sin precio (la consignación y la
  // devolución) + raro: (20/7 + (1/7 − 6/7)) + 5/7 da 2,8571428571428577 y lo con precio, 20/7, 2,857142857142857. La
  // resta da 0,00000000000000044 y no 0, y sin el cierre el globito agregaba «(de 3 remitidos: lo sin precio no entra
  // en esta cuenta)». Ese resto lo crea el propio arreglo al rehacer lo remitido: en la base sin el arreglo el caso
  // pasa también.
  const f = [];
  for (const [k, u] of [['A', 120], ['B', 90], ['C', 60]]) f.push(R(k, VERDE, u, 5300, { fecha: '2026-11-17' }));
  f.push(R('K', VERDE, 20, 5300, { fecha: '2026-11-17' }), R('K', VERDE, 5, 53, { fecha: '2026-11-17' }),
    R('K', VERDE, 1, 0, { fecha: '2026-11-18' }), R('K', VERDE, -6, 5300, { fecha: '2026-11-19' }));
  // El globito del resumen (la barra entera del cliente).
  const tip = renglones(correr(preparar(f), 'explica', {}), /^TIP CLIENTE K \/ Por bulto pagó /);
  assert.equal(tip.length, 1);
  assert.match(tip[0], / \/ 3 bultos con precio \/ ⚠ Poca base/);
  assert.doesNotMatch(tip[0], /remitidos/);
});

test('«Por qué»: el 10% justo sin comparar no pasa el umbral del aviso «no tuvo con quién compararse»', () => {
  // Protege, en sg_precios_h_explica.js, la parte de lo con precio que quedó sin comparar
  // (aRedondo(qSinComp / qPExpl)). K, A y B llevan verde (×7) la semana del 9/11 (60, 42 y 24) y K 14 más sola la
  // siguiente: 14 de 140 melones, el 10% justo. Pero lo con precio, sumado cliente por cliente,
  // (60/7 + 14/7) + 42/7 + 24/7, da 19,999999999999996, y las 2 cajas sin comparar, divididas por eso,
  // 0,10000000000000002: sin el cierre pasaba el umbral y avisaba «El 10% de los bultos con precio no tuvo con quién
  // compararse la misma semana».
  const f = [R('K', VERDE, 60, 5300, { fecha: '2026-11-10' }), R('A', VERDE, 42, 5300, { fecha: '2026-11-10' }),
    R('B', VERDE, 24, 5300, { fecha: '2026-11-10' }), R('K', VERDE, 14, 5300, { fecha: '2026-11-17' })];
  const db = preparar(f);
  for (const q of [{}, { momento: 'semana' }]) assert.deepEqual(renglones(correr(db, 'explica', q), /no tuvo con quién compararse/), [], JSON.stringify(q));
});

test('«Por qué» por clusters: si nadie de afuera tiene precio, dice «probá con otras fechas»', () => {
  // Protege, en sg_precios_h_explica.js, la cuenta que separa «nadie de afuera tiene precio» de «no se cruzaron»: lo
  // con precio de todos menos lo del cluster, cerrado (cerrarSuma(general.qP − qP del cluster), y antes
  // cerrarSuma(qT − qP) al sacarlo de la cuenta). Sólo SUPER (K y M) elegido; los de RESTO llevaron todo en
  // consignación. K 40, M 40 y K 57 verdes (×7): lo con precio de todos, cliente por cliente, (40/7 + 57/7) + 40/7,
  // menos lo del cluster, renglón por renglón, 40/7 + 40/7 + 57/7, da 0,0000000000000036 y no 0. Sin cerrar
  // general.qP − qP se leía «Probá con «el mismo mes» o con más fechas»; sin cerrar qT − qP, «nadie de afuera del
  // cluster llevó lo mismo la misma semana».
  const f = [R('K', VERDE, 40, 5300, { fecha: '2026-11-16' }), R('M', VERDE, 40, 5300, { fecha: '2026-11-17' }),
    R('K', VERDE, 57, 5300, { fecha: '2026-11-18' }), R('A', VERDE, 30, 0, { fecha: '2026-11-17' }), R('B', VERDE, 20, 0, { fecha: '2026-11-17' })];
  const db = preparar(f);
  const ids = clusters(db, [['SUPER', ['K', 'M']], ['RESTO', ['A', 'B']]]);
  const d = correr(db, 'explica', { unidad: 'clusters', clusters: String(ids[0]) });
  assert.equal(d.vacio.titulo, 'El cluster elegido no se puede explicar');
  assert.equal(d.vacio.texto, '«SUPER» tiene remitos, pero no se puede explicar: ningún cliente de afuera del cluster tiene precio para comparar. '
    + 'Probá con otras fechas, o agregá arriba otro cluster.');
});

// Dos semanas iguales, ×7 los dos productos. Los demás: A galia 10 y verde 7, B galia 60 y verde 39, C verde 24
// (140 melones = 20 cajas por semana), el galia a 7.000 y el verde a 5.000: por melón, 6.000 (por caja, 42.000).
// K paga el 1% menos en cada producto (6.930 y 4.950) pero lleva más galia (111 y 87 por semana): por melón le da
// 6.060, el 1% justo MÁS que los demás. Paga más por bulto y menos por lo mismo: el promedio por bulto engaña. Los
// renglones de cada cliente se cargan en el orden que se diga, con los mismos números de remito.
function filasDelUnoPorCiento(orden) {
  ID = 0;
  const f = [];
  for (const s of ['2026-11-10', '2026-11-17']) {
    const por = {
      A: [R('A', GALIA, 10, 7000, { fecha: s }), R('A', VERDE, 7, 5000, { fecha: s })],
      B: [R('B', GALIA, 60, 7000, { fecha: s }), R('B', VERDE, 39, 5000, { fecha: s })],
      C: [R('C', VERDE, 24, 5000, { fecha: s })],
      K: [R('K', GALIA, 111, 6930, { fecha: s }), R('K', VERDE, 87, 4950, { fecha: s })],
    };
    for (const k of orden) f.push(...por[k]);
  }
  return f;
}

test('«Por qué»: el que paga por bulto el 1% justo más y menos por lo mismo «parece que paga más, y no», con los remitos en cualquier orden', () => {
  // Protege, en sg_precios_h_explica.js, lo con precio de los demás (cerrarSuma(qT − qP) en explicarCliente), del que
  // sale pd, lo que pagaron los demás por bulto. pd no sólo se muestra: es la vara del 1% con que se decide si el
  // promedio por bulto «dice lo contrario» (|dif| >= MIN_DIVERGE × pd y |precio| >= MIN_DIVERGE × pd). Lo de los demás
  // es 40 cajas justas (140 melones por semana), pero sumado cliente por cliente da 39,999999999999986 o
  // 40,000000000000014, según el orden de los remitos: sin cerrarlo, pd queda en 42.000,000000000015 o
  // 41.999,999999999985, la vara en 420,00000000000017 o 419,9999999999999, y K, que paga por bulto $ 420 justos más,
  // contaba o no según el orden (con A, B, C y K se leía «El promedio por bulto = No engaña»).
  for (const orden of ['ABCK', 'BACK', 'KABC']) {
    const d = correr(preparar(filasDelUnoPorCiento(orden.split('')), { eqs: [X7, G7] }), 'explica', {});
    assert.deepEqual(kpisDe(d).filter((x) => /^Parece que paga|^El promedio por bulto/.test(x)),
      ['Parece que paga más, y no = CLIENTE K · paga $ 420 más por bulto que los demás, pero por lo mismo paga 1,0% menos'], orden);
    assert.ok(notasDe(d).includes('En **1 de 4 clientes** el promedio por bulto dice lo contrario que la comparación de lo mismo contra lo mismo: paga más por bulto y menos por lo mismo, o al revés.'), orden);
    assert.match(notasDe(d).find((x) => x.startsWith('**El promedio por bulto engaña.**')),
      /^\*\*El promedio por bulto engaña\.\*\* CLIENTE K pagó \$ 42\.420 por bulto, \$ 420 más que los demás \(\+1,0%\)\..*: parece que paga más y paga menos\.$/, orden);
  }
});

// ══ LA FICHA ════════════════════════════════════════════════════════════════════════════

test('la ficha del cluster: el cliente con 20 cajas comparadas justas no es «poca base»', () => {
  // Protege, en sg_precios_h_ficha.js, lo comparado de cada cliente del cluster (cerrarSuma(y.qComp)). SUPER = K y M,
  // contra RESTO (A, B y C), todo a precio de lista. K lleva galia 17, verde 99 y amarillo 24 (×7) la misma semana: 20
  // cajas, que sumadas producto por producto dan 19,999999999999996, y sin el cierre K quedaba con «Poca base: 20
  // bultos comparados (menos de 20)».
  const f = [R('K', GALIA, 17, 5300, { fecha: '2026-11-10' }), R('K', VERDE, 99, 5300, { fecha: '2026-11-10' }),
    R('K', AMARILLO_U, 24, 5300, { fecha: '2026-11-10' }), R('M', GALIA, 70, 5300, { fecha: '2026-11-10' })];
  for (const p of [GALIA, VERDE, AMARILLO_U]) for (const [k, u] of [['A', 30], ['B', 20], ['C', 10]]) f.push(R(k, p, u, 5300, { fecha: '2026-11-10' }));
  const db = preparar(f, { eqs: [X7, G7, EQ(AMARILLO_U)] });
  const ids = clusters(db, [['SUPER', ['K', 'M']], ['RESTO', ['A', 'B', 'C']]]);
  const d = correr(db, 'ficha', { unidad: 'clusters', clusters: ids.join(','), cliente: 'cl:' + ids[0] });
  const k = String(d.tabla).split(/(?=<tr)/).filter((x) => x.includes('>CLIENTE K<'));
  assert.equal(k.length, 1);
  assert.doesNotMatch(k[0], /cpr-at-dudoso|Poca base/);
  assert.match(k[0], /title="20 bultos comparados contra los clientes de afuera del cluster">100,0</);
});

test('la ficha: a precio de lista los productos empatan en 100 y los puntos de las semanas van del color de «paga más»', () => {
  // Protege, en sg_precios_h_ficha.js, el índice de cada producto (aRedondo(pagado / referencia × 100)), que decide el
  // orden de los renglones, y el de cada semana (aRedondo(imp / referencia × 100)), que decide el color del punto. K
  // lleva galia (150) y verde (70) la semana del 2/11 y sólo galia (150) la del 9/11, todo a 5300 como los demás: todo
  // da 100 justo. Sin cerrar, el índice del galia y el de la semana del 9/11 dan 99,99999999999999: el verde pasaba
  // adelante del galia, y el punto de esa semana salía rojo.
  const f = [];
  for (const [s, conV] of [['2026-11-03', true], ['2026-11-10', false]]) {
    for (const [k, u] of [['A', 17], ['B', 99], ['C', 24]]) f.push(R(k, GALIA, u, 5300, { fecha: s }));
    if (conV) for (const [k, u] of [['A', 120], ['B', 90], ['C', 60]]) f.push(R(k, VERDE, u, 5300, { fecha: s }));
    f.push(R('K', GALIA, 150, 5300, { fecha: s }));
    if (conV) f.push(R('K', VERDE, 70, 5300, { fecha: s }));
  }
  const d = correr(preparar(f, { eqs: [X7, G7] }), 'ficha', { cliente: 'K' });
  // Empatados, por nombre: primero el galia.
  assert.deepEqual(renglones(d, /^FILA MELON · /).map((x) => x.split(' · ')[1]), [GALIA, VERDE]);
  // Los puntos de las dos semanas (índice 100): del color de «paga más» (≥ 100), ninguno rojo.
  const puntos = [...String(d.svg).matchAll(/<circle[^>]*r="(?:3\.5|4)"[^>]*fill="([^"]+)"[^>]*stroke="([^"]+)"/g)].map((m) => m[2]);
  assert.equal(puntos.length, 2);
  assert.deepEqual(puntos, ['#0d9488', '#0d9488']);
});

test('la ficha: 20 cajas justas en una semana no son poca base, y lo remitido igual a lo comparado no se repite', () => {
  // Protege, en sg_precios_h_ficha.js, lo de cada semana: lo comparado, cerrado antes de medirlo contra los 20 bultos
  // (cerrarSuma(x.qP)), lo pagado de más o de menos (aRedondo(imp − referencia)), y lo remitido menos lo comparado
  // (cerrarSuma(w.q − w.qComp)), que agrega «Remitido esa semana: …» si es más que 0. Semana del 9/11: galia 17, verde
  // 99 y amarillo 24 = 20 cajas, que producto por producto dan 19,999999999999996 (sin el cierre, «poca base»); lo
  // pagado de más da −0,00000000012 sobre $ 742.000 de referencia (sin el cierre, «−$ 0»). Semana del 16/11: galia 40
  // el lunes, verde 50 el martes y galia 60 el miércoles: lo remitido (renglón por renglón) y lo comparado (producto
  // por producto) son lo mismo sumado en otro orden, pero (40/7 + 50/7 + 60/7) − ((40/7 + 60/7) + 50/7) da
  // 0,0000000000000036, y sin el cierre se agregaba «Remitido esa semana: 21 bultos».
  const f = [R('K', GALIA, 17, 5300, { fecha: '2026-11-10' }), R('K', VERDE, 99, 5300, { fecha: '2026-11-10' }),
    R('K', AMARILLO_U, 24, 5300, { fecha: '2026-11-10' })];
  for (const p of [GALIA, VERDE, AMARILLO_U]) for (const [k, u] of [['A', 30], ['B', 20], ['C', 10]]) f.push(R(k, p, u, 5300, { fecha: '2026-11-10' }));
  f.push(R('K', GALIA, 40, 5300, { fecha: '2026-11-16' }), R('K', VERDE, 50, 5300, { fecha: '2026-11-17' }), R('K', GALIA, 60, 5300, { fecha: '2026-11-18' }));
  for (const p of [GALIA, VERDE]) for (const [k, u] of [['A', 30], ['B', 20], ['C', 10]]) f.push(R(k, p, u, 5300, { fecha: '2026-11-19' }));
  const d = correr(preparar(f, { eqs: [X7, G7, EQ(AMARILLO_U)] }), 'ficha', { cliente: 'K' });
  assert.deepEqual(renglones(d, /^FILA Semana del 9\/11/), ['FILA Semana del 9/11 al 15/11 20 0 20 3 100,0 +$ 0']);
  assert.deepEqual(renglones(d, /^TIP Semana del 9\/11/), ['TIP Semana del 9/11 al 15/11 / Precio comparable: 100,0 (0,0% contra los demás) / Pagó de más: $ 0 / Comparado: 20 bultos en 3 productos']);
  assert.deepEqual(renglones(d, /^TIP Semana del 16\/11/), ['TIP Semana del 16/11 al 22/11 / Precio comparable: 100,0 (0,0% contra los demás) / Pagó de más: $ 0 / Comparado: 21 bultos en 2 productos']);
});

// ══ EL ÍNDICE ═══════════════════════════════════════════════════════════════════════════

test('el índice: un bulto sin precio y sin valorizar justo es «el bulto», no «los 1 bultos»', () => {
  // Protege, en sg_precios_h_indice.js, los totales de lo sin precio (cerrarSuma de la suma de qSin) y de lo que no se
  // pudo valorizar (cerrarSuma de la suma de qSinValor). Nadie tiene precio del galia (×7): A se lleva 2 en
  // consignación, B 9 y C devuelve 4 que se había llevado antes. Es una caja justa; en séptimos, 2/7 + 9/7 − 4/7 da
  // 1,0000000000000002, y sin los cierres se leía «Los 1 bultos sin precio todavía cuentan…» y «**1 bultos** no se
  // pudieron valorizar».
  const f = [];
  semanas('2026-11-16', 3).forEach((s, i) => {
    for (const [k, u, p] of LOS_CUATRO) f.push(R(k, VERDE, u + i, p, { fecha: s }));
  });
  f.push(R('A', GALIA, 2, 0, { fecha: '2026-11-24' }), R('B', GALIA, 9, 0, { fecha: '2026-11-25' }), R('C', GALIA, -4, 0, { fecha: '2026-11-26' }));
  const db = preparar(f, { eqs: [X7, G7] });
  for (const q of [{}, { formula: 'laspeyres' }]) {
    const nota = renglones(correr(db, 'indice', q), /^NOTA \*\*Base:\*\*/);
    assert.equal(nota.length, 1); assert.match(nota[0], / El bulto sin precio todavía cuenta en el volumen y no en el precio\.$/);
  }
  const av = renglones(correr(db, 'indice', { orden: 'volumen' }), /valorizar/);
  assert.equal(av.length, 1); assert.match(av[0], /^AVISO \*\*1 bulto\*\* no se pudo valorizar .*: no cuenta en el volumen\.$/);
});

test('el índice: con la mitad justa de lo que tiene precio comparado, no avisa «sólo el 50%»', () => {
  // Protege, en sg_precios_h_indice.js, la parte de lo con precio que se comparó (aRedondo(qComp / qPTot)). A, B y C
  // llevan 17, 99 y 24 verdes (×7) la misma semana: 20 cajas comparadas (sumadas, 19,999999999999996). D lleva 140 sola
  // la semana siguiente: se comparó la mitad justa de las 40 cajas con precio. Sin cerrar, la parte da
  // 0,4999999999999999 y avisaba «Sólo el 50% de los bultos con precio encontró con quién compararse». En la base sin
  // el arreglo la división daba 0,5 justo por casualidad, y ahí el caso pasa igual.
  const f = [R('A', VERDE, 17, 5300, { fecha: '2026-11-17' }), R('B', VERDE, 99, 5300, { fecha: '2026-11-17' }),
    R('C', VERDE, 24, 5300, { fecha: '2026-11-17' }), R('D', VERDE, 140, 5300, { fecha: '2026-11-24' })];
  const d = correr(preparar(f), 'indice', {});
  assert.deepEqual(renglones(d, /^AVISO Sólo el/), []);
  assert.match(renglones(d, /^NOTA \*\*Base:\*\*/)[0], /el 50% de los que tienen precio/);
});

test('el índice: con Laspeyres, dos que pierden la misma plata justa van por nombre', () => {
  // Protege, en sg_precios_h_indice.js, la plata de más o de menos de cada fórmula
  // (aRedondo(referencia × (índice / 100 − 1))), que ordena «Los que más pagan de menos». D pagó el 90% (4770) en 30
  // melones y E el 97% (5141) en 100, cada uno una semana con A, B y C a 5300: los dos dejan 15.900 justos de menos,
  // pero con la EQ dan −15.899,999999999996 y −15.900,000000000015, y sin el cierre E pasaba adelante de D.
  const f = [];
  for (const [s, k, u, p] of [['2026-11-10', 'D', 30, 4770], ['2026-11-17', 'E', 100, 5141]]) {
    for (const [o, n] of [['A', 120], ['B', 90], ['C', 60]]) f.push(R(o, VERDE, n, 5300, { fecha: s }));
    f.push(R(k, VERDE, u, p, { fecha: s }));
  }
  const db = preparar(f);
  for (const orden of ['indice', 'plata']) {
    const n = renglones(correr(db, 'indice', { formula: 'laspeyres', orden }), /^NOTA \*\*Los que más pagan de menos/);
    assert.equal(n.length, 1); assert.match(n[0], /de menos:\*\* CLIENTE D \(.*\); CLIENTE E \(/, orden);
  }
});

test('el índice: con Fisher, dos con el mismo punto medio justo van por nombre', () => {
  // Protege, en sg_precios_h_indice.js, el índice de Fisher (aRedondo(√(Paasche × Laspeyres))). D lleva galia al 120%
  // (42 a 6000) y verde al 80% (58 a 4000) contra A, B y C a 5000: Paasche 96,8, Laspeyres 105,8 y el punto medio,
  // 101,2 justo, pero la raíz da 101,19999999999999. E paga el verde 5060 (101,2) otra semana: sin el cierre E pasaba
  // adelante de D. En la base sin el arreglo Paasche y Laspeyres no estaban cerrados (96,80000000000001 y
  // 105,80000000000001), la raíz daba 101,20000000000002 y D quedaba primero igual: ahí el caso pasa.
  const f = [];
  for (const [o, g, v] of [['A', 60, 30], ['B', 40, 21], ['C', 29, 20]]) {
    f.push(R(o, GALIA, g, 5000, { fecha: '2026-11-10' }), R(o, VERDE, v, 5000, { fecha: '2026-11-10' }));
  }
  f.push(R('D', GALIA, 42, 6000, { fecha: '2026-11-10' }), R('D', VERDE, 58, 4000, { fecha: '2026-11-10' }));
  for (const [o, n] of [['A', 120], ['B', 90], ['C', 60]]) f.push(R(o, VERDE, n, 5000, { fecha: '2026-11-17' }));
  f.push(R('E', VERDE, 100, 5060, { fecha: '2026-11-17' }));
  const filas = renglones(correr(preparar(f, { eqs: [X7, G7] }), 'indice', { formula: 'fisher' }), /^FILA [12] CLIENTE/);
  assert.deepEqual(filas.map((x) => x.split(' ').slice(1, 4).join(' ')), ['1 CLIENTE D', '2 CLIENTE E']);
  assert.match(filas[0], /^FILA 1 CLIENTE D 101,2 96,8 105,8 101,2 /);
});

// ══ EL LOTE ═════════════════════════════════════════════════════════════════════════════

test('el lote: 20 cajas justas comparadas (2 + 115 + 23 melones a ×7, en tres lotes) son base firme, no «poca base»', () => {
  // Protege, en sg_precios_h_lote.js, lo comparado de cada cliente (cerrarSuma(o.qComp)), que se mide contra el mínimo
  // de 20 bultos. X lleva 2, 115 y 23 melones con precio, uno en cada lote: 20 cajas, pero en séptimos
  // 2/7 + 115/7 + 23/7 da 19,999999999999996, y sin el cierre X quedaba con «Poca base».
  const f = [];
  LUNES.forEach((l, i) => {
    const o = { fecha: l, partida: String(7001 + i) };
    cuatro(f, o);
    f.push(R('X', VERDE, [2, 115, 23][i], 5250, o));
  });
  for (const [caso, eqs] of CON_Y_SIN) {
    const L = leible(correr(preparar(f, { eqs, kilos: KILOS_VERDE }), 'lote', { vista: 'clientes' }));
    const fila = L.find((x) => x.startsWith('FILA CLIENTE X '));
    assert.ok(fila, caso + ': falta la fila de CLIENTE X');
    assert.match(fila, / Firme$/, caso + ': ' + fila);
    if (caso === 'EQ') assert.match(fila, /^FILA CLIENTE X 3 20 b\. \(100%\)/, fila);
    const tips = L.filter((x) => x.startsWith('TIP CLIENTE X '));
    assert.ok(tips.length > 0, caso + ': falta el globito de CLIENTE X');
    for (const t of tips) assert.doesNotMatch(t, /Poca base/, caso + ': ' + t);
  }
});

test('el lote: 1 + 4 + 2 melones a ×7 sin partida son «1 bulto vino sin número de partida»; 210 devueltos en 149 y 61 no son nada', () => {
  // Protege, en sg_precios_h_lote.js, las sumas de lo que vino sin partida: por clientes (cerrarSumas(sinP)) y por
  // clusters (cerrarSumas de lo sin partida de lo que se mira). G lleva 1, 4 y 2 melones sin partida: 1 caja justa. F
  // lleva 210 sin partida y los devuelve en 149 y 61. Sumado por fecha, lo de los dos
  // (210/7 − 149/7 − 61/7 + 1/7 + 4/7 + 2/7) da 1,0000000000000018, y sin el cierre se leía «1 bultos vinieron sin
  // número de partida». Con F solo, 210/7 − 149/7 − 61/7 da 0,0000000000000018 y no 0, y sin el cierre salía «0 bultos
  // vinieron sin número de partida».
  const lote = [];
  for (const [k, u, p] of LOS_CUATRO.slice(0, 3)) lote.push(R(k, VERDE, u, p, { fecha: '2026-11-30', partida: '7001' }));
  const F = [R('F', VERDE, 210, 5100, { fecha: '2026-11-30', partida: '' }),
    ...[149, 61].map((a) => R('F', VERDE, -a, 5100, { fecha: '2026-12-02', partida: '' }))];
  const G = [1, 4, 2].map((a) => R('G', VERDE, a, 5200, { fecha: '2026-12-03', partida: '0000' }));
  const notas = (L) => L.filter((x) => /^NOTA .*sin número de partida/.test(x));
  for (const [caso, eqs] of CON_Y_SIN) {
    // CLIENTE G: 7 melones sin partida, 1 caja justa.
    const db1 = preparar([...lote, ...F, ...G], { eqs, kilos: KILOS_VERDE });
    const ids1 = clusters(db1, [['SUPER', ['A', 'F']], ['RESTO', ['B', 'C', 'G']]]).join(',');
    for (const q of [{}, { unidad: 'clusters', clusters: ids1 }]) {
      const n = notas(leible(correr(db1, 'lote', q)));
      assert.deepEqual(n.map((x) => x.split(':')[0]), [caso === 'EQ' ? 'NOTA 1 bulto vino sin número de partida' : 'NOTA 7 bultos vinieron sin número de partida'],
        caso + ' ' + JSON.stringify(q));
    }
    // Sólo CLIENTE F: lo que vino sin partida se devolvió entero.
    const db2 = preparar([...lote, ...F], { eqs, kilos: KILOS_VERDE });
    const ids2 = clusters(db2, [['SUPER', ['A', 'F']], ['RESTO', ['B', 'C']]]).join(',');
    for (const q of [{}, { unidad: 'clusters', clusters: ids2 }]) {
      assert.deepEqual(notas(leible(correr(db2, 'lote', q))), [], caso + ' ' + JSON.stringify(q));
    }
  }
});

test('el lote: lo sin precio devuelto entero (30 − 30 melones) no aparece como «0 sin precio»', () => {
  // Protege, en sg_precios_h_lote.js, lo sin precio de cada lote (cerrarSuma(l.q − l.qP)): en el globito del punto
  // (tipLote) y en el globito de la columna de bultos de la tabla. M lleva 15 con precio y 30 en consignación, y
  // devuelve los 30; N lleva 45 con precio. En séptimos, lo remitido del lote (15/7 + 30/7 + 45/7 − 30/7) menos lo con
  // precio (15/7 + 45/7) da 0,0000000000000018 y no 0: sin el cierre el globito del punto decía «9 bultos con precio ·
  // 0 sin precio», y el de la tabla, «9 bultos con precio y 0 sin precio».
  const o = { partida: '7001' };
  const f = [R('M', VERDE, 15, 5300, { ...o, fecha: '2026-12-01' }), R('M', VERDE, 30, 0, { ...o, fecha: '2026-12-01' }),
    R('N', VERDE, 45, 5200, { ...o, fecha: '2026-12-01' }), R('M', VERDE, -30, 0, { ...o, fecha: '2026-12-03' })];
  for (const [caso, eqs] of CON_Y_SIN) {
    const d = correr(preparar(f, { eqs, kilos: KILOS_VERDE }), 'lote', {});
    const bultos = caso === 'EQ' ? '9' : '60';
    const tips = leible(d).filter((x) => /^TIP Partida 7001 /.test(x));
    assert.ok(tips.length > 0, caso + ': falta el globito del lote');
    for (const t of tips) {
      assert.match(t, new RegExp(' · ' + bultos + ' bultos con precio / '), caso + ': ' + t);
      assert.doesNotMatch(t, /sin precio/, caso + ': ' + t);
    }
    const tt = titulos(d).filter((x) => /bultos con precio/.test(x));
    assert.deepEqual(tt, [bultos + ' bultos con precio'], caso);
  }
});

test('el lote: lo que es 1 caja justa dice «1 bulto», y a igual volumen manda la clave (lotes) o el orden de siempre (puntos)', () => {
  // Protege, en sg_precios_h_lote.js, lo con precio de cada cliente en el lote (cerrarSuma(x.qP)) y lo con precio del
  // lote entero (cerrarSuma(e.tot.qP)): se escriben («1 bulto» o «bultos») y ordenan los lotes y los puntos. En el 8001
  // el lote entero es 1 caja justa (M 1 + 4 melones, N 2), y en el 8003 M lleva 1 caja justa (1 + 4 + 2): en séptimos,
  // 1/7 + 4/7 + 2/7 da 0,9999999999999999, y sin el cierre se leía «1 bultos con precio». En el 8002, N lleva
  // 2 + 58 + 24 melones (12 cajas; sumadas, 12,000000000000002) y M 84 de una vez, al mismo precio: se dibujan en el
  // orden de siempre. En el 8000, M lleva 2 + 115 + 23 (19,999999999999996) y el lote suma 29,999999999999996: sin el
  // cierre quedaba detrás del 8004 (30 justas), cuando a igual volumen manda la clave.
  const f = [];
  const o = (p, fecha = '2026-12-01') => ({ fecha, partida: p });
  // 8001: el lote entero es 1 caja justa (M 1 + 4 melones, N 2).
  f.push(R('M', VERDE, 1, 5300, o('8001')), R('M', VERDE, 4, 5300, o('8001')), R('N', VERDE, 2, 5200, o('8001')));
  // 8003: M lleva 1 caja justa (1 + 4 + 2 melones), N 7.
  f.push(R('M', VERDE, 1, 5300, o('8003')), R('M', VERDE, 4, 5300, o('8003')), R('M', VERDE, 2, 5300, o('8003')), R('N', VERDE, 7, 5200, o('8003')));
  // 8002: N 2 + 58 + 24 melones (12 cajas) y M 84 de una vez, al mismo precio.
  for (const a of [2, 58, 24]) f.push(R('N', VERDE, a, 5300, o('8002')));
  f.push(R('M', VERDE, 84, 5300, o('8002')));
  // 8000 y 8004: 30 cajas con precio cada uno (M 2 + 115 + 23 y N 70; P 140 y Q 70).
  for (const a of [2, 115, 23]) f.push(R('M', VERDE, a, 5300, o('8000', '2026-12-02')));
  f.push(R('N', VERDE, 70, 5200, o('8000', '2026-12-02')), R('P', VERDE, 140, 5300, o('8004', '2026-12-02')), R('Q', VERDE, 70, 5200, o('8004', '2026-12-02')));
  for (const [caso, eqs] of CON_Y_SIN) {
    const d = correr(preparar(f, { eqs, kilos: KILOS_VERDE }), 'lote', {});
    const L = leible(d);
    assert.deepEqual(L.filter((x) => /^FILA 800\d /.test(x)).map((x) => x.slice(5, 9)), ['8000', '8004', '8002', '8003', '8001'], caso + ': orden de los lotes');
    const uno = caso === 'EQ' ? '1 bulto con precio' : '7 bultos con precio';
    const t8001 = L.filter((x) => /^TIP Partida 8001 /.test(x));
    assert.ok(t8001.length > 0, caso + ': falta el globito del lote 8001');
    for (const t of t8001) assert.equal(t.split(' / ')[2], '2 clientes con precio · ' + uno, caso + ': ' + t);
    const tM = L.filter((x) => /^TIP CLIENTE M \/ Partida 8003/.test(x));
    assert.ok(tM.length > 0, caso + ': falta el globito de CLIENTE M en el 8003');
    for (const t of tM) assert.equal(t.split(' / ')[2], uno, caso + ': ' + t);
    const pts = [...String(d.svg).matchAll(/data-tip="(CLIENTE [MN])&#10;Partida 8002/g)].map((m) => m[1]);
    assert.deepEqual(pts, ['CLIENTE M', 'CLIENTE N'], caso + ': orden de dibujo en el 8002');
  }
});

test('el lote: el 20% justo de lo que tiene precio puesto cara a cara (7 de 35 melones a ×7) no dispara «Sólo el 20%»', () => {
  // Protege, en sg_precios_h_lote.js, la parte de lo con precio que se puso cara a cara (aRedondo(qPComp / qPTotal)).
  // En el 7001, A lleva 1 + 4 melones y B 2 (1 caja justa, la única comparada); en el 7002 y el 7003, A y B 14 cada
  // uno, solos: 7 de 35 melones, el 20% justo. En séptimos, lo cara a cara da 0,9999999999999999, y sobre las 5 cajas
  // con precio, 0,19999999999999998: sin el cierre avisaba «Sólo el 20% de los bultos con precio se puede poner cara a
  // cara».
  const o = (p) => ({ fecha: '2026-12-01', partida: p });
  const f = [R('A', VERDE, 1, 5300, o('7001')), R('A', VERDE, 4, 5300, o('7001')), R('B', VERDE, 2, 5200, o('7001')),
    R('A', VERDE, 14, 5300, o('7002')), R('B', VERDE, 14, 5200, o('7003'))];
  for (const [caso, eqs] of CON_Y_SIN) {
    const L = leible(correr(preparar(f, { eqs, kilos: KILOS_VERDE }), 'lote', {}));
    assert.deepEqual(L.filter((x) => /^AVISO .*Sólo el/.test(x)), [], caso);
  }
});

// ══ EL MERCADO CENTRAL ══════════════════════════════════════════════════════════════════

test('el Mercado Central semana a semana: 20 cajas justas con precio (2 + 115 + 23 melones a ×7) no son «poco dato»', () => {
  // Protege, en sg_precios_h_mcba.js, lo con precio de cada semana (cerrarSuma(w.q)), que se mide contra el mínimo de
  // 20 bultos: por debajo, la semana es «poco dato» y su línea va punteada. La semana del 23/11 A, B y C llevan 2, 115
  // y 23 melones: 20 cajas, pero en séptimos 2/7 + 115/7 + 23/7 da 19,999999999999996, y sin el cierre el globito
  // agregaba «⚠ Poco dato: menos de 20 bultos con precio».
  const f = [R('A', VERDE, 2, 5300, { fecha: '2026-11-23' }), R('B', VERDE, 115, 4900, { fecha: '2026-11-24' }), R('C', VERDE, 23, 5400, { fecha: '2026-11-25' }),
    R('A', VERDE, 70, 5300, { fecha: '2026-11-30' }), R('B', VERDE, 70, 4900, { fecha: '2026-11-30' }), R('C', VERDE, 70, 5400, { fecha: '2026-12-01' })];
  for (const [caso, eqs] of CON_Y_SIN) {
    const db = preparar(f, { eqs, kilos: KILOS_VERDE });
    mcba(db, ['2026-11-23', '2026-11-30']);
    const d = correr(db, 'mcba', { ver: 'semanas' });
    const tips = leible(d).filter((x) => /^TIP MELON · semana del 23\/11/.test(x));
    assert.ok(tips.length > 0, caso + ': falta el globito de la semana del 23/11');
    for (const t of tips) {
      assert.match(t, new RegExp(' / ' + (caso === 'EQ' ? '20' : '140') + ' bultos con precio \\(280 kg\\)'), caso + ': ' + t);
      assert.doesNotMatch(t, /Poco dato/, caso + ': ' + t);
    }
    assert.doesNotMatch(String(d.svg), /cpr-mcba-poco/, caso + ': la línea no va punteada');
  }
});

// ══ EL PARETO ═══════════════════════════════════════════════════════════════════════════

test('el pareto por producto: el que devolvió todo el verde (5 melones ×7, devueltos en 4 y 1) no figura comprando verde', () => {
  // Protege, en sg_precios_h_pareto.js, el volumen de cada cliente en cada producto (cerrarSuma(v)), que decide si
  // figura y con qué letra. K lleva 5 melones verdes y devuelve 4 y 1: en séptimos, 5/7 − 4/7 − 1/7 da
  // 0,000000000000000056 bultos (y la plata, $ 0,00000000000091), y no 0: sin el cierre K figuraba comprando verde (4
  // clientes en el verde y no 3).
  const f = [];
  for (const [k, u, p] of LOS_CUATRO.slice(0, 3)) f.push(R(k, VERDE, u, p, { fecha: '2026-11-30' }));
  for (const [k, u, p] of [['A', 30, 31000], ['B', 20, 30000], ['C', 10, 32000], ['K', 12, 31000]]) f.push(R(k, AMARILLO_13, u, p, { fecha: '2026-11-30', envase: 'CAJA 13 KG' }));
  f.push(R('K', VERDE, 5, 5300, { fecha: '2026-11-30' }), R('K', VERDE, -4, 5300, { fecha: '2026-12-02' }), R('K', VERDE, -1, 5300, { fecha: '2026-12-02' }));
  for (const [caso, eqs] of CON_Y_SIN) {
    const db = preparar(f, { eqs, kilos: KILOS_VERDE });
    db.prepare('INSERT INTO sg_precios_kg (item, kg) VALUES (?, 13)').run('MELON|' + AMARILLO_13);
    for (const volumen of ['valor', 'bultos']) {
      const L = leible(correr(db, 'pareto', { familia: 'MELON', volumen }));
      const verde = L.filter((x) => x.startsWith('FILA ' + VERDE + ' '));
      assert.equal(verde.length, 1, caso + ' ' + volumen + ': la fila del verde');
      assert.match(verde[0], /^FILA VERDE X UNIDAD \d+% 3 /, caso + ' ' + volumen + ': ' + verde[0]);
      // La fila de K en «la letra de cada cliente en cada producto»: el · es el producto que no llevó (el verde). Con la EQ
      // se lee «K B A ·»; sin ella el verde pesa más y va primero: «K C · A».
      const k = L.filter((x) => x.startsWith('FILA CLIENTE K '));
      assert.equal(k.length, 1, caso + ' ' + volumen + ': la fila de K');
      assert.equal(k[0].split(' ').filter((x) => x === '·').length, 1, caso + ' ' + volumen + ': ' + k[0]);
      if (caso === 'EQ') assert.equal(k[0], 'FILA CLIENTE K B A ·', volumen);
    }
  }
});

test('el pareto en kilos: 1 caja sin kilos de 10 (galia 7 ×7; verde 2 + 58 + 3 ×7) es el «10%» de lo remitido, como sin la EQ', () => {
  // Protege, en sg_precios_h_pareto.js, el total remitido (cerrarSuma de la suma de q de los clientes), contra el que
  // se dice qué parte no tiene kilos. E lleva 7 galia (1 caja, sin kilos) y A, B y C 2, 58 y 3 verdes (9 cajas): 1 de
  // 10. En séptimos lo remitido suma 10,000000000000002, con E primero o último; 1 sobre eso da 0,09999999999999998, y
  // sin el cierre se leía «(10,0% de lo remitido)».
  for (const ePrimero of [true, false]) {
    const f = [];
    const e = R('E', GALIA, 7, 5300, { fecha: ePrimero ? '2026-11-30' : '2026-12-04' });
    if (ePrimero) f.push(e);
    f.push(R('A', VERDE, 2, 5300, { fecha: '2026-12-01' }), R('B', VERDE, 58, 5200, { fecha: '2026-12-02' }), R('C', VERDE, 3, 5400, { fecha: '2026-12-03' }));
    if (!ePrimero) f.push(e);
    for (const [caso, eqs] of CON_Y_SIN) {
      const L = leible(correr(preparar(f, { eqs, kilos: KILOS_VERDE }), 'pareto', { volumen: 'kg' }));
      const av = L.filter((x) => /^AVISO \*\*[\d.,]+ bultos\*\* \(.* de lo remitido\) no tienen los kilos/.test(x));
      assert.equal(av.length, 1, caso);
      assert.match(av[0], /\(10% de lo remitido\)/, caso + (ePrimero ? ', E primero: ' : ', E último: ') + av[0]);
    }
  }
});
