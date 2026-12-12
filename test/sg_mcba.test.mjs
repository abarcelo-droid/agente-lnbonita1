// ══ COMPARADOR · LOS PRECIOS DEL MERCADO CENTRAL DE BUENOS AIRES (V1165) ══════════════════
//
// El lector de src/servicios/sg_mcba.js: lee de la página del Mercado Central los ZIP mensuales
// de frutas, una planilla por día, y guarda los precios que usa «Contra el Mercado Central».
//
// NINGÚN TEST SALE A INTERNET. La página y los ZIP los sirve un fetch de mentira, y las planillas
// se ARMAN byte por byte como las del Mercado: Excel 2.1 (BIFF2), con la Ñ en la página de
// códigos de DOS (el byte 0xA5, que leído como latin-1 es «¥»).
//
// Lo que se clava acá:
//   · qué filas se guardan y cuáles no: la «Prom.Esp.» MARCADA, un precio en 0 como «sin dato»,
//     y nada del encabezado ni de los renglones vacíos o sin precio;
//   · la fecha sale del ENCABEZADO de la planilla, no del nombre del ZIP ni del archivo;
//   · un día repetido se guarda UNA vez, y los días hábiles sin planilla se avisan;
//   · traer dos veces lo mismo no duplica;
//   · un error de red, un ZIP o una planilla rotos se avisan y NO tocan lo ya guardado;
//   · el pedido sale con un User-Agent genérico, sin datos de nadie, sólo a mercadocentral.gob.ar
//     y sólo por los meses del período.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(RAIZ, rel)).href);
const M = await imp('src/servicios/sg_mcba.js');

// Red de seguridad: si algún test se olvida de pasar su fetch de mentira, no sale a internet: falla.
const FETCH_REAL = globalThis.fetch;
const AFUERA = [];
globalThis.fetch = async (url) => { AFUERA.push(String(url)); throw new Error('un test quiso salir a internet: ' + url); };

// ── Una planilla como las del Mercado: Excel 2.1 (BIFF2), registro por registro ──────────
// Un texto puede venir como Buffer: los bytes crudos del programa de DOS.
function biff2(aoa, { codepage } = {}) {
  const partes = [];
  const reg = (tipo, datos) => {
    const h = Buffer.alloc(4);
    h.writeUInt16LE(tipo, 0);
    h.writeUInt16LE(datos.length, 2);
    partes.push(h, datos);
  };
  reg(0x0009, Buffer.from([0x02, 0x00, 0x10, 0x00]));          // BOF: Excel 2.1, una hoja
  if (codepage) { const d = Buffer.alloc(2); d.writeUInt16LE(codepage, 0); reg(0x0042, d); }
  const dim = Buffer.alloc(8);
  dim.writeUInt16LE(aoa.length, 2);
  dim.writeUInt16LE(14, 6);
  reg(0x0000, dim);                                             // DIMENSIONS
  aoa.forEach((fila, r) => fila.forEach((v, c) => {
    if (v === '' || v == null) return;
    if (typeof v === 'number') {                                // NUMBER
      const d = Buffer.alloc(15);
      d.writeUInt16LE(r, 0); d.writeUInt16LE(c, 2); d.writeDoubleLE(v, 7);
      reg(0x0003, d);
    } else {                                                    // LABEL
      const b = Buffer.isBuffer(v) ? v : Buffer.from(String(v), 'latin1');
      const d = Buffer.alloc(8 + b.length);
      d.writeUInt16LE(r, 0); d.writeUInt16LE(c, 2); d[7] = b.length; b.copy(d, 8);
      reg(0x0004, d);
    }
  }));
  reg(0x000a, Buffer.alloc(0));                                 // EOF
  partes.push(Buffer.from([0, 0, 0]));                          // las del Mercado traen relleno
  return Buffer.concat(partes);
}

