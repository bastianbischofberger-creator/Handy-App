/* Synchronisationsstatus im roten Kopf für Apps, die bisher keinen hatten (Strassenrettung, Chemiewehr).
   Bastian 2026-12-27: der Kopf soll in allen Apps der Schnellwahl gleich sein, mit dem Sync-Status ganz rechts (nach der Uhr).
   Legt <span class="sync" id="sync"> direkt nach #clock / .clk in header.top bzw. header.dTop (Lagekarte) an, sobald die App
   verbindet (vorher nichts, damit z. B. die Lagekarte Privat keinen falschen Status zeigt), und zeigt:
   «Startet …» → «Synchronisiert» (grün) / «Offline» / «Nicht angemeldet» (gelb) / Fehler (rot). Antippen = Fenster «Synchronisation» (fwsync.js).
   «Keine Serverantwort» setzt shared/fwfs.js selbst.
   Einbinden: <script src="../shared/fwsync.js?v=10"></script><script src="../shared/fwsynckopf.js?v=1"></script>
   Danach im eigenen Firebase-Start: FWSyncKopf.verbinde({ F, fs, Au, auth })   (Fehler: FWSyncKopf.fehler(e))
   Optional lokal: () => 'Text' – angemeldet, aber gerade nichts zu synchronisieren (grauer Punkt mit diesem Text). */
(function () {
  'use strict';
  const CSS = `
:is(.top,.dTop) .sync{order:50;flex:none;color:#fff;font:600 13.5px/1.2 Barlow,system-ui,sans-serif;padding:4px 10px;border-radius:20px;background:rgba(255,255,255,.18);white-space:nowrap;cursor:pointer}
.top > .wgAnord:not(.inq){order:48}.top > #clock{order:49}
:is(.top,.dTop) .sync::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:#bbb;vertical-align:1px}
:is(.top,.dTop) .sync.ok::before{background:#5ee08f}:is(.top,.dTop) .sync.warn::before{background:#f2b705}:is(.top,.dTop) .sync.err::before{background:#fff;outline:2px solid #000}
@media(max-width:600px){:is(.top,.dTop) .sync{font-size:0;padding:6px;line-height:0}:is(.top,.dTop) .sync::before{margin:0;width:11px;height:11px}}`;
  let el = null, ctx = null, user = null, err = '';
  function anlegen() {
    if (el) return el;
    el = document.getElementById('sync');
    if (!el) {
      const kopf = document.querySelector('header.top, header.dTop'); if (!kopf) return null;
      el = document.createElement('span'); el.className = 'sync'; el.id = 'sync'; el.textContent = 'Startet …';
      el.setAttribute('role', 'button'); el.tabIndex = 0; el.title = 'Synchronisation: antippen für Details';
      const uhr = kopf.querySelector('#clock, .clk'); if (uhr) uhr.after(el); else kopf.appendChild(el);
    }
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const tipp = () => {
      if (!ctx) return location.reload();
      if (window.FWSync) FWSync.open({ F: ctx.F, fs: ctx.fs, user: user ? user.email : '', onDone: () => { err = ''; zeigen(); } });
    };
    el.addEventListener('click', tipp);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tipp(); } });
    return el;
  }
  function zeigen() {
    if (!el && !ctx) return;   // erst anlegen, wenn die App verbindet (Lagekarte Privat/Polizei: nie)
    if (!anlegen()) return;
    if (el.textContent === 'Keine Serverantwort') return;   // gehört fwfs.js, kommt von dort wieder weg
    let c = 'ok', t = 'Synchronisiert';
    if (!ctx) { c = ''; t = 'Startet …'; }
    else if (err) { c = 'err'; t = err; }
    else if (!navigator.onLine) { c = 'warn'; t = 'Offline'; }
    else if (!user) { c = 'warn'; t = 'Nicht angemeldet'; }
    else if (ctx.lokal && ctx.lokal()) { c = ''; t = ctx.lokal(); }   // z. B. Lagekarte ohne Einsatz: Skizzen bleiben auf dem Gerät
    el.className = 'sync' + (c ? ' ' + c : ''); el.textContent = t;
  }
  function verbinde(o) {
    ctx = o || {}; anlegen(); zeigen();
    if (ctx.Au && ctx.auth) ctx.Au.onAuthStateChanged(ctx.auth, u => { user = u && !u.isAnonymous ? u : null; zeigen(); });
  }
  function fehler(e) {
    err = !e ? '' : e.code === 'permission-denied' ? 'Kein Zugriff' : 'Sync-Fehler: ' + (e.code || e.message || e);
    zeigen();
  }
  function kaputt() {   // Firebase lädt gar nicht (kein Netz beim ersten Öffnen …): antippen lädt neu
    if (!anlegen()) return; ctx = null; el.className = 'sync err'; el.textContent = 'Keine Verbindung – antippen';
  }
  addEventListener('online', zeigen); addEventListener('offline', zeigen);
  addEventListener('fw-einsatz', zeigen); addEventListener('storage', e => { if (e.key === 'fw-einsatz') zeigen(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', zeigen); else zeigen();
  window.FWSyncKopf = { verbinde, fehler, kaputt };
})();
