// src/servicios/sg_precios_h_bolsillo.js
// ══ HERRAMIENTA · PRECIO DE BOLSILLO (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "bolsillo",
  titulo: "Precio de bolsillo",
  corto: "Precio de bolsillo",
  grupo: "precio",
  orden: 10,
  pendiente: true,
  origen: "La cascada del precio de bolsillo (pocket price waterfall) de McKinsey, «The Price Advantage» (Marn, Roegner y Zawada).",
  pregunta: "Descontando comisión, flete, días de cobro, bonificaciones y mermas, ¿cuánto nos queda de verdad de cada cliente?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
