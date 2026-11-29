// ── js/10-editor.js ── Editor: eigene Spielbretter entwerfen ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('10-editor');

// Der Editor arbeitet auf einem Entwurf (draft) und schreibt erst beim Speichern ein Spiel: Entwurf -> Spiel (buildDraftGame) ->
// bereinigen und prüfen (cleanGameDef, validateCustomGame aus 09-eigene.js) -> commitCustomGame. Felder stehen im Entwurf als
// Zeilen (items) mit Art, Text, Kurztext und den Angaben ihrer Art; leere Zeilen fallen beim Speichern weg.
let draft = null;         // { id, isNew, titel, beschreibung, groesse, freiMitte, ziel, fest, items: [...] }
let draftDirty = false;   // seit dem Öffnen etwas geändert? (Rückfrage beim Schließen)
let draftFocus = -1;      // Zeile, deren Textfeld nach dem nächsten Aufbau den Fokus bekommt

function newItem(type, text) {
  return { type: type || 'text', text: text || '', kurz: '', ab: '1', einheit: '', punkte: '', eigene: false, hinweis: '', open: false };
}
function itemFromEntry(f, game) {
  const text = feldText(f), it = newItem('text', text);
  it.kurz = kurzOf(game, text);
  if (isCounterEntry(f)) {
    it.type = 'counter'; it.ab = String(f.ab); it.einheit = f.einheit || '';
  } else if (isObj(f)) {
    it.type = 'combo'; it.ab = String(f.ab); it.punkte = (f.punkte || []).join('\n'); it.eigene = f.eigene === true; it.hinweis = f.eigeneHinweis || '';
  }
  return it;
}
function toNum(s) { const t = String(s).trim(); return /^\d+$/.test(t) ? Number(t) : NaN; }
// Das Feld zu einer Zeile (Text oder Objekt wie in bingo-data.js); null bei leerem Text. Falsche Zahlen bleiben NaN und werden von der Prüfung gemeldet.
function entryFromItem(it) {
  const text = it.text.trim();
  if (!text) return null;
  if (it.type === 'counter') {
    const f = { text: text, zaehlfeld: true, ab: toNum(it.ab) };
    if (it.einheit.trim()) f.einheit = it.einheit.trim();
    return f;
  }
  if (it.type === 'combo') {
    const f = { text: text, ab: toNum(it.ab), punkte: it.punkte.split('\n').map(x => x.trim()).filter(Boolean) };
    if (it.eigene) { f.eigene = true; if (it.hinweis.trim()) f.eigeneHinweis = it.hinweis.trim(); }
    return f;
  }
  return text;
}

function emptyDraft() {
  return { id: '', isNew: true, titel: '', beschreibung: '', groesse: 5, freiMitte: true, ziel: 'linie', fest: false, items: [] };
}
function draftFromGame(g, isNew) {
  return { id: isNew ? '' : g.id, isNew: isNew, titel: g.titel, beschreibung: g.beschreibung || '', groesse: g.groesse, freiMitte: g.freiMitte === true,
    ziel: g.ziel, fest: g.fest === true, items: g.felder.map(f => itemFromEntry(f, g)) };
}

// Aus dem Entwurf ein bereinigtes Spiel machen und prüfen. Rückgabe: { game, problems } - problems leer = speicherbar.
function buildDraftGame() {
  const entries = [], kurz = {};
  draft.items.forEach(it => {
    const e = entryFromItem(it);
    if (e === null) return;
    entries.push(e);
    const k = it.kurz.trim();
    if (k) kurz[cleanText(it.text, MAX_FELD_LEN)] = k;
  });
  const raw = { id: draft.isNew ? newCustomId(draft.titel) : draft.id, titel: draft.titel, beschreibung: draft.beschreibung, groesse: draft.groesse,
    freiMitte: draft.freiMitte && draft.groesse % 2 === 1, ziel: draft.ziel, fest: draft.fest, felder: entries, kurz: kurz };
  const game = cleanGameDef(raw);
  const problems = game ? validateCustomGame(game) : ['Das Spielbrett ist leer.'];
  return { game: game, problems: problems };
}

