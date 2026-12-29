// Lógica de análisis: sin DOM, para poder probarla con Node.

export function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const sep = detectSeparator(text);
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
  const clean = rows.filter(r => r.some(v => v !== ''));
  if (clean.length < 2) throw new Error('El archivo necesita una fila de encabezados y al menos una fila de datos.');
  const width = clean.reduce((m, r) => Math.max(m, r.length), 0);
  const headers = Array.from({ length: width }, (_, i) => clean[0][i] || `Columna ${i + 1}`);
  return { headers, sep, rows: clean.slice(1).map(r => headers.map((_, i) => r[i] ?? '')) };
}

function detectSeparator(text) {
  const count = { ',': 0, ';': 0, '\t': 0 };
  let quoted = false;
  for (const c of text) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === '\n' && Object.values(count).some(Boolean)) break;
    else if (!quoted && c in count) count[c]++;
  }
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
}

const stripNumber = v => v.replace(/[\s$€£%]/g, '');

export function numberParser(values, sep = ',') {
  const v = values.map(stripNumber).filter(Boolean);
  const group = s => new RegExp(`^[-+]?[1-9]\\d{0,2}(\\${s}\\d{3})+$`);
  const only = (s, other) => v.filter(x => x.includes(s) && !x.includes(other));
  // Un separador es de miles si todos los valores que lo usan forman grupos de tres.
  const both = v.find(x => x.includes(',') && x.includes('.'));
  let decimal;
  if (both) decimal = both.lastIndexOf(',') > both.lastIndexOf('.') ? ',' : '.';
  else {
    const commas = only(',', '.'), dots = only('.', ',');
    if (commas.length) decimal = commas.every(x => group(',').test(x)) ? '.' : ',';
    else if (dots.length && dots.every(x => group('.').test(x)) && (sep === ';' || dots.some(x => x.split('.').length > 2))) decimal = ',';
    else decimal = '.';
  }
  const thousands = decimal === ',' ? /\./g : /,/g;
  return raw => {
    const s = stripNumber(raw).replace(thousands, '').replace(decimal, '.');
    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
  };
}

export function monthParser(values) {
  const parts = values.map(v => /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(v)).filter(Boolean);
  const monthFirst = !parts.some(p => +p[1] > 12) && parts.some(p => +p[2] > 12);
  return v => {
    let m = /^(\d{4})[-/](\d{1,2})[-/]\d{1,2}(?!\d)/.exec(v), year, month;
    if (m) [year, month] = [m[1], +m[2]];
    else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(v))) [year, month] = [m[3], +(monthFirst ? m[1] : m[2])];
    else return null;
    return month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, '0')}` : null;
  };
}

export function describe({ headers, rows, sep }) {
  const columns = headers.map((name, i) => {
    const values = rows.map(r => r[i]).filter(v => v !== '');
    const unique = new Set(values).size;
    const month = monthParser(values), num = numberParser(values, sep);
    const share = f => values.length ? values.filter(v => f(v) !== null).length / values.length : 0;
    const type = share(month) >= 0.9 ? 'date' : share(num) >= 0.9 ? 'number' : 'text';
    const id = /(^|[\s_-])(id|código|codigo|folio|n[ºo°])($|[\s_-])/i.test(name);
    return { name, i, type, unique, id, missing: rows.length - values.length,
      invalid: type === 'number' ? values.filter(v => num(v) === null).length : 0,
      parse: type === 'date' ? month : type === 'number' ? num : v => v };
  });
  const seen = new Set();
  let duplicates = 0;
  for (const r of rows) { const k = JSON.stringify(r); seen.has(k) ? duplicates++ : seen.add(k); }
  return { columns, duplicates, missing: columns.reduce((s, c) => s + c.missing, 0) };
}

export function outliers(rows, col) {
  const v = rows.map(r => col.parse(r[col.i])).filter(x => x !== null).sort((a, b) => a - b);
  if (v.length < 12) return 0;
  const q = p => { const k = (v.length - 1) * p, f = Math.floor(k); return v[f] + (v[Math.ceil(k)] - v[f]) * (k - f); };
  const iqr = q(.75) - q(.25);
  return iqr ? v.filter(x => x < q(.25) - 3 * iqr || x > q(.75) + 3 * iqr).length : 0;
}

export function aggregate(rows, group, measure, agg) {
  const map = new Map();
  for (const r of rows) {
    const raw = r[group.i];
    const key = raw === '' ? '(vacío)' : group.type === 'date' ? group.parse(raw) ?? '(fecha no válida)' : raw;
    const g = map.get(key) ?? { key, sum: 0, n: 0, rows: 0 };
    g.rows++;
    const x = measure && agg !== 'count' ? measure.parse(r[measure.i]) : null;
    if (x !== null) { g.sum += x; g.n++; }
    map.set(key, g);
  }
  const out = [...map.values()]
    .map(g => ({ key: g.key, rows: g.rows, value: agg === 'count' ? g.rows : g.n ? (agg === 'avg' ? g.sum / g.n : g.sum) : null }))
    .filter(g => g.value !== null);
  return group.type === 'date' ? out.sort((a, b) => a.key.localeCompare(b.key)) : out.sort((a, b) => b.value - a.value);
}

// Datos simulados y deterministas, con errores puestos a propósito.
export function sampleCSV() {
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = (list) => { let r = rnd(); for (const [v, p] of list) if ((r -= p) < 0) return v; return list[0][0]; };
  const price = { Cafetera: 129, Molinillo: 64, Tetera: 38, 'Café en grano': 17, Filtros: 8 };
  const lines = ['pedido,fecha,producto,canal,unidades,total'];
  for (let i = 0; i < 360; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + Math.floor(i * 181 / 360)));
    const p = pick([['Café en grano', .4], ['Filtros', .2], ['Cafetera', .16], ['Molinillo', .13], ['Tetera', .11]]);
    const u = 1 + Math.floor(rnd() * 4);
    const canal = i % 47 === 11 ? '' : pick([['Tienda', .45], ['Web', .38], ['Mayorista', .17]]);
    const total = i % 83 === 20 ? '' : i === 200 ? price[p] * u * 10 : price[p] * u;
    lines.push([`P-${1001 + i}`, d.toISOString().slice(0, 10), p, canal, u, total].join(','));
    if (i % 90 === 45) lines.push(lines.at(-1));
  }
  return lines.join('\n');
}
