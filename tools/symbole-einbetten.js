/* App-Symbole direkt in die Seiten einbetten (läuft beim Veröffentlichen, .github/workflows/pages.yml).
   Ersetzt in allen web/**.html  src="../shared/symbole/<id>.svg"  durch das Symbol selbst (data:-Adresse).
   So braucht die Startseite für die ~30 Symbole keine einzige Anfrage mehr; sie erscheinen sofort, auch bei
   langsamer Leitung oder wenn ein Virenschutz SVG-Dateien prüft. Im Repository bleiben die normalen Pfade stehen.
   Aufruf (im Repository-Ordner): node tools/symbole-einbetten.js */
const fs = require('fs'), path = require('path');
const WEB = path.join(__dirname, '..', 'web'), SYM = path.join(WEB, 'shared', 'symbole');
const RE = /src="((?:\.\.\/)+|\/Handy-App\/)shared\/symbole\/([a-z0-9-]+)\.svg"/g;
const data = id => 'data:image/svg+xml,' + fs.readFileSync(path.join(SYM, id + '.svg'), 'utf8').trim()
  .replace(/\s+/g, ' ').replace(/"/g, "'").replace(/[%#<>{}|\\^`\r\n]/g, c => encodeURIComponent(c));
let files = 0, n = 0;
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { if (f.name !== 'vendor' && f.name !== 'node_modules') walk(p); continue; }
    if (!f.name.endsWith('.html')) continue;
    const s = fs.readFileSync(p, 'utf8');
    let k = 0;
    const o = s.replace(RE, (m, pre, id) => { if (!fs.existsSync(path.join(SYM, id + '.svg'))) return m; k++; return 'src="' + data(id) + '"'; });
    if (k) { fs.writeFileSync(p, o); files++; n += k; }
  }
})(WEB);
console.log('Symbole eingebettet:', n, 'in', files, 'Seiten');
