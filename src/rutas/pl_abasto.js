// src/rutas/pl_abasto.js
// ══ P&L ABASTO ═══════════════════════════════════════════════════════════════════
//
// Pablo, 12/9/2026: «dentro de Informes vamos a agregar un submódulo que se llama P&L
// Abasto. ¿Qué es? Básicamente un cuadro de resultados... voy a subir un Excel con el
// libro diario que nos trae el otro sistema para poder ir llevando los resultados de la
// empresa por aquí».
//
// LA FUENTE ES EL LIBRO DIARIO DEL OTRO SISTEMA, no la contabilidad de este panel. La
// pantalla lee el Excel y manda los renglones; acá se guardan, y cada carga REEMPLAZA el
// período que trae el archivo, de su primera a su última fecha. Así sirve igual un diario
// acumulado del año que uno de un solo día: lo que no está en el archivo no se toca.
//
// EL IMPORTE DE UNA CUENTA EN UN MES ES HABER − DEBE. Los ingresos quedan positivos y los
// gastos negativos, y todos los subtotales del cuadro son sumas.
//
// El nivel lo decide exigirNivel por la dirección (/api/pl-abasto, declarada en
// ensure_api_prefijos.js y con la lectura controlada en permisos.js): 'ver' mira; subir
// el diario, guardar los rubros y cargar o corregir un ajuste manual pide 'operar'; volver
// los rubros a los de por defecto y eliminar un ajuste, 'anular'.
import express from 'express';
import db from '../servicios/db.js';
import { RUBROS, SIN_ASIGNAR, esRubro, esCuentaDeResultado, rubroPorDefecto, validarCarga,
  avisosDeReemplazo, asientosSinPareja, validarAjuste, TIPOS_DOLAR, esTipoDolar, promedioMensual,
  validarCotizaciones, validarGuias } from '../servicios/pl_abasto.js';

const router = express.Router();

