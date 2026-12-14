// ══ EL «¿CÓMO SE USA?» DE CADA HERRAMIENTA DEL ANÁLISIS DE CLIENTES (V1165) ══════════
//
// Cada herramienta del comparador tiene en el manual su sección con lo que el operador necesita
// para leerla. CADA FRASE de esas secciones está clavada contra el código por un test del archivo
// de la herramienta (el nombre va al lado). Este archivo verifica la otra mitad de la cadena: que la
// frase siga escrita igual en el manual, en la sección de SU herramienta, y que el test que la
// prueba siga existiendo. Si alguien cambia el texto, o borra el test, se pone rojo.
//
// La tabla de abajo la arma AN/manual/armar.mjs a partir de lo que devolvió cada herramienta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');
const CAT = await import(pathToFileURL(path.join(RAIZ, 'src/servicios/sg_precios_herramientas.js')).href);

const i0 = PANEL.indexOf("SG_MANUAL.precios = { titulo: 'Comparador de precios'");
assert.ok(i0 > 0, 'no está el manual del comparador');
const MANUAL = PANEL.slice(i0, PANEL.indexOf('\r\n};', i0));
const escH = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const enFuente = (s) => escH(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
// La sección de una herramienta: desde su <h3> hasta el <h3> siguiente.
const seccion = (titulo) => {
  const a = MANUAL.indexOf("+ '<h3>" + enFuente(titulo) + ' <span class="ver">');
  if (a < 0) return null;
  const b = MANUAL.indexOf("+ '<h3>", a + 5);
  return MANUAL.slice(a, b < 0 ? undefined : b);
};

const AFIRMACIONES = {
  "matriz": {
    "titulo": "La matriz con clusters",
    "archivoTest": "test/sg_precios_h_matriz.test.mjs",
    "frases": [
      {
        "frase": "Con «Comparar: Clusters», cada punto es un cluster: su volumen es el de sus clientes juntos, y su precio se compara contra los clientes que no están en él.",
        "test": "con clusters, cada punto es un cluster contra los clientes de afuera, y la línea del volumen se calcula entre los clusters del dibujo"
      },
      {
        "frase": "Con clusters, la línea del volumen parte a los clusters que se ven en el dibujo. Un cluster que no se puede comparar no la mueve.",
        "test": "con clusters, cada punto es un cluster contra los clientes de afuera, y la línea del volumen se calcula entre los clusters del dibujo"
      },
      {
        "frase": "Si un cliente está en dos clusters, su volumen cuenta en los dos y la pantalla lo avisa. En el precio, ningún cluster se compara contra sí mismo, y el «% del volumen» cuenta a cada cliente una sola vez.",
        "test": "dos clusters que comparten un cliente: ninguno se compara contra sí mismo, cada renglón cuenta una vez, y el volumen del compartido cuenta en los dos"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», cada cliente del cluster se compara con los otros del mismo cluster. Los demás clientes no entran en la cuenta.",
        "test": "«Sólo los del cluster X»: sus clientes se comparan entre ellos, y los de afuera no entran en la cuenta",
        "ver": "V1167"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos que no están en él, y la nota de abajo lo dice así.",
        "test": "con «Contra: sólo los clusters elegidos» y un cluster sacado, la nota y el aviso del compartido dicen contra quién se compara: los otros clusters elegidos, no «los de afuera» (V1168)",
        "ver": "V1168"
      },
      {
        "frase": "Si arriba queda un solo cluster con remitos y no se puede ubicar, la pantalla dice cómo seguir: con «Contra: sólo los clusters elegidos», elegir arriba otro cluster que tenga remitos, o comparar contra todos los demás; con «Contra: todos los demás clientes», la razón de ese cluster. «Armá otro cluster» aparece sólo si de verdad hay uno solo.",
        "test": [
          "con un solo cluster elegido arriba, el vacío dice cómo salir: elegir más arriba, o la razón de ese cluster; «Armá otro cluster» sólo si de verdad hay uno solo (V1168)",
          "con dos clusters elegidos y uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»; y sin ninguno con remitos, no pide comparar contra todos (V1168)"
        ],
        "ver": "V1168"
      },
      {
        "frase": "Con «Comparar: Clusters» no está «Clientes: Todos | Sólo los elegidos»: entran sólo los clusters elegidos arriba.",
        "test": "con clusters, el control «Clientes: Todos | Sólo los elegidos» no corre: el catálogo lo deja en «todos» y la matriz da lo mismo (V1168)",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», sacar un cluster de arriba no les cambia el margen de error ni lo «Firme» a los que quedan. La línea del volumen sí se puede mover, porque parte a los clusters que se ven.",
        "test": "con «Contra: todos», sacar un cluster de arriba no le cambia el margen ni lo firme a los que quedan; la línea del volumen sí, porque es de los que se ven (V1168)",
        "ver": "V1168"
      }
    ]
  },
  "embudo": {
    "titulo": "Embudo de confianza",
    "archivoTest": "test/sg_precios_h_embudo.test.mjs",
    "frases": [
      {
        "frase": "Cada punto es un cliente. Cuanto más arriba, más paga que los demás por el mismo producto en el mismo momento (100 = lo que pagan los demás). Cuanto más a la derecha, más base comparable tiene. Un clic en el punto, o en el nombre en la tabla, abre su ficha.",
        "test": "cada punto es un cliente: más arriba paga más, más a la derecha tiene más base, y un clic abre su ficha"
      },
      {
        "frase": "La base cuenta productos-semana pesados como en el índice, no bultos sueltos. Seis semanas del mismo producto valen 6, sean 10 bultos o 100. Diez productos-semana donde casi todo está en uno solo valen poco más de 1.",
        "test": "la base cuenta celdas, pesadas como en el índice: diez parejas valen 10; si una pesa el 90%, poco más de 1"
      },
      {
        "frase": "El embudo se angosta con la base: con cuatro veces más base, mide la mitad de ancho. La curva de adentro es el 95%, el mismo nivel del margen de error de la matriz.",
        "test": "los límites: 100·exp(±z·σ/√n), más angostos con más base; el 99,8% más ancho que el 95%"
      },
      {
        "frase": "Un chico en 117 con 3 productos-semana cae adentro («Puede ser casualidad»). Un grande en 92,4 con 80 cae afuera («Paga menos, de verdad»), aunque el chico se aparte más del doble. La nota lo explica con esos dos clientes.",
        "test": "un chico muy apartado puede ser casualidad y un grande poco apartado es de verdad"
      },
      {
        "frase": "La curva cortada es el 95% y la punteada el 99,8%, las dos en gris y con su nombre. La zona sombreada es lo que queda adentro del 95%, y la línea 100 dice «Los demás = 100».",
        "test": "las curvas: el 95% cortada 6/4 y el 99,8% punteada 2/3, en tinta secundaria, con su nombre; la línea 100 y la zona"
      },
      {
        "frase": "Punto lleno: cae afuera del embudo y la diferencia es de verdad (verde azulado paga más, rojo paga menos). Punto hueco gris: cae adentro del embudo, tiene poca base o es provisorio.",
        "test": "lleno si cae afuera del embudo (verde azulado paga más, rojo paga menos); hueco gris si adentro o con poca base"
      },
      {
        "frase": "Con poca base (menos de 3 productos-semana o de 20 bultos comparables) el punto va hueco y sin veredicto, aunque caiga afuera del embudo.",
        "test": "lleno si cae afuera del embudo (verde azulado paga más, rojo paga menos); hueco gris si adentro o con poca base"
      },
      {
        "frase": "Si a un cliente le falta precio en más de la mitad de lo que llevó, es provisorio. Va hueco y sin veredicto aunque caiga afuera, no cuenta entre los que pagan más o menos de verdad, y el globito dice qué parte le falta liquidar.",
        "test": "provisorio: si le falta precio a más de la mitad de lo que llevó, va hueco y sin veredicto aunque caiga afuera"
      },
      {
        "frase": "Con «Ajustado» (lo normal), el embudo se abre si los productos de una misma semana de un cliente suben y bajan juntos, y no se abre si se compensan. «Sin ajustar» no lo abre nunca. La nota dice cuánto se abrió.",
        "test": "el ajuste: si los productos de una semana se mueven juntos, la casualidad es más grande y el embudo se abre"
      },
      {
        "frase": "Con «Contra lo común», el embudo se abre hasta lo normal entre clientes. Lo de adentro dice «Dentro de lo común» y no «casualidad», porque adentro no quiere decir que pague igual.",
        "test": "«contra lo común» es la sobredispersión de Spiegelhalter: σ se cancela, por eso no dice «casualidad»"
      },
      {
        "frase": "Las fichas de arriba dicen cuántos pagan más y cuántos pagan menos de verdad, la plata que pagaron de menos, cuántos pueden ser casualidad (y cuántos quedaron sin veredicto) y la dispersión típica (±%).",
        "test": [
          "las fichas de arriba: cuántos pagan más y menos de verdad, la plata de menos, cuántos adentro y la casualidad",
          "provisorio: si le falta precio a más de la mitad de lo que llevó, va hueco y sin veredicto aunque caiga afuera"
        ]
      },
      {
        "frase": "El que no se puede comparar igual va a la tabla, con su motivo: «todo sin precio todavía» o «nadie más llevó lo mismo en el mismo momento». Contra «sólo los elegidos», el motivo es «ningún otro elegido llevó lo mismo».",
        "test": [
          "la tabla: índice, base, el embudo de su base y el veredicto; y lo que no se compara, con su motivo",
          "contra «sólo los elegidos»: el que no tiene con quién compararse lo dice con LA razón"
        ]
      },
      {
        "frase": "Una nota dice cuántos clientes pueden caer afuera del 95% por pura casualidad (con 40 clientes, unos 2) y cuántos están afuera del 99,8%.",
        "test": "con muchos clientes, alguno cae afuera del 95% por casualidad: se dice cuántos, y cuántos afuera del 99,8%"
      },
      {
        "frase": "Con «Comparar: Clusters», cada punto del embudo es un cluster, contra los clientes de afuera de él.",
        "test": "con clusters, cada punto es un cluster contra los clientes de afuera",
        "ver": "V1166"
      },
      {
        "frase": "Con clusters, el embudo nunca es más angosto que la casualidad de los clientes: aunque haya pocos clusters, se mide en los clientes si los productos de una misma semana suben y bajan juntos.",
        "test": "con clusters, la casualidad nunca es más chica que la de los clientes: el ajuste por semanas se mide también en ellos",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», cada cliente del cluster se mide contra los otros del cluster. Si el cluster tiene un solo cliente con remitos, la pantalla dice que hacen falta al menos dos.",
        "test": "«Sólo los del cluster X»: sus clientes se comparan entre ellos, y los de afuera no entran en la cuenta",
        "ver": "V1167"
      },
      {
        "frase": "Sin ningún cluster armado, la pantalla lo dice. Con un solo cluster que tiene a todos los clientes, avisa que para comparar hacen falta al menos dos clusters.",
        "test": "sin clusters armados, o con uno solo que tiene a todos: se dice, y no se inventan números",
        "ver": "V1166"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos», cada cluster se compara contra los clientes de los otros clusters elegidos que no están en él, y la nota de abajo lo dice así.",
        "test": "con «Contra: sólo los clusters elegidos» y un cluster sacado, la nota y los avisos dicen contra quién se compara cada cluster: los otros clusters elegidos, no «los de afuera» (V1168)",
        "ver": "V1168"
      },
      {
        "frase": "Si arriba queda un solo cluster con remitos y no se puede poner en el embudo, la pantalla dice cómo seguir: con «Contra: sólo los clusters elegidos», elegir arriba otro cluster que tenga remitos, o comparar contra todos los demás; con «Contra: todos los demás clientes», la razón de ese cluster. «Armá otro cluster» aparece sólo si de verdad hay uno solo.",
        "test": [
          "con un solo cluster elegido arriba, el vacío dice cómo salir: primero lo de «sólo los clusters elegidos», después la razón de ese cluster; «Armá otro cluster» sólo si de verdad hay uno solo (V1168)",
          "con dos clusters elegidos y uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»; y sin ninguno con remitos, no pide comparar contra todos (V1168)"
        ],
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», sacar un cluster de arriba no les cambia a los que quedan ni el lugar en el embudo ni el veredicto, con «Ajustado», «Sin ajustar» o «Contra lo común»: la casualidad, el ajuste y lo común se siguen midiendo entre todos los clusters, también los sacados.",
        "test": [
          "con «Contra: todos», sacar un cluster de arriba no les cambia el lugar ni el veredicto a los que quedan (V1168)",
          "con «Contra: todos», sacar un cluster de arriba no les cambia el ajuste por semanas parecidas ni el veredicto a los que quedan, aunque queden menos de cinco (V1168)",
          "con «Contra: todos», en «Contra lo común» sacar un cluster de arriba no les cambia el embudo ni el veredicto a los que quedan: lo común se mide entre todos los clusters (V1168)"
        ],
        "ver": "V1168"
      }
    ]
  },
  "calor": {
    "titulo": "Mapa de calor cliente × producto",
    "archivoTest": "test/sg_precios_h_calor.test.mjs",
    "frases": [
      {
        "frase": "Cada fila es un cliente y cada columna una familia. Si elegís una familia, las columnas son sus productos; si además elegís un producto, son sus semanas (o sus días o meses, según «Comparar en»).",
        "test": "cómo se lee 1: con familia elegida las columnas son sus productos; con producto elegido, sus semanas"
      },
      {
        "frase": "El número de cada casillero es lo que pagó ese cliente contra lo que pagaron los demás, sin él, por el mismo producto en la misma semana: 100 es igual, 116 es 16% más, 80 es 20% menos.",
        "test": "cómo se lee 1: cada casillero es lo que pagó por eso contra los demás SIN ÉL, el mismo producto la misma semana"
      },
      {
        "frase": "Se compara caja con caja: «CAJA 10 KG» y «CAJA CARTON 10KG» son la misma caja, y la de 5 kg va aparte.",
        "test": "hecho a mano: cada envase con su envase, cada semana con su semana, y el que casi no tiene precio va en gris"
      },
      {
        "frase": "Comprar caro en julio no hace «pagar más» que otro que compró barato en diciembre: cada semana se compara con la misma semana.",
        "test": "la semana cuenta: el que compró caro en julio no «paga más» que el que compró barato en diciembre"
      },
      {
        "frase": "Verde azulado es que paga más que los demás; rojo, que paga menos; casi blanco, que paga igual. De 80 para abajo y de 120 para arriba el color ya no se pone más fuerte.",
        "test": "cómo se lee 2: verde azulado paga más, rojo paga menos, casi blanco igual; de 80 y de 120 no pasa"
      },
      {
        "frase": "Un número gris en cursiva y sin color no es para decidir: en un casillero, menos de 10 bultos para comparar, o más de la mitad de lo que llevó todavía sin precio. Con 10 bultos con precio ya va con color.",
        "test": "cómo se lee 3: con menos de 10 bultos para comparar el número va gris, en cursiva y sin color"
      },
      {
        "frase": "«s/p» quiere decir que lo que llevó está todo sin precio todavía; «·», que nadie más llevó lo mismo en el mismo momento; vacío, que no llevó. Lo sin precio cuenta en los bultos y nunca en el precio.",
        "test": "cómo se lee 3: «s/p» es todo sin precio, «·» es nadie con quién comparar, vacío es que no llevó; lo sin precio cuenta en el volumen"
      },
      {
        "frase": "La columna «Todo» es el cliente con todos sus productos juntos, también los que no entran en el ancho. Da el mismo número que la Matriz 4 cuadrantes y no es el promedio de la fila.",
        "test": "cómo se lee 4: «Todo» es el número de la matriz, no el promedio de la fila"
      },
      {
        "frase": "El globito de cada casillero trae el margen de error del 95% («19 de cada 20 veces»): si no toca el 100, la diferencia es firme; si lo cruza, puede ser casualidad.",
        "test": "el margen de cada casillero es el de la base: semanas enteras, piso de la cartera y 95%"
      },
      {
        "frase": "Se ven los 15 clientes que más llevan (o los 30, o todos), medido en lo que vale lo que llevó a precio de esa semana: un bin de sandía y una caja de damasco no se suman como dos bultos. Los elegidos entran siempre, con una raya a la izquierda y el nombre en negrita.",
        "test": "el volumen que ordena filas y columnas es el valorizado: un bin de sandía no pesa como una caja de damasco"
      },
      {
        "frase": "Abajo de cada columna dice cuántos clientes se pudieron medir y va del más bajo al más alto. Cuenta a todos los clientes, también a los que no se ven, y deja afuera a los que van en gris. No va un promedio a propósito: da siempre cerca de 100.",
        "test": "cómo se lee 6: abajo, cuántos se midieron y del más bajo al más alto, sin los de poca base y sobre TODOS"
      },
      {
        "frase": "Arriba se ve cuántos clientes y familias se midieron, la familia donde más distinto pagan los clientes y el cliente más parejo y el más desparejo.",
        "test": "las fichas: clientes × productos medidos, el producto más disparejo y el cliente más parejo y más desparejo"
      },
      {
        "frase": "Las notas nombran las filas todas rojas (ese cliente paga menos en todo: es tema de sus condiciones) y las todas verdes. También nombran las columnas casi todas rojas.",
        "test": "las notas nombran las filas todas rojas y las columnas casi todas rojas"
      },
      {
        "frase": "Con «Comparar: Clusters», cada fila del mapa de calor es un cluster. Cada casillero es lo que pagaron sus clientes contra lo que pagaron por lo mismo los clientes que no están en él.",
        "test": "clusters: cada fila es un cluster, comparado contra los clientes que no están en él",
        "ver": "V1166"
      },
      {
        "frase": "Un cliente que está en dos clusters cuenta en los dos, pero nunca se compara contra sí mismo, y en lo remitido de cada producto cuenta una sola vez.",
        "test": "clusters: dos clusters que comparten un cliente, ninguno se compara contra sí mismo y cada renglón cuenta una vez",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster» se ven sólo los clientes de ese cluster, cada uno contra los otros del mismo cluster. Los de afuera no entran, y un aviso dice cuántos son.",
        "test": "adentro de un cluster («Sólo los del cluster X»): cada cliente contra los otros del mismo cluster, y los de afuera no entran",
        "ver": "V1167"
      },
      {
        "frase": "Si todavía no armaste ningún cluster, te lo dice. Si armaste uno solo con todos los clientes, te pide otro, o que dejes algún cliente afuera: ése aparece como «Sin cluster».",
        "test": "clusters: sin clusters armados lo dice, y con un solo cluster que junta a todos pide otro",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Clusters», lo que llevaron sólo los clusters que sacaste arriba no es una columna. Con «Contra: todos los demás clientes», cada casillero se sigue comparando contra los mismos clientes, también los de los clusters sacados.",
        "test": "clusters (V1168): lo que llevaron sólo los clusters sacados arriba no es una columna, y cada casillero se sigue comparando contra la base",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos», la nota dice que cada cluster se compara contra los clientes de los otros clusters elegidos.",
        "test": "clusters (V1168): con «Contra: sólo los clusters elegidos» y un cluster sacado, la nota dice contra quién se compara cada uno, y el aviso de la base sale una vez",
        "ver": "V1168"
      },
      {
        "frase": "Si ningún cluster elegido tiene remitos, o queda uno solo y no se lo puede comparar, la pantalla dice por qué y pide elegir otro arriba (uno que tenga remitos, si ya hay dos elegidos), sin repetirlo abajo.",
        "test": "clusters (V1168): con un solo cluster elegido, el vacío dice la causa de verdad y pide elegir otro arriba, no «armá otro cluster»",
        "ver": "V1168"
      }
    ]
  },
  "indice": {
    "titulo": "Ranking de precio comparable",
    "archivoTest": "test/sg_precios_h_indice.test.mjs",
    "frases": [
      {
        "frase": "Cada barra es un cliente y sale de 100, que es lo que pagaron los demás por el mismo producto, en el mismo envase y en el mismo momento, sin contarlo a él. Hacia la derecha (verde azulado) paga más; hacia la izquierda (rojo), paga menos.",
        "test": "cada barra sale de 100: a la derecha verde azulado si paga más, a la izquierda roja si paga menos (comoSeLee[0])"
      },
      {
        "frase": "El mismo producto en otra caja no se compara, tampoco con «Todos juntos». La misma caja escrita distinto («CAJA 5 KG.» y «CAJA CARTON 5KG») sí se compara.",
        "test": "el mismo producto en otra caja no se compara; la misma caja escrita distinto, sí (comoSeLee[0])"
      },
      {
        "frase": "Cada cliente se compara contra los demás sin él: un cliente grande no se esconde en su propio promedio.",
        "test": "la plata de menos (la fuga) y la de más, contra los demás sin él (comoSeLee[0] y [5])"
      },
      {
        "frase": "Al costado de cada barra están el índice y la plata de más o de menos. Con «Lo que compró él» es exactamente lo que pagó contra lo que habrían pagado los demás: el que pagó $ 11.600 por lo que a los demás les costó $ 10.000 aparece con $ 1.600 de más.",
        "test": "la plata de cada fórmula: con «lo que compró él» es lo que pagó contra lo que habrían pagado los demás (comoSeLee[1])"
      },
      {
        "frase": "Con «Lo que compró él» el globito dice «Pagó de más: $ 1.600». Con las otras fórmulas la plata es una estimación y la pantalla lo dice: «De más (estimado)» en el globito y «estimada con «…»» en las fichas de arriba y en la nota de la fuga.",
        "test": "con otra fórmula la plata es estimada y la pantalla lo dice; con «lo que compró él», «pagó» (comoSeLee[1])"
      },
      {
        "frase": "La rayita fina con topes es el margen de error del 95% (acierta 19 de cada 20 veces); con «Lo que compró él» es el mismo margen de la matriz. Si el margen cruza el 100, la barra va hueca. Con «Margen de error: No» la rayita se esconde.",
        "test": "el margen: el de «lo que compró él» es EXACTAMENTE el de la base; los otros, del mismo método y los mismos sorteos (comoSeLee[2])"
      },
      {
        "frase": "Una barra hueca es para no decidir todavía. Va hueca si hay poca base (y lleva el color en el borde) o si más de la mitad de sus bultos todavía no tiene precio. En ese segundo caso el globito dice «⚠ Provisorio», la tabla dice «Provisorio: falta precio» y una nota cuenta cuántos hay.",
        "test": "provisorio: con más de la mitad sin precio la barra va hueca aunque el margen sea firme, y se dice (comoSeLee[2])"
      },
      {
        "frase": "La fórmula elige qué canasta se valúa con los dos precios: «Lo que compró él», «Lo que compraron los demás» (en esos mismos productos y momentos) o el «Punto medio de las dos». «Todos juntos» pone a todos en una misma escala. En el ejemplo de la prueba dan 116, 84, 98,7 y 98,0.",
        "test": "las cuatro fórmulas, a mano: lo que compró él 116, lo que compraron los demás 84, el punto medio 98,7 y todos juntos 98,0 (comoSeLee[3])"
      },
      {
        "frase": "Si «lo suyo» y «lo de otros» se separan 5 puntos o más, la pantalla dice «depende de qué compra» en la nota, en la tabla y en el globito. Si no, dice que dan parecido.",
        "test": "depende de qué compra: si las dos canastas se separan 5 puntos o más, se dice (comoSeLee[3])"
      },
      {
        "frase": "La dispersión compara al que paga caro con el que paga barato por lo mismo, sin el 10% de cada punta: 1,17 veces se muestra como 17%. Cuenta sólo a los clientes con base, no a los provisorios. Con menos de 5 clientes muestra «—».",
        "test": "la dispersión: el que paga caro contra el que paga barato, sin el 10% de cada punta, a mano"
      },
      {
        "frase": "En el gráfico entran 25 (o 50, o todos): los de más plata en juego y los elegidos siempre, estos con el nombre en negrita. Abajo dice «Y N clientes más en la tabla», y la tabla los tiene a todos.",
        "test": "entran los de más plata en juego, los elegidos siempre, y el gráfico dice cuántos quedaron afuera (comoSeLee[6])"
      },
      {
        "frase": "Lo que está sin precio todavía cuenta en el volumen y nunca en el precio. Un cliente con todo sin precio va a la tabla con «todo sin precio todavía» y sus bultos remitidos. Ordenando por volumen, se avisa lo que no se puede valorizar.",
        "test": "lo sin precio todavía cuenta en el volumen y nunca en el precio (comoSeLee[7])"
      },
      {
        "frase": "El que no se puede comparar va a la tabla con su motivo verdadero: «ningún otro elegido llevó lo mismo», «los demás que llevaron lo mismo todavía no tienen precio», «nunca hubo N clientes más con precio» o «nadie más llevó lo mismo».",
        "test": "el motivo de los que quedan afuera es LA razón: con los elegidos, con los demás sin precio, con «al menos N»"
      },
      {
        "frase": "Con «Comparar: Clusters», cada barra es un cluster contra los clientes de afuera de él. «Todos juntos» se arma con los clientes, y el número de cada cluster sale de sus clientes juntos.",
        "test": "con clusters, cada barra es un cluster contra los clientes de afuera, y «todos juntos» se arma con los clientes",
        "ver": "V1166"
      },
      {
        "frase": "Si un cliente está en dos clusters, su plata cuenta en los dos: la plata de más y de menos de los clusters no se suma como si fueran clientes distintos, y la pantalla lo avisa.",
        "test": "dos clusters que comparten un cliente: ninguno contra sí mismo, cada renglón cuenta una vez, y la plata del compartido se avisa",
        "ver": "V1166"
      },
      {
        "frase": "El margen de error de un cluster nunca es más angosto que lo que permite la casualidad de sus clientes: un cluster que paga parejo pero que está armado con clientes que suben y bajan va hueco.",
        "test": "con clusters, el margen de cada fórmula nunca es más angosto que la casualidad de los clientes",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», los clientes del cluster se ordenan comparándose sólo entre ellos, y la nota dice cuántos quedaron sin medir.",
        "test": "«Sólo los del cluster X»: sus clientes se comparan entre ellos, y los de afuera no entran en la cuenta",
        "ver": "V1167"
      },
      {
        "frase": "Con «Comparar: Clusters» entran sólo los clusters elegidos arriba. La nota «Base» —cuántos bultos se compararon y qué parte de los que tienen precio— y lo que está sin precio todavía cuentan sólo a los clientes de esos clusters: sacar uno con «Contra: todos los demás clientes» no baja la cobertura ni cambia el índice de los que quedan.",
        "test": "con clusters sacados arriba y «Contra: todos», la cobertura y lo sin precio son de los clusters que se miran: sacar uno no la baja ni avisa «Sólo el X%» (V1168)",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», sacar un cluster de arriba tampoco les cambia el margen de error a los que quedan, con ninguna de las fórmulas. El puesto sí, porque se cuenta entre los que se ven.",
        "test": "con «Contra: todos», sacar un cluster de arriba no les cambia el margen a los que quedan, en ninguna fórmula; el puesto sí, porque es entre los que se ven (V1168)",
        "ver": "V1168"
      },
      {
        "frase": "Con un solo cluster elegido arriba, si no se lo puede ordenar la pantalla dice por qué: con «Contra: sólo los clusters elegidos» hay que elegir más arriba, o comparar contra todos los demás clientes; con «Contra: todos», el motivo de ese cluster; y si no tiene remitos, eso. «Armá otro cluster» lo dice sólo cuando no se sacó ninguno.",
        "test": "con un solo cluster elegido arriba, el vacío dice qué falta: elegir más arriba, el motivo de ese cluster, o que no tiene remitos; «Armá otro cluster», sólo si no se sacó ninguno (V1168)",
        "ver": "V1168"
      }
    ]
  },
  "explica": {
    "titulo": "Por qué paga distinto: mezcla, momento y precio",
    "archivoTest": "test/sg_precios_h_explica.test.mjs",
    "frases": [
      {
        "frase": "Cada renglón es un cliente y cada columna es un pedazo de su diferencia, en $ por bulto. Las cuatro columnas tienen la misma escala: una barra el doble de larga es el doble de plata.",
        "test": "las cuatro columnas tienen la MISMA escala, simétrica: el doble de plata es el doble de barra"
      },
      {
        "frase": "La diferencia por bulto es lo que pagó por bulto menos lo que pagaron por bulto los demás clientes, sin él: el cliente grande no se esconde en el promedio.",
        "test": "la vara son los DEMÁS, sin él: el cliente grande no inventa «momento»"
      },
      {
        "frase": "Llevar la caja cara no es pagar más: el que lleva la caja de 10 kg y paga lo mismo que los demás por cada caja tiene toda su diferencia en «Por la mezcla» y nada en «Por el precio».",
        "test": "la MEZCLA: el que lleva la caja cara «paga más por bulto», y es toda mezcla"
      },
      {
        "frase": "Lo mismo es el producto en su envase: el mismo producto en caja de 10 kg y en caja de 5 kg son dos cosas distintas, y llevar una u otra es mezcla.",
        "test": "lo mismo es el producto EN SU ENVASE: llevar la caja de 10 kg o la de 5 del mismo producto es mezcla"
      },
      {
        "frase": "El que compra en julio, cuando todo vale más, «paga más por bulto», pero es todo «Por el momento» y nada de precio. El globito dice en qué mes pesa más, y una semana cuenta en el mes de su jueves.",
        "test": [
          "el MOMENTO: el que compra en julio, cuando todo vale más, «paga más», y es todo momento",
          "el mes del momento: una semana es del mes de su jueves (mesDe de la base); un día, el suyo"
        ]
      },
      {
        "frase": "«Por el precio» es lo que paga distinto que los demás por el mismo producto en el mismo momento. Por todos sus bultos da la misma plata de más o de menos que la matriz.",
        "test": [
          "el PRECIO de verdad: el que paga 10% más por lo mismo la misma semana",
          "mezcla + momento + precio = la diferencia por bulto, EXACTO; y el precio por sus bultos es la plata de comparables()"
        ]
      },
      {
        "frase": "Mezcla + momento + precio suman exacto la diferencia por bulto.",
        "test": "mezcla + momento + precio = la diferencia por bulto, EXACTO; y el precio por sus bultos es la plata de comparables()"
      },
      {
        "frase": "El promedio por bulto puede engañar: un cliente puede pagar más por bulto y menos por lo mismo. La ficha «Parece que paga más, y no» lo muestra cuando las dos diferencias pasan el 1%.",
        "test": [
          "el promedio por bulto ENGAÑA: paga más por bulto y menos por lo mismo",
          "una vuelta de centavos no es «parece que paga más, y no»: hace falta más de un 1% de cada lado"
        ]
      },
      {
        "frase": "Mezcla y momento van en azul tanto si suben como si bajan: explican la diferencia, no son ni buenos ni malos. El precio va verde azulado si paga más y rojo si paga menos.",
        "test": "colores: diferencia gris pizarra, mezcla y momento azules en los dos signos, precio verde azulado o rojo"
      },
      {
        "frase": "Una barra de precio hueca tiene poca base, más de la mitad de sus bultos sin precio todavía (provisorio) o una diferencia que puede ser casualidad; si está llena, es firme. La tabla dice «Poca base», «Provisorio», «Puede ser casualidad» o «Firme».",
        "test": [
          "el precio va HUECO si tiene poca base o puede ser casualidad (como en la matriz), y lleno si es firme",
          "el provisorio (más de la mitad sin precio) va hueco y lo dicen la tabla y el globito, como en la matriz"
        ]
      },
      {
        "frase": "Una barra de momento hueca quiere decir que más de un 20% de sus bultos no los llevó nadie más en ese momento: ahí el momento y el precio no se pueden separar, y la tabla dice qué % quedó sin comparar.",
        "test": "un bulto que nadie más llevó en ese momento: va entero al momento, la barra va hueca, y la suma sigue cerrando"
      },
      {
        "frase": "El cliente que no se puede explicar (todo sin precio, o nadie más llevó lo mismo en ese momento) no desaparece: va a la tabla con el motivo, y el gráfico dice cuántos son.",
        "test": "el que no se puede explicar no desaparece: va a la tabla con su motivo, y el gráfico lo dice"
      },
      {
        "frase": "Comparando «todo el período junto» el momento no se puede separar y queda adentro del precio; comparando «el mismo mes», el momento separa sólo un mes de otro. La pantalla lo avisa una sola vez.",
        "test": [
          "«todo el período junto»: el momento no se puede separar (da cero) y se avisa",
          "el aviso del mes y del período lo da la herramienta (avisaMomento), más preciso, y una sola vez"
        ]
      },
      {
        "frase": "Con clusters, cada renglón es un cluster: lo que pagaron sus clientes por bulto contra lo que pagaron los clientes de afuera, partido en mezcla, momento y precio, que suman exacto la diferencia.",
        "test": "clusters: cada renglón es un cluster, y su diferencia por bulto se parte contra los clientes de afuera",
        "ver": "V1166"
      },
      {
        "frase": "Un cliente que está en dos clusters suma en lo de los dos, pero en «los demás» cuenta una sola vez y nunca contra su propio cluster.",
        "test": "clusters: dos clusters que comparten un cliente, ninguno se compara contra sí mismo y cada renglón cuenta una vez",
        "ver": "V1166"
      },
      {
        "frase": "«Mezcla, momento y precio» compara siempre contra todos: por eso, con «Comparar: Adentro de un cluster», queda en gris.",
        "test": "«Sólo los del cluster X» no cambia esta herramienta: compara siempre contra todos",
        "ver": "V1167"
      },
      {
        "frase": "Con un solo cluster elegido arriba, se lo explica contra todos los clientes de afuera de él, también los de los clusters que sacaste. Si no se puede, la pantalla dice por qué: que no tiene remitos en esas fechas, que está todo sin precio, o que nadie de afuera llevó lo mismo.",
        "test": [
          "clusters, V1168: con un solo cluster elegido arriba, el vacío dice lo que pasa (su motivo, o que no tiene remitos), no «nadie afuera» ni «Armá otro cluster»",
          "clusters, V1168: con clusters sacados y nada que explicar, se habla de los clusters elegidos"
        ],
        "ver": "V1168"
      }
    ]
  },
  "cara": {
    "titulo": "Cara a cara entre clientes",
    "archivoTest": "test/sg_precios_h_cara.test.mjs",
    "frases": [
      {
        "frase": "Cada casillero pone cara a cara al de la fila con el de la columna sólo en lo que llevaron los dos, y en cada producto y momento se cuentan los bultos del que llevó menos: ninguno pesa más que el otro.",
        "test": "un par se mide sólo en lo que llevaron los dos, con los bultos del que llevó menos («Cómo se lee» 1 y 3)"
      },
      {
        "frase": "«Lo mismo» es el mismo producto EN EL MISMO ENVASE: una caja de 10 kg no se compara con una de 5, tampoco emparejando por partida.",
        "test": "lo mismo es el mismo producto EN EL MISMO ENVASE, también emparejando por partida («Cómo se lee» 1 y 9)"
      },
      {
        "frase": "El casillero de enfrente dice lo mismo al revés: si A pagó 8% más que B, B pagó 7,4% menos que A.",
        "test": "el casillero de enfrente dice lo mismo al revés: A contra B × B contra A = 10.000 («Cómo se lee» 3)"
      },
      {
        "frase": "+8% es que el de la fila pagó 8% más que el de la columna por lo mismo, y −7% que pagó 7% menos. El globito dice en cuántos productos-semana y con cuántos bultos de cada lado; si pagaron igual, dice «pagó lo mismo».",
        "test": "el globito dice la frase con la base del par, y el número del casillero es la diferencia («Cómo se lee» 2)"
      },
      {
        "frase": "Verde, pagó más; rojo, pagó menos. Cuanto más fuerte, más diferencia, y los dos casilleros de un par tienen el mismo tono.",
        "test": "los colores: verde si la fila pagó más, rojo si pagó menos, y el mismo tono de los dos lados («Cómo se lee» 2)"
      },
      {
        "frase": "Casillero hueco: no decidir todavía, la diferencia puede ser casualidad. Gris con el número en cursiva: poca base. Un punto solo: no llevaron nada en común. En la tabla, la confianza va en palabras (Firme, Puede ser casualidad, Poca base) con su margen al lado.",
        "test": "firme, puede ser casualidad, poca base y nada en común se ven distintos («Cómo se lee» 5)"
      },
      {
        "frase": "Si a uno de los dos le falta precio en más de la mitad de lo que se llevó, el casillero va hueco (provisorio) aunque la diferencia sea firme: lo que falta liquidar puede cambiarlo. El aviso, la tabla y el globito dicen cuánto le falta, y la nota de «más que todos» aclara de quién depende.",
        "test": "provisorio: si a uno de los dos le falta precio en más de la mitad de lo suyo, el casillero va hueco («Cómo se lee» 5)"
      },
      {
        "frase": "Poca base es menos de 3 productos-semana en común o menos de 20 bultos de cada lado.",
        "test": "la base mínima de un par: 3 productos-semana en común y 20 bultos de cada lado («Cómo se lee» 5)"
      },
      {
        "frase": "La última columna dice a cuántos les pagó más, sólo entre los que tiene base suficiente. Arriba quedan los que más pagan.",
        "test": "la última columna cuenta a cuántos les pagó más, sólo con base suficiente; arriba los que más pagan («Cómo se lee» 7)"
      },
      {
        "frase": "Sin dos clientes elegidos se muestran los 8 de más volumen; con uno elegido, ése y los 7 de más volumen.",
        "test": "si no hay dos elegidos, los 8 de más volumen; con uno, ése y los 7 de más volumen («Cómo se lee» 8)"
      },
      {
        "frase": "Emparejar por partida sólo compara la misma partida en la misma semana. Lo que no trae número de partida queda afuera, y se avisa cuántos bultos con precio son (sólo de los de la matriz).",
        "test": "emparejar por partida sólo compara la misma partida en el mismo momento («Cómo se lee» 9)"
      },
      {
        "frase": "Si las comparaciones dan la vuelta (A más que B, B más que C y C más que A), se avisa que no se encadenan.",
        "test": "si las comparaciones dan la vuelta (A > B > C > A) se avisa que no se encadenan"
      },
      {
        "frase": "Con «Comparar: Clusters», cada casillero pone cara a cara a dos clusters: lo de cada uno son los remitos de sus clientes, y «Sin cluster» junta a los que no están en ninguno.",
        "test": "con clusters, cada casillero pone cara a cara a dos clusters: lo de cada uno son los renglones de sus clientes, y «Sin cluster» los que no están en ninguno",
        "ver": "V1166"
      },
      {
        "frase": "Si un cliente está en los dos clusters, queda afuera de las dos puntas: se compara lo que queda de cada uno, y el globito y la tabla dicen cuántos clientes quedaron afuera.",
        "test": "dos clusters que comparten un cliente: queda afuera de las dos puntas, cada renglón cuenta una vez y ningún cluster se compara contra sí mismo",
        "ver": "V1166"
      },
      {
        "frase": "Si dos clusters tienen los mismos clientes, no queda nada que comparar: el casillero lleva un «=» y se dice.",
        "test": "si dos clusters tienen los mismos clientes no hay nada que comparar, y se dice",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», van cara a cara los clientes de ese cluster y nadie de afuera. Si el cluster tiene menos de dos clientes con remitos, se dice.",
        "test": "«sólo los del cluster X»: van cara a cara los clientes de ese cluster, y nadie de afuera",
        "ver": "V1167"
      },
      {
        "frase": "Con «Comparar: Clusters» van cara a cara sólo los clusters elegidos arriba (hasta 12), sin completar con los de más volumen. Con uno solo no hay cara a cara, y la pantalla dice que elijas otro arriba. Sacar un cluster no le cambia el margen de error a los pares que quedan.",
        "test": [
          "V1168: con un solo cluster elegido no hay cara a cara, y el vacío dice que hay que elegir otro arriba, con «Contra» que sea",
          "V1168: con clusters van sólo los elegidos arriba, hasta 12 y sin completar con los de más volumen («Cómo se lee» 8)",
          "V1168: sacar un cluster de arriba no le cambia el margen a los pares que quedan: la casualidad es la de todos los clusters"
        ],
        "ver": "V1168"
      }
    ]
  },
  "lote": {
    "titulo": "Mismo lote, distinto cliente",
    "archivoTest": "test/sg_precios_h_lote.test.mjs",
    "frases": [
      {
        "frase": "Cada renglón es un lote: la misma partida del mismo producto en el mismo envase, que se les vendió a dos clientes o más. Cada punto es lo que pagó uno de ellos. La misma partida en otra caja es otro lote («CAJA 5 KG.» y «CAJA CARTON 5KG» son la misma caja), y otra partida del mismo producto no se compara.",
        "test": "el envase también: la misma partida y el mismo producto en otra caja es otro lote; la misma caja escrita distinto, no"
      },
      {
        "frase": "El punto va a la derecha si pagó más que el promedio del lote y a la izquierda si pagó menos. La línea gris va del que menos pagó al que más.",
        "test": "el punto va a la derecha si pagó más que el promedio del lote y a la izquierda si pagó menos; la línea va del mínimo al máximo"
      },
      {
        "frase": "Con «Todo el lote», si las ventas con precio de un lote ocupan más de 7 días, se compara semana por semana; si no, ganaría el que compró cuando el mercado estaba más alto.",
        "test": "con «todo el lote», un lote vendido en más de 7 días se compara semana por semana"
      },
      {
        "frase": "Un lote vendido en pocos días se compara entero aunque cruce un lunes; «Misma semana» y «Mismo día» lo parten siempre.",
        "test": "un lote vendido en pocos días se compara entero aunque cruce un lunes; «misma semana» y «mismo día» lo parten"
      },
      {
        "frase": "En Clientes, cada barra compara lo que pagó cada uno con lo que pagaron los demás por los mismos lotes, sin contarlo a él: 100 = lo mismo; 105 = 5% más.",
        "test": "en Clientes, cada barra sale del 100: a la derecha el que paga más que los demás, a la izquierda el que paga menos"
      },
      {
        "frase": "El que se llevó casi todo el lote no se esconde en el promedio: su número va contra lo que pagaron los demás.",
        "test": "el grande no se esconde: su índice va contra los demás aunque el lote sea casi todo suyo"
      },
      {
        "frase": "Lo sin precio todavía cuenta en los bultos del lote y nunca en su precio.",
        "test": "lo sin precio todavía cuenta en los bultos del lote y nunca en su precio"
      },
      {
        "frase": "Una barra hueca no es para decidir: tiene poca base (menos de 3 lotes o de 20 bultos comparados), o una diferencia que puede ser casualidad.",
        "test": "cuánto creerle: firme si el margen no toca el 100, poca base con menos de 3 lotes o 20 bultos, y la barra va hueca"
      },
      {
        "frase": "También va hueca, y dice «Provisorio», si al cliente le falta liquidar más de la mitad de lo que se llevó.",
        "test": "provisorio: si le falta liquidar más de la mitad de lo que se llevó, la barra va hueca y se dice"
      },
      {
        "frase": "La diferencia dentro de un lote es (máximo − mínimo) / promedio del lote, y la ficha de arriba muestra la típica (la mediana).",
        "test": "las fichas: lotes compartidos de cuántos con precio, diferencia típica, clientes comparados y el que más paga de menos"
      },
      {
        "frase": "El gráfico muestra hasta 25 lotes: primero los que llevó algún cliente elegido y después los de más bultos. Los demás están en la tabla, y el gráfico dice cuántos son.",
        "test": "el gráfico de lotes muestra los 25 de más bultos (primero los de los elegidos) y dice cuántos más hay en la tabla"
      },
      {
        "frase": "Los clientes que no se pudieron comparar van a la tabla «Sin comparar», con sus bultos y el motivo: todo sin precio todavía, nadie más llevó sus lotes, u otros los llevaron pero no en la misma semana.",
        "test": "un caso a mano: dos envases, un lote partido por semana y uno con consignación"
      },
      {
        "frase": "Un renglón sin número de partida no entra en esta herramienta (sí en las demás), y se avisa cuántos bultos son.",
        "test": "sin datos, un solo cliente, todo sin precio o sin partida: un cartel que dice por qué"
      },
      {
        "frase": "Con «Comparar: Clusters», cada punto es un cluster, contra lo que pagaron por el mismo lote los clientes que no están en él.",
        "test": "con clusters, cada punto es un cluster contra lo que pagaron por el mismo lote los clientes que no están en él",
        "ver": "V1166"
      },
      {
        "frase": "Un cliente que está en dos clusters cuenta una sola vez en el lote. Un lote que llevó un solo cliente no se compara, aunque ese cliente esté en dos clusters.",
        "test": "dos clusters que comparten un cliente: cuenta una vez en el lote, ningún cluster se compara contra sí mismo, y un lote de un solo cliente no son dos clusters",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», se comparan los clientes de ese cluster entre ellos. Los demás no entran en la cuenta, y se dice cuántos son.",
        "test": "«sólo los del cluster X»: los clientes de ese cluster entre ellos; los demás no entran en la cuenta, y se dice",
        "ver": "V1167"
      },
      {
        "frase": "Con «Comparar: Clusters» y «Contra: todos los demás clientes», alcanza con un solo cluster elegido arriba: va contra lo que pagaron por el mismo lote los clientes de afuera, también los de los clusters que sacaste. Si de los clusters que se miran uno solo llevó un lote, ese lote va sin mínimo, máximo ni diferencia.",
        "test": "V1168: con «Contra: todos», un solo cluster elegido se compara contra los clientes de afuera, en las dos vistas y con los mismos números que con todos",
        "ver": "V1168"
      },
      {
        "frase": "Si con «Contra: todos los demás clientes» queda un solo cluster y nadie de afuera llevó lo mismo, la pantalla dice eso, y no que hace falta más de un cluster.",
        "test": "V1168: con «Contra: todos» y un cluster solo sin con quién compararlo, el cartel dice la causa de verdad y no «hace falta más de un cluster»",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», sacar un cluster no cambia el índice, la plata ni el margen de los que quedan.",
        "test": "V1168: con «Contra: todos», sacar clusters no mueve el margen de los que quedan: la casualidad se mide con todos",
        "ver": "V1168"
      },
      {
        "frase": "Un lote que llevaron sólo clientes de clusters sacados no cuenta entre los lotes con precio, y los bultos comparados son los de los clusters que se miran.",
        "test": "V1168: un lote que llevaron sólo clientes de clusters sacados no cuenta como lote con precio, y la cobertura es la de los clusters que se miran",
        "ver": "V1168"
      },
      {
        "frase": "La nota de los bultos sin número de partida cuenta sólo los de los clusters que se miran.",
        "test": "V1168: los renglones sin partida que se cuentan son los de los clusters que se miran, no los de un cluster sacado",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos» hacen falta al menos dos clusters elegidos con precio. Si no los hay, la pantalla pide elegir más arriba, y comparar contra todos los demás si hay uno con precio, o probar otras fechas si no hay ninguno.",
        "test": [
          "V1168: con «Contra: sólo los clusters elegidos» y un solo cluster con precio, el cartel dice de dónde salir: elegir más arriba o comparar contra todos",
          "V1168: con «Contra: sólo los clusters elegidos» y menos de dos con precio, el vacío dice qué hacer: elegir otro, comparar contra todos, u otras fechas si ninguno tiene precio"
        ],
        "ver": "V1168"
      }
    ]
  },
  "evolucion": {
    "titulo": "Evolución del precio comparable",
    "archivoTest": "test/sg_precios_h_evolucion.test.mjs",
    "frases": [
      {
        "frase": "Cada línea es un cliente: lo que pagó cada semana contra lo que pagaron los demás por el mismo producto, en el mismo envase y la misma semana, sin contarlo a él. 100 es pagar como los demás.",
        "test": "cada punto: lo que pagó contra los demás sin él, el mismo producto en el mismo envase y la misma semana (comoSeLee[0])"
      },
      {
        "frase": "Si la fruta baja de precio para todos, la línea no se mueve: una línea que baja es un cliente que se queda atrás de los demás.",
        "test": "un precio de temporada que baja para todos no mueve la línea: cada semana se mide contra esa semana (comoSeLee[0])"
      },
      {
        "frase": "Con «Junta 4 semanas», cada punto suma esa semana y las 3 anteriores: todo lo que pagó contra todo lo que habrían pagado los demás, no un promedio.",
        "test": "«Junta 4 semanas» suma lo pagado y lo que habrían pagado los demás, no promedia números (comoSeLee[1])"
      },
      {
        "frase": "Acá siempre se compara la misma semana: por eso esta herramienta no muestra «Comparar en».",
        "test": "acá se compara siempre la misma semana: «Comparar en» no cambia nada y no se avisa (comoSeLee[1])"
      },
      {
        "frase": "Un punto hueco, con su tramo punteado, es una semana para no decidir: menos de 20 bultos comparados, un solo remito, o más de la mitad todavía sin liquidar.",
        "test": "hueco: menos de 20 bultos comparados, un solo remito, o más de la mitad sin liquidar (comoSeLee[3])"
      },
      {
        "frase": "Las semanas en que no llevó nada comparable quedan vacías: la línea se corta, no se inventa un punto.",
        "test": "las semanas sin nada comparable quedan vacías: la línea se corta, no se inventa (comoSeLee[3])"
      },
      {
        "frase": "La tendencia dice cuánto sube o baja cada 4 semanas, y hacen falta 6 semanas con dato. Es firme si su margen de error (95%) no cruza el cero.",
        "test": "la tendencia: cuánto sube o baja cada 4 semanas, pesada por lo que pesa cada semana, con 6 semanas o más (comoSeLee[4])"
      },
      {
        "frase": "«Viene subiendo» pide base: si el cliente tiene poco comparado en todo el período, dice «Poca base» aunque suba firme.",
        "test": "«viene subiendo» pide base: firme pero con 12 bultos comparados en todo, es «poca base»"
      },
      {
        "frase": "Para llamar: el que viene bajando firme, el que en las últimas 4 semanas cayó más de 5 puntos contra lo suyo de antes, o el que pagó menos de 97 tres semanas seguidas.",
        "test": "para llamar: el que viene bajando firme, el que cayó más de 5 puntos, el que pagó menos de 97 tres semanas seguidas (comoSeLee[5])"
      },
      {
        "frase": "Abajo está la plata de más o de menos acumulada: lo que pagó contra lo que habrían pagado los demás por lo mismo, semana a semana, en pesos de cada semana.",
        "test": "la plata acumulada es lo que pagó contra lo que habrían pagado los demás, semana a semana (comoSeLee[6])"
      },
      {
        "frase": "Los elegidos van en color, con el nombre al final de la línea; los que hay que llamar y no están elegidos, en negro; el resto, en gris. La franja de 97 a 103 es «parecido a los demás».",
        "test": "los elegidos en color con el nombre al final; los de llamar en negro; el resto en gris; la franja de 97 a 103 (comoSeLee[2])"
      },
      {
        "frase": "Con «Contra: sólo los elegidos», los elegidos se comparan entre ellos y los demás no entran en la cuenta (se avisa cuántos).",
        "test": "contra «sólo los elegidos»: se comparan entre ellos y los demás se cuentan en un aviso, no como «afuera»"
      },
      {
        "frase": "Con «Comparar: Clusters», cada línea es un cluster: lo que pagaron sus clientes cada semana contra lo que pagaron los clientes de afuera de él por lo mismo. Un cliente que está en dos clusters cuenta en la línea de los dos, pero nunca se compara contra sí mismo.",
        "test": "con clusters, cada línea es un cluster: lo que pagaron sus clientes contra los clientes de afuera de él, y un cliente que está en dos nunca se compara contra sí mismo",
        "ver": "V1166"
      },
      {
        "frase": "Un cluster junta los remitos y lo sin liquidar de todos sus clientes: dos clientes con el mismo número de remito son dos remitos, y una semana va hueca si al cluster entero le falta liquidar más de la mitad.",
        "test": "con clusters, un remito es del cliente y lo sin liquidar es lo de todos los clientes del cluster",
        "ver": "V1166"
      },
      {
        "frase": "La línea de un cluster puede verse lisa porque sus clientes se compensan, pero para decir si viene bajando se usa el vaivén de los clientes: así no se llama a un cluster por casualidad.",
        "test": "un cluster cuyos clientes se compensan puede verse liso, pero su margen de error es el de los clientes",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», cada cliente del cluster se compara contra los otros del mismo cluster; los de afuera no entran en la cuenta y se dice cuántos son.",
        "test": "«Sólo los del cluster X»: cada cliente del cluster contra los otros del mismo cluster, y los de afuera no entran en la cuenta",
        "ver": "V1167"
      },
      {
        "frase": "Con un solo cluster elegido arriba y «Contra: todos los demás clientes», su línea se compara contra los clientes de afuera de él, también los de los clusters que sacaste. Si no se puede, la pantalla dice por qué; con «Contra: sólo los clusters elegidos» hacen falta dos elegidos, y pide elegir más arriba.",
        "test": [
          "V1168: un solo cluster elegido con «Contra: todos»: se compara contra los de afuera, y si no se puede se dice el motivo",
          "V1168: un solo cluster elegido con «Contra: sólo los clusters elegidos»: el vacío pide elegir más arriba, no armar otro"
        ],
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos», la nota y el dibujo dicen que cada cluster se compara contra los clientes de los otros clusters elegidos.",
        "test": "V1168: con clusters sacados y «Contra: sólo los clusters elegidos», la nota y el dibujo dicen contra quién se compara, y la base se avisa una vez",
        "ver": "V1168"
      },
      {
        "frase": "Con «Comparar: Clusters», cada cluster tiene siempre su color: sacar uno de arriba no les cambia el color a los que quedan.",
        "test": "V1168: con clusters, cada uno tiene su color: sacar uno de arriba no les cambia el color a los que quedan",
        "ver": "V1168"
      }
    ]
  },
  "corredor": {
    "titulo": "Corredor de precios: piso, objetivo y techo",
    "archivoTest": "test/sg_precios_h_corredor.test.mjs",
    "frases": [
      {
        "frase": "El corredor de un producto, en su envase y en una semana, sale de lo que pagaron los clientes. El piso deja abajo a la cuarta parte de los bultos, el objetivo es lo del medio y el techo deja arriba a la cuarta parte. Cuentan los bultos, no los remitos.",
        "test": "cómo se lee 1: el piso deja abajo la cuarta parte de los bultos, el objetivo es lo del medio y el techo deja arriba la cuarta parte; cuentan los bultos, no los remitos"
      },
      {
        "frase": "A cada cliente se lo juzga con el corredor de los demás, sin él: el más grande no se esconde en lo que pagó él mismo.",
        "test": "cómo se lee 2: a cada cliente se lo juzga con el corredor de los demás, sin él, y el más grande no se esconde en lo suyo"
      },
      {
        "frase": "Para juzgar a un cliente hace falta que esa semana otros 4 clientes hayan llevado lo mismo con precio, y que entre ellos sumen 30 bultos.",
        "test": "cómo se lee 3: hacen falta otros 4 clientes y 30 bultos con precio esa semana"
      },
      {
        "frase": "Si no alcanza, se suma la semana anterior, poniendo cada precio contra lo del medio de su semana. Eso es aproximado: la franja va punteada, abajo se dice qué parte se juzgó así, y la plata que faltó contra ese piso se dice «estimada».",
        "test": "cómo se lee 3: si no alcanza se suma la semana anterior, cada precio contra lo del medio de su semana, y es aproximado"
      },
      {
        "frase": "Cada renglón cae en un color: rojo, debajo del piso; amarillo, entre el piso y el objetivo; verde, entre el objetivo y el techo; azul, arriba del techo.",
        "test": "cómo se lee 4: cada renglón cae en un color: rojo debajo del piso, amarillo hasta el objetivo, verde hasta el techo, azul arriba"
      },
      {
        "frase": "En «Clientes», cada barra es todo lo que se le juzgó a un cliente, partido por color. Arriba van a los que más se les vendió debajo del piso, y la raya marca 1 de cada 4.",
        "test": "cómo se lee 5: en «Clientes» cada barra es lo juzgado de un cliente partido por color, arriba los de más rojo, y la raya marca 1 de cada 4"
      },
      {
        "frase": "A un cliente que paga como los demás le toca más o menos 1 de cada 4 bultos en rojo; al que paga menos, bastante más.",
        "test": "cómo se lee 5: a uno que paga como los demás le toca alrededor de 1 de cada 4 en rojo; al que paga menos, mucho más"
      },
      {
        "frase": "«Faltó para el piso» es lo que habrían pagado esos bultos al precio del piso, menos lo que pagaron. «Contra el objetivo» está en el globito de cada barra y en la tabla: 100 quiere decir que pagó lo del medio de los demás, y 96 que pagó un 4% menos.",
        "test": "cómo se lee 6: «Faltó para el piso» es lo que habrían pagado esos bultos al precio del piso menos lo que pagaron; contra el objetivo, 100 es lo del medio y 96 es 4% menos"
      },
      {
        "frase": "Una barra hueca es para no decidir todavía: tiene poca base, más de la mitad de lo suyo está sin precio, o la diferencia puede ser casualidad.",
        "test": "cómo se lee 7: la barra hueca es poca base, más de la mitad sin precio o una diferencia que puede ser casualidad (el margen de la base, al 95%)"
      },
      {
        "frase": "En «Productos», cada semana tiene su franja del piso al techo, con una raya en el objetivo. Arriba dice lo que pagaron los clientes la última semana con datos: es una referencia, no una predicción. Los puntos son de los primeros 3 clientes elegidos.",
        "test": "cómo se lee 9: en «Productos» cada semana tiene su franja del piso al techo con la raya del objetivo, arriba la última semana con datos (referencia, no predicción) y los puntos son los elegidos"
      },
      {
        "frase": "Con «Contra: sólo los elegidos», el corredor se arma solamente entre los elegidos. Para juzgar a uno hacen falta al menos 5; para dibujar la franja de una semana, 4. Los demás clientes no aparecen: se dice cuántos quedaron afuera.",
        "test": "contra «sólo los elegidos» con 1 y con 3 elegidos: no hay corredor y se dice cuántos hacen falta"
      },
      {
        "frase": "Las fichas de arriba dicen cuánta plata faltó para el piso, qué parte quedó debajo, a quién le faltó más (sólo entre los que tienen base firme) y cuánto se pudo juzgar.",
        "test": "las fichas de arriba: la plata que faltó, qué parte quedó debajo, a quién le faltó más (con base firme) y cuánto se pudo juzgar"
      },
      {
        "frase": "Si no hay con qué armar un corredor (un solo cliente, todo sin precio o ninguna semana con otros 4 clientes con precio que sumen 30 bultos), la pantalla lo dice. La tabla muestra igual a cada cliente con su motivo verdadero: si faltaron clientes o si faltaron bultos.",
        "test": "casos borde: sin remitos, un solo cliente, todo sin precio y nadie con 4 más"
      },
      {
        "frase": "Con «Comparar: Clusters», a cada cluster se lo juzga con el corredor de los clientes de afuera de él. Un cliente que está en dos clusters nunca entra en el corredor de un cluster suyo, y en el de los otros cuenta una sola vez.",
        "test": "con clusters, a cada cluster se lo juzga con el corredor de los clientes de afuera de él: un cliente que está en dos nunca entra en el corredor de un cluster suyo, y en el de los otros cuenta una vez",
        "ver": "V1166"
      },
      {
        "frase": "En las fichas de arriba cada bulto cuenta una sola vez: lo de un cliente que está en dos clusters se reparte mitad y mitad. En la barra de cada cluster va entero.",
        "test": "con clusters, en las fichas de arriba cada renglón cuenta una sola vez: lo de un cliente de dos clusters se reparte entre los dos",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», el corredor se arma sólo con lo que pagaron los clientes de ese cluster, y hacen falta 5 o más que lleven lo mismo la misma semana.",
        "test": "«Sólo los del cluster X»: cada cliente del cluster con el corredor de los otros del mismo cluster, y los de afuera no entran",
        "ver": "V1167"
      },
      {
        "frase": "Con «Comparar: Clusters», el cluster que sacás de arriba no se juzga ni aparece. Con «Contra: todos los demás clientes», sus clientes siguen armando el corredor de los que quedan, que se juzgan igual que antes. La ficha «Bultos juzgados» y lo sin precio cuentan sólo lo de los clusters elegidos, cada bulto una vez; el aviso de lo sin precio que puede mover el corredor habla de todos los clientes que lo arman.",
        "test": "con clusters sacados y «Contra: todos los demás clientes», «Bultos juzgados» cuenta sólo lo de los clusters elegidos, cada renglón una vez, y el aviso de lo sin precio habla de todos los que arman el corredor",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», sacar un cluster de arriba no le cambia el margen de error a los que quedan.",
        "test": "con «Contra: todos los demás clientes», sacar clusters arriba no le cambia el margen de error a los que quedan: la casualidad de los clusters se mide con todos",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», en «Productos» van los productos que llevaron los clusters elegidos, primero los que más valen para ellos, y la franja de cada semana la siguen armando todos los clientes.",
        "test": "con clusters sacados, en «Productos» van los productos que llevaron los clusters elegidos, por lo que valen para ellos; la franja la siguen armando todos",
        "ver": "V1168"
      },
      {
        "frase": "Si queda un solo cluster elegido con remitos y no hay con qué juzgarlo, la pantalla dice que elijas otro arriba (o que compares contra todos los demás), o el motivo de verdad. «Armá otro cluster» queda para cuando hay uno solo armado.",
        "test": [
          "con un solo cluster elegido arriba, el vacío dice elegir otros arriba o el motivo de verdad, y no «Armá otro cluster»",
          "V1168: con «Contra: sólo los clusters elegidos» y dos elegidos, uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»"
        ],
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos», la franja es la de los clientes de los clusters elegidos, y a cada cluster se lo juzga contra los clientes de los otros elegidos.",
        "test": "con «Contra: sólo los clusters elegidos», el globito de cada cluster y la nota de «Productos» hablan de los otros clusters elegidos, como el aviso de la base",
        "ver": "V1168"
      },
      {
        "frase": "Con «Comparar: Clusters», el punto de cada cluster tiene siempre su color: sacar uno de arriba no les cambia el color a los que quedan.",
        "test": "V1168: con clusters, el punto de cada uno tiene su color: sacar uno de arriba no les cambia el color a los que quedan",
        "ver": "V1168"
      }
    ]
  },
  "mcba": {
    "titulo": "Contra el Mercado Central",
    "archivoTest": "test/sg_precios_h_mcba.test.mjs",
    "frases": [
      {
        "frase": "El punto es lo que pagó el cliente por kilo, como porcentaje de la moda del Mercado Central de esa fruta esa semana. La línea cortada del 100 es la moda.",
        "test": "el punto es lo que pagó por kilo como % de la moda, y la línea cortada del 100 es la moda (comoSeLee[0])"
      },
      {
        "frase": "La rayita gris es lo que cobró el resto de la cartera por lo mismo. Si el punto queda a la derecha, ese cliente paga más que el resto (verde azulado); si queda a la izquierda, paga menos (rojo).",
        "test": "la rayita gris es lo que cobró el resto por lo mismo; punto a la derecha (verde azulado) paga más, a la izquierda (rojo) paga menos (comoSeLee[1])"
      },
      {
        "frase": "El color dice si paga más o menos que el resto, no si está arriba o abajo de la moda: el que vende al 95% de la moda donde el resto vende al 85% va en verde azulado.",
        "test": "a mano: el color va por «contra el resto», no por la moda; y el punto es lo comparado, no todo lo suyo"
      },
      {
        "frase": "El número de la derecha compara contra el resto: 100 es pagar como los demás, 108 es un 8% más.",
        "test": "el número de la derecha es «contra el resto»: A pagó 4.400 donde el resto 3.800, 115,8 (comoSeLee[2])"
      },
      {
        "frase": "Comparando por mes o por todo el período, el que compró en la semana cara no aparece pagando de más, porque cada venta va al lado del mercado de su semana. Ahí la plata se dice estimada.",
        "test": "con «el mismo mes», cada venta va contra el mercado de su semana: el que compró en la semana cara no parece que paga más (comoSeLee[4])"
      },
      {
        "frase": "Se compara el mismo producto en el mismo envase: el que lleva la caja de cubetas no aparece pagando más por eso.",
        "test": "lo mismo contra lo mismo es el producto en su envase, no la familia: el que lleva la caja de cubetas no «paga más» (comoSeLee[1])"
      },
      {
        "frase": "La moda de la semana es lo del medio de todas las filas de esa fruta en el Mercado Central, sin el «Prom.Esp.».",
        "test": "la moda de una fruta una semana es lo del medio de sus modas por kilo, sin el «Prom.Esp.»; el piso, el mínimo más bajo (comoSeLee[3])"
      },
      {
        "frase": "Lo que está en $0 (consignación sin liquidar) no entra en ningún precio. Si a un cliente le falta liquidar más de la mitad, su punto va hueco; con la mitad justa, no.",
        "test": "lo sin precio todavía no entra en ningún precio; con más de la mitad sin precio, el punto va hueco (comoSeLee[7] y [5])"
      },
      {
        "frase": "Lo que no tiene cargados los kilos por bulto no se puede comparar con el Mercado Central. La pantalla dice cuántos bultos son y que se cargan en «Kilos por bulto».",
        "test": "lo que no tiene kilos por bulto no se pone al lado del Mercado Central: se dice cuánto y dónde se carga (comoSeLee[7])"
      },
      {
        "frase": "«Debajo de lo más barato» son los kilos que se vendieron por debajo del precio más bajo que tuvo esa fruta en el Mercado Central esa semana.",
        "test": "debajo de lo más barato: los kilos vendidos por debajo del mínimo más bajo de esa fruta esa semana (comoSeLee[6])"
      },
      {
        "frase": "El margen de error es del 95%, como en todo el análisis. Un punto hueco es para no decidir todavía.",
        "test": "el margen de error es el de la base: 95%, semanas enteras, el piso de la cartera; firme o hueco (comoSeLee[5])"
      },
      {
        "frase": "Si en el Mercado Central entra una variedad cara, la línea de esa semana se corta: ese salto es del mercado, no de la cartera.",
        "test": "cuando cambia lo que vende el Mercado Central (entra una variedad cara), la línea se corta: ese salto es del mercado, no de la cartera"
      },
      {
        "frase": "Si no hay precios del Mercado Central de esas fechas, la pantalla dice qué botón apretar y qué período traer.",
        "test": "sin precios del Mercado Central: se dice qué apretar y qué período traer"
      },
      {
        "frase": "Con «Comparar: Clusters», cada fila es un cluster: el punto es lo que pagaron sus clientes y la rayita gris es lo que cobraron, por lo mismo, los clientes que no están en ese cluster.",
        "test": "con clusters: el punto es lo de sus clientes y la rayita gris lo que cobraron los clientes de afuera del cluster; ninguno contra sí mismo y cada renglón una vez",
        "ver": "V1166"
      },
      {
        "frase": "Si un cliente está en dos clusters, suma en los dos, pero nunca entra en «el resto» de ninguno de ellos: un cluster nunca se compara contra sí mismo, y en la cartera ese cliente cuenta una sola vez.",
        "test": "con clusters: el punto es lo de sus clientes y la rayita gris lo que cobraron los clientes de afuera del cluster; ninguno contra sí mismo y cada renglón una vez",
        "ver": "V1166"
      },
      {
        "frase": "Los clientes de un cluster no negocian juntos: por eso el margen de error de un cluster nunca es más angosto que el que tendrían sus clientes de a uno.",
        "test": "con clusters, el margen de error lleva el piso de la casualidad de los clientes",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», la cartera son los clientes de ese cluster: cada uno se compara contra los otros del mismo cluster, y los demás clientes no entran en ninguna cuenta.",
        "test": "con «Sólo los del cluster X»: la cartera son sus clientes y cada uno va contra los otros del cluster",
        "ver": "V1167"
      },
      {
        "frase": "Con «Comparar: Clusters» y «Contra: todos los demás clientes», la cartera son todos los clientes, también los de los clusters que sacaste arriba: sacar uno no cambia su nivel ni «La cartera semana a semana», y la pantalla lo dice.",
        "test": "V1168: con «Contra: todos», la cartera sigue siendo de todos los clientes, también los de los clusters sacados, y se dice",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», sacar un cluster de arriba tampoco les cambia el margen de error ni lo firme a los que quedan.",
        "test": "V1168: con «Contra: todos», sacar un cluster de arriba no les cambia el margen ni lo firme a los que quedan",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: sólo los clusters elegidos», la cartera son los clientes de los clusters elegidos, y cada cluster se compara contra los clientes de los otros clusters elegidos. La pantalla lo avisa.",
        "test": "V1168: con «Contra: sólo los clusters elegidos» y alguno sacado, se avisa que la cartera son los de los elegidos, y «el resto» se nombra así",
        "ver": "V1168"
      },
      {
        "frase": "Si queda un solo cluster elegido con remitos y no se lo puede comparar, la pantalla dice por qué: que nadie de afuera llevó lo mismo, que no tiene remitos en esas fechas, o que hay que elegir arriba otro cluster.",
        "test": [
          "V1168: con un solo cluster elegido que no se puede comparar, se dice su motivo y no que no hay nadie afuera",
          "V1168: con dos clusters elegidos y uno sin remitos, el vacío pide otro que tenga remitos, no «al menos dos»"
        ],
        "ver": "V1168"
      }
    ]
  },
  "lector": {
    "titulo": "Los precios del Mercado Central",
    "archivoTest": "test/sg_mcba.test.mjs",
    "frases": [
      {
        "frase": "Los precios se traen de la página del Mercado Central, que publica un ZIP de frutas por mes con una planilla por día. Se piden sólo los meses del período que elegís, y las hortalizas no se traen.",
        "test": "sólo se piden los meses del período; los que no están en la página se avisan y los que no empezaron, no"
      },
      {
        "frase": "Si el período cruza de un mes a otro, se traen los dos.",
        "test": "si un ZIP no baja (red caída, error del servidor o tarda de más), se avisa y lo de ese mes queda como estaba"
      },
      {
        "frase": "Si la página no tiene el ZIP de algún mes del período, te dice cuál falta (o qué tramo de meses). Los meses que todavía no empezaron no se piden ni se avisan.",
        "test": "sólo se piden los meses del período; los que no están en la página se avisan y los que no empezaron, no"
      },
      {
        "frase": "Sólo se guardan los días del período que elegís: si un ZIP trae planillas de antes o de después, quedan afuera, y lo que ya tenías guardado de esos días no se toca.",
        "test": "sólo entra lo del período: las planillas de antes y de después ni se guardan ni se avisan, y lo guardado de esos días no se toca"
      },
      {
        "frase": "Traer dos veces el mismo período no duplica nada: cada día se borra y se escribe entero de nuevo. Si el Mercado corrigió una planilla, queda la corregida.",
        "test": "traer dos veces lo mismo no duplica, y una planilla corregida reemplaza el día entero"
      },
      {
        "frase": "Se guarda cada renglón que tenga especie y algún precio. La fila «Prom.Esp.» (el promedio que calcula el Mercado) se guarda marcada, y la comparación no la usa. Un precio en 0 cuenta como «sin dato»: el granel, por ejemplo, no tiene precio por bulto.",
        "test": "qué filas se guardan: cada renglón con especie y precio, la «Prom.Esp.» marcada, y un 0 es «sin dato»"
      },
      {
        "frase": "Si falta la planilla de algún día hábil hasta ayer (un feriado o un día que el Mercado no publicó), te dice qué días son. Los sábados, los domingos y el día de hoy (en Buenos Aires) no cuentan.",
        "test": "los días hábiles sin planilla se avisan hasta ayer, y lo que no es planilla se nombra sólo si faltan días"
      },
      {
        "frase": "Si la página del Mercado no contesta, se prueba su otra dirección. Si tampoco contesta, sale el error y no se toca nada de lo guardado.",
        "test": "si la página no contesta, se informa y no se toca nada de lo guardado"
      },
      {
        "frase": "Si un ZIP no baja (se cayó la red, el servidor da error o pasan 30 segundos sin respuesta), te avisa y ese mes queda como estaba. Los otros meses se traen igual. Si la página tenía otro ZIP del mismo mes y ése sí bajó, el mes se trae de ahí y el aviso lo dice.",
        "test": "si un ZIP no baja (red caída, error del servidor o tarda de más), se avisa y lo de ese mes queda como estaba"
      },
      {
        "frase": "Si un ZIP o una planilla vienen rotos, o una planilla llega sin precios, te dice cuál es y esos días quedan como estaban.",
        "test": "un ZIP o una planilla rotos se avisan, y lo ya guardado de esos días no se toca"
      },
      {
        "frase": "Si alguien ya está trayendo precios, el segundo recibe un aviso para que espere a que termine.",
        "test": "dos traídas a la vez: la segunda espera su turno"
      },
      {
        "frase": "El estado dice cuántos días hay guardados, desde y hasta qué fecha y cuántas especies. También guarda la historia de las últimas 10 traídas, con el error si alguna falló.",
        "test": "estadoMcba: días, desde, hasta, especies, y la historia de lo que se trajo (con el error si lo hubo)"
      }
    ]
  },
  "pareto": {
    "titulo": "Pareto y clasificación ABC",
    "archivoTest": "test/sg_precios_h_pareto.test.mjs",
    "frases": [
      {
        "frase": "Cada barra es un cliente, del que más lleva al que menos. El largo es lo que lleva él del total, y cada barra arranca donde terminó la anterior, así que se va sumando hasta llegar al 100%.",
        "test": "cómo se lee 1: cada barra es un cliente, del que más lleva al que menos, y arranca donde terminó la anterior"
      },
      {
        "frase": "Los A son los que juntos llevan el 80% del volumen, contando al que cruza la línea. Los B son los que siguen hasta el 95%, y los C el resto. Si dos llevan lo mismo justo en el corte, quedan los dos en la clase de arriba.",
        "test": "cómo se lee 2: A hasta el 80% contando al que cruza la línea, B hasta el 95%, C el resto"
      },
      {
        "frase": "Los A son los mismos que la Matriz llama «grandes» cuando la línea está en «80% del volumen».",
        "test": "cómo se lee 2: los A son los mismos que la matriz llama «grandes» con «80% del volumen»"
      },
      {
        "frase": "El volumen valorizado pone cada bulto a lo que se pagó por ese mismo producto esa semana. La consignación sin liquidar cuenta igual, y pagar más caro no te hace más grande.",
        "test": "cómo se lee 3: el valorizado pone cada bulto a lo que valía esa semana; la consignación cuenta y pagar más no agranda"
      },
      {
        "frase": "Si mirás en kilos o en bultos y sumás frutas distintas, la pantalla te avisa. Para mezclar frutas usá «Valorizado».",
        "test": "sumar kilos o bultos de familias distintas se avisa; con valorizado no"
      },
      {
        "frase": "El color es cuánto paga contra los demás por lo mismo: rojo si paga menos, verde azulado si paga más, y más fuerte cuanto más se aleja. Si la barra está hueca, no decidas con ella todavía. Si es gris, no hay precio para comparar.",
        "test": "cómo se lee 4: el color es el precio comparable contra los demás; rojo menos, verde azulado más, más intenso más lejos; hueca no decidir"
      },
      {
        "frase": "En el cruce, cada cliente cae en «paga menos» (menos de 97), «parecido» (de 97 a 103) o «paga más» (más de 103), según el número que se ve con un decimal.",
        "test": "cómo se lee 5: los tramos son menos de 97, de 97 a 103 y más de 103, con el número como se muestra"
      },
      {
        "frase": "En cada fila del cruce está la clase entera contra las otras dos: lo que pagaron los A contra lo que habrían pagado al precio de los B y los C, por lo mismo. Lo que todavía no tiene precio no entra en esa cuenta.",
        "test": "cuenta a mano 1: valorizado con consignación, índices y la clase contra la otra, sin lo que no tiene precio"
      },
      {
        "frase": "Las notas nombran a los A que pagan menos (revisar descuentos), a los C que pagan menos (alinear el precio o dejarlos) y a los C que pagan más (hacerlos crecer). Sólo nombran a los que tienen base para decirlo.",
        "test": "las notas del cruce: A que pagan menos (revisar descuentos), C que pagan menos y C que pagan más, sólo con los sólidos"
      },
      {
        "frase": "«Es como depender de N clientes» quiere decir que tu cartera depende de pocos tanto como una de N clientes del mismo tamaño. Cuanto más chico el número, más dependés de pocos.",
        "test": "cómo se lee 6: «es como depender de N clientes» es 1 ÷ la suma de las partes al cuadrado; cuanto más chico, más depende de pocos"
      },
      {
        "frase": "Un cliente puede ser A en una fruta y C en otra: la tabla de letras muestra la clase de cada uno en cada fruta.",
        "test": "por familia: un cliente puede ser A en una fruta y C en otra, y la tabla de letras lo muestra"
      },
      {
        "frase": "Cambiar «Comparar en» (día, semana, mes) cambia el precio, nunca el tamaño ni las clases.",
        "test": "cuenta a mano 2: el raro queda fuera del precio y dentro del volumen; la clase cambia con el momento"
      },
      {
        "frase": "Mide tamaño, no ganancia. Un clic en una barra, en un punto o en un nombre abre la ficha del cliente.",
        "test": "cómo se lee 7: mide tamaño, no ganancia; un clic en una barra, un punto o un nombre abre la ficha"
      },
      {
        "frase": "Con «Comparar: Clusters», cada barra es un cluster con el volumen de todos sus clientes, y «Sin cluster» junta a los que no están en ninguno. Su color es el precio contra los clientes de afuera del cluster.",
        "test": "con clusters: cada barra es un cluster con lo de sus clientes, y su precio es contra los clientes de afuera",
        "ver": "V1166"
      },
      {
        "frase": "Si los clusters elegidos comparten algún cliente, la escalera pasaría del 100% y no se dibuja: la pantalla te dice qué clusters se pisan y cuántos clientes comparten, y muestra cada cluster por su lado. Para verlo como Pareto, elegí clusters que no compartan clientes.",
        "test": "con clusters que comparten un cliente: no se dibuja la escalera, se dice cuáles se pisan y cuántos clientes comparten",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», la escalera es la de los clientes de ese cluster: el 100% es lo del cluster, y cada uno se compara contra los otros del mismo cluster.",
        "test": "con «Sólo los del cluster X»: la escalera es la de sus clientes, el 100% es lo del cluster y cada uno se compara contra los otros del cluster",
        "ver": "V1167"
      },
      {
        "frase": "Si todavía no armaste ningún cluster, la pantalla te avisa que no hay clusters y que mientras tanto compares por clientes.",
        "test": "con clusters y ninguno armado, se dice que todavía no hay clusters; con clusters armados, la herramienta los sabe comparar",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Clusters», si los clusters elegidos arriba no tienen remitos en lo que se mira, la pantalla lo dice (en singular si es uno solo) y pide elegir otros arriba, o probar otras fechas.",
        "test": "V1168: con clusters, si el único elegido no tiene remitos, el título va en singular y pide elegir otro",
        "ver": "V1168"
      }
    ]
  },
  "ficha": {
    "titulo": "Ficha del cliente",
    "archivoTest": "test/sg_precios_h_ficha.test.mjs",
    "frases": [
      {
        "frase": "Cada barra es un producto y sale de 100, que es lo que pagaron los demás clientes por lo mismo en el mismo momento, sin contarlo a él. Si la barra va a la derecha (verde azulado), paga más que los demás; si va a la izquierda (roja), paga menos.",
        "test": "cada barra sale de 100: a la derecha verde azulado si paga más, a la izquierda roja si paga menos, y abajo «todos sus productos» (comoSeLee[0] y [1])"
      },
      {
        "frase": "En la tabla, «Su precio» es lo que pagó él por bulto en lo que se pudo comparar, y «Los demás» lo que pagaron los otros por el mismo bulto, pesado con los bultos que llevó él cada semana. Uno dividido el otro da el índice. En la fila «Todos sus productos» esos dos precios van con «—», porque no se promedia el precio por bulto de productos distintos.",
        "test": [
          "producto por producto, a mano: su precio, el de los demás sin él y pesado con SUS bultos, el índice y la plata (comoSeLee[0], [1] y [2])",
          "la cuenta a mano, otros dos casos: lo que manda el total, lo no comparado fuera de su precio, «contra cuántos» sólo con precio, y el mismo mes contra los elegidos"
        ]
      },
      {
        "frase": "La plata de más o de menos de cada producto es lo que pagó contra lo que habría pagado a precio de los demás. Sumada da la del cliente, y el índice de «Todos sus productos» es el mismo número que muestra la matriz.",
        "test": "la plata de los productos suma exacto la del cliente y el índice de «todos sus productos» es el de la matriz, en cualquier momento y contra quien sea (comoSeLee[1])"
      },
      {
        "frase": "Una barra hueca quiere decir «todavía no decidir con esto». Puede ser poca base (menos de 20 bultos o de 3 semanas comparadas), más de la mitad sin precio todavía, o una diferencia que cabe en el margen de error del 95%.",
        "test": "cuánto creerle a cada producto: el margen de la base con su semilla, poca base con menos de 20 bultos o de 3 semanas, provisorio con más de la mitad sin precio, y hueco si no se decide (comoSeLee[3])"
      },
      {
        "frase": "Abajo, «Semana por semana» junta todos sus productos contra los demás, semana por semana. Un punto hueco es una semana con menos de 20 bultos comparados o con más de la mitad sin precio todavía (en la tabla dice «poca base» o «provisorio»), y en la semana en que no hubo con qué comparar la línea se corta.",
        "test": [
          "semana por semana: todos sus productos juntos contra los demás, punto hueco con menos de 20 bultos, y la línea se corta donde no hubo con qué comparar (comoSeLee[4])",
          "semana por semana: la semana con más de la mitad sin precio va hueca y dice «provisorio», como el cliente entero (comoSeLee[4])"
        ]
      },
      {
        "frase": "Lo que todavía está sin precio (consignación sin liquidar) cuenta en el volumen pero nunca en el precio.",
        "test": "lo sin precio todavía cuenta en el volumen y nunca en el precio (comoSeLee[5])"
      },
      {
        "frase": "Si el cliente tiene precios raros (más del triple o menos de un tercio de lo que se pagó por lo mismo esa semana), la ficha avisa cuántos bultos SUYOS quedaron afuera del precio. Los raros de otros clientes no se avisan en su ficha.",
        "test": "los precios raros los cuenta la ficha (avisaRaros): sólo los del cliente, con la regla, y el catálogo no repite el suyo"
      },
      {
        "frase": "Lo que no se pudo comparar está en la tabla con su motivo. Si se compara «Contra: sólo los clientes elegidos» y el cliente no está elegido, la ficha dice «No se lo compara».",
        "test": "el motivo de lo que no se compara es LA razón, y con «sólo los elegidos» el que no está elegido no se compara (comoSeLee[5] y [6])"
      },
      {
        "frase": "La ficha mira lo mismo que la pantalla: las fechas, la familia y el producto elegidos, si se compara el mismo día, la misma semana o el mismo mes, y contra quién.",
        "test": "mira lo mismo que la pantalla: las fechas, la familia, el producto, el momento y contra quién (comoSeLee[6])"
      },
      {
        "frase": "El mismo producto en otra caja es otra barra. La misma caja escrita distinto («CAJA 5 KG.» y «CAJA CARTON 5KG») se toma como la misma, y se muestra como la escribió más veces.",
        "test": [
          "el mismo producto en otro envase es otra barra, y el mismo envase escrito distinto es el mismo (comoSeLee[0])",
          "lo que la revisión encontró sin clavar: el piso por producto Y envase, el envase más llevado, el mes salteado, el orden de lo no comparado, el raro de los demás por mes y el volumen"
        ]
      },
      {
        "frase": "En el dibujo entran los 15 productos con más plata en juego, con el que más paga arriba. El resto está en la tabla, y el dibujo dice cuántos quedaron afuera.",
        "test": "los productos del dibujo: los 15 de más plata en juego, ordenados por índice, y el resto se dice (comoSeLee[0])"
      },
      {
        "frase": "Debajo del dibujo dice en qué productos paga más de más y más de menos, con la plata primero, y contra cuántos clientes se lo comparó (sólo los que tenían precio).",
        "test": [
          "las notas dicen dónde paga de más y de menos, con la plata primero, y contra qué se comparó",
          "la cuenta a mano, otros dos casos: lo que manda el total, lo no comparado fuera de su precio, «contra cuántos» sólo con precio, y el mismo mes contra los elegidos"
        ]
      },
      {
        "frase": "Un clic en un cluster abre su ficha: arriba dice cuántos clientes tiene, y va producto por producto contra los clientes de afuera del cluster.",
        "test": "ficha de un cluster: dice que es un cluster y cuántos clientes tiene, y va producto por producto contra los de afuera",
        "ver": "V1166"
      },
      {
        "frase": "En «Sus clientes» ves cuánto pesa cada uno en el volumen del cluster y cuánta plata pone de más o de menos. La de todos suma la del cluster.",
        "test": "ficha de un cluster: dice qué clientes del cluster pesan más, y su plata suma la del cluster",
        "ver": "V1166"
      },
      {
        "frase": "Que sus clientes se compensen entre ellos no hace más firme a un cluster: su margen de error nunca es más chico que lo que permite el vaivén de cada cliente.",
        "test": "ficha de un cluster: no queda más firme que lo que permite el vaivén de sus clientes",
        "ver": "V1166"
      },
      {
        "frase": "Con «Comparar: Adentro de un cluster», la ficha de un cliente lo compara con los otros del mismo cluster. Si el cliente no está en ese cluster, dice «No se lo compara».",
        "test": "ficha adentro de un cluster («Sólo los del cluster X»): cada cliente contra los otros del mismo cluster",
        "ver": "V1167"
      },
      {
        "frase": "Con «Comparar: Clusters» y «Contra: sólo los clusters elegidos», la ficha de un cluster que no está elegido arriba dice «No se lo compara».",
        "test": "V1168: la ficha de un cluster que no está elegido arriba, con «Contra: sólo los clusters elegidos», dice «No se lo compara»",
        "ver": "V1168"
      },
      {
        "frase": "Con «Contra: todos los demás clientes», la ficha de un cluster da lo mismo esté elegido arriba o no, y sacar otros clusters no le cambia el margen de error.",
        "test": "V1168: con «Contra: todos», la ficha de un cluster da lo mismo con o sin los otros elegidos arriba, margen incluido",
        "ver": "V1168"
      }
    ]
  }
};

test('cada herramienta terminada tiene su sección en el manual, con su título y su pregunta', () => {
  const cat = CAT.catalogo();
  for (const h of cat.herramientas.filter((x) => !x.pendiente && x.id !== 'matriz')) {
    assert.ok(AFIRMACIONES[h.id], h.id + ': terminada y sin sección en el manual');
    const sec = seccion(h.titulo);
    assert.ok(sec, h.id + ': el manual no tiene la sección «' + h.titulo + '»');
    if (h.grupo !== 'oculta') assert.ok(sec.includes(enFuente(h.pregunta)), h.id + ': falta la pregunta de la herramienta');
  }
});

test('cada frase está en la sección de SU herramienta, y el test que la clava existe', () => {
  for (const [id, x] of Object.entries(AFIRMACIONES)) {
    const sec = seccion(x.titulo);
    assert.ok(sec, id + ': sin sección');
    const src = fs.readFileSync(path.join(RAIZ, x.archivoTest), 'utf8');
    for (const f of x.frases) {
      const ver = f.ver ? '<span class="ver">' + f.ver + '</span> ' : '';
      assert.ok(sec.includes("+ '<li>" + ver + enFuente(f.frase) + "</li>'"), id + ': el manual ya no dice «' + f.frase.slice(0, 70) + '…»');
      // Una afirmación puede estar clavada por más de un test: tienen que estar todos.
      for (const n of [].concat(f.test)) {
        const hay = ['test(', 't('].some((p) => ["'", '"', '`'].some((q) => src.includes(p + q + n + q)));
        assert.ok(hay, id + ': no existe el test «' + n.slice(0, 80) + '» en ' + x.archivoTest);
      }
    }
  }
});

test('ninguna frase del manual de las herramientas tiene jerga ni el nivel viejo', () => {
  for (const [id, x] of Object.entries(AFIRMACIONES)) {
    for (const f of x.frases) {
      assert.ok(!/\b(celda|percentil|bootstrap|outlier|Paasche|Laspeyres|IC)\b/i.test(f.frase), id + ': jerga en «' + f.frase.slice(0, 60) + '»');
      assert.ok(!/90 ?%|9 de cada 10/.test(f.frase), id + ': nivel viejo en «' + f.frase.slice(0, 60) + '»');
    }
  }
});
