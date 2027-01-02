/* Inhalt der App «Anleitungen» – eine Anleitung pro App, Schritt für Schritt.
   Pro Anleitung: farbe (Rahmen/Knöpfe), svg (Symbol, Pfade auf 24×24 wie in shared/fwschnell.js), link (App öffnen).
   Pro Schritt: titel, text (Absätze mit Leerzeile, Aufzählung mit «- », **fett**), tipp (optional, gelber Kasten),
   foto (optional): beschreibt das Bildschirmfoto. Die Fotos erzeugt tools/anleitungen-bilder.js aus dem Demo-Modus
   (Beispieldaten, keine echten Namen) und legt sie als bilder/<id>-<Schritt>.jpg ab. Text ändern = nur hier;
   neue Fotos = Workflow «Anleitungen: Bilder erneuern» auf GitHub starten (oder das Skript laufen lassen).
   Neue Anleitung: Block kopieren, eigene id (klein, ohne Leerzeichen), Fotos erzeugen.
   WICHTIG: Wird eine App geändert (Knopf, Name, Ablauf), hier die Anleitung gleich mit nachführen und die Fotos erneuern.
   Die Texte benutzen genau die Wörter der Apps (Knopf- und Feldnamen im Code nachschauen). */
window.ANLEITUNGEN_BILDER = '2027-01-02';   // Stand der Fotos (nach neuen Fotos erhöhen, damit die Geräte sie neu laden)
// Lagekarte: Hinweisfenster beim Start wegklicken
// Startseite im Demo: Knöpfe wie im echten Einsatz zeigen (im Demo steht dort nur «Demo beenden»)
const ST_ECHT = { js: 'document.getElementById("eArch").hidden=false' };
// Fenster «Synchronisation» so zeigen, wie es nach einem erfolgreichen Abgleich aussieht (im Demo wird nichts abgeglichen)
const SYNC_OK = { js: 'FWSync.openAll({});setTimeout(()=>{const d=document.querySelector("dialog.fws"),u=new Date(),t=String(u.getHours()).padStart(2,"0")+":"+String(u.getMinutes()).padStart(2,"0");d.querySelector(".res").textContent="✓ Alle Apps synchronisiert "+t;d.querySelector(".res").className="res ok";d.querySelector("dl").innerHTML=["Atemschutzüberwachung, Einsatzbilder, Einsatzpläne","Einsatzjournal","Mehrfachereignisse","Schichtplanung / Brandwache"].map(n=>"<dt>"+n+"</dt><dd>✓ "+t+"</dd>").join("")},2000)', warte: 2600 };
const LK_OK = { js: 'document.querySelectorAll("#dialog.open button").forEach(b=>/OK/.test(b.textContent)&&b.click())' };
window.ANLEITUNGEN = [
  {
    id: 'start', titel: 'Erste Schritte', app: 'Startseite', link: '../start/', farbe: '#c8102e', svg: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    kurz: 'Anmelden, Funktion wählen, Einsatz auslösen, Offene Einsätze, beenden und die Apps aufs iPad holen.',
    schritte: [
      { titel: 'Anmelden', text: 'Beim ersten Öffnen erscheint die Anmeldung. E-Mail und Passwort eingeben und **Anmelden** antippen.\n\nDie Anmeldung gilt für alle Apps auf diesem Gerät. Man muss sich also nur einmal anmelden. **Abmelden** (unten auf der Startseite) gilt ebenfalls für alle Apps.',
        tipp: 'Passwort vergessen? Beim Administrator melden. Er kann eine Mail zum Zurücksetzen schicken.',
        foto: { url: 'start/', demo: false, mark: '.gatebox form' } },
      { titel: 'Funktion wählen', text: 'Mit dem Gemeinschaftslogin (gemeinsames Konto, z. B. auf den iPads) fragt die App nach der Anmeldung: **Welche Funktion hast du?** Die Funktionen stehen wie ein Organigramm da: **EL**, **EL Stv.**, **FU 1** bis **FU 4**, **AS Of**, Atemschutzüberwacher …\n\nDie Funktion gilt auf diesem Gerät für alle Apps. Im Journal steht bei jedem Eintrag die Funktion, z. B. «FU 1». Die Namen dazu gibt die Führungsunterstützung im Einsatz ein (Feld **Namen zu Funktionen**).\n\nSchraffierte Funktionen sind schon auf einem anderen Gerät aktiv. Man kann sie trotzdem übernehmen, z. B. wenn ein iPad leer ist.',
        tipp: 'Mit einem persönlichen Konto erscheint statt der Funktionen der eigene Name. Wechseln geht jederzeit: Startseite unten «Funktion wechseln» bzw. «Rolle wechseln». Der Name kommt aus Einstellungen › Benutzer.',
        foto: { url: 'start/', vor: [{ js: 'FWZugriff.vorschau([], null, FWZugriff.FKT_START)' }] } },
      { titel: 'Einsatz auslösen', text: 'Oben im roten Kopf **＋ Einsatz auslösen** antippen. Im Fenster zuerst die Art wählen: **Einsatz** (Ernstfall), **Übung** oder **Demo**.\n\n- **Einsatzbezeichnung**, z. B. «Brand EFH»\n- **Adresse** eintippen und aus der Liste wählen (oder auf der Karte antippen)\n\nDann **Einsatz auslösen** antippen. Alle Apps (Einsatzleiter, Journal, Atemschutz, Lagekarte …) arbeiten jetzt mit diesem Einsatz.\n\nBei **Übung** und **Demo** wählt man noch **Alle Geräte** oder **Nur dieses Gerät** (vorgewählt: Übung «Alle Geräte», Demo «Nur dieses Gerät»). Überall steht dann «ÜBUNG» davor. Kommt ein echter Einsatz, wird die Übung geschlossen.\n\nDer Einsatzleiter muss nicht eingetippt werden: Er kommt aus der Funktion **EL** bzw. aus dem Konto.',
        foto: { url: 'start/', demo: false, vor: [{ js: 'document.documentElement.classList.remove("gate")' }, { klick: '#auslBtn' }, { tippe: ['#eBez', 'Brand EFH'] }], mark: '#eForm' } },
      { titel: 'Offene Einsätze', text: 'Oben auf der Startseite stehen die **Offenen Einsätze**, der neueste zuoberst. Echte Einsätze tragen die rote Marke **EINSATZ**, Übungen **ÜBUNG**, eine laufende Demo die gelbe Marke **DEMO**. **Hier aktiv** heisst: Dieser Einsatz ist auf diesem Gerät gewählt. Darüber steht, als was man im Einsatz ist, z. B. «Guten Abend, du bist als **Einsatzleiter** im Einsatz».\n\nEinen Einsatz antippen: Die Karte springt hin, und er klappt in der Liste auf, mit dem Hinweis, wenn ein **Einsatzplan** vorhanden ist:\n\n- **Route ab Depot berechnen**\n- **Bearbeiten**: Bezeichnung oder Adresse ändern\n- **Zu diesem Einsatz wechseln**: diesen Einsatz auf diesem Gerät aktiv machen\n- **Einsatz schliessen** (bei einer Übung **Übung beenden**): schliesst ihn in allen Apps (siehe nächster Schritt)\n\nIst auf dem Gerät noch kein Einsatz gewählt und genau einer offen, übernimmt das Gerät ihn von selbst.',
        foto: { url: 'start/', vor: [ST_ECHT], mark: '#einsatz' } },
      { titel: 'Einsatz beenden', text: 'Ein Einsatz hat drei Zustände: **Offen**, **Geschlossen**, **Archiviert**.\n\n1. **Schliessen**: Der Einsatzleiter oder die FU tippt im Einsatzleiter auf **Einsatz ▾ › Einsatz beenden …** (oder auf der Startseite **Einsatz schliessen**). Der Einsatz ist dann in allen Apps auf allen Geräten zu, nur noch ansehen. Dafür braucht die Rolle das Recht zum Schliessen (Einsatzleiter, FU oder Einsatzarchiv). Ohne Recht geht «Einsatz beenden» gar nicht.\n   Beim Schliessen kommt die Frage zum **Titelblatt**: eine kurze **Zusammenfassung** und, falls die App Maschinist sie nicht gemeldet hat, die **Ankunft des ersten Fahrzeugs** und **des ELW**. Alles freiwillig, leer lassen geht. Nachtragen im Einsatzarchiv mit **Titelblatt ergänzen**, solange der Einsatz nicht archiviert ist.\n2. **Wieder eröffnen**: im **Einsatzarchiv**, während 24 Std. (einstellbar in Einstellungen › Plattform). Danach nur noch, wer archivieren darf.\n3. **Archivieren**: im Einsatzarchiv, z. B. durch den Kommandanten. Danach ist der Einsatz endgültig abgelegt und nicht mehr änderbar.\n\nÜbungen werden 24 Std. nach dem Beenden automatisch gelöscht. Nichts anderes wird gelöscht.',
        foto: { url: 'start/', vor: [ST_ECHT], mark: '#eArch' } },
      { titel: 'Synchronisation', text: 'Oben rechts steht, ob das Gerät **Online** ist. Antippen = alle Apps auf diesem Gerät jetzt abgleichen. Daneben holt der Kreispfeil **Neu laden** die neuste Version der App. Das Fenster **Synchronisation** zeigt pro App ein Häkchen mit der Uhrzeit.\n\nKommt ein Fehler, das Fenster fotografieren und dem Administrator schicken.',
        foto: { url: 'start/', vor: [SYNC_OK], mark: 'dialog.fws .res' } },
      { titel: 'Apps öffnen', text: 'Unter den Einsätzen liegen die Kacheln der Apps: die wichtigsten gross unter **Erstangriff**, darunter klein die Gruppen **Einsatz**, **Führungsunterstützung** und **Verwaltung**. Kachel antippen = App öffnen.\n\nMan sieht nur die Apps, die die eigene Rolle braucht. Zurück zur Startseite geht es immer über das **Logo** oben links.',
        foto: { url: 'start/', vor: [{ scroll: 'a.tile[href="../asue/"]' }] } },
      { titel: 'Als App auf das iPad holen', text: 'Damit die Apps wie eine richtige App starten:\n\n- Startseite in **Safari** öffnen\n- Teilen-Symbol (Viereck mit Pfeil) antippen\n- **Zum Home-Bildschirm** wählen\n\nJede App, die man oft braucht, einmal so hinzufügen. Änderungen kommen beim nächsten Öffnen automatisch.' },
      { titel: 'Üben im Demo-Modus', text: 'Zum Vorführen: Startseite **＋ Einsatz auslösen › Demo** (oder **Einstellungen › Muster / Demo**). Der Ort wird zufällig gewählt: ein Musterplan oder einer eurer echten Einsatzpläne.\n\nIm Fenster ist **Nur dieses Gerät** vorgewählt. **Alle Geräte** startet die Demo auf allen angemeldeten Geräten ohne offenen Einsatz oder Übung. Das gleiche gibt es bei der Übung. Eingaben im Demo bleiben auf dem jeweiligen Gerät, die echten Daten bleiben unverändert. Ein **echter Einsatz oder Alarm beendet die Demo sofort überall**, nach 4 Std. endet sie von selbst. Mit **DEMO beenden** wählst du «Nur hier» oder «Auf allen Geräten».',
        tipp: 'Alle Bilder in diesen Anleitungen stammen aus dem Demo-Modus.' }
    ]
  },
  {
    id: 'einsatzleiter', titel: 'Einsatzleiter', app: 'Einsatzleiter', link: '../einsatzleiter/', farbe: '#16181a', svg: '<path d="M12 3 4 7v5c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V7l-8-4Z"/><path d="m9 12 2 2 4-4"/>',
    kurz: 'Die Übersicht für den Einsatzleiter: Felder, Schnellwahl, Führungsrhythmus, Journal und Einsatz beenden.',
    schritte: [
      { titel: 'Die Übersicht', text: 'Der Einsatzleiter zeigt alles zum laufenden Einsatz auf einer Seite: Checklisten, Vermisste Personen, Bilder, Gebäude mit Atemschutz-Trupps, Einsatzdokumente, Mittel, Alarmstufe, Lage, Absprachepunkte, Pendenzen, Brandwache, Notizen und Journal.\n\nOben im roten Kopf: Name und Adresse des Einsatzes, **Rapport** (nächster Rapport), **Lage in**, **Einsatz ▾**, Uhr und ob die Daten synchron sind.',
        foto: { url: 'einsatzleiter/' } },
      { titel: 'Führungsrhythmus', text: '**Lage in** zeigt die Zeit bis zur nächsten Lagebeurteilung. Antippen öffnet den **Führungsrhythmus**: nach der Lagebeurteilung eine kurze Notiz schreiben und **Lagebeurteilung erfolgt** antippen. Das kommt ins Journal, und die Zeit läuft neu.',
        foto: { url: 'einsatzleiter/', mark: '#bRh' } },
      { titel: 'Schnellwahl-Leiste', text: 'Die Leiste unter dem Kopf führt direkt in die anderen Apps des Einsatzes: FU, Rapport, Lagekarte, Atemschutz, Mittel, Journal, Bilder, Checklisten, Pläne, Strassenrettung, Chemiewehr, Wiki …\n\nDie Leiste bleibt auch in den anderen Apps sichtbar. So kommt man jederzeit zurück zum Einsatzleiter.',
        foto: { url: 'einsatzleiter/', mark: 'nav.fwq' } },
      { titel: 'Feld zu- und aufklappen', text: 'Den **Titel** eines Feldes antippen: Das Feld klappt zu, nur die Titelzeile bleibt. Nochmals antippen = wieder auf. Die anderen Felder bleiben an ihrem Platz, nur was darunter steht, rückt nach.\n\nZugeklappt zeigen einige Felder neben dem Titel das Wichtigste:\n\n- **Mittel**: z. B. «12 AdF / 3 Fahrzeuge»\n- **Pendenzen**: z. B. «2 offen» (rot), «0 offen» grün\n- **Brandwache**: z. B. «4 von 10 besetzt», rot bis alle Plätze besetzt sind\n- **Notizen**: der Anfang der Notiz oder «Keine Notizen»\n\nSo bleibt die Seite übersichtlich, auch auf dem iPad hoch.',
        foto: { url: 'einsatzleiter/', mark: 'section[data-feld="checklisten"] > h2' } },
      { titel: 'Grösse und Platz ändern', text: 'Unten rechts in jedem Feld ist ein kleiner **Stift**. Antippen = Ändern ein:\n\n- am Knopf ziehen = Höhe ändern\n- am Titel ziehen = Feld verschieben\n\nNochmals antippen = fertig. Alle Felder auf einmal anordnen oder ausblenden: kleines hellblaues **Symbol mit vier Kästchen** oben rechts im roten Kopf, am Ende der Schnellwahl (Felder anordnen). Dort holt man auch ausgeblendete Felder hervor, z. B. **Atemschutztrupps** oder **Funkkanäle**.\n\nWie die Felder beim ersten Öffnen stehen, legt der Administrator für die ganze Feuerwehr fest (Einstellungen › Einsatzleiter, **Felder: Standard der Feuerwehr**). Wer selbst umordnet, behält seine eigene Anordnung.',
        foto: { url: 'einsatzleiter/', mark: 'section[data-feld="checklisten"] > .wgz' } },
      { titel: 'Checklisten', text: 'Im Feld **Checklisten** ist immer nur eine Liste sichtbar. Oben im Auswahlfeld wechselt man die Liste. Dort steht auch, wie weit jede Liste ist. Neu dazugekommene Listen sind mit **● neu** markiert. Unter **Passt zum Stichwort** stehen weitere passende Listen, die sich nicht von selbst öffnen: antippen = dazuholen.\n\nHäkchen antippen = erledigt, mit Uhrzeit und Funktion. Graue Erklärungen unter einem Punkt haben kein Häkchen. Die Häkchen sind auf allen Geräten gleich (auch FU und Chemiewehr).',
        foto: { url: 'einsatzleiter/', mark: 'section[data-feld="checklisten"]' } },
      { titel: 'Journal-Eintrag', text: 'Im Feld **Journal** direkt einen Eintrag schreiben oder mit dem **Mikrofon** sprechen und **Eintragen** antippen. Wichtige Meldungen vorher mit **!** als Prio-Meldung markieren: Sie erscheinen überall gelb und fett.\n\n**Öffnen** führt in das ganze Einsatzjournal.',
        tipp: 'Kommt der Einsatzleiter (Funktion EL) mit dem iPad an den Einsatzort, schreibt die App einmal «Einsatzleiter vor Ort» ins Journal. Den Umkreis stellt man in Einstellungen › Apps › Einsatzleiter ein.',
        foto: { url: 'einsatzleiter/', vor: [{ scroll: 'section[data-feld="journal"]' }], mark: 'section[data-feld="journal"]' } },
      { titel: 'Menü «Einsatz»', text: 'Oben im Kopf **Einsatz ▾** antippen:\n\n- **Einsatz wechseln**: zeigt die Liste **Offene Einsätze** (gleich wie auf der Startseite)\n- **Einsatz beenden …**: beendet den Einsatz beim Einsatzleiter und bei der FU',
        foto: { url: 'einsatzleiter/', vor: [{ klick: '#bEin' }], mark: ['#bSw', '#bEnd'] } },
      { titel: 'Einsatz beenden', text: 'Bei **Einsatz beenden …** prüft die App zuerst:\n\n- Fehlen Namen zu benutzten Funktionen (z. B. «FU 1»), fragt sie danach. «Unbekannt» geht auch.\n- **Noch Trupps im Gebäude** oder **Noch vermisste Personen** erscheinen rot. Beenden geht erst nach dem Häkchen «Geprüft – trotzdem beenden».\n- Offene Pflichtpunkte und Pendenzen stehen zur Info da.\n\nMit dem Recht «Einsatz schliessen und wieder eröffnen» schliesst **Einsatz beenden** den Einsatz gleich in allen Apps. Danach fragt sie nach der **Zusammenfassung** und fehlenden **Ankunftszeiten** fürs Titelblatt (freiwillig, «Überspringen» geht). Wieder eröffnen und archivieren: im **Einsatzarchiv**.' }
    ]
  },
  {
    id: 'fu', titel: 'Führungsunterstützung', app: 'FU', link: '../fu/', farbe: '#0f5e6e', svg: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
    kurz: 'Dashboard der FU: Journal, Lage, Rapporte, ELW-Bildschirm, Namen zu Funktionen, Pendenzen und Mittel.',
    schritte: [
      { titel: 'Das Dashboard', text: 'Die FU arbeitet mit dem gleichen Programm wie der Einsatzleiter, aber mit eigenen Feldern: **Journal**, **Lage**, **Rapporte**, **ELW-Bildschirm**, **Vermisste Personen**, **Namen zu Funktionen**, **Pendenzen**, **Mittel**, **Alarmstufe** und **Brandwache**.\n\nDas **Journal** steht ganz oben über die ganze Breite. Weitere Felder (z. B. Checklisten) holt man über **Felder anordnen** (hellblaues Symbol im roten Kopf). Die Anordnung gilt nur für die FU.\n\nIn der Schnellwahl hat die FU zusätzlich **Kartendruck**.',
        foto: { url: 'fu/' } },
      { titel: 'Namen zu Funktionen', text: 'Wer mit dem Gemeinschaftslogin arbeitet, steht im Journal nur als Funktion da (z. B. «FU 1»). Im Feld **Namen zu Funktionen** gibt die FU jeder Funktion im Einsatz den Namen der Person.\n\nDie App fragt eine Funktion nach der anderen. Solange eine Frage offen ist, blinkt der Titel gelb. Übernimmt jemand anderes die Funktion, fragt die App neu. Beide Namen bleiben mit Uhrzeit.\n\n**Atemschutzüberwacher** und **Atemschutzoffizier** stehen immer im Feld, auch ohne Gerät mit dieser Funktion. Antippen und Namen eingeben. Der Name gilt auch in der App **Atemschutz**, und ein Name von dort erscheint hier. Läuft zum Einsatz eine Atemschutzüberwachung, fragt das Feld nach dem Überwacher.',
        tipp: 'Vor dem Beenden des Einsatzes müssen die Namen zu allen benutzten Funktionen stehen.',
        foto: { url: 'fu/', vor: [{ scroll: 'section[data-feld="fkt"]' }], mark: 'section[data-feld="fkt"]' } },
      { titel: 'Rapporte', text: 'Im Feld **Rapporte** mit **+ Rapport** einen Rapport mit Uhrzeit planen, z. B. Absprache- oder Lagerapport.\n\nDer nächste Rapport steht im Kopf des Einsatzleiters und auf dem Bildschirm im ELW. Zur Uhrzeit kommt er automatisch ins Journal («im Journal»).',
        foto: { url: 'fu/', vor: [{ scroll: 'section[data-feld="rapporte"]' }], mark: 'section[data-feld="rapporte"]' } },
      { titel: 'ELW-Bildschirm', text: 'Im Feld **ELW-Bildschirm** wählt die FU, was der TV im ELW zeigt: **Standard**, **Lageskizze**, **Bilder**, **Atemschutz**, **Absprachepunkte**, **Pendenzen**, **Journal**, **Mittel**, **Wetter** oder den **QR-Code Bilder**.\n\nMit **Rapport zeigen** erscheinen die vorbereiteten Folien eines Rapports auf dem TV.',
        foto: { url: 'fu/', vor: [{ scroll: 'section[data-feld="elwz"]' }], mark: 'section[data-feld="elwz"]' } },
      { titel: 'Pendenzen', text: 'Im Feld **Pendenzen** offene Aufgaben eintragen (**Pendenz eintragen …** und **+**). Erledigte abhaken.\n\nEinsatzleiter, FU und Einsatzjournal sehen dieselbe Liste.',
        foto: { url: 'fu/', vor: [{ scroll: 'section[data-feld="pendenzen"]' }], mark: 'section[data-feld="pendenzen"]' } },
      { titel: 'Einsatz beenden', text: 'Auch die FU kann den Einsatz beenden: oben **Einsatz ▾ › Einsatz beenden …**. Die Rückfragen sind die gleichen wie beim Einsatzleiter.' }
    ]
  },
  {
    id: 'lagekarte', titel: 'Lagekarte', app: 'Lagekarte', link: '../', farbe: '#2e7d32', svg: '<path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z"/><path d="M9 4v13M15 6.5v13"/>',
    kurz: 'Lageskizze auf der Landeskarte: Absprachepunkte, Signaturen, Zonen, Werkzeug, Schadenplatzorganisation.',
    schritte: [
      { titel: 'Skizze öffnen', text: 'Läuft ein Einsatz, öffnet die Lagekarte direkt dessen Lageskizze. Es gibt pro Einsatz eine Skizze.\n\nOhne Einsatz erscheint die Übersicht: **Neue Lageskizze** startet eine leere Karte, **Nur Karte ansehen** zeigt die Karte ohne Skizze. Zur Übersicht kommt man über **☰ › Dashboard (Skizzen)**.',
        foto: { url: '', vor: [LK_OK] } },
      { titel: 'Die Karte', text: 'Mit einem Finger verschieben, mit zwei Fingern zoomen. Norden ist oben.\n\nUnten liegen drei Knöpfe:\n\n- **☰**: Adresse suchen, Kartendruck, Dashboard, Schadenplatzorganisation, Einstellungen, Kartenart\n- **＋ Einfügen**: Symbole, Zonen, Werkzeug, Text, Zeichnen\n- **Papierkorb**: alles löschen\n\nRechts der runde Knopf mit dem grünen Fahrzeug blendet die **georteten Fahrzeuge** und den Einsatzleiter ein oder aus. Die Farbe zeigt, wie alt der Standort ist: grün = aktuell. Selbst eingezeichnete Fahrzeuge bleiben.',
        foto: { url: '', vor: [LK_OK], mark: '.mainBar' } },
      { titel: 'Einfügen', text: '**＋** antippen und eine Rubrik wählen:\n\n- **Absprachepunkte** (die 6 der FKS)\n- **Signaturen** (R, F, U, C, W, Rauch, Windrichtung, Lüfter, Motorspritze)\n- **Fahrzeuge** (die Fahrzeuge aus Einstellungen › Fahrzeuge; die Signatur pro Fahrzeug wählt man in Einstellungen › Lagekarte, ein **blinkendes** Fahrzeug hat noch keine)\n- **Wasserleitungen** (Zubringerleitung, Transportleitung mit oder ohne 3er-Abgang, Druckleitung, Schnellangriff): Punkt für Punkt tippen, an Hydranten, Fahrzeugen und Leitungsenden rastet die Leitung ein. Den **Hydrant** setzt man in derselben Rubrik. Eine Leitung an Fahrzeug, Hydrant oder **3er-Abgang** (drei einzelne Abgänge) bleibt verbunden und wandert beim Verschieben mit; zieht man das Ende weg, ist sie gelöst\n- **Zonen** (Gefahrenzone, Sperrzone, Verkehrsumleitzone)\n- **Fassaden**\n- **🧰 Werkzeug**: **Gefahrenradius** und **Distanz messen**\n- **Text**, **Frei zeichnen**\n\nDann das Symbol wählen und auf der Karte an die richtige Stelle tippen. Die Auswahl unten bleibt offen und das Symbol bleibt gewählt: jeder weitere Tipp setzt noch eines, bis man **Fertig** (oder nochmals das Symbol) antippt. Absprachepunkte werden einzeln gesetzt.\n\n**Favoriten:** In der Liste nach **＋** den **☆** bei einem Titel antippen (z. B. Wasserleitungen). Der Titel erscheint als runder Knopf links am Kartenrand, ein Tipp darauf öffnet ihn direkt, nochmals antippen schliesst. Die Favoriten gelten pro Konto.',
        foto: { url: '', vor: [LK_OK, { klick: 'button.plus' }], mark: '.menu' } },
      { titel: 'Symbol ändern', text: 'Ein gesetztes Symbol antippen: Es leuchtet gelb. Jetzt kann man es\n\n- **verschieben** (ziehen)\n- mit **Drehen** und **Grösse** unten anpassen\n- **Löschen**\n\nMit **Fertig** abschliessen.\n\nZonen und Achsen: an den Eckpunkten ziehen. Ein neuer Punkt entsteht am kleinen Punkt in der Mitte einer Seite. Ganz entfernen mit **Zone löschen** bzw. **Achse löschen**.' },
      { titel: 'Auf allen Geräten gleich', text: 'Die Lageskizze eines **Einsatzes** oder einer **Übung** ist auf allen angemeldeten Geräten gleich: Was man auf einem zeichnet, verschiebt oder löscht, erscheint nach wenigen Sekunden auch auf den anderen. Ohne Netz bleibt es auf dem Gerät und wird später zusammengeführt. Im **Demo** bleibt alles nur auf diesem Gerät.' },
      { titel: 'Optionen', text: '**☰** antippen:\n\n- **Adresse suchen**: setzt eine rote Nadel\n- **Kartendruck**: PDF A1, A3 oder A4, wahlweise **Mit Lageskizze** oder **Nur Karte**\n- **Dashboard (Skizzen)**: Übersicht der Skizzen\n- **Schadenplatzorganisation**: Übersichtsbild aus dem Wiki, gross mit Zoom. ✕ bringt zurück zur Skizze\n- **Einstellungen** und **Infos / Anleitung**\n- **Kartenart**: Luftbild oder Vektor\n- **Weitere Karten**: z. B. «Abwasser», wenn der Administrator sie in Einstellungen › Werkleitungen angehakt hat. Wasser / Hydranten und Gas haben rechts eigene runde Knöpfe (Hydrant, Gasflasche). Sie werden nur angezeigt, Antippen öffnet kein Fenster.\n\n**Teilen** geht über die App **Einsatzdaten teilen**. Den gleichen **Kartendruck** gibt es auch als Kachel auf der Startseite (mit der Skizze des laufenden Einsatzes).',
        tipp: 'Keine Personendaten in die Skizze schreiben: keine Namen, Telefonnummern oder Kontrollschilder.',
        foto: { url: '', vor: [LK_OK, { klick: '.mainBar button.primary' }], mark: '#dialogBox' } },
      { titel: 'Einstellungen für alle Geräte', text: 'Der Administrator legt in **Einstellungen › Apps › Lagekarte** für die ganze Feuerwehr fest:\n\n- **Kartenart beim Öffnen** (Luftbild, Vektor oder wie zuletzt)\n- **Grösse neuer Signaturen**\n- **Farbe der Wasserleitungen** (Standard Blau)\n- welche **Rubriken** im Menü **＋** stehen, wie sie heissen und in welcher Reihenfolge\n- welche **Signaturen** und **Fahrzeuge** zur Auswahl stehen und wie sie heissen, dazu **eigene Signaturen** als Bild\n- welche **Hilfsbilder** (Wiki-Artikel) im Menü **☰** erscheinen\n\nAusgeblendetes verschwindet nur aus der Auswahl. Schon Gezeichnetes bleibt überall sichtbar.',
        foto: { url: 'einstellungen/', vor: [{ klick: '[data-t="lage"]' }] } },
      { titel: 'Live beim Einsatzleiter', text: 'Die Skizze des laufenden Einsatzes erscheint wenige Sekunden nach jeder Änderung im Einsatzleiter (Feld **Lage**) und auf dem Bildschirm im ELW. Im Feld **Lage** gibt es die gleichen runden Knöpfe für Wasser / Hydranten und Gas.\n\nZonen und Gefahrenradius aus der **Chemiewehr** (Feld Absperrung) erscheinen ebenfalls auf der Skizze.' }
    ]
  },
  {
    id: 'asue', titel: 'Atemschutzüberwachung', app: 'Atemschutz', link: '../asue/', farbe: '#c8102e', svg: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9M10 2h4M12 2v4"/>',
    kurz: 'Trupps erfassen, Eingang, Druckkontrolle, Rückzug, Erneut einsetzen, Mayday und die Ansicht Atemschutzoffizier.',
    schritte: [
      { titel: 'Die Tafel', text: 'Jeder Trupp hat eine Karte mit Namen, Druck und Zeiten: **Einsatz**, **Kontrolle** und **Rückzug**.\n\nLinks das **Gebäude**: Dort sieht man, in welchem Stockwerk welcher Trupp ist, und ob der Rettungstrupp bereit ist. Mit **OG** und **UG** stellt man ein, wie viele Stockwerke das Gebäude hat. Unter dem Gebäude steht der Bereich **Aussenbereich / anderer Ort**: Man wählt «Aussenbereich» wie ein Stockwerk oder schreibt unter «Anderer Ort …» einen eigenen Ort (z. B. Treppenhaus Nord), der Ort steht dann klein beim Trupp. Druckkontrolle und Alarme laufen dort gleich weiter.\n\nOben im Kopf: **+ Trupp**, die Ansicht (**▦ Kompakt**, Mini oder Gross), **Journal** und das **Zahnrad** (Einstellungen).',
        foto: { url: 'asue/' } },
      { titel: 'Neuer Trupp', text: 'Oben **+ Trupp** antippen und ausfüllen:\n\n- **Trupp-Nr.** und **Funkkanal**\n- **Rettungstrupp (Sicherheitstrupp)** oder **VB-Atemschutz** ankreuzen, wenn es passt\n- **Ausrüstung**, **Auftrag** und **Stockwerk**\n- Namen und **Anfangsdruck** (leer = 300+)\n\nMit dem QR-Knopf neben dem Namen kann man den Code der Person scannen. Dann **Speichern**.',
        tipp: 'Farben: Rettungstrupp violett, VB-Atemschutz blau.',
        foto: { url: 'asue/', vor: [{ klick: '#bAdd' }] } },
      { titel: 'Eingang', text: 'Geht der Trupp rein: **Eingang** antippen. Ab jetzt läuft die Zeit.\n\nDie App meldet sich mit Ton und Farbe, wenn eine **Druckkontrolle** fällig ist und wenn der **Rückzug** kommt.',
        tipp: 'Die App während des Einsatzes offen lassen, sonst gibt es keine Alarme.',
        foto: { url: 'asue/', mark: '[data-a="in"]' } },
      { titel: 'Druck erfassen', text: 'Bei jeder Kontrolle **Druck** antippen und den Druck pro Person eingeben. Die App rechnet den Verbrauch und den spätesten Rückzug neu.',
        foto: { url: 'asue/', mark: '[data-a="druck"]' } },
      { titel: 'Rückzug und Draussen', text: '**Rückzug**, wenn der Trupp den Rückweg antritt. **Draussen**, wenn er wieder draussen ist. Alles kommt automatisch ins Journal.',
        foto: { url: 'asue/', mark: '[data-a="rz"]' } },
      { titel: 'Erneut einsetzen', text: 'Ein Trupp, der draussen ist, kann mit **Erneut einsetzen** wieder starten. Der Druck muss pro Person neu eingegeben werden (neue Flaschen).\n\n**Von der Tafel nehmen** räumt die Karte weg. Die Daten bleiben im Journal.',
        foto: { url: 'asue/', mark: '[data-a="again"]' } },
      { titel: 'Mayday', text: 'Unter dem Gebäude liegt der Knopf **MAYDAY**. Zum Auslösen **2 Sekunden gedrückt halten**.\n\nDann läuft die Zeit, es kommt ein Prio-Eintrag ins Journal, und die Meldung erscheint beim Einsatzleiter, bei der FU und auf dem Bildschirm im ELW. Die Mayday-Checkliste stellt man in den Einstellungen ein.',
        foto: { url: 'asue/', mark: '#mdGo' } },
      { titel: 'Journal', text: 'Oben **Journal** antippen: Das Journal der Atemschutzüberwachung erscheint unter der Tafel. Eigene Meldungen eintippen, mit **!** als Prio-Meldung markieren und **Eintragen**.',
        foto: { url: 'asue/', vor: [{ klick: '#bLog' }, { scroll: '#fLog' }], mark: '#bLog' } },
      { titel: 'Ansicht Atemschutzoffizier', text: 'Oben im Kopf wechselt man zwischen **Überwacher** und **Offizier**. Die gewählte Ansicht ist grün mit Haken. Die App öffnet immer als **Überwacher**.\n\nDen Umschalter sieht nur, wessen Rolle das Recht **Atemschutzoffizier** hat (Einstellungen › Rollen › Atemschutzüberwachung).\n\nAls **Offizier** sieht man oben alle **Atemschutztrupps** klein: Ort, Druck, Rückzug in …, Auftrag und Funk. Rückzug und Notfall stehen zuoberst. Daneben das **Gebäude**, darunter **Journal**, **Vermisste Personen**, **Funkkanäle**, **Pendenzen**, **Lage** und **Notizen**. Die Felder lassen sich verschieben und ausblenden wie im Einsatzleiter.',
        tipp: 'Den Druck erfasst weiterhin der Überwacher.',
        foto: { url: 'aso/', mark: '#asw' } },
      { titel: 'Neuen Auftrag geben', text: 'In der Ansicht **Offizier** einen Trupp antippen: Man sieht die Leute mit ihrem Druck, den Rückzug und die nächste Druckkontrolle.\n\nUnter **Neuen Auftrag geben** einen Auftrag wählen oder selbst schreiben, dazu einen **Zusatz** (Ort, Raum …), und **Auftrag geben** antippen. Der Auftrag erscheint beim Überwacher und im Journal.',
        tipp: 'Dafür braucht die Rolle bei «Trupps» das Recht Bearbeiten.',
        foto: { url: 'aso/', vor: [{ klick: '#trupps .tr.innen' }, { klick: '#trC button' }], mark: '#trNeu' } }
    ]
  },
  {
    id: 'journal', titel: 'Einsatzjournal', app: 'Journal', link: '../journal/', farbe: '#6a3fb5', svg: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 8h6M8 12h6M8 16h4"/>',
    kurz: 'Einträge schreiben oder diktieren, Prio-Meldungen, Gesamtjournal und PDF.',
    schritte: [
      { titel: 'Eintrag schreiben', text: 'Ins grosse Feld tippen und **Eintragen** antippen. Die Zeit wird beim ersten Wort festgehalten (**Zeit ändern** geht auch).\n\nÜber dem Feld steht **Eintrag von**: die Funktion (z. B. «FU 1») oder der Name. Oben steht der **Journalführer**.',
        foto: { url: 'journal/', vor: [{ tippe: ['#txt', 'Wasserversorgung ab Hydrant Hauptstrasse sichergestellt'] }], mark: '#txt' } },
      { titel: 'Sprechen statt tippen', text: '**Sprechen** antippen und die Meldung sagen. Der Text erscheint im Feld und kann vor dem Eintragen noch korrigiert werden.\n\nFachbegriffe, die oft falsch verstanden werden, kann man unter **Diktat-Einstellungen & Fachbegriffe** hinterlegen.',
        foto: { url: 'journal/', mark: '#bMic' } },
      { titel: 'Prio-Meldung', text: 'Vor dem Eintragen **!** antippen: Der Eintrag wird eine Prio-Meldung. Sie ist überall gelb und fett, auch im PDF.',
        foto: { url: 'journal/', vor: [{ klick: '#bPrio' }], mark: '#bPrio' } },
      { titel: 'Einträge ändern', text: 'In der Liste stehen die neuesten Einträge oben. Rechts beim Eintrag: Stift = **Bearbeiten**, Markierstift = **Als Prio-Meldung markieren**, Papierkorb = **Löschen**.\n\n**Gesamtjournal** zeigt alle Journale des Einsatzes zusammen (Einsatzleiter, Atemschutz, Mehrfachereignis …).',
        foto: { url: 'journal/', vor: [{ scroll: '#bAll' }], mark: '#bAll' } },
      { titel: 'PDF', text: 'Oben **PDF** antippen: Das Journal wird als PDF gespeichert, zum Drucken oder Mailen.',
        foto: { url: 'journal/', mark: '#bPdf' } }
    ]
  },
  {
    id: 'mehrfach', titel: 'Mehrfachereignisse', app: 'Mehrfachereignisse', link: '../mehrfach/', farbe: '#1f5fbf', svg: '<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10Z"/><circle cx="12" cy="11" r="2"/>',
    kurz: 'Viele Aufträge gleichzeitig (Unwetter): erfassen, Reko, disponieren, Personal und Fahrzeuge, Handy der Trupps.',
    schritte: [
      { titel: 'Das Dashboard', text: 'Oben die Zähler: **Offen**, **Reko**, **Pendent**, **In Bewältigung**, **Nacharbeiten**, **Abgeschlossen** und **AdF verfügbar**.\n\nDarunter drei grosse Kacheln: **Auftragserfassung**, **Ereignisbewältigung** und **Personal / Fahrzeuge / Dritte**. Unten die **Dringenden Aufträge**.\n\nRechts: **Anmeldung im Depot** (Code und QR-Code), **Infos für den Bildschirm** (Laufschrift im Depot) und das **Journal**.',
        tipp: 'Ein Mehrfachereignis startet nur von Hand mit «＋ Mehrfachereignis starten». Danach fragt die App, ab welchem offenen Einsatz übernommen wird («Ab hier»). Jeder neue Einsatz kommt danach automatisch als Auftrag dazu, bis das Ereignis abgeschlossen wird.',
        foto: { url: 'mehrfach/' } },
      { titel: 'Auftrag erfassen', text: 'Kachel **Auftragserfassung** (oder **+ Auftrag**) antippen:\n\n- **Eingang über**: Anruf, E-Mail, Alarm oder Andere\n- **Art des Auftrags**, z. B. Baum / Äste, Wasser im Gebäude\n- **Einsatz** oder **Dringlicher Einsatz**\n- **Adresse**, **Meldende Person**, **Telefon für Rückfragen**, **Beschreibung**\n- Anhänge: **Datei / PDF** oder **Foto aufnehmen**\n\nDann **Speichern**, **Speichern & drucken** oder **Speichern & nächster Auftrag**.',
        foto: { url: 'mehrfach/', vor: [{ klick: 'button.tile[data-go="erfassen"]' }] } },
      { titel: 'Ereignisbewältigung', text: 'Kachel **Ereignisbewältigung**: Alle Aufträge stehen in Spalten von **Offen** bis **Abgeschlossen**. Oben umschalten zwischen **Spalten** und **Karte**.\n\nEinen Auftrag antippen: Je nach Stand **Reko schicken**, **Direkt disponieren**, **Ohne Reko → Pendent** oder abschliessen. Die Farbe zeigt die Priorität.',
        foto: { url: 'mehrfach/', vor: [{ klick: 'button.tile[data-go="lage"]' }] } },
      { titel: 'Personal, Fahrzeuge und Dritte', text: 'Kachel **Personal / Fahrzeuge / Dritte**:\n\n- **Personal**: wer eingerückt, verfügbar oder im Einsatz ist. **Alle einrücken**, **Zuweisen**, **Abtreten**\n- **Fahrzeuge**: verfügbar oder im Einsatz, mit Auftrag\n- **Dritte**: Partner und Externe (Nachbarfeuerwehr, Rettungsdienst, Werkhof …) und weitere Dritte von Hand',
        foto: { url: 'mehrfach/', vor: [{ klick: 'button.tile[data-go="mittel"]' }] } },
      { titel: 'Handy der Trupps', text: 'Die Leute melden sich im Depot mit dem **Code** oder dem **QR-Code** an (Dashboard, Feld **Anmeldung im Depot**). Danach kommt der Auftrag aufs Handy.\n\nAuf dem Handy melden sie **Vor Ort**, schicken die **Lagebeurteilung** (= Reko abgeschlossen, mit **Benötigte Fahrzeuge** und **Benötigte Mittel**), können **Rückruf vom KP anfordern** und **Neuen Auftrag anfordern**.\n\nIm Dashboard erscheinen dann die Kästen **📞 Rückruf angefordert** und **Wartet auf neuen Auftrag**.',
        foto: { url: 'mehrfach/', mark: '#ciBox' } },
      { titel: 'Ausdrucke und Abschluss', text: 'Im **Zahnrad** (Einstellungen):\n\n- **Ereignisrapport (Übersicht Aufträge)**, **Journal** und **Auftragsblätter** als PDF\n- **Anderes Ereignis öffnen**\n- **Ereignis abschliessen**\n\nLäuft ein Mehrfachereignis, zeigt auch der Alarmbildschirm im Depot die Lage.' }
    ]
  },
  {
    id: 'mittel', titel: 'Mittel', app: 'Mittel', link: '../mittel/', farbe: '#00897b', svg: '<rect x="2" y="9" width="13" height="8" rx="1"/><path d="M15 12h4l3 3v2h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    kurz: 'Welche Fahrzeuge, AdF, Partner und Externe im Einsatz sind.',
    schritte: [
      { titel: 'Die Übersicht', text: 'Oben der Einsatz und drei Summen: **Eigene**, **Partner & Externe vor Ort** und **Total** (Fahrzeuge und AdF).\n\nDie gleichen Zahlen sieht man im Einsatzleiter und in der FU im Feld **Mittel**.',
        foto: { url: 'mittel/' } },
      { titel: 'Eigene Fahrzeuge und AdF', text: 'Unter **Eigene Fahrzeuge** ein Fahrzeug antippen = **im Einsatz**. Nochmals antippen = wieder verfügbar. Es bleibt aber als «war im Einsatz» gespeichert. Aus Versehen angetippt: **nicht im Einsatz gewesen**.\n\nBei **AdF** die Zahl der eingerückten Angehörigen der Feuerwehr eingeben.',
        tipp: 'Läuft ein Mehrfachereignis, führt die App Mehrfachereignisse die eigenen Fahrzeuge und AdF. In «Mittel» stehen sie dann nur zum Ansehen (blauer Kasten).' },
      { titel: 'Partner & Externe', text: 'Rechts die Gruppen **Nachbarwehren**, **Blaulicht (Rettung, Polizei)**, **Spezialisten**, **Behörden** und **Partner**. Gruppe antippen, dann den Partner antippen = vor Ort.\n\nNicht auf der Liste? Unten den Namen eintippen, die Gruppe wählen und **Hinzufügen**. Die feste Liste pflegt man in **Einstellungen › Partner & Externe**.' },
      { titel: 'Zusammenfassung', text: 'Änderungen bei den Mitteln kommen **nicht** ins Journal.\n\nDie Zusammenfassung «was im Einsatz war» gibt es als PDF im **Einsatzarchiv**.' }
    ]
  },
  {
    id: 'schicht', titel: 'Wach-/Zeitplan', app: 'Wach-/Zeitplan', link: '../schicht/', farbe: '#d96c00', svg: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    kurz: 'Zeitplan des Einsatzes mit Rapporten und Pendenzen, dazu Brandwachen planen.',
    schritte: [
      { titel: 'Zwei Teile', text: 'Oben wählt man **Zeitplan** oder **Brandwachen**. Von der FU aus öffnet der Knopf **Zeitplan** in der Schnellwahl direkt den Zeitplan.\n\nDer Zeitplan zeigt immer den offenen Einsatz, den der Einsatzleiter vorgibt. Er beginnt beim Einsatzstart und zeigt 12 Stunden. **＋ 12 Std.** verlängert ihn um 12 Stunden (auf allen Geräten gleich).' },
      { titel: 'Was von selbst erscheint', text: 'Nichts muss doppelt erfasst werden. Von selbst erscheinen:\n\n- **Rapporte** aus dem Feld «Rapporte» (▲)\n- die **Lagebeurteilung** im Führungsrhythmus\n- **Pendenzen mit Uhrzeit** (◆)\n- **Nachaufgebot** aus der Alarmstufe (▼)\n- die **Schichten der Brandwache** dieses Einsatzes\n- **Sonnenuntergang und -aufgang**, berechnet aus dem Einsatzort; die Nacht ist grau hinterlegt\n\nDie rote Linie ist **jetzt**.' },
      { titel: 'Pendenz mit Uhrzeit eintragen', text: '**＋ Pendenz**, dann **Was** wählen (z. B. Verpflegung, Medieninformation, Ablösung, Beleuchtung für die Nacht), die **Uhrzeit**, eine kurze Beschreibung und bei Bedarf **Wer**. Es ist eine normale Pendenz: Sie steht auch im Feld **Pendenzen** beim Einsatzleiter, im FU und im Journal. Umgekehrt erscheint jede Pendenz mit Zeit «bis» auf dem Zeitplan.\n\nWählt man **Rapport**, kommt er in die Rapport-Liste des Einsatzes, gleich wie im Feld «Rapporte».',
        tipp: 'Im Zeitplan eintragen braucht das Recht «Zeitplan bearbeiten» (Einstellungen › Rollen). Ansehen darf jede Rolle mit der App.' },
      { titel: 'Fällig und erledigt', text: 'Zur Uhrzeit wird eine Pendenz **gelb** («fällig»), nach 30 Minuten **rot**. Das gilt auch im Feld **Pendenzen**. Punkt antippen und **✓ Erledigt**: Abhaken gilt überall und kommt mit der echten Uhrzeit ins Journal. **Ändern / Verschieben** setzt eine neue Zeit.' },
      { titel: 'Ohne Einsatz', text: 'Ist kein Einsatz offen, kann man einen **Anlass** planen (z. B. einen Grossanlass): **＋ Neuer Anlass** mit Bezeichnung, Ort und Startzeit. Ohne Einsatz gibt es keine Journaleinträge.' },
      { titel: 'Brandwachen', text: 'Unter **Brandwachen** plant man Schichten wie bisher: Startzeit, Schichtlänge, Anzahl AdF und Endzeit. AdF trägt man von Hand ein oder lässt sie sich per **QR-Code** selbst eintragen.' }
    ]
  },
  {
    id: 'chemiewehr', titel: 'Chemiewehr', app: 'Chemiewehr', link: '../chemiewehr/', farbe: '#e07b00', svg: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    kurz: 'Dashboard bei Gefahrgut: GAMS-Checkliste, orange Tafel, Absperrung, Journal und Merkblätter.',
    schritte: [
      { titel: 'Das Dashboard', text: 'Die Chemiewehr öffnet man über die Kachel auf der Startseite oder im Einsatzleiter über **Chemiewehr** in der Schnellwahl. Oben steht dieselbe Schnellwahl wie im Einsatzleiter, damit geht es zurück oder in eine andere App.\n\nFelder: **GAMS-Checkliste**, **Gefahrgut**, **Absperrung**, **Journal** und **Merkblätter**. Anordnen wie beim Einsatzleiter.',
        foto: { url: 'chemiewehr/' } },
      { titel: 'GAMS-Checkliste', text: 'Die Checkliste nach **G**efahr erkennen, **A**bsperren, **M**enschenrettung, **S**pezialkräfte. Häkchen antippen = erledigt.\n\nDie Häkchen sind gleich wie beim Einsatzleiter und bei der FU. **Öffnen** zeigt die Liste gross.',
        foto: { url: 'chemiewehr/', mark: 'section[data-feld="gams"]' } },
      { titel: 'Gefahrgut', text: 'In die **orange Tafel** die Zahlen eintippen: oben die **Gefahrnummer**, unten die **UN-Nummer**. Die App zeigt den Stoff, die Klasse und die Hauptgefahr (Liste ADR 2025).\n\nEin **X** vor der Gefahrnummer heisst: Kein Wasser verwenden. Passt die Gefahrnummer nicht zum Stoff, erscheint ein Hinweis. **Öffnen** zeigt alles ausführlich.',
        foto: { url: 'chemiewehr/', mark: 'section[data-feld="gefahrgut"]' } },
      { titel: 'Absperrung', text: 'Im Feld **Absperrung**:\n\n- **Sperrzone zeichnen** und **Gefahrenzone zeichnen**\n- **Windrichtung** von Hand setzen (der Pfeil zeigt, wohin der Wind weht)\n- **Gefahrenradius**: Mitte antippen und Radien wählen\n\nAlles erscheint auch auf der Lagekarte und kommt ins Journal.',
        foto: { url: 'chemiewehr/', mark: 'section[data-feld="absperr"]' } },
      { titel: 'Journal und Merkblätter', text: 'Das **Journal** ist das gleiche Einsatzjournal wie beim Einsatzleiter (mit **!** und Mikrofon).\n\n**Merkblätter** kommen aus dem Wiki (Kategorie «Chemie»). Mit dem **Stern** markiert man die Merkblätter für diesen Einsatz.' }
    ]
  },
  {
    id: 'plaene', titel: 'Einsatzpläne', app: 'Einsatzpläne', link: '../plaene/', farbe: '#5b6166', svg: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    kurz: 'Objektpläne suchen, öffnen, hinzufügen und im Einsatz finden.',
    schritte: [
      { titel: 'Die Übersicht', text: 'Links die Liste der Pläne, rechts die Karte mit allen Objekten. Oben:\n\n- **Suchen** nach Objekt, Adresse oder Strasse\n- Orte: **Alle**, Altenrhein, Lutzenberg, Rheineck …\n- **Filter**: Merkmale (z. B. Schlüsselhülse, BMA, Tiefgarage, Photovoltaik), eigene Kategorien und **Arten ▾**. Der Filter gilt für Liste und Karte, **✕ Alle zeigen** hebt ihn auf.\n\nUnten links auf der Karte erklärt die **Legende**, was die Symbole bedeuten.',
        foto: { url: 'plaene/' } },
      { titel: 'Plan öffnen', text: 'Einen Plan in der Liste oder auf der Karte antippen. Es erscheinen Adresse, Distanz, Stand und Hinweise. **Plan öffnen** zeigt das PDF gross (blättern, zoomen).\n\n**‹ Alle Einsatzpläne** führt zurück zur Liste.',
        foto: { url: 'plaene/', vor: [{ klick: '#list > li:first-child' }] } },
      { titel: 'Plan hinzufügen', text: '**+ Plan hinzufügen** antippen: Name, Adresse oder Punkt auf der Karte, Kategorie und PDF wählen. Optional eine eigene Distanz.\n\nÄndern oder entfernen: Plan wählen, dann **Bearbeiten** oder **Löschen**.',
        foto: { url: 'plaene/', mark: '#bAdd' } },
      { titel: 'Im Einsatz', text: 'Liegt der Einsatzort in der Nähe eines Plans (Standard **50 m**, im Zahnrad einstellbar), erscheint auf der Startseite **Einsatzplan vorhanden**.\n\nIm Einsatzleiter stehen die Pläne im Feld **Einsatzdokumente**:\n\n- **Stern** = Favorit für diesen Einsatz\n- **＋** = Plan von Hand holen\n- **✕** = ausblenden\n\nIm Feld blättern: **˄ ˅** = Seite im PDF, **‹ ›** = nächstes PDF.\n\n**Seitlich wischen** = Seite für Seite weiter, nach der letzten Seite kommt das nächste PDF. Nach rechts wischen geht zurück. Im grossen Plan gleich.' },
      { titel: 'Offline laden', text: '**Offline laden** speichert alle Pläne auf diesem Gerät. So gehen sie auch ohne Internet.',
        foto: { url: 'plaene/', mark: '#bOff' } }
    ]
  },
  {
    id: 'einstellungen', titel: 'Einstellungen', app: 'Einstellungen', link: '../einstellungen/', farbe: '#455a64', svg: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    kurz: 'Für den Administrator: Plattform, Grunddaten, Rollen und Benutzer, Apps, Muster und Offlinemodus.',
    schritte: [
      { titel: 'Der Aufbau', text: 'Die Einstellungen sind in Ebenen aufgebaut. Jede baut auf der darüber auf:\n\n1. **Plattform**: Feuerwehr, Startseite, Hintergründe, Werkleitungen\n2. **Grunddaten**: Personen, Fahrzeuge, Geräte, Partner & Externe, Wörter fürs Mikrofon\n3. **Zugriffe**: Rollen, Benutzer\n4. **Apps**: Einstellungen der einzelnen Apps\n5. **Muster / Demo**\n6. **Dieses Gerät**: Offlinemodus',
        foto: { url: 'einstellungen/', mark: '#tabs' } },
      { titel: 'Plattform', text: '**Feuerwehr**: Name, Kurzname, Logo und Startort der Karten. Alle Apps holen sich das von hier. Dort auch die Farbe der **Prio-Meldungen** und eigene Farben für **Vermisste Personen** (Standard Rot) und **Personen gefunden** (Standard Grün), dann **Farben speichern**.\n\n**Startseite**: Welche App oben gross unter «Erstangriff» steht und welche klein in den Gruppen «Einsatz», «Führungsunterstützung» oder «Verwaltung». Einsatzleiter und Führungsunterstützung stehen immer zuoberst. Mit ▲ ▼ die Reihenfolge ändern, dann «Startseite speichern». «Standard wiederherstellen» stellt die ursprüngliche Aufteilung her.\n\n**Hintergründe**: Eure **Eigenen Bilder** für die Startseite (auf Wunsch auch in den Apps) und das Bild der Anmeldeseite. Jedes Bild bekommt einen **Titel mit Datum (Vorlagen)**, z. B. Winter oder Silvester, der jedes Jahr gilt. Pro Bild kann man ein Nachtbild dazu hochladen (**+ Nachtbild hochladen …**).\n\n**Werkleitungen**: zusätzliche Karten (Wasser / Hydranten, Gas, Abwasser …) für Lagekarte, Einsatzleiter und FU. **＋ Kartendienst** antippen, Adresse, Benutzer und Passwort eintragen, **Ebenen laden**, die Karten anhaken und **Speichern**.',
        foto: { url: 'einstellungen/', vor: [{ klick: '[data-t="allg"]' }] } },
      { titel: 'Grunddaten', text: 'Hier stehen die Listen, die alle Apps benutzen:\n\n- **Personen**: Name, Grad, Funktion, Telefon (Telefon nur für die Brandwache)\n- **Fahrzeuge**: mit Fahrzeugdaten (Masse, Gewicht, Sitzplätze) und Seitenbild\n- **Geräte**, **Partner & Externe**\n- **Wörter fürs Mikrofon**: Fachbegriffe fürs Diktat\n\n**+ Hinzufügen**, **Bearbeiten** oder **✕** zum Entfernen.\n\nBei den Personen holt **Listen importieren** ganze Listen aus Excel oder CSV (Grad, Name, Vorname, Mobilnummer). Die Datei bleibt auf dem Gerät. Wer in mehreren Listen steht, wird eine Person. Darunter stehen die **Gruppen (Übertitel)**, die auch im Schichtplan der Brandwache gelten, und die **Atemschutz-Nummern**: Wer bleibt, behält Nummer und QR-Code.',
        foto: { url: 'einstellungen/', vor: [{ klick: '[data-t="personen"]' }] } },
      { titel: 'Rollen und Logins', text: '**Rollen**: Eine Rolle legt fest, welche Apps und Rechte jemand hat (Häkchen pro App). Die Rechte setzt man einmal pro Rolle.\n\n**Logins**: Zuerst die Art wählen:\n\n- **Persönliche Logins**: eine Person, eine Rolle. Im Journal steht ihr Name.\n- **Funktionslogins**, z. B. «Materialwart»: eine Rolle, kein Auswählen. Im Journal steht der Name des Logins.\n- **Gemeinschaftslogins**, z. B. «iPads im Einsatz»: ein Konto für mehrere Geräte mit eigenen Funktionen (EL, FU 1 …). Rechts neben jeder Funktion wählt man ihre Rolle. Nach dem Anmelden wählt man die Funktion, im Journal steht die Funktion. Der **Name des Gemeinschaftslogins** dient nur zum Erkennen in der Liste.\n\nJedes Login kann man unter «Bearbeiten» sperren und wieder freigeben.\n\n**📄 Zugangsblatt**: PDF mit Logindaten, kurzer Anleitung und den Apps dieses Logins. Direkt nach dem Anlegen kommt es von selbst (mit dem Passwort). Senden: am PC «In Outlook öffnen» (E-Mail mit PDF im Anhang), auf dem iPad «Senden mit PDF».',
        tipp: 'Rollen legt nur der Administrator an. Als Administrator hat man immer alle Apps. Häkchen **Demozugang** im Login: Die Person sieht alles echt und kann alles ausprobieren, im System wird aber nichts gespeichert (nur auf ihrem Gerät, Knopf «DEMOZUGANG» oben). Mit **Keine Rolle** sieht sie alle Apps, mit einer Rolle nur deren Apps.',
        foto: { url: 'einstellungen/', vor: [{ klick: '[data-t="rollen"]' }] } },
      { titel: 'Apps, Muster und Offlinemodus', text: '**Apps**: z. B. bei der **Lagekarte** Kartenart, Rubriken, Signaturen (auch eigene als Bild) und Hilfsbilder, Führungsrhythmus und **Felder: Standard der Feuerwehr** (Anordnung für Einsatzleiter, FU-Dashboard und Chemiewehr) beim Einsatzleiter, dort auch **Einsatzleiter vor Ort** (automatischer Journaleintrag), bei der Atemschutzüberwachung **Druck und Kontrolle** (Anfangsdruck, Druckkontrolle, Rückzugsdruck, Warnsignal), **Auswahl beim Trupp** (Funkkanäle, Aufträge) und die Mayday-Checkliste (gleiche Werte wie im Zahnrad der App), beim **Maschinist** Fahrzeug am Einsatzort, **Ortung und Karte** und das Symbol auf der Karte, Alarmstufen, Standard-Distanz der Einsatzpläne.\n\n**Muster / Demo**: Beispiel-Checklisten und -Pläne, und hier startet man den **Demo-Modus**.\n\n**Offlinemodus**: welche Teile dieses Gerät für den Fall ohne Internet speichert.' }
    ]
  }
];
