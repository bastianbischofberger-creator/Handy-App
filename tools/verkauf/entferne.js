// Verkaufs-Build der Polizei Lagekarte: entfernt im Haupt-Skript von privat/index.html alle Teile,
// die nur die Feuerwehr-Lagekarte braucht. Arbeitet auf dem Syntaxbaum (acorn), ändert aber nur
// die betroffenen Textstellen, damit Formatierung und Kommentare für den Kunden lesbar bleiben.
//
// 1. Bekannte Werte einsetzen: CFG.privat = true, printOnly = false, window.FWDemo = nicht vorhanden.
//    Daraus folgen if/else, ?:, && und || mit festem Ergebnis; der nie erreichte Zweig fällt weg.
// 2. Danach unbenutzte Funktionen und Konstanten entfernen (wiederholt, bis nichts mehr wegfällt).
'use strict';
const acorn = require('acorn');
const walk = require('acorn-walk');

let SRC = '';
const src_ = (n) => SRC.slice(n.start, n.end);
const parse = (src) => acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowAwaitOutsideFunction: true });

// Wert eines Ausdrucks, wenn er feststeht: true / false, sonst undefined
function known(n) {
  if (!n) return undefined;
  if (n.type === 'Literal' && typeof n.value === 'boolean') return n.value;
  if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'CFG' && n.property.name === 'privat') return true;
  if (n.type === 'Identifier' && n.name === 'printOnly') return false;
  if (n.type === 'MemberExpression' && !n.computed && n.object.type === 'Identifier' && n.object.name === 'window' && n.property.name === 'FWDemo') return false;
  // Modus «druck» (Kartendruck A1) gibt es nur in der Feuerwehr-Lagekarte
  if (n.type === 'BinaryExpression' && (n.operator === '===' || n.operator === '!==') && n.right.type === 'Literal' && n.right.value === 'druck'
    && src_(n.left) === 'mode.kind') return n.operator === '!==';
  if (n.type === 'UnaryExpression' && n.operator === '!') { const v = known(n.argument); return v === undefined ? undefined : !v; }
  if (n.type === 'LogicalExpression') {
    const a = known(n.left), b = known(n.right);
    if (n.operator === '&&') { if (a === false) return false; if (a === true && b !== undefined) return b; if (b === false && pure(n.left)) return false; }
    if (n.operator === '||') { if (a === true) return true; if (a === false && b !== undefined) return b; if (b === true && pure(n.left)) return true; }
  }
  return undefined;
}
// ohne Nebenwirkung (darf weggelassen werden)
function pure(n) {
  if (n.type === 'Identifier' || n.type === 'Literal') return true;
  if (n.type === 'MemberExpression') return !n.computed && pure(n.object);
  if (n.type === 'UnaryExpression') return pure(n.argument);
  if (n.type === 'LogicalExpression' || n.type === 'BinaryExpression') return pure(n.left) && pure(n.right);
  return false;
}
const NEEDS_PARENS = new Set(['LogicalExpression', 'BinaryExpression', 'ConditionalExpression', 'AssignmentExpression', 'SequenceExpression', 'ArrowFunctionExpression']);

// Text eines Blocks ohne geschweifte Klammern, Einrückung um eine Stufe zurück
function blockInner(src, node) {
  if (node.type !== 'BlockStatement') return src.slice(node.start, node.end);
  if (!node.body.length) return '';
  let t = src.slice(node.body[0].start, node.body[node.body.length - 1].end);
  return t.replace(/\n {2}/g, '\n');
}
// Anfang der Zeile, wenn vor dem Knoten nur Leerraum steht (damit ganze Zeilen verschwinden)
function lineStart(src, pos) { let i = pos; while (i > 0 && (src[i - 1] === ' ' || src[i - 1] === '\t')) i--; return (i === 0 || src[i - 1] === '\n') ? i : pos; }
function lineEnd(src, pos) {
  let i = pos; while (i < src.length && (src[i] === ' ' || src[i] === '\t')) i++;
  if (src.startsWith('//', i)) { const nl = src.indexOf('\n', i); i = nl < 0 ? src.length : nl; } // Kommentar am Zeilenende gehört dazu
  return src[i] === '\n' ? i + 1 : pos;
}
// zugehörige Kommentarzeilen direkt darüber mitnehmen
function withComments(src, start) {
  let s = lineStart(src, start);
  if (s !== start && src.slice(s, start).trim()) return start;
  for (;;) {
    const prevEnd = s - 1; if (prevEnd <= 0) break;
    const ps = src.lastIndexOf('\n', prevEnd - 1) + 1;
    const line = src.slice(ps, prevEnd).trim();
    if (line.startsWith('//')) s = ps; else break;
  }
  return s;
}

