// ── js/01-data.js ── Konstanten, Zufall, Spiel-Prüfung ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('01-data');

const LS_KEY = 'zugabe-v1';
// Kartengrößen: 2×2 bis 12×12 (die mitgelieferten Spiele nutzen 3, 4, 5, 7 und 9; eigene Spielbretter dürfen jede Größe dazwischen).
const MIN_GROESSE = 2;
const MAX_GROESSE = 12;
const GROESSEN = Array.from({ length: MAX_GROESSE - MIN_GROESSE + 1 }, (_, i) => MIN_GROESSE + i);
const MAX_KURZ = 20;          // empfohlene Höchstlänge eines Kurztextes auf dem Feld
const ZIELE = ['linie', 'vollbild'];
const MAX_FELD_LEN = 80;
const MAX_INFO = 200;           // Länge des Info-Texts zu einem Feld
const MAX_COUNT = 99;           // höchster Zählerstand eines Felds (wie oft es "geschafft" wurde)

// Datum als "JJJJ-MM-TT" (lokale Zeit) - so speichert auch das Datumsfeld.
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// Gültiges Kalenderdatum im Format JJJJ-MM-TT (Jahre 1900 bis 2200, Schaltjahre beachtet)?
function isValidDate(s) {
  const m = typeof s === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  if (!m) return false;
  const y = +m[1], mo = +m[2], da = +m[3];
  if (y < 1900 || y > 2200) return false;
  const dt = new Date(Date.UTC(y, mo - 1, da));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === da;
}
// "2026-11-22" -> "22.11.2026" (leer bei ungültigem Datum)
function formatDate(s) { return isValidDate(s) ? s.slice(8) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : ''; }

