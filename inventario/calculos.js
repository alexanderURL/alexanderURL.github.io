// Lógica de previsión: sin DOM, para poder probarla con Node.
import { parseCSV, numberParser } from '../demo/datos.js';

const Z = 1.2816; // deja un 10 % a cada lado: rango estimado del 80 %
export const EXCESS_DAYS = 180;
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export function readInventory(text, defaultLead = 7) {
  const { headers, rows, sep } = parseCSV(text);
  const h = headers.map(plain);
  const find = re => h.findIndex(x => re.test(x));
  const name = find(/^(producto|articulo|nombre|descripcion|sku)/), stock = find(/existencia|stock|inventario|disponible/);
  const lead = find(/plazo|entrega|lead/), cost = find(/cost/);
  const weeks = h.flatMap((x, i) => /^(semana|sem|week|w|s)[\s_.-]*\d+$/.test(x) ? [i] : []);
  const lacks = [name < 0 && '«producto»', stock < 0 && '«existencias»', weeks.length < 3 && 'al menos tres semanas de ventas («sem_1», «sem_2», «sem_3»)'].filter(Boolean);
  if (lacks.length) throw new Error(`Al archivo le falta ${lacks.join(', ')}. Descarga la plantilla para ver el formato.`);

  const parser = cols => numberParser(rows.flatMap(r => cols.map(c => r[c])), sep);
  const pStock = parser([stock]), pWeek = parser(weeks), pLead = lead < 0 ? null : parser([lead]), pCost = cost < 0 ? null : parser([cost]);
  const products = [], skipped = [];
  for (const r of rows) {
    const label = r[name] || '(sin nombre)', s = pStock(r[stock]);
    // Una semana vacía no es una semana sin ventas: se deja fuera del cálculo.
    const sales = weeks.map(w => pWeek(r[w])).filter(x => x !== null && x >= 0);
    if (s === null || s < 0) { skipped.push(`${label}: existencias no válidas`); continue; }
    if (sales.length < 3) { skipped.push(`${label}: menos de tres semanas de ventas`); continue; }
    const l = pLead?.(r[lead]) ?? null, c = pCost?.(r[cost]) ?? null;
    products.push({ name: label, stock: s, sales, lead: l !== null && l >= 0 ? l : defaultLead, leadAssumed: !(l !== null && l >= 0), cost: c !== null && c >= 0 ? c : null });
  }
  if (!products.length) throw new Error('No hay ningún producto con existencias y ventas válidas.');
  return { products, skipped };
}

// Demanda acumulada en t días ≈ media·t ± Z·σ·√t. Se despeja t cuando iguala a las existencias.
export function forecast(p, cover = 30) {
  const n = p.sales.length, week = p.sales.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(p.sales.reduce((a, b) => a + (b - week) ** 2, 0) / (n - 1));
  const daily = week / 7, margin = Z * sd / Math.sqrt(7);
  const out = { ...p, week, daily, margin };
  if (!daily) return { ...out, early: Infinity, mid: Infinity, late: Infinity, status: 'still', order: 0, wait: Infinity };
  const root = sign => ((sign * margin + Math.sqrt(margin ** 2 + 4 * daily * p.stock)) / (2 * daily)) ** 2;
  const early = root(-1), mid = p.stock / daily, late = p.stock ? root(1) : 0;
  const status = p.stock === 0 ? 'out' : early <= p.lead + 1e-9 ? 'now' : early <= p.lead + 7 + 1e-9 ? 'soon' : mid > EXCESS_DAYS ? 'excess' : 'ok';
  const horizon = p.lead + cover;
  const need = Math.max(0, Math.ceil(daily * horizon + margin * Math.sqrt(horizon) - p.stock - 1e-9));
  return { ...out, early, mid, late, status, wait: Math.max(0, Math.floor(early - p.lead)), order: status === 'excess' ? 0 : need };
}

export function stockAt(f, t) {
  const m = f.stock - f.daily * t, s = f.margin * Math.sqrt(t);
  const clip = x => Math.min(f.stock, Math.max(0, x));
  return { mid: clip(m), low: clip(m - s), high: clip(m + s) };
}

const RANK = { out: 0, now: 1, soon: 2, ok: 3, excess: 4, still: 5 };
export const byUrgency = (a, b) => RANK[a.status] - RANK[b.status] || (a.early - a.lead) - (b.early - b.lead) || a.name.localeCompare(b.name, 'es');

export function orderCSV(list) {
  // Una celda que empieza por = + - @ podría ejecutarse como fórmula al abrirla en Excel.
  const cell = v => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",;\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return '\uFEFF' + [['producto', 'cantidad', 'pedir_en_dias'], ...list.filter(f => f.order > 0 && ['out', 'now', 'soon'].includes(f.status)).map(f => [f.name, f.order, f.wait])].map(r => r.map(cell).join(',')).join('\r\n');
}

export const SAMPLE = `producto,existencias,costo,plazo_entrega,sem_1,sem_2,sem_3,sem_4,sem_5,sem_6,sem_7,sem_8
Café de origen 250 g,46,6.4,7,38,42,35,47,40,44,39,45
Filtros de papel,150,1.2,10,60,48,71,55,66,52,63,58
Molinillo manual,9,31,21,2,4,1,3,5,2,3,4
Tetera de vidrio,0,14.5,14,3,5,4,2,6,3,4,5
Taza de cerámica,64,4.8,14,14,9,18,11,16,12,20,13
Prensa francesa,33,17,14,4,6,3,5,4,7,5,4
Balanza digital,140,19,20,2,3,1,2,4,2,1,3
Jarabe de vainilla,38,5.1,7,9,12,10,8,14,11,10,12
Café descafeinado,72,6.9,7,11,9,13,10,12,8,11,12
Cápsulas reutilizables,25,8.2,15,0,0,0,0,0,0,0,0`;
