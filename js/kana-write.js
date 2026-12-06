"use strict";
// Kana schreiben (Kana-Übung → „Schreiben“): Lesung sehen und hören, das Zeichen mit dem Finger schreiben,
// dann Abgleich mit der Strichfolge (KanjiVG, data/kana-strokes.js), Merkbild (Katakana), Merkhilfe (data/kana-merk.js) und ein
// bekanntes Wort mit dem Zeichen. Keine Kartei: Runden zu 10/20 Zeichen, schwache Zeichen kommen öfter dran
// (Store.db.kanaWrite: Zeichen → { c: gewusst, w: noch nicht }), Verwechslungspaare kommen gern zusammen.

const KanaWrite = (() => {
  const root = () => $("#kana-write");
  // Grundzeichen und Dakuten aus KANA_GROUPS (ohne Yōon – die sind zusammengesetzt)
  const CHARS = [];
  for (const g of KANA_GROUPS) {
    if (g.id === "yoon") continue;
    for (const row of g.rows) for (const cell of row) {
      if (!cell) continue;
      CHARS.push({ char: cell[0], romaji: cell[1], group: g.id, script: "hira" });
      CHARS.push({ char: toKatakana(cell[0]), romaji: cell[1], group: g.id, script: "kata" });
    }
  }
  // Zeichen, die man leicht verwechselt
  const CONFUSE = ["シツ", "ソン", "クケタ", "アマ", "ウワフ", "コユヨ", "チテ", "スヌ", "ナメ", "ルレ", "ノメ",
    "ぬめ", "ねれわ", "るろ", "さち", "はほ", "いり", "こに", "きさ"];
  const partners = ch => CONFUSE.filter(g => g.includes(ch)).flatMap(g => [...g]).filter(c => c !== ch);

  // Bilder zu den Katakana (Grundzeichen; Dakuten zeigen das Bild des Grundzeichens): Wikibook „Memorizing the
  // Katakana“, Bilder von Ikou (Wikimedia Commons, CC BY-SA 3.0) – data/kana-bilder/<romaji>.jpg
  const IMAGE = {};
  for (const k of CHARS) if (k.script === "kata" && k.group === "basic") IMAGE[k.char] = k.romaji;
  const imageOf = ch => { const r = IMAGE[ch] || IMAGE[ch.normalize("NFD")[0]]; return r ? `data/kana-bilder/${r}.jpg` : null; };
  const images = () => Object.values(IMAGE).map(r => `data/kana-bilder/${r}.jpg`);
  const credit = ch => `https://commons.wikimedia.org/wiki/File:Kata_${IMAGE[ch] || IMAGE[ch.normalize("NFD")[0]]}.jpg`;

  const prefs = () => Store.db.prefs;
  const stats = () => (Store.db.kanaWrite = Store.db.kanaWrite || {});
  const stat = ch => stats()[ch] || { c: 0, w: 0 };
  const base = ch => ch.normalize("NFD")[0];
  const mnemonic = ch => {
    const b = base(ch), m = KANA_MNEMONIC[ch] || KANA_MNEMONIC[b];
    if (!m) return "";
    const html = escapeHtml(m).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    return b !== ch ? `${html} <span class="hint">– dazu ${ch.normalize("NFD")[1] === "゚" ? "der Kreis ゜" : "die zwei Striche ゛"} (Dakuten).</span>` : html;
  };

  let W = null;   // Runde: { queue, i, drawn, check, revealed, good, missed }
  let pad = null;

  // ---------- Auswahl ----------
  function pool() {
    const script = prefs().kanaWriteScript || "kata", dakuten = !!prefs().kanaWriteDakuten;
    return CHARS.filter(k => k.script === script && (dakuten || k.group === "basic"));
  }
  const weight = k => { const s = stat(k.char); return 1 + (s.c + s.w === 0 ? 1.5 : 0) + s.w * 1.5 - Math.min(s.c, 6) * 0.15; };
  function round(n) {
    const all = pool(), out = [];
    while (out.length < Math.min(n, all.length)) {
      const q = weightedPick(all.filter(k => !out.includes(k)), k => Math.max(0.1, weight(k)));
      out.push(q);
      // Verwechslungspartner gern gleich danach
      const p = all.filter(k => partners(q.char).includes(k.char) && !out.includes(k));
      if (p.length && out.length < n && Math.random() < 0.5) out.push(p[Math.floor(Math.random() * p.length)]);
    }
    return out;
  }

  // Ein bekanntes Wort mit diesem Zeichen (gefestigt vor Lernkartei vor Merkliste vor neu), kurz bevorzugt
  function example(ch) {
    const rank = { known: 0, learning: 1, saved: 2, unknown: 3 };
    let best = null, bestScore = Infinity;
    for (const [key, v] of Object.entries(DICT)) {
      if (v.base || v.pos === "Name" || v.pos === "Partikel") continue;
      const kana = /^[぀-ヿ]+$/.test(key) ? key : v.r;
      if (!kana || !kana.includes(ch) || kana.length < 2) continue;
      const score = rank[Store.mastery(key)] * 10 + kana.length + (key === kana ? 0 : 0.5);
      if (score < bestScore) { best = key; bestScore = score; }
    }
    return best;
  }

  // ---------- Ablauf ----------
  function start() {
    Content.loadAll().catch(() => {});   // für die Beispielwörter
    const n = Number(prefs().kanaWriteCount || 10);
    W = { queue: round(n), i: 0, drawn: [], check: null, revealed: false, good: 0, missed: [] };
    render();
  }
  function reveal() {
    const q = W.queue[W.i];
    W.check = null;
    const paths = KanjiStrokes.get(q.char);
    if (W.drawn.length && paths) W.check = KanjiDraw.compare(W.drawn, paths);
    W.revealed = true;
    Speech.say(q.char, 0.85);
    render();
  }
  function rate(ok) {
    const q = W.queue[W.i];
    const s = stat(q.char);
    ok ? s.c++ : s.w++;
    stats()[q.char] = s;
    Store.touchDay();
    Store.persist();
    if (ok) W.good++;
    else {
      if (!W.missed.includes(q)) W.missed.push(q);
      // Noch einmal in dieser Runde, ein paar Zeichen später
      if (W.queue.filter(k => k === q).length < 2) W.queue.splice(Math.min(W.i + 4, W.queue.length), 0, q);
    }
    W.i++;
    W.drawn = []; W.check = null; W.revealed = false;
    render();
  }

  // ---------- Darstellung ----------
  function render() {
    const el = root();
    if (!el) return;
    if (!W) return renderSetup(el);
    if (W.i >= W.queue.length) return renderEnd(el);
    const q = W.queue[W.i];
    const ex = W.revealed && example(q.char);
    el.innerHTML = `
      <div class="panel narrow kw">
        <div class="progress"><div class="progress-bar" style="width:${(W.i / W.queue.length) * 100}%"></div></div>
        <div class="quiz-meta"><span>Zeichen ${W.i + 1} / ${W.queue.length}</span><button class="link" data-kw="quit">Beenden</button></div>
        <div class="kw-prompt"><span class="kw-romaji">${q.romaji}</span>
          <button class="secondary" data-kw="say" aria-label="Anhören">▶</button>
          <span class="hint">${q.script === "kata" ? "Katakana" : "Hiragana"}</span></div>
        ${W.revealed ? `
          ${W.check ? `
            <div class="draw-compare">
              <figure><div class="kanji-stage">${KanjiDraw.svg(W.drawn, W.check)}</div><figcaption class="hint">Deine Zeichnung</figcaption></figure>
              <figure><div class="kanji-stage" id="kw-stage"></div><figcaption class="hint">Richtig</figcaption></figure>
            </div>
            <p class="draw-verdict ${W.check.verdict}">${escapeHtml(W.check.text)}</p>`
            : `<div class="kanji-stage" id="kw-stage"></div>`}
          <div class="row center"><button class="secondary" data-kw="replay">↻ Strichfolge</button></div>
          ${imageOf(q.char) ? `<figure class="kw-image"><img src="${imageOf(q.char)}" alt="Merkbild zu ${q.char}">
            <figcaption><a href="${credit(q.char)}" target="_blank" rel="noopener">Bild: Ikou · CC BY-SA 3.0</a></figcaption></figure>` : ""}
          ${mnemonic(q.char) ? `<p class="kw-merk">${mnemonic(q.char)}</p>` : ""}
          ${ex ? `<p class="kw-example">Zum Beispiel: <span class="jp">${wordHtml(ex)}</span> · ${escapeHtml(DICT[ex].de || "")}</p>` : ""}`
        : `
          <div class="draw-pad" id="kw-pad"></div>
          <div class="row center draw-tools">
            <button class="secondary" data-kw="undo">↶ Strich zurück</button>
            <button class="secondary" data-kw="clear">Löschen</button>
          </div>`}
        <div class="row center rate-row">
          ${W.revealed ? `
            <button class="rate bad ${W.check && W.check.verdict === "again" ? "suggest" : ""}" data-kw="again">Noch nicht <kbd>1</kbd></button>
            <button class="rate good ${W.check && W.check.verdict === "good" ? "suggest" : ""}" data-kw="good">Gewusst <kbd>2</kbd></button>`
            : `<button class="primary big" data-kw="reveal" id="kw-reveal">${W.drawn.length ? "Prüfen & aufdecken" : "Aufdecken"} <kbd>Leertaste</kbd></button>`}
        </div>
      </div>`;
    if (W.revealed) KanjiStrokes.render($("#kw-stage", el), q.char, { animate: true });
    else pad = KanjiDraw.pad($("#kw-pad", el), {
      strokes: W.drawn,
      onChange: st => { $("#kw-reveal", el).firstChild.textContent = st.length ? "Prüfen & aufdecken " : "Aufdecken "; },
    });
  }

  function renderSetup(el) {
    const p = prefs();
    const script = p.kanaWriteScript || "kata";
    // Die schwierigsten Zeichen dieser Schrift
    const hard = CHARS.filter(k => k.script === script)
      .map(k => ({ k, s: stat(k.char) })).filter(x => x.s.w > 0)
      .sort((a, b) => (b.s.w - b.s.c * 0.5) - (a.s.w - a.s.c * 0.5)).slice(0, 12);
    const seg = (key, val, opts) => `<div class="segmented">${opts.map(([v, t]) =>
      `<button data-kw-set="${key}" data-v="${v}" class="${String(val) === v ? "active" : ""}">${t}</button>`).join("")}</div>`;
    el.innerHTML = `
      <div class="panel narrow">
        <h2>Kana schreiben</h2>
        <p class="hint">Du siehst die Lesung, schreibst das Zeichen mit dem Finger und vergleichst mit der Strichfolge. Keine Kartei – schwierige Zeichen kommen einfach öfter dran.</p>
        <div class="field"><label>Schrift</label>${seg("kanaWriteScript", script, [["kata", "Katakana"], ["hira", "Hiragana"]])}</div>
        <div class="field"><label>Zeichen</label>${seg("kanaWriteDakuten", p.kanaWriteDakuten ? "1" : "0", [["0", "Grundzeichen"], ["1", "mit Dakuten (ガ, パ …)"]])}</div>
        <div class="field"><label>Zeichen pro Runde</label>${seg("kanaWriteCount", p.kanaWriteCount || "10", [["10", "10"], ["20", "20"]])}</div>
        <button class="primary big" data-kw="start">Los geht's</button>
        ${hard.length ? `<p class="hint kw-hard">Fällt dir noch schwer: ${hard.map(x => `<span class="jp">${x.k.char}</span>`).join(" ")}</p>` : ""}
      </div>`;
  }

  function renderEnd(el) {
    const total = W.queue.length;
    el.innerHTML = `
      <div class="panel narrow center">
        <h2>お疲れさま！</h2>
        <div class="result-score">${W.good} / ${total}</div>
        ${W.missed.length ? `<p class="hint">Zum Wiederholen:</p>
          <div class="result-list">${W.missed.map(k => `<span><span class="jp">${k.char}</span> ${k.romaji}</span>`).join("")}</div>` : `<p>Alles gewusst!</p>`}
        <div class="row center">
          <button class="primary" data-kw="start">Nochmal</button>
          <button class="secondary" data-kw="setup">Einstellungen</button>
        </div>
      </div>`;
  }

  document.addEventListener("click", e => {
    const el = root();
    if (!el || !el.contains(e.target)) return;
    const set = e.target.closest("[data-kw-set]");
    if (set) {
      const key = set.dataset.kwSet;
      prefs()[key] = key === "kanaWriteDakuten" ? set.dataset.v === "1" : set.dataset.v;
      Store.persist(false);
      render();
      return;
    }
    const b = e.target.closest("[data-kw]");
    if (!b) return;
    const q = W && W.queue[W.i];
    switch (b.dataset.kw) {
      case "start": start(); break;
      case "setup": case "quit": W = null; render(); break;
      case "say": if (q) Speech.say(q.char, 0.85); break;
      case "undo": if (pad) pad.undo(); break;
      case "clear": if (pad) pad.clear(); break;
      case "reveal": reveal(); break;
      case "replay": if (q) KanjiStrokes.render($("#kw-stage"), q.char, { animate: true }); break;
      case "again": rate(false); break;
      case "good": rate(true); break;
    }
  });

  function onKey(e) {
    if (!W || W.i >= W.queue.length || e.target.tagName === "INPUT" || $("#kana-write-wrap").classList.contains("hidden")) return;
    if (!W.revealed && (e.key === " " || e.key === "Enter")) { e.preventDefault(); reveal(); }
    else if (W.revealed && e.key === "1") rate(false);
    else if (W.revealed && e.key === "2") rate(true);
  }

  return { render, onKey, images };
})();
