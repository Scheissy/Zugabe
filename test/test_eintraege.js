const { loadApp, reloadWithState, createChecker, createHelpers } = require('./test-helpers');

// Datum und Info je Zählnummer: Felder, die man hochzählen kann (Textfeld mit Zähler, Zählfeld), haben für jede Nummer 1 bis N ein eigenes Paar
// aus Datum und Info. Eintrag 1 liegt wie bisher in details[p].d/.i, weitere Nummern unter details[p].m[n]. Der Dialog „Datum & Info“ zeigt immer
// nur ein Paar (Blättern mit ‹ ›). Einträge zu Nummern über dem aktuellen Stand bleiben gespeichert, werden aber nicht angezeigt.
const GAME = `const BINGO_DATA_VERSION=1; const BINGO_GAMES=[{ id:'e', titel:'E', groesse:3, freiMitte:false, ziel:'linie', fest:true,
  felder:['a','b','c','d','e','f', { text: 'Tage', zaehlfeld: true, ab: 5, einheit: 'Tage' }, { text: 'Farben', ab: 1, punkte: ['Rot','Blau'] }, 'h'] }];`;
const TODAY = '2026-11-28', D1 = '2026-05-01', D2 = '2026-06-01', D3 = '2026-07-01';
const TXT = 0, TAGE = 6, KOMBI = 7;

