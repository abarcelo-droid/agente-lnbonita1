// ─────────────────────────────────────────────────────────────────────────────
// ESCRIBIR LOS CENTAVOS NO MULTIPLICA EL IMPORTE POR CIEN (V1179)
//
// El casillero del importe se formatea mientras se escribe y después de cada tecla reubica el cursor contando los
// dígitos que tenía antes. La coma no la contaba: recién escrita, el cursor volvía a quedar ANTES de ella y los centavos
// entraban en los pesos. 125000,50 quedaba en 12.500.050, y así se guardaba. Con el punto del teclado numérico, igual.
//
// Acá se ESCRIBE: un casillero de mentira que mete cada tecla donde está el cursor, como el navegador, y la función de
// verdad después de cada una. Mirar que el código cuente la coma no sirve: lo que importa es con qué importe se queda.
// ─────────────────────────────────────────────────────────────────────────────
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.LNB_RAIZ || join(dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = readFileSync(join(RAIZ, 'src/panel.html'), 'utf8').replace(/\r\n/g, '\n');

function fuente(nombre) {
  const i = PANEL.indexOf('\nfunction ' + nombre + '(');
  assert.ok(i >= 0, 'no está la función ' + nombre);
  const f = PANEL.indexOf('\n}', i);
  return PANEL.slice(i, f + 2);
}

// `event` es el del navegador: la función lo mira para saber qué se escribió. Los tipos y los datos de acá abajo son los
// que manda Chrome, anotados de un Chrome de verdad.
const NUEVAS = ['spMontoEntero', 'spMontoArmado'];
const doc = { activeElement: null };
const m = new Function('Event', 'document', 'var event = null;' + ['spMontoFormatear', ...NUEVAS, 'spMontoValor', 'spMontoTexto'].filter(n => !NUEVAS.includes(n) || PANEL.includes('function ' + n + '(')).map(fuente).join('\n')
  + '\nreturn { formatear: function(inp, ev) { event = ev; spMontoFormatear(inp); event = null; }, valor: spMontoValor, texto: spMontoTexto };')(
  class { constructor(type) { this.type = type; } }, doc);

function casillero(valor) {
  const oyen = {};
  const inp = {
    value: valor || '', selectionStart: (valor || '').length, selectionEnd: (valor || '').length,
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; },
    addEventListener(tipo, f) { assert.ok(!oyen[tipo], 'queda escuchando dos veces'); oyen[tipo] = f; },
    dispatchEvent(e) { if (e.type === 'input') { c.avisos++; m.formatear(inp, e); } },
  };
  const cambia = (desde, hasta, txt, ev) => {
    txt = txt.replace(/\n/g, '');                    // un casillero es de un solo renglón
    inp.value = inp.value.slice(0, desde) + txt + inp.value.slice(hasta);
    inp.setSelectionRange(desde + txt.length, desde + txt.length);
    m.formatear(inp, ev);
    return c;
  };
  const c = {
    inp, avisos: 0,
    // Se entra al casillero: el navegador avisa una vez, antes de la primera tecla.
    tocar() { m.formatear(inp, { type: 'focus' }); return c; },
    salir() { oyen.blur(); return c; },
    // A mirar la factura en otra ventana, y de vuelta: el navegador avisa lo mismo que al salir, pero sigue siendo el activo.
    otraVentana(mientras) { doc.activeElement = inp; oyen.blur(); if (mientras) inp.value = mientras; m.formatear(inp, { type: 'focus' }); doc.activeElement = null; return c; },
    entra(txt, tipo, mas) { return cambia(inp.selectionStart, inp.selectionEnd, txt, { inputType: tipo, data: txt, ...mas }); },
    escribir(txt) { for (const t of txt) c.entra(t, 'insertText'); return c; },
    pegar(txt) { return c.entra(txt, 'insertFromPaste'); },
    borrar(n = 1) {
      for (let i = 0; i < n; i++) {
        const a = inp.selectionStart, b = inp.selectionEnd;
        if (!b) break;
        cambia(a === b ? a - 1 : a, b, '', { inputType: 'deleteContentBackward', data: null });
      }
      return c;
    },
    suprimir() {
      const a = inp.selectionStart, b = inp.selectionEnd;
      return cambia(a, a === b ? a + 1 : b, '', { inputType: 'deleteContentForward', data: null });
    },
    cortar() { return cambia(inp.selectionStart, inp.selectionEnd, '', { inputType: 'deleteByCut', data: null }); },
    cursor(p) { inp.setSelectionRange(p, p); return c; },
    marcar(a, b) { inp.setSelectionRange(a, b === undefined ? inp.value.length : b); return c; },
    // La ventana se vuelve a abrir: el casillero es el mismo, le ponen otro importe y se lo toca.
    abrir(v) { inp.value = v; return c.cursor(v.length).tocar(); },
    // Un teclado que arma el número antes de entregarlo: los pasos son cómo va quedando el casillero, y el «|» el cursor.
    armando(...pasos) {
      oyen.compositionstart();
      for (const paso of pasos) {
        const t = paso.replace('|', '');
        inp.value = t; c.cursor(paso.includes('|') ? paso.indexOf('|') : t.length);
        m.formatear(inp, { inputType: 'insertCompositionText', data: t, isComposing: true });
        assert.equal(inp.value, t, 'lo tocó en el medio');
      }
      oyen.compositionend(); return c;
    },
    get ve() { return inp.value; },
    get guarda() { return m.valor(inp.value); },
    // Con el cursor marcado: «125.000,|50».
    get conCursor() { return inp.value.slice(0, inp.selectionStart) + '|' + inp.value.slice(inp.selectionStart); },
  };
  return c.tocar();
}

