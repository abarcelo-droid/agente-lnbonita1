// ══ EL «¿CÓMO SE USA?» DEL ANÁLISIS DE CLIENTES (V1165) ══════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto... subilas todas, las quiero usar y
// después voy a decirte con cuál me quedo».
//
// ESTE TEST NO CONTROLA QUE EL TEXTO EXISTA. Controla que lo que el manual AFIRMA
// siga siendo cierto en el código (molde: test/manual_remitos.test.mjs). Cada frase
// del manual que dice cómo se calcula algo tiene acá al lado una cuenta hecha a mano
// que la prueba: si alguien cambia la cuenta y no el manual, esto se pone en rojo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');
const modulo = (p) => import(pathToFileURL(path.join(RAIZ, 'src/servicios', p)).href);
const A = await modulo('sg_precios_analisis.js');
const H = await modulo('sg_precios_herramientas.js');
const M = await modulo('sg_precios_h_matriz.js');

const trozo = (txt, desde, cierre) => {
  const i = txt.indexOf(desde);
  assert.ok(i > 0, 'no está: ' + desde);
  const j = txt.indexOf(cierre, i);
  assert.ok(j > i, 'no cierra: ' + desde);
  return txt.slice(i, j + cierre.length);
};
const MANUAL = trozo(PANEL, "SG_MANUAL.precios = { titulo: 'Comparador de precios'", '\r\n};');
// El manual está escrito como cadenas de JS sumadas: para buscar frases se lo lee corrido.
const LEIDO = MANUAL.replace(/'\r?\n\s*\+ '/g, '');

// Un renglón del informe de ventas, como lo guarda sg_precios_remitos.
let nRem = 1;
const fila = (cliente, fecha, producto, cantidad, precio, extra = {}) => ({
  cliente, clave: cliente, remito: 'R' + (nRem++), fecha, partida: '', familia: 'DAMASCO',
  producto, envase: 'CAJA 10 KG', cantidad, precio, total: precio * cantidad, ...extra,
});
const indiceDe = (filas, clave, opc = {}) => A.comparables(A.armarContexto(filas, opc)).get(clave);
const cerca = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.01, (msg || '') + ' ' + a + ' ≠ ' + b);

// ── 1 · LAS DOS VISTAS ───────────────────────────────────────────────────────

test('«dos botones: Mapa de precios y Análisis de clientes», y se acuerda del último', () => {
  assert.match(LEIDO, /<b>🗺️ Mapa de precios<\/b> es lo de siempre/);
  assert.match(LEIDO, /<b>📊 Análisis de clientes<\/b> pone a cada cliente contra los demás/);
  const vista = trozo(PANEL, '<div class="cpr-seg cpr-vista" id="cpr-vista">', '</div>');
  assert.match(vista, /data-v="mapa"[^>]*>🗺️ Mapa de precios</);
  assert.match(vista, /data-v="an"[^>]*>📊 Análisis de clientes</);
  // «La pantalla se acuerda de cuál se usó la última vez»: se guarda al cambiar y se lee al entrar.
  assert.match(LEIDO, /La pantalla se acuerda de cuál se usó la última vez/);
  assert.match(trozo(PANEL, 'function cprVista(', '\r\n}'), /localStorage\.setItem\('cpr_vista'/);
  assert.match(trozo(PANEL, 'function cprVistaInicial(', '\r\n}'), /localStorage\.getItem\('cpr_vista'\)/);
});

test('«los dos miran las mismas fechas y respetan lo escondido»; «se puede acotar a familia y producto»', () => {
  assert.match(LEIDO, /Los dos miran las mismas fechas y respetan lo escondido con 🙈/);
  const q = trozo(PANEL, 'function cprAnQuery(', '\r\n}');
  // Las mismas casillas de fecha que el mapa, y la misma lista de escondidos.
  assert.match(q, /eid\('cpr-desde'\)\.value/);
  assert.match(q, /eid\('cpr-hasta'\)\.value/);
  assert.match(q, /CPR\.ocultos/);
  assert.match(q, /&familia=/);
  assert.match(q, /&producto=/);
  // Y lo escondido no cuenta: ni en el volumen ni en el precio de nadie.
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-02', 'P1', 10, 120),
    fila('A', '2026-11-02', 'P2', 50, 100), fila('B', '2026-11-02', 'P2', 50, 300)];
  const ctx = A.armarContexto(filas, { ocultos: ['f|DAMASCO|P2'] });
  assert.equal(A.porCliente(ctx).get('A').q, 10);
  cerca(A.comparables(ctx).get('A').indice, 100 / 120 * 100);
});

