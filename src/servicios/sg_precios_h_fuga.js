// src/servicios/sg_precios_h_fuga.js
// ══ HERRAMIENTA · PLATA QUE QUEDÓ EN LA MESA (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: 'fuga',
  titulo: 'Plata que quedó en la mesa',
  corto: 'Plata en la mesa',
  grupo: 'mesa',
  orden: 12,
  pendiente: true,
  origen: 'La «price realization» y la «price leakage» de las consultoras de pricing (Simon-Kucher, McKinsey): cuánto del precio de referencia se logró, y cuánto se dejó ir.',
  pregunta: '¿Qué parte del precio de referencia logramos con cada cliente, cuánta plata quedó en la mesa y cuánta se puede recuperar?',
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
