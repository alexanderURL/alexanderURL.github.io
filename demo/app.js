import { parseCSV, describe, outliers, aggregate, sampleCSV } from './datos.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const full = new Intl.NumberFormat('es', { maximumFractionDigits: 2, useGrouping: 'always' });
const short = new Intl.NumberFormat('es', { maximumFractionDigits: 1, notation: 'compact' });
const fmt = n => Math.abs(n) >= 1e6 ? short.format(n) : new Intl.NumberFormat('es', { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 2, useGrouping: 'always' }).format(n);
const plural = (n, one, many) => `${full.format(n)} ${n === 1 ? one : many}`;
const monthName = k => /^\d{4}-\d{2}$/.test(k) ? new Date(k + '-15T12:00:00').toLocaleDateString('es', { month: 'short', year: 'numeric' }) : k;
const MAX_MB = 10, TOP = 8, MONTHS = 12;
let data, info;

function load(text, name, isSample) {
  const parsed = parseCSV(text);
  data = parsed; info = describe(parsed);
  $('error').hidden = true;
  $('nombre').textContent = name;
  $('origen').textContent = isSample ? 'Datos simulados. Arrastra aquí tu propio CSV para reemplazarlos.' : 'Tu archivo, analizado en este navegador.';
  $('ejemplo').hidden = isSample;

  const nums = info.columns.filter(c => c.type === 'number');
  const groups = info.columns.filter(c => c.type !== 'number' || c.unique <= 12);
  const usable = groups.length ? groups : info.columns;
  fill($('medida'), nums); fill($('grupo'), usable);
  const measure = nums.find(c => /total|venta|importe|monto|ingreso|costo|coste|precio/i.test(c.name)) ?? nums.find(c => !c.id) ?? nums[0];
  const group = usable.find(c => c.type === 'text' && c.unique > 1 && c.unique <= 30) ?? usable.find(c => c.type === 'date') ?? usable[0];
  if (measure) $('medida').value = measure.i;
  $('grupo').value = group.i;
  $('agg').value = measure ? 'sum' : 'count';
  for (const o of $('agg').options) o.disabled = !measure && o.value !== 'count';

  $('stats').replaceChildren(...[['Filas', data.rows.length], ['Columnas', data.headers.length], ['Celdas vacías', info.missing], ['Filas repetidas', info.duplicates]]
    .map(([k, v]) => { const d = el('div'); d.append(el('dt', '', k), el('dd', '', full.format(v))); return d; }));
  render();
}

function fill(select, cols) { select.replaceChildren(...cols.map(c => { const o = el('option', '', c.name); o.value = c.i; return o; })); }

function render() {
  const agg = $('agg').value;
  const group = info.columns[$('grupo').value];
  const measure = agg === 'count' ? null : info.columns[$('medida').value];
  $('medida').disabled = agg === 'count';
  const all = aggregate(data.rows, group, measure, agg);
  const isDate = group.type === 'date';
  const shown = isDate ? all.slice(-MONTHS) : all.slice(0, TOP);
  const label = agg === 'count' ? 'Número de filas' : `${agg === 'sum' ? 'Suma' : 'Promedio'} de ${measure.name}`;
  $('titulo').textContent = `${label} por ${group.name}${isDate ? ' (mes)' : ''}`;

  const total = all.reduce((s, g) => s + g.value, 0);
  const canShare = agg !== 'avg' && total > 0 && all.every(g => g.value >= 0);
  const share = g => canShare ? `${full.format(Math.round(g.value / total * 1000) / 10)} %` : '—';
  const max = shown.reduce((m, g) => Math.max(m, g.value), 0);
  const negative = shown.some(g => g.value < 0);

  $('grafico').replaceChildren(...shown.map(g => {
    const row = el('div', 'bar'), track = el('div', 'track'), bar = el('div', 'fill');
    const name = monthName(g.key);
    bar.style.width = `${max > 0 ? Math.max(0, g.value) / max * 100 : 0}%`;
    track.append(bar, el('span', 'val', fmt(g.value)));
    row.append(el('span', 'name', name), track);
    row.tabIndex = 0; row.setAttribute('role', 'listitem');
    const text = `${name}\n${label}: ${full.format(g.value)}${canShare ? `\n${share(g)} del total` : ''}\n${plural(g.rows, 'fila', 'filas')}`;
    row.setAttribute('aria-label', text.replaceAll('\n', ', '));
    row.addEventListener('pointermove', e => tip(text, e.clientX, e.clientY));
    row.addEventListener('focus', () => { if (!row.matches(':focus-visible')) return; const b = row.getBoundingClientRect(); tip(text, b.left + 90, b.bottom - 8); });
    for (const ev of ['pointerleave', 'blur']) row.addEventListener(ev, () => { $('tip').hidden = true; });
    return row;
  }));

  const head = el('tr');
  head.append(...[group.name, label, '% del total', 'Filas'].map(t => el('th', '', t)));
  const thead = el('thead'), tbody = el('tbody');
  thead.append(head);
  tbody.append(...all.slice(0, 200).map(g => { const tr = el('tr'); tr.append(...[monthName(g.key), full.format(g.value), share(g), full.format(g.rows)].map(t => el('td', '', t))); return tr; }));
  $('tabla').replaceChildren(thead, tbody);

  const table = $('vista').getAttribute('aria-pressed') === 'true';
  // Las barras parten de cero: con negativos, la tabla es la lectura correcta.
  $('grafico').hidden = table || negative; $('tabla').hidden = !(table || negative);
  $('nota').textContent = negative && !table ? 'Hay valores negativos, así que se muestran en tabla.'
    : table || negative ? (all.length > 200 ? `Se muestran 200 de ${full.format(all.length)} grupos.` : '')
    : all.length > shown.length ? `Se muestran ${isDate ? `los últimos ${shown.length} meses` : `los ${shown.length} valores más altos`} de ${full.format(all.length)}. El resto está en la tabla.` : '';
  findings(all, group, measure, canShare, total, label);
}