test('«en el análisis entran todos los clientes: los elegidos son los que van con su nombre»', () => {
  assert.match(LEIDO, /En el análisis <b>entran todos los clientes<\/b>/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-02', 'P1', 10, 120), fila('C', '2026-11-02', 'P1', 10, 130)];
  const ctx = A.armarContexto(filas, { seguidos: ['A'] });
  assert.equal(A.comparables(ctx).size, 3, 'un cliente no elegido igual se mide');
  assert.equal(ctx.esSeguido('A'), true);
  assert.equal(ctx.esSeguido('B'), false);
});

// ── 2 · CÓMO COMPARA ─────────────────────────────────────────────────────────

test('«lo mismo contra lo mismo, contra los demás, nunca contra él mismo» — la cuenta a mano', () => {
  assert.match(LEIDO, /Cada bulto se pone al lado de los <b>del mismo producto<\/b>/);
  assert.match(LEIDO, /siempre <b>contra los demás, nunca contra él mismo<\/b>/);
  // A pagó 100; B y C, 120. Contra los DEMÁS, A paga 100/120 = 83,3. Si se contara él mismo,
  // la referencia sería (100+120+120)/3 = 113,3 y A daría 88,2: se escondería la mitad de la diferencia.
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-03', 'P1', 10, 120), fila('C', '2026-11-04', 'P1', 10, 120)];
  cerca(indiceDe(filas, 'A').indice, 100 / 120 * 100, 'A');
  // B: los demás son A (100) y C (120) → 110.
  cerca(indiceDe(filas, 'B').indice, 120 / 110 * 100, 'B');
});

test('«en el mismo envase: la caja de 5 kg con la de 5 kg, aunque se escriban distinto»', () => {
  assert.match(LEIDO, /<b>en el mismo envase<\/b> \(la caja de 5 kg con la de 5 kg, aunque una diga «CAJA 5 KG\.» y otra «CAJA CARTON 5KG»\)/);
  assert.equal(A.envaseClave('CAJA 5 KG.'), A.envaseClave('CAJA CARTON 5KG'));
  assert.notEqual(A.envaseClave('CAJA 5 KG.'), A.envaseClave('CAJA 10 KG'));
  // A lleva la caja de 5 y B la de 10 del MISMO producto, cada uno al precio que pagan todos por
  // esa caja: ninguno paga más. Sin separar por envase, B «pagaba» el doble.
  const filas = [fila('A', '2026-11-02', 'P1', 10, 50, { envase: 'CAJA 5 KG.' }), fila('C', '2026-11-02', 'P1', 10, 50, { envase: 'CAJA CARTON 5KG' }),
    fila('B', '2026-11-02', 'P1', 10, 100, { envase: 'CAJA 10 KG' }), fila('C', '2026-11-02', 'P1', 10, 100, { envase: 'CAJA 10 KG' })];
  cerca(indiceDe(filas, 'A').indice, 100);
  cerca(indiceDe(filas, 'B').indice, 100);
});

test('«con el mes o el período se juntan semanas de precios distintos, y cada herramienta lo avisa arriba»', () => {
  assert.match(LEIDO, /Con el mes o el período se juntan semanas de precios distintos, y cada herramienta lo avisa arriba/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 110), fila('B', '2026-11-02', 'P1', 10, 100),
    fila('A', '2026-11-16', 'P1', 10, 130), fila('B', '2026-11-16', 'P1', 10, 120)];
  for (const h of H.catalogo().herramientas.filter((x) => !x.pendiente && x.usa.includes('momento'))) {
    for (const momento of ['mes', 'periodo']) {
      const r = H.correrHerramienta(h.id, filas, { momento });
      const n = (r.avisos || []).filter((a) => a === H.AVISO_MOMENTO[momento]).length;
      if (!H.herramienta(h.id).avisaMomento) assert.equal(n, 1, h.id + ' con ' + momento + ': el aviso, una vez');
    }
    const r = H.correrHerramienta(h.id, filas, { momento: 'semana' });
    assert.ok(!(r.avisos || []).some((a) => Object.values(H.AVISO_MOMENTO).includes(a)), h.id + ': con la semana no hay nada que avisar');
  }
});

