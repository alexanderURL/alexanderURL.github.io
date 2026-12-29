import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, describe, aggregate, numberParser, monthParser, outliers, sampleCSV } from './datos.js';

test('comillas, separador dentro de celda y saltos de línea', () => {
  const r = parseCSV('a;b\r\n"x;1";"di ""hola"""\r\n"l1\nl2";3');
  assert.deepEqual(r.rows, [['x;1', 'di "hola"'], ['l1\nl2', '3']]);
});
test('números en formato español e inglés', () => {
  assert.equal(numberParser(['1.234,50 €'])('1.234,50 €'), 1234.5);
  assert.equal(numberParser(['$1,234.50'])('$1,234.50'), 1234.5);
  assert.equal(numberParser(['12,5', '3,25'])('12,5'), 12.5);
  assert.equal(numberParser(['1.234', '15.000'], ';')('15.000'), 15000);
  assert.equal(numberParser(['0.125', '0.500'], ';')('0.125'), 0.125);
  assert.equal(numberParser(['1'])('hola'), null);
});
test('fechas', () => {
  assert.equal(monthParser(['25/03/2026'])('04/03/2026'), '2026-03');
  assert.equal(monthParser(['03/25/2026'])('04/03/2026'), '2026-04');
  assert.equal(monthParser([])('2026-13-01'), null);
});
test('agrupa, cuenta vacíos y repetidos', () => {
  const p = parseCSV('g,v\na,1\na,3\nb,\na,1\n'), d = describe(p);
  assert.equal(d.duplicates, 1); assert.equal(d.missing, 1);
  assert.deepEqual(aggregate(p.rows, d.columns[0], d.columns[1], 'sum'), [{ key: 'a', rows: 3, value: 5 }]);
  assert.equal(aggregate(p.rows, d.columns[0], null, 'count').length, 2);
});
test('el ejemplo contiene los errores previstos', () => {
  const p = parseCSV(sampleCSV()), d = describe(p);
  assert.deepEqual(d.columns.map(c => c.type), ['text', 'date', 'text', 'text', 'number', 'number']);
  assert.equal(d.duplicates, 4); assert.ok(d.missing > 0);
  assert.ok(outliers(p.rows, d.columns[5]) >= 1);
});
test('archivo sin datos', () => assert.throws(() => parseCSV('a,b\n')));
