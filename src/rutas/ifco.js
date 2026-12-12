// ════════════════════════════════════════════════════════════════════════════
// MÓDULO IFCO — Router de endpoints (panel General > Abasto > IFCOs)
// ════════════════════════════════════════════════════════════════════════════
import express from "express";
import multer  from "multer";
import path    from "path";
import fs      from "fs";
import { fileURLToPath } from "url";
import { MODELO_OCR } from "../config/ia.js";
// La llamada pasa por servicios/ia.js: es lo que la deja registrada —qué función,
// cuántos tokens, cuánto costó— para que la pantalla de Consumo de IA pueda decir
// quién se está comiendo el crédito.
import { llamarIA, hayIA } from "../servicios/ia.js";
import db from "../servicios/db.js";
import { enviarMail } from "../servicios/mail.js";
import nodemailer from "nodemailer";
import { ahoraLocal, fechaHoraLocal, hoyLocal, parsearFechaLocal } from '../servicios/hora_local.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, "../../data/ifco");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ── Migración inline: agregar columna rechazo_destino si no existe ─────────
// 'san_geronimo' → cajones rechazados volvieron al piso de SG
// 'proveedor'    → cajones rechazados se quedaron con el proveedor (solo directo)
// NULL           → sin asignar (remitos viejos: impacto cero)
try {
  db.exec("ALTER TABLE ifco_remitos_super ADD COLUMN rechazo_destino TEXT");
} catch(e) { /* columna ya existe */ }

// ── Migración inline: N° de remito interno de SG (opcional, para rastreo)
try {
  db.exec("ALTER TABLE ifco_remitos_super ADD COLUMN n_remito_sg TEXT");
} catch(e) { /* columna ya existe */ }

// ── Migración inline: nuevo estado 'enviado' (intermedio entre sellado y presentado)
// Antes: sellado → presentado (cuando se mandaba el mail a IFCO)
// Ahora: sellado → enviado (mail) → presentado (confirmado por archivo IFCO)
// Si la columna fecha_enviado se crea por primera vez, también pasamos los
// remitos en estado 'presentado' viejos a 'enviado' (porque ese estado solo
// reflejaba "se mandó el mail", no "IFCO lo confirmó realmente").
let _ifcoMigrarEnviado = false;
try {
  db.exec("ALTER TABLE ifco_remitos_super ADD COLUMN fecha_enviado TEXT");
  _ifcoMigrarEnviado = true; // primera vez que se crea la columna
} catch(e) { /* columna ya existe */ }

// Columna para guardar a quién se mandó el mail (al usar "Enviar a IFCO")
try { db.exec("ALTER TABLE ifco_remitos_super ADD COLUMN email_enviado_a TEXT"); } catch(_){}

// Contador de veces enviado a IFCO (incluye reenvíos cuando IFCO no recibió).
// Default 1 al primer envío, +1 por cada reenvío.
try { db.exec("ALTER TABLE ifco_remitos_super ADD COLUMN veces_enviado INTEGER DEFAULT 0"); } catch(_){}
try { db.exec("ALTER TABLE ifco_remitos_super ADD COLUMN fecha_ultimo_envio TEXT"); } catch(_){}

// Tabla de log de envíos de mail (cada vez que se manda el mail a IFCO, incluyendo reenvíos)
try {
  db.exec(`CREATE TABLE IF NOT EXISTS ifco_envios_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    remito_id INTEGER NOT NULL,
    enviado_en TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    enviado_por_id INTEGER,
    to_email TEXT,
    cc_email TEXT,
    message_id TEXT,
    es_reenvio INTEGER DEFAULT 0,
    FOREIGN KEY(remito_id) REFERENCES ifco_remitos_super(id)
  )`);
  db.exec("CREATE INDEX IF NOT EXISTS idx_ifco_envios_log_remito ON ifco_envios_log(remito_id, enviado_en DESC)");
} catch(e) { console.error('[IFCO] Crear ifco_envios_log:', e.message); }

// Migración del CHECK constraint en `estado`. La tabla original tiene CHECK que NO incluye 'enviado',
// y por eso el UPDATE a 'enviado' (Enviar a IFCO) falla con: CHECK constraint failed.
// Reconstruimos la tabla preservando el SQL original exacto y solo reemplazando la lista de estados.
// Esto es más robusto que reconstruir columna por columna con PRAGMA, porque no pierde defaults
// con expresiones como `DEFAULT (datetime('now','localtime'))` ni FKs.
try {
  const tblRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='ifco_remitos_super'").get();
  const sqlOriginal = tblRow && tblRow.sql ? String(tblRow.sql) : '';
  if (sqlOriginal && !/'enviado'/.test(sqlOriginal)) {
    const sqlNew = sqlOriginal.replace(
      /CHECK\s*\(\s*estado\s+IN\s*\([^)]+\)\s*\)/i,
      "CHECK (estado IN ('despachado','sellado','enviado','presentado','anulado'))"
    );
    if (sqlNew === sqlOriginal) {
      console.warn('[IFCO] No se encontró CHECK estado en la tabla. SQL:', sqlOriginal.slice(0, 300));
    } else {
      console.log('[IFCO] Migrando CHECK constraint de estado para incluir "enviado"');
      const idxs = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='ifco_remitos_super' AND sql IS NOT NULL").all();
      const cols = db.prepare("PRAGMA table_info(ifco_remitos_super)").all();
      const colNames = cols.map(function(c){ return '"' + c.name + '"'; }).join(', ');
      const tx = db.transaction(function() {
        db.exec("ALTER TABLE ifco_remitos_super RENAME TO _old_remitos_super_v1");
        db.exec(sqlNew);
        db.exec("INSERT INTO ifco_remitos_super (" + colNames + ") SELECT " + colNames + " FROM _old_remitos_super_v1");
        db.exec("DROP TABLE _old_remitos_super_v1");
        for (const idx of idxs) {
          try { db.exec(idx.sql); } catch(e) { console.warn('[IFCO] No se pudo recrear índice', idx.name, ':', e.message); }
        }
      });
      tx();
      console.log('[IFCO] Migración OK: CHECK estado ahora incluye "enviado"');
    }
  }
} catch(e) {
  console.error('[IFCO] Error migrando CHECK estado:', e.message, e.stack);
}

// Estado de la recepción: 'en_viaje' (proveedor ya despachó pero SG no recibió),
// 'recibido' (confirmada por SG, suma stock + descuenta saldo proveedor),
// 'rechazado' (SG no aceptó la mercadería, no afecta nada).
// Las recepciones viejas (sin estado) son tratadas implícitamente como 'recibido'.
try { db.exec("ALTER TABLE ifco_recepciones_proveedor ADD COLUMN estado TEXT DEFAULT 'recibido'"); } catch(_){}
try { db.exec("ALTER TABLE ifco_recepciones_proveedor ADD COLUMN confirmado_en TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_recepciones_proveedor ADD COLUMN confirmado_por_id INTEGER"); } catch(_){}
// Backfill: cualquier recepción vieja sin estado, marcar como recibido y confirmada
try { db.exec("UPDATE ifco_recepciones_proveedor SET estado = 'recibido' WHERE estado IS NULL"); } catch(_){}

// Columna consolidado_en: marca cuándo el registro fue verificado contra el archivo de IFCO.
// Una vez consolidado, el registro queda bloqueado para edición/eliminación (rastreo limpio).
// Aplica a: ifco_movimientos (retiros) y ifco_recepciones_proveedor (R22 e incluso recepciones normales si IFCO las marca).
try { db.exec("ALTER TABLE ifco_movimientos ADD COLUMN consolidado_en TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_recepciones_proveedor ADD COLUMN consolidado_en TEXT"); } catch(_){}

// Aceptación digital de envíos a proveedor: cada envío tiene un token único por el cual
// el proveedor recibe un link público y puede confirmar la recepción (firma digital simple).
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN aceptacion_token TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN visto_en TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN aceptado_en TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN aceptado_por_nombre TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN aceptado_por_dni TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN aceptado_ip TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN aceptado_user_agent TEXT"); } catch(_){}
// origen_proveedor_id: NULL = envío desde SG (caso clásico). Si tiene valor, es un
// traspaso entre galpones (de origen_proveedor_id → proveedor_id). El destino sigue
// firmando con DNI. La fórmula del piso SG ignora estos envíos.
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN origen_proveedor_id INTEGER"); } catch(_){}

// Diferencia de recepción parcial: cuando el galpón confirma MENOS cajones de los que SG
// despachó, esos cajones no están en ningún piso (salieron de SG y nunca llegaron al galpón)
// pero siguen siendo responsabilidad nuestra frente a IFCO. Quedan "pendientes de revisión":
// no entran al piso de SG ni al saldo del galpón hasta que alguien los resuelva a mano
// (registrando la pérdida, corrigiendo la cantidad, o marcándolos revisados).
// El pendiente se DERIVA (cantidad_enviada - cantidad_recibida); estas columnas solo marcan
// que ya se resolvió, para que deje de contarse.
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN diferencia_resuelta_en TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN diferencia_resolucion TEXT"); } catch(_){}
try { db.exec("ALTER TABLE ifco_envios_proveedor ADD COLUMN diferencia_resuelta_por_id INTEGER"); } catch(_){}

// Backfill: tokens para envíos viejos que no tengan
try {
  const sinToken = db.prepare("SELECT id FROM ifco_envios_proveedor WHERE aceptacion_token IS NULL OR aceptacion_token = ''").all();
  if (sinToken.length > 0) {
    const upd = db.prepare("UPDATE ifco_envios_proveedor SET aceptacion_token = ? WHERE id = ?");
    sinToken.forEach(function(r){
      const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
      let s = '';
      for (let i = 0; i < 24; i++) s += chars[Math.floor(Math.random() * chars.length)];
      upd.run(s, r.id);
    });
    console.log('[IFCO] Backfilled aceptacion_token para', sinToken.length, 'envíos');
  }
} catch(e) { console.error('[IFCO] Backfill tokens error:', e.message); }

// Tabla de números anulados de talonarios (para casos como remito mal impreso, manchado, etc.)
// Solo aplica a números SIN USAR — no se puede anular un remito ya cargado por esta vía
// (para esos hay que eliminarlos del módulo Despachos, que los manda a papelera).
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ifco_numeros_anulados (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      talonario_id INTEGER NOT NULL,
      numero INTEGER NOT NULL,
      motivo TEXT,
      anulado_por_id INTEGER,
      anulado_en TEXT DEFAULT (datetime('now','localtime')),
      UNIQUE(talonario_id, numero),
      FOREIGN KEY (talonario_id) REFERENCES ifco_talonarios(id) ON DELETE CASCADE
    )
  `);
} catch(e) { console.error('[IFCO] Crear ifco_numeros_anulados:', e.message); }


// Tabla de conteos físicos de stock (real, contado a mano) por depósito.
// Solo informativo: muestra diferencia vs stock teórico, no genera ajustes.
// Se debe actualizar todos los jueves 10am.
db.exec(`
  CREATE TABLE IF NOT EXISTS ifco_stocks_reales (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    deposito_tipo   TEXT NOT NULL CHECK (deposito_tipo IN ('san_geronimo','proveedor')),
    proveedor_id    INTEGER,
    cantidad        INTEGER NOT NULL,
    fecha           TEXT NOT NULL,
    notas           TEXT,
    usuario_id      INTEGER,
    creado_en       TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`);
try { db.exec("CREATE INDEX IF NOT EXISTS idx_stocks_reales_dep ON ifco_stocks_reales(deposito_tipo, proveedor_id, fecha DESC)"); } catch(_){}

// Tabla de consolidaciones con IFCO — histórico mes a mes.
// Cada registro guarda el saldo que IFCO informó vs la suma de pisos reales
// declarados, con la diferencia (= multa estimada).
db.exec(`
  CREATE TABLE IF NOT EXISTS ifco_consolidaciones (
    id                       INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha                    TEXT NOT NULL,
    saldo_ifco               INTEGER NOT NULL,
    piso_sg_real             INTEGER NOT NULL DEFAULT 0,
    pisos_proveedores_real   INTEGER NOT NULL DEFAULT 0,
    en_no_presentados        INTEGER NOT NULL DEFAULT 0,
    suma_real                INTEGER NOT NULL,
    diferencia               INTEGER NOT NULL,
    notas                    TEXT,
    usuario_id               INTEGER,
    creado_en                TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`);
try { db.exec("CREATE INDEX IF NOT EXISTS idx_consolidaciones_fecha ON ifco_consolidaciones(fecha DESC)"); } catch(_){}

// Tabla de registros del archivo de IFCO marcados como "revisar después"
// (no encontrados en el sistema, no se crean ni se consolidan ahora)
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ifco_consolidacion_revisar (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      n_remito        TEXT,
      cantidad        INTEGER,
      detalle         TEXT,
      tipo_origen     TEXT NOT NULL CHECK (tipo_origen IN ('despacho','ingreso','r22')),
      fecha_archivo   TEXT,
      marcado_en      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      marcado_por_id  INTEGER,
      resuelto_en     TEXT,
      resuelto_por_id INTEGER,
      resolucion      TEXT,
      notas           TEXT
    )
  `);
} catch(e) { console.error('[IFCO] Crear ifco_consolidacion_revisar:', e.message); }
try { db.exec("CREATE INDEX IF NOT EXISTS idx_consol_revisar_resuelto ON ifco_consolidacion_revisar(resuelto_en, marcado_en DESC)"); } catch(_){}

// ════════════════════════════════════════════════════════════════════════════
// MAILS — infraestructura SMTP centralizada para ifco@lnbonita.com.ar
// ────────────────────────────────────────────────────────────────────────────
// Variables de entorno requeridas (configurar en Railway):
//   SMTP_HOST    — ej. smtp.gmail.com
//   SMTP_PORT    — ej. 587 (TLS) o 465 (SSL)
//   SMTP_USER    — ej. ifco@lnbonita.com.ar
//   SMTP_PASS    — App Password de 16 caracteres (Gmail) o password normal
//   SMTP_FROM    — opcional, default: SMTP_USER
//   SMTP_SECURE  — opcional, 'true' fuerza SSL en 465
// ════════════════════════════════════════════════════════════════════════════

// Tabla de log de mails enviados (trazabilidad completa)
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ifco_mails_log (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo            TEXT NOT NULL CHECK (tipo IN ('presentacion','autorizacion_retiro','aviso_proveedor','otro')),
      enviado_en      TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      enviado_por_id  INTEGER,
      destinatarios_to TEXT NOT NULL,
      destinatarios_cc TEXT,
      asunto          TEXT NOT NULL,
      cuerpo          TEXT,
      adjuntos_count  INTEGER DEFAULT 0,
      status          TEXT NOT NULL CHECK (status IN ('success','error')),
      error_msg       TEXT,
      message_id      TEXT,
      related_ids     TEXT
    )
  `);
} catch(e) { console.error('[IFCO] Crear ifco_mails_log:', e.message); }
try { db.exec("CREATE INDEX IF NOT EXISTS idx_mails_log_tipo ON ifco_mails_log(tipo, enviado_en DESC)"); } catch(_){}

// Auditoría de borrados FÍSICOS (hard delete) desde la Papelera. Conserva quién/cuándo/qué
// (snapshot JSON de la fila) aunque la fila se borre — trazabilidad del borrado mismo.
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ifco_hard_delete_log (
      id                       INTEGER PRIMARY KEY AUTOINCREMENT,
      entidad                  TEXT NOT NULL,
      ref_id                   INTEGER,
      referencia               TEXT,
      snapshot                 TEXT,
      hard_deleted_por_id      INTEGER,
      hard_deleted_por_nombre  TEXT,
      hard_deleted_en          TEXT DEFAULT (datetime('now','localtime'))
    )
  `);
  db.exec("CREATE INDEX IF NOT EXISTS idx_ifco_hard_del_fecha ON ifco_hard_delete_log(hard_deleted_en DESC)");
} catch(e) { console.error('[IFCO] Crear ifco_hard_delete_log:', e.message); }

// Tabla de autorizaciones de retiro (mails que mandamos a IFCO autorizando un transportista)
try {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ifco_autorizaciones_retiro (
      id                      INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha_autorizada        TEXT NOT NULL,
      transportista_nombre    TEXT NOT NULL,
      transportista_dni       TEXT NOT NULL,
      transportista_patente   TEXT NOT NULL,
      cantidad_estimada       INTEGER NOT NULL,
      estado                  TEXT NOT NULL DEFAULT 'pendiente_envio' CHECK (estado IN ('pendiente_envio','enviada','completada','cancelada')),
      mail_enviado_a          TEXT,
      mail_enviado_en         TEXT,
      mail_message_id         TEXT,
      movimiento_pendiente_id INTEGER,
      cantidad_real           INTEGER,
      completada_en           TEXT,
      completada_por_id       INTEGER,
      notas                   TEXT,
      usuario_id              INTEGER,
      creado_en               TEXT NOT NULL DEFAULT (datetime('now','localtime')),
      eliminado_en            TEXT,
      FOREIGN KEY (movimiento_pendiente_id) REFERENCES ifco_movimientos(id)
    )
  `);
} catch(e) { console.error('[IFCO] Crear ifco_autorizaciones_retiro:', e.message); }
try { db.exec("CREATE INDEX IF NOT EXISTS idx_autoriz_retiro_estado ON ifco_autorizaciones_retiro(estado, creado_en DESC)"); } catch(_){}
// Migración: las autorizaciones canceladas que quedaron visibles (sin eliminado_en) se mandan a papelera.
// (Antes "cancelar" no mandaba a papelera; ahora sí, y limpiamos las que quedaron viejas.)
try {
  const r = db.prepare("UPDATE ifco_autorizaciones_retiro SET eliminado_en = COALESCE(eliminado_en, datetime('now','localtime')) WHERE estado = 'cancelada' AND eliminado_en IS NULL").run();
  if (r.changes > 0) console.log('[IFCO] ' + r.changes + ' autorizaciones canceladas migradas a papelera.');
} catch(_){}

// Columna nueva: marca movimientos pendientes (no impactan en stock hasta confirmar)
try { db.exec("ALTER TABLE ifco_movimientos ADD COLUMN pendiente INTEGER NOT NULL DEFAULT 0"); } catch(_){}

// ════════════════════════════════════════════════════════════════════════════
// MAIL HELPER — usa la API HTTP de Brevo (puerto 443) en vez de SMTP
// ────────────────────────────────────────────────────────────────────────────
// Por qué API HTTP en vez de SMTP: Railway bloquea los puertos SMTP salientes
// (25/465/587) como política antispam. La API HTTP de Brevo va por puerto 443
// (HTTPS estándar), que siempre está abierto.
//
// Variables de entorno requeridas:
//   BREVO_API_KEY  — API key de Brevo (empieza con xkeysib-)
//   SMTP_FROM      — opcional, default: ifco@lnbonita.com.ar
// ════════════════════════════════════════════════════════════════════════════

// Helper: enviar mail vía servicio centralizado de Brevo y registrar en ifco_mails_log.
// Mantiene la firma original para no romper a los callers.
// El sender específico de IFCO ("Gestión IFCO - SAN GERONIMO SA") se pasa explícitamente,
// para que el log diga "viene de IFCO" aunque el helper genérico viva en servicios/mail.js.
// opts: { tipo, to, cc?, asunto, cuerpo_html, cuerpo_texto, adjuntos: [{filename, path}], related_ids?, usuario_id? }
async function _enviarMailIFCO(opts) {
  const log = {
    tipo: opts.tipo || 'otro',
    enviado_por_id: opts.usuario_id || null,
    destinatarios_to: Array.isArray(opts.to) ? opts.to.join(', ') : (opts.to || ''),
    destinatarios_cc: Array.isArray(opts.cc) ? opts.cc.join(', ') : (opts.cc || null),
    asunto: opts.asunto || '(sin asunto)',
    cuerpo: opts.cuerpo_texto || opts.cuerpo_html || null,
    adjuntos_count: (opts.adjuntos || []).length,
    related_ids: opts.related_ids ? JSON.stringify(opts.related_ids) : null
  };
  // Delegar al servicio centralizado pasando el sender de IFCO
  const senderEmail = process.env.SMTP_FROM || 'ifco@lnbonita.com.ar';
  const r = await enviarMail({
    to: opts.to,
    cc: opts.cc,
    asunto: opts.asunto,
    cuerpo_html: opts.cuerpo_html,
    cuerpo_texto: opts.cuerpo_texto,
    adjuntos: opts.adjuntos,
    sender_email: senderEmail,
    sender_name: 'Gestión IFCO - SAN GERONIMO SA'
  });

  if (r.success) {
    db.prepare(`
      INSERT INTO ifco_mails_log (tipo, enviado_por_id, destinatarios_to, destinatarios_cc, asunto, cuerpo, adjuntos_count, status, message_id, related_ids)
      VALUES (@tipo, @enviado_por_id, @destinatarios_to, @destinatarios_cc, @asunto, @cuerpo, @adjuntos_count, 'success', @message_id, @related_ids)
    `).run(Object.assign(log, { message_id: r.messageId }));
    return { success: true, messageId: r.messageId };
  } else {
    db.prepare(`
      INSERT INTO ifco_mails_log (tipo, enviado_por_id, destinatarios_to, destinatarios_cc, asunto, cuerpo, adjuntos_count, status, error_msg, related_ids)
      VALUES (@tipo, @enviado_por_id, @destinatarios_to, @destinatarios_cc, @asunto, @cuerpo, @adjuntos_count, 'error', @error_msg, @related_ids)
    `).run(Object.assign(log, { error_msg: String(r.error || '').slice(0, 500) }));
    return { success: false, error: r.error };
  }
}



// Tabla de "faltantes de stock" declarados manualmente para SAN GERONIMO.
// Cada fila es un ajuste discreto: delta>0 aumenta el faltante, delta<0 lo reduce.
// El faltante actual = SUM(delta) de los no eliminados. Se descuenta del piso teórico
// para que el sistema refleje la realidad mientras se investiga la causa.
db.exec(`
  CREATE TABLE IF NOT EXISTS ifco_faltantes_sg (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    fecha             TEXT NOT NULL,
    delta             INTEGER NOT NULL,
    motivo            TEXT,
    usuario_id        INTEGER,
    creado_en         TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    eliminado_en      TEXT,
    eliminado_por_id  INTEGER
  )
`);
try { db.exec("CREATE INDEX IF NOT EXISTS idx_faltantes_sg_fecha ON ifco_faltantes_sg(fecha DESC)"); } catch(_){}

if (_ifcoMigrarEnviado) {
  try {
    const r = db.prepare(`
      UPDATE ifco_remitos_super
      SET fecha_enviado    = fecha_presentado,
          fecha_presentado = NULL,
          estado           = 'enviado'
      WHERE estado = 'presentado' AND fecha_presentado IS NOT NULL
    `).run();
    console.log('[IFCO] Migración estado "presentado" → "enviado":', r.changes, 'remitos');
  } catch(e) {
    console.error('[IFCO] Error migrando presentados → enviados:', e.message);
  }
}

// ── Migración inline: recepciones tipo R22 (IFCOs nuevos comprados a IFCO por el proveedor)
// Las recepciones R22 SUMAN al stock de SG pero NO descuentan saldo del proveedor.
// es_r22:        flag (0 normal, 1 R22)
// sucursal_ifco: 'Buenos Aires' | 'Mendoza' (origen del remito R22, hardcoded)
try { db.exec("ALTER TABLE ifco_recepciones_proveedor ADD COLUMN es_r22 INTEGER DEFAULT 0"); } catch(e) { /* ya existe */ }
try { db.exec("ALTER TABLE ifco_recepciones_proveedor ADD COLUMN sucursal_ifco TEXT"); } catch(e) { /* ya existe */ }

// ── Migración inline: hacer ifco_recepciones_proveedor.proveedor_id NULLABLE
// (para que las R22 sin proveedor asignado funcionen). Idempotente: solo corre si la columna es NOT NULL.
// Approach robusto: preservar SQL original literal y solo modificar la columna proveedor_id.
try {
  const cols = db.prepare("PRAGMA table_info(ifco_recepciones_proveedor)").all();
  const provCol = cols.find(function(c){ return c.name === 'proveedor_id'; });
  if (provCol && provCol.notnull === 1) {
    const tblRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='ifco_recepciones_proveedor'").get();
    const sqlOriginal = tblRow && tblRow.sql ? String(tblRow.sql) : '';
    if (!sqlOriginal) {
      console.warn('[IFCO] No se encontró SQL de ifco_recepciones_proveedor');
    } else {
      // Reemplazar la definición de proveedor_id quitando el NOT NULL.
      const sqlNew = sqlOriginal.replace(
        /proveedor_id\s+([A-Za-z]+)(\s+NOT\s+NULL)/i,
        'proveedor_id $1'
      );
      if (sqlNew === sqlOriginal) {
        console.warn('[IFCO] No se encontró NOT NULL en proveedor_id. SQL:', sqlOriginal.slice(0, 300));
      } else {
        console.log('[IFCO] Migrando: hacer proveedor_id NULLABLE en ifco_recepciones_proveedor');
        const idxs = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='ifco_recepciones_proveedor' AND sql IS NOT NULL").all();
        const colNames = cols.map(function(c){ return '"' + c.name + '"'; }).join(', ');
        const tx = db.transaction(function() {
          db.exec("ALTER TABLE ifco_recepciones_proveedor RENAME TO _old_recep_prov_v1");
          db.exec(sqlNew);
          db.exec("INSERT INTO ifco_recepciones_proveedor (" + colNames + ") SELECT " + colNames + " FROM _old_recep_prov_v1");
          db.exec("DROP TABLE _old_recep_prov_v1");
          for (const idx of idxs) {
            try { db.exec(idx.sql); } catch(e) { console.warn('[IFCO] No se pudo recrear índice', idx.name, ':', e.message); }
          }
        });
        tx();
        console.log('[IFCO] Migración OK: proveedor_id ahora es NULLABLE');
      }
    }
  }
} catch(e) {
  console.error('[IFCO] Error migrando proveedor_id NULLABLE:', e.message);
}

// ── Configuración OCR vía Claude API ───────────────────────────────────────
const OCR_ENABLED = String(process.env.IFCO_OCR_ENABLED || '').toLowerCase() === 'true';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';
const OCR_MODEL = MODELO_OCR;
// El cliente vive en servicios/ia.js, que es el único que llama. Acá queda sólo el
// portón: si la IA no está disponible, se contesta sin intentar.
async function _getAnthropic() {
  if (!OCR_ENABLED || !ANTHROPIC_API_KEY) return null;
  return hayIA() ? true : null;
}

// Prepara la imagen del remito para el OCR: la redimensiona server-side antes de mandarla.
// Haiku downscalea a 1568px lado largo igual, así que enviar el archivo crudo (hasta ~13MB en
// base64 con el límite de multer) es peso muerto que rompe el socket (ERR_STREAM_PREMATURE_CLOSE).
// 1568px + JPEG q80 = mismo detalle que ve el modelo, payload ~10-20× menor, y preserva la
// legibilidad del texto manuscrito del sellado. Si el resize falla (sharp ausente/imagen rara),
// hace fallback al archivo crudo → no rompe el flujo. Devuelve { dataB64, mediaType }.
async function _ocrImagenB64(filePath, fallbackMediaType) {
  const buf = fs.readFileSync(filePath);   // el caller captura errores de lectura
  try {
    const sharp = (await import('sharp')).default;
    const resized = await sharp(buf)
      .rotate()   // hornea la orientación EXIF (si no, al reencodear queda de costado y baja el OCR)
      .resize({ width: 1568, height: 1568, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return { dataB64: resized.toString('base64'), mediaType: 'image/jpeg' };
  } catch(reErr) {
    console.warn('[IFCO][OCR] resize falló, uso imagen cruda:', reErr.message);
    return { dataB64: buf.toString('base64'), mediaType: fallbackMediaType || 'image/jpeg' };
  }
}

// ── Lazy load de exceljs para parsear Excel de IFCO ──────────────────────
let _exceljsLib = null;
async function _getExcelJS() {
  if (_exceljsLib) return _exceljsLib;
  try {
    const mod = await import('exceljs');
    _exceljsLib = mod.default || mod;
    return _exceljsLib;
  } catch(e) {
    console.warn('[IFCO] Librería exceljs no disponible:', e.message);
    return null;
  }
}

// ── Helpers para consolidación con archivo IFCO ───────────────────────────
// Normaliza un N° de remito tomando los últimos 8 dígitos (key de match)
// Ejemplos: "00015-01508545" → "01508545"; "0015R01508545" → "01508545"
function _normalizarNumeroRemito(s) {
  if (s == null) return null;
  const digits = String(s).replace(/[^0-9]/g, '');
  if (digits.length < 8) return null;
  return digits.slice(-8);
}

// Número correlativo de un remito para los cálculos de talonario. Fuente unificada:
// n_remito_sg y, si está vacío (remitos viejos), fallback a n_remito_ifco. Toma la parte
// después del último guion (o el string completo) y la pasa a entero.
function _numTalonario(n_remito_sg, n_remito_ifco) {
  let s = (n_remito_sg != null && String(n_remito_sg).trim() !== '') ? String(n_remito_sg)
        : (n_remito_ifco != null ? String(n_remito_ifco) : '');
  if (!s) return null;
  const tail = s.indexOf('-') >= 0 ? s.slice(s.lastIndexOf('-') + 1) : s;
  const digits = tail.replace(/[^0-9]/g, '');
  return digits ? parseInt(digits, 10) : null;
}

// UNA DEVOLUCIÓN DE CAJAS. En el archivo de IFCO viene del lado de los egresos,
// con un número que NO tiene el formato de remito de despacho (no lleva la "R":
// "0008176103" contra "0015R01653325"). No es un despacho a un supermercado: son
// cajas que vuelven a IFCO, así que se anotan como un RETIRO EN NEGATIVO — el
// retiro es lo que sacamos de IFCO, y devolver lo baja.
//
// La regla vive acá y el backend la vuelve a aplicar antes de escribir: si el
// criterio lo decidiera el navegador, cualquiera podría pedir que se grabe un
// retiro negativo por algo que no es una devolución.
function _esDevolucionIfco(detalle) {
  return /devoluc/i.test(String(detalle || ''));
}

// Convierte el formato del archivo IFCO al formato canónico del sistema
// "0015R01508545" → "00015-01508545"
function _archivoANumeroSistema(s) {
  if (!s) return null;
  const m = String(s).trim().match(/^(\d+)R(\d+)$/);
  if (m) return m[1].padStart(5, '0') + '-' + m[2];
  return null;
}

// Matchea el "Detalle" del archivo IFCO contra las cadenas hardcoded del sistema
// Devuelve la cadena canónica o null si no matchea
function _matchCadenaIFCO(detalle) {
  if (!detalle) return null;
  const s = String(detalle).toLowerCase();
  if (s.includes('vea') || s.includes('cencosud')) return 'CENCOSUD';
  if (s.includes('carrefour'))                     return 'CARREFOUR (INC SA)';
  if (s.includes('coto'))                          return 'COTO';
  if (s.includes('dorinka') || s.includes('chango')) return 'CHANGO MAS (DORINKA)';
  if (s.includes('cooperativa obrera'))            return 'LA COOPERATIVA OBRERA';
  if (s.includes('anonima') || s.includes('anónima')) return 'LA ANONIMA';
  return null;
}

// Lee el valor "plano" de una celda de exceljs (puede venir como objeto, número, string o Date)
function _cellValue(cell) {
  if (!cell) return null;
  let v = cell.value;
  if (v == null) return null;
  // Fórmulas con resultado calculado
  if (typeof v === 'object' && v.result !== undefined) v = v.result;
  // Hyperlinks / rich text
  if (typeof v === 'object' && v.text !== undefined) v = v.text;
  if (typeof v === 'object' && Array.isArray(v.richText)) {
    v = v.richText.map(function(p){ return p.text||''; }).join('');
  }
  return v;
}

// Parsea el Excel de IFCO. Soporta dos formatos:
//   FORMATO VIEJO: hoja "Cronologico" con sección "Entregas a Cadenas" y columnas Fecha|N°|Cliente|Detalle|Entradas|Salidas
//   FORMATO NUEVO: hoja "Det. Cronologico" con header "Fecha doc|Nº Remito|cuenta|Detalle|INGRESOS|EGRESOS|STOCK"
async function _parsearExcelIFCO(buffer) {
  const ExcelJS = await _getExcelJS();
  if (!ExcelJS) throw new Error('Librería exceljs no disponible en el servidor');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  if (wb.worksheets.length === 0) throw new Error('El archivo no tiene hojas');

  // Probar las hojas en orden de probabilidad. Para cada una intentar primero formato viejo, después nuevo.
  // La detección la hace cada parser internamente; si no aplica, devuelve null.
  // Damos prioridad a la hoja cuyo nombre empiece con "cronologico" / "det. cronologico".
  const hojasOrdenadas = [];
  wb.eachSheet(function(sheet) {
    const n = sheet.name.toLowerCase();
    if (n.includes('cronologico')) hojasOrdenadas.unshift(sheet);
    else hojasOrdenadas.push(sheet);
  });

  const errores = [];
  for (const ws of hojasOrdenadas) {
    try {
      const r = _parsearFormatoNuevo(ws);
      if (r && (r.despachos.length + r.ingresos.length + r.r22.length) > 0) return r;
    } catch(e) { errores.push('[nuevo/'+ws.name+'] '+e.message); }
    try {
      const r = _parsearFormatoViejo(ws);
      if (r && r.despachos.length > 0) return r;
    } catch(e) { errores.push('[viejo/'+ws.name+'] '+e.message); }
  }
  throw new Error('No se pudo identificar el formato del Excel. Probá con otro archivo. Detalles: ' + errores.join(' | '));
}

// FORMATO NUEVO — header en alguna fila con columnas "Nº Remito" + "EGRESOS"
// Devuelve { despachos: [...], ingresos: [...], r22: [...] }
function _parsearFormatoNuevo(ws) {
  // Buscar la fila de header escaneando las primeras 30 filas
  let headerRow = -1;
  let cN = -1, cFecha = -1, cDet = -1, cEgresos = -1, cIngresos = -1;
  const maxScan = Math.min(30, ws.rowCount);
  for (let i = 1; i <= maxScan; i++) {
    const row = ws.getRow(i);
    let foundN = -1, foundEg = -1, foundIn = -1, foundFecha = -1, foundDet = -1;
    for (let c = 1; c <= ws.columnCount; c++) {
      const v = _cellValue(row.getCell(c));
      if (v == null) continue;
      const s = String(v).trim().toLowerCase();
      if (foundN < 0     && (s === 'nº remito' || s === 'n° remito' || s === 'no remito' || s === 'remito')) foundN = c;
      if (foundEg < 0    && s.startsWith('egreso'))                                                          foundEg = c;
      if (foundIn < 0    && s.startsWith('ingreso'))                                                         foundIn = c;
      if (foundFecha < 0 && (s === 'fecha doc' || s === 'fecha' || s.startsWith('fecha')))                   foundFecha = c;
      if (foundDet < 0   && s === 'detalle')                                                                 foundDet = c;
    }
    if (foundN > 0 && (foundEg > 0 || foundIn > 0)) {
      headerRow = i; cN = foundN; cEgresos = foundEg; cIngresos = foundIn;
      cFecha = foundFecha; cDet = foundDet;
      break;
    }
  }
  if (headerRow < 0) return null;

  const despachos = [], ingresos = [], r22 = [];
  // Totales brutos del Excel (suma directa de columnas INGRESOS y EGRESOS,
  // sin filtrar ajustes, IC, ni nada). Se usan para el balance agregado.
  let totalBrutoIngresos = 0;
  let totalBrutoEgresos  = 0;
  for (let i = headerRow + 1; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    const nRem = _cellValue(row.getCell(cN));
    if (!nRem) continue;
    const egr = cEgresos > 0 ? _cellValue(row.getCell(cEgresos)) : null;
    const ing = cIngresos > 0 ? _cellValue(row.getCell(cIngresos)) : null;
    const cantEgr = parseInt(egr) || 0;
    const cantIng = parseInt(ing) || 0;
    if (cantEgr <= 0 && cantIng <= 0) continue;
    // Sumar al total bruto ANTES de filtrar (ajustes, IC, etc se incluyen)
    totalBrutoIngresos += cantIng;
    totalBrutoEgresos  += cantEgr;

    const detalleVal = cDet > 0 ? _cellValue(row.getCell(cDet)) : null;
    const detalleStr = detalleVal ? String(detalleVal).trim() : '';
    if (/ajuste/i.test(detalleStr)) continue;
    const nRemStr = String(nRem).trim();
    if (/^IC[-\s]/i.test(nRemStr)) continue;
    if (!/\d{4,}/.test(nRemStr)) continue;
    const normalizado = _normalizarNumeroRemito(nRemStr);
    if (!normalizado) continue;

    let fechaIso = null;
    if (cFecha > 0) {
      const fv = _cellValue(row.getCell(cFecha));
      if (fv instanceof Date) fechaIso = fv.toISOString().slice(0,10);
      else if (fv != null) {
        const m = String(fv).match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
        if (m) {
          const yyyy = m[3].length === 2 ? '20' + m[3] : m[3];
          fechaIso = yyyy + '-' + m[2].padStart(2,'0') + '-' + m[1].padStart(2,'0');
        }
      }
    }
    const cant = cantEgr > 0 ? cantEgr : cantIng;
    const item = {
      n_remito_archivo:     nRemStr,
      n_remito_sistema:     _archivoANumeroSistema(nRemStr),
      n_remito_normalizado: normalizado,
      fecha:                fechaIso,
      cliente:              detalleStr || null,
      detalle:              detalleStr || null,
      cantidad:             cant,
      // El archivo trae DOS columnas, INGRESOS y EGRESOS, y hasta acá se sabía
      // de cuál venía cada fila — después se perdía y en pantalla no había
      // forma de saber si un renglón sumaba o restaba. Ahora viaja.
      direccion:            cantEgr > 0 ? 'egreso' : 'ingreso',
      es_devolucion:        _esDevolucionIfco(detalleStr)
    };

    // Clasificar la fila por contenido del detalle
    if (cantIng > 0) {
      // Cualquier INGRESO: si dice "Retiros de Cajas IFCO" es nuestro retiro propio,
      // sino lo tratamos como R22 (proveedor que compró cajones directo a IFCO).
      // Esto cubre casos como "De Expoverde S.A", "R22 ...", etc.
      if (/retiros?\s+de\s+cajas?\s+ifco/i.test(detalleStr)) {
        ingresos.push(item);
      } else {
        r22.push(item);
      }
    } else if (cantEgr > 0) {
      // Egreso explícito de R22 (raro): respetar
      if (/r22/i.test(detalleStr)) r22.push(item);
      else                         despachos.push(item);
    }
    // Filas que no encajan en ninguna categoría se ignoran silenciosamente
  }
  return { despachos: despachos, ingresos: ingresos, r22: r22, remitos: despachos /* compat */,
           totalBrutoIngresos: totalBrutoIngresos, totalBrutoEgresos: totalBrutoEgresos };
}

// FORMATO VIEJO — busca la sección "Entregas a Cadenas" como subtítulo
function _parsearFormatoViejo(ws) {
  let inicio = -1;
  ws.eachRow({ includeEmpty: true }, function(row, rowNumber) {
    if (inicio !== -1) return;
    const c0 = _cellValue(row.getCell(1));
    if (c0 && String(c0).trim().toLowerCase() === 'entregas a cadenas') {
      inicio = rowNumber + 1;
    }
  });
  if (inicio < 0) return null;

  const remitos = [];
  let vaciasSeguidas = 0;
  const ultimaFila = ws.rowCount;
  for (let i = inicio; i <= ultimaFila; i++) {
    const row = ws.getRow(i);
    const c0 = _cellValue(row.getCell(1));
    const c1 = _cellValue(row.getCell(2));
    const c2 = _cellValue(row.getCell(3));
    const c3 = _cellValue(row.getCell(4));
    const c4 = _cellValue(row.getCell(5));
    const c5 = _cellValue(row.getCell(6));

    const todasVacias = [c0,c1,c2,c3,c4,c5].every(function(v){ return v == null || String(v).trim() === ''; });
    if (todasVacias) {
      vaciasSeguidas++;
      if (vaciasSeguidas >= 3) break;
      continue;
    }
    vaciasSeguidas = 0;

    if (c0 && !c1 && typeof c0 === 'string' && !/^\d/.test(c0.toString().trim()) && !c0.toString().match(/\d{4}/)) {
      break;
    }
    if (!c1) continue;

    const nRemitoArchivo = String(c1).trim();
    const normalizado = _normalizarNumeroRemito(nRemitoArchivo);
    if (!normalizado) continue;

    let fechaIso = null;
    if (c0 instanceof Date) {
      fechaIso = c0.toISOString().slice(0, 10);
    } else if (c0 != null) {
      const txt = String(c0);
      const m = txt.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
      if (m) {
        const yyyy = m[3].length === 2 ? '20' + m[3] : m[3];
        fechaIso = yyyy + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
      }
    }

    const salidas = parseInt(c5 || 0);
    const entradas = parseInt(c4 || 0);
    const cantidad = salidas < 0 ? -salidas : (entradas || Math.abs(salidas));

    remitos.push({
      n_remito_archivo:    nRemitoArchivo,
      n_remito_sistema:    _archivoANumeroSistema(nRemitoArchivo),
      n_remito_normalizado: normalizado,
      fecha:               fechaIso,
      cliente:             c2 ? String(c2).trim() : null,
      detalle:             c3 ? String(c3).trim() : null,
      cantidad:            cantidad
    });
  }
  // Formato viejo: solo despachos. Devuelve mismo shape para compat con wizard.
  const totalEgrViejo = remitos.reduce(function(s, x){ return s + (parseInt(x.cantidad) || 0); }, 0);
  return { despachos: remitos, ingresos: [], r22: [], remitos: remitos,
           totalBrutoIngresos: 0, totalBrutoEgresos: totalEgrViejo };
}

const router = express.Router();

// ── Upload para escaneos del remito sellado ───────────────────────────────
const storage = multer.diskStorage({
  destination: function(req, file, cb) { cb(null, UPLOAD_DIR); },
  filename:    function(req, file, cb) {
    const ext = (path.extname(file.originalname || '') || '.jpg').toLowerCase();
    const tag = file.fieldname || 'remito';
    cb(null, tag + '_' + (req.params.id || 'x') + '_' + Date.now() + ext);
  }
});
const upload = multer({ storage: storage, limits: { fileSize: 5 * 1024 * 1024 } });

// ── Auth desde cookie (sigue patrón del resto del panel) ──────────────────
function getUser(req) {
  try {
    const cookie = req.cookies && req.cookies.lnb_user;
    if (!cookie) return null;
    return JSON.parse(cookie);
  } catch(e) { return null; }
}
function requireAuth(req, res, next) {
  const u = getUser(req);
  if (!u) return res.status(401).json({ error: 'No autenticado' });
  req.user = u;
  next();
}

// ────── RUTAS PÚBLICAS (sin auth) ──────
// Generador de token random para aceptación digital de remitos
function _genTokenAceptacion() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 24; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// Helper de escape HTML
function _esc(s) {
  if (s == null) return '';
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Helper de fecha en español
function _fechaEs(s) {
  if (!s) return '';
  try {
    const d = parsearFechaLocal(s);   // una fecha sola se lee como medianoche de acá, no de Greenwich
    return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch(_) { return s; }
}
function _fechaCortaEs(s) {
  if (!s) return '';
  try {
    const d = parsearFechaLocal(s);   // una fecha sola se lee como medianoche de acá, no de Greenwich
    return d.toLocaleDateString('es-AR') + ' ' + d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  } catch(_) { return s; }
}

// Renderiza la vista pública del remito (HTML standalone que el proveedor abre desde WhatsApp)
function _renderRemitoPublico(envio) {
  const yaAceptado = !!envio.aceptado_en;
  const cantidad   = parseInt(envio.cantidad_enviada) || 0;
  const saldoTotal = envio.saldo_total != null ? envio.saldo_total : cantidad;

  const banner = yaAceptado
    ? `<div class="banner banner-ok">
         <div class="banner-tit">✓ Recepción confirmada</div>
         <div class="banner-bod">
           <b>${_esc(envio.aceptado_por_nombre)}</b> · DNI ${_esc(envio.aceptado_por_dni)}<br>
           ${_esc(_fechaCortaEs(envio.aceptado_en))} hs
         </div>
       </div>`
    : `<div class="banner banner-pend">
         <div class="banner-tit">⏳ Pendiente de confirmación</div>
         <div class="banner-bod">Completá tus datos abajo para confirmar la recepción de los cajones.</div>
       </div>`;

  const formAceptacion = yaAceptado ? '' : `
    <div class="firma-box">
      <div class="firma-tit">✏️ Confirmar recepción</div>
      <div class="campo">
        <label>Tu nombre y apellido</label>
        <input id="f-nombre" type="text" placeholder="Ej: Juan Pérez" autocomplete="name">
      </div>
      <div class="campo">
        <label>DNI</label>
        <input id="f-dni" type="text" inputmode="numeric" placeholder="Ej: 28456789" autocomplete="off">
      </div>
      <button id="btn-aceptar" onclick="aceptar()">✓ Confirmar recepción de ${cantidad} cajón${cantidad === 1 ? '' : 'es'}</button>
      <div id="msg-error" class="msg-error"></div>
    </div>
    <div class="aviso-resp">
      <b>Importante:</b> Al confirmar, asumís responsabilidad sobre los cajones IFCO recibidos hasta su devolución a SAN GERÓNIMO SA. Cada cajón perdido tiene un costo económico para la empresa.
    </div>`;

  const esTraspaso = !!envio.origen_proveedor_id;
  const proveedorBlock =
    `<div class="campo-box span2">
       <div class="campo-lbl">${esTraspaso ? 'Galpón Destino (vos)' : 'Proveedor'}</div>
       <div class="campo-val"><b>${_esc(envio.proveedor_nombre || '?')}</b></div>
       ${envio.proveedor_razon ? '<div class="campo-sub">' + _esc(envio.proveedor_razon) + '</div>' : ''}
       ${envio.proveedor_cuit  ? '<div class="campo-sub">CUIT: ' + _esc(envio.proveedor_cuit) + '</div>' : ''}
     </div>` +
    (esTraspaso ?
      `<div class="campo-box span2" style="background:#eff6ff;border-color:#93c5fd">
         <div class="campo-lbl" style="color:#1e40af">🔄 Remitente (otro galpón)</div>
         <div class="campo-val"><b>${_esc(envio.origen_proveedor_nombre || '?')}</b></div>
         ${envio.origen_proveedor_razon ? '<div class="campo-sub">' + _esc(envio.origen_proveedor_razon) + '</div>' : ''}
         <div class="campo-sub" style="margin-top:4px">Traspaso entre galpones autorizado por SG. Confirmando esta recepción, los cajones quedan a tu cargo.</div>
       </div>` : '');

  return `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Remito ${_esc(envio.n_remito_interno)} — SAN GERÓNIMO SA</title>
<style>
  *{box-sizing:border-box}
  body{font-family:'Segoe UI',-apple-system,'Helvetica Neue',Arial,sans-serif;margin:0;background:#f3f4f6;color:#111;font-size:14px;line-height:1.5}
  .wrap{max-width:600px;margin:0 auto;background:#fff;min-height:100vh;padding:20px;box-shadow:0 0 12px rgba(0,0,0,.05)}
  @media (min-width:640px){ .wrap{margin:20px auto;border-radius:10px;min-height:auto} }
  .head{display:flex;align-items:flex-start;justify-content:space-between;border-bottom:2px solid #1e3a5f;padding-bottom:14px;margin-bottom:16px;gap:12px;flex-wrap:wrap}
  .head-left{display:flex;align-items:center;gap:10px}
  .head-logo{height:42px;width:auto}
  .head-tit{font-size:15px;font-weight:600;color:#1e3a5f;margin:0;line-height:1.2}
  .head-sub{font-size:11px;color:#666;margin-top:2px}
  .head-num{font-family:monospace;font-size:18px;font-weight:600;color:#1e3a5f}
  .head-fecha{font-size:11px;color:#666;text-align:right;margin-top:2px}
  .banner{padding:14px 16px;border-radius:8px;margin-bottom:16px}
  .banner-ok{background:#dcfce7;border:1px solid #16a34a}
  .banner-ok .banner-tit{color:#14532d;font-weight:600;font-size:14px}
  .banner-ok .banner-bod{color:#166534;font-size:13px;margin-top:4px;line-height:1.5}
  .banner-pend{background:#fef3c7;border:1px solid #f59e0b}
  .banner-pend .banner-tit{color:#78350f;font-weight:600;font-size:14px}
  .banner-pend .banner-bod{color:#92400e;font-size:13px;margin-top:4px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px}
  .span2{grid-column:span 2}
  .campo-box{border:1px solid #d1d5db;border-radius:6px;padding:10px 12px}
  .campo-lbl{font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-bottom:3px}
  .campo-val{font-size:14px}
  .campo-sub{font-size:11px;color:#6b7280;margin-top:2px}
  .campo-big{background:#f9fafb}
  .campo-big .campo-val{font-size:24px;font-weight:600;font-variant-numeric:tabular-nums}
  .saldo-box{background:#fef3c7;border:2px solid #f59e0b;border-radius:6px;padding:12px 14px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:8px}
  .saldo-lbl{font-size:11px;color:#92400e;text-transform:uppercase;letter-spacing:.05em}
  .saldo-sub{font-size:10px;color:#92400e;margin-top:2px}
  .saldo-val{font-size:28px;font-weight:700;color:#92400e;font-variant-numeric:tabular-nums}
  .firma-box{background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:14px;margin-bottom:14px}
  .firma-tit{font-size:13px;font-weight:600;color:#166534;text-transform:uppercase;letter-spacing:.05em;margin-bottom:10px}
  .campo{margin-bottom:10px}
  .campo label{display:block;font-size:11px;color:#6b7280;text-transform:uppercase;margin-bottom:4px}
  .campo input{width:100%;padding:10px 12px;font-size:15px;border:1px solid #d1d5db;border-radius:6px;background:#fff;font-family:inherit}
  .campo input:focus{outline:none;border-color:#16a34a;box-shadow:0 0 0 2px rgba(22,163,74,.15)}
  #btn-aceptar{width:100%;background:#16a34a;color:#fff;border:none;padding:13px;border-radius:6px;font-weight:600;font-size:15px;cursor:pointer;font-family:inherit;margin-top:4px}
  #btn-aceptar:hover{background:#15803d}
  #btn-aceptar:disabled{background:#9ca3af;cursor:wait}
  .msg-error{color:#991b1b;font-size:12px;margin-top:8px;text-align:center;min-height:14px}
  .aviso-resp{font-size:12px;line-height:1.5;color:#78350f;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;padding:10px 12px;margin-bottom:14px}
  .pie{font-size:11px;color:#9ca3af;text-align:center;margin-top:24px;padding-top:16px;border-top:1px solid #e5e7eb}
</style>
</head><body>
<div class="wrap">

  <div class="head">
    <div class="head-left">
      <img src="/static/logo.jpg" alt="SAN GERÓNIMO SA" class="head-logo" onerror="this.style.display='none'">
      <div>
        <div class="head-tit">SAN GERÓNIMO SA</div>
        <div class="head-sub">Remito de envío de cajones IFCO</div>
      </div>
    </div>
    <div>
      <div class="head-num">${_esc(envio.n_remito_interno)}</div>
      <div class="head-fecha">${_esc(_fechaEs(envio.fecha_envio))}</div>
    </div>
  </div>

  ${banner}

  <div class="grid">
    ${proveedorBlock}
    <div class="campo-box campo-big span2">
      <div class="campo-lbl">Cantidad de cajones de este envío</div>
      <div class="campo-val">${cantidad}</div>
    </div>
    ${envio.notas ? '<div class="campo-box span2"><div class="campo-lbl">Notas</div><div class="campo-val">' + _esc(envio.notas) + '</div></div>' : ''}
  </div>

  <div class="saldo-box">
    <div>
      <div class="saldo-lbl">Saldo total bajo tu responsabilidad</div>
      <div class="saldo-sub">cajones IFCO sin devolver, incluyendo este envío</div>
    </div>
    <div class="saldo-val">${saldoTotal}</div>
  </div>

  ${formAceptacion}

  <div class="pie">
    Este link es la constancia oficial. Podés volver a abrirlo cuando quieras.<br>
    SAN GERÓNIMO SA
  </div>
</div>
${yaAceptado ? '' : `
<script>
async function aceptar() {
  const nombre = document.getElementById('f-nombre').value.trim();
  const dni    = document.getElementById('f-dni').value.trim().replace(/\\D/g, '');
  const err    = document.getElementById('msg-error');
  err.textContent = '';
  if (!nombre || nombre.length < 3) { err.textContent = 'Ingresá tu nombre completo'; return; }
  if (!dni || dni.length < 7)        { err.textContent = 'DNI inválido'; return; }
  const btn = document.getElementById('btn-aceptar');
  btn.disabled = true; btn.textContent = 'Confirmando…';
  try {
    const r = await fetch(window.location.pathname + '/aceptar' + window.location.search, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, dni })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status));
    location.reload();
  } catch(e) {
    err.textContent = 'Error: ' + e.message;
    btn.disabled = false;
    btn.textContent = '✓ Confirmar recepción';
  }
}
</script>`}
</body></html>`;
}

// GET público: ver remito (con o sin token, validamos)
router.get('/r/:numero', function(req, res) {
  const numero = req.params.numero;
  const token  = req.query.t;
  if (!token) return res.status(404).type('text/html').send('<h1>Remito no encontrado</h1>');

  const envio = db.prepare(`
    SELECT e.*, p.nombre AS proveedor_nombre, p.razon_social AS proveedor_razon, p.cuit AS proveedor_cuit,
           porig.nombre AS origen_proveedor_nombre, porig.razon_social AS origen_proveedor_razon
    FROM ifco_envios_proveedor e
    LEFT JOIN proveedores p ON p.id = e.proveedor_id
    LEFT JOIN proveedores porig ON porig.id = e.origen_proveedor_id
    WHERE e.n_remito_interno = ? AND e.aceptacion_token = ? AND e.eliminado_en IS NULL
  `).get(numero, token);

  if (!envio) return res.status(404).type('text/html').send('<h1>Remito no encontrado</h1><p>El link es inválido o el remito fue eliminado.</p>');

  // Calcular saldo total del proveedor (sumar todos los envíos pendientes/parciales)
  try {
    const saldoRow = db.prepare(`
      SELECT COALESCE(SUM(cantidad_enviada), 0) AS enviado,
             COALESCE(SUM(CASE WHEN estado='recibido' THEN cantidad_recibida WHEN estado='parcial' THEN cantidad_recibida ELSE 0 END), 0) AS recibido
      FROM ifco_envios_proveedor
      WHERE proveedor_id = ? AND eliminado_en IS NULL
    `).get(envio.proveedor_id);
    envio.saldo_total = (saldoRow.enviado || 0) - (saldoRow.recibido || 0);
  } catch(_) { envio.saldo_total = envio.cantidad_enviada; }

  // Marcar como visto (si nunca fue visto)
  if (!envio.visto_en) {
    try {
      db.prepare("UPDATE ifco_envios_proveedor SET visto_en = ? WHERE id = ?")
        .run(new Date().toISOString(), envio.id);
    } catch(_){}
  }
  res.type('text/html').send(_renderRemitoPublico(envio));
});

// POST público: confirmar recepción
router.post('/r/:numero/aceptar', express.json(), function(req, res) {
  const numero = req.params.numero;
  const token  = req.query.t;
  const d      = req.body || {};
  if (!token)        return res.status(404).json({ error: 'Link inválido' });
  if (!d.nombre || String(d.nombre).trim().length < 3) return res.status(400).json({ error: 'Nombre inválido' });
  if (!d.dni    || String(d.dni).replace(/\D/g, '').length < 7) return res.status(400).json({ error: 'DNI inválido' });

  const envio = db.prepare(`
    SELECT id, aceptado_en FROM ifco_envios_proveedor
    WHERE n_remito_interno = ? AND aceptacion_token = ? AND eliminado_en IS NULL
  `).get(numero, token);
  if (!envio) return res.status(404).json({ error: 'Link inválido' });
  if (envio.aceptado_en) return res.status(400).json({ error: 'Este remito ya fue aceptado anteriormente' });

  const ip = (req.headers['x-forwarded-for'] || req.connection.remoteAddress || '').split(',')[0].trim();
  const ua = req.headers['user-agent'] || '';
  try {
    db.prepare(`
      UPDATE ifco_envios_proveedor
      SET aceptado_en = ?, aceptado_por_nombre = ?, aceptado_por_dni = ?,
          aceptado_ip = ?, aceptado_user_agent = ?
      WHERE id = ?
    `).run(
      new Date().toISOString(),
      String(d.nombre).trim(),
      String(d.dni).replace(/\D/g, ''),
      ip || null, ua || null,
      envio.id
    );
    res.json({ ok: true });
  } catch(e) {
    console.error('[IFCO][aceptar]:', e);
    res.status(500).json({ error: e.message });
  }
});

router.use(requireAuth);

// Verifica si el usuario puede acceder a los movimientos de un depósito específico.
// - Admin (rol='admin') o sin depósito asignado: acceso total.
// - Usuario con depósito asignado: solo puede ver el suyo.
// Devuelve null si tiene acceso, o un mensaje de error si no.
function _verificarAccesoDeposito(u, deposito_tipo, proveedor_id) {
  if (!u) return 'No autenticado';
  if (u.rol === 'admin') return null;
  if (!u.deposito_tipo) return null; // usuarios sin depósito asignado se tratan como internos/admin
  if (deposito_tipo === 'proveedor') {
    if (u.deposito_tipo !== 'proveedor' || u.deposito_proveedor_id !== proveedor_id) {
      return 'No tenés acceso a los movimientos de este proveedor';
    }
  } else if (deposito_tipo === 'san_geronimo') {
    if (u.deposito_tipo !== 'san_geronimo') {
      return 'No tenés acceso a los movimientos de San Gerónimo';
    }
  }
  return null;
}

// ════════════════════════════════════════════════════════════════════════════
// TALONARIOS
// ════════════════════════════════════════════════════════════════════════════

router.get('/talonarios', function(req, res) {
  // Ordenamos por el último uso (fecha del despacho más reciente que usó cada talonario).
  // Los que tienen movimiento reciente van arriba. Si nunca se usaron, se ordenan
  // por fecha de creación. Los inactivos siempre quedan al final.
  const rows = db.prepare(`
    SELECT t.*,
      p.nombre AS proveedor_nombre,
      (SELECT COUNT(*) FROM ifco_remitos_super r WHERE r.talonario_id = t.id AND r.eliminado_en IS NULL) AS usados_count,
      (SELECT COUNT(*) FROM ifco_numeros_anulados a WHERE a.talonario_id = t.id) AS anulados_count,
      (SELECT MAX(r.creado_en) FROM ifco_remitos_super r WHERE r.talonario_id = t.id AND r.eliminado_en IS NULL) AS ultimo_uso_en
    FROM ifco_talonarios t
    LEFT JOIN proveedores p ON p.id = t.proveedor_id
    ORDER BY t.activo DESC,
             (ultimo_uso_en IS NULL) ASC,
             ultimo_uso_en DESC,
             t.creado_en DESC
  `).all();

  // Campos derivados por talonario (sin migrar schema), que la grilla del front ya espera:
  // disponibles, consumo %, próximo N°, CAI restante y salteos. El número del remito se parsea
  // de una fuente unificada (n_remito_sg con fallback a n_remito_ifco) en TODOS los cálculos.
  const stmtNums = db.prepare(`
    SELECT n_remito_sg, n_remito_ifco
    FROM ifco_remitos_super
    WHERE talonario_id = ? AND eliminado_en IS NULL
  `);
  const stmtAnulados = db.prepare(`
    SELECT numero AS num FROM ifco_numeros_anulados WHERE talonario_id = ?
  `);
  rows.forEach(function(t){
    const total = (t.numero_hasta - t.numero_desde + 1);
    // Disponibles / consumo: según la cantidad de remitos emitidos (usados_count).
    t.disponibles = Math.max(0, total - (t.usados_count || 0));
    t.consumo_pct = total > 0 ? Math.round((t.usados_count || 0) / total * 100) : 0;
    t.agotado = t.disponibles === 0;
    t.pocos_remitos = t.disponibles > 0 && t.disponibles < 100;
    // CAI: días hasta el vencimiento.
    t.dias_cai = t.vto_cai ? Math.floor((new Date(t.vto_cai) - new Date()) / 86400000) : null;
    t.cai_alerta = t.dias_cai !== null && t.dias_cai < 60;
    try {
      const usados = stmtNums.all(t.id)
        .map(function(r){ return _numTalonario(r.n_remito_sg, r.n_remito_ifco); })
        .filter(function(n){ return Number.isInteger(n); });
      const anulados = stmtAnulados.all(t.id).map(function(r){ return r.num; }).filter(function(n){ return Number.isInteger(n); });
      const usadosSet = new Set(usados.concat(anulados));
      // Salteos: números entre el mínimo y el máximo emitido que no figuran emitidos ni anulados.
      if (usados.length === 0) { t.salteos_count = 0; t.salteos_sample = []; }
      else {
        const minU = Math.min.apply(null, usados);
        const maxU = Math.max.apply(null, usados);
        const salteos = [];
        for (let n = minU; n <= maxU; n++) { if (!usadosSet.has(n)) salteos.push(n); }
        t.salteos_count = salteos.length;
        t.salteos_sample = salteos.slice(0, 50);
        t.salteos_rango = { min: minU, max: maxU };
      }
    } catch(e) {
      console.warn('[IFCO][talonarios][calc]', t.id, e.message);
      t.salteos_count = 0;
      t.salteos_sample = [];
    }
  });

  res.json(rows);
});

router.get('/talonarios/activo', function(req, res) {
  // Filtro por dueño:
  //   ?dueno=san_geronimo  → activo de SG
  //   ?proveedor_id=X      → activo asignado a ese proveedor
  //   sin params           → primer activo (compatibilidad)
  const dueno = req.query.dueno;
  const provId = req.query.proveedor_id ? parseInt(req.query.proveedor_id) : null;
  let q = "SELECT t.*, p.nombre AS proveedor_nombre FROM ifco_talonarios t LEFT JOIN proveedores p ON p.id = t.proveedor_id WHERE t.activo = 1";
  const params = [];
  if (dueno === 'san_geronimo') {
    q += " AND t.dueno_tipo = 'san_geronimo'";
  } else if (provId) {
    q += " AND t.dueno_tipo = 'proveedor' AND t.proveedor_id = ?";
    params.push(provId);
  }
  q += " ORDER BY t.creado_en DESC LIMIT 1";
  const t = db.prepare(q).get(...params);
  if (!t) return res.json({ talonario: null, proximo: null, disponibles: 0 });
  res.json(_calcInfoTalonario(t));
});

// /talonarios/activos — TODOS los activos del dueño (no solo el primero), cada uno con su info de próximo número
router.get('/talonarios/activos', function(req, res) {
  const dueno = req.query.dueno;
  const provId = req.query.proveedor_id ? parseInt(req.query.proveedor_id) : null;
  let q = "SELECT t.*, p.nombre AS proveedor_nombre FROM ifco_talonarios t LEFT JOIN proveedores p ON p.id = t.proveedor_id WHERE t.activo = 1";
  const params = [];
  if (dueno === 'san_geronimo') {
    q += " AND t.dueno_tipo = 'san_geronimo'";
  } else if (provId) {
    q += " AND t.dueno_tipo = 'proveedor' AND t.proveedor_id = ?";
    params.push(provId);
  }
  q += " ORDER BY t.serie ASC, t.id ASC";
  const ts = db.prepare(q).all(...params);
  res.json(ts.map(_calcInfoTalonario));
});

// Helper: calcula próximo número, disponibles, etc para un talonario dado
function _calcInfoTalonario(t) {
  const ultimo = db.prepare(`
    SELECT n_remito_ifco FROM ifco_remitos_super
    WHERE talonario_id = ? AND eliminado_en IS NULL ORDER BY id DESC LIMIT 1
  `).get(t.id);
  let proximoNum = t.numero_desde;
  if (ultimo) {
    const m = String(ultimo.n_remito_ifco).match(/-(\d+)$/);
    if (m) proximoNum = parseInt(m[1], 10) + 1;
  }
  const agotado = proximoNum > t.numero_hasta;
  const disponibles = agotado ? 0 : (t.numero_hasta - proximoNum + 1);
  const proximoStr = agotado ? null : (t.serie + '-' + String(proximoNum).padStart(8, '0'));
  let dias_cai = null;
  if (t.vto_cai) {
    dias_cai = Math.floor((new Date(t.vto_cai) - new Date()) / (1000*60*60*24));
  }
  return {
    talonario: t,
    proximo: proximoStr,
    proximo_num: agotado ? null : proximoNum,
    disponibles: disponibles,
    agotado: agotado,
    dias_cai: dias_cai,
    cai_alerta: dias_cai !== null && dias_cai < 60,
    pocos_remitos: disponibles > 0 && disponibles < 100
  };
}

// Endpoint viejo compat (lo dejamos como wrapper aunque el cuerpo ahora vive en _calcInfoTalonario):
// (sin endpoint legacy adicional — la API queda con /talonarios/activo y /talonarios/activos)

router.post('/talonarios', function(req, res) {
  const d = req.body || {};
  if (!d.serie || !d.numero_desde || !d.numero_hasta) {
    return res.status(400).json({ error: 'Faltan datos obligatorios (serie, rango)' });
  }
  if (parseInt(d.numero_hasta) < parseInt(d.numero_desde)) {
    return res.status(400).json({ error: 'numero_hasta debe ser mayor o igual a numero_desde' });
  }
  // Dueño
  const dueno_tipo = (d.dueno_tipo === 'proveedor') ? 'proveedor' : 'san_geronimo';
  let proveedor_id = null;
  if (dueno_tipo === 'proveedor') {
    proveedor_id = parseInt(d.proveedor_id) || null;
    if (!proveedor_id) return res.status(400).json({ error: 'Si el talonario lo administra un proveedor, hay que indicar cuál' });
    const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(proveedor_id);
    if (!exProv) return res.status(400).json({ error: 'Proveedor inexistente' });
  }
  // Múltiples talonarios activos por dueño están permitidos. El usuario elige cuál usar al despachar.
  const r = db.prepare(`
    INSERT INTO ifco_talonarios (serie, numero_desde, numero_hasta, cai, vto_cai, activo, notas, dueno_tipo, proveedor_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(d.serie, parseInt(d.numero_desde), parseInt(d.numero_hasta),
         d.cai || null, d.vto_cai || null, d.activo ? 1 : 0, d.notas || null,
         dueno_tipo, proveedor_id);
  // Log inicial: creación con su dueño
  db.prepare(`
    INSERT INTO ifco_talonarios_log
      (talonario_id, dueno_anterior_tipo, dueno_anterior_id, dueno_nuevo_tipo, dueno_nuevo_id, usuario_id, notas)
    VALUES (?, NULL, NULL, ?, ?, ?, 'Alta del talonario')
  `).run(r.lastInsertRowid, dueno_tipo, proveedor_id, req.user.id || null);
  res.json({ id: r.lastInsertRowid });
});

// IMPORTAR talonarios masivamente (carga histórica) + backfill de despachos viejos.
// Recibe { items: [{serie, numero_desde, numero_hasta, cai?, vto_cai?, activo?, notas?, dueno_tipo?, proveedor_id?}, ...] }
// Por cada talonario que se inserta, vincula automáticamente los despachos existentes
// que matchean por serie + número en rango (y mismo dueño).
router.post('/talonarios/import', express.json({ limit: '2mb' }), function(req, res) {
  if (!req.user || req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Solo admin puede importar talonarios masivamente' });
  }
  const items = (req.body && Array.isArray(req.body.items)) ? req.body.items : [];
  if (items.length === 0) return res.status(400).json({ error: 'No hay items para importar' });
  if (items.length > 500) return res.status(400).json({ error: 'Demasiados items en una sola importación (máx 500)' });

  const result = {
    total: items.length,
    creados: 0,
    duplicados: 0,
    errores: [],
    vinculados_despachos: 0,
    detalle: []
  };

  const insTal = db.prepare(`
    INSERT INTO ifco_talonarios (serie, numero_desde, numero_hasta, cai, vto_cai, activo, notas, dueno_tipo, proveedor_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insLog = db.prepare(`
    INSERT INTO ifco_talonarios_log
      (talonario_id, dueno_anterior_tipo, dueno_anterior_id, dueno_nuevo_tipo, dueno_nuevo_id, usuario_id, notas)
    VALUES (?, NULL, NULL, ?, ?, ?, 'Importación histórica masiva')
  `);
  const checkDup = db.prepare(`
    SELECT id FROM ifco_talonarios
    WHERE serie = ? AND numero_desde = ? AND numero_hasta = ? AND dueno_tipo = ?
      AND ((proveedor_id IS NULL AND ? IS NULL) OR proveedor_id = ?)
  `);

  // Backfill: actualiza ifco_remitos_super donde talonario_id IS NULL y matchea
  const backfillSG = db.prepare(`
    UPDATE ifco_remitos_super
    SET talonario_id = ?
    WHERE talonario_id IS NULL
      AND eliminado_en IS NULL
      AND origen = 'san_geronimo'
      AND substr(n_remito_ifco, 1, instr(n_remito_ifco, '-') - 1) = ?
      AND CAST(substr(n_remito_ifco, instr(n_remito_ifco, '-') + 1) AS INTEGER) BETWEEN ? AND ?
  `);
  const backfillProv = db.prepare(`
    UPDATE ifco_remitos_super
    SET talonario_id = ?
    WHERE talonario_id IS NULL
      AND eliminado_en IS NULL
      AND origen = 'proveedor_directo'
      AND proveedor_origen_id = ?
      AND substr(n_remito_ifco, 1, instr(n_remito_ifco, '-') - 1) = ?
      AND CAST(substr(n_remito_ifco, instr(n_remito_ifco, '-') + 1) AS INTEGER) BETWEEN ? AND ?
  `);

  const tx = db.transaction(function(items) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i] || {};
      const idx = i + 1;

      // Validaciones
      const serie = item.serie ? String(item.serie).trim() : '';
      if (!serie) { result.errores.push({ fila: idx, error: 'Falta serie' }); continue; }
      const desde = parseInt(item.numero_desde);
      const hasta = parseInt(item.numero_hasta);
      if (isNaN(desde) || isNaN(hasta)) { result.errores.push({ fila: idx, error: 'numero_desde / numero_hasta inválidos' }); continue; }
      if (hasta < desde)               { result.errores.push({ fila: idx, error: 'numero_hasta < numero_desde' }); continue; }

      const dueno_tipo = (item.dueno_tipo === 'proveedor') ? 'proveedor' : 'san_geronimo';
      let proveedor_id = null;
      if (dueno_tipo === 'proveedor') {
        proveedor_id = parseInt(item.proveedor_id) || null;
        if (!proveedor_id) { result.errores.push({ fila: idx, error: 'Falta proveedor_id (dueno=proveedor)' }); continue; }
        const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(proveedor_id);
        if (!exProv) { result.errores.push({ fila: idx, error: 'Proveedor inexistente: ' + proveedor_id }); continue; }
      }

      // Duplicado exacto?
      const dup = checkDup.get(serie, desde, hasta, dueno_tipo, proveedor_id, proveedor_id);
      if (dup) { result.duplicados++; continue; }

      // Insertar
      const rIns = insTal.run(
        serie, desde, hasta,
        item.cai || null,
        item.vto_cai || null,
        item.activo ? 1 : 0,
        item.notas || null,
        dueno_tipo,
        proveedor_id
      );
      const newId = rIns.lastInsertRowid;
      result.creados++;
      try { insLog.run(newId, dueno_tipo, proveedor_id, (req.user && req.user.id) || null); } catch(_){}

      // Backfill de despachos viejos (ya cargados sin talonario_id)
      let vinculados = 0;
      try {
        if (dueno_tipo === 'san_geronimo') {
          vinculados = backfillSG.run(newId, serie, desde, hasta).changes || 0;
        } else {
          vinculados = backfillProv.run(newId, proveedor_id, serie, desde, hasta).changes || 0;
        }
      } catch(e) {
        console.error('[IFCO][import backfill]:', e.message);
      }
      result.vinculados_despachos += vinculados;
      result.detalle.push({ id: newId, serie, desde, hasta, dueno_tipo, proveedor_id, vinculados });
    }
  });

  try {
    tx(items);
    res.json(result);
  } catch(e) {
    console.error('[IFCO][talonarios/import]:', e);
    res.status(500).json({ error: e.message });
  }
});

router.patch('/talonarios/:id', function(req, res) {
  const d = req.body || {};
  const id = req.params.id;
  const actual = db.prepare("SELECT * FROM ifco_talonarios WHERE id = ?").get(id);
  if (!actual) return res.status(404).json({ error: 'Talonario no encontrado' });

  // Si quieren editar serie/rango, validar que no tenga remitos asociados
  const quiereEditarRango = (d.serie !== undefined || d.numero_desde !== undefined || d.numero_hasta !== undefined);
  if (quiereEditarRango) {
    const usado = db.prepare("SELECT COUNT(*) as n FROM ifco_remitos_super WHERE talonario_id = ?").get(id);
    if (usado.n > 0) return res.status(400).json({ error: 'No se puede editar serie/rango: el talonario tiene ' + usado.n + ' remito(s) asociados.' });
    // Si vienen ambos, validar
    const nd = d.numero_desde !== undefined ? parseInt(d.numero_desde) : actual.numero_desde;
    const nh = d.numero_hasta !== undefined ? parseInt(d.numero_hasta) : actual.numero_hasta;
    if (nh < nd) return res.status(400).json({ error: 'numero_hasta debe ser ≥ numero_desde' });
  }

  // Múltiples talonarios activos por dueño permitidos: NO se desactivan otros automáticamente.
  const sets = [], params = { id };
  if (d.serie         !== undefined) { sets.push("serie = @serie");                 params.serie         = d.serie; }
  if (d.numero_desde  !== undefined) { sets.push("numero_desde = @numero_desde");   params.numero_desde  = parseInt(d.numero_desde); }
  if (d.numero_hasta  !== undefined) { sets.push("numero_hasta = @numero_hasta");   params.numero_hasta  = parseInt(d.numero_hasta); }
  if (d.activo        !== undefined) { sets.push("activo = @activo");               params.activo        = d.activo ? 1 : 0; }
  if (d.cai           !== undefined) { sets.push("cai = @cai");                     params.cai           = d.cai; }
  if (d.vto_cai       !== undefined) { sets.push("vto_cai = @vto_cai");             params.vto_cai       = d.vto_cai; }
  if (d.notas         !== undefined) { sets.push("notas = @notas");                 params.notas         = d.notas; }
  if (sets.length === 0) return res.json({ ok: true });
  db.prepare(`UPDATE ifco_talonarios SET ${sets.join(", ")} WHERE id = @id`).run(params);
  res.json({ ok: true });
});

// Transferir un talonario a otro dueño (SG ↔ Proveedor o entre proveedores)
router.post('/talonarios/:id/transferir', function(req, res) {
  const id = req.params.id;
  const d = req.body || {};
  const actual = db.prepare("SELECT * FROM ifco_talonarios WHERE id = ?").get(id);
  if (!actual) return res.status(404).json({ error: 'Talonario no encontrado' });

  const nuevo_tipo = (d.dueno_tipo === 'proveedor') ? 'proveedor' : 'san_geronimo';
  let nuevo_prov_id = null;
  if (nuevo_tipo === 'proveedor') {
    nuevo_prov_id = parseInt(d.proveedor_id) || null;
    if (!nuevo_prov_id) return res.status(400).json({ error: 'Indicá el proveedor destino' });
    const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(nuevo_prov_id);
    if (!exProv) return res.status(400).json({ error: 'Proveedor destino inexistente' });
  }
  // Si el destino es igual al origen, no hacemos nada
  if (actual.dueno_tipo === nuevo_tipo && (actual.proveedor_id || null) === (nuevo_prov_id || null)) {
    return res.status(400).json({ error: 'El destino es igual al origen' });
  }

  const tx = db.transaction(() => {
    // Transferir cambia SOLO el dueño: el talonario se sigue trackeando en todos los galpones,
    // no se apaga (el estado Activo/Agotado/Inactivo se deriva del consumo y del flag manual).
    db.prepare("UPDATE ifco_talonarios SET dueno_tipo = ?, proveedor_id = ? WHERE id = ?")
      .run(nuevo_tipo, nuevo_prov_id, id);
    db.prepare(`
      INSERT INTO ifco_talonarios_log
        (talonario_id, dueno_anterior_tipo, dueno_anterior_id, dueno_nuevo_tipo, dueno_nuevo_id, usuario_id, notas)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, actual.dueno_tipo, actual.proveedor_id || null,
           nuevo_tipo, nuevo_prov_id, req.user.id || null, d.notas || null);
  });
  tx();
  res.json({ ok: true });
});

// Detalle del talonario: estado de cada n° del rango
router.get('/talonarios/:id', function(req, res) {
  const t = db.prepare(`
    SELECT t.*, p.nombre AS proveedor_nombre,
           (SELECT COUNT(*) FROM ifco_remitos_super r WHERE r.talonario_id = t.id AND r.eliminado_en IS NULL) AS usados_count
    FROM ifco_talonarios t LEFT JOIN proveedores p ON p.id = t.proveedor_id
    WHERE t.id = ?
  `).get(req.params.id);
  if (!t) return res.status(404).json({ error: 'No encontrado' });
  res.json(t);
});

router.get('/talonarios/:id/detalle', function(req, res) {
  const id = req.params.id;
  const t = db.prepare(`
    SELECT t.*, p.nombre AS proveedor_nombre
    FROM ifco_talonarios t
    LEFT JOIN proveedores p ON p.id = t.proveedor_id
    WHERE t.id = ?
  `).get(id);
  if (!t) return res.status(404).json({ error: 'Talonario no encontrado' });

  // Todos los remitos asociados (incluye papelera, marcados)
  const remitos = db.prepare(`
    SELECT r.id, r.n_remito_ifco, r.fecha_emision, r.estado, r.cantidad_despachada,
           r.empresa, r.sucursal, r.eliminado_en
    FROM ifco_remitos_super r
    WHERE r.talonario_id = ?
  `).all(id);
  // Index por número final
  const byNum = {};
  for (const r of remitos) {
    const m = String(r.n_remito_ifco).match(/-(\d+)$/);
    if (m) byNum[parseInt(m[1], 10)] = r;
  }

  // Lista de números anulados manualmente (mal impresos, etc.)
  const anulados = db.prepare(`
    SELECT a.numero, a.motivo, a.anulado_en, u.nombre AS anulado_por_username
    FROM ifco_numeros_anulados a
    LEFT JOIN usuarios u ON u.id = a.anulado_por_id
    WHERE a.talonario_id = ?
  `).all(id);
  const anuladosMap = {};
  for (const a of anulados) anuladosMap[a.numero] = a;

  // Construir lista del rango
  const numeros = [];
  for (let n = t.numero_desde; n <= t.numero_hasta; n++) {
    const r = byNum[n];
    const numStr = t.serie + '-' + String(n).padStart(8, '0');
    const anulMan = anuladosMap[n];
    if (anulMan) {
      // Anulación manual prevalece sobre cualquier estado (no debería haber remito activo
      // en un número anulado pero igual lo mostramos como anulado).
      numeros.push({
        numero: n, n_remito_ifco: numStr, estado: 'anulado_manual',
        motivo: anulMan.motivo, anulado_en: anulMan.anulado_en,
        anulado_por_username: anulMan.anulado_por_username
      });
    } else if (!r) {
      numeros.push({ numero: n, n_remito_ifco: numStr, estado: 'disponible' });
    } else if (r.eliminado_en) {
      numeros.push({
        numero: n, n_remito_ifco: numStr, estado: 'anulado',
        remito_id: r.id, fecha_emision: r.fecha_emision, empresa: r.empresa, sucursal: r.sucursal,
        cantidad_despachada: r.cantidad_despachada
      });
    } else {
      numeros.push({
        numero: n, n_remito_ifco: numStr, estado: r.estado,
        remito_id: r.id, fecha_emision: r.fecha_emision, empresa: r.empresa, sucursal: r.sucursal,
        cantidad_despachada: r.cantidad_despachada
      });
    }
  }

  // Log de transferencias
  const log = db.prepare(`
    SELECT l.*, u.nombre AS usuario_nombre,
           pa.nombre AS prov_anterior_nombre,
           pn.nombre AS prov_nuevo_nombre
    FROM ifco_talonarios_log l
    LEFT JOIN usuarios u ON u.id = l.usuario_id
    LEFT JOIN proveedores pa ON pa.id = l.dueno_anterior_id
    LEFT JOIN proveedores pn ON pn.id = l.dueno_nuevo_id
    WHERE l.talonario_id = ?
    ORDER BY l.fecha DESC
  `).all(id);

  res.json({ talonario: t, numeros: numeros, log: log });
});

// ── SALTEOS: cálculo detallado por talonario ───────────────────────────────
// Mismo criterio que GET /talonarios (número parseado de n_remito_sg, usados =
// remitos activos + números anulados). Devuelve, además del listado, el
// contexto anterior/posterior de cada salteo (entre qué dos usos quedó).
function _ifcoCalcSalteos(talonario_id) {
  const t = db.prepare("SELECT id, serie, numero_desde, numero_hasta FROM ifco_talonarios WHERE id = ?").get(talonario_id);
  if (!t) return null;
  const remitos = db.prepare(`
    SELECT CAST(SUBSTR(n_remito_sg, INSTR(n_remito_sg,'-')+1) AS INTEGER) AS num,
           estado, empresa, fecha_emision
    FROM ifco_remitos_super
    WHERE talonario_id = ? AND eliminado_en IS NULL AND n_remito_sg IS NOT NULL
  `).all(talonario_id);
  const numInfo = new Map();
  const usados = [];
  for (const r of remitos) {
    if (!Number.isInteger(r.num)) continue;
    usados.push(r.num);
    numInfo.set(r.num, { numero: r.num, estado: r.estado, supermercado: r.empresa || null, fecha_emision: r.fecha_emision || null });
  }
  const anulados = db.prepare("SELECT numero, anulado_en FROM ifco_numeros_anulados WHERE talonario_id = ?").all(talonario_id);
  for (const a of anulados) {
    if (!Number.isInteger(a.numero)) continue;
    usados.push(a.numero);
    if (!numInfo.has(a.numero)) numInfo.set(a.numero, { numero: a.numero, estado: 'anulado_manual', supermercado: null, fecha_emision: a.anulado_en || null });
  }
  const usadosSet = new Set(usados);
  const fmt = (n) => t.serie + '-' + String(n).padStart(8, '0');
  if (usados.length === 0) return { talonario: t, rango_usado: null, salteos: [], usadosSet, maxUsed: null, fmt };
  const minU = Math.min.apply(null, usados), maxU = Math.max.apply(null, usados);
  const sortedUsed = Array.from(usadosSet).sort(function(a,b){ return a - b; });
  const salteos = [];
  for (let i = 0; i < sortedUsed.length - 1; i++) {
    const a = sortedUsed[i], b = sortedUsed[i + 1];
    for (let n = a + 1; n < b; n++) {
      salteos.push({
        numero: n,
        numero_formateado: fmt(n),
        anterior: numInfo.get(a) || { numero: a },
        posterior: numInfo.get(b) || { numero: b }
      });
    }
  }
  return { talonario: t, rango_usado: { min: minU, max: maxU }, salteos, usadosSet, maxUsed: maxU, fmt };
}

// Detalle completo de salteos de un talonario (todos, con anterior/posterior).
router.get('/talonarios/:id/salteos', function(req, res) {
  try {
    const calc = _ifcoCalcSalteos(parseInt(req.params.id));
    if (!calc) return res.status(404).json({ ok: false, error: 'Talonario no encontrado' });
    res.json({ ok: true, data: {
      talonario_id: calc.talonario.id,
      talonario_serie: calc.talonario.serie,
      rango_usado: calc.rango_usado,
      salteos: calc.salteos
    }});
  } catch(e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Agregado de salteos de todo el sistema.
router.get('/salteos/resumen', function(req, res) {
  try {
    const tals = db.prepare("SELECT t.id, t.serie, p.nombre AS proveedor FROM ifco_talonarios t LEFT JOIN proveedores p ON p.id = t.proveedor_id").all();
    const detalle = [];
    let total = 0;
    for (const t of tals) {
      const calc = _ifcoCalcSalteos(t.id);
      if (calc && calc.salteos.length > 0) {
        detalle.push({
          talonario_id: t.id, serie: t.serie, proveedor: t.proveedor || null,
          salteos_count: calc.salteos.length,
          salteos: calc.salteos.map(function(s){ return s.numero; })
        });
        total += calc.salteos.length;
      }
    }
    res.json({ ok: true, data: { talonarios_con_salteos: detalle.length, total_salteos: total, detalle_por_talonario: detalle } });
  } catch(e) { res.status(500).json({ ok: false, error: e.message }); }
});

// Anular un número específico de un talonario (caso: mal impreso, manchado, etc.)
// Solo se pueden anular números SIN USAR (sin remito asociado, ni eliminado).
// El número queda registrado con motivo y usuario que lo anuló.
router.post('/talonarios/:id/anular-numero', express.json(), function(req, res) {
  const talonario_id = parseInt(req.params.id);
  const numero = parseInt(req.body && req.body.numero);
  const motivo = (req.body && req.body.motivo) ? String(req.body.motivo).trim() : null;
  if (!numero) return res.status(400).json({ error: 'Falta numero' });

  // Validar talonario existente
  const t = db.prepare("SELECT * FROM ifco_talonarios WHERE id = ?").get(talonario_id);
  if (!t) return res.status(404).json({ error: 'Talonario no encontrado' });

  // Validar rango
  if (numero < t.numero_desde || numero > t.numero_hasta) {
    return res.status(400).json({ error: 'El número está fuera del rango del talonario (' + t.numero_desde + '–' + t.numero_hasta + ')' });
  }

  // Validar que no esté usado (que no haya un remito activo con ese número del mismo talonario)
  const numStr = t.serie + '-' + String(numero).padStart(8, '0');
  const yaUsado = db.prepare(`
    SELECT id, estado, eliminado_en FROM ifco_remitos_super
    WHERE talonario_id = ? AND n_remito_ifco = ? AND eliminado_en IS NULL
  `).get(talonario_id, numStr);
  if (yaUsado) {
    return res.status(400).json({ error: 'Ese número ya tiene un despacho activo (estado: ' + yaUsado.estado + '). No se puede anular por esta vía — eliminá el despacho desde la pestaña Despachos.' });
  }

  // Validar que no esté ya anulado
  const yaAnulado = db.prepare("SELECT id FROM ifco_numeros_anulados WHERE talonario_id = ? AND numero = ?").get(talonario_id, numero);
  if (yaAnulado) return res.status(400).json({ error: 'Ese número ya está anulado' });

  try {
    const r = db.prepare(`
      INSERT INTO ifco_numeros_anulados (talonario_id, numero, motivo, anulado_por_id)
      VALUES (?, ?, ?, ?)
    `).run(talonario_id, numero, motivo, (req.user && req.user.id) || null);
    res.json({ id: r.lastInsertRowid, n_remito_ifco: numStr });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// Des-anular un número (revertir, en caso de haber anulado por error)
router.delete('/talonarios/:id/anular-numero/:numero', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Solo admin puede des-anular números' });
  }
  const talonario_id = parseInt(req.params.id);
  const numero = parseInt(req.params.numero);
  try {
    const r = db.prepare("DELETE FROM ifco_numeros_anulados WHERE talonario_id = ? AND numero = ?").run(talonario_id, numero);
    if (r.changes === 0) return res.status(404).json({ error: 'No estaba anulado' });
    res.json({ ok: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

router.delete('/talonarios/:id', function(req, res) {
  try {
    if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo admin puede eliminar talonarios' });
    const t = db.prepare("SELECT id FROM ifco_talonarios WHERE id = ?").get(req.params.id);
    if (!t) return res.status(404).json({ error: 'Talonario no encontrado' });
    const usado = db.prepare("SELECT COUNT(*) as n FROM ifco_remitos_super WHERE talonario_id = ?")
                    .get(req.params.id);
    if (usado.n > 0) return res.status(400).json({ error: 'Talonario con ' + usado.n + ' remito(s) asociados — desactivar en su lugar' });
    // Borrar en transacción: primero los logs (FK), después el talonario
    const tx = db.transaction(function(id) {
      db.prepare("DELETE FROM ifco_talonarios_log WHERE talonario_id = ?").run(id);
      db.prepare("DELETE FROM ifco_talonarios WHERE id = ?").run(id);
    });
    tx(req.params.id);
    res.json({ ok: true });
  } catch(e) {
    console.error('[IFCO][talonarios DELETE] EXCEPCION:', e);
    res.status(500).json({ error: 'Error eliminando: ' + e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// REMITOS A SUPERMERCADO
// ════════════════════════════════════════════════════════════════════════════

router.get('/remitos', function(req, res) {
  const f = req.query;
  const papelera = f.papelera === '1' || f.incluir_eliminados === '1';
  const esExport = f.export === '1';
  // En export: agregar JOINs adicionales para traer todos los datos legibles (talonario, CAI, cliente)
  // y subir el LIMIT a 10000 para historiales.
  let q = `SELECT r.*,
                  pori.nombre AS proveedor_origen_nombre,
                  u.nombre AS eliminado_por_username,
                  uc.nombre AS usuario_creador_nombre`;
  if (esExport) {
    q += `,
                  tal.serie AS talonario_serie,
                  tal.cai AS cai,
                  tal.vto_cai AS vto_cai,
                  cli.nombre AS cliente_nombre`;
  }
  q += ` FROM ifco_remitos_super r
           LEFT JOIN proveedores pori ON pori.id = r.proveedor_origen_id
           LEFT JOIN usuarios u ON u.id = r.eliminado_por_id
           LEFT JOIN usuarios uc ON uc.id = r.usuario_id`;
  if (esExport) {
    q += `
           LEFT JOIN ifco_talonarios tal ON tal.id = r.talonario_id
           LEFT JOIN dedicados_clientes cli ON cli.id = r.cliente_id`;
  }
  q += ` WHERE 1=1`;
  const p = [];
  if (papelera) {
    q += " AND r.eliminado_en IS NOT NULL";
  } else {
    q += " AND r.eliminado_en IS NULL";
  }
  if (f.estado)     { q += " AND r.estado = ?";        p.push(f.estado); }
  if (f.seguimiento === '1') { q += " AND r.seguimiento = 1"; }
  if (f.cliente_id) { q += " AND r.cliente_id = ?";    p.push(f.cliente_id); }
  if (f.desde)      { q += " AND r.fecha_emision >= ?"; p.push(f.desde); }
  if (f.hasta)      { q += " AND r.fecha_emision <= ?"; p.push(f.hasta); }
  if (f.search)     {
    // Busca por TODO lo que identifica a un despacho, que es lo que el cartel de la pantalla
    // venía prometiendo sin cumplir: decía "número, cadena, sucursal o proveedor" y sólo
    // miraba el número y la cadena. Buscar un galpón o una sucursal no devolvía nada, y desde
    // afuera eso se lee como "ese despacho no existe", no como "no lo estoy buscando".
    //
    // Los ceros del prefijo de serie no hay que tipearlos: "1579690" encuentra
    // "00015-01579690", y "15-1579" también.
    q += ` AND (
      r.n_remito_ifco LIKE ?
      OR REPLACE(r.n_remito_ifco, '-', '') LIKE ?
      OR CAST(CAST(SUBSTR(r.n_remito_ifco, INSTR(r.n_remito_ifco,'-')+1) AS INTEGER) AS TEXT) LIKE ?
      OR r.n_remito_sg LIKE ?
      OR r.empresa LIKE ?
      OR r.sucursal LIKE ?
      -- El galpón asociado: en un directo, de dónde salieron los cajones. El JOIN con
      -- proveedores ya estaba para traer el nombre; ahora también se busca por él.
      OR pori.nombre LIKE ?
      OR pori.razon_social LIKE ?
    )`;
    const wild = '%' + f.search + '%';
    p.push(wild, wild, wild, wild, wild, wild, wild, wild);
  }
  q += " ORDER BY r.fecha_emision DESC, r.id DESC LIMIT " + (esExport ? '10000' : '500');
  res.json(db.prepare(q).all(...p));
});

router.get('/remitos/:id', function(req, res) {
  const r = db.prepare(`
    SELECT r.*, pori.nombre AS proveedor_origen_nombre
    FROM ifco_remitos_super r
    LEFT JOIN proveedores pori ON pori.id = r.proveedor_origen_id
    WHERE r.id = ?
  `).get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  res.json(r);
});

// Infiere el talonario_id automáticamente desde el N° de remito IFCO.
// El N° tiene formato "SERIE-NNNNNNNN" (ej: "00015-01639431").
// Matchea por: serie + dueño (san_geronimo o proveedor) + número en rango + activo.
// Devuelve el id del talonario, o null si no hay match.
function _inferirTalonarioId(n_remito_ifco, origen, proveedor_origen_id) {
  if (!n_remito_ifco) return null;
  const partes = String(n_remito_ifco).split('-');
  if (partes.length < 2) return null;
  const serie = partes[0].trim();
  const numero = parseInt(String(partes.slice(1).join('-')).replace(/\D/g, ''));
  if (!serie || isNaN(numero)) return null;

  let q = `
    SELECT id FROM ifco_talonarios
    WHERE serie = ?
      AND ? BETWEEN numero_desde AND numero_hasta
  `;
  const params = [serie, numero];
  if (origen === 'proveedor_directo' && proveedor_origen_id) {
    q += ' AND dueno_tipo = \'proveedor\' AND proveedor_id = ?';
    params.push(proveedor_origen_id);
  } else {
    q += ' AND dueno_tipo = \'san_geronimo\'';
  }
  q += ' ORDER BY id ASC LIMIT 1';
  try {
    const row = db.prepare(q).get(...params);
    return row ? row.id : null;
  } catch(e) {
    console.error('[IFCO][_inferirTalonarioId]:', e.message);
    return null;
  }
}

// Dry-run: ¿usar este número deja un hueco respecto del último usado? NO crea
// nada; solo informa para que el frontend muestre confirmación antes del POST.
// Acepta {talonario_id, numero_a_usar} o {n_remito_ifco, origen, proveedor_origen_id}.
router.post('/remitos/validar-salteo', express.json(), function(req, res) {
  try {
    const d = req.body || {};
    let talonarioId = parseInt(d.talonario_id) || null;
    let numeroAUsar = parseInt(d.numero_a_usar);
    if (!talonarioId && d.n_remito_ifco) {
      talonarioId = _inferirTalonarioId(d.n_remito_ifco, d.origen, parseInt(d.proveedor_origen_id) || null);
    }
    if (!Number.isInteger(numeroAUsar) && d.n_remito_ifco) {
      const m = String(d.n_remito_ifco).match(/-(\d+)\s*$/);
      numeroAUsar = m ? parseInt(m[1], 10) : NaN;
    }
    if (!talonarioId) return res.json({ ok: true, data: { genera_salteo: false, motivo: 'talonario no identificado' } });
    if (!Number.isInteger(numeroAUsar)) return res.status(400).json({ ok: false, error: 'numero_a_usar inválido' });
    const calc = _ifcoCalcSalteos(talonarioId);
    if (!calc) return res.status(404).json({ ok: false, error: 'Talonario no encontrado' });
    const maxUsed = calc.maxUsed;
    // Acotado: NO materializamos todo el hueco (podía ser enorme y congelar al cliente al
    // renderizar la lista). Devolvemos conteo + muestra de hasta 50. Si el salto supera 1000,
    // lo tratamos como probable error de tipeo del N° (no listamos, avisamos distinto).
    const MAX_MUESTRA = 50, UMBRAL_TIPEO = 1000;
    const gapBruto = (maxUsed != null && numeroAUsar > maxUsed + 1) ? (numeroAUsar - maxUsed - 1) : 0;
    const saltoGrande = gapBruto > UMBRAL_TIPEO;
    let total = 0;
    const muestra = [];
    for (let n = maxUsed + 1; gapBruto > 0 && n < numeroAUsar; n++) {
      if (calc.usadosSet.has(n)) continue;
      total++;
      if (muestra.length < MAX_MUESTRA) muestra.push(n);
      else if (saltoGrande) break; // salto grande: con la muestra alcanza, no recorremos millones
    }
    if (saltoGrande) total = gapBruto; // aproximado, suficiente para el aviso de tipeo
    const genera = total > 0;
    const muestraFmt = muestra.map(calc.fmt);
    res.json({ ok: true, data: {
      genera_salteo: genera,
      salteos_total: total,
      salto_grande: saltoGrande,
      salteos_que_quedarian: muestra,
      salteos_que_quedarian_fmt: muestraFmt,
      ultimo_usado_actual: maxUsed,
      numero_que_se_va_a_usar: numeroAUsar,
      advertencia: !genera ? null
        : (saltoGrande
            ? ('Este número deja un salto de ' + total + ' números respecto del último usado. Parece un error de tipeo del N° de remito.')
            : ('Si usás este número, vas a dejar ' + total + ' número(s) salteado(s) (' + muestraFmt.join(', ') + (total > muestra.length ? ', …' : '') + '). ¿Confirmás?'))
    }});
  } catch(e) { res.status(500).json({ ok: false, error: e.message }); }
});

router.post('/remitos', upload.single('escaneo_original'), function(req, res) {
  const d = req.body || {};
  if (!d.n_remito_ifco)   return res.status(400).json({ error: 'N° de remito IFCO requerido' });
  if (!d.fecha_emision)   return res.status(400).json({ error: 'Fecha de emisión requerida' });
  if (!d.cantidad_despachada || parseInt(d.cantidad_despachada) <= 0) {
    return res.status(400).json({ error: 'Cantidad despachada inválida' });
  }
  if (!d.cliente_id && !d.empresa) {
    return res.status(400).json({ error: 'Cliente (Dedicado) o empresa requeridos' });
  }

  // Origen: san_geronimo (default) o proveedor_directo (con proveedor_id)
  const origen = (d.origen === 'proveedor_directo') ? 'proveedor_directo' : 'san_geronimo';
  let proveedor_origen_id = null;
  if (origen === 'proveedor_directo') {
    proveedor_origen_id = parseInt(d.proveedor_origen_id) || null;
    if (!proveedor_origen_id) return res.status(400).json({ error: 'Origen "directo desde proveedor" requiere proveedor_origen_id' });
    const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(proveedor_origen_id);
    if (!exProv) return res.status(400).json({ error: 'Proveedor de origen inexistente' });
  }

  // Unicidad: solo entre activos (no cuenta papelera)
  const dup = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco = ? AND eliminado_en IS NULL").get(d.n_remito_ifco);
  if (dup) return res.status(409).json({ error: 'Ya existe un remito con ese número (activo). Si está en papelera, restauralo o usá otro número.' });

  // Foto: file > body path
  let escaneo_original_path = null;
  if (req.file) {
    escaneo_original_path = '/data/ifco/' + req.file.filename;
  } else if (d.escaneo_original_path && /^\/data\/ifco\//.test(d.escaneo_original_path)) {
    escaneo_original_path = d.escaneo_original_path;
  }

  try {
    const r = db.prepare(`
      INSERT INTO ifco_remitos_super (
        n_remito_ifco, n_remito_sg, fecha_emision, cliente_id, cliente_telefono, empresa, sucursal,
        modelo, cantidad_despachada, producto, transportista,
        encargado_prov_apellido, encargado_prov_nombre, encargado_prov_dni,
        talonario_id, notas, usuario_id, estado, escaneo_original_path,
        origen, proveedor_origen_id
      ) VALUES (
        @n_remito_ifco, @n_remito_sg, @fecha_emision, @cliente_id, @cliente_telefono, @empresa, @sucursal,
        @modelo, @cantidad_despachada, @producto, @transportista,
        @encargado_prov_apellido, @encargado_prov_nombre, @encargado_prov_dni,
        @talonario_id, @notas, @usuario_id, 'despachado', @escaneo_original_path,
        @origen, @proveedor_origen_id
      )
    `).run({
      n_remito_ifco:           d.n_remito_ifco,
      n_remito_sg:             d.n_remito_sg ? String(d.n_remito_sg).trim() : null,
      fecha_emision:           d.fecha_emision,
      cliente_id:              d.cliente_id || null,
      cliente_telefono:        d.cliente_telefono || null,
      empresa:                 d.empresa || null,
      sucursal:                d.sucursal || null,
      modelo:                  d.modelo || '6420',
      cantidad_despachada:     parseInt(d.cantidad_despachada),
      producto:                d.producto || null,
      transportista:           d.transportista || null,
      encargado_prov_apellido: d.encargado_prov_apellido || null,
      encargado_prov_nombre:   d.encargado_prov_nombre || null,
      encargado_prov_dni:      d.encargado_prov_dni || null,
      talonario_id:            d.talonario_id || _inferirTalonarioId(d.n_remito_ifco, origen, proveedor_origen_id),
      notas:                   d.notas || null,
      usuario_id:              req.user.id || null,
      escaneo_original_path:   escaneo_original_path,
      origen:                  origen,
      proveedor_origen_id:     proveedor_origen_id
    });
    res.json({ id: r.lastInsertRowid, n_remito_ifco: d.n_remito_ifco, escaneo_original_path: escaneo_original_path, origen: origen });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// CREACIÓN DIRECTA EN ESTADO SELLADO
// Para casos donde nunca se cargó el remito al despacharlo y solo tenemos la foto del remito ya vuelto sellado.
router.post('/remitos/sellado-directo', upload.single('escaneo'), function(req, res) {
  const d = req.body || {};
  // Validaciones del despacho
  if (!d.n_remito_ifco)   return res.status(400).json({ error: 'N° de remito IFCO requerido' });
  if (!d.fecha_emision)   return res.status(400).json({ error: 'Fecha de emisión requerida' });
  if (!d.cliente_id && !d.empresa) {
    return res.status(400).json({ error: 'Cliente (Dedicado) o empresa requeridos' });
  }
  // Validaciones del sellado
  if (!d.fecha_sellado) return res.status(400).json({ error: 'Fecha de sellado requerida' });
  // Cantidad despachada: si viene 0 o vacía (caso "remito ya sellado de origen"),
  // se deduce automáticamente como recibida + rechazada.
  const recibida  = d.cantidad_recibida  != null && d.cantidad_recibida  !== '' ? parseInt(d.cantidad_recibida)  : 0;
  const rechazada = d.cantidad_rechazada != null && d.cantidad_rechazada !== '' ? parseInt(d.cantidad_rechazada) : 0;
  let cantDesp = parseInt(d.cantidad_despachada) || 0;
  if (cantDesp <= 0) cantDesp = recibida + rechazada;
  if (cantDesp <= 0) {
    return res.status(400).json({ error: 'Cantidad inválida: hace falta al menos cantidad_recibida > 0 o cantidad_despachada > 0' });
  }
  if (recibida < 0 || rechazada < 0) {
    return res.status(400).json({ error: 'Cantidades no pueden ser negativas' });
  }
  if (recibida + rechazada > cantDesp) {
    return res.status(400).json({ error: 'Recibida + rechazada superan la cantidad despachada' });
  }

  // Origen
  const origen = (d.origen === 'proveedor_directo') ? 'proveedor_directo' : 'san_geronimo';
  let proveedor_origen_id = null;
  if (origen === 'proveedor_directo') {
    proveedor_origen_id = parseInt(d.proveedor_origen_id) || null;
    if (!proveedor_origen_id) return res.status(400).json({ error: 'Origen "directo desde proveedor" requiere proveedor_origen_id' });
    const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(proveedor_origen_id);
    if (!exProv) return res.status(400).json({ error: 'Proveedor de origen inexistente' });
  }

  // Unicidad
  const dup = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco = ? AND eliminado_en IS NULL").get(d.n_remito_ifco);
  if (dup) return res.status(409).json({ error: 'Ya existe un remito con ese número (activo). Si está en papelera, restauralo o usá otro número.' });

  // Foto del sellado: file > body path (no exigimos foto de despacho)
  let escaneo_path = null;
  if (req.file) {
    escaneo_path = '/data/ifco/' + req.file.filename;
  } else if (d.escaneo_path && /^\/data\/ifco\//.test(d.escaneo_path)) {
    escaneo_path = d.escaneo_path;
  }

  // Destino del rechazo: si hay rechazo > 0, debe especificarse
  let rechazo_destino = null;
  if (rechazada > 0) {
    rechazo_destino = d.rechazo_destino || 'san_geronimo';
    if (['san_geronimo','proveedor'].indexOf(rechazo_destino) < 0) {
      return res.status(400).json({ error: 'rechazo_destino debe ser "san_geronimo" o "proveedor"' });
    }
  }

  // Si TODO lo despachado fue rechazado, va directo a estado 'presentado' (no hay nada que presentar a IFCO)
  const todoRechazadoSD = (rechazada > 0 && rechazada >= cantDesp);
  const estadoSD = todoRechazadoSD ? 'presentado' : 'sellado';
  const fechaPresentadoSD = todoRechazadoSD ? hoyLocal() : null;

  try {
    const r = db.prepare(`
      INSERT INTO ifco_remitos_super (
        n_remito_ifco, n_remito_sg, fecha_emision, cliente_id, cliente_telefono, empresa, sucursal,
        modelo, cantidad_despachada, cantidad_recibida, cantidad_rechazada,
        producto, transportista,
        encargado_prov_apellido, encargado_prov_nombre, encargado_prov_dni,
        encargado_super_apellido, encargado_super_nombre, encargado_super_dni,
        talonario_id, notas, usuario_id, estado,
        escaneo_path, fecha_sellado, fecha_presentado,
        origen, proveedor_origen_id, rechazo_destino
      ) VALUES (
        @n_remito_ifco, @n_remito_sg, @fecha_emision, @cliente_id, @cliente_telefono, @empresa, @sucursal,
        @modelo, @cantidad_despachada, @cantidad_recibida, @cantidad_rechazada,
        @producto, @transportista,
        @encargado_prov_apellido, @encargado_prov_nombre, @encargado_prov_dni,
        @encargado_super_apellido, @encargado_super_nombre, @encargado_super_dni,
        @talonario_id, @notas, @usuario_id, @estado,
        @escaneo_path, @fecha_sellado, @fecha_presentado,
        @origen, @proveedor_origen_id, @rechazo_destino
      )
    `).run({
      n_remito_ifco:           d.n_remito_ifco,
      n_remito_sg:             d.n_remito_sg ? String(d.n_remito_sg).trim() : null,
      fecha_emision:           d.fecha_emision,
      cliente_id:              d.cliente_id || null,
      cliente_telefono:        d.cliente_telefono || null,
      empresa:                 d.empresa || null,
      sucursal:                d.sucursal || null,
      modelo:                  d.modelo || '6420',
      cantidad_despachada:     cantDesp,
      cantidad_recibida:       recibida,
      cantidad_rechazada:      rechazada,
      producto:                d.producto || null,
      transportista:           d.transportista || null,
      encargado_prov_apellido: d.encargado_prov_apellido || null,
      encargado_prov_nombre:   d.encargado_prov_nombre || null,
      encargado_prov_dni:      d.encargado_prov_dni || null,
      encargado_super_apellido: d.encargado_super_apellido || null,
      encargado_super_nombre:   d.encargado_super_nombre   || null,
      encargado_super_dni:      d.encargado_super_dni      || null,
      talonario_id:            d.talonario_id || _inferirTalonarioId(d.n_remito_ifco, origen, proveedor_origen_id),
      notas:                   d.notas || null,
      usuario_id:              req.user.id || null,
      estado:                  estadoSD,
      escaneo_path:            escaneo_path,
      fecha_sellado:           d.fecha_sellado,
      fecha_presentado:        fechaPresentadoSD,
      origen:                  origen,
      proveedor_origen_id:     proveedor_origen_id,
      rechazo_destino:         rechazo_destino
    });
    res.json({ id: r.lastInsertRowid, n_remito_ifco: d.n_remito_ifco, escaneo_path: escaneo_path, estado: estadoSD, origen: origen, todo_rechazado: todoRechazadoSD });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/remitos/:id/sellar', upload.single('escaneo'), function(req, res) {
  try {
    const id = req.params.id;
    const r = db.prepare("SELECT * FROM ifco_remitos_super WHERE id = ?").get(id);
    if (!r) return res.status(404).json({ error: 'No encontrado' });
    if (r.estado !== 'despachado' && r.estado !== 'sellado') {
      return res.status(400).json({ error: 'No se puede sellar un remito en estado ' + r.estado });
    }
    const d = req.body || {};
    if (!d.fecha_sellado) return res.status(400).json({ error: 'Fecha de sellado requerida' });

    const recibida  = d.cantidad_recibida  != null ? parseInt(d.cantidad_recibida)  : r.cantidad_despachada;
    const rechazada = d.cantidad_rechazada != null ? parseInt(d.cantidad_rechazada) : 0;
    if (recibida < 0 || rechazada < 0) {
      return res.status(400).json({ error: 'Cantidades no pueden ser negativas' });
    }
    if (recibida + rechazada > r.cantidad_despachada) {
      return res.status(400).json({ error: 'Recibida + rechazada superan la cantidad despachada' });
    }

    let escaneo_path = r.escaneo_path;
    if (req.file) {
      escaneo_path = '/data/ifco/' + req.file.filename;
    } else if (d.escaneo_path && /^\/data\/ifco\//.test(d.escaneo_path)) {
      escaneo_path = d.escaneo_path;
    }

    // Destino del rechazo: si hay rechazo > 0, debe especificarse
    let rechazo_destino = null;
    if (rechazada > 0) {
      rechazo_destino = d.rechazo_destino || 'san_geronimo';
      if (['san_geronimo','proveedor'].indexOf(rechazo_destino) < 0) {
        return res.status(400).json({ error: 'rechazo_destino debe ser "san_geronimo" o "proveedor"' });
      }
    }

    // Si TODO lo despachado fue rechazado, no hay nada que presentar a IFCO:
    // pasa directamente a estado 'presentado' con fecha_presentado = hoy.
    // (Los cajones físicamente vuelven a SG/proveedor según rechazo_destino, pero
    // contablemente el remito queda cerrado.)
    const todoRechazado = (rechazada > 0 && rechazada >= r.cantidad_despachada);
    const estadoFinal      = todoRechazado ? 'presentado' : 'sellado';
    const fechaPresentadoF = todoRechazado ? hoyLocal() : null;

    db.prepare(`
      UPDATE ifco_remitos_super SET
        estado = @estado,
        fecha_sellado = @fecha_sellado,
        fecha_presentado = COALESCE(@fecha_presentado, fecha_presentado),
        encargado_super_apellido = @encargado_super_apellido,
        encargado_super_nombre   = @encargado_super_nombre,
        encargado_super_dni      = @encargado_super_dni,
        cantidad_recibida        = @cantidad_recibida,
        cantidad_rechazada       = @cantidad_rechazada,
        rechazo_destino          = @rechazo_destino,
        escaneo_path             = @escaneo_path,
        actualizado_en           = datetime('now','localtime')
      WHERE id = @id
    `).run({
      id: id,
      estado:                   estadoFinal,
      fecha_sellado:            d.fecha_sellado,
      fecha_presentado:         fechaPresentadoF,
      encargado_super_apellido: d.encargado_super_apellido || null,
      encargado_super_nombre:   d.encargado_super_nombre   || null,
      encargado_super_dni:      d.encargado_super_dni      || null,
      cantidad_recibida:        recibida,
      cantidad_rechazada:       rechazada,
      rechazo_destino:          rechazo_destino,
      escaneo_path:             escaneo_path
    });

    res.json({ ok: true, escaneo_path: escaneo_path, estado: estadoFinal, todo_rechazado: todoRechazado });
  } catch(e) {
    console.error('[IFCO][sellar]', e);
    res.status(500).json({ error: 'No se pudo guardar el sellado: ' + e.message });
  }
});

// Marcar varios remitos sellados como presentados (al hacer mailto)
// Preview del mail de presentación (cuerpo sugerido + lista de adjuntos)
router.post('/remitos/presentar/preview', express.json(), function(req, res) {
  try {
    const ids = (req.body && req.body.ids) || [];
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'IDs requeridos' });
    const ph = ids.map(function(){ return '?'; }).join(',');
    const remitos = db.prepare(`
      SELECT id, n_remito_ifco, fecha_sellado, empresa, sucursal, cantidad_recibida, cantidad_rechazada, escaneo_path, estado, veces_enviado
      FROM ifco_remitos_super WHERE id IN (${ph}) AND estado = 'sellado' AND eliminado_en IS NULL
    `).all(...ids);
    if (remitos.length === 0) return res.status(400).json({ error: 'Ninguno de los IDs corresponde a un remito sellado' });

    // Asunto sugerido
    const hoy = hoyLocal();
    const asunto = 'Presentación de remitos IFCO - SAN GERONIMO SA - ' + hoy;

    // Cuerpo sugerido (HTML para mail)
    const total_recibidos = remitos.reduce(function(a,r){ return a + (r.cantidad_recibida||0); }, 0);
    let html = '<p>Buenos días,</p>';
    html += '<p>Envío para presentación los siguientes remitos sellados:</p>';
    html += '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px"><thead>';
    html += '<tr style="background:#1e3a5f;color:#fff"><th style="padding:8px 12px;text-align:left">N° Remito</th><th style="padding:8px 12px">Sellado</th><th style="padding:8px 12px;text-align:left">Cadena</th><th style="padding:8px 12px;text-align:right">Recibidos</th><th style="padding:8px 12px;text-align:right">Rechazados</th></tr>';
    html += '</thead><tbody>';
    remitos.forEach(function(r, i){
      const bg = i % 2 === 0 ? '#f9fafb' : '#fff';
      html += '<tr style="background:' + bg + '"><td style="padding:6px 12px;font-family:monospace">' + r.n_remito_ifco + '</td>';
      html += '<td style="padding:6px 12px;text-align:center">' + (r.fecha_sellado || '—') + '</td>';
      html += '<td style="padding:6px 12px">' + (r.empresa || '') + (r.sucursal ? ' - ' + r.sucursal : '') + '</td>';
      html += '<td style="padding:6px 12px;text-align:right">' + (r.cantidad_recibida || 0) + '</td>';
      html += '<td style="padding:6px 12px;text-align:right">' + (r.cantidad_rechazada || 0) + '</td></tr>';
    });
    html += '<tr style="background:#d1fae5;font-weight:bold"><td colspan="3" style="padding:8px 12px;text-align:right">TOTAL CAJONES PRESENTADOS:</td><td style="padding:8px 12px;text-align:right">' + total_recibidos + '</td><td></td></tr>';
    html += '</tbody></table>';
    html += '<p>Adjunto fotos de las copias selladas.</p>';
    html += '<p>Saludos cordiales,<br><b>SAN GERONIMO SA</b></p>';

    // Cuerpo texto plano (fallback)
    let texto = 'Buenos días,\n\nEnvío para presentación los siguientes remitos sellados:\n\n';
    remitos.forEach(function(r){
      texto += '• ' + r.n_remito_ifco + ' — ' + (r.empresa||'') + (r.sucursal?' '+r.sucursal:'') +
               ' — sellado ' + (r.fecha_sellado||'') +
               ' — ' + (r.cantidad_recibida||0) + ' recibidos, ' + (r.cantidad_rechazada||0) + ' rechazados\n';
    });
    texto += '\nTOTAL: ' + total_recibidos + ' cajones presentados.\n\nAdjunto fotos de las copias selladas.\n\nSaludos cordiales,\nSAN GERONIMO SA';

    // Adjuntos disponibles
    const adjuntos = remitos.filter(function(r){ return r.escaneo_path; }).map(function(r){
      return { remito_id: r.id, n_remito: r.n_remito_ifco, path: r.escaneo_path };
    });
    const sin_foto = remitos.filter(function(r){ return !r.escaneo_path; }).map(function(r){ return r.n_remito_ifco; });

    res.json({
      asunto: asunto,
      cuerpo_html: html,
      cuerpo_texto: texto,
      adjuntos: adjuntos,
      sin_foto: sin_foto,
      total_remitos: remitos.length,
      total_cajones: total_recibidos
    });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// Enviar el mail (server-side con SMTP) y marcar remitos como 'enviado'
router.post('/remitos/presentar/enviar', express.json(), async function(req, res) {
  try {
    const ids = (req.body && req.body.ids) || [];
    const to = (req.body && req.body.to) || null;
    const cc = (req.body && req.body.cc) || null;
    const asunto = (req.body && req.body.asunto) || 'Presentación de remitos IFCO';
    const cuerpo_html = (req.body && req.body.cuerpo_html) || '';
    const cuerpo_texto = (req.body && req.body.cuerpo_texto) || '';
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'IDs requeridos' });
    if (!to) return res.status(400).json({ error: 'Destinatario requerido' });

    const ph = ids.map(function(){ return '?'; }).join(',');
    const remitos = db.prepare(`
      SELECT id, n_remito_ifco, escaneo_path, estado, veces_enviado
      FROM ifco_remitos_super WHERE id IN (${ph}) AND estado = 'sellado' AND eliminado_en IS NULL
    `).all(...ids);
    if (remitos.length === 0) return res.status(400).json({ error: 'Ninguno de los IDs corresponde a un remito sellado' });

    // Armar adjuntos físicos. Bug que arreglar: el escaneo_path se guarda
    // como '/data/ifco/xxx.jpg' (no /uploads/ifco/...). Usar path.basename
    // para extraer solo el filename y joinarlo con UPLOAD_DIR (que ya apunta
    // a la carpeta correcta), sin importar el prefijo guardado.
    const adjuntos = [];
    remitos.forEach(function(r){
      if (!r.escaneo_path) return;
      const filename = path.basename(r.escaneo_path);
      const absPath = path.join(UPLOAD_DIR, filename);
      if (fs.existsSync(absPath)) {
        const ext = path.extname(absPath) || '.jpg';
        adjuntos.push({ filename: r.n_remito_ifco.replace(/[^a-zA-Z0-9-]/g, '_') + ext, path: absPath });
      } else {
        console.warn('[IFCO][presentar/enviar] Archivo no encontrado para remito ' + r.n_remito_ifco + ': ' + absPath);
      }
    });

    // Mandar mail
    const mailRes = await _enviarMailIFCO({
      tipo: 'presentacion',
      to: to,
      cc: cc,
      asunto: asunto,
      cuerpo_html: cuerpo_html,
      cuerpo_texto: cuerpo_texto,
      adjuntos: adjuntos,
      related_ids: ids,
      usuario_id: req.user && req.user.id
    });

    if (!mailRes.success) {
      return res.status(500).json({ error: 'Error enviando mail: ' + mailRes.error });
    }

    // Actualizar remitos: marcar como 'enviado', bump del contador, registrar último envío
    db.prepare(`
      UPDATE ifco_remitos_super
      SET estado = 'enviado',
          fecha_enviado = COALESCE(fecha_enviado, date('now','localtime')),
          fecha_ultimo_envio = date('now','localtime'),
          veces_enviado = COALESCE(veces_enviado, 0) + 1,
          email_enviado_a = ?,
          actualizado_en = datetime('now','localtime')
      WHERE id IN (${ph}) AND estado = 'sellado'
    `).run(to, ...ids);

    // Log de envío por cada remito (incluyendo reenvíos)
    const stmtLog = db.prepare(`
      INSERT INTO ifco_envios_log (remito_id, enviado_por_id, to_email, cc_email, message_id, es_reenvio)
      VALUES (?,?,?,?,?,?)
    `);
    const reenviosCount = remitos.filter(function(r){ return r.estado === 'enviado'; }).length;
    const userId = (req.user && req.user.id) || null;
    remitos.forEach(function(r){
      try {
        stmtLog.run(r.id, userId, to, cc || null, mailRes.messageId || null, r.estado === 'enviado' ? 1 : 0);
      } catch(e) { console.warn('[IFCO][envio-log]', e.message); }
    });

    res.json({
      ok: true,
      enviados: remitos.length,
      reenvios: reenviosCount,
      adjuntos_count: adjuntos.length,
      message_id: mailRes.messageId
    });
  } catch(e) {
    console.error('[IFCO][remitos/presentar/enviar]', e);
    res.status(500).json({ error: e.message });
  }
});

// LEGACY: mantengo el endpoint viejo (mailto) para no romper código que pueda quedar
router.post('/remitos/presentar', function(req, res) {
  try {
    const ids = (req.body && req.body.ids) || [];
    const email = (req.body && req.body.email) || null;
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'IDs requeridos' });
    }
    const ph = ids.map(function(){ return '?'; }).join(',');
    const remitos = db.prepare(`
      SELECT * FROM ifco_remitos_super WHERE id IN (${ph}) AND estado = 'sellado'
    `).all(...ids);
    if (remitos.length === 0) {
      return res.status(400).json({ error: 'Ninguno de los IDs corresponde a un remito sellado' });
    }
    const r = db.prepare(`
      UPDATE ifco_remitos_super
      SET estado = 'enviado',
          fecha_enviado = date('now','localtime'),
          email_enviado_a = ?,
          actualizado_en = datetime('now','localtime')
      WHERE id IN (${ph}) AND estado = 'sellado'
    `).run(email, ...ids);
    res.json({ ok: true, enviados: r.changes, remitos: remitos });
  } catch(e) {
    console.error('[IFCO][remitos/presentar] EXCEPCION:', e);
    res.status(500).json({ error: 'Error enviando remitos: ' + e.message });
  }
});

// PATCH /remitos/:id — editar (solo si estado='despachado')
router.patch('/remitos/:id', function(req, res) {
  const r = db.prepare("SELECT * FROM ifco_remitos_super WHERE id = ?").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  if (r.eliminado_en) return res.status(400).json({ error: 'Está eliminado. Restauralo primero.' });
  if (r.estado !== 'despachado') {
    return res.status(400).json({ error: 'Solo se puede editar mientras está en estado "despachado". Estado actual: ' + r.estado });
  }
  const d = req.body || {};

  // Si cambian el n_remito, validar unicidad entre activos
  if (d.n_remito_ifco && d.n_remito_ifco !== r.n_remito_ifco) {
    const dup = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco = ? AND eliminado_en IS NULL AND id != ?").get(d.n_remito_ifco, req.params.id);
    if (dup) return res.status(409).json({ error: 'Ya existe otro remito activo con ese número' });
  }

  // Origen: si cambia a directo, validar proveedor
  let origen = d.origen || r.origen;
  let proveedor_origen_id = r.proveedor_origen_id;
  if (origen === 'proveedor_directo') {
    if (d.proveedor_origen_id !== undefined) proveedor_origen_id = parseInt(d.proveedor_origen_id) || null;
    if (!proveedor_origen_id) return res.status(400).json({ error: 'Origen directo requiere proveedor_origen_id' });
  } else {
    origen = 'san_geronimo';
    proveedor_origen_id = null;
  }

  db.prepare(`
    UPDATE ifco_remitos_super SET
      n_remito_ifco           = COALESCE(?, n_remito_ifco),
      n_remito_sg             = ?,
      fecha_emision           = COALESCE(?, fecha_emision),
      cliente_id              = ?,
      empresa                 = COALESCE(?, empresa),
      sucursal                = COALESCE(?, sucursal),
      cantidad_despachada     = COALESCE(?, cantidad_despachada),
      producto                = ?,
      transportista           = COALESCE(?, transportista),
      encargado_prov_apellido = COALESCE(?, encargado_prov_apellido),
      encargado_prov_nombre   = COALESCE(?, encargado_prov_nombre),
      encargado_prov_dni      = COALESCE(?, encargado_prov_dni),
      notas                   = COALESCE(?, notas),
      origen                  = ?,
      proveedor_origen_id     = ?,
      actualizado_en          = datetime('now','localtime')
    WHERE id = ?
  `).run(
    d.n_remito_ifco || null,
    d.n_remito_sg !== undefined ? (d.n_remito_sg ? String(d.n_remito_sg).trim() : null) : null,
    d.fecha_emision || null,
    d.cliente_id || null,
    d.empresa || null,
    d.sucursal || null,
    d.cantidad_despachada ? parseInt(d.cantidad_despachada) : null,
    d.producto || null,
    d.transportista || null,
    d.encargado_prov_apellido || null,
    d.encargado_prov_nombre || null,
    d.encargado_prov_dni || null,
    d.notas || null,
    origen,
    proveedor_origen_id,
    req.params.id
  );
  res.json({ ok: true });
});

// PATCH /remitos/:id/seguimiento — marcar/desmarcar seguimiento + nota.
// A diferencia del PATCH genérico (limitado a 'despachado'), esto corre en CUALQUIER
// estado (los remitos que se complican suelen estar sellados/enviados).
router.patch('/remitos/:id/seguimiento', express.json(), function(req, res) {
  const r = db.prepare("SELECT id, eliminado_en FROM ifco_remitos_super WHERE id = ?").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  if (r.eliminado_en) return res.status(400).json({ error: 'Está eliminado. Restauralo primero.' });
  const d = req.body || {};
  const seg = (d.seguimiento === 1 || d.seguimiento === true || d.seguimiento === '1') ? 1 : 0;
  // La nota solo aplica si está marcado; al desmarcar se limpia.
  const notas = seg ? ((d.seguimiento_notas != null && String(d.seguimiento_notas).trim()) ? String(d.seguimiento_notas).trim() : null) : null;
  db.prepare(`
    UPDATE ifco_remitos_super
    SET seguimiento = ?, seguimiento_notas = ?, actualizado_en = datetime('now','localtime')
    WHERE id = ?
  `).run(seg, notas, req.params.id);
  res.json({ ok: true, seguimiento: seg, seguimiento_notas: notas });
});

// DELETE /remitos/:id — soft delete (todos)
router.delete('/remitos/:id', function(req, res) {
  const r = db.prepare("SELECT id FROM ifco_remitos_super WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado o ya eliminado' });
  db.prepare(`UPDATE ifco_remitos_super
              SET eliminado_en = datetime('now','localtime'),
                  eliminado_por_id = ?
              WHERE id = ?`).run(req.user.id || null, req.params.id);
  res.json({ ok: true });
});

// POST /remitos/:id/restaurar — recuperar de papelera
router.post('/remitos/:id/restaurar', function(req, res) {
  const r = db.prepare("SELECT * FROM ifco_remitos_super WHERE id = ?").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  if (!r.eliminado_en) return res.status(400).json({ error: 'No está en papelera' });
  // Validar unicidad antes de restaurar
  const dup = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco = ? AND eliminado_en IS NULL AND id != ?").get(r.n_remito_ifco, req.params.id);
  if (dup) return res.status(409).json({ error: 'Hay otro remito activo con ese mismo número (' + r.n_remito_ifco + '). Eliminá ese o renombrá este antes de restaurar.' });
  db.prepare("UPDATE ifco_remitos_super SET eliminado_en = NULL, eliminado_por_id = NULL WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ════════════════════════════════════════════════════════════════════════════
// ENVÍOS A PROVEEDOR
// ════════════════════════════════════════════════════════════════════════════

router.get('/envios', function(req, res) {
  const f = req.query;
  const papelera = f.papelera === '1' || f.incluir_eliminados === '1';
  let q = `
    SELECT e.*, p.nombre AS proveedor_nombre, p.razon_social AS proveedor_razon,
           u.nombre AS eliminado_por_username,
           porig.nombre AS origen_proveedor_nombre,
           uc.nombre AS usuario_creador_nombre
    FROM ifco_envios_proveedor e
    LEFT JOIN proveedores p ON p.id = e.proveedor_id
    LEFT JOIN proveedores porig ON porig.id = e.origen_proveedor_id
    LEFT JOIN usuarios u ON u.id = e.eliminado_por_id
    LEFT JOIN usuarios uc ON uc.id = e.usuario_id
    WHERE 1=1
  `;
  const p = [];
  if (papelera) q += " AND e.eliminado_en IS NOT NULL";
  else          q += " AND e.eliminado_en IS NULL";
  if (f.estado)       { q += " AND e.estado = ?";       p.push(f.estado); }
  if (f.proveedor_id) { q += " AND e.proveedor_id = ?"; p.push(f.proveedor_id); }
  q += " ORDER BY e.fecha_envio DESC, e.id DESC LIMIT 500";
  res.json(db.prepare(q).all(...p));
});

router.get('/envios/:id', function(req, res) {
  const e = db.prepare(`
    SELECT e.*, p.nombre AS proveedor_nombre, p.razon_social AS proveedor_razon, p.cuit AS proveedor_cuit,
           porig.nombre AS origen_proveedor_nombre, porig.razon_social AS origen_proveedor_razon
    FROM ifco_envios_proveedor e
    LEFT JOIN proveedores p ON p.id = e.proveedor_id
    LEFT JOIN proveedores porig ON porig.id = e.origen_proveedor_id
    WHERE e.id = ?
  `).get(req.params.id);
  if (!e) return res.status(404).json({ error: 'No encontrado' });
  res.json(e);
});

router.post('/envios', function(req, res) {
  const d = req.body || {};
  if (!d.fecha_envio || !d.proveedor_id || !d.cantidad_enviada) {
    return res.status(400).json({ error: 'Faltan datos obligatorios' });
  }
  const cant = parseInt(d.cantidad_enviada);
  if (cant <= 0) return res.status(400).json({ error: 'Cantidad inválida' });

  // Origen del envío: NULL = SG, valor = traspaso desde otro galpón
  let origen_proveedor_id = null;
  if (d.origen_proveedor_id) {
    origen_proveedor_id = parseInt(d.origen_proveedor_id);
    if (isNaN(origen_proveedor_id)) return res.status(400).json({ error: 'origen_proveedor_id inválido' });
    if (origen_proveedor_id === parseInt(d.proveedor_id)) {
      return res.status(400).json({ error: 'El galpón origen y destino no pueden ser el mismo' });
    }
  }

  // Genera n° interno: SG-P-AAAA-NNNN (envío desde SG) o TR-AAAA-NNNN (traspaso entre galpones)
  const year = parsearFechaLocal(d.fecha_envio).getFullYear();   // con new Date() un 1/1 daba el año anterior
  const prefix = origen_proveedor_id ? 'TR-' : 'SG-P-';
  const ultimo = db.prepare(`
    SELECT n_remito_interno FROM ifco_envios_proveedor
    WHERE n_remito_interno LIKE ? ORDER BY id DESC LIMIT 1
  `).get(prefix + year + '-%');

  let nro = 1;
  if (ultimo) {
    const m = String(ultimo.n_remito_interno).match(/-(\d+)$/);
    if (m) nro = parseInt(m[1], 10) + 1;
  }
  const n_remito_interno = prefix + year + '-' + String(nro).padStart(4, '0');
  const token = _genTokenAceptacion();

  try {
    const r = db.prepare(`
      INSERT INTO ifco_envios_proveedor
        (n_remito_interno, fecha_envio, proveedor_id, cantidad_enviada, modelo, notas, usuario_id, aceptacion_token, origen_proveedor_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(n_remito_interno, d.fecha_envio, d.proveedor_id, cant,
           d.modelo || '6420', d.notas || null, req.user.id || null, token, origen_proveedor_id);

    res.json({ id: r.lastInsertRowid, n_remito_interno: n_remito_interno, aceptacion_token: token, origen_proveedor_id: origen_proveedor_id });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

router.patch('/envios/:id/recepcionar', upload.single('escaneo_recepcion'), function(req, res) {
  const d = req.body || {};
  const e = db.prepare("SELECT * FROM ifco_envios_proveedor WHERE id = ?").get(req.params.id);
  if (!e) return res.status(404).json({ error: 'No encontrado' });
  if (!d.fecha_recepcion || d.cantidad_recibida == null) {
    return res.status(400).json({ error: 'Fecha y cantidad recibida requeridas' });
  }
  const recib = parseInt(d.cantidad_recibida);
  if (recib < 0 || recib > e.cantidad_enviada) {
    return res.status(400).json({ error: 'Cantidad recibida inválida (rango 0..' + e.cantidad_enviada + ')' });
  }
  const estado = recib === e.cantidad_enviada ? 'recibido' : 'parcial';

  let escaneo_recepcion_path = e.escaneo_recepcion_path;
  if (req.file) escaneo_recepcion_path = '/data/ifco/' + req.file.filename;

  // Se limpia la resolución de la diferencia: si vuelven a cargar la recepción, la
  // diferencia nueva tiene que volver a aparecer como pendiente (y si ahora coincide,
  // el estado pasa a 'recibido' y deja de contarse solo).
  db.prepare(`
    UPDATE ifco_envios_proveedor SET
      estado = ?, fecha_recepcion = ?, cantidad_recibida = ?,
      notas = COALESCE(?, notas),
      escaneo_recepcion_path = ?,
      diferencia_resuelta_en = NULL,
      diferencia_resolucion = NULL,
      diferencia_resuelta_por_id = NULL,
      actualizado_en = datetime('now','localtime')
    WHERE id = ?
  `).run(estado, d.fecha_recepcion, recib, d.notas || null, escaneo_recepcion_path, req.params.id);

  res.json({ ok: true, estado: estado, cantidad_recibida: recib, escaneo_recepcion_path: escaneo_recepcion_path });
});

// POST /envios/:id/resolver-diferencia — cerrar una diferencia de recepción parcial.
// No mueve stock: solo saca los cajones del bucket "pendiente de revisión". Si lo que
// pasó fue una pérdida real, hay que cargarla aparte como movimiento tipo='perdida'.
router.post('/envios/:id/resolver-diferencia', express.json(), function(req, res) {
  const resolucion = req.body && req.body.resolucion ? String(req.body.resolucion).trim() : '';
  if (resolucion.length < 3) {
    return res.status(400).json({ error: 'Contá en una línea qué pasó con esos cajones' });
  }
  try {
    const e = db.prepare("SELECT id, estado, cantidad_enviada, cantidad_recibida, diferencia_resuelta_en FROM ifco_envios_proveedor WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!e) return res.status(404).json({ error: 'No encontrado' });
    if (e.diferencia_resuelta_en) return res.status(400).json({ error: 'Esta diferencia ya fue resuelta' });
    if (e.estado !== 'parcial' || e.cantidad_enviada <= (e.cantidad_recibida || 0)) {
      return res.status(400).json({ error: 'Este envío no tiene diferencia pendiente' });
    }
    db.prepare(`
      UPDATE ifco_envios_proveedor SET
        diferencia_resuelta_en = datetime('now','localtime'),
        diferencia_resolucion = ?,
        diferencia_resuelta_por_id = ?,
        actualizado_en = datetime('now','localtime')
      WHERE id = ?
    `).run(resolucion, (req.user && req.user.id) || null, e.id);
    res.json({ ok: true, diferencia: e.cantidad_enviada - (e.cantidad_recibida || 0) });
  } catch(err) {
    console.error('[IFCO][resolver-diferencia]', err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /envios/:id — editar (solo si estado='enviado', no parcial/recibido)
router.patch('/envios/:id', function(req, res) {
  const e = db.prepare("SELECT * FROM ifco_envios_proveedor WHERE id = ?").get(req.params.id);
  if (!e) return res.status(404).json({ error: 'No encontrado' });
  if (e.eliminado_en) return res.status(400).json({ error: 'Está eliminado. Restauralo primero.' });
  if (e.estado !== 'enviado') {
    return res.status(400).json({ error: 'Solo se puede editar mientras está en estado "enviado". Estado actual: ' + e.estado });
  }
  const d = req.body || {};
  db.prepare(`
    UPDATE ifco_envios_proveedor SET
      fecha_envio      = COALESCE(?, fecha_envio),
      proveedor_id     = COALESCE(?, proveedor_id),
      cantidad_enviada = COALESCE(?, cantidad_enviada),
      notas            = ?,
      actualizado_en   = datetime('now','localtime')
    WHERE id = ?
  `).run(
    d.fecha_envio || null,
    d.proveedor_id ? parseInt(d.proveedor_id) : null,
    d.cantidad_enviada ? parseInt(d.cantidad_enviada) : null,
    d.notas || null,
    req.params.id
  );
  res.json({ ok: true });
});

router.delete('/envios/:id', function(req, res) {
  const e = db.prepare("SELECT id FROM ifco_envios_proveedor WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
  if (!e) return res.status(404).json({ error: 'No encontrado o ya eliminado' });
  db.prepare(`UPDATE ifco_envios_proveedor
              SET eliminado_en = datetime('now','localtime'),
                  eliminado_por_id = ?
              WHERE id = ?`).run(req.user.id || null, req.params.id);
  res.json({ ok: true });
});

router.post('/envios/:id/restaurar', function(req, res) {
  const e = db.prepare("SELECT * FROM ifco_envios_proveedor WHERE id = ?").get(req.params.id);
  if (!e) return res.status(404).json({ error: 'No encontrado' });
  if (!e.eliminado_en) return res.status(400).json({ error: 'No está en papelera' });
  db.prepare("UPDATE ifco_envios_proveedor SET eliminado_en = NULL, eliminado_por_id = NULL WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ════════════════════════════════════════════════════════════════════════════
// MOVIMIENTOS PUNTUALES (retiros, pérdidas)
// ════════════════════════════════════════════════════════════════════════════

router.get('/movimientos', function(req, res) {
  const f = req.query;
  const papelera = f.papelera === '1' || f.incluir_eliminados === '1';
  let q = `SELECT m.*, u.nombre AS eliminado_por_username,
                  uc.nombre AS usuario_creador_nombre
           FROM ifco_movimientos m
           LEFT JOIN usuarios u ON u.id = m.eliminado_por_id
           LEFT JOIN usuarios uc ON uc.id = m.usuario_id
           WHERE 1=1`;
  const p = [];
  if (papelera) q += " AND m.eliminado_en IS NOT NULL";
  else          q += " AND m.eliminado_en IS NULL";
  if (f.tipo)  { q += " AND m.tipo = ?";   p.push(f.tipo); }
  if (f.desde) { q += " AND m.fecha >= ?"; p.push(f.desde); }
  if (f.hasta) { q += " AND m.fecha <= ?"; p.push(f.hasta); }
  q += " ORDER BY m.fecha DESC, m.id DESC LIMIT 500";
  res.json(db.prepare(q).all(...p));
});

// POST /movimientos/:id/confirmar — confirmar un retiro que está pendiente.
// Un retiro pendiente (pendiente=1) NO cuenta en el stock: se crea al autorizar el retiro,
// cuando todavía no se sabe qué entregó IFCO ni con qué remito. Esto lo confirma.
//
// El N° de remito de IFCO es OBLIGATORIO: es el comprobante de que la entrega existió y la
// clave con la que después la consolidación cruza el movimiento contra el archivo de IFCO.
// Sin número, el retiro no se puede consolidar nunca y el stock queda sin respaldo.
router.post('/movimientos/:id/confirmar', express.json(), function(req, res) {
  try {
    const d = req.body || {};
    const n_remito = d.n_remito != null ? String(d.n_remito).trim() : '';
    if (!n_remito) return res.status(400).json({ error: 'El N° de remito de IFCO es obligatorio para confirmar el retiro' });

    const m = db.prepare("SELECT * FROM ifco_movimientos WHERE id = ? AND eliminado_en IS NULL AND tipo = 'retiro'").get(req.params.id);
    if (!m) return res.status(404).json({ error: 'Retiro no encontrado' });
    if (!m.pendiente) return res.status(400).json({ error: 'Este retiro ya está confirmado' });

    // Un mismo remito de IFCO no puede entrar dos veces: sería stock inflado sin rastro.
    const dup = db.prepare("SELECT id FROM ifco_movimientos WHERE n_remito = ? AND tipo = 'retiro' AND eliminado_en IS NULL AND id <> ?").get(n_remito, m.id);
    if (dup) return res.status(409).json({ error: 'Ya hay un retiro cargado con el remito ' + n_remito + ' (movimiento #' + dup.id + ')' });

    const cantidad = (d.cantidad != null && d.cantidad !== '') ? parseInt(d.cantidad) : m.cantidad;
    if (isNaN(cantidad) || cantidad <= 0) return res.status(400).json({ error: 'La cantidad real tiene que ser un número mayor a cero' });
    const fecha = (d.fecha && String(d.fecha).trim()) || m.fecha;
    const userId = (req.user && req.user.id) || null;

    // El sufijo se arma en JS y se bindea como texto: concatenar el número dentro del SQL
    // deja la conversión a criterio del driver y puede escribir "480.0" en vez de "480".
    const rastro = ' [Confirmado: ' + cantidad + ' cajones reales | Remito: ' + n_remito + ']';
    const tx = db.transaction(function() {
      db.prepare(`
        UPDATE ifco_movimientos
        SET cantidad = ?, n_remito = ?, fecha = ?, pendiente = 0,
            notas = COALESCE(notas, '') || ?
        WHERE id = ?
      `).run(cantidad, n_remito, fecha, rastro, m.id);
      // Si vino de una autorización, cerrarla también: si no, queda "enviada" para siempre.
      db.prepare(`
        UPDATE ifco_autorizaciones_retiro
        SET estado = 'completada', cantidad_real = ?,
            completada_en = datetime('now','localtime'), completada_por_id = ?
        WHERE movimiento_pendiente_id = ? AND eliminado_en IS NULL
          AND estado IN ('pendiente_envio','enviada')
      `).run(cantidad, userId, m.id);
    });
    tx();

    res.json({ ok: true, id: m.id, cantidad: cantidad, n_remito: n_remito, fecha: fecha,
               diferencia: cantidad - (m.cantidad || 0) });
  } catch(e) {
    console.error('[IFCO][movimientos/confirmar]', e);
    res.status(500).json({ error: e.message });
  }
});

router.get('/movimientos/:id', function(req, res) {
  const m = db.prepare("SELECT * FROM ifco_movimientos WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ error: 'No encontrado' });
  res.json(m);
});

router.post('/movimientos', function(req, res) {
  const d = req.body || {};
  if (!d.fecha || !d.tipo || !d.cantidad) return res.status(400).json({ error: 'Faltan datos' });
  if (['retiro','perdida'].indexOf(d.tipo) < 0) return res.status(400).json({ error: 'Tipo inválido' });
  const cant = parseInt(d.cantidad);
  if (cant <= 0) return res.status(400).json({ error: 'Cantidad inválida' });

  // Validar sucursal IFCO si viene (solo aplicable a retiros)
  if (d.sucursal_ifco && ['Buenos Aires','Mendoza'].indexOf(d.sucursal_ifco) < 0) {
    return res.status(400).json({ error: 'sucursal_ifco inválida (esperado: Buenos Aires | Mendoza)' });
  }

  const r = db.prepare(`
    INSERT INTO ifco_movimientos (
      fecha, tipo, cantidad, modelo, n_remito,
      costo_total, moneda, notas, usuario_id,
      sucursal_ifco, encargado_apellido, encargado_nombre, encargado_dni
    )
    VALUES (?, ?, ?, ?, ?,  ?, ?, ?, ?,  ?, ?, ?, ?)
  `).run(
    d.fecha, d.tipo, cant, d.modelo || '6420', d.n_remito || null,
    parseFloat(d.costo_total) || 0, d.moneda || 'ARS', d.notas || null, req.user.id || null,
    d.sucursal_ifco || null, d.encargado_apellido || null, d.encargado_nombre || null, d.encargado_dni || null
  );

  res.json({ id: r.lastInsertRowid });
});

// PATCH /movimientos/:id — editar (siempre permitido)
router.patch('/movimientos/:id', function(req, res) {
  const m = db.prepare("SELECT * FROM ifco_movimientos WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ error: 'No encontrado' });
  if (m.eliminado_en) return res.status(400).json({ error: 'Está eliminado. Restauralo primero.' });
  const d = req.body || {};
  if (d.sucursal_ifco && ['Buenos Aires','Mendoza'].indexOf(d.sucursal_ifco) < 0) {
    return res.status(400).json({ error: 'sucursal_ifco inválida' });
  }
  db.prepare(`
    UPDATE ifco_movimientos SET
      fecha              = COALESCE(?, fecha),
      cantidad           = COALESCE(?, cantidad),
      n_remito           = ?,
      costo_total        = COALESCE(?, costo_total),
      notas              = ?,
      sucursal_ifco      = ?,
      encargado_apellido = ?,
      encargado_nombre   = ?,
      encargado_dni      = ?
    WHERE id = ?
  `).run(
    d.fecha || null,
    d.cantidad ? parseInt(d.cantidad) : null,
    d.n_remito || null,
    d.costo_total != null ? parseFloat(d.costo_total) : null,
    d.notas || null,
    d.sucursal_ifco || null,
    d.encargado_apellido || null,
    d.encargado_nombre || null,
    d.encargado_dni || null,
    req.params.id
  );
  res.json({ ok: true });
});

router.delete('/movimientos/:id', function(req, res) {
  const m = db.prepare("SELECT id, consolidado_en FROM ifco_movimientos WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
  if (!m) return res.status(404).json({ error: 'No encontrado o ya eliminado' });
  if (m.consolidado_en) return res.status(403).json({ error: 'Este registro ya fue consolidado con el archivo IFCO y no se puede eliminar.' });
  db.prepare(`UPDATE ifco_movimientos
              SET eliminado_en = datetime('now','localtime'),
                  eliminado_por_id = ?
              WHERE id = ?`).run(req.user.id || null, req.params.id);
  res.json({ ok: true });
});

router.post('/movimientos/:id/restaurar', function(req, res) {
  const m = db.prepare("SELECT * FROM ifco_movimientos WHERE id = ?").get(req.params.id);
  if (!m) return res.status(404).json({ error: 'No encontrado' });
  if (!m.eliminado_en) return res.status(400).json({ error: 'No está en papelera' });
  db.prepare("UPDATE ifco_movimientos SET eliminado_en = NULL, eliminado_por_id = NULL WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ════════════════════════════════════════════════════════════════════════════
// AUTORIZACIONES DE RETIRO — mail a IFCO autorizando un transportista
// ────────────────────────────────────────────────────────────────────────────
// Flujo:
//   1. Operador crea autorización con datos del transportista
//      → se genera un movimiento 'retiro' con pendiente=1 (no impacta stock)
//   2. Genera preview del mail
//   3. Confirma envío → mail real con SMTP, autorización pasa a 'enviada'
//   4. Cuando IFCO entrega → operador completa con cantidad real
//      → movimiento pasa a pendiente=0 con cantidad ajustada
//   5. Si se cancela → se elimina el movimiento pendiente
// ════════════════════════════════════════════════════════════════════════════

// GET /autorizaciones-retiro — listar (ordenadas por más reciente)
router.get('/autorizaciones-retiro', function(req, res) {
  try {
    const estado = req.query.estado;
    let q = `
      SELECT a.*, u.nombre AS usuario_username, uc.nombre AS completada_por_username
      FROM ifco_autorizaciones_retiro a
      LEFT JOIN usuarios u ON u.id = a.usuario_id
      LEFT JOIN usuarios uc ON uc.id = a.completada_por_id
      WHERE a.eliminado_en IS NULL
    `;
    const p = [];
    if (estado) { q += " AND a.estado = ?"; p.push(estado); }
    q += " ORDER BY a.creado_en DESC LIMIT 100";
    res.json(db.prepare(q).all(...p));
  } catch(e) {
    console.error('[IFCO][autorizaciones-retiro GET]', e);
    res.status(500).json({ error: e.message, stack: e.stack ? e.stack.split('\n').slice(0,3).join(' | ') : null });
  }
});

// POST /autorizaciones-retiro — crear nueva
router.post('/autorizaciones-retiro', express.json(), function(req, res) {
  try {
    const d = req.body || {};
    if (!d.transportista_nombre || !d.transportista_dni || !d.transportista_patente) {
      return res.status(400).json({ error: 'Faltan datos del transportista (nombre, DNI, patente)' });
    }
    const cantidad = parseInt(d.cantidad_estimada);
    if (isNaN(cantidad) || cantidad <= 0) return res.status(400).json({ error: 'Cantidad estimada debe ser un número positivo' });
    if (!d.fecha_autorizada) return res.status(400).json({ error: 'Fecha autorizada requerida' });

    // Crear movimiento pendiente (tipo='retiro', pendiente=1)
    const movR = db.prepare(`
      INSERT INTO ifco_movimientos (fecha, tipo, cantidad, modelo, notas, usuario_id, pendiente)
      VALUES (?, 'retiro', ?, ?, ?, ?, 1)
    `).run(
      d.fecha_autorizada,
      cantidad,
      d.modelo || '6420',
      'Pendiente: autorización a ' + d.transportista_nombre + ' (DNI ' + d.transportista_dni + ', patente ' + d.transportista_patente + ')',
      (req.user && req.user.id) || null
    );

    const autR = db.prepare(`
      INSERT INTO ifco_autorizaciones_retiro
        (fecha_autorizada, transportista_nombre, transportista_dni, transportista_patente,
         cantidad_estimada, estado, movimiento_pendiente_id, notas, usuario_id)
      VALUES (?, ?, ?, ?, ?, 'pendiente_envio', ?, ?, ?)
    `).run(
      d.fecha_autorizada,
      String(d.transportista_nombre).trim(),
      String(d.transportista_dni).trim(),
      String(d.transportista_patente).trim(),
      cantidad,
      movR.lastInsertRowid,
      d.notas ? String(d.notas).trim() : null,
      (req.user && req.user.id) || null
    );

    res.json({ id: autR.lastInsertRowid, movimiento_pendiente_id: movR.lastInsertRowid });
  } catch(e) {
    console.error('[IFCO][autorizaciones-retiro POST]', e);
    res.status(500).json({ error: e.message });
  }
});

// GET /autorizaciones-retiro/:id/preview — preview del mail
router.get('/autorizaciones-retiro/:id/preview', function(req, res) {
  try {
    const a = db.prepare("SELECT * FROM ifco_autorizaciones_retiro WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!a) return res.status(404).json({ error: 'Autorización no encontrada' });

    // Asunto
    const asunto = 'Autorización de retiro de cajones IFCO - SAN GERONIMO SA';

    // HTML
    let html = '<p>Buenos días,</p>';
    html += '<p>Por la presente <b>autorizamos al siguiente transportista</b> a retirar cajones IFCO modelo 6420 desde el centro de IFCO en nombre de <b>SAN GERONIMO SA</b>:</p>';
    html += '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px;margin:14px 0">';
    html += '<tr><td style="padding:6px 14px;font-weight:600;background:#f3f4f6;border:1px solid #e5e7eb">Transportista</td><td style="padding:6px 14px;border:1px solid #e5e7eb">' + a.transportista_nombre + '</td></tr>';
    html += '<tr><td style="padding:6px 14px;font-weight:600;background:#f3f4f6;border:1px solid #e5e7eb">DNI</td><td style="padding:6px 14px;border:1px solid #e5e7eb">' + a.transportista_dni + '</td></tr>';
    html += '<tr><td style="padding:6px 14px;font-weight:600;background:#f3f4f6;border:1px solid #e5e7eb">Patente del vehículo</td><td style="padding:6px 14px;border:1px solid #e5e7eb">' + a.transportista_patente + '</td></tr>';
    html += '<tr><td style="padding:6px 14px;font-weight:600;background:#f3f4f6;border:1px solid #e5e7eb">Fecha estimada de retiro</td><td style="padding:6px 14px;border:1px solid #e5e7eb">' + a.fecha_autorizada + '</td></tr>';
    html += '<tr><td style="padding:6px 14px;font-weight:600;background:#f3f4f6;border:1px solid #e5e7eb">Cantidad estimada</td><td style="padding:6px 14px;border:1px solid #e5e7eb"><b>' + a.cantidad_estimada + ' cajones</b></td></tr>';
    html += '</table>';
    if (a.notas) html += '<p><i>Observaciones: ' + a.notas + '</i></p>';
    html += '<p>Cualquier consulta, responder a este mail.</p>';
    html += '<p>Saludos cordiales,<br><b>SAN GERONIMO SA</b></p>';

    // Texto plano
    let texto = 'Buenos días,\n\nPor la presente AUTORIZAMOS al siguiente transportista a retirar cajones IFCO modelo 6420 desde el centro de IFCO en nombre de SAN GERONIMO SA:\n\n';
    texto += '  Transportista: ' + a.transportista_nombre + '\n';
    texto += '  DNI: ' + a.transportista_dni + '\n';
    texto += '  Patente: ' + a.transportista_patente + '\n';
    texto += '  Fecha estimada: ' + a.fecha_autorizada + '\n';
    texto += '  Cantidad estimada: ' + a.cantidad_estimada + ' cajones\n';
    if (a.notas) texto += '\nObservaciones: ' + a.notas + '\n';
    texto += '\nCualquier consulta, responder a este mail.\n\nSaludos cordiales,\nSAN GERONIMO SA';

    res.json({ asunto: asunto, cuerpo_html: html, cuerpo_texto: texto });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// POST /autorizaciones-retiro/:id/enviar — manda el mail con SMTP
router.post('/autorizaciones-retiro/:id/enviar', express.json(), async function(req, res) {
  try {
    const a = db.prepare("SELECT * FROM ifco_autorizaciones_retiro WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!a) return res.status(404).json({ error: 'Autorización no encontrada' });
    if (a.estado === 'enviada' || a.estado === 'completada') {
      return res.status(400).json({ error: 'Esta autorización ya fue enviada (estado: ' + a.estado + ')' });
    }
    if (a.estado === 'cancelada') return res.status(400).json({ error: 'Esta autorización fue cancelada' });

    const to = (req.body && req.body.to) || null;
    const cc = (req.body && req.body.cc) || null;
    const asunto = (req.body && req.body.asunto) || 'Autorización de retiro de cajones IFCO';
    const cuerpo_html = (req.body && req.body.cuerpo_html) || '';
    const cuerpo_texto = (req.body && req.body.cuerpo_texto) || '';
    if (!to) return res.status(400).json({ error: 'Destinatario requerido' });

    const mailRes = await _enviarMailIFCO({
      tipo: 'autorizacion_retiro',
      to: to, cc: cc, asunto: asunto,
      cuerpo_html: cuerpo_html, cuerpo_texto: cuerpo_texto,
      related_ids: [a.id],
      usuario_id: req.user && req.user.id
    });
    if (!mailRes.success) return res.status(500).json({ error: 'Error enviando mail: ' + mailRes.error });

    db.prepare(`
      UPDATE ifco_autorizaciones_retiro
      SET estado = 'enviada', mail_enviado_a = ?, mail_enviado_en = datetime('now','localtime'), mail_message_id = ?
      WHERE id = ?
    `).run(to, mailRes.messageId || null, a.id);

    res.json({ ok: true, message_id: mailRes.messageId });
  } catch(e) {
    console.error('[IFCO][autorizaciones-retiro/enviar]', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /autorizaciones-retiro/:id/completar — registra la entrega real con cantidad ajustada + n_remito
router.post('/autorizaciones-retiro/:id/completar', express.json(), function(req, res) {
  try {
    const a = db.prepare("SELECT * FROM ifco_autorizaciones_retiro WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!a) return res.status(404).json({ error: 'Autorización no encontrada' });
    if (a.estado !== 'enviada' && a.estado !== 'pendiente_envio') {
      return res.status(400).json({ error: 'Solo se pueden completar autorizaciones en estado "enviada" o "pendiente_envio". Estado actual: ' + a.estado });
    }
    const cantidadReal = parseInt(req.body && req.body.cantidad_real);
    if (isNaN(cantidadReal) || cantidadReal < 0) {
      return res.status(400).json({ error: 'Cantidad real debe ser un número >= 0' });
    }
    const n_remito = req.body && req.body.n_remito ? String(req.body.n_remito).trim() : null;
    if (!n_remito) return res.status(400).json({ error: 'N° de remito IFCO es requerido al completar' });

    // Pasar el movimiento de pendiente=1 a pendiente=0 con cantidad ajustada + n_remito
    if (a.movimiento_pendiente_id) {
      db.prepare(`
        UPDATE ifco_movimientos
        SET cantidad = ?, n_remito = ?, pendiente = 0,
            notas = COALESCE(notas, '') || ' [Confirmado: ' || ? || ' cajones reales | Remito: ' || ? || ']'
        WHERE id = ?
      `).run(cantidadReal, n_remito, cantidadReal, n_remito, a.movimiento_pendiente_id);
    } else {
      // Si por alguna razón no había movimiento pendiente, crearlo ahora
      const movR = db.prepare(`
        INSERT INTO ifco_movimientos (fecha, tipo, cantidad, modelo, n_remito, notas, usuario_id, pendiente)
        VALUES (date('now','localtime'), 'retiro', ?, '6420', ?, ?, ?, 0)
      `).run(cantidadReal, n_remito, 'Retiro confirmado por autorización #' + a.id, (req.user && req.user.id) || null);
      db.prepare("UPDATE ifco_autorizaciones_retiro SET movimiento_pendiente_id = ? WHERE id = ?").run(movR.lastInsertRowid, a.id);
    }

    db.prepare(`
      UPDATE ifco_autorizaciones_retiro
      SET estado = 'completada', cantidad_real = ?, completada_en = datetime('now','localtime'), completada_por_id = ?
      WHERE id = ?
    `).run(cantidadReal, (req.user && req.user.id) || null, a.id);

    res.json({ ok: true, cantidad_real: cantidadReal, diferencia: cantidadReal - a.cantidad_estimada, n_remito: n_remito });
  } catch(e) {
    console.error('[IFCO][autorizaciones-retiro/completar]', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /autorizaciones-retiro/:id/cancelar — cancela la autorización y la manda a papelera
// (también elimina el movimiento pendiente para que no quede como retiro fantasma)
router.post('/autorizaciones-retiro/:id/cancelar', express.json(), function(req, res) {
  try {
    const a = db.prepare("SELECT * FROM ifco_autorizaciones_retiro WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!a) return res.status(404).json({ error: 'Autorización no encontrada' });
    if (a.estado === 'completada') return res.status(400).json({ error: 'No se puede cancelar una autorización ya completada' });

    if (a.movimiento_pendiente_id) {
      db.prepare("UPDATE ifco_movimientos SET eliminado_en = datetime('now','localtime') WHERE id = ?").run(a.movimiento_pendiente_id);
    }
    db.prepare(`
      UPDATE ifco_autorizaciones_retiro
      SET estado = 'cancelada',
          eliminado_en = datetime('now','localtime'),
          notas = COALESCE(notas, '') || ' [Cancelada: ' || COALESCE(?, 'sin motivo') || ']'
      WHERE id = ?
    `).run(req.body && req.body.motivo ? String(req.body.motivo).trim() : null, a.id);

    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// DELETE /autorizaciones-retiro/:id — eliminar (admin only, manda a papelera)
router.delete('/autorizaciones-retiro/:id', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Solo admin puede eliminar autorizaciones' });
  }
  try {
    const a = db.prepare("SELECT * FROM ifco_autorizaciones_retiro WHERE id = ?").get(req.params.id);
    if (!a) return res.status(404).json({ error: 'No encontrada' });
    if (a.movimiento_pendiente_id) {
      db.prepare("UPDATE ifco_movimientos SET eliminado_en = datetime('now','localtime') WHERE id = ?").run(a.movimiento_pendiente_id);
    }
    db.prepare("UPDATE ifco_autorizaciones_retiro SET eliminado_en = datetime('now','localtime') WHERE id = ?").run(a.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// POST /autorizaciones-retiro/limpiar-pruebas — borra todas las no completadas (admin only)
// Útil para limpiar las autorizaciones de prueba que quedaron en la base.
router.post('/autorizaciones-retiro/limpiar-pruebas', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo admin' });
  try {
    // Buscar todas las no completadas (incluyendo canceladas que no fueron borradas)
    const noCompletadas = db.prepare(`
      SELECT id, movimiento_pendiente_id FROM ifco_autorizaciones_retiro
      WHERE estado != 'completada'
    `).all();
    const ids = noCompletadas.map(function(r){ return r.id; });
    const movIds = noCompletadas.map(function(r){ return r.movimiento_pendiente_id; }).filter(Boolean);

    const tx = db.transaction(function(){
      // Eliminar movimientos pendientes asociados
      if (movIds.length > 0) {
        const placeholders = movIds.map(function(){return '?';}).join(',');
        db.prepare("UPDATE ifco_movimientos SET eliminado_en = datetime('now','localtime') WHERE id IN (" + placeholders + ")").run(...movIds);
      }
      // Mandar a papelera las autorizaciones
      db.prepare("UPDATE ifco_autorizaciones_retiro SET eliminado_en = datetime('now','localtime') WHERE estado != 'completada' AND eliminado_en IS NULL").run();
    });
    tx();
    res.json({ ok: true, eliminadas: ids.length, movimientos_eliminados: movIds.length });
  } catch(e) {
    console.error('[IFCO][limpiar-pruebas]', e);
    res.status(500).json({ error: e.message });
  }
});

// PATCH /admin/fecha-remito — corrección puntual de fecha de un remito (admin only)
// Útil cuando un operador cargó la fecha mal y el remito está bloqueado por estar presentado.
// Body: { n_remito_ifco: "00015-01579690", fecha_emision: "2026-11-15" }
router.patch('/admin/fecha-remito', express.json(), function(req, res) {
  if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo admin' });
  try {
    const d = req.body || {};
    if (!d.n_remito_ifco) return res.status(400).json({ error: 'n_remito_ifco requerido' });
    if (!d.fecha_emision || !/^\d{4}-\d{2}-\d{2}$/.test(d.fecha_emision)) {
      return res.status(400).json({ error: 'fecha_emision en formato YYYY-MM-DD requerida' });
    }
    const r = db.prepare("UPDATE ifco_remitos_super SET fecha_emision = ? WHERE n_remito_ifco = ? AND eliminado_en IS NULL").run(d.fecha_emision, d.n_remito_ifco);
    if (r.changes === 0) return res.status(404).json({ error: 'Remito no encontrado' });
    res.json({ ok: true, n_remito_ifco: d.n_remito_ifco, fecha_emision_nueva: d.fecha_emision });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /mails-log — historial de mails enviados (últimos 100)
router.get('/mails-log', function(req, res) {
  try {
    const tipo = req.query.tipo;
    let q = `
      SELECT l.*, u.nombre AS enviado_por_username
      FROM ifco_mails_log l
      LEFT JOIN usuarios u ON u.id = l.enviado_por_id
      WHERE 1=1
    `;
    const p = [];
    if (tipo) { q += " AND l.tipo = ?"; p.push(tipo); }
    q += " ORDER BY l.enviado_en DESC LIMIT 100";
    res.json(db.prepare(q).all(...p));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /manual — descarga el manual del módulo en PDF (accesible para todos los usuarios)
router.get('/manual', function(req, res) {
  // Se busca el archivo en estos paths, en orden:
  // src/static/ tiene prioridad porque se reescribe en cada deploy (a diferencia
  // de data/, que en Railway suele estar montado como volume persistente).
  const candidates = [
    path.join(__dirname, '../static/Manual_Modulo_IFCO.pdf'),
    path.join(__dirname, '../../data/Manual_Modulo_IFCO.pdf'),
    path.join(__dirname, '../../data/manuales/Manual_Modulo_IFCO.pdf'),
    path.join(UPLOAD_DIR, 'Manual_Modulo_IFCO.pdf')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return res.download(p, 'Manual_Modulo_IFCO.pdf');
    }
  }
  res.status(404).json({ error: 'Manual no disponible. El admin debe subirlo al servidor en src/static/Manual_Modulo_IFCO.pdf' });
});

// ─────────────────────────────────────────────────────────────────────────────
// ENDPOINT TEMPORAL — corregir fecha de un remito mal cargado
// Solo admin. Body: { n_remito_ifco, fecha_nueva (YYYY-MM-DD) }
// Una vez corregidos los casos puntuales, este endpoint se puede borrar.
// ─────────────────────────────────────────────────────────────────────────────
router.post('/admin/fix-fecha-despacho', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') {
    return res.status(403).json({ ok: false, error: 'Solo admin' });
  }
  const { n_remito_ifco, fecha_nueva } = req.body || {};
  if (!n_remito_ifco || !fecha_nueva) {
    return res.status(400).json({ ok: false, error: 'Faltan n_remito_ifco o fecha_nueva' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha_nueva)) {
    return res.status(400).json({ ok: false, error: 'fecha_nueva debe ser YYYY-MM-DD' });
  }
  try {
    const row = db.prepare("SELECT id, n_remito_ifco, fecha_emision, estado FROM ifco_remitos_super WHERE n_remito_ifco = ?").get(n_remito_ifco);
    if (!row) return res.status(404).json({ ok: false, error: 'Remito no encontrado' });
    const fechaVieja = row.fecha_emision;
    db.prepare("UPDATE ifco_remitos_super SET fecha_emision = ? WHERE id = ?").run(fecha_nueva, row.id);
    console.log(`[IFCO][admin][fix-fecha] Remito ${n_remito_ifco} (id ${row.id}): ${fechaVieja} → ${fecha_nueva} por usuario ${req.user.username || req.user.email}`);
    return res.json({ ok: true, id: row.id, n_remito_ifco: row.n_remito_ifco, fecha_anterior: fechaVieja, fecha_nueva: fecha_nueva, estado: row.estado });
  } catch(e) {
    console.error('[IFCO][admin][fix-fecha]', e);
    return res.status(500).json({ ok: false, error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// RESUMEN — stocks calculados + alertas + saldos por contraparte
// ════════════════════════════════════════════════════════════════════════════

router.get('/resumen', function(req, res) {
  const get = function(sql, ...p) { return (db.prepare(sql).get(...p) || {}).total || 0; };

  // Movimientos puntuales
  const retirado = get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='retiro' AND eliminado_en IS NULL AND pendiente=0");
  const perdido  = get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='perdida' AND eliminado_en IS NULL AND pendiente=0");

  // Saldo de cada galpón, con el cálculo unificado (_calcSaldoProveedor). Se calcula una
  // sola vez y sirve para dos cosas: el KPI "En proveedores" (la suma) y la tabla de saldos
  // (los > 0). Antes el KPI hacía su propia agregación y no coincidía con la tabla de al
  // lado: contaba doble los traspasos entre galpones, restaba las recepciones R22 (que no
  // bajan el saldo del proveedor) y no restaba los despachos directos ya sellados.
  // Los saldos negativos se suman crudos, a propósito: son errores de carga y el KPI no
  // tiene que taparlos.
  const saldos_proveedores = db.prepare(`
    SELECT id, nombre AS proveedor_nombre FROM proveedores
  `).all().map(function(p){
    return { proveedor_id: p.id, proveedor_nombre: p.proveedor_nombre, pendiente: _calcSaldoProveedor(p.id) };
  });
  const en_proveedores = saldos_proveedores.reduce(function(a, p){ return a + p.pendiente; }, 0);

  // Cajones que SG despachó a un galpón y el galpón nunca confirmó haber recibido
  // (recepciones parciales sin resolver). No están en ningún piso pero siguen siendo
  // nuestros frente a IFCO, así que van aparte para que el total cierre.
  const dif_pendientes = _diferenciasEnvioPendientes();

  // Cajones viajando a una cadena con el remito todavía sin sellar. Toma los DOS orígenes:
  // los que salieron del piso de SG y los que salieron directo de un galpón. Los directos
  // vivían en el saldo del galpón hasta que el remito volvía sellado; desde el 26/8/2026 el
  // saldo los descuenta al despacharlos, así que si no entraran acá se caerían del total que
  // le rendimos a IFCO — y ese total no puede achicarse porque falte un papel.
  const en_transito = get(`
    SELECT COALESCE(SUM(cantidad_despachada),0) AS total
    FROM ifco_remitos_super
    WHERE estado = 'despachado'
      AND eliminado_en IS NULL
  `);

  // PISO actual: usa la función unificada _calcStockSG()
  // (los faltantes manuales históricos ya NO se restan; la fuente oficial de
  // diferencias es la consolidación semanal contra IFCO)
  const piso = _calcStockSG();
  // Total a rendir a IFCO: los dos pisos + lo que está viajando + las diferencias sin
  // resolver (que no están en ningún piso, pero IFCO nos las sigue contando).
  const bajo_responsabilidad = piso + en_proveedores + en_transito + dif_pendientes.total;

  // Alertas — sellados >= 25 días sin presentar
  const urgentes_presentar = db.prepare(`
    SELECT id, n_remito_ifco, fecha_sellado, empresa, sucursal,
      cantidad_recibida, cantidad_rechazada,
      CAST(julianday('now','localtime') - julianday(fecha_sellado) AS INTEGER) AS dias
    FROM ifco_remitos_super
    WHERE estado = 'sellado'
      AND eliminado_en IS NULL
      AND julianday('now','localtime') - julianday(fecha_sellado) >= 25
    ORDER BY fecha_sellado ASC
  `).all();

  const sin_sellar = db.prepare(`
    SELECT id, n_remito_ifco, fecha_emision, empresa, sucursal, cantidad_despachada,
      CAST(julianday('now','localtime') - julianday(fecha_emision) AS INTEGER) AS dias
    FROM ifco_remitos_super
    WHERE estado = 'despachado'
      AND eliminado_en IS NULL
      AND julianday('now','localtime') - julianday(fecha_emision) >= 30
    ORDER BY fecha_emision ASC
  `).all();

  const envios_vencidos = db.prepare(`
    SELECT e.id, e.n_remito_interno, e.fecha_envio, e.cantidad_enviada,
      p.nombre AS proveedor_nombre,
      CAST(julianday('now','localtime') - julianday(e.fecha_envio) AS INTEGER) AS dias
    FROM ifco_envios_proveedor e
    LEFT JOIN proveedores p ON p.id = e.proveedor_id
    WHERE e.estado = 'enviado'
      AND e.eliminado_en IS NULL
      AND julianday('now','localtime') - julianday(e.fecha_envio) >= 15
    ORDER BY e.fecha_envio ASC
  `).all();

  // Estado del talonario activo
  const tal = db.prepare("SELECT * FROM ifco_talonarios WHERE activo = 1 LIMIT 1").get();
  let talonario_alerta = null, talonario_info = null;
  if (tal) {
    const u = db.prepare(`
      SELECT n_remito_ifco FROM ifco_remitos_super
      WHERE talonario_id = ? AND eliminado_en IS NULL ORDER BY id DESC LIMIT 1
    `).get(tal.id);
    let proxNum = tal.numero_desde;
    if (u) {
      const m = String(u.n_remito_ifco).match(/-(\d+)$/);
      if (m) proxNum = parseInt(m[1], 10) + 1;
    }
    const disp = Math.max(0, tal.numero_hasta - proxNum + 1);
    let dias_cai = null;
    if (tal.vto_cai) {
      dias_cai = Math.floor((new Date(tal.vto_cai) - new Date()) / (1000*60*60*24));
    }
    talonario_info = { serie: tal.serie, disponibles: disp, dias_cai: dias_cai };
    if (disp < 100 || (dias_cai !== null && dias_cai < 60)) {
      talonario_alerta = {
        serie: tal.serie,
        disponibles: disp,
        dias_cai: dias_cai,
        razon: disp < 100 ? 'pocos_remitos' : 'cai_vence'
      };
    }
  }

  // Saldos por cliente
  const por_cliente = db.prepare(`
    SELECT
      cliente_id, empresa,
      SUM(CASE WHEN estado='despachado' THEN cantidad_despachada ELSE 0 END) AS en_transito,
      SUM(CASE WHEN estado='sellado' THEN 1 ELSE 0 END) AS sellados_pendientes_count
    FROM ifco_remitos_super
    WHERE estado IN ('despachado','sellado') AND eliminado_en IS NULL
    GROUP BY cliente_id, empresa
    HAVING en_transito > 0 OR sellados_pendientes_count > 0
    ORDER BY en_transito DESC, sellados_pendientes_count DESC
  `).all();

  // Saldos por proveedor — los mismos que ya sumó el KPI, solo los que tienen cajones
  const por_proveedor = saldos_proveedores
    .filter(function(x){ return x.pendiente > 0; })
    .sort(function(a,b){ return b.pendiente - a.pendiente; });

  res.json({
    stock: {
      piso: piso,
      en_proveedores: en_proveedores,
      en_transito: en_transito,
      dif_pendientes: dif_pendientes.total,
      bajo_responsabilidad: bajo_responsabilidad,
      perdidas_acumuladas: perdido,
      retirado_total: retirado
    },
    alertas: {
      urgentes_presentar: urgentes_presentar,
      sin_sellar: sin_sellar,
      envios_vencidos: envios_vencidos,
      talonario: talonario_alerta
    },
    saldos: {
      por_cliente: por_cliente,
      por_proveedor: por_proveedor
    },
    diferencias_pendientes: dif_pendientes.items,
    talonario: talonario_info
  });
});

// ════════════════════════════════════════════════════════════════════════════
// CATÁLOGOS auxiliares (para los selects de la UI)
// ════════════════════════════════════════════════════════════════════════════

router.get('/proveedores', function(req, res) {
  const rows = db.prepare(`
    SELECT id, nombre, razon_social, cuit FROM proveedores
    WHERE activo = 1 ORDER BY nombre
  `).all();
  res.json(rows);
});

// ── LOS GALPONES ASOCIADOS ──────────────────────────────────────────────────
// Es la lista que se ve en el módulo IFCO bajo ese nombre. La sirve /proveedores
// (de ahí sale el mismo padrón), pero acá se devuelve con el envoltorio
// {ok,data} y con UN dato más: si ese galpón realmente mueve IFCOs.
//
// Para qué sirve la distinción: el padrón tiene proveedores que nunca operaron
// con envases. En el desplegable de "a qué galpón entra este usuario" mezclarlos
// con los que sí operan hace elegir mal, y elegir mal ahí significa que los
// remitos que ese operador carga desde el celular salen con el origen cambiado.
//
// No se filtran los que no operan: un galpón recién dado de alta todavía no
// movió nada y es justo cuando hay que asignarle la gente. Se marcan, nada más.
router.get('/galpones', function (req, res) {
  try {
    // Las columnas de IFCO cambiaron con el tiempo (origen_proveedor_id no está
    // en todas las bases). Se pregunta antes de nombrarlas: una columna que no
    // existe voltea la consulta entera y el desplegable queda vacío.
    const cols = (t) => {
      try { return new Set(db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name)); }
      catch (_) { return new Set(); }
    };
    const envios = cols('ifco_envios_proveedor');
    const recep = cols('ifco_recepciones_proveedor');
    const stocks = cols('ifco_stocks_reales');

    const partes = [];
    if (stocks.has('proveedor_id')) {
      partes.push(`(SELECT COUNT(*) FROM ifco_stocks_reales s
                    WHERE s.deposito_tipo='proveedor' AND s.proveedor_id = p.id)`);
    }
    if (envios.has('proveedor_id')) {
      const orig = envios.has('origen_proveedor_id') ? ' OR e.origen_proveedor_id = p.id' : '';
      partes.push(`(SELECT COUNT(*) FROM ifco_envios_proveedor e
                    WHERE e.eliminado_en IS NULL AND (e.proveedor_id = p.id${orig}))`);
    }
    if (recep.has('proveedor_id')) {
      partes.push(`(SELECT COUNT(*) FROM ifco_recepciones_proveedor r
                    WHERE r.eliminado_en IS NULL AND r.proveedor_id = p.id)`);
    }
    const movs = partes.length ? partes.join(' + ') : '0';

    const rows = db.prepare(`
      SELECT p.id, p.nombre, p.razon_social, p.cuit, (${movs}) AS movimientos_ifco
      FROM proveedores p
      WHERE p.activo = 1
      ORDER BY p.nombre
    `).all();
    res.json({ ok: true, data: rows.map((g) => ({ ...g, opera_en_ifco: g.movimientos_ifco > 0 })) });
  } catch (e) {
    // Contestar el error en vez de morir en silencio: el desplegable lo muestra.
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// ENDPOINT TEMPORAL — DIAGNÓSTICO read-only del dropdown de proveedores IFCO
// (branch andy/fix-galpones-tipo-naturaleza). Se remueve en el mismo PR tras leerlo.
// NO escribe nada: solo SELECTs. admin-only. Sirve para ver POR QUÉ el dropdown del
// modal de usuario queda en "Cargando proveedores" en prod, ya que el filtro
// tipo_naturaleza='GALPON' del brief NO existe en el código (la columna no existe).
//   GET /api/ifco/_diag_galpones
// ════════════════════════════════════════════════════════════════════════════
router.get('/_diag_galpones', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo admin' });
  const safe = (label, fn) => { try { return fn(); } catch (e) { return { error: e.message, _label: label }; } };

  // 1) Lo que DE VERDAD dispara el front (relevado en panel.html):
  const front = {
    dropdown_modal_usuario: 'GET /api/ifco/proveedores  (usrCargarProveedoresIfco → panel.html)',
    dropdown_galpones_asociados_OK: 'GET /api/abasto/proveedores  (abCargarProveedores → panel.html)',
    nota: 'Ninguno filtra por tipo_naturaleza: esa columna/filtro no existe en el código.'
  };

  // 2) Qué devuelve el endpoint del dropdown ROTO (misma query exacta que /proveedores).
  const endpoint_ifco = safe('ifco', () => {
    const q = "SELECT id, nombre, razon_social, cuit FROM proveedores WHERE activo = 1 ORDER BY nombre";
    const rows = db.prepare(q).all();
    return { query: q, count: rows.length, sample: rows.slice(0, 15) };
  });

  // 3) Qué devuelve el endpoint del dropdown que SÍ funciona (Galpones Asociados).
  const endpoint_abasto = safe('abasto', () => {
    const q = "SELECT p.id, p.nombre, p.activo FROM proveedores p LEFT JOIN partidas pa ON pa.proveedor_id = p.id AND pa.estado IN ('activa','parcial') WHERE p.activo = 1 GROUP BY p.id ORDER BY p.nombre";
    const rows = db.prepare(q).all();
    return { query: q, count: rows.length };
  });

  // 4) Estado crudo de la tabla proveedores.
  const tabla_proveedores = safe('tabla', () => ({
    total:     db.prepare("SELECT COUNT(*) c FROM proveedores").get().c,
    activos:   db.prepare("SELECT COUNT(*) c FROM proveedores WHERE activo = 1").get().c,
    inactivos: db.prepare("SELECT COUNT(*) c FROM proveedores WHERE activo = 0 OR activo IS NULL").get().c
  }));

  // 5) HIPÓTESIS CLAVE: ¿los galpones que IFCO REALMENTE usa están activo=1? Si están en
  //    activo=0 (o borrados), el WHERE activo=1 los saca del dropdown → "no aparecen".
  //    proveedor_id usados por IFCO = UNION de las 3 tablas de movimientos (sin NULL).
  const galpones_ifco_usados = safe('galpones', () => {
    const ids = new Set();
    const collect = (sql) => { try { db.prepare(sql).all().forEach(r => { if (r.proveedor_id != null) ids.add(r.proveedor_id); }); } catch (_) {} };
    collect("SELECT DISTINCT proveedor_id FROM ifco_stocks_reales WHERE deposito_tipo='proveedor'");
    collect("SELECT DISTINCT proveedor_id FROM ifco_envios_proveedor WHERE eliminado_en IS NULL");
    collect("SELECT DISTINCT origen_proveedor_id AS proveedor_id FROM ifco_envios_proveedor WHERE origen_proveedor_id IS NOT NULL AND eliminado_en IS NULL");
    collect("SELECT DISTINCT proveedor_id FROM ifco_recepciones_proveedor WHERE eliminado_en IS NULL");
    const detalle = [...ids].sort((a, b) => a - b).map(id => {
      const p = db.prepare("SELECT id, nombre, activo FROM proveedores WHERE id = ?").get(id);
      return { proveedor_id: id, existe: !!p, nombre: p ? p.nombre : null, activo: p ? p.activo : null,
        en_dropdown_ifco: !!(p && p.activo === 1) };
    });
    return {
      galpones_usados: detalle.length,
      en_dropdown: detalle.filter(d => d.en_dropdown_ifco).length,
      faltan_del_dropdown: detalle.filter(d => !d.en_dropdown_ifco).length,
      detalle
    };
  });

  res.json({ ok: true, generado: db.prepare("SELECT datetime('now','localtime') t").get().t,
    diagnostico: { front, endpoint_ifco, endpoint_abasto, tabla_proveedores, galpones_ifco_usados } });
});

router.get('/clientes-dedicados', function(req, res) {
  // dedicados_clientes existe pero no está creada en db.js — la query es defensiva
  try {
    const rows = db.prepare(`
      SELECT id, nombre, empresa, supermercado, telefono FROM dedicados_clientes
      WHERE activo = 1 ORDER BY empresa, nombre
    `).all();
    res.json(rows);
  } catch(e) {
    res.json([]);
  }
});

// ════════════════════════════════════════════════════════════════════════════
// SALDO POR PROVEEDOR (para vista imprimible del envío)
// ════════════════════════════════════════════════════════════════════════════

// Saldo del proveedor:
//   + cajones que SG envió al proveedor (envío entero; en recepción parcial, lo confirmado)
//   - cajones que SG recibió del proveedor en su depósito (recepciones de mercadería)
//   - cajones despachados a súper como "directo desde este proveedor" (desde que SALEN)
//
// Todos los cálculos excluyen registros eliminados (papelera).
function _calcSaldoProveedor(provId) {
  // Cajones que tiene en su galpón (saldo positivo):
  // = lo que SG le envió + lo que recibió de traspasos (es destino)
  //
  // Se cuenta el envío ENTERO, no `cantidad_enviada - cantidad_recibida`: cantidad_recibida
  // es el ACUSE DE RECIBO del galpón (cuántos cajones confirmó que le llegaron), no cajones
  // devueltos a SG. Restarla hacía que un envío confirmado se cancelara solo, y que el
  // estado 'recibido' quedara afuera del saldo: el galpón confirmaba 500 cajones y su saldo
  // daba 0. Es el mismo criterio que la columna oficial de la cuenta corriente
  // (_cuentaCorrienteProveedor: "el envío entero suma al proveedor").
  //
  // Única excepción, la recepción PARCIAL: el galpón se hace cargo solo de lo que confirmó.
  // La diferencia no es suya ni de SG (salió de SG y nunca llegó al galpón) → queda pendiente
  // de revisión, ver _diferenciasEnvioPendientes(). Por eso COALESCE(recibida, enviada):
  //   'enviado'  → recibida IS NULL      → cuenta cantidad_enviada
  //   'recibido' → recibida = enviada    → cuenta lo mismo
  //   'parcial'  → recibida < enviada    → cuenta solo lo confirmado
  const enviado = db.prepare(`
    SELECT COALESCE(SUM(COALESCE(cantidad_recibida, cantidad_enviada)), 0) AS total
    FROM ifco_envios_proveedor
    WHERE proveedor_id = ? AND eliminado_en IS NULL
      AND estado IN ('enviado','parcial','recibido')
  `).get(provId).total || 0;

  // Cajones que devolvió con mercadería a SG (resta)
  const recibidoEnSG = db.prepare(`
    SELECT COALESCE(SUM(cantidad), 0) AS total
    FROM ifco_recepciones_proveedor
    WHERE proveedor_id = ? AND eliminado_en IS NULL
      AND (es_r22 IS NULL OR es_r22 = 0)
      AND (estado IS NULL OR estado = 'recibido')
  `).get(provId).total || 0;

  // Cajones que salieron del galpón directo a una cadena (resta).
  //
  // Descuentan desde que se DESPACHAN, no desde que el remito vuelve sellado (Pablo,
  // 26/8/2026: "tiene que restarle al proveedor los que ya despachó independientemente si
  // están sellados o no"). El galpón entregó los cajones y no los tiene más; que el papel
  // todavía no haya vuelto firmado es un problema de papeles, no de dónde están los cajones.
  // Antes, un galpón que despachaba seguido acumulaba en su saldo cajones que ya no tenía, y
  // el conteo físico daba corto contra el sistema todas las semanas sin explicación visible.
  //
  // Los cajones NO desaparecen del total que le rendimos a IFCO: pasan al bucket "en tránsito
  // a súper", que ahora toma los directos además de los despachos de SG.
  const directosSalidos = db.prepare(`
    SELECT COALESCE(SUM(
      COALESCE(cantidad_recibida, cantidad_despachada) +
      CASE WHEN rechazo_destino = 'san_geronimo' THEN COALESCE(cantidad_rechazada, 0) ELSE 0 END
    ), 0) AS total
    FROM ifco_remitos_super
    WHERE proveedor_origen_id = ?
      AND origen = 'proveedor_directo'
      AND estado IN ('despachado','sellado','enviado','presentado')
      AND eliminado_en IS NULL
  `).get(provId).total || 0;

  // Cajones que envió a OTRO galpón (traspasos donde este proveedor es origen). Resta.
  // Solo cuenta cuando ya se aceptaron o están en tránsito (no canceladas).
  const traspasosEnviados = db.prepare(`
    SELECT COALESCE(SUM(cantidad_enviada), 0) AS total
    FROM ifco_envios_proveedor
    WHERE origen_proveedor_id = ? AND eliminado_en IS NULL
      AND estado IN ('enviado','parcial','recibido')
  `).get(provId).total || 0;

  return enviado - recibidoEnSG - directosSalidos - traspasosEnviados;
}

// ── Diferencias de recepción pendientes de revisión ────────────────────────────
// Cuando el galpón confirma MENOS cajones de los que SG despachó (estado='parcial'),
// esos cajones no están en ningún piso: salieron de SG (el piso ya los restó) y nunca
// llegaron al galpón (su saldo solo cuenta lo confirmado). Pero siguen siendo
// responsabilidad nuestra frente a IFCO, así que se muestran como un tercer bucket
// hasta que alguien los resuelva: registrando la pérdida, corrigiendo la cantidad,
// o marcándolos revisados (las tres escriben diferencia_resuelta_en).
//
// No se guarda nada: la diferencia se deriva de las cantidades del propio envío.
// provId opcional — sin él, devuelve el total de todos los galpones.
function _diferenciasEnvioPendientes(provId) {
  const where = provId ? 'AND e.proveedor_id = ?' : '';
  const params = provId ? [provId] : [];
  try {
    const items = db.prepare(`
      SELECT e.id, e.n_remito_interno, e.fecha_envio, e.fecha_recepcion,
             e.proveedor_id, p.nombre AS proveedor_nombre,
             e.cantidad_enviada, e.cantidad_recibida,
             (e.cantidad_enviada - COALESCE(e.cantidad_recibida,0)) AS diferencia,
             e.notas
      FROM ifco_envios_proveedor e
      LEFT JOIN proveedores p ON p.id = e.proveedor_id
      WHERE e.estado = 'parcial'
        AND e.eliminado_en IS NULL
        AND e.diferencia_resuelta_en IS NULL
        AND e.cantidad_enviada > COALESCE(e.cantidad_recibida, 0)
        ${where}
      ORDER BY e.fecha_envio DESC
    `).all(...params);
    const total = items.reduce(function(a, x){ return a + (x.diferencia || 0); }, 0);
    return { total: total, items: items };
  } catch(e) {
    console.error('[IFCO][_diferenciasEnvioPendientes]', e.message);
    return { total: 0, items: [] };
  }
}

// El "stock físico" del proveedor (saldo menos los despachos sin sellar) vivía acá y se sacó:
// no lo usa nadie, y desde el 26/8/2026 ya no habría diferencia que calcular — el saldo
// descuenta el directo al despacharlo, así que _calcSaldoProveedor ES el físico. Si alguna
// vez hace falta separarlos de nuevo para cuadrar contra un conteo,
// es una resta: saldo − SUM(cantidad_despachada) de los directos en estado 'despachado'.

router.get('/saldo-proveedor/:id', function(req, res) {
  const provId = parseInt(req.params.id);
  if (!provId) return res.status(400).json({ error: 'ID proveedor inválido' });
  const pendiente = _calcSaldoProveedor(provId);
  res.json({ proveedor_id: provId, pendiente: pendiente });
});

// LISTA: todos los proveedores con su saldo actual de cajones IFCO (incluye 0 y negativos)
router.get('/proveedores-saldos', function(req, res) {
  const provs = db.prepare("SELECT id, nombre, razon_social FROM proveedores ORDER BY nombre").all();
  const result = provs.map(function(p) {
    return {
      id: p.id,
      nombre: p.nombre,
      razon_social: p.razon_social,
      saldo: _calcSaldoProveedor(p.id)
    };
  });
  res.json(result);
});

// Despachos a súper agrupados por mes (últimos 12 meses)
router.get('/despachos-por-mes', function(req, res) {
  const rows = db.prepare(`
    SELECT
      strftime('%Y-%m', fecha_emision) AS mes,
      COUNT(*) AS remitos,
      COALESCE(SUM(cantidad_despachada), 0) AS cajones
    FROM ifco_remitos_super
    WHERE eliminado_en IS NULL
      AND fecha_emision IS NOT NULL
      AND fecha_emision >= date('now','localtime','-12 months')
    GROUP BY mes
    ORDER BY mes DESC
  `).all();
  res.json(rows);
});

// Helper: arma la lista cronológica de movimientos de un proveedor.
// El saldo acumulado se calcula sobre TODA la historia (anclado a _calcSaldoProveedor) y
// recién después se filtra por fecha, para que cada fila conserve su saldo histórico real:
// si se acumulara sólo sobre el período, la primera fila arrancaría en cero y el informe
// diría que el galpón no debe nada.
function _movimientosProveedor(provId, desde, hasta) {
  const envios = db.prepare(`
    SELECT 'envio' AS tipo, id, fecha_envio AS fecha, n_remito_interno AS detalle,
           cantidad_enviada AS cantidad, cantidad_recibida, estado, notas
    FROM ifco_envios_proveedor
    WHERE proveedor_id = ? AND eliminado_en IS NULL
  `).all(provId);

  const recepciones = db.prepare(`
    SELECT 'recepcion' AS tipo, id, fecha_recepcion AS fecha,
           COALESCE(producto, n_remito_proveedor, 'Recepción de mercadería') AS detalle,
           cantidad, n_remito_proveedor, notas
    FROM ifco_recepciones_proveedor
    WHERE proveedor_id = ? AND eliminado_en IS NULL
      AND (es_r22 IS NULL OR es_r22 = 0)
      AND (estado IS NULL OR estado = 'recibido')
  `).all(provId);

  const directos = db.prepare(`
    SELECT 'despacho_directo' AS tipo, id, fecha_emision AS fecha,
           (n_remito_ifco || ' → ' || COALESCE(empresa,'?')) AS detalle,
           cantidad_despachada AS cantidad, cantidad_recibida, cantidad_rechazada,
           estado, fecha_sellado, sucursal, rechazo_destino
    FROM ifco_remitos_super
    WHERE proveedor_origen_id = ? AND origen = 'proveedor_directo' AND eliminado_en IS NULL
  `).all(provId);

  const all = envios.concat(recepciones, directos);
  // Orden cronológico ascendente (después por id como desempate)
  all.sort(function(a,b) {
    if (a.fecha === b.fecha) return (a.id||0) - (b.id||0);
    return (a.fecha||'') < (b.fecha||'') ? -1 : 1;
  });

  // Calcular delta (columna "Cant." visible, sin tocar) y delta_saldo (interno, para el
  // acumulado que cierra con _calcSaldoProveedor).
  //
  // ── LA COLUMNA SALDO CIERRA CON "EN PODER DEL PROVEEDOR" ──────────────────────────
  // El informe muestra UN solo número, y la fila más reciente tiene que dar ESE número. Por
  // eso delta_saldo usa exactamente el mismo criterio que _calcSaldoProveedor: si los dos se
  // separan, el informe se contradice solo — encabezado 1.128, última fila −3.223.
  //
  // Los dos criterios eran uno solo hasta el 26/8/2026, salvo por el despacho directo sin
  // sellar: salía del galpón pero seguía en su saldo. Ahora descuenta desde que sale, así
  // que Cant. y Saldo se mueven juntos y no hay nada que explicar. El remito sin sellar
  // sigue marcado en la columna ESTADO, porque es un pendiente administrativo —falta el
  // papel firmado— aunque los cajones ya no estén.
  const conDelta = all.map(function(m) {
    let delta = 0;
    let delta_saldo = 0;
    if (m.tipo === 'envio') {
      // Cant. (visible): lo que SG despachó en ese remito, tal cual.
      delta = +m.cantidad;
      // Saldo: mismo criterio que _calcSaldoProveedor — el envío entero queda a cargo del
      // galpón, salvo en recepción parcial, donde solo se hace cargo de lo que confirmó
      // (la diferencia no es suya: queda pendiente de revisión, no entra a ningún piso).
      //   'enviado'  → recibida IS NULL   → cantidad enviada
      //   'recibido' → recibida = enviada → lo mismo
      //   'parcial'  → solo lo confirmado
      //   'anulado'  → no llegó a salir
      delta_saldo = (m.estado === 'enviado' || m.estado === 'parcial' || m.estado === 'recibido')
        ? (m.cantidad_recibida != null ? m.cantidad_recibida : m.cantidad)
        : 0;
    } else if (m.tipo === 'recepcion') {
      delta = -m.cantidad;
      delta_saldo = -m.cantidad;
    } else if (m.tipo === 'despacho_directo') {
      // Todo lo que salió del galpón descuenta. Sólo 'anulado' no llegó a salir.
      if (m.estado === 'anulado' || !m.estado) {
        delta = 0;
      } else {
        // cantidad_recibida es lo que el súper firmó al sellar; mientras el remito esté sin
        // sellar todavía es NULL y vale lo despachado, que es lo que efectivamente salió.
        const recib = m.cantidad_recibida != null ? m.cantidad_recibida : m.cantidad;
        const rech  = m.cantidad_rechazada || 0;
        // Si el rechazo volvió a SG, también sale del proveedor (= todo lo despachado).
        // Si el rechazo se quedó en el galpón (o es NULL), sólo sale lo que recibió el súper.
        delta = (m.rechazo_destino === 'san_geronimo') ? -(recib + rech) : -recib;
      }
      // Cant. y Saldo se mueven juntos: lo que salió del galpón, salió.
      delta_saldo = delta;
    }
    // "sin sellar" NO significa que los cajones sigan en el galpón: significa que falta el
    // remito firmado. El saldo ya los descontó; lo que queda pendiente es el papel.
    let estado_label = (m.estado === 'despachado') ? 'sin sellar' : (m.estado || '-');
    if ((m.cantidad_rechazada || 0) > 0) estado_label = estado_label + ' · rechazado';
    return Object.assign({}, m, { delta: delta, delta_saldo: delta_saldo, estado_label: estado_label });
  });

  // Saldo acumulado, anclado: la fila más reciente == _calcSaldoProveedor, que es el número
  // que muestra el informe. El ancla absorbe los flujos que no se listan como movimiento
  // (los traspasos salientes, por ejemplo), así que arranca en 0 cuando todo cierra y delata
  // la diferencia cuando no.
  let saldoActual = 0;
  try { saldoActual = _calcSaldoProveedor(provId); } catch(_) {}
  const sumaDeltaSaldo = conDelta.reduce(function(acc,m){ return acc + (m.delta_saldo || 0); }, 0);
  let acum = saldoActual - sumaDeltaSaldo;
  const conSaldo = conDelta.map(function(m) {
    acum += (m.delta_saldo || 0);
    return Object.assign({}, m, { saldo_acumulado: acum });
  });

  // Filtro de fecha por día (después de calcular el acumulado histórico completo)
  if (desde || hasta) {
    return conSaldo.filter(function(m) {
      const f10 = (m.fecha || '').slice(0, 10);
      if (desde && f10 < desde) return false;
      if (hasta && f10 > hasta) return false;
      return true;
    });
  }
  return conSaldo;
}

// MOVIMIENTOS de un proveedor (envíos + recepciones + despachos directos)
router.get('/proveedores/:id/movimientos', function(req, res) {
  const provId = parseInt(req.params.id);
  if (!provId) return res.status(400).json({ error: 'ID inválido' });
  // Control de acceso: proveedores solo pueden ver el suyo
  const errAcc = _verificarAccesoDeposito(req.user, 'proveedor', provId);
  if (errAcc) return res.status(403).json({ error: errAcc });
  const p = db.prepare("SELECT id, nombre, razon_social FROM proveedores WHERE id = ?").get(provId);
  if (!p) return res.status(404).json({ error: 'Proveedor no encontrado' });

  const movimientos = _movimientosProveedor(provId);
  const saldo = _calcSaldoProveedor(provId);
  res.json({ proveedor: p, movimientos: movimientos, saldo: saldo });
});

// PDF con los movimientos del proveedor (mismo contenido que el modal)
let _ifcoJsPDF = null;
async function _getIfcoJsPDF() {
  if (_ifcoJsPDF) return _ifcoJsPDF;
  try {
    const mod = await import('jspdf');
    _ifcoJsPDF = mod.jsPDF || mod.default || mod;
    return _ifcoJsPDF;
  } catch(e) { console.error('[IFCO] jspdf no disponible:', e.message); return null; }
}

// Sanitiza un string para que jsPDF (Helvetica WinAnsi) lo renderice bien.
// Reemplaza caracteres unicode no soportados por equivalentes ASCII,
// que de otra forma aparecen como '!' o causan kerning/espaciado raro.
function _pdfSafe(s) {
  if (s == null) return '';
  return String(s)
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/–/g, '-')
    .replace(/—/g, '-')
    .replace(/…/g, '...')
    .replace(/•/g, '*')
    .replace(/✓/g, 'OK')
    .replace(/✗/g, 'X');
}

router.get('/proveedores/:id/movimientos.pdf', async function(req, res) {
  try {
    const provId = parseInt(req.params.id);
    if (!provId) return res.status(400).json({ error: 'ID inválido' });
    // Control de acceso: proveedores solo pueden ver el suyo
    const errAcc = _verificarAccesoDeposito(req.user, 'proveedor', provId);
    if (errAcc) return res.status(403).json({ error: errAcc });
    const p = db.prepare("SELECT id, nombre, razon_social FROM proveedores WHERE id = ?").get(provId);
    if (!p) return res.status(404).json({ error: 'Proveedor no encontrado' });

    // Filtros de fecha opcionales (YYYY-MM-DD)
    const desde = (req.query.desde || '').slice(0,10) || null;
    const hasta = (req.query.hasta || '').slice(0,10) || null;

    const jsPDF = await _getIfcoJsPDF();
    if (!jsPDF) return res.status(503).json({ error: 'jspdf no disponible' });

    const movimientos = _movimientosProveedor(provId, desde, hasta);
    const saldo = _calcSaldoProveedor(provId);

    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, M = 14;
    const L = M, R = W - M, innerW = R - L;
    const setF = (sz, bold) => { doc.setFontSize(sz); doc.setFont('helvetica', bold ? 'bold' : 'normal'); };
    const fechaFmt = (s) => { if (!s) return ''; const p = String(s).split(' ')[0].split('-'); return p.length===3 ? p[2]+'/'+p[1]+'/'+p[0] : s; };
    const fmt = (n) => Number(n||0).toLocaleString('es-AR');

    // Header
    setF(16, true);
    doc.text('Movimientos de cajones IFCO', L, M + 5);
    setF(10, false);
    doc.setTextColor(110);
    doc.text(_pdfSafe('LA NIÑA BONITA - San Gerónimo S.A.'), L, M + 10);
    // Sub-header con rango si viene
    if (desde || hasta) {
      setF(9, false);
      const rango = 'Período: ' + (desde ? fechaFmt(desde) : 'inicio') + ' a ' + (hasta ? fechaFmt(hasta) : 'hoy');
      doc.text(rango, L, M + 14);
    }
    doc.setTextColor(0);

    // Datos del proveedor + saldo + stock fisico (caja destacada)
    let y = (desde || hasta) ? M + 22 : M + 18;
    const boxH = 30;
    doc.setLineWidth(0.4);
    doc.setFillColor(248, 248, 248);
    doc.roundedRect(L, y, innerW, boxH, 2, 2, 'FD');
    // Lado izquierdo: nombre y razón social (centrados verticalmente en la caja)
    setF(13, true);
    doc.text(_pdfSafe(p.nombre || '-'), L + 4, y + 12);
    setF(9, false);
    doc.setTextColor(110);
    doc.text(_pdfSafe(p.razon_social || ''), L + 4, y + 18);
    doc.setTextColor(0);

    // Lado derecho: dos valores stackeados
    const colorRGB = (n) => n < 0 ? [200,30,30] : (n > 0 ? [30,130,60] : [110,110,110]);

    // (1) EN PODER DEL PROVEEDOR (saldo oficial)
    setF(7, false);
    doc.setTextColor(110);
    const saldoLabel = saldo > 0 ? 'EN PODER DEL PROVEEDOR' : (saldo < 0 ? 'EXCESO ENTREGADO AL PROVEEDOR' : 'SALDO');
    doc.text(saldoLabel, R - 4, y + 5, { align: 'right' });
    const cs = colorRGB(saldo);
    doc.setTextColor(cs[0], cs[1], cs[2]);
    setF(13, true);
    doc.text(fmt(saldo) + ' caj.', R - 4, y + 12, { align: 'right' });
    doc.setTextColor(0);

    // UN SOLO NÚMERO, y desde el 26/8/2026 hay uno solo posible: el saldo ya descuenta el
    // despacho directo al salir del galpón, así que coincide con lo que el galpón cuenta
    // cuando mira sus pilas. El informe se manda al galpón y es el número del que se habla
    // con él.

    y += boxH + 6;
    setF(9, false);
    doc.setTextColor(110);
    doc.text(movimientos.length + ' movimientos', L, y);
    doc.setTextColor(0);
    y += 5;

    // Encabezados de tabla: FECHA | TIPO | DETALLE | CANT. | SALDO | ESTADO
    const cFecha  = L;
    const cTipo   = L + 24;
    const cDet    = L + 50;
    const cCantR  = R - 60;   // CANT. alineada a la derecha en esta X
    const cSaldoR = R - 28;   // SALDO alineada a la derecha en esta X
    const cEst    = R - 25;   // ESTADO arranca acá
    const drawHead = () => {
      doc.text('FECHA',  cFecha,  y);
      doc.text('TIPO',   cTipo,   y);
      doc.text('DETALLE',cDet,    y);
      doc.text('CANT.',  cCantR,  y, { align: 'right' });
      doc.text('SALDO',  cSaldoR, y, { align: 'right' });
      doc.text('ESTADO', cEst,    y);
    };
    setF(8.5, true);
    doc.setLineWidth(0.3);
    doc.line(L, y, R, y);
    y += 4;
    drawHead();
    y += 2;
    doc.line(L, y, R, y);
    y += 4;

    // Filas (más reciente arriba, coherente con el modal)
    setF(8.5, false);
    const labelTipo = (t) => t === 'envio' ? 'Envio' : t === 'recepcion' ? 'Recepcion' : 'Directo super';
    const truncar = (s, max) => { s = _pdfSafe(s); return s.length > max ? s.slice(0, max - 1) + '...' : s; };

    for (const m of movimientos.slice().reverse()) {
      // Salto de página si no entra
      if (y > H - 25) {
        doc.addPage();
        y = M + 8;
        setF(8.5, true);
        doc.line(L, y, R, y);
        y += 4;
        drawHead();
        y += 2;
        doc.line(L, y, R, y);
        y += 4;
        setF(8.5, false);
      }
      doc.text(fechaFmt(m.fecha),         cFecha, y);
      doc.text(labelTipo(m.tipo),         cTipo,  y);
      doc.text(truncar(m.detalle, 42),    cDet,   y);
      const deltaTxt = (m.delta > 0 ? '+' : '') + fmt(m.delta);
      if (m.delta < 0) doc.setTextColor(180, 30, 30);
      else if (m.delta > 0) doc.setTextColor(30, 130, 60);
      doc.text(deltaTxt, cCantR, y, { align: 'right' });
      doc.setTextColor(0);
      const sa = m.saldo_acumulado || 0;
      const saTxt = (sa > 0 ? '+' : '') + fmt(sa);
      if (sa < 0) doc.setTextColor(180, 30, 30);
      else if (sa > 0) doc.setTextColor(30, 130, 60);
      else doc.setTextColor(110, 110, 110);
      doc.text(saTxt, cSaldoR, y, { align: 'right' });
      doc.setTextColor(0);
      doc.text(_pdfSafe(m.estado_label || m.estado || '-'),   cEst, y);
      y += 5;
      // Línea separadora suave
      doc.setDrawColor(230);
      doc.line(L, y - 1.5, R, y - 1.5);
      doc.setDrawColor(0);
    }

    // Pie
    setF(7, false);
    doc.setTextColor(140);
    doc.text('Generado el ' + new Date().toLocaleString('es-AR'), L, H - 8);
    doc.text('Pagina 1 de ' + doc.internal.getNumberOfPages(), R, H - 8, { align: 'right' });

    const buf = Buffer.from(doc.output('arraybuffer'));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="movimientos-' + (p.nombre || provId).replace(/[^a-z0-9]+/gi,'_') + '.pdf"');
    res.send(buf);
  } catch(e) {
    console.error('[IFCO][movimientos.pdf] error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ── Lazy load de SheetJS (xlsx) para GENERAR Excel de movimientos ─────────
let _xlsxLib = null;
async function _getXLSX() {
  if (_xlsxLib) return _xlsxLib;
  try {
    const mod = await import('xlsx');
    _xlsxLib = mod.default || mod;
    return _xlsxLib;
  } catch(e) {
    console.error('[IFCO] xlsx (SheetJS) no disponible:', e.message);
    return null;
  }
}

// Arma el buffer .xlsx de un informe de movimientos (proveedor o SG).
// CANTIDAD y SALDO ACUMULADO van como números reales (no texto) para que el
// proveedor pueda filtrar/hacer cuentas. Filas en el mismo orden que el modal/PDF
// (más reciente arriba).
function _buildMovimientosXlsx(XLSX, titulo, lineasSaldo, movimientos, labelTipo) {
  const fechaFmt = (s) => {
    if (!s) return '';
    const p = String(s).split(' ')[0].split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : s;
  };
  const aoa = [];
  aoa.push([titulo]);
  (lineasSaldo || []).forEach(function(l) { aoa.push([l]); });
  aoa.push([]); // fila en blanco
  aoa.push(['FECHA', 'TIPO', 'DETALLE', 'CANTIDAD', 'SALDO ACUMULADO', 'ESTADO']);
  const firstDataRow = aoa.length; // índice 0-based de la primera fila de datos
  movimientos.slice().reverse().forEach(function(m) {
    aoa.push([
      fechaFmt(m.fecha),
      labelTipo(m.tipo),
      m.detalle || '',
      Number(m.delta || 0),
      Number(m.saldo_acumulado || 0),
      m.estado_label || m.estado || '-'
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [ {wch:12}, {wch:16}, {wch:46}, {wch:11}, {wch:16}, {wch:22} ];
  // Formato numérico (miles) en CANTIDAD (col D) y SALDO ACUMULADO (col E)
  for (let r = firstDataRow; r < aoa.length; r++) {
    ['D', 'E'].forEach(function(col) {
      const cell = ws[col + (r + 1)]; // aoa[r] => fila r+1 en la planilla
      if (cell && typeof cell.v === 'number') { cell.t = 'n'; cell.z = '#,##0'; }
    });
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Movimientos');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

router.get('/proveedores/:id/movimientos.xlsx', async function(req, res) {
  try {
    const provId = parseInt(req.params.id);
    if (!provId) return res.status(400).json({ error: 'ID inválido' });
    const errAcc = _verificarAccesoDeposito(req.user, 'proveedor', provId);
    if (errAcc) return res.status(403).json({ error: errAcc });
    const p = db.prepare("SELECT id, nombre, razon_social FROM proveedores WHERE id = ?").get(provId);
    if (!p) return res.status(404).json({ error: 'Proveedor no encontrado' });

    const desde = (req.query.desde || '').slice(0, 10) || null;
    const hasta = (req.query.hasta || '').slice(0, 10) || null;

    const XLSX = await _getXLSX();
    if (!XLSX) return res.status(503).json({ error: 'xlsx (SheetJS) no disponible' });

    const movimientos = _movimientosProveedor(provId, desde, hasta);
    const saldo = _calcSaldoProveedor(provId);
    const fmtN = (n) => Number(n || 0).toLocaleString('es-AR');

    const titulo = 'Movimientos de cajones IFCO — ' + (p.nombre || ('Proveedor ' + provId));
    const lineasSaldo = [
      'En poder del proveedor: ' + fmtN(saldo) + ' caj.',
      'Los despachos directos descuentan del saldo desde que salen del galpón, esté sellado el remito o no.'
    ];
    if (desde || hasta) lineasSaldo.push('Período: ' + (desde || 'inicio') + ' a ' + (hasta || 'hoy'));
    const labelTipo = (t) => t === 'envio' ? 'Envío' : t === 'recepcion' ? 'Recepción' : 'Directo súper';

    const buf = _buildMovimientosXlsx(XLSX, titulo, lineasSaldo, movimientos, labelTipo);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="movimientos-' + (p.nombre || provId).replace(/[^a-z0-9]+/gi, '_') + '.xlsx"');
    res.send(buf);
  } catch(e) {
    console.error('[IFCO][movimientos.xlsx] error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// MOVIMIENTOS DE PLANTA SAN GERÓNIMO (todos los flujos que afectan stock SG)
// ════════════════════════════════════════════════════════════════════════════

function _movimientosSanGeronimo(desde, hasta) {
  // El saldo físico acumulado se calcula sobre TODA la historia (anclado a
  // _calcStockSG) y recién después se filtra por fecha, para que cada fila
  // conserve su saldo físico histórico real.

  // Retiros (ingreso manual a SG)
  const retiros = db.prepare(`
    SELECT 'retiro' AS tipo, id, fecha,
           ('Modelo ' || COALESCE(modelo,'?') || COALESCE(' / ' || n_remito, '') || COALESCE(' / ' || sucursal_ifco, '')) AS detalle,
           cantidad, NULL AS estado
    FROM ifco_movimientos
    WHERE tipo = 'retiro' AND eliminado_en IS NULL
  `).all();

  // Pérdidas (egreso de SG)
  const perdidas = db.prepare(`
    SELECT 'perdida' AS tipo, id, fecha,
           COALESCE(notas, 'Pérdida') AS detalle,
           cantidad, NULL AS estado
    FROM ifco_movimientos
    WHERE tipo = 'perdida' AND eliminado_en IS NULL
  `).all();

  // Envíos a proveedor (egreso de SG)
  const envios = db.prepare(`
    SELECT 'envio' AS tipo, ep.id, ep.fecha_envio AS fecha,
           (ep.n_remito_interno || ' → ' || COALESCE(p.nombre,'?')) AS detalle,
           ep.cantidad_enviada AS cantidad, ep.estado
    FROM ifco_envios_proveedor ep
    LEFT JOIN proveedores p ON p.id = ep.proveedor_id
    WHERE ep.eliminado_en IS NULL
  `).all();

  // Recepciones desde proveedor (ingreso a SG)
  const recepciones = db.prepare(`
    SELECT 'recepcion' AS tipo, rp.id, rp.fecha_recepcion AS fecha,
           (COALESCE(p.nombre,'?') || COALESCE(' / ' || rp.n_remito_proveedor, '')) AS detalle,
           rp.cantidad, NULL AS estado
    FROM ifco_recepciones_proveedor rp
    LEFT JOIN proveedores p ON p.id = rp.proveedor_id
    WHERE rp.eliminado_en IS NULL
      AND (rp.es_r22 IS NULL OR rp.es_r22 = 0)
      AND (rp.estado IS NULL OR rp.estado = 'recibido')
  `).all();

  // Despachos al súper desde SG (egreso de SG)
  const despachos = db.prepare(`
    SELECT 'despacho_sg' AS tipo, id, fecha_emision AS fecha,
           (n_remito_ifco || ' → ' || COALESCE(empresa,'?')) AS detalle,
           cantidad_despachada AS cantidad, cantidad_recibida, cantidad_rechazada,
           estado, rechazo_destino
    FROM ifco_remitos_super
    WHERE origen = 'san_geronimo' AND eliminado_en IS NULL
  `).all();

  // Faltantes declarados (ajustes manuales que afectan el teórico SG)
  // delta>0 = se declara faltante (sale del piso); delta<0 = se reduce el faltante (vuelve)
  let faltantes = [];
  try {
    faltantes = db.prepare(`
      SELECT 'faltante_sg' AS tipo, id, fecha,
             COALESCE(motivo, 'Faltante declarado') AS detalle,
             delta AS cantidad, NULL AS estado
      FROM ifco_faltantes_sg
      WHERE eliminado_en IS NULL
    `).all();
  } catch(_) { /* tabla no existe en bases viejas, ignorar */ }

  const all = retiros.concat(perdidas, envios, recepciones, despachos, faltantes);
  // Orden cronológico ascendente, id como desempate
  all.sort(function(a,b) {
    if (a.fecha === b.fecha) return (a.id||0) - (b.id||0);
    return (a.fecha||'') < (b.fecha||'') ? -1 : 1;
  });

  // Calcular delta de cada movimiento (mismo criterio que _stockTeoricoDeposito para SG)
  const conDelta = all.map(function(m) {
    let delta = 0;
    if (m.tipo === 'retiro')          delta = +m.cantidad;
    else if (m.tipo === 'perdida')    delta = -m.cantidad;
    else if (m.tipo === 'envio')      delta = -m.cantidad;
    else if (m.tipo === 'recepcion')  delta = +m.cantidad;
    else if (m.tipo === 'faltante_sg') {
      // delta de la fila ifco_faltantes_sg ya viene firmado:
      // delta>0 = se declara faltante (sale del piso) -> impacto -delta
      // delta<0 = se reduce el faltante (vuelve)      -> impacto +|delta|
      delta = -(m.cantidad || 0);
    }
    else if (m.tipo === 'despacho_sg') {
      // SG: sale toda la cantidad despachada. Si hay rechazo y vuelve a SG (o destino NULL),
      // se suma de vuelta el rechazo. Mismo criterio que el cálculo de stock teórico.
      const desp = m.cantidad || 0;
      const rech = m.cantidad_rechazada || 0;
      if (m.rechazo_destino == null || m.rechazo_destino === 'san_geronimo') {
        delta = -(desp - rech);
      } else {
        delta = -desp;
      }
    }
    // Etiqueta legible: "sin sellar" si despachado, agrega "rechazado" si hubo
    let estado_label = (m.estado === 'despachado') ? 'sin sellar' : (m.estado || '-');
    if ((m.cantidad_rechazada || 0) > 0) estado_label = estado_label + ' · rechazado';
    return Object.assign({}, m, { delta: delta, estado_label: estado_label });
  });

  // Saldo físico acumulado, anclado: la fila más reciente == stock de piso SG actual
  // (_calcStockSG). saldo_inicial absorbe los flujos no representados como movimiento
  // (faltantes manuales, retiros/pérdidas pendientes, etc.).
  let stockSG = 0;
  try { stockSG = _calcStockSG(); } catch(_) {}
  const sumaDelta = conDelta.reduce(function(acc,m){ return acc + (m.delta || 0); }, 0);
  let acum = stockSG - sumaDelta;
  const conSaldo = conDelta.map(function(m) {
    acum += (m.delta || 0);
    return Object.assign({}, m, { saldo_acumulado: acum });
  });

  // Filtro de fecha por día (después de calcular el acumulado histórico completo)
  if (desde || hasta) {
    return conSaldo.filter(function(m) {
      const f10 = (m.fecha || '').slice(0, 10);
      if (desde && f10 < desde) return false;
      if (hasta && f10 > hasta) return false;
      return true;
    });
  }
  return conSaldo;
}

router.get('/san-geronimo/movimientos.pdf', async function(req, res) {
  try {
    // Control de acceso: solo admin / sin depósito / users SG
    const errAcc = _verificarAccesoDeposito(req.user, 'san_geronimo', null);
    if (errAcc) return res.status(403).json({ error: errAcc });
    // Filtros de fecha opcionales (YYYY-MM-DD)
    const desde = (req.query.desde || '').slice(0,10) || null;
    const hasta = (req.query.hasta || '').slice(0,10) || null;

    const jsPDF = await _getIfcoJsPDF();
    if (!jsPDF) return res.status(503).json({ error: 'jspdf no disponible' });

    const movimientos = _movimientosSanGeronimo(desde, hasta);
    // Stock SG actual (siempre el total, no filtrado por fecha)
    let stockSG = 0;
    try { stockSG = _stockTeoricoDeposito('san_geronimo'); } catch(_) {}

    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, M = 14;
    const L = M, R = W - M, innerW = R - L;
    const setF = (sz, bold) => { doc.setFontSize(sz); doc.setFont('helvetica', bold ? 'bold' : 'normal'); };
    const fechaFmt = (s) => { if (!s) return ''; const p = String(s).split(' ')[0].split('-'); return p.length===3 ? p[2]+'/'+p[1]+'/'+p[0] : s; };
    const fmt = (n) => Number(n||0).toLocaleString('es-AR');

    // Header
    setF(16, true);
    doc.text('Movimientos planta San Gerónimo', L, M + 5);
    setF(10, false);
    doc.setTextColor(110);
    doc.text(_pdfSafe('LA NIÑA BONITA - San Gerónimo S.A.'), L, M + 10);
    if (desde || hasta) {
      setF(9, false);
      const rango = 'Período: ' + (desde ? fechaFmt(desde) : 'inicio') + ' a ' + (hasta ? fechaFmt(hasta) : 'hoy');
      doc.text(rango, L, M + 14);
    }
    doc.setTextColor(0);

    // Caja destacada con stock SG actual
    let y = (desde || hasta) ? M + 22 : M + 18;
    doc.setLineWidth(0.4);
    doc.setFillColor(248, 248, 248);
    doc.roundedRect(L, y, innerW, 18, 2, 2, 'FD');
    setF(13, true);
    doc.text('San Gerónimo (planta)', L + 4, y + 7);
    setF(9, false);
    doc.setTextColor(110);
    doc.text('cajones en piso', L + 4, y + 12);
    doc.setTextColor(0);
    setF(8, false);
    doc.setTextColor(110);
    doc.text('STOCK PISO ACTUAL', R - 4, y + 6, { align: 'right' });
    doc.setTextColor(stockSG > 0 ? 30 : 110, stockSG > 0 ? 130 : 110, stockSG > 0 ? 60 : 110);
    setF(16, true);
    doc.text(fmt(stockSG) + ' caj.', R - 4, y + 14, { align: 'right' });
    doc.setTextColor(0);

    y += 24;
    setF(9, false);
    doc.setTextColor(110);
    doc.text(movimientos.length + ' movimientos', L, y);
    doc.setTextColor(0);
    y += 5;

    // Encabezados de tabla: FECHA | TIPO | DETALLE | CANT. | SALDO | ESTADO
    const cFecha  = L;
    const cTipo   = L + 24;
    const cDet    = L + 50;
    const cCantR  = R - 60;   // CANT. alineada a la derecha en esta X
    const cSaldoR = R - 28;   // SALDO alineada a la derecha en esta X
    const cEst    = R - 25;   // ESTADO arranca acá
    const drawHead = () => {
      doc.text('FECHA',  cFecha,  y);
      doc.text('TIPO',   cTipo,   y);
      doc.text('DETALLE',cDet,    y);
      doc.text('CANT.',  cCantR,  y, { align: 'right' });
      doc.text('SALDO',  cSaldoR, y, { align: 'right' });
      doc.text('ESTADO', cEst,    y);
    };
    setF(8.5, true);
    doc.setLineWidth(0.3);
    doc.line(L, y, R, y);
    y += 4;
    drawHead();
    y += 2;
    doc.line(L, y, R, y);
    y += 4;

    // Filas (más reciente arriba, coherente con el modal)
    setF(8.5, false);
    const labelTipo = (t) => {
      if (t === 'retiro')        return 'Retiro IFCO';
      if (t === 'perdida')       return 'Perdida';
      if (t === 'envio')         return 'Envio prov.';
      if (t === 'recepcion')     return 'Recepcion';
      if (t === 'despacho_sg')   return 'Despacho super';
      if (t === 'faltante_sg')   return 'Faltante decl.';
      return t;
    };
    const truncar = (s, max) => { s = _pdfSafe(s); return s.length > max ? s.slice(0, max - 1) + '...' : s; };

    for (const m of movimientos.slice().reverse()) {
      if (y > H - 25) {
        doc.addPage();
        y = M + 8;
        setF(8.5, true);
        doc.line(L, y, R, y);
        y += 4;
        drawHead();
        y += 2;
        doc.line(L, y, R, y);
        y += 4;
        setF(8.5, false);
      }
      doc.text(fechaFmt(m.fecha),         cFecha, y);
      doc.text(labelTipo(m.tipo),         cTipo,  y);
      doc.text(truncar(m.detalle, 42),    cDet,   y);
      const deltaTxt = (m.delta > 0 ? '+' : '') + fmt(m.delta);
      if (m.delta < 0) doc.setTextColor(180, 30, 30);
      else if (m.delta > 0) doc.setTextColor(30, 130, 60);
      doc.text(deltaTxt, cCantR, y, { align: 'right' });
      doc.setTextColor(0);
      const sa = m.saldo_acumulado || 0;
      const saTxt = (sa > 0 ? '+' : '') + fmt(sa);
      if (sa < 0) doc.setTextColor(180, 30, 30);
      else if (sa > 0) doc.setTextColor(30, 130, 60);
      else doc.setTextColor(110, 110, 110);
      doc.text(saTxt, cSaldoR, y, { align: 'right' });
      doc.setTextColor(0);
      doc.text(_pdfSafe(m.estado_label || m.estado || '-'),   cEst, y);
      y += 5;
      doc.setDrawColor(230);
      doc.line(L, y - 1.5, R, y - 1.5);
      doc.setDrawColor(0);
    }

    setF(7, false);
    doc.setTextColor(140);
    doc.text('Generado el ' + new Date().toLocaleString('es-AR'), L, H - 8);
    doc.text('Pagina 1 de ' + doc.internal.getNumberOfPages(), R, H - 8, { align: 'right' });

    const buf = Buffer.from(doc.output('arraybuffer'));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="movimientos-san_geronimo.pdf"');
    res.send(buf);
  } catch(e) {
    console.error('[IFCO][san-geronimo/movimientos.pdf] error:', e);
    res.status(500).json({ error: e.message });
  }
});

router.get('/san-geronimo/movimientos.xlsx', async function(req, res) {
  try {
    const errAcc = _verificarAccesoDeposito(req.user, 'san_geronimo', null);
    if (errAcc) return res.status(403).json({ error: errAcc });
    const desde = (req.query.desde || '').slice(0, 10) || null;
    const hasta = (req.query.hasta || '').slice(0, 10) || null;

    const XLSX = await _getXLSX();
    if (!XLSX) return res.status(503).json({ error: 'xlsx (SheetJS) no disponible' });

    const movimientos = _movimientosSanGeronimo(desde, hasta);
    let stockSG = 0;
    try { stockSG = _stockTeoricoDeposito('san_geronimo'); } catch(_) {}
    const fmtN = (n) => Number(n || 0).toLocaleString('es-AR');

    const titulo = 'Movimientos de cajones IFCO — San Gerónimo (planta)';
    const lineasSaldo = [ 'Stock de piso actual: ' + fmtN(stockSG) + ' caj.' ];
    if (desde || hasta) lineasSaldo.push('Período: ' + (desde || 'inicio') + ' a ' + (hasta || 'hoy'));
    const labelTipo = (t) => {
      if (t === 'retiro')      return 'Retiro IFCO';
      if (t === 'perdida')     return 'Pérdida';
      if (t === 'envio')       return 'Envío prov.';
      if (t === 'recepcion')   return 'Recepción';
      if (t === 'despacho_sg') return 'Despacho súper';
      if (t === 'faltante_sg') return 'Faltante decl.';
      return t;
    };

    const buf = _buildMovimientosXlsx(XLSX, titulo, lineasSaldo, movimientos, labelTipo);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="movimientos-san_geronimo.xlsx"');
    res.send(buf);
  } catch(e) {
    console.error('[IFCO][san-geronimo/movimientos.xlsx] error:', e);
    res.status(500).json({ error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// RECEPCIONES DE MERCADERÍA DEL PROVEEDOR
// (cajones IFCO que vuelven a SG con producto cargado, opcionalmente atado a un envío)
// ════════════════════════════════════════════════════════════════════════════

router.get('/recepciones-proveedor', function(req, res) {
  const f = req.query;
  const papelera = f.papelera === '1' || f.incluir_eliminados === '1';
  let q = `SELECT r.*,
                  p.nombre  AS proveedor_nombre,
                  p.razon_social AS proveedor_razon,
                  u.nombre AS eliminado_por_username,
                  uc.nombre AS usuario_creador_nombre
           FROM ifco_recepciones_proveedor r
           LEFT JOIN proveedores p ON p.id = r.proveedor_id
           LEFT JOIN usuarios u ON u.id = r.eliminado_por_id
           LEFT JOIN usuarios uc ON uc.id = r.usuario_id
           WHERE 1=1`;
  const p = [];
  if (papelera) q += " AND r.eliminado_en IS NOT NULL";
  else          q += " AND r.eliminado_en IS NULL";
  if (f.proveedor_id) { q += " AND r.proveedor_id = ?"; p.push(f.proveedor_id); }
  if (f.desde)        { q += " AND r.fecha_recepcion >= ?"; p.push(f.desde); }
  if (f.hasta)        { q += " AND r.fecha_recepcion <= ?"; p.push(f.hasta); }
  q += " ORDER BY r.fecha_recepcion DESC, r.id DESC LIMIT 500";
  res.json(db.prepare(q).all(...p));
});

router.get('/recepciones-proveedor/:id', function(req, res) {
  const r = db.prepare(`
    SELECT r.*, p.nombre AS proveedor_nombre, p.razon_social AS proveedor_razon
    FROM ifco_recepciones_proveedor r
    LEFT JOIN proveedores p ON p.id = r.proveedor_id
    WHERE r.id = ?
  `).get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  res.json(r);
});

router.post('/recepciones-proveedor', upload.single('escaneo'), function(req, res) {
  try {
    const d = req.body || {};
    if (!d.fecha_recepcion) return res.status(400).json({ error: 'Fecha requerida' });
    const cant = parseInt(d.cantidad);
    if (!cant || cant <= 0) return res.status(400).json({ error: 'Cantidad inválida' });

    // R22: IFCOs nuevos comprados al IFCO por el proveedor.
    const esR22 = !!(d.es_r22 && (d.es_r22 === '1' || d.es_r22 === 'true' || d.es_r22 === true));
    // Envío a SG: el proveedor (vía mobile) está despachando cajones a SG. No afecta hasta que SG confirme.
    const esEnvioSG = !!(d.es_envio_a_sg && (d.es_envio_a_sg === '1' || d.es_envio_a_sg === 'true' || d.es_envio_a_sg === true));
    const estado = esEnvioSG ? 'en_viaje' : 'recibido';

    let provId = null;
    if (esR22) {
      if (d.proveedor_id) {
        provId = parseInt(d.proveedor_id);
        const ex = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(provId);
        if (!ex) provId = null;
      }
    } else {
      if (!d.proveedor_id) return res.status(400).json({ error: 'Proveedor requerido' });
      const exProv = db.prepare("SELECT id FROM proveedores WHERE id = ?").get(d.proveedor_id);
      if (!exProv) return res.status(400).json({ error: 'Proveedor inexistente' });
      provId = parseInt(d.proveedor_id);
    }

    let escaneo_path = null;
    if (req.file) {
      escaneo_path = '/data/ifco/' + req.file.filename;
    } else if (d.escaneo_path && /^\/data\/ifco\//.test(d.escaneo_path)) {
      escaneo_path = d.escaneo_path;
    }

    const r = db.prepare(`
      INSERT INTO ifco_recepciones_proveedor
        (fecha_recepcion, proveedor_id, cantidad, producto, n_remito_proveedor, escaneo_path, notas, usuario_id, es_r22, estado, confirmado_en, confirmado_por_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      d.fecha_recepcion, provId, cant,
      d.producto || null, d.n_remito_proveedor || null,
      escaneo_path, d.notas || null, req.user.id || null,
      esR22 ? 1 : 0,
      estado,
      estado === 'recibido' ? ahoraLocal() : null,
      estado === 'recibido' ? (req.user.id || null) : null
    );

    let saldo = null;
    if (provId && estado === 'recibido') saldo = _calcSaldoProveedor(provId);
    res.json({ id: r.lastInsertRowid, escaneo_path: escaneo_path, saldo_proveedor_actual: saldo, estado: estado });
  } catch(e) {
    console.error('[IFCO][recepciones-proveedor POST] EXCEPCION:', e);
    res.status(500).json({ error: 'Error guardando recepción: ' + e.message });
  }
});

// POST /recepciones-proveedor/:id/confirmar — SG confirma la recepción de cajones que estaban "en viaje"
router.post('/recepciones-proveedor/:id/confirmar', function(req, res) {
  try {
    const r = db.prepare("SELECT * FROM ifco_recepciones_proveedor WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!r) return res.status(404).json({ error: 'No encontrado' });
    if (r.estado !== 'en_viaje') return res.status(400).json({ error: 'Solo se pueden confirmar recepciones en estado "en_viaje". Estado actual: ' + r.estado });
    db.prepare(`
      UPDATE ifco_recepciones_proveedor
      SET estado = 'recibido',
          confirmado_en = datetime('now','localtime'),
          confirmado_por_id = ?
      WHERE id = ?
    `).run(req.user.id || null, req.params.id);
    res.json({ ok: true });
  } catch(e) {
    console.error('[IFCO][confirmar] EXCEPCION:', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /recepciones-proveedor/:id/rechazar — SG rechaza la recepción
router.post('/recepciones-proveedor/:id/rechazar', function(req, res) {
  try {
    const r = db.prepare("SELECT * FROM ifco_recepciones_proveedor WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
    if (!r) return res.status(404).json({ error: 'No encontrado' });
    if (r.estado !== 'en_viaje') return res.status(400).json({ error: 'Solo se pueden rechazar recepciones en estado "en_viaje". Estado actual: ' + r.estado });
    const motivo = (req.body && req.body.motivo) || null;
    db.prepare(`
      UPDATE ifco_recepciones_proveedor
      SET estado = 'rechazado',
          confirmado_en = datetime('now','localtime'),
          confirmado_por_id = ?,
          notas = COALESCE(notas, '') || CASE WHEN ? IS NOT NULL THEN ' [RECHAZO: ' || ? || ']' ELSE '' END
      WHERE id = ?
    `).run(req.user.id || null, motivo, motivo, req.params.id);
    res.json({ ok: true });
  } catch(e) {
    console.error('[IFCO][rechazar] EXCEPCION:', e);
    res.status(500).json({ error: e.message });
  }
});

// GET /recepciones-en-viaje — lista las pendientes de confirmar (para Resumen)
router.get('/recepciones-en-viaje', function(req, res) {
  const rows = db.prepare(`
    SELECT r.*, p.nombre AS proveedor_nombre
    FROM ifco_recepciones_proveedor r
    LEFT JOIN proveedores p ON p.id = r.proveedor_id
    WHERE r.estado = 'en_viaje' AND r.eliminado_en IS NULL
    ORDER BY r.fecha_recepcion DESC, r.id DESC
  `).all();
  res.json(rows);
});

router.patch('/recepciones-proveedor/:id', upload.single('escaneo'), function(req, res) {
  const r = db.prepare("SELECT * FROM ifco_recepciones_proveedor WHERE id = ?").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  if (r.eliminado_en) return res.status(400).json({ error: 'Está eliminado. Restauralo primero.' });
  const d = req.body || {};

  let escaneo_path = r.escaneo_path;
  if (req.file) {
    escaneo_path = '/data/ifco/' + req.file.filename;
  } else if (d.escaneo_path && /^\/data\/ifco\//.test(d.escaneo_path)) {
    escaneo_path = d.escaneo_path;
  }

  db.prepare(`
    UPDATE ifco_recepciones_proveedor SET
      fecha_recepcion    = COALESCE(?, fecha_recepcion),
      proveedor_id       = COALESCE(?, proveedor_id),
      cantidad           = COALESCE(?, cantidad),
      producto           = ?,
      n_remito_proveedor = ?,
      escaneo_path       = ?,
      notas              = ?
    WHERE id = ?
  `).run(
    d.fecha_recepcion || null,
    d.proveedor_id ? parseInt(d.proveedor_id) : null,
    d.cantidad ? parseInt(d.cantidad) : null,
    d.producto || null,
    d.n_remito_proveedor || null,
    escaneo_path,
    d.notas || null,
    req.params.id
  );
  res.json({ ok: true });
});

router.delete('/recepciones-proveedor/:id', function(req, res) {
  const r = db.prepare("SELECT id, consolidado_en FROM ifco_recepciones_proveedor WHERE id = ? AND eliminado_en IS NULL").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado o ya eliminado' });
  if (r.consolidado_en) return res.status(403).json({ error: 'Este registro ya fue consolidado con el archivo IFCO y no se puede eliminar.' });
  db.prepare(`UPDATE ifco_recepciones_proveedor
              SET eliminado_en = datetime('now','localtime'),
                  eliminado_por_id = ?
              WHERE id = ?`).run(req.user.id || null, req.params.id);
  res.json({ ok: true });
});

router.post('/recepciones-proveedor/:id/restaurar', function(req, res) {
  const r = db.prepare("SELECT * FROM ifco_recepciones_proveedor WHERE id = ?").get(req.params.id);
  if (!r) return res.status(404).json({ error: 'No encontrado' });
  if (!r.eliminado_en) return res.status(400).json({ error: 'No está en papelera' });
  db.prepare("UPDATE ifco_recepciones_proveedor SET eliminado_en = NULL, eliminado_por_id = NULL WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ════════════════════════════════════════════════════════════════════════════
// OCR — Lectura automática de remitos IFCO con Claude vision
// ════════════════════════════════════════════════════════════════════════════

// ── EL SERVIDOR SE ACUERDA DE QUE EL LECTOR ESTÁ CAÍDO ──────────────────────────────
// El arreglo de la V1092 dejó salida: cuando la foto falla, la app ofrece cargar a mano.
// Pero la salida aparece DESPUÉS de sacar la foto y de esperar a que el OCR falle, y eso
// está bien una vez. Con la cuenta sin crédito dos semanas son, por cada remito, una foto
// inútil y cuarenta segundos de espera para llegar al mismo formulario.
//
// Andy, 29/10/2026: «estoy pensando si mejor habilitamos el cargado manual, así los
// chicos pueden seguir trabajando».
//
// Así que el servidor se acuerda: la primera caída lo deja anotado, `/ocr/status` lo
// cuenta, y la app entra directo al formulario en vez de invitar a una foto que ya sabe
// que no se va a poder leer. Una lectura buena lo borra sola — cuando vuelva el crédito,
// nadie tiene que acordarse de destrabar nada.
//
// EN MEMORIA Y NO EN UNA TABLA, a propósito. Esto no es un dato del negocio: es lo que
// pasó en la última llamada. Después de un reinicio el primer remito del día paga una
// foto de más y el estado se vuelve a armar solo — guardarlo en la base sería inventar
// una fila que hay que migrar, respaldar y limpiar para no repetir UNA espera.
let _ocrCaido = null;   // { desde, operador, admin } mientras esté caído; null si anda

function _ocrAnotarCaida(m) {
  if (!m || !m.caido) return;
  // La primera caída manda: lo que interesa es desde CUÁNDO no anda, no cuál fue el
  // último intento. Si cada llamada pisara la fecha, «caído desde hace dos semanas» se
  // leería siempre como «caído desde hace un minuto».
  if (_ocrCaido) return;
  _ocrCaido = { desde: new Date().toISOString(), operador: m.operador, admin: m.admin };
  console.error('[IFCO][OCR] lector marcado como CAÍDO: ' + m.admin);
}

function _ocrAnotarOk() {
  if (!_ocrCaido) return;
  console.log('[IFCO][OCR] el lector volvió a leer: se levanta la marca de caído');
  _ocrCaido = null;
}

router.get('/ocr/status', function(req, res) {
  const prendido = OCR_ENABLED && !!ANTHROPIC_API_KEY;
  res.json({
    // `enabled` es lo que ya leía el panel (ifco2.js, panel.html): no cambia de
    // significado ni se le agrega sentido nuevo, para no tocar lo que hoy funciona.
    enabled: prendido,
    model: OCR_MODEL,
    // Lo nuevo. Apagado por configuración y caído por falta de crédito son dos causas
    // distintas, y para el que está parado con el remito en la mano son lo mismo: el
    // lector no está. Por eso se contestan juntas.
    caido: prendido ? !!_ocrCaido : true,
    desde: _ocrCaido ? _ocrCaido.desde : null,
    motivo_operador: prendido
      ? (_ocrCaido ? _ocrCaido.operador : null)
      : 'El lector de remitos está apagado. Cargá los remitos a mano.',
    motivo_admin: prendido
      ? (_ocrCaido ? _ocrCaido.admin : null)
      : 'OCR deshabilitado o sin ANTHROPIC_API_KEY.',
  });
});

// ── CUANDO EL LECTOR DE REMITOS SE CAE ───────────────────────────────────────────────
// Lo que el operador veía era esto, tal cual, en el teléfono y en inglés:
//
//   Error en OCR: 400 {"type":"error","error":{"type":"invalid_request_error","message":
//   "Your credit balance is too low to access the Anthropic API. Please go to Plans &
//   Billing to upgrade or purchase credits."}}
//
// Santiago está parado en el galpón con el remito en la mano. Ese texto no le dice qué
// hacer, no es culpa suya, y encima lo invita a ir a una pantalla de facturación que no
// puede abrir. El motivo técnico es para el log y para el panel, no para él.
//
// Y la distinción que SÍ le importa no es por qué se cayó: es si puede seguir
// trabajando. Por eso todo lo que haga fallar la llamada se responde igual —el lector no
// está— y la app lo deja cargar a mano.
function _motivoOcr(e) {
  const crudo = String((e && e.message) || e || '');
  const st = (e && (e.status || e.statusCode)) || 0;
  // El saldo es el único caso que hay que poder distinguir de un lado a otro: no se
  // arregla reintentando ni sacando otra foto, lo tiene que destrabar alguien.
  if (/credit balance|insufficient|billing/i.test(crudo)) {
    return { operador: 'El lector de remitos quedó sin servicio. Cargalo a mano y avisá a la oficina.',
             admin: 'La cuenta de la API se quedó sin crédito.', caido: true, crudo: crudo };
  }
  if (st === 429 || /rate.?limit|overloaded/i.test(crudo)) {
    return { operador: 'El lector está saturado. Cargalo a mano, o probá de nuevo en un minuto.',
             admin: 'La API contestó 429 / sobrecargada.', caido: true, crudo: crudo };
  }
  if (st === 401 || st === 403 || /authentication|api.?key|permission/i.test(crudo)) {
    return { operador: 'El lector de remitos no está disponible. Cargalo a mano y avisá a la oficina.',
             admin: 'La API rechazó la credencial (401/403): revisar ANTHROPIC_API_KEY.', caido: true, crudo: crudo };
  }
  if (/timeout|ETIMEDOUT|ECONNRESET|ENOTFOUND|fetch failed|network/i.test(crudo)) {
    return { operador: 'No se pudo llegar al lector de remitos. Cargalo a mano.',
             admin: 'No hubo respuesta de la API (red o timeout).', caido: true, crudo: crudo };
  }
  return { operador: 'El lector de remitos no pudo leer la foto. Cargalo a mano.',
           admin: 'Falla no clasificada del OCR.', caido: true, crudo: crudo };
}

// Helper: extraer JSON limpio del texto que devuelve Claude
function _extraerJson(texto) {
  if (!texto) return null;
  // Pueden venir bloques ```json ... ``` o solo el JSON
  const matchFenced = texto.match(/```(?:json)?\s*([\s\S]+?)\s*```/);
  const candidato = matchFenced ? matchFenced[1] : texto;
  const m = candidato.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch(e) { return null; }
}

// POST /ocr/remito-super  multipart: foto + tipo (despacho|sellado)
router.post('/ocr/remito-super', upload.single('foto'), async function(req, res) {
  if (!OCR_ENABLED || !ANTHROPIC_API_KEY) {
    return res.status(503).json({ error: 'El lector de remitos no está disponible. Cargalo a mano.',
                                  ocr_caido: true, motivo_admin: 'OCR deshabilitado o sin ANTHROPIC_API_KEY.' });
  }
  if (!req.file) return res.status(400).json({ error: 'Falta archivo "foto"' });
  const tipo = (req.body && req.body.tipo) || 'despacho';
  if (['despacho','sellado','completo'].indexOf(tipo) < 0) {
    return res.status(400).json({ error: 'tipo debe ser "despacho", "sellado" o "completo"' });
  }
  const client = await _getAnthropic();
  if (!client) return res.status(503).json({ error: 'El lector de remitos no está disponible. Cargalo a mano.',
                                             ocr_caido: true, motivo_admin: 'El SDK de Anthropic no cargó.' });

  // Leer la foto y mandarla en base64
  const filePath = path.join(UPLOAD_DIR, req.file.filename);
  let mediaType = 'image/jpeg';
  const ext = path.extname(req.file.filename).toLowerCase();
  if (ext === '.png')  mediaType = 'image/png';
  if (ext === '.webp') mediaType = 'image/webp';
  if (ext === '.gif')  mediaType = 'image/gif';
  if (ext === '.pdf')  mediaType = 'application/pdf';
  if (mediaType === 'application/pdf') {
    return res.status(400).json({ error: 'PDF no soportado por OCR — subí JPG/PNG' });
  }
  let dataB64, sendMediaType;
  try {
    const img = await _ocrImagenB64(filePath, mediaType);
    dataB64 = img.dataB64; sendMediaType = img.mediaType;
  } catch(e) {
    return res.status(500).json({ error: 'No se pudo leer el archivo subido: ' + e.message });
  }

  // Prompt según tipo
  const promptDespacho = [
    'Sos un asistente que lee remitos IFCO emitidos por SAN GERONIMO SA en Argentina.',
    'Esta foto es de un remito al momento de DESPACHARLO al supermercado (todavía no fue sellado por la cadena).',
    'Extraé los siguientes campos en formato JSON. Si un campo no se ve o no estás seguro, dejalo en null.',
    'Campos esperados:',
    '  "n_remito_ifco": string con formato "00015-XXXXXXXX" (preimpreso, esquina superior derecha)',
    '  "fecha_emision": string ISO "YYYY-MM-DD" (la fecha del despacho)',
    '  "empresa": string — la cadena de supermercado destinataria. Devolvé el valor EXACTO tal como aparece en el remito SOLO si coincide con uno de:',
    '    "CENCOSUD", "CARREFOUR (INC SA)", "COTO", "LA COOPERATIVA OBRERA", "LA ANONIMA", "CHANGO MAS (DORINKA)".',
    '    Si lo que ves se parece a uno de esos pero está abreviado o mal escrito, devolvé el de la lista que mejor matchea. Si no matchea ninguno, devolvé el texto literal del remito.',
    '  "cantidad_despachada": número entero — total de cajones (campo "TOTAL CAJAS" o equivalente)',
    '  "producto": string — descripción del producto cargado (ej. "mandarina malvina")',
    'NO leas ni extraigas: sucursal, transportista, encargado del proveedor, ni ningún otro dato adicional.',
    'Respondé SOLO el objeto JSON, sin texto adicional ni markdown.'
  ].join('\n');

  const promptSellado = [
    'Sos un asistente que lee remitos IFCO emitidos por SAN GERONIMO SA en Argentina.',
    'Esta foto es del MISMO remito ya VUELTO sellado por el supermercado destinatario.',
    'Extraé los datos del SELLADO en formato JSON. Si un campo no se ve, dejalo en null.',
    'Campos esperados:',
    '  "n_remito_ifco": string con formato "00015-XXXXXXXX"',
    '  "fecha_sellado": string ISO "YYYY-MM-DD" — la fecha de RECEPCIÓN del supermercado (puede estar manuscrita junto al sello)',
    '  "cantidad_recibida": número entero — cuántos cajones aceptó el súper',
    '  "cantidad_rechazada": número entero (0 si no hay rechazo)',
    '  "encargado_super_apellido": string — apellido de quien recibió en el súper',
    '  "encargado_super_nombre": string — nombre',
    '  "encargado_super_dni": string',
    'Respondé SOLO el objeto JSON, sin texto adicional ni markdown.'
  ].join('\n');

  // Prompt "completo": foto del remito YA sellado donde el remito original es legible
  // (cargas tardías donde nunca se subió la foto del despacho). Extrae todos los campos en una pasada.
  const promptCompleto = [
    'Sos un asistente que lee remitos IFCO emitidos por SAN GERONIMO SA en Argentina.',
    'Esta foto es de un remito QUE YA VOLVIÓ SELLADO del supermercado, pero nunca se cargó al sistema cuando salió.',
    'Tenés que extraer en una sola pasada los datos esenciales del despacho + las cantidades del sellado.',
    'Devolvé un JSON con estos campos. Si un campo no se ve o no estás seguro, dejalo en null.',
    '— Datos del DESPACHO (preimpreso o tipeado):',
    '  "n_remito_ifco": string con formato "00015-XXXXXXXX" (preimpreso, esquina superior derecha)',
    '  "fecha_emision": string ISO "YYYY-MM-DD" — fecha del despacho',
    '  "empresa": string — la cadena de supermercado destinataria. Devolvé el valor EXACTO tal como aparece SOLO si coincide con uno de:',
    '    "CENCOSUD", "CARREFOUR (INC SA)", "COTO", "LA COOPERATIVA OBRERA", "LA ANONIMA", "CHANGO MAS (DORINKA)".',
    '    Si lo que ves se parece a uno de esos pero está abreviado o mal escrito, devolvé el de la lista que mejor matchea. Si no matchea ninguno, devolvé el texto literal.',
    '  "cantidad_despachada": número entero — total de cajones (campo "TOTAL CAJAS" o equivalente)',
    '  "producto": string — descripción del producto cargado',
    '— Cantidades del SELLADO (manuscritos o sello del súper):',
    '  "cantidad_recibida": número entero — cuántos cajones aceptó el súper (si no se aclara y no hay rechazo, asumí cantidad_despachada)',
    '  "cantidad_rechazada": número entero (0 si no hay rechazo)',
    'NO leas ni extraigas: sucursal, transportista, encargado del proveedor, encargado del súper, fecha de sellado, ni otros datos adicionales.',
    'Respondé SOLO el objeto JSON, sin texto adicional ni markdown.'
  ].join('\n');

  let prompt;
  if (tipo === 'sellado') prompt = promptSellado;
  else if (tipo === 'completo') prompt = promptCompleto;
  else prompt = promptDespacho;
  const escaneo_path = '/data/ifco/' + req.file.filename;

  try {
    // 'completo' y 'despacho' leen el remito entero; 'sellado' lee sólo lo del sello.
    // Se miden aparte porque son dos trabajos distintos y cuestan distinto.
    const message = await llamarIA(tipo === 'sellado' ? 'ifco-ocr-sellado' : 'ifco-ocr-remito', {
      model: OCR_MODEL,
      max_tokens: 1024,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: sendMediaType, data: dataB64 } },
          { type: 'text',  text: prompt }
        ]
      }]
    });
    const textoRespuesta = (message.content || [])
      .filter(function(b){ return b.type === 'text'; })
      .map(function(b){ return b.text; })
      .join('\n');
    const datos = _extraerJson(textoRespuesta);
    if (!datos) {
      return res.status(502).json({
        error: 'OCR no devolvió JSON válido',
        respuesta_cruda: textoRespuesta,
        escaneo_path: escaneo_path
      });
    }
    res.json({
      ok: true,
      tipo: tipo,
      datos: datos,
      escaneo_path: escaneo_path,
      tokens: message.usage || null
    });
    _ocrAnotarOk();
  } catch(e) {
    // El motivo técnico va al log, no a la cara del que está cargando el remito.
    const m = _motivoOcr(e);
    _ocrAnotarCaida(m);
    console.error('[IFCO][OCR] ' + m.admin + ' — ' + m.crudo);
    res.status(502).json({
      error: m.operador,
      // `ocr_caido` es lo que le dice a la app que esto no se arregla con otra foto, y que
      // tiene que ofrecer la carga a mano en vez de un callejón sin salida.
      ocr_caido: m.caido,
      motivo_admin: m.admin,
      escaneo_path: escaneo_path
    });
  }
});

// LOOKUP de sellado por N° de remito (SQL + branching compartido). Lo usan tanto el OCR
// (match-sellado, tras leer el N° de la foto) como la corrección manual (lookup-sellado,
// cuando el operador re-ingresa el N°). NO muta nada: solo busca y decide la acción.
// Devuelve el MISMO contrato que match-sellado: sellar / crear_nuevo / bloqueado / sin_numero.
function _lookupSellado(nRemito, escaneo_path) {
  nRemito = nRemito != null ? String(nRemito).trim() : '';
  if (!nRemito) {
    return { ok: false, accion: 'sin_numero', error: 'Falta el N° de remito', escaneo_path: escaneo_path };
  }
  const remito = db.prepare(`
    SELECT r.*, p.nombre AS proveedor_origen_nombre
    FROM ifco_remitos_super r
    LEFT JOIN proveedores p ON r.proveedor_origen_id = p.id
    WHERE r.n_remito_ifco = ? AND r.eliminado_en IS NULL
    LIMIT 1
  `).get(nRemito);

  if (!remito) {
    // No hay match → flujo de creación (el front pide el OCR completo a continuación).
    return { ok: true, accion: 'crear_nuevo', n_remito_ifco: nRemito, escaneo_path: escaneo_path };
  }
  // Hay match — depende del estado.
  if (remito.estado === 'sellado' || remito.estado === 'enviado' || remito.estado === 'presentado') {
    return {
      ok: false, accion: 'bloqueado', estado: remito.estado, n_remito_ifco: nRemito,
      remito: remito, escaneo_path: escaneo_path,
      error: 'El remito ' + nRemito + ' ya está en estado "' + remito.estado + '". No se puede volver a sellar desde este flujo.'
    };
  }
  // Estado 'despachado' → listo para sellar.
  return { ok: true, accion: 'sellar', n_remito_ifco: nRemito, remito: remito, escaneo_path: escaneo_path };
}

// MATCH-SELLADO: OCR de foto de remito sellado + busca en DB por N° remito
// Devuelve uno de:
//   { ok:true, accion:'sellar',     remito:{...}, escaneo_path, n_remito_ifco }     ← match con remito en estado 'despachado'
//   { ok:true, accion:'crear_nuevo', datos_ocr:{...}, escaneo_path, n_remito_ifco }  ← no hay match, hacer flujo de creación completa
//   { ok:false, accion:'bloqueado', estado:'sellado'|'presentado', remito:{...}, n_remito_ifco }  ← N° ya existe pero no se puede sellar
//   { ok:false, error:'...' }
router.post('/ocr/match-sellado', upload.single('foto'), async function(req, res) {
  if (!OCR_ENABLED) return res.status(503).json({ error: 'OCR no habilitado en el servidor' });
  if (!req.file) return res.status(400).json({ error: 'Falta el archivo "foto"' });
  const client = await _getAnthropic();
  if (!client) return res.status(503).json({ error: 'OCR no disponible (sin SDK o sin API key)' });

  const escaneo_path = '/data/ifco/' + req.file.filename;
  const filePath = path.join(UPLOAD_DIR, req.file.filename);
  let dataB64, mediaType;
  try {
    const img = await _ocrImagenB64(filePath, req.file.mimetype || 'image/jpeg');
    dataB64 = img.dataB64; mediaType = img.mediaType;
  } catch(e) {
    return res.status(500).json({ error: 'No se pudo leer el archivo: ' + e.message });
  }

  // Prompt mínimo: solo el N° de remito
  const promptLookup = [
    'Sos un asistente que lee remitos IFCO emitidos por SAN GERONIMO SA en Argentina.',
    'Necesito UN SOLO dato de esta foto: el número de remito IFCO preimpreso.',
    'Devolvé un JSON con un único campo:',
    '  "n_remito_ifco": string con formato "00015-XXXXXXXX" (preimpreso, esquina superior derecha del remito)',
    'Si no podés leer el número con confianza, devolvé null en ese campo.',
    'Respondé SOLO el objeto JSON, sin texto adicional ni markdown.'
  ].join('\n');

  let nRemito = null;
  try {
    const message = await llamarIA('ifco-ocr-sellado', {
      model: OCR_MODEL,
      max_tokens: 256,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data: dataB64 } },
          { type: 'text',  text: promptLookup }
        ]
      }]
    });
    const texto = (message.content || []).filter(b=>b.type==='text').map(b=>b.text).join('\n');
    const datos = _extraerJson(texto);
    nRemito = (datos && datos.n_remito_ifco) ? String(datos.n_remito_ifco).trim() : null;
    _ocrAnotarOk();
  } catch(e) {
    const m = _motivoOcr(e);
    _ocrAnotarCaida(m);
    console.error('[IFCO][match-sellado] ' + m.admin + ' — ' + m.crudo);
    return res.status(502).json({
      error: m.operador,
      ocr_caido: m.caido,
      motivo_admin: m.admin,
      escaneo_path: escaneo_path
    });
  }

  if (!nRemito) {
    return res.json({
      ok: false,
      accion: 'sin_numero',
      error: 'No se pudo leer el N° de remito de la foto',
      escaneo_path: escaneo_path
    });
  }

  // Lookup + branching compartido (mismo SQL que la corrección manual).
  return res.json(_lookupSellado(nRemito, escaneo_path));
});

// LOOKUP-SELLADO manual (#405): corrección del N° cuando el OCR leyó mal o no leyó.
// Reusa EXACTAMENTE el SQL/branching de match-sellado (vía _lookupSellado). Solo re-ejecuta la
// búsqueda con el N° corregido — NO toca el OCR, el schema ni números guardados. escaneo_path
// se arrastra (la foto ya se subió en el match-sellado previo) para que el sellado conserve la imagen.
router.post('/ocr/lookup-sellado', function(req, res) {
  const b = req.body || {};
  const n = b.n_remito_ifco != null ? String(b.n_remito_ifco).trim() : '';
  res.json(_lookupSellado(n, b.escaneo_path || null));
});

// ═════════════════════════════════════════════════════════════════════════
// CONSOLIDAR CON ARCHIVO IFCO
// ═════════════════════════════════════════════════════════════════════════

// POST /consolidar/preview — recibe el .xlsx, parsea y matchea contra la DB en 3 categorías
// Devuelve: { despachos, ingresos, r22 }, cada una con { a_marcar, ya_consolidados, no_encontrados }
// ── EL CRUCE CONTRA EL ARCHIVO DE IFCO, EN UN SOLO LUGAR ──────────────────
// Lo usan la vista previa de la pantalla y el informe en Excel. Si cada uno tuviera el suyo,
// el informe que se manda a IFCO diría una cosa y la pantalla otra, y la discusión pasaría a
// ser sobre cuál de los dos está bien.
//
// Devuelve TRES cosas que antes no existían y son justamente las que hacen falta para
// sentarse con IFCO:
//
//   · sobran_sistema     movimientos que TENEMOS y el archivo de IFCO no trae. El cruce viejo
//                        sólo recorría el archivo buscando en el sistema, así que este lado
//                        no se veía nunca: el balance decía "faltan 21.313 cajones" y no
//                        había una sola fila que lo explicara.
//   · dif_cantidad       remitos que SÍ están de los dos lados pero por distinta cantidad.
//                        Antes un despacho de 100 contra uno de 90 matcheaba igual y se
//                        consolidaba —quedando bloqueado— sin que nadie viera la diferencia.
//   · sin_numero         lo nuestro sin número de remito usable (vacío o de menos de 8
//                        dígitos). No puede matchear NUNCA, así que iba a "no encontrado"
//                        para siempre sin que se entendiera por qué.
function _cruzarConIFCO(parsed) {
  // ── Índices del sistema ───────────────────────────────────────────────
  const sysDesp = db.prepare(`
    SELECT id, n_remito_ifco, n_remito_sg, fecha_emision, fecha_sellado, fecha_enviado, fecha_presentado,
           empresa, sucursal, cantidad_despachada, cantidad_recibida, cantidad_rechazada,
           estado, origen, proveedor_origen_id
    FROM ifco_remitos_super WHERE eliminado_en IS NULL
  `).all();
  const sysPerdidas = db.prepare(`
    SELECT id, n_remito, fecha, cantidad, notas, consolidado_en
    FROM ifco_movimientos WHERE eliminado_en IS NULL AND tipo = 'perdida'
  `).all();
  const sysIng = db.prepare(`
    SELECT id, n_remito, fecha, cantidad, sucursal_ifco, modelo, consolidado_en
    FROM ifco_movimientos WHERE eliminado_en IS NULL AND tipo = 'retiro'
  `).all();
  const sysR22 = db.prepare(`
    SELECT r.id, r.n_remito_proveedor, r.fecha_recepcion, r.cantidad, r.proveedor_id, r.consolidado_en,
           p.nombre AS proveedor_nombre
    FROM ifco_recepciones_proveedor r
    LEFT JOIN proveedores p ON p.id = r.proveedor_id
    WHERE r.eliminado_en IS NULL AND r.es_r22 = 1
  `).all();

  const idxDesp = {}, idxPerd = {}, idxIng = {}, idxR22 = {};
  const sinNumero = [];
  const indexar = function(filas, idx, campoNum, tipo, campoFecha, campoCant, etiqueta) {
    filas.forEach(function(r) {
      const k = _normalizarNumeroRemito(r[campoNum]);
      if (!k) {
        sinNumero.push({ tipo: tipo, id: r.id, n_remito: r[campoNum] || '', fecha: r[campoFecha],
                         cantidad: r[campoCant], detalle: etiqueta(r) });
        return;
      }
      // Un mismo número puede estar cargado dos veces. El índice se queda con uno solo —así
      // matchea el archivo— pero se anota el duplicado, porque es un error de carga que hay
      // que ver: dos remitos con el mismo número significan cajones contados dos veces.
      if (idx[k]) (idx[k]._duplicados = idx[k]._duplicados || []).push(r);
      else idx[k] = r;
    });
  };
  indexar(sysDesp, idxDesp, 'n_remito_ifco', 'despacho', 'fecha_emision', 'cantidad_despachada',
          function(r){ return [r.empresa, r.sucursal].filter(Boolean).join(' · '); });
  indexar(sysPerdidas, idxPerd, 'n_remito', 'perdida', 'fecha', 'cantidad',
          function(r){ return r.notas || 'Pérdida'; });
  indexar(sysIng, idxIng, 'n_remito', 'retiro', 'fecha', 'cantidad',
          function(r){ return [r.sucursal_ifco, r.modelo].filter(Boolean).join(' · '); });
  indexar(sysR22, idxR22, 'n_remito_proveedor', 'r22', 'fecha_recepcion', 'cantidad',
          function(r){ return r.proveedor_nombre || 'R22'; });

  // ── Todas las claves que trae el archivo ──────────────────────────────
  // Para decidir si algo NUESTRO le falta a IFCO se mira contra el archivo ENTERO, no contra
  // su categoría. El archivo clasifica por el texto del detalle ("Retiros de Cajas IFCO" o
  // no), así que un retiro nuestro puede venir catalogado como R22; buscándolo sólo entre los
  // ingresos aparecería como faltante cuando en realidad está.
  const keysArchivo = new Set();
  const filaArchivo = {};
  ['despachos', 'ingresos', 'r22'].forEach(function(cat) {
    (parsed[cat] || []).forEach(function(a) {
      keysArchivo.add(a.n_remito_normalizado);
      if (!filaArchivo[a.n_remito_normalizado]) filaArchivo[a.n_remito_normalizado] = Object.assign({ _cat: cat }, a);
    });
  });

  // ── Categoría por categoría, mirando del archivo hacia el sistema ─────
  const difCantidad = [];
  const anotarDif = function(tipo, arch, sis, cantSis, ref) {
    const cA = parseInt(arch.cantidad) || 0, cS = parseInt(cantSis) || 0;
    if (cA === cS) return;
    difCantidad.push({ tipo: tipo, n_remito_archivo: arch.n_remito_archivo, n_remito_sistema: ref,
      fecha_archivo: arch.fecha, detalle: arch.detalle, cant_archivo: cA, cant_sistema: cS,
      diferencia: cA - cS, consolidado: !!sis.consolidado_en });
  };

  const desp = { a_marcar: [], ya_consolidados: [], no_encontrados: [] };
  parsed.despachos.forEach(function(arch) {
    const sisDesp = idxDesp[arch.n_remito_normalizado];
    if (sisDesp) {
      anotarDif('despacho', arch, { consolidado_en: sisDesp.estado === 'presentado' ? sisDesp.fecha_presentado || 1 : null },
        sisDesp.cantidad_despachada, sisDesp.n_remito_ifco);
      if (sisDesp.estado === 'presentado') desp.ya_consolidados.push({ archivo: arch, sistema: sisDesp });
      else desp.a_marcar.push({ archivo: arch, sistema: sisDesp });
      return;
    }
    const sisPerd = idxPerd[arch.n_remito_normalizado];
    if (sisPerd) {
      anotarDif('pérdida', arch, sisPerd, sisPerd.cantidad, sisPerd.n_remito);
      const conMarca = Object.assign({}, sisPerd, { _es_perdida: true });
      if (sisPerd.consolidado_en) desp.ya_consolidados.push({ archivo: arch, sistema: conMarca });
      else desp.a_marcar.push({ archivo: arch, sistema: conMarca });
      return;
    }
    desp.no_encontrados.push({
      n_remito_archivo: arch.n_remito_archivo, n_remito_sistema: arch.n_remito_sistema,
      fecha: arch.fecha, detalle: arch.detalle, cantidad: arch.cantidad,
      direccion: arch.direccion, es_devolucion: arch.es_devolucion,
      cadena_sugerida: _matchCadenaIFCO(arch.detalle)
    });
  });

  const ing = { a_marcar: [], ya_consolidados: [], no_encontrados: [] };
  parsed.ingresos.forEach(function(arch) {
    const sis = idxIng[arch.n_remito_normalizado];
    if (!sis) {
      ing.no_encontrados.push({
        n_remito_archivo: arch.n_remito_archivo, n_remito_sistema: arch.n_remito_sistema,
        fecha: arch.fecha, detalle: arch.detalle, cantidad: arch.cantidad,
        direccion: arch.direccion, es_devolucion: arch.es_devolucion });
      return;
    }
    anotarDif('retiro', arch, sis, sis.cantidad, sis.n_remito);
    if (sis.consolidado_en) ing.ya_consolidados.push({ archivo: arch, sistema: sis });
    else ing.a_marcar.push({ archivo: arch, sistema: sis });
  });

  const r22out = { a_marcar: [], ya_consolidados: [], no_encontrados: [] };
  parsed.r22.forEach(function(arch) {
    const sis = idxR22[arch.n_remito_normalizado];
    if (!sis) {
      r22out.no_encontrados.push({
        n_remito_archivo: arch.n_remito_archivo, n_remito_sistema: arch.n_remito_sistema,
        fecha: arch.fecha, detalle: arch.detalle, cantidad: arch.cantidad,
        direccion: arch.direccion, es_devolucion: arch.es_devolucion });
      return;
    }
    anotarDif('R22', arch, sis, sis.cantidad, sis.n_remito_proveedor);
    if (sis.consolidado_en) r22out.ya_consolidados.push({ archivo: arch, sistema: sis });
    else r22out.a_marcar.push({ archivo: arch, sistema: sis });
  });

  // ── El lado que faltaba: del sistema hacia el archivo ─────────────────
  const periodo = (function() {
    let min = null, max = null;
    ['despachos', 'ingresos', 'r22'].forEach(function(cat) {
      (parsed[cat] || []).forEach(function(a) {
        if (!a.fecha) return;
        if (!min || a.fecha < min) min = a.fecha;
        if (!max || a.fecha > max) max = a.fecha;
      });
    });
    return { desde: min, hasta: max };
  })();
  // Sólo se reclama lo que cae DENTRO del período del archivo. Sin esto, un despacho de hace
  // dos años aparecería como "falta en IFCO" contra un archivo del mes pasado, y la lista
  // sería impracticable.
  const enPeriodo = function(f) {
    if (!f) return false;
    const d = String(f).slice(0, 10);
    if (periodo.desde && d < periodo.desde) return false;
    if (periodo.hasta && d > periodo.hasta) return false;
    return true;
  };
  const sobran = [];
  // yaConsolidado se pasa por parametro porque cada tabla lo marca distinto: el despacho por
  // su estado (presentado), los movimientos y las recepciones por la columna consolidado_en.
  const revisarSobrantes = function(filas, campoNum, campoFecha, campoCant, tipo, lado, etiqueta, yaConsolidado) {
    filas.forEach(function(r) {
      const k = _normalizarNumeroRemito(r[campoNum]);
      if (!k || keysArchivo.has(k)) return;
      if (!enPeriodo(r[campoFecha])) return;
      sobran.push({ tipo: tipo, lado: lado, id: r.id, n_remito: r[campoNum],
        fecha: r[campoFecha] ? String(r[campoFecha]).slice(0, 10) : null,
        cantidad: parseInt(r[campoCant]) || 0, detalle: etiqueta(r),
        estado: r.estado || null, consolidado: !!yaConsolidado(r) });
    });
  };
  revisarSobrantes(sysDesp, 'n_remito_ifco', 'fecha_emision', 'cantidad_despachada', 'despacho', 'egreso',
    function(r){ return [r.empresa, r.sucursal].filter(Boolean).join(' · '); },
    function(r){ return r.estado === 'presentado'; });
  revisarSobrantes(sysPerdidas, 'n_remito', 'fecha', 'cantidad', 'pérdida', 'egreso',
    function(r){ return r.notas || 'Pérdida'; }, function(r){ return r.consolidado_en; });
  revisarSobrantes(sysIng, 'n_remito', 'fecha', 'cantidad', 'retiro', 'ingreso',
    function(r){ return [r.sucursal_ifco, r.modelo].filter(Boolean).join(' · '); }, function(r){ return r.consolidado_en; });
  revisarSobrantes(sysR22, 'n_remito_proveedor', 'fecha_recepcion', 'cantidad', 'R22', 'ingreso',
    function(r){ return r.proveedor_nombre || 'R22'; }, function(r){ return r.consolidado_en; });

  // Duplicados de número dentro del sistema (los juntó indexar()).
  const duplicados = [];
  [[idxDesp, 'despacho', 'n_remito_ifco', 'fecha_emision', 'cantidad_despachada'],
   [idxPerd, 'pérdida', 'n_remito', 'fecha', 'cantidad'],
   [idxIng, 'retiro', 'n_remito', 'fecha', 'cantidad'],
   [idxR22, 'R22', 'n_remito_proveedor', 'fecha_recepcion', 'cantidad']].forEach(function(x) {
    const idx = x[0];
    for (const k in idx) {
      if (!idx[k]._duplicados) continue;
      [idx[k]].concat(idx[k]._duplicados).forEach(function(r) {
        duplicados.push({ tipo: x[1], clave: k, id: r.id, n_remito: r[x[2]],
          fecha: r[x[3]] ? String(r[x[3]]).slice(0, 10) : null, cantidad: parseInt(r[x[4]]) || 0 });
      });
    }
  });

  // ── BALANCE ───────────────────────────────────────────────────────────
  // Se suma de la TABLA, no del índice. El cálculo anterior sumaba recorriendo el índice de
  // remitos, así que se comía los duplicados (un número repetido pisaba al otro) y dejaba
  // afuera todo lo que no tiene número usable. El "total del sistema" que mostraba no era el
  // total del sistema: era el de lo que se podía cruzar.
  //
  // Y se calcula DOS veces: sobre todo el histórico y sobre el período que cubre el archivo.
  // La comparación honesta es la del período; la del histórico sólo sirve si el Excel es la
  // historia completa. Antes se mostraba la del histórico contra el archivo del mes y la
  // diferencia no significaba nada.
  const totales = function(desde, hasta) {
    const rango = desde && hasta;
    const fDesp = rango ? ' AND date(fecha_emision) BETWEEN ? AND ?' : '';
    const fMov  = rango ? ' AND date(fecha) BETWEEN ? AND ?' : '';
    const fRec  = rango ? ' AND date(fecha_recepcion) BETWEEN ? AND ?' : '';
    const p = rango ? [desde, hasta] : [];
    const q = function(sql) { const row = rango ? db.prepare(sql).get(desde, hasta) : db.prepare(sql).get(); return (row && row.total) || 0; };
    const despachos = q('SELECT COALESCE(SUM(cantidad_despachada),0) total FROM ifco_remitos_super WHERE eliminado_en IS NULL' + fDesp);
    const perdidas  = q("SELECT COALESCE(SUM(cantidad),0) total FROM ifco_movimientos WHERE eliminado_en IS NULL AND tipo='perdida'" + fMov);
    const retiros   = q("SELECT COALESCE(SUM(cantidad),0) total FROM ifco_movimientos WHERE eliminado_en IS NULL AND tipo='retiro'" + fMov);
    const r22       = q('SELECT COALESCE(SUM(cantidad),0) total FROM ifco_recepciones_proveedor WHERE eliminado_en IS NULL AND es_r22=1' + fRec);
    return { despachos: despachos, perdidas: perdidas, retiros: retiros, r22: r22,
             egresos: despachos + perdidas, ingresos: retiros + r22 };
  };
  const sisTodo = totales(null, null);
  const sisPer  = periodo.desde && periodo.hasta ? totales(periodo.desde, periodo.hasta) : sisTodo;

  const arcIng = parsed.totalBrutoIngresos || 0;
  const arcEgr = parsed.totalBrutoEgresos || 0;
  const bal = function(archivo, sistema, desg) {
    return { total_archivo: archivo, total_sistema: sistema, total_sistema_desg: desg,
             diferencia: archivo - sistema, coincide: archivo === sistema };
  };

  return {
    despachos: desp, ingresos: ing, r22: r22out,
    // El balance que mira la pantalla es el del PERÍODO del archivo, que es el comparable.
    balance_ingresos: bal(arcIng, sisPer.ingresos, { retiros: sisPer.retiros, r22: sisPer.r22 }),
    balance_egresos:  bal(arcEgr, sisPer.egresos,  { despachos: sisPer.despachos, perdidas: sisPer.perdidas }),
    balance_historico: {
      ingresos: bal(arcIng, sisTodo.ingresos, { retiros: sisTodo.retiros, r22: sisTodo.r22 }),
      egresos:  bal(arcEgr, sisTodo.egresos,  { despachos: sisTodo.despachos, perdidas: sisTodo.perdidas })
    },
    periodo: periodo,
    sobran_sistema: sobran.sort(function(a, b){ return String(a.fecha).localeCompare(String(b.fecha)); }),
    dif_cantidad: difCantidad,
    sin_numero: sinNumero,
    duplicados: duplicados
  };
}

// Lee el .xlsx que subió el navegador y borra el temporal pase lo que pase. Lo comparten la
// vista previa y el informe: son la misma lectura y el mismo archivo.
async function _leerExcelSubido(file) {
  const ExcelJS = await _getExcelJS();
  if (!ExcelJS) { try { fs.unlinkSync(path.join(UPLOAD_DIR, file.filename)); } catch(_){}
    const e = new Error('Librería exceljs no disponible en el servidor'); e.status = 503; throw e; }
  const filePath = path.join(UPLOAD_DIR, file.filename);
  try {
    const buf = fs.readFileSync(filePath);
    const parsed = await _parsearExcelIFCO(buf);
    if (!parsed) { const e = new Error('No se reconoció el formato del archivo'); e.status = 400; throw e; }
    return parsed;
  } catch (e) {
    if (!e.status) { e.status = 400; e.message = 'Error parseando el archivo: ' + e.message; }
    throw e;
  } finally {
    try { fs.unlinkSync(filePath); } catch(_){}
  }
}

// POST /consolidar/preview — recibe el .xlsx, lo cruza contra la base y devuelve el resultado
// completo: las tres categorías del archivo, lo que sobra del lado del sistema, las
// diferencias de cantidad y el balance del período.
router.post('/consolidar/preview', upload.single('archivo'), async function(req, res) {
  console.log('[IFCO][consolidar/preview] inicio. file=', req.file && req.file.originalname);
  try {
    if (!req.file) return res.status(400).json({ error: 'Falta el archivo "archivo"' });
    const parsed = await _leerExcelSubido(req.file);
    console.log('[IFCO][consolidar/preview] parsed: despachos=', parsed.despachos.length,
      'ingresos=', parsed.ingresos.length, 'r22=', parsed.r22.length);
    const cruce = _cruzarConIFCO(parsed);
    console.log('[IFCO][consolidar/preview] resultado:',
      'despachos[a/ya/no]=', cruce.despachos.a_marcar.length, cruce.despachos.ya_consolidados.length, cruce.despachos.no_encontrados.length,
      'ingresos[a/ya/no]=', cruce.ingresos.a_marcar.length, cruce.ingresos.ya_consolidados.length, cruce.ingresos.no_encontrados.length,
      'r22[a/ya/no]=', cruce.r22.a_marcar.length, cruce.r22.ya_consolidados.length, cruce.r22.no_encontrados.length,
      'sobran=', cruce.sobran_sistema.length, 'difCant=', cruce.dif_cantidad.length);

    res.json(Object.assign({
      ok: true,
      archivo: req.file.originalname || null,
      totales: { despachos: parsed.despachos.length, ingresos: parsed.ingresos.length, r22: parsed.r22.length }
    }, cruce));
  } catch(e) {
    console.error('[IFCO][consolidar/preview] EXCEPCION:', e);
    if (req.file) try { fs.unlinkSync(path.join(UPLOAD_DIR, req.file.filename)); } catch(_){}
    res.status(e.status || 500).json({ error: e.status ? e.message : ('Error interno: ' + e.message) });
  }
});

// ── EL INFORME PARA SENTARSE CON IFCO ────────────────────────────────────
// Va en Excel y no en PDF a propósito: es una planilla de TRABAJO. Se filtra, se ordena y se
// tacha renglón por renglón con el del otro lado del mostrador, y eso un PDF no lo deja hacer.
// Además IFCO manda Excel; devolverle Excel evita que alguien tenga que recopiar.
//
// Una hoja por tipo de problema, porque cada una se resuelve distinto y con gente distinta:
// lo que nos falta cargar es trabajo nuestro; lo que le falta a IFCO es un reclamo.
function _buildConsolidacionXlsx(XLSX, cruce, nombreArchivo) {
  const fmt = function(s) {
    if (!s) return '';
    const p = String(s).slice(0, 10).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(s);
  };
  const wb = XLSX.utils.book_new();
  const hoja = function(nombre, aoa, anchos) {
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    if (anchos) ws['!cols'] = anchos.map(function(w){ return { wch: w }; });
    XLSX.utils.book_append_sheet(wb, ws, nombre);
    return ws;
  };

  // ── 1) RESUMEN ────────────────────────────────────────────────────────
  const bE = cruce.balance_egresos, bI = cruce.balance_ingresos;
  const per = cruce.periodo || {};
  const nf = function(n){ return Number(n) || 0; };
  const resumen = [
    ['CONSOLIDACIÓN DE CAJONES IFCO — SAN GERÓNIMO S.A.'],
    ['Archivo de IFCO', nombreArchivo || ''],
    ['Período que cubre el archivo', per.desde ? fmt(per.desde) + ' al ' + fmt(per.hasta) : 'no se pudo determinar'],
    ['Generado', fmt(new Date().toISOString())],
    [],
    ['BALANCE DEL PERÍODO', 'ARCHIVO IFCO', 'SISTEMA SG', 'DIFERENCIA', ''],
    ['Egresos (salidas)', nf(bE.total_archivo), nf(bE.total_sistema), nf(bE.diferencia),
      bE.coincide ? 'coincide' : 'a revisar'],
    ['   · despachos a cadenas', '', nf(bE.total_sistema_desg && bE.total_sistema_desg.despachos), '', ''],
    ['   · pérdidas', '', nf(bE.total_sistema_desg && bE.total_sistema_desg.perdidas), '', ''],
    ['Ingresos (entradas)', nf(bI.total_archivo), nf(bI.total_sistema), nf(bI.diferencia),
      bI.coincide ? 'coincide' : 'a revisar'],
    ['   · retiros de IFCO', '', nf(bI.total_sistema_desg && bI.total_sistema_desg.retiros), '', ''],
    ['   · altas R22', '', nf(bI.total_sistema_desg && bI.total_sistema_desg.r22), '', ''],
    [],
    ['La diferencia es ARCHIVO menos SISTEMA. Positiva = IFCO cuenta más que nosotros.'],
    ['El sistema se suma sobre el mismo período que cubre el archivo, para que sean comparables.'],
    [],
    ['QUÉ HAY QUE RESOLVER', 'FILAS', 'CAJONES', 'DE QUIÉN ES EL TRABAJO'],
  ];
  const sumCant = function(arr, campo) {
    return (arr || []).reduce(function(s, x){ return s + (parseInt(x[campo]) || 0); }, 0);
  };
  const faltanSistema = []
    .concat((cruce.despachos.no_encontrados || []).map(function(x){ return Object.assign({ _tipo: 'Despacho / egreso' }, x); }))
    .concat((cruce.ingresos.no_encontrados || []).map(function(x){ return Object.assign({ _tipo: 'Ingreso / retiro' }, x); }))
    .concat((cruce.r22.no_encontrados || []).map(function(x){ return Object.assign({ _tipo: 'Alta R22' }, x); }));

  resumen.push(['Está en IFCO y falta cargar en el sistema', faltanSistema.length, sumCant(faltanSistema, 'cantidad'), 'Nuestro: cargarlo']);
  resumen.push(['Está en el sistema y no figura en IFCO', (cruce.sobran_sistema || []).length, sumCant(cruce.sobran_sistema, 'cantidad'), 'Reclamo a IFCO']);
  resumen.push(['Mismo remito, distinta cantidad', (cruce.dif_cantidad || []).length, sumCant(cruce.dif_cantidad, 'diferencia'), 'A conciliar entre los dos']);
  resumen.push(['Nuestro, sin N° de remito usable', (cruce.sin_numero || []).length, sumCant(cruce.sin_numero, 'cantidad'), 'Nuestro: completar el número']);
  resumen.push(['N° de remito repetido en el sistema', (cruce.duplicados || []).length, sumCant(cruce.duplicados, 'cantidad'), 'Nuestro: corregir la carga']);
  resumen.push([]);
  resumen.push(['Ya cruzado y coincidente (no requiere acción)',
    (cruce.despachos.ya_consolidados.length + cruce.ingresos.ya_consolidados.length + cruce.r22.ya_consolidados.length), '', '']);
  hoja('Resumen', resumen, [46, 16, 16, 16, 26]);

  // ── 2) FALTA EN EL SISTEMA ────────────────────────────────────────────
  const a2 = [['LO QUE IFCO REGISTRA Y NOSOTROS NO TENEMOS CARGADO'],
    ['Cada fila es un movimiento del archivo de IFCO sin remito equivalente en el sistema.'], [],
    ['TIPO', 'N° REMITO (IFCO)', 'N° EQUIVALENTE SG', 'FECHA', 'DETALLE', 'CANTIDAD', 'CADENA SUGERIDA', 'ES DEVOLUCIÓN']];
  faltanSistema.sort(function(a, b){ return String(a.fecha).localeCompare(String(b.fecha)); })
    .forEach(function(x) {
      a2.push([x._tipo, x.n_remito_archivo || '', x.n_remito_sistema || '', fmt(x.fecha),
        x.detalle || '', Number(x.cantidad) || 0, x.cadena_sugerida || '', x.es_devolucion ? 'SÍ' : '']);
    });
  if (faltanSistema.length === 0) a2.push(['— nada pendiente —']);
  hoja('Falta en sistema', a2, [20, 20, 20, 12, 40, 11, 22, 14]);

  // ── 3) FALTA EN IFCO ──────────────────────────────────────────────────
  const a3 = [['LO QUE NOSOTROS REGISTRAMOS Y NO FIGURA EN EL ARCHIVO DE IFCO'],
    ['Sólo movimientos DENTRO del período del archivo. Es la lista para reclamar.'], [],
    ['TIPO', 'LADO', 'N° REMITO', 'FECHA', 'DETALLE', 'CANTIDAD', 'ESTADO', 'YA CONSOLIDADO']];
  (cruce.sobran_sistema || []).forEach(function(x) {
    a3.push([x.tipo, x.lado, x.n_remito || '', fmt(x.fecha), x.detalle || '',
      Number(x.cantidad) || 0, x.estado || '', x.consolidado ? 'SÍ' : '']);
  });
  if (!(cruce.sobran_sistema || []).length) a3.push(['— nada pendiente —']);
  hoja('Falta en IFCO', a3, [14, 10, 20, 12, 40, 11, 16, 16]);

  // ── 4) DIFIEREN EN CANTIDAD ───────────────────────────────────────────
  const a4 = [['MISMO REMITO DE LOS DOS LADOS, DISTINTA CANTIDAD'],
    ['Estos cruzaban igual y se consolidaban sin que la diferencia se viera. Diferencia = IFCO menos sistema.'], [],
    ['TIPO', 'N° REMITO (IFCO)', 'N° REMITO (SG)', 'FECHA', 'DETALLE', 'CANT. IFCO', 'CANT. SG', 'DIFERENCIA', 'YA CONSOLIDADO']];
  (cruce.dif_cantidad || []).sort(function(a, b){ return Math.abs(b.diferencia) - Math.abs(a.diferencia); })
    .forEach(function(x) {
      a4.push([x.tipo, x.n_remito_archivo || '', x.n_remito_sistema || '', fmt(x.fecha_archivo),
        x.detalle || '', Number(x.cant_archivo) || 0, Number(x.cant_sistema) || 0,
        Number(x.diferencia) || 0, x.consolidado ? 'SÍ' : '']);
    });
  if (!(cruce.dif_cantidad || []).length) a4.push(['— ninguna —']);
  hoja('Difieren cantidad', a4, [14, 20, 20, 12, 34, 12, 11, 12, 16]);

  // ── 5) SIN NÚMERO USABLE ──────────────────────────────────────────────
  const a5 = [['NUESTRO, SIN N° DE REMITO QUE SE PUEDA CRUZAR'],
    ['El cruce usa los últimos 8 dígitos del número. Sin número, o con menos de 8 dígitos, no puede matchear nunca.'], [],
    ['TIPO', 'ID', 'N° CARGADO', 'FECHA', 'DETALLE', 'CANTIDAD']];
  (cruce.sin_numero || []).forEach(function(x) {
    a5.push([x.tipo, x.id, x.n_remito || '(vacío)', fmt(x.fecha), x.detalle || '', Number(x.cantidad) || 0]);
  });
  if (!(cruce.sin_numero || []).length) a5.push(['— ninguno —']);
  hoja('Sin N usable', a5, [14, 8, 20, 12, 40, 11]);

  // ── 6) DUPLICADOS ─────────────────────────────────────────────────────
  const a6 = [['N° DE REMITO REPETIDO EN EL SISTEMA'],
    ['Dos registros con el mismo número: uno de los dos está cargado de más y suma cajones que no existen.'], [],
    ['TIPO', 'CLAVE (8 DÍG.)', 'ID', 'N° REMITO', 'FECHA', 'CANTIDAD']];
  (cruce.duplicados || []).sort(function(a, b){ return String(a.clave).localeCompare(String(b.clave)); })
    .forEach(function(x) { a6.push([x.tipo, x.clave, x.id, x.n_remito || '', fmt(x.fecha), Number(x.cantidad) || 0]); });
  if (!(cruce.duplicados || []).length) a6.push(['— ninguno —']);
  hoja('N repetido', a6, [14, 16, 8, 20, 12, 11]);

  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}

// POST /consolidar/informe.xlsx — el mismo cruce que la vista previa, en una planilla.
// Va por POST y con el archivo adjunto porque el cruce se calcula contra el Excel de IFCO:
// no hay nada guardado en la base de donde sacarlo después.
router.post('/consolidar/informe.xlsx', upload.single('archivo'), async function(req, res) {
  try {
    if (!req.file) return res.status(400).json({ error: 'Falta el archivo "archivo"' });
    const XLSX = await _getXLSX();
    if (!XLSX) { try { fs.unlinkSync(path.join(UPLOAD_DIR, req.file.filename)); } catch(_){}
      return res.status(503).json({ error: 'xlsx (SheetJS) no disponible' }); }
    const nombre = req.file.originalname || 'ifco.xlsx';
    const parsed = await _leerExcelSubido(req.file);
    const cruce = _cruzarConIFCO(parsed);
    const buf = _buildConsolidacionXlsx(XLSX, cruce, nombre);
    const hoy = hoyLocal();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="consolidacion-ifco-' + hoy + '.xlsx"');
    res.send(buf);
  } catch(e) {
    console.error('[IFCO][consolidar/informe] error:', e);
    if (req.file) try { fs.unlinkSync(path.join(UPLOAD_DIR, req.file.filename)); } catch(_){}
    res.status(e.status || 500).json({ error: e.status ? e.message : ('Error interno: ' + e.message) });
  }
});

// POST /consolidar/aplicar — aplica los cambios del wizard (3 categorías)
// ════════════════════════════════════════════════════════════════════════════
// CONSOLIDACIÓN — SALDO Y DIFERENCIA (multa estimada de IFCO)
// ────────────────────────────────────────────────────────────────────────────
// Modelo:
//   SALDO_IFCO   = lo que IFCO te informa (input manual del reporte de IFCO)
//   SUMA_REAL    = piso_SG_real + pisos_proveedores_real + en_no_presentados
//   DIFERENCIA   = SALDO_IFCO − SUMA_REAL  (si > 0 → multa)
//
// "en_no_presentados" = cajones que ya despachaste a una cadena pero todavía
// no presentaste a IFCO. Estados 'despachado' (en tránsito) y 'sellado'
// (en la cadena pero no presentado). Para los sellados se usa cantidad_recibida
// (no cantidad_despachada) para no contar dos veces los rechazos que volvieron
// a algún piso real.
// ════════════════════════════════════════════════════════════════════════════

// GET /consolidacion/saldos-reales — calcula la suma de pisos reales + componentes
router.get('/consolidacion/saldos-reales', function(req, res) {
  try {
    // Último conteo físico de SG
    const sgRow = db.prepare(`
      SELECT cantidad, fecha, notas
      FROM ifco_stocks_reales
      WHERE deposito_tipo = 'san_geronimo'
      ORDER BY fecha DESC, id DESC LIMIT 1
    `).get();
    const piso_sg_real = sgRow ? sgRow.cantidad : 0;
    const piso_sg_fecha = sgRow ? sgRow.fecha : null;

    // Último conteo físico por proveedor (todos los proveedores activos)
    const provs = db.prepare(`
      SELECT p.id, p.nombre,
        (SELECT cantidad FROM ifco_stocks_reales s WHERE s.proveedor_id = p.id ORDER BY s.fecha DESC, s.id DESC LIMIT 1) AS ultimo_conteo,
        (SELECT fecha FROM ifco_stocks_reales s WHERE s.proveedor_id = p.id ORDER BY s.fecha DESC, s.id DESC LIMIT 1) AS fecha_conteo
      FROM proveedores p
      WHERE p.id IN (SELECT proveedor_id FROM ifco_envios_proveedor WHERE eliminado_en IS NULL)
         OR p.id IN (SELECT proveedor_origen_id FROM ifco_remitos_super WHERE eliminado_en IS NULL AND origen='proveedor_directo')
      ORDER BY p.nombre
    `).all();
    const pisos_proveedores_real = provs.reduce(function(a, p){ return a + (p.ultimo_conteo || 0); }, 0);

    // Cajones en estado 'despachado' (en tránsito) o 'sellado' (no presentado todavía)
    // Para 'despachado' contamos cantidad_despachada (todavía no se sabe si la cadena rechazó)
    // Para 'sellado' contamos cantidad_recibida (los rechazos ya volvieron a algún piso real)
    const noPres = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN estado='despachado' THEN cantidad_despachada ELSE 0 END), 0) AS en_transito,
        COALESCE(SUM(CASE WHEN estado='sellado' THEN cantidad_recibida ELSE 0 END), 0) AS sellado_sin_presentar
      FROM ifco_remitos_super
      WHERE eliminado_en IS NULL AND estado IN ('despachado', 'sellado')
    `).get();
    const en_no_presentados = (noPres.en_transito || 0) + (noPres.sellado_sin_presentar || 0);

    const suma_real = piso_sg_real + pisos_proveedores_real + en_no_presentados;

    // Componentes informativos (para que el user pueda chequear el saldo IFCO ingresado)
    const get = function(q) { try { return db.prepare(q).get().total || 0; } catch(_) { return 0; } };
    const retiros_total   = get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='retiro' AND eliminado_en IS NULL AND pendiente=0");
    const perdidas_total  = get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='perdida' AND eliminado_en IS NULL AND pendiente=0");
    const despachos_total = get("SELECT COALESCE(SUM(cantidad_despachada),0) AS total FROM ifco_remitos_super WHERE eliminado_en IS NULL");
    const despachos_presentados_total = get("SELECT COALESCE(SUM(cantidad_despachada),0) AS total FROM ifco_remitos_super WHERE eliminado_en IS NULL AND estado='presentado'");

    res.json({
      piso_sg_real: piso_sg_real,
      piso_sg_fecha: piso_sg_fecha,
      pisos_proveedores: provs.map(function(p){
        return { id: p.id, nombre: p.nombre, ultimo_conteo: p.ultimo_conteo, fecha_conteo: p.fecha_conteo };
      }),
      pisos_proveedores_total: pisos_proveedores_real,
      en_no_presentados: en_no_presentados,
      en_no_presentados_detalle: {
        en_transito: noPres.en_transito || 0,
        sellado_sin_presentar: noPres.sellado_sin_presentar || 0
      },
      suma_real: suma_real,
      componentes: {
        retiros_total: retiros_total,
        despachos_total: despachos_total,
        despachos_presentados_total: despachos_presentados_total,
        perdidas_total: perdidas_total,
        // saldo teórico nuestro: lo que IFCO debería decirnos según retiros - despachos presentados - perdidas
        saldo_teorico_nuestro: retiros_total - despachos_presentados_total - perdidas_total
      }
    });
  } catch(e) {
    console.error('[IFCO][consolidacion/saldos-reales]', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /consolidacion — guarda una consolidación con el saldo IFCO ingresado
router.post('/consolidacion', express.json(), function(req, res) {
  const saldo_ifco = parseInt(req.body && req.body.saldo_ifco);
  if (isNaN(saldo_ifco)) return res.status(400).json({ error: 'saldo_ifco requerido (entero)' });
  const notas = req.body && req.body.notas ? String(req.body.notas).trim() : null;
  const fecha = (req.body && req.body.fecha) || hoyLocal();

  try {
    // Recalcular los componentes en el momento de guardar (snapshot)
    const sgRow = db.prepare("SELECT cantidad FROM ifco_stocks_reales WHERE deposito_tipo='san_geronimo' ORDER BY fecha DESC, id DESC LIMIT 1").get();
    const piso_sg_real = sgRow ? sgRow.cantidad : 0;

    const pisos_proveedores_real = db.prepare(`
      SELECT COALESCE(SUM(s.cantidad), 0) AS total FROM (
        SELECT proveedor_id, MAX(fecha || '-' || id) AS k
        FROM ifco_stocks_reales WHERE deposito_tipo='proveedor' GROUP BY proveedor_id
      ) ult
      JOIN ifco_stocks_reales s ON (s.fecha || '-' || s.id) = ult.k
    `).get().total || 0;

    const noPres = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN estado='despachado' THEN cantidad_despachada ELSE 0 END), 0)
        + COALESCE(SUM(CASE WHEN estado='sellado' THEN cantidad_recibida ELSE 0 END), 0) AS total
      FROM ifco_remitos_super
      WHERE eliminado_en IS NULL AND estado IN ('despachado', 'sellado')
    `).get();
    const en_no_presentados = noPres.total || 0;

    const suma_real = piso_sg_real + pisos_proveedores_real + en_no_presentados;
    const diferencia = saldo_ifco - suma_real;

    const r = db.prepare(`
      INSERT INTO ifco_consolidaciones
        (fecha, saldo_ifco, piso_sg_real, pisos_proveedores_real, en_no_presentados, suma_real, diferencia, notas, usuario_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(fecha, saldo_ifco, piso_sg_real, pisos_proveedores_real, en_no_presentados, suma_real, diferencia, notas, (req.user && req.user.id) || null);

    res.json({ id: r.lastInsertRowid, fecha: fecha, saldo_ifco: saldo_ifco, suma_real: suma_real, diferencia: diferencia });
  } catch(e) {
    console.error('[IFCO][consolidacion POST]', e);
    res.status(500).json({ error: e.message });
  }
});

// GET /consolidacion/historico — lista las consolidaciones pasadas (más recientes primero)
router.get('/consolidacion/historico', function(req, res) {
  try {
    const rows = db.prepare(`
      SELECT c.*, u.nombre AS usuario_username
      FROM ifco_consolidaciones c
      LEFT JOIN usuarios u ON u.id = c.usuario_id
      ORDER BY c.fecha DESC, c.id DESC
      LIMIT 50
    `).all();
    res.json(rows);
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// DELETE /consolidacion/:id — borrar una consolidación (admin only, en caso de error)
router.delete('/consolidacion/:id', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Solo admin puede borrar consolidaciones' });
  }
  try {
    const r = db.prepare("DELETE FROM ifco_consolidaciones WHERE id = ?").run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'No encontrada' });
    res.json({ ok: true });
  } catch(e) {
    res.status(500).json({ error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// CONSOLIDACIÓN — items para revisar después
// (registros del archivo IFCO que no están en el sistema y no se procesan ahora)
// ════════════════════════════════════════════════════════════════════════════

// POST /consolidacion-revisar — marcar varios registros para revisar después
// Body: { items: [{ n_remito, cantidad, detalle, tipo_origen, fecha_archivo }] }
router.post('/consolidacion-revisar', express.json(), function(req, res) {
  try {
    const items = (req.body && req.body.items) || [];
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'items requeridos' });
    const userId = (req.user && req.user.id) || null;
    const stmt = db.prepare(`
      INSERT INTO ifco_consolidacion_revisar (n_remito, cantidad, detalle, tipo_origen, fecha_archivo, marcado_por_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    let creados = 0;
    const tx = db.transaction(function(){
      items.forEach(function(it){
        try {
          stmt.run(
            it.n_remito || null,
            parseInt(it.cantidad) || 0,
            it.detalle || null,
            it.tipo_origen || 'despacho',
            it.fecha_archivo || null,
            userId
          );
          creados++;
        } catch(e) { console.error('[IFCO][consolidacion-revisar]', e.message); }
      });
    });
    tx();
    res.json({ ok: true, creados: creados });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// GET /consolidacion-revisar — listar pendientes
router.get('/consolidacion-revisar', function(req, res) {
  try {
    const incluir_resueltos = req.query.incluir_resueltos === 'true';
    let q = `
      SELECT r.*, u.nombre AS marcado_por_username, ur.nombre AS resuelto_por_username
      FROM ifco_consolidacion_revisar r
      LEFT JOIN usuarios u ON u.id = r.marcado_por_id
      LEFT JOIN usuarios ur ON ur.id = r.resuelto_por_id
    `;
    if (!incluir_resueltos) q += " WHERE r.resuelto_en IS NULL";
    q += " ORDER BY r.marcado_en DESC LIMIT 200";
    res.json(db.prepare(q).all());
  } catch(e) {
    console.error('[IFCO][consolidacion-revisar GET]', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /consolidacion-revisar/:id/resolver — marcarlo como resuelto
router.post('/consolidacion-revisar/:id/resolver', express.json(), function(req, res) {
  try {
    const r = db.prepare("SELECT * FROM ifco_consolidacion_revisar WHERE id = ?").get(req.params.id);
    if (!r) return res.status(404).json({ error: 'No encontrado' });
    db.prepare(`
      UPDATE ifco_consolidacion_revisar
      SET resuelto_en = datetime('now','localtime'),
          resuelto_por_id = ?,
          resolucion = ?
      WHERE id = ?
    `).run((req.user && req.user.id) || null, (req.body && req.body.resolucion) || null, r.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// DELETE /consolidacion-revisar/:id — eliminar (admin only)
router.delete('/consolidacion-revisar/:id', function(req, res) {
  if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo admin' });
  try {
    const r = db.prepare("DELETE FROM ifco_consolidacion_revisar WHERE id = ?").run(req.params.id);
    if (r.changes === 0) return res.status(404).json({ error: 'No encontrado' });
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// POST /consolidacion-revisar/bulk-resolver — marcar varios como resueltos
// Body: { ids: [int], resolucion?: string }
router.post('/consolidacion-revisar/bulk-resolver', express.json(), function(req, res) {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(function(x){ return Number.isInteger(x); }) : [];
  if (ids.length === 0) return res.status(400).json({ error: 'ids requerido (array de enteros)' });
  const resolucion = (req.body?.resolucion || '').toString().slice(0, 500) || null;
  const userId = (req.user && req.user.id) || null;
  try {
    const stmt = db.prepare("UPDATE ifco_consolidacion_revisar SET resuelto_en = datetime('now','localtime'), resuelto_por_id = ?, resolucion = ? WHERE id = ? AND resuelto_en IS NULL");
    const tx = db.transaction(function(ids) {
      let n = 0;
      for (const id of ids) { const r = stmt.run(userId, resolucion, id); n += r.changes; }
      return n;
    });
    const actualizados = tx(ids);
    console.log('[IFCO][bulk-resolver]', actualizados, 'de', ids.length, 'por usuario_id', userId);
    res.json({ ok: true, actualizados: actualizados, total_pedidos: ids.length });
  } catch(e) { console.error('[IFCO][bulk-resolver]', e); res.status(500).json({ error: e.message }); }
});

// POST /consolidacion-revisar/bulk-borrar — eliminar varios (admin only)
// Body: { ids: [int] }
router.post('/consolidacion-revisar/bulk-borrar', express.json(), function(req, res) {
  if (!req.user || req.user.rol !== 'admin') return res.status(403).json({ error: 'Solo admin' });
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(function(x){ return Number.isInteger(x); }) : [];
  if (ids.length === 0) return res.status(400).json({ error: 'ids requerido (array de enteros)' });
  try {
    const stmt = db.prepare("DELETE FROM ifco_consolidacion_revisar WHERE id = ?");
    const tx = db.transaction(function(ids) {
      let n = 0;
      for (const id of ids) { const r = stmt.run(id); n += r.changes; }
      return n;
    });
    const borrados = tx(ids);
    console.log('[IFCO][bulk-borrar]', borrados, 'de', ids.length, 'por usuario_id', req.user.id);
    res.json({ ok: true, borrados: borrados, total_pedidos: ids.length });
  } catch(e) { console.error('[IFCO][bulk-borrar]', e); res.status(500).json({ error: e.message }); }
});

// POST /consolidacion-revisar/auto-crear — Para pendientes tipo='despacho', si detecta
// cadena conocida en el detalle, crea el despacho automáticamente y marca el pendiente como resuelto.
// Body: { ids?: [int] }  // si no se mandan ids, procesa TODOS los pendientes no resueltos
// Retorna conteo por categoría: creados / saltados (sin cadena) / errores / ya_existian
router.post('/consolidacion-revisar/auto-crear', express.json(), function(req, res) {
  const userId = (req.user && req.user.id) || null;
  const idsFiltro = Array.isArray(req.body?.ids) ? req.body.ids.filter(function(x){ return Number.isInteger(x); }) : null;
  try {
    let pendientes;
    if (idsFiltro && idsFiltro.length > 0) {
      const placeholders = idsFiltro.map(function(){ return '?'; }).join(',');
      pendientes = db.prepare(`
        SELECT id, n_remito, cantidad, detalle, tipo_origen, fecha_archivo
        FROM ifco_consolidacion_revisar
        WHERE resuelto_en IS NULL AND tipo_origen = 'despacho' AND id IN (${placeholders})
      `).all(...idsFiltro);
    } else {
      pendientes = db.prepare(`
        SELECT id, n_remito, cantidad, detalle, tipo_origen, fecha_archivo
        FROM ifco_consolidacion_revisar
        WHERE resuelto_en IS NULL AND tipo_origen = 'despacho'
      `).all();
    }

    const result = { total: pendientes.length, creados: 0, sin_cadena: 0, ya_existian: 0, errores: [] };
    const stmtInsertDespacho = db.prepare(`
      INSERT INTO ifco_remitos_super (
        n_remito_ifco, fecha_emision, empresa,
        cantidad_despachada, cantidad_recibida, cantidad_rechazada,
        estado, fecha_sellado, fecha_presentado,
        origen, usuario_id, notas
      ) VALUES (?,?,?,?,?,0,'presentado',?,?,'san_geronimo',?,'Auto-creado desde Pendientes de revisar')
    `);
    const stmtMarcarResuelto = db.prepare(`
      UPDATE ifco_consolidacion_revisar
      SET resuelto_en = datetime('now','localtime'),
          resuelto_por_id = ?,
          resolucion = ?
      WHERE id = ?
    `);

    const tx = db.transaction(function() {
      for (const p of pendientes) {
        // Limpiar prefijo "[CREAR DESPACHO MANUAL]" si está en el detalle
        const detalleLimpio = (p.detalle || '').replace(/^\[CREAR DESPACHO MANUAL\]\s*/i, '');
        const cadena = _matchCadenaIFCO(detalleLimpio);
        if (!cadena) { result.sin_cadena++; continue; }
        if (!p.n_remito || !p.cantidad) { result.errores.push({ id: p.id, error: 'Faltan n_remito o cantidad' }); continue; }
        // ¿Ya existe ese remito en el sistema?
        const ex = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco = ? AND eliminado_en IS NULL").get(p.n_remito);
        if (ex) {
          result.ya_existian++;
          // Igual marcamos el pendiente como resuelto, porque ya tiene su despacho
          stmtMarcarResuelto.run(userId, 'Auto: el remito ya existía en el sistema', p.id);
          continue;
        }
        try {
          // Si el número viene en formato archivo IFCO (con R), convertir al formato sistema (con guión)
          const nRemitoFinal = _archivoANumeroSistema(p.n_remito) || p.n_remito;
          stmtInsertDespacho.run(
            nRemitoFinal,
            p.fecha_archivo || null,
            cadena,
            parseInt(p.cantidad) || 0,
            parseInt(p.cantidad) || 0,
            p.fecha_archivo || null,
            p.fecha_archivo || null,
            userId
          );
          stmtMarcarResuelto.run(userId, 'Auto-creado: ' + cadena, p.id);
          result.creados++;
        } catch(e) {
          result.errores.push({ id: p.id, n_remito: p.n_remito, error: e.message });
        }
      }
    });
    tx();

    console.log('[IFCO][auto-crear]', JSON.stringify(result), 'por usuario_id', userId);
    res.json({ ok: true, ...result });
  } catch(e) {
    console.error('[IFCO][auto-crear]', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /consolidar/auto-crear-inline — Crear despachos directamente sin pasar por Pendientes.
// Usado por el wizard de consolidación: cuando elige "crear_despacho" Y hay cadena reconocida,
// se llama acá en vez de mandarlo a la tabla de Pendientes.
// Body: { items: [{ n_remito, cantidad, detalle, fecha }] }
router.post('/consolidar/auto-crear-inline', express.json(), function(req, res) {
  const userId = (req.user && req.user.id) || null;
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (items.length === 0) return res.json({ ok: true, total: 0, creados: 0, sin_cadena: 0, ya_existian: 0, errores: [] });
  try {
    const result = { total: items.length, creados: 0, sin_cadena: 0, ya_existian: 0, errores: [] };
    const stmtInsert = db.prepare(`
      INSERT INTO ifco_remitos_super (
        n_remito_ifco, fecha_emision, empresa,
        cantidad_despachada, cantidad_recibida, cantidad_rechazada,
        estado, fecha_sellado, fecha_presentado,
        origen, usuario_id, notas
      ) VALUES (?,?,?,?,?,0,'presentado',?,?,'san_geronimo',?,'Auto-creado desde consolidación IFCO')
    `);
    const tx = db.transaction(function() {
      for (const it of items) {
        const cadena = _matchCadenaIFCO(it.detalle);
        if (!cadena) { result.sin_cadena++; continue; }
        if (!it.n_remito || !it.cantidad) { result.errores.push({ n_remito: it.n_remito, error: 'Faltan datos' }); continue; }
        // Convertir formato archivo IFCO (con R) al formato sistema (con guión) si aplica
        const nRemitoFinal = _archivoANumeroSistema(it.n_remito) || it.n_remito;
        const ex = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco = ? AND eliminado_en IS NULL").get(nRemitoFinal);
        if (ex) { result.ya_existian++; continue; }
        try {
          stmtInsert.run(
            nRemitoFinal, it.fecha || null, cadena,
            parseInt(it.cantidad) || 0, parseInt(it.cantidad) || 0,
            it.fecha || null, it.fecha || null, userId
          );
          result.creados++;
        } catch(e) {
          result.errores.push({ n_remito: it.n_remito, error: e.message });
        }
      }
    });
    tx();
    console.log('[IFCO][auto-crear-inline]', JSON.stringify(result), 'por usuario_id', userId);
    res.json({ ok: true, ...result });
  } catch(e) {
    console.error('[IFCO][auto-crear-inline]', e);
    res.status(500).json({ error: e.message });
  }
});

// Body JSON: {
//   despachos: { ids_marcar: [int], fechas_por_id: {id:'YYYY-MM-DD'}, crear: [{n_remito_sistema, fecha, empresa, cantidad}] },
//   ingresos:  { ids_marcar: [int], crear: [{n_remito_sistema, fecha, cantidad, sucursal_ifco, modelo}] },
//   r22:       { ids_marcar: [int], crear: [{n_remito_sistema, fecha, cantidad, proveedor_id?}] }
// }
router.post('/consolidar/aplicar', express.json(), function(req, res) {
  console.log('[IFCO][consolidar/aplicar] inicio');
  const b = req.body || {};
  const desp = b.despachos || {};
  const ing  = b.ingresos  || {};
  const r22  = b.r22       || {};
  const fechasPorId = desp.fechas_por_id || {};

  const result = {
    despachos: { actualizados: 0, creados: 0, errores: [] },
    ingresos:  { actualizados: 0, creados: 0, errores: [] },
    r22:       { actualizados: 0, creados: 0, errores: [] }
  };
  const userId = (req.user && req.user.id) || null;
  const ahora = "datetime('now','localtime')";

  try {
    const tx = db.transaction(function() {
      // ───── DESPACHOS ─────
      for (const id of (desp.ids_marcar || [])) {
        try {
          const r = db.prepare("SELECT * FROM ifco_remitos_super WHERE id = ? AND eliminado_en IS NULL").get(id);
          if (!r) { result.despachos.errores.push({ id, error: 'No encontrado' }); continue; }
          if (r.estado === 'presentado') continue;
          const fechaArchivo = fechasPorId[id] || r.fecha_emision;
          if (r.estado === 'despachado') {
            db.prepare(`UPDATE ifco_remitos_super
              SET estado='presentado',
                  cantidad_recibida=COALESCE(cantidad_recibida,cantidad_despachada),
                  cantidad_rechazada=COALESCE(cantidad_rechazada,0),
                  fecha_sellado=COALESCE(fecha_sellado,?),
                  fecha_presentado=?,
                  actualizado_en=datetime('now','localtime')
              WHERE id=?`).run(fechaArchivo, fechaArchivo, id);
          } else {
            db.prepare(`UPDATE ifco_remitos_super
              SET estado='presentado',fecha_presentado=?,actualizado_en=datetime('now','localtime')
              WHERE id=?`).run(fechaArchivo, id);
          }
          result.despachos.actualizados++;
        } catch(e) { result.despachos.errores.push({ id, error: e.message }); }
      }
      // PÉRDIDAS marcadas como egreso (vienen del lado despachos del archivo IFCO)
      // Se consolidan en ifco_movimientos como cualquier otro movimiento.
      for (const id of (desp.ids_perdidas || [])) {
        try {
          const r = db.prepare("SELECT * FROM ifco_movimientos WHERE id=? AND eliminado_en IS NULL AND tipo='perdida'").get(id);
          if (!r) { result.despachos.errores.push({ id, error: 'Pérdida no encontrada' }); continue; }
          if (r.consolidado_en) continue;
          db.prepare("UPDATE ifco_movimientos SET consolidado_en=datetime('now','localtime') WHERE id=?").run(id);
          result.despachos.actualizados++;
        } catch(e) { result.despachos.errores.push({ id, error: e.message }); }
      }
      for (let i = 0; i < (desp.crear || []).length; i++) {
        const n = desp.crear[i];
        try {
          const cant = Math.abs(parseInt(n.cantidad, 10) || 0);
          if (!cant) { result.despachos.errores.push({ n_remito: n.n_remito_archivo || null, error: 'Sin cantidad' }); continue; }

          // DEVOLUCIÓN. No es un despacho: son cajas que vuelven a IFCO. Se
          // graba como movimiento tipo 'retiro' con cantidad NEGATIVA, que es
          // como se cargan a mano, y queda consolidada de una porque el número
          // salió del propio archivo de IFCO.
          //
          // El criterio se vuelve a evaluar acá sobre el detalle: el navegador
          // no decide que algo se grabe en negativo.
          if (_esDevolucionIfco(n.detalle)) {
            const nRem = String(n.n_remito_archivo || n.n_remito_sistema || '').trim() || null;
            if (nRem) {
              const yaEsta = db.prepare(
                "SELECT id FROM ifco_movimientos WHERE n_remito = ? AND eliminado_en IS NULL").get(nRem);
              if (yaEsta) { result.despachos.errores.push({ n_remito: nRem, error: 'Ya existe' }); continue; }
            }
            db.prepare(`INSERT INTO ifco_movimientos
              (fecha, tipo, cantidad, n_remito, notas, usuario_id, pendiente, consolidado_en)
              VALUES (?, 'retiro', ?, ?, ?, ?, 0, datetime('now','localtime'))`)
              .run(n.fecha || null, -cant, nRem,
                   'Devolución importada del archivo IFCO' + (n.detalle ? ' — ' + String(n.detalle).slice(0, 120) : ''),
                   userId);
            result.despachos.creados++;
            continue;
          }

          // Un despacho necesita el número en formato de remito (NNNNRNNNNNNNN).
          // Decir "faltan datos" no ayudaba a nadie: lo que falta es eso.
          if (!n.n_remito_sistema) {
            result.despachos.errores.push({ n_remito: n.n_remito_archivo || null,
              error: 'El número del archivo no tiene formato de remito (NNNNRNNNNNNNN) y el detalle no dice que sea una devolución' });
            continue;
          }
          const ex = db.prepare("SELECT id FROM ifco_remitos_super WHERE n_remito_ifco=? AND eliminado_en IS NULL").get(n.n_remito_sistema);
          if (ex) { result.despachos.errores.push({ n_remito: n.n_remito_sistema, error: 'Ya existe' }); continue; }
          db.prepare(`INSERT INTO ifco_remitos_super (
            n_remito_ifco, fecha_emision, empresa,
            cantidad_despachada, cantidad_recibida, cantidad_rechazada,
            estado, fecha_sellado, fecha_presentado,
            origen, usuario_id, notas
          ) VALUES (?,?,?,?,?,0,'presentado',?,?, 'san_geronimo', ?, 'Importado del archivo IFCO')`)
            .run(n.n_remito_sistema, n.fecha||null, n.empresa||null,
                 parseInt(n.cantidad)||0, parseInt(n.cantidad)||0,
                 n.fecha||null, n.fecha||null, userId);
          result.despachos.creados++;
        } catch(e) { result.despachos.errores.push({ n_remito: n.n_remito_sistema, error: e.message }); }
      }

      // ───── INGRESOS (retiros) ─────
      for (const id of (ing.ids_marcar || [])) {
        try {
          const r = db.prepare("SELECT * FROM ifco_movimientos WHERE id=? AND eliminado_en IS NULL AND tipo='retiro'").get(id);
          if (!r) { result.ingresos.errores.push({ id, error: 'No encontrado' }); continue; }
          if (r.consolidado_en) continue;
          db.prepare("UPDATE ifco_movimientos SET consolidado_en=datetime('now','localtime') WHERE id=?").run(id);
          result.ingresos.actualizados++;
        } catch(e) { result.ingresos.errores.push({ id, error: e.message }); }
      }
      for (let i = 0; i < (ing.crear || []).length; i++) {
        const n = ing.crear[i];
        try {
          if (!n.n_remito_sistema || !n.cantidad || !n.sucursal_ifco) {
            result.ingresos.errores.push({ idx: i, error: 'Faltan datos (n_remito/cantidad/sucursal)' }); continue;
          }
          const ex = db.prepare("SELECT id FROM ifco_movimientos WHERE n_remito=? AND tipo='retiro' AND eliminado_en IS NULL").get(n.n_remito_sistema);
          if (ex) { result.ingresos.errores.push({ n_remito: n.n_remito_sistema, error: 'Ya existe' }); continue; }
          db.prepare(`INSERT INTO ifco_movimientos
            (tipo, fecha, cantidad, sucursal_ifco, n_remito, modelo, notas, usuario_id, consolidado_en)
            VALUES ('retiro', ?, ?, ?, ?, ?, 'Importado del archivo IFCO', ?, datetime('now','localtime'))`)
            .run(n.fecha||null, parseInt(n.cantidad)||0, n.sucursal_ifco,
                 n.n_remito_sistema, n.modelo || null, userId);
          result.ingresos.creados++;
        } catch(e) { result.ingresos.errores.push({ n_remito: n.n_remito_sistema, error: e.message }); }
      }

      // ───── R22 ─────
      for (const id of (r22.ids_marcar || [])) {
        try {
          const r = db.prepare("SELECT * FROM ifco_recepciones_proveedor WHERE id=? AND eliminado_en IS NULL AND es_r22=1").get(id);
          if (!r) { result.r22.errores.push({ id, error: 'No encontrado' }); continue; }
          if (r.consolidado_en) continue;
          db.prepare("UPDATE ifco_recepciones_proveedor SET consolidado_en=datetime('now','localtime') WHERE id=?").run(id);
          result.r22.actualizados++;
        } catch(e) { result.r22.errores.push({ id, error: e.message }); }
      }
      for (let i = 0; i < (r22.crear || []).length; i++) {
        const n = r22.crear[i];
        try {
          if (!n.n_remito_sistema || !n.cantidad) {
            result.r22.errores.push({ idx: i, error: 'Faltan datos (n_remito/cantidad)' }); continue;
          }
          const ex = db.prepare("SELECT id FROM ifco_recepciones_proveedor WHERE n_remito_proveedor=? AND es_r22=1 AND eliminado_en IS NULL").get(n.n_remito_sistema);
          if (ex) { result.r22.errores.push({ n_remito: n.n_remito_sistema, error: 'Ya existe' }); continue; }
          db.prepare(`INSERT INTO ifco_recepciones_proveedor
            (fecha_recepcion, proveedor_id, cantidad, n_remito_proveedor, notas, usuario_id, es_r22, estado, confirmado_en, confirmado_por_id, consolidado_en)
            VALUES (?, ?, ?, ?, 'Importado del archivo IFCO', ?, 1, 'recibido', datetime('now','localtime'), ?, datetime('now','localtime'))`)
            .run(n.fecha || null, n.proveedor_id || null, parseInt(n.cantidad) || 0,
                 n.n_remito_sistema, userId, userId);
          result.r22.creados++;
        } catch(e) { result.r22.errores.push({ n_remito: n.n_remito_sistema, error: e.message }); }
      }
    });
    tx();
    console.log('[IFCO][consolidar/aplicar] OK', JSON.stringify(result));
    res.json({ ok: true, resultado: result });
  } catch(e) {
    console.error('[IFCO][consolidar/aplicar] EXCEPCION:', e);
    res.status(500).json({ ok: false, error: e.message });
  }
});

// ═════════════════════════════════════════════════════════════════════════
// ADMIN — Importar retiros históricos (one-shot)
// ═════════════════════════════════════════════════════════════════════════
// Recibe un .xlsx con columnas: Fecha Doc | Nº Remito | NOTAS | SUCURSAL | INGRESOS
// Idempotente: si ya existe un retiro con el mismo n_remito, lo saltea.
// Solo admin.
router.post('/admin/importar-retiros-historicos', upload.single('archivo'), async function(req, res) {
  console.log('[IFCO][import-retiros] inicio');
  try {
    if (!req.user || req.user.rol !== 'admin') {
      return res.status(403).json({ error: 'Solo administradores' });
    }
    if (!req.file) return res.status(400).json({ error: 'Falta el archivo' });

    const ExcelJS = await _getExcelJS();
    if (!ExcelJS) return res.status(503).json({ error: 'exceljs no disponible' });

    const filePath = path.join(UPLOAD_DIR, req.file.filename);
    const buf = fs.readFileSync(filePath);
    try { fs.unlinkSync(filePath); } catch(_){}

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws = wb.worksheets[0];
    if (!ws) return res.status(400).json({ error: 'El archivo no tiene hojas' });

    // Helper para extraer valor crudo de celda
    function cellVal(cell) {
      if (!cell) return null;
      let v = cell.value;
      if (v == null) return null;
      if (typeof v === 'object' && v.result !== undefined) v = v.result;
      if (typeof v === 'object' && v.text !== undefined) v = v.text;
      return v;
    }
    // Mapear sucursal mayúsculas → forma canónica
    function mapSucursal(s) {
      if (!s) return null;
      const u = String(s).trim().toUpperCase();
      if (u === 'BUENOS AIRES') return 'Buenos Aires';
      if (u === 'MENDOZA')      return 'Mendoza';
      return null;
    }
    // Extraer modelo del campo NOTAS ("Retiro Mod 6420" → "6420")
    function parseModelo(s) {
      if (!s) return '6420';
      const m = String(s).match(/mod\s*(\d+)/i);
      return m ? m[1] : '6420';
    }
    // Fecha → ISO
    function parseFecha(v) {
      if (v instanceof Date) return v.toISOString().slice(0, 10);
      if (v == null) return null;
      const s = String(v);
      const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
      if (m) {
        const yyyy = m[3].length === 2 ? '20' + m[3] : m[3];
        return yyyy + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
      }
      // Si ya es ISO YYYY-MM-DD
      const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return iso[0];
      return null;
    }

    // Detectar fila de header y arrancar después
    let firstRow = 1;
    const headerCell = cellVal(ws.getRow(1).getCell(1));
    if (headerCell && String(headerCell).toLowerCase().includes('fecha')) firstRow = 2;

    const insertados = [];
    const saltados = [];
    const errores = [];

    const stmt = db.prepare(`
      INSERT INTO ifco_movimientos (
        fecha, tipo, cantidad, modelo, n_remito,
        costo_total, moneda, notas, usuario_id, sucursal_ifco
      ) VALUES (?, 'retiro', ?, ?, ?, 0, 'ARS', ?, ?, ?)
    `);
    const checkStmt = db.prepare("SELECT id FROM ifco_movimientos WHERE tipo='retiro' AND n_remito = ? AND eliminado_en IS NULL LIMIT 1");

    const tx = db.transaction(function() {
      for (let i = firstRow; i <= ws.rowCount; i++) {
        const row = ws.getRow(i);
        const fechaRaw = cellVal(row.getCell(1));
        const nRemito  = cellVal(row.getCell(2));
        const notasRaw = cellVal(row.getCell(3));
        const sucRaw   = cellVal(row.getCell(4));
        const cantRaw  = cellVal(row.getCell(5));

        // Saltear filas vacías
        if (!fechaRaw && !nRemito && !cantRaw) continue;

        const fecha    = parseFecha(fechaRaw);
        const cantidad = parseInt(cantRaw) || 0;
        const sucursal = mapSucursal(sucRaw);
        const modelo   = parseModelo(notasRaw);
        const nRem     = nRemito ? String(nRemito).trim() : null;

        if (!fecha)             { errores.push({ fila: i, error: 'Fecha inválida: '+fechaRaw }); continue; }
        if (cantidad <= 0)      { errores.push({ fila: i, error: 'Cantidad inválida: '+cantRaw }); continue; }
        if (!sucursal)          { errores.push({ fila: i, error: 'Sucursal inválida: '+sucRaw }); continue; }

        // Idempotencia: si ya hay un retiro con ese N° remito, saltar
        if (nRem) {
          const yaExiste = checkStmt.get(nRem);
          if (yaExiste) { saltados.push({ fila: i, n_remito: nRem, motivo: 'Ya existe (id '+yaExiste.id+')' }); continue; }
        }

        try {
          const r = stmt.run(
            fecha, cantidad, modelo, nRem,
            notasRaw ? String(notasRaw) : null,
            req.user.id || null,
            sucursal
          );
          insertados.push({ fila: i, id: r.lastInsertRowid, n_remito: nRem, fecha: fecha, cantidad: cantidad, sucursal: sucursal });
        } catch(e) {
          errores.push({ fila: i, n_remito: nRem, error: e.message });
        }
      }
    });
    tx();

    console.log('[IFCO][import-retiros] OK insertados=', insertados.length, 'saltados=', saltados.length, 'errores=', errores.length);
    res.json({
      ok: true,
      total_filas: ws.rowCount - firstRow + 1,
      insertados:  insertados.length,
      saltados:    saltados.length,
      errores:     errores.length,
      detalle:     { insertados, saltados, errores }
    });
  } catch(e) {
    console.error('[IFCO][import-retiros] EXCEPCION:', e);
    res.status(500).json({ error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// STOCKS REALES (conteo físico) — informativo
// ════════════════════════════════════════════════════════════════════════════

// Helper: último jueves 10am (inclusive si hoy es jueves >=10am).
// Devuelve un Date.
function _ultimoJueves10am() {
  const ahora = new Date();
  const d = new Date(ahora);
  // Día de la semana: 0=domingo,1=lun,...,4=jueves
  let diff = (d.getDay() - 4 + 7) % 7; // días desde el último jueves
  // Si hoy es jueves PERO antes de las 10:00, retroceder 7 días al jueves anterior
  if (diff === 0 && ahora.getHours() < 10) diff = 7;
  d.setDate(d.getDate() - diff);
  d.setHours(10, 0, 0, 0);
  return d;
}

// Faltante de stock declarado manualmente para SG (suma de todos los ajustes vigentes).
function _faltantesSGTotal() {
  try {
    const r = db.prepare("SELECT COALESCE(SUM(delta),0) AS total FROM ifco_faltantes_sg WHERE eliminado_en IS NULL").get();
    return r ? (r.total || 0) : 0;
  } catch(e) {
    console.error('[IFCO][_faltantesSGTotal]:', e.message);
    return 0;
  }
}

// Calcula stock teórico para un depósito.
// Cada query está envuelta para que si falla (columna inexistente, tabla rara, etc.)
// loguee qué query rompió y devuelva 0 en lugar de tirar el endpoint entero.
function _stockTeoricoDeposito(deposito_tipo, proveedor_id) {
  if (deposito_tipo === 'san_geronimo') {
    return _calcStockSG();
  }
  if (deposito_tipo === 'proveedor' && proveedor_id) {
    try {
      return _calcSaldoProveedor(proveedor_id);
    } catch(e) {
      console.error('[IFCO][_stockTeoricoDeposito] Falló _calcSaldoProveedor para', proveedor_id, ':', e.message);
      return 0;
    }
  }
  return 0;
}

// ════════════════════════════════════════════════════════════════════════════
// CÁLCULO UNIFICADO DEL STOCK SG (piso)
// ────────────────────────────────────────────────────────────────────────────
// Fuente única de verdad. Se usa tanto en el KPI "PISO ACTUAL" del /resumen
// como en el "TEÓRICO" del card de Conteo físico, garantizando consistencia.
//
// Componentes (todos los registros excluyen los eliminados):
//   + retiros desde IFCO  (ifco_movimientos tipo='retiro')
//   - pérdidas declaradas (ifco_movimientos tipo='perdida')
//   - despachos a súper, SOLO origen='san_geronimo' (los directos de proveedor
//     no salieron del piso de SG)
//   - envíos a proveedor (cantidad_enviada, estados activos)
//   + recepciones de mercadería confirmadas (cajones con producto que llegan)
//   + rechazos vueltos al SG (cajones rechazados por la cadena que volvieron)
//   - faltantes SG declarados manualmente
// ════════════════════════════════════════════════════════════════════════════
function _calcStockSG() {
  const get = function(label, q) {
    try {
      const r = db.prepare(q).get();
      return r ? (r.total || 0) : 0;
    } catch(e) {
      console.error('[IFCO][_calcStockSG] Falló query "' + label + '":', e.message);
      return 0;
    }
  };
  const retirado            = get('retiros',            "SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='retiro' AND eliminado_en IS NULL AND pendiente=0");
  const perdidas            = get('perdidas',           "SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='perdida' AND eliminado_en IS NULL AND pendiente=0");
  const despachos_sg        = get('despachos_sg',       "SELECT COALESCE(SUM(cantidad_despachada),0) AS total FROM ifco_remitos_super WHERE estado IN ('despachado','sellado','enviado','presentado') AND origen='san_geronimo' AND eliminado_en IS NULL");
  const envios_totales      = get('envios_totales',     "SELECT COALESCE(SUM(cantidad_enviada),0) AS total FROM ifco_envios_proveedor WHERE estado IN ('enviado','parcial','recibido') AND eliminado_en IS NULL AND origen_proveedor_id IS NULL");
  const recepciones_merc    = get('recepciones_merc',   "SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_recepciones_proveedor WHERE eliminado_en IS NULL AND (estado IS NULL OR estado='recibido')");
  const rechazos_vueltos_sg = get('rechazos_sg',        "SELECT COALESCE(SUM(cantidad_rechazada),0) AS total FROM ifco_remitos_super WHERE estado IN ('sellado','enviado','presentado') AND rechazo_destino='san_geronimo' AND eliminado_en IS NULL");

  // NOTA: los faltantes manuales (+ Faltante) ya NO se restan del piso.
  // Antes eran necesarios para "ajustar" el teórico, pero ahora con la consolidación
  // semanal contra IFCO, las diferencias reales surgen de ahí (que es la fuente oficial).
  // Los faltantes manuales históricos siguen en la base pero no afectan el cálculo.

  // NOTA 2: acá NO se suma `cantidad_recibida` de los envíos. Esa columna es el acuse de
  // recibo del PROVEEDOR (cuántos cajones confirmó que le llegaron al galpón), no cajones
  // que volvieron a SG. Sumarla cancelaba el envío contra sí mismo y dejaba el piso de SG
  // contando cajones que están físicamente en el galpón. El retorno real de cajones entra
  // por `recepciones_merc` (ifco_recepciones_proveedor), que es la entidad hecha para eso.

  return retirado
       - perdidas
       - despachos_sg
       - envios_totales
       + recepciones_merc
       + rechazos_vueltos_sg;
}

// Desglose término a término del piso SG. Espeja _calcStockSG() y es la fuente del
// drill-down del KPI "Piso San Gerónimo" y de /diagnostico-stock-sg.
function _desglosePisoSG() {
  const get = function(q) {
    try { const r = db.prepare(q).get(); return r ? (r.total || 0) : 0; } catch(e) { return 0; }
  };
  const componentes = [
    { signo: '+', label: 'Retiros confirmados',       valor: get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='retiro' AND eliminado_en IS NULL AND pendiente=0"),
      ayuda: 'Cajones que IFCO entregó (autorizaciones completadas). Solo cuenta los pendiente=0.' },
    { signo: '-', label: 'Pérdidas',                  valor: get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_movimientos WHERE tipo='perdida' AND eliminado_en IS NULL AND pendiente=0"),
      ayuda: 'Cajones rotos, perdidos, devueltos a IFCO.' },
    { signo: '-', label: 'Despachos a cadenas desde SG', valor: get("SELECT COALESCE(SUM(cantidad_despachada),0) AS total FROM ifco_remitos_super WHERE estado IN ('despachado','sellado','enviado','presentado') AND origen='san_geronimo' AND eliminado_en IS NULL"),
      ayuda: 'Cajones que salieron de SG con destino cadena (despachados o sellados o presentados).' },
    { signo: '-', label: 'Envíos a galpones de proveedores', valor: get("SELECT COALESCE(SUM(cantidad_enviada),0) AS total FROM ifco_envios_proveedor WHERE estado IN ('enviado','parcial','recibido') AND eliminado_en IS NULL AND origen_proveedor_id IS NULL"),
      ayuda: 'Cajones que SG envió a un galpón de proveedor (no incluye traspasos entre galpones).' },
    { signo: '+', label: 'Recepciones de mercadería',  valor: get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_recepciones_proveedor WHERE eliminado_en IS NULL AND (estado IS NULL OR estado='recibido')"),
      ayuda: 'Cajones con mercadería que el proveedor envió a SG.' },
    { signo: '+', label: 'Rechazos vueltos a SG',     valor: get("SELECT COALESCE(SUM(cantidad_rechazada),0) AS total FROM ifco_remitos_super WHERE estado IN ('sellado','enviado','presentado') AND rechazo_destino='san_geronimo' AND eliminado_en IS NULL"),
      ayuda: 'Cajones que la cadena rechazó y volvieron a SG (no a proveedor).' }
  ];
  let total = 0;
  componentes.forEach(function(c){ total += (c.signo === '+' ? c.valor : -c.valor); });
  return { total: total, componentes: componentes };
}

// GET /diagnostico-stock-sg — desglose detallado del cálculo del piso SG
// para diagnosticar diferencias o stocks negativos
router.get('/diagnostico-stock-sg', function(req, res) {
  try {
    res.json(_desglosePisoSG());
  } catch(e) {
    console.error('[IFCO][diagnostico-stock-sg]', e);
    res.status(500).json({ error: e.message });
  }
});

// Desglose del total en galpones. Los componentes son la versión agregada de los cuatro
// términos de _calcSaldoProveedor(), acotados a los proveedores que existen para que el
// total del desglose coincida exactamente con la suma que muestra el KPI.
function _desgloseProveedores() {
  const get = function(q) {
    try { const r = db.prepare(q).get(); return r ? (r.total || 0) : 0; } catch(e) { return 0; }
  };
  const componentes = [
    { signo: '+', label: 'A cargo de los galpones', valor: get("SELECT COALESCE(SUM(COALESCE(cantidad_recibida, cantidad_enviada)),0) AS total FROM ifco_envios_proveedor WHERE estado IN ('enviado','parcial','recibido') AND eliminado_en IS NULL AND proveedor_id IN (SELECT id FROM proveedores)"),
      ayuda: 'Todo lo que SG mandó a un galpón (más los traspasos que recibió de otro). En recepción parcial cuenta solo lo que el galpón confirmó: la diferencia queda pendiente de revisión.' },
    { signo: '-', label: 'Devuelto con mercadería', valor: get("SELECT COALESCE(SUM(cantidad),0) AS total FROM ifco_recepciones_proveedor WHERE eliminado_en IS NULL AND (es_r22 IS NULL OR es_r22 = 0) AND (estado IS NULL OR estado='recibido') AND proveedor_id IN (SELECT id FROM proveedores)"),
      ayuda: 'Cajones que volvieron a SG con producto. No incluye las altas R22 (cajones nuevos que el galpón le compró a IFCO), que no bajan su saldo.' },
    { signo: '-', label: 'Despachado directo a cadenas', valor: get("SELECT COALESCE(SUM(COALESCE(cantidad_recibida, cantidad_despachada) + CASE WHEN rechazo_destino='san_geronimo' THEN COALESCE(cantidad_rechazada,0) ELSE 0 END),0) AS total FROM ifco_remitos_super WHERE origen='proveedor_directo' AND estado IN ('despachado','sellado','enviado','presentado') AND eliminado_en IS NULL AND proveedor_origen_id IN (SELECT id FROM proveedores)"),
      ayuda: 'Cajones que salieron del galpón directo a una cadena. Descuentan desde que se despachan, esté sellado el remito o no: el galpón ya no los tiene. Mientras el remito no vuelva sellado, los vas a encontrar en "En tránsito a súper".' },
    { signo: '-', label: 'Traspasado a otro galpón', valor: get("SELECT COALESCE(SUM(cantidad_enviada),0) AS total FROM ifco_envios_proveedor WHERE origen_proveedor_id IS NOT NULL AND eliminado_en IS NULL AND estado IN ('enviado','parcial','recibido') AND origen_proveedor_id IN (SELECT id FROM proveedores)"),
      ayuda: 'Cajones que un galpón le pasó a otro. Salen del origen y entran al destino, así que en el total se compensan.' }
  ];
  let total = 0;
  componentes.forEach(function(c){ total += (c.signo === '+' ? c.valor : -c.valor); });

  const items = db.prepare("SELECT id, nombre FROM proveedores ORDER BY nombre").all()
    .map(function(p){ return { id: p.id, label: p.nombre, valor: _calcSaldoProveedor(p.id) }; })
    .filter(function(x){ return x.valor !== 0; })
    .sort(function(a,b){ return b.valor - a.valor; });

  return { total: total, componentes: componentes, items: items, items_titulo: 'Galpón por galpón' };
}

// Desglose de los cajones en tránsito a las cadenas: remitos despachados que la cadena
// todavía no selló. Van los DOS orígenes —los que salieron del piso de SG y los que salieron
// directo de un galpón—, porque desde el 26/8/2026 el saldo del galpón descuenta el directo
// al despacharlo. Si acá sólo entraran los de SG, esos cajones no estarían en ningún bucket
// y el total a rendir a IFCO se achicaría por falta de un papel.
function _desgloseTransito() {
  const items = db.prepare(`
    SELECT r.id, r.n_remito_ifco, r.fecha_emision, r.empresa, r.sucursal,
           r.cantidad_despachada, r.origen, pori.nombre AS galpon,
           CAST(julianday('now','localtime') - julianday(r.fecha_emision) AS INTEGER) AS dias
    FROM ifco_remitos_super r
    LEFT JOIN proveedores pori ON pori.id = r.proveedor_origen_id
    WHERE r.estado = 'despachado' AND r.eliminado_en IS NULL
    ORDER BY r.fecha_emision ASC
  `).all();
  const suma = function(arr){ return arr.reduce(function(a, r){ return a + (r.cantidad_despachada || 0); }, 0); };
  const esSG = function(r){ return r.origen !== 'proveedor_directo'; };
  const totalSG  = suma(items.filter(esSG));
  const totalDir = suma(items.filter(function(r){ return !esSG(r); }));
  return {
    total: totalSG + totalDir,
    componentes: [
      { signo: '+', label: 'Despachados desde SG sin sellar', valor: totalSG,
        ayuda: 'Remitos emitidos desde el piso de San Gerónimo que la cadena todavía no selló. Ya salieron del piso pero siguen siendo nuestros hasta que se presenten a IFCO.' },
      { signo: '+', label: 'Directos de galpón sin sellar', valor: totalDir,
        ayuda: 'Remitos que salieron directo de un galpón a la cadena y todavía no volvieron sellados. Ya no están en el galpón —su saldo los descontó al despacharlos— y todavía no se pueden presentar a IFCO, así que esperan acá.' }
    ],
    items: items.map(function(r){
      return {
        id: r.id,
        label: (r.n_remito_ifco || '—') + ' → ' + (r.empresa || '?') + (r.sucursal ? ' (' + r.sucursal + ')' : ''),
        sub: r.dias + ' días sin sellar · ' + (esSG(r) ? 'desde SG' : 'directo de ' + (r.galpon || 'galpón')),
        valor: r.cantidad_despachada || 0
      };
    }),
    items_titulo: 'Remito por remito'
  };
}

// GET /kpi-detalle/:kpi — de dónde sale cada KPI del Resumen (drill-down de la tarjeta).
// Devuelve siempre { total, componentes:[{signo,label,valor,ayuda}], items:[] }.
router.get('/kpi-detalle/:kpi', function(req, res) {
  try {
    const kpi = String(req.params.kpi || '');
    let data;
    if      (kpi === 'piso')         data = _desglosePisoSG();
    else if (kpi === 'proveedores')  data = _desgloseProveedores();
    else if (kpi === 'transito')     data = _desgloseTransito();
    else return res.status(400).json({ error: 'KPI desconocido: ' + kpi });
    res.json(Object.assign({ kpi: kpi }, data));
  } catch(e) {
    console.error('[IFCO][kpi-detalle]', e);
    res.status(500).json({ error: e.message });
  }
});

// ════════════════════════════════════════════════════════════════════════════
// FALTANTES DE STOCK SG (declaraciones manuales para corregir el teórico)
// Cada fila es un ajuste con delta. delta>0 declara que falta stock; delta<0
// reduce el faltante (cajones encontrados o resolución parcial).
// ════════════════════════════════════════════════════════════════════════════

// GET /faltantes-sg — historial completo + total vigente
router.get('/faltantes-sg', function(req, res) {
  try {
    const items = db.prepare(`
      SELECT f.id, f.fecha, f.delta, f.motivo, f.usuario_id, f.creado_en,
             u.nombre AS usuario_nombre
      FROM ifco_faltantes_sg f
      LEFT JOIN usuarios u ON u.id = f.usuario_id
      WHERE f.eliminado_en IS NULL
      ORDER BY f.fecha DESC, f.id DESC
    `).all();
    const total = items.reduce(function(a, r){ return a + (r.delta || 0); }, 0);
    res.json({ total: total, items: items });
  } catch(e) {
    console.error('[IFCO][faltantes-sg GET]:', e);
    res.status(500).json({ error: e.message });
  }
});

// POST /faltantes-sg — agrega un ajuste (delta puede ser positivo o negativo)
router.post('/faltantes-sg', express.json(), function(req, res) {
  try {
    const d = req.body || {};
    const delta = parseInt(d.delta);
    if (isNaN(delta) || delta === 0) return res.status(400).json({ error: 'delta debe ser un número distinto de cero' });
    const fecha = d.fecha || hoyLocal();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ error: 'fecha inválida (YYYY-MM-DD)' });
    const motivo = d.motivo ? String(d.motivo).trim().slice(0, 500) : null;
    const r = db.prepare(`
      INSERT INTO ifco_faltantes_sg (fecha, delta, motivo, usuario_id)
      VALUES (?, ?, ?, ?)
    `).run(fecha, delta, motivo, (req.user && req.user.id) || null);
    res.json({ id: r.lastInsertRowid });
  } catch(e) {
    console.error('[IFCO][faltantes-sg POST]:', e);
    res.status(500).json({ error: e.message });
  }
});

// DELETE /faltantes-sg/:id — soft delete
router.delete('/faltantes-sg/:id', function(req, res) {
  try {
    const id = parseInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'id inválido' });
    const r = db.prepare(`
      UPDATE ifco_faltantes_sg
         SET eliminado_en = datetime('now','localtime'),
             eliminado_por_id = ?
       WHERE id = ? AND eliminado_en IS NULL
    `).run((req.user && req.user.id) || null, id);
    res.json({ ok: true, changes: r.changes });
  } catch(e) {
    console.error('[IFCO][faltantes-sg DELETE]:', e);
    res.status(500).json({ error: e.message });
  }
});

// GET /stocks-reales — lista resumen de cada depósito con su último conteo + diferencia + alerta
router.get('/stocks-reales', function(req, res) {
  const corte = fechaHoraLocal(_ultimoJueves10am());
  // SG
  const sgUlt = db.prepare(`
    SELECT s.*, u.nombre AS usuario_nombre FROM ifco_stocks_reales s
    LEFT JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.deposito_tipo='san_geronimo'
    ORDER BY s.fecha DESC, s.id DESC LIMIT 1
  `).get();
  const sgTeo = _stockTeoricoDeposito('san_geronimo');
  const sgFalta = !sgUlt || (sgUlt.creado_en < corte);
  const items = [{
    deposito_tipo: 'san_geronimo',
    proveedor_id: null,
    nombre: 'San Gerónimo',
    teorico: sgTeo,
    real: sgUlt ? sgUlt.cantidad : null,
    diferencia: sgUlt ? sgUlt.cantidad - sgTeo : null,
    ultimo_conteo: sgUlt || null,
    falta_cargar: sgFalta
  }];
  // Proveedores
  const provs = db.prepare("SELECT id, nombre FROM proveedores ORDER BY nombre").all();
  for (const p of provs) {
    const ult = db.prepare(`
      SELECT s.*, u.nombre AS usuario_nombre FROM ifco_stocks_reales s
      LEFT JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.deposito_tipo='proveedor' AND s.proveedor_id=?
      ORDER BY s.fecha DESC, s.id DESC LIMIT 1
    `).get(p.id);
    const teo = _stockTeoricoDeposito('proveedor', p.id);
    items.push({
      deposito_tipo: 'proveedor',
      proveedor_id: p.id,
      nombre: p.nombre,
      teorico: teo,
      real: ult ? ult.cantidad : null,
      diferencia: ult ? ult.cantidad - teo : null,
      ultimo_conteo: ult || null,
      falta_cargar: !ult || (ult.creado_en < corte)
    });
  }
  res.json({
    corte_jueves: corte,
    es_post_jueves_10am: new Date() >= _ultimoJueves10am(),
    faltante_sg_total: _faltantesSGTotal(),
    items: items
  });
});

// GET /stocks-reales/historico — historial completo de conteos de un depósito
router.get('/stocks-reales/historico', function(req, res) {
  const tipo = req.query.deposito_tipo;
  const provId = req.query.proveedor_id ? parseInt(req.query.proveedor_id) : null;
  let q = "SELECT s.*, u.nombre AS usuario_nombre FROM ifco_stocks_reales s LEFT JOIN usuarios u ON u.id = s.usuario_id WHERE deposito_tipo = ?";
  const p = [tipo];
  if (tipo === 'proveedor') { q += " AND proveedor_id = ?"; p.push(provId); }
  q += " ORDER BY fecha DESC, id DESC LIMIT 100";
  res.json(db.prepare(q).all(...p));
});

// POST /stocks-reales — cargar nuevo conteo
router.post('/stocks-reales', express.json(), function(req, res) {
  try {
    const d = req.body || {};
    if (!d.deposito_tipo || ['san_geronimo','proveedor'].indexOf(d.deposito_tipo) < 0) return res.status(400).json({ error: 'deposito_tipo inválido' });
    if (d.deposito_tipo === 'proveedor' && !d.proveedor_id) return res.status(400).json({ error: 'Falta proveedor_id' });
    const cant = parseInt(d.cantidad);
    if (isNaN(cant) || cant < 0) return res.status(400).json({ error: 'Cantidad inválida' });
    const fecha = d.fecha || hoyLocal();
    const r = db.prepare(`
      INSERT INTO ifco_stocks_reales (deposito_tipo, proveedor_id, cantidad, fecha, notas, usuario_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(d.deposito_tipo,
           d.deposito_tipo === 'proveedor' ? parseInt(d.proveedor_id) : null,
           cant, fecha, d.notas || null,
           (req.user && req.user.id) || null);
    res.json({ id: r.lastInsertRowid });
  } catch(e) {
    console.error('[IFCO][stocks-reales POST] EXCEPCION:', e);
    res.status(500).json({ error: e.message });
  }
});

// GET /stocks-reales/alerta-mobile — para el banner del mobile (devuelve si AL USUARIO le falta cargar)
router.get('/stocks-reales/alerta-mobile', function(req, res) {
  const u = req.user;
  if (!u || u.deposito_tipo !== 'proveedor' || !u.deposito_proveedor_id) {
    return res.json({ falta_cargar: false });
  }
  const corte = fechaHoraLocal(_ultimoJueves10am());
  const ult = db.prepare(`
    SELECT id, creado_en FROM ifco_stocks_reales
    WHERE deposito_tipo='proveedor' AND proveedor_id=?
    ORDER BY fecha DESC, id DESC LIMIT 1
  `).get(u.deposito_proveedor_id);
  const falta = (!ult || ult.creado_en < corte) && (new Date() >= _ultimoJueves10am());
  res.json({
    falta_cargar: falta,
    ultimo_conteo: ult || null,
    corte_jueves: corte
  });
});

// ── Hard delete (borrado físico irreversible) — SOLO admin, SOLO desde Papelera ──
// Exige que la fila ya esté en papelera (eliminado_en NOT NULL). Audita en
// ifco_hard_delete_log (quién/cuándo/snapshot) ANTES de borrar físicamente.
router.post('/papelera/eliminar-definitivo', express.json(), function(req, res) {
  if (!req.user || req.user.rol !== 'admin') {
    return res.status(403).json({ error: 'Solo un administrador puede eliminar definitivamente' });
  }
  const d = req.body || {};
  const MAP = {
    'remitos':                { tabla: 'ifco_remitos_super',         ref: 'n_remito_ifco',      entidad: 'remito' },
    'envios':                 { tabla: 'ifco_envios_proveedor',      ref: 'n_remito_interno',   entidad: 'envio' },
    'movimientos':            { tabla: 'ifco_movimientos',           ref: 'n_remito',           entidad: 'movimiento' },
    'recepciones-proveedor':  { tabla: 'ifco_recepciones_proveedor', ref: 'n_remito_proveedor', entidad: 'recepcion' }
  };
  const cfg = MAP[d.kind];
  const id = parseInt(d.id);
  if (!cfg || !Number.isInteger(id)) return res.status(400).json({ error: 'kind o id inválido' });
  const row = db.prepare('SELECT * FROM ' + cfg.tabla + ' WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'No encontrado (¿ya fue eliminado?)' });
  if (!row.eliminado_en) {
    return res.status(400).json({ error: 'Solo se puede eliminar definitivamente desde la Papelera. Mandalo primero a la papelera.' });
  }
  try {
    const tx = db.transaction(function () {
      db.prepare(`INSERT INTO ifco_hard_delete_log
                    (entidad, ref_id, referencia, snapshot, hard_deleted_por_id, hard_deleted_por_nombre)
                  VALUES (?, ?, ?, ?, ?, ?)`)
        .run(cfg.entidad, id, row[cfg.ref] || null, JSON.stringify(row),
             (req.user && req.user.id) || null, (req.user && req.user.nombre) || null);
      db.prepare('DELETE FROM ' + cfg.tabla + ' WHERE id = ?').run(id);
    });
    tx();
    res.json({ ok: true });
  } catch(e) {
    console.error('[IFCO][hard-delete]', e);
    res.status(500).json({ error: e.message });
  }
});

export default router;
