/* Hintergrund der Startseite (Bastian 24.12.2026): blasse, stehende Motive am Rand, passend zu Jahreszeit und Feiertag.
   Wunsch: dezent, nichts bewegt sich, fast keine Daten (nur diese Zeichnung, keine Bilder).
   Freigegeben (läuft automatisch): Advent 1–4 (Kranz, n-te Woche = n brennende Kerzen; schmaler Rand → Kranz in der Kopfleiste), Weihnachten mit Christbaumkugeln (24.–26.12.), Silvester/Neujahr (Feuerwerk),
   Halloween (geschnitzte Kürbisse), Ostern (Osterhasen, Karfreitag bis Ostermontag), Sommer (Juni bis August), Dreikönig (6.1., Dreikönigskuchen). Zeiträume vorläufig (Bastian: «klären wir später»).
   Entwürfe (nur über die Vorschau-Adresse ?hg=<name>, noch nicht automatisch): winter, herbst, fruehling, advent1–advent4, dreikoenig1 (Karawane), dreikoenig3 (Sternsinger) (Kranz, jede Woche eine Kerze mehr).
   Ein Motiv freigeben: Namen in FREI eintragen (oder in LISTE frei: true). Neues Motiv: Zeichnung in MOTIV + Zeile in LISTE (unten), dann erscheint es von selbst in den Einstellungen.
   Seit 24.12. in allen Feuerwehr-Apps (Bastian: «Wichtiger wäre, dass die Hintergründe auch bei den Apps kommen»), nicht auf der Lagekarte, den TV-Anzeigen und den QR-Seiten.
   Ein/aus, eigener Zeitraum pro Motiv und eigene Bilder: Einstellungen › 1 · Plattform › Hintergründe (Feld «hg» in config/plattform, siehe einstellungen()).
   Abschalten nur auf diesem Gerät: localStorage «fw-hintergrund» = 'aus'.
   Einbinden am Ende von <body>:  <script src="../shared/fwhintergrund.js?v=7"></script> */
