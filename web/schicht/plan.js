/* Gemeinsame Hilfen für Planer und Eintragsseite */
(function () {
const pad = n => String(n).padStart(2, '0');
const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const SP = window.SP = {
  pad,
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  hm: t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); },
  dm: t => { const d = new Date(t); return `${TAGE[d.getDay()]} ${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`; },
  dmy: t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; },
  dayKey: t => { const d = new Date(t); return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); },
  dur: min => { const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} h ${m} min` : h ? `${h} h` : `${m} min`; },
  MAX_SLOTS: 200,
  /* Schichten berechnen: ab Start alle «len» Minuten, die letzte endet genau bei Ende */
  slots(p) {
    const out = []; if (!p || !(p.end > p.start) || !(p.len > 0)) return out;
    for (let a = p.start; a < p.end && out.length < SP.MAX_SLOTS; a += p.len * 60000) out.push({ a, b: Math.min(a + p.len * 60000, p.end) });
    return out;
  },
  /* Anforderungen (Bastian 2026-12-29): plan.req = [{ f: 'Maschinist', n: 1 }, …], pro Schicht. Die Positionen 1…adf werden der Reihe nach vergeben:
     zuerst die Anforderungen, der Rest ist frei für alle (''). So steckt die Funktion in der Position, der Eintrag selbst braucht kein neues Feld. */
  FKT: ['Kader', 'Maschinist', 'Atemschutz'],
  req: p => (Array.isArray(p && p.req) ? p.req : []).filter(r => r && r.f && r.n > 0),
  fkts(p) {
    const out = []; for (const r of SP.req(p)) for (let i = 0; i < r.n; i++) out.push(String(r.f));
    while (out.length < p.adf) out.push(''); return out.slice(0, p.adf);
  },
  reqText: p => { const R = SP.req(p), n = R.reduce((s, r) => s + r.n, 0); return R.map(r => `${r.n} × ${r.f}`).concat(R.length && p.adf > n ? [`${p.adf - n} × ohne Anforderung`] : []).join(', '); },
  key: (slotA, pos) => `${slotA}_${pos}`
};
})();