const IMPORTES = [
  ['125000,50', '125.000,50', 125000.5],
  ['4230000,33', '4.230.000,33', 4230000.33],
  ['1234567,89', '1.234.567,89', 1234567.89],
  ['45320000,5', '45.320.000,5', 45320000.5],
  ['999,99', '999,99', 999.99],
  ['1250,05', '1.250,05', 1250.05],
  ['12,5', '12,5', 12.5],
  ['0,75', '0,75', 0.75],
  ['999999999999,99', '999.999.999.999,99', 999999999999.99],
];

test('los centavos escritos con coma quedan como centavos', () => {
  for (const [tecleado, ve, guarda] of IMPORTES) {
    const c = casillero().escribir(tecleado);
    assert.equal(c.ve, ve, 'se escribió ' + tecleado);
    assert.equal(c.guarda, guarda, 'se escribió ' + tecleado);
  }
});

test('con el punto del teclado numérico, igual', () => {
  for (const [tecleado, ve, guarda] of IMPORTES) {
    const c = casillero().escribir(tecleado.replace(',', '.'));
    assert.equal(c.ve, ve, 'se escribió ' + tecleado.replace(',', '.'));
    assert.equal(c.guarda, guarda);
  }
});

test('quien pone los puntos de los miles a mano llega al mismo importe', () => {
  for (const [tecleado, ve, guarda] of [
    ['1.250.000', '1.250.000', 1250000],
    ['1.250.000,50', '1.250.000,50', 1250000.5],
    ['12.500', '12.500', 12500],
    ['125.000', '125.000', 125000],
    ['125.333.000,55', '125.333.000,55', 125333000.55],
    ['1.000.000.000', '1.000.000.000', 1000000000],
    // Los miles a mano y los centavos también con punto.
    ['1.250.000.50', '1.250.000,50', 1250000.5],
    // Los millones con apóstrofo, como se escribe a mano.
    ["1'250.000", '1.250.000', 1250000], ["12'500.000,50", '12.500.000,50', 12500000.5], ["1'250'000", '1.250.000', 1250000],
  ]) {
    const c = casillero().escribir(tecleado);
    assert.equal(c.ve, ve, 'se escribió ' + tecleado);
    assert.equal(c.guarda, guarda);
  }
});

test('sin centavos, lo mismo de siempre', () => {
  for (const [tecleado, ve] of [['5', '5'], ['950', '950'], ['1250', '1.250'], ['125333000', '125.333.000'], ['007', '7'], ['', '']]) {
    assert.equal(casillero().escribir(tecleado).ve, ve, 'se escribió ' + tecleado);
  }
});

test('en cada tecla, lo que se ve es el importe que se lleva escrito', () => {
  // Cuentas al azar, pero siempre las mismas: el error no estaba en un número en especial.
  let s = 20270101;
  const azar = (n) => { s = (s * 1103515245 + 12345) % 2147483648; return s % n; };
  for (let k = 0; k < 400; k++) {
    const ent = String(1 + azar(10 ** (1 + azar(9)))), dec = String(azar(100)).padStart(2, '0');
    for (const sep of [',', '.']) {
      const c = casillero();
      c.escribir(ent);
      assert.equal(c.guarda, Number(ent));
      c.escribir(sep);
      assert.equal(c.guarda, Number(ent), 'escribir «' + sep + '» cambió el importe: ' + ent);
      c.escribir(dec[0]);
      assert.equal(c.guarda, Number(ent + '.' + dec[0]), ent + sep + dec[0]);
      c.escribir(dec[1]);
      assert.equal(c.guarda, Number(ent + '.' + dec), ent + sep + dec);
      assert.equal(c.ve, m.texto(Number(ent + '.' + dec)) + (dec === '00' ? ',00' : ''), 'se ve como el panel muestra ese importe');
    }
  }
});

