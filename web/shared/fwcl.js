/* Checklisten – gemeinsames Format für die Kacheln «Checkliste» und «Einsatzleiter».
   Eine Checkliste ist Text, eine Zeile pro Punkt:
     # Abschnitt        → Zwischentitel
     ! Punkt            → Pflichtpunkt (rot, bis abgehakt)
     Punkt              → normaler Punkt
     > Erklärung        → Erklärung ohne Haken (klein, grau) unter dem Punkt davor bzw. unter dem Titel; zählt nicht mit
   Entwurf in Anlehnung an die Abläufe aus dem FKS-Basiswissen – eigene Kurzfassung, mit euren Unterlagen abgleichen. */
(function () {
'use strict';
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); }
function parse(text) {
  const secs = []; let cur = { title: '', items: [] }; const seen = {};
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim(); if (!l) continue;
    if (l.startsWith('>')) { const n = l.replace(/^>+\s*/, ''); if (!n) continue; const o = cur.items.length ? cur.items[cur.items.length - 1] : cur; o.note = o.note ? o.note + '\n' + n : n; continue; }
    if (l.startsWith('#')) { if (cur.items.length || cur.title) secs.push(cur); cur = { title: l.replace(/^#+\s*/, ''), items: [] }; continue; }
    const pflicht = l.startsWith('!'), t = l.replace(/^[!\-–•*]\s*/, '').trim(); if (!t) continue;
    let id = hash(cur.title + '|' + t); while (seen[id]) id += 'x'; seen[id] = 1;
    cur.items.push({ id, text: t, pflicht });
  }
  if (cur.items.length || cur.title) secs.push(cur);
  return secs;
}
// Erklärung als HTML (klein, grau, ohne Haken); esc = Escape-Funktion der App
const note = (o, esc, cls) => o && o.note ? `<span class="${cls || 'cl-nt'}">${o.note.split('\n').map(esc).join('<br>')}</span>` : '';
const items = text => parse(text).flatMap(s => s.items.map(i => ({ ...i, sec: s.title })));
const DEFAULTS = [
  { id: 'cl-brand', name: 'Brand', prio: 2, trig: 'Brand, Feuer, Gebäudebrand, Wohnungsbrand, Kaminbrand, Rauch, Rauchentwicklung', text:
`# Anfahrt
Einsatzort, Stichwort und Meldebild bestätigt
Einsatzplan vorhanden? (Einsatzdokumente)
Wind, Wetter und Anfahrtsweg beachtet
# Ankunft / Erkundung
Fahrzeuge geordnet aufgestellt, Zufahrt für Nachfolgende frei
Kontakt mit Meldern, Hauswart oder Verantwortlichen
! Personen in Gefahr? Anzahl und Ort geklärt
Brandobjekt, Brandausdehnung und Rauchausbreitung beurteilt
! Besondere Gefahren geprüft: Gas, Strom, Gefahrstoffe, Einsturz, Photovoltaik, Batteriespeicher
# Entschluss / Befehle
Retten vor Halten vor Schützen vor Bewältigen
Einsatzabschnitte festgelegt, falls nötig
! Atemschutzüberwachung gestartet
! Sicherheitstrupp bereitgestellt
Wasserversorgung sichergestellt (Hydrant, Relais)
# Führung
Alarmstufe genügend? Nachalarmierung geprüft
Polizei, Rettungsdienst, Werke (Strom/Gas) informiert
Lagebeurteilung regelmässig wiederholt
Rückmeldung an die Einsatzzentrale
# Abschluss
Nachkontrolle, Brandwache nötig?
Objekt übergeben (Eigentümer, Polizei)
Material und Atemschutz zurück, Einsatzrapport` },
  { id: 'cl-bma', name: 'BMA', prio: 1, trig: 'BMA, Brandmeldeanlage, Brandmelder, Brandfallsteuerung', text:
`# Anfahrt
Objekt und Einsatzplan geprüft, Feuerwehrschlüsseldepot (FSD) bekannt
# Ankunft
FSD geöffnet, Schlüssel entnommen
Brandmeldezentrale bzw. Feuerwehr-Bedienfeld aufgesucht
Ausgelöste Meldergruppe und Melder abgelesen
Laufkarte bzw. Einsatzplan zur Meldergruppe genommen
# Erkundung
! Erkundung mit geschütztem Trupp zum ausgelösten Melder
Kontakt mit Verantwortlichen bzw. Betreiber
Ursache festgestellt: Brand, Täuschung, Technik, Arbeiten
# Bei Brand
Weiter nach Checkliste Brand
# Bei Fehlalarm
Ursache festgehalten
Anlage nur durch Berechtigte bzw. nach Vorgabe zurückgestellt
Objekt an Verantwortliche übergeben
! Schlüssel ins FSD zurück, FSD verschlossen
Rückmeldung an die Einsatzzentrale` },
  { id: 'cl-strasse', name: 'Strassenrettung', prio: 1, trig: 'Fahrzeugbrand, Verkehrsunfall, VU, eingeklemmt, Person eingeklemmt, Strassenrettung, Autobahn', text:
`# Ankunft / Sicherheit
! Unfallstelle abgesichert (Fahrzeugstellung, Warnung des Verkehrs)
! Eigenschutz: Warnkleider, Brandschutz bereit
Lage erkundet: Anzahl Fahrzeuge und Personen, Eingeklemmte?
Gefahren: auslaufende Stoffe, Elektro- oder Gasfahrzeug, Airbags
# Rettung
Fahrzeuge stabilisiert
Zugang zum Patienten, Betreuung durch eine Person
Rettungsöffnung mit Rettungsdienst abgesprochen
Fahrzeug-Rettungsdatenblatt beachtet (Kachel Strassenrettung)
# Abschluss
Patient übergeben
Ausgelaufene Stoffe gebunden, Strasse an Polizei übergeben
Material zurück, Einsatzrapport` }
];
/* GAMS-Regel für Gefahrgut (Bastian 2026-12-26): ECHTE Checkliste, kein Muster. Wird einmal von selbst in cl_vorlagen angelegt
   (Merker config/checklisten.gams, damit sie nach dem Löschen nicht wiederkommt); Text und Stichworte danach in der App «Checklisten».
   Auch direkt in der Kachel «Chemiewehr» (web/chemiewehr/gams.html) – gleiche Häkchen wie im Einsatzleiter (el_einsaetze.ticks). */
const GAMS = { id: 'cl-gams', name: 'GAMS Gefahrgut', prio: 1, trig: 'Gefahrgut*, Chemie*, Chemikalie*, Gefahrstoff*, ABC', text:
`# G · Gefahr erkennen
! Gefahr erkannt: Orange Tafel, Gefahrzettel, Beförderungspapiere
Wind und Gelände beurteilt, Anfahrt mit dem Wind im Rücken
Stoff beurteilt: fest, flüssig oder Gas, Menge, Dampf, Rauch, Geruch
# A · Absperren
! Abgesperrt: Abstand halten, Gefahrenbereich festgelegt
Zutritt nur mit Schutzausrüstung
Kanalisation und Gewässer geprüft
# M · Menschenrettung
! Menschenrettung nur mit passender Schutzausrüstung
Betroffene ausserhalb des Gefahrenbereichs gesammelt, gegen den Wind
# S · Spezialkräfte
! Spezialkräfte alarmiert: Chemiewehr-Stützpunkt
Polizei, Rettungsdienst und Einsatzzentrale informiert` };
async function seed(F, fs, list, by) {
  if ((list || []).some(c => c.id === GAMS.id) || seed.busy) return; seed.busy = true;
  try {
    const m = F.doc(fs, 'config', 'checklisten'), d = await F.getDoc(m);
    if (d.exists() && d.data().gams) return;
    await F.setDoc(F.doc(fs, 'cl_vorlagen', GAMS.id), { ...GAMS, upd: Date.now(), by: by || '' });
    await F.setDoc(m, { gams: Date.now() }, { merge: true });
  } catch (e) { seed.busy = false; }
}
/* Passende Checklisten für einen Einsatz – wichtigste (Wichtigkeit 1) und mit den meisten Treffern zuoberst */
// Bei passendem Stichwort: direkt im Feld «Checklisten» öffnen (true) oder nur in der Auswahl anbieten (false).
// Ersetzt die frühere Wichtigkeit Hoch/Normal/Tief (Bastian 2026-12-28); alte Listen: Hoch + Normal = direkt, Tief = nur Auswahl.
// «prio» bleibt nur noch für die Reihenfolge, wenn mehrere passen.
const auf = c => !!c && (typeof c.auf === 'boolean' ? c.auf : (c.prio || 2) <= 2);
function match(list, e) {
  const txt = window.FWMatch ? window.FWMatch.einsatzText(e) : '';
  return (list || []).map(c => ({ c, kw: window.FWMatch ? window.FWMatch.hit(c.trig, txt) : [] })).filter(x => x.kw.length)
    .sort((a, b) => (a.c.prio || 2) - (b.c.prio || 2) || b.kw.length - a.kw.length || a.c.name.localeCompare(b.c.name, 'de'));
}
const CACHE = 'fw-checklisten';
const readCache = () => { try { const v = JSON.parse(localStorage.getItem(CACHE)); return Array.isArray(v) ? v : null; } catch (e) { return null; } };
const writeCache = l => { try { localStorage.setItem(CACHE, JSON.stringify(l)); } catch (e) {} };
window.FWCL = { parse, items, note, auf, hash, DEFAULTS, GAMS, seed, match, readCache, writeCache };
})();
