import "dotenv/config";
import express from "express";
import path    from "path";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";
import sesionFirmada, { cookieSecret } from "./servicios/auth_sesion.js";
import { routearMensaje } from "./agentes/router.js";
import panelRouter        from "./rutas/panel.js";
import nuevosRouter       from "./rutas/nuevos.js";
import cobranzaRouter     from "./rutas/cobranza.js";
import ofertaRouter       from "./rutas/oferta.js";
import cotizacionRouter   from "./rutas/cotizacion.js";
import crmRouter          from "./rutas/crm.js";
import buscarRouter       from "./rutas/buscar.js";
import abastoRouter       from "./rutas/abasto.js";
import authRouter, { bloquearSiSoloLectura } from "./rutas/auth.js";
import { exigirNivel } from "./servicios/permisos.js";
import portonApi from "./servicios/porton_api.js";
import estaticosPublicos from "./servicios/estaticos_publicos.js";
import produccionRouter   from "./rutas/produccion.js";
import scoutRouter        from "./rutas/scout.js";
import cuentasRouter      from "./rutas/cuentas.js";
import climaRouter        from "./rutas/clima.js";
import ifcoRouter         from "./rutas/ifco.js";
import proveedoresRouter  from "./rutas/proveedores.js";
import pagosRouter        from "./rutas/pagos.js";
import liquidacionesRouter from "./rutas/liquidaciones.js";
import bancosRouter        from "./rutas/bancos.js";
import ordenesRouter       from "./rutas/ordenes.js";
import orgRouter           from "./rutas/org.js";
import sidebarRouter       from "./rutas/sidebar.js";
import mejorasRouter      from "./rutas/mejoras.js";
import ventasRouter        from "./rutas/ventas.js";
import sgRouter            from "./rutas/sg.js";
import sgContableRouter    from "./rutas/sg_contable.js";
import sgVentasRouter       from "./rutas/sg_ventas.js";
import sgTesoreriaRouter    from "./rutas/sg_tesoreria.js";
import sgContactosRouter   from "./rutas/sg_contactos.js";
import iaUsoRouter        from "./rutas/ia_uso.js";
import galponRouter       from "./rutas/galpon.js";
import adminRouter         from "./rutas/admin.js";
import planificacionRouter from "./rutas/planificacion.js";
import spRouter            from "./rutas/sp.js";
import fpRouter            from "./rutas/fp.js";
import btRouter            from "./rutas/bt.js";
import { programarProcesoCola as spProgramarCola } from "./servicios/sp_outbox.js";
import { guardarSnapshotCRM } from "./servicios/db.js";
import { syncSheets } from "./servicios/sheets.js";
import informesRouter      from "./rutas/informes.js";
import shareRouter         from "./rutas/share.js";
import plAbastoRouter      from "./rutas/pl_abasto.js";
import sgPreciosRouter     from "./rutas/sg_precios.js";
import sgPreciosAnalisisRouter from "./rutas/sg_precios_analisis.js";   // V1165: las herramientas de análisis
import { activarHoraArgentina } from "./servicios/zona_horaria.js";
import { dbPath as rutaDb } from "./servicios/db.js";

// HORA DE ARGENTINA (V1164). Va PRIMERO en el cuerpo: después de que todos los
// módulos crearon sus tablas (lo escrito hasta acá es UTC y la migración lo corre
// entero) y antes de atender pedidos o programar tareas. Ver servicios/zona_horaria.js.
activarHoraArgentina(db, { dirBackup: path.dirname(rutaDb) });

// Scheduler: snapshot CRM + sync sheets a medianoche
function programarSnapshotCRM() {
  const ahora = new Date();
  const medianoche = new Date(ahora);
  medianoche.setHours(24, 0, 0, 0);
  const msHastaMedianoche = medianoche - ahora;
  console.log(`[CRM] Snapshot programado en ${Math.round(msHastaMedianoche/1000/60)} minutos`);
  setTimeout(function() {
    guardarSnapshotCRM();
    syncSheets();
    setInterval(function() {
      guardarSnapshotCRM();
      syncSheets();
    }, 24 * 60 * 60 * 1000);
  }, msHastaMedianoche);
}