test('más de dos decimales no corren la coma', () => {
  assert.equal(casillero().escribir('1250,505').ve, '1.250,50');
  assert.equal(casillero().escribir('1250,50,7').ve, '1.250,50');
  assert.equal(casillero().escribir('1250,5.').ve, '1.250,5', 'un punto después de la coma no es nada');
  assert.equal(casillero().escribir('1250,5.07').ve, '1.250,50', 'ni corre lo que sigue');
});

test('con el punto, una cifra de más sobra: son miles sólo si adelante hay de una a tres', () => {
  for (const [tecleado, ve] of [
    ['125000.505', '125.000,50'], ['4600.505', '4.600,50'], ['0.125', '0,12'], ['0.050', '0,05'], ['.50', ',50'], ['.505', ',50'],
    ['1250..50', '1.250,50'], ['1250.,50', '1.250,50'], ['950.505', '950.505'], ['125.000.505', '125.000.505'],
    // Con una coma escrita, la coma es ésa: lo que venga con punto después no la discute.
    ['950,5.07', '950,50'], ['950.,505', '950,50'],
  ]) assert.equal(casillero().escribir(tecleado).ve, ve, 'se escribió ' + tecleado);
  assert.equal(casillero().escribir('.50').guarda, 0.5);
  // Ya son miles: borrar la última saca esa cifra, como si se hubieran escrito sin el punto.
  const c = casillero().escribir('950.505').borrar();
  assert.equal(c.ve, '95.050');
  assert.equal(c.escribir('7').ve, '950.507');
  assert.equal(casillero().escribir('50.000').borrar().ve, '5.000', 'sobraba un cero');
  assert.equal(casillero().escribir('50.000').cursor(4).borrar().conCursor, '5.0|00');
  assert.equal(casillero().escribir('1.250.000').borrar().escribir('5').ve, '1.250.005');
  // Una cifra metida en el medio de los centavos no los hace miles, ni los centavos vueltos a escribir.
  assert.equal(casillero().escribir('950.55').cursor(5).escribir('5').ve, '950,55');
  assert.equal(casillero().escribir('950.50').marcar(4).escribir('505').ve, '950,50');
  // Borrar todo es borrar todo.
  assert.equal(casillero().escribir('950.505').marcar(0).borrar().ve, '');
});

test('con los puntos de los miles puestos a mano se puede corregir una cifra y seguir', () => {
  // La cifra de más se borra, se pisa o se corta; y mientras tanto se puede ir a mirar la factura y volver.
  assert.equal(casillero().escribir('203.4903').borrar().escribir('.000').ve, '203.490.000');
  assert.equal(casillero().escribir('1.2500').borrar().escribir('.000').ve, '1.250.000');
  assert.equal(casillero().escribir('1.259').marcar(4).escribir('0.000').ve, '1.250.000');
  assert.equal(casillero().escribir('1.250.999').marcar(5).escribir('.000').ve, '1.250.000');
  assert.equal(casillero('1.250.000').marcar(5).escribir('.500').ve, '1.250.500');
  assert.equal(casillero('1.250.000').marcar(5).cortar().pegar('.000').ve, '1.250.000', 'cortar y volver a pegar lo mismo');
  assert.equal(casillero().escribir('1.250.000').marcar(6).pegar('500').ve, '1.250.500');
  assert.equal(casillero().escribir('1.250.01').borrar().escribir('00').ve, '1.250.000');
  assert.equal(casillero().escribir('1.250').otraVentana().escribir('.000').ve, '1.250.000');
  assert.equal(casillero().escribir('1.250.0').otraVentana().escribir('00').ve, '1.250.000');
  assert.equal(casillero().escribir('1.250').salir().tocar().escribir('.000').ve, '1.250.000');
  assert.equal(casillero().pegar('1.250').escribir('.000').ve, '1.250.000');
  assert.equal(casillero('1.250').escribir('.000').ve, '1.250.000', 'el importe ya estaba, con sus puntos a la vista');
  // Escrito de corrido, el panel le puso los puntos: escribir encima del final con puntos es seguir con ésos.
  assert.equal(casillero().escribir('1250000').marcar(2).escribir('300.000').ve, '1.300.000');
  assert.equal(casillero().escribir('1250000').marcar(5).escribir('.500').ve, '1.250.500');
  assert.equal(casillero().escribir('1250000').marcar(5).borrar().escribir('.500').ve, '1.250.500');
  // Y los centavos también siguen andando.
  assert.equal(casillero().escribir('1250000').marcar(5).escribir('.50').ve, '1.250,50');
  assert.equal(casillero().escribir('1.2500').borrar().escribir('.50').ve, '1.250,50');
  assert.equal(casillero('1.250').escribir('.50').ve, '1.250,50');
  assert.equal(casillero('0').escribir('.505').ve, '0,50');
  assert.equal(casillero().escribir('950.50').marcar(0, 3).borrar().escribir('12').cursor(5).escribir('5').ve, '12,50', 'se cambiaron los pesos: los centavos ya estaban');
  // Borrado todo, no queda nada de antes: 4600.505 no son miles.
  assert.equal(casillero().escribir('1.250').marcar(0).borrar().escribir('4600.505').ve, '4.600,50');
  assert.equal(casillero().escribir('1.250').marcar(0).escribir('4600.505').ve, '4.600,50');
  assert.equal(casillero('1.250').marcar(0).pegar('4600').escribir('.505').ve, '4.600,50');
});