// ── Un ZIP armado a mano: [{ nombre, datos, guardado?, modif?, crcMal?, marcas? }] ─────────
function zip(entradas) {
  const locales = [], centrales = [];
  let off = 0;
  for (const e of entradas) {
    const nombre = Buffer.from(e.nombre, 'utf8');
    const datos = Buffer.isBuffer(e.datos) ? e.datos : Buffer.from(e.datos || '');
    const metodo = e.guardado ? 0 : 8;
    const comp = metodo ? zlib.deflateRawSync(datos) : datos;
    const crc = (zlib.crc32(datos) ^ (e.crcMal ? 1 : 0)) >>> 0;
    const [dia, hora] = horaDos(e.modif || '2026-11-30T13:00');
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(metodo, 8);
    lh.writeUInt16LE(hora, 10); lh.writeUInt16LE(dia, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(datos.length, 22); lh.writeUInt16LE(nombre.length, 26);
    locales.push(lh, nombre, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(e.marcas || 0, 8);
    ch.writeUInt16LE(metodo, 10); ch.writeUInt16LE(hora, 12); ch.writeUInt16LE(dia, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(datos.length, 24); ch.writeUInt16LE(nombre.length, 28);
    ch.writeUInt32LE(off, 42);
    centrales.push(ch, nombre);
    off += 30 + nombre.length + comp.length;
  }
  const dir = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(entradas.length, 8); fin.writeUInt16LE(entradas.length, 10);
  fin.writeUInt32LE(dir.length, 12); fin.writeUInt32LE(off, 16);
  return Buffer.concat([...locales, dir, fin]);
}
function horaDos(t) {
  const [f, h = '00:00'] = t.split('T');
  const [y, m, d] = f.split('-').map(Number);
  const [hh, mi] = h.split(':').map(Number);
  return [((y - 1980) << 9) | (m << 5) | d, (hh << 11) | (mi << 5)];
}

// ── El contenido: una planilla por día, como la del Mercado ───────────────────────────────
// El precio por kilo del damasco lleva el día adentro (4000 + día) para saber de qué planilla
// salió cada cosa. 7 renglones por día, 3 de ellos «Prom.Esp.».
const PINA = Buffer.from([0x50, 0x49, 0xa5, 0x41]);            // «PIÑA» como la escribe DOS (850)
const ENC = (f) => {
  const s = f.slice(8, 10) + f.slice(5, 7) + f.slice(2, 4);
  return ['ESP', 'VAR', 'PROC', 'ENV', 'KG', 'CAL', 'TAM', 'GRADO', 'MA' + s, 'MO' + s, 'MI' + s, 'MAPK', 'MOPK', 'MIPK'];
};
function planilla(fecha, { pina = PINA, damasco, encabezado } = {}) {
  const dk = damasco ?? 4000 + Number(fecha.slice(8, 10));
  return [
    encabezado || ENC(fecha),
    ['ANANA', '', 'BRASIL', 'CA', 18, 'EL', '010/012', '', 42000, 40000, 38000, 2333.33, 2222.22, 2111.11],
    ['ANANA', pina, 'ECUADOR', 'CA', 22, 'EL', '012/014', '', 45000, 43000, 42000, 2045.45, 1954.55, 1909.09],
    ['ANANA', 'Prom.Esp.', '', '', 0, '', '', '', 0, 41500, 0, 0, 2088.39, 0],
    ['DAMASCO', 'CASTEL BRI', 'SAN JUAN', 'CA', 10, 'EL', 'GRANEL', '', dk * 10 + 2000, dk * 10, dk * 10 - 2000, dk + 200, dk, dk - 200],
    ['DAMASCO', 'Prom.Esp.', '', '', 0, '', '', '', 0, dk * 10, 0, 0, dk, 0],
    ['SANDIA', '', 'CHACO', 'GR', 0, 'EL', 'GRANEL', '', 0, 0, 0, 800, 700, 600],
    ['SANDIA', 'Prom.Esp.', '', '', 0, '', '', '', 0, 9000, 0, 0, 700, 0],
  ];
}
const POR_DIA = 7;
const rf = (f) => 'RF' + f.slice(8, 10) + f.slice(5, 7) + f.slice(2, 4) + '.XLS';
const xls = (f, o = {}) => ({ nombre: o.nombre || rf(f), datos: biff2(planilla(f, o)), modif: o.modif || f + 'T13:00' });
// Noviembre 2026 como el de verdad: todos los días hábiles menos el 9, el 11 y el 23, y además
// la planilla del 1/7 (con el damasco a 9999 para reconocerla).
const NOV = ['02', '03', '04', '05', '06', '10', '12', '13', '16', '17', '18', '19', '20', '24', '25', '26', '27', '30']
  .map((d) => '2026-11-' + d);
const zipNoviembre = () => zip([
  ...NOV.map((f) => xls(f)),
  xls('2026-07-01', { damasco: 9999, modif: '2026-07-01T13:35' }),
]);

// ── La página y el fetch de mentira ──────────────────────────────────────────────────────
const CARPETA = 'https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/';
const PAGINA = M.PAGINAS_MCBA[0];
const HOY = '2026-12-12';
function paginaCon(nombres, extra = '') {
  const link = (n) => '<span class="file"><img class="file-icon" alt="Icono de paquete" title="application/zip" '
    + 'src="/modules/file/icons/package-x-generic.png" /> <a href="' + CARPETA + encodeURI(n)
    + '" type="application/zip; length=1000">' + n.replace(/_\d\.zip$/i, '.zip') + '</a></span>';
  return '<!DOCTYPE html><html><body><div class="parrafos"><h3>\tPrecios mayoristas de frutas</h3><div class="descargas">'
    + nombres.filter((n) => !/^HORT/i.test(n)).map(link).join('\t') + '</div></div>'
    + '<div class="parrafos"><h3>\tPrecios mayoristas de hortalizas</h3><div class="descargas">'
    + nombres.filter((n) => /^HORT/i.test(n)).map(link).join('\t') + '</div></div>' + extra + '</body></html>';
}
// archivos: { 'FRUTAS_NOVIEMBRE-26.zip': Buffer }. caidas: { nombre o URL: status | Error | 'colgada' }.
function web(archivos, { pagina, caidas = {} } = {}) {
  const pedidos = [];
  const fetchImpl = async (url, init = {}) => {
    pedidos.push({ url, init });
    const nombre = decodeURIComponent(url.split('/').pop());
    const c = caidas[url] ?? caidas[nombre];
    if (c === 'colgada') return new Promise(() => {});
    if (typeof c === 'number') return new Response('caído', { status: c });
    if (c) throw c;
    if (M.PAGINAS_MCBA.includes(url)) return new Response(pagina ?? paginaCon(Object.keys(archivos)), { status: 200 });
    if (archivos[nombre]) return new Response(archivos[nombre], { status: 200 });
    return new Response('no está', { status: 404 });
  };
  return { fetchImpl, pedidos, urls: () => pedidos.map((p) => p.url) };
}
const sinRed = (code) => Object.assign(new TypeError('fetch failed'), { cause: { code } });

function base() {
  const db = new DatabaseSync(':memory:');
  M.crearTablasMcba(db);
  return db;
}
const contar = (db) => db.prepare('SELECT COUNT(*) AS n FROM sg_mcba_precios').get().n;
const fechas = (db, o = {}) => [...new Set(M.leerMcba(db, o).map((f) => f.fecha))];
const del = (db, fecha) => M.leerMcba(db, { desde: fecha, hasta: fecha });
const damascoDel = (db, fecha) => del(db, fecha).find((f) => f.especie === 'DAMASCO' && !f.promedio).mo_kg;
const traer = (db, w, desde, hasta, o = {}) => M.importarMcba(db, { desde, hasta, hoy: HOY, fetchImpl: w.fetchImpl, ...o });

// ══════════════════════════════════════════════════════════════════════════════════════════
// 1 · LA PLANILLA
// ══════════════════════════════════════════════════════════════════════════════════════════
test('la planilla del Mercado (Excel 2.1) se lee byte por byte, y la Ñ de DOS sale Ñ', () => {
  const aoa = M.leerBiff2(biff2(planilla('2026-11-25')));
  assert.equal(aoa.length, 8);
  assert.deepEqual(aoa[0], ENC('2026-11-25'));
  assert.deepEqual(aoa[1], ['ANANA', '', 'BRASIL', 'CA', 18, 'EL', '010/012', '', 42000, 40000, 38000, 2333.33, 2222.22, 2111.11]);
  assert.equal(aoa[2][1], 'PIÑA', 'el byte 0xA5 es la Ñ en la página de códigos 850');
  assert.equal(aoa[3][1], 'Prom.Esp.');
  // El resto de las letras de la página 850 que puede traer una planilla: ñ É á é í ó ú ü.
  const letras = M.leerBiff2(biff2([['ESP'], [Buffer.from([0xa4, 0x90, 0xa0, 0x82, 0xa1, 0xa2, 0xa3, 0x81])]]));
  assert.equal(letras[1][0], 'ñÉáéíóúü');
  // Si la planilla DICE que es de Windows (CODEPAGE 1252), se le cree: 0xD1 es Ñ.
  const win = M.leerBiff2(biff2([['ESP'], [Buffer.from([0x50, 0x49, 0xd1, 0x41])]], { codepage: 1252 }));
  assert.equal(win[1][0], 'PIÑA');
  // Un entero (registro INTEGER), un casillero vacío (BLANK) y un BOOLERR también se leen: un
  // verdadero/falso queda como tal, y un error de Excel (#DIV/0!) queda vacío, nunca «verdadero».
  const b = biff2([['ESP', 'KG']]);
  const extra = Buffer.from([0x02, 0x00, 0x09, 0x00, 1, 0, 1, 0, 0, 0, 0, 22, 0, 0x01, 0x00, 0x07, 0x00, 1, 0, 0, 0, 0, 0, 0,
    0x05, 0x00, 0x09, 0x00, 1, 0, 2, 0, 0, 0, 0, 1, 0, 0x05, 0x00, 0x09, 0x00, 1, 0, 3, 0, 0, 0, 0, 0x07, 1]);
  const conEntero = Buffer.concat([b.subarray(0, b.length - 7), extra, b.subarray(b.length - 7)]);
  assert.deepEqual(M.leerBiff2(conEntero), [['ESP', 'KG', '', ''], ['', 22, true, '']]);
});

test('una planilla cortada no se lee a medias, y un formato que no es el de siempre pasa al paquete xlsx', async () => {
  const entera = biff2(planilla('2026-11-25'));
  // Cortada: tira (y la importación la avisa). Nunca devuelve la mitad, que borraría el día.
  assert.throws(() => M.leerBiff2(entera.subarray(0, 200)), /cortada/);
  assert.throws(() => M.leerBiff2(entera.subarray(0, entera.length - 7)), /cortada/, 'sin el registro del final');
  // Una fórmula (o cualquier casillero que el lector propio no conoce): no se saltea a escondidas.
  const formula = Buffer.from([0x06, 0x00, 0x11, 0x00, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f, 0, 0]);
  assert.equal(M.leerBiff2(Buffer.concat([entera.subarray(0, 8), formula, entera.subarray(8)])), null);
  // Con contraseña (FILEPASS): lo que sigue viene cifrado; tampoco se lee acá.
  const filepass = Buffer.from([0x2f, 0x00, 0x04, 0x00, 0x12, 0x34, 0x56, 0x78]);
  assert.equal(M.leerBiff2(Buffer.concat([entera.subarray(0, 8), filepass, entera.subarray(8)])), null);
  assert.equal(M.leerBiff2(Buffer.from('PK\u0003\u0004 esto es un xlsx')), null);
  // Lo que no es BIFF2 va al paquete xlsx. Si falta, lo dice y cómo se arregla.
  await assert.rejects(M.leerPlanilla(Buffer.from('<html>no</html>'), { cargarXlsx: async () => null }), /paquete xlsx.*npm install/);
  // Y con el paquete, se le pide la primera hoja como filas, con los números como números.
  const llamadas = [];
  const falso = {
    read: (buf, o) => { llamadas.push(o); return { SheetNames: ['Hoja1', 'Otra'], Sheets: { Hoja1: { soy: 'la primera' }, Otra: {} } }; },
    utils: { sheet_to_json: (hoja, o) => { llamadas.push(hoja, o); return [['ESP']]; } },
  };
  assert.deepEqual(await M.leerPlanilla(Buffer.from('xlsx'), { cargarXlsx: async () => falso }), [['ESP']]);
  assert.equal(llamadas[0].type, 'buffer');
  assert.deepEqual(llamadas[1], { soy: 'la primera' });
  assert.equal(llamadas[2].header, 1);
  assert.equal(llamadas[2].raw, true);
  assert.equal(llamadas[2].defval, '');
  // La planilla de siempre NO necesita el paquete.
  let pidio = false;
  await M.leerPlanilla(entera, { cargarXlsx: async () => { pidio = true; return null; } });
  assert.equal(pidio, false);
});

test('qué filas se guardan: cada renglón con especie y precio, la «Prom.Esp.» marcada, y un 0 es «sin dato»', () => {
  const aoa = planilla('2026-11-25', { pina: 'PI¥A' });
  aoa.splice(4, 0, ['', '', '', '', '', '', '', '', '', '', '', '', '', '']);              // vacío
  aoa.push(['', 'CAVENDISH', 'ECUADOR', 'CA', 20, 'EL', 'GRANDE', '', 40000, 39000, 38000, 2000, 1950, 1900]); // sin especie
  aoa.push(ENC('2026-11-25'));                                                             // encabezado repetido
  aoa.push(['Fuente: Departamento de Estadística y Precios']);                              // nota al pie
  aoa.push(['KIWI', 'HAYWARD', 'ITALIA', 'CA', 10, 'EL', '025/027', '', 0, 0, 0, 0, 0, 0]);  // ningún precio
  const h = M.filasDeHoja(aoa);
  assert.equal(h.fecha, '2026-11-25');
  assert.equal(h.filas.length, POR_DIA);
  assert.equal(h.descartadas, 4, 'sin especie, encabezado repetido, nota y sin precios (el vacío ni cuenta)');
  assert.deepEqual(h.filas.map((f) => f.especie + '·' + f.promedio),
    ['ANANA·0', 'ANANA·0', 'ANANA·1', 'DAMASCO·0', 'DAMASCO·1', 'SANDIA·0', 'SANDIA·1']);
  assert.equal(h.filas[1].variedad, 'PIÑA', '«¥» de un lector latin-1 vuelve a ser Ñ');
  // La «Prom.Esp.»: guardada y marcada; lo que viene en 0 queda sin dato.
  assert.deepEqual(h.filas[2], {
    fila: 4, especie: 'ANANA', variedad: 'Prom.Esp.', procedencia: '', envase: '', kg: null, calidad: '', tamano: '',
    grado: '', max_bulto: null, mo_bulto: 41500, min_bulto: null, max_kg: null, mo_kg: 2088.39, min_kg: null, promedio: 1,
  });
  // El granel: sin kilos por bulto ni precio por bulto, con precio por kilo.
  const granel = h.filas[5];
  assert.deepEqual([granel.envase, granel.kg, granel.max_bulto, granel.mo_bulto, granel.min_bulto, granel.max_kg, granel.mo_kg, granel.min_kg],
    ['GR', null, null, null, null, 800, 700, 600]);
  // El renglón de la planilla es la clave: se guarda el número de fila de Excel.
  assert.deepEqual(h.filas.map((f) => f.fila), [2, 3, 4, 6, 7, 8, 9]);
  // «PROM ESP» o «Prom. Esp.» también son la fila del promedio.
  for (const v of ['PROM.ESP', 'Prom. Esp.', 'prom esp']) {
    const x = M.filasDeHoja([ENC('2026-11-25'), ['UVA', v, '', '', 0, '', '', '', 0, 5000, 0, 0, 500, 0]]);
    assert.equal(x.filas[0].promedio, 1, v);
  }
});

test('la fecha sale del encabezado (MAddmmaa), nunca del nombre del archivo', () => {
  // Arriba del encabezado puede haber un título: se lo busca.
  const h = M.filasDeHoja([['PRECIOS MAYORISTAS'], [], ...planilla('2026-11-25')]);
  assert.equal(h.fecha, '2026-11-25');
  assert.equal(h.filas[0].fila, 4);
  // Las columnas se buscan por su nombre, en cualquier orden; las que no son obligatorias pueden faltar.
  const enc = ['ESP', 'VAR', 'MAPK', 'MOPK', 'MIPK', 'MA010726', 'MO010726', 'MI010726'];
  const x = M.filasDeHoja([enc, ['UVA', 'RED GLOBE', 1100, 1000, 900, 11000, 10000, 9000]]);
  assert.equal(x.fecha, '2026-07-01');
  assert.deepEqual([x.filas[0].max_kg, x.filas[0].mo_bulto, x.filas[0].kg, x.filas[0].envase], [1100, 10000, null, '']);
  // Dos fechas distintas en el encabezado, una fecha que no existe o columnas que faltan: no se lee.
  const dos = ENC('2026-11-25'); dos[10] = 'MI261126';
  assert.match(M.filasDeHoja([dos]).error, /dos fechas distintas \(25\/11\/2026 y 26\/11\/2026\)/);
  assert.match(M.filasDeHoja([ENC('2026-11-25').map((c) => c.replace('251126', '310226'))]).error, /no existe \(31\/02\/2026\)/);
  assert.equal(M.filasDeHoja([['ESP', 'VAR', 'MA251126', 'MO251126', 'MI251126']]).error, 'le faltan columnas (MAPK, MOPK, MIPK)');
  assert.match(M.filasDeHoja([['ESP', 'VAR', 'PROC'], ['UVA']]).error, /no tiene el encabezado/);
  assert.match(M.filasDeHoja(null).error, /no tiene el encabezado/);
});

test('los precios en texto también se leen, y la Ñ de DOS se arregla en cualquier texto', () => {
  const casos = [[42000, 42000], ['42000', 42000], ['2333.33', 2333.33], ['2.333,33', 2333.33], ['42.000', 42000],
    ['1,5', 1.5], ['$ 1.234', 1234], ['2,333.33', 2333.33], [0, null], ['0', null], ['', null], [-5, null],
    ['abc', null], [null, null], [true, null], [NaN, null], [Infinity, null]];
  for (const [v, n] of casos) assert.equal(M.numeroMcba(v), n, JSON.stringify(v));
  assert.equal(M.textoMcba('  PI¥A  '), 'PIÑA');
  assert.equal(M.textoMcba('NI¤O'), 'NIñO');
  assert.equal(M.textoMcba('RED\u0000  DELICI\t'), 'RED DELICI');
  assert.equal(M.textoMcba(null), '');
  assert.equal(M.textoMcba(18), '18');
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// 2 · LA PÁGINA Y EL ZIP
// ══════════════════════════════════════════════════════════════════════════════════════════
test('los links salen de la página: el mes sale del nombre aunque esté mal escrito, y sólo ZIP del Mercado', () => {
  const html = `
    <h3>Precios mayoristas de frutas</h3>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTRAS_AGOSTO-26_0.zip" type="application/zip; length=359769">FRUTRAS_AGOSTO-26.zip</a>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS%20%20ENERO-26_0.zip">FRUTAS  ENERO-26.zip</a>
    <a href="/sites/default/files/precios_mayoristas/FRUTAS_ABRIL2026_0.zip"><img src="x.png"> FRUTAS_ABRIL2026.zip</a>
    <a class="x" href='http://www.mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS-MAYO-2026.zip'>mayo</a>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_OCTUBRE_26.zip?v=1&amp;w=2">FRUTAS_OCTUBRE_26.zip</a>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTRAS_AGOSTO-26_0.zip">otra vez agosto</a>
    <h3>Precios mayoristas de hortalizas</h3>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/HORTALIZA_SEPTIENBRE_26_0.zip">HORTALIZA_SEPTIENBRE_26.zip</a>
    <a href="https://otro.example.com/FRUTAS_NOVIEMBRE-26.zip">un espejo</a>
    <a href="https://mercadocentral.gob.ar.otro.com/FRUTAS_JULIO_26.zip">parecido</a>
    <a href="javascript:alert(1)">FRUTAS_DICIEMBRE-26.zip</a>
    <a href="https://mercadocentral.gob.ar/informacion/precios-mayoristas">Precios mayoristas</a>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_NOVIEMBRE.zip">sin año</a>
    <a href="https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_Y_HORTALIZAS_MAYO-26.zip">las dos</a>`;
  const l = M.linksDeLaPagina(html, M.PAGINAS_MCBA[0]);
  assert.deepEqual(l.map((x) => [x.rubro, x.mes, x.anio, x.archivo]), [
    ['frutas', 8, 2026, 'FRUTRAS_AGOSTO-26_0.zip'],
    ['frutas', 1, 2026, 'FRUTAS  ENERO-26_0.zip'],
    ['frutas', 4, 2026, 'FRUTAS_ABRIL2026_0.zip'],
    ['frutas', 5, 2026, 'FRUTAS-MAYO-2026.zip'],
    ['frutas', 10, 2026, 'FRUTAS_OCTUBRE_26.zip'],
    ['hortalizas', 9, 2026, 'HORTALIZA_SEPTIENBRE_26_0.zip'],
    ['frutas', null, null, 'FRUTAS_NOVIEMBRE.zip'],
    ['otro', 5, 2026, 'FRUTAS_Y_HORTALIZAS_MAYO-26.zip'],
  ], 'sin repetidos, sin otros sitios, sin lo que no es ZIP; uno que dice frutas Y hortalizas no es de frutas');
  assert.equal(l[2].url, 'https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_ABRIL2026_0.zip', 'el link relativo se completa');
  assert.equal(l[3].url, 'https://www.mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS-MAYO-2026.zip', 'siempre por https');
  assert.equal(l[4].url, 'https://mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_OCTUBRE_26.zip?v=1&w=2');
  assert.equal(l[2].texto, 'FRUTAS_ABRIL2026.zip');
  // Los doce nombres de frutas de la página de verdad (diciembre 2026), uno por uno, y después
  // otras formas que pueden aparecer (inventadas: SETIEMBRE, la abreviatura, el año adelante).
  const reales = {
    'FRUTAS-MAYO-2026.zip': [2026, 5], 'FRUTAS_ABRIL2026_0.zip': [2026, 4], 'FRUTAS_MARZO-2026.zip': [2026, 3],
    'FRUTAS_FEBRERO-26_0.zip': [2026, 2], 'FRUTAS  ENERO-26_0.zip': [2026, 1], 'FRUTA_JUNIO_2026_0.zip': [2026, 6],
    'FRUTAS_JULIO_26.zip': [2026, 7], 'FRUTRAS_AGOSTO-26_0.zip': [2026, 8], 'FRUTAS_SEPTIEMBRE_26_0.zip': [2026, 9],
    'FRUTAS_OCTUBRE_26.zip': [2026, 10], 'FRUTAS_NOVIEMBRE-26.zip': [2026, 11], 'FRUTAS_DICIEMBRE-26.zip': [2026, 12],
  };
  const otras = {
    'FRUTAS_SETIEMBRE-2025.zip': [2025, 9], 'PRECIOS_MAYORISTAS_NOV_2026.zip': [2026, 11], 'FRUTAS_DICIENBRE_25 (2).zip': [2025, 12],
    'FRUTAS_2026_MARZO.zip': [2026, 3],
  };
  for (const [n, [anio, mes]] of Object.entries({ ...reales, ...otras })) assert.deepEqual(M.mesDeNombre(n), { anio, mes }, n);
  for (const n of ['FRUTAS (2).zip', 'FRUTAS_NOVIEMBRE.zip', 'MAYORISTAS_2026.zip', '']) assert.equal(M.mesDeNombre(n), null, n);
});

test('el ZIP: guardado y comprimido, ZIP adentro del ZIP, carpetas, y lo roto queda anotado sin frenar lo demás', () => {
  const p3 = biff2(planilla('2026-08-03'));
  const adentro2 = zip([{ nombre: 'RF030826.XLS', datos: p3 }]);
  const adentro1 = zip([{ nombre: 'FRUTRAS_AGOSTO-26.zip', datos: adentro2 },
    { nombre: 'RF040826.XLS', datos: biff2(planilla('2026-08-04')), guardado: true }]);
  const z = zip([
    { nombre: 'Nueva carpeta/', datos: '', guardado: true },
    { nombre: 'RF030826.XLS', datos: p3, modif: '2026-08-03T13:18' },
    { nombre: 'FRUTAS_AGOSTO-26 (2).zip', datos: adentro1 },
    { nombre: 'FRUTAS_SEPTIEMBRE_26.rar', datos: Buffer.from('Rar!\u001a\u0007\u0000') },
    { nombre: 'RF050826.XLS', datos: biff2(planilla('2026-08-05')), crcMal: true },
    { nombre: 'RF060826.XLS', datos: biff2(planilla('2026-08-06')), marcas: 1 },
    { nombre: 'ROTO.zip', datos: Buffer.from('esto no es un zip') },
  ]);
  const r = M.leerZip(z);
  assert.deepEqual(r.archivos.map((a) => [a.ruta, a.nivel]), [
    ['RF030826.XLS', 0],
    ['FRUTAS_AGOSTO-26 (2).zip › FRUTRAS_AGOSTO-26.zip › RF030826.XLS', 2],
    ['FRUTAS_AGOSTO-26 (2).zip › RF040826.XLS', 1],
    ['FRUTAS_SEPTIEMBRE_26.rar', 0],
  ], 'la carpeta no es un archivo; el RAR sí (no se sabe abrir, pero se nombra)');
  assert.ok(r.archivos[0].datos.equals(p3), 'lo comprimido se descomprime tal cual');
  assert.equal(r.archivos[0].modif, '2026-08-03T13:18:00');
  assert.deepEqual(r.problemas.map((p) => [p.nombre, p.motivo]), [
    ['RF050826.XLS', 'vino roto (no pasa el control del ZIP)'],
    ['RF060826.XLS', 'tiene contraseña'],
    ['ROTO.zip', 'no es un ZIP, o está cortado'],
  ]);
  assert.throws(() => M.leerZip(Buffer.from('<html>Error 500</html>')), /no es un ZIP/);
  assert.throws(() => M.leerZip(z.subarray(0, z.length - 30)), /no es un ZIP, o está cortado/);
  // Hasta cinco niveles de ZIP, uno adentro del otro (el de agosto de verdad trae cuatro): la
  // planilla del quinto se lee; el sexto ya no se abre.
  const envolver = (veces) => {
    let z = zip([{ nombre: 'RF030826.XLS', datos: p3 }]);
    for (let n = veces; n >= 1; n--) z = zip([{ nombre: 'nivel' + n + '.zip', datos: z }]);
    return z;
  };
  const cinco = M.leerZip(envolver(4));
  assert.deepEqual(cinco.archivos.map((a) => [a.ruta, a.nivel]),
    [['nivel1.zip › nivel2.zip › nivel3.zip › nivel4.zip › RF030826.XLS', 4]]);
  assert.deepEqual(cinco.problemas, []);
  const seis = M.leerZip(envolver(5));
  assert.equal(seis.archivos.length, 0);
  assert.deepEqual(seis.problemas.map((p) => p.motivo), ['hay demasiados ZIP uno adentro del otro']);
  // Un archivo que descomprimido pesa de más no se descomprime (30 MB es cien veces un mes).
  const grande = M.leerZip(zip([{ nombre: 'RF010126.XLS', datos: Buffer.alloc(31 * 1024 * 1024) }]));
  assert.match(grande.problemas[0].motivo, /demasiado grande/);
  // Un archivo que no tiene el largo que dice el índice del ZIP viene roto, aunque el control pase.
  const mentiroso = zip([{ nombre: 'RF030826.XLS', datos: p3 }]);
  const central = mentiroso.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  mentiroso.writeUInt32LE(p3.length + 1, central + 24);
  assert.deepEqual(M.leerZip(mentiroso).problemas.map((p) => p.motivo), ['vino roto (no tiene el largo que dice el ZIP)']);
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// 3 · TRAER
// ══════════════════════════════════════════════════════════════════════════════════════════
test('traer noviembre: se guardan los días con planilla, se avisan el 9, el 11 y el 23, y la del 1/7 no entra', async () => {
  const db = base();
  const w = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  const log = [];
  const r = await traer(db, w, '2026-11-01', '2026-11-30', { log: (m) => log.push(m) });
  assert.deepEqual(r, {
    dias: 18, renglones: 18 * POR_DIA, meses: ['noviembre 2026'],
    avisos: ['No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).'],
  });
  assert.deepEqual(fechas(db), NOV);
  assert.deepEqual(M.leerMcba(db, { desde: '2026-07-01', hasta: '2026-07-31' }), [], 'el 1/7 es de otro período');
  assert.ok(log.some((m) => /RF010726\.XLS: es del 01\/07\/2026, fuera del período/.test(m)), 'y el log lo dice');
  // Lo guardado de un día: la Ñ, la Prom.Esp. marcada, el granel sin precio por bulto.
  const d = del(db, '2026-11-25');
  assert.equal(d.length, POR_DIA);
  assert.deepEqual(d.map((f) => f.variedad), ['', 'PIÑA', 'Prom.Esp.', 'CASTEL BRI', 'Prom.Esp.', '', 'Prom.Esp.']);
  assert.deepEqual(d.map((f) => f.promedio), [0, 0, 1, 0, 1, 0, 1]);
  assert.equal(damascoDel(db, '2026-11-25'), 4025);
  assert.deepEqual([d[5].kg, d[5].mo_bulto, d[5].mo_kg], [null, null, 700]);
  // El origen de cada día queda anotado.
  assert.equal(db.prepare('SELECT archivo FROM sg_mcba_dias WHERE fecha = ?').get('2026-11-25').archivo,
    'FRUTAS_NOVIEMBRE-26.zip › RF251126.XLS');
});

test('sólo entra lo del período: las planillas de antes y de después ni se guardan ni se avisan, y lo guardado de esos días no se toca', async () => {
  const db = base();
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30');
  const el24 = del(db, '2026-11-24');
  // Del 1 al 20, con otro precio; el 30 viene roto (es de después: no se avisa) y el 2 viene en un
  // archivo sin extensión (es un Excel 2.1 igual: se lee).
  const z = zip([...NOV.filter((f) => f !== '2026-11-30' && f !== '2026-11-02').map((f) => xls(f, { damasco: 6000 })),
    { nombre: 'PLANILLA DEL 2', datos: biff2(planilla('2026-11-02', { damasco: 6000 })) },
    { nombre: 'RF301126.XLS', datos: biff2(planilla('2026-11-30')), crcMal: true },
    xls('2026-07-01', { damasco: 9999 })]);
  const log = [];
  const r = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': z }), '2026-11-01', '2026-11-20', { log: (m) => log.push(m) });
  const hasta20 = NOV.filter((f) => f <= '2026-11-20');
  assert.deepEqual(r, { dias: hasta20.length, renglones: hasta20.length * POR_DIA, meses: ['noviembre 2026'],
    avisos: ['No hay planilla del Mercado Central de 2 días hábiles de noviembre 2026: 9 y 11 (feriados o días que no publicó).'] });
  assert.deepEqual(hasta20.map((f) => damascoDel(db, f)), hasta20.map(() => 6000));
  assert.deepEqual(del(db, '2026-11-24'), el24, 'el 24 es de después del período: quedó como estaba');
  assert.ok(log.includes('RF241126.XLS: es del 24/11/2026, fuera del período'), log.join(' | '));
  assert.ok(log.includes('RF301126.XLS: no se pudo leer, y por el nombre es del 30/11/2026, fuera del período'), log.join(' | '));
  // Un log que tira no frena la importación.
  const r2 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30', { log: () => { throw new Error('log roto'); } });
  assert.equal(r2.dias, 18);
});

test('la fecha sale del encabezado también al traer: el 1/7 del ZIP de noviembre se guarda como 1/7', async () => {
  const db = base();
  // Una planilla con un nombre cualquiera, otra con el nombre de OTRO día: manda el encabezado.
  const z = zip([
    xls('2026-11-02'),
    { nombre: 'planilla nueva.xls', datos: biff2(planilla('2026-11-09')), modif: '2026-11-09T13:00' },
    { nombre: 'RF101126.XLS', datos: biff2(planilla('2026-11-11')), modif: '2026-11-11T13:00' },
    xls('2026-07-01', { damasco: 9999 }),
  ]);
  const w = web({ 'FRUTAS_JULIO_26.zip': zip([xls('2026-07-02')]), 'FRUTAS_NOVIEMBRE-26.zip': z });
  const r = await traer(db, w, '2026-07-01', '2026-11-11');
  assert.deepEqual(fechas(db), ['2026-07-01', '2026-07-02', '2026-11-02', '2026-11-09', '2026-11-11']);
  assert.equal(damascoDel(db, '2026-07-01'), 9999, 'el 1/7 vino en el ZIP de noviembre y es del 1/7');
  assert.equal(damascoDel(db, '2026-11-11'), 4011, 'el archivo se llama RF101126 pero su encabezado dice 11/11');
  assert.equal(del(db, '2026-11-10').length, 0);
  assert.ok(r.avisos.includes('No hay planilla del Mercado Central de 5 días hábiles de noviembre 2026: 3, 4, 5, 6 y 10 (feriados o días que no publicó).'),
    'el 10 no tiene planilla (el archivo que se llama RF101126 es del 11): ' + r.avisos.join(' | '));
  assert.ok(r.avisos.includes('No hay planilla del Mercado Central de 21 días hábiles de julio 2026 (del 3 al 31).'),
    'el 1 y el 2 de julio tienen planilla: ' + r.avisos.join(' | '));
});

test('un día repetido se guarda una vez: la planilla del ZIP de su mes, la que se llama como su fecha, la más nueva', async () => {
  // 1) El 1/7 viene en el ZIP de julio y en el de noviembre (ésa, más nueva): queda la de julio.
  const db = base();
  const julio = zip([xls('2026-07-01', { damasco: 4001, modif: '2026-07-01T13:35' })]);
  const nov = zip([xls('2026-07-01', { damasco: 9999, modif: '2026-11-30T13:00' }), xls('2026-11-02')]);
  await traer(db, web({ 'FRUTAS_JULIO_26.zip': julio, 'FRUTAS_NOVIEMBRE-26.zip': nov }), '2026-07-01', '2026-11-02');
  assert.equal(del(db, '2026-07-01').length, POR_DIA, 'una sola vez, no dos');
  assert.equal(damascoDel(db, '2026-07-01'), 4001, 'la del ZIP de julio, aunque la de noviembre sea más nueva');
  // 2) Agosto: el 3/8 viene suelto y en un ZIP de adentro (más vieja): queda la suelta. Y la que
  //    se llama RF140826 trae el encabezado del 13/8: queda la RF130826, y el 14/8 se avisa.
  const db2 = base();
  const agosto = zip([
    xls('2026-08-03', { damasco: 4003, modif: '2026-08-03T13:18' }),
    { nombre: 'FRUTAS_AGOSTO-26.zip', datos: zip([xls('2026-08-03', { damasco: 7777, modif: '2026-08-03T10:00' })]) },
    xls('2026-08-13', { damasco: 4013, modif: '2026-08-13T13:00' }),
    { nombre: 'RF140826.XLS', datos: biff2(planilla('2026-08-13', { damasco: 5555 })), modif: '2026-08-14T13:49' },
  ]);
  const r = await traer(db2, web({ 'FRUTRAS_AGOSTO-26_0.zip': agosto }), '2026-08-03', '2026-08-14');
  assert.equal(r.dias, 2);
  assert.equal(del(db2, '2026-08-03').length, POR_DIA);
  assert.equal(damascoDel(db2, '2026-08-03'), 4003, 'la suelta, que es la más nueva');
  assert.equal(del(db2, '2026-08-13').length, POR_DIA);
  assert.equal(damascoDel(db2, '2026-08-13'), 4013, 'la que se llama como su fecha, aunque la otra sea más nueva');
  assert.equal(del(db2, '2026-08-14').length, 0);
  assert.deepEqual(r.avisos, ['No hay planilla del Mercado Central de 8 días hábiles de agosto 2026: 4, 5, 6, 7, 10, 11, 12 y 14 (feriados o días que no publicó).']);
  // 3) Entre dos copias del mismo ZIP con el mismo nombre, la más nueva (aunque esté más adentro).
  const db3 = base();
  const ago2 = zip([xls('2026-08-03', { damasco: 4003, modif: '2026-08-03T13:18' }),
    { nombre: 'FRUTAS_AGOSTO-26 (2).zip', datos: zip([xls('2026-08-03', { damasco: 8888, modif: '2026-08-04T09:00' })]) }]);
  await traer(db3, web({ 'FRUTRAS_AGOSTO-26_0.zip': ago2 }), '2026-08-03', '2026-08-03');
  assert.equal(damascoDel(db3, '2026-08-03'), 8888);
  // 4) Y si también tienen la misma hora, la que está menos adentro. La de adentro viene PRIMERO
  //    en el ZIP: no gana por haber llegado antes.
  const db4 = base();
  const ago4 = zip([{ nombre: 'FRUTAS_AGOSTO-26.zip', datos: zip([xls('2026-08-03', { damasco: 7777, modif: '2026-08-03T13:18' })]) },
    xls('2026-08-03', { damasco: 4003, modif: '2026-08-03T13:18' })]);
  await traer(db4, web({ 'FRUTRAS_AGOSTO-26_0.zip': ago4 }), '2026-08-03', '2026-08-03');
  assert.equal(damascoDel(db4, '2026-08-03'), 4003);
});

test('traer dos veces lo mismo no duplica, y una planilla corregida reemplaza el día entero', async () => {
  const db = base();
  const w = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  await traer(db, w, '2026-11-01', '2026-11-30');
  const antes = M.leerMcba(db);
  const r = await traer(db, w, '2026-11-01', '2026-11-30');
  assert.equal(r.renglones, 18 * POR_DIA);
  assert.equal(contar(db), 18 * POR_DIA, 'el mismo período otra vez: los mismos renglones, no el doble');
  assert.deepEqual(M.leerMcba(db), antes);
  // El Mercado corrige el 25/11: otro precio y un renglón menos. El día se reemplaza ENTERO.
  const corregida = planilla('2026-11-25', { damasco: 5000 });
  corregida.splice(6, 1);
  const z = zip([...NOV.filter((f) => f !== '2026-11-25').map((f) => xls(f)),
    { nombre: 'RF251126.XLS', datos: biff2(corregida), modif: '2026-11-26T08:00' }]);
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': z }), '2026-11-01', '2026-11-30');
  assert.equal(del(db, '2026-11-25').length, POR_DIA - 1);
  assert.equal(damascoDel(db, '2026-11-25'), 5000);
  assert.equal(contar(db), 18 * POR_DIA - 1);
  assert.deepEqual(del(db, '2026-11-24'), antes.filter((f) => f.fecha === '2026-11-24'), 'los otros días, igual');
  // Dos renglones con la misma descripción y distinto precio el mismo día (pasa: la variedad
  // viene cortada a 10 letras, «RED DELICI»): se guardan los dos, una vez cada uno.
  const db2 = base();
  const mellizas = planilla('2026-11-25');
  const manzana = (mo) => ['MANZANA', 'RED DELICI', 'RIO NEGRO', 'CA', 18, 'EL', '100', '', mo + 2000, mo, mo - 2000, 0, 0, 0];
  mellizas.push(manzana(30000), manzana(26000));
  const w2 = web({ 'FRUTAS_NOVIEMBRE-26.zip': zip([{ nombre: 'RF251126.XLS', datos: biff2(mellizas) }]) });
  await traer(db2, w2, '2026-11-25', '2026-11-25');
  await traer(db2, w2, '2026-11-25', '2026-11-25');
  assert.deepEqual(del(db2, '2026-11-25').filter((f) => f.especie === 'MANZANA').map((f) => f.mo_bulto), [30000, 26000]);
});

test('si la página no contesta, se informa y no se toca nada de lo guardado', async () => {
  const db = base();
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30');
  const antes = M.leerMcba(db);
  const caida = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() },
    { caidas: { [M.PAGINAS_MCBA[0]]: sinRed('ENOTFOUND'), [M.PAGINAS_MCBA[1]]: 503 } });
  const r = await traer(db, caida, '2026-11-01', '2026-11-30');
  assert.deepEqual(r, { error: 'No se pudo entrar a la página del Mercado Central: falló la conexión (ENOTFOUND). No se cambió nada de lo guardado.' });
  assert.deepEqual(caida.urls(), M.PAGINAS_MCBA, 'prueba las dos direcciones de la página y nada más');
  assert.deepEqual(M.leerMcba(db), antes);
  const e = M.estadoMcba(db);
  assert.equal(e.importaciones[0].error, r.error, 'queda anotado en la historia');
  assert.equal(e.importaciones[1].error, undefined);
  // Si la primera dirección falla y la segunda contesta, se trae igual.
  const segunda = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }, { caidas: { [M.PAGINAS_MCBA[0]]: 404 } });
  assert.equal((await traer(db, segunda, '2026-11-01', '2026-11-30')).dias, 18);
  // Si la primera contesta, pero SIN los ZIP (una página de «no encontrada» servida con 200),
  // también se prueba la segunda.
  const w3 = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  const sinZip = async (url, init) => (url === M.PAGINAS_MCBA[0]
    ? new Response('<html><body>Página no encontrada</body></html>', { status: 200 }) : w3.fetchImpl(url, init));
  assert.equal((await traer(db, { fetchImpl: sinZip }, '2026-11-01', '2026-11-30')).dias, 18);
  assert.deepEqual(w3.urls(), [M.PAGINAS_MCBA[1], CARPETA + 'FRUTAS_NOVIEMBRE-26.zip']);
  // Una página que cambió y ya no muestra los ZIP de frutas (en ninguna de las dos): error, y nada tocado.
  const cambiada = web({}, { pagina: '<html><body>Sitio en mantenimiento</body></html>' });
  assert.match((await traer(db, cambiada, '2026-11-01', '2026-11-30')).error, /no muestra los ZIP de precios de frutas/);
  assert.deepEqual(cambiada.urls(), M.PAGINAS_MCBA);
  assert.deepEqual(M.leerMcba(db), antes);
  // Una página que pesa de más (la de verdad pesa unos 35 KB) no se lee entera: error, y nada tocado.
  const pesada = async () => new Response('x', { status: 200, headers: { 'content-length': String(6 * 1024 * 1024) } });
  assert.equal((await traer(db, { fetchImpl: pesada }, '2026-11-01', '2026-11-30')).error,
    'No se pudo entrar a la página del Mercado Central: pesa 6,0 MB (la página pesa unos 35 KB). No se cambió nada de lo guardado.');
  assert.deepEqual(M.leerMcba(db), antes);
});

test('si un ZIP no baja (red caída, error del servidor o tarda de más), se avisa y lo de ese mes queda como estaba', async () => {
  const db = base();
  const dic = zip(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((f) => xls(f)));
  // Un período que cruza dos meses trae los dos.
  const r0 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre(), 'FRUTAS_DICIEMBRE-26.zip': dic }), '2026-11-01', '2026-12-04');
  assert.deepEqual([r0.dias, r0.meses], [22, ['noviembre 2026', 'diciembre 2026']]);
  const diciembre = M.leerMcba(db, { desde: '2026-12-01' });
  assert.equal(diciembre.length, 4 * POR_DIA);
  const archivos = { 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre(), 'FRUTAS_DICIEMBRE-26.zip': dic };
  for (const [falla, dice] of [[503, /respondió 503/], [sinRed('ECONNRESET'), /falló la conexión \(ECONNRESET\)/], ['colgada', /no respondió en 30 milésimas de segundo/]]) {
    const w = web(archivos, { caidas: { 'FRUTAS_DICIEMBRE-26.zip': falla } });
    const r = await traer(db, w, '2026-11-01', '2026-12-04', { esperaMs: 30 });
    assert.equal(r.dias, 18, 'noviembre se trae igual');
    assert.deepEqual(r.meses, ['noviembre 2026']);
    const aviso = r.avisos.find((a) => /ZIP de diciembre 2026/.test(a));
    assert.ok(aviso, 'no avisa: ' + r.avisos.join(' | '));
    assert.match(aviso, dice);
    assert.match(aviso, /^No se pudo bajar el ZIP de diciembre 2026 \(FRUTAS_DICIEMBRE-26\.zip\): .*Lo guardado de ese mes quedó como estaba\.$/);
    assert.ok(!r.avisos.some((a) => /No hay planilla .* diciembre/.test(a)), 'un mes que no bajó no se lista día por día');
    assert.deepEqual(M.leerMcba(db, { desde: '2026-12-01' }), diciembre);
    // Pasado el tiempo, el pedido se CORTA (no sigue bajando por atrás).
    if (falla === 'colgada') assert.equal(w.pedidos.at(-1).init.signal.aborted, true, 'el pedido colgado no se abortó');
  }
  assert.equal(M.ESPERA_MS, 30000, 'de verdad, el tiempo máximo por pedido es de 30 segundos');
  // Un ZIP que pesa de más se corta EN CUANTO pasa los 40 MB, aunque no diga cuánto pesa (o mienta):
  // no se junta entero en memoria. Y si lo dice de entrada, ni se empieza a bajar.
  let tirados = 0;
  const pesado = (cabeceras) => new Response(new ReadableStream({
    pull(c) { if (++tirados > 60) c.close(); else c.enqueue(new Uint8Array(1024 * 1024)); },
  }), { status: 200, headers: cabeceras });
  for (const [cabeceras, dice, hasta] of [[{}, 'pesa más de 40,0 MB', 45], [{ 'content-length': String(50 * 1024 * 1024) }, 'pesa 50,0 MB', 2]]) {
    tirados = 0;
    const w = web(archivos);
    const r = await traer(db, { fetchImpl: async (url, init) => (url.endsWith('DICIEMBRE-26.zip') ? pesado(cabeceras) : w.fetchImpl(url, init)) },
      '2026-11-01', '2026-12-04');
    assert.equal(r.dias, 18);
    assert.ok(r.avisos.includes('No se pudo bajar el ZIP de diciembre 2026 (FRUTAS_DICIEMBRE-26.zip): ' + dice
      + ' (más de lo que pesa un mes). Lo guardado de ese mes quedó como estaba.'), r.avisos.join(' | '));
    assert.ok(tirados <= hasta, 'siguió bajando: ' + tirados + ' MB');
    assert.deepEqual(M.leerMcba(db, { desde: '2026-12-01' }), diciembre);
  }
  // Un fetch que no da el cuerpo por partes (sin getReader): el tope vale igual.
  const w6 = web(archivos);
  const sinFlujo = async (url, init) => (url.endsWith('DICIEMBRE-26.zip')
    ? { ok: true, status: 200, headers: new Headers(), body: null, arrayBuffer: async () => new ArrayBuffer(41 * 1024 * 1024) }
    : w6.fetchImpl(url, init));
  const r6 = await traer(db, { fetchImpl: sinFlujo }, '2026-11-01', '2026-12-04');
  assert.ok(r6.avisos.includes('No se pudo bajar el ZIP de diciembre 2026 (FRUTAS_DICIEMBRE-26.zip): pesa 41,0 MB'
    + ' (más de lo que pesa un mes). Lo guardado de ese mes quedó como estaba.'), r6.avisos.join(' | '));
  assert.deepEqual(M.leerMcba(db, { desde: '2026-12-01' }), diciembre);
  // Si la página trae DOS ZIP del mismo mes y uno no baja (o viene roto), el mes se trae del otro: el
  // aviso no dice que «quedó como estaba», porque no es cierto. Vale con el roto antes o después.
  const nov2 = zip(NOV.map((f) => xls(f, { damasco: 6100 })));
  for (const nombres of [['FRUTAS_NOVIEMBRE-26.zip', 'FRUTAS_NOVIEMBRE-26_0.zip'], ['FRUTAS_NOVIEMBRE-26_0.zip', 'FRUTAS_NOVIEMBRE-26.zip']]) {
    const dos = { [nombres[0]]: null, [nombres[1]]: null };
    dos['FRUTAS_NOVIEMBRE-26.zip'] = nov2;
    dos['FRUTAS_NOVIEMBRE-26_0.zip'] = Buffer.from('<html>no es un zip</html>');
    const rd = await traer(db, web(dos, { caidas: {} }), '2026-11-01', '2026-11-30');
    assert.equal(rd.dias, 18);
    assert.equal(damascoDel(db, '2026-11-25'), 6100);
    assert.deepEqual(rd.avisos, [
      'El ZIP de noviembre 2026 (FRUTAS_NOVIEMBRE-26_0.zip) vino roto: no es un ZIP, o está cortado. Ese mes se trajo de otro ZIP de la página.',
      'No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).',
    ], nombres.join(' + '));
    const rc = await traer(db, web({ ...dos, 'FRUTAS_NOVIEMBRE-26_0.zip': nov2 }, { caidas: { 'FRUTAS_NOVIEMBRE-26.zip': 503 } }), '2026-11-01', '2026-11-30');
    assert.ok(rc.avisos.includes('No se pudo bajar el ZIP de noviembre 2026 (FRUTAS_NOVIEMBRE-26.zip): respondió 503. Ese mes se trajo de otro ZIP de la página.'),
      rc.avisos.join(' | '));
  }
  // Si no baja NINGÚN ZIP, es un error, y tampoco se toca nada.
  const todo = M.leerMcba(db);
  const w = web(archivos, { caidas: { 'FRUTAS_DICIEMBRE-26.zip': 500, 'FRUTAS_NOVIEMBRE-26.zip': sinRed('ETIMEDOUT') } });
  const r = await traer(db, w, '2026-11-01', '2026-12-04');
  assert.match(r.error, /^No se pudo traer ningún precio del Mercado Central\. No se pudo bajar el ZIP de noviembre 2026/);
  assert.deepEqual(M.leerMcba(db), todo);
});

