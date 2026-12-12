// src/rutas/auth.js
import express from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { getDb } from '../servicios/db.js';
import { enviarMail } from '../servicios/mail.js';
// Cookie de identidad firmada. El por qué está en src/servicios/auth_sesion.js.
import { AUTH_COOKIE, authCookieOpts } from '../servicios/auth_sesion.js';
import { seccionesDe, sociedadesConNombreDe, sociedadesDe, guardarPermisos, permisosDe } from '../servicios/permisos.js';

// El mail de una persona es UNO SOLO. Si se corrige acá, vuelve a su ficha: sin
// esto se arregla de un lado y al rato alguien lo "arregla" del otro, y las dos
// pantallas vuelven a decir cosas distintas.
import { sincronizarMailAPersona } from '../servicios/mail_persona.js';

const router = express.Router();
const BCRYPT_ROUNDS = 10;

// ── Migración inline: campos para "depósito asignado" en flujo IFCO mobile ─
// deposito_tipo: 'san_geronimo' | 'proveedor' | NULL (sin asignación, comportamiento default)
// deposito_proveedor_id: FK a proveedores cuando deposito_tipo='proveedor', NULL en otro caso
try { getDb().exec("ALTER TABLE usuarios ADD COLUMN deposito_tipo TEXT"); } catch(e) { /* ya existe */ }
try { getDb().exec("ALTER TABLE usuarios ADD COLUMN deposito_proveedor_id INTEGER"); } catch(e) { /* ya existe */ }

// Flag de "solo lectura": usuarios con esta marca pueden ver todo pero no editar/crear/borrar.
// NO afecta a admins (que siempre pueden hacer todo, ignoran el flag).
// Default 0 (false) para no romper usuarios existentes.
try { getDb().exec("ALTER TABLE usuarios ADD COLUMN solo_lectura INTEGER DEFAULT 0"); } catch(e) { /* ya existe */ }

