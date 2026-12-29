// ══ EL «¿CÓMO SE USA?» DE «ARTÍCULOS DE INTERÉS» (V1167) ══════════════════════════════════════
//
// Pablo, 12/12/2026: «ASÍ COMO TENGO CLUSTERS PARA LOS CLIENTES QUIERO "ARTÍCULOS DE INTERÉS" PARA METER
// LOS PRODUCTOS A COMPARAR CON LA MISMA LÓGICA QUE PARA LOS CLUSTERS».
//
// ESTE TEST NO CONTROLA QUE EL TEXTO EXISTA. Controla que lo que el manual AFIRMA de los artículos de
// interés siga siendo cierto en el código. Las funciones del panel se CORREN, sacadas de panel.html, con
// un DOM de mentira. Y contestan las funciones de verdad del servidor (sg_precios_consultas.js), sobre una
// base en memoria y con las direcciones de la ruta. Molde: test/manual_comparador_dentro.test.mjs. Se
// corre también sobre una copia (LNB_RAIZ).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8');
const PANEL = leer('src/panel.html');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const CAT = await imp('src/servicios/sg_precios_herramientas.js');
const CONS = await imp('src/servicios/sg_precios_consultas.js');
const AR = await imp('src/servicios/sg_precios_articulos.js');
const CL = await imp('src/servicios/sg_precios_clusters.js');

const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i >= 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i + desde.length);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
// Las secciones del manual, leídas corridas (están escritas como cadenas de JS sumadas).
const corrido = (s) => s.replace(/'\r?\n\s*\+ '/g, '');
const MANUAL = trozo(PANEL, "SG_MANUAL.precios = { titulo: 'Comparador de precios'", '\n};');
const ART = corrido(trozo(MANUAL, '<h3>Artículos de interés <span class="ver">V1167</span></h3>', '// ── LAS HERRAMIENTAS, UNA POR UNA (V1165) ──'));
const dice = (frase) => assert.ok(ART.includes(frase), 'el manual ya no dice: «' + frase.slice(0, 90) + '…»');
const tic = () => new Promise((r) => setTimeout(r, 0));
const VENTANA_HTML = trozo(PANEL, '<div class="ab-modal-overlay" id="cpr-art-modal">', '<!-- ══');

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
// Los ayudantes de todo el panel, los de verdad: el normalizador de los buscadores y el que escapa.
const sgNorm = new Function(fuente('function sgNorm(') + '\nreturn sgNorm;')();
const escH = new Function(fuente('function escH(') + '\nreturn escH;')();
// Lo que el navegador hace al leer un atributo: deshace lo que escH escapó.
const desH = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// Los números se escriben con los formateadores de verdad del panel.
const NUM = new Function(fuente('function cprPlata(') + '\n' + fuente('function cprCant(') + '\nreturn { cprPlata: cprPlata, cprCant: cprCant };')();
// Las constantes del comparador, tal cual están en el panel (una por renglón).
const CONSTANTES = [...PANEL.matchAll(/\nvar CPR_[A-Z_]+ = [^\n]*;/g)].map((m) => m[0]).join('');
// El estado con que arranca la pantalla, tal cual está en el panel: el mapa (CPR), el análisis (CPRA) y la
// ventana (CPRAR).
const ESTADO = trozo(PANEL, 'var CPR = {', '};') + '\n' + trozo(PANEL, 'var CPRA = {', '};') + '\n' + trozo(PANEL, 'var CPRAR = {', '};');
const estado = () => new Function(ESTADO + '\nreturn { CPR: CPR, CPRA: CPRA, CPRAR: CPRAR };')();
// Los botones de «Filas» y de «Abrir hasta», sacados del HTML del panel.
const SEG = (id) => [...trozo(PANEL, '<div class="cpr-seg" id="' + id + '">', '</div>').matchAll(/<button([^>]*)>([^<]*)<\/button>/g)]
  .map((m) => ({ attrs: Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])), texto: m[2] }));

const clases = (inicial = '') => {
  const s = new Set(String(inicial).split(/\s+/).filter(Boolean));
  return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c),
    toggle: (c, on) => { if (on === undefined ? !s.has(c) : on) s.add(c); else s.delete(c); } };
};
// Arma un panel chiquito: las funciones pedidas, el estado y un DOM de mentira. Lo que no se incluye y se
// llama va en `stubs` (y queda anotado en `llamadas`, igual que los toast y los confirm).
function panel(fns, { CPR = estado().CPR, CPRA = estado().CPRA, puede = true, guardado = {}, api = null, stubs = {}, vars = {},
  confirma = () => true } = {}) {
  const dom = {};
  const foco = [];
  const el = (id) => dom[id] || (dom[id] = { id, value: '', innerHTML: '', textContent: '', title: '', disabled: false, style: {},
    classList: clases(), focus() { foco.push(id); }, querySelectorAll: () => [] });
  const llamadas = [];
  const pedidos = [];
  const st = { ...stubs };
  for (const n of Object.keys(st)) { const f = st[n]; st[n] = (...a) => { llamadas.push([n, ...a]); return f(...a); }; }
  const boton = (b) => ({ textContent: b.texto, classList: clases(b.attrs.class), getAttribute: (k) => (k in b.attrs ? b.attrs[k] : null) });
  const botones = { '#cpr-filas button': SEG('cpr-filas').map(boton), '#cpr-nivel button': SEG('cpr-nivel').map(boton) };
  const document = {
    querySelectorAll: (s) => botones[s] || [],
    querySelector: (s) => {
      const m = /^#cpr-nivel button\[data-n="(\d+)"\]$/.exec(s);
      return m ? botones['#cpr-nivel button'].find((b) => b.getAttribute('data-n') === m[1]) || null : null;
    },
  };
  const env = {
    CPR, CPRA, eid: el, escH, sgNorm, cprPlata: NUM.cprPlata, cprCant: NUM.cprCant,
    // El permiso es el del comparador: con otro módulo, nada.
    lnbPuedeOperar: (m) => m === 'sg-precios' && puede,
    toast: (...a) => { llamadas.push(['toast', ...a]); }, closeMB() {}, plaFechaTxt: (f) => f,
    confirm: (m) => { llamadas.push(['confirm', m]); return confirma(m); },
    document, window: { innerWidth: 1400 },
    localStorage: { getItem: (k) => (k in guardado ? guardado[k] : null), setItem: (k, v) => { guardado[k] = String(v); } },
    api: (url, method, body) => { pedidos.push({ url, method, body }); return Promise.resolve(api ? api(url, method, body) : { ok: true, data: [] }); },
    ...st, ...vars,
  };
  const cuerpo = CONSTANTES + '\n' + fns.map((f) => fuente('function ' + f + '(')).join('\n') + '\nreturn {' + fns.join(',') + '};';
  const f = new Function(...Object.keys(env), cuerpo)(...Object.values(env));
  return { ...st, ...f, dom, el, llamadas, pedidos, guardado, foco, botones, CPR, CPRA, ...vars };
}
// Lo que hace un clic: corre el onclick / onchange escrito en el HTML, con `this` = el elemento.
const clic = (p, codigo, este = {}) => {
  const fns = Object.entries(p).filter(([k, v]) => /^cpr/.test(k) && typeof v === 'function');
  return new Function(...fns.map((x) => x[0]), 'event', 'return function(){ ' + desH(codigo) + ' };')(
    ...fns.map((x) => x[1]), { key: 'Enter', stopPropagation() {} }).call(este);
};
const toasts = (p) => p.llamadas.filter((x) => x[0] === 'toast');

const HELPERS = ['cprClPorClave', 'cprClDe', 'cprClSueltos', 'cprClUnidades', 'cprClElegidos', 'cprClNombre', 'cprClMiembros', 'cprClColumnas'];
const ARBOL = ['cprArbol', 'cprCelda', 'cprSumar', 'cprPrecio', 'cprLunes', 'cprSemanaTxt', 'cprDiaTxt', 'cprOrdenCols', 'cprVolumen'];
const FILA = ['cprFila', 'cprAbierto', 'cprCanasta', 'cprPct', 'cprCanastaTxt', 'cprDesvio', 'cprColor', 'cprNombre', 'cprPromTxt', 'cprRestoTxt', 'cprEqTxt'];
const AR_FNS = ['cprArbolGrupos', 'cprArValidar', 'cprArSelGrupo', 'cprArVacio', 'cprArComoArmar', 'cprArSinRemitos', 'cprArLeyenda',
  'cprArPorId', 'cprArClave', 'cprArMapa'];
const MAPA_FNS = [...HELPERS, ...ARBOL, ...FILA, ...AR_FNS, 'cprPintar', 'cprKpis', 'cprLeyenda', 'cprDet', 'cprDetVal', 'cprDetValCuenta', 'spMontoTexto', 'spMontoValor', 'cprAcuNota', 'cprEqNota', 'cprOcultosBarra', 'cprOcultoTxt',
  'cprEsconder', 'cprClComoArmar', 'cprDentroCl', 'cprDentroArbol', 'cprDentroVacio', 'cprDentroSeFue', 'cprColNombre', 'cprDentroMax', 'cprDentroOyente'];
const MAPA_STUBS = { cprOcultosGuardar() {}, cprArAbrir() {}, cprFilas() {} };
const { cprFilas: _sinFilas, ...MAPA_STUBS_FILAS } = MAPA_STUBS;   // cuando se corre el cprFilas de verdad
const VENTANA = ['cprArAbrir', 'cprArCargar', 'cprArGuardarLista', 'cprArPorId', 'cprArClave', 'cprArMapa', 'cprArActual', 'cprArVer',
  'cprArPintar', 'cprArProductos', 'cprArMandar', 'cprArCrear', 'cprArRenombrar', 'cprArBorrar', 'cprArPoner'];

// ── los datos ──────────────────────────────────────────────────────────────────────
// Los productos del ejemplo del manual, como quedan en el renglón: (familia, producto).
const DAM = ['DAMASCO', '10 KG CAJA'], DUR = ['DURAZNO', 'PRIMOR 10 KG'], UVA = ['UVA', 'RED GLOBE 8 KG'];
const DAM2 = ['DAMASCO', 'LNB 10 CUBETAS'], MEL = ['MELON', 'ROCIO DE MIEL 10 KG'], SAN = ['SANDIA', 'X KG'];
const PIN = ['ANANA', 'PIÑA AMERICANA 6 U'], LIM = ['LIMÓN', 'EUREKA 18 KG'];
const P = ([familia, producto]) => ({ familia, producto });
// «Carozos» = damasco y durazno; «Lo de la mesa» = damasco y uva: el damasco está en los dos.
const GRUPOS = () => [{ id: 1, nombre: 'Carozos', orden: 1, productos: [P(DAM), P(DUR)] },
  { id: 2, nombre: 'Lo de la mesa', orden: 2, productos: [P(DAM), P(UVA)] }];
// Un renglón de remito, como lo trae /datos: la semana del 2/11, salvo que se diga.
let ID = 0;
const fila = (clave, [familia, producto], q, precio, o = {}) => {
  const r = { id: ++ID, cliente: 'Cliente ' + clave, clave, remito: 'R' + ID, fecha: '2026-11-03', partida: '1', familia, producto,
    envase: '', cantidad: q, precio, ...o };
  r.total = r.cantidad * r.precio;
  return r;
};
const padron = (claves) => ({ clientes: claves.map((k) => ({ clave: k, nombre: 'Cliente ' + k, bultos: 1 })) });
// El mapa por artículos de interés, con los grupos ya leídos.
const mapa = (o = {}) => Object.assign(estado().CPR, { info: padron(['A', 'B', 'C']), seguidos: ['A', 'B'], filas: 'articulos',
  articulos: GRUPOS(), arLeido: true, nivel: 1 }, o);
const pintado = (datos, o = {}, op = {}) => {
  const p = panel(MAPA_FNS, { CPR: mapa({ datos, ...o }), stubs: MAPA_STUBS, ...op });
  p.cprPintar();
  return p;
};
// Los renglones del mapa como se ven: el nivel y el nombre (sin el 🙈 ni el triangulito).
const renglones = (p) => p.el('cpr-mapa').innerHTML.split('<tr class="cpr-l').slice(1).map((t) => {
  const celda = /<td class="cpr-n"[^>]*>(.*?)<\/td>/.exec(t)[1];
  return { nivel: Number(t[0]), html: t, texto: celda.replace(/<button[^>]*>.*?<\/button>/g, '').replace(/<span class="cpr-car">[^<]*<\/span>/, '').replace(/<[^>]+>/g, '') };
});
const nodo = (p, nivel, texto) => p.CPR.nodos.find((n) => n.nivel === nivel && (n.fam != null ? n.fam + ' · ' : '') + n.label === texto);
// Los casilleros de un renglón, en el orden de las columnas (sin el nombre ni el Promedio).
const casilleros = (r) => r.html.split('<td class="cpr-c').slice(1).filter((t) => !t.startsWith(' cpr-prom'));

