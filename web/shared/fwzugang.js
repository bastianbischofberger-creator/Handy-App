/* Zugangsblatt (Bastian 2027-01-01: «Ein Blatt PDF zum Versenden, wenn ich einen Demozugang vergebe oder ein privates Login.
   Darauf die Logindaten und eine Anleitung. Am besten beim Profil direkt anklicken zum Erstellen und PDF senden oder das Outlook öffnet»).
   Eine Seite A4 hoch: Name, Art des Logins, Adresse der Startseite + QR-Code, E-Mail, Passwort, Anleitung in Schritten,
   beim Demozugang ein Kasten mit den Regeln (türkis, wie der Knopf «DEMOZUGANG» in den Apps).

   Das Passwort ist nirgends gespeichert (Firebase gibt es nicht heraus): direkt nach dem Anlegen ist es vorbelegt,
   später trägt man es von Hand ein oder lässt das Feld leer – dann steht auf dem Blatt, dass eine E-Mail zum Passwort-Setzen kommt.

   Versenden:
   - iPad / iPhone: «Teilen» mit dem PDF als Anhang (Outlook, Mail … wählen)
   - PC: «In Outlook öffnen» = E-Mail-Datei (.eml, als Entwurf markiert) mit dem PDF als Anhang herunterladen und öffnen
   - Ausweg überall: «Nur E-Mail öffnen» (mailto mit Text, das PDF wird heruntergeladen und von Hand angehängt)

   FWZugang.pdf(b, o)    → jsPDF-Dokument   b = { name, email, art: 'person'|'funktion'|'gemeinschaft', demozugang, pw, apps: [{ name, text }] }
   FWZugang.apps(ids)    → [{ id, name, text }] in der Reihenfolge von FWZugriff.APPS (mit kurzer Erklärung aus KURZ)
                                             o = { org, url, admin, logo }
   FWZugang.oeffnen(b, o) → Dialog          o zusätzlich: { pw (vorbelegt), passwortMail: async email => {} (oder null im Demo) } */