// Ein Durchgang: sammelt nicht überlappende Ersetzungen und wendet sie an
function foldOnce(src) {
  const ast = parse(src), edits = [];
  SRC = src;
  const fnBodies = new Set();
  walk.full(ast, (n) => { if (/Function/.test(n.type) && n.body.type === 'BlockStatement') fnBodies.add(n.body); });
  const add = (start, end, text) => { if (!edits.some((e) => start < e.end && e.start < end)) edits.push({ start, end, text }); };
  // Ausdruck n durch Teil keep ersetzen; Klammern nur wo nötig
  const replaceExpr = (n, keep) => {
    const t = src.slice(keep.start, keep.end);
    let i = n.start - 1; while (i >= 0 && /\s/.test(src[i])) i--;
    let j = n.end; while (j < src.length && /\s/.test(src[j])) j++;
    const inParens = src[i] === '(' && src[j] === ')';
    if (!inParens) { add(n.start, n.end, NEEDS_PARENS.has(keep.type) ? '(' + t + ')' : t); return; }
    // Klammer davor gehört zu einer Gruppe (nicht zu if/Aufruf): bei einfachem Rest weglassen
    let k = i - 1; while (k >= 0 && /\s/.test(src[k])) k--;
    const grouping = !/[\w$)\]]/.test(src[k] || '');
    if (grouping && !NEEDS_PARENS.has(keep.type)) add(i, j + 1, t); else add(n.start, n.end, t);
  };
  walk.full(ast, (n) => {
    if (n.type === 'IfStatement') {
      const v = known(n.test); if (v === undefined) return;
      const keep = v ? n.consequent : n.alternate;
      if (keep) add(n.start, n.end, blockInner(src, keep));
      else add(lineStart(src, n.start), lineEnd(src, n.end), '');
    } else if (n.type === 'ConditionalExpression') {
      const v = known(n.test); if (v === undefined) return;
      replaceExpr(n, v ? n.consequent : n.alternate);
    } else if (n.type === 'LogicalExpression') {
      const a = known(n.left), b = known(n.right), v = known(n);
      if (v !== undefined && (a !== undefined || b !== undefined)) { add(n.start, n.end, String(v)); return; }
      // bekannter Teil fällt weg: true && X → X, false || X → X (X && true, X || false ebenso)
      const keep = (n.operator === '&&' ? a === true : a === false) ? n.right : (n.operator === '&&' ? b === true : b === false) ? n.left : null;
      if (keep) replaceExpr(n, keep);
    } else if (n.type === 'ArrayExpression') {
      // ...([]) in Listen weglassen
      n.elements.forEach((el, i) => {
        if (!el || el.type !== 'SpreadElement') return;
        let arg = el.argument; if (arg.type === 'ArrayExpression' && arg.elements.length === 0) {
          let s = lineStart(src, el.start), e = el.end;
          const m = /^\s*,/.exec(src.slice(e)); if (m) e += m[0].length;
          add(s, lineEnd(src, e), '');
        }
      });
    } else if (n.type === 'BlockStatement' || n.type === 'Program') {
      // Anweisungen nach einem unbedingten return fallen weg
      const last = n.body[n.body.length - 1];
      if (n.type === 'BlockStatement' && last && last.type === 'ReturnStatement' && !last.argument && fnBodies.has(n)) {
        if (lineStart(src, last.start) !== last.start) add(lineStart(src, last.start), lineEnd(src, last.end), ''); // eigene Zeile
        else add(n.body.length > 1 ? n.body[n.body.length - 2].end : n.start + 1, last.end, n.body.length > 1 ? '' : ' ');
        return;
      }
      const i = n.body.findIndex((s) => s.type === 'ReturnStatement');
      if (i >= 0 && i < n.body.length - 1) add(n.body[i].end, n.body[n.body.length - 1].end, '');
    }
  });
  // geklammerte Ausdrücke ohne Inhalt: «...([])» schon oben; leere Blöcke bleiben
  edits.sort((x, y) => y.start - x.start);
  for (const e of edits) src = src.slice(0, e.start) + e.text + src.slice(e.end);
  return { src, n: edits.length };
}