// ── el servidor de verdad, en memoria ──────────────────────────────────────────────────
// La base con las tablas de la ruta, y lo que contesta cada dirección de src/rutas/sg_precios_analisis.js
// (montada en /api/sg/precios/analisis): lo que le llega a api() del panel.
const RUTA = leer('src/rutas/sg_precios_analisis.js');
const LINEAS_RUTA = [
  "router.get('/', requireAuth, (req, res) => mandar(res, () => atenderAnalisis(db, req.query || {}, req.user)));",
  "router.get('/articulos', requireAuth, (req, res) => mandar(res, () => atenderArticulos(db)));",
  "router.post('/articulos', requireAuth, (req, res) => mandar(res, () => atenderCrearArticulo(db, req.body || {}, req.user)));",
  "router.put('/articulos/:id', requireAuth, (req, res) => mandar(res, () => atenderRenombrarArticulo(db, req.params.id, req.body || {})));",
  "router.post('/articulos/:id/descartar', requireAuth, (req, res) => mandar(res, () => atenderBorrarArticulo(db, req.params.id)));",
  "router.post('/articulos/:id/poner', requireAuth, (req, res) => mandar(res, () => atenderPonerProducto(db, req.params.id, req.body || {})));",
  "router.post('/articulos/:id/sacar', requireAuth, (req, res) => mandar(res, () => atenderSacarProducto(db, req.params.id, req.body || {})));",
];
function servidor(filas, { usuario = { id: 7 } } = {}) {
  for (const l of LINEAS_RUTA) assert.ok(RUTA.includes(l), 'la ruta cambió: ' + l);
  assert.match(leer('src/index.js'), /app\.use\("\/api\/sg\/precios\/analisis", sgPreciosAnalisisRouter\);/);
  const db = new DatabaseSync(':memory:');
  const R0 = leer('src/rutas/sg_precios.js');
  const i = R0.indexOf('db.exec(`');
  db.exec(R0.slice(i + 9, R0.indexOf('`);', i)));
  CONS.crearTablasAnalisis(db);
  const ins = db.prepare(`INSERT INTO sg_precios_remitos (carga_id, cliente, clave, remito, fecha, partida, descripcion,
    familia, producto, envase, cantidad, precio, total) VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)`);
  for (const r of filas) {
    ins.run(r.cliente, r.clave, r.remito, r.fecha, r.partida ?? null, r.familia + ' ' + r.producto, r.familia, r.producto,
      r.envase ?? null, r.cantidad, r.precio, r.total);
  }
  const BASE = '/api/sg/precios/analisis';
  const api = (url, method = 'GET', body) => {
    const cuerpo = body == null ? {} : JSON.parse(JSON.stringify(body));   // por el cable
    const [camino, qs] = String(url).split('?');
    let m, r;
    if (method === 'GET' && camino === BASE) r = CONS.atenderAnalisis(db, Object.fromEntries(new URLSearchParams(qs || '')), null);
    else if (method === 'GET' && camino === BASE + '/articulos') r = CONS.atenderArticulos(db);
    else if (method === 'POST' && camino === BASE + '/articulos') r = CONS.atenderCrearArticulo(db, cuerpo, usuario);
    else if (method === 'PUT' && (m = /^\/api\/sg\/precios\/analisis\/articulos\/([^/]+)$/.exec(camino))) r = CONS.atenderRenombrarArticulo(db, m[1], cuerpo);
    else if (method === 'POST' && (m = /^\/api\/sg\/precios\/analisis\/articulos\/([^/]+)\/(descartar|poner|sacar)$/.exec(camino))) {
      r = m[2] === 'descartar' ? CONS.atenderBorrarArticulo(db, m[1])
        : m[2] === 'poner' ? CONS.atenderPonerProducto(db, m[1], cuerpo) : CONS.atenderSacarProducto(db, m[1], cuerpo);
    } else throw new Error('una dirección que la ruta no tiene: ' + method + ' ' + url);
    return JSON.parse(JSON.stringify(r.body));
  };
  return { db, api, grupos: () => api(BASE + '/articulos').data.articulos };
}
// Los remitos de la base: con éstos se arma la ventana (y se comparan antes y después de borrar un grupo).
const CARGA = () => [fila('A', DAM, 10, 120), fila('B', DAM, 20, 100), fila('C', DAM, 5, 110, { fecha: '2026-11-10' }),
  fila('A', DUR, 10, 50), fila('B', DUR, 30, 60), fila('B', UVA, 8, 200), fila('C', UVA, 4, 180),
  fila('A', MEL, 3, 30), fila('C', PIN, 2, 90), fila('C', LIM, 1, 70)];
// Abre la ventana como la abre el botón, después de haber escrito algo en ella la vez anterior.
async function ventana(srv, { puede = true, id, confirma, vars = {} } = {}) {
  const e = estado();
  const p = panel(VENTANA, { CPR: Object.assign(e.CPR, vars.CPR || {}), CPRA: Object.assign(e.CPRA, vars.CPRA || {}), puede, api: srv.api, confirma,
    vars: { CPRAR: e.CPRAR }, stubs: { cprArRefrescarLuego() {} } });
  p.el('cpr-ar-nombre').value = 'lo que quedó escrito';
  p.el('cpr-ar-buscar').value = 'uva';
  p.cprArAbrir(id);
  await tic();
  return p;
}
// Los productos de la lista de la ventana, en orden, con su casilla.
const lista = (p) => p.el('cpr-ar-prods').innerHTML.split('<label class="cpr-ar-p').slice(1).map((t) => {
  const m = /<input type="checkbox" data-f="([^"]*)" data-p="([^"]*)"([^>]*)>/.exec(t);
  return { familia: desH(m[1]), producto: desH(m[2]), html: t, checked: / checked/.test(m[3]), disabled: / disabled/.test(m[3]),
    onchange: (/onchange="([^"]*)"/.exec(m[3]) || [])[1] || null,
    tags: [...t.matchAll(/<span class="cpr-ar-tag( este)?" title="[^"]*">([^<]*)<\/span>/g)].map((x) => (x[1] ? '*' : '') + desH(x[2])),
    bultos: (/<span class="cpr-ar-b">([^<]*)<\/span>/.exec(t) || [])[1] };
});
// Tildar (o destildar) la casilla de un producto: el navegador la cambia y después corre su onchange.
const tildar = (p, [familia, producto]) => {
  const x = lista(p).find((y) => y.familia === familia && y.producto === producto);
  assert.ok(x, 'no está en la lista: ' + familia + ' · ' + producto);
  assert.ok(x.onchange, 'la casilla no hace nada: ' + familia + ' · ' + producto);
  clic(p, x.onchange, { checked: !x.checked, getAttribute: (k) => (k === 'data-f' ? familia : k === 'data-p' ? producto : null) });
};

// ── LA SECCIÓN ───────────────────────────────────────────────────────────────────────

test('la sección «Artículos de interés» del manual es de la V1167 y dice que cada frase tiene su test acá', () => {
  assert.ok(MANUAL.includes("+ '<h3>Artículos de interés <span class=\"ver\">V1167</span></h3>'"));
  assert.ok(MANUAL.includes('// ── LOS ARTÍCULOS DE INTERÉS (V1167) ── Cada frase, con su test en test/manual_comparador_articulos.test.mjs.'));
  const v = /const VERSION = 'V(\d+)';/.exec(leer('src/sidebar-v2.js'));
  assert.ok(v && Number(v[1]) >= 1167, 'el panel es de la V1167 o posterior');
});

test('«un grupo junta productos con un nombre, como «Carozos» o «Lo que llevan los súper»; es como un cluster, pero de productos, aunque sean de familias distintas»', () => {
  dice('<p>Un grupo de <b>artículos de interés</b> junta productos con un nombre, por ejemplo «Carozos» o «Lo que llevan los súper». '
    + 'Es como un cluster, pero de productos: sirve para mirar juntos los productos que importan, aunque sean de familias distintas.</p>');
  // El servidor guarda uno con productos de dos familias, y con el nombre del ejemplo (acentos incluidos).
  const srv = servidor(CARGA());
  const r = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DUR), P(DAM)] });
  assert.ok(!r.error, r.error);
  assert.deepEqual(r.articulo.productos, [P(DAM), P(DUR)]);
  assert.equal(AR.crearArticulo(srv.db, { nombre: 'Lo que llevan los súper' }).articulo.nombre, 'Lo que llevan los súper');
  // Como un cluster: las mismas reglas para el nombre, el mismo tope, la misma ventana.
  assert.equal(AR.NOMBRE_MAX, CL.NOMBRE_MAX);
  assert.equal(AR.GRUPOS_MAX, CL.CLUSTERS_MAX);
  assert.match(VENTANA_HTML, new RegExp('<input type="text" id="cpr-ar-nombre" maxlength="' + AR.NOMBRE_MAX + '"'));
  assert.match(trozo(PANEL, '<div class="ab-modal-overlay" id="cpr-cl-modal">', '<!-- ══'), new RegExp('<input type="text" id="cpr-cl-nombre" maxlength="' + CL.NOMBRE_MAX + '"'));
  // Y en el mapa, el renglón del grupo junta a los dos, cada uno de su familia.
  const p = pintado([fila('A', DAM, 10, 100), fila('B', DUR, 10, 50)], { articulos: [GRUPOS()[0]] });
  assert.deepEqual(p.CPR.nodos[0].hijos.map((n) => n.fam + ' · ' + n.label), ['DAMASCO · 10 KG CAJA', 'DURAZNO · PRIMOR 10 KG']);
});

// ── LA VENTANA ───────────────────────────────────────────────────────────────────────

test('«se arman con ⭐ Artículos de interés, al lado de 🧩 Clusters: se crea un grupo, se le ponen y se le sacan productos tildándolos; cada cambio se guarda en el momento»', async () => {
  dice('<li>Se arman con <b>⭐ Artículos de interés</b>, arriba a la derecha, al lado de «🧩 Clusters»: se crea un grupo con su nombre, y se le ponen y se le sacan productos tildándolos en la lista. Cada cambio se guarda en el momento: no hay un botón Guardar.</li>');
  // El botón, arriba a la derecha de la pantalla, justo después del de clusters.
  const cabeza = trozo(PANEL, '<div class="sec sg-mod" id="sec-sg-precios">', '<style>');
  assert.match(cabeza, /<button class="btn bo bs" onclick="cprClAbrir\(\)"[^>]*>🧩 Clusters<\/button>\s*<button class="btn bo bs" onclick="cprArAbrir\(\)"[^>]*>⭐ Artículos de interés<\/button>/);
  // Abre en blanco: lo que quedó escrito la vez anterior no sigue ahí.
  const srv = servidor(CARGA());
  const p = await ventana(srv);
  assert.equal(p.el('cpr-art-modal').classList.contains('on'), true);
  assert.equal(p.el('cpr-ar-nombre').value, '');
  assert.equal(p.el('cpr-ar-buscar').value, '');
  assert.match(p.el('cpr-ar-lista').innerHTML, /Todavía no hay ninguno\. Escribí un nombre acá abajo y apretá «Crear»\./);
  // Sin nombre no se crea nada.
  p.cprArCrear();
  assert.equal(p.pedidos.length, 1, 'sólo la lectura de cuando se abrió');
  assert.match(p.el('cpr-ar-msg').innerHTML, /Poné un nombre para el grupo/);
  // Se crea con su nombre, y queda elegido para tildarle productos.
  p.el('cpr-ar-nombre').value = '  Carozos ';
  clic(p, /onkeydown="([^"]*)"/.exec(trozo(VENTANA_HTML, '<input type="text" id="cpr-ar-nombre"', '>'))[1]);   // Enter
  assert.deepEqual(p.pedidos.at(-1), { url: '/api/sg/precios/analisis/articulos', method: 'POST', body: { nombre: 'Carozos' } });
  await tic();
  const [g] = srv.grupos();
  assert.equal(g.nombre, 'Carozos');
  assert.equal(p.CPRAR.sel, g.id);
  assert.equal(p.el('cpr-ar-msg').textContent, '✓ Se creó «Carozos». Ahora tildá sus productos.');
  assert.equal(p.el('cpr-ar-nombre').value, '');
  assert.equal(p.foco.at(-1), 'cpr-ar-buscar', 'queda listo para buscar sus productos');
  // Tildar: se guarda en el momento (el pedido sale con el tilde, sin esperar a nada más).
  tildar(p, DAM);
  assert.deepEqual(p.pedidos.at(-1), { url: '/api/sg/precios/analisis/articulos/' + g.id + '/poner', method: 'POST', body: P(DAM) });
  await tic();
  assert.deepEqual(srv.grupos()[0].productos, [P(DAM)], 'quedó guardado');
  assert.equal(p.el('cpr-ar-msg').textContent, '✓ Se puso DAMASCO · 10 KG CAJA en «Carozos».');
  assert.equal(lista(p).find((x) => x.familia === 'DAMASCO' && x.producto === '10 KG CAJA').checked, true);
  assert.match(p.el('cpr-ar-cab').innerHTML, /<div class="cpr-ar-lbl">Sus productos \(1\)<\/div>/);
  tildar(p, DUR);
  await tic();
  assert.deepEqual(srv.grupos()[0].productos, [P(DAM), P(DUR)]);
  // Destildar: se saca, también en el momento.
  tildar(p, DAM);
  assert.deepEqual(p.pedidos.at(-1), { url: '/api/sg/precios/analisis/articulos/' + g.id + '/sacar', method: 'POST', body: P(DAM) });
  await tic();
  assert.deepEqual(srv.grupos()[0].productos, [P(DUR)]);
  assert.equal(p.el('cpr-ar-msg').textContent, '✓ Se sacó DAMASCO · 10 KG CAJA de «Carozos».');
  assert.equal(lista(p).find((x) => x.familia === 'DAMASCO' && x.producto === '10 KG CAJA').checked, false);
  // La × de un producto de arriba también lo saca.
  const x = /<button data-f="([^"]*)" data-p="([^"]*)" onclick="([^"]*)" title="Sacarlo del grupo">×<\/button>/.exec(p.el('cpr-ar-cab').innerHTML);
  assert.deepEqual([desH(x[1]), desH(x[2])], DUR);
  clic(p, x[3], { getAttribute: (k) => (k === 'data-f' ? DUR[0] : DUR[1]) });
  await tic();
  assert.deepEqual(srv.grupos()[0].productos, []);
  // No hay un botón Guardar: ni en la ventana ni en lo que se dibuja adentro.
  const todo = VENTANA_HTML + p.el('cpr-ar-lista').innerHTML + p.el('cpr-ar-cab').innerHTML + p.el('cpr-ar-prods').innerHTML;
  assert.ok(!/<button[^>]*>[^<]*Guardar/i.test(todo), 'ningún botón Guardar');
  assert.match(VENTANA_HTML, /<b>Cada cambio se guarda en el momento\.<\/b>/);
});

