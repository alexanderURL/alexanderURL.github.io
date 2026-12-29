import test from 'node:test';
import assert from 'node:assert/strict';
import { readInventory, forecast, stockAt, byUrgency, orderCSV, SAMPLE } from './calculos.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const base = { name: 'x', stock: 70, lead: 5, sales: [70, 70, 70], cost: 1 };

test('demanda constante: el rango se reduce a una fecha', () => {
  const f = forecast(base, 30);
  near(f.early, 7); near(f.mid, 7); near(f.late, 7);
  assert.equal(f.order, 10 * 35 - 70);
});
test('los extremos del rango cumplen la ecuación de demanda', () => {
  const f = forecast({ ...base, stock: 200, sales: [40, 90, 60, 75] });
  near(f.daily * f.early + f.margin * Math.sqrt(f.early), 200);
  near(f.daily * f.late - f.margin * Math.sqrt(f.late), 200);
  assert.ok(f.early < f.mid && f.mid < f.late);
  near(stockAt(f, f.early).low, 0); near(stockAt(f, f.mid).mid, 0);
});
test('estados', () => {
  const s = o => forecast({ ...base, ...o }).status;
  assert.equal(s({ stock: 0 }), 'out'); assert.equal(s({ stock: 50 }), 'now'); assert.equal(s({ stock: 110 }), 'soon');
  assert.equal(s({ stock: 600 }), 'ok'); assert.equal(s({ stock: 5000 }), 'excess'); assert.equal(s({ sales: [0, 0, 0] }), 'still');
  assert.equal(forecast({ ...base, stock: 5000 }).order, 0);
});
test('semana vacía se excluye, no cuenta como cero', () => {
  const { products: [p] } = readInventory('Producto;Stock;Sem 1;Sem 2;Sem 3;Sem 4\nA;1.500;10,5;;12;14');
  assert.equal(p.stock, 1500); assert.deepEqual(p.sales, [10.5, 12, 14]); assert.equal(p.leadAssumed, true);
});
test('filas y archivos no válidos', () => {
  const r = readInventory('producto,stock,s1,s2,s3\nA,10,1,2,3\nB,,1,2,3\nC,5,1,,');
  assert.equal(r.products.length, 1); assert.equal(r.skipped.length, 2);
  assert.throws(() => readInventory('producto,ventas\nA,1'), /existencias.*tres semanas/);
});
test('ejemplo y exportación', () => {
  const list = readInventory(SAMPLE).products.map(p => forecast(p)).sort(byUrgency);
  assert.equal(list[0].name, 'Tetera de vidrio');
  assert.deepEqual([...new Set(list.map(f => f.status))], ['out', 'now', 'soon', 'ok', 'excess', 'still']);
  assert.match(orderCSV([{ name: '=1+1', order: 2, status: 'now', wait: 0 }]), /'=1\+1,2,0/);
});
