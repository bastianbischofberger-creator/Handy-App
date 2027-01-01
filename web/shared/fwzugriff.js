/* Zugriff pro Rolle – Feuerwehr RTL.
   In den Einstellungen legt der Administrator Rollen an (welche Apps) und Benutzer (E-Mail-Konto + Rolle).
   Firestore: rollen/{rid} {name, apps:[...]}, benutzer/{email} {name, email, rolle, rollen:[rid, …], aktiv}.
   Mehrere Rollen pro Person: nach dem Login wählt man auf dem Gerät, als welche Rolle man arbeitet («fw-rolle-wahl»).
   Für Journale usw.: FWZugriff.read() liefert { name: Name der Person, rolle: gewählte Rolle, email, admin }.
   Dieses Skript wird in jede App eingebunden: <script src="../shared/fwzugriff.js?v=5" data-app="asue"></script>
   Eine Anmeldung gilt für alle Apps (verbinden). Auf der Startseite kann man sich anmelden (startKonto/anmelden).
   In den Apps meldet es sich NICHT selbst an. Ist in der App ein Konto angemeldet, prüft es dessen Rolle (Firestore REST)
   und sperrt die App mit einem Hinweis, wenn die Rolle sie nicht freigibt. Ohne Anmeldung bleibt alles wie bisher.
   Der Administrator (OWNER) hat immer alle Apps – er kann sich nicht aussperren. */
