/* Einsatzdaten teilen – gemeinsame Liste der teilbaren Felder und Standard-Auswahl.
   Genutzt von der App «Einsatzdaten teilen» (web/teilen) und von Einstellungen (Standard-Auswahl beim Teilen).
   Firestore config/teilen = { felder: ['einsatz', …], upd, by }. Fehlt das Dokument, gilt die eingebaute Auswahl (std: true).
   Empfänger sehen eine Freigabe nur an (ansicht.html). Einzige Ausnahme (wenn freigegeben): «Auftrag erhalten» bestätigen
   und melden, mit welchen Fahrzeugen sie anrücken (eigene Sammlungen sh_ok / sh_rueck, nie die Einsatzdaten selbst).
   Nie teilbar: Notizen des Einsatzleiters, Personen-Namen aus Atemschutz und Mittel, Bilder, Einsatzpläne. */
(function () {
  const KEY = 'fw-teilen-std';
  /* ok + rueck (Bastian 2026-12-25): der Empfänger bestätigt zuoberst «Auftrag erhalten» und meldet, mit welchen Fahrzeugen
     er anrückt (shared/fwrueck.js). Keine Daten von uns, nur ein Knopf für den Empfänger. Standard eingeschaltet. */
  const FIELDS = [
    ['ok', 'Empfänger bestätigt «Auftrag erhalten»', true], ['rueck', 'Empfänger meldet: mit welchen Fahrzeugen', true],
    ['einsatz', 'Einsatz & Alarmzeit', true], ['adresse', 'Adresse', true], ['karte', 'Standort auf Karte', true], ['el', 'Einsatzleiter', true],
    ['skizze', 'Lageskizze (Karte)', false], ['ap', 'Absprachepunkte', false], ['mittel', 'Mittel im Einsatz', false],
    ['tel', 'Telefon EL / KP', false], ['lage', 'Lagemeldung', true], ['treff', 'Treffpunkt / Zufahrt', false], ['jprio', 'Journal: Prio-Meldungen', false],
    ['jalle', 'Journal: alle Einträge', false], ['asue', 'Atemschutz: Übersicht', false], ['sperren', 'Aktive Strassensperren', false]
  ];
  const keys = new Set(FIELDS.map(f => f[0]));
  // Neue Felder, die auch bei schon gespeicherter Standard-Auswahl eingeschaltet sind, bis sie in Einstellungen einmal gespeichert wurden
  const NEU = ['ok', 'rueck'];
  const eingebaut = () => FIELDS.filter(f => f[2]).map(f => f[0]);
  const clean = l => { const s = new Set((Array.isArray(l) ? l : []).filter(k => keys.has(k))); if (s.has('jalle')) s.delete('jprio'); return FIELDS.map(f => f[0]).filter(k => s.has(k)); };
  const T = {
    FIELDS, eingebaut, clean,
    /* Gespeicherte Standard-Auswahl (aus Einstellungen) oder die eingebaute */
    standard() { try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && Array.isArray(v.felder)) { const k = Array.isArray(v.kennt) ? v.kennt : []; return clean([...v.felder, ...NEU.filter(x => !k.includes(x))]); } } catch (e) {} return eingebaut(); },
    kennt: () => FIELDS.map(f => f[0]),
    gespeichert() { try { return !!(JSON.parse(localStorage.getItem(KEY)) || {}).felder; } catch (e) { return false; } },
    write(v) { try { if (v && Array.isArray(v.felder)) localStorage.setItem(KEY, JSON.stringify({ felder: clean(v.felder), kennt: Array.isArray(v.kennt) ? v.kennt : [], upd: v.upd || 0 })); else localStorage.removeItem(KEY); } catch (e) {} },
    /* Live mitlesen: cb(felder) */
    watch(F, fs, cb) {
      try { return F.onSnapshot(F.doc(fs, 'config', 'teilen'), d => { if (!d.exists() && d.metadata.fromCache) return; T.write(d.exists() ? d.data() : null); cb && cb(T.standard()); }, () => {}); }
      catch (e) { return () => {}; }
    },
    /* Einfache Prüfung einer Mailadresse */
    mailOk: m => /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[a-z]{2,}$/i.test(String(m || '').trim())
  };
  window.FWTeilen = T;
})();