test('un ZIP o una planilla rotos se avisan, y lo ya guardado de esos días no se toca', async () => {
  const db = base();
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30');
  const antes = M.leerMcba(db);
  // El servidor devuelve una página de error en lugar del ZIP.
  const html = web({ 'FRUTAS_NOVIEMBRE-26.zip': Buffer.from('<html>Error interno</html>') });
  const r1 = await traer(db, html, '2026-11-01', '2026-11-30');
  assert.match(r1.error, /El ZIP de noviembre 2026 \(FRUTAS_NOVIEMBRE-26\.zip\) vino roto: no es un ZIP/);
  assert.deepEqual(M.leerMcba(db), antes);
  // La planilla del 25/11 viene cortada (y con otros precios) y la del 26/11 no pasa el control
  // del ZIP: se avisan, esos dos días quedan como estaban y los demás se actualizan.
  const nuevas = NOV.filter((f) => f !== '2026-11-25' && f !== '2026-11-26').map((f) => xls(f, { damasco: 6000 }));
  const z = zip([...nuevas,
    { nombre: 'RF251126.XLS', datos: biff2(planilla('2026-11-25', { damasco: 6000 })).subarray(0, 150) },
    { nombre: 'RF261126.XLS', datos: biff2(planilla('2026-11-26', { damasco: 6000 })), crcMal: true }]);
  const r2 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': z }), '2026-11-01', '2026-11-30');
  assert.equal(r2.dias, 16);
  // El 25 y el 26 TIENEN planilla (rota): se nombran como rotas, no como «feriados o días que no publicó».
  assert.deepEqual(r2.avisos, [
    'No se pudieron leer 2 planillas del ZIP de noviembre 2026 (RF261126.XLS y RF251126.XLS). La primera: vino roto (no pasa el control del ZIP).',
    'No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).',
  ]);
  assert.deepEqual(del(db, '2026-11-25'), antes.filter((f) => f.fecha === '2026-11-25'), 'el 25 quedó como estaba');
  assert.deepEqual(del(db, '2026-11-26'), antes.filter((f) => f.fecha === '2026-11-26'), 'el 26 quedó como estaba');
  assert.equal(damascoDel(db, '2026-11-24'), 6000, 'los demás sí se trajeron');
  // Una sola planilla rota se nombra con su motivo.
  const z3 = zip([...NOV.filter((f) => f !== '2026-11-25').map((f) => xls(f)),
    { nombre: 'RF251126.XLS', datos: biff2(planilla('2026-11-25')).subarray(0, 150) }]);
  const r3 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': z3 }), '2026-11-01', '2026-11-30');
  assert.ok(r3.avisos.some((a) => /^No se pudo leer la planilla RF251126\.XLS del ZIP de noviembre 2026: la planilla está cortada/.test(a)), r3.avisos.join(' | '));
  assert.ok(r3.avisos.includes('No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).'), r3.avisos.join(' | '));
  // Si la planilla rota (o vacía) es una COPIA de un día que llegó bien en otra, ese día se trae y
  // no se avisa nada: decir que «quedó como estaba» sería falso. Queda en el log.
  const log = [];
  // Lo mismo con una rota que por su nombre es de otro período (la del 1/7 que trae noviembre).
  const copias = zip([...NOV.map((f) => xls(f, { damasco: 7000 })), { nombre: 'copia vieja.zip', datos: zip([
    { nombre: 'RF241126.XLS', datos: biff2(planilla('2026-11-24')), crcMal: true },
    { nombre: 'RF201126.XLS', datos: biff2([ENC('2026-11-20')]) }]) },
    { nombre: 'RF010726.XLS', datos: biff2(planilla('2026-07-01')).subarray(0, 150) }]);
  const r7 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': copias }), '2026-11-01', '2026-11-30', { log: (m) => log.push(m) });
  assert.deepEqual(r7.avisos, ['No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).']);
  assert.deepEqual([damascoDel(db, '2026-11-24'), damascoDel(db, '2026-11-20')], [7000, 7000]);
  assert.ok(log.includes('RF241126.XLS: no se pudo leer, pero el 24/11/2026 llegó bien en otra planilla'), log.join(' | '));
  assert.ok(log.includes('RF010726.XLS: no se pudo leer, y por el nombre es del 01/07/2026, fuera del período'), log.join(' | '));
  // Y si TODAS las planillas vinieron rotas, no se trajo nada: es un error, y nada se toca.
  const guardado = M.leerMcba(db);
  const rotas = zip(NOV.slice(0, 3).map((f) => ({ ...xls(f), crcMal: true })));
  const r6 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': rotas }), '2026-11-02', '2026-11-04');
  assert.equal(r6.error, 'No se pudo traer ningún precio del Mercado Central. No se pudieron leer 3 planillas del ZIP de noviembre 2026 '
    + '(RF021126.XLS, RF031126.XLS y RF041126.XLS). La primera: vino roto (no pasa el control del ZIP).');
  assert.deepEqual(M.leerMcba(db), guardado);
  // Con más de cuatro, se nombran tres y se cuentan las demás.
  const cinco = zip(NOV.slice(0, 5).map((f) => ({ ...xls(f), crcMal: true })));
  assert.equal((await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': cinco }), '2026-11-02', '2026-11-06')).error,
    'No se pudo traer ningún precio del Mercado Central. No se pudieron leer 5 planillas del ZIP de noviembre 2026 '
    + '(RF021126.XLS, RF031126.XLS, RF041126.XLS y 2 más). La primera: vino roto (no pasa el control del ZIP).');
  assert.deepEqual(M.leerMcba(db), guardado);
  // Con un lector inyectado que falla en una planilla, lo mismo.
  const leerXls = (buf, nombre) => { if (nombre === 'RF301126.XLS') throw new Error('formato desconocido'); return M.leerBiff2(buf); };
  const r4 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30', { leerXls });
  assert.ok(r4.avisos.includes('No se pudo leer la planilla RF301126.XLS del ZIP de noviembre 2026: formato desconocido.'), r4.avisos.join(' | '));
  assert.equal(r4.dias, 17);
  // Una planilla que llega con su encabezado y sin un solo precio no borra lo que había de ese día.
  const el27 = del(db, '2026-11-27');
  assert.equal(el27.length, POR_DIA);
  const sinPrecios = [ENC('2026-11-27'), ['ANANA', 'Prom.Esp.', '', '', 0, '', '', '', 0, 0, 0, 0, 0, 0]];
  const z5 = zip([...NOV.filter((f) => f !== '2026-11-27').map((f) => xls(f)), { nombre: 'RF271126.XLS', datos: biff2(sinPrecios) }]);
  const r5 = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': z5 }), '2026-11-01', '2026-11-30');
  assert.equal(r5.dias, 17);
  assert.deepEqual(r5.avisos, [
    'La planilla del 27/11/2026 (RF271126.XLS) vino sin precios: ese día quedó como estaba.',
    'No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).',
  ], 'el 27 tiene planilla: se avisa que vino vacía, no que falta');
  assert.deepEqual(del(db, '2026-11-27'), el27);
});

test('si falla la escritura en la base, no queda nada a medias', async () => {
  const db = base();
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30');
  const antes = M.leerMcba(db);
  // La misma base, pero el décimo renglón nuevo no entra (disco lleno, base bloqueada…).
  let n = 0;
  const floja = {
    exec: (s) => db.exec(s),
    prepare: (sql) => {
      const st = db.prepare(sql);
      if (!/INSERT INTO sg_mcba_precios/.test(sql)) return st;
      return { run: (...a) => { if (++n >= 10) throw new Error('disco lleno'); return st.run(...a); } };
    },
  };
  const z = zip(NOV.map((f) => xls(f, { damasco: 6000 })));
  const r = await traer(floja, web({ 'FRUTAS_NOVIEMBRE-26.zip': z }), '2026-11-01', '2026-11-30');
  assert.equal(r.error, 'Falló la importación: no se pudo guardar (disco lleno). No se cambió nada de lo guardado.');
  assert.deepEqual(M.leerMcba(db), antes, 'ni los nueve renglones que alcanzaron a entrar');
  assert.equal(M.estadoMcba(db).importaciones[0].error, r.error);
});

test('el pedido sale con un User-Agent genérico, sin datos de nadie, y sólo a mercadocentral.gob.ar', async () => {
  const db = base();
  const extra = '<a href="https://espejo.example.com/FRUTAS_NOVIEMBRE-26.zip">FRUTAS_NOVIEMBRE-26.zip</a>'
    + '<a href="http://169.254.169.254/FRUTAS_DICIEMBRE-26.zip">FRUTAS_DICIEMBRE-26.zip</a>';
  const w = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre(), 'FRUTAS_DICIEMBRE-26.zip': zip([xls('2026-12-01')]) },
    { pagina: paginaCon(['FRUTAS_NOVIEMBRE-26.zip'], extra) });
  await traer(db, w, '2026-11-01', '2026-12-11');
  assert.equal(M.USER_AGENT, 'Mozilla/5.0 (compatible; comparador-precios)');
  assert.ok(w.pedidos.length >= 2);
  for (const { url, init } of w.pedidos) {
    assert.equal(new URL(url).hostname, 'mercadocentral.gob.ar', 'pidió a otro lado: ' + url);
    const cab = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    assert.deepEqual(Object.keys(cab).sort(), ['accept', 'user-agent'], 'ni cookies, ni Referer, ni From, ni Authorization');
    assert.equal(cab['user-agent'], M.USER_AGENT);
    assert.equal(cab.accept, '*/*');
    assert.doesNotMatch(JSON.stringify(init.headers), /san ?ger|bonita|lnb|pablo|andy|andr[eé]s|@|railway|agente|clientes|\.com/i);
    assert.ok(init.signal instanceof AbortSignal, 'cada pedido tiene su tiempo máximo');
    assert.deepEqual(Object.keys(init).sort(), ['headers', 'redirect', 'signal'], 'ni referrer, ni credentials, ni nada más');
  }
  // Una redirección se sigue sólo dentro del Mercado (y por https); a otro sitio, no.
  const db2 = base();
  const pedidos = [];
  const nueva = 'https://www.mercadocentral.gob.ar/informacion/precios-mayoristas';
  const redirige = async (url, init) => {
    pedidos.push({ url, init });
    const a = (location, status = 301) => new Response('', { status, headers: { location } });
    if (url === M.PAGINAS_MCBA[0]) return a(nueva.replace('https:', 'http:'));
    if (url === nueva) return new Response(paginaCon(['FRUTAS_NOVIEMBRE-26.zip']), { status: 200 });
    if (url === CARPETA + 'FRUTAS_NOVIEMBRE-26.zip') return a('http://169.254.169.254/latest/meta-data/', 302);
    return new Response('no está', { status: 404 });
  };
  const r2 = await M.importarMcba(db2, { desde: '2026-11-01', hasta: '2026-11-30', hoy: HOY, fetchImpl: redirige });
  assert.deepEqual(pedidos.map((p) => p.url), [M.PAGINAS_MCBA[0], nueva, CARPETA + 'FRUTAS_NOVIEMBRE-26.zip']);
  assert.ok(pedidos.every((p) => p.init.redirect === 'manual'), 'fetch no sigue redirecciones por su cuenta');
  assert.equal(r2.error, 'No se pudo traer ningún precio del Mercado Central. No se pudo bajar el ZIP de noviembre 2026 '
    + '(FRUTAS_NOVIEMBRE-26.zip): redirige a otro sitio (169.254.169.254). Lo guardado de ese mes quedó como estaba.');
  // Y una que da vueltas sin fin se corta: cinco saltos por dirección, y las dos direcciones.
  let vueltasPedidas = 0;
  const vueltas = async (url) => { vueltasPedidas++; return new Response('', { status: 302, headers: { location: url + (url.includes('?') ? '1' : '?') } }); };
  assert.match((await M.importarMcba(db2, { desde: '2026-11-01', hasta: '2026-11-30', hoy: HOY, fetchImpl: vueltas })).error,
    /No se pudo entrar a la página del Mercado Central: redirige demasiadas veces/);
  assert.equal(vueltasPedidas, 2 * (1 + 5));
  // Si la página se mudó, sus links relativos se completan con la dirección NUEVA.
  const mudada = [];
  const db3 = base();
  const r3 = await M.importarMcba(db3, { desde: '2026-11-01', hasta: '2026-11-30', hoy: HOY, fetchImpl: async (url) => {
    mudada.push(url);
    if (url === M.PAGINAS_MCBA[0]) return new Response('', { status: 301, headers: { location: nueva } });
    if (url === nueva) return new Response('<a href="/sites/default/files/precios_mayoristas/FRUTAS_NOVIEMBRE-26.zip">FRUTAS_NOVIEMBRE-26.zip</a>', { status: 200 });
    if (url === 'https://www.mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_NOVIEMBRE-26.zip') return new Response(zipNoviembre(), { status: 200 });
    return new Response('no está', { status: 404 });
  } });
  assert.equal(r3.dias, 18, JSON.stringify(r3));
  assert.deepEqual(mudada, [M.PAGINAS_MCBA[0], nueva, 'https://www.mercadocentral.gob.ar/sites/default/files/precios_mayoristas/FRUTAS_NOVIEMBRE-26.zip']);
  // Las redirecciones 307 y 308 también se siguen (y también sólo dentro del Mercado).
  const otra = 'https://www.mercadocentral.gob.ar/descargas/FRUTAS_NOVIEMBRE-26.zip';
  const r5 = await M.importarMcba(base(), { desde: '2026-11-01', hasta: '2026-11-30', hoy: HOY, fetchImpl: async (url) => {
    if (url === M.PAGINAS_MCBA[0]) return new Response('', { status: 308, headers: { location: nueva } });
    if (url === nueva) return new Response(paginaCon(['FRUTAS_NOVIEMBRE-26.zip']), { status: 200 });
    if (url === CARPETA + 'FRUTAS_NOVIEMBRE-26.zip') return new Response('', { status: 307, headers: { location: otra } });
    if (url === otra) return new Response(zipNoviembre(), { status: 200 });
    return new Response('no está', { status: 404 });
  } });
  assert.equal(r5.dias, 18, JSON.stringify(r5));
  // Ni siquiera la opción de otra dirección de la página saca el pedido del Mercado.
  const w4 = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  await traer(base(), w4, '2026-11-01', '2026-11-30', { paginas: ['https://169.254.169.254/latest/', 'http://mercadocentral.gob.ar/x'] });
  assert.deepEqual(w4.urls(), [PAGINA, CARPETA + 'FRUTAS_NOVIEMBRE-26.zip']);
  // Y una dirección del Mercado por https sí se usa, en lugar de las de siempre.
  const propia = 'https://www.mercadocentral.gob.ar/precios';
  const w7 = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  const pedidas7 = [];
  const r7 = await traer(base(), { fetchImpl: async (url, init) => { pedidas7.push(url); return w7.fetchImpl(url === propia ? PAGINA : url, init); } },
    '2026-11-01', '2026-11-30', { paginas: [propia] });
  assert.equal(r7.dias, 18);
  assert.deepEqual(pedidas7, [propia, CARPETA + 'FRUTAS_NOVIEMBRE-26.zip'], 'la página se pidió una vez, por la dirección propia');
  // Sin fetchImpl se usa el fetch del servidor (acá, la red de seguridad de arriba: no sale a internet).
  const antes = AFUERA.length;
  const r8 = await M.importarMcba(base(), { desde: '2026-11-01', hasta: '2026-11-30', hoy: HOY });
  assert.match(r8.error, /^No se pudo entrar a la página del Mercado Central: un test quiso salir a internet/);
  assert.deepEqual(AFUERA.slice(antes), M.PAGINAS_MCBA);
  assert.equal(typeof FETCH_REAL, 'function', 'Node 24 trae fetch: el lector lo usa por defecto');
});