// Sync inicial al arrancar si no hay datos
import db from "./servicios/db.js";
setTimeout(function() {
  try {
    const n = db.prepare("SELECT COUNT(*) as n FROM sheet_compras").get();
    if (!n || n.n === 0) {
      console.log('[Sheets] Sin datos locales, iniciando sync inicial...');
      syncSheets().catch(e => console.error('[Sheets] Error sync inicial:', e.message));
    }
  } catch(e) {}
}, 8000);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: false, limit: '20mb' }));
// cookieParser CON secreto: habilita req.signedCookies, que es lo que hace
// verificable la identidad (ver src/servicios/auth_sesion.js).
app.use(cookieParser(cookieSecret()));

// Archivos estaticos
// El filtro va ANTES del express.static: sin él, /static servía la carpeta
// entera del servidor —servicios/, rutas/, index.js, panel.html— a cualquiera
// sin sesión. El por qué de cada regla está en el servicio.
app.use("/static", estaticosPublicos);
// ── EL DEPLOY NUEVO SE TIENE QUE VER ──────────────────────────────────────
// sidebar-v2.js lleva el número de versión, que existe justo para saber si lo
// que estás mirando ya es el cambio que se mergeó. Pero el navegador se guardaba
// el archivo y seguía mostrando el número viejo: el cartel que vino a evitar el
// "no funciona" que en realidad era un Ctrl+F5 lo estaba causando.
//
// no-cache NO quiere decir "no lo guardes": quiere decir "preguntá antes de
// usarlo". Con el ETag que express.static ya manda, la respuesta normal es un
// 304 sin cuerpo — cuesta lo mismo que antes y nunca sirve una versión vieja.
app.use("/static", express.static(path.join(__dirname, "."), {
  setHeaders: (res, ruta) => {
    if (/\.(js|css|html)$/i.test(ruta)) res.setHeader("Cache-Control", "no-cache");
  },
}));
app.use("/data/uploads", express.static(path.join(__dirname, "../data/uploads")));
app.use("/data/conformados", express.static(path.join(__dirname, "../data/conformados")));
app.use("/data/fichas",      express.static(path.join(__dirname, "../data/fichas")));
app.use("/data/remitos_pa", express.static(path.join(__dirname, "../data/remitos_pa")));
app.use("/data/ifco",       express.static(path.join(__dirname, "../data/ifco")));
app.use("/data/sg",         express.static(path.join(__dirname, "../data/sg"))); // fotos informe de calidad SG (patrón IFCO)

// Identidad verificada. Relee el usuario de la base a partir de la cookie FIRMADA
// (lnb_auth) y reescribe req.cookies.lnb_user con los datos reales; si no hay firma
// válida, descarta esa cookie para que nadie autorice con una cookie editada a mano.
// Va acá: después de los estáticos (para no consultar la base por cada archivo) y
// ANTES del guard de solo-lectura, del guard de /panel y de todos los routers, que
// son los que leen req.cookies.lnb_user. Ver src/servicios/auth_sesion.js.
app.use(sesionFirmada);

// ── EL PORTÓN: PARA ENTRAR A /api HAY QUE ESTAR LOGUEADO ──────────────────
// Va acá y no más abajo: DESPUÉS de sesionFirmada, que es quien puebla req.user,
// y ANTES de todos los routers, incluido el de auth. El por qué —y la lista de
// las pocas rutas que por definición llegan sin sesión— está en el servicio.
//
// Antes de esto los dos middlewares de abajo dejaban pasar sin usuario, así que
// se llegaba a unas 130 escrituras sin loguearse.
// ── EL PORTÓN: PARA ENTRAR A /api HAY QUE ESTAR LOGUEADO ──────────────────
// Va acá: DESPUÉS de sesionFirmada, que es quien deja la cookie de identidad ya
// verificada, y ANTES de todos los routers, incluido el de auth.
//
// OJO con de dónde saca la identidad: la primera versión preguntaba por req.user
// y tiró producción abajo, porque sesionFirmada NO lo puebla. El detalle está en
// el servicio. Cualquier cambio acá se prueba montando esta cadena de verdad,
// con las dos cookies que emite el login — no con un req.user puesto a mano.
app.use("/api", portonApi);

