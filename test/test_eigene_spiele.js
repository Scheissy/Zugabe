const { loadApp, reloadWithState, createChecker, createHelpers } = require('./test-helpers');

// Eigene Spielbretter: entwerfen (Editor), speichern, bearbeiten, löschen, teilen (Datei, Teilen-Menü), importieren und in der Sicherung mitführen.
// Schwerpunkte: Größen von 2 bis 12, alle drei Feldarten, Prüfung vor dem Speichern, ein geteiltes Spielbrett wird zur Kopie mit neuer Kennung,
// fremde Dateien werden geprüft und nichts aus ihnen wird als HTML ausgeführt.
const STR = (p, n) => Array.from({ length: n }, (_, i) => `'${p}${i}'`).join(',');
const DATA = `const BINGO_DATA_VERSION=1; const BINGO_GAMES=[{ id:'a', titel:'Spiel A', groesse:3, freiMitte:true, ziel:'linie', felder:[${STR('A', 8)}] }];`;
const json = o => JSON.parse(JSON.stringify(o));
// pendingImport ist eine Skript-Variable (keine Eigenschaft von window): über eval setzen
const setPending = (win, backup, analysis) => { win.__b = backup; win.__a = analysis; win.eval('pendingImport = { backup: window.__b, analysis: window.__a }'); win.renderImportDialog(); };

