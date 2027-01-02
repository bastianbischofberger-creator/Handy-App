/* Feld «Gefahrgut» im Chemiewehr-Dashboard (Bastian 2026-12-26: «direkt eine UN-Nummer eingeben und den Stoff nachschlagen»;
   Absperrung, Meldung, Kontakte braucht er hier nicht). Orange Tafel wie in der App Gefahrgut: oben Gefahrnummer, unten UN-Nummer.
   Bedeutung der Gefahrnummer aus shared/fwadr.js, Stoff zur UN-Nummer aus shared/un-liste.js (fest gespeichert, auch offline;
   Bastian 2026-12-26). Seit 2027-01-02 ist die Tafel zum laufenden Einsatz auf allen Geräten gleich
   (journale/{Einsatz}/lage/gefahrgut.tf, gleich wie in der App Gefahrgut); ohne Einsatz bleibt sie auf diesem Gerät. */
(function () {
'use strict';
const $ = s => document.querySelector(s);
const K = 'cw-tafel';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let laden = null;   // Stoffliste erst laden, wenn eine UN-Nummer kommt (112 KB)
const liste = () => window.FWUN_LISTE ? Promise.resolve(FWUN_LISTE) : laden || (laden = new Promise(ok => { const sc = document.createElement('script'); sc.src = '../shared/un-liste.js?v=2'; sc.onload = () => ok(window.FWUN_LISTE || null); sc.onerror = () => { laden = null; ok(null); }; document.head.appendChild(sc); }));
let T = (() => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } })();
const gn = $('#cgGn'), un = $('#cgUn'), bx = $('#cgX');
gn.value = T.gn || ''; un.value = T.un || '';
/* Kurzfassung (Bastian 2026-12-26: «muss in dieser Grösse genügen und das Wichtigste zeigen»): rechts der Tafel
   Stoffname gross, darunter Klasse · Gefahrnummer · Hauptgefahr. X (kein Wasser) und eine unpassende Gefahrnummer stehen
   immer zuoberst. Ausführlich (alle Gefahren, alle Eintragungen) erst bei grösserem Feld oder mit «Öffnen». */