// ── Tabla password_reset_tokens (recuperación de contraseña por mail) ──────
// Tokens de un solo uso, expiran en 1 hora.
// Se purgan automáticamente los vencidos al crear uno nuevo.
try {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token       TEXT PRIMARY KEY,
      usuario_id  INTEGER NOT NULL,
      creado_en   TEXT DEFAULT (datetime('now')),
      expira_en   TEXT NOT NULL,
      usado_en    TEXT,
      ip          TEXT,
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
    )
  `);
  getDb().exec("CREATE INDEX IF NOT EXISTS idx_prt_usuario ON password_reset_tokens(usuario_id)");
} catch(e) { console.error('[AUTH] Error creando tabla password_reset_tokens:', e.message); }

// URL base del panel (para los links del mail de recuperación)
const PANEL_BASE_URL = process.env.PANEL_BASE_URL || 'https://agente-lnbonita1-production.up.railway.app';

// ─── DURACIÓN DE SESIÓN SEGÚN DISPOSITIVO ─────────────────────────────────
// Móviles: cookie de 30 días (queremos que la app del celular quede siempre abierta)
// Desktop: cookie de 1 día (al día siguiente requiere reloguearse)
// La detección es por User-Agent. No es 100% confiable pero alcanza para 99% de los casos.
const COOKIE_MAX_AGE_MOBILE  = 30 * 24 * 60 * 60 * 1000; // 30 días en ms
const COOKIE_MAX_AGE_DESKTOP =  1 * 24 * 60 * 60 * 1000; //  1 día en ms

function esMovil(req) {
  const ua = String(req?.headers?.['user-agent'] || '').toLowerCase();
  // Match conservador: tablets caen como mobile, modo escritorio fuerza desktop
  return /android|iphone|ipad|ipod|iemobile|blackberry|opera mini|mobile/i.test(ua);
}

function cookieOpts(req) {
  return {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: esMovil(req) ? COOKIE_MAX_AGE_MOBILE : COOKIE_MAX_AGE_DESKTOP
  };
}

// Emite las DOS cookies de sesión:
//   lnb_user — JSON sin firmar, legible por JS (scout.html:1498 la lee). Solo
//              presentación: el backend no le cree nada.
//   lnb_auth — solo el id, FIRMADA y httpOnly. Es la identidad verificable.
// Un middleware global relee el usuario de la base a partir de lnb_auth y
// sobrescribe lnb_user con los datos reales (src/servicios/auth_sesion.js).
function emitirSesion(req, res, userData) {
  const maxAge = esMovil(req) ? COOKIE_MAX_AGE_MOBILE : COOKIE_MAX_AGE_DESKTOP;
  res.cookie('lnb_user', JSON.stringify(userData), cookieOpts(req));
  res.cookie(AUTH_COOKIE, String(userData.id), authCookieOpts(maxAge));
}

// Cerrar sesión: hay que borrar las DOS. Si quedara lnb_auth, el middleware
// reconstruiría la sesión desde la base y el logout no tendría efecto.
function limpiarSesion(res) {
  res.clearCookie('lnb_user', { path: '/' });
  res.clearCookie(AUTH_COOKIE, { path: '/' });
}

const parseSecciones = (s) => { try { return JSON.parse(s || '["*"]'); } catch(e) { return ['*']; } };
const parseDepositos = (s) => { try { return JSON.parse(s || '["MCBA","FINCA","SAN PEDRO"]'); } catch(e) { return ['MCBA','FINCA','SAN PEDRO']; } };

// ─── FASE 2.B: helpers de auto-generación de username ──────────────────────
// Convención: inicial(nombre) + apellido, minúsculas, sin tildes ni espacios
// Ejemplo: "Andres Barceló" → "abarcelo"
//          "María José González" → "mgonzalez"
//          Colisión: se agrega número (mlopez, mlopez2, mlopez3, ...)
function quitarTildes(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function generarUsername(nombreCompleto, db) {
  // El campo `nombre` en LNB suele ser "Nombre Apellido" todo junto.
  // Split por espacio: primera palabra = nombre, resto = apellido.
  const partes = (nombreCompleto || '').trim().split(/\s+/);
  let nombre = partes[0] || '';
  let apellido = partes.slice(1).join('') || partes[0] || 'usuario';
  const inicial = quitarTildes(nombre).toLowerCase().replace(/[^a-z0-9]/g, '')[0] || 'x';
  const ape = quitarTildes(apellido).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
  let base = (inicial + ape) || 'usuario';
  // Buscar el primero disponible
  let candidate = base;
  let n = 2;
  while (db.prepare("SELECT 1 FROM usuarios WHERE LOWER(username) = ?").get(candidate)) {
    candidate = base + n;
    n++;
    if (n > 999) { candidate = base + Date.now(); break; } // safety
  }
  return candidate;
}

// Sanea un username escrito a mano: minúsculas, sin tildes, solo a-z0-9
function sanearUsername(s) {
  return quitarTildes(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30);
}

// ─── FASE 2.C: política de password ────────────────────────────────────────
// Política: mínimo 8 chars + letra + número + no obvio + no igual al username
const PASSWORDS_BLOQUEADOS = new Set([
  '12345678','password','password1','passw0rd','contraseña','contrasena',
  'qwerty','qwerty12','qwerty123','asdf1234','abcd1234','abc12345',
  'lnbonita','lnbonita1','lnbonita2026','barcelo','barcelo123',
  'admin','admin123','admin1234','administrador','usuario','usuario1',
  '11111111','00000000','12341234','passwd','iloveyou'
]);

function validatePassword(password, username) {
  if (typeof password !== 'string' || password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres';
  }
  if (!/[a-zA-Z]/.test(password)) {
    return 'La contraseña debe contener al menos una letra';
  }
  if (!/[0-9]/.test(password)) {
    return 'La contraseña debe contener al menos un número';
  }
  const lower = password.toLowerCase();
  if (PASSWORDS_BLOQUEADOS.has(lower)) {
    return 'Esa contraseña es demasiado común, elegí otra';
  }
  if (username && lower === username.toLowerCase()) {
    return 'La contraseña no puede ser igual al usuario';
  }
  return null; // OK
}

// Auto-generar usernames para usuarios que todavía no tienen
// Corre 1 vez al cargar el módulo. Idempotente.
(function generarUsernamesIniciales() {
  try {
    const db = getDb();
    const sinUsername = db.prepare("SELECT id, nombre FROM usuarios WHERE username IS NULL OR username = ''").all();
    if (sinUsername.length === 0) return;
    const updateStmt = db.prepare("UPDATE usuarios SET username = ? WHERE id = ?");
    for (const u of sinUsername) {
      const username = generarUsername(u.nombre, db);
      updateStmt.run(username, u.id);
    }
    console.log(`[AUTH] Fase 2.B: ${sinUsername.length} usernames auto-generados`);
  } catch(e) { console.error('[AUTH] Error generando usernames iniciales:', e.message); }
})();

// Login por email+password, username+password, o nombre+password
// El campo del body sigue siendo `email` por compatibilidad con el frontend actual,
// pero el backend prueba 3 caminos: email exacto → username → nombre exacto.
// Solo acepta `password`. Los usuarios viejos con solo PIN deben pedirle al admin
// que les asigne una password inicial.
router.post('/login', async (req, res) => {
  const { email, password, next } = req.body;
  if (!password) return res.status(400).json({ ok: false, error: 'Ingresá tu contraseña' });
  const db = getDb();
  try {
    let user = null;
    const identifier = (email || '').trim();
    if (identifier) {
      const ilower = identifier.toLowerCase();
      // 1. Intentar por email
      user = db.prepare('SELECT * FROM usuarios WHERE email = ? AND activo = 1').get(ilower);
      // 2. Intentar por username (case-insensitive)
      if (!user) {
        user = db.prepare('SELECT * FROM usuarios WHERE LOWER(username) = ? AND activo = 1').get(ilower);
      }
      // 3. Intentar por nombre exacto (transición, usuarios de campo sin email)
      if (!user) {
        user = db.prepare('SELECT * FROM usuarios WHERE nombre = ? AND activo = 1').get(identifier);
      }
    }
    if (!user) return res.status(401).json({ ok: false, error: 'Usuario o contraseña incorrectos' });

    // Si el usuario todavía no tiene password configurada (legacy con solo PIN),
    // no puede entrar. Tiene que pedirle al admin que le asigne una password inicial.
    if (!user.password_hash) {
      return res.status(401).json({
        ok: false,
        error: 'Tu cuenta todavía no tiene contraseña configurada. Pedile a tu administrador que te asigne una.'
      });
    }
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ ok: false, error: 'Usuario o contraseña incorrectos' });

    // Registrar último acceso (credencial verificada OK). Best-effort: si falla NO bloquea
    // el login. Guarda solo el último (se pisa en cada acceso); no es historial.
    try { db.prepare("UPDATE usuarios SET ultimo_acceso = datetime('now','localtime') WHERE id = ?").run(user.id); } catch (_) {}

    // FASE 2.C: si el admin le asignó password inicial con debe_cambiar_password=1,
    // forzar el cambio antes de entrar al panel.
    if (user.debe_cambiar_password) {
      return res.json({
        ok: true,
        requiere_setear_password: true,
        user_id: user.id,
        username: user.username || null,
        nombre: user.nombre
      });
    }

    const userData = {
      id: user.id, nombre: user.nombre, email: user.email, rol: user.rol,
      username: user.username || null,
      depositos: parseDepositos(user.depositos),
      secciones: parseSecciones(user.secciones),
      deposito_tipo: user.deposito_tipo || null,
      deposito_proveedor_id: user.deposito_proveedor_id || null,
      solo_lectura: !!user.solo_lectura
    };
    emitirSesion(req, res, userData);

    // Whitelist de rutas internas válidas para el parámetro ?next=
    // Se aceptan rutas que empiecen con /scout, /panel o /m (mobile IFCO)
    const RUTAS_VALIDAS = ['/scout', '/panel', '/m'];
    const esNextValido = (n) => {
      if (!n || typeof n !== 'string') return false;
      if (!n.startsWith('/') || n.startsWith('//')) return false;  // evita redirects externos
      return RUTAS_VALIDAS.some(r => n === r || n.startsWith(r + '/') || n.startsWith(r + '?') || n.startsWith(r + '#'));
    };

    // Determinar destino: ?next= si es válido, si no default por rol.
    // El rol "campo" SIEMPRE va a /scout (no puede entrar al panel).
    let redirectTo;
    if (userData.rol === 'campo') {
      redirectTo = '/scout';
    } else if (esNextValido(next)) {
      redirectTo = next;
    } else {
      redirectTo = '/panel';
    }

    res.json({ ok: true, user: userData, redirect_to: redirectTo });
  } catch(e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.post('/logout', (req, res) => {
  limpiarSesion(res);
  res.json({ ok: true });
});

// ─── FASE 2.C: setear contraseña en primer login ───────────────────────────
// El cliente llega acá cuando el admin le asignó una password inicial
// con debe_cambiar_password = 1. Re-verifica la password actual, valida la nueva
// contra la política, la hashea con bcrypt, marca migrado_a_v2 = 1,
// debe_cambiar_password = 0 y setea la cookie.
router.post('/setear-password', async (req, res) => {
  const { user_id, password_actual, password, next } = req.body || {};
  if (!user_id || !password) {
    return res.status(400).json({ ok: false, error: 'Faltan datos' });
  }
  if (!password_actual) {
    return res.status(400).json({ ok: false, error: 'Confirmá tu contraseña actual' });
  }
  const db = getDb();
  try {
    const user = db.prepare('SELECT * FROM usuarios WHERE id = ? AND activo = 1').get(parseInt(user_id));
    if (!user) return res.status(401).json({ ok: false, error: 'Usuario no encontrado' });

    // Verificar password actual
    if (!user.password_hash) return res.status(401).json({ ok: false, error: 'Sin contraseña actual configurada' });
    const ok = await bcrypt.compare(password_actual, user.password_hash);
    if (!ok) return res.status(401).json({ ok: false, error: 'Contraseña actual incorrecta' });

    // Validar política
    const error = validatePassword(password, user.username);
    if (error) return res.status(400).json({ ok: false, error });
    // No permitir reusar la misma contraseña
    if (password_actual === password) {
      return res.status(400).json({ ok: false, error: 'La nueva contraseña debe ser distinta a la actual' });
    }
    // Hashear y guardar
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    db.prepare("UPDATE usuarios SET password_hash = ?, migrado_a_v2 = 1, debe_cambiar_password = 0 WHERE id = ?")
      .run(hash, user.id);
    console.log(`[AUTH] Usuario ${user.username || user.email} migró a v2`);

    // Setear cookie (login completo)
    const userData = {
      id: user.id, nombre: user.nombre, email: user.email, rol: user.rol,
      username: user.username || null,
      depositos: parseDepositos(user.depositos),
      secciones: parseSecciones(user.secciones),
      deposito_tipo: user.deposito_tipo || null,
      deposito_proveedor_id: user.deposito_proveedor_id || null,
      solo_lectura: !!user.solo_lectura
    };
    emitirSesion(req, res, userData);

    // Mismo manejo de redirect que el login
    const RUTAS_VALIDAS = ['/scout', '/panel', '/m'];
    const esNextValido = (n) => {
      if (!n || typeof n !== 'string') return false;
      if (!n.startsWith('/') || n.startsWith('//')) return false;
      return RUTAS_VALIDAS.some(r => n === r || n.startsWith(r + '/') || n.startsWith(r + '?') || n.startsWith(r + '#'));
    };
    let redirectTo;
    if (userData.rol === 'campo') redirectTo = '/scout';
    else if (esNextValido(next)) redirectTo = next;
    else redirectTo = '/panel';

    res.json({ ok: true, user: userData, redirect_to: redirectTo });
  } catch(e) {
    console.error('[AUTH] Error en setear-password:', e.message);
    res.status(500).json({ ok: false, error: 'Error al guardar la contraseña' });
  }
});

router.get('/me', (req, res) => {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.status(401).json({ ok: false, error: 'No autenticado' });
  try {
    const user = JSON.parse(cookie);
    const db = getDb();
    const u = db.prepare('SELECT activo, deposito_tipo, deposito_proveedor_id, username, solo_lectura FROM usuarios WHERE id=?').get(user.id);
    if (!u || !u.activo) { limpiarSesion(res); return res.status(401).json({ ok: false, error: 'Sesión expirada' }); }
    // Refrescar campos que pueden cambiar desde admin sin re-loguear
    user.deposito_tipo = u.deposito_tipo || null;
    user.deposito_proveedor_id = u.deposito_proveedor_id || null;
    user.username = u.username || null;
    // Flag solo_lectura: leído fresco de la DB en cada /me para que el cambio
    // desde admin tenga efecto inmediato (sin necesidad de re-login del visor).
    user.solo_lectura = !!u.solo_lectura;
    // Si es depósito de un proveedor, traer el nombre para mostrar en UI
    if (user.deposito_tipo === 'proveedor' && user.deposito_proveedor_id) {
      const p = db.prepare('SELECT nombre FROM proveedores WHERE id=?').get(user.deposito_proveedor_id);
      user.deposito_proveedor_nombre = p ? p.nombre : null;
    }
    // Acá vivía un `user.secciones = ['*']` marcado como TEMPORAL que le daba acceso
    // total a cualquiera que iniciara sesión. Ya no: las secciones se leen frescas
    // de la base, igual que solo_lectura, para que un cambio desde el panel tenga
    // efecto sin obligar a nadie a volver a entrar.
    user.secciones = seccionesDe(user);
    // Las empresas del usuario. El selector del panel se arma con ESTO y no con la
    // lista completa: si alguien no ve la empresa en el selector, no la pide, y si
    // igual la pidiera el servidor la rechaza (ver servicios/permisos.js).
    user.sociedades = sociedadesConNombreDe(user);
    // EL NIVEL POR MÓDULO, para que la pantalla no ofrezca lo que el servidor va
    // a rechazar. El botón Anular sólo se muestra a quien tiene nivel "anular"
    // (o "borrar", que en el orden de niveles pesa lo mismo); el resto ni lo ve.
    // Esto NO reemplaza al control: exigirNivel sigue decidiendo en el servidor.
    // Admin no lleva mapa: para él es siempre el nivel máximo.
    user.niveles = user.rol === 'admin' ? {} : permisosDe(user);
    res.json({ ok: true, user });
  } catch(e) { limpiarSesion(res); res.status(401).json({ ok: false, error: 'Sesión inválida' }); }
});

function requireAuth(req, res, next) {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.status(401).json({ ok: false, error: 'No autenticado' });
  try { req.user = JSON.parse(cookie); next(); }
  catch(e) { res.status(401).json({ ok: false, error: 'Sesión inválida' }); }
}

function soloAdmin(req, res, next) {
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return res.status(401).json({ ok: false, error: 'No autenticado' });
  try {
    const u = JSON.parse(cookie);
    if (u.rol !== 'admin') return res.status(403).json({ ok: false, error: 'Solo administradores' });
    next();
  } catch(e) { res.status(401).json({ ok: false, error: 'Sesión inválida' }); }
}

// ─── Middleware: bloquear acciones de escritura para usuarios "solo_lectura" ───
// Se monta globalmente desde index.js sobre TODAS las rutas /api/*.
// Lógica:
//   - GET / HEAD / OPTIONS → siempre pasa (es lectura)
//   - POST / PUT / PATCH / DELETE → bloqueado SI el usuario tiene solo_lectura=1 Y no es admin
//   - Excepciones (siempre permitidas aunque sea solo_lectura):
//       /api/auth/logout      → tiene que poder salir de su sesión
//       /api/auth/cambiar-pwd → debe poder cambiar su propia contraseña
//
// Importante: NO verificamos cookie acá (la lógica de auth la maneja cada endpoint).
// Si el usuario no está logueado, simplemente lo dejamos pasar y el endpoint
// destino devolverá 401. Si está logueado y tiene solo_lectura=1, lo bloqueamos.
function bloquearSiSoloLectura(req, res, next) {
  const metodo = req.method;
  if (metodo === 'GET' || metodo === 'HEAD' || metodo === 'OPTIONS') return next();
  const cookie = req.cookies?.lnb_user;
  if (!cookie) return next(); // sin cookie → que el endpoint maneje el 401
  let user;
  try { user = JSON.parse(cookie); } catch(e) { return next(); }
  // Admin pasa siempre
  if (user.rol === 'admin') return next();
  // Refrescar el flag desde DB (la cookie es snapshot al login, puede estar vieja)
  try {
    const u = getDb().prepare('SELECT solo_lectura, activo FROM usuarios WHERE id=?').get(user.id);
    if (!u || !u.activo) return next(); // que el endpoint maneje el 401
    if (!u.solo_lectura) return next(); // no es visor → pasa
  } catch(e) { return next(); }
  // Excepciones permitidas (URL relativa al mount /api)
  const url = req.originalUrl || req.url || '';
  if (url.indexOf('/api/auth/logout') === 0) return next();
  if (url.indexOf('/api/auth/cambiar-pwd') === 0) return next();
  if (url.indexOf('/api/auth/me') === 0) return next();
  // PROPONER UNA MEJORA NO ES ESCRIBIR EN EL NEGOCIO: es mandar un mensaje.
  //
  // Pablo, 2/9/2026: el buzón es «para unificar canales de comunicación». Un
  // usuario de sólo lectura es JUSTAMENTE el que se pasa el día mirando
  // pantallas: dejarlo afuera del único canal que hay lo manda de vuelta al
  // WhatsApp, que es lo que se vino a sacar.
  //
  // Sólo el alta: priorizar y marcar resuelto siguen siendo de administradores,
  // y un admin nunca llega hasta acá.
  if (url.indexOf('/api/mejoras') === 0 && metodo === 'POST'
      && !/\/(prioridad|resolver|reabrir)$/.test(url.split('?')[0])) return next();
  // Bloquear
  console.log('[AUTH][solo_lectura] Bloqueando', metodo, url, 'para usuario', user.id);
  return res.status(403).json({
    ok: false,
    error: 'Tu usuario es solo lectura. No podés realizar cambios.',
    solo_lectura: true
  });
}

// Exportar el middleware para que index.js lo monte globalmente
export { bloquearSiSoloLectura };

// ══════════════════════════════════════════════════════════════════════════
// LAS EMPRESAS DE CADA USUARIO
// ══════════════════════════════════════════════════════════════════════════
// El pedido del dueño: cada empresa es autónoma y la información no se mezcla.
// Acá se define quién entra a cada una. Solo un administrador puede tocarlo.
//
// Al desplegar esto nadie pierde acceso: los usuarios que no tenían ninguna
// empresa asignada las reciben todas (ver servicios/db_permisos.js). Restringir es
// después, de a uno, desde esta pantalla.

// ── TODOS LOS USUARIOS CON SUS PERMISOS, DE UN VISTAZO ───────────────────
// Para saber cómo está configurada la gente había que abrir persona por persona.
// Con veinte usuarios eso no se hace: se configura al que se está mirando y del
// resto no se sabe nada. Acá está todo junto, que es lo que permite darse cuenta
// de que a alguien se le quedó todo abierto.
router.get('/usuarios-permisos', requireAuth, soloAdmin, (req, res) => {
  const db = getDb();
  try {
    const usuarios = db.prepare(`
      -- persona_id viaja para que la pantalla de accesos pueda configurar también
      -- el usuario y la clave, no sólo las empresas y los menús: esas cosas se
      -- guardan contra /personas/:id/usuario y sin este dato no hay contra qué.
      SELECT u.id, u.nombre, u.email, u.username, u.rol, u.activo, u.solo_lectura,
             u.persona_id
        FROM usuarios u
       ORDER BY u.activo DESC, u.nombre COLLATE NOCASE
    `).all();

    const socsDe = db.prepare(`
      SELECT s.id, s.nombre FROM usuario_sociedades us
        JOIN sociedades s ON s.id = us.sociedad_id AND s.activa = 1
       WHERE us.usuario_id = ? ORDER BY s.id
    `);
    const cuenta = db.prepare(
      'SELECT nivel, COUNT(*) n FROM usuario_modulos WHERE usuario_id = ? GROUP BY nivel'
    );
    const todasLasSocs = db.prepare('SELECT id, nombre FROM sociedades WHERE activa = 1 ORDER BY id').all();

    const filas = usuarios.map(u => {
      // Un admin entra a todo por su rol: mostrar sus filas de la tabla sería
      // decir algo que no gobierna nada.
      const esAdmin = u.rol === 'admin';
      const socs = esAdmin ? todasLasSocs : socsDe.all(u.id);
      const porNivel = { ver: 0, operar: 0, borrar: 0 };
      let total = 0;
      if (!esAdmin) {
        for (const r of cuenta.all(u.id)) { porNivel[r.nivel] = r.n; total += r.n; }
      }
      return {
        ...u,
        es_admin: esAdmin,
        sociedades: socs,
        menus_total: total,
        menus_por_nivel: porNivel,
        // Sin ningún menú cargado todavía rige el esquema viejo: entra a todo lo
        // de sus empresas. Es el estado que hay que poder detectar de un vistazo.
        sin_configurar: !esAdmin && total === 0,
      };
    });

    res.json({ ok: true, usuarios: filas, sociedades: todasLasSocs });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.get('/usuarios/:id/sociedades', requireAuth, soloAdmin, (req, res) => {
  const db = getDb();
  try {
    const id = parseInt(req.params.id, 10);
    const asignadas = db.prepare(
      'SELECT sociedad_id FROM usuario_sociedades WHERE usuario_id = ?'
    ).all(id).map(r => r.sociedad_id);
    const todas = db.prepare(
      'SELECT id, nombre FROM sociedades WHERE activa = 1 ORDER BY id'
    ).all();
    const u = db.prepare('SELECT rol FROM usuarios WHERE id = ?').get(id);
    res.json({
      ok: true,
      sociedades: todas.map(s => ({ ...s, asignada: asignadas.includes(s.id) })),
      // Un admin las ve todas por su rol, sin importar lo que diga la tabla. Se
      // avisa para que no parezca que la pantalla no guarda lo que se marca.
      es_admin: u?.rol === 'admin',
    });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.put('/usuarios/:id/sociedades', requireAuth, soloAdmin, (req, res) => {
  const db = getDb();
  try {
    const id = parseInt(req.params.id, 10);
    if (!db.prepare('SELECT 1 FROM usuarios WHERE id=?').get(id)) {
      return res.status(404).json({ ok: false, error: 'No existe ese usuario' });
    }
    const pedidas = Array.isArray(req.body?.sociedades) ? req.body.sociedades : null;
    if (!pedidas) return res.status(400).json({ ok: false, error: 'Falta la lista de empresas' });

    // Solo se aceptan empresas que existen y están activas: sin esto, un id
    // inventado quedaría guardado y después nadie entiende qué significa.
    const validas = new Set(db.prepare('SELECT id FROM sociedades WHERE activa = 1').all().map(r => r.id));
    const limpias = [...new Set(pedidas.map(n => parseInt(n, 10)).filter(n => validas.has(n)))];

    // Un administrador no puede quedarse sin empresas: es el único que puede
    // volver a asignarlas, y sin ninguna no entraría ni a arreglarlo.
    const u = db.prepare('SELECT rol FROM usuarios WHERE id=?').get(id);
    if (!limpias.length && u?.rol === 'admin') {
      return res.status(400).json({ ok: false, error: 'Un administrador no puede quedarse sin empresas' });
    }

    db.transaction(() => {
      db.prepare('DELETE FROM usuario_sociedades WHERE usuario_id = ?').run(id);
      const ins = db.prepare(
        'INSERT OR IGNORE INTO usuario_sociedades (usuario_id, sociedad_id, creado_por_id) VALUES (?,?,?)'
      );
      for (const sid of limpias) ins.run(id, sid, req.user.id);
    })();

    res.json({ ok: true, sociedades: limpias });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// ── LOS MENÚS DE CADA USUARIO, CON SU NIVEL ──────────────────────────────
// Devuelve los módulos AGRUPADOS POR EMPRESA y sólo de las empresas que el usuario
// tiene asignadas: primero se elige la empresa, después qué menús de esa empresa.
// Mostrar módulos de una empresa que no tiene sería ofrecer algo que no va a poder
// usar, y confunde al que configura.
router.get('/usuarios/:id/permisos', requireAuth, soloAdmin, (req, res) => {
  const db = getDb();
  try {
    const id = parseInt(req.params.id, 10);
    const u = db.prepare('SELECT id, nombre, rol FROM usuarios WHERE id = ?').get(id);
    if (!u) return res.status(404).json({ ok: false, error: 'No existe ese usuario' });

    const misSocs = db.prepare(
      'SELECT sociedad_id FROM usuario_sociedades WHERE usuario_id = ?'
    ).all(id).map(r => r.sociedad_id);

    const actuales = Object.fromEntries(db.prepare(
      'SELECT modulo, nivel FROM usuario_modulos WHERE usuario_id = ?'
    ).all(id).map(r => [r.modulo, r.nivel]));

    const modulos = db.prepare(`
      SELECT m.modulo, m.label, m.grupo, m.sociedad_id, m.tipo,
             s.nombre AS sociedad_nombre
        FROM modulos_config m
        LEFT JOIN sociedades s ON s.id = m.sociedad_id
       WHERE m.oculto = 0
       ORDER BY m.sociedad_id IS NULL DESC, s.nombre, m.orden, m.label
    `).all();
    // SE LISTAN TODOS, y es a propósito. Antes se filtraba por las empresas del
    // usuario, así que para darle un módulo de una empresa nueva había que
    // acordarse de tildarle primero la empresa arriba — y hasta entonces el
    // módulo no figuraba en ningún lado. Quien configura no puede adivinar que
    // existe algo que la pantalla no muestra.
    //
    // El administrador ve todo y decide. Las empresas que el usuario NO tiene
    // asignadas se marcan abajo para que se vea que están de más, pero se
    // muestran igual: esconderlas es lo que hacía imposible configurarlas.

    // Agrupados por empresa, que es el orden en que se configura.
    const porEmpresa = {};
    for (const m of modulos) {
      const k = m.sociedad_id === null ? 0 : m.sociedad_id;
      if (!porEmpresa[k]) {
        porEmpresa[k] = {
          sociedad_id: m.sociedad_id,
          sociedad_nombre: m.sociedad_nombre || 'Todas las empresas',
          // La persona no trabaja en esta empresa. Se muestra igual —tildar acá
          // es válido y funciona— pero avisado, para que no parezca un error.
          ajena: m.sociedad_id !== null && !misSocs.includes(m.sociedad_id),
          modulos: [],
        };
      }
      porEmpresa[k].modulos.push({
        modulo: m.modulo, label: m.label, grupo: m.grupo, tipo: m.tipo,
        habilitado: Object.prototype.hasOwnProperty.call(actuales, m.modulo),
        nivel: actuales[m.modulo] || 'operar',
      });
    }

    // Los depósitos son un permiso más —a qué depósitos entra— y estaban sueltos
    // en la ficha de la persona. Van con el resto para que "los accesos de
    // fulano" se configuren en un solo lugar.
    let depositos = [];
    try { depositos = JSON.parse(db.prepare('SELECT depositos FROM usuarios WHERE id=?').get(id)?.depositos || '[]'); }
    catch { depositos = []; }

    res.json({
      ok: true,
      usuario: u,
      depositos_todos: ['MCBA', 'FINCA', 'SAN PEDRO'],
      depositos: Array.isArray(depositos) ? depositos : [],
      // Un admin entra a todo por su rol: se avisa para que no parezca que la
      // pantalla no guarda lo que se marca.
      es_admin: u.rol === 'admin',
      // Sin ninguno cargado, el usuario todavía se rige por el esquema viejo.
      sin_configurar: Object.keys(actuales).length === 0,
      empresas: Object.values(porEmpresa),
    });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.put('/usuarios/:id/permisos', requireAuth, soloAdmin, (req, res) => {
  const db = getDb();
  try {
    const id = parseInt(req.params.id, 10);
    const u = db.prepare('SELECT id, rol FROM usuarios WHERE id = ?').get(id);
    if (!u) return res.status(404).json({ ok: false, error: 'No existe ese usuario' });

    const items = Array.isArray(req.body?.modulos) ? req.body.modulos : null;
    if (!items) return res.status(400).json({ ok: false, error: 'Falta la lista de menús' });

    // Sólo se aceptan módulos de las empresas que el usuario tiene. Sin esto, se
    // podría habilitar un menú de una empresa a la que no pertenece.
    const misSocs = new Set(db.prepare(
      'SELECT sociedad_id FROM usuario_sociedades WHERE usuario_id = ?'
    ).all(id).map(r => r.sociedad_id));
    const permitidos = new Set(db.prepare(
      'SELECT modulo, sociedad_id FROM modulos_config'
    ).all().filter(m => m.sociedad_id === null || misSocs.has(m.sociedad_id)).map(m => m.modulo));

    const filtrados = items.filter(i => i && permitidos.has(i.modulo));
    const rechazados = items.length - filtrados.length;
    const n = guardarPermisos(id, filtrados, req.user.id);

    // Los depósitos viajan en el mismo guardado: son parte de los accesos.
    // Sólo se tocan si vinieron — así un pedido que no los manda no los borra.
    if (Array.isArray(req.body?.depositos)) {
      const VALIDOS = new Set(['MCBA', 'FINCA', 'SAN PEDRO']);
      const deps = [...new Set(req.body.depositos.filter(d => VALIDOS.has(d)))];
      db.prepare('UPDATE usuarios SET depositos = ? WHERE id = ?').run(JSON.stringify(deps), id);
    }

    res.json({
      ok: true, guardados: n,
      // Se informa en vez de descartar en silencio: si el que configura marcó algo
      // que no corresponde, tiene que enterarse.
      ...(rechazados ? { ignorados: rechazados, aviso: 'Se ignoraron menús de empresas que el usuario no tiene asignadas.' } : {}),
    });
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

// GET usuarios — accesible para cualquier usuario autenticado (necesario para Scout y asignaciones)
// Incluye datos de la persona vinculada (nivel_acceso, áreas, cargo)
router.get('/usuarios', requireAuth, (req, res) => {
  const db = getDb();
  try {
    const usuarios = db.prepare(`
      SELECT u.id, u.nombre, u.email, u.username, u.rol, u.depositos, u.secciones, u.activo, u.creado_en,
             u.deposito_tipo, u.deposito_proveedor_id, u.migrado_a_v2, u.debe_cambiar_password,
             u.solo_lectura,
             u.password_hash IS NOT NULL AS tiene_password,
             u.persona_id,
             p.nombre AS persona_nombre, p.apellido AS persona_apellido,
             p.cargo AS persona_cargo, p.nivel_acceso AS persona_nivel_acceso,
             pr.nombre AS deposito_proveedor_nombre
      FROM usuarios u
      LEFT JOIN proveedores pr ON u.deposito_proveedor_id = pr.id
      LEFT JOIN personas p ON u.persona_id = p.id
      ORDER BY u.nombre
    `).all();
    res.json({ ok: true, data: usuarios });
  } catch(e) { res.status(500).json({ ok: false, error: e.message }); }
});

// FASE 2.B: estado de la migración a username + password (solo admin)
// Útil para saber cuándo podemos hacer el corte definitivo (fase 2.D).
router.get('/migracion-status', soloAdmin, (req, res) => {
  const db = getDb();
  try {
    const total = db.prepare("SELECT COUNT(*) as n FROM usuarios WHERE activo = 1").get().n;
    const migrados = db.prepare("SELECT COUNT(*) as n FROM usuarios WHERE activo = 1 AND migrado_a_v2 = 1").get().n;
    const pendientes = db.prepare(`
      SELECT id, nombre, username, rol
      FROM usuarios
      WHERE activo = 1 AND (migrado_a_v2 IS NULL OR migrado_a_v2 = 0)
      ORDER BY nombre
    `).all();
    res.json({ ok: true, total, migrados, pendientes });
  } catch(e) { res.status(500).json({ ok: false, error: e.message }); }
});

// POST usuarios — solo admin, email opcional
router.post('/usuarios', soloAdmin, (req, res) => {
  const db = getDb();
  const { nombre, email, pin, rol, depositos, secciones, deposito_tipo, deposito_proveedor_id } = req.body;
  if (!nombre || !pin) return res.status(400).json({ ok: false, error: 'Nombre y PIN requeridos' });
  if (!/^\d{4}$/.test(String(pin))) return res.status(400).json({ ok: false, error: 'El PIN debe ser de 4 dígitos' });
  // Username: si viene en el body lo usamos saneado; si no, auto-generamos
  let usernameFinal = req.body.username
    ? sanearUsername(req.body.username)
    : generarUsername(nombre, db);
  if (!usernameFinal) return res.status(400).json({ ok: false, error: 'Username inválido' });
  // Verificar que no colisione (sanearUsername puede haber producido un duplicado)
  const colision = db.prepare("SELECT id FROM usuarios WHERE LOWER(username) = ?").get(usernameFinal);
  if (colision) return res.status(400).json({ ok: false, error: 'Ya existe un usuario con ese username' });
  // Validar depósito IFCO si vino
  let depTipo = deposito_tipo || null;
  let depProvId = null;
  if (depTipo) {
    if (depTipo !== 'san_geronimo' && depTipo !== 'proveedor') {
      return res.status(400).json({ ok: false, error: 'deposito_tipo debe ser "san_geronimo" o "proveedor"' });
    }
    if (depTipo === 'proveedor') {
      depProvId = parseInt(deposito_proveedor_id) || null;
      if (!depProvId) return res.status(400).json({ ok: false, error: 'Falta el proveedor para depósito tipo "proveedor"' });
      const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(depProvId);
      if (!exProv) return res.status(400).json({ ok: false, error: 'Proveedor inexistente' });
    }
  }
  // Si no viene email, generar uno interno para mantener unicidad en la DB
  const emailFinal = email
    ? email.trim().toLowerCase()
    : `campo_${nombre.toLowerCase().replace(/\s+/g,'_').replace(/[^a-z0-9_]/g,'')}@interno.lnb`;
  try {
    // Flag solo_lectura: viene como bool/0/1 desde el frontend. Default 0.
    // Admin nunca tiene solo_lectura=1, así que si el body lo trae pero rol=admin, forzamos 0.
    const rolFinal = rol || 'operador';
    const soloLect = (rolFinal === 'admin') ? 0 : (req.body.solo_lectura ? 1 : 0);
    const r = db.prepare(`INSERT INTO usuarios (nombre, email, pin, rol, depositos, secciones, deposito_tipo, deposito_proveedor_id, username, solo_lectura) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(nombre.trim(), emailFinal, String(pin), rolFinal,
           JSON.stringify(depositos||['MCBA','FINCA','SAN PEDRO']), JSON.stringify(secciones||['*']),
           depTipo, depProvId, usernameFinal, soloLect);
    res.json({ ok: true, id: r.lastInsertRowid, username: usernameFinal });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ ok: false, error: 'Ya existe un usuario con ese nombre, email o username' });
    res.status(500).json({ ok: false, error: e.message });
  }
});