// Maskiert Text für innerHTML. Alles, was aus Daten oder Speicherstand kommt, läuft hier durch.
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Kleiner, deterministischer Zufallsgenerator (gleicher Seed = gleiche Folge).
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffleSeeded(arr, seed) {
  const rnd = mulberry32(seed);
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Freifelder eines Spiels (Positionen auf der Karte, zeilenweise von 0 an).
// Nur das mittlere Feld, und nur bei ungerader Größe.
function freePositions(game) {
  return (game.freiMitte && game.groesse % 2 === 1) ? [(game.groesse * game.groesse - 1) / 2] : [];
}
// Wie viele Felder aus der Liste auf eine Karte kommen.
function felderBenoetigt(game) {
  return game.groesse * game.groesse - freePositions(game).length;
}

const MAX_PUNKTE = 12;
const MAX_EIGENE = 10;        // so viele eigene Einträge sind in einem Kombi-Feld mit eigene: true möglich
const MAX_EIGENE_LEN = 40;    // Länge eines eigenen Eintrags
// Ein Eintrag in "felder" ist entweder ein Text oder ein Kombi-Feld { text, punkte: [...], ab: Zahl }.
// Auf der Karte wird daraus eine Zelle { t, p, ab } (gleiche Form für gespeicherte Karten).
function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
// Zählfeld: Daten { text, zaehlfeld: true, ab, einheit } bzw. Zelle auf der Karte { t, ab, z: true, u }.
// Es wird hochgezählt (0 bis MAX_ZAHL) und gilt ab dem Schwellwert ab als geschafft.
const MAX_ZAHL = 999;
const MAX_EINHEIT = 20;
function isCounterEntry(f) { return isObj(f) && (f.zaehlfeld === true || f.z === true); }
function isCounterCell(c) { return isObj(c) && c.z === true; }
// Kombi-Feld = jedes andere Objekt (Daten { text, punkte, ab } bzw. Zelle { t, p, ab }).
function isComboEntry(f) { return isObj(f) && !isCounterEntry(f); }
// Kombi- oder Zählfeld (alles, was kein einfacher Text ist).
function isSpecialEntry(f) { return isObj(f); }
function feldText(f) { return isObj(f) ? f.text : f; }
// Die Felder eines Spiels nach Art sortiert, Schlüssel = Text wie auf der Karte (auf MAX_FELD_LEN gekürzt):
// Je Feld-Typ (FIELD_TYPES): { text: Map, combo: Map, counter: Map }, jeweils Text -> Feld im Spiel.
function fieldIndex(game) {
  const index = { text: new Map(), combo: new Map(), counter: new Map() };
  game.felder.forEach(f => {
    const key = String(feldText(f)).slice(0, MAX_FELD_LEN);
    index[entryType(f).id].set(key, f);
  });
  return index;
}

// Prüft ein Zählfeld. Rückgabe: Liste von Fehlertexten (leer = in Ordnung).
function counterProblems(f) {
  const out = [];
  const ok = typeof f.text === 'string' && f.text.trim();
  const name = ok ? f.text : '(ohne Text)';
  if (!ok) out.push('Zählfeld ohne text');
  if (f.zaehlfeld !== undefined && f.zaehlfeld !== true) out.push('Zählfeld "' + name + '": zaehlfeld muss true sein');
  if (!Number.isInteger(f.ab) || f.ab < 1 || f.ab > MAX_ZAHL) out.push('Zählfeld "' + name + '": ab muss eine ganze Zahl von 1 bis ' + MAX_ZAHL + ' sein');
  if (f.einheit !== undefined && (typeof f.einheit !== 'string' || !f.einheit.trim() || f.einheit.trim().length > MAX_EINHEIT)) {
    out.push('Zählfeld "' + name + '": einheit muss ein Text mit 1 bis ' + MAX_EINHEIT + ' Zeichen sein');
  }
  if (f.punkte !== undefined || f.eigene !== undefined) out.push('Zählfeld "' + name + '": punkte und eigene gibt es nur bei Kombi-Feldern');
  return out;
}

// Prüft ein Kombi-Feld. Rückgabe: Liste von Fehlertexten (leer = in Ordnung).
// Mit eigene: true darf man zusätzlich eigene Einträge eintragen (Freitext); sie zählen wie abgehakte Punkte.
function comboProblems(f) {
  const out = [];
  const ok = typeof f.text === 'string' && f.text.trim();
  const name = ok ? f.text : '(ohne Text)';
  if (!ok) out.push('Kombi-Feld ohne text');
  if (f.zaehlfeld !== undefined) out.push('Kombi-Feld "' + name + '": zaehlfeld muss true sein und gehört zu einem Zählfeld (ohne punkte)');
  if (f.eigene !== undefined && typeof f.eigene !== 'boolean') out.push('Kombi-Feld "' + name + '": eigene muss true oder false sein');
  if (f.eigeneHinweis !== undefined && typeof f.eigeneHinweis !== 'string') out.push('Kombi-Feld "' + name + '": eigeneHinweis muss ein Text sein');
  const eig = f.eigene === true;
  const minP = eig ? 0 : 2;
  const p = f.punkte;
  if (!Array.isArray(p) || p.length < minP || p.length > MAX_PUNKTE || p.some(x => typeof x !== 'string' || !x.trim())) {
    out.push('Kombi-Feld "' + name + '": punkte braucht ' + minP + ' bis ' + MAX_PUNKTE + ' nicht-leere Texte');
  } else {
    const n = p.map(x => x.trim().toLowerCase());
    if (n.some((x, k) => n.indexOf(x) !== k)) out.push('Kombi-Feld "' + name + '": doppelte punkte');
    const maxAb = p.length + (eig ? MAX_EIGENE : 0);
    if (!Number.isInteger(f.ab) || f.ab < 1 || f.ab > maxAb) out.push('Kombi-Feld "' + name + '": ab muss eine ganze Zahl von 1 bis ' + maxAb + ' sein');
  }
  return out;
}

// Prüft ein einzelnes (normalisiertes) Spiel. Rückgabe: Liste von { level: 'fehler' | 'hinweis', text }.
// seen (optional): Kennungen früherer Spiele einer Liste; damit wird auch auf doppelte Kennungen geprüft und die eigene Kennung eingetragen.
function gameProblems(g, seen) {
  const out = [];
  const add = (level, text) => out.push({ level: level, text: text });
  if (!g || typeof g !== 'object') { add('fehler', 'Eintrag ist kein Objekt'); return out; }
  if (typeof g.id !== 'string' || !/^[a-z0-9-]+$/.test(g.id)) add('fehler', 'id fehlt oder enthält andere Zeichen als a-z, 0-9, "-"');
  else if (seen && seen.has(g.id)) add('fehler', 'id kommt mehrfach vor');
  else if (seen) seen.add(g.id);
  if (typeof g.titel !== 'string' || !g.titel.trim()) add('fehler', 'titel fehlt');
  if (!GROESSEN.includes(g.groesse)) add('fehler', 'groesse muss eine ganze Zahl von ' + MIN_GROESSE + ' bis ' + MAX_GROESSE + ' sein');
  if (!ZIELE.includes(g.ziel)) add('fehler', "ziel muss 'linie' oder 'vollbild' sein");
  if (g.fest !== undefined && typeof g.fest !== 'boolean') add('fehler', 'fest muss true oder false sein');
  if (!Array.isArray(g.felder) || g.felder.some(f => !(typeof f === 'string' ? f.trim() : isSpecialEntry(f)))) {
    add('fehler', 'felder muss eine Liste aus nicht-leeren Texten, Kombi-Feldern oder Zählfeldern sein');
    return out;
  }
  FIELD_TYPE_LIST.forEach(type => g.felder.filter(f => entryType(f) === type).forEach(f => type.problems(f).forEach(m => add('fehler', m))));
  const norm = g.felder.map(f => String(feldText(f)).trim().toLowerCase());
  const dups = norm.filter((f, k) => norm.indexOf(f) !== k);
  if (dups.length) add('fehler', 'doppelte Felder: ' + [...new Set(dups)].join(', '));
  if (Object.keys(g.kurz || {}).some(k => String(g.kurz[k]).length > MAX_KURZ)) add('hinweis', 'Kurztext länger als ' + MAX_KURZ + ' Zeichen (passt schlecht auf ein Feld)');
  const tooLong = x => typeof x === 'string' && x.length > MAX_FELD_LEN;
  if (g.felder.some(f => tooLong(feldText(f)) || (isComboEntry(f) && Array.isArray(f.punkte) && f.punkte.some(tooLong)))) {
    add('hinweis', 'Feldtext länger als ' + MAX_FELD_LEN + ' Zeichen (wird gekürzt gespeichert)');
  }
  if (GROESSEN.includes(g.groesse)) {
    const need = felderBenoetigt(g);
    if (g.felder.length < need) add('fehler', 'zu wenige Felder: ' + g.felder.length + ' vorhanden, ' + need + ' nötig');
    if (g.freiMitte && g.groesse % 2 === 0) add('hinweis', 'freiMitte wirkt nur bei ungerader Größe');
  }
  return out;
}

// Prüft alle Spiele. Rückgabe: Liste von { id, level: 'fehler' | 'hinweis', text }.
// Spiele mit mindestens einem 'fehler' sind nicht spielbar (siehe playableGames).
function validateGames(list) {
  list = normalizeGames(list);
  const issues = [];
  const seen = new Set();
  (list || []).forEach((g, i) => {
    const id = g && typeof g.id === 'string' ? g.id : '#' + (i + 1);
    gameProblems(g, seen).forEach(p => issues.push({ id: id, level: p.level, text: p.text }));
  });
  return issues;
}

// Kurztexte: Ein Feld darf in den Daten als Paar [Text, Kurztext] stehen, ein Kombi-Feld mit kurz: '…'.
// Die Normalisierung macht daraus normale Felder und legt die Kurztexte in game.kurz[Text] ab - alles
// Weitere (Karten, Speicher) arbeitet unverändert mit dem vollen Text. Ungültige Paare bleiben stehen und
// werden von validateGames als Fehler gemeldet. Mehrfaches Aufrufen ändert nichts.
function normalizeGames(list) {
  if (!Array.isArray(list)) return [];
  return list.map(g => {
    if (!g || typeof g !== 'object' || !Array.isArray(g.felder)) return g;
    const kurz = Object.assign({}, isObj(g.kurz) ? g.kurz : {});
    const ok = x => typeof x === 'string' && x.trim();
    const felder = g.felder.map(f => {
      if (Array.isArray(f) && f.length === 2 && ok(f[0]) && ok(f[1])) { kurz[f[0]] = f[1].trim(); return f[0]; }
      if (isSpecialEntry(f) && ok(f.text) && ok(f.kurz)) kurz[f.text] = f.kurz.trim();
      return f;
    });
    return Object.assign({}, g, { felder: felder, kurz: kurz });
  });
}
function kurzOf(game, text) {
  const k = game && game.kurz && game.kurz[text];
  return typeof k === 'string' ? k : '';
}

// Mitgelieferte Spiele (bingo-data.js) ändern sich zur Laufzeit nicht. Dazu kommen die eigenen Spielbretter der Person
// (customGames, siehe js/10-eigene.js): setCustomGames() setzt sie und baut allGames neu auf.
const builtinGames = normalizeGames(typeof BINGO_GAMES !== 'undefined' ? BINGO_GAMES : []);
let customGames = [];
let allGames = builtinGames.slice();
// Prüfung und Auswahl der spielbaren Spiele werden beim ersten Zugriff erledigt und bis zur nächsten Änderung der eigenen Spiele gemerkt.
let gameEvaluation = null;
function setCustomGames(list) {
  customGames = Array.isArray(list) ? list : [];
  allGames = builtinGames.concat(normalizeGames(customGames));
  gameEvaluation = null;
}
function evaluateGames() {
  if (!gameEvaluation) {
    const issues = validateGames(allGames);
    const broken = new Set(issues.filter(i => i.level === 'fehler').map(i => i.id));
    gameEvaluation = { issues: issues, playable: allGames.filter((g, i) => g && !broken.has(typeof g.id === 'string' ? g.id : '#' + (i + 1))) };
  }
  return gameEvaluation;
}
function playableGames() { return evaluateGames().playable; }
function validationIssues() { return evaluateGames().issues; }
function gameById(id) {
  return playableGames().find(g => g.id === id) || null;
}
