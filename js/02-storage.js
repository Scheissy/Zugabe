// ── js/02-storage.js ── localStorage, Einstellungen, PWA-Registrierung ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('02-storage');

// lupe: 'auto' (bei Karten mit Kurztexten und ab 7×7), 'immer' oder 'aus'; useKurz: Kurztexte auf den Feldern zeigen
const LUPE_MODES = ['auto', 'immer', 'aus'];
const DEFAULT_SETTINGS = { confirmNewCard: true, showCounter: true, useKurz: true, icons: true, autoDatum: true, zaehler: true, lupe: 'auto' };
// cards[gameId] = { seed, cells: [Text | Kombi-Feld { t, p, ab } | null (Freifeld)], marks: [Positionen von Textfeldern],
//                    checks: { Position: [Nummern der abgehakten Punkte] },
//                    eigene: { Position: [selbst eingetragene Texte] } (nur Kombi-Felder mit e: true),
//                    details: { Position: { d: 'JJJJ-MM-TT', i: 'Info', m: { 2: { d, i }, 3: { d, i } } } } (alles optional; d/i = Eintrag 1,
//                    m = Einträge zu den weiteren Zählnummern 2, 3 … bei Textfeldern mit Zähler und bei Zählfeldern),
//                    counts: { Position: Anzahl 2..99 } (nur markierte Textfelder; 1 = Normalfall, nicht gespeichert),
//                    stand: { Position: Zählerstand 1..MAX_ZAHL } (nur Zählfelder { t, ab, z: true, u }; 0 = nicht gespeichert) }
// Die Feldtexte werden mitgespeichert: eine laufende Karte bleibt auch dann gleich, wenn bingo-data.js geändert wird.
let appState = { cards: {}, settings: { ...DEFAULT_SETTINGS }, activeGame: '' };
let stateVersion = 0;

// Bereinigt eine gespeicherte Zelle: Text, Kombi-Feld { t, p, ab } oder null (Freifeld).
// undefined = ungültig.
function sanitizeCell(c) {
  if (c === null) return null;
  if (typeof c === 'string') return c ? c.slice(0, MAX_FELD_LEN) : undefined;
  if (isCounterCell(c)) {   // Zählfeld { t, ab, z: true, u }
    if (typeof c.t !== 'string' || !c.t || !Number.isInteger(c.ab) || c.ab < 1 || c.ab > MAX_ZAHL) return undefined;
    const z = { t: c.t.slice(0, MAX_FELD_LEN), ab: c.ab, z: true };
    if (typeof c.u === 'string' && c.u.trim()) z.u = c.u.trim().slice(0, MAX_EINHEIT);
    return z;
  }
  if (!isComboEntry(c) || typeof c.t !== 'string' || !c.t || !Array.isArray(c.p)) return undefined;
  const eig = c.e === true;
  if (c.p.length < (eig ? 0 : 2) || c.p.length > MAX_PUNKTE || c.p.some(x => typeof x !== 'string' || !x)
    || !Number.isInteger(c.ab) || c.ab < 1 || c.ab > c.p.length + (eig ? MAX_EIGENE : 0)) return undefined;
  const out = { t: c.t.slice(0, MAX_FELD_LEN), p: c.p.map(x => x.slice(0, MAX_FELD_LEN)), ab: c.ab };
  if (eig) {
    out.e = true;
    if (typeof c.h === 'string' && c.h.trim()) out.h = c.h.trim().slice(0, MAX_EIGENE_LEN);
  }
  return out;
}