(async () => {
  const t = createChecker();
  const A = await loadApp({ trackErrors: true, dataScript: GAME });
  const w = A.window, d = A.document, H = createHelpers(w, d);
  w.todayStr = () => TODAY;
  w.localStorage.clear(); w.startGame('e');
  const card = () => w.eval('appState.cards.e');
  const none = r => !r.changed;
  const $ = id => d.getElementById(id);
  const shown = id => $(id).style.display !== 'none';
  const set = (p, patch, n) => w.setDetail('e', p, patch, n);

  // ───────── 1) Logik: Textfeld ─────────
  w.toggleMark('e', TXT);
  t.check('Antippen: Eintrag 1 bekommt wie bisher das heutige Datum (details[p].d); eine Zählnummer, keine weiteren Einträge.', card().details[TXT].d === TODAY && !card().details[TXT].m && w.entryPages(card(), TXT) === 1);
  w.setCount('e', TXT, 3);
  t.check('Zähler 3: drei Zählnummern; das Datum kommt in den Eintrag der neuen Nummer 3, Eintrag 1 bleibt, Eintrag 2 ist leer.', w.entryPages(card(), TXT) === 3 && card().details[TXT].m[3].d === TODAY && card().details[TXT].d === TODAY && w.entryOf(card(), TXT, 2) === null && !card().details[TXT].m[2]);
  t.check('entryOf liefert Datum und Info der Nummer (1, 3) oder null (2).', w.entryOf(card(), TXT, 1).d === TODAY && w.entryOf(card(), TXT, 3).d === TODAY && w.entryOf(card(), TXT, 2) === null);
  let r = set(TXT, { d: D2, i: 'Hamburg' }, 2);
  t.check('setDetail mit Nummer 2: Datum und Info landen in details[p].m[2]; Eintrag 1 und 3 bleiben unverändert.', r.changed && JSON.stringify(card().details[TXT].m[2]) === JSON.stringify({ d: D2, i: 'Hamburg' }) && card().details[TXT].d === TODAY && card().details[TXT].m[3].d === TODAY && !card().details[TXT].i);
  t.check('Dieselben Werte noch einmal setzen ändert nichts.', none(set(TXT, { d: D2, i: 'Hamburg' }, 2)));
  r = set(TXT, { i: 'Erster' });
  t.check('Ohne Nummer gilt Eintrag 1 (wie bisher): details[p].i, die weiteren Einträge bleiben.', r.changed && card().details[TXT].i === 'Erster' && card().details[TXT].m[2].i === 'Hamburg');
  t.check('Ungültige Nummern werden ignoriert: 0, negativ, über dem Stand (4), Kommazahl, Text, null, NaN.', [0, -1, 4, 1.5, '2', null, NaN].every(n => none(set(TXT, { i: 'x' }, n))) && card().details[TXT].m[2].i === 'Hamburg');
  r = set(TXT, { d: '', i: '' }, 2);
  t.check('Datum und Info leeren entfernt den Eintrag 2 vollständig; die übrigen bleiben.', r.changed && !card().details[TXT].m[2] && !!card().details[TXT].m[3] && card().details[TXT].i === 'Erster');
  w.setCount('e', TXT, 2);
  t.check('Herunterzählen setzt kein Datum: Eintrag 2 ist leer und bleibt es, wenn der Zähler von 3 auf 2 sinkt.', w.entryOf(card(), TXT, 2) === null && w.entryPages(card(), TXT) === 2);
  w.setCount('e', TXT, 3);
  set(TXT, { i: 'Hamburg', d: D2 }, 2);
  r = set(TXT, { d: '2026-13-45' }, 2);
  t.check('Ungültiges Datum für eine Nummer entfernt nur das Datum; die Info dieser Nummer bleibt.', r.changed && !card().details[TXT].m[2].d && card().details[TXT].m[2].i === 'Hamburg');
  set(TXT, { i: 'Zweiter' }, 2); set(TXT, { d: D2 }, 2);

  // Eintrag 3 leeren und m aufräumen
  w.setCount('e', TXT, 1);
  t.check('Zähler zurück auf 1: nur noch eine Zählnummer sichtbar; die Einträge 2 und 3 bleiben gespeichert.', w.entryPages(card(), TXT) === 1 && card().details[TXT].m[2].i === 'Zweiter' && !!card().details[TXT].m[3]);
  t.check('Nicht sichtbare Nummern lassen sich nicht ändern (setDetail Nummer 2 bei Stand 1).', none(set(TXT, { i: 'neu' }, 2)));
  t.check('Info nur in einer unsichtbaren Nummer: kein Hinweispunkt; letzter sichtbarer Eintrag ist Nr. 1.', w.hasInfo(card(), TXT) === true && w.latestEntry(card(), TXT).n === 1);
  set(TXT, { i: '' });
  t.check('Ohne Info in Eintrag 1 und mit Info nur in verborgenem Eintrag 2: kein Hinweispunkt.', w.hasInfo(card(), TXT) === false);
  w.setCount('e', TXT, 3);
  t.check('Zähler wieder auf 3: die verborgenen Einträge sind zurück (Info „Zweiter“ in Nr. 2), das alte Datum von Nr. 3 wird nicht überschrieben.', w.entryOf(card(), TXT, 2).i === 'Zweiter' && card().details[TXT].m[3].d === TODAY && w.hasInfo(card(), TXT));
  t.check('latestEntry: der höchste sichtbare Eintrag mit Inhalt (Nr. 3 hat ein Datum).', w.latestEntry(card(), TXT).n === 3);

  // Zähler aus
  w.eval('appState.settings.zaehler = false');
  t.check('Zähler aus: nur eine Zählnummer (Eintrag 1), Nummer 2 lässt sich nicht ändern; Hinweispunkt nur nach Eintrag 1.', w.entryPages(card(), TXT) === 1 && none(set(TXT, { i: 'x' }, 2)));
  w.eval('appState.settings.zaehler = true');

  // Automatisches Datum aus
  w.eval('appState.settings.autoDatum = false');
  w.setCount('e', TXT, 4);
  t.check('Automatisches Datum aus: der neue Eintrag 4 bleibt ohne Datum.', w.entryOf(card(), TXT, 4) === null);
  w.eval('appState.settings.autoDatum = true');

  // ───────── 2) Logik: Zählfeld ─────────
  for (let n = 1; n <= 3; n++) w.setZahl('e', TAGE, n);
  t.check('Zählfeld stufenweise 1, 2, 3: jede neue Nummer bekommt das heutige Datum (Eintrag 1 in d, 2 und 3 in m).', card().details[TAGE].d === TODAY && card().details[TAGE].m[2].d === TODAY && card().details[TAGE].m[3].d === TODAY && w.entryPages(card(), TAGE) === 3);
  w.setZahl('e', TAGE, 7);
  t.check('Sprung auf 7: nur Nummer 7 bekommt das Datum, die dazwischen bleiben leer; sieben Zählnummern.', card().details[TAGE].m[7].d === TODAY && !card().details[TAGE].m[4] && !card().details[TAGE].m[6] && w.entryPages(card(), TAGE) === 7);
  set(TAGE, { i: 'Tag fünf' }, 5);
  w.setZahl('e', TAGE, 2);
  t.check('Zählfeld auf 2 zurück: zwei Zählnummern, höhere Einträge bleiben gespeichert, Nr. 5 ist nicht änderbar.', w.entryPages(card(), TAGE) === 2 && card().details[TAGE].m[5].i === 'Tag fünf' && none(set(TAGE, { i: 'x' }, 5)));
  w.setZahl('e', TAGE, 7);
  t.check('Wieder 7: Nr. 5 ist da; Nr. 7 behält sein ursprüngliches Datum.', w.entryOf(card(), TAGE, 5).i === 'Tag fünf' && card().details[TAGE].m[7].d === TODAY);
  w.setZahl('e', TAGE, 0);
  t.check('Zählerstand 0: eine Zählnummer (Eintrag 1 bleibt bearbeitbar), die übrigen bleiben gespeichert.', w.entryPages(card(), TAGE) === 1 && !!card().details[TAGE].m[5] && !none(set(TAGE, { i: 'Eins' })));

  // Kombi-Feld und Freifeld
  w.toggleCheck('e', KOMBI, 0, true);
  t.check('Kombi-Feld: eine Zählnummer; das Datum kommt beim Erreichen in Eintrag 1; Nummer 2 lässt sich nicht setzen.', w.entryPages(card(), KOMBI) === 1 && card().details[KOMBI].d === TODAY && none(set(KOMBI, { i: 'x' }, 2)));

  // Zurücksetzen
  w.resetMarks('e');
  t.check('„Markierungen löschen“ entfernt alle Einträge, auch die zu weiteren Zählnummern.', JSON.stringify(card().details) === '{}');

  // ───────── 3) Bereinigung ─────────
  const san = details => w.sanitizeCard(w.gameById('e'), { seed: 1, cells: card().cells, marks: [TXT], checks: {}, eigene: {}, details: details, counts: { [TXT]: 3 }, stand: { [TAGE]: 4 } });
  const good = san({ [TXT]: { d: D1, i: ' Eins ', m: { 2: { d: D2 }, 3: { i: 'Drei' } } }, [TAGE]: { m: { 2: { i: 'Zwei' }, 999: { i: 'Neun' } } } }).details;
  t.check('Bereinigung: gültige Einträge zu weiteren Nummern bleiben (Info getrimmt), auch bei Zählfeldern (bis 999).', good[TXT].d === D1 && good[TXT].i === 'Eins' && good[TXT].m[2].d === D2 && good[TXT].m[3].i === 'Drei' && good[TAGE].m[2].i === 'Zwei' && good[TAGE].m[999].i === 'Neun');
  const bad = san({ [TXT]: { d: D1, m: { 1: { i: 'x' }, 0: { i: 'x' }, '02': { i: 'x' }, 100: { i: 'x' }, '2.0': { i: 'x' }, x: { i: 'x' }, '-2': { i: 'x' }, __proto__: { i: 'x' }, 5: { d: '2026-02-31' }, 6: { i: '   ' }, 7: 'text', 8: [1], 9: null } }, [TAGE]: { m: { 1000: { i: 'x' } } } }).details;
  t.check('Bereinigung: ungültige Nummern (1, 0, „02“, über 99 bei Textfeldern, „2.0“, Text, negativ, __proto__) und ungültige oder leere Einträge fallen weg.', JSON.stringify(bad[TXT]) === JSON.stringify({ d: D1 }) && !bad[TAGE]);
  t.check('Bereinigung: Zählfeld 1000 fällt weg, Textfeld 99 bleibt.', !san({ [TAGE]: { m: { 1000: { i: 'x' } } } }).details[TAGE] && san({ [TXT]: { m: { 99: { i: 'x' } } } }).details[TXT].m[99].i === 'x');
  t.check('Bereinigung: m an Kombi-Feld oder Freifeld fällt weg; m, das kein Objekt ist, wird ignoriert.', !san({ [KOMBI]: { d: D1, m: { 2: { i: 'x' } } } }).details[KOMBI].m && [[1], 'x', 5, null].every(m => !san({ [TXT]: { d: D1, m: m } }).details[TXT].m));
  t.check('Bereinigung: Info je Eintrag wird auf 200 Zeichen gekürzt.', san({ [TXT]: { m: { 2: { i: 'x'.repeat(300) } } } }).details[TXT].m[2].i.length === 200);
  t.check('Bereinigung: Eintrag nur mit m (ohne Datum/Info bei Nr. 1) bleibt erhalten.', JSON.stringify(san({ [TXT]: { m: { 2: { i: 'nur zwei' } } } }).details[TXT]) === JSON.stringify({ m: { 2: { i: 'nur zwei' } } }));

  // ───────── 4) Speicher und Sicherung ─────────
  w.localStorage.clear(); w.eval('appState.cards = {}'); w.startGame('e');
  w.toggleMark('e', TXT); w.setCount('e', TXT, 3); set(TXT, { i: 'Zwei', d: D2 }, 2);
  w.setZahl('e', TAGE, 2); set(TAGE, { i: 'Tag zwei' }, 2);
  const A2 = await reloadWithState(w, { trackErrors: true, dataScript: GAME });
  const c2 = A2.window.eval('appState.cards.e');
  t.check('Neustart: die Einträge zu weiteren Zählnummern bleiben erhalten.', c2.details[TXT].m[2].i === 'Zwei' && c2.details[TXT].m[2].d === D2 && c2.details[TAGE].m[2].i === 'Tag zwei');
  const backup = w.buildBackup();
  t.check('Export: die Einträge zu weiteren Zählnummern stecken in der Sicherung.', backup.spiele.e.karte.details[TXT].m[2].i === 'Zwei');
  const rt = w.checkImportedCard(w.gameById('e'), JSON.parse(JSON.stringify(backup.spiele.e)));
  t.check('Import der eigenen Sicherung: unverändert übernommen.', !!rt.card && JSON.stringify(rt.card.details) === JSON.stringify(card().details));
  const tam = JSON.parse(JSON.stringify(backup.spiele.e)); tam.karte.details[TXT].m[1] = { i: 'x' }; tam.karte.details[TXT].m[2].d = 'kaputt';
  const rt2 = w.checkImportedCard(w.gameById('e'), tam);
  t.check('Import: ungültige Einträge werden aussortiert (Nummer 1 in m, ungültiges Datum), der Rest bleibt.', !!rt2.card && !rt2.card.details[TXT].m[1] && !rt2.card.details[TXT].m[2].d && rt2.card.details[TXT].m[2].i === 'Zwei');
  const old = { groesse: 3, karte: { seed: 1, cells: card().cells, marks: [TXT], checks: {}, eigene: {}, details: { [TXT]: { d: D1, i: 'alt' } }, counts: {}, stand: {} } };
  t.check('Import einer alten Sicherung (nur d und i): wie bisher, als Eintrag 1.', (rr => !!rr.card && rr.card.details[TXT].d === D1 && rr.card.details[TXT].i === 'alt' && !rr.card.details[TXT].m)(w.checkImportedCard(w.gameById('e'), old)));

  // ───────── 5) Dialog: Blättern ─────────
  w.localStorage.clear(); w.eval('appState.cards = {}'); w.switchTab('spiele'); H.openGameById('e');
  w.toggleMark('e', TXT);
  w.openDetails(TXT);
  t.check('Textfeld mit Zähler 1: kein Blättern (Zeile ausgeblendet), Datum und Info von Eintrag 1.', !shown('detailPager') && $('detailDate').value === TODAY);
  w.closeModal('detailModal');
  w.setCount('e', TXT, 3);
  w.openDetails(TXT);
  t.check('Zähler 3: das Blättern erscheint, der Dialog öffnet beim letzten Eintrag („Eintrag 3 von 3“, Datum von Nr. 3), Weiter ist gesperrt.',
    shown('detailPager') && $('detailPagerLabel').textContent === 'Eintrag 3 von 3' && $('detailDate').value === TODAY && $('detailInfo').value === '' && !$('detailPagePrev').disabled && $('detailPageNext').disabled);
  t.check('Barrierefreiheit: die Pfeile heißen „Voriger Eintrag“ und „Nächster Eintrag“.', $('detailPagePrev').getAttribute('aria-label') === 'Voriger Eintrag' && $('detailPageNext').getAttribute('aria-label') === 'Nächster Eintrag');
  H.click($('detailPagePrev'));
  t.check('Zurück auf Eintrag 2: leere Felder (kein Datum, keine Info); „Voriger“ und „Nächster“ sind frei.', $('detailPagerLabel').textContent === 'Eintrag 2 von 3' && $('detailDate').value === '' && $('detailInfo').value === '' && !$('detailPagePrev').disabled && !$('detailPageNext').disabled);
  $('detailInfo').value = 'Konzert zwei'; $('detailInfo').dispatchEvent(new w.Event('input', { bubbles: true }));
  $('detailDate').value = D2; $('detailDate').dispatchEvent(new w.Event('change', { bubbles: true }));
  t.check('Eingaben auf Eintrag 2 landen in details[p].m[2] (Info und Datum), Eintrag 1 und 3 bleiben unberührt.', JSON.stringify(card().details[TXT].m[2]) === JSON.stringify({ d: D2, i: 'Konzert zwei' }) && card().details[TXT].d === TODAY && card().details[TXT].m[3].d === TODAY && !card().details[TXT].i);
  H.click($('detailPagePrev'));
  t.check('Eintrag 1: zeigt das Datum von Eintrag 1, die Info von Eintrag 2 erscheint hier nicht; „Voriger“ ist gesperrt.', $('detailPagerLabel').textContent === 'Eintrag 1 von 3' && $('detailDate').value === TODAY && $('detailInfo').value === '' && $('detailPagePrev').disabled);
  $('detailInfo').value = 'Erstes Konzert'; $('detailInfo').dispatchEvent(new w.Event('input', { bubbles: true }));
  w.detailPage(-1);
  t.check('Blättern über den Anfang hinaus tut nichts.', $('detailPagerLabel').textContent === 'Eintrag 1 von 3' && card().details[TXT].i === 'Erstes Konzert');
  H.click($('detailPageNext')); H.click($('detailPageNext'));
  t.check('Zweimal weiter: Eintrag 3 mit seinem Datum; über das Ende hinaus tut nichts.', $('detailPagerLabel').textContent === 'Eintrag 3 von 3' && $('detailDate').value === TODAY && (w.detailPage(1), $('detailPagerLabel').textContent === 'Eintrag 3 von 3'));
  H.click($('detailPagePrev'));
  H.click(d.querySelector('.detail-date-row .prog-quick-btn'));
  t.check('„Heute“ wirkt nur auf den gezeigten Eintrag (2).', card().details[TXT].m[2].d === TODAY && card().details[TXT].d === TODAY && card().details[TXT].m[3].d === TODAY && $('detailDate').value === TODAY);
  H.click(d.querySelectorAll('.detail-date-row .prog-quick-btn')[1]);
  t.check('„Entfernen“ löscht nur das Datum des gezeigten Eintrags (2); seine Info und die anderen Einträge bleiben.', !card().details[TXT].m[2].d && card().details[TXT].m[2].i === 'Konzert zwei' && card().details[TXT].d === TODAY && card().details[TXT].m[3].d === TODAY && $('detailDate').value === '');

  // ───────── 6) Dialog: Zähler ändern ─────────
  w.setCount('e', TXT, 3);
  H.click($('countPlus'));
  t.check('Anzahl ＋ (3 → 4): der Dialog springt auf Eintrag 4 mit dem automatischen Datum.', card().counts[TXT] === 4 && $('detailPagerLabel').textContent === 'Eintrag 4 von 4' && $('detailDate').value === TODAY && card().details[TXT].m[4].d === TODAY);
  H.click($('detailPagePrev')); H.click($('detailPagePrev'));
  H.click($('countPlus'));
  t.check('Anzahl ＋ während Eintrag 2 gezeigt wird: der Dialog springt trotzdem auf den neuen letzten Eintrag (5 von 5).', $('detailPagerLabel').textContent === 'Eintrag 5 von 5' && card().details[TXT].m[5].d === TODAY);
  H.click($('countMinus'));
  t.check('Anzahl − (5 → 4): der Dialog zeigt den letzten Eintrag (4 von 4); Eintrag 5 bleibt gespeichert.', $('detailPagerLabel').textContent === 'Eintrag 4 von 4' && !!card().details[TXT].m[5]);
  H.click($('detailPagePrev')); H.click($('detailPagePrev'));
  H.click($('countMinus'));
  t.check('Anzahl − bei gezeigtem Eintrag 2 (4 → 3): die Anzeige bleibt auf Eintrag 2.', $('detailPagerLabel').textContent === 'Eintrag 2 von 3' && $('detailInfo').value === 'Konzert zwei');
  for (let i = 0; i < 3; i++) H.click($('countMinus'));
  t.check('Anzahl bis 0: das Feld ist nicht mehr markiert, das Blättern verschwindet; die Einträge bleiben im Speicher.', !card().marks.includes(TXT) && !shown('detailPager') && !!card().details[TXT].m[2]);
  H.click($('countPlus'));
  t.check('Wieder ＋ auf 1: markiert, nur Eintrag 1; Eintrag 2 ist erst bei Zähler 2 wieder sichtbar.', card().marks.includes(TXT) && !shown('detailPager'));
  H.click($('countPlus'));
  t.check('Zähler 2: Eintrag 2 von 2 mit der alten Info „Konzert zwei“ (er war nur verborgen).', $('detailPagerLabel').textContent === 'Eintrag 2 von 2' && $('detailInfo').value === 'Konzert zwei');
  w.closeModal('detailModal');

  // Zähler aus: Schalter, kein Blättern
  w.eval('appState.settings.zaehler = false');
  w.openDetails(TXT);
  t.check('Zähler aus: kein Blättern (nur Eintrag 1), der Schalter „Geschafft“ steht da; Datum und Info sind die von Eintrag 1.', !shown('detailPager') && shown('detailMarkRow') && $('detailInfo').value === 'Erstes Konzert');
  w.closeModal('detailModal');
  w.eval('appState.settings.zaehler = true');

  // ───────── 7) Dialog: Zählfeld ─────────
  w.openDetails(TAGE);
  t.check('Zählfeld ohne Zählerstand: kein Blättern, Eintrag 1 ist bearbeitbar.', !shown('detailPager') && $('detailZahlInput').value === '0');
  $('detailInfo').value = 'Tag null'; $('detailInfo').dispatchEvent(new w.Event('input', { bubbles: true }));
  t.check('Info bei Zählerstand 0 landet in Eintrag 1.', card().details[TAGE].i === 'Tag null');
  H.click($('detailZahlPlus'));
  t.check('＋ (0 → 1): noch Eintrag 1 von 1 (kein Blättern), das Datum wurde ergänzt.', !shown('detailPager') && $('detailDate').value === TODAY && $('detailInfo').value === 'Tag null');
  H.click($('detailZahlPlus')); H.click($('detailZahlPlus'));
  t.check('Zählerstand 3: Blättern „Eintrag 3 von 3“ mit leerer Info und automatischem Datum.', $('detailPagerLabel').textContent === 'Eintrag 3 von 3' && $('detailInfo').value === '' && $('detailDate').value === TODAY);
  $('detailInfo').value = 'Dritter Tag'; $('detailInfo').dispatchEvent(new w.Event('input', { bubbles: true }));
  const typeZ = v => { $('detailZahlInput').value = v; $('detailZahlInput').dispatchEvent(new w.Event('input', { bubbles: true })); };
  typeZ('12');
  t.check('Zahl 12 eintippen: Sprung auf Eintrag 12 von 12 mit automatischem Datum; die Eingabe bleibt stehen; Nr. 4 bis 11 sind leer.', $('detailPagerLabel').textContent === 'Eintrag 12 von 12' && $('detailDate').value === TODAY && $('detailZahlInput').value === '12' && !card().details[TAGE].m[5]);
  $('detailInfo').value = 'Zwölfter Tag'; $('detailInfo').dispatchEvent(new w.Event('input', { bubbles: true }));
  typeZ('2');
  t.check('Zahl 2: nur zwei Einträge sichtbar; die Anzeige springt an das Ende (Eintrag 2 von 2); Nr. 3 und 12 bleiben gespeichert.', $('detailPagerLabel').textContent === 'Eintrag 2 von 2' && card().details[TAGE].m[3].i === 'Dritter Tag' && card().details[TAGE].m[12].i === 'Zwölfter Tag');
  typeZ('12');
  t.check('Wieder 12: Eintrag 12 zeigt „Zwölfter Tag“, sein Datum bleibt das ursprüngliche.', $('detailPagerLabel').textContent === 'Eintrag 12 von 12' && $('detailInfo').value === 'Zwölfter Tag' && $('detailDate').value === TODAY);
  H.click($('detailPagePrev'));
  H.click($('detailPagePrev')); H.click($('detailPagePrev')); H.click($('detailPagePrev')); H.click($('detailPagePrev')); H.click($('detailPagePrev')); H.click($('detailPagePrev')); H.click($('detailPagePrev')); H.click($('detailPagePrev'));
  t.check('Mehrfach zurück bis Eintrag 3: zeigt „Dritter Tag“.', $('detailPagerLabel').textContent === 'Eintrag 3 von 12' && $('detailInfo').value === 'Dritter Tag');
  w.closeModal('detailModal');

  // ───────── 8) Karte und Lupe ─────────
  w.eval("appState.settings.lupe = 'immer'"); w.renderBoard();
  H.click(H.cell(TAGE)); w.closeModal('zahlModal');
  const lupe = () => $('lupe').textContent;
  t.check('Lupe: bei mehreren Zählnummern „Eintrag n von N“ (letzter Eintrag mit Inhalt, hier 12), Datum und Info dieses Eintrags.', /Eintrag 12 von 12/.test(lupe()) && /Zwölfter Tag/.test(lupe()) && /Datum: /.test(lupe()) && !/Dritter Tag/.test(lupe()));
  t.check('Karte: der Hinweispunkt (info) ist da, weil ein sichtbarer Eintrag eine Info hat.', H.cell(TAGE).classList.contains('info'));
  w.setZahl('e', TAGE, 2);
  w.renderBoard(); H.click(H.cell(TAGE)); w.closeModal('zahlModal');
  t.check('Zählerstand 2: Lupe nennt den letzten sichtbaren Eintrag (Datum von Nr. 2, „Eintrag 2 von 2“); keine Info der verborgenen Nummern.', /Eintrag 2 von 2/.test(lupe()) && !/Zwölfter Tag|Dritter Tag/.test(lupe()));
  t.check('Karte: Eintrag 1 hat noch die Info „Tag null“, deshalb bleibt der Hinweispunkt trotz verborgener Nummern.', H.cell(TAGE).classList.contains('info') === true);
  set(TAGE, { i: '' });
  w.renderBoard();
  t.check('Karte: Info in Eintrag 1 entfernt, verborgene Einträge zählen nicht: kein Hinweispunkt.', !H.cell(TAGE).classList.contains('info'));
  H.click(H.cell(TXT)); w.closeModal('comboModal');
  t.check('Lupe bei einem Textfeld mit Zähler 2: „Eintrag 2 von 2“ mit der Info „Konzert zwei“.', /Eintrag 2 von 2/.test(lupe()) && /Konzert zwei/.test(lupe()));
  w.setCount('e', TXT, 1);
  w.renderBoard(); w.openDetails(TXT); w.closeModal('detailModal');
  t.check('Lupe bei einem Textfeld mit nur einer Zählnummer: wie bisher, ohne „Eintrag n von N“.', !/Eintrag \d+ von/.test(lupe()) && /Erstes Konzert/.test(lupe()));

  t.check('Während des gesamten Ablaufs gab es keine JS-Fehler.', A.errors.length === 0 && A2.errors.length === 0, [...A.errors, ...A2.errors]);
  t.finish();
})();
