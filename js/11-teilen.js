// ── js/11-teilen.js ── Eigene Spielbretter teilen, importieren und in der Sicherung mitführen ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('11-teilen');

// Geteilt wird ein Spielbrett als Datei { format, version, exportiert, spiel } - ohne Kennung und ohne Spielstand: wer sie einliest,
// bekommt eine eigene Kopie mit neuer Kennung (nichts wird überschrieben). Bereinigen und Prüfen übernimmt js/10-eigene.js,
// der Dialog ist der Import-Dialog aus js/09-sicherung.js.
const GAME_FORMAT = 'zugabe-spiel';
const GAME_VERSION = 1;
const GAME_MAX_BYTES = 1024 * 1024;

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
