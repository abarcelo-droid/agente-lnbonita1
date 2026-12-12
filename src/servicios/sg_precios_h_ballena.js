// src/servicios/sg_precios_h_ballena.js
// ══ HERRAMIENTA · CURVA BALLENA DE LA PLATA DE MÁS Y DE MENOS (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "ballena",
  titulo: "Curva ballena de la plata de más y de menos",
  corto: "Curva ballena",
  grupo: "cartera",
  orden: 13,
  pendiente: true,
  origen: "La «curva ballena» de Robert S. Kaplan (Harvard Business School) para la rentabilidad por cliente, aplicada a la plata de más y de menos contra el precio de los demás.",
  pregunta: "¿Cuánto nos dejan de más los que pagan bien y cuánto se va con los que pagan menos?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
