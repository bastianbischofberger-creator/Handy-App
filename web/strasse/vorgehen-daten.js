/* Vorgehen Fahrzeug – Inhalte aus dem Behelf «Herangehensweise und Löschen von Fahrzeugen»
   des Schweizerischen Feuerwehrverbands (SFV, Mai 2019).
   Wortlaut, Reihenfolge und alle Zahlen wie im Heft. Nicht umformulieren.
   Gefahren: [Titel (fett), Zusatz]. Schritte: Text; «\n» = neue Zeile wie im Heft, **…** = fett, ⚠ = Warnsymbol im Heft.
   {h:'…'} = Zwischentitel ohne Häkchen. s = Seiten im Heft [Gefahren, Schritte]. */
(function () {
'use strict';
const ADBLUE = '**AdBlue:** Wasser-Harnstofflösung – 32.5%, nicht toxisch, bei Verbrennung ensteht Ammoniak';
const LNG = '**LNG: Liquid Natural Gas,** von schwerer zu leichter als Luft, -162°C, 7 bar';
const HV_PSA = 'Piktogramm im Heft: Hochvolt-Symbol = Schutzhandschuhe + Gesichtsschutz';

window.SR_HEFT = {
  titel: 'Herangehensweise und Löschen von Fahrzeugen',
  quelle: 'Behelf des Schweizerischen Feuerwehrverbands (SFV), Mai 2019, © SFV, www.swissfire.ch',
  seiten: 60,

  /* Seite 2 */
  allgemein: {
    s: 2,
    autoRegel: [['A', 'ustretende Betriebsstoffe'], ['U', 'nterboden, Motor- und Kofferraum erkunden'], ['T', 'ankdeckel öffnen'], ['O', 'berfläche absuchen']],
    punkte: ['Angemessene PSA.', 'Rettungskarte, Nummernschild-Abfrage, CRS benutzen', 'Informationen beim Fahrer einholen.'],
    achtung: 'Passive Sicherheitseinrichtungen: Airbags, Gurtstraffer.'
  },

  /* Skizze Brand: identisch auf S. 4, 6, 18 (Auto) und 30, 32, 44 (Lastwagen), jeweils links neben einer Auswahlseite.
     In der App bei denselben Auswahlschritten: Lage (4/30), Antrieb bei Unfall (6/32), Antrieb bei Brand (18/44). */
  skizze: { s: { auto: { lage: 4, unfall: 6, brand: 18 }, lkw: { lage: 30, unfall: 32, brand: 44 } }, auftrag: [['Auftrag Trupp 1:', 'Kühlen der HV-Batterie / Gastank'], ['Auftrag Trupp 2:', 'Löschen des Fahrzeuges']] },

  fahrzeug: [
    { id: 'auto', name: 'Auto', s: 3 },
    { id: 'lkw', name: 'Lastwagen', s: 3 }
  ],
  lage: [
    { id: 'unfall', name: 'Unfallfahrzeug', s: { auto: 7, lkw: 33 } },
    { id: 'brand', name: 'Brennendes Fahrzeug', s: { auto: 19, lkw: 45 } }
  ],
  antrieb: [
    { id: 'konv', name: 'Herkömmlich', sub: 'Benzin – Diesel', farbe: '#00963f' },
    { id: 'elektro', name: 'Elektro Hybrid', sub: '', farbe: '#4f3a97' },
    { id: 'gas', name: 'Gas', sub: 'LPG – CNG', farbe: '#ffd500' },
    { id: 'h2', name: 'Brennstoffzelle', sub: 'Wasserstoff', farbe: '#1f73c6' },
    { id: 'unbekannt', name: 'unbekannt', sub: '', farbe: '#f26522' }
  ],

  wege: {
    /* ================= AUTO – UNFALL ================= */
    'auto/unfall/konv': {
      s: [8, 9],
      gefahren: [
        ['Fahrzeug mit Start-Stopp-Automatik', 'unkontrolliertes Starten des Motors'],
        ['Entzündung', 'Austreten von Kraftstoff…'],
        ['Klimagas', 'ist brennbar und giftig']
      ],
      schritte: [
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Feststellbremse',
        'Schalthebel auf P oder N',
        'Zündung ausschalten',
        '12V Batterien trennen',
        'Warnblinker einschalten, um das Abklemmen der 12 V Batterien zu kontrollieren',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrollieren, ob Flüssigkeiten austreten',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/unfall/elektro': {
      s: [10, 11],
      gefahren: [
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Bivalentes Fahrzeug', '(zwei Betriebssysteme)'],
        ['Entzündung', 'Austreten von Kraftstoff…'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['Klimagas', 'ist brennbar und giftig']
      ],
      notizen: [HV_PSA],
      schritte: [
        'Information der Rettungskräfte',
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Feststellbremse',
        'Schalthebel auf P oder N',
        'Zündung ausschalten',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrolle ob Armaturenanzeige stromlos',
        'Trennen der Fahrzeugbatterie 12V',
        'Warnblinker einschalten, um das Abklemmen der 12 V Batterien zu kontrollieren',
        'Ist der Hochspannungskreislauf beschädigt, Angaben des Herstellers zur Deaktivierung befolgen',
        'Kontrollieren, ob Flüssigkeiten austreten',
        'Wiederkehrende Kontrolle der HV-Batterie auf Erwärmung',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/unfall/gas': {
      s: [12, 13],
      gefahren: [
        ['bei Gasaustritt', 'brennbar und explosiv'],
        ['Zündquellen fernhalten', 'Öffnen der Fahrzeugtüren kann zur Zündung führen'],
        ['Bivalentes Fahrzeug', '(zwei Antriebssysteme)'],
        ['Zusätzlich flüssiger Treibstoff', ''],
        ['LPG: Liquid Petroleum Gas', 'ist schwerer als Luft\n**7 Bar**'],
        ['CNG (o.GNC): Compressed Natural Gas', 'ist leichter als Luft\n**200 Bar**'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Gefahr von Erfrierungen', '']
      ],
      schritte: [
        'Erkundung: minimale Personenzahl',
        'Information der Rettungskräfte',
        'Gefahrenzone erstellen',
        'Wärmebildkamera einsetzen',
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Hören, sehen, riechen, messen und lüften',
        'Bei Gasaustritt mit Personengefährdung: 12 V Batterie unter Schaum/CO₂/Wasser trennen, die Verletzten bergen',
        'Tank ausfindig machen und Ventil(e) schliessen',
        'Bei Gasaustritt ohne Personengefährdung: Schadenlage sichern, lüften, messen und warten bis Tank leer',
        'Bei Gasaustritt in einem Raum:\nGas sammelt sich an, Zündquellen fernhalten und lüften',
        'Feststellbremse, Schalthebel auf P oder N',
        'Zündschlüssel > 5 Meter/\n12 V Batterien',
        'Kontrollieren, ob Flüssigkeiten austreten',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/unfall/h2': {
      s: [14, 15],
      gefahren: [
        ['bei Gasaustritt', 'brennbar und explosiv,\nkomprimiertes Gas (700 bar)\ngeruchlos, leichter als Luft'],
        ['Kombinierte Energien', 'Wasserstoff und HV-Batterie'],
        ['Zündquellen fernhalten', 'auch energiearme'],
        ['Flamme nicht sichtbar', ''],
        ['Gefahr von Erfrierungen', ''],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['Klimagas', 'ist brennbar und giftig']
      ],
      notizen: [HV_PSA],
      schritte: [
        'Erkundung: minimale Personenzahl',
        'Information der Rettungskräfte',
        'Gefahrenzone erstellen',
        'Brandschutz erstellen',
        'Wärmebildkamera einsetzen',
        'Kontakt zu Patient herstellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Hören, sehen, riechen, messen und lüften',
        'Bei Gasaustritt H₂, wassernebeln,\nInnen: lüften',
        'Lokalisieren der Gastanks und Ventile manuell schliessen',
        'Feststellbremse, Schalthebel auf P oder N',
        'Zündschlüssel > 5 Meter /\n12 V Batterien',
        'Kontrolle ob Armaturenanzeige stromlos',
        'Ist der Hochspannungskreislauf beschädigt, Angaben des Herstellers zur Deaktivierung befolgen',
        'Kontrollieren, ob Flüssigkeiten austreten',
        'Wiederkehrende Kontrolle der HV-Batterie auf Erwärmung',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/unfall/unbekannt': {
      s: [16, 17],
      gefahren: [
        ['Zündquellen vermeiden', ''],
        ['Anreise Bewegung', ''],
        ['Identifikation', ''],
        ['Unkontrolliertes Starten des Fahrzeugs', ''],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Solange Antriebsart unklar:', 'muss mit Stichflammen, Stromschlag und hohen chemischen Werten gerechnet werden!']
      ],
      schritte: [
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Wärmebildkamera einsetzen',
        'Fahrzeug gegen Wegrollen sichern',
        'Feststellbremse, Schalthebel auf P oder N',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrollieren, ob Flüssigkeiten austreten',
        'Fahrzeug-Identifizierung, AUTO-Regel anwenden',
        'Fahrer befragen',
        'Fahrzeugausweis, Rettungskarte',
        'Fahrzeug-Nummer (je nach Kanton können über die Polizei Informationen beschafft werden)',
        'Nach Abklärung der aktuellen Antriebsart kann nach dem betreffenden Einsatzbeschrieb in diesem Hilfsmittel vorgegangen werden.'
      ]
    },

    /* ================= AUTO – BRAND ================= */
    'auto/brand/konv': {
      s: [20, 21],
      gefahren: [
        ['Fahrzeug mit Start-Stopp-Automatik', 'Superkondensator setzt hochgiftiges Gas frei, wenn er brennt'],
        ['Entzündung', 'Austreten von Kraftstoff'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kontrolle des Löschwassers', 'Umweltgefahr']
      ],
      schritte: [
        'Personen aus der Gefahrenzone bringen',
        'Fahrzeug gegen Wegrollen sichern',
        'Löschangriff wenn möglich mit zwei Löschleitungen',
        'Kontrolle von auslaufenden Flüssigkeiten',
        '12 V Batterie(n) trennen',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/brand/elektro': {
      s: [22, 23],
      gefahren: [
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Bivalentes Fahrzeug', 'zwei Betriebssysteme'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['HV-Batterien: Nicht öffnen', '**(Li-ions):** mit Wasser kühlen durch «Fireman Access»\n**(LiFePo) oder (LMP):**\nnicht mit Wasser löschbar (kontrolliert ausbrennen lassen)'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kontrolle des Löschwassers', 'Umweltgefahr'],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', ''],
        ['Während und nach dem Brand besteht hohe Stromschlaggefahr!', '']
      ],
      schritte: [
        'Personen aus der Gefahrenzone bringen',
        'Fahrzeug gegen Wegrollen sichern',
        'Löschangriff mit zwei Leitungen, Sicherheitsabstand einhalten',
        '2 Leitungen je im 45° Winkel von vorne, **1. Leitung:** HV-Batterie kühlen, **2. Leitung:** Löschangriff',
        'Brennt die HV-Batterie: kühlen\nWenn kein Zugang: kühlen, bis zur Zerstörung des Akkus warten. Feuerlöschen dauert 1 Stunde, TLF & AS versorgen',
        'Wiederholte Kontrolle der Temperatur der Hochvolt-Batterie',
        '12 V Batterie(n) trennen',
        'Bei beschädigten HV-Elementen ist das System nach Herstellerangaben zu deaktivieren',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/brand/gas': {
      s: [24, 25],
      gefahren: [
        ['Explosion / BLEVE / Stichflammen', ''],
        ['Bivalentes Fahrzeug', 'zwei Betriebssysteme'],
        ['LPG: Liquid Petroleum Gas', 'ist schwerer als Luft'],
        ['CNG (o.GNC): Compressed Natural Gas', 'ist leichter als Luft'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kontrolle des Löschwassers', 'Umweltgefahr'],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', '']
      ],
      schritte: [
        'Evakuierung der Strasse 100 m\nLöschfahrzeug 50 m',
        'Personen innerhalb von Gebäuden aus gefährdeten Räumen entfernen',
        'Beurteilen der Stichflamme',
        'Keine Stichflamme = zu wenig Temperatur oder Tank leer = Löschangriff mit 2 Leitungen je im 45° Winkel von vorne, Priorität Gastank kühlen',
        'Alternierende Stichflamme = Überdruckventil LPG: Stichflamme NICHT löschen, Löschangriff wie oben beschrieben',
        'Wechsel zu anhaltender Stichflamme = Löschangriff aus Distanz mit Wasserwerfer oder Vollstrahl, Deckung nutzen',
        'Fahrzeug gegen Wegrollen sichern',
        'Nach Löschen des Brandes, Kühlen des Gastankes minimum 30 Min.\nKontrolle mit Wärmebildkamera',
        'Kontrolle von auslaufenden Flüssigkeiten',
        '12 V Batterie(n) trennen',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/brand/h2': {
      s: [26, 27],
      gefahren: [
        ['Explosion / BLEVE / Stichflammen', 'Flamme schlecht sichtbar\nKomprimiertes Gas bis 700 bar'],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Kombinierten Energien', 'Wasserstoff und HV-Batterie'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['HV-Batterien: Nicht öffnen', '**(Li-ions):** mit Wasser kühlen durch «Fireman Access»'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kontrolle des Löschwassers', 'Umweltgefahr'],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', ''],
        ['Während und nach dem Brand besteht hohe Stromschlaggefahr!', '']
      ],
      schritte: [
        'Evakuierung der Strasse 100 m\nLöschfahrzeug 50 m',
        'Personen innerhalb von Gebäuden aus gefährdeten Räumen entfernen',
        'Stichflamme mit Wärmebildkamera feststellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Löschangriff mit 2 Leitungen je im 45° Winkel von vorne, Priorität Gastank kühlen, Stichflamme NICHT löschen',
        'Brennt die HV-Batterie: kühlen, bis zur Zerstörung des Akkus warten. Feuerlöschen dauert 1 Stunde, TLF & AS versorgen',
        'Temperatur von HV-Batterie und H₂-Tank regelmässig überprüfen',
        'Kontrolle von auslaufenden Flüssigkeiten',
        '12 V Batterie(n) trennen',
        'Bei beschädigten HV-Elementen ist das System nach Herstellerangaben zu deaktivieren',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'auto/brand/unbekannt': {
      s: [28, 29],
      gefahren: [
        ['Kontrolle des Löschwassers', 'Umweltgefahr'],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', ''],
        ['Solange Antriebsart unklar:', 'muss mit Stromschlaggefahr gerechnet werden!']
      ],
      schritte: [
        'Das Fahrzeug identifizieren, AUTO-Regel anwenden',
        'Fahrzeug gegen Wegrollen sichern',
        'Wärmebildkamera einsetzen',
        'Fahrer befragen',
        'Fahrzeug-Nummer (je nach Kanton können über die Polizei Informationen beschafft werden)',
        'Nach Abklärung der aktuellen Antriebsart kann nach dem betreffenden Einsatzbeschrieb in diesem Hilfsmittel vorgegangen werden',
        { h: 'Wenn Betriebsart weiterhin unbekannt:' },
        'Personen aus der Gefahrenzone bringen',
        '2 Leitungen je im 45° Winkel von vorne, **1. Leitung:** HV-Batterie/Gastank kühlen, **2. Leitung:** Löschangriff',
        'Sobald der Brand gelöscht ist, herausfinden ob ein Gastank oder eine HV-Batterie eingebaut ist',
        'Nach Klarheit über die aktuelle Antriebsart kann nach dem betreffenden Einsatzbeschrieb in diesem Hilfsmittel vorgegangen werden.'
      ]
    },

    /* ================= LASTWAGEN – UNFALL ================= */
    'lkw/unfall/konv': {
      s: [34, 35],
      gefahren: [
        ['Ladegut und Ladungssicherung', ''],
        ['Aufhängung und Federung des Fahrerhauses', ''],
        ['Pneumatische Sitzfederung', 'Lage und Zustand des Patienten'],
        ['Pneumatische Fahrgestell-Federung', ''],
        ['Feststellbremse', ''],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['Klimagas', 'ist brennbar und giftig']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Kontrolle der Aufhängung und Federung des Fahrerhauses',
        'Feststellbremse manuell oder elektrisch betätigen',
        'Gangwahlhebel auf Stellung N',
        'Motorstopp (Schlüssel, Not-Aus, CO₂,\n⚠ Sitz-/Achs- & Fahrgestellabsenkung)',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Trennen der Fahrzeugbatterie 12V / 24V',
        'Kontrolle von auslaufenden Flüssigkeiten',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/unfall/elektro': {
      s: [36, 37],
      gefahren: [
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Bivalentes Fahrzeug', '(zwei Betriebssysteme)'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['Ladegut und Ladungssicherung', ''],
        ['Aufhängung und Federung des Fahrerhauses', ''],
        ['Pneumatische Sitzfederung', 'Lage und Zustand des Patienten'],
        ['Pneumatische Fahrgestell-Federung', ''],
        ['Feststellbremse', ''],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['Klimagas', 'ist brennbar und giftig']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Information der Rettungskräfte',
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Wärmebildkamera einsetzen',
        'Fahrzeug gegen Wegrollen sichern\nKontrolle der Aufhängung und Federung des Fahrerhauses',
        'Feststellbremse manuell oder elektrisch betätigen',
        'Gangwahlhebel auf Stellung N',
        'Motorstopp (Schlüssel, Not-Aus, CO₂,\n⚠ Sitz-/Achs- & Fahrgestellabsenkung)',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrolle ob Armaturenanzeige stromlos',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Trennen der Fahrzeugbatterie 12V/24V',
        'Bei beschädigten HV-Elementen ist das System nach Herstellerangaben zu deaktivieren',
        'Kontrolle von auslaufenden Flüssigkeiten',
        'Wiederkehrende Kontrolle der HV-Batterie auf Erwärmung',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/unfall/gas': {
      s: [38, 39],
      gefahren: [
        ['Bei Gasaustritt:', 'brennbar und explosiv'],
        ['Zündquellen fernhalten', 'Öffnen der Fahrzeugtüren kann zur Zündung führen'],
        ['Bivalentes Fahrzeug', '(zwei Betriebssysteme)'],
        ['Ladegut und Ladungssicherung', ''],
        ['Aufhängung und Federung des Fahrerhauses', ''],
        ['Pneumatische Sitzfederung', 'Lage und Zustand des Patienten'],
        ['Pneumatische Fahrgestell-Federung', ''],
        ['Feststellbremse', ''],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['LPG: Liquid Petroleum Gas', 'ist schwerer als Luft **7 Bar**'],
        ['CNG (o.GNC): Compressed Natural Gas', 'ist leichter als Luft **200 Bar**'],
        ['Treibstoff, AdBlue', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Gefahr vor Erfrierungen', '']
      ],
      notizen: [LNG, ADBLUE],
      schritte: [
        'Erkunden',
        'Information der Rettungskräfte',
        'Gefahrenzone erstellen',
        'Wärmebildkamera einsetzen',
        'Brandschutz erstellen',
        'Kontakt zu Patient herstellen',
        'Fahrzeug gegen Wegrollen sichern',
        'Hören, sehen, riechen, messen, lüften',
        'Kontrolle der Aufhängung und Federung des Fahrerhauses',
        'Lokalisieren der Gasflaschen und Ventile manuell schliessen',
        'Bei Gasaustritt im Gebäude Zündquellen beachten und Räume lüften ⚠',
        'Motorstopp (Schlüssel, Not-Aus, CO₂,\n⚠ Sitz-/Achs- & Fahrgestellabsenkung)',
        'Feststellbremse manuell oder elektrisch betätigen',
        'Gangwahlhebel auf Stellung N',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Bei Gasaustritt: Bei Trennen Fahrzeugbatterie 12V/24V mit Wasser, Schaum, CO₂ gegen Funkenbildung schützen',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Kontrolle von auslaufenden Flüssigkeiten',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/unfall/h2': {
      s: [40, 41],
      gefahren: [
        ['Bei Gasaustritt:', 'brennbar und explosiv,\nkomprimiertes Gas (700 bar)\ngeruchlos, leichter als Luft'],
        ['Zündquellen fernhalten', '(auch energiearme!)'],
        ['Kombinierte Energien', 'Wasserstoff und HV-Batterie'],
        ['Nicht sichtbare Flamme', ''],
        ['Gefahr von Erfrierungen', ''],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Orange Kabel/Anschlüsse/Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige brennbare und explosive Gase bilden'],
        ['Ladegut und Ladungssicherung', ''],
        ['Aufhängung und Federung des Fahrerhauses', ''],
        ['Pneumatische Sitzfederung', 'Lage und Zustand des Patienten'],
        ['Pneumatische Fahrgestell-Federung', ''],
        ['Feststellbremse', ''],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Klimagas', 'ist brennbar und giftig']
      ],
      schritte: [
        'Erkunden',
        'Information der Rettungskräfte',
        'Brandschutz erstellen',
        'Wärmebildkamera einsetzen',
        'Gefahrenzone erstellen',
        'Kontakt zu Patient aufnehmen',
        'Fahrzeug gegen Wegrollen sichern',
        'Hören, sehen, riechen, messen, lüften',
        'Bei Gasaustritt: Wassernebel,\nim Gebäude lüften',
        'Lokalisieren der Gastanks und Ventile manuell schliessen',
        'Kontrolle der Aufhängung und Federung des Fahrerhauses',
        'Trennen der Fahrzeugbatterie 12V/24V',
        'Stabilisieren des Fahrerhauses',
        'Feststellbremse betätigen',
        'Gangwahlhebel auf Stellung N',
        'Motorstopp (Schlüssel, Not-Aus, CO₂,\n⚠ Sitz-/Achs- & Fahrgestellabsenkung)',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Bei beschädigten HV-Elementen ist das System nach Herstellerangaben zu deaktivieren',
        'Kontrolle von auslauf. Flüssigkeiten',
        'Wiederkehrende Kontrolle der HV-Batterie auf Erwärmung',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/unfall/unbekannt': {
      s: [42, 43],
      gefahren: [
        ['Zündquellen fernhalten', ''],
        ['Ladegut und Ladungssicherung', ''],
        ['Aufhängung und Federung des Fahrerhauses', ''],
        ['Pneumatische Sitzfederung', 'Lage und Zustand des Patienten'],
        ['Pneumatische Fahrgestell-Federung', ''],
        ['Feststellbremse', ''],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Solange Antriebsart unklar:', 'muss mit Stichflammen, Stromschlag und hohen chemischen Werten gerechnet werden!']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Kontakt zu Patient herstellen',
        'Brandschutz erstellen',
        'Wärmebildkamera einsetzen',
        'Fahrzeug gegen Wegrollen sichern',
        'Kontrolle der Aufhängung und Federung des Fahrerhauses',
        'Feststellbremse',
        'Gangwahlhebel auf Stellung N',
        'Motorstopp (Schlüssel, Not-Aus, CO₂,\n⚠ Sitz-/Achs- & Fahrgestellabsenkung)',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Trennen der Fahrzeugbatterie 12V/24V',
        'Kontrolle von auslaufenden Flüssigkeiten',
        'Das Fahrzeug identifizieren, AUTO-Regel anwenden',
        'Fahrer befragen',
        'Fahrzeugausweis, Rettungskarte',
        'Fahrzeug-Nummer (je nach Kanton können über die Polizei Informationen beschafft werden)',
        'Nach Abklärung der aktuellen Antriebsart kann nach dem betreffenden Einsatzbeschrieb in diesem Hilfsmittel vorgegangen werden'
      ]
    },

    /* ================= LASTWAGEN – BRAND ================= */
    'lkw/brand/konv': {
      s: [46, 47],
      gefahren: [
        ['Ladegut und Ladesicherung', 'Thermische Belastung'],
        ['Platzen von Pneus, Luftfederbälgen oder Airbags', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kochstelle', '(Gasflaschen / Kühlschrank / Zubehör)'],
        ['Kontrolle des Löschwassers', '(Umweltgefahr)'],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', '']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Kontakt zu Patient herstellen',
        'Personen aus der Gefahrenzone bringen',
        'Fahrzeug gegen Wegrollen sichern',
        '⚠ Sitz-/Achs- & Fahrgestellabsenkung',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Löschangriff wenn möglich mit zwei Löschleitungen',
        'Kontrolle von auslaufenden Flüssigkeiten',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Trennen der Fahrzeugbatterien 12V/24V',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/brand/elektro': {
      s: [48, 49],
      gefahren: [
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Bivalentes Fahrzeug', '(zwei Betriebssysteme)'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['HV-Batterien: Nicht öffnen', '**(Li-ions):** mit Wasser kühlen durch «Fireman Access»\n**(LiFePo) oder (LMP):** Nicht mit Wasser löschbar (kontrolliert ausbrennen lassen)'],
        ['Ladegut und Ladesicherung', 'Thermische Belastung'],
        ['Platzen von Pneus, Luftfederbälgen oder Airbags', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kochstelle', '(Gasflaschen/Kühlschrank/Zubehör)'],
        ['Kontrolle des Löschwassers', '(Umweltgefahr)'],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', ''],
        ['Während und nach dem Brand besteht hohe Stromschlaggefahr!', '']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Personen aus der Gefahrenzone bringen',
        'Fahrzeug gegen Wegrollen sichern',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Motorstopp (Schlüssel, Not-Aus, CO₂,\n⚠ Sitz-/Achs- & Fahrgestellabsenkung)',
        'Löschangriff mit zwei Leitungen, Sicherheitsabstand einhalten',
        '2 Leitungen je im 45° Winkel von vorne, **1. Leitung:** HV-Batterie kühlen, **2. Leitung:** Löschangriff',
        'Brennt die HV-Batterie: Kühlen\nWenn kein Zugang: kühlen, bis zur Zerstörung des Akkus warten\nFeuerlöschen dauert 1 Stunde, TLF & AS versorgen',
        'Wiederholte Kontrolle der Temperatur der Hochvolt-Batterie',
        'Kontrolle von auslaufenden Flüssigkeiten',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Trennen der Fahrzeugbatterien 12V/24V',
        'Bei beschädigten HV-Elementen ist das System nach Herstellerangaben zu deaktivieren',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/brand/gas': {
      s: [50, 51],
      gefahren: [
        ['Explosion / BLEVE / Stichflammen', ''],
        ['Bivalentes Fahrzeug', 'zwei Betriebssysteme'],
        ['LPG: Liquid Petroleum Gas', 'ist schwerer als Luft'],
        ['CNG (o.GNC): Compressed Natural Gas', 'ist leichter als Luft'],
        ['Ladegut und Ladesicherung', 'Thermische Belastung'],
        ['Platzen von Pneus, Luftfederbälgen oder Airbags', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kochstelle', '(Gasflaschen / Kühlschrank / Zubehör)'],
        ['Kontrolle des Löschwassers', '(Umweltgefahr)'],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', '']
      ],
      notizen: [LNG, ADBLUE],
      schritte: [
        'Evakuierung der Strasse 100 m\nLöschfahrzeug 50 m',
        'Personen innerhalb von Gebäuden aus gefährdeten Räumen entfernen',
        'Beurteilen der Stichflamme',
        'Keine Stichflamme = zu wenig Temperatur oder Tank leer = Löschangriff mit 2 Leitungen je im 45° Winkel von vorne, Priorität Gastank kühlen',
        'Alternierende Stichflamme = Überdruckventil LPG: Stichflamme NICHT löschen, Löschangriff wie oben beschrieben',
        'Wechsel zu anhaltender Stichflamme = Löschangriff aus Distanz mit Wasserwerfer oder Vollstrahl, Deckung nutzen',
        'Fahrzeug gegen Wegrollen sichern',
        '⚠ Sitz-/Achs- & Fahrgestellabsenkung',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Nach Löschen des Brandes, Kühlen des Gastankes minimum 30 Min.\nKontrolle mit Wärmebildkamera',
        'Trennen der Fahrzeugbatterien 12V/24V',
        'Kontrolle von auslauf. Flüssigkeiten',
        'Kontrolle von Ladegut und Ladesicherung',
        'Erstellen des Übergabeprotokolls'
      ]
    },
    'lkw/brand/h2': {
      s: [52, 53],
      gefahren: [
        ['Explosion / BLEVE / Stichflammen', 'Flamme schlecht sichtbar\nkomprimiertes Gas bis 700 bar'],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['Kombinierten Energien', 'Wasserstoff und HV-Batterie'],
        ['Orange Kabel / Anschlüsse / Bauteile', 'Hoch-Volt'],
        ['Kurzschluss oder Erwärmung der Batterie', 'kann giftige, brennbare und explosive Gase bilden'],
        ['HV-Batterien: Nicht öffnen', '**(Li-ions):** mit Wasser kühlen durch «Fireman Access»'],
        ['Ladegut und Ladesicherung', 'Thermische Belastung'],
        ['Platzen von Pneus, Luftfederbälgen oder Airbags', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kochstelle', '(Gasfl./Kühlschrank/Zubehör)'],
        ['Kontrolle des Löschwassers', '(Umweltgefahr)'],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', ''],
        ['Während und nach dem Brand besteht hohe Stromschlaggefahr!', '']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Evakuierung der Strasse 100 m\nLöschfahrzeug 50 m',
        'Personen innerhalb von Gebäuden aus gefährdeten Räumen entfernen',
        'Fahrzeug gegen Wegrollen sichern',
        '⚠ Sitz-/Achs- & Fahrgestellabsenkung',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Stichflamme mit Wärmebildkamera feststellen',
        'Löschangriff mit 2 Leitungen je im 45° Winkel von vorne, Priorität Gastank kühlen, Stichflamme NICHT löschen',
        'Brennt die HV-Batterie: kühlen, bis zur Zerstörung des Akkus warten\nFeuerlöschen dauert 1 Stunde, TLF & AS versorgen',
        'Die Temperatur der HV-Batterie und H₂-Tank regelmässig überprüfen',
        'Kontrolle von auslauf. Flüssigkeiten',
        'Trennen der Fahrzeugbatterien 12V/24V',
        'Bei beschädigten HV-Elementen ist das System nach Herstellerangaben zu deaktivieren',
        'Kontrolle von Ladegut und Ladungssicherung',
        'Erstellen des Übergabeprotkolls'
      ]
    },
    'lkw/brand/unbekannt': {
      s: [54, 55],
      gefahren: [
        ['Ladegut und Ladesicherung', 'Thermische Belastung'],
        ['Platzen von Pneus, Luftfederbälgen oder Airbags', ''],
        ['Klimagas', 'ist brennbar und giftig'],
        ['Kochstelle', '(Gasflaschen / Kühlschrank / Zubehör)'],
        ['Kontrolle des Löschwassers', '(Umweltgefahr)'],
        ['Kontrolle Schlafstelle, WC und Gepäckraum', ''],
        ['Treibstoff, AdBlue', ''],
        ['Kein Motorengeräusch', 'unklarer Betriebszustand'],
        ['In Räumen muss mit hohen chemischen Werten gerechnet werden!', ''],
        ['Solange Antriebsart unklar:', 'muss mit Stromschlaggefahr gerechnet werden!']
      ],
      notizen: [ADBLUE],
      schritte: [
        'Das Fahrzeug identifizieren, AUTO-Regel anwenden',
        'Wärmebildkamera einsetzen',
        'Fahrzeug gegen Wegrollen sichern',
        '⚠ Sitz-/Achs- & Fahrgestellabsenkung',
        'Zündschlüssel abziehen und\n> 5 Meter entfernen',
        'Fahrer befragen',
        'Fahrzeugausweis, Rettungskarte',
        'Fahrzeug-Nummer (je nach Kanton können über die Polizei Informationen beschafft werden)',
        'Nach Abklärung der aktuellen Antriebsart kann nach dem betreffenden Einsatzbeschrieb in diesem Hilfsmittel vorgegangen werden',
        { h: 'Wenn Betriebsart weiterhin unbekannt:' },
        'Personen aus der Gefahrenzone bringen',
        '2 Leitungen je im 45° Winkel von vorne, **1. Leitung:** HV-Batterie oder Gastank kühlen, **2. Leitung:** Löschangriff',
        'Sobald der Brand gelöscht ist, herausfinden ob ein Gastank oder eine HV-Batterie eingebaut ist',
        'Hören, sehen, riechen, messen, lüften',
        'Nach Abklärung der aktuellen Antriebsart kann nach dem betreffenden Einsatzbeschrieb in diesem Hilfsmittel vorgegangen werden'
      ]
    }
  }
};
})();
