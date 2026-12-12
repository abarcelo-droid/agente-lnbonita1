// src/servicios/sg_precios_h_costo.js
// ══ HERRAMIENTA · COSTO DE SERVIR × PRECIO (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "costo",
  titulo: "Costo de servir × precio",
  corto: "Costo de servir",
  grupo: "cartera",
  orden: 15,
  pendiente: true,
  origen: "Matriz de Shapiro, Rangan, Moriarty y Ross, «Manage Customers for Profits (Not Just Sales)», Harvard Business Review, 1987.",
  pregunta: "¿Quién paga bien y además es barato de atender, y quién paga poco y encima cuesta?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
