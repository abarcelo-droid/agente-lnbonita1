// src/servicios/sg_precios_parametros.js
// ══ COMPARADOR DE PRECIOS · LO QUE EL INFORME NO TRAE (V1165) ══════════════════════
//
// Dos cosas que hacen falta para comparar bien y que el «Informe de ventas» no dice:
//
// 1. LOS KILOS DE CADA BULTO. El Mercado Central publica el precio POR KILO; nosotros
//    vendemos por bulto. Para ponerlos uno al lado del otro hay que saber cuántos kilos
//    lleva el bulto de cada producto. Casi siempre está escrito en la descripción («CAJA
//    5 KG.», «10 KG CAJA»): se propone eso, y el usuario lo confirma o lo corrige. Lo
//    corregido manda sobre lo propuesto.
//
// 2. LAS CONDICIONES DE CADA CLIENTE, para el precio de bolsillo: la comisión que se le
//    reconoce, el flete que pagamos nosotros, los días que tarda en pagar, las
//    bonificaciones y las mermas. El precio de la factura no es lo que queda: un cliente
//    que paga 5% más y tarda 90 días en pagar puede dejar menos que uno que paga justo y
//    al contado. Sin cargar, valen cero y el precio de bolsillo es el de la factura.
//
// 3. EL ACUERDO COMERCIAL DE CADA CADENA (V1175). Pablo, 19/12/2026: «en el cluster supermercados necesito
//    que me permitas poner descuentos por acuerdos comerciales. Cada cadena tiene un descuento distinto: si el
//    acuerdo comercial es 7%, el precio que debés mostrarme es el precio descontando un 7%, que es lo que
//    realmente terminamos cobrando». Es una condición más del cliente (acuerdo_pct), pero a diferencia de las
//    otras NO espera a la herramienta de bolsillo: se descuenta de cada renglón en cuanto sale de la base
//    (aplicarAcuerdo), así el mapa, los promedios, las herramientas, la ficha y la foto ven el precio cobrado.
//
// 4. LA EQUIVALENCIA DE CADA PRODUCTO (V1176). Pablo, 27/12/2026: «hay productos que están puestos por
//    "unidad" los precios de sistema, pero yo necesito verlo por caja. Agregame un botón en cada producto
//    para hacer una Equivalencia (EQ): el precio se multiplica o divide "x" cantidad de veces (yo lo
//    parametrizo producto por producto) para que sea comparable con el resto. El melón por unidad lo puedo
//    multiplicar por 7 y me queda el precio por caja; debés recordarlo para ese producto en las
//    comparaciones». Es del PRODUCTO —la pareja (familia, producto) tal cual la del renglón del mapa— y se
//    aplica, como el acuerdo, a cada renglón en cuanto sale de la base (aplicarEquivalencia).
//
//    LOS BULTOS VAN AL REVÉS QUE EL PRECIO, Y LA PLATA NO SE TOCA. 3.304 unidades a $ 5.300 con ×7 son 472
//    cajas a $ 37.100: lo cobrado es lo mismo. Multiplicar sólo el precio dejaría al producto pesando siete
//    veces de más en cada promedio pesado por bultos y en el volumen de cada columna, y el total de un remito
//    ya no sería el del papel.
//
// Son datos del NEGOCIO, no de cada usuario: los ve todo el que mira el comparador y los
// cambia el que puede operar (PUT). Sin FK hacia otras tablas (regla del repo).
//
// Las funciones reciben el handle de la base: la ruta les pasa el de db.js y los tests uno
// de node:sqlite en memoria.

