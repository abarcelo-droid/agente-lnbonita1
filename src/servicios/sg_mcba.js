// src/servicios/sg_mcba.js
// ══ PRECIOS DEL MERCADO CENTRAL DE BUENOS AIRES (V1165) ═════════════════════════════
//
// Trae de la página del Mercado Central los precios mayoristas de FRUTAS, día por día, y los
// guarda en `sg_mcba_precios`. Los usa la herramienta «Contra el Mercado Central» del
// comparador (sg_precios_h_mcba.js), que los pide con `necesita: ['mcba']`.
//
// CÓMO PUBLICA EL MERCADO (mirado en los ZIP de julio a diciembre de 2026):
//   · La página (PAGINAS_MCBA) tiene un ZIP por mes de frutas y otro de hortalizas, y los nombres
//     NO siguen un patrón: «FRUTAS-MAYO-2026.zip», «FRUTAS_ABRIL2026_0.zip»,
//     «FRUTRAS_AGOSTO-26_0.zip», «FRUTAS%20%20ENERO-26_0.zip». Por eso los links se LEEN de la
//     página y el mes sale del nombre aguantando errores de tipeo (linksDeLaPagina, mesDeNombre).
//   · Cada ZIP trae una planilla por día, RFddmmaa.XLS. Y a veces más: ZIP adentro del ZIP
//     (agosto: cuatro niveles, con los mismos días repetidos), una carpeta vacía (julio), un RAR
//     (septiembre), o la planilla de OTRO mes (el de noviembre trae la del 1/7). Por eso:
//       - LA FECHA SALE DEL ENCABEZADO (MAddmmaa), nunca del nombre del ZIP ni del archivo;
//       - una fecha que viene en dos planillas se guarda UNA vez (elegirPlanilla);
//       - lo que no es planilla va al log, y se nombra recién si faltan días de ese mes.
//   · La planilla es un Excel 2.1 (BIFF2) que escribe un programa de DOS: los textos están en la
//     página de códigos 850, donde la Ñ es el byte 0xA5 — que leído como latin-1 es «¥» («PI¥A»).
//     Se lee con un lector propio de BIFF2 (leerBiff2: cinco tipos de registro, nada más), que no
//     necesita ningún paquete. Si algún día publican otro formato, se lee con el paquete xlsx,
//     cargado a demanda (leerPlanilla); nunca con un import arriba.
//   · Columnas: ESP, VAR, PROC, ENV, KG, CAL, TAM, GRADO, MAddmmaa, MOddmmaa, MIddmmaa, MAPK, MOPK,
//     MIPK: máximo, moda (el más frecuente) y mínimo, por bulto y por kilo. Cada especie cierra con
//     una fila «Prom.Esp.» (un promedio que calcula el Mercado): se guarda MARCADA (promedio = 1)
//     y la comparación no la usa. Un precio en 0 es «sin dato» (el granel no tiene precio por
//     bulto ni kilos por bulto): se guarda null, nunca 0.
//   · Dentro de un mismo día hay renglones con la misma descripción y distinto precio (la
//     variedad viene cortada a 10 letras: «RED DELICI»). Por eso la clave es fecha + RENGLÓN de
//     la planilla, y no la descripción.
//
// LO QUE NO SE NEGOCIA:
//   · Lo guardado no se rompe. Se baja y se lee TODO antes de escribir, y se escribe en una sola
//     transacción. Un día se reemplaza entero sólo si llegó su planilla y se pudo leer; si la
//     página, un ZIP o una planilla fallan, se avisa y lo de esos días queda como estaba.
//   · Los avisos dicen la verdad: un día cuya planilla vino rota se nombra como planilla rota (no
//     como «feriado»), y una copia rota o vacía de un día que llegó bien en otra no se avisa.
//   · Traer dos veces lo mismo no duplica: cada día se borra y se vuelve a escribir.
//   · Afuera sale lo mínimo: un User-Agent genérico (USER_AGENT) sin nada del usuario ni de la
//     empresa, tiempo máximo por pedido, sólo los meses del período, y sólo a mercadocentral.gob.ar
//     (los links salen de una página de afuera: no se sigue cualquier dirección que ponga ahí,
//     ni cualquier redirección).
import zlib from 'node:zlib';

export const PAGINAS_MCBA = [
  'https://mercadocentral.gob.ar/informaci%C3%B3n/precios-mayoristas',
  'https://mercadocentral.gob.ar/informacion/precios-mayoristas',
];
export const USER_AGENT = 'Mozilla/5.0 (compatible; comparador-precios)';
export const ESPERA_MS = 30000;          // tiempo máximo por pedido (la página o un ZIP)
const MAX_ZIP = 40 * 1024 * 1024;        // un ZIP mensual pesa 0,2-0,5 MB
const MAX_ARCHIVO = 30 * 1024 * 1024;    // un archivo adentro del ZIP, ya descomprimido
const MAX_TOTAL = 300 * 1024 * 1024;     // todo lo descomprimido de un ZIP, con sus ZIP de adentro
const MAX_NIVELES = 5;                   // ZIP adentro de ZIP… (el de agosto 2026 trae cuatro niveles)
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

