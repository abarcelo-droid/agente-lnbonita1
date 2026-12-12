// src/servicios/sg_precios_h_consignacion.js
// ══ HERRAMIENTA · CONSIGNACIÓN SIN LIQUIDAR, POR ANTIGÜEDAD (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: 'consignacion',
  titulo: 'Consignación sin liquidar, por antigüedad',
  corto: 'Consignación pendiente',
  grupo: 'cartera',
  orden: 22,
  pendiente: true,
  origen: 'El «aging» de cuentas a cobrar que usa cualquier área de créditos y cobranzas (los tramos de 0 a 30, 31 a 60 y más de 60 días), aplicado a la mercadería que salió en consignación y todavía no tiene precio.',
  pregunta: '¿Cuánta mercadería en consignación sigue sin liquidar, de quién, y hace cuánto?',
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
