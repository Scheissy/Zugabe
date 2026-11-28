// ── js/07-details.js ── Datum und Info zu einem Feld: Dialog, langes Drücken ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('07-details');

// Beim langen Drücken startet der Browser (Android) zusätzlich seine eigene Textauswahl - sie landet dann auf dem Text, der nach dem
// Öffnen des Dialogs unter dem Finger liegt. Neben dem CSS (keine Textauswahl im Dialog) räumen wir eine angefangene Auswahl weg,
// aber nie, solange der Cursor in einem Eingabefeld steht.
function clearSelection() {
  const sel = window.getSelection && window.getSelection();
  const ae = document.activeElement;
  if (sel && sel.rangeCount && !(ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName))) sel.removeAllRanges();
}
function clearSelectionSoon() {
  clearSelection();
  [150, 700].forEach(ms => setTimeout(clearSelection, ms));
}

// Dialog: Datum (Datumsfeld, "Heute", "Entfernen") und Info-Text. Alles ist optional und wird sofort gespeichert.
let detailPos = -1;
let detailEntry = 1;   // Zählnummer, deren Datum und Info der Dialog gerade zeigt (1 bis entryPages)
function openDetails(p) {
  const card = appState.cards[appState.activeGame];
  const c = card && card.cells[p];
  if (c === null || c === undefined) return;            // Freifeld und ungültige Felder haben keine Details
  detailPos = p;
  lupePos = p;
  detailEntry = entryPages(card, p);   // bei mehreren Zählnummern zuerst der letzte Eintrag
  document.getElementById('detailTitle').textContent = isSpecialEntry(c) ? c.t : c;
  loadDetailEntry();
  renderLupe();
  renderCountRow();
  renderMarkRow();
  renderDetailSpecial(false);
  clearSelectionSoon();
  openModal('detailModal');
}
// Datum und Info der gewählten Zählnummer in die Eingabefelder laden und die Blätter-Zeile aktualisieren.
function loadDetailEntry() {
  const card = appState.cards[appState.activeGame];
  const e = (card && entryOf(card, detailPos, detailEntry)) || {};
  document.getElementById('detailDate').value = e.d || '';
  document.getElementById('detailInfo').value = e.i || '';
  renderDetailPager();
}
// Blätter-Zeile „‹ Eintrag 3 von 7 ›“: nur sichtbar, wenn das Feld mehrere Zählnummern hat.
function renderDetailPager() {
  const card = appState.cards[appState.activeGame];
  const pages = card ? entryPages(card, detailPos) : 1;
  document.getElementById('detailPager').style.display = pages > 1 ? '' : 'none';
  document.getElementById('detailPagerLabel').textContent = `Eintrag ${detailEntry} von ${pages}`;
  document.getElementById('detailPagePrev').disabled = detailEntry <= 1;
  document.getElementById('detailPageNext').disabled = detailEntry >= pages;
}
function detailPage(dir) {
  const card = appState.cards[appState.activeGame];
  if (!card) return;
  const n = Math.min(Math.max(detailEntry + dir, 1), entryPages(card, detailPos));
  if (n === detailEntry) return;
  detailEntry = n;
  loadDetailEntry();
}
// Nach einer Änderung des Zählers: gibt es mehr Einträge, springt der Dialog auf den neuen letzten (dessen Datum ggf. automatisch gesetzt wurde);
// gibt es weniger, bleibt er höchstens am Ende.
function syncDetailEntry(pagesBefore) {
  const card = appState.cards[appState.activeGame];
  const pages = entryPages(card, detailPos);
  if (pages > pagesBefore || detailEntry > pages) detailEntry = pages;
  loadDetailEntry();
}
// Kombi- und Zählfelder: Überblick im Dialog. Kombi-Feld: Stand und alle Punkte (abgehakt oder offen, auch eigene Einträge), bearbeitet wird
// in der Checkliste („Checkliste bearbeiten“). Zählfeld: Stand mit − / ＋ und Zahleneingabe, direkt hier änderbar. Bei Textfeldern bleibt der Bereich weg.
function renderDetailSpecial(keepInput) {
  const card = appState.cards[appState.activeGame];
  const c = card && card.cells[detailPos];
  const counter = isCounterCell(c), combo = isComboEntry(c);
  const $ = id => document.getElementById(id);
  $('detailSpecial').style.display = counter || combo ? '' : 'none';
  if (!counter && !combo) return;
  $('detailSpecialLabel').textContent = counter ? 'Zählerstand' : 'Checkliste';
  $('detailSpecialProgress').textContent = counter ? zahlStatusText(c, zahlOf(card, detailPos)) : comboStatusText(card, detailPos);
  $('detailSpecialProgress').classList.toggle('done', isMarked(card, detailPos));
  $('detailZahlRow').style.display = counter ? '' : 'none';
  $('detailPoints').style.display = combo ? '' : 'none';
  $('detailSpecialEdit').style.display = combo ? '' : 'none';
  if (counter) {
    const k = zahlOf(card, detailPos);
    if (!keepInput) $('detailZahlInput').value = String(k);
    $('detailZahlUnit').textContent = c.u || '';
    $('detailZahlMinus').disabled = k <= 0;
    $('detailZahlPlus').disabled = k >= MAX_ZAHL;
    return;
  }
  const checked = card.checks[detailPos] || [];
  const row = (on, text, own) => `<li class="${on ? 'on' : 'off'}${own ? ' own' : ''}"><span class="pt-mark" role="img" aria-label="${on ? 'abgehakt' : 'offen'}">${on ? '☑' : '☐'}</span><span>${esc(text)}</span></li>`;
  $('detailPoints').innerHTML = c.p.map((name, i) => row(checked.includes(i), name, false)).join('')
    + (c.e ? eigeneZaehlende(card, detailPos).map(x => row(true, x, true)).join('') : '');
}
function applyDetailZahl(n, keepInput) {
  const pagesBefore = entryPages(appState.cards[appState.activeGame], detailPos);
  const r = setZahl(appState.activeGame, detailPos, n);
  if (r.changed) {
    syncDetailEntry(pagesBefore);
    renderBoard();
    if (r.justWon) showToast('Bingo!');
  }
  renderDetailSpecial(keepInput);
}
function detailZahlStep(dir) {
  const card = appState.cards[appState.activeGame];
  if (card && isCounterCell(card.cells[detailPos])) applyDetailZahl(zahlOf(card, detailPos) + dir, false);
}
function onDetailZahlInput(v) {
  const z = parseZahlEingabe(v);
  const card = appState.cards[appState.activeGame];
  if (z && card && isCounterCell(card.cells[detailPos])) applyDetailZahl(z.n, z.keep);
}
// Vom Überblick zur Checkliste des Kombi-Felds wechseln.
function detailEditSpecial() {
  const p = detailPos;
  closeModal('detailModal');
  openCombo(p);
}
// Zähler (nur Textfelder): zeigt, wie oft das Feld geschafft wurde; + auf einem unmarkierten Feld markiert es (= 1).
function renderCountRow() {
  const card = appState.cards[appState.activeGame];
  const c = card && card.cells[detailPos];
  const row = document.getElementById('detailCountRow');
  const show = typeof c === 'string' && zaehlerAn();
  row.style.display = show ? '' : 'none';
  if (!show) return;
  const n = countOf(card, detailPos);
  document.getElementById('countVal').textContent = String(n);
  document.getElementById('countMinus').disabled = n <= 0;
  document.getElementById('countPlus').disabled = n >= MAX_COUNT;
}
// Textfelder ohne Zähler (Einstellung „Zähler“ aus): Schalter „Geschafft“ statt der Zeile „Anzahl“ – markiert und entmarkiert das Feld wie das Antippen.
function renderMarkRow() {
  const card = appState.cards[appState.activeGame];
  const c = card && card.cells[detailPos];
  const show = typeof c === 'string' && !zaehlerAn();
  document.getElementById('detailMarkRow').style.display = show ? '' : 'none';
  if (show) document.getElementById('detailMark').checked = card.marks.includes(detailPos);
}
function onDetailMark(want) {
  const card = appState.cards[appState.activeGame];
  if (!card || typeof card.cells[detailPos] !== 'string' || card.marks.includes(detailPos) === !!want) { renderMarkRow(); return; }
  const pagesBefore = entryPages(card, detailPos);
  const r = toggleMark(appState.activeGame, detailPos);
  if (r.changed) {
    syncDetailEntry(pagesBefore);
    renderBoard();
    if (r.justWon) showToast('Bingo!');
  }
  renderMarkRow();
}
function countStep(dir) {
  const card = appState.cards[appState.activeGame];
  if (!card || !zaehlerAn()) return;
  const pagesBefore = entryPages(card, detailPos);
  const r = setCount(appState.activeGame, detailPos, countOf(card, detailPos) + dir);
  if (!r.changed) return;
  syncDetailEntry(pagesBefore);
  renderBoard();
  renderCountRow();
  if (r.justWon) showToast('Bingo!');
}
function afterDetailChange(r) { if (r.changed) renderBoard(); }   // zeichnet auch die Lupe neu
function onDetailDate(v) { afterDetailChange(setDetail(appState.activeGame, detailPos, { d: v }, detailEntry)); }
function onDetailInfo(v) { afterDetailChange(setDetail(appState.activeGame, detailPos, { i: v }, detailEntry)); }
function detailToday() {
  const t = todayStr();
  document.getElementById('detailDate').value = t;
  onDetailDate(t);
}
function detailClearDate() {
  document.getElementById('detailDate').value = '';
  onDetailDate('');
}

// Langes Drücken auf ein Feld öffnet den Dialog; der anschließende Klick markiert das Feld nicht.
let LONGPRESS_MS = 550;
(function initLongPress() {
  const board = document.getElementById('board');
  if (!board) return;
  let timer = 0, fired = false, sx = 0, sy = 0;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  board.addEventListener('pointerdown', e => {
    fired = false;
    cancel();
    const cell = e.target.closest && e.target.closest('.cell');
    if (!cell || cell.classList.contains('free') || e.isPrimary === false) return;
    sx = e.clientX; sy = e.clientY;
    timer = setTimeout(() => { timer = 0; fired = true; openDetails(+cell.dataset.p); }, LONGPRESS_MS);
  });
  board.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(type => board.addEventListener(type, cancel));
  board.addEventListener('click', e => { if (fired) { fired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  board.addEventListener('contextmenu', e => e.preventDefault());
  // Der Finger wird meist über dem schon geöffneten Dialog losgelassen: nach einem langen Drücken die Auswahl wegräumen
  ['pointerup', 'pointercancel'].forEach(type => document.addEventListener(type, () => { if (fired) { clearSelection(); setTimeout(clearSelection, 80); } }, true));
})();
