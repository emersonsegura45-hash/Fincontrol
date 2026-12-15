import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  crearMovimiento, efectoEnCaja, resumenGeneral, flujoMensual,
  gastosPorCategoria, resumenInversiones, leerRespaldo, convertir,
} from '../src/finanzas.js';

// Construye una lista de movimientos válidos en orden, como lo haría la app.
function lista(...datos) {
  const movs = [];
  for (const d of datos) movs.push(crearMovimiento(d, movs));
  return movs;
}

const ejemplo = () => lista(
  { tipo: 'ingreso', monto: 500, fecha: '2026-11-01', categoria: 'Salario' },
  { tipo: 'gasto', monto: 120, fecha: '2026-11-03', categoria: 'Comida' },
  { tipo: 'gasto', monto: 30, fecha: '2026-11-10', categoria: 'Transporte' },
  { tipo: 'inversion', monto: 200, fecha: '2026-11-05', inversion: 'Lote audífonos Temu', categoria: 'Productos para reventa' },
  { tipo: 'inversion', monto: 20, fecha: '2026-11-06', inversion: 'Lote audífonos Temu', categoria: 'Envío / aduana' },
  { tipo: 'retorno', monto: 150, fecha: '2026-11-25', inversion: 'Lote audífonos Temu' },
  { tipo: 'ingreso', monto: 500, fecha: '2026-12-01', categoria: 'Salario' },
  { tipo: 'gasto', monto: 80, fecha: '2026-12-02', categoria: 'Comida' },
  { tipo: 'retorno', monto: 110, fecha: '2026-12-03', inversion: 'Lote audífonos Temu' },
  { tipo: 'inversion', monto: 100, fecha: '2026-12-04', inversion: 'Relojes AliExpress' },
);

test('crearMovimiento valida tipo, monto, fecha e inversión', () => {
  assert.throws(() => crearMovimiento({ tipo: 'regalo', monto: 1 }), /tipo/);
  assert.throws(() => crearMovimiento({ tipo: 'gasto', monto: 0 }), /mayor que 0/);
  assert.throws(() => crearMovimiento({ tipo: 'gasto', monto: 'abc' }), /mayor que 0/);
  assert.throws(() => crearMovimiento({ tipo: 'gasto', monto: 5, fecha: '15/12/2026' }), /fecha/);
  assert.throws(() => crearMovimiento({ tipo: 'inversion', monto: 5, inversion: '  ' }), /nombre de la inversión/);
  assert.throws(() => crearMovimiento({ tipo: 'retorno', monto: 5, inversion: 'Nada' }, []), /No hay una inversión/);
});

test('crearMovimiento normaliza los campos del formulario', () => {
  const m = crearMovimiento({ tipo: 'gasto', monto: '12.345', fecha: '2026-12-01', categoria: 'Inventada', descripcion: '  pizza ' });
  assert.equal(m.monto, 12.35);
  assert.equal(m.categoria, 'Otro');
  assert.equal(m.descripcion, 'pizza');
  assert.equal(m.inversion, null);
  const i = crearMovimiento({ tipo: 'inversion', monto: 10, inversion: ' Lote 1 ' });
  assert.equal(i.inversion, 'Lote 1');
});

test('efectoEnCaja: ingresos y retornos suman, gastos e inversiones restan', () => {
  assert.equal(efectoEnCaja({ tipo: 'ingreso', monto: 10 }), 10);
  assert.equal(efectoEnCaja({ tipo: 'retorno', monto: 10 }), 10);
  assert.equal(efectoEnCaja({ tipo: 'gasto', monto: 10 }), -10);
  assert.equal(efectoEnCaja({ tipo: 'inversion', monto: 10 }), -10);
});

test('resumenGeneral calcula saldo y totales', () => {
  const r = resumenGeneral(ejemplo(), '2026-12-15');
  assert.equal(r.ingresos, 1000);
  assert.equal(r.gastos, 230);
  assert.equal(r.invertido, 320);
  assert.equal(r.retornado, 260);
  assert.equal(r.saldo, 710); // 1000 + 260 − 230 − 320
  assert.equal(r.gananciaRealizada, 40); // solo audífonos; relojes aún no se recupera
  assert.equal(r.capitalPorRecuperar, 100);
  assert.equal(r.inversionesAtrasadas, 0);
});

test('resumenGeneral sin movimientos', () => {
  const r = resumenGeneral([]);
  assert.equal(r.saldo, 0);
  assert.equal(r.capitalPorRecuperar, 0);
});

test('flujoMensual agrupa por mes y acumula el saldo', () => {
  const f = flujoMensual(ejemplo());
  assert.deepEqual(f, [
    { mes: '2026-11', ingresos: 500, gastos: 150, inversiones: 220, retornos: 150, neto: 280, saldoAcumulado: 280 },
    { mes: '2026-12', ingresos: 500, gastos: 80, inversiones: 100, retornos: 110, neto: 430, saldoAcumulado: 710 },
  ]);
});

test('gastosPorCategoria ordena de mayor a menor y filtra por mes', () => {
  assert.deepEqual(gastosPorCategoria(ejemplo()), [
    { categoria: 'Comida', total: 200 },
    { categoria: 'Transporte', total: 30 },
  ]);
  assert.deepEqual(gastosPorCategoria(ejemplo(), '2026-12'), [{ categoria: 'Comida', total: 80 }]);
});

