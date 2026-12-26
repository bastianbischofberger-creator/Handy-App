/* Bildschirmfotos für die App «Anleitungen» (web/anleitungen) erzeugen.
   Alle Fotos kommen aus dem Demo-Modus (Beispieldaten, keine echten Namen). Was fotografiert wird, steht in
   web/anleitungen/inhalt.js bei jedem Schritt unter «foto» – so bleiben Text und Bild am selben Ort.
   Aufruf (im Ordner des Repos):  node tools/anleitungen-bilder.js [anleitung-id …]
   Braucht Node und Playwright mit Chromium. Läuft auch auf GitHub (Workflow «Anleitungen: Bilder erneuern»).
   foto: { url: 'asue/',                Seite (relativ zu web/)
           geraet: 'ipad' | 'iphone',   Standard ipad quer (1180×820)
           demo: false,                 ohne Demo-Modus (z. B. Anmeldeseite)
           demoMin: 50,                 so lange läuft der Demo-Einsatz schon (Minuten)
           vor: [ { klick: 'css' } | { warte: ms } | { js: 'code' } | { tippe: ['css', 'text'] } | { scroll: 'css' } ],
           mark: 'css' | ['css', …],    rote Markierung um diese Elemente
           ausschnitt: 'css' }          nur dieses Element fotografieren */
const path = require('path'), fs = require('fs'), http = require('http'), vm = require('vm');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', 'web');
const OUT = path.join(ROOT, 'anleitungen', 'bilder');
const GERAETE = { ipad: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1.5, hasTouch: true },
  iphone: { viewport: { width: 393, height: 760 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } };

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/json', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };
function server() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/Handy-App/, '');
      let f = path.join(ROOT, p); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
    }).listen(0, '127.0.0.1', () => res(s));
  });
}
function inhalt() {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'anleitungen', 'inhalt.js'), 'utf8'), ctx);
  return ctx.window.ANLEITUNGEN || [];
}
// Demo-Rahmen ausblenden, damit die Fotos ruhig wirken (die Beispieldaten heissen trotzdem «DEMO …»)
const CSS = '#fwDemoFrame,#fwDemoBtn,#demoHint{display:none !important} *{caret-color:transparent !important}' +
  '.fwmark{position:absolute;z-index:2147483647;pointer-events:none;border:4px solid #e4002b;border-radius:12px;box-shadow:0 0 0 3px #fff,0 0 0 7px rgba(228,0,43,.35)}';

async function foto(browser, base, a, s, nr) {
  const f = s.foto, g = GERAETE[f.geraet || 'ipad'];
  const ctx = await browser.newContext({ ...g, locale: 'de-CH', timezoneId: 'Europe/Zurich', geolocation: { latitude: 47.4655, longitude: 9.5655 }, permissions: ['geolocation'] });
  const demo = f.demo !== false, min = f.demoMin || 50;   // so viele Minuten läuft der Demo-Einsatz schon
  await ctx.addInitScript(({ demo, min }) => {
    try {
      if (demo && !localStorage.getItem('fw-demo')) {
        localStorage.setItem('fw-demo', JSON.stringify({ t0: Date.now() - min * 60000, id: 'anleit' }));
        localStorage.setItem('demo:journal-prefs', JSON.stringify({ name: 'Demo-Journalführer' }));
        localStorage.setItem('demo:asue-prefs', JSON.stringify({ dev: 'Atemschutzüberwacher' }));
        localStorage.setItem('demo:mf-prefs', JSON.stringify({ eid: 'demo-mf', view: 'dash', dev: 'Demo-KP' }));
      }
    } catch (e) {}
  }, { demo, min });
  const p = await ctx.newPage();
  // Erst die Startseite öffnen, damit der Demo-Einsatz angelegt ist
  if (demo) { await p.goto(base + 'start/'); await p.waitForTimeout(1500); }
  await p.goto(base + f.url, { waitUntil: 'load' });
  await p.addStyleTag({ content: CSS }).catch(() => {});
  await p.waitForTimeout(f.warte || 2500);
  for (const v of f.vor || []) {
    if (v.klick) await p.locator(v.klick).first().click({ timeout: 5000 });
    if (v.tippe) await p.locator(v.tippe[0]).first().fill(v.tippe[1]);
    if (v.js) await p.evaluate(v.js);
    if (v.scroll) await p.locator(v.scroll).first().scrollIntoViewIfNeeded();
    await p.waitForTimeout(v.warte || 700);
  }
  await p.addStyleTag({ content: CSS }).catch(() => {});
  const marks = [].concat(f.mark || []);
  for (const m of marks) {
    await p.evaluate(sel => {
      // erstes sichtbares Element (manche Apps haben dasselbe Element versteckt doppelt)
      const e = [...document.querySelectorAll(sel)].find(x => x.getBoundingClientRect().width > 0); if (!e) return;
      // Element in einem offenen <dialog> (oberste Ebene): Markierung in den Dialog legen, sonst liegt sie darunter
      const dlg = e.closest('dialog[open]'), r = e.getBoundingClientRect(), d = document.createElement('div'); d.className = 'fwmark';
      const o = dlg ? dlg.getBoundingClientRect() : { left: 0, top: 0 }, sl = dlg ? dlg.scrollLeft : 0, st = dlg ? dlg.scrollTop : 0;
      // ausserhalb von Dialogen fest am Bildschirm (sonst liegt die Markierung bei festen Kopfleisten/Leisten daneben)
      if (!dlg) d.style.position = 'fixed';
      Object.assign(d.style, { left: (r.left - o.left + sl - 7) + 'px', top: (r.top - o.top + st - 7) + 'px', width: (r.width + 14) + 'px', height: (r.height + 14) + 'px' });
      if (dlg && getComputedStyle(dlg).position === 'static') dlg.style.position = 'relative';
      (dlg || document.body).appendChild(d);
    }, m);
  }
  const file = path.join(OUT, `${a.id}-${nr}.jpg`);
  const opt = { path: file, type: 'jpeg', quality: 70 };
  if (f.ausschnitt) await p.locator(f.ausschnitt).first().screenshot(opt); else await p.screenshot(opt);
  await ctx.close();
  return file;
}

(async () => {
  const nur = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  const s = await server(), base = `http://127.0.0.1:${s.address().port}/`;
  const browser = await chromium.launch();
  let ok = 0, err = 0;
  for (const a of inhalt()) {
    if (nur.length && !nur.includes(a.id)) continue;
    for (let i = 0; i < (a.schritte || []).length; i++) {
      const st = a.schritte[i]; if (!st.foto) continue;
      try { const f = await foto(browser, base, a, st, i + 1); ok++; console.log('ok  ', path.basename(f)); }
      catch (e) { err++; console.log('FEHLER', a.id, i + 1, e.message.split('\n')[0]); }
    }
  }
  await browser.close(); s.close();
  console.log(`${ok} Fotos, ${err} Fehler`);
  process.exit(err ? 1 : 0);
})();
