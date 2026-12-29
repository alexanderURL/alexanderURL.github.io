// Utilidades compartidas por las herramientas.
export const $ = id => document.getElementById(id);
export const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null)); return n; };
export const plural = (n, one, many) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
export const decode = buf => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); } };

export function fail(message) { const e = $('error'); e.textContent = message; e.hidden = !message; if (message) e.scrollIntoView({ block: 'center' }); }

// Conecta el selector de archivos y la acción de soltar con una misma función.
export function onFile(read) {
  const open = async file => {
    if (!file) return;
    try { if (file.size > 10485760) throw new Error('El archivo supera los 10 MB que admite esta herramienta.'); await read(file); fail(''); }
    catch (e) { fail(e.message); }
  };
  $('archivo').addEventListener('change', e => { open(e.target.files[0]); e.target.value = ''; });
  addEventListener('dragover', e => { e.preventDefault(); $('tool').classList.add('drag'); });
  addEventListener('dragleave', e => { if (!e.relatedTarget) $('tool').classList.remove('drag'); });
  addEventListener('drop', e => { e.preventDefault(); $('tool').classList.remove('drag'); if (e.dataTransfer.files[0]) open(e.dataTransfer.files[0]); });
}

export function download(name, text, type = 'text/csv;charset=utf-8') {
  const a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function tip(text, x, y) {
  const t = $('tip'); t.hidden = !text; if (!text) return;
  t.textContent = text;
  t.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - t.offsetWidth - 8))}px`;
  t.style.top = `${y + 14 + t.offsetHeight > innerHeight ? y - t.offsetHeight - 10 : y + 14}px`;
}
