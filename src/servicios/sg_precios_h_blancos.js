// src/servicios/sg_precios_h_blancos.js
// ══ HERRAMIENTA · ESPACIOS EN BLANCO (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "blancos",
  titulo: "Espacios en blanco",
  corto: "Espacios en blanco",
  grupo: "cartera",
  orden: 17,
  pendiente: true,
  origen: "Análisis de espacios en blanco (whitespace analysis) para venta cruzada, de las consultoras de gestión comercial.",
  pregunta: "¿Qué productos no le estamos vendiendo a cada cliente que sí les vendemos a clientes parecidos?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
