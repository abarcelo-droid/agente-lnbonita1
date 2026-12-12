// src/servicios/sg_precios_h_rfm.js
// ══ HERRAMIENTA · RFM: RECENCIA, FRECUENCIA Y MONTO (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "rfm",
  titulo: "RFM: recencia, frecuencia y monto",
  corto: "RFM",
  grupo: "cartera",
  orden: 14,
  pendiente: true,
  origen: "Segmentación RFM (recencia, frecuencia y monto), el clásico del marketing directo (Hughes, 1994), usado en las auditorías de cartera.",
  pregunta: "¿Quién compra seguido y mucho, quién se está enfriando y quién dejó de comprar?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
