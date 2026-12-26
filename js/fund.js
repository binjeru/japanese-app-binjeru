"use strict";
// Fundstücke: echte Sätze (Manga-Panel, Spielszene, Filmzeile …) mit Bild entschlüsseln.
// Ein Fundstück = Bild (optional) + ein Satz + Übersetzung (optional) + Ton (optional), in Kategorien.
// Kategorien als Kacheln (Name direkt im Titel bearbeitbar, Titelbild als Link oder Datei). In einer Kategorie
// alle Fundstücke in der angelegten Reihenfolge, filterbar nach dem Punkt (Prognose ● / ◐ / ○: keine, höchstens 2
// oder mehr Wörter, die weder bekannt noch in der Lernkartei sind) und nach Lernpotenzial (ein neues Wort aus den
// Top 2000 bzw. ein neues Wort, dessen Kanji alle schon bei Heisig gelernt sind). Ein Fundstück: Satz mit Furigana (abschaltbar)
// → Auflösung (Übersetzung, Quelle, Originalton oder Browser-Stimme, Wörter) → Selbsteinschätzung → nächstes der Liste.
//
// Daten im Lernstand (Store.db.fund, wird wie alles andere abgeglichen und gesichert):
//   cats:  [{ id, name, addedAt, cover (Bild-Link) | coverMedia (eigenes Bild) }]
//   items: [{ id, cat, toks: [Schlüssel …], de, img, audio, src, ord, addedAt, n, last, res }]   ord: Platz im Paket   res: "good" | "part" | "bad"
//   dict:  { Schlüssel: Wörterbucheintrag } – Wörter der Fundstücke, die nicht im Wörterbuch der Geschichten stehen
// Bilder und Ton: je Datei fundstuecke/<medienId>.json = { type, data (base64) } über Sync.files (Server bzw.
// privates Daten-Repo), im Browser in IndexedDB. Ohne Anmeldung bleibt alles nur in diesem Browser.
// Die Inhalte (z. B. Manga-Panels) gehören nie ins öffentliche Repo.