// ── ÖFFNEN, SCHLIESSEN, SPEICHERN ────────────────────────────────────────────
// openEditor('') = neues Spielbrett, openEditor(id) = eigenes Spielbrett bearbeiten.
function openEditor(id) {
  const game = id ? customGames.find(g => g.id === id) : null;
  if (id && !game) return false;
  if (!game && customGames.length >= MAX_CUSTOM_GAMES) { showToast('Es gibt schon ' + MAX_CUSTOM_GAMES + ' eigene Spielbretter. Bitte zuerst eins löschen.'); return false; }
  draft = game ? draftFromGame(game, false) : emptyDraft();
  startEditor(game ? 'Spielbrett bearbeiten' : 'Neues Spielbrett');
  return true;
}
// Kopie eines beliebigen Spiels (auch der mitgelieferten) als Vorlage für ein neues eigenes Spielbrett.
function openEditorCopy(id) {
  const game = allGames.find(g => g && g.id === id);
  if (!game) return false;
  if (customGames.length >= MAX_CUSTOM_GAMES) { showToast('Es gibt schon ' + MAX_CUSTOM_GAMES + ' eigene Spielbretter. Bitte zuerst eins löschen.'); return false; }
  draft = draftFromGame(game, true);
  draft.titel = (game.titel + ' (Kopie)').slice(0, MAX_TITEL);
  startEditor('Neues Spielbrett (Kopie)');
  return true;
}
function startEditor(title) {
  draftDirty = false;
  draftFocus = -1;
  document.getElementById('editorTitle').textContent = title;
  document.getElementById('editorBody').scrollTop = 0;
  renderEditor();
  openModal('editorModal');
}
function discardEditor() {
  closeModal('editorModal');
  draft = null;
  draftDirty = false;
}
function closeEditor() {
  if (!draft) { closeModal('editorModal'); return; }
  if (draftDirty) askConfirm('Änderungen verwerfen?', 'Das Spielbrett wurde noch nicht gespeichert.', 'Verwerfen', discardEditor);
  else discardEditor();
}
function showEditorErrors(problems) {
  const el = document.getElementById('edErrors');
  el.innerHTML = problems.length ? '<b>So lässt sich das Spielbrett noch nicht speichern:</b>' + problems.map(p => `<div>${esc(p)}</div>`).join('') : '';
  if (problems.length && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
}
function saveEditor() {
  if (!draft) return false;
  const built = buildDraftGame();
  showEditorErrors(built.problems);
  if (built.problems.length) return false;
  const game = built.game;
  const old = draft.isNew ? null : customGames.find(g => g.id === game.id);
  const sizeChanged = !!old && (old.groesse !== game.groesse || freePositions(old).length !== freePositions(game).length);
  const fieldsChanged = !!old && JSON.stringify(old.felder) !== JSON.stringify(game.felder);
  const hasCard = !!appState.cards[game.id];
  const done = () => {
    commitCustomGame(game, { resetCard: sizeChanged });
    discardEditor();
    renderSpiele();
    renderBoard();
    showToast(sizeChanged && hasCard ? 'Gespeichert – die Karte wurde zurückgesetzt'
      : fieldsChanged && hasCard ? 'Gespeichert – neue Felder kommen mit „Neue Karte“' : 'Spielbrett gespeichert');
  };
  if (sizeChanged && hasCard) {
    askConfirm('Karte zurücksetzen?', 'Größe oder Freifeld haben sich geändert. Die laufende Karte passt dann nicht mehr und wird gelöscht.', 'Speichern und löschen', done);
    return false;
  }
  done();
  return true;
}

// ── ÄNDERUNGEN AM ENTWURF ────────────────────────────────────────────────────
function edSet(key, value) { draft[key] = value; draftDirty = true; updateEditorStatus(); }
function edFlag(key, value) { draft[key] = !!value; draftDirty = true; renderEditor(); }
function edSize(v) {
  const n = Math.min(MAX_GROESSE, Math.max(MIN_GROESSE, Math.round(Number(v)) || draft.groesse));
  draft.groesse = n;
  draftDirty = true;
  renderEditor();
}
function edSizeStep(d) { edSize(draft.groesse + d); }
function edItem(i, key, value) { draft.items[i][key] = value; draftDirty = true; updateEditorStatus(); }
function edEigene(i, on) { draft.items[i].eigene = !!on; draftDirty = true; renderEditor(); }
function edType(i, type) {
  const it = draft.items[i];
  it.type = type;
  if (type !== 'text' && !String(it.ab).trim()) it.ab = '1';
  draftDirty = true;
  renderEditor();
}
function edToggle(i) { draft.items[i].open = !draft.items[i].open; renderEditor(); }
function edAdd(at) {
  if (draft.items.length >= MAX_CUSTOM_FELDER) { showToast('Mehr als ' + MAX_CUSTOM_FELDER + ' Felder sind nicht möglich.'); return; }
  const pos = at === undefined ? draft.items.length : at;
  draft.items.splice(pos, 0, newItem('text', ''));
  draftFocus = pos;
  draftDirty = true;
  renderEditor();
}
function edRemove(i) { draft.items.splice(i, 1); draftDirty = true; renderEditor(); }
function edMove(i, d) {
  const j = i + d;
  if (j < 0 || j >= draft.items.length) return;
  const x = draft.items[i];
  draft.items[i] = draft.items[j];
  draft.items[j] = x;
  draftDirty = true;
  renderEditor();
}
// Eingabetaste im Textfeld: neue Zeile darunter (schnell viele Felder nacheinander eintippen).
function edKey(e, i) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  edAdd(i + 1);
}
// Mehrere Zeilen auf einmal als Textfelder; „Text | Kurztext“ setzt gleich den Kurztext.
function edBulkAdd() {
  const ta = document.getElementById('edBulk');
  const lines = ta.value.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) { showToast('Zuerst Zeilen eintragen.'); return 0; }
  let added = 0;
  lines.forEach(line => {
    if (draft.items.length >= MAX_CUSTOM_FELDER) return;
    const bar = line.indexOf('|');
    const it = newItem('text', (bar < 0 ? line : line.slice(0, bar)).trim().slice(0, MAX_FELD_LEN));
    if (!it.text) return;
    if (bar >= 0) it.kurz = line.slice(bar + 1).trim().slice(0, MAX_KURZ);
    draft.items.push(it);
    added++;
  });
  draftDirty = true;
  renderEditor();
  showToast(added === 1 ? '1 Feld hinzugefügt' : added + ' Felder hinzugefügt');
  return added;
}