test('«en la lista están todos los productos con remitos, los que más se mueven primero, con su familia y sus bultos; se filtra mientras se escribe»', async () => {
  dice('<li>En la lista están todos los productos con remitos en lo cargado, los que más se mueven primero, cada uno con su familia y sus bultos. Se filtra mientras se escribe parte de la familia o del nombre.</li>');
  const srv = servidor(CARGA().concat([fila('B', MEL, 1200, 30)]));
  AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] });
  const p = await ventana(srv);
  // Todos los productos con remitos (también los que no están en ningún grupo), de más a menos bultos.
  const prods = srv.api('/api/sg/precios/analisis/articulos').data.productos;
  assert.deepEqual(prods.map((x) => x.bultos), [1203, 40, 35, 12, 2, 1]);
  const l = lista(p);
  assert.deepEqual(l.map((x) => [x.familia, x.producto]), prods.map((x) => [x.familia, x.producto]));
  assert.deepEqual(l.map((x) => x.bultos), ['1.203 b.', '40 b.', '35 b.', '12 b.', '2 b.', '1 b.']);
  // Cada uno con su familia adelante.
  assert.match(l[1].html, /<span class="cpr-ar-n"><span class="cpr-ar-fam">DURAZNO · <\/span>PRIMOR 10 KG<\/span>/);
  // Se filtra mientras se escribe: por palabras sueltas, en la familia y en el nombre.
  assert.match(trozo(VENTANA_HTML, '<input type="text" id="cpr-ar-buscar"', '>'), / oninput="cprArProductos\(\)"/);
  const busco = (txt) => { p.el('cpr-ar-buscar').value = txt; p.cprArProductos(); return lista(p).map((x) => x.familia + ' · ' + x.producto); };
  assert.deepEqual(busco('caja dam'), ['DAMASCO · 10 KG CAJA']);
  assert.deepEqual(busco('durazno'), ['DURAZNO · PRIMOR 10 KG']);
  assert.deepEqual(busco('10 kg'), ['MELON · ROCIO DE MIEL 10 KG', 'DURAZNO · PRIMOR 10 KG', 'DAMASCO · 10 KG CAJA']);
  // Sin acentos, y con la ñ intacta (sgNorm, el de todos los buscadores).
  assert.deepEqual(busco('limon'), ['LIMÓN · EUREKA 18 KG']);
  assert.deepEqual(busco('Limón EUREKA'), ['LIMÓN · EUREKA 18 KG'], 'lo escrito con acento y mayúsculas, también');
  assert.deepEqual(busco('piña'), ['ANANA · PIÑA AMERICANA 6 U']);
  assert.deepEqual(busco('pina'), []);
  assert.equal(p.el('cpr-ar-prods').innerHTML, '<div class="cpr-ar-nota" style="padding:10px">Ningún producto tiene «pina» en la familia ni en el nombre.</div>');
  assert.match(fuente('function cprArProductos('), /sgNorm\(escrito\)/);
  assert.equal(busco('').length, 6, 'sin nada escrito, todos');
  // Con muchos se ven los 150 que más se mueven, y los demás aparecen escribiendo: están todos.
  const muchos = (n) => servidor(Array.from({ length: n }, (_, i) => fila('A', ['FAMILIA', 'PRODUCTO ' + String(i + 1).padStart(3, '0')], 1000 - i, 10)));
  for (const [n, nota] of [[151, 'Hay 1 más: escribí parte del nombre para encontrarlo.'], [153, 'Hay 3 más: escribí parte del nombre para encontrarlos.']]) {
    const s = muchos(n);
    AR.crearArticulo(s.db, { nombre: 'Uno' });
    const v = await ventana(s);
    v.el('cpr-ar-buscar').value = '';
    v.cprArProductos();
    assert.equal(lista(v).length, 150);
    assert.ok(v.el('cpr-ar-prods').innerHTML.endsWith('<div class="cpr-ar-nota" style="padding:8px 10px">' + nota + '</div>'), n);
    v.el('cpr-ar-buscar').value = 'producto ' + n;
    v.cprArProductos();
    assert.deepEqual(lista(v).map((x) => x.producto), ['PRODUCTO ' + n], 'el último también está');
  }
});

test('«quedan guardados para todos; armarlos pide poder operar el comparador; el que sólo puede mirar los ve, pero no los cambia»', async () => {
  dice('<li>Quedan guardados <b>para todos</b>: los arma uno y los ven todos los que usan el comparador. Armarlos pide poder operar el comparador; el que sólo puede mirar los ve, pero no los cambia.</li>');
  // Los arma uno (el usuario 7) y la lectura, que no pregunta quién es, se los da a cualquiera.
  const srv = servidor(CARGA(), { usuario: { id: 7 } });
  srv.api('/api/sg/precios/analisis/articulos', 'POST', { nombre: 'Carozos', productos: [P(DAM), P(DUR)] });
  assert.equal(srv.db.prepare('SELECT creado_por FROM sg_precios_articulos').get().creado_por, 7);
  assert.equal(CONS.atenderArticulos.length, 1, 'leerlos no recibe el usuario');
  assert.deepEqual(srv.grupos().map((g) => g.nombre), ['Carozos']);
  // El servidor: mirarlos pide «ver»; armarlos, «operar» (exigirNivel de verdad).
  const { exigirNivel } = await permisosReales([{ usuario_id: 10, modulo: 'sg-precios', nivel: 'ver' }, { usuario_id: 20, modulo: 'sg-precios', nivel: 'operar' }]);
  const pasa = (metodo, url, uid) => {
    let paso = false;
    const res = { status() { return this; }, json() { return this; } };
    exigirNivel({ method: metodo, originalUrl: url, url, cookies: { lnb_user: JSON.stringify({ id: uid, rol: 'usuario' }) } }, res, () => { paso = true; });
    return paso;
  };
  const A0 = '/api/sg/precios/analisis/articulos';
  assert.equal(pasa('GET', A0, 10), true, 'el que sólo mira, los ve');
  for (const [m, u] of [['POST', A0], ['PUT', A0 + '/1'], ['POST', A0 + '/1/poner'], ['POST', A0 + '/1/sacar'], ['POST', A0 + '/1/descartar']]) {
    assert.equal(pasa(m, u, 10), false, 'el que sólo mira no cambia: ' + m + ' ' + u);
    assert.equal(pasa(m, u, 20), true, 'el que opera, sí: ' + m + ' ' + u);
  }
  // La ventana del que sólo mira: lo dice, y no ofrece nada que cambie.
  assert.match(VENTANA_HTML, /<div class="cpr-an-aviso" id="cpr-ar-solo" style="display:none">Podés mirarlos, pero no cambiarlos: armar grupos pide poder operar el comparador\.<\/div>/);
  const v = await ventana(srv, { puede: false });
  assert.equal(v.el('cpr-ar-solo').style.display, '');
  assert.equal(v.el('cpr-ar-nuevo').style.display, 'none', 'sin «Crear»');
  assert.equal(v.el('cpr-ar-cab').innerHTML.includes('<input'), false, 'sin cambiarle el nombre');
  assert.equal(v.el('cpr-ar-cab').innerHTML.includes('Borrar'), false);
  assert.equal(v.el('cpr-ar-cab').innerHTML.includes('<button'), false, 'sin la × de sus productos');
  assert.match(v.el('cpr-ar-cab').innerHTML, /<b [^>]*>Carozos<\/b>/);
  assert.match(v.el('cpr-ar-cab').innerHTML, /Todos los productos, y en qué grupos está cada uno/);
  const l = lista(v);
  assert.equal(l.length, 6);
  assert.ok(l.every((x) => x.disabled && !x.onchange), 'las casillas no se tocan');
  assert.deepEqual(l.filter((x) => x.checked).map((x) => x.familia), ['DURAZNO', 'DAMASCO'], 'pero se ve qué tiene');
  // El que opera: todo eso está.
  const o = await ventana(srv);
  assert.equal(o.el('cpr-ar-solo').style.display, 'none');
  assert.equal(o.el('cpr-ar-nuevo').style.display, '');
  assert.ok(lista(o).every((x) => !x.disabled && x.onchange));
});

test('«un producto puede estar en varios grupos; en la ventana, al lado de cada producto se ve en cuáles está»', async () => {
  dice('<li>Un producto puede estar en <b>varios grupos</b>. En la ventana, al lado de cada producto se ve en cuáles está.</li>');
  const srv = servidor(CARGA());
  const c = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] }).articulo.id;
  const m = AR.crearArticulo(srv.db, { nombre: 'Lo de la mesa', productos: [P(UVA)] }).articulo.id;
  // El damasco también va a «Lo de la mesa», sin salir de «Carozos».
  const p = await ventana(srv, { id: m });
  assert.equal(p.CPRAR.sel, m);
  tildar(p, DAM);
  await tic();
  assert.deepEqual(srv.grupos().map((g) => g.productos.some((x) => x.producto === DAM[1])), [true, true]);
  // Al lado de cada producto, sus grupos; el que se está armando, marcado.
  const de = (f, pr) => lista(p).find((x) => x.familia === f && x.producto === pr).tags;
  assert.deepEqual(de(...DAM), ['Carozos', '*Lo de la mesa']);
  assert.deepEqual(de(...DUR), ['Carozos']);
  assert.deepEqual(de(...UVA), ['*Lo de la mesa']);
  assert.deepEqual(de(...MEL), [], 'el que no está en ninguno, sin nada');
  p.cprArVer(c);
  assert.deepEqual(lista(p).find((x) => x.producto === DAM[1]).tags, ['*Carozos', 'Lo de la mesa']);
  // En un teléfono, los grupos bajan a un renglón propio: no se esconden.
  assert.ok(!/\.cpr-ar-tags\{[^}]*display:none/.test(VENTANA_HTML));
  assert.match(VENTANA_HTML, /@media\(max-width:480px\)\{[^@]*#cpr-art-modal \.cpr-ar-tags\{order:3;flex:1 1 100%;/);
});

