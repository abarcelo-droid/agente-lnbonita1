// src/servicios/sg_precios_h_cpd.js
// ══ HERRAMIENTA · ÍNDICE POR REGRESIÓN, PARA CUANDO CASI NADIE COINCIDE (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: 'cpd',
  titulo: 'Índice por regresión, para cuando casi nadie coincide',
  corto: 'Índice por regresión',
  grupo: 'precio',
  orden: 5,
  pendiente: true,
  origen: 'El método «Country-Product-Dummy» (Summers, 1973) con que el Banco Mundial compara precios entre países: un modelo que separa al cliente del producto y del momento usando toda la información a la vez.',
  pregunta: 'Si los clientes casi nunca llevan lo mismo la misma semana, ¿cuál es el nivel de precio de cada uno, controlando producto y momento?',
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
