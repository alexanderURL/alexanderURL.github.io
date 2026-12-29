import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { extract, sentences, SAMPLE } from './extraer.js';
import { docxText } from './docx.js';

const brief = t => extract(t).items.map(x => `${x.kind}|${x.label}|${x.raw}`);

test('contrato de ejemplo', () => {
  assert.deepEqual(brief(SAMPLE), [
    'date|Firma|15 de enero de 2027', 'date|Inicio|1 de febrero de 2027', 'date|Fin|31 de enero de 2028',
    'term|Renovación|doce meses', 'term|Preaviso|sesenta (60) días', 'money|Pago mensual|850 euros', 'percent|Impuestos|21 %',
    'term|Pago|30 días', 'percent|Interés|1,5 %', 'term|Plazo|5 días hábiles', 'term|Confidencialidad|dos años', 'money|Penalización|1.700 euros']);
  const r = extract(SAMPLE);
  assert.equal(r.deadline.date.toISOString().slice(0, 10), '2027-12-02');
  assert.deepEqual(r.duties.map(d => d.party), ['El Proveedor', 'Sin parte identificada', 'El Cliente', 'El Cliente', 'Ambas partes']);
  assert.deepEqual(r.checks.filter(c => c.s === null).map(c => c.name), ['Protección de datos', 'Propiedad intelectual']);
});
test('cada dato coincide con su posición en el original', () => {
  const r = extract(SAMPLE);
  for (const x of r.items) { assert.equal(SAMPLE.slice(x.from, x.to).replace(/\s+/g, ' '), x.raw); assert.ok(r.sentences[x.s].from <= x.from && x.to <= r.sentences[x.s].to); }
});
test('partes en minúscula y en mayúsculas', () => {
  const who = t => extract(t).duties.map(d => d.party);
  assert.deepEqual(who('El arrendatario deberá avisar. EL ARRENDADOR se obliga a reparar. Si hay retraso, la empresa deberá responder. Las facturas deberán enviarse.'), ['El arrendatario', 'EL ARRENDADOR', 'La empresa', 'Sin parte identificada']);
});
test('abreviaturas no cortan frases', () => assert.equal(sentences('Firma Comercial S.A. El pago lo hace el Sr. Ruiz. Fin del texto.').length, 2));
test('formatos de importes y fechas', () => {
  assert.deepEqual(brief('El precio total es de $12,500.00 MXN y US$300.'), ['money|Precio|$12,500.00 MXN', 'money|Precio|US$300']);
  assert.deepEqual(brief('Vence el 31/12/2027.'), ['date|Fin|31/12/2027']);
  assert.deepEqual(brief('Vence el 31/02/2027.'), []);
});
test('fecha límite: no se inventa si hay dudas', () => {
  const t = (a, b) => extract(`Vigente hasta el 31 de marzo de 2028. ${a} con una antelación de ${b}.`).deadline;
  assert.equal(t('Se renovará automáticamente salvo aviso', 'un mes').date.toISOString().slice(0, 10), '2028-02-29');
  assert.match(t('Se renovará automáticamente salvo aviso', '10 días hábiles').reason, /hábiles/);
  assert.equal(t('No se renovará automáticamente, salvo acuerdo', '30 días'), null);
});
test('lee un .docx y rechaza uno dañado', async () => {
  const name = Buffer.from('word/document.xml'), data = deflateRawSync(Buffer.from('<w:document><w:p><w:r><w:t xml:space="preserve">Uno &amp; </w:t><w:t>dos</w:t></w:r></w:p><w:p><w:t>Año</w:t></w:p></w:document>'));
  const loc = Buffer.alloc(30); loc.writeUInt32LE(0x04034b50); loc.writeUInt16LE(name.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50); cen.writeUInt16LE(8, 10); cen.writeUInt32LE(data.length, 20); cen.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + data.length, 16);
  const zip = Uint8Array.from(Buffer.concat([loc, name, data, cen, name, end]));
  assert.equal(await docxText(zip.buffer), 'Uno & dos\nAño');
  await assert.rejects(docxText(new Uint8Array(50).buffer), /dañado/);
});