// Macht aus einem gespeicherten Eintrag eine gültige Karte - oder null, wenn er nicht zum Spiel passt.
// Ein Eintrag aus Datum und Info: nur gültige Teile bleiben; leer = null.
function cleanEntry(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const out = {};
  if (typeof e.d === 'string' && isValidDate(e.d)) out.d = e.d;
  const info = typeof e.i === 'string' ? e.i.trim().slice(0, MAX_INFO).trim() : '';
  if (info) out.i = info;
  return out.d || out.i ? out : null;
}
function sanitizeCard(game, raw) {
  if (!game || !raw || typeof raw !== 'object') return null;
  const total = game.groesse * game.groesse;
  if (!Array.isArray(raw.cells) || raw.cells.length !== total) return null;
  const free = freePositions(game);
  const cells = [];
  for (let p = 0; p < total; p++) {
    const c = sanitizeCell(raw.cells[p]);
    if (c === undefined) return null;
    if ((c === null) !== free.includes(p)) return null;           // Freifelder genau dort, wo das Spiel sie vorsieht
    cells.push(c);
  }
  // Einfache Markierungen gibt es nur bei Textfeldern; Kombi-Felder zählen über ihre Häkchen.
  const marks = [...new Set((Array.isArray(raw.marks) ? raw.marks : [])
    .filter(p => Number.isInteger(p) && p >= 0 && p < total && typeof cells[p] === 'string'))].sort((a, b) => a - b);
  const checks = {};
  const rc = raw.checks && typeof raw.checks === 'object' && !Array.isArray(raw.checks) ? raw.checks : {};
  Object.keys(rc).forEach(k => {
    const p = Number(k);
    if (!Number.isInteger(p) || String(p) !== k || !isComboEntry(cells[p])) return;
    const idx = [...new Set((Array.isArray(rc[k]) ? rc[k] : []).filter(i => Number.isInteger(i) && i >= 0 && i < cells[p].p.length))].sort((a, b) => a - b);
    if (idx.length) checks[p] = idx;
  });
  // Eigene Einträge (Freitext) gibt es nur bei Kombi-Feldern mit e: true.
  const eigene = {};
  const re = raw.eigene && typeof raw.eigene === 'object' && !Array.isArray(raw.eigene) ? raw.eigene : {};
  Object.keys(re).forEach(k => {
    const p = Number(k);
    if (!Number.isInteger(p) || String(p) !== k || !isComboEntry(cells[p]) || !cells[p].e) return;
    const list = (Array.isArray(re[k]) ? re[k] : []).filter(x => typeof x === 'string')
      .map(x => x.trim().slice(0, MAX_EIGENE_LEN).trim()).filter(Boolean).slice(0, MAX_EIGENE);
    if (list.length) eigene[p] = list;
  });
  // Datum und Info je Feld (optional); Einträge ohne gültiges Datum und ohne Text fallen weg.
  const details = {};
  const rdt = raw.details && typeof raw.details === 'object' && !Array.isArray(raw.details) ? raw.details : {};
  Object.keys(rdt).forEach(k => {
    const p = Number(k);
    const e = rdt[k];
    if (!Number.isInteger(p) || String(p) !== k || p < 0 || p >= total || cells[p] === null || !e || typeof e !== 'object' || Array.isArray(e)) return;
    const out = Object.assign({}, cleanEntry(e));
    // Einträge zu den weiteren Zählnummern (ab 2): nur bei Zählfeldern (bis MAX_ZAHL) und Textfeldern (bis MAX_COUNT); sie bleiben auch erhalten,
    // wenn der Zähler gerade niedriger steht (dann werden sie nur nicht angezeigt).
    const limit = isCounterCell(cells[p]) ? MAX_ZAHL : typeof cells[p] === 'string' ? MAX_COUNT : 0;
    if (limit && e.m && typeof e.m === 'object' && !Array.isArray(e.m)) {
      const m = {};
      Object.keys(e.m).forEach(k => {
        const n = Number(k), x = cleanEntry(e.m[k]);
        if (x && Number.isInteger(n) && String(n) === k && n >= 2 && n <= limit) m[n] = x;
      });
      if (Object.keys(m).length) out.m = m;
    }
    if (out.d || out.i || out.m) details[p] = out;
  });
  // Zähler (wie oft ein Textfeld geschafft wurde): nur für markierte Textfelder, Werte 2 bis MAX_COUNT (1 ist der Normalfall und wird nicht gespeichert).
  const counts = {};
  const rcn = raw.counts && typeof raw.counts === 'object' && !Array.isArray(raw.counts) ? raw.counts : {};
  Object.keys(rcn).forEach(k => {
    const p = Number(k), n = rcn[k];
    if (!Number.isInteger(p) || String(p) !== k || p < 0 || p >= total || typeof cells[p] !== 'string' || !marks.includes(p) || !Number.isInteger(n) || n < 2 || n > MAX_COUNT) return;
    counts[p] = n;
  });
  // Zählerstand der Zählfelder: nur dort, Werte 1 bis MAX_ZAHL.
  const stand = {};
  const rst = raw.stand && typeof raw.stand === 'object' && !Array.isArray(raw.stand) ? raw.stand : {};
  Object.keys(rst).forEach(k => {
    const p = Number(k), n = rst[k];
    if (!Number.isInteger(p) || String(p) !== k || p < 0 || p >= total || !isCounterCell(cells[p]) || !Number.isInteger(n) || n < 1 || n > MAX_ZAHL) return;
    stand[p] = n;
  });
  return { seed: Number.isInteger(raw.seed) ? raw.seed : 0, cells: cells, marks: marks, checks: checks, eigene: eigene, details: details, counts: counts, stand: stand };
}

