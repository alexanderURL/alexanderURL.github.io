// Extracción por reglas para contratos en español: sin DOM, para poder probarla con Node.
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WORDS = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12, quince: 15, dieciocho: 18, veinte: 20, veinticuatro: 24, treinta: 30, 'treinta y seis': 36, 'cuarenta y cinco': 45, sesenta: 60, noventa: 90 };
const CUR = 'USD|EUR|MXN|COP|ARS|CLP|PEN';
const NUM = '\\d(?:[\\d.,]*\\d)?';

const DATE = new RegExp(`(?<!\\d)(\\d{1,2})[º°]?\\s+de\\s+(${MONTHS.join('|')}|setiembre)\\s+del?\\s+(?:año\\s+)?(\\d{4})|(?<!\\d)(\\d{1,2})[/-](\\d{1,2})[/-](\\d{4})(?!\\d)|(?<!\\d)(\\d{4})-(\\d{2})-(\\d{2})(?!\\d)`, 'giu');
const MONEY = new RegExp(`(?:US\\$|[€$£]|(?<!\\p{L})(?:${CUR}))\\s?${NUM}(?:\\s?(?:${CUR})(?!\\p{L}))?|(?<![\\d.,])${NUM}\\s?(?:€|(?:euros?|dólares|soles|pesos(?:\\s+(?:mexicanos|colombianos|argentinos|chilenos))?|${CUR})(?!\\p{L}))`, 'giu');
const PERCENT = /(?<![\d.,])\d+(?:[.,]\d+)?\s?(?:%|por\s+ciento(?!\p{L}))/giu;
const TERM = new RegExp(`(?:(?<!\\p{L})\\p{L}+(?:\\s+y\\s+\\p{L}+)?\\s+\\((\\d{1,3})\\)|(?<![\\d.,/])(\\d{1,3})|(?<!\\p{L})(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')}))\\s+(días|semanas|mes|meses|años?)(?!\\p{L})(\\s+(?:hábiles|naturales|laborables))?`, 'giu');
const DUTY = /(?<!\p{L})(?:no\s+)?(?:se\s+obligan?\s+a|deberán?|se\s+comprometen?\s+a|(?:está|están|queda|quedan)\s+obligad[oa]s?\s+a|no\s+podrán?)(?!\p{L})/iu;
const ROLES = 'arrendador|arrendataria|arrendatario|arrendadora|inquilin[oa]|propietari[oa]|cliente|proveedora?|prestadora?|contratista|contratante|vendedora?|compradora?|trabajadora?|emplead[oa]|empleadora?|empresa|consultora?|licenciante|licenciatari[oa]|fiadora?';
// Partes definidas en el contrato («el Cliente») o roles frecuentes, también en minúscula o mayúsculas.
const PARTY = new RegExp(`(?:^|[\\s,.;:])((?:(?:[Ee][Ll]|[Ll][Aa]|[Ll][Oo][Ss]|[Ll][Aa][Ss])\\s+(?:\\p{Lu}\\p{L}+|(?:${ROLES})e?s?(?!\\p{L})))|(?:[Aa]mbas|[Ll]as)\\s+partes|[Cc]ada\\s+parte|[Cc]ualquiera\\s+de\\s+las\\s+partes)(?=[\\s,])`, 'gu');

const LABELS = {
  date: [['Fin', /hasta|venc\p{L}*|finaliz\p{L}*|conclu\p{L}*|termin\p{L}*|expir\p{L}*/giu], ['Inicio', /desde|a partir|inici\p{L}*|comenz\p{L}*|comienz\p{L}*|en vigor/giu], ['Firma', /firm\p{L}*|celebra\p{L}*|suscri\p{L}*|reunid\p{L}*/giu], ['Pago', /pag[oau]\p{L}*|abon\p{L}*|factur\p{L}*/giu], ['Entrega', /entreg\p{L}*/giu]],
  money: [['Penalización', /penaliza\p{L}*|multa|indemniza\p{L}*|sanci\p{L}*/giu], ['Garantía', /garantía|depósito|fianza/giu], ['Pago mensual', /mensual\p{L}*|al mes|cada mes/giu], ['Precio', /precio|total|honorarios|tarifa/giu], ['Pago', /pagar\p{L}*|abonar\p{L}*/giu]],
  percent: [['Interés', /inter[eé]s\p{L}*|mora|demora/giu], ['Penalización', /penaliza\p{L}*|multa/giu], ['Impuestos', /IVA|impuesto\p{L}*/giu], ['Anticipo', /anticipo/giu]],
  term: [['Preaviso', /antelación|anticipación|preaviso|avis\p{L}*/giu], ['Renovación', /renov\p{L}*|pr[oó]rrog\p{L}*/giu], ['Pago', /pag[oau]\p{L}*|factura\p{L}*/giu], ['Duración', /vigencia|duración|durará|vigente/giu], ['Entrega', /entreg\p{L}*/giu], ['Confidencialidad', /confidencial\p{L}*/giu]],
};
const FALLBACK = { date: 'Otra fecha', money: 'Importe', percent: 'Porcentaje', term: 'Plazo' };

