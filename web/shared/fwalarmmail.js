/* Alarm-E-Mail auslesen (Bastian 2027-01-01, Thread «Alarmeingang per E-Mail vorbereiten").
   Wie die echten Alarmmails der Alarmzentrale aussehen, ist noch nicht geklärt. Darum liest dieses Modul möglichst allgemein:
   Zeilen der Form «Feldname: Wert» (auch «=» oder Tabulator), Feldnamen mit vielen üblichen Namen, dazu Koordinaten
   (WGS84, Google-Maps-Link, LV95/LV03), Zeit, Adresse mit PLZ. Sobald eine Mustermail da ist, wird nur dieses Modul angepasst
   (oder in Einstellungen der App «Alarmeingang» weitere Feldnamen eingetragen) – App und Server-Programm bleiben gleich.

   Erste echte Texte (eAlarm-App, Bastian 2027-01-01) haben KEINE Feldnamen, nur einen Satz, z. B. (erfunden, gleicher Aufbau):
     «BMA FW Musterdorf Alst 1 Hotel Sonne Seestrasse 12 https://goo.gl/maps/… 47.470000, 9.550000 47.47001,9.55012»
     «FWAR Alst 0.2 9999 Musterdorf Bachweg 7 Personenrettung, dringlich!! 47.46,9.56»
   = Stichwort (BMA, FWAR …) · optional «FW <Abteilung>» · «Alst <Stufe>» · [PLZ Ort] · [Objekt] · [Strasse Nr] · Text · Karten-Link · Koordinaten.
   Dafür gibt es lesenFrei(). Es greift, wenn die Mail keine Feldnamen hat. Bei zwei Koordinatenpaaren gilt vorerst das erste
   (welches genauer ist, ist noch offen), alle stehen in koords.

   Läuft im Browser (window.FWAlarmMail, Kachel «Alarmeingang» › Testen) und in Node (require, server/alarmeingang).

   FWAlarmMail.lesen(text, cfg, betreff)   → { felder:{stichwort, adresse, ort, objekt, zeit, bemerkung, meldender, telefon, einsatznr, alarmstufe},
                                              koord:{lat,lon,quelle}|null, zeitT:ms|null, roh:[{label,wert,feld}], fehlt:[] }
   FWAlarmMail.pruefen(mail, cfg, letzte) → { ...lesen, art, grund }
       mail = { von, betreff, text, t }   letzte = bisherige Einträge aus config/alarmeingang_log (für Folgealarme)
       art: 'einsatz' | 'unklar' (Einsatz, aber Adresse prüfen) | 'folgealarm' | 'unterdrueckt' | 'absender' (nicht erlaubt)
   cfg = config/alarmeingang { absender:[…], stichwortAus:[…], felder:{feld:[weitere Feldnamen]}, folge:{an, min} } */