test('«un grupo se borra con 🗑️ Borrar grupo, y antes pregunta; los productos no se tocan: sólo se deshace el grupo»', async () => {
  dice('<li>Un grupo se borra con <b>🗑️ Borrar grupo</b>, y antes pregunta. Los productos no se tocan: sólo se deshace el grupo.</li>');
  const srv = servidor(CARGA());
  const c = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] }).articulo.id;
  const m = AR.crearArticulo(srv.db, { nombre: 'Lo de la mesa', productos: [P(DAM), P(UVA)] }).articulo.id;
  const remitos = () => srv.db.prepare('SELECT COUNT(*) AS n, SUM(cantidad) AS q FROM sg_precios_remitos').get();
  const antes = { remitos: remitos(), productos: srv.api('/api/sg/precios/analisis/articulos').data.productos };
  let responde = false;
  const p = await ventana(srv, { id: c, confirma: () => responde });
  const b = /<button class="btn bo bs" style="[^"]*" onclick="([^"]*)">🗑️ Borrar grupo<\/button>/.exec(p.el('cpr-ar-cab').innerHTML);
  assert.ok(b, 'el botón está en la cabecera del grupo');
  // Pregunta; si se dice que no, no pasa nada.
  clic(p, b[1]);
  assert.deepEqual(p.llamadas.filter((x) => x[0] === 'confirm'), [['confirm', '¿Borrar el grupo «Carozos»?\nLos productos no se tocan: sólo se deshace el grupo.']]);
  assert.equal(p.pedidos.length, 1, 'sólo la lectura de cuando se abrió');
  assert.equal(srv.grupos().length, 2);
  // Si se dice que sí, se borra.
  responde = true;
  clic(p, b[1]);
  assert.deepEqual(p.pedidos.at(-1), { url: '/api/sg/precios/analisis/articulos/' + c + '/descartar', method: 'POST', body: null });
  await tic();
  assert.deepEqual(srv.grupos().map((g) => g.id), [m]);
  assert.equal(p.el('cpr-ar-msg').textContent, '✓ Se borró «Carozos».');
  assert.equal(p.CPRAR.sel, m, 'queda a la vista el que sigue');
  // Los productos, como estaban: los remitos, la lista para armar, y el otro grupo que también tenía el damasco.
  assert.deepEqual(remitos(), antes.remitos);
  assert.deepEqual(srv.api('/api/sg/precios/analisis/articulos').data.productos, antes.productos);
  assert.deepEqual(srv.grupos()[0].productos, [P(DAM), P(UVA)]);
});

// ── EL MAPA ─────────────────────────────────────────────────────────────────────────

test('«con Filas: Artículos de interés cada renglón de arriba es un grupo; adentro sus productos, con su familia adelante, y las semanas y los días; se acuerda»', async () => {
  dice('<li>En el <b>Mapa de precios</b>, con <b>Filas: Artículos de interés</b> cada renglón de arriba es un grupo, en vez de una familia. Adentro van sus productos, cada uno con su familia adelante, y después las semanas y los días, como siempre. La pantalla se acuerda de lo último que elegiste.</li>');
  assert.match(PANEL, /<label[^>]*>Filas<\/label><div class="cpr-seg" id="cpr-filas"><button data-f="familias" class="on" onclick="cprFilas\('familias'\)">Familias<\/button><button data-f="articulos" onclick="cprFilas\('articulos'\)"[^>]*>⭐ Artículos de interés<\/button><\/div>/);
  const datos = [fila('A', DAM, 10, 100), fila('A', DAM, 10, 100, { fecha: '2026-11-04' }), fila('B', DUR, 10, 50, { fecha: '2026-11-10' })];
  // Se elige con el botón, y se guarda.
  const p = panel([...MAPA_FNS, 'cprFilas', 'cprFilasBotones'], { CPR: mapa({ datos, filas: 'familias', nivel: 3 }),
    stubs: { ...MAPA_STUBS_FILAS, cprArReleer: () => Promise.resolve(null) } });
  clic(p, p.botones['#cpr-filas button'][1].getAttribute('onclick'));
  assert.equal(p.CPR.filas, 'articulos');
  assert.equal(p.guardado.cpr_filas, 'articulos');
  assert.deepEqual(p.botones['#cpr-filas button'].map((b) => b.classList.contains('on')), [false, true]);
  // Cada renglón de arriba es un grupo (en el orden de los grupos), con su ⭐; adentro, sus productos con la
  // familia adelante; después las semanas y los días.
  assert.deepEqual(renglones(p).map((r) => [r.nivel, r.texto]), [
    [0, '⭐ Carozos'], [1, 'DAMASCO · 10 KG CAJA'], [2, 'Semana del 2/11 al 8/11'], [3, '3/11'], [3, '4/11'],
    [1, 'DURAZNO · PRIMOR 10 KG'], [2, 'Semana del 9/11 al 15/11'], [3, '10/11'],
    [0, '⭐ Lo de la mesa'], [1, 'DAMASCO · 10 KG CAJA'], [2, 'Semana del 2/11 al 8/11'], [3, '3/11'], [3, '4/11']]);
  assert.match(renglones(p)[1].html, /<span class="cpr-fam">DAMASCO · <\/span>10 KG CAJA<\/td>/);
  assert.match(PANEL, /#sec-sg-precios \.cpr-tbl td\.cpr-n \.cpr-fam\{/);
  // Los remitos de un precio dicen de qué grupo, familia y producto son.
  const i = p.CPR.nodos.indexOf(nodo(p, 1, 'DAMASCO · 10 KG CAJA'));
  p.cprDet(i, p.CPR.cols.indexOf('A'));
  assert.equal(p.el('cpr-det-tit').textContent, 'Cliente A · ⭐ Carozos · DAMASCO · 10 KG CAJA');
  // Y vuelve a las familias.
  clic(p, p.botones['#cpr-filas button'][0].getAttribute('onclick'));
  assert.equal(p.guardado.cpr_filas, 'familias');
  assert.deepEqual(renglones(p).filter((r) => r.nivel === 0).map((r) => r.texto), ['DAMASCO', 'DURAZNO']);
  // Si los grupos todavía no se leyeron, se leen (del servidor) antes de pintar.
  const srv = servidor(datos);
  AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] });
  const q = panel([...MAPA_FNS, 'cprFilas', 'cprFilasBotones', 'cprArCargar', 'cprArGuardarLista', 'cprArReleer', 'cprAnArtSel'], {
    CPR: mapa({ datos, articulos: [], arLeido: false }), api: srv.api, stubs: MAPA_STUBS_FILAS });
  q.cprFilas('articulos');
  assert.equal(q.el('cpr-mapa').innerHTML, '<div class="cpr-vacio">Cargando…</div>');
  await tic();
  assert.deepEqual(renglones(q).filter((r) => r.nivel === 0).map((r) => r.texto), ['⭐ Carozos']);
  // La pantalla se acuerda: al volver a entrar, lo guardado.
  const ini = fuente('function cprInit(){');
  assert.match(ini, /CPR\.filas = localStorage\.getItem\('cpr_filas'\) === 'articulos' \? 'articulos' : 'familias';/);
  assert.match(ini, /CPR\.grupo = localStorage\.getItem\('cpr_grupo'\) \|\| '';/);
  const r = await entrar(srv, { cpr_filas: 'articulos', cpr_grupo: String(srv.grupos()[0].id) });
  assert.equal(r.CPR.filas, 'articulos');
  assert.equal(r.CPR.grupo, String(srv.grupos()[0].id));
  assert.equal(r.el('cpr-grupo').value, String(srv.grupos()[0].id));
  assert.deepEqual(toasts(r), []);
});

// Entrar a la pantalla (cprInit) con lo que quedó guardado en el navegador.
async function entrar(srv, guardado) {
  const e = estado();
  const p = panel(['cprInit', 'cprArCargar', 'cprArGuardarLista', 'cprArValidar', 'cprArPorId', 'cprFilasBotones', 'cprArSelGrupo'], {
    CPR: e.CPR, CPRA: e.CPRA, guardado,
    api: (url, m, b) => (url === '/api/sg/precios' ? { ok: true, data: { clientes: [], seguidos: [], ocultos: [], periodo: {} } } : srv.api(url, m, b)),
    stubs: { cprUnidadBotones() {}, cprClCargar: () => Promise.resolve({ ok: true }), cprBaseVieja: () => false, cprDentroValido() {},
      cprAviso() {}, cprChips() {}, cprCargarDatos() {}, cprVistaInicial() {} } });
  p.cprInit();
  await tic();
  return p;
}

test('«en vez de Familia se elige el Grupo: todos o uno solo; Abrir hasta abre hasta grupo, producto, semana o día»', () => {
  dice('<li>En vez de <b>Familia</b> se elige el <b>Grupo</b>: todos o uno solo. Y <b>Abrir hasta</b> abre hasta grupo, producto, semana o día.</li>');
  assert.match(PANEL, /<div class="cpr-solo-mapa" id="cpr-f-grupo" style="display:none;[^"]*"><label>Grupo<\/label><select id="cpr-grupo"[^>]* onchange="cprGrupo\(this\.value\)">/);
  assert.match(PANEL, /<div class="cpr-solo-mapa" id="cpr-f-familia"><label>Familia<\/label><select id="cpr-familia"/);
  const datos = [fila('A', DAM, 10, 100), fila('A', DAM, 10, 100, { fecha: '2026-11-04' }), fila('B', DUR, 10, 50, { fecha: '2026-11-10' })];
  const grupos = GRUPOS().concat([{ id: 3, nombre: 'Uno solo', orden: 3, productos: [P(UVA)] }]);
  const p = panel([...MAPA_FNS, 'cprFilasBotones', 'cprGrupo'], { CPR: mapa({ datos, articulos: grupos }), stubs: MAPA_STUBS });
  p.cprFilasBotones();
  // En vez de Familia, el Grupo; y «Abrir hasta» dice Grupo.
  assert.equal(p.el('cpr-f-familia').style.display, 'none');
  assert.equal(p.el('cpr-f-grupo').style.display, '');
  assert.deepEqual(p.botones['#cpr-nivel button'].map((b) => b.textContent), ['Grupo', 'Producto', 'Semana', 'Día']);
  assert.equal(p.el('cpr-grupo').innerHTML, '<option value="">Todos los grupos (3)</option><option value="1">Carozos — 2 productos</option>'
    + '<option value="2">Lo de la mesa — 2 productos</option><option value="3">Uno solo — 1 producto</option>');
  // Uno solo: se ve ése, y se guarda.
  p.cprGrupo('2');
  assert.equal(p.guardado.cpr_grupo, '2');
  assert.deepEqual(renglones(p).filter((r) => r.nivel === 0).map((r) => r.texto), ['⭐ Lo de la mesa']);
  assert.ok(p.el('cpr-ley').innerHTML.startsWith('<span>Se ven sólo los productos de «Lo de la mesa»</span>'));
  // Todos.
  p.cprGrupo('');
  assert.equal(p.guardado.cpr_grupo, '');
  assert.deepEqual(renglones(p).filter((r) => r.nivel === 0).map((r) => r.texto), ['⭐ Carozos', '⭐ Lo de la mesa']);
  // «Abrir hasta»: hasta el grupo, el producto, la semana o el día.
  const cuantos = (n) => { p.CPR.nivel = n; p.CPR.abiertos = {}; p.cprPintar(); return renglones(p).map((r) => r.nivel); };
  assert.deepEqual(cuantos(0), [0, 0]);
  assert.deepEqual(cuantos(1), [0, 1, 1, 0, 1]);
  assert.deepEqual(cuantos(2), [0, 1, 2, 1, 2, 0, 1, 2]);
  assert.deepEqual(cuantos(3), [0, 1, 2, 3, 3, 1, 2, 3, 0, 1, 2, 3, 3]);
  assert.match(PANEL, /<button data-n="0" onclick="cprNivel\(0\)">Familia<\/button><button data-n="1" onclick="cprNivel\(1\)">Producto<\/button><button data-n="2" onclick="cprNivel\(2\)">Semana<\/button><button data-n="3" onclick="cprNivel\(3\)">Día<\/button>/);
  // Por familias, todo vuelve.
  p.CPR.filas = 'familias';
  p.cprFilasBotones();
  assert.equal(p.el('cpr-f-familia').style.display, '');
  assert.equal(p.el('cpr-f-grupo').style.display, 'none');
  assert.equal(p.botones['#cpr-nivel button'][0].textContent, 'Familia');
});

