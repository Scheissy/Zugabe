// ── js/09-eigene.js ── Eigene Spielbretter: bereinigen, speichern, teilen, importieren ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('09-eigene');

// Ein eigenes Spielbrett ist ein Spiel im selben Format wie in bingo-data.js (id, titel, groesse, freiMitte, ziel, fest, felder, kurz),
// zusätzlich mit eigen: true. Es liegt in customGames (01-data.js), wird mit dem Speicherstand gesichert und läuft durch dieselbe
// Prüfung (validateGames) wie die mitgelieferten Spiele. Geteilt wird ein Spielbrett als Datei { format, version, exportiert, spiel }
// - ohne Kennung und ohne Spielstand: wer es einliest, bekommt eine eigene Kopie mit neuer Kennung.
const CUSTOM_PREFIX = 'eigen-';
const MAX_CUSTOM_GAMES = 50;
const MAX_CUSTOM_FELDER = 400;     // so viele Felder darf ein eigenes Spielbrett höchstens haben (12×12 braucht 144)
const MAX_TITEL = 60;
const MAX_BESCHREIBUNG = 100;
const GAME_FORMAT = 'zugabe-spiel';
const GAME_VERSION = 1;
const GAME_MAX_BYTES = 1024 * 1024;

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
  return validateGames([game]).filter(i => i.level === 'fehler').map(i => i.text);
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

// ── TEILEN: DATEI ────────────────────────────────────────────────────────────
// Das Spiel ohne Kennung und ohne Karte, wie es in der Datei steht.
function gameForFile(game) {
  const out = { titel: game.titel, groesse: game.groesse, freiMitte: game.freiMitte === true, ziel: game.ziel, felder: game.felder.map(f => isObj(f) ? Object.assign({}, f) : f) };
  if (game.beschreibung) out.beschreibung = game.beschreibung;
  if (game.fest === true) out.fest = true;
  if (game.kurz && Object.keys(game.kurz).length) out.kurz = Object.assign({}, game.kurz);
  return out;
}
function buildGameFile(game) {
  return { format: GAME_FORMAT, version: GAME_VERSION, exportiert: new Date().toISOString(), spiel: gameForFile(game) };
}
function gameFileName(game) { return 'zugabe-spiel-' + (slugOf(game.titel) || 'spielbrett') + '.json'; }

// Teilt ein Spielbrett: mit dem Teilen-Menü des Geräts (Datei), sonst als Download. Rückgabe: 'geteilt', 'abgebrochen',
// 'heruntergeladen' oder 'nicht-unterstuetzt'.
async function shareGame(id) {
  const game = allGames.find(g => g && g.id === id);
  if (!game) return 'nicht-unterstuetzt';
  const text = JSON.stringify(buildGameFile(game), null, 1), name = gameFileName(game);
  try {
    if (typeof File === 'function' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: game.titel, text: 'Zugabe-Spielbrett „' + game.titel + '“' });
        return 'geteilt';
      }
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return 'abgebrochen';      // Teilen-Menü bewusst geschlossen: kein Download hinterher
  }
  const ok = downloadText(name, text);
  showToast(ok ? 'Datei gespeichert – jetzt verschicken' : 'Export wird in diesem Browser nicht unterstützt');
  return ok ? 'heruntergeladen' : 'nicht-unterstuetzt';
}