router.patch('/usuarios/:id', soloAdmin, (req, res) => {
  const db = getDb();
  const { nombre, email, pin, rol, depositos, secciones, activo, deposito_tipo, deposito_proveedor_id, username } = req.body;
  if (pin && !/^\d{4}$/.test(String(pin))) return res.status(400).json({ ok: false, error: 'El PIN debe ser de 4 dígitos' });
  try {
    const current = db.prepare('SELECT * FROM usuarios WHERE id=?').get(req.params.id);
    if (!current) return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });
    // Si viene email nuevo, usarlo; si no, mantener el actual
    const emailFinal = email ? email.trim().toLowerCase() : current.email;
    // Username: si vino en el body, sanear y validar unicidad. Si no, mantener actual.
    let usernameFinal = current.username;
    if (username !== undefined) {
      const u = sanearUsername(username);
      if (!u) return res.status(400).json({ ok: false, error: 'Username inválido' });
      if (u !== current.username) {
        const colision = db.prepare("SELECT id FROM usuarios WHERE LOWER(username) = ? AND id != ?").get(u, req.params.id);
        if (colision) return res.status(400).json({ ok: false, error: 'Ya existe un usuario con ese username' });
      }
      usernameFinal = u;
    }
    // Depósito IFCO: solo cambia si vienen los campos en el body (undefined = no tocar)
    let depTipo = current.deposito_tipo;
    let depProvId = current.deposito_proveedor_id;
    if (deposito_tipo !== undefined) {
      // null o '' significa "limpiar"
      if (!deposito_tipo) {
        depTipo = null;
        depProvId = null;
      } else {
        if (deposito_tipo !== 'san_geronimo' && deposito_tipo !== 'proveedor') {
          return res.status(400).json({ ok: false, error: 'deposito_tipo debe ser "san_geronimo" o "proveedor"' });
        }
        depTipo = deposito_tipo;
        if (depTipo === 'proveedor') {
          depProvId = parseInt(deposito_proveedor_id) || null;
          if (!depProvId) return res.status(400).json({ ok: false, error: 'Falta el proveedor' });
          const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(depProvId);
          if (!exProv) return res.status(400).json({ ok: false, error: 'Proveedor inexistente' });
        } else {
          depProvId = null;
        }
      }
    }
    // Flag solo_lectura: si no viene en body, mantener actual.
    // Si el rol final es admin, forzar a 0 (admin nunca tiene solo_lectura).
    const rolFinal = rol || current.rol;
    let soloLect;
    if (req.body.solo_lectura !== undefined) {
      soloLect = req.body.solo_lectura ? 1 : 0;
    } else {
      soloLect = current.solo_lectura || 0;
    }
    if (rolFinal === 'admin') soloLect = 0;
    db.prepare(`UPDATE usuarios SET nombre=?, email=?, pin=?, rol=?, depositos=?, secciones=?, activo=?, deposito_tipo=?, deposito_proveedor_id=?, username=?, solo_lectura=? WHERE id=?`)
      .run(nombre||current.nombre, emailFinal, pin?String(pin):current.pin,
           rolFinal, depositos?JSON.stringify(depositos):current.depositos,
           secciones?JSON.stringify(secciones):current.secciones,
           activo!==undefined?(activo?1:0):current.activo,
           depTipo, depProvId, usernameFinal, soloLect,
           req.params.id);
    // ── Y VUELVE A LA FICHA DE LA PERSONA ──────────────────────────────
    // El mail es UNO SOLO. Si se corrige acá y no vuelve, mañana alguien lo
    // "arregla" en la ficha y las dos pantallas empiezan otra vez a decir cosas
    // distintas — que es justo el problema que esto viene a cerrar.
    const mailPersona = (email !== undefined && email)
      ? sincronizarMailAPersona(db, Number(req.params.id), emailFinal) : null;
    res.json({ ok: true, username: usernameFinal, mail_persona: mailPersona });
  } catch(e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ ok: false, error: 'Ya existe un usuario con ese username, email o nombre' });
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ─── FASE 2.C: ASIGNAR PASSWORD INICIAL (admin) ────────────────────────────
// El admin elige una contraseña genérica para el usuario.
// El usuario podrá entrar UNA VEZ con esa password y será forzado a cambiarla.
// Setea password_hash + debe_cambiar_password=1 + migrado_a_v2=0.
router.post('/asignar-password-inicial/:id', soloAdmin, async (req, res) => {
  const { password } = req.body || {};
  const userId = parseInt(req.params.id);
  if (!userId || !password) return res.status(400).json({ ok: false, error: 'Faltan datos' });
  const db = getDb();
  try {
    const user = db.prepare('SELECT id, username, nombre FROM usuarios WHERE id = ? AND activo = 1').get(userId);
    if (!user) return res.status(404).json({ ok: false, error: 'Usuario no encontrado' });

    // Validar política (misma que setear-password)
    const error = validatePassword(password, user.username);
    if (error) return res.status(400).json({ ok: false, error });

    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    db.prepare(`
      UPDATE usuarios
      SET password_hash = ?, debe_cambiar_password = 1, migrado_a_v2 = 0
      WHERE id = ?
    `).run(hash, userId);
    console.log(`[AUTH] Admin asignó password inicial a ${user.username || user.nombre}`);
    res.json({ ok: true, mensaje: `Password inicial asignada. ${user.nombre} deberá cambiarla al ingresar.` });
  } catch(e) {
    console.error('[AUTH] Error asignar-password-inicial:', e.message);
    res.status(500).json({ ok: false, error: 'Error al asignar contraseña' });
  }
});