// ── LAS TABLAS ──────────────────────────────────────────────────────────────────────
// Sin FK hacia nada (regla del repo). `fila` es el renglón de la planilla: la clave es
// fecha + fila porque la descripción se repite dentro de un día.
export function crearTablasMcba(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sg_mcba_precios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      fila INTEGER NOT NULL,
      especie TEXT NOT NULL,
      variedad TEXT NOT NULL DEFAULT '',
      procedencia TEXT NOT NULL DEFAULT '',
      envase TEXT NOT NULL DEFAULT '',
      kg REAL,
      calidad TEXT NOT NULL DEFAULT '',
      tamano TEXT NOT NULL DEFAULT '',
      grado TEXT NOT NULL DEFAULT '',
      max_bulto REAL,
      mo_bulto REAL,
      min_bulto REAL,
      max_kg REAL,
      mo_kg REAL,
      min_kg REAL,
      promedio INTEGER NOT NULL DEFAULT 0,
      UNIQUE (fecha, fila)
    );
    CREATE INDEX IF NOT EXISTS idx_sg_mcba_precios_especie ON sg_mcba_precios (especie, fecha);
    CREATE TABLE IF NOT EXISTS sg_mcba_dias (
      fecha TEXT PRIMARY KEY,
      archivo TEXT NOT NULL DEFAULT '',
      renglones INTEGER NOT NULL DEFAULT 0,
      traido_en TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sg_mcba_importaciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      en TEXT NOT NULL DEFAULT (datetime('now')),
      desde TEXT,
      hasta TEXT,
      dias INTEGER NOT NULL DEFAULT 0,
      renglones INTEGER NOT NULL DEFAULT 0,
      meses TEXT NOT NULL DEFAULT '',
      avisos TEXT NOT NULL DEFAULT '',
      error TEXT
    );
  `);
}

// ── LO QUE HAY GUARDADO ─────────────────────────────────────────────────────────────
export function estadoMcba(db) {
  crearTablasMcba(db);
  const r = db.prepare(`SELECT COUNT(DISTINCT fecha) AS dias, MIN(fecha) AS desde, MAX(fecha) AS hasta,
      COUNT(DISTINCT especie) AS especies FROM sg_mcba_precios`).get() || {};
  const importaciones = db.prepare(`SELECT en, desde, hasta, dias, renglones, error
      FROM sg_mcba_importaciones ORDER BY id DESC LIMIT 10`).all().map((x) => {
    const o = { en: x.en, desde: x.desde, hasta: x.hasta, dias: Number(x.dias) || 0, renglones: Number(x.renglones) || 0 };
    if (x.error) o.error = x.error;
    return o;
  });
  return {
    dias: Number(r.dias) || 0, desde: r.desde || null, hasta: r.hasta || null,
    especies: Number(r.especies) || 0, importaciones,
  };
}

// Los precios guardados, ordenados por fecha y especie (y en el orden de la planilla).
// `especies`: lista (o texto con comas) — sin importar acentos ni mayúsculas.
export function leerMcba(db, { desde, hasta, especies } = {}) {
  crearTablasMcba(db);
  const where = [], args = [];
  if (desde) { where.push('fecha >= ?'); args.push(String(desde)); }
  if (hasta) { where.push('fecha <= ?'); args.push(String(hasta)); }
  const filas = db.prepare(`SELECT fecha, especie, variedad, procedencia, envase, kg, calidad, tamano, grado,
      max_bulto, mo_bulto, min_bulto, max_kg, mo_kg, min_kg, promedio
      FROM sg_mcba_precios ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY fecha, especie, fila`).all(...args);
  const lista = especies == null ? [] : Array.isArray(especies) ? especies : String(especies).split(',');
  const quiero = new Set(lista.map(normal).filter(Boolean));
  const elegidas = quiero.size ? filas.filter((f) => quiero.has(normal(f.especie))) : filas;
  return elegidas.map((f) => ({ ...f, promedio: f.promedio ? 1 : 0 }));
}

// ── TRAER ───────────────────────────────────────────────────────────────────────────
// `fetchImpl` (por defecto fetch), `log` (una línea por paso), `leerXls(buffer, nombre)` para
// reemplazar el lector de planillas (los tests), `hoy` ('aaaa-mm-dd', por defecto el día en
// Buenos Aires) y `esperaMs` (tiempo máximo por pedido).
const enCurso = new WeakSet();

export async function importarMcba(db, opciones = {}) {
  const { desde, hasta, fetchImpl, log, leerXls, hoy, esperaMs, paginas } = opciones;
  const decir = (m) => { try { if (typeof log === 'function') log(m); } catch { /* el log no frena nada */ } };
  if (!fechaValida(desde) || !fechaValida(hasta)) return { error: 'Fechas inválidas: van como aaaa-mm-dd' };
  if (desde > hasta) return { error: 'La fecha desde es posterior a la fecha hasta' };
  if (desde < '2000-01-01' || hasta > '2099-12-31') return { error: 'Elegí fechas entre el año 2000 y el 2099' };
  const hoyTxt = fechaValida(hoy) ? hoy : hoyEnBuenosAires();
  if (desde > hoyTxt) return { error: 'El período elegido todavía no empezó: no hay precios para traer.' };
  const pedirA = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  if (typeof pedirA !== 'function') return { error: 'Este servidor no puede salir a internet (no tiene fetch).' };
  if (enCurso.has(db)) return { error: 'Ya se están trayendo los precios del Mercado Central: esperá a que termine.' };
  // Otras direcciones de la página, sólo si son del Mercado y por https (la misma regla que los links).
  const otrasPaginas = (Array.isArray(paginas) ? paginas : []).filter((u) => {
    try { const x = new URL(String(u)); return x.protocol === 'https:' && DEL_MERCADO.test(x.hostname); } catch { return false; }
  });
  enCurso.add(db);
  try {
    crearTablasMcba(db);
    let r;
    try {
      r = await importar(db, {
        desde, hasta, hoyTxt, pedirA, decir,
        leer: typeof leerXls === 'function' ? leerXls : (buf) => leerPlanilla(buf),
        espera: Number(esperaMs) > 0 ? Number(esperaMs) : ESPERA_MS,
        paginas: otrasPaginas.length ? otrasPaginas : PAGINAS_MCBA,
      });
    } catch (e) {
      r = { error: 'Falló la importación: ' + motivo(e) + '. No se cambió nada de lo guardado.' };
    }
    if (r.error) decir(r.error);
    registrar(db, desde, hasta, r);
    return r;
  } finally {
    enCurso.delete(db);
  }
}

async function importar(db, { desde, hasta, hoyTxt, pedirA, decir, leer, espera, paginas }) {
  // 1 · La página: de ahí salen los links (los nombres no siguen un patrón). Si una dirección no
  //     contesta, o contesta SIN los ZIP (una página de «no encontrada» servida con 200), se prueba
  //     la otra. Los links relativos se completan con la dirección a la que se llegó.
  let conMes = null, sinZip = false;
  const fallasPagina = [];
  for (const p of paginas) {
    let pag;
    try { pag = await pedir(pedirA, p, 'texto', espera); }
    catch (e) { fallasPagina.push(motivo(e)); decir('La página ' + p + ': ' + motivo(e)); continue; }
    const frutas = linksDeLaPagina(pag.texto, pag.url).filter((l) => l.rubro === 'frutas');
    for (const l of frutas) if (!l.mes || !l.anio) decir('No sé de qué mes es ' + l.archivo + ': no se usa');
    const estos = frutas.filter((l) => l.mes && l.anio);
    if (estos.length) { conMes = estos; break; }
    sinZip = true;
    decir('La página ' + p + ' contestó, pero no muestra los ZIP de frutas');
  }
  if (!conMes) {
    return { error: sinZip
      ? 'La página del Mercado Central no muestra los ZIP de precios de frutas: puede que la hayan cambiado. No se cambió nada de lo guardado.'
      : 'No se pudo entrar a la página del Mercado Central: ' + fallasPagina[0] + '. No se cambió nada de lo guardado.' };
  }
  decir('La página tiene ' + conMes.length + ' ZIP de frutas');

  // 2 · Sólo los meses del período (los que ya empezaron).
  const mesHoy = hoyTxt.slice(0, 7);
  const meses = clavesMes(desde, hasta).filter((k) => {
    if (k <= mesHoy) return true;
    decir(mesTxt(k) + ' todavía no empezó: no se pide');
    return false;
  });
  const faltanEnPagina = [];
  const pedidos = [];
  for (const k of meses) {
    const delMes = conMes.filter((l) => claveMesDe(l) === k);
    if (!delMes.length) faltanEnPagina.push(k);
    for (const link of delMes) pedidos.push({ link, mes: k });
  }

  // 3 · Bajar y leer todo, ANTES de escribir nada.
  // Los avisos de lo que falló quedan en el orden en que pasaron, pero una planilla rota o vacía se
  // nombra recién al final: si ese día llegó bien en OTRA copia (agosto trae hasta seis), ese día
  // se actualizó y decir «quedó como estaba» sería falso.
  const problemas = [];                  // { t, falla } · { rotas, mes } · { vacia: fecha, t }
  const candidatos = new Map();          // fecha → planillas que la traen
  const fechasVistas = new Set();        // fechas con planilla (aunque haya venido vacía o rota)
  const leidos = new Set();              // meses con al menos un ZIP leído
  const otrosPorMes = new Map();         // mes → archivos que no son planillas (un RAR…)
  let orden = 0;
  for (const { link, mes } of pedidos) {
    decir('Bajando ' + link.archivo + ' (' + mesTxt(mes) + ')');
    let buf;
    // El final del aviso («quedó como estaba») se pone al final: si la página trae OTRO ZIP del
    // mismo mes y ése sí se leyó, el mes se actualizó y decir que quedó como estaba sería falso.
    try { buf = await pedir(pedirA, link.url, 'binario', espera); }
    catch (e) {
      problemas.push({ falla: true, mes, t: 'No se pudo bajar el ZIP de ' + mesTxt(mes) + ' (' + link.archivo + '): ' + motivo(e) + '.' });
      continue;
    }
    let zip;
    try { zip = leerZip(buf); }
    catch (e) {
      problemas.push({ falla: true, mes, t: 'El ZIP de ' + mesTxt(mes) + ' (' + link.archivo + ') vino roto: ' + e.message + '.' });
      continue;
    }
    leidos.add(mes);
    const rotas = [];
    const otros = otrosPorMes.get(mes) || [];
    otrosPorMes.set(mes, otros);
    for (const p of zip.problemas) {
      decir(p.ruta + ': ' + p.motivo);
      if (/\.xlsx?$/i.test(p.nombre)) rotas.push({ nombre: p.nombre, motivo: p.motivo });
      else otros.push(p.nombre);
    }
    for (const a of zip.archivos) {
      if (!esPlanilla(a)) { decir(a.ruta + ': no es una planilla, no se lee'); otros.push(a.nombre); continue; }
      let h;
      try { h = filasDeHoja(await leer(a.datos, a.nombre)); }
      catch (e) { rotas.push({ nombre: a.nombre, motivo: motivo(e) }); continue; }
      if (h.error) { rotas.push({ nombre: a.nombre, motivo: h.error }); continue; }
      if (h.fecha < desde || h.fecha > hasta) { decir(a.ruta + ': es del ' + fmtDia(h.fecha) + ', fuera del período'); continue; }
      fechasVistas.add(h.fecha);
      if (!h.filas.length) {
        problemas.push({ vacia: h.fecha, t: 'La planilla del ' + fmtDia(h.fecha) + ' (' + a.nombre + ') vino sin precios: ese día quedó como estaba.' });
        continue;
      }
      const copias = candidatos.get(h.fecha) || [];
      candidatos.set(h.fecha, copias);
      copias.push({
        fecha: h.fecha, filas: h.filas, archivo: link.archivo + ' › ' + a.ruta,
        delMes: h.fecha.slice(0, 7) === mes ? 1 : 0,
        conSuNombre: nombreDeFecha(a.nombre) === h.fecha ? 1 : 0,
        modif: a.modif || '', nivel: a.nivel || 0, orden: orden++,
      });
    }
    // De una planilla rota no se sabe la fecha: la da su nombre (RFddmmaa), si lo tiene. Ese día
    // tiene planilla —rota—, así que no se lo lista como «feriado o día que no publicó».
    for (const r of rotas) {
      r.fecha = nombreDeFecha(r.nombre);
      if (r.fecha && r.fecha >= desde && r.fecha <= hasta) fechasVistas.add(r.fecha);
    }
    if (rotas.length) problemas.push({ rotas, mes });
  }

  // 4 · Una planilla por fecha, y a la base de una sola vez.
  const elegidas = [...candidatos.values()].map((copias) => {
    const p = elegirPlanilla(copias);
    if (copias.length > 1) decir('El ' + fmtDia(p.fecha) + ' vino en ' + copias.length + ' planillas: queda ' + p.archivo);
    return p;
  }).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  const llego = (f) => Boolean(f) && candidatos.has(f);
  const avisosFallas = [];
  const fallas = [];                     // lo que salió mal (para el error si no se trajo nada)
  for (const p of problemas) {
    if (p.rotas) {
      const quedan = p.rotas.filter((r) => {
        if (r.fecha && (r.fecha < desde || r.fecha > hasta)) {
          decir(r.nombre + ': no se pudo leer, y por el nombre es del ' + fmtDia(r.fecha) + ', fuera del período');
          return false;
        }
        if (!llego(r.fecha)) return true;
        decir(r.nombre + ': no se pudo leer, pero el ' + fmtDia(r.fecha) + ' llegó bien en otra planilla');
        return false;
      });
      if (quedan.length) { const t = avisoRotas(quedan, p.mes); fallas.push(t); avisosFallas.push(t); }
    } else if (p.vacia) {
      if (!llego(p.vacia)) avisosFallas.push(p.t);
    } else {
      const t = p.t + (leidos.has(p.mes) ? ' Ese mes se trajo de otro ZIP de la página.' : ' Lo guardado de ese mes quedó como estaba.');
      fallas.push(t);
      avisosFallas.push(t);
    }
  }
  if (!elegidas.length && fallas.length) {
    return { error: 'No se pudo traer ningún precio del Mercado Central. ' + fallas[0] };
  }
  const renglones = escribir(db, elegidas);
  decir('Guardados ' + elegidas.length + ' días y ' + renglones + ' renglones');

  // 5 · Lo que tiene que saber: meses que no están, fallas, y días hábiles sin planilla.
  const avisos = [];
  if (faltanEnPagina.length) {
    const r = rangosDeMeses(faltanEnPagina);
    avisos.push(faltanEnPagina.length === 1
      ? 'La página del Mercado Central no tiene el ZIP de frutas de ' + r[0] + '.'
      : 'La página del Mercado Central no tiene los ZIP de frutas de ' + lista(r) + '.');
  }
  avisos.push(...avisosFallas);
  const ayer = sumarDias(hoyTxt, -1);
  for (const mes of [...leidos].sort()) {
    const ini = maxTxt(desde, mes + '-01');
    const fin = minTxt(hasta, finDeMes(mes), ayer);
    const faltan = [];
    for (let d = ini; d <= fin; d = sumarDias(d, 1)) {
      const s = diaSemana(d);
      if (s >= 1 && s <= 5 && !fechasVistas.has(d)) faltan.push(d);
    }
    if (faltan.length) avisos.push(avisoDiasSinPlanilla(mes, faltan, otrosPorMes.get(mes)));
  }
  return {
    dias: elegidas.length,
    renglones,
    meses: [...leidos].sort().map(mesTxt),
    avisos,
  };
}

// Si una fecha viene en más de una planilla, queda UNA: la del ZIP de ese mes; entre ésas, la
// que se llama como su fecha (RFddmmaa); si siguen empatadas, la más nueva; y si no, la que está
// menos adentro (un ZIP adentro del ZIP suele ser una copia vieja).
function elegirPlanilla(lista) {
  return lista.slice().sort((a, b) => (b.delMes - a.delMes) || (b.conSuNombre - a.conSuNombre)
    || (a.modif < b.modif ? 1 : a.modif > b.modif ? -1 : 0) || (a.nivel - b.nivel) || (a.orden - b.orden))[0];
}

function escribir(db, elegidas) {
  if (!elegidas.length) return 0;
  const borrar = db.prepare('DELETE FROM sg_mcba_precios WHERE fecha = ?');
  const poner = db.prepare(`INSERT INTO sg_mcba_precios (fecha, fila, especie, variedad, procedencia, envase, kg,
      calidad, tamano, grado, max_bulto, mo_bulto, min_bulto, max_kg, mo_kg, min_kg, promedio)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const dia = db.prepare(`INSERT OR REPLACE INTO sg_mcba_dias (fecha, archivo, renglones, traido_en)
      VALUES (?, ?, ?, datetime('now'))`);
  let renglones = 0;
  // Sin un solo await entre BEGIN y COMMIT: nadie más escribe en el medio.
  db.exec('BEGIN');
  try {
    for (const p of elegidas) {
      borrar.run(p.fecha);
      for (const f of p.filas) {
        poner.run(p.fecha, f.fila, f.especie, f.variedad, f.procedencia, f.envase, f.kg, f.calidad, f.tamano,
          f.grado, f.max_bulto, f.mo_bulto, f.min_bulto, f.max_kg, f.mo_kg, f.min_kg, f.promedio);
        renglones++;
      }
      dia.run(p.fecha, p.archivo, p.filas.length);
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* ya estaba cerrada */ }
    throw new Error('no se pudo guardar (' + motivo(e) + ')');
  }
  return renglones;
}

