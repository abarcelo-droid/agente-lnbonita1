// src/servicios/sg_mcba.js
// ══ PRECIOS DEL MERCADO CENTRAL DE BUENOS AIRES (V1165) ═════════════════════════════
//
// EN CONSTRUCCIÓN: la interfaz está fijada (la usa la ruta del análisis); el lector de los
// ZIP mensuales y la tabla se completan en este mismo PR.

export function crearTablasMcba(/* db */) {}
export function estadoMcba(/* db */) { return { dias: 0, desde: null, hasta: null, especies: 0, importaciones: [] }; }
export async function importarMcba(/* db, { desde, hasta, fetchImpl, log } */) { return { error: 'Todavía no está' }; }
export function leerMcba(/* db, { desde, hasta, especies } */) { return []; }