// ── TEILEN: IMPORT ───────────────────────────────────────────────────────────
// Gehört der Dateitext zu einem geteilten Spielbrett (statt zu einer Sicherung)?
function peekFormat(text) {
  try { const b = JSON.parse(text); return isObj(b) && typeof b.format === 'string' ? b.format : ''; } catch (e) { return ''; }
}
// Liest den Dateitext. Rückgabe: { game } (bereinigt, geprüft, mit neuer Kennung) oder { error: 'Meldung für den Menschen' }.
function parseGameFile(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'Die Datei ist leer.' };
  if (text.length > GAME_MAX_BYTES) return { error: 'Die Datei ist zu groß für ein Spielbrett.' };
  let b;
  try { b = JSON.parse(text); } catch (e) { return { error: 'Die Datei ist kein gültiges Spielbrett (kein lesbares JSON).' }; }
  if (!isObj(b) || b.format !== GAME_FORMAT) return { error: 'Das ist kein Zugabe-Spielbrett.' };
  if (!Number.isInteger(b.version) || b.version < 1) return { error: 'Das Spielbrett hat keine gültige Versionsnummer.' };
  if (b.version > GAME_VERSION) return { error: 'Das Spielbrett stammt aus einer neueren Version der App. Bitte die App aktualisieren.' };
  const game = cleanGameDef(b.spiel);
  if (!game) return { error: 'Die Datei enthält kein Spielbrett.' };
  game.id = newCustomId(game.titel);
  const problems = validateCustomGame(game);
  if (problems.length) return { error: 'Das Spielbrett ist fehlerhaft: ' + problems.slice(0, 3).join('; ') + (problems.length > 3 ? ' …' : '') };
  return { game: game };
}
// Kurze Beschreibung für den Importdialog: „5×5 · Linie · 24 Felder (davon 1 Kombi-Feld, 1 Zählfeld)“.
function gameSummary(game) {
  const k = game.felder.filter(f => isObj(f) && !isCounterEntry(f)).length, z = game.felder.filter(isCounterEntry).length;
  const extra = [k ? k + (k === 1 ? ' Kombi-Feld' : ' Kombi-Felder') : '', z ? z + (z === 1 ? ' Zählfeld' : ' Zählfelder') : ''].filter(Boolean).join(', ');
  return game.groesse + '×' + game.groesse + ' · ' + zielLabel(game) + ' · ' + game.felder.length + (game.felder.length === 1 ? ' Feld' : ' Felder') + (extra ? ' (davon ' + extra + ')' : '');
}
function showGameImport(text) {
  const r = parseGameFile(text);
  if (r.error) { showImportError(r.error, 'Spielbrett importieren'); return; }
  if (customGames.length >= MAX_CUSTOM_GAMES) { showImportError('Es gibt schon ' + MAX_CUSTOM_GAMES + ' eigene Spielbretter. Bitte zuerst eins löschen.', 'Spielbrett importieren'); return; }
  pendingImport = { spiel: r.game };
  document.getElementById('importTitle').textContent = 'Spielbrett importieren';
  document.getElementById('importBody').innerHTML =
    `<div class="imp-row imp-ok"><b>✓ ${esc(r.game.titel)}</b>${r.game.beschreibung ? `<small>${esc(r.game.beschreibung)}</small>` : ''}<small>${esc(gameSummary(r.game))}</small>`
    + '<small>Wird als eigenes Spielbrett angelegt. Deine anderen Spiele und Karten bleiben unverändert.</small></div>';
  const yes = document.getElementById('importYes');
  yes.style.display = '';
  yes.disabled = false;
  yes.textContent = 'Spielbrett hinzufügen';
  openModal('importModal');
}
function runGameImport() {
  const game = pendingImport && pendingImport.spiel;
  pendingImport = null;
  closeModal('importModal');
  if (!game || customGames.length >= MAX_CUSTOM_GAMES) return false;
  game.id = newCustomId(game.titel);          // frisch vergeben: zwischen Datei lesen und Bestätigen kann sich einiges ändern
  commitCustomGame(game);
  renderSpiele();
  switchTab('spiele');
  showToast('Spielbrett „' + game.titel + '“ hinzugefügt');
  return true;
}

// ── SICHERUNG: EIGENE SPIELBRETTER ───────────────────────────────────────────
// In der Sicherung stehen die eigenen Spielbretter (mit Kennung) neben den Karten, damit Karten auf einem neuen Gerät wieder passen.
function customGamesForBackup() { return customGames.map(g => Object.assign({ id: g.id }, gameForFile(g))); }
// Prüft die eigenen Spielbretter einer Sicherung. Je Spiel: status 'neu' (wird angelegt), 'vorhanden' (gleiche Kennung gibt es schon, das
// vorhandene bleibt) oder 'fehler' (mit Gründen).
function analyzeCustomGames(backup) {
  const list = Array.isArray(backup.eigeneSpiele) ? backup.eigeneSpiele.slice(0, MAX_CUSTOM_GAMES) : [];
  let room = MAX_CUSTOM_GAMES - customGames.length;
  const seen = new Set();
  return list.map(raw => {
    const game = cleanGameDef(raw);
    const idOk = !!game && /^eigen-[a-z0-9-]+$/.test(game.id);
    const titel = game && game.titel ? game.titel : 'Spielbrett';
    if (!game || !idOk) return { id: game ? game.id : '', titel: titel, status: 'fehler', problems: ['Das Spielbrett hat keine gültige Kennung.'], game: null };
    if (seen.has(game.id)) return { id: game.id, titel: titel, status: 'fehler', problems: ['Die Kennung kommt mehrfach vor.'], game: null };
    seen.add(game.id);
    if (customGames.some(g => g.id === game.id)) return { id: game.id, titel: titel, status: 'vorhanden', problems: [], game: null };
    const problems = validateCustomGame(game);
    if (problems.length) return { id: game.id, titel: titel, status: 'fehler', problems: problems, game: null };
    if (room <= 0) return { id: game.id, titel: titel, status: 'fehler', problems: ['Zu viele eigene Spielbretter (höchstens ' + MAX_CUSTOM_GAMES + ').'], game: null };
    room--;
    return { id: game.id, titel: titel, status: 'neu', problems: [], game: game };
  });
}