test('«un producto que está en dos grupos va en los dos; las fichas de arriba y el volumen de cada columna lo cuentan una sola vez»', () => {
  dice('<li>Un producto que está en dos grupos va <b>en los dos</b>. Las fichas de arriba y el volumen de cada columna lo cuentan una sola vez.</li>');
  // A lleva 10 de damasco (que está en los dos grupos); B, 15 de durazno. Contando el damasco dos veces, A
  // tendría 20 y quedaría primero; contado una vez, B va primero.
  const p = pintado([fila('A', DAM, 10, 100), fila('B', DUR, 15, 50)]);
  const dam = p.CPR.nodos.filter((n) => n.nivel === 1 && n.label === DAM[1]);
  assert.deepEqual(dam.map((n) => n.key.split('|')[1]), ['1', '2'], 'en los dos grupos');
  assert.equal(dam[0].tot.rows[0], dam[1].tot.rows[0], 'con el mismo renglón de remito');
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Remitos<\/small><b>2<\/b>/);
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>25<\/b><small>2 grupos<\/small>/);
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Cobrado \(con precio\)<\/small><b>\$ 1\.750<\/b>/);
  assert.deepEqual(p.CPR.cols, ['B', 'A'], 'el volumen de cada columna, una vez');
  assert.match(p.el('cpr-mapa').innerHTML, /<th title="Cliente A · 10 bultos en lo que se está mirando">Cliente A<div[^>]*>10 b\.<\/div><\/th>/);
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>1 producto está en más de un grupo: va en todos, y en las fichas de arriba cuenta una vez</span>'));
  // Dos productos en dos grupos: en plural.
  const dos = [{ id: 1, nombre: 'Uno', productos: [P(DAM), P(DUR)] }, { id: 2, nombre: 'Dos', productos: [P(DAM), P(DUR)] }];
  const q = pintado([fila('A', DAM, 10, 100), fila('B', DUR, 15, 50)], { articulos: dos });
  assert.ok(q.el('cpr-ley').innerHTML.includes('<span>2 productos están en más de un grupo: van en todos, y en las fichas de arriba cuentan una vez</span>'));
  assert.match(q.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>25<\/b>/);
});

test('«los productos que no están en ningún grupo no se ven: arriba del mapa dice cuántos con remitos quedaron afuera»', async () => {
  dice('<li>Los productos que no están en ningún grupo <b>no se ven</b>: arriba del mapa dice cuántos con remitos quedaron afuera.</li>');
  const base = [fila('A', DAM, 10, 100), fila('B', DUR, 10, 50)];
  // Melón y sandía no están en ningún grupo: no se ven y no suman.
  const p = pintado(base.concat([fila('A', MEL, 50, 30), fila('B', SAN, 7, 20)]));
  assert.ok(!/MELON|SANDIA/.test(p.el('cpr-mapa').innerHTML));
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>20<\/b>/);
  const ley = p.el('cpr-ley').innerHTML;
  assert.ok(ley.startsWith('<span>2 productos con remitos en lo que se mira no están en ningún grupo: no se ven</span>'), ley);
  // Uno solo: en singular. Una sandía de un cliente que no se mira no tiene remitos en lo que se mira.
  const q = pintado(base.concat([fila('A', MEL, 50, 30), fila('C', SAN, 7, 20)]));
  assert.ok(q.el('cpr-ley').innerHTML.startsWith('<span>1 producto con remitos en lo que se mira no está en ningún grupo: no se ve</span>'));
  // Ninguno afuera.
  const r = pintado(base);
  assert.ok(r.el('cpr-ley').innerHTML.startsWith('<span>Todos los productos con remitos en lo que se mira están en algún grupo</span>'));
  // La leyenda va arriba del mapa.
  assert.ok(PANEL.indexOf('id="cpr-ley"') < PANEL.indexOf('id="cpr-mapa"'));
  // Un grupo sin remitos en lo que se mira, y uno todavía vacío, también se dicen.
  const g = GRUPOS().concat([{ id: 3, nombre: 'Nuevo', productos: [] }]);
  const s = pintado([fila('A', DUR, 10, 50)], { articulos: g });
  assert.ok(s.el('cpr-ley').innerHTML.includes('<span>Sin remitos en lo que se mira: «Lo de la mesa»</span><span>Todavía sin productos: «Nuevo»</span>'));
  // La ventana también lo dice, debajo de los grupos: cuántos con remitos no están en ninguno.
  const srv = servidor(CARGA());
  const c = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] }).articulo.id;
  const nota = async () => /<div class="cpr-ar-nota">([^<]*)<\/div>$/.exec((await ventana(srv)).el('cpr-ar-lista').innerHTML)[1];
  assert.equal(await nota(), 'En ningún grupo: 4 productos con remitos. Con «Filas: Artículos de interés» no se ven.');
  for (const x of [UVA, MEL, PIN]) AR.ponerProducto(srv.db, c, ...x);
  assert.equal(await nota(), 'En ningún grupo: 1 producto con remitos. Con «Filas: Artículos de interés» no se ve.');
  AR.ponerProducto(srv.db, c, ...LIM);
  assert.equal(await nota(), 'Todos los productos con remitos están en algún grupo.');
});

test('«en el renglón de un grupo, el color, el ▲ / ▼ y la ★ comparan por canasta, como en el de una familia: producto por producto»', () => {
  dice('<li>En el renglón de un grupo, el color, el ▲ / ▼ y la ★ comparan <b>por canasta</b>, como en el de una familia: producto por producto.</li>');
  // Damasco: A 10 a 120, B 10 a 100 (promedio 110). Durazno: A 10 a 50, B 30 a 60 (promedio 57,5).
  // Por canasta: A cobró 1.700 por lo que al promedio serían 1.100 + 575 = 1.675 → +1,5%; B, 2.800 contra
  // 1.100 + 1.725 = 2.825 → −0,9%. Por precio promedio A (85) parecería pagar 13% más que el renglón (75).
  const datos = [fila('A', DAM, 10, 120), fila('B', DAM, 10, 100), fila('A', DUR, 10, 50), fila('B', DUR, 30, 60)];
  const p = pintado(datos, { articulos: [GRUPOS()[0]] });
  const g = renglones(p)[0];
  assert.equal(g.texto, '⭐ Carozos');
  assert.deepEqual(p.CPR.cols, ['B', 'A']);
  const [cB, cA] = casilleros(g);
  const iA = 1700 / 1675 - 1, iB = 2800 / 2825 - 1;
  assert.ok(cA.startsWith(' cpr-max" style="background:' + p.cprColor(iA) + '"'), 'la ★ y el color de A: ' + cA.slice(0, 80));
  assert.ok(cB.startsWith('" style="background:' + p.cprColor(iB) + '"'), cB.slice(0, 80));
  assert.match(cA, /<div class="cpr-b">▲1% · 20 b\.<\/div>/);
  assert.match(cB, /<div class="cpr-b">▼1% · 40 b\.<\/div>/);
  assert.ok(cA.includes('+1,5% contra el promedio por los mismos productos · comparado en sus 2 productos'));
  assert.ok(cB.includes('-0,9% contra el promedio por los mismos productos · comparado en sus 2 productos'));
  assert.ok(!g.html.includes('▲13%'), 'no compara el precio promedio');
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>En el grupo, el % compara producto por producto: la misma canasta</span>'));
  // Como en el de una familia: con los dos productos en una misma familia, el renglón de la familia da lo mismo.
  const DAMB = ['DAMASCO', 'PRIMOR 10 KG'];
  const mismo = datos.map((r) => (r.familia === DUR[0] ? { ...r, familia: DAMB[0], producto: DAMB[1] } : r));
  const enGrupo = pintado(mismo, { articulos: [{ id: 1, nombre: 'Carozos', productos: [P(DAM), P(DAMB)] }] });
  const enFamilia = pintado(mismo, { filas: 'familias' });
  assert.equal(renglones(enFamilia)[0].texto, 'DAMASCO');
  const sinNombre = (r) => casilleros(r).map((t) => t.replace(/ title="[^"]*"/, ''));
  assert.deepEqual(sinNombre(renglones(enGrupo)[0]), sinNombre(renglones(enFamilia)[0]));
  assert.match(fuente('function cprFila('), /var can = n\.nivel === 0 \? cprCanasta\(n, CPR\.cols\) : null;/);
});

test('«el 🙈 de un producto lo esconde en todos sus grupos, y también al mirar por familias; el renglón de un grupo no tiene 🙈»', () => {
  dice('<li>El <b>🙈</b> de un producto lo esconde en todos sus grupos, y también al mirar por familias. El renglón de un grupo no tiene 🙈: para no verlo, elegí otro grupo arriba.</li>');
  const datos = [fila('A', DAM, 10, 100), fila('B', DAM, 10, 90), fila('A', DUR, 5, 50), fila('B', UVA, 5, 200), fila('A', DAM2, 5, 80)];
  const p = pintado(datos);
  const rs = renglones(p);
  // El renglón de un grupo, sin 🙈; el de un producto, con el suyo.
  assert.ok(rs.filter((r) => r.nivel === 0).every((r) => !r.html.includes('cpr-esc')));
  const dam = rs.find((r) => r.nivel === 1 && r.texto === 'DAMASCO · 10 KG CAJA');
  const b = /<button class="cpr-esc" onclick="([^"]*)" title="([^"]*)">🙈<\/button>/.exec(dam.html);
  assert.equal(b[2], 'Esconder este producto del mapa, en todos sus grupos');
  // Esconder el renglón de un grupo no hace nada (por si alguien lo llama igual).
  p.cprEsconder(0);
  assert.deepEqual(p.CPR.ocultos, {});
  // El 🙈 del damasco de «Carozos»: lo esconde como producto, y desaparece de los dos grupos.
  clic(p, b[1]);
  assert.deepEqual(p.CPR.ocultos, { 'f|DAMASCO|10 KG CAJA': 1 });
  assert.ok(p.llamadas.some((x) => x[0] === 'cprOcultosGuardar'), 'y se guarda');
  p.cprPintar();
  assert.deepEqual(renglones(p).map((r) => r.texto), ['⭐ Carozos', 'DURAZNO · PRIMOR 10 KG', '⭐ Lo de la mesa', 'UVA · RED GLOBE 8 KG']);
  assert.match(p.el('cpr-ocultos').innerHTML, /<span>DAMASCO · 10 KG CAJA<\/span>/);
  // Por familias, tampoco está (el otro damasco sí).
  p.CPR.filas = 'familias';
  p.cprPintar();
  const fam = renglones(p);
  assert.ok(fam.some((r) => r.nivel === 0 && r.texto === 'DAMASCO'));
  assert.ok(fam.some((r) => r.nivel === 1 && r.texto === 'LNB 10 CUBETAS'));
  assert.ok(!fam.some((r) => r.texto === '10 KG CAJA'));
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>🙈 esconde una familia o un producto</span>'));
  p.CPR.filas = 'articulos';
  p.cprPintar();
  assert.ok(p.el('cpr-ley').innerHTML.includes('<span>🙈 esconde un producto, en todos sus grupos</span>'));
  // Y al revés: una familia escondida por familias, con el 🙈 de su renglón, tampoco se ve por grupos: ninguno de sus
  // productos, en ningún grupo. (Tercera revisión V1167: si por grupos se miraba sólo el producto escondido, ningún
  // test lo notaba.)
  const q = pintado(datos, { filas: 'familias' });
  const famDam = renglones(q).find((r) => r.nivel === 0 && r.texto === 'DAMASCO');
  clic(q, /<button class="cpr-esc" onclick="([^"]*)"/.exec(famDam.html)[1]);
  assert.deepEqual(q.CPR.ocultos, { 'f|DAMASCO': 1 });
  q.CPR.filas = 'articulos';
  q.cprPintar();
  assert.deepEqual(renglones(q).map((r) => r.texto), ['⭐ Carozos', 'DURAZNO · PRIMOR 10 KG', '⭐ Lo de la mesa', 'UVA · RED GLOBE 8 KG']);
  assert.match(q.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>10<\/b><small>2 grupos<\/small>/);
});

