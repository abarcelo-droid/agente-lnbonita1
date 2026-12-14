// ══ ÓRDENES DE PAGO: CONFIRMAR FECHA TRAE LO QUE YA ESTABA CARGADO (V1169) ══
//
// Pablo, 14/12/2026: «el que confeccionó no endosó bien unos cheques en el
// banco, entonces se los devolví, pero la forma de pago sigue siendo la misma.
// Cuando voy a confirmar la OP me trae todo de vuelta de cero».
//
// Se EJECUTA el código del panel contra un DOM de mentira: se abre la acción,
// se mira qué líneas quedaron cargadas y qué se manda al confirmar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RAIZ = process.env.LNB_RAIZ
  || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL = fs.readFileSync(path.join(RAIZ, 'src/panel.html'), 'utf8');

// Recorta «function nombre(…) {…}» contando llaves (saltea strings y comentarios).
function fuente(nombre) {
  const i = PANEL.indexOf('\nfunction ' + nombre + '(');
  assert.ok(i >= 0, 'no está la función ' + nombre);
  let j = PANEL.indexOf('{', i), prof = 0, k = j, q = null;
  for (; k < PANEL.length; k++) {
    const c = PANEL[k], n = PANEL[k + 1];
    if (q) { if (c === '\\') { k++; continue; } if (c === q) q = null; continue; }
    if (c === '/' && n === '/') { k = PANEL.indexOf('\n', k); continue; }
    if (c === '/' && n === '*') { k = PANEL.indexOf('*/', k) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') prof++;
    else if (c === '}' && --prof === 0) break;
  }
  return PANEL.slice(i + 1, k + 1);
}
function varFuente(nombre) {
  const m = PANEL.match(new RegExp('\\nvar ' + nombre + ' = \\{[^}]*\\};'));
  assert.ok(m, 'no está ' + nombre);
  return m[0];
}

const FUNCS = ['spAccionAbrir', 'spPagosDeLoCargado', 'spPagoArrancar', 'spPagoRepartir',
  'spPagoAgregar', 'spPagoSet', 'spPagoSuma', 'spPagoRender', 'spCanalRadios', 'spAccionConfirmar'];

function montar({ det = null, respuesta = null } = {}) {
  const els = {};
  const el = (id) => (els[id] = els[id] || { id, innerHTML: '', textContent: '', value: '',
    disabled: false, style: {}, classList: { add() {}, remove() {} } });
  const llamadas = [];
  let pendiente = null;
  const ctx = {
    SP: { listas: { pendiente: [], mias: [], todas: [] }, det, vista: 'pendiente' },
    document: { getElementById: (id) => {
      // El input de la fecha toma el value escrito en el HTML del cuerpo.
      if (id === 'sp-acc-fecha' && !els[id]) {
        const m = (els['sp-acc-cuerpo'] || {}).innerHTML?.match(/id="sp-acc-fecha"[^>]*value="([^"]*)"/);
        el(id).value = m ? m[1] : '';
      }
      if (id === 'sp-acc-com' || id === 'sp-acc-otromedio') return id === 'sp-acc-com' ? el(id) : null;
      return el(id);
    } },
    toasts: [],
    spApi: (url, opt) => {
      llamadas.push({ url, opt });
      return { then: (fn) => { if (opt) { fn({ ok: true }); } else pendiente = () => fn(respuesta); } };
    },
    spEsc: (x) => String(x == null ? '' : x),
    spMoney: (x) => String(x),
    spMontoTexto: (x) => String(x),
    spMontoValor: (v) => (v === '' ? null : Number(v)),
    spPagoTotalRender: () => {},
    spListaCargar: () => {},
    spErr: () => {},
  };
  ctx.toast = (m) => ctx.toasts.push(m);
  vm.createContext(ctx);
  vm.runInContext([varFuente('SP_PAGO_ETQ'), varFuente('SP_CANAL_ETQ'),
    ...FUNCS.map(fuente)].join('\n'), ctx);
  return { ctx, els, llamadas, llegar: () => pendiente && pendiente() };
}

const plano = (x) => JSON.parse(JSON.stringify(x));

const SOL = { id: 601, numero: 'SP-2026-0601', proveedor_texto: 'inguca', monto: 3000, moneda: 'ARS',
  rev: 7, paso_actual_clave: 'fechas', fecha_pago_confirmada: '2026-12-18',
  acciones: [{ accion: 'confirmar_fecha', etiqueta: 'Confirmar fecha', clase: 'avanza' }] };
const GUARDADOS = [
  { tipo: 'cheque_propio', importe: 1000, fecha: '2026-12-18', codigo: null, canal: 'echeq', notas: null },
  { tipo: 'cheque_terceros', importe: 1500.5, fecha: '2027-01-22', codigo: '10219', canal: 'fisico', notas: 'endosar' },
  { tipo: 'transferencia', importe: 499.5, fecha: '2026-12-18', codigo: null, canal: null, notas: null },
];

