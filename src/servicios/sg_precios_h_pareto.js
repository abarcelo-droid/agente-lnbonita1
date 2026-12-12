// src/servicios/sg_precios_h_pareto.js
// ══ HERRAMIENTA · PARETO Y CLASIFICACIÓN ABC (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: "pareto",
  titulo: "Pareto y clasificación ABC",
  corto: "Pareto ABC",
  grupo: "cartera",
  orden: 16,
  pendiente: true,
  origen: "Principio de Pareto (80/20) y clasificación ABC de clientes, con el índice de concentración de Herfindahl-Hirschman.",
  pregunta: "¿Cuántos clientes hacen el 80% del volumen y de la plata, y cuánto depende el negocio de pocos?",
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