// NOTA: El antiguo endpoint /resetear-password/:id se eliminó.
// Antes ponía password_hash = NULL para que el usuario volviera a entrar con PIN.
// Como ya no aceptamos PIN, ese flow no tiene sentido.
// Si el admin necesita "resetear" a un usuario, debe asignar una password inicial
// nueva vía POST /asignar-password-inicial/:id (el usuario será forzado a cambiarla).

// ─── RECUPERACIÓN DE CONTRASEÑA POR MAIL ────────────────────────────────────
// Flujo:
//   1. POST /solicitar-reset → genera token + manda mail (público, sin auth)
//   2. GET  /validar-token?token=X → la pantalla del link verifica antes de mostrar form
//   3. POST /resetear-con-token → recibe token + nueva pwd, valida, guarda
//
// Seguridad:
//   - Tokens de 32 bytes hex (criptográficamente seguros)
//   - Expiran en 1 hora
//   - Un solo uso (al usar se marca usado_en)
//   - Nunca revelar si un email existe en DB (anti-enumeration)

const TOKEN_TTL_HORAS = 1;

// Los tokens viven en UTC A PROPÓSITO (expira_en sale de toISOString y se limpia
// contra datetime('now'), que es UTC). Pero `new Date('2026-12-11 14:00:00')` sin
// zona se lee como hora LOCAL: con el servidor en hora de Argentina (V1164) el link
// duraría 3 horas de más. Se le dice explícitamente que es UTC.
function vencioUTC(expiraEn) {
  const t = Date.parse(String(expiraEn || '').replace(' ', 'T') + 'Z');
  return !Number.isFinite(t) || t < Date.now();
}