// Solo-lectura: bloquea escrituras (POST/PUT/PATCH/DELETE) para usuarios con
// solo_lectura=1 que no son admin. Debe ir antes de cualquier router /api.
app.use("/api", bloquearSiSoloLectura);
// Y después, el nivel por menú: distingue POR MÓDULO y separa borrar de editar,
// que es lo que el flag global de solo_lectura no puede hacer.
app.use("/api", exigirNivel);

// Auth
app.use("/api/auth", authRouter);

// Panel web — protegido: si no hay cookie redirige a login
app.get("/panel", (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) {
    // Se preserva el destino: los avisos por mail linkean a /panel?sp=123, y sin
    // esto el login te dejaba en la pantalla inicial y había que buscar la
    // solicitud a mano, que es exactamente la fricción que el link evita.
    const destino = req.originalUrl && req.originalUrl.startsWith('/panel')
      ? req.originalUrl : '/panel';
    return res.redirect('/login?next=' + encodeURIComponent(destino));
  }
  try {
    const user = JSON.parse(cookie);
    // Usuarios de campo solo pueden ir al Scout
    if (user.rol === 'campo') return res.redirect('/scout');
  } catch(e) {}
  // El panel entero es la aplicación: si el navegador se queda con la copia
  // vieja, el cambio que se acaba de mergear no se ve por más que el servidor lo
  // tenga. Se revalida siempre (304 cuando no cambió).
  res.setHeader("Cache-Control", "no-cache");
  res.sendFile(path.join(__dirname, "panel.html"));
});

// Login page
app.get("/login", (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (cookie) {
    try {
      const user = JSON.parse(cookie);
      // Si viene ?next= a una ruta interna válida, respetarlo
      const next = req.query.next;
      const esNextValido = (n) =>
        typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') &&
        ['/scout', '/panel', '/m'].some(r => n === r || n.startsWith(r + '/') || n.startsWith(r + '?') || n.startsWith(r + '#'));
      if (user.rol === 'campo') return res.redirect('/scout');
      if (esNextValido(next))   return res.redirect(next);
      return res.redirect('/panel');
    } catch(e) {}
  }
  res.sendFile(path.join(__dirname, "login.html"));
});

// Webhook WhatsApp (Twilio)
app.post("/webhook", async (req, res) => {
  const telefono = req.body.From?.replace("whatsapp:", "") || req.body.telefono;
  const mensaje  = req.body.Body || req.body.mensaje;

  if (!telefono || !mensaje) {
    return res.set("Content-Type","text/xml").send("<Response></Response>");
  }

  console.log(`[${new Date().toLocaleTimeString()}] ${telefono}: ${mensaje}`);

  try {
    const respuesta = await routearMensaje(telefono, mensaje);

    if (!respuesta) {
      return res.set("Content-Type","text/xml").send("<Response></Response>");
    }

    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>
    <Body>${respuesta.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}</Body>
  </Message>
</Response>`;

    res.set("Content-Type","text/xml").send(twiml);

  } catch (error) {
    console.error("Error en webhook:", error);
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>
    <Body>Disculpa, hubo un problema tecnico. Intenta de nuevo en un momento.</Body>
  </Message>
</Response>`;
    res.set("Content-Type","text/xml").send(twiml);
  }
});

