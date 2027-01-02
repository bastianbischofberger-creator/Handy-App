/* Schnellwahl-Leiste für den Einsatz – Feuerwehr RTL.
   Im Einsatzleiter steht oben immer eine Leiste mit den wichtigsten Apps. Wer vom Einsatzleiter aus in eine andere App
   wechselt, behält die Leiste dort ebenfalls (Merker «fw-el» in sessionStorage, gilt nur in diesem Fenster).
   Auf der Startseite endet der Einsatz-Modus wieder (Merker wird gelöscht).
   Es erscheinen nur Apps, die die Rolle öffnen darf (FWZugriff.allows, wie die Kacheln der Startseite).
   Einbinden (nach fwzugriff.js):  <script src="../shared/fwschnell.js?v=22" data-app="journal" defer></script>
   Die Leiste kommt in den roten Kopf (header.top / .dTop), immer als eigene Zeile unter Logo und Titel
   (in jeder App gleich); hat sie nicht Platz, wischt man sie zur Seite.
   Lagekarte und Journal öffnen mit «#einsatz» direkt die Skizze bzw. das Journal des aktiven Einsatzes (fw-einsatz);
   Atemschutz und Bilder öffnen den aktiven Einsatz ohnehin von selbst. In der Kartenansicht der Lagekarte
   (ohne roten Kopf) liegt sie als schmaler roter Streifen oben über der Karte. */