// ── ANZEIGE ──────────────────────────────────────────────────────────────────
function updateEditorStatus() {
  const el = document.getElementById('edCount');
  if (!el || !draft) return;
  const count = draft.items.filter(it => it.text.trim()).length;
  const need = felderBenoetigt({ groesse: draft.groesse, freiMitte: draft.freiMitte && draft.groesse % 2 === 1 });
  el.classList.toggle('ed-warn', count < need);
  el.textContent = 'Felder: ' + count + ' · nötig: ' + need + (count > need ? (draft.fest ? ' (die ersten ' + need + ' kommen auf die Karte)' : ' (jede neue Karte wählt zufällig aus)') : '');
  document.getElementById('edErrors').innerHTML = '';
}
function optionHtml(value, label, current) { return `<option value="${value}"${value === current ? ' selected' : ''}>${label}</option>`; }
function itemDetailsHtml(it, i, n) {
  const num = (id, label, value, max) => `<label class="detail-label" for="${id}">${label}</label>`
    + `<input id="${id}" class="detail-input" type="number" inputmode="numeric" min="1" max="${max}" value="${esc(value)}" oninput="edItem(${i}, 'ab', this.value)">`;
  let h = `<div class="ed-detail"><label class="detail-label" for="edType${i}">Art des Felds</label>`
    + `<select id="edType${i}" class="detail-input" onchange="edType(${i}, this.value)">`
    + optionHtml('text', 'Textfeld (antippen = markiert)', it.type) + optionHtml('combo', 'Kombi-Feld (Checkliste)', it.type) + optionHtml('counter', 'Zählfeld (hochzählen)', it.type) + '</select>'
    + `<label class="detail-label" for="edKurz${i}">Kurztext für große Karten (optional, bis ${MAX_KURZ} Zeichen)</label>`
    + `<input id="edKurz${i}" class="detail-input" type="text" maxlength="${MAX_KURZ}" value="${esc(it.kurz)}" oninput="edItem(${i}, 'kurz', this.value)">`;
  if (it.type === 'combo') {
    h += `<label class="detail-label" for="edPunkte${i}">Punkte der Checkliste (einer pro Zeile, höchstens ${MAX_PUNKTE})</label>`
      + `<textarea id="edPunkte${i}" class="detail-input" rows="4" oninput="edItem(${i}, 'punkte', this.value)">${esc(it.punkte)}</textarea>`
      + num('edAb' + i, 'Geschafft ab so vielen Häkchen', it.ab, MAX_PUNKTE + MAX_EIGENE)
      + `<label class="combo-row"><input type="checkbox"${it.eigene ? ' checked' : ''} onchange="edEigene(${i}, this.checked)"><span>Eigene Einträge erlauben (bis ${MAX_EIGENE}, zählen wie Häkchen)</span></label>`;
    if (it.eigene) h += `<input class="detail-input" type="text" maxlength="${MAX_EIGENE_LEN}" placeholder="Hinweis im Eingabefeld, z. B. Weitere Sprache" aria-label="Hinweis im Eingabefeld" value="${esc(it.hinweis)}" oninput="edItem(${i}, 'hinweis', this.value)">`;
  } else if (it.type === 'counter') {
    h += num('edAb' + i, 'Geschafft ab diesem Zählerstand', it.ab, MAX_ZAHL)
      + `<label class="detail-label" for="edEinheit${i}">Einheit (optional, z. B. Tage)</label>`
      + `<input id="edEinheit${i}" class="detail-input" type="text" maxlength="${MAX_EINHEIT}" value="${esc(it.einheit)}" oninput="edItem(${i}, 'einheit', this.value)">`;
  }
  if (draft.fest) {
    h += `<div class="ed-move"><button type="button" class="prog-quick-btn"${i === 0 ? ' disabled' : ''} onclick="edMove(${i}, -1)">▲ Nach oben</button>`
      + `<button type="button" class="prog-quick-btn"${i === n - 1 ? ' disabled' : ''} onclick="edMove(${i}, 1)">▼ Nach unten</button></div>`;
  }
  return h + '</div>';
}
function itemHtml(it, i, n) {
  const icon = it.type === 'combo' ? '☑' : it.type === 'counter' ? '＃' : '⚙';
  const name = it.type === 'combo' ? 'Kombi-Feld' : it.type === 'counter' ? 'Zählfeld' : 'Textfeld';
  return `<div class="ed-item${it.open ? ' open' : ''}" data-i="${i}"><div class="ed-item-row">`
    + `<input class="detail-input ed-text" type="text" maxlength="${MAX_FELD_LEN}" value="${esc(it.text)}" placeholder="Feld ${i + 1}" aria-label="Feld ${i + 1}" oninput="edItem(${i}, 'text', this.value)" onkeydown="edKey(event, ${i})">`
    + `<button type="button" class="zoom-btn ed-more${it.type !== 'text' || it.kurz.trim() ? ' on' : ''}" onclick="edToggle(${i})" aria-expanded="${it.open}" aria-label="Einstellungen zu Feld ${i + 1} (${name})">${icon}</button>`
    + `<button type="button" class="zoom-btn" onclick="edRemove(${i})" aria-label="Feld ${i + 1} entfernen">✕</button></div>`
    + (it.open ? itemDetailsHtml(it, i, n) : '') + '</div>';
}
function renderEditor() {
  if (!draft) return;
  const body = document.getElementById('editorBody');
  const scroll = body.scrollTop, n = draft.groesse, odd = n % 2 === 1, items = draft.items;
  body.innerHTML =
    '<label class="detail-label" for="edTitel">Titel</label>'
    + `<input id="edTitel" class="detail-input" type="text" maxlength="${MAX_TITEL}" placeholder="z. B. Festival 2027" value="${esc(draft.titel)}" oninput="edSet('titel', this.value)">`
    + '<label class="detail-label" for="edBeschr">Beschreibung (optional)</label>'
    + `<input id="edBeschr" class="detail-input" type="text" maxlength="${MAX_BESCHREIBUNG}" value="${esc(draft.beschreibung)}" oninput="edSet('beschreibung', this.value)">`
    + '<label class="detail-label" for="edGroesse">Größe (Felder pro Seite)</label>'
    + `<div class="ed-size"><button type="button" class="zoom-btn" onclick="edSizeStep(-1)" aria-label="Kleiner"${n <= MIN_GROESSE ? ' disabled' : ''}>−</button>`
    + `<input id="edGroesse" class="detail-input zahl-input" type="number" inputmode="numeric" min="${MIN_GROESSE}" max="${MAX_GROESSE}" value="${n}" onchange="edSize(this.value)">`
    + `<button type="button" class="zoom-btn" onclick="edSizeStep(1)" aria-label="Größer"${n >= MAX_GROESSE ? ' disabled' : ''}>＋</button>`
    + `<span class="ed-size-text">${n}×${n} = ${n * n} Plätze</span></div>`
    + '<label class="detail-label" for="edZiel">Gewonnen, wenn …</label>'
    + `<select id="edZiel" class="detail-input" onchange="edSet('ziel', this.value)">${optionHtml('linie', 'eine Reihe, Spalte oder Diagonale voll ist', draft.ziel)}${optionHtml('vollbild', 'alle Felder markiert sind', draft.ziel)}</select>`
    + (odd ? `<label class="combo-row"><input id="edFrei" type="checkbox"${draft.freiMitte ? ' checked' : ''} onchange="edFlag('freiMitte', this.checked)"><span>Freifeld in der Mitte</span></label>` : '')
    + `<label class="combo-row"><input id="edFest" type="checkbox"${draft.fest ? ' checked' : ''} onchange="edFlag('fest', this.checked)"><span>Feste Karte: die Felder stehen in der Reihenfolge der Liste</span></label>`
    + '<div class="detail-label ed-count" id="edCount" role="status" aria-live="polite"></div>'
    + (items.length ? `<div class="ed-items">${items.map((it, i) => itemHtml(it, i, items.length)).join('')}</div>` : '<div class="detail-hint">Noch keine Felder. Mit „＋ Feld“ oder dem Einfügefeld unten anlegen.</div>')
    + '<button type="button" class="prog-quick-btn" id="edAdd" onclick="edAdd()">＋ Feld</button>'
    + '<label class="detail-label" for="edBulk">Mehrere Felder auf einmal: eine Zeile = ein Textfeld (mit „Text | Kurztext“ gleich mit Kurztext)</label>'
    + '<textarea id="edBulk" class="detail-input" rows="4" placeholder="Regen im Konzert&#10;Zugabe-Rufe | Zugabe"></textarea>'
    + '<button type="button" class="prog-quick-btn" id="edBulkAdd" onclick="edBulkAdd()">Zeilen als Felder hinzufügen</button>'
    + '<div class="ed-errors" id="edErrors" role="alert"></div>';
  body.scrollTop = scroll;
  updateEditorStatus();
  if (draftFocus >= 0) {
    const input = body.querySelector(`.ed-item[data-i="${draftFocus}"] .ed-text`);
    draftFocus = -1;
    if (input) { input.focus(); if (input.scrollIntoView) input.scrollIntoView({ block: 'nearest' }); }
  }
}