// APIs
app.use("/api/informes", informesRouter);
app.use("/api/share", shareRouter);
// P&L Abasto (V1052): el estado de resultados armado con el libro diario del otro sistema.
app.use("/api/pl-abasto", plAbastoRouter);
app.use("/api", panelRouter);
app.use("/api", nuevosRouter);
app.use("/api", cobranzaRouter);
app.use("/api", ofertaRouter);
app.use("/api", cotizacionRouter);
app.use("/api", crmRouter);
app.use("/api", buscarRouter);
app.use("/api/abasto", abastoRouter);
app.use("/api/ifco",   ifcoRouter);
app.use("/api/org",    orgRouter);
app.use("/api",         sidebarRouter);
app.use("/api/pa/cuentas",      cuentasRouter);
app.use("/api/pa/proveedores",  proveedoresRouter);
app.use("/api/pa/pagos",        pagosRouter);
app.use("/api/liquidaciones",   liquidacionesRouter);
app.use("/api/fin",             bancosRouter);
app.use("/api/fin/ordenes",     ordenesRouter);
app.use("/api/ven",            ventasRouter);
app.use("/api/pa/clima",        climaRouter);
app.use("/api/pa",     produccionRouter);
app.use("/api/pa/scout", scoutRouter);
// Copias SG de Contable/Ventas/Tesorería (tablas sg_* físicamente separadas).
// Van ANTES del sgRouter genérico para que /api/sg/contable|ventas|tesoreria no
// caigan en el router de Abasto SG (que matchea /api/sg/*).
app.use("/api/sg/contable",  sgContableRouter);
app.use("/api/sg/ventas",    sgVentasRouter);
app.use("/api/sg/tesoreria", sgTesoreriaRouter);
app.use("/api/sg/contactos", sgContactosRouter);
// Comparador de precios entre clientes (V1160): el informe de ventas del otro sistema.
// El análisis va ANTES que el comparador: es una dirección más larga de la misma familia.
app.use("/api/sg/precios/analisis", sgPreciosAnalisisRouter);
app.use("/api/sg/precios",   sgPreciosRouter);
app.use("/api/ia-uso",      iaUsoRouter);
app.use("/api/galpon",      galponRouter);
app.use("/api/sg",     sgRouter);
app.use("/api/admin",  adminRouter);
app.use("/api/pli",    planificacionRouter);   // Planificación Insumos (módulo independiente)
app.use("/api/sp",     spRouter);              // Seguimiento de Órdenes de Pago (circuito de autorización)
app.use("/api/fp",     fpRouter);              // Planificación Financiera SG (flujo de fondos semanal)
// Mejoras: el buzón de "esto habría que arreglarlo", por pantalla. Va SIN prefijo
// declarado en ensure_api_prefijos: proponer lo puede hacer cualquiera, y sobre
// qué pantalla puede proponer lo decide el router mirando sus permisos.
app.use("/api/mejoras", mejorasRouter);
app.use("/api/bt",     btRouter);              // Barceló Transporte — espejo de lectura de Transoft

// Scout — app mobile para campo
app.get("/scout", (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.redirect('/login?next=/scout');
  res.sendFile(path.join(__dirname, "scout.html"));
});

// IFCO Mobile — app mobile para cargar despachos a súper y sellados
app.get("/m/ifco", (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.redirect('/login?next=/m/ifco');
  res.sendFile(path.join(__dirname, "mifco.html"));
});
// Informes comerciales — app mobile para mirar cómo viene el mes
//
// App aparte y no el panel achicado, igual que /m/ifco y /scout: panel.html pesa 3,6 MB y
// por datos móviles es inusable, y su tabla de doce columnas no se lee en un teléfono ni con
// la mejor CSS. Pega contra los MISMOS endpoints de /api/informes, así que las reglas de
// permiso —el nivel que decide quién ve margen— siguen viviendo en el servidor y no hay una
// segunda versión de la verdad que mantener.
app.get("/m/informes", (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.redirect('/login?next=/m/informes');
  res.sendFile(path.join(__dirname, "minf.html"));
});
app.get("/manifest-minf.json", (req, res) => {
  res.sendFile(path.join(__dirname, "manifest-minf.json"));
});
// 📲 Cargar camiones (V1149) — la app del cargador, en la culata del camión. Escanea
// cada pallet al subirlo. Mismo patrón que /m/informes: app aparte, contra los mismos
// endpoints (/api/galpon/camion), y el permiso lo decide el servidor —galpon-camion—
// así que esta ruta sólo pide sesión.
app.get("/m/galpon-camion", (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.redirect('/login?next=/m/galpon-camion');
  res.sendFile(path.join(__dirname, "mgalpon-camion.html"));
});
app.get("/manifest-mgalpon-camion.json", (req, res) => {
  res.sendFile(path.join(__dirname, "manifest-mgalpon-camion.json"));
});

app.get("/m", (req, res) => res.redirect('/m/ifco'));

