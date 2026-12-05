"use strict";
// Lesecheck: gewusste Wörter (selbst als gewusst markiert oder in Fach 5 abgeschlossen) im Zusammenhang bestätigen.
// Die App wählt Sätze aus den Geschichten, in denen möglichst viele fällige gewusste Wörter stehen und höchstens
// zwei ganz neue. Man liest und tippt an, was man nicht sicher weiß; dann die Auflösung.
//   • gewusstes Wort nicht angetippt → bestätigt, wieder in Store.READ_INTERVAL Tagen
//   • gewusstes Wort angetippt       → zurück in Fach 1 (zählt wie ein Rückfall)
//   • neues Wort angetippt           → auf die Merkliste
//   • Wörter aus Lernkartei oder Merkliste bleiben, wie sie sind (sie haben ihren eigenen Rhythmus)

const ReadCheck = (() => {
  const ROUND = 10, MAX_NEW = 2;
  const PUNCT = /^[。、「」！？…―\s]+$/;

  let R = null; // Sitzung: { queue, idx, marks: Set(vid), shown, stats }

  // Rolle eines Worts im Lesecheck: "known" (wird geprüft) · "learn" (Lernkartei/Merkliste) · "new" · null (nicht lernbar)
  function kind(vid) {
    if (!DICT[vid] || !Content.isLearnable(vid)) return null;
    const st = Store.status(vid);
    return st === "known" ? "known" : st === "unknown" ? "new" : "learn";
  }
  const isDue = (vid, now) => Store.readDueAt(vid) <= now;

  // Lernbare Wörter eines Satzes (jedes nur einmal); null, wenn ein Wort im Wörterbuch fehlt
  function words(s) {
    const out = [];
    for (const [ti, t] of s.tokens.entries()) {
      if (PUNCT.test(t)) continue;
      const vid = s.vocabIds[ti];
      if (!DICT[vid]) return null;
      if (Content.isLearnable(vid) && !out.includes(vid)) out.push(vid);
    }
    return out;
  }

  // Sätze wählen: jeder bringt möglichst viele noch nicht abgedeckte fällige Wörter, höchstens MAX_NEW neue.
  // Rein (Wortrolle und Fälligkeit kommen als Funktionen), damit es sich testen lässt.
  function pick(sentences, kindOf, due, round = ROUND, rand = Math.random) {
    const cands = [];
    for (const s of sentences) {
      const ws = words(s);
      if (!ws) continue;
      const targets = ws.filter(v => kindOf(v) === "known" && due(v));
      const fresh = ws.filter(v => kindOf(v) === "new").length;
      if (targets.length && fresh <= MAX_NEW) cands.push({ s, targets, fresh, r: rand() * 0.3 });
    }
    const covered = new Set(), out = [];
    while (out.length < round) {
      let best = null, bestScore = 0;
      for (const c of cands) {
        if (out.includes(c)) continue;
        const gain = c.targets.filter(v => !covered.has(v)).length;
        if (!gain) continue;
        const score = gain - 0.6 * c.fresh + c.r;
        if (!best || score > bestScore) { best = c; bestScore = score; }
      }
      if (!best) break;
      best.targets.forEach(v => covered.add(v));
      out.push(best);
    }
    return { sentences: out.map(c => c.s), words: covered.size };
  }

  // Alle fälligen gewussten Wörter, die in einer Geschichte vorkommen (für die Anzeige)
  function dueWords(now = Date.now()) {
    return Object.keys(Content.globalFreq).filter(v => kind(v) === "known" && isDue(v, now));
  }
  const allSentences = () => Content.stories.flatMap(st => st.flat);

  // ---------- Sitzung ----------
  function start() {
    const now = Date.now();
    const { sentences } = pick(allSentences(), kind, v => isDue(v, now));
    if (!sentences.length) { toast("Gerade ist kein gewusstes Wort fällig."); render(); return; }
    R = { queue: shuffle(sentences), idx: 0, marks: new Set(), shown: false, stats: { confirmed: 0, relapsed: 0, saved: 0 } };
    render();
  }

  function toggle(vid) {
    if (!kind(vid)) return;
    R.marks.has(vid) ? R.marks.delete(vid) : R.marks.add(vid);
    render();
  }

  // Ergebnis des Satzes speichern und weiter
  function next() {
    const s = R.queue[R.idx];
    const res = { confirmed: [], relapsed: [], toSave: [] };
    for (const vid of words(s)) {
      const k = kind(vid), marked = R.marks.has(vid);
      if (k === "known") (marked ? res.relapsed : res.confirmed).push(vid);
      else if (k === "new" && marked) res.toSave.push(vid);
    }
    Store.readResult(res, s.id);
    R.stats.confirmed += res.confirmed.length;
    R.stats.relapsed += res.relapsed.length;
    R.stats.saved += res.toSave.length;
    R.idx++;
    R.marks = new Set();
    R.shown = false;
    render();
  }

  // ---------- Darstellung ----------
  const furi = () => Store.db.prefs.readFuri !== false;
  const effect = (vid, marked) => {
    const k = kind(vid);
    if (k === "known") return marked ? `<span class="rc-eff bad">→ zurück in Fach 1</span>` : `<span class="rc-eff good">✓ bestätigt</span>`;
    if (k === "new") return marked ? `<span class="rc-eff">→ auf die Merkliste</span>` : `<span class="rc-eff muted">neu</span>`;
    const c = Store.cardOf(vid);
    return `<span class="rc-eff muted">${c ? `Fach ${c.box}` : "Merkliste"}</span>`;
  };

  function render() {
    const root = $("#reading");
    if (!root) return;
    if (Content.stories.length < Content.catalog.length) {
      root.innerHTML = `<div class="panel center"><p class="hint">Geschichten werden geladen …</p></div>`;
      Content.loadAll().then(() => { if (currentView === "reading") render(); });
      return;
    }
    if (!R) return renderIntro(root);
    if (R.idx >= R.queue.length) return renderEnd(root);
    const s = R.queue[R.idx];
    const html = Content.sentenceHtml(s, { furigana: furi(), statusOf: Store.look, tabbable: true, classOf: v => (R.marks.has(v) ? "rc-mark" : "") });
    root.innerHTML = `
      <div class="session-top"><span class="hint on-page"><b>Lesecheck</b> · ${R.idx + 1} von ${R.queue.length}</span><button class="link on-page" data-rc="quit">Beenden</button></div>
      <div class="panel rc">
        <p class="hint">${R.shown ? "Stimmt deine Auswahl? Antippen ändert sie noch." : "Lies den Satz. Tippe alle Wörter an, die du <b>nicht sicher</b> weißt."}</p>
        <p class="jp rc-sentence">${html}</p>
        ${R.shown ? `
          <p class="de">${escapeHtml(s.de)}</p>
          <ul class="rc-words">${words(s).map(vid => {
            const v = DICT[vid], marked = R.marks.has(vid);
            return `<li><button class="rc-word ${marked ? "marked" : ""}" data-vid="${escapeHtml(vid)}">
              <span class="jp">${wordHtml(vid)}</span><span class="rc-de">${escapeHtml(v.de || "")}</span>${effect(vid, marked)}</button></li>`;
          }).join("")}</ul>` : ""}
        <div class="row center">
          <button class="secondary" data-rc="listen">▶ Satz</button>
          <label class="rc-furi"><input type="checkbox" data-rc="furi" ${furi() ? "checked" : ""}> Furigana</label>
        </div>
        <div class="row center rate-row">
          ${R.shown ? `<button class="primary big" data-rc="next">${R.idx + 1 < R.queue.length ? "Weiter" : "Fertig"} <kbd>⏎</kbd></button>`
            : `<button class="primary big" data-rc="show">Auflösen <kbd>⏎</kbd></button>`}
        </div>
      </div>`;
  }

  function renderIntro(root) {
    const now = Date.now();
    const due = dueWords(now).length;
    const known = Object.keys(Content.globalFreq).filter(v => kind(v) === "known").length;
    root.innerHTML = `
      <div class="toolbar"><button class="secondary" data-goto="deck">← Lernkartei</button></div>
      <div class="panel center">
        <p>Sätze aus deinen Geschichten mit Wörtern, die du als gewusst angegeben oder in Fach 5 abgeschlossen hast.
          Tippe an, was du nicht sicher weißt – vergessene Wörter kommen zurück in Fach 1, der Rest ist für ${Store.READ_INTERVAL} Tage bestätigt.</p>
        <p><b>${due}</b> von ${known} gewussten Wörtern fällig · ${Store.doneCount()} abgeschlossen</p>
        ${due ? `<button class="primary big" data-rc="start">Lesecheck starten · bis ${ROUND} Sätze</button>`
          : `<p class="hint">Gerade ist nichts fällig.</p>`}
      </div>`;
  }

  function renderEnd(root) {
    const st = R.stats;
    root.innerHTML = `
      <div class="panel center">
        <h2>お疲れさま！ <small>Lesecheck</small></h2>
        <p><b>${R.queue.length}</b> Sätze gelesen · ${st.confirmed} Wörter bestätigt${st.relapsed ? ` · ${st.relapsed} zurück in Fach 1` : ""}${st.saved ? ` · ${st.saved} auf die Merkliste` : ""}</p>
        <div class="row center">
          ${dueWords().length ? `<button class="secondary" data-rc="start">Weitere Sätze</button>` : ""}
          <button class="primary" data-rc="quit">Fertig</button>
        </div>
      </div>`;
  }

  function onClick(e) {
    const tok = e.target.closest(".rc-sentence .tok[data-k]");
    if (tok && R) { toggle(R.queue[R.idx].vocabIds[Number(tok.dataset.ti)]); return; }
    const w = e.target.closest(".rc-word");
    if (w && R) { toggle(w.dataset.vid); return; }
    const act = e.target.closest("[data-rc]");
    if (!act) return;
    switch (act.dataset.rc) {
      case "start": start(); break;
      case "quit": R = null; showView("deck"); break;
      case "show": R.shown = true; render(); break;
      case "next": next(); break;
      case "listen": Player.playSentence(R.queue[R.idx].id); break;
      case "furi": Store.db.prefs.readFuri = act.checked; Store.persist(false); render(); break;
    }
  }
  document.addEventListener("click", e => { if (e.target.closest("#reading")) onClick(e); });

  function onKey(e) {
    if (!R || R.idx >= R.queue.length || e.key !== "Enter" || e.target.tagName === "BUTTON") return;
    e.preventDefault();
    if (R.shown) next(); else { R.shown = true; render(); }
  }

  return { render, onKey, pick, dueWords };
})();
