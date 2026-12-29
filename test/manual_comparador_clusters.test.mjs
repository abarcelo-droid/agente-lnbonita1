// ══ EL «¿CÓMO SE USA?» DE LOS CLUSTERS (V1166) ═══════════════════════════════════
//
// Pablo, 12/12/2026: «ESTARÍA BUENO PODER AGRUPAR LOS CLIENTES EN DISTINTOS CLUSTERS Y QUE
// QUEDEN GUARDADOS EN LA CONFIGURACIÓN Y PODER COMPARAR. CADA CLIENTE PUEDE ESTAR EN MÁS DE UN
// CLUSTER... ASÍ TAMBIÉN PODEMOS COMPARAR CLIENTES DENTRO DE UN CLUSTER O PODEMOS COMPARAR
// CLUSTERS ENTRE SÍ».
//
// ESTE TEST NO CONTROLA QUE EL TEXTO EXISTA. Controla que lo que la sección «Clusters» del manual
// AFIRMA siga siendo cierto en el código: la base (sg_precios_analisis.js), el guardado
// (sg_precios_clusters.js), la API y el panel. Las funciones del panel se CORREN (sacadas de
// panel.html, con un DOM de mentira), no se busca que digan tal palabra. Molde:
// test/manual_comparador_analisis.test.mjs. Se corre también sobre una copia (LNB_RAIZ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const PANEL = leer('src/panel.html');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const A = await imp('src/servicios/sg_precios_analisis.js');
const CAT = await imp('src/servicios/sg_precios_herramientas.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const CL = await imp('src/servicios/sg_precios_clusters.js');

const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i > 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
// La sección del manual, leída corrida (está escrita como cadenas de JS sumadas).
const MANUAL = trozo(PANEL, "SG_MANUAL.precios = { titulo: 'Comparador de precios'", '\n};');
const SECCION = trozo(MANUAL, '<h3>Clusters <span class="ver">V1166</span></h3>', '// ── LAS HERRAMIENTAS, UNA POR UNA (V1165) ──');
const LEIDO = SECCION.replace(/'\r?\n\s*\+ '/g, '');
const dice = (frase) => assert.ok(LEIDO.includes(frase), 'el manual ya no dice: «' + frase.slice(0, 90) + '…»');
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ' ' + a + ' ≠ ' + b);