const Fund = (() => {
  const root = $("#fund");
  const DIR = "fundstuecke";
  const OPEN_MAX = 2;                       // bis so viele neue Wörter: Prognose ◐
  const IMG_MAX = 1000;                     // längste Bildseite in Pixeln (beim Anlegen)
  const RES = { good: { label: "✓ verstanden", cls: "good" }, part: { label: "teilweise", cls: "part" }, bad: { label: "noch nicht", cls: "bad" } };

  const F = () => Store.db.fund;
  const isPunct = k => Segmenter.PUNCT.test(k) || !DICT[k];
  let view = { name: "home" };              // home | cat (id) | new | round
  let R = null;                             // offenes Fundstück: { queue (Liste der Ansicht), idx, step, cat }
  let draftImg = null;                      // neues Fundstück: { type, data }

  // ---------- Wörterbuch der Fundstücke ins gemeinsame DICT ----------
  const mergeDict = () => Content.addDict(F().dict);
  mergeDict();
  Store.onChange(mergeDict);
  let kIndexCache = null;
  function kIndex() {
    if (!kIndexCache) { kIndexCache = {}; for (const [key, w] of Object.entries(DICT)) if (w.k && !kIndexCache[w.k]) kIndexCache[w.k] = key; }
    return kIndexCache;
  }

  // ---------- Wörter und Prognose ----------
  function vids(item) {
    const out = [];
    for (const k of item.toks) {
      if (isPunct(k)) continue;
      const v = Content.vocabIdOf(k);
      if (v && DICT[v] && Content.isLearnable(v) && !out.includes(v)) out.push(v);
    }
    return out;
  }
  const isOpen = v => ["unknown", "saved"].includes(Store.mastery(v));
  const openWords = item => vids(item).filter(isOpen);
  // Prognose, wie gut sich ein Satz lesen lässt: ● alle Wörter bekannt oder in der Lernkartei,
  // ◐ 1–2 neue Wörter, ○ mehr
  const PROG = {
    green: { icon: "●", label: "lesbar", text: "alle Wörter bekannt" },
    half: { icon: "◐", label: "fast lesbar", text: "" },
    red: { icon: "○", label: "noch schwer", text: "" },
  };
  const PROG_ORDER = ["green", "half", "red"];
  function prognosis(item) {
    const n = openWords(item).length;
    return n === 0 ? "green" : n <= OPEN_MAX ? "half" : "red";
  }
  const crackable = item => prognosis(item) !== "red";
  const dot = p => `<span class="fund-prog ${p}" title="Prognose: ${PROG[p].label}" aria-label="${PROG[p].label}"></span>`;
  const progDot = item => dot(prognosis(item));
  const openText = item => { const n = openWords(item).length; return n ? `${n} ${n === 1 ? "neues Wort" : "neue Wörter"}` : "alle Wörter bekannt"; };
  // Reihenfolge: Platz im Paket (ord, z. B. Kartennummer), eigene Fundstücke danach in der Reihenfolge des Anlegens
  const itemsOf = catId => F().items.filter(i => i.cat === catId)
    .sort((a, b) => (a.ord ?? Infinity) - (b.ord ?? Infinity) || (a.addedAt || 0) - (b.addedAt || 0));
  const catName = id => (F().cats.find(c => c.id === id) || {}).name || "–";
  const text = item => item.toks.join("");

  // ---------- Bilder und Ton ----------
  const idb = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open("binjeru-fundstuecke", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("media");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const tx = (mode, fn) => open().then(db => new Promise((res, rej) => {
      const t = db.transaction("media", mode);
      const req = fn(t.objectStore("media"));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    }));
    return { get: k => tx("readonly", s => s.get(k)), put: (k, v) => tx("readwrite", s => s.put(v, k)), del: k => tx("readwrite", s => s.delete(k)) };
  })();
  const urls = {};
  async function mediaUrl(id) {
    if (!id) return null;
    if (urls[id]) return urls[id];
    let m = await idb.get(id).catch(() => null);
    if (!m && Sync.config) {
      try {
        const file = await Sync.files.get(`${DIR}/${id}.json`);
        if (file) { m = { ...JSON.parse(file.text), synced: true }; await idb.put(id, m); }
      } catch { /* offline oder nicht vorhanden */ }
    }
    return m ? (urls[id] = `data:${m.type};base64,${m.data}`) : null;
  }
  // Noch nicht hochgeladene Bilder/Töne zum Server bzw. ins Daten-Repo bringen
  let pushing = null;
  function pushMedia() {
    if (!Sync.config || pushing) return pushing;
    pushing = (async () => {
      const ids = new Set([...F().items.flatMap(i => [i.img, i.audio]), ...F().cats.map(c => c.coverMedia)].filter(Boolean));
      for (const id of ids) {
        const m = await idb.get(id).catch(() => null);
        if (!m || m.synced) continue;
        try {
          await Sync.files.put(`${DIR}/${id}.json`, JSON.stringify({ type: m.type, data: m.data }), `Fundstück ${id}`, null);
        } catch (err) { if (err.status !== 409 && !/409|already exists/i.test(err.message)) { console.warn(err); continue; } }
        await idb.put(id, { ...m, synced: true });
      }
    })().finally(() => { pushing = null; });
    return pushing;
  }
  // Bilder nach dem Zeichnen nachladen
  function hydrate() {
    for (const img of $$("img[data-media]", root)) {
      mediaUrl(img.dataset.media).then(u => { if (u) img.src = u; else img.closest(".fund-img-wrap")?.classList.add("missing"); });
    }
  }
  // Vorlesen: Originalton aus dem Paket, falls vorhanden, sonst die Browserstimme (Satzzeichen wie !!! weglassen, sonst stockt sie)
  let player = null;
  async function playItem(item) {
    Speech.cancel();
    if (player) { player.pause(); player = null; }
    const url = item.audio && await mediaUrl(item.audio);
    if (url) { player = new Audio(url); player.play().catch(() => {}); return; }
    Speech.say(item.toks.filter(k => !Segmenter.PUNCT.test(k)).join(""), 0.9);
  }

  // ---------- Darstellung ----------
  // Furigana über allen Kanji – Standard, lässt sich oben ausschalten (prefs.fundFuri = false)
  const furiOn = () => Store.db.prefs.fundFuri !== false;
  function lineHtml(item) {
    return item.toks.map((k, ti) => {
      if (isPunct(k)) return `<span class="punct">${escapeHtml(k)}</span>`;
      const v = Content.vocabIdOf(k);
      const learn = v && Content.isLearnable(v);
      const furi = furiOn() && DICT[k] && DICT[k].r;
      const cls = ["tok", learn ? `st-${Store.look(v)}` : ""].join(" ");
      return `<span class="${cls}" data-k="${escapeHtml(k)}" data-ti="${ti}">${furi ? furiganaHtml(k, DICT[k].r) : escapeHtml(k)}</span>`;
    }).join("");
  }
  const STATUS_LABEL = { known: "bekannt", learning: "Lernkartei", saved: "Merkliste", unknown: "neu" };
  function wordList(item) {
    const seen = new Set();
    return `<div class="fund-words">${item.toks.filter(k => !isPunct(k)).map(k => {
      const v = Content.vocabIdOf(k);
      if (!v || !Content.isLearnable(v) || seen.has(v)) return "";
      seen.add(v);
      const m = Store.mastery(v);
      return `<button class="fund-word st-${m}" data-k="${escapeHtml(k)}">
        <span class="jp">${furiganaHtml(k, DICT[k].r)}</span><span class="fw-de">${escapeHtml(DICT[k].de || DICT[v].de || "–")}</span><span class="fw-st">${STATUS_LABEL[m]}</span></button>`;
    }).join("")}</div>`;
  }
  const imgHtml = id => id ? `<div class="fund-img-wrap"><img class="fund-img" data-media="${id}" alt=""></div>` : "";
  const resTag = item => item.res ? `<span class="fund-res ${RES[item.res].cls}">${RES[item.res].label}</span>` : "";

  function render() {
    if (!root) return;
    if (R) return renderItem();
    if (view.name === "new") return renderNew();
    if (view.name === "cat") return renderCat(view.id);
    renderHome();
  }

  // Titelbild einer Kategorie: Link aus dem Netz (cover) oder eigenes Bild (coverMedia)
  function coverHtml(c, cls) {
    if (c.cover) return `<img class="${cls}" src="${escapeHtml(c.cover)}" referrerpolicy="no-referrer" alt="" onerror="this.classList.add('broken')">`;
    if (c.coverMedia) return `<img class="${cls}" data-media="${c.coverMedia}" alt="">`;
    return "";
  }

  function renderHome() {
    const cats = F().cats;
    root.innerHTML = `
      <p class="hint">Echte Sätze aus Manga, Spielen oder Filmen entschlüsseln. Der Punkt zeigt, wie gut du einen Satz lesen kannst:
        ${dot("green")} alle Wörter bekannt oder in der Lernkartei, ${dot("half")} 1–${OPEN_MAX} neue Wörter, ${dot("red")} mehr.</p>
      ${cats.length ? `<div class="fund-cats">${cats.map(c => {
        const n = itemsOf(c.id).length;
        return `<button class="fund-cat-tile" data-fd="cat" data-cat="${c.id}">
          <span class="fund-cover">${coverHtml(c, "fund-cover-img") || `<span class="fund-cover-empty">拾</span>`}</span>
          <span class="fund-cat-name">${escapeHtml(c.name)}</span>
          <span class="hint">${n} ${n === 1 ? "Fundstück" : "Fundstücke"}</span>
        </button>`;
      }).join("")}</div>` : `<div class="panel center"><p>Noch keine Fundstücke. Lege eine Kategorie an oder importiere ein Paket.</p></div>`}
      <div class="row center fund-actions">
        <button class="secondary" data-fd="new-cat">＋ Kategorie</button>
        <label class="secondary button-like">Paket importieren<input type="file" accept=".json,application/json" data-fd-file="import" hidden></label>
      </div>
      ${Sync.config ? "" : `<p class="hint center">Ohne Anmeldung bleiben Fundstücke nur in diesem Browser.</p>`}`;
    hydrate();
  }

  // Lernpotenzial: neue Wörter aus den Top 2000 (data/top2000.js, beim Öffnen nachgeladen) bzw. mit lauter
  // Kanji, die bei Heisig schon gelernt sind (mindestens Fach 1)
  let TOP = null;                           // Schreibweise → Nummer in den Top 2000
  function loadTop() {
    if (TOP || typeof TopWords === "undefined") return;
    TopWords.load().then(ws => {
      TOP = {};
      for (const t of ws) if (!TOP[t.w]) TOP[t.w] = t.n;
      if (view.name === "cat") render();
    }).catch(() => {});
  }
  const topNo = v => (TOP && (TOP[Content.display(v)] || TOP[v])) || null;
  const kanjiKnown = v => typeof Heisig !== "undefined" && Heisig.wordState(Content.display(v)).state === "all";
  const POT = {
    all: { label: "Alle" },
    top: { label: "⭐ Top 2000", hint: "Sätze mit einem neuen Wort aus den 2000 häufigsten Wörtern", tag: v => `⭐ Nr. ${topNo(v)}` },
    kanji: { label: "漢 Kanji bekannt", hint: "Sätze mit einem neuen Wort, dessen Kanji du alle schon kennst", tag: () => "漢" },
  };
  const potWords = (item, p) => openWords(item).filter(v => (p === "top" ? topNo(v) : kanjiKnown(v)));
  const potOf = () => (POT[Store.db.prefs.fundPot] ? Store.db.prefs.fundPot : "all");
  const potOk = (i, p = potOf()) => p === "all" || potWords(i, p).length > 0;

  // Filter der Kategorie nach dem Punkt (Prognose) und nach Lernpotenzial, kombinierbar; Reihenfolge immer wie angelegt
  const FILTERS = { all: "Alle", green: "Bekannt", half: "Teilweise", red: "Noch nicht" };
  const filterOf = () => (FILTERS[Store.db.prefs.fundFilter] ? Store.db.prefs.fundFilter : "all");
  const progOk = (i, f = filterOf()) => f === "all" || prognosis(i) === f;
  // Kapitel (oder Folge, Band …) aus der Quellenangabe, z. B. „One Piece, Kapitel 2“ → „Kapitel 2“
  const PART_RE = /(Kapitel|Folge|Episode|Band|Teil|Akt)\s*\d+/;
  const partOf = i => (i.src || "").match(PART_RE)?.[0] || "";
  const partsIn = id => [...new Set(itemsOf(id).map(partOf))];
  const partSel = id => { const v = (Store.db.prefs.fundPart || {})[id], ps = partsIn(id); return ps.length > 1 && ps.includes(v) ? v : "all"; };
  const partOk = (i, s = partSel(i.cat)) => s === "all" || partOf(i) === s;
  const filtered = id => itemsOf(id).filter(i => progOk(i) && potOk(i) && partOk(i));
  // Unter dem Satz: mit Lernpotenzial-Filter die passenden Wörter, sonst die Anzahl neuer Wörter
  function rowHint(i) {
    const p = potOf();
    if (p === "all") return openText(i);
    const n = openWords(i).length, hits = potWords(i, p);
    return `neu: ${hits.map(v => `<b>${escapeHtml(Content.display(v))}</b> ${POT[p].tag(v)}`).join(", ")}${n > hits.length ? ` · +${n - hits.length} ${n - hits.length === 1 ? "weiteres neues Wort" : "weitere neue Wörter"}` : ""}`;
  }

  function renderCat(id) {
    const c = F().cats.find(x => x.id === id);
    if (!c) { view = { name: "home" }; return renderHome(); }
    const all = itemsOf(id), items = filtered(id), f = filterOf(), p = potOf();
    const count = k => all.filter(i => partOk(i) && potOk(i) && progOk(i, k)).length;
    const potCount = k => all.filter(i => partOk(i) && progOk(i) && potOk(i, k)).length;
    const parts = partsIn(id), ps = partSel(id);
    const partCount = k => all.filter(i => progOk(i) && potOk(i) && partOk(i, k)).length;
    root.innerHTML = `
      <div class="row"><button class="link" data-fd="home">← Fundstücke</button></div>
      <div class="fund-cat-header">
        <button class="fund-cover big" data-fd="cover" title="Titelbild ändern">
          ${coverHtml(c, "fund-cover-img") || `<span class="fund-cover-add">＋<small>Bild</small></span>`}</button>
        <div class="fund-cat-title">
          <input class="fund-name-input" value="${escapeHtml(c.name)}" data-fd-name="${c.id}" aria-label="Name der Kategorie" maxlength="60">
          <span class="hint">${all.length} ${all.length === 1 ? "Fundstück" : "Fundstücke"}</span>
        </div>
      </div>
      ${view.coverEdit ? `<div class="panel fund-cover-edit">
        <label>Bild aus dem Netz (Link zur Bilddatei, z. B. ein Cover)
          <input type="url" id="fc-url" placeholder="https://…" value="${escapeHtml(c.cover || "")}"></label>
        <div class="row">
          <button class="primary" data-fd="cover-save">Übernehmen</button>
          <label class="secondary button-like">Bild-Datei wählen<input type="file" accept="image/*" data-fd-file="cover" hidden></label>
          ${c.cover || c.coverMedia ? `<button class="link" data-fd="cover-del">Bild entfernen</button>` : ""}
          <button class="link" data-fd="cover-close">Abbrechen</button>
        </div>
        <p class="hint">Rechtsklick bzw. lange auf ein Bild drücken → „Bildadresse kopieren“. Links werden nur angezeigt, nicht kopiert.</p>
      </div>` : ""}
      ${parts.length > 1 ? `<div class="segmented small fund-filter fund-part" aria-label="Kapitel">${["all", ...parts].map(k =>
        `<button data-fd="part" data-v="${escapeHtml(k)}" class="${ps === k ? "active" : ""}">${k === "all" ? "Alle" : escapeHtml(k || "Ohne Kapitel")} (${partCount(k)})</button>`).join("")}</div>` : ""}
      ${all.length ? `<div class="segmented small fund-filter">${Object.entries(FILTERS).map(([k, t]) =>
        `<button data-fd="filter" data-v="${k}" class="${f === k ? "active" : ""}">${k === "all" ? "" : dot(k) + " "}${t} (${count(k)})</button>`).join("")}</div>
      <div class="segmented small fund-filter fund-pot" aria-label="Lernpotenzial">${Object.entries(POT).map(([k, o]) =>
        `<button data-fd="pot" data-v="${k}" class="${p === k ? "active" : ""}"${o.hint ? ` title="${o.hint}"` : ""}>${o.label}${k === "top" && !TOP ? "" : ` (${potCount(k)})`}</button>`).join("")}</div>
      ${POT[p].hint ? `<p class="hint fund-pot-hint">${POT[p].hint}.</p>` : ""}` : ""}
      ${items.length ? `<div class="fund-list">${items.map(i => `
        <button class="fund-row" data-fd="one" data-id="${i.id}">
          ${i.img ? `<img class="fund-thumb" data-media="${i.img}" alt="">` : `<span class="fund-thumb empty">文</span>`}
          <span class="fund-row-text"><span class="jp">${escapeHtml(text(i))}</span>
          <span class="hint">${rowHint(i)}${i.res ? ` · ${resTag(i)}` : ""}</span></span>
          ${progDot(i)}</button>`).join("")}</div>`
        : `<p class="hint">${all.length ? "In diesem Filter ist gerade nichts." : "Noch leer."}</p>`}
      <div class="row center">
        <button class="secondary" data-fd="new" data-cat="${id}">＋ Fundstück</button>
        ${all.length ? "" : `<button class="link" data-fd="del-cat" data-cat="${id}">Kategorie löschen</button>`}
      </div>`;
    hydrate();
  }

  function renderNew() {
    const cats = F().cats;
    root.innerHTML = `
      <div class="row"><button class="link" data-fd="${view.cat ? "cat" : "home"}" data-cat="${view.cat || ""}">← Zurück</button></div>
      <div class="panel fund-new">
        <h2>Neues Fundstück</h2>
        <label>Kategorie
          <select id="fn-cat">${cats.map(c => `<option value="${c.id}"${c.id === view.cat ? " selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}
          <option value="">＋ Neue Kategorie …</option></select></label>
        <label>Bild (Screenshot, Foto)
          <input type="file" accept="image/*" data-fd-file="img"></label>
        <div id="fn-preview">${draftImg ? `<img class="fund-img" src="data:${draftImg.type};base64,${draftImg.data}" alt="">` : ""}</div>
        <label>Satz auf Japanisch
          <textarea id="fn-text" rows="3" placeholder="z. B. 風は東"></textarea></label>
        <label>Übersetzung (freiwillig)
          <input id="fn-de" type="text" placeholder="Der Wind kommt von Osten."></label>
        <p class="hint">Die App zerlegt den Satz selbst in Wörter (dafür braucht sie beim ersten Mal eine Internetverbindung).</p>
        <p id="fn-status" class="hint"></p>
        <div class="row"><button class="primary" data-fd="save-new">Speichern</button></div>
      </div>`;
  }

  // Ein Fundstück entschlüsseln; queue = die Liste, aus der es geöffnet wurde (mit Filter), danach geht es weiter
  function renderItem() {
    const item = F().items.find(i => i.id === R.queue[R.idx]);
    if (!item) { closeItem(); return; }
    const revealed = R.step >= 2;
    root.innerHTML = `
      <div class="session-top">
        <button class="link on-page" data-fd="end">← ${escapeHtml(catName(item.cat))}</button>
        <span class="fund-nav">
          <button class="link on-page fund-furi-toggle" data-fd="furi" title="Lesungen über den Kanji ein- oder ausblenden">${furiOn() ? "ふりがな aus" : "ふりがな an"}</button>
          <button class="icon-btn" data-fd="prev" ${R.idx ? "" : "disabled"} title="Vorheriges">‹</button>
          <span class="hint on-page">${R.idx + 1} / ${R.queue.length}</span>
          <button class="icon-btn" data-fd="next" ${R.idx < R.queue.length - 1 ? "" : "disabled"} title="Nächstes">›</button>
        </span>
      </div>
      <div class="panel fund-card ${revealed ? "revealed" : ""}">
        ${imgHtml(item.img)}
        <p class="fund-line jp">${lineHtml(item)}</p>
        <p class="hint center">${progDot(item)} ${openText(item)}${revealed ? "" : " · Wörter antippen zum Nachschlagen"}</p>
        ${revealed ? `
          ${item.de ? `<p class="fund-de">${escapeHtml(item.de)}</p>` : `<p class="hint">Keine Übersetzung hinterlegt – frag Claude, wenn du unsicher bist.</p>`}
          ${item.src ? `<p class="hint center fund-src">${escapeHtml(item.src)}</p>` : ""}
          ${wordList(item)}
          <div class="row center">
            <button class="secondary" data-fd="play">🔊 Anhören</button>
            <button class="secondary" data-fd="claude">Claude fragen ↗</button>
            <button class="link" data-fd="delete" data-id="${item.id}">Löschen</button>
          </div>
          <div class="row center rate-row">
            <button class="rate bad" data-fd="rate" data-res="bad">Noch nicht <kbd>1</kbd></button>
            <button class="rate ctx" data-fd="rate" data-res="part">Teilweise <kbd>2</kbd></button>
            <button class="rate good" data-fd="rate" data-res="good">Verstanden <kbd>3</kbd></button>
          </div>` : `
          <div class="row center reveal-row">
            <button class="primary big" data-fd="reveal">Auflösen <kbd>Enter</kbd></button>
          </div>`}
      </div>`;
    hydrate();
    if (revealed && R.autoplay) { R.autoplay = false; playItem(item); }
  }

  // ---------- Aktionen ----------
  function openItem(id, queue) {
    const it = F().items.find(i => i.id === id);
    if (!it) return;
    const q = queue && queue.includes(id) ? queue : [id];
    R = { queue: q, idx: q.indexOf(id), step: 0, cat: it.cat };
    render();
    window.scrollTo(0, 0);
  }
  function go(delta) {
    const idx = R.idx + delta;
    if (idx < 0 || idx >= R.queue.length) return false;
    R.idx = idx;
    R.step = 0;
    render();
    window.scrollTo(0, 0);
    return true;
  }
  function closeItem() {
    const cat = R ? R.cat : null;
    R = null;
    view = cat ? { name: "cat", id: cat } : { name: "home" };
    render();
  }
  // Einschätzen speichern, dann zum nächsten Fundstück der Liste (am Ende zurück zur Liste)
  function rate(res) {
    const item = F().items.find(i => i.id === R.queue[R.idx]);
    if (item) {
      item.res = res;
      item.n = (item.n || 0) + 1;
      item.last = Date.now();
      Store.persist();
    }
    if (!go(1)) closeItem();
  }
  function reveal() { R.step = 2; R.autoplay = true; render(); }

  // Name der Kategorie direkt im Titel bearbeiten (gespeichert beim Tippen)
  let nameTimer = null;
  function onNameInput(e) {
    const inp = e.target.closest("[data-fd-name]");
    if (!inp) return;
    const c = F().cats.find(x => x.id === inp.dataset.fdName);
    const name = inp.value.trim();
    if (!c || !name) return;
    c.name = name;
    clearTimeout(nameTimer);
    nameTimer = setTimeout(() => Store.persist(), 400);
  }
  async function setCover(c, { url = null, img = null } = {}) {
    if (c.coverMedia) { await idb.del(c.coverMedia).catch(() => {}); delete urls[c.coverMedia]; }
    delete c.cover; delete c.coverMedia;
    if (url) c.cover = url;
    if (img) { c.coverMedia = newId(`cover-${c.id}`); await idb.put(c.coverMedia, { ...img, synced: false }); }
    Store.persist();
    pushMedia();
    view.coverEdit = false;
    render();
  }

  const slug = s => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30);
  const newId = prefix => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  function addCat(name) {
    name = String(name || "").trim();
    if (!name) return null;
    const have = F().cats.find(c => c.name.toLowerCase() === name.toLowerCase());
    if (have) return have.id;
    const id = slug(name) || newId("k");
    F().cats.push({ id: F().cats.some(c => c.id === id) ? newId(id) : id, name, addedAt: Date.now() });
    Store.persist();
    return F().cats[F().cats.length - 1].id;
  }

  // Bild verkleinern (längste Seite IMG_MAX) und als JPEG speichern
  function readImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, IMG_MAX / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        const g = c.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        res({ type: "image/jpeg", data: c.toDataURL("image/jpeg", 0.82).split(",")[1] });
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Bild konnte nicht gelesen werden")); };
      img.src = url;
    });
  }

  // Neues Wort aus der Zerlegung ins Fundstück-Wörterbuch (Grundform wird mit angelegt)
  function ensureEntry(seg) {
    const d = F().dict, k = seg.s;
    if (seg.punct || DICT[k] || d[k]) return;
    if (seg.base && seg.base !== k) {
      let b = DICT[seg.base] ? seg.base : kIndex()[seg.base] || (d[seg.base] ? seg.base : null);
      if (!b) {
        const br = Segmenter.readingFor(seg.base);
        d[seg.base] = withRank({ r: br, de: Segmenter.lookupDe(seg.base, br), pos: seg.pos || "" }, seg.base);
        b = seg.base;
      }
      d[k] = { r: seg.r, base: b };
    } else {
      d[k] = withRank({ r: seg.r, de: Segmenter.lookupDe(k, seg.r), pos: seg.pos || "" }, k);
    }
  }
  // Häufigkeitsplatz mitspeichern (die Rangliste der App kennt nur Wörter aus den Geschichten)
  function withRank(e, form) {
    const p = Segmenter.rankOf(form, e.pos);
    if (p) e.rank = p;
    return e;
  }

  async function saveNew() {
    const status = $("#fn-status");
    let cat = $("#fn-cat").value;
    const jp = $("#fn-text").value.replace(/\s+/g, " ").trim();
    const de = $("#fn-de").value.trim();
    if (!jp) { status.textContent = "Bitte den japanischen Satz eintragen."; return; }
    if (!cat) { cat = addCat(prompt("Name der neuen Kategorie:")); if (!cat) return; }
    status.textContent = "Zerlege den Satz …";
    try { await Segmenter.ready(); }
    catch { status.textContent = "Die Wortzerlegung konnte nicht geladen werden – Internetverbindung nötig."; return; }
    const segs = Segmenter.segment(jp, F().dict);
    segs.forEach(ensureEntry);
    mergeDict();
    kIndexCache = null;
    const id = newId("f");
    const item = { id, cat, toks: segs.map(s => s.s), de, img: null, audio: null, src: "", addedAt: Date.now() };
    if (draftImg) { item.img = `${id}-bild`; await idb.put(item.img, { ...draftImg, synced: false }); }
    F().items.push(item);
    Store.persist();
    draftImg = null;
    pushMedia();
    toast("Fundstück gespeichert");
    view = { name: "cat", id: cat };
    render();
  }

  // Paket (JSON) mit Kategorien, Fundstücken, Wörterbuch und Medien übernehmen; Vorhandenes bleibt
  async function importPack(file) {
    let pack;
    try { pack = JSON.parse(await file.text()); } catch { toast("Datei ist kein Fundstück-Paket"); return; }
    if (!pack || pack.type !== "binjeru-fundstuecke") { toast("Datei ist kein Fundstück-Paket"); return; }
    for (const c of pack.cats || []) {
      const cover = c.cover ? { cover: c.cover } : c.coverMedia ? { coverMedia: c.coverMedia } : {};
      const have = F().cats.find(x => x.id === c.id);
      if (!have) F().cats.push({ id: c.id, name: c.name, addedAt: Date.now(), ...cover });
      else if (!have.cover && !have.coverMedia) Object.assign(have, cover);   // Titelbild nur ergänzen, nie ersetzen
    }
    for (const [k, e] of Object.entries(pack.dict || {})) if (!F().dict[k] && !DICT[k]) F().dict[k] = e;
    let n = 0, voiced = 0;
    for (const it of pack.items || []) {
      const have = F().items.find(x => x.id === it.id);
      if (have) {
        if (have.ord == null && it.ord != null) have.ord = it.ord;
        if (!have.audio && it.audio) { have.audio = it.audio; voiced++; }   // Ton nachträglich ergänzen (z. B. VOICEVOX)
        continue;
      }
      F().items.push({ ...it, addedAt: Date.now() });
      n++;
    }
    for (const [id, m] of Object.entries(pack.media || {})) await idb.put(id, { type: m.type, data: m.data, synced: false });
    mergeDict();
    kIndexCache = null;
    Store.persist();
    pushMedia();
    toast(`${n} ${n === 1 ? "Fundstück" : "Fundstücke"} übernommen${voiced ? ` · bei ${voiced} Ton ergänzt` : ""}`);
    render();
  }

  async function removeItem(id) {
    const item = F().items.find(i => i.id === id);
    if (!item || !confirm("Dieses Fundstück löschen?")) return;
    F().items = F().items.filter(i => i.id !== id);
    Store.persist();
    for (const m of [item.img, item.audio].filter(Boolean)) {
      if (F().items.some(i => i.img === m || i.audio === m)) continue;   // Bild wird noch gebraucht
      await idb.del(m).catch(() => {});
      delete urls[m];
      if (Sync.config) {
        try { const f = await Sync.files.get(`${DIR}/${m}.json`); if (f) await Sync.files.del(`${DIR}/${m}.json`, f.sha); } catch { /* später egal */ }
      }
    }
    R = null;
    view = { name: "cat", id: item.cat };
    render();
  }

  function claude(item) {
    const p = `Erkläre mir diesen japanischen Satz Wort für Wort auf Deutsch (Lesung, Bedeutung, Grammatik, natürliche Übersetzung). Ich lerne seit ein paar Monaten Japanisch (etwa N5–N4).\n\n${text(item)}`;
    window.open(`https://claude.ai/new?q=${encodeURIComponent(p)}`, "_blank", "noopener");
  }

  // ---------- Ereignisse ----------
  function onClick(e) {
    const tok = e.target.closest(".tok[data-k], .fund-word[data-k]");
    if (tok && R) {
      // Satz aus einer Geschichte mitgeben: Beispiel in den Wortdetails, und die Merkliste weiss, welche Geschichte sie laden muss
      const s = Content.firstSentenceAny(Content.vocabIdOf(tok.dataset.k));
      const item = F().items.find(i => i.id === R.queue[R.idx]);
      WordSheet.open(tok.dataset.k, s ? s.id : null, item ? { fund: { cat: item.cat, id: item.id } } : null);
      return;
    }
    const b = e.target.closest("[data-fd]");
    if (!b) return;
    const item = R && F().items.find(i => i.id === R.queue[R.idx]);
    switch (b.dataset.fd) {
      case "home": R = null; view = { name: "home" }; render(); break;
      case "cat": view = { name: "cat", id: b.dataset.cat }; render(); window.scrollTo(0, 0); break;
      case "new": draftImg = null; view = { name: "new", cat: b.dataset.cat }; render(); break;
      case "new-cat": { const id = addCat(prompt("Name der neuen Kategorie (z. B. Ocarina of Time):")); if (id) { view = { name: "cat", id }; render(); } break; }
      case "cover": view.coverEdit = !view.coverEdit; render(); break;
      case "cover-close": view.coverEdit = false; render(); break;
      case "cover-save": {
        const c = F().cats.find(x => x.id === view.id), url = $("#fc-url").value.trim();
        if (c && /^https?:\/\/\S+$/i.test(url)) setCover(c, { url });
        else toast("Bitte einen Link einfügen, der mit https:// beginnt");
        break;
      }
      case "cover-del": { const c = F().cats.find(x => x.id === view.id); if (c) setCover(c); break; }
      case "filter": Store.db.prefs.fundFilter = b.dataset.v; Store.persist(); render(); break;
      case "pot": Store.db.prefs.fundPot = b.dataset.v; Store.persist(); render(); break;
      case "part": Store.db.prefs.fundPart = { ...(Store.db.prefs.fundPart || {}), [view.id]: b.dataset.v }; Store.persist(); render(); break;
      case "del-cat":
        if (confirm("Leere Kategorie löschen?")) { F().cats = F().cats.filter(c => c.id !== b.dataset.cat); Store.persist(); view = { name: "home" }; render(); }
        break;
      case "one": openItem(b.dataset.id, filtered(view.id).map(i => i.id)); break;
      case "end": closeItem(); break;
      case "prev": go(-1); break;
      case "next": go(1); break;
      case "furi": Store.db.prefs.fundFuri = !furiOn(); Store.persist(); render(); break;
      case "reveal": reveal(); break;
      case "play": if (item) playItem(item); break;
      case "claude": if (item) claude(item); break;
      case "rate": rate(b.dataset.res); break;
      case "save-new": saveNew(); break;
      case "delete": removeItem(b.dataset.id); break;
    }
  }
  function onChangeInput(e) {
    const inp = e.target.closest("[data-fd-file]");
    if (!inp || !inp.files || !inp.files[0]) return;
    const file = inp.files[0];
    if (inp.dataset.fdFile === "import") { importPack(file); inp.value = ""; return; }
    if (inp.dataset.fdFile === "cover") {
      const c = F().cats.find(x => x.id === view.id);
      readImage(file).then(img => c && setCover(c, { img })).catch(err => toast(err.message));
      return;
    }
    readImage(file).then(img => {
      draftImg = img;
      $("#fn-preview").innerHTML = `<img class="fund-img" src="data:${img.type};base64,${img.data}" alt="">`;
    }).catch(err => toast(err.message));
  }
  if (root) {
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChangeInput);
    root.addEventListener("input", onNameInput);
  }

  function onKey(e) {
    if (!R || R.idx >= R.queue.length || e.target.closest("input, textarea, select")) return;
    if (e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    if (R.step < 2 && (e.key === " " || e.key === "Enter")) { e.preventDefault(); reveal(); }
    else if (R.step >= 2 && e.key === "1") rate("bad");
    else if (R.step >= 2 && e.key === "2") rate("part");
    else if (R.step >= 2 && e.key === "3") rate("good");
    else if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
  }

  // Beim Öffnen: alle Geschichten laden (Wörterbuch und Wortstatus), offene Medien hochladen, zeichnen
  let loaded = false;
  async function open() {
    if (!loaded) {
      root.innerHTML = `<p class="hint center">Lädt …</p>`;
      await Content.loadAll();
      loaded = true;
      mergeDict();
      kIndexCache = null;
    }
    pushMedia();
    loadTop();
    render();
  }
  // Nach einer Änderung in den Wortdetails (Merkliste, bekannt) die Markierungen auffrischen
  document.addEventListener("wordstatus", () => { if (root && root.closest(".view.active")) render(); });

  // Für die Merkliste: Herkunft eines Worts aus einem Fundstück (Kategorie, Satz mit hervorgehobenem Wort)
  function origin(ref, vid) {
    if (!ref) return null;
    const item = F().items.find(i => i.id === ref.id);
    const html = item ? item.toks.map(k => {
      const hit = !isPunct(k) && Content.vocabIdOf(k) === vid;
      return `<span class="${hit ? "tok target" : ""}">${hit ? furiganaHtml(k, DICT[k].r) : escapeHtml(k)}</span>`;
    }).join("") : "";
    return { cat: ref.cat, catName: catName(ref.cat), html, de: item ? item.de || "" : "" };
  }
  const catOrder = id => F().cats.findIndex(c => c.id === id);
  // Fundstück als Satz für die Lernkartei (gleiche Form wie ein Geschichtensatz, mit fund-Verweis)
  function sentence(id) {
    const it = F().items.find(i => i.id === id);
    if (!it) return null;
    return { id: `fund:${it.id}`, storyId: null, fund: { cat: it.cat, id: it.id }, tokens: it.toks,
      vocabIds: it.toks.map(k => (isPunct(k) ? null : Content.vocabIdOf(k))), de: it.de || "",
      text: it.toks.filter(k => !Segmenter.PUNCT.test(k)).join("") };
  }
  // Ein einzelnes Fundstück öffnen (z. B. aus der Merkliste)
  function showItem(id) {
    const it = F().items.find(i => i.id === id);
    if (!it) { R = null; view = { name: "home" }; return; }
    R = { queue: [id], idx: 0, step: 0, cat: it.cat };
  }

  return { open, onKey, render, origin, catOrder, catName, showItem, sentence, importPack, pushMedia, prognosis, openWords };
})();