test('sólo se piden los meses del período; los que no están en la página se avisan y los que no empezaron, no', async () => {
  const db = base();
  const nombres = ['FRUTRAS_AGOSTO-26_0.zip', 'FRUTAS_OCTUBRE_26.zip', 'FRUTAS_NOVIEMBRE-26.zip', 'FRUTAS_DICIEMBRE-26.zip', 'HORTALIZA_NOVIEMBRE-26.zip'];
  const archivos = Object.fromEntries(nombres.map((n) => [n, zip([xls('2026-11-16')])]));
  archivos['FRUTAS_DICIEMBRE-26.zip'] = zip([xls('2026-12-01'), xls('2026-12-02'), xls('2026-12-03'), xls('2026-12-04')]);
  const w = web(archivos);
  await traer(db, w, '2026-11-15', '2026-12-04');
  assert.deepEqual(w.urls(), [PAGINA, CARPETA + 'FRUTAS_NOVIEMBRE-26.zip', CARPETA + 'FRUTAS_DICIEMBRE-26.zip'],
    'ni agosto, ni octubre, ni hortalizas');
  // Meses que la página no tiene: un aviso, con los meses juntos.
  const w2 = web({ 'FRUTAS  ENERO-26_0.zip': zip([xls('2026-01-01'), xls('2026-01-02'), xls('2026-01-05')]) });
  const r2 = await traer(db, w2, '2025-11-01', '2026-01-05');
  assert.deepEqual(r2.avisos, ['La página del Mercado Central no tiene los ZIP de frutas de noviembre a diciembre 2025.']);
  assert.deepEqual(r2.meses, ['enero 2026']);
  const r3 = await traer(db, w2, '2025-03-01', '2025-03-31');
  assert.deepEqual(r3, { dias: 0, renglones: 0, meses: [], avisos: ['La página del Mercado Central no tiene el ZIP de frutas de marzo 2025.'] });
  // Dos tramos sueltos (enero sí está), y un tramo que cruza el año.
  const r3b = await traer(db, w2, '2025-10-01', '2026-03-31');
  assert.equal(r3b.avisos[0], 'La página del Mercado Central no tiene los ZIP de frutas de octubre a diciembre 2025 y febrero a marzo 2026.');
  const w3 = web({ 'FRUTAS_FEBRERO-26_0.zip': zip([xls('2026-02-02')]) });
  const r3c = await traer(db, w3, '2025-12-01', '2026-02-02');
  assert.equal(r3c.avisos[0], 'La página del Mercado Central no tiene los ZIP de frutas de diciembre 2025 a enero 2026.');
  // Lo que todavía no empezó no se pide ni se avisa.
  const w4 = web({ 'FRUTAS_DICIEMBRE-26.zip': archivos['FRUTAS_DICIEMBRE-26.zip'] });
  const r4 = await traer(db, w4, '2026-12-01', '2027-02-28', { hoy: '2026-12-05' });
  assert.deepEqual(w4.urls(), [PAGINA, CARPETA + 'FRUTAS_DICIEMBRE-26.zip']);
  assert.deepEqual(r4.avisos, [], 'del 1 al 4 hay planilla; hoy (5/12) todavía puede no estar');
  // Fechas imposibles, al revés o del futuro: ni sale a internet.
  for (const [d, h, hoy, msg] of [['2026-13-01', '2026-12-31', HOY, /inválidas/], ['2026-12-05', '2026-12-01', HOY, /posterior/],
    ['1999-12-01', '2026-01-01', HOY, /2000/], ['2026-12-01', '2100-01-01', HOY, /2099/],
    ['2026-12-20', '2026-12-31', HOY, /todavía no empezó/], ['', null, HOY, /inválidas/]]) {
    const w5 = web({});
    const r = await M.importarMcba(db, { desde: d, hasta: h, hoy, fetchImpl: w5.fetchImpl });
    assert.match(r.error, msg, d + '…' + h);
    assert.equal(w5.pedidos.length, 0);
  }
  // Sin `hoy`, el día es el de Buenos Aires: el 13/12 a la 1:30 en UTC todavía es el 12/12 allá,
  // así que el 13/12 todavía no empezó.
  const FechaReal = Date;
  const instante = FechaReal.UTC(2026, 11, 13, 1, 30);
  globalThis.Date = class extends FechaReal {
    constructor(...a) { super(...(a.length ? a : [instante])); }
    static now() { return instante; }
  };
  try {
    const w6 = web({});
    const r = await M.importarMcba(db, { desde: '2026-12-13', hasta: '2026-12-31', fetchImpl: w6.fetchImpl });
    assert.match(r.error || '', /todavía no empezó/, JSON.stringify(r));
    assert.equal(w6.pedidos.length, 0);
  } finally {
    globalThis.Date = FechaReal;
  }
});