function findings(all, group, measure, canShare, total, label) {
  const out = [];
  const top = all.reduce((a, b) => !a || b.value > a.value ? b : a, null);
  if (top && canShare && all.length > 1) out.push(`${monthName(top.key)} concentra el ${full.format(Math.round(top.value / total * 100))} % (${label.toLowerCase()}).`);
  if (measure) {
    const n = outliers(data.rows, measure);
    if (n) out.push(`${plural(n, 'valor muy alejado', 'valores muy alejados')} del resto en «${measure.name}». ${n === 1 ? 'Puede' : 'Pueden'} ser un error y cambiar el resultado.`);
    if (measure.invalid) out.push(`${plural(measure.invalid, 'valor', 'valores')} de «${measure.name}» no ${measure.invalid === 1 ? 'es un número y queda' : 'son números y quedan'} fuera del cálculo.`);
  }
  if (info.duplicates) out.push(`${plural(info.duplicates, 'fila repetida', 'filas repetidas')}. Aquí se cuentan; conviene confirmar si son ventas reales o copias.`.replace('ventas reales', 'registros reales'));
  for (const c of info.columns.filter(c => c.missing).sort((a, b) => b.missing - a.missing).slice(0, 3)) out.push(`«${c.name}» tiene ${plural(c.missing, 'celda vacía', 'celdas vacías')}.`);
  if (!out.length) out.push('No se detectaron celdas vacías, filas repetidas ni valores extremos.');
  $('hallazgos').replaceChildren(...out.map(t => el('li', '', t)));
}

function tip(text, x, y) {
  const t = $('tip');
  t.textContent = text; t.hidden = false;
  t.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - t.offsetWidth - 8))}px`;
  t.style.top = `${y + 14 + t.offsetHeight > innerHeight ? y - t.offsetHeight - 10 : y + 14}px`;
}

async function open(file) {
  if (!file) return;
  try {
    if (/\.(xlsx?|ods|pdf)$/i.test(file.name)) throw new Error('Ese formato no es CSV. En Excel, usa Guardar como → CSV y vuelve a intentarlo.');
    if (file.size > MAX_MB * 1048576) throw new Error(`El archivo supera los ${MAX_MB} MB que admite esta demo.`);
    const buf = await file.arrayBuffer();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
    load(text, file.name, false);
    $('demo').scrollIntoView();
  } catch (e) { $('error').textContent = e.message; $('error').hidden = false; $('error').scrollIntoView({ block: 'center' }); }
}

$('archivo').addEventListener('change', e => { open(e.target.files[0]); e.target.value = ''; });
$('ejemplo').addEventListener('click', () => load(sampleCSV(), 'ventas-ejemplo.csv', true));
for (const id of ['agg', 'medida', 'grupo']) $(id).addEventListener('change', render);
$('vista').addEventListener('click', e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.textContent = on ? 'Ver como gráfico' : 'Ver como tabla'; render(); });
// Se acepta soltar en toda la página para que el navegador no abra el archivo.
addEventListener('dragover', e => { e.preventDefault(); $('tool').classList.add('drag'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('tool').classList.remove('drag'); });
addEventListener('drop', e => { e.preventDefault(); $('tool').classList.remove('drag'); open(e.dataTransfer.files[0]); });

load(sampleCSV(), 'ventas-ejemplo.csv', true);
