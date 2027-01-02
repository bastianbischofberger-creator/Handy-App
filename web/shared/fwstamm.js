/* Stammdaten (Kachel «Einstellungen») – gemeinsam für alle Apps.
   Firestore: config/stammdaten (nur angemeldete Konten, wie die übrigen config-Dokumente).
   { init: true, org, personen: [{id, vorname, name, grad, fkt, nr}], fahrzeuge: [{id, name, typ, info, kurz?, fz?, bild?}], geraete: [{id, name, typ, info}], upd, by }
   Solange das Dokument nicht existiert (bzw. init fehlt), nutzen die Apps weiterhin ihre eigenen Listen. */
(function () {
  const KEY = 'fw-stammdaten';
  const GRADE = ['Rekr', 'Sdt', 'Gfr', 'Kpl', 'Wm', 'Fw', 'Four', 'Adj', 'Lt', 'Oblt', 'Hptm', 'Maj'];
  const arr = v => Array.isArray(v) ? v : [];

  /* ---------- Musterdaten: 60 erfundene AdF (+ Fahrzeuge/Geräte für den Demo-Modus) ----------
     Alle mit muster: true, damit «Musterdaten löschen» sie wieder entfernt. IDs mp0…/mm0… = wie im Demo-Szenario. */
  const MP = `Peter|Muster|Maj|Einsatzleiter|;Anna|Beispiel|Oblt|Führungsunterstützung|;Lukas|Keller|Wm|Gruppenführer|101;Sandra|Huber|Gfr|Maschinistin|102;Reto|Brunner|Kpl|Gruppenführer|103;Marco|Graf|Sdt||104;Nadine|Frei|Sdt|Sanität|;Daniel|Lenz|Gfr|Motorsäge|105;Patrick|Koch|Kpl|Gruppenführer|106;Simon|Weber|Sdt||107;Michael|Schmid|Sdt|Fahrer C1|108;Laura|Baumann|Sdt||109
Thomas|Zellweger|Hptm|Stv. Einsatzleiter|;Corinne|Sonderegger|Lt|Zugführerin|110;Urs|Frehner|Fw|Fourier|;Beat|Tobler|Adj|Atemschutz-Chef|111;Silvia|Rohner|Wm|Gruppenführerin|112;Andreas|Schläpfer|Kpl|Gruppenführer|113;Stefan|Eugster|Kpl|Maschinist|;Martina|Indermaur|Gfr|Sanität|114;Roger|Gantenbein|Gfr|Maschinist|115;Fabian|Hutter|Sdt|Atemschutz|116
Jonas|Kobelt|Sdt|Atemschutz|117;Lea|Zünd|Sdt|Verkehrsdienst|;Kevin|Ammann|Sdt|Atemschutz|118;Nina|Fässler|Sdt|Sanität|;Dominik|Stieger|Sdt|Fahrer C1|119;Sarah|Wüst|Gfr|Atemschutz|120;Pascal|Locher|Sdt|Motorsäge|121;Jasmin|Dietsche|Sdt|Verkehrsdienst|;Adrian|Hasler|Gfr|Maschinist|122;Tanja|Vogel|Sdt||
Manuel|Rüegg|Sdt|Atemschutz|123;Melanie|Gmür|Sdt|Sanität|;Rafael|Thurnherr|Rekr||;Sabrina|Hofstetter|Rekr||;Lars|Knöpfel|Sdt|Atemschutz|124;Petra|Schefer|Gfr|Verkehrsdienst|;Ivan|Alder|Sdt|Atemschutz|125;Claudia|Mettler|Sdt||;Nico|Rechsteiner|Sdt|Fahrer C1|126;Ramona|Engler|Sdt|Sanität|
Yannick|Sutter|Sdt|Atemschutz|127;Céline|Oberholzer|Rekr||;Mario|Kuster|Kpl|Gruppenführer|128;Bettina|Lehner|Sdt|Verkehrsdienst|;Gian|Mösli|Sdt|Atemschutz|129;Larissa|Ziegler|Sdt||;Elias|Rutz|Gfr|Motorsäge|130;Monika|Egger|Sdt|Sanität|;Timo|Halter|Sdt|Atemschutz|131;Selina|Walser|Rekr||
Oliver|Dörig|Wm|Gruppenführer|132;Karin|Signer|Sdt|Atemschutz|133;Luca|Nef|Sdt|Maschinist|134;Vanessa|Bänziger|Sdt|Sanität|;Kurt|Fitze|Fw|Materialwart|;Severin|Wetter|Gfr|Atemschutz|135;Noemi|Ulmann|Sdt|Verkehrsdienst|;Ruedi|Inauen|Kpl|Fahrer C1|136`;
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
        return F.onSnapshot(F.doc(fs, 'config', 'stammdaten'), d => { const v = d.exists() ? d.data() : null; if (v && v.init) { S.write(v); S.vorschlaegeNeu(); } cb(v && v.init ? v : null); }, () => cb(null));
      } catch (e) { cb(null); return () => {}; }
    },
    personen: d => arr(d && d.personen),
    // Mobilnummer der Musterpersonen: erfunden (079 000 …), damit nie jemand Echtes angerufen wird
    musterTel: i => `079 000 ${String(Math.floor(i / 100)).padStart(2, '0')} ${String(i % 100).padStart(2, '0')}`,
    // Gruppen der AdF (Übertitel; Einstellungen › Personen › Gruppen). Auch die Funktionen im Schichtplan der Brandwache (Bastian 2026-12-29)
    adfGruppen: d => d && Array.isArray(d.gruppen) ? d.gruppen : ['Kommando', 'Offiziere', 'Unteroffiziere', 'AdF mit Atemschutz', 'Maschinist', 'Führungsunterstützung', 'ADL-Pilot', 'AdF-Strassenrettung'],
    /* ASÜ: { id, vorname, name, rang, nr } */
    asuePersonal: d => S.personen(d).map(p => ({ id: p.id, vorname: p.vorname || '', name: p.name || '', rang: p.grad || '', nr: p.nr || '' })),
    /* Mehrfachereignisse: { id, vorname, name, rang, fkt } */
    mfPersonal: d => S.personen(d).map(p => ({ id: p.id, vorname: p.vorname || '', name: p.name || '', rang: p.grad || '', fkt: p.fkt || '' })),
    /* Mehrfachereignisse: Fahrzeuge + Geräte als «Mittel» { id, name, gattung, info } */
    mfMittel: d => [...arr(d && d.fahrzeuge), ...arr(d && d.geraete)].map(m => ({ id: m.id, name: m.name || '', gattung: m.typ || String(m.name || '').replace(/\s*\d+$/, ''), info: m.info || '' })),
    musterPersonen,
    /* Muster-Fahrzeuge für Einstellungen › Fahrzeuge (Bastians Liste 2026-12-22). Der Demo-Modus nutzt weiter MM (musterDoc), weil das Demo-Szenario deren IDs kennt. */
    musterFahrzeuge: () => [['TLF', 'Tanklöschfahrzeug'], ['HLF', 'Hilfeleistungslöschfahrzeug'], ['RW', 'Rüstwagen'], ['ADL', 'Autodrehleiter'], ['MT', ''], ['VD-Bus', ''], ['AS-Bus', ''], ['Unimog', ''], ['Dodge', ''], ['ELF', '']]
      .map(([name, info], i) => ({ id: 'mf' + i, name, typ: name, info, kurz: name.slice(0, 8), muster: true })),
    musterGeraete: () => musterMittel('g'),
    /* Weitere Mittel (Bastian 2026-12-22): Nachbarwehren, Blaulichtorganisationen, Spezialisten, Behörden, Partner.
       { id, name, typ = Gruppe, info }. Erscheinen im Fenster «Mittelübersicht» zum Abhaken. */
    GRUPPEN: ['Nachbarwehr', 'Blaulicht', 'Spezialisten', 'Behörden', 'Partner'],
    gruppeLabel: g => ({ Nachbarwehr: 'Nachbarwehren', Blaulicht: 'Blaulicht (Rettung, Polizei)', Spezialisten: 'Spezialisten', Behörden: 'Behörden', Partner: 'Partner' }[g] || g || 'Weitere'),
    partner: d => arr(d && d.partner),
    musterPartner: () => [['Feuerwehr XY', 'Nachbarwehr'], ['Feuerwehr Z', 'Nachbarwehr'],
      ['Rettungsdienst', 'Blaulicht'], ['Notarzt', 'Blaulicht'], ['Kantonspolizei', 'Blaulicht'], ['Rega', 'Blaulicht'],
      ['Chemiewehr', 'Spezialisten'], ['Ölwehr', 'Spezialisten'], ['Care Team', 'Spezialisten'],
      ['Gemeinde', 'Behörden'], ['Amt für Umwelt', 'Behörden'], ['Feuerwehrinspektorat', 'Behörden'],
      ['Zivilschutz', 'Partner'], ['Elektrizitätswerk', 'Partner'], ['Wasserversorgung', 'Partner'], ['Werkhof', 'Partner'], ['Abschleppdienst', 'Partner']]
      // Muster-Feuerwehren mit Muster-Mailadresse (Bastian 2026-12-23). Endung example.com ist reserviert und gehört niemandem: so gehen nie Einsatzdaten an Fremde.
      .map(([name, typ], i) => ({ id: 'mx' + i, name, typ, info: '', ...(typ === 'Nachbarwehr' ? { mail: name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '@example.com' } : {}), muster: true })),
    /* Komplettes Muster-Dokument (Demo-Modus) */
    musterDoc: org => ({ init: true, org: org || 'Feuerwehr Rheineck-Thal-Lutzenberg', personen: musterPersonen(), fahrzeuge: musterMittel('f'), geraete: musterMittel('g'), partner: S.musterPartner(), muster: true }),
    fahrzeugNamen: d => arr(d && d.fahrzeuge).map(f => f.name).filter(Boolean),
    /* Fahrzeugdaten (Bastian 2026-12-26): fahrzeuge[].fz = { l, b, h (m), t (Gesamtgewicht t), s (Sitzplätze inkl. Fahrer), w (Wassertank l),
       kz (Kennzeichen), fa (Führerausweis), rn (Funkrufname), j (Jahrgang), bem } – alles freiwillig.
       Seitenbild (Hintergrund entfernt) in ad_state/fzb-<fahrzeugId> { d: data:image/png…, u, by }, damit es später auch der
       Alarmbildschirm (TV, darf ad_state lesen) zeigen kann. fahrzeuge[].bild = Zeitpunkt des Bildes (fehlt = kein Bild). */
    FZ_FELDER: [['l', 'Länge', ' m'], ['b', 'Breite', ' m'], ['h', 'Höhe', ' m'], ['t', 'Gewicht', ' t'], ['s', 'Sitzplätze', ''], ['w', 'Wasser', ' l'], ['sm', 'Schaummittel', ' l'], ['kz', 'Kennzeichen', ''], ['fa', 'Führerausweis', ''], ['rn', 'Funkrufname', ''], ['j', 'Jahrgang', '']],
    fzKurz: f => { const z = (f && f.fz) || {}; return S.FZ_FELDER.filter(([k]) => z[k] !== undefined && z[k] !== '').map(([k, t, e]) => (k === 'l' || k === 'b' || k === 'h' ? t[0] : t) + ' ' + String(z[k]).replace('.', k === 'kz' || k === 'rn' || k === 'fa' ? '.' : ',') + e).join(' · '); },
    fzBildDoc: id => 'fzb-' + id,
    /* Beladeplan (Einstellungen › Fahrzeug bearbeiten): fahrzeuge[].bp = [{ id, name, items: [Text], bild?: Zeitpunkt }],
       Foto pro Fach in ad_state/bp-<Fahrzeug-ID>-<Fach-ID> { d (JPEG data-URL ≤900 KB), u, by }. Anzeige in der App Maschinist. */
    bpBildDoc: (fz, fach) => 'bp-' + fz + '-' + fach,
    async bpBild(F, fs, fz, fach) { try { const x = await F.getDoc(F.doc(fs, 'ad_state', 'bp-' + fz + '-' + fach)); const d = x.exists() && x.data().d; return typeof d === 'string' && /^data:image\/(png|webp|jpeg);base64,/.test(d) ? d : ''; } catch (e) { return ''; } },
    async fzBild(F, fs, id) { try { const x = await F.getDoc(F.doc(fs, 'ad_state', 'fzb-' + id)); const d = x.exists() && x.data().d; return typeof d === 'string' && /^data:image\/(png|webp|jpeg);base64,/.test(d) ? d : ''; } catch (e) { return ''; } },
    /* Anzeige einer Person: «Grad Name Vorname» */
    label: p => [p && p.grad, p && p.name, p && p.vorname].filter(Boolean).join(' '),
    /* Vorschläge in Eingabefeldern (Ebene Grunddaten → Apps): füllt eine <datalist> mit den Personen bzw. Fahrzeugen/Geräten
       aus den Einstellungen und hängt sie an die Felder. Eigene Eingaben bleiben möglich (z. B. Gäste).
       vorschlaege(['#eEl', '#nFu'])            → Personen
       vorschlaege(['#alWas'], 'mittel')         → Fahrzeuge und Geräte
       Ohne Grunddaten (noch nicht eingerichtet) passiert nichts. */
    vorschlaege(sel, art) {
      const id = art === 'mittel' ? 'fw-stamm-mittel' : 'fw-stamm-personen';
      const run = () => {
        const d = S.read(); if (!S.active(d)) return;
        let dl = document.getElementById(id);
        if (!dl) { dl = document.createElement('datalist'); dl.id = id; document.body.appendChild(dl); }
        const werte = art === 'mittel' ? [...arr(d.fahrzeuge), ...arr(d.geraete)].map(m => m.name) : S.personen(d).map(S.label);
        dl.replaceChildren(...[...new Set(werte.filter(Boolean))].map(v => { const o = document.createElement('option'); o.value = v; return o; }));
        for (const q of [].concat(sel || [])) for (const el of document.querySelectorAll(q)) if (!el.getAttribute('list')) el.setAttribute('list', id);
      };
      if (document.body) run(); else document.addEventListener('DOMContentLoaded', run, { once: true });
      if (!S._vs) { S._vs = []; addEventListener('storage', e => { if (e.key === KEY) S._vs.forEach(f => f()); }); }
      S._vs.push(run);
      return run;
    },
    /* Nach einer Änderung (z. B. watch) alle Vorschlagslisten neu füllen */
    vorschlaegeNeu() { (S._vs || []).forEach(f => f()); }
  };
  window.FWStamm = S;
})();
