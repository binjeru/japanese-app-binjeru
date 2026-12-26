"use strict";
// Datenschicht: speichert den gesamten Lernstand im localStorage.
// Entspricht dem Datenmodell aus dem PRD (UserVocabulary, SavedWord, Flashcard, ReviewLog, StoryProgress).
// Wortstatus wird aus Lernkartei/Merkliste abgeleitet, damit er nie widersprüchlich ist.

const Store = (() => {
  const KEY = "monogatari-v1";
  const fresh = () => ({
    version: 1,
    userVocab: {},     // vocabId → { known, firstSeenAt, lastSeenAt, encounterCount, checkedAt?, done? }
    saved: [],         // SavedWord: { id, vocabId, sentenceId, savedAt, source: "manual" | "check", fund?: { cat, id } }
    cards: [],         // Flashcard (siehe Scheduler.newCard)
    reviews: [],       // ReviewLog
    progress: {},      // storyId → { position, lastPlayedAt, listenCount, completedCount }
    favorites: {},     // Satz-ID → Zeitpunkt, an dem der Satz als Favorit markiert wurde
    activations: {},   // Datum → Anzahl aktivierter Karten
    extraNew: {},      // Datum → zusätzliche Plätze für neue Karten (Tageslimit übersteuert)
    days: [],         // Tage mit Lernaktivität
    kana: {},          // Kana-Übungsstatistik (Quiz)
    kanaWrite: {},     // Kana schreiben: Zeichen → { c: gewusst, w: noch nicht }
    wordNotes: {},     // vocabId → eigene Merkhilfe (vor allem für Wackelwörter)
    stufen: { words: {} }, // Stufenkartei (js/listen.js): vocabId → { f, dueAt, n, miss, … }
    // Fundstücke (js/fund.js): Kategorien, Sätze mit Wortzerlegung und Fortschritt, Wörterbuch der Sätze.
    // Bilder und Ton liegen nicht hier, sondern als Dateien fundstuecke/<id>.json (und im Browser in IndexedDB).
    fund: { cats: [], items: [], dict: {} },
    // Heisig-Kanji: eigene Kartei. frames: Rahmen → { keyword, story }; unlocked: höchster freigeschalteter Rahmen
    heisig: { frames: {}, cards: [], reviews: [], unlocked: 0, activations: {}, newPerDay: 10 },
    prefs: { furi: true, kanji: true, romaji: false, de: false, speed: "1", mode: "read", topics: [] },
    currentStoryId: null,
  });

  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  const isNew = !db;
  db = Object.assign(fresh(), db || {});
  db.prefs = Object.assign(fresh().prefs, db.prefs);
  db.heisig = Object.assign(fresh().heisig, db.heisig);
  db.stufen = Object.assign(fresh().stufen, db.stufen);
  delete db.listen; // frühere Hörkartei, ersetzt durch die Stufenkartei
  db.fund = Object.assign(fresh().fund, db.fund);
  migrateCards();

  // Karten der früheren Version (Lernphasen) auf die 5 Fächer abbilden
  function migrateCards() {
    const now = Date.now();
    db.cards = db.cards.map(c => Scheduler.shortenLongTerm(Scheduler.migrate(c), now));
    db.heisig.cards = db.heisig.cards.map(Scheduler.migrate);
  }

  // Jede Änderung bekommt einen Zeitstempel; der Abgleich (sync.js) erkennt daran, wo zuletzt gelernt wurde.
  const listeners = [];
  function persist(touch = true) {
    if (touch) db.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* z. B. privater Modus */ }
    if (touch) listeners.forEach(fn => fn());
  }
  function onChange(fn) { listeners.push(fn); }

  // Übernimmt Kana-Statistik und aus Geschichten gesammelte Wörter der alten Version
  function migrateFromOldApp() {
    let old;
    try { old = JSON.parse(localStorage.getItem("binjeru-v1")); } catch { return; }
    if (!old) return;
    db.kana = old.kana || {};
    db.days = old.days || [];
    for (const c of old.custom || []) {
      const vid = Object.keys(DICT).find(k => !DICT[k].base && DICT[k].r === c.kana);
      if (vid) saveWord(vid, null, "manual", false);
    }
    persist();
  }

  function touchDay(now = Date.now()) {
    const t = todayStr(now);
    if (!db.days.includes(t)) db.days.push(t);
  }

  // ---------- Wortstatus ----------
  const cardOf = vid => db.cards.find(c => c.vocabId === vid);
  // Wackelwörter: Karten, die schon mehrmals aus einem höheren Fach zurück in Fach 1 gefallen sind
  const LEECH_LAPSES = 3;
  const isLeech = c => !!c && c.lapseCount >= LEECH_LAPSES;
  const leeches = () => db.cards.filter(isLeech).sort((a, b) => b.lapseCount - a.lapseCount || a.box - b.box);
  const wordNote = vid => db.wordNotes[vid] || "";
  function setWordNote(vid, text) {
    text = String(text || "").trim();
    if (text) db.wordNotes[vid] = text; else delete db.wordNotes[vid];
    persist();
  }
  const savedOf = vid => db.saved.find(s => s.vocabId === vid);
  function status(vid) {
    if (cardOf(vid)) return "active";
    if (savedOf(vid)) return "saved";
    if (db.userVocab[vid] && db.userVocab[vid].known) return "known";
    return "unknown";
  }
  // Wie gut sitzt ein Wort? Für Wortabdeckung und Wandteppich: „known“ erst ab Fach 4 (gefestigt)
  // oder wenn es ausdrücklich als bekannt markiert ist; Fach 1–3 = „learning“.
  function mastery(vid) {
    const c = cardOf(vid);
    if (c) return Scheduler.boxOf(c) >= 4 ? "known" : "learning";
    if (savedOf(vid)) return "saved";
    if (db.userVocab[vid] && db.userVocab[vid].known) return "known";
    return "unknown";
  }
  // Darstellung im Text: Merkliste grau und gepunktet unterstrichen, Lernkartei in der Farbe des Fachs, alles andere normal
  function look(vid) {
    const c = cardOf(vid);
    if (c) return `b${c.box}`;
    return savedOf(vid) ? "saved" : "plain";
  }
  function uv(vid) {
    return db.userVocab[vid] || (db.userVocab[vid] = { known: false, firstSeenAt: null, lastSeenAt: null, encounterCount: 0 });
  }
  function setKnown(vid, known) {
    uv(vid).known = known;
    if (known) uv(vid).checkedAt = Date.now();   // gerade bestätigt → erst nach READ_INTERVAL in den Lesecheck
    persist();
  }
  function encounter(vids, now = Date.now()) {
    for (const vid of new Set(vids)) {
      const u = uv(vid);
      u.firstSeenAt = u.firstSeenAt || now;
      u.lastSeenAt = now;
      u.encounterCount++;
    }
    persist();
  }

  // ---------- Merkliste ----------
  // extra: z. B. { fund: { cat, id } } für Wörter aus einem Fundstück (Herkunft in der Merkliste)
  function saveWord(vid, sentenceId, source, doPersist = true, extra = null) {
    if (cardOf(vid) || savedOf(vid)) return false; // keine Duplikate
    db.saved.push({ id: `w-${vid}`, vocabId: vid, sentenceId, savedAt: Date.now(), source, ...(extra || {}) });
    if (doPersist) persist();
    return true;
  }
  function unsave(vid) {
    db.saved = db.saved.filter(s => s.vocabId !== vid);
    persist();
  }

  // ---------- Lernkartei ----------
  const deck = () => ({ cards: db.cards, reviews: db.reviews, activations: db.activations });
  const activatedToday = (now = Date.now()) => Scheduler.activatedToday(deck(), now);
  const lapsesToday = (now = Date.now()) => Scheduler.lapsesToday(deck(), now);
  const dueQueue = (now = Date.now()) => Scheduler.dueQueue(deck(), now);
  const dueTotal = (now = Date.now()) => Scheduler.dueTotal(deck(), now);
  const extraQueue = (now = Date.now()) => Scheduler.extraQueue(deck(), now);
  const forecast = (now = Date.now()) => Scheduler.forecast(deck(), now);
  const gateOpen = (now = Date.now()) => Scheduler.gateOpen(deck(), now);
  const practiceCards = (now = Date.now()) => Scheduler.practiceCards(deck(), now);
  const dayLimit = (now = Date.now()) => Scheduler.MAX_NEW_PER_DAY + (db.extraNew[Scheduler.dayKey(now)] || 0);
  const newAllowance = (now = Date.now()) => Scheduler.allowance(deck(), now, dayLimit(now));
  // Tageslimit für heute um n Plätze erhöhen; ältere Einträge werden dabei aufgeräumt
  function raiseLimit(n, now = Date.now()) {
    const key = Scheduler.dayKey(now);
    db.extraNew = { [key]: (db.extraNew[key] || 0) + n };
    persist();
  }

  function activate(vids, now = Date.now()) {
    if (!gateOpen(now)) return 0; // erst die Tagesabfrage
    const allowed = newAllowance(now);
    let n = 0;
    for (const vid of vids) {
      if (n >= allowed || cardOf(vid)) continue;
      const s = savedOf(vid);
      const card = Scheduler.newCard(vid, s ? s.sentenceId : null, now);
      if (s && s.fund) card.fund = s.fund;   // Beispielsatz aus einem Fundstück
      db.cards.push(card);
      db.saved = db.saved.filter(x => x.vocabId !== vid);
      db.activations[Scheduler.dayKey(now)] = activatedToday(now) + 1;
      n++;
    }
    persist();
    return n;
  }
  // Abfrage einer fälligen Karte (verschiebt sie zwischen den Fächern)
  function review(cardId, rating, supportMode, now = Date.now()) {
    const i = db.cards.findIndex(c => c.id === cardId);
    const before = db.cards[i];
    const { card, log } = Scheduler.review(before, rating, now, Scheduler.WORD_INTERVALS);
    const done = Scheduler.isRetiring(before, rating);
    db.reviews.push({ id: `r-${db.reviews.length + 1}`, ...log, supportMode, ...(done ? { done: true } : {}) });
    if (done) retire(i, now); else db.cards[i] = card;
    touchDay(now);
    persist();
    return card;
  }
  // Freies Üben in Fach 1: wird protokolliert, ändert aber nichts an Fach oder Fälligkeit
  function practice(cardId, rating, now = Date.now()) {
    const c = db.cards.find(x => x.id === cardId);
    db.reviews.push({ id: `r-${db.reviews.length + 1}`, cardId, reviewedAt: now, rating, boxBefore: c.box, boxAfter: c.box, nextDueAt: c.dueAt, practice: true });
    touchDay(now);
    persist();
  }

  // ---------- Abgeschlossen & Lesecheck ----------
  // Fach 5 gewusst → abgeschlossen: die Karte fällt weg, das Wort gilt als gewusst. Kennzahlen der Karte
  // bleiben in userVocab[vid].done; ab dann prüft es nur noch der Lesecheck.
  function retire(i, now) {
    const c = db.cards[i];
    const u = uv(c.vocabId);
    u.known = true;
    u.done = { at: now, activatedAt: c.activatedAt, reviewCount: c.reviewCount + 1, lapseCount: c.lapseCount, sentenceId: c.sentenceId };
    u.checkedAt = now;
    db.cards.splice(i, 1);
  }
  const doneCount = () => Object.values(db.userVocab).filter(u => u.known && u.done).length;
  // Gewusste Wörter (selbst markiert oder abgeschlossen) kommen nach READ_INTERVAL Tagen wieder in den Lesecheck
  const READ_INTERVAL = 60;
  const readCheckable = vid => status(vid) === "known";
  function readDueAt(vid) {
    const u = db.userVocab[vid];
    const last = Math.max(u.checkedAt || 0, (u.done && u.done.at) || 0);
    return last ? Scheduler.inDays(last, READ_INTERVAL) : 0;
  }
  // Ergebnis eines Satzes im Lesecheck: confirmed → bestätigt; relapsed → zurück in Fach 1 (zählt als Rückfall);
  // toSave → neue Wörter auf die Merkliste
  function readResult({ confirmed = [], relapsed = [], toSave = [] }, sentenceId, now = Date.now()) {
    for (const vid of confirmed) uv(vid).checkedAt = now;
    for (const vid of relapsed) {
      if (cardOf(vid)) continue;
      uv(vid).known = false;
      db.saved = db.saved.filter(x => x.vocabId !== vid);
      const card = { ...Scheduler.newCard(vid, sentenceId, now), lapseCount: 1 };
      db.cards.push(card);
      db.reviews.push({ id: `r-${db.reviews.length + 1}`, cardId: card.id, reviewedAt: now, rating: "again",
        boxBefore: Scheduler.BOXES, boxAfter: 1, nextDueAt: card.dueAt, source: "lesecheck" });
    }
    for (const vid of toSave) saveWord(vid, sentenceId, "lesecheck", false);
    touchDay(now);
    persist();
  }

  // Einmaliger Import gewusster Wörter (z. B. Papierkarten): als gewusst markieren und von der Merkliste nehmen.
  // Wörter mit Lernkarte bleiben in der Lernkartei. db.imports[tag] verhindert einen zweiten Lauf.
  const imported = tag => !!(db.imports && db.imports[tag]);
  function importKnown(vids, tag, now = Date.now()) {
    if (imported(tag)) return null;
    let marked = 0, kept = 0, fresh = 0;   // fresh: vorher noch nicht als gewusst markiert
    for (const vid of new Set(vids)) {
      if (cardOf(vid)) { kept++; continue; }
      db.saved = db.saved.filter(x => x.vocabId !== vid);
      const u = uv(vid);
      if (!u.known) fresh++;
      u.known = true;
      u.checkedAt = now;   // gerade bestätigt → erst nach READ_INTERVAL in den Lesecheck
      marked++;
    }
    db.imports = { ...(db.imports || {}), [tag]: now };
    persist();
    return { marked, kept, fresh };
  }

  // ---------- Lieblingssätze (fürs Shadowing) ----------
  const isFav = sid => !!db.favorites[sid];
  // Einmalig vorgeschlagene Shadowing-Sätze einer Geschichte als Favoriten übernehmen; db.imports[tag] verhindert
  // einen zweiten Lauf (später abgewählte Sätze kommen also nicht zurück)
  function importFavs(sids, tag, now = Date.now()) {
    if (imported(tag)) return null;
    let added = 0;
    for (const sid of sids) if (!db.favorites[sid]) { db.favorites[sid] = now; added++; }
    db.imports = { ...(db.imports || {}), [tag]: now };
    persist();
    document.dispatchEvent(new CustomEvent("favorites"));
    return added;
  }
  function toggleFav(sid) {
    if (db.favorites[sid]) delete db.favorites[sid];
    else db.favorites[sid] = Date.now();
    persist();
    document.dispatchEvent(new CustomEvent("favorites"));
    return isFav(sid);
  }

  // ---------- Geschichten-Fortschritt ----------
  function progress(storyId) {
    return db.progress[storyId] || { position: 0, lastPlayedAt: null, listenCount: 0, completedCount: 0 };
  }
  function setPosition(storyId, position) {
    const p = progress(storyId);
    p.position = position;
    p.lastPlayedAt = Date.now();
    db.progress[storyId] = p;
    db.currentStoryId = storyId;
    touchDay();
    persist();
  }
  function startedListening(storyId) {
    const p = progress(storyId);
    p.listenCount++;
    db.progress[storyId] = p;
    persist();
  }
  // Kapitel-Abfrage beim ersten Hören: welche Szenen schon abgefragt (oder übersprungen) wurden
  function needsSceneCheck(storyId, sceneIndex) {
    const p = progress(storyId);
    return !p.completedCount && !(p.checkedScenes || []).includes(sceneIndex);
  }
  function markSceneChecked(storyId, sceneIndex) {
    const p = progress(storyId);
    p.checkedScenes = [...new Set([...(p.checkedScenes || []), sceneIndex])];
    db.progress[storyId] = p;
    persist();
  }
  function completed(storyId) {
    const p = progress(storyId);
    p.completedCount++;
    p.position = 0;
    db.progress[storyId] = p;
    persist();
  }

  // ---------- Statistik ----------
  function streak() {
    const days = new Set(db.days);
    const d = new Date();
    if (!days.has(todayStr(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (days.has(todayStr(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ---------- Sicherung ----------
  function exportJson(compact = false) { return compact ? JSON.stringify(db) : JSON.stringify(db, null, 1); }
  // keepTime: Stand aus dem Abgleich übernehmen, ohne ihn als neue lokale Änderung zu markieren
  function importJson(text, keepTime = false) {
    const data = JSON.parse(text);
    if (!data || data.version !== 1 || !Array.isArray(data.cards)) throw new Error("Keine gültige Sicherung");
    db = Object.assign(fresh(), data);
    db.heisig = Object.assign(fresh().heisig, db.heisig);
    db.stufen = Object.assign(fresh().stufen, db.stufen);
    delete db.listen;
    db.fund = Object.assign(fresh().fund, db.fund);
    migrateCards();
    persist(!keepTime);
  }
  function reset() {
    db = Object.assign(fresh(), { prefs: db.prefs });
    persist();
  }

  if (isNew) migrateFromOldApp();

  return {
    get db() { return db; }, persist, onChange, touchDay,
    status, mastery, look, setKnown, encounter, saveWord, unsave, savedOf, cardOf, LEECH_LAPSES, isLeech, leeches, wordNote, setWordNote,
    activatedToday, lapsesToday, dueQueue, extraQueue, dueTotal, forecast, gateOpen, practiceCards, newAllowance, dayLimit, raiseLimit, activate, review, practice,
    doneCount, READ_INTERVAL, readCheckable, readDueAt, readResult, imported, importKnown,
    isFav, toggleFav, importFavs,
    progress, needsSceneCheck, markSceneChecked, setPosition, startedListening, completed, streak,
    exportJson, importJson, reset,
  };
})();
