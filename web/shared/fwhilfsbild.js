/* Hilfsbild aus dem Wiki gross anzeigen (Bastian 2027-01-01: «Schadenplatzorganisation»).
   Das Bild liegt nur EINMAL im System: als Anhang des Wiki-Artikels mit genau diesem Titel (Gross-/Kleinschreibung,
   Leer- und Bindestriche egal). Lesen nur mit Konto (Regel wiki_artikel), darum nie im öffentlichen Repo.
   Genutzt von der Lagekarte (Optionen) und dem Feld «Absprachepunkte» im Einsatzleiter und in der FU.
   FWHilfsbild.oeffnen({ F, fs, titel, wiki: 'Pfad zur Wiki-App/' , angemeldet: true|false })
   Anzeige: Vollbild, zwei Finger = zoomen, ein Finger = verschieben, Doppeltipp = Zoom an/aus, Mausrad, + / − Knöpfe. */
(function () {
'use strict';
const nrm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const blobs = {};   // pro Artikel + Anhang nur einmal zusammensetzen

function css() {
  if (document.getElementById('fwhbCss')) return;
  const s = document.createElement('style'); s.id = 'fwhbCss';
  s.textContent = `#fwhb{position:fixed;inset:0;z-index:100000;background:#1d1f22;display:flex;flex-direction:column;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#fff}
#fwhb .hbk{display:flex;align-items:center;gap:8px;padding:calc(8px + env(safe-area-inset-top)) calc(10px + env(safe-area-inset-right)) 8px calc(12px + env(safe-area-inset-left));background:#c8102e}
#fwhb .hbk b{flex:1;font-size:19px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#fwhb button,#fwhb a.hbw{min-height:40px;min-width:40px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.55);background:rgba(255,255,255,.14);color:#fff;font:600 16px system-ui,sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
#fwhb button.hbx{font-size:20px;background:#fff;color:#c8102e;border-color:#fff}
#fwhb .hbf{flex:1;position:relative;overflow:hidden;touch-action:none;background:#fff}
#fwhb .hbf img{position:absolute;left:0;top:0;transform-origin:0 0;user-select:none;-webkit-user-select:none;-webkit-user-drag:none;max-width:none}
#fwhb .hbm{position:absolute;inset:0;display:grid;place-items:center;padding:24px;text-align:center;color:#333;font-size:17px;line-height:1.45}
#fwhb .hbm div{max-width:520px}
#fwhb .hbm ol{text-align:left;margin:10px 0 0;padding-left:22px}
#fwhb .hbh{position:absolute;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);background:rgba(0,0,0,.62);color:#fff;font-size:14px;padding:6px 12px;border-radius:999px;pointer-events:none;transition:opacity .6s;white-space:nowrap}
#fwhb [hidden]{display:none!important}
@media (max-width:520px){#fwhb .hbw{display:none!important}}`;
  document.head.appendChild(s);
}

async function artikel(F, fs, titel) {
  const C = F.collection(fs, 'wiki_artikel');
  let q; try { q = await F.getDocs(C); } catch (e) { q = await F.getDocsFromCache(C); }
  const t = nrm(titel), l = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(a => nrm(a.titel) === t);
  // Artikel mit Bild zuerst, sonst der zuletzt geänderte
  l.sort((a, b) => (!!bildAnh(b) - !!bildAnh(a)) || ((b.upd || 0) - (a.upd || 0)));
  return l[0] || null;
}
const bildAnh = a => { const x = (a && a.anh) || []; return x.find(f => /^image\//.test(f.type || '')) || x.find(f => /pdf/.test(f.type || '')) || null; };

async function datei(F, fs, a, f) {
  const k = a.id + '/' + f.id + '/' + (a.upd || 0); if (blobs[k]) return blobs[k];
  const Q = F.query(F.collection(fs, 'wiki_artikel', a.id, 'dateien'), F.where('f', '==', f.id));
  let q = null; try { q = await F.getDocsFromCache(Q); if (q.size < (f.n || 1)) q = null; } catch (e) { q = null; }
  if (!q) q = await F.getDocs(Q);
  if (q.size < (f.n || 1)) throw new Error('unvollständig');
  const b64 = q.docs.map(d => d.data()).sort((x, y) => x.i - y.i).map(x => x.d).join(''), bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return (blobs[k] = URL.createObjectURL(new Blob([u8], { type: f.type || 'image/jpeg' })));
}

function fenster(titel, wikiLink) {
  css(); schliessen();
  const d = document.createElement('div'); d.id = 'fwhb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', titel);
  d.innerHTML = `<div class="hbk"><b>${esc(titel)}</b><button type="button" data-z="-1" aria-label="Verkleinern" hidden>−</button><button type="button" data-z="1" aria-label="Vergrössern" hidden>＋</button>`
    + `${wikiLink ? `<a class="hbw" href="${esc(wikiLink)}">Im Wiki</a>` : ''}<button type="button" class="hbx" aria-label="Schliessen">✕</button></div><div class="hbf"><div class="hbm"><div>Wird geladen …</div></div></div>`;
  document.body.appendChild(d);
  d.querySelector('.hbx').onclick = schliessen;
  d._key = e => { if (e.key === 'Escape') schliessen(); };
  document.addEventListener('keydown', d._key);
  return d;
}
function schliessen() { const d = document.getElementById('fwhb'); if (!d) return; document.removeEventListener('keydown', d._key); if (d._ro) d._ro.disconnect(); d.remove(); }
function meldung(d, html) { const f = d.querySelector('.hbf'); f.innerHTML = `<div class="hbm"><div>${html}</div></div>`; }

/* Zoomen und Verschieben (eigene Gesten, die Seite selbst zoomt nicht) */
function zoomer(d, src) {
  const box = d.querySelector('.hbf'), img = new Image(); img.alt = ''; img.draggable = false;
  let s = 1, x = 0, y = 0, fit = 1, W = 0, H = 0;
  const bw = () => box.clientWidth, bh = () => box.clientHeight;
  const klemm = () => {
    const w = W * s, h = H * s;
    x = w <= bw() ? (bw() - w) / 2 : Math.min(0, Math.max(bw() - w, x));
    y = h <= bh() ? (bh() - h) / 2 : Math.min(0, Math.max(bh() - h, y));
  };
  const zeig = () => { klemm(); img.style.transform = `translate(${x}px,${y}px) scale(${s})`; };
  const einpassen = () => { fit = Math.min(bw() / W, bh() / H); s = fit; x = y = 0; zeig(); };
  const zoomUm = (ns, px, py) => { ns = Math.min(fit * 8, Math.max(fit, ns)); x = px - (px - x) * ns / s; y = py - (py - y) * ns / s; s = ns; zeig(); };
  img.onload = () => {
    W = img.naturalWidth; H = img.naturalHeight; img.style.width = W + 'px'; img.style.height = H + 'px';
    box.innerHTML = ''; box.appendChild(img); einpassen();
    const h = document.createElement('div'); h.className = 'hbh'; h.textContent = 'Zwei Finger = zoomen · Doppeltipp = vergrössern'; box.appendChild(h);
    setTimeout(() => { h.style.opacity = '0'; }, 2600);
    d.querySelectorAll('[data-z]').forEach(b => { b.hidden = false; b.onclick = () => zoomUm(s * (+b.dataset.z > 0 ? 1.6 : 1 / 1.6), bw() / 2, bh() / 2); });
    if (window.ResizeObserver) { let lw = bw(), lh = bh(); d._ro = new ResizeObserver(() => { if (bw() === lw && bh() === lh) return; const war = s <= fit * 1.01; lw = bw(); lh = bh(); if (war) einpassen(); else { fit = Math.min(bw() / W, bh() / H); zeig(); } }); d._ro.observe(box); }
  };
  img.onerror = () => meldung(d, 'Das Bild lässt sich nicht anzeigen.');
  img.src = src;
  const P = new Map(); let g = null, tap = 0, tx = 0, ty = 0;
  const pos = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const neu = () => {
    const p = [...P.values()];
    if (p.length >= 2) { const [a, b] = p; g = { two: true, d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, s0: s, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, x0: x, y0: y }; }
    else if (p.length === 1) g = { two: false, px: p[0][0], py: p[0][1], x0: x, y0: y };
    else g = null;
  };
  box.addEventListener('pointerdown', e => { if (!W) return; box.setPointerCapture && box.setPointerCapture(e.pointerId); P.set(e.pointerId, pos(e)); neu(); if (P.size === 1) { [tx, ty] = pos(e); } });
  box.addEventListener('pointermove', e => {
    if (!P.has(e.pointerId) || !g) return; P.set(e.pointerId, pos(e)); const p = [...P.values()];
    if (g.two && p.length >= 2) {
      const [a, b] = p, ns = Math.min(fit * 8, Math.max(fit, g.s0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / g.d0)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      x = mx - (g.mx - g.x0) * ns / g.s0; y = my - (g.my - g.y0) * ns / g.s0; s = ns; zeig();
    } else if (!g.two) { x = g.x0 + p[0][0] - g.px; y = g.y0 + p[0][1] - g.py; zeig(); }
  });
  const auf = e => {
    if (!P.has(e.pointerId)) return; const [ex, ey] = pos(e), war = P.size; P.delete(e.pointerId); neu();
    if (war !== 1 || e.type === 'pointercancel' || Math.hypot(ex - tx, ey - ty) > 12) { if (war > 1) tap = 0; return; }
    const now = Date.now();
    if (now - tap < 330) { tap = 0; if (s > fit * 1.05) einpassen(); else zoomUm(fit * 2.5, ex, ey); } else tap = now;
  };
  box.addEventListener('pointerup', auf); box.addEventListener('pointercancel', auf);
  box.addEventListener('wheel', e => { if (!W) return; e.preventDefault(); const [px, py] = pos(e); zoomUm(s * Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .002)), px, py); }, { passive: false });
  ['gesturestart', 'gesturechange'].forEach(t => box.addEventListener(t, e => e.preventDefault(), { passive: false }));
}

const anleitung = (titel) => `Im Wiki gibt es noch keinen Artikel «${esc(titel)}» mit Bild.<ol>
  <li>Auf der Startseite das <b>Wiki</b> öffnen.</li><li><b>+ Neuer Artikel</b>, Titel genau: <b>${esc(titel)}</b>.</li>
  <li><b>+ Anhang wählen</b> und das Bild wählen, dann <b>Speichern</b>.</li></ol><p style="margin:10px 0 0">Danach erscheint es hier automatisch.</p>`;

async function oeffnen(o) {
  const titel = o.titel || 'Schadenplatzorganisation', d = fenster(titel, null);
  if (!o.F || !o.fs || o.angemeldet === false) { meldung(d, 'Das Bild ist nur mit Anmeldung sichtbar. Bitte auf der Startseite anmelden.'); return; }
  try {
    const a = await artikel(o.F, o.fs, titel);
    if (a && o.wiki) { const k = d.querySelector('.hbk'), l = document.createElement('a'); l.className = 'hbw'; l.href = o.wiki + '#a=' + a.id; l.textContent = 'Im Wiki'; k.insertBefore(l, d.querySelector('.hbx')); }
    const f = bildAnh(a);
    if (!f) { meldung(d, anleitung(titel)); return; }
    const u = await datei(o.F, o.fs, a, f);
    if (!document.body.contains(d)) return;
    if (/pdf/.test(f.type || '')) { meldung(d, `Der Anhang ist ein PDF. <p><a href="${u}" target="_blank" rel="noopener" style="color:#c8102e;font-weight:700">PDF öffnen</a></p><p style="font-size:15px;color:#666">Tipp: als Bild (JPG/PNG) ins Wiki legen, dann lässt es sich hier direkt zoomen.</p>`); return; }
    zoomer(d, u);
  } catch (e) {
    console.warn('Hilfsbild', e);
    meldung(d, e && e.code === 'permission-denied' ? 'Kein Recht, das Wiki zu lesen. Bitte mit dem eigenen Konto anmelden.'
      : navigator.onLine === false ? 'Ohne Internet noch nicht verfügbar. Einmal mit Internet öffnen, danach geht es auch offline.' : 'Das Bild konnte nicht geladen werden. Bitte Internet prüfen.');
  }
}
window.FWHilfsbild = { oeffnen, schliessen, TITEL: 'Schadenplatzorganisation' };
})();