test('cambiar sólo los pesos deja los centavos que había', () => {
  const pesos = (v) => v.indexOf(',');
  for (const [habia, nuevos, queda] of [
    ['125.000,50', '98.500', '98.500|,50'], ['1.250.000,50', '1.000.000', '1.000.000|,50'], ['12.500,50', '13.800', '13.800|,50'],
    ['6.077.200,5', '6.140.101', '6.140.101|,5'], ['125.000,50', '98500', '98.500|,50'], ['125.000,50', '850', '850|,50'],
  ]) {
    assert.equal(casillero(habia).marcar(0, pesos(habia)).escribir(nuevos).conCursor, queda, 'pisando los pesos de ' + habia);
    assert.equal(casillero(habia).cursor(pesos(habia)).borrar(pesos(habia)).escribir(nuevos).conCursor, queda, 'borrándolos de a uno');
    assert.equal(casillero(habia).marcar(0, pesos(habia)).pegar(nuevos).conCursor, queda, 'pegando ' + nuevos);
  }
  // Con dos cifras detrás del punto, son los centavos nuevos.
  assert.equal(casillero('125.000,50').marcar(0, 7).escribir('98.75').ve, '98,75');
  assert.equal(casillero('125.000,50').marcar(0, 7).escribir('98500.75').ve, '98.500,75');
});

test('corregir en el medio deja el cursor donde se estaba escribiendo', () => {
  const c = casillero('1.234.567,89').cursor(1).escribir('9');
  assert.equal(c.conCursor, '19|.234.567,89');
  assert.equal(c.escribir('0').conCursor, '190|.234.567,89');
  // Entre la coma y los decimales.
  assert.equal(casillero('1.234,50').cursor(6).escribir('7').conCursor, '1.234,7|5');
  // Una coma puesta en el medio parte ahí.
  assert.equal(casillero('1.234').cursor(3).escribir(',').conCursor, '12,|34');
  // Delante de la coma que ya está, la coma y el punto pasan a los centavos; y una segunda coma no corre el cursor.
  for (const sep of [',', '.']) {
    assert.equal(casillero('1.250,00').cursor(5).escribir(sep).conCursor, '1.250,|00', 'con «' + sep + '»');
    assert.equal(casillero('1.250,57').cursor(7).escribir(sep).conCursor, '1.250,5|7', 'con «' + sep + '»');
  }
  // Un punto en el medio de los pesos no es la coma: no se lleva lo que sigue. Delante de las últimas dos cifras, sí.
  assert.equal(casillero('1.234.567').cursor(5).escribir('.').ve, '1.234.567');
  assert.equal(casillero('12.500.050').cursor(8).escribir('.').conCursor, '125.000,|50');
  // Un cero adelante sobra, y el cursor no se corre por él.
  assert.equal(casillero('950').cursor(0).escribir('0').conCursor, '|950');
  // Cambiar la primera cifra de un importe redondo no se lleva los ceros.
  assert.equal(casillero('1.000.000').cursor(0).suprimir().escribir('2').ve, '2.000.000');
  // Borrar lo de adelante deja el cursor adelante.
  assert.equal(casillero('1.234.567').marcar(0, 2).suprimir().conCursor, '|234.567');
  // Suprimir pasa por encima de los puntos: no se queda trabado delante de uno.
  const s = casillero('1.250.000').cursor(1).suprimir();
  assert.equal(s.conCursor, '1.|250.000');
  assert.equal(s.suprimir().suprimir().conCursor, '1|0.000');
  assert.equal(casillero('1.250.000').cursor(2).borrar().conCursor, '1|.250.000', 'ni Retroceso detrás');
});

