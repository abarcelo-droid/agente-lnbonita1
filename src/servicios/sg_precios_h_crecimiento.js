// src/servicios/sg_precios_h_crecimiento.js
// ══ HERRAMIENTA · CRECIMIENTO × VOLUMEN (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "crecimiento",
  titulo: "Crecimiento × volumen",
  corto: "Crecimiento",
  grupo: "cartera",
  orden: 16,
  pendiente: true,
  origen: "Matriz crecimiento-participación (al estilo de la matriz BCG) aplicada a clientes, con el crecimiento medido contra el total para sacar la estacionalidad.",
  pregunta: "¿Qué clientes están ganando peso y cuáles lo están perdiendo, comparado con el total?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