test('«100 = paga lo mismo que los demás»; «la plata: cuánto más o menos que si hubiera pagado lo de los demás»', () => {
  assert.match(LEIDO, /<b>100 = paga lo mismo que los demás<\/b>; 108 es 8% más y 95 es 5% menos/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 108), fila('B', '2026-11-02', 'P1', 10, 100), fila('C', '2026-11-02', 'P1', 10, 100)];
  const a = indiceDe(filas, 'A');
  cerca(a.indice, 108);
  cerca(a.brecha, (108 - 100) * 10, 'plata de más');
});

test('«Comparar en»: día, semana (la que viene puesta), mes o período; la semana va de lunes a domingo', () => {
  assert.match(LEIDO, /el mismo día, <b>la misma semana<\/b> \(de lunes a domingo; es la que viene puesta\), el mismo mes o todo el período junto/);
  assert.deepEqual(A.MOMENTOS.map((m) => m.t), ['El mismo día', 'La misma semana', 'El mismo mes', 'Todo el período junto']);
  assert.equal(A.armarContexto([], {}).momento, 'semana');
  // El domingo 8/11 cae en la semana del lunes 2/11, y el lunes 9/11 en la siguiente.
  assert.equal(A.ventanaDe('2026-11-08', 'semana'), A.ventanaDe('2026-11-02', 'semana'));
  assert.notEqual(A.ventanaDe('2026-11-09', 'semana'), A.ventanaDe('2026-11-08', 'semana'));
});

test('«Contra»: todos los demás clientes o sólo los elegidos', () => {
  assert.match(LEIDO, /En <b>Contra<\/b> se elige si los demás son todos los clientes o sólo los elegidos/);
  assert.deepEqual(A.BASES.map((b) => b.t), ['Todos los demás clientes', 'Sólo los clientes elegidos']);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-02', 'P1', 10, 110), fila('C', '2026-11-02', 'P1', 10, 200)];
  cerca(indiceDe(filas, 'A').indice, 100 / 155 * 100, 'contra todos: (110+200)/2');
  cerca(indiceDe(filas, 'A', { base: 'elegidos', seguidos: ['A', 'B'] }).indice, 100 / 110 * 100, 'contra los elegidos: sólo B');
});