test('abierta desde la ficha, arranca con lo que ya estaba cargado, fijo y con la fecha', () => {
  const { ctx, els } = montar({ det: { solicitud: SOL, pagos: GUARDADOS, acciones: SOL.acciones } });
  ctx.SP.listas.pendiente = [SOL];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  const p = ctx.SP.pagos;
  assert.deepEqual(p.map((x) => [x.tipo, x.importe, x.fecha, x.codigo, x.canal, x.auto]), [
    ['cheque_propio', 1000, '2026-12-18', '', 'echeq', false],
    ['cheque_terceros', 1500.5, '2027-01-22', '10219', 'fisico', false],
    // La transferencia vuelve sin fecha: sigue a la fecha de pago general.
    ['transferencia', 499.5, '', '', '', false],
  ]);
  assert.match(els['sp-acc-cuerpo'].innerHTML, /id="sp-acc-fecha"[^>]*value="2026-12-18"/);
  assert.match(els['sp-pago-previo'].innerHTML, /lo que ya estaba cargado/);
});

test('y confirmar sin tocar nada manda lo mismo que estaba, notas incluidas', () => {
  const { ctx, llamadas } = montar({ det: { solicitud: SOL, pagos: GUARDADOS, acciones: SOL.acciones } });
  ctx.SP.listas.pendiente = [SOL];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  ctx.spAccionConfirmar();
  assert.deepEqual(plano(ctx.toasts).filter((m) => !m.startsWith('✓')), []);
  const body = JSON.parse(llamadas.at(-1).opt.body);
  assert.equal(body.fecha_pago, '2026-12-18');
  assert.deepEqual(body.pagos, [
    { tipo: 'cheque_propio', importe: 1000, fecha: '2026-12-18', codigo: null, canal: 'echeq', notas: null },
    { tipo: 'cheque_terceros', importe: 1500.5, fecha: '2027-01-22', codigo: '10219', canal: 'fisico', notas: 'endosar' },
    { tipo: 'transferencia', importe: 499.5, fecha: null, codigo: null, canal: null, notas: null },
  ]);
});

test('agregar un cheque no le mueve los importes que ya estaban', () => {
  const { ctx } = montar({ det: { solicitud: SOL, pagos: GUARDADOS, acciones: SOL.acciones } });
  ctx.SP.listas.pendiente = [SOL];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  ctx.spPagoAgregar('cheque_propio');
  assert.deepEqual(plano(ctx.SP.pagos.slice(0, 3).map((x) => x.importe)), [1000, 1500.5, 499.5]);
});

test('la primera vez, sin nada guardado, sigue arrancando con una transferencia por el total', () => {
  const s = { ...SOL, fecha_pago_confirmada: null };
  const { ctx, els } = montar({ det: { solicitud: s, pagos: [], acciones: s.acciones } });
  ctx.SP.listas.pendiente = [s];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  assert.deepEqual(plano(ctx.SP.pagos.map((x) => [x.tipo, x.importe, x.auto])), [['transferencia', 3000, true]]);
  assert.match(els['sp-acc-cuerpo'].innerHTML, /id="sp-acc-fecha"[^>]*value=""/);
  assert.equal(els['sp-pago-previo'].innerHTML, '');
});

test('abierta desde la lista, pide los pagos y mientras llegan no deja agregar ni confirmar', () => {
  const { ctx, llamadas, llegar } = montar({ respuesta: { ok: true, data: { pagos: GUARDADOS } } });
  ctx.SP.listas.pendiente = [SOL];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  assert.equal(llamadas[0].url, '/solicitudes/601');
  ctx.spPagoAgregar('transferencia');
  assert.equal(ctx.SP.pagos.length, 0, 'agregó antes de que llegaran: lo que llega lo pisaría');
  ctx.spAccionConfirmar();
  assert.equal(llamadas.length, 1, 'confirmó con la composición a medio traer');
  llegar();
  assert.deepEqual(plano(ctx.SP.pagos.map((x) => x.importe)), [1000, 1500.5, 499.5]);
});

test('si la respuesta llega cuando ya se abrió otra, no la pisa', () => {
  const { ctx, llegar } = montar({ respuesta: { ok: true, data: { pagos: GUARDADOS } } });
  const otra = { ...SOL, id: 602, fecha_pago_confirmada: null };
  ctx.SP.listas.pendiente = [SOL, otra];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  ctx.SP.det = { solicitud: otra, pagos: [], acciones: otra.acciones };
  ctx.spAccionAbrir(602, 'confirmar_fecha');
  llegar();
  assert.deepEqual(plano(ctx.SP.pagos.map((x) => [x.tipo, x.importe])), [['transferencia', 3000]]);
});

test('si no se pueden traer, arranca como la primera vez', () => {
  const { ctx, llegar } = montar({ respuesta: { ok: false, error: 'x' } });
  ctx.SP.listas.pendiente = [SOL];
  ctx.spAccionAbrir(601, 'confirmar_fecha');
  llegar();
  assert.deepEqual(plano(ctx.SP.pagos.map((x) => [x.tipo, x.importe])), [['transferencia', 3000]]);
});

test('el manual lo cuenta con su versión', () => {
  assert.match(PANEL, /V1169<\/span> <strong>Si la solicitud vuelve a fechas<\/strong>/);
  assert.match(PANEL, /<strong>trae lo que ya estaba cargado<\/strong>/);
});
