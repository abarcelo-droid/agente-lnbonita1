// src/servicios/sg_precios_h_operacion.js
// ══ HERRAMIENTA · PRECIO SEGÚN EL TAMAÑO DEL PEDIDO (V1165) ══
//
// EN CONSTRUCCIÓN: este archivo es el lugar de la herramienta. Mientras diga «pendiente», el
// panel la muestra en la lista con el cartel de que todavía no está.

import { sinDatos } from './sg_precios_analisis.js';

export default {
  id: 'operacion',
  titulo: 'Precio según el tamaño del pedido',
  corto: 'Tamaño del pedido',
  grupo: 'mesa',
  orden: 13,
  pendiente: true,
  origen: 'El «deal scatter» o regresión de mercado de los equipos de pricing B2B: cada operación es un punto, precio contra tamaño, con la curva de lo esperable.',
  pregunta: 'Dentro de un mismo producto, ¿los pedidos grandes se pagan más barato, como corresponde? ¿Qué pedidos quedan muy por debajo de lo esperable para su tamaño?',
  comoSeLee: [],
  usa: [],
  controles: [],
  analizar() { return {}; },
  dibujar() { return sinDatos('Todavía no está', 'Esta herramienta está en construcción.'); },
};
