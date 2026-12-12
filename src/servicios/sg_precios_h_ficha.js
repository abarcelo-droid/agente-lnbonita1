// src/servicios/sg_precios_h_ficha.js
// ══ HERRAMIENTA · FICHA DEL CLIENTE (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "ficha",
  titulo: "Ficha del cliente",
  corto: "Ficha del cliente",
  grupo: "oculta",
  orden: 99,
  pendiente: true,
  origen: "El índice comparable abierto por producto: la canasta del cliente, celda por celda.",
  pregunta: "¿Cómo paga este cliente, producto por producto, contra los demás?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
