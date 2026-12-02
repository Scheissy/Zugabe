// ── js/10-eigene.js ── Eigene Spielbretter: bereinigen, prüfen, speichern, löschen ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('10-eigene');

// Ein eigenes Spielbrett ist ein Spiel im selben Format wie in bingo-data.js (id, titel, groesse, freiMitte, ziel, fest, felder, kurz),
// zusätzlich mit eigen: true. Es liegt in customGames (01-data.js), wird mit dem Speicherstand gesichert und läuft durch dieselbe
// Prüfung (validateGames) wie die mitgelieferten Spiele. Teilen, Importieren und die Sicherung stehen in js/11-teilen.js,
// der Editor in js/12-editor.js.
const CUSTOM_PREFIX = 'eigen-';
const MAX_CUSTOM_GAMES = 50;
const MAX_CUSTOM_FELDER = 400;     // so viele Felder darf ein eigenes Spielbrett höchstens haben (12×12 braucht 144)
const MAX_TITEL = 60;
const MAX_BESCHREIBUNG = 100;

function cleanText(x, max) { return typeof x === 'string' ? x.trim().slice(0, max).trim() : ''; }

// Ein Feld aus Daten oder Datei: nur bekannte Eigenschaften bleiben, Texte werden gekürzt. Zahlen (ab) bleiben unverändert,
// damit validateGames falsche Werte meldet statt sie stillschweigend zu ändern. null = kein brauchbares Feld.
function cleanFieldDef(f) {
  if (typeof f === 'string') return cleanText(f, MAX_FELD_LEN) || null;
  if (!isObj(f)) return null;
  const text = cleanText(f.text, MAX_FELD_LEN);
  if (!text) return null;
  if (f.zaehlfeld === true) {
    const out = { text: text, zaehlfeld: true, ab: f.ab };
    const einheit = cleanText(f.einheit, MAX_EINHEIT);
    if (einheit) out.einheit = einheit;
    return out;
  }
  const out = { text: text, ab: f.ab, punkte: Array.isArray(f.punkte) ? f.punkte.slice(0, 50).map(x => typeof x === 'string' ? cleanText(x, MAX_FELD_LEN) : x) : f.punkte };
  if (f.eigene === true) {
    out.eigene = true;
    const hinweis = cleanText(f.eigeneHinweis, MAX_EIGENE_LEN);
    if (hinweis) out.eigeneHinweis = hinweis;
  }
  return out;
}

// Ein Spiel aus Speicher, Datei oder Editor: bekannte Eigenschaften, gekürzte Texte, Kurztexte als Tabelle, eigen: true.
// Rückgabe: Spiel (noch ungeprüft - dafür ist validateCustomGame da) oder null, wenn gar kein Spiel erkennbar ist.
function cleanGameDef(raw) {
  if (!isObj(raw) || !Array.isArray(raw.felder)) return null;
  const n = normalizeGames([raw])[0];                       // Paare [text, kurztext] und kurz-Einträge -> kurz-Tabelle
  const felder = n.felder.slice(0, MAX_CUSTOM_FELDER).map(cleanFieldDef).filter(x => x !== null);
  const names = new Set(felder.map(f => feldText(f)));
  const kurz = {};
  if (isObj(n.kurz)) Object.keys(n.kurz).forEach(k => { const v = cleanText(n.kurz[k], MAX_KURZ); if (v && names.has(k)) kurz[k] = v; });
  const g = { id: typeof raw.id === 'string' ? raw.id : '', titel: cleanText(raw.titel, MAX_TITEL), groesse: raw.groesse,
    freiMitte: raw.freiMitte === true, ziel: raw.ziel, felder: felder, eigen: true };
  const beschreibung = cleanText(raw.beschreibung, MAX_BESCHREIBUNG);
  if (beschreibung) g.beschreibung = beschreibung;
  if (raw.fest === true) g.fest = true;
  if (Object.keys(kurz).length) g.kurz = kurz;
  return g;
}

// Aus dem Speicher: Liste bereinigter Spiele (höchstens MAX_CUSTOM_GAMES, jede Kennung nur einmal, immer mit Präfix eigen-).
function sanitizeCustomList(raw) {
  const out = [], seen = new Set();
  (Array.isArray(raw) ? raw : []).forEach(r => {
    const g = cleanGameDef(r);
    if (!g || !/^eigen-[a-z0-9-]+$/.test(g.id) || seen.has(g.id) || out.length >= MAX_CUSTOM_GAMES) return;
    seen.add(g.id);
    out.push(g);
  });
  return out;
}

// Fehlertexte (nur echte Fehler) zu einem einzelnen Spiel; leer = in Ordnung.
function validateCustomGame(game) {
  return gameProblems(game).filter(i => i.level === 'fehler').map(i => i.text);
}

// Neue Kennung: eigen-<Titel>-<Zufall>, noch nicht vergeben.
function slugOf(text) {
  return String(text).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');
}
function newCustomId(titel) {
  const used = new Set(allGames.map(g => g && g.id));
  const slug = slugOf(titel);
  for (;;) {
    const id = CUSTOM_PREFIX + (slug ? slug + '-' : '') + Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0');
    if (!used.has(id)) return id;
  }
}

// ── SPEICHERN, ÄNDERN, LÖSCHEN ───────────────────────────────────────────────
// Legt ein geprüftes eigenes Spiel an oder ersetzt das mit derselben Kennung. opts.resetCard löscht die laufende Karte
// (nötig, wenn Größe oder Freifeld sich ändern). Sonst bleibt die Karte, wie sie ist - sie trägt ihre Feldtexte selbst;
// wurde ein Textfeld zum Kombi- oder Zählfeld umgebaut, zieht sie mit (migrateCombos/migrateCounters).
function commitCustomGame(game, opts) {
  const list = customGames.filter(g => g.id !== game.id);
  const at = customGames.findIndex(g => g.id === game.id);
  if (at >= 0) list.splice(at, 0, game); else list.push(game);
  setCustomGames(list);
  if (opts && opts.resetCard) delete appState.cards[game.id];
  const card = appState.cards[game.id], g = gameById(game.id);
  if (card && g) { migrateCombos(g, card); migrateCounters(g, card); }
  saveToStorage();
}
function deleteCustomGame(id) {
  if (!customGames.some(g => g.id === id)) return false;
  setCustomGames(customGames.filter(g => g.id !== id));
  delete appState.cards[id];
  if (appState.activeGame === id) appState.activeGame = '';
  saveToStorage();
  return true;
}
function askDeleteCustom(id) {
  const game = customGames.find(g => g.id === id);
  if (!game) return;
  askConfirm('Spielbrett löschen?', '„' + game.titel + '“ und die zugehörige Karte mit allen Markierungen, Häkchen, Datum und Info werden gelöscht. Das lässt sich nicht rückgängig machen.', 'Löschen', () => {
    deleteCustomGame(id);
    renderSpiele();
    renderBoard();
    showToast('Spielbrett gelöscht');
  });
}
