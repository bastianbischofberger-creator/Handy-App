/* Telefonnummern der Personen (Bastian 2026-12-29: «In den Einstellungen, Personen, kommt einfach die Telefonnummer dazu»).
   Eigenes Dokument config/telefone { nr: { <Personen-ID>: '079 123 45 67' }, upd, by }, NICHT in config/stammdaten: die Grunddaten liegen
   auf jedem Gerät im Speicher und in vielen Apps. Gelesen nur von Einstellungen und Schichtplanung (angemeldet).
   Öffentlich (QR-Seite der Brandwache) steht höchstens die verdeckte Form FWTel.verdeckt(), z. B. «079 ••• •• 67». */
(function () {
  'use strict';
  // → '0791234567', '+4917…' oder '' (keine gültige Nummer)
  function norm(s) {
    let x = String(s || '').replace(/\(0\)/g, '').replace(/[\s().\/'’-]/g, ''); if (x.startsWith('00')) x = '+' + x.slice(2);
    if (x.startsWith('+41')) x = '0' + x.slice(3);
    return /^0\d{9}$/.test(x) || /^\+[1-9]\d{7,14}$/.test(x) ? x : '';
  }
  const fmt = s => { const x = norm(s); return x.startsWith('0') ? `${x.slice(0, 3)} ${x.slice(3, 6)} ${x.slice(6, 8)} ${x.slice(8)}` : x || String(s || ''); };
  const verdeckt = s => { const x = norm(s); return !x ? '' : x.startsWith('0') ? `${x.slice(0, 3)} ••• •• ${x.slice(-2)}` : `${x.slice(0, 3)} ••• ${x.slice(-2)}`; };
  window.FWTel = { norm, fmt, verdeckt };
})();