test('los días hábiles sin planilla se avisan hasta ayer, y lo que no es planilla se nombra sólo si faltan días', async () => {
  const db = base();
  const dic = zip(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((f) => xls(f)));
  const r = await traer(db, web({ 'FRUTAS_DICIEMBRE-26.zip': dic }), '2026-12-01', '2026-12-31', { hoy: '2026-12-10' });
  assert.deepEqual(r.avisos, ['No hay planilla del Mercado Central de 3 días hábiles de diciembre 2026: 7, 8 y 9 (feriados o días que no publicó).'],
    'sábado y domingo no cuentan, y hoy (10/12) todavía puede no estar publicada');
  // Septiembre con un RAR adentro: si están todos los días, el RAR ni se nombra…
  const habilesSep = ['01', '02', '03', '04', '07'].map((d) => '2026-09-' + d);
  const rar = { nombre: 'FRUTAS_SEPTIEMBRE_26.rar', datos: Buffer.from('Rar!\u001a\u0007\u0000 planillas') };
  const completo = zip([...habilesSep.map((f) => xls(f)), rar]);
  const r2 = await traer(db, web({ 'FRUTAS_SEPTIEMBRE_26_0.zip': completo }), '2026-09-01', '2026-09-07');
  assert.deepEqual(r2.avisos, []);
  // … y si falta un día, se lo nombra porque puede que esté ahí.
  const sinUno = zip([...habilesSep.filter((f) => f !== '2026-09-03').map((f) => xls(f)), rar]);
  const r3 = await traer(db, web({ 'FRUTAS_SEPTIEMBRE_26_0.zip': sinUno }), '2026-09-01', '2026-09-07');
  assert.deepEqual(r3.avisos, ['No hay planilla del Mercado Central del 3 de septiembre 2026 (un día hábil: feriado o día que no publicó). '
    + 'En el ZIP de ese mes vino también FRUTAS_SEPTIEMBRE_26.rar, que no se puede abrir acá: puede que estén ahí.']);
  // Un mes entero sin planillas se resume.
  const vacio = zip([{ nombre: 'LEAME.TXT', datos: 'nada' }]);
  const r4 = await traer(db, web({ 'FRUTAS_OCTUBRE_26.zip': vacio }), '2026-10-01', '2026-10-31');
  assert.deepEqual(r4.avisos, ['No hay planilla del Mercado Central de 22 días hábiles de octubre 2026 (del 1 al 30). '
    + 'En el ZIP de ese mes vino también LEAME.TXT, que no se puede abrir acá: puede que estén ahí.']);
});