(function (root) {
  'use strict';

  const FELDER = [
    { k: 'stichwort', t: 'Stichwort', n: ['Stichwort', 'Alarmstichwort', 'Einsatzstichwort', 'Einsatzart', 'Einsatztyp', 'Ereignis', 'Ereignisart', 'Meldebild', 'Alarmierung', 'Alarmtext', 'Art', 'Code'] },
    { k: 'adresse', t: 'Adresse', n: ['Adresse', 'Einsatzadresse', 'Einsatzort', 'Ereignisort', 'Strasse', 'Straße', 'Standort', 'Örtlichkeit', 'Ortlichkeit', 'Lage Ort', 'Ort'] },
    { k: 'objekt', t: 'Objekt', n: ['Objekt', 'Objektname', 'Gebäude', 'Firma', 'Liegenschaft'] },
    { k: 'zeit', t: 'Zeit', n: ['Alarmzeit', 'Zeit', 'Datum', 'Datum/Zeit', 'Eingang', 'Alarmiert', 'Meldezeit', 'Uhrzeit'] },
    { k: 'bemerkung', t: 'Bemerkung', n: ['Bemerkung', 'Bemerkungen', 'Zusatz', 'Zusatzinfo', 'Zusatzinformation', 'Info', 'Infos', 'Information', 'Hinweis', 'Hinweise', 'Lage', 'Meldung', 'Text', 'Beschreibung'] },
    { k: 'meldender', t: 'Meldender', n: ['Meldender', 'Melder', 'Meldende Person', 'Anrufer', 'Anruferin', 'Kontakt', 'Kontaktperson'] },
    { k: 'telefon', t: 'Telefon', n: ['Telefon', 'Tel', 'Tel.', 'Telefonnummer', 'Natel', 'Mobile', 'Rückruf', 'Rückrufnummer'] },
    { k: 'einsatznr', t: 'Einsatznummer', n: ['Einsatznummer', 'Einsatz-Nr', 'Einsatz Nr', 'Einsatznr', 'Ereignisnummer', 'Ereignis-Nr', 'Auftragsnummer', 'Fallnummer', 'Alarm-ID', 'Nr', 'ID'] },
    { k: 'wehr', t: 'Feuerwehr / Abteilung', n: ['Feuerwehr', 'Abteilung', 'Einheit', 'Wehr', 'Alarmierte'] },
    { k: 'alarmstufe', t: 'Alarmstufe', n: ['Alarmstufe', 'Stufe', 'Alarmgrad', 'Priorität', 'Prio'] },
    { k: 'koord', t: 'Koordinaten', n: ['Koordinaten', 'Koordinate', 'Koord', 'GPS', 'Position', 'WGS84', 'LV95', 'LV03'] }
  ];
  const WICHTIG = ['stichwort', 'adresse'];
  const norm = s => String(s || '').toLowerCase().replace(/ß/g, 'ss').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/[^a-z0-9]/g, '');
  const trim = s => String(s || '').replace(/\s+/g, ' ').trim();
  const liste = v => (Array.isArray(v) ? v : String(v || '').split(/[\n,;]+/)).map(trim).filter(Boolean);

  /* HTML-Mail → Text (für das Server-Programm, falls die Mail nur als HTML kommt) */
  function ohneHtml(h) {
    return String(h || '')
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<\/t[dh]>/gi, '\t')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* Feldname → Feld (eigene Namen aus Einstellungen zuerst) */
  function namen(cfg) {
    const extra = (cfg && cfg.felder) || {};
    const out = [];
    for (const f of FELDER) {
      for (const n of liste(extra[f.k])) out.push({ k: f.k, n: norm(n), eigen: true });
      for (const n of f.n) out.push({ k: f.k, n: norm(n) });
    }
    return out.filter(x => x.n);
  }
  function feldVon(label, N) {
    const l = norm(label); if (!l) return null;
    const hit = N.find(x => x.n === l) || N.find(x => x.n.length >= 4 && l.startsWith(x.n));
    return hit ? hit.k : null;
  }

  /* Schweizer Koordinaten LV95 → WGS84 (Näherungsformel swisstopo, genau auf ~1 m) */
  function lv95(e, n) {
    const y = (e - 2600000) / 1e6, x = (n - 1200000) / 1e6;
    const lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
    const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x * x * x;
    return { lat: +(lat * 100 / 36).toFixed(6), lon: +(lon * 100 / 36).toFixed(6) };
  }
  const inCH = p => p && p.lat > 45.7 && p.lat < 47.9 && p.lon > 5.8 && p.lon < 10.6;
  function koord(text) {
    const t = String(text || '');
    let m = t.match(/[?&](?:q|query|ll|daddr)=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/) || t.match(/@(\d{1,2}\.\d+),(\d{1,3}\.\d+)/);
    if (m) { const p = { lat: +m[1], lon: +m[2] }; if (inCH(p)) return { ...p, quelle: 'Karten-Link' }; }
    m = t.match(/(?:^|[^\d.])(4[5-7]\.\d{3,})\s*[°]?\s*[NnEe]?\s*[,/;| ]\s*(0?[5-9]\.\d{3,}|10\.\d{3,})/);
    if (m) { const p = { lat: +m[1], lon: +m[2] }; if (inCH(p)) return { ...p, quelle: 'WGS84' }; }
    const zahl = s => +String(s).replace(/['’\s]/g, '');
    m = t.match(/(?:^|\D)(2[ '’]?\d{3}[ '’]?\d{3}(?:\.\d+)?)\s*[,/;|]?\s*(1[ '’]?\d{3}[ '’]?\d{3}(?:\.\d+)?)(?!\d)/);
    if (m) { const p = lv95(zahl(m[1]), zahl(m[2])); if (inCH(p)) return { ...p, quelle: 'LV95' }; }
    m = t.match(/(?:^|\D)([4-8]\d{2}[ '’]?\d{3}(?:\.\d+)?)\s*[,/;|]\s*([0-3]?\d{2}[ '’]?\d{3}(?:\.\d+)?)(?!\d)/);
    if (m) { const p = lv95(zahl(m[1]) + 2000000, zahl(m[2]) + 1000000); if (inCH(p)) return { ...p, quelle: 'LV03' }; }
    return null;
  }

  /* alle WGS84-Paare im Text (eAlarm schreibt oft zwei: «47.482138, 9.539705 47.48214,9.539533») */
  function koords(text) {
    const out = [], re = /(?:^|[^\d.])(4[5-7]\.\d{3,})\s*,\s*(0?[5-9]\.\d{3,}|10\.\d{3,})(?![\d])/g;
    let m; while ((m = re.exec(String(text || '')))) { const p = { lat: +m[1], lon: +m[2] }; if (inCH(p)) out.push(p); }
    return out;
  }

  /* «01.01.2027 12:05», «1.1.27 12:05:30», «2027-01-01T12:05», nur «12:05» (dann Datum der Mail) */
  function zeit(s, basis) {
    const t = String(s || '');
    let m = t.match(/(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
    m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4})\D{0,12}?(\d{1,2})[:.h](\d{2})(?:[:.](\d{2}))?/);
    if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime(); }
    m = t.match(/(?:^|\D)(\d{1,2}):(\d{2})(?::(\d{2}))?(?!\d)/);
    if (m && +m[1] < 24) { const d = new Date(basis || Date.now()); d.setHours(+m[1], +m[2], +(m[3] || 0), 0); return d.getTime(); }
    return null;
  }

  const STR = /(strasse|str\.|weg|gasse|platz|rain|halde|allee|quai|ring|hof|acker|matt|feld|graben|berg|bühl|buehl|dorf|egg|steig|stutz)\s*\d+\s*[a-z]?\b/i;
  const PLZ = /\b([1-9]\d{3})\s+([A-ZÄÖÜ][\wäöüéèà.\- ]{1,40})/;

  /* Freier Text ohne Feldnamen (eAlarm) */
  const STRN = /([A-ZÄÖÜ][\wäöüéèà'’.\-]*(?:strasse|str\.|weg|gasse|platz|rain|halde|allee|quai|ring|hof|acker|matt|feld|graben|berg|bühl|buehl|dorf|egg|steig|stutz|strass))\s+(\d{1,4}\s?[a-zA-Z]?)(?![\wäöü])/i;
  const STRG = /(?:^|\s)([A-ZÄÖÜ][\wäöüéèà'’.\-]{2,}(?:\s[A-ZÄÖÜ][\wäöüéèà'’.\-]+)?)\s+(\d{1,4}[a-z]?)(?=\s|$|,)/;
  function lesenFrei(src) {
    const f = {};
    let t = ' ' + trim(src) + ' ';
    const links = t.match(/https?:\/\/\S+/g) || [];
    t = t.replace(/https?:\/\/\S+/g, ' ');
    const ks = koords(t);
    t = trim(t.replace(/(?:^|\s)4[5-7]\.\d{3,}\s*,\s*(?:0?[5-9]|10)\.\d{3,}(?=\s|$)/g, ' '));
    let vor = '', nach = t;
    const a = t.match(/^(.*?)\s*\bAlst\.?\s*(\d+(?:\.\d+)?)\b\s*(.*)$/i);
    if (a) { vor = a[1]; f.alarmstufe = 'Alst ' + a[2]; nach = a[3]; }
    else { const w = t.match(/^([A-ZÄÖÜ0-9]{2,8})\b\s*(.*)$/); if (w) { vor = w[1]; nach = w[2]; } }
    const fw = vor.match(/^(.*?)\s*\b(FW|Feuerwehr)\s+(.+)$/);
    if (fw) { if (fw[1]) f.stichwort = trim(fw[1]); f.wehr = trim(fw[2] + ' ' + fw[3]); } else if (vor) f.stichwort = trim(vor);
    const plz = nach.match(/(?:^|\s)([1-9]\d{3})\s+([A-ZÄÖÜ][\wäöüéèà\-]+(?:\s(?:am|an|im|bei)\s[A-ZÄÖÜ][\wäöü\-]+)?)/);
    if (plz) { f.ort = plz[1] + ' ' + plz[2]; nach = trim(nach.replace(plz[0], ' ')); }
    const s = nach.match(STRN) || nach.match(STRG);
    let rest = nach;
    if (s) {
      const i = nach.indexOf(s[0]), strasse = trim(s[1] + ' ' + s[2].replace(/\s+/g, ''));
      const davor = trim(nach.slice(0, i)), danach = trim(nach.slice(i + s[0].length));
      f.adresse = strasse + (f.ort ? ', ' + f.ort : '');
      if (davor) f.objekt = davor;
      rest = danach;
    } else if (f.ort) f.adresse = f.ort;
    rest = trim(rest.replace(/^[,;.\-\s]+/, ''));
    if (rest) f.bemerkung = rest;
    return { felder: f, links, koords: ks };
  }

  function lesen(text, cfg, betreff) {
    const N = namen(cfg);
    const src = /<\w+[^>]*>/.test(String(text || '')) && /<\/(p|div|td|br|table)/i.test(String(text || '')) ? ohneHtml(text) : String(text || '');
    const zeilen = src.replace(/\r/g, '').split('\n');
    const roh = [], felder = {};
    let akt = null;
    for (const z0 of zeilen) {
      const z = z0.replace(/\u00a0/g, ' ');
      if (!z.trim()) { akt = null; continue; }
      const m = z.match(/^\s*([A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß0-9.\-\/ ]{0,38}?)\s*(?::|=|\t+)\s*(.*)$/);
      const k = m ? feldVon(m[1], N) : null;
      if (m && k) {
        const e = { label: trim(m[1]), wert: trim(m[2]), feld: k };
        roh.push(e); akt = e;
        if (!felder[k]) felder[k] = e.wert; else if (e.wert && !felder[k].includes(e.wert)) felder[k] += (k === 'bemerkung' ? '\n' : ', ') + e.wert;
        continue;
      }
      if (m && !k) { roh.push({ label: trim(m[1]), wert: trim(m[2]), feld: null }); akt = null; continue; }
      // Zeile ohne Feldname: gehört zum Feld darüber (z. B. mehrzeilige Bemerkung oder «Hauptstrasse 5» + «9424 Rheineck»)
      if (akt) { const w = trim(z); akt.wert = akt.wert ? akt.wert + (akt.feld === 'bemerkung' ? '\n' : ', ') + w : w; felder[akt.feld] = felder[akt.feld] ? felder[akt.feld] + (akt.feld === 'bemerkung' ? '\n' : ', ') + w : w; }
    }
    // Keine Feldnamen (eAlarm-Text): als Satz lesen
    let frei = null;
    if (roh.filter(e => e.feld).length < 2) {
      frei = lesenFrei(src);
      for (const [k, v] of Object.entries(frei.felder)) if (!felder[k]) felder[k] = v;
    }
    // Ohne Feldnamen: Adresse aus Zeilen wie «Hauptstrasse 12» / «9424 Rheineck» erraten
    if (!felder.adresse) {
      const a = zeilen.map(trim).filter(z => z && z.length < 80 && STR.test(z) && !/https?:/i.test(z));
      if (a.length) {
        felder.adresse = a[0].replace(/^.*?:\s*/, '');
        if (!PLZ.test(felder.adresse)) { const p = zeilen.map(trim).find(z => /^[1-9]\d{3}\s+[A-ZÄÖÜ]/.test(z)); if (p) felder.adresse += ', ' + p; }
      }
    }
    if (!felder.stichwort && betreff) felder.stichwort = trim(String(betreff).replace(/^\s*((re|aw|fw|wg|fwd)\s*:\s*)+/i, ''));
    if (felder.adresse) { const p = felder.adresse.match(PLZ); if (p) felder.ort = trim(p[1] + ' ' + p[2].replace(/[,;].*$/, '')); }
    const ks = koords((felder.koord || '') + '\n' + src);
    const k = ks.length ? { ...ks[0], quelle: 'WGS84' + (ks.length > 1 ? ` (erstes von ${ks.length} Paaren)` : '') } : koord((felder.koord || '') + '\n' + src);
    const zeitT = zeit(felder.zeit, null);
    const fehlt = WICHTIG.filter(f => !felder[f]);
    const links = (src.match(/https?:\/\/[^\s<>"]+/g) || []).slice(0, 5);
    return { felder, koord: k, koords: ks, links, zeitT, roh, fehlt, frei: !!frei };
  }

  const adrKey = s => norm(String(s || '').replace(/\b[1-9]\d{3}\b/g, '')).slice(0, 40);
  function passt(von, liste0) {
    const v = String(von || '').toLowerCase();
    const mail = (v.match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/) || [''])[0];
    if (!mail) return false;
    return liste0.some(a => { a = a.toLowerCase(); return a.startsWith('@') ? mail.endsWith(a) : a.includes('@') ? mail === a : mail.endsWith('@' + a) || mail.endsWith('.' + a); });
  }

  const fx = x => (x.erg && x.erg.felder) || x.erg || {};
  // zwei Orte innert ~150 m (für Alarme ohne Adresse, nur mit Koordinaten)
  const nahe = (a, b) => Math.abs(a.lat - b.lat) < 0.00135 && Math.abs(a.lon - b.lon) < 0.002;
  function pruefen(mail, cfg, letzte) {
    cfg = cfg || {};
    const r = lesen(mail && mail.text, cfg, mail && mail.betreff);
    const abs = liste(cfg.absender);
    if (abs.length && !passt(mail && mail.von, abs)) return { ...r, art: 'absender', grund: 'Absender nicht in der Liste der erlaubten Absender' };
    const aus = liste(cfg.stichwortAus).map(s => s.toLowerCase());
    const hay = [r.felder.stichwort, mail && mail.betreff, String((mail && mail.text) || '').slice(0, 400)].join(' \n ').toLowerCase();
    const w = aus.find(s => hay.includes(s));
    if (w) return { ...r, art: 'unterdrueckt', grund: `Stichwort «${w}» eröffnet keinen Einsatz` };
    const fo = cfg.folge || {};
    if (fo.an !== false && Array.isArray(letzte)) {
      const min = Math.max(5, Math.min(1440, +fo.min || 60)), t = (mail && mail.t) || Date.now();
      const nr = norm(r.felder.einsatznr), ak = adrKey(r.felder.adresse);
      const frueher = letzte.find(x => x && (x.art === 'einsatz' || x.art === 'unklar') && x.erg && Math.abs(t - (x.gesendet || x.t || 0)) <= min * 60000 &&
        ((nr && norm(fx(x).einsatznr) === nr) || (ak && ak.length >= 6 && adrKey(fx(x).adresse) === ak) || (!ak && r.koord && x.koord && nahe(r.koord, x.koord))));
      if (frueher) return { ...r, art: 'folgealarm', grund: `Gleicher ${nr && norm(fx(frueher).einsatznr) === nr ? 'Einsatz (Nummer)' : 'Ort'} wie die Mail von ${new Date(frueher.gesendet || frueher.t).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' })}: ergänzt den Einsatz statt einen zweiten zu eröffnen`, zu: frueher.id || null };
    }
    if (!r.felder.adresse && !r.koord) return { ...r, art: 'unklar', grund: 'Keine Adresse erkannt: Einsatz mit Originaltext und «Adresse prüfen»' };
    if (!r.felder.adresse) return { ...r, art: 'einsatz', grund: 'Keine Adresse im Text: Ort aus den Koordinaten' };
    if (!r.felder.stichwort) return { ...r, art: 'unklar', grund: 'Kein Stichwort erkannt: Einsatz mit Originaltext' };
    return { ...r, art: 'einsatz', grund: 'Alles Nötige erkannt' };
  }

  const ART = {
    einsatz: { t: 'Einsatz', c: 'ok' },
    unklar: { t: 'Einsatz, Adresse prüfen', c: 'warn' },
    folgealarm: { t: 'Folgealarm', c: 'info' },
    unterdrueckt: { t: 'Kein Einsatz (Stichwort)', c: 'mute' },
    absender: { t: 'Abgelehnt (Absender)', c: 'err' }
  };

  const API = { VERSION: '1.0.0', FELDER, ART, lesen, lesenFrei, koords, pruefen, koord, zeit, ohneHtml, lv95, liste, passt };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.FWAlarmMail = API;
})(typeof window !== 'undefined' ? window : globalThis);
