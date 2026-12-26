"use strict";
// Stufenkartei: gewusste Wörter Schritt für Schritt vom Erkennen zum Selbst-Sagen.
// Hinein kommen Wörter, die in der Lernkartei Fach 5 erreicht haben, und Wörter, die als bekannt markiert
// (oder abgeschlossen) sind. Einmal drin, bleibt ein Wort drin.
// Fächer: 1 Speicher (keine Abfrage) → 2 Lesen (ohne Furigana, ohne Ton) → 3 Hören (nur Ton)
//         → 4 Sagen (Deutsch → Japanisch) → 5 Bestätigen (nochmals Deutsch → Japanisch) → 🥇 Gold.
// Kein Wort überspringt ein Fach. „Gewusst“ = ein Fach weiter, „Noch nicht“ = ein Fach zurück (nie in den
// Speicher) und morgen wieder. Freiwillig: kein Tagessoll, sperrt nichts, Päckchen zu 10 so oft man will –
// zuerst fällige Wörter, den Rest füllt der Speicher auf, alles gemischt.
// Üben (zählt nicht, verschiebt nichts): am Ende eines Päckchens dessen nicht gewusste Wörter, auf der Startseite
// alle heute nicht gewussten – jeweils in der Abfrageart, in der sie nicht gewusst wurden, bis alle sitzen.
// Daten: Store.db.stufen.words[vid] = { f, dueAt, n, miss, addedAt, lastAt, goldAt, missAt, missF }

