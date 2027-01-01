/* Muster-Einsatzpläne (26 Stück, frei erfunden, klar als MUSTER beschriftet) für Rheineck, Thal und Lutzenberg.
   - App «Einsatzpläne»: Knopf «Musterpläne» speichert sie in der Datenbank (nur Konten).
   - Demo-Modus: werden automatisch in die Demo-Daten geschrieben.
   Die PDF werden hier mit jsPDF erzeugt, jedes mit 3 Seiten (Bastian 2027-01-01: zum Testen des Blätterns/Wischens):
   - «Einsatzplan» (A4 quer): Objektdaten + Skizze, Löschwasser/Zufahrt, Kontakte/Hinweise
   - «Detailpläne» (A4 quer, alle Pläne ohne «formate»): Erdgeschoss, Obergeschoss, Untergeschoss/Dach
   - Pläne mit «formate»: statt Detailpläne 16 einzelne Testblatt-PDF (A4/A3 hoch/quer), je 3 Seiten. */
(function () {
'use strict';
const base = new URL('./', document.currentScript ? document.currentScript.src : location.href).href;
const L = [
  { id: 'muster-mfh-rheineck', name: 'MUSTER Mehrfamilienhaus Hauptstrasse 12', typ: 'Wohnen', adr: 'Hauptstrasse 12, 9424 Rheineck', lat: 47.46695, lng: 9.59135, radius: 60, geo: 'punkt',
    tags: ['Schlüsselhülse', 'Tiefgarage', 'Photovoltaik', 'Personen nachts'], bem: '12 Wohnungen, Treppenhaus Mitte, Photovoltaik auf dem Dach (DC-Leitungen Ostseite). Hauptschalter im Keller links.',
    zufahrt: 'Zufahrt über Hauptstrasse, Aufstellfläche ADL vor dem Haus', wasser: 'Hydrant H-112 vor Hauptstrasse 10', kontakt: 'Hauswart (Muster) 071 000 00 01' },
  // Echte Adresse, Inhalt frei erfunden. Geozone = Grundstück Nr. 1272 Thal (amtliche Vermessung, geo.admin.ch, vereinfacht auf ~0.5 m).
  { id: 'muster-wiesental-thal', formate: true, name: 'MUSTER Wiesentalstrasse 10 Thal (Grundstück)', typ: 'Anderes', adr: 'Wiesentalstrasse 10, 9425 Thal', lat: 47.478515, lng: 9.576502, radius: 0, geo: 'flaeche',
    line: [[47.478492, 9.575718], [47.478699, 9.575887], [47.478763, 9.575797], [47.478765, 9.576218], [47.478732, 9.576245], [47.478705, 9.576294], [47.478416, 9.577339], [47.478415, 9.577308], [47.478403, 9.57729], [47.477999, 9.577062], [47.478276, 9.576364]],
    tags: [], bem: 'Testplan: Geozone = Grundstück Nr. 1272 (amtliche Vermessung). Alle übrigen Angaben frei erfunden.',
    zufahrt: 'Wiesentalstrasse (Muster)', wasser: 'Muster - keine Angabe', kontakt: 'Muster - keine Angabe' },
  { id: 'muster-altersheim-thal', formate: true, name: 'MUSTER Alters- und Pflegeheim Thal', typ: 'Heim / Spital', adr: 'Dorfstrasse 30, 9425 Thal', lat: 47.4669, lng: 9.5675, radius: 100, geo: 'punkt',
    tags: ['BMA', 'Schlüsselhülse', 'Photovoltaik', 'Aufzug', 'Personen nachts', 'RWA'], bem: '45 Bewohner, nachts 3 Pflegende. Brandabschnitte pro Stockwerk, horizontale Evakuierung.',
    zufahrt: 'Feuerwehrzufahrt Nordseite, BMA-Tableau beim Haupteingang', wasser: 'Hydranten H-301 und H-302', kontakt: 'Heimleitung (Muster) 071 000 00 02' },
  { id: 'muster-lager-buriet', name: 'MUSTER Gewerbe- und Lagerhalle Buriet', typ: 'Gewerbe / Industrie', adr: 'Buriet, 9425 Thal', lat: 47.4730, lng: 9.5605, radius: 150, geo: 'punkt',
    tags: ['BMA', 'Sprinkler', 'Gefahrstoffe', 'RWA'], bem: 'Lager mit Farben und Lösungsmitteln (Raum 3). Sprinklerzentrale Westseite.',
    zufahrt: 'Tor 1 (Süd), Umfahrung möglich', wasser: 'Löschwasserbecken 300 m³ Westseite', kontakt: 'Betrieb (Muster) 071 000 00 03' },
  { id: 'muster-schule-lutzenberg', name: 'MUSTER Schulhaus Haufen', typ: 'Schule', adr: 'Haufen, 9426 Lutzenberg', lat: 47.4620, lng: 9.5790, radius: 120, geo: 'punkt',
    tags: ['BMA', 'Schlüsseldepot', 'Aufzug'], bem: 'Tagsüber bis 180 Personen. Sammelplatz Pausenplatz Süd.',
    zufahrt: 'Zufahrt über Schulstrasse, Wendeplatz', wasser: 'Hydrant H-410 beim Parkplatz', kontakt: 'Hauswart (Muster) 071 000 00 04' },
  { id: 'muster-tg-staad', name: 'MUSTER Tiefgarage Hafenstrasse', typ: 'Tiefgarage', adr: 'Hafenstrasse 8, 9422 Staad', lat: 47.4795, lng: 9.5462, radius: 80, geo: 'punkt',
    tags: ['RWA', 'Gas', 'Photovoltaik'], bem: '2 Untergeschosse, 80 Plätze, Ladestationen für E-Autos im UG -1. Pumpensumpf bei Einfahrt.',
    zufahrt: 'Einfahrt Hafenstrasse, Durchfahrtshöhe 2.10 m', wasser: 'Hydrant H-505', kontakt: 'Verwaltung (Muster) 071 000 00 05' },
  { id: 'muster-bahn-rheineck-staad', name: 'MUSTER Bahnstrecke Rheineck–Staad', typ: 'Bahn', adr: 'Bahnlinie, 9424 Rheineck', lat: 47.4740, lng: 9.5730, radius: 60, geo: 'linie',
    line: [[47.4685, 9.5945], [47.4720, 9.5800], [47.4760, 9.5650], [47.4795, 9.5480]],
    tags: ['Hydrant'], bem: 'Fahrleitung 15 kV: vor dem Einsatz Erdung durch die Bahn verlangen. Zugang über Bahnübergänge.',
    zufahrt: 'Zugänge bei den Bahnübergängen Rheineck und Staad', wasser: 'Hydranten entlang Hauptstrasse', kontakt: 'Bahn-Notfallnummer (Muster) 0800 000 000' },
  /* ---- 20 weitere (PR 2026-12-22): Rheineck, Thal (Staad, Buriet, Altenrhein), Lutzenberg und A1 St. Gallen – St. Margrethen ---- */
  { id: 'muster-restaurant-staad', name: 'MUSTER Restaurant am See Staad', typ: 'Halle / Versammlung', adr: 'Seestrasse, 9422 Staad', lat: 47.4806, lng: 9.5452, radius: 70, geo: 'punkt',
    tags: ['Gas', 'Personen nachts'], bem: 'Bis 120 Gäste, Terrasse seeseitig. Gastank 2 t hinter der Küche (Ostseite). Fettabscheider im Keller.',
    zufahrt: 'Zufahrt Seestrasse, Aufstellfläche Parkplatz Süd', wasser: 'Hydrant beim Parkplatz (Muster), Saugstelle See', kontakt: 'Wirt (Muster) 071 000 00 11' },
  { id: 'muster-hafen-altenrhein', name: 'MUSTER Bootshafen Altenrhein', typ: 'Gewässer', adr: 'Hafen, 9423 Altenrhein', lat: 47.4888, lng: 9.5585, radius: 150, geo: 'punkt',
    tags: ['Gefahrstoffe', 'Hydrant'], bem: 'Rund 200 Liegeplätze, Tankstelle für Boote am Steg 1 (Benzin/Diesel). Ölwehrmaterial im Container beim Hafenmeister.',
    zufahrt: 'Zufahrt über Hafenstrasse, Slipanlage für Feuerwehrboot', wasser: 'Saugstelle Hafenbecken', kontakt: 'Hafenmeister (Muster) 071 000 00 12' },
  { id: 'muster-flugfeld-altenrhein', name: 'MUSTER Flugfeld Altenrhein', typ: 'Anderes', adr: 'Flugplatz, 9423 Altenrhein', lat: 47.4852, lng: 9.5612, radius: 400, geo: 'punkt',
    tags: ['BMA', 'Gefahrstoffe'], bem: 'Ereignisse auf dem Flugfeld: Flugplatzfeuerwehr führt bis zur Übergabe. Sammelpunkt beim Tor Ost. Kerosin-Tanklager Nordseite.',
    zufahrt: 'Nur über Tor Ost mit Begleitung', wasser: 'Löschwasserbecken (Muster) beim Hangar', kontakt: 'Flugplatz-Einsatzleitung (Muster) 071 000 00 13' },
  { id: 'muster-chemie-thal', name: 'MUSTER Kunststoff- und Chemiebetrieb Thal', typ: 'Gewerbe / Industrie', adr: 'Gewerbestrasse, 9425 Thal', lat: 47.4712, lng: 9.5688, radius: 160, geo: 'punkt',
    tags: ['BMA', 'Sprinkler', 'Gefahrstoffe', 'RWA'], bem: 'Säuren und Laugen im Lager B (Auffangwanne). Löschwasser-Rückhaltung: Schieber beim Tor schliessen. Chemiewehr frühzeitig aufbieten.',
    zufahrt: 'Tor Nord, Aufstellfläche ADL Westseite', wasser: 'Hydranten (Muster) Nord und West', kontakt: 'Pikett Betrieb (Muster) 071 000 00 14' },
  { id: 'muster-turnhalle-thal', name: 'MUSTER Turn- und Mehrzweckhalle Thal', typ: 'Halle / Versammlung', adr: 'Schulstrasse, 9425 Thal', lat: 47.4655, lng: 9.5642, radius: 90, geo: 'punkt',
    tags: ['BMA', 'Schlüsseldepot', 'RWA'], bem: 'Bei Anlässen bis 600 Personen. 4 Notausgänge, Bühne mit Vorhang. Notstrom für Fluchtwege.',
    zufahrt: 'Zufahrt über Schulstrasse, Pausenplatz befahrbar', wasser: 'Hydrant (Muster) beim Haupteingang', kontakt: 'Hauswart (Muster) 071 000 00 15' },
  { id: 'muster-einkauf-thal', name: 'MUSTER Einkaufsmarkt Thal', typ: 'Gewerbe / Industrie', adr: 'Hauptstrasse, 9425 Thal', lat: 47.4683, lng: 9.5612, radius: 80, geo: 'punkt',
    tags: ['BMA', 'Sprinkler', 'Photovoltaik', 'Tiefgarage'], bem: 'Verkaufsfläche 1500 m², Kühlanlage mit Ammoniak im Technikraum (Dach). Photovoltaik auf dem ganzen Dach.',
    zufahrt: 'Anlieferung Rückseite, Kundenparkplatz vorne', wasser: 'Hydrant (Muster) Einfahrt Parkplatz', kontakt: 'Filialleitung (Muster) 071 000 00 16' },
  { id: 'muster-kirche-rheineck', name: 'MUSTER Kirche Rheineck', typ: 'Halle / Versammlung', adr: 'Kirchplatz, 9424 Rheineck', lat: 47.4669, lng: 9.5890, radius: 60, geo: 'punkt',
    tags: ['Schlüsseldepot'], bem: 'Holzdachstuhl, Turm nur über enge Treppe. Kulturgüter: Orgel und Altarbilder (Schutzhüllen in der Sakristei).',
    zufahrt: 'Enge Zufahrt Altstadt, ADL nur ab Kirchplatz', wasser: 'Hydrant (Muster) Kirchplatz', kontakt: 'Sigrist (Muster) 071 000 00 17' },
  { id: 'muster-altstadt-rheineck', name: 'MUSTER Altstadt Rheineck (Sektor)', typ: 'Wohnen', adr: 'Altstadt, 9424 Rheineck', lat: 47.4668, lng: 9.5915, radius: 20, geo: 'flaeche',
    line: [[47.4678, 9.5888], [47.4682, 9.5935], [47.4661, 9.5946], [47.4655, 9.5897]],
    tags: ['Personen nachts', 'Hydrant'], bem: 'Dichte Bebauung mit Brandmauern nur teilweise, Laubengänge. Früh Riegelstellungen zu den Nachbarhäusern aufbauen.',
    zufahrt: 'Hauptstrasse, Gassen für TLF teils zu schmal', wasser: 'Hydranten (Muster) Hauptstrasse', kontakt: 'Gemeinde (Muster) 071 000 00 18' },
  { id: 'muster-alter-rhein', name: 'MUSTER Wasserrettung Alter Rhein', typ: 'Gewässer', adr: 'Alter Rhein, Rheineck – Altenrhein', lat: 47.4780, lng: 9.5840, radius: 80, geo: 'linie',
    line: [[47.4672, 9.5968], [47.4712, 9.5925], [47.4755, 9.5875], [47.4800, 9.5815], [47.4845, 9.5745], [47.4885, 9.5680]],
    tags: ['Hydrant'], bem: 'Zugänge zum Ufer bei den Brücken und beim Zollamt. Grenzgewässer: Absprache mit Feuerwehr auf der österreichischen Seite.',
    zufahrt: 'Uferweg Rheineck, Einwasserungsstelle beim Hafen Altenrhein', wasser: 'Saugstellen Alter Rhein', kontakt: 'Seerettungsdienst (Muster) 071 000 00 19' },
  { id: 'muster-bauernhof-lutzenberg', name: 'MUSTER Bauernhof mit Heulager Lutzenberg', typ: 'Landwirtschaft', adr: 'Brenden, 9426 Lutzenberg', lat: 47.4588, lng: 9.5848, radius: 120, geo: 'punkt',
    tags: ['Photovoltaik', 'Gefahrstoffe'], bem: 'Stall mit 40 Kühen, Heustock 200 m³ (Temperatur messen lassen). Dieseltank 1000 l in der Remise. Tiere ins Freigehege Süd.',
    zufahrt: 'Steile Zufahrt, nicht für ADL. Wendeplatz beim Hof', wasser: 'Löschteich (Muster) 80 m³, Hydrant an der Strasse', kontakt: 'Landwirt (Muster) 071 000 00 20' },
  { id: 'muster-hotel-wienacht', name: 'MUSTER Hotel Wienacht', typ: 'Hotel', adr: 'Wienacht, 9405 Wienacht-Tobel', lat: 47.4628, lng: 9.5462, radius: 80, geo: 'punkt',
    tags: ['BMA', 'Schlüsseldepot', 'Aufzug', 'Personen nachts'], bem: '35 Zimmer auf 4 Geschossen, Gäste ortsunkundig. Gästeliste an der Rezeption. Holzbau-Anbau Westseite.',
    zufahrt: 'Zufahrt Hauptstrasse, Aufstellfläche ADL Parkplatz', wasser: 'Hydrant (Muster) Strasse vor dem Hotel', kontakt: 'Rezeption (Muster) 071 000 00 21' },
  /* Autobahn A1 (Lage nach dem Verlauf der A1, Kilometer gerundet) */
  { id: 'muster-a1-anschluss-rheineck', name: 'MUSTER A1 Anschluss Rheineck', typ: 'Autobahn / Strasse', adr: 'A1 Anschluss Rheineck (85), ca. km 399', lat: 47.4793, lng: 9.5710, radius: 250, geo: 'punkt',
    tags: [], bem: 'Ein- und Ausfahrten beider Richtungen. Absperrung Rampe durch Polizei. Bei Unfall in den Rampen: Zufahrt entgegen Fahrtrichtung nur nach Freigabe.',
    zufahrt: 'Über Hauptstrasse Rheineck auf die Rampen', wasser: 'Hydranten (Muster) Hauptstrasse beim Kreisel', kontakt: 'Kantonspolizei / Strassenunterhalt (Muster) 071 000 00 31' },
  { id: 'muster-a1-meggenhus-rheineck', name: 'MUSTER A1 Meggenhus – Rheineck (beide Richtungen)', typ: 'Autobahn / Strasse', adr: 'A1 km 389–399, Ri St. Margrethen und Ri St. Gallen', lat: 47.4747, lng: 9.5300, radius: 60, geo: 'linie',
    line: [[47.46892,9.444],[47.47008,9.448],[47.46996,9.452],[47.46877,9.456],[47.46674,9.46],[47.46594,9.464],[47.46589,9.468],[47.46646,9.472],[47.46664,9.476],[47.46627,9.48],[47.46529,9.484],[47.46507,9.488],[47.46565,9.492],[47.46728,9.496],[47.46821,9.5],[47.46932,9.504],[47.47023,9.508],[47.47104,9.512],[47.47236,9.516],[47.47368,9.52],[47.4745,9.524],[47.47498,9.528],[47.47556,9.532],[47.47574,9.536],[47.47514,9.54],[47.47444,9.544],[47.47443,9.548],[47.47502,9.552],[47.4766,9.556],[47.47709,9.56],[47.47745,9.564],[47.47814,9.568],[47.47926,9.571]],
    tags: [], bem: 'Abschnitt mit Pannenstreifen. Nächste Mittelstreifen-Überfahrten (Muster) bei Thal und Buchen. Eigensicherung: Fahrzeuge schräg vor die Unfallstelle.',
    zufahrt: 'Ri St. Margrethen ab Anschluss Rorschach, Ri St. Gallen ab Anschluss Rheineck', wasser: 'Kein Hydrant auf der Autobahn: TLF-Wasser, Pendelverkehr', kontakt: 'Kantonspolizei Verkehr (Muster) 071 000 00 32' },
  { id: 'muster-a1-rheineck-stmargrethen', name: 'MUSTER A1 Rheineck – St. Margrethen (beide Richtungen)', typ: 'Autobahn / Strasse', adr: 'A1 km 399–407, Ri St. Margrethen und Ri St. Gallen', lat: 47.4625, lng: 9.5960, radius: 60, geo: 'linie',
    line: [[47.47926,9.571],[47.48039,9.576],[47.48003,9.58],[47.4783,9.584],[47.47069,9.588],[47.46627,9.592],[47.46248,9.596],[47.46132,9.6],[47.46113,9.604],[47.46113,9.608],[47.46072,9.612],[47.45969,9.616],[47.45769,9.62],[47.45665,9.624],[47.45628,9.628],[47.45581,9.64],[47.45552,9.644],[47.45469,9.648],[47.4530,9.6515]],
    tags: [], bem: 'Abschnitt bis Grenze. Ab km 405 Absprache mit Feuerwehr St. Margrethen (Muster). Lärmschutzwände: Zugang nur über Notausgänge.',
    zufahrt: 'Ri St. Margrethen ab Anschluss Rheineck, Ri St. Gallen ab Anschluss St. Margrethen', wasser: 'TLF-Wasser, Hydranten (Muster) an den Notausgängen', kontakt: 'Kantonspolizei Verkehr (Muster) 071 000 00 33' },
  { id: 'muster-a1-bruecke-rheineck', name: 'MUSTER A1 Brücke Rheineck', typ: 'Autobahn / Strasse', adr: 'A1 Brücke Rheineck, ca. km 400', lat: 47.4790, lng: 9.5831, radius: 120, geo: 'punkt',
    tags: [], bem: 'Brücke ohne Zugang von unten für Fahrzeuge. Auslaufende Stoffe können in den Bach / Alter Rhein gelangen: Ölsperre bereitstellen.',
    zufahrt: 'Nur von der Autobahn her, Ri St. Margrethen', wasser: 'TLF-Wasser', kontakt: 'Kantonspolizei Verkehr (Muster) 071 000 00 34' },
  { id: 'muster-a1-meggenhus', name: 'MUSTER A1 Verzweigung Meggenhus', typ: 'Autobahn / Strasse', adr: 'A1 Verzweigung Meggenhus (84), ca. km 389', lat: 47.4695, lng: 9.4455, radius: 300, geo: 'punkt',
    tags: [], bem: 'Verzweigung mit Zubringer Rorschach (A1.1). Mehrere Ebenen: genaue Fahrbahn und Richtung beim Alarm nachfragen.',
    zufahrt: 'Über Anschluss Rorschach oder St. Gallen-Neudorf', wasser: 'TLF-Wasser, Hydranten (Muster) Meggenhus', kontakt: 'Kantonspolizei Verkehr (Muster) 071 000 00 35' },
  { id: 'muster-a1-neudorf-meggenhus', name: 'MUSTER A1 St. Gallen-Neudorf – Meggenhus', typ: 'Autobahn / Strasse', adr: 'A1 km 385–389, Ri St. Margrethen und Ri St. Gallen', lat: 47.4541, lng: 9.4280, radius: 60, geo: 'linie',
    line: [[47.44040,9.4142],[47.44119,9.416],[47.44722,9.42],[47.45082,9.424],[47.45408,9.428],[47.45687,9.432],[47.46037,9.436],[47.46613,9.44],[47.46892,9.444]],
    tags: [], bem: 'Steigung Richtung St. Gallen. Brücken über die Steinach (Muster). Zufahrt vom Gebiet der Feuerwehr Rheineck-Thal-Lutzenberg nur über Meggenhus.',
    zufahrt: 'Ri St. Gallen ab Verzweigung Meggenhus, Ri St. Margrethen ab Anschluss Neudorf', wasser: 'TLF-Wasser', kontakt: 'Kantonspolizei Verkehr (Muster) 071 000 00 36' },
  { id: 'muster-a1-stephanshorntunnel', name: 'MUSTER A1 Stephanshorntunnel', typ: 'Autobahn / Strasse', adr: 'A1 Stephanshorntunnel St. Gallen, ca. km 384', lat: 47.4364, lng: 9.4000, radius: 60, geo: 'linie',
    line: [[47.4337, 9.3912], [47.4352, 9.3960], [47.4359, 9.3980], [47.4375, 9.4030], [47.4390, 9.4089]],
    tags: ['RWA'], bem: 'Tunnel mit Lüftung und Notausgängen (Muster). Tunnelleitzentrale schliesst Röhre. Einsatz nur mit Atemschutz, Wind beachten.',
    zufahrt: 'Portale West (St. Fiden) und Ost (Neudorf)', wasser: 'Tunnel-Hydranten (Muster) alle 150 m', kontakt: 'Tunnelleitzentrale (Muster) 071 000 00 37', trig: 'Stephanshorntunnel' },
  { id: 'muster-a1-rosenbergtunnel', name: 'MUSTER A1 Rosenbergtunnel', typ: 'Autobahn / Strasse', adr: 'A1 Rosenbergtunnel St. Gallen, ca. km 382', lat: 47.4322, lng: 9.3770, radius: 60, geo: 'linie',
    line: [[47.4308, 9.3665], [47.4312, 9.3720], [47.4308, 9.3760], [47.4319, 9.3800], [47.4326, 9.3840], [47.4333, 9.3874]],
    tags: ['RWA'], bem: 'Zwei Röhren unter der Stadt St. Gallen. Erstes Aufgebot durch Berufsfeuerwehr (Muster), wir als Verstärkung.',
    zufahrt: 'Portale Kreuzbleiche (West) und St. Fiden (Ost)', wasser: 'Tunnel-Hydranten (Muster)', kontakt: 'Tunnelleitzentrale (Muster) 071 000 00 38', trig: 'Rosenbergtunnel' },
  { id: 'muster-a1-anschluss-stmargrethen', name: 'MUSTER A1 Anschluss St. Margrethen', typ: 'Autobahn / Strasse', adr: 'A1 Anschluss St. Margrethen (86), ca. km 407', lat: 47.4530, lng: 9.6515, radius: 250, geo: 'punkt',
    tags: [], bem: 'Ende der A1, Übergang zur A13 und zur Grenze Österreich. Viel Lastwagenverkehr (Zoll): auf Gefahrgut-Tafeln achten.',
    zufahrt: 'Über Anschluss St. Margrethen', wasser: 'Hydranten (Muster) beim Zollhof', kontakt: 'Kantonspolizei Verkehr (Muster) 071 000 00 39' }
];
const STAND = '11.2026', PRUEF = '11.2028';

let jsp = null;
const loadJsPdf = () => jsp || (jsp = new Promise((ok, no) => {
  if (window.jspdf) return ok(window.jspdf);
  const s = document.createElement('script'); s.src = new URL('../journal/vendor/jspdf.umd.min.js', base).href;
  s.onload = () => window.jspdf ? ok(window.jspdf) : no(new Error('jsPDF fehlt')); s.onerror = () => no(new Error('jsPDF nicht geladen')); document.head.appendChild(s);
}));
const clean = s => String(s || '').replace(/[–—]/g, '-').replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
/* Name passt neben das gelbe MUSTER-Schild (Bastian 2026-12-22: bei Hochformat verdeckt): Schrift kleiner, sonst kürzen */
function nameFit(d, s, maxW) {
  s = clean(s); d.setFont('helvetica', 'bold');
  for (let z = 18; z >= 11; z--) { d.setFontSize(z); if (d.getTextWidth(s) <= maxW) return [s, z]; }
  while (s.length > 4 && d.getTextWidth(s + '...') > maxW) s = s.slice(0, -1);
  return [s.trimEnd() + '...', 11];
}
/* Testblätter (Bastian 2026-12-22): je 4 einzelne PDF A4 hoch, A4 quer, A3 hoch, A3 quer – Format, Nummer, Raster, kleine Schrift zum Zoom-Test */
const FORMATE = [['a4', 'portrait', 'A4 hoch'], ['a4', 'landscape', 'A4 quer'], ['a3', 'portrait', 'A3 hoch'], ['a3', 'landscape', 'A3 quer']];
const blaetter = () => FORMATE.flatMap(([fmt, ori, lab]) => [1, 2, 3, 4].map(k => ({ fmt, ori, lab, k, titel: lab + ' ' + k })));
async function blattB64(o, b) {
  const { jsPDF } = await loadJsPdf();
  const d = new jsPDF({ unit: 'pt', format: b.fmt, orientation: b.ori }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  const T = (x, y, s, size, bold, col) => { d.setFont('helvetica', bold ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(col || '#16181a'); d.text(clean(s), x, y, { baseline: 'top' }); };
  for (let p = 1; p <= 3; p++) { if (p > 1) d.addPage(b.fmt, b.ori);
  d.setFillColor('#c8102e'); d.rect(0, 0, W, 56, 'F');
  T(28, 14, 'Einsatzplan · Testblatt', 13, 0, '#ffffff'); (f => T(28, 30, f[0], f[1], 1, '#ffffff'))(nameFit(d, o.name, W - 28 - 200));
  d.setFillColor('#f2b705'); d.rect(W - 190, 12, 162, 32, 'F'); T(W - 178, 20, 'MUSTER - frei erfunden', 12, 1);
  d.setDrawColor('#d8d4ce'); d.setLineWidth(.5);            // Raster alle 50 pt
  for (let x = 28; x <= W - 28; x += 50) d.line(x, 76, x, H - 46);
  for (let y = 76; y <= H - 46; y += 50) d.line(28, y, W - 28, y);
  d.setDrawColor('#16181a'); d.setLineWidth(2); d.rect(28, 76, W - 56, H - 122);
  const big = Math.round((W - 96) / 13); T(48, 96, b.lab + ' · Blatt ' + b.k + ' von 4', big, 1);
  T(48, 140 + big, 'Seite ' + p + ' von 3', Math.round(big * .8), 1, '#c8102e');
  T(48, 110 + big, (b.fmt === 'a4' ? '210 × 297 mm' : '297 × 420 mm') + (b.ori === 'portrait' ? ', hoch' : ', quer') + ' · eigenes PDF', 16, 0, '#5b6166');
  const y0 = H - 46 - 4 * 22;                               // kleine Schrift: zoomen, bis sie lesbar ist
  [12, 9, 7, 5].forEach((sz, i) => T(48, y0 + i * 22, sz + ' pt: Hydrant H-301 vor Haupteingang, Schlüsseldepot links der Tür', sz));
  T(28, H - 30, 'Feuerwehr Rheineck-Thal-Lutzenberg · Musterplan für Test und Demo - kein echtes Objekt · Seite ' + p + ' von 3', 9, 0, '#5b6166'); }
  return d.output('datauristring').split(',')[1];
}
/* Folgeseiten (A4 quer) mit Titel, grosser Seitenzahl und einfacher Skizze – damit man beim Blättern sieht, wo man ist */
function seite(d, o, pdfTitel, p, titel, zeilen, skizze) {
  d.addPage('a4', 'landscape'); const W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  const T = (x, y, s, size, b, col) => { d.setFont('helvetica', b ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(col || '#16181a'); d.text(clean(s), x, y, { baseline: 'top' }); };
  d.setFillColor('#c8102e'); d.rect(0, 0, W, 56, 'F');
  T(28, 14, pdfTitel, 13, 0, '#ffffff'); (f => T(28, 30, f[0], f[1], 1, '#ffffff'))(nameFit(d, o.name, W - 28 - 200));
  d.setFillColor('#f2b705'); d.rect(W - 190, 12, 162, 32, 'F'); T(W - 178, 20, 'MUSTER - frei erfunden', 12, 1);
  T(28, 76, titel, 22, 1); T(28, 106, 'Seite ' + p + ' von 3', 16, 1, '#c8102e');
  let y = 140; zeilen.forEach(([k, v]) => { T(28, y, k, 10, 1, '#5b6166'); const l = d.splitTextToSize(clean(v || '-'), 300); d.setFont('helvetica', 'normal'); d.setFontSize(11); d.setTextColor('#16181a'); d.text(l, 130, y, { baseline: 'top' }); y += Math.max(18, l.length * 14 + 6); });
  const X = 470, Y = 76, SW = W - X - 28, SH = H - Y - 60;
  d.setDrawColor('#16181a'); d.setLineWidth(1); d.rect(X, Y, SW, SH); T(X + 8, Y + 6, titel + ' (Muster)', 10, 1, '#5b6166');
  skizze(d, X, Y, SW, SH, T);
  d.setFillColor('#c8102e'); d.triangle(X + SW - 30, Y + 20, X + SW - 38, Y + 40, X + SW - 22, Y + 40, 'F'); T(X + SW - 34, Y + 42, 'N', 10, 1);
  T(28, H - 30, 'Feuerwehr Rheineck-Thal-Lutzenberg · Musterplan für Test und Demo - kein echtes Objekt · Seite ' + p + ' von 3', 9, 0, '#5b6166');
}
const raeume = (namen) => (d, X, Y, SW, SH, T) => {   // Grundriss: Räume als Rechtecke, Treppenhaus schraffiert
  const x0 = X + 30, y0 = Y + 70, w = SW - 60, h = SH - 110, n = namen.length, rw = w / Math.ceil(n / 2);
  d.setLineWidth(2); d.setDrawColor('#16181a'); d.setFillColor('#f4efe6'); d.rect(x0, y0, w, h, 'FD'); d.setLineWidth(1);
  namen.forEach((nm, i) => { const cx = x0 + (i % Math.ceil(n / 2)) * rw, cy = y0 + (i < Math.ceil(n / 2) ? 0 : h / 2);
    if (/Treppe/.test(nm)) { d.setFillColor('#d9d4cc'); d.rect(cx, cy, rw, h / 2, 'F'); }
    d.rect(cx, cy, rw, h / 2); T(cx + 6, cy + 6, nm, 9, 1); });
};
async function pdfB64(o) {
  const { jsPDF } = await loadJsPdf();
  const d = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight();
  const T = (x, y, s, size, b, col) => { d.setFont('helvetica', b ? 'bold' : 'normal'); d.setFontSize(size); d.setTextColor(col || '#16181a'); d.text(clean(s), x, y, { baseline: 'top' }); };
  d.setFillColor('#c8102e'); d.rect(0, 0, W, 56, 'F');
  T(28, 14, 'Einsatzplan', 13, 0, '#ffffff'); (f => T(28, 30, f[0], f[1], 1, '#ffffff'))(nameFit(d, o.name, W - 28 - 200));
  d.setFillColor('#f2b705'); d.rect(W - 190, 12, 162, 32, 'F'); T(W - 178, 20, 'MUSTER - frei erfunden', 12, 1);
  let y = 76;
  const row = (k, v) => { T(28, y, k, 10, 1, '#5b6166'); const lines = d.splitTextToSize(clean(v || '-'), 300); d.setFont('helvetica', 'normal'); d.setFontSize(11); d.setTextColor('#16181a'); d.text(lines, 130, y, { baseline: 'top' }); y += Math.max(18, lines.length * 14 + 6); };
  row('Adresse', o.adr); row('Objekttyp', o.typ); row('Merkmale', o.tags.join(', ')); row('Zufahrt', o.zufahrt); row('Löschwasser', o.wasser); row('Kontakt', o.kontakt); row('Hinweise', o.bem); row('Stand', STAND + ' · Überprüfung ' + PRUEF);
  // Skizze
  const X = 470, Y = 76, SW = W - X - 28, SH = H - Y - 60;
  d.setDrawColor('#16181a'); d.setLineWidth(1); d.rect(X, Y, SW, SH);
  T(X + 8, Y + 6, 'Situationsskizze (Muster)', 10, 1, '#5b6166');
  d.setFillColor('#d9d4cc'); d.rect(X + 20, Y + SH - 70, SW - 40, 34, 'F'); T(X + 30, Y + SH - 60, o.zufahrt.split(',')[0], 9);
  if (o.geo === 'linie') { // Strecke: Band mit Fahrtrichtungen statt Gebäude
    d.setFillColor('#9aa1a7'); d.rect(X + 20, Y + 70, SW - 40, 46, 'F'); d.setDrawColor('#ffffff'); d.setLineDashPattern([10, 8], 0); d.line(X + 24, Y + 93, X + SW - 24, Y + 93); d.setLineDashPattern([], 0); d.setDrawColor('#16181a');
    T(X + 28, Y + 74, '<- ' + (/A1/.test(o.name) ? 'Ri St. Gallen' : 'Richtung 1'), 9, 1, '#ffffff'); T(X + SW - 150, Y + 100, (/A1/.test(o.name) ? 'Ri St. Margrethen' : 'Richtung 2') + ' ->', 9, 1, '#ffffff');
    T(X + 28, Y + 130, o.name.replace(/^MUSTER\s+/, ''), 11, 1);
  } else { d.setFillColor('#e9e2d4'); d.setLineWidth(2); d.rect(X + SW * .25, Y + 50, SW * .5, SH * .45, 'FD'); T(X + SW * .25 + 8, Y + 58, o.typ, 11, 1); }
  if (o.geo !== 'linie') { d.setFillColor('#1557c0'); d.circle(X + 40, Y + SH - 90, 7, 'F'); T(X + 52, Y + SH - 96, 'Hydrant', 9); }
  if (o.tags.includes('Schlüsseldepot')) { d.setFillColor('#f2b705'); d.rect(X + SW * .25 - 10, Y + 50 + SH * .45 - 20, 14, 14, 'F'); T(X + SW * .25 + 8, Y + 50 + SH * .45 - 18, 'SD', 9, 1); }
  if (o.tags.includes('BMA')) { d.setFillColor('#c8102e'); d.rect(X + SW * .75 - 18, Y + 50 + SH * .45 - 20, 14, 14, 'F'); T(X + SW * .75 - 46, Y + 50 + SH * .45 - 18, 'BMA', 9, 1); }
  d.setFillColor('#c8102e'); d.triangle(X + SW - 30, Y + 20, X + SW - 38, Y + 40, X + SW - 22, Y + 40, 'F'); T(X + SW - 34, Y + 42, 'N', 10, 1);
  T(28, H - 30, 'Feuerwehr Rheineck-Thal-Lutzenberg · Musterplan für Test und Demo - kein echtes Objekt · Seite 1 von 3', 9, 0, '#5b6166');
  T(28, H - 64, 'Seite 1 von 3', 16, 1, '#c8102e');
  const strecke = o.geo === 'linie';
  seite(d, o, 'Einsatzplan', 2, 'Löschwasser und Zufahrt', [['Löschwasser', o.wasser], ['Zufahrt', o.zufahrt], ['Aufstellfläche', strecke ? 'Pannenstreifen, Fahrtrichtung beachten' : 'Vor dem Haupteingang (Muster)']],
    (d, X, Y, SW, SH, T) => { d.setFillColor('#d9d4cc'); d.rect(X + 20, Y + SH - 70, SW - 40, 34, 'F'); T(X + 30, Y + SH - 60, String(o.zufahrt || '').split(',')[0], 9);
      d.setFillColor('#e9e2d4'); d.setLineWidth(2); d.rect(X + SW * .3, Y + 60, SW * .4, SH * .4, 'FD'); d.setLineWidth(1);
      [[.15, .3], [.85, .5], [.5, .85]].forEach(([fx, fy], i) => { d.setFillColor('#1557c0'); d.circle(X + SW * fx, Y + SH * fy, 7, 'F'); T(X + SW * fx + 10, Y + SH * fy - 6, 'H-' + (301 + i), 9, 1); }); });
  seite(d, o, 'Einsatzplan', 3, 'Kontakte und Hinweise', [['Kontakt', o.kontakt], ['Hinweise', o.bem], ['Merkmale', o.tags.join(', ') || '-'], ['Stand', STAND + ' · Überprüfung ' + PRUEF]],
    (d, X, Y, SW, SH, T) => { ['Sammelplatz', 'Schlüsseldepot', 'Hauptschalter Strom', 'Gashahn'].forEach((k, i) => { d.setFillColor(['#2e7d32', '#f2b705', '#c8102e', '#e07b00'][i]); d.rect(X + 30, Y + 50 + i * 40, 18, 18, 'F'); T(X + 58, Y + 52 + i * 40, k + ' (Muster)', 11); }); });
  return d.output('datauristring').split(',')[1];
}
/* Zweites PDF «Detailpläne» (3 Seiten): Grundrisse, damit Objekte mit mehreren PDF zum Testen da sind */
async function detailB64(o) {
  const { jsPDF } = await loadJsPdf();
  const d = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  seite(d, o, 'Detailpläne', 1, 'Erdgeschoss', [['Eingang', 'Haupteingang Strassenseite (Muster)'], ['Treppenhaus', 'Mitte, durchgehend bis Dach']], raeume(['Eingang', 'Treppenhaus', 'Technik', 'Raum 1', 'Raum 2', 'Raum 3']));
  seite(d, o, 'Detailpläne', 2, 'Obergeschoss', [['Fluchtweg', 'Treppenhaus Mitte, 2. Fluchtweg über Fenster'], ['Personen', 'Nachts möglich (Muster)']], raeume(['Raum 11', 'Treppenhaus', 'Raum 12', 'Raum 13', 'Raum 14', 'Raum 15']));
  seite(d, o, 'Detailpläne', 3, 'Untergeschoss und Dach', [['Untergeschoss', 'Keller, Hauptschalter Strom links (Muster)'], ['Dach', o.tags.includes('Photovoltaik') ? 'Photovoltaik: DC-Leitungen Ostseite' : 'Ziegeldach, Zugang über Dachluke']], raeume(['Keller', 'Treppenhaus', 'Heizung', 'Dachluke', 'Estrich', 'Lager']));
  d.deletePage(1);   // jsPDF beginnt mit einer leeren Seite; «seite» fügt jede Seite selbst an
  return d.output('datauristring').split(',')[1];
}
/* Speichern über eine einfache Schreib-Funktion put(pfad, daten) → Promise */
async function saveAll(put, by, onProg) {
  const now = Date.now(); let n = 0;
  const file = s => s.replace(/[^\wäöüÄÖÜ\- ]+/g, '').replace(/\s+/g, '_') + '.pdf';
  for (const o of L) {
    n++; if (onProg) onProg(n, L.length);
    const pdfs = [], teile = [{ titel: 'Einsatzplan', name: file(o.name), b64: () => pdfB64(o) }]
      .concat(o.formate ? [] : [{ titel: 'Detailpläne', name: file(o.name.replace(/^MUSTER\s+/, 'MUSTER_') + ' Detailplaene'), b64: () => detailB64(o) }])
      .concat(o.formate ? blaetter().map(b => ({ titel: b.titel, name: file(o.name.replace(/^MUSTER\s+/, 'MUSTER_') + ' ' + b.titel), b64: () => blattB64(o, b) })) : []);
    for (let i = 0; i < teile.length; i++) {
      const t = teile[i], v = now + i;   // v: eigene Kennung je PDF (Stücke unter chunks)
      try { const b64 = await t.b64(), CH = 700000, parts = []; for (let j = 0; j < b64.length; j += CH) parts.push(b64.slice(j, j + CH));
        for (let k = 0; k < parts.length; k++) await put(`pl_objekte/${o.id}/chunks/${v}_${String(k).padStart(3, '0')}`, { d: parts[k], v });
        pdfs.push({ id: 'd' + i, titel: t.titel, name: t.name, size: Math.round(b64.length * .75), n: parts.length, t: now, v }); } catch (e) {}
    }
    await put(`pl_objekte/${o.id}`, data(o, now, by, pdfs));
  }
}
function data(o, now, by, pdf) {
  return { name: o.name, typ: o.typ, adr: o.adr, gemeinde: (o.adr.match(/\d{4}\s+([^,]+)$/) || [])[1] || '', lat: o.lat, lng: o.lng, radius: o.radius, geo: o.geo, line: (o.line || []).map(p => ({ la: p[0], lo: p[1] })),
    stand: STAND, pruef: PRUEF, tags: o.tags, bem: o.bem, trig: o.trig || '', upd: now, by: by || 'Muster', test: true, muster: true, created: now, pdf: (pdf && pdf[0]) || null, pdfs: pdf || [] };
}

/* Demo-Alarm pro Musterplan (Einstellungen › Muster / Demo › «Demo-Einsatz auslösen»): Stichwort, Stufe, Meldung, Art des Ablaufs.
   Art: brand | bma | vu | wasser | chemie | tech. Ort = Plan-Ort (bei Strecken ein Punkt mitten auf der Strecke). */
const AL = {
  'muster-mfh-rheineck': ['Brand Mehrfamilienhaus', 'Stufe 2', 'Starke Rauchentwicklung, Person am Fenster im 2. OG gemeldet', 'brand'],
  'muster-wiesental-thal': ['Brandmeldung Gebäude (Muster)', 'Stufe 1', 'Musteralarm für Test – Geozone ist das Grundstück', 'brand'],
  'muster-altersheim-thal': ['BMA Alters- und Pflegeheim', 'Stufe 2', 'Brandmeldeanlage ausgelöst, Melder 2. OG Zimmer 214', 'bma'],
  'muster-lager-buriet': ['Brand Lagerhalle', 'Stufe 3', 'Rauch aus dem Dach, Lösungsmittel im Lager', 'chemie'],
  'muster-schule-lutzenberg': ['BMA Schulhaus', 'Stufe 1', 'Brandmeldeanlage ausgelöst, Unterricht läuft', 'bma'],
  'muster-tg-staad': ['Brand Tiefgarage', 'Stufe 2', 'Rauch aus der Einfahrt, E-Auto brennt im UG -1', 'brand'],
  'muster-bahn-rheineck-staad': ['Personenunfall Bahn', 'Stufe 1', 'Person im Gleisbereich zwischen Rheineck und Staad', 'tech'],
  'muster-restaurant-staad': ['Brand Küche Restaurant', 'Stufe 2', 'Fettbrand in der Küche, Gäste verlassen das Lokal', 'brand'],
  'muster-hafen-altenrhein': ['Ölspur auf dem Wasser', 'Stufe 1', 'Treibstoff ausgelaufen beim Bootssteg 1', 'wasser'],
  'muster-flugfeld-altenrhein': ['Flugzeugunfall', 'Stufe 3', 'Kleinflugzeug bei der Landung von der Piste abgekommen', 'vu'],
  'muster-chemie-thal': ['Chemieunfall Betrieb', 'Stufe 3', 'Säure ausgelaufen im Lager B, zwei Mitarbeitende mit Atembeschwerden', 'chemie'],
  'muster-turnhalle-thal': ['BMA Turnhalle', 'Stufe 1', 'Brandmeldeanlage ausgelöst während Abendanlass', 'bma'],
  'muster-einkauf-thal': ['Ammoniak-Austritt Einkaufsmarkt', 'Stufe 2', 'Stechender Geruch beim Technikraum auf dem Dach', 'chemie'],
  'muster-kirche-rheineck': ['Brand Kirche', 'Stufe 3', 'Rauch aus dem Dachstuhl über dem Kirchenschiff', 'brand'],
  'muster-altstadt-rheineck': ['Brand Altstadt', 'Stufe 3', 'Feuer im Dachgeschoss, Übergreifen auf Nachbarhaus droht', 'brand'],
  'muster-alter-rhein': ['Person im Wasser', 'Stufe 1', 'Person im Alten Rhein treibend gemeldet', 'wasser'],
  'muster-bauernhof-lutzenberg': ['Brand Scheune', 'Stufe 3', 'Rauch aus dem Heustock, Tiere im Stall', 'brand'],
  'muster-hotel-wienacht': ['BMA Hotel', 'Stufe 2', 'Brandmeldeanlage ausgelöst, Melder Korridor 3. OG', 'bma'],
  'muster-a1-anschluss-rheineck': ['Verkehrsunfall A1', 'Stufe 1', 'Auffahrunfall in der Ausfahrt Rheineck, eine Person eingeklemmt', 'vu'],
  'muster-a1-meggenhus-rheineck': ['Verkehrsunfall A1', 'Stufe 2', 'Mehrere Fahrzeuge Fahrtrichtung St. Margrethen, Personen eingeklemmt', 'vu'],
  'muster-a1-rheineck-stmargrethen': ['Fahrzeugbrand A1', 'Stufe 1', 'Lieferwagen brennt auf dem Pannenstreifen Fahrtrichtung St. Margrethen', 'vu'],
  'muster-a1-bruecke-rheineck': ['Verkehrsunfall A1 mit Gefahrgut', 'Stufe 2', 'Lastwagen auf der Brücke, Flüssigkeit läuft aus', 'chemie'],
  'muster-a1-meggenhus': ['Verkehrsunfall A1', 'Stufe 1', 'Selbstunfall in der Verzweigung Meggenhus', 'vu'],
  'muster-a1-neudorf-meggenhus': ['Verkehrsunfall A1', 'Stufe 1', 'PW gegen Leitplanke Fahrtrichtung St. Gallen', 'vu'],
  'muster-a1-stephanshorntunnel': ['Fahrzeugbrand Stephanshorntunnel', 'Stufe 3', 'Rauch im Tunnel Fahrtrichtung St. Margrethen', 'vu'],
  'muster-a1-rosenbergtunnel': ['Verkehrsunfall Rosenbergtunnel', 'Stufe 2', 'Unfall in der Röhre Fahrtrichtung Zürich, Verstärkung angefordert', 'vu'],
  'muster-a1-anschluss-stmargrethen': ['Verkehrsunfall A1 mit Gefahrgut', 'Stufe 2', 'Tanklastwagen umgekippt in der Ausfahrt St. Margrethen', 'chemie']
};
/* Echter Einsatzplan als Demo-Ort (Startseite «Demo», Ort zufällig): nur Name, Adresse, Lage und Merkmale werden übernommen,
   der Plan selbst bleibt unverändert. Stichwort passend zum Objekt. */
const R = [];
function addReal(p) {
  if (!p || !p.id || typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
  const o = { id: String(p.id), name: String(p.name || 'Einsatzplan'), typ: String(p.typ || ''), adr: String(p.adr || ''), lat: p.lat, lng: p.lng, radius: +p.radius || 50,
    geo: p.geo === 'linie' ? 'linie' : 'punkt', line: Array.isArray(p.line) ? p.line.filter(x => x && typeof x.la === 'number').map(x => [x.la, x.lo]) : [], tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
    trig: String(p.trig || ''), stand: String(p.stand || ''), pdf: !!p.pdf, echt: true };
  const i = R.findIndex(x => x.id === o.id); if (i >= 0) R[i] = o; else R.push(o);
}
function alarmReal(o) {
  const tx = (o.typ + ' ' + o.name).toLowerCase(), t = o.tags;
  const a = /autobahn|strasse|tunnel|a1\b/.test(tx) ? ['Verkehrsunfall', 'Stufe 1', 'Auffahrunfall, eine Person eingeklemmt (Demo)', 'vu']
    : /chemie|gefahr/.test(tx) || t.includes('Gefahrstoffe') ? ['Chemieunfall ' + o.name, 'Stufe 2', 'Stoff ausgelaufen, stechender Geruch (Demo)', 'chemie']
    : t.includes('BMA') ? ['BMA ' + o.name, 'Stufe 1', 'Brandmeldeanlage ausgelöst (Demo)', 'bma']
    : /bahn|gleis/.test(tx) ? ['Personenunfall Bahn', 'Stufe 1', 'Person im Gleisbereich (Demo)', 'tech']
    : /hafen|see|rhein|wasser/.test(tx) ? ['Ölspur auf dem Wasser', 'Stufe 1', 'Treibstoff ausgelaufen (Demo)', 'wasser']
    : ['Brand ' + (o.typ || o.name), 'Stufe 2', 'Rauch aus dem Gebäude gemeldet (Demo)', 'brand'];
  const P = o.geo === 'linie' && o.line.length > 1 ? o.line[Math.floor(o.line.length / 2)] : [o.lat, o.lng];
  return { id: o.id, plan: o.name, stw: a[0], stufe: a[1], bem: a[2], art: a[3], adr: o.adr, lat: P[0], lng: P[1], echt: true };
}
function alarm(id) {
  const r = R.find(x => x.id === id); if (r) return alarmReal(r);
  const o = L.find(x => x.id === id); if (!o) return null;
  const a = AL[id] || ['Einsatz ' + o.typ, 'Stufe 1', 'Demo-Alarm', 'brand'];
  const P = o.geo === 'linie' && o.line && o.line.length > 1 ? o.line[Math.floor(o.line.length / 2)] : [o.lat, o.lng];
  return { id, plan: o.name, stw: a[0], stufe: a[1], bem: a[2], art: a[3], adr: o.adr, lat: P[0], lng: P[1] };
}
/* Index für den Hinweis «Einsatzplan vorhanden» (gleiches Format wie die App «Einsatzpläne») */
const index = () => L.map(o => ({ id: o.id, name: o.name, adr: o.adr, lat: o.lat, lng: o.lng, radius: o.radius, stand: STAND, tags: o.tags, geo: o.geo, pts: o.line || [], trig: o.trig || '', pdf: true }))
  .concat(R.map(o => ({ id: o.id, name: o.name, adr: o.adr, lat: o.lat, lng: o.lng, radius: o.radius, stand: o.stand, tags: o.tags, geo: o.geo, pts: o.line, trig: o.trig, pdf: o.pdf })));
const hits = id => { const o = R.find(x => x.id === id) || L.find(x => x.id === id); return o ? [{ name: o.name, tags: o.tags.slice(0, 4) }] : []; };
window.FWMuster = { list: L, saveAll, index, hits, alarm, addReal };
})();