(function () {
  'use strict';
  const me = document.currentScript;
  const APP = (me && me.dataset.app) || '';
  const KEY = 'fw-el';
  const ss = { get() { try { return sessionStorage.getItem(KEY); } catch (e) { return null; } },
    set(v) { try { if (v) sessionStorage.setItem(KEY, v === 'fu' ? 'fu' : '1'); else sessionStorage.removeItem(KEY); } catch (e) {} } };
  // Mayday-Fenster (shared/fwmayday.js): in jeder App des Einsatzes und auf der Startseite, nicht in der Atemschutzüberwachung selbst
  if (!(window.LAGE_CFG && window.LAGE_CFG.privat) && APP !== 'asue') {
    const go = () => { try { window.FWMayday && FWMayday.wache(APP); } catch (e) {} };
    if (window.FWMayday) go(); else { const sc = document.createElement('script'); sc.src = new URL('fwmayday.js?v=3', me && me.src ? me.src : location.href).href; sc.onload = go; document.head.appendChild(sc); }
  }
  if (APP === 'start') { ss.set(false); return; }
  if (window.LAGE_CFG && window.LAGE_CFG.privat) return; // Polizei Lagekarte: gehört nicht zur Feuerwehr
  if (APP === 'einsatzleiter') ss.set(true);
  if (APP === 'fu') ss.set('fu');   // Dashboard Führungsunterstützung: Leiste wie im Einsatzleiter («fw-el» = 'fu')
  if (!ss.get()) return;
  /* Vom FU-Dashboard aus (Bastian 2026-12-23): ohne Atemschutz; Einsatzleiter nur mit Recht auf die App Einsatzleiter.
     Gilt auch in den Apps, die man von dort aus öffnet; vom Einsatzleiter aus bleibt die Leiste vollständig. */
  const FUM = ss.get() === 'fu', OHNE = FUM ? ['asue'] : [];   // «Einsatzleiter» erscheint in der FU nur, wenn die Rolle die App Einsatzleiter hat (Bastian 2026-12-25: hin und her wechseln)

  const ROOT = new URL('../', me && me.src ? me.src : location.href).href; // Ordner web/
  const LISTE = [
    { id: 'einsatzleiter', p: 'einsatzleiter/', t: 'Einsatzleiter', i: '<path d="M3 13C3 8 5.8 5 9.5 5S16 8 16 13M1.8 13h15.4M5.5 13c0 2.8 1.8 4.5 4 4.5s4-1.7 4-4.5"/><rect x="18" y="10" width="4.5" height="11" rx="1"/><path d="M19 10V6"/>' },
    { id: 'fu', p: 'fu/', t: 'FU', i: '<rect x="3" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="4" width="8" height="4" rx="1.5"/><rect x="13" y="10" width="8" height="10" rx="1.5"/><rect x="3" y="13" width="8" height="7" rx="1.5"/>' },
    { id: 'rapport', p: 'rapport/', t: 'Rapport', i: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8M7 12l3-3 2 2 4-4"/>' },
    { id: 'lagekarte', p: '', t: 'Lagekarte', i: '<path d="M9 4 3 6.5v13L9 17l6 2.5 6-2.5v-13L15 6.5 9 4Z"/><path d="M9 4v13M15 6.5v13"/>' },
    // Kartendruck (A1-PDF, Kachel der Startseite): nur in der Leiste des FU-Dashboards (Bastian 2026-12-23), Recht wie Lagekarte
    { id: 'druck', recht: 'lagekarte', nurFu: true, p: '', h: '#druck', t: 'Kartendruck', i: '<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>' },
    // Zeit- und Schichtplanung (Zeitachse): nur in der Leiste des FU-Dashboards (Bastian 2027-01-02)
    { id: 'schicht', nurFu: true, p: 'schicht/', h: '#zeit', t: 'Zeitplanung', i: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>' },
    { id: 'asue', p: 'asue/', t: 'Atemschutz', i: '<path d="M12 2.5c5 0 8.5 3.6 8.5 8.6 0 4.4-2.9 7.9-5.9 10.4H9.4c-3-2.5-5.9-6-5.9-10.4 0-5 3.5-8.6 8.5-8.6z"/><path d="M12 5.6c3.2 0 5 1.9 5 4.5 0 2.1-1.5 3.4-3.5 3.4h-3C8.5 13.5 7 12.2 7 10.1c0-2.6 1.8-4.5 5-4.5z"/><circle cx="12" cy="17.6" r="1.6"/><path d="M3.9 8.2 1.5 6.6M20.1 8.2l2.4-1.6"/>' },
    // Mittelübersicht: öffnet die App «Mittel». Rolle ohne diese App, aber mit dem FU-Dashboard: das Fenster «Mittel»
    // (im Einsatzleiter/FU-Dashboard direkt, sonst das FU-Dashboard mit dem Feld Mittel). Das Einsatzjournal hat seit 2026-12-23 keine Mittel mehr.
    { id: 'mittel', p: 'mittel/', alt: { recht: 'fu', p: 'fu/' }, t: 'Mittel', i: '<path d="M2 7h11v9H2zM13 10h4l3 3v3h-7"/><circle cx="6" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>' },
    { id: 'journal', p: 'journal/', t: 'Journal', i: '<path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M8 8h6M8 12h6M8 16h4"/>' },
    { id: 'bilder', p: 'bilder/', t: 'Bilder', i: '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2.5h5L16 6"/>' },
    { id: 'checkliste', p: 'checkliste/', t: 'Checklisten', i: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 1.5 1.5L12 8M8 15l1.5 1.5L12 14M14 9h2.5M14 15h2.5"/>' },
    { id: 'plaene', p: 'plaene/', t: 'Pläne', i: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>' },
    { id: 'strasse', p: 'strasse/', t: 'Strassenrettung', i: '<path d="M5 16V12l2-5h10l2 5v4"/><path d="M3 16h18v3H3zM5 12h14"/><circle cx="7.5" cy="19" r="1.5"/><circle cx="16.5" cy="19" r="1.5"/>' },
    { id: 'chemiewehr', p: 'chemiewehr/', t: 'Chemiewehr', i: '<path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5M12 17.5v.01"/>' },
    { id: 'wiki', p: 'wiki/', get t() { return window.FWPlattform ? FWPlattform.wiki() : 'RTL Wiki'; }, i: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1V5Z"/><path d="M12 6v14"/>' }
  ];

  const CSS = `
.fwq-host{flex-wrap:wrap !important;padding-top:calc(6px + env(safe-area-inset-top)) !important;padding-bottom:6px !important;row-gap:6px !important}
.fwq-host > a.logo,.fwq-host > button.logo,.fwq-host > a:first-child{width:44px !important;height:44px !important}
.fwq-host h1{font-size:20px !important;line-height:1.1 !important}
.fwq-host h1 small{font-size:12.5px !important;margin-top:1px !important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fwq-host #clock,.fwq-host .clk{font-size:30px !important}
.fwq{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;flex:0 1 auto;min-width:0}
.fwq::-webkit-scrollbar{display:none}
.fwq a{flex:1 0 auto;min-width:48px;max-width:180px;height:44px;padding:3px 10px 2px;border-radius:9px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;text-decoration:none;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font:600 11.5px/1 Barlow,system-ui,sans-serif;white-space:nowrap;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.fwq a svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
@media(max-width:1000px){.fwq a{padding-left:6px;padding-right:6px}}
.fwq a:active{background:rgba(255,255,255,.3)}
.fwq a.cur{background:#fff;color:#c8102e;border-color:#fff}
.fwq a:focus-visible{outline:3px solid #f2b705;outline-offset:1px}
/* eigene Zeile unter Logo und Titel */
.fwq-host > button,.fwq-host .tb button{min-height:40px !important;padding-top:4px !important;padding-bottom:4px !important}
.fwq.zeile a{height:40px}
.fwq-host{--fwq-p:max(3vw,14px)}.dTop.fwq-host{--fwq-p:16px}
/* Breite: auf dem iPad genau so breit wie der Bildschirm (hoch und quer), auf breiteren Bildschirmen (PC) höchstens iPad-quer-breit, links */
.fwq.zeile{order:99;flex:1 0 100%;margin:0 calc(-1 * var(--fwq-p));padding:0 max(var(--fwq-p),calc(100% + var(--fwq-p) - 1110px)) 0 var(--fwq-p);max-width:none}
/* Kartenansicht der Lagekarte: eigener roter Streifen */
#fwqMap{position:fixed;z-index:1001;left:0;right:0;top:0;background:#c8102e;padding:calc(5px + env(safe-area-inset-top)) 8px 5px;box-shadow:0 1px 6px rgba(0,0,0,.3)}
#fwqMap .fwq{flex:none}
body.fwq-karte #map,body.fwq-karte #glmap{top:var(--fwq-h,54px)}
body.fwq-karte #top{top:calc(var(--fwq-h,54px) + 8px)}`;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function darf(id) {
    const Z = window.FWZugriff; if (!Z) return true;
    try { return Z.allows(Z.read(), id); } catch (e) { return true; }
  }
  const aktiv = () => { try { const e = JSON.parse(localStorage.getItem('fw-einsatz') || 'null'); return !!(e && e.bez); } catch (x) { return false; } };
  function html() {
    const da = LISTE.map(x => x.alt && !darf(x.id) && darf(x.alt.recht) ? { ...x, ...x.alt, viaAlt: true } : x).filter(x => !OHNE.includes(x.id) && (!x.nurFu || FUM) && darf(x.recht || x.id));
    // Kartendruck läuft in der Seite der Lagekarte (window.FW_DRUCK): dann ist «Kartendruck» markiert, falls in der Leiste,
    // und «Lagekarte» führt zurück zur normalen Karte (Bastian 2027-01-02)
    const druckt = APP === 'lagekarte' && !!window.FW_DRUCK, hier = druckt && da.some(x => x.id === 'druck') ? 'druck' : APP;
    return da.map(x => {
      const cur = x.id === hier, neu = x.id === 'druck' || (druckt && x.id === 'lagekarte');
      // Lagekarte und Journal: direkt den Einsatz öffnen (Skizze / Journal), statt der Übersicht
      const h = x.h || ((x.id === 'lagekarte' || x.id === 'journal') && aktiv() ? '#einsatz' : '');
      return `<a href="${esc(ROOT + x.p + h)}"${cur ? ' class="cur" aria-current="page"' : ''}${x.viaAlt ? ' data-mittel="1"' : ''}${neu ? ' data-neu="1"' : ''} title="${esc(x.t)}"><svg viewBox="0 0 24 24" aria-hidden="true">${x.i}</svg><span>${esc(x.t)}</span></a>`;
    }).join('');
  }
  const navs = [];
  function nav() {
    const n = document.createElement('nav'); n.className = 'fwq'; n.setAttribute('aria-label', 'Schnellwahl Einsatz'); navs.push(n);
    // «Mittel»: kann die App das Fenster selbst öffnen (Einsatzleiter, Journal), bleibt man in der App
    n.addEventListener('click', e => { const a = e.target.closest('a[data-mittel]'); if (!a) return; const ev = new CustomEvent('fw-mittel', { cancelable: true }); if (!window.dispatchEvent(ev)) e.preventDefault(); });
    // Zwischen Lagekarte und Kartendruck (gleiche Seite): ändert sich nur der Teil nach #, Seite neu laden (sonst passiert nichts)
    n.addEventListener('click', e => { const a = e.target.closest('a[data-neu]'); if (!a) return; const u = new URL(a.href);
      if (u.hash && u.pathname === location.pathname && u.search === location.search) { e.preventDefault(); location.hash = u.hash; location.reload(); } });
    return n;
  }
  function fill() { const h = html(); for (const n of navs) { n.innerHTML = h; n.hidden = !h; } fit(); }

  function fit() { karteHoehe(); }

  function inKopf(host) {
    if (!host || host.querySelector('.fwq')) return;
    // immer eigene Zeile direkt unter Logo und Titel – in jeder App gleich (Bastian 2026-12-22)
    const n = nav(); n.classList.add('zeile');
    host.appendChild(n); host.classList.add('fwq-host');
  }

  // Lagekarte: Kartenansicht hat keinen roten Kopf – Streifen oben, Karte rückt darunter
  let mapBar = null;
  function karteHoehe() {
    if (!mapBar) return;
    const h = mapBar.offsetHeight;
    if (h && document.body.style.getPropertyValue('--fwq-h') !== h + 'px') {
      document.body.style.setProperty('--fwq-h', h + 'px');
      window.dispatchEvent(new Event('resize')); // Leaflet passt die Kartengrösse an
    }
  }
  function karte() {
    mapBar = document.createElement('div'); mapBar.id = 'fwqMap';
    mapBar.appendChild(nav()); document.body.appendChild(mapBar);
    document.body.classList.add('fwq-karte');
    if (window.ResizeObserver) new ResizeObserver(karteHoehe).observe(mapBar);
  }

  /* Gefahrgut (Bastian 2026-12-26): keine Schnellwahl-Leiste. Wer vom Einsatzleiter (bzw. FU-Dashboard) kommt,
     bekommt nur einen kleinen Knopf «‹ Einsatzleiter» zurück; von der Startseite aus (z. B. AdF) gar nichts.
     Chemiewehr hat seit 2026-12-27 die volle Leiste wie alle Apps der Schnellwahl (Bastian: «der Kopf soll überall sein»). */
  if (APP === 'gefahrgut') {
    const zurueck = () => {
      const fu = FUM && !darf('einsatzleiter') && darf('fu'), ziel = fu ? 'fu/' : 'einsatzleiter/';
      if (!darf(fu ? 'fu' : 'einsatzleiter')) return;
      const h = document.querySelector('header.top'); if (!h || h.querySelector('.fwq-zur')) return;
      const st = document.createElement('style'); st.textContent = '.fwq-zur{flex:none;font:600 13px/1 Barlow,system-ui,sans-serif;min-height:34px;padding:3px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.6);background:rgba(255,255,255,.15);color:#fff;text-decoration:none;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}.fwq-zur:active{background:rgba(255,255,255,.3)}.fwq-zur:focus-visible{outline:3px solid #f2b705;outline-offset:1px}';
      document.head.appendChild(st);
      const a = document.createElement('a'); a.className = 'fwq-zur'; a.href = ROOT + ziel; a.textContent = '‹ ' + (fu ? 'FU' : 'Einsatzleiter');
      const logo = h.querySelector('a.logo'); if (logo) logo.after(a); else h.prepend(a);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', zurueck); else zurueck();
    window.addEventListener('fw-zugriff', zurueck);
    return;
  }

  function start() {
    const st = document.createElement('style'); st.id = 'fwqCss'; st.textContent = CSS; document.head.appendChild(st);
    // Einsatzleiter: bisherige feste Leiste ersetzen
    document.querySelectorAll('nav.quick').forEach(n => n.remove());
    document.querySelectorAll('header.top, .top, .dTop').forEach(h => { if (h.querySelector('h1')) inKopf(h); });
    if (APP === 'lagekarte' && document.getElementById('map')) karte();
    fill();
    // Rolle wird nach dem Login nachgeladen (fwzugriff.js meldet das) – dann Knöpfe neu
    window.addEventListener('fw-zugriff', fill); window.addEventListener('fw-einsatz', fill);
    window.addEventListener('fw-druck', fill); // Kartendruck aus der offenen Skizze gestartet
    window.addEventListener('storage', e => { if (e.key === 'fw-zugriff' || e.key === 'fw-rolle-wahl' || e.key === 'fw-einsatz') fill(); });
    window.addEventListener('resize', () => requestAnimationFrame(fit));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
