/* Zuordnung über Stichworte / Alarmstufen und Ort – gemeinsam für Checklisten, Einsatzpläne und Einsatzleiter.
   Auslöser: kommagetrennte Wörter, z. B. «BMA, Fahrzeugbrand, A2». Ganze Wörter, gross/klein egal.
   «*» als Platzhalter: «*brand» passt auf «Fahrzeugbrand», «Wohnungsbrand» …; mehrere Wörter («Person eingeklemmt») als Wortfolge. */
(function () {
'use strict';
const norm = s => String(s || '').toLowerCase().normalize('NFC');
const words = s => norm(s).split(/[^0-9a-zäöüàâçéèêëîïôûùüÿñæœß]+/i).filter(Boolean);
const tokens = trig => String(trig || '').split(/[,;\n]+/).map(t => t.trim()).filter(Boolean);
const reEsc = s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
function hit(trig, text) {
  const ws = words(text), joined = ' ' + ws.join(' ') + ' ', found = [];
  for (const t of tokens(trig)) {
    const n = norm(t);
    if (n.includes('*')) { const re = new RegExp('^' + n.split('*').map(reEsc).join('.*') + '$'); if (ws.some(w => re.test(w))) found.push(t); }
    else if (/\s/.test(n.trim())) { if (joined.includes(' ' + words(n).join(' ') + ' ')) found.push(t); }
    else if (ws.includes(n)) found.push(t);
  }
  return found;
}
const einsatzText = e => e ? [e.bez, e.stufe, e.stich].filter(Boolean).join(' ') : '';
function readPlans() { try { return (JSON.parse(localStorage.getItem('fw-plaene')) || {}).list || []; } catch (x) { return []; } }
/* Einsatzpläne: Ort (Punkt mit Radius, Strecke als Korridor, Fläche) und/oder Stichwort */
function plans(e, idx) {
  if (!e) return [];
  idx = idx || readPlans();
  const txt = einsatzText(e), geo = e.lat != null;
  const kx = geo ? 111320 * Math.cos(e.lat * Math.PI / 180) : 0, ky = 111320;
  const xy = p => [(p[1] - e.lng) * kx, (p[0] - e.lat) * ky];
  const dSeg = (a, b) => { const A = xy(a), B = xy(b), dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, -(A[0] * dx + A[1] * dy) / L)) : 0; return Math.hypot(A[0] + t * dx, A[1] + t * dy); };
  const dLine = P => { let m = Infinity; for (let i = 0; i < P.length - 1; i++) m = Math.min(m, dSeg(P[i], P[i + 1])); return m; };
  const inside = P => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const A = xy(P[i]), B = xy(P[j]); if ((A[1] > 0) !== (B[1] > 0) && 0 < (B[0] - A[0]) * (0 - A[1]) / (B[1] - A[1]) + A[0]) c = !c; } return c; };
  const dist = o => { const P = o.pts || [];
    if (o.geo === 'linie' && P.length > 1) return dLine(P);
    if (o.geo === 'flaeche' && P.length > 2) return inside(P) ? 0 : dLine([...P, P[0]]);
    return o.lat == null ? Infinity : Math.hypot(...xy([o.lat, o.lng])); };
  const out = [];
  for (const o of idx) {
    if (window.FWPlattform && FWPlattform.planAktiv && !FWPlattform.planAktiv(o)) continue; // temporärer Plan abgelaufen
    const d = geo ? dist(o) : Infinity, lim = (window.FWPlattform ? FWPlattform.planR(o) : (o.geo === 'flaeche' ? (o.radius || 0) : (o.radius || 100))); // Standard-Distanz: App Einsatzpläne › Einstellungen
    const ort = isFinite(d) && d <= lim, kw = hit(o.trig, txt);
    if (!ort && !kw.length) continue;
    out.push({ ...o, d: ort ? d : null, kw, why: [ort ? (d < 1 ? 'am Einsatzort' : 'Ort ' + Math.round(d) + ' m') : '', kw.length ? 'Stichwort ' + kw.join(', ') : ''].filter(Boolean).join(' · ') });
  }
  return out.sort((a, b) => (a.d == null) - (b.d == null) || (a.d || 0) - (b.d || 0) || b.kw.length - a.kw.length);
}
window.FWMatch = { norm, words, tokens, hit, einsatzText, plans, readPlans };
})();
