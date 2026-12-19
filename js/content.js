"use strict";
// Inhalte: lädt Geschichten bei Bedarf (data/stories/<id>.js) und bereitet sie auf
// (Sätze mit IDs, Wortvorkommen, Häufigkeiten). Reine Lesesicht – speichert keinen Lernstand.

const Content = (() => {
  const NOT_LEARNABLE = new Set(["Partikel", "Satzendpartikel", "Kopula", "Name"]);
  const PUNCT_ROMAJI = { "。": ".", "、": ",", "！": "!", "？": "?", "「": "“", "」": "”" };
  const PUNCT = /^[。、「」！？…―\s]+$/;

  const vocabIdOf = key => (DICT[key] ? DICT[key].base || key : null);
  const vocab = id => DICT[id];
  // Robust auch für Wörter einer noch nicht geladenen (eigenen) Geschichte
  const display = id => (DICT[id] && DICT[id].k) || id;  // Schreibweise auf Karten
  const reading = id => (DICT[id] ? DICT[id].r : id);
  const isLearnable = id => !NOT_LEARNABLE.has(DICT[id].pos);
  const sayText = key => DICT[key].say || DICT[key].r;
  // Häufigkeitsrang im Japanischen (null = nicht in der Liste)
  const rank = id => (typeof FREQ_RANK !== "undefined" && FREQ_RANK[id]) || (DICT[id] && DICT[id].rank) || null;
  const byRank = (a, b) => (rank(a) || Infinity) - (rank(b) || Infinity);

  const catalog = STORY_CATALOG;
  const meta = id => catalog.find(m => m.id === id) || null;
  const sentences = {};       // id → Sentence
  const storiesById = {};     // nur geladene Geschichten
  const globalFreq = {};      // vocabId → Vorkommen in allen geladenen Geschichten
  const loading = {};         // id → Promise
  const waiting = {};         // id → resolve

  // Wörterbucheinträge einer Geschichte ergänzen (vorhandene Einträge haben Vorrang)
  function addDict(entries) {
    const added = Object.keys(entries || {}).filter(k => !DICT[k]);
    for (const k of added) DICT[k] = entries[k];
    for (const k of added) { const w = DICT[k]; if (!w.r && !(w.de === undefined && w.base)) w.r = k; }
    for (const k of added) {
      const w = DICT[k];
      if (!w.base) continue;
      if (!DICT[w.base]) { console.warn(`Grundform fehlt im DICT: „${w.base}“`); continue; }
      if (!w.r) w.r = DICT[w.base].r;
      if (w.de === undefined) w.de = DICT[w.base].de;
    }
  }

  // Wird von jeder Geschichtsdatei aufgerufen
  function register(raw) {
    addDict(raw.dict);
    const story = { ...meta(raw.id), ...raw, dictKeys: Object.keys(raw.dict || {}), flat: [], freq: {}, firstSentence: {} };
    story.scenes = raw.scenes.map((scene, si) => ({
      title: scene.title, index: si,
      sentences: scene.sentences.map((r, k) => {
        const tokens = r.jp.split("|");
        let pos = 0;
        const offsets = tokens.map(t => { const o = pos; pos += t.length; return o; });
        const vocabIds = tokens.map(vocabIdOf);
        const s = {
          id: `${story.id}/${si + 1}/${k + 1}`, storyId: story.id, sceneIndex: si, indexInScene: k,
          flatIndex: story.flat.length, tokens, offsets, vocabIds, text: tokens.join(""), de: r.de,
          shadow: !!r.shadow,   // von der Geschichte als Shadowing-Satz vorgeschlagen (siehe Store.importFavs)
        };
        for (const [ti, t] of tokens.entries()) {
          if (!DICT[t]) { if (!PUNCT.test(t)) console.warn(`Wort fehlt im DICT: „${t}“ (${s.id})`); continue; }
          const vid = vocabIds[ti];
          if (!DICT[vid]) { console.warn(`Grundform fehlt im DICT: „${vid}“`); continue; }
          story.freq[vid] = (story.freq[vid] || 0) + 1;
          globalFreq[vid] = (globalFreq[vid] || 0) + 1;
          if (!story.firstSentence[vid]) story.firstSentence[vid] = s.id;
        }
        sentences[s.id] = s;
        story.flat.push(s);
        return s;
      }),
    }));
    storiesById[story.id] = story;
    if (waiting[story.id]) { waiting[story.id](story); delete waiting[story.id]; }
    return story;
  }

  // Eigene Geschichten (aus dem privaten Daten-Repo, siehe own-stories.js): Katalogeintrag und Inhalt
  // liegen schon vor. Eingebaute Geschichten mit derselben ID haben Vorrang.
  const ownData = {};
  function addOwn(m, story) {
    const i = catalog.findIndex(x => x.id === m.id);
    if (i >= 0 && !catalog[i].own) return false;
    const entry = { ...m, sourceType: "own", own: true };
    if (i >= 0) catalog[i] = entry; else catalog.push(entry);
    ownData[m.id] = story;
    if (storiesById[m.id]) register(story);   // schon geladen → aktualisieren
    return true;
  }
  function removeOwn(id) {
    const i = catalog.findIndex(x => x.id === id && x.own);
    if (i >= 0) catalog.splice(i, 1);
    delete ownData[id];
    delete storiesById[id];
  }

  // Geschichte nachladen (per <script>, funktioniert auch ohne Server)
  function load(id) {
    if (storiesById[id]) return Promise.resolve(storiesById[id]);
    if (!meta(id)) return Promise.reject(new Error(`Unbekannte Geschichte: ${id}`));
    if (ownData[id]) return Promise.resolve(register(ownData[id]));
    if (!loading[id]) {
      loading[id] = new Promise((resolve, reject) => {
        waiting[id] = resolve;
        const el = document.createElement("script");
        el.src = `data/stories/${id}.js`;
        el.onerror = () => { delete loading[id]; delete waiting[id]; reject(new Error(`data/stories/${id}.js nicht gefunden`)); };
        document.head.appendChild(el);
      });
    }
    return loading[id];
  }
  const ensure = ids => Promise.all([...new Set(ids.filter(id => meta(id)))].map(id => load(id).catch(e => console.warn(e.message))));
  const loadAll = () => ensure(catalog.map(m => m.id));
  const storyIdOf = sentenceId => (sentenceId ? sentenceId.split("/")[0] : null);

  function romajiLine(tokens) {
    const line = tokens.map(t => {
      if (!DICT[t]) return PUNCT_ROMAJI[t] || t;
      return DICT[t].ro || kanaToRomaji(DICT[t].r);
    }).join(" ").replace(/ ([.,!?”])/g, "$1").replace(/“ /g, "“");
    return line.charAt(0).toUpperCase() + line.slice(1);
  }

  // ---------- Kanji statt Kana in der Anzeige ----------
  // Viele einfache Geschichten schreiben Wörter in Kana (そと), die Lernkartei zeigt sie mit Kanji (外).
  // Mit eingeschaltetem Kanji-Modus zeigen auch die Sätze die Kanji-Schreibweise aus dem Wörterbuch (k),
  // gebeugte Formen inklusive (みました → 見ました). Die Geschichtendateien bleiben unverändert.
  // Ausgenommen: Wörter, die man üblicherweise in Kana schreibt, Originaltexte (Aozora) und Wörter mit
  // Kanji außerhalb der 2200 Heisig-Kanji (z. B. 鞄, 嬉しい – im Alltag meist in Kana).
  const KANA_PREFERRED = new Set(["こと", "もの", "ところ", "わけ", "ころ", "できる", "よい", "うち", "おいしい", "むかしむかし"]);
  let kanjiMode = true;
  const commonKanji = s => typeof Heisig === "undefined" || [...s].filter(c => isKanji(c) && c !== "々").every(c => Heisig.byKanji(c));
  function kanjiSurface(t, storyId) {
    const k = kanjiCandidate(t, storyId);
    return k && commonKanji(k.s) ? k : null;
  }
  function kanjiCandidate(t, storyId) {
    if (!kanjiMode || isKanji(t)) return null;
    const m = meta(storyId);
    if (m && m.sourceType === "aozora") return null;
    const w = DICT[t];
    if (!w) return null;
    if (w.k && !KANA_PREFERRED.has(t)) return { s: w.k, r: w.r || t };
    const b = w.base && DICT[w.base];
    if (!b || !b.k || KANA_PREFERRED.has(w.base) || isKanji(w.base)) return null;
    // Grundform zerlegen: Kanji-Teil + Okurigana (見る/みる → 見 + る, 楽しい/たのしい → 楽 + しい)
    const bk = [...b.k], br = [...(b.r || w.base)];
    let suf = 0;
    while (suf < bk.length && suf < br.length && bk[bk.length - 1 - suf] === br[br.length - 1 - suf]) suf++;
    const kanjiPart = bk.slice(0, bk.length - suf).join(""), kanaPart = br.slice(0, br.length - suf).join("");
    if (!kanaPart || !t.startsWith(kanaPart)) return null;   // z. B. くる → きました: Stamm ändert sich
    return { s: kanjiPart + t.slice(kanaPart.length), r: t };
  }

  // Satz als HTML; Wörter antippbar. opts: { highlight: vocabId, furigana: bool, statusOf: fn, classOf: fn(vid) }
  function sentenceHtml(s, opts = {}) {
    return s.tokens.map((t, ti) => {
      const w = DICT[t];
      if (!w) return `<span class="punct">${escapeHtml(t)}</span>`;
      const vid = s.vocabIds[ti];
      const cls = ["tok"];
      if (opts.highlight && vid === opts.highlight) cls.push("target");
      if (opts.statusOf && isLearnable(vid)) cls.push(`st-${opts.statusOf(vid)}`);
      if (opts.classOf && opts.classOf(vid)) cls.push(opts.classOf(vid));
      const kj = kanjiSurface(t, s.storyId);
      const inner = kj ? (opts.furigana === false ? escapeHtml(kj.s) : furiganaHtml(kj.s, kj.r))
        : opts.furigana === false ? escapeHtml(t) : furiganaHtml(t, w.r);
      return `<span class="${cls.join(" ")}" data-k="${escapeHtml(t)}" data-sid="${s.id}" data-ti="${ti}"${opts.tabbable ? ' tabindex="0"' : ""}>${inner}</span>`;
    }).join("");
  }

  // Wörter einer Geschichte, nach Häufigkeit sortiert (für Wortschatz-Check und Vorschläge)
  function storyVocab(storyId) {
    const story = storiesById[storyId];
    return story ? Object.keys(story.freq).filter(isLearnable).sort((a, b) => story.freq[b] - story.freq[a]) : [];
  }

  // Wie viel einer Geschichte ist schon verständlich? Anteil der Wortvorkommen (ohne Partikel,
  // Namen, Satzzeichen), deren Wort sitzt. statusOf liefert "known" | "learning" | "saved" | "unknown"
  // (siehe Store.mastery: bekannt erst ab Fach 4). Dazu: wie viele der übrigen Wörter schon in
  // der Lernkartei bzw. auf der Merkliste liegen.
  function coverage(storyId, statusOf) {
    const story = storiesById[storyId];
    if (!story) return null;
    let total = 0, known = 0;
    const open = { learning: 0, saved: 0, unknown: 0 };
    for (const [vid, n] of Object.entries(story.freq)) {
      if (!isLearnable(vid)) continue;
      total += n;
      const st = statusOf(vid);
      if (st === "known") known += n;
      else open[st in open ? st : "unknown"]++;
    }
    return {
      pct: total ? Math.round((known / total) * 100) : 100,
      unknownWords: open.learning + open.saved + open.unknown,
      learning: open.learning, saved: open.saved, fresh: open.unknown,
      words: Object.keys(story.freq).filter(isLearnable).length,
    };
  }

  // Sprachaufnahme eines Satzes (null = keine, dann Browser-Stimme)
  function audioUrl(s) {
    const m = s && meta(s.storyId);
    return m && m.audio ? `${m.audio.path}${s.sceneIndex + 1}-${s.indexInScene + 1}.mp3` : null;
  }

  // Beispielsätze zu einem Wort aus den geladenen Geschichten: zuerst je einer pro Geschichte, dann weitere
  function sentencesWith(vid, max = 4) {
    const first = [], rest = [];
    for (const m of catalog) {
      const story = storiesById[m.id];
      if (!story) continue;
      story.flat.filter(x => x.vocabIds.includes(vid)).forEach((s, i) => (i ? rest : first).push(s));
    }
    return [...first, ...rest].slice(0, max);
  }

  // Erster Beispielsatz zu einem Wort aus irgendeiner geladenen Geschichte
  function firstSentenceAny(vid) {
    for (const m of catalog) {
      const story = storiesById[m.id];
      if (story && story.firstSentence[vid]) return sentences[story.firstSentence[vid]];
    }
    return null;
  }

  return {
    catalog, meta, register, load, ensure, loadAll, storyIdOf, addOwn, removeOwn, addDict,
    get stories() { return catalog.map(m => storiesById[m.id]).filter(Boolean); },
    story: id => storiesById[id] || null, sentence: id => sentences[id] || null,
    vocab, vocabIdOf, display, reading, isLearnable, sayText, globalFreq, rank, byRank,
    romajiLine, sentenceHtml, storyVocab, coverage, firstSentenceAny, sentencesWith, audioUrl,
    setKanjiMode: on => { kanjiMode = !!on; }, kanjiSurface,
  };
})();
