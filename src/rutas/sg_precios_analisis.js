// src/rutas/sg_precios_analisis.js
// ══ COMPARADOR DE PRECIOS · ANÁLISIS DE CLIENTES (V1165) ═════════════════════════════
//
// Pablo, 12/12/2026: «Necesito que me des opciones para comparar de manera valedera
// clientes con otros... producto por producto... subilas todas, las quiero usar y después
// voy a decirte con cuál me quedo».
//
// Esta ruta es un CABLE: todo lo que decide está en servicios/sg_precios_consultas.js, que
// se prueba contra una base en memoria. Las cuentas, en sg_precios_analisis.js y en una
// herramienta por archivo (sg_precios_h_*.js).
//
// Cuelga de /api/sg/precios, así que el nivel lo decide exigirNivel con la MISMA dirección
// del comparador (ensure_api_prefijos.js: 'sg-precios'): mirar es 'ver'; guardar los kilos,
// las condiciones de los clientes o traer los precios del Mercado Central pide 'operar'.
import express from 'express';
import db from '../servicios/db.js';
import {
  crearTablasAnalisis, atenderCatalogo, atenderAnalisis, atenderKg, atenderGuardarKg,
  atenderCondiciones, atenderGuardarCondiciones, atenderMcbaEstado, atenderMcbaImportar,
} from '../servicios/sg_precios_consultas.js';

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

crearTablasAnalisis(db);

function mandar(res, fn) {
  try {
    const r = fn();
    res.status(r.status).json(r.body);
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
}

router.get('/herramientas', requireAuth, (req, res) => mandar(res, () => atenderCatalogo()));
router.get('/', requireAuth, (req, res) => mandar(res, () => atenderAnalisis(db, req.query || {}, req.user)));
router.get('/kg', requireAuth, (req, res) => mandar(res, () => atenderKg(db, req.query || {})));
router.put('/kg', requireAuth, (req, res) => mandar(res, () => atenderGuardarKg(db, req.body || {}, req.user)));
router.get('/condiciones', requireAuth, (req, res) => mandar(res, () => atenderCondiciones(db)));
router.put('/condiciones', requireAuth, (req, res) => mandar(res, () => atenderGuardarCondiciones(db, req.body || {}, req.user)));
router.get('/mcba', requireAuth, (req, res) => mandar(res, () => atenderMcbaEstado(db)));
router.post('/mcba/importar', requireAuth, async (req, res) => {
  try {
    const r = await atenderMcbaImportar(db, req.body || {}, { log: (m) => console.log('[MCBA] ' + m) });
    res.status(r.status).json(r.body);
  } catch (e) { res.status(500).json({ ok: false, error: e.message }); }
});

export default router;