test('«el promedio por bulto engaña»: la caja cara y el mes caro no hacen mejor cliente', () => {
  assert.match(LEIDO, /<b>Por qué no alcanza con el precio promedio por bulto\.<\/b>/);
  assert.match(LEIDO, /la inflación y la estación no tocan estas comparaciones/);
  // MEZCLA: A lleva sólo la caja cara (200) y B sólo la barata (100); los demás pagan lo mismo
  // que ellos. Por bulto, A «paga el doble»; producto por producto, los dos pagan 100.
  const mezcla = [fila('A', '2026-11-02', 'CARA', 10, 200), fila('C', '2026-11-02', 'CARA', 10, 200),
    fila('B', '2026-11-02', 'BARATA', 10, 100), fila('C', '2026-11-03', 'BARATA', 10, 100)];
  const ctx = A.armarContexto(mezcla, {});
  assert.equal(A.porCliente(ctx).get('A').precioMedio, 200);
  assert.equal(A.porCliente(ctx).get('B').precioMedio, 100);
  cerca(A.comparables(ctx).get('A').indice, 100);
  cerca(A.comparables(ctx).get('B').indice, 100);
  // MOMENTO: A compra en julio a 300 y B en diciembre a 100; los demás pagaron lo mismo cada mes.
  const momento = [fila('A', '2026-07-06', 'P1', 10, 300), fila('C', '2026-07-07', 'P1', 10, 300),
    fila('B', '2026-12-07', 'P1', 10, 100), fila('C', '2026-12-08', 'P1', 10, 100)];
  cerca(indiceDe(momento, 'A').indice, 100);
  cerca(indiceDe(momento, 'B').indice, 100);
  // Y si se lo mezcla todo junto, aparece la diferencia que no existe: por eso viene la semana.
  assert.ok(indiceDe(momento, 'A', { momento: 'periodo' }).indice > 140);
});

test('«lo que en ese momento no llevó nadie más no entra en el precio; sí en el volumen»', () => {
  assert.match(LEIDO, /Lo que en ese momento <b>no llevó nadie más<\/b> no entra en el precio/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-02', 'P1', 10, 100),
    fila('A', '2026-11-02', 'SOLO_A', 40, 999)];
  const ctx = A.armarContexto(filas, {});
  const a = A.comparables(ctx).get('A');
  cerca(a.indice, 100, 'lo de 999 no lo compara con nadie');
  assert.equal(a.qComp, 10);
  assert.equal(A.porCliente(ctx).get('A').q, 50);
});

// ── 3 · LO QUE NO ENTRA EN EL PRECIO ─────────────────────────────────────────

test('«lo sin precio cuenta en el volumen y nunca en el precio»', () => {
  assert.match(LEIDO, /<b>Lo sin precio<\/b> cuenta en el volumen de cada cliente y <b>nunca en su precio<\/b>/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('A', '2026-11-02', 'P1', 30, 0),
    fila('B', '2026-11-02', 'P1', 10, 120), fila('C', '2026-11-02', 'P1', 10, 120)];
  const ctx = A.armarContexto(filas, {});
  const c = A.porCliente(ctx).get('A');
  assert.equal(c.q, 40);
  assert.equal(c.qSin, 30);
  cerca(A.comparables(ctx).get('A').indice, 100 / 120 * 100, 'los 30 sin precio no lo hunden');
});

test('«un precio raro (más del triple o menos de un tercio) queda afuera del precio, cuenta en el volumen y se avisa»', () => {
  assert.match(LEIDO, /Un <b>precio raro<\/b> —más del triple o menos de un tercio de lo que se pagó por el mismo producto, en el mismo envase, esa semana \(lo del medio de todos esos renglones; hacen falta al menos tres\)—/);
  assert.equal(A.RARO_VECES, 3);
  // 450.000 cargado en vez de 45.000.
  const filas = [fila('A', '2026-11-02', 'P1', 10, 450000), fila('B', '2026-11-02', 'P1', 10, 45000),
    fila('C', '2026-11-03', 'P1', 10, 46000), fila('D', '2026-11-04', 'P1', 10, 44000)];
  const ctx = A.armarContexto(filas, {});
  assert.equal(ctx.raros.length, 1);
  assert.equal(A.porCliente(ctx).get('A').q, 10, 'sigue en el volumen');
  assert.equal(A.comparables(ctx).get('A')?.indice ?? null, null, 'y no en el precio');
  const r = H.correrHerramienta('matriz', filas, {});
  assert.ok(r.avisos.some((a) => /1 renglón\(es\)\*\* \(10 bultos\) con un precio raro: más del triple o menos de un tercio/.test(a)));
  // «En el mapa se siguen viendo»: la regla vive sólo en el análisis.
  assert.doesNotMatch(fs.readFileSync(path.join(RAIZ, 'src/rutas/sg_precios.js'), 'utf8'), /apartarRaros|RARO_VECES/);
  // Uno a 2,9 veces NO es raro: la regla no se come diferencias de precio de verdad.
  const filas2 = [fila('A', '2026-11-02', 'P1', 10, 130000), ...filas.slice(1)];
  assert.equal(A.armarContexto(filas2, {}).raros.length, 0);
  // «Lo del medio de TODOS esos renglones»: con 100, 102 y 1.100 sale sólo el 1.100. (Contra lo
  // del medio de «los otros», el de 100 quedaba contra 601 y se iba también.)
  const tres = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-02', 'P1', 10, 102), fila('C', '2026-11-02', 'P1', 10, 1100)];
  assert.deepEqual(A.armarContexto(tres, {}).raros.map((r) => r.clave), ['C']);
  // «Hacen falta al menos tres»: con dos no hay con qué decidir cuál es el raro.
  assert.equal(A.armarContexto(tres.slice(1), {}).raros.length, 0);
  // «En el mismo envase»: la caja de 5 kg a la mitad no es un error, es otra caja.
  const env = [...filas.slice(1), fila('E', '2026-11-02', 'P1', 10, 14000, { envase: 'CAJA 5 KG' })];
  assert.equal(A.armarContexto(env, {}).raros.length, 0);
});