test('«si todavía no hay grupos, la pantalla lo dice y lleva a «⭐ Artículos de interés»»', async () => {
  dice('<li>Si todavía no hay grupos, la pantalla lo dice y lleva a «⭐ Artículos de interés».</li>');
  const datos = [fila('A', DAM, 10, 100)];
  const p = pintado(datos, { articulos: [] });
  const familias = '<button class="btn bo bs" onclick="cprFilas(\'familias\')">Ver por familias</button>';
  assert.equal(p.el('cpr-mapa').innerHTML, '<div class="cpr-vacio"><b>Todavía no hay artículos de interés</b>Un grupo de artículos de interés junta productos con un nombre, por ejemplo «Carozos». '
    + 'Apretá «⭐ Artículos de interés», arriba a la derecha: creá uno con su nombre y tildá sus productos. Un producto puede estar en varios.'
    + '<br><button class="btn bb bs" onclick="cprArAbrir()">⭐ Armar grupos</button> ' + familias + '</div>');
  assert.equal(p.el('cpr-kpis').innerHTML, '');
  clic(p, 'cprArAbrir()');
  assert.deepEqual(p.llamadas.filter((x) => x[0] === 'cprArAbrir'), [['cprArAbrir']]);
  // El que sólo mira: lo dice, sin un botón que no puede usar.
  const v = pintado(datos, { articulos: [] }, { puede: false });
  assert.equal(v.el('cpr-mapa').innerHTML, '<div class="cpr-vacio"><b>Todavía no hay artículos de interés</b>Un grupo de artículos de interés junta productos con un nombre, por ejemplo «Carozos». '
    + 'Los arma quien puede operar el comparador, con «⭐ Artículos de interés». Mientras tanto, mirá por familias.<br>' + familias + '</div>');
  // Un grupo todavía sin productos: lo dice, con el botón que abre ESE grupo.
  const n = pintado(datos, { articulos: [{ id: 3, nombre: 'Nuevo', productos: [] }] });
  assert.equal(n.el('cpr-mapa').innerHTML, '<div class="cpr-vacio"><b>«Nuevo» todavía no tiene productos</b>Se le ponen en «⭐ Artículos de interés»: buscalos y tildalos.<br>'
    + '<button class="btn bb bs" onclick="cprArAbrir(3)">⭐ Artículos de interés</button> ' + familias + '</div>');
  // La ventana se abre en el grupo pedido; sin pedir, en el que se mira.
  const srv = servidor(CARGA());
  const c = AR.crearArticulo(srv.db, { nombre: 'Carozos' }).articulo.id;
  const m = AR.crearArticulo(srv.db, { nombre: 'Lo de la mesa' }).articulo.id;
  assert.equal((await ventana(srv, { id: m })).CPRAR.sel, m);
  assert.equal((await ventana(srv, { vars: { CPR: { filas: 'articulos', grupo: String(m) } } })).CPRAR.sel, m);
  assert.equal((await ventana(srv, { vars: { CPR: { vista: 'an' }, CPRA: { art: String(m) } } })).CPRAR.sel, m);
  assert.equal((await ventana(srv)).CPRAR.sel, c, 'si no, el primero');
  // En el análisis, sin grupos, «Artículos» queda apagado y dice dónde se arman.
  const a = panel(['cprAnArtSel', 'cprArPorId'], { CPR: estado().CPR });
  a.cprAnArtSel();
  assert.equal(a.el('cpr-an-art').disabled, true);
  assert.equal(a.el('cpr-an-art').title, 'Todavía no hay grupos: se arman con «⭐ Artículos de interés»');
});

// ── EL ANÁLISIS ──────────────────────────────────────────────────────────────────────
// Tres clientes, dos semanas, cuatro productos: damasco y durazno en «Carozos»; uva y melón afuera.
const ANALISIS = () => [fila('A', DAM, 10, 120), fila('B', DAM, 10, 100), fila('C', DAM, 5, 110), fila('A', DAM, 8, 125, { fecha: '2026-11-10' }),
  fila('B', DAM, 12, 105, { fecha: '2026-11-11' }), fila('A', DUR, 10, 50), fila('B', DUR, 30, 60), fila('C', DUR, 6, 55, { fecha: '2026-11-12' }),
  fila('B', UVA, 10, 200), fila('C', UVA, 10, 180, { fecha: '2026-11-12' }), fila('A', MEL, 20, 30), fila('C', MEL, 20, 25, { fecha: '2026-11-10' })];

test('«en Artículos se elige un grupo: todas las herramientas, y también la ficha de cada cliente, miran sólo sus productos, como si los demás no existieran»', async () => {
  dice('<li>En el <b>Análisis de clientes</b>, en <b>Artículos</b> se elige un grupo: todas las herramientas, y también la ficha de cada cliente, miran sólo sus productos, como si los demás no existieran.');
  assert.match(PANEL, /<div class="cpr-solo-an" id="cpr-f-art"[^>]*><label[^>]*>Artículos<\/label><select id="cpr-an-art"[^>]* onchange="cprAnArt\(this\.value\)"><option value="">Todos los productos<\/option><\/select><\/div>/);
  // Se elige: todos los productos, o un grupo.
  const e = estado();
  const p = panel(['cprAnArtSel', 'cprAnArt', 'cprArPorId', 'cprAnQuery', ...HELPERS], {
    CPR: Object.assign(e.CPR, { articulos: GRUPOS(), seguidos: ['A'] }), CPRA: Object.assign(e.CPRA, { fam: 'UVA', prod: 'RED GLOBE 8 KG' }),
    stubs: { cprAnPedir() {} } });
  p.cprAnArtSel();
  assert.equal(p.el('cpr-an-art').innerHTML, '<option value="">Todos los productos</option><option value="1">Carozos — 2 productos</option><option value="2">Lo de la mesa — 2 productos</option>');
  p.cprAnArt('1');
  assert.equal(p.CPRA.art, '1');
  assert.deepEqual([p.CPRA.fam, p.CPRA.prod], ['', ''], 'la familia y el producto elegidos pueden no estar en el grupo: se vuelve a todas');
  assert.ok(p.llamadas.some((x) => x[0] === 'cprAnPedir'), 'y se pide de nuevo');
  // Todas las herramientas lo piden, la ficha también.
  for (const h of ['matriz', 'ficha', 'pareto']) assert.match(p.cprAnQuery(h), /&articulo=1(&|$)/, h);
  p.cprAnArt('');
  assert.ok(!p.cprAnQuery('matriz').includes('&articulo='), 'con «Todos los productos», nada');
  // El servidor: cada herramienta, con el grupo, da lo mismo que si sólo existieran los renglones de sus productos.
  const G = { id: 1, nombre: 'Carozos', orden: 1, productos: [P(DAM), P(DUR)] };
  const enG = (r) => G.productos.some((x) => x.familia === r.familia && x.producto === r.producto);
  const copia = (fs) => fs.map((r) => ({ ...r }));
  const sinArt = ({ articulo, articuloNoExiste, ...r }) => r;
  const FIL = ANALISIS();
  assert.equal(CONS.leerPedido({ articulo: '1' }).articulo, '1');
  assert.ok(CAT.HERRAMIENTAS.some((h) => h.id === 'ficha'));
  const distintas = [];
  for (const h of CAT.HERRAMIENTAS) {
    const con = CAT.correrHerramienta(h.id, copia(FIL), { articulo: '1', cliente: 'A' }, { articulos: [G] });
    const solo = CAT.correrHerramienta(h.id, copia(FIL.filter(enG)), { cliente: 'A' });
    assert.deepEqual(con.articulo, { id: 1, nombre: 'Carozos', productos: 2, conRemitos: 2 }, h.id);
    try { assert.deepEqual(sinArt(con), sinArt(solo)); } catch (err) { distintas.push(h.id); }
  }
  assert.deepEqual(distintas, [], 'herramientas que con el grupo no dan lo mismo que sólo con sus renglones');
  // La ficha de un cliente, pedida desde el panel al servidor: con el grupo, sólo sus productos, y lo dice.
  const srv = servidor(FIL);
  const id = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] }).articulo.id;
  const ficha = (art) => {
    const x = estado();
    return panel(['cprFicha', 'cprAnQuery', 'cprNombre', 'cprRestoTxt', 'cprRico', 'cprKpisHtml', 'cprDentroCl', 'cprAnArtSeFue', ...HELPERS], {
      CPR: Object.assign(x.CPR, { info: padron(['A', 'B', 'C']), seguidos: ['A', 'B', 'C'] }), CPRA: Object.assign(x.CPRA, { art }),
      api: srv.api, stubs: { cprAnPedir() {}, cprArCargar: () => Promise.resolve(null) } });
  };
  const f = ficha(String(id));
  f.cprFicha('A');
  assert.match(f.pedidos[0].url, new RegExp('^/api/sg/precios/analisis\\?h=ficha&.*&articulo=' + id + '&cliente=A&ancho=\\d+$'));
  await tic();
  assert.match(f.el('cpr-ficha-sub').innerHTML, /^Del 2026-11-03 al 2026-11-12\. Sólo los productos de «Carozos»\. Cada producto, contra lo que pagaron los demás por lo mismo en el mismo momento\.$/);
  const t = f.el('cpr-ficha-tabla').innerHTML;
  assert.ok(t.includes('DAMASCO') && !t.includes('MELON'), 'el melón, que no es del grupo, no está');
  const todo = ficha('');
  todo.cprFicha('A');
  await tic();
  assert.ok(todo.el('cpr-ficha-tabla').innerHTML.includes('MELON'), 'sin el grupo, sí');
  assert.match(todo.el('cpr-ficha-sub').innerHTML, /Todas las familias\./);
});

test('«debajo de los filtros dice cuántos artículos tiene el grupo y, si hay, cuántos no tienen remitos en lo que se mira; se acuerda del último»', async () => {
  dice('Debajo de los filtros dice cuántos artículos tiene el grupo y, si hay, cuántos no tienen remitos en lo que se mira. La pantalla se acuerda del último.</li>');
  // Debajo de la fila de filtros.
  assert.match(PANEL, /<\/div>\s*<!-- V1167: en el análisis, qué grupo de artículos de interés se mira \(lo escribe cprAnSelects\)\. -->\s*<div class="cpr-solo-an cpr-an-art-txt" id="cpr-an-art-txt"><\/div>/);
  assert.match(PANEL, /#sec-sg-precios \.cpr-an-art-txt:empty\{display:none !important\}/);
  // Lo cuenta el servidor: «Carozos» tiene damasco, durazno y uva; del 1 al 9/11, la uva no tiene remitos.
  const srv = servidor([fila('A', DAM, 10, 120), fila('B', DUR, 10, 50), fila('B', UVA, 10, 200, { fecha: '2026-11-20' })]);
  const id = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR), P(UVA)] }).articulo.id;
  const debajo = (q) => {
    const d = srv.api('/api/sg/precios/analisis?h=matriz&articulo=' + id + q).data;
    const e = estado();
    const p = panel(['cprAnSelects', 'cprAnArtSel', 'cprAnArtTxt', 'cprArPorId', 'cprAnEqTxt', 'cprEqTxt'], { CPR: Object.assign(e.CPR, { articulos: srv.grupos() }), CPRA: Object.assign(e.CPRA, { art: String(id) }) });
    p.cprAnSelects(d);
    assert.equal(p.el('cpr-an-art').value, String(id));
    return p.el('cpr-an-art-txt').innerHTML;
  };
  const boton = ' <button class="btn bo bs" onclick="cprArAbrir(' + id + ')">⭐ Ver el grupo</button>';
  assert.equal(debajo(''), '⭐ Sólo los 3 artículos de «Carozos».' + boton);
  assert.equal(debajo('&desde=2026-11-01&hasta=2026-11-09'), '⭐ Sólo los 3 artículos de «Carozos»: 1 no tiene remitos en lo que se mira.' + boton);
  assert.equal(debajo('&desde=2026-11-15'), '⭐ Sólo los 3 artículos de «Carozos»: 2 no tienen remitos en lo que se mira.' + boton);
  assert.equal(debajo('&desde=2026-12-01'), '⭐ Sólo los 3 artículos de «Carozos»: ninguno tiene remitos en lo que se mira.' + boton);
  // Uno solo, o ninguno, también se dicen bien.
  const txt = panel(['cprAnArtTxt']).cprAnArtTxt;
  const g = (productos, conRemitos) => txt({ articulo: { id: 4, nombre: 'Uno', productos, conRemitos } });
  assert.equal(g(1, 1), '⭐ Sólo el único artículo de «Uno».' + boton.replace('(' + id + ')', '(4)'));
  assert.equal(g(1, 0), '⭐ Sólo el único artículo de «Uno»: no tiene remitos en lo que se mira.' + boton.replace('(' + id + ')', '(4)'));
  assert.equal(g(0, 0), '⭐ «Uno» todavía no tiene productos: no hay nada que mirar.' + boton.replace('(' + id + ')', '(4)'));
  assert.equal(txt({ articulo: null }), '', 'con «Todos los productos», nada');
  // Se acuerda del último: lo guarda al elegirlo, y al volver a entrar lo lee.
  const e = estado();
  const p = panel(['cprAnArt'], { CPRA: e.CPRA, stubs: { cprAnPedir() {} } });
  p.cprAnArt(String(id));
  assert.equal(p.guardado.cpr_an_art, String(id));
  assert.match(fuente('function cprInit(){'), /CPRA\.art = localStorage\.getItem\('cpr_an_art'\) \|\| '';/);
  const r = await entrar(srv, { cpr_an_art: String(id) });
  assert.equal(r.CPRA.art, String(id));
  assert.deepEqual(toasts(r), []);
});

