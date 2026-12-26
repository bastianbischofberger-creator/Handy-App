/* Inhalt der App «Anleitungen» – eine Anleitung pro App, Schritt für Schritt.
   Pro Anleitung: farbe (Rahmen/Knöpfe), svg (Symbol, Pfade auf 24×24 wie in shared/fwschnell.js), link (App öffnen).
   Pro Schritt: titel, text (Absätze mit Leerzeile, Aufzählung mit «- », **fett**), tipp (optional, gelber Kasten),
   foto (optional): beschreibt das Bildschirmfoto. Die Fotos erzeugt tools/anleitungen-bilder.js aus dem Demo-Modus
   (Beispieldaten, keine echten Namen) und legt sie als bilder/<id>-<Schritt>.jpg ab. Text ändern = nur hier;
   neue Fotos = Workflow «Anleitungen: Bilder erneuern» auf GitHub starten (oder das Skript laufen lassen).
   Neue Anleitung: Block kopieren, eigene id (klein, ohne Leerzeichen), Fotos erzeugen. */
window.ANLEITUNGEN = [
  {
    id: 'start', titel: 'Erste Schritte', app: 'Startseite', link: '../start/', farbe: '#c8102e', svg: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    kurz: 'Anmelden, Rolle wählen, Einsatz eröffnen und die Apps aufs iPad holen.',
    schritte: [
      { titel: 'Anmelden', text: 'Beim ersten Öffnen erscheint die Anmeldung. E-Mail und Passwort eingeben und **Anmelden** antippen.\n\nDie Anmeldung gilt für alle Apps auf diesem Gerät. Man muss sich also nur einmal anmelden.',
        tipp: 'Passwort vergessen? Beim Administrator melden. Er kann eine Mail zum Zurücksetzen schicken.',
        foto: { url: 'start/', demo: false, mark: '.gatebox form' } },
      { titel: 'Rolle und Name wählen', text: 'Wer mehrere Rollen hat, wählt nach der Anmeldung, als was er auf diesem Gerät arbeitet, z. B. **Einsatzleiter** oder **Führungsunterstützung**. Danach den eigenen Namen wählen oder eintippen.\n\nRolle und Name stehen später bei jedem Journal-Eintrag.',
        tipp: 'Wechseln geht jederzeit: Startseite ganz unten «Rolle / Name wechseln».',
        foto: { url: 'start/', vor: [{ js: 'FWZugriff.vorschau([{id:"a",name:"Einsatzleiter"},{id:"b",name:"Führungsunterstützung"},{id:"c",name:"Atemschutz"}])' }] } },
      { titel: 'Einsatz eröffnen', text: 'Oben auf der Startseite den Einsatz erfassen:\n\n- **Einsatzbezeichnung**, z. B. «Brand EFH»\n- **Adresse** eintippen und aus der Liste wählen (oder auf der Karte antippen)\n- **Einsatzleiter**\n\nDann **Einsatz eröffnen** antippen. Alle Apps (Einsatzleiter, Journal, Atemschutz, Lagekarte …) arbeiten jetzt mit diesem Einsatz.',
        foto: { url: 'start/', demo: false, vor: [{ js: 'document.documentElement.classList.remove("gate")' }, { tippe: ['#eBez', 'Brand EFH'] }], mark: '#eForm' } },
      { titel: 'Laufender Einsatz', text: 'Solange ein Einsatz läuft, steht er oben gross auf der Startseite: mit Adresse, Karte und dem Hinweis, wenn ein **Einsatzplan** vorhanden ist.\n\nAm Schluss **Abschliessen & archivieren**: Alles zum Einsatz wird gesichert und auf allen Geräten beendet.',
        foto: { url: 'start/', mark: '#einsatz' } },
      { titel: 'Apps öffnen', text: 'Unter dem Einsatz liegen die Kacheln der Apps. Kachel antippen = App öffnen.\n\nMan sieht nur die Apps, die die eigene Rolle braucht. Zurück zur Startseite geht es immer über das **Logo** oben links.',
        foto: { url: 'start/', vor: [{ scroll: 'a.tile[href="../asue/"]' }] } },
      { titel: 'Als App auf das iPad holen', text: 'Damit die Apps wie eine richtige App starten:\n\n- Startseite in **Safari** öffnen\n- Teilen-Symbol (Viereck mit Pfeil) antippen\n- **Zum Home-Bildschirm** wählen\n\nJede App, die man oft braucht, einmal so hinzufügen. Änderungen kommen beim nächsten Öffnen automatisch.' },
      { titel: 'Üben im Demo-Modus', text: 'Zum Üben gibt es Beispielfälle aus Rheineck, Thal und Lutzenberg: **Einstellungen › Muster / Demo › Demo starten**.\n\nIm Demo geht nichts an den Server oder an andere Geräte. Mit «Demo beenden» ist alles wieder wie vorher.',
        tipp: 'Alle Bilder in diesen Anleitungen stammen aus dem Demo-Modus.' }
    ]
  },
  {
    id: 'einsatzleiter', titel: 'Einsatzleiter', app: 'Einsatzleiter', link: '../einsatzleiter/', farbe: '#16181a', svg: '<path d="M12 3 4 7v5c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V7l-8-4Z"/><path d="m9 12 2 2 4-4"/>',
    kurz: 'Die Übersicht für den Einsatzleiter: Felder, Schnellwahl, Einsatz-Menü und Journal.',
    schritte: [
      { titel: 'Die Übersicht', text: 'Der Einsatzleiter zeigt alles zum laufenden Einsatz auf einer Seite: Checklisten, Gebäude mit Atemschutz-Trupps, Bilder, Mittel, Lage, Journal und mehr.\n\nOben im roten Kopf: Name des Einsatzes, **Lage in** (Zeit bis zur nächsten Lagebeurteilung), Uhr und ob die Daten synchron sind.\n\n**Lage in** antippen öffnet den **Führungsrhythmus**: nach der Lagebeurteilung eine kurze Notiz schreiben und **Lagebeurteilung erfolgt** antippen. Das kommt ins Journal, und die Zeit läuft neu.',
        foto: { url: 'einsatzleiter/' } },
      { titel: 'Schnellwahl-Leiste', text: 'Die Leiste unter dem Kopf führt direkt in die anderen Apps des Einsatzes: Lagekarte, Atemschutz, Mittel, Journal, Bilder …\n\nDie Leiste bleibt auch in den anderen Apps sichtbar. So kommt man jederzeit zurück zum Einsatzleiter.',
        foto: { url: 'einsatzleiter/', mark: 'nav.fwq' } },
      { titel: 'Feld zu- und aufklappen', text: 'Den **Titel** eines Feldes antippen: Das Feld klappt zu, nur die Titelzeile bleibt. Nochmals antippen = wieder auf.\n\nSo bleibt die Seite übersichtlich, auch auf dem iPad hoch.',
        foto: { url: 'einsatzleiter/', mark: 'section[data-feld="checklisten"] > h2' } },
      { titel: 'Grösse und Platz ändern', text: 'Unten rechts in jedem Feld ist ein kleiner **Stift**. Antippen = Ändern ein:\n\n- am Knopf ziehen = Höhe ändern\n- am Titel ziehen = Feld verschieben\n\nNochmals antippen = fertig. Alle Felder auf einmal anordnen oder ausblenden: kleines blaues **Symbol mit vier Kästchen oben rechts** im roten Kopf, am Ende der Schnellwahl (Felder anordnen).',
        foto: { url: 'einsatzleiter/', mark: 'section[data-feld="checklisten"] > .wgz' } },
      { titel: 'Menü «Einsatz»', text: 'Oben im Kopf **Einsatz ▾** antippen:\n\n- **Übergabe Einsatzleitung**: neuer Einsatzleiter übernimmt\n- **Einsatz wechseln**: anderen laufenden Einsatz zeigen\n- **Einsatz beenden …**',
        foto: { url: 'einsatzleiter/', vor: [{ klick: '#bEin' }], mark: '#bUeb' } },
      { titel: 'Journal-Eintrag', text: 'Im Feld **Journal** direkt einen Eintrag schreiben und **Eintragen** antippen. Wichtige Meldungen vorher mit **!** als Prio-Meldung markieren: Sie erscheinen überall farbig und fett.\n\n**Öffnen** führt in das ganze Einsatzjournal.',
        foto: { url: 'einsatzleiter/', vor: [{ scroll: 'section[data-feld="journal"]' }], mark: 'section[data-feld="journal"]' } }
    ]
  },
  {
    id: 'lagekarte', titel: 'Lagekarte', app: 'Lagekarte', link: '../', farbe: '#2e7d32', svg: '<path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z"/><path d="M9 4v13M15 6.5v13"/>',
    kurz: 'Lageskizze auf der Landeskarte: Absprachepunkte, Signaturen, Zonen, Zeichnen und Teilen.',
    schritte: [
      { titel: 'Skizze öffnen', text: 'Beim Öffnen erscheint die Übersicht. Läuft ein Einsatz, steht er oben: **Lageskizze öffnen** antippen.\n\n**Neue Lageskizze** startet eine leere Karte, **Nur Karte ansehen** zeigt die Karte ohne Skizze.',
        foto: { url: '', vor: [{ js: 'document.querySelectorAll("#dialog.open button").forEach(b=>/OK/.test(b.textContent)&&b.click())' }], mark: '#dRun' } },
      { titel: 'Die Karte', text: 'Mit einem Finger verschieben, mit zwei Fingern zoomen. Die Karte ist nicht gedreht: Norden ist oben.\n\nUnten liegen drei Knöpfe:\n\n- **☰ Optionen**: Teilen, Adresse suchen, Kartenart, Drucken, Infos\n- **＋ Einfügen**: Symbole, Zonen, Text, Zeichnen\n- **Papierkorb**: alles löschen',
        foto: { url: '', vor: [{ js: 'document.querySelectorAll("#dialog.open button").forEach(b=>/OK/.test(b.textContent)&&b.click())' }, { js: '[...document.querySelectorAll("button")].find(b=>/Lageskizze öffnen/.test(b.textContent)).click()', warte: 2500 }], mark: '.mainBar' } },
      { titel: 'Einfügen', text: '**＋** antippen und eine Rubrik wählen:\n\n- **Absprachepunkte** (die 6 der FKS)\n- **Signaturen** (R, F, U, C, W, Rauch, Windrichtung, Lüfter, Motorspritze)\n- **Fahrzeuge**\n- **Zonen** (Gefahrenzone, Sperrzone, Verkehrsumleitzone)\n- **Fassaden**, **Text**, **Frei zeichnen**\n\nDann das Symbol wählen und auf der Karte an die richtige Stelle tippen. Pro Auswahl wird ein Symbol gesetzt.',
        foto: { url: '', vor: [{ js: 'document.querySelectorAll("#dialog.open button").forEach(b=>/OK/.test(b.textContent)&&b.click())' }, { js: '[...document.querySelectorAll("button")].find(b=>/Lageskizze öffnen/.test(b.textContent)).click()', warte: 2500 }, { klick: 'button.plus' }], mark: '.menu' } },
      { titel: 'Symbol ändern', text: 'Ein gesetztes Symbol antippen: Es leuchtet gelb. Jetzt kann man es\n\n- **verschieben** (ziehen)\n- mit **Drehen** und **Grösse** unten anpassen\n- **Löschen**\n\nMit **Fertig** abschliessen.\n\nZonen und Achsen: an den Eckpunkten ziehen. Ein neuer Punkt entsteht am kleinen Punkt in der Mitte einer Seite. Ganz entfernen mit **Zone löschen** bzw. **Achse löschen**.' },
      { titel: 'Optionen und Teilen', text: '**☰** antippen:\n\n- **Teilen**: Absprachepunkte als Bilder, Lage als Foto oder Lage online (Link oder QR-Code)\n- **Adresse suchen**: setzt eine rote Nadel\n- **Drucken (A1, A3, A4)**: PDF für Plotter oder Drucker, Vektor oder Luftbild\n- **Dashboard (Skizzen)**: zurück zur Übersicht\n- **Einstellungen** und **Infos / Anleitung**\n- **Kartenart**: Luftbild oder Vektor',
        tipp: 'Keine Personendaten in die Skizze schreiben: keine Namen, Telefonnummern oder Kontrollschilder.',
        foto: { url: '', vor: [{ js: 'document.querySelectorAll("#dialog.open button").forEach(b=>/OK/.test(b.textContent)&&b.click())' }, { js: '[...document.querySelectorAll("button")].find(b=>/Lageskizze öffnen/.test(b.textContent)).click()', warte: 2500 }, { klick: '.mainBar button.primary' }], mark: '#dialogBox' } },
      { titel: 'Live beim Einsatzleiter', text: 'Gehört die Skizze zum laufenden Einsatz und ist man angemeldet, erscheint sie wenige Sekunden nach jeder Änderung im Einsatzleiter (Feld **Lage**) und auf dem Bildschirm im ELW.' }
    ]
  },
  {
    id: 'asue', titel: 'Atemschutzüberwachung', app: 'Atemschutz', link: '../asue/', farbe: '#c8102e', svg: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9M10 2h4M12 2v4"/>',
    kurz: 'Trupps erfassen, Eingang, Druckkontrolle, Rückzug und Retablierung.',
    schritte: [
      { titel: 'Die Tafel', text: 'Jeder Trupp hat eine Karte mit Namen, Druck und Zeiten: **Im Einsatz**, **Nächste Kontrolle** und **Rückzug spätestens**.\n\nLinks das **Gebäude**: Dort sieht man, in welchem Stockwerk welcher Trupp ist, und ob der Rettungstrupp bereit ist.',
        foto: { url: 'asue/' } },
      { titel: 'Neuer Trupp', text: 'Oben **+ Trupp** antippen und ausfüllen:\n\n- Trupp-Nr. und **Funkkanal**\n- **Auftrag** und **Stockwerk**\n- Namen und **Anfangsdruck** (leer = 300+)\n\nMit dem QR-Knopf neben dem Namen kann man den Code der Person scannen. Dann **Speichern**.',
        foto: { url: 'asue/', vor: [{ klick: '#bAdd' }] } },
      { titel: 'Eingang', text: 'Geht der Trupp rein: **Eingang** antippen. Ab jetzt läuft die Zeit.\n\nDie App meldet sich mit Ton und Farbe, wenn eine **Druckkontrolle** fällig ist und wenn der **Rückzug** kommt.',
        tipp: 'Die App während des Einsatzes offen lassen, sonst gibt es keine Alarme.',
        foto: { url: 'asue/', mark: '[data-a="in"]' } },
      { titel: 'Druck erfassen', text: 'Bei jeder Kontrolle **Druck** antippen und den Druck pro Person eingeben. Die App rechnet den Verbrauch und den spätesten Rückzug neu.',
        foto: { url: 'asue/', mark: '[data-a="druck"]' } },
      { titel: 'Rückzug und Draussen', text: '**Rückzug**, wenn der Trupp den Rückweg antritt. **Draussen**, wenn er wieder draussen ist. Alles kommt automatisch ins Journal.',
        foto: { url: 'asue/', mark: '[data-a="rz"]' } },
      { titel: 'Erneut einsetzen', text: 'Ein Trupp, der draussen ist, kann mit **Erneut einsetzen** wieder starten (neue Flaschen, neuer Druck).\n\n**Von der Tafel nehmen** räumt die Karte weg. Die Daten bleiben im Journal.',
        foto: { url: 'asue/', mark: '[data-a="again"]' } },
      { titel: 'Journal', text: 'Oben **Journal** antippen: Das Journal der Atemschutzüberwachung erscheint unter der Tafel. Eigene Meldungen eintippen, mit **!** als Prio-Meldung markieren und **Eintragen**.',
        foto: { url: 'asue/', vor: [{ klick: '#bLog' }, { scroll: '#fLog' }], mark: '#bLog' } }
    ]
  },
  {
    id: 'journal', titel: 'Einsatzjournal', app: 'Journal', link: '../journal/', farbe: '#6a3fb5', svg: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 8h6M8 12h6M8 16h4"/>',
    kurz: 'Einträge schreiben oder diktieren, Prio-Meldungen, Gesamtjournal und PDF.',
    schritte: [
      { titel: 'Eintrag schreiben', text: 'Ins grosse Feld tippen und **Eintragen** antippen. Die Zeit wird beim ersten Wort festgehalten. Wer den Eintrag macht, steht darüber (Rolle und Name).',
        foto: { url: 'journal/', vor: [{ tippe: ['#txt', 'Wasserversorgung ab Hydrant Hauptstrasse sichergestellt'] }], mark: '#txt' } },
      { titel: 'Sprechen statt tippen', text: '**Sprechen** antippen und die Meldung sagen. Der Text erscheint im Feld und kann vor dem Eintragen noch korrigiert werden.\n\nFachbegriffe, die oft falsch verstanden werden, kann man unter **Diktat-Einstellungen & Fachbegriffe** hinterlegen.',
        foto: { url: 'journal/', mark: '#bMic' } },
      { titel: 'Prio-Meldung', text: 'Vor dem Eintragen **!** antippen: Der Eintrag wird eine Prio-Meldung. Sie ist überall farbig und fett, auch im PDF.',
        foto: { url: 'journal/', vor: [{ klick: '#bPrio' }], mark: '#bPrio' } },
      { titel: 'Einträge ändern', text: 'In der Liste stehen die neuesten Einträge oben. Rechts beim Eintrag: Stift = **Bearbeiten**, Markierstift = **Als Prio-Meldung markieren**, Papierkorb = **Löschen**.\n\n**Gesamtjournal** zeigt alle Journale des Einsatzes zusammen (Einsatzleiter, Atemschutz, Mehrfachereignis …).',
        foto: { url: 'journal/', vor: [{ scroll: '#bAll' }], mark: '#bAll' } },
      { titel: 'PDF', text: 'Oben **PDF** antippen: Das Journal wird als PDF gespeichert, zum Drucken oder Mailen.',
        foto: { url: 'journal/', mark: '#bPdf' } }
    ]
  }
];