// ── 4 · CUÁNDO CREERLE ───────────────────────────────────────────────────────

test('«menos de 20 bultos o menos de 3 productos-semana: poca base, y va hueco»', () => {
  assert.match(LEIDO, /Un cliente con <b>menos de 20 bultos para comparar<\/b>, o con menos de 3 productos-semana, tiene <b>poca base<\/b>/);
  assert.equal(A.MIN_BULTOS_COMPARABLES, 20);
  assert.equal(A.MIN_CELDAS, 3);
  const filas = [];
  for (const sem of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']) {
    filas.push(fila('CHICO', sem, 'P1', 2, 100), fila('GRANDE', sem, 'P1', 40, 100), fila('OTRO', sem, 'P1', 40, 100));
  }
  const comp = A.comparables(A.armarContexto(filas, {}));
  assert.equal(comp.get('CHICO').pocaBase, true, '8 bultos');
  assert.equal(comp.get('GRANDE').pocaBase, false);
  // En la matriz, el punto del que tiene poca base es un aro (relleno blanco, borde de 2).
  const r = H.correrHerramienta('matriz', filas, {});
  const g = r.svg.match(/<g class="cpr-m"[^>]*data-clave="CHICO"[^>]*>.*?<\/g>/s);
  assert.ok(g, 'el punto de CHICO está');
  assert.match(g[0], /fill="#fff" stroke="[^"]+" stroke-width="2"/);
});

test('«el margen de error: 19 de cada 20 veces, sorteando semanas enteras; si pasa por el 100, no se puede decir que pague distinto»', () => {
  assert.match(LEIDO, /<b>19 de cada 20 veces<\/b> si esas mismas semanas se hubieran vendido de nuevo\. Se mide sorteando <b>semanas enteras<\/b>/);
  assert.equal(A.NIVEL_MARGEN, 0.95);
  assert.equal(A.nivelTxt(), '19 de cada 20 veces');
  const filas = [];
  const semanas = ['2026-09-07', '2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26'];
  semanas.forEach((s, i) => {
    filas.push(fila('PAREJO', s, 'P1', 30, 110 + (i % 2)), fila('VAIVEN', s, 'P1', 30, i % 2 ? 125 : 80),
      fila('X', s, 'P1', 30, 100), fila('Y', s, 'P1', 30, 100));
  });
  const comp = A.comparables(A.armarContexto(filas, {}));
  const p = comp.get('PAREJO'), v = comp.get('VAIVEN');
  assert.ok(p.ic.lo > 100 && p.firme && p.solido, 'siempre arriba: firme');
  assert.ok(v.ic.lo < 100 && v.ic.hi > 100 && !v.firme, 'arriba y abajo: el margen pasa por el 100');
  assert.equal(p.ic.porVentanas, true, 'con 3 semanas o más, se sortean semanas');
  assert.equal(p.ic.nivel, 0.95);
});