test('los ceros que quedan adelante al borrar la primera cifra se van al salir', () => {
  const c = casillero().escribir('10500').cursor(0).suprimir();
  assert.equal(c.ve, '0.500');
  assert.equal(c.guarda, 500);
  assert.equal(c.salir().ve, '500');
  assert.equal(c.guarda, 500, 'salir no cambia el importe');
  for (const v of ['0,50', '0', '', '1.250,50', ',5']) assert.equal(casillero(v).salir().ve, v);
  assert.equal(casillero('000.000,75').salir().ve, '0,75');
  assert.equal(casillero().escribir('10500').cursor(0).suprimir().otraVentana().escribir('2').ve, '20.500', 'mirar otra ventana no es salir');
});

test('borrar las últimas cifras no convierte en centavos lo que se escriba después', () => {
  for (const como of ['borrar', 'suprimir', 'cortar']) {
    const c = casillero().escribir('125000').marcar(4)[como]();
    assert.equal(c.ve, '125', 'apareció una coma que nadie escribió (' + como + ')');
    assert.equal(c.escribir('50').ve, '12.550', como);
    assert.equal(casillero().escribir('1250').marcar(2)[como]().escribir('5').ve, '15', como);
  }
  // Ni lo que se pegue encima: 125.50 es lo que queda a la vista un instante, no lo que se pegó.
  assert.equal(casillero().escribir('125000').marcar(4).pegar('50').ve, '12.550');
  // Pegado sobre todo el importe sí es un importe nuevo, aunque a la vista quede el mismo texto.
  assert.equal(casillero().escribir('125000').marcar(0).pegar('125.50').ve, '125,50');
});

test('borrar anda como siempre, también sobre la coma', () => {
  const c = casillero().escribir('125000,50');
  assert.equal(c.borrar().ve, '125.000,5');
  assert.equal(c.borrar().ve, '125.000,');
  assert.equal(c.borrar().ve, '125.000');
  assert.equal(c.borrar().ve, '12.500');
  assert.equal(c.escribir(',75').ve, '12.500,75', 'después de borrar se puede volver a escribir los centavos');
  assert.equal(casillero('1.234').borrar().ve, '123', 'borrar la última cifra no convierte el punto de los miles en coma');
  // Con la coma escrita como punto: borrar y volver a escribir sigue siendo decimal, y recién a la tercera son miles.
  const p = casillero().escribir('950.50').borrar();
  assert.equal(p.ve, '950,5');
  assert.equal(p.escribir('7').ve, '950,57');
  assert.equal(p.borrar(3).ve, '950');
  assert.equal(p.escribir(',123').ve, '950,12', 'escrita con coma, la tercera cifra sobra: no son miles');
});

test('al volver a abrir la ventana, la coma de antes no cuenta', () => {
  // El casillero es el mismo y viene de un «950.50» escrito con punto: también si le ponen el mismo importe.
  for (const [cargado, ve] of [['950,50', '950,50'], ['1.250,50', '1.250,50']]) {
    assert.equal(casillero().escribir('950.50').abrir(cargado).escribir('7').ve, ve, 'los centavos que vinieron cargados se tomaron por miles');
  }
  assert.equal(casillero().escribir('950.50').abrir('').escribir('81,255').ve, '81,25');
  // Y el primer punto después de abrir vale, aunque el importe lo haya puesto el panel.
  assert.equal(casillero('950').escribir('.5').ve, '950,5');
  assert.equal(casillero('1.250').escribir('.5').ve, '1.250,5');
});

test('entrar al casillero no toca nada: con Tab queda todo marcado, y lo que se escribe lo reemplaza', () => {
  const c = casillero('125.000').marcar(0).tocar();
  assert.deepEqual([c.ve, c.inp.selectionStart, c.inp.selectionEnd], ['125.000', 0, 7]);
  assert.equal(c.escribir('950.5').ve, '950,5');
});