function kurz(u, E, LI) {
  const g = T.gn, A = window.FWADR || { SPEC: {}, DIG: {} }, out = [];
  if (T.x) out.push('<p class="cgx">X – reagiert gefährlich mit Wasser: kein Wasser ohne Fachleute!</p>');
  if (u.length === 4 && LI && !E) out.push(`<p class="cgk1">UN ${esc(u)}: nicht in der Stoffliste</p>`);
  let e = null;
  if (E) {
    const m = g ? E.filter(x => x[2] === g || x[2] === 'X' + g) : [];
    if (g && !m.length) out.push(`<p class="cgw">Gefahrnummer ${esc(g)} passt laut ADR nicht zu UN ${esc(u)} – Tafel nochmals ablesen</p>`);
    e = (m[0] || E[0]);
    out.push(`<p class="cgk1" title="${esc(e[3])}">${esc(e[3])}</p>`);
  }
  const gg = (e && e[2]) || g, haupt = gg ? (A.SPEC[gg.replace(/^X/, '')] || A.DIG[gg.replace(/^X/, '')[0]] || '') : '';
  const z = [e ? 'Klasse ' + esc(e[0]) : '', gg ? 'Gefahrnummer ' + esc(gg) : '', haupt ? esc(haupt) : ''].filter(Boolean);
  if (z.length) out.push(`<p class="cgk2">${z.join(' · ')}</p>`);
  if (E && E.length > 1) out.push(`<p class="cgk3">${E.length} Eintragungen in Tabelle A – Feld grösser ziehen oder «Öffnen»</p>`);
  return out.join('');
}
function zeig() {
  T = { gn: gn.value.replace(/\D/g, ''), un: un.value.replace(/\D/g, ''), x: !!T.x };
  try { localStorage.setItem(K, JSON.stringify(T)); } catch (e) {}
  bx.classList.toggle('on', T.x); bx.setAttribute('aria-pressed', String(T.x));
  const h = window.FWADR ? FWADR.html(T.gn, T.un, T.x) : '', u = T.un, LI = window.FWUN_LISTE, E = u.length === 4 && LI ? LI.d[u] : null;
  const leer = '<p class="mute">Zahlen der orangen Tafel eingeben: oben die Gefahrnummer, unten die UN-Nummer.</p>';
  $('#cgRes').innerHTML = (u.length !== 4 ? '' : !LI ? '<p class="mute">Stoffliste wird geladen …</p>' : E ? FWADR.stoff(u, T.gn) : `<div class="cgst leer"><small>UN ${esc(u)}</small>Nicht in der Stoffliste (ADR).</div>`) + h || leer;
  $('#cgKurz').innerHTML = kurz(u, E, LI) || leer;
  const o = new URLSearchParams(); if (T.gn) o.set('gn', T.gn); if (u) o.set('un', u); if (T.x) o.set('x', '1');
  $('#cgOpen').href = '../gefahrgut/' + (o.toString() ? '#' + o.toString() : '');   // «Öffnen» nimmt die Tafel mit
  $('#cgSuch').hidden = u.length !== 4 || !LI || !!E; $('#cgSuchN').textContent = u;
  $('#cgStand').textContent = LI ? `Stoffliste ${LI.stand} · ${LI.n} UN-Nummern` : '';
  if (u.length === 4 && !LI) liste().then(l => { if (l) zeig(); });
}
let NET = null, EID = null, unG = null, warte = null, letzte = null, offen = null;   // offen: ohne Einsatz eingegebene Tafel
const FREI = window.FWGeteilt ? FWGeteilt.entwurf('cw-tafel-frei') : null;
function jetzt() {
  if (!warte) return; clearTimeout(warte); warte = null;
  if (!NET || !EID) { if (FREI) FREI.merke({ tf: { gn: T.gn || '', un: T.un || '', x: !!T.x } }); return; }
  offen = null; if (FREI) FREI.leeren();
  NET.F.setDoc(NET.F.doc(NET.fs, 'journale', EID, 'lage', 'gefahrgut'), { tf: { gn: T.gn || '', un: T.un || '', x: !!T.x }, t: Date.now() }, { mergeFields: ['tf.gn', 'tf.un', 'tf.x', 't'] }).catch(() => {});
}
const senden = () => { clearTimeout(warte); warte = setTimeout(jetzt, 500); };
addEventListener('pagehide', jetzt);
function zeigen(v) {
  if (!v || warte || document.activeElement === gn || document.activeElement === un) return;   // eigene Eingabe noch unterwegs
  gn.value = v.gn || ''; un.value = v.un || ''; T.x = !!v.x; zeig();
}
for (const el of [gn, un]) el.addEventListener('blur', () => setTimeout(() => zeigen(letzte), 50));
function einsatz(id) {
  if (id === EID) return;
  jetzt(); if (unG) { unG(); unG = null; }
  EID = id; letzte = null; if (!id) return;
  let vorher = ''; try { vorher = localStorage.getItem('cw-tafel-ein') || ''; localStorage.setItem('cw-tafel-ein', id); } catch (e) {}
  offen = FREI.frisch().tf || null;
  if (vorher !== id && !offen) { gn.value = ''; un.value = ''; T.x = false; zeig(); }   // anderer Einsatz: leere Tafel
  let erstes = true;
  unG = NET.F.onSnapshot(NET.F.doc(NET.fs, 'journale', id, 'lage', 'gefahrgut'), { includeMetadataChanges: true }, d => {
    if (d.metadata.fromCache && !d.exists()) return;
    const x = d.exists() ? d.data() : {}; letzte = x.tf || null;
    if (erstes) {
      const neuer = offen && (!x.tf || offen.t > (x.t || 0)) ? offen.v : null;   // gilt auch gegenüber dem alten Stand aus dem Gerätespeicher
      if (neuer) letzte = neuer;
      if (!d.metadata.fromCache) {
        erstes = false; offen = null; FREI.leeren();
        if (neuer) NET.F.setDoc(NET.F.doc(NET.fs, 'journale', id, 'lage', 'gefahrgut'), { tf: neuer, t: Date.now() }, { mergeFields: ['tf.gn', 'tf.un', 'tf.x', 't'] }).catch(() => {});
      }
    }
    zeigen(letzte);
  }, () => {});
}
gn.addEventListener('input', () => { zeig(); senden(); }); un.addEventListener('input', () => { zeig(); senden(); });
bx.addEventListener('click', () => { T.x = !T.x; zeig(); senden(); });
if (window.FWGeteilt) FWGeteilt.start((window.FW_CONFIG || {}).firebase, (F, fs) => { NET = { F, fs }; if (window.FWEinsatz) FWEinsatz.folge(F, fs, einsatz); });
$('#cgSuch').addEventListener('click', () => { if (T.un.length === 4) window.open('https://www.google.com/search?q=' + encodeURIComponent('UN ' + T.un + ' Gefahrgut Stoff ERICard'), '_blank', 'noopener'); });
zeig();
})();