test('«si alguien borra el grupo que estás mirando, la pantalla lo avisa y vuelve a Todos los productos o a Todos los grupos; no elige otro en silencio»', async () => {
  dice('<li>Si alguien borra el grupo que estás mirando, la pantalla lo avisa y vuelve a <b>Todos los productos</b> en el análisis, o a <b>Todos los grupos</b> en el mapa. No elige otro en silencio.</li>');
  const datos = ANALISIS();
  const srv = servidor(datos);
  const c = AR.crearArticulo(srv.db, { nombre: 'Carozos', productos: [P(DAM), P(DUR)] }).articulo.id;
  const m = AR.crearArticulo(srv.db, { nombre: 'Lo de la mesa', productos: [P(DAM), P(UVA)] }).articulo.id;
  const conLista = (o = {}) => {
    const e = estado();
    Object.assign(e.CPR, { info: padron(['A', 'B', 'C']), seguidos: ['A', 'B'], datos, nivel: 1 }, o);
    const l = srv.api('/api/sg/precios/analisis/articulos').data;
    Object.assign(e.CPR, { articulos: l.articulos, arProductos: l.productos, arLeido: true, arCuando: Date.now(), arNombres: { [c]: 'Carozos', [m]: 'Lo de la mesa' } });
    return e;
  };
  // Otro usuario borra «Carozos».
  AR.borrarArticulo(srv.db, c);
  // 1. El análisis: el servidor no corta nada y lo dice; la pantalla avisa y vuelve a «Todos los productos».
  const d = srv.api('/api/sg/precios/analisis?h=matriz&articulo=' + c).data;
  assert.equal(d.articuloNoExiste, true);
  assert.equal(d.articulo, null);
  assert.equal(d.familias.length, 4, 'lo que llegó ya es «Todos los productos»');
  let e = conLista({ vista: 'an' });
  e.CPRA.art = String(c);
  e.CPRA.cat = CAT.catalogo();
  const a = panel(['cprAnAlDia', 'cprAnH', 'cprBaseVieja', 'cprAnArtSeFue', 'cprArCargar', 'cprArGuardarLista', 'cprArValidar', 'cprArPorId',
    'cprAnArtSel', 'cprArSelGrupo', 'cprDentroCl', ...HELPERS], { CPR: e.CPR, CPRA: e.CPRA, guardado: { cpr_an_art: String(c) }, api: srv.api,
    stubs: { cprPintar() {}, cprAnPedir() {}, cprUnidad() {}, cprDentroSeFue() {}, cprClCargar: () => Promise.resolve({ ok: true }), cprChips() {}, cprAnBases() {}, cprCargarDatos() {} } });
  assert.equal(a.cprAnAlDia(d), false, 'se pinta lo que llegó');
  assert.deepEqual(toasts(a), [['toast', 'El grupo «Carozos» ya no existe (lo borró otro usuario): se pasa a «Todos los productos»', 'er']]);
  assert.equal(a.CPRA.art, '', 'no elige otro');
  assert.equal(a.guardado.cpr_an_art, '');
  await tic();
  assert.equal(a.el('cpr-an-art').innerHTML, '<option value="">Todos los productos</option><option value="' + m + '">Lo de la mesa — 2 productos</option>');
  assert.equal(a.el('cpr-an-art').value, '');
  assert.deepEqual(toasts(a).length, 1, 'una vez');
  // Desde la ficha, también, y la pantalla de atrás se vuelve a pedir.
  e = conLista({ vista: 'an' });
  e.CPRA.art = String(c);
  const f = panel(['cprFicha', 'cprAnQuery', 'cprNombre', 'cprRestoTxt', 'cprRico', 'cprKpisHtml', 'cprDentroCl', 'cprAnArtSeFue', ...HELPERS], {
    CPR: e.CPR, CPRA: e.CPRA, api: srv.api, stubs: { cprAnPedir() {}, cprArCargar: () => Promise.resolve(null) } });
  f.cprFicha('A');
  await tic();
  assert.deepEqual(toasts(f), [['toast', 'El grupo «Carozos» ya no existe (lo borró otro usuario): se pasa a «Todos los productos»', 'er']]);
  assert.equal(f.CPRA.art, '');
  assert.ok(f.llamadas.some((x) => x[0] === 'cprAnPedir'));
  assert.ok(!f.el('cpr-ficha-sub').innerHTML.includes('Sólo los productos'), 'no dice que mira un grupo que no miró');
  // 2. El mapa: al releer los grupos con los datos, «Carozos» ya no viene; se avisa y se pasa a «Todos los grupos».
  e = conLista({ filas: 'articulos', grupo: String(c) });
  e.CPR.articulos = GRUPOS().map((g, i) => ({ ...g, id: [c, m][i] }));   // lo que se había leído antes del borrado
  e.CPR.arCuando = 0;
  const p = panel([...MAPA_FNS, 'cprArReleer', 'cprArCargar', 'cprArGuardarLista', 'cprAnArtSel'], { CPR: e.CPR, CPRA: e.CPRA,
    guardado: { cpr_grupo: String(c) }, api: srv.api, stubs: MAPA_STUBS });
  p.cprArReleer();
  await tic();
  assert.deepEqual(toasts(p), [['toast', 'El grupo «Carozos» ya no existe (lo borró otro usuario): se pasa a «Todos los grupos»', 'er']]);
  assert.equal(p.CPR.grupo, '', 'no elige otro');
  assert.equal(p.guardado.cpr_grupo, '');
  assert.deepEqual(renglones(p).filter((r) => r.nivel === 0).map((r) => r.texto), ['⭐ Lo de la mesa']);
  assert.equal(p.el('cpr-grupo').value, '');
  // Y si al pintar ya no está en la lista, igual.
  e = conLista({ filas: 'articulos', grupo: String(c) });
  const q = panel(MAPA_FNS, { CPR: e.CPR, CPRA: e.CPRA, stubs: MAPA_STUBS });
  q.cprPintar();
  assert.deepEqual(toasts(q), [['toast', 'El grupo «Carozos» ya no existe (lo borró otro usuario): se pasa a «Todos los grupos»', 'er']]);
  assert.equal(q.CPR.grupo, '');
  // Los dos a la vez: un aviso.
  e = conLista({ filas: 'articulos', grupo: String(c) });
  e.CPRA.art = String(c);
  const z = panel(['cprArValidar', 'cprArPorId'], { CPR: e.CPR, CPRA: e.CPRA });
  assert.equal(z.cprArValidar(), true);
  assert.deepEqual(toasts(z), [['toast', 'El grupo «Carozos» ya no existe (lo borró otro usuario): se pasa a ver todos los productos', 'er']]);
  // 3. Se borró acá, en la ventana, mientras se lo miraba: lo dice así.
  e = conLista({ filas: 'articulos', grupo: String(c), vista: 'an' });
  e.CPRA.art = String(c);
  const w = panel(['cprArRefrescarLuego', 'cprArValidar', 'cprArPorId', 'cprArSelGrupo', 'cprAnArtSel'], { CPR: e.CPR, CPRA: e.CPRA,
    vars: { CPRAR: estado().CPRAR, setTimeout: (fn) => fn(), clearTimeout() {} }, stubs: { cprPintar() {}, cprAnPedir() {} } });
  w.cprArRefrescarLuego();
  assert.deepEqual(toasts(w), [['toast', 'Se borró «Carozos», que estabas mirando: se pasa a ver todos los productos', 'er']]);
  assert.deepEqual([w.CPR.grupo, w.CPRA.art], ['', '']);
  assert.ok(w.llamadas.some((x) => x[0] === 'cprPintar') && w.llamadas.some((x) => x[0] === 'cprAnPedir'), 'y se pone al día lo de atrás');
});

test('el ejemplo: «Carozos» suma 20 bultos y «Lo de la mesa» otros 20, pero arriba dice 30 bultos remitidos', () => {
  dice('<div class="ojo">Un ejemplo. «Carozos» tiene DAMASCO 10 KG CAJA y DURAZNO PRIMOR 10 KG; «Lo de la mesa» tiene DAMASCO 10 KG CAJA '
    + 'y UVA RED GLOBE 8 KG. Un cliente se llevó 10 bultos de cada uno. En el mapa, el renglón de «Carozos» suma 20 bultos y el de '
    + '«Lo de la mesa» otros 20, pero arriba dice 30 bultos remitidos: el damasco está en los dos grupos y cuenta una sola vez.</div>');
  const p = pintado([fila('A', DAM, 10, 100), fila('A', DUR, 10, 50), fila('A', UVA, 10, 200)], { seguidos: ['A'] });
  const g = renglones(p).filter((r) => r.nivel === 0);
  assert.deepEqual(g.map((r) => r.texto), ['⭐ Carozos', '⭐ Lo de la mesa']);
  for (const r of g) assert.match(r.html, /<td class="cpr-c cpr-prom"[^>]*><div class="cpr-p">[^<]*<\/div><div class="cpr-b">20 b\.<\/div><\/td>/);
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>30<\/b><small>2 grupos<\/small>/);
  assert.equal(p.CPR.nodos.filter((n) => n.nivel === 1 && n.fam === 'DAMASCO').length, 2, 'el damasco, en los dos');
});

// ── POR GRUPOS, CON CLUSTERS Y ADENTRO DE UN CLUSTER ──────────────────────────────────────────
// Tercera revisión V1167. «Filas: Artículos de interés» se combina con «Comparar: Clusters» y con «Adentro de un
// cluster», y ningún test lo probaba: mutando cprArbolGrupos —el Promedio sumado una vez por columna, un cliente de
// dos clusters sumado sólo en el primero— o pasando a familias adentro de un cluster, no se ponía nada en rojo.
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ' ' + a + ' ≠ ' + b);
// Todos los renglones debajo de los de arriba (grupo, producto, semana y día).
const todosLosNodos = (p) => {
  const xs = [];
  const bajar = (n) => { xs.push(n); n.hijos.forEach(bajar); };
  p.CPR.nodos.filter((n) => n.nivel === 0).forEach(bajar);
  return xs;
};
// Lo que habría cobrado una columna por sus productos al precio del Promedio de cada uno: la canasta, hecha a mano
// con los remitos (sin las funciones del panel).
const canasta = (datos, prods, deCol, deProm) => {
  let num = 0, den = 0;
  const suma = (rs, f) => rs.reduce((s, r) => s + f(r), 0);
  for (const [familia, producto] of prods) {
    const de = (quien) => datos.filter((r) => r.familia === familia && r.producto === producto && quien.includes(r.clave) && r.precio > 0);
    const prom = suma(de(deProm), (r) => r.total) / suma(de(deProm), (r) => r.cantidad);
    num += suma(de(deCol), (r) => r.total);
    den += suma(de(deCol), (r) => r.cantidad) * prom;
  }
  return num / den - 1;
};