export const CHECKS = [
  ['Renovación automática', /(?:renov|prorrog|prórrog)\p{L}*[^.;]{0,60}autom[aá]tic|autom[aá]tic\p{L}*[^.;]{0,40}(?:renov|prorrog|prórrog)/iu],
  ['Preaviso', /preaviso|antelación|anticipación/iu],
  ['Terminación anticipada', /(?:resolver|rescindir|resolución|rescisión|terminación anticipada|dar por terminado)/iu],
  ['Penalización o intereses', /penalizaci|multa|intereses?\s+(?:de\s+)?(?:demora|mora)|indemnizaci/iu],
  ['Confidencialidad', /confidencial/iu],
  ['Protección de datos', /protección de datos|datos personales/iu],
  ['Propiedad intelectual', /propiedad intelectual|derechos de autor/iu],
  ['Ley y tribunales', /tribunales|juzgados|jurisdicción|arbitraje/iu],
];

export function sentences(text) {
  const out = [], cut = /[.;:](?=\s+[\p{Lu}\d«"¿(])|\n+/gu;
  let from = 0, m;
  const push = to => { if (text.slice(from, to).trim()) out.push({ from, to, text: text.slice(from, to) }); from = to; };
  while ((m = cut.exec(text))) {
    if (m[0][0] !== '\n') {
      const before = text.slice(from, m.index);
      // «S.A.», «Sr.» o «1.» no terminan una frase.
      if (m[0] === ':' || (m[0] === '.' && /(?:^|[\s.])(?:\p{Lu}{1,2}|Sra?|D|Dña|art|núm|n[º°]|pág|\d{1,2})$/u.test(before) && !/\d{4}$/.test(before))) continue;
    }
    push(m.index + m[0].length);
  }
  push(text.length);
  return out;
}

function label(kind, s, a, b) {
  let best = FALLBACK[kind], score = Infinity;
  for (const [name, re] of LABELS[kind]) for (const m of s.matchAll(re)) {
    const end = m.index + m[0].length;
    // Lo que precede al dato suele describirlo mejor que lo que viene después.
    const d = end <= a ? a - end : m.index >= b ? (m.index - b) * (kind === 'term' ? 1 : 3) + 2 : Infinity;
    if (d < score && d < 140) { score = d; best = name; }
  }
  return best;
}

function toDate(m) {
  let y, mo, d;
  if (m[3]) [y, mo, d] = [+m[3], (m[2].toLowerCase() === 'setiembre' ? 8 : MONTHS.indexOf(m[2].toLowerCase())) + 1, +m[1]];
  else if (m[6]) { [d, mo, y] = [+m[4], +m[5], +m[6]]; if (mo > 12 && d <= 12) [d, mo] = [mo, d]; }
  else [y, mo, d] = [+m[7], +m[8], +m[9]];
  const x = new Date(Date.UTC(y, mo - 1, d));
  return x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x : null;
}

export function extract(text) {
  const list = sentences(text), items = [], duties = [];
  list.forEach((s, i) => {
    const taken = [];
    const add = (kind, m, extra = {}) => {
      const a = m.index, b = a + m[0].length;
      if (taken.some(t => a < t[1] && b > t[0])) return;
      taken.push([a, b]);
      items.push({ kind, s: i, from: s.from + a, to: s.from + b, raw: m[0].replace(/\s+/g, ' '), label: label(kind, s.text, a, b), ...extra });
    };
    for (const m of s.text.matchAll(DATE)) { const date = toDate(m); if (date) add('date', m, { date }); }
    for (const m of s.text.matchAll(MONEY)) add('money', m);
    for (const m of s.text.matchAll(PERCENT)) add('percent', m);
    for (const m of s.text.matchAll(TERM)) add('term', m, { n: +(m[1] ?? m[2] ?? WORDS[m[3].toLowerCase()]), unit: m[4].toLowerCase(), business: /hábiles|laborables/i.test(m[5] ?? '') });
    const duty = DUTY.exec(s.text);
    if (duty) {
      const party = [...s.text.slice(0, duty.index + 1).matchAll(PARTY)].at(-1)?.[1];
      duties.push({ s: i, party: party ? party[0].toUpperCase() + party.slice(1) : 'Sin parte identificada', text: s.text.trim().replace(/^\d+(?:\.\d+)*[.)]?\s+/, '').replace(/\s+/g, ' ') });
    }
  });
  items.sort((a, b) => a.from - b.from);
  const checks = CHECKS.map(([name, re]) => {
    const hits = list.flatMap((s, i) => re.test(s.text) ? [i] : []);
    // Se prefiere el texto de la cláusula a su título.
    return { name, s: hits.find(i => list[i].text.trim().length > 45) ?? hits[0] ?? null };
  });
  return { sentences: list, items, duties, checks, deadline: deadline(items, checks, list) };
}

// Último día para avisar de que no se quiere renovar. Solo se calcula si no hay ambigüedad.
function deadline(items, checks, list) {
  const renew = checks[0].s;
  if (renew === null || /(?<!\p{L})(?:no|sin)\s+(?:se\s+)?(?:renov|prorrog|prórrog)/iu.test(list[renew].text)) return null;
  const ends = items.filter(x => x.label === 'Fin' && x.kind === 'date'), notices = items.filter(x => x.label === 'Preaviso' && x.kind === 'term');
  if (new Set(ends.map(x => +x.date)).size !== 1) return { reason: ends.length ? 'Hay varias fechas de fin.' : 'No encontré una fecha de fin.', s: renew };
  if (new Set(notices.map(x => `${x.n} ${x.unit} ${x.business}`)).size !== 1) return { reason: notices.length ? 'Hay varios plazos de preaviso.' : 'No encontré el plazo de preaviso.', s: renew };
  const [end] = ends, [notice] = notices;
  if (notice.business) return { reason: 'El preaviso está en días hábiles y depende de los festivos.', s: notice.s };
  const d = new Date(end.date);
  if (/^día/.test(notice.unit)) d.setUTCDate(d.getUTCDate() - notice.n);
  else if (/^semana/.test(notice.unit)) d.setUTCDate(d.getUTCDate() - notice.n * 7);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - notice.n * (/^año/.test(notice.unit) ? 12 : 1));
    d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return { date: d, end, notice };
}