test('un teclado que arma el número antes de entregarlo no lo repite, ni toma por centavos los puntos que ya estaban', () => {
  const letras = (txt) => [...txt].map((_, k) => txt.slice(0, k + 1));
  for (const [txt, ve] of [['1250000', '1.250.000'], ['125000.5', '125.000,5'], ['125000,50', '125.000,50'], ['1.250.000', '1.250.000'], ['950.505', '950.505']]) {
    const c = casillero().armando(...letras(txt));
    assert.equal(c.ve, ve, 'se armó ' + txt);
    assert.equal(c.avisos, 1, 'los demás no se enteran del importe nuevo');
  }
  // Sobre un importe que ya estaba: el teclado toma todo el casillero como lo que está armando.
  for (const [habia, pasos, conCursor] of [
    ['1.250', ['1.2505'], '12.505|'], ['1.250', ['1.25'], '125|'], ['1.250', ['1.250.', '1.250.5', '1.250.50'], '1.250,50|'],
    ['12.345,67', ['12.345,6', '12.345,68'], '12.345,68|'], ['1.050.000', ['050.000'], '050.000|'], ['1.250', ['300'], '300|'], ['125.000', [''], '|'],
  ]) assert.equal(casillero(habia).armando(...pasos).conCursor, conCursor, habia + ' → ' + pasos.at(-1));
  assert.equal(casillero('50.000').armando('50.0000', '50.00000', '50.000000').conCursor, '50.000.000|', 'lo que agrega es igual a lo que ya estaba');
  // Y si entrega de a una cifra, la que sigue va detrás de la que puso y no de las iguales que tiene al lado.
  const c = casillero('11.000').cursor(0).armando('1|11.000');
  assert.equal(c.conCursor, '1|11.000');
  assert.equal(c.armando('15|11.000').conCursor, '1.5|11.000');
  // Lo que estaba marcado se reemplaza: lo armado es un importe nuevo, aunque a la vista se parezca al de antes.
  assert.equal(casillero('1.250').marcar(0).armando('1', '1.', '1.2', '1.25').ve, '1,25');
  assert.equal(casillero('125.000,50').marcar(0, 7).armando('9,50', '98,50', '98.,50', '98.5,50', '98.50,50', '98.500,50').ve, '98.500,50');
  // Lo dejó como estaba: no hay nada que avisar.
  assert.equal(casillero('1.250').armando('1.2505', '1.250').avisos, 0);
});

test('un pedazo pegado vale lo mismo que escrito', () => {
  for (const [habia, desde, hasta, txt, conCursor] of [
    ['125.000', 7, 7, '.50', '125.000,50|'], ['125.000', 7, 7, ',50', '125.000,50|'], ['5', 1, 1, '1.250', '51.250|'],
    ['1.234.567', 2, 5, '99', '199|.567'], ['950,55', 4, 6, '07', '950,07|'], ['950,55', 0, 3, '12', '12|,55'],
    // Lo pegado es igual a lo que tiene al lado: cuenta dónde se pegó, no dónde empiezan a diferir los textos.
    ['50.000', 6, 6, '000', '50.000.000|'], ['125.000', 3, 7, '.50', '125,50|'], ['11.111', 1, 1, '1', '11|1.111'], ['950,55', 0, 3, '98.765,25', '98.765,25|'],
    ['125.000', 3, 7, '.50\n', '125,50|'],
  ]) assert.equal(casillero(habia).marcar(desde, hasta).pegar(txt).conCursor, conCursor, 'se pegó «' + txt + '» en ' + habia);
});

test('si el navegador dice que pegó otra cosa, vale lo que quedó', () => {
  assert.equal(casillero('125.000').entra('.50', 'insertFromPaste', { data: 'Importe total: 50' }).conCursor, '125.000,50|');
});

test('si el navegador no dice qué se pegó, también', () => {
  const mudo = (c, txt) => c.entra(txt, 'insertFromPaste', { data: null }).conCursor;
  assert.equal(mudo(casillero(), '125000.50'), '125.000,50|');
  assert.equal(mudo(casillero(), '1,250,000.50'), '1.250.000,50|');
  assert.equal(mudo(casillero('125.000'), '.50'), '125.000,50|');
  assert.equal(mudo(casillero('950,55').marcar(0, 3), '98.765'), '98.765|,55');
  assert.equal(mudo(casillero('125.000').marcar(4), '50'), '12.550|');
  // Y si no dice ni que se pegó, lo puso otro programa: es un importe entero, aunque hubiera otro.
  assert.equal(casillero('950,50').marcar(0).entra('1,250,000.50', undefined, { data: null }).ve, '1.250.000,50');
});

