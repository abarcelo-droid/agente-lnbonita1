// src/servicios/sg_precios_h_evolucion.js
// ══ HERRAMIENTA · EVOLUCIÓN DEL PRECIO COMPARABLE (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "evolucion",
  titulo: "Evolución del precio comparable",
  corto: "Evolución semanal",
  grupo: "precio",
  orden: 9,
  pendiente: true,
  origen: "Seguimiento de la realización de precio en el tiempo (price realization tracking), como en los tableros de pricing de Simon-Kucher y Vendavo.",
  pregunta: "¿El precio comparable de cada cliente mejora o empeora semana a semana?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
