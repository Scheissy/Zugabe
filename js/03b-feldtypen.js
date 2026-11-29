// ── js/03b-feldtypen.js ── Feld-Typen: Text, Kombi-Feld, Zählfeld - alles, was je Art von Feld anders ist ──
// Teil der App: klassisches Skript im gemeinsamen globalen Bereich (Ladereihenfolge siehe index.html).
(window.BINGO_PARTS = window.BINGO_PARTS || []).push('03b-feldtypen');

// Ein Feld-Typ ist ein Eintrag in FIELD_TYPES. Alle anderen Module fragen über entryType(f) (Eintrag in den Spieldaten) bzw.
// cellType(c) (Zelle auf der Karte) nach dem Typ und rufen dessen Funktionen auf, statt selbst nach der Art des Felds zu unterscheiden.
// Ein neuer Typ braucht: einen Eintrag hier (Erkennung in entryType/cellType ergänzen), seine Zelle/Bereinigung/Prüfung und - wenn er einen
// eigenen Dialog hat - die Dialog-Funktionen (04-ansicht.js).
//
// Felder je Typ:
//   id            Schlüssel (text | combo | counter)
//   problems(f)   Fehlertexte zu einem Eintrag in den Spieldaten (validateGames)
//   cell(f)       Zelle auf der Karte aus einem Eintrag der Spieldaten
//   sanitize(c)   bereinigte Zelle aus dem Speicher (undefined = ungültig)
//   text(c)       voller Text des Felds
//   isMarked(card, p, c)   gilt das Feld als geschafft?
//   pages(card, p, c)      Zählnummern mit eigenem Datum/Info (mindestens 1)
//   count(card, p, c)      wie oft gezählt (für das automatische Datum)
//   same(c, f)             Zelle der Karte == Feld im Spiel? (nur Typen, die sich ändern können; sonst weglassen)
//   changedText            Meldung beim Import, wenn same() verneint
//   lupeMeta(card, p, c)   Zeile unter dem Text in der Lupe
//   cellHtml(x)            HTML der Zelle auf dem Spielfeld, x = { game, card, p, c, n, w } (n Kartengröße, w ' win' oder '')
//   hasProgressLine        Zelle zeigt Text und Fortschritt in getrennten Elementen (.cell-text / .cell-progress)
//   renderDetail(card, p, c, keepInput)   Bereich im Dialog „Datum & Info“ (weglassen = kein Bereich)

// Zelle mit Textzeile und Fortschrittszeile (Kombi- und Zählfeld); kind = CSS-Klasse, aria = Beschreibung, progress = Anzeige.
function progressCellHtml(x, kind, aria, onclick, progress) {
  const c = x.c, lab = displayText(appState.settings.useKurz && kurzOf(x.game, c.t) || c.t);
  return `<button type="button" class="cell n${x.n} ${kind}${lab !== displayText(c.t) ? ' kurz' : ''}${isMarked(x.card, x.p) ? ' marked' : ''}${x.w}${hasInfo(x.card, x.p) ? ' info' : ''}" data-p="${x.p}" aria-haspopup="dialog" aria-label="${aria}" title="${esc(c.t)}" onclick="${onclick}"><span class="cell-text">${esc(lab)}</span><span class="cell-progress">${progress}</span></button>`;
}