test('resumenInversiones: ganancia, ROI, días y estado', () => {
  const [audifonos, relojes] = resumenInversiones(ejemplo(), '2026-12-15');
  assert.equal(audifonos.nombre, 'Lote audífonos Temu');
  assert.equal(audifonos.invertido, 220);
  assert.equal(audifonos.retornado, 260);
  assert.equal(audifonos.ganancia, 40);
  assert.equal(audifonos.roi, 18.18);
  assert.equal(audifonos.recuperado, 100);
  assert.equal(audifonos.dias, 28); // del 5 nov al 3 dic, cuando se recuperó
  assert.equal(audifonos.estado, 'recuperada');

  assert.equal(relojes.estado, 'en_curso');
  assert.equal(relojes.dias, 11);
  assert.equal(relojes.recuperado, 0);
  assert.equal(relojes.roi, -100);
});

test('una inversión pasa a atrasada después de 30 días sin recuperarse', () => {
  const movs = lista(
    { tipo: 'inversion', monto: 100, fecha: '2026-11-01', inversion: 'Lote' },
    { tipo: 'retorno', monto: 60, fecha: '2026-11-20', inversion: 'Lote' },
  );
  assert.equal(resumenInversiones(movs, '2026-12-01')[0].estado, 'en_curso'); // 30 días
  assert.equal(resumenInversiones(movs, '2026-12-02')[0].estado, 'atrasada');
  assert.equal(resumenInversiones(movs, '2026-12-02')[0].recuperado, 60);
  assert.equal(resumenGeneral(movs, '2026-12-02').inversionesAtrasadas, 1);
});

test('reinvertir en la misma inversión después de recuperarla la vuelve a abrir', () => {
  const movs = lista(
    { tipo: 'inversion', monto: 100, fecha: '2026-11-01', inversion: 'Lote' },
    { tipo: 'retorno', monto: 120, fecha: '2026-11-10', inversion: 'Lote' },
    { tipo: 'inversion', monto: 100, fecha: '2026-11-12', inversion: 'Lote' },
  );
  const [lote] = resumenInversiones(movs, '2026-11-20');
  assert.equal(lote.estado, 'en_curso');
  assert.equal(lote.ganancia, -80);
});

test('leerRespaldo valida, acepta retornos antes que su inversión y ordena por fecha', () => {
  const movs = ejemplo();
  const desordenado = [...movs].reverse();
  const r = leerRespaldo(JSON.stringify({ movimientos: desordenado }));
  assert.equal(r.movimientos.length, movs.length);
  assert.equal(r.movimientos[0].fecha, '2026-11-01');
  assert.throws(() => leerRespaldo('no es json'), /JSON/);
  assert.throws(() => leerRespaldo('{"compras":[]}'), /movimientos/);
  assert.throws(
    () => leerRespaldo(JSON.stringify({ movimientos: [{ tipo: 'retorno', monto: 5, inversion: 'X' }] })),
    /No hay una inversión/,
  );
});

test('un pago en dólares se convierte a colones y guarda el monto original', () => {
  const m = crearMovimiento({ tipo: 'inversion', monto: '77.36', monedaPago: 'USD', tipoCambio: '450', inversion: 'Lote KZ' });
  assert.equal(m.monto, 34812);
  assert.deepEqual(m.original, { moneda: 'USD', monto: 77.36, tipoCambio: 450 });
  // Al volver a leerlo (respaldo) no se convierte dos veces.
  assert.equal(crearMovimiento(m).monto, 34812);
  assert.throws(() => crearMovimiento({ tipo: 'gasto', monto: 5, monedaPago: 'USD' }), /tipo de cambio/);
  assert.throws(() => crearMovimiento({ tipo: 'gasto', monto: 5, monedaPago: 'EUR' }), /Moneda/);
  assert.equal(crearMovimiento({ tipo: 'gasto', monto: 5 }).original, null);
});

test('con moneda principal en dólares, un pago en colones se convierte a dólares', () => {
  const m = crearMovimiento({ tipo: 'gasto', monto: 9000, monedaPago: 'CRC', tipoCambio: 450 }, [], 'USD');
  assert.equal(m.monto, 20);
  assert.equal(convertir(10, 'USD', 'USD', 0), 10);
});

test('leerRespaldo conserva la moneda y rechaza una moneda inválida', () => {
  assert.equal(leerRespaldo('{"movimientos":[]}').moneda, 'CRC');
  assert.equal(leerRespaldo('{"moneda":"USD","movimientos":[]}').moneda, 'USD');
  assert.throws(() => leerRespaldo('{"moneda":"EUR","movimientos":[]}'), /moneda/);
});

test('los datos del lote KZ de noviembre cargan y la inversión aparece recuperada', () => {
  const texto = readFileSync(new URL('../datos/lote-kz-noviembre.json', import.meta.url), 'utf8');
  const { moneda, movimientos } = leerRespaldo(texto);
  assert.equal(moneda, 'CRC');
  const [kz] = resumenInversiones(movimientos, '2026-12-15');
  // Adaptadores $16.15 × 552.4 + ₡42 734 de la tarjeta + ₡9 017,40 de DUAL
  assert.equal(kz.invertido, 60672.66);
  assert.equal(kz.retornado, 84000);
  assert.equal(kz.ganancia, 23327.34);
  assert.equal(kz.estado, 'recuperada');
});