// Macht aus gespeicherten oder importierten Einstellungen gültige: falsche Typen und unbekannte Werte fallen auf den Standard.
function sanitizeSettings(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const bool = k => typeof s[k] === 'boolean' ? s[k] : DEFAULT_SETTINGS[k];
  return {
    confirmNewCard: bool('confirmNewCard'), showCounter: bool('showCounter'), useKurz: bool('useKurz'),
    icons: bool('icons'), autoDatum: bool('autoDatum'), zaehler: bool('zaehler'),
    lupe: LUPE_MODES.includes(s.lupe) ? s.lupe : DEFAULT_SETTINGS.lupe
  };
}

// Wurde ein Textfeld im Spiel inzwischen zum Kombi-Feld umgebaut (gleicher Text), zieht die gespeicherte oder importierte Karte mit:
// die Zelle wird zum Kombi-Feld ohne Häkchen; die frühere einfache Markierung und ein Zähler dieses Felds entfallen
// (das Feld ist ja erst mit genug Häkchen fertig); Datum und Info bleiben. Rückgabe: Liste { text, wasMarked } der umgestellten Felder.
function migrateCombos(game, card) {
  const combos = new Map();
  game.felder.forEach(f => { if (isComboEntry(f)) combos.set(String(f.text).slice(0, MAX_FELD_LEN), f); });
  const migrated = [];
  if (!combos.size) return migrated;
  card.cells.forEach((c, p) => {
    if (typeof c !== 'string' || !combos.has(c)) return;
    const wasMarked = card.marks.includes(p);
    card.cells[p] = comboCell(combos.get(c));
    card.marks = card.marks.filter(x => x !== p);
    if (card.counts) delete card.counts[p];
    migrated.push({ text: c, wasMarked: wasMarked });
  });
  return migrated;
}

// Wurde ein Textfeld im Spiel inzwischen zum Zählfeld umgebaut (gleicher Text), zieht die gespeicherte oder importierte Karte mit:
// die Zelle wird zum Zählfeld; war das Textfeld markiert, steht der Zähler auf dem Schwellwert (oder auf der früheren Anzahl, wenn die
// größer war), damit das Feld geschafft bleibt. Datum und Info bleiben. Rückgabe: Liste { text, wasMarked, wert } der umgestellten Felder.
function migrateCounters(game, card) {
  const counters = new Map();
  game.felder.forEach(f => { if (isCounterEntry(f)) counters.set(String(f.text).slice(0, MAX_FELD_LEN), f); });
  const migrated = [];
  if (!counters.size) return migrated;
  card.stand = card.stand || {};
  card.cells.forEach((c, p) => {
    if (typeof c !== 'string' || !counters.has(c)) return;
    const f = counters.get(c);
    const wasMarked = card.marks.includes(p);
    const old = (card.counts && card.counts[p]) || 1;
    card.cells[p] = counterCell(f);
    card.marks = card.marks.filter(x => x !== p);
    if (card.counts) delete card.counts[p];
    let wert = 0;
    if (wasMarked) { wert = Math.min(MAX_ZAHL, Math.max(f.ab, old)); card.stand[p] = wert; }
    migrated.push({ text: c, wasMarked: wasMarked, wert: wert });
  });
  return migrated;
}

function saveToStorage() {
  stateVersion++;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({
      cards: appState.cards, settings: appState.settings, activeGame: appState.activeGame, dataVersion: BINGO_DATA_VERSION
    }));
    const el = document.getElementById('saveIndicator');
    el.textContent = '✓ gespeichert';
    setTimeout(() => { el.textContent = ''; }, 2000);
  } catch (e) { safeLog('Storage error', e); }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return;
    const games = playableGames();
    const cards = {};
    Object.keys(data.cards && typeof data.cards === 'object' ? data.cards : {}).forEach(id => {
      const game = games.find(g => g.id === id);
      // Karten zu Spielen, die es gerade nicht gibt, bleiben unangetastet erhalten (Spiel kann zurückkommen).
      const card = game ? sanitizeCard(game, data.cards[id]) : data.cards[id];
      if (game && card) { migrateCombos(game, card); migrateCounters(game, card); }
      if (card) cards[id] = card;
    });
    appState.cards = cards;
    appState.settings = sanitizeSettings(data.settings);
    appState.activeGame = typeof data.activeGame === 'string' && games.some(g => g.id === data.activeGame) ? data.activeGame : '';
  } catch (e) { safeLog('Load error', e); }
}

function safeLog(...args) { try { console.error(...args); } catch (e) {} }

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(e => safeLog('SW:', e));
}