// Mismo requireAuth que el resto de los routers, letra por letra.
function requireAuth(req, res, next) {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.status(401).json({ ok: false, error: 'No autenticado' });
  try {
    req.user = JSON.parse(cookie);
    next();
  } catch (e) { res.status(401).json({ ok: false, error: 'Sesión inválida' }); }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS pl_abasto_cargas (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    archivo      TEXT,
    desde        TEXT NOT NULL,
    hasta        TEXT NOT NULL,
    renglones    INTEGER NOT NULL DEFAULT 0,
    reemplazados INTEGER NOT NULL DEFAULT 0,
    debe         REAL NOT NULL DEFAULT 0,
    haber        REAL NOT NULL DEFAULT 0,
    usuario_id   INTEGER,
    creado_en    TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_movimientos (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    carga_id  INTEGER,
    fecha     TEXT NOT NULL,
    mes       TEXT NOT NULL,
    asiento   TEXT,
    cuenta    TEXT NOT NULL,
    debe      REAL NOT NULL DEFAULT 0,
    haber     REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_pla_mov_mes_cuenta ON pl_abasto_movimientos(mes, cuenta);
  CREATE INDEX IF NOT EXISTS idx_pla_mov_fecha      ON pl_abasto_movimientos(fecha);
  CREATE INDEX IF NOT EXISTS idx_pla_mov_asiento    ON pl_abasto_movimientos(asiento);
  CREATE TABLE IF NOT EXISTS pl_abasto_cuentas (
    cuenta TEXT PRIMARY KEY,
    nombre TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_rubros (
    cuenta         TEXT PRIMARY KEY,
    rubro          TEXT NOT NULL,
    modificado_por INTEGER,
    modificado_en  TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_ajustes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    rubro          TEXT NOT NULL,
    nombre         TEXT NOT NULL,
    creado_por     INTEGER,
    creado_en      TEXT DEFAULT (datetime('now','localtime')),
    modificado_por INTEGER,
    modificado_en  TEXT,
    eliminado_por  INTEGER,
    eliminado_en   TEXT,
    -- V1157. 'guias': sus importes NO se cargan a mano, salen de las guías sin comprobante.
    fuente         TEXT
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_ajuste_meses (
    ajuste_id INTEGER NOT NULL,
    mes       TEXT NOT NULL,
    importe   REAL NOT NULL,
    PRIMARY KEY (ajuste_id, mes)
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_cotizaciones (
    mes            TEXT PRIMARY KEY,
    cotizacion     REAL NOT NULL,   -- la que se USA para convertir ese mes
    origen         TEXT NOT NULL,   -- 'manual' (confirmada a mano) | 'mercado'
    tipo           TEXT,
    -- LO QUE PROPONE EL MERCADO, aparte de lo confirmado (V1071). Antes se guardaba un solo
    -- número: al cargar uno a mano se perdía el del mercado y no había con qué compararlo ni
    -- con qué volver. Ahora traer del mercado actualiza SIEMPRE el propuesto, aunque el mes
    -- esté confirmado a mano.
    propuesto      REAL,
    propuesto_tipo TEXT,
    propuesto_en   TEXT,
    modificado_por INTEGER,
    modificado_en  TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_ventas_extra (
    cuenta         TEXT PRIMARY KEY,
    modificado_por INTEGER,
    modificado_en  TEXT DEFAULT (datetime('now','localtime'))
  );
  -- V1155. Los asientos que no balancean y que ya se le reclamaron al otro sistema. La clave es
  -- número + fecha —la misma que identifica un asiento en todo el módulo— y no la carga: cada
  -- carga reemplaza los renglones, y la marca tiene que sobrevivir a que se vuelva a subir el
  -- diario. Si el otro sistema corrige el asiento, deja de aparecer en No balancea y la marca
  -- queda dormida sin molestar.
  CREATE TABLE IF NOT EXISTS pl_abasto_reclamos (
    asiento        TEXT NOT NULL,
    fecha          TEXT NOT NULL,
    usuario_id     INTEGER,
    usuario_nombre TEXT,
    creado_en      TEXT DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (asiento, fecha)
  );
  -- V1157. LA MERCADERÍA SIN PRECIO FIJADO: el listado «Guías pendientes de comprobantes» del
  -- otro sistema. Cada carga REEMPLAZA las guías del período de su encabezado (Desde / Hasta), y
  -- el ajuste marcado con fuente = 'guias' toma de acá sus importes, mes por mes, en negativo.
  CREATE TABLE IF NOT EXISTS pl_abasto_guias_cargas (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    archivo        TEXT,
    empresa        TEXT,
    desde          TEXT NOT NULL,
    hasta          TEXT NOT NULL,
    guias          INTEGER NOT NULL DEFAULT 0,
    reemplazadas   INTEGER NOT NULL DEFAULT 0,
    total          REAL NOT NULL DEFAULT 0,
    pendiente      REAL NOT NULL DEFAULT 0,
    usuario_id     INTEGER,
    usuario_nombre TEXT,
    creado_en      TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS pl_abasto_guias (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    carga_id  INTEGER,
    proveedor TEXT NOT NULL,
    guia      TEXT,
    linea     TEXT,
    fecha     TEXT NOT NULL,
    mes       TEXT NOT NULL,
    producto  TEXT,
    cantidad  REAL NOT NULL DEFAULT 0,
    resto     REAL NOT NULL DEFAULT 0,
    precio    REAL NOT NULL DEFAULT 0,
    importe   REAL NOT NULL DEFAULT 0,
    pendiente REAL NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_pla_guias_fecha ON pl_abasto_guias(fecha);
  CREATE INDEX IF NOT EXISTS idx_pla_guias_mes   ON pl_abasto_guias(mes);
  -- V1163. LO SIN PRECIO QUE YA SE HABLÓ CON EL PROVEEDOR: una marca por proveedor y por mes.
  -- Va por NOMBRE y mes, no por guía, porque cada listado nuevo borra y vuelve a escribir las
  -- guías del período y la marca tiene que sobrevivir. Guarda cuántos renglones sin precio había
  -- al revisarlo: si después aparecen más, la marca deja de valer y el aviso vuelve.
  CREATE TABLE IF NOT EXISTS pl_abasto_guias_revisadas (
    proveedor      TEXT NOT NULL,
    mes            TEXT NOT NULL,
    renglones      INTEGER NOT NULL DEFAULT 0,
    usuario_id     INTEGER,
    usuario_nombre TEXT,
    creado_en      TEXT DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (proveedor, mes)
  );
  -- V1159. LOS MOVIMIENTOS MANDADOS A UN AJUSTE desde la ventana de asientos («↩ A ajuste»): un
  -- gasto que no es de esta sociedad, o es compartido con otra. El ajuste con fuente =
  -- 'movimientos' de su rubro toma de acá sus importes: cada renglón con el signo CONTRARIO al
  -- que tiene en el cuadro. El renglón se identifica por asiento + fecha + cuenta + debe + haber,
  -- no por el id del movimiento: cada carga del diario reemplaza los renglones y les cambia el id.
  CREATE TABLE IF NOT EXISTS pl_abasto_ajuste_envios (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ajuste_id      INTEGER NOT NULL,
    asiento        TEXT NOT NULL,
    fecha          TEXT NOT NULL,
    cuenta         TEXT NOT NULL,
    debe           REAL NOT NULL DEFAULT 0,
    haber          REAL NOT NULL DEFAULT 0,
    mes            TEXT NOT NULL,
    importe        REAL NOT NULL,
    usuario_id     INTEGER,
    usuario_nombre TEXT,
    creado_en      TEXT DEFAULT (datetime('now','localtime')),
    UNIQUE (asiento, fecha, cuenta, debe, haber)
  );
  -- V1161. LAS REGLAS: «todo lo que esté registrado de igual manera, mandarlo al ajuste». Una
  -- regla es una CUENTA y, opcional, la OTRA cuenta que tiene que tener el mismo asiento —el
  -- proveedor—. Sin contra, es la cuenta entera. Entra sola en todos los meses cargados y en los
  -- que vengan, con el signo contrario, en el ajuste de su rubro.
  CREATE TABLE IF NOT EXISTS pl_abasto_ajuste_reglas (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    ajuste_id      INTEGER NOT NULL,
    cuenta         TEXT NOT NULL,
    contra         TEXT,
    creado_por     INTEGER,
    usuario_nombre TEXT,
    creado_en      TEXT DEFAULT (datetime('now','localtime')),
    eliminado_por  INTEGER,
    eliminado_en   TEXT
  );
`);

// LOS TÍTULOS CAMBIARON (V1056). Una clasificación guardada con un título que ya no existe
// —«otros»— se borra, y la cuenta vuelve a su título por defecto, que para un gasto es ninguno:
// no suma y se ve en la lista sin etiqueta. Un ajuste manual, en cambio, no puede quedar sin
// título, porque dejaría de sumar sin que nadie lo vea: pasa a costos variables, donde iba el
// gasto genérico, y el resultado neto no se mueve.
function migrarTitulos(db) {
  const validos = RUBROS.map((r) => r.k);
  const q = validos.map(() => '?').join(',');
  const rubros = db.prepare(`DELETE FROM pl_abasto_rubros WHERE rubro NOT IN (${q}, ?)`).run(...validos, SIN_ASIGNAR).changes;
  const ajustes = db.prepare(`UPDATE pl_abasto_ajustes SET rubro = 'costos_variables' WHERE rubro NOT IN (${q})`)
    .run(...validos).changes;
  return { rubros, ajustes };
}
migrarTitulos(db);

// LAS COLUMNAS DEL PROPUESTO, EN UNA BASE QUE YA TIENE DATOS (V1071). Molde de db_pa.js: PRAGMA
// + ALTER guardado, sin tirar nunca en el top-level —eso tumbaría el arranque del server—. Y el
// relleno: lo que hoy está marcado como traído del mercado ES una propuesta, así que se copia a
// su lugar. Las filas cargadas a mano quedan sin propuesto hasta que alguien traiga del mercado.
function migrarCotizaciones(db) {
  try {
    const cols = db.prepare('PRAGMA table_info(pl_abasto_cotizaciones)').all().map((c) => c.name);
    for (const [col, tipo] of [['propuesto', 'REAL'], ['propuesto_tipo', 'TEXT'], ['propuesto_en', 'TEXT']]) {
      if (!cols.includes(col)) db.exec(`ALTER TABLE pl_abasto_cotizaciones ADD COLUMN ${col} ${tipo}`);
    }
    db.prepare(`UPDATE pl_abasto_cotizaciones SET propuesto = cotizacion, propuesto_tipo = tipo,
        propuesto_en = modificado_en
      WHERE origen = 'mercado' AND propuesto IS NULL`).run();
  } catch (e) {
    console.error('[PL Abasto] No se pudieron migrar las cotizaciones:', e.message);
  }
}
migrarCotizaciones(db);

// LA COLUMNA fuente, EN UNA BASE QUE YA TIENE AJUSTES (V1157). Mismo molde que la de arriba.
function migrarFuenteAjustes(db) {
  try {
    const cols = db.prepare('PRAGMA table_info(pl_abasto_ajustes)').all().map((c) => c.name);
    if (!cols.includes('fuente')) db.exec('ALTER TABLE pl_abasto_ajustes ADD COLUMN fuente TEXT');
  } catch (e) {
    console.error('[PL Abasto] No se pudo agregar la fuente de los ajustes:', e.message);
  }
}
migrarFuenteAjustes(db);

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
// Los asientos de un importe, a lo sumo. Los de VENTAS de un mes son más de mil: se
// muestran los más recientes, y el total es siempre de todos.
const DETALLE_MAX = 1000;
// El Excel se baja para mandarlo a revisar, así que aguanta bastante más que la pantalla.
const EXCEL_MAX = 5000;

// ── CÓMO SE ORDENA EL DETALLE (V1076) ────────────────────────────────────────
//
// Pablo, 21/9/2026: «que permita ordenar de mayor a menor cualquiera de las columnas los
// movimientos… obviamente siempre respetando mostrar todo el asiento junto».
//
// DOS COSAS QUE NO SE PUEDEN HACER EN LA PANTALLA, y por eso el orden vive acá:
//
// 1. EL TOPE CUENTA ASIENTOS, NO RENGLONES. Recortando por renglón, el asiento número mil entra
//    partido a la mitad y «todo el asiento junto» pasa a ser mentira justo en el borde.
// 2. ORDENAR LO YA TRAÍDO SERÍA MENTIR. La consulta traía los 1.000 renglones MÁS RECIENTES; si
//    la pantalla los ordenara por importe, el primero sería «el más grande de los últimos mil»,
//    no el más grande del período —y el operador ordena por importe justamente para encontrar
//    ése—. Con el orden acá, los 1.000 que se traen son los 1.000 que corresponden.
//
// Y MANDA EL RENGLÓN, NO LA SUMA DEL ASIENTO (decisión de Pablo, 21/9): la clave de cada asiento
// es su renglón más grande en esa columna, así el primero de la lista es literalmente el importe
// más alto. Adentro del asiento los renglones van con el mismo criterio, de modo que el primer
// renglón de cada bloque baja de mayor a menor y el orden se verifica a ojo.
const ORDEN_DETALLE = {
  fecha: 'm.fecha',
  asiento: 'm.asiento',
  cuenta: "COALESCE(c.nombre, m.cuenta)",
  debe: 'm.debe',
  haber: 'm.haber',
};
// UN RENGLÓN SIN NÚMERO DE ASIENTO ES SU PROPIO GRUPO. El asiento es opcional en la carga (lo
// valida validarCarga y la columna no tiene NOT NULL): agrupando por asiento+fecha a secas, TODOS
// los renglones sin número de un mismo día se fusionarían en un bloque que no es un asiento.
const GRUPO_SQL = "CASE WHEN COALESCE(m.asiento,'') = '' THEN 'X' || m.id ELSE 'A' || m.asiento || '|' || m.fecha END";

// ── BUSCAR UN ASIENTO EN TODO EL LIBRO (V1077) ───────────────────────────────
//
// Pablo, 21/9/2026: «quiero un buscador acá también para buscar cualquier tipo de asiento, que se
// abra una ventana y me busque todo».
//
// Es OTRA cosa que la lupa del cuadro (V1074): aquélla filtra lo que se está mirando, y ésta va a
// buscar al libro entero. Y es la única que encuentra clientes y proveedores, porque esos nombres
// están en cuentas del PATRIMONIO, que no entran al cuadro.
//
// SQLite no sabe de acentos y su LOWER() sólo toca ASCII —la Ñ y las vocales acentuadas quedan
// como están—, así que se normaliza a mano con el MISMO criterio que sgNorm en la pantalla: se
// sacan los acentos de las vocales y la ñ se respeta, que es una letra del idioma. Sin esto,
// «peña» no encontraría «PEÑA» y «comision» no encontraría «Comisión».
const SIN_ACENTO = [['á', 'a'], ['é', 'e'], ['í', 'i'], ['ó', 'o'], ['ú', 'u'], ['ü', 'u'],
  ['Á', 'a'], ['É', 'e'], ['Í', 'i'], ['Ó', 'o'], ['Ú', 'u'], ['Ü', 'u'], ['Ñ', 'ñ']];
function normSql(x) {
  return 'LOWER(' + SIN_ACENTO.reduce((s, [a, b]) => `REPLACE(${s},'${a}','${b}')`, x) + ')';
}
// LAS CUENTAS SE NORMALIZAN UNA VEZ, NO UNA VEZ POR RENGLÓN. Son 873 contra 96.361: aplicarle
// los trece REPLACE a cada movimiento costaba 824 ms por búsqueda —medido con el libro real—, y
// así baja a 279. El CTE se materializa a propósito: sin eso, SQLite puede volver a calcularlo
// por fila y no se gana nada. Se llama «c» en el FROM para que las consultas de abajo sigan
// pidiendo c.nombre como si fuera la tabla.
const CUENTAS_BUSCA = `cbus AS MATERIALIZED (SELECT cuenta, nombre,
  ${normSql("nombre || ' ' || cuenta")} AS busca FROM pl_abasto_cuentas)`;
// Lo que se busca de cada renglón: el nombre de la cuenta, su número y el número de asiento. El
// número de asiento no pasa por el normalizador porque son dígitos.
const BUSCA_SQL = "(COALESCE(c.busca, LOWER(m.cuenta)) || ' ' || COALESCE(m.asiento,''))";
// Por palabras sueltas y en cualquier orden, como el resto del panel. Devuelve TODAS: el recorte
// se hace afuera, para poder decir cuántas se usaron.
function palabrasDeBusqueda(texto) {
  return SIN_ACENTO.reduce((s, [a, b]) => s.split(a).join(b), String(texto || ''))
    .toLowerCase().split(/\s+/).filter(Boolean);
}
// SEIS PALABRAS, Y SE AVISA. Cada una es otro barrido del libro entero —medido: una palabra
// tarda un tercio de lo que tardan seis—. Y como van con Y, tirar las de más AFLOJA el filtro:
// el que escribe ocho para acotar recibe MÁS asientos, no menos. Un buscador que devuelve de más
// en silencio es peor que uno que devuelve de menos, porque el de menos se nota.
const BUSCA_PALABRAS_MAX = 6;
// Los asientos sin pareja de lo que no balancea, a lo sumo. En un año entero son cientos.
const NB_MAX = 2000;
// La historia del dólar, día por día: argentinadatos.com, pública, gratis y sin clave.
const COTIZ_URL = 'https://api.argentinadatos.com/v1/cotizaciones/dolares/';
const COTIZ_TIMEOUT_MS = 20000;

function r2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function usuarioId(req) {
  return (req.user && Number(req.user.id)) || null;
}

// El rubro de cada cuenta: el que eligió Pablo o, si nadie la clasificó, el de por defecto.
function rubrosDeCuentas(db) {
  const elegidos = new Map(db.prepare('SELECT cuenta, rubro FROM pl_abasto_rubros').all()
    .map((x) => [x.cuenta, x.rubro]));
  const nombres = new Map(db.prepare('SELECT cuenta, nombre FROM pl_abasto_cuentas').all()
    .map((x) => [x.cuenta, x.nombre]));
  const rubroDe = (cuenta) => elegidos.get(cuenta) || rubroPorDefecto(cuenta, nombres.get(cuenta));
  // SÓLO VENTAS SE REPITE (V1058). Pablo, 14/9/2026: «sólo para el título VENTAS, permitime
  // repetir rubros: que un rubro esté categorizado en ventas y un subrubro más». Y que sume en
  // los dos. Una cuenta sin título, o que ya tiene VENTAS como título, no se repite.
  const extra = new Set(db.prepare('SELECT cuenta FROM pl_abasto_ventas_extra').all().map((x) => x.cuenta));
  const tambienVentas = (cuenta) => {
    const r = rubroDe(cuenta);
    return extra.has(cuenta) && r !== 'ventas' && r !== SIN_ASIGNAR ? 1 : 0;
  };
  return { elegidos, nombres, rubroDe, tambienVentas };
}

// LAS OTRAS CUENTAS DE CADA ASIENTO. El libro diario del otro sistema no trae glosa ni
// tercero: el cliente de una venta o el proveedor de un gasto están en otro renglón del
// mismo asiento, y eso es lo que se muestra.
function contrapartidas(db, filas) {
  const asientos = [...new Set(filas.map((f) => f.asiento).filter(Boolean))];
  const porAsiento = new Map();
  for (let i = 0; i < asientos.length; i += 500) {
    const lote = asientos.slice(i, i + 500);
    const q = lote.map(() => '?').join(',');
    const otras = db.prepare(`SELECT m.asiento, m.fecha, m.cuenta, COALESCE(c.nombre, m.cuenta) AS nombre
        FROM pl_abasto_movimientos m LEFT JOIN pl_abasto_cuentas c ON c.cuenta = m.cuenta
       WHERE m.asiento IN (${q})`).all(...lote);
    for (const x of otras) {
      const k = x.asiento + '|' + x.fecha;
      if (!porAsiento.has(k)) porAsiento.set(k, []);
      porAsiento.get(k).push(x);
    }
  }
  for (const f of filas) {
    const nombres = [...new Set((porAsiento.get(f.asiento + '|' + f.fecha) || [])
      .filter((x) => x.cuenta !== f.cuenta).map((x) => x.nombre))];
    f.contrapartida = nombres.slice(0, 3).join(' · ') + (nombres.length > 3 ? ' · +' + (nombres.length - 3) : '');
  }
  return filas;
}

// ── QUÉ RENGLONES ESTÁN EN UN ASIENTO QUE NO BALANCEA (V1063) ────────────────
// Pablo, 17/9/2026: «dentro del detalle de asientos, un tilde para ver los "no balancea", así
// podemos investigarlos más fácilmente».
//
// Son EXACTAMENTE los que lista la solapa No balancea, con la misma regla y la misma función:
// el día no cierra, y adentro de ese día el asiento no tiene otro que lo compense al centavo.
// Marcar sólo «debe ≠ haber» señalaría de más: un tercio de los asientos del otro sistema no
// cierran solos porque la operación viene partida en dos números, y eso no es un error.
function marcarSinPareja(db, filas) {
  for (const f of filas) f.sin_pareja = 0;
  const fechas = [...new Set(filas.map((f) => f.fecha).filter(Boolean))];
  const dias = [];
  for (let i = 0; i < fechas.length; i += 400) {
    const lote = fechas.slice(i, i + 400);
    const q = lote.map(() => '?').join(',');
    dias.push(...db.prepare(`SELECT fecha FROM pl_abasto_movimientos WHERE fecha IN (${q})
      GROUP BY fecha HAVING ABS(SUM(debe) - SUM(haber)) >= 0.005`).all(...lote).map((x) => x.fecha));
  }
  const solos = new Set();
  for (let i = 0; i < dias.length; i += 400) {
    const lote = dias.slice(i, i + 400);
    const q = lote.map(() => '?').join(',');
    const asientos = db.prepare(`SELECT asiento, fecha, ROUND(SUM(debe), 2) AS debe, ROUND(SUM(haber), 2) AS haber
      FROM pl_abasto_movimientos WHERE fecha IN (${q})
      GROUP BY asiento, fecha HAVING ABS(SUM(debe) - SUM(haber)) >= 0.005`).all(...lote);
    for (const a of asientosSinPareja(asientos).solos) solos.add(a.asiento + '|' + a.fecha);
  }
  for (const f of filas) f.sin_pareja = solos.has(f.asiento + '|' + f.fecha) ? 1 : 0;
  return filas;
}

// ── LO QUE SE VA A REEMPLAZAR ────────────────────────────────────────────────
// Cuántos renglones ya cargados borra la carga, y qué cuentas conocidas cambian de nombre:
// es lo que delata un archivo equivocado.
function reemplazo(db, desde, hasta, entran, cuentas) {
  const existentes = Number(db.prepare('SELECT COUNT(*) AS n FROM pl_abasto_movimientos WHERE fecha BETWEEN ? AND ?')
    .get(desde, hasta).n) || 0;
  const guardados = new Map(db.prepare('SELECT cuenta, nombre FROM pl_abasto_cuentas').all()
    .map((x) => [x.cuenta, x.nombre]));
  const cambian = Object.entries(cuentas || {})
    .filter(([c, n]) => guardados.has(c) && String(guardados.get(c)) !== String(n))
    .map(([c, n]) => ({ cuenta: c, antes: guardados.get(c), ahora: n }));
  return { existentes, entran: Number(entran) || 0, distintos: cambian.length, ejemplos: cambian.slice(0, 5) };
}

// ── AJUSTES MANUALES ─────────────────────────────────────────────────────────
function ajusteVivo(db, id) {
  return db.prepare('SELECT id FROM pl_abasto_ajustes WHERE id = ? AND eliminado_en IS NULL').get(Number(id)) || null;
}

// Los importes que vienen se escriben y los vacíos se borran. LOS MESES QUE NO VIENEN QUEDAN
// COMO ESTABAN: la ventana muestra los del período que se está mirando, no todos.
function escribirMesesDeAjuste(db, id, meses) {
  const up = db.prepare(`INSERT INTO pl_abasto_ajuste_meses (ajuste_id, mes, importe) VALUES (?,?,?)
    ON CONFLICT(ajuste_id, mes) DO UPDATE SET importe = excluded.importe`);
  const del = db.prepare('DELETE FROM pl_abasto_ajuste_meses WHERE ajuste_id = ? AND mes = ?');
  for (const [m, v] of Object.entries(meses)) {
    if (v == null) del.run(id, m); else up.run(id, m, v);
  }
}

// ── LA COTIZACIÓN DE CADA MES ────────────────────────────────────────────────
function cotizacionesDelPeriodo(db, desde, hasta) {
  const out = {};
  for (const x of db.prepare(`SELECT mes, cotizacion, origen, tipo, propuesto, propuesto_en
      FROM pl_abasto_cotizaciones WHERE mes BETWEEN ? AND ?`).all(desde, hasta)) {
    out[x.mes] = { cotizacion: x.cotizacion, origen: x.origen, tipo: x.tipo,
      propuesto: x.propuesto, propuesto_en: x.propuesto_en };
  }
  return out;
}

// Trae la historia del dólar elegido y le pone a cada mes con movimientos el promedio de sus
// días. LA CARGADA A MANO NO SE PISA: si alguien la fijó, es porque quiere ESE valor.
// `pedir` es fetch; los tests le pasan uno propio.
async function traerCotizaciones(db, tipo, usuario, pedir) {
  if (!esTipoDolar(tipo)) return { status: 400, body: { ok: false, error: 'Elegí qué dólar traer.' } };
  const meses = db.prepare('SELECT DISTINCT mes FROM pl_abasto_movimientos ORDER BY mes').all().map((x) => x.mes);
  if (!meses.length) return { status: 400, body: { ok: false, error: 'Todavía no hay libro diario cargado.' } };
  let dias;
  try {
    const r = await pedir(COTIZ_URL + tipo, { headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(COTIZ_TIMEOUT_MS) });
    if (!r.ok) throw new Error('respondió ' + r.status);
    dias = await r.json();
  } catch (e) {
    return { status: 502, body: { ok: false, error: 'No se pudo consultar la cotización (' + e.message
      + '). Probá de nuevo más tarde, o cargala a mano.' } };
  }
  const prom = promedioMensual(dias, meses);
  const manuales = new Set(db.prepare("SELECT mes FROM pl_abasto_cotizaciones WHERE origen = 'manual'").all()
    .map((x) => x.mes));
  // DOS SENTENCIAS, PORQUE SON DOS COSAS DISTINTAS (V1071). En un mes sin confirmar, lo traído
  // se usa Y queda como propuesta. En un mes CONFIRMADO A MANO sólo se actualiza la propuesta:
  // la cotización que se usa no se toca —es la regla de la V1055, lo de a mano gana— pero ahora
  // se puede ver contra qué se está decidiendo, y volver.
  const upMercado = db.prepare(`INSERT INTO pl_abasto_cotizaciones
      (mes, cotizacion, origen, tipo, propuesto, propuesto_tipo, propuesto_en, modificado_por, modificado_en)
      VALUES (?,?,'mercado',?,?,?,datetime('now','localtime'),?,datetime('now','localtime'))
    ON CONFLICT(mes) DO UPDATE SET cotizacion = excluded.cotizacion, origen = excluded.origen, tipo = excluded.tipo,
      propuesto = excluded.propuesto, propuesto_tipo = excluded.propuesto_tipo, propuesto_en = excluded.propuesto_en,
      modificado_por = excluded.modificado_por, modificado_en = excluded.modificado_en`);
  const upPropuesto = db.prepare(`UPDATE pl_abasto_cotizaciones
      SET propuesto = ?, propuesto_tipo = ?, propuesto_en = datetime('now','localtime')
    WHERE mes = ?`);
  let traidos = 0, propuestos = 0;
  db.transaction(() => {
    for (const [mes, v] of Object.entries(prom)) {
      if (manuales.has(mes)) { upPropuesto.run(v, tipo, mes); propuestos++; continue; }
      upMercado.run(mes, v, tipo, v, tipo, usuario);
      traidos++;
    }
  })();
  return { status: 200, body: { ok: true, data: { tipo, traidos, propuestos,
    manuales: meses.filter((m) => manuales.has(m)).length, sin_dato: meses.filter((m) => !(m in prom)) } } };
}

// Los ajustes vivos con importe en el período, cada uno con sus meses y quién lo cargó.
function ajustesDelPeriodo(db, desde, hasta) {
  const porId = new Map();
  // UN AJUSTE PENDIENTE NO TIENE MESES (V1070). El estado se DERIVA de no tener ninguna fila en
  // pl_abasto_ajuste_meses: sin columna nueva y sin migrar nada. El LEFT JOIN con el filtro de
  // mes EN EL ON es lo que deja pasar esas filas; el NOT EXISTS evita que se cuele un ajuste que
  // SÍ tiene importes pero fuera del período que se está mirando —ése sigue sin volver, como
  // hasta ahora—. Un pendiente, en cambio, se ve en TODOS los períodos: no tiene mes al que
  // pertenecer, y la gracia es justamente no perderlo de vista.
  const filas = db.prepare(`SELECT a.id, a.rubro, a.nombre, a.creado_en, a.modificado_en,
      uc.nombre AS creado_por, um.nombre AS modificado_por, m.mes, m.importe
    FROM pl_abasto_ajustes a
    LEFT JOIN pl_abasto_ajuste_meses m ON m.ajuste_id = a.id AND m.mes BETWEEN ? AND ?
    LEFT JOIN usuarios uc ON uc.id = a.creado_por
    LEFT JOIN usuarios um ON um.id = a.modificado_por
    WHERE a.eliminado_en IS NULL AND COALESCE(a.fuente, '') NOT IN ('guias', 'movimientos')
      AND (m.mes IS NOT NULL OR NOT EXISTS (SELECT 1 FROM pl_abasto_ajuste_meses t WHERE t.ajuste_id = a.id))
    ORDER BY a.id, m.mes`).all(desde, hasta);
  for (const x of filas) {
    if (!porId.has(x.id)) {
      porId.set(x.id, { id: x.id, rubro: x.rubro, nombre: x.nombre, creado_por: x.creado_por, creado_en: x.creado_en,
        modificado_por: x.modificado_por, modificado_en: x.modificado_en, meses: {}, pendiente: 0 });
    }
    if (x.mes != null) porId.get(x.id).meses[x.mes] = x.importe;
  }
  for (const a of porId.values()) if (!Object.keys(a.meses).length) a.pendiente = 1;
  // EL AJUSTE DE LAS GUÍAS (V1157) no tiene importes propios: cada mes es lo que quedó sin precio
  // fijado según la última carga, EN NEGATIVO —es costo que todavía no entró al libro—. Lo que
  // se haya cargado a mano en pl_abasto_ajuste_meses antes de vincularlo queda guardado y no se
  // usa. Se ve SIEMPRE que exista, aunque el período no tenga guías: el renglón es la puerta al
  // detalle. Pendiente (⏳) sólo mientras no se subió ningún listado.
  const g = db.prepare(`SELECT a.id, a.rubro, a.nombre, a.creado_en, a.modificado_en,
      uc.nombre AS creado_por, um.nombre AS modificado_por
    FROM pl_abasto_ajustes a
    LEFT JOIN usuarios uc ON uc.id = a.creado_por
    LEFT JOIN usuarios um ON um.id = a.modificado_por
    WHERE a.eliminado_en IS NULL AND a.fuente = 'guias' ORDER BY a.id LIMIT 1`).get();
  if (g) {
    const meses = {};
    for (const x of db.prepare(`SELECT mes, SUM(pendiente) AS p FROM pl_abasto_guias
        WHERE mes BETWEEN ? AND ? GROUP BY mes`).all(desde, hasta)) {
      const v = -r2(x.p);
      if (v) meses[x.mes] = v;
    }
    const subido = !!db.prepare('SELECT 1 FROM pl_abasto_guias_cargas LIMIT 1').get();
    porId.set(g.id, Object.assign({}, g, { meses, pendiente: subido ? 0 : 1, guias: 1 }));
  }
  // LOS DE «↩ A AJUSTE» (V1159), uno por rubro: cada mes es la suma de lo mandado de ese mes,
  // MÁS lo que entra por sus reglas (V1161). Si no tiene nada en el período, no se dibuja.
  //
  // Y DICE QUÉ DESCUENTA (V1161). Pablo, 5/12/2026: «debe especificarme ahí qué rubro es el que
  // estoy ajustando, así lo tenemos identificado». Viajan los nombres de las cuentas que tiene
  // adentro —«G - Honorarios»—: «COMPARTIDO CON OTRAS SOCIEDADES» solo no dice de qué.
  const movsAj = db.prepare(`SELECT a.id, a.rubro, a.nombre, a.creado_en, a.modificado_en,
      uc.nombre AS creado_por, um.nombre AS modificado_por
    FROM pl_abasto_ajustes a
    LEFT JOIN usuarios uc ON uc.id = a.creado_por
    LEFT JOIN usuarios um ON um.id = a.modificado_por
    WHERE a.eliminado_en IS NULL AND a.fuente = 'movimientos' ORDER BY a.id`).all();
  if (movsAj.length) {
    const acum = new Map(movsAj.map((a) => [a.id, { meses: {}, cuentas: new Set() }]));
    const sumar = (id, mes, importe, cuenta) => {
      const x = acum.get(id); if (!x) return;
      x.meses[mes] = (x.meses[mes] || 0) + (Number(importe) || 0);
      x.cuentas.add(cuenta);
    };
    for (const e of db.prepare(`SELECT ajuste_id, mes, cuenta, importe FROM pl_abasto_ajuste_envios
        WHERE mes BETWEEN ? AND ?`).all(desde, hasta)) sumar(e.ajuste_id, e.mes, e.importe, e.cuenta);
    for (const f of filasDeReglas(db, { desde, hasta })) sumar(f.ajuste_id, f.mes, f.importe, f.cuenta);
    const nombres = new Map(db.prepare('SELECT cuenta, nombre FROM pl_abasto_cuentas').all().map((x) => [x.cuenta, x.nombre]));
    for (const a of movsAj) {
      const x = acum.get(a.id), meses = {};
      for (const m of Object.keys(x.meses)) { const v = r2(x.meses[m]); if (v) meses[m] = v; }
      if (!Object.keys(meses).length) continue;
      porId.set(a.id, Object.assign({}, a, { meses, pendiente: 0, movs: 1,
        cuentas: [...new Set([...x.cuentas].map((c) => nombres.get(c) || c))].sort() }));
    }
  }
  return [...porId.values()];
}

// ── ANTES DE GUARDAR: QUÉ SE VA A REEMPLAZAR ─────────────────────────────────
// Liviana: viajan el período, cuántos renglones entran y los nombres de las cuentas, no los
// renglones. La pantalla la pide apenas lee el archivo.
router.post('/previa', requireAuth, (req, res) => {
  try {
    const b = req.body || {};
    if (!FECHA.test(String(b.desde || '')) || !FECHA.test(String(b.hasta || ''))) {
      return res.status(400).json({ ok: false, error: 'Falta el período del archivo.' });
    }
    const r = reemplazo(db, b.desde, b.hasta, b.entran, (b.cuentas && typeof b.cuentas === 'object') ? b.cuentas : {});
    res.json({ ok: true, data: Object.assign(r, { avisos: avisosDeReemplazo(r) }) });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── SUBIR EL LIBRO DIARIO ────────────────────────────────────────────────────
router.post('/cargar', requireAuth, (req, res) => {
  try {
    const v = validarCarga(req.body);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const archivo = String((req.body && req.body.archivo) || '').trim().slice(0, 200) || null;
    // UN ARCHIVO EQUIVOCADO BORRA UN PERÍODO ENTERO. Si lo delatan los avisos, no se
    // reemplaza sin que alguien lo haya confirmado (la pantalla los muestra antes).
    const avisos = avisosDeReemplazo(reemplazo(db, v.desde, v.hasta, v.renglones.length, v.cuentas));
    if (avisos.length && !(req.body && req.body.confirmar === true)) {
      return res.status(409).json({ ok: false, requiere_confirmar: 1, avisos,
        error: 'Revisá antes de reemplazar: ' + avisos.join('; ') + '.' });
    }
    let cargaId = null, reemplazados = 0;
    db.transaction(() => {
      // EL PERÍODO DEL ARCHIVO SE REEMPLAZA ENTERO: de su primera a su última fecha.
      reemplazados = db.prepare('DELETE FROM pl_abasto_movimientos WHERE fecha BETWEEN ? AND ?')
        .run(v.desde, v.hasta).changes;
      cargaId = Number(db.prepare(`INSERT INTO pl_abasto_cargas
          (archivo, desde, hasta, renglones, reemplazados, debe, haber, usuario_id)
        VALUES (?,?,?,?,?,?,?,?)`).run(archivo, v.desde, v.hasta, v.renglones.length, reemplazados,
          v.debe, v.haber, usuarioId(req)).lastInsertRowid);
      const ins = db.prepare(`INSERT INTO pl_abasto_movimientos
          (carga_id, fecha, mes, asiento, cuenta, debe, haber) VALUES (?,?,?,?,?,?,?)`);
      for (const r of v.renglones) ins.run(cargaId, r.fecha, r.mes, r.asiento, r.cuenta, r.debe, r.haber);
      // El nombre de la cuenta, el último que trajo el otro sistema.
      const cta = db.prepare(`INSERT INTO pl_abasto_cuentas (cuenta, nombre) VALUES (?,?)
        ON CONFLICT(cuenta) DO UPDATE SET nombre = excluded.nombre`);
      for (const [c, n] of Object.entries(v.cuentas)) cta.run(c, n);
    })();
    res.json({ ok: true, data: { carga_id: cargaId, archivo, desde: v.desde, hasta: v.hasta,
      renglones: v.renglones.length, reemplazados, debe: v.debe, haber: v.haber, diferencia: r2(v.debe - v.haber) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── EL CUADRO: CADA CUENTA DE RESULTADO, MES POR MES ─────────────────────────
router.get('/resultado', requireAuth, (req, res) => {
  try {
    const disponibles = db.prepare('SELECT DISTINCT mes FROM pl_abasto_movimientos ORDER BY mes').all()
      .map((x) => x.mes);
    const ultima = db.prepare(`SELECT c.id, c.archivo, c.desde, c.hasta, c.renglones, c.reemplazados,
        c.debe, c.haber, c.creado_en, u.nombre AS usuario
      FROM pl_abasto_cargas c LEFT JOIN usuarios u ON u.id = c.usuario_id
      ORDER BY c.id DESC LIMIT 1`).get() || null;
    let desde = String(req.query.desde || ''), hasta = String(req.query.hasta || '');
    if (!MES.test(desde) || !MES.test(hasta)) {
      // Sin período: los últimos doce meses que haya.
      hasta = disponibles[disponibles.length - 1] || '';
      desde = disponibles[Math.max(0, disponibles.length - 12)] || '';
    }
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    const meses = disponibles.filter((m) => m >= desde && m <= hasta);
    const base = { rubros: RUBROS, meses_disponibles: disponibles, ultima_carga: ultima, desde, hasta, meses };
    if (!meses.length) return res.json({ ok: true, data: Object.assign(base, { cuentas: [], ajustes: [], cotizaciones: {} }) });

    const filas = db.prepare(`SELECT cuenta, mes, ROUND(SUM(haber) - SUM(debe), 2) AS importe
        FROM pl_abasto_movimientos WHERE mes BETWEEN ? AND ? GROUP BY cuenta, mes`).all(desde, hasta);
    const { elegidos, nombres, rubroDe, tambienVentas } = rubrosDeCuentas(db);
    const porCuenta = new Map();
    for (const f of filas) {
      // Las de resultado siempre; una del patrimonio, sólo si alguien le puso un título.
      if (!esCuentaDeResultado(f.cuenta) && rubroDe(f.cuenta) === SIN_ASIGNAR) continue;
      let c = porCuenta.get(f.cuenta);
      if (!c) {
        const nombre = nombres.get(f.cuenta) || f.cuenta;
        c = { cuenta: f.cuenta, nombre, rubro: rubroDe(f.cuenta), rubro_defecto: rubroPorDefecto(f.cuenta, nombre),
              elegido: elegidos.has(f.cuenta) ? 1 : 0, tambien_ventas: tambienVentas(f.cuenta), meses: {} };
        porCuenta.set(f.cuenta, c);
      }
      c.meses[f.mes] = f.importe;
    }
    res.json({ ok: true, data: Object.assign(base, { cuentas: [...porCuenta.values()],
      ajustes: ajustesDelPeriodo(db, desde, hasta), cotizaciones: cotizacionesDelPeriodo(db, desde, hasta) }) });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LA LUPA BUSCA TAMBIÉN ADENTRO DE LOS ASIENTOS (V1158) ────────────────────
// Pablo, 5/12/2026: «la lupa me debe permitir buscar algo súper amplio, tipo "contiene": fijate
// que en "generico" no encuentro nada, pero sí hay». GENERICO no es una cuenta del cuadro: es la
// CONTRAPARTIDA —el renglón del proveedor o del cliente— de asientos que sí tocan cuentas de
// resultado, y la lupa sólo miraba los nombres de las cuentas del cuadro.
// Esto devuelve, con la misma forma que /resultado, las cuentas del cuadro MOVIDAS POR ASIENTOS
// QUE DICEN ESO en cualquiera de sus renglones, con el importe de esos asientos y nada más. Cada
// palabra puede estar en un renglón distinto del mismo asiento («generico honorarios»).
router.get('/busca-cuadro', requireAuth, (req, res) => {
  try {
    const desde = String(req.query.desde || ''), hasta = String(req.query.hasta || '');
    if (!MES.test(desde) || !MES.test(hasta)) return res.status(400).json({ ok: false, error: 'Falta el período.' });
    const todas = palabrasDeBusqueda(String(req.query.q || '').trim());
    if (!todas.length) return res.json({ ok: true, data: { cuentas: [], asientos: 0 } });
    const palabras = todas.slice(0, BUSCA_PALABRAS_MAX);
    const like = (p) => '%' + p.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    const tiene = palabras.map(() => `MAX(${BUSCA_SQL} LIKE ? ESCAPE '\\') = 1`).join(' AND ');
    const sql = `WITH ${CUENTAS_BUSCA},
      hit AS MATERIALIZED (SELECT m.asiento, m.fecha FROM pl_abasto_movimientos m LEFT JOIN cbus c ON c.cuenta = m.cuenta
        WHERE m.mes BETWEEN ? AND ? AND COALESCE(m.asiento, '') <> ''
        GROUP BY m.asiento, m.fecha HAVING ${tiene})
      SELECT m.cuenta, m.mes, ROUND(SUM(m.haber) - SUM(m.debe), 2) AS importe
      FROM pl_abasto_movimientos m JOIN hit h ON h.asiento = m.asiento AND h.fecha = m.fecha
      WHERE m.mes BETWEEN ? AND ? GROUP BY m.cuenta, m.mes`;
    const filas = db.prepare(sql).all(desde, hasta, ...palabras.map(like), desde, hasta);
    const { nombres, rubroDe, tambienVentas } = rubrosDeCuentas(db);
    const porCuenta = new Map();
    for (const f of filas) {
      if (!esCuentaDeResultado(f.cuenta) && rubroDe(f.cuenta) === SIN_ASIGNAR) continue;
      if (!f.importe) continue;
      let c = porCuenta.get(f.cuenta);
      if (!c) {
        c = { cuenta: f.cuenta, nombre: nombres.get(f.cuenta) || f.cuenta, rubro: rubroDe(f.cuenta),
              tambien_ventas: tambienVentas(f.cuenta), meses: {}, contra: 1 };
        porCuenta.set(f.cuenta, c);
      }
      c.meses[f.mes] = f.importe;
    }
    res.json({ ok: true, data: { cuentas: [...porCuenta.values()], palabras: palabras.length,
      palabras_pedidas: todas.length } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LAS CUENTAS PARA CLASIFICAR ──────────────────────────────────────────────
// Todas las de resultado que trajo alguna vez el libro diario, no sólo las del período
// que se está mirando: la clasificación es una sola.
router.get('/cuentas', requireAuth, (req, res) => {
  try {
    const totales = new Map(db.prepare(`SELECT cuenta, ROUND(SUM(haber) - SUM(debe), 2) AS importe,
        COUNT(*) AS renglones FROM pl_abasto_movimientos GROUP BY cuenta`).all().map((x) => [x.cuenta, x]));
    const { elegidos, nombres, rubroDe, tambienVentas } = rubrosDeCuentas(db);
    // TODAS LAS QUE TIENEN MOVIMIENTOS, con título o sin él, y también las del patrimonio: que
    // ninguna se pierda de vista. Pablo, 14/9/2026: «¿por qué me escondés algunos rubros, por
    // ejemplo COTO, IVA? Quiero ver todo y a lo sumo no asignar».
    const cuentas = [...nombres.keys()].filter((c) => totales.has(c)).sort().map((c) => ({
      cuenta: c, nombre: nombres.get(c), resultado: esCuentaDeResultado(c) ? 1 : 0, rubro: rubroDe(c), tambien_ventas: tambienVentas(c), rubro_defecto: rubroPorDefecto(c, nombres.get(c)),
      elegido: elegidos.has(c) ? 1 : 0,
      importe: (totales.get(c) || {}).importe || 0, renglones: (totales.get(c) || {}).renglones || 0,
    }));
    res.json({ ok: true, data: { rubros: RUBROS, cuentas } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── GUARDAR LA CLASIFICACIÓN ─────────────────────────────────────────────────
router.put('/rubros', requireAuth, (req, res) => {
  try {
    const b = req.body || {};
    const cambios = (b.rubros && typeof b.rubros === 'object') ? b.rubros : {};
    const ventas = (b.ventas && typeof b.ventas === 'object') ? b.ventas : {};
    if (!Object.keys(cambios).length && !Object.keys(ventas).length) {
      return res.status(400).json({ ok: false, error: 'No hay cambios para guardar.' });
    }
    // CUALQUIER CUENTA DEL LIBRO DIARIO, también una del patrimonio: arranca sin título y el
    // título lo decide quien clasifica.
    const conocida = db.prepare('SELECT 1 AS si FROM pl_abasto_cuentas WHERE cuenta = ?');
    for (const c of Object.keys(cambios).concat(Object.keys(ventas))) {
      if (!conocida.get(c)) {
        return res.status(400).json({ ok: false, error: 'La cuenta ' + c + ' no está en el libro diario.' });
      }
    }
    for (const r of Object.values(cambios)) {
      if (!esRubro(r)) return res.status(400).json({ ok: false, error: 'Ese rubro no existe: ' + r });
    }
    // También en VENTAS, sólo una cuenta que —con los cambios de este mismo guardado— tiene otro título.
    const { rubroDe } = rubrosDeCuentas(db);
    for (const [c, si] of Object.entries(ventas)) {
      const t = cambios[c] || rubroDe(c);
      if (si && (t === 'ventas' || t === SIN_ASIGNAR)) {
        return res.status(400).json({ ok: false,
          error: 'La cuenta ' + c + ' tiene que tener otro título para estar también en VENTAS.' });
      }
    }
    const up = db.prepare(`INSERT INTO pl_abasto_rubros (cuenta, rubro, modificado_por, modificado_en)
        VALUES (?,?,?,datetime('now','localtime'))
      ON CONFLICT(cuenta) DO UPDATE SET rubro = excluded.rubro, modificado_por = excluded.modificado_por,
        modificado_en = excluded.modificado_en`);
    const conVentas = db.prepare(`INSERT INTO pl_abasto_ventas_extra (cuenta, modificado_por, modificado_en)
        VALUES (?,?,datetime('now','localtime'))
      ON CONFLICT(cuenta) DO UPDATE SET modificado_por = excluded.modificado_por, modificado_en = excluded.modificado_en`);
    const sinVentas = db.prepare('DELETE FROM pl_abasto_ventas_extra WHERE cuenta = ?');
    db.transaction(() => {
      for (const [c, r] of Object.entries(cambios)) {
        up.run(c, r, usuarioId(req));
        // Pasarla a VENTAS como título, o sacarle el título, le saca la repetición.
        if (r === 'ventas' || r === SIN_ASIGNAR) sinVentas.run(c);
      }
      for (const [c, si] of Object.entries(ventas)) { if (si) conVentas.run(c, usuarioId(req)); else sinVentas.run(c); }
    })();
    res.json({ ok: true, data: { guardadas: Object.keys(cambios).length, ventas: Object.keys(ventas).length } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Todas las cuentas vuelven a su rubro por defecto. Es BORRAR trabajo hecho: va por DELETE,
// y exigirNivel le pide el nivel de anular, no el de operar.
router.delete('/rubros', requireAuth, (req, res) => {
  try {
    const n = db.prepare('DELETE FROM pl_abasto_rubros').run().changes;
    db.prepare('DELETE FROM pl_abasto_ventas_extra').run();
    res.json({ ok: true, data: { borradas: n } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LAS COTIZACIONES ─────────────────────────────────────────────────────────
// Una por cada mes con movimientos, cargada o no: la ventana es la lista para completar.
router.get('/cotizaciones', requireAuth, (req, res) => {
  try {
    const guardadas = new Map(db.prepare(`SELECT c.mes, c.cotizacion, c.origen, c.tipo, c.modificado_en,
        c.propuesto, c.propuesto_tipo, c.propuesto_en, u.nombre AS modificado_por
      FROM pl_abasto_cotizaciones c LEFT JOIN usuarios u ON u.id = c.modificado_por`).all().map((x) => [x.mes, x]));
    // LOS MESES SON LA UNIÓN (V1071): puede haber una cotización cargada para un mes cuyo libro
    // diario todavía no se subió. Esconderla sería perderla de vista justo cuando llegue.
    const conLibro = new Set(db.prepare('SELECT DISTINCT mes FROM pl_abasto_movimientos').all().map((x) => x.mes));
    const meses = db.prepare(`SELECT mes FROM pl_abasto_movimientos
      UNION SELECT mes FROM pl_abasto_cotizaciones ORDER BY mes DESC`).all().map((x) => {
      const g = guardadas.get(x.mes) || {};
      return { mes: x.mes, cotizacion: g.cotizacion == null ? null : g.cotizacion, origen: g.origen || null,
        tipo: g.tipo || null, propuesto: g.propuesto == null ? null : g.propuesto,
        propuesto_tipo: g.propuesto_tipo || null, propuesto_en: g.propuesto_en || null,
        modificado_por: g.modificado_por || null, modificado_en: g.modificado_en || null,
        sin_libro: conLibro.has(x.mes) ? 0 : 1 };
    });
    const mesActual = db.prepare("SELECT strftime('%Y-%m','now','localtime') AS m").get().m;
    res.json({ ok: true, data: { tipos: TIPOS_DOLAR, meses, mes_actual: mesActual } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// BORRAR LO CONFIRMADO NO ES TIRAR EL MES (V1071): vuelve a lo que propone el mercado, que es
// lo que el brief llama «🗑️ Borrar». Sólo si ese mes nunca se trajo —no hay propuesta— se
// borra la fila entera, que es lo que hacía siempre.
function volverAlPropuesto(db, mes, usuario) {
  const r = db.prepare(`UPDATE pl_abasto_cotizaciones
      SET cotizacion = propuesto, origen = 'mercado', tipo = propuesto_tipo,
          modificado_por = ?, modificado_en = datetime('now','localtime')
    WHERE mes = ? AND propuesto IS NOT NULL`).run(usuario, mes);
  if (r.changes) return 'volvio';
  db.prepare('DELETE FROM pl_abasto_cotizaciones WHERE mes = ?').run(mes);
  return 'borrada';
}

// A mano: gana sobre la traída. Vacío vuelve al propuesto del mercado.
router.put('/cotizaciones', requireAuth, (req, res) => {
  try {
    const v = validarCotizaciones(req.body);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const up = db.prepare(`INSERT INTO pl_abasto_cotizaciones (mes, cotizacion, origen, tipo, modificado_por, modificado_en)
        VALUES (?,?,'manual',NULL,?,datetime('now','localtime'))
      ON CONFLICT(mes) DO UPDATE SET cotizacion = excluded.cotizacion, origen = 'manual', tipo = NULL,
        modificado_por = excluded.modificado_por, modificado_en = excluded.modificado_en`);
    let volvieron = 0, borradas = 0;
    db.transaction(() => {
      for (const [m, x] of Object.entries(v.meses)) {
        if (x == null) { if (volverAlPropuesto(db, m, usuarioId(req)) === 'volvio') volvieron++; else borradas++; }
        else up.run(m, x, usuarioId(req));
      }
    })();
    res.json({ ok: true, data: { guardadas: Object.keys(v.meses).length, volvieron, borradas } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Limpiar de una vez todo lo confirmado a mano. Borra decisiones de alguien —el tipo de cambio
// que eligió para cada mes—, así que va por DELETE: exigirNivel le pide el nivel de ANULAR, igual
// que «Volver a los de por defecto» de los rubros. Cada mes vuelve a lo que propone el mercado.
router.delete('/cotizaciones', requireAuth, (req, res) => {
  try {
    const manuales = db.prepare("SELECT mes FROM pl_abasto_cotizaciones WHERE origen = 'manual' ORDER BY mes")
      .all().map((x) => x.mes);
    let volvieron = 0, borradas = 0;
    db.transaction(() => {
      for (const mes of manuales) {
        if (volverAlPropuesto(db, mes, usuarioId(req)) === 'volvio') volvieron++; else borradas++;
      }
    })();
    res.json({ ok: true, data: { limpiadas: manuales.length, volvieron, borradas } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.post('/cotizaciones/traer', requireAuth, (req, res) => {
  traerCotizaciones(db, String((req.body && req.body.tipo) || ''), usuarioId(req), fetch)
    .then((r) => res.status(r.status).json(r.body))
    .catch((e) => res.status(500).json({ ok: false, error: e.message }));
});

// ── CARGAR, CORREGIR Y ELIMINAR UN AJUSTE MANUAL ─────────────────────────────
router.post('/ajustes', requireAuth, (req, res) => {
  try {
    const v = validarAjuste(req.body);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    // NACER PENDIENTE ES A PROPÓSITO, NO UN DESCUIDO (V1070): hay que pedirlo. Sin la bandera,
    // un alta sin importes sigue siendo el error de siempre —alguien que se olvidó de escribir—.
    // Y si vienen importes, gana lo cargado: la bandera se ignora.
    const pendiente = !!(req.body && req.body.pendiente);
    if (!Object.values(v.meses).some((x) => x != null) && !pendiente) {
      return res.status(400).json({ ok: false, error: 'Cargá el importe de al menos un mes.' });
    }
    let id = null;
    db.transaction(() => {
      id = Number(db.prepare('INSERT INTO pl_abasto_ajustes (rubro, nombre, creado_por) VALUES (?,?,?)')
        .run(v.rubro, v.nombre, usuarioId(req)).lastInsertRowid);
      escribirMesesDeAjuste(db, id, v.meses);
    })();
    res.json({ ok: true, data: { id } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.put('/ajustes/:id', requireAuth, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!ajusteVivo(db, id)) return res.status(404).json({ ok: false, error: 'Ese ajuste no existe o ya fue eliminado.' });
    const v = validarAjuste(req.body);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    // EL DE LAS GUÍAS (V1157) se puede renombrar o mover de rubro, pero sus importes no se
    // escriben a mano: salen del listado. Escribirlos acá quedaría guardado sin usarse nunca.
    const fuente = (db.prepare('SELECT fuente FROM pl_abasto_ajustes WHERE id = ?').get(id) || {}).fuente;
    if (fuente === 'guias' || fuente === 'movimientos') {
      db.prepare(`UPDATE pl_abasto_ajustes SET rubro = ?, nombre = ?, modificado_por = ?,
          modificado_en = datetime('now','localtime') WHERE id = ?`).run(v.rubro, v.nombre, usuarioId(req), id);
      return res.json({ ok: true, data: { id, guias: 1 } });
    }
    // VACIAR UN AJUSTE QUE YA TENÍA IMPORTES SIGUE SIN SER LA MANERA DE SACARLO: eso sería
    // eliminarlo sin el nivel que elimina. Pero a uno que YA ESTABA PENDIENTE (V1070) se le
    // puede corregir el nombre o el rubro sin obligarlo a tener un importe que todavía no se
    // sabe: por eso el 400 mira si TENÍA algo, no si va a quedar vacío.
    const antes = new Map(db.prepare('SELECT mes, importe FROM pl_abasto_ajuste_meses WHERE ajuste_id = ?').all(id)
      .map((x) => [x.mes, x.importe]));
    const tenia = antes.size > 0;
    const quedan = new Map(antes);
    for (const [m, x] of Object.entries(v.meses)) { if (x == null) quedan.delete(m); else quedan.set(m, x); }
    if (!quedan.size && tenia) {
      return res.status(400).json({ ok: false, error: 'El ajuste quedaría sin importes: para sacarlo, eliminalo.' });
    }
    db.transaction(() => {
      db.prepare(`UPDATE pl_abasto_ajustes SET rubro = ?, nombre = ?, modificado_por = ?,
          modificado_en = datetime('now','localtime') WHERE id = ?`).run(v.rubro, v.nombre, usuarioId(req), id);
      escribirMesesDeAjuste(db, id, v.meses);
    })();
    res.json({ ok: true, data: { id, meses: quedan.size } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Eliminarlo saca del resultado algo que alguien cargó: va por DELETE, y exigirNivel le pide
// el nivel de anular. Baja lógica: queda quién y cuándo.
router.delete('/ajustes/:id', requireAuth, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!ajusteVivo(db, id)) return res.status(404).json({ ok: false, error: 'Ese ajuste no existe o ya fue eliminado.' });
    db.prepare(`UPDATE pl_abasto_ajustes SET eliminado_por = ?, eliminado_en = datetime('now','localtime')
      WHERE id = ?`).run(usuarioId(req), id);
    res.json({ ok: true, data: { id } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LO QUE NO BALANCEA ───────────────────────────────────────────────────────
// Los días en que el debe y el haber no dan igual y, en cada uno, los asientos sin pareja
// que explican la diferencia, con sus renglones (ver asientosSinPareja).
router.get('/no-balancea', requireAuth, (req, res) => {
  try {
    const disponibles = db.prepare('SELECT DISTINCT mes FROM pl_abasto_movimientos ORDER BY mes').all()
      .map((x) => x.mes);
    let desde = String(req.query.desde || ''), hasta = String(req.query.hasta || '');
    // Sin período, todo lo cargado: es una lista y no columnas, no hay tope de meses.
    if (!MES.test(desde) || !MES.test(hasta)) {
      desde = disponibles[0] || '';
      hasta = disponibles[disponibles.length - 1] || '';
    }
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    const t = db.prepare(`SELECT COUNT(*) AS renglones, ROUND(COALESCE(SUM(debe),0), 2) AS debe,
        ROUND(COALESCE(SUM(haber),0), 2) AS haber, ROUND(COALESCE(SUM(debe) - SUM(haber),0), 2) AS diferencia
      FROM pl_abasto_movimientos WHERE mes BETWEEN ? AND ?`).get(desde, hasta);
    const dias = db.prepare(`SELECT fecha, COUNT(*) AS renglones, ROUND(SUM(debe), 2) AS debe,
        ROUND(SUM(haber), 2) AS haber, ROUND(SUM(debe) - SUM(haber), 2) AS diferencia
      FROM pl_abasto_movimientos WHERE mes BETWEEN ? AND ?
      GROUP BY fecha HAVING ABS(SUM(debe) - SUM(haber)) >= 0.005 ORDER BY fecha DESC`).all(desde, hasta)
      .map((d) => Object.assign({}, d, { asientos: [] }));
    const porDia = new Map(dias.map((d) => [d.fecha, d]));
    let noCierran = 0, emparejados = 0, sinPareja = 0, recortado = 0, reclamados = 0;
    if (dias.length) {
      // Sólo los días que no balancean: en uno que da cero, lo que no cierra se compensa.
      const asientos = db.prepare(`SELECT asiento, fecha, COUNT(*) AS renglones, ROUND(SUM(debe), 2) AS debe,
          ROUND(SUM(haber), 2) AS haber
        FROM pl_abasto_movimientos WHERE mes BETWEEN ? AND ?
        GROUP BY asiento, fecha HAVING ABS(SUM(debe) - SUM(haber)) >= 0.005`).all(desde, hasta)
        .filter((a) => porDia.has(a.fecha));
      noCierran = asientos.length;
      const p = asientosSinPareja(asientos);
      emparejados = p.emparejados;
      sinPareja = p.solos.length;
      const solos = p.solos.slice(0, NB_MAX);
      recortado = sinPareja > solos.length ? 1 : 0;
      const renglones = new Map();
      for (let i = 0; i < solos.length; i += 400) {
        const lote = solos.slice(i, i + 400);
        const donde = lote.map(() => '(m.asiento = ? AND m.fecha = ?)').join(' OR ');
        const filas = db.prepare(`SELECT m.asiento, m.fecha, m.cuenta, COALESCE(c.nombre, m.cuenta) AS nombre,
            m.debe, m.haber
          FROM pl_abasto_movimientos m LEFT JOIN pl_abasto_cuentas c ON c.cuenta = m.cuenta
          WHERE ${donde} ORDER BY m.id`).all(...lote.flatMap((a) => [a.asiento, a.fecha]));
        for (const r of filas) {
          const k = r.asiento + '|' + r.fecha;
          if (!renglones.has(k)) renglones.set(k, []);
          renglones.get(k).push({ cuenta: r.cuenta, nombre: r.nombre, debe: r.debe, haber: r.haber });
        }
      }
      // Cuáles ya se reclamaron (V1155). Se leen todas de una: son pocas, y una consulta por
      // asiento serían dos mil.
      const reclamos = new Map(db.prepare('SELECT asiento, fecha, usuario_nombre, creado_en FROM pl_abasto_reclamos')
        .all().map((x) => [x.asiento + '|' + x.fecha, { por: x.usuario_nombre || '', en: x.creado_en }]));
      for (const a of solos) {
        const k = a.asiento + '|' + a.fecha;
        const rec = a.asiento ? reclamos.get(k) || null : null;
        if (rec) reclamados++;
        porDia.get(a.fecha).asientos.push(Object.assign({}, a, { diferencia: r2(a.debe - a.haber),
          renglones: renglones.get(k) || [], reclamado: rec }));
      }
    }
    res.json({ ok: true, data: { meses_disponibles: disponibles, desde, hasta, total: t, dias,
      no_cierran: noCierran, emparejados, sin_pareja: sinPareja, recortado, reclamados } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── YA LO RECLAMÉ (V1155) ────────────────────────────────────────────────────
// Pablo, 3/12/2026: «en el No balancea poneme un box para ver si ya hice el reclamo o no».
// Una marca por asiento, compartida: el que entra después ve que ya se reclamó y quién. Es una
// nota de trabajo, no toca el resultado ni el libro, así que tildarla y destildarla es operar
// (PUT) — destildar no es anular nada.
// Un asiento SIN NÚMERO no se puede marcar: dos del mismo día serían la misma marca.
router.put('/reclamos', requireAuth, (req, res) => {
  try {
    const b = req.body || {};
    const asiento = String(b.asiento || '').trim(), fecha = String(b.fecha || '');
    if (!asiento) return res.status(400).json({ ok: false, error: 'Un asiento sin número no se puede marcar como reclamado' });
    if (!FECHA.test(fecha)) return res.status(400).json({ ok: false, error: 'Falta la fecha del asiento' });
    if (b.reclamado) {
      const u = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(usuarioId(req));
      db.prepare(`INSERT INTO pl_abasto_reclamos (asiento, fecha, usuario_id, usuario_nombre) VALUES (?, ?, ?, ?)
        ON CONFLICT(asiento, fecha) DO NOTHING`)
        .run(asiento, fecha, usuarioId(req), (u && u.nombre) || (req.user && req.user.nombre) || null);
    } else {
      db.prepare('DELETE FROM pl_abasto_reclamos WHERE asiento = ? AND fecha = ?').run(asiento, fecha);
    }
    const r = db.prepare('SELECT usuario_nombre, creado_en FROM pl_abasto_reclamos WHERE asiento = ? AND fecha = ?')
      .get(asiento, fecha);
    res.json({ ok: true, reclamado: r ? { por: r.usuario_nombre || '', en: r.creado_en } : null });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── «↩ A AJUSTE»: UN MOVIMIENTO QUE NO ES DE ESTA SOCIEDAD (V1159) ────────────
// Pablo, 5/12/2026: «hay ciertos gastos que no necesariamente corresponden a esta sociedad sino
// que son compartidos con otras sociedades; en general los hago a mano... una vez que encuentre
// el gasto debo tener un botoncito al lado del movimiento para enviarlo a Ajuste, siempre con el
// signo contrario, y respetando dónde está imputado ese gasto dentro del rubro».
//
// Se manda UN RENGLÓN del libro. Entra en el ajuste automático de SU RUBRO —el que tiene la
// cuenta en el cuadro—, en SU MES, con el signo contrario: un gasto de -1.500.000 suma
// +1.500.000 y la cuenta queda neta de él. El ajuste se crea solo la primera vez que se manda
// algo de ese rubro. Mandar dos veces el mismo renglón no se puede: lo sacaría dos veces.
const ENVIOS_AJUSTE_NOMBRE = 'COMPARTIDO CON OTRAS SOCIEDADES';

// El ajuste de «↩ A ajuste» de un rubro: el que hay, o uno nuevo la primera vez.
function ajusteDeMovimientos(db, rubro, uid) {
  const a = db.prepare(`SELECT id, nombre, rubro FROM pl_abasto_ajustes
    WHERE eliminado_en IS NULL AND fuente = 'movimientos' AND rubro = ? ORDER BY id LIMIT 1`).get(rubro);
  if (a) return { id: a.id, nombre: a.nombre, rubro: a.rubro };
  const id = Number(db.prepare(`INSERT INTO pl_abasto_ajustes (rubro, nombre, creado_por, fuente)
    VALUES (?, ?, ?, 'movimientos')`).run(rubro, ENVIOS_AJUSTE_NOMBRE, uid).lastInsertRowid);
  return { id, nombre: ENVIOS_AJUSTE_NOMBRE, rubro };
}

// ── LO QUE ENTRA POR LAS REGLAS (V1161) ──────────────────────────────────────
// Los renglones del libro que caen en alguna regla viva: su cuenta, y —si la regla la pide— la
// otra cuenta en el MISMO asiento (número y fecha). Se dejan afuera:
//   · los que ya se mandaron uno por uno: si no, se restarían dos veces;
//   · un renglón sin número de asiento, cuando la regla pide contra: no hay asiento donde buscarla.
// Un renglón que cae en dos reglas cuenta UNA vez, en la más vieja.
// opciones: desde/hasta (meses), cuenta + contra (para la vista previa de una regla que todavía
// no existe), ajuste, regla.
function filasDeReglas(db, o) {
  o = o || {};
  const args = [];
  let reglas;
  if (o.cuenta) {
    reglas = 'SELECT 0 AS id, 0 AS ajuste_id, ? AS cuenta, ? AS contra';
    args.push(o.cuenta, o.contra || null);
  } else {
    reglas = `SELECT r.id, r.ajuste_id, r.cuenta, r.contra FROM pl_abasto_ajuste_reglas r
      JOIN pl_abasto_ajustes a ON a.id = r.ajuste_id AND a.eliminado_en IS NULL
      WHERE r.eliminado_en IS NULL`;
    if (o.ajuste) { reglas += ' AND r.ajuste_id = ?'; args.push(Number(o.ajuste)); }
    if (o.regla) { reglas += ' AND r.id = ?'; args.push(Number(o.regla)); }
  }
  let mes = '';
  if (o.desde && o.hasta) { mes = ' AND m.mes BETWEEN ? AND ?'; args.push(o.desde, o.hasta); }
  return db.prepare(`WITH reg AS (${reglas}),
    hit AS (SELECT m.id, MIN(reg.id) AS regla
      FROM pl_abasto_movimientos m JOIN reg ON reg.cuenta = m.cuenta
      WHERE (reg.contra IS NULL OR (COALESCE(m.asiento, '') <> '' AND EXISTS (SELECT 1 FROM pl_abasto_movimientos o
          WHERE o.asiento = m.asiento AND o.fecha = m.fecha AND o.cuenta = reg.contra)))
        AND NOT EXISTS (SELECT 1 FROM pl_abasto_ajuste_envios e JOIN pl_abasto_ajustes ea ON ea.id = e.ajuste_id
          AND ea.eliminado_en IS NULL WHERE e.asiento = m.asiento AND e.fecha = m.fecha AND e.cuenta = m.cuenta
          AND e.debe = m.debe AND e.haber = m.haber)${mes}
      GROUP BY m.id)
    SELECT reg.id AS regla_id, reg.ajuste_id, m.asiento, m.fecha, m.cuenta, m.debe, m.haber, m.mes,
           ROUND(m.debe - m.haber, 2) AS importe
      FROM hit JOIN reg ON reg.id = hit.regla JOIN pl_abasto_movimientos m ON m.id = hit.id
     ORDER BY m.fecha DESC, m.id DESC`).all(...args);
}

router.get('/ajustes/envios', requireAuth, (req, res) => {
  try {
    const filas = db.prepare(`SELECT e.id, e.ajuste_id, e.asiento, e.fecha, e.cuenta, e.debe, e.haber, e.mes, e.importe,
        e.usuario_nombre, e.creado_en, COALESCE(c.nombre, e.cuenta) AS nombre, a.rubro, a.nombre AS ajuste,
        EXISTS (SELECT 1 FROM pl_abasto_movimientos m WHERE m.asiento = e.asiento AND m.fecha = e.fecha
          AND m.cuenta = e.cuenta AND m.debe = e.debe AND m.haber = e.haber) AS en_libro
      FROM pl_abasto_ajuste_envios e
      JOIN pl_abasto_ajustes a ON a.id = e.ajuste_id AND a.eliminado_en IS NULL
      LEFT JOIN pl_abasto_cuentas c ON c.cuenta = e.cuenta
      ${req.query.ajuste ? 'WHERE e.ajuste_id = ?' : ''}
      ORDER BY e.fecha DESC, e.id DESC`).all(...(req.query.ajuste ? [Number(req.query.ajuste)] : []));
    // LO QUE ENTRA POR REGLA (V1161) viaja en la misma lista, marcado con regla_id: la ventana de
    // asientos lo marca «✓ Por regla» y no ofrece mandarlo de nuevo.
    const nombres = new Map(db.prepare('SELECT cuenta, nombre FROM pl_abasto_cuentas').all().map((x) => [x.cuenta, x.nombre]));
    const aj = new Map(db.prepare("SELECT id, rubro, nombre FROM pl_abasto_ajustes WHERE fuente = 'movimientos'").all()
      .map((x) => [x.id, x]));
    for (const f of filasDeReglas(db, { ajuste: req.query.ajuste })) {
      const a = aj.get(f.ajuste_id) || {};
      filas.push(Object.assign(f, { id: null, nombre: nombres.get(f.cuenta) || f.cuenta, rubro: a.rubro, ajuste: a.nombre, en_libro: 1 }));
    }
    // EL PROVEEDOR (V1161): las otras cuentas del asiento. Pablo: «así sé qué rubro y proveedor
    // es el que se ajusta».
    contrapartidas(db, filas);
    res.json({ ok: true, data: filas });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.post('/ajustes/envios', requireAuth, (req, res) => {
  try {
    const b = req.body || {};
    const asiento = String(b.asiento || '').trim(), fecha = String(b.fecha || ''), cuenta = String(b.cuenta || '').trim();
    const debe = Number(b.debe) || 0, haber = Number(b.haber) || 0;
    if (!asiento) return res.status(400).json({ ok: false, error: 'Un renglón sin número de asiento no se puede mandar.' });
    if (!FECHA.test(fecha) || !cuenta) return res.status(400).json({ ok: false, error: 'Falta la fecha o la cuenta del renglón.' });
    // TIENE QUE ESTAR EN EL LIBRO, tal cual: el importe que entra al ajuste es el del libro, no
    // uno que mande la pantalla.
    const mov = db.prepare(`SELECT mes, debe, haber FROM pl_abasto_movimientos
      WHERE asiento = ? AND fecha = ? AND cuenta = ? AND debe = ? AND haber = ? LIMIT 1`).get(asiento, fecha, cuenta, debe, haber);
    if (!mov) return res.status(404).json({ ok: false, error: 'Ese renglón no está en el libro diario cargado.' });
    const { rubroDe } = rubrosDeCuentas(db);
    const rubro = rubroDe(cuenta);
    if (!esRubro(rubro) || rubro === SIN_ASIGNAR) {
      return res.status(400).json({ ok: false, error: 'Esa cuenta no tiene título en el cuadro: clasificala primero en Configurar rubros.' });
    }
    if (db.prepare(`SELECT 1 FROM pl_abasto_ajuste_envios e JOIN pl_abasto_ajustes a ON a.id = e.ajuste_id
        AND a.eliminado_en IS NULL WHERE e.asiento = ? AND e.fecha = ? AND e.cuenta = ? AND e.debe = ? AND e.haber = ?`)
      .get(asiento, fecha, cuenta, debe, haber)) {
      return res.status(409).json({ ok: false, error: 'Ese renglón ya está en el ajuste.' });
    }
    // EL SIGNO CONTRARIO: en el cuadro el renglón vale haber − debe; en el ajuste, debe − haber.
    const importe = r2(mov.debe - mov.haber);
    const u = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(usuarioId(req));
    let ajuste = null, id = null;
    db.transaction(() => {
      ajuste = ajusteDeMovimientos(db, rubro, usuarioId(req));
      // Un renglón mandado a un ajuste que después se eliminó vuelve a poder mandarse.
      db.prepare(`DELETE FROM pl_abasto_ajuste_envios WHERE asiento = ? AND fecha = ? AND cuenta = ? AND debe = ? AND haber = ?`)
        .run(asiento, fecha, cuenta, debe, haber);
      id = Number(db.prepare(`INSERT INTO pl_abasto_ajuste_envios (ajuste_id, asiento, fecha, cuenta, debe, haber, mes,
          importe, usuario_id, usuario_nombre) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(ajuste.id, asiento, fecha, cuenta, debe, haber, mov.mes, importe, usuarioId(req),
          (u && u.nombre) || (req.user && req.user.nombre) || null).lastInsertRowid);
    })();
    res.json({ ok: true, data: { id, ajuste, importe, mes: mov.mes } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LAS REGLAS (V1161) ───────────────────────────────────────────────────────
// Pablo, 5/12/2026: «está bueno poder generar una especie de regla: todo lo que esté registrado de
// igual manera enviarlo a ajuste, porque en general se repite; que me permita o no generar una
// regla cuando hago el ajuste, así no tengo que entrar mes por mes».
function reglasConTotales(db, ajuste) {
  const reglas = db.prepare(`SELECT r.id, r.ajuste_id, r.cuenta, r.contra, r.usuario_nombre, r.creado_en,
      COALESCE(c.nombre, r.cuenta) AS nombre, COALESCE(k.nombre, r.contra) AS contra_nombre, a.rubro
    FROM pl_abasto_ajuste_reglas r
    JOIN pl_abasto_ajustes a ON a.id = r.ajuste_id AND a.eliminado_en IS NULL
    LEFT JOIN pl_abasto_cuentas c ON c.cuenta = r.cuenta
    LEFT JOIN pl_abasto_cuentas k ON k.cuenta = r.contra
    WHERE r.eliminado_en IS NULL${ajuste ? ' AND r.ajuste_id = ?' : ''} ORDER BY r.id`).all(...(ajuste ? [Number(ajuste)] : []));
  const filas = filasDeReglas(db, { ajuste });
  for (const r of reglas) {
    const suyas = filas.filter((f) => f.regla_id === r.id);
    r.renglones = suyas.length;
    r.importe = r2(suyas.reduce((s, f) => s + (Number(f.importe) || 0), 0));
    r.meses = new Set(suyas.map((f) => f.mes)).size;
  }
  return reglas;
}

router.get('/ajustes/reglas', requireAuth, (req, res) => {
  try {
    res.json({ ok: true, data: reglasConTotales(db, req.query.ajuste) });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ANTES DE CREARLA: cuánto agarraría hoy, en todos los meses cargados.
router.get('/ajustes/reglas/previa', requireAuth, (req, res) => {
  try {
    const cuenta = String(req.query.cuenta || '').trim(), contra = String(req.query.contra || '').trim() || null;
    if (!cuenta) return res.status(400).json({ ok: false, error: 'Falta la cuenta.' });
    const filas = filasDeReglas(db, { cuenta, contra });
    res.json({ ok: true, data: { renglones: filas.length, meses: new Set(filas.map((f) => f.mes)).size,
      importe: r2(filas.reduce((s, f) => s + (Number(f.importe) || 0), 0)) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.post('/ajustes/reglas', requireAuth, (req, res) => {
  try {
    const cuenta = String((req.body && req.body.cuenta) || '').trim();
    const contra = String((req.body && req.body.contra) || '').trim() || null;
    if (!cuenta) return res.status(400).json({ ok: false, error: 'Falta la cuenta.' });
    if (contra === cuenta) return res.status(400).json({ ok: false, error: 'La otra cuenta del asiento no puede ser la misma.' });
    if (!db.prepare('SELECT 1 FROM pl_abasto_movimientos WHERE cuenta = ? LIMIT 1').get(cuenta)) {
      return res.status(404).json({ ok: false, error: 'Esa cuenta no está en el libro diario cargado.' });
    }
    if (contra && !db.prepare('SELECT 1 FROM pl_abasto_movimientos WHERE cuenta = ? LIMIT 1').get(contra)) {
      return res.status(404).json({ ok: false, error: 'La otra cuenta no está en el libro diario cargado.' });
    }
    const { rubroDe } = rubrosDeCuentas(db);
    const rubro = rubroDe(cuenta);
    if (!esRubro(rubro) || rubro === SIN_ASIGNAR) {
      return res.status(400).json({ ok: false, error: 'Esa cuenta no tiene título en el cuadro: clasificala primero en Configurar rubros.' });
    }
    if (db.prepare(`SELECT 1 FROM pl_abasto_ajuste_reglas r JOIN pl_abasto_ajustes a ON a.id = r.ajuste_id
        AND a.eliminado_en IS NULL WHERE r.eliminado_en IS NULL AND r.cuenta = ? AND COALESCE(r.contra, '') = ?`)
      .get(cuenta, contra || '')) {
      return res.status(409).json({ ok: false, error: 'Ya hay una regla igual.' });
    }
    const u = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(usuarioId(req));
    let ajuste = null, id = null;
    db.transaction(() => {
      ajuste = ajusteDeMovimientos(db, rubro, usuarioId(req));
      id = Number(db.prepare(`INSERT INTO pl_abasto_ajuste_reglas (ajuste_id, cuenta, contra, creado_por, usuario_nombre)
        VALUES (?,?,?,?,?)`).run(ajuste.id, cuenta, contra, usuarioId(req),
        (u && u.nombre) || (req.user && req.user.nombre) || null).lastInsertRowid);
    })();
    const filas = filasDeReglas(db, { regla: id });
    res.json({ ok: true, data: { id, ajuste, renglones: filas.length, meses: new Set(filas.map((f) => f.mes)).size,
      importe: r2(filas.reduce((s, f) => s + (Number(f.importe) || 0), 0)) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Quitar una regla devuelve todo lo que agarraba al resultado de esta sociedad: DELETE, el mismo
// nivel que sacar un renglón. Se da de baja, no se borra: queda quién la creó y quién la quitó.
router.delete('/ajustes/reglas/:id', requireAuth, (req, res) => {
  try {
    const r = db.prepare(`UPDATE pl_abasto_ajuste_reglas SET eliminado_en = datetime('now','localtime'), eliminado_por = ?
      WHERE id = ? AND eliminado_en IS NULL`).run(usuarioId(req), Number(req.params.id));
    if (!r.changes) return res.status(404).json({ ok: false, error: 'Esa regla ya no está.' });
    res.json({ ok: true, data: { id: Number(req.params.id) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Sacarlo del ajuste devuelve el gasto al resultado de esta sociedad: va por DELETE, que pide
// el mismo nivel que eliminar un ajuste.
router.delete('/ajustes/envios/:id', requireAuth, (req, res) => {
  try {
    const r = db.prepare('DELETE FROM pl_abasto_ajuste_envios WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) return res.status(404).json({ ok: false, error: 'Ese renglón ya no está en el ajuste.' });
    res.json({ ok: true, data: { id: Number(req.params.id) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LA MERCADERÍA SIN PRECIO FIJADO (V1157) ─────────────────────────────────
// Pablo, 5/12/2026: «sobre este rubro vamos a trabajar para que yo te suba un Excel y vos armes
// el ajuste... un detalle de cuánto tenemos pendiente de fijar precio por proveedor y por mes, y
// mandar a cada mes del P&L el ajuste correspondiente en negativo». Ver validarGuias.
const GUIAS_AJUSTE_NOMBRE = 'COSTO DE MERCADERIA SIN LIQ NI FACTURA';

function ajusteDeGuias(db) {
  return db.prepare(`SELECT id, nombre, rubro FROM pl_abasto_ajustes
    WHERE eliminado_en IS NULL AND fuente = 'guias' ORDER BY id LIMIT 1`).get() || null;
}

// Todo lo cargado, ordenado como el listado del otro sistema: por proveedor y por fecha. Con
// `desde`/`hasta` dice además cuántas guías se van a pisar, antes de guardar.
router.get('/guias', requireAuth, (req, res) => {
  try {
    const ajuste = ajusteDeGuias(db);
    const out = {
      ajuste,
      // A qué ajuste vincularlo la primera vez: los vivos. La pantalla propone el que se llama así.
      candidatos: ajuste ? [] : db.prepare(`SELECT id, nombre, rubro FROM pl_abasto_ajustes
        WHERE eliminado_en IS NULL ORDER BY nombre`).all(),
      cargas: db.prepare(`SELECT id, archivo, empresa, desde, hasta, guias, reemplazadas, total, pendiente,
          usuario_nombre, creado_en FROM pl_abasto_guias_cargas ORDER BY id DESC LIMIT 60`).all(),
      guias: db.prepare(`SELECT proveedor, guia, linea, fecha, mes, producto, cantidad, resto, precio, importe, pendiente
        FROM pl_abasto_guias ORDER BY proveedor, fecha, guia, id`).all(),
      revisados: db.prepare(`SELECT proveedor, mes, renglones, usuario_nombre, creado_en
        FROM pl_abasto_guias_revisadas ORDER BY proveedor, mes`).all(),
    };
    const d = String(req.query.desde || ''), h = String(req.query.hasta || '');
    if (FECHA.test(d) && FECHA.test(h)) {
      out.existentes = db.prepare('SELECT COUNT(*) AS n FROM pl_abasto_guias WHERE fecha BETWEEN ? AND ?').get(d, h).n;
    }
    res.json({ ok: true, data: out });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// SUBIR EL LISTADO: pisa el período del encabezado entero. La primera vez además dice a qué
// ajuste van los importes (`ajuste`: el id de uno que ya existe, o 'nuevo'), y desde ahí ése
// deja de cargarse a mano. Es operar: no borra nada que alguien haya escrito, reemplaza un
// listado por uno más nuevo del mismo período.
router.post('/guias', requireAuth, (req, res) => {
  try {
    const v = validarGuias(req.body);
    if (v.error) return res.status(400).json({ ok: false, error: v.error });
    const pedido = req.body && req.body.ajuste;
    let ajuste = ajusteDeGuias(db);
    if (!ajuste) {
      if (pedido === 'nuevo') {
        // se crea abajo, adentro de la transacción
      } else if (pedido != null && pedido !== '' && ajusteVivo(db, pedido)) {
        // ok
      } else {
        return res.status(400).json({ ok: false, error: 'Elegí a qué ajuste del cuadro van estos importes.' });
      }
    }
    const u = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(usuarioId(req));
    const quien = (u && u.nombre) || (req.user && req.user.nombre) || null;
    let cargaId = null, reemplazadas = 0;
    db.transaction(() => {
      if (!ajuste) {
        if (pedido === 'nuevo') {
          const id = Number(db.prepare(`INSERT INTO pl_abasto_ajustes (rubro, nombre, creado_por, fuente)
            VALUES ('utilidad', ?, ?, 'guias')`).run(GUIAS_AJUSTE_NOMBRE, usuarioId(req)).lastInsertRowid);
          ajuste = { id, nombre: GUIAS_AJUSTE_NOMBRE, rubro: 'utilidad' };
        } else {
          db.prepare(`UPDATE pl_abasto_ajustes SET fuente = 'guias', modificado_por = ?,
            modificado_en = datetime('now','localtime') WHERE id = ?`).run(usuarioId(req), Number(pedido));
          ajuste = ajusteDeGuias(db);
        }
      }
      reemplazadas = Number(db.prepare('DELETE FROM pl_abasto_guias WHERE fecha BETWEEN ? AND ?')
        .run(v.desde, v.hasta).changes) || 0;
      cargaId = Number(db.prepare(`INSERT INTO pl_abasto_guias_cargas (archivo, empresa, desde, hasta, guias,
          reemplazadas, total, pendiente, usuario_id, usuario_nombre) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(v.archivo || null, v.empresa || null, v.desde, v.hasta, v.guias.length, reemplazadas, v.total,
          v.pendiente, usuarioId(req), quien).lastInsertRowid);
      const ins = db.prepare(`INSERT INTO pl_abasto_guias (carga_id, proveedor, guia, linea, fecha, mes, producto,
        cantidad, resto, precio, importe, pendiente) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      for (const x of v.guias) {
        ins.run(cargaId, x.proveedor, x.guia, x.linea, x.fecha, x.mes, x.producto, x.cantidad, x.resto, x.precio,
          x.importe, x.pendiente);
      }
    })();
    const meses = {};
    for (const x of v.guias) meses[x.mes] = r2((meses[x.mes] || 0) + x.pendiente);
    res.json({ ok: true, data: { carga_id: cargaId, guias: v.guias.length, reemplazadas, total: v.total,
      pendiente: v.pendiente, desde: v.desde, hasta: v.hasta, ajuste, meses } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// «REVISADO» (V1163). Pablo, 9/12/2026: «permitime poner un tilde o un Revisado si ya lo revisé
// con el proveedor y está ok que figure sin precio. Debo poder poner uno por proveedor por mes».
// Marcar y desmarcar es operar: no borra nada que alguien haya cargado, es una anotación. Los
// renglones sin precio los cuenta el servidor —con la misma regla que la pantalla: sin precio y
// con resto—, no los manda la pantalla.
router.post('/guias/revisado', requireAuth, (req, res) => {
  try {
    const b = req.body || {};
    const proveedor = String(b.proveedor == null ? '' : b.proveedor).trim();
    const mes = String(b.mes == null ? '' : b.mes);
    if (!proveedor || proveedor.length > 200) return res.status(400).json({ ok: false, error: 'Falta el proveedor.' });
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return res.status(400).json({ ok: false, error: 'El mes no es válido.' });
    if (b.revisado === false) {
      db.prepare('DELETE FROM pl_abasto_guias_revisadas WHERE proveedor = ? AND mes = ?').run(proveedor, mes);
      return res.json({ ok: true, data: { proveedor, mes, revisado: false } });
    }
    const n = db.prepare(`SELECT COUNT(*) AS n FROM pl_abasto_guias WHERE proveedor = ? AND mes = ?
      AND NOT (precio > 0) AND resto > 0`).get(proveedor, mes).n;
    if (!n) return res.status(400).json({ ok: false, error: 'Ese proveedor no tiene renglones sin precio en ese mes.' });
    const u = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(usuarioId(req));
    const quien = (u && u.nombre) || (req.user && req.user.nombre) || null;
    db.prepare(`INSERT INTO pl_abasto_guias_revisadas (proveedor, mes, renglones, usuario_id, usuario_nombre)
      VALUES (?,?,?,?,?) ON CONFLICT(proveedor, mes) DO UPDATE SET renglones = excluded.renglones,
      usuario_id = excluded.usuario_id, usuario_nombre = excluded.usuario_nombre,
      creado_en = datetime('now','localtime')`).run(proveedor, mes, n, usuarioId(req), quien);
    res.json({ ok: true, data: { proveedor, mes, revisado: true, renglones: n } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── UN ASIENTO ENTERO ────────────────────────────────────────────────────────
// V1061. Pablo, 15/9/2026, mirando los asientos de un importe: «aquí sería bueno que me muestre el
// asiento completo». Todos sus renglones —los del patrimonio también— con sus totales. Un asiento
// es su número y su fecha, como en la contrapartida.
// Los asientos completos de un conjunto de renglones: todas sus cuentas, no sólo las del rubro.
// Se piden por número Y fecha porque el mismo número se repite entre ejercicios.
function asientosEnteros(db, filas) {
  const claves = [];
  const vistas = new Set();
  for (const f of filas) {
    if (!f.asiento) continue;
    const k = f.asiento + '|' + f.fecha;
    if (!vistas.has(k)) { vistas.add(k); claves.push({ asiento: f.asiento, fecha: f.fecha }); }
  }
  const out = [];
  for (let i = 0; i < claves.length; i += 400) {
    const lote = claves.slice(i, i + 400);
    const q = lote.map(() => '?').join(',');
    const reng = db.prepare(`SELECT m.asiento, m.fecha, m.cuenta, COALESCE(c.nombre, m.cuenta) AS nombre,
        m.debe, m.haber
      FROM pl_abasto_movimientos m LEFT JOIN pl_abasto_cuentas c ON c.cuenta = m.cuenta
      WHERE m.asiento IN (${q}) ORDER BY m.id`).all(...lote.map((x) => x.asiento));
    const por = new Map();
    for (const x of reng) {
      const k = x.asiento + '|' + x.fecha;
      if (!por.has(k)) por.set(k, []);
      por.get(k).push({ cuenta: x.cuenta, nombre: x.nombre, debe: x.debe, haber: x.haber });
    }
    for (const c of lote) {
      const renglones = por.get(c.asiento + '|' + c.fecha) || [];
      const debe = r2(renglones.reduce((s, x) => s + (Number(x.debe) || 0), 0));
      const haber = r2(renglones.reduce((s, x) => s + (Number(x.haber) || 0), 0));
      out.push({ asiento: c.asiento, fecha: c.fecha, renglones, debe, haber, diferencia: r2(debe - haber) });
    }
  }
  return out;
}

router.get('/asiento', requireAuth, (req, res) => {
  try {
    const asiento = String(req.query.asiento || '').trim(), fecha = String(req.query.fecha || '');
    if (!asiento || !FECHA.test(fecha)) return res.status(400).json({ ok: false, error: 'Falta el asiento o su fecha.' });
    const renglones = db.prepare(`SELECT m.cuenta, COALESCE(c.nombre, m.cuenta) AS nombre, m.debe, m.haber
      FROM pl_abasto_movimientos m LEFT JOIN pl_abasto_cuentas c ON c.cuenta = m.cuenta
      WHERE m.asiento = ? AND m.fecha = ? ORDER BY m.id`).all(asiento, fecha)
      .map((x) => ({ cuenta: x.cuenta, nombre: x.nombre, debe: x.debe, haber: x.haber }));
    if (!renglones.length) return res.status(404).json({ ok: false, error: 'Ese asiento no está en el libro diario cargado.' });
    const debe = r2(renglones.reduce((s, x) => s + (Number(x.debe) || 0), 0));
    const haber = r2(renglones.reduce((s, x) => s + (Number(x.haber) || 0), 0));
    res.json({ ok: true, data: { asiento, fecha, renglones, debe, haber, diferencia: r2(debe - haber) } });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LOS ASIENTOS DE UN IMPORTE ───────────────────────────────────────────────
router.get('/detalle', requireAuth, (req, res) => {
  try {
    const desde = String(req.query.desde || ''), hasta = String(req.query.hasta || '');
    if (!MES.test(desde) || !MES.test(hasta)) return res.status(400).json({ ok: false, error: 'Falta el período.' });
    const vacio = { renglones: 0, debe: 0, haber: 0 };
    let donde, params;
    const buscar = String(req.query.buscar || '').trim();
    if (buscar) {
      // Siempre hay al menos una palabra: acá se llega con `buscar` ya recortado y no vacío.
      const todas = palabrasDeBusqueda(buscar);
      const palabras = todas.slice(0, BUSCA_PALABRAS_MAX);
      // El % y el _ del usuario son texto, no comodines: sin escaparlos, buscar «%» trae todo.
      const like = (p) => '%' + p.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
      donde = 'm.mes BETWEEN ? AND ? AND '
        + palabras.map(() => `${BUSCA_SQL} LIKE ? ESCAPE '\\'`).join(' AND ');
      params = [desde, hasta, ...palabras.map(like)];
      // BUSCANDO ENTRA EL ASIENTO ENTERO, no sólo el renglón que coincide: la cuenta del
      // proveedor coincide, pero lo que hay que ver es contra qué se registró. Por eso los
      // renglones se piden SÓLO por el período —el grupo ya los acota al asiento encontrado—.
      return detalleDe(req, res, donde, params, vacio, 'm.mes BETWEEN ? AND ?', [desde, hasta],
        CUENTAS_BUSCA, { palabras: palabras.length, palabras_pedidas: todas.length });
    }
    let cuentas = [];
    const { rubroDe, tambienVentas } = rubrosDeCuentas(db);
    if (req.query.cuenta) {
      const c = String(req.query.cuenta);
      // Las que están en el cuadro: las de resultado, y una del patrimonio con título.
      if (!esCuentaDeResultado(c) && rubroDe(c) === SIN_ASIGNAR) {
        return res.status(400).json({ ok: false, error: 'Esa cuenta no está en el cuadro.' });
      }
      cuentas = [c];
    } else if (esRubro(req.query.rubro) && req.query.rubro !== SIN_ASIGNAR) {
      cuentas = db.prepare('SELECT DISTINCT cuenta FROM pl_abasto_movimientos WHERE mes BETWEEN ? AND ?')
        .all(desde, hasta).map((x) => x.cuenta)
        .filter((c) => rubroDe(c) === req.query.rubro || (req.query.rubro === 'ventas' && tambienVentas(c)));
    } else {
      return res.status(400).json({ ok: false, error: 'Falta la cuenta o el rubro.' });
    }
    if (!cuentas.length) return res.json({ ok: true, data: { filas: [], total: vacio, recortado: 0 } });
    const q = cuentas.map(() => '?').join(',');
    donde = `m.mes BETWEEN ? AND ? AND m.cuenta IN (${q})`;
    params = [desde, hasta, ...cuentas];
    return detalleDe(req, res, donde, params, vacio);
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// El cuerpo del detalle, con el «de dónde salen las filas» ya resuelto: por rubro, por cuenta o
// por lo que se buscó. EL JOIN A LAS CUENTAS VA EN TODAS LAS CONSULTAS, también en la del total:
// el buscador mira el NOMBRE de la cuenta, y sin el join ese nombre no existe.
function detalleDe(req, res, donde, params, vacio, dondeFilas, paramsFilas, cte, extra) {
  try {
    // De dónde sale «c»: la tabla de cuentas, o el CTE con el nombre ya normalizado del buscador.
    const con = cte ? 'WITH ' + cte + ' ' : '';
    const tablaC = cte ? 'cbus' : 'pl_abasto_cuentas';
    const total = db.prepare(`${con}SELECT COUNT(*) AS renglones, ROUND(COALESCE(SUM(m.debe),0), 2) AS debe,
        ROUND(COALESCE(SUM(m.haber),0), 2) AS haber
      FROM pl_abasto_movimientos m LEFT JOIN ${tablaC} c ON c.cuenta = m.cuenta
      WHERE ${donde}`).get(...params);
    const col = ORDEN_DETALLE[String(req.query.orden || '')] ? String(req.query.orden) : 'fecha';
    const desc = String(req.query.desc || '1') !== '0';
    const completo = String(req.query.completo || '') === '1';
    const tope = completo ? EXCEL_MAX : DETALLE_MAX;
    // La clave del asiento: su renglón más grande cuando se pide de mayor a menor, el más chico
    // cuando se pide al revés. Así el primero de la lista es siempre el que el encabezado promete.
    const agg = desc ? 'MAX' : 'MIN';
    const sent = desc ? 'DESC' : 'ASC';
    const grupos = db.prepare(`${con}SELECT ${GRUPO_SQL} AS g, ${agg}(${ORDEN_DETALLE[col]}) AS k
      FROM pl_abasto_movimientos m LEFT JOIN ${tablaC} c ON c.cuenta = m.cuenta
      WHERE ${donde} GROUP BY g ORDER BY k ${sent}, g ${sent} LIMIT ${tope}`).all(...params);
    const cuantos = db.prepare(`${con}SELECT COUNT(*) AS n FROM (SELECT ${GRUPO_SQL} AS g
      FROM pl_abasto_movimientos m LEFT JOIN ${tablaC} c ON c.cuenta = m.cuenta
      WHERE ${donde} GROUP BY g)`).get(...params).n;
    const puesto = new Map(grupos.map((x, i) => [x.g, i]));
    const filas = [];
    for (let i = 0; i < grupos.length; i += 400) {
      const lote = grupos.slice(i, i + 400).map((x) => x.g);
      const q2 = lote.map(() => '?').join(',');
      filas.push(...db.prepare(`SELECT m.fecha, m.asiento, m.cuenta, COALESCE(c.nombre, m.cuenta) AS nombre,
          m.debe, m.haber, m.id, ${GRUPO_SQL} AS grupo
        FROM pl_abasto_movimientos m LEFT JOIN pl_abasto_cuentas c ON c.cuenta = m.cuenta
        WHERE ${dondeFilas || donde} AND ${GRUPO_SQL} IN (${q2})`).all(...(paramsFilas || params), ...lote));
    }
    // El orden final: los asientos como los eligió la consulta, y adentro de cada uno el mismo
    // criterio, para que el primer renglón de cada bloque sea el que lo puso donde está.
    const valor = (f) => (col === 'cuenta' ? f.nombre : f[col]);
    filas.sort((a, b) => {
      const pa = puesto.get(a.grupo), pb = puesto.get(b.grupo);
      if (pa !== pb) return pa - pb;
      const va = valor(a), vb = valor(b);
      if (va !== vb) return (va > vb ? 1 : -1) * (desc ? -1 : 1);
      return a.id - b.id;
    });
    contrapartidas(db, filas);
    marcarSinPareja(db, filas);
    // BUSCANDO, EL PIE SUMA LO QUE SE VE. El total de arriba cuenta los renglones que coinciden,
    // pero abajo se muestran los asientos ENTEROS: dejar ese total sería un pie que no es la suma
    // de su propia lista, que es el defecto que más confunde en esta pantalla.
    const suyo = dondeFilas ? { renglones: filas.length,
      debe: r2(filas.reduce((s, f) => s + (Number(f.debe) || 0), 0)),
      haber: r2(filas.reduce((s, f) => s + (Number(f.haber) || 0), 0)) } : total;
    const data = Object.assign({ filas, total: suyo, orden: col, desc: desc ? 1 : 0,
      asientos_total: cuantos, recortado: cuantos > grupos.length ? 1 : 0 }, extra || {});
    // PARA EL EXCEL: los asientos ENTEROS, con las cuentas que NO son de este rubro —que son
    // justamente las que explican la operación cuando alguien lo manda a revisar—.
    if (completo) data.asientos = asientosEnteros(db, filas);
    res.json({ ok: true, data });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
}

export default router;