test('de una sola vez: con coma, con punto o como lo copia un sistema en inglés', () => {
  for (const [txt, ve] of [
    ['125000,50', '125.000,50'], ['125.000,50', '125.000,50'], ['ARS 125.333.000,55', '125.333.000,55'], ['$ 1.250.000', '1.250.000'],
    ['125000.50', '125.000,50'], ['125,000.50', '125.000,50'], ['1,250,000.5', '1.250.000,5'], ['USD 950.50 ', '950,50'],
    ['1.250', '1.250'], ['12.500', '12.500'], ['1.250.000', '1.250.000'], ['1,250,000', '1.250.000'], ['125.000.50', '125.000,50'],
    ['125 000.50', '125.000,50'], ['4600.333333', '4.600,33'], ['125000.5000', '125.000,50'], ['125000.505', '125.000,50'], ['0.125', '0,12'], ['.50', ',50'],
    // Como se escribe a mano en una factura, y dos renglones copiados juntos.
    ['$ 1.250,50.-', '1.250,50'], ['$125.000.-', '125.000'], ['$ 125000.50.-', '125.000,50'], ['1,250,000.-', '1.250.000'],
    ['1.250,50 1.300,00', '1.250,50'], ['125000.50\n', '125.000,50'], ['1,250,000.50\n', '1.250.000,50'],
    // Con una etiqueta adelante: su punto no es del importe.
    ['Imp. 125000.50', '125.000,50'], ['Imp.125000', '125.000'], ['Imp. 1.250', '1.250'], ['Total.. $ 950.50', '950,50'], ['$ .50', ',50'], ['-,5', ',5'],
    ['Bs. 5000', '5.000'], ['U$S. 1250', '1.250'], ['$.125000', '125.000'], ['Imp. 50', '50'], ['$ .125000', '125.000'],
    // Dos celdas copiadas juntas: la primera. Un espacio en los miles no son dos celdas.
    ['12.500 800', '12.500'], ['12.500\t800', '12.500'], ['1 250 000,50', '1.250.000,50'], ['125.000,50 ARS', '125.000,50'],
    ['1.250 300.000', '1.250'], ['125.000 50', '125.000'], ['950,50 12', '950,50'],
    // Los millones separados con un apóstrofo o con un espacio.
    ["1'250.000", '1.250.000'], ['1’250.000,50', '1.250.000,50'], ["$ 12'500.000", '12.500.000'], ["1'250'000", '1.250.000'], ['1 250.000', '1.250.000'],
    // El espacio de más que a veces deja un PDF.
    ['125.000, 50', '125.000,50'], ['125.000 ,50', '125.000,50'], ['125. 000,50', '125.000,50'], ['$ 1. 250.000,00', '1.250.000,00'], ['950, 50', '950,50'],
    ['Imp. 125.000, 50', '125.000,50'], ['1. 250 ARS', '1.250'], ['0, 75', '0,75'],
    // Lo que viene pegado atrás no es del importe.
    ['$125.000(50%)', '125.000'], ['$125.000+21%', '125.000'], ['$125.000/2', '125.000'], ['$35.000x100 bultos', '35.000'], ['125.000,50ARS', '125.000,50'],
    // Una coma sola es la de los centavos: es como se escribe acá.
    ['125,5', '125,5'], ['125,000', '125,00'], ['sin números', ''],
  ]) {
    // Pegado, arrastrado desde otro casillero, elegido de una sugerencia del teclado, deshecho o puesto por otro programa.
    for (const tipo of ['insertFromPaste', 'insertFromDrop', 'insertText', 'insertReplacementText']) {
      assert.equal(casillero().entra(txt, tipo).ve, ve, tipo + ' «' + txt + '»');
    }
    for (const tipo of ['historyUndo', undefined]) assert.equal(casillero().entra(txt, tipo, { data: null }).ve, ve, tipo + ' «' + txt + '»');
  }
});

test('un importe soltado con el mouse queda acomodado', () => {
  // El navegador primero pone el texto, después avisa que se entró al casillero y recién ahí que cambió.
  for (const [txt, ve] of [['125000.50', '125.000,50'], ['1250000', '1.250.000'], ['1.250', '1.250']]) {
    const c = casillero();
    c.inp.value = txt; c.cursor(txt.length).tocar();
    m.formatear(c.inp, { inputType: 'insertFromDrop', data: txt });
    assert.equal(c.ve, ve, 'se soltó ' + txt);
  }
});