test('con un lector de planillas inyectado (leerXls) también se trae, y el «PI¥A» latin-1 se guarda PIÑA', async () => {
  const db = base();
  const vistos = [];
  const leerXls = async (buf, nombre) => {
    vistos.push(nombre);
    const f = '2026-11-' + nombre.slice(2, 4);
    return planilla(f, { pina: 'PI¥A' });   // lo que devolvería un lector latin-1 (SheetJS)
  };
  const z = zip([{ nombre: 'RF241126.XLS', datos: 'lo que sea' }, { nombre: 'RF251126.XLS', datos: 'lo que sea' }]);
  const r = await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': z }), '2026-11-24', '2026-11-25', { leerXls });
  assert.deepEqual(vistos, ['RF241126.XLS', 'RF251126.XLS']);
  assert.equal(r.dias, 2);
  assert.equal(del(db, '2026-11-25')[1].variedad, 'PIÑA');
});

test('dos traídas a la vez: la segunda espera su turno', async () => {
  const db = base();
  let soltar;
  const espera = new Promise((s) => { soltar = s; });
  const w = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  const lenta = { fetchImpl: async (url, init) => { await espera; return w.fetchImpl(url, init); } };
  const primera = traer(db, lenta, '2026-11-01', '2026-11-30');
  const segunda = await traer(db, w, '2026-11-01', '2026-11-30');
  assert.equal(segunda.error, 'Ya se están trayendo los precios del Mercado Central: esperá a que termine.');
  soltar();
  assert.equal((await primera).dias, 18);
  assert.equal((await traer(db, w, '2026-11-01', '2026-11-30')).dias, 18, 'terminada la primera, se puede de nuevo');
  // Otra base no espera a nadie.
  assert.equal((await traer(base(), w, '2026-11-01', '2026-11-30')).dias, 18);
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// 4 · LO GUARDADO
// ══════════════════════════════════════════════════════════════════════════════════════════
test('estadoMcba: días, desde, hasta, especies, y la historia de lo que se trajo (con el error si lo hubo)', async () => {
  const db = base();
  assert.deepEqual(M.estadoMcba(db), { dias: 0, desde: null, hasta: null, especies: 0, importaciones: [] });
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30');
  await traer(db, web({}, { caidas: { [PAGINA]: 500, [M.PAGINAS_MCBA[1]]: 500 } }), '2026-12-01', '2026-12-11');
  const e = M.estadoMcba(db);
  assert.deepEqual({ ...e, importaciones: undefined }, { dias: 18, desde: '2026-11-02', hasta: '2026-11-30', especies: 3, importaciones: undefined });
  assert.equal(e.importaciones.length, 2);
  assert.deepEqual(Object.keys(e.importaciones[0]).sort(), ['desde', 'dias', 'en', 'error', 'hasta', 'renglones']);
  assert.deepEqual({ ...e.importaciones[0], en: 'x' }, { en: 'x', desde: '2026-12-01', hasta: '2026-12-11', dias: 0, renglones: 0,
    error: 'No se pudo entrar a la página del Mercado Central: respondió 500. No se cambió nada de lo guardado.' });
  assert.deepEqual({ ...e.importaciones[1], en: 'x' }, { en: 'x', desde: '2026-11-01', hasta: '2026-11-30', dias: 18, renglones: 18 * POR_DIA });
  assert.match(e.importaciones[1].en, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  // Los avisos de cada traída quedan anotados en la historia.
  const avisos = db.prepare('SELECT avisos FROM sg_mcba_importaciones ORDER BY id').all().map((x) => JSON.parse(x.avisos));
  assert.deepEqual(avisos, [['No hay planilla del Mercado Central de 3 días hábiles de noviembre 2026: 9, 11 y 23 (feriados o días que no publicó).'], []]);
  // La historia muestra las últimas 10, de la más nueva a la más vieja.
  for (let i = 1; i <= 10; i++) {
    await traer(db, web({}, { caidas: { [PAGINA]: 500 + i, [M.PAGINAS_MCBA[1]]: 500 + i } }), '2026-12-01', '2026-12-11');
  }
  const ult = M.estadoMcba(db).importaciones;
  assert.equal(ult.length, 10);
  assert.match(ult[0].error, /respondió 510/);
  assert.match(ult[9].error, /respondió 501/);
});

test('leerMcba: los campos del contrato, por fecha y especie, y el filtro de especies sin acentos ni mayúsculas', async () => {
  const db = base();
  await traer(db, web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() }), '2026-11-01', '2026-11-30');
  const todo = M.leerMcba(db);
  assert.equal(todo.length, 18 * POR_DIA);
  assert.deepEqual(Object.keys(todo[0]), ['fecha', 'especie', 'variedad', 'procedencia', 'envase', 'kg', 'calidad', 'tamano',
    'grado', 'max_bulto', 'mo_bulto', 'min_bulto', 'max_kg', 'mo_kg', 'min_kg', 'promedio']);
  const orden = todo.map((f) => f.fecha + '|' + f.especie);
  assert.deepEqual(orden, orden.slice().sort(), 'ordenadas por fecha y especie');
  assert.equal(M.leerMcba(db, { desde: '2026-11-25', hasta: '2026-11-26' }).length, 2 * POR_DIA);
  assert.deepEqual([...new Set(M.leerMcba(db, { especies: ['damasco', 'Sandía'] }).map((f) => f.especie))], ['DAMASCO', 'SANDIA']);
  assert.deepEqual([...new Set(M.leerMcba(db, { especies: 'ANANÁ,sandia' }).map((f) => f.especie))], ['ANANA', 'SANDIA']);
  assert.equal(M.leerMcba(db, { especies: ['NARANJA'] }).length, 0);
  assert.equal(M.leerMcba(db, { especies: [] }).length, 18 * POR_DIA, 'sin especies: todas');
  // Por especie aunque la planilla no venga en orden alfabético; dentro de una especie, en el
  // orden de la planilla.
  const db2 = base();
  const p = planilla('2026-11-25');
  const alReves = [p[0], ...p.slice(1).reverse()];
  await traer(db2, web({ 'FRUTAS_NOVIEMBRE-26.zip': zip([{ nombre: 'RF251126.XLS', datos: biff2(alReves) }]) }), '2026-11-25', '2026-11-25');
  assert.deepEqual(M.leerMcba(db2).map((f) => f.especie + '·' + f.variedad), ['ANANA·Prom.Esp.', 'ANANA·PIÑA', 'ANANA·',
    'DAMASCO·Prom.Esp.', 'DAMASCO·CASTEL BRI', 'SANDIA·Prom.Esp.', 'SANDIA·']);
});

test('las tablas: prefijo sg_mcba_, sin FK hacia nada, y crearlas dos veces no rompe', () => {
  const db = new DatabaseSync(':memory:');
  M.crearTablasMcba(db);
  M.crearTablasMcba(db);
  const tablas = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  assert.deepEqual(tablas.map((t) => t.name).sort(), ['sg_mcba_dias', 'sg_mcba_importaciones', 'sg_mcba_precios']);
  for (const t of tablas) assert.doesNotMatch(t.sql, /REFERENCES|FOREIGN KEY/i, t.name);
  // La clave es fecha + renglón de la planilla (la descripción se repite dentro de un día).
  const ins = db.prepare('INSERT INTO sg_mcba_precios (fecha, fila, especie) VALUES (?, ?, ?)');
  ins.run('2026-11-25', 77, 'MANZANA');
  ins.run('2026-11-25', 78, 'MANZANA');
  assert.throws(() => ins.run('2026-11-25', 77, 'MANZANA'), /UNIQUE/);
  // Y sin la tabla creada, leer no se cae.
  assert.deepEqual(M.leerMcba(new DatabaseSync(':memory:')), []);
  // Crearlas otra vez no pisa lo que haya.
  const db2 = base();
  db2.prepare('INSERT INTO sg_mcba_precios (fecha, fila, especie) VALUES (?, ?, ?)').run('2026-11-25', 1, 'UVA');
  M.crearTablasMcba(db2);
  assert.equal(contar(db2), 1);
});

test('sin paquetes arriba: xlsx se carga a demanda, y las tablas son sg_mcba_ y «si no existen»', () => {
  const src = fs.readFileSync(path.join(RAIZ, 'src/servicios/sg_mcba.js'), 'utf8');
  assert.doesNotMatch(src, /^\s*import\s[^;]*from\s*['"](?!node:)[^'"]+['"]/m, 'un import arriba que no es de Node');
  assert.doesNotMatch(src, /\brequire\s*\(/, 'sin require');
  assert.match(src, /await import\('xlsx'\)/);
  assert.match(src, /CREATE TABLE IF NOT EXISTS sg_mcba_precios/);
  assert.equal((src.match(/CREATE TABLE IF NOT EXISTS sg_mcba_/g) || []).length, (src.match(/CREATE TABLE/g) || []).length,
    'todas las tablas con prefijo sg_mcba_ y «IF NOT EXISTS»');
});

test('la ruta del comparador: traer y mirar el estado pasan por estas funciones (atenderMcbaImportar / atenderMcbaEstado)', async () => {
  // Se importa acá adentro: si otra herramienta está a medio escribir, falla este test y no todos.
  const CONS = await imp('src/servicios/sg_precios_consultas.js');
  const db = new DatabaseSync(':memory:');
  CONS.crearTablasAnalisis(db);
  const w = web({ 'FRUTAS_NOVIEMBRE-26.zip': zipNoviembre() });
  const r = await CONS.atenderMcbaImportar(db, { desde: '2026-11-01', hasta: '2026-11-30' }, { fetchImpl: w.fetchImpl, log: () => {} });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.dias, 18);
  assert.deepEqual(r.body.data.meses, ['noviembre 2026']);
  const e = CONS.atenderMcbaEstado(db);
  assert.equal(e.status, 200);
  assert.deepEqual([e.body.data.dias, e.body.data.desde, e.body.data.hasta], [18, '2026-11-02', '2026-11-30']);
  // Un error del lector sale como 502 con su texto, y la página caída no toca nada.
  const caida = web({}, { caidas: { [PAGINA]: 500, [M.PAGINAS_MCBA[1]]: 500 } });
  const r2 = await CONS.atenderMcbaImportar(db, { desde: '2026-11-01', hasta: '2026-11-30' }, { fetchImpl: caida.fetchImpl });
  assert.equal(r2.status, 502);
  assert.match(r2.body.error, /página del Mercado Central/);
  assert.equal(CONS.atenderMcbaEstado(db).body.data.dias, 18);
});

// ══════════════════════════════════════════════════════════════════════════════════════════
// 5 · CON EL PAQUETE xlsx DE VERDAD (donde hay node_modules)
// ══════════════════════════════════════════════════════════════════════════════════════════
// Las planillas de siempre NO lo necesitan (lector propio de BIFF2). Esto prueba el camino de
// repuesto —si el Mercado publicara otro formato— y que el lector propio lee lo mismo que SheetJS.
let XLSX = null;
let falta = false;
try { const m = await import('xlsx'); XLSX = m.default && m.default.read ? m.default : m; }
catch { falta = 'falta el paquete xlsx: corré npm install para que estos tests corran'; }
const t = (nombre, fn) => test(nombre, { skip: falta }, fn);

t('si el Mercado publicara un Excel nuevo (xls o xlsx), se lee con el paquete xlsx y da las mismas filas', async () => {
  const aoa = planilla('2026-11-25', { pina: 'PIÑA' });
  const esperado = M.filasDeHoja(aoa);
  for (const bookType of ['biff8', 'xlsx']) {
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet(aoa), 'Sheet1');
    const buf = XLSX.write(libro, { type: 'buffer', bookType });
    assert.equal(M.leerBiff2(buf), null, bookType + ' no es BIFF2');
    assert.deepEqual(M.filasDeHoja(await M.leerPlanilla(buf)), esperado, bookType);
  }
});

t('y el lector propio lee una planilla del Mercado igual que el paquete xlsx', () => {
  const buf = biff2(planilla('2026-11-25'));
  const libro = XLSX.read(buf, { type: 'buffer' });
  const suya = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1, defval: '', raw: true });
  const mia = M.leerBiff2(buf);
  assert.deepEqual(M.filasDeHoja(mia), M.filasDeHoja(suya), 'las mismas filas (SheetJS lee la Ñ como «¥» y textoMcba la arregla)');
});
