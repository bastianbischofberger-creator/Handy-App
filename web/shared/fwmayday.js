/* Mayday (Atemschutz): gemeinsame Teile für Atemschutzüberwachung, Einsatzleiter/FU, ELW-Bildschirm und Einstellungen.
   Bastian 2026-12-23: Mayday-Knopf in der Atemschutzüberwachung, Checkliste in Einstellungen › Apps › Atemschutzüberwachung anpassbar.
   Daten: im ASÜ-Einsatz (Firestore einsaetze/<id>) Feld «mayday»:
     { id, t (ausgelöst), by (Rolle (Name)), tid (Trupp-ID oder ''), nr, stock, ck: { <Index>: Zeit }, end (Zeit, wenn beendet), ende (Ausgang) }
   Checkliste: config/settings Feld «mayday» = Liste von Texten. Ohne Eintrag gilt STD. */
(function () {
  const STD = [
    'Rettungstrupp einsetzen',
    'Funkdisziplin: Kanal frei für den Trupp in Not',
    'Standort, Namen und Lage erfragen',
    'Sanität / Rettungsdienst bereitstellen'
  ];
  const clean = l => (Array.isArray(l) ? l : []).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, 120)).filter(Boolean).slice(0, 15);
  const z2 = n => String(n).padStart(2, '0');
  window.FWMayday = {
    STD,
    clean,
    // Checkliste aus den Einstellungen (config/settings.mayday), sonst die eingebaute
    liste(settings) { const l = clean(settings && settings.mayday); return l.length ? l : STD.slice(); },
    // laufender Mayday aus den Einsatzdaten (oder null)
    aktiv(meta) { const m = meta && meta.mayday; return m && m.t && !m.end ? m : null; },
    // Punkt der Checkliste mit Rettungstrupp-Knopf
    istRett: txt => /rettungstrupp|sicherheitstrupp/i.test(txt || ''),
    // Laufzeit mm:ss (ab 1 Std. h:mm:ss)
    uhr(ms) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
      return (h ? h + ':' + z2(m) : z2(m)) + ':' + z2(s % 60); },
    // kurze Bezeichnung: «Trupp 4 · 2. OG» oder «Trupp noch unbekannt»
    wer(M) { return M && M.nr ? 'Trupp ' + M.nr + (M.stock ? ' · ' + M.stock : '') : 'Trupp noch unbekannt'; }
  };
})();