test('«con pocas semanas, se completa con lo que se mueve en toda la cartera»', () => {
  assert.match(LEIDO, /Con <b>pocas semanas<\/b>, lo que se mueve su precio se completa con lo que se mueve en toda la cartera: tres semanas que por casualidad dieron igual no alcanzan para estar seguro/);
  // IGUAL paga justo 10% más que los demás las tres semanas: sorteando esas tres semanas sale
  // siempre 110. Los demás se mueven, y eso es lo que le pone margen.
  const filas = [];
  [['2026-11-02', 100, 90], ['2026-11-09', 120, 96], ['2026-11-16', 95, 105]].forEach(([s, x, y]) => {
    filas.push(fila('X', s, 'P1', 30, x), fila('Y', s, 'P1', 30, y), fila('IGUAL', s, 'P1', 30, 1.1 * (x + y) / 2));
  });
  const c = A.comparables(A.armarContexto(filas, {})).get('IGUAL');
  cerca(c.indice, 110);
  assert.ok(c.ic.piso && c.ic.lo < 108 && c.ic.hi > 112, c.ic.lo + ' a ' + c.ic.hi);
});

test('«más de la mitad sin precio o con un precio raro: índice provisorio, también hueco»', () => {
  assert.match(LEIDO, /Un cliente con <b>más de la mitad de sus bultos todavía sin precio<\/b> \(consignación sin liquidar\) <b>o con un precio raro<\/b> tiene un índice <b>provisorio<\/b>/);
  assert.match(LEIDO, /el globito dice cuánto le falta y si parte es un precio raro/);
  assert.equal(A.COBERTURA_MINIMA, 0.5);
  const filas = [];
  for (const sem of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']) {
    // CONSIG paga siempre 20% más en lo que tiene precio, pero lleva el doble sin liquidar.
    filas.push(fila('CONSIG', sem, 'P1', 10, 120), fila('CONSIG', sem, 'P1', 21, 0),
      fila('OTRO', sem, 'P1', 40, 100), fila('MAS', sem, 'P1', 40, 100));
  }
  const ctx = A.armarContexto(filas, {});
  const c = A.comparables(ctx).get('CONSIG');
  assert.ok(c.firme, 'la diferencia es firme');
  assert.equal(c.provisorio, true);
  assert.equal(c.solido, false, 'pero provisorio: no se decide con él');
  const r = H.correrHerramienta('matriz', filas, {});
  const g = r.svg.match(/<g class="cpr-m"[^>]*data-clave="CONSIG"[^>]*>.*?<\/g>/s);
  assert.match(g[0], /fill="#fff" stroke="[^"]+" stroke-width="2"/, 'hueco');
  assert.match(g[0], /Provisorio: 68% de sus bultos todavía no tiene precio/);
  assert.doesNotMatch(g[0], /o lo tiene raro/, 'consignación sola: no habla de raros');
  // «o con un precio raro»: RARO tiene 24 bultos con un precio sano y 36 a diez veces el de la semana.
  const raras = [];
  for (const sem of ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23']) {
    raras.push(fila('RARO', sem, 'P1', 9, 1000), fila('RARO', sem, 'P1', 6, 102),
      fila('OTRO', sem, 'P1', 40, 100), fila('MAS', sem, 'P1', 40, 100), fila('TERCERO', sem, 'P1', 40, 104));
  }
  const cr = A.comparables(A.armarContexto(raras, {})).get('RARO');
  assert.deepEqual([cr.qSin, cr.qRaro], [0, 36], 'nada sin liquidar: lo que falta es lo raro');
  assert.equal(cr.pocaBase, false, 'con base: el globito muestra el provisorio');
  assert.equal(cr.provisorio, true);
  const gr = H.correrHerramienta('matriz', raras, {}).svg.match(/<g class="cpr-m"[^>]*data-clave="RARO"[^>]*>.*?<\/g>/s);
  assert.match(gr[0], /Provisorio: 60% de sus bultos todavía no tiene precio o lo tiene raro/);
});