const Listen = (() => {
  const root = $("#listen");
  const ROUND = 10;
  const GOLD = 6;
  const AFTER = { 3: 2, 4: 3, 5: 7 };          // Tage bis zur ersten Abfrage nach dem Aufstieg in dieses Fach
  const FACH = [
    null,
    { name: "Speicher", icon: "庫", cls: "f1", ask: "" },
    { name: "Lesen", icon: "読", cls: "f2", ask: "Lies: Wie heisst das Wort, und was bedeutet es?" },
    { name: "Hören", icon: "聞", cls: "f3", ask: "Hör zu: Was bedeutet das Wort?" },
    { name: "Sagen", icon: "話", cls: "f4", ask: "Sag es auf Japanisch – laut." },
    { name: "Bestätigen", icon: "確", cls: "f5", ask: "Nochmals: Sag es auf Japanisch – laut." },
    { name: "Gold", icon: "🥇", cls: "gold", ask: "" },
  ];

  let top = null;                              // Top-2000 nach Schreibweise (für Wörter ohne Geschichte)
  let R = null;                                // Päckchen: { queue, idx, sentence, revealed, good, again, ups, missed, practice }
  let showGold = false;

  const W = () => Store.db.stufen.words;
  const now = () => Date.now();

  // Alles laden, was die Kartei braucht: alle Geschichten (Wörter, Sätze) und die Top 2000
  async function ready() {
    await Content.loadAll();
    if (!top) {
      try {
        await TopWords.load();
        top = {};
        for (const [rank, w, r, de] of TOP_WORDS) if (!top[w]) top[w] = { rank, r: r || w, de };
      } catch { top = {}; }
    }
  }

  // Wort-Angaben: aus dem Wörterbuch (Geschichten, Fundstücke), sonst aus den Top 2000; null = nicht abfragbar
  function info(vid) {
    if (DICT[vid]) {
      if (!Content.isLearnable(vid)) return null;
      const u = Store.db.userVocab[vid] || {};
      const sid = (u.done && u.done.sentenceId && Content.sentence(u.done.sentenceId)) ? u.done.sentenceId
        : (Content.firstSentenceAny(vid) || {}).id || null;
      return { surface: Content.display(vid), reading: Content.reading(vid), say: Content.sayText(vid), de: DICT[vid].de, sid, rank: Content.rank(vid) };
    }
    const t = top && top[vid];
    return t ? { surface: vid, reading: t.r, say: t.r, de: t.de, sid: null, rank: t.rank } : null;
  }

  // Darf ein Wort hinein? Lernkartei-Karte in Fach 5, oder gewusst (markiert oder abgeschlossen)
  const eligible = vid => { const c = Store.cardOf(vid); return c ? c.box >= 5 : Store.status(vid) === "known"; };

  // Neue Wörter in den Speicher aufnehmen (vorhandene bleiben, wie sie sind)
  function sync() {
    const words = W();
    const cand = new Set([...Store.db.cards.map(c => c.vocabId), ...Object.keys(Store.db.userVocab)]);
    let added = 0;
    for (const vid of cand) {
      if (words[vid] || !eligible(vid) || !info(vid)) continue;
      words[vid] = { f: 1, dueAt: 0, n: 0, miss: 0, addedAt: now() };
      added++;
    }
    if (added) Store.persist();
    return added;
  }

  const active = () => Object.entries(W()).filter(([vid]) => info(vid));
  function counts() {
    const c = [0, 0, 0, 0, 0, 0, 0];
    for (const [, e] of active()) c[e.f]++;
    return c;
  }
  const dueList = (t = now()) => active().filter(([, e]) => e.f >= 2 && e.f < GOLD && e.dueAt <= t).map(([vid]) => vid);
  const storeList = () => active().filter(([, e]) => e.f === 1).map(([vid]) => vid);

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  // Päckchen: fällige zuerst, Rest aus dem Speicher, dann gemischt
  function pack(t = now()) {
    const due = shuffle(dueList(t)).slice(0, ROUND);
    const fill = shuffle(storeList()).slice(0, ROUND - due.length);
    return shuffle([...due, ...fill]);
  }

  // Fach, in dem ein Wort gerade abgefragt wird (aus dem Speicher geholt = Fach 2)
  const askFach = e => Math.max(2, e.f);

  // Bewertung: rein, damit es sich testen lässt
  function step(e, good, t) {
    const f = askFach(e);
    const out = { ...e, n: (e.n || 0) + 1, lastAt: t };
    if (good) {
      out.f = f + 1;
      if (out.f === GOLD) { out.goldAt = t; out.dueAt = null; }
      else out.dueAt = Scheduler.inDays(t, AFTER[out.f]);
    } else {
      out.miss = (e.miss || 0) + 1;
      out.missAt = t;
      out.missF = f;
      out.f = Math.max(2, f - 1);
      out.dueAt = Scheduler.inDays(t, 1);
    }
    return out;
  }

  function rate(good) {
    if (R.practice) return ratePractice(good);
    const vid = R.queue[R.idx];
    const before = W()[vid];
    const after = step(before, good, now());
    W()[vid] = after;
    Store.touchDay(now());
    Store.persist();
    good ? R.good++ : R.again++;
    if (!good) R.missed.push([vid, askFach(before)]);
    if (good) {
      R.ups.push([vid, after.f]);
      if (after.f === GOLD) toast(`🥇 Gold: ${info(vid).surface}`);
    }
    R.idx++;
    R.sentence = false;
    R.revealed = false;
    render();
    onCardStart();
  }

  // Üben: Gewusst = raus, Noch nicht = ans Ende der Runde; nichts wird gespeichert
  function ratePractice(good) {
    const vid = cur();
    good ? R.good++ : (R.again++, R.queue.push(vid));
    R.idx++;
    R.sentence = false;
    R.revealed = false;
    render();
    onCardStart();
  }

  const cur = () => R.queue[R.idx];
  const curFach = () => R.practice ? R.practice[cur()] : askFach(W()[cur()]);
  function sayCurrent() {
    if (R && R.idx < R.queue.length) Speech.say(info(cur()).say, 0.85);
  }
  // Nur beim Hören spielt das Wort sofort; sonst erst beim Aufdecken
  function onCardStart() {
    if (R && R.idx < R.queue.length && curFach() === 3) sayCurrent();
  }
  function reveal() {
    R.revealed = true;
    render();
    if (curFach() !== 3) sayCurrent();
  }

  async function start() {
    await ready();
    sync();
    const queue = pack();
    if (!queue.length) { toast("Gerade ist kein Wort bereit."); render(); return; }
    R = { queue, idx: 0, sentence: false, revealed: false, good: 0, again: 0, ups: [], missed: [] };
    render();
    onCardStart();
  }

  // Heute nicht gewusste Wörter mit der Abfrageart, in der sie nicht gewusst wurden
  const missedToday = (t = now()) => active().filter(([, e]) => e.missAt && e.missAt >= Scheduler.dayStart(t)).map(([vid, e]) => [vid, e.missF || askFach(e)]);
  function practice(list) {
    if (!list.length) return;
    const practiceMap = Object.fromEntries(list);
    R = { queue: shuffle(list.map(([vid]) => vid)), idx: 0, sentence: false, revealed: false, good: 0, again: 0, ups: [], missed: [], practice: practiceMap };
    render();
    onCardStart();
  }

  function hearSentence() {
    const i = info(cur());
    if (!i.sid) { reveal(); return; }
    R.sentence = true;
    render();
    Player.playSentence(i.sid);
  }

  // ---------- Ansicht ----------
  const badge = f => `<span class="lv-badge lv-${FACH[f].cls}">${FACH[f].icon} ${f < GOLD ? `Fach ${f} · ` : ""}${FACH[f].name}</span>`;

  function render() {
    if (!root) return;
    if (R && R.idx < R.queue.length) return renderCard();
    if (R) return renderEnd();
    renderIntro();
  }

  function countsHtml(c) {
    return `<div class="lv-counts six">${[1, 2, 3, 4, 5, 6].map(f =>
      `<div class="lv-count lv-${FACH[f].cls}"><b>${c[f]}</b><span>${FACH[f].icon} ${FACH[f].name}</span></div>`).join("")}</div>`;
  }

  function renderIntro() {
    const c = counts();
    const due = dueList().length, store = c[1];
    const n = Math.min(ROUND, due + store);
    const missed = missedToday().length;
    root.innerHTML = `
      <div class="toolbar"><button class="secondary" data-goto="deck">← Lernkartei</button></div>
      <div class="panel center listen-head">
        <p>Gewusste Wörter Stufe für Stufe: zuerst lesen, dann hören, dann selbst sagen.
          Freiwillig – nichts wird gesperrt, und nichts wandert zurück in die Lernkartei.</p>
        ${countsHtml(c)}
        ${n ? `<button class="primary big" data-ls="start">段 Päckchen · ${n} Wörter</button>
          <p class="hint">${due ? `${due} fällig` : "Nichts fällig"}${store ? ` · ${store} im Speicher` : ""}</p>`
          : `<p class="ok-line">✓ Gerade ist nichts bereit.</p>`}
        ${missed ? `<div class="row center"><button class="secondary" data-ls="practice-today">↺ Heute nicht gewusste üben · ${missed}</button></div>` : ""}
        <div class="row center"><button class="secondary" data-ls="gold">${showGold ? "Sammlung ausblenden" : `🥇 Gold-Sammlung · ${c[GOLD]}`}</button></div>
        <p class="hint">Gewusst → ein Fach weiter (Hören nach 2 Tagen, Sagen nach 3, Bestätigen nach 7 Tagen).
          Noch nicht → ein Fach zurück, nie in den Speicher, und morgen wieder. Nach „Bestätigen“ glänzt das Wort golden.
          Üben zählt nicht und verschiebt nichts.</p>
      </div>
      ${showGold ? goldHtml() : ""}`;
  }

  function goldHtml() {
    const gold = active().filter(([, e]) => e.f === GOLD).sort((a, b) => (b[1].goldAt || 0) - (a[1].goldAt || 0));
    const close = active().filter(([, e]) => e.f === 5).length;
    return `
      <div class="panel gold-collection">
        <h3>🥇 Gold-Sammlung <span class="count">${gold.length}</span></h3>
        ${gold.length ? `<div class="gold-grid">${gold.map(([vid, e]) => {
          const i = info(vid);
          return `<button class="gold-plaque" data-say="${escapeHtml(vid)}" title="${escapeHtml(i.de)} · Gold seit ${new Date(e.goldAt).toLocaleDateString("de-CH")}">
            <span class="jp">${furiganaHtml(i.surface, i.reading)}</span><small>${escapeHtml(i.de)}</small></button>`;
        }).join("")}</div><p class="hint">Antippen spielt das Wort.</p>`
        : `<p class="hint">Noch kein Gold. ${close ? `${close} ${close === 1 ? "Wort steht" : "Wörter stehen"} schon in „Bestätigen“ – beim nächsten „Gewusst“ glänzen sie.` : "Ein Wort, das alle vier Abfragen schafft, glänzt golden."}</p>`}
      </div>`;
  }

  function renderCard() {
    const vid = cur(), i = info(vid), f = curFach();
    const s = i.sid ? Content.sentence(i.sid) : null;
    const hear = f === 3;
    let front = "";
    if (!R.revealed) {
      if (f === 2) front = `<div class="flash-word jp">${escapeHtml(i.surface)}</div>`;
      else if (hear) front = `<button class="listen-ear" data-ls="again-say" aria-label="Wort nochmal hören">🔊</button>`;
      else front = `<div class="flash-word stufen-de">${escapeHtml(i.de)}</div>`;
    }
    root.innerHTML = `
      <div class="session-top"><span class="hint on-page"><b>${R.practice ? "Üben" : "Stufenkartei"}</b> · ${R.idx + 1} von ${R.queue.length}${R.practice ? " · zählt nicht" : ""}</span><button class="link on-page" data-ls="quit">Beenden</button></div>
      <div class="panel flash listen-card ${R.revealed ? "revealed" : ""}">
        ${badge(f)}
        ${front}
        <p class="hint">${R.revealed ? "" : R.sentence ? "Jetzt mit Satz – verstehst du das Wort?" : FACH[f].ask}</p>
        ${R.revealed ? `
          <button class="listen-ear small" data-ls="again-say" aria-label="Wort nochmal hören">🔊</button>
          <div class="flash-word jp">${furiganaHtml(i.surface, i.reading)}</div>
          <div class="flash-reading"><span class="jp">${i.reading}</span> · ${escapeHtml(kanaToRomaji(i.reading))}</div>
          <div class="flash-meaning">${escapeHtml(i.de)}</div>
          ${s ? `<div class="flash-ex">
            <p class="jp">${Content.sentenceHtml(s, { highlight: vid, furigana: true, statusOf: Store.look })}</p>
            <p class="de">${escapeHtml(s.de)}</p>
          </div>` : ""}` : ""}
        <div class="row center">
          ${s && (R.sentence || R.revealed) ? `<button class="secondary" data-ls="sentence-again">▶ Satz nochmal</button>` : ""}
        </div>
        <div class="row center ${R.revealed ? "rate-row" : "reveal-row"}">
          ${R.revealed ? `
            <button class="rate bad" data-ls="bad">Noch nicht <kbd>1</kbd></button>
            <button class="rate good" data-ls="good">Gewusst <kbd>2</kbd></button>`
          : hear && s && !R.sentence ? `
            <button class="primary big" data-ls="sentence">Satz hören <kbd>Leertaste</kbd></button>
            <button class="secondary big" data-ls="reveal">Aufdecken <kbd>Enter</kbd></button>`
          : `<button class="primary big" data-ls="reveal">Aufdecken <kbd>Leertaste</kbd></button>`}
        </div>
      </div>`;
  }

  function renderEnd() {
    if (R.practice) {
      root.innerHTML = `
        <div class="panel center">
          <h2>よくできました！ <small>Üben</small></h2>
          <p>Alle ${Object.keys(R.practice).length} Wörter sitzen – für heute. Die echte Abfrage kommt, wenn sie fällig sind.</p>
          <div class="row center"><button class="primary" data-ls="quit">Fertig</button></div>
        </div>`;
      return;
    }
    const ups = R.ups;
    const more = dueList().length + storeList().length;
    const miss = R.missed.length;
    root.innerHTML = `
      <div class="panel center">
        <h2>お疲れさま！ <small>Stufenkartei</small></h2>
        <p><b>${R.queue.length}</b> Wörter · ${R.good}× gewusst · ${R.again}× noch nicht</p>
        ${ups.length ? `<div class="lv-ups">${ups.map(([vid, f]) => `<span class="lv-up lv-${FACH[f].cls}">${FACH[f].icon} <span class="jp">${escapeHtml(info(vid).surface)}</span></span>`).join("")}</div>` : ""}
        ${miss ? `<p class="hint">Die nicht gewussten kommen morgen wieder. Jetzt schon üben? Das zählt nicht und verschiebt nichts.</p>
          <div class="row center"><button class="primary" data-ls="practice-pack">↺ Nicht gewusste üben · ${miss}</button></div>` : ""}
        <div class="row center">
          ${more ? `<button class="secondary" data-ls="start">Nächstes Päckchen</button>` : ""}
          <button class="secondary" data-ls="gold-end">🥇 Gold-Sammlung</button>
          <button class="${miss ? "secondary" : "primary"}" data-ls="quit">Fertig</button>
        </div>
      </div>`;
  }

  function onClick(e) {
    const say = e.target.closest(".gold-plaque[data-say]");
    if (say) { const i = info(say.dataset.say); if (i) Speech.say(i.say, 0.85); return; }
    const act = e.target.closest("[data-ls]");
    if (!act) return;
    switch (act.dataset.ls) {
      case "start": start(); break;
      case "practice-pack": practice(R.missed); break;
      case "practice-today": practice(missedToday()); break;
      case "quit": R = null; render(); break;
      case "gold": showGold = !showGold; render(); break;
      case "gold-end": R = null; showGold = true; render(); break;
      case "again-say": sayCurrent(); break;
      case "sentence": hearSentence(); break;
      case "sentence-again": { const i = info(cur()); if (i.sid) Player.playSentence(i.sid); break; }
      case "reveal": reveal(); break;
      case "good": rate(true); break;
      case "bad": rate(false); break;
    }
  }
  if (root) root.addEventListener("click", onClick);

  function onKey(e) {
    if (!R || R.idx >= R.queue.length) return;
    if (e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    const s = info(cur()).sid, hear = curFach() === 3;
    if (e.key === " " && !R.revealed) { e.preventDefault(); if (hear && s && !R.sentence) hearSentence(); else reveal(); }
    else if (e.key === "Enter" && !R.revealed) { e.preventDefault(); reveal(); }
    else if (R.revealed && e.key === "1") rate(false);
    else if (R.revealed && e.key === "2") rate(true);
    else if ((e.key === "r" || e.key === "R") && (hear || R.revealed)) sayCurrent();
  }

  // Für die Übersicht in der Lernkartei
  function summary() { return { counts: counts(), due: dueList().length }; }

  // Beim Öffnen: alles laden, neue Wörter aufnehmen, dann zeigen
  async function open() {
    if (R) return render();
    root.innerHTML = `<p class="hint center">Lädt …</p>`;
    await ready();
    sync();
    render();
  }

  return { open, render, onKey, summary, sync, ready, step, pack, eligible, missedToday, FACH, GOLD };
})();