test('deshacer y rehacer no dejan un importe que nunca estuvo', () => {
  const historia = (c, txt) => { c.inp.value = txt; c.cursor(txt.length); m.formatear(c.inp, { inputType: 'historyRedo', data: null }); return c.ve; };
  // Lo que deja Chrome al rehacer un pegado, y al deshacerlo: vuelve a poner el texto pegado al lado del que ya está.
  assert.equal(historia(casillero().pegar('125000'), '125.000125000'), '125.000');
  assert.equal(historia(casillero().pegar('125000.50'), '125.000,50000.000'), '125.000,50');
  assert.equal(historia(casillero().escribir('950.50').otraVentana('81,25'), '81,25950,50'), '81,25', 'el importe que había es el de ahora');
  // Si lo que deja es un importe, es ése; los ceros de adelante no lo hacen centavos.
  for (const [v, queda] of [['125.000,', '125.000,'], ['125.000', '125.000'], ['0.500', '500'], ['', '']]) assert.equal(historia(casillero('125.000,5'), v), queda);
});

// La ventana de «Solicitar un pago» de verdad, con lo que había quedado escrito.
test('lo que se recupera al volver a abrir queda acomodado, aunque se haya cortado mientras el teclado lo armaba', () => {
  const abrir = (monto) => {
    const el = {}, de = (k) => (el[k] ||= { value: '', style: {}, classList: { add() {} }, addEventListener() {} });
    new Function('document', 'SP', 'SP_CAMPOS', 'spBorradorLeer', 'spCargarAutorizadores', 'toast', 'spBorradorGuardar', ['spMontoEntero', 'spMontoValor', 'spMontoTexto', 'spNuevaAbrir'].map(fuente).join('\n') + '\nspNuevaAbrir();')(
      { getElementById: de }, { listas: {} }, ['sp-n-prov', 'sp-n-monto'], () => ({ 'sp-n-prov': 'Juan', 'sp-n-monto': monto }), () => {}, () => {}, () => {});
    return el['sp-n-monto'].value;
  };
  for (const [quedo, vuelve] of [['125000.50', '125.000,50'], ['12.5', '12,50'], ['1250', '1.250'], ['125.000,50', '125.000,50'], ['1.250', '1.250'], ['950.505', '950.505'], ['0.500', '0.500'], ['125.000,', '125.000,'], ['', '']]) {
    assert.equal(abrir(quedo), vuelve, 'había quedado ' + quedo);
  }
});

test('los tres casilleros de importe la usan: solicitar un pago, cada medio de pago y el precio por bulto', () => {
  const usos = [...PANEL.matchAll(/oninput="spMontoFormatear\(this\)/g)].map(m => PANEL.slice(m.index - 400, m.index));
  assert.equal(usos.length, 3);
  for (const u of usos) assert.ok(u.endsWith(' onfocus="spMontoFormatear(this)" '), 'sin el aviso al entrar, lo escrito la vez anterior sigue contando: ' + u.slice(-120));
  assert.ok(usos.some(u => u.includes('id="sp-n-monto"')), 'el monto de «Solicitar un pago»');
  assert.ok(usos.some(u => u.includes('spMontoTexto(p.importe)')), 'el importe de cada medio, en «Confirmar fecha»');
  assert.ok(usos.some(u => u.includes('id="cpr-det-val-p"')), 'el precio por bulto del Comparador');
});

test('lo que dice el manual es lo que hace la pantalla', () => {
  const pagos = fuente('spAyudaHtml').replace(/'\s*\+\s*'/g, '');
  const ej = /Los centavos<\/strong> se escriben con coma o con el punto del teclado numérico: <em>([\d.,]+)<\/em> queda <em>([\d.,]+)<\/em>/.exec(pagos);
  assert.ok(ej, 'el manual de Órdenes de Pago no dice cómo se escriben los centavos');
  assert.equal(casillero().escribir(ej[1]).ve, ej[2]);
  assert.equal(casillero().escribir(ej[1].replace(',', '.')).ve, ej[2], 'dice que también con punto');
  const mil = /un punto seguido de tres cifras son miles \(<em>([\d.]+)<\/em> son mil doscientos cincuenta\)/.exec(pagos);
  assert.ok(mil, 'el manual no aclara qué pasa con un punto seguido de tres cifras');
  assert.equal(casillero().escribir(mil[1]).guarda, 1250);
  const corrido = /después de cuatro o más cifras de corrido van los centavos \(<em>([\d.]+)<\/em> son mil doscientos cincuenta con cincuenta\)/.exec(pagos);
  assert.ok(corrido, 'ni que de corrido son centavos');
  assert.equal(casillero().escribir(corrido[1]).guarda, 1250.5);
  assert.equal(casillero().escribir('1250.000').guarda, 1250, 'después de cuatro cifras de corrido, también con tres');
  const resto = PANEL.replace(/'\s*\+\s*'/g, '');
  assert.ok(resto.includes('y se cambia escribiendo. Los centavos van con coma o con punto'), 'el manual del Comparador');
});