// Unbenutzte Funktionen und Konstanten (ohne Nebenwirkung beim Anlegen) entfernen.
// Erreichbar ist, was vom übrigen Code aus (auch über andere erreichbare Funktionen) verwendet wird.
function dropUnused(src, keep) {
  const ast = parse(src), decls = [];
  SRC = src;
  walk.full(ast, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id) decls.push({ name: n.id.name, node: n });
    if (n.type === 'VariableDeclaration' && n.declarations.length === 1) {
      const d = n.declarations[0];
      if (d.id.type === 'Identifier' && (!d.init || ['ArrowFunctionExpression', 'FunctionExpression', 'Literal', 'ObjectExpression', 'ArrayExpression', 'TemplateLiteral', 'Identifier'].includes(d.init.type) || ((d.init.type === 'BinaryExpression' || d.init.type === 'MemberExpression') && pure(d.init))))
        decls.push({ name: d.id.name, node: n });
    }
  });
  const owner = (pos) => { let best = null; for (const d of decls) if (d.node.start <= pos && pos < d.node.end && (!best || d.node.end - d.node.start < best.node.end - best.node.start)) best = d; return best; };
  const edges = new Map(), rootRefs = new Set();
  walk.fullAncestor(ast, (n, anc) => {
    if (n.type !== 'Identifier') return;
    const p = anc[anc.length - 2];
    if (p && (p.type === 'FunctionDeclaration' && p.id === n)) return;
    if (p && p.type === 'VariableDeclarator' && p.id === n) return;
    if (p && p.type === 'MemberExpression' && p.property === n && !p.computed) return;
    if (p && p.type === 'Property' && p.key === n && !p.computed && !p.shorthand) return;
    const o = owner(n.start);
    if (!o) rootRefs.add(n.name);
    else { if (!edges.has(o)) edges.set(o, new Set()); edges.get(o).add(n.name); }
  });
  const reach = new Set([...rootRefs, ...keep]), todo = [...reach];
  while (todo.length) {
    const name = todo.pop();
    for (const d of decls) if (d.name === name) for (const r of edges.get(d) || []) if (!reach.has(r)) { reach.add(r); todo.push(r); }
  }
  const edits = [];
  for (const d of decls) {
    if (reach.has(d.name)) continue;
    const s = withComments(src, d.node.start), e = lineEnd(src, d.node.end);
    if (!edits.some((x) => s < x.end && x.start < e)) edits.push({ start: s, end: e, name: d.name });
  }
  // nur äusserste Stücke
  const outer = edits.filter((x) => !edits.some((y) => y !== x && y.start <= x.start && x.end <= y.end));
  outer.sort((x, y) => y.start - x.start);
  for (const e of outer) src = src.slice(0, e.start) + src.slice(e.end);
  return { src, removed: edits.map((e) => e.name) };
}

// Funktionen ohne Inhalt (nur «return;») samt ihren Aufrufen als eigene Anweisung entfernen
function dropNoops(src) {
  const ast = parse(src), noop = new Set(), edits = [];
  walk.full(ast, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id && !n.async && n.body.body.every((s) => s.type === 'ReturnStatement' && !s.argument)) noop.add(n.id.name);
  });
  walk.fullAncestor(ast, (n, anc) => {
    const p = anc[anc.length - 2];
    if (!p || (p.type !== 'BlockStatement' && p.type !== 'Program')) return;
    if (n.type === 'ExpressionStatement' && n.expression.type === 'CallExpression' && n.expression.callee.type === 'Identifier'
      && noop.has(n.expression.callee.name) && n.expression.arguments.every(pure)) {
      const s = lineStart(src, n.start), e = lineEnd(src, n.end);
      edits.push(s === n.start || e === n.end ? { start: n.start, end: n.end } : { start: s, end: e });
    }
  });
  edits.sort((x, y) => y.start - x.start);
  for (const e of edits) src = src.slice(0, e.start) + src.slice(e.end);
  return { src, n: edits.length };
}

function clean(js, keep = []) {
  const removed = [];
  for (let round = 0; round < 50; round++) {
    let changed = false;
    for (;;) { const r = foldOnce(js); js = r.src; if (!r.n) break; changed = true; }
    const z = dropNoops(js); js = z.src; if (z.n) changed = true;
    const u = dropUnused(js, keep); js = u.src; removed.push(...u.removed);
    if (u.removed.length) changed = true;
    if (!changed) break;
  }
  js = js.replace(/\n([ \t]*\n){2,}/g, '\n\n'); // höchstens eine Leerzeile
  parse(js); // muss gültig bleiben
  return { js, removed };
}
module.exports = { clean, parse };