// ── 5 · LA MATRIZ VOLUMEN × PRECIO ──────────────────────────────────────────

// ── 4 · LAS HERRAMIENTAS ─────────────────────────────────────────────────────

test('«en cuatro grupos»: el manual nombra cada grupo del catálogo con su título, y ninguno más', () => {
  const c = H.catalogo();
  const enManual = (LEIDO.match(/en <b>(\w+) grupos<\/b>/) || [])[1];
  const numeros = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };
  assert.equal(numeros[enManual], c.grupos.length, 'el manual dice «' + enManual + ' grupos» y el catálogo tiene ' + c.grupos.length);
  for (const g of c.grupos) assert.ok(LEIDO.includes('<b>' + g.t + '</b>'), 'el manual no nombra el grupo «' + g.t + '»');
  // Y cada herramienta que se ve está en uno de esos grupos (la ficha es la única escondida).
  for (const h of c.herramientas) {
    assert.ok(h.grupo === 'oculta' || c.grupos.some((g) => g.id === h.grupo), h.id + ' en un grupo que el manual no nombra');
  }
});

test('la matriz: «hacia la derecha, todos los bultos remitidos, con precio o sin él»', () => {
  assert.match(LEIDO, /<b>hacia la derecha, más volumen<\/b> \(todos los bultos remitidos, con precio o sin él\)/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('A', '2026-11-02', 'P1', 30, 0),
    fila('B', '2026-11-02', 'P1', 10, 120), fila('C', '2026-11-02', 'P1', 10, 120)];
  const ctx = A.armarContexto(filas, {});
  const d = M.default.analizar(ctx, { ejeX: 'bultos', corte: 'mediana', quienes: 'todos' });
  assert.equal(d.puntos.find((p) => p.clave === 'A').x, 40);
  // «Valorizado es el que viene puesto: cada bulto vale lo que se pagó por lo mismo esa semana
  // entre todos los clientes... No es la plata cobrada».
  assert.match(LEIDO, /<b>Valorizado<\/b> es el que viene puesto: cada bulto vale lo que se pagó por lo mismo esa semana entre todos los clientes/);
  assert.match(LEIDO, /<b>No es la plata cobrada<\/b>/);
  const ctl = Object.fromEntries(M.default.controles.map((c) => [c.id, c]));
  assert.equal(ctl.ejeX.def, 'valor');
  assert.deepEqual(ctl.ejeX.opciones.map((o) => o.t), ['Valorizado', 'Kilos', 'Bultos']);
  const v = M.default.analizar(ctx, H.opcionesDe(M.default, {}));
  const a = v.puntos.find((p) => p.clave === 'A');
  cerca(a.x, 40 * (1000 + 1200 + 1200) / 30, 'los 40 bultos de A, a lo que valió el bulto esa semana');
  assert.ok(Math.abs(a.x - a.imp) > 1, 'y no lo que cobró');
  // La línea del volumen: la mediana o el 80%, calculada con todos los clientes.
  assert.equal(ctl.corte.t, 'Línea del volumen');
  assert.deepEqual(ctl.corte.opciones.map((o) => o.v), ['mediana', 'pareto']);
  assert.match(LEIDO, /la <b>mediana<\/b> \(mitad y mitad\), o el <b>80% del volumen<\/b> si se elige en «Línea del volumen»: a la derecha quedan los más grandes, que juntos llevan el 80%/);
  assert.equal(M.PARETO, 0.8);
  assert.equal(M.corteVolumen([100, 50, 30, 15, 5], 'pareto'), 30);
  // A es el más grande: mirándolo solo, una línea calculada «entre los que se ven» caería en él.
  const ctxE = A.armarContexto(filas, { seguidos: ['A'] });
  const soloA = M.default.analizar(ctxE, H.opcionesDe(M.default, { quienes: 'elegidos' }));
  assert.equal(soloA.corteX, M.default.analizar(ctxE, H.opcionesDe(M.default, {})).corteX, '«también cuando se muestran sólo los elegidos»');
  assert.ok(soloA.corteX < soloA.puntos[0].x);
});

