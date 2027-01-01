#!/usr/bin/env node
/* App-Symbole der Feuerwehr-Apps erzeugen (Variante D, Bastian 2026-12-23):
   Hintergrund in der Kachelfarbe der App, Feuerwehrlogo grau als Wasserzeichen dahinter,
   weisses App-Symbol gross in der Mitte.

   Aufruf (im Repository-Ordner):   node tools/app-symbole.js [--uebersicht bild.png] [--nur-uebersicht]
   (--nur-uebersicht: nur das Übersichtsbild, keine App-Dateien schreiben)
   Braucht Playwright mit Chromium (im Claude-Container vorhanden).

   Quelle der Symbole: web/shared/symbole/<id>.svg (weiss, rote Akzente #c8102e, viewBox 0 0 100 100).
   Daraus entstehen pro App icon-192.png, icon-512.png, apple-touch-icon.png (Home-Bildschirm, Logo fest = web/logo.png).
   Die Kacheln auf der Startseite und in Einstellungen setzen dasselbe Bild mit HTML zusammen
   (Klasse .appico), dort kommt das Logo aus Einstellungen › Plattform.

   Beim Veröffentlichen bettet tools/symbole-einbetten.js die Symbole direkt in die Seiten ein (schneller Start).
   NEUE APP: Symbol als web/shared/symbole/<id>.svg zeichnen, Zeile unten in APPS eintragen
   (Farbe = --c der Kachel in web/start/index.html), Werkzeug laufen lassen, Kachel mit .appico bauen.
   Danach in der sw.js der geänderten Apps die Cache-Version erhöhen. */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const WEB = path.join(__dirname, '..', 'web');
// id = Symbol-Datei, c = Kachelfarbe, out = Ordner unter web/ (null = nur Kachel, kein eigenes Home-Symbol), f = Dateinamen
const STD = { 'icon-192.png': 192, 'icon-512.png': 512, 'apple-touch-icon.png': 180 };
const APPS = [
  { id: 'einsatzleiter', c: '#16181a', out: 'einsatzleiter' },
  { id: 'fu', c: '#0f5e6e', out: 'fu' },
  { id: 'checkliste', c: '#2e7d32', out: 'checkliste' },
  { id: 'asue', c: '#c8102e', out: 'asue' },
  { id: 'mehrfach', c: '#1557c0', out: 'mehrfach' },
  { id: 'lagekarte', c: '#1d7a46', out: '.', f: { 'icon-180.png': 180, 'icon-192.png': 192, 'icon-512.png': 512, 'favicon.png': 64 } },
  { id: 'kartendruck', c: '#37474f', out: null },
  { id: 'journal', c: '#7a3db8', out: 'journal' },
  { id: 'fuehrung', c: '#23407a', out: 'fuehrung' },
  { id: 'rapport', c: '#9c2a5b', out: 'rapport' },
  { id: 'mittel', c: '#1557c0', out: 'mittel' },
  { id: 'alarmstufe', c: '#d35400', out: 'alarmstufe' },
  { id: 'schicht', c: '#d96c00', out: 'schicht' },
  { id: 'schaden', c: '#0f7b8a', out: 'schaden' },
  { id: 'wasser', c: '#1565c0', out: 'wasser' },
  { id: 'bilder', c: '#b8860b', out: 'bilder' },
  { id: 'strasse', c: '#5b3a29', out: 'strasse' },
  { id: 'gefahrgut', c: '#f07d00', out: 'gefahrgut' },
  { id: 'chemiewehr', c: '#f07d00', out: 'chemiewehr' },
  { id: 'alarm', c: '#b3261e', out: 'alarm' },
  { id: 'alarmeingang', c: '#8e244d', out: 'alarmeingang' },
  { id: 'elw', c: '#2b4c7e', out: 'elw' },
  { id: 'aufgebot', c: '#d9480f', out: 'aufgebot' },
  { id: 'wiki', c: '#0f6e5c', out: 'wiki' },
  { id: 'anleitungen', c: '#1f5f8b', out: 'anleitungen' },
  { id: 'teilen', c: '#6a3fb5', out: 'teilen' },
  { id: 'route', c: '#1565c0', out: 'route' },
  { id: 'plaene', c: '#44546a', out: 'plaene' },
  { id: 'funk', c: '#4a6b0f', out: 'funk' },
  { id: 'maschinist', c: '#283593', out: 'maschinist' },
  { id: 'fahrtenbuch', c: '#2e6b3e', out: 'fahrtenbuch' },
  { id: 'material', c: '#b3541e', out: 'material' },
  { id: 'archiv', c: '#4e5d6c', out: 'archiv' },
  { id: 'meldungen', c: '#7c5c00', out: 'meldungen' },
  { id: 'einstellungen', c: '#5b6166', out: 'einstellungen' },
];

// Gleiche Masse wie .appico in web/start/index.html und web/einstellungen/index.html
const CSS = `.appico{position:relative;display:block;overflow:hidden;background:var(--c)}
.appico .wm{position:absolute;left:50%;top:-6%;height:118%;width:auto;transform:translateX(-50%);filter:grayscale(1);opacity:.28}
.appico .sym{position:absolute;left:17%;top:17%;width:66%;height:66%}`;

const data = f => 'data:' + (f.endsWith('.svg') ? 'image/svg+xml' : 'image/png') + ';base64,' + fs.readFileSync(f).toString('base64');

(async () => {
  const LOGO = data(path.join(WEB, 'logo.png'));
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const render = async (a, px) => {
    await page.setViewportSize({ width: px, height: px });
    await page.setContent(`<style>html,body{margin:0}${CSS}</style><span class="appico" style="--c:${a.c};width:${px}px;height:${px}px"><img class="wm" src="${LOGO}"><img class="sym" src="${data(path.join(WEB, 'shared/symbole', a.id + '.svg'))}"></span>`);
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
    return page.screenshot({ type: 'png', omitBackground: false });
  };
  for (const a of APPS) {
    if (!a.out || process.argv.includes('--nur-uebersicht')) continue;
    for (const [name, px] of Object.entries(a.f || STD)) {
      fs.writeFileSync(path.join(WEB, a.out, name), await render(a, px));
    }
    console.log('✓', a.id);
  }
  const i = process.argv.indexOf('--uebersicht');
  if (i > 0 && process.argv[i + 1]) {
    const cells = APPS.map(a => `<figure><span class="appico" style="--c:${a.c};width:140px;height:140px;border-radius:30px"><img class="wm" src="${LOGO}"><img class="sym" src="${data(path.join(WEB, 'shared/symbole', a.id + '.svg'))}"></span><figcaption>${a.id}</figcaption></figure>`).join('');
    await page.setViewportSize({ width: 1240, height: 400 });
    await page.setContent(`<style>body{margin:0;padding:24px;background:#efedea;font:600 15px system-ui,sans-serif;display:grid;grid-template-columns:repeat(7,1fr);gap:18px}figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:8px}${CSS}</style>${cells}`);
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode())));
    await page.screenshot({ path: process.argv[i + 1], fullPage: true });
    console.log('Übersicht:', process.argv[i + 1]);
  }
  await browser.close();
})();
