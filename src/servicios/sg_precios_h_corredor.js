// src/servicios/sg_precios_h_corredor.js
// ══ HERRAMIENTA · CORREDOR DE PRECIOS: PISO, OBJETIVO Y TECHO (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: 'corredor',
  titulo: 'Corredor de precios: piso, objetivo y techo',
  corto: 'Corredor de precios',
  grupo: 'mesa',
  orden: 10,
  pendiente: true,
  origen: 'Las «price corridors» o guías de precio por segmento de Pricefx, PROS y Zilliant, y la banda de precios de McKinsey: lo que pagaron los demás por lo mismo marca un piso, un objetivo y un techo.',
  pregunta: 'Para cada producto y semana, ¿qué precio es bajo, cuál es el normal y cuál es bueno, según lo que pagaron los demás? ¿Quién quedó debajo del piso?',
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