const FIELD_TYPES = {
  // Einfaches Textfeld: antippen = markieren, optional mehrfach zählen.
  text: {
    id: 'text',
    problems: () => [],
    cell: f => f,
    sanitize: c => c ? c.slice(0, MAX_FELD_LEN) : undefined,
    text: c => c,
    isMarked: (card, p) => card.marks.includes(p),
    pages: (card, p) => zaehlerAn() ? Math.max(1, countOf(card, p)) : 1,
    count: (card, p) => countOf(card, p),
    lupeMeta: (card, p) => card.marks.includes(p) ? 'markiert' + (zaehlerAn() && countOf(card, p) > 1 ? ' · ' + countOf(card, p) + '×' : '') : 'nicht markiert',
    hasProgressLine: false,
    cellHtml: x => {
      const { game, card, p, c, n, w } = x;
      const m = card.marks.includes(p);
      const lab = displayText(appState.settings.useKurz && kurzOf(game, c) || c);
      const cnt = zaehlerAn() ? countOf(card, p) : 0;
      const ariaText = esc(c) + (cnt > 1 ? ', ' + cnt + ' mal' : '');
      const full = lab !== displayText(c) ? ` aria-label="${ariaText}" title="${esc(c)}"` : (cnt > 1 ? ` aria-label="${ariaText}"` : '');
      return `<button type="button" class="cell n${n}${lab !== displayText(c) ? ' kurz' : ''}${m ? ' marked' : ''}${w}${hasInfo(card, p) ? ' info' : ''}" data-p="${p}"${cnt > 1 ? ` data-n="${cnt}"` : ''}${full} aria-pressed="${m}" onclick="onCell(${p})">${esc(lab)}</button>`;
    }
  },

  // Kombi-Feld: Checkliste, gilt ab einer Anzahl Häkchen (plus eigene Einträge) als geschafft.
  combo: {
    id: 'combo',
    problems: f => comboProblems(f),
    cell: f => comboCell(f),
    sanitize: c => sanitizeComboCell(c),
    text: c => c.t,
    isMarked: (card, p, c) => comboCount(card, p) >= c.ab,
    pages: () => 1,
    count: (card, p) => isMarked(card, p) ? 1 : 0,
    same: (c, f) => sameCombo(c, f),
    changedText: 'Kombi-Feld hat sich im Spiel geändert: ',
    lupeMeta: (card, p, c) => `☑ ${comboCount(card, p)}/${c.ab}`,
    hasProgressLine: true,
    cellHtml: x => {
      const { card, p, c } = x, k = comboCount(card, p);
      return progressCellHtml(x, 'combo', `${esc(c.t)}, ${k} von ${c.ab} Häkchen`, `openCombo(${p})`, `☑ ${k}/${c.ab}`);
    },
    renderDetail: (card, p, c) => {
      const $ = id => document.getElementById(id);
      $('detailSpecialLabel').textContent = 'Checkliste';
      $('detailSpecialProgress').textContent = comboStatusText(card, p);
      $('detailPoints').style.display = '';
      $('detailSpecialEdit').style.display = '';
      const checked = card.checks[p] || [];
      const row = (on, text, own) => `<li class="${on ? 'on' : 'off'}${own ? ' own' : ''}"><span class="pt-mark" role="img" aria-label="${on ? 'abgehakt' : 'offen'}">${on ? '☑' : '☐'}</span><span>${esc(text)}</span></li>`;
      $('detailPoints').innerHTML = c.p.map((name, i) => row(checked.includes(i), name, false)).join('')
        + (c.e ? eigeneZaehlende(card, p).map(x => row(true, x, true)).join('') : '');
    }
  },

  // Zählfeld: wird hochgezählt (0 bis MAX_ZAHL) und gilt ab dem Schwellwert als geschafft.
  counter: {
    id: 'counter',
    problems: f => counterProblems(f),
    cell: f => counterCell(f),
    sanitize: c => sanitizeCounterCell(c),
    text: c => c.t,
    isMarked: (card, p, c) => zahlOf(card, p) >= c.ab,
    pages: (card, p) => Math.max(1, zahlOf(card, p)),
    count: (card, p) => zahlOf(card, p),
    same: (c, f) => sameCounter(c, f),
    changedText: 'Zählfeld hat sich im Spiel geändert: ',
    lupeMeta: (card, p, c) => isMarked(card, p) ? `geschafft · ${zahlText(c, zahlOf(card, p))}` : `${zahlOf(card, p)}/${c.ab}${c.u ? ' ' + c.u : ''}`,
    hasProgressLine: true,
    cellHtml: x => {
      const { card, p, c } = x, k = zahlOf(card, p), m = isMarked(card, p);
      return progressCellHtml(x, 'counter', `${esc(c.t)}, ${esc(zahlText(c, k))} von ${c.ab}`, `openZahl(${p})`, m ? '✓ ' + k : k + '/' + c.ab);
    },
    renderDetail: (card, p, c, keepInput) => {
      const $ = id => document.getElementById(id);
      $('detailSpecialLabel').textContent = 'Zählerstand';
      $('detailSpecialProgress').textContent = zahlStatusText(c, zahlOf(card, p));
      $('detailZahlRow').style.display = '';
      fillZahlControls('detailZahl', c, zahlOf(card, p), keepInput);
    }
  }
};
// Reihenfolge für Prüfungen und Meldungen (Kombi vor Zähl, wie bisher).
const FIELD_TYPE_LIST = [FIELD_TYPES.text, FIELD_TYPES.combo, FIELD_TYPES.counter];

// Typ eines Eintrags in "felder" (Text, Kombi-Feld oder Zählfeld).
function entryType(f) {
  return isCounterEntry(f) ? FIELD_TYPES.counter : isObj(f) ? FIELD_TYPES.combo : FIELD_TYPES.text;
}
// Typ einer Zelle auf der Karte (Freifeld = null hat keinen eigenen Typ und wird hier wie ein Textfeld behandelt).
function cellType(c) {
  return isCounterCell(c) ? FIELD_TYPES.counter : isObj(c) ? FIELD_TYPES.combo : FIELD_TYPES.text;
}
// Voller Text einer Zelle (Textfeld: der Text, sonst c.t).
function cellText(c) { return cellType(c).text(c); }
