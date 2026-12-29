import { $, el, plural, decode, fail, onFile, download, tip } from '../comun.js';
import { readInventory, forecast, stockAt, byUrgency, orderCSV, SAMPLE } from './calculos.js';

const STATUS = { out: 'Agotado', now: 'Pedir ya', soon: 'Pedir pronto', ok: 'En orden', excess: 'Exceso', still: 'Sin ventas' };
const ACT = ['out', 'now', 'soon'];
const num = (n, d = 0) => n.toLocaleString('es', { maximumFractionDigits: d, useGrouping: 'always' });
const after = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('es', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
const days = n => n === Infinity ? '—' : n > 365 ? 'más de 1 año' : plural(Math.floor(n), 'día', 'días');
const range = f => { const a = Math.floor(f.early), b = Math.ceil(f.late); return f.status === 'out' || f.status === 'still' ? '' : f.late > 365 ? '' : a === b ? '' : `de ${a} a ${b}`; };
let products = [], list = [], selected = null;

function load(text, name, sample) {
  const r = readInventory(text);
  products = r.products.map((p, id) => ({ ...p, id })); selected = null;
  $('nombre').textContent = name;
  $('origen').textContent = sample ? 'Datos simulados de una tienda de café.' : `Tu archivo, ${plural(products.length, 'producto', 'productos')}.`;
  $('ejemplo').hidden = sample;
  const notes = [];
  const assumed = products.filter(p => p.leadAssumed).length;
  if (assumed) notes.push(`${plural(assumed, 'producto no indica', 'productos no indican')} plazo de entrega: se usan 7 días.`);
  if (r.skipped.length) notes.push(`${plural(r.skipped.length, 'fila omitida', 'filas omitidas')}: ${r.skipped.slice(0, 5).join('; ')}${r.skipped.length > 5 ? '…' : '.'}`);
  $('omitidos').textContent = notes.join(' '); $('omitidos').hidden = !notes.length;
  update();
}

function update() {
  list = products.map(p => forecast(p, +$('cubrir').value)).sort(byUrgency);
  const act = list.filter(f => ACT.includes(f.status)), priced = act.filter(f => f.cost !== null);
  const total = priced.reduce((s, f) => s + f.order * f.cost, 0);
  const stats = [['Productos', num(list.length)], ['Por pedir', num(act.length)], ['Unidades sugeridas', num(act.reduce((s, f) => s + f.order, 0))],
    [priced.length && priced.length < act.length ? 'Costo parcial' : 'Costo del pedido', priced.length ? num(total) : '—']];
  $('stats').replaceChildren(...stats.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
  $('pedido').disabled = !act.length;
  const mode = $('filtro').value, view = list.filter(f => !mode || (mode === 'act' ? ACT.includes(f.status) : f.status === mode));
  $('vacio').hidden = !!view.length;
  // Se abre el primero que tenga previsión que mostrar.
  if (!view.some(f => f.id === selected)) selected = (view.find(f => f.stock && f.daily) ?? view[0] ?? list[0]).id;
  $('filas').replaceChildren(...view.map(f => {
    const pick = el('button', 'pick', f.name, el('span', `status ${f.status}`, STATUS[f.status])); pick.type = 'button';
    const tr = el('tr', '', el('td', '', pick), el('td', 'days', f.status === 'out' ? 'Ya agotado' : f.status === 'still' ? 'No se vende' : days(f.mid), range(f) && el('small', '', range(f))), el('td', '', ACT.includes(f.status) ? num(f.order) : '—'));
    tr.dataset.id = f.id; tr.addEventListener('click', () => choose(f.id));
    return tr;
  }));
  choose(selected);
}

function choose(id) {
  selected = id;
  for (const tr of $('filas').children) { const on = +tr.dataset.id === id; tr.classList.toggle('on', on); tr.querySelector('button').setAttribute('aria-pressed', on); }
  const f = list.find(x => x.id === id);
  $('d-nombre').textContent = f.name;
  $('d-frase').textContent = {
    out: `No quedan existencias. Un pedido hecho hoy llegaría hacia el ${after(f.lead)}.`,
    now: `Podría agotarse antes de que llegue un pedido hecho hoy. Conviene pedir ${plural(f.order, 'unidad', 'unidades')} cuanto antes.`,
    soon: `Pide ${plural(f.order, 'unidad', 'unidades')} antes del ${after(f.wait + 1)} para recibirlas a tiempo.`,
    ok: `Hay margen. Revísalo de nuevo hacia el ${after(Math.min(f.wait, 365))}.`,
    excess: `Al ritmo actual hay existencias para ${days(f.mid)}. ${f.cost !== null ? `Son ${num(f.stock * f.cost)} inmovilizados en este producto.` : 'No conviene pedir más.'}`,
    still: 'No tuvo ventas en las semanas cargadas, así que no se puede prever cuándo se agotará.',
  }[f.status];
  const facts = [['Existencias', num(f.stock)], ['Venta media semanal', num(f.week, 1)], ['Plazo de entrega', plural(f.lead, 'día', 'días')], ['Pedido sugerido', ACT.includes(f.status) ? num(f.order) : '—']];
  if (f.status !== 'still' && f.status !== 'out') facts.push(['Agotamiento más temprano', days(f.early)], ['Agotamiento más tardío', days(Math.ceil(f.late))]);
  $('datos').replaceChildren(...facts.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
  chart(f);
}

function chart(f) {
  const box = $('grafico'), fig = box.closest('figure');
  fig.hidden = f.stock === 0 || f.status === 'still';
  if (fig.hidden) { box.replaceChildren(); return; }
  const svg = (tag, a = {}, t) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) n.setAttribute(k, a[k]); if (t != null) n.textContent = t; return n; };
  const W = Math.max(260, box.clientWidth || 420), H = 240, L = 42, R = 12, T = 34, B = 30;
  const span = Math.min(365, Math.max(14, Math.ceil(Math.max(f.late * 1.12, f.lead * 1.3))));
  const step = [1, 2, 2.5, 5, 10].map(k => k * 10 ** Math.floor(Math.log10(f.stock / 3))).find(k => k >= f.stock / 4) || 1;
  const top = Math.ceil(f.stock / step - 1e-9) * step;
  const x = t => L + t / span * (W - L - R), y = v => T + (1 - v / top) * (H - T - B);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0, 'aria-label': `${f.name}: ${num(f.stock)} unidades hoy; se agotarían en ${days(f.mid)}. Usa las flechas para recorrer los días.` });
  for (let v = 0; v <= top + 1e-9; v += step) s.append(svg('path', { d: `M${L} ${y(v)}H${W - R}`, stroke: '#2a2a2f' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, num(v, 1)));
  const xs = [7, 14, 30, 60, 90].find(k => span / k <= 5) ?? 90;
  for (let t = 0; t <= span; t += xs) s.append(svg('text', { x: x(t), y: H - 8, 'text-anchor': t ? 'middle' : 'start' }, t ? `${t} d` : 'Hoy'));
  const pts = Array.from({ length: 81 }, (_, i) => i / 80 * span), path = k => pts.map(t => `${x(t).toFixed(1)} ${y(stockAt(f, t)[k]).toFixed(1)}`);
  s.append(svg('path', { d: `M${path('high').join('L')}L${path('low').reverse().join('L')}Z`, fill: '#3f8ec4', 'fill-opacity': .16 }));
  const end = Math.min(f.mid, span);
  s.append(svg('path', { d: `M${x(0)} ${y(f.stock)}L${x(end)} ${y(stockAt(f, end).mid)}`, stroke: '#3f8ec4', 'stroke-width': 2, 'stroke-linecap': 'round' }));
  if (f.lead > 0) {
    const right = x(f.lead) > W * .55;
    s.append(svg('path', { d: `M${x(f.lead)} 18V${H - B}`, stroke: '#a1a1aa', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }), svg('text', { x: x(f.lead) + (right ? -6 : 6), y: 13, 'text-anchor': right ? 'end' : 'start' }, `Llegaría un pedido de hoy (${f.lead} d)`));
  }
  const cross = svg('path', { stroke: '#d4d4d8', visibility: 'hidden' }), dot = svg('circle', { r: 4.5, fill: '#3f8ec4', stroke: '#111113', 'stroke-width': 2, visibility: 'hidden' });
  s.append(cross, dot);
  let at = 0;
  const show = (t, cx, cy) => {
    at = Math.max(0, Math.min(span, Math.round(t)));
    const v = stockAt(f, at), b = s.getBoundingClientRect(), k = b.width / W;
    cross.setAttribute('d', `M${x(at)} ${T}V${H - B}`); dot.setAttribute('cx', x(at)); dot.setAttribute('cy', y(v.mid));
    for (const n of [cross, dot]) n.setAttribute('visibility', 'visible');
    tip(`${at ? `En ${plural(at, 'día', 'días')} (${after(at)})` : 'Hoy'}\nQuedarían ${num(v.mid)}${Math.round(v.low) !== Math.round(v.high) ? `, entre ${num(v.low)} y ${num(v.high)}` : ''}`, cx ?? b.left + x(at) * k, cy ?? b.top + y(v.mid) * k);
  };
  const hide = () => { tip(''); for (const n of [cross, dot]) n.setAttribute('visibility', 'hidden'); };
  s.addEventListener('pointermove', e => { const b = s.getBoundingClientRect(); show(((e.clientX - b.left) * W / b.width - L) / (W - L - R) * span, e.clientX, e.clientY); });
  s.addEventListener('pointerleave', hide); s.addEventListener('blur', hide);
  s.addEventListener('keydown', e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); show(at + d); } });
  box.replaceChildren(s);
}

onFile(async file => {
  if (/\.(xlsx?|ods)$/i.test(file.name)) throw new Error('Guarda la hoja como CSV en Excel (Guardar como → CSV) y vuelve a cargarla.');
  load(decode(await file.arrayBuffer()), file.name, false);
});
const example = () => { fail(''); load(SAMPLE, 'cafeteria-ejemplo.csv', true); };
$('ejemplo').addEventListener('click', example);
$('plantilla').addEventListener('click', () => download('plantilla-inventario.csv', '\uFEFF' + SAMPLE));
$('pedido').addEventListener('click', () => download('pedido-sugerido.csv', orderCSV(list)));
for (const id of ['cubrir', 'filtro']) $(id).addEventListener('change', update);
let width = 0;
new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - width) > 1) { width = e.contentRect.width; if (selected !== null) chart(list.find(f => f.id === selected)); } }).observe($('grafico').parentElement);
example();
