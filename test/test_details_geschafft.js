const { loadApp, reloadWithState, createChecker, createHelpers } = require('./test-helpers');

// Dialog „Datum & Info“ bei Textfeldern: Ist der Zähler (Einstellung) an, steht dort die Zeile „Anzahl“; ist er aus, ersetzt der Schalter
// „Geschafft“ sie. Er markiert und entmarkiert das Feld wie das Antippen (Datum automatisch, Bingo, Karte aktualisiert).
const GAME = `const BINGO_DATA_VERSION=1; const BINGO_GAMES=[{ id:'g', titel:'G', groesse:3, freiMitte:false, ziel:'linie', fest:true,
  felder:['a','b','c','d','e','f', { text: 'Tage', zaehlfeld: true, ab: 5 }, { text: 'Farben', ab: 1, punkte: ['Rot','Blau'] }, 'h'] }];`;
const TODAY = '2026-11-28';

(async () => {
  const t = createChecker();
  const A = await loadApp({ trackErrors: true, dataScript: GAME });
  const w = A.window, d = A.document, H = createHelpers(w, d);
  w.todayStr = () => TODAY;
  w.localStorage.clear(); w.switchTab('spiele'); H.openGameById('g');
  const card = () => w.eval('appState.cards.g');
  const $ = id => d.getElementById(id);
  const shown = id => $(id).style.display !== 'none';
  const toggle = want => { $('detailMark').checked = want; $('detailMark').dispatchEvent(new w.Event('change', { bubbles: true })); };

  // ───────── Zähler an (Standard): wie bisher ─────────
  w.openDetails(0);
  t.check('Zähler an (Standard): das Textfeld zeigt die Zeile „Anzahl“, den Schalter „Geschafft“ nicht.', w.zaehlerAn() && shown('detailCountRow') && !shown('detailMarkRow'));
  w.closeModal('detailModal');

  // ───────── Zähler aus ─────────
  w.eval('appState.settings.zaehler = false');
  w.openDetails(0);
  t.check('Zähler aus: statt „Anzahl“ erscheint der Schalter „Geschafft“, noch nicht angehakt.', !shown('detailCountRow') && shown('detailMarkRow') && $('detailMark').checked === false && /Geschafft/.test($('detailMarkRow').textContent));
  toggle(true);
  t.check('Anhaken markiert das Feld: Karte aktualisiert, Datum automatisch gesetzt und im Dialog sichtbar, Schalter bleibt angehakt.',
    card().marks.includes(0) && H.cell(0).classList.contains('marked') && card().details[0].d === TODAY && $('detailDate').value === TODAY && $('detailMark').checked);
  toggle(false);
  t.check('Abhaken entmarkiert das Feld (das Datum bleibt wie beim Antippen).', !card().marks.includes(0) && !H.cell(0).classList.contains('marked') && $('detailMark').checked === false && card().details[0].d === TODAY);
  w.closeModal('detailModal');

  w.openDetails(1);
  toggle(true);
  w.closeModal('detailModal');
  w.openDetails(1);
  t.check('Öffnet man den Dialog später erneut, zeigt der Schalter den gespeicherten Stand.', $('detailMark').checked === true);
  w.closeModal('detailModal');
  w.openDetails(0);
  t.check('… und bei einem anderen, unmarkierten Feld den passenden Stand (nicht angehakt).', $('detailMark').checked === false);

  // Bingo über den Schalter: Reihe 0-1-2
  toggle(true);
  w.closeModal('detailModal');
  w.openDetails(2);
  toggle(true);
  t.check('Die Reihe wird über den Schalter voll: Banner und Hinweis „Bingo!“ erscheinen.', $('toast').textContent === 'Bingo!' && /Bingo! 1 Reihe/.test($('boardBanner').textContent));
  toggle(false);
  t.check('Wieder abhaken: das Bingo ist weg.', $('boardBanner').style.display === 'none');
  w.closeModal('detailModal');

  // Gleiche Wirkung wie Antippen
  const before = JSON.stringify(card().marks);
  H.click(H.cell(2));
  w.openDetails(2);
  t.check('Antippen auf der Karte und der Schalter bleiben im Einklang (nach dem Antippen steht der Schalter an).', before !== JSON.stringify(card().marks) && $('detailMark').checked === true);
  w.closeModal('detailModal');

  // Alte Zählerstände bleiben unangetastet, solange nicht entmarkiert wird
  w.eval('appState.settings.zaehler = true');
  w.setCount('g', 2, 4);
  w.eval('appState.settings.zaehler = false');
  w.openDetails(2);
  t.check('Zähler aus, Feld hat einen gespeicherten Zähler (4×): der Schalter ist angehakt, der Zähler bleibt unsichtbar bestehen.', $('detailMark').checked && card().counts[2] === 4 && !shown('detailCountRow'));
  w.closeModal('detailModal');

  // ───────── Andere Feldarten ─────────
  w.openDetails(6);
  t.check('Zählfeld: kein „Geschafft“-Schalter (es hat seinen Zählerstand), auch bei ausgeschaltetem Zähler.', !shown('detailMarkRow') && shown('detailSpecial') && !shown('detailCountRow'));
  w.closeModal('detailModal');
  w.openDetails(7);
  t.check('Kombi-Feld: kein „Geschafft“-Schalter (es hat seine Checkliste).', !shown('detailMarkRow') && shown('detailSpecial'));
  w.closeModal('detailModal');

  // ───────── Einstellung wieder an ─────────
  w.eval('appState.settings.zaehler = true');
  w.openDetails(0);
  t.check('Zähler wieder an: „Anzahl“ ist zurück, der Schalter weg.', shown('detailCountRow') && !shown('detailMarkRow'));
  w.closeModal('detailModal');

  // Ungültiger Aufruf: kein Textfeld geöffnet
  w.openDetails(6);
  w.onDetailMark(true);
  t.check('onDetailMark an einem Zählfeld ändert nichts.', !card().marks.includes(6));
  w.closeModal('detailModal');

  // Neustart: Zustand bleibt
  w.eval('appState.settings.zaehler = false');
  w.saveToStorage();
  const B = await reloadWithState(w, { trackErrors: true, dataScript: GAME });
  B.window.openDetails(1);
  t.check('Nach einem Neustart zeigt der Schalter weiter den gespeicherten Stand.', B.document.getElementById('detailMark').checked === true && B.document.getElementById('detailMarkRow').style.display !== 'none');

  t.check('Während des gesamten Ablaufs gab es keine JS-Fehler.', A.errors.length === 0 && B.errors.length === 0, [...A.errors, ...B.errors]);
  t.finish();
})();
