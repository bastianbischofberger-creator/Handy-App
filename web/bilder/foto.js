/* Gemeinsame Bildfunktionen für Einsatzbilder (KP und Handy der AdF) */
(function () {
const pad = n => String(n).padStart(2, '0');
const BI = window.BI = {
  CHUNK: 700000, MAX: 1920, THUMB: 320,
  pad,
  hm: t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); },
  dmy: t => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; },
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  uid: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
  /* Foto laden, drehen gemäss Kamera, verkleinern → { full: base64-JPEG, thumb: dataURL, w, h } */
  async prepare(file) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); }); }
    const W = src.width || src.naturalWidth, H = src.height || src.naturalHeight;
    const draw = (max, q) => { const s = Math.min(1, max / Math.max(W, H)), c = document.createElement('canvas');
      c.width = Math.round(W * s); c.height = Math.round(H * s); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return { url: c.toDataURL('image/jpeg', q), w: c.width, h: c.height }; };
    let full = draw(BI.MAX, 0.82); if (full.url.length > 2600000) full = draw(1600, 0.75);
    let th = draw(BI.THUMB, 0.6); if (th.url.length > 55000) th = draw(220, 0.5);
    return { full: full.url.split(',')[1], thumb: th.url, w: full.w, h: full.h };
  },
  parts: b64 => { const p = []; for (let i = 0; i < b64.length; i += BI.CHUNK) p.push(b64.slice(i, i + BI.CHUNK)); return p; },
  /* Videos (Bastian 2026-12-24): Datei in Firebase Storage (einsatzbilder/<Einsatz>/<id>.<endung>), Eintrag in «fotos» mit typ:'video',
     Vorschaubild (thumb) und Abspiel-Link (url). Läuft erst, wenn in Firebase der Dateispeicher (Storage) eingeschaltet ist. */
  VMAX: 300 * 1024 * 1024,
  /* Schalter (Bastian 2026-12-25): solange false, sind Videos «im Aufbau» – Knopf mit 🚧, Kamera öffnet nicht.
     Erst auf true stellen, wenn Firebase Storage eingerichtet und getestet ist. */
  VIDEO_FREI: false,
  isVid: p => !!p && p.typ === 'video',
  vidUrl: p => /^https:\/\/firebasestorage\.googleapis\.com\//.test(String(p && p.url || '')) ? String(p.url) : '',
  async storage(app) { if (!BI._st) BI._st = import('https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js').then(m => ({ m, st: m.getStorage(app) })); return BI._st; },
  /* Ist der Dateispeicher eingeschaltet? Fragt nach einer Datei, die es nicht gibt: «nicht gefunden» = Speicher da und Zugriff erlaubt. */
  async vidOn(app) {
    if (window.FWDemo && FWDemo.tester) return false;   // Demozugang: keine Videos auf den Server
    if (!BI.VIDEO_FREI) return (BI._on = false);
    if (BI._on != null) return BI._on;
    if (window.FWDemo && FWDemo.on) return (BI._on = false);
    try { const { m, st } = await BI.storage(app); await m.getMetadata(m.ref(st, 'einsatzbilder/_probe')); BI._on = true; }
    catch (e) { BI._on = !!(e && e.code === 'storage/object-not-found'); if (!BI._on && e && /retry-limit|network|canceled/.test(e.code || '')) setTimeout(() => { BI._on = null; }, 60000); }
    return BI._on;
  },
  /* Vorschaubild aus dem Video (erstes Bild) → { thumb, w, h, dauer } ; klappt es nicht, ein dunkles Feld mit ▶ */
  async vidThumb(file) {
    const url = URL.createObjectURL(file), v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    const draw = (W, H) => { const s = Math.min(1, BI.THUMB / Math.max(W, H)), c = document.createElement('canvas'); c.width = Math.round(W * s) || 320; c.height = Math.round(H * s) || 180;
      const g = c.getContext('2d'); g.fillStyle = '#16181a'; g.fillRect(0, 0, c.width, c.height); try { g.drawImage(v, 0, 0, c.width, c.height); } catch (e) {}
      const r = Math.min(c.width, c.height) * .18, x = c.width / 2, y = c.height / 2; g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - r * .35, y - r * .5); g.lineTo(x + r * .55, y); g.lineTo(x - r * .35, y + r * .5); g.closePath(); g.fill();
      return c.toDataURL('image/jpeg', .6); };
    try {
      await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(res, 6000); });
      await new Promise(res => { v.onseeked = res; try { v.currentTime = Math.min(0.3, (v.duration || 1) / 2); } catch (e) { res(); } setTimeout(res, 3000); });
      const W = v.videoWidth || 320, H = v.videoHeight || 180;
      return { thumb: draw(W, H), w: W, h: H, dauer: isFinite(v.duration) ? Math.round(v.duration) : 0 };
    } catch (e) { return { thumb: draw(320, 180), w: 0, h: 0, dauer: 0 }; }
    finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  },
  /* Video hochladen; prog(0..1). Gibt { pfad, url } zurück. */
  async vidUpload(app, eid, fid, file, prog) {
    const { m, st } = await BI.storage(app), ext = (/\.(mov|mp4|m4v|webm)$/i.exec(file.name || '') || [, /quicktime/.test(file.type) ? 'mov' : 'mp4'])[1].toLowerCase();
    const pfad = `einsatzbilder/${eid}/${fid}.${ext}`, r = m.ref(st, pfad);
    const task = m.uploadBytesResumable(r, file, { contentType: file.type || 'video/mp4' });
    await new Promise((res, rej) => task.on('state_changed', s => prog && prog(s.totalBytes ? s.bytesTransferred / s.totalBytes : 0), rej, res));
    return { pfad, url: await m.getDownloadURL(r) };
  },
  async vidDelete(app, pfad) { if (!pfad || (window.FWDemo && FWDemo.tester)) return; const { m, st } = await BI.storage(app); await m.deleteObject(m.ref(st, pfad)).catch(e => { if (!(e && e.code === 'storage/object-not-found')) throw e; }); },
  /* Journal (Bastian 2026-12-25: «gehört auch ins Journal»): ein Eintrag pro Hochladen, nicht pro Bild.
     Journal-ID = 'fw<Zeit>' aus dem Startseiten-Einsatz (fw: 'fw-<Zeit>'), sonst kein Eintrag. src 'bilder' (Gesamtjournal zeigt die Fotos schon einzeln). */
  jId: fw => /^fw-[0-9]+$/.test(String(fw || '')) ? 'fw' + String(fw).slice(3) : '',
  jText: (n, wie) => `${n} ${n === 1 ? 'Bild' : 'Bilder'} ${wie}`,
  dauer: s => s ? Math.floor(s / 60) + ':' + pad(s % 60) : '',
  stamp: t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; }
};
})();