test('la matriz: «con Contra: sólo los elegidos, en la matriz están ellos solos»', () => {
  assert.match(LEIDO, /Con <b>Contra: sólo los elegidos<\/b>, en la matriz están <b>ellos solos<\/b>, cada uno contra los otros elegidos: a los demás no se los compara, y no aparecen ni como punto ni en la tabla/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 110), fila('B', '2026-11-02', 'P1', 10, 100), fila('C', '2026-11-02', 'P1', 10, 90)];
  const r = H.correrHerramienta('matriz', filas, { base: 'elegidos', seguidos: ['A', 'B'] });
  assert.match(r.svg, /data-clave="A"/);
  assert.match(r.svg, /data-clave="B"/);
  assert.doesNotMatch(r.svg + r.tabla, /data-clave="C"/);
  // A contra B solo: 110 contra 100.
  assert.match(r.tabla, /<b>110,0<\/b>/);
});

test('la matriz: los cuatro cuadrantes son los que dice el manual', () => {
  const { cuadranteDe, CUADRANTES } = M;
  assert.equal(cuadranteDe(500, 104, 100), 'cuidar');
  assert.equal(cuadranteDe(500, 96, 100), 'negociar');
  assert.equal(cuadranteDe(50, 104, 100), 'crecer');
  assert.equal(cuadranteDe(50, 96, 100), 'revisar');
  assert.match(LEIDO, new RegExp('<li><b>' + CUADRANTES.cuidar.t + '</b>: llevan mucho y pagan más'));
  assert.match(LEIDO, new RegExp('<li><b>' + CUADRANTES.negociar.t + '</b>: llevan mucho pero pagan menos'));
  assert.match(LEIDO, new RegExp('<li><b>' + CUADRANTES.crecer.t + '</b>: pagan más pero llevan poco'));
  assert.match(LEIDO, new RegExp('<li><b>' + CUADRANTES.revisar.t + '</b>: llevan poco y pagan menos'));
});

test('la matriz: «el que no se puede ubicar va a la tabla con el motivo»', () => {
  assert.match(LEIDO, /<b>no se puede ubicar<\/b>: va a la tabla como «Afuera», con el motivo/);
  const filas = [fila('A', '2026-11-02', 'P1', 10, 100), fila('B', '2026-11-02', 'P1', 10, 120),
    fila('SINPRECIO', '2026-11-02', 'P1', 25, 0), fila('SOLITO', '2026-11-02', 'OTRA', 25, 100)];
  const r = H.correrHerramienta('matriz', filas, {});
  assert.doesNotMatch(r.svg, /data-clave="SINPRECIO"/);
  assert.match(r.tabla, /SINPRECIO/);
  assert.match(r.tabla, /todo sin precio todavía/);
  assert.match(r.tabla, /SOLITO/);
  assert.match(r.tabla, /nadie más llevó lo mismo la misma semana/);
  assert.match(r.tabla, />Afuera</);
});

test('la matriz: «Tendencia: si baja, a más volumen se cobra menos»', () => {
  assert.match(LEIDO, /<b>Tendencia<\/b> dibuja la recta del precio contra el volumen: si baja, a más volumen se cobra menos/);
  const t = M.tendencia([{ x: 10, indice: 110 }, { x: 100, indice: 100 }, { x: 1000, indice: 90 }, { x: 50, indice: 103 }]);
  assert.ok(t.b < 0, 'pendiente negativa');
  cerca(M.tendencia([{ x: 10, indice: 110 }, { x: 100, indice: 100 }, { x: 1000, indice: 90 }, { x: 10000, indice: 80 }]).porDiezVeces, -10);
});
