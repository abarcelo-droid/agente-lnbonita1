// src/servicios/sg_precios.js
// ══ COMPARADOR DE PRECIOS ENTRE CLIENTES · las reglas puras (V1160) ══════════════
//
// Pablo, 5/12/2026: «poder comparar de manera rápida cuánto nos está pagando cada cliente,
// por familia de productos: damascos (y luego su descripción), melón (luego su
// descripción)... por semana primero y por fecha después. De menos específico a más
// específico».
//
// LA FUENTE ES EL «INFORME DE VENTAS» DEL OTRO SISTEMA (informeventas.xls): lo REMITIDO a
// cada cliente, agrupado por cliente → remito → partida, con la fecha en que SALIÓ la
// mercadería. Se eligió ése y no los otros dos que se probaron:
//   · la cuenta corriente del cliente trae la fecha de la LIQUIDACIÓN, no la del envío;
//   · el «informe de ventas detallado» trae un precio NETO repartido entre renglones que no
//     coincide con ningún papel (Romero: $46.000 en la liquidación, $22.680 ahí).
// El precio de este informe coincide al peso con la liquidación del cliente (se verificó con
// los cuatro remitos de Romero), y un remito que todavía no se liquidó viene en $0.
//
// UN RENGLÓN EN $0 NO ES UN PRECIO DE CERO: es mercadería que todavía no tiene precio.
// Entra al conteo de bultos como «sin precio» y queda AFUERA de todos los promedios.
// Promediar con un cero haría parecer que el cliente que todavía no liquidó paga menos.
//
// Estas funciones no tocan la base: las prueba test/sg_precios.test.mjs.

// ── EL CLIENTE ─────────────────────────────────────────────────────────────────
// El archivo no trae CUIT: el nombre es lo único que identifica al cliente. Y viene escrito
// de dos maneras para el mismo («BORGO JORGE RAMON» y «BORGO JORGE RAMON.», «COMEX
// FRUTICOLA S.A» y «COMEX FRUTICOLA S.A.»). La CLAVE es el nombre sin puntuación, sin
// acentos y con los espacios colapsados: las dos maneras caen en la misma.
//
// La ñ SE QUEDA: es una letra, y «PEÑA» y «PENA» pueden ser dos clientes.
export function claveCliente(nombre) {
  return String(nombre == null ? '' : nombre).toUpperCase()
    .replace(/Ñ/g, '\u0001')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\u0001/g, 'Ñ')
    .replace(/[^A-Z0-9Ñ]+/g, ' ')
    .trim();
}

// ── EL PRODUCTO ────────────────────────────────────────────────────────────────
// La descripción viene así: «DAMASCO ... LNB 10 CUBETAS BANDEJA CARTON  CAJA 5 KG.».
//   · la PRIMERA PALABRA es la familia (DAMASCO);
//   · lo que sigue, hasta el DOBLE espacio, es la descripción del producto;
//   · lo que va después del doble espacio es el envase con el que se remitió.
// Los «...» y «..» son campos vacíos del otro sistema (variedad, calibre): se sacan para
// que «DAMASCO ... ... 10 KG CAJA» se lea «10 KG CAJA».
export function partirDescripcion(desc) {
  const s = String(desc == null ? '' : desc).replace(/\r?\n/g, ' ');
  const corte = s.search(/\S\s{2,}\S/);
  const izq = corte >= 0 ? s.slice(0, corte + 1) : s;
  const der = corte >= 0 ? s.slice(corte + 1) : '';
  const limpio = (t) => t.replace(/\.{2,}/g, ' ').replace(/\s+/g, ' ').trim();
  const partes = limpio(izq).split(' ');
  const familia = (partes.shift() || '').toUpperCase();
  return {
    familia: familia || 'SIN FAMILIA',
    producto: partes.join(' ') || '(sin descripción)',
    envase: limpio(der),
  };
}

// ── LA SEMANA ──────────────────────────────────────────────────────────────────
// La semana es de LUNES a domingo y se nombra por su lunes. Se calcula en UTC para que
// el horario de verano de nadie corra un día.
export function lunesDe(fecha) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const dia = (d.getUTCDay() + 6) % 7; // lunes = 0
  d.setUTCDate(d.getUTCDate() - dia);
  return d.toISOString().slice(0, 10);
}

export const RENGLONES_MAX = 50000;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
// Una fecha que existe: «2026-02-31» tiene la forma pero no es un día.
function fechaReal(s) {
  if (!FECHA.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ── LA CARGA ───────────────────────────────────────────────────────────────────
// El panel lee el Excel y manda los renglones. Acá se valida todo antes de escribir nada.
//
// EL PERÍODO LO DAN LA PRIMERA Y LA ÚLTIMA FECHA DEL ARCHIVO. El informe no trae «Desde /
// Hasta» y no se le puede agregar (Pablo, 5/12/2026: «usá la primera y última fecha como
// período»). La carga pisa ese período entero, para todos los clientes: un remito que se
// anuló en el otro sistema desaparece de acá con la carga siguiente.
export function validarCargaPrecios(body) {
  const b = body || {};
  const filas = Array.isArray(b.renglones) ? b.renglones : null;
  if (!filas) return { error: 'No llegaron renglones' };
  if (!filas.length) return { error: 'El archivo no trae ningún remito' };
  if (filas.length > RENGLONES_MAX) return { error: `Son ${filas.length} renglones: el máximo por carga es ${RENGLONES_MAX}` };
  const renglones = [];
  let desde = null, hasta = null;
  for (let i = 0; i < filas.length; i++) {
    const f = filas[i] || {};
    const n = i + 1;
    const cliente = String(f.cliente == null ? '' : f.cliente).trim();
    if (!cliente || !claveCliente(cliente)) return { error: `El renglón ${n} no trae cliente` };
    const remito = String(f.remito == null ? '' : f.remito).trim();
    if (!remito) return { error: `El renglón ${n} (${cliente}) no trae número de remito` };
    const fecha = String(f.fecha || '');
    if (!fechaReal(fecha)) {
      return { error: `El renglón ${n} (${cliente}, remito ${remito}) no trae una fecha válida` };
    }
    const descripcion = String(f.descripcion == null ? '' : f.descripcion).trim();
    if (!descripcion) return { error: `El renglón ${n} (${cliente}, remito ${remito}) no trae descripción` };
    const cantidad = Number(f.cantidad), precio = Number(f.precio || 0), total = Number(f.total || 0);
    if (![cantidad, precio, total].every(Number.isFinite)) {
      return { error: `El renglón ${n} (${cliente}, remito ${remito}) tiene una cantidad o un precio que no es un número` };
    }
    const { familia, producto, envase } = partirDescripcion(descripcion);
    renglones.push({
      cliente, clave: claveCliente(cliente), remito, fecha,
      partida: String(f.partida == null ? '' : f.partida).trim(),
      descripcion, familia, producto, envase,
      cantidad, precio: r2(precio), total: r2(total),
    });
    if (!desde || fecha < desde) desde = fecha;
    if (!hasta || fecha > hasta) hasta = fecha;
  }
  const claves = new Set(renglones.map((r) => r.clave));
  return {
    desde, hasta, renglones,
    archivo: String(b.archivo || '').slice(0, 200),
    clientes: claves.size,
    remitos: new Set(renglones.map((r) => r.clave + '|' + r.remito)).size,
    sin_precio: renglones.filter((r) => !(r.precio > 0)).length,
  };
}
