// src/servicios/sg_precios_h_banda.js
// ══ HERRAMIENTA · BANDA DE PRECIOS (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "banda",
  titulo: "Banda de precios",
  corto: "Banda de precios",
  grupo: "precio",
  orden: 8,
  pendiente: true,
  origen: "La «banda de precio de bolsillo» (pocket price band) de McKinsey, «The Price Advantage»: el ancho de la banda es la plata que se pierde por no tener una política de precios.",
  pregunta: "¿Qué tan desparramados están los precios del mismo producto en la misma semana, y quién vende por debajo del piso?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