(function () {
  'use strict';
  const OWNER = ['bastian.bischofberger@bluewin.ch'];
  const PROJECT = 'asue-e0f21';
  const FBV = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const KEY = 'fw-zugriff';
  // Jede App kann später eine Liste «rechte: [{ id, name }]» bekommen – dann erscheinen die Häkchen dafür in den Einstellungen › Rollen.
  const APPS = [
    { id: 'einsatzleiter', name: 'Einsatzleiter', path: 'einsatzleiter', rechte: [
      // Bastian 2026-12-25: Einsatzleiter und Stellvertretung bestätigen einen Mayday mit Eintrag ins Journal (shared/fwmayday.js)
      { id: 'mayday', name: 'Mayday bestätigen mit Eintrag ins Journal (Einsatzleiter / Stellvertretung)', standard: true },
      // Regel Offen → Geschlossen → Archiviert (shared/fwstatus.js): ohne dieses Recht kein «Einsatz beenden»
      { id: 'schliessen', name: 'Einsatz beenden = zentral schliessen in allen Apps auf allen Geräten', standard: true }
    ] },
    // Dashboard Führungsunterstützung (web/fu): gleiche Felder wie der Einsatzleiter, eigene Anordnung, ohne Übergabe/Beenden
    { id: 'fu', name: 'Führungsunterstützung (Dashboard)', path: 'fu', rechte: [
      { id: 'schliessen', name: 'Einsatz beenden = zentral schliessen in allen Apps auf allen Geräten', standard: true }
    ] },
    // Checklisten (Bastian 2026-12-26): ohne Häkchen «bearbeiten» nur ansehen und Zuordnung testen
    { id: 'checkliste', name: 'Checkliste', path: 'checkliste', rechte: [
      { id: 'bearbeiten', name: 'Checklisten erstellen, ändern und löschen (auch Stichworte)', standard: true }
    ] },
    { id: 'asue', name: 'Atemschutzüberwachung', path: 'asue', rechte: [
      { id: 'trupps', name: 'Trupps und Überwachung (Bearbeiten: inkl. Stockwerke im Gebäude und Atemschutznotfall; Ansehen: inkl. Journal als PDF)', stufen: true, standard: 'bearbeiten' },
      { id: 'gebaeude', name: 'Gebäudeansicht ansehen (auch allein, z. B. für FU)', standard: true },
      { id: 'einsatz', name: 'Einsatz eröffnen und abschliessen', standard: true },
      { id: 'einstellungen', name: 'Einstellungen der App ändern (Grunddaten, Personal)', standard: true },
      // Ansicht «Offizier» (web/aso, Bastian 2026-12-30): Umschalter Überwacher / Offizier oben in der App. Neuer Auftrag braucht zusätzlich «Trupps … Bearbeiten».
      { id: 'offizier', name: 'Atemschutzoffizier: Knopf zum Wechseln Überwacher / Offizier sehen (Dashboard mit Feldern; mit «Trupps» Bearbeiten auch Trupps einen neuen Auftrag geben)', standard: false } ] },
    // Rechte mit «stufen»: pro Bereich kein Zugriff / Ansehen / Bearbeiten (gespeichert als 'bereich:sehen' oder 'bereich:bearbeiten').
    // standard = was gilt, solange eine Rolle für diese App noch keine Häkchen gespeichert hat (und was bei neuen Häkchen vorgewählt ist).
    { id: 'mehrfach', name: 'Mehrfachereignisse', path: 'mehrfach', rechte: [
      { id: 'erfassung', name: 'Auftragserfassung', stufen: true, standard: 'bearbeiten' },
      { id: 'bewaeltigung', name: 'Ereignisbewältigung', stufen: true, standard: 'bearbeiten' },
      { id: 'personal', name: 'Personal / Fahrzeuge / Dritte', stufen: true, standard: 'bearbeiten' },
      { id: 'journal', name: 'Journal & Infos für den Bildschirm', stufen: true, standard: 'bearbeiten' },
      { id: 'eroeffnen', name: 'Ereignis eröffnen und abschliessen', standard: true },
      { id: 'rapport', name: 'Rapport als PDF exportieren', standard: true },
      { id: 'loeschen', name: 'Aufträge oder ganzes Ereignis löschen', standard: false }
    ] },
    { id: 'lagekarte', name: 'Lagekarte & Kartendruck', path: '' },
    { id: 'journal', name: 'Einsatzjournal', path: 'journal', rechte: [
      { id: 'neu', name: 'Neues Journal eröffnen' },
      { id: 'schreiben', name: 'Einträge schreiben (inkl. Diktat)' },
      { id: 'aendern', name: 'Einträge ändern, Prio markieren, Journal-Angaben ändern' },
      { id: 'eintrag_loeschen', name: 'Einträge löschen' },
      { id: 'abschliessen', name: 'Journal abschliessen / wieder öffnen' },
      { id: 'journal_loeschen', name: 'Ganzes Journal löschen' },
      { id: 'pdf', name: 'PDF exportieren' }
    ] },
    // Mittelübersicht (eigene Fahrzeuge, eingerückte AdF, Partner & Externe) – gleiche Daten wie im Journal und Einsatzleiter
    { id: 'mittel', name: 'Mittel', path: 'mittel', rechte: [
      { id: 'bearbeiten', name: 'Mittel abhaken, AdF und Partner & Externe eintragen', standard: true }
    ] },
    // Alarmstufenerhöhung / Nachaufgebot (shared/fwnach.js) – gleiche Daten im Einsatzleiter-Feld und im Einsatzjournal.
    // Die App alarmiert nicht selbst; «Aufbieten» hält fest, was über die Notrufzentrale aufgeboten wurde (Journal + Mittel).
    { id: 'alarmstufe', name: 'Alarmstufe (Nachaufgebot)', path: 'alarmstufe', rechte: [
      { id: 'aufbieten', name: 'Alarmstufe erhöhen, nachalarmieren, «vor Ort» und «abbestellt» eintragen', standard: true }
    ] },
    // Führungsstruktur (Führungswechsel): Ansehen = App öffnen dürfen
    { id: 'fuehrung', name: 'Führungsstruktur', path: 'fuehrung', rechte: [
      { id: 'bearbeiten', name: 'Führungswechsel erfassen und Führungsstruktur ändern', standard: true }
    ] },
    // Rapporte (Absprache- und Lagerapport): Folien vorbereiten und von Hand auf dem ELW-Bildschirm zeigen
    { id: 'rapport', name: 'Absprache- und Lagerapport', path: 'rapport', rechte: [
      { id: 'vorbereiten', name: 'Rapporte planen und Folien vorbereiten', standard: true },
      { id: 'zeigen', name: 'Rapport auf dem ELW-Bildschirm zeigen, blättern und beenden', standard: true }
    ] },
    // Einsatzdisplay ELW: einstellen, was der Bildschirm (TV) im ELW zeigt. Der TV selbst braucht keine Anmeldung (fester Link).
    { id: 'elw', name: 'Einsatzdisplay ELW', path: 'elw' },
    // Funkkanäle (Polycom, Florian-Funk): gemeinsame Liste config/funk (shared/fwfunk.js). Ansehen = App öffnen.
    { id: 'funk', name: 'Funkkanäle', path: 'funk', rechte: [
      { id: 'bearbeiten', name: 'Funkkanäle eintragen, ändern, sortieren und löschen', standard: true }
    ] },
    // Fahrtenbuch: Ansehen = App öffnen (Statistik). Lenker erfassen Fahrten per QR-Code ohne Login (fahrt.html, nicht gesperrt).
    { id: 'fahrtenbuch', name: 'Fahrtenbuch', path: 'fahrtenbuch', rechte: [
      { id: 'bearbeiten', name: 'Fahrten nachtragen, korrigieren und löschen', standard: true },
      { id: 'qr', name: 'QR-Codes und Fahrzeug-Einstellungen verwalten (Kraftstoff, Anfangsstand)', standard: true },
      // Bastian 2026-12-28: bestätigte Rückfragen (Km-Stand/Liter) als Meldung «Zu prüfen» – die Rolle teilt er selbst zu
      { id: 'fragen', name: 'Fragen beim Erfassen und Grenzwerte (Kilometer, Liter) verwalten – gleich wie in Einstellungen', standard: false },
      { id: 'pruefen', name: 'Meldungen «Zu prüfen» erhalten und erledigen (Km-Stand oder Liter trotz Rückfrage bestätigt)', standard: false },
      // Bastian 2026-12-28: Export (Excel, PDF, Word, Text) und Auswertung pro Fahrzeug / Person – die Rollen teilt er selbst zu
      { id: 'export', name: 'Fahrten exportieren (Excel, PDF, Word, Text)', standard: false },
      { id: 'auswertung', name: 'Auswertungen pro Fahrzeug oder Person (mit PDF)', standard: false }
    ] },
    // Materialverwaltung: Meldungen (Schaden/Verlust) und QR-Codes drucken (Atemschutz pro Person, Fahrzeuge, Büro Materialwart).
    // Melden geht per QR-Code ohne Login (melden.html, nicht gesperrt). Fahrzeug-Codes = dieselben wie im Fahrtenbuch.
    { id: 'material', name: 'Materialverwaltung', path: 'material', rechte: [
      { id: 'meldungen', name: 'Meldungen bearbeiten (Status, Notiz, löschen)', standard: true },
      { id: 'qr', name: 'QR-Codes erstellen und drucken', standard: true },
      { id: 'geraete', name: 'Geräte hinzufügen, ändern und löschen', standard: true }
    ] },
    // Zeit- und Schichtplanung (bis 2027-01-02 «Schichtplanung / Brandwache»): Zeitachse + Brandwachen. Ansehen = App öffnen.
    // Eigenes Häkchen für die Zeitachse (Bastian 2027-01-02: «eigenes häkchen!»); Brandwachen planen bleibt wie bisher mit der App.
    { id: 'schicht', name: 'Zeit- und Schichtplanung', path: 'schicht', rechte: [
      { id: 'zeit', name: 'Zeitachse bearbeiten: Fixpunkte eintragen, verschieben, erledigen und löschen, Pendenzen abhaken, Anlässe ohne Einsatz', standard: true }
    ] },
    { id: 'schaden', name: 'Schadenmeldung', path: 'schaden' },
    { id: 'wasser', name: 'Wassertransport', path: 'wasser' },
    // Maschinist (Bastian 2026-12-28): Handy im Fahrzeug – Fahrzeugdaten, Einsatz, Status, Beladeplan, Checklisten, Ortung.
    // Anfangs hat keine Rolle die App (nur Administratoren); Bastian gibt sie über die Rollen frei.
    { id: 'maschinist', name: 'Maschinist', path: 'maschinist', rechte: [
      { id: 'status', name: 'Status melden (Ausgerückt, Vor Ort) mit Eintrag ins Journal', standard: true },
      { id: 'checklisten', name: 'Checklisten der Fahrzeuge erstellen, ändern und löschen', standard: false }
    ] },
    { id: 'bilder', name: 'Einsatzbilder', path: 'bilder' },
    { id: 'strasse', name: 'Strassenrettung', path: 'strasse' },
    // Chemiewehr (web/chemiewehr: Kacheln Gefahrgut + GAMS-Checkliste) läuft über dasselbe Recht wie Gefahrgut (Bastian 2026-12-26)
    { id: 'gefahrgut', name: 'Chemiewehr (Gefahrgut, GAMS-Checkliste, Merkblätter)', path: 'gefahrgut', rechte: [
      // Merkblätter werden im Wiki gespeichert (Kategorie «Chemie»), dieses Recht gilt aber auch ohne Recht auf die App Wiki (Bastian 2026-12-26)
      { id: 'merk', name: 'Merkblätter (Bearbeiten: PDF hochladen und löschen, gespeichert im Wiki)', stufen: true, standard: 'bearbeiten' }
    ] },
    { id: 'alarm', name: 'Alarmdisplay', path: 'alarm' },
    { id: 'aufgebot', name: 'Handy-Alarm', path: 'aufgebot', rechte: [
      { id: 'ansehen', name: 'Alarme und Rückmeldungen ansehen' },
      { id: 'ausloesen', name: 'Alarm auslösen' },
      { id: 'beenden', name: 'Alarm beenden' },
      { id: 'handys', name: 'Handys anmelden und entfernen' }
    ] },
    // Anleitungen: für alle Rollen offen (frei), damit jede und jeder die Bedienung nachlesen kann (Bastian 2026-12-23)
    { id: 'anleitungen', name: 'Anleitungen', path: 'anleitungen', frei: true },
    { id: 'wiki', get name() { return window.FWPlattform ? FWPlattform.wiki() : 'RTL Wiki'; }, path: 'wiki' },   // Name aus Einstellungen › Apps › Wiki
    { id: 'teilen', name: 'Einsatzdaten teilen', path: 'teilen' },
    { id: 'route', name: 'Route & Sperren', path: 'route' },
    // Ansehen und Öffnen der Pläne = Zugriff auf die App. Alle Rechte stehen auf «standard: true», damit niemand etwas verliert,
    // solange für die Rolle noch keine Häkchen gespeichert sind. Platz für «Einsatzplan erstellen» (kommt später).
    { id: 'plaene', name: 'Einsatzpläne', path: 'plaene', rechte: [
      { id: 'erstellen', name: 'Neue Pläne erstellen (auch temporäre); eigene temporäre Pläne ändern und löschen', standard: true },
      { id: 'bearbeiten', name: 'Alle Pläne bearbeiten (inkl. neue erstellen, Musterpläne, Standard-Distanz)', standard: true },
      { id: 'loeschen', name: 'Alle Pläne löschen', standard: true }
    ] },
    { id: 'archiv', name: 'Einsatzarchiv', path: 'archiv', rechte: [
      { id: 'journal', name: 'Journale ansehen', standard: true },
      { id: 'asue', name: 'Atemschutzüberwachung ansehen', standard: true },
      { id: 'mf', name: 'Mehrfachereignisse ansehen', standard: true },
      { id: 'bilder', name: 'Bilder ansehen', standard: true },
      { id: 'lage', name: 'Lageskizze ansehen', standard: true },
      { id: 'el', name: 'Einsatzleiter-Angaben ansehen (Checkliste, Alarmstufe)', standard: true },
      { id: 'mittel', name: 'Mittelübersicht ansehen (was im Einsatz war)', standard: true },
      { id: 'fuehrung', name: 'Führungsstruktur ansehen (Organigramm)', standard: true },
      { id: 'download', name: 'Herunterladen (Downloadcenter und ZIP)', standard: true },
      // Regel Offen → Geschlossen → Archiviert (Bastian 2026-12-27, shared/fwstatus.js)
      { id: 'abschliessen', name: 'Einsatz schliessen und wieder eröffnen (zentral für alle Apps; wieder eröffnen während der Frist aus Einstellungen › Plattform)', standard: true },
      { id: 'archivieren', name: 'Einsatz archivieren (endgültig ablegen) und auch nach Ablauf der Frist noch wieder eröffnen, z. B. Kommandant', standard: false },
      // Bastian 2026-12-27: wer nicht archivieren darf, sieht archivierte Einsätze nur mit diesem Recht
      { id: 'archiv_sehen', name: 'Archivierte Einsätze ansehen (wer archivieren darf, sieht sie immer)', standard: false }
    ] },
    // Meldungen (Bastian 2026-12-29): Rückmeldungen über den Knopf «Meldung» im Kopf. Demozugang sieht die App immer (tester: true),
    // Administrator alles. Anderen über die Rolle freigeben: App = ansehen, Häkchen = Knopf / bearbeiten.
    { id: 'meldungen', name: 'Meldungen (Rückmeldungen der Tester)', path: 'meldungen', tester: true, rechte: [
      { id: 'melden', name: 'Knopf «Meldung» oben in allen Apps: Stelle einzeichnen und Meldung senden', standard: false },
      { id: 'bearbeiten', name: 'Meldungen bearbeiten (Stand, Antwort, löschen)', standard: false }
    ] },
    // Alarmeingang (Bastian 2027-01-01): Überwachung des Server-Programms, das die Alarm-Mails liest; Testfeld. Ansehen + Testen = App öffnen.
    { id: 'alarmeingang', name: 'Alarmeingang (Alarm-E-Mails)', path: 'alarmeingang', rechte: [
      { id: 'einstellungen', name: 'Einstellungen ändern (Betrieb, erlaubte Absender, Stichwörter ohne Einsatz, Folgealarm)', standard: true }
    ] },
    { id: 'einstellungen', name: 'Einstellungen (inkl. Rollen & Benutzer)', path: 'einstellungen' }
  ];
  const lc = s => String(s || '').trim().toLowerCase();
  const isOwner = email => OWNER.includes(lc(email));
  // Test einer Rolle (Einstellungen › Rollen › «Testen»): läuft nur im Demo-Modus, mit Beispieldaten, nichts geht an den Server.
  // Die Test-Rolle liegt in «fw-demo-rolle» und wird beim Beenden des Demos automatisch gelöscht.
  const TKEY = 'fw-demo-rolle';
  const demo = () => window.FWDemo && window.FWDemo.on;
  // Seite ohne Demo-Modus (kein shared/fwdemo.js), während ein Rollen-Test läuft: würde echte Daten zeigen
  const testOhneDemo = () => { if (window.FWDemo) return null; try { return localStorage.getItem('fw-demo') && JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch (e) { return null; } };
  const testRolle = () => { try { return JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch (e) { return null; } };
  /* Gewählte Rolle auf diesem Gerät (bei mehreren Rollen, oder Administrator «arbeitet als») */
  const WKEY = 'fw-rolle-wahl';
  // { email, id: gewählte Rolle (leer = Administrator / einzige Rolle), name: Person, die am Gerät arbeitet }
  const wahlRec = email => { try { const w = JSON.parse(localStorage.getItem(WKEY) || 'null'); return w && w.email === email ? w : null; } catch (e) { return null; } };
  const wahlGet = email => { const w = wahlRec(email); return w ? w.id || null : null; };
  // Name pro Konto auf diesem Gerät (bleibt auch nach dem Abmelden, damit nicht bei jedem Login neu gefragt wird)
  const NKEY = 'fw-name-merk';
  const merkName = email => { try { return (JSON.parse(localStorage.getItem(NKEY) || '{}') || {})[email] || ''; } catch (e) { return ''; } };
  const merkSet = (email, n) => { try { const m = JSON.parse(localStorage.getItem(NKEY) || '{}') || {}; m[email] = n; localStorage.setItem(NKEY, JSON.stringify(m)); } catch (e) {} };
  // x (Standardlogin): { fkt: gewählte Funktion, seit: seit wann dieses Gerät sie hat }
  const wahlSet = (email, id, name, x) => { try { if (email == null) localStorage.removeItem(WKEY); else localStorage.setItem(WKEY, JSON.stringify({ email, id: id || null, name: name || '', ...(x || {}), t: Date.now() })); } catch (e) {} };
  /* ---------- Funktionen (gemeinsames Standardlogin, Bastian 2026-12-26) ----------
     Ein Benutzer mit «funktionen: true» (Einstellungen › Benutzer › «Standardlogin») wählt nach dem Login keinen Namen,
     sondern eine Funktion aus config/funktionen { liste: [{ id, kurz, name, stufe, rolle }] } – angezeigt wie ein Organigramm.
     Im Journal steht die Funktion (z. B. «FU 1»); die Namen ordnet die FU im Einsatz zu. Rechte = Rolle der Funktion.
     Besetzt: fkt_belegt/{id} { g: Gerät, seit, t: letztes Lebenszeichen, kurz, email } – gilt, solange t jünger als 12 Minuten ist.
     Besetzte Funktionen sind schraffiert, lassen sich aber mit Rückfrage übernehmen (iPad leer oder kaputt). Ohne Internet: alles wählbar. */
  const FKT_START = [
    { id: 'el', kurz: 'EL', name: 'Einsatzleiter', stufe: 1 },
    { id: 'elstv', kurz: 'EL Stv.', name: 'Einsatzleiter Stellvertreter', stufe: 2 },
    { id: 'fu1', kurz: 'FU 1', name: 'Führungsunterstützung 1', stufe: 3 },
    { id: 'fu2', kurz: 'FU 2', name: 'Führungsunterstützung 2', stufe: 3 },
    { id: 'fu3', kurz: 'FU 3', name: 'Führungsunterstützung 3', stufe: 3 },
    { id: 'fu4', kurz: 'FU 4', name: 'Führungsunterstützung 4', stufe: 3 },
    { id: 'asof', kurz: 'AS Of', name: 'Atemschutzoffizier', stufe: 4 },
    { id: 'asue1', kurz: 'ASÜ 1', name: 'Atemschutzüberwacher 1', stufe: 5 },
    { id: 'asue2', kurz: 'ASÜ 2', name: 'Atemschutzüberwacher 2', stufe: 5 }
  ].map(f => ({ ...f, rolle: '' }));
  const fktSauber = l => (Array.isArray(l) ? l : []).filter(f => f && f.id).map(f => ({ id: String(f.id).slice(0, 40), kurz: String(f.kurz || f.name || '').slice(0, 20), name: String(f.name || f.kurz || '').slice(0, 60), stufe: Math.max(1, Math.min(9, Number(f.stufe) || 1)), rolle: String(f.rolle || '') }));
  const fktListe = z => (z && Array.isArray(z.fkt) && z.fkt.length ? z.fkt : FKT_START);
  const FRISCH = 12 * 60000;
  const geraet = () => { try { let g = localStorage.getItem('fw-geraet'); if (!g) { g = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem('fw-geraet', g); } return g; } catch (e) { return 'unbekannt'; } };
  // Standard-Rechte einer App (für Rollen ohne gespeicherte Häkchen)
  const stdListe = app => { const a = APPS.find(x => x.id === app); return a && a.rechte ? a.rechte.flatMap(x => x.stufen ? (x.standard === 'bearbeiten' || x.standard === 'sehen' ? [x.id + ':' + x.standard] : []) : (x.standard === true ? [x.id] : [])) : []; };
  // Rechte mehrerer Rollen zusammenzählen. voll = für jede App eine Liste (Gerät); sonst bleibt eine App ohne Liste, wenn keine der Rollen
  // für sie Häkchen gespeichert hat (für die Regeln: dann gilt dort der Standard wie bei einer einzelnen Rolle)
  function vereinen(alle, voll) {
    const L = (alle || []).filter(Boolean), apps = [...new Set(L.flatMap(x => Array.isArray(x.apps) ? x.apps : []))].sort(), rechte = {};
    for (const a of apps) {
      const mit = L.filter(x => (x.apps || []).includes(a)), eig = mit.filter(x => Array.isArray(x.rechte && x.rechte[a]));
      if (!voll && !eig.length) continue;
      rechte[a] = [...new Set(mit.flatMap(x => Array.isArray(x.rechte && x.rechte[a]) ? x.rechte[a] : stdListe(a)))].sort();
    }
    return { apps, rechte };
  }
  // Technische Rolle fürs gemeinsame iPad-Login (Bastian 2026-12-26: Rechte nur über Rollen, Plätze = Funktionen in den Rollen):
  // rollen/standardlogin = alles, was die Rollen der Plätze zusammen dürfen. Die Einstellungen halten sie automatisch nachgeführt;
  // sie erscheint nirgends in Listen. Nur der Server braucht sie (er kennt den gewählten Platz nicht). Auf dem Gerät gilt die Rolle des Platzes.
  const STD_ROLLE = 'standardlogin';
  // Aus allen Rollen der Person die wirksame machen: die gewählte – oder, solange noch keine gewählt ist, alles, was eine davon darf (sperrt nie)
  function eff(z) {
    if (!z || z.test || !Array.isArray(z.alle)) return z;
    // Persönliches Konto / Konto einer Funktion: der Name aus Einstellungen › Benutzer gilt immer (Bastian 2026-12-28), der auf dem Gerät gemerkte nur, wenn dort keiner steht
    const w = wahlRec(z.email); if (w && w.name) z = { ...z, konto: z.name, name: bekannt(z) || w.name };
    const id = wahlGet(z.email), pick = x => ({ ...z, rolle: x.name || '', rolleId: x.id, apps: Array.isArray(x.apps) ? x.apps : [], rechte: x.rechte && typeof x.rechte === 'object' ? x.rechte : {} });
    if (z.admin) { const r = id && z.alle.find(x => x.id === id); return r ? { ...pick(r), admin: false, adminAls: true } : z; }
    const union = () => ({ ...z, wahl: true, rolle: z.alle.map(x => x.name).join(' / '), rolleId: null, ...vereinen(z.alle, true) });
    // Standardlogin: Name = Funktion (z. B. «FU 1»), Rechte der Rolle der Funktion; ohne Rolle (noch nicht eingerichtet): alle Rollen des Logins
    if (z.fktLogin) {
      const f = w && w.fkt && fktListe(z).find(x => x.id === w.fkt);
      if (!f) return { ...(z.alle.length === 1 ? pick(z.alle[0]) : z.alle.length ? union() : z), name: '', funktion: null };
      const r = f.rolle && z.alle.find(x => x.id === f.rolle), base = r ? pick(r) : z.alle.length === 1 ? pick(z.alle[0]) : z.alle.length ? union() : z;
      return { ...base, name: f.kurz || f.name, rolle: '', rolleName: base.rolle, wahl: false, funktion: { id: f.id, kurz: f.kurz, name: f.name } };
    }
    if (!z.alle.length) return z;
    const r = z.alle.length === 1 ? z.alle[0] : id && z.alle.find(x => x.id === id);
    if (r) return pick(r);
    return union();
  }
  const raw = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
  const read = () => demo() ? testRolle() : eff(raw());
  const write = v => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) {} try { window.dispatchEvent(new Event('fw-zugriff')); } catch (e) {} };
  // Administrator, der als Rolle arbeitet: «Einstellungen» bleibt immer offen (sonst käme er nicht mehr zurück)
  const frei = app => APPS.some(a => a.id === app && a.frei);
  const ALIAS = { chemiewehr: 'gefahrgut' };   // eigene Seite, gleiches Recht
  // Demozugang (shared/fwdemo.js, FWDemo.tester): Apps mit «tester: true» immer offen (z. B. Meldungen)
  const fuerTester = app => !!(window.FWDemo && window.FWDemo.tester) && APPS.some(a => a.id === app && a.tester);
  const nurAdm = app => APPS.some(a => a.id === app && a.nurAdmin);
  const allows = (z, app) => (app = ALIAS[app] || app, !z || z.admin || frei(app) || fuerTester(app) || (z.dzAlle && z.aktiv !== false && !nurAdm(app)) || (z.adminAls && app === 'einstellungen') || (z.aktiv !== false && Array.isArray(z.apps) && z.apps.includes(app)));
  const me = document.currentScript;
  // Kreispfeil «Neu laden» neben dem Online-/Sync-Status, in jeder App (Bastian 2026-12-27), shared/fwneuladen.js
  try { if (!window.FWNeuladen) { const sc = document.createElement('script'); sc.src = new URL('fwneuladen.js?v=1', me && me.src ? me.src : location.href).href; sc.defer = true; document.head.appendChild(sc); } } catch (e) {}
  // Knopf «Meldung» im Kopf (Demozugang, Recht «melden»), shared/fwmeldung.js (Bastian 2026-12-29)
  try { if (!window.FWMeldung) { const sc = document.createElement('script'); sc.src = new URL('fwmeldung.js?v=1', me && me.src ? me.src : location.href).href; sc.defer = true; document.head.appendChild(sc); } } catch (e) {}
  // Navi zum Auftrag (route/?nav=…, aus der Handy-Seite des Mehrfachereignisses): für alle offen, auch ohne Recht auf «Route & Sperren»
  const APP = me && me.dataset ? (me.dataset.app === 'route' && /[?&]nav=/.test(location.search) ? '' : me.dataset.app || '') : '';

  /* Firestore-REST: Felder in einfache Werte umwandeln */
  function val(v) {
    if (!v) return null;
    if ('stringValue' in v) return v.stringValue;
    if ('booleanValue' in v) return v.booleanValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return v.doubleValue;
    if ('nullValue' in v) return null;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(val);
    if ('mapValue' in v) return obj(v.mapValue.fields || {});
    return null;
  }
  const obj = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, val(v)]));
  async function getDoc(token, path) {
    const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 404) return null;
    if (r.status === 403) { const e = new Error('Kein Zugriff'); e.code = 'permission-denied'; throw e; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json(); return obj(j.fields || {});
  }

  /* Demozugang (Bastian 2026-12-29, Häkchen in Einstellungen › Benutzer): echte Daten sehen, Änderungen nur auf dem Gerät.
     Nach der Anmeldung den Merker «fw-demozugang» setzen bzw. entfernen; shared/fwdemo.js schaltet damit den Demozugang ein. */
  const DZK = 'fw-demozugang';
  function dzWeg() {
    if (window.FWDemo && FWDemo.dzWeg) return FWDemo.dzWeg();
    let war = false;
    try { war = !!localStorage.getItem(DZK); for (const k of Object.keys(localStorage)) if (k === DZK || k === 'fw-demozugang-db' || k.startsWith('dz:')) localStorage.removeItem(k); } catch (e) {}
    return war;
  }
  function dzSync(z) {
    if (demo()) return;
    if (z && z.demozugang && !z.admin) {
      let neu = false;
      if (window.FWDemo && FWDemo.dzSetzen) neu = FWDemo.dzSetzen(z.email);
      else { try { const o = JSON.parse(localStorage.getItem(DZK) || 'null'); if (!o || o.email !== z.email) { localStorage.setItem(DZK, JSON.stringify({ email: z.email, t: Date.now() })); neu = true; } } catch (e) {} }
      if (neu || (window.FWDemo && !FWDemo.tester)) setTimeout(() => location.reload(), 50);
    } else if (dzWeg()) setTimeout(() => location.reload(), 50);
  }

  /* Rolle eines angemeldeten Kontos holen (und auf dem Gerät merken, für Startseite und offline) */
  async function lookup(user) {
    const email = lc(user.email);
    if (isOwner(email)) {
      let alle = (raw() || {}).alle || [];
      try {
        const token = await user.getIdToken();
        const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/rollen?pageSize=300`, { headers: { Authorization: 'Bearer ' + token } });
        if (r.ok) alle = ((await r.json()).documents || []).map(d => ({ id: d.name.split('/').pop(), ...obj(d.fields || {}) })).filter(x => !x.auto && x.id !== STD_ROLLE && !String(x.id).startsWith('gl_')).map(x => ({ id: x.id, name: x.name || '', apps: x.apps || [], rechte: x.rechte || {} }));
      } catch (e) {}
      // Name des Administrators: aus Einstellungen › Benutzer (falls er dort steht), sonst aus dem Konto oder vom letzten Mal auf diesem Gerät
      let person = '';
      try { const b = await getDoc(await user.getIdToken(), 'benutzer/' + encodeURIComponent(email)); if (b && b.name) person = b.name; } catch (e) {}
      if (!person) person = user.displayName || merkName(email) || ((raw() || {}).email === email ? (raw() || {}).person || '' : '');
      const z = { email, name: 'Administrator', rolle: 'Administrator', admin: true, alle, person, t: Date.now() }; write(z); dzSync(z); return eff(z);
    }
    const old = raw();
    try {
      const token = await user.getIdToken();
      const b = await getDoc(token, 'benutzer/' + encodeURIComponent(email));
      let z;
      if (!b) z = { email, name: '', rolle: '', apps: [], aktiv: false, unbekannt: true };
      else {
        let ids = Array.isArray(b.rollen) && b.rollen.length ? b.rollen : b.rolle ? [b.rolle] : [], fkt = null;
        // iPad-Login: die Rollen aller Plätze laden (jeder Platz bekommt die Rechte seiner Rolle), die technische Sammelrolle nur als Notnagel
        if (b.funktionen === true) {
          // eigene Funktionen des Gemeinschaftslogins (benutzer.fkt, Bastian 2026-12-27: mehrere Gemeinschaftslogins), sonst die alte gemeinsame Liste
          fkt = old && old.email === email && Array.isArray(old.fkt) ? old.fkt : [];
          if (Array.isArray(b.fkt)) fkt = fktSauber(b.fkt);
          else try { const c = await getDoc(token, 'config/funktionen'); if (c && Array.isArray(c.liste)) fkt = fktSauber(c.liste); } catch (e) {}
          const auto = x => x === STD_ROLLE || String(x).startsWith('gl_');
          const pl = [...new Set(fkt.map(f => f.rolle).filter(Boolean))], eig = ids.filter(x => !auto(x));
          ids = [...new Set(eig.concat(pl))]; if (!ids.length && Array.isArray(b.rollen)) ids = b.rollen.filter(auto).slice(0, 1);
        }
        const docs = await Promise.all(ids.map(id => getDoc(token, 'rollen/' + encodeURIComponent(id)).then(r => r && { id, name: r.name || '', apps: Array.isArray(r.apps) ? r.apps : [], rechte: r.rechte && typeof r.rechte === 'object' ? r.rechte : {} }).catch(() => null)));
        z = { email, name: b.name || '', alle: docs.filter(Boolean), aktiv: b.aktiv !== false, ...(b.demozugang === true ? { demozugang: true } : {}) };
        if (fkt) { z.fktLogin = true; z.fkt = fkt; }
        if (!z.alle.length) Object.assign(z, { rolle: '', apps: [], rechte: {} });
        // Demozugang ohne Rolle (Bastian 2026-12-29: «wenn nichts angehakt bekommt er alle»): alle Apps mit allen Rechten, gespeichert wird trotzdem nichts
        if (b.demozugang === true && !ids.length && b.funktionen !== true) Object.assign(z, { dzAlle: true, rolle: 'Demozugang' });
      }
      z.t = Date.now(); write(z); dzSync(z); return eff(z);
    } catch (e) {
      // Regeln noch nicht veröffentlicht oder offline: bisherigen Stand behalten, sonst nicht sperren
      if (e.code === 'permission-denied') { const z = { email, name: '', rolle: '', apps: [], aktiv: false, unbekannt: true, t: Date.now() }; write(z); return z; }
      return old && old.email === email ? eff(old) : null;
    }
  }

  /* ---------- Sperre ---------- */
  const CSS = `#fwzBlock{position:fixed;inset:0;z-index:2147483645;background:rgba(17,19,21,.96);color:#fff;display:grid;place-items:center;padding:20px;font:17px/1.45 Barlow,system-ui,sans-serif}
#fwzBlock .b{max-width:440px;text-align:center}
#fwzBlock h2{font:700 28px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 10px}
#fwzBlock p{margin:0 0 8px;opacity:.9}
#fwzBlock .bt{display:flex;flex-direction:column;gap:10px;margin-top:18px}
#fwzBlock a,#fwzBlock button{font:600 17px Barlow,sans-serif;min-height:48px;border-radius:10px;border:1px solid #555;background:#24282c;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none}
#fwzBlock a.pri{background:#c8102e;border-color:#c8102e}
#fwzWahl{position:fixed;inset:0;z-index:2147483646;background:#111315;color:#fff;display:grid;place-items:center;padding:20px;font:17px/1.45 Barlow,system-ui,sans-serif;overflow:auto}
#fwzWahl .b{max-width:440px;width:100%;text-align:center}#fwzWahl .pv{display:inline-block;background:#f2b705;color:#1a1a1a;font:700 13px/1 Barlow,sans-serif;letter-spacing:.04em;text-transform:uppercase;border-radius:999px;padding:6px 12px;margin:0 0 14px}#fwzWahl h2{font:700 28px/1.1 "Barlow Condensed",Barlow,sans-serif;margin:0 0 10px}#fwzWahl p{margin:0 0 8px;opacity:.9}
#fwzWahl .bt{display:flex;flex-direction:column;gap:10px;margin-top:18px}
#fwzWahl button{font:600 18px Barlow,sans-serif;min-height:52px;border-radius:10px;border:1px solid #555;background:#24282c;color:#fff;cursor:pointer}
#fwzWahl button.pri{background:#c8102e;border-color:#c8102e}
#fwzWahl input{width:100%;box-sizing:border-box;font:18px Barlow,sans-serif;min-height:52px;border-radius:10px;border:1px solid #555;background:#fff;color:#111;padding:0 14px;margin-top:10px}
#fwzWahl .ls{max-height:38vh;overflow:auto;display:flex;flex-direction:column;gap:6px;margin-top:8px;text-align:left}
#fwzWahl .ls button{min-height:44px;font-size:16px;text-align:left;padding:6px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px}
#fwzWahl .ls button.on{border-color:#c8102e;background:#3a1218}#fwzWahl .ls small{opacity:.7;font-size:13px}
#fwzWahl.fkt .b{max-width:760px}#fwzWahl .st,#fwzWahl .hw{font-size:15px}#fwzWahl .hw{background:#f2b705;color:#1a1a1a;border-radius:10px;padding:8px 12px;opacity:1}
#fwzWahl .org{display:flex;flex-direction:column;align-items:center;gap:22px;margin-top:18px}
#fwzWahl .orow{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;position:relative;width:100%}
#fwzWahl .orow+.orow::before{content:"";position:absolute;left:50%;top:-22px;height:22px;border-left:2px solid #555}
#fwzWahl .fk{flex:0 1 150px;min-height:64px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding:6px 10px}
#fwzWahl .fk b{font:700 20px/1.1 "Barlow Condensed",Barlow,sans-serif}#fwzWahl .fk small{font-size:12.5px;opacity:.75;line-height:1.2}
#fwzWahl .fk.bes{background:repeating-linear-gradient(135deg,#24282c 0 8px,#3a3f44 8px 16px);color:#9aa0a6;border-style:dashed}
#fwzWahl .fk:disabled{opacity:.35;cursor:not-allowed}`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function startUrl() { return new URL('../start/', me && me.src ? me.src.replace(/shared\/[^/]*$/, 'shared/') : location.href).href; }
  let authsRef = [];
  function block(z) {
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => block(z), { once: true });
    let d = document.getElementById('fwzBlock');
    if (!document.getElementById('fwzCss')) { const s = document.createElement('style'); s.id = 'fwzCss'; s.textContent = CSS; document.head.appendChild(s); }
    if (!d) { d = document.createElement('div'); d.id = 'fwzBlock'; document.body.appendChild(d); }
    const a = APPS.find(x => x.id === APP);
    if (z.funktion) z = { ...z, rolle: z.rolleName || z.funktion.kurz };
    const why = z.ohneDemo ? (allows(z, APP) ? `Die Rolle «${esc(z.rolle)}» darf diese App öffnen. Sie hat aber noch keine Beispieldaten, darum ist sie im Test gesperrt (sonst sähe man echte Daten).` : `Die Rolle «${esc(z.rolle || 'ohne Name')}» hat keinen Zugriff auf diese App.`)
      : z.unbekannt ? 'Dieses Konto ist noch keiner Rolle zugeteilt.'
      : z.aktiv === false ? 'Dieses Konto ist gesperrt.'
      : `Die Rolle «${esc(z.rolle || 'ohne Name')}» hat keinen Zugriff auf diese App.`;
    d.innerHTML = `<div class="b"><h2>Kein Zugriff</h2><p><b>${esc(a ? a.name : 'Diese App')}</b></p><p>${why}</p><p style="font-size:14px;opacity:.7">Angemeldet als ${esc(z.email)}. Bitte beim Administrator melden.</p>
      <div class="bt"><a class="pri" href="${esc(startUrl())}">Zur Startseite</a><button type="button" id="fwzOut">${z.test ? 'Test beenden' : 'Mit anderem Konto anmelden'}</button></div></div>`;
    if (z.test) d.querySelector('p[style]').textContent = 'Test der Rolle mit Beispieldaten – so sieht es diese Rolle.';
    d.querySelector('#fwzOut').onclick = z.test ? endTest : logout;
    // mehrere Rollen: hier direkt die Rolle wechseln
    const rz = raw(); if (!z.test && rz && Array.isArray(rz.alle) && (rz.admin || rz.alle.length > 1 || rz.fktLogin)) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = rz.fktLogin ? 'Funktion wechseln (jetzt: ' + (z.funktion ? z.funktion.kurz : '–') + ')' : 'Rolle wechseln (jetzt: ' + (z.rolle || '–') + ')';
      b.onclick = () => waehlen(true); d.querySelector('.bt').prepend(b); }
  }
  function unblock() { const d = document.getElementById('fwzBlock'); if (d) d.remove(); }
  // Abmelden gilt überall: alle Firebase-Anmeldungen dieses Geräts (auch die der anderen Apps) abmelden
  async function logout() {
    const z0 = raw(), w0 = z0 && z0.fktLogin && wahlRec(z0.email);
    if (w0 && w0.fkt) await Promise.race([freigeben(w0.fkt), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
    write(null); wahlSet(null); dzWeg();
    try { const [appM, A] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js')]);
      let all = authsRef; try { all = [...new Set(authsRef.concat(familie(appM, A)))]; } catch (e) {}
      await Promise.all(all.map(a => A.signOut(a).catch(() => {}))); } catch (e) {}
    location.reload();
  }

  /* ---------- Eine Anmeldung für alle Apps ----------
     Firebase merkt sich das Konto pro «App-Name». Die meisten Apps nutzen [DEFAULT]; Journal, Mehrfachereignisse und
     Brandwache haben eigene Namen (eigener Offline-Speicher) und hätten sonst eine eigene Anmeldung gebraucht.
     verbinden() übernimmt das angemeldete Konto in alle Namen – und meldet man sich irgendwo an, gilt es überall. */
  const FAMILIE = ['[DEFAULT]', 'journal', 'mehrfach', 'schicht'];
  const echt = u => !!(u && !u.isAnonymous && u.email);
  function familie(appM, A, opts) {
    if (!opts) { const a = appM.getApps().find(x => FAMILIE.includes(x.name)); if (!a) return []; opts = a.options; }
    return FAMILIE.map(n => A.getAuth(appM.getApps().find(x => x.name === n) || (n === '[DEFAULT]' ? appM.initializeApp(opts) : appM.initializeApp(opts, n))));
  }
  let verbP = null;
  function verbinden(appM, A, opts) {
    if (demo()) return Promise.resolve([]);
    if (verbP) return verbP;
    verbP = (async () => {
      const auths = familie(appM, A, opts); if (!auths.length) { verbP = null; return []; }
      await Promise.all(auths.map(a => (a.authStateReady ? a.authStateReady() : Promise.resolve()).catch(() => {})));
      // Konto der Hauptanmeldung gilt; sonst das erste angemeldete aus einer anderen App
      const src = echt(auths[0].currentUser) ? auths[0].currentUser : (auths.map(a => a.currentUser).find(echt) || null);
      const copy = (u, from) => Promise.all(auths.filter(b => b !== from && (!b.currentUser || (!b.currentUser.isAnonymous && b.currentUser.uid !== u.uid))).map(b => A.updateCurrentUser(b, u).catch(() => {})));
      if (src) await copy(src, null);
      // (ein anonymes Konto, z. B. Handy-Alarm, wird nie automatisch ersetzt)
      // spätere Anmeldung in irgendeiner App: in alle übernehmen
      auths.forEach(a => A.onAuthStateChanged(a, u => { if (echt(u)) copy(u, a); }));
      return auths;
    })();
    return verbP;
  }
  // Startseite: Konto anzeigen, anmelden, Rolle holen (die Startseite nutzt keine eigene Datenbank)
  let mainAuth = null;
  async function startKonto(cfg) {
    let appM, A; try { [appM, A] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js')]); } catch (e) { return; }
    const auths = await verbinden(appM, A, cfg); if (!auths.length) return;
    mainAuth = auths[0]; authsRef = auths.slice(); startKonto.A = A;
    A.onAuthStateChanged(mainAuth, async u => {
      if (echt(u)) { const z = await lookup(u); apply(z); window.dispatchEvent(new CustomEvent('fw-konto', { detail: { email: u.email } })); }
      else { if (raw()) write(null); window.dispatchEvent(new CustomEvent('fw-konto', { detail: { email: null } })); }
    });
    return true;
  }
  async function anmelden(email, pw) {
    if (!mainAuth || !startKonto.A) throw new Error('nofb');
    await startKonto.A.signInWithEmailAndPassword(mainAuth, email, pw);
  }
  function apply(z) {
    if (braucht(raw()) && !demo() && !still(raw())) waehlen(false);
    { const r0 = raw(); if (r0 && r0.fktLogin && !demo()) pulsStart(); }
    if (!APP || APP === 'start') return;
    if (z && !allows(z, APP)) block(z); else unblock();
  }

  /* ---------- Rolle wählen (nach dem Login, bei mehreren Rollen; Administrator: «arbeiten als») ---------- */
  function rollen() { const z = raw(); return z && Array.isArray(z.alle) ? z.alle : []; }
  async function waehle(id, name) {
    const z = raw(); if (!z) return; wahlSet(z.email, id, name); try { sessionStorage.removeItem('fw-wahl-spaeter'); } catch (e) {}
    if (z.admin && name && name !== z.person) { merkSet(z.email, name); await Promise.race([kontoName(name), new Promise(r => setTimeout(r, 2500))]).catch(() => {}); }
    location.reload();
  }
  // Getippten Namen des Administrators im Firebase-Konto speichern (displayName): dann kennt ihn jedes Gerät, ohne neue Regeln
  function kontoName(n) {
    return import(FBV + 'firebase-auth.js').then(A => { for (const a of authsRef) { const u = a && a.currentUser; if (echt(u) && isOwner(u.email)) return u.displayName === n ? null : A.updateProfile(u, { displayName: n }); } }).catch(() => {});
  }
  // Name, der zum Konto schon bekannt ist (Einstellungen › Benutzer; beim Administrator auch Konto/Gerät): dann wird nicht danach gefragt
  function bekannt(z) { return z ? String((z.admin ? z.person : z.name) || '').trim().slice(0, 60) : ''; }
  // Nichts zu wählen (eine Rolle, Name bekannt): still übernehmen, ohne Fenster
  function still(z) {
    if (!z || z.fktLogin || z.admin || !Array.isArray(z.alle) || z.alle.length !== 1) return false;
    const n = bekannt(z); if (!n) return false;
    wahlSet(z.email, z.alle[0].id, n); write(z); return true;
  }
  // Nach dem Login einmal pro Gerät: 1. Rolle (nur bei mehreren), 2. Name der Person (aus den Grunddaten oder frei)
  const braucht = z => z && !z.test && z.email && Array.isArray(z.alle) && (z.fktLogin ? !(wahlRec(z.email) || {}).fkt : (z.admin || z.alle.length) && !wahlRec(z.email));
  function personen() {
    let d = null; try { d = JSON.parse(localStorage.getItem('fw-stammdaten') || 'null'); } catch (e) {}
    // später: Auswahl je Rolle eingrenzen (z. B. Offiziere, Unteroffiziere, FU nach Grad/Funktion)
    return (d && Array.isArray(d.personen) ? d.personen : []).map(p => ({ n: [p.vorname, p.name].filter(Boolean).join(' ').trim(), g: [p.grad, p.fkt].filter(Boolean).join(' · ') })).filter(p => p.n)
      .sort((a, b) => a.n.localeCompare(b.n, 'de'));
  }
  // pv = Vorschau (Einstellungen › Muster / Demo): gleicher Bildschirm, aber es wird nichts gespeichert
  function waehlen(force, pv) {
    const z = pv || raw(); if (!z || !Array.isArray(z.alle) || (!pv && demo())) return;
    if (!force && !pv) { try { if (sessionStorage.getItem('fw-wahl-spaeter')) return; } catch (e) {} }
    if (z.fktLogin || (pv && pv.fkt)) return fktWaehlen(force, '', pv);
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => waehlen(force, pv), { once: true });
    if (document.getElementById('fwzWahl')) return;
    if (!document.getElementById('fwzCss')) { const s = document.createElement('style'); s.id = 'fwzCss'; s.textContent = CSS; document.head.appendChild(s); }
    const w = wahlRec(z.email) || {}, d = document.createElement('div'); d.id = 'fwzWahl';
    const opts = (z.admin ? [{ id: '', name: 'Administrator (alles)' }] : []).concat(z.alle);
    const later = () => { if (!pv) try { sessionStorage.setItem('fw-wahl-spaeter', '1'); } catch (x) {} d.remove(); };
    const PV = pv ? '<div class="pv">Vorschau – es wird nichts gespeichert</div>' : '';
    const step2 = rid => {
      // Name kommt aus dem Konto (Einstellungen › Benutzer): nie fragen, auch nicht beim Rollenwechsel (Bastian 2026-12-28).
      // Nur wenn zum Konto noch kein Name hinterlegt ist, einmal fragen – damit niemand am Arbeiten gehindert wird.
      if (!pv && bekannt(z)) return waehle(rid, bekannt(z));
      const P = personen(), vor = w.name || bekannt(z);
      d.innerHTML = `<div class="b">${PV}<h2>Wer bist du?</h2><p>${esc(opts.find(o => o.id === rid) ? 'Rolle «' + opts.find(o => o.id === rid).name + '» · ' : '')}Dein Name erscheint im Journal und in den Protokollen.</p>${pv ? '' : '<p style="font-size:14px;opacity:.7">Zu deinem Konto ist noch kein Name hinterlegt. Der Administrator kann ihn in Einstellungen › Benutzer eintragen, dann wird nicht mehr gefragt.</p>'}
        <input id="fwzQ" placeholder="Vorname Name eintippen" value="${esc(vor)}" autocomplete="off">
        <div class="ls" id="fwzL"></div>
        <div class="bt"><button type="button" class="pri" data-ok>Weiter</button>${opts.length > 1 ? '<button type="button" data-back style="background:transparent">← Andere Rolle</button>' : ''}<button type="button" data-later style="background:transparent">${force ? 'Abbrechen' : 'Später'}</button></div></div>`;
      const q = d.querySelector('#fwzQ'), L = d.querySelector('#fwzL');
      // Schnellwahl: beim Tippen passende gespeicherte Personen vorschlagen; ohne Treffer gilt der getippte Name (wird nicht gespeichert)
      const show = () => { const t = q.value.trim().toLowerCase(), hit = !t || P.some(p => p.n.toLowerCase() === t) ? [] : P.filter(p => (p.n + ' ' + p.g).toLowerCase().includes(t)).slice(0, 8);
        L.innerHTML = hit.map(p => `<button type="button" data-p="${esc(p.n)}"${p.n === q.value.trim() ? ' class="on"' : ''}>${esc(p.n)}${p.g ? `<small>${esc(p.g)}</small>` : ''}</button>`).join(''); L.hidden = !hit.length; };
      q.addEventListener('input', show); show();
      d.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.p) { q.value = b.dataset.p; show(); return; }
        if ('back' in b.dataset) return step1();
        if ('later' in b.dataset) return later();
        if ('ok' in b.dataset) { const n = q.value.trim().slice(0, 60); if (!n) { q.focus(); q.placeholder = 'Bitte Namen eingeben'; return; } if (pv) { d.remove(); if (pv.done) pv.done(n); return; } waehle(rid, n); }
      };
      q.addEventListener('keydown', e => { if (e.key === 'Enter') d.querySelector('[data-ok]').click(); });
    };
    const step1 = () => {
      const cur = force && !pv ? wahlGet(z.email) : null;
      d.innerHTML = `<div class="b">${PV}<h2>Als was arbeitest du?</h2><p>${esc(z.name && !z.admin ? z.name + ' · ' : '')}Die Wahl gilt auf diesem Gerät für alle Apps, bis du sie wechselst oder dich abmeldest.</p>
        <div class="bt">${opts.map(r => `<button type="button" data-w="${esc(r.id)}" class="${force && (r.id || null) === cur ? 'pri' : ''}">${esc(r.name || 'Ohne Name')}</button>`).join('')}
        <button type="button" data-w="-" style="background:transparent">${force ? 'Abbrechen' : 'Später'}</button></div></div>`;
      d.onclick = e => { const b = e.target.closest('[data-w]'); if (!b) return; if (b.dataset.w === '-') return later(); step2(b.dataset.w); };
    };
    document.body.appendChild(d);
    if (opts.length > 1) step1(); else step2(opts.length ? opts[0].id : '');
  }
  /* ---------- Funktion wählen (Standardlogin) ---------- */
  async function token() { for (const a of authsRef) { const u = a && a.currentUser; if (echt(u)) return u.getIdToken(); } throw new Error('kein Konto'); }
  const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/`;
  // Nie hängen bleiben: jede Abfrage bricht nach wenigen Sekunden ab
  async function rest(path, opt, ms) {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), ms || 4000);
    try { const t = await token(); return await fetch(DOCS + path, { ...(opt || {}), signal: c.signal, headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' } }); }
    finally { clearTimeout(tm); }
  }
  // → { id: { g, seit, t, kurz } } oder null (offline / Fehler)
  async function belegtLaden() {
    try { const r = await rest('fkt_belegt?pageSize=100'); if (!r.ok) return null; const j = await r.json(); const m = {};
      for (const d of j.documents || []) m[decodeURIComponent(d.name.split('/').pop())] = obj(d.fields || {}); return m; } catch (e) { return null; }
  }
  const fv = v => typeof v === 'number' ? { integerValue: String(Math.round(v)) } : { stringValue: String(v) };
  const belegen = (id, rec) => rest('fkt_belegt/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ fields: Object.fromEntries(Object.entries(rec).map(([k, v]) => [k, fv(v)])) }) }).catch(() => null);
  // nur freigeben, wenn die Funktion noch diesem Gerät gehört
  async function freigeben(id) {
    try { const r = await rest('fkt_belegt/' + encodeURIComponent(id)); if (!r.ok) return; const b = obj((await r.json()).fields || {});
      if (b.g === geraet()) await rest('fkt_belegt/' + encodeURIComponent(id), { method: 'DELETE' }); } catch (e) {}
  }
  const hm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  // pv = Vorschau aus den Einstellungen: { fkt: [...], alle: [...] } – nichts wird gespeichert oder belegt
  function fktWaehlen(force, hinweis, pv) {
    const z = pv || raw(); if (!z) return;
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => fktWaehlen(force, hinweis, pv), { once: true });
    const alt = document.getElementById('fwzWahl'); if (alt) { if (!hinweis) return; alt.remove(); }
    if (!document.getElementById('fwzCss')) { const s = document.createElement('style'); s.id = 'fwzCss'; s.textContent = CSS; document.head.appendChild(s); }
    const w = pv ? {} : wahlRec(z.email) || {}, mine = geraet(), d = document.createElement('div'); d.id = 'fwzWahl'; d.className = 'fkt';
    const L = (pv ? fktSauber(pv.fkt) : fktListe(z)).slice().sort((a, b) => a.stufe - b.stufe);
    const stufen = [...new Set(L.map(f => f.stufe))];
    let B = pv ? {} : undefined;   // undefined = wird geprüft, null = keine Verbindung
    const fehlt = f => f.rolle && !(z.alle || []).some(x => x.id === f.rolle);
    const bes = f => { const b = B && B[f.id]; return b && b.g !== mine && Date.now() - (Number(b.t) || 0) < FRISCH ? b : null; };
    const later = () => { if (!pv) try { sessionStorage.setItem('fw-wahl-spaeter', '1'); } catch (x) {} d.remove(); };
    const PV = pv ? '<div class="pv">Vorschau – es wird nichts gespeichert</div>' : '';
    const liste = () => {
      const st = B === undefined ? '<p class="st">Prüfe, welche Funktionen schon besetzt sind …</p>' : B === null ? '<p class="st">Keine Verbindung: Es ist nicht sichtbar, welche Funktionen besetzt sind. Du kannst trotzdem wählen.</p>' : '';
      d.innerHTML = `<div class="b">${PV}<h2>Welche Funktion hast du?</h2>${hinweis ? `<p class="hw">${esc(hinweis)}</p>` : ''}<p>Gilt auf diesem Gerät für alle Apps, bis du wechselst oder dich abmeldest. Im Journal steht die Funktion.</p>${st}
        <div class="org">${stufen.map(s => `<div class="orow">${L.filter(f => f.stufe === s).map(f => { const b = bes(f), x = fehlt(f);
          return `<button type="button" data-f="${esc(f.id)}" class="fk${b ? ' bes' : ''}${w.fkt === f.id ? ' pri' : ''}"${x ? ' disabled' : ''}><b>${esc(f.kurz || f.name)}</b><small>${x ? 'nicht freigegeben' : b ? 'besetzt seit ' + hm(Number(b.seit) || Number(b.t)) : esc(f.name)}</small></button>`; }).join('')}</div>`).join('')}</div>
        <div class="bt"><button type="button" data-later style="background:transparent">${force || pv ? 'Abbrechen' : 'Später'}</button></div></div>`;
    };
    const frage = f => {
      const b = bes(f);
      d.innerHTML = `<div class="b">${PV}<h2>«${esc(f.kurz)}» übernehmen?</h2><p>${esc(f.kurz)} ist auf einem anderen Gerät aktiv (seit ${hm(Number(b.seit) || Number(b.t))}). Übernimmst du, wird auf dem anderen Gerät gefragt, welche Funktion es jetzt hat.</p>
        <div class="bt"><button type="button" class="pri" data-ja="${esc(f.id)}">Übernehmen</button><button type="button" data-zur>Zurück</button></div></div>`;
    };
    const nehmen = async f => {
      if (pv) { d.remove(); if (pv.done) pv.done(f.kurz); return; }
      for (const b of d.querySelectorAll('button')) b.disabled = true;
      const seit = Date.now(), rid = f.rolle && (z.alle || []).some(x => x.id === f.rolle) ? f.rolle : '';
      const vorher = w.fkt && w.fkt !== f.id ? w.fkt : '';
      wahlSet(z.email, rid, f.kurz || f.name, { fkt: f.id, seit });
      try { sessionStorage.removeItem('fw-wahl-spaeter'); } catch (e) {}
      await Promise.race([Promise.all([belegen(f.id, { g: mine, seit, t: seit, kurz: f.kurz || f.name, email: z.email }), vorher ? freigeben(vorher) : null]), new Promise(r => setTimeout(r, 3000))]).catch(() => {});
      location.reload();
    };
    d.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if ('later' in b.dataset) return later();
      if ('zur' in b.dataset) return liste();
      const f = L.find(x => x.id === (b.dataset.f || b.dataset.ja)); if (!f || fehlt(f)) return;
      if (b.dataset.f && bes(f)) return frage(f);
      nehmen(f);
    };
    document.body.appendChild(d); liste();
    if (!pv) belegtLaden().then(m => { B = m; if (d.isConnected && d.querySelector('.org')) liste(); });
  }
  // Lebenszeichen alle 3 Minuten: Funktion bleibt besetzt; wurde sie auf einem anderen Gerät übernommen, hier neu fragen
  let pulsT = 0;
  async function puls() {
    const z = raw(); if (!z || !z.fktLogin || demo() || document.hidden) return;
    const w = wahlRec(z.email); if (!w || !w.fkt) return;
    let r; try { r = await rest('fkt_belegt/' + encodeURIComponent(w.fkt)); } catch (e) { return; }
    if (r.ok) {
      const b = obj((await r.json()).fields || {});
      if (b.g && b.g !== geraet() && (Number(b.seit) || 0) > (w.seit || 0) && Date.now() - (Number(b.t) || 0) < FRISCH) {
        wahlSet(z.email, null, '', {}); try { window.dispatchEvent(new Event('fw-zugriff')); } catch (e) {}
        return fktWaehlen(true, `«${b.kurz || w.name}» wurde um ${hm(Number(b.seit))} auf einem anderen Gerät übernommen. Welche Funktion hast du jetzt?`);
      }
    } else if (r.status !== 404) return;
    belegen(w.fkt, { g: geraet(), seit: w.seit || Date.now(), t: Date.now(), kurz: w.name || '', email: z.email });
  }
  function pulsStart() {
    if (pulsT) return; pulsT = setInterval(puls, 3 * 60000); setTimeout(puls, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) puls(); });
  }
  // Vorschau des Bildschirms nach dem Login mit allen Rollen (Administrator sieht ihn sonst nur in Kurzform)
  function vorschau(alle, done, fkt) {
    const l = (Array.isArray(alle) ? alle : []).map(r => ({ id: r.id, name: r.name || '', apps: r.apps || [], rechte: r.rechte || {} }));
    if (Array.isArray(fkt)) return fktWaehlen(true, '', { email: 'vorschau', alle: l, fkt, done });
    waehlen(true, { email: 'vorschau', name: '', admin: true, alle: l, done });
  }

  /* ---------- In der App: angemeldete Konten beobachten ---------- */
  async function watch() {
    let appM, A;
    try { [appM, A] = await Promise.all([import(FBV + 'firebase-app.js'), import(FBV + 'firebase-auth.js')]); } catch (e) { return; }
    const seen = new Set();
    const users = new Map(), lk = {};   // lk: Rolle nur einmal pro Konto holen (alle Apps der Seite haben dasselbe Konto)
    const check = () => {
      for (const app of appM.getApps()) {
        if (seen.has(app.name)) continue; seen.add(app.name);
        if (app.name === 'fw-konto-neu') continue;   // Einstellungen: zweite Instanz nur zum Anlegen neuer Konten, nicht das eigene Konto
        let auth; try { auth = A.getAuth(app); } catch (e) { continue; }
        authsRef.push(auth);
        if (FAMILIE.includes(app.name)) verbinden(appM, A).then(l => l.forEach(x => { if (!authsRef.includes(x)) authsRef.push(x); })).catch(() => {});
        A.onAuthStateChanged(auth, async u => {
          if (u && !u.isAnonymous && u.email) { users.set(app.name, u); apply(await (lk[u.uid] || (lk[u.uid] = lookup(u)))); }
          else users.delete(app.name);
        });
      }
    };
    check(); const iv = setInterval(check, 700); setTimeout(() => clearInterval(iv), 60000);
  }

  // Rollen-Test: starten (aus den Einstellungen), Banner, beenden
  function startTest(r) {
    if (!window.FWDemo) return false;
    if (!demo()) window.FWDemo.start();
    localStorage.setItem(TKEY, JSON.stringify({ test: true, email: 'test', name: 'Test', rolle: r.name || '', apps: Array.isArray(r.apps) ? r.apps : [], rechte: r.rechte || {}, aktiv: true }));
    location.href = startUrl(); return true;
  }
  function endTest() {
    try { localStorage.removeItem(TKEY); } catch (e) {}
    if (window.FWDemo) window.FWDemo.stop();
    else { try { for (const k of Object.keys(localStorage)) if (k.startsWith('fw-demo') || k.startsWith('demo:')) localStorage.removeItem(k); } catch (e) {} }
    location.href = new URL('../einstellungen/', startUrl()).href;
  }
  function banner(z) {
    if (!document.body) return document.addEventListener('DOMContentLoaded', () => banner(z), { once: true });
    if (document.getElementById('fwzTest')) return;
    const b = document.createElement('div'); b.id = 'fwzTest';
    b.style.cssText = 'position:fixed;z-index:2147483646;left:50%;transform:translateX(-50%);top:calc(1px + env(safe-area-inset-top));display:flex;align-items:center;gap:8px;background:#1d4ed8;color:#fff;font:700 12px/1 Barlow,system-ui,sans-serif;padding:3px 3px 3px 10px;border:2px solid #fff;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.35);max-width:94vw;white-space:nowrap';
    b.innerHTML = `<span style="overflow:hidden;text-overflow:ellipsis">Test: Rolle «${esc(z.rolle || 'ohne Name')}»</span><button type="button" style="font:700 12px Barlow,sans-serif;border:0;border-radius:999px;background:#fff;color:#1d4ed8;padding:5px 9px;cursor:pointer">Test beenden</button>`;
    b.querySelector('button').onclick = endTest; document.body.appendChild(b);
    // statt des gelben DEMO-Knopfs (gleicher Platz oben); «Test beenden» beendet auch das Demo
    const st = document.createElement('style'); st.textContent = '#fwDemoBtn,#demoBtn{display:none !important}'; document.head.appendChild(st);
  }
  // Einzelne Rechte innerhalb einer App (z. B. darf('journal', 'loeschen')). Eine App bekommt ihre Rechte-Liste in APPS[].rechte;
  // solange sie keine hat, gilt: wer die App öffnen darf, darf darin alles. Ohne Anmeldung / Administrator: alles.
  const darf = (app, recht, z = read()) => {
    if (!z || z.admin) return true; if (!allows(z, app)) return false; if (z.dzAlle) return app !== 'meldungen';   // Meldungen bearbeiten nur der Administrator
    const a = APPS.find(x => x.id === app); if (!a || !a.rechte || !a.rechte.length) return true;
    // Bereiche mit Stufen: darf('mehrfach', 'personal:sehen') gilt auch bei «bearbeiten»
    const [id, stufe] = String(recht).split(':'), want = stufe === 'sehen' ? [id + ':sehen', id + ':bearbeiten'] : [recht];
    const r = z.rechte && z.rechte[app]; if (Array.isArray(r)) return want.some(w => r.includes(w));
    // Rolle hat die App, aber noch keine Häkchen dafür gespeichert: der Standard gilt
    const x = a.rechte.find(y => y.id === id); if (!x) return false;
    if (x.stufen) return x.standard === 'bearbeiten' || (stufe === 'sehen' && x.standard === 'sehen');
    return x.standard === true;
  };
  window.FWZugriff = { APPS, OWNER, isOwner, read, write, allows, darf, lookup, logout, startTest, endTest, rollen, waehle, waehlen, vorschau, FKT_START, STD_ROLLE, vereinen, fktListe: () => fktListe(raw()), geraet, belegt: () => belegtLaden(), app: APP, verbinden, startKonto, anmelden, dok: async path => getDoc(await token(), path) };
  if (demo()) { const z = testRolle(); if (z) { banner(z); apply(z); } return; }
  { const z = testOhneDemo(); if (z && APP && APP !== 'start') { banner(z); block({ ...z, ohneDemo: true }); return; } }
  apply(read());
  if (APP && APP !== 'start') watch();
})();