// ── las funciones del panel, corridas ──────────────────────────────────────────────
// Una función de panel.html por su firma, balanceando llaves.
function fuente(firma) {
  const i = PANEL.indexOf(firma);
  assert.ok(i >= 0, 'no está en el panel: ' + firma);
  let prof = 0, k = PANEL.indexOf('{', i);
  for (; k < PANEL.length; k++) {
    if (PANEL[k] === '{') prof++;
    else if (PANEL[k] === '}') { prof--; if (prof === 0) break; }
  }
  return PANEL.slice(i, k + 1);
}
const escH = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SG_NORM = new Function(fuente('function sgNorm(s){') + '\nreturn sgNorm;')();
// Arma un panel chiquito: las funciones pedidas, el estado y un DOM de mentira. Lo que no se
// incluye y se llama, va en `stubs` (y queda anotado en `llamadas`).
function panel(fns, { CPR = {}, CPRA = {}, puede = true, guardado = {}, api = null, stubs = {}, vars = {}, confirma = true } = {}) {
  const dom = {};
  const el = (id) => dom[id] || (dom[id] = { id, value: '', innerHTML: '', textContent: '', style: {}, classList: { add() {}, toggle() {} }, focus() {} });
  const llamadas = [];
  const pedidos = [];
  const st = { ...stubs };
  for (const n of Object.keys(st)) { const f = st[n]; st[n] = (...a) => { llamadas.push([n, ...a]); return f(...a); }; }
  const env = {
    CPR, CPRA, eid: el, escH, sgNorm: SG_NORM, lnbPuedeOperar: () => puede, cprCant: (n) => String(n), toast: () => {},
    confirm: () => confirma, plaFechaTxt: (f) => f,
    localStorage: { getItem: (k) => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); } },
    api: (url, method, body) => { pedidos.push({ url, method, body }); return Promise.resolve(api ? api(url, method, body) : { ok: true, data: {} }); },
    ...st, ...vars,
  };
  const cprSin = (/var CPR_SIN = '([^']+)';/.exec(PANEL) || [])[1];
  assert.equal(cprSin, 'cl:sin', 'la clave de «Sin cluster» es la del servidor');
  // Las otras constantes del comparador, tal cual están en el panel (V1167: también las de «Adentro de un
  // cluster», como CPR_RESTO, que cprNombre mira siempre).
  const lee = [...PANEL.matchAll(/\nvar CPR_(?!SIN\b)[A-Z_]+ = [^\n]*;/g)].map((m) => m[0]).join('');
  assert.ok(lee.includes('var CPR_LEE_CL = ') && lee.includes('var CPR_RESTO = '), 'las constantes del panel');
  const cuerpo = 'var CPR_SIN = ' + JSON.stringify(cprSin) + ';' + lee + '\n' + fns.map((f) => fuente('function ' + f + '(')).join('\n')
    + '\nreturn {' + fns.join(',') + '};';
  const f = new Function(...Object.keys(env), cuerpo)(...Object.values(env));
  return { ...f, dom, el, llamadas, pedidos, guardado, CPR, CPRA, vars };
}
const HELPERS = ['cprClPorClave', 'cprClDe', 'cprClSueltos', 'cprClUnidades', 'cprClElegidos', 'cprClNombre', 'cprClMiembros', 'cprClColumnas'];
// Lo que cprAnPintar llama desde la V1167 («Adentro de un cluster»).
const V1167_AN = ['cprAnSinDentro', 'cprBaseVieja', 'cprDentroCl', 'cprDentroSeFue'];
// Dos clusters que comparten a B; D no está en ninguno.
const estado = () => ({
  info: { clientes: ['A', 'B', 'C', 'D'].map((k) => ({ clave: k, nombre: 'Cliente ' + k, bultos: 10 })) },
  clusters: [{ id: 1, nombre: 'Uno', orden: 1, claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', orden: 2, claves: ['B', 'C'] }],
  clClientes: ['A', 'B', 'C', 'D'].map((k) => ({ clave: k, nombre: 'Cliente ' + k, bultos: 10 })),
  clFuera: [], seguidos: [], unidad: 'clusters', vista: 'mapa', ocultos: {},
});

// ── la base en memoria ─────────────────────────────────────────────────────────────
function base() {
  const db = new DatabaseSync(':memory:');
  const RUTA = leer('src/rutas/sg_precios.js');
  const i = RUTA.indexOf('db.exec(`');
  db.exec(RUTA.slice(i + 9, RUTA.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion,
    familia, producto, envase, cantidad, precio, total) VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.cargar = (filas) => { for (const r of filas) ins.run(r.cliente, r.clave, r.remito, r.fecha, r.partida, r.familia + ' ' + r.producto, r.familia, r.producto, r.envase, r.cantidad, r.precio, r.total); };
  return db;
}
// Un renglón: 10 bultos de DAMASCO CAJA 5 la semana del 2/11, a 100 salvo que se diga.
const R = (o) => {
  const r = Object.assign({ cliente: 'A', remito: 'R1', fecha: '2026-11-03', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: 'CAJA 5 KG.', cantidad: 10, precio: 100 }, o);
  r.clave = r.clave || r.cliente;
  if (r.total == null) r.total = r.precio * r.cantidad;
  return r;
};
// El ejemplo del manual: A paga 120, B 100, C 80 y D 100, diez bultos cada uno.
const CUATRO = [R({ cliente: 'A', precio: 120 }), R({ cliente: 'B', precio: 100 }),
  R({ cliente: 'C', precio: 80 }), R({ cliente: 'D', precio: 100 })];
const UNO_DOS = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
const ctxCl = (clusters, opc = {}) => A.armarContexto(CUATRO, { unidad: 'clusters', clusters, ...opc });

// ── 1 · QUÉ SON Y CÓMO SE ARMAN ─────────────────────────────────────────────────────

test('«se arman con 🧩 Clusters: se crea uno, se le ponen y sacan clientes tildándolos, la lista se filtra mientras se escribe, cada cambio se guarda en el momento»', async () => {
  dice('Se arman con <b>🧩 Clusters</b>, arriba a la derecha: se crea uno con su nombre, y se le ponen y se le sacan clientes tildándolos en la lista, que se filtra mientras se escribe. Cada cambio se guarda en el momento: no hay un botón Guardar.');
  // El botón está en el encabezado del comparador, al lado de «¿Cómo se usa?».
  const cab = trozo(PANEL, '<div class="sec sg-mod" id="sec-sg-precios">', '<style>');
  assert.match(cab, /sgManualAbrir\('precios'\)">❓ ¿Cómo se usa\?<\/button>\s*<button class="btn bo bs" onclick="cprClAbrir\(\)"[^>]*>🧩 Clusters<\/button>/);
  // La ventana: overlay por fuera, tarjeta por dentro, y ningún Guardar.
  const v = trozo(PANEL, '<div class="ab-modal-overlay" id="cpr-cl-modal">', '<!-- ══');
  assert.match(v, /<div class="ab-modal"/);
  assert.ok(!/>\s*Guardar\s*</.test(v), 'la ventana de clusters no tiene un botón Guardar');
  assert.match(v, /<input type="text" id="cpr-cl-buscar"[^>]*oninput="cprClClientes\(\)"/, 'filtra mientras se escribe');
  // Con CPRC de verdad (la variable del panel), tildar un cliente lo manda EN EL MOMENTO.
  const cprc = /var CPRC = (\{[^;]*\});/.exec(PANEL);
  assert.ok(cprc, 'el panel guarda el cluster abierto en CPRC');
  const q = panelConCprc(['cprClMandar', 'cprClCrear', 'cprClActual', 'cprClPoner', 'cprClNombreCli'], cprc[1]);
  // (cprClMandar guarda la lista que vuelve y redibuja; acá eso es de mentira.)
  q.CPRC.sel = 1;
  q.f.cprClPoner('C', true);
  q.f.cprClPoner('A', false);
  assert.deepEqual(q.pedidos.map((x) => [x.url, x.method, x.body]), [
    ['/api/sg/precios/analisis/clusters/1/poner', 'POST', { clave: 'C' }],
    ['/api/sg/precios/analisis/clusters/1/sacar', 'POST', { clave: 'A' }],
  ]);
  q.el('cpr-cl-nombre').value = '  Súper ';
  q.f.cprClCrear();
  assert.deepEqual(q.pedidos[2], { url: '/api/sg/precios/analisis/clusters', method: 'POST', body: { nombre: 'Súper' } });
  await new Promise((r) => setTimeout(r, 0));
  // Y la lista se filtra: por palabras sueltas, sin acentos (sgNorm, el mismo del panel).
  const l = panel(['cprClClientes', 'cprClDe', 'cprClActual'], { CPR: { ...estado(), clClientes: [
    { clave: 'ROMERO S R L', nombre: 'ROMERO S.R.L.', bultos: 5 }, { clave: 'LA QUINTA DE PENA', nombre: 'LA QUINTA DE PEÑA', bultos: 3 },
    { clave: 'AGRO JP', nombre: 'AGRO JP S.A.S.', bultos: 2 }] }, vars: { CPRC: { sel: 1 } } });
  l.el('cpr-cl-buscar').value = 'peñ quinta';
  l.cprClClientes();
  assert.ok(l.el('cpr-cl-clis').innerHTML.includes('LA QUINTA DE PEÑA'));
  assert.ok(!l.el('cpr-cl-clis').innerHTML.includes('ROMERO'));
  l.el('cpr-cl-buscar').value = 'romero';
  l.cprClClientes();
  assert.ok(l.el('cpr-cl-clis').innerHTML.includes('ROMERO S.R.L.'));
  assert.ok(!l.el('cpr-cl-clis').innerHTML.includes('QUINTA'));
});

// Un panel con la variable CPRC del panel de verdad (el cluster abierto en la ventana).
function panelConCprc(fns, cprcSrc, opc = {}) {
  const CPRC = new Function('return ' + cprcSrc)();
  const p = panel(fns, { CPR: estado(), stubs: { cprClGuardarLista() {}, cprClPintar() {}, cprClRefrescarLuego() {}, cprClCargar: () => Promise.resolve() }, vars: { CPRC },
    api: (url) => ({ ok: true, data: url.endsWith('/clusters') ? { cluster: { id: 3, nombre: 'Súper' }, clusters: [], clientes: [] } : { clusters: [], clientes: [] } }), ...opc });
  return { f: p, CPRC, pedidos: p.pedidos, el: p.el };
}

test('«quedan guardados para todos; armarlos pide poder operar, el que sólo mira los ve pero no los cambia»', () => {
  dice('Quedan guardados <b>para todos</b>: los arma uno y los ven todos los que usan el comparador. Armarlos pide poder operar el comparador; el que sólo puede mirar los ve, pero no los cambia.');
  // Para todos: la tabla no tiene dueño, y leerlos no pide usuario.
  const db = base();
  db.cargar(CUATRO);
  CL.crearCluster(db, { nombre: 'Súper', claves: ['A'] }, 5);
  const cols = db.prepare('PRAGMA table_info(sg_precios_clusters)').all().map((c) => c.name);
  assert.ok(!cols.includes('usuario_id'), 'un cluster no es de un usuario');
  assert.equal(CL.leerClusters.length, 1, 'leerClusters(db): sin usuario');
  assert.deepEqual(CONS.atenderClusters(db).body.data.clusters.map((c) => c.nombre), ['Súper']);
  // Mirar es GET; armar es POST/PUT (nivel «operar»), ningún DELETE. exigirNivel corrido de verdad
  // con un usuario «ver» y uno «operar» está en test/sg_precios_clusters.test.mjs.
  const RUTA = leer('src/rutas/sg_precios_analisis.js');
  const rutas = [...RUTA.matchAll(/router\.(get|post|put|patch|delete)\('(\/clusters[^']*)'/g)].map((x) => x[1] + ' ' + x[2]);
  assert.deepEqual(rutas, ['get /clusters', 'post /clusters', 'put /clusters/:id', 'post /clusters/:id/descartar', 'post /clusters/:id/poner', 'post /clusters/:id/sacar']);
  assert.ok(leer('test/sg_precios_clusters.test.mjs').includes("test('mirar los clusters pide «ver»; armarlos y borrarlos pide «operar», no «anular»'"));
  // En la ventana, el que sólo mira: sin «Crear», con el aviso, y los tildes apagados.
  const ab = fuente('function cprClAbrir(');
  assert.match(ab, /eid\('cpr-cl-nuevo'\)\.style\.display = puede \? '' : 'none'/);
  assert.match(ab, /eid\('cpr-cl-solo'\)\.style\.display = puede \? 'none' : ''/);
  const v = panel(['cprClClientes', 'cprClDe', 'cprClActual'], { CPR: estado(), puede: false, vars: { CPRC: { sel: 1 } } });
  v.cprClClientes();
  const html = v.el('cpr-cl-clis').innerHTML;
  assert.equal((html.match(/ disabled/g) || []).length, 4, 'los cuatro clientes, sin poder tildarlos');
  assert.ok(!html.includes('onchange'));
  const o = panel(['cprClClientes', 'cprClDe', 'cprClActual'], { CPR: estado(), puede: true, vars: { CPRC: { sel: 1 } } });
  o.cprClClientes();
  assert.equal((o.el('cpr-cl-clis').innerHTML.match(/onchange="cprClPoner/g) || []).length, 4);
});

test('«un cliente puede estar en varios clusters, y en la ventana se ve en cuáles está»', () => {
  dice('Un cliente puede estar en <b>varios clusters</b>. En la ventana, al lado de cada cliente se ve en cuáles está.');
  const db = base();
  db.cargar(CUATRO);
  const uno = CL.crearCluster(db, { nombre: 'Uno', claves: ['A', 'B'] }).cluster.id;
  const dos = CL.crearCluster(db, { nombre: 'Dos', claves: ['C'] }).cluster.id;
  assert.equal(CL.ponerCliente(db, dos, 'B').puesto, true);
  assert.deepEqual(CL.leerClusters(db).filter((c) => c.claves.includes('B')).map((c) => c.id), [uno, dos]);
  // En la ventana, B (abierto «Uno») lleva las dos etiquetas, y la de «Uno» marcada.
  const p = panel(['cprClClientes', 'cprClDe', 'cprClActual'], { CPR: estado(), vars: { CPRC: { sel: 1 } } });
  p.cprClClientes();
  const filaB = p.el('cpr-cl-clis').innerHTML.split('<label').find((x) => x.includes('data-k="B"'));
  assert.match(filaB, /<span class="cpr-cl-tag este"[^>]*>Uno<\/span><span class="cpr-cl-tag"[^>]*>Dos<\/span>/);
  assert.match(filaB, / checked/);
  const filaD = p.el('cpr-cl-clis').innerHTML.split('<label').find((x) => x.includes('data-k="D"'));
  assert.ok(!filaD.includes('cpr-cl-tag'), 'D no está en ninguno: sin etiquetas');
});

test('«un cluster se borra con 🗑️ Borrar cluster, antes pregunta, y los clientes no se tocan»', () => {
  dice('Un cluster se borra con <b>🗑️ Borrar cluster</b>, y antes pregunta. Los clientes no se tocan: sólo se deshace el grupo.');
  assert.ok(fuente('function cprClPintar(){').includes('🗑️ Borrar cluster</button>'));
  const cprc = /var CPRC = (\{[^;]*\});/.exec(PANEL)[1];
  // Si no se confirma, no se manda nada.
  let q = panelConCprc(['cprClMandar', 'cprClBorrar', 'cprClActual'], cprc, { confirma: false });
  q.CPRC.sel = 2;
  q.f.cprClBorrar();
  assert.deepEqual(q.pedidos, []);
  q = panelConCprc(['cprClMandar', 'cprClBorrar', 'cprClActual'], cprc, { confirma: true });
  q.CPRC.sel = 2;
  q.f.cprClBorrar();
  assert.deepEqual(q.pedidos.map((x) => [x.url, x.method]), [['/api/sg/precios/analisis/clusters/2/descartar', 'POST']]);
  // Y en la base: el cluster se va (baja lógica), los clientes y sus remitos quedan.
  const db = base();
  db.cargar(CUATRO);
  const id = CL.crearCluster(db, { nombre: 'Uno', claves: ['A', 'B'] }).cluster.id;
  const antes = db.prepare('SELECT COUNT(*) AS n FROM sg_precios_remitos').get().n;
  assert.ok(CL.borrarCluster(db, id).borrado);
  assert.deepEqual(CL.leerClusters(db), []);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sg_precios_remitos').get().n, antes);
  assert.deepEqual(CL.clientesParaClusters(db).map((k) => k.clave).sort(), ['A', 'B', 'C', 'D']);
  assert.ok(db.prepare('SELECT eliminado_en FROM sg_precios_clusters WHERE id = ?').get(id).eliminado_en, 'la fila queda, con su fecha');
});

// ── 2 · COMPARAR POR CLUSTERS ───────────────────────────────────────────────────────

test('«con Comparar: Clusters cada cluster se compara como si fuera un cliente: lo suyo son los remitos de sus clientes; vale para las dos vistas y se acuerda»', () => {
  dice('Con <b>Comparar: Clusters</b>, arriba, cada cluster se compara <b>como si fuera un cliente</b>: lo suyo son los remitos de todos sus clientes juntos. Vale para el Mapa de precios y para el Análisis de clientes, y la pantalla se acuerda de lo último que elegiste.');
  // El selector, arriba, fuera de las partes de una sola vista.
  const arriba = trozo(PANEL, '<div class="cpr-arriba">', '<div class="cpr-card">');
  assert.match(arriba, /<div class="cpr-seg" id="cpr-unidad"><button data-u="clientes"[^>]*>👤 Clientes<\/button><button data-u="clusters"[^>]*>🧩 Clusters<\/button>/);
  assert.ok(!/cpr-solo-(mapa|an)/.test(arriba), 'vale para las dos vistas');
  // Lo suyo: la suma de sus clientes. «Uno» = A + B = 20 bultos y $ 2.200.
  const pu = A.porUnidad(ctxCl(UNO_DOS));
  assert.equal(pu.get('cl:1').q, 20);
  assert.equal(pu.get('cl:2').q, 20, 'B suma también en «Dos»');
  // Cambiar la unidad: se guarda, y se rehacen el mapa y el análisis.
  const p = panel(['cprUnidad'], { CPR: { ...estado(), unidad: 'clientes', vista: 'an' }, CPRA: { cat: {} },
    stubs: { cprUnidadBotones() {}, cprChips() {}, cprCargarDatos() {}, cprAnPicker() {}, cprAnCabeza() {}, cprAnPedir() {} } });
  p.cprUnidad('clusters');
  assert.equal(p.CPR.unidad, 'clusters');
  assert.equal(p.guardado.cpr_unidad, 'clusters');
  assert.deepEqual(p.llamadas.map((x) => x[0]), ['cprUnidadBotones', 'cprChips', 'cprCargarDatos', 'cprAnPicker', 'cprAnCabeza', 'cprAnPedir']);
  // Y al volver a entrar se lee (V1167: también «Adentro de un cluster»).
  assert.match(fuente('function cprInit(){'), /var u = localStorage\.getItem\('cpr_unidad'\);\s*CPR\.unidad = u === 'clusters' \|\| u === 'dentro' \? u : 'clientes';/);
  // El análisis lo pide con la unidad y los clusters elegidos.
  const q = panel(['cprAnQuery', ...HELPERS], { CPR: estado(), CPRA: { ops: {}, fam: '', prod: '', momento: 'semana', base: 'todos' } });
  const url = q.cprAnQuery('matriz');
  assert.match(url, /&unidad=clusters&clusters=1%2C2%2Csin/);
});

test('«arriba van los clusters a comparar: de entrada todos, y los que sacás quedan afuera la próxima vez»', () => {
  dice('Arriba, donde iban los clientes, van los <b>clusters a comparar</b>. De entrada van todos; los que sacás quedan afuera también la próxima vez.');
  const p = panel([...HELPERS, 'cprClQuitar', 'cprClAgregar', 'cprClSelGuardar', 'cprChipsCl'],
    { CPR: estado(), stubs: { cprChips() {}, cprCargarDatos() {}, cprAnPedir() {} } });
  assert.deepEqual(p.cprClElegidos(), ['cl:1', 'cl:2', 'cl:sin'], 'todos, y «Sin cluster» porque D no está en ninguno');
  p.cprClQuitar('cl:2');
  assert.deepEqual(p.cprClElegidos(), ['cl:1', 'cl:sin']);
  assert.equal(p.guardado.cpr_cl_fuera, '["cl:2"]', 'se guarda lo que se sacó');
  assert.match(fuente('function cprInit(){'), /localStorage\.getItem\('cpr_cl_fuera'\)/);
  // Los chips: los elegidos con su ×, y los sacados en «＋ Agregar cluster…».
  const chips = p.cprChipsCl();
  assert.equal((chips.match(/class="cpr-chip cpr-chip-cl"/g) || []).length, 2);
  assert.match(chips, /<option value="cl:2">Dos/);
  // Un cluster nuevo entra elegido solo (se guarda lo sacado, no lo elegido).
  p.CPR.clusters.push({ id: 7, nombre: 'Nuevo', claves: ['D'] });
  assert.deepEqual(p.cprClElegidos(), ['cl:1', 'cl:7'], 'el nuevo entra; D ya tiene cluster: no hay «Sin cluster»');
  p.cprClAgregar('cl:2');
  assert.deepEqual(p.cprClElegidos(), ['cl:1', 'cl:2', 'cl:7']);
  // Si no hay ninguno, la pantalla dice cómo armarlos.
  const n = panel([...HELPERS, 'cprChipsCl', 'cprClComoArmar'], { CPR: { ...estado(), clusters: [] } });
  assert.match(n.cprChipsCl(), /Todavía no hay clusters: armalos con <b>🧩 Clusters<\/b>/);
  assert.match(n.cprClComoArmar(), /creá uno con su nombre y tildá sus clientes/);
  assert.match(fuente('function cprPintar(){'), /if \(cl && !cprClUnidades\(\)\.length\)[\s\S]{0,120}cprClComoArmar\(\)/);
});

test('«V1168: en el Análisis también, el cluster que sacás no entra; con Contra todos no cambia contra quién se compara cada uno ni su margen, con sólo los elegidos sí, y se avisa»', () => {
  dice('<span class="ver">V1168</span> En el <b>Análisis de clientes</b> también: el cluster que sacás de arriba <b>no entra</b>, ni en el gráfico ni en la tabla. Con <b>Contra: todos los demás clientes</b>, sacarlo no cambia contra quién se compara cada uno de los que quedan, ni su margen de error: sus clientes siguen contando entre los de afuera de cada uno. Con <b>Contra: sólo los clusters elegidos</b>, en cambio, los clientes que no están en ningún elegido dejan de entrar en la comparación, y la herramienta lo avisa. Antes entraban todos, y los elegidos iban con su nombre.');
  // La pantalla manda lo que quedó arriba (cprAnQuery: &clusters=1,sin) y el servidor mira sólo eso.
  assert.match(fuente('function cprAnQuery(h){'), /if \(u === 'clusters'\) q \+= '&clusters=' \+ encodeURIComponent\(cprClElegidos\(\)/);
  const todos = A.comparables(ctxCl(UNO_DOS));
  const ctx = ctxCl(UNO_DOS, { clustersSel: ['1', 'sin'] });
  assert.deepEqual(ctx.unidades, ['cl:1', 'cl:sin'], 'se sacó «Dos»: no entra');
  const c = A.comparables(ctx);
  assert.deepEqual([...c.keys()].sort(), ['cl:1', 'cl:sin']);
  // «Uno» (A y B, $ 110) sigue contra C y D ($ 90), aunque C sea de «Dos»: 122,2, lo mismo que con todos.
  cerca(c.get('cl:1').indice, 110 / 90 * 100);
  cerca(c.get('cl:1').indice, todos.get('cl:1').indice);
  cerca(c.get('cl:sin').indice, todos.get('cl:sin').indice);
  assert.equal(ctx.enBase('C'), true, 'los clientes del sacado siguen entre los de afuera');
  // Ni su margen de error: la casualidad de la cartera se mide con TODOS los clusters, también los
  // sacados. Seis semanas, dos productos; A y B (los de «Uno») suben y bajan juntos semana a semana y
  // los demás casi nada. Medida sólo con «Uno» y «Sin cluster», la casualidad daba más (0,095 contra
  // 0,066 por semanas) y el margen de «Uno» se abría: 101,3 a 119,7 en vez de 102,1 a 118,7.
  const SALTO = [1.12, 0.9, 1.1, 0.88, 1.08, 0.92], POCO = [1.01, 0.99, 1.0, 1.02, 0.98, 1.0];
  const NIVEL = { A: 1.1, B: 1.02, C: 0.95, D: 1.0, E: 0.92, F: 0.98 };
  const semanas = [];
  for (let i = 0; i < 6; i++) {
    const fecha = new Date(Date.UTC(2026, 9, 5 + 7 * i)).toISOString().slice(0, 10);
    for (const [fam, base] of [['DAMASCO', 100], ['DURAZNO', 80]]) {
      for (const k of 'ABCDEF') {
        const v = 'AB'.includes(k) ? SALTO[i] : POCO[(i + k.charCodeAt(0)) % 6];
        semanas.push(R({ cliente: k, remito: k + i + fam, fecha, familia: fam, producto: 'CAJA ' + fam, envase: 'CAJA ' + fam, precio: Math.round(base * NIVEL[k] * v) }));
      }
    }
  }
  const TRES = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C', 'D'] }, { id: 3, nombre: 'Tres', claves: ['D', 'E'] }];
  const ctxM = (opc) => A.armarContexto(semanas, { unidad: 'clusters', clusters: TRES, ...opc });
  const conTodos = A.comparables(ctxM({}));
  const ctxSub = ctxM({ clustersSel: ['1', 'sin'] });
  const sub = A.comparables(ctxSub);
  assert.deepEqual(ctxSub.sacados, ['cl:2', 'cl:3']);
  for (const u of ['cl:1', 'cl:sin']) {
    assert.deepEqual(sub.get(u).ic, conTodos.get(u).ic, u);
    assert.equal(sub.get(u).firme, conTodos.get(u).firme, u);
  }
  cerca(sub.get('cl:1').ic.lo, 102.11369506404581);
  cerca(sub.get('cl:1').ic.hi, 118.66674829372705);
  const soloElegidos = A.pisoDeClientes(A.dispersion([...sub.values()].map((o) => o.celdas)), A.comparables(ctxSub.comoClientes()).dispersion);
  assert.ok(soloElegidos.ventanas > conTodos.dispersion.ventanas + 0.02, 'los datos tienen que distinguir');
  const icViejo = A.margenIndice(sub.get('cl:1').celdas, { semilla: A.hashTexto('cl:1'), sigma: soloElegidos });
  assert.ok(icViejo.lo < sub.get('cl:1').ic.lo - 0.5 && icViejo.hi > sub.get('cl:1').ic.hi + 0.5, 'con la cuenta vieja el margen se abría');
  // Con «Contra: sólo los clusters elegidos» sí se mide con los elegidos: sacar cambia contra quién.
  const ctxE = ctxM({ base: 'elegidos', clustersSel: ['1', 'sin'] });
  const e = A.comparables(ctxE);
  assert.deepEqual(e.dispersion.ventanas, A.pisoDeClientes(A.dispersion([...e.values()].map((o) => o.celdas)), A.comparables(ctxE.comoClientes()).dispersion).ventanas);
  // La herramienta entera: el sacado no se dibuja ni se nombra, y nadie va como «elegido» aparte.
  const r = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters', clustersSel: ['1', 'sin'] }, { clusters: UNO_DOS });
  assert.deepEqual(r.unidades.map((u) => [u.clave, u.elegido]), [['cl:1', true], ['cl:sin', true]]);
  assert.ok(!/data-clave="cl:2"/.test(r.svg) && !/>Dos</.test(r.svg), 'el sacado no se dibuja');
  // La ficha de un cluster lo mira aunque no esté arriba, con lo mismo que si estuviera.
  const f = CAT.correrHerramienta('ficha', CUATRO, { unidad: 'clusters', clustersSel: ['1'], cliente: 'cl:2' }, { clusters: UNO_DOS });
  const fTodos = CAT.correrHerramienta('ficha', CUATRO, { unidad: 'clusters', clustersSel: ['1', '2', 'sin'], cliente: 'cl:2' }, { clusters: UNO_DOS });
  assert.equal(f.vacio, null);
  assert.ok(f.unidades.some((u) => u.clave === 'cl:2'));
  assert.deepEqual(f.kpis.slice(0, 2), fTodos.kpis.slice(0, 2));
  // Con «Contra: sólo los clusters elegidos» sí cambia: sacar «Sin cluster» saca a D de los de afuera.
  //   «Uno» (110) con todo: contra C y D (90) → 122,2. Sin D: contra C (80) → 137,5. Y se avisa.
  const conSin = A.comparables(ctxCl(UNO_DOS, { base: 'elegidos', clustersSel: ['1', '2', 'sin'] }));
  const sinSin = ctxCl(UNO_DOS, { base: 'elegidos', clustersSel: ['1', '2'] });
  cerca(conSin.get('cl:1').indice, 110 / 90 * 100);
  cerca(A.comparables(sinSin).get('cl:1').indice, 110 / 80 * 100);
  assert.equal(sinSin.enBase('D'), false);
  assert.deepEqual(sinSin.sacados, ['cl:sin']);
  const re = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters', base: 'elegidos', clustersSel: ['1', '2'] }, { clusters: UNO_DOS });
  assert.ok(re.avisos.includes(sinSin.avisoBase), re.avisos.join(' | '));
  assert.match(sinSin.avisoBase, /^Se compara \*\*sólo entre los clusters elegidos\*\*: cada uno contra los clientes de los otros clusters elegidos\./);
  // Con «Contra: todos» no hay nada que avisar, aunque se haya sacado alguno.
  const rt = CAT.correrHerramienta('matriz', CUATRO, { unidad: 'clusters', clustersSel: ['1', 'sin'] }, { clusters: UNO_DOS });
  assert.ok(!(rt.avisos || []).some((a) => /sólo entre los clusters elegidos/.test(a)));
  // Pedir sólo «Sin cluster» en fechas en que no hay clientes sueltos no trae de vuelta a los sacados.
  const sinSueltos = A.armarContexto(CUATRO.filter((r) => r.cliente !== 'D'), { unidad: 'clusters', clusters: UNO_DOS, clustersSel: ['sin'] });
  assert.deepEqual(sinSueltos.unidades, ['cl:sin'], 'una unidad sin remitos, no todos los clusters');
  assert.deepEqual(sinSueltos.miembros('cl:sin').size, 0);
  // La matriz con clusters no muestra «Clientes: Todos | Sólo los elegidos» (no cambiaría nada), y el
  // servidor lo deja en «todos» aunque llegue otra cosa.
  const ctlMatriz = CAT.herramienta('matriz').controles.find((c) => c.id === 'quienes');
  assert.deepEqual(ctlMatriz.unidades, ['clientes']);
  assert.equal(CAT.opcionesDe(CAT.herramienta('matriz'), { quienes: 'elegidos' }, 'clusters').quienes, 'todos');
  assert.equal(CAT.opcionesDe(CAT.herramienta('matriz'), { quienes: 'elegidos' }, 'clientes').quienes, 'elegidos');
  assert.match(fuente('function cprAnCabeza(){'), /return c\.tipo !== 'texto' && \(!c\.unidades \|\| c\.unidades\.indexOf\(un\) >= 0\);/);
  // Y arriba de los chips del Análisis ya no dice «entran todos».
  const lbl = /\nvar CPR_LBL_CL = ([^\n]*);/.exec(PANEL)[1];
  assert.match(lbl, /<span class="cpr-solo-an">Clusters a comparar: el que sacás no entra en el análisis<\/span>/);
  assert.ok(!/entran todos/.test(lbl));
  assert.match(/\nvar CPR_LEE_CL = ([^\n]*);/.exec(PANEL)[1], /entran sólo los elegidos arriba/);
});

test('«un cluster se compara contra los clientes que no están en él; el compartido cuenta una vez en lo de los demás» — la cuenta a mano, y el ejemplo', () => {
  dice('Un cluster se compara <b>contra los clientes que no están en él</b>. Si un cliente está en dos clusters, cuenta en lo suyo de los dos; en lo de los demás cuenta una sola vez, y ningún cluster se compara contra sí mismo.');
  const ctx = ctxCl(UNO_DOS);
  const c = A.comparables(ctx);
  // «Uno» (A, B) paga 110; los de afuera son C y D: 90 → 122,2.
  cerca(c.get('cl:1').indice, 110 / 90 * 100, 'Uno');
  // «Dos» (B, C) paga 90; los de afuera son A y D: 110 → 81,8.
  cerca(c.get('cl:2').indice, 90 / 110 * 100, 'Dos');
  // «Sin cluster» (D) paga 100; los demás: A, B y C, B UNA vez → 100.
  cerca(c.get('cl:sin').indice, 100, 'Sin cluster');
  // El total de lo que se compara cuenta a B una vez: 40 bultos, no 50.
  assert.deepEqual([...A.celdas(ctx).values()][0].tot, { q: 40, qP: 40, imp: 4000, nP: 4 });
  // El ejemplo del manual, con los números del código.
  for (const [u, nombre] of [['cl:1', '«Uno»'], ['cl:2', '«Dos»'], ['cl:sin', '«Sin cluster» (D)']]) {
    assert.ok(LEIDO.includes(nombre), nombre);
    assert.ok(LEIDO.includes('índice ' + A.fmtIndice(c.get(u).indice)), u + ': el ejemplo dice ' + A.fmtIndice(c.get(u).indice));
  }
  dice('A paga $ 120 el bulto, B $ 100, C $ 80 y D $ 100, diez bultos cada uno');
  dice('«Uno» paga $ 110 y se compara contra C y D, que pagan $ 90: índice 122,2.');
  dice('«Dos» paga $ 90 contra A y D, que pagan $ 110: índice 81,8.');
});

test('«Sin cluster junta a los que no están en ninguno, y Supermercados contra el resto sale con un solo cluster»', () => {
  dice('<b>Sin cluster</b> junta a los clientes que no están en ningún cluster, si hay alguno, y se compara como uno más. Así, «Supermercados contra el resto» sale armando un solo cluster.');
  const ctx = ctxCl([{ id: 1, nombre: 'Supermercados', claves: ['A'] }]);
  assert.deepEqual(ctx.unidades, ['cl:1', 'cl:sin']);
  assert.equal(ctx.nombre('cl:sin'), 'Sin cluster');
  const c = A.comparables(ctx);
  // A (120) contra el resto: B, C y D = (100 + 80 + 100) / 3.
  cerca(c.get('cl:1').indice, 120 / (280 / 3) * 100);
  cerca(c.get('cl:sin').indice, (280 / 3) / 120 * 100);
  // Si todos tienen cluster, no hay «Sin cluster» (ni en el servidor ni en el panel).
  assert.deepEqual(ctxCl([{ id: 1, nombre: 'U', claves: ['A', 'B'] }, { id: 2, nombre: 'D', claves: ['C', 'D'] }]).unidades, ['cl:1', 'cl:2']);
  const p = panel(HELPERS, { CPR: { ...estado(), clusters: [{ id: 1, nombre: 'U', claves: ['A', 'B'] }, { id: 2, nombre: 'D', claves: ['C', 'D'] }] } });
  assert.deepEqual(p.cprClUnidades(), ['cl:1', 'cl:2']);
  assert.equal(panel(HELPERS, { CPR: estado() }).cprClNombre('cl:sin'), 'Sin cluster');
});

test('«con Contra: sólo los clusters elegidos, los demás son sólo los clientes de los clusters elegidos»', () => {
  dice('Con <b>Contra: sólo los clusters elegidos</b>, los demás son sólo los clientes de los clusters elegidos.');
  // «Uno» = {A, B} y «Dos» = {C}, los dos elegidos; D no está en la base.
  const ctx = ctxCl([{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['C'] }], { base: 'elegidos', clustersSel: ['1', '2'] });
  assert.equal(ctx.enBase('D'), false);
  const c = A.comparables(ctx);
  cerca(c.get('cl:1').indice, 2200 / 1600 * 100, 'Uno contra C solo, sin D');
  cerca(c.get('cl:2').indice, 800 / 1100 * 100, 'Dos contra A y B');
  // El panel ofrece esa opción, con ese nombre, cuando se comparan clusters.
  const p = panel(['cprAnBases'], { CPR: estado(), CPRA: { cat: { bases: A.BASES }, base: 'todos' } });
  p.cprAnBases();
  assert.match(p.el('cpr-an-base').innerHTML, /<option value="todos">Todos los demás clientes<\/option><option value="elegidos">Sólo los clusters elegidos<\/option>$/);
});

test('«para comparar clientes dentro de un cluster: Contra, Sólo los del cluster y su nombre; cada uno contra los otros del mismo cluster»', () => {
  // V1167: ya no es una opción de «Contra» sino «Comparar: Adentro de un cluster».
  dice('<span class="ver">V1167</span> Para comparar <b>clientes dentro de un cluster</b> está <b>Comparar: Adentro de un cluster</b> (más abajo): cada cliente del cluster se compara contra los otros del mismo cluster, y los de afuera no entran en la cuenta. «Contra» ya no trae una opción por cluster.');
  assert.ok(LEIDO.includes('<h3>Adentro de un cluster <span class="ver">V1167</span></h3>'), '«más abajo» está la sección');
  const arriba = trozo(PANEL, '<div class="cpr-arriba">', '<div class="cpr-card">');
  assert.match(arriba, /<button data-u="dentro" onclick="cprUnidad\('dentro'\)"[^>]*>🔎 Adentro de un cluster<\/button>/);
  // Con clientes, «Contra» trae lo del catálogo y nada más: ninguna opción por cluster.
  const p = panel(['cprAnBases', 'cprAnQuery', 'cprDentroCl', ...HELPERS], { CPR: { ...estado(), unidad: 'clientes' },
    CPRA: { cat: { bases: A.BASES }, base: 'todos', ops: {}, fam: '', prod: '', momento: 'semana' } });
  p.cprAnBases();
  assert.equal(p.el('cpr-an-base').innerHTML, A.BASES.map((o) => '<option value="' + o.v + '">' + o.t + '</option>').join(''));
  assert.ok(!/value="c:/.test(p.el('cpr-an-base').innerHTML));
  // Adentro de «Dos», el pedido va con clientes y la base 'c:2', y lo elegido en «Contra» no se toca.
  p.CPR.unidad = 'dentro'; p.CPR.dentro = 2; p.CPRA.base = 'elegidos';
  p.cprAnBases();
  assert.equal(p.CPRA.base, 'elegidos');
  assert.match(p.cprAnQuery('matriz'), /&base=c%3A2[\s\S]*&unidad=clientes/);
  // Con clusters, una base que no es de ellos vuelve a «todos».
  p.CPR.unidad = 'clusters'; p.CPRA.base = 'c:2';
  p.cprAnBases();
  assert.equal(p.CPRA.base, 'todos');
  // La cuenta: cluster {A, B, C}; D afuera. A contra B y C (90) → 133,3; C contra A y B (110) → 72,7.
  const ctx = A.armarContexto(CUATRO, { base: 'c:1', clusters: [{ id: 1, nombre: 'Súper', claves: ['A', 'B', 'C'] }] });
  const c = A.comparables(ctx);
  assert.deepEqual([...c.keys()].sort(), ['A', 'B', 'C'], 'D no entra');
  cerca(c.get('A').indice, 1200 / 900 * 100);
  cerca(c.get('B').indice, 100);
  cerca(c.get('C').indice, 800 / 1100 * 100);
});

test('«cara a cara, los clientes que están en los dos quedan afuera de las dos puntas, y se dice cuántos»', () => {
  dice('Cuando una herramienta pone dos clusters <b>cara a cara</b>, uno contra el otro, los clientes que están en los dos quedan afuera de las dos puntas, y se dice cuántos son.');
  const ctx = ctxCl(UNO_DOS);
  assert.deepEqual([...ctx.comparten('cl:1', 'cl:2')], ['B']);
  assert.deepEqual([...A.armarContexto(CUATRO).comparten('A', 'B')], [], 'de a un cliente no comparten nada');
  // La herramienta que pone clusters cara a cara lo dice, con el número.
  const cara = CAT.catalogo().herramientas.find((h) => h.id === 'cara');
  assert.ok(cara.unidades.includes('clusters'), 'cara a cara compara clusters');
  const r = CAT.correrHerramienta('cara', CUATRO, { unidad: 'clusters' }, { clusters: UNO_DOS });
  assert.ok((r.avisos || []).some((a) => /\*\*1 cliente/.test(a) && /afuera de las dos puntas/.test(a)), JSON.stringify(r.avisos));
});

test('«un clic en un cluster abre su ficha, como la de un cliente»', () => {
  dice('Un clic en un cluster abre su <b>ficha</b>, como la de un cliente.');
  // El clic lee data-clave (para un cluster, 'cl:3') y abre la ficha con eso.
  assert.match(fuente('function cprAnClic(e){'), /cprFicha\(m\.getAttribute\('data-clave'\)\)/);
  // La ficha de un cluster se pide comparando clusters; la de un cliente, clientes.
  const p = panel(['cprAnQuery', ...HELPERS], { CPR: estado(), CPRA: { ops: {}, fam: '', prod: '', momento: 'semana', base: 'todos', ficha: 'cl:2' } });
  assert.match(p.cprAnQuery('ficha'), /&unidad=clusters&clusters=/);
  p.CPRA.ficha = 'CLIENTE B';
  assert.match(p.cprAnQuery('ficha'), /&unidad=clientes/);
  assert.ok(!p.cprAnQuery('ficha').includes('&clusters='));
  assert.match(fuente('function cprFicha(clave){'), /\(esCl \? '🧩 ' : '👤 '\) \+ cprNombre\(clave\)/);
});

test('«las herramientas que todavía comparan de a un cliente quedan en gris; si se abre una, lo dice»', () => {
  dice('Las herramientas que todavía comparan de a un cliente quedan <b>en gris</b>; si se abre una, lo dice.');
  const cat = { grupos: [{ id: 'g', t: 'G' }], herramientas: [
    { id: 'h1', corto: 'Cliente × producto', grupo: 'g', pregunta: '¿?', unidades: ['clientes', 'clusters'] },
    { id: 'h2', corto: 'No sabe', grupo: 'g', pregunta: '¿?', unidades: ['clientes'] }] };
  const p = panel(['cprAnPicker', 'cprAnTxtU', 'cprAnSinDentro', 'cprDentroCl'], { CPR: estado(), CPRA: { cat, h: 'h1' } });
  p.cprAnPicker();
  const html = p.el('cpr-an-picker').innerHTML;
  assert.match(html, /class="cpr-an-b on" data-h="h1"/);
  assert.match(html, />Cluster × producto<\/button>/, 'el botón de la que sabe clusters habla de clusters');
  assert.match(html, /class="cpr-an-b nocl" data-h="h2"[^>]*title="[^"]*Todavía compara de a un cliente/);
  assert.match(PANEL, /#sec-sg-precios \.cpr-an-b\.nocl\{opacity:\.45/);
  p.CPR.unidad = 'clientes';
  p.cprAnPicker();
  assert.ok(!p.el('cpr-an-picker').innerHTML.includes('nocl'), 'comparando clientes, ninguna en gris');
  assert.match(p.el('cpr-an-picker').innerHTML, />Cliente × producto<\/button>/, 'comparando clientes, como siempre');
  // Si se abre una que no sabe, el servidor no corre nada y lo dice.
  const noSabe = CAT.catalogo().herramientas.find((h) => !h.unidades.includes('clusters'));
  assert.ok(noSabe, 'hay al menos una que todavía no sabe clusters');
  const r = CAT.correrHerramienta(noSabe.id, CUATRO, { unidad: 'clusters' }, { clusters: UNO_DOS });
  assert.equal(r.sinClusters, 'no-sabe');
  assert.equal(r.vacio.titulo, 'Esta herramienta todavía compara de a un cliente');
  // Y el panel pone el botón para volver a clientes.
  assert.match(fuente('function cprAnPintar(d){'), /d\.sinClusters === 'no-sabe' \? [^\n]*cprUnidad\(\\'clientes\\'\)/);
});

// ── 3 · EL MAPA DE PRECIOS POR CLUSTER ──────────────────────────────────────────────

test('«en el Mapa cada columna es un cluster, pesado por bultos; el clic muestra los remitos con el cliente; el Promedio cuenta cada remito una vez»', async () => {
  dice('En el <b>Mapa de precios</b>, cada columna es un cluster: cada casillero junta lo de todos sus clientes, pesado por bultos, y un clic muestra los remitos con el nombre de cada cliente. El <b>Promedio</b> cuenta cada remito una sola vez, aunque su cliente esté en dos clusters.');
  // A: 10 a $ 120; B: 30 a $ 130; C: 10 a $ 80; D: 10 a $ 100. «Uno» = {A, B}, «Dos» = {B, C}, D sin cluster.
  const filas = [['A', 10, 120], ['B', 30, 130], ['C', 10, 80], ['D', 10, 100]].map(([k, q, p], i) => ({
    id: i + 1, cliente: 'Cliente ' + k, clave: k, remito: 'R' + k, fecha: '2026-11-04', partida: '1', familia: 'DAMASCO',
    producto: 'CAJA 5', envase: '', cantidad: q, precio: p, total: q * p }));
  const p = panel([...HELPERS, 'cprArbol', 'cprCelda', 'cprSumar', 'cprPrecio', 'cprLunes', 'cprSemanaTxt', 'cprDiaTxt', 'cprOrdenCols',
    'cprDet', 'cprDetVal', 'cprDetValCuenta', 'spMontoTexto', 'spMontoValor', 'cprAcuNota', 'cprEqNota', 'cprEqTxt', 'cprNombre', 'cprPlata', 'cprPromTxt'], { CPR: { ...estado(), clusters: [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }] } });
  const el = p.cprClElegidos();
  assert.deepEqual(el, ['cl:1', 'cl:2', 'cl:sin']);
  const fam = p.cprArbol(filas, el, '', {}, p.cprClColumnas(el))[0];
  assert.equal(p.cprPrecio(fam.celdas['cl:1']), (1200 + 3900) / 40, 'Uno, pesado por bultos');
  assert.equal(p.cprPrecio(fam.celdas['cl:2']), (3900 + 800) / 40, 'Dos');
  assert.equal(p.cprPrecio(fam.celdas['cl:sin']), 100, 'Sin cluster: D');
  // El Promedio: B una sola vez → (1.200 + 3.900 + 800 + 1.000) / 60 = 115. Con B dos veces daría 120.
  assert.equal(fam.tot.cant, 60);
  assert.equal(p.cprPrecio(fam.tot), 115);
  assert.match(p.cprPromTxt(), /cada remito cuenta una sola vez/);
  // Un clic en el casillero de «Uno»: sus remitos, con la columna Cliente.
  p.CPR.nodos = [fam];
  p.CPR.cols = p.cprOrdenCols([fam], el);
  p.cprDet(0, p.CPR.cols.indexOf('cl:1'));
  const det = p.el('cpr-det-cuerpo').innerHTML;
  assert.match(det, /<th class="t">Cliente<\/th>/);
  assert.ok(det.includes('>Cliente A</td>') && det.includes('>Cliente B</td>') && !det.includes('>Cliente C</td>'));
  assert.match(p.el('cpr-det-tit').textContent, /^🧩 Uno · DAMASCO$/);
  // Los datos: /datos?clusters=1,2 trae TODOS sus clientes; los de «Sin cluster» van por nombre, de a 40.
  const muchos = { ...estado(), info: { clientes: Array.from({ length: 85 }, (_, i) => ({ clave: 'S' + i })).concat([{ clave: 'A' }, { clave: 'B' }, { clave: 'C' }]) } };
  const d = panel([...HELPERS, 'cprCargarDatosCl'], { CPR: muchos, stubs: { cprFamilias() {}, cprPintar() {} },
    api: (url) => ({ ok: true, data: url.includes('clusters=') ? [{ id: 1, clave: 'A' }, { id: 2, clave: 'B' }] : [{ id: 2, clave: 'B' }, { id: 9, clave: 'S0' }] }) });
  d.cprCargarDatosCl();
  assert.equal(d.pedidos.length, 3, '85 clientes sin cluster: tres tandas');
  assert.match(d.pedidos[0].url, /^\/api\/sg\/precios\/datos\?clientes=S0%2C[^&]*&clusters=1%2C2$/);
  assert.ok(!d.pedidos[1].url.includes('clusters='));
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(d.CPR.datos.map((x) => x.id), [1, 2, 9], 'cada renglón una vez, aunque venga por dos lados');
  // Y el servidor: la ruta /datos sabe clusters (lo prueba test/sg_precios_clusters.test.mjs con la base en memoria).
  assert.match(leer('src/rutas/sg_precios.js'), /String\(q\.clusters \|\| ''\)/);
});

test('ninguna frase de la sección tiene jerga ni el nivel viejo, y la versión no pasa la del panel', () => {
  const texto = LEIDO.replace(/<[^>]+>/g, '');
  assert.ok(!/\b(celda|percentil|bootstrap|outlier|Paasche|Laspeyres|IC|unidad)\b/i.test(texto), 'jerga en la sección de clusters');
  assert.ok(!/90 ?%|9 de cada 10/.test(texto));
  const v = Number((leer('src/sidebar-v2.js').match(/const VERSION = 'V(\d+)'/) || [])[1]);
  assert.ok(v >= 1166, 'el panel va en la V' + v + ' y el manual cita la V1166');
});

// ── 4 · LO QUE SALIÓ DE LA REVISIÓN EN EL BANCO (V1166) ─────────────────────────────
// Recorriendo el banco con clusters que se pisan, uno vacío, uno de un solo cliente y un nombre
// con < " &: cinco cosas de la pantalla que no se veían en los tests de arriba.

test('«con Comparar: Clusters, los nombres de los controles y el Cómo se lee hablan de clusters»', () => {
  dice('Con <b>Comparar: Clusters</b>, el título y la pregunta de cada herramienta, su botón y los nombres de los controles dicen «cluster» donde decían «cliente» («Cara a cara entre clusters»), y «Cómo se lee» empieza aclarando que cada punto, barra o fila es un cluster.');
  // Los controles: la etiqueta y las opciones, en una herramienta que sabe clusters.
  const h = { id: 'mcba', titulo: 'T', pregunta: '¿?', usa: [], unidades: ['clientes', 'clusters'], controles: [
    { id: 'ver', t: 'Ver', tipo: 'seg', def: 'c', opciones: [{ v: 'c', t: 'Cada cliente' }, { v: 'p', t: 'Cada producto' }] },
    { id: 'cuantos', t: 'Clientes en el gráfico', tipo: 'select', def: '15', opciones: [{ v: '15', t: 'Los 15 clientes que más llevan' }] }] };
  const noSabe = { ...h, id: 'banda', unidades: ['clientes'] };
  const cab = (unidad, hh) => {
    const p = panel(['cprAnCabeza', 'cprAnH', 'cprAnTxtU'], { CPR: { ...estado(), unidad }, CPRA: { cat: { herramientas: [hh] }, h: hh.id, ops: { [hh.id]: { ver: 'c', cuantos: '15' } } },
      stubs: { cprAnBases() {} } });
    p.cprAnCabeza();
    return p.el('cpr-an-ctl').innerHTML;
  };
  const cl = cab('clusters', h);
  assert.match(cl, />Cada cluster<\/button>/);
  assert.match(cl, /<label>Clusters en el gráfico<\/label>/);
  assert.match(cl, />Los 15 clusters que más llevan<\/option>/);
  assert.ok(!/[Cc]liente/.test(cl), 'ni un «cliente» con clusters: ' + cl);
  assert.match(cab('clientes', h), />Cada cliente<\/button>[\s\S]*<label>Clientes en el gráfico<\/label>/, 'con clientes, como siempre');
  assert.match(cab('clusters', noSabe), />Cada cliente<\/button>/, 'la que no sabe clusters no se toca: ahí se compara de a un cliente');
  // El título y la pregunta (V1166): «Cara a cara entre clientes» se lee «entre clusters».
  const tit = (unidad, hh) => {
    const p = panel(['cprAnCabeza', 'cprAnH', 'cprAnTxtU'], { CPR: { ...estado(), unidad }, CPRA: { cat: { herramientas: [hh] }, h: hh.id, ops: {} },
      stubs: { cprAnBases() {} } });
    p.cprAnCabeza();
    return p.el('cpr-an-tit').innerHTML;
  };
  const cara = { ...h, id: 'cara', titulo: 'Cara a cara entre clientes', pregunta: '¿Dónde cae cada cliente?', controles: [] };
  assert.match(tit('clusters', cara), /Cara a cara entre clusters<\/div><div class="cpr-an-q">¿Dónde cae cada cluster\?/);
  assert.match(tit('clientes', cara), /Cara a cara entre clientes<\/div><div class="cpr-an-q">¿Dónde cae cada cliente\?/, 'con clientes, como siempre');
  assert.match(tit('clusters', { ...cara, id: 'banda', unidades: ['clientes'] }), /Cara a cara entre clientes/, 'la que no sabe clusters no se toca');
  // «Cómo se lee»: con la respuesta en clusters, la primera línea lo aclara.
  const lee = (d) => {
    const p = panel(['cprAnPintar', 'cprAnH', 'cprRico', 'cprAnAlDia', ...V1167_AN, ...HELPERS], { CPR: estado(), CPRA: { cat: { herramientas: [{ id: 'matriz', comoSeLee: ['Cada punto es un cliente.'] }] }, tabla: false },
      stubs: { cprAnSelects() {}, cprKpisHtml: () => '', cprLeyHtml: () => '' } });
    p.cprAnPintar({ id: 'matriz', svg: '<svg></svg>', ...d });
    return p.el('cpr-an-lee').innerHTML;
  };
  assert.match(lee({ unidad: 'clusters' }), /<ul><li><b>Comparando clusters:<\/b> cada punto, barra o fila es un cluster[^<]*<\/li><li>Cada punto es un cliente\.<\/li>/);
  assert.ok(!lee({ unidad: 'clientes' }).includes('Comparando clusters'));
  assert.ok(!lee({ unidad: 'clusters', sinClusters: 'no-sabe', vacio: { titulo: 'x', texto: 'y' } }).includes('Comparando clusters'), 'la que no sabe no compara clusters');
});

test('«si la herramienta no puede dibujar pero tiene la tabla, la tabla se ve sola»', () => {
  dice('Si una herramienta no puede dibujar con lo elegido pero tiene algo para mostrar en la tabla —por ejemplo el Pareto con clusters que se pisan—, la tabla se abre sola.');
  // El Pareto con clusters que se pisan: no dibuja, y dice «Abajo, cada cluster por su lado».
  const r = CAT.correrHerramienta('pareto', CUATRO, { unidad: 'clusters' }, { clusters: UNO_DOS });
  assert.ok(r.vacio && /Abajo, cada cluster por su lado/.test(r.vacio.texto), JSON.stringify(r.vacio));
  assert.ok(r.tabla && r.tabla.includes('<table'), 'y la tabla está');
  const p = panel(['cprAnPintar', 'cprAnH', 'cprRico', 'cprAnAlDia', 'cprAnTabla', ...V1167_AN, ...HELPERS], { CPR: estado(), CPRA: { cat: { herramientas: [{ id: 'pareto', comoSeLee: [] }] }, tabla: false },
    stubs: { cprAnSelects() {}, cprKpisHtml: () => '', cprLeyHtml: () => '' } });
  p.el('cpr-an-tabla').style.display = 'none';
  p.cprAnPintar(r);
  assert.equal(p.el('cpr-an-tabla').style.display, '', 'el «Abajo» tiene que estar a la vista');
  assert.equal(p.el('cpr-an-tabla-btn').textContent, 'Esconder la tabla');
  // El botón la esconde (y no la vuelve a abrir).
  p.cprAnTabla();
  assert.equal(p.el('cpr-an-tabla').style.display, 'none');
  assert.equal(p.el('cpr-an-tabla-btn').textContent, 'Ver la tabla');
  // Con dibujo, la tabla sigue como la dejó el usuario.
  p.CPRA.tabla = false;
  p.cprAnPintar({ id: 'pareto', svg: '<svg></svg>', tabla: '<table></table>' });
  assert.equal(p.el('cpr-an-tabla').style.display, 'none');
  assert.equal(p.el('cpr-an-tabla-btn').textContent, 'Ver la tabla');
});

test('la ficha de un cluster cuenta sus clientes como el servidor, y uno vacío no dice «sus 0 clientes»', async () => {
  // Datos: «Sin cluster» en el período tiene 2 clientes con remitos, aunque en el padrón haya más.
  const ficha = async (clave, unidades, CPRA = {}) => {
    const p = panel(['cprFicha', 'cprNombre', 'cprClNombre', 'cprClPorClave', 'cprClMiembros', 'cprClSueltos', 'cprRico'], {
      CPR: { ...estado(), info: { clientes: ['A', 'B', 'C', 'D', 'E', 'F'].map((k) => ({ clave: k, nombre: k })) },
        clusters: [...estado().clusters, { id: 3, nombre: 'Vacío', claves: [] }, { id: 4, nombre: 'Solo', claves: ['A'] }] },
      CPRA: { fam: '', prod: '', base: 'todos', ...CPRA },
      stubs: { cprAnQuery: () => '?h=ficha', cprKpisHtml: () => '' }, vars: { window: { innerWidth: 1400 } },
      api: () => ({ ok: true, data: { periodo: {}, kpis: [], unidad: 'clusters', unidades } }) });
    p.cprFicha(clave);
    await new Promise((r) => setTimeout(r, 0));
    return p.el('cpr-ficha-sub').innerHTML;
  };
  const sin = await ficha('cl:sin', [{ clave: 'cl:sin', nombre: 'Sin cluster', clientes: 2, elegido: true }]);
  assert.match(sin, /Lo de sus 2 clientes juntos/, 'el número del servidor (los del período), no el del padrón: ' + sin);
  assert.match(sin, /contra lo que pagaron los clientes que están en algún cluster/, '«Sin cluster» no es un cluster: sus demás son los que tienen uno');
  const vacio = await ficha('cl:3', [{ clave: 'cl:3', nombre: 'Vacío', clientes: 0, elegido: true }]);
  assert.ok(!/sus 0 clientes/.test(vacio), vacio);
  assert.match(vacio, /Todavía no tiene clientes/);
  const solo = await ficha('cl:4', [{ clave: 'cl:4', nombre: 'Solo', clientes: 1, elegido: true }]);
  assert.match(solo, /Lo de su único cliente: cada producto, contra lo que pagaron los clientes de afuera del cluster/);
  const eleg = await ficha('cl:1', [{ clave: 'cl:1', nombre: 'Uno', clientes: 2, elegido: true }], { base: 'elegidos' });
  assert.match(eleg, /contra lo que pagaron los clientes de los otros clusters elegidos/);
});

test('«si otro borra el cluster de «Sólo los del cluster», la pantalla lo dice y vuelve a «todos»» — no queda el nombre arriba con la cuenta contra todos', async () => {
  // V1167: «Sólo los del cluster X» es ahora «Comparar: Adentro de un cluster».
  dice('<li>Si alguien borra el cluster que estás mirando por dentro, la pantalla lo avisa y pasa a <b>Comparar: Clusters</b>. No elige otro en silencio.</li>');
  // El servidor, con un cluster que ya no existe, compara contra todos y lo dice en `base`.
  const r = CAT.correrHerramienta('matriz', CUATRO, { base: 'c:99' }, { clusters: UNO_DOS });
  assert.equal(r.base, 'todos');
  const pintar = (CPRA, d, CPR = { ...estado(), unidad: 'dentro', dentro: 2, dentroNombre: 'Dos' }) => {
    const p = panel(['cprAnPintar', 'cprAnH', 'cprRico', 'cprAnAlDia', ...V1167_AN, ...HELPERS], { CPR,
      CPRA: { cat: { herramientas: [{ id: 'matriz', usa: ['base'], comoSeLee: [] }, { id: 'sinBase', usa: [], comoSeLee: [] }] }, tabla: false, ...CPRA },
      stubs: { cprAnSelects() {}, cprKpisHtml: () => '', cprLeyHtml: () => '', toast() {}, cprClCargar: () => Promise.resolve({ ok: true }), cprChips() {}, cprAnBases() {},
        cprCargarDatos() {}, cprUnidad() {}, cprUnidadBotones() {} } });
    p.cprAnPintar(d);
    return p;
  };
  // Mirando «Dos» por dentro, la respuesta dice que se comparó contra todos: «Dos» ya no está.
  let p = pintar({ base: 'todos' }, { id: 'matriz', svg: '<svg>contra todos</svg>', base: 'todos', unidad: 'clientes' });
  assert.equal(p.el('cpr-an-graf').innerHTML, '', 'la cuenta contra todos no se pinta con el nombre del cluster');
  assert.equal(p.CPR.unidad, 'clusters');
  assert.equal(p.CPR.dentro, null, 'no elige otro en silencio');
  assert.equal(p.guardado.cpr_unidad, 'clusters');
  assert.equal(p.CPRA.base, 'todos', '«Contra» de los clientes no se toca');
  await new Promise((res) => setTimeout(res, 0));
  const hechas = p.llamadas.map((x) => x[0]);
  assert.match(p.llamadas.find((x) => x[0] === 'toast')[1], /^El cluster «Dos» ya no existe \(lo borró otro usuario\): se pasa a «Comparar: Clusters»$/);
  assert.deepEqual(hechas.filter((x) => ['cprClCargar', 'cprUnidad'].includes(x)), ['cprClCargar', 'cprUnidad'], 'se relee la lista y se pasa a clusters: ' + hechas);
  assert.deepEqual(p.llamadas.find((x) => x[0] === 'cprUnidad'), ['cprUnidad', 'clusters']);
  // Si la herramienta no usa «Contra», el servidor dice «todos» a propósito: no es un borrado.
  p = pintar({ base: 'todos' }, { id: 'sinBase', svg: '', base: 'todos', unidad: 'clientes' });
  assert.equal(p.CPR.unidad, 'dentro');
  assert.equal(p.CPR.dentro, 2);
  assert.deepEqual(p.llamadas.filter((x) => ['toast', 'cprClCargar'].includes(x[0])), []);
  // Con la base del cluster de vuelta, todo sigue.
  p = pintar({ base: 'todos' }, { id: 'matriz', svg: '<svg></svg>', base: 'c:2', unidad: 'clientes' });
  assert.equal(p.CPR.unidad, 'dentro');
  assert.equal(p.el('cpr-an-graf').innerHTML, '<svg></svg>');
  assert.deepEqual(p.llamadas.filter((x) => ['toast', 'cprClCargar'].includes(x[0])), []);
  // Igual con clusters: si uno elegido ya no está en lo que contestó el servidor, se relee la lista.
  p = pintar({ base: 'todos' }, { id: 'matriz', svg: '', base: 'todos', unidad: 'clusters', unidades: [{ clave: 'cl:1' }, { clave: 'cl:sin' }] }, estado());
  await new Promise((res) => setTimeout(res, 0));
  assert.ok(p.llamadas.some((x) => x[0] === 'cprClCargar'), '«Dos» lo borró otro: hay que sacarlo de arriba');
  p = pintar({ base: 'todos' }, { id: 'matriz', svg: '', base: 'todos', unidad: 'clusters', unidades: [{ clave: 'cl:1' }, { clave: 'cl:2' }, { clave: 'cl:sin' }] }, estado());
  assert.deepEqual(p.llamadas.filter((x) => ['toast', 'cprClCargar'].includes(x[0])), [], 'con todos presentes no se relee nada');
  // «Sin cluster» puede no venir porque en esas fechas los sueltos no tienen remitos: eso no es un borrado.
  p = pintar({ base: 'todos' }, { id: 'matriz', svg: '', base: 'todos', unidad: 'clusters', unidades: [{ clave: 'cl:1' }, { clave: 'cl:2' }] }, estado());
  assert.deepEqual(p.llamadas.filter((x) => ['toast', 'cprClCargar'].includes(x[0])), [], 'sin «Sin cluster» en el período no se relee nada');
});

test('el número grande de una ficha de arriba no se sale de su tarjeta (un nombre largo a 360 px)', () => {
  // En «Mismo lote», «El que más paga de menos: Supermercados» se salía de la tarjeta en el teléfono.
  for (const sel of ['#sec-sg-precios .cpr-kpi b', '#cpr-ficha-modal .cpr-kpi b']) {
    const i = PANEL.indexOf(sel + '{');
    assert.ok(i > 0, sel);
    const regla = PANEL.slice(i, PANEL.indexOf('}', i));
    assert.match(regla, /overflow-wrap:anywhere/, sel + ' parte la palabra que no entra');
  }
  for (const sel of ['#sec-sg-precios .cpr-kpi{', '#cpr-ficha-modal .cpr-kpi{']) {
    const i = PANEL.indexOf(sel);
    assert.match(PANEL.slice(i, PANEL.indexOf('}', i)), /min-width:0/, sel + ' puede achicarse en su columna');
  }
});