// PWA assets para IFCO mobile
app.get("/manifest-mifco.json", (req, res) => {
  res.sendFile(path.join(__dirname, "manifest-mifco.json"));
});
app.get("/galpon-sw.js", (req, res) => {
  res.set('Service-Worker-Allowed', '/');
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, "galpon-sw.js"));
});
app.get("/mifco-sw.js", (req, res) => {
  res.set('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, "mifco-sw.js"));
});
app.get("/mifco-icon-192.png",   (req, res) => res.sendFile(path.join(__dirname, "mifco-icon-192.png")));
app.get("/mifco-icon-512.png",   (req, res) => res.sendFile(path.join(__dirname, "mifco-icon-512.png")));
app.get("/mifco-icon-apple.png", (req, res) => res.sendFile(path.join(__dirname, "mifco-icon-apple.png")));
app.get("/mifco-icon-32.png",    (req, res) => res.sendFile(path.join(__dirname, "mifco-icon-32.png")));

// Archivos scout (fotos)
app.use("/data/scout", express.static(path.join(__dirname, "../data/scout")));

// ═════════════════════════════════════════════════════════════════════════
// PWA — Progressive Web App para Scout (instalable en celular)
// ═════════════════════════════════════════════════════════════════════════
app.get("/manifest.json", (req, res) => {
  res.sendFile(path.join(__dirname, "manifest.json"));
});
app.get("/sw.js", (req, res) => {
  res.set('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, "sw.js"));
});
app.get("/icon-192.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-192.png"));
});
app.get("/icon-512.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-512.png"));
});
app.get("/icon-apple.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-apple.png"));
});
app.get("/icon-apple-152.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-apple-152.png"));
});
app.get("/icon-apple-167.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-apple-167.png"));
});
app.get("/icon-apple-120.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-apple-120.png"));
});
app.get("/icon-32.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-32.png"));
});
app.get("/favicon.ico", (req, res) => {
  res.sendFile(path.join(__dirname, "icon-32.png"));
});

// Health check
app.get("/", (req, res) => res.json({ status:"ok", version:"3.0", panel:"/panel" }));

// ── TEST: Consulta CUIT AFIP ──────────────────────────────────────────────────
app.get("/api/test-cuit/:cuit", async (req, res) => {
  const cuit = req.params.cuit.replace(/[-\s]/g, '');
  try {
    const response = await fetch(`https://soa.afip.gob.ar/sr-padron/v2/persona/${cuit}`, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return res.json({ ok: false, status: response.status, msg: 'AFIP no responde o CUIT inválido' });
    const data = await response.json();
    res.json({ ok: true, data });
  } catch(e) {
    res.json({ ok: false, error: e.message, msg: 'No se pudo conectar con AFIP' });
  }
});

const PORT = process.env.PORT || 3000;
const server = app.listen(PORT, () => {
  console.log(`\n Servidor en http://localhost:${PORT}`);
  console.log(`   Panel:   http://localhost:${PORT}/panel`);
  console.log(`   Webhook: POST http://localhost:${PORT}/webhook\n`);
  programarSnapshotCRM();
  // Reintento de los avisos del circuito de pagos que quedaron pendientes (por
  // ejemplo si Brevo estaba caído cuando se encolaron).
  spProgramarCola(10);
});

// ── GRACEFUL SHUTDOWN ─────────────────────────────────────────────────────
// Railway manda SIGTERM al redeployar. Si el proceso muere sin cerrar la DB
// se corrompe el WAL y se pierden transacciones recientes. Este handler:
//   1. Deja de aceptar conexiones nuevas.
//   2. Hace checkpoint del WAL (vuelca todo al .db principal).
//   3. Cierra la DB limpio.
//   4. Sale del proceso.
let shuttingDown = false;
function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[${signal}] Cerrando servidor...`);

  // Timeout de seguridad: si algo se cuelga, forzar salida a los 10s
  const forceExit = setTimeout(() => {
    console.error('[SHUTDOWN] Timeout — forzando salida');
    process.exit(1);
  }, 10000);

  server.close(() => {
    console.log('[SHUTDOWN] Conexiones HTTP cerradas');
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
      console.log('[SHUTDOWN] WAL checkpoint OK');
    } catch(e) { console.error('[SHUTDOWN] Error en checkpoint:', e.message); }
    try {
      db.close();
      console.log('[SHUTDOWN] DB cerrada OK');
    } catch(e) { console.error('[SHUTDOWN] Error cerrando DB:', e.message); }
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT',  () => gracefulShutdown('SIGINT'));
