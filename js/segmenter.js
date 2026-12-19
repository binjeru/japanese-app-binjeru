"use strict";
// Wortzerlegung für Fundstücke: kuromoji.js (Apache-2.0, Wörterbuch IPAdic) und deutsche Bedeutungen aus
// JMdict (data/werkstatt/jmdict-de.js, CC BY-SA 4.0) – beides wird erst geladen, wenn ein Fundstück angelegt
// wird (kuromoji vom CDN, Internetverbindung nötig). Die Zusammenfassung zu lernfreundlichen Einheiten
// folgt denselben Regeln wie die Werkstatt (js/werkstatt.js): Verb/Adjektiv + Hilfsverben + て/で = ein Wort.

const Segmenter = (() => {
  const CDN = "https://cdn.jsdelivr.net/npm/kuromoji@0.1.2/";
  const POS_MAP = { "名詞": "Nomen", "動詞": "Verb", "形容詞": "Adjektiv", "副詞": "Adverb", "助詞": "Partikel",
    "助動詞": "Hilfsverb", "感動詞": "Ausruf", "連体詞": "Demonstrativ", "接続詞": "Konjunktion", "フィラー": "Ausruf" };
  const PUNCT = /^[。、「」『』（）()！？!?…―・\s　~〜♪]+$/;

  let tokenizer = null, loading = null;

  function script(src) {
    return new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = res;
      s.onerror = () => rej(new Error(`${src} konnte nicht geladen werden`));
      document.head.appendChild(s);
    });
  }
  // Lädt kuromoji samt Wörterbuch und JMdict (einmal pro Seitenaufruf)
  function ready() {
    if (tokenizer) return Promise.resolve();
    return loading || (loading = (async () => {
      if (typeof kuromoji === "undefined") await script(`${CDN}build/kuromoji.js`);
      if (typeof JMDICT_DE === "undefined") await script("data/werkstatt/jmdict-de.js").catch(() => {});
      if (typeof RANGLISTE === "undefined") await script("data/rangliste.js").catch(() => {});
      tokenizer = await new Promise((res, rej) =>
        kuromoji.builder({ dicPath: `${CDN}dict/` }).build((err, t) => (err ? rej(err) : res(t))));
    })().catch(err => { loading = null; throw err; }));
  }

  const readingOf = t => (t.reading && t.reading !== "*" ? kataToHira(t.reading) : t.surface_form);
  const readingFor = text => tokenizer.tokenize(text).map(readingOf).join("");
  function posDe(t) {
    if (t.pos === "名詞") {
      if (t.pos_detail_1 === "固有名詞") return "Name";
      if (t.pos_detail_1 === "代名詞") return "Pronomen";
      if (t.pos_detail_1 === "形容動詞語幹") return "Adjektiv (na)";
      if (t.pos_detail_1 === "数") return "Zahlwort";
      return "Nomen";
    }
    if (t.pos === "助動詞" && ["だ", "です"].includes(t.basic_form)) return "Kopula";
    if (t.pos === "助詞" && t.pos_detail_1 === "終助詞") return "Satzendpartikel";
    return POS_MAP[t.pos] || "";
  }
  function lookupDe(word, reading) {
    if (typeof JMDICT_DE === "undefined") return "";
    const g = JMDICT_DE[word] || (reading && reading !== word && !isKanji(word) ? JMDICT_DE[reading] : "") || "";
    const seen = new Set();
    return g.split("; ").map(sense => sense.split(", ").filter(x => {
      const k = x.trim();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).join(", ")).filter(Boolean).slice(0, 3).join("; ");
  }

  // Text → [{ s, r, base, pos } | { s, punct: true }]; Ausdrücke, die es im Wörterbuch schon gibt
  // (DICT oder extra), bleiben zusammen (ある|日 → ある日)
  function segment(text, extra = {}) {
    const has = k => !!(DICT[k] || extra[k]);
    const segs = [];
    let prefix = null;
    for (const t of tokenizer.tokenize(text)) {
      const s = t.surface_form;
      if (t.pos === "記号" || PUNCT.test(s)) { segs.push({ s, punct: true }); continue; }
      const r = readingOf(t);
      if (t.pos === "接頭詞") { prefix = prefix ? { s: prefix.s + s, r: prefix.r + r } : { s, r }; continue; }
      const prev = segs[segs.length - 1];
      const chain = prev && !prev.punct && prev.open;
      const attach = chain && (
        (t.pos === "助動詞" && t.basic_form !== "です" && (t.basic_form !== "だ" || /[んい]$/.test(prev.s))) ||
        (t.pos === "助詞" && t.pos_detail_1 === "接続助詞" && ["て", "で", "ちゃ", "じゃ"].includes(s)) ||
        ((t.pos === "動詞" || t.pos === "形容詞") && t.pos_detail_1 === "接尾")
      );
      if (attach) {
        prev.s += s;
        prev.r += r;
        if (t.pos === "助詞") prev.open = false;
        continue;
      }
      const seg = { s, r, base: t.basic_form && t.basic_form !== "*" ? t.basic_form : s, pos: posDe(t), open: ["動詞", "形容詞", "助動詞"].includes(t.pos) };
      if (seg.base !== s && t.pos !== "動詞" && t.pos !== "形容詞" && t.pos !== "助動詞") seg.base = s;
      if (prefix) { seg.s = prefix.s + seg.s; seg.r = prefix.r + seg.r; seg.base = seg.s; prefix = null; }
      segs.push(seg);
    }
    if (prefix) segs.push({ s: prefix.s, r: prefix.r, base: prefix.s, pos: "Präfix" });
    const out = [];
    for (let i = 0; i < segs.length; i++) {
      let done = false;
      for (let n = Math.min(4, segs.length - i); n >= 2 && !done; n--) {
        const part = segs.slice(i, i + n);
        if (part.some(x => x.punct)) continue;
        const key = part.map(x => x.s).join("");
        if (has(key)) { out.push({ s: key }); i += n - 1; done = true; }
      }
      if (!done) out.push(segs[i]);
    }
    return out.map(({ open, ...x }) => x);
  }

  // Platz in der Häufigkeitsrangliste (wie data/frequency.js); negative Plätze sind nur über eine
  // Nebenschreibweise zugeordnet und gelten nicht für Grammatikwörter
  const GRAMMAR = /^(Partikel|Satzendpartikel|Kopula|Suffix|Hilfsverb)$/;
  function rankOf(form, pos = "") {
    if (typeof RANGLISTE === "undefined" || !RANGLISTE[form]) return null;
    const p = RANGLISTE[form];
    return p < 0 && GRAMMAR.test(pos) ? null : Math.abs(p);
  }

  return { ready, segment, readingFor, lookupDe, rankOf, PUNCT, get loaded() { return !!tokenizer; } };
})();