function registrar(db, desde, hasta, r) {
  try {
    db.prepare(`INSERT INTO sg_mcba_importaciones (desde, hasta, dias, renglones, meses, avisos, error)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).run(desde, hasta, r.dias || 0, r.renglones || 0,
      (r.meses || []).join(', '), JSON.stringify(r.avisos || []), r.error || null);
  } catch { /* el registro no puede tapar lo que pasó */ }
}

// ── PEDIR AFUERA ────────────────────────────────────────────────────────────────────
// Un pedido con tiempo máximo (bajar el cuerpo incluido) y SÓLO el User-Agent genérico: ni
// cookies, ni Referer, ni nada que diga quién pregunta. Las redirecciones se siguen a mano y
// sólo dentro de mercadocentral.gob.ar: fetch solo seguiría cualquiera.
// 'texto' (la página) → { texto, url: la dirección a la que se llegó }; 'binario' (un ZIP) → Buffer.
const DEL_MERCADO = /(^|\.)mercadocentral\.gob\.ar$/i;
const MAX_SALTOS = 5;
const MAX_PAGINA = 5 * 1024 * 1024;      // la página pesa unos 35 KB

async function pedir(fetchImpl, url, como, espera) {
  const ctrl = new AbortController();
  let reloj = null;
  const tiempo = new Promise((_, no) => {
    reloj = setTimeout(() => {
      no(new Error('no respondió en ' + segundos(espera)));
      ctrl.abort();
    }, espera);
  });
  const trabajo = (async () => {
    let dir = url, res;
    for (let saltos = 0; ; saltos++) {
      res = await fetchImpl(dir, {
        headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
        signal: ctrl.signal,
        redirect: 'manual',
      });
      let sigue;
      try { sigue = redireccion(res, dir); } catch (e) { descartar(res); throw e; }
      if (!sigue) break;
      descartar(res);
      if (saltos >= MAX_SALTOS) throw new Error('redirige demasiadas veces');
      dir = sigue;
    }
    if (!res || !res.ok) { descartar(res); throw new Error('respondió ' + (res && res.status ? res.status : 'vacío')); }
    if (como === 'texto') return { texto: (await cuerpo(res, MAX_PAGINA, 'la página pesa unos 35 KB')).toString('utf8'), url: dir };
    return cuerpo(res, MAX_ZIP, 'más de lo que pesa un mes');
  })();
  try { return await Promise.race([trabajo, tiempo]); }
  finally { clearTimeout(reloj); }
}

// El cuerpo, con tope: se corta EN CUANTO pasa el tope, sin juntarlo entero en memoria (un
// servidor que manda sin Content-Length, o que miente, no puede llenar la memoria del servidor).
async function cuerpo(res, tope, porque) {
  const demas = (n) => new Error('pesa ' + (n > tope ? mb(n) : 'más de ' + mb(tope)) + ' (' + porque + ')');
  const largo = Number(res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-length') : 0);
  if (largo > tope) { descartar(res); throw demas(largo); }
  const lector = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
  if (!lector) {
    const b = Buffer.from(await res.arrayBuffer());
    if (b.length > tope) throw demas(b.length);
    return b;
  }
  const partes = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    n += value.byteLength;
    if (n > tope) {
      lector.cancel().catch(() => { /* ya estaba cortado */ });
      throw demas(tope);
    }
    partes.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  return Buffer.concat(partes, n);
}

// Una respuesta que no se lee (una redirección, un error): se suelta, para no dejar la conexión tomada.
function descartar(res) {
  try { if (res && res.body && typeof res.body.cancel === 'function') res.body.cancel().catch(() => {}); } catch { /* nada */ }
}

// A dónde manda una redirección (3xx con Location), siempre por https; null si no es una.
function redireccion(res, desde) {
  if (!res || !(res.status >= 300 && res.status <= 399)) return null;
  const a = res.headers && typeof res.headers.get === 'function' ? res.headers.get('location') : null;
  if (!a) return null;
  let u;
  try { u = new URL(a, desde); } catch { throw new Error('redirige a una dirección que no se entiende'); }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !DEL_MERCADO.test(u.hostname)) {
    throw new Error('redirige a otro sitio (' + (u.hostname || u.protocol) + ')');
  }
  u.protocol = 'https:';
  return u.href;
}

function motivo(e) {
  if (!e) return 'error desconocido';
  const c = e.cause && (e.cause.code || e.cause.message);
  if (e.name === 'AbortError') return 'se cortó el pedido';
  if (c && /fetch failed/i.test(e.message || '')) return 'falló la conexión (' + c + ')';
  if (/fetch failed/i.test(e.message || '')) return 'falló la conexión';
  return String(e.message || e);
}

// ── LOS LINKS DE LA PÁGINA ──────────────────────────────────────────────────────────
// [{ url, archivo, texto, rubro: 'frutas'|'hortalizas'|'otro', anio, mes }], sin repetidos.
// Sólo ZIP de mercadocentral.gob.ar (por https).
export function linksDeLaPagina(html, base = PAGINAS_MCBA[0]) {
  const out = [];
  const vistos = new Set();
  for (const m of String(html || '').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const h = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]);
    if (!h) continue;
    let url;
    try { url = new URL(entidades(h[1] ?? h[2] ?? h[3] ?? '').trim(), base); } catch { continue; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue;
    if (!DEL_MERCADO.test(url.hostname)) continue;
    url.protocol = 'https:';
    url.hash = '';
    const archivo = decodificarSeguro(url.pathname.split('/').pop() || '');
    if (!/\.zip$/i.test(archivo)) continue;
    if (vistos.has(url.href)) continue;
    vistos.add(url.href);
    const texto = entidades(m[2].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    const cuando = mesDeNombre(archivo) || mesDeNombre(texto);
    out.push({
      url: url.href, archivo, texto, rubro: rubroDe(archivo + ' ' + texto),
      anio: cuando ? cuando.anio : null, mes: cuando ? cuando.mes : null,
    });
  }
  return out;
}

function rubroDe(s) {
  const t = normal(s);
  const fruta = /FRUT/.test(t), horta = /HORT/.test(t);
  return fruta && !horta ? 'frutas' : horta && !fruta ? 'hortalizas' : 'otro';
}

const NOMBRES_MES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO',
  'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

// El mes y el año de un nombre como «FRUTRAS_AGOSTO-26_0.zip» o «HORTALIZA_SEPTIENBRE_26_0.zip».
// Acepta el nombre entero, el principio («SEPT», «DIC»), SETIEMBRE, y hasta dos letras mal en
// los nombres largos. El año: 26 o 2026, el primer número después del mes.
export function mesDeNombre(s) {
  const tokens = normal(s).match(/[A-Z]+|\d+/g) || [];
  for (let i = 0; i < tokens.length; i++) {
    const mes = mesDeToken(tokens[i]);
    if (!mes) continue;
    const anio = anioDe(tokens.slice(i + 1)) || anioDe(tokens.slice(0, i).reverse());
    if (anio) return { anio, mes };
  }
  return null;
}

// El primer número que puede ser un año: 2026 o 26 (un «_0» o un «(2)» de copia no lo es).
function anioDe(tokens) {
  for (const t of tokens) {
    if (/^20\d{2}$/.test(t)) return Number(t);
    if (/^\d{2}$/.test(t)) return 2000 + Number(t);
  }
  return 0;
}

function mesDeToken(t) {
  if (!/^[A-Z]{3,}$/.test(t)) return 0;
  for (let k = 0; k < 12; k++) if (NOMBRES_MES[k].startsWith(t)) return k + 1;
  if ('SETIEMBRE'.startsWith(t)) return 9;
  if (t.length >= 6) {
    for (let k = 0; k < 12; k++) if (NOMBRES_MES[k].length >= 7 && distancia(t, NOMBRES_MES[k]) <= 2) return k + 1;
  }
  return 0;
}

function distancia(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previo = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = t;
    }
  }
  return d[b.length];
}

function entidades(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (x, e) => {
    const k = e.toLowerCase();
    if (k[0] === '#') {
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : x;
    }
    return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[k];
  });
}

function decodificarSeguro(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

// ── EL ZIP ──────────────────────────────────────────────────────────────────────────
// Lector propio por el directorio central (sólo «guardado» y «deflate», que es lo que usa todo
// el mundo). Abre los ZIP de adentro hasta MAX_NIVELES. Lo que no se puede leer de un archivo
// suelto va a `problemas` y no frena a los demás; si el ZIP entero está roto, tira.
// → { archivos: [{ nombre, ruta, datos, modif, nivel }], problemas: [{ nombre, ruta, motivo }] }
export function leerZip(buffer, opciones = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const nivel = opciones.nivel || 0;
  const prefijo = opciones.prefijo || '';
  const presupuesto = opciones.presupuesto || { bytes: MAX_TOTAL };
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fin = i; break; }
  }
  if (fin < 0) throw new Error('no es un ZIP, o está cortado');
  const total = buf.readUInt16LE(fin + 10);
  const largoIndice = buf.readUInt32LE(fin + 12);
  const inicioIndice = buf.readUInt32LE(fin + 16);
  if (total === 0xffff || inicioIndice === 0xffffffff) throw new Error('es un ZIP de formato grande (ZIP64), que no se puede leer');
  if (inicioIndice + largoIndice > fin) throw new Error('el ZIP está cortado');
  const archivos = [], problemas = [];
  let p = inicioIndice;
  for (let n = 0; n < total; n++) {
    if (p + 46 > fin || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('el índice del ZIP está roto');
    const marcas = buf.readUInt16LE(p + 8);
    const metodo = buf.readUInt16LE(p + 10);
    const hora = buf.readUInt16LE(p + 12);
    const dia = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16);
    const comprimido = buf.readUInt32LE(p + 20);
    const largo = buf.readUInt32LE(p + 24);
    const lNombre = buf.readUInt16LE(p + 28);
    const lExtra = buf.readUInt16LE(p + 30);
    const lComentario = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const bytesNombre = buf.subarray(p + 46, p + 46 + lNombre);
    const nombreZip = (marcas & 0x0800) ? bytesNombre.toString('utf8') : textoDos(bytesNombre);
    p += 46 + lNombre + lExtra + lComentario;
    if (/[\\/]$/.test(nombreZip)) continue;                // una carpeta
    const nombre = nombreZip.split(/[\\/]/).pop();
    const ruta = prefijo + nombreZip;
    try {
      if (marcas & 0x0001) throw new Error('tiene contraseña');
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error('el ZIP está roto en ese archivo');
      const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      if (ini + comprimido > buf.length) throw new Error('está cortado');
      if (largo > MAX_ARCHIVO || largo > presupuesto.bytes) throw new Error('es demasiado grande (' + mb(largo) + ')');
      const crudo = buf.subarray(ini, ini + comprimido);
      let datos;
      if (metodo === 0) datos = crudo;
      else if (metodo === 8) {
        try { datos = zlib.inflateRawSync(crudo, { maxOutputLength: Math.max(1, Math.min(MAX_ARCHIVO, presupuesto.bytes)) }); }
        catch (e) { throw new Error(e && e.code === 'ERR_BUFFER_TOO_LARGE' ? 'es demasiado grande' : 'vino roto (no se pudo descomprimir)'); }
      } else throw new Error('está comprimido de una forma que no se puede leer (método ' + metodo + ')');
      if (datos.length !== largo) throw new Error('vino roto (no tiene el largo que dice el ZIP)');
      if (typeof zlib.crc32 === 'function' && (zlib.crc32(datos) >>> 0) !== crc) throw new Error('vino roto (no pasa el control del ZIP)');
      presupuesto.bytes -= datos.length;
      if (/\.zip$/i.test(nombre)) {
        if (nivel + 1 >= MAX_NIVELES) throw new Error('hay demasiados ZIP uno adentro del otro');
        const adentro = leerZip(datos, { nivel: nivel + 1, prefijo: ruta + ' › ', presupuesto });
        archivos.push(...adentro.archivos);
        problemas.push(...adentro.problemas);
        continue;
      }
      archivos.push({ nombre, ruta, datos, modif: fechaDos(dia, hora), nivel });
    } catch (e) {
      problemas.push({ nombre, ruta, motivo: e.message });
    }
  }
  return { archivos, problemas };
}

function fechaDos(dia, hora) {
  if (!dia) return '';
  const d2 = (n) => String(n).padStart(2, '0');
  return ((dia >> 9) + 1980) + '-' + d2((dia >> 5) & 0x0f) + '-' + d2(dia & 0x1f)
    + 'T' + d2(hora >> 11) + ':' + d2((hora >> 5) & 0x3f) + ':' + d2((hora & 0x1f) * 2);
}

const esBiff2 = (b) => b.length >= 8 && b.readUInt16LE(0) === 0x0009 && b.readUInt16LE(2) >= 4 && b.readUInt16LE(2) <= 8;
const esOle = (b) => b.length >= 8 && b.readUInt32BE(0) === 0xd0cf11e0 && b.readUInt32BE(4) === 0xa1b11ae1;
const esPlanilla = (a) => /\.xlsx?$/i.test(a.nombre) || esBiff2(a.datos) || esOle(a.datos);
// RF251126.XLS → '2026-11-25'. SÓLO para desempatar dos planillas de la misma fecha: la fecha
// de los precios sale del encabezado.
function nombreDeFecha(nombre) {
  const m = /^RF(\d{2})(\d{2})(\d{2})\.XLSX?$/i.exec(String(nombre));
  return m ? '20' + m[3] + '-' + m[2] + '-' + m[1] : '';
}

// ── LA PLANILLA ─────────────────────────────────────────────────────────────────────
// Excel 2.1 (BIFF2): registros [tipo u16][largo u16][datos]. Lee BOF, CODEPAGE, BLANK, INTEGER,
// NUMBER, LABEL y BOOLERR, y para en EOF. Si encuentra algo que no conoce y que lleva datos (una
// fórmula, un registro de Excel 3 en adelante) devuelve null y lee el paquete xlsx: no se saltea
// ningún casillero a escondidas. Si no es BIFF2, null. Si está cortada, tira. Una planilla con
// contraseña (FILEPASS) tampoco se lee acá: lo que sigue viene cifrado y se leería basura.
const REGISTROS_QUE_NO_SE_LEEN = new Set([0x0006, 0x0007, 0x0021, 0x002f, 0x0036, 0x0037, 0x0201, 0x0202,
  0x0203, 0x0204, 0x0205, 0x0206, 0x0207, 0x027e, 0x0406, 0x00bd, 0x00be, 0x00d6, 0x00fd]);

export function leerBiff2(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!esBiff2(buf)) return null;
  let decodificar = textoDos;
  const filas = [];
  let ultimaCol = -1;
  const poner = (b, d, v) => {
    const r = b.readUInt16LE(d), c = b.readUInt16LE(d + 2);
    if (c > 255) throw new Error('la planilla tiene una columna imposible');
    (filas[r] || (filas[r] = []))[c] = v;
    if (c > ultimaCol) ultimaCol = c;
  };
  let i = 0;
  while (i + 4 <= buf.length) {
    const tipo = buf.readUInt16LE(i), largo = buf.readUInt16LE(i + 2), d = i + 4;
    if (d + largo > buf.length) throw new Error('la planilla está cortada');
    if (tipo === 0x000a) return armarFilas(filas, ultimaCol);
    if (REGISTROS_QUE_NO_SE_LEEN.has(tipo)) return null;
    if (tipo === 0x0042 && largo >= 2) decodificar = decodificadorDe(buf.readUInt16LE(d));
    else if (tipo === 0x0002 && largo >= 9) poner(buf, d, buf.readUInt16LE(d + 7));
    else if (tipo === 0x0003 && largo >= 15) poner(buf, d, buf.readDoubleLE(d + 7));
    else if (tipo === 0x0004 && largo >= 8) poner(buf, d, decodificar(buf.subarray(d + 8, d + 8 + Math.min(buf[d + 7], largo - 8))));
    else if (tipo === 0x0005 && largo >= 9) poner(buf, d, buf[d + 8] ? '' : Boolean(buf[d + 7]));
    i = d + largo;
  }
  throw new Error('la planilla está cortada (no tiene el final)');
}

function armarFilas(filas, ultimaCol) {
  const out = [];
  for (let r = 0; r < filas.length; r++) {
    const f = filas[r] || [];
    const fila = new Array(ultimaCol + 1);
    for (let c = 0; c <= ultimaCol; c++) fila[c] = f[c] ?? '';
    out.push(fila);
  }
  return out;
}

// Página de códigos 850 (DOS, Europa occidental), de 0x80 a 0xFF. Ahí 0xA5 es Ñ y 0xA4 es ñ.
const CP850 = 'ÇüéâäàåçêëèïîìÄÅ'
  + 'ÉæÆôöòûùÿÖÜø£Ø×ƒ'
  + 'áíóúñÑªº¿®¬½¼¡«»'
  + '░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐'
  + '└┴┬├─┼ãÃ╚╔╩╦╠═╬¤'
  + 'ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀'
  + 'ÓßÔÒõÕµþÞÚÛÙýÝ¯´'
  + '­±‗¾¶§÷¸°¨·¹³²■ ';

function textoDos(bytes) {
  let s = '';
  for (const b of bytes) s += b < 0x80 ? String.fromCharCode(b) : CP850[b - 0x80];
  return s;
}

function decodificadorDe(pagina) {
  if (pagina === 1252 || pagina === 0x04e4) {
    try { const td = new TextDecoder('windows-1252'); return (b) => td.decode(b); }
    catch { return (b) => Buffer.from(b).toString('latin1'); }
  }
  if (pagina === 65001) return (b) => Buffer.from(b).toString('utf8');
  return textoDos;
}

// La planilla como arreglo de filas: BIFF2 con el lector propio; otro formato, con el paquete
// xlsx (a demanda). `cargarXlsx` se reemplaza en los tests.
export async function leerPlanilla(buffer, { cargarXlsx = cargarXlsxDeVerdad } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  const propia = leerBiff2(buf);
  if (propia) return propia;
  const XLSX = await cargarXlsx();
  if (!XLSX) throw new Error('no es la planilla de siempre y en el servidor falta el paquete xlsx para leerla (se arregla con npm install)');
  let libro;
  try { libro = XLSX.read(buf, { type: 'buffer' }); }
  catch { throw new Error('no es un Excel que se pueda leer'); }
  const hoja = libro && libro.SheetNames && libro.SheetNames[0];
  if (!hoja) throw new Error('el Excel no tiene hojas');
  return XLSX.utils.sheet_to_json(libro.Sheets[hoja], { header: 1, defval: '', raw: true, blankrows: true });
}

let xlsxCargado;
async function cargarXlsxDeVerdad() {
  if (xlsxCargado !== undefined) return xlsxCargado;
  try {
    const m = await import('xlsx');
    xlsxCargado = m.default && typeof m.default.read === 'function' ? m.default : m;
  } catch {
    xlsxCargado = null;
  }
  return xlsxCargado;
}

// ── DE LA PLANILLA A LAS FILAS ──────────────────────────────────────────────────────
// aoa (arreglo de filas) → { fecha, filas, descartadas } o { error }.
// La FECHA sale del encabezado (MAddmmaa / MOddmmaa / MIddmmaa), nunca del nombre del archivo.
// Se guarda: cada renglón con especie y al menos un precio, y la fila «Prom.Esp.» marcada.
// No se guarda: el encabezado, los renglones vacíos, los que no tienen especie y los que no
// tienen ningún precio (una nota al pie, un encabezado repetido).
const COLUMNAS = {
  ESP: 'especie', VAR: 'variedad', PROC: 'procedencia', ENV: 'envase', KG: 'kg', CAL: 'calidad',
  TAM: 'tamano', GRADO: 'grado', MAPK: 'max_kg', MOPK: 'mo_kg', MIPK: 'min_kg',
};
const CON_FECHA = { MA: 'max_bulto', MO: 'mo_bulto', MI: 'min_bulto' };
// Las que tienen que estar, con el nombre que llevan en la planilla (para el aviso).
const OBLIGATORIAS = { especie: 'ESP', max_bulto: 'MAddmmaa', mo_bulto: 'MOddmmaa', min_bulto: 'MIddmmaa',
  max_kg: 'MAPK', mo_kg: 'MOPK', min_kg: 'MIPK' };
const PRECIOS = ['max_bulto', 'mo_bulto', 'min_bulto', 'max_kg', 'mo_kg', 'min_kg'];

export function filasDeHoja(aoa) {
  const filas = Array.isArray(aoa) ? aoa : [];
  let h = -1;
  for (let i = 0; i < Math.min(filas.length, 15) && h < 0; i++) {
    const celdas = (filas[i] || []).map((c) => textoMcba(c).toUpperCase());
    if (celdas.includes('ESP') && celdas.some((c) => /^(MA|MO|MI)\d{6}$/.test(c))) h = i;
  }
  if (h < 0) return { error: 'no tiene el encabezado del Mercado Central (ESP … MAddmmaa)' };
  const col = {};
  const fechas = new Set();
  (filas[h] || []).forEach((c, j) => {
    const t = textoMcba(c).toUpperCase();
    const m = /^(MA|MO|MI)(\d{6})$/.exec(t);
    if (m) { col[CON_FECHA[m[1]]] = j; fechas.add(m[2]); } else if (COLUMNAS[t] && col[COLUMNAS[t]] == null) col[COLUMNAS[t]] = j;
  });
  const faltan = Object.keys(OBLIGATORIAS).filter((k) => col[k] == null).map((k) => OBLIGATORIAS[k]);
  if (faltan.length) return { error: 'le faltan columnas (' + faltan.join(', ') + ')' };
  if (fechas.size > 1) return { error: 'el encabezado tiene dos fechas distintas (' + [...fechas].map(ddmmaaTxt).join(' y ') + ')' };
  const [ddmmaa] = [...fechas];
  const fecha = '20' + ddmmaa.slice(4, 6) + '-' + ddmmaa.slice(2, 4) + '-' + ddmmaa.slice(0, 2);
  if (!fechaValida(fecha)) return { error: 'la fecha del encabezado no existe (' + ddmmaaTxt(ddmmaa) + ')' };
  const out = [];
  let descartadas = 0;
  for (let i = h + 1; i < filas.length; i++) {
    const r = filas[i] || [];
    if (!r.some((c) => textoMcba(c) !== '')) continue;
    const de = (k) => (col[k] == null ? '' : r[col[k]]);
    const f = {
      fila: i + 1,
      especie: textoMcba(de('especie')),
      variedad: textoMcba(de('variedad')),
      procedencia: textoMcba(de('procedencia')),
      envase: textoMcba(de('envase')),
      kg: numeroMcba(de('kg')),
      calidad: textoMcba(de('calidad')),
      tamano: textoMcba(de('tamano')),
      grado: textoMcba(de('grado')),
    };
    for (const k of PRECIOS) f[k] = numeroMcba(de(k));
    f.promedio = /^PROM\.?ESP\.?$/i.test(f.variedad.replace(/\s+/g, '')) ? 1 : 0;
    if (!f.especie || PRECIOS.every((k) => f[k] == null)) { descartadas++; continue; }
    out.push(f);
  }
  return { fecha, filas: out, descartadas };
}

// Un texto de la planilla: «¥» y «¤» son la Ñ y la ñ del programa de DOS leídas como latin-1
// (si la planilla pasó por otro lector); sin controles ni espacios de más.
export function textoMcba(v) {
  if (v == null || v === false) return '';
  return String(v).replace(/¥/g, 'Ñ').replace(/¤/g, 'ñ')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Un precio o los kilos: un número mayor que cero, o null («sin dato»). Acepta también texto
// («2.333,33», «2333.33»).
export function numeroMcba(v) {
  let n;
  if (typeof v === 'number') n = v;
  else {
    const s = String(v ?? '').replace(/[\s$]/g, '');
    if (!s) return null;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s)) n = Number(s.replace(/\./g, '').replace(',', '.'));
    else n = Number(s.replace(/,/g, ''));
  }
  return Number.isFinite(n) && n > 0 ? n : null;
}

// ── FECHAS Y TEXTOS ─────────────────────────────────────────────────────────────────
function fechaValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
function sumarDias(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function diaSemana(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
function finDeMes(k) {
  return new Date(Date.UTC(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0)).toISOString().slice(0, 10);
}
function clavesMes(desde, hasta) {
  const out = [];
  let y = Number(desde.slice(0, 4)), m = Number(desde.slice(5, 7));
  const yh = Number(hasta.slice(0, 4)), mh = Number(hasta.slice(5, 7));
  while (y < yh || (y === yh && m <= mh)) {
    out.push(y + '-' + String(m).padStart(2, '0'));
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
const claveMesDe = (l) => l.anio + '-' + String(l.mes).padStart(2, '0');
const siguienteMes = (k) => clavesMes(sumarDias(finDeMes(k), 1), sumarDias(finDeMes(k), 1))[0];
const mesTxt = (k) => MESES[Number(k.slice(5, 7)) - 1] + ' ' + k.slice(0, 4);
const fmtDia = (f) => f.slice(8, 10) + '/' + f.slice(5, 7) + '/' + f.slice(0, 4);
const ddmmaaTxt = (s) => s.slice(0, 2) + '/' + s.slice(2, 4) + '/20' + s.slice(4, 6);
const maxTxt = (...xs) => xs.reduce((a, b) => (a > b ? a : b));
const minTxt = (...xs) => xs.reduce((a, b) => (a < b ? a : b));
const lista = (xs) => (xs.length <= 1 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ' y ' + xs[xs.length - 1]);
const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
const segundos = (ms) => (ms >= 1000 ? Math.round(ms / 1000) + ' segundos' : ms + ' milésimas de segundo');

function hoyEnBuenosAires() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

// «enero a marzo 2026», «noviembre 2025 a febrero 2026», «mayo 2026».
function rangosDeMeses(claves) {
  const grupos = [];
  for (const k of claves) {
    const g = grupos[grupos.length - 1];
    if (g && siguienteMes(g.hasta) === k) g.hasta = k;
    else grupos.push({ desde: k, hasta: k });
  }
  return grupos.map(({ desde, hasta }) => (desde === hasta ? mesTxt(desde)
    : desde.slice(0, 4) === hasta.slice(0, 4) ? MESES[Number(desde.slice(5, 7)) - 1] + ' a ' + mesTxt(hasta)
      : mesTxt(desde) + ' a ' + mesTxt(hasta)));
}

function avisoDiasSinPlanilla(mes, dias, otros) {
  const n = (d) => String(Number(d.slice(8, 10)));
  let t;
  if (dias.length === 1) t = 'No hay planilla del Mercado Central del ' + n(dias[0]) + ' de ' + mesTxt(mes) + ' (un día hábil: feriado o día que no publicó).';
  else if (dias.length <= 10) t = 'No hay planilla del Mercado Central de ' + dias.length + ' días hábiles de ' + mesTxt(mes) + ': ' + lista(dias.map(n)) + ' (feriados o días que no publicó).';
  else t = 'No hay planilla del Mercado Central de ' + dias.length + ' días hábiles de ' + mesTxt(mes) + ' (del ' + n(dias[0]) + ' al ' + n(dias[dias.length - 1]) + ').';
  const ots = [...new Set(otros || [])];
  if (ots.length) {
    t += ' En el ZIP de ese mes ' + (ots.length === 1 ? 'vino también ' + ots[0] + ', que no se puede abrir acá'
      : 'vinieron también ' + lista(ots) + ', que no se pueden abrir acá') + ': puede que estén ahí.';
  }
  return t;
}

function avisoRotas(rotas, mes) {
  if (rotas.length === 1) return 'No se pudo leer la planilla ' + rotas[0].nombre + ' del ZIP de ' + mesTxt(mes) + ': ' + rotas[0].motivo + '.';
  const nombres = rotas.length <= 4 ? lista(rotas.map((r) => r.nombre))
    : rotas.slice(0, 3).map((r) => r.nombre).join(', ') + ' y ' + (rotas.length - 3) + ' más';
  return 'No se pudieron leer ' + rotas.length + ' planillas del ZIP de ' + mesTxt(mes) + ' (' + nombres + '). La primera: ' + rotas[0].motivo + '.';
}

// Mayúsculas, sin acentos y con la Ñ intacta (la misma regla que sgNorm en el panel): se sacan
// las marcas combinadas U+0300…U+036F MENOS la U+0303, que es la tilde de la Ñ.
function normal(s) {
  return textoMcba(s).toUpperCase().normalize('NFD').replace(/[\u0300-\u0302\u0304-\u036f]/g, '').normalize('NFC');
}