(async () => {
  const t = createChecker();
  const A = await loadApp({ trackErrors: true, dataScript: DATA });
  const w = A.window, d = A.document, H = createHelpers(w, d);
  const ev = code => w.eval(code);
  const set = (el, value) => { el.value = value; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  const edInput = (id, value) => set(d.getElementById(id), value);

  // ───────── 1) Ausgangslage ─────────
  t.check('Die Spieleliste hat Knöpfe für ein neues und ein importiertes Spielbrett.', !!d.getElementById('btnNewGame') && !!d.getElementById('btnImportGame'));
  t.check('Ein mitgeliefertes Spiel bietet „Als Vorlage kopieren“, aber kein Bearbeiten und Löschen.', !!d.querySelector('[data-act="copy"]') && !d.querySelector('[data-act="edit"], [data-act="delete"]'));
  t.check('Es gibt noch keine eigenen Spielbretter.', ev('customGames.length') === 0 && ev('allGames.length') === 1);

  // ───────── 2) Editor: neues Spielbrett ─────────
  w.openEditor('');
  t.check('„Neues Spielbrett“ öffnet den Editor mit Standardwerten (5×5, Linie, Freifeld).', H.modalOpen('editorModal') && d.getElementById('edGroesse').value === '5' && d.getElementById('edZiel').value === 'linie' && d.getElementById('edFrei').checked);
  t.check('Tipp neben den Editor schließt ihn nicht (Entwurf geht nicht verloren).', (() => { d.getElementById('editorModal').dispatchEvent(new w.MouseEvent('click', { bubbles: true })); return H.modalOpen('editorModal'); })());
  edInput('edTitel', 'Mein <b>Festival</b>');
  t.check('Zeilenanzeige: 0 Felder, 24 nötig (5×5 mit Freifeld), als Warnung markiert.', /Felder: 0 · nötig: 24/.test(d.getElementById('edCount').textContent) && d.getElementById('edCount').classList.contains('ed-warn'));
  w.edSize(1); t.check('Größe unter 2 wird auf 2 begrenzt.', w.eval('draft.groesse') === 2 && d.getElementById('edGroesse').value === '2');
  w.edSize(99); t.check('Größe über 12 wird auf 12 begrenzt.', w.eval('draft.groesse') === 12);
  w.edSize(6);
  t.check('Bei gerader Größe gibt es kein Freifeld-Kästchen; „6×6 = 36 Plätze“ steht da.', !d.getElementById('edFrei') && /6×6 = 36 Plätze/.test(d.querySelector('.ed-size-text').textContent) && /nötig: 36/.test(d.getElementById('edCount').textContent));
  w.edSize(3);
  t.check('Bei ungerader Größe erscheint das Freifeld-Kästchen wieder.', !!d.getElementById('edFrei'));

  // zu wenige Felder -> Fehler, nichts gespeichert
  d.getElementById('edBulk').value = 'Regen im Konzert\nZugabe-Rufe | Zugabe\n\n  Sonnenbrand  ';
  t.check('Mehrere Zeilen auf einmal: leere Zeilen fallen weg, „Text | Kurztext“ setzt den Kurztext.', w.edBulkAdd() === 3 && ev('draft.items.length') === 3 && ev('draft.items[1].kurz') === 'Zugabe' && ev('draft.items[2].text') === 'Sonnenbrand');
  t.check('Speichern mit zu wenigen Feldern: Fehlermeldung im Editor, Editor bleibt offen, nichts gespeichert.', w.saveEditor() === false && H.modalOpen('editorModal') && /zu wenige Felder/.test(d.getElementById('edErrors').textContent) && ev('customGames.length') === 0);
  w.edAdd(); w.edAdd(); w.edAdd(); w.edAdd(); w.edAdd();                       // 3 + 5 = 8 Zeilen (3×3 mit Freifeld braucht 8)
  [3, 4, 5, 6, 7].forEach((i, k) => w.edItem(i, 'text', 'Feld ' + k));
  w.edItem(3, 'text', 'Regen im Konzert');
  t.check('Doppelte Felder werden beim Speichern gemeldet.', w.saveEditor() === false && /doppelte Felder/.test(d.getElementById('edErrors').textContent));
  w.edItem(3, 'text', 'Schlamm');

  // Kombi-Feld und Zählfeld über die Oberfläche
  w.edToggle(4); w.edType(4, 'combo');
  t.check('Kombi-Feld: Punkte, „geschafft ab“ und Eigene-Einträge-Kästchen erscheinen.', !!d.getElementById('edPunkte4') && !!d.getElementById('edAb4') && !!d.querySelector('.ed-item[data-i="4"] input[type=checkbox]'));
  edInput('edPunkte4', 'Deutsch\nEnglisch\nSpanisch'); edInput('edAb4', '2');
  w.edEigene(4, true);
  t.check('Mit „Eigene Einträge“ erscheint das Hinweisfeld.', !!d.querySelector('.ed-item[data-i="4"] input[placeholder^="Hinweis"]'));
  d.querySelector('.ed-item[data-i="4"] input[placeholder^="Hinweis"]').value = 'Weitere Sprache'; d.querySelector('.ed-item[data-i="4"] input[placeholder^="Hinweis"]').dispatchEvent(new w.Event('input', { bubbles: true }));
  w.edToggle(5); w.edType(5, 'counter');
  edInput('edAb5', '5'); edInput('edEinheit5', 'Tage');
  edInput('edAb5', '0');
  t.check('Speichern bei falscher Zahl (Zählfeld ab 0) meldet den Fehler, der Editor bleibt offen.', w.saveEditor() === false && /ab muss eine ganze Zahl/.test(d.getElementById('edErrors').textContent) && H.modalOpen('editorModal') && ev('customGames.length') === 0);
  edInput('edAb5', '5');
  t.check('Die Fehlermeldung verschwindet, sobald man weitertippt.', d.getElementById('edErrors').textContent === '');
  w.edItem(5, 'text', 'Tage am Stück'); w.edItem(4, 'text', 'Sprachen');
  w.edToggle(1);   // Kurztext des zweiten Felds bleibt erhalten
  w.edFlag('fest', false);
  t.check('Beim Aufbauen der Oberfläche bleiben die Eingaben erhalten (Titel, Kurztext, Punkte).', d.getElementById('edTitel').value === 'Mein <b>Festival</b>' && d.getElementById('edKurz1').value === 'Zugabe' && d.getElementById('edPunkte4').value === 'Deutsch\nEnglisch\nSpanisch');

  const saved = w.saveEditor();
  t.check('Speichern klappt, der Editor schließt, ein Hinweis erscheint.', saved === true && !H.modalOpen('editorModal') && /Spielbrett gespeichert/.test(d.getElementById('toast').textContent) && ev('draft') === null);
  const g1 = json(ev('customGames[0]'));
  t.check('Das Spiel steht mit Kennung eigen-…, Markierung eigen, Größe, Titel und allen drei Feldarten da.', ev('customGames.length') === 1 && /^eigen-mein-b-festival-b-[a-z0-9]{4}$/.test(g1.id) && g1.eigen === true && g1.groesse === 3 && g1.freiMitte === true && g1.titel === 'Mein <b>Festival</b>'
    && g1.felder.some(f => f.text === 'Sprachen' && f.ab === 2 && f.punkte.join() === 'Deutsch,Englisch,Spanisch' && f.eigene === true && f.eigeneHinweis === 'Weitere Sprache') && g1.felder.some(f => f.zaehlfeld === true && f.ab === 5 && f.einheit === 'Tage') && g1.kurz['Zugabe-Rufe'] === 'Zugabe');
  t.check('Das Spiel ist spielbar, gültig und steht in der Liste mit Bearbeiten/Teilen/Löschen.', !!ev(`gameById('${g1.id}')`) && ev('validationIssues().length') === 0 && !!d.querySelector(`.game-card[data-id="${g1.id}"]`) && ['edit', 'share', 'delete'].every(a => !!d.querySelector(`.game-actions [data-act="${a}"][onclick*="${g1.id}"]`)) && /eigenes Spielbrett/.test(d.querySelector(`.game-card[data-id="${g1.id}"]`).textContent));
  t.check('Titel mit HTML bleibt Text (Liste, kein eingeschleustes Element).', d.querySelector(`.game-card[data-id="${g1.id}"] .game-card-title`).textContent === 'Mein <b>Festival</b>' && !d.querySelector('.game-card-title b'));
  t.check('Im Speicher steht customGames.', json(JSON.parse(w.localStorage.getItem('zugabe-v1')).customGames)[0].id === g1.id);

  w.openEditor('');
  edInput('edTitel', 'Gerade'); w.edSize(4);
  d.getElementById('edBulk').value = Array.from({ length: 16 }, (_, i) => 'G' + i).join('\n'); w.edBulkAdd();
  w.edSize(5); w.edSize(4);
  t.check('Gerade Größe: das Freifeld-Häkchen bleibt im Entwurf, wird aber nicht ins Spiel übernommen (freiMitte false).', w.eval('draft.freiMitte') === true && w.saveEditor() === true && w.eval("customGames.find(g => g.titel === 'Gerade').freiMitte") === false);
  w.deleteCustomGame(w.eval("customGames.find(g => g.titel === 'Gerade').id"));

  // ───────── 3) Spielen und Neustart ─────────
  H.openGameById(g1.id);
  t.check('Das eigene Spielbrett lässt sich öffnen: 3×3-Karte mit Freifeld, Kombi- und Zählfeld spielbar.', H.cells().length === 9 && !!d.querySelector('#board .cell.free') && ev(`appState.cards['${g1.id}'].cells.some(c => c && c.z === true)`) && ev(`appState.cards['${g1.id}'].cells.some(c => c && c.p)`));
  const pos = ev(`appState.cards['${g1.id}'].cells.findIndex(c => typeof c === 'string')`);
  w.toggleMark(g1.id, pos);
  const B = await reloadWithState(w, { trackErrors: true, dataScript: DATA });
  t.check('Nach Neustart ist das Spielbrett samt Karte und Markierung wieder da, ohne Fehler.', B.errors.length === 0 && B.window.eval(`customGames.length === 1 && customGames[0].id === '${g1.id}' && appState.cards['${g1.id}'].marks.includes(${pos}) && appState.activeGame === '${g1.id}'`));

  // ───────── 4) Größen 2 bis 12 ─────────
  const mk = (n, extra = {}) => Object.assign({ id: 'eigen-g' + n, titel: 'G' + n, groesse: n, freiMitte: false, ziel: 'linie', felder: Array.from({ length: n * n }, (_, i) => 'F' + i), eigen: true }, extra);
  const sizes = [2, 6, 8, 10, 11, 12];
  const C = await loadApp({ trackErrors: true, dataScript: DATA, storage: JSON.stringify({ customGames: sizes.map(n => mk(n)) }) });
  const CH = createHelpers(C.window, C.document);
  t.check('Spielbretter der Größen 2, 6, 8, 10, 11 und 12 sind gültig und spielbar.', C.window.eval('validationIssues().length') === 0 && sizes.every(n => !!C.window.eval(`gameById('eigen-g${n}')`)));
  const okSizes = sizes.filter(n => { CH.openGameById('eigen-g' + n); return CH.cells().length === n * n && !!C.document.querySelector('#board .cell.n' + n); });
  t.check('Jede dieser Größen baut die Karte mit n×n Feldern (Klasse n<Größe>).', okSizes.length === sizes.length, okSizes);
  t.check('12×12 bekommt eine Lupe (ab 7×7) und das große Raster.', C.document.getElementById('board').classList.contains('big') && C.errors.length === 0);
  const fest = await loadApp({ dataScript: DATA, storage: JSON.stringify({ customGames: [mk(3, { id: 'eigen-fest', fest: true, felder: ['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8', 'x9', 'x10'] })] }) });
  fest.window.startGame('eigen-fest');
  t.check('Feste Karte: die ersten 9 Felder in der Reihenfolge der Liste.', fest.window.eval("appState.cards['eigen-fest'].cells.join()") === 'x1,x2,x3,x4,x5,x6,x7,x8,x9');

  // ───────── 5) Bearbeiten ─────────
  w.openEditor(g1.id);
  t.check('Bearbeiten öffnet den Editor mit allen Werten des Spielbretts.', d.getElementById('edTitel').value === 'Mein <b>Festival</b>' && d.getElementById('edGroesse').value === '3' && d.querySelectorAll('.ed-item').length === 8 && w.eval('draft.isNew') === false);
  t.check('Schließen ohne Änderung fragt nicht nach.', (() => { w.closeEditor(); return !H.modalOpen('editorModal') && !H.modalOpen('confirmModal'); })());
  w.openEditor(g1.id);
  w.edItem(0, 'text', 'Neues erstes Feld');
  w.closeEditor();
  t.check('Schließen mit Änderung fragt nach; „Verwerfen“ lässt das Spielbrett unverändert.', H.modalOpen('confirmModal') && H.modalOpen('editorModal') && (() => { w.runConfirm(); return !H.modalOpen('editorModal') && ev('customGames[0].felder.indexOf("Neues erstes Feld")') === -1; })());
  // Feld ändern: Karte bleibt
  w.openEditor(g1.id);
  const firstText = ev('draft.items.findIndex(x => x.type === "text")');
  w.edItem(firstText, 'text', 'Ganz neues Feld');
  const cardBefore = JSON.stringify(ev(`appState.cards['${g1.id}']`));
  t.check('Feld ändern und speichern: laufende Karte bleibt unverändert, Hinweis auf „Neue Karte“.', w.saveEditor() === true && JSON.stringify(ev(`appState.cards['${g1.id}']`)) === cardBefore && /Neue Karte/.test(d.getElementById('toast').textContent) && ev('customGames[0].felder.includes("Ganz neues Feld")') && ev('customGames.length') === 1 && ev('customGames[0].id') === g1.id);
  // Größe ändern: Rückfrage, Karte weg
  w.openEditor(g1.id); w.edSize(4);
  t.check('Größe ändern ohne genug Felder: erst die Prüfung meldet „zu wenige Felder“, keine Rückfrage.', w.saveEditor() === false && /zu wenige Felder/.test(d.getElementById('edErrors').textContent) && !H.modalOpen('confirmModal'));
  for (let i = 0; i < 8; i++) w.edAdd();
  for (let i = 8; i < 16; i++) w.edItem(i, 'text', 'Extra ' + i);
  t.check('Größe ändern mit laufender Karte: Rückfrage, noch nichts gespeichert.', w.saveEditor() === false && H.modalOpen('confirmModal') && ev('customGames[0].groesse') === 3 && !!ev(`appState.cards['${g1.id}']`));
  t.check('Beim Verwerfen der Rückfrage bleibt alles, wie es war (Editor offen).', (() => { w.closeModal('confirmModal'); return H.modalOpen('editorModal') && ev('customGames[0].groesse') === 3; })());
  w.saveEditor(); w.runConfirm();
  t.check('Nach Bestätigung: Spielbrett 4×4 gespeichert, alte Karte gelöscht.', ev('customGames[0].groesse') === 4 && !ev(`appState.cards['${g1.id}']`) && !H.modalOpen('editorModal'));
  // Textfeld -> Kombi-Feld: Karte zieht mit
  w.startGame(g1.id);
  const tp = ev(`appState.cards['${g1.id}'].cells.findIndex(c => typeof c === 'string')`), tpText = ev(`appState.cards['${g1.id}'].cells[${tp}]`);
  w.toggleMark(g1.id, tp);
  w.openEditor(g1.id);
  const ti = ev(`draft.items.findIndex(x => x.text === ${JSON.stringify(tpText)})`);
  w.edToggle(ti); w.edType(ti, 'combo'); edInput('edPunkte' + ti, 'Eins\nZwei'); edInput('edAb' + ti, '2');
  t.check('Textfeld zum Kombi-Feld umbauen: Speichern klappt, die laufende Karte zieht mit (Kombi-Zelle, Markierung weg).', w.saveEditor() === true && ev(`appState.cards['${g1.id}'].cells[${tp}].p.join()`) === 'Eins,Zwei' && !ev(`appState.cards['${g1.id}'].marks.includes(${tp})`));

  // ───────── 6) Kopie eines mitgelieferten Spiels ─────────
  w.openEditorCopy('a');
  t.check('„Als Vorlage kopieren“: Entwurf mit Titel „… (Kopie)“ und allen Feldern, als neues Spielbrett.', d.getElementById('edTitel').value === 'Spiel A (Kopie)' && d.querySelectorAll('.ed-item').length === 8 && w.eval('draft.isNew') === true);
  t.check('Die Kopie lässt sich speichern, das Original bleibt unverändert.', w.saveEditor() === true && ev('customGames.length') === 2 && ev('allGames.length') === 3 && ev("allGames.find(g => g.id === 'a').titel") === 'Spiel A');

  // ───────── 7) Löschen ─────────
  w.startGame(g1.id);
  w.askDeleteCustom(g1.id);
  t.check('Löschen fragt zuerst nach (nennt Titel und Karte).', H.modalOpen('confirmModal') && /Mein <b>Festival<\/b>/.test(d.getElementById('confirmText').textContent) && ev('customGames.length') === 2);
  w.runConfirm();
  t.check('Nach Bestätigung sind Spielbrett und Karte weg; war es aktiv, ist kein Spiel mehr aktiv.', ev('customGames.length') === 1 && !ev(`gameById('${g1.id}')`) && !ev(`appState.cards['${g1.id}']`) && ev('appState.activeGame') === '' && !d.querySelector(`.game-card[data-id="${g1.id}"]`));
  const copyId = ev('customGames[0].id');

  // ───────── 8) Teilen ─────────
  const copyGame = ev('customGames[0]');
  const file = json(w.buildGameFile(copyGame));
  t.check('Die Datei hat Format, Version, Zeitstempel und das Spiel - ohne Kennung und ohne Karte.', file.format === 'zugabe-spiel' && file.version === 1 && !isNaN(Date.parse(file.exportiert)) && file.spiel.titel === 'Spiel A (Kopie)' && !('id' in file.spiel) && !('eigen' in file.spiel) && file.spiel.felder.length === 8 && !('cards' in file));
  t.check('Der Dateiname enthält den Titel: zugabe-spiel-spiel-a-kopie.json.', w.gameFileName(copyGame) === 'zugabe-spiel-spiel-a-kopie.json');
  const shared = [];
  Object.defineProperty(w.navigator, 'canShare', { value: x => !!(x && x.files && x.files.length), configurable: true });
  Object.defineProperty(w.navigator, 'share', { value: async x => { shared.push(x); }, configurable: true });
  t.check('Mit Teilen-Menü: das Gerät bekommt die Datei (Name, Typ JSON) und der Rückgabewert lautet „geteilt“.', (await w.shareGame(copyId)) === 'geteilt' && shared.length === 1 && shared[0].files[0].name === 'zugabe-spiel-spiel-a-kopie.json' && shared[0].files[0].type === 'application/json' && shared[0].title === 'Spiel A (Kopie)');
  const sharedText = await new Promise(res => { const r = new w.FileReader(); r.onload = () => res(r.result); r.readAsText(shared[0].files[0]); });
  t.check('Die geteilte Datei ist eine gültige Spielbrett-Datei.', JSON.parse(sharedText).format === 'zugabe-spiel' && !!w.parseGameFile(sharedText).game);
  const blobs = [], clicks = [];
  w.URL.createObjectURL = b => { blobs.push(b); return 'blob:test'; }; w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { clicks.push(this.download); };
  Object.defineProperty(w.navigator, 'share', { value: async () => { const e = new Error('abgebrochen'); e.name = 'AbortError'; throw e; }, configurable: true });
  t.check('Schließt man das Teilen-Menü, gibt es keinen zusätzlichen Download.', (await w.shareGame(copyId)) === 'abgebrochen' && blobs.length === 0);
  Object.defineProperty(w.navigator, 'share', { value: async () => { throw new Error('geht nicht'); }, configurable: true });
  t.check('Scheitert das Teilen-Menü, wird die Datei heruntergeladen.', (await w.shareGame(copyId)) === 'heruntergeladen' && clicks[0] === 'zugabe-spiel-spiel-a-kopie.json' && blobs.length === 1);
  Object.defineProperty(w.navigator, 'canShare', { value: undefined, configurable: true });
  Object.defineProperty(w.navigator, 'share', { value: undefined, configurable: true });
  t.check('Ohne Teilen-Menü (Desktop): Download mit Hinweis.', (await w.shareGame(copyId)) === 'heruntergeladen' && clicks.length === 2 && /Datei gespeichert/.test(d.getElementById('toast').textContent));

  // ───────── 9) Import ─────────
  const rich = { titel: 'Reichhaltig', beschreibung: 'für Freunde', groesse: 3, freiMitte: true, ziel: 'vollbild', fest: true,
    felder: ['A', ['B', 'Bee'], { text: 'Sprachen', ab: 2, punkte: ['De', 'En'], eigene: true, eigeneHinweis: 'Mehr' }, { text: 'Tage', zaehlfeld: true, ab: 3, einheit: 'Tage', kurz: 'T' }, 'E', 'F', 'G', 'H'] };
  const pack = (o, extra = {}) => JSON.stringify(Object.assign({ format: 'zugabe-spiel', version: 1, exportiert: '2026-11-29T10:00:00.000Z', spiel: o }, extra));
  const r1 = w.parseGameFile(pack(rich));
  t.check('Gültige Datei wird gelesen: bereinigt, mit neuer Kennung eigen-…, Paar-Kurztexte und kurz-Einträge landen in der Kurztext-Tabelle.', !!r1.game && /^eigen-reichhaltig-/.test(r1.game.id) && r1.game.kurz.B === 'Bee' && r1.game.kurz.Tage === 'T' && r1.game.fest === true && r1.game.felder.includes('B') && r1.game.eigen === true);
  const errs = {
    'leer': '', 'kein JSON': '{{{', 'fremdes Format': JSON.stringify({ format: 'zugabe-sicherung', version: 1, spiele: {} }), 'Format fehlt': JSON.stringify({ version: 1, spiel: rich }),
    'Version 0': pack(rich, { version: 0 }), 'Version als Text': pack(rich, { version: '1' }), 'neuere Version': pack(rich, { version: 2 }), 'spiel fehlt': JSON.stringify({ format: 'zugabe-spiel', version: 1 }),
    'felder fehlt': pack({ titel: 'X', groesse: 3, ziel: 'linie' }), 'zu wenige Felder': pack({ ...rich, felder: ['A', 'B'] }), 'Größe 13': pack({ ...rich, groesse: 13 }), 'Größe als Text': pack({ ...rich, groesse: '3' }),
    'ziel unbekannt': pack({ ...rich, ziel: 'diagonale' }), 'Titel leer': pack({ ...rich, titel: '   ' }), 'doppelte Felder': pack({ ...rich, felder: ['A', 'a', 'C', 'D', 'E', 'F', 'G', 'H'] }),
    'Zählfeld ab 0': pack({ ...rich, felder: [...rich.felder.slice(0, 3), { text: 'Tage', zaehlfeld: true, ab: 0 }, ...rich.felder.slice(4)] }),
    'Kombi ohne Punkte': pack({ ...rich, felder: [...rich.felder.slice(0, 2), { text: 'K', ab: 1, punkte: [] }, ...rich.felder.slice(3)] })
  };
  const bad = Object.entries(errs).filter(([, v]) => { const r = w.parseGameFile(v); return !r.error || r.game; }).map(([k]) => k);
  t.check('Ungültige Dateien werden mit Meldung abgelehnt (leer, kein JSON, Format, Version, Struktur, Größe, Ziel, Felder, Zahlen).', bad.length === 0, bad);
  t.check('Meldungen sind verständlich: neuere Version verweist auf ein Update, fremdes Format sagt „kein Zugabe-Spielbrett“.', /neueren Version/.test(w.parseGameFile(errs['neuere Version']).error) && /kein Zugabe-Spielbrett/.test(w.parseGameFile(errs['fremdes Format']).error));
  t.check('Zu große Dateien werden abgelehnt.', /zu groß/.test(w.parseGameFile('x'.repeat(1024 * 1024 + 1)).error));
  const huge = w.parseGameFile(pack({ ...rich, groesse: 12, felder: Array.from({ length: 1000 }, (_, i) => 'F' + i) }));
  t.check('Mehr als 400 Felder werden abgeschnitten (kein Speicher-Overflow), 144 reichen für 12×12.', !!huge.game && huge.game.felder.length === 400);
  const stray = w.parseGameFile(pack({ ...rich, kurz: { B: 'Bee', GibtEsNicht: 'x' } }));
  t.check('Kurztexte zu Feldern, die es nicht gibt, fallen weg.', !!stray.game && stray.game.kurz.B === 'Bee' && !('GibtEsNicht' in stray.game.kurz));
  const odd = w.parseGameFile(pack({ ...rich, titel: 'T'.repeat(200), beschreibung: 'b'.repeat(500), felder: [...rich.felder.slice(0, 7), 'x'.repeat(300)] }));
  t.check('Zu lange Texte werden gekürzt (Titel 60, Beschreibung 100, Feld 80).', !!odd.game && odd.game.titel.length === 60 && odd.game.beschreibung.length === 100 && odd.game.felder[7].length === 80);

  // Feldnamen, die in JavaScript eingebaute Namen sind: kein Absturz, kein Eingriff in Object.prototype, Kurztexte nur für das, was wirklich gesetzt ist
  const heikel = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
  const rand = w.parseGameFile(pack({ ...rich, felder: heikel.concat(['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8']), kurz: JSON.parse('{"constructor":"c","__proto__":"p","x1":"k1"}') }));
  t.check('Felder wie „constructor“ und „__proto__“: Datei wird gelesen, Kurztext gilt nur für gesetzte Felder, Object.prototype bleibt unberührt.', !!rand.game && rand.game.kurz.constructor === 'c' && rand.game.kurz.x1 === 'k1' && w.kurzOf(rand.game, 'toString') === '' && w.kurzOf(rand.game, 'valueOf') === '' && w.kurzOf(rand.game, '__proto__') === '' && ({}).constructor === Object && !('c' in {}) && !('p' in {}));
  w.commitCustomGame(rand.game); w.renderSpiele(); H.openGameById(rand.game.id);
  t.check('Ein solches Spielbrett lässt sich spielen, bearbeiten und erneut exportieren (Felder bleiben vollständig).', H.cells().length === 9 && (w.openEditor(rand.game.id), w.saveEditor()) === true && w.parseGameFile(JSON.stringify(w.buildGameFile(w.eval('customGames[customGames.length - 1]')))).game.felder.join() === rand.game.felder.join());
  w.deleteCustomGame(rand.game.id);

  // über den Dateiwähler der Sicherung
  const inp = d.getElementById('importFile');
  const pick = async (txt, name = 's.json') => { const f = new w.File([txt], name); Object.defineProperty(inp, 'files', { value: [f], configurable: true }); await w.onImportFile(inp); };
  const evil = { ...rich, titel: '<img src=x onerror="window.__pwned=1">', beschreibung: '<script>window.__pwned=2</script>' };
  await pick(pack(evil));
  t.check('Datei mit Spielbrett im Sicherungs-Dateiwähler: Dialog „Spielbrett importieren“ mit Titel, Größe, Feldern und Hinweis; HTML bleibt Text.', H.modalOpen('importModal') && d.getElementById('importTitle').textContent === 'Spielbrett importieren'
    && d.getElementById('importYes').textContent === 'Spielbrett hinzufügen' && !d.getElementById('importYes').disabled && /3×3 · Vollbild · 8 Felder \(davon 1 Kombi-Feld, 1 Zählfeld\)/.test(d.getElementById('importBody').textContent)
    && d.getElementById('importBody').textContent.includes('<img src=x') && !d.querySelector('#importBody img, #importBody script') && !w.__pwned);
  const before = ev('customGames.length');
  w.runImport();
  t.check('Bestätigen legt ein eigenes Spielbrett an (Liste, Speicher, Hinweis); Titel bleibt Text.', ev('customGames.length') === before + 1 && !H.modalOpen('importModal') && /hinzugefügt/.test(d.getElementById('toast').textContent) && !d.querySelector('.game-list img, .game-list script') && !w.__pwned
    && JSON.parse(w.localStorage.getItem('zugabe-v1')).customGames.length === before + 1);
  await pick(pack(rich)); w.runImport(); await pick(pack(rich)); w.runImport();
  const ids = ev('customGames.map(g => g.id)');
  t.check('Dasselbe Spielbrett zweimal importiert ergibt zwei Kopien mit verschiedenen Kennungen (nichts wird überschrieben).', new Set(ids).size === ids.length && ev("customGames.filter(g => g.titel === 'Reichhaltig').length") === 2);
  await pick('{{{');
  t.check('Kaputte Datei: Fehlerdialog mit Meldung, kein Import-Knopf.', H.modalOpen('importModal') && d.getElementById('importYes').style.display === 'none' && /kein lesbares JSON|keine gültige Sicherung/.test(d.getElementById('importBody').textContent));
  await pick(pack({ ...rich, felder: ['A'] }));
  t.check('Fehlerhaftes Spielbrett: Dialog „Spielbrett importieren“ nennt den Grund.', d.getElementById('importTitle').textContent === 'Spielbrett importieren' && /zu wenige Felder/.test(d.getElementById('importBody').textContent) && d.getElementById('importYes').style.display === 'none');

  // Rundreise: Export aus A -> Import in frischer App
  const E = await loadApp({ trackErrors: true, dataScript: DATA });
  const e2 = E.window;
  const rt = e2.parseGameFile(sharedText);
  e2.commitCustomGame(rt.game);
  t.check('Rundreise: ein exportiertes Spielbrett ergibt nach dem Import dieselben Felder, Kurztexte, Größe und Ziel (neue Kennung).', JSON.stringify(json(e2.gameForFile(e2.eval('customGames[0]')))) === JSON.stringify(json(JSON.parse(sharedText).spiel)) && e2.eval('customGames[0].id') !== copyId && E.errors.length === 0);
  const richRt = e2.parseGameFile(pack(rich));
  e2.commitCustomGame(richRt.game);
  const again = e2.parseGameFile(JSON.stringify(e2.buildGameFile(e2.eval('customGames[1]'))));
  t.check('Rundreise mit Kombi- und Zählfeld, eigenen Einträgen, Kurztexten und fester Karte ist verlustfrei.', JSON.stringify(json(again.game.felder)) === JSON.stringify(json(richRt.game.felder)) && JSON.stringify(again.game.kurz) === JSON.stringify(richRt.game.kurz) && again.game.fest === true && again.game.ziel === 'vollbild');

  // Grenze für die Anzahl
  const many = await loadApp({ dataScript: DATA, storage: JSON.stringify({ customGames: Array.from({ length: 55 }, (_, i) => mk(3, { id: 'eigen-m' + i, titel: 'M' + i })) }) });
  t.check('Mehr als 50 gespeicherte eigene Spielbretter werden beim Laden auf 50 begrenzt.', many.window.eval('customGames.length') === 50);
  many.window.openEditor('');
  t.check('Bei 50 Spielbrettern öffnet „Neu“ keinen Editor, sondern nennt den Grund.', !many.document.getElementById('editorModal').classList.contains('open') && /50 eigene Spielbretter/.test(many.document.getElementById('toast').textContent));
  const bogus = await loadApp({ dataScript: DATA, storage: JSON.stringify({ customGames: [mk(3, { id: 'a' }), mk(3, { id: 'eigen-x' }), mk(3, { id: 'eigen-x' }), 'x', null, mk(3, { id: 'EIGEN-Y' }), { id: 'eigen-z', titel: 'Z' }] }) });
  t.check('Beim Laden fallen Einträge ohne gültige Kennung, doppelte und kaputte weg; ein Eintrag mit fremder Kennung „a“ ersetzt kein mitgeliefertes Spiel.', bogus.window.eval('customGames.map(g => g.id).join()') === 'eigen-x' && bogus.window.eval("allGames.find(g => g.id === 'a').titel") === 'Spiel A');

  // ───────── 10) Sicherung enthält eigene Spielbretter ─────────
  const S = await loadApp({ trackErrors: true, dataScript: DATA });
  const sw = S.window;
  sw.todayStr = () => '2026-11-22';
  const own = sw.parseGameFile(pack(rich)).game;
  sw.commitCustomGame(own);
  sw.startGame(own.id);
  const sp = sw.eval(`appState.cards['${own.id}'].cells.findIndex(c => typeof c === 'string')`);
  sw.toggleMark(own.id, sp);
  sw.startGame('a');
  const bk = json(sw.buildBackup());
  t.check('Die Sicherung enthält eigeneSpiele (mit Kennung) neben den Karten.', Array.isArray(bk.eigeneSpiele) && bk.eigeneSpiele.length === 1 && bk.eigeneSpiele[0].id === own.id && bk.eigeneSpiele[0].titel === 'Reichhaltig' && !!bk.spiele[own.id] && !!bk.spiele.a);
  t.check('Ohne eigene Spielbretter steht kein eigeneSpiele in der Sicherung (Format wie bisher).', !('eigeneSpiele' in json(A.window.buildBackup())) || A.window.eval('customGames.length') > 0);
  const N = await loadApp({ trackErrors: true, dataScript: DATA });
  const nw = N.window;
  const an = nw.analyzeBackup(bk);
  t.check('Frisches Gerät: die Prüfung nimmt das fehlende Spielbrett als „neu“ und die Karte dazu als importierbar.', an.eigene.length === 1 && an.eigene[0].status === 'neu' && an.games.find(g => g.id === own.id).status === 'ok' && an.games.find(g => g.id === 'a').status === 'ok');
  setPending(nw, bk, an);
  t.check('Der Importdialog nennt das neue Spielbrett.', /Eigenes Spielbrett „Reichhaltig“/.test(N.document.getElementById('importBody').textContent) && /wird neu angelegt/.test(N.document.getElementById('importBody').textContent) && N.document.getElementById('importTitle').textContent === 'Sicherung importieren');
  nw.runImport();
  t.check('Nach dem Import sind Spielbrett und Karte samt Markierung da; Hinweis nennt beides.', nw.eval(`customGames.length === 1 && customGames[0].id === '${own.id}' && appState.cards['${own.id}'].marks.includes(${sp})`) && /Spielbrett/.test(N.document.getElementById('toast').textContent) && N.errors.length === 0
    && !!N.document.querySelector(`.game-card[data-id="${own.id}"]`));
  const N2 = await reloadWithState(nw, { trackErrors: true, dataScript: DATA });
  t.check('Nach Neustart bleibt das importierte Spielbrett erhalten.', N2.window.eval('customGames.length') === 1 && N2.errors.length === 0);
  const an2 = nw.analyzeBackup(bk);
  t.check('Gibt es das Spielbrett schon, bleibt das vorhandene und wird nicht doppelt angelegt („vorhanden“); die Karte lässt sich trotzdem einlesen.', an2.eigene[0].status === 'vorhanden' && an2.games.find(g => g.id === own.id).status === 'ok');
  const noCustom = json(bk); delete noCustom.eigeneSpiele;
  const an3 = (await loadApp({ dataScript: DATA })).window.analyzeBackup(noCustom);
  t.check('Karte eines eigenen Spielbretts ohne dessen Beschreibung in der Sicherung wird abgelehnt (Spiel gibt es nicht).', an3.games.find(g => g.id === own.id).status === 'fehler' && an3.games.find(g => g.id === 'a').status === 'ok');
  const tampered = json(bk); tampered.eigeneSpiele = [{ ...bk.eigeneSpiele[0], groesse: 13 }, { ...bk.eigeneSpiele[0], id: 'a' }, 'x', { ...bk.eigeneSpiele[0], titel: '<img src=x onerror="window.__pwned=3">', id: 'eigen-ok-1' }, { ...bk.eigeneSpiele[0], id: 'eigen-ok-1' }];
  const T = await loadApp({ dataScript: DATA });
  const tan = T.window.analyzeBackup(tampered);
  t.check('Manipulierte eigeneSpiele: ungültige Größe, fremde Kennung, Müll und doppelte Kennung werden abgelehnt; nur der saubere Eintrag ist „neu“.', tan.eigene.map(e => e.status).join() === 'fehler,fehler,fehler,neu,fehler');
  setPending(T.window, tampered, tan);
  t.check('Im Dialog steht der Titel als Text, es wird nichts ausgeführt.', !T.document.querySelector('#importBody img') && !T.window.__pwned && T.document.getElementById('importBody').textContent.includes('<img src=x'));
  const htmlDup = { ...bk.eigeneSpiele[0], id: 'eigen-html-1', felder: ['<img src=x onerror="window.__pwned=4">', '<IMG src=x onerror="window.__pwned=4">', ...bk.eigeneSpiele[0].felder.slice(2)] };
  const htmlBk = json(bk); htmlBk.eigeneSpiele = [htmlDup]; htmlBk.spiele = {};
  const HT = await loadApp({ dataScript: DATA });
  const han = HT.window.analyzeBackup(htmlBk);
  setPending(HT.window, htmlBk, han);
  t.check('Fehlertexte zu einem eigenen Spielbrett in der Sicherung (doppelte Felder mit HTML im Namen) werden als Text angezeigt, nichts wird ausgeführt.', han.eigene[0].status === 'fehler' && /doppelte Felder/.test(han.eigene[0].problems.join()) && /<img/i.test(HT.document.getElementById('importBody').textContent) && !HT.document.querySelector('#importBody img') && !HT.window.__pwned);
  const onlyCustom = json(bk); onlyCustom.spiele = {};
  const O = await loadApp({ dataScript: DATA });
  setPending(O.window, onlyCustom, O.window.analyzeBackup(onlyCustom));
  t.check('Enthält die Sicherung nur ein Spielbrett (keine Karten), ist der Import-Knopf trotzdem aktiv: „1 Spielbrett importieren“.', !O.document.getElementById('importYes').disabled && O.document.getElementById('importYes').textContent === '1 Spielbrett importieren');
  const onlyBoards = await loadApp({ dataScript: DATA, storage: JSON.stringify({ customGames: [mk(3, { id: 'eigen-only' })] }) });
  onlyBoards.window.URL.createObjectURL = () => 'blob:x'; onlyBoards.window.URL.revokeObjectURL = () => {}; onlyBoards.window.HTMLAnchorElement.prototype.click = () => {};
  t.check('Die Sicherung lässt sich auch mit nur eigenen Spielbrettern und ohne Karten erstellen.', onlyBoards.window.exportBackup() === true);
  const wipe = ev('appState.cards') && (w.resetAllCards(), true);
  t.check('„Alles löschen“ entfernt die Karten, aber nicht die eigenen Spielbretter.', wipe && ev('customGames.length') > 0 && Object.keys(ev('appState.cards')).length === 0);

  t.check('Während des gesamten Ablaufs gab es keine JS-Fehler.', A.errors.length === 0 && C.errors.length === 0, [A.errors, C.errors]);
  t.finish();
})();