export function crearTablasParametros(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sg_precios_kg (
      item TEXT PRIMARY KEY,               -- 'FAMILIA|PRODUCTO', la misma clave que el renglón del mapa
      kg REAL NOT NULL,
      usuario_id INTEGER,
      actualizado_en TEXT DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS sg_precios_condiciones (
      clave TEXT PRIMARY KEY,              -- la clave del cliente (claveCliente)
      comision_pct REAL NOT NULL DEFAULT 0,
      flete_bulto REAL NOT NULL DEFAULT 0,
      dias_cobro REAL NOT NULL DEFAULT 0,
      bonif_pct REAL NOT NULL DEFAULT 0,
      merma_pct REAL NOT NULL DEFAULT 0,
      nota TEXT,
      usuario_id INTEGER,
      actualizado_en TEXT DEFAULT (datetime('now','localtime'))
    );
    CREATE TABLE IF NOT EXISTS sg_precios_condiciones_generales (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      tasa_mensual_pct REAL NOT NULL DEFAULT 0,
      usuario_id INTEGER,
      actualizado_en TEXT DEFAULT (datetime('now','localtime'))
    );
    -- V1176: la equivalencia de un producto. La pareja va en dos columnas y no en 'FAMILIA|PRODUCTO': un
    -- producto puede traer una barra en el texto, y partirlo después lo cortaría mal.
    CREATE TABLE IF NOT EXISTS sg_precios_equivalencias (
      familia TEXT NOT NULL,
      producto TEXT NOT NULL,
      op TEXT NOT NULL,                    -- 'x': el precio se multiplica; '/': se divide
      n REAL NOT NULL,                     -- por cuánto
      usuario_id INTEGER,
      actualizado_en TEXT DEFAULT (datetime('now','localtime')),
      PRIMARY KEY (familia, producto)
    );
  `);
  // V1175: el acuerdo comercial, en una base que ya tenía la tabla.
  const cols = db.prepare('PRAGMA table_info(sg_precios_condiciones)').all().map((c) => c.name);
  if (!cols.includes('acuerdo_pct')) db.exec('ALTER TABLE sg_precios_condiciones ADD COLUMN acuerdo_pct REAL NOT NULL DEFAULT 0');
}

// ── LOS KILOS, LEÍDOS DE LA DESCRIPCIÓN ─────────────────────────────────────────────
// «CAJA 5 KG.» → 5; «10 KG CAJA» → 10; «X 18 KG» → 18; «CAJA 8,5 KG» → 8,5. Primero el
// envase (es cómo se remitió), después el producto. Si no dice, null: lo carga el usuario.
// Un número suelto NO alcanza: «LNB 10 CUBETAS» son diez cubetas, no diez kilos.
export function kgDeTexto(...textos) {
  for (const t of textos) {
    const m = /(\d+(?:[.,]\d+)?)\s*(?:KGS?|KILOS?|K)\b\.?/i.exec(String(t || ''));
    if (m) {
      const v = Number(m[1].replace(',', '.'));
      if (v > 0 && v <= 2000) return v;
    }
  }
  return null;
}

const NUM = (v) => (v === '' || v == null ? null : Number(v));

// Los productos con sus kilos: lo guardado, o lo propuesto si no se guardó nada.
// productos: [{ item, envases: [{ envase, q }] }] (el envase más usado primero).
export function kgPorItem(db, productos) {
  const guardado = new Map(db.prepare('SELECT item, kg FROM sg_precios_kg').all().map((r) => [r.item, Number(r.kg)]));
  return productos.map((p) => {
    const [familia, producto] = String(p.item).split('|');
    let propuesto = null;
    for (const e of p.envases || []) { propuesto = kgDeTexto(e.envase, producto); if (propuesto) break; }
    if (propuesto == null) propuesto = kgDeTexto(producto);
    const g = guardado.has(p.item) ? guardado.get(p.item) : null;
    return { item: p.item, familia, producto, envase: ((p.envases || [])[0] || {}).envase || '', q: p.q || 0,
      kg: g != null ? g : propuesto, guardado: g, propuesto, origen: g != null ? 'cargado' : propuesto != null ? 'descripcion' : 'falta' };
  });
}
export function mapaKg(db) {
  return new Map(db.prepare('SELECT item, kg FROM sg_precios_kg').all().map((r) => [r.item, Number(r.kg)]));
}

// Guarda lo que vino. kg vacío o 0 = «volver a lo propuesto» (se borra lo cargado).
export function guardarKg(db, items, usuarioId) {
  if (!Array.isArray(items)) return { error: 'Falta la lista de productos' };
  if (items.length > 2000) return { error: 'Son demasiados productos de una vez' };
  const limpio = [];
  for (const it of items) {
    const item = String((it && it.item) || '').trim();
    if (!item || !item.includes('|') || item.length > 400) return { error: 'Hay un producto que no se reconoce' };
    const kg = NUM(it.kg);
    if (kg != null && !(Number.isFinite(kg) && kg >= 0 && kg <= 2000)) return { error: 'Los kilos de ' + item.replace('|', ' · ') + ' no son un número válido (0 a 2.000)' };
    limpio.push({ item, kg });
  }
  const ins = db.prepare(`INSERT INTO sg_precios_kg (item, kg, usuario_id, actualizado_en) VALUES (?,?,?, datetime('now','localtime'))
    ON CONFLICT(item) DO UPDATE SET kg = excluded.kg, usuario_id = excluded.usuario_id, actualizado_en = excluded.actualizado_en`);
  const del = db.prepare('DELETE FROM sg_precios_kg WHERE item = ?');
  let guardados = 0, borrados = 0;
  for (const x of limpio) {
    if (x.kg == null || x.kg === 0) borrados += del.run(x.item).changes;
    else { ins.run(x.item, x.kg, usuarioId || null); guardados++; }
  }
  return { guardados, borrados };
}

// ── LAS CONDICIONES DE CADA CLIENTE ─────────────────────────────────────────────────
export const ACUERDO_MAX = 60;
// `corto` es el título de la columna en la ventana: «Bonificaciones (%)» no entra en una columna
// angosta y se cortaba. El nombre entero y qué va quedan en el globito del título.
export const CAMPOS_CONDICION = [
  { id: 'acuerdo_pct', t: 'Acuerdo comercial', corto: 'Acuerdo (%)', u: '%', min: 0, max: ACUERDO_MAX, d: 'El descuento del acuerdo comercial con la cadena. Ya está descontado del precio en todo el comparador.' },
  { id: 'comision_pct', t: 'Comisión', corto: 'Comisión (%)', u: '%', min: 0, max: 60, d: 'Lo que se le reconoce al cliente sobre lo vendido (consignación).' },
  { id: 'flete_bulto', t: 'Flete por bulto', corto: 'Flete ($ por bulto)', u: '$', min: 0, max: 1e7, d: 'Lo que nos cuesta a nosotros llevarle cada bulto. Si el flete lo paga el cliente, cero.' },
  { id: 'dias_cobro', t: 'Días de cobro', corto: 'Días de cobro', u: 'días', min: 0, max: 365, d: 'Desde que sale la mercadería hasta que entra la plata.' },
  { id: 'bonif_pct', t: 'Bonificaciones', corto: 'Bonif. (%)', u: '%', min: 0, max: 60, d: 'Descuentos o notas de crédito que no están en el precio del informe.' },
  { id: 'merma_pct', t: 'Mermas', corto: 'Mermas (%)', u: '%', min: 0, max: 60, d: 'Lo que vuelve o se pierde y no se cobra.' },
];

export function leerCondiciones(db) {
  const por = new Map(db.prepare('SELECT * FROM sg_precios_condiciones').all().map((r) => [r.clave, r]));
  const g = db.prepare('SELECT * FROM sg_precios_condiciones_generales WHERE id = 1').get() || { tasa_mensual_pct: 0 };
  return { porCliente: por, tasaMensualPct: Number(g.tasa_mensual_pct) || 0, generales: g };
}

// condiciones: [{ clave, comision_pct, flete_bulto, dias_cobro, bonif_pct, merma_pct, nota }]
// Todo en cero (y sin nota) = sin condiciones: se borra la fila.
export function guardarCondiciones(db, { condiciones, tasa_mensual_pct } = {}, usuarioId) {
  const lista = Array.isArray(condiciones) ? condiciones : [];
  if (lista.length > 2000) return { error: 'Son demasiados clientes de una vez' };
  const filas = [];
  for (const c of lista) {
    const clave = String((c && c.clave) || '').trim();
    if (!clave || clave.length > 300) return { error: 'Hay un cliente que no se reconoce' };
    const f = { clave, nota: String((c && c.nota) || '').trim().slice(0, 300) || null };
    for (const k of CAMPOS_CONDICION) {
      const v = NUM(c[k.id]);
      if (v != null && !(Number.isFinite(v) && v >= k.min && v <= k.max)) {
        return { error: k.t + ' de ' + clave + ': tiene que ser un número entre ' + k.min + ' y ' + k.max };
      }
      f[k.id] = v || 0;
    }
    filas.push(f);
  }
  let tasa = null;
  if (tasa_mensual_pct !== undefined) {
    tasa = NUM(tasa_mensual_pct);
    if (tasa == null) tasa = 0;
    if (!(Number.isFinite(tasa) && tasa >= 0 && tasa <= 50)) return { error: 'La tasa mensual tiene que ser un número entre 0 y 50' };
  }
  // Las columnas salen de CAMPOS_CONDICION: un campo nuevo (V1175, el acuerdo) no puede quedar afuera del
  // INSERT y borrarse en silencio la próxima vez que alguien guarde la ventana de condiciones.
  const ids = CAMPOS_CONDICION.map((k) => k.id);
  const ins = db.prepare(`INSERT INTO sg_precios_condiciones
      (clave, ${ids.join(', ')}, nota, usuario_id, actualizado_en)
      VALUES (?, ${ids.map(() => '?').join(', ')}, ?, ?, datetime('now','localtime'))
    ON CONFLICT(clave) DO UPDATE SET ${ids.map((c) => c + ' = excluded.' + c).join(', ')},
      nota = excluded.nota, usuario_id = excluded.usuario_id, actualizado_en = excluded.actualizado_en`);
  const del = db.prepare('DELETE FROM sg_precios_condiciones WHERE clave = ?');
  let guardados = 0, borrados = 0;
  for (const f of filas) {
    const vacio = CAMPOS_CONDICION.every((k) => !f[k.id]) && !f.nota;
    if (vacio) borrados += del.run(f.clave).changes;
    else { ins.run(f.clave, ...ids.map((c) => f[c]), f.nota, usuarioId || null); guardados++; }
  }
  if (tasa != null) {
    db.prepare(`INSERT INTO sg_precios_condiciones_generales (id, tasa_mensual_pct, usuario_id, actualizado_en)
      VALUES (1, ?, ?, datetime('now','localtime'))
      ON CONFLICT(id) DO UPDATE SET tasa_mensual_pct = excluded.tasa_mensual_pct, usuario_id = excluded.usuario_id,
        actualizado_en = excluded.actualizado_en`).run(tasa, usuarioId || null);
  }
  return { guardados, borrados, tasa_mensual_pct: tasa };
}

// ── EL ACUERDO COMERCIAL (V1175) ────────────────────────────────────────────────────
// El acuerdo de cada cliente que tiene uno: Map clave → %. Una base sin la tabla (la ruta del mapa
// puede arrancar antes que la del análisis) no tiene acuerdos.
export function acuerdosDe(db) {
  try {
    return new Map(db.prepare('SELECT clave, acuerdo_pct FROM sg_precios_condiciones WHERE acuerdo_pct > 0').all()
      .map((r) => [r.clave, Number(r.acuerdo_pct)]));
  } catch (e) { return new Map(); }
}

const r2 = (v) => Math.round(v * 100) / 100;

// Descuenta el acuerdo de cada renglón, EN EL LUGAR: el precio y el total pasan a ser lo cobrado. Se
// guardan los de lista (precio_lista, total_lista) y el % (acuerdo_pct), para poder decir de dónde salió
// el número. Un renglón sin precio queda sin precio: no hay nada que descontar.
export function aplicarAcuerdo(filas, acuerdos) {
  if (!acuerdos || !acuerdos.size) return filas;
  for (const f of filas) {
    const pct = acuerdos.get(f.clave);
    if (!pct) continue;
    const k = 1 - pct / 100;
    f.acuerdo_pct = pct;
    f.precio_lista = f.precio;
    f.total_lista = f.total;
    if (Number(f.precio) > 0) f.precio = r2(Number(f.precio) * k);
    if (Number(f.total) > 0) f.total = r2(Number(f.total) * k);
  }
  return filas;
}

// Guarda SÓLO el acuerdo de un cliente: las otras condiciones quedan como estaban. Cero lo saca, y si el
// cliente se queda sin ninguna condición, la fila se borra (como en guardarCondiciones).
export function guardarAcuerdo(db, { clave, pct } = {}, usuarioId) {
  const k = String(clave || '').trim();
  if (!k || k.length > 300) return { error: 'Falta el cliente' };
  if (!db.prepare('SELECT 1 AS si FROM sg_precios_remitos WHERE clave = ? LIMIT 1').get(k)) return { error: 'Ese cliente no está en lo cargado' };
  const v = pct === '' || pct == null ? 0 : Number(String(pct).replace(',', '.'));
  if (!(Number.isFinite(v) && v >= 0 && v <= ACUERDO_MAX)) return { error: 'El acuerdo comercial tiene que ser un número entre 0 y ' + ACUERDO_MAX + ' (%)' };
  const pctOk = r2(v);
  db.prepare(`INSERT INTO sg_precios_condiciones (clave, acuerdo_pct, usuario_id, actualizado_en)
      VALUES (?, ?, ?, datetime('now','localtime'))
    ON CONFLICT(clave) DO UPDATE SET acuerdo_pct = excluded.acuerdo_pct, usuario_id = excluded.usuario_id,
      actualizado_en = excluded.actualizado_en`).run(k, pctOk, usuarioId || null);
  const f = db.prepare('SELECT * FROM sg_precios_condiciones WHERE clave = ?').get(k);
  if (f && CAMPOS_CONDICION.every((c) => !Number(f[c.id])) && !f.nota) db.prepare('DELETE FROM sg_precios_condiciones WHERE clave = ?').run(k);
  return { clave: k, acuerdo_pct: pctOk };
}

// ── LA EQUIVALENCIA DE CADA PRODUCTO (V1176) ────────────────────────────────────────
// Por cuánto se multiplica o se divide: de 0,01 a 1.000. ×1 (o ÷1) no cambia nada: es «sin equivalencia».
export const EQ_MIN = 0.01;
export const EQ_MAX = 1000;
// El factor del PRECIO: ×7 → 7, ÷2 → 0,5. Los bultos se dividen por él (y los kilos de un bulto se multiplican).
export function factorEq(op, n) { return op === '/' ? 1 / Number(n) : Number(n); }
const claveEq = (familia, producto) => String(familia) + '\u0001' + String(producto);

// La equivalencia de cada producto que tiene una: Map → { familia, producto, op, n }. Una base sin la tabla no
// tiene ninguna (la ruta del mapa puede arrancar antes que la del análisis).
export function equivalenciasDe(db) {
  try {
    const m = new Map();
    for (const r of db.prepare('SELECT familia, producto, op, n FROM sg_precios_equivalencias').all()) {
      const n = Number(r.n);
      if (n > 0 && n !== 1) m.set(claveEq(r.familia, r.producto), { familia: r.familia, producto: r.producto, op: r.op === '/' ? '/' : 'x', n });
    }
    return m;
  } catch (e) { return new Map(); }
}
// La de un producto, buscada por su texto tal cual (nunca partiendo 'FAMILIA|PRODUCTO': un producto puede
// traer una barra). null si no tiene.
export function eqDe(eqs, familia, producto) {
  return (eqs && eqs.get(claveEq(familia, producto))) || null;
}

// Pasa cada renglón de un producto con equivalencia a su unidad de comparar, EN EL LUGAR: el precio (y el de
// lista, si hubo acuerdo) por el factor; los bultos divididos por él; el total, igual. Guarda cómo era sin la
// equivalencia (cantidad_orig: los bultos del remito; precio_orig: su precio por bulto, con el acuerdo ya
// descontado si el cliente tiene uno, como todo precio del comparador) y la equivalencia (eq_op, eq_n), para
// poder mostrar el remito y decir de dónde salió el número. Un renglón sin precio sigue sin precio, pero sus
// bultos también se pasan.
//
// Los bultos van SIN redondear: 10 ÷ 7 redondeado a seis decimales es 1,428571, y catorce de ésos suman
// 19,999994 en vez de 20, justo debajo del mínimo de «poca base». El precio va a centavos, como siempre, pero un
// precio que es de verdad no se vuelve cero por redondear: eso lo haría «sin precio».
// Un renglón que ya pasó por acá no se vuelve a pasar: convertido dos veces sería ×49.
export function aplicarEquivalencia(filas, eqs) {
  if (!eqs || !eqs.size) return filas;
  for (const f of filas) {
    if (f.eq_op) continue;
    const e = eqs.get(claveEq(f.familia, f.producto));
    if (!e) continue;
    const k = factorEq(e.op, e.n);
    f.eq_op = e.op;
    f.eq_n = e.n;
    f.cantidad_orig = f.cantidad;
    f.precio_orig = f.precio;
    f.cantidad = (Number(f.cantidad) || 0) / k;
    if (Number(f.precio) > 0) f.precio = centavosSinCero(Number(f.precio) * k);
    if (Number(f.precio_lista) > 0) f.precio_lista = centavosSinCero(Number(f.precio_lista) * k);
  }
  return filas;
}
function centavosSinCero(v) { const c = r2(v); return c > 0 ? c : v; }

// Todo lo que lee renglones del comparador pasa por acá: primero el acuerdo del cliente, después la equivalencia
// del producto (el orden da igual, los dos multiplican). Un solo lugar, para que ninguna lectura nueva se olvide
// de una de las dos.
export function prepararFilas(db, filas) {
  return aplicarEquivalencia(aplicarAcuerdo(filas, acuerdosDe(db)), equivalenciasDe(db));
}

// LOS BULTOS QUE SE SUMAN EN SQL. La lista de clientes del mapa, la de los clusters y la de las condiciones suman
// la cantidad cruda de cada cliente; con una equivalencia, esos bultos tienen que ser los mismos que ve el mapa:
// si no, el cliente que se lleva melón por unidad aparece siete veces más grande en la lista que en el mapa. Esto
// dice cuánto hay que sumarle (o restarle) a lo crudo de cada cliente. Una sola lectura, de los productos que
// tienen equivalencia, y ninguna si no hay. Va con un JOIN contra la tabla y no con un «(familia = ? AND
// producto = ?) OR …» por equivalencia: con mil, ese OR pasa la profundidad que SQLite le deja a una expresión, y
// entonces no abriría ni el mapa.
export function ajusteBultosPorCliente(db) {
  const eqs = equivalenciasDe(db), aj = new Map();
  if (!eqs.size) return aj;
  const filas = db.prepare(`SELECT r.clave, r.familia, r.producto, SUM(r.cantidad) AS q FROM sg_precios_remitos r
      JOIN sg_precios_equivalencias e ON e.familia = r.familia AND e.producto = r.producto
      GROUP BY r.clave, r.familia, r.producto`).all();
  for (const r of filas) {
    const e = eqDe(eqs, r.familia, r.producto);
    if (!e) continue;
    const q = Number(r.q) || 0;
    aj.set(r.clave, (aj.get(r.clave) || 0) + q / factorEq(e.op, e.n) - q);
  }
  return aj;
}
// Los bultos crudos de cada cliente más su ajuste, y la lista vuelta a ordenar de más a menos (a igual volumen, el
// orden que traía). Para las tres listas de arriba.
export function bultosConEquivalencia(lista, aj, campo = 'bultos') {
  if (!aj || !aj.size) return lista;
  for (const c of lista) {
    const d = aj.get(c.clave);
    if (d) c[campo] = Math.round(((Number(c[campo]) || 0) + d) * 1e6) / 1e6;
  }
  return lista.map((c, i) => ({ c, i })).sort((a, b) => ((Number(b.c[campo]) || 0) - (Number(a.c[campo]) || 0)) || (a.i - b.i))
    .map((x) => x.c);
}

// Las equivalencias cargadas, para la ventana: la lista entera, por familia y producto.
export function listaEquivalencias(db) {
  try {
    return db.prepare('SELECT familia, producto, op, n, actualizado_en FROM sg_precios_equivalencias ORDER BY familia, producto').all()
      .filter((r) => Number(r.n) > 0 && Number(r.n) !== 1)
      .map((r) => ({ familia: r.familia, producto: r.producto, op: r.op === '/' ? '/' : 'x', n: Number(r.n), actualizado_en: r.actualizado_en || null }));
  } catch (e) { return []; }
}

// Guarda la equivalencia de UN producto. n vacío, 0 o 1 la saca.
// La familia y el producto llegan como TEXTO, el de los renglones (como en los artículos de interés): una lista o
// un objeto no es un producto. Para PONER una, el producto tiene que estar en lo cargado, letra por letra: si no,
// no cambiaría nada y no se vería en ningún renglón. Para SACARLA no: una carga nueva puede haber dejado afuera
// al producto, y su equivalencia tiene que poder irse igual.
export function guardarEquivalencia(db, { familia, producto, op, n } = {}, usuarioId) {
  const txt = (s) => (s == null ? '' : typeof s === 'string' ? s.trim() : null);
  const fam = txt(familia), prod = txt(producto);
  if (fam === null || prod === null) return { error: 'Hay un producto que no se reconoce' };
  if (!fam || !prod || fam.length > 200 || prod.length > 300) return { error: 'Falta el producto' };
  const o = op === '/' || op === '÷' ? '/' : op === 'x' || op === '×' || op === '*' || op == null || op === '' ? 'x' : null;
  if (!o) return { error: 'La equivalencia multiplica o divide el precio' };
  const v = n === '' || n == null ? 0 : typeof n === 'number' || typeof n === 'string' ? Number(String(n).trim().replace(',', '.')) : NaN;
  if (!Number.isFinite(v) || v < 0 || (v > 0 && (v < EQ_MIN || v > EQ_MAX))) {
    return { error: 'La equivalencia tiene que ser un número entre 0,01 y 1.000' };
  }
  const nOk = Math.round(v * 10000) / 10000;
  if (!nOk || nOk === 1) {
    db.prepare('DELETE FROM sg_precios_equivalencias WHERE familia = ? AND producto = ?').run(fam, prod);
    return { familia: fam, producto: prod, op: null, n: null };
  }
  if (!db.prepare('SELECT 1 AS si FROM sg_precios_remitos WHERE familia = ? AND producto = ? LIMIT 1').get(fam, prod)) {
    return { error: 'Ese producto no está en lo cargado' };
  }
  db.prepare(`INSERT INTO sg_precios_equivalencias (familia, producto, op, n, usuario_id, actualizado_en)
      VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
    ON CONFLICT(familia, producto) DO UPDATE SET op = excluded.op, n = excluded.n, usuario_id = excluded.usuario_id,
      actualizado_en = excluded.actualizado_en`).run(fam, prod, o, nOk, usuarioId || null);
  return { familia: fam, producto: prod, op: o, n: nOk };
}