test('con «Comparar: Clusters», por grupos: un cliente de dos clusters suma en los dos, el Promedio cuenta cada remito una vez y el grupo compara por canasta', () => {
  dice('<li>Un producto que está en dos grupos va <b>en los dos</b>. Las fichas de arriba y el volumen de cada columna lo cuentan una sola vez.</li>');
  assert.ok(corrido(MANUAL).includes('cada columna es un cluster: cada casillero junta lo de todos sus clientes, pesado por bultos, y un clic muestra '
    + 'los remitos con el nombre de cada cliente. El <b>Promedio</b> cuenta cada remito una sola vez, aunque su cliente esté en dos clusters.</li>'));
  // «Uno» = {A, B} y «Dos» = {B, C}: B está en los dos. El damasco está en «Carozos» y en «Lo de la mesa».
  const clusters = [{ id: 1, nombre: 'Uno', claves: ['A', 'B'] }, { id: 2, nombre: 'Dos', claves: ['B', 'C'] }];
  const datos = [fila('A', DAM, 10, 120), fila('B', DAM, 10, 100), fila('C', DAM, 10, 90), fila('A', DUR, 10, 50),
    fila('C', DUR, 30, 60), fila('B', UVA, 5, 200)];
  const p = pintado(datos, { unidad: 'clusters', clusters, nivel: 3 });
  // «Dos» se llevó 10 + 10 + 30 + 5 = 55 bultos y «Uno» 10 + 10 + 10 + 5 = 35: lo de B, en los dos; el damasco, una vez.
  assert.deepEqual(p.CPR.cols, ['cl:2', 'cl:1']);
  const html = p.el('cpr-mapa').innerHTML;
  assert.ok(html.includes('<th title="Dos · 2 clientes · 55 bultos en lo que se está mirando">'), html.slice(0, 1500));
  assert.ok(html.includes('<th title="Uno · 2 clientes · 35 bultos en lo que se está mirando">'));
  // Cada casillero junta lo de todos sus clientes; el Promedio, cada remito una vez.
  const celda = (c) => (c ? [c.cant, c.imp] : null);
  const car = nodo(p, 0, 'Carozos'), mesa = nodo(p, 0, 'Lo de la mesa');
  assert.deepEqual([celda(car.celdas['cl:1']), celda(car.celdas['cl:2']), celda(car.tot)], [[30, 2700], [50, 3700], [70, 5400]]);
  assert.deepEqual([celda(mesa.celdas['cl:1']), celda(mesa.celdas['cl:2']), celda(mesa.tot)], [[25, 3200], [25, 2900], [35, 4100]]);
  // En todos los niveles: el Promedio tiene cada renglón de remito una sola vez, y son justo los de sus casilleros.
  const nodos = todosLosNodos(p);
  assert.equal(nodos.length, 2 + 4 + 4 + 4, 'dos grupos; el damasco en los dos, el durazno y la uva, con su semana y su día');
  for (const n of nodos) {
    assert.equal(new Set(n.tot.rows).size, n.tot.rows.length, 'cada remito una vez: ' + n.key);
    const de = new Set(Object.values(n.celdas).flatMap((c) => c.rows));
    assert.deepEqual([...de].sort((a, b) => a.id - b.id), n.tot.rows.slice().sort((a, b) => a.id - b.id), n.key);
  }
  // Las fichas: seis remitos de los dos clusters, y 75 bultos (lo de B y el damasco, una vez).
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Remitos<\/small><b>6<\/b><small>2 clusters elegidos<\/small>/);
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>75<\/b><small>2 grupos<\/small>/);
  // El renglón de cada grupo compara por canasta: lo de cada cluster contra el Promedio de cada producto.
  const UNO = ['A', 'B'], DOS = ['B', 'C'], TODOS = ['A', 'B', 'C'];
  const rs = renglones(p).filter((r) => r.nivel === 0);
  assert.deepEqual(rs.map((r) => r.texto), ['⭐ Carozos', '⭐ Lo de la mesa']);
  for (const [r, prods, enUno, enDos] of [[rs[0], [DAM, DUR], '▲2% · 30 b.', '▼2% · 50 b.'], [rs[1], [DAM, UVA], '▲4% · 25 b.', '▼5% · 25 b.']]) {
    const iUno = canasta(datos, prods, UNO, TODOS), iDos = canasta(datos, prods, DOS, TODOS);
    const [cDos, cUno] = casilleros(r);
    assert.ok(cUno.startsWith(' cpr-max" style="background:' + p.cprColor(iUno) + '"'), r.texto + ': la ★ y el color de «Uno»: ' + cUno.slice(0, 90));
    assert.ok(cDos.startsWith('" style="background:' + p.cprColor(iDos) + '"'), r.texto + ': ' + cDos.slice(0, 90));
    assert.ok(cUno.includes('<div class="cpr-b">' + enUno + '</div>'), cUno);
    assert.ok(cDos.includes('<div class="cpr-b">' + enDos + '</div>'), cDos);
    assert.ok(cUno.includes(p.cprPct(iUno) + ' contra el promedio por los mismos productos · comparado en sus 2 productos'), cUno);
    assert.ok(cDos.includes(p.cprPct(iDos) + ' contra el promedio por los mismos productos · comparado en sus 2 productos'), cDos);
  }
  assert.deepEqual([p.cprPct(canasta(datos, [DAM, DUR], UNO, TODOS)), p.cprPct(canasta(datos, [DAM, UVA], DOS, TODOS))], ['+2,2%', '-5,4%']);
  // Un clic en el casillero de un cluster: los remitos de sus clientes, con el nombre de cada uno.
  p.cprDet(p.CPR.nodos.indexOf(car), p.CPR.cols.indexOf('cl:2'));
  assert.equal(p.el('cpr-det-tit').textContent, '🧩 Dos · ⭐ Carozos');
  const det = p.el('cpr-det-cuerpo').innerHTML;
  assert.match(det, /^<div[^>]*>3 renglones de remito\. Junta los remitos de los clientes del cluster/);
  for (const k of ['B', 'C']) assert.ok(det.includes('>Cliente ' + k + '</td>'), k);
  assert.ok(!det.includes('>Cliente A</td>'));
});

test('adentro de un cluster, por grupos: los de menos volumen van juntos en «Resto», las columnas suman el Promedio y arriba se cuenta lo de todos', () => {
  assert.ok(corrido(MANUAL).includes('Si no entran todos los clientes, van los de más volumen y una última columna, <b>Resto</b>, que junta a los demás: '
    + 'las columnas suman justo el Promedio. Un clic en un precio de «Resto» muestra sus remitos con el nombre de cada cliente.'));
  dice('<li>Los productos que no están en ningún grupo <b>no se ven</b>: arriba del mapa dice cuántos con remitos quedaron afuera.</li>');
  // «Interior»: K01 a K17. Del K01 al K16 llevan damasco (40, 38… 10 bultos); K01 y K16, uva; K02 y K15, durazno. K17
  // llevó sólo melón, que no está en ningún grupo. X no es del cluster.
  const K = Array.from({ length: 17 }, (_, i) => 'K' + String(i + 1).padStart(2, '0'));
  const datos = K.slice(0, 16).map((k, i) => fila(k, DAM, 40 - 2 * i, 100 + i)).concat([fila('K01', UVA, 10, 200),
    fila('K16', UVA, 5, 180), fila('K02', DUR, 8, 50), fila('K15', DUR, 3, 55), fila('K17', MEL, 20, 30), fila('X', DAM, 100, 500)]);
  const pintar = (filas) => pintado(filas, { unidad: 'dentro', dentro: 4, info: padron(K.concat(['X'])),
    clusters: [{ id: 4, nombre: 'Interior', claves: K.slice() }], nivel: 3 });
  const p = pintar(datos);
  // Cada renglón de arriba sigue siendo un grupo.
  assert.deepEqual(renglones(p).filter((r) => r.nivel === 0).map((r) => r.texto), ['⭐ Carozos', '⭐ Lo de la mesa']);
  // K15 y K16 llevan 15 bultos de los grupos y K14, 14: son los de menos volumen, y van juntos en «Resto».
  assert.deepEqual(p.CPR.cols, K.slice(0, 13).concat(['cl:resto']));
  assert.deepEqual(p.CPR.resto.slice().sort(), ['K14', 'K15', 'K16']);
  assert.ok(p.el('cpr-mapa').innerHTML.includes('<th title="Resto: 3 clientes de «Interior», los de menos volumen, juntos · 44 bultos en lo que se está mirando">Resto (3 clientes)<div'));
  // En todos los niveles, las columnas suman justo el Promedio, y lo de X no está.
  const nodos = todosLosNodos(p);
  assert.equal(nodos.length, 2 + 4 + 4 + 4, 'dos grupos; el damasco en los dos, el durazno y la uva, con su semana y su día');
  for (const n of nodos) {
    let cant = 0, imp = 0;
    for (const k of p.CPR.cols) if (n.celdas[k]) { cant += n.celdas[k].cant; imp += n.celdas[k].imp; }
    assert.equal(cant, n.tot.cant, n.key);
    cerca(imp, n.tot.imp, n.key);
    assert.ok(n.tot.rows.every((r) => r.clave !== 'X'), 'X no es del cluster: ' + n.key);
  }
  // Las fichas: 20 renglones de los grupos, de 16 de los 17 clientes; 400 + 15 + 11 bultos.
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Remitos<\/small><b>20<\/b><small>16 de sus 17 clientes; 1 no tiene remitos en lo que se mira<\/small>/);
  assert.match(p.el('cpr-kpis').innerHTML, /<small>Bultos remitidos<\/small><b>426<\/b><small>2 grupos<\/small>/);
  // «Resto» compara por canasta, contra el Promedio del cluster entero: en «Carozos» es el que mejor paga.
  const RESTO = ['K14', 'K15', 'K16'];
  const rs = renglones(p).filter((r) => r.nivel === 0);
  const iCar = canasta(datos, [DAM, DUR], RESTO, K), iMesa = canasta(datos, [DAM, UVA], RESTO, K);
  assert.deepEqual([p.cprPct(iCar), p.cprPct(iMesa)], ['+7,6%', '+4,7%']);
  const rCar = casilleros(rs[0])[13], rMesa = casilleros(rs[1])[13];
  assert.ok(rCar.startsWith(' cpr-max" style="background:' + p.cprColor(iCar) + '"'), rCar.slice(0, 90));
  assert.ok(rCar.includes('+7,6% contra el promedio por los mismos productos · comparado en sus 2 productos'), rCar);
  assert.ok(rMesa.startsWith('" style="background:' + p.cprColor(iMesa) + '"'), 'en «Lo de la mesa» paga mejor K13: ' + rMesa.slice(0, 90));
  assert.ok(rMesa.includes('+4,7% contra el promedio por los mismos productos · comparado en sus 2 productos'), rMesa);
  assert.ok(casilleros(rs[1])[12].startsWith(' cpr-max"'), 'la ★ de «Lo de la mesa» es de K13');
  // Un clic en «Resto»: sus remitos, con el nombre de cada cliente.
  p.cprDet(p.CPR.nodos.indexOf(nodo(p, 0, 'Carozos')), 13);
  assert.equal(p.el('cpr-det-tit').textContent, 'Resto (3 clientes) · ⭐ Carozos');
  const det = p.el('cpr-det-cuerpo').innerHTML;
  assert.match(det, /^<div[^>]*>4 renglones de remito\. Junta los remitos de los clientes de menos volumen de «Interior»/);
  for (const k of RESTO) assert.ok(det.includes('>Cliente ' + k + '</td>'), k);
  assert.ok(!det.includes('>Cliente K13</td>'));
  // Arriba del mapa se cuenta lo que quedó afuera de los grupos —el melón de K17— haya o no «Resto»: lo que se
  // mira es el cluster entero, no las columnas que entraron.
  const ley = p.el('cpr-ley').innerHTML;
  assert.ok(ley.startsWith('<span>1 producto con remitos en lo que se mira no está en ningún grupo: no se ve</span>'), ley);
  assert.ok(ley.includes('<span>Columnas: los clientes de «Interior», de más a menos volumen; los de menos, juntos en «Resto»</span>'), ley);
  const sinResto = pintar(datos.filter((r) => !['K15', 'K16'].includes(r.clave)));
  assert.deepEqual(sinResto.CPR.cols, K.slice(0, 14));
  assert.ok(sinResto.el('cpr-ley').innerHTML.startsWith('<span>1 producto con remitos en lo que se mira no está en ningún grupo: no se ve</span>'));
});

// ── el nivel que pide cada dirección (exigirNivel de verdad, sin Express) ───────────────
// permisos.js abre la base con better-sqlite3, que acá no está: se copia servicios/ a un temporal y se
// reemplaza sólo el módulo que abre la base (la técnica de test/sg_precios_articulos.test.mjs).
async function permisosReales(filas) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-articulos-'));
  for (const f of fs.readdirSync(path.join(RAIZ, 'src/servicios'))) {
    if (f.endsWith('.js')) fs.copyFileSync(path.join(RAIZ, 'src/servicios', f), path.join(dir, f));
  }
  const m = /\['sg-precios',\s*'([^']+)'\]/.exec(fs.readFileSync(path.join(dir, 'ensure_api_prefijos.js'), 'utf8'));
  assert.ok(m, 'sg-precios está declarado en ensure_api_prefijos.js');
  fs.writeFileSync(path.join(dir, 'db.js'),
    "import { DatabaseSync } from 'node:sqlite';\n"
    + "const db = new DatabaseSync(':memory:');\n"
    + "db.exec('CREATE TABLE usuario_modulos (usuario_id INTEGER, modulo TEXT, nivel TEXT)');\n"
    + "db.exec('CREATE TABLE modulos_config (modulo TEXT, api_prefijos TEXT, api_lectura TEXT, oculto INTEGER DEFAULT 0, orden INTEGER, label TEXT)');\n"
    + "db.exec('CREATE TABLE sociedades (id INTEGER PRIMARY KEY, nombre TEXT, activa INTEGER)');\n"
    + "db.exec('CREATE TABLE usuario_sociedades (usuario_id INTEGER, sociedad_id INTEGER)');\n"
    + "db.exec('CREATE TABLE usuarios (id INTEGER PRIMARY KEY, secciones TEXT)');\n"
    + "db.prepare('INSERT INTO modulos_config (modulo, api_prefijos) VALUES (?, ?)').run('sg-precios', " + JSON.stringify(m[1]) + ");\n"
    + "for (const p of " + JSON.stringify(filas) + ") db.prepare('INSERT INTO usuario_modulos (usuario_id, modulo, nivel) VALUES (?,?,?)').run(p.usuario_id, p.modulo, p.nivel);\n"
    + "export default db; export const getDb = () => db; export const dbPa = db;\n", 'utf8');
  fs.writeFileSync(path.join(dir, 'db_permisos.js'), 'export default {};\n', 'utf8');
  const mod = await import(pathToFileURL(path.join(dir, 'permisos.js')).href);
  fs.rmSync(dir, { recursive: true, force: true });
  return mod;
}