// POST /solicitar-reset — Genera token y manda mail
router.post('/solicitar-reset', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ ok: false, error: 'Email requerido' });

  // RESPUESTA UNIFORME: siempre devolvemos OK aunque el email no exista.
  // Esto evita que un atacante enumere mails válidos probando uno por uno.
  const respuestaUniforme = {
    ok: true,
    mensaje: 'Si el email está registrado, vas a recibir un link en tu casilla.'
  };

  try {
    const db = getDb();
    const user = db.prepare("SELECT id, nombre, username, email FROM usuarios WHERE LOWER(email) = ? AND activo = 1").get(email);
    if (!user) {
      // No existe → respondemos OK igual (sin hacer nada)
      console.log('[AUTH] Reset solicitado para email inexistente:', email);
      return res.json(respuestaUniforme);
    }

    // Purgar tokens vencidos para no acumular basura
    db.prepare("DELETE FROM password_reset_tokens WHERE expira_en < datetime('now')").run();

    // Invalidar tokens previos del mismo usuario (que no haya 2 válidos a la vez)
    db.prepare("UPDATE password_reset_tokens SET usado_en = datetime('now') WHERE usuario_id = ? AND usado_en IS NULL").run(user.id);

    // Generar token nuevo
    const token = crypto.randomBytes(32).toString('hex');
    const expiraEn = new Date(Date.now() + TOKEN_TTL_HORAS * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').toString().split(',')[0].trim() || null;

    db.prepare("INSERT INTO password_reset_tokens (token, usuario_id, expira_en, ip) VALUES (?, ?, ?, ?)").run(token, user.id, expiraEn, ip);

    // Armar link y mandar mail
    const link = `${PANEL_BASE_URL}/login?reset=${token}`;
    const nombre = user.nombre || user.username || 'usuario';
    const username = user.username || '—';

    const cuerpoHtml = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a2332">
        <div style="background:#0f2540;padding:24px;text-align:center;border-radius:8px 8px 0 0">
          <div style="color:#fff;font-size:22px;font-weight:bold">La Niña Bonita</div>
          <div style="color:#a8b5c8;font-size:12px;margin-top:4px;letter-spacing:1px">PANEL DE CONTROL</div>
        </div>
        <div style="background:#fff;padding:32px 24px;border:1px solid #dde3ea;border-top:none;border-radius:0 0 8px 8px">
          <h2 style="margin:0 0 16px;color:#1a3a5c;font-size:20px">🔑 Recuperar contraseña</h2>
          <p style="margin:0 0 12px;line-height:1.5">Hola <strong>${nombre}</strong>,</p>
          <p style="margin:0 0 12px;line-height:1.5">Recibimos una solicitud para restablecer la contraseña de tu cuenta (<code style="background:#f0f4f8;padding:2px 6px;border-radius:3px">${username}</code>) en el panel de La Niña Bonita.</p>
          <p style="margin:0 0 24px;line-height:1.5">Hacé click en el botón para elegir una nueva contraseña:</p>
          <div style="text-align:center;margin:28px 0">
            <a href="${link}" style="display:inline-block;background:#1a3a5c;color:#fff;text-decoration:none;padding:14px 28px;border-radius:8px;font-weight:bold;font-size:15px">Resetear contraseña →</a>
          </div>
          <p style="margin:24px 0 0;font-size:12px;color:#5a6a7e;line-height:1.5">
            Este link expira en <strong>1 hora</strong> y solo se puede usar una vez.<br>
            Si no fuiste vos quien lo pidió, ignorá este mail. Tu contraseña no se modifica.
          </p>
          <hr style="border:none;border-top:1px solid #dde3ea;margin:24px 0">
          <p style="margin:0;font-size:11px;color:#8a9bb0;text-align:center">
            ¿Problemas con el botón? Copiá este link en tu navegador:<br>
            <span style="word-break:break-all;color:#1a3a5c">${link}</span>
          </p>
        </div>
      </div>
    `;
    const cuerpoTexto =
      `Hola ${nombre},\n\n` +
      `Recibimos una solicitud para restablecer la contraseña de tu cuenta (${username}) en el panel de La Niña Bonita.\n\n` +
      `Para elegir una nueva contraseña, entrá a este link:\n${link}\n\n` +
      `Este link expira en 1 hora y solo se puede usar una vez.\n` +
      `Si no fuiste vos quien lo pidió, ignorá este mail. Tu contraseña no se modifica.\n\n` +
      `— ERP LNB`;

    const mailRes = await enviarMail({
      to: user.email,
      asunto: '🔑 Recuperá tu contraseña — La Niña Bonita',
      cuerpo_html: cuerpoHtml,
      cuerpo_texto: cuerpoTexto
    });

    if (!mailRes.success) {
      console.error('[AUTH] Error enviando mail de reset a', user.email, ':', mailRes.error);
      // Igual devolvemos OK al cliente (no revelamos errores internos)
    } else {
      console.log('[AUTH] Mail de reset enviado a', user.email, '· messageId:', mailRes.messageId);
    }

    res.json(respuestaUniforme);
  } catch(e) {
    console.error('[AUTH] Error solicitar-reset:', e.message);
    // Igual devolvemos OK uniforme al cliente
    res.json(respuestaUniforme);
  }
});

// GET /validar-token?token=X — Verifica si un token es válido (público)
// Lo usa la pantalla del link antes de mostrar el form de nueva password.
router.get('/validar-token', (req, res) => {
  const token = String(req.query?.token || '').trim();
  if (!token || token.length < 32) return res.json({ ok: false, error: 'Token inválido' });
  try {
    const db = getDb();
    const row = db.prepare(`
      SELECT prt.usuario_id, prt.expira_en, prt.usado_en,
             u.nombre, u.username, u.activo
      FROM password_reset_tokens prt
      LEFT JOIN usuarios u ON prt.usuario_id = u.id
      WHERE prt.token = ?
    `).get(token);
    if (!row) return res.json({ ok: false, error: 'Link inválido o no encontrado' });
    if (row.usado_en) return res.json({ ok: false, error: 'Este link ya fue utilizado' });
    if (vencioUTC(row.expira_en)) return res.json({ ok: false, error: 'Este link expiró. Solicitá uno nuevo.' });
    if (!row.activo) return res.json({ ok: false, error: 'La cuenta está dada de baja' });
    res.json({ ok: true, nombre: row.nombre, username: row.username });
  } catch(e) {
    console.error('[AUTH] Error validar-token:', e.message);
    res.status(500).json({ ok: false, error: 'Error al validar el link' });
  }
});

// POST /resetear-con-token — Recibe token + nueva password, valida, guarda
router.post('/resetear-con-token', async (req, res) => {
  const token = String(req.body?.token || '').trim();
  const password = req.body?.password;
  if (!token || !password) return res.status(400).json({ ok: false, error: 'Faltan datos' });
  try {
    const db = getDb();
    const row = db.prepare(`
      SELECT prt.usuario_id, prt.expira_en, prt.usado_en,
             u.username, u.activo
      FROM password_reset_tokens prt
      LEFT JOIN usuarios u ON prt.usuario_id = u.id
      WHERE prt.token = ?
    `).get(token);
    if (!row) return res.status(400).json({ ok: false, error: 'Link inválido' });
    if (row.usado_en) return res.status(400).json({ ok: false, error: 'Este link ya fue utilizado' });
    if (vencioUTC(row.expira_en)) return res.status(400).json({ ok: false, error: 'Este link expiró' });
    if (!row.activo) return res.status(400).json({ ok: false, error: 'Cuenta dada de baja' });

    // Validar política de password (misma que setear-password)
    const error = validatePassword(password, row.username);
    if (error) return res.status(400).json({ ok: false, error });

    // Hashear y guardar
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    db.prepare("UPDATE usuarios SET password_hash = ?, migrado_a_v2 = 1, debe_cambiar_password = 0 WHERE id = ?")
      .run(hash, row.usuario_id);
    // Marcar token como usado
    db.prepare("UPDATE password_reset_tokens SET usado_en = datetime('now') WHERE token = ?").run(token);
    console.log('[AUTH] Password reseteada vía mail para usuario_id', row.usuario_id);
    res.json({ ok: true, mensaje: 'Contraseña actualizada. Ya podés ingresar con tu nueva contraseña.' });
  } catch(e) {
    console.error('[AUTH] Error resetear-con-token:', e.message);
    res.status(500).json({ ok: false, error: 'Error al actualizar la contraseña' });
  }
});

export default router;
