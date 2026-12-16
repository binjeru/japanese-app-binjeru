"use strict";
// Hörkartei: gewusste Wörter (in Fach 5 abgeschlossen oder als bekannt markiert) nur übers Ohr abfragen.
// Locker: kein Tagessoll, sperrt nichts, „Noch nicht“ schickt nie zurück in die Lernkartei.
// Stufen: Neu → 🥉 Bronze → 🥈 Silber → 🥇 Gold. Jedes „Gewusst“ hebt eine Stufe (wieder nach 7 bzw. 30 Tagen),
// „Noch nicht“ senkt eine Stufe, aber nie unter Bronze (Neu bleibt Neu), und kommt morgen wieder.
// Gold bleibt Gold und wandert in die Sammlung.
// Daten: Store.db.listen.words[vid] = { lvl, dueAt, n, miss, addedAt, lastAt, goldAt }

const Listen = (() => {
  const root = $("#listen");
  const ROUND = 10;
  const GOLD = 3;
  const AFTER = [0, 7, 30];                    // Tage bis zur nächsten Abfrage nach Erreichen von Bronze/Silber
  const LEVELS = [
    { name: "Neu", icon: "○", cls: "new" },
    { name: "Bronze", icon: "🥉", cls: "bronze" },
    { name: "Silber", icon: "🥈", cls: "silver" },
    { name: "Gold", icon: "🥇", cls: "gold" },
  ];

  let top = null;                              // Top-2000 nach Schreibweise (für Wörter ohne Geschichte)
  let R = null;                                // Runde: { queue, idx, sentence, revealed, good, again, ups }
  let showGold = false;

  const L = () => Store.db.listen;
  const now = () => Date.now();

  // Alles laden, was die Hörkartei braucht: alle Geschichten (Wörter, Sätze) und die Top 2000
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

  // Wort-Angaben: aus dem Wörterbuch der Geschichten, sonst aus den Top 2000; null = nicht abfragbar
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

  // Alle gewussten Wörter aufnehmen (neue kommen als „Neu“ dazu; vorhandene bleiben, wie sie sind)
  function sync() {
    const words = L().words;
    let added = 0;
    for (const vid of Object.keys(Store.db.userVocab)) {
      if (words[vid] || Store.status(vid) !== "known" || !info(vid)) continue;
      words[vid] = { lvl: 0, dueAt: 0, n: 0, miss: 0, addedAt: now() };
      added++;
    }
    if (added) Store.persist();
    return added;
  }

  // Wörter, die gerade in der Hörkartei mitspielen (noch gewusst und abfragbar)
  const active = () => Object.entries(L().words).filter(([vid]) => Store.status(vid) === "known" && info(vid));
  function counts() {
    const c = [0, 0, 0, 0];
    for (const [, e] of active()) c[e.lvl]++;
    return c;
  }
  // Bereit: fällige Bronze/Silber zuerst (nach Fälligkeit), dann neue Wörter nach Häufigkeit
  function readyList(t = now()) {
    const list = active().filter(([, e]) => e.lvl < GOLD && e.dueAt <= t);
    const due = list.filter(([, e]) => e.lvl > 0).sort((a, b) => a[1].dueAt - b[1].dueAt);
    const fresh = list.filter(([, e]) => e.lvl === 0).sort((a, b) => (info(a[0]).rank || Infinity) - (info(b[0]).rank || Infinity));
    return [...due, ...fresh].map(([vid]) => vid);
  }

  // Bewertung: rein, damit es sich testen lässt
  function step(e, good, t) {
    const out = { ...e, n: (e.n || 0) + 1, lastAt: t };
    if (good) {
      out.lvl = Math.min(GOLD, e.lvl + 1);
      if (out.lvl === GOLD) { out.goldAt = t; out.dueAt = null; }
      else out.dueAt = Scheduler.inDays(t, AFTER[out.lvl]);
    } else {
      out.miss = (e.miss || 0) + 1;
      out.lvl = e.lvl === 0 ? 0 : Math.max(1, e.lvl - 1);
      out.dueAt = Scheduler.inDays(t, 1);
    }
    return out;
  }

  function rate(good) {
    const vid = R.queue[R.idx];
    const before = L().words[vid];
    const after = step(before, good, now());
    L().words[vid] = after;
    Store.touchDay(now());
    Store.persist();
    good ? R.good++ : R.again++;
    if (after.lvl > before.lvl) {
      R.ups.push([vid, after.lvl]);
      toast(`${LEVELS[after.lvl].icon} ${LEVELS[after.lvl].name}: ${info(vid).surface}`);
    }
    R.idx++;
    R.sentence = false;
    R.revealed = false;
    render();
    sayCurrent();
  }

  function sayCurrent() {
    if (R && R.idx < R.queue.length) Speech.say(info(R.queue[R.idx]).say, 0.85);
  }

  async function start() {
    await ready();
    sync();
    const queue = readyList().slice(0, ROUND);
    if (!queue.length) { toast("Gerade ist kein Wort bereit."); render(); return; }
    R = { queue, idx: 0, sentence: false, revealed: false, good: 0, again: 0, ups: [] };
    render();
    sayCurrent();
  }

  function hearSentence() {
    const i = info(R.queue[R.idx]);
    if (!i.sid) { R.revealed = true; render(); return; }
    R.sentence = true;
    render();
    Player.playSentence(i.sid);
  }

  // ---------- Ansicht ----------
  const badge = lvl => `<span class="lv-badge lv-${LEVELS[lvl].cls}">${LEVELS[lvl].icon} ${LEVELS[lvl].name}</span>`;

  function render() {
    if (!root) return;
    if (R && R.idx < R.queue.length) return renderCard();
    if (R) return renderEnd();
    renderIntro();
  }

  function renderIntro() {
    const c = counts();
    const n = readyList().length;
    root.innerHTML = `
      <div class="toolbar"><button class="secondary" data-goto="deck">← Lernkartei</button></div>
      <div class="panel center listen-head">
        <p>Gewusste Wörter nur übers Ohr: hören, verstehen, aufdecken. Ohne Pflicht – nichts wird gesperrt,
          und „Noch nicht“ schickt kein Wort zurück in die Lernkartei.</p>
        <div class="lv-counts">
          <div class="lv-count lv-new"><b>${c[0]}</b><span>○ Neu</span></div>
          <div class="lv-count lv-bronze"><b>${c[1]}</b><span>🥉 Bronze</span></div>
          <div class="lv-count lv-silver"><b>${c[2]}</b><span>🥈 Silber</span></div>
          <div class="lv-count lv-gold"><b>${c[3]}</b><span>🥇 Gold</span></div>
        </div>
        ${n ? `<button class="primary big" data-ls="start">耳 Hörrunde · ${Math.min(ROUND, n)} Wörter</button>
          <p class="hint">${n} Wörter bereit.</p>`
          : `<p class="ok-line">✓ Gerade ist nichts bereit.</p>`}
        <div class="row center"><button class="secondary" data-ls="gold">${showGold ? "Sammlung ausblenden" : `🥇 Gold-Sammlung · ${c[3]}`}</button></div>
        <p class="hint">Jedes „Gewusst“ hebt ein Wort eine Stufe: Neu → Bronze → Silber (nach 7 Tagen wieder) → Gold (nach 30 Tagen).
          „Noch nicht“ senkt es eine Stufe, nie unter Bronze, und es kommt morgen wieder. Gold bleibt Gold.</p>
      </div>
      ${showGold ? goldHtml() : ""}`;
  }

  function goldHtml() {
    const gold = active().filter(([, e]) => e.lvl === GOLD).sort((a, b) => (b[1].goldAt || 0) - (a[1].goldAt || 0));
    const silver = active().filter(([, e]) => e.lvl === 2).length;
    return `
      <div class="panel gold-collection">
        <h3>🥇 Gold-Sammlung <span class="count">${gold.length}</span></h3>
        ${gold.length ? `<div class="gold-grid">${gold.map(([vid, e]) => {
          const i = info(vid);
          return `<button class="gold-plaque" data-say="${escapeHtml(vid)}" title="${escapeHtml(i.de)} · Gold seit ${new Date(e.goldAt).toLocaleDateString("de-CH")}">
            <span class="jp">${furiganaHtml(i.surface, i.reading)}</span><small>${escapeHtml(i.de)}</small></button>`;
        }).join("")}</div><p class="hint">Antippen spielt das Wort.</p>`
        : `<p class="hint">Noch kein Gold. ${silver ? `${silver} ${silver === 1 ? "Wort ist" : "Wörter sind"} schon Silber – beim nächsten „Gewusst“ glänzen sie.` : "Dreimal gewusst, und das erste Wort glänzt."}</p>`}
      </div>`;
  }

  function renderCard() {
    const vid = R.queue[R.idx], i = info(vid), e = L().words[vid];
    const s = i.sid ? Content.sentence(i.sid) : null;
    root.innerHTML = `
      <div class="session-top"><span class="hint on-page"><b>Hörrunde</b> · ${R.idx + 1} von ${R.queue.length}</span><button class="link on-page" data-ls="quit">Beenden</button></div>
      <div class="panel flash listen-card ${R.revealed ? "revealed" : ""}">
        ${badge(e.lvl)}
        <button class="listen-ear" data-ls="again-say" aria-label="Wort nochmal hören">🔊</button>
        <p class="hint">${R.revealed ? "" : R.sentence ? "Jetzt mit Satz – verstehst du das Wort?" : "Hör zu: Was bedeutet das Wort?"}</p>
        ${R.revealed ? `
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
          : s && !R.sentence ? `
            <button class="primary big" data-ls="sentence">Satz hören <kbd>Leertaste</kbd></button>
            <button class="secondary big" data-ls="reveal">Aufdecken <kbd>Enter</kbd></button>`
          : `<button class="primary big" data-ls="reveal">Aufdecken <kbd>Leertaste</kbd></button>`}
        </div>
      </div>`;
  }

  function renderEnd() {
    const ups = R.ups;
    const more = readyList().length;
    root.innerHTML = `
      <div class="panel center">
        <h2>お疲れさま！ <small>Hörrunde</small></h2>
        <p><b>${R.queue.length}</b> Wörter gehört · ${R.good}× gewusst · ${R.again}× noch nicht</p>
        ${ups.length ? `<div class="lv-ups">${ups.map(([vid, lvl]) => `<span class="lv-up lv-${LEVELS[lvl].cls}">${LEVELS[lvl].icon} <span class="jp">${escapeHtml(info(vid).surface)}</span></span>`).join("")}</div>` : ""}
        <div class="row center">
          ${more ? `<button class="secondary" data-ls="start">Weitere ${Math.min(ROUND, more)} Wörter</button>` : ""}
          <button class="secondary" data-ls="gold-end">🥇 Gold-Sammlung</button>
          <button class="primary" data-ls="quit">Fertig</button>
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
      case "quit": R = null; render(); break;
      case "gold": showGold = !showGold; render(); break;
      case "gold-end": R = null; showGold = true; render(); break;
      case "again-say": sayCurrent(); break;
      case "sentence": hearSentence(); break;
      case "sentence-again": { const i = info(R.queue[R.idx]); if (i.sid) Player.playSentence(i.sid); break; }
      case "reveal": R.revealed = true; render(); break;
      case "good": rate(true); break;
      case "bad": rate(false); break;
    }
  }
  if (root) root.addEventListener("click", onClick);

  function onKey(e) {
    if (!R || R.idx >= R.queue.length) return;
    if (e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    const s = info(R.queue[R.idx]).sid;
    if (e.key === " " && !R.revealed) { e.preventDefault(); if (s && !R.sentence) hearSentence(); else { R.revealed = true; render(); } }
    else if (e.key === "Enter" && !R.revealed) { e.preventDefault(); R.revealed = true; render(); }
    else if (R.revealed && e.key === "1") rate(false);
    else if (R.revealed && e.key === "2") rate(true);
    else if (e.key === "r" || e.key === "R") sayCurrent();
  }

  // Für die Übersicht in der Lernkartei (ohne die Top 2000 nachzuladen)
  function summary() { return { counts: counts(), ready: readyList().length }; }

  // Beim Öffnen: alles laden, gewusste Wörter aufnehmen, dann zeigen
  async function open() {
    if (R) return render();
    root.innerHTML = `<p class="hint center">Lädt …</p>`;
    await ready();
    sync();
    render();
  }

  return { open, render, onKey, summary, sync, ready, step, LEVELS, GOLD };
})();
