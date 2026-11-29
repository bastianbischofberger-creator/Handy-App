/* Stammdaten (Kachel «Einstellungen») – gemeinsam für alle Apps.
   Firestore: config/stammdaten (nur angemeldete Konten, wie die übrigen config-Dokumente).
   { init: true, org, personen: [{id, vorname, name, grad, fkt, nr}], fahrzeuge: [{id, name, typ, info}], geraete: [{id, name, typ, info}], upd, by }
   Solange das Dokument nicht existiert (bzw. init fehlt), nutzen die Apps weiterhin ihre eigenen Listen. */
(function () {
  const KEY = 'fw-stammdaten';
  const GRADE = ['Rekr', 'Sdt', 'Gfr', 'Kpl', 'Wm', 'Fw', 'Four', 'Adj', 'Lt', 'Oblt', 'Hptm', 'Maj'];
  const arr = v => Array.isArray(v) ? v : [];

  /* ---------- Musterdaten: 60 erfundene AdF (+ Fahrzeuge/Geräte für den Demo-Modus) ----------
     Alle mit muster: true, damit «Musterdaten löschen» sie wieder entfernt. IDs mp0…/mm0… = wie im Demo-Szenario. */
  const MP = `Peter|Muster|Maj|Einsatzleiter|;Anna|Beispiel|Oblt|Führungsunterstützung|;Lukas|Keller|Wm|Gruppenführer|101;Sandra|Huber|Gfr|Maschinistin|102;Reto|Brunner|Kpl|Gruppenführer|103;Marco|Graf|Sdt||104;Nadine|Frei|Sdt|Sanität|;Daniel|Lenz|Gfr|Motorsäge|105;Patrick|Koch|Kpl|Gruppenführer|106;Simon|Weber|Sdt||107;Michael|Schmid|Sdt|Fahrer C1|108;Laura|Baumann|Sdt||109
Thomas|Beispielmann|Hptm|Stv. Einsatzleiter|;Corinne|Testerin|Lt|Zugführerin|110;Urs|Fiktiv|Fw|Fourier|;Beat|Mustermann|Adj|Atemschutz-Chef|111;Silvia|Probst|Wm|Gruppenführerin|112;Andreas|Demo|Kpl|Gruppenführer|113;Stefan|Vorlage|Kpl|Maschinist|;Martina|Exempel|Gfr|Sanität|114;Roger|Platzhalter|Gfr|Maschinist|115;Fabian|Testmann|Sdt|Atemschutz|116
Jonas|Musterli|Sdt|Atemschutz|117;Lea|Beispieli|Sdt|Verkehrsdienst|;Kevin|Probehaus|Sdt|Atemschutz|118;Nina|Fantasie|Sdt|Sanität|;Dominik|Erfunden|Sdt|Fahrer C1|119;Sarah|Modell|Gfr|Atemschutz|120;Pascal|Muster-Graf|Sdt|Motorsäge|121;Jasmin|Testwil|Sdt|Verkehrsdienst|;Adrian|Beispielhof|Gfr|Maschinist|122;Tanja|Vorbild|Sdt||
Manuel|Übungsberg|Sdt|Atemschutz|123;Melanie|Probstein|Sdt|Sanität|;Rafael|Demoweg|Rekr||;Sabrina|Musteregg|Rekr||;Lars|Testhalde|Sdt|Atemschutz|124;Petra|Beispielau|Gfr|Verkehrsdienst|;Ivan|Fiktivo|Sdt|Atemschutz|125;Claudia|Vorlagen|Sdt||;Nico|Erdacht|Sdt|Fahrer C1|126;Ramona|Probli|Sdt|Sanität|
Yannick|Musterhans|Sdt|Atemschutz|127;Céline|Beispielin|Rekr||;Mario|Testbühl|Kpl|Gruppenführer|128;Bettina|Schemari|Sdt|Verkehrsdienst|;Gian|Demonti|Sdt|Atemschutz|129;Larissa|Exemplar|Sdt||;Elias|Platzmann|Gfr|Motorsäge|130;Monika|Fiktiva|Sdt|Sanität|;Timo|Übungsrain|Sdt|Atemschutz|131;Selina|Modellin|Rekr||
Oliver|Probierer|Wm|Gruppenführer|132;Karin|Testhof|Sdt|Atemschutz|133;Luca|Beispielberg|Sdt|Maschinist|134;Vanessa|Musterwil|Sdt|Sanität|;Kurt|Erfindli|Fw|Materialwart|;Severin|Demohalde|Gfr|Atemschutz|135;Noemi|Vorlagli|Sdt|Verkehrsdienst|;Ruedi|Fiktivhof|Kpl|Fahrer C1|136`;
  const MM = [['TLF', 'TLF', 'Tanklöschfahrzeug', 'f'], ['Pionier', 'Pionier', 'Pionierfahrzeug', 'f'], ['MTF 1', 'MTF', 'Mannschaftstransport', 'f'], ['MTF 2', 'MTF', 'Mannschaftstransport', 'f'], ['Kdo-Fz', 'Kdo-Fz', 'Kommandofahrzeug', 'f'],
    ['Wassersauger 1', 'Wassersauger', '', 'g'], ['Wassersauger 2', 'Wassersauger', '', 'g'], ['Tauchpumpe 1', 'Tauchpumpe', '', 'g'], ['Tauchpumpe 2', 'Tauchpumpe', '', 'g'], ['Motorsäge 1', 'Motorsäge', '', 'g'], ['Motorsäge 2', 'Motorsäge', '', 'g'], ['Notstromaggregat', 'Notstromaggregat', '', 'g']];
  const musterPersonen = () => MP.split(/[;\n]/).map((r, i) => { const [vorname, name, grad, fkt, nr] = r.split('|'); return { id: 'mp' + i, vorname, name, grad, fkt, nr, muster: true }; });
  const musterMittel = k => MM.map((m, i) => ({ id: 'mm' + i, name: m[0], typ: m[1], info: m[2], muster: true, k: m[3] })).filter(m => m.k === k).map(({ k, ...m }) => m);
  const S = {
    KEY, GRADE,
    read() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } },
    write(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} },
    active: d => !!(d && d.init),
    /* Live mitlesen. cb(daten | null). Fehler (z. B. keine Regeln) → null, App nutzt eigene Listen. */
    watch(F, fs, cb) {
      try {
        return F.onSnapshot(F.doc(fs, 'config', 'stammdaten'), d => { const v = d.exists() ? d.data() : null; if (v && v.init) S.write(v); cb(v && v.init ? v : null); }, () => cb(null));
      } catch (e) { cb(null); return () => {}; }
    },
    personen: d => arr(d && d.personen),
    /* ASÜ: { id, vorname, name, rang, nr } */
    asuePersonal: d => S.personen(d).map(p => ({ id: p.id, vorname: p.vorname || '', name: p.name || '', rang: p.grad || '', nr: p.nr || '' })),
    /* Mehrfachereignisse: { id, vorname, name, rang, fkt } */
    mfPersonal: d => S.personen(d).map(p => ({ id: p.id, vorname: p.vorname || '', name: p.name || '', rang: p.grad || '', fkt: p.fkt || '' })),
    /* Mehrfachereignisse: Fahrzeuge + Geräte als «Mittel» { id, name, gattung, info } */
    mfMittel: d => [...arr(d && d.fahrzeuge), ...arr(d && d.geraete)].map(m => ({ id: m.id, name: m.name || '', gattung: m.typ || String(m.name || '').replace(/\s*\d+$/, ''), info: m.info || '' })),
    musterPersonen, musterFahrzeuge: () => musterMittel('f'), musterGeraete: () => musterMittel('g'),
    /* Komplettes Muster-Dokument (Demo-Modus) */
    musterDoc: org => ({ init: true, org: org || 'Feuerwehr Rheineck-Thal-Lutzenberg', personen: musterPersonen(), fahrzeuge: musterMittel('f'), geraete: musterMittel('g'), muster: true }),
    fahrzeugNamen: d => arr(d && d.fahrzeuge).map(f => f.name).filter(Boolean)
  };
  window.FWStamm = S;
})();
