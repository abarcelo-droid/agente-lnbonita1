// src/servicios/sg_precios_h_mcba.js
// ══ HERRAMIENTA · CONTRA EL MERCADO CENTRAL (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "mcba",
  titulo: "Contra el Mercado Central",
  corto: "Mercado Central",
  grupo: "mercado",
  orden: 15,
  pendiente: true,
  origen: "Comparación contra un precio de mercado externo (market benchmark): los precios mayoristas diarios que publica el Mercado Central de Buenos Aires, por kilo.",
  pregunta: "¿Cada cliente paga más o menos que el precio del Mercado Central de Buenos Aires para la misma fruta la misma semana?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
