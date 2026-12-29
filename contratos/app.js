import { $, el, decode, fail, onFile } from '../comun.js';
import { extract, SAMPLE } from './extraer.js';
import { docxText } from './docx.js';

const MAX = 400000;
const day = d => d.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
let result, spans = [], summary = '';

function load(text, name, sample) {
  text = text.replace(/\r\n?/g, '\n').trim();
  if (text.length < 40) throw new Error('No hay suficiente texto para analizar.');
  if (text.length > MAX) throw new Error('El documento es demasiado largo para esta herramienta.');
  result = extract(text);
  $('nombre').textContent = name;
  $('origen').textContent = sample ? 'Contrato ficticio. Las partes y los datos son inventados.' : `${text.split(/\s+/).length.toLocaleString('es')} palabras, analizadas en este navegador.`;
  $('ejemplo').hidden = sample;
  paper(text); notice(); sheet();
  $('papel').scrollTop = 0;
}

function paper(text) {
  let at = 0;
  const out = [];
  spans = result.sentences.map((s, i) => {
    // El espacio inicial queda fuera para que el resaltado empiece en la palabra.
    const from = s.from + s.text.length - s.text.trimStart().length, span = el('span');
    if (from > at) out.push(text.slice(at, from));
    let p = from;
    for (const x of result.items) if (x.s === i) { span.append(text.slice(p, x.from), el('mark', '', text.slice(x.from, x.to))); p = x.to; }
    span.append(text.slice(p, s.to)); at = s.to; out.push(span);
    return span;
  });
  out.push(text.slice(at));
  $('papel').replaceChildren(...out);
}

function notice() {
  const d = result.deadline, box = $('aviso');
  box.hidden = !d;
  if (!d) return;
  const late = d.date && d.date < Date.now();
  box.replaceChildren(
    el('strong', '', d.date ? (late ? `El plazo para evitar la renovación terminó el ${day(d.date)}` : `Avisa a más tardar el ${day(d.date)} si no quieres renovar`) : 'Se renueva automáticamente'),
    el('p', '', d.date ? `Fecha calculada: fin del contrato (${day(d.end.date)}) menos el preaviso (${d.notice.raw}). Compruébala en el texto.` : `${d.reason} Revisa la cláusula y calcula la fecha límite a mano.`));
}

function sheet() {
  const lines = [$('nombre').textContent, ''];
  const row = (label, value, s, cls = '') => {
    if (s === null) return el('li', '', el('div', 'item miss', el('span', '', label), el('span', '', value)));
    const b = el('button', `item ${cls}`, el('span', '', label), el('span', '', value));
    b.type = 'button'; b.setAttribute('aria-pressed', 'false'); b.addEventListener('click', () => focus(b, s));
    return el('li', '', b);
  };
  const part = (title, rows, empty) => {
    lines.push(title.toUpperCase(), ...(rows.length ? rows.map(r => `- ${r[0]}: ${r[1]}`) : [`- ${empty}`]), '');
    return el('section', '', el('h2', '', title), rows.length ? el('ul', '', ...rows.map(r => row(...r))) : el('p', 'muted', empty));
  };
  const of = (...k) => result.items.filter(x => k.includes(x.kind)).map(x => [x.label, x.raw, x.s]);
  if (result.deadline) lines.push(...[...$('aviso').children].map(n => n.textContent), '');
  $('ficha').replaceChildren(
    part('Fechas', of('date'), 'No encontré fechas.'),
    part('Importes y porcentajes', of('money', 'percent'), 'No encontré importes.'),
    part('Plazos', of('term'), 'No encontré plazos.'),
    part('Obligaciones y límites', result.duties.map(d => [d.party, d.text, d.s, 'duty']), 'No encontré obligaciones expresas.'),
    part('Cláusulas habituales', result.checks.map(c => [c.name, c.s === null ? 'No la encontré' : 'Ver en el texto', c.s])));
  summary = lines.join('\n').trim() + '\n\nExtracción automática. Comprueba cada dato en el contrato original.';
}

function focus(button, s) {
  for (const b of document.querySelectorAll('.item[aria-pressed]')) b.setAttribute('aria-pressed', b === button);
  spans.forEach((n, i) => n.classList.toggle('on', i === s));
  const box = $('papel'), a = box.getBoundingClientRect(), b = spans[s].getBoundingClientRect();
  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  box.scrollTo({ top: box.scrollTop + b.top - a.top - Math.max(24, (box.clientHeight - b.height) / 2), behavior: smooth });
  if (a.bottom < 80 || a.top > innerHeight - 80) box.scrollIntoView({ block: 'start', behavior: smooth });
}

onFile(async file => {
  const buf = await file.arrayBuffer();
  if (/\.pdf$/i.test(file.name)) throw new Error('Todavía no leo archivos PDF. Copia el texto del PDF y usa «Pegar texto».');
  if (/\.doc$/i.test(file.name)) throw new Error('Ese es el formato antiguo de Word. Guárdalo como .docx y vuelve a abrirlo.');
  if (!/\.(docx|txt|md)$/i.test(file.name)) throw new Error('Abre un archivo .docx o .txt, o pega el texto.');
  load(/\.docx$/i.test(file.name) ? await docxText(buf) : decode(buf), file.name, false);
});
const toggle = open => { $('panel').hidden = !open; $('pegar').setAttribute('aria-expanded', open); if (open) $('texto').focus(); };
$('pegar').addEventListener('click', () => toggle($('panel').hidden));
$('panel').addEventListener('submit', e => { e.preventDefault(); try { load($('texto').value, 'Texto pegado', false); fail(''); toggle(false); } catch (err) { fail(err.message); } });
const example = () => { fail(''); load(SAMPLE, 'contrato-ejemplo.txt', true); };
$('ejemplo').addEventListener('click', example);
let timer;
$('copiar').addEventListener('click', async () => {
  let ok = true; try { await navigator.clipboard.writeText(summary); } catch { ok = false; }
  $('copiar').textContent = ok ? 'Resumen copiado' : 'No se pudo copiar';
  clearTimeout(timer); timer = setTimeout(() => { $('copiar').textContent = 'Copiar resumen'; }, 2400);
});
example();