export const SAMPLE = `CONTRATO DE PRESTACIÓN DE SERVICIOS

En Valencia, celebrado el 15 de enero de 2027 entre Estudio Ejemplo S.L. (en adelante, el Proveedor) y Comercial Ficticia S.A. (en adelante, el Cliente).

1. Objeto
El Proveedor se obliga a mantener la tienda en línea del Cliente y a resolver las incidencias comunicadas por escrito.

2. Vigencia y renovación
El contrato estará vigente desde el 1 de febrero de 2027 hasta el 31 de enero de 2028. Se renovará de forma automática por periodos de doce meses, salvo que una de las partes comunique lo contrario con una antelación mínima de sesenta (60) días.

3. Precio y forma de pago
El Cliente pagará una cuota mensual de 850 euros más el 21 % de IVA. Las facturas deberán abonarse en un plazo de 30 días desde su recepción. El retraso en el pago generará un interés de demora del 1,5 % mensual.

4. Obligaciones del Cliente
El Cliente deberá facilitar los accesos necesarios en un plazo de 5 días hábiles. El Cliente no podrá ceder el contrato a terceros sin autorización escrita.

5. Confidencialidad
Ambas partes se comprometen a mantener en secreto la información confidencial durante dos años después de finalizar la relación.

6. Resolución anticipada
Cualquiera de las partes podrá resolver el contrato si la otra incumple sus obligaciones. Si el Cliente termina el contrato sin causa justificada, abonará una penalización de 1.700 euros.

7. Jurisdicción
Las partes se someten a los juzgados y tribunales de Valencia.`;
