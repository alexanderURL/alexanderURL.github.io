// Lee el texto de un .docx (un ZIP con XML) usando solo funciones del navegador.
const LIMIT = 20 * 1048576;
export async function docxText(buffer) {
  const v = new DataView(buffer), bytes = new Uint8Array(buffer), bad = () => new Error('El archivo Word está dañado o protegido con contraseña.');
  let e = bytes.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  try {
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(p, true) === 0x02014b50; n--) {
      const len = v.getUint16(p + 28, true), name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + len));
      if (name === 'word/document.xml') {
        const at = v.getUint32(p + 42, true), start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
        const raw = bytes.subarray(start, start + v.getUint32(p + 20, true));
        return paragraphs(v.getUint16(p + 10, true) === 8 ? await inflate(raw) : new TextDecoder().decode(raw));
      }
      p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } catch (err) { throw err.limit ? err : bad(); }
  throw bad();
}
async function inflate(raw) {
  const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), dec = new TextDecoder();
  let out = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + dec.decode();
    if ((size += value.length) > LIMIT) { reader.cancel(); throw Object.assign(new Error('El documento es demasiado grande para esta herramienta.'), { limit: true }); }
    out += dec.decode(value, { stream: true });
  }
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export function paragraphs(xml) {
  return xml.split('</w:p>').map(p => [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)(?:\s[^>]*)?\/>/g)]
    .map(m => m[2] ? (m[2] === 'br' ? '\n' : ' ') : m[1].replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, h, n) => d ? String.fromCodePoint(+d) : h ? String.fromCodePoint(parseInt(h, 16)) : ENT[n] ?? all)).join('')).join('\n').trim();
}