(function () {
  'use strict';
  const FREI = ['weihnachten', 'silvester', 'halloween', 'ostern', 'sommer', 'dreikoenig', 'advent1', 'advent2', 'advent3', 'advent4', 'winter'];   // winter = Winterlandschaft Tag/Nacht (Bastian: «Sehr schön»)
  const f = n => (+n).toFixed(1);

  /* ---------- Bausteine ---------- */
  function kristall(cx, cy, r, sw, op, rot) {
    let d = '';
    for (let k = 0; k < 6; k++) {
      const a = (k * 60 + rot) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const P = (t, o) => f(cx + c * r * t - s * r * o) + ' ' + f(cy + s * r * t + c * r * o);
      d += `M${P(0, 0)}L${P(1, 0)}`;
      for (const t of [.45, .7]) { const l = t === .45 ? .26 : .18; d += `M${P(t, 0)}L${P(t + l * .8, l)}M${P(t, 0)}L${P(t + l * .8, -l)}`; }
    }
    return `<path d="${d}" fill="none" stroke="#7f98b3" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  }
  function kugel(x, len, r, col) {   // Christbaumkugel, hängt von oben
    const cy = len + r;
    return `<g opacity=".3"><line x1="${f(x)}" y1="0" x2="${f(x)}" y2="${f(len - r * .25)}" stroke="#9a8a6a" stroke-width="1.5"/>
      <rect x="${f(x - r * .28)}" y="${f(len - r * .3)}" width="${f(r * .56)}" height="${f(r * .4)}" rx="2" fill="#b8a16a"/>
      <circle cx="${f(x)}" cy="${f(cy)}" r="${f(r)}" fill="${col}"/>
      <path d="M${f(x - r * .95)} ${f(cy)}Q${f(x)} ${f(cy + r * .35)} ${f(x + r * .95)} ${f(cy)}" stroke="#fff" stroke-width="${f(r * .08)}" fill="none" opacity=".7"/>
      <circle cx="${f(x - r * .35)}" cy="${f(cy - r * .35)}" r="${f(r * .2)}" fill="#fff" opacity=".6"/></g>`;
  }
  function funkeln(x, y, s, col, op) {   // vierzackiger Glitzer
    return `<path d="M${f(x)} ${f(y - s)}Q${f(x + s * .15)} ${f(y - s * .15)} ${f(x + s)} ${f(y)}Q${f(x + s * .15)} ${f(y + s * .15)} ${f(x)} ${f(y + s)}Q${f(x - s * .15)} ${f(y + s * .15)} ${f(x - s)} ${f(y)}Q${f(x - s * .15)} ${f(y - s * .15)} ${f(x)} ${f(y - s)}Z" fill="${col}" opacity="${op}"/>`;
  }
  function rakete(cx, cy, r, cols, op, seed) {   // Feuerwerk: Aufstiegsspur, Strahlen mit Funken, innerer Kranz
    let s = seed; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const n = 22; let g = '';
    g += `<path d="M${f(cx)} ${f(cy + r * .25)}q${f(r * .12)} ${f(r * 1.1)} ${f(-r * .05)} ${f(r * 2.2)}" stroke="${cols[0]}" stroke-width="${f(r * .025)}" stroke-dasharray="${f(r * .03)} ${f(r * .07)}" stroke-linecap="round" fill="none" opacity=".7"/>`;
    for (let k = 0; k < n; k++) {
      const a = k / n * 2 * Math.PI + rnd() * .12, c = Math.cos(a), si = Math.sin(a), rr = r * (.85 + rnd() * .2), col = cols[k % cols.length];
      g += `<path d="M${f(cx + c * rr * .22)} ${f(cy + si * rr * .22)}Q${f(cx + c * rr * .7)} ${f(cy + si * rr * .7)} ${f(cx + c * rr)} ${f(cy + si * rr + rr * .08)}" stroke="${col}" stroke-width="${f(r * .028)}" stroke-linecap="round" fill="none"/>`;
      g += `<circle cx="${f(cx + c * rr)}" cy="${f(cy + si * rr + rr * .08)}" r="${f(r * .03)}" fill="${col}"/>`;
      g += `<circle cx="${f(cx + c * rr * 1.12)}" cy="${f(cy + si * rr * 1.12 + rr * .14)}" r="${f(r * .016)}" fill="${col}"/>`;
    }
    for (let k = 0; k < 12; k++) { const a = k / 12 * 2 * Math.PI + .26; g += `<circle cx="${f(cx + Math.cos(a) * r * .42)}" cy="${f(cy + Math.sin(a) * r * .42)}" r="${f(r * .022)}" fill="${cols[(k + 1) % cols.length]}"/>`; }
    g += funkeln(cx, cy, r * .12, cols[0], 1);
    return `<g opacity="${op}">${g}</g>`;
  }
  function kuerbis(x, yb, s) {   // geschnitzter Kürbis mit Gesicht
    const ry = s * .42, cy = yb - ry, dk = '#6b3410';
    return `<g opacity=".3"><ellipse cx="${f(x - s * .3)}" cy="${f(cy)}" rx="${f(s * .32)}" ry="${f(ry)}" fill="#d9772b"/><ellipse cx="${f(x + s * .3)}" cy="${f(cy)}" rx="${f(s * .32)}" ry="${f(ry)}" fill="#d9772b"/>
      <ellipse cx="${f(x)}" cy="${f(cy)}" rx="${f(s * .36)}" ry="${f(ry * 1.02)}" fill="#e8862f"/>
      <path d="M${f(x - s * .04)} ${f(cy - ry * .92)}q${f(s * .02)} ${f(-s * .18)} ${f(s * .12)} ${f(-s * .24)}l${f(s * .04)} ${f(s * .06)}q${f(-s * .08)} ${f(s * .06)} ${f(-s * .07)} ${f(s * .2)}z" fill="#5d7a3a"/>
      <path d="M${f(x - s * .34)} ${f(cy - ry * .2)}l${f(s * .12)} ${f(-s * .16)}l${f(s * .1)} ${f(s * .16)}zM${f(x + s * .12)} ${f(cy - ry * .2)}l${f(s * .12)} ${f(-s * .16)}l${f(s * .1)} ${f(s * .16)}zM${f(x - s * .05)} ${f(cy + ry * .05)}l${f(s * .05)} ${f(-s * .09)}l${f(s * .05)} ${f(s * .09)}zM${f(x - s * .4)} ${f(cy + ry * .25)}q${f(s * .4)} ${f(s * .32)} ${f(s * .8)} 0l${f(-s * .1)} ${f(s * .02)}l${f(-s * .06)} ${f(s * .07)}l${f(-s * .08)} ${f(-s * .05)}l${f(-s * .08)} ${f(s * .07)}l${f(-s * .08)} ${f(-s * .05)}l${f(-s * .08)} ${f(s * .07)}l${f(-s * .08)} ${f(-s * .05)}l${f(-s * .06)} ${f(s * .05)}z" fill="${dk}"/></g>`;
  }
  function hase(x, yb, s, spiegel) {   // sitzender Osterhase (Silhouette)
    const m = spiegel ? -1 : 1, X = v => f(x + v * s * m), Y = v => f(yb - v * s);
    return `<g opacity=".22" fill="#a68a6d"><ellipse cx="${X(0)}" cy="${Y(.32)}" rx="${f(s * .38)}" ry="${f(s * .32)}"/>
      <circle cx="${X(.3)}" cy="${Y(.72)}" r="${f(s * .19)}"/>
      <ellipse cx="${X(.24)}" cy="${Y(1.08)}" rx="${f(s * .06)}" ry="${f(s * .24)}" transform="rotate(${-12 * m} ${X(.24)} ${Y(1.08)})"/>
      <ellipse cx="${X(.4)}" cy="${Y(1.06)}" rx="${f(s * .06)}" ry="${f(s * .24)}" transform="rotate(${16 * m} ${X(.4)} ${Y(1.06)})"/>
      <ellipse cx="${X(.22)}" cy="${Y(.04)}" rx="${f(s * .16)}" ry="${f(s * .05)}"/>
      <circle cx="${X(-.36)}" cy="${Y(.3)}" r="${f(s * .09)}" fill="#fff" opacity=".9"/></g>`;
  }
  function ei(x, y, s, col, rot) {
    return `<g opacity=".3" transform="rotate(${rot} ${f(x)} ${f(y)})"><ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(s * .38)}" ry="${f(s * .5)}" fill="${col}"/>
      <path d="M${f(x - s * .36)} ${f(y - s * .05)}q${f(s * .18)} ${f(s * .12)} ${f(s * .36)} 0t${f(s * .36)} 0" stroke="#fff" stroke-width="${f(s * .07)}" fill="none"/>
      <path d="M${f(x - s * .3)} ${f(y + s * .2)}h${f(s * .6)}" stroke="#fff" stroke-width="${f(s * .05)}" stroke-dasharray="${f(s * .06)} ${f(s * .06)}"/></g>`;
  }
  function sonne(cx, cy, r) {
    let g = '';
    for (let k = 0; k < 16; k++) { const a = k / 16 * 2 * Math.PI, l = k % 2 ? 1.45 : 1.7; g += `M${f(cx + Math.cos(a) * r * 1.2)} ${f(cy + Math.sin(a) * r * 1.2)}L${f(cx + Math.cos(a) * r * l)} ${f(cy + Math.sin(a) * r * l)}`; }
    return `<g opacity=".3"><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="#f2b705"/><path d="${g}" stroke="#f2b705" stroke-width="${f(r * .09)}" stroke-linecap="round"/></g>`;
  }
  function schirm(x, yb, s, c1, c2, neig) {   // Strandschirm mit Streifen
    const top = yb - s, r = s * .55, n = 6; let seg = '';
    for (let k = 0; k < n; k++) {
      const a1 = Math.PI + k / n * Math.PI, a2 = Math.PI + (k + 1) / n * Math.PI;
      seg += `<path d="M${f(x)} ${f(top)}L${f(x + Math.cos(a1) * r)} ${f(top + Math.sin(a1) * r * .55 + r * .28)}Q${f(x + Math.cos((a1 + a2) / 2) * r * 1.04)} ${f(top + Math.sin((a1 + a2) / 2) * r * .58 + r * .36)} ${f(x + Math.cos(a2) * r)} ${f(top + Math.sin(a2) * r * .55 + r * .28)}Z" fill="${k % 2 ? c2 : c1}"/>`;
    }
    return `<g opacity=".3" transform="rotate(${neig} ${f(x)} ${f(yb)})"><line x1="${f(x)}" y1="${f(top - s * .04)}" x2="${f(x)}" y2="${f(yb)}" stroke="#8a6a4a" stroke-width="${f(s * .025)}" stroke-linecap="round"/>${seg}</g>`;
  }
  function liege(x, yb, s, col, spiegel) {   // Strandliege (Liegestuhl) von der Seite, mit Stoffstreifen
    const m = spiegel ? -1 : 1, X = v => f(x + v * s * m), Y = v => f(yb - v * s), w = f(s * .035);
    return `<g opacity=".3" stroke-linecap="round" fill="none">
      <path d="M${X(-.5)} ${Y(0)}L${X(.15)} ${Y(.42)}M${X(.35)} ${Y(0)}L${X(-.1)} ${Y(.28)}M${X(-.5)} ${Y(0)}L${X(.35)} ${Y(0)}" stroke="#8a6a4a" stroke-width="${w}"/>
      <path d="M${X(-.38)} ${Y(.1)}Q${X(-.05)} ${Y(.12)} ${X(.13)} ${Y(.52)}" stroke="${col}" stroke-width="${f(s * .12)}"/>
      <path d="M${X(-.38)} ${Y(.1)}Q${X(-.05)} ${Y(.12)} ${X(.13)} ${Y(.52)}" stroke="#fff" stroke-width="${f(s * .03)}" stroke-dasharray="${f(s * .05)} ${f(s * .05)}"/></g>`;
  }
  function blatt(x, y, s, rot, col) {   // Herbstblatt mit Mittelrippe
    return `<g opacity=".28" transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${f(s / 40)})"><path d="M0 0C6-16 26-24 40-22 38-8 26 8 4 6Z" fill="${col}"/><path d="M0 0C12-6 24-12 38-20" stroke="#fff" stroke-width="1.6" fill="none" opacity=".6"/><path d="M0 0l-8 6" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/></g>`;
  }
  function ahorn(x, y, s, rot, col) {   // Ahornblatt
    return `<g opacity=".26" transform="translate(${f(x)} ${f(y)}) rotate(${rot}) scale(${f(s / 50)})"><path d="M0 -25L6 -12 16 -16 12 -4 24 0 12 4 16 14 4 10 2 22 0 18-2 22-4 10-16 14-12 4-24 0-12-4-16-16-6-12Z" fill="${col}"/><path d="M0 18V32" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/></g>`;
  }
  function zweig(x0, y0, x1, y1, s, col) {   // Laubzweig: Ast mit Blättern
    let g = `<path d="M${f(x0)} ${f(y0)}Q${f((x0 + x1) / 2)} ${f(Math.min(y0, y1) + s * .6)} ${f(x1)} ${f(y1)}" stroke="#8a6a4a" stroke-width="${f(s * .06)}" fill="none" opacity=".3" stroke-linecap="round"/>`;
    for (let k = 1; k <= 5; k++) { const t = k / 6, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * s * .3; g += blatt(x, y, s * .55, k % 2 ? -40 : 140, col[k % col.length]); }
    return g;
  }
  function tulpe(x, yb, h, col, neig) {   // Tulpe mit Stiel und Blättern
    const top = yb - h, r = h * .13;
    return `<g opacity=".3" transform="rotate(${neig} ${f(x)} ${f(yb)})"><path d="M${f(x)} ${f(yb)}V${f(top + r)}" stroke="#5f9a4f" stroke-width="${f(h * .03)}" stroke-linecap="round"/>
      <path d="M${f(x)} ${f(yb)}q${f(-h * .22)} ${f(-h * .25)} ${f(-h * .14)} ${f(-h * .55)}q${f(h * .06)} ${f(h * .3)} ${f(h * .14)} ${f(h * .4)}z" fill="#6fab5a"/>
      <path d="M${f(x)} ${f(yb)}q${f(h * .2)} ${f(-h * .2)} ${f(h * .12)} ${f(-h * .42)}q${f(-h * .05)} ${f(h * .24)} ${f(-h * .12)} ${f(h * .32)}z" fill="#6fab5a"/>
      <path d="M${f(x - r)} ${f(top)}q0 ${f(r * 1.6)} ${f(r)} ${f(r * 1.6)}t${f(r)} ${f(-r * 1.6)}l${f(-r * .5)} ${f(r * .5)}l${f(-r * .5)} ${f(-r * .6)}l${f(-r * .5)} ${f(r * .6)}z" fill="${col}"/></g>`;
  }
  function bluete(x, y, r, col) {   // fünfblättrige Blüte
    let g = '';
    for (let k = 0; k < 5; k++) { const a = k / 5 * 2 * Math.PI - Math.PI / 2; g += `<circle cx="${f(x + Math.cos(a) * r * .55)}" cy="${f(y + Math.sin(a) * r * .55)}" r="${f(r * .45)}" fill="${col}"/>`; }
    return `<g opacity=".3">${g}<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * .3)}" fill="#f2b705"/></g>`;
  }
  function bluetenast(x0, y0, x1, y1, s) {   // blühender Kirschzweig von oben
    let g = `<path d="M${f(x0)} ${f(y0)}Q${f((x0 + x1) / 2 + s * .4)} ${f((y0 + y1) / 2)} ${f(x1)} ${f(y1)}" stroke="#7a5a44" stroke-width="${f(s * .05)}" fill="none" opacity=".3" stroke-linecap="round"/>`;
    for (let k = 1; k <= 6; k++) { const t = k / 6.5, x = x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * s * .2, y = y0 + (y1 - y0) * t; g += bluete(x + (k % 2 ? s * .12 : -s * .12), y, s * (k % 3 ? .16 : .12), k % 2 ? '#f4a7c0' : '#f7c3d4'); }
    return g;
  }
  /* Adventskranz (Bastian 24.12.): in der n-ten Adventswoche stehen genau n Kerzen auf dem Kranz, alle brennen.
     Der Kranz sitzt immer ganz im freien Rand rechts unten (nie hinter Kacheln), bei schmalem Rand einfach kleiner. */
  const KERZEN_WINKEL = { 1: [90], 2: [135, 45], 3: [90, 210, 330], 4: [60, 120, 200, 340] };   // Grad, 90 = vorne Mitte
  function adventkranz(W, H, n, pos) {
    const rand = randBreite(W), r = pos ? pos.r : Math.min(rand * .4, H * .12), cx = pos ? pos.cx : W - rand / 2, ry = r * .38, cy = pos ? pos.cy : H * .97 - ry - r * .12;
    let g = `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(r)}" ry="${f(ry)}" fill="none" stroke="#2f6a3e" stroke-width="${f(r * .22)}"/>`;
    for (let k = 0; k < 40; k++) {   // Tannenzweige rund um den Kranz
      const a = k / 40 * 2 * Math.PI, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * ry, rot = a * 180 / Math.PI + 90 + (k % 2 ? 25 : -25);
      g += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(r * .2)}" ry="${f(r * .07)}" transform="rotate(${f(rot)} ${f(x)} ${f(y)})" fill="${k % 3 ? '#3f7a4c' : '#2f6a3e'}"/>`;
    }
    for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * Math.PI + .2; g += `<circle cx="${f(cx + Math.cos(a) * r * 1.06)}" cy="${f(cy + Math.sin(a) * ry * 1.12)}" r="${f(r * .05)}" fill="#c8102e"/>`; }
    const h = r * .62, w = r * .19;
    (KERZEN_WINKEL[n] || []).map(d => [cx + Math.cos(d * Math.PI / 180) * r, cy + Math.sin(d * Math.PI / 180) * ry]).sort((p, q) => p[1] - q[1]).forEach(([x, y]) => {
      g += `<rect x="${f(x - w / 2)}" y="${f(y - h)}" width="${f(w)}" height="${f(h)}" rx="${f(w * .15)}" fill="#c8102e"/><ellipse cx="${f(x)}" cy="${f(y - h)}" rx="${f(w / 2)}" ry="${f(w * .18)}" fill="#e0475e"/>
        <line x1="${f(x)}" y1="${f(y - h)}" x2="${f(x)}" y2="${f(y - h - r * .06)}" stroke="#3a2a1a" stroke-width="${f(r * .018)}"/>
        <circle cx="${f(x)}" cy="${f(y - h - r * .12)}" r="${f(r * .2)}" fill="#ffd27a" opacity=".5"/>
        <path d="M${f(x)} ${f(y - h - r * .26)}q${f(r * .07)} ${f(r * .11)} 0 ${f(r * .19)}q${f(-r * .07)} ${f(-r * .08)} 0 ${f(-r * .19)}z" fill="#f2a516"/>
        <path d="M${f(x)} ${f(y - h - r * .18)}q${f(r * .03)} ${f(r * .05)} 0 ${f(r * .1)}q${f(-r * .03)} ${f(-r * .04)} 0 ${f(-r * .1)}z" fill="#fff3c4"/>`;
    });
    return `<g opacity="${pos ? 1 : .5}">${g}</g>`;
  }
  function krone(x, yb, s, col, stein) {   // Königskrone
    const w = s, h = s * .62;
    return `<g opacity=".32"><path d="M${f(x - w / 2)} ${f(yb)}V${f(yb - h * .55)}L${f(x - w * .3)} ${f(yb - h * .2)}L${f(x - w * .15)} ${f(yb - h)}L${f(x)} ${f(yb - h * .3)}L${f(x + w * .15)} ${f(yb - h)}L${f(x + w * .3)} ${f(yb - h * .2)}L${f(x + w / 2)} ${f(yb - h * .55)}V${f(yb)}Z" fill="${col}"/>
      <rect x="${f(x - w / 2)}" y="${f(yb - h * .22)}" width="${f(w)}" height="${f(h * .22)}" fill="${col}" stroke="#fff" stroke-width="${f(s * .02)}" stroke-opacity=".5"/>
      ${[-.3, 0, .3].map((o, k) => `<circle cx="${f(x + o * w)}" cy="${f(yb - h * .11)}" r="${f(s * .045)}" fill="${stein[k % stein.length]}"/>`).join('')}
      ${[-.5, -.15, .15, .5].map(o => `<circle cx="${f(x + o * w)}" cy="${f(yb - (Math.abs(o) > .4 ? h * .55 : h))}" r="${f(s * .04)}" fill="${col}"/>`).join('')}</g>`;
  }
  function schweifstern(x, y, s) {   // Stern von Betlehem mit Schweif
    return `<g opacity=".35"><path d="M${f(x)} ${f(y)}Q${f(x - s * 1.6)} ${f(y + s * .6)} ${f(x - s * 3.2)} ${f(y + s * 2.4)}Q${f(x - s * 1.3)} ${f(y + s * .9)} ${f(x)} ${f(y)}Z" fill="#e0b13a" opacity=".55"/>${funkeln(x, y, s * .7, '#e0a400', 1)}${funkeln(x, y, s * .35, '#fff3c4', 1)}</g>`;
  }
  const randBreite = W => (W - Math.min(W, 1100)) / 2 + Math.max(W * .04, 16);   // freier Rand neben den Kacheln
  // Figur aus Pfad in einem 100er-Feld, auf Breite b skaliert, Fuss bei (x, yb), Mitte x
  const figur = (d, x, yb, b, fill, op, spiegel) => `<path d="${d}" fill="${fill}" opacity="${op}" transform="translate(${f(x)} ${f(yb)}) scale(${f((spiegel ? -1 : 1) * b / 100)} ${f(b / 100)}) translate(-50 -100)"/>`;
  const KAMEL = 'M14 68Q14 56 26 52Q30 34 44 36Q50 28 58 38Q66 42 68 50L76 30Q78 22 86 22L94 25L92 31L85 31L80 52Q78 62 70 64L70 100L64 100L62 70L44 70L40 100L34 100L34 68Q26 70 24 100L18 100L20 66Q14 66 14 68Z';
  const REITER = 'M44 36L46 16L56 16L58 36ZM51 5A5 5 0 1 1 50.9 5Z';
  const KRONE_K = 'M45 8L46 2L48 5L51 0L54 5L56 2L57 8Z';
  const KIND = 'M38 100L40 62Q36 58 36 50L38 34Q42 28 50 28Q58 28 62 34L64 50Q64 58 60 62L62 100ZM50 6A10 10 0 1 1 49.9 6Z';
  const KIND_KRONE = 'M41 10L42 0L46 5L50 -2L54 5L58 0L59 10Z';
  function karawane(W, H) {
    const r = randBreite(W), b = Math.min(r * .78, H * .16), x = W - r / 2, step = b * 1.05;
    let g = schweifstern(x + b * .1, H * .3, Math.min(b * .32, H * .05));
    for (let i = 0; i < 3; i++) {
      const yb = H * .98 - i * step * .95, xs = x + (i % 2 ? -b * .06 : b * .06);
      g += figur(KAMEL, xs, yb, b, '#8a6a4a', .3) + figur(REITER, xs, yb - b * .128, b * .8, ['#7a3a8a', '#2f5fa0', '#a0302f'][i], .4) + figur(KRONE_K, xs, yb - b * .128, b * .8, '#d4a520', .6);
    }
    g += `<path d="M${f(x - r * .45)} ${f(H * .995)}Q${f(x)} ${f(H * .97)} ${f(x + r * .5)} ${f(H * .99)}" stroke="#c9a874" stroke-width="${f(b * .05)}" fill="none" opacity=".3"/>`;
    return g + funkeln(r / 2, H * .3, Math.min(r * .12, H * .02), '#e0a400', .4) + funkeln(r / 2, H * .6, Math.min(r * .09, H * .016), '#e0a400', .35);
  }
  function kuchen(W, H) {
    const r = randBreite(W), x = W - r / 2, R = Math.min(r * .4, H * .1), yb = H * .95, cy = yb - R * .45;
    let g = `<ellipse cx="${f(x)}" cy="${f(yb)}" rx="${f(R * 1.25)}" ry="${f(R * .25)}" fill="#c9c2b6" opacity=".35"/>`;
    for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * Math.PI; g += `<ellipse cx="${f(x + Math.cos(a) * R * .72)}" cy="${f(cy + Math.sin(a) * R * .3)}" rx="${f(R * .34)}" ry="${f(R * .3)}" fill="${k % 2 ? '#d9a35a' : '#cf9548'}" opacity=".35"/>`; }
    g += `<ellipse cx="${f(x)}" cy="${f(cy - R * .05)}" rx="${f(R * .45)}" ry="${f(R * .36)}" fill="#e0ad62" opacity=".38"/>`;
    for (let k = 0; k < 14; k++) { const a = k * 2.4; g += `<circle cx="${f(x + Math.cos(a) * R * .8 * ((k % 3) / 3 + .3))}" cy="${f(cy - R * .15 + Math.sin(a) * R * .25)}" r="${f(R * .03)}" fill="#fff" opacity=".6"/>`; }
    // goldene Papierkrone auf dem Kuchen
    const cw = R * 1.1, ch = R * .7, cyb = cy - R * .3;
    g += `<path d="M${f(x - cw / 2)} ${f(cyb)}V${f(cyb - ch * .5)}L${f(x - cw * .3)} ${f(cyb - ch * .25)}L${f(x - cw * .15)} ${f(cyb - ch)}L${f(x)} ${f(cyb - ch * .35)}L${f(x + cw * .15)} ${f(cyb - ch)}L${f(x + cw * .3)} ${f(cyb - ch * .25)}L${f(x + cw / 2)} ${f(cyb - ch * .5)}V${f(cyb)}Z" fill="#e0b13a" opacity=".5"/>`;
    // kleiner König (Plastikfigur) daneben, links oben im Rand
    const kb = Math.min(r * .5, H * .09);
    g += figur(KIND, r / 2, H * .9, kb, '#c9a227', .35) + figur(KIND_KRONE, r / 2, H * .9 - kb * .0, kb, '#c9a227', .55);
    return g + funkeln(x, H * .35, Math.min(r * .1, H * .02), '#e0a400', .4) + funkeln(r / 2, H * .4, Math.min(r * .1, H * .02), '#e0a400', .4) + funkeln(W - r * .25, H * .55, Math.min(r * .07, H * .014), '#e0a400', .35);
  }
  function sternsinger(W, H) {
    const r = randBreite(W), b = Math.min(r * .7, H * .13);
    const kind = (x, yb, col, stern) => {
      let g = figur(KIND, x, yb, b, col, .3) + figur(KIND_KRONE, x, yb, b, '#d4a520', .55);
      if (stern) { const sx = x + b * .28, top = yb - b * 1.55; g += `<line x1="${f(sx)}" y1="${f(yb - b * .4)}" x2="${f(sx)}" y2="${f(top)}" stroke="#8a6a4a" stroke-width="${f(b * .04)}" opacity=".4"/>` + funkeln(sx, top, b * .26, '#e0a400', .55) + funkeln(sx, top, b * .12, '#fff3c4', .7); }
      return g;
    };
    return kind(W - r / 2, H * .98, '#7a3a8a', true) + kind(W - r / 2, H * .98 - b * 1.9, '#2f5fa0', false) + kind(r / 2, H * .98, '#a0302f', false) +
      funkeln(r / 2, H * .45, Math.min(r * .12, H * .02), '#e0a400', .4) + funkeln(W - r / 2, H * .3, Math.min(r * .1, H * .018), '#e0a400', .35);
  }
  /* Winterlandschaft (Bastian 24.12., Wunsch nach ruhiger, flächiger Schneelandschaft): verschneite Hügel, Hütte mit Licht,
     Tannen, Fuchs, Mond bzw. Sonne. Am Tag hell, in der Nacht dunkelblau. Hütte und Mond sitzen im freien Rand. */
  function winterland(W, H, nacht) {
    const C = nacht ? { h1: '#1f2d57', h2: '#45598f', fern: '#5d74a8', mitte: '#8ea4cc', nah: '#bccbe3', vorn: '#d7e1ef', baum: '#4d6699', baumS: '#7f97c3', wand: '#2b3960', dach: '#e3eaf5', fenster: '#f2b04a', fuchs: '#c26a2e', spur: '#a9b9d6' }
                    : { h1: '#9fc3e8', h2: '#e2edf8', fern: '#bfd1ea', mitte: '#d6e2f2', nah: '#e9f0f8', vorn: '#f5f8fc', baum: '#6f8fbd', baumS: '#a8bfdf', wand: '#8b6d55', dach: '#f7f9fc', fenster: '#f5c766', fuchs: '#d0762f', spur: '#d3deee' };
    const rand = randBreite(W), hy = H * .6;
    const welle = (y0, amp, per, ph) => { let d = `M0 ${f(H)}L0 ${f(y0)}`; for (let x = 0; x <= W + 30; x += 30) d += `L${x} ${f(y0 + Math.sin(x / per + ph) * amp)}`; return d + `L${W} ${f(H)}Z`; };
    const hoehe = (x, y0, amp, per, ph) => y0 + Math.sin(x / per + ph) * amp;
    let g = `<defs><linearGradient id="hgW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.h1}"/><stop offset="1" stop-color="${C.h2}"/></linearGradient>
      <linearGradient id="hgV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.vorn}"/><stop offset="1" stop-color="${C.nah}"/></linearGradient></defs>
      <rect width="${W}" height="${H}" fill="url(#hgW)"/>`;
    // Mond (Sichel) oder blasse Sonne oben rechts im Rand
    const mr = Math.min(rand * .32, H * .075), mx = W - rand / 2, my = H * .3;
    g += nacht ? `<path d="M${f(mx + mr * .2)} ${f(my - mr)}A${f(mr)} ${f(mr)} 0 1 0 ${f(mx + mr * .2)} ${f(my + mr)}A${f(mr * .78)} ${f(mr * .78)} 0 1 1 ${f(mx + mr * .2)} ${f(my - mr)}Z" fill="#e8edf7"/>`
               : `<circle cx="${f(mx)}" cy="${f(my)}" r="${f(mr * 2)}" fill="#fff6d8" opacity=".5"/><circle cx="${f(mx)}" cy="${f(my)}" r="${f(mr * .8)}" fill="#fff3c4"/>`;
    if (nacht) { let st = ''; for (let k = 0; k < 26; k++) { const x = ((k * 97) % 100) / 100 * W, y = ((k * 53) % 100) / 100 * hy * .8; st += `<circle cx="${f(x)}" cy="${f(y)}" r="${k % 5 ? 1 : 1.6}" fill="#fff" opacity=".55"/>`; } g += st; }
    // Hügel von hinten nach vorne
    g += `<path d="${welle(hy, H * .035, W / 5, 1)}" fill="${C.fern}"/>`;
    g += `<path d="${welle(hy + H * .09, H * .045, W / 3.2, 2.4)}" fill="${C.mitte}"/>`;
    g += `<path d="${welle(hy + H * .2, H * .05, W / 2.6, 4.2)}" fill="${C.nah}"/>`;
    g += `<path d="${welle(hy + H * .3, H * .03, W / 2, .5)}" fill="url(#hgV)"/>`;
    // Spur im Schnee (geschwungen, vorne)
    g += `<path d="M${f(W * .02)} ${f(H * .97)}C${f(W * .3)} ${f(H * .84)} ${f(W * .55)} ${f(H * .99)} ${f(W * .98)} ${f(H * .86)}" stroke="${C.spur}" stroke-width="${f(H * .012)}" fill="none" stroke-linecap="round"/>`;
    // Tanne mit Schnee
    const tanne = (x, yb, h) => { const w = h * .36; let t = `<rect x="${f(x - h * .03)}" y="${f(yb - h * .14)}" width="${f(h * .06)}" height="${f(h * .14)}" fill="${C.baum}"/>`;
      [[0, .45, .62], [.28, .72, .82], [.5, 1, 1]].forEach(([a, b, ww]) => { t += `<path d="M${f(x)} ${f(yb - h + a * h * .86)}L${f(x + w * ww)} ${f(yb - h * .12 - (1 - b) * h * .74)}L${f(x - w * ww)} ${f(yb - h * .12 - (1 - b) * h * .74)}Z" fill="${C.baum}"/>`; });
      return t + `<path d="M${f(x)} ${f(yb - h)}L${f(x + w * .2)} ${f(yb - h * .76)}L${f(x - w * .2)} ${f(yb - h * .76)}Z" fill="${C.baumS}"/>`; };
    // Hütte im linken Rand auf dem mittleren Hügel
    const hb = Math.min(rand * .7, H * .16), hx = rand / 2, hyb = hoehe(hx, hy + H * .09, H * .045, W / 3.2, 2.4) + hb * .08;
    g += `<rect x="${f(hx - hb * .42)}" y="${f(hyb - hb * .5)}" width="${f(hb * .84)}" height="${f(hb * .5)}" fill="${C.wand}"/>
      <path d="M${f(hx - hb * .56)} ${f(hyb - hb * .46)}L${f(hx)} ${f(hyb - hb * .9)}L${f(hx + hb * .56)} ${f(hyb - hb * .46)}Q${f(hx)} ${f(hyb - hb * .58)} ${f(hx - hb * .56)} ${f(hyb - hb * .46)}Z" fill="${C.dach}"/>
      <rect x="${f(hx - hb * .22)}" y="${f(hyb - hb * .36)}" width="${f(hb * .14)}" height="${f(hb * .14)}" rx="${f(hb * .02)}" fill="${C.fenster}"/>
      <rect x="${f(hx + hb * .08)}" y="${f(hyb - hb * .3)}" width="${f(hb * .16)}" height="${f(hb * .3)}" fill="${nacht ? '#1c274a' : '#6a5240'}"/>
      <rect x="${f(hx + hb * .18)}" y="${f(hyb - hb * .78)}" width="${f(hb * .08)}" height="${f(hb * .16)}" fill="${C.wand}"/>`;
    g += tanne(hx - hb * .85, hyb + hb * .05, hb * .9) + tanne(hx - hb * .6, hyb + hb * .1, hb * .65);
    // Tannengruppe rechts
    const tx = W - rand / 2, tyb = hoehe(tx, hy + H * .2, H * .05, W / 2.6, 4.2) + H * .01, th = Math.min(rand * .55, H * .13);
    g += tanne(tx - th * .35, tyb, th) + tanne(tx + th * .2, tyb + th * .05, th * .75);
    // Fuchs im Schnee, rechts unten
    const fx = W - rand * .55, fy = H * .93, fs = Math.min(rand * .45, H * .07);
    g += `<g fill="${C.fuchs}"><ellipse cx="${f(fx)}" cy="${f(fy - fs * .28)}" rx="${f(fs * .42)}" ry="${f(fs * .2)}"/>
      <path d="M${f(fx + fs * .3)} ${f(fy - fs * .4)}l${f(fs * .28)} ${f(-fs * .12)}l${f(fs * .06)} ${f(-fs * .16)}l${f(fs * .06)} ${f(fs * .14)}l${f(fs * .12)} ${f(fs * .1)}l${f(-fs * .24)} ${f(fs * .12)}z"/>
      <path d="M${f(fx - fs * .38)} ${f(fy - fs * .3)}q${f(-fs * .4)} ${f(-fs * .05)} ${f(-fs * .55)} ${f(fs * .2)}q${f(fs * .25)} ${f(fs * .02)} ${f(fs * .55)} ${f(-fs * .05)}z"/>
      <rect x="${f(fx - fs * .28)}" y="${f(fy - fs * .14)}" width="${f(fs * .06)}" height="${f(fs * .16)}"/><rect x="${f(fx + fs * .2)}" y="${f(fy - fs * .14)}" width="${f(fs * .06)}" height="${f(fs * .16)}"/></g>
      <path d="M${f(fx - fs * .93)} ${f(fy - fs * .1)}l${f(fs * .12)} ${f(-fs * .04)}" stroke="#fff" stroke-width="${f(fs * .06)}" stroke-linecap="round"/>`;
    // ein paar stehende Schneeflocken
    for (let k = 0; k < 10; k++) g += kristall(((k * 37 + 11) % 100) / 100 * W, ((k * 61 + 7) % 100) / 100 * H * .55, H * (.008 + (k % 3) * .004), 1.4, nacht ? .5 : .35, k * 9).replace('#7f98b3', nacht ? '#ffffff' : '#9fb3cf');
    return g;
  }
  /* Jahreszeiten-Landschaften im gleichen ruhigen Stil wie der Winter (Bastian 24.12.): Frühling, Sommer, Herbstwald, Stadt; je Tag und Nacht. */
  const LAND = {
    fruehling: [{ h1: '#a8d2f0', h2: '#eaf5fb', fern: '#b9d7b0', mitte: '#9ccb8a', nah: '#86bd72', vorn: '#a6d48e', baum: '#5f9a54', wand: '#c9a27e', dach: '#b5523b', fenster: '#f5c766' },
                { h1: '#1c2a4f', h2: '#3d5480', fern: '#3d5a66', mitte: '#3f6457', nah: '#3b5d4a', vorn: '#46694f', baum: '#2f4f3c', wand: '#3a3f55', dach: '#5a3a3a', fenster: '#f2b04a' }],
    sommer:    [{ h1: '#78b6ea', h2: '#d9ecf9', fern: '#93bf8a', mitte: '#74ad62', nah: '#5f9e4c', vorn: '#e9d9a8', baum: '#3f7f3e', wand: '#d8b48a', dach: '#a8483a', fenster: '#f5c766' },
                { h1: '#14224a', h2: '#34497c', fern: '#2f4c58', mitte: '#2e4f45', nah: '#2c4a3c', vorn: '#5a5a63', baum: '#22402f', wand: '#3a3f55', dach: '#4f3434', fenster: '#f2b04a' }],
    herbst:    [{ h1: '#a9c6df', h2: '#f1ebe0', fern: '#c9b48a', mitte: '#c29a5e', nah: '#b08348', vorn: '#c99e5e', baum: '#4f6b3c', wand: '#9a7656', dach: '#7a3a2e', fenster: '#f5c766' },
                { h1: '#1b2446', h2: '#3c4670', fern: '#4b4a5c', mitte: '#54483f', nah: '#4d3f33', vorn: '#5a4936', baum: '#2c3b2c', wand: '#33384e', dach: '#4a3030', fenster: '#f2b04a' }],
    stadt:     [{ h1: '#9cc4e6', h2: '#e6eef6', fern: '#b7c4d3', mitte: '#a3b2c4', nah: '#8e9db1', vorn: '#c9cfd6', baum: '#5f8a5a', wand: '#b8bec8', dach: '#8a93a2', fenster: '#d8e2ee' },
                { h1: '#0f1a3a', h2: '#2a3866', fern: '#2a3556', mitte: '#232d4b', nah: '#1d2541', vorn: '#2a3048', baum: '#1f3a33', wand: '#232b45', dach: '#1a2038', fenster: '#f2c15a' }]
  };
  function himmelSzene(W, H, C, nacht, rand) {
    const mr = Math.min(rand * .32, H * .075), mx = W - rand / 2, my = H * .3;
    let g = `<defs><linearGradient id="hgW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.h1}"/><stop offset="1" stop-color="${C.h2}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#hgW)"/>`;
    if (nacht) { for (let k = 0; k < 26; k++) g += `<circle cx="${f(((k * 97) % 100) / 100 * W)}" cy="${f(((k * 53) % 100) / 100 * H * .48)}" r="${k % 5 ? 1 : 1.6}" fill="#fff" opacity=".55"/>`;
      g += `<path d="M${f(mx + mr * .2)} ${f(my - mr)}A${f(mr)} ${f(mr)} 0 1 0 ${f(mx + mr * .2)} ${f(my + mr)}A${f(mr * .78)} ${f(mr * .78)} 0 1 1 ${f(mx + mr * .2)} ${f(my - mr)}Z" fill="#e8edf7"/>`; }
    else g += `<circle cx="${f(mx)}" cy="${f(my)}" r="${f(mr * 1.4)}" fill="#fff6d8" opacity=".35"/><circle cx="${f(mx)}" cy="${f(my)}" r="${f(mr * .8)}" fill="#fff3c4"/>`;
    return g;
  }
  const welleP = (W, H, y0, amp, per, ph) => { let d = `M0 ${f(H)}L0 ${f(y0)}`; for (let x = 0; x <= W + 30; x += 30) d += `L${x} ${f(y0 + Math.sin(x / per + ph) * amp)}`; return d + `L${W} ${f(H)}Z`; };
  const laubbaum = (x, yb, h, krone, stamm) => `<rect x="${f(x - h * .035)}" y="${f(yb - h * .45)}" width="${f(h * .07)}" height="${f(h * .45)}" fill="${stamm}"/><circle cx="${f(x)}" cy="${f(yb - h * .62)}" r="${f(h * .3)}" fill="${krone}"/><circle cx="${f(x - h * .18)}" cy="${f(yb - h * .5)}" r="${f(h * .2)}" fill="${krone}"/><circle cx="${f(x + h * .18)}" cy="${f(yb - h * .52)}" r="${f(h * .2)}" fill="${krone}"/>`;
  const tanneS = (x, yb, h, col) => { const w = h * .36; let t = `<rect x="${f(x - h * .03)}" y="${f(yb - h * .14)}" width="${f(h * .06)}" height="${f(h * .14)}" fill="${col}"/>`;
    [[0, .45, .62], [.28, .72, .82], [.5, 1, 1]].forEach(([a, b, ww]) => { t += `<path d="M${f(x)} ${f(yb - h + a * h * .86)}L${f(x + w * ww)} ${f(yb - h * .12 - (1 - b) * h * .74)}L${f(x - w * ww)} ${f(yb - h * .12 - (1 - b) * h * .74)}Z" fill="${col}"/>`; }); return t; };
  function huette(x, yb, hb, C, nacht) {
    return `<rect x="${f(x - hb * .42)}" y="${f(yb - hb * .5)}" width="${f(hb * .84)}" height="${f(hb * .5)}" fill="${C.wand}"/>
      <path d="M${f(x - hb * .56)} ${f(yb - hb * .46)}L${f(x)} ${f(yb - hb * .9)}L${f(x + hb * .56)} ${f(yb - hb * .46)}Z" fill="${C.dach}"/>
      <rect x="${f(x - hb * .22)}" y="${f(yb - hb * .36)}" width="${f(hb * .14)}" height="${f(hb * .14)}" fill="${nacht ? C.fenster : '#e9eef3'}"/>
      <rect x="${f(x + hb * .08)}" y="${f(yb - hb * .3)}" width="${f(hb * .16)}" height="${f(hb * .3)}" fill="${nacht ? '#1c274a' : '#6a5240'}"/>`;
  }
  function jahreszeitLand(W, H, jz, nacht) {
    const C = LAND[jz][nacht ? 1 : 0], rand = randBreite(W), hy = H * .6, sb = nacht ? '#2a2420' : '#6a4a32';
    const y1 = x => hy + H * .09 + Math.sin(x / (W / 3.2) + 2.4) * H * .045, y2 = x => hy + H * .2 + Math.sin(x / (W / 2.6) + 4.2) * H * .05;
    let g = himmelSzene(W, H, C, nacht, rand);
    g += `<path d="${welleP(W, H, hy, H * .035, W / 5, 1)}" fill="${C.fern}"/><path d="${welleP(W, H, hy + H * .09, H * .045, W / 3.2, 2.4)}" fill="${C.mitte}"/>`;
    const b = Math.min(rand * .55, H * .13);
    if (jz === 'herbst') {   // Herbstwald: viele Laubbäume in Rot, Orange, Gelb auf dem mittleren Hügel, dazwischen Tannen
      const farben = nacht ? ['#6a3a2a', '#7a4a26', '#6e5a2a', '#5a3328'] : ['#d9822b', '#c2551f', '#e0a63a', '#a8441d', '#cf6a2a'];
      for (let k = 0, x = -10; x < W + 20; k++, x += b * (.32 + ((k * 37) % 10) / 40)) {
        const h = b * (.75 + ((k * 53) % 10) / 22), yb = y1(x) + b * .1;
        g += k % 5 === 2 ? tanneS(x, yb, h * 1.1, C.baum) : laubbaum(x, yb, h, farben[k % farben.length], sb);
      }
    }
    g += `<path d="${welleP(W, H, hy + H * .2, H * .05, W / 2.6, 4.2)}" fill="${C.nah}"/>`;
    // Haus im linken Rand
    const hb = Math.min(rand * .7, H * .16), hx = rand / 2;
    g += huette(hx, y2(hx) + hb * .06, hb, C, nacht);
    if (jz === 'fruehling') {   // blühende Bäume und Blumenwiese
      const bl = nacht ? ['#7a5a72', '#6a6a7a'] : ['#f4b6c9', '#ffffff', '#f7c3d4'];
      g += laubbaum(hx - hb * .8, y2(hx - hb * .8) + b * .05, b * .95, bl[0], sb) + laubbaum(W - rand / 2, y2(W - rand / 2) + b * .05, b * 1.05, bl[1 % bl.length], sb) + laubbaum(W - rand * .15, y2(W - rand * .15) + b * .1, b * .7, bl[bl.length - 1], sb);
      for (let k = 0; k < 40; k++) { const x = ((k * 41) % 100) / 100 * W, y = y2(x) + H * .03 + ((k * 29) % 100) / 100 * H * .15; g += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(H * .005)}" fill="${nacht ? '#8a8aa8' : ['#f2b705', '#ffffff', '#e8546b', '#c58cff'][k % 4]}" opacity=".85"/>`; }
    } else if (jz === 'sommer') {   // Bäume, See, Strandschirm und Liege
      g += laubbaum(hx - hb * .8, y2(hx - hb * .8) + b * .05, b, C.baum, sb) + laubbaum(W - rand / 2, y2(W - rand / 2) + b * .05, b * 1.05, C.baum, sb);
      g += `<path d="${welleP(W, H, H * .9, H * .012, W / 3, 1)}" fill="${C.vorn}"/>`;
      const sx = W - rand / 2, ss = Math.min(rand * .8, H * .2);
      g += schirm(sx, H * .985, ss, nacht ? '#5a3a46' : '#c8102e', nacht ? '#4a4f66' : '#ffffff', 8).replace('opacity=".3"', 'opacity="1"');
      g += liege(rand * .5, H * .985, Math.min(rand * .6, H * .12), nacht ? '#3a4a6a' : '#2f7fd6', false).replace('opacity=".3"', 'opacity="1"');
      if (nacht) for (let k = 0; k < 14; k++) g += `<circle cx="${f(((k * 37 + 5) % 100) / 100 * W)}" cy="${f(y2(((k * 37 + 5) % 100) / 100 * W) - H * .05 + (k % 4) * H * .02)}" r="${f(H * .004)}" fill="#e9ff7a" opacity=".8"/>`;
    } else if (jz === 'herbst') {
      for (let k = 0; k < 16; k++) { const x = ((k * 43 + 9) % 100) / 100 * W, y = y2(x) + H * .04 + ((k * 31) % 100) / 100 * H * .14; g += blatt(x, y, H * .025, k * 47, nacht ? '#6a4a30' : ['#d9822b', '#c2551f', '#e0a63a'][k % 3]).replace('opacity=".28"', 'opacity=".8"'); }
      g += laubbaum(W - rand / 2, y2(W - rand / 2) + b * .05, b * 1.1, nacht ? '#6a3a2a' : '#c2551f', sb);
    }
    return g;
  }
  function stadt(W, H, nacht) {   // Stadt-Silhouette, nachts mit Licht in den Fenstern
    const C = LAND.stadt[nacht ? 1 : 0], rand = randBreite(W);
    let g = himmelSzene(W, H, C, nacht, rand);
    const reihe = (yb, hMin, hMax, col, seed, fen) => {
      let out = '', s = seed, x = -10;
      const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
      while (x < W + 10) {
        const w = H * (.05 + rnd() * .07), h = H * (hMin + rnd() * (hMax - hMin));
        out += `<rect x="${f(x)}" y="${f(yb - h)}" width="${f(w + 1)}" height="${f(h + 2)}" fill="${col}"/>`;
        if (rnd() < .3) out += `<path d="M${f(x)} ${f(yb - h)}L${f(x + w / 2)} ${f(yb - h - w * .45)}L${f(x + w)} ${f(yb - h)}Z" fill="${col}"/>`;
        if (rnd() < .12) out += `<rect x="${f(x + w * .42)}" y="${f(yb - h - H * .06)}" width="${f(w * .16)}" height="${f(H * .06)}" fill="${col}"/>`;
        if (fen) for (let fy = yb - h + H * .02; fy < yb - H * .02; fy += H * .028) for (let fx = x + w * .15; fx < x + w * .85; fx += w * .25) {
          const an = nacht ? rnd() < .55 : false;
          out += `<rect x="${f(fx)}" y="${f(fy)}" width="${f(w * .12)}" height="${f(H * .012)}" fill="${an ? C.fenster : (nacht ? '#2b3557' : C.fenster)}" opacity="${an ? 1 : nacht ? .8 : .55}"/>`;
        }
        x += w + H * (.004 + rnd() * .01);
      }
      return out;
    };
    g += reihe(H * .72, .12, .3, C.fern, 3, false);
    g += reihe(H * .86, .1, .26, C.mitte, 7, true);
    g += reihe(H * 1.0, .06, .18, C.nah, 11, true);
    if (nacht) for (let k = 0; k < 10; k++) { const x = ((k * 23 + 4) % 100) / 100 * W; g += `<line x1="${f(x)}" y1="${f(H)}" x2="${f(x)}" y2="${f(H * .92)}" stroke="#111a33" stroke-width="2"/><circle cx="${f(x)}" cy="${f(H * .92)}" r="${f(H * .006)}" fill="#ffd27a"/>`; }
    return g;
  }
  const wellen = (W, y, h) => { let d = `M0 ${f(y)}`; for (let x = 0; x <= W; x += h * 2) d += `q${f(h * .5)} ${f(-h * .5)} ${f(h)} 0t${f(h)} 0`; return `<path d="${d}" stroke="#4c9fd6" stroke-width="${f(h * .12)}" fill="none" opacity=".25" stroke-linecap="round"/>`; };

  /* ---------- Motive (W/H = Bildschirmgrösse; Motive sitzen am Rand, die Mitte gehört den Kacheln) ---------- */
  const MOTIV = {
    weihnachten: (W, H) => [[.03, .18, .04, '#c8102e'], [.075, .32, .03, '#c9a227'], [.125, .12, .028, '#2f7a4a'], [.88, .14, .032, '#c9a227'], [.93, .3, .045, '#c8102e'],
      [.975, .2, .028, '#2f7a4a'], [.6, .04, .022, '#c8102e'], [.35, .06, .02, '#c9a227']].map(([x, l, r, c]) => kugel(W * x, H * l, H * r, c)).join('') +
      kristall(W * .06, H * .85, H * .06, 3, .14, 10) + kristall(W * .95, H * .75, H * .05, 3, .13, 0),
    winterTag: (W, H) => winterland(W, H, false),
    fruehlingTag: (W, H) => jahreszeitLand(W, H, 'fruehling', false), fruehlingNacht: (W, H) => jahreszeitLand(W, H, 'fruehling', true),
    sommerTag: (W, H) => jahreszeitLand(W, H, 'sommer', false), sommerNacht: (W, H) => jahreszeitLand(W, H, 'sommer', true),
    herbstTag: (W, H) => jahreszeitLand(W, H, 'herbst', false), herbstNacht: (W, H) => jahreszeitLand(W, H, 'herbst', true),
    stadtTag: (W, H) => stadt(W, H, false), stadtNacht: (W, H) => stadt(W, H, true),
    winterNacht: (W, H) => winterland(W, H, true),
    winterKristalle: (W, H) => kristall(W * .93, H * .2, H * .17, 6, .2, 8) + kristall(W * .05, H * .66, H * .13, 5, .17, 22) + kristall(W * .97, H * .92, H * .1, 4.5, .15, 0) +
      kristall(W * .08, H * .25, H * .05, 3, .17, 14) + kristall(W * .5, H * 1.02, H * .08, 4, .13, 5),
    silvester: (W, H) => rakete(W * .92, H * .26, H * .16, ['#e0a400', '#ff5e3a', '#e0a400'], .38, 3) + rakete(W * .07, H * .5, H * .13, ['#c8102e', '#e0a400'], .32, 7) +
      rakete(W * .95, H * .78, H * .1, ['#2f7fd6', '#9b59d0'], .32, 11) + rakete(W * .1, H * .17, H * .06, ['#2f7fd6', '#e0a400'], .32, 5) +
      funkeln(W * .18, H * .36, H * .02, '#e0a400', .4) + funkeln(W * .84, H * .5, H * .025, '#c8102e', .35) + funkeln(W * .04, H * .9, H * .02, '#2f7fd6', .35) + funkeln(W * .97, H * .06, H * .018, '#e0a400', .4),
    halloween: (W, H) => kuerbis(W * .07, H * 1.0, H * .22) + kuerbis(W * .17, H * 1.01, H * .13) + kuerbis(W * .92, H * 1.0, H * .19) + kuerbis(W * .97, H * .6, H * .09) +
      [[.05, .3, 0], [.94, .18, 40], [.1, .5, -30], [.9, .4, 70]].map(([x, y, r]) => `<path transform="translate(${f(W * x)} ${f(H * y)}) rotate(${r}) scale(${f(H / 800)})" d="M0 0c14-22 38-22 40-18-4 18-20 34-40 18z" fill="#c2551f" opacity=".2"/>`).join(''),
    ostern: (W, H) => hase(W * .07, H * .99, H * .28, false) + hase(W * .93, H * .99, H * .22, true) +
      ei(W * .16, H * .95, H * .07, '#ff6fb1', -12) + ei(W * .2, H * .97, H * .055, '#4cc3ff', 10) + ei(W * .84, H * .96, H * .065, '#ffd23f', 8) + ei(W * .8, H * .98, H * .05, '#7de37d', -10) +
      ei(W * .05, H * .3, H * .05, '#c58cff', 15) + ei(W * .95, H * .3, H * .06, '#ff8a3d', -15) + ei(W * .92, H * .45, H * .04, '#4cc3ff', 5),
    sommer: (W, H) => sonne(W * .93, H * .2, H * .07) + schirm(W * .08, H * 1.0, H * .38, '#c8102e', '#ffffff', -8) + schirm(W * .92, H * 1.0, H * .3, '#2f7fd6', '#ffffff', 10) +
      liege(W * .15, H * .99, H * .2, '#2f7fd6', false) + liege(W * .84, H * .99, H * .17, '#c8102e', true) +
      wellen(W, H * .985, H * .025) + funkeln(W * .06, H * .22, H * .02, '#f2b705', .35),
    dreikoenig: (W, H) => kuchen(W, H),   // Bastian 24.12.: «Dreikönigskuchen passt super»
    dreikoenig1: (W, H) => karawane(W, H),
    dreikoenig2: (W, H) => kuchen(W, H),
    dreikoenig3: (W, H) => sternsinger(W, H),
    herbst: (W, H) => zweig(W * -.01, H * .08, W * .16, H * .2, H * .16, ['#d9822b', '#c2551f', '#e0a63a']) + zweig(W * 1.01, H * .12, W * .84, H * .26, H * .14, ['#c2551f', '#e0a63a', '#a8441d']) +
      [[.05, .55, 30, 'b'], [.12, .72, -50, 'a'], [.94, .5, 70, 'a'], [.9, .68, -20, 'b'], [.97, .85, 15, 'a'], [.03, .9, -10, 'a'], [.2, .97, 60, 'b'], [.8, .97, -70, 'b']]
        .map(([x, y, r, t], i) => (t === 'a' ? ahorn : blatt)(W * x, H * y, H * (t === 'a' ? .075 : .06), r, ['#d9822b', '#c2551f', '#e0a63a', '#a8441d'][i % 4])).join(''),
    fruehling: (W, H) => bluetenast(W * .99, -H * .02, W * .86, H * .3, H * .3) + bluetenast(W * .01, -H * .02, W * .12, H * .22, H * .22) +
      tulpe(W * .04, H * 1.01, H * .3, '#e8546b', -4) + tulpe(W * .09, H * 1.01, H * .24, '#f2b705', 6) + tulpe(W * .14, H * 1.01, H * .18, '#c58cff', 10) +
      tulpe(W * .96, H * 1.01, H * .28, '#f2b705', 5) + tulpe(W * .91, H * 1.01, H * .21, '#e8546b', -7) +
      bluete(W * .19, H * .97, H * .025, '#ffffff') + bluete(W * .86, H * .975, H * .022, '#f7c3d4') + bluete(W * .06, H * .6, H * .02, '#f7c3d4') + bluete(W * .95, H * .55, H * .022, '#f4a7c0')
  };

  MOTIV.winter = (W, H) => winterland(W, H, istNacht('sonne', new Date()));   // Standard: Nacht von Sonnenuntergang bis Sonnenaufgang
  const KRANZ_KOPF = W => randBreite(W) < 75;   // zu schmaler Rand (iPad hoch, Handy): Kranz in der Kopfleiste vor der Uhr
  const adventM = n => (W, H) => (KRANZ_KOPF(W) ? '' : adventkranz(W, H, n)) + [[.04, .14, .028, '#c8102e'], [.09, .26, .022, '#c9a227'], [.96, .1, .024, '#c9a227']].map(([x, l, r, c]) => kugel(W * x, H * l, H * r, c)).join('') +
    kristall(W * .07, H * .7, H * .06, 3, .14, 10);
  [1, 2, 3, 4].forEach(n => { MOTIV['advent' + n] = adventM(n); });

  /* ---------- Welches Motiv heute? ---------- */
  function ostersonntag(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    return new Date(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1);
  }
  /* LISTE = alle Motive, die in Einstellungen › Plattform › Hintergründe erscheinen, in der Reihenfolge des Vorrangs
     (gelten zwei am selben Tag, gewinnt das obere). Neues Motiv: Zeichnung in MOTIV, dann hier eine Zeile mit
     k (Name), l (Bezeichnung), zeit (Text für die Einstellungen), ist(d) (automatischer Zeitraum), vor (Motiv für die kleine Vorschau),
     frei: true sobald Bastian es freigegeben hat (vorher nur Vorschau ?hg=<name>). Optional motiv(d): welches MOTIV an diesem Tag gezeichnet wird.
     Motiv mit Tag- und Nachtfassung: tag: '<MOTIV>', nacht: '<MOTIV>' angeben – dann wählt man in den Einstellungen, wann die Nacht kommt (siehe istNacht).
     In den Einstellungen kann man jedes Motiv ausschalten oder ihm einen eigenen Zeitraum geben (gilt dann statt ist). */
  const LISTE = [
    { k: 'silvester', l: 'Silvester / Neujahr (Feuerwerk)', zeit: '31.12. – 1.1.', frei: true, ist: d => d.mo === 12 && d.t === 31 || d.mo === 1 && d.t === 1 },
    { k: 'weihnachten', l: 'Weihnachten (Christbaumkugeln)', zeit: '24. – 26.12.', frei: true, ist: d => d.mo === 12 && d.t >= 24 && d.t <= 26 },
    { k: 'advent', l: 'Advent (Kranz, jede Woche eine Kerze mehr)', zeit: '1. Advent – 23.12.', frei: true, vor: 'advent2',
      ist: d => d.tag >= d.advent1 && (d.mo === 11 || d.mo === 12 && d.t <= 23),
      motiv: d => 'advent' + (d.tag < d.advent1 ? 1 : Math.min(4, Math.floor(Math.round((d.tag - d.advent1) / 864e5) / 7) + 1)) },
    { k: 'dreikoenig', l: 'Dreikönig (Dreikönigskuchen)', zeit: '6.1.', frei: true, ist: d => d.mo === 1 && d.t === 6 },
    { k: 'halloween', l: 'Halloween (Kürbisse)', zeit: '31.10.', frei: true, ist: d => d.mo === 10 && d.t === 31 },
    { k: 'ostern', l: 'Ostern (Osterhasen und Eier)', zeit: 'Karfreitag – Ostermontag', frei: true, ist: d => d.o >= -2 && d.o <= 1 },
    { k: 'sommer', l: 'Sommer (Sonne, Strand)', zeit: 'Juni – August', frei: true, ist: d => d.mo >= 6 && d.mo <= 8 },
    { k: 'herbst', l: 'Herbst (Laub)', zeit: 'September – November', frei: false, ist: d => d.mo >= 9 && d.mo <= 11 },
    { k: 'fruehling', l: 'Frühling (Blüten, Tulpen)', zeit: 'März – Mai', frei: false, ist: d => d.mo >= 3 && d.mo <= 5 },
    { k: 'winter', l: 'Winterlandschaft (Tag und Nacht)', zeit: 'Dezember – Februar, wenn kein Fest ist', frei: true, vor: 'winterTag', tag: 'winterTag', nacht: 'winterNacht', ist: d => d.mo === 12 || d.mo <= 2 }
  ];
  const FREI_ALT = FREI;   // FREI (oben) bleibt gültig: was dort steht, gilt als freigegeben, auch ohne frei: true
  const istFrei = e => e.frei || FREI_ALT.includes(e.k) || (e.k === 'advent' && FREI_ALT.includes('advent1'));
  const mmtt = s => { const m = /^(\d\d)-(\d\d)$/.exec(s || ''); return m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31 ? +m[1] * 100 + +m[2] : 0; };
  /* von/bis «MM-TT», jedes Jahr; von > bis = über Neujahr (z. B. 12-27 bis 02-28) */
  function imZeitraum(d, von, bis) {
    const a = mmtt(von), b = mmtt(bis), x = d.mo * 100 + d.t; if (!a || !b) return false;
    return a <= b ? x >= a && x <= b : x >= a || x <= b;
  }
  function tagInfo(dt) {
    const y = dt.getFullYear(), mo = dt.getMonth() + 1, t = dt.getDate(), tag = new Date(y, mo - 1, t);
    const advent4 = new Date(y, 11, 24 - new Date(y, 11, 24).getDay());   // 4. Advent = letzter Sonntag bis 24.12.
    return { y, mo, t, tag, advent1: new Date(y, 11, advent4.getDate() - 21), o: Math.round((tag - ostersonntag(y)) / 864e5) };
  }
  /* ---------- Tag oder Nacht? (Bastian 28.12.: Sonnenaufgang bis Sonnenuntergang = Tag ist sein Favorit) ----------
     tn: 'sonne' (Standard; Sonnenzeiten aus Datum und Startort der Plattform, ohne Internet), 'block' (wie die Begrüssung der Startseite:
     Nacht = «Guten Abend» 17–4 Uhr), 'tag' (immer Tag), 'nacht' (immer Nacht). */
  function ort() { try { const h = window.FWPlattform && FWPlattform.home(); if (h && isFinite(h[0]) && isFinite(h[1])) return h; } catch (e) {} return [47.4655, 9.5905]; }
  function sonnenzeiten(dt, lat, lng) {   // NOAA-Näherung, genau auf wenige Minuten; gibt { auf, unter } als Date (lokale Zeit des Geräts)
    if (lat == null) [lat, lng] = ort();
    const rad = Math.PI / 180, t0 = Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()), n = Math.floor((t0 - Date.UTC(2000, 0, 1, 12)) / 864e5) + 1;
    const J = n - lng / 360, M = (357.5291 + .98560028 * J) % 360, C = 1.9148 * Math.sin(M * rad) + .02 * Math.sin(2 * M * rad) + .0003 * Math.sin(3 * M * rad);
    const L = (M + C + 180 + 102.9372) % 360, Jt = J + .0053 * Math.sin(M * rad) - .0069 * Math.sin(2 * L * rad);
    const dek = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad)), cw = (Math.sin(-.833 * rad) - Math.sin(lat * rad) * Math.sin(dek)) / (Math.cos(lat * rad) * Math.cos(dek));
    const mitte = Date.UTC(2000, 0, 1, 12) + Jt * 864e5;
    if (cw >= 1) return { auf: new Date(mitte), unter: new Date(mitte) };   // Polarnacht (nicht in der Schweiz)
    if (cw <= -1) return { auf: new Date(t0), unter: new Date(t0 + 864e5 - 1) };
    const w = Math.acos(cw) / rad / 360 * 864e5;
    return { auf: new Date(mitte - w), unter: new Date(mitte + w) };
  }
  function istNacht(tn, dt) {
    dt = dt || new Date();
    if (tn === 'tag') return false;
    if (tn === 'nacht') return true;
    if (tn === 'block') { const h = dt.getHours(); return h >= 17 || h < 4; }
    const s = sonnenzeiten(dt); return dt < s.auf || dt >= s.unter;
  }
  const TN = [['sonne', 'Tag von Sonnenaufgang bis Sonnenuntergang'], ['block', 'Nach Tageszeit wie die Begrüssung (Nacht 17 – 4 Uhr)'], ['tag', 'Immer Tag'], ['nacht', 'Immer Nacht']];

  /* Einstellungen der Feuerwehr (Einstellungen › Plattform › Hintergründe), Feld «hg» in config/plattform (JSON-Text):
     { apps: false = nur Startseite, m: { <k>: { aus: true, von: 'MM-TT', bis: 'MM-TT', tn } }, b: [ eigene Bilder { id, n, an, von, bis, s (1 blass, 2 mittel, 3 kräftig), u, idN (Nachtbild), uN, tn } ] } */
  function einstellungen() {
    let s = '';
    try { s = window.FWPlattform ? FWPlattform.get().hg || '' : (JSON.parse(localStorage.getItem('fw-plattform') || '{}').hg || ''); } catch (e) {}
    try { const o = JSON.parse(s || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  /* heute(dt, cfg): Name des Motivs (Zeichnung) oder 'bild:<id>' (eigenes Bild) für diesen Tag, sonst ''. Ohne cfg = Standard (alles an). */
  function heute(dt, cfg) {
    dt = dt || new Date();
    const d = tagInfo(dt), c = cfg || {}, M = c.m || {};
    for (const b of Array.isArray(c.b) ? c.b : []) if (b && b.an !== false && b.id && imZeitraum(d, b.von, b.bis)) return 'bild:' + (b.idN && istNacht(b.tn, dt) ? b.idN : b.id);
    for (const e of LISTE) {
      const o = M[e.k] || {}; if (o.aus || !istFrei(e)) continue;
      if (o.von && o.bis ? imZeitraum(d, o.von, o.bis) : e.ist(d)) return e.nacht ? (istNacht(o.tn, dt) ? e.nacht : e.tag) : e.motiv ? e.motiv(d) : e.k;
    }
    return '';
  }
  /* Ohne Einstellungen, alle Motive, auch nicht freigegebene (wie früher, für Tests) */
  const heuteRoh = dt => { const d = tagInfo(dt); for (const e of LISTE) if (e.ist(d)) return e.motiv ? e.motiv(d) : e.k; return ''; };

  /* ---------- Eigene Bilder (Firestore config/hgbild-<id> { d: data:-URL, u }) ----------
     Geholt wird ein Bild nur, wenn es heute läuft und auf dem Gerät nicht schon in diesem Stand liegt («fw-hgbild» { id, u, d }).
     Die Seite wartet nie darauf: zuerst ohne Bild, nachher eingeblendet. */
  const BKEY = 'fw-hgbild', PROJECT = 'asue-e0f21';
  const okBild = d => typeof d === 'string' && /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(d);
  // Auf dem Gerät höchstens 2 Bilder (Tag- und Nachtbild), das zuletzt gebrauchte zuerst
  const cacheListe = () => { try { const o = JSON.parse(localStorage.getItem(BKEY) || 'null'); return (Array.isArray(o) ? o : o ? [o] : []).filter(x => x && x.id && okBild(x.d)); } catch (e) { return []; } };
  function bildCache(id) { return cacheListe().find(o => o.id === id) || null; }
  function bildMerken(id, u, d) {
    const l = cacheListe().filter(o => o.id !== id); if (okBild(d)) l.unshift({ id, u, d });
    for (let n = Math.min(2, l.length); n >= 0; n--) { try { if (n) localStorage.setItem(BKEY, JSON.stringify(l.slice(0, n))); else localStorage.removeItem(BKEY); return; } catch (e) {} }
  }
  let holt = '';
  function bildHolen(id, u) {
    if (holt === id || navigator.onLine === false || !/^[a-z0-9]{4,24}$/.test(id)) return;   // auch im Demo: das Bild ist öffentlich, es wird nur gelesen
    holt = id;
    fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/config/hgbild-${id}`)
      .then(r => r.ok ? r.json() : null).then(j => {
        const f = j && j.fields || {}, d = f.d && f.d.stringValue, uu = f.u && (Number(f.u.integerValue) || f.u.doubleValue);
        if (okBild(d)) { bildMerken(id, uu || u || 0, d); zeichnen(); }
      }).catch(() => {}).finally(() => { holt = ''; });
  }

  /* ---------- Zeichnen ---------- */
  const q = new URLSearchParams(location.search), vorschau = MOTIV[q.get('hg')] ? q.get('hg') : '';
  const START = /\/start\/(index\.html)?$/.test(location.pathname);   // Kranz in der Kopfleiste nur auf der Startseite
  const STAERKE = { 1: .3, 2: .5, 3: .8 };
  let box, tl, zuletzt = '';
  function zeichnen() {
    let aus = false; try { aus = localStorage.getItem('fw-hintergrund') === 'aus'; } catch (e) {}
    const cfg = einstellungen();
    if (!START && cfg.apps === false) aus = true;
    let m = vorschau || (aus ? '' : heute(new Date(), cfg)), bild = null; zuletzt = m;
    if (m.startsWith('bild:')) {
      const id = m.slice(5), e = (cfg.b || []).find(x => x.id === id || x.idN === id) || {}, u = id === e.idN ? e.uN : e.u;
      let c = bildCache(id);
      if (!c || (u && c.u !== u)) setTimeout(() => bildHolen(id, u), 300);
      if (!c && id === e.idN) c = bildCache(e.id);   // Nachtbild noch nicht da: solange das Tagbild
      if (c) bild = { d: c.d, op: (STAERKE[e.s] || STAERKE[1]) * (START ? 1 : .6) };   // in den Apps blasser: Text steht dort oft direkt auf dem Hintergrund
      if (!bild) m = heute(new Date(), { ...cfg, b: [] });   // bis das Bild da ist: das normale Motiv
    }
    const an = !!bild || (!!m && !!MOTIV[m]);
    document.documentElement.classList.toggle('fwhg', an);
    const alt = document.getElementById('fwhgKranz'); if (alt) alt.remove();
    if (!an) { if (box) { box.remove(); box = null; } return; }
    if (!box) { box = document.createElement('div'); box.id = 'fwhg'; box.setAttribute('aria-hidden', 'true'); document.body.prepend(box); }
    if (bild) {
      box.dataset.motiv = 'bild'; box.innerHTML = '';
      box.style.cssText = `background:url("${bild.d}") center/cover no-repeat;opacity:${bild.op}`;
      return;
    }
    box.style.cssText = '';
    const uhr = document.getElementById('clock'), wk = /^advent(\d)$/.exec(m);
    if (wk && uhr && START && KRANZ_KOPF(innerWidth)) {   // Kranz in der roten Kopfleiste, helle Kerzen damit man sie auf Rot sieht
      const r = 26, k = document.createElement('span'); k.id = 'fwhgKranz'; k.setAttribute('aria-hidden', 'true');
      k.innerHTML = `<svg viewBox="0 0 ${r * 2.5} ${r * 2}" width="${r * 2.5}" height="${r * 2}" style="display:block">${adventkranz(0, 0, +wk[1], { cx: r * 1.25, cy: r * 1.5, r }).replace(/#c8102e/g, '#f4efe6').replace(/#e0475e/g, '#ffffff')}</svg>`;
      k.style.cssText = 'flex:none;margin-right:-6px'; uhr.before(k);
    }
    const W = innerWidth, H = innerHeight;
    box.dataset.motiv = m;
    box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%">${MOTIV[m](W, H)}</svg>`;
  }
  /* Kleine Vorschau eines Motivs (für die Einstellungen): SVG-Text, gezeichnet für W×H und verkleinert */
  function vorschauSvg(k, W, H) {
    const e = LISTE.find(x => x.k === k), m = MOTIV[k] ? k : e && (e.vor || e.k);
    if (!MOTIV[m]) return '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">${MOTIV[m](W, H)}</svg>`;
  }
  function start() {
    const css = document.createElement('style');
    css.textContent = '#fwhg{position:fixed;inset:0;z-index:-1;pointer-events:none}#fwhg svg{display:block}' +
      'html.fwhg{background:var(--bg,var(--fwhg-bg,#efedea))}html.fwhg body{background:transparent}html.fwhg{--tile:light-dark(rgba(244,244,243,.86),rgba(27,30,33,.86))}' +
      (START ? '' : '#fwhg>svg{opacity:.6}');   // in den Apps blasser: Lesbarkeit im Einsatz geht vor
    document.head.appendChild(css);
    // Seiten ohne --bg (z. B. QR-Seiten mit farbigem Grund): bisherige Farbe des body bleibt unter dem Motiv
    try { const bg = getComputedStyle(document.body).backgroundColor; if (bg) document.documentElement.style.setProperty('--fwhg-bg', bg); } catch (e) {}
    zeichnen();
    addEventListener('resize', () => { clearTimeout(tl); tl = setTimeout(zeichnen, 250); });
    addEventListener('fwplattform', () => zeichnen());   // neue Einstellungen der Feuerwehr angekommen
    document.addEventListener('visibilitychange', () => { if (!document.hidden) zeichnen(); });   // neuer Tag → neues Motiv
    // Wechsel Tag ↔ Nacht auch bei offener Seite (z. B. Bildschirm im Magazin): alle 5 Minuten nachsehen, gezeichnet wird nur bei einem Wechsel
    setInterval(() => { if (document.hidden || vorschau) return; let aus = false; try { aus = localStorage.getItem('fw-hintergrund') === 'aus'; } catch (e) {}
      const c = einstellungen(); if (!aus && !(!START && c.apps === false) && heute(new Date(), c) !== zuletzt) zeichnen(); }, 300000);
  }
  window.FWHintergrund = { heute, heuteRoh, sonnenzeiten, istNacht, TN, ort, zeichnen, MOTIV, LISTE, istFrei, imZeitraum, tagInfo, einstellungen, vorschauSvg, okBild, bildMerken, bildCache, kranz: (n, r) => adventkranz(0, 0, n, { cx: r * 1.25, cy: r * 1.5, r }) };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