(function () {
'use strict';
if (window.FWZugang) return;
const me = document.currentScript;
const base = me && me.src ? me.src : location.href;
const JSPDF = new URL('../journal/vendor/jspdf.umd.min.js', base).href, QR = new URL('../vendor/qrcode-generator/qrcode.js', base).href;
const load = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Modul nicht geladen')); document.head.appendChild(s); });
const need = async () => { if (!window.jspdf) await load(JSPDF); if (!window.qrcode) await load(QR); };
const pad = n => String(n).padStart(2, '0');
const dmy = t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
const clean = s => String(s ?? '').replace(/[–—−]/g, '-').replace(/[«»„“”]/g, '"').replace(/[‘’]/g, "'").replace(/·/g, '-').replace(/→/g, '->').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ART = { person: 'Persönliches Login', funktion: 'Funktionslogin', gemeinschaft: 'Gemeinschaftslogin' };
const titel = b => b.demozugang ? 'Demozugang' : ART[b.art] || ART.person;
const vorname = b => b.art === 'person' || !b.art ? String(b.name || '').trim().split(/\s+/)[0] || '' : '';
const startUrl = () => new URL('../start/', base).href;
const orgName = () => { try { return window.FWPlattform ? FWPlattform.name() : 'Feuerwehr'; } catch (e) { return 'Feuerwehr'; } };
const dateiName = b => 'Zugang_' + (String(b.name || b.email || 'Login').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'Login') + '.pdf';

function logoBild() {
  try { const l = window.FWPlattform && FWPlattform.logo(); if (l && /^data:image\/(png|jpe?g)/.test(l)) return l; } catch (e) {}
  try { const i = document.querySelector('img[data-fw-logo]'); if (!i || !i.complete || !i.naturalWidth) return null;
    const cv = document.createElement('canvas'); cv.width = i.naturalWidth; cv.height = i.naturalHeight; cv.getContext('2d').drawImage(i, 0, 0); return cv.toDataURL('image/png'); } catch (e) { return null; }
}

/* ---------- Anleitung (kurz – Details stehen in der App «Anleitungen», Bastian 2027-01-01) ---------- */
function schritte(b) {
  const L = [
    ['Öffnen', 'Den Link oben öffnen (iPhone / iPad: Safari, PC: Chrome oder Edge) oder den QR-Code mit der Kamera scannen.'],
    ['Aufs iPhone / iPad legen', 'In Safari «Teilen» (Viereck mit Pfeil) > «Zum Home-Bildschirm» > «Hinzufügen». Danach immer über dieses Symbol öffnen.'],
    ['Anmelden', 'E-Mail und Passwort eingeben, «Anmelden». Einmal anmelden gilt für alle Apps auf diesem Gerät.'
      + (b.art === 'gemeinschaft' ? ' Danach die eigene Funktion antippen (z. B. EL oder FU 1).' : '')]
  ];
  // Demo-Einsätze (Bastian 2027-01-01): Startseite «+ Einsatz auslösen» > «Demo». Im Demozugang immer nur auf diesem Gerät (fwdemo.js),
  // sonst wählbar, «Nur dieses Gerät» ist vorgewählt
  L.push(['Demo-Einsatz ausprobieren', b.demozugang
    ? 'Startseite oben «+ Einsatz auslösen» > «Demo» > «Demo starten». Alle Apps zeigen dann Beispielfälle, nur auf deinem Gerät. Beenden: oben «DEMO beenden».'
    : 'Startseite oben «+ Einsatz auslösen» > «Demo» > «Demo starten». Vorgewählt ist «Nur dieses Gerät». «Alle Geräte» würde die Demo auf allen angemeldeten Geräten starten. Beenden: oben «DEMO beenden».']);
  L.push(['Hilfe', 'Die Kachel «Anleitungen» erklärt jede App Schritt für Schritt. Passwort vergessen: beim Administrator melden, du bekommst eine E-Mail zum neuen Passwort.']);
  return L;
}
/* Kurze Erklärung pro App: was sie macht und die wichtigsten Funktionen (Bastian 2027-01-01: «kurze Erklärung zu den Apps darf rein … und Funktionen») */
const KURZ = {
  einsatzleiter: 'Übersicht für den Einsatzleiter: Einsatzdaten, Karte, Journal, Checklisten, Pläne, Absprachepunkte, Rapporte.',
  fu: 'Dashboard der Führungsunterstützung: Journal, Lage, Mittel, Pendenzen, Rapporte und Namen zu Funktionen.',
  checkliste: 'Checklisten zum Abhaken im Einsatz, nach Stichwort.',
  asue: 'Atemschutztrupps überwachen: Zeiten, Druck, Aufträge, Gebäude, Atemschutznotfall (Mayday).',
  mehrfach: 'Viele Einsätze gleichzeitig (z. B. Unwetter): Aufträge erfassen, verteilen, Status und Journal.',
  lagekarte: 'Lageskizze auf der Karte: Signaturen, Fahrzeuge, Zonen einzeichnen, teilen und drucken (A1).',
  journal: 'Einträge schreiben oder diktieren, Prio markieren, als PDF.',
  mittel: 'Welche Fahrzeuge, Leute und Partner im Einsatz sind; abhaken und eintragen.',
  alarmstufe: 'Alarmstufe erhöhen und nachalarmieren, «vor Ort» und «abbestellt» eintragen.',
  fuehrung: 'Führungsstruktur als Organigramm, Führungswechsel erfassen, drucken.',
  rapport: 'Absprache- und Lagerapport vorbereiten und auf dem ELW-Bildschirm zeigen.',
  elw: 'Einsatzdisplay für den Bildschirm im ELW einstellen.',
  funk: 'Funkkanäle (Polycom, Florian-Funk) nachschauen und eintragen.',
  fahrtenbuch: 'Fahrten pro Fahrzeug erfassen (auch per QR im Fahrzeug), Auswertungen.',
  material: 'Schäden und Verluste an Material melden (per QR), QR-Etiketten drucken.',
  schicht: 'Zeitachse für den Einsatz und Brandwachen planen.',
  schaden: 'Schaden erfassen und melden.',
  wasser: 'Wassertransport planen und berechnen.',
  maschinist: 'Handy im Fahrzeug: Status melden, Beladeplan, Checklisten, Navi.',
  bilder: 'Fotos und Videos zum Einsatz hochladen und ansehen.',
  strasse: 'Vorgehen am Fahrzeug, Rettungskarten (Euro Rescue).',
  gefahrgut: 'Gefahrgut nachschlagen, GAMS-Checkliste, Merkblätter.',
  alarm: 'Alarmdisplay für den Bildschirm im Magazin.',
  aufgebot: 'Aufgebot aufs Handy schicken und Rückmeldungen sehen.',
  wiki: 'Reglemente, Merkblätter und Dokumente der Feuerwehr, mit Suche.',
  anleitungen: 'Bedienungsanleitungen zu allen Apps, mit Bildern.',
  teilen: 'Einsatzdaten per Link oder QR mit Partnern teilen.',
  route: 'Route und Strassensperren auf der Karte.',
  plaene: 'Einsatzpläne der Objekte ansehen und verwalten.',
  archiv: 'Abgeschlossene Einsätze ansehen, herunterladen und archivieren.',
  meldungen: 'Deine Meldungen (Fehler, Ideen) an den Administrator ansehen.',
  alarmeingang: 'Alarm-E-Mails der Alarmzentrale ansehen.',
  einstellungen: 'Grunddaten, Rollen, Logins und Einstellungen aller Apps.'
};
const DEMO_TEXT = [
  'Du siehst alles echt und darfst alles ausprobieren, auch die Einstellungen.',
  'Im System wird nichts gespeichert: Deine Änderungen bleiben nur auf deinem Gerät. Die echten Daten der Feuerwehr bleiben unverändert.',
  'Du erkennst den Demozugang am Knopf «DEMOZUGANG» oben. Dort löscht «Meine Änderungen löschen» alles, was du ausprobiert hast.'
];
// Rückmeldungen ausdrücklich erwünscht, nur beim Demozugang (Bastian 2027-01-01); persönliche Logins haben den Knopf «Meldung» nicht immer
const RUECK_TEXT = 'Bitte teste die Apps und melde alles, was dir auffällt: Fehler, Unklares, Ideen. Dazu oben in jeder App auf «Meldung» tippen, die Stelle einzeichnen und kurz beschreiben. Die Meldung kommt direkt beim Administrator an.';

/* ---------- PDF ---------- */
function pdf(b, o) {
  o = o || {};
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = 210, H = 297, X = 16, CW = W - 2 * X;
  const RED = '#c8102e', BLUE = '#1557c0', GREY = '#5b6166', INK = '#16181a', LINE = '#c9ccd0', TUR = '#0e7490';
  const font = (size, st, col) => { doc.setFont(st === 'm' ? 'courier' : 'helvetica', st === 'm' ? 'bold' : st === 'i' ? 'italic' : st ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(col || INK); };
  const T = (t, x, y, size, st, col, opt) => { font(size, st, col); doc.text(clean(t), x, y, Object.assign({ baseline: 'top' }, opt || {})); };
  const wrap = (t, w, size, st) => { font(size, st); return doc.splitTextToSize(clean(t), w); };
  const org = o.org || orgName(), url = o.url || startUrl(), dz = !!b.demozugang;

  // Kopfband
  doc.setFillColor(RED); doc.rect(0, 0, W, 22, 'F');
  const logo = o.logo || logoBild(); let tx = X; if (logo) { try { doc.addImage(logo, /jpe?g/.test(logo.slice(0, 20)) ? 'JPEG' : 'PNG', X, 3, 15, 15.6); tx = X + 19; } catch (e) {} }
  T('Zugangsblatt', tx, 4.2, 18, 1, '#ffffff');
  T(org, tx, 12.8, 9.5, 0, '#ffffff');
  T('VERTRAULICH', W - X, 5, 9, 1, '#ffffff', { align: 'right' });
  T(dmy(Date.now()), W - X, 11, 11, 1, '#ffffff', { align: 'right' });

  // Name + Art
  let y = 30;
  const nl = wrap(b.name || b.email || 'Login', CW - 50, 22, 1).slice(0, 2);
  font(22, 1); doc.text(nl, X, y, { baseline: 'top', lineHeightFactor: 1.1 });
  const aw = dz ? 44 : 50, ax = W - X - aw, col = dz ? TUR : BLUE;
  doc.setDrawColor(col); doc.setLineWidth(.9); doc.roundedRect(ax, y - .5, aw, 10, 2, 2, 'S');
  T(titel(b).toUpperCase(), ax + aw / 2, y + 2.2, dz ? 12 : 9.5, 1, col, { align: 'center' });
  y += nl.length * 9 + 3;
  T(dz ? 'Dein Demozugang für die Apps der ' + org : (b.art === 'person' || !b.art ? 'Dein persönliches Login für die Apps der ' : 'Login für die Apps der ') + org, X, y, 11, 0, GREY);
  y += 9;

  // Logindaten + QR
  const bh = 58; doc.setDrawColor(LINE); doc.setLineWidth(.4); doc.setFillColor('#f6f7f8'); doc.roundedRect(X, y, CW, bh, 3, 3, 'FD');
  T('LOGINDATEN', X + 6, y + 5, 9, 1, BLUE);
  const lab = (t, yy) => T(t.toUpperCase(), X + 6, yy, 7, 1, GREY);
  const qs = 44, qx = W - X - qs - 6, fw = qx - X - 14;
  lab('Adresse (Startseite)', y + 13); const ul = wrap(url, fw, 10.5, 1).slice(0, 2); font(10.5, 1, BLUE); doc.text(ul, X + 6, y + 17, { baseline: 'top' });
  try { doc.link(X + 6, y + 16.5, fw, ul.length * 4.6, { url }); } catch (e) {}
  lab('E-Mail (Benutzername)', y + 28); T(b.email || '', X + 6, y + 32, 12.5, 1);
  lab('Passwort', y + 42);
  if (b.pw) T(b.pw, X + 6, y + 46, 14, 'm');
  else { const pl = wrap('Kommt mit einer separaten E-Mail «Passwort setzen» (Absender noreply, evtl. im Spam nachschauen). Den Link darin öffnen und ein eigenes Passwort wählen.', fw, 10, 0); font(10, 0, INK); doc.text(pl, X + 6, y + 46, { baseline: 'top' }); }
  // QR-Code direkt als Quadrate (keine Grafik nötig)
  try { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(), m = qs / n;
    doc.setFillColor('#ffffff'); doc.rect(qx - 2, y + 4, qs + 4, qs + 4, 'F'); doc.setFillColor(INK);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(qx + c * m, y + 6 + r * m, m + .02, m + .02, 'F');
    T('Mit der Kamera scannen', qx + qs / 2, y + qs + 8.5, 7.5, 0, GREY, { align: 'center' });
  } catch (e) {}
  y += bh + 9;

  // Rückmeldung erwünscht (Demozugang), gut sichtbar gleich unter den Logindaten
  if (dz) {
    const rl = wrap(RUECK_TEXT, CW - 12, 10.5, 0), rh = 14 + rl.length * 4.6;
    doc.setDrawColor(RED); doc.setLineWidth(1); doc.setFillColor('#fff4f5'); doc.roundedRect(X, y, CW, rh, 3, 3, 'FD');
    T('DEINE RÜCKMELDUNG IST ERWÜNSCHT: KNOPF «MELDUNG»', X + 6, y + 5, 10.5, 1, RED);
    font(10.5, 0, INK); doc.text(rl, X + 6, y + 11.5, { baseline: 'top', lineHeightFactor: 1.25 });
    y += rh + 8;
  }

  // Anleitung
  T('SO GEHT\'S', X, y, 9, 1, BLUE); y += 6;
  schritte(b).forEach(([h, t], i) => {
    const tl = wrap(t, CW - 12, 10.5, 0);
    doc.setFillColor(RED); doc.circle(X + 3.2, y + 3.1, 3.2, 'F'); T(String(i + 1), X + 3.2, y + 1.1, 9.5, 1, '#ffffff', { align: 'center' });
    T(h, X + 10, y, 11.5, 1); font(10.5, 0, INK); doc.text(tl, X + 10, y + 5.6, { baseline: 'top', lineHeightFactor: 1.25 });
    y += 6 + tl.length * 4.6 + 3.5;
  });

  // Seitenumbruch, falls nötig
  const platz = h => { if (y + h > H - 24) { fuss(); doc.addPage(); y = 18; } };
  const fuss = () => { doc.setDrawColor(LINE); doc.setLineWidth(.3); doc.line(X, H - 20, W - X, H - 20);
    T('Bitte vertraulich behandeln: E-Mail und Passwort nicht weitergeben. Das Login gilt nur für dich.', X, H - 17, 9, 1, INK);
    T('Fragen: ' + (o.admin || 'Administrator') + '   -   erstellt am ' + dmy(Date.now()), X, H - 12, 8.5, 0, GREY); };

  // Demozugang
  if (dz) {
    y += 2;
    const Ls = DEMO_TEXT.map(t => wrap(t, CW - 16, 10.5, 0)), hh = 13 + Ls.reduce((s, l) => s + l.length * 4.6 + 2, 0);
    platz(hh);
    doc.setDrawColor(TUR); doc.setLineWidth(1); doc.setFillColor('#ecf7f9'); doc.roundedRect(X, y, CW, hh, 3, 3, 'FD');
    T('DEMOZUGANG: DAS GILT FÜR DICH', X + 6, y + 5, 9.5, 1, TUR);
    let yy = y + 12;
    Ls.forEach(l => { doc.setFillColor(TUR); doc.circle(X + 7.5, yy + 2, .9, 'F'); font(10.5, 0, INK); doc.text(l, X + 10.5, yy, { baseline: 'top', lineHeightFactor: 1.25 }); yy += l.length * 4.6 + 2; });
    y += hh + 4;
  }

  // Apps dieses Logins, je eine kurze Zeile
  const A = (b.apps || []).filter(a => a && a.name);
  if (A.length) {
    platz(20); y += 2;
    T(A.length > 1 ? 'DEINE APPS' : 'DEINE APP', X, y, 9, 1, BLUE); y += 6;
    A.forEach(a => {
      const nl = wrap(a.name, 48, 9, 1), tl = wrap(a.text || '', CW - 52, 9, 0), hh = Math.max(nl.length, tl.length, 1) * 3.6 + 1.7;
      platz(hh);
      font(9, 1, INK); doc.text(nl, X, y, { baseline: 'top', lineHeightFactor: 1.15 });
      font(9, 0, INK); doc.text(tl, X + 52, y, { baseline: 'top', lineHeightFactor: 1.15 });
      y += hh; doc.setDrawColor('#e3e5e8'); doc.setLineWidth(.2); doc.line(X, y - 1, W - X, y - 1);
    });
  }
  fuss();
  return doc;
}

/* ---------- Versenden ---------- */
function mailText(b, o) {
  const v = vorname(b), org = o.org || orgName(), url = o.url || startUrl();
  return (v ? 'Hallo ' + v : 'Hallo') + ',\n\n'
    + (b.demozugang ? 'du hast einen Demozugang für die Apps der ' + org + ' bekommen. Du kannst alles echt ansehen und ausprobieren, im System wird nichts gespeichert.'
      : 'du hast ein Login für die Apps der ' + org + ' bekommen.')
    + '\n\nIm Anhang ist das Zugangsblatt mit deinen Logindaten und einer kurzen Anleitung.'
    + (b.pw ? '' : '\nDein Passwort setzt du selbst: Dazu bekommst du eine separate E-Mail «Passwort setzen» (Absender noreply). Falls sie nicht ankommt, bitte im Spam nachschauen.')
    + (b.demozugang ? '\n\nDeine Rückmeldung ist sehr erwünscht: Fehler, Unklares oder Ideen bitte direkt in der App über den Knopf «Meldung» oben melden. Die Meldung kommt direkt bei mir an.' : '')
    + '\n\nStartseite: ' + url + '\n\nBitte das Blatt vertraulich behandeln.\n\nFreundliche Grüsse';
}
const betreff = b => (b.demozugang ? 'Dein Demozugang' : 'Dein Login') + ' – ' + orgName();
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const wrap76 = s => s.replace(/.{1,76}/g, '$&\r\n');
function eml(b, o, pdfBytes) {
  let bin = ''; const u8 = new Uint8Array(pdfBytes); for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  const bd = 'fwz' + Math.random().toString(36).slice(2), fn = dateiName(b);
  return ['X-Unsent: 1', 'To: ' + String(b.email || '').replace(/[\r\n<>]/g, ''), 'Subject: =?UTF-8?B?' + b64(betreff(b)) + '?=', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + bd + '"', '',
    '--' + bd, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', wrap76(b64(mailText(b, o).replace(/\n/g, '\r\n'))),
    '--' + bd, 'Content-Type: application/pdf; name="' + fn + '"', 'Content-Transfer-Encoding: base64', 'Content-Disposition: attachment; filename="' + fn + '"', '', wrap76(btoa(bin)),
    '--' + bd + '--', ''].join('\r\n');
}
function laden(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
const mobil = () => /iPad|iPhone|iPod|Android/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/* ---------- Dialog ---------- */
const CSS = `#fwZgD{max-width:min(560px,calc(100vw - 20px))}#fwZgD .zgk{border:1px solid var(--line,#ccc);border-radius:12px;padding:10px 12px;margin:0 0 10px}#fwZgD .zgk b{font-size:17px}#fwZgD .zgk small{display:block;color:var(--mute,#666)}
#fwZgD .zgb{display:flex;flex-direction:column;gap:8px;margin:12px 0 0}#fwZgD .zgb button{margin:0;min-height:48px;font-weight:700}#fwZgD .zgl{background:none;border:0;color:var(--mute,#666);text-decoration:underline;min-height:36px!important;font-weight:600!important}
#fwZgD .zgi{font-size:13.5px;color:var(--mute,#666);margin:4px 0 8px}#fwZgD .zgm{min-height:1.2em;font-weight:600;margin:8px 0 0}#fwZgD input[name=zpw]{font-family:ui-monospace,Consolas,monospace}`;
function oeffnen(b, o) {
  o = o || {};
  if (!document.getElementById('fwZgCss')) { const s = document.createElement('style'); s.id = 'fwZgCss'; s.textContent = CSS; document.head.appendChild(s); }
  let d = document.getElementById('fwZgD'); if (d) d.remove();
  d = document.createElement('dialog'); d.id = 'fwZgD';
  const teilen = mobil() && navigator.canShare && (() => { try { return navigator.canShare({ files: [new File([''], 'x.pdf', { type: 'application/pdf' })] }); } catch (e) { return false; } })();
  d.innerHTML = `<form method="dialog" autocomplete="off"><h2>Zugangsblatt</h2>
    <div class="zgk"><b>${esc(b.name || b.email)}</b><small>${esc(b.email)} · ${esc(titel(b))}</small></div>
    <label>Passwort auf dem Blatt<input name="zpw" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" value="${esc(o.pw || '')}" placeholder="leer lassen = Person setzt es selbst per E-Mail"></label>
    <p class="zgi">${o.pw ? 'Das Passwort von eben ist eingetragen.' : 'Das Passwort ist nirgends gespeichert. Trag es ein, wenn du es weisst. Sonst leer lassen: Auf dem Blatt steht dann, dass eine E-Mail zum Passwort-Setzen kommt.'}</p>
    <label class="chk" data-zrs ${o.pw ? 'hidden' : ''}><input type="checkbox" name="zrs" ${o.passwortMail ? 'checked' : 'disabled'}> <span>Beim Senden die E-Mail «Passwort setzen» mitschicken${o.passwortMail ? '' : ' (im Demo nicht möglich)'}</span></label>
    <div class="zgb">
      ${teilen ? '<button type="button" class="pri" data-z="teilen">✉ Senden mit PDF (Outlook, Mail …)</button>' : '<button type="button" class="pri" data-z="eml">✉ In Outlook öffnen (mit PDF)</button>'}
      <button type="button" data-z="pdf">📄 PDF ansehen / herunterladen</button>
      <button type="button" class="zgl" data-z="mailto">Nur E-Mail-Programm öffnen (PDF selbst anhängen)</button>
    </div>
    <p class="zgi" data-z-hilfe>${teilen ? 'Beim Senden das Outlook-Symbol wählen. Das PDF ist schon angehängt.' : 'Outlook: Die heruntergeladene E-Mail-Datei öffnen (unten im Browser oder im Ordner Downloads). Sie ist fertig mit dem PDF im Anhang, nur noch «Senden».'}</p>
    <p class="zgm" data-zmsg></p>
    <div class="dbtn"><button value="cancel">Schliessen</button></div></form>`;
  document.body.appendChild(d);
  const f = d.querySelector('form'), m = d.querySelector('[data-zmsg]'), say = (t, bad) => { m.textContent = t; m.style.color = bad ? 'var(--red,#c8102e)' : ''; };
  const pwF = f.elements.zpw, rsL = d.querySelector('[data-zrs]');
  pwF.addEventListener('input', () => { rsL.hidden = !!pwF.value.trim(); });
  const daten = () => ({ ...b, pw: pwF.value.trim() });
  const bauen = async () => { await need(); const x = daten(); const doc = pdf(x, o); return { x, doc, bytes: doc.output('arraybuffer') }; };
  const resetMail = async x => { if (x.pw || !f.elements.zrs.checked || !o.passwortMail) return ''; try { await o.passwortMail(x.email); return ' Die E-Mail «Passwort setzen» ist unterwegs.'; } catch (e) { return ' Die E-Mail «Passwort setzen» ging nicht – bitte über «Passwort-Mail» nochmals.'; } };
  d.addEventListener('click', async e => {
    const k = e.target.closest('[data-z]'); if (!k) return;
    const was = k.dataset.z; k.disabled = true; say('PDF wird erstellt …');
    try {
      const { x, doc, bytes } = await bauen(), fn = dateiName(x), blob = new Blob([bytes], { type: 'application/pdf' });
      if (was === 'pdf') { if (mobil()) { const w = window.open(URL.createObjectURL(blob), '_blank'); if (!w) laden(blob, fn); } else laden(blob, fn); say('PDF erstellt.'); }
      else if (was === 'teilen') {
        try { await navigator.share({ files: [new File([blob], fn, { type: 'application/pdf' })], title: betreff(x), text: mailText(x, o) }); say('Geteilt.' + await resetMail(x)); }
        catch (er) { say(er && er.name === 'AbortError' ? 'Abgebrochen.' : 'Teilen ging nicht. Bitte «PDF ansehen» und von Hand senden.', er && er.name !== 'AbortError'); }
      } else if (was === 'eml') {
        laden(new Blob([eml(x, o, bytes)], { type: 'message/rfc822' }), fn.replace(/\.pdf$/, '.eml'));
        say('E-Mail-Datei heruntergeladen: öffnen, dann in Outlook «Senden».' + await resetMail(x));
      } else if (was === 'mailto') {
        laden(blob, fn);
        location.href = 'mailto:' + encodeURIComponent(x.email) + '?subject=' + encodeURIComponent(betreff(x)) + '&body=' + encodeURIComponent(mailText(x, o));
        say('PDF heruntergeladen. Im E-Mail-Programm als Anhang hinzufügen (Ordner Downloads).' + await resetMail(x));
      }
    } catch (er) { say('Fehler: ' + (er && er.message || er), true); }
    finally { k.disabled = false; }
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
}
function apps(ids) {
  const L = window.FWZugriff && Array.isArray(FWZugriff.APPS) ? FWZugriff.APPS : [], set = new Set(ids || []);
  return L.filter(a => set.has(a.id)).map(a => ({ id: a.id, name: String(a.name || a.id).replace(/\s*\(.*\)$/, '') || a.name, text: KURZ[a.id] || '' }));
}
window.FWZugang = { pdf, oeffnen, mailText, schritte, apps, KURZ };
})();
